"""Durable local scheduler. Never store source records or synthesize downstream success."""
import hashlib, hmac, json, os, sqlite3, time, uuid, threading, logging, operator
from itertools import islice
from heapq import nsmallest
from concurrent.futures import ThreadPoolExecutor
import coordination as co
import capability_center as cc
import time_calendar as cal
import automation_io as aio
from time_calendar import CFG
from coordination import require, ApiError, resources, ledger, selected, encode
from capability_center import get, put, records
from fetch_methods import catalog

TASK,TPL,CAL='automated','task_template','calendar'
FLOWS=('flow','cap_flow')
TRACKED=FLOWS+('capability',)
FINAL=('completed','failed','partial')
LIVE=('running','stopping','unknown')
WAIT=('waiting','queued','retry','blocked')
LOG=logging.getLogger(__name__)

def now():return int(time.time())
def uid():return uuid.uuid4().hex
def digest(x):return hashlib.sha256(encode(x).encode()).hexdigest()
def confirm_attempt(j,state):
    # Both ledgers record registration time and elapsed_ms, not an absolute finish.
    attempt=j['attempts'][-1]
    attempt['state']=state
    if attempt.get('ended') and not j.get('ended'):j['ended']=attempt['ended']
    if j.get('ended') and not attempt.get('ended'):attempt['ended']=j['ended']

def init(h):
    cc.init(h)
    with ledger(h) as db:
        db.execute('CREATE TABLE IF NOT EXISTS auto_jobs(id TEXT PRIMARY KEY,state TEXT,due INTEGER,task TEXT,body TEXT)')
        db.execute('CREATE INDEX IF NOT EXISTS auto_queue ON auto_jobs(state,due)')
        db.execute('CREATE INDEX IF NOT EXISTS auto_history ON auto_jobs(task,due)')
        for j in jobs(db,LIVE[:2]):
            if j['session']!=co.SESSION:
                if j['dest']['kind']=='write':
                    for x in aio.materialize(db,j):
                        if x['state']=='reserved':
                            x.update(state='retryable',note='发送前中断')
                            put(db,'write_item',x['operation_id'],x)
                    move(db,j,aio.status(j['items']),'服务中断，请核对逐项回执')
                else:move(db,j,'unknown','服务中断，请核对原回执')
        # Recover the gap between downstream commit and scheduler commit, including legacy accepted jobs.
        for j in jobs(db,('accepted','unknown')):
            if j['dest']['kind'] not in TRACKED or not j['attempts']:continue
            r=receipt(db,j)
            if r.get('state') in FINAL or j['state']=='accepted':
                state=r.get('state') if r.get('state') in FINAL else 'unknown'
                j['business']=r.get('business','unknown')
                confirm_attempt(j,state)
                j['attempts'][-1]['code']=r.get('code')
                move(db,j,state,'恢复核实原回执' if state in FINAL else '请核对原回执')
        for j in jobs(db,('unknown',)):
            if j.get('processing') and j['processing']!=co.SESSION:
                j.pop('processing')
                move(db,j,aio.status(aio.materialize(db,j)),'服务中断，请复核补偿结果')

def jobs(db,states=(),task=None,limit=None):
    sql='SELECT body FROM auto_jobs WHERE 1'
    args=[]
    if states:
        sql+=' AND state IN ('+','.join('?' for _ in states)+')'
        args.extend(states)
    if task:sql+=' AND task=?';args.append(task)
    sql+=' ORDER BY rowid DESC'
    if limit:sql+=' LIMIT ?';args.append(limit)
    return [json.loads(x[0]) for x in db.execute(sql,args)]

def find(db,key):
    row=db.execute('SELECT body FROM auto_jobs WHERE id=?',(key,)).fetchone()
    return json.loads(row[0]) if row else None

def node_receipt(db,j):
    ctx=j.get('node',{})
    if not ctx.get('flow_run_id'):return
    # One action flow owns this node. Its lifecycle is held in the orchestration ledger.
    state=j['state']
    if state in WAIT:state='queued'
    a=j['attempts'][-1] if j['attempts'] else {}
    summary=dict(kind='action_node',flow_name=j['name'],flow_id=j['task'],flow_version=j['version'],
                 job_id=j['id'],node_receipt=a.get('operation_id'),error=j['note'] if state in ('failed','unknown') else '',**ctx)
    db.execute("""INSERT INTO receipts VALUES(?,?,?,?,?,?,?)
                ON CONFLICT(operation) DO UPDATE SET status=excluded.status, summary=excluded.summary,session=excluded.session""",
               ('node_'+j['id'],ctx['flow_run_id'],j['created'],digest(ctx),co.SESSION,state,encode(summary)))

def move(db,j,state,note=''):
    if j['dest']['kind']=='write' and state in ('cancelled','expired','missed','failed'):
        # Never leave an unsubmitted reference permanently reserved after a terminal transition.
        for item in j['items']:
            if item['state']=='reserved':
                row=get(db,'write_item',item['operation_id'])
                if row.get('owner')==j['id'] and row['state']=='reserved':
                    db.execute("DELETE FROM cc_config WHERE kind='write_item' AND id=?",(item['operation_id'],))
                    item.update(state='cancelled',note='未发送，已释放引用')
        if state=='missed':state='expired'
    j.update(state=state,note=note,updated=now())
    j['events'].append(dict(state=state,at=now(),note=note))
    node_receipt(db,j)
    db.execute('INSERT INTO auto_jobs VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,due=excluded.due,body=excluded.body',
               (j['id'],state,j['at'],j['task'],encode(j)))
    return j

def latest(db,kind):
    result={}
    for row in resources(db,kind):result.setdefault(row['id'],row)
    return list(result.values())

def pick(db,kind,b):
    return selected(resources(db,kind),b['id'],b['version'])

def change(db,kind,row,state):
    db.execute('UPDATE resources SET status=? WHERE kind=? AND id=? AND version=?',(state,kind,row['id'],row['version']))
    row['status']=state
    return row

def revision(db,kind,b):
    if not b.get('id'):return uid(),1
    old=pick(db,kind,b)
    require(old in latest(db,kind),'版本已变化，请刷新。')
    return old['id'],old['version']+1

def references(db,t):
    return [dict(id=x['id'],name=x['name'],version=x['version'],status=x['status']) for x in resources(db,TASK)+resources(db,'action_flow') if x['template']==dict(id=t['id'],version=t['version'])]

def target(db,spec,inputs,route):
    k=spec['kind']
    require(isinstance(inputs,dict) and isinstance(route,dict),'请填写有效参数。')
    if k=='history':return aio.historical(db,spec,inputs)
    if k=='write':return aio.validate_write(db,spec,inputs)
    if k=='catalog':
        require(cc.cap(db,'AUTOMATION.CHECK',1)['state']=='published','原生动作已停用。')
        require(set(inputs)<= {'methods'} and isinstance(inputs.get('methods',[]),list) and all(isinstance(x,str) and x for x in inputs.get('methods',[])),'请选择需核对的方式编号。')
        return dict(kind=k,name='取数方式执行适配核对')
    if k=='flow':
        f=pick(db,'flow',spec)
        require(f['status']=='active' and not inputs,'请选择已启用的流程，按流程锁定参数执行。')
        return dict(kind=k,id=f['id'],version=f['version'],name=f['name'],pin=f['pin'])
    if k=='cap_flow':
        flow=pick(db,'cap_flow',spec)
        require(flow['status']=='active','能力流程未启用。')
        r=flow['capability_refs'][0]
        d=target(db,dict(kind='capability',id=r['capability_id'],version=r['capability_version'],instance_id=r['instance_id']),inputs,route)
        return dict(kind=k,id=flow['id'],version=flow['version'],name=flow['name'],expected=d['expected'])
    require(k=='capability','未注册的执行目标。')
    c=cc.cap(db,spec['id'],spec['version'])
    require(not c['external_write'] and c['state']=='published','仅支持已发布的只读能力。')
    cc.typed(c['contract']['inputs'],inputs)
    choice=cc.resolve(db,dict(standard_id=c['id'],standard_version=c['version'],instance_id=spec.get('instance_id'),params=route))
    require(choice['code']=='OK','目标未准入或没有可用路由，请先到统一能力中心核对。')
    return dict(kind=k,id=c['id'],version=c['version'],name=c['name'],instance_id=spec.get('instance_id'),expected=choice)

