# 实验 F03 离线连续链路

- 最终运行号：`RUNF-20261223-084336-334A29`
- 报告：`reports/REPORT_zh.md`
- 独立评分：`reports/f03_checks.json`（41/41）
- 逐项表：`reports/F03_逐项表.csv`
- 证据目录：`evidence/runs/RUNF-20261223-084336-334A29/`

## 复跑命令（离线，本地只读）

在 PowerShell 7 中执行：

```powershell
Set-Location "\\192.168.124.5\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-23_实验F_策略发现复用共建与反向建设_v1.0\F03_离线连续链路_v1.0\src"
python run_f03.py
python score_f03.py
python build_report.py
```

说明：只写本 F03 目录；不修改 P02、D、E、正式产品；不调用外部模型/额度；运行会产生新的唯一 run id 和独立目录，旧批次保留。

## 来源声明

- 真实只读程序/探测：七菜单 `kg.js` 原始 `explore()`、本地 E ProviderApp HTTP 进程（合成场景）、实验 D `verify_proposal`（合成目录及隔离变体）。
- 合成数据/夹具：E e02/e07 场景、隔离无策略目录、合成确认/选择记录、人工候选措施 HM-01/02/03。
- 历史原话：D v1.6 实际导出 probe07/probe03/probe14（仅核对原话后使用，不改写）。
- 未使用 D13 结果、未调用外部模型、未动剩余 5 次额度。
