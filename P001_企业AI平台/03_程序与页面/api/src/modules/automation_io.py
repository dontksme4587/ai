"""Restricted integrations for the local scheduler. No raw business rows are persisted."""
import json, re, time, uuid, threading, logging
from urllib.parse import urlsplit,urlencode
import coordination as co
import capability_center as cc
from coordination import require, ApiError
from capability_openapi import fingerprint

PROTOCOL='reference-v1'
OUT={'operation_id':'string','status':'string','receipt':'string'}
LOG=logging.getLogger(__name__)

def rule(c,inst,auth):
    cid=cc.key(c['id'],c['version'],inst['id'])
    policy=cc.POLICY.get('automation_writes',{}).get(cid,{})
    path=cc.validate_endpoint(inst,c)
    require(c['adapter']=='write' and c['external_write'] and c['contract'].get('method')=='POST'
            and c['contract']['inputs']=={'reference':'string'} and c['contract']['outputs']==OUT
            and not any(c['contract'].get(k) for k in ('inputs_map','outputs_map'))
            and all(v=='body' for v in c['contract'].get('locations',{}).values()),'需要固定的引用写入契约。')
    require(isinstance(policy.get('scope'),str) and cc.SAFE.fullmatch(policy['scope']) and type(policy.get('expires'))==int,'请先批准写入范围及截止时间。','WRITE_BLOCKED',403)
    require(policy.get('url')==inst['endpoint_ref']+path and policy.get('environment')==inst['environment']
            and policy.get('enabled') is True and policy.get('expires',0)>int(time.time())
            and policy.get('approval') and policy.get('scope') and policy.get('protocol')==PROTOCOL
            and policy['url'] not in cc.POLICY.get('read_post_urls',[]),'未批准当前环境的写入、范围或已过期。','WRITE_BLOCKED',403)
    paths=[path]+[policy.get(k,'') for k in ('probe','lookup','compensate')]
    require(len(set(paths))==4 and all(re.fullmatch(r'/[\w./-]+',p) and '..' not in p and '//' not in p for p in paths)
            and inst['endpoint_ref']+paths[-1] not in cc.POLICY.get('read_post_urls',[]),'请配置独立的探测、回查和补偿路径。')
    require(auth or (inst['environment']=='test' and urlsplit(inst['endpoint_ref']).hostname in ('localhost','127.0.0.1','::1')),
            '写入需要绑定专用认证。','AUTH_REQUIRED',409)
    return policy

def probe(c,inst,auth):
    policy=rule(c,inst,auth)
    result=cc.https_json(inst,'GET',policy['probe'],cc.credential(auth))
    require(result.get('protocol')==PROTOCOL and all(result.get(k) is True for k in ('idempotent','lookup','compensate')),
            '目标未声明逐项幂等、回查和补偿。')
    return fingerprint(policy)

def validate_write(db,spec,inputs):
    c=cc.cap(db,spec['id'],spec['version'])
    inst,b,auth=cc.available(db,c,spec['instance_id'])
    policy=rule(c,inst,auth)
    refs=inputs.get('references')
    from time_calendar import CFG
    require(set(inputs)=={'references'} and isinstance(refs,list) and 0<len(refs)<=CFG['write_limit']
            and all(isinstance(x,str) and cc.SAFE.fullmatch(x) and x not in ('.','..') for x in refs)
            and len(refs)==len(set(refs)),'请提供不重复、含业务版本的不可变引用，数量不得超过写入上限。')
    return dict(kind='write',id=c['id'],version=c['version'],name=c['name'],instance_id=inst['id'],
                environment=inst['environment'],url=policy['url'],scope=policy['scope'],auth_id=b['auth_id'],
                auth_version=auth.get('revision'),policy=fingerprint(policy))

def process_key(d,reference):
    # Deduplicate across runs, task versions and retries, including after credential rotation.
    return fingerprint([d['scope'],reference])

def status(items):
    states={x['state'] for x in items}
    if states & {'sending','unknown','undo_pending','undo_unknown'}:return 'unknown'
    if states=={'completed'}:return 'completed'
    if states=={'compensated'}:return 'compensated'
    if states=={'cancelled'}:return 'cancelled'
    if states & {'completed','compensated'}:return 'partial'
    return 'failed'

def materialize(db,j):
    items=[]
    for x in j['items']:
        row=cc.get(db,'write_item',x['operation_id'])
        items.append(row if row and row['owner']==j['id'] else x)
    j['items']=items
    return items

def store_item(db,j,x):
    cc.put(db,'write_item',x['operation_id'],x)
    materialize(db,j)
    db.execute('UPDATE auto_jobs SET body=? WHERE id=?',(co.encode(j),j['id']))

def transport(db,d):
    c=cc.cap(db,d['id'],d['version'])
    inst,b,auth=cc.available(db,c,d['instance_id'])
    policy=rule(c,inst,auth)
    require(d['policy']==fingerprint(policy) and d['auth_id']==b['auth_id'] and d['auth_version']==auth.get('revision'),
            '批准范围或凭据版本变化，请核对。')
    return inst,policy,cc.credential(auth),c['contract']['path']

