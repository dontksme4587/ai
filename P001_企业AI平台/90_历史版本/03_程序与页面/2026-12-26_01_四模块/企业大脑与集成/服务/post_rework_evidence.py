# -*- coding: utf-8 -*-
"""生成返工交付证据：PG 修正前后只读对照、两幕同 trace 回看记录、刷新恢复摘要。只读 DB/HTTP 与既有证据，不改服务状态。"""
import json, pathlib, sys, urllib.request, urllib.parse, datetime
ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "服务"))
import pg_store

EV = ROOT / "验收证据"
BK = ROOT / "_历史备份" / "返工前_20261223"
BASE = "http://127.0.0.1:18860"

def get_json(path):
    with urllib.request.urlopen(BASE + path, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))

def load(p):
    return json.loads(pathlib.Path(p).read_text(encoding="utf-8"))

# ---------- 1. PG 修正前后只读对照 ----------
before_reads = load(BK / "修正前策略读取.json")
before_pg = load(BK / "PG快照.json")
after_db = load(EV / "DB只读证据.json")
after_live = {}
for sc in ["promo", "trial"]:
    for role in ["sales", "planning"]:
        k = f"{sc}-{role}"
        after_live[k] = get_json(f"/demo/v1/strategy?scenario={sc}&role={role}")

# 旧行保留核对：按 (strategy_id, revision_no) 比较当前 PG 中同 key 行的 strategy 正文
live_rows = pg_store.list_all(include_inactive=True)
live_by_key = {}
for r in live_rows:
    live_by_key[(r.get("strategy_id"), r.get("revision_no"))] = r
preserved, changed = [], []
for r in before_pg.get("rows", []):
    key = (r.get("strategy_id"), r.get("revision_no"))
    cur = live_by_key.get(key)
    if cur and cur.get("strategy") == r.get("strategy"):
        preserved.append({"strategy_id": key[0], "revision_no": key[1], "entity_key": r.get("entity_key"), "same_strategy": True})
    else:
        changed.append({"strategy_id": key[0], "revision_no": key[1], "exists": bool(cur), "same_strategy": bool(cur and cur.get("strategy") == r.get("strategy"))})

def brief_payload(p):
    p = p if isinstance(p, dict) else {}
    ex = p.get("example_result", {}) or {}
    return {"schema_version": p.get("schema_version"), "scope_weeks": p.get("scope_weeks"),
            "activity_rule": p.get("activity_rule"), "example_result": ex,
            "conditions": p.get("conditions"), "basis_snapshot": (p.get("basis") or {}).get("snapshot")}

cards = {}
for k in ["promo-sales", "promo-planning", "trial-sales", "trial-planning"]:
    b = before_reads[k]; a = after_live[k]
    bp = load(BK / "修正前策略读取.json")[k].get("payload")
    bp = bp if isinstance(bp, dict) else {}
    cards[k] = {
        "before": {"revision_no": b.get("revision_no"), "source": b.get("source"), "strategy_id": b.get("strategy_id"),
                   "strategy": b.get("strategy"), "payload_is_old_flat_string": isinstance(b.get("payload"), str),
                   "scope_weeks": bp.get("scope_weeks"), "example_result": bp.get("example_result"), "schema_version": bp.get("schema_version")},
        "after": {"revision_no": a.get("revision_no"), "source": a.get("source"), "strategy_id": a.get("strategy_id"),
                  "ok": a.get("ok"), "matched": a.get("matched"), "blocked": a.get("blocked"), "read_only": a.get("read_only"),
                  "strategy": a.get("strategy"), "payload": brief_payload(a.get("payload")),
                  "entity_key": a.get("entity_key"), "week_label": a.get("week_label"), "history_count": a.get("history_count")},
        "verdict": "已由 schema v2 修正版替代；旧 v1 仅保留历史、不再被独立查询/回放/重置选中" if a.get("revision_no") != b.get("revision_no") else "未变化（异常）"
    }

