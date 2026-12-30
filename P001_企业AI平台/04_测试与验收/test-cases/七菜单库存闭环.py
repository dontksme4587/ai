"""隔离库接口与 Chrome 联合回归。加 --ambiguous 复现一项指标匹配两个角色。"""
from pathlib import Path
import sys,subprocess,tempfile,urllib.request as u,urllib.error,json,base64,socket,time,io
import openpyxl
from playwright.sync_api import sync_playwright
if not __debug__:raise RuntimeError('请关闭 Python 优化，测试依赖断言')
ambiguous='--ambiguous' in sys.argv
multi='--multi' in sys.argv
scoped='--scope' in sys.argv
assert sum([ambiguous,multi,scoped])<=1
dev=Path(__file__).resolve().parents[2]/'03_程序与页面'
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
url=f'http://127.0.0.1:{port}'
def req(path,data=None,method=None,expected=None):
    try:
        with u.urlopen(u.Request(url+path,None if data is None else json.dumps(data).encode(),{'Content-Type':'application/json'},method=method),timeout=6) as r:
            assert not expected
            return json.load(r)
    except urllib.error.HTTPError as ex:
        msg=json.load(ex)
        if expected==ex.code:return msg
        print(path,msg['error']['message']);raise
def start():
    global proc
    build='qa-'+Path(d).name
    proc=subprocess.Popen([sys.executable,'-B','api/src/modules/brain/app.py','--port',str(port),'--site-dir',str(dev/'web/src/pages'),'--data-dir',d,'--build',build],cwd=dev,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    for _ in range(65):
        if proc.poll() is not None:raise RuntimeError("隔离服务已退出")
        try:
            assert req('/api/v1/health')['build']==build
            return
        except OSError:time.sleep(.1)
    raise RuntimeError('启动失败')
def stop():
    proc.terminate();proc.wait()
def visit(step):
    page.locator('a[href="#brain"]').click()
    frame=page.frame_locator('iframe[title*="大脑"]')
    frame.locator('[data-step="'+step+'"]').click()
    page.wait_for_timeout(350)
    return page.frames[1]
def model(step,title):
    fr=visit(step)
    fr.get_by_text('新建模型',exact=False).first.click()
    fr.locator('#nm').fill(title)
    fr.locator('#desc').fill('按物料编码核对库存')
    fr.locator('#editor button').click()
    return fr
with tempfile.TemporaryDirectory() as d,sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    page=browser.new_page()
    page.set_default_timeout(3000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda e:(print('dialog',e.message[:140]),e.accept()))
    try:
        start()
        page.goto(url+'/#brain')
        capabilities=req('/api/v1/capabilities')
        assert any('业务对象管理' in k for k in capabilities['available'])
        assert not any('业务对象管理' in k for k in capabilities['not_implemented'])
        assert not req('/api/v1/sources')['sources']
        assert not req('/catalog9.json')['data']
        assert not req('/api/models')['state']['models']
        book=openpyxl.Workbook()
        cols=['物料编码','库存数量']+(['工厂','库存日期','计量单位'] if scoped else [])
        book.active.append(cols)
        for i in range(1,26):book.active.append([f'QA{i:03}',i]+(['1100' if i<=12 else '1200','2026-12-25' if i<=20 else '2026-12-26','件' if i<=24 else '箱'] if scoped else []))
        buf=io.BytesIO();book.save(buf)
        body=dict(name='库存核查',file_name='inventory.xlsx',content_base64=base64.b64encode(buf.getvalue()).decode(),kind='本机文件',tables=[dict(sheet_index=0,header_row=1,table_name='库存明细')])
        req('/api/v1/sources/preview',body)
        req('/api/v1/sources',body)
        t=req('/api/v1/tables')['tables'][0];tid=t['id']
        assert t['current_status']=='usable'
        assert req('/api/v1/tables/batch-status',dict(ids=[tid],enabled=True))['summary']['ok']==1
        detail=req('/api/v1/tables/'+tid)
        definition=dict(name='库存明细对象',grain='一行一个物料',source_id=t['source_id'],main_table_id=tid,attributes=[dict(name=k,mapping=dict(type='direct',table_id=tid,pos=m['pos'],field=k)) for k,m in zip(cols,detail['mapping'])])
        req('/api/v2/objects',dict(definition=definition))
        assert not req('/catalog9.json')['data']
        oid=req('/api/v2/objects')['objects'][0]['id']
        req('/api/v2/objects/'+oid+'/publish',{})
        biz=dict(name='库存物料',objects=[dict(object_id=oid)],attrs=[dict(name=n,key=i==0,mappings=[dict(object_id=oid,attr_name=n)]) for i,n in enumerate(cols)])
        req('/api/v3/objects',dict(definition=biz))
        assert not req('/catalog9.json')['biz']
        bid=req('/api/v3/objects')['objects'][0]['id']
        req('/api/v3/objects/'+bid+'/publish',{})
        if multi:
            # QA025 has inventory but no matching master. QA026 has no inventory.
            other=openpyxl.Workbook()
            other.active.append(['物料编码','物料名称'])
            for i in [*range(1,25),26]:
                other.active.append([f'QA{i:03}',f'品名{i}'])
            raw=io.BytesIO()
            other.save(raw)
            req('/api/v1/sources',dict(name='物料清单',file_name='parts.xlsx',
                content_base64=base64.b64encode(raw.getvalue()).decode(),kind='本机文件',
                tables=[dict(sheet_index=0,header_row=1,table_name='物料主数据')]))
            table=next(x for x in req('/api/v1/tables')['tables'] if x['id']!=tid)
            tid2=table['id']
            assert req('/api/v1/tables/batch-status',dict(ids=[tid2],enabled=True))['summary']['ok']==1
            req('/api/v2/objects',dict(definition=dict(name='物料主数据',grain='一行一个物料',
                source_id=table['source_id'],main_table_id=tid2,attributes=[
                dict(name=n,mapping=dict(type='direct',table_id=tid2,pos=i,field=n))
                for i,n in enumerate(['物料编码','物料名称'])])))
            oid2=next(x['id'] for x in req('/api/v2/objects')['objects'] if x['id']!=oid)
            req('/api/v2/objects/'+oid2+'/publish',{})
            other_biz=dict(name='物料清单',objects=[dict(object_id=oid2)],attrs=[
                dict(name=n,key=i==0,mappings=[dict(object_id=oid2,attr_name=n)])
                for i,n in enumerate(['物料编码','物料名称'])])
        else:
            other_biz={**biz,'name':'库存记录','attrs':biz['attrs'] if ambiguous else biz['attrs'][:1]}
        req('/api/v3/objects',dict(definition=other_biz))
        second=next(o['id'] for o in req('/api/v3/objects')['objects'] if o['id']!=bid)
        req('/api/v3/objects/'+second+'/publish',{})
        cat=req('/catalog9.json')
        assert not cat['errors'] and len(cat['data'][0]['rows'])==25 and cat['biz'][0]['identity']==cols[:1]
        for entry,label in [('ingest','库存明细'),('data','库存明细对象'),('business','库存物料')]:
            visit(entry).get_by_text(label,exact=False).first.wait_for()
        before=req('/api/models')
        fr=model('metric','库存总量')
        assert not fr.evaluate("""()=>{
                add7('obj',Object.keys(db7).find(id=>cols(id).includes('库存数量'))); add7('sum')
                pending={index:0,f:'库存数量'}; wire7(1)
                return check5()
        }""")
        assert fr.evaluate("""()=>{
                show(2); M.expect='324'; sampleRun()
                return [trial7.value,M.checked]
        }""")==[325,False]
        assert fr.evaluate("""()=>{
                M.expect='325'; sampleRun()
                return [trial7.value,M.checked]
        }""")==[325,True]
        fr.evaluate("save5(true)")
        assert req('/api/models')['state']['metrics'][0][2]==1
        assert req('/api/models',before,'PUT',409)['error']['code']=='REV_CONFLICT'
        print('PASS 25 rows, SUM=325, rejected mismatched expectation and stale revision')
        fr=model('model','库存核查模型')
        result=fr.evaluate("""()=>{
                addNode(biz8[0]); addNode(biz8[1]); linkStart=0; connect(1)
                G.edges[0].keys=[['物料编码','物料编码']]
                M.route=[0]; M.path='库存路径'
                toggle6(metrics[0][15].id,true);runBind()
                return [check5(),issue(M.bindings[0]),M.bindings[0].state]
        }""")
        print(result)
        if ambiguous:
            assert '多个可匹配的角色' in result[1] and result[2]=='未通过'
        else:
            assert result==['','','通过']
        fr.evaluate("save5(true)")
        saved=req('/api/models')
        row=saved['state']['models'][0]
        assert row[2]==1 and row[15]['bindings'][0]['state']==result[2]
        assert row[15]['bindings'][0]['id']==saved['state']['metrics'][0][15]['id']
        page.goto('about:blank')
        stop()
        start()
        page.goto(url+'/#brain')
        assert req('/api/models')==saved and req('/catalog9.json')==cat
        fr=visit('graph')
        fr.get_by_text('浏览图谱',exact=True).wait_for()
        assert fr.evaluate("""()=>[current.data.problems.length,net.nodes.length,net.edges.length,
                    net.edges.every(e=>net.nodes[e.a].name===net.nodes[e.b].name)]""")==[0,50,24 if multi else 25,True]
        fr.get_by_text('刷新快照',exact=True).click()
        fr.get_by_text('刷新快照 · 已重新读取锁定快照',exact=False).first.wait_for()
        fr.get_by_text('浏览图谱',exact=True).click()
        fr.get_by_text('全部记录',exact=True).click()
        for _ in range(5):
            if 'QA025' in fr.locator('#stage').inner_text():break
            fr.get_by_text('下一页',exact=True).click()
        fr.locator('#stage').get_by_text('QA025',exact=True).first.wait_for()
        assert fr.evaluate("net.nodes.some(n=>n.name==='QA025'&&n.attrs['库存数量']==='25')")
        print('PASS restart, graph refresh, 50 nodes, matching edges, QA025. Published model binding:',result[2])
        endpoint='/api/v1/inventory/query'
        question={'question':'查询库存总量'}
        if ambiguous:
            assert req(endpoint,question,expected=409)['error']['code']=='NOT_VERIFIED'
        elif scoped:
            assert req(endpoint,question,expected=409)['error']['code']=='DATE_REQUIRED'
            assert req(endpoint,{'question':'查询2026-12-26库存'},expected=422)['error']['code']=='UNIT'
            question={'question':'查询2026-12-25工厂1100的库存'}
            result=req(endpoint,question)
            assert (result['value'],result['unit'],result['count'])==('78','件',12)
            assert req(endpoint,{'question':'查询2026年12月25日工厂1100物料QA012的库存'})['value']=='12'
            assert req(endpoint,{'question':'查询可用库存'},expected=409)['error']['code']=='NO_BINDING'
            print('PASS time, plant, material, unit and measure')
        else:
            assert req(endpoint,{'question':'查询工厂1100的库存'},expected=422)['error']['code']=='MAPPING'
            result=req(endpoint,question)
            assert result['value']==('300' if multi else '325') and result['count']==(24 if multi else 25)
            assert len(result['sources'])==2
            if multi:
                assert req(endpoint,{'question':'查询物料 QA025 的库存'},expected=404)['error']['code']=='NO_ROWS'
                assert req(endpoint,{'question':'查询物料 QA024 的库存'})['value']=='24'
                book.active['B2']=900
                raw=io.BytesIO()
                book.save(raw)
                req('/api/v1/tables/'+tid+'/sync',dict(file_name='inventory.xlsx',
                    content_base64=base64.b64encode(raw.getvalue()).decode()))
                assert req('/api/v1/tables/'+tid)['table']['current_version']=='v2'
                again=req(endpoint,question)
                assert again['request_id']!=result['request_id']
                assert dict(again,request_id=result['request_id'])==result, 'v2 must not change published v1'
                print('PASS two sources, 24 matches, sum=300, pinned snapshot after sync')
            else:
                assert req(endpoint,{'question':'查询物料 QA025 的库存'})['value']=='25'
            assert req(endpoint,{'question':'查询物料 QA999 的库存'},expected=404)['error']['code']=='NO_ROWS'
            assert req(endpoint,{'question':'查询下月预估库存'},expected=400)['error']['code']=='QUESTION'
        fr=visit('model')
        fr.locator('#orb').click()
        fr.locator('#say').fill(question['question'])
        fr.locator('#say').press('Enter')
        fr.locator('#messages').get_by_text('绑定未通过' if ambiguous else ('库存总量 300' if multi else '库存总量 78' if scoped else '库存总量 325'),exact=False).first.wait_for()
        print('PASS inventory query gate, assistant')
        if not ambiguous:
            fr.locator('#messages summary').last.click()
            fr.locator('#messages').get_by_text('业务模型图谱路径',exact=False).last.wait_for()
            assert len(result['intent']['routes'])==5
        if not any((scoped,multi,ambiguous)):
            fr=model('model','库存复核模型')
            fr.evaluate("""()=>{
                addNode(biz8[0]); addNode(biz8[1]); linkStart=0; connect(1)
                G.edges[0].keys=[['物料编码','物料编码']]
                M.route=[0]; M.path='库存复核路径'
                toggle6(metrics[0][15].id,true);runBind()
                save5(true)
            }""")
            choices=req(endpoint,question,expected=409)['error']['details']['choices']
            assert len(choices)==2
            choice=next(item for item in choices if item['model_id']==result['model_id'])
            assert req(endpoint,{**question,**choice,'metric_version':-1},expected=409)['error']['code']=='VERSION'
            fr=visit('model')
            fr.locator('#orb').click()
            fr.locator('#say').fill(question['question'])
            fr.locator('#say').press('Enter')
            fr.get_by_role('button',name=choice['label']).click()
            fr.locator('#messages').get_by_text('库存总量 325',exact=False).last.wait_for()
            print('PASS multiple models, explicit choice and version check')
        page.route('**/catalog9.json',lambda r:r.fulfill(status=503,json={'error':{'code':'UNAVAILABLE'}}))
        fr=visit('graph')
        fr.get_by_text('图谱读取失败',exact=False).wait_for()
        assert 'QA025' not in fr.locator('body').inner_text()
        assert not errors,errors
        print('PASS unavailable graph, no fallback')
    finally:
        stop()
        browser.close()

