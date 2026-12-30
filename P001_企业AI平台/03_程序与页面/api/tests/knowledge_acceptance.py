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
            f.locator('[data-tab="catalog"]').click()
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
            f.locator('#addConcept').click()
            f.locator('#concepts .cName').last.fill('版本依据')
            f.locator('#addRelation').click()
            f.locator('#relations .end').first.select_option(index=1)
            f.locator('#relations input').fill('包含')
            f.locator('#relations .end').last.select_option(index=2)
            f.locator('#relations select').last.select_option(label='1:N')
            f.locator('#addConcept').click()
            f.locator('#concepts .cName').last.fill('依据来源')
            f.locator('#addRelation').click()
            f.locator('#relations .end').nth(2).select_option(index=2)
            f.locator('#relations input').last.fill('来自')
            f.locator('#relations .end').last.select_option(index=3)
            f.locator('#relations select').last.select_option(label='N:1')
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
            with page.expect_popup() as popup:
                f.locator('#dialog').get_by_text('查看知识图谱',exact=False).click()
            graph=popup.value
            graph.set_default_timeout(4500)
            graph.on('pageerror',lambda ex:errs.append(str(ex)))
            graph.locator('#world .edge').wait_for()
            assert graph.locator('#world .node').count()==2
            assert '下限 1' in graph.locator('#info').inner_text()
            assert 'entries' in graph.locator('#info a').first.get_attribute('href')
            graph.locator('#world .edge text').click()
            assert '1:N' in graph.locator('#info').inner_text()
            graph.get_by_text('查看终点').click()
            assert graph.locator('#info h2').inner_text()=='版本依据'
            graph.get_by_text('设为起点').click()
            assert '找到 1 条路径' in graph.locator('.foot').inner_text()
            graph.get_by_label('起点').select_option(index=2)
            assert '没有出向关系' in graph.locator('.foot').inner_text()
            graph.get_by_text('返回上个中心').click()
            graph.get_by_text('返回上个中心').click()
            graph.get_by_label('终点').select_option(index=2)
            assert '找到 1 条路径' in graph.locator('.foot').inner_text()
            graph.get_by_label('终点').select_option(index=3)
            assert graph.locator('#world .edge').count()==2
            graph.locator('details summary').click()
            graph.locator('details button').first.click()
            assert graph.locator('#info h2').inner_text()=='来自'
            graph.goto(url+'/知识图谱.html#browse')
            graph.get_by_role('button',name='知识模型图谱').click()
            graph.locator('dialog a').first.click()
            graph.locator('#world .edge').wait_for()
            pinned=graph.url
            model=req('catalog')['models'][0]
            model['definition']['change_note']='版本追溯检查'
            model['name']='版本校验修订'
            route='models/'+model['id']
            req(route,model,method='PUT')
            graph.goto(pinned.replace('v=1','v=2'))
            graph.get_by_text('只可查看已发布',exact=False).wait_for()
            assert not graph.locator('#world').count()
            req(route+'/publish',{})
            graph.goto(pinned)
            graph.locator('#world .edge').wait_for()
            assert '已替代' in graph.locator('.title').inner_text()
            assert '版本校验 · v1' in graph.locator('h1').inner_text()
            graph.close()
            print('published knowledge graph, evidence, navigation, path OK')
            page.reload()
            f.locator('[data-tab="catalog"]').click()
            f.locator('#entries .green').wait_for()
            f.locator('#newEntry').click()
            f.locator('#fKind').select_option('relation')
            f.locator('#joinType').select_option('LEFT')
            f.locator('#joinCard').select_option('1:N')
            f.locator('#joinGrain').fill('版本')
            f.locator('#joinPairs').fill('knowledge_entry.id=knowledge_audit.asset_id\nknowledge_entry.version_no=knowledge_audit.version_no')
            f.locator('#fName').fill('版本与审核记录关联')
            f.locator('#fSystem').fill('平台知识库')
            f.locator('#fDefinition').fill('按条目版本关联审核记录')
            f.locator('#fEvidence').fill('知识库接口契约')
            f.locator('#save').click()
            f.locator('#dialog').wait_for(state='hidden')
            f.locator('#entries [data-entry]').filter(has_text='版本与审核记录关联').click()
            f.locator('#publish').wait_for()
            assert 'KNOWLEDGE_ENTRY.ID' in f.locator('#joinPairs').input_value()
            f.locator('#publish').click()
            f.locator('#dialog').wait_for(state='hidden')
            f.locator('#entries .green').nth(1).wait_for()
            page.wait_for_load_state('networkidle')
            print('browser navigation, publish, history, structure, refresh OK',errs)
            assert not errs
            for file in ['自动建模.html','模型目录.html#business','模型目录.html#metric','数据对象管理.html','业务对象管理.html','知识图谱.html#browse']:
                page.goto(url+'/'+file)
                if file.startswith('自动建模'):page.locator('#guide strong').wait_for()
                elif '对象管理' in file:page.locator('.empty').first.wait_for()
                elif file.startswith('知识图谱'):page.get_by_role('button',name='知识模型图谱').wait_for()
                else:page.locator('#pageTitle').filter(has_text='模型').wait_for()
                assert page.locator('body').inner_text().strip()
            print('secondary navigation',errs)
            assert not errs
            browser.close()
        data=req('catalog')
        e=next(a for a in data['entries'] if a['kind']=='term');m=data['models'][0]
        rules=req('search',dict(q='knowledge_entry.id',system_name='平台知识库'))
        assert rules['status']=='已命中'
        rule=rules['entries'][0]
        spec=rule['relation_spec']
        assert len(spec['pairs'])==2 and spec['join']=='LEFT' and spec['cardinality']=='1:N'
        for invalid in ('A.X=B.Y&A.Z=C.Z','A.X=B.Y&A.X=B.Y','A.X=B.Y OR 1=1'):
            req('entries',{**rule,'relation_spec':{**spec,'pairs':invalid}},422)
        csv_spec='知识类型,标准名称,定义,系统,依据,连接方式,关联基数,适用粒度,关联字段对\n关联规则,关联规则预检,版本匹配,平台知识库,接口契约,INNER,1:1,条目,knowledge_entry.id=knowledge_audit.asset_id\n'
        row=req('import',dict(file=base64.b64encode(csv_spec.encode()).decode()))['rows'][0]
        assert row['ready'] and row['relation_spec']['pairs']==[['KNOWLEDGE_ENTRY.ID','KNOWLEDGE_AUDIT.ASSET_ID']]
        sys.path[:0]=[str(p/'api/src/modules/brain'),str(p/'api/src/modules')]
        from guided_assets import parse_joins
        from engine import ApiError
        names=['KNOWLEDGE_ENTRY','KNOWLEDGE_AUDIT']
        join='KNOWLEDGE_AUDIT|LEFT|1:N|VERSION_NO=VERSION_NO&ID=ASSET_ID'
        assert parse_joins({'joins':join},names,[rule])[0][:2]==('LEFT','1:N')
        for value in (join.replace('LEFT','INNER'),join.replace('1:N','1:1'),join.split('&')[0]):
            try:parse_joins({'joins':value},names,[rule])
            except ApiError as ex:assert '知识依据' in ex.message
            else:raise AssertionError('应当拦截不一致的关联')
        print('relationship editor, version, field validation, guided join and CSV preview OK')
        from knowledge import KnowledgeEngine
        from contextlib import closing
        with tempfile.TemporaryDirectory(dir=tmp) as old:
            legacy=KnowledgeEngine(old)
            saved=legacy.save_entry({'preferred_name':'版本兼容检查','definition':'校验版本','evidence':'契约'})
            legacy.publish_entry(saved['id'])
            with closing(legacy._conn()) as db,db:
                db.execute('ALTER TABLE knowledge_entry DROP COLUMN relation_spec')
            for _ in range(2):
                upgraded=KnowledgeEngine(old)
                existing=upgraded.get_entry(saved['id'])
                assert existing['relation_spec']=={} and existing['published_at'] and existing['version_no']==1
            assert upgraded.save_entry(existing,saved['id'])['version_no']==2
        print('isolated schema upgrade, restart, previous published entry and revision OK')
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
        sh['C2']='检查重复导入'
        stats=wb.create_sheet('统计')
        stats['A1']='=1+1'
        multi=xlsx()
        choices=req('import',multi)
        assert choices['choose_sheet'] and choices['sheets']==wb.sheetnames
        checked=req('import',dict(**multi,sheet=sh.title))
        assert checked['rows'][0]['ready'] and checked['sheet']==sh.title
        req('import',dict(**multi,sheet='统计'),422)
        req('import',dict(**multi,sheet='不存在'),422)
        req('import',dict(**multi,selected=[2],batch=checked['batch']),422)
        wb.copy_worksheet(sh).title='另一个目录'
        req('import',dict(**xlsx(),sheet='另一个目录',selected=[2],batch=checked['batch']),422)
        print('multiple sheets, formula isolation and sheet pinning OK')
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
