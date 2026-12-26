#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""02-编排 · 产销演示 v1.0 · 页面实测（Playwright，无头 Chromium）

验证对象：02-编排/site/flow/app.html（基线流程设计与共建 + demo.js 演示适配层），
后端仅为本目录的夹具服务（verify/fixture_server.py，只模拟同源 GET /demo/v1/state、
POST /demo/v1/action；不含任何 /api/* 实现）。

用法：py -3 verify/selftest.py [--port 18790] [--shots]
  - 自动起停夹具服务；截图写入 evidence/shots/；报告写入 evidence/selftest_report.json
"""
import argparse
import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
MOD = HERE.parent
SHOTS = MOD / "evidence" / "shots"
REPORT = MOD / "evidence" / "selftest_report.json"

ALLOWED_BUTTONS_IN_MATCH_MODAL = {"关闭", "前往产销工作台"}
APPROVAL_WORDS = ["通过", "驳回", "同意", "拒绝", "审批通过", "批准"]


class Checks:
    def __init__(self):
        self.items = []

    def add(self, name, ok, detail=""):
        self.items.append({"name": name, "ok": bool(ok), "detail": str(detail)[:600]})
        print(("PASS " if ok else "FAIL ") + name + ((" | " + str(detail)[:300]) if detail else ""), flush=True)
        return bool(ok)

    def failed(self):
        return [i for i in self.items if not i["ok"]]


def http_json(url, data=None):
    req = urllib.request.Request(url, data=None if data is None else json.dumps(data).encode("utf-8"),
                                 headers={"Content-Type": "application/json"}, method="GET" if data is None else "POST")
    with urllib.request.urlopen(req, timeout=5) as r:
        return json.loads(r.read().decode("utf-8"))


def wait_eval(page, expr, timeout=8.0, arg=None):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if page.evaluate(expr, arg):
                return True
        except Exception:
            pass
        time.sleep(0.12)
    return False


def snap(page):
    return page.evaluate("window.DEMO_FLOW && window.DEMO_FLOW.snapshot()")


def shot(page, name):
    SHOTS.mkdir(parents=True, exist_ok=True)
    p = SHOTS / name
    page.screenshot(path=str(p))
    return str(p.relative_to(MOD)).replace("\\", "/")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=18790)
    args = ap.parse_args()
    port = args.port
    base = f"http://127.0.0.1:{port}"
    fserv = base + "/__fixture/status"

    srv = subprocess.Popen([sys.executable, str(HERE / "fixture_server.py"), "--port", str(port)],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    # 等夹具服务就绪
    for _ in range(50):
        try:
            http_json(fserv)
            break
        except Exception:
            time.sleep(0.1)
    else:
        srv.terminate()
        raise SystemExit("fixture server did not start")

    ck = Checks()
    reqs, console_errs, page_errs = [], [], []
    shots = []
    expected_actions = 0  # 仅测试脚本经夹具 /demo/v1/action 切换场景时的期望次数；页面自身必须为 0

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1520, "height": 940})
            page = ctx.new_page()
            page.on("request", lambda r: reqs.append(r.method + " " + r.url))
            page.on("pageerror", lambda e: page_errs.append(str(e)))
            page.on("console", lambda m: console_errs.append(m.text) if m.type == "error" else None)

            # ---------- 1. 初载（A 路 promo） ----------
            page.goto(base + "/flow/app.html", wait_until="load")
            page.wait_for_selector('.card[data-flow="flow.demo.cobuild"]', timeout=8000)
            ok = wait_eval(page, "() => window.DEMO_FLOW && window.DEMO_FLOW.snapshot().state && window.DEMO_FLOW.snapshot().instances.length === 3")
            s0 = snap(page)
            ck.add("初载：同源 state 读取成功，A 场景投影出 3 个实例", ok and s0["state"]["scenario"] == "promo", json.dumps(s0["state"], ensure_ascii=False))
            bar = page.inner_text("#demoBar")
            ck.add("演示条：常显「演示数据（模拟）」+ 场景 A + 会话/修订/时钟/实例数",
                   all(x in bar for x in ["演示数据（模拟）", "A 路 · 双十一促销", "sess-demo-promo-001", "revision 7", "2026-11-09 10:20:00", "本场景实例 3 条"]), bar.replace("\n", " "))
            ck.add("连接状态本地化：connChip=演示会话在线 / 模型=模拟模型 / 审计=模拟审计 · 在线",
                   page.inner_text("#connChip") == "演示会话在线" and "模拟模型" in page.inner_text("#modelChip") and "模拟审计" in page.inner_text("#judgeChip"),
                   f'{page.inner_text("#connChip")} | {page.inner_text("#modelChip")} | {page.inner_text("#judgeChip")}')
            ck.add("开发备注与隐藏项：small[data-dev-note] 改为演示口径；服务端地址/检测按钮隐藏",
                   page.inner_text("small[data-dev-note]") == "产销演示 v1.0 · 模拟数据（只读）"
                   and not page.is_visible("#baseInput") and not page.is_visible("#probeBtn"),
                   page.inner_text("small[data-dev-note]"))

            # ---------- 2. 模板目录（3 只读模板 + 原有人工/AI 入口仍在） ----------
            cards = page.eval_on_selector_all("#catGrid .card", "els => els.map(e => ({f:e.dataset.flow, name:e.querySelector('.card-name').innerText, ro:(e.querySelector('.chip.demo-ro')||{}).innerText||'', acts:(e.querySelector('.card-actions')||{}).innerText||''}))")
            ck.add("模板目录：3 张只读模板卡（策略共建 / 策略匹配与消费 / 策略运行监控）",
                   [c["f"] for c in cards] == ["flow.demo.cobuild", "flow.demo.match", "flow.demo.monitor"]
                   and [c["name"] for c in cards] == ["策略共建", "策略匹配与消费", "策略运行监控"]
                   and all("演示只读模板 · 实例 1" in c["ro"] and "查看运行实例（1）" in c["acts"] for c in cards),
                   json.dumps(cards, ensure_ascii=False))
            ck.add("原有入口保留：人工创建 / AI 共建 按钮可见且可用；原「另起草稿」已替换为只读实例入口",
                   page.is_visible("#newManualBtn") and page.is_enabled("#newManualBtn") and page.is_visible("#newAiBtn") and page.is_enabled("#newAiBtn")
                   and page.locator('[data-act="newdraft"]').count() == 0)
            shots.append(shot(page, "01_templates_promo.png"))

            # ---------- 3. 运行实例列表（A 路） ----------
            page.click("#dtabInstances")
            page.wait_for_selector("#demoInstances .demo-inst")
            inst_cards = page.eval_on_selector_all("#demoInstances .demo-inst", "els => els.map(e => ({run:e.dataset.run, text:e.innerText}))")
            runs = [c["run"] for c in inst_cards]
            ck.add("A 路实例列表：3 条且 flow_run_id 唯一（fr-1111-0001/0002/0003）",
                   sorted(runs) == ["fr-1111-0001", "fr-1111-0002", "fr-1111-0003"] and len(set(runs)) == 3, runs)
            by_run = {c["run"]: c["text"] for c in inst_cards}
            cb = by_run.get("fr-1111-0001", "")
            ck.add("A 共建实例卡：并行取证 3 路 / 审计退回 1 次 / 修复 1 次 / 复审 1 次 / 作业 7 条 / 能力 4 个",
                   all(x in cb for x in ["并行取证 3 路", "审计退回 1 次", "修复 1 次", "复审 1 次", "作业 7 条", "能力 4 个", "已完成"]), cb.replace("\n", " | "))
            mt = by_run.get("fr-1111-0002", "")
            ck.add("A 匹配实例卡：等待中（等待业务确认）", "等待用户/业务" in mt and "等待中" in mt, mt.replace("\n", " | "))
            mo = by_run.get("fr-1111-0003", "")
            ck.add("A 监控实例卡：已停止（不补造评价）", "已停止" in mo and "演示停止" in mo and "不补造" in mo, mo.replace("\n", " | "))
            shots.append(shot(page, "04_instances_promo.png"))

            # ---------- 4. A 共建实例详情 ----------
            page.click('#demoInstances .demo-inst[data-run="fr-1111-0001"]')
            page.wait_for_selector("#dmask .dmodal")
            modal = page.inner_text("#dmask .dmodal")
            ck.add("共建详情·摘要：flow_run_id / trace_id / 只读模板 / 场景 A", "fr-1111-0001" in modal and "tr-1111-0001" in modal and "flow.demo.cobuild@v1" in modal and "A 路 · 双十一促销" in modal)
            pcards = page.eval_on_selector_all("#dmask .dpar .pcard", "els => els.map(e => e.innerText)")
            ck.add("共建详情·并行取证 3 路独立分卡且带作业/能力编号",
                   len(pcards) == 3 and all("job-p-10" in t and "demo-" in t for t in pcards)
                   and any("活动范围" in t for t in pcards) and any("OEM 周产能" in t for t in pcards) and any("库存快照" in t for t in pcards),
                   [t.replace("\n", " ")[:80] for t in pcards])
            ck.add("共建详情·审计退回 1 次 → 修复 1 次（上限一次）→ 复审通过",
                   all(x in modal for x in ["审计退回 1 次", "修复 1 次（规则上限一次）", "复审 1 次（复审通过）", "job-p-105", "job-p-106", "job-p-107", "demo-strategy-audit", "op-p-105"]))
            ck.add("共建详情·发布与启用：人工 chip + 策略编号 DEMO-1111-S / DEMO-1111-P",
                   "DEMO-1111-S" in modal and "DEMO-1111-P" in modal and "人工" in modal and "策略 " in modal)
            chain = page.eval_on_selector_all("#dmask .dchain .cn", "els => els.map(e => ({n:e.dataset.node, cur:e.classList.contains('cur'), t:e.innerText}))")
            ck.add("共建详情·上下游 trace 链含 9 节点且当前节点（n7 发布与启用）高亮",
                   [c["n"] for c in chain] == ["start", "n1", "n2", "n3", "n4", "n5", "n6", "n7", "end"] and sum(1 for c in chain if c["cur"]) == 1 and next(c for c in chain if c["cur"])["n"] == "n7"
                   and all("job-p-10" in c["t"] for c in chain if c["n"] in ("n1", "n3", "n4", "n5", "n6")),
                   [(c["n"], c["cur"], c["t"].replace("\n", " ")[:44]) for c in chain])
            other = page.eval_on_selector_all("#dmask .dtrace-other .ot", "els => els.map(e => e.innerText)")
            ck.add("共建详情·同 trace 上下游事件（其他模块，不属本实例）：graph + co_create 两条",
                   len(other) == 2 and any("图谱就绪" in t for t in other) and any("共建草稿" in t for t in other), [t.replace("\n", " ")[:60] for t in other])
            tl = page.eval_on_selector_all("#dmask .dtl .ev", "els => els.map(e => e.innerText)")
            ck.add("共建详情·步骤时间线 11 条事件且按阶段顺序（并行取证→…→启用），含 payload 详情折叠",
                   len(tl) == 11 and "图谱就绪" not in "".join(tl) and "并行取证" in tl[0] and "启用" in tl[-1] and page.locator("#dmask .dtl details pre").count() >= 10,
                   f"{len(tl)} 条，首={tl[0].splitlines()[0] if tl else ''}，尾={tl[-1].splitlines()[0] if tl else ''}")
            shots.append(shot(page, "02_instance_cobuild_promo.png"))
            page.click("#dmClose")
            ck.add("关闭实例弹层", page.locator("#dmask").count() == 0)

            # ---------- 5. 匹配实例：等待业务确认，回产销页面，流程页无审批 ----------
            page.click('#demoInstances .demo-inst[data-run="fr-1111-0002"]')
            page.wait_for_selector("#dmask .dmodal")
            m2 = page.inner_text("#dmask .dmodal")
            btn_texts = page.eval_on_selector_all("#dmask button", "els => els.map(e => e.innerText.trim())")
            ck.add("匹配实例：明确「等待业务确认」→ 指回产销工作台，并写明流程页不重复审批",
                   "等待业务确认" in m2 and "产销工作台" in m2 and "不重复审批" in m2, btn_texts)
            ck.add("匹配实例：弹层内无审批按钮（只允许 关闭/前往产销工作台）",
                   set(btn_texts) <= ALLOWED_BUTTONS_IN_MATCH_MODAL and not any(any(w in b for w in APPROVAL_WORDS) for b in btn_texts), btn_texts)
            ck.add("匹配实例：带策略编号/回执号（DEMO-1111-S r1 / rcp-p-001）", "DEMO-1111-S" in m2 and "rcp-p-001" in m2 and "job-p-108" in m2)
            shots.append(shot(page, "08_instance_match_waiting.png"))
            page.click("#dmClose")

            # ---------- 6. 监控实例：已停止 ----------
            page.click('#demoInstances .demo-inst[data-run="fr-1111-0003"]')
            page.wait_for_selector("#dmask .dmodal")
            m3 = page.inner_text("#dmask .dmodal")
            ck.add("监控实例：显示已停止与原因，停止后未执行节点不预造记录（无 n3 事件/作业）",
                   "实例已停止" in m3 and "已停止" in m3 and "证据不足" in m3 and "job-p-110" in m3 and "job-p-111" not in m3 and "尚未进入" in m3)
            page.click("#dmClose")

            # ---------- 7. 设计器：只读模板画布 + 节点演示记录 ----------
            page.click("#dtabTemplates")
            page.wait_for_selector("#catGrid .card")
            page.click('.card[data-flow="flow.demo.cobuild"] .card-name')
            page.wait_for_selector('#nodes .node[data-node="n1"]', timeout=8000)
            wait_eval(page, "() => !document.getElementById('designerView').hidden && document.querySelectorAll('#nodes .node').length === 9")
            design = page.evaluate("() => ({nodes: document.querySelectorAll('#nodes .node').length, roBar: (document.getElementById('roBar')||{}).innerText||'', roHidden: document.getElementById('roBar').hidden, dbar: (document.getElementById('demoDesignerBar')||{}).innerText||'', wf: document.getElementById('wfNameText').innerText})")
            ck.add("设计器：只读模板渲染 9 节点画布 + 演示只读提示条/只读徽标（不提供保存/发布）",
                   design["nodes"] == 9 and "演示只读模板 ｜ 策略共建 v1" in design["roBar"] and not design["roHidden"] and "演示只读模板" in design["dbar"]
                   and page.locator("#saveBtn").is_hidden() and page.locator("#publishBtn").is_hidden() and page.locator("#trialBtn").is_hidden(),
                   design)
            page.click('#nodes .node[data-node="n1"]')
            page.wait_for_selector("#demoNodeTrace", timeout=5000)
            tr1 = page.inner_text("#demoNodeTrace")
            tr1_insts = page.eval_on_selector_all("#demoNodeTrace .dn-inst", "els => els.map(e => e.innerText)")
            ck.add("节点 n1（并行取证）：演示记录列出 3 路分支事件，含 job_id 与 capability_id，可点开实例",
                   len(tr1_insts) == 3 and all(("job-p-10" in t and "demo-" in t and "op-p-10" in t) for t in tr1_insts)
                   and all(x in tr1 for x in ["job-p-101", "job-p-102", "job-p-103", "demo-graph-fetch", "demo-profile-query", "fr-1111-0001"]),
                   tr1.replace("\n", " | ")[:360])
            shots.append(shot(page, "03_node_trace_canvas.png"))
            page.click('#nodes .node[data-node="n4"]')
            wait_eval(page, "() => (document.querySelector('#demoNodeTrace')||{}).innerText && document.querySelector('#demoNodeTrace').innerText.includes('job-p-105')")
            tr4 = page.inner_text("#demoNodeTrace")
            ck.add("节点 n4（审计）：显示 A 路退回记录（失败徽标、job-p-105、demo-strategy-audit）",
                   "job-p-105" in tr4 and "demo-strategy-audit" in tr4 and "失败" in tr4 and "退回" in tr4, tr4.replace("\n", " | ")[:300])
            page.click('#nodes .node[data-node="n2"]')
            wait_eval(page, "() => document.querySelector('#demoNodeTrace') && document.querySelector('#demoNodeTrace').innerText.includes('等待用户确认')")
            tr2 = page.inner_text("#demoNodeTrace")
            ck.add("节点 n2（等待共识）：记录 waiting→succeeded 两条人工事件，不关联作业/能力（不伪造）",
                   "等待用户确认" in tr2 and "人工" in tr2 and "job-" not in tr2, tr2.replace("\n", " | ")[:300])
            page.click('#nodes .node[data-node="n7"]')
            wait_eval(page, "() => document.querySelector('#demoNodeTrace') && document.querySelector('#demoNodeTrace').innerText.includes('DEMO-1111-P')")
            tr7 = page.inner_text("#demoNodeTrace")
            ck.add("节点 n7（发布与启用）：两条人工事件带策略编号与修订号（DEMO-1111-S r1 / DEMO-1111-P r1）",
                   "策略 DEMO-1111-S · r1" in tr7 and "策略 DEMO-1111-P · r1" in tr7 and "人工" in tr7, tr7.replace("\n", " | ")[:260])
            page.click('#nodes .node[data-node="end"]')
            wait_eval(page, "() => document.querySelector('#demoNodeTrace') && document.querySelector('#demoNodeTrace').innerText.includes('起点/终点')")
            ck.add("节点 end：说明终点不产生作业/能力记录，不预造", "不产生作业或能力调用记录" in page.inner_text("#demoNodeTrace"))
            # 点节点记录里的实例号 → 直接打开实例详情
            page.click('#nodes .node[data-node="n1"]')
            wait_eval(page, "() => document.querySelector('#demoNodeTrace .dn-run')")
            page.click('#demoNodeTrace .dn-run')
            page.wait_for_selector("#dmask .dmodal")
            ck.add("节点记录里点 flow_run_id 可打开同一实例详情", "fr-1111-0001" in page.inner_text("#dmask .dm-head"))
            page.click("#dmClose")
            page.click("#backCatBtn")
            page.wait_for_selector("#catGrid .card")
            ck.add("返回目录后模板卡仍在（只读模板未被改动）", page.locator("#catGrid .card").count() == 3)

            # ---------- 8. 人工创建入口：仍能进空白画布；保存被只读拦截 ----------
            page.click("#newManualBtn")
            page.wait_for_selector("#designerView:not([hidden])")
            wait_eval(page, "() => document.querySelectorAll('#nodes .node').length === 2 && !document.getElementById('saveBtn').hidden")
            ck.add("人工创建入口：可进入空白草稿画布（开始/结束 2 节点，保存按钮可见）", page.evaluate("() => document.querySelectorAll('#nodes .node').length === 2 && !document.getElementById('saveBtn').hidden"))
            page.click("#saveBtn")
            ok_toast = wait_eval(page, "() => document.getElementById('toastText').innerText.includes('演示模式只读')")
            ck.add("只读拦截：点「保存草稿」明确提示「演示模式只读…」失败，不伪装成功", ok_toast, page.inner_text("#toastText"))
            shots.append(shot(page, "09_readonly_save_blocked.png"))
            page.click("#backCatBtn")
            page.wait_for_selector("#catGrid .card")
            page.click("#newAiBtn")
            page.wait_for_selector("#designerView:not([hidden])")
            wait_eval(page, "() => !document.getElementById('designerView').hidden", 3)
            ck.add("AI 共建入口：仍能进入设计器（保留入口；不发起真实提案）", page.is_visible("#designerView"))
            page.click("#backCatBtn")
            page.wait_for_selector("#catGrid .card")

            # ---------- 9. 页面无任何出站 /api/* ，也无旧端口 ----------
            api_reqs = [r for r in reqs if "/api/" in r]
            ck.add("网络：全程 0 个 /api/* 出站请求（全部本地虚拟应答，未连原编排服务）", len(api_reqs) == 0, api_reqs[:5])
            ck.add("网络：所有请求均为夹具同源静态或 /demo/v1/state",
                   all(r.split(" ", 1)[1].startswith(base + "/") for r in reqs)
                   and all(("/flow/" in r or r.endswith("/demo/v1/state")) for r in reqs), sorted(set(r.split(" ", 1)[1].replace(base, "") for r in reqs)))

            # ---------- 10. 切到 B 路：页面打开弹层时切换 -> 弹层自动关闭、不串记录 ----------
            page.click("#dtabInstances")
            page.wait_for_selector("#demoInstances .demo-inst")
            page.click('#demoInstances .demo-inst[data-run="fr-1111-0001"]')
            page.wait_for_selector("#dmask .dmodal")

            def switch_scn(scn):
                nonlocal expected_actions
                r = http_json(base + "/demo/v1/action", {"action": "switch_scenario", "payload": {"scenario": scn}})
                expected_actions += 1
                return r["data"]

            st_trial = switch_scn("trial")
            page.evaluate("(rev) => window.postMessage({type:'demo.changed', revision: rev}, location.origin)", st_trial["revision"])
            ok = wait_eval(page, "() => { const s = window.DEMO_FLOW.snapshot(); return s.state && s.state.scenario === 'trial' && s.instances.length === 3 && s.modalRun === null; }", timeout=6)
            sB = snap(page)
            ck.add("收到同源父窗口消息 demo.changed → 重读 state，切到 B 路（trial, rev %d）且弹层自动关闭" % st_trial["revision"],
                   ok and sB["state"]["revision"] == st_trial["revision"] and page.locator("#dmask").count() == 0, json.dumps(sB["state"], ensure_ascii=False))
            runsB = [i["runId"] for i in sB["instances"]]
            ck.add("切换不串记录：B 场景实例仅 fr-trial-0001/0002/0003，不含任何 fr-1111-*",
                   sorted(runsB) == ["fr-trial-0001", "fr-trial-0002", "fr-trial-0003"], runsB)
            domB = page.inner_text("#demoInstances")
            barB = page.inner_text("#demoBar")
            ck.add("B 路页面：实例列表/演示条刷新为 B 场景（无 A 场景文本残留）",
                   "fr-1111" not in domB and "fr-trial-0001" in domB and "B 路 · 新品试产" in barB and "sess-demo-trial-002" in barB and ("revision %d" % st_trial["revision"]) in barB, barB.replace("\n", " "))
            shots.append(shot(page, "05_trial_instances.png"))
            cbB = next(i for i in sB["instances"] if i["runId"] == "fr-trial-0001")
            ck.add("B 共建实例：审计正常通过（退回 0 / 修复 0），并行取证 2 路",
                   cbB["auditFailed"] == 0 and cbB["repairs"] == 0 and cbB["rechecks"] == 0 and len(cbB["branches"]) == 2 and cbB["status"] == "succeeded", json.dumps(cbB, ensure_ascii=False)[:300])
            page.click('#demoInstances .demo-inst[data-run="fr-trial-0001"]')
            page.wait_for_selector("#dmask .dmodal")
            mB = page.inner_text("#dmask .dmodal")
            ck.add("B 共建详情：显示「审计正常通过（退回 0 次），不触发修复」，无修复/复审区块；策略 DEMO-TRIAL-S/P",
                   "审计正常通过（退回 0 次），不触发修复" in mB and "DEMO-TRIAL-S" in mB and "DEMO-TRIAL-P" in mB and len(page.locator("#dmask .dpar .pcard").all()) == 2, mB.replace("\n", " | ")[:500])
            ck.add("B 共建详情：作业号来自 B 夹具（job-t-*），不含 A 的 job-p-*",
                   "job-t-104" in mB and "job-p-" not in mB)
            shots.append(shot(page, "06_instance_cobuild_trial.png"))
            page.click("#dmClose")

            # ---------- 11. 刷新页面：不新增实例、不 POST /demo/v1/action ----------
            page.reload(wait_until="load")
            page.wait_for_selector('.card[data-flow="flow.demo.cobuild"]', timeout=8000)
            ok = wait_eval(page, "() => window.DEMO_FLOW && window.DEMO_FLOW.snapshot().state && window.DEMO_FLOW.snapshot().state.scenario === 'trial'")
            sR = snap(page)
            ck.add("刷新页面：重读 state 后仍是 B 场景 3 个实例（flow_run_id 与刷新前一致，不新增）",
                   ok and sorted(i["runId"] for i in sR["instances"]) == ["fr-trial-0001", "fr-trial-0002", "fr-trial-0003"], [i["runId"] for i in sR["instances"]])
            page.click("#dtabInstances")
            page.wait_for_selector("#demoInstances .demo-inst")
            ck.add("刷新后实例列表仍 3 条且页签计数=3", page.locator("#demoInstances .demo-inst").count() == 3 and page.inner_text("#demoInstCount") == "3")

            # ---------- 12. 再次激活（pageshow）重读 + 切回 A 路 ----------
            st_promo = switch_scn("promo")
            page.evaluate("() => window.dispatchEvent(new Event('pageshow'))")
            ok = wait_eval(page, "() => { const s = window.DEMO_FLOW.snapshot(); return s.state && s.state.scenario === 'promo' && s.state.revision === %d && s.instances.length === 3; }" % st_promo["revision"], timeout=6)
            sA2 = snap(page)
            ck.add("pageshow（回到前台）触发重读：切回 A 路 rev %d，实例仅 fr-1111-*（B 记录不串入）" % st_promo["revision"],
                   ok and sorted(i["runId"] for i in sA2["instances"]) == ["fr-1111-0001", "fr-1111-0002", "fr-1111-0003"], [i["runId"] for i in sA2["instances"]])
            ck.add("切回 A 后页面实例列表无 fr-trial 残留", "fr-trial" not in page.inner_text("#demoInstances"))

            # ---------- 13. 页面自身从未调用 /demo/v1/action ----------
            fstat = http_json(fserv)
            ck.add("页面自身 0 次调用 /demo/v1/action：夹具动作日志条数 = 测试脚本切换次数（%d），全部为脚本触发" % expected_actions,
                   fstat["actions_count"] == expected_actions and all(a["action"] == "switch_scenario" for a in fstat["action_log"]), fstat["actions_count"])
            ck.add("页面自身从未 POST 任何请求", len([r for r in reqs if r.startswith("POST ")]) == 0, [r for r in reqs if r.startswith("POST ")])

            # ---------- 14. state 不可用：明确报错，不回退旧数据/旧接口 ----------
            ctx2 = browser.new_context(viewport={"width": 1520, "height": 940})
            p2 = ctx2.new_page()
            reqs2, errs2 = [], []
            p2.on("request", lambda r: reqs2.append(r.method + " " + r.url))
            p2.on("pageerror", lambda e: errs2.append(str(e)))
            p2.route("**/demo/v1/state", lambda route: route.abort())
            p2.goto(base + "/flow/app.html", wait_until="load")
            p2.wait_for_selector("#demoBar.err", timeout=8000)
            wait_eval(p2, "() => window.DEMO_FLOW && window.DEMO_FLOW.snapshot().error !== ''")
            bar2 = p2.inner_text("#demoBar")
            s2 = snap(p2)
            ck.add("state 不可用：演示条 .err 明确报错（含 /demo/v1/state 失败原因与重试按钮），state 置空",
                   "演示会话异常" in bar2 and "演示会话状态不可用" in bar2 and "/demo/v1/state" in bar2 and "不回退原接口" in bar2 and p2.is_visible("#demoRetryBar") and s2["state"] is None and s2["instances"] == [], bar2.replace("\n", " ")[:240])
            p2.click("#dtabInstances")
            inst_err = p2.inner_text("#demoInstances")
            ck.add("state 不可用：运行实例页显示错误与重试，不展示任何示例/旧数据",
                   "演示会话状态不可用" in inst_err and "fr-" not in inst_err and p2.is_visible("#demoRetryBtn") and p2.locator("#demoInstances .demo-inst").count() == 0, inst_err.replace("\n", " ")[:200])
            ck.add("state 不可用：模板目录仍为 3 个预置只读模板（流程定义不依赖 state），且 0 个 /api/* 请求",
                   p2.locator("#catGrid .card").count() == 3 and len([r for r in reqs2 if "/api/" in r]) == 0 and all("/flow/" in r or "/demo/v1/state" in r for r in reqs2), sorted(set(r.split(" ", 1)[1].replace(base, "") for r in reqs2)))
            shots.append(shot(p2, "07_state_unavailable.png"))
            ctx2.close()

            ck.add("页面脚本：无未捕获异常（pageerror 0）", len(page_errs) == 0 and len(errs2) == 0, page_errs + errs2)
            noticeable_console = [c for c in console_errs if "Failed to load resource" not in c and "net::ERR_FAILED" not in c]
            ck.add("控制台：无脚本错误（预期内的拦截网络失败日志不计）", len(noticeable_console) == 0, noticeable_console[:6])
            browser.close()
    finally:
        srv.terminate()
        try:
            srv.wait(timeout=3)
        except Exception:
            srv.kill()

    failed = ck.failed()
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps({
        "when": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "fixture_port": port,
        "total": len(ck.items), "passed": len(ck.items) - len(failed), "failed": len(failed),
        "checks": ck.items, "screenshots": shots,
        "requests": sorted(set(reqs)), "page_errors": page_errs, "console_errors": console_errs,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nRESULT: {len(ck.items) - len(failed)}/{len(ck.items)} passed; screenshots={len(shots)}; report={REPORT}", flush=True)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()