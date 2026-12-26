# 03 自动化任务管理 · v1.1 交付说明（运行管理接真实隔离作业 · 06 派工任务书「03 自动化」片段）

> 归属：03 自动化任务｜状态：**已完成自测，停在独立副本 `03-四菜单原型-v1.1`，待总设计独立复核，未合版**
> 基线：`2026-12-23_自动化任务管理设计讨论_v1.0/03-四菜单原型-v1.0` + 共享根 `四方并行实施-20261220-v1/03-自动化`（v3 引擎/service，**只读使用、未修改**）
> 本批范围：**仅「运行管理 › 操作号回查」接入真实 v3 隔离服务的只读回查**；其余三菜单与原有本地模拟回查保持不变，不回退。

---

## 一、隔离入口

| 项 | 值 |
|---|---|
| 页面入口（离线 `file://`） | 双击 / 浏览器打开 `03-四菜单原型-v1.1/index.html` |
| 可选本地静态服务 | 在 `03-四菜单原型-v1.1` 下 `python -m http.server 18761 --bind 127.0.0.1`，访问 `http://127.0.0.1:18761/index.html` |
| 页面内真实回查入口 | 左侧「运行管理」→ 页签「操作号回查」→ 下方卡片 `#rk-card`「真实只读回查（v3 隔离服务）」 |
| v3 隔离服务（只读使用） | `C:\sjw-agent-studio\四方并行实施-20261220-v1\03-自动化\server\api.py`，本批验证/手测用端口 `18871`（空闲回环端口）+ **临时 sqlite 库** |
| 页面存储隔离 | `localStorage` 键 `atp.real.v1` 只存服务地址配置；不写 `ATP.state`，真实回查不产生任何本地模拟记录 |

## 二、启动与停止方法（PowerShell 7）

```powershell
# 1) 起 v3 隔离服务（只读使用既有 v3 引擎；独立端口 + 临时库 + 关闭调度器，不碰在用服务/库）
Set-Location "C:\sjw-agent-studio\四方并行实施-20261220-v1\03-自动化"
$env:AUTOMATION_API_PORT  = "18871"
$env:AUTOMATION_DB_PATH   = "$env:TEMP\atp-real-lookup-manual.sqlite3"
$env:AUTOMATION_SCHEDULER_ENABLED = "0"
python server\api.py 18871

# 2) 打开页面 03-四菜单原型-v1.1\index.html → 运行管理 → 操作号回查
#    服务地址填 http://127.0.0.1:18871 → 「检测服务」显示在线 → 输入操作号 → 「真实只读回查」

# 3) （可选）先用只读模板生成一条隔离作业，拿到可查的操作号：
#    POST http://127.0.0.1:18871/api/run-readonly  {见第八节样例}
```

停止：`Ctrl+C` 停服务；或 `Get-NetTCPConnection -LocalPort 18871 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`。

一键自测（脚本自起 v3 临时服务 18871 + 临时 sqlite + 独立 Chrome profile，结束时停服务并清理临时库；**无需手工起服务**）：

```powershell
Set-Location "C:\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-23_自动化任务管理设计讨论_v1.0\03-四菜单原型-v1.1"
node tests/real_lookup.mjs     # 真实只读回查 9 项，写 tests/real_lookup_report.json 与 screenshots/real-lookup-0*.png
node tests/acceptance.mjs      # 既有六条验收 25 项回归（会重写 tests/report.json）
node tests/smoke.mjs           # 入口与四菜单冒烟
```

## 三、相对基线的可复核 diff

- 统一 diff 文件：`03-四菜单原型-v1.1/DIFF-v1.0-to-v1.1.patch`（基线 `03-四菜单原型-v1.0` → 副本 `03-四菜单原型-v1.1`，改 3 个文件、156 行）。
- 复核：`git diff --no-index 03-四菜单原型-v1.0/assets/ui-runs.js 03-四菜单原型-v1.1/assets/ui-runs.js`，或直接查看 patch 文件。

## 四、变更文件清单

### 4.1 修改（3 个）

