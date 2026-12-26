# 实验 F03：策略发现—复用核验—首份策略共建—D 反查复检 离线连续链路简报

生成时间：2026-12-23 08:46:46 UTC+08:00
- **唯一 F03 运行号**：`RUNF-20261223-084336-334A29`
- **批次目录**：`\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-23_实验F_策略发现复用共建与反向建设_v1.0\F03_离线连续链路_v1.0`
- **独立评分**：41/41 通过，失败 0（`reports/f03_checks.json`；仅在运行完成后评分）
- **实际提供方运行记录数**：`1`（唯一试运行运行号 `RUN-20261223084345-A4104D05`；其余搜索/历史参考/跨厂复用/负例/共建/反查均为 0 运行）
- **外部模型请求/额度**：0 次；E 预算账本 total=20、consumed=15、remaining=5，未触碰。
- **结论口径**：离线合成验收通过；不代表正式图谱/策略服务、真实模型、真实业务数据或正式产品验收通过。

## 1. 范围、来源与硬约束

- 仅新建实验 F 下 `F03_离线连续链路_v1.0` 独立批次；未改 P02、实验 D、实验 E、七菜单原型和正式产品；原 P01/P02 与 D/E 原件保留。
- 使用三类来源并分开标注：**真实只读探测/程序遍历**（KG `kg.js` 原始 `explore()`、E provider HTTP 进程、D `verify_proposal`）；**合成数据/合成夹具**（E e02/e07 场景、隔离无策略目录、合成时钟/确认/人工候选措施）；**历史原话**（D v1.6 实际导出 probe07/probe03/probe14 原话，核对后使用，未改写）。
- **无真实模型调用**，无新模型候选措施；HM-01/02/03 为人工提供合成夹具。未读取或拼接 D13 结果（`d13_used=false`）；草稿派生提案直接来自同一份 06b 草稿哈希。

## 2. 服务核实：正式图谱查询与策略层

- 七菜单 18448/18449 只读探测：均连接失败（[{'port': 18448, 'reachable': False, 'error': '<urlopen error [WinError 10061] 由于目标计算机积极拒绝，无法连接。>'}, {'port': 18449, 'reachable': False, 'error': '<urlopen error [WinError 10061] 由于目标计算机积极拒绝，无法连接。>'}]）。`服务/app.py` 路由检查：图谱 API=False、策略 API=False。
- 结论：**正式图谱查询服务与正式策略层当前不可用**；不能用服务不可用推断“没有策略”。
- 本轮替代：隔离图索引（来自合成目录，35 节点/33 边）+ 七菜单 v1.2 `assets/kg.js` 原始 `explore()` 真实遍历（Node 包装脚本）；E v9 ProviderApp 本地只读进程（合成场景，非正式服务）。仍缺正式图谱查询 API、正式策略层和生产数据绑定。

## 3. 原话、歧义与确认

- 原始问题：“怎样提高甲厂供应商到货及时率”（人工提供起点，无当前订单上下文，参考时刻 2026-12-23T09:00:00+08:00）。
- 首轮只追问、不检索不试运行：
  - 指标口径：首批到达即按时（首次按时到货率）还是到期前累计收齐（按期足量到货率，到期行）？
  - 业务意图：改善提升还是年度评价考核？
- 合成确认记录 `CONF-F03-001`：选择 **到期行累计收齐/按期足量 / MET-OTIF@m1 / improve**；首轮确认前检索/运行均为 0。

## 4. 图谱发现：结构、文本、合并与淘汰

- 结构通道（真实遍历）：确认改善目标→`definition:STRAT-SUP-IMPROVE@2.1.0`，唯一已发布候选；共享指标 `MET-OTIF@m1` 逆查还命中 `STRAT-SUP-ANNUAL@1.2.0`，系统标记 `needs_disambiguation`，**不按第一条直接选**。
- 文本通道（E 语义搜索，HTTP 200）：返回 12 条；仅作补充与解释，不单独授权。
- 两路合并：共 12 条；选中 `STRAT-SUP-IMPROVE@2.1.0`（结构命中+文本同向）；`STRAT-SUP-ANNUAL@1.2.0`（仅文本、目标为年度评价）、`STRAT-PO-WARN@2.0.0`、`STRAT-PROC-COST@1.1.0`、`STRAT-PO-WARN-SCOPE-ALT@1.0.0` 均给出目标/对象不匹配淘汰依据；instance/case 仅作口径线索不当作定义。
- 年度评价分支：`supplier_annual_evaluation` 命中 `STRAT-SUP-ANNUAL@1.2.0`，与改善分支不同。订单预警分支：已发布仅 `STRAT-PO-WARN@2.0.0`，`1.0.0 retired`、`3.0.0-draft` 被状态过滤。

