"""Version-pinned FETCH orchestration. Never persist samples, raw SQL or credentials."""
import capability_runtime as runtime
import json
import re
import sqlite3
import time
import uuid
from contextlib import contextmanager, closing

import fetch_methods
import formal
import brain_assets
import os
import graph_instances
import semantics
import capability_registry
import capability_center
from knowledge_support import metric_guards
from engine import ApiError

ROUTES={'/api/automation/workspace','/api/automation/trigger','/api/brain/assets','/api/brain/terms','/api/brain/identify','/api/flows/verify','/api/flows','/api/flows/trials','/api/capabilities','/api/capabilities/calls',
        '/api/automation/tasks','/api/automation/runs','/api/strategy/versions',
        '/api/strategy/runs','/api/coordination','/api/coordination/knowledge','/api/flows/versions','/api/strategy/metrics',
        '/api/capability-center','/api/flows/capabilities','/api/coordination/plans','/api/coordination/tasks'}
SESSION=uuid.uuid4().hex

def require(ok,message,code='INVALID_REQUEST',status=422):
    if not ok:
        raise ApiError(status,code,message)

def encode(x):
    return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(',',':'))

@contextmanager
def ledger(handler):
    path=handler.engine.data_dir/'coordination.sqlite'
    with closing(sqlite3.connect(path,timeout=8)) as db:
        db.row_factory=sqlite3.Row
        db.execute('CREATE TABLE IF NOT EXISTS resources(kind TEXT,id TEXT,version INTEGER,status TEXT,config TEXT,PRIMARY KEY(kind,id,version))')
        db.execute('CREATE TABLE IF NOT EXISTS receipts(operation TEXT PRIMARY KEY,trace TEXT,stamp INTEGER,signature TEXT,session TEXT,status TEXT,summary TEXT)')
        db.execute('BEGIN IMMEDIATE')
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise

def record_plan(db,info,trace,snapshot):
    # Keep parameter values in the transient compiler only. A run can use one asset for several batches.
    db.execute("""CREATE TABLE IF NOT EXISTS plan_revisions (
        family TEXT,revision INTEGER,digest TEXT,definition TEXT,
        PRIMARY KEY(family,revision),UNIQUE(family,digest))""")
    pin=info['pin']
    family='plan_'+formal.digest([pin['model_id'],pin['path_id'],snapshot['source_id'],
                                  snapshot['context'],snapshot.get('name')])[:24]
    definition={k:snapshot[k] for k in ('compiler','plan_version','source_id','context','mappings',
          'grain','physical','stages','strategy','reference','cost_model','route') if k in snapshot}
    definition.update(model_id=pin['model_id'],model_version=pin['version'],path_id=pin['path_id'])
    signature=formal.digest(definition)
    db.execute("""INSERT INTO plan_revisions SELECT ?,coalesce(max(revision),0)+1,?,?
                  FROM plan_revisions WHERE family=? ON CONFLICT(family,digest) DO NOTHING""",
               (family,signature,encode(definition),family))
    saved=db.execute('SELECT * FROM plan_revisions WHERE family=? AND digest=?',(family,signature)).fetchone()
    require(saved and saved['definition']==encode(definition),'查询计划版本内容不一致。','PLAN_CONFLICT',409)
    info.setdefault('plan_refs',[]).append(dict(family=family,revision=saved['revision'],digest=signature,
         plan_id=snapshot['plan_id'],batch=snapshot.get('batch'),trace_id=trace))

def plan_history(h,body):
    trace=body.get('trace_id') if isinstance(body,dict) else None
    require(isinstance(trace,str) and trace.strip(),'请提供执行追踪号。')
    with ledger(h) as db:
        row=db.execute('SELECT status,summary,session FROM receipts WHERE trace=?',(trace,)).fetchone()
        require(row,'未找到该次执行。','NOT_FOUND',404)
        info=json.loads(row['summary'])
        require(accessible(h,info),'当前上下文无权读取该计划。','SCOPE_DENIED',403)
        if info.get('snapshot'):scope_snapshot(info,None)
        status='unknown' if row['status']=='running' and row['session']!=SESSION else row['status']
        items=[]
        sources=list(info.get('sources',[]))
        for ref in info.get('plan_refs',[]):
            saved=db.execute('SELECT definition FROM plan_revisions WHERE family=? AND revision=?',
                             (ref['family'],ref['revision'])).fetchone()
            require(saved and formal.digest(json.loads(saved[0]))==ref['digest'],'历史计划缺失或摘要不一致。','PLAN_CONFLICT',409)
            definition=json.loads(saved[0])
            source=next((s for s in sources if s.get('plan_id')==ref['plan_id'] and
                         s.get('source_id')==definition['source_id']),None)
            if source:sources.remove(source)
            items.append(dict(ref,definition=definition,model_version=definition['model_version'],
                              source=source,status=status))
        return dict(items=items,trace_id=trace,status=status,checks=info.get('checks',[]),
                    request_ids=info.get('request_ids',[]),events=info.get('events',[]))

def resources(db,kind):
    return [dict(json.loads(r['config']),id=r['id'],version=r['version'],status=r['status'])
            for r in db.execute('SELECT * FROM resources WHERE kind=? ORDER BY rowid DESC',(kind,))]

def receipts(db):
    return [dict(json.loads(r['summary']),operation_id=r['operation'],trace_id=r['trace'],
            stamp=r['stamp'],status='unknown' if r['status']=='running' and r['session']!=SESSION else r['status'])
            for r in db.execute('SELECT * FROM receipts ORDER BY rowid DESC')]

def templates(h):
    rows=json.loads((h.engine.site_dir.parent/'services/standard-flows.v1.json').read_text(encoding='utf8'))
    return [dict(r,flow_id='STRATEGY.'+str(i),version=1,status='definition') for i,r in enumerate(rows[:-1],1)]+[
        dict(rows[-1],flow_id='FETCH',version=1,status='definition')]

