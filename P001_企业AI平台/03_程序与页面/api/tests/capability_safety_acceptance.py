"""Real app HTTP endpoints, fresh temporary databases and a loopback-only TLS fixture."""
import json
import threading
import unittest
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
from live_workspace import app, uid, ROOT
import automation_io_acceptance as fixture
import engine_strategy_acceptance
import capability_center as cc
import automation as auto


class Acceptance(unittest.TestCase):
    def setUp(self):
        transport=fixture.Integrations()
        self.addCleanup(transport.doCleanups)
        transport.setUp()
        self.fixture=transport
        root=transport.root
        class Handler(app.Handler):
            model_db=root/'models.sqlite'
            engine=app.Engine(app.Store(str(root)),str(root),str(ROOT/'web/src/pages'),'ucc-isolated')
            objengine=app.ObjectsEngine(engine.store,str(root),engine.build)
            bizengine=app.BizEngine(engine.store,objengine,engine.build)

        self.h=Handler
        server=app.DevelopmentServer(('127.0.0.1',0),Handler)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        self.origin='http://127.0.0.1:'+str(server.server_port)

    def api(self,path,body=None,expect=None):
        req=urllib.request.Request(self.origin+'/api/'+path,None if body is None else json.dumps(body).encode(),
                                   {'Origin':self.origin,'Content-Type':'application/json'})
        try:
            with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=12) as res:
                result=json.load(res)
        except urllib.error.HTTPError as exc:
            with exc: err=json.load(exc)['error']
            if expect==err['code']:return err
            raise AssertionError(err) from exc
        self.assertIsNone(expect)
        return result

    def post(self,action,reject=None,**kw):
        return self.api('capability-center',dict(action=action,**kw),reject)

    def ready(self,cid):
        self.post('capability.register',id=cid,name=cid,adapter='catalog',contract=cc.CATALOG,standard_id='A')
        self.post('binding.create',id=cid,instance_id='platform')
        self.post('capability.test',id=cid,instance_id='platform')
        self.post('capability.publish',id=cid,confirmed=True)
        self.post('route.create',id='route'+cid,standard_id='A',capability_id=cid,instance_id='platform',conditions={'site':cid})

    def preview(self,cid):
        b=dict(standard_id='A',operation_id=uid(),trace_id=uid(),params={'site':cid},inputs={})
        return dict(b,expected=self.post('route.preview',**b),confirmed=True)

    def test_confirm(self):
        self.ready('A')
        b=self.preview('A')
        for values in [dict(inputs={'x':'never-log-value'}),dict(params={'site':'A','unused':2}),
                       dict(operation_id=uid()),dict(trace_id=uid()),dict(expected=dict(b['expected'],confirmation='fake'))]:
            self.post('invoke','STALE_TARGET',**dict(b,**values))
        with patch.object(cc,'_now',return_value=b['expected']['expires_at']):
            self.post('invoke','STALE_TARGET',**b)
        def send(_):
            try:return self.post('invoke',**b)['trace_id']
            except AssertionError as e:
                self.assertIn('REPLAY',str(e))
                return 'replay'
        with ThreadPoolExecutor(4) as pool:
            results=list(pool.map(send,range(4)))
        self.assertEqual(results.count(b['trace_id']),1)
        snap=self.api('capability-center')
        self.assertEqual(len(snap['calls']),1)
        self.assertNotIn('never-log-value',json.dumps(snap))
        self.assertTrue(any(a['action']=='invoke.blocked' and b['operation_id'] in a['reason'] and b['trace_id'] in a['reason'] for a in snap['audit']))

    def test_unknown(self):
        self.ready('A')
        self.ready('B')
        b=self.preview('A')
        with patch.object(cc,'execute_adapter',side_effect=TimeoutError):
            self.post('invoke','UNKNOWN',**b)
        self.post('invoke','REPLAY',**b)
        self.assertNotEqual(self.preview('A')['expected']['code'],'OK')
        self.post('invoke',**self.preview('B'))
        self.post('review',kind='call',id=b['operation_id'],reference='receipt',verified=True)
        self.post('capability.test',id='A',instance_id='platform')
        self.post('invoke',**self.preview('A'))

    def test_health(self):
        self.ready('A')
        self.ready('B')
        def fail(code):
            b=self.preview('A')
            with patch.object(cc,'execute_adapter',side_effect=cc.ApiError(502,code,'injected')):
                self.post('invoke',code,**b)
        fail('HTTP_503')
        self.post('invoke',**self.preview('B'))
        self.post('capability.test',id='A',instance_id='platform')
        for _ in range(cc.POLICY['failure_limit']):
            self.assertEqual(self.preview('B')['expected']['code'],'OK')
            fail('CONNECT_REFUSED')
        self.assertNotEqual(self.preview('B')['expected']['code'],'OK')
        self.post('capability.test',id='A',instance_id='platform')
        self.post('invoke',**self.preview('B'))

    def test_admission(self):
        f=self.fixture
        ref=f.register('WRITE','/apply',{'reference':'string'},fixture.io.OUT,{})
        prepared=[]
        def prepare(target,permission=True):
            result=self.api('coordination/tasks',dict(action='adoption.prepare',strategyId='scope',strategyVersion=1,
               decisionResult=dict(version=1,contextVersion='v1',recommended=True),decisionVersion=1,contextVersion='v1',
               mode='formal',sourceRef='sample',mappings=[dict(sourceField='x',targetField='y')],
               outputSchema='strategy.v1',permissionEvidence=permission,writeCapability=target))
            prepared.append(result)
            return result['status']
        self.assertEqual(prepare(ref),'prepared')
        self.assertFalse(prepared[0]['checks']['writeAuthorized'])
        link=dict(adoptionId=prepared[0]['adoption_id'])
        self.api('coordination/tasks',dict(action='adoption.commit',confirmed=True,**link),expect='ADOPTION_EVIDENCE_REQUIRED')
        self.api('coordination/tasks',dict(action='adoption.feedback',receiptStatus='completed',**link),expect='ADOPTION_CONFLICT')
        self.assertEqual(self.api('coordination/tasks',dict(action='adoption.get',**link))['status'],'prepared')
        with patch.object(cc,'_now',return_value=cc._now()+cc.POLICY['evidence_seconds']+1):
            self.assertEqual(prepare(ref),'failed')
        self.post('capability.register',id='WRITE',previous=1,adapter='write',name='draft',
                  contract=dict(cc.CATALOG,path='/apply',method='POST',inputs={'reference':'string'},outputs=fixture.io.OUT))
        for changes in [dict(id='none'),dict(version=2),dict(instance_id='other'),dict(auth_id='other'),dict(scope='other')]:
            self.assertEqual(prepare(dict(ref,**changes)),'failed')
        self.assertEqual(prepare(ref,False),'failed')
        with patch.dict(cc.POLICY,automation_writes={}):
            self.assertEqual(prepare(ref),'failed')
        refs=self.post('impact',capability_id='WRITE',version=1,instance_id='local')['references']
        self.assertEqual(sum(r['kind']=='strategy_adoption' for r in refs),1)
        revoke=dict(action='adoption.revoke',operationId=uid(),**link)
        revoked=self.api('coordination/tasks',revoke)
        self.assertFalse(revoked['result']['externalCancellationConfirmed'])
        self.assertEqual(self.api('coordination/tasks',revoke)['audit'],revoked['audit'])
        self.api('coordination/tasks',dict(revoke,reason='changed'),expect='ADOPTION_CONFLICT')
        self.post('capability.disable',id='WRITE',confirmed=True)
        self.assertEqual(prepare(ref),'failed')
        self.assertFalse(f.server.sent)

    def test_resource(self):
        self.ready('A')
        self.ready('B')
        def fixed(cid,key):
            request=self.preview(cid)
            request['expected'].pop('confirmation')
            request['expected'].pop('expires_at')
            return cc.invoke(self.h,request,fixed=True,resource=key)
        with patch.object(cc,'execute_adapter',side_effect=TimeoutError),self.assertRaises(cc.ApiError):
            fixed('A','shared')
        with self.assertRaises(cc.ApiError) as denied: fixed('B','shared')
        self.assertEqual(denied.exception.code,'REVIEW_REQUIRED')
        self.assertIn('output',fixed('B','independent'))

    def test_two_instances(self):
        # Drop a real loopback connection after receiving the request.
        origin=cc.POLICY['approved_origins'][0]
        self.post('instance.create',id='second',provider_id='directory',name='second',environment='test',endpoint_ref=origin)
        self.post('instance.activate',id='second')
        self.post('capability.register',id='shared',name='shared',adapter='https',contract=dict(cc.CATALOG,path='/methods'))
        for iid in ('local','second'):
            self.post('binding.create',id='shared',instance_id=iid)
            self.assertEqual(self.post('capability.test',id='shared',instance_id=iid,confirmed=True)['status'],'passed')
        self.post('capability.publish',id='shared',confirmed=True)
        def preview(iid):
            b=dict(standard_id='shared',instance_id=iid,operation_id=uid(),trace_id=uid())
            return dict(b,expected=self.post('route.preview',**b),confirmed=True)
        req=preview('local')
        def drop(handler):
            handler.close_connection=True
        with patch.object(fixture.Endpoint,'do_GET',drop):
            self.post('invoke','UNKNOWN',**req)
        self.assertNotEqual(preview('local')['expected']['code'],'OK')
        self.post('invoke','REPLAY',**req)
        self.post('invoke',**preview('second'))
        self.assertCountEqual([c['status'] for c in self.api('capability-center')['calls']],['completed','unknown'])
        self.post('review',id=req['operation_id'],kind='call',verified=True,reference='checked')
        self.post('capability.test',id='shared',instance_id='local',confirmed=True)
        self.post('invoke',**preview('local'))
        self.assertEqual(len(self.api('capability-center')['calls']),3)

    def test_auth(self):
        # Only credential retrieval is replaced. Actual TLS transport targets localhost.
        self.enterContext(patch.object(cc,'credential',return_value={}))
        for cid in ('A','B'):
            self.post('auth.create',id=cid,instance_id='local',account='tester',ref=cid)
            self.post('capability.register',id=cid,name=cid,adapter='https',contract=dict(cc.CATALOG,path='/methods'))
            self.post('binding.create',id=cid,instance_id='local',auth_id=cid)
            test=self.post('capability.test',id=cid,instance_id='local',confirmed=True)
            self.assertEqual(test['status'],'passed',test)
            self.post('capability.publish',id=cid,confirmed=True)
        def direct(cid):
            b=dict(standard_id=cid,instance_id='local',operation_id=uid(),trace_id=uid())
            return dict(b,expected=self.post('route.preview',**b),confirmed=True)
        b=direct('A')
        self.post('auth.rotate',id='A',account='changed',ref='replacement',confirmed=True,account_confirmed=True)
        self.assertTrue(any(x['action']=='auth.binding' for x in self.api('capability-center')['audit']))
        self.post('impact','INVALID_REQUEST',capability_id='A',version=1,instance_id='local',auth_id='B')
        self.post('invoke','STALE_TARGET',**b)
        with patch.object(fixture.Endpoint,'do_GET',lambda handler:handler.send_error(401)):
            self.post('invoke','AUTH_FAILED',**direct('A'))
        self.assertNotEqual(direct('A')['expected']['code'],'OK')
        self.post('invoke',**direct('B'))
        # Real HTTP error on A must leave B usable.
        self.post('capability.test',id='A',instance_id='local',confirmed=True)
        with patch.object(fixture.Endpoint,'do_GET',lambda handler:handler.send_error(503)):
            self.post('invoke','HTTP_503',**direct('A'))
        self.post('invoke',**direct('B'))
        self.post('instance.disable',id='local')
        cc.tick(self.h)
        self.assertNotEqual(direct('B')['expected']['code'],'OK')
        self.assertEqual(len(self.api('capability-center')['calls']),4)

    def test_import(self):
        origin=cc.POLICY['approved_origins'][0]
        for iid,url in [('other','https://other.invalid'),('same',origin)]:
            self.post('instance.create',id=iid,provider_id='directory',name=iid,environment='test',endpoint_ref=url)
            self.post('instance.activate',id=iid)
        content={'content':{'application/json':{'schema':{'type':'object','properties':{'code':{'type':'string'}}}}}}
        op=dict(operationId='readItems',requestBody=content,responses={'200':content})
        doc=dict(openapi='3.0.3',paths={'/methods':dict(post=op)})
        def classify(iid):
            return self.post('openapi.preview',document=doc,instance_id=iid)['items'][0]['adapter']
        self.assertEqual(classify('local'),'write')
        with patch.dict(cc.POLICY,read_post_urls=[origin+'/methods']):
            self.assertEqual(classify('local'),'https')
            self.assertEqual(classify('other'),'write')
            self.post('openapi.import',instance_id='local',document=doc,selected=['readItems'])
            self.post('discovery.sync',instance_id='local',document=doc)
            found=self.api('capability-center')['discoveries'][0]
            self.post('discovery.accept',id=found['id'],digest=found['digest'],confirmed=True)
            caps=[x for x in self.api('capability-center')['capabilities'] if x['id'] in ('readItems',found['id'])]
            self.assertEqual([x['adapter'] for x in caps],['https','https'])
            for c in caps:
                self.post('binding.create','INVALID_REQUEST',id=c['id'],instance_id='same')
                self.post('binding.create',id=c['id'],instance_id='local')
        self.assertEqual(classify('local'),'write')
        self.post('capability.test','ORIGIN_DENIED',id='readItems',instance_id='local',confirmed=True,inputs={'code':'x'})

    def test_strategy(self):
        engine_strategy_acceptance.run(self.api)

    def test_scoped_impact(self):
        self.ready('A')
        self.ready('B')
        path='flows/capabilities'
        owner=self.api(path,dict(action='derive',name='by route',capability_id='A',version=1))
        refs=self.post('impact',capability_id='B',version=1,instance_id='platform')['references']
        self.assertTrue(any(r['id']==owner['id'] and r['via']=='A' and r['readonly'] for r in refs))
        self.assertFalse(self.post('impact',capability_id='B',version=1,instance_id='local')['references'])

    def test_automation(self):
        self.ready('A')
        task=self.fixture.act('task',name='fixed',target=dict(kind='capability',id='A',version=1,instance_id='platform'),
                              inputs={},triggers=[dict(kind='manual')])
        task=self.fixture.act('enable',**task)
        self.fixture.act('run',key='0',**task)
        auto.tick(self.fixture.h)
        job=self.fixture.act('read')['jobs'][0]
        self.assertEqual(job['state'],'completed',job)
        records=self.api('capability-center')['calls']
        self.assertEqual(records[0]['operation_id'],job['attempts'][0]['operation_id'])
        refs=self.post('impact',capability_id='A',version=1,instance_id='platform')['references']
        self.assertTrue({'task_template','automated'}<={r['kind'] for r in refs})
        self.assertNotIn('automated',{r['kind'] for r in self.post('impact',capability_id='A',version=1,instance_id='local')['references']})

if __name__=='__main__':
    unittest.main(verbosity=2)
