"""Version-pinned FETCH orchestration. Never persist samples, raw SQL or credentials."""
import json
import re
import sqlite3
import time
import uuid
from contextlib import contextmanager, closing

import fetch_methods
import graph_instances
import semantics
from engine import ApiError

ROUTES={'/api/flows','/api/flows/trials','/api/capabilities','/api/capabilities/calls',
        '/api/automation/tasks','/api/automation/runs','/api/strategy/versions',
        '/api/strategy/runs','/api/coordination','/api/flows/versions','/api/strategy/metrics'}
SESSION=uuid.uuid4().hex

def require(ok,message,code='INVALID_REQUEST',status=422):
    if not ok:
        raise ApiError(status,code,message)

def encode(x):
    return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(',',':'))

@contextmanager
def ledger(handler):
    path=handler.engine.data_dir/'coordination.sqlite'
    with closing(sqlite3.connect(path,timeout=8)) as db:
        db.row_factory=sqlite3.Row
        db.execute('CREATE TABLE IF NOT EXISTS resources(kind TEXT,id TEXT,version INTEGER,status TEXT,config TEXT,PRIMARY KEY(kind,id,version))')
        db.execute('CREATE TABLE IF NOT EXISTS receipts(operation TEXT PRIMARY KEY,trace TEXT,stamp INTEGER,signature TEXT,session TEXT,status TEXT,summary TEXT)')
        db.execute('BEGIN IMMEDIATE')
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise

def resources(db,kind):
    return [dict(json.loads(r['config']),id=r['id'],version=r['version'],status=r['status'])
            for r in db.execute('SELECT * FROM resources WHERE kind=? ORDER BY rowid DESC',(kind,))]

def receipts(db):
    return [dict(json.loads(r['summary']),operation_id=r['operation'],trace_id=r['trace'],
            stamp=r['stamp'],status='unknown' if r['status']=='running' and r['session']!=SESSION else r['status'])
            for r in db.execute('SELECT * FROM receipts ORDER BY rowid DESC')]

def templates(h):
    rows=json.loads((h.engine.site_dir.parent/'services/standard-flows.v1.json').read_text(encoding='utf8'))
    return [dict(r,flow_id='STRATEGY.'+str(i),version=1,status='definition') for i,r in enumerate(rows[:-1],1)]+[
        dict(rows[-1],flow_id='FETCH',version=1,status='definition')]

def context(h):
    cat=semantics.directory(h)
    methods=fetch_methods.catalog(h.engine.data_dir)
    sources={s['id']:s for s in h.objengine.store.list_sources()}
    tables={t['id']:t for t in h.objengine.store.list_tables()}
    capabilities=[]
    for m in methods['items']:
        code=m['code']
        instances=[]
        if m.get('adapter'):
            for sid,s in sources.items():
                if (s['kind']=='SAP')!=(code=='D04.RFC'):continue
                count=sum(1 for t in tables.values() if t['source_id']==sid and t['enabled'])
                if count:instances.append(dict(id=sid,name=s['name'],tables=count))
        state='已停用' if not m['enabled'] else '执行器未接入' if not m.get('adapter') else '已登记实例，连接待验证' if instances else '未绑定实例'
        capabilities.append(dict(capability_id=code,version=1,status=state,name=m['name'],
            adapter=m.get('adapter'),enabled=m['enabled'],instances=instances,usage=m['usage']))
    for code,name,adapter in [('SEMANTIC','术语与路径解析','企业大脑 · 规则匹配'),('PLAN','查询计划编译','企业大脑 · 编译器 v2')]:
        capabilities.append(dict(capability_id=code,version=1,status='本地可用',name=name,adapter=adapter,instances=[],enabled=True))
    models=[]
    for x in cat['models']:
        r=x['row']
        if r[2]!=1:continue
        errors=[c['node']+' · '+c['actual'] for c in x['checks'] if c['severity']=='阻断']
        binds=[]
        inactive=[]
        for task in x['tasks']:
            obj=next(o for o in cat['biz'] if o['id']==task['name'].rsplit(' · ',1)[1] and o['v']==int(task['name'].rsplit(' · ',2)[1][1:]))
            if not obj['active']:inactive.append(task['name'])
            refs={(oid,v) for oid,v,*_ in obj['refs']}
            tids={f['table_id'] for d in cat['data'] if (d['id'],d['v']) in refs for f in d['fields'] if f.get('table_id')}
            ids={tables[t]['source_id'] for t in tids if t in tables}
            if len(ids)!=1:
                errors.append(task['name']+' · 无唯一来源实例');continue
            sid=next(iter(ids))
            code='D04.RFC' if task.get('adapter')=='SAP RFC' else 'D07.FILE'
            cap=next(c for c in capabilities if c['capability_id']==code)
            if not cap['enabled'] or not any(z['id']==sid for z in cap['instances']):
                errors.append(task['name']+' · 方式停用或无对应实例')
            pre=task.get('preview') or {}
            if pre.get('strategy_status')=='requires_registered_adapter' or (task['parent'] is None and pre.get('strategy_status')=='requires_source_upgrade'):
                errors.append(task['name']+' · 源端未启用该执行策略')
            binds.append(dict(node=task['node'],parent=task['parent'],object=task['name'],method_code=code,
                source_id=sid,source=sources[sid]['name'],capability_ref=cap['adapter'],contract_version=1,
                plan_id=pre.get('plan_id'),strategy=pre.get('strategy'),risk=pre.get('risk_flags',[])))
        models.append(dict(model_id=r[15]['id'],version=r[8],name=r[0],path_id=x['path_id'],
            catalog_revision=methods['revision'],inactive=inactive,bindings=binds,errors=errors,metrics=r[15].get('bindings') or []))
    return dict(models=models,capabilities=capabilities,revision=methods['revision'],errors=cat['errors'])

