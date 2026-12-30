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