def context(h):
    cat=semantics.directory(h)
    methods=fetch_methods.catalog(h.engine.data_dir)
    sources={s['id']:s for s in h.objengine.store.list_sources()}
    tables={t['id']:t for t in h.objengine.store.list_tables()}
    capabilities=[]
    for m in methods['items']:
        code=m['code']
        instances=[]
        if m.get('adapter'):
            for sid,s in sources.items():
                if (s['kind']=='SAP')!=(code=='D04.RFC'):continue
                count=sum(1 for t in tables.values() if t['source_id']==sid and t['enabled'])
                if count:instances.append(dict(id=sid,name=s['name'],tables=count))
        state='已停用' if not m['enabled'] else '执行器未接入' if not m.get('adapter') else '已登记实例，连接待验证' if instances else '未绑定实例'
        capabilities.append(dict(capability_id=code,version=1,status=state,name=m['name'],
            category='取数方式',kind='fetch_method',registration='builtin',implemented=bool(m.get('adapter')),
            adapter={'D04.RFC':'SAP RFC · Z_AI_DYNAMIC_QUERY','D07.FILE':'锁定文件 · 全量或游标'}.get(code,m.get('adapter')),
            enabled=m['enabled'],instances=instances,usage=m['usage'],external_write=False,contract_version=1))
    for item in capability_registry.records():
        capabilities.append(dict(item,kind='platform',status='本地可用' if item['implemented'] else '已登记，执行器未接入',
            enabled=item['implemented'],instances=[]))
    capability_center.init(h)
    with closing(capability_center.connect(h)) as db:
        governance=dict(capabilities=[capability_center._row_cap(x) for x in db.execute('SELECT * FROM cc_capabilities')],
                        bindings=capability_center.records(db,'binding'))
    by_id={c['id']:c for c in governance['capabilities'] if c['registration']=='builtin'}
    for item in capabilities:
        version=by_id[item['capability_id']]
        if version['state']!='published':
            item.update(enabled=False,status='已停用' if version['state']=='disabled' else '执行器未接入')
        elif item['kind']=='platform':
            item['status']='已登记内部入口，运行条件按调用复验'
    for ext in governance['capabilities']:
        if ext['registration']=='builtin':continue
        capabilities.append(dict(ext,capability_id=ext['id'],kind='extension',enabled=ext['state']=='published',
            instances=[x for x in governance['bindings'] if x['id']==ext['id'] and x['version']==ext['version']],status=ext['state']))
    models=[]
    for x in cat['models']:
        r=x['row']
        if r[2]!=1:continue
        errors=[c['node']+' · '+c['actual'] for c in x['checks'] if c['severity']=='阻断']
        binds=[]
        inactive=[]
        for task in x['tasks']:
            obj=next(o for o in cat['biz'] if o['id']==task['name'].rsplit(' · ',1)[1] and o['v']==int(task['name'].rsplit(' · ',2)[1][1:]))
            if not obj['active']:inactive.append(task['name'])
            refs={(oid,v) for oid,v,*_ in obj['refs']}
            for d in cat['data']:
                if (d['id'],d['v']) in refs and not d['active']:
                    tag=d['name']+' · v'+str(d['v'])
                    if tag not in inactive:inactive.append(tag)
            tids={f['table_id'] for d in cat['data'] if (d['id'],d['v']) in refs for f in d['fields'] if f.get('table_id')}
            ids={tables[t]['source_id'] for t in tids if t in tables}
            if len(ids)!=1 or not tids.issubset(tables):
                errors.append(task['name']+' · 无唯一来源实例');continue
            sid=next(iter(ids))
            code='D04.RFC' if task.get('adapter')=='SAP RFC' else 'D07.FILE'
            cap=next(c for c in capabilities if c['capability_id']==code)
            if not cap['enabled'] or not any(z['id']==sid for z in cap['instances']):
                errors.append(task['name']+' · 方式停用或无对应实例')
            pre=task.get('preview') or {}
            if pre.get('strategy_status')=='requires_registered_adapter' or (task['parent'] is None and pre.get('strategy_status')=='requires_source_upgrade'):
                errors.append(task['name']+' · 源端未启用该执行策略')
            binds.append(dict(attributes=obj['cols'],identity=obj['identity'],node=task['node'],parent=task['parent'],object=task['name'],method_code=code,
                tables=[dict(id=t,version=tables[t].get('current_version'),mapping=tables[t].get('mapping_version')) for t in sorted(tids)],
                source_id=sid,source=sources[sid]['name'],capability_ref=cap['adapter'],contract_version=1,
                plan_id=pre.get('plan_id'),strategy=pre.get('strategy'),risk=pre.get('risk_flags',[])))
        models.append(dict(model_id=r[15]['id'],version=r[8],name=r[0],path_id=x['path_id'],
            catalog_revision=methods['revision'],inactive=inactive,bindings=binds,errors=errors,metrics=[dict(z,snapshot=cat['snapshot_options'].get(z['id'])) for z in r[15].get('bindings') or []]))
    return dict(domains=cat['domains'],full_sap=os.getenv("P001_SAP_FULL_V1_2")=="1",models=models,capabilities=capabilities,revision=methods['revision'],errors=cat['errors'])

def lock(m):
    return {k:m[k] for k in ('model_id','version','path_id','catalog_revision','bindings')}

def resolve(ctx,pin):
    m=next((x for x in ctx['models'] if x['model_id']==pin.get('model_id')),None)
    require(m and lock(m)==pin,'模型、能力、路径或目录已变更，请重新核对版本。','VERSION_CONFLICT',409)
    require(not m['errors'] and m['bindings'],'；'.join(m['errors']) or '没有可执行绑定','NO_INSTANCE',409)
    return m

def title(body):
    s=body.get('name')
    require(isinstance(s,str) and 0<len(s.strip())<=80,'请填写名称，最多 80 字。')
    return s.strip()

def selected(items,key,version):
    row=next((r for r in items if r['id']==key and r['version']==version),None)
    require(row,'目标版本不存在，请刷新。','VERSION_CONFLICT',409)
    return row

def save(db,kind,config,status='draft',key=None,version=1):
    key=key or uuid.uuid4().hex
    db.execute('INSERT INTO resources VALUES(?,?,?,?,?)',(kind,key,version,status,encode(config)))
    return dict(id=key,version=version,status=status)

def metric_ids(model,b,preset):
    ids=b.get('metric_ids',[])
    require(isinstance(ids,list) and len(ids)<=20 and len(set(ids))==len(ids) and
            (not ids or preset!='FETCH.03') and all(any(x['id']==mid and x['state']=='通过' for x in model['metrics']) for mid in ids),
            '仅正式流程可选择已通过绑定的指标，最多 20 项且不可重复。')
    return ids

def manage(db,ctx,kind,b):
    action=b.get('action')
    rows=resources(db,kind)
    if kind=='flow' and action in ('derive','revise'):
        name=title(b)
        m=resolve(ctx,b['pin'])
        preset=b.get('preset')
        require(preset in ['FETCH.0'+str(i) for i in range(1,6)],'请选择标准预设。')
        config=dict(name=name,preset=preset,pin=lock(m),model=m['name'],template_version=1,
                    fallback=preset=='FETCH.05' and b.get('fallback') is True,metric_ids=metric_ids(m,b,preset))
        if action=='derive':return save(db,kind,config)
        r=selected(rows,b['id'],b['version'])
        require(max(x['version'] for x in rows if x['id']==r['id'])==r['version'],'版本已变化。')
        return save(db,kind,config,key=r['id'],version=r['version']+1)
    if kind=='task' and action=='create':
        flow=selected(resources(db,'flow'),b['flow_id'],b['version'])
        require(flow['status']=='active','须先启用目标流程。')
        if b.get('interval'):
            require(not resolve(ctx,flow['pin'])['inactive'],'停用或历史引用仅供手工复核，不能定时运行。')
        resolve(ctx,flow['pin'])
        return save(db,kind,dict(name=title(b),flow_id=flow['id'],flow_name=flow['name'],
                                flow_version=flow['version'],pin=flow['pin'],interval=schedule(db,kind,b),start=int(time.time())),'active')
    r=selected(rows,b['id'],b['version'])
    change={'flow':{'validate':('draft','validated'),'publish':('validated','published'),
                    'enable':('published','active'),'disable':('active','published')},
            'task':{'enable':('paused','active'),'disable':('active','paused')}}[kind].get(action)
    require(change and change[0]==r['status'],'当前状态不允许此操作，请刷新。')
    if action!='disable':
        resolve(ctx,r['pin'])
        if kind=='flow':
            formal.gate(resolve(ctx,r['pin']),r)
        else:
            flow=selected(resources(db,'flow'),r['flow_id'],r['flow_version'])
            require(flow['status']=='active','任务锁定的流程版本未启用。')
    if kind=='task' and action=='enable':
        cfg=json.loads(db.execute('SELECT config FROM resources WHERE id=? AND version=? AND kind=?',
                                   (r['id'],r['version'],kind)).fetchone()[0])
        cfg['start']=int(time.time())
        db.execute('UPDATE resources SET config=? WHERE id=? AND version=? AND kind=?',
                   (encode(cfg),r['id'],r['version'],kind))
    if kind=='flow' and action=='enable':
        db.execute("UPDATE resources SET status='published' WHERE kind='flow' AND id=? AND status='active'",(r['id'],))
    db.execute('UPDATE resources SET status=? WHERE kind=? AND id=? AND version=?',(change[1],kind,r['id'],r['version']))
    return dict(id=r['id'],version=r['version'],status=change[1])

