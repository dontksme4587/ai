# 企业AI平台整体业务主线第三轮补充验证报告

## 1. 结论与环境

**可以结束第三轮单机、单厂、固定截止日核查清单的补充验证，不能签署可信操作人身份验收。** 同料跨厂隔离通过；多日期源数据中的合法单日选择通过；同一快照请求多日、多厂不支持。人员身份识别未通过，列为待建设。人员数据授权不在本次评价范围。

2027-01-01，本地 main 和 Gitee main 起点均为 d380ce51d48c7aaea1dc00114f88117641afbb81。开始时已跟踪文件无改动，74 项原未跟踪内容保留。本次只交付报告，末尾含请求级证据。

在本机临时目录 probe_cross_7kfposh3 内用 SQLite backup 复制 cross43_9_2fzcjc 的 ingest.db、coordination.sqlite、models.sqlite、guided.sqlite，另复制 rows 和 blobs。仅调整副本三份 v1 行文件的 cells、raw_cells 及副本 table_version 的总行和有效行计数。未改原 Excel、原目录、发布定义、数据库结构、代码或配置。此为导入后合成反例，不验证原 Excel 导入或原始文件指纹一致性。运行现有项目服务 127.0.0.1:18597，阻止服务进程非本机出站连接，验后已停止。未连接 SAP。

## 2. 同一物料跨工厂

沿用模型 45159145-1a7e-4d1e-baef-63ef35ac1761 v2、分厂库存金额 07bd05f0-467d-405e-8e30-b6ea0d299de7 v1。以 MAT001 在 P100 的六个月末、两批次、六笔消耗为基础，另造 P200 同料记录并使用不同凭证号、批次号和数量。快照 78 行、批次 26 行、消耗 66 行。其余物料保留。库存单位 EA，金额元。

|实际核对|P100|P200|
|---|---|---|
|11 月 30 日对照余额|112|411|
|12 月 31 日快照 t-3d739af3 v1|行 7，100 × 120 = 12000|行 79，500 × 120 = 60000|
|批次 t-15e046c3 v1|行 2、3，MAT001-B01/B02，40+60=100|行 26、27，B2-MAT001-B01/B02，200+300=500|
|消耗 t-bdc94957 v1|行 2–7，ISS00001–06，每笔 24.2|行 62–67，P2-ISS00001–06，每笔 53|
|全厂正式返回|6 行，167800 元|7 行，461680 元|
|整厂金额复核|原 169000 − 110×120 + 100×120|原 401680 + 500×120|
|正式结果 ID|fe7f317154d04a96aa6cb3f9e562ab83|113b13faaaa241afb60b80061c8a925a|
|策略 v1|9910194b8db442cc9f5d1c9049f9fe37|ad8d0da1f16b413ea31176230325570a|
|采纳 ID|eebd309517e84f3e881e852216a4c52b|f00e96c842ed42fba248c613d0a1cd15|
|清单|6 项，MAT001 行 7|7 项，MAT001 行 79|

**通过。** 两次真实 POST 均只返回一个视图。核对全部库存行的 plant_id、snapshot_date，以及计算组身份和来源行与物料核查项的一一对应。核对消耗、批次厂料和来源表，并按 origin.table/version/row 逐条复查 MAT001 行文件。两厂明细没有互串。GET /api/coordination 按同一 trace_id 回读，calculations、sources 和 inventory_review 与响应一致，SQLite receipts.summary 中的核查项也一致。

**通过。** 策略采纳回读 reviewEvidence.proof 的 trace、request、inventory_review 对应原厂本次正式结果。只读核对 strategy_adoptions.body.reviewEvidence 和 result 与 HTTP 回读相等。各项工厂和 basis 对应本厂及结果号。两条 MAT001 处置项均为“按本厂核对需求及保留义务”，quantity、unit 为空，list_generated、not_dispatched、executed=false，auto_jobs 为 0。

**不支持。** 采购订单只有物料、供应商、订单行、到货日期和累计收货等字段，没有收货厂、逐笔交付明细键。inventory_review.py:97 明示不分摊。两厂 evidence 均未将采购订单作为依据，排除检查通过。无法验证逐厂订单和逐笔交付的正向归属。模型路径元数据不能作为收货证据。

## 3. 快照契约和异常

源码位置相对 03_程序与页面/api/src/modules。coordination.py:578–581 要求唯一绑定指标、字符串 group 和绑定的固定口径。engine_strategy.py:120–132 要求单一余额窗口且 start=end=cutoff。formal.py:148–166、220 按节点、来源和身份还原行。inventory_review.py:125、147 按工厂、截止日期限定事实和关联明细。

