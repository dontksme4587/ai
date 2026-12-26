# -*- coding: utf-8 -*-
"""产销演示 v1.0 · 领域种子、两幕计算、内存事件流水与动作。仅模拟，无真实模型/外部调用。"""
import copy
import datetime as dt
import json
import math
import threading
import uuid
from collections import OrderedDict
from pathlib import Path

import pg_store

HORIZON_START = dt.date(2026, 9, 21)  # 2026-W39 周一
WEEKS = [f"2026-W{i}" for i in range(39, 51)]  # W39–W50
WEEK_START = [(HORIZON_START + dt.timedelta(days=7 * i)).isoformat() for i in range(len(WEEKS))]
WEEK_END = [(HORIZON_START + dt.timedelta(days=7 * i + 6)).isoformat() for i in range(len(WEEKS))]
CLOCK_DEFAULT = "2026-09-28T10:00:00+08:00"  # 统一演示时钟：W40 周一（模拟日期，非电脑当天）
SESSION_ID = "demo-supply-0001"
SCHEMA_VERSION = 2
TARGET_WEEK = {"promo": "2026-W46", "trial": "2026-W44"}
ACTIVITY_SAMPLE_PATH = __import__("pathlib").Path(__file__).resolve().parent.parent / "种子" / "活动样本.json"
SCENARIOS = {
    "promo": {"label": "A 双十一促销备料", "product": "ZERO 18", "material": "10000003", "plant": "1200", "plant_name": "工厂 1200", "vendor": "20000003", "vendor_name": "OEM合作工厂C",
              "strategy_ids": {"sales": "DEMO-1111-S", "planning": "DEMO-1111-P"}},
    "trial": {"label": "B 新品试产", "product": "ZERO Air 15", "material": "10000005", "plant": "1100", "plant_name": "工厂 1100", "vendor": "20000003", "vendor_name": "OEM合作工厂C",
              "strategy_ids": {"sales": "DEMO-TRIAL-S", "planning": "DEMO-TRIAL-P"}},
}
DEFAULT_PARAMS = {
    "promo": {"activity_approved": True, "extra_capacity": 50, "peak_mode": "base_only", "sales_peak": 200,
              "capacity_per_week": 150, "lead_weeks": 2, "base_weekly": 100},
    "trial": {"order_w44": 200, "order_w48": 100, "opening_usable": True, "trial_by_order": True,
              "capacity_per_week": 100, "lead_weeks": 2, "opening_stock": 100},
}
LOCK = threading.RLock()
STATE = {}


def iso_now(clock):
    return clock


def new_co(scenario):
    if scenario == "promo":
        return {"started": False, "trace_id": None, "branches": [
            {"id": "frontload", "title": "全额前置（峰值周仅保留常规供给）", "desc": "峰值周只允许常规供给：W40–W43 分批启动，提前期 2 周，W42–W45 入库，峰前备齐 200 台（W45 末 200、W46 末 100、W47 末 0）", "selected": True, "pruned": False},
            {"id": "peak_boost", "title": "峰周增产（活动周也可生产）", "desc": "活动周 W46/W47 各增产 50 台同周入库；峰前只需备 100 台：W42–W43 启动、W44–W45 入库各 50 台，W45 末 100、W46 末 50、W47 末 0", "selected": False, "pruned": False}],
            "confirmed": False, "trial_done": False, "audit_state": "none", "repaired": False,
            "draft_version": None, "published": {"sales": None, "planning": None},
            "consensus_choice": "frontload", "wrong_draft_diff": None, "custom_draft": ""}
    return {"started": False, "trace_id": None, "branches": [
            {"id": "order_guard", "title": "按确认订单保障（不按销售计划排产）", "desc": "先耗合格期初100台，W44/W48按订单分批", "selected": True, "pruned": False},
            {"id": "plan_follow", "title": "按销售计划生产", "desc": "试产按计划1100台，可能形成积压", "selected": False, "pruned": False}],
            "confirmed": False, "trial_done": False, "audit_state": "none", "repaired": False,
            "draft_version": None, "published": {"sales": None, "planning": None},
            "consensus_choice": "order_guard", "wrong_draft_diff": None, "custom_draft": ""}


def initial_events():
    ev = []
    for sc in ("promo", "trial"):
        cfg = SCENARIOS[sc]
        ev.append({
            "event_id": f"evt-init-{sc}", "scenario": sc, "trace_id": f"trace-graph-demo-v1-{sc}",
            "phase": "graph", "status": "succeeded", "at": CLOCK_DEFAULT,
            "summary": f"演示预置：模型 v1 发布后生成图谱快照（{cfg['product']}，模拟）",
            "payload": {"material": cfg["material"], "plant": cfg["plant"], "vendor": cfg["vendor"],
                        "plan_version": "demo-v1", "flow_run_id": "flow-graph-demo-v1", "step_id": f"step-graph-{sc}",
                        "job_id": f"job-graph-{sc}", "capability_id": "cap-graph-build", "instance_id": "inst-graph-1",
                        "receipt_id": f"rcpt-graph-{sc}", "simulated": True},
        })
    ev.sort(key=lambda e: e["at"])
    for i, e in enumerate(ev, 1):
        e["seq"] = i
    return ev


def init_state():
    st = {"session_id": SESSION_ID, "revision": 1, "clock": CLOCK_DEFAULT, "clock_week": "2026-W40",
          "scenario": "promo", "experience_mode": "playback",
          "params": copy.deepcopy(DEFAULT_PARAMS), "co": {"promo": new_co("promo"), "trial": new_co("trial")},
          "events": initial_events(), "operations": {}, "plans_confirmed": {}, "advice_log": [],
          "monitor": {"weeks": [], "last_eval": None}}
    return st


def reset_all(keep_revision=None):
    global STATE
    old_rev = STATE.get("revision", 0) if STATE else 0
    prev_mode = "playback"
    STATE = init_state()
    STATE["experience_mode"] = prev_mode
    STATE["revision"] = (keep_revision if keep_revision is not None else old_rev) + 1
    try:
        pg_store.activate_for_mode(prev_mode, STATE["clock"])
    except Exception:
        pass


# ---------- 活动主动感知（05 增补，按日期/物料/审批联动，不依赖固定下标） ----------
def _load_activity_sample():
    try:
        return json.loads(ACTIVITY_SAMPLE_PATH.read_text(encoding="utf-8"))
    except Exception:
        return {"simulated": True, "as_of": "2026-09-28", "marketing_events_ztt": [], "event_materials_ztt": []}


ACTIVITY_SAMPLE = _load_activity_sample()


def clock_week_of(clock_str):
    try:
        d = dt.date.fromisoformat(str(clock_str)[:10])
    except Exception:
        d = dt.date(2026, 9, 28)
    for i, ws in enumerate(WEEK_START):
        if dt.date.fromisoformat(ws) <= d <= dt.date.fromisoformat(WEEK_END[i]):
            return WEEKS[i]
    if d < dt.date.fromisoformat(WEEK_START[0]):
        return WEEKS[0]
    return WEEKS[-1]


def event_peak_weeks():
    """按周一到周日与活动起止日交集（含首尾日）推导峰值周；不依赖固定下标。"""
    ev = (ACTIVITY_SAMPLE.get("marketing_events_ztt") or [{}])[0]
    try:
        ev_start = dt.date.fromisoformat(ev.get("start_date", ""))
        ev_end = dt.date.fromisoformat(ev.get("end_date", ""))
    except Exception:
        return []
    out = []
    for i, w in enumerate(WEEKS):
        ws = dt.date.fromisoformat(WEEK_START[i])
        we = dt.date.fromisoformat(WEEK_END[i])
        if ws <= ev_end and we >= ev_start:  # 含首尾日交集
            out.append(w)
    return out


def activity_meta(sc, st, p=None):
    """统一活动识别：物料/工厂/OEM + 日期 + 审批；试产不命中；活动结束不再作为未来活动。"""
    cfg = SCENARIOS[sc]
    ev = (ACTIVITY_SAMPLE.get("marketing_events_ztt") or [{}])[0]
    ems = ACTIVITY_SAMPLE.get("event_materials_ztt") or []
    match = next((m for m in ems if m.get("event_id") == ev.get("event_id") and str(m.get("material")) == cfg["material"]
                  and str(m.get("plant")) == cfg["plant"] and str(m.get("vendor")) == cfg["vendor"]), None)
    sim_date = dt.date.fromisoformat(st["clock"][:10])
    peak_weeks = event_peak_weeks()
    base = {"event_id": ev.get("event_id"), "event_name": ev.get("event_name"), "start_date": ev.get("start_date"),
            "end_date": ev.get("end_date"), "grade": ev.get("grade"), "peak_weeks": peak_weeks,
            "target_qty": (match or {}).get("target_qty"), "target_note": "活动目标为空：峰值只来自周计划，不重复叠加",
            "position": (match or {}).get("position"), "channel": (match or {}).get("channel"),
            "material": cfg["material"], "product": cfg["product"], "simulated": True, "as_of": ACTIVITY_SAMPLE.get("as_of")}
    if match is None:
        base.update({"hit": False, "ended": False, "applicable": False, "approved": False, "temporal": "not_in_scope",
                     "code": "not_in_scope", "status_label": "不命中",
                     "message": f"{cfg['product']}（{cfg['material']}）不在该活动参与物料中，试产不命中活动增量策略，不采用活动备货。"})
        return base
    base["position"] = match.get("position")
    if sim_date > dt.date.fromisoformat(ev["end_date"]):
        base.update({"hit": False, "ended": True, "applicable": False, "approved": False, "temporal": "ended",
                     "code": "activity_ended", "status_label": "已结束",
                     "message": f"{ev['event_name']} 已于 {ev['end_date']} 结束，不再作为未来活动；不生成新增备货建议，历史计划仅作回看。"})
        return base
    approved = (ev.get("status") == "已批准") and bool((p or st["params"]["promo"]).get("activity_approved", True))
    ongoing = dt.date.fromisoformat(ev["start_date"]) <= sim_date <= dt.date.fromisoformat(ev["end_date"])
    days_to_start = (dt.date.fromisoformat(ev["start_date"]) - sim_date).days
    base.update({"hit": True, "ended": False, "applicable": approved, "approved": approved,
                 "event_base_status": ev.get("status"), "temporal": "ongoing" if ongoing else "upcoming",
                 "days_to_start": days_to_start, "code": "matched" if approved else "activity_unapproved",
                 "status_label": "已批准" if approved else "未批准（待确认）", "target_qty": None})
    return base