def target(db,ctx,path,b):
    task=None
    if path=='/api/automation/runs':
        task=selected(resources(db,'task'),b['task_id'],b['version'])
        if b.get('operation_id','').startswith('timer_'):
            require(task.get('interval') and b['operation_id'].startswith('timer_'+task['id']+'_'+str(task['start'])+'_'),
                    '调度周期已变更。','TASK_DISABLED',409)
        require(task['status']=='active','任务已暂停。','TASK_DISABLED',409)
        fid,v=task['flow_id'],task['flow_version']
    else:
        fid,v=b['flow_id'],b['version']
    flow=selected(resources(db,'flow'),fid,v)
    require(flow['status']=='active' ,'请先启用已校验的流程。','INVALID_FLOW',409)
    model=resolve(ctx,flow['pin'])
    if task and task.get('interval'):require(not model['inactive'],'存在非当前引用，请核查后重新绑定。')
    if path=='/api/capabilities/calls':
        require(b.get('step_id')=='09' and b.get('flow_run_id')==b['trace_id']
                and {c['method_code'] for c in model['bindings']}=={b.get('capability_id')},
                '请通过绑定的执行节点调用。')
    formal.gate(model,flow)
    return dict(kind='sample' if flow['preset']=='FETCH.03' else 'formal',preset=flow['preset'],
        fallback=flow.get('fallback',False),metric_ids=flow.get('metric_ids',[]),flow_id=fid,flow_version=v,flow_name=flow['name'],
        task_id=task and task['id'],model=model['name'],pin=flow['pin'])

def strategy_evidence(db,operation,expected=None):
    if not operation:
        require(not expected,'请先选择新版能力实际执行成功的回执。')
        return {}
    cc=capability_center
    call=cc.get(db,'call',operation)
    require(call.get('status')=='completed' and call.get('snapshot',{}).get('output_digest'),
            '须选择有输出摘要的成功调用。')
    target=call['attempts'][-1]
    ref=dict(capability_id=target['capability_id'],capability_version=target['capability_version'],instance_id=target['instance_id'])
    require(not expected or expected==[ref],'回执与修订后的版本或实例不一致。')
    capability=cc.cap(db,ref['capability_id'],ref['capability_version'])
    require(capability['state']=='published','补充依据对应能力已停用。')
    return dict(capability_refs=[ref],capability_call=operation,evidence_trace=call['trace_id'])


def upgrade_owners(db,b):
    cc=capability_center
    cid,v=cc.ident(b,'capability_id'),cc.version(b)
    dest=cc.cap(db,cid,v)
    require(dest['state']=='published','目标版本尚未发布。')
    result=dict(id=cid,version=v,items=[])
    owners=b.get('owners',[])+[dict(kind='cap_flow',id=i) for i in b.get('ids',[])]
    require(owners and len({(o['kind'],o['id']) for o in owners})==len(owners),'请选择不同的引用方。')
    for item in owners:
        kind,uid=item['kind'],item['id']
        require(kind in ('cap_flow','cap_task','strategy'),'引用方类型无效。')
        rows=[x for x in resources(db,kind) if x['id']==uid]
        old=next((x for x in rows if x['status']=='active'),None)
        require(old and old['version']==item.get('version',old['version']) and old.get('capability_refs'),'原引用已变化。')
        require(not any(x['status'] in ('draft','validated','consensus','audited','finalized') for x in rows),
                old['name']+' 已有待处理修订，原版本保持不变。')
        src=old['capability_refs'][0]
        require(src['capability_id']==cid and src['capability_version']!=v,'请核对引用与目标版本。')
        ref=dict(src,capability_version=v)
        if ref['instance_id']:
            require(cc.get(db,'binding',cc.key(cid,v,ref['instance_id'])),'目标版本尚未绑定原实例。')
        config={k:x for k,x in old.items() if k not in ('id','status','version','capability_call','evidence_trace')}
        config.update(capability_refs=[ref],revised_from=old['version'])
        if kind=='strategy':
            config.update(history=[],evidence_pending=True,trace_id=None)
        rev=max(x['version'] for x in rows)+1
        result['items'].append(dict(save(db,kind,config,key=uid,version=rev),kind=kind))
        cc._audit(db,'upgrade.'+kind,kind,uid,rev,cid+' v'+str(v))
    return result