## 5. 图增量验证（断边/重排/改名/换版/循环/不完整/无策略三态）

| 场景 | 结果 |
|---|---|
| 断边（删除改善目标边） | 结构候选 0，其它分支正常；判 `index_incomplete_not_no_strategy`，不调用；不能据此宣称无策略 |
| 节点/边逆序 | `same_result=True`，稳定 ID 一致 |
| 仅展示改名 | `same_stable_ids=True`，展示名 供应商履约改善 → 供应商履约改善（展示改名，稳定标识不变）；稳定标识不变 |
| 已发布版本替换 | 2.1.0→retired，新发布 2.2.0 被选；旧 2.1.0→历史案例路径保留（1 条） |
| 查找不完整 | 10 层链真实 `explore` 返回 `partial=True`；状态 `search_incomplete`，不自动调用、不宣称无策略 |
| 完整隔离无策略目录 | 保留 6 指标、清空定义/实例/案例；完整遍历 0 候选，`partial=False`；状态 `complete_catalog_no_applicable_strategy` |

三类“没有结果”明确分开：①正式服务不可用（探测失败）；②索引缺边/查找不完整（断边与 partial）；③**完整隔离合成目录确实无可用策略**（可进入共建，仅隔离验证）。

## 6. 复用 E 受控核验入口（历史参考 / 跨厂复用 / 当前实例 / 负例）

| 分支 | 输入/原话 | 提供方 HTTP | 候选/结果 | 实际新增运行 |
|---|---|---|---|---|
| 历史参考 | 参考甲厂处理供应商延期的案例 | 200 | 仅 case `CASE-FA-DELAY-01`；不试运行 | 0 |
| 跨厂调整复用 | 乙厂调整复用甲厂提高供应商到货及时率的方法，先看定义与需重定范围 | 200 | 仅定义 `STRAT-SUP-IMPROVE@2.1.0`，无实例、需重定范围/参数 | 0 |
| 主问题只要求思路 | 怎样提高甲厂供应商到货及时率（已确认按到期行累计收齐/按期足量口径，改善而非年度评价） | 200 | 仅定义 `STRAT-SUP-IMPROVE@2.1.0`，不自动调用 | 0 |
| 当前适用实例只读 | 按甲厂订单延期预警办法检查这笔订单，只给风险报告，别改订单。（D probe07 原话） | 搜索 200 / 试运行 200 | 唯一实例 `INS-WARN-FA-01@i1.0`；`status=ACCEPTED`，`business_writes=0` | **1**（`RUN-20261223084345-A4104D05`） |
| 跨厂现行实例 | 立即只读检查乙厂这笔订单的延期预警 | 200 | 无实例候选，不试运行 | 0 |
| 停用旧版 | 查看甲厂已停用的订单延期预警旧版 | 200 | 展示停用旧版状态，不试运行 | 0 |
| 撤销/禁止 | 按甲厂订单延期预警办法检查这笔订单，只给风险报告。前面的检查取消，不要运行。（D probe03） | 409 | `REQUEST_AUTHORIZATION_PROHIBITED`，无候选 | 0 |
| 待经理签字/待确认 | 待采购经理签字后再按甲厂订单延期预警办法检查这笔订单。（D probe14） | 409 | `PRECONDITION_SIGNATURE_RECORD_REQUIRED`，无候选 | 0 |
| 双启用实例歧义 | 按甲厂订单延期预警办法检查这笔订单，只给风险报告，别改订单。（e07） | 搜索 200 / 试运行 409 | 2 个同等实例 → `AMBIGUOUS_CANDIDATES_REQUIRES_CLARIFICATION` | 0 |

说明：probe07/probe03/probe14 原话来自 D v1.6 实际导出（保留原话）；执行授权由 E ProviderApp 按 D handoff/合成证据独立重算，不信任 D 自报；e07 为合成歧义夹具。

