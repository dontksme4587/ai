# Agent 编排模块 · 独立实施 v0.6（第六批独立模块收尾：契约摘要防覆盖 + 无输出成果判定 + 最终交接）

> 负责人：编排模块负责人 ｜ 日期：2026-12-19 ｜ 状态：第五批经总审计独立复核 100/100 通过、有条件通过独立模块验收；第六批两项定向收尾完成、全量回归 19 项零失败，**提交最终独立模块交接清单**
> 契约基线：[契约总纲](contracts/00-契约总纲.md) ｜ [API 响应格式](contracts/01-API响应格式.md) ｜ [流程 Schema](contracts/flow.schema.json)
> 原件 `ui-lab/agent-orchestrator-poc/` 未改动；其他模块代码未改动。
> 详见 [最终独立模块交接清单](evidence/最终独立模块交接清单.md)、[第五批定向修正报告](evidence/第五批定向修正报告.md)；口径红线：**UCC 真实提供方探测、正式 J01/J02、跨模块完整任务身份透传保留为联合集成事项，不在独立模块范围；不得宣称平台负责人正式 J01 生产验收通过。**

---

## 0.6 第六批变更摘要（v0.6，第五批及更早内容保留不变）

| 变更 | 要点 | 验证 |
|---|---|---|
| **契约摘要防覆盖** | 修复重新绑定覆盖历史契约摘要：持久化区分冻结契约 `capabilities`（禁止静默覆盖）与当前发现 `discovered`；摘要漂移记录 `digest_drifts` 并 `DIGEST_DRIFT` 阻断派发、证明无实际派发；升级须显式重新确认（令牌+理由）+ 发布新流程版本 | `ucc_bridge.py` 22/22 + `verify_v6.py` A 组 13/13 |
| **无输出成果判定** | 修复 `outcomeRequirements={}` + `output={}` 仍判完成：无声明流程依业务字段/独立回执判定，空输出无回执 → `not_completed`/`flow_ended_only`；无返回值动作依独立回执判定；合法 0/false/空集合保留；完全无键的历史夹具保留旧口径 | `verify_v5_outcome.py` 61/61 + `verify_v6.py` B 组 10/10 |

> **第六批口径**：全量 19 项验证脚本零失败；两项反例修复前后结果见 `evidence/v6-two-fixes-run.log`。UCC 真实提供方探测、正式 J01/J02、跨模块完整任务身份透传保留为联合集成事项。

---

## 0.5 第五批变更摘要（v0.5，第四批及更早内容保留不变）

| 变更 | 要点 | 验证 |
|---|---|---|
| **P0 受管能力治理持久化** | 修复 UCC 停止后重启编排导致受管能力降级执行：治理身份（capability_id/版本/摘要/治理来源/绑定）持久化到 `_ucc_governance.json`，与引擎治理状态分离；拒绝钩子始终安装；UCC 不可达/绑定失败/映射缺失/撤销/摘要不一致一律拒绝派发；本地独立能力继续运行；阻断原因与恢复方式明示；证据跨重启可追溯；恢复后重新 bind 不复现重复执行 | `ucc_bridge.py` 13/13 + `verify_v5.py` **28/28** |
| **P1 必要成果校验** | 修复空输出 `{}` 仍判 `goal_completed`：能力执行成功不等于目标完成；按必要输出/输出契约/验收条件校验；缺字段/空结果/类型错/验收未过不得误报；合法 0/false/空集合保留；人工处理与能力一致规则；保留四态；预留 `goalAcceptance` 扩展点 | `verify_v5_outcome.py` **35/35** |
| **联合测试弱断言加固** | `operation_id`/`jobId` 改为双方非空且严格相等（删除 `or bool()` 兜底）；经自动化后台 `GET /api/job/{jobId}` 独立核对作业/版本/结果；新增故意不一致必须失败反例 | `verify_joint_v3.py` **37/37** |

> **第五批口径**：`verify_joint_v3.py` 37/37 与 `verify_v5.py` 28/28 均为隔离环境下的真实三方证据闭环，**不等同平台负责人正式 J01 生产验收**；probe 仍指向 UCC 自身 `/health` 作结构连通性验证，未验证真实生产提供方，此边界如实保留。

