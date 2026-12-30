from live_workspace import isolated,uid,require
import engine_strategy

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
    # Contract-only lifecycle check. The write capability is stubbed here so
    # this test never touches an external system. Real capability admission is
    # covered by the failed-gate assertion above and by the live SAP test.
    original=engine_strategy._write_capability
    engine_strategy._write_capability=lambda h,ref: {'id':ref['id'],'version':ref['version'],'instance_id':ref['instance_id']}
    try:
        prepared=api('coordination/tasks',dict(action='adoption.prepare',strategyId='s-life',strategyVersion=1,
            decisionResult=decision,decisionVersion=1,contextVersion='v1',mode='formal',sourceRef='trace-life',
            mappings=[{'sourceField':'x','targetField':'y'}],outputSchema='strategy.v1',permissionEvidence='permission-proof',
            writeCapability={'id':'test-write','version':1,'instance_id':'test-instance'}))
        require(prepared['status']=='prepared','正式策略未生成待提交采纳记录')
        committed=api('coordination/tasks',dict(action='adoption.commit',adoptionId=prepared['adoption_id']))
        require(committed['status']=='approved_pending_task' and committed['result']['cannotClaimSourceWrite'],'提交动作错误地声明已写源系统')
        feedback=api('coordination/tasks',dict(action='adoption.feedback',adoptionId=prepared['adoption_id'],receiptStatus='completed',receiptRef='receipt-1',feedback={'accepted':True}))
        require(feedback['status']=='completed' and feedback['result']['receiptRef']=='receipt-1','履约回执未落审计')
        optimized=api('coordination/tasks',dict(action='adoption.optimize',adoptionId=prepared['adoption_id'],feedback={'accepted':True}))
        require(optimized['status']=='reviewed' and optimized['autoPublish'] is False,'复盘建议错误地自动发布')
    finally:
        engine_strategy._write_capability=original
    print('PASS strategy measures, mutual exclusion, dependency, write admission stop, lifecycle audit and no auto-publish')

if __name__=='__main__':
    with isolated() as (h,api):run(api)
