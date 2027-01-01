"""Contract tests only. No source tables or business fixtures are written."""
from live_workspace import isolated,uid,require
from copy import deepcopy
from concurrent.futures import ThreadPoolExecutor

route='coordination/tasks'

def model(api):
    return api(route,dict(action='define',name='受约束的净收益',weights=dict(benefit=1,cost=1,risk=2),confirmed=True))['model']

def example(ref):
    def line(key,values):
        return dict(objectId=key,period='P1',base=7,commitment=10,options=[
            dict(id=str(i),quantity=q,shift=s,cost=c,benefit=b,risk=r,resources={'capacity':q})
            for i,(q,s,c,b,r) in enumerate(values)])
    return dict(taskId=uid(),requestId=uid(),engine='analysis',purpose='compare',contextVersion='v1',
        objectRefs=[dict(id=k,version=1) for k in ['a','b']],params=dict(model=ref,lines=[
            line('a',[(2,0,2,7,2),(5,1,5,15,1)]),line('b',[(1,0,1,3,1),(4,2,4,11,1)])],
            scenarios=[dict(name='收紧',budget=3),dict(name='不足',limits={'capacity':2}),
                       dict(name='延迟',delay=1),dict(name='需求变化',minimum={'a':5})]),
        constraints=dict(budget=6,limits={'capacity':8},maxShift=2,soft=[dict(field='risk',max=2,penalty=1)]),
        outputSchema='engine.v1',evidenceRefs=['contract-fixture'])

def execute(api,t,**extra):
    expect=extra.pop('expect',None)
    return api(route,dict(action='submit',task=t,**extra),expect=expect)

def changed(t):
    v=deepcopy(t)
    v.update(taskId=uid(),requestId=uid())
    return v

def run(api):
    ref=model(api)
    t=example(ref)
    t.update(traceId=uid(),operationId=uid(),businessRequestId=uid())
    with ThreadPoolExecutor(2) as pool:
        results=list(pool.map(lambda _:execute(api,t),range(2)))
    r=next(x for x in results if x['status']=='completed')
    assert all(x['trace']['traceId']==t['traceId'] and x['attempt']==1 for x in results)
    assert r['trace']['operationId']==t['operationId']
    assert r['trace']['modelSource']['weights']==ref['weights']
    calls=[c for c in api('capability-center')['calls'] if c.get('root_trace')==t['traceId']]
    assert len(calls)==5 and all(c['task_id']==t['taskId'] for c in calls)
    require(r['status']=='completed',str(r.get('failure')))
    out=r['result']
    assert out['method']=='MILP' and len(out['ranked'])==3
    assert out['ranked'][0]['score']==8 and out['ranked'][0]['cost']==6
    assert out['intervals'][0]['max']==5 and out['intervals'][0]['min']==2
    assert out['scenarios'][0]['intervals'][0]['max']==2
    assert out['scenarios'][1]['infeasible'] and out['scenarios'][1]['reasons']
    assert out['scenarios'][2]['intervals'][1]['max']==1
    assert out['scenarios'][3]['intervals'][0]['min']==5
    assert execute(api,t)['trace']==r['trace']
    api(route,dict(action='submit',task=dict(t,contextVersion='v2')),expect='TASK_CONFLICT')
    print('PASS MILP, soft costs, alternatives, ranges, 4 scenarios, idempotency, conflict')
    for field in ('cost','commitment','budget'):
        a=changed(t)
        if field=='cost':del a['params']['lines'][0]['options'][0][field]
        elif field=='commitment':del a['params']['lines'][0][field]
        else:del a['constraints'][field]
        d=execute(api,a)
        assert d['degraded'] and not d['result']['recommended'] and d['result']['local']
        print('PASS missing',field,d['reasons'])
    a=changed(t)
    a['params']['model']['version']+=1
    assert execute(api,a,expect='VERSION_CONFLICT')['code']=='VERSION_CONFLICT'
    a=changed(t)
    execute(api,a,asynchronous=True,expect='ASYNC_UNAVAILABLE')
    api(route,dict(action='retry',taskId=t['taskId'],attempt=1),expect='UNSAFE_RETRY')
    a['params']['model']['weights']['risk']=0
    execute(api,a,expect='MODEL_CONFIG_CONFLICT')
    v2=api(route,dict(action='define',name=ref['name'],model_id=ref['model_id'],weights={'risk':0}))['model']
    assert v2['version']==2
    a=changed(t)
    a['params']['model']={'model_id':v2['model_id'],'version':2}
    r2=execute(api,a)
    assert r2['trace']['modelSource']['weights']=={'risk':0}
    assert r2['result']['ranked'][0]['score']!=out['ranked'][0]['score']
    assert api(route,dict(action='get',taskId=t['taskId']))['trace']==r['trace']
    a=changed(t)
    a['timeoutMs']=1
    r=execute(api,a)
    assert r['status']=='timed_out' and r['trace']['elapsedMs']>=1 and not r['result']['recommended']
    second=api(route,dict(action='retry',taskId=a['taskId'],attempt=1,timeoutMs=30000))
    assert second['status']=='completed' and second['attempt']==2
    assert second['trace']['history'][0]['result']==r['result']
    assert second['trace']['traceId']==r['trace']['traceId']
    api(route,dict(action='retry',taskId=a['taskId'],attempt=1),expect='UNSAFE_RETRY')
    print('PASS concurrent submission, version, trace, elapsed deadline, retry history, async refusal')
    return t

if __name__=='__main__':
    with isolated() as (h,api):
        run(api)
