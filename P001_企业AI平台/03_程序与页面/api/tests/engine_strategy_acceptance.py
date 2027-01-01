from live_workspace import isolated,uid,require

def post(api,**kw):
    body=dict(action='submit',task=dict(taskId=uid(),requestId=uid(),engine='strategy',purpose='compose',contextVersion='v1',objectRefs=[{'id':'o','version':1}],params=kw,evidenceRefs=['decision-trace']))
    return api('coordination/tasks',body)

def run(api):
    decision={'version':1,'contextVersion':'v1','recommended':True,'degraded':False,'feasible':True,'ranked':[{'actions':[{'id':'a','quantity':1}]}],'intervals':[],'evidenceRefs':['metric-trace']}
    out=post(api,mode='formal',decisionResult=decision,measures=[
        {'id':'lock','cost':2,'resources':{'capacity':2}},
        {'id':'notify','cost':1,'dependsOn':['lock'],'resources':{'capacity':1}},
        {'id':'rush','cost':3,'mutuallyExclusiveWith':['lock']}],measureConstraints={'budget':4,'resources':{'capacity':4}})
    result=out['result'];require(result['measureCombinations'][0]['measureIds']==['lock'],'组合或依赖判断错误')
    require('互斥措施冲突' in result['measureLimitations'],'没有记录互斥限制')
    blocked=api('coordination/tasks',dict(action='adoption.prepare',strategyId='s-1',strategyVersion=1,decisionResult=decision,decisionVersion=1,contextVersion='v1',mode='formal',sourceRef='strategy-trace',mappings=[{'sourceField':'x','targetField':'y'}],outputSchema='strategy.v1',permissionEvidence='permission-proof',writeCapability={'id':'missing-write','version':1,'instance_id':'missing'}))
    require(blocked['status']=='failed','未阻止未准入写入')
    require(blocked['checks']['status']=='failed','缺少失败门禁记录')
    assert result['cannotWriteBack'] and not result['canWriteBack'] and not result['recommended']
    for ranked in ([],[{'actions':[]}]):
        empty=post(api,mode='formal',decisionResult=dict(decision,ranked=ranked))
        assert empty['degraded'] and empty['result']['canWriteBack'] is False
    body=dict(action='adoption.prepare',operationId=uid(),strategyId='s',strategyVersion=1,
              listOnly=True,decisionTaskId=uid(),decisionVersion=1,contextVersion='v1')
    failed=api('coordination/tasks',body)
    assert failed['status']=='failed' and not failed['checks']['writeAuthorized']
    assert api('coordination/tasks',body)['adoption_id']==failed['adoption_id']
    alias=dict(body)
    alias['operation_id']=alias.pop('operationId')
    assert api('coordination/tasks',alias)['adoption_id']==failed['adoption_id']
    api('coordination/tasks',dict(alias,strategyVersion=2),expect='ADOPTION_CONFLICT')
    api('coordination/tasks',dict(action='adoption.feedback',adoptionId=failed['adoption_id'],
        receiptStatus='completed'),expect='ADOPTION_CONFLICT')
    print('PASS measures, reference-only, empty action, missing evidence, idempotency and rejection')

if __name__=='__main__':
    with isolated() as (h,api):run(api)
