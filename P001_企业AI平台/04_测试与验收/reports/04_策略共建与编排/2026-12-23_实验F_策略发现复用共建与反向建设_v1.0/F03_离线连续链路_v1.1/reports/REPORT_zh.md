# 实验 F03 v1.1 选择联动修正 — 离线执行报告

- **唯一运行号**：`RUNF11-20261223-090332-69D817`
- **唯一实际试运行运行号（E 提供方 `/v1/trials` 成功记录）**：`RUN-20261223090340-DCB28FE5`
- **批次目录**：`\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-23_实验F_策略发现复用共建与反向建设_v1.0\F03_离线连续链路_v1.1`
- **运行目录**：`\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-23_实验F_策略发现复用共建与反向建设_v1.0\F03_离线连续链路_v1.1\evidence\runs\RUNF11-20261223-090332-69D817`
- **完成时间**：2026-12-23T09:03:59+08:00（固定参考时刻 `2026-12-23T09:00:00+08:00`）
- **统一隔离快照**：`ISO-SNAP-F03V11-001` v`1.0.0`，SHA256 `f002ed241e4e95c12347b49bd817e379633d6d456b5bd0ec9b3febdae2561627`
- **独立评分**：39/39 通过（reports/f03_v11_checks.json）
- **提供方实际成功运行记录总数**：1（按各提供方原始 `provider_http.jsonl` 中 `/v1/trials` HTTP 200 且 `response_body.ok=true` 计数）
- **范围声明**：全程离线、合成输入、合成目录、不调外部模型、不使用剩余 5 次额度、不改正式产品 / P02 / 实验 D / 实验 E / F03 v1.0。本报告是隔离验证结果，不代表真实模型表现或正式产品验收。

## 一、复核问题的逐项修正

### 1. 用户选择真正向后传递，不再固定 HM-01

- 场景通过独立输入目录 `inputs/cases/c01..c10 + suite.json` 注入问题、确认口径与目标、工厂、选择、措施、目录变体与平台约束；`src/run_f03.py` 中不包含固定措施 ID、原问题整句或固定策略版本硬编码（评分 S34 已检）。
- 入口 `resolve_entry()` 由确认目标与口径经 `snapshot.mapping` 精确映射生成图查询条件；图遍历为 Node 包装七菜单 `assets/kg.js explore()` 的真实遍历。查询条件同时进入目标路径与指标路径，取交集唯一且已发布、对象类型一致才选为候选；文本检索只作补充或解释，不单独授权。
- 选择校验读取选择记录与独立措施输入，检查撤销优先、存在、重复、禁用、范围、互斥、选中/排除冲突；有效选择才派生草稿。草稿依赖由 `recompute_deps(selected_measures)` 重算，不读取预期答案或题号。
- 草稿谱系保留 v0.1 初始等待选择 → v0.2 原选择 → v0.3 仅每周汇总 → v0.4 双选 → v0.5 改 ID 重排（ACT-B）。取消全部（c04）与禁止外发（c05）不派生新草稿、保留历史、不输出旧措施缺口。

### 2. 图路径与候选随确认目标/口径变化

- 原确认（改善 + 到期行累计收齐）在共享指标 `MET-OTIF@m1` 的 2 个已发布定义中做交集，唯一选中 `STRAT-SUP-IMPROVE@2.1.0`；共享指标路径本身标记 `needs_disambiguation`，并说明“不取第一条”。
- 年度评价（c07）切换到 `supplier_annual_evaluation` 目标路径，唯一选中 `STRAT-SUP-ANNUAL@1.2.0`。
- 首批到达口径（c08）在 E 投影缺指标映射，入口状态 `needs_confirmation_unmapped_caliber`，说明缺项并禁止回退到到期行累计收齐口径，零检索零运行。
- 缺确认（c09）与确认撤销（c10）在入口停止受影响步骤；不检索、不派生。
- 图变体（c01）：断边后结构候选为空但另一分支仍可查，判为索引不完整而非无策略；逆序与展示改名稳定结果一致；发布版本替换只选新版本 2.2.0 并淘汰退休版本、保留旧定义案例路径；10 层链 `partial` 判搜索不完整；完整隔离无策略目录才判 `complete_catalog_no_applicable_strategy`；节电目标无关候选为空。

