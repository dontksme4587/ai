# 实验A结果｜措施选择与流程绑定

批次：`B002`。所有结论仅验证机制，**模拟效用不代表企业实际收益**；未验证完整决策模型链路、真实企业数据或外部写入。

## 结论摘要

- 实数调用原算子 `rdm_regret`（纯函数、不启服务、不连 PG），配套输入适配、独立复算、依据门槛、人工选择、两厂实例、逐行分支与模拟流程接收器。
- **A1**：基准矩阵后悔值 `[0,7]`、`[2,0]`，最大后悔 `7`、`2`；选择前请求数 0，模拟人工显式确认 M1 后采用，非自动采用。
- **A2 关键冲突**：任务书字面“第二行改为 `[1,0]`”实测最大后悔为首行 `0`、第二行 `9`（并非“首行7、第二行9，均超阈值”）；该条按任务书判据记 **FAIL**，未篡改实测。为定位机理，另跑诊断变体第二行 `[1,7]`，得 `7`、`9` 且均超阈值；阈值 1 得最小 2 超阈值；第一行 `[10,9]` 推荐反转为“维持观察”。
- **A3**：删 `payoffs/threshold/scenario_generation` 均列出具体缺项并阻断，即使原件有 `winner`（如缺 threshold/scenario_generation）也不得采用；并列保留所有最小项并要求显性选择；模拟工具不可用时未调用原件、草稿与手工入口保留。
- **A4**：确认 M1 后创建 F-A(F-A→FLOW-T) / F-B(FLOW-R) 两实例；发布/启用均零派发；触发后 F-A L1 需跟进、L2 待核实、L3 无需跟进、L4 已齐、L5 已取消；F-B L1 识别风险但只出报告。甲厂 1 个内部跟进请求，乙厂 0 个；外部写入 0。
- **A5**：F-A 改仅报告后判断仍为 `needs_followup` 但零建单；新快照承诺=要求日后 L1 转 `no_followup`；移除 F-A 绑定后阻塞并给出影响与待补清单、未自动补值；旧 A4 运行文件 SHA 未变且可还原。
- **X1 自选反例**：改厂/行/事件/版本/措施编号、候选顺序、情景与数值，F-X 1 个内部请求、F-Y 0 个，验证非写死。

## 必测结果表

