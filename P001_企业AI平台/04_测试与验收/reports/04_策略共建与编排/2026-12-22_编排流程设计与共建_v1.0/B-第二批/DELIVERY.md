# B-第二批 交付说明（v1.1 · 流程版本与主子流程双向浏览）

- 依据任务书：`05_v1.1_给B的第二批实施提示词.md`（替代原 `05`，单独转发）
- 前置已读：`02_流程版本与主子流程浏览.md`、`03_编排五轮与整体设计定稿.md`、`04_B首版复核与调整清单.md`、`B-首版/DELIVERY.md`
- 基线：`B-首版/agent-orchestration`（**只读，未改动**）
- 交付目录：`B-第二批/agent-orchestration`
- 生成时间：2026-12-23

> **交付声明**：本批**停在隔离版**，未合入任何在用构建、在用服务或其他模块，未提交 Git，未切换现有入口。等待总设计独立复核。

---

## 一、隔离入口

| 用途 | 地址 | 数据根 | 说明 |
| --- | --- | --- | --- |
| **产品库（本批主体验入口）** | `http://127.0.0.1:28902/app` | `B-第二批/runtime-b2/orch-data` | 真实产品路径，全部验收在此完成 |
| **夹具库（另库版本夹具）** | `http://127.0.0.1:28903/app` | `B-第二批/runtime-b2-fixture/orch-data` | 多层已发布关系 / 间接循环 / 缺失引用 / 旧版无快照 / 升级场景；**不计作真实嵌套执行或发布** |
| B-首版只读基线 | `http://127.0.0.1:28901/app` | 首版数据根 | 首版环境仍在运行，**本批全程未触碰** |

三者均为回环端口（`127.0.0.1`），互不共享数据根。端口 `8766 / 8767 / 8128 / 18760 / 18793` 全程未占用、未触碰。

## 二、启动与停止方法

```bash
cd "C:/sjw-agent-studio/企业AI大脑-项目纪实/2026-12-22_编排流程设计与共建_v1.0/B-第二批/agent-orchestration"

# 产品隔离环境（28902）
python verify/start_b2_env.py

# 夹具隔离环境（28903）
python verify/start_b2_fixture_env.py
```

- 就绪标志：打印 `UPSTREAM= / ADAPTER= / DATA_ROOT= / DEMO_URL= / READY`。
- **停止**：在对应终端按 `Ctrl+C`。脚本 `finally` 中只 `stop_proc` 自己启动的三个进程（自动化上游 / HTTP 适配器 / 编排服务），打印「已停止本环境启动的全部服务。」，**不会误停 28901 首版环境或任何在用服务**。
- 可覆盖环境变量：`B2_ORCH_PORT`（默认 28902）、`B2_DATA_ROOT`（默认 `B-第二批/runtime-b2/orch-data`）、`B2_FIX_PORT`（默认 28903）。
- 上游与适配器始终在系统临时目录内各自隔离；产品数据根持久落盘，便于刷新/重开验证与取证。

## 三、相对首版的可复核 diff

| 文件 | 字节 | 内容 |
| --- | --- | --- |
| `B-第二批/diff/modified.patch` | 148,855 | 5 个被修改文件相对 `B-首版` 的统一 diff |
| `B-第二批/diff/added.patch` | 104,181 | 5 个新增文件全文 |

复核方式：

```bash
cd "C:/sjw-agent-studio/企业AI大脑-项目纪实/2026-12-22_编排流程设计与共建_v1.0"
# 以 B-首版 为 a 侧、B-第二批 为 b 侧逐文件核对
diff -u B-首版/agent-orchestration/orchestration_engine.py \
        B-第二批/agent-orchestration/orchestration_engine.py
```

## 四、变更文件清单

机器可读版本：`B-第二批/变更文件清单.json`（含每项 baseline / 当前 sha256 与字节数）。

**5 新增 / 5 修改 / 0 删除 / 55 未变**（统计口径：仅源码与契约，排除 `__pycache__ / flows / runs / draft_trials / evidence / runtime / before-fix` 等运行产物）。

**新增（5）**

