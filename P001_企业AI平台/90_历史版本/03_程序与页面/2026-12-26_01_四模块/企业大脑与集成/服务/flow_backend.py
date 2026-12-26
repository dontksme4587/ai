# -*- coding: utf-8 -*-
"""Agent 编排（18863）原流程 API 最小模拟实现：流程目录、设计画布、运行历史与试跑，全部本地模拟且带同一 trace 联动号。"""
import json
from datetime import datetime, timedelta
from urllib.parse import urlparse, parse_qs

import demo_state as ds

EXTRA_RUNS = []
CUSTOM_FLOWS = {}

FLOW_TEMPLATES = {
    "flow_supply_promo": {
        "name": "双十一备料排产联动流程", "scene": "promo",
        "purpose": "按 W40–W43 启动、W42–W45 入库节奏联动库存核查、缺口测算与计划员确认（W45 末 200 台）。",
    },
    "flow_supply_trial": {
        "name": "新品试产排产联动流程", "scene": "trial",
        "purpose": "按 ZERO Air 15 试产确认订单（W44=200、W48=100）触发库存与排产复核，不串用双十一促销增量。",
    },
}


def _now_iso(offset_min=0):
    return (datetime.now() + timedelta(minutes=offset_min)).isoformat(timespec="seconds")


def _flow_def(flow_id):
    if flow_id in CUSTOM_FLOWS:
        return CUSTOM_FLOWS[flow_id]
    info = FLOW_TEMPLATES[flow_id]
    lk = ds.linkage_for(info["scene"])
    is_promo = info["scene"] == "promo"
    nodes = [
        {"id": "start", "type": "start", "title": "周期触发", "name": "周期触发", "x": 420, "y": 60},
        {"id": "n1", "type": "capability", "title": "库存可用量查询", "name": "库存可用量查询", "capabilityId": "cap_supply_stock", "capabilityVersion": "v1",
         "params": {"material": lk["material"], "plant": lk["plant"]}, "x": 420, "y": 200},
        {"id": "n2", "type": "capability", "title": "周计划缺口测算", "name": "周计划缺口测算", "capabilityId": "cap_plan_gap_calc", "capabilityVersion": "v1",
         "x": 420, "y": 340},
        {"id": "n3", "type": "human_task", "title": "计划员复核备料方案", "name": "计划员复核备料方案", "role": "计划员", "assignee": "planning_role",
         "instruction": lk["weeks_summary"], "outputs": [{"name": "review_note", "description": "排产复核结论", "required": True, "type": "string"}], "x": 420, "y": 480},
        {"id": "n4", "type": "human_gate", "title": "计划员确认门", "name": "计划员确认门", "gate": {"mode": "approve_reject"}, "x": 420, "y": 620},
        {"id": "end", "type": "end", "title": "联动下发结束", "name": "联动下发结束", "x": 420, "y": 760},
    ]
    edges = [{"id": "e1", "from": "start", "to": "n1"}, {"id": "e2", "from": "n1", "to": "n2"},
             {"id": "e3", "from": "n2", "to": "n3"}, {"id": "e4", "from": "n3", "to": "n4"}, {"id": "e5", "from": "n4", "to": "end"}]
    return {
        "flowId": flow_id, "version": 1, "status": "published", "name": info["name"], "purpose": info["purpose"],
        "goal": "W45 末备齐 200 台且不突破周产能上限" if is_promo else "按确认订单完成试产交付且不命中促销增量",
        "goalStatus": "active", "creationSource": "manual",
        "budget": {"maxAmount": 100000, "currency": "CNY", "maxRounds": 3},
        "nodes": nodes, "edges": edges, "updatedAt": _now_iso(),
    }


def _layout_for(flow_id):
    fd = _flow_def(flow_id)
    return {n["id"]: {"x": n.get("x", 100 + i * 180), "y": n.get("y", 220)} for i, n in enumerate(fd["nodes"])}


