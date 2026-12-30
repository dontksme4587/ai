"""Inspect the pages against an isolated real PO run. No user action is signed."""
from live_workspace import isolated, require
from live_po_acceptance import run
from playwright.sync_api import sync_playwright
import automation

with isolated() as (h,api):
    automation.init(h)
    run(h,api)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True)
        page=browser.new_page(viewport=dict(width=1440,height=900))
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('response',lambda r:errors.append(str(r.status)+' '+r.url.split('?')[0]) if r.status>=400 else None)
        for module in ('flow','auto','ucc','policy'):
            page.goto(api.origin+'/'+module+'.html')
            page.locator('main button:visible').first.wait_for()
            print('rendered',module)
        page.get_by_role('link',name='知识约束',exact=False).first.wait_for()
        button=page.get_by_role('button',name='查看计划版本与依据').first
        button.click()
        page.get_by_text('SQL 摘要 ',exact=False).first.wait_for()
        page.get_by_text('物理计划及校验记录',exact=True).first.click()
        require('映射版本' in page.locator('main').inner_text(),'页面未显示映射')
        with page.expect_popup() as popup:
            page.get_by_role('link',name='知识约束',exact=False).first.click()
        detail=popup.value
        detail.get_by_text('对照计数范围',exact=False).first.wait_for()
        require(not errors,'ui errors '+str(errors))
        print('PASS navigation, plan revision, SQL digest, historical knowledge v1 after v2 published')
        browser.close()