| 文件 | 字节 | 作用 |
| --- | --- | --- |
| `verify/start_b2_env.py` | 3,799 | 产品隔离环境（28902 + 持久数据根） |
| `verify/start_b2_fixture_env.py` | 10,510 | 另库版本夹具环境（28903）+ 幂等 `seed()` |
| `verify/verify_b2_api.py` | 19,186 | 接口测试（自起独立服务 + 临时数据根） |
| `verify/verify_b2_fixture.py` | 23,399 | 夹具验证（接口层 + 浏览器层） |
| `verify/verify_b2_product.py` | 44,961 | 产品入口真实点击验收 |

**修改（5）**

| 文件 | 首版字节 → 本批字节 | 改动要点 |
| --- | --- | --- |
| `contracts/flow.schema.json` | 5,427 → 6,457 | node `type` 增 `subflow`；新增可选 `inputs`（开始节点输入契约）、`targetFlowId`、`targetVersion`、`callMode`；`outputs` 描述补充结束节点输出契约。**全部为可选扩展，未动既有 required** |
| `orchestration_engine.py` | 114,812 → 142,182 | 版本聚合视图、精确版本读取、布局按 scope 隔离与快照、调用子流程引用检查、引用方反查、调用树、影响摘要、升级预览、发布与执行阻断 |
| `orchestration_server.py` | 23,353 → 27,783 | `/api/flows` 改聚合；新增 `/api/flows/{fid}`、`/published/{v}`、`/calls`、`/callers`、`/impact`、`/upgrade-preview`；layout 路由支持 `scope`；发布后触发布局快照 |
| `web/app.html` | 29,952 → 33,693 | 面包屑 `<nav>`、只读条、目录卡双版本、引用区/调用树/反查/悬停信息卡、契约声明行等 CSS 与结构 |
| `web/app.js` | 71,759 → 111,821 | 整文件重写：双版本目录、只读视图、调用树与反查、升级草稿、面包屑与会话恢复、局部 DOM 更新、契约声明 UI |

**删除（0）**。**未变（55）** 明细见 `变更文件清单.json`。

**基线完整性**：`B-第二批/agent-orchestration/MANIFEST.b1.sha256.json`（60 项，复制时生成）经交付前复核——**60 项哈希全部一致，0 不一致 / 0 缺失**，B-首版未被污染。

## 五、测试结果（三类证据分开报告）

### 5.1 产品实操（真实浏览器点击，产品入口 28902）

`verify/verify_b2_product.py` · 日志 `B-第二批/logs/verify_b2_product.log`

**PASS 92 / FAIL 0 / NOTE 2**

| 段 | 覆盖验收标准 | 项数 | 结果 |
| --- | --- | --- | --- |
| A | 验收 1：新建→发布 v1→刷新仅已发布 v1 无虚假草稿→编辑保存 v2 草稿→同卡双版本与双筛选→发布版只读/草稿可编辑→草稿移节点后回看 v1 验证节点与布局隔离→发布 v2 后只显示当前 v2、历史 v1 仍可精确打开 | 32（A01–A32，含 A16 residual、A24 双筛选不重复） | 全 PASS |
| B | 验收 2：业务协作 › 调用子流程（目标/锁定版本/调用节点/模式/契约映射）、保存关闭重开、发布前引用检查、含未支持节点的发布与试运行明确阻断 | 18（B01–B18） | 全 PASS |
| C | 验收 3：调用树默认收起按具体版本展开、草稿/正式引用区分、悬停信息卡、键盘聚焦、点击定位 | 7（C01–C07） | 全 PASS |
| D | 验收 4：面包屑下钻、返回恢复筛选/展开/选中/未保存修改、不静默保存覆盖丢弃 | 10（D01–D09 + D04b） | 全 PASS |
| E | 验收 5：子流程发新版后旧引用仍锁旧版、新建引用默认新版、升级只生成草稿、取消无变化、缺版本不自动回退、未保存修改时阻断升级 | 15（E01–E13 + E05b + E05c） | 全 PASS |
| F | 回归：人工创建、AI 规则演练与差异撤销/重做、原只读试运行、运行历史、脚本零错误 | 12（F01–F12） | 10 PASS + 2 NOTE |

