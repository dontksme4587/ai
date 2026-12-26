# -*- coding: utf-8 -*-
"""03-自动化 原型测试夹具生成器（仅测试期使用；页面不读取夹具，集成版由 01 服务提供 /demo/v1/state）。

生成的 fixture 严格遵循《共用演示契约》：
  {session_id, revision, clock, scenario, events:[{event_id, seq, scenario, trace_id, phase, status, at, summary, payload}]}
事件按 seq 升序；时间为 ISO 8601 +08:00。
"""
import copy
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
FIX_DIR = os.path.join(os.path.dirname(HERE), "fixtures")
os.makedirs(FIX_DIR, exist_ok=True)


class Ev:
    """按递增 seq 造事件。"""

    def __init__(self, session_id, scenario, trace_id, clock="2026-12-23T10:00:00+08:00"):
        self.session_id = session_id
        self.scenario = scenario
        self.trace_id = trace_id
        self.clock = clock
        self.events = []
        self.seq = 0

    def add(self, event_id, phase, status, at, summary, payload=None, scenario=None, trace_id=None):
        self.seq += 1
        e = {
            "event_id": event_id,
            "seq": self.seq,
            "scenario": scenario or self.scenario,
            "trace_id": trace_id or self.trace_id,
            "phase": phase,
            "status": status,
            "at": at,
            "summary": summary,
            "payload": payload or {},
        }
        self.events.append(e)
        return e

    def dup_last(self, times=1, with_new_seq=False):
        """重复送达：同 event_id 原样再来一遍（默认保持原 seq）。"""
        base = self.events[-1]
        for _ in range(times):
            c = copy.deepcopy(base)
            if with_new_seq:
                self.seq += 1
                c["seq"] = self.seq
            self.events.append(c)

    def state(self, revision=1, scenario=None):
        return {
            "session_id": self.session_id,
            "revision": revision,
            "clock": self.clock,
            "scenario": scenario or self.scenario,
            "events": self.events,
        }


def t(h, m=0):
    return "2026-12-23T%02d:%02d:00+08:00" % (h, m)


PROMO = {"material": "10000003", "plant": "1200", "vendor": "20000003"}
TRIAL = {"material": "10000005", "plant": "1100", "vendor": "20000003"}