def _promo_schedule(p, st, act, peak_weeks):
    """按峰前入库窗口倒排并减生产提前期；只执行当前周及以后启动，不假定已错过周已执行。"""
    nw = len(WEEKS)
    base = p["base_weekly"]
    cap = p["capacity_per_week"]
    lead = p["lead_weeks"]
    peak_idx = sorted(WEEKS.index(w) for w in peak_weeks if w in WEEKS)
    sales = [base] * nw
    for i in peak_idx:
        sales[i] = p["sales_peak"]
    extra_needed = sum(max(0, sales[i] - base) for i in range(nw))
    max_extra = max(0, cap - base)
    weekly_extra = min(max(0, int(p["extra_capacity"])), max_extra)
    clock_idx = WEEKS.index(st.get("clock_week") or clock_week_of(st["clock"]))
    applicable = bool(act.get("applicable") and peak_idx)
    planned_pre, planned_peak, planned_arr = [], [], []
    n = pre_n = 0
    pre_need = extra_needed
    peak_extra_total = 0
    if applicable and extra_needed > 0 and weekly_extra > 0:
        first_peak = peak_idx[0]
        last_pre = first_peak - 1
        if p["peak_mode"] == "boost":
            peak_extra_total = weekly_extra * len(peak_idx)
            pre_need = max(0, extra_needed - peak_extra_total)
            pre_n = math.ceil(pre_need / weekly_extra) if pre_need > 0 else 0
            planned_peak = list(peak_idx)
        else:
            pre_need = extra_needed
            pre_n = math.ceil(extra_needed / weekly_extra)
        if pre_n > 0 and last_pre >= 0:
            planned_arr = [last_pre - (pre_n - 1 - k) for k in range(pre_n)]
            if min(planned_arr) < 0:
                # 峰前入库窗口不足：仅保留可落在演示周期内的到货周，缺口由 shortfall 体现
                planned_arr = [i for i in planned_arr if i >= 0]
            planned_pre = [i - lead for i in planned_arr if i - lead >= 0]
        n = len(planned_pre) + len(planned_peak)
    # 计划（含已错过）与实际可执行（当前周及以后）
    missed_idx, actual_pre, actual_peak = [], [], []
    prod_extra = [0] * nw
    arrival_extra = [0] * nw
    for idx in planned_pre:
        if idx < clock_idx:
            missed_idx.append(idx)
        else:
            actual_pre.append(idx)
            prod_extra[idx] += weekly_extra
            if idx + lead < nw:
                arrival_extra[idx + lead] += weekly_extra
    for idx in planned_peak:
        if idx < clock_idx:
            missed_idx.append(idx)
        else:
            actual_peak.append(idx)
            prod_extra[idx] += weekly_extra
            arrival_extra[idx] += weekly_extra  # 活动周可增产：同周入库
    production = [base + prod_extra[i] for i in range(nw)]
    arrivals = [base + arrival_extra[i] for i in range(nw)]
    opening, ending = [], []
    stock = 0
    for i in range(nw):
        opening.append(stock)
        stock = stock + arrivals[i] - sales[i]
        ending.append(stock)
    shortfall = [WEEKS[i] for i in range(nw) if ending[i] < 0]
    planned_starts = sorted(set(planned_pre + planned_peak))
    actual_starts = sorted(set(actual_pre + actual_peak))
    planned_arrivals = sorted(set(planned_arr + (planned_peak if p["peak_mode"] == "boost" else [])))
    actual_arrivals = [i for i in range(nw) if arrival_extra[i] > 0]
    first_idx = planned_pre[0] if planned_pre else (planned_peak[0] if planned_peak else None)
    first_start = WEEKS[first_idx] if first_idx is not None else "—"
    first_missed = first_idx is not None and first_idx < clock_idx
    planned_total = weekly_extra * len(planned_starts)
    actual_total = sum(prod_extra)
    feasible = bool(applicable and not shortfall and not missed_idx and planned_total >= extra_needed)
    max_pre_stock = 0
    if peak_idx:
        max_pre_stock = max(ending[:peak_idx[0]]) if peak_idx[0] > 0 else 0
    return {
        "sales_plan": sales, "opening": opening, "production": production, "arrivals": arrivals,
        "receipts": arrivals, "ending": ending, "extra_needed": extra_needed,
        "pre_extra_needed": pre_need, "peak_extra_total": peak_extra_total, "max_pre_stock": max_pre_stock,
        "extra_capacity_per_week": weekly_extra, "weeks_needed": n if applicable else 0,
        "planned_start_weeks": [WEEKS[i] for i in planned_starts],
        "extra_weeks": [WEEKS[i] for i in actual_starts],
        "actual_extra_weeks": [WEEKS[i] for i in actual_starts],
        "planned_arrival_weeks": [WEEKS[i] for i in planned_arrivals],
        "arrival_weeks": [WEEKS[i] for i in actual_arrivals],
        "pre_start_weeks": [WEEKS[i] for i in planned_pre],
        "pre_arrival_weeks": [WEEKS[i] for i in planned_arr],
        "peak_extra_weeks": [WEEKS[i] for i in planned_peak],
        "missed_start_weeks": [WEEKS[i] for i in sorted(set(missed_idx))],
        "first_start_week": first_start, "first_start_missed": first_missed,
        "feasible": feasible, "shortfall_weeks": shortfall,
        "weekly_extra": weekly_extra if applicable else 0,
        "total_extra": actual_total if applicable else 0,
        "planned_total_extra": planned_total if applicable else 0,
    }


def _activity_message(act, res, p, st):
    if not act.get("hit"):
        return act.get("message") or "未发现适用活动"
    ev = act
    if not act.get("approved"):
        return (f"【待确认】{ev['event_name']}（{ev['start_date']} 至 {ev['end_date']}）包含 {ev['product']}（{ev['position']}）；"
                f"当前审批状态：未批准。仅提示待确认，不采用增量策略，不撤销原计划。")
    base_plan = res
    if p["peak_mode"] == "boost":
        # 文案中的“最迟启动”按峰值周仅常规供给口径
        base_act = dict(act)
        base_plan = _promo_schedule(p, st, base_act, base_act.get("peak_weeks") or [])
    first = base_plan["first_start_week"]
    clock_w = st.get("clock_week") or clock_week_of(st["clock"])
    if base_plan["first_start_missed"]:
        risk = f"首批启动周 {first} 已错过（当前 {clock_w}，不假定已错过周已执行），存在缺口风险"
        tail = "活动周还能否增产？"
    elif first == clock_w:
        risk = "如峰值周只能常规供货，最迟本周启动首批备料"
        tail = "活动周还能否增产？"
    else:
        idx_first = WEEKS.index(first) if first in WEEKS else 0
        idx_clock = WEEKS.index(clock_w) if clock_w in WEEKS else 0
        risk = f"如峰值周只能常规供货，最迟 {first} 启动首批备料（还剩 {max(0, idx_first - idx_clock)} 周）"
        tail = "活动周还能否增产？"
    if act.get("temporal") == "ongoing":
        timing = "活动进行中（本活动周）"
    else:
        days = act.get("days_to_start", 0)
        timing = "下周开始" if days <= 7 else ("下下周开始" if days <= 14 else f"距开始 {days} 天")
    count = len(act.get("peak_weeks") or [])
    sd = dt.date.fromisoformat(act["start_date"])
    ed = dt.date.fromisoformat(act["end_date"])
    date_txt = f"{sd.month} 月 {sd.day} 日至 {ed.day} 日"
    peak_txt = "、".join(act.get("peak_weeks") or [])
    return (f"{act['product']} 已列入双十一主推清单（{date_txt}，{timing}），连续 {count} 个峰值周（{peak_txt}）"
            f"计划各 {p['sales_peak']} 台，合计需补 {res['extra_needed']} 台。{risk}。{tail}")


def compute_promo(p=None, st=None):
    st = st or STATE
    p = p or st["params"]["promo"]
    act = activity_meta("promo", st, p)
    peak_weeks = [] if act.get("ended") else (act.get("peak_weeks") or [])
    if act.get("ended"):
        act = dict(act, peak_weeks=[])  # 活动结束不再作为未来活动/未来峰值
    res = _promo_schedule(p, st, act, peak_weeks)
    res["activity"] = act
    act["message"] = _activity_message(act, res, p, st)
    res["activity"] = act
    res.update({"scenario": "promo", "weeks": WEEKS, "sales_forecast": [120] * len(WEEKS),
                "applicable": bool(act.get("applicable") and peak_weeks),
                "activity_approved": bool(act.get("approved")), "peak_mode": p["peak_mode"],
                "lead_weeks": p["lead_weeks"], "capacity_per_week": p["capacity_per_week"],
                "peak_weeks": peak_weeks, "target_week": peak_weeks[0] if peak_weeks else TARGET_WEEK["promo"],
                "message": act["message"], "simulated": True})
    return res


def compute_trial(p=None, st=None):
    st = st or STATE
    p = p or st["params"]["trial"]
    nw = len(WEEKS)
    forecast = [100] * nw
    sales_plan = [100] * nw
    sales_plan[WEEKS.index("2026-W47")] = 200
    sales_plan[WEEKS.index("2026-W48")] = 200
    due = [0] * nw
    due[WEEKS.index("2026-W44")] = p["order_w44"]
    due[WEEKS.index("2026-W48")] = p["order_w48"]
    opening_qty = p["opening_stock"] if p["opening_usable"] else 0
    cap = p["capacity_per_week"]
    lead = p["lead_weeks"]
    clock_idx = WEEKS.index(st.get("clock_week") or clock_week_of(st["clock"]))
    planned_starts = [0] * nw
    if p["trial_by_order"]:
        cum_due = 0
        planned_arrivals = [0] * nw
        for d_idx in (WEEKS.index("2026-W44"), WEEKS.index("2026-W48")):
            cum_due += due[d_idx]
            need = max(0, cum_due - opening_qty - sum(planned_arrivals[:d_idx + 1]))
            s = d_idx - lead
            while need > 0 and s >= 0:
                room = cap - planned_starts[s]
                take = min(room, need)
                if take <= 0:
                    break
                planned_starts[s] += take
                planned_arrivals[s + lead] += take
                need -= take
                s -= 1
    else:
        planned_starts = [0] * nw
        for w, q in (("2026-W39", 100), ("2026-W40", 100), ("2026-W44", 100)):
            planned_starts[WEEKS.index(w)] = q
    missed_idx = [i for i in range(nw) if planned_starts[i] > 0 and i < clock_idx]
    starts = [0 if i < clock_idx else planned_starts[i] for i in range(nw)]
    arrivals = [0] * nw
    for i, q in enumerate(starts):
        if q > 0 and i + lead < nw:
            arrivals[i + lead] += q
    opening, ending = [], []
    stock = opening_qty
    for i in range(nw):
        opening.append(stock)
        stock = stock + arrivals[i] - due[i]
        ending.append(stock)
    orig_ending = opening_qty + 300 - (p["order_w44"] + p["order_w48"])
    planned_weeks = [WEEKS[i] for i in range(nw) if planned_starts[i] > 0]
    actual_weeks = [WEEKS[i] for i in range(nw) if starts[i] > 0]
    missed_weeks = [WEEKS[i] for i in missed_idx]
    feasible = all(v >= 0 for v in ending) and not missed_weeks
    applicable = bool(p["trial_by_order"])
    message = ("试产按确认订单保障，先耗合格期初，分批启动；不按销售计划排产。" if applicable
               else "按销售计划口径：不按订单保障，试产可能积压，需销售复核。")
    if missed_weeks:
        message += f" 启动周 {','.join(missed_weeks)} 已错过（不假定已执行），需走例外复核。"
    return {"scenario": "trial", "weeks": WEEKS, "sales_forecast": forecast, "sales_plan": sales_plan,
            "confirmed_orders": due, "opening": opening, "starts": starts, "planned_starts": planned_starts,
            "production": starts, "arrivals": arrivals, "ending": ending, "opening_qty": opening_qty,
            "opening_usable": p["opening_usable"], "original_ending": orig_ending,
            "forecast_total": sum(forecast), "sales_plan_total": sum(sales_plan),
            "orders_total": sum(due), "plan_excess_over_orders": sum(sales_plan) - sum(due),
            "recommended_starts_total": sum(starts), "recommended_ending": ending[-1],
            "start_weeks": planned_weeks, "actual_start_weeks": actual_weeks, "missed_start_weeks": missed_weeks,
            "first_start_week": planned_weeks[0] if planned_weeks else "—",
            "first_start_missed": bool(missed_weeks), "feasible": feasible, "applicable": applicable,
            "trial_by_order": p["trial_by_order"], "lead_weeks": lead, "capacity_per_week": cap,
            "message": message, "original_plan_total": 300, "target_week": TARGET_WEEK["trial"],
            "activity": activity_meta("trial", st, p), "simulated": True}


def compute(scenario=None):
    sc = scenario or STATE["scenario"]
    return compute_promo() if sc == "promo" else compute_trial()


