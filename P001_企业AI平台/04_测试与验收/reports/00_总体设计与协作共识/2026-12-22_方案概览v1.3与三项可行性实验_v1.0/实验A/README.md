# 实验A｜决策工具选措施与流程绑定

本目录为共享根 `\\192.168.124.5\sjw-agent-studio`（本机映射 `Z:`）下实验A唯一写入位置。只做任务书 `03_实验A_措施选择与流程绑定.md` 范围；未修改共享样本、专项文档、算子原件、正式路由、数据库或项目服务。

## 当前交付批次

- 最终批次：**`B003`**（`runs/B003/`）；顶部 `cases.json`、`events.jsonl`、`results.md` 指向本批次。
- 历史保留：`runs/B001/` 为测试期望漏字段导致的失败运行（见 `fix_history.md`、`runs/B001/FAILED_RUN.json`）；`runs/B002/` 为修复后运行，均未覆盖。
- 机器可读总入口：`artifacts_index.json`。
- 结果摘要：`results.md`。
- 逐条断言：`cases.json`。
- 事件流：`events.jsonl`（247 条，含全局唯一 `seq` 与 `call_id/parent_call_id`）。
- 未验证项：`UNVERIFIED.md`、`unverified_items.json`。
- 业务/程序职责：`responsibility_matrix.json`。

## 环境与版本

- 操作系统：Windows 11（`Windows-11-10.0.26300-SP0`）。
- Python：`3.13.16`；只用标准库（`json/decimal/datetime/hashlib/pathlib/copy/...`），无第三方依赖、无网络、无 SQLite/PG。
- 原算子：`Z:\企业AI大脑-并行实施\任务35-20261218-v1\A\core\operators.py`，`rdm_regret` 登记版本 `1.0.0`，SHA-256 `34c6897c31a9723c1c99bc239c5050a386ff9074731aef73975d1bad0a45406f`（运行前后一致）。
- 只读依赖：`core/validator.py`、`core/registry.py`、`core/context.py`、`core/canonical.py`；未启服务、未连 PG、未写 `core/__pycache__`（`python -B` + `sys.dont_write_bytecode=True`）。
- 正式契约口径（只读）：`operator-registry-v1`、`CANON-1`、`FMT-1`、`TERMS-V1`。
- 输入母本：`06_共用合成样本.json`，原样快照 `inputs/sample_SIM-01.json`；变体在 `inputs/variants/`，差异见 `inputs/variants/manifest.json`。
- 模拟能力目录：`config/capability_catalog_sim_v1.json`、`config/capability_catalog_tool_unavailable.json`（标明模拟，非真实能力中心）。
- 代码版本：实验配置 `expA-config-v1.0.0`；独立复算 `independent-decimal-v1.0.0`；依据门槛 `expA-evidence-gate-v1.0.0`；实例/流程规则 `expA-outer-rules-v1.0.0`。
- Z 盘核实输出：`evidence/z_drive_check.txt`；环境快照：`evidence/environment_info.json`；原件静态审计：`evidence/operator_static_audit.json`。

## 完整命令

在 PowerShell 中：

```powershell
$env:PYTHONDONTWRITEBYTECODE='1'
Set-Location -LiteralPath 'Z:\企业AI大脑-项目纪实\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\实验A'
python -B run_all.py
```

- 每次完整运行自动取下一个批次号（如 `B004`），**不改写旧 `runs/Bxxx`**；顶部汇总更新为最新批次。
- 仅重算 SHA256 清单：`python -B run_all.py --manifest-only`
- 需要重新派生输入变体（可选）：`python -B prepare_inputs.py`（只写 `inputs/`，不写源目录）。

## 实现与测试源码

