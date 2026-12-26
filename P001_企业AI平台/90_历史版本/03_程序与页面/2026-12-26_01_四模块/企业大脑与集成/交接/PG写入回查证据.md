# PG 写入与回查证据（v4：策略真实写入独立演示库 PG）

> **结论**：策略共建原页「发布并启用」按钮已通过桥接脚本 **真实写入 PostgreSQL**（不是写内存或 JSON 冒充）。独立库 `127.0.0.1:55434 / enterprise_brain_supply_demo_v1`，表 `public.strategy_entries_ztt`。每次发布均为 **INSERT 新修订行 + 同事务将同 `strategy_id` 旧启用行置 `active=0`、新行置 `active=1`**，历史修订全部保留。两轮页面发布、重置不清 PG、重启后 PG 持久保留、以及独立只读客户端四组查询均有实测 JSON 与只读事务证据。全程口令仅从本机私有文件读入内存，**未在任何文档、日志或回显中出现**。

## 1. 连接与只读保护

- 地址/库：`127.0.0.1:55434` / `enterprise_brain_supply_demo_v1`（集群 `pg27-dev-20261215`，`55434` 监听进程 PID **20712**，全程未动）。
- 账号：`eb_app`（受限角色、非超级用户）；密码文件 `C:\sjw-agent-studio\企业AI大脑-本机运行\pg27\secret\app_role_pw.txt`（不回显）。
- 独立核对脚本（直连 psycopg，不走演示服务缓存）：
  - `工具脚本/pg_independent_readonly.py`：连接参数带 `options="-c default_transaction_read_only=on"`，并执行 `SHOW transaction_read_only` 核验返回 `on`。
  - `工具脚本/agent_readonly_query.py`：模拟“其他 Agent”只读查询，同样强制 `default_transaction_read_only=on`，实测 `transaction_read_only = "on"`。
- 表结构要点（完整 DDL 见 `交接/DDL.sql`，共 26 列）：
  - 唯一约束 `uq_strategy_entries_strategy_rev (strategy_id, revision_no)`；
  - `active`（0/1）、`is_deleted`（默认 0）、`status`（`published`/`disabled`）、`scene`（`promo_rolling` / `trial_rolling`）、`role`（`planning` / `sales`）、`subject_code`（物料编码）、`plant`（工厂）、`strategy`（正文全文，`text`）、`source`、`payload_json`（JSON 文本，含 `publish_channel`、`trace_id`、`example_result` 等）。

## 2. 页面发布前后 PG 实测对照（时间线全部来自独立只读快照）

| 时点 / 事件 | `total_rows` | `DEMO-1111-P` (planning) active | `DEMO-TRIAL-P` (planning) active | `DEMO-1111-S` (sales) active | `DEMO-TRIAL-S` (sales) active | 证据文件（`验收证据/v4/e3/` 或注明） |
|---|---|---|---|---|---|---|
| 第一幕发布前 | **85** | rev **22**（`demo_co_create_v4` / `v4_original_cobuild`） | rev 7（`demo_seed_playback`） | rev 7 | rev 7 | `pg_before_e3_actA.json` |
| 第一幕 promo 页面点一次「发布并启用」后 | **86**（+1 行） | rev **23**（`demo_co_create_v4` / `v4_original_cobuild`） | rev 7（不变） | rev 7（不变） | rev 7（不变） | `pg_after_promo_e3.json`、`e3_actA_result.json`（步骤 `10_publish_promo_pg`）、`pg_lookup_after_promo.json` |
| 第二幕切 trial 发布前 | 86 | rev 23 | rev 7 | rev 7 | rev 7 | `e3_actB_result.json`（`beforeActive`） |
| 第二幕 trial 编辑正文后页面发布 | **87**（+1 行） | rev **23**（**保持不变，未被覆盖**） | rev **22**（rev 7→22，新插入并置 active） | rev 7（不变） | rev 7（不变） | `pg_after_trial_publish.json`、`e3_actB_result.json`（`05_trial_publish_pg_not_overwrite_promo`）、`pg_lookup_trial.json` |
| 控制台点「重置演示」前后 | **87 → 87**（不变） | rev 23（不变） | rev 22（不变） | rev 7（不变） | rev 7（不变） | `pg_before_reset.json`、`pg_after_reset.json`、`e3_actB_result.json`（`pgActiveSame=true`） |
| E4 五步启停测试（停→启→再启→停→重启）后 | **87** | rev 23 | rev 22 | rev 7 | rev 7 | `验收证据/v4/pg_after_e4_restart.json` |

> 关于修订号跳号：发布函数使用全局/序列递增生成的修订号（不是每策略各自 +1），因此试产策略下一次 active 修订从 7 变为 22 属正常序列递增；每策略内部仍严格满足唯一 `(strategy_id, revision_no)`。早期历史测试中 promo 已发布过若干版，故本轮第一幕起点是 rev 22 而非文档早期假设的 rev 7，本报告全部以实测快照数字为准。

## 3. 服务内回查接口与返回结构