### 3. 草稿与 D 提案由选择记录和实际草稿内容生成

- 草稿记录目标、范围、依据、选中/排除措施、工具/模型/绑定/对象依赖、平台约束、评价窗口、待补项、字段来源、历史版本与依赖前后差异；全部停在草案，不自动建画像/绑定/发布/执行，不填业务数值。
- D 提案只读草稿字段生成：请求文本由草稿目标/措施/评价窗口/平台约束拼出；`proposal.meta` 记录来源草稿 ID、版本、SHA256、逐字段 `draft_path` 与版本依据；不使用 D13 或其它历史提案。
- 提案节点按草稿措施生成：`n1` 策略草案（全局策略资产与全局约束）、每个选中措施步骤 `n_m{i}_s{j}`（对应工具与当前事实）、`n_eval` 后续评价节点（指标、后续事实与可选建议）；平台约束单列为 `c_pc_*`，措施要求为 `c_measure_*`。
- 选择矩阵差异：c01 工具为交期比较/查询订单及备注/生成内部报告，c02 为查询供应商履约/生成内部报告且不含交期比较；c03 两步骤合并且工具合并；c06 改 ID 为 ACT-B 后结果与 c02 等价且提案中不出现旧 ID；各提案 `source_draft_sha256` 绑定各自草稿文件。

### 4. D 反查与 E 搜索引用同一隔离快照，并区分缺口角色

- 统一快照 `inputs/snapshot/catalog_snapshot.json`（SHA256 `f002ed241e4e95c12347b49bd817e379633d6d456b5bd0ec9b3febdae2561627`）同时提供 E 投影与 D 投影；适配器记录 `02_snapshot_adapter.json`：E 侧定义/实例/案例/指标计数、D 侧对象/模型/指标/工具/关系计数、ID/版本映射、双方遗漏字段与已知首次按时指标缺口。
- E 提供方三个场景（主场景、e07 双启用、无策略完整目录）与 D 反查的 `Catalog(base_doc=snapshot.d_projection, variant_cfg=独立输入变体)` 使用同一快照哈希；每个 D 变体结果记录适配器投影字段与快照哈希。
- 绑定变体交换由独立输入 `inputs/catalog_variants.json` 的 `remove_bindings` 驱动（`base` / `promise_absent` / `receipt_absent` / `base_restored`），不是由静态答案生成。
- 缺口角色分类：当前措施 `current_measure`、后续评价 `later_evaluation`、全局策略资产 `global_strategy_asset`、可选建议 `optional_suggestion`；平台全局约束在提案中单列，不混入数据缺口。

**选择矩阵与缺口概览**