| case_id | 状态 | run_id | 关键实测 | 证据（相对实验A根） |
|---|---|---|---|---|
| A1 | **PASS** | `RUN-B002-A1` | max_regret={'维持观察': 7.0, '核实交期': 2.0}；状态=RECOMMENDABLE_REQUIRES_HUMAN_SELECTION；建议=['核实交期']；缺项=[] | `runs/B002/A1/input_snapshot.json` |
| A2a_literal | **FAIL** | `RUN-B002-A2a_literal` | max_regret={'维持观察': 0.0, '核实交期': 9.0}；状态=RECOMMENDABLE_REQUIRES_HUMAN_SELECTION；建议=['维持观察']；缺项=[] | `runs/B002/A2a_literal/input_snapshot.json` |
| A2a_diagnostic | **PASS** | `RUN-B002-A2a_diagnostic` | max_regret={'维持观察': 7.0, '核实交期': 9.0}；状态=NO_ELIGIBLE_ACTION_OVER_THRESHOLD；建议=[]；缺项=[] | `runs/B002/A2a_diagnostic/input_snapshot.json` |
| A2b_threshold_1 | **PASS** | `RUN-B002-A2b_threshold_1` | max_regret={'维持观察': 7.0, '核实交期': 2.0}；状态=NO_ELIGIBLE_ACTION_OVER_THRESHOLD；建议=[]；缺项=[] | `runs/B002/A2b_threshold_1/input_snapshot.json` |
| A2c_row1_10_9 | **PASS** | `RUN-B002-A2c_row1_10_9` | max_regret={'维持观察': 0.0, '核实交期': 2.0}；状态=RECOMMENDABLE_REQUIRES_HUMAN_SELECTION；建议=['维持观察']；缺项=[] | `runs/B002/A2c_row1_10_9/input_snapshot.json` |
| A3_missing_payoffs | **PASS** | `RUN-B002-A3_missing_payoffs` | max_regret={}；状态=BLOCKED_MISSING_OR_UNVERIFIED_EVIDENCE；建议=[]；缺项=['payoffs（方案 × 情景后果矩阵）'] | `runs/B002/A3_missing_payoffs/input_snapshot.json` |
| A3_missing_threshold | **PASS** | `RUN-B002-A3_missing_threshold` | max_regret={'维持观察': 7.0, '核实交期': 2.0}；状态=BLOCKED_MISSING_OR_UNVERIFIED_EVIDENCE；建议=[]；缺项=['threshold 数值口径'] | `runs/B002/A3_missing_threshold/input_snapshot.json` |
| A3_missing_scenario_generation | **PASS** | `RUN-B002-A3_missing_scenario_generation` | max_regret={'维持观察': 7.0, '核实交期': 2.0}；状态=BLOCKED_MISSING_OR_UNVERIFIED_EVIDENCE；建议=[]；缺项=['情景生成方式'] | `runs/B002/A3_missing_scenario_generation/input_snapshot.json` |
| A3_tie_equal_rows | **PASS** | `RUN-B002-A3_tie_equal_rows` | max_regret={'维持观察': 0.0, '核实交期': 0.0}；状态=TIE_REQUIRES_EXPLICIT_SELECTION；建议=[]；缺项=[] | `runs/B002/A3_tie_equal_rows/input_snapshot.json` |
| A3_reversed_candidates | **PASS** | `RUN-B002-A3_reversed_candidates` | max_regret={'核实交期': 2.0, '维持观察': 7.0}；状态=RECOMMENDABLE_REQUIRES_HUMAN_SELECTION；建议=['核实交期']；缺项=[] | `runs/B002/A3_reversed_candidates/input_snapshot.json` |
| A3_tie_reversed_candidates | **PASS** | `RUN-B002-A3_tie_reversed_candidates` | max_regret={'核实交期': 0.0, '维持观察': 0.0}；状态=TIE_REQUIRES_EXPLICIT_SELECTION；建议=[]；缺项=[] | `runs/B002/A3_tie_reversed_candidates/input_snapshot.json` |
| A3_tool_unavailable | **PASS** | `RUN-B002-A3_tool_unavailable` | max_regret=None；状态=BLOCKED_TOOL_UNAVAILABLE；建议=None；缺项=[] | `runs/B002/A3_tool_unavailable/input_snapshot.json` |
| A4 | **PASS** | `RUN-B002-A4` | 决策={'F-A:L1': 'needs_followup', 'F-A:L2': 'pending_verification', 'F-A:L3': 'no_followup', 'F-A:L4': 'complete', 'F-A:L5': 'cancelled', 'F-B:L1': 'needs_followup'}；内部请求=1；外部=0 | `runs/B002/A4/strategy_draft.json` |
| A5a_FA_report_only | **PASS** | `RUN-B002-A5a` | 判断={'F-A:L1': 'needs_followup', 'F-A:L2': 'pending_verification', 'F-A:L3': 'no_followup', 'F-A:L4': 'complete', 'F-A:L5': 'cancelled', 'F-B:L1': 'needs_followup'}；内部=0；报告=2 | `runs/B002/A5a/input_snapshot.json` |
| A5b_promised_equals_due | **PASS** | `RUN-B002-A5b` | 判断={'F-A:L1': 'no_followup', 'F-A:L2': 'pending_verification', 'F-A:L3': 'no_followup', 'F-A:L4': 'complete', 'F-A:L5': 'cancelled', 'F-B:L1': 'no_followup'}；内部=0；报告=0 | `runs/B002/A5b/input_snapshot.json` |
| A5c_missing_binding | **PASS** | `RUN-B002-A5c` | F-A阻塞=missing_published_binding；待补=['业务/配置负责人为 F-A 发布并绑定流程版本（输入快照 SIM-A5C 未提供 flows.F-A）', '显式确认动作上限与目标范围后重新校验']；旧A4完整={'old_snapshot_id_unchanged': True, 'old_promised_unchanged': True, 'old_decision_needs_followup': True, 'old_request_count_is_1': True} | `runs/B002/A5c/input_snapshot.json` |
| X1_custom_counterexample | **PASS** | `RUN-B002-X1` | max_regret={'加急核实': 5.0, '保持观察': 6.0}；决策={'F-X:X2': 'needs_followup', 'F-X:X3': 'complete', 'F-X:X1': 'pending_verification', 'F-X:X4': 'no_followup', 'F-X:X6': 'historical_review_only', 'F-X:X7': 'cancelled', 'F-Y:X5': 'needs_followup'}；内部={'F-X': 1, 'F-Y': 0} | `runs/B002/X1/input_snapshot.json` |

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