def template(db,b):
    key,v=revision(db,TPL,b)
    spec=b['target']
    require(spec['kind'] in ('catalog','flow','cap_flow','capability','history','write'),'请选择模板目标。')
    if spec['kind']!='catalog':
        spec=dict(kind=spec['kind'],id=cc.ident(spec),version=cc.version(spec),instance_id=spec.get('instance_id',''))
    else:spec=dict(kind='catalog')
    defaults=b.get('inputs',{})
    route=b.get('route',{})
    dest=target(db,spec,defaults,route)
    refs=[]
    if spec['kind'] in ('history','write'):
        require(spec['kind']!='write' or b.get('owner'),'写入仅限任务专用模板。')
        refs.append(dict(capability_id=spec['id'],capability_version=spec['version'],instance_id=spec['instance_id']))
    if spec['kind']=='catalog':refs.append(dict(capability_id='AUTOMATION.CHECK',capability_version=1))
    if spec['kind'] in ('capability','cap_flow'):
        for r in (dest['expected'].get(k) for k in ('target','standby')):
            if r:refs.append({k:r[k] for k in ('capability_id','capability_version','instance_id')})
    cfg=dict(name=co.title(b),description=b.get('description',''),target=spec,inputs=defaults,route=route,capability_refs=refs,
             public=b.get('public') is True,derived=b.get('derived'),owner=b.get('owner',''))
    require(not (cfg['public'] and cfg['owner']),'公开模板不可附带私有归属。')
    require(isinstance(defaults,dict) and isinstance(route,dict),'执行参数和路由必须为对象。')
    if v>1:
        old=pick(db,TPL,b)
        require(old['status'] not in ('archived','merged','removed') and old['owner']==cfg['owner'],'原模板不可更改归属。')
    duplicates=[r['name'] for r in latest(db,TPL) if r['id']!=key and r['target']==spec and r['status']=='published']
    require(not duplicates or b.get('separate') is True,'已有同目标模板，请复用或确认独立创建。'+'、'.join(duplicates))
    return co.save(db,TPL,cfg,'published' if cfg['public'] else 'draft',key,v)

def destination(db,t):
    tpl=pick(db,TPL,t['template'])
    require(tpl['status'] in ('published','frozen','deprecated','merged') or t.get('test') and tpl['status']=='draft' or tpl['status']=='draft' and tpl['owner']==t['id'],'模板未发布或已归档。')
    return target(db,tpl['target'],t['inputs'],t['route'])

def task(db,b):
    key,v=revision(db,TASK,b)
    if v>1:
        old=pick(db,TASK,b)
        require(old['status'] in ('draft','paused') and not jobs(db,LIVE,key),'先暂停并核实运行结果后编辑。')
        change(db,TASK,old,'superseded')
        for j in jobs(db,WAIT+('missed',),key):move(db,j,'cancelled','任务换版，旧排期待办失效')
    ref=b.get('template')
    if not ref:
        ref=template(db,dict(name=co.title(b),owner=key,target=b['target'],inputs=b.get('inputs',{}),route=b.get('route',{}),separate=b.get('separate')))
    tpl=pick(db,TPL,ref)
    require(tpl['status']=='published' or tpl['owner']==key and tpl['status'] in ('draft','frozen'),'不可新引用此模板版本。')
    triggers=b['triggers']
    require(isinstance(triggers,list) and triggers and len(triggers)<=CFG['batch'],'请设置触发器，数量不能超过单批上限。')
    for i,t in enumerate(triggers):
        require(isinstance(t,dict) and isinstance(t.get('kind'),str),'请检查触发定义。')
        cal.validate(t)
        t['key']=str(i)
        if t.get('feed'):
            require(t['kind'] in ('condition','event'),'事件源只能用于事件或条件触发器。')
            t['feed_pin']=aio.feed_pin(db,t['feed'])
        else:t.pop('feed_pin',None)
        require(type(t.get('enabled',True))==bool,'开关不正确。')
    cfg=dict(name=co.title(b),triggers=triggers,template=dict(id=tpl['id'],version=tpl['version']),
             inputs=b.get('inputs',tpl['inputs']),route=b.get('route',tpl['route']),capability_refs=tpl['capability_refs'],
             start=b.get('start') or now(),end=b.get('end') or None,resource=b.get('resource','').strip(),
             current=b.get('current') is True,allow_loss=b.get('allow_loss') is True,restore=b.get('restore') is True)
    require(type(cfg['start'])==int and (not cfg['end'] or cfg['start']<cfg['end']),'任务有效期无效。')
    for k,options,default in [('priority','priorities','normal'),('policy','policies','queue'),('recovery','recoveries','review'),('delay','delays','fixed')]:
        cfg[k]=b.get(k,default)
        require(cfg[k] in CFG[options],'请检查 '+k)
    for k,cap in [('parallel','workers'),('attempts','max_attempts'),('limit','queue_limit'),('timeout','queue_timeout')]:
        cfg[k]=b.get(k,1 if k in ('parallel','attempts') else CFG[cap])
        require(type(cfg[k])==int and 1<=cfg[k]<=CFG[cap],'超过平台上限 '+k)
    require(cfg['allow_loss'] or cfg['policy'] not in ('skip','merge','latest') and cfg['recovery'] not in ('skip','latest'),'请明确允许跳过或合并。')
    require(cfg['policy']!='parallel' or tpl['target']['kind']=='catalog','当前能力和流程必须串行。')
    if any(t['kind'] in cal.TIMED for t in triggers):
        cfg['capability_refs']=cfg['capability_refs']+[dict(capability_id='TIME.CALENDAR',capability_version=1)]
    for tr in triggers:
        if tr.get('feed'):
            f=tr['feed']
            cfg['capability_refs']=cfg['capability_refs']+[dict(capability_id=f['id'],capability_version=f['version'],instance_id=f['instance_id'])]
    cfg['stop_on_failure']=b.get('stop_on_failure') is True
    cfg['dest']=destination(db,dict(cfg,id=key))
    if cfg['dest']['kind']=='write':
        require([tr['kind'] for tr in triggers]==['manual'] and cfg['attempts']==1 and cfg['policy']=='queue'
                and not cfg['current'] and not cfg['allow_loss'],'写入仅限单个手动触发器、串行排队、无自动重试，逐批确认。')
    if cfg['dest']['kind']=='history':require(not cfg['current'],'历史能力不能使用当前数据补跑。')
    return co.save(db,TASK,cfg,'draft',key,v)

def validate_task_config(db,b):
    """Run the real task validator in a savepoint and roll back every write."""
    try:
        db.execute('SAVEPOINT validate_task')
        result=task(db,dict(b))
        db.execute('ROLLBACK TO validate_task')
        db.execute('RELEASE validate_task')
        return dict(valid=True,checks=[dict(name='任务配置',ok=True)],normalized=result)
    except Exception as exc:
        try:
            db.execute('ROLLBACK TO validate_task')
            db.execute('RELEASE validate_task')
        except Exception:
            pass
        return dict(valid=False,checks=[dict(name='任务配置',ok=False,reason=getattr(exc,'message',str(exc)))])

def stopped(stamp):
    return any(a<=stamp<b for a,b in CFG['stop_windows'])

def active(t,at):
    return t['status']=='active' and t['start']<=at and (not t['end'] or at<t['end'])

def slot(t,tr,s):
    return dict(s,intent=tr.get('intent') or tr['key'],id=digest([t['id'],t['version'],tr['key'],s['origin']]),task=t['id'],version=t['version'],name=t['name'],trigger=tr['kind'],key=tr['key'])

