"""Local transport and durable ledger acceptance. Never contact business hosts."""
from capability_https_acceptance import (server_tls,Catalog,cc,Path,ThreadingHTTPServer,threading,os,patch,SimpleNamespace,tempfile,json,urlsplit,fetch_methods)
from urllib.parse import parse_qs
import time,unittest,uuid
import coordination as co
import automation as a
import automation_io as io

class Endpoint(Catalog):
    def log_message(self,*args):pass
    def do_GET(self):
        url=urlsplit(self.path)
        q=parse_qs(url.query)
        if url.path=='/probe':self.reply(dict(protocol=io.PROTOCOL,idempotent=True,lookup=True,compensate=True))
        elif url.path=='/status':self.reply(self.server.log[q['operation_id'][0]])
        elif url.path=='/history':
            stamp=int(q['as_of'][0])
            self.reply(dict(as_of=stamp+getattr(self.server,'drift',0),evidence=self.server.evidence))
        elif url.path=='/events':
            rows=[] if q.get('cursor') else [dict(id='registry',event='changed',fields={})]
            self.reply(dict(events=rows,cursor='registry'))
        else:super().do_GET()
    def do_POST(self):
        data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        op=self.headers['Idempotency-Key']
        directory=self.server.directory
        path=directory/(op+'.receipt')
        self.server.sent.append(op)
        if self.path=='/apply':
            path.write_text(data['reference'])
            if self.server.reject:
                path.unlink()
                self.server.reject=False
                self.reply(dict(operation_id=op,status='retryable',receipt='refused'))
                return
        elif self.path=='/undo':
            (directory/(data['operation_id']+'.receipt')).unlink()
        else:return self.send_error(404)
        self.server.log[op]=dict(operation_id=op,status='completed',receipt=path.name)
        if self.server.lose:
            self.server.lose=False
            return self.send_error(503)
        self.reply(self.server.log[op])