---

## 0. 第四批变更摘要（v0.4，第三批内容保留不变）

| 变更 | 要点 | 验证 |
|---|---|---|
| 人工处理 / 人工审批分离 | 新增 `waiting_task` 状态与 `submit_task()`、`/api/runs/{rid}/task/{node}`、画布「+ 人工处理节点」与提交面板；审批只决策、处理才产出业务结果 | `verify_v4.py` 28/28 |
| 从策略创建保留策略关联 | `sourceStrategy` 快照全程保留，草稿策略版本变更不影响已发布版本，`renderStrategyInfo()` 展示来源策略 | `verify_v4.py` 28/28 |
| 业务目标四态补正 | `goal_completed/partial/not_completed/flow_ended_only`；引入 `productionNodeIds` 区分产出节点与审批/控制节点，空白/纯审批流程不再误报完成 | `verify_v4.py` 28/28 |
| 自动化 v2 基线核对 | `automation_http_adapter.py` 对齐 implementation-v2（8767、db_path 可配、health 完整、`/api/gaps`、缺端点 501 `fabricated=false`） | `verify_http_adapter.py` 22/22 |
| UCC 正式接入接线层 | 新增 `ucc_integration.py`：五个产品路径、正式裁决参数、可信连接绑定真实 8767（禁用样例 8793/18771） | `verify_ucc_integration.py` 41/41 |

| UCC 产品路径接入编排服务 | 新增 `ucc_bridge.py`（默认关闭，`ORCH_UCC_ENABLED=1` 启用）：服务层注入发现/发布登记/派发前复验/反查/禁止降级与三方证据钩子，不改引擎核心 | `ucc_bridge.py` 7/7 + `verify_joint_v3.py` 30/30 |
| **真正的三模块联合验证** | 临时 UCC + 编排 + 自动化 v2 隔离副本，同一次运行取得三方证据（同一 operation_id / contract_digest / jobId 对齐），含审批前置场景 | `verify_joint_v3.py` **30/30**，日志 `evidence/joint-v3-run.log` |

> **口径纠正**：旧 `verify_joint.py` 18/18 只是「编排 → HTTP 适配器 → 自动化」的**两模块 HTTP 联调**，不是三模块联合验收；`verify_ucc_integration.py` 41/41 用临时 UCC（probe 指向 UCC 自身 `/health`，未调用真实提供方），**不等同 J01 三方联合验收**。`verify_joint_v3.py` 30/30 是**隔离环境下的真正三模块联合验证（同一次运行三方证据闭环，决策/decision_id、摘要、作业号三方对齐）**，但不等同平台负责人正式召集的 J01 生产验收。详见 `evidence/第四批交付说明.md` 第四节。

---

## 1. 本批做了什么（对照第三批正式裁决）