def lock(m):
    return {k:m[k] for k in ('model_id','version','path_id','catalog_revision','bindings')}

def resolve(ctx,pin):
    m=next((x for x in ctx['models'] if x['model_id']==pin.get('model_id')),None)
    require(m and lock(m)==pin,'模型、能力、路径或目录已变更，请重新核对版本。','VERSION_CONFLICT',409)
    require(not m['errors'] and m['bindings'],'；'.join(m['errors']) or '没有可执行绑定','NO_INSTANCE',409)
    return m

def title(body):
    s=body.get('name')
    require(isinstance(s,str) and 0<len(s.strip())<=80,'请填写名称，最多 80 字。')
    return s.strip()

def selected(items,key,version):
    row=next((r for r in items if r['id']==key and r['version']==version),None)
    require(row,'目标版本不存在，请刷新。','VERSION_CONFLICT',409)
    return row

def save(db,kind,config,status='draft',key=None,version=1):
    key=key or uuid.uuid4().hex
    db.execute('INSERT INTO resources VALUES(?,?,?,?,?)',(kind,key,version,status,encode(config)))
    return dict(id=key,version=version,status=status)

def manage(db,ctx,kind,b):
    action=b.get('action')
    rows=resources(db,kind)
    if kind=='flow' and action in ('derive','revise'):
        name=title(b)
        m=resolve(ctx,b['pin'])
        preset=b.get('preset')
        require(preset in ['FETCH.0'+str(i) for i in range(1,6)],'请选择标准预设。')
        config=dict(name=name,preset=preset,pin=lock(m),model=m['name'],template_version=1)
        if action=='derive':return save(db,kind,config)
        r=selected(rows,b['id'],b['version'])
        require(max(x['version'] for x in rows if x['id']==r['id'])==r['version'],'版本已变化。')
        return save(db,kind,config,key=r['id'],version=r['version']+1)
    if kind=='task' and action=='create':
        flow=selected(resources(db,'flow'),b['flow_id'],b['version'])
        require(flow['status']=='active','须先启用目标流程。')
        if b.get('interval'):
            require(not resolve(ctx,flow['pin'])['inactive'],'停用或历史引用仅供手工复核，不能定时运行。')
        resolve(ctx,flow['pin'])
        return save(db,kind,dict(name=title(b),flow_id=flow['id'],flow_name=flow['name'],
                                flow_version=flow['version'],pin=flow['pin'],interval=schedule(db,kind,b),start=int(time.time())),'active')
    r=selected(rows,b['id'],b['version'])
    change={'flow':{'validate':('draft','validated'),'publish':('validated','published'),
                    'enable':('published','active'),'disable':('active','published')},
            'task':{'enable':('paused','active'),'disable':('active','paused')}}[kind].get(action)
    require(change and change[0]==r['status'],'当前状态不允许此操作，请刷新。')
    if action!='disable':
        resolve(ctx,r['pin'])
        if kind=='flow':
            require(r['preset']=='FETCH.03','此预设的正式执行器尚未接通，只能保存定义。','NOT_CONNECTED',409)
        else:
            flow=selected(resources(db,'flow'),r['flow_id'],r['flow_version'])
            require(flow['status']=='active','任务锁定的流程版本未启用。')
    if kind=='task' and action=='enable':
        cfg=json.loads(db.execute('SELECT config FROM resources WHERE id=? AND version=? AND kind=?',
                                   (r['id'],r['version'],kind)).fetchone()[0])
        cfg['start']=int(time.time())
        db.execute('UPDATE resources SET config=? WHERE id=? AND version=? AND kind=?',
                   (encode(cfg),r['id'],r['version'],kind))
    if kind=='flow' and action=='enable':
        db.execute("UPDATE resources SET status='published' WHERE kind='flow' AND id=? AND status='active'",(r['id'],))
    db.execute('UPDATE resources SET status=? WHERE kind=? AND id=? AND version=?',(change[1],kind,r['id'],r['version']))
    return dict(id=r['id'],version=r['version'],status=change[1])

