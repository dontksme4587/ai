"""Compile one SAP-side relational query. Never read or join SAP tables locally."""
import json
import time
from copy import copy
from engine import ApiError
from collections import defaultdict
import fetch_methods
import sap_credentials
import sap_source
import query_planner
from bridge8 import mapping_id
from semantics import report
from source_domains import require_assignment
from sampling import require, require_sample, filled
import brain_config


def unavailable(meta):
    if meta['strategy_status']=='requires_route_review':
        return '当前计划处于成本边界，需要先复核执行路径。'
    if meta['context']=='formal':
        if not brain_config.env_enabled('P001_SAP_FULL_V1_2'):
            return '正式全量取数未启用，请核对 SAP v1.2 配置。'
        return '正式分阶段查询未启用，请核对 SAP v1.3 配置。'
    return '源端分阶段取样未启用，请核对 SAP v1.1 配置。'


class Plan:
    def __init__(self, sampler):
        self.s = sampler
        self.tables = []
        self.refs = []
        self.links = []
        self.filters = []
        self.sid = None
        self.relations = []
        self.plan_meta = {}
        self.mapping_versions = set()
        self.grain = []
        self.structure_only = False
        self.compiled = None

    def add(self, d, keys_only=False):
        self.mapping_versions.add(mapping_id(d))
        index = {}
        main = d['main_table_id']
        for join in [None, *d.get('joins', [])]:
            tid = main if join is None else join['table_id']
            t = self.s.de._table(tid)
            require(t and t['enabled'] and t['file_format']=='sap_metadata','仅支持已启用的同源 SAP 表。')
            ok, reasons, _ = self.s.de._table_ready(t)
            require(ok,'；'.join(reasons))
            self.mapping_versions.add(tid+'@'+str(t.get('mapping_version') or 'unknown'))
            sid = t['source_id']
            require(tid not in index and self.sid in (None,sid),'源表重复或跨系统，无法一次取样。')
            sel = self.s.store.sap_selection(tid)
            fields = {m['pos']:m['raw'] for m in t['mapping']}
            require(sel and sel['table']==t['table_name'] and sel['fields']==list(fields.values()),
                    '源表配置已变化，请核对字段。')
            if not self.structure_only:
                require_assignment(self.s.de,sid,sel['domain'],sel['table'])
            cfg = sap_source.connection(json.loads(self.s.store.get_source(sid)['description'])['connection'])
            require(cfg==sel['connection'],'来源连接已变化，请重新核对。')
            self.sid,self.cfg = sid,cfg
            self.refs.append((tid,fields))
            idx = index[tid] = len(self.refs)
            how = 'ROOT' if join is None else join.get('how','INNER')
            self.tables.append(dict(tab=sel['table'],cols=list(fields.values()),kind=how))
            if join is not None and not keys_only:
                require(how in ('INNER','LEFT') and join.get('on'),'请设置有效关联条件。')
                self.relations.append((index[main],idx,join.get('card')))
                seen=set()
                for pair in join['on']:
                    require(pair['right'] not in seen,'关联字段重复。')
                    seen.add(pair['right'])
                    self.link(self.col(index[main],pair['left']),self.col(idx,pair['right']))
                for f in join.get('fixed',[]):
                    require(f['pos'] not in seen,'固定条件与关联键重复。')
                    seen.add(f['pos'])
                    self.filter(self.col(idx,f['pos']),f['value'],0)
        return index

    def col(self,idx,pos):
        fields=self.refs[idx-1][1]
        require(pos in fields,'映射引用了无效字段。')
        return idx,fields[pos]

    def link(self,left,right):
        self.links.append(dict(li=left[0],lf=left[1],ri=right[0],rf=right[1]))

    def filter(self,col,value,batch):
        require(filled(value) and len(str(value))<=brain_config.number("query_planner","max_filter_value_length"),'条件值缺失或过长。')
        self.filters.append(dict(idx=col[0],field=col[1],val=str(value),batch=batch))

    def lookup(self,cols,values):
        require(cols and 0<len(values)<=brain_config.number("query_planner","max_batch_keys"),'路径回查超过配置的批次根键上限。')
        for i,valueset in enumerate(sorted(values,key=repr),1):
            require(len(valueset)==len(cols),'回查条件不完整。')
            for col,value in zip(cols,valueset):
                self.filter(col,value,i)

    def restrict(self, projection):
        # Keep join and predicate columns. The source appends DDIC keys separately.
        keep = set(c for group in projection.values() for c in group)
        for link in self.links:
            keep.update([(link['li'],link['lf']), (link['ri'],link['rf'])])
        keep.update((f['idx'], f['field']) for f in self.filters)
        for i,t in enumerate(self.tables,1):
            t['cols']=[name for name in t['cols'] if (i,name) in keep]

    def request(self,keys_only=False):
        require(0<len(self.tables)<=brain_config.number("query_planner","max_tables") and sum(len(t['cols']) for t in self.tables)<=brain_config.number("query_planner","max_fields"),
                '单次计划超过配置的表或字段上限。')
        raw = dict(protocol=1,operation='keys' if keys_only else 'sample',
                   tables=self.tables,links=self.links,filters=self.filters)
        try:
            compiled, self.plan_meta = query_planner.compile_plan(
                raw, context='keys' if keys_only else 'formal' if self.s.formal else 'sample',
                grain=self.grain, cards=[c for _,_,c in self.relations],
                mappings=self.mapping_versions)
        except query_planner.PlanCompilationError as exc:
            require(False, str(exc))
        return compiled

    def execute_batches(self,cols,keys,label=None):
        require(self.s.formal and cols and keys and not any(f['batch'] for f in self.filters),'回查键或批次状态无效。')
        size=min(query_planner.limit('max_batch_keys'),
                 (query_planner.limit('max_filters')-len(self.filters))//len(cols))
        require(size>0 and len(keys)<=self.s.limit,'回查条件超出正式取数上限。')
        ordered=sorted(set(keys),key=repr)
        rows=[]
        total=(len(ordered)+size-1)//size
        try:
            for idx,start in enumerate(range(0,len(ordered),size),1):
                if time.monotonic()>=self.s.deadline:
                    raise ApiError(504,'SAP_TIMEOUT','取数时限已到，已停止后续批次。')
                part=copy(self)
                part.compiled=None
                part.filters=list(self.filters)
                chunk=ordered[start:start+size]
                part.lookup(cols,chunk)
                part.batch_info=dict(index=idx,total=total,keys=len(chunk))
                self.s.progress('07',batch=part.batch_info,source_id=self.sid)
                try:
                    result=part.execute(whole_business=True,label=label)
                    require(len(rows)+len(result)<=self.s.limit,'合计行数超出正式取数上限，未生成指标。')
                    expected=set(chunk)
                    require({tuple(row[c] for c in cols) for row in result}==expected,'回查键未全部命中或返回了范围外的记录。')
                    rows.extend(result)
                    if idx==1:
                        first_keys=part.key_layout
                    else:
                        require(part.key_layout==first_keys,'批次间源端主键定义变化。')
                finally:
                    part.filters.clear()
                    chunk.clear()
            if total>1:
                self.validate_relations(rows,first_keys,True)
            return rows
        finally:
            ordered.clear()

    def execute(self,keys_only=False,whole_business=False,label=None):
        plan=self.compiled or self.request(keys_only)
        if not keys_only:
            physical=dict(operation=plan['operation'],tables=plan['tables'],links=plan['links'],
                          filters=[{k:f[k] for k in ('idx','field','batch')} for f in plan['filters']])
            self.s.plans.append(dict(self.plan_meta, name=label, mappings=sorted(self.mapping_versions),
                                     physical=physical, source_id=self.sid,batch=getattr(self,'batch_info',None)))
            enabled=self.plan_meta['strategy_status']=='enabled'
            self.s.reports.append(report('plan',label,self.plan_meta['strategy_status'],enabled))
            ref=self.plan_meta.get('reference')
            if ref:
                require(self.plan_meta['strategy_status']!='requires_registered_adapter',
                        '所引用的视图或 CDS 未接通执行适配器，已停止。')
                methods=fetch_methods.catalog(self.s.de.data_dir)['items']
                require(any(m['code']==ref['method'] and m['enabled'] for m in methods),'预定义方式已停用。')
            require(enabled,unavailable(self.plan_meta))
            method=fetch_methods.sample_method(self.s.de.data_dir,True)
            self.s.methods[method['code']]=method['name']+' · Z_AI_DYNAMIC_QUERY · 源端关联'
        if self.s.trace and not keys_only:
            plan['evidence']=1
        require(not self.structure_only,'结构检查不能执行查询。')
        self.s.progress('08',source_id=self.sid,plan_id=self.plan_meta['plan_id'],
                        plan_snapshot=None if keys_only else self.s.plans[-1])
        auth=sap_credentials.load(self.sid,self.cfg)
        self.s.progress('09',source_id=self.sid,method='D04.RFC')
        result=sap_source.invoke('query',dict(auth,connection=self.cfg),plan,deadline=getattr(self.s,'deadline',None))
        if plan.get('evidence'):
            records=result.get('records')
            self.s.evidence.append(dict(kind='sap',name=label or self.tables[0]['tab'],
                sid=self.cfg['sid'],client=self.cfg['client'],sql=result.get('sql'),
                selected=result.get('selected'),complete=result.get('complete'),root_count=result.get('root_count'),
                lookup=any(f['batch'] for f in self.filters),source_id=self.sid,operation=plan['operation'],
                batch=getattr(self,'batch_info',None),
                returned=len(records) if isinstance(records,list) else None,
                source_time=result.get('source_utc'),strategy=self.plan_meta.get('strategy'),
                plan_id=self.plan_meta.get('plan_id'),
                plan_version=self.plan_meta.get('plan_version'),
                mapping_versions=sorted(self.mapping_versions),
                risk_flags=self.plan_meta.get('risk_flags',[]),
                plan_compiler=self.plan_meta.get('compiler')))
        self.s.progress('10',source_time=result.get('source_utc'),read_rows=result.get('selected'))
        meta=result.get('meta',[])
        require(len(meta)==len(self.refs),'SAP 返回的表数量不一致。')
        layout=[]
        for i,((tid,fields),info) in enumerate(zip(self.refs,meta),1):
            keys=info['keys']
            require(info['tab']==self.tables[i-1]['tab'] and keys,'源表主键或顺序不一致。')
            self.s.keys[tid]=[next((p for p,n in fields.items() if n==k),None) for k in keys]
            layout.extend((i,n) for n in self.tables[i-1]['cols']+keys)
        if keys_only:
            return []
        raw=result.get('records')
        if isinstance(raw, list) and not raw and not self.s.formal:
            require_sample(raw, '源端查询未返回实例，请核对数据范围和关联条件。')
        require(isinstance(raw,list) and 0<len(raw)<=brain_config.number("query_planner","max_sample_rows"),'源端关联未返回可用样本，请核对关联和固定条件。')
        rows=[]
        for cells in raw:
            require(len(cells)==len(layout) and all(isinstance(v,str) for v in cells),'源端返回字段异常。')
            row=dict(zip(layout,cells))
            rows.append(row)
        if self.s.formal:
            if plan['operation']=='full_staged':
                roots={tuple(row[1,k] for k in meta[0]['keys']) for row in rows}
                require(0<len(roots)<=brain_config.number("query_planner","max_batch_keys") and result.get('root_count')==len(roots),'源端分阶段根键数量不一致。')
            require(result.get('complete')==1 and result.get('selected')==len(rows) and
                    result.get('source_utc') and result.get('sql'),'正式查询缺少完整回执、时点或 SQL，禁止使用。')
        elif not any(f['batch'] for f in self.filters):
            require(len({tuple(r[1,k] for k in meta[0]['keys']) for r in rows})<=brain_config.number("query_planner","sample_root_keys"),
                    '源端超出配置的主键取样范围。')

        self.key_layout=tuple(tuple(item['keys']) for item in meta)
        self.validate_relations(rows,self.key_layout,whole_business)
        if self.s.preview and self.links:
            self.s.notes.append('关联条件 · '+' 且 '.join(
                f"T{e['li']}.{e['lf']} = T{e['ri']}.{e['rf']}" for e in self.links))
        self.s.notes.append(('源端分阶段查询 · ' if plan['operation'] in ('staged','full_staged') else '源端一次查询 · ')+' / '.join(f"T{i} {t['tab']}" for i,t in enumerate(self.tables,1))
                            +f' · 关联结果 {len(rows)} 行')
        return rows

    def validate_relations(self,rows,key_layout,whole_business):
        def identity(row,i):
            return tuple(row[i,k] for k in key_layout[i-1])
        for parent,child,card in self.relations:
            if whole_business and not self.s.formal:
                card=None
            hits=defaultdict(set)
            reverse=defaultdict(set)
            for row in rows:
                a,b=identity(row,parent),identity(row,child)
                if any(map(filled,b)):
                    hits[a].add(b)
                    reverse[b].add(a)
            label=f'T{parent} → T{child}'
            if not hits or (card in ('1:1','N:1') and any(len(v)>1 for v in hits.values())) or (
                    card=='1:1' and any(len(v)>1 for v in reverse.values())):
                issue=label+(' 没有匹配记录' if not hits else ' 关联结果不符合约定基数')
                if self.s.preview:
                    visible=[{f'T{i}.{n}':r[i,n] for i,(_,fields) in enumerate(self.refs,1)
                              for n in self.tables[i-1]['cols']} for r in rows]
                    self.s.problem(issue,visible,[],range(len(rows)))
                if not hits and not self.s.formal and not self.s.preview:
                    require_sample(hits,issue)
                require(False,issue)


def data(s,d,primary=None,keys_only=False):
    plan=Plan(s)
    plan.grain=[a['name'] for a in d.get('attributes',[]) if a.get('unique_key')] or [d.get('grain') or '源表主键']
    index=plan.add(d,keys_only)
    if primary:
        plan.lookup([plan.col(1,p) for p in primary[0]],primary[1])
    rows=plan.execute(keys_only,label=d.get('name'))
    return [{tid:{p:r[i,n] for p,n in fields.items()} for i,(tid,fields) in enumerate(plan.refs,1)}
            for r in rows]


def business_plan(s,d,defs,ids,lookup=None,*,structure_only=False):
    plan=Plan(s)
    plan.structure_only=structure_only
    plan.grain=list(ids)
    plan.mapping_versions.add(mapping_id(d))
    projection=defaultdict(list)
    for ref,definition in zip(d['objects'],defs):
        index=plan.add(definition)
        attrs={a['name']:a.get('mapping') or {} for a in definition['attributes']}
        local={}
        for a in d['attrs']:
            for m in a.get('mappings',[]):
                if m['object_id']!=ref['object_id']:
                    continue
                require(m.get('object_version_no')==ref['version_no'],'属性引用版本与数据对象锁定版本不一致。')
                field=attrs.get(m['attr_name'],{})
                require(field.get('type')=='direct' and field['table_id'] in index,
                        a['name']+' 没有可用于源端取样的直接字段映射。')
                col=plan.col(index[field['table_id']],field['pos'])
                require(not field.get('field') or field['field']==col[1],'字段版本已变化。')
                require(a['name'] not in local,'同一来源属性存在多条映射。')
                local[a['name']]=col
        for name in ids:
            require(name in local,ref['name']+' 缺少身份映射 '+name)
            if projection[name]:
                plan.link(projection[name][0],local[name])
        for name,col in local.items():
            projection[name].append(col)
    if lookup:
        require(all(projection[n] for n in lookup[0]),'路径条件缺少映射。')
        plan.lookup([projection[n][0] for n in lookup[0]],lookup[1])
    plan.restrict(projection)
    return plan,projection


def business(s,d,defs,ids,lookup,prepared=None):
    plan,projection=prepared or business_plan(s,d,defs,ids)
    if lookup:
        require(all(projection[n] for n in lookup[0]),'路径条件缺少映射。')
        cols=[projection[n][0] for n in lookup[0]]
        if not s.formal:
            plan.lookup(cols,lookup[1])
    rows=(plan.execute_batches(cols,lookup[1],label=d.get('name')) if s.formal and lookup
          else plan.execute(whole_business=True,label=d.get('name')))
    output=[]
    conflicts=[]
    for number,row in enumerate(rows,1):
        item={}
        for name,cols in projection.items():
            vals=list(dict.fromkeys(row[c] for c in cols if filled(row[c])))
            item[name]=vals[0] if len(vals)==1 else None
            if len(vals)>1:
                conflicts.append((number,name,cols))
        output.append(item)
    s.views.append((d['name'],output))
    count=len({n for n,_,_ in conflicts})
    s.measure('冲突率', count, len(output))
    s.reports.append(report('conflict',d['name'],f'{count}/{len(output)} 行冲突',
                            not conflicts,sorted({name for _,name,_ in conflicts})))
    if conflicts and s.preview:
        owners=[ref['name'] for ref,definition in zip(d['objects'],defs)
                for _ in range(1+len(definition.get('joins',[])))]
        details=[]
        for number,name,cols in conflicts:
            row=rows[number-1]
            identity='\n'.join(f"{k} = {output[number-1][k] or '（空）'}" for k in ids)
            values='\n'.join(
                f"{owners[i-1]} · T{i} {plan.tables[i-1]['tab']}.{n} = {row[i,n]}"
                for i,n in cols if filled(row[i,n]))
            details.append({'业务身份':identity or '未指定','冲突属性':name,'来源字段与值':values})
        s.problems.append(dict(kind='source_conflict',name=d['name']+' · 同一业务属性来源值冲突',
            fields=['业务身份','冲突属性','来源字段与值'],total=len(details),
            numbers=[c[0] for c in conflicts],rows=details))
    s.progress('11',business_rows=len(output),conflict_rows=count)
    s.verify(output,ids,d['name']+' · 整体业务身份')
    require(not conflicts,'多来源属性值冲突，请核对关联和映射。')
    return output