def _flow_card(flow_id):
    info = FLOW_TEMPLATES.get(flow_id, {})
    fd = _flow_def(flow_id)
    now = _now_iso()
    return {
        "flowId": flow_id, "name": fd["name"], "purpose": fd["purpose"], "creationSource": "manual",
        "updatedAt": now, "published": {"version": 1, "status": "published", "updatedAt": now},
        "draft": None, "versions": [{"version": 1, "state": "published"}], "calls": [], "callerCount": 0,
    }


def _make_run(flow_id, trace_id=None, run_id=None):
    info = FLOW_TEMPLATES.get(flow_id, {"name": "自定义产销流程", "scene": ds.current_scene()})
    fd = _flow_def(flow_id) if flow_id in FLOW_TEMPLATES or flow_id in CUSTOM_FLOWS else CUSTOM_FLOWS[flow_id]
    lk = ds.linkage_for(info.get("scene", ds.current_scene()))
    tr = trace_id or lk["trace_id"]
    rid = run_id or lk["flow_run_id"]
    t0 = datetime.now() - timedelta(minutes=5)
    steps = []
    for i, n in enumerate(fd["nodes"]):
        steps.append({
            "id": lk["step_id"] if i == 2 else f"step-{n['id']}", "stepId": lk["step_id"] if i == 2 else f"step-{n['id']}",
            "nodeId": n["id"], "title": n.get("title", n["id"]), "phase": "completed", "status": "succeeded",
            "agent": n.get("role") or ("排产协同 Agent" if n["type"] == "capability" else "系统"),
            "operationId": lk["operation_id"],
            "input": {"material": lk["material"], "plant": lk["plant"], "trace_id": tr},
            "output": {"result": "ok", "trace_id": tr, "flow_run_id": rid, "operation_id": lk["operation_id"],
                       "job_id": lk["job_id"], "call_id": lk["call_id"], "summary": lk["weeks_summary"]},
        })
    return {
        "runId": rid, "id": rid, "flowId": flow_id, "flowName": fd["name"], "version": 1,
        "status": "succeeded", "outcome": "goal_completed", "mode": "simulate",
        "startedAt": t0.isoformat(timespec="seconds"), "finishedAt": (t0 + timedelta(seconds=45)).isoformat(timespec="seconds"),
        "businessOutcome": {"outcome": "goal_completed", "reason": lk["weeks_summary"]},
        "trace_id": tr, "traceId": tr,
        "context": {"trace_id": tr, "operation_id": lk["operation_id"], "job_id": lk["job_id"]},
        "steps": steps,
    }


def _all_runs(flow_id=None):
    runs = []
    for fid in ("flow_supply_promo", "flow_supply_trial"):
        runs.append(_make_run(fid))
    for r in EXTRA_RUNS:
        runs.append(r)
    if flow_id:
        runs = [r for r in runs if r["flowId"] == flow_id]
    # 最新运行排前面（本场景主运行 runId 与当前 linkage.flow_run_id 一致优先，其余按开始时间倒序）
    cur_id = ds.linkage_for()["flow_run_id"]
    def _run_sort_key(r):
        try:
            ts = datetime.fromisoformat(str(r.get("startedAt"))).timestamp()
        except Exception:
            ts = 0.0
        return (0 if r["runId"] == cur_id else 1, -ts)
    runs.sort(key=_run_sort_key)
    return runs


