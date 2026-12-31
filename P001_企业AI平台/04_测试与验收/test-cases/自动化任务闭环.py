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
            return post('/api/automation/workspace',dict(confirmed=True,operation_id=secrets.token_hex(),reason='隔离验收',action=action,**fields))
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
        browser.close()
    except Exception:
        print('ERRORS',errors,page.locator('body').inner_text()[-660:])
        raise
    finally:
        proc.terminate()
        proc.wait()