def send(conn,x,action):
    inst,policy,headers,path=conn
    undo=action=='compensate' or action=='reconcile' and x['state'] in ('undo_pending','undo_unknown')
    op=x['operation_id']
    key=fingerprint([op,'compensate']) if undo else op
    result='undo_unknown' if undo else 'unknown'
    received=''
    try:
        if action=='reconcile':
            reply=cc.https_json(inst,'GET',policy['lookup']+'?'+urlencode({'operation_id':key}),headers)
        else:
            payload=dict(operation_id=op,receipt=x['receipt']) if undo else dict(reference=x['id'])
            headers.update({'Content-Type':'application/json','Idempotency-Key':key})
            reply=cc.https_json(inst,'POST',policy['compensate'] if undo else path,headers,co.encode(payload).encode())
        cc.typed(OUT,reply,False)
        require(reply['operation_id']==key and cc.SAFE.fullmatch(reply['receipt']),'回执与原操作不匹配。')
        received=reply['receipt']
        if reply['status']=='completed':result='compensated' if undo else 'completed'
        elif reply['status'] in ('retryable','rejected'):result='completed' if undo else reply['status']
        note=reply['status'] if reply['status'] in ('retryable','rejected','completed','pending') else 'UNKNOWN'
    except Exception as exc:
        note=getattr(exc,'code','UNKNOWN')
    return dict(action=action,operation_id=key,stamp=int(time.time()),state=result,receipt=received,note=note)

def finish_item(db,j,x,reply):
    if reply['state']=='completed' and reply['operation_id']==x['operation_id']:x['receipt']=reply['receipt']
    x.update(state=reply['state'],note=reply['note'])
    x['history'].append(reply)
    store_item(db,j,x)

def authorize(db,t,job_id):
    d=t['dest']
    for ref in t['inputs']['references']:
        key=process_key(d,ref)
        owner=cc.get(db,'write_item',key)
        require(not owner,'该业务引用已有操作，请到原运行查看或核实。','DUPLICATE',409)
        cc.put(db,'write_item',key,dict(id=ref,owner=job_id,operation_id=key,state='reserved',
              revision=d['version'],history=[],note='已确认，待派发'))

def write_batch(h,j,t):
    import automation as a
    for ref in t['inputs']['references']:
        key=process_key(j['dest'],ref)
        with co.ledger(h) as db:
            current=a.find(db,j['id'])
            x=cc.get(db,'write_item',key)
            require(x.get('owner')==j['id'],'写入占用不符。')
            if x['state'] not in ('reserved','retryable'):continue
            if current['state']!='running' or not a.active(a.pick(db,a.TASK,t),a.now()) or a.stopped(a.now()):
                x.update(state='cancelled',note='发送前已停止')
                store_item(db,current,x)
                continue
            try:conn=transport(db,j['dest'])
            except (ApiError,OSError) as exc:
                x.update(state='retryable',note=getattr(exc,'code','NOT_SENT'))
                store_item(db,current,x)
                continue
            x.update(state='sending',note='待核对')
            x['history'].append(dict(action='dispatch',stamp=a.now(),attempt=j['attempts'][-1]['operation_id']))
            store_item(db,current,x)
        reply=send(conn,x,'apply')
        with co.ledger(h) as db:finish_item(db,a.find(db,j['id']),x,reply)
    with co.ledger(h) as db:items=materialize(db,a.find(db,j['id']))
    return status(items),items

def reconcile(h,b):
    import automation as a
    action=b['action']
    op=co.token(b,'operation_id')
    require(b.get('confirmed') is True and b['reason'].strip(),'必须确认并填写原因。')
    cc.clean(b)
    sig=fingerprint({k:v for k,v in b.items() if k!='trace_id'})
    with co.ledger(h) as db:
        prev=cc.get(db,'auto_audit',op)
        if prev:
            require(prev['signature']==sig,'操作号冲突。')
            return dict(prev['result'],replayed=True)
        j=a.find(db,b['id'])
        require(j and j['dest']['kind']=='write' and j['state'] not in a.WAIT+('running','stopping'),'请等待派发结束。')
        allowed=('unknown','sending','undo_pending','undo_unknown') if action=='reconcile' else ('completed',)
        selected=[x for x in materialize(db,j) if x['operation_id'] in b['items'] and x['state'] in allowed]
        require(selected and len(selected)==len(b['items'])<=a.CFG['batch'],'请重新勾选可处理的明细。')
        if action=='compensate':
            require(not a.stopped(a.now()) and j['state']!='unknown' and b.get('ack')==j['dest']['scope'],'先核清所有结果，确认补偿范围。')
        require(j.get('processing')!=co.SESSION,'该批次正在核对。')
        transport(db,j['dest'])
        j['processing']=co.SESSION
        a.move(db,j,'unknown','核查或补偿处理中')
        audit=dict(action=action,signature=sig,operation=op,reason=b['reason'],stamp=a.now(),object=j['id'],
                   items=b['items'],result=dict(state='unknown',id=j['id']))
        cc.put(db,'auto_audit',op,audit)
    try:
        for x in selected:
            with co.ledger(h) as db:
                conn=transport(db,j['dest'])
                if action=='compensate':
                    require(not a.stopped(a.now()),'当前为停机窗口。')
                    x['state']='undo_pending'
                    store_item(db,j,x)
            reply=send(conn,x,action)
            with co.ledger(h) as db:finish_item(db,j,x,reply)
    finally:
        with co.ledger(h) as db:
            j=a.find(db,b['id'])
            j.pop('processing',None)
            j['business']=status(materialize(db,j))
            a.move(db,j,j['business'],b['reason'])
            audit['result']['state']=j['state']
            cc.put(db,'auto_audit',op,audit)
    return audit['result']

