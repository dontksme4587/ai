"""在当前资料库的隔离副本验证历史资料全选、驳回和通过。"""
from live_workspace import isolated
from playwright.sync_api import sync_playwright,expect

with isolated() as (_,api),sync_playwright() as pw:
    docs=api("knowledge/documents/list",{})["documents"]
    latest=[d for d in docs if not any(x["id"]==d["id"] and x["version"]>d["version"] for x in docs)]
    eligible=[x for x in latest if x["review"] in ("历史留存","待审核")]
    assert any(x["review"]=="历史留存" for x in eligible),"当前副本不含历史资料，不能验证"
    browser=pw.chromium.launch(headless=True)
    page=browser.new_page()
    page.goto(api.origin+"/知识库.html")
    el=page.locator
    el("[data-tab=import]").click()
    expect(el("[data-review-file]")).to_have_count(len(eligible))
    expect(el("[data-review-file]").first).to_be_visible()
    el("#allDocs").click()
    expect(el("[data-review-file]:checked")).to_have_count(len(eligible))
    el("#allDocs").click()
    expect(el("[data-review-file]:checked")).to_have_count(0)
    expect(el("#acceptDocs")).to_be_disabled()
    el("[data-review-file]").first.check()
    el("#rejectDocs").click()
    el("#library summary").filter(has_text="已驳回").first.click()
    el("#library").get_by_text("提交审核",exact=True).first.click()
    expect(el("[data-review-file]")).to_have_count(len(eligible))
    el("#allDocs").click()
    el("#acceptDocs").click()
    expect(el("#reviewCount")).to_have_text("暂无待审核资料")
    for key in ["allDocs","acceptDocs","rejectDocs"]:
        expect(el("#"+key)).to_be_disabled()
    approved=api("knowledge/documents/list",{})["documents"]
    assert all(any(a["id"]==d["id"] and a["version"]==d["version"] and a["review"]=="已通过" for a in approved) for d in eligible)
    print("PASS isolated current documents",len(eligible),"select, clear, reject, resubmit, approve, empty")
    browser.close()
