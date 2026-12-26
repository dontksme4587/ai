# B-第三批 交付说明（判断返回与原流程恢复 · 06 派工任务书「02 编排」片段）

> 归属：02 Agent 编排｜批次：第三批优先片段｜状态：**已完成自测，停在独立副本，待总设计独立复核，未合版**
> 基线：`2026-12-22_编排流程设计与共建_v1.0/B-第二批/agent-orchestration`
> 本批副本：`2026-12-22_编排流程设计与共建_v1.0/B-第三批/agent-orchestration`（不改基线、不改在用端口 18440/18441、不动其他目录）

---

## 一、隔离入口

| 项 | 值 |
|---|---|
| 产品入口 | `http://127.0.0.1:28903/app`（编排服务 `orchestration_server.py` 自带页面） |
| 编排服务端口 | `28903`（隔离空闲端口，可用环境变量 `B3_ORCH_PORT` 覆盖） |
| 审计/修复替身端口 | `28912`（`verify/judge_standin.py`，**替身，不是真实审计系统**） |
| 数据根 | 系统临时目录（验证脚本自动创建 `b3-judge-data-*` 并在结束时清理；手动体验建议用 `%TEMP%\b3-judge-manual`） |
| 能力来源 | 通过 `ORCH_CAPABILITY_SOURCES=http://127.0.0.1:28912/.well-known/agent-card.json` 注册替身的三张能力卡（`draft.propose` / `audit.opinion` / `draft.repair`） |
| 真实范围 | 使用**真实编排引擎** `orchestration_engine.py` 执行；其余外部能力（草稿生成 / 审计意见 / 修复）全部由**替身**扮演，显式标注 |

## 二、启动与停止方法（PowerShell 7）

```powershell
Set-Location "C:\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_编排流程设计与共建_v1.0\B-第三批\agent-orchestration"

# 终端 1：审计/修复替身（只返回意见 + 修复 + 草稿生成；隔离端口 28912）
py -3 verify\judge_standin.py --port 28912

# 终端 2：编排服务（隔离端口 28903，临时数据根，能力来源指向替身）
$env:ORCH_DATA_ROOT = "$env:TEMP\b3-judge-manual"
$env:ORCH_CAPABILITY_SOURCES = "http://127.0.0.1:28912/.well-known/agent-card.json"
py -3 orchestration_server.py 28903
```

- 打开浏览器访问 `http://127.0.0.1:28903/app`。
- 停止：两个终端分别 `Ctrl+C`；或 `Get-NetTCPConnection -LocalPort 28903,28912 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`。
- 一键全量自测（自起上述两进程、用临时数据根、结束时自动清理并释放端口）：

```powershell
py -3 verify\verify_b3_judge.py            # 全量（接口 + 浏览器 UI）
py -3 verify\verify_b3_judge.py --api-only  # 仅接口
py -3 verify\verify_b3_judge.py --ui-only   # 仅浏览器（需已有 rid 时由脚本内部自建）
```

> 注意：必须使用 `py -3`（Python 3.15，含 playwright）；`python` 指向运行时解释器，无 playwright。

## 三、相对基线的可复核 diff

- 统一 diff 文件：`B-第三批/b2-to-b3.diff`（基线 `B-第二批/agent-orchestration` → 本副本 `B-第三批/agent-orchestration`，仅 4 个文件改动，1118 行，含上下文 2 行）。
- 复核方式：

```powershell
# 直接查看
Get-Content "C:\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_编排流程设计与共建_v1.0\B-第三批\b2-to-b3.diff" -TotalCount 80

# 或按文件重新生成
git diff --no-index "B-第二批/agent-orchestration/orchestration_engine.py" "B-第三批/agent-orchestration/orchestration_engine.py"
```

## 四、变更文件清单

### 4.1 修改（4 个，相对 B-第二批）