def promo_story(ev, base_h=9, with_monitor=False, track=False, with_gap=False):
    """A 双十一备料：图谱写 → 共建（产能倒排 + BOM 试算）→ 审计退回一次 → 修复复审 → 发布 → 启用 → 提报 → 计划确认。"""
    ap = dict(PROMO)
    # 1) 模型发布 → 图谱准备作业（编排）先 running 后 succeeded
    ev.add("ev-A-graph-run", "graph", "running", t(base_h, 0), "读取已发布模型 demo-v1，开始生成图谱快照（模拟）",
           dict(ap, plan_version="demo-v1", template_id="tpl-graph-prep", capability_id="cap.graph_read", instance_id="inst-graph-01",
                inputs={"plan_version": "demo-v1", "material": "10000003", "plant": "1200"},
                operation_id="op:A:graph-prep:001", job_id="job:A:graph-prep:001"))
    ev.add("ev-A-graph-ok", "graph", "succeeded", t(base_h, 2), "图谱准备完成：节点 128、边 342、异常清单 1 条待确认（模拟）",
           dict(ap, plan_version="demo-v1", template_id="tpl-graph-prep", capability_id="cap.graph_read", instance_id="inst-graph-01",
                receipt_id="rcpt-A-graph-001",
                outputs={"snapshot_id": "kg-promo-v1", "nodes": 128, "edges": 342, "anomalies": 1, "pending_confirm": 1},
                evidence={"snapshot_ref": "kg-promo-v1", "source": "已发布模型 demo-v1"},
                operation_id="op:A:graph-prep:001", job_id="job:A:graph-prep:001", simulated=True))
    # 2) 共建流程 flow-A-1111（只建一条流程；步骤与作业同一事件携带编号）
    flow = "flow-A-1111-01"
    ev.add("ev-A-cap-run", "trial", "running", t(base_h, 5), "共建试算：按峰值周（W46–W47）倒排产能，开始测算每周增量与首批启动周（模拟）",
           dict(ap, week_label="2026-W46", plan_version="promo-v1", flow_run_id=flow, step_id="step-cap-backward",
                template_id="tpl-cap-backward", capability_id="cap.supply_trial", instance_id="inst-supply-01",
                inputs={"material": "10000003", "capacity_per_week": 150, "lead_weeks": 2, "peak_mode": "base_only", "peak_weeks": ["W46", "W47"]},
                operation_id="op:A:cap-backward:001", job_id="job:A:cap-backward:001"))
    ev.add("ev-A-cap-ok", "trial", "succeeded", t(base_h, 7), "产能倒排完成：每周多做 50 台，累计 200 台，需 4 周积累（W42–W45 入库），首批最迟 W40 启动（模拟）",
           dict(ap, week_label="2026-W46", plan_version="promo-v1", flow_run_id=flow, step_id="step-cap-backward",
                template_id="tpl-cap-backward", capability_id="cap.supply_trial", instance_id="inst-supply-01",
                receipt_id="rcpt-A-cap-001",
                outputs={"extra_per_week": 50, "extra_total": 200, "weeks": 4,
                         "arrival_weeks": ["W42", "W43", "W44", "W45"],
                         "start_weeks": ["W40", "W41", "W42", "W43"], "first_start": "W40", "peak_mode": "base_only"},
                evidence={"model_version": "demo-v1", "snapshot": "promo-v1", "rows": 9},
                operation_id="op:A:cap-backward:001", job_id="job:A:cap-backward:001", simulated=True))
    ev.add("ev-A-bom-run", "trial", "running", t(base_h, 6), "共建试算：按新增产量拆解组件毛需求（BOM 试算，模拟）",
           dict(ap, week_label="2026-W42", plan_version="promo-v1", flow_run_id=flow, step_id="step-bom-trial",
                template_id="tpl-bom-trial", capability_id="cap.bom_expand", instance_id="inst-bom-01",
                inputs={"material": "10000003", "component": "COMP-1001", "usage_per_unit": 2, "bom_base": 1},
                operation_id="op:A:bom-trial:001", job_id="job:A:bom-trial:001"))
    ev.add("ev-A-bom-ok", "trial", "succeeded", t(base_h, 8), "BOM 试算完成：每台用 2 件，每批新增 50 台 → 每批新增毛需 100 件，不直接生成 PR（模拟）",
           dict(ap, week_label="2026-W42", plan_version="promo-v1", flow_run_id=flow, step_id="step-bom-trial",
                template_id="tpl-bom-trial", capability_id="cap.bom_expand", instance_id="inst-bom-01",
                receipt_id="rcpt-A-bom-001",
                outputs={"component": "COMP-1001", "per_unit": 2, "batch_qty": 50, "gross_qty": 100, "bom_base": 1},
                evidence={"snapshot": "bom-promo-v1", "rows": 3},
                operation_id="op:A:bom-trial:001", job_id="job:A:bom-trial:001", simulated=True))
    # 3) 审计模拟退回一次（流程步骤，不产生作业）、修复、复审
    ev.add("ev-A-audit-fail", "audit", "failed", t(base_h, 10), "模拟审计退回：错误草稿把已包含的活动增量再次叠加，核对不通过（模拟）",
           dict(ap, flow_run_id=flow, step_id="step-audit", plan_version="promo-v1", detail_id="detail-A-audit-1",
                evidence={"finding": "增量重复叠加", "draft": "bad-draft-01"}))
    if with_gap:
        # 额外未产生作业的流程步骤（co_create/consensus），用于验证“不需要作业的步骤不伪造”
        ev.add("ev-A-consensus", "consensus", "succeeded", t(base_h, 11), "用户确认约束：峰值周仅保留常规供给，提前备齐全部增量（人工，模拟）",
               dict(ap, flow_run_id=flow, step_id="step-consensus", role="用户", plan_version="promo-v1"))
    ev.add("ev-A-repair-ok", "repair", "succeeded", t(base_h, 13), "按审计意见修复草稿：移除重复叠加的增量，仅保留一次 200 台（模拟）",
           dict(ap, flow_run_id=flow, step_id="step-repair", plan_version="promo-v1"))
    ev.add("ev-A-recheck-ok", "recheck", "succeeded", t(base_h, 14), "复审通过：逐周库存与两版差异核对一致（模拟）",
           dict(ap, flow_run_id=flow, step_id="step-recheck", plan_version="promo-v1", detail_id="detail-A-recheck-1"))
    # 4) 发布 → 启用（策略启用，不是监控启用）
    ev.add("ev-A-publish", "publish", "succeeded", t(base_h, 16), "销售建议与生产建议分开发布（修订 1，Draft → Published，模拟）",
           dict(ap, flow_run_id=flow, step_id="step-publish", strategy_id="DEMO-1111-P", revision_no=1, role="计划员", plan_version="promo-v1"))
    ev.add("ev-A-enable", "enable", "succeeded", t(base_h, 18), "人工启用策略 DEMO-1111-P（修订 1），启用后才允许其他 Agent 使用（模拟）",
           dict(ap, flow_run_id=flow, step_id="step-enable", strategy_id="DEMO-1111-P", revision_no=1, role="用户", plan_version="promo-v1"))
    # 5) 消费/提报（页面发起，不产生自动化作业）
    ev.add("ev-A-consume", "consume", "succeeded", t(base_h, 20), "计划员在产销工作台提报滚动计划：看到四周各增加 50 台（页面发起，人工确认，模拟）",
           dict(ap, flow_run_id=flow, step_id="step-consume", strategy_id="DEMO-1111-P", revision_no=1, role="计划员",
                plan_version="promo-v1", week_label="2026-W43"))
    # 6) 计划确认：是否配置跟踪决定监控调度
    ev.add("ev-A-plan-confirm", "plan_confirm", "succeeded", t(base_h, 22), "计划员确认滚动计划（plan-1111-v1）；" + ("勾选按周跟踪" if track else "未配置跟踪") + "（模拟）",
           dict(ap, flow_run_id=flow, step_id="step-plan-confirm", strategy_id="DEMO-1111-P", revision_no=1, role="计划员",
                plan_version="plan-1111-v1", detail_id="detail-A-plan-1", track=track))
    if with_monitor:
        add_monitor(ev, scenario="promo", strategy_id="DEMO-1111-P", revision_no=1, flow=flow, base_h=base_h, week="2026-W47",
                    job_prefix="promo", material="10000003", plant="1200")
    return ev


