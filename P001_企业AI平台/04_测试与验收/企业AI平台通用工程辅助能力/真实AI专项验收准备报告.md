# 真实AI专项验收准备报告

## 1. 当前结论

**具备准备条件，尚不具备真实调用通过证据。** main 36f21ab36609d02fb0dbcd0707b61cccef0f0d88 加未提交整改文件，精确路径及指纹见同目录《工作区差异及文件归属审查报告》。本次仅检查现有源码及隔离数据，没有访问模型、读取密钥、保存设置、制造调用记录或运行决定操作。下列用例全部是下一阶段计划。

只读复核 %TEMP%/eng10_hn0oh8dm。model_calls.sqlite 的 settings 空、calls=0，coordination.sqlite 的 resources 中 explanation 为 0。此前只验证了正式数据生成受控输入，测试样本能验证部分规则。规则采纳与否决不证明 AI 解释经过人工决定。该副本是临时环境，开始前须复核文件仍在、摘要未变。

## 2. 最小隔离条件与入口

1. 先确认固定源码、数据库副本、rows 和 blobs 一致。只用已获准脱敏的合成测试数据。v5 P100 的结果 2b1f15ff36294e329543bdcc6df309f8、追踪 d87caaea800947d9aa49c2d8f5db09d4、169000 元可作核对锚点。必须拥有对应分析上下文并通过当前回执、来源和模型校验。无法正常回读时在获准隔离副本重新正式计算，使用新成对标识，禁止复制他人上下文或拼接旧证据。避开差异报告的混币、精度与同名列风险，未解决前不扩展范围。
2. 现有服务隔离策略仅可访问回环。优先采用已获准的本机真实测试模型，若须远程，仅在单独批准后允许测试端点，保留其他出站阻断。隔离进程仅监听本机，禁止生产令牌、SAP、自动化消费者和业务写入，限定请求数、费用和时长。不能隔离则停止。正式事实、名称、行键、文件路径、来源标识、人工意见等均需事先核查披露范围。不能仅凭 12 条上限认定脱敏。
3. web/src/pages/模型目录.html 669、746 及 assets/model-assist.js 39–88 的配置管理 → 基础配置 → 模型配置。现有 GET /api/brain/assist 读取，POST 同入口 action=save。api/src/modules/brain/model_assist.py 22–45、254–296 规定 provider 为内置厂商或 custom，url 为预设匹配地址或自定义地址，ASCII 少于 512 字符，不带凭据、查询串或片段，末尾 /chat/completions，HTTPS，只有本机允许 HTTP。model 去空白后 1–128 字符，首次启用或换地址、模型且无可用凭据时需 key，按当前限制为非空可打印非空格 ASCII、少于 1000 字符，enabled 必须为布尔真才启用。只记录是否有密钥，不记录值。即使 GET 也可能建表，本轮未调用。
4. brain/sap_credentials.py 16–40 和 model_assist.py 18、284–296 使用 Windows 凭据库，槽位 brain-openai，与配置关联。仅换 data_dir 不能证明凭据隔离。下一阶段使用独立测试账户及专用受限凭据，禁止复用生产用户凭据。模型需兼容现有消息接口并能返回严格 JSON。当前输入预算 32000 字节，超时 120 秒，响应读取限制参数 1048577 字节。预览后核实实际请求大小，超限缩小正式范围，不手工删除反证。

## 3. 一次解释的实际交接关系

以下为源码契约，未实测真实响应。后端路径相对 api/src/modules。

|环节|传递、检查与证据|
|---|---|
|选择正式结果|web/src/pages/flows.js 778–800 以原结果 id、trace_id、work 组成 request_id、result_trace、work，POST /api/brain/assist。coordination.py 431–451、741 与 workspace_key 使用 X-Analysis-Context 区分工作空间，随机编号不能证明操作人身份。独立查询无须伪造任务。|
|预览|action=formal_preview。brain/model_assist.py 124–170 重读 completed metric，check_work 校验目标，核对唯一成功回执、request_ids、pin、metric_digests、快照、已通过指标版本及来源文件。以本组过滤计算步骤和记录，facts 含数值、单位、窗口、范围、来源和模型版本。basis 带公式、对象、记录总数、全量行摘要和 work_digest。rows、steps、rules 各最多前 12 条，gaps 为整笔缺失迹象，不能解释为某项必然缺失。预览返回 basis、digest、enabled、model、url。|
|明确发送|formal_explain 带原选择、confirmed=true 和预览 digest。服务端重新构造 cfg 和 payload 比对摘要，校验启用、凭据和预算。生成新的分析号，先写 model_calls.sqlite.calls，再 invoke。brain/capability_runtime.py 12–65 用 link 将分析号接到 root_trace，实际 AI.MODEL 子调用有独立 trace_id 和 local. 操作号。核查实际目标、状态和时间，不能把正式结果追踪号当模型调用号。|
|核对回答|model_assist.py 173–195、235–251。invoke 返回的回答文本存 response，重新核对正式依据。只允许 facts、evidence 和 interpretation、risk、counter、assumption、gap、next_check 六项枚举。拒绝重复键，facts 摘要必须一致，引用为非空、唯一、属于已披露 rows 的完整记录。引用合法不保证与论点相关，固定选项不能证明自主分析或事实正确。|
|存证|coordination.sqlite.resources 中 kind=explanation，id 为分析号，对应 calls.trace。首版保留 access、request_id、result_trace、basis、model、digest、stamp、validation 及可取得的 response 或错误。verified 仅为规则通过，invalid 为校验不通过，failed 要查调用及依据复核，均不能只看 HTTP 200。未获回答时不得补原文。response 是模型回答文本，不能据此称已保存完整网络报文或供应商模型构建号。|
|人工决定|formal_decide 要求原选择与上下文匹配，analysis_id 对应仍为 verified 的同依据分析。confirmed=true，decision 为 accepted 或 rejected，reason 非空，note 可选，两者分别最多 2000 字符。以同 id 写 v2，保留原答，并存意见、原因、时间和身份未验证。修改属于人工意见，不会改写正式数值。|
|历史与边界|formal_history 按 access、request_id、result_trace 筛选。flows.js 按 id 去重显示最新决定，有效回答能展开依据及原答，无效项只提示失败。验收须另查数据库原版和决定版。engine_strategy.py 324–373 的 strategy_adoptions 是另一条规则链，共用正式结果不能证明采纳了某次 AI 解释。没有证据证明自动生成任务，不应追求自动派发。|

