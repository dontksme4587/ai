# 企业AI平台六项业务状态表达问题浏览器复现核查报告

**六项页面文案均已复现。** P2-01 在实际领取与提交之间观察，P2-02 使用两次真实本地流程运行。其余四项验证的是给定状态下页面如何表达，不能据此证明生产故障发生过。P2-06 只确认摘要有歧义，未复现将业务结果写成成功。

## 环境与判定口径

2027-01-01 本机，Gitee main 与本地均为 `0cf020eca989790a62b684d9f933f2d175383341`。启动前无已跟踪改动，原有 74 项未跟踪内容。Chrome 159.0.8154.113 无头模式，Playwright 操作正式页面，项目服务 127.0.0.1:18597。既有隔离样本 cross43_9_2fzcjc 的四库只读备份及 rows、blobs 副本放在临时 states6_q1rwbf8x，服务进程限制非回环连接。未接正式库、SAP 或外部写入，未改业务源码、页面、配置或表结构。未拦截替换浏览器响应。测试后停止本次进程。

已复现指在真实页面观察到指定表现，未复现指执行场景后没有观察到，无法复现指前提无法安全建立，仅源码确认指未取得页面证据。以下截图均来自本次 Chrome，路径相对本报告。

## P2-01 自动化领取早于派发｜已复现

在 auto.html 调度管理打开「领取核查」。通过 /api/automation/workspace 创建、启用本地流程任务，手动 run 返回 queued。用 Python 运行时行断点停在 automation.py:570，claim 事务已提交、submit_attempt 尚未调用。保持断点至停止隔离进程，未向下游提交该期次。

工作区 HTTP 200，auto_jobs 同一期次 4a54e2335283a6f3ec3f4659cfd2946f1884598e026a45ec9aeccb0434a2b203 为 running。唯一尝试含 dispatched=1798808736、operation_id=auto_07b91741defb4f8585d935edb9129937、trace_id=7a2e1e1b1ba74aa78a4b55bf7b5fd9d7，无开始、结束字段。按该操作号查 receipts 为 0 条。

页面已显示「正在执行」「派发 2027-01-01 21:05 → 开始 — → 结束 —」「已派发，等待下游回执」。领取时间不足以证明已发出，建议在无发送证据时显示「已领取，等待执行确认」。断点延长了观察窗口，不能推定正常运行时持续多久。

![排期详情](状态复现证据/claim.png)

## P2-02 同名历史记录｜已复现

通过 /api/flows/versions 派生、校验、发布、启用两个「库存核对」v1，再用 /api/flows/trials 分别运行。flow.html 的执行与变更记录按名称筛选，/api/coordination 返回如下。

| 页面摘要 | kind / preset / status | trace_id |
|---|---|---|
| 21:04:51 · 库存核对 · 已完成 | formal / FETCH.04 / completed | 3612411ea7f54e109b24644fc13d767f |
| 21:04:50 · 库存核对 · 已完成 | sample / FETCH.03 / completed | dbad4433471d4eb0a892ad5492b8b375 |

flows.js:145 有名称就省略类型。流程定义有区别，折叠历史摘要无法判断哪次是正式查询。建议名称旁保留类型。

![同名历史](状态复现证据/runs.png)

## P2-03 原步骤被替代｜已复现

原隔离库无对应清单。在副本 guided.sqlite 用临时 plans、ops 构造 check6 v1，原步骤为测试占位版本，绑定步骤引用 inventory 中已有「库存及交易分析」v2 的 pin，另一步为 running。没有发布或替换真实模型。替代说明由 guided.py:441–469 根据依赖和可用版本生成。

/api/brain/guided 的 open 实际返回 base.state=done、note=已被本次绑定版本替代，bind.state=done。自动建模.html?task=check6&rev=1 同一行显示「⚠ 已生效，待验证」及「已被本次绑定版本替代」，新步骤「✓ 已启用」。建议原步骤显示「已完成，已被替代」，保留历史完成事实。

![原步骤与当前绑定及待核查行](状态复现证据/construction.png)

## P2-04 同一清单两种指引｜已复现

复用上图 check6 v1。/api/brain/guided 的 overview 返回 status=running、done=2、running=1、当前项 other，open 返回 other.state=running、note 为空。flow.html 显示「库存关系核查 · 执行中」「当前节点 指标模型 · 库存核查指标 · 执行中」。自动建模同项显示「待核查」「查看核查」。前者暗示等待，后者要求介入。接口未证明进程仍活动或已经中断，建议两处均说明「已开始，尚无结束记录」并提供核查入口。

![编排总览，与上图对照](状态复现证据/overview.png)

## P2-05 认证异常与实例熔断｜已复现

副本新增临时实例 iso6 和无真实凭据的认证 audit6。向项目 capability_center.health 输入 AUTH_FAILED，再输入三次 CONNECT_REFUSED。使用 ucc.html → 提供方管理 → 隔离核查，读取 /api/capability-center。测试故障码为注入条件，未实际请求外部接口。

- 认证异常后，auth.health=unhealthy，实例 healthy、failures=0。页面「健康检查 正常」「连续异常 0 次」，认证「audit6 · 熔断」。
- 连续连接失败达阈值 3 后，实例 unhealthy、failures=3，认证仍 unhealthy。页面实例「健康检查 熔断」，认证仍「audit6 · 熔断」。

同词无法说明故障范围。建议认证显示「认证异常」，实例达到连接阈值时保留「熔断」。

![认证异常](状态复现证据/auth.png)
![达到实例阈值](状态复现证据/trip.png)

## P2-06 人工核实后｜已复现摘要歧义

在隔离副本以现有 call 结构放入 unknown 测试记录，操作号 check6、追踪号 trace6，未实际发送。ucc.html → 调用记录筛选该操作，查看依据显示「待核实，请勿重复发送」。填写测试依据 ISO6-REF，勾选「已核实原操作，仅解除防重限制」，点击「登记核实」，重新进入页面查询。

/api/capability-center HTTP 200 返回 status=reviewed、review.reference=ISO6-REF、verified=1798808860，attempts[0].status 仍为 unknown。列表及详情标题显示「已核实」，详情仍有「异常原因 · UNKNOWN」。核实前提示清楚，事后摘要没有说明核实范围。建议显示「已登记核实，业务结果未确认」。未观察到「完成」或「成功」，也未开展用户误读率测试。

![核实前](状态复现证据/before.png)
![核实后](状态复现证据/after.png)

本轮仅提交核查报告和八张截图，建议均未实施。
