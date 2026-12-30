"""Read native definitions as five sections. References never become executable instructions."""
from contextlib import closing
from pathlib import Path
import hashlib
import json
import sqlite3
from knowledge_support import require, precheck, ACTIVE

KINDS = ('术语', '概念', '映射', '关系', '约束规则')
K, B = '知识模型', '业务模型'


def object_index(engine):
    """Version-specific metadata only. Never ask the bridge for business rows."""
    h = getattr(engine,'handler',None)
    if not getattr(h,'bizengine',None) or not getattr(h,'objengine',None):
        return None
    from bridge8 import catalog
    cat=catalog(h.objengine,h.bizengine,include_rows=False)
    return ({f"{o['name']} · v{o['v']} · {o['id']}":o for o in cat['biz']},
            {(o['id'],o['v']):o for o in cat['data']})


def native(kind, data, index=None):
    result = {k: [] for k in KINDS}

    def add(group, text, key=None):
        if not text:
            return
        token = key or hashlib.sha256(text.encode()).hexdigest()
        item = dict(key=token, label=text)
        if not any(i['key']==token and i['label']==text for i in result[group]):
            result[group].append(item)

    if kind == K:
        for x in data.get('concepts', []):
            if not isinstance(x, dict):
                continue
            if x.get('term_id'):
                add('术语', x.get('term_name') or x.get('name'), x.get('term_node_id'))
            add('概念', ' · '.join(filter(None, [x.get('name'), x.get('granularity')])), x.get('node_id'))
        for field, group, keys in [
            ('mappings', '映射', ('concept','system','table','field')),
            ('relations', '关系', ('subject','predicate','object','cardinality')),
            ('constraints', '约束规则', ('concept','name','property','kind','operator','value','min','max'))
        ]:
            for x in data.get(field, []):
                if isinstance(x, dict):
                    add(group, ' · '.join(str(x[k]) for k in keys if x.get(k) not in (None,'')), x.get('node_id'))
                elif isinstance(x, str):
                    add(group, x)
    else:
        nodes = data.get('nodes', [])
        names = []
        for n in nodes:
            name = n.get('name','')
            title = name.split(' · v')[0]
            role = n.get('type','')
            names.append(title + ' · ' + role)
            add('术语', title)
            add('概念', names[-1])
            add('映射', names[-1] + ' → ' + name)
            obj=(index or ({},{}))[0].get(name)
            if index and not obj:
                result['映射'][-1]['unavailable']=True
            if obj:
                if not obj['active']:
                    result['映射'][-1]['unavailable']=True
                for oid,version,attr,prop in obj.get('refs',[]):
                    source=index[1].get((oid,version))
                    if not source:
                        add('映射',f"{names[-1]}.{prop} → {oid} v{version}.{attr}")
                        result['映射'][-1]['unavailable']=True
                        continue
                    for f in source.get('fields',[]):
                        if f.get('name')!=attr or not f.get('field'):
                            continue
                        text=f"{names[-1]}.{prop} → {source['name']} v{version}.{attr} → {f.get('table')}.{f['field']}"
                        key=hashlib.sha256(json.dumps([name,role,oid,version,attr,prop,f.get('table_id'),f['field']],ensure_ascii=False).encode()).hexdigest()
                        add('映射',text,key)
                        item=next(x for x in result['映射'] if x['key']==key)
                        item['unavailable']=not (obj['active'] and source['active'] and f.get('status')=='有效')
        for e in data.get('edges', []):
            a,b = e.get('a'),e.get('b')
            require(all(type(i) is int and 0 <= i < len(nodes) for i in (a,b)), '请核对关系端点。')
            label = ' → '.join([names[a],e.get('label',''),names[b]])
            add('关系', label)
            if e.get('keys'):
                add('映射', label+' · '+' 且 '.join(' = '.join(map(str,p)) for p in e['keys']))
            for c in e.get('conditions',[]):
                add('约束规则', label+' · '+' '.join(map(str,c)))
            if e.get('card'):
                add('约束规则', label+' · '+str(e['card']))
    return result


def sections(kind, data, spec, index=None):
    require(isinstance(spec,dict) and set(spec)<=set(KINDS),'语义区块无效。')
    precheck(spec)
    groups = native(kind,data,index)
    out = {}
    for k, items in groups.items():
        part = spec.get(k,{})
        require(isinstance(part,dict) and set(part)<={'empty','links','local'},'请核对'+k+'区块。')
        empty = part.get('empty','未定义')
        links, local = part.get('links',[]), part.get('local',[])
        require(empty in ('未定义','暂不适用') and isinstance(links,list) and isinstance(local,list),'请核对区块状态。')
        for text in local:
            require(isinstance(text,str) and text.strip() and len(text)<=500,'请核对本地语义说明。')
            require(not any(i['label']==text for i in items),'同一区块的定义重复，请直接复用。')
            items.append(dict(key='local-'+hashlib.sha256(text.encode()).hexdigest(),label=text,manual=True))
        require(len({i['key'] for i in items})==len(items),'同一区块的条目标识重复。')
        require(empty!='暂不适用' or not (items or links),k+'已有内容，不能标为暂不适用。')
        out[k]=dict(items=items,links=links,status='已定义' if items or links else empty)
    return out


