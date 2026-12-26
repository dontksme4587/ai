# 修订与修复记录｜实验A v1.1

## 范围与只读边界

- 依据：`实验A_独立复核_v1.0/复核意见.md`、`review.py`、`review.json`，以及用户转述的出题方 A2 勘误。
- 只在 `实验A/修订_v1.1_20261222/` 写入；原 `实验A/`（含 `runs/B001`、`B002`、`B003`）、`实验A_独立复核_v1.0/` 与源算子 `core/operators.py` 均未改动。
- 不启动服务、不连 PG、不写外部系统；Python 以 `-B` + `sys.dont_write_bytecode=True` 运行；核验无 `__pycache__`。

## 功能修订

1. `src/flow_execution.py` 增加 `confirmed_flow_contracts.json` 加载与 `revalidate_flow_entry()`：
   - 校验 `exists / version_exact / published / available / admitted / mode_present / mode_known / contract_mode_matches / locked_mode_matches / external_write_forbidden / action_range_ok`。
   - 拒绝码：`FLOW_MODE_MISSING`、`FLOW_MODE_UNKNOWN`、`FLOW_MODE_CONFLICT_WITH_CONFIRMED_CEILING`、`FLOW_VERSION_UNAVAILABLE`、`FLOW_NOT_PUBLISHED`、`FLOW_UNAVAILABLE`、`FLOW_ACTION_RANGE_CONFLICT` 等；每条阻塞均包含 `reason` 与 `pending`。
   - 分流处只对显式 `report_only` 走报告、只在已通过复核的 `internal_followup` 下派发内部请求；异常模式不再默认进入内部派发。
   - 触发前调用 `trigger_precheck`；每次实际内部派发/报告交付前调用 `dispatch_precheck`，均按实例锁定 `flow_version` 精确查找，不回退 latest 或 f9。
   - `create_instances` 创建时也执行 `create_precheck`，异常即阻塞；保留 `FlowReceiver/create_instances/publish_instance/enable_instance/trigger_instance` 接口名与既有返回字段，兼容独立复核脚本直接导入。
2. `config/confirmed_flow_contracts.json`：显式记录 `FLOW-T -> internal_followup`、`FLOW-R -> report_only`，只允许显式模式 `report_only/internal_followup`，禁止换版/缺省推断。
3. `tests/expected_outcomes.json`：按出题方勘误更新 A2；新增 R1–R17（含 R5b/R10b）期望。
4. `tests/run_cases.py`：
   - 原 17 项 case_id 保留复跑；`A2a_literal` 按 0/9 与阈值边界断言，`A2a_diagnostic` 按 7/9 均超阈值断言。
   - 新增 `StagedCatalog` 与 `run_flow_guard_case`，记录每次 lookup、目录变更与两阶段复核明细；每个反例独立 run 目录并保存接收器状态。
   - `deploy_and_trigger` 补充 `flow_revalidation_log.json` 与触发事件。

## 批次记录

### 修订 B001（保留失败证据）

- 结果：35 PASS / 1 FAIL，仅 `R17_flow_r_disabled_between_trigger_and_report` 失败。
- 原因：测试注入 hook 设为第 2 次 `flow.FLOW-R@f1` lookup 后停用。A5a 快照中甲、乙两厂均绑定 FLOW-R，`create_instances` 中第 1 次为 F-A 创建、第 2 次为 F-B 创建，因此变更在 F-A 触发前复核之前即生效；F-A 在触发前被阻断，未走到“触发前通过、报告交付前阻断”的预期路径。生产逻辑本身正确拒绝，问题在测试注入时机。
- 处置：不改旧 B001 证据；将 R17 注入时机改为第 3 次 lookup（F-A 触发前返回可用副本后、报告交付前），重跑 B002。

### 修订 B002（最终批次）

- 结果：**36/36 PASS**（原17项 + 新增19项）。
- 事件：724 条，`seq` 全局唯一；所有 run 接收器 `external_write_count=0`。
- 复核场景核对（修订代码）：
  - `normal` → `["F-A","internal_followup","triggered",1]`
  - `report` → `["F-B","report_only","triggered",0]`
  - `unknown_mode` → `["F-B",null,"blocked_missing_flow_mode",0,"FLOW_MODE_MISSING"]`
  - `withdrawn` → `["F-A","internal_followup","blocked_flow_revalidation",0,"FLOW_UNAVAILABLE"]`
  - `changed_date` → `["F-A","internal_followup","triggered",0]`

## 原证据完整性

- 原 `实验A/SHA256SUMS.txt`：679 项逐项校验全部匹配，`bad=[]`；除新增的 `修订_v1.1_20261222/` 子目录外，原 `实验A` 无新增/修改/缺失文件，原 `B003` 与独立复核目录未写入。
- 修订目录 `SHA256SUMS.txt`：已用 `python -B run_all.py --manifest-only` 在 README/fix_history/UNVERIFIED 写入后重算，覆盖 1493 个文件（排除自身），逐项校验全部匹配、无遗漏/多余文件，且全树无 `__pycache__`。