| 文件 | 改动摘要 |
|---|---|
| `index.html` | 页面标题标注 v1.1；在 `ui-runs.js` 前引入 `assets/real-lookup.js`（经典 `<script>`，`file://` 可用） |
| `assets/styles.css` | 增加 `pre.json` 等只读结果展示样式（用于实际输出/证据 JSON 块） |
| `assets/ui-runs.js` | `renderLookup()` 保留原有「操作号回查（本地模拟）」不变，下方新增 `#rk-card`「真实只读回查（v3 隔离服务）」：服务地址 `rk.url`、检测服务 `rk-probe`、操作号 `rk.op`、可选授权引用 `rk.auth`、真实只读回查 `rk-go`；新增 `renderRealLookup(res)`（`data-rk-result="found|not_found|forbidden|unavailable|invalid_config|invalid_input"`；`status=unknown` 时出现 `[data-rk-unknown="1"]` 提示「禁止自动重发」，且区块内**无任何重试/重发按钮**；found 时展示执行状态与业务结果分列、identity 全字段、回执、实际输出、证据、事件表） |

### 4.2 新增（本批接入 + 测试 + 证据）

| 文件 | 说明 |
|---|---|
| `assets/real-lookup.js` | `window.ATP.real`：`cfg/setCfg/validBase/probe/lookup`；只发 `GET /api/health`（4s 超时）与 `GET /api/operation/{operation_id}`（6s 超时，可选 `X-Auth-Ref` 头）；统一返回 `{ok, kind:'found'|'not_found'|'forbidden'|'unavailable'|'invalid_config'|'invalid_input', …}`；不写 `A.state`、不回退本地模拟 |
| `tests/real_lookup.mjs` | 真实只读回查实测脚本（自起 v3 临时服务 18871 / 临时 sqlite / CDP 9369 独立 Chrome，输出 `tests/real_lookup_report.json` + 6 张截图） |
| `tests/real_lookup_report.json` | 最近一次实测结果（9/9 PASS、生成的操作号与 job_id） |
| `screenshots/real-lookup-01-found.png` … `-06-after-restart.png` | 6 张实测截图（见 5.3） |
| `DIFF-v1.0-to-v1.1.patch` | 相对 v1.0 的统一 diff |
| `DELIVERY.md` | 本文件 |

> `tests/report.json` 为 `acceptance.mjs` 的运行产物；本副本已恢复为与 v1.0 基线一致，以便 diff 只含本批改动（重跑 `acceptance.mjs` 会重新生成它）。

## 五、测试结果（全部实跑于 v1.1 副本，2026-12-23）

| 套件 | 结果 |
|---|---|
| `node tests/real_lookup.mjs`（本批新增） | **9 / 9 PASS** |
| `node tests/acceptance.mjs`（既有六条验收回归） | **25 / 25 PASS**，脚本错误 0 |
| `node tests/smoke.mjs`（入口与四菜单冒烟） | 通过（脚本/控制台/页面错误均为空） |

### 5.1 real_lookup 九项实测明细

| # | 场景 | 结果与证据（`tests/real_lookup_report.json`） |
|---|---|---|
| 3.1 | 真实只读区块可见 + 检测服务在线 | `probe=online` |
| 3.2 | 正常只读作业：按 `operation_id` 找回 job_id / 流程实例 / 节点 / 分片 / 轮次 / 模板@版本 / 实际输出；执行状态与业务结果分列 | `operation_id=fr-ro-1797987180206`、`job_id=job-8e142d1ee5ea`、`status=succeeded`、`biz_result=not_applied`、`total_qty=540`；页面本地模拟记录数仍为 0 |
| 3.3 | 同号重送：同操作号同参再次受理返回原作业 | `duplicate=true`、同一 `job_id`、作业数仍为 1 |
| 3.4 | 回执丢失后查回：丢弃受理响应，按操作号仍查回原作业与实际输出 | `fr-lost-…`、`job-ff181a9906e4`、`round_no=4`、`total_qty=540` |
| 3.5 | 查无记录 | 显示 `operation_not_found`（`data-rk-result="not_found"`）；不捏造记录、不落回本地模拟、不写入本地记录 |
| 3.6 | 结果未知 | `status=unknown` / `biz_result=unknown` 只读展示，出现「禁止自动重发」提示（`[data-rk-unknown="1"]`），区块内按钮数 = 0（无重试/重发） |
| 3.7 | 服务不可用 | `data-rk-result="unavailable"` 并明确「未回退本地模拟数据」，本地模拟记录数仍为 0 |
| 3.8 | 服务重启（同一临时库） | 重启后按同一操作号仍查回原 `job_id` 与实际结果 |
| 3.9 | 其余三菜单 + 原有本地模拟回查区块保持可用 | 任务/调度/模板三菜单均有内容，本地模拟回查仍可用（不回退） |