@runtime.governed('STRATEGY.EVALUATE')
def infer(db,ctx,b,knowledge,handler=None):
    refs=b.get('metric_results')
    require(isinstance(refs,list) and refs,'先等任务执行完成，并选择指标再推演','INVALID_METRICS')
    require(all(type(x.get('caliber_version')) is int and isinstance(x.get('request_id'),str) for x in refs),'指标引用格式无效。')
    require(len({x['request_id'] for x in refs})==len(refs),'指标结果不能重复。','INVALID_METRICS')
    records=resources(db,'metric')
    metrics=[]
    for ref in refs:
        rec=next((x for x in records if x['id']==ref['request_id'] and x['version']==ref['caliber_version']
                  and x['status']=='completed'),None)
        require(rec,'未找到已完成的正式指标结果。','RESULT_NOT_READY',409)
        current=resolve(ctx,rec['pin'])
        require(any(x['id']==rec['metric_id'] and x['v']==rec['version'] and x['state']=='通过'
                    for x in current['metrics']),'指标绑定已变化，请重新核对。','INVALID_METRICS')
        check_work(handler or knowledge.handler,db,rec,b)
        metrics.append(rec)
    snapshot=any('snapshot' in x for x in metrics)
    if snapshot:
        import engine_strategy
        require(not b.get('capability_call') and len(metrics)==1 and refs[0].get('operator')=='>' and b.get('confirmedLimit') is True
                and b.get('snapshot')==metrics[0]['snapshot'] and b.get('resultTrace')==metrics[0]['trace_id'],
                '请核对本次快照、单位并确认严格超限规则。')
        proof=engine_strategy.snapshot_proof(db,metrics[0],knowledge.handler)
    elif 'snapshot' in b:
        raise ApiError(422,'INVALID_METRICS','请重新发起指定范围的正式查询。')
    for metric in ([] if snapshot else metrics):
        record=db.execute("SELECT summary FROM receipts WHERE trace=? AND status='completed'",(metric['trace_id'],)).fetchone()
        require(record,'缺少正式计算回执。')
        engine_report=json.loads(record['summary'])
        if engine_report.get('missing'):
            import engine_strategy
            engine_strategy.check_dependencies(engine_report,metric)
    metric_guards(knowledge,metrics,review=True)
    require(all(x['pin']==metrics[0]['pin'] and x['scope']==metrics[0]['scope'] for x in metrics),
            '所选结果的版本、来源或范围不一致。','INVALID_METRICS')
    require(not current['inactive'],'引用对象已停用，请核对版本。')
    require(len({x['metric_id'] for x in metrics})==len(metrics),'同一指标只能选择一个结果。')
    rules=[]
    for ref,metric in zip(refs,metrics):
        op=ref.get('operator')
        require(op in ('>=','<=','>','<','='),'请选择比较方式。')
        value=formal.number(metric['value'])
        limit=formal.number(ref.get('threshold'))
        if snapshot:require(limit>=0,'限额不能为负。')
        hit={'>=':value>=limit,'<=':value<=limit,'>':value>limit,'<':value<limit,'=':value==limit}[op]
        rules.append(dict(request_id=metric['id'],name=metric['name'],version=metric['version'],
            value=str(value),operator=op,threshold=str(limit),unit=metric['unit'],hit=hit,trace_id=metric['trace_id'],
            knowledge_guards=metric.get('knowledge_guards',[])))
    combine=b.get('combine')
    require(combine in ('all','any'),'请选择条件组合。')
    hit=(all if combine=='all' else any)(r['hit'] for r in rules)
    yes,no=[title({'name':b.get(k)}) for k in ('yes','no')]
    key=None
    version=1
    if b.get('previous'):
        rows=resources(db,'strategy')
        prior=selected(rows,b['previous'],b['previous_version'])
        check_work(handler or knowledge.handler,db,prior,b)
        key=prior['id']
        require(max(r['version'] for r in rows if r['id']==key)==prior['version'],'已有新版本，请刷新。')
        version=prior['version']+1
    return save(db,'strategy',dict(name=title(b),**{k:metrics[0][k] for k in ('work','access') if k in metrics[0]},metric_results=[dict(request_id=x['id'],caliber_version=x['version']) for x in metrics],
        trace_id=b['trace_id'],pin=metrics[0]['pin'],rules=rules,combine=combine,yes=yes,no=no,
        reviewDigest=formal.digest(proof) if snapshot and proof.get('inventory_review') else None,
        hit=hit,decision=yes if hit else no,snapshot=metrics[0].get('snapshot'),history=[],**strategy_evidence(db,b.get('capability_call'))),'draft',key=key,version=version)


def advance(db,ctx,b,knowledge,handler=None):
    rows=resources(db,'strategy')
    r=selected(rows,b['id'],b['version'])
    action=b.get('action')
    check_work(handler or knowledge.handler,db,r,b,current=action not in ('disable','reject'))
    steps={'agree':('draft','consensus'),'audit':('consensus','audited'),'reject':('consensus','draft'),
           'finalize':('audited','finalized'),'publish':('finalized','published'),'enable':('published','active'),
           'disable':('active','published')}
    require(action in steps and steps[action][0]==r['status'],'状态已变化，请刷新。')
    if action not in ('disable','reject'):
        if r.get('capability_refs'):
            evidence=strategy_evidence(db,b.get('capability_call') if r.get('evidence_pending') else r.get('capability_call'),r['capability_refs'])
            if r.get('evidence_pending'): r.update(trace_id=b['trace_id'])
            r.update(evidence,evidence_pending=False)
        m=resolve(ctx,r['pin'])
        inputs=[selected(resources(db,'metric'),z['request_id'],z['version']) for z in r['rules']]
        metric_guards(knowledge,inputs,review=True)
        require(not m['inactive'] and all(item['status']=='completed' and item['pin']==r['pin']
            and any(x['id']==item['metric_id'] and x['v']==item['version'] and x['state']=='通过'
            for x in m['metrics']) for item in inputs),
            '策略引用已失效，请重新推演。')
    note=title({'name':b.get('note')})
    r['history'].append(dict(action=action,note=note,time=int(time.time()),trace_id=b['trace_id']))
    state=steps[action][1]
    if action=='enable':
        require(not any(other['id']==r['id'] and other['status']=='active' for other in rows),'请先明确停用原生效版本。')
    cfg={k:v for k,v in r.items() if k not in ('id','status','version')}
    db.execute("UPDATE resources SET status=?,config=? WHERE kind='strategy' AND id=? AND version=?",
               (state,encode(cfg),r['id'],r['version']))
    return dict(id=r['id'],version=r['version'],status=state)

def token(b,key):
    s=b.get(key)
    require(isinstance(s,str) and re.fullmatch('[a-zA-Z0-9_-]{1,96}',s),'缺少有效的操作号或追踪号。')
    return s

def workspace_key(h):
    # Local context separation only. A browser key does not identify a person.
    token=getattr(h,'headers',{}).get('X-Analysis-Context')
    if not token:return None
    require(re.fullmatch('[a-f0-9]{64}',token),'分析上下文无效。')
    return formal.digest(token)

def accessible(h,item):
    return not item.get('access') or item['access']==workspace_key(h)

def check_work(h,db,item,b,current=True):
    require(accessible(h,item),'当前上下文不可读取此结果。','SCOPE_DENIED',403)
    goal=item.get('work')
    require(b.get('work')==goal and not any(k in b for k in
            ('businessRequestId','contextVersion','constraints','owner','scope','subject','material_id','plant_id','cutoff')),
            '目标或约束与正式依据不一致。','GOAL_CONFLICT',409)
    if not goal or not current:return
    row=db.execute("SELECT summary FROM receipts WHERE trace=? AND status='completed'",(goal['contextVersion'],)).fetchone()
    require(row and json.loads(row[0]).get('work')==goal,'目标已修订，请重新确认范围。','GOAL_CONFLICT',409)
    if goal.get('plan'):
        check_plan(h,goal['plan'])

def check_plan(h,plan):
    with closing(sqlite3.connect((h.engine.data_dir/'guided.sqlite').as_uri()+'?mode=ro',uri=True)) as db:
        row=db.execute('SELECT rev,body FROM plans WHERE task=? ORDER BY rev DESC LIMIT 1',(plan['task'],)).fetchone()
    require(row and str(row[0])==str(plan['rev']) and json.loads(row[1])['goal']==plan['goal'],
            '建设清单已变化，请重新确认业务目标。','VERSION_CONFLICT',409)

