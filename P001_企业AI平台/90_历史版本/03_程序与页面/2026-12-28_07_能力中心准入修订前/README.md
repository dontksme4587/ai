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
