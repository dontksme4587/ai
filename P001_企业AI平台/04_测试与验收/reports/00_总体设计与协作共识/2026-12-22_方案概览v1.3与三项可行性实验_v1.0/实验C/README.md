# 实验C README｜并发防重、写后断线与反向追溯

最终交付运行：`RUN-C-20261222T182858-51604c`（见 `LATEST_RUN.txt`、`run_manifest_latest.json`）。
本实验只验证机制，不构成原型验收、引擎选型或生产可靠性结论；20 轮为实验抽样，不代表外部系统无条件恰好一次。

## 1. 环境与路径核实

- 执行机：Windows 本机（PowerShell 7.6.4），Python 3.13.16（`python`，`MSC v.1944 64bit`），仅用标准库，无第三方依赖。
- 共享根核实：`Get-PSDrive Z` 显示 `DisplayRoot = \\192.168.124.5\sjw-agent-studio`，与任务书一致；所有代码、输入、状态、证据均写在 `Z:\企业AI大脑-项目纪实\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\实验C\`。
- 未在 `C:\sjw-agent-studio` 另建基线；未连接运行中的项目服务；未写正式数据库、注册表、白名单或 03 源目录缓存；始终设置 `PYTHONDONTWRITEBYTECODE=1` 与 `sys.dont_write_bytecode=True`。
- 只启动实验自己的回环目标服务与实验子进程；监听 `127.0.0.1:0` 空闲端口；不访问外网、ERP、真实用户数据或外发消息。

### 输入与 03 只读复用

- 母本：`Z:\企业AI大脑-项目纪实\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\06_共用合成样本.json`
  - SHA256 `ad4f074fd668aea3df14ad7c66329fccc2fff8ee94dabe9f9ae4fb63424e934b`
  - 输入快照 `inputs/母本快照_06_共用合成样本.json` 与母本字节一致；`verify_evidence.py` 与运行时均校验未改动。
- 变体（差异保留在 `inputs/输入快照与变体清单.json`）：
  - `变体_跨厂允许内部任务.json`：`snapshot_id` 改为 `SIM-01-CROSSFACTORY-VARIANT`，`F-B` 的流程由 `FLOW-R` 改为 `FLOW-T`（明确允许内部任务）。
  - `变体_自选反例_改编号顺序数值.json`：重排/改编号/改数值，`F-A L9 EV-A9 ordered=180 received=55 due=2026-12-28 promised=2026-12-30`。
- 03 自动化只读复用（`src/engine_factory.py` 只读导入，不改原件）：

| 03 源文件 | SHA256 | 字节数 |
|---|---|---:|
| `engine/engine.py` | `d38c33c9b5c040a260f75a1f552c9af8902fbfe5a97053db5c66b65c61b3bee4` | 28379 |
| `engine/contracts.py` | `8d3d96301f5e62026feb3eda82370851cf0f536a6b4355ef92843d292d424b98` | 10812 |
| `engine/reverify.py` | `38e2fd3d3a23bfa1df339aaac49818f11a5642cbc1df3dbee16d31556e281b3a` | 3886 |
| `engine/templates.py` | `c1bcb9d90d0f1f1176034ee447105e2e64580e2079e6bd8ebbbc9e0a4fe75519` | 4803 |
| `stub/enterprise_api_stub.py` | `9be936430612f569af79608a12627f529f646855ad0ca2329db718c36f0085d2` | 8613 |

## 2. 已有代码 / 替身 / 新增逻辑边界

**原样复用（03 真实引擎入口，只读导入）**
- `JobEngine.submit / run / query_by_operation / recover / reconcile` 与 `TaskEnvelope`、`TaskResult`、`contracts.py`、`reverify.py`、`templates.py`。
- 适配原因：SMB 上不可靠依赖 SQLite WAL，故在导入后将 `engine.engine.Store` 猴补丁替换为 `src/durable_store.py` 的 `DurableJsonStore`（JSON 状态文件、文件锁、事件号与 `job_history`、`business_ledger` 接口兼容），`engine.py` 等原件保持不变。
- 正式白名单未扩展；实验模板独立放在 `adapter/templates/internal-followup/v1.json`（`template_id=internal-followup, version=v1, env=EXP-C-ISOLATED, auth_ref=AUTH-EXP-C-APPROVED`），仅在实验 `adapter/` 根下加载。

**独立替身**
- `src/target_service.py`：独立进程模拟目标（不与执行方共用事务），持久化自有 `target/target_wal.jsonl` 与 `target/target_state.json`，监听回环 HTTP；两模式：
  - `idempotent_queryable`：按 `operation_id` 防重；同参返回原回执且不新增记录/不推进；同 op 异参返回 409；`GET /query_by_operation` 可查单。
  - `non_dedupe_no_query`：不防重、不能查单（查询 501 `query_not_supported`），每次提交新增记录并推进。
  - 故障注入按启动前 `--faults-file` 的 `event_id` 配置：`pause_after_commit`、`drop_reply_after_commit`、`wrong_identity_receipt`、`hold_before_commit`（等 `release_file`）。
- `adapter/executors/internal_followup.py`：隔离执行器，只通过 HTTP 与目标服务通信，不读取目标状态文件；将收到的回执登记到 `receipt_inbox.jsonl`；通信异常抛 `CommunicationError`。
- `adapter/executors/internal_followup_verify.py`：独立核验器；claimed `applied` 时逐字段核对回执身份（错误身份返回 `False` 且理由含“回执身份不一致（identityMatch=false）”）；查单模式再查目标核对 receipt/记录身份与推进次数。
- `adapter/stub/enterprise_api_stub.py`：供 03 `reconcile` 调用的隔离查询 stub，调用目标 `/query_by_operation`，无查单模式返回 `unknown` 不写入。
- `source_worker.py`、`run_job_worker.py`、`restart_reconcile.py`、`receipt_callback.py`、`stop_worker.py`、`withdraw_worker.py`：分别承担并发来源/执行/重启对账/迟到回执/停止/来源撤回角色；`runs/<run_id>/c5/decision_basis/` 中的依据文件只是“模拟决策依据测试副本”（明确标记非真实模型输出、未调用 AI）。

**新增逻辑**
- `src/common.py`（文件锁、原子写、带序号 JSONL 追加、进程工具）、`src/business.py`（样本读取、规则评估、规范化计划、业务意图键、操作号派生、九环决策链）、`src/registry.py`（动作登记/来源关联：发起/复用/同源重投/同意图异参拒绝、撤回）、`src/runtime.py`、`src/engine_factory.py`、`src/durable_store.py`、`src/conflict_probe.py`、`src/c5_finalize.py`、`src/reverse_query.py`、`src/prepare_inputs.py`、`src/lock_probe.py`。
- 编排入口 `run_experiment.py`；独立核查入口 `verify_evidence.py`（仅标准库、独立从 `target_wal.jsonl` 重算计数，不信任 `target_state` 摘要）。
- 期望与业务代码分离：业务代码不读 `cases.json`/期望字段；样本中的 `evaluation` 仅用于复评阶段按样本取值；变体差异只放入输入变体文件。

## 3. 目录结构

```
实验C/
├─ README.md、结果.md、失败运行与修复记录.md
├─ cases.json                  # C1–C5 每项预期/观测/断言/状态/证据路径
├─ events.jsonl                 # 最新全量运行事件（每事件含seq/时间/组件/业务关联ID/步骤/状态/原因）
├─ 逐轮统计_C1.json             # 逐轮统计（30轮；另在 c1/逐轮统计_C1.jsonl）
├─ run_manifest_latest.json、config_snapshot.json、LATEST_RUN.txt
├─ 独立核查报告.json            # verify_evidence.py 输出（evidence/ 与 run 目录也有副本）
├─ SHA256SUMS.txt
├─ run_experiment.py、verify_evidence.py
├─ src/                         # 支撑源码与独立脚本
├─ adapter/                     # 隔离模板/执行器/核验器/查询stub
├─ inputs/                      # 母本快照、两个变体、清单
├─ evidence/                    # 反查示例（按操作号/按回执号，JSON+MD）、独立核查报告
└─ runs/
   ├─ _lock_probe_share/        # 修复前锁探针失败证据（118/200）
   ├─ _lock_probe_share2/       # 修复后锁探针成功证据（200/200）
   ├─ RUN-C-20261222T181411-e474ab/  # 失败运行（SMB序号文件os.replace）
   ├─ RUN-C-20261222T181808-99bd8d/  # 失败运行（60ms延迟到达顺序抖动，主动中止保留）
   ├─ RUN-C-20261222T182523-5b243d/  # C2–C5调试运行
   └─ RUN-C-20261222T182858-51604c/  # 最终全量运行（C1–C5全PASS）
