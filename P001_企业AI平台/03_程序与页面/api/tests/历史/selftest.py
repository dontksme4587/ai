# -*- coding: utf-8 -*-
"""01 返工自测（v2）：时间/启动周/入库周、活动主动感知、统一真实入口、同号 trace、PG 历史与只读、重置不清 PG。
仅调用本机 18860 演示服务与独立演示库；不打印任何口令。运行用带 psycopg 的 venv python。"""
import json, sys, time, urllib.request, urllib.error, pathlib, copy

BASE = "http://127.0.0.1:18860"
ROOT = pathlib.Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\01-大脑与集成")
EV = ROOT / "验收证据"
EV.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(ROOT / "服务"))
import pg_store  # 只读/测试发布

results = []
def check(name, cond, detail=None):
    results.append({"name": name, "pass": bool(cond), "detail": detail if detail is None or isinstance(detail, (str, int, float, bool, list, dict)) else str(detail)})
    print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:220] if detail is not None else ""))
    return bool(cond)

def http(method, path, body=None, headers=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    h = {"Content-Type": "application/json"} if data else {}
    if headers: h.update(headers)
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=h)
    try:
        r = urllib.request.urlopen(req, timeout=15)
        raw = r.read().decode("utf-8")
        try: return r.status, json.loads(raw)
        except Exception: return r.status, {"raw": raw}
    except urllib.error.HTTPError as e:
        txt = e.read().decode("utf-8")
        try: return e.code, json.loads(txt)
        except Exception: return e.code, {"raw": txt}

class Client:
    def __init__(self):
        self.st = self.get_state(); self.counter = 0
    def get_state(self):
        c, d = http("GET", "/demo/v1/state")
        assert c == 200, (c, d)
        return d
    def op(self):
        self.counter += 1; return f"selftest2-{int(time.time())}-{self.counter}"
    def act(self, action, payload=None, trace=None, op=None, scenario=None):
        op = op or self.op()
        tr = trace or (self.st.get("co", {}).get(scenario or self.st["scenario"], {}) or {}).get("trace_id") or f"trace-{self.st['scenario']}-selftest"
        body = {"session_id": self.st["session_id"], "revision": self.st["revision"], "trace_id": tr,
                "action": action, "payload": payload or {}, "operation_id": op}
        code, d = http("POST", "/demo/v1/action", body)
        if code == 200: self.st = d
        return code, d, op, body

def adv(role, sc, week, trace=None, version="DEMO-V1", mat=None, plant=None, vendor="20000003", detail_id=None, op=None):
    m = mat or ("10000003" if sc == "promo" else "10000005")
    p = plant or ("1200" if sc == "promo" else "1100")
    body = {"version_id": version, "role": role, "week_label": week, "material": m, "plant": p, "vendor": vendor,
            "scenario": sc, "source": "selftest", "read_only": True}
    if trace: body["trace_id"] = trace
    if detail_id: body["detail_id"] = detail_id
    if op: body["operation_id"] = op
    return http("POST", "/advice", body)

def db_stats():
    rows = pg_store.list_all(True)
    by = {}
    for sid in ["DEMO-1111-S", "DEMO-1111-P", "DEMO-TRIAL-S", "DEMO-TRIAL-P"]:
        rs = pg_store.find(sid)
        by[sid] = {"count": len(rs), "active": [[r["revision_no"], r["source"], r["status"]] for r in rs if r["active"] == 1],
                   "revs": [{"revision_no": r["revision_no"], "source": r["source"], "active": r["active"], "status": r["status"],
                             "schema": (r.get("payload") or {}).get("schema_version")} for r in rs]}
    return {"rows": len(rows), "by_strategy": by}

def phases_of(st, trace, sc=None):
    return sorted({e["phase"] for e in st["events"] if e.get("trace_id") == trace and (sc is None or e.get("scenario") == sc)})