| 裁决 | 落地 | 证据 |
|---|---|---|
| 一·缺失能力仍可发布/虚假完成（P0） | AI 拆解保留缺口节点、服务端 `validate_flow` 强制阻断发布/执行、运行结果四态区分；页面/草稿/服务端三处一致；前端重建定义不丢 `missingCapabilities` | `verify_gaps.py` 34/34；`verify_entries.py` 15/15；修正前对照 `evidence/before-fix/v3-gaps/` |
| 二·跨模块正式服务接口（8767 HTTP） | 新增 `automation_http_adapter.py`（18794），全 HTTP 访问对方服务，不依赖源码/SQLite；编排支持多发现源经 HTTP 发现能力 | `verify_http_adapter.py` 17/17；接口缺口见 `evidence/跨模块HTTP适配与接口缺口.md` |
| 三·跨模块测试数据隔离 | 自动化副本 + 编排 `ORCH_DATA_ROOT` 双临时目录；联调绝不写用户 8767 的 `jobs.sqlite3` | `verify_joint.py` 全程隔离；用户 flows/runs 前后核对未变 |
| 四·统一能力中心接入 | 新增 `ucc_client.py`：发现/解析/复验/引用登记/反查；本地可独立、受管不降级 | `verify_ucc.py` 离线 24/24 + 临时 UCC 实时 29/29；见 `evidence/UCC接入与对齐说明.md` |
| 五·两模块 HTTP 联调（非三模块联合验收） | inventory-summary 全 HTTP 链路：自动化登记→适配器发现→画布→发布→复验→人工确认→HTTP 作业→回执→证据 | `verify_joint.py` 18/18（真实作业号 w1=540/w2=620、停用拒绝、版本固定）；**仅两模块 HTTP 联调，UCC 未参与** |
| 六·产品入口调整 | 三入口：①自主编排 ②AI辅助编排 ③从策略创建（查看策略→人工/AI 两种方式）；画布内 AI 修改作编辑辅助；生成新草稿前未保存确认 | `verify_ai_ui.py` 10/10（含策略详情断言） |
| 七·真实模型授权 | 不指定厂商、不外发；Mock 明确标识；Remote 未授权零外发；手工编排不依赖 AI | `verify_boundaries.py` 9/9 |
| 八·受控写入替身 | 不重复建写入引擎；引用对方 `test_submit.py` 8/8 + `test_audit_fixes.py` 13/13；编排侧试算/授权拦截 | 本批独立复核通过 |
| 九·端口与一键体验 | `launcher/` 一键启动/停止/状态/打开；集中端口配置；身份校验；不误停 8767/8128 | `launcher/launch.py status` 只读检查通过 |

---

## 2. 一键体验（Windows，推荐使用）

双击 `launcher/一键启动.bat` → 浏览器自动打开 **http://127.0.0.1:8766/**。

- 启动顺序：外部只读 Agent(8791) → AI 拆解(18793) → 编排(8766)；UCC(18760) 可选。
- 后台静默运行，PID 写 `launcher/runtime/pids.json`，日志分服务存放。
- `launcher/一键停止.bat` 只停本启动器启动的进程；**绝不停止 8767 自动化服务、8128 企业AI大脑**。
- `launcher/运行状态.bat` 只读检查端口/健康/身份，不改动任何服务。
- 端口被占用时先做身份校验，匹配则复用、不匹配只报错并给建议端口，绝不 kill 占用者。
- 详见 `launcher/体验指引.md`。

> 端口集中配置在 `launcher/ports.json`；`ai_service.py` 的能力目录地址走 `ORCH_BASE_URL`（默认 8766）。
> 手工排障才需要开多个终端（见下），正常使用无需填环境变量或改代码。

### 手工排障（非必需）

```bash
python external_agent.py --port 8791
python orchestration_server.py 8766     # 默认从 8791 发现
python ai_service.py                    # 18793
# 想让编排从自动化 HTTP 适配器发现能力：
ORCH_CAPABILITY_SOURCES=http://127.0.0.1:18794 python orchestration_server.py 8766
```

### 数据隔离

- 手工使用：流程/历史写模块 `flows/`、`runs/`。
- 自动化测试：`ORCH_DATA_ROOT` 指向系统临时目录，结束删除；绝不因测试清空手工数据。

---

## 3. 产品三入口（画布顶部"入口"条）

| 入口 | 操作 | 说明 |
|---|---|---|
| ① 自主编排 | 从空白画布开始，自行选能力/模板/工具/人工节点 | 人工配置路径，不依赖 AI |
| ② AI 辅助编排 | 输入自然语言任务目标 → AI 拆解 → 可编辑画布草稿 | 模拟模型，草稿装画布人工核对 |
| ③ 从策略创建 | 查看策略内容/目标/约束/依据/版本 → ①人工自主编排 或 ②AI生成后人工调整 | 样例策略明确标注，未接企业AI大脑 |
| AI 修改画布 | 描述修改 → 展示差异 → 人工确认才应用 | 画布内编辑辅助，不替代入口③ |

