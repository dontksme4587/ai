"""知识条目、有效版本及跨资产引用的公共校验。"""
import capability_runtime as runtime
import re
import json
import sqlite3
from contextlib import closing
from datetime import date
from pathlib import Path
from engine import ApiError

ACTIVE='已发布并启用'
KINDS={'term':'术语','sap_table':'SAP 表','sap_field':'SAP 字段','relation':'关联规则','rule':'业务规则','document':'文档证据'}
TYPES={'source':'源表字段','data':'数据对象','business':'业务对象','metric':'指标模型','business_model':'业务模型','knowledge':'知识模型','entry':'知识条目'}
EDGES={'uses':'使用','mapsTo':'映射到','measures':'度量','constrainedBy':'受约束于','sourcedFrom':'来源于','related':'相关','derivedFrom':'派生自'}
CARDINALITIES=('1:1','1:N','N:1','N:M')
def require(ok,msg,code='KNOWLEDGE_INVALID'):
    if not ok:
        raise ApiError(422,code,msg)

def precheck(value):
    if isinstance(value,dict):
        for k,v in value.items():
            require(k.lower() not in ('password','token','authorization','api_key','credentials','instances','rows','samples','records','实例数据','交易明细'),'不允许保存凭据或交易记录。')
            precheck(v)
    elif isinstance(value,list):
        for item in value: precheck(item)
    elif isinstance(value,str):
        require(not re.search(r'(?i)(?:bearer\s+\S+|sk-[a-z0-9_-]{12,}|(?:密码|口令|密钥|password|passwd|api[_ -]?key|token|authorization)\s*[:=：]\s*\S+|-----BEGIN .*PRIVATE KEY|://[^/\s]+:[^/\s]+@)',value),'检测到疑似凭据，请移除后重试。')

JOIN_TYPES=('INNER','LEFT')
TECHNICAL_PART=r'(?:/[A-Z0-9_]+/)?[A-Z0-9_]+'

def relation_spec(kind, raw):
    if raw is None or raw=={}:return {}
    require(kind=='relation' and isinstance(raw,dict),'只有关联规则可设置关联字段。')
    precheck(raw)
    require(set(raw)<={'join','cardinality','grain','pairs'},'关联规则含不支持的字段。')
    join,card,grain=(raw.get(k,'') for k in ('join','cardinality','grain'))
    require(all(isinstance(x,str) for x in (join,card,grain)),'关联方式、基数和粒度应为文字。')
    join,card,grain=join.strip().upper(),card.strip().upper(),grain.strip()
    require(not join or join in JOIN_TYPES,'请检查连接方式。')
    require(not card or card in CARDINALITIES,'请检查关联基数。')
    pairs=raw.get('pairs',[])
    if isinstance(pairs,str):
        pairs=[part.split('=') for part in pairs.replace('&','\n').splitlines() if part.strip()]
    require(isinstance(pairs,list),'字段对格式错误。')
    normalized=[]
    for pair in pairs:
        require(isinstance(pair,list) and len(pair)==2 and all(isinstance(x,str) for x in pair),'每对字段按 左表.字段=右表.字段 填写。')
        pair=[x.strip().upper() for x in pair]
        require(all(re.fullmatch(TECHNICAL_PART+r'\.'+TECHNICAL_PART,x) for x in pair),'请填写有效的 表名.字段名。')
        require(pair[0]!=pair[1] and pair not in normalized,'关联字段不能与自身相等或重复。')
        if normalized:
            require(all(a.split('.')[0]==b.split('.')[0] for a,b in zip(pair,normalized[0])),'同一规则的左右表及方向必须一致。')
        normalized.append(pair)
    if not any((join,card,grain,normalized)):return {}
    return dict(join=join,cardinality=card,grain=grain,pairs=normalized)

def require_relation(e):
    if e['kind']=='relation':
        s=relation_spec(e['kind'],e.get('relation_spec'))
        require(e['system_name'] and s and all(s.values()),'请补全系统、连接方式、关联基数、适用粒度和字段对。')

