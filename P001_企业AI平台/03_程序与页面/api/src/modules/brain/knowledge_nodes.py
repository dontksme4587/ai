"""知识模型的稳定标识，旧版本只在读取时投影。"""
import capability_runtime as runtime
import json
import uuid
from collections import defaultdict
from datetime import date
from knowledge_support import require, ACTIVE, valid

KINDS = dict(systems='归属系统',concepts='概念', properties='属性', relations='关系', constraints='规则',
             mappings='映射', references='引用')
ROUTES = {'术语':'知识图谱','概念':'知识图谱','关系':'知识图谱','约束规则':'知识图谱','映射':'统一能力中心'}


def signature(kind,x):
    if kind=='systems':return (x.get('name'),)
    if kind=='relations':
        return (x.get('subject'),x.get('predicate'),x.get('object'))
    if kind=='concepts':
        return (x.get('name'),)
    if kind=='mappings':
        return (x.get('concept'),x.get('table_id'),x.get('field'))
    if kind=='references':
        return (x.get('concept'),x.get('asset_type'),x.get('asset_id'),x.get('relation'),x.get('guard_property'))
    return (x.get('concept'),x.get('name'),x.get('property'))


def target(kind,x):
    if kind=='concepts':return [x.get('name'),'概念','']
    if kind=='properties':return [x.get('concept',''),'属性',x.get('name')]
    if kind=='relations':return [x.get('subject'),'关系',x.get('predicate'),x.get('object')]


def legacy(uid,v,kind,i):
    return uuid.uuid5(uuid.NAMESPACE_URL,f'knowledge/{uid}/{v}/{kind}/{i}').hex


def identify(d,uid,v,previous=None):
    # 只接受来自上一版同类节点的 ID。新节点由服务端编号，不按同名猜配。
    used=set()
    for k in KINDS:
        rows=d.get(k,[])
        before={x['node_id']:x for x in previous.get(k,[]) if isinstance(x,dict)} if previous is not None else {}
        for i,x in enumerate(rows):
            if isinstance(x,str) and k in ('properties','constraints'):
                x=rows[i]=dict(name=x)
            if not isinstance(x,dict):continue
            nid=x.get('node_id')
            if previous is not None:
                require(all(isinstance(x.get(key,''),str) for key in ('name','concept','property','subject','predicate','object','term_id') if x.get(key) is not None),'请检查节点名称、关系和属性格式。')
            if previous is not None:
                if not previous:nid=None
                require(not nid or isinstance(nid,str) and nid in before,'节点编号不属于此模型的上一版本，请重新打开模型。')
                if k=='references' or k=='mappings':
                    if nid and signature(k,x)[1:]!=signature(k,before[nid])[1:]:nid=None
                nid=nid or uuid.uuid4().hex
            else:
                nid=nid or legacy(uid,v,k,i)
            require(nid not in used,'同一节点编号不能重复使用。')
            used.add(nid)
            x['node_id']=nid
            if k=='concepts':
                if x.get('term_id'):
                    old=before.get(nid,{})
                    if previous is not None:
                        x['term_node_id']=(old.get('term_node_id') if x['term_id']==old.get('term_id') else None) or uuid.uuid4().hex
                    else:x.setdefault('term_node_id',legacy(uid,v,'terms',i))
                else:x.pop('term_node_id',None)
    concepts={x['name']:x['node_id'] for x in d.get('concepts',[]) if isinstance(x,dict) and isinstance(x.get('name'),str)}
    attrs={(x.get('concept',''),x.get('name')):x['node_id'] for x in d.get('properties',[]) if isinstance(x,dict) and isinstance(x.get('name'),str) and isinstance(x.get('concept',''),str)}
    for k in KINDS:
        for x in d.get(k,[]):
            if not isinstance(x,dict):continue
            if k=='relations':
                for key in ('subject','object'):x[key+'_id']=concepts.get(str(x.get(key)))
            elif k not in ('concepts','systems'):
                x['concept_id']=concepts.get(str(x.get('concept')))
                if k=='constraints':x['property_id']=attrs.get((str(x.get('concept','')),str(x.get('property'))))
    return d


def nodes(d):
    from knowledge_creation import locals_for
    from hashlib import sha256
    for t in locals_for(d):
        yield dict(id='local-'+sha256(t[2].encode()).hexdigest(),kind=t[1],label=t[2],target=t)
    for k,title in KINDS.items():
        for x in d.get(k,[]):
            if not isinstance(x,dict):continue
            label=' · '.join(str(s) for s in signature(k,x) if s)
            if k=='mappings':label=' · '.join(str(x.get(t,'')) for t in ('concept','table','field'))
            if k=='references':label=x.get('name') or label
            yield dict(id=x['node_id'],kind=title,label=label,target=target(k,x))
            if k=='concepts' and x.get('term_node_id'):
                yield dict(id=x['term_node_id'],kind='术语',label=x['name']+' · 术语')


def normalize_sources(d):
    lookup=defaultdict(list)
    for n in nodes(d):
        if n.get('target'):lookup[tuple(n['target'])].append(n['id'])
    for src in d.get('sources',[]):
        ids=lookup[tuple(src['target'])]
        require(len(ids)==1,'依据无法唯一定位到模型节点，请核对重名或缺失目标。')
        src['node_id']=ids[0]