def create(db,t,s,stamp,paused=False):
    old=find(db,s['id'])
    if old:return old
    j=dict(s,created=stamp,events=[],attempts=[],items=[],resource=t['resource'],dest=t['dest'],priority=t['priority'])
    if paused and not s.get('skip'):
        if stamp-s['at']>CFG['recovery_seconds']:return move(db,j,'expired','暂停期间已过补跑期限')
        if s.get('problem'):return move(db,j,'skipped',s['problem'])
        return move(db,j,'paused_gap','暂停期间未执行，未确认补跑')
    if s.get('problem'):return move(db,j,'blocked',s['problem'])
    if s.get('skip') or not active(t,s['at']):return move(db,j,'skipped',s.get('skip','超出任务有效期'))
    if s['at']>stamp:return move(db,j,'waiting','已调整排期')
    if stopped(stamp):return move(db,j,'blocked','平台停机窗口')
    if stamp-s['at']>CFG['grace_seconds']:
        if t['recovery']=='skip':return move(db,j,'skipped','错过执行窗口')
        if stamp-s['at']>CFG['recovery_seconds']:return move(db,j,'expired','超出补跑期限')
        if t['recovery']=='review' or not t['current'] and t['dest']['kind']!='history':return move(db,j,'missed','待确认补跑及数据口径')
        j.update(recovery=True,scope='period' if t['dest']['kind']=='history' else 'current')
        if t['recovery']=='latest':
            for x in jobs(db,('queued',),t['id']):
                if x.get('recovery') and x['key']==j['key'] and x['at']<j['at']:move(db,x,'skipped','仅补最近一期')
    return enqueue(db,t,j,stamp)

def lock(j):
    d=j['dest']
    return (d['kind'],d.get('id')) if d['kind']!='catalog' else None

def conflicts(a,b):
    return bool(a['resource'] and a['resource']==b['resource'] or lock(a) and lock(a)==lock(b))

def enqueue(db,t,j,stamp):
    waiting=[x for x in jobs(db,('queued','retry'),t['id']) if x['id']!=j['id']]
    busy=jobs(db,LIVE,t['id'])
    policy=t['policy']
    if not j.get('force') and not j.get('attempts') and not j.get('recovery'):
        if policy=='skip' and (busy or waiting):return move(db,j,'skipped','任务已有执行')
        same=[x for x in waiting if not x['attempts'] and not x.get('force') and not x.get('recovery') and x.get('intent',x['key'])==j.get('intent',j['key']) and x['version']==j['version']]
        if same and policy=='merge':
            j['merged_into']=same[0]['id']
            return move(db,j,'merged','合并至同参数待执行项')
        if policy=='latest':
            for x in same:
                x['replaced_by']=j['id']
                move(db,x,'skipped','由较新触发替代')
            waiting=[x for x in waiting if x not in same]
    if len(waiting)>=t['limit']:return move(db,j,'failed' if j['attempts'] else 'missed','队列已满，待人工处理')
    j['queued']=stamp
    return move(db,j,'queued')

def scan(db,stamp):
    rows=resources(db,CAL)
    for t in latest(db,TASK):
        if t['status']!='active' or cc.cap(db,'TIME.CALENDAR',1)['state']!='published':continue
        for tr in t['triggers']:
            if not tr.get('enabled',True) or tr['kind'] not in cal.TIMED:continue
            key=f"{t['id']}.{t['version']}.{tr['key']}"
            cursor=get(db,'time_cursor',key)
            start=max(t['start'],cursor.get('next',stamp))
            end=min(stamp+1,t.get('end') or stamp+1)
            if start>=end:continue
            upto=end
            for i,s in enumerate(cal.series(tr,start,end,rows)):
                if i>=CFG['scan_limit']:
                    upto=s['origin']
                    break
                create(db,t,slot(t,tr,s),stamp,s['at']<cursor.get('resume',0))
            put(db,'time_cursor',key,dict(next=upto,resume=cursor.get('resume',0)))

def owners(db):
    result={t['id']:t for t in latest(db,TASK)}
    for x in records(db,'action_owner'):result.setdefault(x['id'],x)
    return result

def refresh_queue(db,stamp):
    tasks=owners(db)
    rows=resources(db,CAL)
    for j in reversed(jobs(db,WAIT)):
        if j['at']>stamp:continue
        t=get(db,'action_owner',j['id']) if j.get('node') else tasks.get(j['task'])
        if not t or t['version']!=j['version'] or t['end'] and stamp>=t['end']:
            move(db,j,'expired','任务到期或换版')
            continue
        if t['status']!='active' or stopped(stamp):continue
        if j['state']=='queued':
            if stamp-j['queued']>=t['timeout']:
                move(db,j,'failed' if j['attempts'] else 'missed','排队超时')
        elif j['state']=='retry':
            if j['retry_at']<=stamp:enqueue(db,t,j,stamp)
        elif j['state']=='waiting' or t['restore']:
            tr=t['triggers'][int(j['key'])]
            s=cal.evaluate(tr,j['at'] if j.get('adjustments') else j['origin'],rows,not j.get('adjustments'))
            if s.get('problem') or s.get('skip'):
                if j['state']!='blocked':move(db,j,'blocked',s.get('problem') or s['skip'])
                continue
            j.update(at=s['at'],basis=s['basis'])
            if j['at']>stamp:move(db,j,'waiting')
            elif stamp-j['at']>CFG['grace_seconds']:move(db,j,'missed','排期已过，请确认补跑')
            else:enqueue(db,t,j,stamp)

def claim(db,stamp):
    if stopped(stamp):return
    live=jobs(db,LIVE)
    if len([x for x in live if x['state']!='unknown'])>=CFG['workers']:return
    queue=list(reversed(jobs(db,('queued',))))
    tasks=owners(db)
    recent=db.execute("SELECT count(*) FROM auto_jobs WHERE json_extract(body,'$.recovery')=1 AND json_extract(body,'$.dispatched')>?",(stamp-60,)).fetchone()[0]
    ready=[]
    for i,j in enumerate(queue):
        t=get(db,'action_owner',j['id']) if j.get('node') else tasks[j['task']]
        if not active(t,stamp) or j['version']!=t['version'] or j['at']>stamp:continue
        if j.get('recovery') and (recent>=CFG['rate_per_minute'] or stamp-j['at']>CFG['recovery_seconds']):
            if stamp-j['at']>CFG['recovery_seconds']:move(db,j,'expired','超出补跑期限')
            continue
        if j.get('recovery') and sum(bool(x.get('recovery')) for x in live if x['state'] in LIVE[:2])>=CFG['recovery_parallel']:continue
        same=[x for x in live if x['task']==t['id']]
        if any(x['state']=='unknown' or x.get('force') for x in same) or len(same)>=(t['parallel'] if t['policy']=='parallel' and not j.get('force') else 1):continue
        if any(conflicts(j,x) for x in live) or any(conflicts(j,x) and active(tasks[x['task']],stamp) for x in queue[:i]):continue
        ready.append((CFG['priorities'].index(t['priority']),i,t,j))
    for _,i,t,j in sorted(ready):
        try:
            if j['trigger'] in cal.TIMED:require(cc.cap(db,'TIME.CALENDAR',1)['state']=='published','时间日历能力已停用。')
            require(destination(db,t)==j['dest'],'目标版本或路由变化，请重新确认。')
        except ApiError as exc:
            move(db,j,'failed',str(exc))
            continue
        # The job summary belongs to this attempt. Earlier timestamps stay on their attempts.
        if j['attempts']:
            for field in ('started','ended','business'):j.pop(field,None)
        j.update(session=co.SESSION,dispatched=stamp,operation_id=j['id'])
        j['attempts'].append(dict(operation_id='auto_'+uid(),trace_id=uid(),dispatched=stamp))
        return move(db,j,'running'),t