def confirm_join(rules,main,other,how,card,pairs):
    """只核对已选知识明确覆盖的表对，业务粒度继续由用户确认。"""
    candidates=[]
    for rule in rules:
        spec=rule['relation_spec']
        a,b=(v.split('.')[0] for v in spec['pairs'][0])
        if {main,other}!={a,b}:continue
        candidates.append(rule['preferred_name']+' v'+str(rule['version_no']))
        if (a,b)==(main,other) and how==spec['join'] and card==spec['cardinality'] and sorted(pairs)==sorted(spec['pairs']):
            return
    require(not candidates,f'{main} 与 {other} 的方向、连接方式、基数或字段对与知识依据不一致，请核对 '+ '、'.join(candidates))

def valid(e,day):
    return (not e['valid_from'] or e['valid_from']<=day) and (not e['valid_to'] or e['valid_to']>=day)

def check_entry(p):
    precheck(p)
    require(all(isinstance(a,str) for a in p['aliases']),'别名应为文字。')
    require(all(isinstance(x,dict) and isinstance(x.get('text'),str) for x in p['evidence']),'请逐行填写依据说明。')
    try:
        for k in ('valid_from','valid_to'):
            if p[k]: p[k]=date.fromisoformat(p[k]).isoformat()
    except ValueError:
        raise ApiError(422,'INVALID_DATE','请使用有效的日期。')
    require(not p['valid_to'] or p['valid_from']<=p['valid_to'],'生效日期不能晚于失效日期。')
    if p['kind'] in ('sap_table','sap_field'):
        p['technical_name']=p['technical_name'].upper()
        if p['technical_name']:
            parts=p['technical_name'].split('.')
            require(len(parts)==(1 if p['kind']=='sap_table' else 2) and all(re.fullmatch(TECHNICAL_PART,s) for s in parts),'请使用技术表名或 表名.字段名。')

def published_entries(engine):
    with closing(engine._conn()) as db:
        return [engine._entry(row) for row in db.execute('SELECT * FROM knowledge_entry WHERE state=? ORDER BY id',(ACTIVE,))]

def identity(p):
    scope=('kind','system_name','product_version')
    if p['kind'] not in ('sap_table','sap_field'):
        scope+=('domain',)
    return tuple(p[k].casefold() for k in scope)+((p['technical_name'] or p['preferred_name']).casefold(),)

@runtime.governed('KNOWLEDGE.RETRIEVE')
def search(engine,body):
    if (Path(engine.data_dir)/'coordination.sqlite').exists():
        import capability_center
        capability_center.check_directory(Path(engine.data_dir),['KNOWLEDGE.RETRIEVE'])
    require(isinstance(body,dict),'请检查检索参数。')
    q=str(body.get('q') or body.get('query') or '').strip()
    system=str(body.get('system_name') or '').strip().casefold()
    product=str(body.get('product_version') or '').strip().casefold()
    try:
        day=date.fromisoformat(body['as_of']).isoformat() if body.get('as_of') else date.today().isoformat()
    except (TypeError,ValueError):
        raise ApiError(422,'INVALID_DATE','请检查业务日期。')
    matches=[]
    omitted=[]
    groups={}
    for e in candidates(engine,q):
        if body.get('kind') and e['kind']!=body['kind']:continue
        text=q.casefold()
        def hit(s):
            s=s.strip().casefold()
            if not s:return False
            if s.isascii():return re.search(r'(?<![a-z0-9_])'+re.escape(s)+r'(?![a-z0-9_])',text)
            return s in text
        label=next((s for s in labels(e) if hit(s)),None)
        if not label:continue
        reason=''
        if not valid(e,day):reason='不在有效期'
        elif system and e['system_name'] and system!=e['system_name'].casefold():reason='系统不同'
        elif product and e['product_version'] and product!=e['product_version'].casefold():reason='产品版本不同'
        if reason:
            omitted.append(dict(id=e['id'],name=e['preferred_name'],reason=reason))
            continue
        e['reason']='命中 '+label
        e['pending']=bool((not product and e['product_version']) or (not system and e['system_name']))
        if e['kind']=='relation' and not e['relation_spec']:e['pending']=True
        matches.append(e)
        groups.setdefault(identity(e),[]).append(e['id'])
    with closing(engine._conn()) as db:
        from knowledge_nodes import owners
        published=owners(db)
        for item in matches:
            if item['kind']=='term':
                refs=published.get((item['id'],str(item['version_no'])),[])
                if len(refs)==1:item['authority']=refs[0]
                else:
                    item['pending']=True
                    item['reason']+=' · 仅为资料，尚未唯一归入已发布知识模型'
            if needs_review(db,item):
                item['pending']=True
                item['reason']+=' · 原资料有新版，需复核'
    matches.sort(key=lambda x:(x['pending'],x['technical_name'].casefold()!=q.casefold(),
        x['preferred_name'].casefold()!=q.casefold(), x['reason']!='命中 '+x['technical_name'],
        x['reason']!='命中 '+x['preferred_name'],x['preferred_name'],x['id']))
    conflicts=[g for g in groups.values() if len(g)>1]
    status='有冲突' if conflicts else '待核实' if any(e['pending'] for e in matches) else '已命中' if matches else '无匹配'
    with closing(engine._conn()) as db,db:
        trace=engine._audit(db,'search','lookup',0,'search',dict(module=str(body.get('module','知识库'))[:64],status=status,
            hits=[[e['id'],e['version_no'],e['reason']] for e in matches]))
    return dict(status=status,query=q,entries=matches,count=len(matches),conflicts=conflicts,omitted=omitted,trace=trace)

