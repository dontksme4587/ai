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

def check_dependencies(receipt, metric):
    matches=[c for c in receipt.get('calculations',[]) if
             c.get('metric_id',metric['metric_id'])==metric['metric_id'] and c.get('metric')==metric['name']]
    require(len(matches)==1 and matches[0].get('windows'),'无法唯一定位指标计算依据。')
    calc=matches[0]
    if receipt.get('missing'):
        parents={b['node']:b['parent'] for b in receipt['pin']['bindings']}
        used=set()
        for key in calc['windows']:
            node=int(key)
            while node is not None and node not in used:
                require(node in parents,'缺少指标依赖路径。')
                used.add(node)
                node=parents[node]
        for gap in receipt['missing']:
            require(gap.get('rule')=='relation' and gap.get('target_node') in parents
                    and gap['target_node'] not in used,'指标依赖关系缺失或历史依据不足，不能按零处理。')
    return calc

def snapshot_rows(receipt,x):
    scope=receipt['snapshot']
    calc=check_dependencies(receipt,x)
    require(set(scope)=={'group','dimension','cutoff','unit','metric_id','version'}
            and all(isinstance(scope[k],str) and scope[k].strip() for k in scope if k!='version')
            and type(scope['version']) is int and scope['version']==x['caliber_version']
            and all(scope[k]==x[k] for k in ('group','dimension','unit','metric_id')),
            '指标版本、单位或分组不匹配。')
    windows=calc['windows']
    w=windows.get(str(x['group_node'])) or windows.get(x['group_node'])
    require(len(windows)==1 and w and w['mode']=='balance' and not w.get('skipEmpty')
            and w['start']==w['end']==scope['cutoff'],'快照过期、截止日不一致或不是单日余额。')
    rows=[r for g in calc['groups'] if g['group']==scope['group'] and g['node']==x['group_node'] for r in g['rows']]
    versions={(t['id'],t['version']) for b in receipt['pin']['bindings'] if b['node']==x['group_node'] for t in b['tables']}
    require(rows and all(r['identity'].get(scope['dimension'])==scope['group']
            and r.get('origin') and r['identity'].get(w['field'])==scope['cutoff']
            and (r['origin']['table'],r['origin']['version']) in versions and r['origin'].get('row') for r in rows)
            and receipt['sources'] and all(s.get('version') and s.get('complete') is not False for s in receipt['sources']),
            '快照来源、分组或行证据不完整。')
    require(len({(r['origin']['table'],r['origin']['row']) for r in rows})==len(rows),'快照行重复。')
    return rows

def snapshot_proof(db,x,h):
    records=db.execute("SELECT * FROM receipts WHERE trace=? AND status='completed'",(x['trace_id'],)).fetchall()
    require(len(records)==1,'缺少唯一正式回执。')
    row=records[0]
    receipt=json.loads(row['summary'])
    require(receipt.get('work')==x.get('work') and receipt.get('access')==x.get('access'),'正式结果与目标不符。')
    require(receipt.get('kind')=='metric' and receipt.get('request_ids')==[x['id']]
            and receipt.get('snapshot')==x['snapshot'] and receipt['pin']==x['pin'],'正式快照回执不匹配。')
    import inventory_review
    review=receipt.get('inventory_review')
    if review or any(inventory_review.inventory_formula(calc['formula']) for calc in receipt['calculations']):
        require(len(receipt['calculations'])==1 and inventory_review.inventory_formula(receipt['calculations'][0]['formula']),
                '库存指标公式无法核实。')
        require(review and review.get('items') and review['request_id']==x['id'] and review['trace_id']==x['trace_id']
                and review['value']==x['value'] and x['unit']==x['snapshot']['unit'] and x['group']==x['snapshot']['group'] and review['scope']==x['snapshot']
                and x['metric_id']==x['snapshot']['metric_id'] and x['version']==x['snapshot']['version']
                and review['model_id']==x['pin']['model_id'] and review['model_version']==x['pin']['version'],
                '库存核查依据缺失或已变化，请重新查询。')
        inventory_review.validate_files(h,x['pin'],review['files'])
    return dict(**({'work':x['work']} if x.get('work') else {}),operation=row['operation'],trace=x['trace_id'],request=x['id'],snapshot=x['snapshot'],
                value=x['value'],pin=x['pin'],rows=snapshot_rows(receipt,x),**({'inventory_review':review} if review else {}))

def rule_list(h,db,b,ctx):
    import coordination as co
    rule=co.selected(co.resources(db,'strategy'),b['strategyId'],b['strategyVersion'])
    require(rule.get('snapshot') and rule['status']=='active' and rule['hit'] and len(rule['rules'])==1
            and not rule.get('capability_refs'),'只允许启用且超限的单项快照规则生成本地清单。')
    current=co.resolve(ctx if ctx is not None else co.context(h),rule['pin'])
    r=rule['rules'][0]
    x=co.selected(co.resources(db,'metric'),r['request_id'],r['version'])
    co.check_work(h,db,rule,b)
    require(x.get('work')==rule.get('work') and x.get('access')==rule.get('access'),'策略与指标归属不一致。')
    require(not current['inactive'] and x['status']=='completed' and x['pin']==rule['pin']
            and x['snapshot']==rule['snapshot'] and x['trace_id']==r['trace_id'] and x['value']==r['value']
            and x['unit']==r['unit'] and r['operator']=='>' and co.formal.number(x['value'])>co.formal.number(r['threshold'])
            and any(z['id']==x['metric_id'] and z['v']==x['version'] and z['state']=='通过' for z in current['metrics']),
            '正式依据已失效或未超过限额。')
    co.metric_guards(h.knowledge,[x],review=True)
    proof=snapshot_proof(db,x,h)
    if rule.get('reviewDigest') or proof.get('inventory_review'):
        require(rule.get('reviewDigest')==co.formal.digest(proof),'正式证据已变化，请重新推演。')
    return dict(method='threshold',strategyTrace=rule['trace_id'],threshold=r['threshold'],proof=proof,
                choices=[dict(rank=1,actions=[rule['yes']])],writeAuthorized=False)

