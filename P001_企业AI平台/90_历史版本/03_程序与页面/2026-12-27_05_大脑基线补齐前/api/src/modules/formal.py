"""Full graph reads. No sample substitution, persistent rows or background probes."""
import json
import os
import sqlite3
import time
from contextlib import closing
from decimal import Decimal, InvalidOperation, localcontext
from engine import ApiError
from reuse import canonical
import sampling
from models_engine import read_state


def check(ok, message):
    if not ok:
        raise ApiError(422,'FORMAL_GATE',message)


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
    limit=50000

    def __init__(self,h,info,progress):
        super().__init__(h.objengine)
        self.progress=progress
        self.trace=True
        self.preset=info.get('preset','metric')
        self.deadline=time.monotonic()+90
        self.versions={}
        self.route={}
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
        check(self.locked[tid]['version']==label and 0<v['valid_rows']<=self.limit,'文件版本变化、为空或超过 50000 行。')
        self.versions[tid]=label
        batch=self.preset=='FETCH.04'
        if self.preset=='FETCH.05':
            # The backup never reads a different version, source, user or cache.
            batch=v['valid_rows']>5000
            self.progress('12',primary='whole_file',selected='cursor' if batch else 'whole_file',
                          reason='primary_row_budget' if batch else 'within_budget',retry=False)
        self.route[tid]='cursor' if batch else 'whole_file'
        if not batch:
            return self.de._load_snapshot(t,v)
        path=self.de.data_dir/v['rows_path']
        check(path.stat().st_size<=64000000,'分批读取超过文件大小预算。')
        columns=canonical.unique_header(v['columns'])
        out=[]
        with closing(sqlite3.connect(':memory:')) as db:
            db.execute('PRAGMA temp_store=MEMORY')
            cursor=db.execute("SELECT key,value FROM json_each(?, '$.rows') ORDER BY key",(path.read_text(encoding='utf8'),))
            while True:
                block=cursor.fetchmany(500)
                if not block:break
                check(time.monotonic()<self.deadline,'分批执行超时。')
                for index,raw in block:
                    check(index==len(out) and index<v['valid_rows'],'批次不连续、重复或越界。')
                    cells=json.loads(raw)['cells']
                    out.append({i:cells.get(col,'') for i,col in enumerate(columns)})
                self.progress('10',table=tid,version=label,cursor=len(out),batch_size=len(block),expected=v['valid_rows'])
        return out


def digest(obj):
    import hashlib
    return hashlib.sha256(json.dumps(obj,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()

def execute(h,info,progress,trial=None):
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
    result=reader.result()
    for t,method in reader.route.items():
        progress('10',table=t,read_method=method,version=reader.versions[t])
    check(result['passed'] and time.monotonic()<reader.deadline,'未通过正式完整性或时限校验。')
    result.update(mode='formal',views=[dict(name=model[9]['nodes'][i]['name'],total=len(rows),rows=rows)
                                     for i,rows in reader.paths.items()])
    for task in result['tasks']:
        if task['parent'] is None:task['merge']='完整范围起点'
    result['notes']=[s.replace('样本唯一键','全范围唯一键') for s in result['notes']]
    if trial is not None:
        value,count=evaluate(cfg,reader)
        result['graph_digest']=digest(model[9])
        result['verification']=dict(value=str(value),count=count,unit=trial['unit'].strip())
    result["metrics"]=[]
    for metric,formula in metrics:
        value,count=evaluate(formula,reader)
        stamps=[e['source_time'] for e in reader.evidence if e['kind']=='sap']
        scope=[pin['path_id'],reader.versions,stamps]
        result['metrics'].append(dict(name=metric[0],metric_id=metric[15]['id'],caliber_version=metric[8],unit=metric[11],
            value=str(value),count=count,scope=json.dumps(scope,ensure_ascii=False,sort_keys=True),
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
          and proof[2] in (None,'','全部') and not m.get('custom') and not cfg.get('dim'),'须有一致的未分组、全范围试算依据。')
    supported(cfg)
    return cfg

def supported(cfg):
    check(not cfg.get('dim'),'目前只支持整体统计。')
    check(0<len(cfg['nodes'])<=100 and all(n['k'] in ('obj','sum','avg','count','distinct','add','sub','mul','div')
          for n in cfg['nodes']),'存在尚未接入的统计或引用公式。')


def number(v):
    try:
        d=Decimal(str(v))
        check(d.is_finite() and abs(d.as_tuple().exponent)<=40 and len(d.as_tuple().digits)<=64,'数值超出范围。')
        return d
    except InvalidOperation:
        raise ApiError(422,'BAD_NUMBER','存在非数值或缺失值。') from None


def evaluate(cfg,reader):
    fields={}
    for i,obj in enumerate(reader.defs):
        for a in obj['attrs']:
            for m in a['mappings']:
                src='src_'+m['object_id'].replace('-','_')+'_v'+str(m['object_version_no'])
                fields.setdefault((src,m['attr_name']),[]).append((i,a['name']))
    cache={}
    used=set()
    def calc(arg,stack):
        idx=arg[0]
        check(type(idx) is int and 0<=idx<len(cfg['nodes']) and idx not in stack,'指标节点无效或循环。')
        check(len(arg)<=2 and (len(arg)==1 or isinstance(arg[1],str)),'输入字段格式有误。')
        if tuple(arg) in cache:return cache[tuple(arg)]
        n=cfg['nodes'][idx]
        k=n['k']
        if k=='obj':
            hits=fields.get((n['id'],arg[1]),[])
            check(len(hits)==1,'指标来源字段缺失或角色不唯一。')
            i,field=hits[0]
            used.add(i)
            values=[r.get(field) for r in reader.paths[i]]
            check(values and all(sampling.filled(x) for x in values),'指标输入存在空值。')
            result=(i,values)
        else:
            args=[calc(a,stack|{idx}) for a in n['args']]
            if k in ('sum','avg','count','distinct'):
                check(len(args)==1 and args[0][0] is not None,'汇总需要一个明细输入。')
                v=args[0][1]
                if k in ('count','distinct'):
                    total=Decimal(len(v) if k=='count' else len(set(v)))
                else:
                    total=sum(map(number,v))
                    if k=='avg':total/=len(v)
                result=(None,[total])
            else:
                check(len(args)==2 and args[0][0]==args[1][0],'四则运算需要相同粒度。')
                def op(x,y):
                    x,y=number(x),number(y)
                    check(k!='div' or y!=0,'分母不能为零。')
                    return x+y if k=='add' else x-y if k=='sub' else x*y if k=='mul' else x/y
                result=(args[0][0],[op(x,y) for x,y in zip(args[0][1],args[1][1],strict=True)])
        cache[tuple(arg)]=result
        return result
    with localcontext() as ctx:
        ctx.prec=64
        grain,values=calc([cfg['root']],set())
        check(grain is None and used,'需要汇总到单一指标结果。')
        return values[0],sum(len(reader.paths[i]) for i in used)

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
    return (info.get('kind')=='verify' and info.get('formula')==digest(metric[15]['cfg'])
        and info.get('unit')==metric[11] and info.get('binding')==(graph is not None)
        and (info.get('graph')==digest(graph) if graph is not None else
             info['pin']['model_id']==metric[15].get('verifyModel')))
