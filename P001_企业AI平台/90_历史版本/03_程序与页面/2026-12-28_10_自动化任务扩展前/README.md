# 开发工作区

## 职责与存放内容

web/src/pages 保存现有页面及相对依赖，web/public 存公开资源。api/src/modules/brain 保存企业大脑服务。scripts 放启动工具。前后端测试分别归 web/tests 和 api/tests。fixtures 的 fields、states、edge-cases 分别保存字段、状态和边界用例。web/src/mocks 的 handlers 和 data 存隔离模拟逻辑与数据。

## 不存放

原型整页副本、真实业务文件、node_modules、dist、.git、缓存或临时大文件。网盘排除上述目录。

## 交付前检查

先分类保留字段、状态、空态与异常态，再清理视图硬编码。禁止自动加载 fixtures、mocks 和旧缓存。验证空库、导入、刷新、重启和异常提示。

## 启动与范围

双击 scripts/启动开发.cmd，保持窗口打开，访问 http://127.0.0.1:18459/#brain 。按 Ctrl+C 停止。Python 3 直接运行，web/package.json 仅占位。数据仍在 %LOCALAPPDATA%\P001\development-02，不随网盘同步。

当前可验证企业大脑本机文件接入。编排、策略共建和自动化已接入当前运行路径。统一能力中心已接入能力登记、版本、提供方实例、健康状态、测试准入、路由预览、引用影响和审计，真实外部实例仍需人工配置和联调。旧模块和 PG 代码保存在 90 的四模块快照，未并入当前运行路径。历史测试工具依赖旧布局，复跑时使用完整快照。当前回归脚本在 04 的 test-cases 中。

## 首页及四模块契约

统一入口不变。首页从 services/home.json 读取入口定义，流程摘要从 services/standard-flows.v1.json 读取。app.py 仅为 /_ui/ 增加显式资源清单，新增依赖需同步检查清单。不要直接双击 pages 中的页面。模拟只在测试中注入，不支持网址或浏览器存储开启。

见 api/四模块接口契约_v1.md。开发目录内可用 Node 24 运行 node web/tests/workspace.test.mjs。浏览器回归见 04_测试与验收/test-cases/首页拆分回归.py 和 开发02_空库验证.py，使用隔离临时库。

## 统一能力中心

[开发入口](http://127.0.0.1:18459/#ucc) · [范围、操作及验收记录](../04_测试与验收/reports/2026-12-28_统一能力中心登记实施记录.md)

- 本机目录调用无需外部配置。登记只说明平台能识别这项能力，详情会显示执行器和最近测试信息。
- 服务端设置见 [capability_center.json](api/src/config/capability_center.json)。每个参数有中文说明。修改后重启开发服务。approved_origins 仅填写已批准的 HTTPS 根地址，不带路径和令牌。外部认证由提供方管理页面维护，令牌只存本机 Windows 凭据管理器。
- sandbox_operations 默认保持空对象。仅限已批准的测试或沙箱实例，键为「能力编号@版本号@实例编号」，配置 url、reversible、cleanup、receipt_field。回执字段须包含在输出契约中。通用执行器不开放生产写入。
- 旧服务缺少绑定与契约字段时页面会提示重启。请关闭旧服务后再启动，同一开发库只运行一个服务进程。

### 能力中心七项扩展

- [验收记录与文件清单](../04_测试与验收/reports/2026-12-28_统一能力中心七项扩展.md)。新版接口返回 discoveries、instance_candidates 和 cap_tasks。旧进程需先关闭，再运行 scripts/启动开发.cmd。
- 提供方管理 → 已启用的实例 → 发现接口与版本。可选本地 OpenAPI 3 JSON。若使用远程目录，在 api/src/config/capability_center.json 的 approved_origins 登记 HTTPS 根地址，在 discovery_sources 下按实例编号配置 origin、path、可选 auth_id 和 interval_seconds。origin 必须等于该实例根地址。间隔留空时仅手动刷新，定时刷新间隔不能短于 http_timeout。仅识别已批准的服务器根地址，不跟随远程引用，不自动启用或继承认证。
- API 契约可指定 method、path、locations。locations 按接口字段名填写 path、query 或 body。认证支持 Bearer、Basic 和 X-API-Key。仅将确认无写入副作用的 POST 查询完整地址放入 read_post_urls。独立导入 POST 默认为写入草稿，按实例发现时才会依据完整地址识别只读 POST。写入仍仅限获批沙箱。
- 本机 HTTPS 验收用例 api/tests/capability_https_acceptance.py 依赖本机已有的 cryptography 临时签发回环证书，只在测试进程内加载。正式服务无新增依赖。

## 自动化任务

在开发目录执行 `python -m pip install -r api/requirements-automation.txt` 后，关闭占用开发端口的旧服务，再运行 [启动开发.cmd](scripts/启动开发.cmd)。在首页进入「自动化任务」。只运行一个连接该开发库的服务进程。前端不需要安装依赖。浏览器关闭后任务按服务端时间运行，服务退出后停止轮询，下次启动核对错过的期次。

- 任务管理提供独立动作、能力中心已准入的只读能力、已启用的 FETCH 流程和能力流程。草稿先核对再启用。手动执行需要手动触发器。修改已启用任务先暂停。编排中可用公开动作模板发起节点流程，不继承任务时间表。
- 配置管理 → 基础配置 → 时间日历。发布时使用 IANA 时区、起日和不含截止日的区间，同编号按日期续版。触发规则使用所选业务时区，日历视图和单次调整按浏览器本机时间显示。工作日必须提供日历。配置例外和顺延后在调度管理预览。
- 运行管理查看追踪号、版本、派发、回执和失败分项。批量处理须预检，服务提交时重新核对。原期数据无法还原时不自动补跑。勾选允许使用当前数据后才能按当前状态恢复。不同版本和执行范围不合并。
- 模板管理可查看引用、发新版、独立测试只读动作、从专用版提炼公开模板。模板测试也会实际调用目标。归档仅限无引用版本，移出目录保留审计。旧任务原记录与原有调度保留，不自动迁移，新旧两处不要重复登记同一计划。
- [调度参数和中文说明](api/src/config/automation.json) 由服务启动时读取。任务、日历、分项及审计与编排共用运行目录下的 coordination.sqlite。执行参数只填非敏感配置，凭据通过能力中心管理，目录核对不读取源表。此版本不提供无人值守外部写入。

### 外部触发契约

默认关闭。需要时由服务管理员在进程环境设置 P001_AUTOMATION_TOKEN 并重启。只经可信本机或受保护的 HTTPS 网关调用，令牌不得写入项目。使用 POST /api/automation/trigger，Content-Type 为 application/json，Authorization 为 Bearer 加空格和令牌。先在任务上开启接口、事件或条件触发器。

| 字段 | 来源及规则 |
|---|---|
| operation_id | 调用方生成的唯一操作号，同一次送达重试必须保持不变 |
| id、version | 任务详情中的任务编号和数字版本 |
| key | 详情中 triggers 项的 key，字符串 |
| event | 事件或条件触发时填写已登记事件名 |
| fields | 条件触发时只提交被比较的字段，按配置的 JSON 类型比较 |

请求不能指定执行目标或覆盖任务参数。返回 id 为执行标识，state 为当前处置状态，replayed 表示命中过去的操作。queued 表示排队，unmatched 表示条件未命中，accepted 表示流程已受理。以运行管理和所属流程回执核实最终结果。请求号重复但请求体不同返回 409。认证失败返回 401，限流返回 429。

[本次验收与边界](../04_测试与验收/reports/2026-12-28_自动化任务.md)