def key(r):
    return (r.get('asset_type'),r.get('asset_id'),str(r.get('version','')))

def references(d):
    for item in d.get('references',[]):
        if isinstance(item,dict):yield item
    for c in d.get('concepts',[]):
        if isinstance(c,dict) and c.get('term_id'):
            yield dict(asset_type='entry',asset_id=c['term_id'],version=c.get('term_version',''),relation='mapsTo',concept=c.get('name'))

def links(db):
    for row in db.execute("SELECT id,name,version_no,state,definition FROM knowledge_model WHERE state IN ('草稿','已发布并启用')"):
        for r in references(json.loads(row[4])):
            yield dict(id=row[0],name=row[1],version=row[2],state=row[3],ref=r)

def assets(engine,compact=False):
    out=[]
    def add(asset_type,uid,version,name,**extra):
        out.append(dict(asset_type=asset_type,asset_id=uid,version=str(version),name=name,status=ACTIVE,**extra))
    with closing(engine._conn()) as db:
        edges=list(links(db))
        if compact:
            pins=list({edge['ref'].get('asset_id') for edge in edges if edge['ref'].get('asset_type')=='entry'})
            pool=[dict(row) for row in db.execute('SELECT id,version_no,preferred_name,kind,system_name,technical_name,valid_from,valid_to FROM knowledge_entry WHERE state=? AND id IN (SELECT value FROM json_each(?))',(ACTIVE,json.dumps(pins)))]
        else:pool=published_entries(engine)
    for e in pool:
        if valid(e,date.today().isoformat()):
            add('entry',e['id'],e['version_no'],e['preferred_name'],kind=e['kind'],system=e['system_name'],technical_name=e['technical_name'])
    with closing(engine._conn()) as db:
        for row in db.execute("SELECT id,version_no,name FROM knowledge_model WHERE state=?",(ACTIVE,)):
            add('knowledge',*row)
    if engine.store:
        import bridge8, models_engine
        cat=bridge8.catalog(engine.handler.objengine,engine.handler.bizengine)
        if cat['errors']:raise ApiError(503,'ASSET_UNAVAILABLE','对象目录读取不完整，请检查对象版本。')
        for kind,name in [('data','data'),('business','biz')]:
            for row in cat[name]:
                if row['active']:add(kind,row['id'],row['v'],row['name'])
        path=Path(engine.handler.model_db)
        if path.exists():
            with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True)) as db:
                state=models_engine.read_state(db)['state']
            for field,kind in [('models','business_model'),('metrics','metric')]:
                for row in state[field]:
                    if row[2]==1:
                        add(kind,row[15]['family'],row[8],row[0],version_id=row[15]['id'],title=row[15].get('title',''))
    active={key(a) for a in out}
    if engine.store:
        mappings={(t['id'],str(t['version'])) for t in engine.source_catalog()['tables'] if t['enabled']}
        active.update(('source',uid,v) for uid,v in mappings)
        with closing(engine._conn()) as db:
            for row in db.execute("SELECT id,name,version_no,state,definition FROM knowledge_model WHERE state IN ('草稿','已发布并启用')"):
                for m in json.loads(row[4]).get('mappings',[]):
                    if isinstance(m,dict) and m.get('table_id'):
                        ref=dict(asset_type='source',asset_id=m['table_id'],version=m['version'],name=m['table']+'.'+m['field'],concept=m['concept'],relation='mapsTo')
                        edges.append(dict(id=row[0],name=row[1],version=row[2],state=row[3],ref=ref))
    for edge in edges:
        edge['stale']=key(edge['ref']) not in active
    return dict(assets=out,links=edges,types=TYPES,relations=EDGES,cardinalities=CARDINALITIES)

