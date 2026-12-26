# -*- coding: utf-8 -*-
"""刷新可恢复种子导出与契约样例（返工 v2：W39–W50 / 模拟时钟 / 活动感知 / 同源快照 / 同 trace）。只写 01 内文件，不碰 PG 原历史。"""
import json, hashlib, datetime, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "服务"))
import demo_core

def sha(p):
    return hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()

def dump(name, obj):
    p = ROOT / "种子" / name
    p.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")
    return p

st = demo_core.init_state()
entries = demo_core.seed_playback_entries()
pub = demo_core.public_state(st)
up = demo_core.upstream(st)
p1 = dump("seed_playback_entries.json", entries)
p2 = dump("initial_state.json", pub)
p3 = dump("upstream_seed.json", up)

project = ROOT.parent
sources = []
for name in ["雷神产销平衡(2).md", "雷神产销协同工作台数据字典及演示样本.xlsx", "supply-local-1218.zip", "策略字段.json"]:
    p = project / "00-基线" / name
    if p.exists(): sources.append({"file": str(p), "sha256": sha(p)})
act_src = project / "派工" / "05_活动样本.json"
if act_src.exists(): sources.append({"file": str(act_src), "sha256": sha(act_src), "readonly_source": True})
manifest = {
    "note": "种子为可恢复构造物，均来自 00-基线只读资料 + 派工/05 活动样本（只读）；非真实生产数据；返工 v2 口径：W39–W50、模拟时钟 2026-09-28 起（W40 默认）、活动主动感知、同源快照与同 trace。",
    "sources": sources,
    "generated": [
        {"file": str(p1), "sha256": sha(p1)},
        {"file": str(p2), "sha256": sha(p2)},
        {"file": str(p3), "sha256": sha(p3)},
        {"file": str(ROOT / "种子" / "活动样本.json"), "sha256": sha(ROOT / "种子" / "活动样本.json")},
    ],
    "playback_entries": len(entries),
    "schema_version": 2,
    "weeks": demo_core.WEEKS,
    "clock_default": demo_core.CLOCK_DEFAULT,
    "scenarios": {k: {"product": v["product"], "material": v["material"], "plant": v["plant"], "vendor": v["vendor"]} for k, v in demo_core.SCENARIOS.items()},
    "target_week": demo_core.TARGET_WEEK,
    "activity_sample": demo_core._load_activity_sample(),
}
dump("seed_manifest.json", manifest)

