"""Isolated browser check: internal registry reads only, no enterprise data."""
import json,socket,sys,tempfile,subprocess,time,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

dev=Path(__file__).resolve().parents[2]/'03_程序与页面'
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port=sock.getsockname()[1]
base=f'http://127.0.0.1:{port}'
with tempfile.TemporaryDirectory() as data, sync_playwright() as pw:
    proc=subprocess.Popen([sys.executable,'-B','api/src/modules/brain/app.py','--port',str(port),
        '--data-dir',data,'--site-dir',str(dev/'web/src/pages')],cwd=dev,stderr=subprocess.DEVNULL)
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
        page.goto(base+'/ucc.html')
        def button(where,title):
            where.get_by_role('button',name=title,exact=True).click()
        def opened():
            button(page.locator('.ucc-list article').filter(has_text='METHODS.READ'),'详情与测试')
            return page.locator('dialog[open]')
        def waitmsg(msg):
            expect(page.locator('#notice')).to_contain_text(msg)
        page.get_by_text('＋ 登记能力',exact=True).click()
        page.get_by_label('能力编号',exact=True).fill('METHODS.READ')
        page.get_by_label('能力名称',exact=True).fill('读取方式目录')
        button(page,'保存草稿')
        waitmsg('草稿已保存')
        d=opened()
        button(d,'绑定实例')
        waitmsg('已保存')
        d=opened()
        button(d,'执行测试')
        waitmsg('测试通过')
        d=opened()
        d.get_by_text('引用与影响',exact=True).click()
        button(d,'检查引用与契约差异')
        d.get_by_role('checkbox',name='已核对影响和契约差异',exact=False).check()
        button(d,'确认发布')
        waitmsg('已保存')
        d=opened()
        d.get_by_text('路由规则与调用',exact=True).click()
        d.get_by_label('规则编号',exact=True).fill('catalog.route')
        button(d,'新增路由')
        waitmsg('已保存')
        d=opened()
        d.get_by_text('路由规则与调用',exact=True).click()
        button(d,'预览命中规则')
        d.get_by_text('"matched"',exact=False).first.wait_for()
        d.get_by_role('checkbox',name='已核对路由',exact=False).check()
        button(d,'按路由执行')
        waitmsg('已收到调用回执')
        expect(page.locator('dialog[open] pre')).to_contain_text('D07.FILE')
        button(page.locator('dialog[open]'),'关闭')
        page.reload()
        button(page,'调用记录')
        expect(page.locator('tbody')).to_contain_text('METHODS.READ')
        button(page,'提供方管理')
        page.get_by_text('＋ 登记提供方',exact=True).click()
        page.get_by_label('提供方编号',exact=True).fill('catalog.provider')
        page.get_by_label('提供方名称',exact=True).fill('目录服务')
        page.get_by_label('服务类型',exact=True).fill('HTTPS')
        button(page,'保存提供方')
        waitmsg('已保存')
        expect(page.locator('.ucc-split h2')).to_have_text('目录服务')
        for width in (390,1280,1920):
            page.set_viewport_size(dict(width=width,height=880))
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
        page.set_viewport_size(dict(width=1280,height=900))
        page.goto(base+'/flow.html')
        page.get_by_label('能力流程名称',exact=True).fill('方式目录流程')
        button(page,'保存能力节点草稿')
        waitmsg('已保存能力流程草稿')
        def activate(title):
            host=page.locator('article').filter(has_text=title)
            for action in ['复验','发布','启用']:
                button(host,action)
            expect(host.get_by_role('button',name='停用',exact=True)).to_be_visible()
        activate('方式目录流程')
        page.goto(base+'/auto.html')
        page.get_by_label('能力任务名称',exact=True).fill('方式目录任务')
        button(page,'创建能力任务草稿')
        waitmsg('已创建能力任务草稿')
        activate('方式目录任务')
        button(page,'预览实际目标')
        page.get_by_text('"matched"',exact=False).first.wait_for()
        page.get_by_role('checkbox',name='确认向绑定目标发送本次参数').check()
        button(page,'执行只读节点')
        page.get_by_text('D07.FILE',exact=False).first.wait_for()
        page.goto(base+'/ucc.html')
        button(page,'调用记录')
        expect(page.locator('tbody')).to_contain_text('自动化任务')
        task=read_api('/api/capability-center')['calls'][0]
        assert task['task_id'] and task['snapshot']['output_digest']
        button(page,task['trace_id'])
        expect(page.locator('dialog[open]')).to_contain_text('查看任务')
        button(page.locator('dialog[open]'),'关闭')
        print('PASS flow / task / read / snapshot')
        assert not errors,errors
        browser.close()
        print('PASS browser register / bind / test / publish / route / read / call history / provider / widths')
    finally:
        proc.terminate()
        proc.wait()
