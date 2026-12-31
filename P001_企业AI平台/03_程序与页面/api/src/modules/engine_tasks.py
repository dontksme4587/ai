"""Versioned task contract and the five-engine task ledger."""
import json, sqlite3, time, uuid, hashlib
from contextlib import closing
from pathlib import Path
import decision_models
import engine_graph, engine_strategy
import capability_runtime as runtime
from engine import ApiError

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
def as_dict(row):
    d=dict(row); d['body']=json.loads(d['body']);d['result']=json.loads(d['result']) if d['result'] else None;d['reasons']=json.loads(d['reasons'] or '[]');d['trace']=json.loads(d['trace'] or '{}');return d
def validate(t):
    require(isinstance(t,dict),'task 必须是对象。')
    for k in ('taskId','requestId','purpose','contextVersion'): require(token(t.get(k)),'缺少 '+k+'。')
    require(t.get('engine') in ENGINES,'engine 必须是五引擎之一。')
    require(isinstance(t.get('params'),dict) and isinstance(t.get('constraints',{}),dict),'params 或 constraints 格式无效。')
    if t.get('engine')=='analysis' and t['params'].get('model'):
        model=t['params']['model']
        require(isinstance(model.get('version'),int) and token(model.get('model_id')),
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
        if action in ('adoption.prepare','adoption.commit','adoption.revoke','adoption.conflict','adoption.feedback','adoption.optimize'):
            import engine_strategy
            b=dict(b);b['action']=action.split('.',1)[1]
            return engine_strategy.adopt(h,db,b)
        if action=='define':
            model=decision_models.define(b); model['model_id']=model.get('model_id') or uuid.uuid4().hex
            previous=db.execute('SELECT max(version) AS v FROM decision_models WHERE model_id=?',(model['model_id'],)).fetchone()['v']
            version=int(model.get('version') or ((previous or 0)+1)); model['version']=version
            db.execute('INSERT INTO decision_models VALUES(?,?,?,?,?,?)',(model['model_id'],version,model['name'],'active',json.dumps(model,ensure_ascii=False),now));db.commit()
            return {'model':model,'status':'defined'}
        if action=='get':
            row=db.execute('SELECT * FROM engine_tasks WHERE task_id=?',(b.get('taskId'),)).fetchone(); require(row,'任务不存在。','TASK_NOT_FOUND',404); return as_dict(row)
        if action=='cancel':
            row=db.execute('SELECT * FROM engine_tasks WHERE task_id=?',(b.get('taskId'),)).fetchone();require(row,'任务不存在。','TASK_NOT_FOUND',404)
            require(as_dict(row)['status'] in ('running','queued'),'只有执行中的任务可以取消。','TASK_NOT_RUNNING')
            db.execute("UPDATE engine_tasks SET status='cancelled',updated=?,reasons=? WHERE task_id=?",(now,json.dumps(['用户取消'],ensure_ascii=False),b['taskId']));db.commit();return as_dict(db.execute('SELECT * FROM engine_tasks WHERE task_id=?',(b['taskId'],)).fetchone())
        if action=='retry':
            row=db.execute('SELECT * FROM engine_tasks WHERE task_id=?',(b.get('taskId'),)).fetchone(); require(row,'任务不存在。','TASK_NOT_FOUND',404); old=as_dict(row);t=old['body']; attempt=old['attempt']+1
            require(attempt<=3,'超过最大重试次数。','RETRY_EXHAUSTED'); return _run(h,db,t,old['signature'],attempt,now)
        if action in ('submit','run'):
            t=validate(b.get('task')); key=t['taskId']; signature=sig(t)
            if t.get('engine')=='analysis':
                model=t['params']['model']; found=db.execute('SELECT 1 FROM decision_models WHERE model_id=? AND version=? AND status=?',(model['model_id'],model['version'],'active')).fetchone()
                require(found,'决策模型版本不存在或未启用，请重新读取。','VERSION_CONFLICT',409)
            old=db.execute('SELECT * FROM engine_tasks WHERE task_id=?',(key,)).fetchone()
            if old:
                require(old['signature']==signature,'同一 taskId 不能修改内容。','TASK_CONFLICT',409);return as_dict(old)
            old=db.execute('SELECT * FROM engine_tasks WHERE request_id=?',(t['requestId'],)).fetchone()
            if old:
                require(old['signature']==signature,'requestId 已被不同任务占用。','REQUEST_CONFLICT',409);return as_dict(old)
            if b.get('asynchronous') is True:
                db.execute('INSERT INTO engine_tasks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(key,t['requestId'],signature,t['engine'],t['purpose'],t['contextVersion'],1,'running',now,now,json.dumps(t,ensure_ascii=False),None,'[]',json.dumps(trace(t,'running'))));db.commit();return as_dict(db.execute('SELECT * FROM engine_tasks WHERE task_id=?',(key,)).fetchone())
            return _run(h,db,t,signature,1,now,b.get('timeoutMs', t.get('timeoutMs')))
    raise ApiError(422,'TASK_INVALID','不支持的任务操作。')
def _run(h,db,t,signature,attempt,now,timeout=None):
    if timeout is not None and int(timeout)<10:
        result=None;status='timed_out';reasons=['执行超出请求时限。']
    else:
        result=execute(h,t)
        # A delegated or degraded result is a real registration fact, not a
        # successful professional-engine calculation.
        status='degraded' if isinstance(result,dict) and result.get('degraded') else 'completed'
        reasons=result.get('reasons',[]) if isinstance(result,dict) else []
    rec=trace(t,status,attempt=attempt,contextVersion=t['contextVersion'],objectRefs=t.get('objectRefs',[]),evidenceRefs=t.get('evidenceRefs',[]),degraded=bool(result and result.get('degraded')),dependencyOrder=list(ORDER),traceId=uuid.uuid4().hex)
    values=(signature,t['engine'],t['purpose'],t['contextVersion'],attempt,status,now,int(time.time()),json.dumps(t,ensure_ascii=False),json.dumps(result,ensure_ascii=False) if result is not None else None,json.dumps(reasons,ensure_ascii=False),json.dumps(rec,ensure_ascii=False))
    if attempt>1:
        db.execute('UPDATE engine_tasks SET signature=?,engine=?,purpose=?,context_version=?,attempt=?,status=?,created=?,updated=?,body=?,result=?,reasons=?,trace=? WHERE task_id=?',values+(t['taskId'],))
    else:
        db.execute('INSERT INTO engine_tasks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(t['taskId'],t['requestId'],*values))
    db.commit()
    return {'taskId':t['taskId'],'requestId':t['requestId'],'status':status,'attempt':attempt,'result':result,'degraded':bool(result and result.get('degraded')),'reasons':reasons,'trace':rec}