def trial_story(ev, base_h=9, track=True, unknown_receipt=False, resolved=False):
    """B 新品试产：试产确认 → 订单净需求 + 分批试算 → 审计通过（不强制修复）→ 发布/启用 → 计划确认（配置跟踪）→ 推进一周。"""
    ap = dict(TRIAL)
    flow = "flow-B-1105-01"
    ev.add("ev-B-order-run", "trial", "running", t(base_h, 3), "共建试算：按已确认订单到期累计，扣除合格期初与已落实入库（订单净需求，模拟）",
           dict(ap, plan_version="trial-v1", flow_run_id=flow, step_id="step-order-net",
                template_id="tpl-order-net", capability_id="cap.supply_trial", instance_id="inst-supply-01",
                inputs={"material": "10000005", "order_scope": "已确认订单", "opening_policy": "验收合格可用"},
                operation_id="op:B:order-net:001", job_id="job:B:order-net:001"))
    ev.add("ev-B-order-ok", "trial", "succeeded", t(base_h, 5), "订单净需求：已确认订单 W44 200 台、W48 100 台；期初可用 100 台先抵扣，订单口径期末 W44 起为 0（模拟）",
           dict(ap, plan_version="trial-v1", flow_run_id=flow, step_id="step-order-net",
                template_id="tpl-order-net", capability_id="cap.supply_trial", instance_id="inst-supply-01",
                receipt_id="rcpt-B-order-001",
                outputs={"confirmed_orders": [{"week_label": "W44", "qty": 200}, {"week_label": "W48", "qty": 100}],
                         "opening_used": 100, "net_requirement": 300, "ending": 0},
                evidence={"snapshot": "trial-v1", "rows": 9},
                operation_id="op:B:order-net:001", job_id="job:B:order-net:001", simulated=True))
    ev.add("ev-B-batch-run", "trial", "running", t(base_h, 6), "共建试算：先消耗合格期初，按周产能 100、提前期 2 周分批启动（分批试算，模拟）",
           dict(ap, plan_version="trial-v1", flow_run_id=flow, step_id="step-batch-trial",
                template_id="tpl-batch-trial", capability_id="cap.supply_trial", instance_id="inst-supply-01",
                inputs={"material": "10000005", "capacity_per_week": 100, "lead_weeks": 2, "opening_available": 100},
                operation_id="op:B:batch-trial:001", job_id="job:B:batch-trial:001"))
    ev.add("ev-B-batch-ok", "trial", "succeeded", t(base_h, 7), "分批试算完成：先消耗合格期初 100 台，分两批 W42、W46 各启动 100 台，期末余 0（模拟）",
           dict(ap, plan_version="trial-v1", flow_run_id=flow, step_id="step-batch-trial",
                template_id="tpl-batch-trial", capability_id="cap.supply_trial", instance_id="inst-supply-01",
                receipt_id="rcpt-B-batch-001",
                outputs={"batches": [{"week_label": "W42", "qty": 100}, {"week_label": "W46", "qty": 100}],
                         "opening_used": 100, "ending": 0},
                evidence={"snapshot": "trial-v1", "rows": 9},
                operation_id="op:B:batch-trial:001", job_id="job:B:batch-trial:001", simulated=True))
    ev.add("ev-B-audit-ok", "audit", "succeeded", t(base_h, 9), "审计通过：订单口径无超产、期初抵扣有验收依据（正常通过，不强制演修复，模拟）",
           dict(ap, plan_version="trial-v1", flow_run_id=flow, step_id="step-audit", detail_id="detail-B-audit-1"))
    ev.add("ev-B-publish", "publish", "succeeded", t(base_h, 11), "发布试产生产建议（DEMO-TRIAL-P 修订 1，模拟）",
           dict(ap, flow_run_id=flow, step_id="step-publish", strategy_id="DEMO-TRIAL-P", revision_no=1, role="计划员", plan_version="trial-v1"))
    ev.add("ev-B-enable", "enable", "succeeded", t(base_h, 12), "人工启用策略 DEMO-TRIAL-P（修订 1，模拟）",
           dict(ap, flow_run_id=flow, step_id="step-enable", strategy_id="DEMO-TRIAL-P", revision_no=1, role="用户", plan_version="trial-v1"))
    ev.add("ev-B-plan-confirm", "plan_confirm", "succeeded", t(base_h, 14), "计划员确认分批生产计划（plan-1105-v1），配置按周跟踪（模拟）",
           dict(ap, flow_run_id=flow, step_id="step-plan-confirm", strategy_id="DEMO-TRIAL-P", revision_no=1, role="计划员",
                plan_version="plan-1105-v1", detail_id="detail-B-plan-1", track=track))
    if track:
        add_monitor(ev, scenario="trial", strategy_id="DEMO-TRIAL-P", revision_no=1, flow=flow, base_h=base_h, week="2026-W47",
                    job_prefix="trial", material="10000005", plant="1100", unknown_receipt=unknown_receipt, resolved=resolved)
    return ev