def strategy_texts(sc, role, state=None):
    st = state or STATE
    p = st["params"][sc]
    r = (compute_promo(st=st) if sc == "promo" else compute_trial(st=st))
    clock_w = st.get("clock_week") or clock_week_of(st["clock"])
    if sc == "promo":
        act = r.get("activity") or {}
        if act.get("ended"):
            return ("活动已结束，不再作为未来活动，新增备货策略不适用。",
                    f"{act.get('event_name')} 已于 {act.get('end_date')} 结束。当前 {clock_w} 不生成新增备货建议；请销售复核滚动计划，历史策略仅作回看。")
        if not act.get("approved"):
            if role == "sales":
                return ("活动未获批，双十一增量备货策略暂不适用。",
                        f"{act.get('event_name')} 当前审批状态为未批准（待确认），包含 {r['product']}；仅提示待确认，不采用增量策略，不撤销原计划。请销售复核原计划并等待审批。")
            return ("活动未获批，不采用增量备货策略，不撤销原计划。",
                    f"活动未获批（待确认），不安排增量启动；请等待审批后重新共建。当前 {clock_w} 原计划仍保留，不自动撤销。")
        if role == "sales":
            return ("双十一销售计划已含活动增量，勿重复上调。",
                    f"活动已批准（{act.get('start_date')} 至 {act.get('end_date')}），峰值周 {'、'.join(r['peak_weeks'])} 销售计划各 {p['sales_peak']} 台，已包含活动增量；按峰值口径需额外保障 {r['extra_needed']} 台，销售侧不要再次上调同一增量。")
        if p["peak_mode"] == "base_only":
            ending_txt = f"W45 末 {r['ending'][WEEKS.index('2026-W45')]}、W46 末 {r['ending'][WEEKS.index('2026-W46')]}、W47 末 {r['ending'][WEEKS.index('2026-W47')]} 台"
            text = (f"峰值周仅保留常规供给，峰前备齐 {r['extra_needed']} 台。建议启动周 {','.join(r['planned_start_weeks'])} 分批启动，"
                    f"每周多做 {r['weekly_extra']} 台（共 {r['weeks_needed']} 周），提前期 {p['lead_weeks']} 周，对应入库周 {','.join(r['planned_arrival_weeks'])}；{ending_txt}。")
            if r["first_start_missed"]:
                short = "、".join(r["shortfall_weeks"]) or "无"
                text += f" 首批启动周 {r['first_start_week']} 已错过（当前 {clock_w}，不假定已错过周已执行），已错过：{'、'.join(r['missed_start_weeks'])}，缺口周：{short}，需例外复核。"
            else:
                text += f" 首批不晚于 {r['first_start_week']}。"
            return ("峰值周仅保留常规供给，峰前分批启动提前备货。", text)
        # boost
        ending_txt = f"W45 末 {r['ending'][WEEKS.index('2026-W45')]}、W46 末 {r['ending'][WEEKS.index('2026-W46')]}、W47 末 {r['ending'][WEEKS.index('2026-W47')]} 台"
        text = (f"峰周可增产：活动周 {'、'.join(r['peak_extra_weeks'])} 各增产 {r['weekly_extra']} 台同周入库，峰前只需备 {r['pre_extra_needed']} 台；"
                f"峰前启动周 {','.join(r['pre_start_weeks'])}，入库周 {','.join(r['pre_arrival_weeks'])} 各入库 {r['weekly_extra']} 台，首批 {r['first_start_week']} 启动；{ending_txt}。")
        if r["first_start_missed"]:
            text += f" 峰前首批启动周 {r['first_start_week']} 已错过（当前 {clock_w}，不假定已执行），需例外复核。"
        return ("峰周也可增产，活动周同周入库，峰前只需备 100 台。", text)
    if role == "sales":
        return ("试产区分意向与确认订单，不按销售计划排产。",
                f"销售预测 {r['forecast_total']} 台、销售计划 {r['sales_plan_total']} 台、确认订单 {r['orders_total']} 台，三者不可相加；原计划超出订单 {r['plan_excess_over_orders']} 台列为待销售复核，保留原计划。")
    text = (f"期初合格可用 {r['opening_qty']} 台；按订单建议启动周 {','.join(r['start_weeks']) or '—'}，建议期末 {r['recommended_ending']} 台；"
            f"原方案预计期末 {r['original_ending']} 台，不把试产当量产。")
    if r["missed_start_weeks"]:
        text += f" 已错过启动周：{'、'.join(r['missed_start_weeks'])}（不假定已执行），需例外复核。"
    return ("试产按确认订单消耗合格期初并分批启动。", text)


def strategy_entry(sc, role, state=None, trace_id=None):
    st = state or STATE
    p = st["params"][sc]
    cfg = SCENARIOS[sc]
    res = (compute_promo(st=st) if sc == "promo" else compute_trial(st=st))
    title, body = strategy_texts(sc, role, st)
    if sc == "promo":
        act = res.get("activity") or {}
        payload = {
            "schema_version": SCHEMA_VERSION,
            "activity_rule": {"event_id": act.get("event_id"), "event_name": act.get("event_name"),
                              "position": act.get("position"), "window": [act.get("start_date"), act.get("end_date")],
                              "peak_weeks": res["peak_weeks"], "target_qty": None,
                              "target_note": "活动目标为空：峰值只来自周计划，不重复叠加"},
            "conditions": {"activity_approved": p["activity_approved"], "activity_approved_at_source": act.get("approved"),
                           "activity_event_id": act.get("event_id"), "activity_start": act.get("start_date"),
                           "activity_end": act.get("end_date"), "peak_mode": p["peak_mode"], "extra_capacity": p["extra_capacity"]},
            "parameters": {"lead_weeks": p["lead_weeks"], "capacity_per_week": p["capacity_per_week"],
                           "extra_capacity": p["extra_capacity"], "base_weekly": p["base_weekly"], "sales_peak": p["sales_peak"]},
            "example_result": {"unit": "台", "extra": res["extra_needed"], "pre_extra": res["pre_extra_needed"],
                               "first_start": res["first_start_week"], "planned_start_weeks": res["planned_start_weeks"],
                               "extra_weeks": res["extra_weeks"], "planned_arrival_weeks": res["planned_arrival_weeks"],
                               "arrival_weeks": res["arrival_weeks"], "peak_extra_weeks": res["peak_extra_weeks"],
                               "ending_w45_w46_w47": [res["ending"][WEEKS.index("2026-W45")], res["ending"][WEEKS.index("2026-W46")], res["ending"][WEEKS.index("2026-W47")]],
                               "feasible": res["feasible"], "first_start_missed": res["first_start_missed"]},
            "applicable_weeks": WEEKS[:WEEKS.index("2026-W47") + 1], "scope_weeks": WEEKS, "plan_version": "DEMO-V1",
            "basis": {"model_version": "demo-v1", "snapshot": "promo-v2", "simulated": True, "trace_id": trace_id,
                      "fact_summary": f"峰值周产能 {p['capacity_per_week']} 台/周，提前期 {p['lead_weeks']} 周；活动 {act.get('start_date')} 至 {act.get('end_date')}"},
        }
    else:
        payload = {
            "schema_version": SCHEMA_VERSION,
            "conditions": {"trial_by_order": p["trial_by_order"], "opening_usable": p["opening_usable"]},
            "parameters": {"order_w44": p["order_w44"], "order_w48": p["order_w48"], "opening_stock": p["opening_stock"],
                           "capacity_per_week": p["capacity_per_week"], "lead_weeks": p["lead_weeks"]},
            "example_result": {"unit": "台", "orders": res["orders_total"], "plan_excess": res["plan_excess_over_orders"],
                               "starts": res["start_weeks"], "actual_starts": res["actual_start_weeks"],
                               "ending": res["recommended_ending"], "missed": res["missed_start_weeks"]},
            "applicable_weeks": WEEKS[:WEEKS.index("2026-W48") + 1], "scope_weeks": WEEKS, "plan_version": "DEMO-V1",
            "basis": {"model_version": "demo-v1", "snapshot": "trial-v2", "simulated": True, "trace_id": trace_id,
                      "fact_summary": f"确认订单 {res['orders_total']} 台，期初合格 {res['opening_qty']} 台"},
        }
    return {"strategy_id": cfg["strategy_ids"][role], "scene": "promo_rolling" if sc == "promo" else "trial_rolling",
            "role": role, "title": title, "strategy": body, "subject_code": cfg["material"], "plant": cfg["plant"],
            "vendor": cfg["vendor"], "supplier": "OEM合作工厂C", "priority": 50, "source": "demo_co_create",
            "ref": f"demo://{sc}/{role}/model-demo-v2", "updated_by": "demo-user",
            "updated_at": st["clock"], "valid_from": "2026-09-01", "valid_to": "2027-02-28", "payload": payload}


def seed_playback_entries():
    """四条已发布回放版 v2（修正启动周/入库周）；保留旧版为历史，不提前命中从零共建。"""
    st = init_state()
    out = []
    for sc in ("promo", "trial"):
        for role in ("sales", "planning"):
            e = strategy_entry(sc, role, st, trace_id=f"trace-playback-{sc}")
            e["source"] = "demo_seed_playback"
            e["ref"] = f"demo://playback/{sc}/{role}/v2"
            e["updated_by"] = "demo-seed"
            out.append(e)
    return out


def is_current_schema(row):
    return isinstance((row or {}).get("payload"), dict) and int(row["payload"].get("schema_version") or 0) >= SCHEMA_VERSION


def _activity_for_check(st, payload):
    act = activity_meta("promo", st, st["params"]["promo"])
    if not act.get("hit") or act.get("ended"):
        return act.get("message") or "活动已结束，不再作为未来活动"
    if not act.get("approved"):
        return "活动审批状态为未批准（待确认），原增量策略不再适用，仅提示待确认、不撤销原计划"
    cond = payload.get("conditions") or {}
    if cond.get("activity_event_id") and cond.get("activity_event_id") != act.get("event_id"):
        return "活动引用已变化，请重新共建"
    if cond.get("activity_end") and cond.get("activity_end") != act.get("end_date"):
        return "活动日期范围已变化，请重新共建"
    return None


def check_payload_against_state(row, sc, scope, st):
    """核对 JSON 对象结构、版本、周格、参数条件与活动；返回 None 或原因。"""
    payload = row.get("payload") or {}
    if not isinstance(payload, dict) or int(payload.get("schema_version") or 0) < SCHEMA_VERSION:
        return "旧版策略稿已停止使用（启动/入库周口径已修正），请重新启用新版修订或重新共建"
    if scope.get("version_id") and payload.get("plan_version") and payload["plan_version"] != scope["version_id"]:
        return "策略版本与当前计划版本不匹配"
    wk = scope.get("week_label")
    if wk:
        if wk not in WEEKS:
            return f"周格 {wk} 不在演示计划周期 W39–W50 内"
        if wk not in (payload.get("scope_weeks") or []):
            return f"策略不适用于周 {wk}"
        if payload.get("applicable_weeks") and wk not in payload["applicable_weeks"]:
            return f"周格 {wk} 不是该策略适用周（无关周不返回同一建议）"
    p = st["params"][sc]
    cond = payload.get("conditions") or {}
    if sc == "promo":
        act_problem = _activity_for_check(st, payload)
        if act_problem:
            return act_problem
        if cond.get("activity_approved") != p["activity_approved"]:
            return "活动审批状态已变化，原策略不再适用，请复核原计划并重新共建"
        if cond.get("extra_capacity") != p["extra_capacity"] or cond.get("peak_mode") != p["peak_mode"]:
            return "可增产量/峰值口径已调整，与已发布策略参数不一致，请重新试算并发布修订"
        # 时间联动：时钟推进后，若原策略首批启动周已错过或试算不可行/与当前重算不一致，原回放/旧稿失效待复核
        cur_res = compute_promo(p, st)
        if cur_res.get("first_start_missed") or not cur_res.get("feasible"):
            missed = "、".join(cur_res.get("missed_start_weeks") or [])
            return f"当前 {st.get('clock_week')} 首批启动周 {cur_res.get('first_start_week')} 已错过（不假定已执行；已错过：{missed}），存在缺口风险，原策略失效，请重新试算并发布修订/例外复核"
        ex = payload.get("example_result") or {}
        if (ex.get("planned_start_weeks") != cur_res.get("planned_start_weeks")
                or ex.get("planned_arrival_weeks") != cur_res.get("planned_arrival_weeks")
                or ex.get("ending_w45_w46_w47") != [cur_res["ending"][WEEKS.index(w)] for w in ("2026-W45", "2026-W46", "2026-W47")]):
            return f"当前 {st.get('clock_week')} 重算结果与原策略示例不一致，原策略失效待复核，请重新试算并发布修订"
    else:
        if cond.get("trial_by_order") != p["trial_by_order"]:
            return "试产口径已调整，与已发布策略不一致，请重新共建"
        if cond.get("opening_usable") != p["opening_usable"]:
            return "期初库存可用性已变化，原策略不适用，请复核"
        pars = payload.get("parameters") or {}
        if pars.get("order_w44") != p["order_w44"] or pars.get("order_w48") != p["order_w48"]:
            return "确认订单数量已变化，与已发布策略不一致，请重新试算并发布修订"
    return None