def inventory_goal(h,db,ctx,b,trace):
    import inventory_review
    access=workspace_key(h)
    require(access,'请在当前工作区确认分析目标。','SCOPE_DENIED',403)
    text=b.get('goal')
    require(isinstance(text,str) and 0<len(text.strip())<=500 and '库存' in text
            and re.search('分析|核查|检查|关注|问题|查询|查看',text)
            and not re.search('预测|每天|定时|自动执行|自动派发',text),
            '当前仅支持一次库存查询与核查建议，不能预测、定时或执行操作。')
    group=b.get('group')
    require(isinstance(group,str) and group.strip() and len(group)<=80,'请确认一个工厂。')
    plan=b.get('plan')
    if plan:check_plan(h,plan)
    require(not set(b)-{'operation_id','trace_id','goal','action','group','previousGoal','plan','pin','metric_id'},
            '目标包含未支持的附加条件，请只指定单厂和已发布口径。')
    plants=re.findall(r'工厂\s*[:：]?\s*([A-Za-z0-9_-]+)',text)
    require(all(x==group.strip() for x in plants),'目标中的工厂与确认范围不同。')
    with closing(sqlite3.connect(h.model_db.as_uri()+'?mode=ro',uri=True)) as dbm:
        metrics=formal.read_state(dbm)['state']['metrics']
    eligible={(x[15]['id'],x[8]) for x in metrics if x[2]==1 and x[15].get('checked')
              and inventory_review.inventory_formula(x[15].get('cfg') or {})}
    options=[(m,z) for m in ctx['models'] if not m['errors'] and not m['inactive'] and m['bindings']
             for z in m['metrics'] if z['state']=='通过' and z.get('snapshot') and (z['id'],z['v']) in eligible]
    if b.get('pin'):
        resolve(ctx,b['pin'])
        options=[(m,z) for m,z in options if lock(m)==b['pin'] and z['id']==b.get('metric_id')]
    require(len(options)==1,'有多个匹配，请先选择模型和快照指标。' if options else '没有匹配的已发布分厂库存金额指标。')
    model,metric=options[0]
    scope=dict(metric['snapshot'],group=group.strip())
    require(all(x==scope['cutoff'] for x in re.findall(r'\d{4}-\d\d-\d\d',text)),
            '目标日期与绑定截止日不一致。')
    prior=b.get('previousGoal')
    if prior:
        row=db.execute("SELECT summary FROM receipts WHERE trace=? AND status='completed'",(prior,)).fetchone()
        old=json.loads(row[0]) if row else {}
        require(old.get('kind')=='inventoryGoal' and old.get('access')==access,'原目标不可修订。','GOAL_CONFLICT',409)
        db.execute("UPDATE receipts SET status='superseded' WHERE trace=?",(prior,))
    goal=dict(businessRequestId=old['work']['businessRequestId'] if prior else uuid.uuid4().hex,
              contextVersion=trace,goal=text.strip(),plan=plan,snapshot=scope,
              model_id=model['model_id'],version=model['version'],constraints=['readOnly','manualDecision','listOnly','noDispatch','noERP'])
    info=dict(kind='inventoryGoal',work=goal,access=access,pin=lock(model))
    return info,dict(work=goal,model=model['name'],metric=metric['name'],pin=info['pin'])

def scope_snapshot(info,result):
    # Dependency validation runs against the original reports before projection.
    # Keep relation warnings but never export unrelated keys or graph-wide counts.
    info['quality']={}
    for event in info.get('events',[]):
        for key in ('read_rows','cursor','expected'):event.pop(key,None)
    for gap in info.get('missing',[]):
        gap.pop('missing',None)
        gap['actual']='模型读取存在未匹配关系，当前分组请核对物料证据。'
    for source in info.get('sources',[]):
        for key in ('selected','returned','root_count'):source.pop(key,None)
    if result is not None:
        result.update(evidence=info['sources'],reports=info['checks'],quality={},
                      notes=['仅展示确认分组和截止日的快照明细。模型全量校验率不作为本组质量评价。'])