def target(db,ctx,path,b):
    task=None
    if path=='/api/automation/runs':
        task=selected(resources(db,'task'),b['task_id'],b['version'])
        if b.get('operation_id','').startswith('timer_'):
            require(task.get('interval') and b['operation_id'].startswith('timer_'+task['id']+'_'+str(task['start'])+'_'),
                    '调度周期已变更。','TASK_DISABLED',409)
        require(task['status']=='active','任务已暂停。','TASK_DISABLED',409)
        fid,v=task['flow_id'],task['flow_version']
    else:
        fid,v=b['flow_id'],b['version']
    flow=selected(resources(db,'flow'),fid,v)
    require(flow['status']=='active' and flow['preset']=='FETCH.03','请先启用已校验的取样流程。','INVALID_FLOW',409)
    model=resolve(ctx,flow['pin'])
    if task and task.get('interval'):require(not model['inactive'],'存在非当前引用，请核查后重新绑定。')
    if path=='/api/capabilities/calls':
        require(b.get('step_id')=='09' and b.get('flow_run_id')==b['trace_id']
                and {c['method_code'] for c in model['bindings']}=={b.get('capability_id')},
                '请通过绑定的执行节点调用。')
    return dict(kind='sample',flow_id=fid,flow_version=v,flow_name=flow['name'],
        task_id=task and task['id'],model=model['name'],pin=flow['pin'])

def infer(db,ctx,b):
    refs=b.get('metric_results')
    require(isinstance(refs,list) and refs,'先等任务执行完成，并选择指标再推演','INVALID_METRICS')
    require(all(type(x.get('caliber_version')) is int and isinstance(x.get('request_id'),str) for x in refs),'指标引用格式无效。')
    require(len({x['request_id'] for x in refs})==len(refs),'指标结果不能重复。','INVALID_METRICS')
    records=resources(db,'metric')
    metrics=[]
    for ref in refs:
        rec=next((x for x in records if x['id']==ref['request_id'] and x['version']==ref['caliber_version']
                  and x['status']=='completed'),None)
        require(rec,'未找到已完成的正式指标结果。','RESULT_NOT_READY',409)
        current=resolve(ctx,rec['pin'])
        require(any(x['id']==rec['metric_id'] and x['v']==rec['version'] and x['state']=='通过'
                    for x in current['metrics']),'指标绑定已变化，请重新核对。','INVALID_METRICS')
        metrics.append(rec)
    require(all(x['pin']==metrics[0]['pin'] and x['scope']==metrics[0]['scope'] for x in metrics),
            '所选结果的版本、来源或范围不一致。','INVALID_METRICS')
    # An analysis request is not an inference result.
    return save(db,'strategy',dict(name=title(b),metric_results=refs,trace_id=b['trace_id'],
                pin=metrics[0]['pin']),'awaiting_inference')

def token(b,key):
    s=b.get(key)
    require(isinstance(s,str) and re.fullmatch('[a-zA-Z0-9_-]{1,96}',s),'缺少有效的操作号或追踪号。')
    return s