> 说明：3.6 的 `unknown` 作业由测试脚本直接写入**临时 sqlite**（测试夹具），因为只读模板 `inventory-summary@v1` 本身不会产生 `unknown`；该夹具仅存在于临时库，不进入产品代码、不写死到页面。

### 5.2 截图（`03-四菜单原型-v1.1/screenshots/`）

| 截图 | 内容 |
|---|---|
| `real-lookup-01-found.png` | 正常回查命中：执行状态与业务结果分列 + job_id/流程实例/节点/分片/轮次/输出 |
| `real-lookup-02-lost-then-recovered.png` | 受理回执丢失后按操作号查回原作业 |
| `real-lookup-03-not-found.png` | 查无记录（operation_not_found，不捏造、不回退模拟） |
| `real-lookup-04-unknown-no-resend.png` | 结果未知：禁止自动重发提示、无重发按钮 |
| `real-lookup-05-unavailable.png` | 服务不可用：未回退本地模拟数据 |
| `real-lookup-06-after-restart.png` | 服务重启后同一临时库仍查回原 job_id |

## 六、任务书「03 自动化」逐条对照

| 任务书要求 | 实现 | 证据 |
|---|---|---|
| 基线 v1.0 + 共享根 v3；原页面依赖本地演示数据 | 在 v1.1 副本增量接入；v3 引擎原样复用，只读调用 | 第四节清单、patch |
| 仅接运行管理的只读回查，使用现有 v3 临时服务及库存只读作业 | 只发 `GET /api/health` 与 `GET /api/operation/{op}`；使用 `inventory-summary@v1` 只读模板 | `assets/real-lookup.js`、3.1/3.2 |
| 按 operation_id 找回 job_id、流程实例、节点、分片、轮次和实际回执 | `renderRealLookup` 展示 `identity.*`、回执行、实际输出、事件 | 3.2、图 01 |
| 分开任务状态与业务结果 | 徽章分列 `jobStatusBadge(status)` 与 `bizBadge(biz)`，key-value 分两行 | 3.2、3.6、图 01 |
| 测同号重送、查无记录、回执丢失后查回、服务不可用及重启 | 3.3 / 3.5 / 3.4 / 3.7 / 3.8 | 同左 |
| 未知禁止自动重发 | `unknown` 只读展示 + 提示语；区块无任何按钮；不发任何写请求 | 3.6、图 04 |
| 真实模式不回退模拟 | 失败/查无/未知均停留真实区块提示，不落回 `A.run.lookup` | 3.5、3.7、`assets/real-lookup.js` |
| 触发流程只记录触发，不为纯判断捏造作业 | 本批未改触发流程；回查不创建任何作业或记录；查无记录时明确说明「触发记录与纯判断不产生作业」 | 3.5、3.7（本地记录数 0） |
| 其余三菜单不回退 | 3.9 + acceptance 25/25（任务/调度/模板/运行其余页签） | 3.9、5 节 |

## 七、真实与替身边界（如实标注）

| 角色 | 性质 | 说明 |
|---|---|---|
| 页面真实只读回查区块 `#rk-card` | **真实**（接本机隔离 v3 服务） | 数据来自 `GET /api/operation/{op}` 实际返回，页面逐字段渲染 |
| v3 隔离服务 `server/api.py` + 只读模板 `inventory-summary@v1` | **真实引擎 + 隔离环境** | 临时 sqlite、调度器关闭、回环端口；不是生产、不写业务库 |
| 原「操作号回查（本地模拟）」区块 | **本地模拟（保留）** | 与真实区块上下分列、标题标注，互不回退 |
| 3.6 的 `unknown` 作业 | **测试夹具** | 仅测试脚本直接写入临时 sqlite，验证页面对 `unknown` 的只读与禁重发展示 |
| 触发流程、纯判断 | 不产生作业 | 页面查无记录属正常，不捏造 |