def post(h,path,b,scheduled=False):
    require(isinstance(b,dict),'请求格式错误。')
    op,trace=token(b,'operation_id'),token(b,'trace_id')
    require(scheduled or not op.startswith('timer_'),'此操作号仅供调度器使用。')
    runtime.link(trace)
    import hashlib
    signature=hashlib.sha256(encode([path,b]).encode()).hexdigest()
    ctx=context(h)
    with ledger(h) as db:
        prior=db.execute('SELECT * FROM receipts WHERE operation=?',(op,)).fetchone()
        if prior:
            require(accessible(h,json.loads(prior['summary'])),'当前上下文无权核对原操作。','SCOPE_DENIED',403)
            require(signature==prior['signature'],'同一操作号不能变更参数。','OPERATION_CONFLICT',409)
            state=prior['status']
            if state=='running' and prior['session']!=SESSION:state='unknown'
            raise ApiError(409,'REPLAY','已受理过此操作，未重复执行。原状态 '+state,dict(trace_id=prior['trace']))
        require(not db.execute('SELECT 1 FROM receipts WHERE trace=?',(trace,)).fetchone(),'追踪号已使用，请核查原记录。','TRACE_CONFLICT',409)
        if 'work' in b:
            require(isinstance(b['work'],dict) and b['work'],'目标引用无效。')
            require(path in ('/api/strategy/metrics','/api/strategy/runs'),'该目标仅允许核查和人工清单。')
        if path=='/api/strategy/metrics' and b.get('action')=='inventoryGoal':
            info,result=inventory_goal(h,db,ctx,b,trace)
        elif path=='/api/automation/runs' and b.get('action')=='review':
            original=token(b,'original_id')
            prev=next((r for r in receipts(db) if r['operation_id']==original),None)
            require(prev and prev['status']=='unknown' and b.get('verified') is True,'仅允许人工核查结果未知的执行。')
            db.execute("UPDATE receipts SET status='reviewed' WHERE operation=?",(original,))
            info=dict(kind='review',original_id=original,original_trace=prev['trace_id'])
            result=dict(status='reviewed')
        elif path in ('/api/flows/versions','/api/automation/tasks'):
            kind='flow' if path.endswith('versions') else 'task'
            result=manage(db,ctx,kind,b)
            info=dict(kind=kind,action=b['action'],**result)
        elif path=='/api/strategy/runs':
            result=advance(db,ctx,b,h.knowledge,h) if b.get('action') else infer(db,ctx,b,h.knowledge,h)
            saved=selected(resources(db,'strategy'),result['id'],result['version'])
            info=dict(kind='strategy',action=b.get('action','推演'),**result,**{k:saved[k] for k in ('work','access') if k in saved})
            runtime.link(trace,strategy_id=result['id'],strategy_version=result['version'])
        elif path=='/api/brain/assets':
            if b.get('action')=='term':
                ctx['term_entries']=term_entries(h)
                ctx['source_names']={s['id']:s['name'] for s in h.engine.store.list_sources()}
            result=brain_assets.configure(db,ctx,b)
            info=dict(kind=b['action'],**result)
        elif path=='/api/brain/identify':
            activity=brain_assets.prepare(db,ctx,b)
            info=dict(kind='identify',preset='metric',trigger='manual',pin=activity[0]['pin'],
                      rule_id=b['id'],rule_version=b['version'])
            result=None
        elif path=='/api/flows/verify':
            model=resolve(ctx,b['pin'])
            info=dict(kind='verify',pin=lock(model),preset='metric',trigger='manual')
            formal.gate(model,info)
            result=None
        elif path=='/api/strategy/metrics':
            model=resolve(ctx,b['pin'])
            info=dict(kind='metric',pin=lock(model),preset='metric',trigger='manual',
                      metric_ids=metric_ids(model,b,'metric') or [b['metric_id']])
            if 'snapshot' in b:
                require(not set(b)-{'operation_id','trace_id','pin','metric_ids','metric_id','confirmed','snapshot','work'},
                        '不支持额外的快照筛选条件，未执行查询。')
                require(isinstance(b['snapshot'],dict) and len(info['metric_ids'])==1,'请指定单个快照指标。')
                definition=next((z.get('snapshot') for z in model['metrics'] if z['id']==info['metric_ids'][0] and z['state']=='通过'),None)
                group=b['snapshot'].get('group')
                require(definition and isinstance(group,str) and group.strip() and b['snapshot']==dict(definition,group=group),
                        '工厂、截止日、单位或指标口径与绑定不一致。','VERSION_CONFLICT',409)
                info['snapshot']=b['snapshot']
                if workspace_key(h):info['access']=workspace_key(h)
            require(not b.get('work') or 'snapshot' in info,'目标必须绑定单个正式快照。')
            if b.get('work'):
                goal=b['work']
                row=db.execute("SELECT stamp,summary FROM receipts WHERE trace=? AND status='completed'",(goal['contextVersion'],)).fetchone()
                require(row and time.time()-row['stamp']<=900,'目标已变化或超过15分钟，请重新确认。','GOAL_CONFLICT',409)
                preview=json.loads(row['summary'])
                require(preview['kind']=='inventoryGoal' and preview['pin']==info['pin'] and goal['snapshot']==info['snapshot']
                        and info['metric_ids']==[goal['snapshot']['metric_id']] and b.get('confirmed') is True,
                        '模型、工厂、截止日或指标与目标不一致。','GOAL_CONFLICT',409)
                check_work(h,db,preview,b)
                require(not db.execute("SELECT 1 FROM receipts WHERE json_extract(summary,'$.kind')='metric' AND json_extract(summary,'$.work.contextVersion')=?",(goal['contextVersion'],)).fetchone(),
                        '本次确认已使用，请重新核对目标。','GOAL_CONFLICT',409)
                info['work']=goal
            else:check_work(h,db,info,b)
            formal.gate(model,info)
            result=None
        else:
            info=target(db,ctx,path,b)
            info['trigger']='scheduled' if scheduled else 'manual'
            for prev in receipts(db):
                if prev.get('flow_id')==info['flow_id'] and prev['status'] in ('running','unknown'):
                    raise ApiError(409,'BUSY','原执行仍在运行或回执未知，请先核对 '+prev['trace_id'])
            result=None
        db.execute('INSERT INTO receipts VALUES(?,?,?,?,?,?,?)',(op,trace,int(time.time()),signature,SESSION,
            'completed' if result else 'running',encode(info)))
    if result:return dict(result,trace_id=trace,operation_id=op)
    runtime.link(trace,task_id=info.get('task_id'),task_version=b.get('version') if info.get('task_id') else None,
                 flow_id=info.get('flow_id'),flow_version=info.get('flow_version'))
    started=time.monotonic()
    def progress(step,**details):
        snapshot=details.pop('plan_snapshot',None)
        if snapshot:
            info.setdefault('plans',[]).append(snapshot)
        info['step']=step
        info.setdefault('events',[]).append(dict(step=step,ms=int((time.monotonic()-started)*1000),**details))
        with ledger(h) as db:
            if snapshot:
                record_plan(db,info,trace,snapshot)
            db.execute('UPDATE receipts SET summary=? WHERE operation=?',(encode(info),op))
        if step=='05':
            require(any(z['node']==details['node'] for z in info['pin']['bindings']),'来源绑定不存在。')
        if step=='07':
            binding=next((r for r in info['pin']['bindings'] if r['node']==details['node']),None)
            require(binding and binding['method_code']==details['method'],'节点执行方式已变化。','VERSION_CONFLICT',409)
        if step=='09':
            capability_center.check_pin(h,info['pin'])
            require(any(x['source_id']==details['source_id'] and x['method_code']==details['method']
                        for x in info['pin']['bindings']),'执行来源与锁定绑定不一致。','VERSION_CONFLICT',409)
            require(fetch_methods.catalog(h.engine.data_dir)['revision']==info['pin']['catalog_revision'],
                    '取数方式目录已变化，须重新校验。','VERSION_CONFLICT',409)
    pending=[]
    status='unknown'
    try:
        pin=info['pin']
        capability_center.check_pin(h,pin)
        for cid in ('QUERY.PLAN','RULE.VALIDATE'):
            capability_center.check_builtin(h,cid)
        if info['kind']=='sample': capability_center.check_builtin(h,'GRAPH.QUERY')
        progress('01',trigger=info['trigger'])
        progress('02',preset=info['preset'])
        if scheduled:
            progress('03',confirmation='schedule_authorization',path_id=pin['path_id'])
        else:
            require(b.get('confirmed') is True,'请确认本次读取路径及真实来源。')
            progress('03',confirmation='explicit',path_id=pin['path_id'])
        if info['kind']=='sample':
            result=graph_instances.query(h,dict(model_id=pin['model_id'],version=pin['version'],path_id=pin['path_id']),progress=progress)
        else:
            result=formal.execute(h,info,progress,b if info['kind']=='verify' else None,
                                  activity[0]['node'] if info['kind']=='identify' else None)
        if info['kind']=='identify':
            hits,issues=brain_assets.identify(activity,result.pop('activity_rows'))
            result['views']=[dict(name='活动识别 · 同一活动仅列一次',rows=hits,total=len(hits))]
            result['notes'].append('窗口内匹配 '+str(len(hits))+' 项，未写入指标。')
            info.update(matches=len(hits),invalid=len(issues))
            if issues:
                result['passed']=False
                result['problems']=[dict(name='字段异常，识别不完整',rows=issues,total=len(issues))]
        if result.get('calculations'):
            info['calculations']=result['calculations']
            info['missing']=[x for x in result['reports'] if x.get('missing')]
        info['lineage']=result['lineage']
        info['checks']=[dict(rule=r['rule'],version=r['version'],severity=r['severity']) for r in result['reports']]
        info['quality']=result['quality']
        info['plans']=result['plans']
        info['sources']=[]
        for source in result['evidence']:
            receipt={k:source.get(k) for k in ('kind','name','file','sheet','source_id','source_time','operation','selected',
                'returned','root_count','complete','plan_id','plan_version','mapping_versions','version')}
            if source.get('sql'):
                receipt['sql_digest']=hashlib.sha256(source['sql'].encode('utf8')).hexdigest()
            if source.get('table'):receipt['table']=source['table']
            info['sources'].append(receipt)
        if result['passed']:
            model=resolve(context(h),pin)
            if info['kind']!='sample':formal.gate(model,info)
            progress('13',mode=result['mode'])
            if info['kind']=='verify':
                result['mode']='verification'
                info['formula']=formal.digest(b['cfg'])
                info['unit']=result['verification']['unit']
                info['graph']=result.pop('graph_digest')
                info['binding']=b.get('graph') is not None
            pending=result.pop('metrics',[])
            if 'snapshot' in info:
                import engine_strategy
                scope=info['snapshot']
                pending=[x for x in pending if x['group']==scope.get('group')]
                require(len(pending)==1,'未找到唯一匹配的工厂或分组。')
                pending[0]['count']=len(engine_strategy.snapshot_rows(info,pending[0]))
                pending[0]['snapshot']=scope
                scope_snapshot(info,result)
                pending[0].update({k:info[k] for k in ('work','access') if k in info})
                if info.get('work'):result['work']=info['work']
            metric_guards(h.knowledge,pending)
            result['metric_summary']=pending
            progress('14',metric_count=len(pending))
            status='completed'
        else:
            info.update(failed_step=info['step'],error='SAMPLE_CHECK')
            progress('15')
            status='failed'
        response=dict(result,trace_id=trace,operation_id=op,run_status=status)
        return response
    except (OSError,sqlite3.Error,KeyError,ValueError,TypeError,IndexError,AttributeError,ArithmeticError) as exc:
        info.update(error='INVALID_EXECUTION',failed_step=info.get('step'))
        status='unknown' if info.get('step')=='09' else 'failed'
        raise ApiError(422,'INVALID_EXECUTION','来源、公式或回执格式异常，未生成结果。请核查追踪号 '+trace) from exc
    except ApiError as e:
        status='unknown' if e.status==504 else 'failed'
        info.update(error=e.code,failed_step=info.get('step'))
        if e.code in ('SAP_PROTOCOL','SAP_SDK') and info.get('failed_step')=='09':
            status='unknown'
        if e.code.startswith('SAP_') or e.status==504:
            progress('12',code=e.code,retry=False)
        progress('15',code=e.code)
        e.details.update(operation_id=op,trace_id=trace)
        raise
    finally:
        info['elapsed_ms']=int((time.monotonic()-started)*1000)
        with ledger(h) as db:
            if info.get('snapshot') and status!='completed':
                scope_snapshot(info,None)
                for field in ('calculations','missing','inventory_review','sources'):
                    info.pop(field,None)
            if status=='completed' and pending and info.get('work'):
                try:
                    check_work(h,db,info,b)
                except ApiError as exc:
                    status='failed'
                    info.update(error=exc.code)
                    for field in ('calculations','missing','inventory_review','sources'):info.pop(field,None)
                    db.execute('UPDATE receipts SET status=?,summary=? WHERE operation=?',(status,encode(info),op))
                    db.commit()
                    raise
            if status=='completed' and pending:
                info['request_ids']=[save(db,'metric',dict(metric,trace_id=trace,pin=info['pin']),'completed',
                    version=metric['caliber_version'])['id'] for metric in pending]
                if 'snapshot' in info:
                    response['request_id']=info['request_ids'][0]
                    if info.get('inventory_review'):
                        review=info['inventory_review']
                        review.update(request_id=response['request_id'],trace_id=trace,scope=info['snapshot'],
                                      metric=pending[0]['name'],operation_id=op,window=info['calculations'][0]['windows'],
                                      model_id=pin['model_id'],model_version=pin['version'],value=pending[0]['value'])
                        response['inventory_review']=review
            db.execute('UPDATE receipts SET status=?,summary=? WHERE operation=?',(status,encode(info),op))