def receipt(db,j):
    if j['dest']['kind'] not in TRACKED:return read_receipt(db,j)
    try:return read_receipt(db,j)
    except (sqlite3.Error,ValueError,KeyError,TypeError,IndexError,AttributeError) as exc:
        LOG.warning('流程回执读取失败 %s %s',j['id'],type(exc).__name__)
        return dict(state='unknown',code='原回执暂不可读，请稍后重新核对')

def matches_call(j,r):
    d=j['dest']
    expected=d['expected']
    if (r['standard_id'],r['standard_version'])!=(expected['standard_id'],expected['standard_version']):
        return False
    if d['kind']=='capability':
        if (r['standard_id'],r['standard_version'])!=(d['id'],d['version']):return False
        if j.get('node'):
            if (r['flow_id'],r['flow_version'])!=(j['task'],j['version']):return False
        elif not j.get('test') and (r['task_id'],r['task_version'])!=(j['task'],j['version']):return False
    snap=r['snapshot']
    if not expected.get('target') or snap['target']!=expected['target']:return False
    attempts=[x for x in r['attempts'] if x.get('status')!='blocked']
    if not attempts or len(attempts)>2:return False
    for index,item in enumerate(attempts):
        target=expected.get('standby' if index else 'target')
        if not target or any(item[k]!=v for k,v in target.items()):return False
        if index and attempts[0].get('reason')!='CONNECT_REFUSED':return False
    last=attempts[-1]
    if r['status']=='completed':
        actual=snap['actual_target']
        if last['status']!='completed' or any(last[k]!=v for k,v in actual.items()):return False
        if any(actual[k]!=last[k] for k in expected['target']):return False
    return True

def read_receipt(db,j):
    a=j['attempts'][-1]
    op=a['operation_id']
    d=j['dest']
    if d['kind'] in TRACKED:
        if d['kind']=='flow':
            row=db.execute('SELECT * FROM receipts WHERE operation=?',(op,)).fetchone()
            if not row:return {}
            r=dict(json.loads(row['summary']),trace_id=row['trace'],operation_id=row['operation'],
                   status=row['status'],session=row['session'])
            session=co.SESSION
            code=r.get('error')
        else:
            r=get(db,'call',op)
            if not r:return {}
            session=cc.SESSION
            code=(r.get('attempts') or [{}])[-1].get('reason')
        if not op or not a['trace_id'] or (r.get('operation_id'),r.get('trace_id'))!=(op,a['trace_id']):
            return dict(state='unknown',code='回执操作号或追踪号不符')
        if d['kind'] in FLOWS and (r.get('flow_id'),r.get('flow_version'))!=(d['id'],d['version']):
            return dict(state='unknown',code='流程版本不符')
        if d['kind']=='flow' and d.get('pin') and r.get('pin')!=d['pin']:
            return dict(state='unknown',code='流程模型版本不符')
        if d['kind']!='flow' and not matches_call(j,r):
            return dict(state='unknown',code='回执标识与执行尝试不符')
        status=r['status']
        if status=='running' and r.get('session')!=session:status='unknown'
        return dict(state=status if status in FINAL+('running',) else 'unknown',business=status,code=code)
    else:
        r=get(db,'call',op)
        if r:
            return dict(state=r['status'],code=r['attempts'][-1].get('reason'))
    return {}

@co.runtime.governed('AUTOMATION.CHECK')
def inspect_catalog(h,t,j):
    source=catalog(h.engine.data_dir)
    by={r['code']:r for r in source['items']}
    items={r['id']:r for r in j['items']}
    for code in t['inputs'].get('methods') or by:
        if items.get(code,{}).get('state')=='completed':continue
        with ledger(h) as db:
            if find(db,j['id'])['state']=='stopping':return 'cancelled',list(items.values())
        r=by.get(code)
        reason='方式不存在' if not r else '方式停用' if not r['enabled'] else '未接执行适配器' if not r['adapter'] else ''
        history=items.get(code,{}).get('history',[])
        history.append(dict(at=now(),receipt=j['attempts'][-1]['operation_id'],revision=source['revision'],reason=reason))
        items[code]=dict(id=code,operation_id=digest([j['id'],code]),history=history,revision=source['revision'],state='failed' if reason else 'completed',note=reason or r['adapter'])
        with ledger(h) as db:
            current=find(db,j['id'])
            current['items']=list(items.values())
            db.execute('UPDATE auto_jobs SET body=? WHERE id=?',(encode(current),j['id']))
    states={v['state'] for v in items.values()}
    return ('partial' if len(states)>1 else next(iter(states),'failed')),list(items.values())

def perform(h,j,t):
    d=j['dest']
    a=j['attempts'][-1]
    b=dict(operation_id=a['operation_id'],trace_id=a['trace_id'],confirmed=True)
    state,code,items='unknown','',j['items']
    try:
        with ledger(h) as db:
            current=find(db,j['id'])
            if current['attempts'][-1]['operation_id']!=a['operation_id']:return
            if current['state']=='stopping':state='cancelled'
            elif current['state']!='running':return
            elif not active(t if j.get('node') else pick(db,TASK,t),now()) or stopped(now()):state,code='cancelled','执行前暂停或到期'
            else:
                current['started']=now()
                current['attempts'][-1]['started']=current['started']
                db.execute('UPDATE auto_jobs SET body=? WHERE id=?',(encode(current),j['id']))
        if state!='cancelled':
            with co.runtime.scope(h,'自动化任务'):
                co.runtime.link(a['trace_id'],task_id=t['id'] if not j.get('node') else None,task_version=t['version'],flow_id=t['id'] if j.get('node') else None)
                if d['kind']=='write':
                    state,items=aio.write_batch(h,j,t)
                elif d['kind']=='history':
                    proof=aio.read_period(h,j,t,b)
                    state='completed'
                elif d['kind']=='catalog':
                    state,items=inspect_catalog(h,t,j)
                elif d['kind']=='cap_flow':
                    co.capability_flow(h,dict(b,action='run',kind='cap_flow',id=d['id'],version=d['version'],
                                              params=t['route'],inputs=t['inputs'],expected=d['expected']),fixed=True,resource=t.get('resource',''))
                    state='accepted'
                elif d['kind']=='capability':
                    cc.invoke(h,dict(b,standard_id=d['id'],standard_version=d['version'],params=t['route'],inputs=t['inputs'],
                                     instance_id=d.get('instance_id'),expected=d['expected']),None if t.get('test') else dict(id=t['id'],version=t['version'],owner_kind='action_flow' if j.get('node') else TASK,capability_refs=t['capability_refs']),fixed=True,resource=t.get('resource',''))
                    state='completed'
                else:
                    co.post(h,'/api/flows/trials',dict(b,flow_id=d['id'],version=d['version']),scheduled=True)
                    state='accepted'
    except ApiError as exc:
        code=exc.code
        state='unknown' if exc.status==504 else 'failed'
    except Exception as exc:
        code=type(exc).__name__
        LOG.error('自动化任务执行异常 %s %s',j['id'],code)
    with ledger(h) as db:
        current=find(db,j['id'])
        if current['state'] not in LIVE[:2] or current['attempts'][-1]['operation_id']!=a['operation_id']:return
        r=receipt(db,current)
        if d['kind']=='history':
            if state=='completed':current['period']=proof
            else:current['period']=dict(as_of=j['origin'],verified=False)
        if d['kind']=='write':
            items=aio.materialize(db,current)
            for x in items:
                if x['state']=='reserved':
                    x.update(state='cancelled' if state=='cancelled' else 'retryable',note='未派发')
                    put(db,'write_item',x['operation_id'],x)
            state=aio.status(items)
        if r and d['kind']!='history':
            state=r['state'] if r['state']!='running' else 'unknown'
            code=r.get('code') or code
        if d['kind'] in TRACKED:
            if not r and state in ('accepted','completed'):
                state,code='unknown','调用返回后未找到对应回执'
            elif not r and state=='failed':
                code=code or '派发失败'
        current.update(items=items,ended=now(),business=r.get('business','unknown' if d['kind'] in FLOWS else state))
        attempts=current['attempts']
        attempts[-1].update(ended=now(),state=state,code=code)
        if state=='failed' and not (d['kind'] in FLOWS and r) and code in CFG['retryable'] and len(attempts)<t['attempts'] and current['state']!='stopping':
            factor={'fixed':1,'linear':len(attempts),'exponential':2**(len(attempts)-1)}[t['delay']]
            current['retry_at']=now()+CFG['retry_seconds']*factor
            state='retry'
        if state in ('failed','partial') and j.get('recovery') and t.get('stop_on_failure') and not j.get('node'):
            change(db,TASK,t,'paused')
            put(db,'pause_info',t['id'],dict(at=now(),cycle=uid()))
        move(db,current,state,code or '')