def verify_refs(engine,d,uid):
    refs=list(references(d))
    if not refs:return
    cat=assets(engine)
    current={key(a):a for a in cat['assets']}
    for r in refs:
        require(isinstance(r.get('asset_type'),str) and isinstance(r.get('asset_id'),str),'引用信息不完整。')
        a=current.get(key(r))
        require(a and r.get('status',ACTIVE) in ('已发布',ACTIVE),'引用的资产或版本未生效，需重新选择。','INVALID_REFERENCE')
        require(a['asset_type']!='knowledge' or a['asset_id']!=uid,'知识模型不能引用自身。')
        require(r.get('relation','uses') in EDGES,'请选择引用类型。')
        if r.get('concept'):
            require(any(c.get('name')==r['concept'] for c in d['concepts'] if isinstance(c,dict)),'引用的概念不存在。')
        r.update(name=a['name'],status=ACTIVE)
        if r.get('guard_property'):
            require(a['asset_type']=='metric' and r.get('relation')=='constrainedBy'
                    and r.get('concept'),'指标结果约束需要选定概念和指标版本。')
            guard_definition(d,r)
            r['version_id']=a['version_id']
    for c in d['concepts']:
        if isinstance(c,dict) and c.get('term_id'):
            e=current['entry',c['term_id'],str(c['term_version'])]
            require(e.get('kind')=='term','概念只能绑定已发布的术语资料。')
            c['term_name']=e['name']
        elif isinstance(c,dict):
            c.pop('term_name',None)


def guard_definition(d,ref):
    def matches(x):
        return isinstance(x,dict) and x.get('concept')==ref['concept']
    props=[x for x in d['properties'] if matches(x) and x.get('name')==ref['guard_property']]
    require(len(props)==1 and props[0].get('type') in ('整数','小数','数量','金额')
            and not props[0].get('multiple') and str(props[0].get('unit') or '').strip(),
            '指标结果必须绑定有单位的单值数值属性。')
    rules=[x for x in d['constraints'] if matches(x) and x.get('property')==ref['guard_property']]
    require(all(x.get('kind') in ('范围','必填','说明') for x in rules),'指标结果仅支持必填和范围校验。')
    return props[0],rules

