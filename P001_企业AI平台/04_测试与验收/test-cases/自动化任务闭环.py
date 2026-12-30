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
        def create():
            page.locator('.aut').first.get_by_role('button',name='新建任务',exact=True).click()
            val('任务名称','核对内置执行目录')
            d.locator('summary').first.click()
            d.get_by_role('checkbox',name='参数化 SQL',exact=False).check()
            d.get_by_role('checkbox',name='文件快照取样',exact=False).check()
            ok('＋ 添加触发器')
            d.get_by_label('触发类型',exact=True).last.select_option('daily')
            val('执行时间','09:00')
            ok('预览排期')
            expect(d).to_contain_text('每天 ·')
            ok('保存草稿')
            expect(page.locator('.deck')).to_contain_text('核对内置执行目录')
        create()
        page.locator('.deck').get_by_role('button',name='启用',exact=True).click()
        ok('确认启用')
        click('立即执行')
        ok('确认执行')
        click('运行管理')
        expect(page.locator('.aut tbody')).to_contain_text('核对内置执行目录')
        for i in range(15):
            if '部分成功' in page.locator('.aut tbody').inner_text():break
            time.sleep(1)
            click('刷新回执')
            page.wait_for_timeout(180)
        expect(page.locator('.aut tbody')).to_contain_text('部分成功')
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
        browser.close()
    except Exception:
        print('ERRORS',errors,page.locator('body').inner_text()[-660:])
        raise
    finally:
        proc.terminate()
        proc.wait()