def add_monitor(ev, scenario, strategy_id, revision_no, flow, base_h, week, job_prefix, material, plant,
                unknown_receipt=False, resolved=False, enable_event_id=None):
    """监控启用（只建一条调度）+ 推进一周（本期触发 + 关联流程）。"""
    common = {"material": material, "plant": plant, "vendor": "20000003", "strategy_id": strategy_id, "revision_no": revision_no}
    if enable_event_id is None:
        # 注意：启用事件不是策略 enable（已单独存在），以 plan_confirm 配置跟踪 + monitor 专用启用事件表达
        ev.add("ev-%s-monitor-enable" % job_prefix, "enable", "succeeded", t(base_h, 15),
               "策略运行监控（按周）启用：仅创建 1 条周调度，随后每推进一周生成本期触发（模拟）",
               dict(common, template_id="tpl-monitor-weekly", schedule="weekly", enabled=True, flow_run_id=flow,
                    step_id="step-monitor-enable"))
    mon_flow = "flow-mon-%s-W47" % ("1111" if scenario == "promo" else "1105")
    op = "op:%s:monitor:W47" % job_prefix
    jid = "job:%s:monitor:W47" % job_prefix
    ev.add("ev-%s-mon-W47-run" % job_prefix, "monitor", "running", t(base_h, 24),
           "推进一周（2026-W47）：本期触发已生成，模拟读取本周实绩并核对回执（模拟）",
           dict(common, week_label=week, flow_run_id=mon_flow, step_id="step-monitor-read", template_id="tpl-monitor-weekly",
                capability_id="cap.actual_read", instance_id="inst-actual-01",
                inputs={"week_label": week, "strategy_id": strategy_id, "revision_no": revision_no},
                operation_id=op, job_id=jid))
    if unknown_receipt and not resolved:
        ev.add("ev-%s-mon-W47-unknown" % job_prefix, "monitor", "unknown", t(base_h, 26),
               "推进一周（2026-W47）：实绩读取已发出但回执未知，先核实（按原 operation_id 查回原作业，不重试、不重发，模拟）",
               dict(common, week_label=week, flow_run_id=mon_flow, step_id="step-monitor-read", template_id="tpl-monitor-weekly",
                    capability_id="cap.actual_read", instance_id="inst-actual-01",
                    receipt_id=None, receipt_status="unknown",
                    outputs={"week_label": week, "actual_output": None},
                    evidence={"note": "回执未知，待按原操作号核实"},
                    operation_id=op, job_id=jid, simulated=True))
        if resolved:
            pass
        return
    ev.add("ev-%s-mon-W47-ok" % job_prefix, "monitor", "succeeded", t(base_h, 26),
           "推进一周（2026-W47）：本期触发完成，实绩读取回执正常，按期供给与目标偏差待评价（模拟）",
           dict(common, week_label=week, flow_run_id=mon_flow, step_id="step-monitor-read", template_id="tpl-monitor-weekly",
                capability_id="cap.actual_read", instance_id="inst-actual-01",
                receipt_id="rcpt-mon-%s-W47" % ("1111" if scenario == "promo" else "1105"),
                outputs={"week_label": week, "actual_output": 150 if scenario == "promo" else 100, "on_time": True},
                evidence={"snapshot": "actual-%s-W47" % scenario},
                operation_id=op, job_id=jid, simulated=True))


