# 实验C 修订v1.2｜业务事件多候选定位（判断/提案/提交前复核共用事件及版本依据）

本目录是 `实验C/修订v1.1` 的独立复核修订版，只补“业务事件多候选定位”。未修改 `实验C/修订v1.1/`、`实验C/` 根旧交付、`ABC独立复核_v1.0/C修订复核/` 复核材料或 `Z:\四方并行实施-20261220-v1\03-自动化` 原件。

- 修订目录：`Z:\企业AI大脑-项目纪实\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\实验C\修订v1.2\`
- 共享根核实：`Z:\` 映射到 `\\192.168.124.5\sjw-agent-studio`
- 最终 M1 反例运行：`RUN-C-20261222T210637-4b4526`（M1 PASS，12/12 断言）
- 回归 R1–R4：`RUN-C-20261222T204958-e2e417`（R1/R2/R3/R4 PASS，26/26 断言）
- 回归 C1–C5：`RUN-C-20261222T205342-52a316`（C1/C2/C3/C4/C5 PASS，41/41 断言）
- M1 独立核查：`verify_m1.py` 10/10 PASS（`evidence/M1独立核查报告.json`）
- 原 C 回归独立核查：`verify_evidence.py` 30/30 PASS（`evidence/C回归_独立核查报告.json`）
- 修订独立核查：`verify_revision.py` 26/26 PASS（`evidence/修订独立核查报告.json`）
- `LATEST_RUN.txt` 当前指向最后执行的 M1 运行；复核时请显式传入上面三个 run_id。

## 1. 修订内容（只在修订v1.2内）

- `src/business.py`
  - 新增 `PENDING_EVENT_DECISION = "pending_event_version_confirmation"`。
  - 新增统一事件解析器 `resolve_event(sample, factory, line_id, event_id)`：在样本企业范围内按工厂/订单行/事件定位候选（动作仍由稳定业务键含动作目的/类型/目标/适用范围区分）；单候选按 `unique_candidate` 定位；多候选只接受样本 `event_version_rules` 中唯一适用的显式版本规则，支持 `explicit_record` 与 `effective_window`，不猜首条或最新。
  - 规则缺失、多条适用规则、规则命中 0/多条，或规则状态无效时返回 `status="ambiguous_pending_confirmation"`、`resolution_basis="missing_unique_version_basis"`/`explicit_rule_invalid_or_not_unique`，输出差异字段、承诺日值、候选摘要、原因和规则轨迹。
  - `evaluate` / `evaluate_resolved`、`build_proposal` 共用同一解析结果；歧义时 `decision=pending_event_version_confirmation`、`action_allowed=false`、`pending_confirmation=true`，提案不生成 plan/操作号。
  - `canonical_plan` 把 `verification_snapshot.event_version_basis` 固化进动作计划；`decision_chain` 记录解析与版本依据。
  - 新增 `pre_submit_recheck(proposal)`：提交前从提案的 `sample_path` 重新解析并比对提案 resolution 与计划中的版本依据；若变成歧义、样本不可读、规则或选中记录摘要变化，返回 `passed=false`，阻止登记和目标提交。
- `src/runtime.py`
  - `submit_proposal` 在 `register_and_submit` 前执行 `pre_submit_recheck`，每次结果写入 `state/pre_submit_rechecks.jsonl` 与 `state/last_pre_submit_recheck.json`；未通过抛 `BusinessRejection`，不进入登记/引擎/目标。
  - `run_proposal_full` 对 `action_allowed=false` 返回零单/待确认字段；提交前复核拒绝时 `registered=false`、`target_dispatched=false`、`zero_order=true`、`pending_confirmation=true`。
- `src/source_worker.py`
  - worker 结果和 chain 增加 `event_identity`、`event_resolution`、`event_version_basis` 与提交前复核记录。
  - 支持测试用可选 `pre_submit_hold_*` 暂停点，用于在提案生成后、提交前原地改变样本以验证复核阻断。
- `run_experiment.py`
  - 新增 `run_m1()` 12 条断言覆盖：正反序歧义阻断、决策指纹/目标日志等价、唯一记录正常、已有动作遇歧义不重复且不覆盖、独立事件不受影响、显式规则选旧有效版本、有效窗口规则、无效规则不回退、提案生成后样本变歧义的提交前复核阻断。
  - 默认 cases 改为 `M1,R1,R2,R3,R4,C1,C2,C3,C4,C5`；R1–R4 与 C1–C5 原场景保留。
- `verify_m1.py`（新增）
  - 仅用标准库，直接读取原始样本、`target_wal.jsonl`、`target_state.json`、`action_registry.json`、worker 结果、复核日志，独立重算 M1 全部场景与正反序等价性，不信任 cases 摘要。
- `verify_evidence.py`、`verify_revision.py` 从 v1.1 原样复制，未修改。

## 2. 执行顺序与复核命令

实际执行顺序：先 M1 新反例 → R1–R4 回归 → C1–C5 回归 → 三个独立核查；因最终 M1 需补充落盘 `evaluate_result.json` 原始评估证据，最后重跑了 M1（并在之后重跑独立 M1 核查）。

```powershell
$rev = 'Z:\企业AI大脑-项目纪实\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\实验C\修订v1.2'
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:PYTHONIOENCODING = 'utf-8'
Set-Location -LiteralPath $rev

