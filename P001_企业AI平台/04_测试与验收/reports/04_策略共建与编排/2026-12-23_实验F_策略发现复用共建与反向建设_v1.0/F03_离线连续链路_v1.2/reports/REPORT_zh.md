# 实验 F03 v1.2 候选编号冲突定向修正 — 离线执行报告

- **版本目录**：`\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-23_实验F_策略发现复用共建与反向建设_v1.0\F03_离线连续链路_v1.2`
- **主批次运行号（原 10 例回归）**：`RUNF12-20261223-102808-CEFFBC`
- **复核探针批次运行号（probe0–6）**：`RUNF12-20261223-102853-D10ECF`
- **实际试运行运行号**：`RUN-20261223102815-F9EA050F`（仅主批次 c01 当前立即只读实例探针；共 1 条成功运行记录）
- **独立评分**：45/45 通过（其中原 39 项 39/39，新增冲突定向检查 6 项全部通过）
- **统一隔离快照**：`ISO-SNAP-F03V11-001` v`1.0.0`，SHA256 `f002ed241e4e95c12347b49bd817e379633d6d456b5bd0ec9b3febdae2561627`
- **完成时间**：主批次 2026-12-23T10:28:34+08:00；探针批次 2026-12-23T10:29:15+08:00
- **范围**：只修 F03 选中引用的候选身份冲突；全程离线合成输入，不调模型，不修改产品、实验 D/E、F03 v1.0 与 v1.1。结果不代表真实模型表现或正式产品验收。

## 一、定向修正内容

1. `evaluate_selection` 不再把候选措施按 ID 构建覆盖式字典，而是按 ID 保留全部候选列表及各自原始位置、标题、版本、范围、工具、模型与禁用状态。
2. 解析 `selected_measures` 引用时先核实候选唯一性：
   - 唯一 ID 候选：按现有唯一选择处理（`unique_candidate_id`）。
   - 同 ID 多个候选：引用需带明确 `version` 与 `scope`（支持对象引用 `{"id","version","scope"}`，或选择记录顶层 `selected_measure_versions/selected_measure_scopes` 映射）；只有筛选后唯一才解析（`explicit_version_scope_unique` 等）。显式限定不匹配时返回 `measure_reference_qualifier_no_match`，不回退取第一条。
   - 同 ID 多候选且现有信息不足：返回 `ambiguous_measure_reference`，`stopped_reason_detail.conflicts` 列出引用、ID、全部匹配候选索引/标题/工具/版本/范围，并明确 `resolved_by_order=false`，禁止按数组顺序选取。
   - 解析冲突、限定不匹配、未知 ID、禁用、范围不符、互斥等均在派生草稿前停止；不进入草稿、提案、D 反查或提供方试运行，历史版本记录不被覆盖。
   - 未选中的无关候选冲突仅记录在 `ignored_unrelated_conflicts`，不影响独立的唯一选择。
3. 新增通用运行期自测（c01 批次）：同 ID 正反序阻断且候选集合一致、显式 version+scope 正反序唯一定位、显式限定不匹配拒绝、无关冲突不误拦；共 10 项全通过。
4. 复核目录 probe0–3 原样复制到 v1.2 独立输入；另补 probe4 无关冲突不误拦、probe5/6 显式版本+范围正反序唯一定位。未改动原 39 项判据与原选择联动逻辑。

## 二、复核探针 probe0–6 逐例结果

