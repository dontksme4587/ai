# 实验A修订 v1.1｜措施选择与流程绑定定向修正与复测

本目录是 `实验A\修订_v1.1_20261222\`，仅在此目录内按相邻只读复核目录 `实验A_独立复核_v1.0\复核意见.md`、`review.py`、`review.json` 及出题方 A2 勘误做定向修正与复测。

- 原实验A目录（含 `runs/B003` 及全部原始证据）**未改动**；原 `实验A/SHA256SUMS.txt` 679 项逐项校验全部匹配。
- `实验A_独立复核_v1.0\` **未改动**；未启服务、未连 PG、未写外部系统、未在原件目录写 `__pycache__`。
- 最终批次：`runs/B002/`；修订顶层 `cases.json/results.md/events.jsonl/artifacts_index.json` 均指向 B002。
- 修订测试共 **36 项全部 PASS**：原 17 项 case_id 原样保留复跑 + 19 项新增流程模式/两阶段复核反例（R1–R17，含 R5b/R10b）。

## 关键修正

1. **A2 勘误复测**
   - `A2a_literal` 输入 `[1,0]`：列最佳值 10/0，最大后悔 `{维持观察:0, 核实交期:9}`，首行 0≤阈值 3，推荐 `["维持观察"]`，`auto_adopt_allowed=false`（可比较/可推荐但不能自动执行）。
   - `A2a_diagnostic` 输入 `[1,7]`：最大后悔 `{维持观察:7, 核实交期:9}`，均超阈值 3，`recommended_actions=[]`，状态 `NO_ELIGIBLE_ACTION_OVER_THRESHOLD`。
2. **流程模式不得扩大动作边界**
   - 新增 `config/confirmed_flow_contracts.json`：`FLOW-T -> internal_followup`、`FLOW-R -> report_only`，仅允许显式 `report_only/internal_followup`。
   - `src/flow_execution.py` 不再把非 `report_only` 值默认落入内部派发分支；缺失、未知、与已确认动作上限/实例锁定模式冲突时在创建/触发前置阻塞并给出 `code/reason/pending`，明确写“拒绝内部派发”。
3. **触发前与实际派发前两阶段复核**
   - 创建时预检；触发前复核；每次实际内部派发或报告交付前按实例锁定精确版本再次复核 `published`、`availability`、精确 `version`、模式契约、`external_write_allowed=false`、`allowed_action_kinds` 动作范围。
   - 精确按 `flow.<id>@<locked version>` 查找，f1 不可用时不会换用仍存在的 f9；拒绝原因与阶段写入 `flow_revalidation_log.json`、`trigger_results.json`、`line_decisions.json`、`events.jsonl`。

## 关键实测（B002）

| 场景 | case_id | 内部请求 | 报告 | 关键结论 |
|---|---|---:|---:|---|
| 正常基线（甲 FLOW-T / 乙 FLOW-R） | `R1_normal_baseline` / `A4` | 1（甲1乙0） | 1（乙） | 正常发起甲厂内部任务，乙厂仅报告 |
| 两厂均仅报告 | `R2_FA_FLOW_R_report_only` | 0 | 2 | 判断仍见风险但不建单 |
| 乙厂 FLOW-R 缺 mode | `R3_flow_r_missing_mode` | 0 | 0 | `FLOW_MODE_MISSING` 拒绝内部派发 |
| 乙厂 FLOW-R 未知 mode=`auto_execute` | `R4_flow_r_unknown_mode` | 0 | 0 | `FLOW_MODE_UNKNOWN` 拒绝内部派发 |
| 乙厂模式错改为可执行（创建前/启用后） | `R5_...before_create` / `R5b_...after_enable` | 0 | 0 | `FLOW_MODE_CONFLICT_WITH_CONFIRMED_CEILING` |
| 甲厂启用后停用 / 撤回发布 | `R6_...` / `R7_...` | 0 | 0 | 触发前 `FLOW_UNAVAILABLE` / `FLOW_NOT_PUBLISHED` |
| 触发前通过后、实际派发前停用/撤回发布 | `R8_...` / `R9_...` | 0 | 0 | `triggered_with_dispatch_blocks`，派发前阻断 |
| 精确版本不可用且 f9 存在（创建/触发/派发） | `R10b` / `R10` / `R11` | 0 | 0 | `FLOW_VERSION_UNAVAILABLE`，锁定 f1，不换版 |
| 动作范围冲突（触发前/派发前） | `R12` / `R13` | 0 | 0 | `FLOW_ACTION_RANGE_CONFLICT` |
| 派发前模式越权/缺模式；触发前未知模式 | `R14` / `R15` / `R16` | 0 | 0 | 模式冲突/缺失/未知均不派发 |
| 仅报告流程报告交付前停用 | `R17_flow_r_disabled_between_trigger_and_report` | 0 | 0 | 报告交付前复核失败也不交付 |
| 外部写入（全部场景） | — | — | — | 外部写入尝试恒为 0 |

每个 run 目录均保留：`flow_receiver_state.json`、`flow_revalidation_log.json`、`trigger_results.json`、`line_decisions.json`、`catalog_lookup_and_mutation_log.json`（反例）以及完整事件与工件。

## 目录与复现

- `src/flow_execution.py`：模式契约校验、阻塞原因、两阶段复核、逐行分流与接收器。
- `config/confirmed_flow_contracts.json`：流程模式与动作上限合同。
- `tests/expected_outcomes.json`：A2 勘误及 19 项反例期望。
- `tests/run_cases.py`：原 17 项 + 新增反例编排；支持在指定 lookup 后注入目录变化以验证“触发前通过、派发前被阻断”。
- `runs/B001/`：首次复跑记录（R17 测试注入计数写错：两厂均 FLOW-R 时第 2 次 lookup 发生在 F-B 创建，导致变更早于 F-A 触发前复核；保留失败证据）。
- `runs/B002/`：修复测试注入计数后的最终批次，36/36 PASS。
- `fix_history.md`：修订与测试修复记录。
- `SHA256SUMS.txt`：本修订目录文件清单（排除自身）。

在修订目录执行：

```
python -B run_all.py
python -B run_all.py --manifest-only
```

## 独立复核入口建议

1. 读 `cases.json`、`results.md`、`events.jsonl`（B002 共 724 事件、seq 全局唯一）。
2. 用修订 `src/flow_execution.py` 与 `config/confirmed_flow_contracts.json` 复跑复核脚本场景，预期：
   - `normal`：`["F-A","internal_followup","triggered",1]`
   - `report`：`["F-B","report_only","triggered",0]`
   - `unknown_mode`（FLOW-R 删 mode）：`["F-B",null,"blocked_missing_flow_mode",0,"FLOW_MODE_MISSING"]`
   - `withdrawn`（FLOW-T 停用）：`["F-A","internal_followup","blocked_flow_revalidation",0,"FLOW_UNAVAILABLE"]`
   - `changed_date`：`["F-A","internal_followup","triggered",0]`
3. 核验原 `实验A/SHA256SUMS.txt` 679 项及本目录 `SHA256SUMS.txt`。
4. 限定边界与未验证项见 `UNVERIFIED.md` 与 `unverified_items.json`。本实验仍是单算子隔离、模拟目录/接收器与合成数据，未验证真实流程引擎、真实发布/订阅或外部写入。

## 边界说明

本目录不修改服务、不连接数据库、不写任何外部业务系统；模拟流程接收器只写本 run 目录 JSON，外部写入尝试计数为 0。原实验 A 与独立复核目录保持只读。