**工程风险待核实。** model_assist.py 223–251 的摘要绑定配置和请求内容，未见该处分配一次性消费凭证。重复确认可能产生新分析号。调用前提交 calls、保存 explanation、回填 calls 分步完成，中断后存在记录不一致窗口。仅为源码风险，未触发重复发送。测试时单次点击，超时先按分析号对账，禁止自动重发。批量或重试开放前按 P1 核实。暂不据此认定已经重复计费。

## 4. 最小执行矩阵

下一阶段先取同一小范围正式结果，保留发送前只读计数。计划两次独立、各自预览和明确授权的真实调用，分别验证采纳和否决。两次都需取得 verified 才能完成两条决定路径。若不满足，保留失败证据，停止相应分支，不循环调用直至命中。负例使用真实原答的独立内存副本调用现有校验函数，不写库、不冒充真实返回、不计入模型成功率。

|编号及层次|输入与步骤|判据和留证|
|---|---|---|
|T1 正向真实调用|记录正式结果、目标修订、模型与指标版本，预览、复核引用后确认一次|真实端点的可核查请求凭据及返回、AI.MODEL、calls、explanation v1 一一对应。事实完全一致、引用有效才可 verified。仅有本地行或预览不通过|
|T2 引用不存在|仅改一条行定位为不在候选集的键|validate_explanation 返回假，记录差异和函数输出|
|T3 数字冲突|仅改变 facts.value，保留有效引用|拒绝。不能用格式正确替代数值一致|
|T4 越界|换成实际另一工厂且不属于当前组的引用。另在预览中混用其他正式追踪号|前者规则拒绝，后者在发起前拒绝，调用计数不增。没有第二工厂证据则标未验证|
|T5 引用真但论据弱|业务复核者逐项对照真实回答、所引行及未披露记录，检查反证及适用范围|即使 verified 也只展示 AI 推断。理由不足记录待核实或否决，不能升级为正式事实。若无真实弱推理样本，单列未覆盖|
|T6 修改并确认|对 T1 填 note、reason 后 accepted，刷新并重开同上下文|同分析号 v1 原答与 v2 response 逐字一致，note 单列，来源与模型版本不变，身份未验证。重复决定拒绝|
|T7 独立否决|第二个独立真实分析号提交 rejected 与原因，刷新|可回读否决，原答保留。核对策略采纳、处置清单、任务和外部调用增量，无新增采纳任务、派发或业务写入|
|T8 失效与异常|缺确认、错摘要、另一空白上下文回读、已决定记录再提交。对实际出现的超时仅查账|发送前不合规请求不得增加调用，跨上下文不得读原答。无真实超时样本则未验证，不主动制造调用|

## 5. 记录与放行

每例记录固定源码指纹、隔离目录标识、日期时区、模型实际名称和可得版本、正式结果号、正式追踪号、目标版本或独立查询、pin 摘要、分析号、调用操作号、子追踪号、请求摘要、响应状态、原答受限存放位置、校验结果、人工裁决与理由、刷新回读及前后计数。截图和报告不得含密钥或完整上下文令牌。真实请求、校验器反例、人工质量评价分栏判定。

**目前不放行真实业务使用。** 先通过数据隔离、凭据隔离、网络边界与版本核实，再按上述最小范围验收。真实调用、证据校验、人工判断和历史回读分别签结。即使全部通过，也只说明该模型在指定样本完成受控解释及人工复核，不证明一般推理可靠或具备自动决策权限。本轮停止在准备阶段。