| 探针 | 选择结果 | 解析/依据 | 冲突或候选明细 | 忽略无关冲突 | 派生草稿 | 依赖工具 | 提案 | 反查/缺口 | 历史版本数 | 实际试运行 |
|---|---|---|---|---|---|---|---|---|---|---|
| `probe0` | 有效 | ZX-745#idx1（unique_candidate_id） | 每周按供应商汇总延期订单行并生成内部风险报告（idx1，工具=查询供应商履约,生成内部报告） | — | v0.2-draft | 查询供应商履约,生成内部报告 | 是 | 缺口=GAP-SRC-EFFECT-EVIDENCE；GAP-STRATEGY-DEFINITION | 2 | 0 |
| `probe1` | 阻断：selection_revoked | — | — | — | 未派生 | — | 否 | 跳过 | 2 | 0 |
| `probe2` | 阻断：ambiguous_measure_reference | — | 核实未来到期订单行的承诺交期，并生成内部跟进清单（idx0，工具=查询订单及备注,交期比较,生成内部报告）；每周按供应商汇总延期订单行并生成内部风险报告（idx1，工具=查询供应商履约,生成内部报告） | — | 未派生 | — | 否 | 跳过 | 2 | 0 |
| `probe3` | 阻断：ambiguous_measure_reference | — | 每周按供应商汇总延期订单行并生成内部风险报告（idx1，工具=查询供应商履约,生成内部报告）；核实未来到期订单行的承诺交期，并生成内部跟进清单（idx2，工具=查询订单及备注,交期比较,生成内部报告） | — | 未派生 | — | 否 | 跳过 | 2 | 0 |
| `probe4_unrelated_conflict` | 有效 | HM-02#idx1（unique_candidate_id） | 每周按供应商汇总延期订单行并生成内部风险报告（idx1，工具=查询供应商履约,生成内部报告） | HM-01 | v0.3-draft | 查询供应商履约,生成内部报告 | 是 | 缺口=GAP-SRC-EFFECT-EVIDENCE；GAP-STRATEGY-DEFINITION | 3 | 0 |
| `probe5_explicit_identity` | 有效 | HM-02#idx0（explicit_version_scope_unique） | 每周按供应商汇总延期订单行并生成内部风险报告（idx0，工具=查询供应商履约,生成内部报告） | — | v0.4-draft | 查询供应商履约,生成内部报告 | 是 | 缺口=GAP-SRC-EFFECT-EVIDENCE；GAP-STRATEGY-DEFINITION | 4 | 0 |
| `probe6_explicit_identity_reordered` | 有效 | HM-02#idx2（explicit_version_scope_unique） | 每周按供应商汇总延期订单行并生成内部风险报告（idx2，工具=查询供应商履约,生成内部报告） | — | v0.5-draft | 查询供应商履约,生成内部报告 | 是 | 缺口=GAP-SRC-EFFECT-EVIDENCE；GAP-STRATEGY-DEFINITION | 5 | 0 |

**关键结论：**

- **probe0**：更换编号并逆序后，`ZX-745` 仍由唯一候选 ID 定位，草稿为每周汇总依赖（查询供应商履约、生成内部报告；不含交期比较），提案来自实际草稿且无承诺交期绑定缺口，0 运行。
- **probe1**：全撤销后在派生前停止，草稿/提案不新增、缺口为空，保留 probe0 的 v0.1/v0.2 历史，0 运行。
- **probe2 / probe3**：同一选择记录引用 `HM-02`，候选目录存在两个不同措施共用 `HM-02`，仅数组顺序相反。两例均返回 `ambiguous_measure_reference`，候选均为 2 个且候选集合相同（核实承诺交期/每周汇总，工具与模型不同），`resolved_by_order=false`；不选第一条、不派生草稿、不生成 D 提案或缺口、不试运行，历史停留在 v0.1/v0.2。正反序阻断结果一致。
- **probe4**：未选中的 `HM-01` 重复编号只记入 `ignored_unrelated_conflicts`（2 个候选），独立唯一选择 `HM-02` 正常接受，派生每周汇总草稿 v0.3 与提案，0 运行。
- **probe5 / probe6**：两个 `HM-02` 候选同版本 `2.0.0`、但 scope 工厂不同（F-A/F-B），数组顺序相反；选择引用显式带 `version=2.0.0` 与 `scope.factory=F-A`，两例均按 `explicit_version_scope_unique` 唯一定位到每周汇总（candidate_index 分别为 0 与 2），依赖与提案一致，0 运行。

## 三、原 10 例回归结果

| 案例 | 选择状态 | 选中/依据 | 草稿版本 | 提案 | 提供方试运行 |
|---|---|---|---|---|---|
| `c01_original_selection` | 有效：HM-01（idx0:unique_candidate_id） | HM-01 | v0.2-draft | 是 | 1 |
| `c02_weekly_only` | 有效：HM-02（idx1:unique_candidate_id） | HM-02 | v0.3-draft | 是 | 0 |
| `c03_both_measures` | 有效：HM-01,HM-02（idx0:unique_candidate_id,idx1:unique_candidate_id） | HM-01,HM-02 | v0.4-draft | 是 | 0 |
| `c04_cancel_all` | 停止：selection_revoked | — | 未派生 | 否 | 0 |
| `c05_blocked_external` | 停止：blocked_measure_selected | HM-03 | 未派生 | 否 | 0 |
| `c06_renamed_reordered` | 有效：ACT-B（idx1:unique_candidate_id） | ACT-B | v0.5-draft | 是 | 0 |
| `c07_annual_evaluation` | 未请求选择 | — | 未派生 | 否 | 0 |
| `c08_first_on_time_unmapped` | 未请求选择 | — | 未派生 | — | 0 |
| `c09_missing_confirmation` | 未请求选择 | — | 未派生 | — | 0 |
| `c10_revoked_confirmation` | 未请求选择 | — | 未派生 | — | 0 |