| 文件 | 改动摘要 |
|---|---|
| `orchestration_engine.py` | 新增 `judge` 节点类型与执行期：只返回判断的配置边界校验（禁配执行能力/输出/门禁，判断服务必须是 `kind=judge_service` 且未停用，`subjectPath` 必须为 JSONPath 且引用上游节点，修复能力须已登记且非判断服务，`maxRepair` 只能为 1）；`run` 增加 `judge` 状态、`judgeNodeId`、`flowSnapshot`（原流程快照，供运行详情与回执续跑）；新增 `_judge_enter / _judge_step / _judge_escalate / _dispatch_judge_request / _judge_receive / _judge_repair_and_review / apply_judge_receipt`；回执去重（duplicate）、旧版本/旧轮次迟到（stale）、非法 verdict（invalid）、退回 → 同实例修复 1 次并升版 → 复审，复审仍退回 → 转人工（`waiting_human`）；审计服务不可用保持 `waiting_judgment` 且标「待复核」、不自动重发；`list_runs` / `_run_view` 派生业务结果并附带判断元信息；草稿试运行等待时可回执续跑；`validate_flow` 可达性/业务节点计数含 judge |
| `orchestration_server.py` | 新增路由 `POST /api/runs/{rid}/judge/{nodeId}/receipt`；`GET /api/runs/{rid}` 成功时只读派生 `businessOutcome` |
| `web/app.js` | 节点库「业务协作」新增「请求判断」节点；能力中心可用能力过滤掉 `judge_service`；`addNode/typeLabel/nodeIcon` 支持 judge；`renderProps` 新增判断节点配置块（判断服务仅列 judge_service；修复能力不含判断服务；待判断内容路径 + 上游变量快捷填入）；新增「运行管理」与「运行详情」（原流程快照、判断状态/版本链/等待原因/自动修复已用上限/未解决问题、回执台账、复审记录、修复记录、步骤时间线） |
| `web/app.html` | 顶栏新增「运行管理」按钮；新增 judge 节点配色与运行详情样式（`.rv-kv`、`.issue-card`、`.rcpt-tag` 等） |

### 4.2 新增（验证与证据，非产品运行必需）

| 文件 | 说明 |
|---|---|
| `verify/judge_standin.py` | 隔离替身：能力卡（`draft.propose` / `audit.opinion` / `draft.repair`）+ `/judge`（**只返回意见**，拒绝任何执行字段；`_control` 仅控制挂起时序）+ `/tasks`（草稿生成 / 按问题单修复并升版）+ `/_log` |
| `verify/verify_b3_judge.py` | 独立验证主脚本（真实编排服务 28903 + 替身 28912 + 临时数据根），共 92 个检查点（0.x 目录与校验 / 1.x 正常 / 2.x 退回修复复审 / 3.x 等待·回执·重复·旧版本迟到 / 4.x 复审失败转人工 / 5.x 服务不可用与恢复 / 6.x 回归 / 7.x 浏览器） |
| `verify/verify_b3_ui.py` | 浏览器真实点击套件（playwright headless Chromium，产品入口 `/app`），由主脚本调用 |
| `verify/verify_b3_report.json` | 最近一次全量验证结果（92 项 passed 清单、runIds、端口） |
| `evidence/b3-judge-shots/*.png` | 8 张产品入口截图（见 5.4） |

### 4.3 非交付物（可删）

- `B-第三批/runtime-b2-fixture/orch-data`：回归 `verify_b2_fixture.py` 时临时夹具环境留下的数据根，不属于交付内容。

## 五、测试结果

| 套件 | 命令 | 结果 |
|---|---|---|
| 第三批主验证（本批） | `py -3 verify\verify_b3_judge.py` | **PASS 92 / FAIL 0**（含浏览器 7.1–7.20，无页面脚本错误） |
| 第二批接口回归 | `py -3 verify\verify_b2_api.py` | **PASS 56 / FAIL 0 / NOTE 1** |
| 第二批夹具回归 | 先起夹具环境 `start_b2_fixture_env.py`（`B2_FIX_PORT=28904`、`B2_FIX_BASE=http://127.0.0.1:28904`、`B2_FIX_SHOTS=%TEMP%\b3-fixture-shots`，数据根落 `B-第三批\runtime-b2-fixture\orch-data`），再 `py -3 verify\verify_b2_fixture.py` | **PASS 58 / FAIL 0**（直接裸跑会因缺夹具环境报 `KeyError: 'flow.fx.leaf'`，属环境依赖，不是回归） |
| 前端语法 | `node --check web\app.js` | 通过 |

### 5.1 接口/引擎实测要点（76 项接口检查点，摘要）