def post(h,path,b,scheduled=False):
    require(isinstance(b,dict),'请求格式错误。')
    op,trace=token(b,'operation_id'),token(b,'trace_id')
    require(scheduled or not op.startswith('timer_'),'此操作号仅供调度器使用。')
    import hashlib
    signature=hashlib.sha256(encode([path,b]).encode()).hexdigest()
    ctx=context(h)
    with ledger(h) as db:
        prior=db.execute('SELECT * FROM receipts WHERE operation=?',(op,)).fetchone()
        if prior:
            require(signature==prior['signature'],'同一操作号不能变更参数。','OPERATION_CONFLICT',409)
            state=prior['status']
            if state=='running' and prior['session']!=SESSION:state='unknown'
            raise ApiError(409,'REPLAY','已受理过此操作，未重复执行。原状态 '+state,dict(trace_id=prior['trace']))
        if path=='/api/automation/runs' and b.get('action')=='review':
            original=token(b,'original_id')
            prev=next((r for r in receipts(db) if r['operation_id']==original),None)
            require(prev and prev['status']=='unknown' and b.get('verified') is True,'仅允许人工核查结果未知的执行。')
            db.execute("UPDATE receipts SET status='reviewed' WHERE operation=?",(original,))
            info=dict(kind='review',original_id=original,original_trace=prev['trace_id'])
            result=dict(status='reviewed')
        elif path in ('/api/flows/versions','/api/automation/tasks'):
            kind='flow' if path.endswith('versions') else 'task'
            result=manage(db,ctx,kind,b)
            info=dict(kind=kind,action=b['action'],**result)
        elif path=='/api/strategy/runs':
            result=infer(db,ctx,b)
            info=dict(kind='strategy',**result)
        elif path=='/api/strategy/metrics':
            info=dict(kind='metric',pin=lock(resolve(ctx,b['pin'])),metric_id=b['metric_id'])
            result=None
        else:
            info=target(db,ctx,path,b)
            info['trigger']='scheduled' if scheduled else 'manual'
            for prev in receipts(db):
                if prev.get('flow_id')==info['flow_id'] and prev['status'] in ('running','unknown'):
                    raise ApiError(409,'BUSY','原执行仍在运行或回执未知，请先核对 '+prev['trace_id'])
            result=None
        db.execute('INSERT INTO receipts VALUES(?,?,?,?,?,?,?)',(op,trace,int(time.time()),signature,SESSION,
            'completed' if result else 'running',encode(info)))
    if result:return dict(result,trace_id=trace,operation_id=op)
    started=time.monotonic()
    def progress(step,**details):
        info['step']=step
        info.setdefault('events',[]).append(dict(step=step,ms=int((time.monotonic()-started)*1000),**details))
        with ledger(h) as db:
            db.execute('UPDATE receipts SET summary=? WHERE operation=?',(encode(info),op))
        if step=='07':
            binding=next((r for r in info['pin']['bindings'] if r['node']==details['node']),None)
            require(binding and binding['method_code']==details['method'],'节点执行方式已变化。','VERSION_CONFLICT',409)
        if step=='09':
            require(any(x['source_id']==details['source_id'] and x['method_code']==details['method']
                        for x in info['pin']['bindings']),'执行来源与锁定绑定不一致。','VERSION_CONFLICT',409)
            require(fetch_methods.catalog(h.engine.data_dir)['revision']==info['pin']['catalog_revision'],
                    '取数方式目录已变化，须重新校验。','VERSION_CONFLICT',409)
    status='unknown'
    try:
        if info['kind']=='metric':
            progress('04',metric=info['metric_id'])
            metric=calculate(h,info)
            progress('13',count=metric['count'])
            with ledger(h) as db:
                result=save(db,'metric',dict(metric,trace_id=trace,pin=info['pin']),'completed',version=metric['caliber_version'])
            info['request_id']=result['id']
            status='completed'
            progress('14')
        else:
            pin=info['pin']
            progress('01',trigger=info['trigger'])
            result=graph_instances.query(h,dict(model_id=pin['model_id'],version=pin['version'],path_id=pin['path_id']),progress=progress)
            info['checks']=[dict(rule=r['rule'],version=r['version'],severity=r['severity']) for r in result['reports']]
            info['quality']=result['quality']
            if result['passed']:
                progress('13',mode=result['mode'])
            else:
                info['failed_step']=info['step']
                info['error']='SAMPLE_CHECK'
            info['plans']=[dict(plan_id=p['plan_id'],strategy=p['strategy']) for p in result['plans']]
            info['sources']=[{k:v.get(k) for k in ('kind','source_time','returned','plan_id','version')} for v in result['evidence']]
            status='completed' if result['passed'] else 'failed'
            if result['passed']:
                resolve(context(h),pin)
            progress('14' if result['passed'] else '15')
        return dict(result,trace_id=trace,operation_id=op,run_status=status)
    except ApiError as e:
        status='unknown' if e.status==504 else 'failed'
        info.update(error=e.code,failed_step=info.get('step'))
        if e.code in ('SAP_PROTOCOL','SAP_SDK') and info.get('failed_step')=='09':
            status='unknown'
        if e.code.startswith('SAP_'):
            progress('12',code=e.code,retry=False)
        progress('15',code=e.code)
        e.details.update(operation_id=op,trace_id=trace)
        raise
    finally:
        info['elapsed_ms']=int((time.monotonic()-started)*1000)
        with ledger(h) as db:
            db.execute('UPDATE receipts SET status=?,summary=? WHERE operation=?',(status,encode(info),op))