def tick(h,pool=None):
    with ledger(h) as db:
        stamp=now()
        scan(db,stamp)
        refresh_queue(db,stamp)
        put(db,'scheduler','health',dict(stamp=stamp,session=co.SESSION))
    for _ in range(CFG['workers']):
        with ledger(h) as db:pair=claim(db,now())
        if not pair:break
        if pool:submit_attempt(pool,h,*pair)
        else:perform(h,*pair)

def submit_attempt(pool,h,j,t):
    # A submit exception may race a worker, or even occur after it has run.
    gate=threading.Lock()
    claimed=False
    def start_once():
        nonlocal claimed
        with gate:
            if claimed:return
            claimed=True
        guarded_perform(h,j,t)
    try:
        pool.submit(start_once)
    except Exception as exc:
        with gate:
            if claimed:return  # the worker owns the result
            claimed=True  # fence a late worker before releasing the job
        rejected=isinstance(pool,ThreadPoolExecutor) and isinstance(exc,RuntimeError) and str(exc).startswith('cannot schedule new futures after')
        state='failed' if rejected else 'unknown'
        note=('线程池拒绝投递，未启动' if rejected else '线程池投递结果未知，请核实')+'：'+str(exc)
        with ledger(h) as db:
            current=find(db,j['id'])
            if not current or current['state'] not in LIVE[:2]:return
            attempt=current['attempts'][-1]
            if attempt['operation_id']!=j['attempts'][-1]['operation_id'] or attempt.get('started') or attempt.get('ended'):return
            attempt.update(state=state,code=type(exc).__name__)
            if rejected:
                current['ended']=attempt['ended']=now()
            move(db,current,state,note)

def guarded_perform(h,j,t):
    try:perform(h,j,t)
    except Exception as exc:
        LOG.error('执行回执落库异常 %s %s',j['id'],type(exc).__name__)
        with ledger(h) as db:
            old=find(db,j['id'])
            if old and old['state'] in LIVE[:2]:
                if old['dest']['kind']=='write':
                    for item in aio.materialize(db,old):
                        if item['state']=='reserved':
                            item.update(state='retryable',note='未发送')
                            put(db,'write_item',item['operation_id'],item)
                    move(db,old,aio.status(old['items']),'逐项回执待核对')
                else:move(db,old,'unknown','回执异常，待核实')

def start(h):
    init(h)
    def loop():
        with ThreadPoolExecutor(max_workers=CFG['workers'],thread_name_prefix='automation') as pool:
            while True:
                try:tick(h,pool)
                except Exception as exc:LOG.error('调度巡检失败 %s',type(exc).__name__)
                time.sleep(CFG['tick_seconds'])
    aio.listen(h,CFG['event_poll_seconds'])
    threading.Thread(target=loop,name='automation-clock',daemon=True).start()

def schedules(db,b):
    start,end=b['from'],b['to']
    require(start<end<=start+CFG['window_days']*86400+7200,'预览范围超限，请缩小时间范围。')
    limit=CFG['scan_limit']
    task=b.get('task')
    sql='SELECT body FROM auto_jobs WHERE due>=? AND due<?'
    args=[start,end]
    if task:
        sql+=' AND task=?'
        args.append(task)
    # Keep one extra distinct slot to distinguish a full page from truncation.
    stored=[json.loads(r[0]) for r in db.execute(sql+' ORDER BY due,id LIMIT ?',(*args,limit+1))]
    rows=resources(db,CAL)
    def candidates():
        yield from stored
        for t in latest(db,TASK):
            if t['status']!='active' or task and task!=t['id']:continue
            for tr in t['triggers']:
                if not tr.get('enabled',True):continue
                back=CFG['window_days']*86400 if tr.get('shift') and tr['kind'] in ('daily','weekly','monthly','once') else 0
                projected=set()
                for s in cal.series(tr,max(t['start'],start-back),min(t['end'] or end,end),rows):
                    if len(stored)>limit and s['origin']>stored[-1]['at']:break
                    if not start<=s['at']<end or t.get('end') and s['at']>=t['end']:continue
                    x=slot(t,tr,s)
                    # Persisted jobs (including rescheduled ones outside the range) own their slot.
                    if x['id'] in projected or find(db,x['id']):continue
                    projected.add(x['id'])
                    yield x
                    if not back and len(projected)>limit:break
    slots=nsmallest(limit+1,candidates(),key=lambda x:(x['at'],x['id']))
    return dict(slots=slots[:limit],truncated=len(slots)>limit)

def adjust(db,b,commit):
    t=pick(db,TASK,b)
    tr=t['triggers'][int(b['key'])]
    require(tr['key']==str(b['key']),'触发编号无效。')
    stamp=now()
    s=next(cal.series(tr,b['origin'],b['origin']+1,resources(db,CAL)),None)
    require(s and tr.get('enabled',True),'原计划已变化。')
    original=slot(t,tr,s)
    old=find(db,original['id'])
    current=old or original
    at=b['at']
    require(not current.get('problem') and not current.get('skip') and active(t,current['at']) and t['start']<=b['origin'] and current['at']>stamp and at>stamp and active(t,at) and (not old or old['state']=='waiting'),'仅可调整启用任务的未来未执行计划。')
    result=cal.evaluate(tr,at,resources(db,CAL),False)
    require(not stopped(at) and not result.get('skip') and not result.get('problem'),result.get('skip') or result.get('problem') or '平台停机窗口')
    nearby=schedules(db,{'from':at,'to':at+1})['slots']
    conflicts_at=[x['name'] for x in nearby if x['id']!=current['id']]
    require(destination(db,t)==t['dest'],'执行目标版本或依赖已变更。')
    info=dict(origin=b['origin'],before=current['at'],at=at,basis=result['basis'],previous_basis=current.get('basis'),conflicts=conflicts_at,
              policy=t['policy'],resource=t['resource'],target=t['dest']['name'],version=t['version'])
    info['signature']=digest([current,info,t])
    if commit:
        require(info['signature']==b.get('signature'),'排期或冲突已变化，请重新预览。')
        j=old or create(db,t,dict(original,at=at,problem=None,skip=None),stamp)
        j.update(at=at,basis=result['basis'])
        j.setdefault('adjustments',[]).append(dict(info,reason=b['reason']))
        move(db,j,'waiting','单次改期')
    return info

