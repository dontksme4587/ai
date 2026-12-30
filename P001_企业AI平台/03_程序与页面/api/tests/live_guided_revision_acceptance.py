"""Read-only comparison of actual version pins on a disposable, unscheduled workspace."""
from live_workspace import isolated,require,uid
from playwright.sync_api import sync_playwright
from urllib.parse import quote

def run(h,api):
    def guided(action,**kw):return api('brain/guided',dict(action=action,**kw))
    cat=guided('inventory')
    asset=next(x for x in cat['assets'] if x['kind']=='model' and x['name']=='PO')
    item=dict(id=uid(),name=asset['name'],kind='model',selected=True,confirmed=True,checks=[],
              pin=asset['pin'],deps=[],values={k:'' for k in cat['fields']['model']})
    task=dict(source=asset.get('source') or next(x['id'] for x in cat['sources'] if x['kind']=='SAP'),
              domain=asset['domain'],direction='forward',authorize=True,items={item['id']:item},skips={})
    for i in range(3):
        task['goal']='核对采购模型 '+asset['name']+' · '+['模型','身份','版本'][i]
        task=guided('freeze',plan=task)['plan']
    before=guided('history')
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True)
        page=browser.new_page()
        page.set_default_timeout(6500)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(api.origin+'/'+quote('自动建模.html'))
        page.locator('#history').click()
        page.locator('[data-n="2"]').click()
        page.locator('#audit').click()
        page.locator('#compareRev').select_option('3')
        page.locator('#versionDiff').get_by_text('需求',exact=False).wait_for()
        require('模型' in page.locator('#versionDiff').inner_text() and '版本' in page.locator('#versionDiff').inner_text(),'变更不完整')
        page.locator('#restoreDraft').click()
        page.locator('#panel').wait_for(state='hidden')
        require(page.locator('#goal').input_value().endswith('模型') and not page.locator('#run').is_visible(),'历史内容未正确恢复为待确认清单')
        require(page.locator('#freeze').is_disabled(),'历史授权被沿用')
        require(not errors,'浏览器错误 '+repr(errors))
        browser.close()
    require(before==guided('history'),'只读比较或恢复操作修改了已确认版本')
    print('PASS v1 / v3 compare, unsigned draft only, frozen revisions untouched')

if __name__=='__main__':
    with isolated() as pair:run(*pair)