def handle_flow_get(path, query):
    u = urlparse(path)
    p = u.path
    qs = parse_qs(query)
    if p == "/api/health":
        return 200, {"status": "up", "service": "flow-demo-sim"}
    if p == "/api/cobuild/status":
        return 200, {"available": False, "modelConnected": False, "isMock": True, "notice": "未接真实模型，可使用画布编排与本地模拟运行"}
    if p == "/api/judge/status":
        return 200, {"reachable": True, "note": "内置规则模拟审计（非真实模型）"}
    if p == "/api/capabilities":
        return 200, [
            {"id": "cap_supply_stock", "capabilityId": "cap_supply_stock", "name": "周计划物料库存查询", "version": "v1", "description": "查询工厂物料可用库存", "visibility": "enabled"},
            {"id": "cap_plan_gap_calc", "capabilityId": "cap_plan_gap_calc", "name": "周计划缺口测算", "version": "v1", "description": "测算各周备料缺口与到货节奏", "visibility": "enabled"},
            {"id": "cap_bom_expand", "capabilityId": "cap_bom_expand", "name": "BOM 用料展开", "version": "v1", "description": "按 BOM 版本展开关键物料用量", "visibility": "enabled"},
        ]
    if p == "/api/catalog/status":
        return 200, {"configured": True, "available": True, "sources": [{"url": "local-sim", "ok": True}]}
    if p == "/api/flows":
        return 200, [_flow_card(fid) for fid in FLOW_TEMPLATES] + [_flow_card(fid) for fid in CUSTOM_FLOWS]
    if p == "/api/runs":
        fid = (qs.get("flowId") or qs.get("flow_id") or [None])[0]
        return 200, _all_runs(fid)
    if p.startswith("/api/runs/"):
        seg = p.strip("/").split("/")  # api runs <rid> [sub]
        rid = seg[2] if len(seg) > 2 else ""
        sub2 = seg[3] if len(seg) > 3 else ""
        for r in _all_runs():
            if r["runId"] == rid:
                if sub2 == "steps":
                    return 200, {"steps": r.get("steps", []), "flowVersion": r.get("version", 1), "externalCallCount": 3}
                if sub2 == "evidence":
                    st = r.get("steps") or []
                    return 200, {"caller": [{"nodeId": s.get("nodeId"), "input": s.get("input")} for s in st],
                                 "provider": [{"nodeId": s.get("nodeId"), "output": s.get("output")} for s in st],
                                 "matched": True}
                return 200, r
        return 404, {"error": f"未找到运行记录 {rid}"}
    if p.startswith("/api/flows/"):
        parts = p.strip("/").split("/")  # api flows <fid> <sub> ...
        fid = parts[2]
        sub = parts[3] if len(parts) > 3 else ""
        if fid not in FLOW_TEMPLATES and fid not in CUSTOM_FLOWS:
            # 画布默认本地草稿 flowId（如 flow.canvas.draft）无服务端实体时返回空集合而非 404 裸对象，避免前端把错误对象当数组 map
            if sub == "versions":
                return 200, []
            if sub == "layout":
                return 200, {"nodes": {}, "edges": [], "scope": (qs.get("scope") or ["1"])[0], "snapshot": False}
            if sub == "calls":
                return 200, {"scope": "draft", "version": 1, "missing": False, "reason": "", "calls": []}
            if sub == "callers":
                return 200, []
            return 404, {"error": f"流程不存在：{fid}"}
        fd = _flow_def(fid)
        if sub == "":
            return 200, fd
        if sub == "published":
            return 200, fd
        if sub == "draft":
            d = dict(fd, status="draft")
            return 200, d
        if sub == "layout":
            scope = (qs.get("scope") or ["1"])[0]
            return 200, {"nodes": _layout_for(fid), "edges": [], "scope": scope, "snapshot": True}
        if sub == "calls":
            return 200, {"scope": (qs.get("scope") or ["v1"])[0], "version": 1, "missing": False, "reason": "", "calls": []}
        if sub == "callers":
            return 200, []
        if sub == "versions":
            if len(parts) > 4:
                return 200, fd
            return 200, [{"version": 1, "publishedAt": _now_iso(), "status": "published", "state": "published", "definition": fd}]
        if sub == "impact":
            return 200, {"callers": [], "affected": [], "safe": True}
    return None