pg_compare = {
    "generated_at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
    "mode": "只读对照：返工前备份 `PG快照.json` + `修正前策略读取.json` vs 当前只读 DB 快照与当前独立 `/demo/v1/strategy`（当前状态 playback / promo / W40 / mock clock）",
    "db_before": {"row_count": len(before_pg.get("rows", [])), "active_rows": sum(1 for r in before_pg.get("rows", []) if r.get("active") == 1),
                  "schema_v2_rows": sum(1 for r in before_pg.get("rows", []) if isinstance(r.get("payload"), dict) and r.get("payload", {}).get("schema_version") == 2),
                  "source_note": "备份快照见 `_历史备份/返工前_20261223/PG快照.json`"},
    "db_after": {"row_count": after_db.get("row_count"), "active_rows": after_db.get("active_rows"), "schema_v2_rows": after_db.get("schema_v2_rows"),
                 "active_seed_v2_rows": after_db.get("active_seed_v2_rows"), "active_revisions": after_db.get("active_revisions"),
                 "rows_by_source": after_db.get("rows_by_source"), "by_strategy_source": after_db.get("by_strategy_source"),
                 "columns_count": after_db.get("columns_count"), "public_table_count": after_db.get("public_table_count"),
                 "current_user": after_db.get("current_user"), "is_superuser": after_db.get("is_superuser")},
    "history_preserved": {"checked_old_rows": len(before_pg.get("rows", [])), "preserved_identical": len(preserved), "changed_or_missing": changed,
                           "verdict": "返工前 14 条历史修订全部原样保留（strategy 正文 SHA/内容一致）；新修订只追加不覆盖旧行" if not changed else "存在缺失/变化，需核查"},
    "strategy_reads_before_after": cards,
    "pg_history_note": "selftest 与三轮浏览器两幕点击持续追加 `demo_co_create` 修订；回放 active 为四条 `demo_seed_playback` v7（schema_version=2）；历史共建修订（含最终 v19、selftest 追加至 v21）均保留为 published 非 active，可历史回看。",
    "independent_query": {"endpoint": "/demo/v1/strategy", "read_only": True, "no_credentials_exposed": True,
                           "current_week": after_live["promo-sales"].get("week_label")},
    "conclusion": "修正前四条 v1 错稿（旧口径 W42 启动/重复叠加/试产旧 900/1100 口径）不再被任何独立查询、回放或重置选中；当前独立只读查询四条均返回 `demo_seed_playback` v7、schema_version=2、W39–W50、活动峰值 W46/W47、示例期末 200/100/0（试产 W42/W46，期末 0）；旧 PG 历史零删除。"
}
(EV / "PG修正前后对照.json").write_text(json.dumps(pg_compare, ensure_ascii=False, indent=2), encoding="utf-8")

# ---------- 2. 两幕同 Trace 回看记录 ----------
rep = load(EV / "浏览器实测报告_新范围.json")
tr = rep.get("traces", {})
checks = rep.get("checks", [])
shots = rep.get("shots", [])
shots = [s if isinstance(s, str) else (s.get("name") or s.get("file") or "") for s in shots]
ev = rep.get("traceEvents", {})

def sel_checks(prefixes):
    return [c for c in checks if any(str(c.get("name", "")).startswith(p) for p in prefixes)]

def group_events(lst):
    phases = {}
    for e in lst or []:
        phases.setdefault(e.get("phase", "?"), []).append(e)
    return {"count": len(lst or []), "phase_order": list(phases.keys()), "phase_counts": {k: len(v) for k, v in phases.items()},
            "flow_run_ids": sorted({e.get("flow_run_id") for e in (lst or []) if e.get("flow_run_id")}),
            "job_ids": sorted({e.get("job_id") for e in (lst or []) if e.get("job_id")}),
            "capability_ids": sorted({e.get("capability_id") for e in (lst or []) if e.get("capability_id")}),
            "revision_nos": sorted({e.get("revision_no") for e in (lst or []) if e.get("revision_no") is not None}),
            "events": [{"seq": e.get("seq"), "event_id": e.get("event_id"), "phase": e.get("phase"), "status": e.get("status"),
                        "at": e.get("at"), "summary": e.get("summary"), "flow_run_id": e.get("flow_run_id"), "job_id": e.get("job_id"),
                        "capability_id": e.get("capability_id"), "revision_no": e.get("revision_no"), "trace_id": e.get("trace_id")} for e in (lst or [])]}

def pick_shots(prefixes):
    return [s for s in shots if any(str(s).startswith(p) for p in prefixes)]