def historical(db,spec,inputs):
    c=cc.cap(db,spec['id'],spec['version'])
    contract=c['contract']
    require(c['adapter']=='https' and not c['external_write'] and contract['inputs'].get('as_of')=='integer'
            and contract['outputs'].get('as_of')=='integer' and contract['outputs'].get('evidence')=='string'
            and 'as_of' not in inputs,'历史能力须接收、回传 as_of 秒时间戳并返回 evidence 编号，用户不能覆盖时点。')
    cc.typed(contract['inputs'],dict(inputs,as_of=0))
    expected=cc.resolve(db,dict(standard_id=c['id'],standard_version=c['version'],instance_id=cc.ident(spec,'instance_id')))
    require(expected['code']=='OK','原期查询能力不可用，请检查准入。')
    return dict(kind='history',name=c['name'],id=c['id'],version=c['version'],instance_id=spec['instance_id'],expected=expected)

def read_period(h,j,t,b):
    d=j['dest']
    stamp=j['origin']
    args=dict(b,standard_id=d['id'],standard_version=d['version'],instance_id=d['instance_id'],
              inputs=dict(t['inputs'],as_of=stamp),params={},expected=d['expected'])
    out=cc.invoke(h,args,dict(id=t['id'],version=t['version'],owner_kind='automated',capability_refs=t['capability_refs']),fixed=True,resource=t.get('resource',''))['output']
    require(out.get('as_of')==stamp and cc.SAFE.fullmatch(out.get('evidence','')),'原期次与来源依据不符，未采用当前值。','PERIOD_MISMATCH')
    return dict(as_of=stamp,evidence=out['evidence'],digest=fingerprint(out))

def feed_pin(db,spec):
    c=cc.cap(db,spec['id'],spec['version'])
    ctt=c['contract']
    require(c['adapter']=='https' and not c['external_write'] and ctt['inputs']=={'cursor':'string'} and
            ctt['outputs'].get('events')=='array' and ctt['outputs'].get('cursor')=='string','事件源需接收 cursor 并返回 events 和 cursor。')
    args=dict(standard_id=c['id'],standard_version=c['version'],instance_id=cc.ident(spec,'instance_id'))
    choice=cc.resolve(db,args)
    require(choice['code']=='OK','事件源未通过准入。')
    return dict(args,expected=choice)

def poll(h):
    import automation as a
    with co.ledger(h) as db:
        tasks=a.latest(db,a.TASK)
    for t in tasks:
        if not a.active(t,a.now()) or a.stopped(a.now()):continue
        for tr in t['triggers']:
            if not tr.get('feed') or not tr.get('enabled',True):continue
            key=f"{t['id']}.{t['version']}.{tr['key']}"
            with co.ledger(h) as db:
                last=cc.get(db,'feed_status',key)
            state=dict(id=key,task=t['id'],version=t['version'],trigger=tr['key'],stamp=a.now(),
                       cursor=last.get('cursor',''),count=0,trace_id=a.uid())
            try:
                args=tr['feed_pin']
                result=cc.invoke(h,dict(args,confirmed=True,inputs=dict(cursor=state['cursor']),operation_id=a.uid(),trace_id=state['trace_id']),fixed=True)['output']
                nxt=result['cursor']
                require((not nxt or cc.SAFE.fullmatch(nxt)) and (not result['events'] or nxt and nxt!=state['cursor']),'事件游标无效。')
                for e in result['events']:
                    require(isinstance(e,dict) and isinstance(e.get('event'),str),'事件结构不符合约定。')
                    if e['event']!=tr['event']:continue
                    op=fingerprint([t['id'],t['version'],tr['key'],args['standard_id'],args['instance_id'],cc.ident(e)])
                    fields={tr['field']:e['fields'][tr['field']]} if tr['kind']=='condition' else {}
                    a.handle(h,dict(action='trigger',id=t['id'],version=t['version'],key=tr['key'],event=e['event'],
                                    operation_id=op,fields=fields),True)
                    state['count']+=1
                state.update(cursor=nxt,status='completed')
            except Exception as exc:
                state.update(status='failed',error=getattr(exc,'code',type(exc).__name__))
            with co.ledger(h) as db:cc.put(db,'feed_status',key,state)

def listen(h,seconds):
    def loop():
        while True:
            try:poll(h)
            except Exception as exc:LOG.error('事件轮询异常 %s',type(exc).__name__)
            time.sleep(seconds)
    threading.Thread(target=loop,name='automation-events',daemon=True).start()