两条 NOTE（如实标注，非缺陷）：

- `F08` 模型通道为**规则演练（非真实 AI 推理）**，界面已明确标注。
- `F11` 历史回看沿用首版运行视图入口；本轮运行记录 1 条。

**产品库最终状态（28902，可直接复核）**

| flowId | 名称 | 当前发布 | 修改草稿 | 版本历史 | 调用 | 被引用 |
| --- | --- | --- | --- | --- | --- | --- |
| `flow.design.mxz06n4z` | 库存只读汇总 | **v3** | 无（`draftResidual=true`，发布遗留同版草稿不算新版草稿） | v1 已替代 / v2 已替代 / v3 当前 | 0 | 1 个主流程 |
| `flow.design.mxz07j7a` | 订单核对 | 无 | **草稿 v1** | — | 1（锁 `mxz06n4z@v3`，独立执行） | 0 |

运行记录 1 条（`trial` / `done`，试算隔离）。

### 5.2 夹具验证（另库 28903，单独标注）

`verify/verify_b2_fixture.py` · 日志 `B-第二批/logs/verify_b2_fixture.log`

**PASS 58 / FAIL 0 / NOTE 1**（接口层 F01–F23 + 浏览器层 G01–G36）

夹具 `seed()` **直接写入版本文件、未经发布接口**（幂等），用于构造真实产品路径无法发布出的结构：

| 夹具流程 | 构造目的 |
| --- | --- |
| `flow.fx.leaf` | v1（3 节点，**故意无布局快照**）+ v2（4 节点，有快照） |
| `flow.fx.mid` | v1 调 leaf v1（等待完成）——**二层已发布关系** |
| `flow.fx.main1` | v1 三处调用（mid v1 / leaf v1 独立 / leaf v1 等待）、v2 部分升级、draft v3 仍锁 v1；**三个 scope 各有不同布局**（v1 y=150 / v2 y=300 / draft y=460） |
| `flow.fx.main2` | v1 调 leaf **v2**——新建引用默认当前发布版 |
| `flow.fx.cyca` / `flow.fx.cycb` | v1 互引——**间接循环** |
| `flow.fx.missing` | v1 引用不存在的 `flow.fx.nope@v1`——**缺失引用** |

关键验证点：调用树逐层展开与复用同一对象（G03–G13）、同一父流程两处调用分别定位（G16）、悬停信息卡与键盘聚焦（G17/G18）、升级基线约束（G19）、草稿引用点击定位并按草稿布局展示（G20/G21）、历史版本精确打开与布局隔离（G22–G24）、**旧版无快照时明确标注「不还原历史坐标」并按该版本节点自动排布**（G25/G26）、循环与缺失明确提示（G27/G28）、影响摘要基于真实引用并标明外部计划未接入（G29）、升级先展示差异、取消无变化（G30/G31）、矮视口下面包屑返回恢复滚动位置（G33–G36）。

- NOTE `F23`：**夹具直接写入版本文件，未经发布接口；多层关系仅验证浏览与锁版，不计作真实嵌套执行或发布。**

### 5.3 接口测试（自起独立服务 + 独立临时数据根）

`verify/verify_b2_api.py` · 日志 `B-第二批/logs/verify_b2_api.log`

**PASS 56 / FAIL 0 / NOTE 1**（V01–V18 / W01–W06 / X01–X12 / Y01–Y21）