def submit(db,t,b,stamp,external):
    require(active(t,stamp) and not stopped(stamp),'任务未启用、已到期或平台停机。')
    tr=t['triggers'][int(b['key'])]
    require(tr['key']==str(b['key']),'触发编号无效。')
    k=tr['kind']
    require(tr.get('enabled',True) and (k in ('api','event','condition') if external else k=='manual'),'触发器不匹配或未开启。')
    if external:
        hits=[v for v in get(db,'trigger_rate',t['id']).get('recent',[]) if stamp-60<v<=stamp]
        require(len(hits)<CFG['rate_per_minute'],'触发过于频繁。','RATE_LIMIT',429)
        put(db,'trigger_rate',t['id'],dict(recent=hits+[stamp]))
    if k in ('event','condition'):require(tr['event']==b.get('event'),'事件不匹配。')
    if k=='condition':
        v=b['fields'][tr['field']]
        if not getattr(operator,tr['op'])(v,tr['value']):return dict(state='unmatched')
    s=cal.evaluate(tr,stamp,resources(db,CAL),False) if external else dict(origin=stamp,at=stamp)
    require(not s.get('skip') and not s.get('problem'),s.get('skip') or s.get('problem'))
    info=slot(t,tr,s)
    info.update(intent=tr.get('intent') or tr['key'],id=digest([t['id'],b['operation_id']]),request=b['operation_id'],force=not external and b.get('force') is True)
    if info['force']:
        prior=find(db,b.get('original'))
        require(prior and prior['task']==t['id'] and prior['version']==t['version'] and prior['state']!='unknown' and not jobs(db,('unknown',),t['id']),'请关联同版本原操作并先核实未知回执。')
        info.update(original=prior['id'],reason=b['reason'])
    if t['dest']['kind']=='write':
        require(not info['force'] and b.get('ack')==t['dest']['scope'] and b.get('references')==t['inputs']['references']
                and destination(db,t)==t['dest'],'请确认批准范围、版本和全部业务引用。')
        aio.authorize(db,t,info['id'])
        result=create(db,t,info,stamp)
        require(result['state']=='queued','队列已满，请稍后重新确认。')
        result['items']=[get(db,'write_item',aio.process_key(t['dest'],r)) for r in t['inputs']['references']]
        return move(db,result,'queued','写入已确认')
    return create(db,t,info,stamp)

def intervene(db,b,j,apply):
    require(j,'未找到运行记录。')
    op=b['command']
    state=j['state']
    if j['dest']['kind']=='write':
        require(op in ('cancel','retry'),'请在运行详情按明细回查，写入不得强制补跑。')
        if op=='retry':
            require(any(x['state']=='retryable' for x in j['items']) and b.get('retry_writes') is True,'只允许确认重试明确可重试的明细。')
    if op=='cancel':
        require(state in WAIT+('missed','running'),'当前状态不可取消。')
        if apply:move(db,j,'stopping' if state=='running' else 'cancelled',b['reason'])
    elif op=='review':
        require(state=='unknown' and b.get('evidence','').strip(),'请提供核查依据。')
        r=receipt(db,j)
        if j['dest']['kind']=='history':require(b.get('decision') in ('failed','cancelled'),'来源时点和证据未核验，不能判定成功。');r={}
        require(r.get('state')!='running','下游仍在运行。')
        if j['dest']['kind'] in TRACKED and r and 'business' not in r:
            raise ApiError(422,'RECEIPT_UNAVAILABLE',r['code'])
        require(not j.get('node',{}).get('flow_run_id') or j.get('attempts'),'请先核对节点操作号。')
        if j['dest']['kind'] in TRACKED and r.get('state') not in FINAL:
            require(b.get('decision')!='completed','缺少可核实的完成回执。')
        decision=r.get('state') if r.get('state') in FINAL else b.get('decision')
        require(decision in ('completed','failed','cancelled') or (decision=='partial' and j['dest']['kind'] in FLOWS),'请确认核查结论。')
        if j['dest']['kind'] in TRACKED and r.get('state') in FINAL:
            require(not b.get('decision') or b['decision']==decision,'原回执已确认：'+{'completed':'执行完成','failed':'执行失败','partial':'部分完成'}[decision]+'，请重新核对。')
        if apply:
            if r.get('state')=='unknown' and j['dest']['kind']=='capability':
                require(get(db,'call',j['attempts'][-1]['operation_id']).get('status')!='unknown','请先在统一能力中心核实原调用。')
            if j['dest']['kind'] in FLOWS:
                confirm_attempt(j,decision)
            j.update(evidence=b['evidence'],business=decision,reviewed=True)
            move(db,j,decision,b['reason'])
    else:
        t=get(db,'action_owner',j['id']) if j.get('node') else pick(db,TASK,dict(id=j['task'],version=j['version']))
        require(active(t,now()) and not stopped(now()) and destination(db,t)==j['dest'],'请核对任务启用状态、版本和执行目标。')
        require(not jobs(db,('unknown',),t['id']),'请先核实未知结果。')
        require(len(j['attempts'])<CFG['max_attempts'],'已达尝试上限。')
        if op=='recover':
            require(state in ('missed','blocked','paused_gap') and now()-j['at']<=CFG['recovery_seconds'],'此期不满足补跑条件或已过期。')
            require(t['dest']['kind']=='history' or t['current'] and b.get('use_current') is True,'未授权当前口径，缺少历史快照，不能代替原期结果。')
            if state=='blocked':
                result=cal.evaluate(t['triggers'][int(j['key'])],j['at'],resources(db,CAL),False)
                require(not result.get('problem') and not result.get('skip'),'请先处理日历异常。')
            if apply:j.update(recovery=True,scope='period' if t['dest']['kind']=='history' else 'current',recovery_reason=b['reason'])
        else:
            require(j.get('note') not in ('CONTRACT_MISMATCH','INVALID_REQUEST','TARGET_UNAVAILABLE','REVIEW_REQUIRED','VERSION_CONFLICT','INVALID_FLOW','STALE_TARGET','NOT_ADMITTED'),'参数或版本错误，请修正后再执行。')
            require(op=='retry' and state in ('failed','partial') and len(j['attempts'])<CFG['max_attempts'],'只能重试已确认失败且未超限的执行。')
        if apply:
            j.setdefault('interventions',[]).append(dict(command=op,at=now(),reason=b['reason']))
            enqueue(db,t,j,now())
            return dict(id=j['id'],name=j['name'],state=j['state'],allowed=j['state']=='queued',note=j['note'])
    return dict(id=j['id'],name=j['name'],state=j['state'],allowed=True)

# The proof is valid only on this service instance. A restart requires a fresh check.
_PROOF_KEY=os.urandom(32)
_PROOF_TTL=300

def seal(scope):
    return dict(scope,signature=hmac.digest(_PROOF_KEY,encode(scope).encode(),'sha256').hex())

def verified(b,kind):
    proof=b.get('proof')
    require(isinstance(proof,dict),'请先重新预检。')
    scope={k:v for k,v in proof.items() if k!='signature'}
    require(isinstance(proof.get('signature'),str) and hmac.compare_digest(proof['signature'].encode(),seal(scope)['signature'].encode()) and scope.get('kind')==kind and 0<=now()-scope['stamp']<_PROOF_TTL,
            '预检已过期或签名不一致，请重新预检。')
    return scope

def selection(ids,allowed=None):
    require(isinstance(ids,list) and 0<len(ids)<=CFG['batch'] and all(isinstance(k,str) for k in ids)
            and len(set(ids))==len(ids),'请分批选择不重复的记录。')
    if allowed is not None:require(set(ids)<=set(allowed),'超出预检通过范围，请重新预检。')

def batch(db,b,apply):
    ids=b['ids']
    selection(ids)
    if b.get('command')=='reserve_recovery':
        require(apply,'请使用恢复预览。')
        return resume(db,pick(db,TASK,b),b,stage=True)
    options=digest({k:b.get(k) for k in ('command','retry_writes','use_current','evidence','decision')})
    if apply:
        scope=verified(b,'batch')
        require(scope['options']==options,'处理条件变化，请重新预检。')
        selection(ids,scope['allowed'])
    rows=[find(db,k) for k in ids]
    if b['command']=='recover':rows.sort(key=lambda j:(j or {}).get('at',0))
    result=[]
    allowed={}
    for j in rows:
        require(j,'找不到记录，请刷新并重新预检。')
        try:
            item=intervene(db,b,j,False)
            evidence=receipt(db,j) if b['command']=='review' else None
            allowed[j['id']]=digest([j,evidence])
        except ApiError as exc:
            item=dict(id=j['id'],name=j['name'],allowed=False,note=str(exc))
        result.append(item)
    if not apply:
        return dict(results=result,proof=seal(dict(kind='batch',stamp=now(),options=options,allowed=allowed)))
    require(all(allowed.get(k)==scope['allowed'][k] for k in ids),'记录或执行条件变化，请重新预检。')
    return dict(results=[intervene(db,b,j,True) for j in rows])

