"""Full graph reads. No sample substitution, persistent rows or background probes."""
import capability_runtime as runtime
import json
import os
import sqlite3
import time
from contextlib import closing
from decimal import Decimal, InvalidOperation, localcontext
from engine import ApiError
from reuse import canonical
import sampling
import brain_config
from models_engine import read_state, EXPECTED_ARGS


def check(ok, message):
    if not ok:
        raise ApiError(422,'FORMAL_GATE',message)


@runtime.governed('RULE.VALIDATE')
def gate(model, flow):
    code=flow['preset']
    if code=='FETCH.03':
        return
    check(not model['inactive'],'正式取数要求所有引用当前有效。')
    binds=model['bindings']
    sap=any(r['method_code']=='D04.RFC' for r in binds)
    if code=='FETCH.01':
        check(sap and len({r['source_id'] for r in binds})==1,'实时预设需要同一 SAP 来源。')
    elif code=='FETCH.02':
        check(len(binds)>1,'按键回查需要多个业务节点。')
    elif code in ('FETCH.04','FETCH.05'):
        check(not sap,'当前批次及等价备用执行器仅适用锁定文件版本。')
        if code=='FETCH.05':
            check(flow.get('fallback') is True,'须明确允许同一文件版本的分批备用路径。')
    else:
        check(code=='metric','不支持的正式预设。')
    if sap:
        check(os.getenv('P001_SAP_FULL_V1_2')=='1','SAP 正式全范围查询需部署并启用 v1.2，不能改用取样。')


class Full(sampling.Sampler):
    formal=True
    limit=brain_config.number('query_planner','max_formal_rows')

    def __init__(self,h,info,progress):
        super().__init__(h.objengine)
        self.progress=progress
        self.trace=True
        self.preset=info.get('preset','metric')
        self.deadline=time.monotonic()+brain_config.number('query_planner','formal_timeout_seconds')
        self.versions={}
        self.origins={}
        self.file_hashes={}
        self.snapshot=info.get('snapshot')
        self.route={}
        self.file_sources={}
        self.locked={x['id']:x for r in info['pin']['bindings'] for x in r['tables']}

    def version(self,oid,v,biz=False):
        d=super().version(oid,v,biz)
        if not biz:
            rec=next(x for x in self.store.list_object_versions(oid) if x['version_no']==v)
            check(rec['state']=='published' and rec['validation'].get('ok'),'数据对象版本已失效或未校验。')
            for table in rec['validation']['computed']['tables']:
                tid=table.get('table_id') or table.get('id')
                check(tid in self.locked and self.locked[tid]['version']==table['version_label'],'来源版本变化，请重新验证数据对象。')
            check(all(a.get('mapping',{}).get('type')=='direct' for a in d['attributes']),'正式读取仅接受已确认的直接映射。')
        return d

    def full_file(self,t,v):
        tid=t['id']
        label=t['current_version']
        if self.snapshot:
            self.file_sources[tid]=dict(kind='file',table=tid,version=label,name=t['table_name'],
                file=(t.get('file_name') or '').replace('\\','/').split('/')[-1],sheet=t.get('sheet_name'))
        check(self.locked[tid]['version']==label and 0<v['valid_rows']<=self.limit,'文件版本变化、为空或超过 50000 行。')
        self.versions[tid]=label
        batch=self.preset=='FETCH.04'
        if self.preset=='FETCH.05':
            # The backup never reads a different version, source, user or cache.
            batch=v['valid_rows']>5000
            self.progress('12',primary='whole_file',selected='cursor' if batch else 'whole_file',
                          reason='primary_row_budget' if batch else 'within_budget',retry=False)
        self.route[tid]='cursor' if batch else 'whole_file'
        check(self.locked[tid]['mapping']==t['mapping_version'],'来源映射已变化。')
        def remember(raw):
            keys=[x['raw'] for x in t['mapping'] if x['role']=='关联键']
            index={}
            for line in raw:
                identity=tuple(line['cells'][k] for k in keys)
                check(identity not in index and all(map(sampling.filled,identity)),'来源身份重复或缺失。')
                index[identity]=line['row_no']
            self.origins[tid]=(keys,index)
        if not batch:
            content=(self.de.data_dir/v['rows_path']).read_bytes()
            if self.snapshot:
                import hashlib
                self.file_hashes[tid]=hashlib.sha256(content).hexdigest()
            raw=json.loads(content.decode('utf8'))['rows']
            remember(raw)
            cols=canonical.unique_header(v['columns'])
            return [{i:r['cells'].get(c,'') for i,c in enumerate(cols)} for r in raw]
        path=self.de.data_dir/v['rows_path']
        check(path.stat().st_size<=64000000,'分批读取超过文件大小预算。')
        columns=canonical.unique_header(v['columns'])
        out=[]
        records=[]
        with closing(sqlite3.connect(':memory:')) as db:
            db.execute('PRAGMA temp_store=MEMORY')
            cursor=db.execute("SELECT key,value FROM json_each(?, '$.rows') ORDER BY key",(path.read_text(encoding='utf8'),))
            while True:
                block=cursor.fetchmany(500)
                if not block:break
                check(time.monotonic()<self.deadline,'分批执行超时。')
                for index,raw in block:
                    check(index==len(out) and index<v['valid_rows'],'批次不连续、重复或越界。')
                    records.append(json.loads(raw))
                    cells=records[-1]['cells']
                    out.append({i:cells.get(col,'') for i,col in enumerate(columns)})
                self.progress('10',table=tid,version=label,cursor=len(out),batch_size=len(block),expected=v['valid_rows'])
        remember(records)
        return out

    def locate_rows(self):
        self.locations={}
        for i,d in enumerate(self.defs):
            if len(d['objects'])!=1:continue
            ref=d['objects'][0]
            src=self.version(ref['object_id'],ref['version_no'])
            tid=src['main_table_id']
            if tid not in self.origins or src.get('joins'):continue
            keys,index=self.origins[tid]
            fields={a['mapping']['field']:a['name'] for a in src['attributes']}
            aliases={m['attr_name']:a['name'] for a in d['attrs'] for m in a['mappings']}
            if not all(fields.get(k) in aliases for k in keys):continue
            for row in self.paths[i]:
                key=tuple(row[aliases[fields[k]]] for k in keys)
                check(key in index,'来源行身份无法还原。')
                self.locations[i,id(row)]=dict(table=tid,version=self.versions[tid],row=index[key])