def metric_guards(engine,metrics,review=False):
    """Only explicit result bindings participate. Historical reads never call this."""
    from decimal import Decimal,InvalidOperation
    if not metrics:return
    targets={}
    legacy={}
    for item in metrics:
        if item.get('metric_family'):
            targets.setdefault(item['metric_family'],[]).append(item)
        elif item.get('metric_id'):
            legacy[item['metric_id']]=item
    guards={id(x):[] for x in metrics}
    if targets or legacy:
        with closing(engine._conn()) as db:
            rows=db.execute("""SELECT id,version_no,name,definition FROM knowledge_model
                            WHERE state=? AND EXISTS (SELECT 1 FROM json_each(definition,'$.references') r
                            WHERE (json_extract(r.value,'$.asset_id') IN (SELECT value FROM json_each(?))
                            OR json_extract(r.value,'$.version_id') IN (SELECT value FROM json_each(?)))
                            AND json_extract(r.value,'$.guard_property')<>'') ORDER BY id""",
                            (ACTIVE,json.dumps(list(targets)),json.dumps(list(legacy))))
            for uid,version,name,raw in rows:
                d=json.loads(raw)
                for ref in d['references']:
                    if not ref.get('guard_property'):continue
                    require(ref.get('version_id') not in legacy,'历史结果没有锁定该知识约束，请重新计算。','KNOWLEDGE_STALE')
                    if ref['asset_id'] not in targets:continue
                    prop,rules=guard_definition(d,ref)
                    label=name+' v'+str(version)+' · '+ref['concept']+'.'+prop['name']
                    for m in targets[ref['asset_id']]:
                        require(str(m['caliber_version'])==str(ref['version']) and m['metric_id']==ref['version_id'],
                                label+' 引用的指标版本已变化，请重新绑定。','KNOWLEDGE_STALE')
                        proof=dict(id=uid,version=version,property_id=prop['node_id'],binding_id=ref['node_id'],
                                   rule_ids=[x['node_id'] for x in rules if x['kind']!='说明'])
                        guards[id(m)].append(proof)
                        if review:
                            require(proof in m.get('knowledge_guards',[]),label+' 已变更，请重新计算。','KNOWLEDGE_STALE')
                        require(m['unit']==prop['unit'],label+' 与指标单位不一致。','KNOWLEDGE_LIMIT')
                        try:value=Decimal(str(m['value']))
                        except InvalidOperation:raise ApiError(422,'KNOWLEDGE_LIMIT',label+' 缺少有效数值。') from None
                        require(value.is_finite() and (prop['type']!='整数' or value==value.to_integral_value()),
                                label+' 不符合数值类型。','KNOWLEDGE_LIMIT')
                        for rule in rules:
                            if rule['kind']=='范围':
                                require(Decimal(str(rule['min']))<=value<=Decimal(str(rule['max'])),
                                        label+' 未满足范围约束「'+rule['name']+'」。','KNOWLEDGE_LIMIT')
    for m in metrics:
        if review:
            require(m.get('knowledge_guards',[])==guards[id(m)],'知识约束已变更，请重新计算。','KNOWLEDGE_STALE')
        else:m['knowledge_guards']=guards[id(m)]

VALUE_TYPES=('文本','整数','小数','金额','数量','日期','布尔')
RULE_TYPES=('说明','必填','唯一','范围','多值上限')
def structural_checks(d,names,errors):
    from graphlib import TopologicalSorter,CycleError
    def issue(path,message):
        errors.append(dict(path=path,message=message,severity='阻断'))
    edges=set()
    hierarchy=TopologicalSorter()
    for n,r in enumerate(d['relations'],1):
        if not isinstance(r,dict):continue
        a,p,b=(str(r.get(k,'')).strip() for k in ('subject','predicate','object'))
        if not p:issue(f'relations[{n}]','请填写关系名称。')
        if (a,p,b) in edges:issue(f'relations[{n}]','相同方向的关系重复，请保留一条。')
        edges.add((a,p,b))
        if p in ('broader','上位','属于上位'):hierarchy.add(a,b)
        if p in ('narrower','下位'):hierarchy.add(b,a)
    try:hierarchy.prepare()
    except CycleError as ex:issue('relations','分类存在循环，请调整方向。'+' → '.join(ex.args[1]))
    attrs={}
    for n,item in enumerate(d['properties'],1):
        path=f'properties[{n}]'
        if isinstance(item,str):item={'name':item}
        if not isinstance(item,dict):
            issue(path,'属性格式不正确。')
            continue
        name=str(item.get('name','')).strip()
        concept=str(item.get('concept',''))
        typ=item.get('type','文本')
        if not name or (concept,name) in attrs:issue(path,'请填写不重复的属性名称。')
        if concept and concept not in names:issue(path,'请重新选择所属概念。')
        if typ not in VALUE_TYPES:issue(path,'请选择属性值类型。')
        if typ in ('金额','数量') and not str(item.get('unit','')).strip():issue(path,'金额或数量属性需注明币种或单位。')
        if typ in ('布尔','日期','文本') and item.get('unit'):issue(path,'该类型不适用计量单位。')
        if not all(isinstance(item.get(k,False),bool) for k in ('multiple','required')):issue(path,'多值和必填必须使用开关。')
        attrs[concept,name]=item
    for n,item in enumerate(d['constraints'],1):
        path=f'constraints[{n}]'
        if isinstance(item,str):item={'name':item}
        if not isinstance(item,dict) or not str(item.get('name','')).strip():
            issue(path,'请填写约束说明。')
            continue
        typ=item.get('kind','说明')
        if typ not in RULE_TYPES:issue(path,'请选择约束类型。')
        if typ=='说明' and not item.get('property'):continue
        attr=attrs.get((str(item.get('concept','')),str(item.get('property',''))))
        if not attr:
            issue(path,'请重新选择受约束的属性。')
            continue
        if typ=='唯一' and attr.get('multiple'):issue(path,'多值属性不能直接作为唯一标识。')
        if typ=='多值上限' and (not attr.get('multiple') or not str(item.get('max','')).isdigit() or int(item['max'])<1):
            issue(path,'请选择多值属性，并填写正整数上限。')
        if typ=='范围':
            from decimal import Decimal,InvalidOperation
            try:
                lo,hi=Decimal(str(item['min'])),Decimal(str(item['max']))
                if attr.get('type') not in ('整数','小数','金额','数量') or not lo.is_finite() or not hi.is_finite() or lo>hi:raise ValueError
            except (KeyError,ValueError,InvalidOperation):
                issue(path,'范围需引用数值属性，且下限不能大于上限。')