- **0.x 目录与边界校验**：判断服务登记为 `kind=judge_service`；请求判断节点若配置执行能力/输出/门禁被拒（“只返回判断，不得配置…”）；判断服务不能当普通执行能力节点用；判断服务引用 `kind` 不符被拒；修复能力不能是判断服务；流程定义内嵌端点仍被既有 C-FLOW-4 拒绝；主流程校验通过并发布 v1。
- **1.x 正常**：判断通过 → 原流程完成（`status=done`、业务结果 `goal_completed`）、1 轮 1 条回执、无修复、外部调用 = 生成 1 + 判断 1 = 2、运行列表只有 **1 个主实例**。
- **2.x 退回 → 原实例修复一次 → 复审通过**：同一 `runId` 完成；2 轮判断；自动修复 1 次且版本 `v1 → v2`；版本链 `[v1, v2]`；问题单六字段 `code/where/original/basis/impact/fixRequest` 完整；外部调用 = 生成 1 + 判断 2 + 修复 1 = 4；替身仅收到 1 次修复任务、2 次判断；**运行列表无额外派单（实例数不增）**；修复步骤记录引用本 `runId`。
- **3.x 挂起 / 手工回执 / 去重 / 迟到**：`pending` 挂起 → 状态 `waiting_judgment`，等待原因「等待审计意见（第 1 轮）」，业务结果未完成（`not_completed`），不新建实例；手工回执 `returned` 采纳 → 原实例修复 1 次（v1→v2）→ 进入第 2 轮等待；**重复回执** `duplicate` 不推进、不重复修复、外部调用不增；**重复退回（旧轮次/旧版本）** 与 **旧版本迟到 pass** 均 `stale`，不放行、不重复修复；第 2 轮 `v2` 通过 → 原流程 `end` 执行并 `done`；回执台账顺序 `applied / duplicate / stale / stale / applied`；非法 verdict → `invalid` 不改状态；场景 3 期间实例数始终为 3。
- **4.x 复审仍退回 → 转人工**：状态 `waiting_human`、`judge.status=escalated`、自动修复仍只用 1 次（`used=1/1`）、轮次停 2、保留未解决问题（`evidence_gap`）、等待原因写明自动修复已用 1/1 次、外部调用 = 4（无第二次修复）、业务结果 `not_completed`；转人工后再来回执 `stale` 不采纳、状态不变、不再修复；缺 `receiptId` 的回执被拒（无法去重）。
- **5.x 审计服务不可用**：保持 `waiting_judgment`（不判失败、不替它给通过），步骤标 `remote_unavailable`，**只发起 1 次判断请求、不自动重发**；替身恢复后可经回执续跑并完成；纯判断直连流程无可证明业务成果 → 如实记 `flow_ended_only`（不虚构成果）。
- **6.x 回归**：流程目录版本（`flow.sub` v1/v2）、子流程反查（`flow.parent` 锁定 v1）、已发布版本精确读取与不存在版本明确报错不回退、草稿试运行可跑通且不进正式运行历史、运行列表过滤与判断元信息字段齐全、父流程含子流程节点按既有约定只能存草稿不能发布（回归既有门禁，非本批引入）。

### 5.2 浏览器实测（7.1–7.20，产品真实入口 `/app`）

目录页 → 人工创建流程 → 节点库「业务协作」出现「请求判断」→ 添加草稿生成能力并映射输入 → 添加「请求判断」并选判断服务 `audit.opinion`、修复能力 `draft.repair`、用上游变量 chip 填 `$.n1.draft` → 连线 3 条 → 产品校验通过 → 保存草稿 → 发布 v1 → 试运行（suggested≠recommended）→ 运行结果出现「运行详情」→ 运行详情展示原流程 4 节点快照、轮次/版本链 `[v1,v2]`、退回问题六字段、1 次修复记录、1 条复审记录、业务结果「业务目标已完成」→ 运行管理列出全部实例（含等待原因）→ 转人工实例详情显示「转人工处理 / 未解决问题 evidence_gap / 自动修复 1/1 / 业务结果未完成」→ 回执台账 5 条（2 采纳 + 1 重复 + 2 过期）→ 服务不可用实例详情步骤标「远端不可用」且说明不自动重发 → 全程零脚本错误。

### 5.3 关键运行标识（最近一次全量，见 `verify/verify_b3_report.json`）

`rid1` 正常 `run-20261223T084955-19fea3`｜`rid2` 退回修复 `…-1a0b67`｜`rid3` 挂起/回执 `…-2b4c66`｜`rid4` 转人工 `…-15ad89`｜`rid5` 服务不可用 `…-47ab11`

### 5.4 截图（`agent-orchestration/evidence/b3-judge-shots/`）

