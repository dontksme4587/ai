# F03 离线连续链路 v1.1（选择联动修正）

本目录是 `F03_离线连续链路_v1.0` 的独立升版，只修正“用户选择向后传递”。原 v1.0 目录及其 45 条哈希、41/41 评分保持未改，仅作回归对照。

## 唯一运行结果

- 运行号：`RUNF11-20261223-090332-69D817`
- 唯一实际试运行：`RUN-20261223090340-DCB28FE5`（E 提供方当前立即只读实例探针，共 1 次成功运行记录）
- 统一隔离快照：`ISO-SNAP-F03V11-001`，SHA256 `f002ed241e4e95c12347b49bd817e379633d6d456b5bd0ec9b3febdae2561627`
- 独立评分：39/39（`reports/f03_v11_checks.json`）
- 说明：全程离线、合成输入与合成目录，不调外部模型，不使用剩余 5 次模型额度，不改正式产品、P02、实验 D/E 与 F03 v1.0；结果不代表真实模型表现或正式产品验收。`evidence/attempts_failed_debug/` 为早期程序调试失败证据，不计入运行结果。

## 目录

- `src/init_inputs.py`：从只读 E/D 合成源生成统一隔离快照与全部独立输入（已执行）。
- `src/run_f03.py`：选择联动离线链路主程序（同一入口、真实图遍历、E 本地提供方、草稿/提案/D 反查）。
- `src/score_f03.py`：运行后独立评分（不读取期望答案表）。
- `src/build_report.py`：由最新运行产物生成报告、逐轮差异 CSV 与 README。
- `src/explore_graph.js`：七菜单 `explore()` 的 Node 包装（沿用 v1.0 只读副本）。
- `inputs/`：独立输入（问题、确认、工厂、选择、措施、快照、变体、探针、10 案例）。
- `evidence/runs/RUNF11-20261223-090332-69D817/`：本次唯一运行的全部原始证据（入口、图路径、HTTP、提供方原始/切片日志、草稿/提案/反查、逐例汇总、清单）。
- `evidence/attempts_failed_debug/`：调试阶段失败尝试（保留，不参与结果计数）。
- `reports/REPORT_zh.md`、`reports/F03_v11_逐轮差异表.csv`、`reports/f03_v11_checks.json`：报告、逐轮差异表、独立评分。
- `SHA256SUMS.txt`：本目录交付文件哈希清单。

## 复跑命令

```powershell
Set-Location -LiteralPath '\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-23_实验F_策略发现复用共建与反向建设_v1.0\F03_离线连续链路_v1.1\src'
python init_inputs.py   # 可选：重建独立 inputs
python run_f03.py       # 新批次运行，产生新运行号
python score_f03.py     # 独立评分
python build_report.py  # 更新报告/CSV/README
```
