"""Isolated test: pass exact approved filename and optional Playwright test script.
Only reads matching metadata and blocks. No original file bytes, no real model calls.
"""
import sys,os,socket,tempfile,pathlib,json,sqlite3,subprocess,time,urllib.request,threading
from contextlib import closing
from unittest.mock import patch
from pathlib import Path
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/'api/src/modules/brain'))
import app,knowledge,knowledge_creation as kc,knowledge_semantic as ks,model_assist
from engine import ApiError
from types import SimpleNamespace

def denies(f):
    try:f()
    except ApiError:return
    raise AssertionError('invalid candidate accepted')


def simulated(cfg,payload):
    data=json.loads(json.loads(payload)['messages'][1]['content'])
    f=data['fragments'][0]
    quote=f['text']
    fields=f.get('fields',{})
    term=kc.aliases(fields.get('term') or fields.get('name') or quote)[0]
    return json.dumps(dict(items=[dict(kind=k,value=term if k=='术语' else '测试'+k,reason='模拟响应，仅用于检验引用',fragment=f['id'],quote=quote) for k in data['kinds']]+
        [dict(kind='关系',value='伪造',fragment=f['id'],quote='不存在的原文引文',reason='反例')]))


with tempfile.TemporaryDirectory(prefix='P001-creation-') as tmp:
    engine=knowledge.KnowledgeEngine(tmp)
    path=Path(os.environ['LOCALAPPDATA'])/'P001/development-02/ingest.db'
    with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as src,closing(engine._conn()) as db,db:
        matches=src.execute("SELECT id,version,name,digest,parser,created,X'',warnings,count FROM knowledge_file WHERE name=? AND id NOT IN (SELECT id FROM knowledge_trash) ORDER BY version DESC",(sys.argv[1],)).fetchall()
        assert matches and len({x[0] for x in matches})==1
        row=matches[0]
        uid,v=row[:2]
        assert src.execute('select state from knowledge_review where id=? and version=?',(uid,v)).fetchone()==('已通过',)
        db.execute('insert into knowledge_file values(?,?,?,?,?,?,?,?,?)',row)
        db.executemany('insert into knowledge_block values(?,?,?,?,?,?,?)',src.execute('select * from knowledge_block where id=? and version=?',(uid,v)))
        for system in src.execute('select s.* from knowledge_system s join knowledge_owner o on s.id=o.system_id where o.id=? and version=?',(uid,v)):
            db.execute('insert into knowledge_system values(?,?)',system)
            db.execute('insert into knowledge_owner values(?,?,?)',(uid,v,system[0]))
        base=dict(id=uid,version=v)
        denies(lambda:kc.input_page(db,base))
        db.execute("insert into knowledge_review values(?,?,'已通过')",(uid,v))
        result=kc.input_page(db,base)
        print('fragments',result['total'],'suggestions',result['suggestions'])
        db.execute('SAVEPOINT other_source')
        db.execute("insert into knowledge_file values('maintenance',1,'maintenance.csv','isolated',1,'test',X'','[]',1)")
        db.execute("insert into knowledge_review values('maintenance',1,'已通过')")
        cells=dict(title='检修工单',code='WO',description='设备维修任务')
        db.execute("insert into knowledge_block values('maintenance',1,1,'line 1','','检修工单',?)",(json.dumps(cells),))
        other=kc.input_page(db,dict(id='maintenance',version=1))
        assert other['suggestions']==dict(name='title',code='code',definition='description')
        db.execute('ROLLBACK TO other_source')
        db.execute('RELEASE other_source')
        print('PASS: unrelated maintenance columns')
        p=result['items'][0]
    b=dict(base,purpose='knowledge',mode='create',goal='整理',fragments=[dict(n=p['n'],text=p['text'])])
    cfg=dict(url='https://fixture.invalid',model='isolated')
    h=SimpleNamespace(knowledge=engine)
    payload,digest=ks.prompt(h,b,cfg)
    assert ks.prompt(h,dict(b,goal='其他'),cfg)[1]!=digest
    denies(lambda:ks.prompt(h,dict(b,fragments=[dict(n=p['n'],text='伪造原文')]),cfg))
    result=ks.parse_result(simulated(cfg,payload),b,'fixture',cfg['model'])
    assert result['rejected']==1 and len(result['items'])==5
    ks.record(engine,result,b)
    with closing(engine._conn()) as db:
        for item in result['items']:ks.verify(db,item)
        denies(lambda:ks.verify(db,dict(result['items'][0],target=['伪造','概念',''])))
    fields={'term':'工单、WO；任务单（内部，外部）','definition':'维修任务明细'}
    assert kc.verified_terms('工单, WO',fields['term'],fields)==['工单','WO']
    assert kc.verified_terms('维修任务明细','维修任务明细',fields)==[]
    refs=dict(name='设备工单',code='WO')
    assert kc.resolve_anchor('@name',['设备工单','概念',''],refs,'设备工单 WO')
    assert kc.resolve_anchor('@mapping',['','映射','设备工单 → WO'],refs,'设备工单 WO')
    assert not kc.resolve_anchor('@mapping',['','映射','设备工单 → TX'],refs,'设备工单 WO')
    assert not kc.resolve_anchor('@name',['其他','概念',''],refs,'设备工单 WO')
    assert kc.aliases(fields['term'])==['工单','WO','任务单（内部，外部）']
    assert kc.aliases('“One, Two”;ABC;ABC')==['One, Two','ABC']
    assert not kc.verified_terms('没有依据','无',fields)
    print('PASS: review, digest, fragment, five types, invalid quote, altered target')
    if len(sys.argv)>2:
        script=sys.argv[2]
        with closing(sqlite3.connect(Path(tmp)/'model_calls.sqlite')) as calls,calls:
            calls.execute('create table settings(id INTEGER PRIMARY KEY,config TEXT,enabled INTEGER)')
            calls.execute('insert into settings values(1,?,1)',(json.dumps(cfg),))
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        url='http://127.0.0.1:'+str(port)
        sys.argv=['app.py','--data-dir',tmp,'--site-dir',str(root/'web/src/pages'),'--port',str(port),'--standby']
        with patch.object(model_assist,'invoke',simulated):
            server=app.DevelopmentServer
            servers=[]
            def start(*a,**kw):
                s=server(*a,**kw)
                servers.append(s)
                return s
            with patch.object(app,'DevelopmentServer',start):
                t=threading.Thread(target=app.main,daemon=True)
                t.start()
                try:
                    for _ in range(80):
                        if servers:break
                        time.sleep(.1)
                    assert servers
                    subprocess.run(['node',script,url],check=True)
                finally:
                    if servers:servers[0].shutdown()
                    t.join(timeout=5)
                    import logging,service_owner
                    logging.shutdown()
                    service_owner._locks.pop((Path(tmp)/'.platform-owner.lock').resolve()).close()