- **V（聚合与精确读取）**：空库为空不写死样例、未发布只有草稿、发布后同卡只有当前发布版无虚假草稿、发布遗留同版 `draft.json` 记为 `residual` 且不删除、读草稿接口对 residual 明确报错、同卡双版本、按 flowId 聚合不重复、精确读 v1 命中、读不存在版本报错且**不回落草稿或其他版本**、有 v2 草稿时读 v1 仍精确、发布 v2 后只显示 v2、版本历史按实际 `status` 记录判断 superseded（**不靠名称或最大版本号推断**）、历史 v1 仍可精确打开、单卡接口与目录一致。
- **W（布局隔离）**：草稿布局按 scope 读、发布时草稿布局定格为 `v{N}` 快照、新草稿拖动不改变历史版本坐标、v2 与 v1 布局相互独立、**非法 scope 被拒绝且不落盘**（只允许 `v<版本号>` 或 `draft`）、无快照版本返回 `snapshot=false`。
- **X（引用检查与阻断）**：独立子流程真实发布、含 subflow 的定义可设计（不误报定义非法）、明确列出尚无执行支持的节点、引用检查按锁定版本解析、设计保存不受阻断、**含未支持节点的发布被明确阻断**、**含未支持节点的试运行被明确阻断**、自引用报错、缺失引用报错且不自动回退、未锁定版本报错、锁定版本不存在报错不回落 v1。
  - NOTE `X12`：含调用子流程的流程无法真实发布，**间接循环不在本接口库构造，改由夹具库验证**。
- **Y（反查/调用树/影响/升级）**：反查区分草稿引用与正式引用、调用树按锁定版本解析并复用同一对象、按具体版本读取、读不存在版本不回落、影响摘要引用基于真实定义、**外部计划读不到时标明未接入（不填零）**、在途实例按本模块运行记录统计、子流程发新版后原父草稿仍锁旧版、子流程旧版未被改动、升级预览只读不落盘并给出精确差异、升级到不存在版本报错不自动回退、未选中节点不产生差异、确认后写入升级草稿且**只改选中引用的锁定版本**、未涉及设置原样保留、升级不改已发布内容、升级不产生发布、反查反映升级后的锁定版本。

### 5.4 既有回归（在 B-第二批 副本上重跑）

| 脚本 | 结果 | 日志 |
| --- | --- | --- |
| `verify_v6.py` | PASS 23 / FAIL 0 | `logs/regress_verify_v6.log` |
| `verify_boundaries.py` | PASS 9 / FAIL 0 | `logs/regress_verify_boundaries.log` |
| `verify_flow_identity.py` | PASS 13 / FAIL 0 | `logs/regress_verify_flow_identity.log` |
| `verify_gaps.py` | PASS 34 / FAIL 0 | `logs/regress_verify_gaps.log` |
| `verify_v5_outcome.py` | PASS 61 / FAIL 0 | `logs/regress_verify_v5_outcome.log` |
| `verify_identity_mismatch_outcome.py` | PASS 10 / FAIL 0 | `logs/regress_verify_identity_mismatch_outcome.log` |
| **合计** | **150 项全绿** | |

### 5.5 截图与日志路径

- 产品实操截图 **29 张**：`B-第二批/agent-orchestration/evidence/b2-product-shots/`
  `a01-catalog-empty` `a04-start-contract` `a10-card-draft-only` `a13-draft-direct-edit` `a14-published-v1-readonly` `a15-card-published-only` `a18-readonly-published` `a22-card-dual-version` `a27-v1-layout-isolated` `a29-card-published-v2` `a30-version-history` `a31-history-v1-opened` `b07-subflow-configured` `b10-publish-blocked` `b13-trial-blocked` `b15-subflow-reopened` `c03-cards-relations` `c04-call-tree` `c05-hover-info` `c07-located-caller-node` `d04-unsaved-restored` `d08-back-restored` `e05b-upgrade-blocked-unsaved` `e06-upgrade-preview` `e08-upgraded-draft` `e12-new-ref-default-latest` `f02-ai-propose` `f06-ai-diff` `f09-readonly-trial`
- 夹具截图 **11 张**：`B-第二批/agent-orchestration/evidence/b2-fixture-shots/`
  `g08-drill-mid-v1-readonly` `g14-callers-expanded` `g17-hover-info-card` `g20-locate-caller-node` `g22-version-history` `g23-history-v1-readonly` `g25-old-version-no-snapshot` `g27-cycle-marked` `g28-missing-marked` `g29-impact` `g30-upgrade-preview`
- 完整日志：`B-第二批/logs/`（3 份本批验收日志 + 6 份回归日志）

## 六、任务书 5 条行为 → 实现与证据对照

