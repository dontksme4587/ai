"""知识目录窗口查询及按发布版本读取的局部图谱。"""
from contextlib import closing
from datetime import date
import json

from knowledge_support import ACTIVE, require
from knowledge_parser import limit

FACETS=('system_name','module','domain','state','kind')
GROUPS=('system_name','module','domain')
LATEST='x.version_no=(SELECT MAX(y.version_no) FROM knowledge_entry y WHERE y.id=x.id)'
LIVE="x.state=? AND (coalesce(x.valid_from,'')='' OR x.valid_from<=?) AND (coalesce(x.valid_to,'')='' OR x.valid_to>=?)"


def live():
    day=date.today().isoformat()
    return [ACTIVE,day,day]


def init(db):
    db.executescript("""
    CREATE INDEX IF NOT EXISTS kn_active_scope ON knowledge_entry(state,system_name,module,domain,kind);
    CREATE INDEX IF NOT EXISTS kn_updated ON knowledge_entry(updated_at DESC,id);
    CREATE INDEX IF NOT EXISTS kn_model_updated ON knowledge_model(updated_at DESC,id);
    """)


def window(body,size):
    page=body.get('page',0)
    require(type(page) is int and 0<=page<=2147483647,'请检查页码。')
    return page,size,page*size


def query(body):
    q=body.get('q','')
    require(isinstance(q,str),'搜索条件必须为文字。')
    return q.strip()