def match_strategies(sc, role, scope, st=None):
    """返回 {ok,row} 或 {ok:False,reason,detail}。仅从 PG 读取，不回退旧 JSON。"""
    st = st or STATE
    cfg = SCENARIOS[sc]
    scene = "promo_rolling" if sc == "promo" else "trial_rolling"
    day = st["clock"][:10]
    try:
        rows = pg_store.lookup(pg_store.APP_SCOPE, scene, role, scope.get("material") or cfg["material"],
                               scope.get("plant") or cfg["plant"], scope.get("vendor") or cfg["vendor"], day)
    except pg_store.PgUnavailable as e:
        return {"ok": False, "code": "pg_unavailable", "reason": "策略库不可用，未回退旧 JSON；请稍后重试或检查独立演示库", "detail": str(e)}
    mode = st.get("experience_mode", "from_zero")
    want_source = "demo_seed_playback" if mode == "playback" else "demo_co_create"
    filtered = [r for r in rows if r.get("source") == want_source and is_current_schema(r)]
    if len(filtered) == 0:
        try:
            cand = pg_store.candidates(scene, role, scope.get("material") or cfg["material"], scope.get("plant") or cfg["plant"], scope.get("vendor") or cfg["vendor"])
        except pg_store.PgUnavailable as e:
            return {"ok": False, "code": "pg_unavailable", "reason": "策略库不可用，未回退旧 JSON", "detail": str(e)}
        same_mode = [c for c in cand if c.get("source") == want_source and is_current_schema(c)]
        if same_mode and any(c["active"] == 0 for c in same_mode) and not any(c["active"] == 1 for c in same_mode):
            cur_pub = (st.get("co", {}).get(sc, {}).get("published") or {})
            if cur_pub.get("sales") or cur_pub.get("planning"):
                return {"ok": False, "code": "not_enabled", "reason": "策略已发布但尚未启用（未启用阻断），请人工启用后再使用", "candidates": [{k: c[k] for k in ("strategy_id", "revision_no", "status", "active", "source")} for c in same_mode]}
            return {"ok": False, "code": "not_created_in_mode", "reason": "当前为从零共建模式，尚未在本会话发布并启用策略；预置回放不命中，请明确发起共建", "candidates": [{k: c[k] for k in ("strategy_id", "revision_no", "status", "active", "source")} for c in same_mode]}
        if not same_mode and cand:
            return {"ok": False, "code": "not_created_in_mode", "reason": "当前为从零共建模式，仅使用本次共建发布的策略；预置回放请切换回放模式或发起共建", "candidates": [{k: c[k] for k in ("strategy_id", "revision_no", "status", "active", "source")} for c in cand]}
        return {"ok": False, "code": "no_match", "reason": "未匹配到已启用策略，请明确发起共建", "candidates": []}
    def _why_code(why):
        if any(k in why for k in ("无关周", "不在演示计划周期", "不适用于周")):
            return "week_out_of_scope"
        if "版本" in why:
            return "version_mismatch"
        if "错过" in why:
            return "missed_start"
        if "结束" in why:
            return "activity_ended"
        if "未批准" in why or "待确认" in why:
            return "activity_unapproved"
        return "param_mismatch"
    reasons = []
    for r in filtered:
        why = check_payload_against_state(r, sc, scope, st)
        if why:
            reasons.append({"strategy_id": r["strategy_id"], "reason": why, "code": _why_code(why)})
    # 周格冲突：即使 payload 范围较宽，同一 role 有多条适用周不同时也必须唯一
    if len(filtered) > 1:
        if reasons:
            return {"ok": False, "code": reasons[0]["code"], "reason": reasons[0]["reason"], "detail": reasons}
        return {"ok": False, "code": "ambiguous", "reason": "多条策略同时命中，无法唯一选择，待人工确认", "candidates": reasons}
    if reasons:
        return {"ok": False, "code": reasons[0]["code"], "reason": reasons[0]["reason"], "detail": reasons}
    return {"ok": True, "row": filtered[0]}


# ---------- 事件 ----------
def add_event(phase, status, summary, payload=None, trace_id=None, scenario=None, st=None, event_id=None):
    st = st or STATE
    sc = scenario or st["scenario"]
    cfg = SCENARIOS[sc]
    seq = (max([e["seq"] for e in st["events"]]) + 1) if st["events"] else 1
    trace = trace_id or f"trace-{sc}-seed"
    pl = {"material": cfg["material"], "plant": cfg["plant"], "vendor": cfg["vendor"], "simulated": True}
    if payload:
        pl.update(payload)
    ev = {"event_id": event_id or f"evt-{seq:04d}-{phase}", "seq": seq, "scenario": sc, "trace_id": trace,
          "phase": phase, "status": status, "at": st["clock"], "summary": summary, "payload": pl}
    st["events"].append(ev)
    return ev


def new_trace(sc):
    return f"trace-{sc}-" + uuid.uuid4().hex[:8]


def new_op_id():
    return 'op-' + uuid.uuid4().hex[:12]


def event_ids(st, sc):
    cfg = SCENARIOS[sc]
    return {"material": cfg["material"], "plant": cfg["plant"], "vendor": cfg["vendor"]}


# ---------- 上游预置（3–7节） ----------
def upstream(st=None):
    st = st or STATE
    # 与企业大脑周计划、产销工作台共用同一份同源周格（含 scenario/week_label/字段对象映射/目标周等完整字段）
    _snap = snapshot_data(st=st)
    rows_plans = _snap["details"]
    promo = _snap["derived"]["promo"]
    trial = _snap["derived"]["trial"]
    sources = [
        {"id": "snap-plan-versions", "name": "计划版本快照", "rows": 2, "fields": ["version_id", "status", "cycle_start", "cycle_end"], "version": "demo-v1", "status": "enabled", "simulated": True},
        {"id": "snap-weekly-plans", "name": "成品周计划", "rows": len(rows_plans), "fields": ["material", "plant", "vendor", "week_label", "sales_forecast", "sales_plan", "production_plan", "detail_id"], "version": "demo-v1", "status": "enabled", "simulated": True},
        {"id": "snap-weekly-actuals", "name": "周实绩与库存快照", "rows": len(rows_plans), "fields": ["material", "plant", "week_label", "opening_stock", "safety_stock", "period_kind", "as_of"], "version": "demo-v1", "status": "enabled", "simulated": True, "gap": "历史六周为模拟补齐"},
        {"id": "snap-events", "name": "营销活动与范围", "rows": 2, "fields": ["event_id", "event_name", "start_date", "end_date", "approved", "material", "position", "target_qty"], "version": "demo-v1", "status": "enabled", "simulated": True},
        {"id": "snap-orders", "name": "试产确认订单行", "rows": 2, "fields": ["order_no", "line_no", "material", "due_week", "qty", "status"], "version": "demo-v1", "status": "enabled", "simulated": True},
        {"id": "snap-bom", "name": "BOM 与组件", "rows": 8, "fields": ["bom_id", "material", "component", "quantity_per", "base_quantity", "supply_mode"], "version": "demo-v1", "status": "enabled", "simulated": True},
        {"id": "snap-capacity", "name": "OEM 周产能日历", "rows": len(rows_plans), "fields": ["vendor", "plant", "week_label", "capacity", "occupied", "lead_weeks"], "version": "demo-v1", "status": "enabled", "simulated": True},
        {"id": "snap-extra", "name": "补充模拟源（定价/渠道/质量）", "rows": 2, "fields": ["material", "lifecycle", "position", "channel", "price", "cost"], "version": "demo-v1", "status": "enabled", "simulated": True, "gap": "ROI、返修率待补充"},
    ]
    data_objects = [
        {"id": "do-plan-version", "name": "计划版本", "source": "计划版本快照", "grain": "一行一个计划版本", "key": "version_id", "rows": 2, "version": "v1", "status": "published"},
        {"id": "do-weekly-plan", "name": "成品周计划", "source": "成品周计划", "grain": "一行一个物料+工厂+周", "key": "detail_id", "rows": len(rows_plans), "version": "v1", "status": "published"},
        {"id": "do-stock", "name": "库存快照", "source": "周实绩与库存快照", "grain": "一行一个物料+工厂+周快照", "key": "material+plant+week", "rows": len(rows_plans), "version": "v1", "status": "published"},
        {"id": "do-event", "name": "营销活动", "source": "营销活动与范围", "grain": "一行一个活动", "key": "event_id", "rows": 1, "version": "v1", "status": "published"},
        {"id": "do-event-scope", "name": "活动范围", "source": "营销活动与范围", "grain": "一行一个活动+成品", "key": "event_id+material", "rows": 1, "version": "v1", "status": "published"},
        {"id": "do-order", "name": "订单行", "source": "试产确认订单行", "grain": "一行一个订单+行号", "key": "order_no+line_no", "rows": 2, "version": "v1", "status": "published"},
        {"id": "do-bom", "name": "BOM 与组件", "source": "BOM 与组件", "grain": "一行一个父项+组件+基数", "key": "bom_id+item_no", "rows": 8, "version": "v1", "status": "published"},
        {"id": "do-capacity", "name": "产能日历", "source": "OEM 周产能日历", "grain": "一行一个OEM+工厂+产品+周", "key": "vendor+plant+material+week", "rows": len(rows_plans), "version": "v1", "status": "published"},
    ]
    biz_objects = [
        {"id": "bo-product", "name": "成品", "identity": "物料编码", "mapped": "2/2", "version": "v1"},
        {"id": "bo-plant", "name": "工厂", "identity": "工厂编码", "mapped": "2/2", "version": "v1"},
        {"id": "bo-vendor", "name": "OEM 供应商", "identity": "供应商编码", "mapped": "1/1", "version": "v1"},
        {"id": "bo-plan-version", "name": "计划版本", "identity": "版本号", "mapped": "2/2", "version": "v1"},
        {"id": "bo-weekly-plan", "name": "成品周计划", "identity": "detail_id", "mapped": f"{len(rows_plans)}/{len(rows_plans)}", "version": "v1"},
        {"id": "bo-stock", "name": "库存快照", "identity": "快照ID", "mapped": f"{len(rows_plans)}/{len(rows_plans)}", "version": "v1"},
        {"id": "bo-event", "name": "活动", "identity": "活动编号", "mapped": "1/1", "version": "v1"},
        {"id": "bo-event-scope", "name": "活动范围", "identity": "活动编号+成品", "mapped": "1/1", "version": "v1"},
        {"id": "bo-order", "name": "订单行", "identity": "订单号+行号", "mapped": "2/2", "version": "v1"},
        {"id": "bo-bom", "name": "BOM", "identity": "BOM编号+版本", "mapped": "2/2", "version": "v1"},
        {"id": "bo-component", "name": "组件", "identity": "组件编码", "mapped": "4/4", "version": "v1"},
    ]
    metrics = [
        {"id": "m-peak-inc", "name": "峰值增量", "formula": "sum(max(销售计划-常规100,0))", "value": promo["extra_needed"], "unit": "台", "object": "成品周计划", "status": "已试算"},
        {"id": "m-can-extra", "name": "可增产量", "formula": "OEM周产能-常规需求-已占用量", "value": promo["extra_capacity_per_week"], "unit": "台/周", "object": "产能日历", "status": "已试算"},
        {"id": "m-order-net", "name": "订单净需求", "formula": "累计有效未交订单-合格期初-已落实入库", "value": max(0, trial["orders_total"] - trial["opening_qty"]), "unit": "台", "object": "订单行+库存快照", "status": "已试算"},
        {"id": "m-order-gap", "name": "计划超出订单", "formula": "销售计划合计-确认订单合计", "value": trial["plan_excess_over_orders"], "unit": "台", "object": "成品周计划+订单行", "status": "已试算"},
    ]
    model = {"id": "model-supply-rolling", "name": "产销滚动计划", "version": "demo-v1", "status": "published", "metrics": [m["id"] for m in metrics],
             "scenarios": ["promo", "trial"], "relations": ["成品周计划 N:1 成品", "活动 1:N 活动范围", "订单行 N:1 成品", "成品周计划 1:N 周明细"]}
    graph = {"version": "demo-v1", "snapshot": "graph-demo-v1", "nodes": 18, "edges": 22, "status": "ready", "prepare_task_id": "job-graph-demo-v1", "simulated": True,
             "routes": [{"name": "活动备货线路", "path": ["获批活动 " + str((promo.get("activity") or {}).get("event_id")), "活动范围 ZERO 18", "成品 10000003", "成品周计划 W46/W47", "OEM 产能日历 20000003"]},
                        {"name": "试产订单线路", "path": ["订单行", "成品 10000005", "工厂库存快照 1100", "周生产计划", "BOM", "组件"]}]}
    profiles = {
        "promo": {"material": "10000003", "product": "ZERO 18", "group": "产品/市场/计划/质量/成本",
                  "facts": {"生命周期": "量产（演示设定）", "定位": "游戏本（演示设定）", "渠道": "电商（演示设定）", "常规周销": "100 台", "峰值周销": f"{st['params']['promo']['sales_peak']} 台×{len(promo.get('peak_weeks') or [])} 周", "活动审批": (promo.get("activity") or {}).get("status_label"), "OEM 周产能": "150 台/周", "生产提前期": "2 周", "销售价格": "3600 元（演示）", "成本价": "2400 元（演示）"},
                  "missing": ["促销 ROI：待补充", "返修率：待补充", "促销弹性：工作台未给出，仅展示待补充"]},
        "trial": {"material": "10000005", "product": "ZERO Air 15", "group": "产品/市场/计划/质量/成本",
                  "facts": {"生命周期": "试产（演示指定）", "定位": "轻薄本（演示设定）", "销售预测": f"{sum(trial['sales_forecast'])} 台", "销售计划": f"{sum(trial['sales_plan'])} 台", "确认订单": f"{trial['orders_total']} 台", "期初库存": f"{trial['opening_qty']} 台（{'验收合格可用' if st['params']['trial']['opening_usable'] else '待检不可抵扣'}）", "OEM 周产能": "100 台/周", "生产提前期": "2 周"},
                  "missing": ["促销 ROI：待补充", "返修率：待补充", "试产属性来源：演示设定，不推断真实生命周期"]},
    }
    return {"sources": sources, "data_objects": data_objects, "biz_objects": biz_objects, "metrics": metrics,
            "biz_model": model, "graph": graph, "profiles": profiles, "rows_plans": rows_plans,
            "activity": {"promo": promo.get("activity"), "trial": trial.get("activity")},
            "weeks": WEEKS, "target_week": TARGET_WEEK, "simulated": True}