def pause_work(db,t,stamp,info,ids=(),before=None):
    # Count the whole interval, retaining only one page and the explicitly requested slots.
    rows=resources(db,CAL)
    known={j['id']:j for j in jobs(db,task=t['id']) if j['version']==t['version']}
    reserved=info.get('approved',{})
    requested=set(ids)|set(reserved)
    selected={}
    counts=dict(total=0,eligible=0,expired=0,unavailable=0,reserved=0,future=0,running=0,
                queued=0,waiting=0,retry=0,blocked=0,generated=0)
    reasons={}
    reason=''
    if t['dest']['kind']=='write':reason='写入须单独确认，不能补跑'
    elif not t['current'] and t['dest']['kind']!='history':reason='未授权当前数据且无历史快照'
    elif any(j['state']=='unknown' for j in known.values()):reason='请先核实未知结果'
    elif stopped(stamp):reason='平台停机窗口'
    elif not t['start']<=stamp or t['end'] and stamp>=t['end']:reason='任务不在有效期'
    def outstanding():
        for j in known.values():
            state=j['state']
            if state in LIVE[:2]:counts['running']+=1
            if state not in WAIT:continue
            if j['at']>stamp:
                counts['future']+=1
                continue
            counts[state]+=1
            yield j
        for tr in t['triggers']:
            if not tr.get('enabled',True) or tr['kind'] not in cal.TIMED:continue
            cursor=get(db,'time_cursor',f"{t['id']}.{t['version']}.{tr['key']}")
            start=max(t['start'],cursor.get('next',info['at']),cursor.get('resume',0))
            end=min(stamp+1,t.get('end') or stamp+1)
            for s in cal.series(tr,start,end,rows):
                if s.get('skip'):continue
                j=slot(t,tr,s)
                if j['id'] in known:continue
                if j['at']>stamp:
                    counts['future']+=1
                    continue
                counts['generated']+=1
                yield j
    def classify():
        for j in outstanding():
            counts['total']+=1
            k=j['id']
            problem=reason or j.get('problem','')
            if stamp-j['at']>CFG['recovery_seconds']:
                counts['expired']+=1
                problem='超过补跑期限'
            else:
                if j.get('attempts'):problem='已有执行尝试，停止自动重试，需另行核对'
                elif j.get('state')=='blocked' and not reason:
                    check=cal.evaluate(t['triggers'][int(j['key'])],j['at'],rows,False)
                    problem=check.get('problem') or check.get('skip') or ''
                if problem:counts['unavailable']+=1
                elif k in reserved:counts['reserved']+=1
                else:counts['eligible']+=1
            if problem:reasons[problem]=reasons.get(problem,0)+1
            if k in requested and not problem:selected[k]=j
            if k in reserved and not problem:continue
            rank=[int(bool(problem)),-j['at'],k]
            if not before or rank>before:yield rank,j,problem
    batch_size=CFG['batch']
    window=nsmallest(batch_size+1,classify(),key=lambda item:item[0])
    page=window[:batch_size]
    gaps=[dict(id=j['id'],at=j['at'],source=j.get('state','generated'),problem=problem) for _,j,problem in page]
    unseen=counts['total']-counts['reserved']-len(gaps)
    proof=seal(dict(kind='resume',stamp=stamp,context=digest([t,info,rows,known]),
                    allowed={j['id']:digest(j) for _,j,problem in page if not problem}))
    stale=any(k not in selected or digest(selected[k])!=v for k,v in reserved.items())
    return dict(gaps=gaps,counts=counts,reasons=reasons,stale=stale,complete=unseen==0,unshown=unseen,
                more=page[-1][0] if len(window)>batch_size else None,proof=proof),selected,known

def resume(db,t,b,stage=False):
    require(t['status']=='paused','请重新打开暂停任务。')
    proof=verified(b,'resume')
    info=get(db,'pause_info',t['id'])
    ids=b['ids'] if stage else b.get('recover_ids',[])
    if ids or stage:selection(ids,proof['allowed'])
    stamp=now()
    data,selected,known=pause_work(db,t,stamp,info,ids)
    require(proof['context']==data['proof']['context'],'排期或暂停状态已变化，请重新预检。')
    approved=info.get('approved',{})
    require(not data['stale'] or b.get('discard') is True,'已选批次状态变化，请刷新并放弃失效批次。')
    if b.get('discard'):
        require(not stage and not ids,'放弃补跑时不能指定期次。')
        approved={}
    require(not set(ids).intersection(approved),'已确认的期次不可重复加入。')
    chosen={**approved,**{k:proof['allowed'][k] for k in ids}}
    require(all(k in selected and digest(selected[k])==v for k,v in chosen.items()),'期次已过期或条件变化，请重新预检。')
    require(len(chosen)<=t['limit'],'超出任务队列上限，请缩小范围，恢复后再分批处理。')
    if stage:
        require(destination(db,t)==t['dest'],'执行目标变化，请重新核对。')
        info['approved']=chosen
        put(db,'pause_info',t['id'],info)
        return dict(id=t['id'],results=[dict(id=k,allowed=True) for k in ids],reserved=len(chosen))
    # Quiesce old queue rows before reactivating. Future slots and in-flight work stay untouched.
    for j in known.values():
        if j['state'] not in WAIT or j['at']>stamp:continue
        if j['dest']['kind']=='write':state='cancelled'
        elif stamp-j['at']>CFG['recovery_seconds']:state='expired'
        elif j['attempts']:state='failed'
        elif j['state']=='blocked' and j['id'] not in chosen:state='skipped'
        else:state='paused_gap'
        move(db,j,state,'暂停恢复时停止原排队' if j['id'] in chosen else '暂停恢复未补跑，原排队已停止')
    change(db,TASK,t,'active')
    for k in sorted(chosen,key=lambda k:selected[k]['at']):
        j=selected[k]
        if k not in known:j=create(db,t,j,stamp,paused=True)
        intervene(db,dict(command='recover',use_current=True,reason=b['reason']),j,True)
        require(j['state']=='queued','入队条件已变化，请重新预检。')
    for tr in t['triggers']:
        key=f"{t['id']}.{t['version']}.{tr['key']}"
        cursor=get(db,'time_cursor',key)
        put(db,'time_cursor',key,dict(next=cursor.get('next',info['at']),resume=stamp+1))
    put(db,'pause_info',t['id'],dict(at=info['at']))
    scan(db,stamp)
    return dict(id=t['id'],version=t['version'],status=t['status'],recovered=list(chosen),
                skipped=data['counts']['total']-len(chosen),future=data['counts']['future'])

