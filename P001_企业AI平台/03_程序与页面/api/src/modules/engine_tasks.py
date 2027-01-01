"""Versioned task contract and the five-engine task ledger."""
import json, sqlite3, time, uuid, hashlib
from contextlib import closing
from pathlib import Path
import decision_models
import engine_graph, engine_strategy
import capability_runtime as runtime
from engine import ApiError

POLICY=json.loads((Path(__file__).parent.parent/'config/engine_tasks.json').read_text(encoding='utf8'))
SCHEMA='engine.v1'
ENGINES={'data','metric','graph','analysis','strategy'}
ORDER={name:i for i,name in enumerate(('data','metric','graph','analysis','strategy'))}
def require(ok,msg,code='TASK_INVALID',status=422):
    if not ok: raise ApiError(status,code,msg)
def token(v): return isinstance(v,str) and 1<=len(v.strip())<=128
def db_for(h):
    db=sqlite3.connect(h.engine.data_dir/'coordination.sqlite',timeout=8)
    db.row_factory=sqlite3.Row
    db.execute('''CREATE TABLE IF NOT EXISTS engine_tasks(task_id TEXT PRIMARY KEY,request_id TEXT NOT NULL,signature TEXT NOT NULL,engine TEXT NOT NULL,purpose TEXT NOT NULL,context_version TEXT NOT NULL,attempt INTEGER NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL,body TEXT NOT NULL,result TEXT,reasons TEXT,trace TEXT)''')
    db.execute('CREATE UNIQUE INDEX IF NOT EXISTS engine_tasks_request ON engine_tasks(request_id)')
    db.execute('CREATE TABLE IF NOT EXISTS decision_models(model_id TEXT,version INTEGER,name TEXT,status TEXT,config TEXT,created INTEGER,PRIMARY KEY(model_id,version))')
    db.commit(); return db
SESSION=uuid.uuid4().hex
def as_dict(row):
    d=dict(row); d['body']=json.loads(d['body']);d['result']=json.loads(d['result']) if d['result'] else None;d['reasons']=json.loads(d['reasons'] or '[]');d['trace']=json.loads(d['trace'] or '{}')
    if d['status'] in ('running','queued') and d['trace'].get('session')!=SESSION:
        d['status']='unknown'
        d['trace']['status']='unknown'
        d['reasons']=['未取得原进程的最终结果，禁止直接重试。']
    return d
def validate(t):
    require(isinstance(t,dict),'task 必须是对象。')
    for k in ('taskId','requestId','purpose','contextVersion'): require(token(t.get(k)),'缺少 '+k+'。')
    require(t.get('engine') in ENGINES,'engine 必须是五引擎之一。')
    require(isinstance(t.get('params'),dict) and isinstance(t.get('constraints',{}),dict),'params 或 constraints 格式无效。')
    if 'businessRequestId' in t:
        require(token(t['businessRequestId']),'业务目标编号不能为空。')
    for key,alias in [('traceId','trace_id'),('operationId','operation_id')]:
        if alias in t:
            require(t.get(key,t[alias])==t[alias],'追踪标识不一致。')
            t=dict(t)
            t[key]=t.pop(alias)
    for k in ('traceId','operationId'):
        require(k not in t or token(t[k]),'追踪号或操作号无效。')
    if t.get('engine')=='analysis':
        require(isinstance(t['params'].get('model'),dict),'必须指定决策模型。')
        model=t['params']['model']
        require(type(model.get('version')) is int and token(model.get('model_id')),
                '决策模型必须携带已登记的模型编号和版本。','VERSION_CONFLICT',409)
    return t