def owners(db,exclude=None):
    records={}
    for row in db.execute('SELECT id,version_no,definition FROM knowledge_model WHERE state=?',(ACTIVE,)):
        if row[0]==exclude:continue
        d=identify(json.loads(row[2]),row[0],row[1])
        for c in d.get('concepts',[]):
            if c.get('term_id'):
                key=(c['term_id'],str(c['term_version']))
                records.setdefault(key,[]).append(dict(model=row[0],version=row[1],node_id=c['term_node_id'],concept=c['name']))
    return records


def validate_terms(db,d,uid):
    published=owners(db,uid)
    claimed={key[0] for key in published}
    for c in d.get('concepts',[]):
        tid=c.get('term_id')
        if tid:
            require(tid not in claimed,'同一术语只能归一到一个发布概念。请引用已有知识模型或先处理原归属。')
            claimed.add(tid)


def approved_terms(engine):
    from contextlib import closing
    from knowledge_support import published_entries
    with closing(engine._conn()) as db:
        by_id=owners(db)
    from knowledge_support import needs_review
    with closing(engine._conn()) as db:
        for e in published_entries(engine):
            if e['kind']=='term' and valid(e,date.today().isoformat()) and not needs_review(db,e):
                match=by_id.get((e['id'],str(e['version_no'])),[])
                if len(match)==1:yield dict(e,authority=match[0])

@runtime.governed('KNOWLEDGE.RETRIEVE')
def route(engine,db,b):
    """按正式版本查询语义与映射依据，不执行源系统查询。"""
    from knowledge_parser import limit
    from knowledge_support import needs_review
    wanted=b.get('categories',list(ROUTES))
    require(isinstance(wanted,list) and wanted and all(isinstance(k,str) and k in ROUTES for k in wanted),'未知语义类别。')
    q=b.get('q','')
    require(isinstance(q,str) and q.strip(),'请输入术语或概念。')
    q=q.strip().casefold()
    matches=[]
    claims=owners(db)
    catalog=None
    for row in db.execute('SELECT * FROM knowledge_model WHERE state=? ORDER BY name,id',(ACTIVE,)):
        d=identify(json.loads(row['definition']),row['id'],row['version_no'])
        found=set()
        def add(k,node,label,status='已定位'):
            if k in wanted:
                matches.append(dict(category=k,provider=ROUTES[k],model=row['id'],rev=row['version_no'],
                                name=row['name'],node=node,label=label,status=status))
        for c in d.get('concepts',[]):
            if q in c['name'].casefold() or c['name'].casefold() in q:found.add(c['name'])
            if not c.get('term_id'):continue
            key=(c['term_id'],str(c['term_version']))
            if len(claims.get(key,[]))!=1:continue
            e=engine._entry(db.execute('SELECT * FROM knowledge_entry WHERE id=? AND version_no=? AND state=?',(*key,ACTIVE)).fetchone())
            if not e or not valid(e,date.today().isoformat()) or needs_review(db,e):continue
            labels=[e['preferred_name'],*e['aliases']]
            if any(s and (q in s.casefold() or s.casefold() in q) for s in labels):
                found.add(c['name'])
                add('术语',c['term_node_id'],e['preferred_name']+' → '+c['name'])
        for k,cat in [('concepts','概念'),('properties','概念'),('relations','关系'),('constraints','约束规则'),('mappings','映射'),('references','映射')]:
            for x in d.get(k,[]):
                label=' · '.join(str(i) for i in signature(k,x) if i)
                if k=='relations':label+=' · '+str(x.get('cardinality',''))
                if k=='constraints':label+=' · '+str(x.get('kind',''))
                if k=='mappings':label=' · '.join(str(x.get(t,'')) for t in ('concept','system','table','field','version'))
                if k=='references':
                    if x.get('asset_type') not in ('metric','data','business','business_model'):continue
                    label=' · '.join(str(x.get(t,'')) for t in ('concept','name','version'))
                if not (q in label.casefold() or any(x.get(key) in found for key in ('subject','object','concept','name'))):continue
                status='已定位'
                if k=='mappings':
                    if catalog is None:catalog=engine.source_catalog()['tables']
                    ok=any(t['id']==x.get('table_id') and t['enabled'] and t['version']==x.get('version')
                           and any(f['technical_name']==x['field'] for f in t['fields']) for t in catalog)
                    status='映射有效 · 未执行' if ok else '映射需复核'
                elif k=='references':status='锁定引用 · 未执行'
                add(cat,x['node_id'],label,status)
    size=limit('document_page')
    page=b.get('page',0)
    require(type(page)==int and page>=0,'请检查页码。')
    trace=engine._audit(db,'semantic','route',0,'resolve',dict(categories=wanted,count=len(matches),
             versions=sorted({(x['model'],x['rev']) for x in matches})))
    return dict(items=matches[page*size:(page+1)*size],total=len(matches),page=page,size=size,trace=trace,routes=ROUTES)