def read(h,path):
    ctx=context(h)
    with ledger(h) as db:
        flows=resources(db,'flow')
        tasks=resources(db,'task')
        runs=receipts(db)
        metrics=resources(db,'metric')
        strategies=resources(db,'strategy')
    for row in flows:row['flow_id']=row['id']
    for row in tasks:row['task_id']=row['id']
    for row in strategies:row.update(strategy_id=row['id'],revision_no=row['version'])
    sets={'/api/flows':templates(h)+flows,'/api/capabilities':ctx['capabilities'],
        '/api/automation/tasks':tasks,'/api/automation/runs':runs,
        '/api/strategy/versions':strategies,'/api/strategy/metrics':metrics}
    if path in sets:return dict(items=sets[path])
    require(path=='/api/coordination','此接口不支持读取。','METHOD',405)
    return dict(ctx,flows=flows,tasks=tasks,runs=runs,metrics=metrics,strategies=strategies)

def service(h,method,path):
    if method=='GET':return h.send_json(200,read(h,path))
    require(method=='POST' and path in {'/api/flows/versions','/api/flows/trials','/api/automation/tasks',
            '/api/automation/runs','/api/strategy/runs','/api/strategy/metrics','/api/capabilities/calls'},
            '操作不支持。','METHOD',405)
    try:
        result=post(h,path,h._read_json())
    except (KeyError,TypeError,IndexError,ValueError,AttributeError):
        raise ApiError(422,'INVALID_INPUT','缺少必要字段或配置格式不正确。') from None
    return h.send_json(200,result)

