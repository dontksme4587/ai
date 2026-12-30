"""Live read-only staging, keyset, recovery and boundary checks with actual PO keys."""
import time
from live_po_acceptance import select_scope
from live_workspace import isolated,require
import brain_config,sap_sampling,sap_source,sampling
from engine import ApiError

def reject(fn,code):
    try:fn()
    except ApiError as e:
        print(e.status,e.code,e.message)
        require(e.code==code,'错误码与预期不同')
    else:raise AssertionError('没有拦截 '+code)

def run(h,api):
    _,d,_,expected=select_scope(h)
    reject(lambda:sap_source.check_table('USR02'),'SAP_TABLE_DENIED')
    s=sampling.Sampler(h.objengine)
    s.trace=s.formal=True
    s.deadline=time.monotonic()+120
    events=[]
    s.progress=lambda step,**kw:events.append((step,kw))
    def plan():
        p=sap_sampling.Plan(s)
        p.add(d)
        return p
    cfg=brain_config.section('query_planner')
    original={k:cfg[k]['value'] for k in ('simple_max_tables','staged_min_tables','max_batch_keys')}
    try:
        cfg['simple_max_tables']['value']=1
        cfg['staged_min_tables']['value']=2
        staged=plan().execute()
        require(len(staged)==expected and s.evidence[-1]['operation']=='full_staged','未按配置执行分阶段')
        keys={(r[1,'EBELN'],) for r in staged}
        require(len(keys)>1,'实际数据未覆盖两个以上采购凭证')
        print('full_staged',len(staged),len(keys),s.evidence[-1]['source_time'])
        cfg['max_batch_keys']['value']=len(keys)-1
        p=plan()
        rows=p.execute_batches([(1,'EBELN')],keys,label='采购凭证行')
        require(sorted(rows,key=repr)==sorted(staged,key=repr),'拆批回查结果与完整分阶段结果不一致')
        require(len(s.evidence)==3 and all(e['complete']==1 for e in s.evidence),'缺少完整分批回执')
        print('batches',[(e['selected'],e['source_time']) for e in s.evidence[1:]])
        require(not any(f['batch'] for f in p.filters),'临时键未清理')
        s.deadline=time.monotonic()-1
        reject(lambda:p.execute_batches([(1,'EBELN')],keys), 'SAP_TIMEOUT')
        require(len(s.evidence)==3,'过期后仍发起查询')
    finally:
        for k,v in original.items():cfg[k]['value']=v
    timeout=brain_config.section('sap')['worker_timeout_seconds']
    saved=timeout['value']
    try:
        timeout['value']=1
        reject(lambda:sap_source.invoke('ping',dict(sap_sampling.sap_credentials.load(p.sid,p.cfg),connection=p.cfg)),'SAP_TIMEOUT')
    finally:timeout['value']=saved
    recovered=sap_source.invoke('ping',dict(sap_sampling.sap_credentials.load(p.sid,p.cfg),connection=p.cfg))
    require(recovered['system']==p.cfg['sid'] and recovered['client']==p.cfg['client'],'恢复连接目标不同')
    print('recovery',recovered['system'],recovered['client'])
    print('PASS: SAP scoped real keysets, timeout and cleanup')

if __name__=='__main__':
    with isolated() as pair:run(*pair)