def sig(t): return hashlib.sha256(json.dumps(t,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def trace(t,status='completed',**extra):
    # Keep the contract identifiers in the execution fact so a result can be
    # traced back without inventing a second task registry.
    links={k:t[k] for k in ('businessRequestId','flowId','flowVersion','nodeId','operationId','traceId') if t.get(k) is not None}
    return dict(taskId=t['taskId'],requestId=t['requestId'],engine=t['engine'],status=status,**links,**extra)
@runtime.governed('DATA.RESOLVE')
def delegate_data(t):
    return {'method':'DELEGATE_DATA_ENGINE','recommended':False,'degraded':True,'evidenceRefs':t.get('evidenceRefs',[]),'reasons':['请通过现有正式数据查询入口执行，统一任务只负责登记和追踪。']}
@runtime.governed('METRIC.EXECUTE')
def delegate_metric(t):
    return {'method':'DELEGATE_METRIC_ENGINE','recommended':False,'degraded':True,'evidenceRefs':t.get('evidenceRefs',[]),'reasons':['请通过现有正式指标计算入口执行，统一任务只负责登记和追踪。']}
def execute(h,t):
    if t['engine']=='analysis': return decision_models.solve(t)
    if t['engine']=='data': return delegate_data(t)
    if t['engine']=='metric': return delegate_metric(t)
    if t['engine']=='graph': return engine_graph.query(h,t)
    if t['engine']=='strategy': return engine_strategy.compose(t)
    raise ApiError(422,'ENGINE_UNSUPPORTED','未登记的引擎。')
def service(h,b):
    action=b.get('action','list'); now=int(time.time())
    with closing(db_for(h)) as db:
        if action=='list':
            return {'items':[as_dict(r) for r in db.execute('SELECT * FROM engine_tasks ORDER BY updated DESC LIMIT 100')]}
        if action in ('adoption.get','adoption.prepare','adoption.commit','adoption.revoke','adoption.conflict','adoption.feedback','adoption.optimize'):
            import engine_strategy
            b=dict(b);b['action']=action.split('.',1)[1]
            return engine_strategy.adopt(h,db,b)
        if action=='define':
            require('version' not in b or type(b['version']) is int and b['version']>0,'版本必须为正整数。')
            require('model_id' not in b or token(b['model_id']),'模型编号无效。')
            db.execute('BEGIN IMMEDIATE')
            model=decision_models.define(b); model['model_id']=model.get('model_id') or uuid.uuid4().hex
            previous=db.execute('SELECT max(version) AS v FROM decision_models WHERE model_id=?',(model['model_id'],)).fetchone()['v']
            version=b.get('version',(previous or 0)+1)
            require(version>(previous or 0),'必须登记新版本。','VERSION_CONFLICT',409)
            model['version']=version
            db.execute('INSERT INTO decision_models VALUES(?,?,?,?,?,?)',(model['model_id'],version,model['name'],'active',json.dumps(model,ensure_ascii=False),now));db.commit()
            return {'model':model,'status':'defined'}
        if action=='get':
            row=db.execute('SELECT * FROM engine_tasks WHERE task_id=?',(b.get('taskId'),)).fetchone(); require(row,'任务不存在。','TASK_NOT_FOUND',404); return as_dict(row)
        if action=='cancel':
            raise ApiError(409,'TASK_NOT_RUNNING','仅支持同步求解，无法承诺中断或撤销已发送操作。')
        require(action in ('retry','submit','run'),'不支持的任务操作。')
        require(not b.get('asynchronous'),'没有异步消费者，请使用同步执行。','ASYNC_UNAVAILABLE')
        db.execute('BEGIN IMMEDIATE')
        old=None
        if action=='retry':
            row=db.execute('SELECT * FROM engine_tasks WHERE task_id=?',(b.get('taskId'),)).fetchone()
            require(row,'任务不存在。','TASK_NOT_FOUND',404)
            old=as_dict(row)
            require(old['engine']=='analysis' and old['status']=='timed_out' and
                    old['trace'].get('returned') and old['attempt']==b.get('attempt'),
                    '仅允许重试已结束的超时本地分析，请核对尝试次数及原结果。','UNSAFE_RETRY',409)
            require(old['attempt']<POLICY['maxAttempts'],'超过最大重试次数。','RETRY_EXHAUSTED')
            t=validate(old['body'])
            require(sig(t)==old['signature'],'原始任务已改变。','TASK_CONFLICT',409)
        else:
            t=validate(b.get('task'))
            require(not t.get('asynchronous'),'没有异步消费者。','ASYNC_UNAVAILABLE')
            for key,alias in [('traceId','trace_id'),('operationId','operation_id')]:
                for field in (key,alias):
                    if field in b:
                        require(token(b[field]) and t.get(key,b[field])==b[field],'上游标识不一致。')
                        t[key]=b[field]
            for field,key,code in [('task_id','taskId','TASK_CONFLICT'),('request_id','requestId','REQUEST_CONFLICT')]:
                row=db.execute('SELECT * FROM engine_tasks WHERE '+field+'=?',(t[key],)).fetchone()
                if row:
                    require(row['signature']==sig(t),'标识已用于不同请求。',code,409)
                    return as_dict(row)
        timeout=b.get('timeoutMs',t.get('timeoutMs',POLICY['timeoutMs']))
        require(type(timeout) is int and 0<timeout<=POLICY['maxTimeoutMs'],'超出支持的超时范围。')
        return _run(h,db,t,old,now,timeout)

def _run(h,db,t,old,now,timeout):
    work=t
    attempt=old['attempt']+1 if old else 1
    root=old['trace']['traceId'] if old else t.get('traceId') or uuid.uuid4().hex
    rec=trace(t,'running',attempt=attempt,contextVersion=t['contextVersion'],objectRefs=t.get('objectRefs',[]),
              evidenceRefs=t.get('evidenceRefs',[]),dependencyOrder=list(ORDER),session=SESSION,timeoutMs=timeout)
    rec['traceId']=root
    if t['engine']=='strategy' and 'decisionTaskId' in t['params']:
        prior=db.execute("SELECT * FROM engine_tasks WHERE task_id=? AND engine='analysis' AND status='completed'",
                         (t['params']['decisionTaskId'],)).fetchone()
        require(prior and prior['context_version']==t['contextVersion'],'未找到同一上下文的已完成决策。','DECISION_NOT_READY',409)
        decision=as_dict(prior)
        require(decision['trace'].get('modelSource') and decision['body'].get('businessRequestId')==t.get('businessRequestId'),
                '缺少模型版本或业务目标不一致。','DECISION_NOT_READY',409)
        if t.get('businessRequestId'):
            require(decision['body'].get('constraints',{})==t.get('constraints',{})
                    and decision['body'].get('objectRefs',[])==t.get('objectRefs',[]),
                    '业务目标的对象范围或约束已变化，请重新决策。','DECISION_NOT_READY',409)
        require('decisionResult' not in t['params'],'已指定决策任务，请勿重复提交结果。')
        rec['decisionTaskId']=prior['task_id']
        rec['decisionTraceId']=decision['trace']['traceId']
        work=dict(t,params=dict(t['params'],decisionResult=decision['result']))
    if t['engine']=='analysis':
        ref=t['params']['model']
        row=db.execute("SELECT config FROM decision_models WHERE model_id=? AND version=? AND status='active'",
                       (ref['model_id'],ref['version'])).fetchone()
        require(row,'模型版本未启用。','VERSION_CONFLICT',409)
        model=json.loads(row['config'])
        require(model.get('objective')=='maximize' and all(k in model and sig(model[k])==sig(v) for k,v in ref.items()),
                '决策配置与发布版本不一致，请登记新版本。','MODEL_CONFIG_CONFLICT',409)
        work=dict(t,params=dict(t['params'],model=model))
        rec['modelSource']=dict(source='decision_models',**model)
        if old:
            require(old['trace'].get('modelSource')==rec['modelSource'],'模型配置已改变。','VERSION_CONFLICT',409)
    if old:
        prior=dict(old['trace'])
        rec['history']=prior.pop('history',[])+[dict(trace=prior,result=old['result'],reasons=old['reasons'])]
        db.execute("UPDATE engine_tasks SET attempt=?,status='running',updated=?,trace=?,result=NULL,reasons='[]' WHERE task_id=?",
                   (attempt,now,json.dumps(rec),t['taskId']))
    else:
        db.execute('INSERT INTO engine_tasks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                   (t['taskId'],t['requestId'],sig(t),t['engine'],t['purpose'],t['contextVersion'],1,'running',now,now,
                    json.dumps(t,ensure_ascii=False),None,'[]',json.dumps(rec)))
    db.commit()
    runtime.link(root,task_id=t['taskId'],flow_id=t.get('flowId'),flow_version=t.get('flowVersion'))
    started=time.monotonic()
    result=None
    try:
        result=execute(h,work)
        rec['returned']=True
        status='degraded' if result.get('degraded') else 'completed'
        reasons=result.get('reasons',[])
        if timeout and (time.monotonic()-started)*1000>timeout:
            status='timed_out'
            reasons=['计算已返回但超过时限，结果不可采纳。']
            result=dict(result,recommended=False,degraded=True)
    except Exception as exc:
        status='failed' if isinstance(exc,ApiError) and exc.status<500 else 'unknown'
        reasons=[getattr(exc,'code',type(exc).__name__)]
        raise
    finally:
        rec.update(status=status,elapsedMs=round((time.monotonic()-started)*1000,3),degraded=bool(result and result.get('degraded')))
        db.execute("UPDATE engine_tasks SET status=?,updated=?,result=?,reasons=?,trace=? WHERE task_id=? AND attempt=? AND status='running'",
                   (status,int(time.time()),json.dumps(result,ensure_ascii=False),json.dumps(reasons,ensure_ascii=False),json.dumps(rec),t['taskId'],attempt))
        db.commit()
    return dict(taskId=t['taskId'],requestId=t['requestId'],status=status,attempt=attempt,result=result,degraded=rec['degraded'],reasons=reasons,trace=rec)
