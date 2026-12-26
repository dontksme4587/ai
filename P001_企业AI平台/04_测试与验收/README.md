# 测试与验收

## 职责与存放内容

test-cases 放用例，bugs 放缺陷，reports 放报告及交接证据，data 放脱敏输入，checklists 放检查清单。

## 不存放

真实数据、临时截图或调试日志。

## 交付前检查

核对入口、版本和未测项。test-cases/开发02_空库验证.py 使用临时库，依赖 Python、Playwright、Chrome 和 openpyxl。
