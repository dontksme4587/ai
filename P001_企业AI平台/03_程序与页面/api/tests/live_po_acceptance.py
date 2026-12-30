"""Explicit live S4H PO acceptance. No edits to operator assets, no scheduled jobs."""
from live_workspace import isolated, require, coordination, uid
import json,os,sqlite3,hashlib
from copy import deepcopy
from collections import Counter
from real_business_e2e_acceptance import find_published_sap_business_object
import sap_source,sap_credentials, formal

def select_scope(h):
    st=h.engine.store
    found=find_published_sap_business_object(st)
    require(found,'没有已发布的 SAP 业务对象')
    bo,bv,b=found
    require(len(b['objects'])==1,'需要单一采购订单数据对象')
    ref=b['objects'][0]
    d=next(v['definition'] for v in st.list_object_versions(ref['object_id']) if v['version_no']==ref['version_no'] and v['state']=='published')
    join,=d['joins']
    header=st.get_table(d['main_table_id'])
    line=st.get_table(join['table_id'])
    require((header['table_name'],line['table_name'])==('EKKO','EKPO') and not join['fixed'],'预期未限制的采购凭证明细')
    sid=header['source_id']
    cfg=json.loads(st.get_source(sid)['description'])['connection']
    require(cfg['sid']=='S4H' and cfg['client']=='400','非本次联调系统')
    plan=dict(protocol=1,operation='staged',evidence=1,tables=[dict(tab='EKKO',cols=['EBELN'],kind='ROOT'),
        dict(tab='EKPO',cols=['EBELN','EBELP','MATNR'],kind='INNER')],links=[dict(li=1,lf='EBELN',ri=2,rf='EBELN')],filters=[])
    auth=dict(sap_credentials.load(sid,cfg),connection=cfg)
    sample=sap_source.invoke('query',auth,plan)
    counts=Counter(row[4] for row in sample['records'] if row[4].strip())
    require(counts,'没有可用于限定范围的物料')
    material=min(counts,key=counts.get)
    plan.update(operation='full_staged',filters=[dict(idx=2,field='MATNR',val=material,batch=0)])
    control=sap_source.invoke('query',auth,plan)
    docs={(row[0],row[3]) for row in control['records']}
    require(control['complete']==1 and control['selected']==len(docs)>0 and control['root_count']==len({x[0] for x in docs})
        and all(row[4]==material for row in control['records']) and control['sql'].count('SELECT')==2,'参照查询不完整')
    print('SAP full_staged',control['source_utc'],'roots',control['root_count'],'items',len(docs),flush=True)
    join['fixed']=[dict(pos=next(f['pos'] for f in line['mapping'] if f['raw']=='MATNR'),value=material)]
    d['name']=b['name']='采购凭证明细限定物料'+uid()[:6]
    return bo,d,b,len(docs)