|场景与附录序号|状态|判定|
|---|---|---|
|单厂单日，2、4|通过|源含 2026 年 7–12 月，分别只取 12 月 31 日；11 月及此前余额未混入。|
|单厂多日、跨厂组合，35、36|不支持|cutoff 数组、group 数组各返回 409。契约拒绝符合设计；分两次单厂查不能算批量支持。|
|11 月 30 日，33|不支持|源中确有该日，目录仅提供 12 月 31 日一个通过绑定的快照选项。改写固定日期返回 409，不是合法请求被误拒。|
|第二个合法绑定日期及两次合法日期历史互查|未验证|当前无第二个有效绑定，未改公式、试算或创建资产。|
|2 月 30 日、无匹配厂 P404，34、37|通过|分别 409 VERSION_CONFLICT 和 422 FORMAL_GATE，前者只证明绑定校验拒绝。|
|混用另一厂 work 提交或准备，12、18、26、32|通过|409 GOAL_CONFLICT。|
|替换来源，13、27|通过|commit 自带 reviewEvidence.origin 指向对厂正式物料证据，422 STRATEGY_INVALID。服务端拒绝客户端证据，未改库模拟篡改。|
|推演分别替换对厂 resultTrace、snapshot，16–17、30–31|通过|422 INVALID_REQUEST；后续均以原厂回执复核。|

## 4. 操作人身份

**A 身份识别未通过，身份识别能力待建设。** 本次核查范围未发现可信登录主体。未发现现有页面将浏览器随机值当成已认证姓名。**B 人员工厂授权未验证**，本轮不建设或评价授权机制。

- brain/app.py:69–77、110、143–146 检查 Host、Origin 并分发请求。测试客户端未登录，无身份 Cookie，即可完成两厂链路。没有观测到可信主体注入。
- web/src/services/workspace.js:102–103 在同源 localStorage 生成 32 随机字节，十六进制作为 X-Analysis-Context。coordination.py:431–441 比较其摘要。它可随浏览器资料保留、丢失或被共享；不是人员标识。SESSION 是进程标记。flows.js:704、727 用 sessionStorage 关联目标修订，不是登录会话。
- 两厂使用同一随机上下文，commit 分别自填“测试自填人0”和“测试自填人1”，均可保存，响应与库中 identityVerified=false。engine_strategy.py:334–352 保存自报人、时间、操作及追踪；flows.js:678、689、695 提示未验证。正式回执和策略历史的操作号不能证明实际人员。
- engine_tasks.py:57、131 记录业务关联及执行会话。automation.py:1069 取触发类型或系统环境用户名，brain/guided.py:430、670 使用 getpass.getuser()，capability_center.py:54–58 的审计插入只列动作、对象、版本、原因、时间等。均非可信平台登录人证据。此段为源码核查，未触发自动化或额外写入。
- Chrome 实测独立查询 P100，追踪 06eb4570-05c4-4d51-902f-28e7e3303fc2，结果 4233456b2a4a4a258e41d6a745e79b1d，167800 元。按结果号检查历史选项，首次 1、刷新 1、仅移除临时浏览器的 analysis-context 再刷新 0。Cookie 数量 0，脚本错误 0。只读 SQL 核实原回执仍为 completed。该行为仅适用于带上下文记录。未验证重新登录后恢复，当前路径没有真实登录入口。

## 5. 第三轮问题更新

- P1-03 同料跨厂、分厂来源行、历史与清单链路通过。保留第二合法绑定日期未验证、采购交付归属不支持两项限制。未发现合法单日请求被错误拒绝。
- P1-05 跨厂目标及策略证据负例通过。操作人身份未通过，不以浏览器隔离结案。后续如要求归责到个人，应先明确可信身份来源。
- P1-01、P1-02 沿用原结论，本轮复用库存目标入口，不重新评价意图理解、建议价值或效果。未启动第四轮。

## 附录 · 正式 HTTP 请求索引

同一批使用随机上下文，不记录密钥。表内 op、trace 为请求所带标识。预检拒绝时不代表已产生业务回执。query 为正式查询，infer 为规则推演。表内序号只覆盖下述两链 POST 及负例，不含连通性检查、GET 和独立 Chrome 刷新试验。

- 1–4 POST /api/strategy/metrics。inventoryGoal 使用目标“帮我分析当前库存管理中值得关注的问题，找出需要优先核查的物料，并提出合理的处理建议。”及 group。query 使用返回的 work、pin、metric_ids 单项、confirmed=true 及 snapshot，dimension=plant_id，日期和单位见上。
- 5–18 为 P100，19–32 为 P200。infer 及状态推进走 /api/strategy/runs，引用本厂正式请求、追踪及 v1 口径，operator 为严格大于，测试限额 150000 元，措施为复核质量限制与保留义务。人工共识至启用后，adoption 系列走 /api/coordination/tasks，snapshotList、listOnly=true，提交 rank=1 并调整说明，get 按采纳号和原 work 回读。
- 33–37 为独立快照接口负例，依次更换截止日为 2026-11-30、2026-02-30、两日数组、两厂数组、P404。