def handle_flow_post(path, body):
    u = urlparse(path)
    p = u.path
    body = body or {}
    if p in ("/api/runs", "/api/runs/draft-trial"):
        fid = body.get("flowId") or body.get("flow_id") or ds.linkage_for() and (
            "flow_supply_promo" if ds.current_scene() == "promo" else "flow_supply_trial")
        if fid not in FLOW_TEMPLATES and fid not in CUSTOM_FLOWS:
            fid = "flow_supply_promo" if ds.current_scene() == "promo" else "flow_supply_trial"
        run_id = f"fr-ztt-manual-{datetime.now().strftime('%H%M%S%f')[:12]}"
        run = _make_run(fid, run_id=run_id)
        run["mode"] = "simulate" if p == "/api/runs" else "trial"
        if p == "/api/runs":
            EXTRA_RUNS.insert(0, run)
        # 兼容 index.html(raw:true 取 j.data) 与 app.js(自动解包 j.data) 两种读取方式
        return 200, {"ok": True, "data": run, "runId": run["runId"], "status": run["status"], "steps": run["steps"]}
    if p.startswith("/api/runs/"):
        seg = p.strip("/").split("/")
        rid, act = seg[2], (seg[3] if len(seg) > 3 else "")
        target = next((r for r in _all_runs() if r["runId"] == rid), None)
        if target is None:
            return 404, {"ok": False, "error": f"未找到运行记录 {rid}"}
        if act == "replay":
            new_run = json.loads(json.dumps(target, ensure_ascii=False))
            new_run["runId"] = f"fr-ztt-replay-{datetime.now().strftime('%H%M%S%f')[:12]}"
            new_run["id"] = new_run["runId"]
            new_run["mode"] = "replay"
            new_run["originalRunId"] = rid
            new_run["startedAt"] = _now_iso()
            EXTRA_RUNS.insert(0, new_run)
            return 200, {"ok": True, "data": new_run}
        if act in ("gate", "task"):
            return 200, {"ok": True, "data": {"status": target["status"], "steps": target.get("steps", [])}}
        return 404, {"ok": False, "error": f"不支持的运行操作 {act}"}
    if p == "/api/flows":
        fid = f"flow_custom_{len(CUSTOM_FLOWS) + 1}"
        name = str(body.get("name") or f"自定义产销联动流程 {len(CUSTOM_FLOWS) + 1}")
        CUSTOM_FLOWS[fid] = {
            "flowId": fid, "version": 1, "status": "draft", "name": name,
            "purpose": str(body.get("purpose") or "产销计划协同流程"),
            "goal": "", "nodes": [{"id": "start", "type": "start", "title": "开始", "x": 80, "y": 220},
                                   {"id": "end", "type": "end", "title": "结束", "x": 420, "y": 220}],
            "edges": [{"from": "start", "to": "end"}], "budget": {"maxAmount": 100000, "currency": "CNY", "maxRounds": 3},
        }
        return 200, {"flowId": fid, "id": fid, "flow": CUSTOM_FLOWS[fid]}
    if p.startswith("/api/flows/") and p.endswith("/publish"):
        fid = p.strip("/").split("/")[2]
        if fid in CUSTOM_FLOWS:
            CUSTOM_FLOWS[fid]["status"] = "published"
        return 200, _flow_def(fid)
    return None


def auto_real_api(path):
    """自动化任务（18864）原真实只读回查模式的同源 API（返回当前模拟联动 jobs，不伪造外部回执）。"""
    u = urlparse(path)
    p = u.path
    b = ds.bootstrap()
    lk = b["linkage"]
    jobs = []
    for t in b["auto_tasks"]:
        jobs.append({
            "job_id": t["job_id"], "operation_id": t["operation_id"], "trace_id": t["trace_id"],
            "template_name": t["name"], "template_version": "v1", "flow_run_id": lk["flow_run_id"],
            "node_id": lk["step_id"], "shard_no": 0, "round_no": 1,
            "task_status": "succeeded", "status": "succeeded", "biz_result": t["bizResult"],
            "bizResult": t["bizResult"], "created_at": datetime.now().isoformat(timespec="seconds"),
            "scene": b["scene"],
        })
    if p == "/api/health":
        return 200, {"ok": True, "data": {"status": "up", "service": "auto-sim-readback", "note": "本机模拟只读回查"}}
    if p == "/api/jobs":
        return 200, {"ok": True, "data": jobs}
    if p.startswith("/api/operation/"):
        op = p.rsplit("/", 1)[-1]
        for j in jobs:
            if j["operation_id"] == op:
                return 200, {"ok": True, "data": dict(j, steps=[{"name": "模拟执行核查", "operation_id": op, "trace_id": j["trace_id"], "status": "succeeded"}])}
        return 404, {"ok": False, "error": "operation_not_found"}
    return None