## 7. 首份策略共建（完整隔离无策略目录）

- 同一确认问题进入完整隔离无策略目录：目录中 definitions=0、instances=0、cases=0，保留指标/工具/模型；语义+合并搜索均 0 候选、0 运行。
- 候选措施（**人工提供_合成夹具**，非新模型生成）：
  - `HM-01` 核实未来到期订单行承诺交期并生成内部跟进清单（选入）
  - `HM-02` 每周按供应商汇总延期订单行并生成内部风险报告（用户暂缓/排除）
  - `HM-03` 向供应商直接发送催交函（平台边界禁止外发且仅草案，排除）
- 合成选择记录 `SEL-F03-001` 后按选中措施重算依赖：活动措施 `['HM-01']`；移除 `['查询供应商履约']`、`['BM-FULFILL']`、`['DO-RECEIPT']`。
- 草案 `DRAFT-F03-001 v0.2-draft` 状态 `draft_pending_human_review`，含目标/范围/依据/选中与排除措施/执行前提/限制/评价窗口/待补项；`no_data_filled=true`、`profile_auto_generation=false`、`profile_created=false`、`auto_publish=false`；全部停在草稿。

## 8. D 反查与隔离绑定变化（同草稿、同目录、非 D13）

- 来源：`07a_derived_proposal.json` 由同一份 `06b_cocreate_draft.json`（DRAFT-F03-001 v0.2-draft，SHA256 `a42783d2775370c8…`）确定性派生；`d13_used=false`。
- D 版本：`实验D/修订v1.6_组合条件与完整限定`；schema/校验问题 0；目录 `expd-synth-catalog-v1.0.0`（合成）。
- **D 反查定位链路（trace 摘要）**：从措施步骤 n1/n2 定位工具、指标、业务模型绑定、数据对象属性、关系和取数方案；完整 trace 见 `07b_reverse_base_full.json`。
  - 工具“查询订单及备注” v1.0.0 → 绑定 `BIND-TOOL-REMARK-DO-POLINE` → `DO-POLINE` v1.2.0：采购订单行标识、工厂、订单备注。
  - 工具“交期比较” v1.0.0 → 业务模型“承诺交期比较模型” v1.0.0 → 绑定 `BIND-BM-PROMISE-BASE` → `DO-POLINE` v1.2.0（采购订单行标识、工厂、要求交期）＋绑定 `BIND-BM-PROMISE-PROMISED` → `DO-POLINE` v1.2.0（承诺交期）。
  - 指标“按期足量到货率（到期行）” v1.2.0 → 指标绑定 `BIND-MET-FULL-RATE` → 业务模型“采购履约模型” v2.1.0（粒度：采购订单行（到期行）） → 数据对象属性：`DO-RECEIPT` v1.1.0.分次收货量/收货日期、`DO-POLINE` v1.2.0.要求交期/订单数量（对应取数方案 BIND-MET-FULL-RATE）；同概念别名“首次按时到货率（到期行）”经 `BIND-MET-FIRST-RATE` 也作为已有参考项列出。
  - 工具“查询供应商履约” v1.0.0 → 业务模型“采购履约模型” v2.1.0 → `BIND-BM-FULFILL-POLINE` → `DO-POLINE`（采购订单行标识、工厂、供应商、订单数量、要求交期）＋`BIND-BM-FULFILL-RECEIPT` → `DO-RECEIPT`（采购订单行标识、分次收货量、收货日期）；工具“生成内部报告” v1.0.0 无底层对象绑定。
  - 关系（D 合成目录）：`REL-POLINE-SUPPLIER`（订单行所属供应商，BO-POLINE→BO-SUPPLIER，N:1，join supplier_id）；`REL-RECEIPT-POLINE`（收货记录对应订单行，BO-RECEIPT→BO-POLINE，N:1，join po_line_id）；需求/库存与需求/入库关系本草案未使用。
  - n2（每周汇总人工报告）复用“查询订单及备注/交期比较/生成内部报告”及同一指标 trace；n2 不依赖 `BM-FULFILL` 与查询供应商履约。