| 截图 | 内容 |
|---|---|
| `00-catalog.png` | 流程目录页（可见 `flow.judge` 等） |
| `01-judge-node-props.png` | 「请求判断」节点属性面板（三项目录选择 + 上游变量 chip） |
| `02-designer-flow.png` | 画布连线后的流程（3 条连线） |
| `03-run-detail-returned-fixed.png` | 退回 → 修复 v1→v2 → 复审通过的运行详情 |
| `04-run-manager.png` | 运行管理（多实例 + 等待原因） |
| `05-run-detail-waiting-human.png` | 转人工实例详情（1/1、evidence_gap、not_completed） |
| `06-run-detail-receipts-dedup.png` | 回执台账 5 条（applied/duplicate/stale） |
| `07-run-detail-judge-unavailable.png` | 判断服务不可用（remote_unavailable） |

## 六、任务书「02 编排」逐条对照

| 任务书要求 | 实现 | 证据 |
|---|---|---|
| 用原画布节点配置只返回判断 | 节点库新增「请求判断」，配置只含判断服务 / 待判断路径 / 修复能力 / 参数映射，不配执行动作；引擎校验禁止执行配置 | 0.2–0.7、7.2–7.7、图 01/02 |
| 运行详情展示原流程、等待原因、退回问题、修复、复审及版本 | 运行详情面板展示 `flowSnapshot`、`waitingReason`、问题单六字段、修复记录 `v1→v2`、复审记录、版本链 | 7.11–7.13、2.4–2.5、图 03 |
| 审计替身只返回意见 | 替身 `/judge` 拒绝含 `task/capabilityId/action/execute/sideEffect` 的入参，只回 `verdict/issues/opinion` | `verify_b3_judge.py` 场景 1/2、替身 `judge_opinion` |
| 原实例驱动一次修复 | 退回后由同一 `runId` 调用 `repairCapabilityId` 恰好 1 次并升版；`maxRepair` 固定为 1 | 2.3、2.8、2.8c、3.9b、4.2、4.6 |
| 真实编排引擎跑正常、退回、重复回执、旧版本迟到、复审失败转人工 | 场景 1/2/3/4 全部跑真实引擎 | 1.x–4.x |
| 核对只有一个主实例、无额外派单、重复退回不重复修复 | 实例数不增；外部调用与替身计数核对；重复/过期回执不触发修复 | 1.6、2.8b、3.3、3.4、3.5、3.9b、3.9c |
| 回归目录版本、子流程反查 | 6.1–6.9 | 同左 |
| 不另建审批中心、不自做策略生成 | 本批未新建任何审批中心/策略生成逻辑；草稿内容由替身 `draft.propose` 提供，编排只做流程组织与回执受理 | 代码 diff 仅 4 文件、无新模块 |

## 七、真实与替身边界（如实标注）

| 角色 | 性质 | 说明 |
|---|---|---|
| 编排引擎 `orchestration_engine.py` / 服务 `orchestration_server.py` / 页面 `web/` | **真实（本批产品代码）** | 流程校验、执行、等待、回执去重、修复编排、转人工、运行管理/详情均为真实实现 |
| `verify/judge_standin.py` 的 `audit.opinion` | **替身** | 只按确定性规则（`suggested≠recommended` 出 `suggestion_conflicts_with_evidence`；`dataGap` 非空出 `evidence_gap`；其余 pass）返回意见，不接任何真实审计系统 |
| `verify/judge_standin.py` 的 `draft.repair` / `draft.propose` | **替身** | 合成草稿/修复；不是真实策略生成能力；修复不伪造 `dataGap` 证据 |
| `ORCH_CAPABILITY_SOURCES` | 隔离配置 | 指向替身的能力卡地址，仅本次验证使用；不写死业务数据/下拉选项/成功状态 |

## 八、可供整合的请求与回执样例（沿用已有标识与接口，未另造协议）

### 8.1 编排 → 判断服务（POST `{card.taskEndpoint}`，如 `http://127.0.0.1:28912/judge`）

```json
{
  "requestId": "op-r1",
  "flowRunId": "run-20261223T084955-1a0b67",
  "flowId": "flow.judge",
  "flowVersion": 1,
  "nodeId": "n3",
  "round": 1,
  "subject": { "version": "v1", "title": "…", "suggested": "…", "recommended": "…" },
  "subjectVersion": "v1",
  "inputs": {},
  "callerId": "orchestration",
  "contextId": "…"
}
```

- 同步返回（有 `verdict` 即刻按回执处理）或异步（无 `verdict` 保持 `waiting_judgment`，等待后续回执）。
- 服务不可达时保持等待并标 `remote_unavailable`，**不自动重发**。

