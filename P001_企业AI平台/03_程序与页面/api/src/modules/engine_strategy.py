"""Strategy composition, adoption gates and feedback without a second writer."""
import json, time, uuid
from contextlib import closing
from itertools import combinations
import capability_runtime as runtime
from engine import ApiError

MODES=('formal','temporary','co_build')

def require(ok,msg,code='STRATEGY_INVALID',status=422):
    if not ok: raise ApiError(status,code,msg)

@runtime.governed('STRATEGY.COMPOSE')
def compose(task):
    p=task.get('params') or {}
    decision=p.get('decisionResult')
    if not isinstance(decision,dict):
        return {'method':'STRATEGY_COMPOSE','recommended':False,'degraded':True,'reasons':['缺少已完成的决策模型结果。'],'adoption':'reference_only'}
    evidence=list(dict.fromkeys(task.get('evidenceRefs',[])+decision.get('evidenceRefs',[])))
    if decision.get('degraded') or not decision.get('recommended'):
        return {'method':'STRATEGY_COMPOSE','recommended':False,'degraded':True,'reasons':decision.get('reasons') or decision.get('infeasible_reasons') or ['决策结果不可采用。'],'limits':decision.get('intervals',[]),'evidenceRefs':evidence,'adoption':'reference_only'}
    top=decision['ranked'][0]
    mode=p.get('mode','formal')
    measures=_measure_combinations(p.get('measures') or [],p.get('measureConstraints') or {})
    return {'method':'STRATEGY_COMPOSE','recommended':True,'degraded':False,'actions':top.get('actions',[]),'limits':decision.get('intervals',[]),'comparison':decision.get('ranked',[]),'measureCombinations':measures['items'],'measureLimitations':measures['reasons'],'evidenceRefs':evidence,'adoption':mode if mode in MODES else 'reference_only','canWriteBack':mode=='formal','cannotWriteBack':mode!='formal'}

def _measure_combinations(measures,constraints):
    if not measures:return {'items':[],'reasons':[]}
    items=[];reasons=[];budget=constraints.get('budget');max_resource=constraints.get('resources') or {}
    if budget is None: return {'items':[],'reasons':['措施组合缺少预算上限，只能保留单项建议。']}
    for size in range(1,len(measures)+1):
        for chosen in combinations(measures,size):
            ids={m.get('id') for m in chosen};bad=[]
            for m in chosen:
                if ids.intersection(set(m.get('mutuallyExclusiveWith') or [])):bad.append('互斥措施冲突')
                if not set(m.get('dependsOn') or []).issubset(ids):bad.append('措施依赖未满足')
            cost=sum(float(m.get('cost',0)) for m in chosen)
            if cost>float(budget):bad.append('共享预算超限')
            used={}
            for m in chosen:
                for k,v in (m.get('resources') or {}).items():used[k]=used.get(k,0)+float(v)
            for k,v in max_resource.items():
                if used.get(k,0)>float(v):bad.append(k+'资源超限')
            if bad:reasons.extend(sorted(set(bad)));continue
            items.append({'measureIds':list(ids),'cost':cost,'resources':used,'limitations':[]})
    return {'items':sorted(items,key=lambda x:(x['cost'],len(x['measureIds'])))[:5],'reasons':sorted(set(reasons))}

def init(db):
    db.execute('''CREATE TABLE IF NOT EXISTS strategy_adoptions(
        adoption_id TEXT PRIMARY KEY,operation_id TEXT UNIQUE NOT NULL,strategy_id TEXT NOT NULL,
        strategy_version INTEGER NOT NULL,status TEXT NOT NULL,body TEXT NOT NULL,result TEXT,
        reasons TEXT NOT NULL,audit TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL)''')

def _row(row):
    d=dict(row)
    for k in ('body','result'): d[k]=json.loads(d[k]) if d[k] else None
    for k in ('reasons','audit'): d[k]=json.loads(d[k] or '[]')
    return d

def _write_capability(h, ref):
    require(isinstance(ref,dict) and ref.get('id') and isinstance(ref.get('version'),int) and ref.get('instance_id'), '缺少受管写入能力引用。','WRITE_NOT_ADMITTED',403)
    import capability_center as cc
    cc.init(h)
    with closing(cc.connect(h)) as db:
        c=cc.cap(db,ref['id'],ref['version'])
        require(c['state']=='published' and c['external_write'],'写入能力未准入或已停用。','WRITE_NOT_ADMITTED',403)
        iid=cc.ident(ref,'instance_id')
        binding=cc.get(db,'binding',cc.key(c['id'],cc.version(ref),iid))
        require(binding and (binding['id'],binding['version'],binding['instance_id'])==(c['id'],c['version'],iid)
                and ref.get('auth_id','')==binding['auth_id'],'实例或认证绑定不匹配。','WRITE_NOT_ADMITTED',403)
        inst,_,auth=cc.available(db,c,iid)
        import automation_io
        policy=automation_io.rule(c,inst,auth)
        require(ref.get('scope',policy['scope'])==policy['scope'] and ref.get('auth_version',auth.get('revision'))==auth.get('revision'),
                '写入范围或认证版本不符。','WRITE_NOT_ADMITTED',403)
    return dict(id=c['id'],version=c['version'],instance_id=iid,auth_id=binding['auth_id'],
                auth_version=auth.get('revision'),scope=policy['scope'])

