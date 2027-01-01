"""Ephemeral sampling and structural checks. Never write rows to the application store."""
import capability_runtime as runtime
import json
from collections import defaultdict
from engine import ApiError, now_str
import fetch_methods
from semantics import report, ratio, steps
from bridge8 import mapping_id
import brain_config



def require(test, msg):
    if not test:
        raise ApiError(422, 'SAMPLE_CHECK', msg)


# Access failures never grant data access. Only metadata editing can continue.
SAMPLE_UNAVAILABLE = frozenset({
    'SAMPLE_EMPTY','SAP_TIMEOUT','SAP_LOGIN','SAP_DENIED','CREDENTIAL_REQUIRED',
    'SAP_FUNCTION','SAP_SDK','SAP_LIMIT','SAP_EXECUTE','SAP_TABLE_DENIED','SAP_SCHEMA'
})


def require_sample(rows, message):
    if not rows:
        raise ApiError(422, 'SAMPLE_EMPTY', message)


def filled(v):
    return v is not None and str(v).strip() != ''


def key(row, fields):
    return tuple(row.get(f) for f in fields)


def unique(rows, fields, title):
    require(fields, title+'：请指定唯一键或身份标识。')
    seen = set()
    for i,row in enumerate(rows,1):
        k = key(row,fields)
        require(all(map(filled,k)), f'{title}：第 {i} 行标识为空，请核对映射。')
        require(k not in seen, f'{title}：第 {i} 行标识重复，请核对粒度、联合键与关联条件。')
        seen.add(k)


def partition(rows, fields):
    result = defaultdict(list)
    for row in rows:
        k = key(row, fields)
        if all(map(filled,k)):
            result[k].append(row)
    return result