```

## 4. 完整可重复执行命令

在普通 PowerShell 7 中执行（无需管理员权限；仅操作 `Z:\...\实验C`）：

```powershell
$base = 'Z:\企业AI大脑-项目纪实\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\实验C'
$env:PYTHONDONTWRITEBYTECODE = '1'
Set-Location -LiteralPath $base

# 1) 一键重跑 C1–C5（每次自动生成新 run_id，不覆盖旧运行）
python "$base\run_experiment.py"

# 2) 独立证据核查（默认读取 LATEST_RUN.txt；退出码 0=PASS）
python "$base\verify_evidence.py"
```

- 说明：`run_experiment.py` 默认执行全部 C1–C5，并自动：确认/生成输入快照与变体、写入 `config_snapshot.json`、在新 run 内重跑共享锁探针（8进程×25次）、启动独立目标与来源进程、保存原始日志、汇总写 `cases.json`/`events.jsonl`/`逐轮统计_C1.json`/`run_manifest_latest.json`/`LATEST_RUN.txt` 以及反查示例。
- 调试可加 `--cases C2,C3,C4,C5` 只跑子集；正式复核请用无参数默认全量命令。
- `verify_evidence.py` 可加 `--run-id RUN-C-...` 指定历史运行；输出到 `实验C/evidence/独立核查报告.json`、`实验C/独立核查报告.json` 与 `runs/<run_id>/独立核查报告.json`。

## 5. 清理说明

- 目标进程与所有 worker 均由 `run_experiment.py` 启动并登记；正常结束与异常 `finally` 中只终止本次启动的 `Popen`（任务书要求 C2 终止旧执行进程也使用已登记的旧 PID），不按进程名全局清理、不触碰项目服务或其他用户进程。
- 所有 `runs/<run_id>/`、失败运行和锁探针目录全部保留用于独立复核，本实验不自动删除。
- 手工确认残留（只读检查，不自动杀）：`Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'python.exe' -and $_.CommandLine -match '实验C' }`；最终全量运行结束与核查后未发现残留的 `target_service.py`/`source_worker.py`/`run_experiment.py` 进程。
- 未修改 03 源目录；若需恢复，仅删除本实验 `实验C\` 下新建内容即可（不得删除或改动包内其他实验目录与母本）。

## 6. 文件哈希

`SHA256SUMS.txt` 按 `实验C\` 相对路径列出源码、适配器、输入快照、结果文档、`evidence/` 与最终 run 的关键原始证据（目标 WAL、状态/登记/引擎存储、每轮结果/事件、反查链与故障证据等）的 SHA256。可用 PowerShell 逐行核对，例如：

```powershell
$base = 'Z:\企业AI大脑-项目纪实\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\实验C'
Get-Content -LiteralPath "$base\SHA256SUMS.txt" | ForEach-Object {
  $h, $rel = $_ -split '\s+', 2
  $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $base $rel)).Hash.ToLower()
  if ($actual -ne $h) { Write-Output "MISMATCH $rel" }
}
```

失败运行、修复前后差异与共享盘锁问题见 `失败运行与修复记录.md`；结论、逐轮表、未验证项见 `结果.md`。