# 1) M1 新反例（最终运行）
python .\run_experiment.py --cases M1

# 2) R1–R4 回归
python .\run_experiment.py --cases R1,R2,R3,R4

# 3) C1–C5 回归
python .\run_experiment.py --cases C1,C2,C3,C4,C5

# 4) 独立核查（显式指定运行号）
python .\verify_m1.py --m-run RUN-C-20261222T210637-4b4526 --out evidence\M1独立核查报告.json
python .\verify_evidence.py --run-id RUN-C-20261222T205342-52a316 --out evidence\C回归_独立核查报告.json
python .\verify_revision.py --r-run RUN-C-20261222T204958-e2e417 --c-run RUN-C-20261222T205342-52a316 --out evidence\修订独立核查报告.json
```

## 3. 目录与关键原始证据

```
修订v1.2/
├─ README.md、结果.md、未验证项.md、失败运行与修复记录.md
├─ SHA256SUMS.txt
├─ run_experiment.py、verify_m1.py、verify_evidence.py、verify_revision.py
├─ config_snapshot.json、LATEST_RUN.txt、cases.json 等顶层最后运行副产物
├─ src/、adapter/、inputs/
├─ evidence/
│  ├─ M1独立核查报告.json            # verify_m1.py 10/10
│  ├─ M1_原始目标计数与断言.json      # 原始WAL/登记表/断言摘要
│  ├─ C回归_独立核查报告.json         # verify_evidence.py 30/30
│  ├─ 修订独立核查报告.json           # verify_revision.py 26/26
│  ├─ 最终运行索引.json
│  └─ 环境与映射核实.txt
└─ runs/
   ├─ RUN-C-20261222T204812-968b8b/  # 首次 M1 PASS（12/12；之后仅补 M1 评估证据文件）
   ├─ RUN-C-20261222T204958-e2e417/  # R1–R4 回归 PASS（26/26）
   ├─ RUN-C-20261222T205342-52a316/  # C1–C5 回归 PASS（41/41）
   └─ RUN-C-20261222T210637-4b4526/  # 最终 M1 PASS（12/12；最完整原始证据）
```

M1 关键原始文件位于 `runs/RUN-C-20261222T210637-4b4526/m1/`：`order_comparison.json`、`m1_multi_candidate_evidence.json`、各场景 `sample*.json`、`evaluate_result.json`、`configs/w1.result.json`（existing_amb 还有 `w2/w3.result.json`）、`state/action_registry.json`、`state/pre_submit_rechecks.jsonl`、`target/target_wal.jsonl`、`target/target_state.json`。

## 4. 隔离与环境说明

- 执行环境：Windows 本机，PowerShell 7.6.4，Python 3.13，仅标准库，无第三方依赖；未在 `C:\sjw-agent-studio` 创建项目文件。
- 共享盘核实：`Z:\` 映射到 `\\192.168.124.5\sjw-agent-studio`；所有新增代码、状态、运行、证据只写入 `实验C/修订v1.2/`。
- 只启动回环实验目标服务与实验子进程；不访问外网、ERP、真实业务系统、真实用户数据或外发消息；未调用大模型；未改正式产品。
- 03 源文件只读导入；`config_snapshot.json` 记录源文件 SHA256，独立核查重新校验未改动。母本快照与 `06_共用合成样本.json` SHA256 一致。
- 所有运行目录（含中间通过 `RUN-C-20261222T204812-968b8b`）保留，未删除、未改写旧批次、v1.1 或复核材料。