class Sampler:
    formal=False
    optional_read=False
    limit=brain_config.number("query_planner","max_sample_rows")
    def __init__(self, de):
        self.de = de
        self.store = de.store
        self.cache = {}
        self.notes = []
        self.views = []
        self.keys = {}
        self.preview = False
        self.trace = False
        self.evidence = []
        self.problems = []
        self.sources = []
        self.methods = {}
        self.progress = lambda step, **details: None
        self.reports = []
        self.lineage = []
        self.tasks = []
        self.plans = []
        self.quality = {}

    def measure(self,name,n,d):
        old=self.quality.get(name,{'n':0,'d':0})
        self.quality[name]=ratio(old['n']+n,old['d']+d)

    def problem(self, title, rows, fields, selected):
        if self.preview and selected:
            self.problems.append(dict(name=title, fields=fields, total=len(selected),
                numbers=[i+1 for i in selected], rows=[rows[i] for i in selected]))

    def table_problem(self, table, records, positions, title, indices):
        if self.preview and indices:
            labels={m['pos']:m['raw'] for m in table['mapping']}
            named=[{labels[p]:r.get(p) for p in labels} for r in records]
            self.problem(table['table_name']+' · '+title,named,[labels[p] for p in positions],indices)

    def verify(self, rows, fields, title, identity=True):
        distinct=sum(len(group)==1 for group in partition(rows,fields).values()) if fields else 0
        if identity and fields:
            self.measure('身份唯一率',distinct,len(rows))
        self.reports.append(report('identity' if identity else 'relation',title,
            f'{distinct}/{len(rows)} 行非空且唯一',bool(fields and rows and distinct==len(rows)),fields))
        try:
            unique(rows,fields,title)
        except ApiError as exc:
            if not self.preview:
                raise
            self.notes.append('未通过 · '+exc.message)
            if fields:
                groups=defaultdict(list)
                missing=[]
                for i,row in enumerate(rows):
                    k=key(row,fields)
                    if all(map(filled,k)):
                        groups[k].append(i)
                    else:
                        missing.append(i)
                dup=[i for group in groups.values() if len(group)>1 for i in group]
                self.problem(title+' · 标识重复',rows,fields,dup)
                self.problem(title+' · 标识为空',rows,fields,missing)
            return False
        self.notes.append(title+' · 样本唯一键通过 · '+' + '.join(fields))
        return True

    def table(self, tid, lookup=None, keys_only=False):
        t = self.de._table(tid)
        require(t and t['enabled'], '请先选择已启用的源表。')
        ok, reasons, v = self.de._table_ready(t)
        require(ok, '；'.join(reasons))
        sig = (tid, keys_only, repr(lookup), self.optional_read)
        if sig in self.cache:
            return self.cache[sig]
        if not keys_only:
            method=fetch_methods.sample_method(self.de.data_dir,t['file_format']=='sap_metadata')
            self.methods[method['code']]=method['name']
        fields = {m['pos']:m['raw'] for m in t['mapping']}
        require(t['file_format']!='sap_metadata','禁止对 SAP 分表取样。')
        raw_keys = [fields[p] for p in self.de._key_positions(t)]
        require(raw_keys, '请先为文件源表指定稳定的键。')
        if not keys_only:
            self.progress('08',source_id=t['source_id'],table=tid,version=t['current_version'])
            self.progress('09',method='D07.FILE',source_id=t['source_id'])
        rows = [] if keys_only else runtime.governed('D07.FILE')(self.full_file if self.formal else self.de._load_snapshot)(t,v)
        if not keys_only:
            self.progress('10',read_rows=len(rows))
            require(len(rows)==v['valid_rows'],'来源文件行数与版本不一致。')
        if self.optional_read:
            require(not keys_only and v['total_rows']==v['valid_rows'] and t['mapping_status']=='complete',
                    '可选明细来源存在隔离行或映射不完整，无法判断。')
        if lookup:
            positions, values = lookup
            rows = [r for r in rows if key(r,positions) in values]
        elif not keys_only:
            pos = self.de._key_positions(t)
            unique(rows,pos,t['table_name'])
            rows = sorted(rows,key=lambda r:tuple(str(r.get(p,'')) for p in pos),reverse=True)[:None if self.formal or self.optional_read else brain_config.number("query_planner","sample_root_keys")]
        self.keys[tid] = [next((p for p,f in fields.items() if f==k),None) for k in raw_keys]
        if self.trace and not keys_only:
            self.evidence.append(dict(kind='file', formal=self.formal, name=t['table_name'],
                file=(t.get('file_name') or '').replace('\\','/').split('/')[-1],
                sheet=t.get('sheet_name'), version=t['current_version'],
                keys=raw_keys, returned=len(rows),
                lookup=[fields[p] for p in lookup[0]] if lookup else []))
        self.cache[sig] = rows
        return rows

    def recommend(self,d):
        main = d['main_table_id']
        keys = [(main,k) for k in self.keys[main]]
        for j in d.get('joins',[]):
            tid = j['table_id']
            on = {p['right']:p['left'] for p in j['on']}
            fixed = {f['pos'] for f in j.get('fixed',[]) if filled(f.get('value'))}
            for k in self.keys[tid]:
                if k not in fixed and k not in on:
                    keys.append((tid,k))
        if any(k is None for _,k in keys):
            return []
        return list(dict.fromkeys(keys))

    def metadata_keys(self,d):
        tids=[d['main_table_id']]+[j['table_id'] for j in d.get('joins',[])]
        for tid in tids:
            t=self.de._table(tid)
            if not t:
                return []
            fields=t['mapping']
            source_keys=next((f['source_keys'] for f in fields if f.get('source_keys')),[])
            positions={f['raw']:f['pos'] for f in fields}
            keys=[positions.get(k) for k in source_keys] if source_keys else self.de._key_positions(t)
            if not keys:
                return []
            self.keys[tid]=keys
        return self.recommend(d)

    def profile(self,d,only=False):
        result = {}
        tids = [d['main_table_id']]+[j['table_id'] for j in d.get('joins',[])]
        require(len(tids)==len(set(tids)), '同一源表不能重复添加。')
        require(len({self.de._table(t)['source_id'] for t in tids})==1,'请选择同一来源的表。')
        if only and self.de._table(tids[0])['file_format']=='sap_metadata':
            import sap_sampling
            sap_sampling.data(self,d,keys_only=True)
        elif only:
            for tid in tids:
                self.table(tid,keys_only=True)
        else:
            try:
                joined=self.joined(d)
            except ApiError as exc:
                if exc.code not in SAMPLE_UNAVAILABLE:
                    raise
                return dict(tables={},suggest=self.metadata_keys(d),warning=exc.message,
                            notes=[exc.message,'未取得实例，已按字段配置生成候选属性，请核对。'])
            for tid in tids:
                counts={m['pos']:sum(filled(r[tid].get(m['pos'])) for r in joined)
                        for m in self.de._table(tid)['mapping']}
                result[tid]=dict(total=len(joined), counts=counts)
        return dict(tables=result,suggest=self.recommend(d),notes=self.notes)

    def joined(self,d,primary=None):
        main=d['main_table_id']
        joins=d.get('joins',[])
        ids=[main]+[j['table_id'] for j in joins]
        require(len(ids)==len(set(ids)), '同一源表不能重复添加。')
        for j in joins:
            require(j.get('on'),'请先设置关联字段，再按关系取样。')
            require(j.get('how','INNER') in ('INNER','LEFT'),'请指定内连接或左连接。')
        anchor=self.de._table(main)
        require(anchor,'请先选择有效主表。')
        if anchor['file_format']=='sap_metadata':
            import sap_sampling
            return sap_sampling.data(self,d,primary)
        rows = [{main:r} for r in self.table(main,primary)]
        require_sample(rows, d.get('name','主表')+' 未取到样本，请核对范围及回查字段。')
        for j in d.get('joins',[]):
            tid = j['table_id']
            t = self.de._table(tid)
            require(t and t['source_id']==anchor['source_id'],'仅支持同源表关联。')
            left = [p['left'] for p in j['on']]
            right = [p['right'] for p in j['on']]
            require(left and len(set(right))==len(right),'请选择有效且不重复的关联字段。')
            lhs={m['pos']:m['raw'] for m in anchor['mapping']}
            rhs={m['pos']:m['raw'] for m in t['mapping']}
            require(set(left)<=lhs.keys() and set(right)<=rhs.keys(),'关联字段已变化，请重新选择。')
            relation=' 且 '.join(f"{anchor['table_name']}.{lhs[a]} = {t['table_name']}.{rhs[b]}" for a,b in zip(left,right))
            vals = set(partition([x[main] for x in rows],left))
            if not vals:
                self.table_problem(anchor,[r[main] for r in rows],left,'关联字段为空',range(len(rows)))
                require(False,'主表关联字段全部为空。')
            fixed=j.get('fixed',[])
            if fixed:
                require(not set(right).intersection(f['pos'] for f in fixed),'固定条件与关联键冲突。')
                suffix=tuple(f['value'] for f in fixed)
                related=self.table(tid,(right+[f['pos'] for f in fixed],{v+suffix for v in vals}))
            else:
                related=self.table(tid,(right,vals))
            related = [r for r in related if all(r.get(f['pos'])==f['value'] for f in j.get('fixed',[]))]
            index = partition(related,right)
            if self.preview:
                if not index.keys() & vals:
                    self.table_problem(anchor,[r[main] for r in rows],left,'未匹配',range(len(rows)))
                if j.get('card')=='N:1':
                    duplicates=[i for i,r in enumerate(related) if len(index.get(key(r,right),[]))>1]
                    self.table_problem(t,related,right,'多对一匹配到多行',duplicates)
            out, hits = [],0
            for row in rows:
                matches = index.get(key(row[main],left),[])
                hits += bool(matches)
                if j.get('card')=='N:1':
                    require(len(matches)<=1,t['table_name']+' 匹配多行，与多对一约束不符。')
                if not matches and j.get('how')=='LEFT':
                    matches=[{}]
                require(len(out)+len(matches)<=self.limit,f'关联结果超过 {self.limit} 行，请调整粒度。')
                out.extend({**row,tid:r} for r in matches)
            require_sample(hits,relation+' 本次样本零匹配，请核对条件。')
            self.notes.append(f"{relation} · {j.get('how','INNER')} · 匹配 {hits}/{len(rows)} 行，未匹配 {len(rows)-hits} 行，关联后 {len(out)} 行")
            rows=out
        for j in joins:
            require_sample(any(row[j['table_id']] for row in rows),'最终结果中有未贯通的关联表，请检查连接条件。')
        return rows

    def data(self,d,lookup=None):
        main = d['main_table_id']
        attrs = d['attributes']
        refs = {a['name']:a.get('mapping') or {} for a in attrs}
        primary = None
        if lookup:
            names, values = lookup
            idx=[i for i,n in enumerate(names) if refs.get(n,{}).get('table_id')==main]
            require(idx,
                    '请将回查条件映射到目标数据对象主表字段，当前路径不能安全回查。')
            primary = ([refs[names[i]]['pos'] for i in idx],{tuple(v[i] for i in idx) for v in values})
        rows=self.joined(d,primary)
        names=[a['name'] for a in attrs if a.get('unique_key')]
        if not names and not d.get('manual_key'):
            suggest=self.recommend(d)
            for tid,pos in suggest:
                a=next((a for a in attrs if (a.get('mapping') or {}).get('table_id')==tid and a['mapping'].get('pos')==pos),None)
                if not a and self.preview:
                    names=[]
                    break
                require(a,'建议键未映射，请手动指定完整唯一键。')
                names.append(a['name'])
                a['unique_key']=True
        require(names or self.preview,'请在数据对象中指定唯一键。')
        require(all(refs[n].get('type')=='direct' for n in names),'唯一键须映射到源表字段。')
        for m in refs.values():
            if m.get('type')=='direct':
                require(m['table_id'] in rows[0] and m['pos'] in {f['pos'] for f in self.de._table(m['table_id'])['mapping']},'属性引用了无效源表字段。')
        output=[{n:r[m['table_id']].get(m['pos']) if m.get('type')=='direct' else None for n,m in refs.items()} for r in rows]
        if lookup:
            output=[r for r in output if key(r,lookup[0]) in lookup[1]]
            require_sample(output,'完整路径的关联键没有匹配样本。')
        self.verify(output,names,d.get('name') or '数据对象')
        return output

    def version(self,oid,v,biz=False):
        versions=(self.store.list_biz_object_versions if biz else self.store.list_object_versions)(oid)
        ver=next((r for r in versions if r['version_no']==v and r.get('published_at')),None)
        require(ver,'找不到锁定的已发布版本，请检查上游。')
        item=dict(kind='业务对象' if biz else '数据对象',id=oid,version=v,
                  name=ver['definition'].get('name'),mapping=mapping_id(ver['definition']))
        if item not in self.lineage:
            self.lineage.append(item)
        return ver['definition']

    def business(self,d,lookup=None):
        ids=[a['name'] for a in d['attrs'] if a.get('key')]
        horizontal=len(d['objects'])>1
        require(ids or (self.preview and not horizontal),'请在属性页勾选业务身份标识，多来源将按这些属性的映射关联。')
        definitions=[self.version(r['object_id'],r['version_no']) for r in d['objects']]
        if any(self.de._table(x['main_table_id'])['file_format']=='sap_metadata' for x in definitions):
            import sap_sampling
            return sap_sampling.business(self,d,definitions,ids,lookup)
        combined=[]
        identities_ok=True
        for ref,definition in zip(d['objects'],definitions):
            oid=ref['object_id']
            mapping={a['name']:m['attr_name'] for a in d['attrs'] for m in a.get('mappings',[]) if m['object_id']==oid}
            require(all(i in mapping for i in ids), ref['name']+' 缺少完整身份映射。')
            cond=(ids,set(partition(combined,ids))) if horizontal and combined else lookup
            if cond:
                require(cond[1],'上游没有可用于回查的关联键。')
                require(all(n in mapping for n in cond[0]),'目标业务对象缺少关联字段映射。')
                cond=([mapping[n] for n in cond[0]],cond[1])
            rows=self.data(definition,cond)
            mapped=[{a:r.get(f) for a,f in mapping.items()} for r in rows]
            if self.preview and horizontal:
                self.sources.append((ref['name']+' · 关联前',mapped))
            identities_ok &= self.verify(mapped,ids,ref['name']+' 的业务身份')
            if horizontal and combined:
                if not identities_ok:
                    # Keep all candidates for comparison. Never pick an arbitrary duplicate.
                    continue
                self.notes.append(ref['name']+' · 按 '+' + '.join(ids)+' 匹配 '+str(len(mapped))+' 行')
                ix=partition(mapped,ids)
                merged=[]
                missing=[]
                conflicts=[]
                for i,r in enumerate(combined):
                    hit=ix.get(key(r,ids))
                    if not hit:
                        missing.append(i)
                        continue
                    merged.append(r.copy())
                    for k,v in hit[0].items():
                        if filled(v) and filled(r.get(k)) and r[k]!=v:
                            conflicts.append({'属性':k,'已有值':r[k],'来源值':v,**{f:r[f] for f in ids}})
                        if filled(v): merged[-1][k]=v
                self.problem(ref['name']+' · 未匹配的上游记录',combined,ids,missing)
                self.problem(ref['name']+' · 属性冲突',conflicts,ids,list(range(len(conflicts))))
                require(not missing,ref['name']+' 缺少匹配身份，请核对。')
                if conflicts:
                    require(False,ref['name']+' 多来源属性冲突：'+conflicts[0]['属性'])
                combined=merged
            else:
                if not horizontal:
                    self.views.append((ref['name'],mapped))
                combined.extend(r.copy() for r in mapped)
            require(len(combined)<=self.limit,'来源样本超过校验上限。')
        require(combined,'未关联可取样的数据对象。')
        if horizontal:
            require(identities_ok,'身份标识未通过校验，已保留各来源记录，未合并。')
            self.views.append((d['name'],combined))
        return combined

    def model(self,g):
        nodes=g.get('nodes',[])
        require(nodes,'请先添加业务对象。')
        defs=[]
        for n in nodes:
            parts=n['name'].rsplit(' · ',2)
            require(len(parts)==3 and parts[1].startswith('v') and parts[1][1:].isdigit(),'业务对象版本引用无效。')
            defs.append(self.version(parts[2],int(parts[1][1:]),True))
        self.tasks=steps(g,[dict(cols=[a['name'] for a in d['attrs']]) for d in defs])
        self.reports.append(report('structure','业务模型',f'{len(self.tasks)} 个节点可达',True))
        import sap_sampling
        prepared={}
        # Resolve every source and static dependency before the first source call.
        for task in self.tasks:
            i=task['node']
            d=defs[i]
            ids=[a['name'] for a in d['attrs'] if a.get('key')]
            require(ids and d.get('objects'),task['name']+' 缺少业务身份或来源。')
            sources=[self.version(r['object_id'],r['version_no']) for r in d['objects']]
            missing=[a['name'] for a in d['attrs'] if not a.get('mappings')]
            require(not missing,task['name']+' 未完成映射：'+'、'.join(missing))
            self.progress('05',node=i,check='source_binding_preflight',scope='source_adapter')
            self.progress('06',node=i)
            if any(self.de._table(src['main_table_id'])['file_format']=='sap_metadata' for src in sources):
                plan,projection=sap_sampling.business_plan(self,d,sources,ids)
                static_plan=plan.request()
                if task['parent'] is None:
                    plan.compiled=static_plan
                require(all(projection[a['name']] for a in d['attrs']),task['name']+' 属性未绑定到锁定版本。')
                if plan.plan_meta['strategy_status']=='requires_registered_adapter':
                    self.plans.append(dict(plan.plan_meta,name=task['name']))
                    require(False,'所引用的视图或 CDS 未接通执行适配器，已停止。')
                if task['parent'] is None and plan.plan_meta['strategy_status']!='enabled':
                    self.plans.append(dict(plan.plan_meta,name=task['name']))
                    require(False,sap_sampling.unavailable(plan.plan_meta))
                prepared[i]=(sources,ids,(plan,projection))
            self.reports.append(report('mapping',task['name'],'身份及属性已配置',True,ids))
        def read(i,lookup=None):
            self.progress('07',node=i,method='D04.RFC' if i in prepared else 'D07.FILE')
            if i not in prepared:
                return self.business(defs[i],lookup)
            sources,ids,compiled=prepared[i]
            return sap_sampling.business(self,defs[i],sources,ids,lookup,compiled)
        root=self.tasks[0]['node']
        paths={root:read(root)}
        for task in self.tasks[1:]:
            e=task['edge']
            a,b=e['a'],e['b']
            left,right=map(list,zip(*e['keys']))
            def accepts(row,side):
                for label,op,val in e.get('conditions',[]):
                    prefix,_,field=label.partition('.')
                    require(prefix in ('起点','终点') and op in ('等于','不等于'),'不支持此路径条件。')
                    if prefix==side:
                        require(field in row,'路径条件字段未映射。')
                        if (str(row[field])==val)!=(op=='等于'):return False
                return True
            self.progress('11',source_node=a,target_node=b)
            src=partition([r for r in paths[a] if accepts(r,'起点')],left)
            require_sample(src,(e.get('label') or '关系')+' 起点匹配字段为空或条件未命中。请核对 '+str(len(left))+' 对匹配键：'+'、'.join(left))
            start=len(self.views)
            optional=e.get('optional',False)
            require(all(all(map(filled,key(row,left))) for row in paths[a]),'起点关联键缺失，无法判断。')
            if optional:
                d=defs[b]
                require(b not in prepared and len(d['objects'])==1,'可选关联需要可核对完整性的单一文件来源。')
                ref=d['objects'][0]
                src_def=self.version(ref['object_id'],ref['version_no'])
                require(not src_def.get('joins'),'可选明细不能依赖未经核实的多表覆盖。')
                self.optional_read=True
                try:
                    rows=read(b)
                finally:
                    self.optional_read=False
                require(all(all(map(filled,key(row,right))) for row in rows),'明细关联键缺失，无法判断。')
            else:
                rows=read(b,(right,set(src)))
            self.progress('11',source_node=a,target_node=b)
            dst=partition([r for r in rows if accepts(r,'终点')],right)
            common=[k for k in src if k in dst]
            label=e.get('label') or '关系'
            self.measure('关系命中率',len(common),len(src))
            self.reports.append(report('relation',label,f'{len(common)}/{len(src)} 组键命中 · '+e['card'],
                bool((optional or common) and all((e['card'][0]!='1' or len(src[k])==1) and
                (e['card'][-1]!='1' or len(dst[k])==1) for k in common)),left+right))
            if optional:
                missing=[list(k) for k in src if k not in dst]
                if missing:
                    self.reports[-1].update(missing=missing,target_node=b,advice='完整读取后无匹配记录，不代表数值为零。')
                    self.notes.append(label+' · '+str(len(missing))+' 组无匹配记录，保留起点。')
            else:
                require_sample(common,label+' 未找到贯通实例。')
            if self.formal and not optional:
                require(len(common)==len(src),label+' 路径键未完全命中，禁止生成正式结果。')
            card=e.get('card')
            require(card in ('1:1','1:N','N:1','N:N'),'请明确关系基数。')
            if self.preview:
                for side,limit,fields,records in [('起点',card[0],left,paths[a]),('终点',card[-1],right,rows)]:
                    if limit=='1':
                        eligible=[r for r in records if accepts(r,side) and key(r,fields) in dst and key(r,fields) in src]
                        groups=partition(eligible,fields)
                        if any(len(items)>1 for items in groups.values()):
                            self.verify(eligible,fields,label+' · '+side,False)
            require(card[0]!='1' or all(len(src[k])==1 for k in common),label+' 起点键重复，与关系基数不符。')
            require(card[-1]!='1' or all(len(dst[k])==1 for k in common),label+' 终点键重复，与关系基数不符。')
            del self.views[start:]
            paths[b]=[row for k in common for row in dst[k]]
            self.views.append((nodes[b]['name'],paths[b]))
            self.notes.append(f'{label} · {card} · 命中 {len(common)}/{len(src)} 组键')
            self.views.append((label+' · 匹配明细',[{
                **{'起点.'+f:v for f,v in zip(left,k)},
                '起点行数':len(src[k]),'终点行数':len(dst[k])} for k in list(common)[:100]]))
        self.paths=paths
        self.defs=defs
        require(len(paths)==len(nodes),'存在未连通的对象。')

    def result(self):
        failed=any(x.startswith('未通过') for x in self.notes) or any(
            r['severity']=='阻断' for r in self.reports)
        return dict(plans=self.plans,lineage=self.lineage,tasks=self.tasks,quality=self.quality,
            reports=self.reports,passed=not failed,evidence=self.evidence,methods=self.methods,notes=self.notes,checked_at=now_str(),problems=self.problems,views=[
            dict(name=n,total=len(rows),rows=rows[:100]) for n,rows in self.views+self.sources])