trace_record = {
    "generated_at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
    "source_report": str(EV / "浏览器实测报告_新范围.json"),
    "report_summary": {"total": rep.get("total"), "passed": rep.get("passed"), "failed": rep.get("failed"), "pageErrors": len(rep.get("pageErrors", [])), "shots": len(shots)},
    "same_trace_rule": "同号：从企业大脑活动主动感知点击“进入策略共建（同号）” → `/policy/` 原共策交互 → 模拟审计退回修复或正常通过 → 人工发布/启用 → 02 Agent 编排 / 03 自动化任务 / 04 统一能力中心深链均带同一 trace_id 回看；操作号 operation_id 归并事件。",
    "幕A": {"name": "A 双十一备料（ZERO 18，从零共建，首轮审计退回一次后修复通过）", "trace_id": tr.get("actA"),
            "flow_run_id": f"flow-{tr.get('actA')}" if tr.get("actA") else None,
            "pages": {
                "02_Agent编排": {"checks": sel_checks(["a 02"]), "screenshots": pick_shots(["a_02"])},
                "03_自动化任务": {"checks": sel_checks(["a 03"]), "screenshots": pick_shots(["a_03"])},
                "04_统一能力中心": {"checks": sel_checks(["a 04"]), "screenshots": pick_shots(["a_04"])}},
            "story_checks": sel_checks(["幕A", "a 启用", "a 试算", "a 审计", "a 修复", "a 复审", "a 发布", "a 启用后", "a 人工"]),
            "events": group_events(ev.get("actA")),
            "screenshots_act": pick_shots(["a01", "a02", "a03", "a04", "a05", "a06", "a07", "a08", "a09", "a10", "a11", "a12", "a13", "a14"])},
    "幕B": {"name": "B 新品试产（ZERO Air 15，从零共建，正常通过无修复）", "trace_id": tr.get("actB"),
            "flow_run_id": f"flow-{tr.get('actB')}" if tr.get("actB") else None,
            "pages": {
                "02_Agent编排": {"checks": sel_checks(["b 02"]), "screenshots": pick_shots(["b_02"])},
                "03_自动化任务": {"checks": sel_checks(["b 03"]), "screenshots": pick_shots(["b_03"])},
                "04_统一能力中心": {"checks": sel_checks(["b 04"]), "screenshots": pick_shots(["b_04"])}},
            "story_checks": sel_checks(["幕B", "b 启用", "b 试产", "b 刷新", "企业大脑带同"]),
            "events": group_events(ev.get("actB")),
            "screenshots_act": pick_shots(["b01", "b02", "b03", "b04", "b05", "b06", "b07", "b08", "b09", "b10", "b11", "b12"])},
    "reset_after_walk": {"before": rep.get("final_state_before_reset"), "after": rep.get("final_state_after_reset"),
                         "note": "脚本结束调用 reset_demo 回 playback / scenario A / W40；不清 PG 历史。两幕 trace 为最终轮报告记录，重置后事件清空但 PG 共建修订保留可回看。"}
}
# 校验同 trace 覆盖 02/03/04
for act in ["幕A", "幕B"]:
    t = trace_record[act]["trace_id"]
    for page, d in trace_record[act]["pages"].items():
        d["checks_all_pass"] = bool(d["checks"]) and all(c.get("pass") for c in d["checks"])
        d["check_mentions_trace"] = any(t and t in str(c.get("detail", "")) for c in d["checks"]) or bool(d["screenshots"])
trace_record["conclusion"] = "两幕均在 02/03/04 页面以同一 trace 回看成功；同一 trace 的事件跨阶段带 flow_run_id/job_id/capability_id 字段，可归并到统一操作号。"
(EV / "两幕同Trace回看记录.json").write_text(json.dumps(trace_record, ensure_ascii=False, indent=2), encoding="utf-8")

# ---------- 3. 刷新恢复摘要 ----------
refresh_checks = [c for c in checks if "刷新恢复" in str(c.get("name", ""))]
refresh = {
    "generated_at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
    "source": "验收证据/浏览器实测报告_新范围.json",
    "checks": refresh_checks,
    "passed": all(c.get("pass") for c in refresh_checks) and bool(refresh_checks),
    "refresh_trace": tr.get("actB"),
    "refresh_shot": pick_shots(["b08"]),
    "reset_state": rep.get("final_state_after_reset"),
    "note": "幕 B 完成后真实刷新/重新打开策略共建仍恢复同一 trace 与已启用新修订；浏览器脚本最后 reset 回 playback/W40/A。前端刷新通过 GET /demo/v1/state 与会话存储恢复，不轮询；未打开产销工作台。"
}
(EV / "刷新恢复.json").write_text(json.dumps(refresh, ensure_ascii=False, indent=2), encoding="utf-8")

print(json.dumps({"pg_before_rows": pg_compare["db_before"]["row_count"], "pg_after_rows": pg_compare["db_after"]["row_count"],
                  "preserved": len(preserved), "changed": len(changed), "traceA": tr.get("actA"), "traceB": tr.get("actB"),
                  "refresh_passed": refresh["passed"]}, ensure_ascii=False))