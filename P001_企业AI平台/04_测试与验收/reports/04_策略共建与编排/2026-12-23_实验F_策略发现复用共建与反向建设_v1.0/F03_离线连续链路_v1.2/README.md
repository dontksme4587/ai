# F03 离线连续链路 v1.2（候选编号冲突定向修正）

本目录是 `F03_离线连续链路_v1.1` 的独立升版，只修选中引用解析的候选身份冲突；v1.0 与 v1.1 原目录、原证据、原评分和哈希清单均未修改。

## 运行结果

- 主批次（原 10 例回归）：`RUNF12-20261223-102808-CEFFBC`，原 39 项 39/39，唯一实际试运行 `RUN-20261223102815-F9EA050F`（1 条成功运行记录）。
- 复核探针批次（probe0–6）：`RUNF12-20261223-102853-D10ECF`，实际成功试运行 0 次；probe2/probe3 同 ID 双候选正反序均阻断。
- 独立评分：45/45（`reports/f03_v12_checks.json`）。
- 统一隔离快照 SHA256：`f002ed241e4e95c12347b49bd817e379633d6d456b5bd0ec9b3febdae2561627`。
- 全程离线、合成输入，不调外部模型；结果不代表真实模型表现或正式产品验收。

## 交付物

- `src/run_f03.py`：v1.2 主程序（仅改造 `evaluate_selection` 候选索引/引用解析、阻止冲突派生，并补充运行期自测）。
- `src/prepare_extra_inputs.py`：生成 probe4–6 补充合成输入（probe0–3 原样复制自独立复核目录）。
- `src/score_f03.py`：独立评分（原 39 项 + 新增 6 项冲突定向检查）。
- `src/build_report.py`：生成报告、逐例选择与派生结果 CSV、README。
- `src/package.json`：指定 CommonJS，避免共享路径下 Node 查找 package.json 失败。
- `inputs/cases/`：原 10 例 + 复核 probe0–3 + 新增 probe4–6 + `extra_v12.json`。
- `reports/REPORT_zh.md`、`reports/F03_v12_逐例选择与派生结果.csv`、`reports/f03_v12_checks.json`。
- `evidence/run_index.json`、`evidence/runs/RUNF12-20261223-102808-CEFFBC/`、`evidence/runs/RUNF12-20261223-102853-D10ECF/`。
- `SHA256SUMS.txt`：本目录交付文件哈希清单。

## 复跑命令

```powershell
Set-Location -LiteralPath '\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-23_实验F_策略发现复用共建与反向建设_v1.0\F03_离线连续链路_v1.2\src'
python run_f03.py                                          # 主批次
python run_f03.py --suite ..\inputs\cases\extra_v12.json  # 复核探针批次
python score_f03.py
python build_report.py
```
