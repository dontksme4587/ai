"""条目草稿回归。仅在临时空库运行，AI 返回为确定性测试夹具。"""
import base64
import json
import sys
import tempfile
from pathlib import Path

modules = Path(__file__).resolve().parents[1] / 'src/modules'
sys.path[:0] = [str(modules / 'brain'), str(modules), str(modules.parent)]
from knowledge import KnowledgeEngine, ApiError
import knowledge_documents as docs
import knowledge_library as library
import knowledge_nodes as nodes
import knowledge_semantic as semantic


def reject(fn):
    try:
        fn()
    except ApiError:
        return
    raise AssertionError('操作应被拦截')


def test_drafts():
    with tempfile.TemporaryDirectory() as tmp:
        engine = KnowledgeEngine(tmp)
        systems = [library.service(engine, 'system', {'name': name})['id'] for name in ('甲', '乙')]
        def document(action, **body):
            return docs.service(engine, action, body)

        def draft(name, n):
            raw = name + '是设备保养用语。'
            req = dict(name=name+'.txt', file=base64.b64encode(raw.encode()).decode(), systemIds=systems[:1])
            info = document('preview', **req)
            req.update(matches=info['matches'],decision='new',confirmed=True, digest=info['digest'], parser=info['parser'])
            stored = document('archive', **req)
            req['systemIds'] = systems
            matched = document('preview', **req)['matches']
            assert any(m['exact'] and m['id']==stored['id'] for m in matched)
            reject(lambda: document('archive', **req))
            req.update(matches=matched, decision='update', previous=dict(id=stored['id'],version=1))
            stored=document('archive', **req)
            assert stored['version']==2 and document('archive', **req)['reused']
            versions=[x for x in document('list')['documents'] if x['id']==stored['id']]
            assert {x['version']: sorted(i['id'] for i in x['systems']) for x in versions}=={1:systems[:1],2:sorted(systems)}
            key = dict(id=stored['id'], version=stored['version'])
            document('publish', **key, before='待审核')
            body = dict(**key, fragments=[dict(n=1,text=raw)], mode='create', _fields={1:{}})
            result = semantic.parse_result(json.dumps(dict(items=[
                dict(fragment=1, kind='术语', value=name, quote=name, reason='原文术语')
            ])), body, 'test-'+str(n), 'test')
            semantic.record(engine, result, body)
            data = dict(kind='term',preferred_name=name,definition=raw,evidence=[dict(text=name,source=result['items'][0])])
            saved = engine.save_entry(data)
            assert saved['state']=='草稿' and saved['generation']=='大模型解析'
            assert engine.save_entry(data)['reused']
            return saved

        x, y = draft('巡检周期', 1), draft('巡检间隔', 2)
        assert not list(nodes.approved_terms(engine))
        assert not engine.search({'q':x['preferred_name']})['entries']
        model = dict(name='设备术语',definition=dict(concepts=[
            dict(name='点检',term_id=x['id'],term_version=x['version_no'])]))
        reject(lambda: engine.save_model(model))
        def pair(a,b):
            return dict(confirmed=True,items=[dict(id=i['id'],version=i['version_no'],revision=i['updated_at']) for i in (a,b)])
        updated=engine.save_entry(dict(x,definition='人工核对后的定义',revision=x['updated_at']),x['id'])
        reject(lambda: engine.save_entry(pair(x,y),merging=True))
        assert engine.get_entry(y['id'])['state']=='草稿'
        merged=engine.save_entry(pair(updated,y),merging=True)
        assert merged['id']==x['id'] and y['preferred_name'] in merged['aliases']
        assert len({ev['source']['id'] for ev in merged['evidence']})==2
        reject(lambda: engine.get_entry(y['id']))
        reject(lambda: engine.publish_entry(x['id'],merged['updated_at']))
        live=engine.publish_entry(x['id'],merged['updated_at'],True)
        assert engine.search({'q':y['preferred_name']})['entries'][0]['id']==x['id']
        m=engine.save_model(model)
        assert engine.get_entry(x['id'])['model_refs'][0]['id']==m['id']
        assert not list(nodes.approved_terms(engine))
        engine.publish_model(m['id'],m['updated_at'])
        assert list(nodes.approved_terms(engine))[0]['id']==x['id']
        z=draft('维护周期',3)
        reject(lambda: engine.save_entry(pair(live,z),merging=True))
        items=pair(live,z)['items']
        preview=document('remove-entries',items=items)
        assert document('remove-entries',items=items,token=preview['token'],confirmed=True)['count']==1
        reject(lambda: engine.get_entry(z['id']))
        assert engine.get_entry(live['id'])['state']=='已发布并启用'


if __name__ == '__main__':
    test_drafts()
    print('PASS knowledge draft lifecycle')
