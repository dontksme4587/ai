"""Isolated lifecycle checks. No user DB, external providers or business samples."""
from pathlib import Path
from contextlib import closing
import sys, tempfile, unittest, sqlite3, json
from types import SimpleNamespace
base = Path(__file__).resolve().parents[1]/"src/modules"
sys.path[:0] = [str(base), str(base/"brain")]
import capability_center as cc
from engine import ApiError
import fetch_methods, capability_registry

class Center(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.h = SimpleNamespace(engine=SimpleNamespace(data_dir=Path(temp.name)))
        self.state = cc.snapshot(self.h)
    def run_action(self, action, **body):
        return cc._write(self.h, action, body)
    def reject(self, action, **body):
        with self.assertRaises(ApiError):
            self.run_action(action, **body)
    def test_no_forgery(self):
        self.reject('capability.test', capability_id='D01.SQL', version=1, status='passed')
        self.reject('capability.publish',id='D01.SQL',version=1,confirmed=True)
        self.reject('provider.create',id='P',name='P',kind='http',password='forbidden')
        self.reject('instance.health',id='platform',health='healthy')
        self.assertEqual({x['id'] for x in self.state['capabilities']}, set(fetch_methods.BUILTIN)|{x['capability_id'] for x in capability_registry.records()})
    def test_lifecycle(self):
        c=dict(id='READ.METHODS',name='取数方式列表',adapter='catalog',contract=cc.CATALOG)
        self.run_action('capability.register',**c)
        self.reject('capability.register',**c)
        fields=dict(id=c['id'],version=1)
        self.reject('capability.publish',**fields,confirmed=True)
        bind=dict(**fields,instance_id='platform')
        self.run_action('binding.create',**bind)
        test=self.run_action('capability.test',**bind)
        self.assertEqual(test['status'],'passed')
        self.reject('capability.publish',**fields)
        self.run_action('capability.publish',**fields,confirmed=True)
        self.run_action('route.create',id='first',standard_id=c['id'],capability_id=c['id'],capability_version=1,instance_id='platform',conditions={'region':'east'})
        self.run_action('route.create',id='rest',standard_id=c['id'],capability_id=c['id'],capability_version=1,instance_id='platform',conditions={})
        def preview(region):
            return cc.route_preview(self.h,dict(standard_id=c['id'],params=dict(region=region),operation_id='op1',trace_id='trace1'))
        self.assertEqual(preview('east')['route']['id'],'first')
        self.assertEqual(preview('west')['route']['id'],'rest')
        old_choice=preview('east')
        self.run_action('route.order',standard_id=c['id'],ids=['rest','first'])
        self.assertEqual(preview('east')['route']['id'],'rest')
        self.reject('invoke',standard_id=c['id'],params={'region':'east'},operation_id='stale',trace_id='stale',confirmed=True,expected=old_choice)
        with closing(cc.connect(self.h)) as db, db:
            db.execute("INSERT INTO cc_tests VALUES('unknown',?,1,'platform','local_read','unknown','{}',0,NULL)",(c['id'],))
        self.assertNotEqual(preview('east')['code'],'OK')
        self.reject('capability.test',**bind)
        self.run_action('review',id='unknown',kind='test',verified=True,reference='checked')
        self.run_action('capability.test',**bind)
        result=self.run_action('invoke',expected=preview('east'),standard_id=c['id'],params={'region':'east'},operation_id='op1',trace_id='trace1',confirmed=True)
        self.assertEqual(result['output']['revision'],0)
        self.reject('invoke',standard_id=c['id'],params={'region':'east'},operation_id='op1',trace_id='trace2',confirmed=True)
        self.assertEqual(len(cc.snapshot(self.h)['calls']),1)
        self.assertFalse(cc.impact(self.h,c['id'])['deletable'])
        self.reject('capability.delete',**fields)
        self.run_action('capability.register',**c,previous=1)
        import coordination as co
        d=co.capability_flow(self.h,dict(action='derive',name='读取方式',capability_id=c['id'],version=1,instance_id='platform'))
        for action in ('validate','publish','enable'):
            co.capability_flow(self.h,dict(action=action,id=d['id'],version=1))
        self.assertEqual(co.capability_flow(self.h,dict(action='run',id=d['id'],version=1,expected=cc.route_preview(self.h,dict(standard_id=c['id'],instance_id='platform',operation_id='fop',trace_id='ft',owner=dict(kind='cap_flow',id=d['id'],version=1))),operation_id='fop',trace_id='ft',confirmed=True))['output']['revision'],0)
        self.run_action('capability.disable',**fields,confirmed=True)
        self.reject('binding.create',**bind)
        self.assertEqual(preview('east')['code'],'TARGET_UNAVAILABLE')
        self.assertTrue(cc.snapshot(self.h)['audit'])
    def test_abstract_and_fallback(self):
        import coordination as co
        self.run_action('capability.register',id='methods',name='方式目录标准',adapter='standard',contract=cc.CATALOG)
        self.run_action('capability.test',id='methods')
        self.run_action('capability.publish',id='methods',confirmed=True)
        def ready(cid,v):
            a=dict(id=cid,version=v)
            self.run_action('capability.register',**a,name='读取方式',standard_id='methods',adapter='catalog',contract=cc.CATALOG,previous=v-1)
            self.run_action('binding.create',**a,instance_id='platform')
            self.run_action('capability.test',**a,instance_id='platform')
            self.run_action('capability.publish',**a,confirmed=True)
        ready('first',1)
        ready('second',1)
        self.run_action('route.create',id='path',standard_id='methods',capability_id='first',instance_id='platform',
                        backup=dict(capability_id='second',instance_id='platform'),conditions={'area':'east'})
        b=dict(standard_id='methods',params=dict(area='east'))
        d=co.capability_flow(self.h,dict(action='derive',name='按路由',capability_id='methods',version=1))
        self.assertTrue(any(x.get('via')=='methods' for x in cc.impact(self.h,'first')['references']))
        for cmd in ('validate','publish','enable'):
            co.capability_flow(self.h,dict(action=cmd,id=d['id'],version=1,params=b['params']))
        self.assertEqual(cc.route_preview(self.h,dict(standard_id='methods'))['code'],'NO_MATCH')
        self.run_action('capability.disable',id='first',version=1,confirmed=True)
        route=cc.route_preview(self.h,dict(b,operation_id='op',trace_id='trace'))
        self.assertEqual(route['status'],'fallback')
        self.run_action('invoke',**b,expected=route,confirmed=True,trace_id='trace',operation_id='op')
        hist=cc.snapshot(self.h)['calls'][0]
        self.assertEqual([a['status'] for a in hist['attempts']],['blocked','completed'])
        self.assertEqual(cc.route_preview(self.h,dict(b,unknown=True))['code'],'TARGET_UNAVAILABLE')
        ready('second',2)
        with closing(cc.connect(self.h)) as db,db:
            db.execute("UPDATE cc_tests SET expires=1 WHERE capability_id='second' AND capability_version=1")
        self.assertEqual(cc.route_preview(self.h,b)['code'],'TARGET_UNAVAILABLE')
    def test_progress(self):
        self.run_action('capability.register',id='batch',adapter='catalog',contract=cc.CATALOG,name='取数方式目录')
        self.run_action('binding.create',id='batch',instance_id='platform')
        args=dict(id='batch',version=1,instance_ids=['platform'],operation_id='batch001',confirmed=True)
        self.run_action('test.start',**args)
        import time
        for i in range(100):
            job=self.run_action('test.progress',job_id='batch001')
            if job['status']!='running': break
            time.sleep(.03)
        self.assertEqual((job['done'],job['total'],job['status']),(1,1,'passed'))
        self.assertTrue(job['items'][0]['checks'])
        self.assertEqual(job['progress']['passed'],3)
        self.reject('test.start',**dict(args,operation_id='retry_ok',retry_of=job['id']))
        self.reject('test.start',**args)
        self.reject('sandbox.prepare',id='batch',instance_id='platform')
    def test_inline_and_upgrade(self):
        import coordination as co
        b=dict(action='register',name='编排内目录',id='inline',adapter='catalog',contract=cc.CATALOG,operation_id='inline_node')
        for i in range(2):
            d=co.capability_flow(self.h,b)
            self.assertEqual(d['status'],'draft')
        self.reject('capability.publish',id='inline',confirmed=True)
        for v in [1,2]:
            if v==2: self.run_action('capability.register',id='inline',name='编排内目录',adapter='catalog',contract=cc.CATALOG,previous=1)
            self.run_action('binding.create',id='inline',version=v,instance_id='platform')
            self.run_action('capability.test',id='inline',version=v,instance_id='platform')
            self.run_action('capability.publish',id='inline',version=v,confirmed=True)
            self.run_action('route.create',id='rule'+str(v),standard_id='inline',standard_version=v,capability_id='inline',capability_version=v,instance_id='platform')
            if v==1:
                for cmd in ('validate','publish','enable'):
                    co.capability_flow(self.h,dict(action=cmd,id=d['id'],version=1))
        t=co.capability_flow(self.h,dict(action='task',name='目录核对',id=d['id'],version=1))
        for cmd in ('validate','publish','enable'):
            co.capability_flow(self.h,dict(action=cmd,id=t['id'],version=1,kind='cap_task'))
        exp=cc.route_preview(self.h,dict(standard_id='inline',standard_version=1,operation_id='task_op',trace_id='task_trace',owner=dict(kind='cap_task',id=t['id'],version=1)))
        receipt=co.capability_flow(self.h,dict(action='run',kind='cap_task',id=t['id'],version=1,
                  operation_id='task_op',trace_id='task_trace',expected=exp,confirmed=True))
        self.assertEqual(receipt['trace_id'],'task_trace')
        with co.ledger(self.h) as db:
            evidence=co.strategy_evidence(db,'task_op')
            self.assertEqual(evidence['capability_refs'][0]['capability_version'],1)
            self.assertEqual(cc.get(db,'call','task_op')['task_id'],t['id'])
        co.capability_flow(self.h,dict(action='upgrade',capability_id='inline',version=2,ids=[d['id']],
                            owners=[dict(kind='cap_task',id=t['id'],version=1)]))
        with co.ledger(self.h) as db:
            self.assertEqual([(x['status'],x['version']) for x in co.resources(db,'cap_task')],[('draft',2),('active',1)])
        with co.ledger(self.h) as db:
            rows=co.resources(db,'cap_flow')
            self.assertEqual([(x['status'],x['capability_refs'][0]['capability_version']) for x in rows],[('draft',2),('active',1)])
    def test_openapi_supported_methods(self):
        definition={'openapi':'3.0.1','paths':{'/catalog':{
            'get':{'operationId':'lookup'},'delete':{'operationId':'remove'},
            'post':{'operationId':'add','requestBody':{'content':{'application/json':{'schema':{
                'properties':{'code':{'type':'string'}}}}}}}}}}
        result=self.run_action('openapi.preview',document=definition)
        self.assertEqual([x['id'] for x in result['items']],['lookup','add'])
        self.assertEqual(result['items'][1]['contract']['inputs'],{'code':'string'})
        self.reject('openapi.import',document=definition,selected=['remove'])
        self.run_action('openapi.import',document=definition,selected=['lookup'])
        self.assertEqual(next(x for x in cc.snapshot(self.h)['capabilities'] if x['id']=='lookup')['state'],'draft')

    def test_discovery(self):
        schema={'type':'object','properties':{'revision':{'type':'integer'}}}
        doc={'openapi':'3.1.0','components':{'schemas':{'Result':schema}},'paths':{'/methods/{code}':{
          'get':{'operationId':'methods','parameters':[{'name':'code','in':'path','schema':{'type':'string'}}],
                 'responses':{'200':{'content':{'application/json':{'schema':{'$ref':'#/components/schemas/Result'}}}}}}}}}
        row=self.run_action('openapi.preview',document=doc)['items'][0]
        self.assertEqual(row['contract']['inputs'],{'code':'string'})
        self.assertEqual(row['contract']['outputs'],{'revision':'integer'})
        self.run_action('provider.create',id='source',name='接口目录',kind='https')
        self.run_action('instance.create',id='site',provider_id='source',name='目标',environment='test',endpoint_ref='https://example.invalid')
        self.run_action('instance.activate',id='site')
        doc['servers']=[dict(url='https://other.invalid')]
        args=dict(instance_id='site',document=doc)
        from unittest.mock import patch
        with patch.dict(cc.POLICY,approved_origins=['https://other.invalid']):
            self.run_action('discovery.sync',**args)
        candidates=cc.snapshot(self.h)['instance_candidates']
        self.assertEqual(len(candidates),1)
        self.assertEqual(candidates[0]['status'],'pending')
        self.assertFalse(any(x['endpoint_ref']=='https://other.invalid' for x in cc.snapshot(self.h)['instances']))
        self.run_action('discovery.sync',**args)
        self.run_action('discovery.sync',**args)
        with patch.dict(cc.POLICY,approved_origins=['https://other.invalid']):
            self.run_action('discovery.instance',candidate=candidates[0]['id'],confirmed=True,id='other',name='备选实例',environment='test')
        self.assertEqual(next(x for x in cc.snapshot(self.h)['instances'] if x['id']=='other')['status'],'pending')
        found=cc.snapshot(self.h)['discoveries']
        self.assertEqual(len(found),1)
        self.assertEqual(found[0]['status'],'pending')
        self.run_action('discovery.accept',id=found[0]['id'],digest=found[0]['digest'],confirmed=True)
        self.assertEqual(next(c for c in cc.snapshot(self.h)['capabilities'] if c['id']==found[0]['item']['id'])['state'],'draft')
        self.run_action('capability.delete',id=found[0]['item']['id'],version=1)
        self.assertEqual(cc.snapshot(self.h)['discoveries'][0]['status'],'pending')
        schema['properties']['name']={'type':'string'}
        self.run_action('discovery.sync',**args)
        self.assertEqual(cc.snapshot(self.h)['discoveries'][0]['status'],'pending')

    def test_safe_paths_and_cancelled_progress(self):
        import capability_openapi as spec
        contract=dict(path='/api/{id}',locations={'id':'path','page':'query','codes':'body'})
        self.assertEqual(spec.request_parts(contract,dict(id='A',page=1,codes=[]),'POST'),('/api/A',{'page':1},{'codes':[]}))
        with self.assertRaises(ApiError):
            spec.request_parts(contract,dict(id='../A'),'GET')
        j=cc.job_state(dict(status='cancelled',items=[dict(checks=[dict(status=k) for k in ('passed','failed','unknown','cancelled')])]))
        self.assertEqual(j['progress']['finished'],2)
        self.assertEqual(j['progress']['total'],4)

    def test_profiles(self):
        self.run_action('provider.create',id='p',kind='https',name='服务')
        self.run_action('instance.create',id='i',provider_id='p',endpoint_ref='https://example.invalid',name='实例',environment='test')
        self.run_action('instance.activate',id='i')
        for name in ('auth1','auth2'):
            self.run_action('auth.create',id=name,instance_id='i',account='operator',ref=name)
        self.run_action('auth.default',id='auth1')
        self.run_action('capability.register',id='ext',adapter='https',contract=dict(cc.CATALOG,path='/catalog'),name='读取目录')
        self.run_action('binding.create',id='ext',instance_id='i')
        self.run_action('auth.default',id='auth2')
        self.assertEqual(cc.snapshot(self.h)['bindings'][0]['auth_id'],'auth1')
        r=self.run_action('capability.test',id='ext',instance_id='i',confirmed=True)
        self.assertEqual(r['evidence']['code'],'ORIGIN_DENIED')
        self.reject('capability.publish',id='ext',confirmed=True)
        self.reject('auth.rotate',id='auth1',account='changed',ref='other',confirmed=True)
        self.reject('auth.rotate',id='auth1',account='operator',ref='new',confirmed=True)
        state=cc.snapshot(self.h)
        self.assertEqual(state['tests'][0]['mode'],'credential_verify')
        self.assertEqual(state['tests'][0]['evidence']['code'],'ORIGIN_DENIED')
        self.assertEqual(next(x for x in state['auth'] if x['id']=='auth1')['ref'],'auth1')
        self.reject('instance.health',id='i',health='healthy')
    def test_exact_refs(self):
        with closing(cc.connect(self.h)) as db, db:
            db.execute('CREATE TABLE resources(kind,id,version,status,config)')
            for i,code in enumerate(['D07.FILE','D07.FILE2']):
                db.execute("INSERT INTO resources VALUES ('flow',?,1,'active',?)",(i,json.dumps(dict(name='D07.FILE',pin=dict(bindings=[dict(method_code=code)])))))
        self.assertEqual(len(cc.impact(self.h,'D07.FILE')['references']),1)
    def test_fetch_gate(self):
        self.run_action('capability.disable',id='D07.FILE',version=1,confirmed=True)
        with self.assertRaises(ApiError):
            cc.check_pin(self.h,{'bindings':[dict(method_code='D07.FILE',source_id='origin')]})
    def test_runtime_gate_and_replay(self):
        import capability_runtime as runtime
        import knowledge_support
        with runtime.scope(self.h,'知识库'):
            with self.assertRaises(ApiError):
                knowledge_support.search(self.h.engine,None)
        call=cc.snapshot(self.h)['calls'][0]
        self.assertEqual((call['standard_id'],call['status']),('KNOWLEDGE.RETRIEVE','failed'))
        self.run_action('capability.disable',id='KNOWLEDGE.RETRIEVE',confirmed=True)
        with runtime.scope(self.h,'知识库'):
            with self.assertRaises(ApiError):
                knowledge_support.search(self.h.engine,None)
        new,previous=cc.snapshot(self.h)['calls']
        self.assertEqual(new['status'],'blocked')
        self.assertEqual(previous,call)

    def test_disabled_entry_points(self):
        import knowledge_support
        for cid in ('KNOWLEDGE.RETRIEVE','D04.RFC','D07.FILE'):
            self.run_action('capability.disable',id=cid,version=1,confirmed=True)
        for sap in (True,False):
            with self.assertRaises(ApiError) as error:
                fetch_methods.sample_method(self.h.engine.data_dir,sap)
            self.assertEqual(error.exception.code,'CAPABILITY_DISABLED')
        with self.assertRaises(ApiError) as error:
            knowledge_support.search(self.h.engine,{})
        self.assertEqual(error.exception.code,'CAPABILITY_DISABLED')
        cc.init(self.h)
        with self.assertRaises(ApiError):
            cc.check_builtin(self.h,'KNOWLEDGE.RETRIEVE')

if __name__=='__main__':
    unittest.main()
