"""Read-only semantic index and dependency compiler. No instance reads."""
from contextlib import closing
import sqlite3

from engine import ApiError
from bridge8 import catalog, _mapping_version

RULES = {
    'structure': ('单起点、无环、节点可达', '检查起点、汇入与中间对象'),
    'mapping': ('身份和属性可追溯到源字段', '核对锁定版本、字段和身份映射'),
    'relation': ('匹配键、基数及生效条件有效', '检查关联两端、条件与基数'),
    'plan': ('全部依赖能按顺序编译', '拆分复杂路径或核对源端能力'),
    'identity': ('身份非空且唯一', '核对粒度与联合键'),
    'conflict': ('同一业务属性各来源值一致', '检查映射及横向关联键'),
    'sample': ('有匹配样本且满足限制', '检查源端依据和问题行'),
}


def report(code, node, actual, passed, fields=()):
    expected, action = RULES[code]
    return dict(rule=code, version=1, source='确定性规则', node=node, fields=list(fields),
                actual=actual, expected=expected, severity='通过' if passed else '阻断',
                advice='' if passed else action)


def ratio(n, d):
    return dict(n=n, d=d, percent=round(100*n/d, 2) if d else None)


def steps(graph, objects):
    """Topologically split a rooted model. Reject ambiguity before any I/O."""
    nodes, edges = graph.get('nodes', []), graph.get('edges', [])
    def check(ok, message):
        if not ok:
            raise ApiError(422, 'SAMPLE_CHECK', message)
    check(nodes and len(nodes) == len(objects), '请选择已发布业务对象。')
    incoming = {}
    for edge in edges:
        a, b = edge['a'], edge['b']
        check(all(type(i) is int and 0 <= i < len(nodes) for i in (a,b)) and a != b,
              '关联端点无效或自引用。')
        check(type(edge.get('optional',False)) is bool,'允许缺少明细必须明确选择。')
        if edge.get('optional'):
            check(edge.get('card') in ('1:N','1:1') and not any(e.get('a')==b for e in edges),
                  '仅单一起点到末端明细可允许无记录。')
        check(b not in incoming and not edge.get('mid'), '请拆分多路汇入或中间对象后分别确认。')
        check(edge.get('card') in ('1:1','1:N','N:1','N:N'), '请明确关系基数。')
        check(edge.get('keys') and all(len(pair)==2 and pair[0] in objects[a]['cols']
              and pair[1] in objects[b]['cols'] for pair in edge['keys']), '关联字段不在锁定版本中。')
        for label, op, value in edge.get('conditions', []):
            side, _, name = label.partition('.')
            check(side in ('起点','终点') and op in ('等于','不等于')
                  and name in objects[a if side=='起点' else b]['cols'], '生效条件字段或操作无效。')
        incoming[b] = edge
    roots = set(range(len(nodes))) - incoming.keys()
    check(len(roots)==1, '需要唯一的起点和连通的业务路径。')
    root = roots.pop()
    order = [root]
    remaining = list(incoming)
    while remaining:
        nxt = next((i for i in remaining if incoming[i]['a'] in order), None)
        check(nxt is not None, '存在循环或不可达节点。')
        order.append(nxt)
        remaining.remove(nxt)
    return [dict(node=i, name=nodes[i]['name'], parent=incoming.get(i,{}).get('a'),
                 edge=incoming.get(i), merge='按匹配键和生效条件合并' if i != root else '起点取样')
            for i in order]


def compatible(old, latest):
    if not latest:
        return {'disabled':'已停用','draft':'当前为草稿'}.get(old.get('owner_status'),'未找到当前可用版本')
    if old['v'] == latest['v']:
        return '当前版本'
    if old['identity'] != latest['identity'] or old['grain'] != latest['grain']:
        return '身份或粒度变化'
    if not set(old['cols']).issubset(latest['cols']):
        return '属性删除或更名'
    return '映射变化，需复验' if old['mapping_version'] != latest['mapping_version'] else '结构兼容'


