"""版本化知识资料与模型依据。所有写入由用户显式确认。"""
import base64
from contextlib import closing
import hashlib
import json
import re
from time import monotonic
from threading import Timer
from pathlib import Path
import brain_config
from knowledge_parser import parse, limit, EXTENSIONS
import knowledge_support as ks
from knowledge_support import require


def init(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS knowledge_trash(
      id TEXT PRIMARY KEY,version INTEGER NOT NULL, FOREIGN KEY(id,version) REFERENCES knowledge_file(id,version));
    CREATE TABLE IF NOT EXISTS knowledge_system(
      id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS knowledge_owner(
      id TEXT,version INTEGER,system_id TEXT REFERENCES knowledge_system(id),
      PRIMARY KEY(id,version,system_id),FOREIGN KEY(id,version) REFERENCES knowledge_file(id,version));
    CREATE TABLE IF NOT EXISTS knowledge_selection(
      id TEXT,version INTEGER,lines TEXT NOT NULL,PRIMARY KEY(id,version));
    CREATE TABLE IF NOT EXISTS knowledge_review(
      id TEXT,version INTEGER,state TEXT NOT NULL,PRIMARY KEY(id,version));
    CREATE TABLE IF NOT EXISTS knowledge_semantic(
      trace TEXT PRIMARY KEY,id TEXT NOT NULL,version INTEGER NOT NULL,hashes TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS knowledge_file(
      id TEXT NOT NULL, version INTEGER NOT NULL, name TEXT NOT NULL,
      digest TEXT NOT NULL, parser INTEGER NOT NULL, created TEXT NOT NULL,
      content BLOB NOT NULL, warnings TEXT NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY(id,version), UNIQUE(digest,parser));
    CREATE TABLE IF NOT EXISTS knowledge_block(
      id TEXT NOT NULL, version INTEGER NOT NULL, n INTEGER NOT NULL,
      location TEXT NOT NULL, topic TEXT NOT NULL, content TEXT NOT NULL, cells TEXT NOT NULL,
      PRIMARY KEY(id,version,n), FOREIGN KEY(id,version) REFERENCES knowledge_file(id,version));
    CREATE INDEX IF NOT EXISTS kn_file_topic ON knowledge_block(id,version,topic);
    CREATE TABLE IF NOT EXISTS knowledge_ocr_page(
      id TEXT NOT NULL, version INTEGER NOT NULL, fingerprint TEXT NOT NULL, content TEXT NOT NULL,
      PRIMARY KEY(id,version,fingerprint), FOREIGN KEY(id,version) REFERENCES knowledge_file(id,version) ON DELETE CASCADE);
    """)


def dump(v):
    return json.dumps(v,ensure_ascii=False)


META = 'id,version,name,digest,parser,created,count,warnings'


def metadata(row):
    return dict(dict(row),warnings=json.loads(row['warnings']))


def ref(body):
    uid,version=body.get('id'),body.get('version')
    require(isinstance(uid,str) and isinstance(version,int),'请选择资料版本。')
    return uid,version


def available(db,uid):
    require(not db.execute('SELECT 1 FROM knowledge_trash WHERE id=?',(uid,)).fetchone(),'资料已删除，请先从资料回收站恢复。')


def document(db,body):
    available(db,ref(body)[0])
    row=db.execute(f'SELECT {META} FROM knowledge_file WHERE id=? AND version=?',ref(body)).fetchone()
    require(row,'找不到该资料版本，请刷新。')
    return metadata(row)


def block(row):
    return dict(n=row['n'],location=row['location'],topic=row['topic'],text=row['content'],cells=json.loads(row['cells']))


def systems(db):
    return [dict(r) for r in db.execute('SELECT id,name FROM knowledge_system ORDER BY name')]


def resolve_systems(db,ids,required=True):
    require(isinstance(ids,list) and all(isinstance(i,str) and i for i in ids) and len(ids)==len(set(ids)),'请核对归属系统。')
    require(ids or not required,'请先在基础配置中维护归属系统，并选择至少一个系统。')
    rows=[s for s in systems(db) if s['id'] in ids]
    require(len(rows)==len(ids),'归属系统已变化，请刷新。')
    return rows


def owners(db,uid,v):
    return [dict(x) for x in db.execute('SELECT s.id,s.name FROM knowledge_owner o JOIN knowledge_system s ON o.system_id=s.id WHERE o.id=? AND o.version=? ORDER BY s.name',(uid,v))]


def assign(db,uid,v,ids):
    rows=resolve_systems(db,ids)
    db.execute('DELETE FROM knowledge_owner WHERE id=? AND version=?',(uid,v))
    db.executemany('INSERT INTO knowledge_owner VALUES(?,?,?)',[(uid,v,s['id']) for s in rows])


def upload(engine,db,body,save):
    from knowledge import new_id,now
    name=body.get('name','')
    require(isinstance(name,str) and name and not re.search(r'[/\\\x00-\x1f]',name) and Path(name).suffix.lower() in EXTENSIONS,'请检查文件名称和类型。')
    ks.precheck(name)
    try:
        raw=base64.b64decode(body.get('file',''),validate=True)
    except (TypeError,ValueError):
        raw=b''
    require(0<len(raw)<=limit('document_bytes'),'文件为空或超过原件大小限制。')
    digest=hashlib.sha256(raw).hexdigest()
    parser=limit('document_parser')
    if save:
        require(body.get('confirmed') is True and body.get('digest')==digest and body.get('parser')==parser,'请重新预检并确认原件可留存。')
    existing=db.execute(f'SELECT {META} FROM knowledge_file WHERE digest=? AND parser=?',(digest,parser)).fetchone()
    old=body.get('previous')
    if old:
        require(isinstance(old,dict),"请检查资料版本。")
        uid,version=ref(old)
        available(db,uid)
        require(db.execute('SELECT MAX(version) FROM knowledge_file WHERE id=?',(uid,)).fetchone()[0]==version,'资料已更新，请选择最新版。')
    if existing:
        available(db,existing["id"])
        require(not old or (existing['id'],existing['version'])==(uid,version),'相同内容已归档在其他版本，请直接选用。')
        uid,v=existing['id'],existing['version']
        before=[s['id'] for s in owners(db,uid,v)]
        ids=body.get('systemIds',[])
        if save or ids:resolve_systems(db,ids)
        added=[i for i in ids if i not in before]
        if added:
            require(db.execute('SELECT MAX(version) FROM knowledge_file WHERE id=?',(uid,)).fetchone()[0]==v,
                    '命中历史版本，请在最新版本上调整归属。')
            if save:
                db.executemany('INSERT INTO knowledge_owner VALUES(?,?,?)',[(uid,v,i) for i in added])
                engine._audit(db,'document',uid,v,'assign',dict(before=before,systemIds=before+added,added=added))
        return dict(**metadata(existing),reused=True,added=added)
    if not old:
        same=db.execute('SELECT id FROM knowledge_file WHERE digest=? ORDER BY parser DESC',(digest,)).fetchone()
        if same:
            available(db,same[0])
            prior=db.execute('SELECT MAX(version) FROM knowledge_file WHERE id=?',(same[0],)).fetchone()[0]
            require(not save or body.get('reparseVersion')==prior,'请重新预检，确认解析方式升级后生成的资料版本。')
        uid=same[0] if same else new_id('doc')
        version=db.execute('SELECT COALESCE(MAX(version),0) FROM knowledge_file WHERE id=?',(uid,)).fetchone()[0]
    # 只缓存上一次预检的解析片段。命中已归档指纹则在此之前直接复用。
    cache_key=(digest,parser,name,ref(old) if old else None)
    cached=getattr(engine,'_document_preview',None)
    if save and cached and cached[0]==cache_key and monotonic()<cached[1]:
        parts,warnings,images,reused=cached[2:]
    else:
        prior={}
        if old:
            prior=dict(db.execute('SELECT fingerprint, p.content FROM knowledge_ocr_page p JOIN knowledge_file USING(id,version) WHERE id=? AND version=? AND parser=?',(uid,version,parser)))
        pages=dict(previous=prior,current={},reused=0)
        parts,warnings=parse(name,raw,ocr=pages)
        images,reused=pages['current'],pages['reused']
        if reused:warnings.append(f'复用上一版 {reused} 张相同图像的识别结果，已按本版重新定位。')
    engine._document_preview=None if save else (cache_key,monotonic()+limit('preview_seconds'),parts,warnings,images,reused)
    result=dict(id=uid,name=name,version=version+1,digest=digest,parser=parser,count=len(parts),warnings=warnings,reused=False,ocr_reused=reused)
    if not save:
        def expire():
            with engine._lock:
                if engine._document_preview and monotonic()>=engine._document_preview[1]:
                    engine._document_preview=None
        previous=getattr(engine,'_document_timer',None)
        if previous:
            previous.cancel()
        timer=Timer(limit('preview_seconds'),expire)
        timer.daemon=True
        engine._document_timer=timer
        timer.start()
    if save:
        db.execute('INSERT INTO knowledge_file VALUES(?,?,?,?,?,?,?,?,?)',(uid,version+1,name,digest,parser,now(),raw,dump(warnings),len(parts)))
        assign(db,uid,version+1,body.get('systemIds',[]))
        db.executemany('INSERT INTO knowledge_block VALUES(?,?,?,?,?,?,?)',
            ((uid,version+1,p['n'],p['location'],p['topic'],p['text'],dump(p['cells'])) for p in parts))
        db.executemany('INSERT INTO knowledge_ocr_page VALUES(?,?,?,?)',
                       ((uid,version+1,key,text) for key,text in images.items()))
        db.execute("INSERT INTO knowledge_review VALUES(?,?,'待审核')",(uid,version+1))
        if 'entryLines' in body:
            lines=body['entryLines']
            require(isinstance(lines,list) and all(type(n)==int and n>=2 for n in lines),'请核对所选内容行。')
            db.execute('INSERT INTO knowledge_selection VALUES(?,?,?)',(uid,version+1,dump(lines)))
        engine._audit(db,'document',uid,version+1,'archive',dict(digest=digest,parser=parser,count=len(parts),ocr_reused=reused,systemIds=body["systemIds"]))
    else:
        from knowledge_actions import batch
        if not old and same:
            result['reparseVersion']=version
            warnings.append('原文件已留存，解析器已升级。继续将生成新版，原引用需要复核。')
        result['sample']=parts[0]
        preview=batch(engine,{},preview=(result,parts))
        result['rows']=preview['rows']
        if preview.get('warning'):warnings.append(preview['warning'])
    return result


def targets(d):
    from knowledge_creation import locals_for
    return (list(locals_for(d))+[[x['name'],'概念',''] for x in d.get('concepts',[]) if isinstance(x,dict) and x.get('name')]
        +[[x.get('concept',''),'属性',x['name']] for x in d.get('properties',[]) if isinstance(x,dict) and x.get('name')]
        +[[x.get('subject'),'关系',x.get('predicate'),x.get('object')] for x in d.get('relations',[]) if isinstance(x,dict)])


def approved(db,uid,v):
    available(db,uid)
    state=db.execute('SELECT state FROM knowledge_review WHERE id=? AND version=?',(uid,v)).fetchone()
    require(not state or state[0]=='已通过','请先发布所引用的资料版本。')


def validate(db, refs, d=None, publishing=False):
    require(isinstance(refs,list),'资料依据格式不正确。')
    allowed=targets(d) if d is not None else []
    seen=set()
    for r in refs:
        require(isinstance(r,dict),'资料依据无效。')
        uid,v=ref(r)
        available(db,uid)
        n=r.get('n')
        require(isinstance(n,int),'请指定原文位置。')
        row=db.execute('SELECT b.*,f.name FROM knowledge_block b JOIN knowledge_file f USING(id,version) WHERE id=? AND version=? AND n=?',(uid,v,n)).fetchone()
        require(row,'资料或依据位置不存在。')
        if publishing:
            approved(db,uid,v)
            latest=db.execute('SELECT MAX(version) FROM knowledge_file WHERE id=?',(uid,)).fetchone()[0]
            require(v==latest,'依据资料已有新版，请先复核后使用新版本。')
        value=r.get('value')
        require(isinstance(value,str) and value.strip() and value in row['content'],'引用内容需为原文中的连续片段。')
        target=r.get('target') if d is not None or r.get('ai') is not None else None
        if d is not None:
            require(target in allowed,'模型结构已调整，请移除或重新选择原属性的资料依据。')
        key=(uid,v,n,dump(target),value)
        require(key not in seen,'同一位置的相同依据重复。')
        seen.add(key)
        ai=r.get('ai')
        if ai is not None:
            from knowledge_semantic import verify
            if d is None:
                require(isinstance(target,list) and len(target)==3 and target[1] in ('术语','概念','约束规则','关系','映射'),
                        '条目需要可核验的 AI 原文依据。')
            verify(db,r)
        r.clear()
        if ai is not None:r['ai']=ai
        r.update(id=uid,version=v,n=n,name=row['name'],location=row['location'],value=value,target=target)
    if d is not None:
        required=d.get('source_required',[])
        require(isinstance(required,list) and all(t in allowed for t in required),'请核对需补齐的资料目标。')
        if publishing:
            for attr in d.get('properties',[]):
                if isinstance(attr,dict) and not attr.get('multiple'):
                    t=[attr.get('concept',''),'属性',str(attr.get('name',''))]
                    values={s.get('ai',{}).get('claim',s['value']) for s in refs if s['target']==t}
                    require(len(values)<=1,'单值属性存在不同候选，请核对依据或改为多值。'+t[2])
            missing=[t for t in required if not any(r['target']==t for r in refs)]
            require(not missing,'发布前需补齐资料依据。'+'、'.join(' · '.join(map(str,filter(None,t))) for t in missing))


def impact(db,doc):
    result=[]
    for kind,table,name,col in (('models','knowledge_model','name','definition'),('entries','knowledge_entry','preferred_name','evidence')):
        for row in db.execute(f"SELECT id,version_no,state,{name},{col} FROM {table} WHERE instr({col},?)>0",(doc['id'],)):
            data=json.loads(row[4])
            refs=data.get('sources',[]) if kind=='models' else [x['source'] for x in data if isinstance(x,dict) and isinstance(x.get('source'),dict)]
            for r in refs:
                if r['id']==doc['id'] and r['version']<=doc['version']:
                    result.append(dict(kind=kind,id=row[0],version=row[1],state=row[2],name=row[3],target=r['target'],
                                       source_version=r['version'],location=r['location'],review=r['version']<doc['version'] and row[2] in ('草稿',ks.ACTIVE)))
    return result


def suggest(part,target,column):
    concept,kind,label=target[:3]
    cells=part['cells']
    names=brain_config.value('knowledge','document_terms')
    topic=part['topic']
    matches=not concept or concept.casefold() in topic.casefold() or any(
        concept.casefold() in s.casefold() for k,s in cells.items() if k in names)
    if cells:
        if not matches and not column:
            return None
        if column or kind=='属性':
            return cells.get(column or label)
        if kind=='概念':
            return next((v for k,v in cells.items() if k in names and concept.casefold() in v.casefold()),None)
    text=part['text']
    if not matches and concept.casefold() not in text.casefold():
        return None
    if kind=='属性':
        match=re.search(re.escape(label)+r'\s*[*]*\s*[:：=]\s*(.+)',text,re.I)
        return match[1].strip() if match else None
    if kind=='关系' and not all(k in text for k in target[2:]):
        return None
    return text


def read_parts(db,doc,body):
    uid,v=ref(doc)
    require(isinstance(body.get('q',''),str),'请填写查询文字。')
    query=body.get('q','').strip().casefold()
    page=body.get('page',0)
    require(isinstance(page,int) and page>=0,'请检查页码。')
    size=limit('document_page')
    target=body.get('target')
    if target:
        require(isinstance(target,list) and len(target) in (3,4) and all(isinstance(t,str) for t in target),'请选择概念、属性或关系。')
        require(isinstance(body.get('column',''),str),'请指定资料列。')
    items=[]
    total=0
    columns={}
    for row in db.execute('SELECT * FROM knowledge_block WHERE id=? AND version=? ORDER BY n',(uid,v)):
        p=block(row)
        columns.update(dict.fromkeys(p['cells']))
        if query and query not in (p['location']+' '+p['text']).casefold():
            continue
        if target:
            p['proposal']=suggest(p,target,body.get('column'))
            if not p['proposal']:
                continue
        if page*size<=total<(page+1)*size:
            items.append(p)
        total+=1
    return dict(items=items,total=total,page=page,size=size,columns=list(columns))


def recycle(engine,db,action,body):
    if action=='purge':
        require(body.get('confirmed') is True,'请确认清空资料回收站。')
        rows=db.execute("SELECT id,version,name,coalesce(state,'历史留存') review FROM knowledge_trash JOIN knowledge_file USING(id,version) LEFT JOIN knowledge_review USING(id,version) ORDER BY name").fetchall()
        if not rows:
            return dict(count=0)
        db.execute('BEGIN IMMEDIATE')
        for item in rows:
            uid,v=item['id'],item['version']
            refs={x['name']+' v'+str(x['version']) for x in impact(db,dict(id=uid,version=v))}
            if db.execute('SELECT 1 FROM knowledge_binding WHERE asset=?',(uid,)).fetchone():
                refs.add('知识模型绑定')
            if db.execute('SELECT 1 FROM knowledge_content_link WHERE src=? OR dst=?',(uid,uid)).fetchone():
                refs.add('知识体系内容关联')
            require(not refs,item['name']+' 仍有引用，无法清空回收站。请先解除引用。引用方为 '+ '、'.join(sorted(refs)))
        ids=[(r['id'],r['version']) for r in rows]
        for table in ('knowledge_semantic','knowledge_selection','knowledge_owner','knowledge_review','knowledge_ocr_page','knowledge_block','knowledge_trash'):
            for uid,v in ids:
                db.execute(f'DELETE FROM {table} WHERE id=? AND version=?',(uid,v))
        for uid,v in ids:
            db.execute('DELETE FROM knowledge_file WHERE id=? AND version=?',(uid,v))
            if not db.execute('SELECT 1 FROM knowledge_file WHERE id=?',(uid,)).fetchone():
                db.execute('DELETE FROM knowledge_file_label WHERE id=?',(uid,))
        for item in rows:
            engine._audit(db,'document',item['id'],item['version'],'purge',dict(review=item['review']))
        return dict(count=len(rows))
    items=body.get('items')
    require(body.get('confirmed') is True and isinstance(items,list) and items,'请确认资料及版本。')
    db.execute('BEGIN IMMEDIATE')
    for item in items:
        require(isinstance(item,dict),'请选择资料。')
        uid,v=ref(item)
        latest=db.execute("SELECT name,version,coalesce(state,'历史留存') FROM knowledge_file LEFT JOIN knowledge_review USING(id,version) WHERE id=? ORDER BY version DESC LIMIT 1",(uid,)).fetchone()
        require(latest and latest[1]==v and latest[2]==item.get('review'),'资料版本或发布状态已变化，请刷新。')
        if action=='restore':
            require(db.execute('DELETE FROM knowledge_trash WHERE id=? AND version=?',(uid,v)).rowcount,'资料已恢复，请刷新。')
        else:
            available(db,uid)
            refs={x['name']+' v'+str(x['version']) for x in impact(db,item)}
            if db.execute('SELECT 1 FROM knowledge_binding WHERE asset=? AND ended IS NULL',(uid,)).fetchone():
                refs.add('知识模型绑定')
            if db.execute('SELECT 1 FROM knowledge_content_link WHERE src=? OR dst=?',(uid,uid)).fetchone():
                refs.add('知识体系内容关联')
            require(not refs,latest[0]+' 仍有引用，请先解除后再删除。本批未删除。引用方为 '+ '、'.join(sorted(refs)))
            db.execute('INSERT INTO knowledge_trash VALUES(?,?)',(uid,v))
        engine._audit(db,'document',uid,v,action,dict(review=latest[2]))
    return dict(count=len(items))


def entry_blocks(db,selected):
    ids=dump(list(selected))
    blocked={id:set() for id in selected}
    for uid,name in db.execute('SELECT j.atom,m.name FROM knowledge_model m,json_tree(m.definition) j WHERE j.atom IN (SELECT value FROM json_each(?))',(ids,)):
        blocked[uid].add('知识模型「'+name+'」引用')
    for uid, in db.execute('SELECT asset FROM knowledge_binding WHERE ended IS NULL AND asset IN (SELECT value FROM json_each(?))',(ids,)):
        blocked[uid].add('仍有绑定')
    for src,dst in db.execute('SELECT src,dst FROM knowledge_content_link'):
        for key in (src,dst):
            if key in blocked:blocked[key].add('仍有内容关系')
    return blocked


def remove_entries(engine,db,body):
    db.execute('BEGIN IMMEDIATE')
    items=body.get('items')
    require(isinstance(items,list) and items and all(isinstance(i,dict) and isinstance(i.get('id'),str) for i in items),'请选择内容条目。')
    selected={i['id']:i for i in items}
    ids=dump(list(selected))
    rows=list(db.execute('SELECT * FROM knowledge_entry WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id,version_no',(ids,)))
    latest={r['id']:r for r in rows}
    require(selected.keys()==latest.keys(),'条目已变化，请刷新。')
    blocked=entry_blocks(db,selected)
    source=body.get('source')
    require(not source,'请前往知识目录选择要删除的条目。')
    for uid,r in latest.items():
        item=selected[uid]
        if r['version_no']!=item.get('version') or r['updated_at']!=item.get('revision'):
            blocked[uid].add('有更新版本，请查看最新条目')
    preview=[dict(id=k,name=r['preferred_name'],state=r['state'],version=r['version_no'],reason='、'.join(sorted(blocked[k]))) for k,r in latest.items()]
    token=hashlib.sha256(dump([preview,[dict(r) for r in rows],source]).encode()).hexdigest()
    if body.get('confirmed') is not True:
        return dict(items=preview,token=token)
    require(body.get('token')==token,'条目或引用已变化，请重新检查。')
    allowed={k for k in selected if not blocked[k]}
    require(allowed,'没有可删除的条目。')
    db.execute('CREATE TABLE IF NOT EXISTS knowledge_entry_archive(trace TEXT PRIMARY KEY, snapshot TEXT NOT NULL)')
    for r in rows:
        if r['id'] in allowed:
            trace=engine._audit(db,'entry',r['id'],r['version_no'],'delete',dict(name=r['preferred_name']))
            db.execute('INSERT INTO knowledge_entry_archive VALUES(?,?)',(trace,dump(dict(r))))
    for table,col in [('knowledge_label','entry_id'),('knowledge_entry','id')]:
        db.execute(f'DELETE FROM {table} WHERE {col} IN (SELECT value FROM json_each(?))',(dump(sorted(allowed)),))
    return dict(count=len(allowed))


def service(engine,action,body):
    require(isinstance(body,dict),'请检查资料参数。')
    if action=='preview':
        with closing(engine._conn()) as db:
            return upload(engine,db,body,False)
    with engine._lock,closing(engine._conn()) as db,db:
        if action=='remove-entries':return remove_entries(engine,db,body)
        if action=='list':
            return dict(publication=True,systems=systems(db),documents=[dict(metadata(r),systems=owners(db,r['id'],r['version'])) for r in db.execute(f"SELECT {META},coalesce(state,'历史留存') review FROM knowledge_file LEFT JOIN knowledge_review USING(id,version) WHERE id NOT IN (SELECT id FROM knowledge_trash) ORDER BY created DESC,version DESC" )],
                        trash=[dict(r) for r in db.execute("SELECT id,version,name,coalesce(state,'历史留存') review FROM knowledge_trash JOIN knowledge_file USING(id,version) LEFT JOIN knowledge_review USING(id,version) ORDER BY name")],
                        formats=EXTENSIONS,fragment_limit=brain_config.number('model_assist','max_refs'),limit=limit('document_bytes'),page=limit('document_page'))
        if action=='assign':
            db.execute('BEGIN IMMEDIATE')
            items=body.get('items')
            require(isinstance(items,list) and items,'请选择资料。')
            for item in items:
                require(isinstance(item,dict),'请核对资料。')
                uid,v=ref(item)
                available(db,uid)
                prior=[s['id'] for s in owners(db,uid,v)]
                require(prior==item.get('before') and db.execute('SELECT MAX(version) FROM knowledge_file WHERE id=?',(uid,)).fetchone()[0]==v,'资料版本或系统归属已变化，请刷新。')
                assign(db,uid,v,body.get('systemIds',[]))
                engine._audit(db,'document',uid,v,'assign',dict(before=prior,systemIds=body['systemIds']))
            return dict(count=len(items))
        if action in ('trash','restore','purge'):
            return recycle(engine,db,action,body)
        if action=='archive':
            db.execute('BEGIN IMMEDIATE')
            return upload(engine,db,body,True)
        doc=document(db,body)
        uid,v=ref(doc)
        if action in ('publish','unpublish','generate'):
            from knowledge_actions import batch
            db.execute('BEGIN IMMEDIATE')
            require(db.execute('SELECT MAX(version) FROM knowledge_file WHERE id=?',(uid,)).fetchone()[0]==v,'请使用最新资料。')
            old=db.execute('SELECT state FROM knowledge_review WHERE id=? AND version=?',(uid,v)).fetchone()
            before=old[0] if old else '历史留存'
            require(before==body.get('before'),'资料状态已变化，请刷新。')
            published=before=='已通过'
            require(published==(action!='publish'),'请刷新资料发布状态。')
            if action=='unpublish':
                refs={x['name'] for x in impact(db,doc) if x['source_version']==v and x['state']==ks.ACTIVE}
                require(not refs,'请先取消发布引用该资料的条目或模型：'+'、'.join(sorted(refs)))
                require(not db.execute('SELECT 1 FROM knowledge_binding WHERE asset=? AND version=? AND ended IS NULL',(uid,v)).fetchone(),'请先解除知识模型绑定。')
            target='待审核' if action=='unpublish' else '已通过'
            if action!='generate':
                db.execute('INSERT OR REPLACE INTO knowledge_review VALUES(?,?,?)',(uid,v,target))
            engine._audit(db,'document',uid,v,action,dict(before=before,state=target))
            selection=db.execute('SELECT lines FROM knowledge_selection WHERE id=? AND version=?',(uid,v)).fetchone()
            db.commit()
            result=dict(state=target,generated=0,skipped=0)
            if action=='unpublish':return result
            # 原件已独立发布。冲突或中断可补生成，沿用批量导入的去重与证据校验。
            try:
                allowed=set(json.loads(selection[0])) if selection else None
                if allowed==set():return result
                request=dict(document=dict(id=uid,version=v))
                preview=batch(engine,request)
                selected=[r['line'] for r in preview['rows'] if r.get('ready') and (allowed is None or r['line'] in allowed)]
                output=batch(engine,dict(request,batch=preview['batch'],selected=selected)) if selected else preview
                rows=[r for r in output['rows'] if allowed is None or r['line'] in allowed]
                result['generated']=sum(bool(r.get('id')) for r in rows)
                result['skipped']=len(rows)-result['generated']
                result['reasons']=sorted({r['status'] for r in rows if not r.get('id')})
            except ks.ApiError as exc:
                result['warning']=exc.message
            return result
        if action=='proposals':
            wanted=body.get('targets')
            require(isinstance(wanted,list) and len(wanted)<=limit('document_columns'),'请缩小提取范围。')
            require(all(isinstance(t,list) and len(t) in (3,4) and all(isinstance(x,str) for x in t) for t in wanted),'请核对提取目标。')
            groups=[dict(target=t,count=0,items=[]) for t in wanted]
            for row in db.execute('SELECT * FROM knowledge_block WHERE id=? AND version=? ORDER BY n',(uid,v)):
                part=block(row)
                for group in groups:
                    proposal=suggest(part,group['target'],'')
                    if proposal:
                        group['count']+=1
                        if len(group['items'])<limit('max_context') and sum(len(g['items']) for g in groups)<limit('document_page'):
                            group['items'].append(dict(part,proposal=proposal))
            return dict(groups=groups)
        if action=='model-inputs':
            from knowledge_creation import input_page
            return input_page(db,body)
        if action=='parts':
            return read_parts(db,doc,body)
        if action=='changes':
            return differences(db,doc,body.get('page',0))
        if action=='impact':
            return dict(items=impact(db,doc))
        if action=='existing':
            require(type(body.get('n')) is int,'请指定目录行。')
            rec=db.execute('SELECT cells FROM knowledge_block WHERE id=? AND version=? AND n=?',(uid,v,body['n'])).fetchone()
            require(rec,'目录行已变化。')
            data=json.loads(rec[0])
            kind=next((k for k,vv in ks.KINDS.items() if vv==data.get('知识类型')),'document')
            key=ks.identity(dict(kind=kind,technical_name=data.get('技术名称',''),preferred_name=data.get('标准名称',''),domain=data.get('业务域',''),product_version=data.get('产品版本',''),system_name=data.get('系统','')))
            rows=db.execute('SELECT * FROM knowledge_entry WHERE kind=? AND technical_name=? COLLATE NOCASE ORDER BY version_no DESC',(kind,data.get('技术名称','')))
            return dict(entry=next((engine._entry(x) for x in rows if ks.identity(dict(x))==key),None))
        if action=='locate':
            require(isinstance(body.get('n'),int),'请指定原文位置。')
            row=db.execute('SELECT * FROM knowledge_block WHERE id=? AND version=? AND n=?',(uid,v,body['n'])).fetchone()
            require(row,'找不到该段原文。')
            return dict(document=doc,part=block(row))
        if action=='download':
            raw=db.execute('SELECT content FROM knowledge_file WHERE id=? AND version=?',(uid,v)).fetchone()[0]
            require(hashlib.sha256(raw).hexdigest()==doc['digest'],'原件校验失败。')
            engine._audit(db,'document',uid,v,'download',dict(digest=doc['digest']))
            return dict(name=doc['name'],file=base64.b64encode(raw).decode())
        require(False,'资料操作不存在。')


def lookup(engine,body):
    """仅返回审核发布的模型依据。模型证据查询独立于外发的自动建模上下文。"""
    query=body.get('q')
    require(isinstance(query,str) and query.strip(),'请填写要查找的概念、属性或值。')
    text=query.strip().casefold()
    with closing(engine._conn()) as db,db:
        hits=[]
        for row in db.execute("""SELECT m.id,m.version_no,m.name,m.domain,s.value,latest.v
            FROM knowledge_model m,json_each(m.definition,'$.sources') s
            JOIN (SELECT id,max(version) v FROM knowledge_file GROUP BY id) latest
            ON latest.id=json_extract(s.value,'$.id') WHERE m.state=? ORDER BY m.name,m.id""",(ks.ACTIVE,)):
            r=json.loads(row[4])
            fields=[x.casefold() for x in [row[2],*r['target'],r['value'],r.get('ai',{}).get('claim')] if x]
            if not any(text in x or (x in text and x not in ('概念','属性','关系')) for x in fields):
                continue
            hits.append(dict(id=row[0],version=row[1],name=row[2],domain=row[3],
                target=r['target'],value=r['value'],ai=r.get('ai'),file=r['name'],source_version=r['version'],
                location=r['location'],review=row[5]!=r['version']))
        trace=engine._audit(db,'search','model',0,'lookup',dict(models=sorted(set((h['id'],h['version']) for h in hits))))
    return dict(items=hits,trace=trace)


def differences(db,doc,page):
    """按技术标识或完整段落比对，行号变化不造成整页误报。"""
    from collections import defaultdict,deque
    require(isinstance(page,int) and page>=0 and doc['version']>1,'请选择有前版的资料。')
    def load(v):
        return [block(x) for x in db.execute('SELECT * FROM knowledge_block WHERE id=? AND version=? ORDER BY n',(doc['id'],v))]
    before=load(doc['version']-1)
    after=load(doc['version'])
    def identity(p):
        c=p['cells']
        key=c.get('技术名称') or c.get('表名')
        if key:
            return (p['topic'],c.get('系统'),c.get('知识类型'),key)
        return (p['topic'],p['text'])
    old=defaultdict(deque)
    for p in before:old[identity(p)].append(p)
    counts=dict(新增=0,移除=0,变更=0,未变=0)
    changed=[]
    for p in after:
        bucket=old[identity(p)]
        prior=bucket.popleft() if bucket else None
        status='新增' if prior is None else '未变' if p['text']==prior['text'] else '变更'
        counts[status]+=1
        if status!='未变':
            changed.append(dict(status=status,before=prior,after=p))
    for bucket in old.values():
        for prior in bucket:
            counts['移除']+=1
            changed.append(dict(status='移除',before=prior,after=None))
    size=limit('document_page')
    return dict(counts=counts,total=len(changed),items=changed[page*size:(page+1)*size],page=page,size=size)
