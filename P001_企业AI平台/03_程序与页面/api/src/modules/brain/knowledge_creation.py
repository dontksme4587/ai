"""Evidence-backed suggestions for new knowledge models. No save or publish here."""
import brain_config
import knowledge_documents as docs
from knowledge_support import require, precheck
from semantic_sections import KINDS


def check_document(db,body):
    doc=docs.document(db,body)
    uid,v=docs.ref(doc)
    state=db.execute('SELECT state FROM knowledge_review WHERE id=? AND version=?',(uid,v)).fetchone()
    require(state and state[0]=='已通过','请选择已审核通过的资料。')
    require(v==db.execute('SELECT max(version) FROM knowledge_file WHERE id=?',(uid,)).fetchone()[0],
            '资料已更新，请重新选择。')
    return doc


def aliases(value):
    """Split only top-level list punctuation, retaining quoted or nested punctuation."""
    closing={'(':')','（':'）','[':']','【':'】','“':'”','"':'"','《':'》'}
    stack=[]
    parts=[]
    start=0
    for i,ch in enumerate(value):
        if stack and ch==stack[-1]:
            stack.pop()
        elif ch in closing:
            stack.append(closing[ch])
        elif not stack and ch in ',，;；、\n\r|｜':
            parts.append(value[start:i])
            start=i+1
    if stack:
        return []
    parts.append(value[start:])
    clean=[]
    for raw in parts:
        term=raw.strip()
        if len(term)>1 and (term[0],term[-1]) in [('"','"'),('“','”')]:
            term=term[1:-1].strip()
        if term and term not in clean:
            clean.append(term)
    return clean


def role_map(columns):
    result={}
    for role,aliases_ in brain_config.value('knowledge','creation_columns').items():
        matches=[c for c in columns if c.strip().casefold() in {a.casefold() for a in aliases_}]
        if len(matches)==1:
            result[role]=matches[0]
    return result


def source_fields(cells,selected,text):
    roles=role_map(cells)
    definition=roles.get('definition')
    require(isinstance(selected,dict) and all(isinstance(v,str) for v in selected.values()),'请核对列选择。')
    require(not definition or selected.get('term')!=definition,'定义列不能作为别名列。')
    roles.update(selected)
    return {k:str(cells[c]).strip() for k,c in roles.items()
            if c and c in cells and cells[c] and str(cells[c]).strip() in text}


def verified_terms(claim,quote,fields):
    """Do not expand beyond the model's claim and its verified source excerpt."""
    explicit=aliases(fields.get('term',''))
    allowed=explicit or ([fields['name']] if fields.get('name') else [])
    definition=fields.get('definition','')
    values=[claim] if claim in explicit else aliases(claim)
    return [v for v in values if v in quote and
            (v in allowed if allowed else not definition or v not in definition)]


def input_page(db,body):
    doc=check_document(db,body)
    result=docs.read_parts(db,doc,dict(q=body.get('q',''),page=body.get('page',0)))
    columns=result['columns']
    suggestions=role_map(columns)
    for part in result['items']:
        part['terms']={col:aliases(str(val)) for col,val in part['cells'].items()
                       if val and col!=suggestions.get('definition')}
    return dict(result,suggestions=suggestions,kinds=KINDS)


def resolve_anchor(anchor,path,fields,text):
    name=fields.get('name')
    code=fields.get('code')
    if not name or name not in text:
        return None
    if anchor=='@name' and path==[name,'概念','']:
        return text
    if anchor=='@mapping' and path[1]=='映射' and code and code in text and code in path[2] and name in path[2]:
        return text
    return None


def instructions(b,fragments):
    goal=b.get('goal','')
    require(isinstance(goal,str) and len(goal)<=500,'建模目标限 500 字。')
    precheck(goal)
    return [dict(role='system',content=brain_config.value('knowledge','creation_prompt')),
            dict(role='user',content=docs.dump(dict(goal=goal,kinds=KINDS,
                 fragments=[dict(id=n,text=t,fields=b.get('_fields',{}).get(n,{})) for n,t in fragments.items()]))) ]


def target(row):
    kind=row.get('kind')
    name=row.get('value')
    if kind not in KINDS or not isinstance(name,str) or not 0<len(name.strip())<=500:
        return None
    name=name.strip()
    if kind=='概念':
        return [name,kind,'']
    return ['',kind,name]


def locals_for(d):
    for kind,part in d.get('semantics',{}).items():
        for text in part.get('local',[]):
            yield ['',kind,text]

