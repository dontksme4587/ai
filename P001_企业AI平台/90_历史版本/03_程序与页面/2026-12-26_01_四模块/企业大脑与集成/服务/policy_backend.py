# -*- coding: utf-8 -*-
"""策略模块端口（18862）原 API 契约最小实现：只返回当前模拟计算状态与显式规则审计替身结果，不调用真实大模型。"""
from datetime import datetime
from urllib.parse import urlparse, parse_qs

import demo_state as ds


def handle_policy_get(path, query):
    u = urlparse(path)
    p = u.path
    qs = parse_qs(query)
    if p == "/api/v1/operator-registry":
        return 200, ds.operator_registry()
    if p.startswith("/api/v1/strategy-results/"):
        rid = p.rsplit("/", 1)[-1]
        ver = (qs.get("version") or ["1"])[0]
        return 200, ds.strategy_result(rid, ver)
    if p == "/api/v1/tasks":
        return 200, {"items": ds.metric_tasks()}
    if p.startswith("/api/v1/tasks/"):
        tid = p.rsplit("/", 1)[-1]
        with ds.LOCK:
            t = ds.RUNTIME["cobuild_tasks"].get(tid)
        if t:
            return 200, t
        # metric_recalc 预置任务详情
        for mt in ds.metric_tasks():
            if mt["task_id"] == tid:
                return 200, dict(mt, output_versions=[{"kind": "snapshot", "ref": "1", "version": "1"}],
                                 finished_at=datetime.now().isoformat(timespec="seconds"))
        return 200, {"task_id": tid, "request_id": f"mr-{ds.current_scene()}-plan-w40", "status": "succeeded",
                     "output_versions": [{"kind": "snapshot", "ref": "1", "version": "1"}],
                     "finished_at": datetime.now().isoformat(timespec="seconds")}
    if p.startswith("/api/v1/metric-results/"):
        rid = p.rsplit("/", 1)[-1]
        return 200, {"request_id": rid, "caliber_version": "v1",
                     "metric_version": {"id": "supply_weekly_plan_calc", "version": "v1"},
                     "run": {"request_id": rid, "status": "succeeded", "snapshot_version": "1",
                             "caliber_version": "v1", "metric_version": {"id": "supply_weekly_plan_calc", "version": "v1"}}}
    if p == "/api/v1/profile-runs":
        # 原画像记录视图期望 {runs: []}；只展示本轮 p28- 前缀记录，空库显示原空态、不塞无关案例
        return 200, {"runs": []}
    if p.startswith("/api/v1/policy-v01/"):
        rest = p[len("/api/v1/policy-v01/"):]
        if rest == "status":
            return 200, ds.policy_v01_status()
        if rest == "sample":
            return 200, ds.policy_v01_sample()
        if rest.startswith("runs/") and "/" not in rest[5:]:
            trace = rest[5:]
            with ds.LOCK:
                run = ds.RUNTIME["policy_v01_runs"].get(trace)
            if run:
                return 200, run
            return 404, {"error": {"code": "NOT_FOUND", "message": f"未找到 trace={trace} 的运行记录（已重置或新开一轮）"}}
    return None


def handle_policy_post(path, body):
    u = urlparse(path)
    p = u.path
    body = body or {}
    if p == "/api/v1/strategy-cobuild":
        now = datetime.now()
        rid = f"cobuild-{ds.current_scene()}-{now.strftime('%H%M%S')}"
        tid = f"task-{rid}"
        task = {"task_id": tid, "request_id": rid, "status": "succeeded",
                "type": "strategy_cobuild", "created_at": now.isoformat(timespec="seconds"),
                "finished_at": now.isoformat(timespec="seconds"),
                "output_versions": [{"kind": "snapshot", "ref": "1", "version": "1"}]}
        with ds.LOCK:
            ds.RUNTIME["cobuild_tasks"][tid] = task
            ds.save_runtime()
        return 200, {"task_id": tid, "request_id": rid, "status": "succeeded"}
    if p == "/api/v1/profile-runs":
        return 503, {"error": {"code": "DEMO_READONLY_PROFILE", "message": "演示环境画像查看已接入真实种子与计算，离线重算任务未启用（未伪造运行结果）。"}}
    if p == "/api/v1/policy-v01/runs":
        run = ds.create_policy_v01_run(body)
        # 场景分流：无解场景如实返回无解，其余返回修复后复审通过闭环
        if body.get("scenario") == "no_solution":
            with ds.LOCK:
                run["outcome"] = "no_solution"
                run["state"]["outcome"] = "no_solution"
                run["state"]["outer"]["no_solution"] = True
                run["state"]["outer"]["winner"] = None
                run["state"]["status_note"] = "在当前阈值约束下没有合格方案，交人工决策（不伪造通过）。"
                ds.save_runtime()
        return 200, {"trace_id": run["trace_id"], "request_id": run["request_id"], "status": run["status"]}
    if p.startswith("/api/v1/policy-v01/runs/") and p.endswith("/counterexample"):
        trace = p[len("/api/v1/policy-v01/runs/"):-len("/counterexample")]
        with ds.LOCK:
            run = ds.RUNTIME["policy_v01_runs"].get(trace)
        if not run:
            return 404, {"error": {"code": "NOT_FOUND", "message": f"未找到运行 {trace}"}}
        base_v = int(body.get("base_version") or 2)
        sentence = str(body.get("recommendation_sentence") or "").strip()
        vs = run["state"]["versions"]
        next_no = max(v["version"] for v in vs) + 1
        st = ds._draft_v2("counterexample")
        st["recommendation_sentence"] = sentence
        st["revision_note"] = f"人工反例复制稿（基于 v{base_v} 仅改建议陈述）"
        good = ("W40" in sentence and "W42" in sentence and "200" in sentence)
        copy_ver = {
            "version": next_no, "kind": "counterexample_copy", "source_version": base_v,
            "status": "passed" if good else "returned", "draft": st,
            "audit": ds._audit_pass(f"{next_no}") if good else ds._audit_fail(),
            "audit_effective_pass": good, "program_findings": [],
        }
        vs.append(copy_ver)
        last_no = next_no
        if good:
            run["outcome"] = "passed"
            run["state"]["outcome"] = "passed"
        else:
            v_rep = {
                "version": next_no + 1, "kind": "repaired", "source_version": next_no,
                "status": "passed", "draft": ds._draft_v2("repaired_counter"),
                "audit": ds._audit_pass(f"{next_no + 1}"), "audit_effective_pass": True, "program_findings": [],
            }
            vs.append(v_rep)
            last_no = v_rep["version"]
            run["outcome"] = "repaired_passed"
            run["state"]["outcome"] = "repaired_passed"
        run["state"]["active_version"] = last_no
        run["state"]["repair"]["used"] = 0 if good else 1
        run["state"]["versions"] = vs
        with ds.LOCK:
            ds.save_runtime()
        return 200, {"version": next_no, "active_version": last_no, "trace_id": trace}
    return None
