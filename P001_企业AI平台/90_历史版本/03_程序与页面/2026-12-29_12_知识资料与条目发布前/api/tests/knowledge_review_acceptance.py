"""在当前资料库的隔离副本验证历史资料全选、驳回和通过。"""
from live_workspace import isolated
from playwright.sync_api import sync_playwright,expect

with isolated() as (handler,api),sync_playwright() as pw:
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
    el("#library").get_by_text("删除",exact=True).first.click()
    el("#fileCancel").click()
    expect(el("[data-review-file]")).to_have_count(len(eligible))
    el("#allDocs").click()
    el("#trashDocs").click()
    el("#fileProceed").click()
    expect(el("[data-review-file]")).to_have_count(0)
    el("#fileTrash summary").click()
    for remaining in reversed(range(len(eligible))):
        el("#trashList button").first.click()
        el("#fileProceed").click()
        expect(el("#trashList button")).to_have_count(remaining)
    expect(el("[data-review-file]")).to_have_count(len(eligible))
    print("PASS isolated cancel, batch trash, restore",len(eligible))
    el("[data-review-file]").first.check()
    el("#rejectDocs").click()
    rejected=el("#library summary").filter(has_text="已驳回").first
    expect(rejected).to_be_visible()
    el("#selectFiles").click()
    expect(el("#acceptDocs")).to_be_disabled()
    el("#trashDocs").click()
    el("#fileProceed").click()
    expect(el("#trashList button")).to_have_count(len(latest))
    for remaining in reversed(range(len(latest))):
        el("#trashList button").first.click()
        el("#fileProceed").click()
        expect(el("#trashList button")).to_have_count(remaining)
    print("PASS mixed rejected and unreviewed batch deletion and recovery")
    rejected.click()
    el("#library").get_by_text("提交审核",exact=True).first.click()
    expect(el("[data-review-file]")).to_have_count(len(eligible))
    pending=el("#library summary").filter(has_text="待审核").first
    pending.locator("../..").get_by_text("删除",exact=True).click()
    el("#fileProceed").click()
    expect(el("#trashList button")).to_have_count(1)
    el("#trashList button").click()
    el("#fileProceed").click()
    expect(pending).to_be_visible()
    print("PASS pending single deletion and recovery")
    el("#allDocs").click()
    el("#acceptDocs").click()
    expect(el("#reviewCount")).to_have_text("暂无待审核资料")
    for key in ["allDocs","acceptDocs","rejectDocs"]:
        expect(el("#"+key)).to_be_disabled()
    approved=api("knowledge/documents/list",{})["documents"]
    assert all(any(a["id"]==d["id"] and a["version"]==d["version"] and a["review"]=="已通过" for a in approved) for d in eligible)
    print("PASS isolated current documents",len(eligible),"select, clear, reject, resubmit, approve, empty")
    el("#selectFiles").click()
    expect(el("[data-select-file]:checked")).to_have_count(len(latest))
    expect(el("#acceptDocs")).to_be_disabled()
    expect(el("#trashDocs")).to_be_enabled()
    el("#trashDocs").click()
    el("#fileProceed").click()
    expect(el("#trashList button")).to_have_count(len(latest))
    expect(el("#library summary")).to_have_count(0)
    records=api("knowledge/documents/list",{})["trash"]
    assert len(records)==len(latest)
    api("knowledge/documents/restore",dict(items=records,confirmed=True))
    from contextlib import closing
    assert len(records)>=3
    with closing(handler.knowledge._conn()) as db,db:
        import knowledge_library as lib
        db.execute("INSERT INTO knowledge_content_link VALUES(?,?,?,?,?)",("isolated-check",records[1]["id"],records[2]["id"],next(iter(lib.LINKS)),""))
    error=api("knowledge/documents/trash",dict(items=records,confirmed=True),expect="KNOWLEDGE_INVALID")
    assert "知识体系内容关联" in error["message"]
    assert not api("knowledge/documents/list",{})["trash"]
    print("PASS all statuses, referenced batch rolled back")
    browser.close()