def page_rows(db,body,sql,args,order,size):
    page,size,_=window(body,size)
    count=db.execute('SELECT COUNT(*) FROM ('+sql+')',args).fetchone()[0]
    page=min(page,max(0,(count-1)//size))
    rows=db.execute(sql+' ORDER BY '+order+' LIMIT ? OFFSET ?',args+[size,page*size])
    return dict(total=count,size=size,page=page,items=[dict(r) for r in rows])


def entry_generation(entry):
    origin=entry.get('origin')
    if origin in ('导入','确定性工具生成'):
        entry['generation']='确定性工具生成'
        aliases=entry.get('aliases') or []
        if origin=='导入' and aliases and aliases[-1] in ('大模型解析','确定性工具生成','确定性','待确认'):
            entry['aliases']=aliases[:-1]
    elif origin=='大模型解析':
        entry['generation']='大模型解析'
    else:
        entry['generation']=None
    return entry


def entries(db,body):
    q=query(body)
    filters=body.get('filters',{})
    require(isinstance(filters,dict) and all(k in FACETS and isinstance(v,str) for k,v in filters.items()),'请核对筛选条件。')
    if body.get('publication')=='published':
        clauses=["x.state=?"]
    elif body.get('publication')=='pending':
        clauses=[LATEST,"x.state IN ('草稿','已停用','已驳回','待审核')"]
    else:
        clauses=[LATEST]
    args=[ACTIVE] if body.get('publication')=='published' else []
    for k,v in filters.items():
        if k=='state' and body.get('publication') in ('published','pending'):continue
        if v:
            clauses.append('x.'+k+'=?')
            args.append(v)
    if q:
        clauses.append("instr(lower(x.preferred_name||' '||x.technical_name||' '||x.aliases||' '||x.definition),lower(?))>0")
        args.append(q)
    cols='x.id,x.origin,x.preferred_name,x.technical_name,x.aliases,x.system_name,x.module,x.domain,x.version_no,x.state,x.kind,x.definition,x.evidence,x.updated_at'
    result=page_rows(db,body,'SELECT '+cols+' FROM knowledge_entry x WHERE '+' AND '.join(clauses),args,
                     'x.updated_at DESC,x.id',limit('document_page'))

    # 文件的管理归属独立于条目里的技术适用系统。按证据版本批量读取，不改已发布定义。
    entries={(r['id'],r['version_no']):r for r in result['items']}
    for r in entries.values():
        r['systems']=[]
        try:r['evidence']=json.loads(r.get('evidence') or '[]')
        except (TypeError,ValueError):r['evidence']=[]
        try:r['aliases']=json.loads(r.get('aliases') or '[]')
        except (TypeError,ValueError):r['aliases']=[]
        entry_generation(r)
    if entries:
        for row in db.execute("""SELECT DISTINCT e.id,e.version_no,s.id,s.name
          FROM json_each(?) k JOIN knowledge_entry e
          ON e.id=json_extract(k.value,'$[0]') AND e.version_no=json_extract(k.value,'$[1]')
          JOIN json_each(e.evidence) ev JOIN knowledge_owner o
          ON o.id=json_extract(ev.value,'$.source.id') AND o.version=json_extract(ev.value,'$.source.version')
          JOIN knowledge_system s ON s.id=o.system_id ORDER BY s.name""",(json.dumps(list(entries)),)):
            entries[row[0],row[1]]['systems'].append(dict(id=row[2],name=row[3]))
    return result


def models(db,body,active=False):
    from semantic_sections import KINDS
    args=[ACTIVE] if active else []
    clause='x.state=?' if active else 'x.version_no=(SELECT MAX(y.version_no) FROM knowledge_model y WHERE y.id=x.id)'
    if query(body):
        clause+=" AND instr(lower(x.name||' '||x.domain||' '||x.definition),lower(?))>0"
        args.append(query(body))
    sql="""SELECT x.id,x.name,x.version_no,x.domain,x.state,x.published_at,x.definition,
        json_array_length(x.definition,'$.concepts') concepts,json_array_length(x.definition,'$.relations') relations,
        json_array_length(x.definition,'$.properties') properties,json_array_length(x.definition,'$.constraints') constraints,
        json_array_length(x.definition,'$.mappings') mappings FROM knowledge_model x WHERE """+clause
    result=page_rows(db,body,sql,args,'x.updated_at DESC,x.id',limit('document_page'))
    for r in result['items']:
        r['counts']={k:r.pop(k) for k in ('concepts','relations','properties','constraints','mappings')}
        d=json.loads(r.pop('definition'))
        spec=d.get('semantics',{})
        counts=dict(zip(KINDS,[sum(1 for c in d.get('concepts',[]) if isinstance(c,dict) and c.get('term_id')),
            *[r['counts'][key] or 0 for key in ('concepts','mappings','relations','constraints')]]))
        for k,part in spec.items():
            counts[k]+=len(part.get('local',[]))+sum(1 for link in part.get('links',[]) if not link.get('bind'))
        r['sections']=counts
        r['cross_refs']=sum(len(part.get('links',[])) for part in spec.values())+len(d.get('references',[]))
    return result


def hierarchy(db,body):
    path=body.get('path',[])
    require(isinstance(path,list) and len(path)<=len(GROUPS) and all(isinstance(s,str) for s in path),'目录层级无效。')
    args=live()+path
    clause=LIVE+''.join(' AND x.'+k+'=?' for k in GROUPS[:len(path)])
    if query(body):
        clause+=" AND instr(lower(x.preferred_name||' '||x.technical_name||' '||x.aliases),lower(?))>0"
        args.append(query(body))
    if len(path)==len(GROUPS):
        sql='SELECT x.id,x.version_no,x.preferred_name,x.technical_name FROM knowledge_entry x WHERE '+clause
        return page_rows(db,body,sql,args,'x.preferred_name,x.id',limit('graph_page'))
    group=GROUPS[len(path)]
    sql='SELECT x.'+group+' AS name,COUNT(*) AS count FROM knowledge_entry x WHERE '+clause+' GROUP BY x.'+group
    return page_rows(db,body,sql,args,'count DESC,name',limit('graph_page'))


def asset_page(db,body):
    args=live()
    sql='SELECT x.id AS asset_id,x.version_no AS version,x.preferred_name AS name,x.kind,x.system_name AS system,x.technical_name FROM knowledge_entry x WHERE '+LIVE
    if query(body):
        sql+=" AND instr(lower(x.preferred_name||' '||x.aliases||' '||x.technical_name),lower(?))>0"
        args.append(query(body))
    result=page_rows(db,body,sql,args,'x.preferred_name,x.id',limit('document_page'))
    for r in result['items']:r.update(asset_type='entry',status=ACTIVE,version=str(r['version']))
    return result


def graph(db,body):
    uid,v=body.get('id'),body.get('version')
    require(isinstance(uid,str) and type(v) is int,'请选择知识模型版本。')
    meta=db.execute("""SELECT id,name,version_no,domain,state,published_at,
        json_array_length(definition,'$.concepts') AS nodes,json_array_length(definition,'$.relations') AS edges
        FROM knowledge_model WHERE id=? AND version_no=? AND published_at IS NOT NULL""",(uid,v)).fetchone()
    require(meta,'只可查看已发布的知识模型版本。')
    size=limit('graph_page')
    if body.get('search'):
        sql="""SELECT j.key AS idx,json_extract(j.value,'$.name') AS name FROM knowledge_model m,
             json_each(m.definition,'$.concepts') j WHERE m.id=? AND m.version_no=?
             AND instr(lower(json_extract(j.value,'$.name')),lower(?))>0"""
        return page_rows(db,body,sql,[uid,v,query(body)],'idx',size)
    # SQLite 内部展开锁定的结构，浏览器只收到本页邻居和所属属性。
    model=dict(meta)
    node=body.get('node')
    direction=body.get('direction','both')
    require(direction in ('in','out','both'),'请选择关系方向。')
    require(node is None or isinstance(node,str),'起点无效。')
    if not node:
        node=db.execute("""SELECT coalesce(json_extract(definition,'$.relations[0].subject'),
          json_extract(definition,'$.concepts[0].name')) FROM knowledge_model WHERE id=? AND version_no=?""",(uid,v)).fetchone()[0]
    whole=meta['nodes']<=size and meta['edges']<=size
    match={'out':"json_extract(j.value,'$.subject')=:node",'in':"json_extract(j.value,'$.object')=:node"}
    where=' OR '.join(match.values()) if direction=='both' else match[direction]
    if whole and direction=='both':where='1'
    page,size,offset=window(body,size)
    sql=" FROM knowledge_model m,json_each(m.definition,'$.relations') j WHERE m.id=:id AND m.version_no=:v AND ("+where+")"
    args=dict(id=uid,v=v,node=node,size=size,offset=offset)
    count=db.execute('SELECT COUNT(*)'+sql,args).fetchone()[0]
    require(not offset or offset<count,'关系页超出范围。')
    edges=[json.loads(r[0]) for r in db.execute('SELECT j.value'+sql+' ORDER BY j.key LIMIT :size OFFSET :offset',args)]
    names={node}
    for edge in edges:names.update((edge['subject'],edge['object']))
    definition=dict(relations=edges)
    for field in ('concepts','properties','constraints','references','mappings','sources'):
        key={'concepts':'$.name','sources':'$.target[0]'}.get(field,'$.concept')
        cond=""" AND (j.type!='object' OR coalesce(json_extract(j.value,?),'') IN
                      (SELECT value FROM json_each(?)))"""
        params=[uid,v]
        if whole and direction=='both':
            cond=''
        else:params.extend([key,json.dumps([*names,''])])
        sql=f"""SELECT j.type,j.value FROM knowledge_model m,json_each(m.definition,'$.{field}') j
                WHERE m.id=? AND m.version_no=?"""+cond+' ORDER BY j.key'
        definition[field]=[json.loads(r[1]) if r[0]=='object' else r[1] for r in db.execute(sql,params)]
    require(any(c['name']==node for c in definition['concepts']),'该版本没有此概念。')
    info=db.execute("SELECT json_extract(definition,'$.evidence'),json_extract(definition,'$.change_note') FROM knowledge_model WHERE id=? AND version_no=?",(uid,v)).fetchone()
    definition.update(evidence=info[0],change_note=info[1])
    model.update(definition=definition,center=node,page=page,size=size,total=count,whole=whole and direction=='both',direction=direction)
    return model


def service(engine,action,body):
    require(isinstance(body,dict),'目录参数错误。')
    with closing(engine._conn()) as db:
        db.execute('BEGIN')
        if action=='entries':return entries(db,body)
        if action=='models':return models(db,body,body.get('active') is True)
        if action=='tree':return hierarchy(db,body)
        if action=='assets':return asset_page(db,body)
        if action=='graph':return graph(db,body)
        if action=='facets':
            return {k:[r[0] for r in db.execute(f"SELECT DISTINCT x.{k} FROM knowledge_entry x WHERE {LATEST} AND x.{k}!='' ORDER BY x.{k}")] for k in FACETS}
        require(False,'未知目录操作。')