|序号|动作|op|trace|HTTP|状态或错误码|
|---|---|---|---|---|---|
|1|inventoryGoal|32576b6e055648a390102e7f9730dd01|55f7b5d527aa4f8ca4c46737887e7a36|200|已匹配|
|2|query|881d098809c14bbdb70d30223c5da65c|8280d5090be045efa5804c143d243f3c|200|completed|
|3|inventoryGoal|186e126a83fd4d3f96fd764ee9430c9c|f873cb25912741009579b1908e292fb1|200|已匹配|
|4|query|bf0992ad70d5478a84dfe2ee74056791|372fbe999dac46a989cfc767f5dd7b56|200|completed|
|5|infer|10223ef46ed14e8aaa6a6fbebf02c274|d7786e9f927d4c5e88555900b303ce6c|200|draft|
|6|agree|0c2c94028a204dc9a51c8b52ff3d2d37|c4600e5d870b4e5da35f4fff42587b23|200|consensus|
|7|audit|fd55c00d0e954382b254ea7b328e6ba5|30dd415bdc224a8ca9f45608556acea0|200|audited|
|8|finalize|ded396dc2bb7474a8f88859cd02af819|1f217c54b3684efe8ba63a7db74104b3|200|finalized|
|9|publish|c3d16b0be16740a18162ceec4ea7b1d7|73110e0f65314b06869954cee89c2f88|200|published|
|10|enable|c339415f27314ed5b7f17e3731f2a9fb|f7e3046266d7475593f5e4e7aa6fe0e0|200|active|
|11|adoption.prepare|2b369d456974471aa2e4b70b34e07ceb|5d54880cb22f4e179636dce93e04db48|200|prepared|
|12|adoption.commit|8cfd606af18e4506b66106b312d64ac9|69e22a31118f4d91bf0f1386be692568|409|GOAL_CONFLICT|
|13|adoption.commit|641ae9d43ef344af82dd1968f2fa7fb1|a499d9fc9ea749389527a94b56d45e55|422|STRATEGY_INVALID|
|14|adoption.commit|5927ce79abfb4a56b82605e312b36a16|ec4144ffcbbc4dacba9f943d2bccf011|200|list_generated|
|15|adoption.get|42927a7096f64705973890b8fb5ad790|c019e9d9c64749c6acf3992645d75c7b|200|list_generated|
|16|infer|b331965921cd4f10a09e34c014d21ecd|7329ca4502574420a3fe9aa44f73b9a3|422|INVALID_REQUEST|
|17|infer|5ecd190f2f7f402c8631453a156c0e94|6915892eb827498a9ed2e2ea0a01b878|422|INVALID_REQUEST|
|18|adoption.prepare|5958e164ef5447698b0f03ceedf97aaf|56f0ee6a05f741d69c463caab0f4e754|409|GOAL_CONFLICT|
|19|infer|ad89c8aa598a46158a41904bb28ae964|051a1c783408453cac6edd460b1c5f9b|200|draft|
|20|agree|56e20005688448b39e0c83d89b7e8d36|0a3749a1376b4572ab0b2fba6b74af22|200|consensus|
|21|audit|1f0d603409cf42f38a057831792041c0|947509700677410580c920ce4b1e6221|200|audited|
|22|finalize|ad77cd5bda314e0ca757f44dc04ec277|532e5dbdd2b4459d8923850602116ea7|200|finalized|
|23|publish|6477f2af32844c138a72f07e1906296f|7e679339234a499b8be2682e6876cd04|200|published|
|24|enable|48aeccdc465d4ff3a7471bdc1dfc1d39|dab9667d47504a7e83d34b83bebffa09|200|active|
|25|adoption.prepare|285bcda4c9ab495dabb1f1f5acaceea3|f0608c3f06144a1293e8de225c420eaa|200|prepared|
|26|adoption.commit|be230e2354804734b3f2c286e454c447|9c3d936f553d4f1887cb6af8d47bdf7e|409|GOAL_CONFLICT|
|27|adoption.commit|f833873b39764ea0956b947cd924af86|29fc1fd16a8e4044966642108582529f|422|STRATEGY_INVALID|
|28|adoption.commit|b7bdbb98e5184322b80241aa93208890|af5bb3a5504c47bab2753e932add0a93|200|list_generated|
|29|adoption.get|71267f5b39764074890ad99f735f75f6|133354e719a04608afbaab35166ea8c1|200|list_generated|
|30|infer|4edcd1ba5a994cc2a1952aa937562fb5|91a1f5d28da7477d8c8e1d8cc9d51a71|422|INVALID_REQUEST|
|31|infer|f08d28af8bac43dbb273ca52f8bb1481|d66c71ff82cf428299be640867213529|422|INVALID_REQUEST|
|32|adoption.prepare|f571be522f3d468780eb87eafde2299a|d0f0053681584fbd83d37a84025c9055|409|GOAL_CONFLICT|
|33|query|2895a2b069d94cf28f5785e5bbfa3867|a41e57032af0430fa27d8f3cc7b15821|409|VERSION_CONFLICT|
|34|query|1702991bfef44697b66b1c3248888351|ab521501d7f24e39a2ea256ce50a4eb4|409|VERSION_CONFLICT|
|35|query|68bf2070546f476dbd79e3924f9282d2|1e6be6435c7d4418ae1c62497120200b|409|VERSION_CONFLICT|
|36|query|26436039ced34aaeb10502b8be080291|6cb61d9f26ac405eb6759c7ac3d29bf1|409|VERSION_CONFLICT|
|37|query|e5a1333315404fd7a0b87470fc17a09c|337e09d0c4334fa78170977939b1d110|422|FORMAL_GATE|
