"""在当前资料库的隔离副本验证已发布资料补生成、全选、回收站及引用保护。"""
from live_workspace import isolated
from playwright.sync_api import sync_playwright,expect

with isolated() as (handler,api),sync_playwright() as pw:
    docs=api("knowledge/documents/list",{})["documents"]
    latest=[d for d in docs if not any(x["id"]==d["id"] and x["version"]>d["version"] for x in docs)]
    assert latest and all(x["review"]=="已通过" for x in latest),"当前副本需使用已发布的历史资料"
    browser=pw.chromium.launch(headless=True)
    page=browser.new_page()
    page.goto(api.origin+"/知识库.html")
    el=page.locator
    el("[data-tab=import]").click()
    expect(el("[data-select-file]")).to_have_count(len(latest))
    expect(el("#allDocs,#rejectDocs,#rejectEntries")).to_have_count(0)
    el("#library").get_by_text("删除",exact=True).first.click()
    el("#fileCancel").click()
    el("#selectFiles").click()
    expect(el("[data-select-file]:checked")).to_have_count(len(latest))
    el("#selectFiles").click()
    expect(el("[data-select-file]:checked")).to_have_count(0)
    el("#selectFiles").click()
    el("#trashDocs").click()
    el("#fileProceed").click()
    expect(el("#trashList button")).to_have_count(len(latest))
    expect(el("#library summary")).to_have_count(0)
    records=api("knowledge/documents/list",{})["trash"]
    el("#fileTrash summary").click()
    for remaining in reversed(range(len(latest))):
        el("#trashList button").first.click()
        el("#fileProceed").click()
        expect(el("#trashList button")).to_have_count(remaining)
    print("PASS all files cancel, delete and restore")
    el("#selectFiles").click()
    el("#generateDocs").click()
    expect(el("#pendingPager")).to_contain_text("127 项",timeout=60000)
    el("#selectFiles").click()
    el("#generateDocs").click()
    expect(el("#reviewStatus")).to_contain_text("跳过 127",timeout=30000)
    assert api("knowledge/pages/entries",dict(publication="pending"))["total"]==127
    assert not api("knowledge/pages/entries",dict(publication="published"))["total"]
    print("PASS backfill 127 and idempotence")
    records=[x for x in records if not x["name"].endswith(".xlsx")]
    from contextlib import closing
    assert len(records)>=3
    with closing(handler.knowledge._conn()) as db,db:
        import knowledge_library as lib
        db.execute("INSERT INTO knowledge_content_link VALUES(?,?,?,?,?)",("isolated-check",records[1]["id"],records[2]["id"],next(iter(lib.LINKS)),""))
    error=api("knowledge/documents/trash",dict(items=records,confirmed=True),expect="KNOWLEDGE_INVALID")
    assert "知识体系内容关联" in error["message"]
    assert not api("knowledge/documents/list",{})["trash"]
    print("PASS referenced batch rolled back")
    browser.close()
