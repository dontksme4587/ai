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


def input_page(db,body):
    doc=check_document(db,body)
    result=docs.read_parts(db,doc,dict(q=body.get('q',''),page=body.get('page',0)))
    columns=result['columns']
    suggestions={}
    for role,aliases in brain_config.value('knowledge','creation_columns').items():
        matches=[c for c in columns if c.strip().casefold() in {a.casefold() for a in aliases}]
        if len(matches)==1:
            suggestions[role]=matches[0]
    return dict(result,suggestions=suggestions,kinds=KINDS)


def instructions(b,fragments):
    goal=b.get('goal','')
    require(isinstance(goal,str) and len(goal)<=500,'建模目标限 500 字。')
    precheck(goal)
    return [dict(role='system',content=brain_config.value('knowledge','creation_prompt')),
            dict(role='user',content=docs.dump(dict(goal=goal,kinds=KINDS,
                 fragments=[dict(id=n,text=t) for n,t in fragments.items()]))) ]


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