def mutate(db,b,action,external):
    if action=='calendar':
        c=b['calendar']
        key=cc.ident(c)
        rows=resources(db,CAL)
        cal.check(c,rows)
        return co.save(db,CAL,c,'published',key,max([0]+[x['version'] for x in rows if x['id']==key])+1)
    if action=='template':
        require(not b.get('owner') and b.get('public') is True,'请通过任务创建专用版本。')
        if b.get('derived'):
            original=pick(db,TPL,b['derived'])
            require(original['status'] in ('draft','frozen') and b.get('generalized') is True,'请确认通用化，不复制任务私有参数。')
        return template(db,b)
    if action=='task':return task(db,b)
    if action=='adjust':return adjust(db,b,True)
    if action=='batch':return batch(db,b,True)
    if action in ('archive','deprecate','merge'):
        t=pick(db,TPL,b)
        require(t['status'] in ('published','deprecated','frozen','draft'),'已归档或已合并。')
        if action=='archive':require(not references(db,t),'模板仍有历史或在用引用，只能弃用。')
        if action=='merge':
            into=pick(db,TPL,b['into'])
            require(into['status']=='published' and into['id']!=t['id'] and into['target']==t['target'],'请选择相同目标的另一公开模板。')
            put(db,'redirect',t['id']+'.'+str(t['version']),b['into'])
        return change(db,TPL,t,{'archive':'archived','deprecate':'deprecated','merge':'merged'}[action])
    if action=='template_test':
        tpl=pick(db,TPL,b)
        require(tpl['status'] not in ('merged','archived','deprecated') and not stopped(now()),'模板不可用或平台停机。')
        require(tpl['target']['kind'] not in ('flow','cap_flow','write','history'),'流程模板请在编排中试运行，避免发起正式流程。')
        key=digest(['test',b['operation_id']])
        t=dict(id=tpl['id'],version=tpl['version'],template=dict(id=tpl['id'],version=tpl['version']),inputs=tpl['inputs'],route=tpl['route'],
               name='模板测试 · '+tpl['name'],capability_refs=tpl['capability_refs'],resource='',status='active',start=now(),end=None,current=False,
               priority='normal',policy='queue',limit=CFG['queue_limit'],timeout=CFG['queue_timeout'],attempts=1,delay='fixed')
        t['test']=True
        t['dest']=target(db,tpl['target'],t['inputs'],t['route'])
        put(db,'action_owner',key,t)
        return create(db,t,dict(id=key,task=tpl['id'],version=tpl['version'],key='test',name=t['name'],trigger='template_test',node=dict(test=True),at=now(),origin=now()),now())
    if action=='remove_template':
        tpl=pick(db,TPL,b)
        require(tpl['status']=='archived' and not references(db,tpl) and not jobs(db,task=tpl['id']),'只允许删除无引用、无运行记录的归档模板。')
        require(not any(x.get('derived') and x['derived']['id']==tpl['id'] for x in resources(db,TPL)),'该模板存在派生版本。')
        require(not any(x.get('id')==tpl['id'] for x in records(db,'redirect')),'该模板存在合并引用。')
        return change(db,TPL,tpl,'removed')
    if action=='node':
        tpl=pick(db,TPL,b['template'])
        require(tpl['status']=='published' and tpl['target']['kind'] not in ('flow','cap_flow','write','history'),'请选择公开的独立动作模板。')
        return co.save(db,'action_flow',dict(name=co.title(b),template=dict(id=tpl['id'],version=tpl['version']),capability_refs=tpl['capability_refs']),'active')
    if action=='node_run':
        require(not stopped(now()),'平台停机窗口。')
        f=pick(db,'action_flow',b)
        require(f['status']=='active','节点流程未启用。')
        tpl=pick(db,TPL,f['template'])
        ctx={k:co.token(b,k) for k in ('flow_run_id','step_id','shard_id','round_no')}
        key=digest([f['id'],ctx])
        existing=find(db,key)
        if existing:return existing
        t=dict(id=f['id'],version=f['version'],template=f['template'],inputs=tpl['inputs'],route=tpl['route'],capability_refs=tpl['capability_refs'],name=f['name'],resource='',status='active',start=now(),end=None,current=False,
               priority='normal',policy='queue',limit=CFG['queue_limit'],timeout=CFG['queue_timeout'],attempts=1,delay='fixed',node=ctx)
        t['dest']=destination(db,t)
        put(db,'action_owner',key,t)
        return create(db,t,dict(id=key,task=f['id'],version=f['version'],key='node',name=f['name'],trigger='node',node=ctx,at=now(),origin=now()),now())
    require(action in ('enable','pause','run','trigger'),'操作不支持。')
    t=pick(db,TASK,b)
    if action in ('run','trigger'):return submit(db,t,b,now(),external)
    if action=='pause':
        scan(db,now())
        require(t['status']=='active','任务未启用。')
        put(db,'pause_info',t['id'],dict(at=now(),cycle=uid()))
        return change(db,TASK,t,'paused')
    require(t['status'] in ('draft','paused') and (not t['end'] or t['end']>now()),'任务已启用、到期或已换版。')
    require(destination(db,t)==t['dest'],'路由或版本变化，请重新编辑。')
    if t['status']=='paused':return resume(db,t,b)
    require(not b.get('recover_ids'),'新草稿没有暂停期次。')
    tpl=pick(db,TPL,t['template'])
    if tpl['status']=='draft':change(db,TPL,tpl,'frozen')
    for tr in t['triggers']:
        key=f"{t['id']}.{t['version']}.{tr['key']}"
        prev=get(db,'time_cursor',key)
        put(db,'time_cursor',key,dict(next=prev.get('next',now()),resume=now() if prev else 0))
    t=change(db,TASK,t,'active')
    scan(db,now())
    return t

def handle(h,b,external=False):
    action=b['action']
    require((action=='trigger')==external,'请使用正确的触发入口。')
    if action in ('reconcile','compensate'):return aio.reconcile(h,b)
    with ledger(h) as db:
        if action=='read':
            templates=resources(db,TPL)
            for t in templates:
                t['refs']=references(db,t)
                t['redirect']=get(db,'redirect',t['id']+'.'+str(t['version']))
            return dict(config=CFG,calendars=resources(db,CAL),templates=[t for t in templates if t['status']!='removed'],tasks=latest(db,TASK),versions=resources(db,TASK),
                        feeds=records(db,'feed_status'),nodes=resources(db,'action_flow'),jobs=jobs(db),audit=records(db,'auto_audit'),health=get(db,'scheduler','health'),stamp=now(),
                        external=bool(os.environ.get('P001_AUTOMATION_TOKEN')),methods=catalog(h.engine.data_dir)['items'])
        if action=='resume_preview':
            t=pick(db,TASK,b)
            require(t['status']=='paused','仅暂停后可预览。')
            info=get(db,'pause_info',t['id'])
            require(info.get('at') is not None,'暂停时间缺失，请核对暂停记录。')
            return pause_work(db,t,now(),info,before=b.get('before'))[0]
        if action in ('plans','preview','forecast'):require(cc.cap(db,'TIME.CALENDAR',1)['state']=='published','时间日历能力已停用。')
        if action=='plans':return schedules(db,b)
        if action=='preview':return adjust(db,b,False)
        if action=='check':return batch(db,b,False)
        if action=='validate_task':return validate_task_config(db,b)
        if action=='forecast':
            require(b['from']<b['to']<=b['from']+366*86400,'预览不得超过一年。')
            out=[]
            for tr in b['triggers']:
                cal.validate(tr)
                out.append(list(islice(cal.series(tr,b['from'],b['to'],resources(db,CAL)),CFG['preview_count'])))
            return dict(results=out)
        op=co.token(b,'operation_id')
        sig=digest({k:v for k,v in b.items() if k!='trace_id'})
        prior=get(db,'auto_audit',op)
        if prior:
            require(prior['signature']==sig,'同一操作号不可更改请求。','OPERATION_CONFLICT',409)
            result=dict(prior['result'],replayed=True)
            if action in ('run','trigger','node_run','template_test') and result.get('id'):
                result['state']=find(db,result['id'])['state']
            return result
        require(external or b.get('confirmed') is True and b.get('reason','').strip(),'请确认操作并填写原因。')
        cc.clean(b)
        result=mutate(db,b,action,external)
        safe={k:v for k,v in result.items() if k in ('id','status','version','state','results','at','before','conflicts','reserved','recovered','skipped','future')}
        put(db,'auto_audit',op,dict(operation=op,actor='authenticated-trigger' if external else os.environ.get('USERNAME') or 'local',signature=sig,action=action,stamp=now(),reason='外部触发' if external else b['reason'],object=b.get('id'),result=safe))
        return safe

def service(h,method,path):
    require(method=='POST','请使用 POST。')
    external=path.endswith('/trigger')
    if external:
        token=os.environ.get('P001_AUTOMATION_TOKEN')
        require(token and hmac.compare_digest(h.headers.get('Authorization','').encode(),('Bearer '+token).encode()),'触发入口未配置或认证失败。','UNAUTHORIZED',401)
    try:
        b=h._read_json()
        if external:b['action']='trigger'
        return h.send_json(200,handle(h,b,external))
    except (KeyError,IndexError,ValueError,TypeError,AttributeError,OverflowError):
        raise ApiError(422,'INVALID_AUTOMATION','请检查目标、触发时间、版本与参数格式。') from None