def proposal(h,db,b,ctx=None):
    if b.get('mode')=='snapshotList':
        return rule_list(h,db,b,ctx)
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
    if t['body'].get('businessRequestId') or b.get('businessRequestId'):
        require(t['body'].get('businessRequestId')==b.get('businessRequestId'),'决策与采纳目标不一致。')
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
                and x['id'] in receipt.get('request_ids',[]) and receipt.get('sources')
                and all(s.get('version') or s.get('source_time') for s in receipt['sources'])
                and any(c.get('metric')==x['name'] and c.get('windows') for c in receipt.get('calculations',[])),
                '正式来源、版本、范围或时间依据不完整。')
        check_dependencies(receipt,x)
        refs.append(x)
    require(all(x['scope']==refs[0]['scope'] for x in refs),'统计范围不一致。')
    co.metric_guards(h.knowledge,refs,review=True)
    return dict(decisionTrace=t['trace']['traceId'],model=model,metricResults=[x['id'] for x in refs],
                scope=refs[0]['scope'],choices=result['ranked'],writeAuthorized=False)

def check_operation(db,operation,adoption):
    prior=db.execute('''SELECT a.adoption_id FROM strategy_adoptions a,json_each(a.audit) e
        WHERE json_extract(e.value,'$.operationId')=? AND a.adoption_id<>? LIMIT 1''',(operation,adoption)).fetchone()
    require(not prior,'操作号已用于其他采纳记录。','ADOPTION_CONFLICT',409)

def check_adoption(h,db,b,record):
    import coordination as co
    rule=next((s for s in co.resources(db,'strategy') if s['id']==record['strategy_id'] and s['version']==record['strategy_version']),{})
    require(rule or not json.loads(record['body']).get('mode')=='snapshotList','原清单策略不存在。')
    if rule.get('snapshot'):
        co.check_work(h,db,rule,b,current=b['action'] not in ('get','revoke'))
        require(b['action'] in ('get','prepare','commit','revoke'),'快照仅支持人工核查清单。')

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
        check_adoption(h,db,b,row)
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
        if b.get('mode')=='snapshotList':
            require(b.get('listOnly') is True and not b.get('decisionTaskId'),'快照规则仅生成清单。')
        require(isinstance(b.get('strategyId'),str) and isinstance(b.get('strategyVersion'),int),'缺少策略版本。')
        existing=db.execute('SELECT * FROM strategy_adoptions WHERE operation_id=?',(operation,)).fetchone()
        if existing:
            check_adoption(h,db,b,existing)
            saved=_row(existing)
            require(saved['audit'][0].get('signature')==signature,'同一操作号的请求已改变或历史请求无法核实。','ADOPTION_CONFLICT',409)
            return saved
        import coordination as co
        rule=next((s for s in co.resources(db,'strategy') if s['id']==b['strategyId'] and s['version']==b['strategyVersion']),{})
        require(not b.get('work') or rule.get('snapshot'),'库存核查目标只能用于快照清单。')
        if rule.get('snapshot'):
            require(b.get('mode')=='snapshotList','快照仅支持人工核查清单。')
            co.check_work(h,db,rule,b)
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
        if b.get('mode')=='snapshotList' and status=='prepared':
            co.check_work(h,db,rule,b)
            require(not db.execute("SELECT 1 FROM strategy_adoptions WHERE strategy_id=? AND strategy_version=? AND status IN ('prepared','list_generated') AND json_extract(body,'$.mode')='snapshotList'",
                                   (b['strategyId'],b['strategyVersion'])).fetchone(),'已有待确认或已生成的清单，请刷新查看。','ADOPTION_CONFLICT',409)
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
    check_adoption(h,db,b,row)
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
        if verified.get('method')=='threshold':
            actor=b.get('actor')
            action_text=b.get('measure',choice['actions'][0])
            require(isinstance(actor,str) and 0<len(actor.strip())<=80 and isinstance(action_text,str)
                    and 0<len(action_text.strip())<=300,'请填写选择人及处置措施。')
            proof=verified['proof']
            items=[dict(identity=row['identity'],origin=row['origin'],measure=action_text.strip(),
                        quantity=None,unit=None,basis=proof['request']) for row in proof['rows']]
            r['status']='list_generated'
            r['result']=dict(items=items,actor=actor.strip(),identityVerified=False,at=now,writeStatus='not_dispatched',executed=False)
        else:
            r['status']='approved_pending_task'
            r['result']=dict(actions=choice['actions'],writeStatus='not_dispatched',cannotClaimSourceWrite=True)
        r['audit'].append(dict(action='commit',operationId=operation,at=now,rank=b['rank'],trace=b.get('trace_id')))
    elif action=='revoke':
        require(r['status'] in ('prepared','approved_pending_task'),'当前状态不可撤销。','ADOPTION_CONFLICT',409)
        actor=b.get('actor')
        if r['body'].get('mode')=='snapshotList':
            require(isinstance(actor,str) and 0<len(actor.strip())<=80,'请填写否决人。')
        r['status']='revoked';r['audit'].append(dict(action='revoke',operationId=operation,at=now,actor=actor,identityVerified=False,trace=b.get('trace_id')));r['result']={'writeStatus':'local_revoked','externalCancellationConfirmed':False}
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