# 契约样例（供 02–04/外部只读客户端按新口径核对）
promo = pub["derived"]["promo"]; trial = pub["derived"]["trial"]
contract = {
    "contract_version": "demo-v2.0 (rework 2026-12-23)",
    "updated_at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
    "owner": "01-大脑与集成",
    "rework_basis": "总设计复核/01_独立复核与返工单.md；派工/05_双十一主动感知.md；派工/05_活动样本.json",
    "endpoints": {
        "state": {"method": "GET", "path": "/demo/v1/state", "same_origin": True,
                  "response": "{session_id,revision,clock,clock_week,real_now,clock_note,experience_mode,scenario,weeks(W39–W50),activity:{promo,trial},derived,upstream,co,plans_confirmed,advice_log,events}"},
        "action": {"method": "POST", "path": "/demo/v1/action", "same_origin": True,
                   "request": {"session_id": "必填（demo-supply-0001）", "revision": "必填（当前 revision）", "trace_id": "必填，同号追踪", "operation_id": "必填幂等键", "action": "主线动作名", "payload": "动作参数"},
                   "actions": ["reset_demo", "set_clock_week(W39–W50)", "advance_week", "select_scenario", "set_experience_mode(playback|from_zero)", "set_param", "start_discussion", "start_cocreate", "toggle_branch", "select_branch", "confirm_consensus", "recheck", "recompute", "publish_strategy", "enable_strategy", "plan_confirm", "reset"],
                   "idempotency": "相同 operation_id 重放返回首次结果不推进状态；旧 revision 409 并返回最新 revision。"},
        "strategy": {"method": "GET", "path": "/demo/v1/strategy?scenario=promo|trial&role=sales|planning&week=2026-Wxx",
                     "response": "{ok,matched,blocked,code,reason,strategy_id,revision_no,source,schema_version,plan_version,scope_weeks,effective_at,expires_at,strategy,payload}；只读不写计划；仅返回 schema_version>=2 修正版；旧稿/错稿不再被选中；状态变化导致失效返回 blocked+code。"},
        "advice": {"method": "POST", "path": "/advice", "alias": "/supply/advice", "request": "{version_id:'DEMO-V1',scenario:promo|trial,role:sales|planning,material,plant,vendor,week_label,detail_id?,trace_id?,operation_id?}",
                   "response": "{ok,matched,blocked,code,reason,title,text,strategy_id,revision_no,source,trace_id,operation_id,read_only:true,payload}；按周格与计划版本校验，无关周 week_out_of_scope，版本不符 version_mismatch，参数/活动变化阻断，不返回同一建议；查看同 trace 写 consume 事件并保存旧建议快照；PG 故障返回 503 不回退旧 JSON。"},
        "snapshots": {"method": "GET", "paths": ["/snapshot?version=DEMO-V1", "/supply/snapshot?version=DEMO-V1"],
                     "response": "同源同内容：{success,source,version_id,clock:{clock,clock_date,clock_week,real_now,note},weeks:[W39..W50],week_labels,materials,details(2物料×12周=24),derived,activity,policy}；非 DEMO-V1 返回 404 version_not_found。"}
    },
    "scenarios": {k: {"label": v["label"], "product": v["product"], "subject_code": v["material"], "plant": v["plant"], "vendor": v["vendor"], "strategy_ids": v["strategy_ids"], "target_week": demo_core.TARGET_WEEK[k]} for k, v in demo_core.SCENARIOS.items()},
    "weeks": list(demo_core.WEEKS),
    "week_bounds": {demo_core.WEEKS[i]: {"start": demo_core.WEEK_START[i], "end": demo_core.WEEK_END[i]} for i in range(len(demo_core.WEEKS))},
    "clock": {"default": demo_core.CLOCK_DEFAULT, "clock_week_default": "2026-W40", "rule": "模拟日期从 2026-09-28 起随演示时钟变化，默认 W40；real_now 为真实操作时间；两者明确分列，不用真实日期替代模拟日期。"},
    "activity": {"sample_event_id": "DEMO-2026-1111", "start_date": "2026-11-09", "end_date": "2026-11-22", "material": "10000003", "product": "ZERO 18", "plant": "1200", "vendor": "20000003", "position": "核心主推", "channel": "电商", "target_qty": None, "approved": True,
                 "rule": "按活动起止日与周一到周日交集（含首尾日）推导峰值周 W46/W47，不依赖固定下标；按物料/工厂/OEM 匹配，试产 ZERO Air 15 不命中（not_in_scope）；W48 活动结束后不再作为未来活动（hit=false,ended=true,code=activity_ended）；未批准仅提示待确认、不采用增量策略、不撤销原计划（code=activity_unapproved）；活动目标为空时峰值只来自周计划（200 台/周），不重复叠加。",
                 "promo_default_message": promo["activity"]["message"], "trial_default": {"hit": trial["activity"]["hit"], "code": trial["activity"]["code"], "message": trial["activity"]["message"]}},
    "phase_order": ["graph", "match", "co_create", "evidence", "consensus", "trial", "audit", "repair", "recheck", "publish", "enable", "consume", "plan_confirm", "monitor", "evaluate"],
    "status_values": ["pending", "running", "waiting", "succeeded", "failed", "unknown", "cancelled"],
    "event_fields": {"required": ["event_id", "seq", "scenario", "trace_id", "phase", "status", "at", "summary", "payload"],
                     "optional_payload": ["material", "plant", "vendor", "week_label", "plan_version", "detail_id", "role", "strategy_id", "revision_no", "flow_run_id", "step_id", "operation_id", "job_id", "capability_id", "instance_id", "receipt_id", "inputs", "outputs", "evidence", "activity_ref"]},
    "expected_rework_values": {
        "promo_default_base50": {"planned_start_weeks": promo["planned_start_weeks"], "planned_arrival_weeks": promo["planned_arrival_weeks"], "ending_w45_w46_w47": [promo["ending"][6], promo["ending"][7], promo["ending"][8]], "feasible": promo["feasible"]},
        "promo_extra40": {"planned_start_weeks": ["2026-W39", "2026-W40", "2026-W41", "2026-W42", "2026-W43"], "missed_start_weeks": ["2026-W39"], "ending_w45_w46_w47": [160, 60, -40], "rule": "W40 尚未启动 W39，明确报已错过，不假定 W39 已执行"},
        "promo_boost": {"pre_start_weeks": ["2026-W42", "2026-W43"], "pre_arrival_weeks": ["2026-W44", "2026-W45"], "peak_extra_weeks": ["2026-W46", "2026-W47"], "ending_w45_w46_w47": [100, 50, 0], "feasible": True},
        "promo_w45": {"missed_start_weeks": ["2026-W40", "2026-W41", "2026-W42", "2026-W43"], "ending_w45_w46_w47": [0, -100, -200], "feasible": False},
        "promo_w48": {"hit": False, "ended": True, "code": "activity_ended"},
        "trial_default": {"start_weeks": trial["start_weeks"], "ending_w44_w48": [trial["ending"][5], trial["ending"][9]], "feasible": trial["feasible"]},
        "trial_order250": {"start_weeks": ["2026-W41", "2026-W42", "2026-W46"]}
    },
    "compat_replay_sources": {"seed": "demo_seed_playback（回放体验只启用此类最新 schema>=2 修订）", "cocreate": "demo_co_create（从零共建本次发布并人工启用后才命中）"},
    "simulation_notice": "全部为本地模拟与演示内存/PG 独立演示表；无真实大模型、外部业务调用、真实消息或后台循环；模拟标识与真实报错保留，开发旁白清除。",
    "session_id": pub["session_id"], "revision": pub["revision"], "clock": pub["clock"], "clock_week": pub["clock_week"], "experience_mode": pub["experience_mode"], "scenario": pub["scenario"],
    "events_sample": pub["events"][:3],
}
(ROOT / "契约" / "state.json").write_text(json.dumps(contract, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({"seed_entries": len(entries), "contract_weeks": len(demo_core.WEEKS), "promo_ending_w45_46_47": [promo["ending"][6], promo["ending"][7], promo["ending"][8]], "trial_starts": trial["start_weeks"]}, ensure_ascii=False))