def calculate(h,info):
    """Restricted full locked file aggregate. No preview or sample can enter here."""
    from decimal import Decimal, InvalidOperation, Inexact, localcontext
    from models_engine import read_state
    import sampling
    pin=info['pin']
    require(not resolve(context(h),pin)['inactive'],'正式指标需当前生效的业务对象。')
    require(len(pin['bindings'])==1 and pin['bindings'][0]['method_code']=='D07.FILE',
            '当前全量指标执行仅接入单对象文件来源，不能用 SAP 临时样本替代。','NOT_CONNECTED',409)
    fetch_methods.sample_method(h.engine.data_dir,False)
    with closing(sqlite3.connect(h.model_db.as_uri()+'?mode=ro',uri=True)) as db:
        state=read_state(db)['state']
    model=next((x for x in state['models'] if x[15]['id']==pin['model_id'] and x[2]==1),None)
    metric=next((x for x in state['metrics'] if x[15]['id']==info['metric_id'] and x[2]==1),None)
    require(model and metric and metric[15].get('checked') is True and
            any(b['id']==info['metric_id'] and b['v']==metric[8] and b['state']=='通过'
                for b in model[15]['bindings']),'须引用已发布、试算及绑定通过的指标。')
    require(all(model[15].get(k) in (None,'','全部') for k in ('fixed','def')),'暂不支持有限定条件的模型。')
    from inventory_query import sum_input
    try:
        src,field=sum_input(metric)
    except ApiError:
        raise ApiError(422,'UNSUPPORTED_METRIC','仅支持全范围、未分组、已核验的直接求和指标。') from None
    sampler=sampling.Sampler(h.objengine)
    _,v,oid=model[9]['nodes'][0]['name'].rsplit(' · ',2)
    obj=sampler.version(oid,int(v[1:]),True)
    require(len(obj['objects'])==1,'全量文件执行仅支持单一来源。')
    ref=obj['objects'][0]
    did,num=ref['object_id'],ref['version_no']
    require(src=='src_'+did.replace('-','_')+'_v'+str(num),'指标来源与锁定模型不一致。')
    require(any(m['attr_name']==field and m['object_id']==did and m['object_version_no']==num
                for a in obj['attrs'] for m in a['mappings']),'指标字段未映射至业务对象。')
    version=next((x for x in h.objengine.store.list_object_versions(did) if x['version_no']==num),None)
    require(version and version['state']=='published','数据对象版本已失效。','VERSION_CONFLICT',409)
    d=version['definition']
    require(not d.get('joins') and version['validation'].get('ok'),'仅支持通过校验的单表文件。')
    table=h.objengine._table(d['main_table_id'])
    require(table['file_format']!='sap_metadata' and table['enabled'],'文件未启用。')
    require(h.objengine._table_ready(table)[0],'源表已失效，须重新确认。')
    label=version['validation']['computed']['tables'][0]['version_label']
    snapshot=h.objengine.store.get_version(table['id'],label)
    require(table.get('current_version')==label and snapshot and snapshot['status']=='usable' and snapshot['valid_rows']>0,'锁定文件不可用。')
    def position(name):
        m=next((a['mapping'] for a in d['attributes'] if a['name']==name),None)
        require(m and m['type']=='direct' and m['table_id']==table['id'],'需要直接字段映射。')
        return m['pos']
    keys=[position(a['mappings'][0]['attr_name']) for a in obj['attrs'] if a.get('key')]
    col=position(field)
    rows=h.objengine._load_snapshot(table,snapshot)
    require(keys and len(rows)==snapshot['valid_rows'],'业务身份或全量记录不完整。')
    seen=set()
    with localcontext() as dec:
        dec.prec=64
        total=Decimal(0)
        for row in rows:
            key=tuple(row.get(k) for k in keys)
            require(all(map(sampling.filled,key)) and key not in seen,'全量身份缺失或重复。')
            seen.add(key)
            try:value=Decimal(str(row.get(col)))
            except InvalidOperation:raise ApiError(422,'BAD_NUMBER','存在非数值或缺失值。') from None
            require(value.is_finite() and -40<=value.as_tuple().exponent<=40,'数值超出范围。')
            total+=value
        require(not dec.flags[Inexact],'数值超出精度。')
    resolve(context(h),pin)
    return dict(name=metric[0],metric_id=info['metric_id'],caliber_version=metric[8],unit=metric[11],
                value=str(total),count=len(rows),scope=table['id']+'@'+label,field=field,source_version=label)

def schedule(db,kind,b):
    if kind!='task':return None
    minutes=b.get('interval',0)
    require(type(minutes) is int and (minutes==0 or 5<=minutes<=43200),'间隔应为 5 至 43200 分钟，0 代表仅手动。')
    require(not minutes or b.get('schedule_confirmed') is True,'请明确确认定时读取来源。')
    return minutes

def tick(h):
    now=int(time.time())
    with ledger(h) as db:
        tasks=resources(db,'task')
        history=receipts(db)
    for task in tasks:
        seconds=task.get('interval',0)*60
        if task['status']!='active' or not seconds:continue
        slot=(now-task['start'])//seconds
        if slot<1:continue
        op='timer_'+task['id']+'_'+str(task['start'])+'_'+str(slot)
        if any(r['operation_id']==op or (r.get('task_id')==task['id'] and r['stamp']>=task['start'] and r['status'] in ('unknown','running','failed')) for r in history):continue
        try:
            post(h,'/api/automation/runs',dict(task_id=task['id'],version=task['version'],
                operation_id=op,trace_id=op),scheduled=True)
        except ApiError as exc:
            # A failed preflight must be visible, including version drift.
            if exc.code not in ('REPLAY','TASK_DISABLED'):
                with ledger(h) as db:
                    db.execute('INSERT OR IGNORE INTO receipts VALUES(?,?,?,?,?,?,?)',
                        (op,op,now,'blocked',SESSION,'failed',encode(dict(kind='schedule',task_id=task['id'],error=exc.code))))

def start_clock(h):
    import threading
    import logging
    def loop():
        while True:
            time.sleep(30)
            try:tick(h)
            except Exception as exc:
                logging.getLogger(__name__).error('调度检查失败 %s',type(exc).__name__)
    threading.Thread(target=loop,daemon=True,name='coordination-clock').start()