@runtime.governed('MODEL.SAMPLING')
def run(de,kind,d,preview=False,*,progress=None):
    sampler=Sampler(de)
    if progress:sampler.progress=progress
    sampler.preview=preview
    sampler.trace=preview and kind in ('data','business','model')
    try:
        if kind in ('profile','keys'):
            return sampler.profile(d,kind=='keys')
        if kind in ('data','business'):
            sampler.lineage.append(dict(kind='当前定义',name=d.get('name',''),version=None,
                id='',mapping=mapping_id(d)))
        if kind=='data':
            sampler.views.append((d.get('name') or '数据对象',sampler.data(d)))
        elif kind=='business':
            sampler.business(d)
        elif kind=='model':
            sampler.model(d)
        else:
            require(False,'未知取样类型。')
        data=sampler.result()
        if not preview:
            require(data['passed'],'规则校验未通过，不能提交。')
        return data
    except ApiError as exc:
        if sampler.trace and exc.code in SAMPLE_UNAVAILABLE:
            return dict(sampler.result(),passed=False,warning=exc.message)
        sampler.reports.append(report('sample',d.get('name') or kind,exc.message,False))
        exc.details.update(plans=sampler.plans,lineage=sampler.lineage,reports=sampler.reports)
        if not sampler.trace or exc.code!='SAMPLE_CHECK':
            if sampler.evidence:
                exc.details['evidence']=sampler.evidence
            raise
        if not (sampler.views or sampler.problems or sampler.sources or sampler.evidence or sampler.plans):
            raise
        sampler.notes.append('未通过 · '+exc.message)
        return sampler.result()
    except (TypeError,KeyError,IndexError,ValueError,AttributeError):
        raise ApiError(422,'SAMPLE_INPUT','字段、版本或关联条件不完整，请核对配置。') from None


