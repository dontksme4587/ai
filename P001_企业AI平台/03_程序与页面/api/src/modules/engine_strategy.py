"""Strategy composition, adoption gates and feedback without a second writer."""
import json, time, uuid, hashlib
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
        return {'method':'STRATEGY_COMPOSE','recommended':False,'degraded':True,'reasons':['缺少已完成的决策模型结果。'],'adoption':'reference_only','canWriteBack':False,'cannotWriteBack':True}
    evidence=list(dict.fromkeys(task.get('evidenceRefs',[])+decision.get('evidenceRefs',[])))
    if decision.get('degraded') or not decision.get('recommended'):
        return {'method':'STRATEGY_COMPOSE','recommended':False,'degraded':True,'reasons':decision.get('reasons') or decision.get('infeasible_reasons') or ['决策结果不可采用。'],'limits':decision.get('intervals',[]),'evidenceRefs':evidence,'adoption':'reference_only','canWriteBack':False,'cannotWriteBack':True}
    ranked=decision.get('ranked')
    if not isinstance(ranked,list) or not ranked or not isinstance(ranked[0],dict) or not isinstance(ranked[0].get('actions'),list) or not ranked[0]['actions']:
        return dict(method='STRATEGY_COMPOSE',recommended=False,degraded=True,reasons=['没有可核实的候选动作。'],
                    evidenceRefs=evidence,adoption='reference_only',canWriteBack=False,cannotWriteBack=True)
    top=ranked[0]
    measures=_measure_combinations(p.get('measures') or [],p.get('measureConstraints') or {})
    temporary=p.get('mode') in ('temporary','co_build')
    return {'method':'STRATEGY_COMPOSE','recommended':temporary,'degraded':not temporary,'reasons':['候选方案仅供参考，尚未核实正式指标到决策输入的映射。'],'actions':top.get('actions',[]),'limits':decision.get('intervals',[]),'comparison':decision.get('ranked',[]),'measureCombinations':measures['items'],'measureLimitations':measures['reasons'],'evidenceRefs':evidence,'adoption':'reference_only','canWriteBack':False,'cannotWriteBack':True}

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

def proposal(h,db,b,ctx=None):
    # Local review only. Model inputs remain supplied scenarios, never proof of execution.
    import coordination as co
    from engine_tasks import as_dict
    row=db.execute("SELECT * FROM engine_tasks WHERE task_id=? AND engine='analysis' AND status='completed'",
                   (b.get('decisionTaskId'),)).fetchone()
    require(row,'缺少已完成的决策任务。','DECISION_NOT_READY',409)
    t=as_dict(row)
    model=t['trace'].get('modelSource') or {}
    result=t['result'] or {}
    require(model and model.get('version')==b.get('decisionVersion') and t['context_version']==b.get('contextVersion')
            and result.get('recommended') and not result.get('degraded') and result.get('ranked'),
            '决策版本、上下文或结果不可用。')
    published=db.execute("SELECT config FROM decision_models WHERE model_id=? AND version=? AND status='active'",
                         (model['model_id'],model['version'])).fetchone()
    require(published and dict(json.loads(published['config']),source='decision_models')==model,'决策配置已变化。')
    rule=co.selected(co.resources(db,'strategy'),b['strategyId'],b['strategyVersion'])
    require(rule['status']=='active' and rule.get('hit') and rule.get('rules'),'策略未启用或未命中。')
    require(dict(id=rule['id'],version=rule['version']) in t['body'].get('objectRefs',[]),'决策未引用本策略版本。')
    current=co.resolve(ctx if ctx is not None else co.context(h),rule['pin'])
    require(not current['inactive'],'模型引用失效。')
    metrics=co.resources(db,'metric')
    refs=[]
    for r in rule['rules']:
        x=co.selected(metrics,r['request_id'],r['version'])
        require(x['status']=='completed' and x['pin']==rule['pin'] and x.get('scope') and x['trace_id']==r['trace_id']
                and x['trace_id'] in t['body'].get('evidenceRefs',[]) and co.formal.number(x['value'])==co.formal.number(r['value'])
                and any(z['id']==x['metric_id'] and z['v']==x['version'] and z['state']=='通过' for z in current['metrics']),
                '正式结果、口径或证据不一致。')
        records=db.execute("SELECT * FROM receipts WHERE trace=? AND status='completed'",(x['trace_id'],)).fetchall()
        require(len(records)==1,'正式查询回执缺失或不唯一。')
        receipt=json.loads(records[0]['summary'])
        require(receipt.get('kind') in ('formal','metric') and receipt.get('pin')==x['pin']
                and x['id'] in receipt.get('request_ids',[]) and not receipt.get('missing') and receipt.get('sources')
                and all(s.get('version') or s.get('source_time') for s in receipt['sources'])
                and any(c.get('metric')==x['name'] and c.get('windows') for c in receipt.get('calculations',[])),
                '正式来源、版本、范围或时间依据不完整。')
        refs.append(x)
    require(all(x['scope']==refs[0]['scope'] for x in refs),'统计范围不一致。')
    co.metric_guards(h.knowledge,refs,review=True)
    return dict(decisionTrace=t['trace']['traceId'],model=model,metricResults=[x['id'] for x in refs],
                scope=refs[0]['scope'],choices=result['ranked'],writeAuthorized=False)