def sources(engine, target, history=False):
    if target == B:
        with closing(engine._conn()) as db:
            for uid,v,name,state,raw in db.execute('SELECT id,version_no,name,state,definition FROM knowledge_model WHERE published_at IS NOT NULL'):
                if history or state==ACTIVE:
                    d=json.loads(raw)
                    yield K,uid,v,name,state==ACTIVE,d,d.get('semantics',{})
    else:
        path=Path(engine.handler.model_db)
        if path.exists():
            with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True)) as db:
                if not db.execute("SELECT 1 FROM sqlite_master WHERE name='biz_versions'").fetchone():
                    return
                for raw, in db.execute('SELECT payload FROM biz_versions WHERE published_at IS NOT NULL'):
                    r=json.loads(raw)
                    if history or r[2]==1:
                        yield B,r[15]['family'],r[8],r[0],r[2]==1,r[9],r[15].get('semantics',{})


def catalog(engine, target, history=False):
    index=object_index(engine) if target==K else None
    for kind,uid,v,name,active,data,spec in sources(engine,target,history):
        for group,part in sections(kind,data,spec,index).items():
            bound={l.get('bind') for l in part['links']}
            for x in part['items']:
                if x['key'] not in bound:
                    yield dict(group=group,model=name,active=active and not x.get('unavailable'),label=x['label'],
                               ref=dict(kind=kind,id=uid,version=v,key=x['key']))


def validate(engine, kind, data, spec):
    groups=sections(kind,data,spec,object_index(engine) if kind==B else None)
    if not any(p['links'] for p in groups.values()):
        return
    choices=list(catalog(engine,kind))
    for k,p in groups.items():
        used=set()
        for link in p['links']:
            require(isinstance(link,dict) and set(link)<={'ref','note','bind'},'语义引用格式错误。')
            ref=link.get('ref')
            require(isinstance(ref,dict) and type(ref.get('version')) is int,'引用需要明确版本。')
            hits=[x for x in choices if x['group']==k and x['ref']==ref]
            require(len(hits)==1,k+'引用不可用、版本已变化或不唯一。请重新选择，不自动换版。')
            bind=link.get('bind','')
            require(isinstance(bind,str) and (not bind or any(i['key']==bind for i in p['items'])),k+'对应的本地条目已变化，请重新关联。')
            note=link.get('note','')
            require(isinstance(note,str) and len(note)<=500,'补充说明限 500 字。')
            identity=json.dumps([ref,bind],sort_keys=True)
            require(identity not in used and (not bind or bind not in used),'重复引用或本地条目已绑定。')
            used.add(identity)
            if bind:
                used.add(bind)


def preview(engine, body):
    require(isinstance(body,dict),'请选择模型。')
    kind=body.get('kind')
    require(kind in (K,B) and isinstance(body.get('data'),dict),'请选择模型。')
    try:
        groups=sections(kind,body['data'],{},object_index(engine) if kind==B else None)
    except (KeyError,AttributeError,TypeError,ValueError):
        require(False,'模型结构不完整，请先核对条目和关系。')
    users=[]
    for source,uid,v,name,active,_,spec in sources(engine,kind):
        for group,part in spec.items():
            for link in part.get('links',[]):
                ref=link['ref']
                if ref['id']==body.get('id') and ref['kind']==kind:
                    users.append(dict(kind=source,id=uid,version=v,model=name,group=group,locked=ref['version'],key=ref['key']))
    incoming=[]
    if kind==K and body.get('atlas') and body.get('id'):
        from knowledge_support import links
        with closing(engine._conn()) as db:
            for row in links(db):
                ref=row['ref']
                if row['state']==ACTIVE and ref.get('asset_type')=='knowledge' and ref.get('asset_id')==body['id']:
                    incoming.append(dict(id=row['id'],version=row['version'],model=row['name'],
                                         locked=ref.get('version'),concept=ref.get('concept','')))
    return dict(groups=groups,choices=list(catalog(engine,kind,True)),users=users,incoming=incoming)


def published(engine,kind,uid,version):
    """Resolve one pinned published version without upgrading or running its rules."""
    require(kind in (K,B) and version.isdecimal(),'请提供模型类别和版本。')
    other = B if kind==K else K
    matches=[x for x in sources(engine,other,True) if x[1]==uid and x[2]==int(version)]
    require(len(matches)==1,'未找到唯一的已发布模型版本。')
    _,_,_,name,active,data,spec=matches[0]
    groups=sections(kind,data,spec,object_index(engine) if kind==B else None)
    choices=list(catalog(engine,kind,True)) if any(p['links'] for p in groups.values()) else []
    review=not active
    for group,part in groups.items():
        part['resolved']=[]
        for link in part['links']:
            found=[x for x in choices if x['ref']==link['ref'] and x['group']==group]
            target=found[0] if len(found)==1 else None
            attached=not link.get('bind') or any(i['key']==link['bind'] for i in part['items'])
            ok=bool(target and target['active'] and attached)
            part['resolved'].append(dict(source=target,status='有效' if ok else '需复核'))
            review=review or not ok
        review=review or any(x.get('unavailable') for x in part['items'])
    return dict(kind=kind,id=uid,version=int(version),name=name,groups=groups,review=review)
