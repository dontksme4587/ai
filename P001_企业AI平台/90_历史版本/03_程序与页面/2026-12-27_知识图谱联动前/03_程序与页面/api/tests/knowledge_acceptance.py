"""隔离环境回归，需 Playwright Chromium 和 openpyxl。禁止指定业务库。"""
import sys, tempfile, subprocess, pathlib, json, time, socket, urllib.request, urllib.error, base64
from playwright.sync_api import sync_playwright
p=pathlib.Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory(dir=p.parent/'99_临时文件') as tmp:
    with socket.socket() as sk:
        sk.bind(('127.0.0.1',0))
        port=sk.getsockname()[1]
    url='http://127.0.0.1:'+str(port)
    srv=subprocess.Popen([sys.executable,'-X','utf8','-B',str(p/'api/src/modules/brain/app.py'),'--port',str(port),'--data-dir',tmp,'--site-dir',str(p/'web/src/pages')],stdout=subprocess.DEVNULL)
    def req(path,body=None,expected=200,method=None):
        try:
            r=urllib.request.urlopen(urllib.request.Request(url+'/api/knowledge/'+path,data=None if body is None else json.dumps(body).encode(),headers={'Content-Type':'application/json'},method=method),timeout=10)
        except urllib.error.HTTPError as e:r=e
        with r:
            data=json.load(r)
            assert r.status==expected,(path,r.status,data)
            return data
    try:
        for n in range(40):
            try:
                if srv.poll()!=None:raise RuntimeError('server')
                req('catalog');break
            except urllib.error.URLError:time.sleep(.15)
        assert not req('assets')['assets']
        for path in ('/api/brain/assets','/api/brain/terms','/api/brain/guided'):
            request=urllib.request.Request(url+path,data=b'{"action":"inventory"}' if 'guided' in path else None,headers={'Content-Type':'application/json'})
            with urllib.request.urlopen(request) as r:assert r.status==200
        print('isolated empty catalog OK')
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True)
            page=browser.new_page(viewport={'width':1440,'height':900})
            page.set_default_timeout(4500)
            errs=[]
            page.on('pageerror',lambda ex:errs.append(str(ex)))
            page.on('response',lambda r:errs.append((r.status,r.url)) if r.status>=400 else None)
            page.goto(url+'/#brain')
            for route in ['brain','policy','flow','auto','ucc','knowledge']:
                page.locator('nav a[href="#'+route+'"]').click()
                page.frame_locator('iframe:visible').locator('body').wait_for()
                page.wait_for_timeout(120)
                print(route,page.locator('iframe:visible').get_attribute('src'))
            f=page.frame_locator('iframe[title="知识库"]')
            f.locator('#entries .empty').wait_for()
            for tab in ['import','search','model','catalog']:
                f.locator('[data-tab="'+tab+'"]').click()
                f.locator('#'+tab+'Tab').wait_for()
            f.locator('#newEntry').click()
            f.locator('#fName').fill('版本引用检查')
            f.locator('#fDefinition').fill('检查术语的版本引用')
            f.locator('#fEvidence').fill('知识模型接口契约')
            f.locator('#save').click()
            f.locator('[data-entry]:visible').first.click()
            f.locator('#publish').click()
            f.locator('#entries .green').wait_for()
            f.locator('#newModel').click()
            f.locator('#concepts select').select_option(index=1)
            f.locator('#mName').fill('版本校验')
            f.locator('#addProp').click()
            f.locator('#props input[placeholder="属性名称"]').fill('版本')
            f.locator('#props select').last.select_option(label='整数')
            f.locator('#addRule').click()
            f.locator('#limits select').first.select_option(label='范围')
            f.locator('#limits .attr').select_option(index=1)
            f.locator('#limits input[placeholder="约束说明"]').fill('有效版本')
            f.locator('#limits input[placeholder="下限"]').fill('1')
            f.locator('#limits input[placeholder="上限"]').fill('2')
            f.locator('#save').click()
            f.locator('#dialog').wait_for(state='hidden')
            f.locator('[data-tab="model"]').click()
            f.locator('[data-model]').first.click()
            f.locator('#publish').click()
            f.locator('#models .green').wait_for()
            f.locator('#impact [data-hist]').first.click()
            f.locator('.node').first.wait_for()
            page.reload()
            f.locator('#entries .green').wait_for()
            print('browser navigation, publish, history, structure, refresh OK',errs)
            assert not errs
            for file in ['自动建模.html','模型目录.html#business','模型目录.html#metric','数据对象管理.html','业务对象管理.html','知识图谱.html#browse']:
                page.goto(url+'/'+file)
                page.wait_for_timeout(180)
                assert page.locator('body').inner_text().strip()
            print('secondary navigation',errs)
            assert not errs
            browser.close()
        data=req('catalog')
        e=data['entries'][0];m=data['models'][0]
        assert m['definition']['properties'][0]['type']=='整数'
        assert m['definition']['constraints'][0]['property']=='版本'
        path='entries/'+e['id']
        assert req('search',dict(q='请查询版本引用检查'))['count']==1
        req(path,{**e,'definition':'修订定义'},method='PUT')
        assert req('search',dict(q='版本引用检查'))['entries'][0]['version_no']==1
        req(path+'/publish',{})
        assert req(path+'/versions/1')['state']=='已替代'
        assert req('assets')['links'][0]['stale']
        req('models',m,422)
        req('models',dict(name='引用验证',definition=dict(concepts=['校验'],references=[dict(asset_type='metric',asset_id='absent',version=1,status='已发布')])),422)
        req('entries',dict(preferred_name='密码=请勿保存'),422)
        req('models',dict(name='校验失败',definition=dict(concepts=['校验'],relations=['校验|包含|不存在|1:N'])))
        bad=req('catalog')['models'][0]
        req('models/'+bad['id']+'/publish',{},422)
        csv='知识类型,标准名称,定义,依据\n术语,导入校验,检查重复导入,接口契约\n术语,错误行,=SUM(A1),来源\n'
        x=dict(file=base64.b64encode(csv.encode()).decode())
        res=req('import',x)
        assert res['rows'][0]['ready'] and not res['rows'][1].get('ready')
        commit=dict(**x,batch=res['batch'],selected=[2])
        assert req('import',commit)['rows'][0]['status']=='已存草稿'
        assert '重复' in req('import',commit)['rows'][0]['status']
        import io,openpyxl
        wb=openpyxl.Workbook()
        sh=wb.active
        sh.append(['知识类型','标准名称','定义','依据'])
        sh.append(['术语','文件导入检查','重复校验','接口契约'])
        def xlsx():
            buf=io.BytesIO()
            wb.save(buf)
            return dict(file=base64.b64encode(buf.getvalue()).decode())
        assert req('import',xlsx())['rows'][0]['ready']
        sh.column_dimensions['D'].hidden=True
        req('import',xlsx(),422)
        sh.column_dimensions['D'].hidden=False
        sh['C2']='=1+1'
        req('import',xlsx(),422)
        req('verify',{},422)
        req('feedback',dict(id=e['id'],version=1,note='历史核对'))
        req('resolve',dict(id=e['id'],version=1),422)
        assert req('resolve',dict(id=e['id'],version=2))['entry']['version_no']==2
        print('xlsx import, hidden column, formula, feedback, resolve OK')
        print('version, invalid reference, stale reference, search, invalid relation, sensitive input, import checks OK')
    finally:
        srv.terminate()
        srv.wait()
        lines=(pathlib.Path(tmp)/'logs/service.log').read_text(encoding='utf8').splitlines()
        print('\n'.join([x for x in lines if 'Error' in x or 'line ' in x][-22:]))