def check_operation(db,operation,adoption):
    prior=db.execute('''SELECT a.adoption_id FROM strategy_adoptions a,json_each(a.audit) e
        WHERE json_extract(e.value,'$.operationId')=? AND a.adoption_id<>? LIMIT 1''',(operation,adoption)).fetchone()
    require(not prior,'操作号已用于其他采纳记录。','ADOPTION_CONFLICT',409)

def adopt(h,db,b):
    action=b.get('action');now=int(time.time())
    if 'operation_id' in b:
        b=dict(b)
        operation=b.pop('operation_id')
        require(b.get('operationId',operation)==operation,'两个操作号不一致。','ADOPTION_CONFLICT',409)
        b['operationId']=operation
    operation=b.get('operationId',uuid.uuid4().hex)
    init(db)
    if action=='get':
        row=db.execute('SELECT * FROM strategy_adoptions WHERE adoption_id=?',(b.get('adoptionId'),)).fetchone()
        require(row,'采纳记录不存在。','ADOPTION_NOT_FOUND',404)
        saved=_row(row)
        body=saved.pop('body')
        saved['reviewEvidence']=body.get('reviewEvidence')
        saved['decisionTaskId']=body.get('decisionTaskId')
        saved['audit']=[{k:v for k,v in item.items() if k not in ('signature','sourceRef')} for item in saved['audit']]
        return saved
    require('reviewEvidence' not in b,'核查依据由服务端生成。')
    require(isinstance(operation,str) and operation.strip(),'操作号无效。')
    signature=hashlib.sha256(json.dumps(b,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    if action=='prepare':
        original=b
        require(isinstance(b.get('strategyId'),str) and isinstance(b.get('strategyVersion'),int),'缺少策略版本。')
        existing=db.execute('SELECT * FROM strategy_adoptions WHERE operation_id=?',(operation,)).fetchone()
        if existing:
            saved=_row(existing)
            require(saved['audit'][0].get('signature')==signature,'同一操作号的请求已改变或历史请求无法核实。','ADOPTION_CONFLICT',409)
            return saved
        try:
            if b.get('listOnly') is True:
                require(not any(k in b for k in ('decisionResult','permissionEvidence','writeCapability')),
                        '清单模式只接受决策任务引用，不接受客户端结果和写入授权。')
                capability=None
                b=dict(b,reviewEvidence=proposal(h,db,b))
            else:
                capability=gate(h,b)
                b=dict(b,writeCapability=capability)
            status='prepared';reasons=[]
        except ApiError as exc:
            status='failed';reasons=[exc.message];capability=None
        audit=[dict(action='prepare',signature=signature,operationId=operation,at=now,sourceRef=b.get('sourceRef'),strategyVersion=b.get('strategyVersion'))]
        adoption=uuid.uuid4().hex
        db.execute('BEGIN IMMEDIATE')
        if db.execute('SELECT 1 FROM strategy_adoptions WHERE operation_id=?',(operation,)).fetchone():
            db.rollback()
            return adopt(h,db,original)
        check_operation(db,operation,adoption)
        db.execute('INSERT INTO strategy_adoptions VALUES(?,?,?,?,?,?,?,?,?,?,?)',(adoption,operation,b['strategyId'],b['strategyVersion'],status,json.dumps(b,ensure_ascii=False),None,json.dumps(reasons,ensure_ascii=False),json.dumps(audit,ensure_ascii=False),now,now))
        db.commit();out=_row(db.execute('SELECT * FROM strategy_adoptions WHERE adoption_id=?',(adoption,)).fetchone())
        out['checks']={'writeCapability':capability,'status':status,'writeAuthorized':False,'scope':'list_only' if b.get('listOnly') is True else 'binding_only'};return out
    if action=='commit':
        preview=db.execute('SELECT body FROM strategy_adoptions WHERE adoption_id=?',(b.get('adoptionId'),)).fetchone()
        require(preview,'采纳记录不存在。','ADOPTION_NOT_FOUND',404)
        require(json.loads(preview['body']).get('listOnly') is True,'能力绑定预检不能作为采纳授权。','ADOPTION_EVIDENCE_REQUIRED',409)
        import coordination as co
        ctx=co.context(h)
    db.execute('BEGIN IMMEDIATE')
    row=db.execute('SELECT * FROM strategy_adoptions WHERE adoption_id=?',(b.get('adoptionId'),)).fetchone()
    require(row,'采纳记录不存在。','ADOPTION_NOT_FOUND',404);r=_row(row)
    check_operation(db,operation,r['adoption_id'])
    for entry in r['audit']:
        if entry.get('operationId')==operation:
            require(entry.get('signature')==signature,'操作号与原请求不一致。','ADOPTION_CONFLICT',409)
            return r
    if action=='commit':
        require(r['status']=='prepared','采纳记录不是可提交状态。','ADOPTION_CONFLICT',409)
        body=r['body']
        require(body.get('listOnly') is True and body.get('reviewEvidence'),'仅完成能力准入预检，缺少可核实的正式采纳依据。','ADOPTION_EVIDENCE_REQUIRED',409)
        require(b.get('confirmed') is True and type(b.get('rank')) is int,'需要人工明确选定候选。')
        verified=proposal(h,db,body,ctx)
        require(verified==body['reviewEvidence'],'依据已变更，请重新核算。')
        choice=next((x for x in verified['choices'] if x['rank']==b['rank']),None)
        require(choice and choice.get('actions'),'没有对应候选动作。')
        r['status']='approved_pending_task'
        r['result']=dict(actions=choice['actions'],writeStatus='not_dispatched',cannotClaimSourceWrite=True)
        r['audit'].append(dict(action='commit',operationId=operation,at=now,rank=b['rank']))
    elif action=='revoke':
        require(r['status'] in ('prepared','approved_pending_task'),'当前状态不可撤销。','ADOPTION_CONFLICT',409)
        r['status']='revoked';r['audit'].append(dict(action='revoke',operationId=operation,at=now));r['result']={'writeStatus':'local_revoked','externalCancellationConfirmed':False}
    elif action=='conflict':
        require(r['status'] in ('prepared','approved_pending_task'),'当前状态不可标记冲突。','ADOPTION_CONFLICT',409)
        r['status']='conflict';r['reasons'].append(str(b.get('reason') or '检测到版本或映射冲突'));r['audit'].append(dict(action='conflict',operationId=operation,at=now));r['result']={'writeStatus':'local_conflict','externalCancellationConfirmed':False}
    elif action=='feedback':
        require(r['status']=='approved_pending_task','只有待执行采纳记录可以回传履约结果。','ADOPTION_CONFLICT',409)
        require(not r['body'].get('listOnly'),'处置清单没有派发记录。','RECEIPT_UNVERIFIED',409)
        require(b.get('receiptStatus')=='unknown','缺少服务端采纳到执行尝试的绑定，不能据客户端回执确认终态。','RECEIPT_UNVERIFIED',409)
        r['status']='unknown'
        r['audit'].append(dict(action='feedback',operationId=operation,at=now,receiptRef=b.get('receiptRef')))
    elif action=='optimize':
        require(r['status'] in ('completed','partial','failed') and (r.get('result') or {}).get('receiptRef'),
                '没有可核实履约结果，效果待评价。','RECEIPT_UNVERIFIED',409)
        feedback=b.get('feedback') or {};require(feedback,'请提供履约反馈。')
        return {'status':'reviewed','adoptionId':r['adoption_id'],'suggestions':[{'type':'review','reason':'基于履约反馈生成复盘建议，需人工审核后形成新版本。','feedback':feedback}],'autoPublish':False}
    else: raise ApiError(422,'ADOPTION_ACTION','不支持的采纳操作。')
    r['audit'][-1]['signature']=signature
    r['updated']=now;db.execute('UPDATE strategy_adoptions SET status=?,result=?,reasons=?,audit=?,updated=? WHERE adoption_id=?',(r['status'],json.dumps(r['result'],ensure_ascii=False),json.dumps(r['reasons'],ensure_ascii=False),json.dumps(r['audit'],ensure_ascii=False),now,r['adoption_id']));db.commit();return r