def save(name, state):
    path = os.path.join(FIX_DIR, name)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(state, f, ensure_ascii=False, indent=2)
    print("wrote", name, "events=", len(state["events"]), "bytes=", os.path.getsize(path))


def main():
    # 01) 01 契约样例（与 01-大脑与集成/契约/state.json 同构，仅 1 条 graph 事件）
    ev = Ev("demo-sample-0001", "promo", "trace-sample")
    ev.add("evt-sample-graph-001", "graph", "succeeded", "2026-12-23T10:00:00+08:00",
           "演示样例：读取已发布模型并准备图谱快照（模拟）",
           {"material": "10000003", "plant": "1200", "vendor": "20000003", "plan_version": "demo-v1",
            "flow_run_id": "flow-sample-001", "operation_id": "demo-sample-0001:op-1", "simulated": True})
    save("01_contract_sample.json", ev.state(revision=1))

    # 02) A 全流程（未配置跟踪 → 调度 0；含 1 条重复送达）
    ev = Ev("demo-A-0001", "promo", "trace-A-20261223", clock="2026-12-23T10:22:00+08:00")
    promo_story(ev, track=False, with_gap=True)
    ev.dup_last(1)  # 重复送达最后一条（ev-A-plan-confirm），同 event_id 同 seq
    save("02_promo_full.json", ev.state(revision=2))

    # 03) A 全流程 + 监控启用 + 推进一周（调度 1、本期触发 1）
    ev = Ev("demo-A-0002", "promo", "trace-A-20261223", clock="2026-12-23T10:26:00+08:00")
    promo_story(ev, track=False, with_gap=True, with_monitor=True)
    ev.dup_last(1)
    save("03_promo_monitor.json", ev.state(revision=3))

    # 04) B 全流程（计划确认配置跟踪 → 调度 1；推进一周回执未知 → 待核实）
    ev = Ev("demo-B-0001", "trial", "trace-B-20261223", clock="2026-12-23T10:26:00+08:00")
    trial_story(ev, track=True, unknown_receipt=True)
    save("04_trial_unknown.json", ev.state(revision=4))

    # 05) B 在 04 基础上追加同操作号后续回执（回执未知 → 已核实；同周触发归并保留历史）
    ev = Ev("demo-B-0001", "trial", "trace-B-20261223", clock="2026-12-23T10:31:00+08:00")
    trial_story(ev, track=True, unknown_receipt=True)
    # 在 unknown 后追加 resolved 事件（同 operation_id / job_id）
    mon_flow = "flow-mon-1105-W47"
    ev.add("ev-trial-mon-W47-verified", "monitor", "succeeded", t(9, 30),
           "按原操作号 op:trial:monitor:W47 查回原作业回执：实绩读取完成（核实，不重试、不重发，模拟）",
           dict(TRIAL, strategy_id="DEMO-TRIAL-P", revision_no=1, week_label="2026-W47", flow_run_id=mon_flow,
                step_id="step-monitor-read", template_id="tpl-monitor-weekly", capability_id="cap.actual_read",
                instance_id="inst-actual-01", receipt_id="rcpt-mon-1105-W47", verified=True,
                outputs={"week_label": "2026-W47", "actual_output": 100, "on_time": True},
                evidence={"snapshot": "actual-trial-W47", "verified_by": "按原 operation_id 查回"},
                operation_id="op:trial:monitor:W47", job_id="job:trial:monitor:W47", simulated=True))
    save("05_trial_resolved.json", ev.state(revision=5))

    # 06) 改数场景：A 可增产量 50→40（需 5 周、首批提前至 W39）→ 新作业事件 seq 更大；旧事件保留历史
    ev = Ev("demo-A-0003", "promo", "trace-A-20261223", clock="2026-12-23T10:40:00+08:00")
    promo_story(ev, track=False)
    ev.add("ev-A-cap-change-run", "trial", "running", t(9, 35),
           "现场改数：可增产量从 50 改为 40，按最新参数重算产能倒排（新作业，模拟）",
           dict(PROMO, week_label="2026-W46", plan_version="promo-v2", flow_run_id="flow-A-1111-02", step_id="step-cap-backward",
                template_id="tpl-cap-backward", capability_id="cap.supply_trial", instance_id="inst-supply-01",
                inputs={"material": "10000003", "capacity_per_week": 150, "lead_weeks": 2, "extra_per_week": 40, "peak_mode": "base_only"},
                operation_id="op:A:cap-backward:002", job_id="job:A:cap-backward:002"))
    ev.add("ev-A-cap-change-ok", "trial", "succeeded", t(9, 37),
           "改数后产能倒排完成：每周多做 40 台，需 5 周积累，首批启动提前至 W39（按最新事件，模拟）",
           dict(PROMO, week_label="2026-W46", plan_version="promo-v2", flow_run_id="flow-A-1111-02", step_id="step-cap-backward",
                template_id="tpl-cap-backward", capability_id="cap.supply_trial", instance_id="inst-supply-01",
                receipt_id="rcpt-A-cap-002",
                outputs={"extra_per_week": 40, "extra_total": 200, "weeks": 5,
                         "arrival_weeks": ["W41", "W42", "W43", "W44", "W45"], "start_weeks": ["W39", "W40", "W41", "W42", "W43"],
                         "first_start": "W39", "peak_mode": "base_only"},
                evidence={"model_version": "demo-v1", "snapshot": "promo-v2", "changed": "extra_per_week: 50→40"},
                operation_id="op:A:cap-backward:002", job_id="job:A:cap-backward:002", simulated=True))
    ev.dup_last(2)  # 改数成功事件重复送达 2 条（同 event_id）
    save("06_changed_numbers.json", ev.state(revision=6))

    # 07) 重复事件与多周推进：03 + 重复启用事件（新 event_id）+ 重复 monitor 事件（同 event_id）+ 下一周 W48 新触发
    ev = Ev("demo-A-0004", "promo", "trace-A-20261223", clock="2026-12-23T10:48:00+08:00")
    promo_story(ev, track=False, with_gap=True, with_monitor=True)
    ev.dup_last(1)  # 重复送达 W47 monitor 成功事件
    # 重复启用事件（不同 event_id，同语义）→ 调度仍只 1 条
    ev.add("ev-promo-monitor-enable-dup", "enable", "succeeded", t(9, 27),
           "策略运行监控（按周）重复启用请求：调度已存在，不新增（重复事件，模拟）",
           dict(PROMO, strategy_id="DEMO-1111-P", revision_no=1, template_id="tpl-monitor-weekly", schedule="weekly", enabled=True,
                flow_run_id="flow-A-1111-01", step_id="step-monitor-enable"))
    # 推进下一周 W48 → 新本期触发 + 新关联流程
    ev.add("ev-promo-mon-W48-run", "monitor", "running", "2026-12-23T10:45:00+08:00", "推进一周（2026-W48）：本期触发已生成，模拟读取实绩（模拟）",
           dict(PROMO, strategy_id="DEMO-1111-P", revision_no=1, week_label="2026-W48", flow_run_id="flow-mon-1111-W48",
                step_id="step-monitor-read", template_id="tpl-monitor-weekly", capability_id="cap.actual_read", instance_id="inst-actual-01",
                inputs={"week_label": "2026-W48", "strategy_id": "DEMO-1111-P", "revision_no": 1},
                operation_id="op:promo:monitor:W48", job_id="job:promo:monitor:W48"))
    ev.add("ev-promo-mon-W48-ok", "monitor", "succeeded", "2026-12-23T10:47:00+08:00", "推进一周（2026-W48）：本期触发完成，实绩回执正常（模拟）",
           dict(PROMO, strategy_id="DEMO-1111-P", revision_no=1, week_label="2026-W48", flow_run_id="flow-mon-1111-W48",
                step_id="step-monitor-read", template_id="tpl-monitor-weekly", capability_id="cap.actual_read", instance_id="inst-actual-01",
                receipt_id="rcpt-mon-1111-W48",
                outputs={"week_label": "2026-W48", "actual_output": 150, "on_time": True},
                evidence={"snapshot": "actual-promo-W48"},
                operation_id="op:promo:monitor:W48", job_id="job:promo:monitor:W48", simulated=True))
    ev.dup_last(1)  # W48 成功事件重复送达
    save("07_monitor_dup_weeks.json", ev.state(revision=7))


if __name__ == "__main__":
    main()