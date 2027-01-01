from live_workspace import isolated,uid,require

def post(api,engine,params=None,expect=None):
    return api('coordination/tasks',dict(action='submit',task=dict(taskId=uid(),requestId=uid(),engine=engine,purpose='contract',contextVersion='v1',objectRefs=[{'id':'asset-1','version':1}],params=params or {},constraints={},evidenceRefs=['trace-evidence'])),expect=expect)

def run(api):
    data=post(api,'data')
    for record,method in [(data,'DELEGATE_DATA_ENGINE'),(post(api,'metric'),'DELEGATE_METRIC_ENGINE')]:
        assert record['status']=='degraded' and record['degraded']
        assert record['result']['method']==method and not record['result']['recommended']
        assert record['reasons'] and 'value' not in record['result']
    trace,operation=uid(),uid()
    linked=api('coordination/tasks',dict(action='submit',trace_id=trace,operation_id=operation,
        task=dict(taskId=uid(),requestId=uid(),purpose='check',engine='metric',contextVersion='v1',params={})))
    assert linked['trace']['traceId']==trace and linked['trace']['operationId']==operation
    strategy=post(api,'strategy',{'decisionResult':{'recommended':False,'degraded':True,'reasons':['需要分析结果']}})
    require(strategy['result']['adoption']=='reference_only' and strategy['degraded'],'strategy did not degrade')
    require(strategy['result']['evidenceRefs']==['trace-evidence'],'evidence chain lost')
    print('PASS data/strategy engine projections, evidence chain and safe degradation')

if __name__=='__main__':
    with isolated() as (h,api):run(api)