def dynamic_branches(sc, st=None):
    st = st or STATE
    co = copy.deepcopy(st["co"][sc])
    r = compute_promo(st=st) if sc == "promo" else compute_trial(st=st)
    for b in co.get("branches", []):
        if sc == "promo":
            if b["id"] == "frontload":
                b["desc"] = (f"峰值周仅保留常规供给：启动周 {','.join(r['planned_start_weeks']) or '—'} 分批启动，"
                             f"提前期 {r.get('lead_weeks', 2)} 周，入库周 {','.join(r['planned_arrival_weeks']) or '—'}，"
                             f"峰前备齐 {r['extra_needed']} 台（W45末 {r['ending'][WEEKS.index('2026-W45')]}、W46末 {r['ending'][WEEKS.index('2026-W46')]}、W47末 {r['ending'][WEEKS.index('2026-W47')]}）")
                if r["first_start_missed"]:
                    b["desc"] += f"；已错过 {','.join(r['missed_start_weeks'])}"
                if not r["activity"].get("approved"):
                    b["desc"] = "活动未获批（待确认），不采用增量策略、不撤销原计划"
            elif b["id"] == "peak_boost":
                if r["activity"].get("approved") and r["peak_mode"] == "boost":
                    b["selected"] = co.get("consensus_choice") == "peak_boost"
                b["desc"] = (f"峰周可增产：活动周 {','.join(r['peak_extra_weeks']) or '，'.join(r['peak_weeks'])} 各增产 {r['weekly_extra']} 台同周入库；"
                             f"峰前只需备 {r['pre_extra_needed']} 台：启动周 {','.join(r['pre_start_weeks']) or '—'}，入库周 {','.join(r['pre_arrival_weeks']) or '—'} 各入库 {r['weekly_extra']} 台"
                             f"（W45末 {r['ending'][WEEKS.index('2026-W45')]}、W46末 {r['ending'][WEEKS.index('2026-W46')]}、W47末 {r['ending'][WEEKS.index('2026-W47')]}）")
                if not r["activity"].get("approved"):
                    b["desc"] = "活动未获批（待确认），不采用增量策略、不撤销原计划"
        else:
            b["desc"] = b["desc"].replace("W39/W40/W44", "W42/W46")
            break
    return co


def co_draft(sc=None):
    sc = sc or STATE["scenario"]
    co = STATE["co"][sc]
    p = STATE["params"][sc]
    active = [b for b in co["branches"] if not b["pruned"]]
    if sc == "promo":
        sel = "全额前置" if co["consensus_choice"] == "frontload" else "峰周增产"
        res = compute_promo(st=STATE)
        if not res["activity"].get("approved"):
            text = (f"【模拟草稿·{sel}】\n活动审批状态：{res['activity'].get('status_label')}。\n"
                    f"口径：仅提示待确认，不采用增量策略、不撤销原计划；峰值计划仍来自周计划（活动目标为空不重复叠加）。\n"
                    f"保留分支：{'、'.join(b['title'] for b in active)}。")
        else:
            start_txt = f"计划启动周 {','.join(res['planned_start_weeks']) or '—'}，每周多做 {res['weekly_extra']} 台（共 {res['weeks_needed']} 周），提前期 {p['lead_weeks']} 周，入库周 {','.join(res['planned_arrival_weeks']) or '—'}"
            if co["consensus_choice"] == "peak_boost":
                start_txt = (f"活动周 {','.join(res['peak_extra_weeks'])} 各增产 {res['weekly_extra']} 台同周入库；峰前只需备 {res['pre_extra_needed']} 台，"
                             f"启动周 {','.join(res['pre_start_weeks'])}，入库周 {','.join(res['pre_arrival_weeks'])} 各入库 {res['weekly_extra']} 台")
            risk = ""
            if res["first_start_missed"]:
                risk = f"；首批启动周 {res['first_start_week']} 已错过（当前 {STATE['clock_week']}，不假定已执行），缺口周 {','.join(res['shortfall_weeks']) or '无'}"
            text = (f"【模拟草稿·{sel}】\n目标：{res['activity'].get('start_date')} 至 {res['activity'].get('end_date')}，峰值周 {'、'.join(res['peak_weeks'])} 各卖 {p['sales_peak']} 台（峰值来自周计划，活动目标为空不叠加）；常规 {p['base_weekly']} 台/周，需补 {res['extra_needed']} 台。\n"
                    f"路径：{start_txt}。\n"
                    f"当前参数：可增产量 {p['extra_capacity']} 台/周，提前期 {p['lead_weeks']} 周，预计 {res['weeks_needed']} 周完成{risk}。\n"
                    f"保留分支：{'、'.join(b['title'] for b in active)}。")
    else:
        res = compute_trial(st=STATE)
        sel = "按确认订单保障" if co["consensus_choice"] == "order_guard" else "按销售计划生产"
        risk = f"；已错过启动周 {','.join(res['missed_start_weeks'])}（不假定已执行），需例外复核" if res["missed_start_weeks"] else ""
        text = (f"【模拟草稿·{sel}】\n口径：销售预测 {res['forecast_total']} 台、销售计划 {res['sales_plan_total']} 台、确认订单 {res['orders_total']} 台三者分列，不相加。\n"
                f"订单保障：先耗合格期初 {res['opening_qty']} 台，启动周 {','.join(res['start_weeks']) or '—'}，建议期末 {res['recommended_ending']} 台；原方案期末 {res['original_ending']} 台{risk}。\n"
                f"待销售复核：销售计划超出确认订单 {res['plan_excess_over_orders']} 台，不假装已平衡。\n"
                f"保留分支：{'、'.join(b['title'] for b in active)}。")
    if co.get("custom_draft"):
        text += "\n【人工补充】" + co["custom_draft"]
    return text


def public_state(st=None):
    st = st or STATE
    res = compute()
    promo = compute_promo(st=st)
    trial = compute_trial(st=st)
    real_now = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds")
    return {
        "session_id": st["session_id"], "revision": st["revision"], "clock": st["clock"], "clock_week": st["clock_week"],
        "clock_date": st["clock"][:10], "real_now": real_now,
        "clock_note": "clock 为统一模拟演示日期（2026-09-28 起，周随日期推进）；real_now 为真实操作时间，两者明确区分。",
        "weeks": list(WEEKS), "horizon": {"start": WEEKS[0], "end": WEEKS[-1]},
        "week_bounds": {WEEKS[i]: {"start": WEEK_START[i], "end": WEEK_END[i]} for i in range(len(WEEKS))},
        "target_week": dict(TARGET_WEEK), "scenario": st["scenario"], "experience_mode": st["experience_mode"],
        "params": copy.deepcopy(st["params"]), "co": copy.deepcopy(st["co"]),
        "plans_confirmed": copy.deepcopy(st["plans_confirmed"]),
        "events": copy.deepcopy(st["events"]),
        "activity": {"promo": copy.deepcopy(promo["activity"]), "trial": copy.deepcopy(trial["activity"]),
                     "sample_source": "种子/活动样本.json（来自派工/05_活动样本.json）", "simulated": True,
                     "rule": "按活动起止日与周一到周日交集（含首尾日）、物料/工厂/OEM、审批状态联动；活动目标为空时峰值只来自周计划，不重复叠加。"},
        "derived": {"promo": promo, "trial": trial, "current": res, "draft": co_draft(st["scenario"])},
        "upstream": upstream(st), "monitor": copy.deepcopy(st["monitor"]), "advice_log": copy.deepcopy(st["advice_log"][-20:]),
        "notice": "演示数据均为本地模拟；无真实大模型、外部业务调用、真实消息或后台循环；策略条目仅写独立演示库。",
    }