## 八、可供整合的请求与回执样例（沿用 v3 既有接口与字段）

### 8.1 只读回查请求（页面/外部整合均用这一条）

`GET http://127.0.0.1:18871/api/operation/fr-ro-1797987180206`（可选头 `X-Auth-Ref`，只影响写作业权限校验，只读作业不校验）

### 8.2 命中响应（v3 实际结构）

```json
{
  "ok": true,
  "data": {
    "identity": {
      "operation_id": "fr-ro-1797987180206",
      "job_id": "job-8e142d1ee5ea",
      "flow_run_id": "flow-run-77",
      "step_id": "step-read-3",
      "shard_id": "shard-B",
      "round_no": 2,
      "template_id": "inventory-summary",
      "template_version": "v1",
      "mode": "simulate",
      "input_digest": "…"
    },
    "job": { "job_id": "job-8e142d1ee5ea", "status": "succeeded", "biz_result": "not_applied", "…": "…" },
    "result": { "status": "succeeded", "biz_result": "not_applied", "receipt": null, "output": { "total_qty": 540, "…": "…" }, "evidence": {}, "…": "…" },
    "events": [ { "event_no": 1, "status": "…", "biz_result": "…", "note": "…" } ]
  }
}
```

### 8.3 查无记录响应（HTTP 404）

```json
{ "ok": false, "error": "operation_not_found", "operation_id": "fr-none-…" }
```

写作业未带匹配授权引用时：HTTP 403 `{"ok": false, "error": "forbidden", "note": "写作业须提供匹配的授权引用"}`（页面只读展示提示，不自动重发）。

### 8.4 生成隔离只读作业的请求（仅供测试，见 `tests/real_lookup.mjs`）

`POST http://127.0.0.1:18871/api/run-readonly`

```json
{ "operation_id": "fr-ro-1797987180206", "flow_run_id": "flow-run-77", "step_id": "step-read-3",
  "shard_id": "shard-B", "round_no": 2, "snapshot_ref": "snap-2026w1" }
```

返回 `{ "ok": true, "data": { "duplicate": false, "result": { "job_id": "job-8e142d1ee5ea", "status": "succeeded", "biz_result": "not_applied", "output": { "total_qty": 540, … } } } }`；同号同参重送返回 `duplicate: true` 与同一 `job_id`。

## 九、未接项与补齐清单（含归属建议）

| 未接项 | 现状 | 补齐责任/方向 |
|---|---|---|
| 写作业（提交需求/执行类）真实调用、重放/对账 | 本批只做只读回查；只读模板禁止 reconcile，未接写入 | 03 自动化后续批次（与 04 能力中心调用准入协同） |
| 鉴权与权限 | 仅支持可选 `X-Auth-Ref` 透传，页面无账号体系 | 平台统一鉴权后接入（现阶段不建权限角色） |
| 触发流程只记录触发、纯判断不建作业的真实联动 | 页面与说明已表达该语义；跨流程真实写入不在本批 | 编排（02）→ 自动化（03）事件联动的后续批次 |
| 真实区块的批量/分页、按状态筛选 | 单操作号回查 | 后续体验优化 |
| 真实结果与本地演示记录的导入/合并 | 刻意隔离（真实不落本地记录） | 如需保留回查历史另立需求 |

## 十、约束遵守自查

- 独立副本 `03-四菜单原型-v1.1`，未改 v1.0 基线、未改 v3 引擎、未碰其他模块目录与在用端口（18440/18441/18460 等）。
- 页面信息架构与视觉风格未改：仅在既有「操作号回查」下方增量新增真实区块，原有本地模拟区块原样保留。
- 未写死业务数据/选项/结果：展示字段全部来自 v3 实际响应；无成功状态伪造。
- 未建权限/角色；未合版；停在副本等待总设计复核。