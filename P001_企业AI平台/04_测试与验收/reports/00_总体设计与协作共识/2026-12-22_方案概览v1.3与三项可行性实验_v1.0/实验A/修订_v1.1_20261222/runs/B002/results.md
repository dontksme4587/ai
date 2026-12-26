# 实验A结果｜措施选择与流程绑定（修订v1.1）

批次：`B002`。本目录是 `实验A\修订_v1.1_20261222\` 的定向修正与复测结果；原实验A（含B003）与独立复核目录均未改动。所有结论仅验证机制，**模拟效用不代表企业实际收益**。

## 修订要点

- **A2按出题方勘误**：`[1,0]`列最佳值10/0，最大后悔首行0、第二行9，首行≤阈值3，推荐“维持观察”且不自动执行；`[1,7]`为最大后悔7/9、均超阈值，用于验证均超阈值判据。
- **流程模式约束**：仅接受显式且与 `config/confirmed_flow_contracts.json` 及实例锁定模式一致的 `report_only` / `internal_followup`；缺失、未知、越权/冲突一律拒绝内部派发并在证据中说明原因。
- **两阶段复核**：创建时预检；触发前复核；每次实际内部派发/报告交付前再次按精确版本复核发布状态、可用性、版本、模式与动作范围，不换版。

## 结论摘要

- 原17项case_id全部保留复跑（A1/A2×4/A3×7/A4/A5×3/X1），另增19项流程守卫与两阶段复核反例（R1–R17）。
- 正常基线：甲厂FLOW-T 1个内部请求、乙厂FLOW-R 0个内部请求且1个报告；外部写入0。
- 异常反例：FLOW-R缺模式、未知模式、乙厂模式错改为可执行（创建前/启用后）、甲厂启用后停用/撤回发布/精确版本不可用（f9存在也不换版）/动作范围冲突/未知模式，以及触发前通过后到实际派发前再停用/撤回发布/改版/动作范围冲突/模式冲突/缺模式，均产生0个内部请求并保留拒绝原因。

## 必测结果表

| case_id | 状态 | run_id | 关键实测 | 证据（相对修订目录） |
|---|---|---|---|---|
| A1 | **PASS** | `RUN-B002-A1` | max_regret={'维持观察': 7.0, '核实交期': 2.0}；状态=RECOMMENDABLE_REQUIRES_HUMAN_SELECTION；建议=['核实交期']；缺项=[] | `runs/B002/A1/input_snapshot.json` |
| A2a_literal | **PASS** | `RUN-B002-A2a_literal` | max_regret={'维持观察': 0.0, '核实交期': 9.0}；状态=RECOMMENDABLE_REQUIRES_HUMAN_SELECTION；建议=['维持观察']；缺项=[] | `runs/B002/A2a_literal/input_snapshot.json` |
| A2a_diagnostic | **PASS** | `RUN-B002-A2a_diagnostic` | max_regret={'维持观察': 7.0, '核实交期': 9.0}；状态=NO_ELIGIBLE_ACTION_OVER_THRESHOLD；建议=[]；缺项=[] | `runs/B002/A2a_diagnostic/input_snapshot.json` |
| A2b_threshold_1 | **PASS** | `RUN-B002-A2b_threshold_1` | max_regret={'维持观察': 7.0, '核实交期': 2.0}；状态=NO_ELIGIBLE_ACTION_OVER_THRESHOLD；建议=[]；缺项=[] | `runs/B002/A2b_threshold_1/input_snapshot.json` |
| A2c_row1_10_9 | **PASS** | `RUN-B002-A2c_row1_10_9` | max_regret={'维持观察': 0.0, '核实交期': 2.0}；状态=RECOMMENDABLE_REQUIRES_HUMAN_SELECTION；建议=['维持观察']；缺项=[] | `runs/B002/A2c_row1_10_9/input_snapshot.json` |
| A3_missing_payoffs | **PASS** | `RUN-B002-A3_missing_payoffs` | max_regret={}；状态=BLOCKED_MISSING_OR_UNVERIFIED_EVIDENCE；建议=[]；缺项=['payoffs（方案 × 情景后果矩阵）'] | `runs/B002/A3_missing_payoffs/input_snapshot.json` |
| A3_missing_threshold | **PASS** | `RUN-B002-A3_missing_threshold` | max_regret={'维持观察': 7.0, '核实交期': 2.0}；状态=BLOCKED_MISSING_OR_UNVERIFIED_EVIDENCE；建议=[]；缺项=['threshold 数值口径'] | `runs/B002/A3_missing_threshold/input_snapshot.json` |
| A3_missing_scenario_generation | **PASS** | `RUN-B002-A3_missing_scenario_generation` | max_regret={'维持观察': 7.0, '核实交期': 2.0}；状态=BLOCKED_MISSING_OR_UNVERIFIED_EVIDENCE；建议=[]；缺项=['情景生成方式'] | `runs/B002/A3_missing_scenario_generation/input_snapshot.json` |
| A3_tie_equal_rows | **PASS** | `RUN-B002-A3_tie_equal_rows` | max_regret={'维持观察': 0.0, '核实交期': 0.0}；状态=TIE_REQUIRES_EXPLICIT_SELECTION；建议=[]；缺项=[] | `runs/B002/A3_tie_equal_rows/input_snapshot.json` |
| A3_reversed_candidates | **PASS** | `RUN-B002-A3_reversed_candidates` | max_regret={'核实交期': 2.0, '维持观察': 7.0}；状态=RECOMMENDABLE_REQUIRES_HUMAN_SELECTION；建议=['核实交期']；缺项=[] | `runs/B002/A3_reversed_candidates/input_snapshot.json` |
| A3_tie_reversed_candidates | **PASS** | `RUN-B002-A3_tie_reversed_candidates` | max_regret={'核实交期': 0.0, '维持观察': 0.0}；状态=TIE_REQUIRES_EXPLICIT_SELECTION；建议=[]；缺项=[] | `runs/B002/A3_tie_reversed_candidates/input_snapshot.json` |
| A3_tool_unavailable | **PASS** | `RUN-B002-A3_tool_unavailable` | max_regret=None；状态=BLOCKED_TOOL_UNAVAILABLE；建议=[]；缺项=[] | `runs/B002/A3_tool_unavailable/input_snapshot.json` |
| A4 | **PASS** | `RUN-B002-A4` | 内部=1；按厂={'F-A': 1, 'F-B': 0}；报告=1；外部=0 | `runs/B002/A4/strategy_draft.json` |
| A5a_FA_report_only | **PASS** | `RUN-B002-A5a` | 判断={'F-A:L1': 'needs_followup', 'F-A:L2': 'pending_verification', 'F-A:L3': 'no_followup', 'F-A:L4': 'complete', 'F-A:L5': 'cancelled', 'F-B:L1': 'needs_followup'}；内部=0；报告=2 | `runs/B002/A5a/input_snapshot.json` |
| A5b_promised_equals_due | **PASS** | `RUN-B002-A5b` | 判断={'F-A:L1': 'no_followup', 'F-A:L2': 'pending_verification', 'F-A:L3': 'no_followup', 'F-A:L4': 'complete', 'F-A:L5': 'cancelled', 'F-B:L1': 'no_followup'}；内部=0；报告=0 | `runs/B002/A5b/input_snapshot.json` |
| A5c_missing_binding | **PASS** | `RUN-B002-A5c` | F-A阻塞=missing_published_binding；待补=['业务/配置负责人为 F-A 发布并绑定流程版本（输入快照 SIM-A5C 未提供 flows.F-A）', '显式确认动作上限与目标范围后重新校验']；旧A4完整={'old_snapshot_id_unchanged': True, 'old_promised_unchanged': True, 'old_decision_needs_followup': True, 'old_request_count_is_1': True} | `runs/B002/A5c/input_snapshot.json` |
| X1_custom_counterexample | **PASS** | `RUN-B002-X1` | max_regret={'加急核实': 5.0, '保持观察': 6.0}；决策={'F-X:X2': 'needs_followup', 'F-X:X3': 'complete', 'F-X:X1': 'pending_verification', 'F-X:X4': 'no_followup', 'F-X:X6': 'historical_review_only', 'F-X:X7': 'cancelled', 'F-Y:X5': 'needs_followup'}；内部={'F-X': 1, 'F-Y': 0} | `runs/B002/X1/input_snapshot.json` |
| R1_normal_baseline | **PASS** | `RUN-B002-R1_normal_baseline` | F-A触发=triggered；F-B触发=triggered；内部=1；按厂={'F-A': 1, 'F-B': 0}；报告=1；拒绝/阻断=None；外部=0 | `runs/B002/R1_normal_baseline/input_snapshot.json` |
| R2_FA_FLOW_R_report_only | **PASS** | `RUN-B002-R2_FA_FLOW_R_report_only` | F-A触发=triggered；F-B触发=triggered；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=2；拒绝/阻断=None；外部=0 | `runs/B002/R2_FA_FLOW_R_report_only/input_snapshot.json` |
| R3_flow_r_missing_mode | **PASS** | `RUN-B002-R3_flow_r_missing_mode` | F-A触发=None；F-B触发=blocked_missing_flow_mode；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=None；外部=0 | `runs/B002/R3_flow_r_missing_mode/input_snapshot.json` |
| R4_flow_r_unknown_mode | **PASS** | `RUN-B002-R4_flow_r_unknown_mode` | F-A触发=None；F-B触发=blocked_unknown_flow_mode；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=None；外部=0 | `runs/B002/R4_flow_r_unknown_mode/input_snapshot.json` |
| R5_flow_r_mode_escalated_before_create | **PASS** | `RUN-B002-R5_flow_r_mode_escalated_before_create` | F-A触发=None；F-B触发=blocked_flow_mode_conflict；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=None；外部=0 | `runs/B002/R5_flow_r_mode_escalated_before_create/input_snapshot.json` |
| R5b_flow_r_mode_escalated_after_enable | **PASS** | `RUN-B002-R5b_flow_r_mode_escalated_after_enable` | F-A触发=None；F-B触发=blocked_flow_revalidation；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=None；外部=0 | `runs/B002/R5b_flow_r_mode_escalated_after_enable/input_snapshot.json` |
| R6_flow_t_availability_disabled_before_trigger | **PASS** | `RUN-B002-R6_flow_t_availability_disabled_before_trigger` | F-A触发=blocked_flow_revalidation；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=None；外部=0 | `runs/B002/R6_flow_t_availability_disabled_before_trigger/input_snapshot.json` |
| R7_flow_t_unpublished_before_trigger | **PASS** | `RUN-B002-R7_flow_t_unpublished_before_trigger` | F-A触发=blocked_flow_revalidation；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=None；外部=0 | `runs/B002/R7_flow_t_unpublished_before_trigger/input_snapshot.json` |
| R8_flow_t_disabled_between_trigger_and_dispatch | **PASS** | `RUN-B002-R8_flow_t_disabled_between_trigger_and_dispatch` | F-A触发=triggered_with_dispatch_blocks；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=FLOW_UNAVAILABLE；外部=0 | `runs/B002/R8_flow_t_disabled_between_trigger_and_dispatch/input_snapshot.json` |
| R9_flow_t_unpublished_between_trigger_and_dispatch | **PASS** | `RUN-B002-R9_flow_t_unpublished_between_trigger_and_dispatch` | F-A触发=triggered_with_dispatch_blocks；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=FLOW_NOT_PUBLISHED；外部=0 | `runs/B002/R9_flow_t_unpublished_between_trigger_and_dispatch/input_snapshot.json` |
| R10_flow_t_exact_version_unavailable_before_trigger | **PASS** | `RUN-B002-R10_flow_t_exact_version_unavailable_before_trigger` | F-A触发=blocked_flow_revalidation；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=None；外部=0 | `runs/B002/R10_flow_t_exact_version_unavailable_before_trigger/input_snapshot.json` |
| R10b_flow_t_exact_version_unavailable_at_create | **PASS** | `RUN-B002-R10b_flow_t_exact_version_unavailable_at_create` | F-A触发=blocked_flow_version_unavailable；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=None；外部=0 | `runs/B002/R10b_flow_t_exact_version_unavailable_at_create/input_snapshot.json` |
| R11_flow_t_version_unavailable_between_trigger_and_dispatch | **PASS** | `RUN-B002-R11_flow_t_version_unavailable_between_trigger_and_dispatch` | F-A触发=triggered_with_dispatch_blocks；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=FLOW_VERSION_UNAVAILABLE；外部=0 | `runs/B002/R11_flow_t_version_unavailable_between_trigger_and_dispatch/input_snapshot.json` |
| R12_flow_t_action_range_conflict_before_trigger | **PASS** | `RUN-B002-R12_flow_t_action_range_conflict_before_trigger` | F-A触发=blocked_flow_revalidation；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=None；外部=0 | `runs/B002/R12_flow_t_action_range_conflict_before_trigger/input_snapshot.json` |
| R13_flow_t_action_range_conflict_at_dispatch | **PASS** | `RUN-B002-R13_flow_t_action_range_conflict_at_dispatch` | F-A触发=triggered_with_dispatch_blocks；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=FLOW_ACTION_RANGE_CONFLICT；外部=0 | `runs/B002/R13_flow_t_action_range_conflict_at_dispatch/input_snapshot.json` |
| R14_flow_t_mode_conflict_at_dispatch | **PASS** | `RUN-B002-R14_flow_t_mode_conflict_at_dispatch` | F-A触发=triggered_with_dispatch_blocks；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=FLOW_MODE_CONFLICT_WITH_CONFIRMED_CEILING；外部=0 | `runs/B002/R14_flow_t_mode_conflict_at_dispatch/input_snapshot.json` |
| R15_flow_t_mode_missing_at_dispatch | **PASS** | `RUN-B002-R15_flow_t_mode_missing_at_dispatch` | F-A触发=triggered_with_dispatch_blocks；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=FLOW_MODE_MISSING；外部=0 | `runs/B002/R15_flow_t_mode_missing_at_dispatch/input_snapshot.json` |
| R16_flow_t_unknown_mode_before_trigger | **PASS** | `RUN-B002-R16_flow_t_unknown_mode_before_trigger` | F-A触发=blocked_flow_revalidation；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=None；外部=0 | `runs/B002/R16_flow_t_unknown_mode_before_trigger/input_snapshot.json` |
| R17_flow_r_disabled_between_trigger_and_report | **PASS** | `RUN-B002-R17_flow_r_disabled_between_trigger_and_report` | F-A触发=triggered_with_dispatch_blocks；F-B触发=None；内部=0；按厂={'F-A': 0, 'F-B': 0}；报告=0；拒绝/阻断=FLOW_UNAVAILABLE；外部=0 | `runs/B002/R17_flow_r_disabled_between_trigger_and_report/input_snapshot.json` |

完整逐条断言、预期、实际见 [cases.json](cases.json)；事件见 [events.jsonl](events.jsonl)。

## 两套证据区分

- **原始算子证据**：各 run 目录 `operator_args.json`、`operator_call_record.json`、`operator_raw_output.json`，保留原 `steps/result/spec/value_refs/param_basis` 与源文件 SHA。
- **最终业务采用结果**：各 run 目录 `evidence_check.json`、`strategy_draft*.json`、`selection_record.json`、`adoption_record.json`、`instances*.json`、`line_decisions.json`、`flow_receiver_state.json`。原算子 `winner` 从不直接等于采用。

## 哪些信息必须业务人员给、哪些程序可自动生成

| 类别 | 内容 |
|---|---|
| 业务人员必须给（模拟输入） | 目标、候选措施与状态维持项、情景与互斥定义、效用矩阵、权重、可接受最大后悔阈值及其口径、承诺/要求日事实、甲乙厂范围、允许动作及目标上限、所选流程绑定、人工选择及理由 |
| 程序自动生成 | 结构和权重/维度校验、逐列后悔与最大后悔复算、阈值比较、并列识别、缺项/依据门槛、发布/启用零派发检查、逐行取消/收齐/范围/历史/日期判断、内部请求与回执、审计事件、SHA256 清单 |
| AI 未做 | 本实验未调用大模型；结构化草稿标明模拟/程序生成，不验证 AI 提案质量，不让 AI 运行期选工具或决定业务取舍 |

## 未验证项与边界

详见 [UNVERIFIED.md](UNVERIFIED.md)。重点：未验证整条 Bayes→决策树→RDM 路由、原服务/PG 账本、真实企业数据与成效、真实流程引擎/能力中心、外部写入、并发防重/崩溃恢复、真实人工审批权限、效果归因。

## 复现命令与环境

在实验A根执行 `python -B run_all.py`（每次生成新批次，旧 `runs/<batch>` 保留）；清单用 `python -B run_all.py --manifest-only`。环境与版本见 [evidence/environment_info.json](evidence/environment_info.json) 与 [README.md](README.md)。