def snapshot_data(st=None):
    """同源生成 /snapshot、/supply/snapshot 与 /demo/v1/state 所依据的产销周表（模拟、DEMO-V1）。"""
    st = st or STATE
    promo = compute_promo(st=st)
    trial = compute_trial(st=st)
    rows = []
    materials = []
    for sc, res in (("promo", promo), ("trial", trial)):
        cfg = SCENARIOS[sc]
        wk_rows = []
        for i, w in enumerate(WEEKS):
            if sc == "promo":
                production = res["production"][i]
                arrivals = res["arrivals"][i]
                starts = res["production"][i]
                sales_fc = res["sales_forecast"][i]
                sales_plan = res["sales_plan"][i]
                ending = res["ending"][i]
                opening = res["opening"][i]
                peak = w in res["peak_weeks"]
                note = "活动峰值周" if peak else ("峰前备货入库" if w in res["arrival_weeks"] else "")
                due = res["sales_plan"][i]
            else:
                production = res["starts"][i]
                arrivals = res["arrivals"][i]
                starts = res["starts"][i]
                sales_fc = res["sales_forecast"][i]
                sales_plan = res["sales_plan"][i]
                ending = res["ending"][i]
                opening = res["opening"][i]
                due = res["confirmed_orders"][i]
                note = "确认订单" if due > 0 else ("批量启动" if starts > 0 else "")
                peak = False
            rec = {"detail_id": f"DEMO-V1:{cfg['material']}:{cfg['plant']}:{w}", "version_id": "DEMO-V1",
                   "material": cfg["material"], "product": cfg["product"], "plant": cfg["plant"], "plant_name": cfg["plant_name"],
                   "vendor": cfg["vendor"], "vendor_name": cfg["vendor_name"], "scenario": sc,
                   "week_label": w, "week_start": WEEK_START[i], "week_end": WEEK_END[i], "week_index": i,
                   "sales_forecast": sales_fc, "sales_plan": sales_plan, "due": due,
                   "production_plan": production, "starts": starts, "arrivals": arrivals, "opening": opening,
                   "ending": ending, "closing": ending, "balance": ending, "frozen": False,
                   "peak_week": peak, "note": note, "target_week": res["target_week"] == w,
                   "source": "demo_core.snapshot_data（同源模拟）"}
            rows.append(rec)
            wk_rows.append(rec)
        materials.append({"material": cfg["material"], "product": cfg["product"], "plant": cfg["plant"],
                          "plant_name": cfg["plant_name"], "vendor": cfg["vendor"], "vendor_name": cfg["vendor_name"],
                          "scenario": sc, "target_week": res["target_week"], "weeks": wk_rows})
    return {"success": True, "module": "supply-workbench", "simulated": True,
            "source": "demo_core.snapshot_data（与 /demo/v1/state 同源）",
            "version_id": "DEMO-V1",
            "versions": [{"version_id": "DEMO-V1", "status": "草案", "cycle_start": WEEKS[0], "cycle_end": WEEKS[-1],
                          "source": "demo_core", "frozen": False, "target_week": dict(TARGET_WEEK)}],
            "clock": {"clock": st["clock"], "clock_date": st["clock"][:10], "clock_week": st["clock_week"],
                      "real_now": dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds"),
                      "note": "模拟演示日期，非电脑当天"},
            "weeks": list(WEEKS),
            "week_labels": [{"week_label": WEEKS[i], "week_start": WEEK_START[i], "week_end": WEEK_END[i]} for i in range(len(WEEKS))],
            "materials": materials, "details": rows,
            "scenario": st["scenario"], "experience_mode": st["experience_mode"],
            "derived": {"promo": promo, "trial": trial},
            "activity": {"promo": promo["activity"], "trial": trial["activity"]},
            "policy": {"read_only_plan": True, "advice_endpoint": "/advice", "preview_confirm": "人工预览并确认后才写计划确认记录；查看建议不写计划", "simulated": True}}


# ---------- 启动种子 ----------
def ensure_seed_pg():
    """独立演示库中发布并启用修正口径（schema v2）的四条回放种子；同内容幂等，异内容追加新修订，旧版全部保留。"""
    changed = []
    for entry in seed_playback_entries():
        r = pg_store.publish(entry)
        if r.get("created"):
            changed.append({"strategy_id": entry["strategy_id"], "revision_no": r["row"]["revision_no"]})
    act = pg_store.activate_for_mode("playback", CLOCK_DEFAULT)
    act["published_new"] = changed
    return act


def _action_ids(sc, st, op, trace, phase):
    cfg = SCENARIOS[sc]
    return {"material": cfg["material"], "plant": cfg["plant"], "vendor": cfg["vendor"],
            "flow_run_id": f"flow-{trace}", "step_id": f"step-{trace}-{phase}-{op}", "operation_id": op,
            "job_id": f"job-{trace}-{phase}", "capability_id": f"cap-{phase}", "instance_id": f"inst-{trace}-{phase}",
            "receipt_id": f"rcpt-{trace}-{phase}"}


def _store_replay(st, op, resp):
    st["operations"][op] = {"revision": st["revision"], "response": copy.deepcopy(resp)}