| # | 要求行为 | 实现要点 | 证据 |
| --- | --- | --- | --- |
| 1 | 按稳定流程 ID 聚合，一张卡同时显示当前发布版本与修改草稿；双筛选命中同一卡且不重复；点击卡片区分查看发布版与继续编辑草稿；旧版折入版本历史；不靠名称或最大版本号推断状态；发布遗留同版 draft 不算新版草稿、不删旧数据；精确版本读取不回落；布局按所查版本隔离；旧版无快照自动排布且不声称还原历史坐标 | `flow_card()` / `_current_published()`（逐个读 `v*.json` 的 `status`，superseded 由实际 current 推导）/ `_draft_state()`（`draft.version > max(published)` 才算有效草稿）/ `GET /api/flows/{fid}/published/{v}`（只读 `v{N}.json`，缺失即报错）/ `layout.draft.json` + `layout.v{N}.json` + `snapshot_layout()` | A01–A32、V01–V18、W01–W06、F02–F05、G23–G26 |
| 2 | 业务协作中增加调用子流程：目标 ID、锁定版本、调用节点、等待完成/独立执行模式、契约映射；保存/关闭/重开；发布前检查自引、间接循环、缺失引用；无执行支持时明确提示，允许设计保存，禁止假运行或绕过发布门禁 | node `type="subflow"` + `targetFlowId/targetVersion/callMode/paramMap`；`check_references()`（自引/缺失/非已发布/未锁定/直接与间接循环，深度上限 16、循环去重）；`_EXECUTABLE_TYPES` 白名单外的节点进入 `executionUnsupported`；`publish_flow()` 与 `_execute_flow_object()` 双处阻断 | B01–B18、X01–X11、F13/F14、G27/G28 |
| 3 | 主流程卡片按需逐级展开调用树（默认收起、按具体版本读直接调用、复用同一对象）；子流程显示被几个主流程引用、可展开；悬停显示名称/版本/状态/调用节点；点击打开对应版本并定位调用节点；区分草稿引用与正式引用；同一父流程多个调用点可分别定位；提供键盘聚焦与点击路径 | `call_tree(fid, version, max_depth=8)` 逐层解析、节点级 `cycle/missing/truncated` 标记；`_ref_index()` 一次遍历建 targetFlowId → 引用记录索引，区分 `refKind`；`list_callers()` | C01–C07、F06–F12、G03–G20 |
| 4 | 画布下钻用面包屑，返回恢复筛选、滚动、展开、选中和未保存修改；导航不静默保存/覆盖/丢弃草稿；沿用浅色商务风格，无引用不占大块空间，避免额外菜单与常驻技术面板 | `S.nav` 面包屑栈 + `S.sessions["flowId@scope"]` 会话；`snapshotCatalogFrame()` 在离开目录前记录、返回时恢复；`applyFrame` 不重放首次下钻的 focusNode，改用 `prev.selectedNode` | D01–D09 + D04b、G02、G33–G36 |
| 5 | 发布新版本只改变新建引用默认值；保留旧绑定，影响摘要基于真实引用；无法读取外部计划时标明未接入、不填零；支持选中引用生成升级草稿，遇已有草稿先展示差异并确认，不覆写未涉及设置；不改动已发布内容、在途实例或调度；未支持跨模块执行时用独立测试数据验证版本解析并列出未联调项 | `impact_summary()`（`schedules.available=false` 明确文案、`inFlight` 按 `TERMINAL_STATES` 反推）；`upgrade_preview()` 只读预览、基线优先取有效草稿否则以当前发布版另起新草稿、只改选中节点 `targetVersion`；`hasExistingDraft` 触发前端先展示差异 | E01–E13、Y01–Y21、F15–F21、G29–G31 |

## 七、本轮修复的真实产品缺陷（均在 B-第二批 内，未影响首版）

