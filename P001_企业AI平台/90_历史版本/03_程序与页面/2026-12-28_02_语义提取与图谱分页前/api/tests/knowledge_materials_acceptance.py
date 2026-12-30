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
            page.goto(url+'/#knowledge')
            f=page.frame_locator('iframe[title="知识库"]')
            el=f.locator
            try:
                el('[data-tab="import"]').click()
                el('#file').set_input_files(str(src))
                el('#check').click()
                el('#batch input').first.wait_for()
                assert el('#batch input:not(:disabled)').count()==127
                print('existing multi-sheet import preview OK')
                el('#rawFile').set_input_files(str(src))
                el('#previewDoc').click()
                el('#rawCheck').wait_for()
                assert not req('documents/list',{})['documents']
                el('#rawConfirm').check()
                el('#archiveDoc').click()
                el('#library summary').first.click()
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
                el('.cName').fill(entry['preferred_name'])
                el('#addProp').click()
                el('#props .owner').select_option(label=entry['preferred_name'])
                el('#props input').first.fill('技术名称')
                el('.selectDoc').click()
                el('[aria-label="依据归属"]').select_option(index=1)
                el('.docwork').get_by_text('采纳依据').first.click()
                el('.docpins summary').first.wait_for()
                el('.docwork').get_by_text('设为发布必需').click()
                el('#save').click()
                el('#dialog').wait_for(state='hidden')
                md=req('catalog')['models'][0]
                assert md['definition']['sources'][0]['value']==entry['technical_name']
                assert md['definition']['source_required']
                page.reload()
                el('[data-tab=model]').click()
                el('[data-model]').first.click()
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
                groups=req('documents/proposals',{**doc,'targets':md['definition']['source_required']})
                assert groups['groups'][0]['items'][0]['proposal']==entry['technical_name']
                print('published alias index and multi-target proposals OK')
                assert not errs,errs
                print('model property, reload, locate, impact, tamper, missing evidence, publish OK')
                previous=None
                for source in sys.argv[2:]:
                    fpath=Path(source)
                    params=dict(file=base64.b64encode(fpath.read_bytes()).decode(),name=fpath.name,previous=previous)
                    result=req('documents/preview',params)
                    stored=req('documents/archive',{**params,'digest':result['digest'],'parser':result['parser'],'confirmed':True})
                    if previous:
                        assert previous['id']==stored['id'] and previous['version']+1==stored['version']
                        assert req('documents/locate',{**previous,'n':1})['part']==first
                        diff=req('documents/changes',stored)
                        assert diff['total'] and diff['items']
                        assert diff['counts']['新增']+diff['counts']['未变']+diff['counts']['变更']==stored['count']
                        assert req('documents/impact',stored)['items'][0]['review']
                        req('entries/'+pinned['id']+'/publish',{},422)
                        req('documents/archive',{**params,'digest':result['digest'],'parser':result['parser'],'confirmed':True},422)
                        print('incremental version, stale reference, immutable original and optimistic update OK')
                    first=req('documents/locate',{**stored,'n':1})['part']
                    pinned=req('entries',dict(kind='document',preferred_name=fpath.stem,definition=first['text'],
                                evidence=[dict(text=fpath.name,source=dict(id=stored['id'],version=stored['version'],n=1,value=first['text']))]))
                    previous=stored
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
