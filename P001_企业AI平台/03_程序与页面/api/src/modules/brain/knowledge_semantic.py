"""来源限定的语义提取。只存候选摘要，人工采纳时回查原文和摘要。"""
import capability_runtime as runtime
from contextlib import closing
import hashlib
import json
import re
import brain_config
from engine import ApiError
import knowledge_support as ks
import knowledge_documents as docs


def fingerprint(data):
    return hashlib.sha256(json.dumps(data,ensure_ascii=False,sort_keys=True).encode()).hexdigest()


def prompt(h,b,cfg):
    from model_assist import demand
    creating=b.get('mode')=='create'
    choices=[] if creating else b.get('targets')
    selected=b.get('fragments')
    demand(creating or isinstance(choices,list) and 0<len(choices)<=docs.limit('document_columns'),'请选择模型目标。')
    for t in choices:
        demand(isinstance(t,list) and len(t) in (3,4) and t[1] in ('概念','属性','关系') and (len(t)==4)==(t[1]=='关系')
               and all(isinstance(x,str) for x in t) and any(t[:1]+t[2:]),'模型目标无效。')
    demand(isinstance(selected,list) and 0<len(selected)<=brain_config.number('model_assist','max_refs'),'请选择限额内的元数据片段。')
    with closing(h.knowledge._conn()) as db:
        from knowledge_creation import check_document
        doc=check_document(db,b) if creating else docs.document(db,b)
        uid,v=docs.ref(doc)
        demand(v==db.execute('SELECT max(version) FROM knowledge_file WHERE id=?',(uid,)).fetchone()[0],'资料已更新，请重新核对。')
        fragments={}
        if creating:
            from knowledge_creation import source_fields
            b['_fields']={}
        for s in selected:
            demand(isinstance(s,dict) and type(s.get('n')) is int and isinstance(s.get('text'),str) and s['text'].strip(),'请选择非空片段。')
            found=db.execute('SELECT content,cells FROM knowledge_block WHERE id=? AND version=? AND n=?',(uid,v,s['n'])).fetchone()
            demand(found and s['text'] in found[0] and s['n'] not in fragments,'片段重复或原文已变化。')
            fragments[s['n']]=s['text']
            if creating:
                b['_fields'][s['n']]=source_fields(json.loads(found[1]),b.get('columns',{}),s['text'])
    ks.precheck([choices,list(fragments.values())])
    messages=[dict(role='system',content=brain_config.value('knowledge','knowledge_prompt')),
              dict(role='user',content=docs.dump(dict(targets=[dict(id=i,path=t) for i,t in enumerate(choices,1)],fragments=[dict(id=n,text=t) for n,t in fragments.items()])))]
    if creating:
        from knowledge_creation import instructions
        messages=instructions(b,fragments)
    payload=docs.dump(dict(model=cfg['model'],messages=messages))
    demand(len(payload.encode())<=brain_config.number('model_assist','max_payload_bytes'),'所选内容过长，请减少目标或片段。')
    return payload,fingerprint([cfg['url'],uid,v,doc['digest'],payload])


def number(value):
    if type(value) is int:
        return value
    if isinstance(value,str) and re.fullmatch('[0-9]+',value.strip()):
        return int(value.strip())
    return None


def target_number(value,choices):
    index=number(value)
    if index is not None:
        return index if 1<=index<=len(choices) else None
    # 部分兼容接口回显完整目标。仅允许与唯一目标精确对应。
    matches=[i for i,t in enumerate(choices,1) if value==t or value==' · '.join(filter(None,t))]
    return matches[0] if len(matches)==1 else None


def exact_quote(text,quote):
    if quote and quote in text:
        return quote
    # 仅容忍排版空白差异，始终返回原文切片。多处匹配拒收。
    positions=[i for i,ch in enumerate(text) if not ch.isspace()]
    excerpt=''.join(quote.split())
    compact=''.join(text[i] for i in positions)
    start=compact.find(excerpt)
    if not excerpt or start<0 or compact.find(excerpt,start+1)>=0:
        return None
    return text[positions[start]:positions[start+len(excerpt)-1]+1]