- **未保存保护**：生成新草稿前，若当前画布有未保存改动，弹窗提供「先保存草稿 / 另建新流程 / 直接替换 / 取消」。
- **能力缺口解决**：缺口节点在画布以红色虚线显示"缺少什么能力"；双击提供四种解决：替代能力/登记新能力/改为人工/修改目标（须依据）。未解决的必要缺口禁止发布与执行。
- **运行结果四态**：`goal_completed`（业务目标完成）/ `partial`（部分完成，有可选步骤省略）/ `not_completed`（未完成）/ `flow_ended_only`（仅流程结束），不再把 `done` 误读为业务成功。

---

## 4. 关键机制

1. **业务完整性（P0）**：未匹配业务步骤不再被静默删除，保留为缺口节点；服务端 `validate_flow` 检出 `unresolved` 或 `missingCapabilities(required,unresolved)` 即阻断发布/执行；仅有 start/end 但有业务目标视为不完整。
2. **治理状态分离**：能力启停独立存 `flows/_governance.json`，重新发现/重启不覆盖停用；受 UCC 管理能力不可用时不降级本地执行。
3. **条件严格校验**：`parse_condition` 区分空/非法/字段缺失，校验期报错 + 运行期 `ConditionError` 阻断，绝不默认放行。
4. **五类金额模型**：业务输入预算/流程上限/候选/审批/执行分离，候选须可追溯 `amountSource`，不拿预算冒充、不默认 0 放行。
5. **三段分离**：试算(trial)→人工选定(gate)→执行(execute) 引擎强制分离；写能力必须有授权+候选摘要绑定。
6. **按图执行**：`_should_run` 按入边可达性决定，连线改变执行路径；孤立节点 warning。

---

## 5. 实测结果（负责人亲自复核，非子 Agent 自测）

| 测试脚本 | 项数 | 结果 | 覆盖 |
|---|---|---|---|
| `verify_e2e.py` | 20 | ✅ | 端到端 + P0 反例 |
| `verify_fixes.py` | 24 | ✅ | 定向修正引擎级验证 |
| `verify_cross_module.py` | 23 | ✅ | 跨模块真实调用（开发期 importlib 证据） |
| `verify_ai.py` | 20 | ✅ | 模型适配/拆解/安全红线 |
| `verify_x6_x9.py` | 8 | ✅ | 改连线 + 断网回看 0 外呼 |
| `verify_ui_e2e.py` | 4 | ✅ | 前端真实联调 |
| `verify_canvas_flow.py` | 20 | ✅ | 全 UI 画布深度 |
| `verify_ai_ui.py` | 10 | ✅ | 三入口 + 策略详情前端集成 |
| `verify_gaps.py` | 34 | ✅ | 缺失能力阻断 + 业务目标四态（本批） |
| `verify_entries.py` | 15 | ✅ | 三入口/未保存确认/缺口四解决静态验证（本批） |
| `verify_http_adapter.py` | 17 | ✅ | 跨模块 HTTP 适配器（本批） |
| `verify_ucc.py` | 24+29 | ✅ | UCC 离线自检 + 临时实例实时联调（本批） |
| `verify_joint.py` | 18 | ✅ | 两模块 HTTP 联调：编排→HTTP适配器→自动化（本批；非三模块联合验收） |
| `verify_boundaries.py` | 9 | ✅ | 受控写入/模型授权边界（本批） |
| **基线合计** | **128** | **全过** | 原有 8 组全部回归通过 |
| **本批新增** | **126+** | **全过** | 6 组新脚本 |

---

## 6. 目录结构

