from live_workspace import isolated,uid,require

def post(api,engine,params=None,expect=None):
    return api('coordination/tasks',dict(action='submit',task=dict(taskId=uid(),requestId=uid(),engine=engine,purpose='contract',contextVersion='v1',objectRefs=[{'id':'asset-1','version':1}],params=params or {},constraints={},evidenceRefs=['trace-evidence'])),expect=expect)

def run(api):
    data=post(api,'data')
    require(data['status']=='completed' and data['degraded'],'data engine must delegate without faking a result')
    strategy=post(api,'strategy',{'decisionResult':{'recommended':False,'degraded':True,'reasons':['需要分析结果']}})
    require(strategy['result']['adoption']=='reference_only' and strategy['degraded'],'strategy did not degrade')
    require(strategy['result']['evidenceRefs']==['trace-evidence'],'evidence chain lost')
    print('PASS data/strategy engine projections, evidence chain and safe degradation')

if __name__=='__main__':
    with isolated() as (h,api):run(api)