def analyze(r, cat):
    graph = r[9]
    by_name = {f"{o['name']} · v{o['v']} · {o['id']}":o for o in cat['biz']}
    objs = [by_name.get(n['name']) for n in graph['nodes']]
    data = {(x['id'],x['v']):x for x in cat['data']}
    active = {x['id']:x for x in cat['biz'] + cat['data'] if x['active']}
    impact, checks, tasks = [], [], []
    total = mapped = traced = source_links = 0
    touched = {i for e in graph['edges'] for i in (e['a'],e['b'])}
    for i, obj in enumerate(objs):
        node = graph['nodes'][i]['name']
        if not obj:
            checks.append(report('mapping',node,'锁定版本缺失',False))
            continue
        sources = {(oid,v) for oid,v,*_ in obj['refs']}
        complete = set()
        missing = []
        for oid,v,attr,target in obj['refs']:
            d = data.get((oid,v))
            field = next((x for x in d['fields'] if x['name']==attr),None) if d else None
            ok = bool(field and field['status']=='有效')
            source_links += 1
            if ok and d.get('mapping_version') and obj.get('mapping_version') and field.get('version') is not None:
                traced += 1
            if ok:
                complete.add(target)
            else:
                missing.append(target)
            origin = ((field.get('table') or '?')+'.'+(field.get('field') or '?')) if field else attr
            impact.append(dict(origin=origin, target=target, object=node,
                source_version=field and field.get('version'), field_now=field and field.get('current'),
                business_mapping=obj.get('mapping_version'),
                data=(d['name'] if d else oid)+' v'+str(v), mapping=d and d['mapping_version'],
                state=(compatible(d,active.get(oid)) if ok else '检查源字段或启用状态'),
                business_state=compatible(obj,active.get(obj['id'])), step=i))
        complete -= set(missing)
        total += len(obj['cols'])
        mapped += len(complete)

        missing = sorted(set(obj['cols']) - complete)
        ids = obj['identity']
        cover = ids and sources and all(any(x==oid and y==v and t==key for x,y,_,t in obj['refs'])
                                      for key in ids for oid,v in sources)
        if not obj['active']:
            check=report('mapping',node,compatible(obj,active.get(obj['id'])),False)
            check.update(severity='提醒',expected='新建引用需当前已发布版本',advice='锁定版本仅供复核，请检查业务对象状态')
            checks.append(check)
        checks.append(report('mapping',node, '缺少完整身份映射' if not cover else
                     ('字段未映射或已变化' if missing else '映射完整'), bool(cover and not missing),missing))
    try:
        tasks = steps(graph, objs) if all(objs) else []
        checks.append(report('structure',r[0],f'{len(tasks)}/{len(objs)} 个可达节点',bool(tasks)))
    except (ApiError,ValueError,KeyError,TypeError) as exc:
        checks.append(report('structure',r[0],getattr(exc,'message','关系配置不完整'),False))
    fingerprint = _mapping_version([r[15]['id'],r[8],graph,impact],r[8])
    return dict(tasks=tasks, impact=impact, checks=checks, path_id='path_'+fingerprint[4:],
        quality={'映射完整率':ratio(mapped,total),'溯源覆盖率':ratio(traced,source_links),
                 '孤立节点率':ratio(len(objs)-len(touched) if len(objs)>1 else 0,len(objs))})


def plan_preview(de, analysis):
    """Compile from the locked definitions only. Never load credentials or run SQL."""
    import sampling
    import sap_sampling
    sampler = sampling.Sampler(de)
    for task in analysis['tasks']:
        try:
            _, v, oid = task['name'].rsplit(' · ',2)
            obj = sampler.version(oid,int(v[1:]),True)
            sources = [sampler.version(o['object_id'],o['version_no']) for o in obj['objects']]
            if not any(de._table(o['main_table_id'])['file_format']=='sap_metadata' for o in sources):
                task['adapter']='文件快照'
                continue
            ids=[a['name'] for a in obj['attrs'] if a.get('key')]
            plan,_=sap_sampling.business_plan(sampler,obj,sources,ids,structure_only=True)
            plan.request()
            task['preview']=plan.plan_meta
            task['adapter']='SAP RFC'
        except (ApiError,KeyError,TypeError,ValueError,AttributeError) as e:
            analysis['checks'].append(report('plan',task['name'],getattr(e,'message','来源或引用不完整'),False))


def directory(handler):
    from models_engine import read_state
    with closing(sqlite3.connect(handler.model_db.as_uri()+'?mode=ro',uri=True)) as db:
        state = read_state(db)['state']
    cat = catalog(handler.objengine,handler.bizengine)
    models = []
    for r in state['models']:
        if r[2] not in (1,3):
            continue
        meta = {k:r[15].get(k) for k in ('id','scene','family','path','bindings')}
        entry = [r[0],None,r[2]] + [None]*5 + [r[8],r[9]] + [None]*5 + [meta]
        analysis=analyze(entry,cat)
        plan_preview(handler.objengine,analysis)
        models.append(dict(row=entry, **analysis))
    # The mapping index is projected from immutable versions, never from sample rows.
    cat['mapping_assets']={}
    for item in cat['data']+cat['biz']:
        cat['mapping_assets'].setdefault(item['mapping_version'],dict(
            attributes=item.get('fields',item.get('refs')), owners=[]))['owners'].append(
                dict(id=item['id'],version=item['v']))
    # Only published, single-window balances can be explicitly scoped at query time.
    cat['snapshot_options']={}
    for metric in state['metrics']:
        if metric[2]!=1:continue
        cfg=metric[15].get('cfg') or {}
        if not isinstance(cfg,dict):continue
        windows=[n.get('window') or {} for n in cfg.get('nodes') or [] if isinstance(n,dict) and n.get('k')=='obj']
        if len(windows)==1 and windows[0].get('mode')=='balance' and cfg.get('dim') in (windows[0].get('keys') or []):
            cat['snapshot_options'][metric[15]['id']]=dict(unit=metric[11],dimension=cfg['dim'],
                cutoff=windows[0]['end'],version=metric[8],metric_id=metric[15]['id'])
    cat.update(models=models, domains=state['groups'], terms=[x[:3] for x in state['relations']],
               metrics=[dict(name=x[0],v=x[8],id=x[15]['id']) for x in state['metrics'] if x[2]==1],
               rules=[dict(rule=k,version=1,expected=v[0],advice=v[1],source='确定性规则') for k,v in RULES.items()])
    return cat