- 原 39 项独立检查全部通过；主批次仍只有 c01 的当前立即只读实例探针 1 次成功试运行（`RUN-20261223102815-F9EA050F`），其余案例 0 次；e07 双启用试运行仍被 409 拒绝且 0 成功运行。
- 原选择矩阵、绑定变体、D 反查缺口分类、E 复用/负例回归结果与 v1.1 一致。

## 四、实际运行计数（按提供方原始日志）

| 批次 | 提供方 | HTTP 请求数 | 成功试运行记录 | 拒绝试运行 | 运行号 |
|---|---|---|---|---|---|
| 主批次 | main | 18 | 1 | 0 | RUN-20261223102815-F9EA050F |
| 主批次 | e07_ambiguous | 3 | 0 | 1 | — |
| 主批次 | no_strategy | 13 | 0 | 0 | — |
| 探针批次 | main | 8 | 0 | 0 | — |
| 探针批次 | e07_ambiguous | 1 | 0 | 0 | — |
| 探针批次 | no_strategy | 15 | 0 | 0 | — |

主批次合计 1 次成功试运行；探针批次合计 0 次成功试运行；冲突案例（probe2/3）0 次。

## 五、原版本保留、预算与来源哈希

- 原 F03 v1.0：原评分仍 41/41，SHA256SUMS 45 条全部匹配。
- 原 F03 v1.1：原评分仍 39/39，SHA256SUMS 568 条全部匹配；运行号 `RUNF11-20261223-090332-69D817` 未覆盖。
- E 预算账本未触碰：SHA256 `4af7b64c4e9bb7f5a32c5426143cbed5130c73dd77bf579cd50f1d0c9be39318`，consumed=15、remaining=5；主/探针批次外部模型请求均为 0。

| 来源 | SHA256 |
|---|---|
| 统一隔离快照 | `f002ed241e4e95c12347b49bd817e379633d6d456b5bd0ec9b3febdae2561627` |
| `src/run_f03.py` | `543708a56eabb243692db5e4ae3a79b077e98b6f75ea5e8769b5b2bad768255d` |
| `src/explore_graph.js` | `f1c029c539d68da89bd2d95b059ed8a04f9ba2e7dbb3f0bf53093b7b904a44e7` |
| `src/score_f03.py` | `b437d39475f19aec7fc2a7f92c33735633db7198d884ac69cbb1c013ea12e1d1` |
| `src/build_report.py` | `90eeb935d191ca4693c8a074cb31b8be97e3c3bbf6e67fd64990a8e832bfbb77` |

## 六、输入与可执行复跑命令

复核 probe0–3 输入原样复制自 `F03独立复核_v1.1/inputs/cases/`；probe4–6 由 `src/prepare_extra_inputs.py` 依据 v1.2 独立输入生成。输入均不含期望答案。

```powershell
Set-Location -LiteralPath '\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-23_实验F_策略发现复用共建与反向建设_v1.0\F03_离线连续链路_v1.2\src'
python run_f03.py                                          # 主批次 10 例回归，产生主运行号
python run_f03.py --suite ..\inputs\cases\extra_v12.json  # 复核探针 suite，产生探针运行号
python score_f03.py                                        # 原 39 项 + v1.2 冲突检查，共 45 项
python build_report.py                                     # 更新报告、逐例选择表、README
```

## 七、偏差与边界

- 只验证候选身份冲突与选择解析：probe2/3 的输入故意包含同 ID 多候选，属于离线合成反例，不要求平台治理源数据；程序只负责阻断而非自动挑选。
- probe4/5/6 为补充合成输入，用于证明无关冲突不误拦与显式版本+范围可按依据定位；不替代真实业务数据或正式产品验收。
- 全部为离线合成环境；提供方为本地 E v9 只读进程，目录为统一隔离合成快照，不调用外部模型、不改正式系统。
- 逐例完整结果见 `reports/F03_v12_逐例选择与派生结果.csv`；原始证据见主批次 `evidence/runs/RUNF12-20261223-102808-CEFFBC/` 与探针批次 `evidence/runs/RUNF12-20261223-102853-D10ECF/`。