| 文件 | 作用 |
|---|---|
| `src/input_adapter.py` | 输入校验、原样快照适配、最小 `param_basis` 与 `operator_args` |
| `src/capability_catalog.py` | 模拟已发布能力目录，按能力 ID + 精确版本查找，不让 AI 运行期选型 |
| `src/operator_bridge.py` | 只读隔离调用真实 `rdm_regret` 纯函数；捕获原始输出/错误/源哈希/缓存写入检查 |
| `src/independent_recompute.py` | 独立 Decimal 复算后悔矩阵/最大后悔；不导入原算子 |
| `src/evidence_check.py` | 缺项依据、阈值比较、并列保留、禁止自动采用的外层规则 |
| `src/strategy_choice.py` | 模拟结构化策略草稿、模拟人工选择记录、业务采用记录 |
| `src/flow_execution.py` | 同策略两厂实例、发布/启用/触发、逐行判断、流程分流、模拟接收器 |
| `src/workflow.py` | 运行目录隔离与事件留痕 |
| `tests/run_cases.py` | A1–A5、自选反例、断言、结果与清单生成（读取期望；业务模块不读） |
| `tests/expected_outcomes.json` | 与业务输入分开存放的期望；A2 字面矛盾单列 |
| `run_all.py` | 唯一复现入口 |

## 目录与证据

- `runs/B003/A1/`：策略草稿、人工选择、采用记录、算子 args/raw output、独立复算、依据检查。
- `runs/B003/A4/`：两厂实例、发布/启用/触发检查点、6 行判断、流程接收器状态（1 个甲厂内部请求、乙厂 0）、外部写入 0。
- `runs/B003/A5a/`：甲厂改仅报告，判断仍风险但零建单。
- `runs/B003/A5b/`：新快照承诺=要求日，判断切换为无需跟进。
- `runs/B003/A5c/`：移除 `flows.F-A`，阻塞+待补清单、未补值、旧 A4 还原校验。
- `runs/B003/X1/`：改编号/顺序/数值的自选反例。
- 每个 run 目录均含 `operator_call_record.json`、`operator_raw_output.json`（或明确未调用说明）、`evidence_check.json`、`selection_record.json`（如有人工选择）、`events.jsonl` 等。
- `SHA256SUMS.txt`：除自身外全部文件 SHA-256 清单。

## 关键结论与异常

1. A1 基准：后悔 `[[0,7],[2,0]]`，最大后悔 7/2，2≤3，可推荐“核实交期”（M1）；选择前请求数 0，人工显式确认后采用，`auto_adopted=false`。
2. **A2 任务书矛盾**：字面把第二行改 `[1,0]` 后，实际后悔矩阵 `[[0,0],[9,0]]`，最大后悔首行 0、第二行 9，并非任务书判据“首行 7、第二行 9，均超阈值”。已在 `cases.json` 保留该字面 case 为 **FAIL**，未伪造 7；另跑 `[1,7]` 诊断变体得 7/9 均超阈值（PASS），并完成阈值 1 与 `[10,9]` 反转测试。
3. A3：缺字段依据来自原件 `spec.pending` 原样记录；缺 threshold/scenario_generation 时原函数仍返回 winner，但外层门槛阻断；并列保留全部最小项，模拟人工显式选择；工具不可用未调用原件，只保留草稿和手工入口。
4. A4：发布/启用零派发；F-A L1 需跟进、L2 待核实、L3 无需、L4 已齐、L5 已取消；F-B L1 识别风险但只出报告；内部请求甲 1 乙 0，外部写入 0。
5. A5：流程切换、判断切换、缺绑定阻塞与旧运行还原均通过。
6. 全部模拟效用与阈值均为测试，不代表企业实际收益。

## 清理说明

- 实验未启动服务、后台线程或监听端口，无进程需终止。
- 所有状态仅在 `实验A/` 内（含失败与历史批次）；未写源目录、未写正式数据库/注册表/项目服务。
- 复核后如需清理，仅移除本 `实验A/` 实验目录即可；不要动共享样本或算子原件。本次交付未清理任何旧运行。