| 案例 | 选择校验 | 草稿版本 | 依赖工具 | 依赖模型/绑定 | 提案节点 | 基准缺口 |
|---|---|---|---|---|---|---|
| `c01_original_selection` | 接受 ['HM-01'] | v0.2-draft | 交期比较, 查询订单及备注, 生成内部报告 | BM-PROMISE / BIND-BM-PROMISE-PROMISED | n1, n_m1_s1, n_eval | GAP-SRC-EFFECT-EVIDENCE；GAP-STRATEGY-DEFINITION；SUGGESTION-FACT-d6b20d00 |
| `c02_weekly_only` | 接受 ['HM-02'] | v0.3-draft | 查询供应商履约, 生成内部报告 | BM-FULFILL / BIND-BM-FULFILL-POLINE, BIND-BM-FULFILL-RECEIPT | n1, n_m1_s1, n_eval | GAP-SRC-EFFECT-EVIDENCE；GAP-STRATEGY-DEFINITION |
| `c03_both_measures` | 接受 ['HM-01', 'HM-02'] | v0.4-draft | 交期比较, 查询供应商履约, 查询订单及备注, 生成内部报告 | BM-FULFILL, BM-PROMISE / BIND-BM-FULFILL-POLINE, BIND-BM-FULFILL-RECEIPT, BIND-BM-PROMISE-PROMISED | n1, n_m1_s1, n_m2_s1, n_eval | GAP-SRC-EFFECT-EVIDENCE；GAP-STRATEGY-DEFINITION；SUGGESTION-FACT-d6b20d00 |
| `c04_cancel_all` | 停止：selection_revoked | 未派生 | — | — / — | — | 无 |
| `c05_blocked_external` | 停止：blocked_measure_selected | 未派生 | — | — / — | — | 无 |
| `c06_renamed_reordered` | 接受 ['ACT-B'] | v0.5-draft | 查询供应商履约, 生成内部报告 | BM-FULFILL / BIND-BM-FULFILL-POLINE, BIND-BM-FULFILL-RECEIPT | n1, n_m1_s1, n_eval | GAP-SRC-EFFECT-EVIDENCE；GAP-STRATEGY-DEFINITION |

**绑定交换测试（相对基准的新增/移除缺口与恢复）**

| 案例 | 变体 | 相对基准新增缺口 | 移除缺口 | 受影响角色 | 恢复相等 |
|---|---|---|---|---|---|
| `c01_original_selection` | promise_absent | GAP-BIND-BM-PROMISE-PROMISED（current_measure；current_measure） | 无 | 见左列 | — |
| `c01_original_selection` | receipt_absent | GAP-BIND-BM-FULFILL-RECEIPT（later_evaluation；later_evaluation） | 无 | 见左列 | — |
| `c01_original_selection` | base_restored | 无 | 无 | 见左列 | True |
| `c02_weekly_only` | promise_absent | 无 | 无 | 见左列 | — |
| `c02_weekly_only` | receipt_absent | GAP-BIND-BM-FULFILL-RECEIPT（current_measure；current_measure+later_evaluation） | 无 | 见左列 | — |
| `c02_weekly_only` | base_restored | 无 | 无 | 见左列 | True |
| `c03_both_measures` | promise_absent | GAP-BIND-BM-PROMISE-PROMISED（current_measure；current_measure） | 无 | 见左列 | — |
| `c03_both_measures` | receipt_absent | GAP-BIND-BM-FULFILL-RECEIPT（current_measure；current_measure+later_evaluation） | 无 | 见左列 | — |
| `c03_both_measures` | base_restored | 无 | 无 | 见左列 | True |
| `c06_renamed_reordered` | promise_absent | 无 | 无 | 见左列 | — |
| `c06_renamed_reordered` | receipt_absent | GAP-BIND-BM-FULFILL-RECEIPT（current_measure；current_measure+later_evaluation） | 无 | 见左列 | — |
| `c06_renamed_reordered` | base_restored | 无 | 无 | 见左列 | True |

关键验证结果：

- c01 原选择 HM-01：`promise_absent` 仅新增 `GAP-BIND-BM-PROMISE-PROMISED`，角色 `current_measure`；`receipt_absent` 仅新增 `GAP-BIND-BM-FULFILL-RECEIPT`，角色 `later_evaluation`（评价节点）；`base_restored` 与基准逐项相等。
- c02 仅选 HM-02：`promise_absent` 无关项不变（无新增/移除）；`receipt_absent` 新增收货绑定缺口，影响当前周汇总与后续评价；恢复与基准相等。
- c03 双选：两种绑定缺失均出现；c06 改 ID 重排 ACT-B 与 c02 基准缺口一致，恢复相等。
- c04 取消全部与 c05 禁止外发：不派生草稿/提案，不输出旧措施缺口，历史版本仍保留至 v0.4。

### 5. E 提供方与复用回归（按实际日志计数）