def run(h,api):
    bo,d,b,expected=select_scope(h)
    def publish(route,definition):
        created=api(route,{'definition':definition})['object']
        return api(route+'/'+created['id']+'/publish',{})['object']
    old=b['objects'][0]['object_id']
    api('v2/objects/'+old,dict(definition=d),'PUT')
    data=api('v2/objects/'+old+'/publish',{})['object']
    for attr in b['attrs']:
        for m in attr['mappings']:
            m['object_version_no']=data['published_version_no']
    b['objects'][0].update(name=data['name'],version_no=data['published_version_no'])
    business=publish('v3/objects',b)
    doc=api('models')
    state=doc['state']
    model=deepcopy(next(m for m in state['models'] if m[2]==1 and len(m[9]['nodes'])==1 and m[9]['nodes'][0]['name'].endswith(bo['id'])))
    model[0]=b['name']
    model[8]=1
    model[15].update(family=uid(),id=uid(),variant=uid(),bindings=[],logs=[],runs=[])
    graph=model[9]
    graph['nodes'][0]['name']=business['name']+' · v1 · '+business['id']
    model[5]=graph['nodes'][0]['name']
    state['models'].append(model)
    def save(row):
        proof=None
        if row in state['models']:
            checks=api('sampling',dict(kind='model',definition=graph,check_only=True))
            require(checks['passed'],'模型校验失败')
            proof=checks['proof']
        for status in (0,1):
            row[2]=status
            doc['rev']=api('models',dict(rev=doc['rev'],state=state,sample_proof=proof),'PUT')['rev']
    save(model)
    def pin():
        return coordination.lock(next(m for m in api('coordination')['models'] if m['model_id']==model[15]['id']))
    def post(route,**kw):
        return api(route,dict(operation_id=uid(),trace_id=uid(),confirmed=True,**kw))
    source='src_'+data['id'].replace('-','_')+'_v'+str(data['published_version_no'])
    field=next(a['name'] for a in d['attributes'] if a['code']=='EBELP')
    cfg=dict(nodes=[dict(k='obj',id=source,args=[]),dict(k='count',args=[[0,field]],countMode='记录数')],root=1,dim='')
    def verify(**kw):
        result=post('flows/verify',pin=pin(),cfg=cfg,unit='条',**kw)
        require(result['verification']['value']==str(expected) and result['run_status']=='completed','试算结果不一致')
        return result['trace_id']
    mid=uid()
    metric=['采购凭证行数'+mid[:6],model[1],0,0,'指定物料的采购凭证行数','COUNT('+field+')','','记录数',1,
        {'nodes':[],'edges':[]},None,'条','采购凭证行','当前','记录数',
        dict(id=mid,family=uid(),variant=mid,cfg=cfg,title='记录数',checked=True,verifyModel=model[15]['id'],
             verifyTrace=verify(),proof=json.dumps([cfg,None,'全部']),logs=[],runs=[])]
    state['metrics'].append(metric)
    save(metric)
    binding=verify(graph=graph)
    model=deepcopy(model)
    model[8]+=1
    model[15].update(id=uid(),bindings=[dict(id=mid,name=metric[0],title=metric[15]['title'],v=1,state='通过',verifyTrace=binding)])
    model[6]=metric[0]
    state['models'].append(model)
    save(model)
    # Enforce a reviewed metric property only in this temporary acceptance workspace.
    concept='采购凭证行'
    prop='行数'
    definition=dict(concepts=[dict(name=concept,granularity=concept)],
        properties=[dict(concept=concept,name=prop,type='整数',unit=metric[11],multiple=False,required=True)],
        constraints=[dict(name='对照计数范围',concept=concept,property=prop,kind='范围',min='0',max=str(expected))],
        references=[dict(asset_type='metric',asset_id=metric[15]['family'],version=str(metric[8]),
                         relation='constrainedBy',concept=concept,guard_property=prop)],
        evidence='验收副本 · 对照本次源端独立计数',change_note='核对实际行数上限')
    km=api('knowledge/models',dict(name=metric[0],definition=definition))
    route='knowledge/models/'+km['id']
    km=api(route+'/publish',dict(revision=km['updated_at']))
    print('guard published',km['id'],km['version_no'])
    flow=post('flows/versions',action='derive',name='采购凭证行数核对',preset='FETCH.01',pin=pin(),metric_ids=[mid])
    for action in ('validate','publish','enable'):
        post('flows/versions',action=action,id=flow['id'],version=flow['version'])
    task=post('automation/tasks',action='create',flow_id=flow['id'],version=flow['version'],name='手动核对采购凭证行数')
    result=post('automation/runs',task_id=task['id'],version=task['version'])
    require(result['run_status']=='completed' and result['mode']=='formal','正式计算未完成')
    record,=[m for m in api('strategy/metrics')['items'] if m['trace_id']==result['trace_id']]
    require(record['value']==str(expected) and record['count']==expected,'正式指标与独立源端查询不一致')
    require(record.get('knowledge_guards') and record['knowledge_guards'][0]['id']==km['id'],'正式指标未锁定知识模型')
    from knowledge_support import metric_guards
    from engine import ApiError
    old={k:v for k,v in record.items() if k not in ('knowledge_guards','metric_family')}
    try:metric_guards(h.knowledge,[old],review=True)
    except ApiError as e:
        require(e.code=='KNOWLEDGE_STALE','未识别历史格式')
        print('PASS legacy result requires recomputation')
    else:raise AssertionError('历史格式绕过约束')
    strategy=post('strategy/runs',metric_results=[dict(request_id=record['id'],caliber_version=record['version'],operator='>',threshold='0')],
        combine='all',yes='有采购明细，核对明细',no='未发现采购明细',name='采购明细存在性核对')
    snapshot=api('coordination')
    strategy=next(x for x in snapshot['strategies'] if x['id']==strategy['id'] and x['version']==strategy['version'])
    require(strategy['hit'] and strategy['status']=='draft' and strategy['rules'][0]['trace_id']==result['trace_id'],'策略推演失败')
    # The metric came from the real SAP read above. The decision parameters are
    # explicit test inputs, never generated by the model service.
    decision_model=api('coordination/tasks',dict(action='define',name='采购数量决策验收',weights={'benefit':1,'cost':1,'risk':1}))['model']
    engine_task=dict(taskId=uid(),requestId=uid(),engine='analysis',purpose='real-sap-five-engine',contextVersion='real-sap-v1',
        objectRefs=[{'id':record['metric_id'],'version':record['caliber_version']}],evidenceRefs=[result['trace_id']],
        params={'model':decision_model,'lines':[{'objectId':'PO','period':'source-read','commitment':int(record['value']),'options':[
            {'id':'keep','quantity':int(record['value']),'shift':0,'cost':1,'benefit':int(record['value']),'risk':0,'resources':{'capacity':int(record['value'])}},
            {'id':'review','quantity':int(record['value']),'shift':1,'cost':2,'benefit':int(record['value'])+1,'risk':1,'resources':{'capacity':int(record['value'])}}
        ]}]},constraints={'budget':2,'limits':{'capacity':int(record['value'])}})
    solved=api('coordination/tasks',dict(action='submit',task=engine_task))
    require(solved['status']=='completed' and solved['result']['recommended'] and solved['trace']['evidenceRefs']==[result['trace_id']],'统一分析任务未复用真实指标证据')
    composed=api('coordination/tasks',dict(action='submit',task=dict(taskId=uid(),requestId=uid(),engine='strategy',purpose='real-sap-five-engine',contextVersion='real-sap-v1',
        objectRefs=[{'id':strategy['id'],'version':strategy['version']}],evidenceRefs=[result['trace_id']],params={'mode':'temporary','decisionResult':dict(solved['result'],version=decision_model['version'],contextVersion='real-sap-v1')})))
    require(composed['result']['recommended'] and composed['result']['cannotWriteBack'],'临时策略未禁止回填')
    print('PASS unified analysis/strategy tasks reused real SAP metric trace; temporary result remains read-only')
    run=next(x for x in snapshot['runs'] if x['trace_id']==result['trace_id'])
    graph_task=api('coordination/tasks',dict(action='submit',task=dict(taskId=uid(),requestId=uid(),engine='graph',purpose='real-sap-five-engine',contextVersion='real-sap-v1',
        objectRefs=[{'id':run['pin']['model_id'],'version':run['pin']['version']}],evidenceRefs=[result['trace_id']],params={'modelPin':run['pin'],'fromNode':0,'toNode':len(run['pin']['bindings'])-1,'maxHops':12})))
    # The live fixture intentionally contains one published business object, so
    # a valid zero-edge path is expected. Multi-hop edges are covered by the
    # deterministic graph-engine acceptance test with a multi-node fixture.
    require(graph_task['status']=='completed' and graph_task['result']['nodes'] and graph_task['result']['paths'],'统一图谱任务未返回真实模型路径')
    print('PASS graph engine path reused real published model and SAP trace (single-node live path)')
    print('metric',record['value'],'strategy',strategy['decision'],'source',run['sources'])
    require(run['pin']==record['pin']==strategy['pin'] and record['id'] in run['request_ids'],'模型或批次关联断裂')
    plan,=run['plans']
    require(plan['mappings'] and plan['physical']['links'] and plan['physical']['filters'] and
            not any('val' in f for f in plan['physical']['filters']) and plan['plan_id']==run['sources'][0]['plan_id'],'计划缺少映射或包含原始筛选值')
    print('plan',plan['plan_id'],plan['plan_version'],plan['strategy'],'mapping',plan['mappings'],
          'model',record['pin']['model_id'],record['pin']['version'],'request',record['id'],'strategy',strategy['id'])
    require(run['plans'][0].get('plan_version') and run['sources'][0].get('sql_digest') and run['sources'][0].get('complete')==1,'缺少持久化的计划版本、SQL 摘要或完整性回执')
    def check_revision(trace):
        proof,=api('coordination/plans',dict(trace_id=trace))['items']
        require(proof['status']=='completed' and proof['plan_id']==plan['plan_id'] and
                proof['definition']['mappings']==plan['mappings'] and proof['model_version']==record['pin']['version']
                and proof['source']['sql_digest'] and proof['revision']>=1,'独立计划与回执不一致')
        print('verified revision',proof['family'],proof['revision'],proof['digest'],trace)
        return proof['family'],proof['revision']
    first=check_revision(result['trace_id'])
    with coordination.ledger(h) as db:
        db.execute('SAVEPOINT verification')
        try:
            revised=dict(pin=deepcopy(run['pin']))
            revised['pin']['version']+=1
            coordination.record_plan(db,revised,result['trace_id'],plan)
            ref=revised['plan_refs'][0]
            require(ref['family']==first[0] and ref['revision']==first[1]+1,'模型版次变更未产生修订')
            db.execute("UPDATE plan_revisions SET definition='{}' WHERE family=? AND revision=?",first)
            try:coordination.record_plan(db,dict(pin=run['pin']),result['trace_id'],plan)
            except ApiError as exc:require(exc.code=='PLAN_CONFLICT','计划内容异常未识别')
            else:raise AssertionError('未拦截摘要碰撞或内容漂移')
        finally:
            db.execute('ROLLBACK TO verification')
            db.execute('RELEASE verification')
    require(check_revision(result['trace_id'])==first,'计划验证回滚失败')
    print('PASS revision increment, definition mismatch, savepoint rollback (isolated contract test)')
    repeated=post('automation/runs',task_id=task['id'],version=task['version'])
    require(repeated['trace_id']!=result['trace_id'] and check_revision(repeated['trace_id'])==first,'同一计划未复用版本')
    for action,status in [('agree','consensus'),('reject','draft'),('agree','consensus'),('audit','audited'),
                          ('finalize','finalized'),('publish','published'),('enable','active'),('disable','published')]:
        outcome=post('strategy/runs',id=strategy['id'],version=strategy['version'],action=action,
                     note='隔离副本技术验收，非用户签收')
        require(outcome['status']==status,'策略状态推进不符')
        print('isolated lifecycle',action,status)
    item=next(x for x in api('strategy/versions')['items'] if x['id']==strategy['id'])
    require(len(item['history'])==8 and item['rules'][0]['knowledge_guards']==record['knowledge_guards'],'决策依据未完整保留')
    definition['constraints'][0]['max']=str(expected-1)
    definition['change_note']='真实计数越界阻断测试，仅隔离副本'
    newer=api(route,dict(name=metric[0],revision=km['updated_at'],definition=definition),'PUT')
    newer=api(route+'/publish',dict(revision=newer['updated_at']))
    api('strategy/runs',dict(action='enable',operation_id=uid(),trace_id=uid(),confirmed=True,
        id=strategy['id'],version=strategy['version']),expect='KNOWLEDGE_STALE')
    blocked=uid()
    api('automation/runs',dict(operation_id=uid(),trace_id=blocked,confirmed=True,
        task_id=task['id'],version=task['version']),expect='KNOWLEDGE_LIMIT')
    after=api('coordination')
    require(not any(r['trace_id']==blocked for r in after['metrics']) and
        next(x for x in after['runs'] if x['trace_id']==blocked)['status']=='failed','失败结果进入指标库或缺少失败记录')
    print('PASS: real count, pinned knowledge, new constraint blocks stale strategy and invalid metric. No user signoff.')

if __name__=='__main__':
    with isolated() as (handler,api):
        run(handler,api)