def digest(obj):
    import hashlib
    return hashlib.sha256(json.dumps(obj,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()

def scoped_view(reader, node, scope):
    # Match the actual contributing rows, including physical origin, not just the group label.
    calc=reader.calculation
    groups=[g for g in calc['groups'] if g['node']==node and g['group']==scope['group']]
    check(len(groups)==1 and len(calc['windows'])==1,'快照明细必须来自唯一余额节点。')
    window=calc['windows'][node]
    check(window['start']==window['end']==scope['cutoff'],'截止日与绑定不一致。')
    rows=[r for r in reader.paths[node] if r[scope['dimension']]==scope['group']
          and r[window['field']]==scope['cutoff']]
    origins={digest(reader.locations.get((node,id(r)))):r for r in rows}
    check(rows and len(origins)==len(rows)==len(groups[0]['rows']),'快照行无法唯一定位。')
    for item in groups[0]['rows']:
        row=origins.pop(digest(item.get('origin')),None)
        check(item.get('origin') and row and item['identity'] and
              all(row.get(k)==v for k,v in item['identity'].items()),'快照身份或来源不一致。')
    calc.update(groups=groups,excluded=[])
    return rows

def execute(h,info,progress,trial=None,activity_node=None):
    pin=info['pin']
    progress('04',model_id=pin['model_id'],version=pin['version'])
    with closing(sqlite3.connect(h.model_db.as_uri()+'?mode=ro',uri=True)) as db:
        state=read_state(db)['state']
    model=next((r for r in state['models'] if r[15]['id']==pin['model_id'] and r[8]==pin['version'] and r[2]==1),None)
    check(model and all(model[15].get(k) in (None,'','全部') for k in ('fixed','def')),'须使用当前发布且未附加范围限制的模型。')
    metrics=[]
    for mid in info.get('metric_ids',[]):
        metric=next((r for r in state['metrics'] if r[15]['id']==mid and r[2]==1),None)
        check(metric and metric[15].get('checked') is True and
              any(x['id']==mid and x['v']==metric[8] and x['state']=='通过'
                  for x in model[15]['bindings']),'指标未发布或试算与绑定未通过。')
        metrics.append((metric,verified(metric)))
    if trial is not None:
        if trial.get('graph') is not None:
            check(trial['graph']==model[9],'绑定试算要求与已发布的取数路径一致，请先独立发布当前链路。')
        cfg=trial['cfg']
        check(isinstance(trial.get('unit'),str) and 0<len(trial['unit'].strip())<=24,'请明确指标单位。')
        supported(cfg)
    reader=Full(h,info,progress)
    reader.model(model[9])
    reader.locate_rows()
    result=reader.result()
    result['calculations']=[]
    if activity_node is not None:result['activity_rows']=reader.paths[activity_node]
    for t,method in reader.route.items():
        progress('10',table=t,read_method=method,version=reader.versions[t])
    check(result['passed'] and time.monotonic()<reader.deadline,'未通过正式完整性或时限校验。')
    result.update(mode='formal',views=[dict(name=model[9]['nodes'][i]['name'],total=len(rows),rows=rows)
                                     for i,rows in reader.paths.items()])
    for task in result['tasks']:
        if task['parent'] is None:task['merge']='完整范围起点'
    result['notes']=[s.replace('样本唯一键','全范围唯一键') for s in result['notes']]
    catalog={r[15]['id']:r for r in state['metrics'] if r[2]==1 and r[15].get('checked')}
    if trial is not None:
        totals,count,group_node=evaluate(cfg,reader,catalog)
        result['calculations'].append(reader.calculation)
        result['graph_digest']=digest(model[9])
        result['verification']=dict(value=str(totals.get(None,'分组结果')),count=count,unit=trial['unit'].strip(),
            groups=[dict(label=str(k),value=str(v)) for k,v in totals.items() if k is not None])
    result["metrics"]=[]
    for metric,formula in metrics:
        totals,count,group_node=evaluate(formula,reader,catalog)
        if info.get('snapshot'):
            scope=info['snapshot']
            check(isinstance(scope,dict) and group_node is not None and scope.get('dimension')==formula.get('dim'),'分组维度不一致。')
            window=reader.calculation['windows'][group_node]
            keys=window.get('keys',[])
            check(window.get('mode')=='balance' and scope['dimension'] in keys,'须选择按余额身份字段分组的快照。')
            expected={tuple(row[k] for k in keys) for row in reader.paths[group_node] if str(row[scope['dimension']])==scope.get('group')}
            actual={tuple(row['identity'][k] for k in keys) for g in reader.calculation['groups']
                    if g['group']==scope.get('group') for row in g['rows']}
            check(expected and expected==actual,'没有匹配分组或截止日快照覆盖不完整。')
            detail=scoped_view(reader,group_node,scope)
            result['views']=[dict(name=model[9]['nodes'][group_node]['name'],total=len(detail),rows=detail)]
            totals={scope['group']:totals[scope['group']]}
            count=len(detail)
            import inventory_review
            review=inventory_review.collect(reader,pin,model[9],group_node,scope,formula,totals.get(scope.get('group')))
            tables={item['origin']['table'] for item in reader.calculation['groups'][0]['rows']}
            for item in (review or {}).get('items',[]):
                for ref in [item['master'],item['stock'],*(item['issues'] or []),*(item['batches'] or [])]:
                    if ref:tables.add(ref['origin']['table'])
            check(tables<=reader.file_sources.keys(),'不能证明快照来源。')
            result['evidence']=[reader.file_sources[t] for t in sorted(tables)]
            if review:
                info['inventory_review']=dict(review,files=reader.file_hashes)
        result['calculations'].append(dict(reader.calculation,metric=metric[0],metric_id=metric[15]["id"]))
        stamps=[e['source_time'] for e in reader.evidence if e['kind']=='sap']
        check(len(totals)<=1000,'正式指标超过 1000 个分组，请缩小范围。')
        for label,value in totals.items():
            scope=[pin['path_id'],reader.versions,stamps,formula.get('dim') or '',label,digest(reader.calculation['windows'])]
            result['metrics'].append(dict(name=metric[0],metric_id=metric[15]['id'],metric_family=metric[15]['family'],caliber_version=metric[8],unit=metric[11],
                value=str(value),count=count,dimension=formula.get('dim'),group=label,group_node=group_node,
                scope=json.dumps(scope,ensure_ascii=False,sort_keys=True),
                checked_at=result['checked_at'],formula_version=metric[8]))
    return result


def verified(metric):
    m=metric[15]
    cfg=m['cfg']
    def clean(v):
        if isinstance(v,dict):return {k:clean(x) for k,x in v.items() if k not in ('x','y','out')}
        if isinstance(v,list):return [clean(x) for x in v]
        return v
    proof=json.loads(m.get('proof') or 'null')
    check(isinstance(proof,list) and len(proof)>=3 and proof[0]==clean(cfg) and proof[1] is None
          and proof[2] in (None,'','全部') and not m.get('custom'),'须有一致的全范围试算依据。')
    supported(cfg)
    return cfg

def supported(cfg):
    check(isinstance(cfg.get('dim') or '',str),'指标分组无效。')
    check(0<len(cfg['nodes'])<=100,'公式节点数无效。')
    for n in cfg['nodes']:
        check(n['k'] in ('obj','ref') or n['k'] in EXPECTED_ARGS,'存在尚未接入的统计或引用公式。')
        check(len(n.get('args',[]))==len(EXPECTED_ARGS.get(n['k'],[])),'运算参数数量不匹配。')


def number(v):
    try:
        d=Decimal(str(v))
        check(d.is_finite() and abs(d.as_tuple().exponent)<=128 and len(d.as_tuple().digits)<=64,'数值超出范围。')
        return d
    except InvalidOperation:
        raise ApiError(422,'BAD_NUMBER','存在非数值或缺失值。') from None


def evaluate(cfg,reader,catalog):
    """A vector stays bound to its model node until explicitly aggregated."""
    from datetime import date
    from collections import defaultdict
    fields=defaultdict(list)
    for i,obj in enumerate(reader.defs):
        for a in obj['attrs']:
            for m in a['mappings']:
                src='src_'+m['object_id'].replace('-','_')+'_v'+str(m['object_version_no'])
                fields[src,m['attr_name']].append((i,a['name']))
    used=set()
    group_nodes=set()
    dim=cfg.get('dim')
    memo={}
    def day(value):
        text=str(value).strip()
        try:
            if len(text)==8 and text.isdigit():text=text[:4]+'-'+text[4:6]+'-'+text[6:]
            return date.fromisoformat(text)
        except ValueError:
            raise ApiError(422,'BAD_DATE','日期须包含完整年月日。') from None

    selected,windows,evidence={},{},{}
    exclusions,notes=[],[]
    periods=set()

    def select_rows(i,n):
        import calendar
        w=n.get('window') or {}
        if i in selected:
            check(w==windows[i],'同一对象的时间范围不一致。')
            return selected[i]
        windows[i]=w
        rows=reader.paths[i]
        if w:
            mode=w['mode']
            check(mode in ('balance','months','events'),'时间口径未登记。')
            end=day(w['end'])
            start=end if mode=='balance' else day(w['start'])
            check(start<=end,'开始日期不能晚于截止日。')
            periods.add((start,end))
            field=fields[n['id'],w['field']]
            check(len(field)==1 and field[0][0]==i,'日期字段来源不明确。')
            col=field[0][1]
            filtered=[]
            for row in rows:
                if not sampling.filled(row[col]):
                    check(mode=='events' and w.get('skipEmpty') is True,'日期缺失，不能确定范围。')
                    exclusions.append(dict(node=i,reason='无事件日期',identity=identity(i,row)))
                    continue
                when=day(row[col])
                if start<=when<=end:
                    if mode=='months':
                        check(when.day==calendar.monthrange(when.year,when.month)[1],'存在非月末记录。')
                    filtered.append(row)
            rows=filtered
            if mode=='months':
                check(start.day==1 and end.day==calendar.monthrange(end.year,end.month)[1],'月末均值需要完整自然月。')
                notes.append('月末快照均值估算')
        else:
            periods.add(None)
        if len(periods)>1:
            check(cfg['nodes'][cfg['root']]['k']=='unmatched' and None not in periods and
                  len({end for _,end in periods})==1 and len(periods)==2 and
                  {w['mode'] for w in windows.values()}=={'balance','events'},
                  '输入统计期间不一致，禁止跨期间计算。')
        selected[i]=rows
        return rows

    def identity(i,row):
        return {a['name']:row[a['name']] for a in reader.defs[i]['attrs'] if a.get('key')}

    def locate(i,row,label):
        rec=evidence.setdefault((i,label),dict(node=i,group=label,rows=[]))
        item=dict(identity=identity(i,row))
        if hasattr(reader,'locations'):
            item['origin']=reader.locations.get((i,id(row)))
        rec['rows'].append(item)

    def check_months(i,k):
        w=windows[i]
        if not w:return
        keys=w.get('keys',[])
        if w['mode']=='months':
            check(k=='avg' and keys and all(p in (dim or '').split(' + ') for p in keys),
                  '月末快照须按完整粒度求平均。')
            start,end=day(w['start']),day(w['end'])
            count=(end.year-start.year)*12+end.month-start.month+1
            date_field=w['field']
            check(all(all(sampling.filled(row.get(k)) for k in keys) for row in reader.paths[i]),'月末快照粒度字段缺失。')
            groups=sampling.partition(selected[i],keys)
            check(groups.keys()==sampling.partition(reader.paths[i],keys).keys(),'存在整个期间无月末样本的分组。')
            for records in groups.values():
                check(len(records)==count and len({day(r[date_field]) for r in records})==count,
                      '月末快照缺月或重复，无法估算。')
        elif w['mode']=='balance':
            check(keys,'请指定余额唯一粒度。')
            sampling.unique(selected[i],keys,'截止日余额')

    def grouped(node,values):
        if dim:group_nodes.add(node)
        out=defaultdict(list)
        for row,v in zip(selected[node],values,strict=True):
            dimension=dim
            if dim=='按业务身份':
                identity=[a['name'] for a in reader.defs[node]['attrs'] if a.get('key')]
                check(identity and all(sampling.filled(row.get(k)) for k in identity),'分组所需业务身份不完整。')
                label=json.dumps([[k,row[k]] for k in identity],ensure_ascii=False,separators=(',',':'))
            elif dim:
                parts=dim.split(' + ')
                labels=[]
                for part in parts:
                    matches={field for (_,name),sources in fields.items() if name==part for i,field in sources if i==node}
                    check(len(matches)==1,'分组维度没有唯一来源：'+part)
                    value=row.get(next(iter(matches)))
                    check(sampling.filled(value),'分组键缺失。')
                    labels.append([part,value])
                label=labels[0][1] if len(parts)==1 else json.dumps(labels,ensure_ascii=False,separators=(',',':'))
            else:
                label=None
            check(not dim or sampling.filled(label),'分组字段缺失，无法对齐各分支。')
            out[label].append(v)
            locate(node,row,label)
        return out

    def deadline(args,config):
        (i,qty),(j,due),(k,actual),(l,occurred)=args
        check(i is not None and k is not None and i==j and k==l and i!=k,'期限判定需要主记录与明细两组输入。')
        edge=next((t['edge'] for t in reader.tasks if t['node']==k and t['parent']==i),None)
        check(edge and edge['card'] in ('1:1','1:N'),'期限判定要求明确唯一的主记录和关联方向。')
        left,right=zip(*edge['keys'])
        receipts=defaultdict(list)
        for r,v,d in zip(selected[k],actual,occurred,strict=True):
            receipts[sampling.key(r,right)].append((day(d),number(v)))
        tol=number(config.get('tol') or 0)
        method=config.get('method')
        check(tol>=0 and method in ('累计数量大于零','累计达到目标'),'请核对判定方法和容差。')
        results=[]
        for r,v,d in zip(selected[i],qty,due,strict=True):
            hits=receipts.get(sampling.key(r,left))
            check(hits,'明细缺失或条件未命中，不能直接判为未达标。')
            end=day(d)
            amount=sum((q for when,q in hits if when<=end),Decimal(0))
            results.append(int(amount>0 and (method=='累计数量大于零' or amount+tol>=number(v))))
        return i,results

    def compute(config,ancestors):
        cache={}
        def calc(arg,stack):
            idx=arg[0]
            check(type(idx) is int and 0<=idx<len(config['nodes']) and idx not in stack,'指标节点无效或循环。')
            check(len(arg)<=2 and (len(arg)==1 or isinstance(arg[1],str)),'输入字段格式有误。')
            if tuple(arg) in cache:return cache[tuple(arg)]
            n=config['nodes'][idx]
            k=n['k']
            if k=='obj':
                check(len(arg)==2 and arg[1],'缺少输入属性。')
                hits=fields[n['id'],arg[1]]
                check(len(hits)==1,'指标来源字段缺失或角色不唯一。')
                i,field=hits[0]
                used.add(i)
                result=i,[r[field] for r in select_rows(i,n)]
            elif k=='ref':
                mid=n['id']
                check(mid not in ancestors and mid in catalog,'指标引用循环或锁定版本未发布。')
                if mid not in memo:
                    ref=verified(catalog[mid])
                    check(not ref.get('dim') or ref['dim']==dim,'引用指标分组不兼容。')
                    memo[mid]=compute(ref,ancestors|{mid})
                result=None,memo[mid]
            else:
                args=[calc(a,stack|{idx}) for a in n['args']]
                if k=='unmatched':
                    (i,x),(j,y)=args
                    check(i is None and j is None and dim and config['root']==idx and
                          config['nodes'][n['args'][1][0]]['k']=='count' and y.keys()<=x.keys(),
                          '请按相同业务键对照金额和记录数。')
                    check(len(windows)==2 and all(windows.values()) and
                          {w['mode'] for w in windows.values()}=={'balance','events'},
                          '无匹配金额只对照同一截止日的余额与期间事件。')
                    check(all(not w.get('skipEmpty') for w in windows.values()),'事件日期不完整，不能判断无匹配。')
                    missing=x.keys()-y.keys()
                    check(missing,'未发现缺少事件的分组。')
                    exclusions.extend(dict(group=g,reason='期间无匹配记录，业务性质待判断') for g in sorted(missing))
                    result=None,{'待判断':sum(x[g] for g in missing)}
                elif k=='datediff':
                    (i,x),(j,y)=args
                    check(i==j and i is not None,'日期差需要同一明细的日期。')
                    days=[(day(a)-day(b)).days for a,b in zip(x,y,strict=True)]
                    check(all(d>=0 for d in days),'结束日期早于开始日期，需核对。')
                    result=i,days
                elif k=='age':
                    i,x=args[0]
                    check(i is not None,'起算日期必须来自明细。')
                    end=day(n['end'])
                    ages=[(end-day(v)).days for v in x]
                    if any(v<0 for v in ages):
                        check(config['nodes'][config['root']]['k']=='band','存在未来日期，不能按历史记录计算。')
                    result=i,ages
                elif k=='days':
                    i,x=args[0]
                    check(i is None and periods and None not in periods,'期间天数需先汇总并指定起止日。')
                    first,last=next(iter(periods))
                    result=None,{g:v*((last-first).days+1) for g,v in x.items()}
                elif k=='test':
                    i,x=args[0]
                    op=n.get('op')
                    check(i is not None and op in ('=','>','<=') and sampling.filled(n.get('value')),'条件参数无效。')
                    check(all(map(sampling.filled,x)),'条件字段缺失，无法判断。')
                    rhs=n['value']
                    result=i,[int(str(v)==str(rhs) if op=='=' else number(v)>number(rhs) if op=='>' else number(v)<=number(rhs)) for v in x]
                elif k=='allof':
                    (i,x),(j,y)=args
                    check(i==j and i is not None and all(config['nodes'][a[0]]['k'] in ('test','allof') for a in n['args']),
                          '条件组合必须在同一明细上判定。')
                    result=i,[int(a and b) for a,b in zip(x,y,strict=True)]
                elif k=='band':
                    (i,x),(j,y)=args
                    cuts=n.get('cuts')
                    check(i==j and i is not None and not dim,'分段需要同一明细，按区间分组。')
                    check(isinstance(cuts,list) and cuts and all(type(v)==int and v>=0 for v in cuts)
                          and sorted(set(cuts))==cuts,'请按升序填写非负整数区间上界。')
                    totals=defaultdict(Decimal)
                    for row,d,amt in zip(selected[i],x,y,strict=True):
                        d=number(d)
                        check(d==int(d),'分段需要整数天数。')
                        lower=0
                        label='未来日期异常' if d<0 else '>'+str(cuts[-1])
                        if d>=0:
                            for cut in cuts:
                                if d<=cut:
                                    label=f'{lower}–{cut}'
                                    break
                                lower=cut+1
                        totals[label]+=number(amt)
                        locate(i,row,label)
                    result=None,dict(totals)
                elif k=='ontime':
                    check(len(args)==4,'期限达标需要四项输入。')
                    result=deadline(args,config)
                elif k in ('sum','avg','count','distinct','percent'):
                    check(len(args)==1 and args[0][0] is not None,'汇总需要明细输入。')
                    if k=='percent':
                        check(config['nodes'][n['args'][0][0]]['k']=='ontime','达标率需要期限判定结果。')
                    totals={}
                    check_months(args[0][0],k)
                    for label,values in grouped(*args[0]).items():
                        present=[v for v in values if sampling.filled(v)]
                        if k=='count':
                            mode=n.get('countMode','记录数')
                            counts={'记录数':len(values),'非空数':len(present),'空值数':len(values)-len(present),'去重数':len(set(present))}
                            check(mode in counts,'计数范围未识别。')
                            total=Decimal(counts[mode])
                        else:
                            check(len(present)==len(values) and present,'存在缺失值，禁止将部分值作为正式结果。')
                            if k=='distinct':total=Decimal(len(set(present)))
                            else:
                                total=sum(map(number,present))
                                if k in ('avg','percent'):total/=len(present)
                                if k=='percent':total*=100
                        totals[label]=total
                    check(totals,'筛选后无样本，无法汇总。')
                    result=None,totals
                else:
                    check(len(args)==2 and args[0][0]==args[1][0],'四则运算需要相同粒度，请先分别汇总。')
                    def op(x,y):
                        x,y=number(x),number(y)
                        check(k!='div' or y!=0,'分母不能为零。')
                        return x+y if k=='add' else x-y if k=='sub' else x*y if k=='mul' else x/y
                    (node,x),(_,y)=args
                    if node is None:
                        if k=='div' and x.keys()>y.keys() and config.get('allowMissingGroups') is True:
                            denominator=config['nodes'][n['args'][1][0]]
                            check(denominator['k']=='sum' and dim,'仅可跳过明确无记录的分母分组。')
                            col=denominator['args'][0]
                            idx2=config['nodes'][col[0]]
                            check(idx2['k']=='obj' and len(col)==2,'必须明确分母来源。')
                            target=fields[idx2['id'],col[1]][0][0]
                            check(any(t['node']==target and (t.get('edge') or {}).get('optional') for t in reader.tasks),
                                  '缺失分组不是可选明细。')
                            for g in x.keys()-y.keys():
                                exclusions.append(dict(group=g,reason='分母分组无匹配，未计算'))
                            x={g:x[g] for g in y}
                        check(x.keys()==y.keys(),'两侧分组范围不一致，未直接填零。')
                        result=None,{g:op(x[g],y[g]) for g in x}
                    else:
                        result=node,[op(a,b) for a,b in zip(x,y,strict=True)]
            cache[tuple(arg)]=result
            return result
        node,out=calc([config['root']],set())
        check(node is None and out,'需要汇总结果，不能提交明细或空集。')
        return out
    with localcontext() as ctx:
        ctx.prec=64
        totals=compute(cfg,set())
        if dim=='按业务身份':check(len(group_nodes)==1,'跨对象按身份对齐须先明确唯一角色。')
        node=next(iter(group_nodes)) if len(group_nodes)==1 else None
        reader.calculation=dict(formula=cfg,windows=windows,groups=list(evidence.values()),
                                excluded=exclusions,notes=notes)
        return totals,sum(len(selected[i]) for i in used),node

def has_receipt(h,trace,metric,graph=None):
    if not trace:
        return False
    path=h.engine.data_dir/'coordination.sqlite'
    if not path.is_file():
        return False
    with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as db:
        rows=db.execute("SELECT summary FROM receipts WHERE trace=? AND status='completed'",(trace,)).fetchall()
    if len(rows)!=1:
        return False
    info=json.loads(rows[0][0])
    for binding in info.get('pin',{}).get('bindings',[]):
        for t in binding.get('tables',[]):
            current=h.objengine._table(t['id'])
            if not current or not current['enabled'] or current['current_version']!=t['version'] or current['mapping_version']!=t['mapping']:
                return False
    return (info.get('kind')=='verify' and info.get('formula')==digest(metric[15]['cfg'])
        and info.get('unit')==metric[11] and info.get('binding')==(graph is not None)
        and (info.get('graph')==digest(graph) if graph is not None else
             info['pin']['model_id']==metric[15].get('verifyModel')))
