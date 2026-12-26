# 实验C 修订v1.1｜稳定事件识别、共享授权闸门、动态效果复评与就绪读取重试

本目录仅用于实验C复核意见的修订开发、反例实测与回归，不修改旧批次 `实验C/` 根目录文件、`ABC独立复核_v1.0/` 复核材料或 `Z:\四方并行实施-20261220-v1\03-自动化` 原件。

- 修订目录：`Z:\企业AI大脑-项目纪实\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\实验C\修订v1.1\`
- 最终新增反例运行：`RUN-C-20261222T200518-ddb8ff`（R1–R4 全部 PASS，26/26 断言）
- 最终 C1–C5 回归运行：`RUN-C-20261222T200910-6da7e0`（C1–C5 全部 PASS，41/41 断言）
- `verify_evidence.py`：30/30 PASS（报告见 `evidence/独立核查报告.json`）
- 修订独立核查：`verify_revision.py` 26/26 PASS（报告见 `evidence/修订独立核查报告.json`）
- `LATEST_RUN.txt` 当前指向 C1–C5 回归运行，便于直接执行原独立核查脚本。

## 1. 执行顺序与命令

先跑新增反例，再回归 C1–C5 与原独立核查，最后运行修订独立核查：

```powershell
$rev = 'Z:\企业AI大脑-项目纪实\2026-12-22_方案概览v1.3与三项可行性实验_v1.0\实验C\修订v1.1'
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:PYTHONIOENCODING = 'utf-8'
Set-Location -LiteralPath $rev

# 1) 新增反例 R1–R4
python .\run_experiment.py --cases R1,R2,R3,R4

# 2) 回归 C1–C5
python .\run_experiment.py --cases C1,C2,C3,C4,C5

# 3) 原独立核查（C1–C5 运行）
python .\verify_evidence.py --run-id RUN-C-20261222T200910-6da7e0

# 4) 修订独立核查（核原始WAL、来源、共享处置、动态效果字段、读取冲突异常和C回归）
python .\verify_revision.py --r-run RUN-C-20261222T200518-ddb8ff --c-run RUN-C-20261222T200910-6da7e0
```

## 2. 修订内容

- `src/common.py`：增加 `ReadDeadlineExceeded`、`read_text_retry`、`read_json_retry`、`read_jsonl_retry`，对共享盘读取 `PermissionError/OSError/半写 JSON` 做有截止重试并写 `read_conflicts.jsonl`；超时记录 `read_blocked`、`auto_business_resend=false`；保留原 SMB 原子写降级逻辑。
- `src/business.py`：`business_scope` 仅含企业/工厂/line/event/purpose/action_kind/target/scope 等稳定维度；承诺日、数量、due、cancelled、shareable 等进入 `observed` 与 `verification_snapshot`；保留 `shareable_present` 与原始 `shareable` 缺值语义；目标策略文本从样本来源动态取值。
- `src/registry.py`：稳定意图键定位原动作；参数变化写 `pending_parameter_changes`、保存两条 `input_history` 并返回 `pending_update_confirmation`，不新建操作号；复用前同时检查原来源与新来源 `shareable`，仅双方明确 `true` 才允许复用；否则写 `independent_requests`/`share_gate_reviews`，保留第二来源独立请求，`independent_order_allowed=false`、不调用引擎派发；原来源自身重投仍按原防御重逻辑处理；同号异参继续拒绝。
- `src/runtime.py`：透传 `BusinessRejection` 的 `outcome`/`pending_confirmation`；共享闸门返回 `registered=false` 时不覆盖 registered，并设 `target_dispatched=false`。
- `src/c5_finalize.py`：重写为 `evaluate_effect_review` 纯规则状态/文案/达标/变化值生成；`target_met`、`execution_success`、`effect_verified`、`measure_effective`、`attribution`、`goal_completed` 分开输出；缺分母、口径不可比、无目标阈值分别处理；缺料 S2 无独立 evaluation，固定 `missing_effect_data` 且不借用 S1。
- `src/reverse_query.py`：移除固定 70%→80%、未达90%、提升10 等文案，改为渲染动态 review 字段；读取改用有截止重试。
- `src/lock_file_hold.py`（新增）：Windows `CreateFileW` 共享模式0跨进程独占已有文件，供 R4 制造真实 `PermissionError` 读取冲突。
- `run_experiment.py`：新增 R1/R2/R3/R4 反例和读取重试包装；`wait_ready` 对已有 ready 文件设 1.5s/0.25s 截止重试；超时写 `*.readiness_blocked.json` 并抛 `ReadinessBlocked`；目标计数从 `target_wal.jsonl` 重算并对照快照；C1–C5 原有场景保留。
- `verify_evidence.py`：原样复制未改，用于原 C1–C5 独立核查。
- `verify_revision.py`（新增）：独立读取原始 WAL、登记表、样本、S1/S2 链、读取异常日志和 C 回归 WAL，不信任 cases 摘要。

## 3. 目录与关键原始证据

```
修订v1.1/
├─ README.md、结果.md、未验证项.md、失败运行与修复记录.md
├─ SHA256SUMS.txt
├─ run_experiment.py、verify_evidence.py、verify_revision.py
├─ config_snapshot.json、LATEST_RUN.txt、cases.json、events.jsonl 等顶层最新C运行副产物
├─ src/、adapter/、inputs/
├─ evidence/
│  ├─ 独立核查报告.json          # 原 verify_evidence.py 30/30
│  └─ 修订独立核查报告.json      # verify_revision.py 26/26
└─ runs/
   ├─ RUN-C-20261222T194451-abe73f/  # 历史失败：R2 长路径写配置失败
   ├─ RUN-C-20261222T194637-f6b431/  # 历史失败：R3 mock URL 拼接错误
   ├─ RUN-C-20261222T195007-380761/  # 中间通过：R1–R4（当时R2含10子场景）
   ├─ RUN-C-20261222T195313-941534/  # 中间通过：C1–C5（加原来源重投子场景前）
   ├─ RUN-C-20261222T200249-f71524/  # 中间通过：仅R2（含原来源重投子场景）
   ├─ RUN-C-20261222T200518-ddb8ff/  # 最终新增反例 R1–R4
   └─ RUN-C-20261222T200910-6da7e0/  # 最终 C1–C5 回归
```

## 4. 隔离与环境说明

- 执行环境：Windows 本机，PowerShell 7.6.4，仅标准库，无第三方依赖；未在 `C:\sjw-agent-studio` 创建项目文件。
- 共享盘核实：`Z:\` 映射到 `\\192.168.124.5\sjw-agent-studio`；所有代码、状态与证据只写入修订子目录。
- 只启动回环实验目标服务 `127.0.0.1:0` 与实验子进程；不访问外网、ERP、真实业务系统、真实用户数据或外发消息。
- 03 源文件只读导入；`config_snapshot.json` 记录源文件 SHA256，两个独立核查均重新校验未改动。母本快照与06母本 SHA256 一致。
- 所有失败与中间运行均保留，未删除、未改写旧批次或复核材料。