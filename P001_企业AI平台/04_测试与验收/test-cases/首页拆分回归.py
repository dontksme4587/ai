"""Run with Python, Playwright and Chrome. No live database or legacy service."""
from pathlib import Path
import sys, socket, subprocess, tempfile, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

dev = Path(__file__).resolve().parents[2]/"03_程序与页面"
with socket.socket() as sock:
    sock.bind(("127.0.0.1",0))
    port = sock.getsockname()[1]
base = f"http://127.0.0.1:{port}"
with tempfile.TemporaryDirectory() as data, sync_playwright() as pw:
    proc = subprocess.Popen([sys.executable,"-B","api/src/modules/brain/app.py",
        "--port",str(port),"--data-dir",data,"--site-dir",str(dev/"web/src/pages")],cwd=dev)
    try:
        for i in range(60):
            try:
                urllib.request.urlopen(base+"/api/v1/health",timeout=2).close()
                break
            except OSError:
                time.sleep(.1)
        else:
            raise RuntimeError("server unavailable")
        browser = pw.chromium.launch(channel="chrome",headless=True)
        page = browser.new_page()
        page.set_default_timeout(4500)
        errors,requests=[],[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.on("request",lambda r: requests.append(r.url))
        page.goto(base+"/?mock=true#brain")
        brain = page.frame_locator('iframe[title*="大脑"]')
        brain.locator('#steps[data-state="ready"]').wait_for()
        assert brain.locator('[data-href]').count()==7
        for width in (390,1280,1920):
            page.set_viewport_size({"width":width,"height":880})
            assert brain.locator("body").evaluate("b=>b.scrollWidth<=innerWidth")
        brain.locator('[data-step="graph"]').click()
        brain.get_by_text("暂无对应的发布版本").wait_for()
        expected_titles={"policy":"策略共建","auto":"自动化任务","ucc":"统一能力中心","flow":"Agent 编排"}
        for k in ("policy","auto","ucc","flow"):
            page.locator('a[href="#'+k+'"]').click()
            frame=page.frame_locator("iframe:visible")
            frame.get_by_role("heading",name=expected_titles[k],exact=True).wait_for()
            body={"policy":"正式指标结果","auto":"新建任务","ucc":"能力管理","flow":"派生流程 · 固定来源与版本"}
            frame.get_by_text(body[k],exact=True).first.wait_for()
            if k=="ucc":
                frame.get_by_text("文档解析",exact=False).first.wait_for()
                for tab in ("提供方管理","调用记录","能力管理"):
                    frame.get_by_role("button",name=tab,exact=True).click()
                assert not frame.get_by_text("标记健康",exact=True).count()
            if k=="flow":
                frame.locator(".canvas button").first.wait_for()
                assert frame.locator(".canvas button").count()>=5
        page.locator('a[href="#brain"]').click()
        brain.locator('[data-step="strategy"]').click()
        page.wait_for_url("**#policy")
        for status,body,state in [(200,[],"empty"),(403,{},"forbidden"),(503,{},"error"),(200,[{}],"error")]:
            url="**/_ui/services/home.json"
            page.route(url,lambda r:r.fulfill(status=status,json=body))
            page.locator('a[href="#brain"]').click()
            brain.locator('#steps[data-state="'+state+'"]').wait_for()
            assert not brain.locator('[data-href]').count()
            page.unroute(url)
        brain.get_by_text("重试").click()
        brain.locator('#steps[data-state="ready"]').wait_for()
        assert page.evaluate("""async () => {
            const {workspace} = await import('/_ui/services/workspace.js')
            const {showResource} = await import('/_ui/stores/resource.js')
            const host = document.createElement('div')
            const pending = showResource(host,workspace.sources,()=>document.createElement('div'),'empty')
            const loading = host.dataset.state === 'loading'
            await pending
            return loading && host.dataset.state === 'empty' && !workspace.mock
        }""")
        assert not errors,errors
        assert not any(x in r for r in requests for x in ('/demo/','/fixtures/','/mocks/','/offline/','/02_','/90_'))
        for path in ('/_ui/mocks/data/workspace.js','/fixtures/states/workspace.json','/mocks/handlers/workspace.js','/_ui/services/../mocks/data/workspace.js'):
            assert page.request.get(base+path).status==404
        browser.close()
        print('PASS navigation, responsive widths, error states, retry, isolated mocks')
    finally:
        proc.terminate()
        proc.wait()