from contextvars import ContextVar
sample_audit = ContextVar('sample_audit', default=None)


def advisory_check(de,kind,d):
    observer=sample_audit.get()
    if not observer:
        return _advisory(de,kind,d)
    finish=observer(kind,d)
    try:
        result=_advisory(de,kind,d)
    except Exception as exc:
        finish(getattr(exc,'code','ERROR'),None)
        raise
    finish('OK' if result['passed'] else 'WARNING',result)
    return result


def _advisory(de,kind,d):
    # Only modeling may proceed without samples. Never use this for actual retrieval.
    try:
        return run(de,kind,d)
    except ApiError as exc:
        if exc.code not in SAMPLE_UNAVAILABLE:
            raise
        warning='未取得实例，尚未验证数据。'+exc.message
        return dict(passed=False,warning=warning,checked_at=now_str(),notes=[warning],
                    methods={},lineage=[],plans=[],reports=[],quality={})


def check(de,kind,d,validation):
    if kind=='business' and not d.get('objects'):
        return
    if kind=='data' and not any(a.get('unique_key') for a in d['attributes']) and not d.get('manual_key'):
        keys=Sampler(de).metadata_keys(d)
        by_field={(m.get('table_id'),m.get('pos')):a for a in d['attributes']
                  for m in [a.get('mapping') or {}] if m.get('type')=='direct'}
        if keys and all(k in by_field for k in keys):
            for k in keys:
                by_field[k]['unique_key']=True
    result=advisory_check(de,kind,d)
    if result.get('warning'):
        if kind=='data':
            require(any(a.get('unique_key') for a in d['attributes']),'请在数据对象中指定唯一键。')
        validation['sample_check']=result
        return
    for item in validation.get('checks',[]):
        if item.get('key') in ('main_unique','row_match') and item.get('message','').startswith('仅校验字段配置'):
            item.update(level='pass',message='本次实例校验通过，范围限当前样本。')
    validation['sample_check']={k:result[k] for k in
        ('methods','checked_at','notes','lineage','plans','reports','quality','passed')}


# Short-lived proof for the model editor's separate draft and publish requests.
# No rows or credentials are retained.
import hashlib
import secrets
import time
import threading

_proofs={}
_lock=threading.Lock()


def graph_digest(graph):
    return hashlib.sha256(json.dumps(graph,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).digest()


def issue(graph):
    token=secrets.token_urlsafe(24)
    with _lock:
        now=time.monotonic()
        for k in list(_proofs):
            if _proofs[k][0]<now or len(_proofs)>=128:
                del _proofs[k]
        _proofs[token]=(now+90,graph_digest(graph))
    return token


def valid(token,graph):
    with _lock:
        expiry,digest=_proofs.get(token,(0,None))
        return expiry>=time.monotonic() and graph_digest(graph)==digest
