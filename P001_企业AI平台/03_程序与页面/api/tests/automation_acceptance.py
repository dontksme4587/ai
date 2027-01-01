from pathlib import Path
import sys,unittest,tempfile,time
from types import SimpleNamespace
from copy import deepcopy
from datetime import datetime
base=Path(__file__).resolve().parents[1]/'src/modules'
sys.path[:0]=[str(base),str(base/'brain')]
from engine import ApiError
import time_calendar as cal
import automation as a
import coordination as co

def ts(s):
    return int(datetime.fromisoformat(s+'+08:00').timestamp())

class Auto(unittest.TestCase):
    def setUp(self):
        d=tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.h=SimpleNamespace(engine=SimpleNamespace(data_dir=Path(d.name)))
        a.init(self.h)
        self.n=0
    def checked(self,**fields):
        proof=self.act('check',**fields)['proof']
        return self.act('batch',proof=proof,**fields)
    def act(self,action,**b):
        self.n+=1
        return a.handle(self.h,dict(dict(action=action,operation_id='req'+str(self.n),confirmed=True,reason='核对目录'),**b))
    def test_calendar(self):
        c=dict(id='work',name='工作日',zone='Asia/Shanghai',start='2026-01-01',end='2027-01-01',weekdays=[1,2,3,4,5],exceptions={'2026-01-31':True})
        self.act('calendar',calendar=c)
        with self.assertRaises(ApiError): self.act('calendar',calendar=c)
        trigger=dict(kind='monthly',at='09:00',month_day='-1w',calendar='work')
        days=list(cal.series(trigger,ts('2026-01-01'),ts('2026-02-01'),self.act('read')['calendars']))
        self.assertEqual([x['at'] for x in days if not x.get('problem')],[ts('2026-01-31T09:00')])
        self.assertTrue(cal.evaluate(trigger,ts('2027-01-01'),[])['problem'])


    def make(self,**kwargs):
        task=self.act('task',**dict(dict(name='核对方式',target={'kind':'catalog'},inputs={'methods':['D04.RFC','D07.FILE']},triggers=[{'kind':'manual'}]),**kwargs))
        return self.act('enable',**task)

    def test_validate_task_matches_save_and_has_no_side_effect(self):
        body=dict(name='预检一致性',target={'kind':'catalog'},inputs={'methods':['D04.RFC']},triggers=[{'kind':'manual'}])
        checked=self.act('validate_task',**body)
        self.assertTrue(checked['valid'],checked)
        self.assertEqual(len(self.act('read')['tasks']),0)
        saved=self.act('task',**body)
        self.assertEqual(saved['status'],'draft')

    def test_new_task_operation_is_idempotent(self):
        body=dict(action='task',operation_id='create-once',confirmed=True,reason='重复提交核验',name='幂等任务',target={'kind':'catalog'},inputs={'methods':['D04.RFC']},triggers=[{'kind':'manual'}])
        first=a.handle(self.h,deepcopy(body))
        second=a.handle(self.h,deepcopy(body))
        self.assertTrue(second['replayed'])
        self.assertEqual(first['id'],second['id'])
        self.assertEqual(len(self.act('read')['tasks']),1)
    def test_real_registry(self):
        task=self.make()
        p=dict(task,key='0',operation_id='once_id')
        j=self.act('run',**p)
        self.assertTrue(self.act('run',**p)['replayed'])
        with self.assertRaises(ApiError):self.act('run',force=True,**p)
        a.tick(self.h)
        x=self.act('read')['jobs'][0]
        self.assertEqual(x['state'],'completed',x)
        self.assertEqual(len(x['items']),2)
        self.assertFalse(self.act('check',command='retry',ids=[j['id']])['results'][0]['allowed'])
        with self.assertRaises(ApiError):self.checked(command='retry',ids=[j['id']])
    def test_adjust_and_pause(self):
        first=int(time.time())+900
        t=self.make(triggers=[dict(kind='once',first=first)])
        body=dict(t,key='0',origin=first,at=first+60)
        p=self.act('preview',**body)
        self.act('adjust',signature=p['signature'],**body)
        with self.assertRaises(ApiError):self.act('adjust',signature=p['signature'],**body)
        with co.ledger(self.h) as db:
            a.scan(db,first)
            self.assertEqual(len(a.jobs(db)),1)
            self.assertEqual(a.jobs(db)[0]['state'],'waiting')
        self.act('pause',**t)
        with co.ledger(self.h) as db:
            a.refresh_queue(db,first+60)
            self.assertIsNone(a.claim(db,first+60))
    def test_node(self):
        p=self.act('template',name='目录核对',public=True,target=dict(kind='catalog'),inputs=dict(methods=['D04.RFC']))
        f=self.act('node',name='目录检查流程',template=p)
        args=dict(f,flow_run_id='r1',step_id='s1',shard_id='1',round_no='1')
        self.act('node_run',**args)
        self.act('node_run',**args)
        a.tick(self.h)
        r=self.act('read')
        self.assertEqual(len(r['jobs']),1)
        self.assertEqual(r['jobs'][0]['state'],'completed',r['jobs'][0])
        self.assertFalse(r['tasks'])
        with co.ledger(self.h) as db:
            receipt=co.receipts(db)[0]
            self.assertEqual((receipt['trace_id'],receipt['job_id'],receipt['status']),('r1',r['jobs'][0]['id'],'completed'))
        with self.assertRaises(ApiError):self.act('archive',**p)

    def test_pause_recovery(self):
        stamp=a.now()
        s=stamp-600
        t=self.make(start=s,triggers=[dict(kind='once',first=s+30)],current=True)
        self.act('pause',**t)
        with co.ledger(self.h) as db:
            a.put(db,'pause_info',t['id'],dict(at=s))
            a.put(db,'time_cursor',t['id']+'.1.0',dict(next=s,resume=0))
        preview=self.act('resume_preview',**t)
        gaps=preview['gaps']
        self.assertEqual(len(gaps),1)
        self.act('enable',proof=preview['proof'],recover_ids=[gaps[0]['id']],**t)
        a.tick(self.h)
        j=self.act('read')['jobs'][0]
        self.assertTrue(j['recovery'])
        self.assertEqual(j['state'],'completed')
    def test_unknown_recovery_only_locks_its_business_scope(self):
        cc=a.cc
        fields=dict(id='LOCK.READ',version=1)
        cc._write(self.h,'capability.register',dict(name='互斥目录',adapter='catalog',contract=cc.CATALOG,**fields))
        for action in ('binding.create','capability.test'):
            cc._write(self.h,action,dict(**fields,instance_id='platform'))
        cc._write(self.h,'capability.publish',dict(**fields,confirmed=True))
        dest=dict(target=dict(**fields,kind='capability',instance_id='platform'),inputs={})
        first=self.make(name='原任务',resource='shared',limit=1,current=True,**dest)
        def run(task):return self.act('run',key='0',**task)['id']
        def row(k):return next(j for j in self.act('read')['jobs'] if j['id']==k)
        def recover(k):
            return self.checked(command='recover',ids=[k],use_current=True)['results'][0]
        run(first)
        k=run(first)
        self.assertFalse(recover(k)['allowed'])
        a.tick(self.h)
        self.assertTrue(recover(k)['allowed'])
        with co.ledger(self.h) as db:
            j,_=a.claim(db,a.now())
            self.assertEqual(j['id'],k)
            j['session']='previous'
            a.move(db,j,'running')
        a.init(self.h)
        self.assertEqual(row(k)['state'],'unknown')
        locked=[run(first),run(self.make(name='同目标',separate=True,**dest)),
                run(self.make(name='同资源',resource='shared',inputs={'methods':['D07.FILE']}))]
        other=self.make(name='独立',limit=1,current=True,inputs={'methods':['D07.FILE']})
        run(other)
        independent=run(other)
        a.tick(self.h)
        self.assertTrue(recover(independent)['allowed'])
        a.tick(self.h)
        self.assertEqual(row(independent)['state'],'completed')
        self.assertEqual(len(row(independent)['attempts']),1)
        self.assertTrue(all(row(i)['state']=='queued' and not row(i)['attempts'] for i in locked))
        self.assertEqual(len(row(k)['attempts']),1)
        self.checked(command='review',ids=[k],decision='cancelled',evidence='隔离测试确认未发送')
        for _ in range(3):a.tick(self.h)
        self.assertTrue(all(row(i)['state']=='completed' for i in locked))
        self.assertEqual(len(row(k)['attempts']),1)

    def test_submit_outcomes(self):
        task=self.make(inputs={'methods':['D07.FILE']})
        def submit(pool):
            k=self.act('run',key='0',**task)['id']
            a.tick(self.h,pool)
            return k
        def row(k):return next(j for j in self.act('read')['jobs'] if j['id']==k)
        with a.ThreadPoolExecutor(1) as pool:
            done=submit(pool)
        self.assertEqual(row(done)['state'],'completed')
        rejected=submit(pool)
        j=row(rejected)
        self.assertEqual(j['state'],'failed')
        self.assertIn('未启动',j['note'])
        self.assertNotIn('started',j['attempts'][0])
        self.assertEqual(j['attempts'][0]['state'],'failed')
        class Ambiguous:
            def submit(self,fn):
                self.late=fn
                raise OSError('lost acknowledgement')
        pool=Ambiguous()
        uncertain=submit(pool)
        pool.late()
        a.init(self.h)
        a.tick(self.h)
        j=row(uncertain)
        self.assertEqual(j['state'],'unknown')
        self.assertEqual(len(j['attempts']),1)
        self.assertEqual(j['attempts'][0]['state'],'unknown')
        self.assertNotIn('started',j['attempts'][0])
        self.checked(command='review',ids=[uncertain],decision='cancelled',evidence='确认未派发')
        class AfterRun:
            def submit(self,fn):
                fn()
                raise RuntimeError('submit reply lost')
        last=submit(AfterRun())
        self.assertEqual(row(last)['state'],'completed')
        self.assertEqual(len(row(last)['attempts']),1)

    def test_resource_fifo(self):
        low=self.make(resource='catalog',priority='low')
        high=self.make(resource='catalog',priority='high')
        self.act('run',key='0',**low)
        self.act('run',key='0',**high)
        with co.ledger(self.h) as db:
            first=a.claim(db,a.now())
            self.assertEqual(first[1]['id'],low['id'])
            self.assertIsNone(a.claim(db,a.now()))
    def test_bound_capability(self):
        cc=a.cc
        fields=dict(id='READ.METHODS',version=1)
        cc._write(self.h,'capability.register',dict(name='取数目录读取',adapter='catalog',contract=cc.CATALOG,**fields))
        for action in ('binding.create','capability.test'):
            cc._write(self.h,action,dict(**fields,instance_id='platform'))
        cc._write(self.h,'capability.publish',dict(**fields,confirmed=True))
        t=self.make(target=dict(**fields,kind='capability',instance_id='platform'),inputs={})
        self.act('run',key='0',**t)
        a.tick(self.h)
        j=self.act('read')['jobs'][0]
        self.assertEqual(j['state'],'completed',j)
        with co.ledger(self.h) as db:
            call=cc.get(db,'call',j['attempts'][0]['operation_id'])
            self.assertEqual(call['task_id'],t['id'])
            self.assertTrue(call['snapshot']['output_digest'])
        p=co.capability_flow(self.h,dict(action='derive',capability_id=fields['id'],name='读取目录流程',version=1,instance_id='platform'))
        for action in ('validate','publish','enable'):co.capability_flow(self.h,dict(p,action=action))
        t=self.make(target=dict(kind='cap_flow',id=p['id'],version=p['version']),inputs={})
        self.act('run',key='0',**t)
        a.tick(self.h)
        job=self.act('read')['jobs'][0]
        self.assertEqual((job['state'],job['business']),('completed','completed'))
        self.assertFalse(self.act('check',command='retry',ids=[job['id']])['results'][0]['allowed'])
        # Previous versions persisted accepted even when the real call had completed.
        with co.ledger(self.h) as db:
            job['attempts'][-1]['state']='accepted'
            a.move(db,job,'accepted')
        a.init(self.h)
        restored=self.act('read')['jobs'][0]
        self.assertEqual(restored['state'],'completed')
        self.assertEqual(restored['attempts'][0]['state'],'completed')
        a.init(self.h)
        self.assertEqual(self.act('read')['jobs'][0],restored)

        from unittest.mock import patch
        actual=restored['ended']
        for delay,keep in [(0,False),(10800,False),(14400,True)]:
            with co.ledger(self.h) as db:
                old=deepcopy(restored)
                old.pop('ended')
                if not keep:old['attempts'][0].pop('ended')
                a.move(db,old,'accepted')
            with patch.object(a,'now',return_value=actual+delay):a.init(self.h)
            result=next(r for r in self.act('read')['jobs'] if r['id']==job['id'])
            self.assertEqual(result.get('ended'),actual if keep else None)
            self.assertEqual(result['attempts'][0].get('ended'),actual if keep else None)
            self.assertEqual(result['events'][-1]['at'],actual+delay)

    def test_flow_restart_receipt_fixtures(self):
        # Isolated orchestration ledger fixtures, not an external workflow.
        task=self.make()
        self.act('run',key='0',**task)
        with co.ledger(self.h) as db:
            j,_=a.claim(db,a.now())
            attempt=j['attempts'][0]
            op=attempt['operation_id']
            j.update(session='lost',dest=dict(kind='flow',id='f',version=2))
            a.move(db,j,'running')
            db.execute('INSERT INTO receipts VALUES(?,?,?,?,?,?,?)',
                       (op,attempt['trace_id'],a.now(),'sig','lost','running',co.encode(dict(flow_id='f',flow_version=2))))
        def read():return self.act('read')['jobs'][0]
        from unittest.mock import patch
        import sqlite3
        with patch.object(a,'read_receipt',side_effect=sqlite3.OperationalError('temporary')):
            a.init(self.h)
            self.assertEqual(read()['state'],'unknown')
            self.assertFalse(self.act('check',command='review',ids=[j['id']],evidence='待查',decision='failed')['results'][0]['allowed'])
        a.init(self.h)
        a.tick(self.h)
        self.assertEqual(read()['state'],'unknown')
        self.assertFalse(self.act('check',command='retry',ids=[j['id']])['results'][0]['allowed'])
        with co.ledger(self.h) as db:
            db.execute("UPDATE receipts SET trace='wrong',status='completed' WHERE operation=?",(op,))
            self.assertEqual(a.receipt(db,j)['state'],'unknown')
            db.execute("UPDATE receipts SET trace=?,session=?,status='running' WHERE operation=?",(attempt['trace_id'],co.SESSION,op))
        review=dict(command='review',ids=[j['id']],evidence='原流程凭证',decision='completed')
        self.assertFalse(self.act('check',**review)['results'][0]['allowed'])
        with co.ledger(self.h) as db:
            db.execute("UPDATE receipts SET status='partial' WHERE operation=?",(op,))
        self.assertFalse(self.act('check',**review)['results'][0]['allowed'])
        self.checked(**dict(review,decision='partial'))
        self.assertEqual(read()['state'],'partial')
        self.assertEqual(len(read()['attempts']),1)
        self.assertFalse(self.act('check',**review)['results'][0]['allowed'])

    def check_cap_flow_fault(self,fault,expected):
        from unittest.mock import patch
        cc=a.cc
        fields=dict(id='FAULT.READ',version=1)
        cc._write(self.h,'capability.register',dict(name='隔离只读',adapter='catalog',contract=cc.CATALOG,**fields))
        for action in ('binding.create','capability.test'):
            cc._write(self.h,action,dict(**fields,instance_id='platform'))
        cc._write(self.h,'capability.publish',dict(**fields,confirmed=True))
        f=co.capability_flow(self.h,dict(action='derive',capability_id=fields['id'],name='隔离流程',version=1,instance_id='platform'))
        for action in ('validate','publish','enable'):co.capability_flow(self.h,dict(f,action=action))
        task=self.make(target=dict(kind='cap_flow',id=f['id'],version=1),inputs={})
        self.act('run',key='0',**task)
        with patch.object(cc,'execute_adapter',side_effect=fault):
            a.tick(self.h)
        def read():return self.act('read')['jobs'][0]
        j=read()
        self.assertEqual((j['state'],j['business']),(expected,expected))
        with co.ledger(self.h) as db:
            op=j['attempts'][0]['operation_id']
            self.assertEqual(cc.get(db,'call',op)['status'],expected)
            j['session']='previous'
            a.move(db,j,'running')
        a.init(self.h)
        before=read()
        a.init(self.h)
        a.tick(self.h)
        self.assertEqual(before,read())
        self.assertEqual(before['state'],expected)
        self.assertEqual(len(before['attempts']),1)

    def test_direct_receipt_identity(self):
        cc=a.cc
        fields=dict(id='MATCH.READ',version=1)
        cc._write(self.h,'capability.register',dict(name='隔离核对',adapter='catalog',contract=cc.CATALOG,**fields))
        for action in ('binding.create','capability.test'):
            cc._write(self.h,action,dict(**fields,instance_id='platform'))
        cc._write(self.h,'capability.publish',dict(**fields,confirmed=True))
        task=self.make(target=dict(kind='capability',instance_id='platform',**fields),inputs={})
        self.act('run',key='0',**task)
        a.tick(self.h)
        j=self.act('read')['jobs'][0]
        self.assertEqual(j['state'],'completed')
        op=j['attempts'][0]['operation_id']
        with co.ledger(self.h) as db:
            raw=cc.get(db,'call',op)
            for key in ('operation_id','trace_id','task_id','task_version','standard_id','standard_version'):
                cc.put(db,'call',op,dict(raw,**{key:'different'}))
                self.assertEqual(a.receipt(db,j)['state'],'unknown',key)
            wrong=deepcopy(raw)
            wrong['snapshot']['actual_target']['instance_id']='other'
            cc.put(db,'call',op,wrong)
            self.assertEqual(a.receipt(db,j)['state'],'unknown')
            cc.put(db,'call',op,raw)
            a.move(db,j,'unknown')
        a.init(self.h)
        a.tick(self.h)
        recovered=self.act('read')['jobs'][0]
        self.assertEqual(recovered['state'],'completed')
        self.assertEqual(len(recovered['attempts']),1)

    def test_cap_flow_failure(self):
        self.check_cap_flow_fault(ValueError('invalid output'),'failed')

    def test_cap_flow_timeout(self):
        self.check_cap_flow_fault(TimeoutError(),'unknown')

    def test_condition_and_unknown(self):
        t=self.make(triggers=[dict(kind='condition',event='catalog',field='revision',op='ge',value=0)])
        b=dict(t,key='0',event='catalog',fields={'revision':a.catalog(self.h.engine.data_dir)['revision']},action='trigger',operation_id='evt01')
        with self.assertRaises(ApiError):a.handle(self.h,b)
        a.handle(self.h,b,True)
        self.assertTrue(a.handle(self.h,b,True)['replayed'])
        with co.ledger(self.h) as db:
            j,_=a.claim(db,a.now())
            j['session']='previous'
            a.move(db,j,'running')
        a.init(self.h)
        self.assertEqual(self.act('read')['jobs'][0]['state'],'unknown')
        self.assertFalse(self.act('check',command='retry',ids=[j['id']])['results'][0]['allowed'])
        self.checked(command='review',ids=[j['id']],evidence='平台本地无调用回执，隔离巡检在派发前停止',decision='cancelled')
        self.assertEqual(self.act('read')['jobs'][0]['state'],'cancelled')
    def test_merge_force_cancel(self):
        t=self.make(policy='merge',allow_loss=True)
        j=self.act('run',key='0',**t)
        self.assertEqual(self.act('run',key='0',**t)['state'],'merged')
        force=self.act('run',key='0',force=True,original=j['id'],**t)
        self.assertEqual(force['state'],'queued')
        with co.ledger(self.h) as db:
            job,task=a.claim(db,a.now())
            self.assertIsNone(a.claim(db,a.now()))
        self.checked(command='cancel',ids=[job['id']])
        self.assertIn('stopping',[x['state'] for x in self.act('read')['jobs']])
        a.perform(self.h,job,task)
        a.tick(self.h)
        self.assertEqual({x['state'] for x in self.act('read')['jobs']},{'merged','completed','cancelled'})
    def test_cron_and_recovery(self):
        start=a.now()+60
        rule=dict(kind='cron',cron='0 9 * * 1-5')
        self.assertTrue(list(cal.series(rule,start,start+7*86400,[])))
        t=self.make(triggers=[dict(kind='interval',seconds=300,first=start)],current=False)
        with co.ledger(self.h) as db:
            a.scan(db,start+600)
            a.scan(db,start+600)
            rows=a.jobs(db)
            self.assertEqual(len(rows),3)
            self.assertEqual([x['state'] for x in rows],['queued','missed','missed'])
        result=self.act('check',command='recover',ids=[rows[-1]['id']],use_current=True)
        with self.assertRaises(ApiError):self.checked(command='recover',ids=[rows[-1]['id']],use_current=True)
        self.assertFalse(result['results'][0]['allowed'])
    def test_task_versions_and_priorities(self):
        low=self.make(priority='low')
        self.act('run',key='0',**low)
        high=self.make(priority='high')
        self.act('run',key='0',**high)
        with co.ledger(self.h) as db:
            j,t=a.claim(db,a.now())
            self.assertEqual(t['id'],high['id'])
        self.act('pause',**low)
        task=next(x for x in self.act('read')['tasks'] if x['id']==low['id'])
        self.act('task',**dict(task,name='复查方式'))
        read=self.act('read')
        self.assertEqual(len(read['templates']),2)
        self.assertEqual(len(read['versions']),3)
        self.assertIn('cancelled',[x['state'] for x in read['jobs']])
    def test_template_test(self):
        p=self.act('template',name='目录核对',public=True,target=dict(kind='catalog'),inputs=dict(methods=['D04.RFC']))
        self.act('template_test',**p)
        a.tick(self.h)
        result=self.act('read')
        self.assertFalse(result['tasks'])
        self.assertEqual(result['jobs'][0]['state'],'completed')
    def test_schedule_shift(self):
        for year in [2026,2027]:
            self.act('calendar',calendar=dict(id='days',name='日历',zone='Asia/Shanghai',start=f'{year}-01-01',end=f'{year+1}-01-01',weekdays=[1,2,3,4,5],exceptions={'2026-12-31':False} if year==2026 else {}))
        res=cal.evaluate(dict(kind='daily',calendar='days',work_only=True,shift=True),ts('2026-12-31T10:00'),self.act('read')['calendars'])
        self.assertEqual(res['at'],ts('2027-01-01T10:00'))
        self.assertEqual([x['version'] for x in res['basis']],[1,2])
        
    def test_schedule_history_filter_before_limit(self):
        limit=a.CFG['scan_limit']
        first=a.now()-limit*3
        other=self.make(name='其他任务')
        target=self.make(name='目标任务')
        with co.ledger(self.h) as db:
            for task,begin in [(other,first),(target,first+limit)]:
                t=a.pick(db,a.TASK,task)
                for stamp in reversed(range(begin,begin+limit+1)):
                    slot=a.slot(t,t['triggers'][0],dict(at=stamp,origin=stamp))
                    a.move(db,dict(slot,dest=t['dest'],attempts=[],items=[],events=[]),'completed')
        for count in [17,limit,limit+1]:
            lo=first+limit
            result=self.act('plans',task=target['id'],**{'from':lo-1 if count==17 else first,'to':lo+count})
            with co.ledger(self.h) as db:
                expected=[r[0] for r in db.execute('SELECT id FROM auto_jobs WHERE task=? AND due>=? AND due<? ORDER BY due,id',
                                                    (target['id'],first,lo+count))]
            self.assertEqual(len(expected),count)
            self.assertEqual([r['id'] for r in result['slots']],expected[:limit])
            self.assertEqual(result['truncated'],count>limit)
            self.assertTrue(all(r['task']==target['id'] for r in result['slots']))
        self.assertEqual(self.act('plans',task=target['id'],**{'from':lo+4,'to':lo+5})['slots'][0]['at'],lo+4)

    def test_history_and_future_share_limit(self):
        from unittest.mock import patch
        start=a.now()+3600
        t=self.make(triggers=[dict(kind='interval',first=start,seconds=60)])
        b=dict(t,key='0',origin=start+180,at=start-60)
        self.act('adjust',signature=self.act('preview',**b)['signature'],**b)
        with patch.dict(a.CFG,scan_limit=3):
            for end,truncated in [(start+120,False),(start+240,True)]:
                result=self.act('plans',task=t['id'],**{'from':start-60,'to':end})
                self.assertEqual([x['at'] for x in result['slots']],[start-60,start,start+60])
                self.assertEqual(result['truncated'],truncated)

    def test_batch_signed_subset(self):
        from unittest.mock import patch
        t=self.make()
        ids=[self.act('run',**t,key='0')['id'] for _ in range(3)]
        body=dict(command='cancel',ids=ids[:2])
        check=self.act('check',**body)
        proof=check['proof']
        def reject(**changes):
            with self.assertRaises(ApiError):
                self.act('batch',**dict(body,proof=proof)|changes)
        reject(proof=None)
        reject(ids=ids)
        reject(command='retry')
        reject(proof=dict(proof,stamp=0))
        with patch.object(a,'now',return_value=proof['stamp']+a._PROOF_TTL):reject()
        with co.ledger(self.h) as db:
            changed=a.find(db,ids[1])
            a.move(db,changed,'waiting')
        reject()
        with co.ledger(self.h) as db:self.assertEqual(a.find(db,ids[0])['state'],'queued')
        args=dict(body,proof=proof,ids=ids[:1],operation_id='only-first')
        self.act('batch',**args)
        self.assertTrue(self.act('batch',**args)['replayed'])
        reject(operation_id='only-first',ids=ids[1:2])
        check=self.act('check',**body)
        self.assertEqual([r['allowed'] for r in check['results']],[False,True])
        reject(proof=check['proof'])

    def test_long_pause_multiple_batches(self):
        from unittest.mock import patch
        stamp=a.now()
        start=stamp-86399
        t=self.make(start=start,current=True,triggers=[dict(kind='interval',seconds=10,first=start)])
        self.act('pause',**t)
        with co.ledger(self.h) as db:
            a.put(db,'pause_info',t['id'],dict(at=start))
            a.put(db,'time_cursor',t['id']+'.1.0',dict(next=start))
        with patch.object(a,'now',return_value=stamp):
            def preview():return self.act('resume_preview',**t)
            p=preview()
            self.assertEqual((p['counts']['eligible'],len(p['gaps']),p['unshown'],p['complete']),(8640,20,8620,False))
            self.assertEqual(p['gaps'][0]['at'],stamp-9)
            next_page=self.act('resume_preview',before=p['more'],**t)
            ids=list(p['proof']['allowed'])
            extra=list(next_page['proof']['allowed'])
            self.assertTrue(set(ids).isdisjoint(extra))
            with self.assertRaises(ApiError):self.act('enable',recover_ids=ids+extra[:1],proof=p['proof'],**t)
            self.act('batch',command='reserve_recovery',ids=ids,proof=p['proof'],**t)
            p=preview()
            self.assertEqual(p['counts']['reserved'],20)
            self.assertEqual(p['counts']['eligible'],8620)
            self.assertEqual(list(p['proof']['allowed']),extra)
            self.assertFalse(self.act('read')['jobs'])
            r=self.act('enable',proof=p['proof'],recover_ids=extra[:2],**t)
            self.assertEqual(len(r['recovered']),22)
            with co.ledger(self.h) as db:
                for _ in range(6):a.scan(db,stamp)
                self.assertEqual(len(a.jobs(db,task=t['id'])),8640)
                self.assertEqual({j['id'] for j in a.jobs(db,('queued',))},set(ids+extra[:2]))
                self.assertEqual(len(a.jobs(db,('paused_gap',))),8618)

    def test_decline_pause_queue_and_future(self):
        from unittest.mock import patch
        stamp=a.now()
        with patch.object(a,'now',return_value=stamp):
            t=self.make(start=stamp-900,current=True,triggers=[dict(kind='manual'),dict(kind='once',first=stamp+500)])
            self.act('run',**t,key='0')
            self.act('run',**t,key='0')
            args=dict(t,key='1',origin=stamp+500,at=stamp+600)
            self.act('adjust',signature=self.act('preview',**args)['signature'],**args)
            with co.ledger(self.h) as db:
                j,owner=a.claim(db,stamp)
            self.act('pause',**t)
            p=self.act('resume_preview',**t)
            self.assertEqual([p['counts'][k] for k in ('queued','running','future')],[1,1,1])
            with self.assertRaises(ApiError):self.act('enable',**t)
            a.perform(self.h,j,owner)
            with self.assertRaises(ApiError):self.act('enable',proof=p['proof'],**t)
            p=self.act('resume_preview',**t)
            self.act('enable',proof=p['proof'],recover_ids=[],**t)
            with co.ledger(self.h) as db:
                a.scan(db,stamp+500)
                a.refresh_queue(db,stamp+500)
                self.assertIsNone(a.claim(db,stamp+500))
                a.refresh_queue(db,stamp+600)
                self.assertEqual(a.claim(db,stamp+600)[0]['origin'],stamp+500)
                self.assertEqual(len(a.jobs(db,('paused_gap',))),1)

    def test_discard_approved_batch(self):
        t=self.make(current=True)
        job=self.act('run',**t,key='0')
        self.act('pause',**t)
        first=self.act('resume_preview',**t)
        self.assertTrue(first['complete'])
        self.act('batch',command='reserve_recovery',ids=[job['id']],proof=first['proof'],**t)
        with self.assertRaises(ApiError):self.act('enable',proof=first['proof'],**t)
        fresh=self.act('resume_preview',**t)
        self.assertEqual(fresh['counts']['reserved'],1)
        self.assertEqual(fresh['counts']['eligible'],0)
        result=self.act('enable',discard=True,proof=fresh['proof'],**t)
        self.assertEqual(result['recovered'],[])
        a.tick(self.h)
        with co.ledger(self.h) as db:
            row=a.find(db,job['id'])
            self.assertEqual(row['state'],'paused_gap')
            self.assertFalse(row['attempts'])

if __name__=='__main__':unittest.main()