def labels(e):
    out=[e['technical_name'],e['preferred_name'],*e['aliases']]
    if e['kind']=='relation':
        out.extend(x for pair in e['relation_spec'].get('pairs',[]) for x in pair)
    return list(dict.fromkeys(x for x in out if x.strip()))


def index_entry(db,e):
    # 第一段字符用于索引召回，最终仍需校验完整名称及英文边界。
    db.execute('DELETE FROM knowledge_label WHERE entry_id=?',(e['id'],))
    db.executemany('INSERT INTO knowledge_label VALUES(?,?,?)',
        [(key,e['id'],e['version_no']) for key in {s.strip().casefold()[:2] for s in labels(e)}])


def init_labels(engine,db):
    db.execute('CREATE TABLE IF NOT EXISTS knowledge_label(prefix TEXT,entry_id TEXT,version_no INTEGER, PRIMARY KEY(prefix,entry_id))')
    db.execute('CREATE INDEX IF NOT EXISTS kn_label_entry ON knowledge_label(entry_id,version_no)')
    for row in db.execute('SELECT * FROM knowledge_entry e WHERE state=? AND NOT EXISTS (SELECT 1 FROM knowledge_label l WHERE l.entry_id=e.id AND l.version_no=e.version_no)',(ACTIVE,)):
        index_entry(db,engine._entry(row))


def candidates(engine,q):
    text=q.casefold()
    keys=set(text)|{text[i:i+2] for i in range(len(text)-1)}
    with closing(engine._conn()) as db:
        sql="""SELECT e.* FROM knowledge_entry e JOIN (
            SELECT DISTINCT entry_id,version_no FROM knowledge_label
            WHERE prefix IN (SELECT value FROM json_each(?))
        ) AS l ON e.id=l.entry_id AND e.version_no=l.version_no WHERE e.state=?"""
        for row in db.execute(sql,(json.dumps(sorted(keys)),ACTIVE)):
            yield engine._entry(row)


def needs_review(db,e):
    # 资料有新版只触发影响分析，不能撤销仍在生效的知识。
    if e.get('state')==ACTIVE:return False
    for evidence in e.get('evidence',[]):
        s=evidence.get('source')
        if not s:continue
        current=db.execute('SELECT MAX(version) FROM knowledge_file WHERE id=?',(s['id'],)).fetchone()[0]
        if current!=s['version']:return True
    return False
