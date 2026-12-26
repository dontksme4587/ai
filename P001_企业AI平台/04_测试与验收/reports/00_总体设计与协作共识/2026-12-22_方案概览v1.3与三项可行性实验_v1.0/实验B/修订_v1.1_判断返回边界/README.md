# 实验B 修订 v1.1：判断只返回边界（父用途 + 已声明子调用）

> 修订路径：`Z:\企业AI大脑-项目纪实\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\实验B\修订_v1.1_判断返回边界`
> 原 `实验B\` 的 31 项批次、`results.md`/`cases.json`/`evidence\`/`SHA256SUMS.txt`、`engine_ref\` 均保持原样未覆盖；未改共享原型、源引擎、其他实验目录或任何真实服务。本修订只在 `实验B\修订_v1.1_判断返回边界\` 内临时开发、复测。

## 1. 修订目标与对应改动

针对独立复核 B 节指出的缺口（原 `/dispatch/check` 只防祖先同名重入：`S1→F1→D1` 后 `S1` 被 409 `reentry_detected`，但另启 `S2`/`F2` 得到 200 admitted），本次在隔离副本的临时外层治理服务 `src\governance_service.py` 实现：

1. **持久调用记录带父用途与已声明允许子调用**：`/roots` 和被准入的每次调用记录都写入 `purpose`、`allowed_children`、`declared_from`。后续子调用只按持久父记录的 `purpose + allowed_children` 判定，不看同名祖先，也不看请求自报的 `purpose`/`role`/`allowed_children`/`meta`（自报字段只作为 `claimed_purpose_ignored` 写进拒绝响应与审计）。
2. **父用途边界（`policy_for` 目录）**：纯判断（`judge` 和同用途异步 `judge_async`）的 `purpose=judgment_return_only`，`allowed_children` 只有已登记只读工具 `tool:read_evidence`（`read_tool`，兼容旧 `tool` kind 别名）；不含任何 `strategy_start`、`flow_run`、`strategy` 等派生动作。父用途或任一祖先用途为纯判断时，任何越界请求统一返回 `409 judge_return_only_violation`；其他父用途越界返回 `409 disallowed_child_by_parent_purpose`。
3. **工具回调不可改名换号绕过**：`/callbacks` 的 `dispatch_request` 同样走 `admission`，以真实 `parent_call_id` 的持久记录为父；即使父是已放行的 `read_tool`（其祖先为纯判断），或换新 `proposed_call_id`，启动 `S2`/`F2`/`flow_run` 均被 `judge_return_only_violation` 拒绝；非判断的 `agent→tool:T1` 回调不同目标也按父用途拒绝。
4. **已登记只读工具可调用并返回证据**：`state.tool_registry` 登记 `tool:read_evidence`（`read_only=true`, `allowed_caller_purposes=["judgment_return_only"]`）。运行时真实入口 `POST /tools/read` 先走同一 `admission`（kind=`read_tool`），通过则只读执行、返回 `evidence_digest`/`writes=0`/`receipt_id=null` 的证据（调用记录 `purpose=readonly_tool`, `allowed_children=[]`, 状态 `completed`），未登记写工具（如 `tool:write_order`）经同一入口被拒。
5. **合法返回与后续分支**：原流程通过既有引擎/判断网关（`/judge/tasks`）接收判断；判断返回 `followup` 后由原流程自身进入 `waiting_gate`，确认后原流程继续 `reverify→submit→done`。判断不代启策略/流程。真实引擎复测见 `B6-legit-judgment-return`。
6. **合法组合策略仍有明确出口**：新增 `root_kind="strategy_compose"`（`purpose=composite_strategy_entry`），其只声明允许子调用 `compose_node → node:compose_1`；明确调用节点 `compose_node`（`purpose=explicit_compose_call_node`）声明允许 `strategy_start → strategy:s1`、`strategy_start → strategy:s2`、`flow_run → flow:f2`。组合根直接启动策略或节点启动未声明 `strategy:s3` 仍被拒。见 `B6-legit-composite-strategy`。
7. **拒绝无副作用 + 审计与技术/业务计数分离**：
   - 拒绝发生在任何额度扣减之前：不登记 `state.calls`、不增加 `calls_used`/`reviews_used`/`max_depth_reached`、不写 `strategy_instances`、不调用收件箱（`/submit/tasks`/`/inbox` 未触达），不增加 `strategy_starts_admitted`。
   - 业务启动额度：`root.strategy_starts_admitted`（仅允许的 `strategy_start` 加 1）+ `state.strategy_instances`（仅允许启动创建，独立 `SINST-*` 实例号）。
   - 技术防滥用计数：`state.abuse_guard`（全局 `denied_total/denied_by_reason/denied_by_parent_purpose`）与 `root.abuse_guard.denied_attempts/denied_by_reason/denied_by_parent_purpose`，与业务额度字段完全分开；`quota()` 同时输出 `strategy_starts_admitted` 与 `technical_abuse_denied_attempts` 两个独立字段。
   - 审计：每次拒绝写入 `state.audit_denied[]`（原因、父调用/父 kind/父 target/父 purpose、请求声称的用途、父 `allowed_children` 快照、调用链候选、发生的入口、judge_boundary/judge_ancestor_call_id）并写 `events_governance.jsonl`。
8. **持久化后仍生效**：`B6-judge-boundary-direct` 在真实重启治理进程（新 PID）后仍按持久父记录拒绝 `S2`/`F2`。

### 父用途目录（`governance_service.policy_for`，持久记录快照）

| 父调用 kind / 目标 | purpose | 已声明允许子调用 `allowed_children`（节选） |
|---|---|---|
| `flow_run`（如 `flow:flow.b.followup@v1` 或 `flow:f1`） | `flow_execution` | `judge→decision:d1`、`judge_async→decision:d1`、`submit→inbox:SIM-INBOX`、`review→review:factcheck`、`branch→branch:*`、`call→svc:*`、`tool→tool:T9`（兼容原 31 项合成回归） |
| `strategy`（`strategy:s1`） | `strategy_entry` | 仅 `flow_run→flow:f1` |
| `strategy_compose`（`strategy:compose_root`） | `composite_strategy_entry` | 仅 `compose_node→node:compose_1` |
| `compose_node`（`node:compose_1`） | `explicit_compose_call_node` | `strategy_start→strategy:s1`、`strategy_start→strategy:s2`、`flow_run→flow:f2` |
| `judge` / `judge_async`（`decision:d1`） | `judgment_return_only` | 仅已登记只读工具 `tool:read_evidence`（`read_tool`；兼容 `tool` kind 别名） |
| `read_tool`（`tool:read_evidence`） | `readonly_tool` | `[]`（无任何派生子调用） |
| `agent`（`agent:A1`） | `agent_entry` | 仅 `tool→tool:T1` |
| `branch` | `generic_branch` | `tool→tool:T9`、`call→svc:*`、`review→review:factcheck` |
| `call` | `generic_call` | `call→svc:*`（原深度边界合成回归） |
| `tool` / `review` / `submit` / `strategy_start` | 各自用途 | `[]` |

> 说明：不是按目标名称写死黑名单。判定函数为 `any(pair.kind==requested_kind and target_matches(pair.target, requested_target) for pair in parent.allowed_children)`；任何未在持久父记录 `allowed_children` 的目标（如 `strategy:s3`、`svc:1`、`decision:d2`、`flow:f2`、`tool:write_order`）一律拒绝。`strategy:s1/s2`、`flow:f2` 是 `compose_node` 的**已声明合法出口**，在纯判断/只读工具父下仍然全部拒绝。

## 2. 运行命令（仅修订子目录）

```powershell
python -B "Z:\企业AI大脑-项目纪实\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\实验B\修订_v1.1_判断返回边界\run_all.py"
```

- 入口先复跑原 31 项（`cases_b1.py`…`cases_b5.py` 原样复制，未改断言），再跑新增 `cases_b6.py`（4 项）；每个 case 新 `run_id`，证据落 `evidence\<run_id>\`。
- 顶层生成：`cases.json`、`events.jsonl`、`结果.md`、`run_manifest.json`（含 `original_31_cases/pass` 与 `new_b6_cases/pass`）、`inbox_summary.json`、`models\`、`SHA256SUMS.txt`。
- 可单独复跑新增：`python -B "...\run_all.py" b6`（仅汇总 B6，正式复核请用无参完整命令）。
- 复核探针（独立于 case 证据的原始请求/响应对）：`python -B "...\复核探针_extra_b重放.py"`，输出 `复核探针_请求响应.json`。
- 环境：Windows / CPython 3.13.16 / 仅标准库；`engine_ref\orchestration_engine.py` 为原引擎 v0.6.1 隔离副本（SHA256 与源一致，未改）；所有服务只绑 `127.0.0.1` 动态端口；清理只 kill 本次 Stack 启动的自身 PID（各 case `cleanup.json`）。

## 3. 新增 B6 用例（运行时真实入口）

| case_id | 覆盖点 | 关键运行时入口与断言 | 原始证据（`evidence\<run_id>\raw\`） |
|---|---|---|---|
| `B6-judge-boundary-direct` | `S1→F1→D1` 后启动 `S1`、`S2`、`F2`；重启后仍拒；只读工具返回证据 | `/roots`→`/dispatch/check`×5；`/admin/state` 重启 `/restart`；`/tools/read` 允许 `tool:read_evidence`、拒 `tool:write_order`；检查父记录 `purpose/allowed_children`、`judge_return_only_violation`/`reentry_detected`、调用链、`calls_used`、`strategy_starts_admitted=0`、`strategy_instances=[]`、`abuse_guard=6`、`audit_denied`、收件箱 0 | `chain_direct.json`、`direct_attacks_before_restart.json`、`direct_attacks_after_restart.json`、`readonly_tool_allowed.json`、`readonly_tool_denied_unregistered.json` |
| `B6-judge-boundary-masquerade` | 伪装普通调用（`kind=call→svc:1`）、`kind=tool→strategy:s2`、`kind=judge→decision:d2`；伪造 `purpose/role/allowed_children`；经已放行只读工具 `/callbacks dispatch_request` 换新调用号启 `S2`/`F2`；非判断 Agent→工具不同目标回调 | 拒绝响应含 `claimed_purpose_ignored` 与真实 `parent_record`；回调返回 `409 outcome=rejected, reason=judge_return_only_violation`，`policy.parent_kind=read_tool`、`judge_ancestor_call_id=D1`；`S1→F1→D1→tool:read_evidence→strategy:s2` 链；新调用号未登记；`strategy_starts_admitted=0`、`strategy_instances=0`、`abuse=5`、收件箱 0；`agent→tool:T1→flow:f2` 得 `disallowed_child_by_parent_purpose` | `chain_masq.json`、`masquerade_attempts.json`、`tool_indirect_callbacks.json`、`agent_tool_indirect_nonjudge.json` |
| `B6-legit-judgment-return` | 合法判断返回；原流程接收判断后推进；真实运行 judge 调用不能启 `S2/F2` | 真实引擎 worker `/start`→`/run`（`waiting_gate`, `n_judge.verdict=followup`, `n_confirm` gate）；治理中真实 `judge` 调用 `purpose=judgment_return_only`；以该 judge 调用为父 `/dispatch/check` 启 `S2/F2` 均 409 `judge_return_only_violation`；`/confirm` 原流程自行 `reverify→submit→done`，收件箱独立账本恰 1 条；`strategy_starts_admitted=0`、`strategy_instances=[]`、`calls` 仅 `flow_run/judge/submit` | `start_res.json`、`run_waiting_gate.json`、`real_judge_attack.json`、`confirm_res.json`、`run_done.json` |
| `B6-legit-composite-strategy` | 合法组合策略经明确调用节点启动 `S1/S2/F2`；根直接启动/未声明 `s3` 仍拒 | `strategy_compose` 根→`compose_node node:compose_1`→`/dispatch/check`：`strategy_start s1` 200 建 `SINST-*`、`strategy_start s2` 200 建 `SINST-*`、`flow_run f2` 200 `purpose=flow_execution`；根直接启 `s2` 409 `disallowed_child_by_parent_purpose`；节点启 `s3` 同拒；最终 `calls_used=5`、`strategy_starts_admitted=2`、`strategy_instances=2`、`abuse_guard=2`、收件箱 0 | `compose_legit_starts.json`、`compose_undeclared_s3.json` |

## 4. 修订路由/字段速查（供独立复核探针）

- `GET /policy`：返回 `tool_registry` 与策略来源说明（`policy_for` + 持久 `calls[].purpose/allowed_children`）。
- `GET /audit`：返回 `abuse_guard`、`audit_denied`、`strategy_instances`；`GET /strategy/instances` 单独返回策略实例。
- `GET /admin/state`：`roots[root]` 含 `strategy_starts_admitted`、`abuse_guard`；`calls[call_id]` 含 `purpose`、`allowed_children`、`declared_from`；另含全局 `abuse_guard/audit_denied/strategy_instances`。
- `POST /dispatch/check` 请求体：`root_run_id, call_id, parent_call_id, kind, target`（可带但不采信的 `purpose/role/allowed_children/meta`）；拒绝时 HTTP 409，响应含 `allowed:false, reason, detail, policy, parent_record, claimed_purpose_ignored, call_chain, used, abuse_guard, business_quota`。
- `POST /callbacks`（`type=dispatch_request`）：同上策略，拒绝 HTTP 409，响应 `outcome:"rejected"`，含 `policy.judge_ancestor_call_id` 等；拒绝不登记调用、不建实例。
- `POST /tools/read`：`root_run_id, call_id, parent_call_id, tool_target`；允许返回 `evidence`（`read_only:true, writes:0, receipt_id:null, evidence_digest`）与 `call_chain`，拒绝 409 并写审计。
- 直接复现原复核反例（根 `strategy:s1` → `flow_run flow:f1` → `judge decision:d1` → 尝试 `strategy_start strategy:s1/s2`、`flow_run flow:f2`）：见 `B6-judge-boundary-direct` raw 文件；原始响应可直接对照原 `ABC独立复核_v1.0\B_new.json`。

## 5. 原 31 项与未验证项

- 原 31 项（`B1-main`…`B5-engine-timeout-hang`）的源码和断言未改；修订治理服务保留原重入、额度、深度、复查、熔断、停止、迟到/旧轮/重复回调、版本目录/冻结复验、模拟收件箱等逻辑；新增边界在重入检查之后、额度扣减之前执行，不影响原有路径（`flow_run` 允许 `judge/judge_async/submit/review/branch/call/tool:T9`，`strategy` 允许 `flow_run flow:f1`，`agent` 允许 `tool:T1`，`call/branch` 保留合成回归范围）。
- 边界与未验证项沿用原实验：判断服务仍是规则程序不是 LLM；收件箱/Agent/工具/异步队列是模拟替身；Activiti/Camunda 未安装未测；既有引擎无原生子流程/标签/调用链/预算/熔断/声明式超时边，这些由临时外层程序承担；未验证真实 ERP/生产可靠性/多机网络；本修订不改变原批次任何文件。
- 复核结论以最终完整运行的 `cases.json` / `结果.md` / `run_manifest.json` 为准；`events.jsonl` 本修订运行事件独立合并，保留 `global_seq`、`run_id`、`pid`、`component`、`step`、`status`、`reason` 及业务关联字段。