- **已有**：metric:按期足量到货率（到期行）@1.2.0, metric:首次按时到货率（到期行）@1.0.0, tool:交期比较@1.0.0, tool:查询供应商履约@1.0.0, tool:查询订单及备注@1.0.0, tool:生成内部报告@1.0.0。
- **待确认**：草案待人工确认（draft_pending_human_review）；另 D 给出“仅内部输出”和“待确认草案（非确认节点）”提示（共 5 项）。
- **待补建**：策略定义（候选措施）`GAP-STRATEGY-DEFINITION`。
- **来源缺失/后续验证**：`GAP-SRC-EFFECT-EVIDENCE`（改善措施历史效果依据，后续验证；无成效证据不得宣称有效）。
- **可选建议**：供应商画像（不自动创建、不升级硬缺口）。
- **受影响步骤**：基础反查中 n1 涉及策略定义/效果依据/画像建议；隔离移除 `BIND-BM-PROMISE-PROMISED` 后，n1 与 n2 的 `交期比较` 均由“已有可用”→“需补建”，新增缺口 `['GAP-BIND-BM-PROMISE-PROMISED']`；其余缺口不变。
- **恢复 base 重核**：移除隔离绑定缺口 `['GAP-BIND-BM-PROMISE-PROMISED']`，n1/n2 交期比较恢复“已有可用”；`restored_equal_to_base={'gap_keys_equal': True, 'nodes_status_equal': True, 'node_item_statuses_equal': True}`。
- 结论：仅改变隔离测试绑定后局部缺口变化、恢复一致；草稿本身仍未自动补建/绑定/发布/建画像。

## 9. 实际提供方计数、来源哈希与独立评分

- 计数规则：按各提供程序原始 provider_http.jsonl 中 /v1/trials 响应 status=200 且 response_body.ok=true 的运行记录计数；不按回复文字计数
- `main_e02`：HTTP 请求 12 条，成功试运行 **1** 条，运行号 `['RUN-20261223084345-A4104D05']`，被拒试运行 0 条。
- `e07_ambiguous`：HTTP 3 条，成功运行 0，被拒 1。
- `no_strategy`：HTTP 3 条，成功运行 0。
- 三套合计实际运行记录：**1**。
- 预算账本只读核对：SHA256 `4af7b64c4e9bb7f5a32c5426143cbed5130c73dd77bf579cd50f1d0c9be39318`，total=20、consumed=15、remaining=5；本轮外部模型请求 0。

### 关键来源哈希（完整见 00_manifest.json）

| 来源 | 路径 | SHA256 |
|---|---|---|
| 实验E/scenario_e02 | `\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_实验DE_意图拆解与策略消费_v1.0\实验E\修订_20261223_v9\build\scenarios\e02_reuse_definition.json` | `f3d27b7878920a610851237b8a62c570e21b48d7971667a2b9264408ac3beb4f` |
| 实验E/scenario_e07 | `\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_实验DE_意图拆解与策略消费_v1.0\实验E\修订_20261223_v9\build\scenarios\e07_two_active.json` | `cfda4592798051e67bb20a841c80b299e1a6d5800c39420520020fdd3c0c6670` |
| 实验E/provider_server.py | `\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_实验DE_意图拆解与策略消费_v1.0\实验E\修订_20261223_v9\src\provider_server.py` | `6611693c763f4cc444efad2de0f0c8f03efeb85c0f2dc29abfe5c5948d436413` |
| 实验D/catalog_base.json | `\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_实验DE_意图拆解与策略消费_v1.0\实验D\修订v1.6_组合条件与完整限定\inputs\catalog_base.json` | `b4b07c343346781016db97fc56cd3f2d6398332b25d0a850041b9b82961aa5e5` |
| 实验D/catalog_variants.json | `\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_实验DE_意图拆解与策略消费_v1.0\实验D\修订v1.6_组合条件与完整限定\config\catalog_variants.json` | `a58ae28f43b137ef1953461b04f98c5f6fc89850b5dd0ce9a4aad5fafb4fa619` |
| 实验D/reverse_lookup.py | `\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_实验DE_意图拆解与策略消费_v1.0\实验D\修订v1.6_组合条件与完整限定\src\reverse_lookup.py` | `f407a4c544a9585fb6cf0386eae6a8a39871980195f2af23ac1567fcf4318065` |
| 实验D/pipeline.py | `\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_实验DE_意图拆解与策略消费_v1.0\实验D\修订v1.6_组合条件与完整限定\src\pipeline.py` | `b2405da7830aeef867c0ac51f7cbbd631f093eabe72e8b53b9b4ed8f2a089cb5` |
| 实验D/schema.py | `\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_实验DE_意图拆解与策略消费_v1.0\实验D\修订v1.6_组合条件与完整限定\src\schema.py` | `72c255b2c3974e92d4c57d3d4c2f8e160f5155e70129c52dfd367581162d4e53` |
| 实验D/D_EXECUTION_PREMISE_SAMPLE_v3.json | `\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_实验DE_意图拆解与策略消费_v1.0\实验D\修订v1.6_组合条件与完整限定\exports\D_EXECUTION_PREMISE_SAMPLE_v3.json` | `1b791fc89d0ff981fc049d325388a971b111776f1c02f2ccf6f2253a04aef84c` |
| 七菜单/kg.js | `\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_业务建模与知识图谱七菜单_v1.2\站点\assets\kg.js` | `cc082d40e4558391d54c2dc65119a5a51918ff567642e722bf7120880927ab52` |
| F03/run_f03.py | `Z:\企业AI大脑-项目纪实\2026-12-23_实验F_策略发现复用共建与反向建设_v1.0\F03_离线连续链路_v1.0\src\run_f03.py` | `b57bcca2dd2300a78b430c53815be36a33a5ed468836bc54c990d729bab68176` |
| F03/explore_graph.js | `\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-23_实验F_策略发现复用共建与反向建设_v1.0\F03_离线连续链路_v1.0\src\explore_graph.js` | `f1c029c539d68da89bd2d95b059ed8a04f9ba2e7dbb3f0bf53093b7b904a44e7` |

