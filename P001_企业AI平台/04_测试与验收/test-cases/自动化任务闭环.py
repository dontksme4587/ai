"""Isolated browser check: internal registry reads only, no enterprise data."""
import os,secrets,urllib.error
import json,socket,sys,tempfile,subprocess,time,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

dev=Path(__file__).resolve().parents[2]/'03_程序与页面'
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port=sock.getsockname()[1]
base=f'http://127.0.0.1:{port}'
with tempfile.TemporaryDirectory() as data, sync_playwright() as pw:
    local_key=secrets.token_urlsafe()
    proc=subprocess.Popen([sys.executable,'-B','api/src/modules/brain/app.py','--port',str(port),
        '--data-dir',data,'--site-dir',str(dev/'web/src/pages')],cwd=dev,env=dict(os.environ,P001_AUTOMATION_TOKEN=local_key),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for n in range(80):
            try:
                urllib.request.urlopen(base+'/api/v1/health',timeout=1).close()
                break
            except OSError: time.sleep(.1)
        def read_api(path):
            with urllib.request.urlopen(base+path,timeout=5) as response:
                assert response.status==200
                return json.load(response)
        center=read_api('/api/capability-center')
        public=read_api('/api/capabilities')['items']
        co=read_api('/api/coordination')
        assert center['catalog_contract'] and co['cap_flows']==[]
        expected={(c['id'],c['version']) for c in center['capabilities']}
        assert expected and len(expected)==len(center['capabilities'])
        for records in [public,co['capabilities']]:
            assert {(c['capability_id'],c['version']) for c in records}==expected
        print('PASS HTTP catalog consistency',len(expected))
        browser=pw.chromium.launch(channel='chrome',headless=True)
        page=browser.new_page()
        page.set_default_timeout(3500)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))

        def button(where,title):
            where.get_by_role('button',name=title,exact=True).click()
        page.set_default_timeout(5000)
        page.goto(base+'/auto.html')
        d=page.locator('dialog[open]').last
        def click(title):button(page,title)
        def ok(title):button(d,title)
        def val(title,text):d.get_by_label(title,exact=True).fill(text)
        def post(path,body):
            req=urllib.request.Request(base+path,data=json.dumps(body).encode(),headers={'Content-Type':'application/json'})
            with urllib.request.urlopen(req,timeout=10) as resp:return json.load(resp)
        def auto(action,**fields):
            return post('/api/automation/workspace',dict(confirmed=True,operation_id=fields.pop('operation_id',secrets.token_hex()),reason='隔离验收',action=action,**fields))
        def snapshot():return auto('read')
        def wizard():
            page.locator('.aut').first.get_by_role('button',name='新建任务',exact=True).click()
        def choose(text):
            val('希望系统完成什么工作',text)
            d.locator('.wizard-body button').filter(has_text=text).last.click()
            ok('下一步')
        def save_ui(name):
            with page.expect_request(lambda r:r.url.endswith('/automation/workspace') and r.post_data_json.get('action')=='task') as req:
                ok('保存草稿')
            expect(page.locator('dialog[open]')).to_have_count(0)
            expect(page.locator('.deck')).to_contain_text(name)
            body=req.value.post_data_json
            assert body['reason'] and body['confirmed'] and body['name']==name
            rows=[x for x in snapshot()['tasks'] if x['name']==name]
            assert len(rows)==1 and rows[0]['status']=='draft'
            row=rows[0]
            assert all(row['triggers'][0][k]==v for k,v in body['triggers'][0].items())
            assert row['inputs']==body['inputs']
            print('PASS draft',name,body['triggers'],row['id'],flush=True)
            return row,body
        from datetime import datetime,timedelta
        from zoneinfo import ZoneInfo
        zone=ZoneInfo('Asia/Shanghai')
        today=datetime.now(zone).date()
        auto('calendar',calendar=dict(id='weekday',name='验收日历',zone=zone.key,start=str(today),
             end=str(today+timedelta(days=60)),weekdays=[1,2,3,4,5],exceptions={}))
        cid=dict(id='CHECK.METHODS',version=1)
        def cc(action,**fields):
            return post('/api/capability-center',dict(action=action,**cid,**fields))
        cc('capability.register',name='目录读取测试',adapter='catalog',
           contract=dict(meaning='读取取数方式目录',scope='当前平台',unit='条',inputs={},
                         outputs={'items':'array','revision':'integer'},errors=['UNAVAILABLE'],version=1))
        for action in ['binding.create','capability.test']:cc(action,instance_id='platform')
        cc('capability.publish',confirmed=True)
        for n in range(8):
            flow=post('/api/flows/capabilities',dict(action='derive',capability_id=cid['id'],version=1,
                      instance_id='platform',name='同名校验' if n in (2,3) else '核查流程'+str(n)))
            for action in ['validate','publish','enable']:
                post('/api/flows/capabilities',dict(flow,action=action))
        flows=read_api('/api/coordination')['cap_flows']
        target=next(x for x in flows[5:] if x['name']!='同名校验')
        page.reload()
        wizard()
        for mode in ['从模板创建','描述工作']:
            ok('选择已有流程')
            d.locator('button').filter(has_text=target['name']).click()
            ok(mode)
            ok('下一步')
            expect(d).to_contain_text('请重新选择')
            expect(d.get_by_label('任务名称')).to_have_count(0)
        val('希望系统完成什么工作','不存在的zzz目标')
        expect(d).to_contain_text('没有找到合适能力')
        ok('下一步')
        expect(d.get_by_label('任务名称')).to_have_count(0)
        val('希望系统完成什么工作','同名校验')
        same=d.locator('button').filter(has_text='同名校验')
        expect(same).to_have_count(2)
        assert same.nth(0).inner_text()!=same.nth(1).inner_text()
        ok('下一步')
        expect(d.get_by_label('任务名称')).to_have_count(0)
        choose(target['name'])
        expect(d).to_contain_text(target['id'])
        ok('上一步')
        print('PASS mode reset / no match / ambiguity / beyond five')
        choose('适配器')
        val('任务名称','核对内置执行目录')
        d.locator('summary').first.click()
        d.get_by_role('checkbox',name='参数化 SQL',exact=False).check()
        d.get_by_role('checkbox',name='文件快照取样',exact=False).check()
        ok('下一步')
        manual,body=save_ui('核对内置执行目录')
        assert manual['triggers'][0]['kind']=='manual'
        assert post('/api/automation/workspace',body)['replayed']
        assert len(snapshot()['tasks'])==1
        page.reload()
        expect(page.locator('.deck')).to_contain_text('核对内置执行目录')
        click('编辑')
        ok('＋ 添加触发器')
        d.get_by_label('触发类型',exact=True).last.select_option('daily')
        val('执行时间','09:00')
        ok('预览排期')
        expect(d).to_contain_text('每天 ·')
        ok('保存为新版本')
        expect(page.locator('dialog[open]')).to_have_count(0)
        expect(page.locator('.deck')).to_contain_text('09:00')
        page.locator('.deck').get_by_role('button',name='启用',exact=True).click()
        ok('确认启用')
        click('立即执行')
        ok('确认执行')
        click('运行管理')
        expect(page.locator('.aut tbody')).to_contain_text('核对内置执行目录')
        for i in range(15):
            if '部分完成' in page.locator('.aut tbody').inner_text():break
            time.sleep(1)
            click('刷新回执')
            page.wait_for_timeout(180)
        expect(page.locator('.aut tbody')).to_contain_text('部分完成')
        assert any(j['state']=='partial' and j['task']==manual['id'] for j in snapshot()['jobs'])
        click('查看详情')
        expect(d).to_contain_text('未接执行适配器')
        expect(d).to_contain_text('文件快照取样')
        ok('关闭')
        page.locator('.aut tbody input').first.check()
        click('重试失败项')
        val('操作原因','核对失败分项')
        ok('预检')
        ok('确认重试失败项')
        expect(d).to_contain_text('操作结束')
        ok('关闭')
        click('调度管理')
        click('下一期')
        page.locator('.day .slot').first.click()
        val('调整原因','排期核验')
        field=d.get_by_label('新排期（本机时间）')
        field.fill(field.input_value()[:11]+'10:45')
        ok('预览影响')
        ok('确认改期')
        expect(page.locator('.slot').first).to_contain_text('10:45')
        click('时间轴')
        click('列表')
        click('模板管理')
        click('任务专用')
        expect(page.locator('.deck')).to_contain_text('已冻结')
        click('提炼为公开模板')
        val('模板名称','适配器检查')
        d.get_by_label('已清除任务私有参数',exact=False).check()
        ok('确认发布')
        click('公开模板')
        expect(page.locator('.deck')).to_contain_text('适配器检查')
        for width in [1280,390]:
            page.set_viewport_size({'width':width,'height':800})
            assert page.evaluate('document.body.scrollWidth <= innerWidth+1')
        print('PASS task / registered methods / partial / retry / calendar / adjustment / template / widths')
        page.goto(base+'/模型目录.html#config-11')
        click('新增时间日历')
        val('日历编号','work')
        val('日历名称','工作日')
        val('生效日（含）','2027-01-01')
        val('截止日（不含）','2028-01-01')
        d.get_by_label('周一').check()
        ok('确认发布')
        expect(page.locator('#timeCalendars')).to_contain_text('工作日 · work v1')
        assert not errors,errors
        print('PASS config calendar')
        def request(payload,external=False,auth=False):
            route='/api/automation/'+('trigger' if external else 'workspace')
            headers={'Content-Type':'application/json'}
            if auth:headers['Authorization']='Bearer '+local_key
            with urllib.request.urlopen(urllib.request.Request(base+route,data=json.dumps(payload).encode(),headers=headers),timeout=5) as response:
                return json.load(response)
        def save(action,**fields):
            return request(dict(fields,action=action,operation_id=secrets.token_hex(),confirmed=True,reason='隔离验证'))
        task=save('task',name='外部触发核对',target={'kind':'catalog'},inputs={'methods':['D04.RFC']},separate=True,
                  triggers=[{'kind':'api'},{'kind':'interval','seconds':10,'first':int(time.time())+2}])
        save('enable',**task)
        payload=dict(id=task['id'],version=task['version'],key='0',operation_id=secrets.token_hex())
        try:request(payload,True)
        except urllib.error.HTTPError as err:assert err.code==401
        else:raise AssertionError('未签名请求不应受理')
        result=request(payload,True,True)
        assert request(payload,True,True)['replayed']
        for i in range(26):
            state=request({'action':'read'})
            finished=[x for x in state['jobs'] if x['task']==task['id'] and x['state']=='completed']
            if {x['trigger'] for x in finished}=={'api','interval'}:break
            time.sleep(1)
        assert {x['trigger'] for x in finished}=={'api','interval'}
        assert len([x for x in finished if x['id']==result['id']])==1
        save('pause',**task)
        print('PASS authenticated endpoint / real background timer / replay / pause')
        page.goto(base+'/auto.html')
        for kind in ['weekly','daily','workday','event','once']:
            name='周期验收'+kind
            wizard()
            if kind=='weekly':
                ok('从模板创建')
                d.locator('button').filter(has_text='适配器检查').click()
                ok('下一步')
                d.locator('summary').first.click()
                d.get_by_role('checkbox',name='参数化 SQL',exact=False).check()
                d.get_by_role('checkbox',name='文件快照取样',exact=False).uncheck()
            else:
                choose('适配器')
                d.get_by_label('已有同目标模板',exact=False).check()
            val('任务名称',name)
            d.get_by_label('触发方式',exact=True).select_option(kind)
            if kind=='event':
                val('事件名','库存变化')
            elif kind=='once':
                future=int(time.time()//60)*60+7200
                val('首次时间（本机）',datetime.fromtimestamp(future).isoformat(timespec='minutes'))
            else:
                val('执行时间','09:00')
                if kind=='weekly':val('星期（1至7，逗号分隔）','2,4')
                if kind=='workday':d.get_by_label('日历',exact=True).select_option('weekday')
            ok('下一步')
            if kind=='weekly':
                page.reload()
                wizard()
                expect(d).to_contain_text('已恢复')
                expect(d).to_contain_text(name)
                expect(d).to_contain_text('星期 2、4')
                expect(d).to_contain_text('09:00')
                ok('上一步')
                expect(d.get_by_label('执行时间',exact=True)).to_have_value('09:00')
                name+='修订'
                val('任务名称',name)
                ok('下一步')
            if kind=='workday':expect(d).to_contain_text('验收日历')
            if kind=='event':expect(d).to_contain_text('库存变化')
            row,req=save_ui(name)
            rule=req['triggers'][0]
            assert rule['kind']==kind and rule['zone']==zone.key
            if kind=='weekly':
                assert rule['weekdays']==[2,4] and req['template']==row['template']
                assert len(row['inputs']['methods'])==1
                page.locator('.deck').get_by_role('button',name='编辑',exact=True).first.click()
                d.locator('summary').first.click()
                expect(d.get_by_role('checkbox',name='文件快照取样',exact=False)).not_to_be_checked()
                expect(d.get_by_role('checkbox',name='参数化 SQL',exact=False)).to_be_checked()
                ok('关闭')
            if kind=='workday':assert rule['calendar']=='weekday'
            if kind=='event':assert rule['event']=='库存变化'
            if kind=='once':assert rule['first']==future
            if kind in ('daily','weekly','workday'):assert rule['at']=='09:00'
            page.reload()
            expect(page.locator('.deck')).to_contain_text(name)
            def plans():
                start=int(time.time())+1
                return auto('plans',task=row['id'],**{'from':start,'to':start+7*86400})['slots']
            assert not plans()
            auto('enable',id=row['id'],version=row['version'])
            slots=plans()
            if kind=='event':
                assert not slots
                j=request(dict(operation_id=secrets.token_hex(),id=row['id'],version=1,key='0',event='库存变化'),True,True)
                assert any(x['id']==j['id'] and x['task']==row['id'] for x in snapshot()['jobs'])
            elif kind=='once':
                assert [x['at'] for x in slots]==[future]
            else:
                dates=[datetime.fromtimestamp(x['at'],zone) for x in slots if not x.get('skip')]
                assert all(d.strftime('%H:%M')=='09:00' for d in dates)
                expected={'weekly':[2,4],'daily':list(range(1,8)),'workday':[1,2,3,4,5]}[kind]
                assert sorted(d.isoweekday() for d in dates)==expected,dates
            print('PASS schedule / event',kind,len(slots))
        page.reload()
        expect(page.locator('.deck')).to_contain_text('周期验收weekly修订')
        expect(page.locator('.deck')).to_contain_text('库存变化')
        expect(page.locator('.deck')).to_contain_text('验收日历')
        assert not errors,errors
        # Use the same real published read-only capability for all three paths.
        wizard()
        choose('CHECK.METHODS')
        val('任务名称','直接读取')
        val('实例编号（留空按已发布路由）','platform')
        val('路由条件 JSON','{"site":"east"}')
        ok('下一步')
        expect(d.get_by_role('button',name='保存草稿')).to_be_enabled()
        # Simulate a lost HTTP reply after a real commit, then retry via the same dialog.
        def lose_reply(route):
            assert route.request.post_data_json['action']=='task'
            assert route.fetch().ok
            route.abort()
        page.route('**/api/automation/workspace',lose_reply,times=1)
        ok('保存草稿')
        expect(d).to_contain_text('服务连接中断')
        expect(d).to_contain_text('直接读取')
        direct,first=save_ui('直接读取')
        assert direct['route']=={'site':'east'} and direct['dest']['id']==cid['id']
        auto('template',public=True,name='目录版本模板',target=first['target'],inputs={},route={'site':'west'})
        page.reload()
        wizard()
        ok('从模板创建')
        d.locator('button').filter(has_text='目录版本模板').click()
        ok('下一步')
        val('任务名称','模板读取')
        val('路由条件 JSON','{"site":"east"}')
        ok('下一步')
        via,second=save_ui('模板读取')
        assert via['route']==direct['route'] and via['dest']==direct['dest']
        page.locator('.deck').get_by_role('button',name='编辑',exact=True).first.click()
        expect(d.get_by_label('路由条件 JSON')).to_have_value('{"site":"east"}')
        val('路由条件 JSON','{"site":"north"}')
        ok('保存为新版本')
        expect(page.locator('dialog[open]')).to_have_count(0)
        edited=next(x for x in snapshot()['tasks'] if x['id']==via['id'])
        assert edited['version']==2 and edited['route']=={'site':'north'} and edited['dest']==via['dest']
        print('PASS committed response loss / same capability direct, template and edit')
        assert not errors,errors
        # Only the temporary service's SQLite file receives these boundary fixtures.
        import sqlite3,hashlib
        from contextlib import closing
        now=int(time.time())
        def make_task(name,mode='active',**options):
            args=dict(name=name,target={'kind':'catalog'},inputs={'methods':['D04.RFC']},
                      separate=True,triggers=[{'kind':'manual'}],start=now-864000,current=True)
            item=auto('task',**dict(args,**options))
            if mode!='draft':auto('enable',**item)
            if mode=='paused':auto('pause',**item)
            return item['id']
        live=make_task('期次核对')
        future_id=make_task('期限未来',start=now+3600)
        make_task('期限草稿','draft')
        make_task('期限暂停','paused')
        expired=make_task('期限到期')
        paused_end=make_task('期限已停到期','paused')
        blocked=make_task('阻塞核查',triggers=[dict(kind='once',first=now-180,calendar='repair')])
        forbidden=make_task('不可补跑',current=False)
        dbfile=Path(data)/'coordination.sqlite'
        assert dbfile.is_file()
        fid=make_task('下游只读验证',target=dict(kind='cap_flow',id=target['id'],version=target['version']),inputs={})
        auto('run',id=fid,version=1,key='0')
        for _ in range(40):
            row=next(x for x in snapshot()['jobs'] if x['task']==fid)
            if row['state']=='completed':break
            time.sleep(.5)
        assert row['state']==row['business']=='completed',row
        attempt,=row['attempts']
        with closing(sqlite3.connect(dbfile)) as db:
            assert json.loads(db.execute('SELECT body FROM auto_jobs WHERE id=?',(row['id'],)).fetchone()[0])==row
            call=json.loads(db.execute("SELECT payload FROM cc_config WHERE kind='call' AND id=?",(attempt['operation_id'],)).fetchone()[0])
            assert (call['flow_id'],call['flow_version'],call['trace_id'],call['status'])==(target['id'],target['version'],attempt['trace_id'],'completed')
        page.reload()
        click('运行管理')
        page.get_by_label('任务',exact=True).select_option(fid)
        expect(page.locator('.aut tbody')).to_contain_text('下游只读调用已完成')
        click('查看详情')
        expect(d).to_contain_text('下游只读调用已完成')
        expect(d).to_contain_text(attempt['trace_id'])
        ok("关闭")
        assert not errors,errors
        print('PASS downstream',row['id'],attempt['operation_id'],call['status'])
        # Invalidate the page snapshot twice, retaining the real downstream receipt.
        def fixture_state(state):
            with closing(sqlite3.connect(dbfile)) as conn:
                with conn:
                    pending=dict(row,state=state,business='unknown',attempts=[],ended=None,started=None)
                    if state=='completed':
                        pending=dict(row,ended=None,attempts=[dict(attempt,ended=None)],
                                     events=row['events']+[dict(state=state,at=now+7200,note='恢复核实原回执')])
                    conn.execute('UPDATE auto_jobs SET state=?,body=? WHERE id=?',(state,json.dumps(pending),row['id']))
        fixture_state('unknown')
        page.reload()
        expect(page.locator('.deck')).to_contain_text('下游只读验证')
        fixture_state('completed')
        click('运行管理')
        task_select=page.get_by_label('任务',exact=True)
        task_select.select_option(fid)
        search=page.get_by_label('任务名称或追踪号',exact=True)
        search.fill('下游只读验证')
        expect(page.locator('.aut tbody')).to_contain_text('下游只读调用已完成')
        fixture_state('unknown')
        click('查看详情')
        expect(d).to_contain_text('结果未知')
        ok('关闭')
        page.route('**/api/automation/workspace',lambda route:route.abort(),times=1)
        click('查看详情')
        expect(page.locator('#notice')).to_contain_text('运行数据尚未刷新')
        expect(page.locator('dialog[open]')).to_have_count(0)
        fixture_state('completed')
        click('查看详情')
        expect(d).to_contain_text('实际结束时间 未记录')
        expect(d).to_contain_text('核实时间')
        ok('关闭')
        expect(search).to_have_value('下游只读验证')
        expect(task_select).to_have_value(fid)
        with closing(sqlite3.connect(dbfile)) as conn:
            with conn:conn.execute('UPDATE auto_jobs SET body=? WHERE id=?',(json.dumps(row),row['id']))
        print('PASS fresh runs and details, offline warning, filters, confirmation time')
        with closing(sqlite3.connect(dbfile,timeout=10)) as db:
            def job(key):
                return json.loads(db.execute('SELECT body FROM auto_jobs WHERE id=?',(key,)).fetchone()[0])
            def seed(tid,stamp,state,note,results=()):
                config=json.loads(db.execute("SELECT config FROM resources WHERE kind='automated' AND id=?",(tid,)).fetchone()[0])
                key=hashlib.sha256(f'{tid}-{stamp}'.encode()).hexdigest()
                attempts=[dict(operation_id=note+str(i),trace_id=note+'-trace-'+str(i),dispatched=stamp,ended=stamp+1,state=r)
                          for i,r in enumerate(results)]
                row=dict(id=key,task=tid,version=1,key='0',trigger=config['triggers'][0]['kind'],name=config['name'],
                         note=note,origin=stamp,at=stamp,created=stamp,updated=stamp,state=state,dest=config['dest'],
                         resource='',priority='normal',attempts=attempts,items=[],events=[])
                db.execute('INSERT INTO auto_jobs VALUES(?,?,?,?,?)',(key,state,stamp,tid,json.dumps(row)))
                return key
            with db:
                db.execute("UPDATE resources SET config=json_set(config,'$.end',?) WHERE kind='automated' AND id IN (?,?)",
                           (now-60,expired,paused_end))
                one=seed(live,now-300,'completed','第一期',['completed'])
                two=seed(live,now-240,'missed','第二期')
                three=seed(live,now-180,'failed','第三期',['failed'])
                history=seed(expired,now-300,'completed','历史完成',['completed'])
                stale=seed(expired,now-240,'blocked','过期阻塞')
                denied=seed(forbidden,now-120,'blocked','未授权阻塞')
                gap=seed(blocked,now-180,'blocked','日历未配置')
            def counts():
                values=[(s,json.loads(c)) for s,c in db.execute("SELECT status,config FROM resources WHERE kind='automated' AND status!='superseded'")]
                def status(s,c):
                    if c.get('end') and c['end']<=now:return 'ended'
                    return 'upcoming' if s=='active' and c['start']>now else s
                return [status(s,c) for s,c in values]
            limited=make_task('入队结果核对',limit=1)
            with db:
                keys=[seed(limited,now-i,'missed','容量核对') for i in (100,110)]
            page.reload()
            click('运行管理')
            page.get_by_label('任务',exact=True).select_option(limited)
            page.get_by_label('全选',exact=True).check()
            click('补跑')
            val('操作原因','两期仅一个空位')
            d.get_by_label('确认按当前数据',exact=False).check()
            ok('预检')
            expect(d.locator('label').filter(has_text='预检通过')).to_have_count(2)
            with page.expect_response(lambda r:r.url.endswith('/automation/workspace') and r.request.post_data_json.get('action')=='batch') as response:
                ok('确认补跑')
            expect(d).to_contain_text('入队失败 · 队列已满')
            expect(d).to_contain_text('已入队，等待执行')
            results=response.value.json()['results']
            assert [(r['state'],r['allowed']) for r in results]==[('queued',True),('missed',False)],results
            assert {r['id'] for r in results}==set(keys)
            assert any(e['state']=='queued' for e in job(results[0]['id'])['events'])
            assert job(results[1]['id'])['state']=='missed' and not job(results[1]['id'])['attempts']
            print('PASS mixed submission',results)
            ok('关闭')
            page.reload()
            task_filter=page.get_by_label('任务状态',exact=True)
            cards=page.locator('.aut .deck > .box')
            states=counts()
            for value in ['','draft','active','paused','upcoming','ended']:
                task_filter.select_option(value)
                expect(cards).to_have_count(states.count(value) if value else len(states))
            print('PASS SQLite task counts',len(states),{k:states.count(k) for k in set(states)})
            for tid in [future_id,expired,paused_end]:
                try:auto('run',id=tid,version=1,key='0')
                except urllib.error.HTTPError as exc:assert 400<=exc.code<500
                else:raise AssertionError('非生效任务执行未被拦截')
            search=page.get_by_label('搜索任务',exact=True)
            search.fill('期限到期')
            expect(cards).to_have_count(1)
            expect(cards.get_by_role('button',name='立即执行')).to_have_count(0)
            cards.get_by_role('button',name='详情',exact=True).click()
            expect(d).to_contain_text('已到期')
            ok('关闭')
            enabled=page.locator('.stats button').first
            expect(enabled.locator('b')).to_have_text(str(states.count('active')))
            enabled.click()
            expect(task_filter).to_have_value('active')
            expect(search).to_have_value('')
            expect(cards).to_have_count(states.count('active'))
            click('调度管理')
            click('列表')
            def select_schedule(tid,stamp):
                page.get_by_label('日期',exact=True).fill(datetime.fromtimestamp(stamp).date().isoformat())
                page.get_by_label('任务',exact=True).select_option(tid)
            def slot(note):return page.locator('.slot').filter(has_text=note)
            def check_period(key,expected):
                row=job(key)
                select_schedule(row['task'],row['at'])
                slot(row['note']).click()
                expect(d).to_contain_text('本期运行记录 · '+(str(len(expected))+' 次尝试' if expected else '尚无运行记录'))
                actual=auto('plans',task=row['task'],**{'from':row['at'],'to':row['at']+1})['slots']
                assert [x['id'] for x in actual]==[key]
                assert actual[0]['attempts']==row['attempts']
                assert [x['state'] for x in row['attempts']]==expected
                expect(d.locator('summary').filter(has_text='追踪号')).to_have_count(len(expected))
                for item in row['attempts']:expect(d).to_contain_text(item['trace_id'])
                ok('关闭')
            check_period(one,['completed'])
            check_period(two,[])
            with db:
                current=job(two)
                current.update(state='completed',attempts=[dict(state=s,operation_id='attempt'+str(i),trace_id='期二-'+str(i))
                                                        for i,s in enumerate(['failed','completed'])])
                db.execute('UPDATE auto_jobs SET state=?,body=? WHERE id=?',('completed',json.dumps(current),two))
            click('刷新')
            expect(page.locator('#notice')).to_contain_text('已读取最新配置')
            check_period(two,['failed','completed'])
            check_period(three,['failed'])
            check_period(one,['completed'])
            check_period(history,['completed'])
            expect(slot('历史完成')).to_contain_text('已到期')
            for tid,key in [(expired,stale),(forbidden,denied)]:
                select_schedule(tid,job(key)['at'])
                page.locator(f'.slot[data-slot-id="{key}"]').click()
                if job(key)['state']=='blocked':expect(d).to_contain_text('无法补跑')
                else:assert job(key)['state']=='expired' and tid==expired
                expect(d.get_by_role('button',name='进入补跑预检')).to_have_count(0)
                ok('关闭')
            print('PASS current slot / retry / history / inactive and unauthorized')
            select_schedule(blocked,now-180)
            def precheck():
                slot('日历未配置').click()
                ok('进入补跑预检')
                expect(d).to_contain_text('日历未配置')
                val('操作原因','核对本期')
                d.get_by_label('确认按当前数据',exact=False).check()
                ok('预检')
            precheck()
            expect(d).to_contain_text('请先处理日历异常')
            expect(d.get_by_role('button',name='确认补跑')).to_be_disabled()
            assert job(gap)['state']=='blocked' and not job(gap)['attempts']
            ok('关闭')
            auto('calendar',calendar=dict(id='repair',name='恢复日历',zone=zone.key,start=str(today-timedelta(days=2)),
                 end=str(today+timedelta(days=2)),weekdays=list(range(1,8)),exceptions={}))
            precheck()
            ok('确认补跑')
            expect(d).to_contain_text('操作结束')
            ok('关闭')
            for _ in range(40):
                if job(gap)['state']=='completed':break
                time.sleep(.5)
            recovered=job(gap)
            assert recovered['state']=='completed' and len(recovered['attempts'])==1,recovered
            assert len(recovered['interventions'])==1
            assert not auto('check',command='recover',ids=[gap],use_current=True)['results'][0]['allowed']
            print('PASS blocked / failed precheck / repaired calendar / single execution',gap)
            # The same calendar day has more unrelated rows than the global limit.
            limit=snapshot()['config']['scan_limit']
            midnight=datetime.fromtimestamp(now).replace(hour=0,minute=0,second=0,microsecond=0)
            start=int((midnight-timedelta(days=2)).timestamp())
            with db:
                for i in range(limit+1):
                    seed(forbidden,start+i,'completed','其他任务')
                for i in range(23):
                    seed(live,start+3600+i,'completed','指定历史')
            click('日')
            select_schedule(live,start+3600)
            expect(slot('指定历史')).to_have_count(23)
            rows=db.execute('SELECT id FROM auto_jobs WHERE task=? AND due>=? AND due<? ORDER BY due,id',
                            (live,start,start+86400)).fetchall()
            assert [s.get_attribute('data-slot-id') for s in slot('指定历史').all()]==[r[0] for r in rows]
            expect(page.locator('.aut')).not_to_contain_text('计划过多')
            select_schedule(forbidden,start)
            expect(page.locator('.aut')).to_contain_text('计划过多')
            expect(slot('其他任务')).to_have_count(limit)
            print('PASS Chrome history vs SQLite',len(rows),limit+1,limit)
            # Batch safety through the actual HTTP boundary plus a SQLite before/after check.
            def refuses(action,**fields):
                try:auto(action,**fields)
                except urllib.error.HTTPError as err:
                    assert err.code in (409,422),err
                    return
                raise AssertionError('unexpected acceptance: '+action)
            batch_task=make_task('范围核对','paused')
            with db:
                a1=seed(batch_task,now-400,'queued','甲')
                a2=seed(batch_task,now-300,'queued','乙')
                a3=seed(batch_task,now-200,'queued','丙')
            def cancel_check(ids):
                return auto('check',command='cancel',ids=ids)['proof']
            def cancel_body(proof,ids):
                return dict(command='cancel',proof=proof,ids=ids)
            frozen=cancel_check([a1,a2])
            refuses('batch',command='cancel',ids=[a1])
            refuses('batch',**cancel_body(frozen,[a1,a3]))
            refuses('batch',**cancel_body(dict(frozen,signature='bad'),[a1]))
            def transition(key,new):
                with db:
                    row=job(key)
                    row['state']=new
                    db.execute('UPDATE auto_jobs SET state=?,body=? WHERE id=?',(new,json.dumps(row),key))
            transition(a2,'cancelled')
            refuses('batch',**cancel_body(frozen,[a1,a2]))
            assert job(a1)['state']=='queued'
            mixed=cancel_check([a1,a2])
            assert list(mixed['allowed'])==[a1]
            transition(a2,'waiting')
            refuses('batch',**cancel_body(mixed,[a1,a2]))
            op=secrets.token_hex()
            approved=cancel_body(mixed,[a1])
            auto('batch',operation_id=op,**approved)
            assert auto('batch',operation_id=op,**approved)['replayed']
            refuses('batch',operation_id=op,**cancel_body(mixed,[a2]))
            assert job(a1)['state']=='cancelled' and len(job(a1)['events'])==1
            assert job(a2)['state']=='waiting'
            page.reload()
            click('运行管理')
            page.get_by_label('任务',exact=True).select_option(batch_task)
            page.get_by_label('全选',exact=True).check()
            click('取消或请求终止')
            val('操作原因','确认只取消一个期次')
            ok('预检')
            enabled_rows=d.locator('input[type=checkbox]:enabled')
            expect(enabled_rows).to_have_count(2)
            expect(d.locator('input[type=checkbox]:disabled')).to_have_count(1)
            enabled_rows.last.uncheck()
            with page.expect_request(lambda r:r.url.endswith('/automation/workspace') and r.post_data_json['action']=='batch') as posted:
                ok('确认取消或请求终止')
            expect(d).to_contain_text('操作结束')
            submitted=posted.value.post_data_json['ids']
            assert len(submitted)==1 and submitted[0] in (a2,a3)
            assert [k for k in (a2,a3) if job(k)['state']=='cancelled']==submitted
            ok('关闭')
            print('PASS HTTP batch subset, denied then allowed, tampering, scope change, replay / UI shrink')
            # Advance the pause boundary in the disposable database; normal scan and dispatch remain live.
            base_time=int(time.time())-86400+6
            high=make_task('高频恢复核对','paused',start=base_time-864000,
                           triggers=[dict(kind='interval',first=base_time,seconds=10)])
            ref_high=dict(id=high,version=1)
            with db:
                db.execute("UPDATE cc_config SET payload=json_set(payload,'$.at',?) WHERE kind='pause_info' AND id=?",(base_time,high))
                db.execute("UPDATE cc_config SET payload=json_set(payload,'$.next',?) WHERE kind='time_cursor' AND id=?",(base_time,high+'.1.0'))
                done=seed(high,base_time-100,'completed','已完成',['completed'])
                queued=seed(high,base_time-90,'queued','暂停前入队')
                waiting=seed(high,base_time-80,'waiting','提前生成')
                overdue=seed(high,base_time-8*86400,'queued','过期')
                future=seed(high,now+4000,'waiting','未来')
                running=seed(high,base_time-60,'running','执行中',['running'])
            old=auto('resume_preview',**ref_high)
            assert old['counts']['running']==1 and old['counts']['expired']==1
            transition(running,'completed')
            refuses('enable',**ref_high,proof=old['proof'])
            preview=auto('resume_preview',**ref_high)
            counts=preview['counts']
            expected=(preview['proof']['stamp']-base_time)//10+1
            assert counts['generated']==expected and expected>=8640
            assert counts['total']==expected+3 and counts['eligible']==expected+2
            assert counts['expired']==1 and counts['future']==1 and counts['queued']==2 and counts['waiting']==1
            assert not preview['complete'] and preview['unshown']==counts['total']-20
            keys=list(preview['proof']['allowed'])
            assert len(keys)==20
            def reserve(ids):
                return dict(ref_high,command='reserve_recovery',proof=preview['proof'],ids=ids)
            refuses('batch',**reserve([keys[0],done]))
            refuses('batch',**reserve(keys+[overdue]))
            auto('batch',**reserve(keys[:1]))
            assert not db.execute('SELECT 1 FROM auto_jobs WHERE id=?',(keys[0],)).fetchone()
            page.reload()
            high_card=page.locator('.deck > .box').filter(has_text='高频恢复核对')
            high_card.get_by_role('button',name='恢复',exact=True).click()
            expect(d).to_contain_text('部分明细')
            expect(d).to_contain_text('已分批确认 1')
            expect(d.get_by_role('button',name='全部可补')).to_have_count(0)
            expect(d.locator('input[type=checkbox]')).to_have_count(20)
            d.locator('input[type=checkbox]').first.check()
            with page.expect_request(lambda r:r.url.endswith('/automation/workspace') and r.post_data_json.get('command')=='reserve_recovery') as req:
                ok('确认本批并继续选择')
            expect(d).to_contain_text('已分批确认 2')
            second=req.value.post_data_json['ids'][0]
            assert second!=keys[0]
            ok('关闭')
            high_card.get_by_role('button',name='恢复',exact=True).click()
            expect(d).to_contain_text('已分批确认 2')
            with page.expect_response(lambda r:r.url.endswith('/automation/workspace') and r.request.post_data_json['action']=='enable') as enabled_response:
                ok('确认恢复')
            result=enabled_response.value.json()
            assert set(result['recovered'])=={keys[0],second}
            expect(page.locator('#notice')).to_contain_text('补跑入队 2',timeout=20000)
            for _ in range(90):
                if all(job(k)['state']=='completed' for k in result['recovered']):break
                time.sleep(.5)
            for k in result['recovered']:
                assert job(k)['state']=='completed' and len(job(k)['attempts'])==1
                assert len(job(k)['interventions'])==1
            assert all(job(k)['state']=='paused_gap' for k in [queued,waiting])
            assert job(overdue)['state']=='expired' and job(future)['state']=='waiting'
            assert all(len(job(k)['attempts'])==1 for k in (done,running))
            audit=[json.loads(r[0]) for r in db.execute("SELECT payload FROM cc_config WHERE kind='auto_audit' AND json_extract(payload,'$.object')=?",(high,))]
            assert sum(r['action']=='batch' for r in audit)==2
            assert any(r['result'].get('recovered')==result['recovered'] for r in audit)
            assert {r[0] for r in db.execute("SELECT id FROM auto_jobs WHERE task=? AND json_extract(body,'$.recovery')=1",(high,))}==set(result['recovered'])
            print('PASS mixed high frequency',counts,'shown',len(keys),'unshown',preview['unshown'],'approved',result['recovered'])
        assert not errors,errors
        browser.close()
    except Exception:
        print('ERRORS',errors,page.locator('body').inner_text()[-660:])
        raise
    finally:
        proc.terminate()
        proc.wait()