| # | 缺陷 | 根因 | 修复 |
| --- | --- | --- | --- |
| 1 | 升级勾选框与按钮键错流程 | `fillCallers` 用 `openUpgrade(flowId, ids)`，`flowId` 是**被引用的子流程**而非引用方；且 `S.upgradeSel` 仅按 `nodeId` 键，同一父流程 v1/v2/draft 的同号节点互相覆盖 | 按**引用方流程**分组，勾选框加 `data-upflow`、按钮改 `data-upgrade="<callerFlowId>"`，`openUpgrade(fid, ids)` 作用于引用方 |
| 2 | 升级会静默覆盖引用方草稿的未保存修改 | 确认后 `delete S.sessions[flowId+'@draft']` + `force:true` 重开 | `openUpgrade` 开头检测 dirty 会话，命中则弹明确错误且**不提供确认按钮**（E05b） |
| 3 | 升级基线过宽（历史已发布引用也可升级） | 未限制可升级范围 | 新增 `inUpgradeBase()`：有有效草稿→只有草稿引用可升级；无草稿→只有当前发布版引用可升级；更早历史版本引用一律保持原锁定版本、不提供勾选 |
| 4 | 返回目录不恢复筛选/展开/滚动 | `snapshotCatalogFrame()` 只在目录帧位于栈顶时记录；离开目录时未快照 | 改为「仅在 `S.view === 'catalog'` 时、向前找最近的目录帧」记录；`pushNavFrame` / `enterNew` / `openNewDraftFrom` 补调 |
| 5 | 返回时重放首次下钻的 focusNode，覆盖用户最新选中 | `applyFrame` 透传 `focusNode` | 改传 `focusNode:''`，用 `prev.selectedNode`（节点仍存在才恢复） |
| 6 | 悬停信息卡拦截相邻引用项点击 | `.info-pop` 参与命中测试 | 加 `pointer-events:none` |
| 7 | 只读模式仍显示「保存」按钮 | `switchView` 未同步 `saveBtn` | 补 `$('saveBtn').hidden = !inDesigner \|\| S.readonly;` |
| 8 | **属性面板文本框失焦触发 `change` → 整块重绘画布 → 首次点击被吞**（最关键） | `nTitle.onchange → renderCanvas()` 在 pointerdown/up 之间执行，销毁了指针下的端口元素，浏览器不派发 `click` | 新增 `patchNodeDom(id)` 原地更新单节点 DOM；`renderEdgesOnly()` 升级为完整连线渲染（含 marker 与条件标签）并由 `renderCanvas()` 调用；`nTitle/nCond/edgeCond/[data-map]/[data-var]/gMode/sfMode/tSel/vSel` 全部改局部更新 |

**新增能力（非缺陷修复）**：开始/结束节点**契约声明 UI**（`#cFields` / `[data-cf="name|type|required"]` / `#addCField`），使「契约映射」有真实来源——否则调用方永远看不到可映射字段。`buildDefinition()` 保存前剔除字段名为空的契约行（schema 要求 `name`+`type`）。

## 八、未接通与未测项（如实列出）

### 8.1 未接通

1. **调用子流程节点无执行支持**。本版**不扩建通用子流程引擎**，`subflow` 不在 `_EXECUTABLE_TYPES` 白名单内。含该类节点的流程：**设计保存允许**；**发布被明确阻断**；**试运行被明确阻断**（服务端 + 前端双拦），**绝不跳过节点报成功**。证据：B10/B11/B13、X06/X07。
2. **未接入调度**。影响摘要中外部计划显示「未接入调度：本模块读不到外部定时/事件计划，计划影响未读取（不填零）」，**不填零、不伪造**。在途实例仅按本模块运行记录统计。证据：Y06/Y07、G29。
3. **未做跨模块执行联调**。本批未与 UCC / 外部 Agent / 自动化上游做调用节点的跨模块执行联调；版本解析由**独立测试数据**验证（接口测试临时根 + 夹具库）。
4. **模型通道为规则演练（mock）**，非真实 AI 推理。界面已明确标注「模拟模型返回（规则驱动），非真实 AI 推理效果」。证据：F08。
5. **未新增模拟调度器**，未新增角色权限与编排待办，未新建第二套编辑器、调度器或能力目录。

### 8.2 未测 / 边界