- 页面「PG 查询 / 当前有效策略回查」与脚本回查调用：`GET /demo/v1/strategy/pg-lookup`。
- 返回 JSON 顶层结构为 `{"ok": true, "rows": [...]}`（注意是 `rows` 数组，不是顶层单个 `strategy` 字段）。数组内每条 active 策略包含 `strategy_id`、`revision_no`、`scene`、`role`、`subject_code`、`plant`、`updated_at`、`strategy`（正文全文）、`payload_json`（JSON 字符串）。
- 第一幕发布后 `DEMO-1111-P` rev 23 `strategy` 正文结构：
  - 前半部分为页面初稿五段全文（`一、缘起与问题` ZERO 18 双十一备料 200 台峰前缺口 … `五、观察与停止`）；
  - 接 `

【测算口径正文】
` + 测算口径段（`峰值周仅保留常规供给，峰前备齐 200 台。建议启动周 2026-W40..W43 分批启动，每周多做 50 台（共 4 周），提前期 2 周，对应入库周 2026-W42..W45；W45 末 200、W46 末 100、W47 末 0 台。 首批不晚于 2026-W40。`）；
  - 末尾 `【口径确认】双十一备料 A 链路：W40–W43 启动、W42–W45 入库、W45 末备齐 200 台（每周增量启动 50 台，周产能额外上限 50 台/周）。`（全文 728 字符）。
- `payload_json` 解析后关键字段：`publish_channel = "v4_original_cobuild"`、`trace_id = "tr-ztt-promo-r2"`、`schema_version = 2`，`example_result` 含 `planned_start_weeks: [W40..W43]`、`planned_arrival_weeks: [W42..W45]`、`ending_w45_w46_w47: [200,100,0]`、`feasible: true`。
- 第二幕试产 `DEMO-TRIAL-P` rev 22（`scene=trial_rolling`、`role=planning`、`subject_code=10000005`、`plant=1100`）：`strategy` 全文 270 字符，内容为页面编辑后的试产三段正文（试产对象 `ZERO Air 15（物料 10000005，工厂 1100）`、严格按试产确认订单数量排产不命中 W46 促销增量）+ `【测算口径正文】`（启动周 W42/W46、建议期末 0 台）+ `【口径确认】新品试产 B 链路：按试产确认订单排产，无 W46 促销增量命中，与双十一备料场景隔离不串用。`。原始文件：`pg_lookup_after_promo.json`、`pg_lookup_trial.json`。

## 4. 独立只读“其他 Agent”四组请求样例

来源：`验收证据/v4/pg_agent_read_samples.json`（由 `工具脚本/agent_readonly_query.py` 生成，`client_mode="independent_readonly_psycopg"`，`transaction_read_only="on"`）。

统一 SQL（参数化查询，`scene` 与 `role` 作为参数传入）：
```sql
SELECT strategy_id, revision_no, scene, role, subject_code, plant, active, status, source, updated_at, strategy, payload_json FROM public.strategy_entries_ztt WHERE active=1 AND is_deleted=0 AND scene=%s AND role=%s ORDER BY strategy_id
```

四组请求与实测返回摘要（每组恰好返回 **1 条**当前有效策略，含完整 `strategy` 全文与 `payload_meta`，证明下游排产/销售 Agent 按「场景 + 用途」能读到刚发布的策略且不会串场景）：

| 模拟读取方 | 参数（params） | 返回行数 | 命中 `strategy_id` / `revision_no` / `source` |
|---|---|---|---|
| 双十一场景 · 计划用途（排产/备料 Agent） | `scene="promo_rolling", role="planning"` | 1 | `DEMO-1111-P` / **rev 23** / `demo_co_create_v4`（本轮页面发布稿） |
| 双十一场景 · 销售用途（销售/营销 Agent） | `scene="promo_rolling", role="sales"` | 1 | `DEMO-1111-S` / rev 7 / `demo_seed_playback`（销售种子稿，未被计划稿误覆盖） |
| 试产场景 · 计划用途（试产计划 Agent） | `scene="trial_rolling", role="planning"` | 1 | `DEMO-TRIAL-P` / **rev 22** / `demo_co_create_v4`（本轮试产页面发布稿） |
| 试产场景 · 销售用途（试产销售 Agent） | `scene="trial_rolling", role="sales"` | 1 | `DEMO-TRIAL-S` / rev 7 / `demo_seed_playback`（试产销售种子稿） |

### 样例 1 完整返回字段节选（`promo_rolling / planning`，摘自 JSON 原样）
```json
{
  "strategy_id": "DEMO-1111-P",
  "revision_no": 23,
  "scene": "promo_rolling",
  "role": "planning",
  "subject_code": "10000003",
  "plant": "1200",
  "active": 1,
  "status": "published",
  "source": "demo_co_create_v4",
  "strategy_chars": 728,
  "payload_meta": {
    "publish_channel": "v4_original_cobuild",
    "trace_id": "tr-ztt-promo-r2",
    "schema_version": 2
  }
}
```
> 完整 `strategy` 正文全文（不截断）与另外三组完整返回见 `验收证据/v4/pg_agent_read_samples.json`。四组查询均以只读事务执行，不写会话状态、不写 PG、不携带或回显数据库口令。
