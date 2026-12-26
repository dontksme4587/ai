import tempfile,subprocess,time,sys,urllib.request as u,json,base64,io,socket
from pathlib import Path
from playwright.sync_api import sync_playwright
import openpyxl,os
os.chdir(Path(__file__).resolve().parents[2]/'03_程序与页面')
with tempfile.TemporaryDirectory() as d, sync_playwright() as pw:
 browser=pw.chromium.launch(channel='chrome',headless=True)
 with socket.socket() as sock:
  sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
 url='http://127.0.0.1:'+str(port)
 def request(path,body=None):
  try:
   with u.urlopen(u.Request(url+path,headers={"Content-Type":"application/json"}),json.dumps(body).encode() if body else None,timeout=4) as f:return json.load(f)
  except u.HTTPError as ex:print(ex.read()[:350]);raise
 for i in range(2):
  proc=subprocess.Popen([sys.executable,'-B','-X','utf8','api/src/modules/brain/app.py','--port',str(port),'--site-dir',str(Path('web/src/pages').resolve()),'--data-dir',d],stdout=subprocess.DEVNULL)
  try:
   for _ in range(45):
    if proc.poll()!=None:raise RuntimeError('启动失败')
    try:request('/api/v1/health');break
    except OSError:time.sleep(.1)
   for path in ['/api/v1/sources','/api/v1/tables','/catalog9.json','/api/models']:print(path,str(request(path))[:110])
   assert len(request('/api/v1/sources')['sources'])==len(request('/api/v1/tables')['tables'])==i
   assert not any(request('/catalog9.json').values())
   assert not any(request('/api/models')['state'][k] for k in ['metrics','models'])
   page=browser.new_page()
   errors=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('response',lambda r:print(r.status,r.url) if r.status>=400 else None)
   page.goto(url+'/#brain')
   for n in range(1 if i else 7):
    page.click('a[href="#brain"]')
    page.frame_locator('iframe[title*="大脑"]').locator('[data-href]').nth(n).click(timeout=3000)
    page.wait_for_timeout(370)
    if n==0:
     page.reload()
     page.frame_locator('iframe').locator('[data-href]').first.click()
     page.wait_for_timeout(450)
     assert ('QA_ONLY' in page.frames[1].locator('body').inner_text())==bool(i)
    print(n,[f.locator('body').inner_text()[105:240].replace('\n',' ') for f in page.frames[1:] if f.locator('body').is_visible()][:2])
   if not i:
    for k in ['flow','auto','ucc','policy']:
     page.click('a[href="#'+k+'"]');page.wait_for_timeout(180)
    book=openpyxl.Workbook();book.active.append(['编码','数量']);book.active.append(['QA_UNIQUE',19]);buf=io.BytesIO();book.save(buf)
    body=dict(name='QA_ONLY',file_name='check.xlsx',content_base64=base64.b64encode(buf.getvalue()).decode(),kind='本机文件',tables=[dict(sheet_index=0,header_row=1,table_name='check')])
    print(str(request('/api/v1/sources/preview',body))[:120]);print(str(request('/api/v1/sources',body))[:120])
   assert not errors,errors
   page.close()
  finally:proc.terminate();proc.wait()