class Integrations(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.h=SimpleNamespace(engine=SimpleNamespace(data_dir=self.root))
        self.server=s=ThreadingHTTPServer(('127.0.0.1',0),Endpoint)
        s.directory=self.root
        s.log={};s.sent=[];s.lose=False;s.reject=False
        s.evidence='revision-'+str(fetch_methods.catalog(self.root)['revision'])
        ctx,cert=server_tls(self.root)
        s.socket=ctx.wrap_socket(s.socket,server_side=True)
        self.addCleanup(s.server_close)
        self.addCleanup(s.shutdown)
        threading.Thread(target=s.serve_forever,daemon=True).start()
        origin='https://localhost:'+str(s.server_port)
        approved=dict(url=origin+'/apply',environment='test',enabled=True,approval='local-transport',
                      scope='temporary-directory',expires=int(time.time())+600,protocol=io.PROTOCOL,
                      probe='/probe',lookup='/status',compensate='/undo')
        self.enterContext(patch.dict(os.environ,SSL_CERT_FILE=str(cert)))
        self.enterContext(patch.dict(cc.POLICY,approved_origins=[origin],automation_writes={'WRITE@1@local':approved}))
        a.init(self.h)
        self.runcc('provider.create',id='directory',name='本机目录',kind='https')
        self.runcc('instance.create',id='local',provider_id='directory',environment='test',name='本机隔离',endpoint_ref=origin)
        self.runcc('instance.activate',id='local')

    def runcc(self,action,**b):return cc._write(self.h,action,b)
    def checked(self,**fields):
        proof=self.act('check',**fields)['proof']
        return self.act('batch',proof=proof,**fields)
    def act(self,action,**b):return a.handle(self.h,dict(action=action,operation_id=uuid.uuid4().hex,reason='隔离核验',confirmed=True,**b))
    def register(self,cid,path,inputs,outputs,values):
        write=cid=='WRITE'
        contract=dict(cc.CATALOG,inputs=inputs,outputs=outputs,path=path,method='POST' if write else 'GET')
        self.runcc('capability.register',id=cid,name=cid,contract=contract,adapter='write' if write else 'https')
        self.runcc('binding.create',id=cid,instance_id='local')
        if write:
            with self.assertRaises(cc.ApiError):self.runcc('capability.publish',id=cid,confirmed=True)
        test=self.runcc('capability.test',id=cid,instance_id='local',confirmed=True,write_probe=write,inputs=values)
        self.assertEqual(test['status'],'passed',test)
        self.runcc('capability.publish',id=cid,confirmed=True)
        return dict(id=cid,version=1,instance_id='local')
    def prepare(self,refs):
        spec=self.register('WRITE','/apply',{'reference':'string'},io.OUT,{})
        p=self.act('task',name='隔离目录写入',target=dict(spec,kind='write'),inputs=dict(references=refs),triggers=[dict(kind='manual')])
        self.act('enable',**p)
        with self.assertRaises(cc.ApiError):self.act('run',key='0',**p)
        return dict(p,key='0',ack='temporary-directory',references=refs)
    def test_write_reconcile_and_compensate(self):
        fields=self.prepare(['catalog-v1'])
        self.server.lose=True
        j=self.act('run',**fields)
        a.tick(self.h)
        job=self.act('read')['jobs'][0]
        self.assertEqual(job['state'],'unknown',job)
        with self.assertRaises(cc.ApiError):self.act('run',**fields)
        args=dict(id=j['id'],items=[job['items'][0]['operation_id']])
        self.assertEqual(self.act('reconcile',**args)['state'],'completed')
        self.assertEqual(len(self.server.sent),1)
        self.assertTrue((self.root/(args['items'][0]+'.receipt')).exists())
        self.assertEqual(self.act('compensate',ack=fields['ack'],**args)['state'],'compensated')
        self.assertFalse((self.root/(args['items'][0]+'.receipt')).exists())
        with self.assertRaises(cc.ApiError):self.act('compensate',ack=fields['ack'],**args)
    def test_partial(self):
        fields=self.prepare(['methods-v1','methods-v2'])
        self.server.reject=True
        j=self.act('run',**fields)
        a.tick(self.h)
        job=self.act('read')['jobs'][0]
        self.assertEqual(job['state'],'partial',job)
        self.checked(command='retry',ids=[j['id']],retry_writes=True)
        a.tick(self.h)
        self.assertEqual(self.act('read')['jobs'][0]['state'],'completed')
        ops=self.server.sent
        self.assertEqual(ops,[ops[0],ops[1],ops[0]])
        self.assertNotEqual(ops[0],ops[1])
    def test_history_and_feed(self):
        spec=self.register('ASOF','/history',{'as_of':'integer'},{'as_of':'integer','evidence':'string'},{'as_of':a.now()})
        feed=self.register('FEED','/events',{'cursor':'string'},{'cursor':'string','events':'array'},{'cursor':''})
        first=a.now()-300
        p=self.act('task',name='历史目录依据',target=dict(spec,kind='history'),start=first,
                   triggers=[dict(kind='once',first=first),dict(kind='event',event='changed',feed=feed)])
        self.act('enable',**p)
        with co.ledger(self.h) as db:
            cc.put(db,'time_cursor',p['id']+'.1.0',dict(next=first))
        a.tick(self.h)
        gap=self.act('read')['jobs'][0]
        self.assertEqual(gap['state'],'missed')
        self.checked(ids=[gap['id']],command='recover')
        a.tick(self.h)
        done=self.act('read')['jobs'][0]
        self.assertEqual(done['period']['as_of'],first,done)
        self.assertEqual(done['period']['evidence'],self.server.evidence)
        io.poll(self.h)
        io.poll(self.h)
        view=self.act('read')
        self.assertEqual(len(view['jobs']),2,view['feeds'])
        self.assertEqual(view['feeds'][0]['cursor'],'registry')
        self.server.drift=1
        a.tick(self.h)
        invalid=self.act('read')['jobs'][0]
        self.assertEqual((invalid['state'],invalid['note']),('failed','PERIOD_MISMATCH'))
    def test_cancel_releases_only_unsent(self):
        fields=self.prepare(['catalog-v1'])
        job=self.act('run',**fields)
        self.checked(command='cancel',ids=[job['id']])
        self.assertEqual(self.act('run',**fields)['state'],'queued')
        self.assertFalse(self.server.sent)
        with patch.dict(cc.POLICY,automation_writes={}):
            a.tick(self.h)
        self.assertFalse(self.server.sent)

if __name__=='__main__':
    unittest.main()
