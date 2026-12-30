"""Platform capability registration catalog.

This catalog describes stable platform capabilities and their implementation
entry points. It does not claim that an external provider or source instance
is healthy. Runtime context adds that information before the catalog is shown.
"""

_INTERNAL = (
    dict(capability_id="TIME.CALENDAR", name="工作日历与排期计算", category="平台时间服务",
         adapter="time_calendar.series", usage="按业务时区及有效日历版本计算计划与例外", implemented=True),
    dict(capability_id="AUTOMATION.CHECK", name="取数方式适配核对", category="自动化任务",
         adapter="automation.inspect_catalog", usage="逐项核对取数方式启用状态和执行适配器登记", implemented=True),
    dict(capability_id="AI.MODEL", name="大模型调用", category="模型服务",
         adapter="model_assist.invoke", usage="按已确认的元数据和模型配置发起调用", implemented=True),
    dict(capability_id="KNOWLEDGE.PARSE", name="文档解析", category="知识库",
         adapter="knowledge_parser.parse", usage="把用户提供的文档解析为可索引内容", implemented=True),
    dict(capability_id="KNOWLEDGE.OCR", name="OCR识别", category="知识库",
         adapter="knowledge_ocr.recognize", usage="识别图片或扫描文档中的文字，须验证 WinRT 和语言包", implemented=True),
    dict(capability_id="KNOWLEDGE.RETRIEVE", name="知识检索", category="知识库",
         adapter="knowledge_support.search", usage="按已发布知识和证据检索确定信息", implemented=True),
    dict(capability_id="KNOWLEDGE.EXTRACT", name="知识语义提取", category="知识库",
         adapter="knowledge_semantic", usage="将文档内容整理为术语、关系和约束候选", implemented=True),
    dict(capability_id="QUERY.PLAN", name="查询计划编译", category="查询执行",
         adapter="query_planner.compile_plan", usage="把模型路径编译为受约束的查询计划", implemented=True),
    dict(capability_id="RULE.VALIDATE", name="规则与质量校验", category="规则引擎",
         adapter="formal / semantics", usage="执行确定性口径、关系、版本和结果校验", implemented=True),
    dict(capability_id="GRAPH.QUERY", name="图路径与实例查询", category="知识图谱",
         adapter="semantics / graph_instances", usage="按已发布模型路径查询图结构和临时实例", implemented=True),
    dict(capability_id="MODEL.SAMPLING", name="建模实例取样", category="业务建模",
         adapter="sampling.run", usage="按关联关系临时取样校验模型，不保存业务实例", implemented=True),
    dict(capability_id="STRATEGY.EVALUATE", name="策略规则推演", category="策略服务",
         adapter="coordination.infer", usage="按正式指标结果和确定性规则生成策略草稿", implemented=True),
    dict(capability_id="AI.GUIDED", name="引导式建设编排", category="Agent 编排",
         adapter="guided.handle", usage="管理两层建设清单、依赖、重试和执行依据", implemented=True),
)


def records():
    """Return immutable registration records for the capability center."""
    return [dict(item, version=1, registration="builtin", external_write=False,
                 contract_version=1) for item in _INTERNAL]