def term_entries(h):
    from knowledge_nodes import approved_terms
    return list(approved_terms(h.knowledge))

def term_links(h,db):
    active={(e['id'],e['version_no']):e['authority'] for e in term_entries(h)}
    rows=resources(db,'term')
    for r in rows:
        if not r.get('entry_id'):
            r['legacy']=True
            continue
        ref=(r['entry_id'],r['entry_version'])
        entry=h.knowledge.get_entry(*ref)
        r.update(meaning=entry['definition'],aliases=entry['aliases'],stale=ref not in active or active.get(ref)!=r.get('authority'))
        if r['stale']:r['enabled']=False
    return rows

def read(h,path):
    ctx=context(h)
    with ledger(h) as db:
        cap_flows=resources(db,'cap_flow')
        cap_tasks=resources(db,'cap_task')
        flows=resources(db,'flow')
        tasks=resources(db,'task')
        runs=[r for r in receipts(db) if accessible(h,r)]
        for r in runs:
            if r.get('snapshot'):scope_snapshot(r,None)
        metrics=[r for r in resources(db,'metric') if accessible(h,r)]
        strategies=[r for r in resources(db,'strategy') if accessible(h,r)]
        if db.execute("SELECT 1 FROM sqlite_master WHERE name='strategy_adoptions'").fetchone():
            adoptions={(s['id'],s['version']):s for s in strategies if s.get('snapshot')}
            for row in db.execute("SELECT strategy_id,strategy_version,adoption_id,status FROM strategy_adoptions ORDER BY rowid DESC"):
                item=adoptions.get((row[0],row[1]))
                if item is not None and row[3]!='failed':
                    item.setdefault('listRecord',dict(id=row[2],status=row[3]))
        if path=='/api/brain/terms':
            return dict(terms=term_links(h,db))
        if path=='/api/brain/assets':
            return dict(terms=term_links(h,db),term_entries=[{k:e[k] for k in ('id','version_no','preferred_name','system_name','domain','definition')} for e in term_entries(h)],profiles=resources(db,'profile'),activities=resources(db,'activity'),manual=resources(db,'manual'),
                        fields=brain_assets.FIELDS,domains=ctx['domains'],models=ctx['models'],metrics=metrics)
        if path=='/api/automation/tasks':
            seen=set()
            for item in resources(db,'automated'):
                if item['id'] not in seen:
                    tasks.append({k:item[k] for k in ('id','name','version','status')})
                    seen.add(item['id'])
        if path=='/api/automation/runs' and db.execute("SELECT 1 FROM sqlite_master WHERE name='auto_jobs'").fetchone():
            for r in db.execute('SELECT body FROM auto_jobs ORDER BY rowid DESC'):
                j=json.loads(r[0])
                runs.append(dict(operation_id=j['id'],task_id=j['task'],status=j['state'],stamp=j['updated'],kind=j['trigger']))
    for row in flows:row['flow_id']=row['id']
    for row in tasks:row['task_id']=row['id']
    for row in strategies:row.update(strategy_id=row['id'],revision_no=row['version'])
    sets={'/api/flows':templates(h)+flows,'/api/capabilities':ctx['capabilities'],
        '/api/automation/tasks':tasks,'/api/automation/runs':runs,
        '/api/strategy/versions':strategies,'/api/strategy/metrics':metrics}
    if path in sets:return dict(items=sets[path])
    require(path=='/api/coordination','此接口不支持读取。','METHOD',405)
    return dict(ctx,cap_flows=cap_flows,cap_tasks=cap_tasks,flows=flows,tasks=tasks,runs=runs,metrics=metrics,strategies=strategies)

def service(h,method,path):
    if path=='/api/coordination/tasks':
        import engine_tasks
        require(method in ('GET','POST'),'不支持的任务操作。','METHOD',405)
        return h.send_json(200,engine_tasks.service(h,h._read_json() if method=='POST' else {'action':'list'}))
    if path in ('/api/automation/workspace','/api/automation/trigger'):
        try: import automation
        except ImportError: raise ApiError(503,'SCHEDULER_UNAVAILABLE','请安装 api/requirements-automation.txt 后重启。') from None
        return automation.service(h,method,path)
    if path=='/api/flows/capabilities':
        require(method=='POST','请提交能力节点。')
        try: return h.send_json(200,capability_flow(h,h._read_json()))
        except (KeyError,ValueError,TypeError,AttributeError):
            raise ApiError(422,'INVALID_FLOW','请核对操作、流程和版本。') from None
    if path.startswith('/api/capability-center'):
        return capability_center.service(h,method,path)
    if path=='/api/coordination/plans':
        require(method=='POST','请提交执行追踪号。','METHOD',405)
        return h.send_json(200,plan_history(h,h._read_json()))
    if path=='/api/coordination/knowledge':
        import knowledge_library
        require(method=='POST','请提交检索条件。','METHOD',405)
        return h.send_json(200,knowledge_library.service(h.knowledge,'route',h._read_json()))
    if method=='GET':return h.send_json(200,read(h,path))
    require(method=='POST' and path in {'/api/brain/assets','/api/brain/terms','/api/brain/identify','/api/flows/verify','/api/flows/versions','/api/flows/trials','/api/automation/tasks',
            '/api/automation/runs','/api/strategy/runs','/api/strategy/metrics','/api/capabilities/calls'},
            '操作不支持。','METHOD',405)
    try:
        result=post(h,path,h._read_json())
    except (KeyError,TypeError,IndexError,ValueError,AttributeError):
        raise ApiError(422,'INVALID_INPUT','缺少必要字段或配置格式不正确。') from None
    return h.send_json(200,result)

