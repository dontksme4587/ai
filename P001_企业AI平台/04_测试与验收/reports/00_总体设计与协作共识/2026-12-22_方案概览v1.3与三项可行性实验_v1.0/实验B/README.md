# 实验B README：跨模块请求判断、等待换版与防循环

本目录是实验 B 的唯一交付目录，位于共享根 `\\192.168.124.5\sjw-agent-studio`（已核实 Windows `Z:` 的 `DisplayRoot` 正是该 UNC 路径，`net use Z:` 状态 OK）。全部代码、样本变体、临时状态、原始证据均写在 `实验B\` 内；未改动项目原件、`实验A`/`实验C`、源引擎目录、系统服务、注册表或全局配置，未连接任何运行中的项目服务，未访问外网或真实业务数据。本实验仅验证机制，结论不外推到真实系统或生产可靠性。

## 1. 环境、依赖与版本

| 项 | 实测值 |
|---|---|
| 实验机 | Windows（本地 PC），PowerShell 7.6.4 |
| Python | CPython 3.13.16；**仅标准库**，未安装任何第三方包、服务或计划任务 |
| 工作目录 | 运行器不依赖当前目录；所有路径以 `实验B` 为基准 |
| 既有编排引擎（原件，只读引用） | `Z:\四方并行实施-20261220-v1\02-编排\build\agent-orchestration-v0.6.1\orchestration_engine.py`，v0.6.1，SHA256 `55B9BCECBF6444DED8F52B99DA53CA0C86C5AC4BEE56648D18D51F38BCDBE748` |
| 引擎隔离副本（未改一字） | `实验B\engine_ref\orchestration_engine.py`，SHA256 与原件一致（`run_manifest.json` 有逐次比对结果）；`engine_ref\flow.schema.json` 为 `contracts\flow.schema.json` 副本，SHA256 `600773108EEEF5AEA1E08654E2F40AFBE85008E9FD57DE26A42DA1C868F604EC` |
| 共用合成样本母本 | `Z:\...\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\06_共用合成样本.json`（只读），SHA256 `AD4F074FD668AEA3DF14AD7C66329FCCC2FFF8EE94DABE9F9AE4FB63424E934B` |
| 母本副本 | `inputs\snapshots\SIM-01.json`（与母本逐字节一致） |
| 其他引擎 | Activiti/Camunda：**本机未安装、未运行、未验证**（无 Java）；本实验使用可隔离运行的既有编排引擎 v0.6.1 原件副本 |
| AI/大模型 | **未调用任何 LLM/AI**；判断服务为确定性规则程序，结果字段 `produced_by="程序计算（确定性规则，非LLM）"`、`ai_called=false`、`strategy_starts=0` |

## 2. 一条可重复执行的完整命令

```powershell
python -B "Z:\企业AI大脑-项目纪实\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\实验B\run_all.py"
```

- `-B` 禁止写 `__pycache__`（避免在共享目录/副本目录产生缓存）。
- 每次运行生成新的 `session_tag` 与新的 `run_id`（形如 `<case_id>__<YYYYMMDDTHHMMSS>-<4位随机>`），证据落在新目录 `evidence\<run_id>\`，不覆盖既有运行证据。
- 运行结束在 `实验B\` 顶层生成/刷新：`cases.json`、`events.jsonl`、`结果.md`、`run_manifest.json`、`inbox_summary.json`、`models\*`、`SHA256SUMS.txt`。
- 可只跑部分模块做冒烟（会只汇总被选中模块，正式复核请勿带参数）：`python -B "...\run_all.py" b1 b2`。

## 3. 进程与临时开发结构（全部隔离、仅回环）

每次 `run_all.py` 对每个 case 启动独立子进程集合（端口全部 `127.0.0.1` 动态空闲端口，排除 8766/8767/8128/18760）：

| 组件 | 文件 | 角色 |
|---|---|---|
| 可控时钟 | `src\clock_service.py` | 虚拟秒（初值 1000），状态落盘，供超时/有效期/恢复窗口计算 |
| 独立判断进程（模拟大脑） | `src\decision_service.py` | 确定性规则：`cancelled→normal/ORDER_CANCELLED`；`received>=ordered→normal/FULFILLED`；`promised=null→verify/NO_PROMISE`；`promised>due→followup/LATE_PROMISE`；否则 `normal/ON_TRACK`。只返回结论/原因/证据/摘要/有效期/限制；支持故障注入 `ok/fail500/hang/delay/missing_field/expired`；原始请求/响应写入 `evidence\<run_id>\decision_messages.jsonl` |
| 模拟下游收件箱 | `src\inbox_service.py` | 独立记录器；按 `operation_id` 幂等；账本 `state\inbox_ledger.json`（含 `submissions`、`raw_requests`），计数来自收件箱自身记录 |
| 外层运行控制面（临时开发） | `src\governance_service.py` | 单写者进程、串行持久登记：根额度账本（调用/深度/复查/虚拟截止/策略启动）、调用链防重入、缺父隔离、引擎能力网关（`/judge/tasks`、`/reverify/tasks`、`/submit/tasks`）、冻结绑定与复验、熔断与恢复探测、人工停止、异步回调校验（重复/旧轮/迟到/停止后只记结果） |
| 既有引擎承载进程 | `src\orch_worker.py` | 独立 OS 进程持有隔离引擎副本的 `OrchestrationEngine`，回环 HTTP 提供 `/start` `/confirm` `/cancel` `/run` `/health` `/reload`。`/reload` 只是重新构造引擎对象读取同一 `data_root`（因引擎只在 `__init__` 加载目录），未改引擎源码 |
| 建模/发布工具 | `src\engine_host.py` | 用隔离副本执行 `register_capability`、`save_flow`、`publish_flow`、`get_flow`、`validate_flow`，数据根在每个 case 的 `orch_data` |
| 异步队列工作者 | `src\async_worker.py` | 真实独立进程 + 隔离文件队列（`in/done/out`）；负责换新调用号回调与异步判断；测试器另设 `--hard-stop` 硬停止上限，超过即自行退出并写最终状态 |
| 建模期静态检查 | `src\static_cycle_check.py` | 独立工具（非引擎能力）：检查声明的模块调用图可见环；含等待/异步边的环只标“运行时风险” |
| 测试器/支架 | `src\harness.py`、`src\cases_b1.py`…`cases_b5.py`、`run_all.py` | 用例、断言、原始证据保存、事件合并 |

### 流程模型（交回模型文件见 `models\`）

- `models\flow.b.followup.v1.json`：节点 `n_start → n_judge(cap.b.judge@1.0.0，readScope=writeScope none，只返回判断) → 分支`
  - `followup` → `n_confirm(human_gate，bindTo=candidate.digest)` → `n_reverify(cap.b.reverify)` → `n_submit(cap.b.submit，writeScope=sandbox)` → `n_end`
  - `verify` → `n_hold(human_task 待核实)` → `n_end`（依据不足，不推定延期、零提交）
  - `normal` → `n_normal_end`（无需跟进正常结束）
- `models\flow.b.followup.v2.json`：只改 `goal` 与 `n_confirm.instruction` 文案，结构不变，用于等待中发布新版/切换标签。
- `models\flow.b.followup.cycle-invalid.json`：在 `n_submit` 后加回边 `n_submit→n_judge` 的反例，引擎发布校验拒绝。
- `models\call_graph_models.json`：三组环模型（策略→流程→策略；流程→判断→流程带等待；Agent→工具→Agent 带异步）+ 无环对照。
- **超时分支说明**：既有引擎 v0.6.1 没有声明式超时边/计时器节点，流程模型未画超时边；超时由引擎同步能力调用 5 秒超时→`result_unknown` 阻断承载（见 `B5-engine-timeout-hang` 及 `对照表与未验证项.md`）。未验证“超时后进入某个补偿流程节点”。

### 输入与期望分离

- `inputs\snapshots\SIM-01.json`：母本副本（F-A/F-B，L1–L5）。
- `inputs\snapshots\SIM-01-R2.json`：仅将 F-A/L1 的 `received` 改为 100（用于 B4 第 2 轮收齐）；其余字段与母本一致，差异见 `run_all.py` 生成的 manifest 哈希及文件本身。
- `inputs\snapshots\AH-01.json`：自选反例（改编号 X-1..X-9、改行顺序、改数值、来源 `SX`、决策版本 d4 等）；测试器在 `cases_b1.py` 硬编码期望，业务代码（判断/治理/收件箱/引擎）不读取任何期望表。
- `config\experiment_config.json`：所有阈值纯属测试（`max_depth=5`、`max_calls=8`、`max_reviews=3`、`deadline_virtual_s=60`、`failure_threshold=3`、`recovery_window_virtual_s=15`、`probe_successes_required=1`、`judgment_validity_virtual_s=30`、时钟初值 1000）。

## 4. 清理说明

- 每个 case 的 `harness.Stack` 上下文退出时，**只 `kill` 本 case 自己启动的子进程 PID**，并写 `evidence\<run_id>\cleanup.json`（列出被清理组件/pid/时间）；`async_worker` 在 `finally` 中只 kill 本次启动的 PID；没有全局杀进程、没有停止或改动任何系统服务/其他实验组的进程。
- 运行前已排查：源引擎目录未被作为 `data_root`；所有状态与队列均在 `实验B\evidence\<run_id>\` 内。
- 若异常中断留下进程，可按各 case `cleanup.json` 与 `proc\*.log`/`pidfile` 中的 PID 手工确认，但不要误杀 `实验C`（`实验C\src\...`）等其他组进程。
- 调试期失败运行与修复记录留档于 `debug_history\`（含 `调试与修复记录.md` 与旧证据目录），不计入最终 `events.jsonl`。

## 5. 字段映射（共用链路字段）

| 共用字段 | 实验内原名/位置 | 缺失/说明 |
|---|---|---|
| `root_run_id` | 治理 `/roots` 的 `root_run_id`；引擎输入 `inputs.root_run_id`；各调用记录 `root_run_id` | 贯穿全部组件 |
| `call_id` | 治理 `calls` 键；引擎/异步调用：根=`<root_run_id>:root`，判断=`<root_run_id>:judge:<operationId>:a1`，异步=`<root_run_id>:judge-async:*` | 换新调用号仍受祖先链检查 |
| `parent_call_id` | 治理 `calls[].parent_call_id`；根为 `null`；异步消息显式携带 | 缺失→`missing_parent_context` 隔离，不建新根 |
| `source_id` | 引擎输入 `inputs.source_id`；判断上下文 `context.source_id`；样本 S1=履约改善、S2=缺料应对、SX=AH-01 反例来源 | 模拟人工/AI 来源标识，不伪称 AI |
| `strategy_version` | 外层版本目录 `version_dir.tags.strategy`（`s1`）+ 实例冻结绑定 `binding.strategy` | 既有引擎 schema 无此字段；仅外层冻结/复验使用，未塞入引擎节点参数 |
| `instance_id` | 治理 `/instances` 与 `binding_digest`；引擎输入 `inputs.instance_id`；判断/复验/提交上下文 | 每个运行实例冻结一份绑定 |
| `measure_id` | 冻结绑定 `binding.measure`（`M1`） | 属外层版本目录/复验字段；未作为引擎节点参数 |
| `flow_version` | 引擎节点 `run.version`/`flowVersion`（`flow.b.followup@v1`/`v2@版本2`）；`version_dir.tags.flow_id/flow_version`；`binding.flow={id,version}` | B2 中标签指向新版时冻结绑定仍为 v1，续跑仍精确用 v1 |
| `decision_version` | 引擎输入 `inputs.decision_version`→`n_judge.paramMap`→判断 `context.decision_version`；冻结绑定 `binding.decision`（`d1`） | AH-01 文件里写 d4 仅作反例，不改变测试器冻结绑定 d1 |
| `template_version` | 冻结绑定 `binding.template`（`t1`）；复验可用性检查；提交收件箱账本记录 `template_version` | 外层字段，不传给引擎节点 |
| `snapshot_id` | 引擎输入 `inputs.snapshot_id`→判断上下文；冻结绑定 `binding.snapshot`；输入摘要计算 | 判断服务按 `<snapshot_id>.json` 读取 `inputs\snapshots` |
| `event_id` | 引擎输入 `inputs.event_id`（`$.start.event_id`）；提交 `n_submit.paramMap`→收件箱 | 用于输入摘要与收件箱记录 |
| `line_id` | 引擎输入 `inputs.line_id`；判断上下文证据；提交/收件箱 | 与工厂 `factory` 联合定位订单行 |
| `operation_id` | 引擎每个能力节点生成 `nodeOps[node] = op-xxxxxxxx`；判断请求/判断证据 `request_id` 含它；收件箱按它幂等 | 独立于 `runId`/`root_run_id`，B2 收件箱断言已核对 |
| `input_digest` | 外层冻结：`common.line_input_digest(snapshot_id, source_id, line)`，存治理 `instances`；复验比对 | 由来源+快照+订单行关键字段规范化哈希 |
| `attempt` | 引擎 payload `attempt=1`；调用 ID 后缀 `:a1` | 本轮无重试分支，仅如实传递/记录 |
| `receipt_id` | 模拟收件箱生成 `rcpt-xxxxxxxx`，返回 `cap.b.submit` 输出并记入收件箱账本 | 独立目标记录；不取自编排自述 |

其他内部原名：`gateway_call_id`（治理为引擎/异步判断调用登记的 `call_id`）、`binding_digest`（冻结绑定摘要）、`evidence_digest`（判断证据规范化摘要）、`tag_matches_binding`（复验观测：当前标签是否仍与冻结绑定一致；不一致不阻断，前提是冻结版本仍可用且条件未变）。

## 6. 交付物与证据入口

- `结果.md`：逐 case 的预期、实际观测、断言、证据路径（自动生成，指向本次最终 `run_id`）。
- `cases.json`：机器可读全量断言（含 `case_id/预期/实际观测/断言/status/证据路径`）。
- `events.jsonl`：合并自 `evidence\<run_id>\events_*.jsonl`，每条含唯一 `global_seq`、原进程序号 `seq`、`run_id`、`pid`、`ts`、`component`、`step`、`status`、`reason` 及业务关联字段（`root_run_id`/`call_id`/`step_id`/`operation_id`/`gateway_call_id` 等按事件提供）。
- `inbox_summary.json`：各 case 模拟收件箱账本的独立汇总（含 B2-keep 的唯一 1 次提交；其余为 0）。
- `models\`：流程模型与调用图模型。
- `config\`、`inputs\snapshots\`：配置快照与输入变体。
- `engine_ref\`：未改动的引擎/契约副本。
- `evidence\<run_id>\`：每 case 目录内含 `raw\`（引擎返回、run 快照、等待前/后、确认结果、治理状态、判断原始消息、熔断转换等）、`state\`（治理/收件箱/时钟/版本目录状态）、`proc\`（各进程 stdout/stderr）、`events_*.jsonl`、`decision_messages.jsonl`、`cleanup.json`。
- `对照表与未验证项.md`：引擎直接处理 / 外层程序 / 仅临时验证 对照表、必测覆盖矩阵与未验证项清单。
- `debug_history\`：调试期失败运行证据与修复前后差异留档。
- `SHA256SUMS.txt`：本目录全部文件（除自身）的 SHA256 清单。

## 7. 结果边界（简）

- 既有编排引擎 v0.6.1 直接承担：流程 schema/DAG 校验与发布（含环检测拒绝）、节点执行与条件分支、能力 HTTP 调用与 5s 超时/错误分类、等待门控/待核实任务持久化、跨进程按原版本续跑确认、候选摘要绑定、`businessOutcome` 计算。
- 外层程序（本实验临时开发）承担：版本目录/标签与可用性、冻结绑定与输入摘要/复验、调用链与额度/复查上限/截止时间、防重入与缺父隔离、熔断/恢复探测/人工停止/异步回调校验、独立模拟收件箱。
- 仅临时验证：判断服务是规则程序不是真实大脑；收件箱/Agent/工具/队列均为本地模拟；未验证 Activiti/Camunda、真实外部写、真实 ERP/ERP 锁、生产可靠性或四方联调。