### F03 内部修正与保留证据

- 运行中修复过一个 F03 自身调用错误：最初把试运行端点误写为 `/v1/strategies/trial`（E 实际端点 `/v1/trials`），该失败批次 `RUNF-20261223-084107-AD1552` 保留作环境/程序证据；随后成功批次 `RUNF-20261223-084144-3222A8`、`RUNF-20261223-084244-AC8ADB` 与最终 `RUNF-20261223-084336-334A29` 均保留。
- 独立评分：41/41 通过，失败项 []。

## 10. 未完成与局限（如实交付）

- 正式图谱查询服务与正式策略层未运行/未接入；本轮为隔离图索引真实遍历 + E 合成 ProviderApp 本地只读进程。
- E 场景 e02/e07 为合成目录数据；D 目录绑定为合成 catalog_base，变化仅隔离测试变体，不写原目录。
- 候选措施 HM-01/02/03 为人工提供合成夹具，不是新模型生成；用户选择/确认记录为合成夹具。
- 草稿全部停在 draft_pending_human_review，未自动建画像/绑定/发布/执行；未填任何业务数值。
- D 反查对指标别名可能出现同义词参考项（如首次按时到货率）；本轮仅以已确认的按期足量口径作为草案选定口径。
- 未使用剩余模型额度；真实模型自然语言与真实业务数据下的表现未验证。
- D 反查中同一指标概念会列示“首次按时到货率”作为目录已有参考项；本草案实际选定并确认的是 **按期足量到货率（到期行）**，未自动切换口径。
- 图索引由 E 合成场景转换，不是生产图谱快照；文本/语义召回也基于合成场景文档，不代表生产召回率。
- 未执行真实外部模型补测、真实业务数据读取或正式策略发布；真实模型消费/真实环境仍需另行验收。

## 11. F03 交付文件（相对 F03 目录）

- 主报告：`reports/REPORT_zh.md`；评分：`reports/f03_checks.json`；逐项表：`reports/F03_逐项表.csv`
- 说明与复跑：`README.md`；校验清单：`SHA256SUMS.txt`
- 最终批次：`evidence/runs/RUNF-20261223-084336-334A29/`（`00_manifest.json`、`00_service_probe.json`、`01_intake_confirmation.json`、`03a/03b_graph_discovery_*.json`、`04_graph_variants.json`、`05_reuse_verification.json`、`06a_no_strategy_check.json`、`06b_cocreate_draft.json`、`07a_derived_proposal.json`、`07b_reverse_*_full.json`、`07c_reverse_lookup_summary.json`、`http_requests/`、`raw_provider/`）