### 8.2 判断服务返回的意见（替身示例）

```json
{
  "receiptId": "rcpt-3f9c1a2b7d10",
  "verdict": "returned",
  "opinion": "建议值与证据推荐值不一致，请按证据修正",
  "opinionOnly": true,
  "issues": [
    { "code": "suggestion_conflicts_with_evidence", "where": "suggested",
      "original": "…", "basis": "…", "impact": "…", "fixRequest": "…", "field": "suggested" }
  ]
}
```

### 8.3 回执入口（人工/异步回执统一走这里）

`POST /api/runs/{rid}/judge/{nodeId}/receipt`

```json
{ "receiptId": "rcpt-manual-r1", "round": 1, "subjectVersion": "v1", "verdict": "returned",
  "issues": [{ "code": "suggestion_conflicts_with_evidence", "where": "suggested", "original": "…", "basis": "…", "impact": "…", "fixRequest": "…", "field": "suggested" }],
  "opinion": "…" }
```

- `receiptId` 必填（去重键）；返回 `applied` / `duplicate` / `stale` / `invalid` 与 `verdict`、`outcome`、`run`。
- 第二次同 `receiptId` → `duplicate`；轮次/版本不匹配或不在等待态 → `stale`；`verdict` 非 `pass/return(ed)` → `invalid`。

### 8.4 修复能力调用（引擎内部，POST `{repairCard.taskEndpoint}` / `…/tasks`）

```json
{ "capabilityId": "draft.repair", "params": { "subject": { "version": "v1", "…": "…" }, "issues": [ … ], "round": 1, "flowRunId": "…", "nodeId": "n3" } }
```

- 返回中取新版本（`result.subject/draft/repaired` 或带 `version` 的顶层对象），必须**升版**，否则转人工。

## 九、未接项与补齐清单（含归属建议）

| 未接项 | 现状 | 补齐责任/方向 |
|---|---|---|
| 判断服务不可用后的自动恢复/自动重推 | 保持 `waiting_judgment` + `remote_unavailable`，不自动重发；只能等回执入口或人工处理 | 编排后续批次（重试策略/超时）；本批刻意不做以免违背“不自动重发” |
| 转人工（`waiting_human`）后的处理入口 | 只标记状态与未解决问题，不建审批中心 | 交由人工处理流程 / 能力中心 / 编排后续批次；按任务书不另建审批中心 |
| 判断服务的执行期版本锁定比对 | 仅用登记卡信息，未在执行时比对能力版本是否漂移 | 能力中心契约版本化后由编排接入（跨模块） |
| 等待态超时/取消 | `waiting_judgment`、`waiting_human` 无超时与取消策略 | 编排后续批次 |
| 回执入口鉴权 | 无鉴权（现阶段不建权限与角色） | 平台统一鉴权后接入 |
| 草稿试运行等待态不在运行管理列表 | 设计如此（草稿试运行不进正式运行历史）；回执可续跑 | 保持现状 |
| 运行管理筛选/分页 | 全量只读列表，无按状态筛选/分页 | 后续体验优化 |

## 十、约束遵守自查

- 独立副本 `B-第三批/agent-orchestration`；未改 `B-第二批` 基线、未改在用 18440/18441、未碰他人目录（任务书目录下 `02-编排-第三批` 为他人/其他环境在用，只读未动）。
- 复用既有引擎与服务路由风格、既有运行/回执数据结构与命名；未另起系统。
- 未写死业务数据、下拉选项、标题、计算结果或成功状态；运行结果均由真实引擎按输入推导。
- 未建设权限/角色；未新增审批中心；未自做策略生成。
- 替身显式标注为替身（`verify/judge_standin.py`），接口与页面均标注「审计服务/替身」边界。
- 未合版；停在副本等待复核。

## 附：复核建议路径（约 10 分钟）

1. `py -3 verify\verify_b3_judge.py` 看 92/92 通过，报告落 `verify/verify_b3_report.json`。
2. 按第二节起 28912 替身 + 28903 编排，打开 `http://127.0.0.1:28903/app`：节点库 → 请求判断 → 配 `audit.opinion` / `$.n1.draft` / `draft.repair` → 保存发布 → 试运行 → 运行管理 → 运行详情。
3. 对照 `evidence/b3-judge-shots/` 8 张截图与 `b2-to-b3.diff`。
4. 回归：`py -3 verify\verify_b2_api.py`（56/56）与夹具环境 `verify_b2_fixture.py`（58/58）。