def gate(h,b):
    require(b.get('mode')=='formal','临时分析和共建结果禁止自动回填。','WRITE_BLOCKED',403)
    decision=b.get('decisionResult') or {}
    reasons=[]
    if decision.get('version')!=b.get('decisionVersion'):reasons.append('决策模型版本不一致')
    if decision.get('contextVersion')!=b.get('contextVersion'):reasons.append('上下文版本不一致')
    if not decision.get('recommended') or decision.get('degraded') or decision.get('feasible') is False:reasons.append('决策结果不可采用或已降级')
    if not b.get('sourceRef'):reasons.append('缺少来源引用')
    mappings=b.get('mappings')
    if not isinstance(mappings,list) or not mappings or any(not isinstance(x,dict) or not x.get('sourceField') or not x.get('targetField') for x in mappings):reasons.append('字段映射不完整')
    if b.get('outputSchema')!='strategy.v1':reasons.append('输出契约不匹配')
    if not b.get('permissionEvidence'):reasons.append('缺少权限校验证据')
    if reasons: raise ApiError(422,'ADOPTION_GATE_FAILED','；'.join(reasons),{'checks':reasons})
    return _write_capability(h,b.get('writeCapability'))

def adopt(h,db,b):
    action=b.get('action');now=int(time.time());operation=b.get('operationId') or uuid.uuid4().hex
    init(db)
    if action=='prepare':
        require(isinstance(b.get('strategyId'),str) and isinstance(b.get('strategyVersion'),int),'缺少策略版本。')
        existing=db.execute('SELECT * FROM strategy_adoptions WHERE operation_id=?',(operation,)).fetchone()
        if existing:return _row(existing)
        try:
            capability=gate(h,b);status='prepared';reasons=[];b=dict(b,writeCapability=capability)
        except ApiError as exc:
            status='failed';reasons=[exc.message];capability=None
        audit=[dict(action='prepare',operationId=operation,at=now,sourceRef=b.get('sourceRef'),strategyVersion=b.get('strategyVersion'))]
        adoption=uuid.uuid4().hex
        db.execute('INSERT INTO strategy_adoptions VALUES(?,?,?,?,?,?,?,?,?,?,?)',(adoption,operation,b['strategyId'],b['strategyVersion'],status,json.dumps(b,ensure_ascii=False),None,json.dumps(reasons,ensure_ascii=False),json.dumps(audit,ensure_ascii=False),now,now))
        db.commit();out=_row(db.execute('SELECT * FROM strategy_adoptions WHERE adoption_id=?',(adoption,)).fetchone())
        out['checks']={'writeCapability':capability,'status':status};return out
    row=db.execute('SELECT * FROM strategy_adoptions WHERE adoption_id=?',(b.get('adoptionId'),)).fetchone()
    require(row,'采纳记录不存在。','ADOPTION_NOT_FOUND',404);r=_row(row)
    if action=='commit':
        require(r['status']=='prepared','采纳记录不是可提交状态。','ADOPTION_CONFLICT',409)
        if r['body'].get('decisionVersion')!=r['body'].get('strategyVersion'):raise ApiError(409,'VERSION_CONFLICT','策略与决策结果版本不一致，停止回填。')
        gate(h,r['body'])
        r['status']='approved_pending_task';r['audit'].append(dict(action='commit',operationId=operation,at=now));r['result']={'writeStatus':'awaiting_automation_task','cannotClaimSourceWrite':True}
    elif action=='revoke':
        require(r['status'] in ('prepared','approved_pending_task'),'当前状态不可撤销。','ADOPTION_CONFLICT',409)
        r['status']='revoked';r['audit'].append(dict(action='revoke',operationId=operation,at=now));r['result']={'writeStatus':'stopped'}
    elif action=='conflict':
        require(r['status'] in ('prepared','approved_pending_task'),'当前状态不可标记冲突。','ADOPTION_CONFLICT',409)
        r['status']='conflict';r['reasons'].append(str(b.get('reason') or '检测到版本或映射冲突'));r['audit'].append(dict(action='conflict',operationId=operation,at=now));r['result']={'writeStatus':'stopped'}
    elif action=='feedback':
        require(r['status']=='approved_pending_task','只有待执行采纳记录可以回传履约结果。','ADOPTION_CONFLICT',409)
        state=b.get('receiptStatus');require(state in ('completed','failed','unknown'),'履约状态无效。')
        r['status']=state;r['result']={'receiptRef':b.get('receiptRef'),'feedback':b.get('feedback',{})};r['audit'].append(dict(action='feedback',operationId=operation,at=now,receiptRef=b.get('receiptRef')))
    elif action=='optimize':
        feedback=b.get('feedback') or {};require(feedback,'请提供履约反馈。')
        return {'status':'reviewed','adoptionId':r['adoption_id'],'suggestions':[{'type':'review','reason':'基于履约反馈生成复盘建议，需人工审核后形成新版本。','feedback':feedback}],'autoPublish':False}
    else: raise ApiError(422,'ADOPTION_ACTION','不支持的采纳操作。')
    r['updated']=now;db.execute('UPDATE strategy_adoptions SET status=?,result=?,reasons=?,audit=?,updated=? WHERE adoption_id=?',(r['status'],json.dumps(r['result'],ensure_ascii=False),json.dumps(r['reasons'],ensure_ascii=False),json.dumps(r['audit'],ensure_ascii=False),now,r['adoption_id']));db.commit();return r