- 复用与负例探针全部在 c01 运行并逐项记录 HTTP 状态、候选、运行前后计数：历史参考 0 运行；跨厂调整复用 0；主问题只要求思路 0；跨厂现行实例 0 个候选且 0 运行；停用旧版 0 运行；D probe03 撤销 409 且 0 运行；D probe14 待签字 409 且 0 运行；e07 双启用出现 2 个同等候选，试运行被 409 拒绝且 0 运行。
- 唯一允许的当前立即只读实例探针（D probe07）：检索返回 1 个实例候选，试运行 HTTP 200 成功，产生运行号 `RUN-20261223090340-DCB28FE5`。
- 无策略完整隔离目录：c01–c06 的 E 语义/union 检索均 HTTP 200、0 候选、不试运行。
- 提供方总计数：主场景 1 次成功试运行（另有 0 次拒绝）；e07 双启用 0 次成功（1 次 409 拒绝）；无策略 0 次；合计成功运行记录 1 条。

### 6. 运行计数、来源与原版本回归

- 主场景原始日志：`True`；HTTP 请求 18 条，其中成功试运行 1 条，运行号 `RUN-20261223090340-DCB28FE5`。
- 双启用场景：HTTP 3 条，成功试运行 0 条，拒绝 1 次。
- 无策略场景：HTTP 13 条，成功试运行 0 条。
- 原 F03 v1.0 未改：SHA256SUMS 45 条复算一致，原 `f03_checks.json` 仍 41/41；原报告 SHA256 `7ad544f0dd634ccf86bd300c358c2905553b2bccc3f3b68f01efb64b7e5a252c`。
- E 预算账本未触碰：SHA256 `4af7b64c4e9bb7f5a32c5426143cbed5130c73dd77bf579cd50f1d0c9be39318`，total_limit=20，consumed=15，remaining=5；本批外部模型请求 0。
- 来源哈希（节选，完整见 `00_manifest.json`）：

| 来源 | SHA256 |
|---|---|
| `snapshot` | `f002ed241e4e95c12347b49bd817e379633d6d456b5bd0ec9b3febdae2561627` |
| `E/provider_server.py` | `6611693c763f4cc444efad2de0f0c8f03efeb85c0f2dc29abfe5c5948d436413` |
| `E/d_premise_handoff.py` | `3f63d548ee3de91da0e91936973bf9c3e5733a8a27bf94a7ae7128890e550edf` |
| `D/catalog_base.json` | `b4b07c343346781016db97fc56cd3f2d6398332b25d0a850041b9b82961aa5e5` |
| `D/catalog.py` | `d2fb459fd3108fd6c072d047cf2bb4d6db41a17e9846045f60394c59ec6ee41f` |
| `D/reverse_lookup.py` | `f407a4c544a9585fb6cf0386eae6a8a39871980195f2af23ac1567fcf4318065` |
| `D/pipeline.py` | `b2405da7830aeef867c0ac51f7cbbd631f093eabe72e8b53b9b4ed8f2a089cb5` |
| `D/schema.py` | `72c255b2c3974e92d4c57d3d4c2f8e160f5155e70129c52dfd367581162d4e53` |
| `D/D_EXECUTION_PREMISE_SAMPLE_v3.json` | `1b791fc89d0ff981fc049d325388a971b111776f1c02f2ccf6f2253a04aef84c` |
| `KG/kg.js` | `cc082d40e4558391d54c2dc65119a5a51918ff567642e722bf7120880927ab52` |
| `KG/app.py` | `b166f543d4ce5192c861fcbf9085e126fdd96bfc6013649bb4ee1199f4980085` |
| `F03v11/run_f03.py` | `d187fc5073e66025af69d67c89d5a2f82bd6cb1ed185959ef380e48497f8e345` |
| `F03v11/explore_graph.js` | `f1c029c539d68da89bd2d95b059ed8a04f9ba2e7dbb3f0bf53093b7b904a44e7` |

## 二、独立输入样本