def schedule(db,kind,b):
    if kind!='task':return None
    minutes=b.get('interval',0)
    require(type(minutes) is int and (minutes==0 or 5<=minutes<=43200),'间隔应为 5 至 43200 分钟，0 代表仅手动。')
    require(not minutes or b.get('schedule_confirmed') is True,'请明确确认定时读取来源。')
    return minutes

def tick(h):
    now=int(time.time())
    with ledger(h) as db:
        tasks=resources(db,'task')
        history=receipts(db)
    for task in tasks:
        seconds=task.get('interval',0)*60
        if task['status']!='active' or not seconds:continue
        slot=(now-task['start'])//seconds
        if slot<1:continue
        op='timer_'+task['id']+'_'+str(task['start'])+'_'+str(slot)
        if any(r['operation_id']==op or (r.get('task_id')==task['id'] and r['stamp']>=task['start'] and r['status'] in ('unknown','running','failed')) for r in history):continue
        try:
            with runtime.scope(h,'自动化任务'):
                post(h,'/api/automation/runs',dict(task_id=task['id'],version=task['version'],
                    operation_id=op,trace_id=op),scheduled=True)
        except ApiError as exc:
            # A failed preflight must be visible, including version drift.
            if exc.code not in ('REPLAY','TASK_DISABLED'):
                with ledger(h) as db:
                    db.execute('INSERT OR IGNORE INTO receipts VALUES(?,?,?,?,?,?,?)',
                        (op,op,now,'blocked',SESSION,'failed',encode(dict(kind='schedule',task_id=task['id'],error=exc.code))))

def start_clock(h):
    capability_center.init(h)
    import threading
    import logging
    try:
        import automation
        automation.start(h)
    except ImportError:
        logging.getLogger(__name__).error('自动调度不可用，请安装 api/requirements-automation.txt')
    def loop():
        while True:
            time.sleep(30)
            try:tick(h)
            except Exception as exc:
                logging.getLogger(__name__).error('调度检查失败 %s',type(exc).__name__)
    def probe():
        while True:
            time.sleep(capability_center.POLICY['http_timeout'])
            try: capability_center.tick(h)
            except Exception as exc: logging.getLogger(__name__).error('能力探测失败 %s',type(exc).__name__)
    threading.Thread(target=probe,daemon=True,name='capability-monitor').start()
    threading.Thread(target=loop,daemon=True,name='coordination-clock').start()


def capability_flow(h,b,*,fixed=False,resource=''):
    """Explicit version-pinned read step owned by orchestration."""
    cc=capability_center
    cc.init(h)
    action=b.get('action')
    kind=b.get('kind','cap_flow')
    require(kind in ('cap_flow','cap_task'),'仅支持能力流程或手动任务。')
    if action=='run':
        with ledger(h) as db:
            flow=selected(resources(db,kind),b['id'],b['version'])
            flow['owner_kind']=kind
            require(flow['status']=='active','请启用此流程版本。')
            ref=flow['capability_refs'][0]
        return cc.invoke(h,dict(operation_id=token(b,'operation_id'),trace_id=token(b,'trace_id'),
            standard_id=ref['capability_id'],standard_version=ref['capability_version'],instance_id=ref['instance_id'],
            params=b.get('params',{}),inputs=b.get('inputs',{}),confirmed=b.get('confirmed'),expected=b.get('expected')),flow,fixed=fixed,resource=resource)
    with ledger(h) as db:
        rows=resources(db,kind)
        if action=='task':
            f=selected(resources(db,'cap_flow'),b['id'],b['version'])
            require(f['status']=='active','请先启用能力流程。')
            result=save(db,'cap_task',dict(name=title(b),derived_flow=f['id'],derived_version=f['version'],capability_refs=f['capability_refs']))
            cc._audit(db,'task.create','cap_task',result['id'],1,f['id'])
            return result
        require(kind=='cap_flow' or action in ('validate','publish','enable','disable'),'不支持的任务操作。')
        if action=='register':
            import hashlib
            cc.clean(b)
            op=token(b,'operation_id')
            sig=hashlib.sha256(encode({k:x for k,x in b.items() if k!='trace_id'}).encode()).hexdigest()
            prev=cc.get(db,'inline',op)
            if prev:
                require(prev['signature']==sig,'同一操作号不能变更接口定义。')
                return prev['result']
            require(b.get('adapter') in ('catalog','https'),'仅支持就地登记只读能力。')
            entry=cc.register(db,b,'orchestration')
            result=save(db,'cap_flow',dict(name=title(b),capability_refs=[dict(capability_id=entry['id'],capability_version=entry['version'],instance_id='')]))
            cc.put(db,'inline',op,dict(signature=sig,result=result))
            cc._audit(db,'inline.register','capability',entry['id'],entry['version'],result['id'])
        elif action=='derive':
            cid,v=cc.ident(b,'capability_id'),cc.version(b)
            c=cc.cap(db,cid,v)
            require(c['registration']!='builtin' and not c['external_write'] and c['state']!='disabled','请选用已配置的只读扩展能力。')
            iid=b.get('instance_id','')
            if iid: require(cc.get(db,'binding',cc.key(cid,v,iid)),'实例未绑定此能力。')
            result=save(db,'cap_flow',dict(name=title(b),capability_refs=[dict(capability_id=cid,capability_version=v,instance_id=iid)]))
        elif action=='upgrade':
            result=upgrade_owners(db,b)
        else:
            old=selected(rows,b['id'],b['version'])
            before,after={'validate':('draft','validated'),'publish':('validated','published'),
                          'enable':('published','active'),'disable':('active','published')}[action]
            require(before==old['status'],'状态已变化。')
            ref=old['capability_refs'][0]
            if action!='disable':
                choice=cc.resolve(db,dict(standard_id=ref['capability_id'],standard_version=ref['capability_version'],
                                         instance_id=ref['instance_id'],params=b.get('params',{})))
                require(choice['code']=='OK','请核对路由、版本和准入。')
            if action=='enable':
                db.execute("UPDATE resources SET status='published' WHERE kind=? AND id=? AND status='active'",(kind,old['id']))
            db.execute("UPDATE resources SET status=? WHERE kind=? AND id=? AND version=?",(after,kind,old['id'],old['version']))
            result=dict(id=old['id'],version=old['version'],status=after)
        cc._audit(db,'flow.'+action,kind,result['id'],result['version'])
        return result

