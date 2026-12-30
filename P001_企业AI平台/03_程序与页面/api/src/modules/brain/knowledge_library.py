"""资料组织、内容连线和跨图证据。工作原件和冻结模型不做就地改写。"""
from contextlib import closing
import json
import re
import knowledge_support as ks
import knowledge_documents as docs
import knowledge_nodes as sem
from knowledge_support import require
from knowledge_pages import page_rows,query

GROUPS={'folder':'文件夹','tag':'标签','topic':'主题'}
LINKS={'citation':'内容引用','attachment':'附件关联'}
TYPES={'definition':'定义出处','evidence':'证据','rule':'规则依据','mapping_note':'映射说明','case':'案例'}
LATEST='f.version=(SELECT max(v.version) FROM knowledge_file v WHERE v.id=f.id) AND NOT EXISTS (SELECT 1 FROM knowledge_trash t WHERE t.id=f.id)'


def init(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS knowledge_grouping(
      id TEXT PRIMARY KEY,kind TEXT NOT NULL,name TEXT NOT NULL,parent TEXT NOT NULL,
      UNIQUE(kind,parent,name COLLATE NOCASE));
    CREATE TABLE IF NOT EXISTS knowledge_file_label(id TEXT PRIMARY KEY,label TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS knowledge_membership(
      file TEXT NOT NULL,group_id TEXT NOT NULL REFERENCES knowledge_grouping(id),PRIMARY KEY(file,group_id));
    CREATE INDEX IF NOT EXISTS kn_members ON knowledge_membership(group_id,file);
    CREATE TABLE IF NOT EXISTS knowledge_content_link(
      id TEXT PRIMARY KEY,src TEXT NOT NULL,dst TEXT NOT NULL,kind TEXT NOT NULL,note TEXT NOT NULL,
      UNIQUE(src,dst,kind));
    CREATE TABLE IF NOT EXISTS knowledge_binding(
      id TEXT PRIMARY KEY,asset TEXT NOT NULL,version INTEGER NOT NULL,part INTEGER NOT NULL,
      model TEXT NOT NULL,rev INTEGER NOT NULL,node TEXT NOT NULL,kind TEXT NOT NULL,
      actor TEXT NOT NULL,created TEXT NOT NULL,ended TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS kn_distinct_bind ON knowledge_binding(
      asset,version,part,model,rev,node,kind) WHERE ended IS NULL;
    CREATE INDEX IF NOT EXISTS kn_bound_node ON knowledge_binding(model,rev,node);
    """)
    if db.execute("SELECT sqlite_compileoption_used('ENABLE_FTS5')").fetchone()[0]:
        # Stable chunk coordinates survive SQLite VACUUM. Do not index preview content.
        db.execute('BEGIN IMMEDIATE')
        first=not db.execute("SELECT 1 FROM sqlite_master WHERE name='knowledge_fts'").fetchone()
        db.execute("""CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_fts USING fts5(
            id UNINDEXED, version UNINDEXED, n UNINDEXED, content, location, tokenize='trigram')""")
        if first:
            db.execute('INSERT INTO knowledge_fts SELECT id,version,n,content,location FROM knowledge_block')
        db.execute("""CREATE TRIGGER IF NOT EXISTS knowledge_index_insert AFTER INSERT ON knowledge_block
            BEGIN INSERT INTO knowledge_fts VALUES(new.id,new.version,new.n,new.content,new.location); END""")
        db.execute("""CREATE TRIGGER IF NOT EXISTS knowledge_index_delete AFTER DELETE ON knowledge_block
            BEGIN DELETE FROM knowledge_fts WHERE id=old.id AND version=old.version AND n=old.n; END""")
        db.commit()


def name(body,key='name'):
    value=body.get(key)
    require(isinstance(value,str) and value.strip(),'请填写名称或依据。')
    ks.precheck(value)
    return value.strip()


def groups(db):
    data={r['id']:dict(r) for r in db.execute('SELECT * FROM knowledge_grouping ORDER BY name')}
    for g in data.values():
        path=[g['name']]
        p=g['parent']
        while p:
            require(p in data and len(path)<=len(data),'目录层级异常。')
            path.insert(0,data[p]['name'])
            p=data[p]['parent']
        g['path']=' / '.join(path)
    return data


def file_version(db,uid):
    from knowledge_documents import available
    require(isinstance(uid,str),'请选择资料。')
    available(db,uid)
    v=db.execute('SELECT max(version) FROM knowledge_file WHERE id=?',(uid,)).fetchone()[0]
    require(v,'资料不可用。')
    return v


def group_edit(db,b,all_groups):
    from knowledge import new_id
    uid=b.get('id','')
    kind=b.get('kind')
    require(isinstance(kind,str) and isinstance(uid,str) and kind in GROUPS and (not uid or all_groups.get(uid,{}).get('kind')==kind),'请选择已有分类。')
    title=name(b)
    parent=b.get('parent','')
    require(isinstance(parent,str),'请检查上级目录。')
    if parent:
        require(kind=='folder' and all_groups.get(parent,{}).get('kind')=='folder','请选择有效父目录。')
        p=parent
        while p:
            require(p!=uid,'文件夹不能移到自身或子目录。')
            p=all_groups[p]['parent']
    require(not db.execute('SELECT 1 FROM knowledge_grouping WHERE kind=? AND parent=? AND name=? COLLATE NOCASE AND id<>?',
                           (kind,parent,title,uid)).fetchone(),'此名称已存在。')
    if uid:db.execute('UPDATE knowledge_grouping SET name=?,parent=? WHERE id=?',(title,parent,uid))
    else:
        uid=new_id('group')
        db.execute('INSERT INTO knowledge_grouping VALUES(?,?,?,?)',(uid,kind,title,parent))
    return uid


def organize(db,b,g):
    uid,v=docs.ref(b)
    require(file_version(db,uid)==v,'资料已换版，请刷新。')
    tags=b.get('groups')
    require(isinstance(tags,list) and all(isinstance(k,str) and k in g for k in tags),'请核对分类。')
    require(sum(g[k]['kind']=='folder' for k in set(tags))<=1,'一份文件只能属于一个目录。')
    title=name(b)
    require(not any(c in title for c in '/\\\r\n'),'显示名称不能包含路径。')
    db.execute('INSERT OR REPLACE INTO knowledge_file_label VALUES(?,?)',(uid,title))
    db.execute('DELETE FROM knowledge_membership WHERE file=?',(uid,))
    db.executemany('INSERT INTO knowledge_membership VALUES(?,?)',[(uid,k) for k in set(tags)])
    return uid


def listing(db,b,g):
    scope=b.get('scope','')
    text=query(b)
    sql="""SELECT f.id,f.version,f.name AS original,coalesce(l.label,f.name) AS name,f.count,f.created,
       (SELECT substr(content,1,120) FROM knowledge_block WHERE id=f.id AND version=f.version ORDER BY n LIMIT 1) summary
       FROM knowledge_file f LEFT JOIN knowledge_file_label l ON l.id=f.id WHERE """+LATEST
    args=[]
    require(isinstance(scope,str),'请检查检索范围。')
    if b.get('systemId'):
        sql+=' AND EXISTS(SELECT 1 FROM knowledge_owner o WHERE o.id=f.id AND o.version=f.version AND o.system_id=?)'
        args.append(b['systemId'])
    if scope=='loose':
        sql+=" AND NOT EXISTS(SELECT 1 FROM knowledge_membership m JOIN knowledge_grouping g ON m.group_id=g.id WHERE m.file=f.id AND g.kind='folder')"
    elif scope:
        require(scope in g,'分类不存在。')
        sql+=''' AND f.id IN (WITH RECURSIVE sub(id) AS (SELECT ? UNION SELECT g.id FROM knowledge_grouping g JOIN sub ON g.parent=sub.id)
          SELECT file FROM knowledge_membership WHERE group_id IN sub)'''
        args.append(scope)
    if text:
        sql+=""" AND (instr(lower(coalesce(l.label,'')||' '||f.name),lower(?)) OR EXISTS(
          SELECT 1 FROM knowledge_block p WHERE p.id=f.id AND p.version=f.version AND instr(lower(p.content),lower(?)))
          OR EXISTS(SELECT 1 FROM knowledge_membership m JOIN knowledge_grouping g ON m.group_id=g.id
                    WHERE m.file=f.id AND instr(lower(g.name),lower(?))))"""
        args.extend([text]*3)
    if b.get('focus'):
        sql+=' AND f.id=?'
        args.append(b['focus'])
    r=page_rows(db,b,sql,args,'f.created DESC,f.id',docs.limit('document_page'))
    files={x['id']:x for x in r['items']}
    for x in files.values():x.update(groups=[],links=[],sources=[],systems=docs.owners(db,x['id'],x['version']))
    ids=json.dumps(list(files))
    for row in db.execute('SELECT file,group_id FROM knowledge_membership WHERE file IN (SELECT value FROM json_each(?))',(ids,)):
        files[row[0]]['groups'].append(row[1])
    for row in db.execute("""SELECT x.*,coalesce(l.label,f.name) other_name FROM knowledge_content_link x
        JOIN knowledge_file f ON f.id=x.dst LEFT JOIN knowledge_file_label l ON l.id=f.id
        WHERE x.src IN (SELECT value FROM json_each(?)) AND """+LATEST,(ids,)):
        files[row['src']]['links'].append(dict(row))
    for row in db.execute("""SELECT asset,actor,kind FROM knowledge_binding WHERE ended IS NULL AND asset IN (SELECT value FROM json_each(?))""",(ids,)):
        files[row[0]]['sources'].append(TYPES[row[2]]+' · 人工挂载')
    r.update(systems=docs.systems(db),groups=list(g.values()),types=TYPES,links=LINKS,kinds=GROUPS,
             limits={k:docs.limit('content_'+k) for k in ('clusters','neighbors','summaries')},
             models=[dict(x) for x in db.execute('SELECT id,version_no,name FROM knowledge_model WHERE state=? ORDER BY name',(ks.ACTIVE,))])
    # 资料到审核条目按冻结的来源位置反查。原文仍由 documents/locate 提供。
    for row in db.execute("""SELECT x.id,x.version_no,x.preferred_name,x.state,
          json_extract(s.value,'$.source.id') file,json_extract(s.value,'$.source.version') version,
          json_extract(s.value,'$.source.location') location
          FROM knowledge_entry x,json_each(x.evidence) s
          WHERE x.state=? AND s.type='object' AND json_extract(s.value,'$.source.id') IN (SELECT value FROM json_each(?))""",(ks.ACTIVE,ids)):
        f=files[row['file']]
        f.setdefault('entries',[]).append(dict(row))
    for row in db.execute("""SELECT x.*,coalesce(l.label,f.name) other_name FROM knowledge_content_link x
        JOIN knowledge_file f ON f.id=x.src LEFT JOIN knowledge_file_label l ON l.id=f.id
        WHERE x.dst IN (SELECT value FROM json_each(?)) AND """+LATEST,(ids,)):
        files[row['dst']].setdefault('incoming',[]).append(dict(row))
    return r


def model_nodes(db,b):
    uid,v=b.get('model'),b.get('rev')
    require(isinstance(uid,str) and type(v)==int,'请选择模型版本。')
    row=db.execute('SELECT * FROM knowledge_model WHERE id=? AND version_no=? AND published_at IS NOT NULL',(uid,v)).fetchone()
    require(row,'请选择已发布的模型。')
    d=sem.identify(json.loads(row['definition']),uid,v)
    return row,list(sem.nodes(d))


def bind(db,b,g):
    from knowledge import new_id,now,getpass
    row,items=model_nodes(db,b)
    require(row['state']==ks.ACTIVE,'只能为当前有效模型添加依据。')
    require(any(x['id']==b.get('node') for x in items),'请选择此版本中的语义节点。')
    kind=b.get('kind')
    require(isinstance(kind,str) and kind in TYPES and b.get('confirmed') is True,'请确认挂载类型及依据。')
    uid,v=docs.ref(b)
    n=b.get('n',-1)
    require(type(n)==int and n>=-1,'请核对片段位置。')
    if uid in g:
        require(g[uid]['kind']=='topic' and v==0 and n==-1,'仅主题可直接绑定模型。')
    else:
        docs.approved(db,uid,v)
        require(file_version(db,uid)==v,'仅能绑定最新资料版本，请先复核。')
        if n!=-1:require(db.execute('SELECT 1 FROM knowledge_block WHERE id=? AND version=? AND n=?',(uid,v,n)).fetchone(),'原文位置不存在。')
    key=new_id('bind')
    db.execute('INSERT INTO knowledge_binding VALUES(?,?,?,?,?,?,?,?,?,?,NULL)',
               (key,uid,v,n,b['model'],b['rev'],b['node'],kind,getpass.getuser(),now()))
    return key


def attachments(db,b,g):
    uid=b.get('id')
    mid=b.get('model')
    args=[]
    cond='b.ended IS NULL'
    if mid:
        row,items=model_nodes(db,b)
        cond+=' AND b.model=? AND b.rev=?'
        args.extend([mid,b['rev']])
    else:
        require(isinstance(uid,str),'请选择文件或主题。')
        cond+=' AND b.asset=?'
        args.append(uid)
    result=[]
    for row in db.execute("""SELECT b.*,m.name AS model_name,m.state,coalesce(l.label,f.name,t.name) AS name,
             p.location,substr(p.content,1,180) AS quote,
             (SELECT max(version) FROM knowledge_file WHERE id=b.asset) latest
             FROM knowledge_binding b JOIN knowledge_model m ON b.model=m.id AND b.rev=m.version_no
             LEFT JOIN knowledge_file f ON b.asset=f.id AND b.version=f.version
             LEFT JOIN knowledge_grouping t ON b.asset=t.id
             LEFT JOIN knowledge_file_label l ON b.asset=l.id
             LEFT JOIN knowledge_block p ON b.asset=p.id AND b.version=p.version AND p.n=b.part WHERE """+cond,args):
        item=dict(row)
        if not mid:_,items=model_nodes(db,item)
        item['label']=next((x['label'] for x in items if x['id']==item['node']),'需复核')
        item['canDetach']=item['state']==ks.ACTIVE
        item['review']=item['version'] and item['latest']!=item['version']
        result.append(item)
    # 冻结模型中的原始来源只读投影，不复制到新表。
    sql='SELECT * FROM knowledge_model WHERE published_at IS NOT NULL'
    sql+=' AND id=? AND version_no=?' if mid else ' AND instr(definition,?)>0'
    for row in db.execute(sql,args):
        d=sem.identify(json.loads(row['definition']),row['id'],row['version_no'])
        by_target={}
        for x in sem.nodes(d):
            if x.get('target'):
                k=tuple(x['target'])
                by_target[k]=x if k not in by_target else {}
        for s in d.get('sources',[]):
            if not mid and s['id']!=uid:continue
            target=by_target.get(tuple(s['target']),{})
            latest=db.execute('SELECT max(version) FROM knowledge_file WHERE id=?',(s['id'],)).fetchone()[0]
            result.append(dict(model=row['id'],rev=row['version_no'],model_name=row['name'],state=row['state'],
                asset=s['id'],version=s['version'],part=s['n'],name=s['name'] if latest else None,location=s['location'],
                node=target.get('id'),label=target.get('label','需复核'),kind='evidence',review=latest!=s['version'],
                quote=s['value'] if latest else None,origin='AI 提取 · 已采纳' if s.get('ai') else '模型原文引用'))
    for item in result:
        item['chunk_id']=chunk_id(item['asset'],item['version'],item['part'])
    return dict(items=result,types=TYPES)


def service(engine,action,b):
    from knowledge import new_id,now,sqlite3
    require(isinstance(b,dict),'请核对参数。')
    with engine._lock,closing(engine._conn()) as db,db:
        if action=='systems':return dict(items=docs.systems(db))
        if action=='system':
            db.execute('BEGIN IMMEDIATE')
            uid=b.get('id') or new_id('sys')
            title=name(b)
            require(isinstance(uid,str) and not any(s['name'].casefold()==title.casefold() and s['id']!=uid for s in docs.systems(db)),'归属系统名称已存在。')
            if b.get('id'):
                require(db.execute('UPDATE knowledge_system SET name=? WHERE id=? AND name=?',(title,uid,b.get('before'))).rowcount,'配置已变化，请刷新。')
            else:db.execute('INSERT INTO knowledge_system VALUES(?,?)',(uid,title))
            engine._audit(db,'knowledge_system',uid,0,'configure',dict(before=b.get('before'),name=title))
            return dict(id=uid,name=title)
        if action=='nodes':return dict(items=model_nodes(db,b)[1])
        if action=='route':return sem.route(engine,db,b)
        if action=='passages':return passages(engine,db,b)
        if action not in ('list','attachments'):db.execute('BEGIN IMMEDIATE')
        g=groups(db)
        if action=='list':return listing(db,b,g)
        if action=='attachments':return attachments(db,b,g)
        uid=b.get('id')
        require(uid is None or isinstance(uid,str),'无效的资料标识。')
        try:
            if action=='group':uid=group_edit(db,b,g)
            elif action=='organize':uid=organize(db,b,g)
            elif action=='bind':uid=bind(db,b,g)
            elif action=='unbind':
                row=db.execute('SELECT * FROM knowledge_binding WHERE id=? AND ended IS NULL',(uid,)).fetchone()
                require(row and b.get('confirmed') is True,'请核对需要解除的绑定。')
                require(db.execute('SELECT 1 FROM knowledge_model WHERE id=? AND version_no=? AND state=?',
                    (row['model'],row['rev'],ks.ACTIVE)).fetchone(),'历史版本的挂载记录只读。')
                db.execute('UPDATE knowledge_binding SET ended=? WHERE id=?',(now(),uid))
            elif action=='link':
                src,dst=b.get('src'),b.get('dst')
                file_version(db,src)
                file_version(db,dst)
                require(src!=dst and isinstance(b.get('kind'),str) and b.get('kind') in LINKS,'请选择不同的资料和关联方式。')
                uid=new_id('link')
                db.execute('INSERT INTO knowledge_content_link VALUES(?,?,?,?,?)',(uid,src,dst,b['kind'],name(b,'note')))
            elif action=='unlink':
                require(b.get('confirmed') is True and db.execute('DELETE FROM knowledge_content_link WHERE id=?',(uid,)).rowcount,'请选择要解除的内容关系。')
            else:require(False,'未知资料操作。')
        except sqlite3.IntegrityError:
            require(False,'此关系或绑定已经存在。')
        trace=engine._audit(db,'knowledge_content',uid,b.get('version',0),action,{k:b[k] for k in ('src','dst','model','rev','node','kind','n','groups') if k in b})
        return dict(id=uid,trace=trace)

def inherit(db,uid,rev,d):
    """同一语义节点在新版本继续指向原件旧版。前版绑定的历史保持只读。"""
    if rev<=1:return
    from knowledge import new_id,now
    keep={n['id'] for n in sem.nodes(d)}
    for r in db.execute('SELECT * FROM knowledge_binding WHERE model=? AND rev=? AND ended IS NULL',(uid,rev-1)).fetchall():
        if r['node'] in keep:
            db.execute('INSERT INTO knowledge_binding VALUES(?,?,?,?,?,?,?,?,?,?,NULL)',
                       (new_id('bind'),r['asset'],r['version'],r['part'],uid,rev,r['node'],r['kind'],r['actor'],now()))

def passages(engine,db,b):
    """只检索已确认留存资料的最新原文。原件内容不进入审计日志。"""
    q=query(b)
    require(q,'请输入文件名、原文或章节关键词。')
    require(len(q)<=docs.limit('passage_query_length'),'检索内容过长，请缩短关键词。')
    hits=ks.search(engine,dict(b,q=q))
    ambiguous={uid for group in hits['conflicts'] for uid in group}
    refs=set()
    for entry in hits['entries']:
        if entry['pending'] or entry['id'] in ambiguous:continue
        for evidence in entry['evidence']:
            source=evidence.get('source')
            if source:refs.add((source['id'],source['version'],source['n']))
    indexed=bool(db.execute("SELECT 1 FROM sqlite_master WHERE name='knowledge_fts'").fetchone())
    words=list(dict.fromkeys(re.findall(r'\w{3,}',q)))[:docs.limit('max_context')]
    args=[json.dumps(sorted(refs))]
    full="SELECT NULL id,NULL version,NULL n,NULL score WHERE 0"
    if indexed and words:
        full="SELECT id,version,n,rank score FROM knowledge_fts WHERE knowledge_fts MATCH ?"
        args.append(' OR '.join('"'+word+'"' for word in words))
    sql="""WITH refs AS (
        SELECT value->>0 id,value->>1 version,value->>2 n FROM json_each(?)
      ), words AS MATERIALIZED ("""+full+"""), hits AS (
      SELECT f.id,f.version,coalesce(l.label,f.name) name,p.n,p.location,p.content AS text,
        r.id IS NOT NULL AS published, w.score,
        (instr(lower(p.content),lower(?)) OR instr(lower(p.location),lower(?))
           OR instr(lower(coalesce(l.label,f.name)),lower(?))) AS exact
      FROM knowledge_block p JOIN knowledge_file f ON p.id=f.id AND p.version=f.version
      LEFT JOIN knowledge_file_label l ON f.id=l.id
      LEFT JOIN refs r ON r.id=p.id AND r.version=p.version AND r.n=p.n
      LEFT JOIN words w ON w.id=p.id AND w.version=p.version AND w.n=p.n
      WHERE """+LATEST+""" AND NOT EXISTS (SELECT 1 FROM knowledge_review k
      WHERE k.id=f.id AND k.version=f.version AND k.state!='已通过')) SELECT * FROM hits WHERE published OR exact OR score IS NOT NULL"""
    result=page_rows(db,b,sql,args+[q]*3,'published DESC,exact DESC,score IS NULL,score,id,n',docs.limit('document_page'))
    result.update(authority_trace=hits['trace'],index_available=indexed)
    for x in result['items']:
        x['chunk_id']=chunk_id(x['id'],x['version'],x['n'])
        x['reasons']=[name for name,matched in [('已发布引用',x['published']),('原文精确',x['exact']),('全文',x['score'] is not None)] if matched]
    result['trace']=engine._audit(db,'document','lookup',0,'passages',
        dict(chunks=[x['chunk_id'] for x in result['items']],total=result['total'],authority_trace=hits['trace']))
    return result


def chunk_id(doc,version,part):
    return f'{doc}/v{version}/{part}' if part>=0 else None
