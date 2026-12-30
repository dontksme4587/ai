"""Run from 03 with py -3 -B -X utf8 api/tests/semantic_sections_acceptance.py."""
import json
from contextlib import closing
from pathlib import Path
import sqlite3
import sys
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src/modules/brain'))
import knowledge
import models_engine
import semantic_sections as s
from engine import ApiError


def rejects(fn):
    try:
        fn()
    except ApiError:
        return
    raise AssertionError('invalid definition accepted')


with tempfile.TemporaryDirectory(prefix='P001-five-') as d:
    engine=knowledge.KnowledgeEngine(d)
    handler=engine.handler=SimpleNamespace(model_db=Path(d)/'models.sqlite',knowledge=engine)
    with closing(sqlite3.connect(handler.model_db)) as db:
        models_engine._ensure(db)
        db.commit()
    model=engine.save_model(dict(name='采购',definition=dict(concepts=[dict(name='采购凭证')],evidence='隔离测试资料')))
    uid=model['id']
    assert not list(s.catalog(engine,s.B))
    engine.publish_model(uid)
    ref=next(iter(s.catalog(engine,s.B)))['ref']
    graph=dict(nodes=[dict(name='订单 · v1 · a',type='订单主体')],edges=[])
    native=s.sections(s.B,graph,{})
    assert list(native)==list(s.KINDS)
    assert native['约束规则']['status']=='未定义'
    bind=native['概念']['items'][0]['key']
    link=dict(ref=ref,bind=bind,note='仅订单')
    spec={'概念':dict(links=[link]),'关系':dict(empty='暂不适用')}
    s.validate(engine,s.B,graph,spec)
    for bad in [{'概念':dict(links=[link,link])},{'关系':dict(links=[link])},{'术语':dict(empty='暂不适用')},
                {'概念':dict(links=[dict(link,bind='absent')])},{'未登记':{}},
                {'概念':dict(links=[dict(link,ref=dict(ref,version=2))])}]:
        rejects(lambda:s.validate(engine,s.B,graph,bad))
    # Only the external object catalog and sampling proof are isolated fixtures.
    r=['订单流程',0,0,0,'隔离说明','','','',1,graph,'','','','','',dict(id='b1',family='f',semantics=spec,path='订单链路')]
    handler.send_json=lambda status,body:(status,body)
    handler.objengine=handler.bizengine=object()
    cat=dict(data=[],biz=[dict(name='订单',id='a',v=1,active=True,refs=[],cols=[])])
    with patch('models_engine.catalog',return_value=cat),patch('bridge8.catalog',return_value=cat),patch('sampling.valid',return_value=True):
        for state in (0,1):
            r[2]=state
            status,result=models_engine.validate_and_save(handler,dict(rev=state,state=dict(groups=['未分类'],models=[r])))
            assert status==200,result
    handler.objengine=handler.bizengine=None
    assert not s.published(engine,s.B,'f','1')['review']
    candidates=list(s.catalog(engine,s.K))
    assert not any(x['group']=='概念' for x in candidates)
    mapping=next(x['ref'] for x in candidates if x['group']=='映射')
    reverse={'映射':dict(links=[dict(ref=mapping)])}
    m=engine.save_model(dict(name='反向归集',definition=dict(semantics=reverse)))
    engine.publish_model(m['id'])
    assert engine.get_model(m['id'])['definition']['semantics']==reverse
    assert s.preview(engine,dict(kind=s.K,id=uid,data={}))['users'][0]['locked']==1
    engine.save_model(dict(name='采购',definition=dict(concepts=[dict(name='新采购')],evidence='修订',change_note='测试')),uid)
    engine.publish_model(uid)
    rejects(lambda:s.validate(engine,s.B,graph,spec))
    resolved=s.published(engine,s.B,'f','1')
    assert resolved['review'] and resolved['groups']['概念']['resolved'][0]['source']['label']=='采购凭证'
    assert any(not x['active'] and x['ref']==ref for x in s.catalog(engine,s.B,True))
    index=({'订单 · v1 · a':dict(active=True,refs=[['t',1,'编号','单号']])},
           {('t',1):dict(active=True,name='凭证',fields=[dict(name='编号',table_id='t',table='源表',field='字段',status='有效')])})
    assert '源表.字段' in s.native(s.B,graph,index)['映射'][-1]['label']
    print('PASS: five groups, empty states, draft exclusion, both directions, fixed versions, stale rejection, impact, field lineage')
