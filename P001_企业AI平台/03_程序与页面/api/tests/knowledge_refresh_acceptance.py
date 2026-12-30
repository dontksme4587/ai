"""资料升版闭环，临时库、固定模型响应，不调用外网。"""
from knowledge_drafts_acceptance import (KnowledgeEngine, docs, library, semantic, base64,
                                          json, tempfile, reject, nodes)
from contextlib import closing
from types import SimpleNamespace
from unittest.mock import patch


def test_refresh():
    with tempfile.TemporaryDirectory() as tmp:
        engine=KnowledgeEngine(tmp)
        systems=[library.service(engine,'system',{'name':x})['id'] for x in '甲乙丙']

        def call(action,**args):
            return docs.service(engine,action,args)

        def prep(text,name='规定.txt',previous=None):
            req=dict(name=name,file=base64.b64encode(text.encode()).decode(),systemIds=systems[:2])
            preview=call('preview',**req)
            req.update(confirmed=True,decision='update' if previous else 'new',previous=previous,
                       digest=preview['digest'],parser=preview['parser'],matches=preview['matches'])
            return req

        def archive(req):
            d=call('archive',**req)
            key=dict(id=d['id'],version=d['version'])
            call('publish',**key,before='待审核')
            return key

        lines=['机组检查周期为30天。','机组操作手册要求记录压力。','旧机组奖励政策有效。']
        raw='\n'.join(lines)
        old=archive(prep(raw))
        with patch.object(docs,'parse',side_effect=AssertionError):
            assert prep(raw)['matches'][0]['exact']
        assert len(call('list')['documents'])==1
        assert prep('  '+raw.replace('\n','  \r\n'),'另外格式.md')['matches'][0]['reason']=='归一化文本相同'
        other=archive(prep('检修时请登记设备编号。'))
        def ev(doc,n,text):
            return dict(text=text,source=dict(**doc,n=n,value=text))

        def create(i,name):
            evidence=[ev(old,i,lines[i-1])]
            if i==1:evidence.append(ev(other,1,'登记设备编号'))
            e=engine.save_entry(dict(kind='term',preferred_name=name,definition=lines[i-1],evidence=evidence))
            return engine.publish_entry(e['id'],e['updated_at'])

        x,y,z=[create(i,n) for i,n in enumerate(('机组检查周期','记录压力','旧机组奖励'),1)]
        model=engine.save_model(dict(name='机组规则',definition=dict(concepts=[
            dict(name='检查',term_id=x['id'],term_version=1)])))
        engine.publish_model(model['id'],model['updated_at'])
        changed=raw.replace('30','15').replace('有效','废止')
        req=prep(changed,previous=old)
        assert req['matches'][0]['reason'].startswith('疑似')
        reject(lambda:call('archive',**dict(req,decision=None)))
        engine._document_preview=None
        with patch.object(docs,'parse',side_effect=docs.ks.ApiError(422,'TEST_PARSE','模拟解析失败')):
            reject(lambda:call('archive',**req))
        assert engine.search({'q':x['preferred_name']})['entries'][0]['version_no']==1
        reject(lambda:call('archive',**dict(req,systemIds=['missing'])))
        assert len(call('list')['documents'])==2
        req['systemIds']=systems[2:]
        doc=archive(req)
        assert doc==dict(id=old['id'],version=2) and call('archive',**req)['reused']
        versions=[d for d in call('list')['documents'] if d['id']==old['id']]
        assert len(versions)==2 and {s['id'] for s in versions[0]['systems']}==set(systems)
        def impact(e):
            return next(i for i in call('impact',**doc)['items'] if i['id']==e['id'] and i['version']==1)
        assert impact(y)['progress']=='依据未变' and impact(x)['analyze']
        def prepare(e):
            b=dict(**doc,entry=e['id'])
            semantic.refresh_prompt(SimpleNamespace(knowledge=engine),b,dict(model='test',url='local'))
            return b
        reject(lambda:prepare(y))
        def apply(b,trace,choice,i,quote):
            answer=dict(decision=choice,reason='原文调整',definition=quote,quotes=[dict(n=i,quote=quote)])
            return semantic.apply_refresh(engine,b,json.dumps(answer),trace,'test')

        apply(prepare(z),'retire','建议废止',3,changed.splitlines()[2])
        assert impact(z)['progress'].startswith('建议废止') and engine.get_entry(z['id'])['state']=='已发布并启用'
        b=prepare(x)
        reject(lambda:apply(b,'bad','修订',1,'伪造'))
        assert engine.get_entry(x['id'])['version_no']==1
        def update(trace):
            return apply(b,trace,'修订',1,changed.splitlines()[0])
        assert update('first')['draft']==2
        reject(lambda:update('retry'))
        reject(lambda:prepare(x))
        draft=engine.get_entry(x['id'])
        assert [i['source']['version'] for i in draft['evidence']]==[1,2]
        assert draft['evidence'][0]['source']['id']==other['id']
        def live():
            return engine.search({'q':x['preferred_name']})['entries'][0]['version_no']
        assert live()==1 and list(nodes.approved_terms(engine))
        reject(lambda:engine.publish_entry(x['id'],draft['updated_at']))
        assert live()==1
        with patch.object(docs.ks,'index_entry',side_effect=docs.ks.ApiError(422,'TEST_INDEX','模拟索引失败')):
            reject(lambda:engine.publish_entry(x['id'],draft['updated_at'],True))
        assert live()==1 and engine.get_entry(x['id'])['state']=='草稿'
        engine.publish_entry(x['id'],draft['updated_at'],True)
        assert live()==2 and engine.get_entry(x['id'],1)['state']=='已替代'
        assert engine.get_entry(y['id'])['version_no']==1
        draft=engine.save_entry(dict(y,revision=y['updated_at']),y['id'])
        items=[dict(id=y['id'],version=2,revision=draft['updated_at'])]
        token=call('remove-entries',items=items)['token']
        call('remove-entries',items=items,confirmed=True,token=token)
        assert engine.get_entry(y['id'])['state']=='已发布并启用'
        third=archive(prep(changed+'\n自本月起废止记录压力的要求。',previous=doc))
        assert any(i['id']==y['id'] and i['analyze'] for i in call('impact',**third)['items'])
        with closing(engine._conn()) as db:
            assert not db.execute('PRAGMA foreign_key_check').fetchall()
            assert db.execute('SELECT DISTINCT version_no FROM knowledge_label WHERE entry_id=?',(x['id'],)).fetchone()[0]==2
            assert db.execute('SELECT content FROM knowledge_file WHERE id=? AND version=1',(old['id'],)).fetchone()[0]==raw.encode()


if __name__=='__main__':
    test_refresh()
    print('PASS document refresh lifecycle')
