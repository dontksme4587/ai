"""Contract tests only. No source tables or business fixtures are written."""
from live_workspace import isolated,uid,require
from copy import deepcopy
import json,time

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
    r=execute(api,t)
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
    a['timeoutMs']=1
    r=execute(api,a)
    assert r['status']=='timed_out',r['status']
    r=api(route,dict(action='retry',taskId=a['taskId'],attempt=1,timeoutMs=30000))
    assert r['status']=='completed' and r['attempt']==2
    a=changed(t)
    r=execute(api,a,asynchronous=True)
    r=api(route,dict(action='cancel',taskId=a['taskId'],attempt=1))
    assert r['status']=='cancelled'
    time.sleep(.2)
    assert api(route,dict(action='get',taskId=a['taskId']))['status']=='cancelled'
    assert any(x['task_id']==a['taskId'] for x in api(route)['items'])
    print('PASS version, timeout, retry, async cancellation')
    return t

if __name__=='__main__':
    with isolated() as (h,api):
        run(api)
