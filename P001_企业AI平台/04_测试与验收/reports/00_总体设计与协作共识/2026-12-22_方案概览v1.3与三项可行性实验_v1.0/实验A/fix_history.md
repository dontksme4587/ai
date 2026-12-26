# 修复与失败运行记录

## B001（保留，不覆盖）
- 状态：`FAILED_PRESERVED`，见 `runs/B001/FAILED_RUN.json`。
- 阶段：测试器 `tests/run_cases.py` 为 `A3_reversed_candidates` 生成断言时读取 `expected["recommendation_status"]`。
- 报错：`KeyError: 'recommendation_status'`。
- 原因：`tests/expected_outcomes.json` 该期望项漏写字段；不是算子、适配器或业务逻辑异常。
- 保留：`runs/B001/` 下已完成的部分运行与输入/算子输出文件保留。

## 修复前后差异
- 修复前：`tests/expected_outcomes.json` 的 `A3_reversed_candidates` 只有 `operator_winner/regret_matrix/max_regret/recommended_actions`。
- 修复后：补上 `"recommendation_status": "RECOMMENDABLE_REQUIRES_HUMAN_SELECTION"`。
- 未修改：共享样本、算子原件、能力目录语义、阈值/并列规则。

## B002
- 使用修复后的期望文件，以新批次 `B002` 重跑，17 项中 16 PASS、1 FAIL。
- 唯一 FAIL 为 `A2a_literal`：任务书字面输入 `[1,0]` 与任务书判据 `7/9 均超阈值` 冲突；实测首行最大后悔 0、第二行 9，已保留原始运行与诊断 `[1,7]`（PASS），不篡改。

## B003
- 仅修正结果文档文案/工具不可用表内建议显示，并以新批次 `B003` 重跑；业务规则与输入未变。B001、B002 均保留。