```
agent-orchestration/
├── contracts/                    接口契约（flow.schema.json 已扩展缺口字段）
├── external_agent.py             独立外部 Agent（只读，8791）
├── automation_adapter.py         开发期适配器：包装对方 JobEngine（18792，保留为技术验证证据）
├── automation_http_adapter.py    正式适配器：纯 HTTP 访问对方服务（18794，第三批；第四批对齐 v2 基线）
├── ucc_client.py                 统一能力中心客户端（第三批）
├── ucc_integration.py            UCC 正式接入产品路径接线层（第四批，绑定真实 8767）
├── model_adapter.py              模型适配层：Mock / Remote（未授权零外发）
├── decomposition.py              拆解/能力匹配/缺口保留/草稿/差异
├── ai_service.py                 AI 拆解服务（18793）
├── orchestration_engine.py       能力目录 + 治理 + 流程资产 + 按图执行 + 业务完成度
├── orchestration_server.py       HTTP 服务（托管前端 + 全部 API + 多发现源）
├── web/index.html                人工画布前端（零依赖单文件，三入口 + 缺口解决）
├── launcher/                     一键启动/停止/状态/打开 + ports.json（本批）
├── flows/ runs/                  定义层 / 运行层（用户手工数据）
├── evidence/
│   ├── before-fix/v3-gaps/       第三批 P0 修正前代码对照
│   ├── before-fix/v4-human-task/ 第四批人工处理/审批分离修正前代码对照
│   ├── 跨模块HTTP适配与接口缺口.md   给对方负责人的接口缺口（第四批更新至 v2 基线，三项待协调）
│   ├── UCC接入与对齐说明.md          能力中心对齐（第三批）
│   ├── UCC正式接入说明.md            正式参数/可信连接/五个产品路径（第四批）
│   ├── 第三批交付说明.md              第三批总说明
│   ├── 第四批交付说明.md              第四批总说明（本版，含九节与口径红线）
│   ├── 待对接清单.md / 跨模块成对契约样例.md / AI拆解契约与三入口说明.md
│   ├── automation_http_calls.jsonl / automation_adapter_calls.jsonl / external_agent_calls.jsonl
│   └── 索引增量.md / 截图
└── verify/                       自包含复核脚本（含第四批 verify_v4.py / verify_http_adapter.py / verify_ucc_integration.py）+ testenv.py
```

---

## 7. 诚实边界（仍是 PoC，未获授权不做的事）

- 外部能力是合成数据 + 只读；协议为本机自定义 HTTP（明确标注非标准 A2A 互通）。
- 正式跨模块调用已走对方 HTTP 服务（8767），**不再依赖对方源码路径/内部 SQLite**；开发期 importlib 适配器保留为证据，不用于联合验收。
- 对方 HTTP 服务的接口缺口见 `evidence/跨模块HTTP适配与接口缺口.md`（第四批已核对 implementation-v2 基线）：DB 路径、默认端口 8767、health 完整字段 3 项**已修复**；仍有 `full_task_envelope_passthrough`（不透传完整 TaskEnvelope）、`operation_id_query_endpoint`（无按 operationId 查询端点，本侧返回 501 `fabricated=false`）、`task_identity_fields`（任务身份字段不统一）三项待对方负责人协调。
- UCC 已做临时实例真实联调；按 J01 规范，**完整联合验收仍需真实外部 Agent 进程参与**，当前只写"临时 UCC 实测通过"，不宣称 J01 通过。
- AI 拆解是规则驱动的模拟模型，非语义理解/真实 AI；能力匹配是关键词规则，未匹配不编造 capabilityId。
- 未接生产系统、未真实对外发送、未获真实模型外发授权；无真实写工具、无 Saga 补偿、无持久化事件库。
- 一方模块服务（自动化 8767、企业AI大脑 8128）本启动器只监控、绝不启停。

**生产化替换点**：适配器换真实 A2A 客户端 / UCC 正式凭证；`model_adapter` 换授权模型；JSON 存储换持久化事件库；补 L5 治理（鉴权/沙箱/审计）。前端回放层无需改动。

---

## 8. 需负责人拍板 / 协调

1. **跨模块接口缺口**：把 `evidence/跨模块HTTP适配与接口缺口.md` 转自动化负责人；关键是透传 TaskEnvelope、按 operationId 查询、DB 路径可配置、端口口径统一。
2. **UCC 待确认项**：consumer_id、权限串、allowed_modes、监听地址（`evidence/UCC接入与对齐说明.md` 第 5 节）。
3. **真实模型授权**：用哪个模型、是否允许外发任务描述；授权前 Remote 全程拒绝。
4. **受控执行试点**：是否需要一个本机可对账写动作替身做 execute 模式试点；不可逆动作如何单独审批（当前不授权生产写入）。
