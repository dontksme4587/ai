"""以用户指定的知识清单进行隔离验收，不连接运行库或源系统。"""
import base64
import json
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
import urllib.error
from playwright.sync_api import sync_playwright

p=Path(__file__).resolve().parents[2]
src=Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory(dir=p.parent/'99_临时文件') as tmp:
    with socket.socket() as sk:
        sk.bind(('127.0.0.1',0))
        port=sk.getsockname()[1]
    url='http://127.0.0.1:'+str(port)
    srv=subprocess.Popen([sys.executable,'-X','utf8','-B',str(p/'api/src/modules/brain/app.py'),'--port',str(port),'--data-dir',tmp,'--site-dir',str(p/'web/src/pages')],stdout=subprocess.DEVNULL)
    def req(path,data=None,status=200):
        try:
            res=urllib.request.urlopen(urllib.request.Request(url+'/api/knowledge/'+path,data=json.dumps(data).encode() if data is not None else None,headers={'Content-Type':'application/json'}),timeout=15)
        except urllib.error.HTTPError as err:
            res=err
        with res:
            body=json.load(res)
            assert res.status==status,(path,res.status,body.get('error'))
            return body
    try:
        for _ in range(50):
            try:
                req('catalog')
                break
            except urllib.error.URLError:
                time.sleep(.2)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True)
            page=browser.new_page(viewport={'width':1440,'height':900})
            page.set_default_timeout(6000)
            errs=[]
            page.on('pageerror',lambda e:errs.append(str(e)))
            page.on('response',lambda r:errs.append((r.url,r.status)) if r.status>=400 else None)
            page.goto(url+'/模型目录.html#config-12')
            page.locator('#knowledgeSystems input').first.fill('S4H')
            page.get_by_role('button',name='新增系统').click()
            page.locator('#knowledgeSystems input').nth(1).wait_for()
            owner=req('library/systems',{})['items'][0]
            second=req('library/system',dict(name='R3Q'))
            page.goto(url+'/#knowledge')
            f=page.frame_locator('iframe[title="知识库"]')
            el=f.locator
            try:
                el('[data-tab="import"]').click()
                el('#importOwners input').first.wait_for()
                el('#previewDoc').click()
                el('#rawStatus').filter(has_text='请先选择归属系统').wait_for()
                el('#importOwners').get_by_text('S4H').click()
                # Reformat the operator's actual catalog rows, without creating business data.
                import io,openpyxl,zipfile
                from xml.sax.saxutils import escape
                workbook=openpyxl.load_workbook(src,read_only=True)
                rows=iter(workbook.worksheets[0].values)
                header,one,two,three=next(rows),next(rows),next(rows),next(rows)
                workbook.close()
                def md(r):return '| '+' | '.join(str(c or '') for c in r)+' |'
                text='\n'.join([src.stem,md(header),md(['---']*len(header)),md(one)])
                def file(name,data):
                    return dict(name=name,mimeType='application/octet-stream',buffer=data)
                book=openpyxl.Workbook()
                book.active.append([src.stem])
                for item in [two,three]:
                    sheet=book.create_sheet()
                    sheet.append([src.stem])
                    sheet.append(header)
                    sheet.append(item)
                stream=io.BytesIO()
                book.save(stream)
                docx=io.BytesIO()
                with zipfile.ZipFile(docx,'w') as z:
                    table=''.join('<w:tr>'+''.join('<w:tc><w:p><w:r><w:t>'+escape(str(c or ''))+'</w:t></w:r></w:p></w:tc>' for c in r)+'</w:tr>' for r in (header,one))
                    z.writestr('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>'+table+'</w:tbl></w:body></w:document>')

                from html import escape as html_escape
                pdfpage=browser.new_page()
                pdfpage.set_content('<style>table{border-collapse:collapse}td{border:1px solid black;padding:6px}</style><table>'+
                    ''.join('<tr>'+''.join('<td>'+html_escape(str(v or ''))+'</td>' for v in line)+'</tr>' for line in [('术语','定义'),(one[1],one[6])])+'</table>')
                pdf=req('documents/preview',dict(name=src.stem+'.pdf',file=base64.b64encode(pdfpage.pdf()).decode()))
                pdfpage.close()
                assert len(pdf['rows'])==1 and pdf['rows'][0]['ready']
                print('PASS PDF terminology table')
                word=req('documents/preview',dict(name=src.stem+'.docx',file=base64.b64encode(docx.getvalue()).decode()))
                assert len(word['rows'])==1 and word['rows'][0]['ready']
                el('#rawFile').set_input_files([file(src.stem+'.md',text.encode()),file(src.name,stream.getvalue()),file(src.stem+'.txt',src.stem.encode())])
                el('#previewDoc').click()
                el('#queue select').nth(2).wait_for()
                assert el('#queue input:checked').count()==3
                assert el('#queue select').last.input_value()=='raw'
                print('PASS Markdown, Word table XML, mixed workbook sheets, unstructured text fallback')
                if '--mixed' in sys.argv:
                    el('#rawConfirm').check()
                    el('#archiveDoc').click()
                    el('#library summary').nth(2).wait_for()
                    assert not req('catalog')['entries']
                    assert req('library/list',dict(systemId=owner['id']))['total']==3
                    el('#selectFiles').click()
                    el('#assignDocs').click()
                    el('#editOwners').get_by_text('R3Q').click()
                    el('#ownerSave').click()
                    el('#reviewStatus').filter(has_text='已更新 3').wait_for()
                    assert req('library/list',dict(systemId=second['id']))['total']==3
                    el('[data-tab=system]').click()
                    el('[data-point="system:'+owner['id']+'"]').first.wait_for()
                    el('[data-point="system:'+second['id']+'"]').first.click()
                    el('[data-tab=import]').click()
                    el('#library summary').nth(2).wait_for()
                    print('PASS system config, required selection, assignment, filtering, root nodes')
                    el('#selectFiles').click()
                    el('#acceptDocs').click()
                    el('#pending .card').nth(2).wait_for()
                    assert len(req('catalog')['entries'])==3
                    assert all(len(e['systems'])==2 for e in req('pages/entries',dict(publication='pending'))['items'])
                    el('#selectFiles').click()
                    el('#unpublishDocs').click()
                    el('#library summary').filter(has_text='待发布').nth(2).wait_for()
                    draft=req('catalog')['entries'][0]
                    req('entries/'+draft['id']+'/publish',{},422)
                    assert not req('library/passages',dict(q=draft['technical_name']))['items']
                    el('#selectFiles').click()
                    el('#acceptDocs').click()
                    el('#library summary').filter(has_text='已发布').nth(2).wait_for()
                    el('#allEntries').click()
                    el('#acceptEntries').click()
                    el('#pending').filter(has_text='暂无待发布内容条目').wait_for()
                    assert len(req('catalog')['entries'])==3 and all(x['state']=='已发布并启用' for x in req('catalog')['entries'])
                    doc=draft['evidence'][0]['source']
                    req('documents/unpublish',dict(doc,before='已通过'),422)
                    el('#publicationView').select_option('published')
                    el('#pending input').nth(2).wait_for()
                    el('#allEntries').click()
                    el('#unpublishEntries').click()
                    el('#pending').filter(has_text='暂无已发布内容条目').wait_for()
                    el('#publicationView').select_option('pending')
                    el('#pending input').nth(2).wait_for()
                    assert not req('pages/entries',dict(publication='published'))['total']
                    print('PASS mixed publish, auto-generation, dependency protection, unpublish and dedup')
                    sys.exit(0)
                el('#rawFile').set_input_files(str(src))
                el('#previewDoc').click()
                el('#queue select').first.wait_for()
                assert el('#queue input:checked').count()==127
                el('#queue select').select_option('raw')
                assert not req('documents/list',{})['documents']
                el('#rawConfirm').check()
                el('#archiveDoc').click()
                el('#library summary').first.wait_for()
                assert req('documents/list',{})['documents'][0]['review']=='待审核'
                el('#selectFiles').click()
                el('#acceptDocs').click()
                el('#library summary').filter(has_text='已发布').first.click()
                el('#library .docresults').get_by_text('整理为条目').first.click()
                el('#save').click()
                el('#dialog').wait_for(state='hidden')
                doc=req('documents/list',{})['documents'][0]
                assert doc['count']==127 and doc['warnings']
                assert base64.b64decode(req('documents/download',doc)['file'])==src.read_bytes()
                data=dict(file=base64.b64encode(src.read_bytes()).decode(),name=src.name)
                assert req('documents/preview',data)['reused']
                entry=req('catalog')['entries'][0]
                el('#library').get_by_text('批量整理为条目').first.click()
                el('#batch input:disabled').first.wait_for()
                assert el('#batch input:not(:disabled)').count()==126
                el('#selectReady').click()
                assert el('#batch input:checked').count()==126
                el('#selectReady').click()
                el('#batch input:not(:disabled)').first.check()
                el('#commit').click()
                el('#pending .card').nth(1).wait_for()
                assert {x['evidence'][0]['source']['n'] for x in req('catalog')['entries']}=={1,2}
                assert entry['evidence'][0]['source']['n']==1
                print('preview, archive, warnings, duplicate, original bytes, draft citation OK')
                el('[data-tab=model]').click()
                el('#newModel').click()
                el('#mName').fill(src.stem)
                el('#modelOwners').get_by_text('S4H').click()
                el('.cName').fill(entry['preferred_name'])
                el('#addProp').click()
                el('#props .owner').select_option(label=entry['preferred_name'])
                el('#props input').first.fill('技术名称')
                el('.selectDoc').click()
                el('[aria-label="依据归属"]').select_option(index=1)
                el('.docwork').get_by_text('采纳依据').first.click()
                el('.docpins summary').first.wait_for()
                el('.docwork').get_by_text('设为发布必需').click()
                el('.docwork').get_by_text('AI 语义提取',exact=True).click()
                el('.docwork input[type=checkbox]').first.check()
                el('.docwork').get_by_text('加入发送范围',exact=True).first.click()
                el('.docwork').get_by_text('预览发送内容').click()
                el('.docwork').get_by_text('请先启用模型',exact=False).first.wait_for()
                errs[:]=[x for x in errs if not (isinstance(x,tuple) and x==(url+'/api/brain/assist',422))]
                el('#save').click()
                el('#dialog').wait_for(state='hidden')
                md=req('catalog')['models'][0]
                assert md['definition']['systems'][0]['id']==owner['id']
                assert md['definition']['sources'][0]['value']==entry['technical_name']
                assert md['definition']['source_required']
                page.wait_for_load_state('networkidle')
                page.reload()
                el('[data-tab=model]').click()
                el('[data-model]').first.click()
                el('#meaningPanel summary').first.click()
                el('#meaningPanel [data-point="system:'+owner['id']+'"]').first.wait_for()
                el('#meaningPanel summary').first.click()
                print('PASS model system root after reload')
                el('.docpins summary').first.click()
                el('[data-locate]').first.click()
                el('.doccite div button').first.wait_for()
                assert entry['technical_name'] in el('.doccite div').first.inner_text()
                assert len(req('documents/impact',doc)['items'])==3
                el('#closeDialog').click()
                bad=json.loads(json.dumps(md))
                bad['definition']['sources'][0]['value']=doc['digest']
                req('models',bad,422)
                missing=json.loads(json.dumps(md))
                missing['definition']['sources']=[]
                incomplete=req('models',missing)
                req('models/'+incomplete['id']+'/publish',{},422)
                assert not req('model-evidence',dict(q=entry['technical_name']))['items']
                req('models/'+md['id']+'/publish',{})
                assert req('model-evidence',dict(q=entry['technical_name']))['items'][0]['value']==entry['technical_name']
                el('[data-tab=search]').click()
                el('#question').fill(entry['technical_name'])
                el('#modelLookup').click()
                el('#matches [data-hist]').first.wait_for()
                assert entry['technical_name'] in el('#matches').inner_text()
                req('entries/'+entry['id']+'/publish',{})
                hit=req('search',dict(q=entry['aliases'][0],system_name=entry['system_name']))
                assert hit['count']==1 and not hit['entries'][0]['pending']
                matches=req('library/passages',dict(q=entry['aliases'][0],system_name=entry['system_name']))
                assert matches['authority_trace'] and any(row['id']==doc['id'] and row['n']==1 and
                        '已发布引用' in row['reasons'] for row in matches['items'])
                text=req('library/passages',dict(q=entry['technical_name']+' '+entry['preferred_name']))
                assert any('全文' in r['reasons'] and r['n']==1 for r in text['items'])
                print('PASS authority + indexed text + versioned evidence')
                groups=req('documents/proposals',{**doc,'targets':md['definition']['source_required']})
                assert groups['groups'][0]['items'][0]['proposal']==entry['technical_name']
                print('published alias index and multi-target proposals OK')
                assert not errs,errs
                print('model property, reload, locate, impact, tamper, missing evidence, publish OK')
                # 真实清单驱动的隔离验收，当前运行库不会建档。
                history=req('import',dict(document=doc))
                selection=[r['line'] for r in history['rows'] if r.get('ready')]
                req('import',dict(document=doc,batch=history['batch'],selected=selection))
                first_page=req('pages/entries',{})
                assert first_page['total']==doc['count']>len(first_page['items'])
                second=req('pages/entries',dict(page=1))
                assert second['items'] and not {e['id'] for e in first_page['items']} & {e['id'] for e in second['items']}
                el('[data-tab=catalog]').click()
                el('#entriesPager').get_by_text('下一页').click()
                el('#entriesPager').get_by_text('上一页').wait_for()
                el('#search').fill(entry['technical_name'])
                el('#entries [data-entry="'+entry['id']+'"]').wait_for()
                print('catalog page, filter across pages OK')
                all_entries=req('catalog')['entries']
                for rec in all_entries:
                    if rec['state']=='草稿':req('entries/'+rec['id']+'/publish',{})
                tree=req('pages/tree',{})
                assert sum(x['count'] for x in tree['items'])==doc['count']
                modules=list(set(e['module'] for e in all_entries))
                codes=[e['technical_name'] for e in all_entries]
                names=modules+codes
                assert len(names)==len(set(names))
                # 用清单中已有的模块归属关系建图，来源对应上传的表清单。
                largest=max(modules,key=lambda name:sum(e['module']==name for e in all_entries))
                m=req('models',dict(name=src.stem+' · 模块归属',definition=dict(
                    evidence=src.name,concepts=[dict(name=name) for name in names],
                    relations=[dict(subject=e['module'],predicate='包含',object=e['technical_name'],cardinality='1:N') for e in sorted(all_entries,key=lambda a:a['module']!=largest)])))
                pin=dict(id=m['id'],version=m['version_no'])
                req('pages/graph',pin,422)
                req('models/'+m['id']+'/publish',{})
                chunk=req('pages/graph',pin)
                assert chunk['center']==largest and not chunk['whole']
                assert len(chunk['definition']['concepts'])<=chunk['size']+1
                assert chunk['total']>chunk['size']
                assert req('pages/graph',dict(**pin,page=1))['definition']['relations']
                leaf=chunk['definition']['relations'][0]['object']
                assert req('pages/graph',dict(**pin,node=leaf,direction='in'))['total']==1
                assert not req('pages/graph',dict(**pin,node=leaf,direction='out'))['total']
                kg=browser.new_page()
                kg.set_default_timeout(5500)
                kg.on('pageerror',lambda e:errs.append(str(e)))
                kg.goto(url+'/知识图谱.html?knowledge='+pin['id']+'&v='+str(pin['version'])+'#browse')
                kg.locator('#world .edge').first.wait_for()
                kg.locator('#knowledgeTools').get_by_text('下一页').click()
                kg.locator('#knowledgeTools').get_by_text('上一页').wait_for()
                kg.locator('#knowledgeTools').get_by_text('搜索概念').click()
                kg.locator('#nodeQ').fill(leaf)
                kg.locator('#nodeSearch').click()
                kg.locator('#nodeList').get_by_text(leaf,exact=True).click()
                kg.locator('#knowledgeTools').get_by_text('上一级').wait_for()
                kg.locator('#world .edge').first.wait_for()
                kg.get_by_text('知识模型图谱',exact=True).click()
                kg.locator('#knTree').get_by_text('系统',exact=True).click()
                kg.locator('#knItems button').first.click()
                kg.locator('#knItems').get_by_text('模块 · ',exact=False).first.wait_for()
                kg.wait_for_load_state('networkidle')
                kg.close()
                assert not errs,errs
                print('tree, locked graph version, neighborhood paging, inbound, concept search OK')
                previous=None
                for source in sys.argv[2:]:
                    fpath=Path(source)
                    params=dict(file=base64.b64encode(fpath.read_bytes()).decode(),name=fpath.name,previous=previous)
                    result=req('documents/preview',params)
                    stored=req('documents/archive',{**params,'systemIds':[owner['id']],'digest':result['digest'],'parser':result['parser'],'confirmed':True})
                    req('documents/publish',dict(stored,before='待审核'))
                    if previous:
                        assert previous['id']==stored['id'] and previous['version']+1==stored['version']
                        assert req('documents/locate',{**previous,'n':1})['part']==first
                        diff=req('documents/changes',stored)
                        assert diff['total'] and diff['items']
                        assert diff['counts']['新增']+diff['counts']['未变']+diff['counts']['变更']==stored['count']
                        assert req('documents/impact',stored)['items'][0]['review']
                        req('entries/'+pinned['id']+'/publish',{},422)
                        req('documents/archive',{**params,'systemIds':[owner['id']],'digest':result['digest'],'parser':result['parser'],'confirmed':True},422)
                        print('incremental version, stale reference, immutable original and optimistic update OK')
                    first=req('documents/locate',{**stored,'n':1})['part']
                    pinned=req('entries',dict(kind='document',preferred_name=fpath.stem,definition=first['text'],
                                evidence=[dict(text=fpath.name,source=dict(id=stored['id'],version=stored['version'],n=1,value=first['text']))]))
                    previous=stored
                if previous:
                    from knowledge_system_acceptance import inspect_system
                    inspect_system(req,doc,previous,m,page,el,src,url,entry,md)
                    assert not errs,errs
            except Exception:
                print('errors',errs)
                for sel in ('#notice','#alert','#rawStatus'):
                    if el(sel).count():print(el(sel).first.text_content()[:180])
                raise
            finally:
                browser.close()
    finally:
        srv.terminate()
        srv.wait()