1. **多层已发布关系、间接循环、缺失引用、旧版无布局快照、升级场景**——**仅由另库夹具（28903）验证浏览与锁版**，夹具版本文件由 `seed()` 直接写入、**未经发布接口**，**不计作真实嵌套执行或发布**。证据：夹具 NOTE `F23`、接口 NOTE `X12`。
2. **真实嵌套执行未测**（引擎不具备该能力，见 8.1-1）。真实产品路径已走完任务书要求的最小闭环：独立流程发布 → 父草稿选择并锁定已发布子流程 → 保存重开 → 反查草稿调用方 → 点击定位返回 → 子流程发新版后原草稿仍锁旧版。证据：B01–B18、C01–C07、E01–E04。
3. **「新建引用默认当前发布版」在产品实操中只做 UI 层验证**（E12：新建引用时锁定版本下拉默认选中 v3），**该会话未保存落盘**，最终产品库仍只有 2 个流程。该语义另由夹具 `flow.fx.main2`（v1 直接锁 leaf v2）与接口侧证支撑。
4. **`04_B首版复核与调整清单.md` 中的「去掉设计说明」「补流程管理/运行管理切换」「补节点配置」「增加承接方式」等项本批未执行**——因 `05` 明确「本批仅完成下述范围」，`03` 为总体设计依据、后续批次不提前实现。
5. **产品入口仅在回环地址验证**。跨机访问未做（本批未改绑定策略，沿用首版只绑 `127.0.0.1` 的既有行为）。
6. **既有 PoC 截图文件名写反**（`verify_poc.py` 在 runtime 视图截 `shot-author.png`、author 视图截 `shot-runtime.png`）——属另一目录既有问题，**未改动**以避免扩大范围。

## 九、约束遵守自查

| 约束 | 状态 |
| --- | --- |
| 不改 B-首版 | ✅ `MANIFEST.b1.sha256.json` 60 项哈希全部一致，0 不一致 / 0 缺失 |
| 不改在用服务 | ✅ `8766 / 8767 / 8128 / 18760 / 18793` 全程未触碰；28901 首版环境未停未改 |
| 不改其他模块、历史与汇报原型 | ✅ 变更清单 55 项未变、0 删除 |
| 不新建第二套编辑器 / 调度器 / 能力目录 | ✅ 复用既有 `web/app.html`、`web/app.js`、既有样式、`orchestration_engine.py`、现有服务路由与 verify 测试 |
| 不做角色权限和编排待办 | ✅ 未实现 |
| 保留原人工与共建、能力校验、试运行隔离、防重和回看 | ✅ 回归 150 项全绿 + F01–F12 |
| 空库保持空，不写死名称/候选/引用数量 | ✅ V01、A01；所有名称与候选均来自真实记录 |
| 测试夹具独立 | ✅ 28903 独立端口 + 独立数据根；接口测试用临时数据根 |
| 统一基线与字段契约，禁止旧副本整包覆盖 | ✅ 唯一集成，diff 逐文件可复核 |
| 无须提交 Git 或切换现有入口 | ✅ 未提交、未切换 |
| **停在隔离版等待总设计复核，不自行合版** | ✅ **已停在 `B-第二批/`，未合版** |

---

## 附：复核建议路径（5 分钟）

1. 打开 `http://127.0.0.1:28902/app` —— 目录应见 2 张卡：`库存只读汇总`（当前发布 v3，被 1 个主流程引用）、`订单核对`（修改草稿 v1，调用 1 个子流程）。
2. 单击 `库存只读汇总` 卡片 → 只读查看 v3；点「版本历史」→ 精确打开 v1（3 节点、v1 布局）。
3. 在 `库存只读汇总` 卡片展开「被 1 个主流程引用」→ 悬停名称看信息卡 → 点击 `订单核对` 草稿引用 → 定位到调用节点 n1。
4. 面包屑返回目录 → 筛选、展开态、滚动位置应原样恢复。
5. 打开 `http://127.0.0.1:28903/app` —— 夹具库可见多层关系、循环与缺失引用的明确提示（**仅供浏览验证，不计作真实执行**）。