@runtime.governed('KNOWLEDGE.EXTRACT')
def parse_result(text,b,trace,model):
    try:
        value=json.loads(re.sub(r'^\x60{3}(?:json)?\s*|\s*\x60{3}$','',text.strip(),flags=re.I))
        if not isinstance(value,dict) or not isinstance(value.get('items'),list):
            raise ValueError()
    except ValueError:
        raise ApiError(502,'KNOWLEDGE_OUTPUT','模型未返回约定的提取清单，请缩小范围后重试。') from None
    fragments={x['n']:x['text'] for x in b['fragments']}
    items=[]
    keys=set()
    reasons={}
    def reject(reason):
        reasons[reason]=reasons.get(reason,0)+1
    for row in value['items']:
        if not isinstance(row,dict):
            reject('候选结构错误')
            continue
        if b.get('mode')=='create':
            from knowledge_creation import target
            path=target(row)
        else:
            i=target_number(row.get('target'),b['targets'])
            path=b['targets'][i-1] if i is not None else None
        n=number(row.get('fragment'))
        if path is None:
            reject('目标编号不匹配')
            continue
        if n not in fragments:
            reject('片段编号不匹配')
            continue
        if not all(isinstance(row.get(k),str) and row[k].strip() for k in ('quote','value','reason')):
            reject('引文、解释或理由缺失')
            continue
        anchor=row['quote'].strip()
        quote=exact_quote(fragments[n],anchor)
        if b.get('mode')=='create' and anchor in ('@name','@mapping'):
            from knowledge_creation import resolve_anchor
            quote=resolve_anchor(anchor,path,b['_fields'][n],fragments[n])
        if not quote:
            reject('引文无法在指定片段定位')
            continue
        claim,reason=row['value'].strip(),row['reason'].strip()
        try:
            ks.precheck([quote,claim,reason])
        except ApiError:
            reject('含敏感内容')
            continue
        variants=[(path,claim,quote)]
        if b.get('mode')=='create' and path[1]=='术语':
            from knowledge_creation import verified_terms
            terms=verified_terms(claim,quote,b['_fields'][n])
            if not terms:
                reject('非独立术语或缺少名称依据')
            variants=[(['','术语',term],term,term) for term in terms]
        for target_path,value,excerpt in variants:
            item=dict(id=b['id'],version=b['version'],n=n,target=target_path,value=excerpt,
                      ai=dict(trace=trace,model=model,claim=value,reason=reason))
            digest=(n,tuple(target_path)) if b.get('mode')=='create' else fingerprint(item)
            if digest not in keys:
                items.append(item)
                keys.add(digest)
    summary='、'.join(f'{reason} {count} 项' for reason,count in reasons.items())
    if reasons and not items:
        raise ApiError(502,'KNOWLEDGE_UNGROUNDED','未采纳模型结果。'+summary+'。调用号 '+trace)
    return dict(items=items,rejected=sum(reasons.values()),diagnostic=summary,trace=trace)


def record(engine,result,b):
    with closing(engine._conn()) as db,db:
        db.execute('INSERT INTO knowledge_semantic(trace,id,version,hashes) VALUES(?,?,?,?)',
                   (result['trace'],b['id'],b['version'],docs.dump([fingerprint(x) for x in result['items']])))
        engine._audit(db,'document',b['id'],b['version'],'semantic',
                      dict(trace=result['trace'],candidates=len(result['items']),rejected=result['rejected']))


def verify(db,r):
    ai=r.get('ai')
    ks.require(isinstance(ai,dict) and isinstance(ai.get('trace'),str),'AI 依据标记不完整。')
    row=db.execute('SELECT hashes FROM knowledge_semantic WHERE trace=? AND id=? AND version=?',
                   (ai['trace'],r['id'],r['version'])).fetchone()
    signed={k:r[k] for k in ('id','version','n','value','target','ai')}
    ks.require(row and fingerprint(signed) in json.loads(row[0]),'模型建议与原返回不一致，请重新提取。')