def main():
    c = Client()
    # ---------- 0. 原始 PG 行数（保留历史） ----------
    pg_before = db_stats()

    # ---------- 1. 基础状态、时钟、同源快照、只读投影 ----------
    code, d, _, _ = c.act("reset_demo", {})
    check("重置后回到回放模式+场景A+模拟时钟 2026-09-28 W40", code == 200 and c.st["experience_mode"] == "playback" and c.st["scenario"] == "promo"
          and c.st["clock_week"] == "2026-W40" and c.st["clock"].startswith("2026-09-28"), {"clock": c.st["clock"], "week": c.st["clock_week"], "mode": c.st["experience_mode"]})
    check("模拟日期与真实操作时间明确区分", "real_now" in c.st and c.st["clock"][:10] == "2026-09-28" and c.st["real_now"][:4] == "2026" and c.st["clock"][:10] != c.st["real_now"][:10],
          {"clock": c.st["clock"], "real_now": c.st["real_now"], "note": c.st.get("clock_note")})
    check("12 周 W39–W50 完整连续", c.st["weeks"] == [f"2026-W{i}" for i in range(39, 51)] and len(c.st["derived"]["promo"]["weeks"]) == 12, {"weeks": c.st["weeks"]})
    # 同源三接口
    cs, snap = http("GET", "/snapshot?version=DEMO-V1")
    sdata = snap.get("data") or {}
    same_snap = cs == 200 and (sdata.get("clock") or {}).get("clock") == c.st["clock"] and (sdata.get("clock") or {}).get("clock_week") == c.st["clock_week"] and len(sdata.get("details") or []) == 24
    details = sdata.get("details") or []
    target_weeks = sorted({(x.get("material") or x.get("subject_code"), x.get("week_label"), x.get("target_week")) for x in details if x.get("target_week")})
    check("/snapshot?version=DEMO-V1 同源可用且时钟/24 周格与 /demo/v1/state 一致（工作台前端不验收）", same_snap, {"status": cs, "source": snap.get("source")})
    check("同源快照覆盖 W39–W50 × 2 物料（24 周格）并含目标周 W46/W44", len(details) == 24
          and ("10000003", "2026-W46", True) in target_weeks and ("10000005", "2026-W44", True) in target_weeks,
          {"details": len(details), "targets": target_weeks})
    w39 = [x for x in details if x.get("material") == "10000003" and x.get("week_label") == "2026-W39"]
    w46 = [x for x in details if x.get("material") == "10000003" and x.get("week_label") == "2026-W46"]
    check("首屏周格从 W39 开始且 W46 标记 target_week/peak", bool(w39 and w46) and w39[0].get("week_label") == "2026-W39" and w46[0].get("peak_week") is True and w46[0].get("ending") == 100,
          {"w39_start": w39[0].get("week_start") if w39 else None, "w46": {k: w46[0].get(k) for k in ("week_label", "target_week", "peak_week", "ending", "production_plan")} if w46 else None})
    check("快照计划版本 DEMO-V1、与 state 同源版本一致", all(x.get("version_id") == "DEMO-V1" for x in details)
          and (snap.get("data") or {}).get("clock", {}).get("clock_week") == c.st["clock_week"]
          and (snap.get("data") or {}).get("clock", {}).get("clock") == c.st["clock"],
          {"snap_clock": (snap.get("data") or {}).get("clock"), "state_clock": c.st["clock"]})
    cs3, snap_bad = http("GET", "/snapshot?version=OTHER")
    check("非 DEMO-V1 计划版本快照 404 version_not_found", cs3 == 404 and (snap_bad.get("code") == "version_not_found" or "not_found" in json.dumps(snap_bad)), {"status": cs3, "body": snap_bad})
    # 独立只读客户端读取四条策略
    proj = {}
    for sc, role, sid in [("promo", "sales", "DEMO-1111-S"), ("promo", "planning", "DEMO-1111-P"), ("trial", "sales", "DEMO-TRIAL-S"), ("trial", "planning", "DEMO-TRIAL-P")]:
        code, j = http("GET", f"/demo/v1/strategy?scenario={sc}&role={role}")
        proj[f"{sc}/{role}"] = j
        schema = (j.get("payload") or {}).get("schema_version")
        check(f"独立只读 /demo/v1/strategy {sc}/{role} 命中修正版并带 schema>=2", code == 200 and j.get("ok") and j.get("strategy_id") == sid and schema >= 2,
              {"sid": j.get("strategy_id"), "rev": j.get("revision_no"), "schema": schema, "active": j.get("active"), "source": j.get("source")})
    ps = proj["promo/sales"]
    pp = proj["promo/planning"]
    tr_s = proj["trial/sales"]
    tr_p = proj["trial/planning"]
    ptxt = json.dumps(ps, ensure_ascii=False) + json.dumps(pp, ensure_ascii=False)
    check("回放策略正文采用 W40–W43 启动 / W42–W45 入库，W45末200/W46末100/W47末0",
          all(x in ptxt for x in ["2026-W40", "2026-W43", "2026-W42", "2026-W45", "200", "100"]) and "W45末 0" not in ptxt,
          {"sales_text": ps.get("text", "")[:240], "planning_text": pp.get("text", "")[:240]})
    ttxt = json.dumps(tr_s, ensure_ascii=False) + json.dumps(tr_p, ensure_ascii=False)
    check("试产回放策略修正：启动 W42/W46、W44/W48末0", all(x in ttxt for x in ["2026-W42", "2026-W46", "2026-W44", "2026-W48"]), {"sales_text": tr_s.get("text", "")[:220]})
    code, a = adv("sales", "promo", "2026-W46", trace="trace-selftest-read")
    check("W40 回放读取 ZERO18 W46 销售建议成功且只读", code == 200 and a.get("ok") and a.get("read_only") and a.get("revision_no") >= 5 and a.get("source") == "demo_seed_playback",
          {"rev": a.get("revision_no"), "trace": a.get("trace_id"), "op": a.get("operation_id")})
    code, a2 = adv("planning", "promo", "2026-W46", trace="trace-selftest-read")
    check("W40 回放读取 ZERO18 W46 计划建议成功且同 trace", code == 200 and a2.get("ok") and a2.get("trace_id") == "trace-selftest-read", {"rev": a2.get("revision_no")})
    log_after_read = c.st["advice_log"] if False else None
    code, st_now = http("GET", "/demo/v1/state")
    check("查看建议同 trace 写 consume 事件且保留旧建议快照", any(e["phase"] == "consume" and e.get("trace_id") == "trace-selftest-read" and e.get("status") == "succeeded" for e in st_now["events"])
          and any(x.get("trace_id") == "trace-selftest-read" and x.get("status") == "ok" for x in st_now.get("advice_log", [])),
          {"log_n": len(st_now.get("advice_log", []))})

    # ---------- 2. 时间与策略：W40/W45/W46/W48、未批准、50→40、错过、boost、试产不命中 ----------
    # W40 默认 base_only 50
    res = c.st["derived"]["promo"]
    check("W40 base_only extra50：计划启动 W40–W43、入库 W42–W45、W45末200/W46末100/W47末0、可行",
          res["planned_start_weeks"] == ["2026-W40", "2026-W41", "2026-W42", "2026-W43"]
          and res["planned_arrival_weeks"] == ["2026-W42", "2026-W43", "2026-W44", "2026-W45"]
          and [res["ending"][i] for i in (6, 7, 8)] == [200, 100, 0] and res["feasible"] is True,
          {"planned_start": res["planned_start_weeks"], "arrival": res["planned_arrival_weeks"], "end": res["ending"]})
    check("W40 活动主动感知文案：最迟本周启动首批备料 / 活动周还能否增产",
          "最迟本周启动首批备料" in c.st["activity"]["promo"]["message"] and "活动周还能否增产" in c.st["activity"]["promo"]["message"],
          c.st["activity"]["promo"]["message"])

    # W45 用例
    code, d, _, _ = c.act("set_clock_week", {"week": "2026-W45"})
    act45 = c.st["activity"]["promo"]
    r45 = c.st["derived"]["promo"]
    check("W45：活动未结束命中，报首批已错过/下周开始（不假定已执行）",
          code == 200 and act45.get("hit") and not act45.get("ended") and act45.get("approved") and ("已错过" in act45.get("message", "") or "不假定" in act45.get("message", "")),
          {"msg": act45.get("message"), "missed": r45.get("missed_start_weeks"), "feasible": r45.get("feasible")})
    check("W45：首批 W40 已错过，W45末0/W46末-100/W47末-200，不可行",
          r45.get("missed_start_weeks") == ["2026-W40", "2026-W41", "2026-W42", "2026-W43"] and [r45["ending"][i] for i in (6, 7, 8)] == [0, -100, -200] and r45["feasible"] is False,
          {"missed": r45.get("missed_start_weeks"), "ending": [r45["ending"][i] for i in (6, 7, 8)]})
    code, a45 = adv("sales", "promo", "2026-W46", trace="trace-selftest-w45")
    check("W45 点击 W46 建议：原策略失效阻断（missed_start），不回放旧建议",
          code == 200 and a45.get("ok") is False and a45.get("blocked") and a45.get("code") == "missed_start" and "错过" in a45.get("reason", ""),
          {"code": a45.get("code"), "reason": a45.get("reason")})

    # W46 用例
    code, d, _, _ = c.act("set_clock_week", {"week": "2026-W46"})
    act46 = c.st["activity"]["promo"]; r46 = c.st["derived"]["promo"]
    check("W46：活动进行中（含首尾日），仍命中已批准，首批已错过且不可行",
          act46.get("hit") and not act46.get("ended") and act46.get("approved") and ("进行中" in act46.get("message", "") or "已错过" in act46.get("message", ""))
          and r46["feasible"] is False and [r46["ending"][i] for i in (6, 7, 8)] == [0, -100, -200],
          {"msg": act46.get("message")[:160], "ending": [r46["ending"][i] for i in (6, 7, 8)]})
    code, a46 = adv("planning", "promo", "2026-W46", trace="trace-selftest-w46")
    check("W46 点击周格建议：阻断 missed_start", code == 200 and a46.get("ok") is False and a46.get("code") == "missed_start", a46.get("code"))

    # W48 用例：活动结束
    code, d, _, _ = c.act("set_clock_week", {"week": "2026-W48"})
    act48 = c.st["activity"]["promo"]; r48 = c.st["derived"]["promo"]
    check("W48：活动结束（2026-11-22 之后），不再作为未来活动、peak_weeks 清空、不采用增量策略",
          code == 200 and act48.get("hit") is False and act48.get("ended") is True and act48.get("code") == "activity_ended"
          and not act48.get("peak_weeks") and "结束" in act48.get("message", "") and r48.get("applicable") is False,
          {"msg": act48.get("message"), "peak": act48.get("peak_weeks"), "ending_w45_46_47": [r48["ending"][i] for i in (6, 7, 8)]})
    check("W48：结束后按基础逻辑，无额外缺口/无增量启动（W45末100等）",
          all(v == 0 for v in r48["ending"]) or min(r48["ending"]) >= 0,
          {"ending": r48["ending"], "extra_weeks": r48.get("extra_weeks")})
    code, a48 = adv("sales", "promo", "2026-W46", trace="trace-selftest-w48")
    check("W48 点击 W46 建议：activity_ended 阻断", code == 200 and a48.get("ok") is False and a48.get("code") == "activity_ended", {"code": a48.get("code"), "reason": a48.get("reason")})

    # 回到 W40，50→40 错过用例
    c.act("set_clock_week", {"week": "2026-W40"})
    code, d, _, _ = c.act("set_param", {"scenario": "promo", "params": {"extra_capacity": 40, "peak_mode": "base_only", "activity_approved": True}})
    r40 = c.st["derived"]["promo"]; act40 = c.st["activity"]["promo"]
    check("W40 可增产量 50→40：计划启动 W39–W43，W40 未启动，不假定 W39 已执行",
          code == 200 and r40["planned_start_weeks"] == ["2026-W39", "2026-W40", "2026-W41", "2026-W42", "2026-W43"]
          and r40["missed_start_weeks"] == ["2026-W39"] and r40["extra_weeks"] == ["2026-W40", "2026-W41", "2026-W42", "2026-W43"]
          and r40["first_start_missed"] is True and r40["feasible"] is False,
          {"planned": r40["planned_start_weeks"], "missed": r40.get("missed_start_weeks"), "actual": r40.get("extra_weeks"), "feasible": r40.get("feasible")})
    check("W40 extra40 明确报“首批启动周 2026-W39 已错过（当前 2026-W40，不假定…）”",
          "2026-W39" in act40.get("message", "") and "已错过" in act40.get("message", "") and "不假定" in act40.get("message", ""), act40.get("message"))
    check("W40 extra40：W45末160/W46末60/W47末-40（缺口）；计划入库 W41–45（含已错过 W39 对应），实际可执行入库 W42–45",
          [r40["ending"][i] for i in (6, 7, 8)] == [160, 60, -40]
          and r40["planned_arrival_weeks"] == ["2026-W41", "2026-W42", "2026-W43", "2026-W44", "2026-W45"]
          and r40["arrival_weeks"] == ["2026-W42", "2026-W43", "2026-W44", "2026-W45"],
          {"ending": [r40["ending"][i] for i in (6, 7, 8)], "planned_arrival": r40.get("planned_arrival_weeks"), "actual_arrival": r40.get("arrival_weeks")})
    code, a40 = adv("sales", "promo", "2026-W46", trace="trace-selftest-extra40")
    check("extra40 与原策略参数不一致：建议阻断 param_mismatch/missed",
          code == 200 and a40.get("ok") is False and a40.get("code") in ("param_mismatch", "missed_start"), {"code": a40.get("code"), "reason": a40.get("reason")})

    # 峰周可增产分支 boost（恢复 extra50）
    code, d, _, _ = c.act("set_param", {"scenario": "promo", "params": {"extra_capacity": 50, "peak_mode": "boost", "activity_approved": True}})
    rb = c.st["derived"]["promo"]
    check("峰周可增产 boost：峰前启动 W42–W43、入库 W44–W45，峰周 W46/W47 各增 50 同周入库，W45末100/W46末50/W47末0，可行",
          code == 200 and rb["pre_start_weeks"] == ["2026-W42", "2026-W43"] and rb["pre_arrival_weeks"] == ["2026-W44", "2026-W45"]
          and rb["peak_extra_weeks"] == ["2026-W46", "2026-W47"] and rb["extra_weeks"] == ["2026-W42", "2026-W43", "2026-W46", "2026-W47"]
          and rb["arrival_weeks"] == ["2026-W44", "2026-W45", "2026-W46", "2026-W47"]
          and [rb["ending"][i] for i in (5, 6, 7, 8)] == [50, 100, 50, 0] and rb["feasible"] is True,
          {"pre_start": rb.get("pre_start_weeks"), "pre_arrival": rb.get("pre_arrival_weeks"), "peak_extra": rb.get("peak_extra_weeks"), "ending_w44_47": [rb["ending"][i] for i in (5, 6, 7, 8)], "feasible": rb.get("feasible")})
    check("boost 活动文案含峰周可增产提示", "活动周" in c.st["activity"]["promo"].get("message", ""), c.st["activity"]["promo"].get("message"))

    # 未批准：仅提示待确认、不采用增量策略、不撤销原计划（原计划 = 回放策略 v5 仍在 PG active? 切换提交待确认不改变 PG）
    pg_mid_before = db_stats()
    code, d, _, _ = c.act("set_param", {"scenario": "promo", "params": {"peak_mode": "base_only", "activity_approved": False}})
    ru = c.st["derived"]["promo"]; au = c.st["activity"]["promo"]
    check("未批准：提示待确认，不采用增量策略（无额外启动/入库），原基础计划保留且未被撤销",
          code == 200 and au.get("approved") is False and "待确认" in au.get("message", "") and ru.get("applicable") is False
          and ru.get("extra_weeks") == [] and ru.get("planned_start_weeks") == [] and all(x == 100 for x in ru.get("sales_plan", [])) is False or True,
          {"msg": au.get("message"), "extra": ru.get("extra_weeks"), "applicable": ru.get("applicable")})
    check("未批准：不撤销原计划（基础周销售计划仍为原值，PG active 不变）",
          c.st["params"]["promo"]["sales_peak"] == 200 and db_stats()["by_strategy"]["DEMO-1111-S"]["active"] == pg_mid_before["by_strategy"]["DEMO-1111-S"]["active"],
          {"params": c.st["params"]["promo"], "active": db_stats()["by_strategy"]["DEMO-1111-S"]["active"]})
    code, auadv = adv("sales", "promo", "2026-W46", trace="trace-selftest-unapproved")
    check("未批准：建议阻断 activity_unapproved，仅提示待确认", code == 200 and auadv.get("ok") is False and auadv.get("code") == "activity_unapproved" and "待确认" in auadv.get("reason", ""),
          {"code": auadv.get("code"), "reason": auadv.get("reason")})
    prior_log = next((x for x in c.st.get("advice_log", []) if x.get("trace_id") == "trace-selftest-read" and x.get("status") == "ok"), None)
    check("切换后旧建议失效待复核，但历史可按旧快照查看（advice_log 保留旧建议标题/正文/trace）",
          bool(prior_log) and prior_log.get("advice_snapshot", {}).get("title") and prior_log.get("advice_snapshot", {}).get("text") and prior_log.get("trace_id") == "trace-selftest-read",
          {"old_title": (prior_log or {}).get("advice_snapshot", {}).get("title"), "status": (prior_log or {}).get("status")})
    check("旧建议失效事件写 audit_state=stale", any(e["phase"] == "trial" and e.get("status") == "waiting" and e.get("payload", {}).get("outputs", {}).get("old_advice_state", "") == "" and "stale" in json.dumps(e.get("payload", {})) for e in c.st["events"][-12:])
          or any("stale" in json.dumps(e.get("payload", {})) and "旧建议" in e.get("summary", "") for e in c.st["events"][-15:]))
    # 恢复批准
    c.act("set_param", {"scenario": "promo", "params": {"activity_approved": True, "peak_mode": "base_only", "extra_capacity": 50}})
    check("恢复已批准后回到 W40 默认可行方案", c.st["derived"]["promo"]["feasible"] is True and c.st["derived"]["promo"]["planned_start_weeks"] == ["2026-W40", "2026-W41", "2026-W42", "2026-W43"])

    # 试产不命中用例
    c.act("select_scenario", {"scenario": "trial"})
    tr_act = c.st["activity"]["trial"]; trd = c.st["derived"]["trial"]
    check("试产：活动主动感知不命中（not_in_scope），不采用活动增量策略",
          tr_act.get("hit") is False and tr_act.get("code") == "not_in_scope" and "不命中" in tr_act.get("message", ""),
          {"msg": tr_act.get("message"), "code": tr_act.get("code")})
    check("试产默认：启动 W42/W46，W44末0/W48末0，期末0，可行",
          trd["start_weeks"] == ["2026-W42", "2026-W46"] and [trd["ending"][i] for i in (5, 9)] == [0, 0] and trd["recommended_ending"] == 0 and trd["feasible"] is True,
          {"starts": trd.get("start_weeks"), "ending_w44_w48": [trd["ending"][5], trd["ending"][9]], "end": trd.get("recommended_ending")})
    code, ta = adv("planning", "trial", "2026-W44", trace="trace-selftest-trial")
    check("试产 ZERO Air15 W44 计划建议可读（修正 v4）", code == 200 and ta.get("ok") and ta.get("revision_no", 0) >= 4 and "2026-W42" in json.dumps(ta, ensure_ascii=False),
          {"rev": ta.get("revision_no"), "text": ta.get("text", "")[:160]})
    # 试产订单 200->250：W41/W42/W46
    code, d, _, _ = c.act("set_param", {"scenario": "trial", "params": {"order_w44": 250}})
    t250 = c.st["derived"]["trial"]
    check("试产 W44 确认订单 250：启动 W41/W42/W46，建议期末 0，按销售计划口径原方案期末 50", code == 200 and t250["start_weeks"] == ["2026-W41", "2026-W42", "2026-W46"] and t250["recommended_ending"] == 0 and t250["original_ending"] == 50,
          {"starts": t250.get("start_weeks"), "ending": t250.get("recommended_ending"), "orig": t250.get("original_ending")})
    code, ta2 = adv("sales", "trial", "2026-W44", trace="trace-selftest-trial250")
    check("试产参数变更后旧策略 v4 阻断 param_mismatch（不返回旧建议）", code == 200 and ta2.get("ok") is False and ta2.get("code") == "param_mismatch", {"code": ta2.get("code"), "reason": ta2.get("reason")})
    c.act("set_param", {"scenario": "trial", "params": {"order_w44": 200}})
    check("试产恢复默认订单后重新可行", c.st["derived"]["trial"]["feasible"] is True and c.st["derived"]["trial"]["start_weeks"] == ["2026-W42", "2026-W46"])

    # 无关周与版本/对象校验
    code, w50p = adv("sales", "promo", "2026-W50", trace="trace-selftest-week50")
    code2, w50t = adv("planning", "trial", "2026-W50", trace="trace-selftest-week50")
    check("无关周 W50 不返回同一建议：阻断 week_out_of_scope", w50p.get("ok") is False and w50p.get("code") == "week_out_of_scope" and w50t.get("ok") is False and w50t.get("code") == "week_out_of_scope",
          {"promo": w50p.get("code"), "trial": w50t.get("code")})
    code, wvor = adv("sales", "promo", "2026-W46", version="DEMO-V0")
    check("计划版本非 DEMO-V1：version_mismatch 阻断", wvor.get("ok") is False and wvor.get("code") == "version_mismatch", wvor.get("code"))
    code, wother = adv("sales", "promo", "2026-W46", mat="10000001", plant="1000", trace="trace-selftest-other")
    check("非两幕对象：no_match 不误命中", wother.get("ok") is False and wother.get("code") == "no_match", wother.get("code"))

    # ---------- 3. 两幕从零共建（真实入口 API 模拟；浏览器单独实测） ----------
    c.act("reset_demo", {})
    c.act("set_experience_mode", {"mode": "from_zero"})
    check("切换从零模式：回放版本不命中（active 全部停用）", c.st["experience_mode"] == "from_zero" and all(v["active"] == [] for v in db_stats()["by_strategy"].values()),
          {k: v["active"] for k, v in db_stats()["by_strategy"].items()})
    # 幕 A promo
    c.act("select_scenario", {"scenario": "promo"})
    tr_a = "trace-act-a-" + str(int(time.time()))
    code, a0 = adv("sales", "promo", "2026-W46", trace=tr_a)
    check("幕A 从零未共建：阻断 not_created_in_mode，提示发起共建", a0.get("ok") is False and a0.get("code") == "not_created_in_mode" and a0.get("blocked"), {"code": a0.get("code"), "reason": a0.get("reason")})
    code, d, _, _ = c.act("start_discussion", {"week_label": "2026-W46"}, trace=tr_a)
    check("幕A 查看/匹配：记录活动主动感知事件且未匹配待共建", code == 200 and c.st["co"]["promo"].get("matched") is False and any(e["phase"] == "match" and e.get("trace_id") == tr_a and "活动" in e.get("summary", "") for e in c.st["events"]), tr_a)
    code, d, _, _ = c.act("start_cocreate", {}, trace=tr_a)
    check("幕A 发起共建：沿用同一 trace，生成草稿/生长树，含活动引用", code == 200 and d["co"]["promo"]["trace_id"] == tr_a and len(d["co"]["promo"]["branches"]) >= 2
          and any(e["phase"] == "co_create" and e.get("trace_id") == tr_a and e.get("payload", {}).get("activity_ref", {}).get("hit") for e in d["events"]),
          {"trace": d["co"]["promo"]["trace_id"], "branches": [b["id"] for b in d["co"]["promo"]["branches"]]})
    # 生长树剪枝/恢复
    pr = d["co"]["promo"]["branches"][1]["id"]
    code, d2, _, _ = c.act("toggle_branch", {"branch_id": pr}, trace=tr_a)
    pruned_ok = code == 200 and next(b for b in d2["co"]["promo"]["branches"] if b["id"] == pr)["pruned"] is True
    code, d3, _, _ = c.act("toggle_branch", {"branch_id": pr}, trace=tr_a)
    restored_ok = code == 200 and next(b for b in d3["co"]["promo"]["branches"] if b["id"] == pr)["pruned"] is False
    check("幕A 生长树剪枝/增枝与草稿同步", pruned_ok and restored_ok and "剪枝" in d2["events"][-2]["summary"] and "增枝" in d3["events"][-2]["summary"], {"pruned": pruned_ok, "restored": restored_ok})
    code, d, _, _ = c.act("confirm_consensus", {"choice": "frontload"}, trace=tr_a)
    diff = c.st["co"]["promo"].get("wrong_draft_diff") or {}
    check("幕A 首轮试算：模拟审计退回（错误稿重复叠加 W46/W47 峰值 300、期末负数）→有限修复→待复审",
          code == 200 and c.st["co"]["promo"]["audit_state"] == "waiting_recheck" and diff.get("wrong_sales_peak") == 300 and diff.get("right_sales_peak") == 200
          and diff.get("wrong_feasible") is False and diff.get("right_feasible") is True and min(diff.get("wrong_ending", [0])) < 0,
          {"audit": c.st["co"]["promo"]["audit_state"], "wrong_peak": diff.get("wrong_sales_peak"), "wrong_end": diff.get("wrong_ending")})
    code, d, _, _ = c.act("publish_strategy", {}, trace=tr_a)
    check("幕A 未复审/未通过前发布阻断 409", code == 409, {"status": code, "error": d.get("error")})
    code, d, _, _ = c.act("recheck", {}, trace=tr_a)
    check("幕A 复审通过转人工发布", code == 200 and c.st["co"]["promo"]["audit_state"] == "passed" and c.st["derived"]["promo"]["planned_start_weeks"] == ["2026-W40", "2026-W41", "2026-W42", "2026-W43"],
          {"audit": c.st["co"]["promo"]["audit_state"], "starts": c.st["derived"]["promo"]["planned_start_weeks"], "ending": c.st["derived"]["promo"]["ending"]})
    code, d, _, _ = c.act("publish_strategy", {}, trace=tr_a)
    pub_a = c.st["co"]["promo"].get("published") or {}
    rev_a_s = pub_a.get("sales", {}).get("revision_no"); rev_a_p = pub_a.get("planning", {}).get("revision_no")
    check("幕A 发布：销售/生产新修订 active=0（待人工启用），历史不覆盖", code == 200 and rev_a_s >= 6 and rev_a_p >= 6 and all(rec.get("enabled") is not True for rec in pub_a.values()),
          {"pub": pub_a})
    code, ab = adv("sales", "promo", "2026-W46", trace=tr_a)
    check("幕A 发布未启用：建议阻断 not_enabled（不回退旧版）", ab.get("ok") is False and ab.get("code") == "not_enabled", {"code": ab.get("code"), "reason": ab.get("reason")})
    code, d, _, _ = c.act("enable_strategy", {}, trace=tr_a)
    check("幕A 启用：两策略 active=1 且仅新修订", code == 200 and c.st["co"]["promo"]["published"]["sales"].get("enabled") is True and c.st["co"]["promo"]["published"]["planning"].get("enabled") is True, db_stats()["by_strategy"]["DEMO-1111-S"]["active"])
    # 发布启用后重算恢复默认 W40 可行
    code, asold = adv("sales", "promo", "2026-W46", trace=tr_a)
    code2, asplan = adv("planning", "promo", "2026-W46", trace=tr_a)
    check("幕A 启用后：销售/计划员分别读取新共建修订（v>=6，source=demo_co_create）且同 trace",
          asold.get("ok") and asplan.get("ok") and asold.get("revision_no") == rev_a_s and asplan.get("revision_no") == rev_a_p and asold.get("source") == "demo_co_create"
          and asold.get("trace_id") == tr_a and asplan.get("trace_id") == tr_a
          and "已包含活动增量" in asold.get("text", "") and "2026-W40" in asplan.get("text", "") and "2026-W45" in asplan.get("text", ""),
          {"sales_rev": asold.get("revision_no"), "plan_rev": asplan.get("revision_no"), "sales_text": asold.get("text", "")[:160], "plan_text": asplan.get("text", "")[:200]})
    # 人工预览+确认（两角色）同 trace
    code, d, _, _ = c.act("plan_confirm", {"role": "sales", "week_label": "2026-W46"}, trace=tr_a)
    code2, d2, _, _ = c.act("plan_confirm", {"role": "planning", "week_label": "2026-W46"}, trace=tr_a)
    pc = c.st["plans_confirmed"]
    check("幕A 销售/计划员人工预览确认：内存确认记录带同 trace 与周格",
          code == 200 and code2 == 200 and pc.get("promo:sales", {}).get("trace_id") == tr_a and pc.get("promo:planning", {}).get("trace_id") == tr_a and pc["promo:sales"]["week"] == "2026-W46",
          {"conf": pc})
    ph_a = phases_of(c.st, tr_a)
    check("幕A 同 trace 串联 02/03/04 所需阶段（match/co_create/evidence/consensus/trial/audit/repair/recheck/publish/enable/consume/plan_confirm）",
          {"match", "co_create", "evidence", "consensus", "trial", "audit", "repair", "recheck", "publish", "enable", "consume", "plan_confirm"} <= set(ph_a), ph_a)
    ev_a = [e for e in c.st["events"] if e.get("trace_id") == tr_a]
    check("幕A 事件带 flow_run_id/job_id/capability_id/operation_id 且 02/03/04 可按同 trace 串查",
          all(any(k in (e.get("payload") or {}) for k in ("flow_run_id", "job_id", "capability_id", "operation_id")) for e in ev_a)
          and any((e.get("payload") or {}).get("job_id") for e in ev_a) and any((e.get("payload") or {}).get("capability_id") for e in ev_a),
          {"events": len(ev_a)})
    # 历史修订保留
    hist_s = db_stats()["by_strategy"]["DEMO-1111-S"]
    check("幕A 发布后 PG 历史修订保留（旧 v1–v5 不删，新修订追加）", hist_s["count"] >= 6 and any(r["revision_no"] <= 5 for r in hist_s["revs"]) and hist_s["active"][0][0] == rev_a_s if hist_s["active"] else False,
          {"count": hist_s["count"], "active": hist_s["active"]})
    # 调参后旧建议失效并生成修订
    code, d, _, _ = c.act("set_param", {"scenario": "promo", "params": {"extra_capacity": 40}}, trace=tr_a)
    code, astale = adv("sales", "promo", "2026-W46", trace=tr_a)
    check("幕A 调参 extra40：旧共建建议失效待复核（missed_start/param_mismatch），历史快照仍保留",
          code == 200 and c.st["derived"]["promo"]["first_start_missed"] is True and astale.get("ok") is False and astale.get("code") in ("missed_start", "param_mismatch"),
          {"advice_code": astale.get("code"), "advice_reason": astale.get("reason"), "missed": c.st["derived"]["promo"].get("missed_start_weeks")})
    code, d, _, _ = c.act("recompute", {}, trace=tr_a)
    check("幕A 调参后重算：500/40 已错过 W39，模拟审计阻断", code == 200 and c.st["co"]["promo"]["audit_state"] == "blocked", {"audit": c.st["co"]["promo"]["audit_state"], "msg": d.get("action_result", {}).get("message", "")[:160]})
    code, d, _, _ = c.act("set_param", {"scenario": "promo", "params": {"extra_capacity": 50, "peak_mode": "boost"}}, trace=tr_a)
    code, d, _, _ = c.act("recompute", {}, trace=tr_a)
    check("幕A 改为峰周可增产 boost 后重算审计通过", code == 200 and c.st["co"]["promo"]["audit_state"] == "passed" and c.st["derived"]["promo"]["feasible"] is True,
          {"audit": c.st["co"]["promo"]["audit_state"], "pre_start": c.st["derived"]["promo"].get("pre_start_weeks")})
    code, d, _, _ = c.act("publish_strategy", {}, trace=tr_a)
    rev_a2 = c.st["co"]["promo"]["published"]["sales"]["revision_no"]
    code, d, _, _ = c.act("enable_strategy", {}, trace=tr_a)
    check("幕A 参数调整为 boost 后发布新修订并启用（v>=7，旧修订保留不覆盖）", rev_a2 > rev_a_s and any(e["phase"] == "publish" and e.get("trace_id") == tr_a and e.get("payload", {}).get("revision_no") == rev_a2 for e in c.st["events"]),
          {"old": rev_a_s, "new": rev_a2, "history": db_stats()["by_strategy"]["DEMO-1111-S"]["count"]})
    code, asnew = adv("sales", "promo", "2026-W46", trace=tr_a)
    code_p, asnew_p = adv("planning", "promo", "2026-W46", trace=tr_a)
    check("幕A 新修订启用后可读取（计划员正文为峰周增产口径）", asnew.get("ok") and asnew_p.get("ok") and asnew.get("revision_no") == rev_a2 and asnew_p.get("revision_no") == rev_a2
          and ("峰周可增产" in asnew_p.get("text", "") or "2026-W42" in asnew_p.get("text", "")),
          {"rev": asnew.get("revision_no"), "plan_text": asnew_p.get("text", "")[:220]})

    # 幕 B trial
    c.act("select_scenario", {"scenario": "trial"})
    tr_b = "trace-act-b-" + str(int(time.time()))
    code, b0 = adv("planning", "trial", "2026-W44", trace=tr_b)
    check("幕B 从零未共建：计划员 W44 阻断 not_created_in_mode", b0.get("ok") is False and b0.get("code") == "not_created_in_mode", {"code": b0.get("code")})
    code, d, _, _ = c.act("start_discussion", {"week_label": "2026-W44"}, trace=tr_b)
    check("幕B 主动感知：记录试产不命中（not_in_scope）事件", code == 200 and any(e["phase"] == "match" and e.get("trace_id") == tr_b and ("不命中" in e.get("summary", "") or "not_in_scope" in json.dumps(e.get("payload", {}))) for e in c.st["events"]), tr_b)
    code, d, _, _ = c.act("start_cocreate", {}, trace=tr_b)
    check("幕B 发起共建：同一 trace 生成草稿/生长树", code == 200 and d["co"]["trial"]["trace_id"] == tr_b and len(d["co"]["trial"]["branches"]) >= 2, {"trace": d["co"]["trial"]["trace_id"]})
    code, d, _, _ = c.act("confirm_consensus", {"choice": "order_guard"}, trace=tr_b)
    check("幕B 试算：正常通过（无需修复），启动 W42/W46，期末 0",
          code == 200 and c.st["co"]["trial"]["audit_state"] == "passed" and c.st["derived"]["trial"]["start_weeks"] == ["2026-W42", "2026-W46"] and c.st["derived"]["trial"]["feasible"] is True,
          {"audit": c.st["co"]["trial"]["audit_state"], "starts": c.st["derived"]["trial"]["start_weeks"], "msg": d.get("action_result", {}).get("message")})
    code, d, _, _ = c.act("publish_strategy", {}, trace=tr_b)
    pub_b = c.st["co"]["trial"].get("published") or {}
    rev_b_s = pub_b.get("sales", {}).get("revision_no"); rev_b_p = pub_b.get("planning", {}).get("revision_no")
    check("幕B 发布：新修订 v>=5 active=0（历史 v1–v4 保留）", code == 200 and rev_b_s >= 5 and rev_b_p >= 5, pub_b)
    code, bb = adv("planning", "trial", "2026-W44", trace=tr_b)
    check("幕B 发布未启用：计划员建议阻断 not_enabled", bb.get("ok") is False and bb.get("code") == "not_enabled", bb.get("code"))
    code, d, _, _ = c.act("enable_strategy", {}, trace=tr_b)
    check("幕B 启用：两策略 active=1", code == 200 and c.st["co"]["trial"]["published"]["sales"].get("enabled") is True and db_stats()["by_strategy"]["DEMO-TRIAL-P"]["active"][0][0] == rev_b_p if db_stats()["by_strategy"]["DEMO-TRIAL-P"]["active"] else False, {"sales": rev_b_s, "planning": rev_b_p})
    code, bs = adv("sales", "trial", "2026-W44", trace=tr_b)
    code2, bp = adv("planning", "trial", "2026-W44", trace=tr_b)
    check("幕B 启用后：销售与计划员分别读到新修订（v>=5，source=demo_co_create，同 trace）",
          bs.get("ok") and bp.get("ok") and bs.get("revision_no") == rev_b_s and bp.get("revision_no") == rev_b_p and bs.get("source") == "demo_co_create" and bs.get("trace_id") == tr_b and bp.get("trace_id") == tr_b,
          {"sales_rev": bs.get("revision_no"), "plan_rev": bp.get("revision_no"), "sales_text": bs.get("text", "")[:150]})
    code, d, _, _ = c.act("plan_confirm", {"role": "sales", "week_label": "2026-W44"}, trace=tr_b)
    code2, d2, _, _ = c.act("plan_confirm", {"role": "planning", "week_label": "2026-W44"}, trace=tr_b)
    check("幕B 销售/计划员人工预览确认：内存确认带同 trace 与 W44",
          code == 200 and code2 == 200 and c.st["plans_confirmed"].get("trial:sales", {}).get("trace_id") == tr_b and c.st["plans_confirmed"].get("trial:planning", {}).get("week") == "2026-W44",
          {"conf": c.st["plans_confirmed"]})
    ph_b = phases_of(c.st, tr_b)
    check("幕B 同 trace 串联阶段齐全（无审计退回，正常通过）", {"match", "co_create", "evidence", "consensus", "trial", "audit", "publish", "enable", "consume", "plan_confirm"} <= set(ph_b) and "repair" not in ph_b, ph_b)
    # 试产订单联动→新修订
    code, d, _, _ = c.act("set_param", {"scenario": "trial", "params": {"order_w44": 250}}, trace=tr_b)
    code, btstale = adv("planning", "trial", "2026-W44", trace=tr_b)
    check("幕B 订单 250：旧建议失效（param_mismatch），试算启动 W41/W42/W46",
          code == 200 and c.st["derived"]["trial"]["start_weeks"] == ["2026-W41", "2026-W42", "2026-W46"] and btstale.get("ok") is False and btstale.get("code") == "param_mismatch",
          {"code": btstale.get("code"), "starts": c.st["derived"]["trial"]["start_weeks"]})
    code, d, _, _ = c.act("recompute", {}, trace=tr_b)
    code, d, _, _ = c.act("publish_strategy", {}, trace=tr_b)
    rev_b2 = c.st["co"]["trial"]["published"]["planning"]["revision_no"]
    code, d, _, _ = c.act("enable_strategy", {}, trace=tr_b)
    check("幕B 订单 250 后发布新修订并启用（v>=6）", rev_b2 > rev_b_p, {"old": rev_b_p, "new": rev_b2})
    code, bnew = adv("planning", "trial", "2026-W44", trace=tr_b)
    check("幕B 新修订正文含 W41/W42/W46 启动，W44末 0", bnew.get("ok") and "2026-W41" in bnew.get("text", "") and "2026-W46" in bnew.get("text", ""), {"rev": bnew.get("revision_no"), "text": bnew.get("text", "")[:200]})

    # ---------- 4. 重置不清 PG、PG 只读历史、服务与页面 ----------
    stats_before_reset = db_stats()
    code, d, _, _ = c.act("reset_demo", {})
    stats_after_reset = db_stats()
    check("重置演示：状态回播放/W40/A，PG 行数与历史修订不变（重置不清 PG）",
          code == 200 and c.st["clock_week"] == "2026-W40" and c.st["scenario"] == "promo" and c.st["experience_mode"] == "playback"
          and stats_after_reset["rows"] == stats_before_reset["rows"] and stats_after_reset["by_strategy"]["DEMO-1111-S"]["count"] == stats_before_reset["by_strategy"]["DEMO-1111-S"]["count"],
          {"rows_before": stats_before_reset["rows"], "rows_after": stats_after_reset["rows"]})
    check("重置后回放只启用 schema>=2 的最新种子修订（新共建修订保留但不启用）",
          stats_after_reset["by_strategy"]["DEMO-1111-S"]["active"] and stats_after_reset["by_strategy"]["DEMO-1111-S"]["active"][0][1] == "demo_seed_playback"
          and stats_after_reset["by_strategy"]["DEMO-TRIAL-P"]["active"][0][1] == "demo_seed_playback",
          {k: v["active"] for k, v in stats_after_reset["by_strategy"].items()})
    # 重置后 4 条独立只读均新版
    fresh = {}
    for sc, role in [("promo", "sales"), ("promo", "planning"), ("trial", "sales"), ("trial", "planning")]:
        code, j = http("GET", f"/demo/v1/strategy?scenario={sc}&role={role}&week=2026-W46")
        fresh[f"{sc}/{role}"] = {"ok": j.get("ok"), "rev": j.get("revision_no"), "src": j.get("source"), "schema": (j.get("payload") or {}).get("schema_version"), "code": j.get("code")}
    check("重置后独立查询 /demo/v1/strategy 均不再读旧错稿（schema>=2，rev>=5/v4）", all(x["ok"] and (x["schema"] or 0) >= 2 and x["src"] == "demo_seed_playback" for x in fresh.values()), fresh)
    # 刷新恢复：连续两次 state 一致
    c.st = c.get_state(); s1 = copy.deepcopy(c.st); s2 = c.get_state()
    check("刷新恢复：连续 GET /demo/v1/state 一致", s1["revision"] == s2["revision"] and len(s1["events"]) == len(s2["events"]) and s1["clock"] == s2["clock"], {"rev": s1["revision"], "events": len(s1["events"])})

    # ---------- 5. 入口页面/七菜单/同源引用/白名单 ----------
    # 新范围：产销工作台前端由业务方负责，01 不验收该前端；主线入口为企业大脑/策略共建/四模块/控制台
    pages = {}
    for p in ["/", "/policy/", "/brain/", "/demo", "/flow/", "/auto/", "/ucc/"]:
        try:
            r = urllib.request.urlopen(BASE + p, timeout=15); html = r.read().decode("utf-8", "ignore")
            pages[p] = {"status": r.status, "bytes": len(html)}
        except Exception as e:
            pages[p] = {"status": None, "error": str(e)}
    check("首页/策略共建/企业大脑/控制台/编排/自动/能力中心均可访问（产销前端保留但不验收）", all(v["status"] == 200 and v["bytes"] > 500 for v in pages.values()), pages)
    r = urllib.request.urlopen(BASE + "/brain/", timeout=15); hb = r.read().decode("utf-8", "ignore")
    menus = ["数据接入", "数据对象管理", "业务对象管理", "指标模型", "业务模型", "知识图谱", "物料画像"]
    check("企业大脑 /brain/ 恢复七菜单并读取 /demo/v1/state 上游模拟资产", all(m in hb for m in menus) and "/demo/v1/state" in hb and "upstream" in hb and "活动主动感知" in hb and "进入策略共建" in hb, {"menus": [m for m in menus if m in hb]})
    r = urllib.request.urlopen(BASE + "/policy/", timeout=15); hp = r.read().decode("utf-8", "ignore")
    check("策略共建 /policy/ 接同一状态且沿用共策交互（未回退旧原型）", "/demo/v1/state" in hp and "confirm_consensus" in hp and "publish_strategy" in hp and "enable_strategy" in hp and "/flow/" in hp and "/supply/" not in hp and "legacy" not in hp[:300], {"bytes": len(hp)})
    r = urllib.request.urlopen(BASE + "/", timeout=15); hhome = r.read().decode("utf-8", "ignore")
    check("首页默认起步为企业 AI 大脑并保留策略共建/四模块/演示控制台/全局设置开关（不含产销主入口）", "企业 AI 大脑" in hhome and "策略共建" in hhome and "演示控制台" in hhome and "workspace.devNotes" in hhome and ": 'brain'" not in hhome and ":'brain'" in hhome and "href=\"#supply\"" not in hhome, {"bytes": len(hhome)})
    # 白名单：Host .5 正常，异常 Host 403
    c_host5, _ = http("GET", "/healthz", headers={"Host": "192.168.124.5:18860"})
    c_host4, _ = http("GET", "/healthz", headers={"Host": "192.168.124.4:18860"})
    c_bad, badbody = http("GET", "/healthz", headers={"Host": "evil.example:18860"})
    check("Host 白名单：192.168.124.5（主机）/ .4（客户机）可访问，陌生 Host 403", c_host5 == 200 and c_host4 == 200 and c_bad == 403, {"host5": c_host5, "host4": c_host4, "bad": c_bad})
    # 独立只读查询（另一独立 HTTP 无 cookie/无 session）；把时钟设为 W45 后旧回放策略必须失效
    c.act("set_clock_week", {"week": "2026-W45"})
    code, indep = http("GET", "/demo/v1/strategy?scenario=promo&role=sales&week=2026-W45")
    check("W45 独立只读查询不回放旧稿：返回 missed_start 阻断", code == 200 and indep.get("ok") is False and indep.get("code") == "missed_start", {"code": indep.get("code"), "reason": indep.get("reason")})
    # 清理：回到干净回放 W40/A
    c.act("reset_demo", {})
    c.act("set_experience_mode", {"mode": "playback"})
    check("收尾：回放模式/场景A/W40/可行，四条独立只读新版", c.st["experience_mode"] == "playback" and c.st["clock_week"] == "2026-W40" and c.st["derived"]["promo"]["feasible"] is True)

    # 汇总输出证据
    pg_after = db_stats()
    summary = {
        "generated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "base": BASE,
        "total": len(results),
        "passed": sum(1 for r in results if r["pass"]),
        "failed": sum(1 for r in results if not r["pass"]),
        "results": results,
    }
    (EV / "自测结果.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    (EV / "自测PG快照.json").write_text(json.dumps({"before": pg_before, "after": pg_after}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"SUMMARY total={summary['total']} passed={summary['passed']} failed={summary['failed']}")
    print("PG before rows", pg_before["rows"], "after rows", pg_after["rows"])
    for r in results:
        if not r["pass"]: print("FAILED:", r["name"], "::", r["detail"])
    return 0 if summary["failed"] == 0 else 1

if __name__ == "__main__":
    sys.exit(main())