def apply_action(body):
    """在 LOCK 内调用；返回 (status, response)。"""
    global STATE
    with LOCK:
        op = body.get("operation_id")
        if not op or not isinstance(op, str):
            return 400, {"error": "operation_id 必填"}
        if op in STATE["operations"]:
            resp = copy.deepcopy(STATE["operations"][op]["response"])
            resp["action_result"]["replayed"] = True
            return 200, resp
        if not body.get("trace_id"):
            return 400, {"error": "trace_id 必填"}
        if body.get("session_id") != STATE["session_id"]:
            return 404, {"error": "未知演示会话，请刷新获取当前会话", "state": public_state()}
        try:
            rev = int(body.get("revision"))
        except Exception:
            return 400, {"error": "revision 必填且为整数"}
        if rev < STATE["revision"]:
            return 409, {"conflict": True, "error": "状态已更新，请刷新", "current_revision": STATE["revision"], "state": public_state()}
        if rev > STATE["revision"]:
            return 409, {"conflict": True, "error": "非法 revision（大于当前值）", "current_revision": STATE["revision"], "state": public_state()}
        action = body.get("action")
        trace = body["trace_id"]
        payload = body.get("payload") or {}
        sc = STATE["scenario"]
        co = STATE["co"][sc]
        cfg = SCENARIOS[sc]
        result = {"operation_id": op, "applied": True, "conflict": False, "message": "", "result": {}}
        status = 200

        def done(message, data=None):
            result["message"] = message
            result["result"] = data or {}
            STATE["revision"] += 1
            resp = public_state()
            resp["action_result"] = copy.deepcopy(result)
            _store_replay(STATE, op, resp)
            return 200, resp

        if action == "select_scenario":
            target = payload.get("scenario")
            if target not in SCENARIOS:
                return 400, {"error": "scenario 只能为 promo 或 trial"}
            STATE["scenario"] = target
            return done(f"切换到 {SCENARIOS[target]['label']}")
        if action == "reset_demo":
            old_rev = STATE["revision"]
            reset_all(old_rev)
            STATE["revision"] = old_rev + 1
            resp = public_state()
            result["message"] = "演示会话已重置（种子恢复；PG 已发布策略保留，未清库）"
            resp["action_result"] = result
            _store_replay(STATE, op, resp)
            return 200, resp
        if action == "set_experience_mode":
            mode = payload.get("mode")
            if mode not in ("playback", "from_zero"):
                return 400, {"error": "mode 只能为 playback 或 from_zero"}
            try:
                act = pg_store.activate_for_mode(mode, STATE["clock"])
            except Exception as e:
                return 503, {"error": "独立演示库不可用，未切换模式", "detail": str(e)}
            STATE["experience_mode"] = mode
            return done(("已切换到已发布回放模式" if mode == "playback" else "已切换到从零共建模式（忽略预置回放，只认本次共建发布）"), {"active": act.get("active", {})})
        if action == "set_clock_week":
            w = payload.get("week")
            if w not in WEEKS:
                return 400, {"error": "week 必须在 2026-W39 至 2026-W50"}
            STATE["clock_week"] = w
            STATE["clock"] = WEEK_START[WEEKS.index(w)] + "T10:00:00+08:00"
            act_now = activity_meta(sc, STATE, STATE["params"]["promo"]) if sc == "promo" else None
            if act_now:
                add_event("match", "succeeded", f"演示时钟设为 {w}：活动主动感知更新（{act_now.get('status_label')}）",
                          {"outputs": {"clock_week": w, "activity": act_now, "audit_state": "stale"}, "operation_id": op, "trace_id": trace, "simulated": True}, trace_id=trace)
            return done(f"演示时钟已设为 {w}（模拟日期；活动按日期联动）", {"clock": STATE["clock"], "week": w, "activity": act_now})
        if action == "start_discussion":
            role_scope = {"version_id": payload.get("version_id", "DEMO-V1"), "week_label": payload.get("week_label") or STATE["clock_week"],
                          "material": cfg["material"], "plant": cfg["plant"], "vendor": cfg["vendor"]}
            act_d = activity_meta(sc, STATE, STATE["params"]["promo"]) if sc == "promo" else activity_meta("trial", STATE, STATE["params"]["trial"])
            act_msg = (compute_promo(st=STATE)["activity"].get("message") if sc == "promo" else "试产对象不命中双十一活动：ZERO Air 15 不在活动参与物料中，不采用活动增量策略。")
            add_event("match", "succeeded", "主动感知：" + (f"发现相关活动 {act_d.get('event_id')} · {act_msg}" if act_d.get("hit") else f"活动检查：{act_msg}"),
                      {"activity_ref": act_d, "outputs": {"hit": act_d.get("hit"), "approved": act_d.get("approved"), "code": act_d.get("code"), "week_label": role_scope["week_label"]}, "operation_id": op, **_action_ids(sc, STATE, op, trace, "match")}, trace_id=trace)
            r_s = match_strategies(sc, "sales", role_scope, STATE)
            r_p = match_strategies(sc, "planning", role_scope, STATE)
            if r_s.get("ok") and r_p.get("ok"):
                add_event("match", "succeeded", f"查看 {cfg['product']} 周格 {role_scope['week_label']}：命中已启用策略（{STATE['experience_mode']} 体验）",
                          {"strategy_id": r_s["row"]["strategy_id"], "revision_no": r_s["row"]["revision_no"], "outputs": {"sales": r_s["row"]["strategy_id"], "planning": r_p["row"]["strategy_id"]}, **_action_ids(sc, STATE, op, trace, "match")}, trace_id=trace)
                co["matched"] = True
                return done("已命中唯一适用策略，可直接点击建议查看；查看不写计划", {"matched": True})
            reason = r_s.get("reason") if not r_s.get("ok") else r_p.get("reason")
            add_event("match", "succeeded", f"查看 {cfg['product']} 周格 {role_scope['week_label']}：未匹配到已启用策略（{reason}）；请明确发起共建",
                      {"strategy_id": cfg["strategy_ids"]["sales"], "outputs": {"sales_ok": r_s.get("ok"), "planning_ok": r_p.get("ok"), "reason": reason, "code": r_s.get("code")}, **_action_ids(sc, STATE, op, trace, "match")}, trace_id=trace)
            co["matched"] = False
            co["match_reason"] = reason
            return done(reason, {"matched": False, "reason": reason, "code": r_s.get("code")})
        if action == "start_cocreate":
            if co["started"]:
                return done("本次场景共建议题已创建，继续现场动作即可", {"trace_id": co["trace_id"]})
            act_c = activity_meta(sc, STATE, STATE["params"]["promo"]) if sc == "promo" else activity_meta("trial", STATE, STATE["params"]["trial"])
            if sc == "promo" and not act_c.get("approved"):
                return 409, {"error": "活动未批准（待确认），不采用增量策略、不撤销原计划；请等待审批后再发起增量共建", "activity": act_c}
            co["started"] = True
            co["trace_id"] = trace
            tr = co["trace_id"]
            co["matched"] = False
            add_event("co_create", "succeeded", f"形成讨论草稿（{cfg['product']}，模拟生成，非真实大模型）",
                      {"outputs": {"branches": [b["title"] for b in co["branches"]], "draft": co_draft(sc)}, "activity_ref": act_c, **_action_ids(sc, STATE, op, tr, "co_create")}, trace_id=tr)
            ev_common = _action_ids(sc, STATE, op, tr, "evidence")
            ev_common.update({"job_id": f"job-{tr}-evidence", "capability_id": "cap-evidence-read", "activity_ref": act_c,
                              "outputs": {"parallel": ["营销活动与活动范围", "库存快照", "OEM 周产能", "订单行", "BOM 组件"], "activity": act_c,
                                          "target_note": "活动目标为空时不重复叠加，峰值只来自周计划"}})
            add_event("evidence", "succeeded", f"并行取证完成：活动范围、库存快照、OEM 产能、订单行、BOM（模拟能力调用；活动 {act_c.get('event_id') or '不命中'}）", ev_common, trace_id=tr)
            add_event("consensus", "waiting", "待人工确认约束：" + ("峰值周是否允许增产 / 是否全额前置" if sc == "promo" else "试产是否按确认订单保障 / 期初库存是否验收合格可用"),
                      {"outputs": {"branches": [b["id"] for b in co["branches"] if not b["pruned"]]}, **_action_ids(sc, STATE, op, tr, "consensus")}, trace_id=tr)
            return done("讨论草稿与生长树已生成，等待人工确认约束", {"trace_id": tr, "branches": dynamic_branches(sc)["branches"]})
        if action == "confirm_consensus":
            if not co["started"]:
                return 409, {"error": "请先发起共建并形成讨论草稿"}
            if sc == "promo":
                act_now = activity_meta("promo", STATE, STATE["params"]["promo"])
                if not act_now.get("approved"):
                    return 409, {"error": "活动未批准（待确认），不采用增量策略、不撤销原计划；仅提示待确认，等待审批后继续", "activity": act_now}
            choice = payload.get("choice")
            if choice:
                if choice not in [b["id"] for b in co["branches"] if not b["pruned"]]:
                    return 400, {"error": "所选分支不存在或已被剪枝"}
                for b in co["branches"]:
                    b["selected"] = (b["id"] == choice)
                co["consensus_choice"] = choice
            if sc == "promo":
                STATE["params"]["promo"]["peak_mode"] = "base_only" if co["consensus_choice"] == "frontload" else "boost"
            else:
                STATE["params"]["trial"]["trial_by_order"] = (co["consensus_choice"] == "order_guard")
            if "opening_usable" in payload:
                STATE["params"]["trial"]["opening_usable"] = bool(payload["opening_usable"])
            co["confirmed"] = True
            co["trial_done"] = True
            tr = co["trace_id"]
            res = compute(sc)
            add_event("consensus", "succeeded", "人工确认约束：" + ("全额前置，峰值周仅保留常规供给" if sc == "promo" and co["consensus_choice"] == "frontload" else ("峰周增产" if sc == "promo" else "按确认订单保障")),
                      {"role": "human", "outputs": {"choice": co["consensus_choice"]}, **_action_ids(sc, STATE, op, tr, "consensus")}, trace_id=tr)
            add_event("trial", "succeeded", f"程序试算完成：{'峰值增量 ' + str(res['extra_needed']) + ' 台，需 ' + str(res['weeks_needed']) + ' 周，首批 ' + res['first_start_week'] + ' 启动' if sc == 'promo' else '确认订单 ' + str(res['orders_total']) + ' 台，建议启动周 ' + ','.join(res['start_weeks']) + '，建议期末 ' + str(res['recommended_ending']) + ' 台'}",
                      {"outputs": {"ending": res["ending"], "production": res.get("production"), "recommended_ending": res.get("recommended_ending")}, "evidence": {"arithmetic": "同源参数重算，不调用真实模型"}, **_action_ids(sc, STATE, op, tr, "trial")}, trace_id=tr)
            if sc == "promo":
                if not res.get("feasible"):
                    co["audit_state"] = "blocked"
                    msg = (f"模拟审计阻断：{'、'.join(res.get('missed_start_weeks') or []) or '启动窗口'} 已错过（当前 {STATE['clock_week']}，不假定已执行），"
                           f"缺口周 {','.join(res.get('shortfall_weeks') or []) or '无'}；不能按当前参数发布，请调整时钟/参数走例外复核。")
                    add_event("audit", "failed", msg,
                              {"outputs": {"feasible": False, "missed_start_weeks": res.get("missed_start_weeks"), "shortfall_weeks": res.get("shortfall_weeks"),
                                           "planned_start_weeks": res.get("planned_start_weeks"), "extra_weeks": res.get("extra_weeks")},
                               "evidence": {"rule": "不假定已错过启动周已执行"}, **_action_ids(sc, STATE, op, tr, "audit")}, trace_id=tr)
                    return done(msg, {"audit_state": "blocked", "derived": res})
                wrong_p = dict(STATE["params"]["promo"], sales_peak=STATE["params"]["promo"]["sales_peak"] + 100)
                wrong = compute_promo(wrong_p, STATE)
                co["wrong_draft_diff"] = {"wrong_sales_peak": wrong_p["sales_peak"], "right_sales_peak": STATE["params"]["promo"]["sales_peak"],
                                          "wrong_ending": wrong["ending"], "right_ending": res["ending"], "wrong_weeks_needed": wrong["weeks_needed"], "right_weeks_needed": res["weeks_needed"],
                                          "wrong_feasible": wrong["feasible"], "right_feasible": res["feasible"],
                                          "wrong_start_weeks": wrong.get("planned_start_weeks"), "right_start_weeks": res.get("planned_start_weeks"),
                                          "wrong_arrival_weeks": wrong.get("planned_arrival_weeks"), "right_arrival_weeks": res.get("planned_arrival_weeks")}
                peak_txt = "/".join(w.split("-")[-1] for w in res.get("peak_weeks") or [])
                add_event("audit", "failed", f"模拟审计退回（首次）：错误草稿把已包含的活动增量再次叠加，{peak_txt} 被写成 {wrong_p['sales_peak']} 台，期末出现负数",
                          {"outputs": {"wrong_draft": co["wrong_draft_diff"]}, "evidence": {"rule": "活动增量不得重复叠加；活动目标为空不叠加"}, **_action_ids(sc, STATE, op, tr, "audit")}, trace_id=tr)
                co["repaired"] = True
                co["audit_state"] = "waiting_recheck"
                add_event("repair", "succeeded", f"模拟修复（有限一次）：回退重复叠加的 {peak_txt} 销售计划为 {STATE['params']['promo']['sales_peak']} 台，保留峰前方案；计划启动周 {','.join(res.get('planned_start_weeks') or [])}，入库周 {','.join(res.get('planned_arrival_weeks') or [])}；展示两版差异",
                          {"outputs": {"diff": co["wrong_draft_diff"], "fixed": True}, "evidence": {"attempt": 1}, **_action_ids(sc, STATE, op, tr, "repair")}, trace_id=tr)
                add_event("recheck", "waiting", "修复版待复审", {"outputs": {"awaiting": "recheck"}, **_action_ids(sc, STATE, op, tr, "recheck")}, trace_id=tr)
                return done("试算完成；模拟审计退回 1 次，已完成修复，请点击复审", {"audit_state": co["audit_state"], "diff": co["wrong_draft_diff"]})
            else:
                if not res.get("feasible"):
                    co["audit_state"] = "blocked"
                    msg = f"模拟审计阻断：试产启动周 {','.join(res.get('missed_start_weeks') or [])} 已错过或库存为负（不假定已执行），需走例外复核。"
                    add_event("audit", "failed", msg,
                              {"outputs": {"feasible": False, "missed_start_weeks": res.get("missed_start_weeks"), "ending": res.get("ending")},
                               "evidence": {"rule": "试产不假定已错过启动周已执行"}, **_action_ids(sc, STATE, op, tr, "audit")}, trace_id=tr)
                    return done(msg, {"audit_state": "blocked", "derived": res})
                add_event("audit", "succeeded", "模拟审计通过：销售预测/销售计划/确认订单分列，期初合格抵扣，分批启动无超产",
                          {"outputs": {"checks": ["三数分列不相加", "期初可用", "库存非负", "提前期2周"]}, **_action_ids(sc, STATE, op, tr, "audit")}, trace_id=tr)
                co["audit_state"] = "passed"
                return done("试算与模拟审计正常通过，可进入人工发布", {"audit_state": "passed"})
        if action == "recheck":
            if sc != "promo" or co["audit_state"] != "waiting_recheck":
                return 409, {"error": "当前无需复审"}
            tr = co["trace_id"]
            co["audit_state"] = "passed"
            res = compute(sc)
            add_event("recheck", "succeeded", "复审通过：修复版不再重复叠加增量，期末库存不为负，转人工发布",
                      {"outputs": {"ending": res["ending"], "feasible": res["feasible"]}, "evidence": {"attempt": 1, "passed": True}, **_action_ids(sc, STATE, op, tr, "recheck")}, trace_id=tr)
            return done("复审通过，可发布销售/生产策略", {"audit_state": "passed"})
        if action == "toggle_branch":
            bid = payload.get("branch_id")
            br = next((b for b in co["branches"] if b["id"] == bid), None)
            if not br:
                return 400, {"error": "分支不存在"}
            if not br["pruned"]:
                remaining = [b for b in co["branches"] if not b["pruned"] and b["id"] != bid]
                if not remaining:
                    return 400, {"error": "至少保留一个可讨论分支"}
                br["pruned"] = True
                if br["selected"]:
                    br["selected"] = False
                    remaining[0]["selected"] = True
                    co["consensus_choice"] = remaining[0]["id"]
                msg = f"剪枝：移除「{br['title']}」，草稿已同步"
            else:
                br["pruned"] = False
                msg = f"增枝：恢复「{br['title']}」，草稿已同步"
            co["trial_done"] = False
            co["audit_state"] = "stale"
            if co["started"]:
                add_event("co_create", "succeeded", "生长树与草稿双向联动：" + msg,
                          {"outputs": {"branches": [{"id": b["id"], "pruned": b["pruned"], "selected": b["selected"]} for b in co["branches"]], "draft": co_draft(sc)}, **_action_ids(sc, STATE, op, trace, "co_create")}, trace_id=co["trace_id"])
                add_event("trial", "waiting", "分支/草稿已变化，旧试算失效，请重新确认并试算",
                          {"outputs": {"stale": True}, **_action_ids(sc, STATE, op, trace, "trial")}, trace_id=co["trace_id"])
            return done(msg, {"branches": co["branches"], "draft": co_draft(sc)})
        if action == "select_branch":
            bid = payload.get("branch_id")
            br = next((b for b in co["branches"] if b["id"] == bid and not b["pruned"]), None)
            if not br:
                return 400, {"error": "分支不存在或已被剪枝"}
            for b in co["branches"]:
                b["selected"] = (b["id"] == bid)
            co["consensus_choice"] = bid
            if sc == "promo":
                STATE["params"]["promo"]["peak_mode"] = "base_only" if bid == "frontload" else "boost"
            else:
                STATE["params"]["trial"]["trial_by_order"] = (bid == "order_guard")
            co["trial_done"] = False
            co["audit_state"] = "stale"
            if co["started"]:
                add_event("co_create", "succeeded", f"草稿选择分支「{br['title']}」，生长树选中与草稿同步更新",
                          {"outputs": {"selected": bid, "draft": co_draft(sc)}, **_action_ids(sc, STATE, op, trace, "co_create")}, trace_id=co["trace_id"])
            return done(f"已选择分支：{br['title']}", {"draft": co_draft(sc)})
        if action == "set_param":
            ps = payload.get("params") or {}
            target = payload.get("scenario", sc)
            if target not in SCENARIOS:
                return 400, {"error": "scenario 非法"}
            prm = STATE["params"][target]
            allowed = set(DEFAULT_PARAMS[target].keys())
            for k, v in ps.items():
                if k not in allowed:
                    return 400, {"error": f"不支持的参数：{k}"}
                if k in ("extra_capacity", "order_w44", "order_w48", "sales_peak"):
                    try:
                        v = int(v)
                    except Exception:
                        return 400, {"error": f"参数 {k} 必须为整数"}
                    if k == "extra_capacity" and not (10 <= v <= 100):
                        return 400, {"error": "extra_capacity 须在 10–100 台/周"}
                    if k in ("order_w44", "order_w48") and v < 0:
                        return 400, {"error": "订单数量不能为负"}
                elif k in ("activity_approved", "opening_usable", "trial_by_order"):
                    v = bool(v)
                elif k == "peak_mode" and v not in ("base_only", "boost"):
                    return 400, {"error": "peak_mode 只能 base_only 或 boost"}
                prm[k] = v
            co_t = STATE["co"][target]
            co_t["trial_done"] = False
            co_t["audit_state"] = "stale"
            add_event("trial", "waiting", "参数已变更，旧试算失效；旧建议失效待复核（历史快照可按旧版本查看），请重新确认/试算后再发布修订",
                      {"material": SCENARIOS[target]["material"], "plant": SCENARIOS[target]["plant"], "vendor": SCENARIOS[target]["vendor"],
                       "operation_id": op, "outputs": {"params": copy.deepcopy(prm)}, "simulated": True}, scenario=target, trace_id=trace)
            if target == "promo" and "activity_approved" in ps:
                if prm["activity_approved"]:
                    msg = "活动审批状态变更：活动恢复为已批准，旧建议待复核；请重新试算后发布修订，不自动覆盖历史"
                else:
                    msg = "活动审批状态变更：当前未批准（待确认），仅提示待确认，不采用增量策略、不撤销原计划；旧建议失效待复核，历史可按旧快照查看"
                add_event("match", "succeeded", msg,
                          {"operation_id": op, "activity": activity_meta("promo", STATE, prm), "outputs": {"activity_approved": prm["activity_approved"], "old_advice_state": "stale"}, "simulated": True}, scenario=target, trace_id=trace)
            return done("参数已更新，旧试算失效；已重算派生结果", {"params": prm, "derived": compute(target)})
        if action == "recompute":
            if not co["confirmed"]:
                return 409, {"error": "请先确认约束并完成首次试算"}
            tr = co["trace_id"]
            if sc == "promo" and not co["repaired"]:
                # 首次试算仍走退回修复流程
                return apply_action(dict(body, operation_id=op + ":first", action="confirm_consensus", payload={}))
            res = compute(sc)
            if sc == "promo" and not res.get("feasible"):
                co["trial_done"] = True
                co["audit_state"] = "blocked"
                msg = (f"按最新参数重算：可增产量 {STATE['params']['promo']['extra_capacity']} 台/周，计划启动周 {','.join(res.get('planned_start_weeks') or [])}；"
                       f"首批 {res.get('first_start_week')} 已错过（当前 {STATE['clock_week']}，不假定已执行），缺口周 {','.join(res.get('shortfall_weeks') or []) or '无'}，模拟审计阻断，需例外复核或把时钟调回可行启动周。")
                add_event("trial", "succeeded", "按最新参数重算完成（模拟程序计算）",
                          {"outputs": {"ending": res["ending"], "planned_start_weeks": res.get("planned_start_weeks"), "extra_weeks": res.get("extra_weeks"),
                                       "missed_start_weeks": res.get("missed_start_weeks"), "shortfall_weeks": res.get("shortfall_weeks")}, **_action_ids(sc, STATE, op, tr, "trial")}, trace_id=tr)
                add_event("audit", "failed", msg,
                          {"outputs": {"feasible": False, "missed_start_weeks": res.get("missed_start_weeks"), "shortfall_weeks": res.get("shortfall_weeks")},
                           "evidence": {"rule": "不假定已错过启动周已执行"}, **_action_ids(sc, STATE, op, tr, "audit")}, trace_id=tr)
                return done(msg, {"derived": res, "audit_state": "blocked"})
            co["trial_done"] = True
            co["audit_state"] = "passed"
            add_event("trial", "succeeded", f"按最新参数重新试算完成（模拟程序计算；启动周 {','.join(res.get('planned_start_weeks') or res.get('start_weeks') or [])}，入库周 {','.join(res.get('planned_arrival_weeks') or [])}）",
                      {"outputs": {"ending": res["ending"], "production": res.get("production"), "recommended_ending": res.get("recommended_ending"),
                                   "planned_start_weeks": res.get("planned_start_weeks"), "planned_arrival_weeks": res.get("planned_arrival_weeks")}, **_action_ids(sc, STATE, op, tr, "trial")}, trace_id=tr)
            add_event("audit", "succeeded", "参数调整后重新审计通过（模拟审计）",
                      {"outputs": {"passed": True}, "evidence": {"rule": "同源参数重算；旧试算已失效"}, **_action_ids(sc, STATE, op, tr, "audit")}, trace_id=tr)
            return done("已按最新参数重新试算并模拟审计通过", {"derived": res})
        if action == "publish_strategy":
            if co["audit_state"] != "passed":
                return 409, {"error": "审计未通过或试算已失效，阻断发布；请先完成试算/复审"}
            if sc == "promo" and not activity_meta("promo", STATE, STATE["params"]["promo"]).get("approved"):
                return 409, {"error": "活动未批准（待确认），不采用增量策略、不撤销原计划；阻断发布"}
            roles = payload.get("roles") or ["sales", "planning"]
            out = []
            tr = co["trace_id"]
            for role in roles:
                if role not in ("sales", "planning"):
                    return 400, {"error": "role 只能 sales 或 planning"}
                entry = strategy_entry(sc, role, STATE, trace_id=tr)
                try:
                    pub = pg_store.publish(entry)
                except Exception as e:
                    return 503, {"error": "独立演示库不可用，发布失败未写入", "detail": str(e)}
                row = pub["row"]
                co["published"][role] = {"strategy_id": row["strategy_id"], "revision_no": row["revision_no"], "entity_key": row["entity_key"]}
                out.append({"role": role, "strategy_id": row["strategy_id"], "revision_no": row["revision_no"], "created": pub["created"], "idempotent": pub["idempotent"]})
                if pub["created"]:
                    add_event("publish", "succeeded", f"人工发布 {'销售' if role == 'sales' else '生产'}建议 {row['strategy_id']} v{row['revision_no']}（已发布未启用）",
                              {"role": role, "strategy_id": row["strategy_id"], "revision_no": row["revision_no"], "outputs": {"active": 0, "entity_key": row["entity_key"]}, **_action_ids(sc, STATE, op, tr, "publish")}, trace_id=tr)
            return done("发布完成（active=0，待人工启用）；历史版本不覆盖", {"published": out})
        if action == "enable_strategy":
            roles = payload.get("roles") or [r for r in ("sales", "planning") if co["published"].get(r)]
            if not roles:
                return 409, {"error": "尚未发布，不能启用"}
            out = []
            tr = co["trace_id"]
            for role in roles:
                rec = co["published"].get(role)
                if not rec:
                    return 409, {"error": f"{role} 尚未发布，不能启用"}
                try:
                    pg_store.enable(rec["strategy_id"], rec["revision_no"])
                except Exception as e:
                    return 503, {"error": "独立演示库不可用，启用失败", "detail": str(e)}
                rec["enabled"] = True
                out.append({"role": role, "strategy_id": rec["strategy_id"], "revision_no": rec["revision_no"], "active": 1})
                add_event("enable", "succeeded", f"人工启用 {rec['strategy_id']} v{rec['revision_no']}（独立演示库原子切换当前版本）",
                          {"role": role, "strategy_id": rec["strategy_id"], "revision_no": rec["revision_no"], "outputs": {"active": 1}, **_action_ids(sc, STATE, op, tr, "enable")}, trace_id=tr)
            return done("已启用；其他 Agent 可读取当前唯一生效版本", {"enabled": out})
        if action == "plan_confirm":
            role = payload.get("role", "sales")
            if role not in ("sales", "planning"):
                return 400, {"error": "role 只能 sales 或 planning"}
            wk = payload.get("week_label") or STATE["clock_week"]
            if wk not in WEEKS:
                return 400, {"error": "week_label 必须在 W39–W50"}
            key = f"{sc}:{role}"
            STATE["plans_confirmed"][key] = {"at": STATE["clock"], "week": wk, "role": role, "scenario": sc,
                                             "material": cfg["material"], "plan_version": payload.get("version_id", "DEMO-V1"),
                                             "trace_id": trace, "simulated": True,
                                             "note": "人工预览并确认后仅写演示内存确认记录，不写业务计划库"}
            add_event("plan_confirm", "succeeded", f"模拟人工确认（{'销售' if role == 'sales' else '计划员'}）：{cfg['product']} {wk}，仅演示内存记录，不写业务计划库",
                      {"role": role, "week_label": wk, "material": cfg["material"], "plan_version": payload.get("version_id", "DEMO-V1"),
                       "outputs": {"confirmed": True, "week_label": wk}, **_action_ids(sc, STATE, op, trace, "plan_confirm")}, trace_id=trace)
            return done("已记录模拟人工确认（不写业务库）", {"role": role, "week_label": wk, "key": key})
        if action == "advance_week":
            idx = WEEKS.index(STATE["clock_week"])
            nidx = min(len(WEEKS) - 1, idx + 1)
            STATE["clock_week"] = WEEKS[nidx]
            STATE["clock"] = WEEK_START[nidx] + "T10:00:00+08:00"
            res = compute(sc)
            util = (res.get("production") or res.get("starts") or [0] * len(WEEKS))[nidx]
            ev = {"week": WEEKS[nidx], "utilization": f"{util}/{(STATE['params'][sc]['capacity_per_week'])}", "simulated_actual": True}
            STATE["monitor"]["weeks"].append(ev)
            act_adv = res.get("activity") if sc == "promo" else None
            extra_txt = ""
            if sc == "promo" and act_adv:
                extra_txt = f"；活动主动感知：{act_adv.get('status_label')}（{'未来/进行中' if act_adv.get('hit') else act_adv.get('message')}）"
            add_event("monitor", "succeeded", f"推进至 {WEEKS[nidx]}（模拟日期）：读取模拟实绩与产能占用{extra_txt}",
                      {"outputs": ev, "activity": act_adv, **_action_ids(sc, STATE, op, trace, "monitor")}, trace_id=trace)
            gap = 0 if res.get("feasible") else 1
            STATE["monitor"]["last_eval"] = {"week": WEEKS[nidx], "target_deviation": gap, "at": STATE["clock"]}
            add_event("evaluate", "succeeded", f"监控评价（模拟）：按期供给{'达标' if gap == 0 else '存在缺口/风险'}，缺证据项标待评价",
                      {"outputs": {"target_deviation": gap, "pending_evidence": ["真实实绩未接入"]}, **_action_ids(sc, STATE, op, trace, "evaluate")}, trace_id=trace)
            return done(f"已推进到 {WEEKS[nidx]} 并完成模拟监控评价", ev)
        return 400, {"error": f"未知 action: {action}"}


# 模块加载即建立独立演示会话（初始种子回放模式）
STATE = init_state()