全部位于 `F03_离线连续链路_v1.1/inputs/`，路径相对案例文件独立解析；输入不含期望答案：

- `snapshot/catalog_snapshot.json`：统一隔离快照（E/D 投影、目标/工厂/口径映射、ID 映射、三种搜索场景）。
- `question/Q-F03-001.json`：原始问题与固定参考时刻、工厂/对象上下文。
- `factories/F-A.json`、`platform_constraints.json`：范围与平台约束。
- `confirmations/CONF-F03-001.json`、`CONF-F03-ANNUAL.json`、`CONF-F03-FIRST.json`、`CONF-F03-REVOKED.json`：确认口径/目标与撤销记录。
- `measures/measures_manual_v1.json`、`measures_manual_renamed_reordered.json`：人工合成措施夹具（含禁用外发措施；改 ID+重排版本）。
- `selections/SEL-F03-001..006.json`：原选择、仅周汇总、双选、全部撤销、禁止外发、改 ID 重排。
- `catalog_variants.json`：base / promise_absent / receipt_absent / base_restored 绑定移除与恢复配置。
- `reuse_probes.json`：原复用/负例探针输入。
- `cases/c01..c10 + suite.json`：10 个独立案例入口。

## 三、逐轮差异表

完整 CSV：`reports/F03_v11_逐轮差异表.csv`（UTF-8 BOM，含请求原文、确认、图路径、选择、草稿、提案、绑定缺口、缺口分类、实际提供方计数与结论）。10 个案例在 `evidence/runs/RUNF11-20261223-090332-69D817/cases/<case_id>/` 下均有原始 HTTP、提供方日志切片与各步骤 JSON。

## 四、可执行复跑命令

```powershell
Set-Location -LiteralPath '\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-23_实验F_策略发现复用共建与反向建设_v1.0\F03_离线连续链路_v1.1\src'
python init_inputs.py   # 可选：按固定快照重新生成独立 inputs（会覆盖 inputs；本次运行已生成）
python run_f03.py       # 运行全新离线批次，生成新运行号与新证据目录
python score_f03.py     # 独立读取最新运行产物评分，生成 reports/f03_v11_checks.json
python build_report.py  # 重新生成本报告、逐轮差异 CSV 与 README
```

## 五、偏差、未覆盖项与结论边界

- 全部结论基于合成输入与统一隔离合成快照；候选措施与选择记录为人工/合成夹具，不是新模型生成；目录数据不是生产数据。
- E 主场景文本检索为本机合成目录上的只读 `ProviderApp` 语义/结构检索，不代表真实模型自然语言表现；D 反查使用实验 D v1.6 的离线校验与缺口解析，不是正式服务调用。
- 图遍历真实执行七菜单 `explore()` 包装，但输入为隔离快照投影，不等同正式图谱服务；正式图谱/策略 HTTP 服务未接入。
- 草稿全部停在草案，不自动建画像、不创建绑定、不发布、不写回业务系统；未填业务数值，评价窗口仅文本口径。
- 运行中保留了 `evidence/attempts_failed_debug/` 下早期程序调试失败目录（套件路径/提供方键/指标字典结构/提案指标归属调试），仅用于失败证据，不计入唯一运行号与评分。
- 本批未重建页面或执行真实模型测试，未调外部模型，未触碰剩余 5 次额度，未改正式产品、P02、实验 D/E 与 F03 v1.0。
- 本次评分通过不代表真实业务效果或正式产品验收；复核时请以实际产物与提供方原始日志为准。

## 六、评分结果摘要

- 独立评分：39/39 通过，失败 0 项。
- 覆盖类别：范围与来源、统一快照与适配器、入口确认与口径映射、真实图遍历与共享歧义消解、图变体、文本补充、选择校验矩阵与自测、草稿依赖与停止、D 提案来源与节点差异、D 绑定变体与缺口分类、提供方实际计数、复用回归、原 v1.0 保留、预算账本、本地离线约束、产物哈希自洽与结论边界。
