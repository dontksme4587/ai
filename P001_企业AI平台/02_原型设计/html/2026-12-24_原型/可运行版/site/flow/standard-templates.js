/* 标准流程模板原型数据（由 _构建工具/t_v10_standard_templates_build.mjs 生成（含五类模板主干对齐））
 * 仅用于原型：所有节点、运行、异常、任务注册与追溯均为演示模拟数据，不执行真实业务动作。
 * 页面通过 FlowTemplatesStore 读写本机 localStorage（仅存储派生模板与演示注册记录），不改动其他模块。
 */
window.FLOW_TEMPLATE_TYPE_META = {
  "start": {
    "label": "开始节点",
    "short": "开始",
    "icon": "▶",
    "cls": "start"
  },
  "end": {
    "label": "结束节点",
    "short": "结束",
    "icon": "■",
    "cls": "end"
  },
  "agent": {
    "label": "Agent 节点",
    "short": "Agent",
    "icon": "AI",
    "cls": "agent"
  },
  "human_confirm": {
    "label": "人工确认节点",
    "short": "人工确认",
    "icon": "✓",
    "cls": "human_confirm"
  },
  "policy_call": {
    "label": "策略调用节点",
    "short": "策略调用",
    "icon": "策",
    "cls": "policy_call"
  },
  "metric_query": {
    "label": "指标查询节点",
    "short": "指标查询",
    "icon": "指",
    "cls": "metric_query"
  },
  "kg_query": {
    "label": "知识图谱查询节点",
    "short": "图谱查询",
    "icon": "图",
    "cls": "kg_query"
  },
  "capability_call": {
    "label": "能力调用节点",
    "short": "能力调用",
    "icon": "能",
    "cls": "capability_call"
  },
  "data_process": {
    "label": "数据处理节点",
    "short": "数据处理",
    "icon": "数",
    "cls": "data_process"
  },
  "condition": {
    "label": "条件判断节点",
    "short": "条件判断",
    "icon": "判",
    "cls": "condition"
  },
  "branch_single": {
    "label": "单选分支节点",
    "short": "单选分支",
    "icon": "分",
    "cls": "branch_single"
  },
  "branch_parallel": {
    "label": "并行分支节点",
    "short": "并行分支",
    "icon": "并",
    "cls": "branch_parallel"
  },
  "join": {
    "label": "汇合节点",
    "short": "汇合",
    "icon": "合",
    "cls": "join"
  },
  "wait": {
    "label": "等待节点",
    "short": "等待",
    "icon": "等",
    "cls": "wait"
  },
  "subflow": {
    "label": "子流程节点",
    "short": "子流程",
    "icon": "子",
    "cls": "subflow"
  },
  "exception": {
    "label": "异常处理节点",
    "short": "异常处理",
    "icon": "异",
    "cls": "exception"
  },
  "retry": {
    "label": "重试节点",
    "short": "重试",
    "icon": "重",
    "cls": "retry"
  },
  "compensation": {
    "label": "补偿节点",
    "short": "补偿",
    "icon": "补",
    "cls": "compensation"
  },
  "human_verify": {
    "label": "人工核实节点",
    "short": "人工核实",
    "icon": "核",
    "cls": "human_verify"
  },
  "human_task": {
    "label": "人工处理节点",
    "short": "人工处理",
    "icon": "工",
    "cls": "human_task"
  }
};

window.FLOW_TEMPLATE_SEED_META = {
  "schema": 2,
  "builtAt": "2026-12-24",
  "seedVersion": "v10",
  "currentUser": "演示用户",
  "notice": "全部为原型数据：不连接真实大模型、外部系统或数据库，不执行真实写入动作；任务注册与运行结果均为演示模拟。",
  "templateKeys": [
    "strategy_build",
    "strategy_reverse",
    "strategy_match",
    "strategy_monitor",
    "strategy_iterate"
  ],
  "categoryMeta": {
    "strategy_build": {
      "label": "策略生成与共建",
      "short": "策略生成",
      "color": "blue"
    },
    "strategy_reverse": {
      "label": "策略反向建设",
      "short": "反向建设",
      "color": "teal"
    },
    "strategy_match": {
      "label": "策略匹配与消费",
      "short": "匹配消费",
      "color": "violet"
    },
    "strategy_monitor": {
      "label": "策略运行监控与审计",
      "short": "监控审计",
      "color": "amber"
    },
    "strategy_iterate": {
      "label": "策略迭代与复盘",
      "short": "迭代复盘",
      "color": "rose"
    }
  }
};

window.FLOW_TEMPLATE_SEED = {
  "std_strategy_build": {
    "flowId": "std_strategy_build",
    "templateKey": "strategy_build",
    "name": "策略生成与共建流程",
    "shortName": "策略生成",
    "categoryKey": "strategy_build",
    "category": "策略生成与共建",
    "description": "从策略需求出发，检索已有指标与业务模型、匹配历史策略，经主 Agent 起草、审计 Agent 独立复核、用户共识与人工定版后发布策略资产。",
    "goal": "从用户需求或指标结果形成策略草稿、共识、初稿与定版策略，发布后进入可消费状态",
    "triggerMode": "策略需求单发起 / 指标异常触发（演示）",
    "tags": [
      "策略全生命周期",
      "主Agent+审计Agent",
      "人工确认定版"
    ],
    "trunk": [
      "用户需求 / 指标结果",
      "读取数据与历史策略",
      "策略草稿",
      "待确认事项",
      "用户共识",
      "策略初稿",
      "审计校验",
      "人工确认",
      "发布",
      "可消费策略"
    ],
    "templateType": "system_preset",
    "systemPreset": true,
    "source": "系统内置",
    "owner": "系统",
    "ownerLabel": "系统",
    "lastModifiedBy": "系统",
    "createdAt": "2026-12-20 09:00",
    "updatedAt": "2026-12-20 09:00",
    "version": "1.0",
    "status": "published",
    "publishedVersion": "1.0",
    "draftVersion": null,
    "disabledVersion": null,
    "derivedFrom": null,
    "enabledOptionalControls": [],
    "contract": {
      "inputs": [
        "策略需求单（需求描述、业务范围）"
      ],
      "outputs": [
        "策略资产（来源/版本/适用条件/证据/可信度）"
      ]
    },
    "versions": [
      {
        "version": "1.0",
        "status": "published",
        "publishedAt": "2026-12-20 09:00",
        "note": "系统标准模板首次发布",
        "modifiedBy": "系统"
      }
    ],
    "promptDoc": null,
    "matchAttrs": null,
    "matchResults": null,
    "matchResultsNote": null,
    "feedbackSources": null,
    "states": null,
    "statesNote": null,
    "hardExits": null,
    "jumpBack": [
      {
        "toFlowId": "std_strategy_match",
        "toName": "策略匹配与消费流程",
        "nodeId": "sm_start",
        "nodeTitle": "接收消费请求",
        "label": "策略发布后可被消费"
      },
      {
        "toFlowId": "std_strategy_reverse",
        "toName": "策略反向建设流程",
        "nodeId": "sr_start",
        "nodeTitle": "读取已确认策略",
        "label": "共识后缺失资产 → 反向建设"
      },
      {
        "toFlowId": "std_strategy_monitor",
        "toName": "策略运行监控与审计流程",
        "nodeId": "smon_start",
        "nodeTitle": "接收已确认采用的策略",
        "label": "策略启用后进入运行监控"
      }
    ],
    "usageCount": 42,
    "lastRunStatus": "success",
    "runs": [
      {
        "runId": "run-sb-20261223-01",
        "traceId": "tr-sb-7f3a91",
        "at": "2026-12-23 21:40",
        "trigger": "策略共建页发起",
        "version": "1.0",
        "status": "success",
        "result": "审计退回 1 次后修复通过，已达成共识并发布策略 v2",
        "duration": "8.4s（模拟）",
        "mode": "演示模拟"
      },
      {
        "runId": "run-sb-20261222-02",
        "traceId": "tr-sb-5c1e04",
        "at": "2026-12-22 16:15",
        "trigger": "自动化任务调度",
        "version": "1.0",
        "status": "warning",
        "result": "达到最大修复次数 2，已终止并转人工决策",
        "duration": "6.2s（模拟）",
        "mode": "演示模拟"
      },
      {
        "runId": "run-sb-20261221-03",
        "traceId": "tr-sb-2a9b77",
        "at": "2026-12-21 10:05",
        "trigger": "策略共建页发起",
        "version": "1.0",
        "status": "success",
        "result": "唯一匹配，推荐复用历史策略 W40–W43 并发布 v1",
        "duration": "3.1s（模拟）",
        "mode": "演示模拟"
      }
    ],
    "exceptions": [
      {
        "at": "2026-12-22 16:15",
        "nodeId": "sb_exit",
        "node": "达到上限：终止并转人工",
        "code": "MAX_REPAIR_REACHED",
        "desc": "审计连续退回 2 次，达到最大修复次数 2",
        "exitCondition": "修复次数 ≥ 2 或循环次数 ≥ 3",
        "handling": "停止自动修复，记录终止原因并转人工决策",
        "status": "已终止"
      },
      {
        "at": "2026-12-23 21:18",
        "nodeId": "sb_repair",
        "node": "返回主 Agent 修复",
        "code": "AUDIT_FINDINGS",
        "desc": "审计发现建议句缺少 W45 末 200 台量化目标",
        "exitCondition": "循环计数 1 < 3，未触发退出",
        "handling": "主 Agent 生成修复稿 v2 并重新提交审计",
        "status": "已修复"
      },
      {
        "at": "2026-12-23 21:36",
        "nodeId": "sb_user_consensus",
        "node": "用户确认共识",
        "code": "CONSENSUS_REJECTED",
        "desc": "用户否决“延后至 W43 单批启动”待共识项",
        "exitCondition": "共识轮次 1 < 3，未触发退出",
        "handling": "退回补充并开启第 2 轮共识",
        "status": "已闭环"
      }
    ],
    "trace": {
      "traceId": "tr-sb-7f3a91",
      "title": "策略资产 → 需求与证据反向追溯",
      "summary": "从最终策略资产 v2 反向回溯到原始策略需求、指标快照与审计修复记录。",
      "steps": [
        {
          "nodeId": "sb_output",
          "node": "输出策略资产",
          "fact": "输出策略资产 v2（W40–W43 启动、W42–W45 入库、W45 末 200 台）",
          "evidence": "发布记录 pub-v2 · 模板 v1.0"
        },
        {
          "nodeId": "sb_publish",
          "node": "发布策略版本",
          "fact": "定版经人工确认后发布 v2，状态=已发布（未启用）",
          "evidence": "人工确认单 CFM-20261223-01"
        },
        {
          "nodeId": "sb_audit",
          "node": "审计 Agent 独立检查",
          "fact": "复审通过：2 项审计问题均已解决",
          "evidence": "审计回执 AUD-20261223-02 · 审计替身"
        },
        {
          "nodeId": "sb_repair",
          "node": "返回主 Agent 修复",
          "fact": "按审计意见修复建议句并补全周产能约束",
          "evidence": "修复稿差异 v1 → v2"
        },
        {
          "nodeId": "sb_metric",
          "node": "查询已有指标结果",
          "fact": "读取周计划缺口与期末库存指标快照",
          "evidence": "指标快照 supply-promo-v2"
        },
        {
          "nodeId": "sb_extract",
          "node": "提取需求与约束",
          "fact": "原始需求：双十一备料，W45 末备齐 200 台，周产能上限 150 台",
          "evidence": "需求单 REQ-20261223-07"
        }
      ]
    },
    "defs": {
      "1.0": {
        "flowId": "std_strategy_build",
        "templateKey": "strategy_build",
        "name": "策略生成与共建流程",
        "purpose": "从策略需求出发，检索已有指标与业务模型、匹配历史策略，经主 Agent 起草、审计 Agent 独立复核、用户共识与人工定版后发布策略资产。",
        "templateType": "system_preset",
        "source": "系统预置",
        "version": "1.0",
        "owner": "系统",
        "ownerLabel": "系统（预置）",
        "enabledOptionalControls": [],
        "nodes": [
          {
            "id": "sb_start",
            "type": "start",
            "title": "接收用户需求 / 指标结果",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "策略需求单（需求描述、业务范围）"
            ],
            "outputs": [
              "策略需求单",
              "请求上下文"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "参数缺失 → 退回请求方",
            "versionRef": "@self",
            "description": "接收用户提出的策略需求或指标异常/结果触发；明确需求方、目标、范围与期望产出。",
            "controls": [
              "sb_c_contract"
            ],
            "position": {
              "c": 0,
              "r": 0
            },
            "no": 1,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "输入输出契约门禁"
            ],
            "precondition": "由用户或上游模块发起（起始节点）",
            "failureHandling": "参数缺失 → 退回请求方",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sb_extract",
            "type": "agent",
            "title": "提取需求与约束",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "策略需求单",
              "请求上下文"
            ],
            "outputs": [
              "结构化需求",
              "约束清单（产能/库存/时间窗）"
            ],
            "timeout": "60s",
            "retry": "最多 2 次（幂等）",
            "exception": "抽取失败 → 转人工补充需求",
            "versionRef": "@self",
            "description": "主 Agent 解析目标、范围与硬约束；证据不足项标注待确认。",
            "controls": [
              "sb_c_loop",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 0,
              "r": 1
            },
            "no": 2,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大循环次数",
              "来源与追溯链"
            ],
            "precondition": "前置节点「接收用户需求 / 指标结果」完成后，输入：策略需求单、请求上下文",
            "failureHandling": "抽取失败 → 转人工补充需求",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 提取需求与约束",
              "sourceTemplate": "策略生成与共建流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_extract",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_metric",
            "type": "metric_query",
            "title": "读取数据：查询已有指标结果",
            "executor": "指标查询服务",
            "system": "企业AI平台",
            "inputs": [
              "结构化需求",
              "指标口径版本"
            ],
            "outputs": [
              "指标结果快照",
              "快照版本号"
            ],
            "timeout": "20s",
            "retry": "2 次（只读）",
            "exception": "指标不可用 → 明确报错并停止",
            "versionRef": "@self",
            "description": "按统一指标口径查询已有结果；无结果返回空集与原因，不伪造。",
            "controls": [
              "sb_c_silent",
              "sb_c_exit"
            ],
            "position": {
              "c": 0,
              "r": 2
            },
            "no": 3,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "禁止静默切换",
              "退出条件必须停止"
            ],
            "precondition": "前置节点「提取需求与约束」完成后，输入：结构化需求、指标口径版本",
            "failureHandling": "指标不可用 → 明确报错并停止",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 读取数据：查询已有指标结果",
              "sourceTemplate": "策略生成与共建流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_metric",
              "nodeType": "metric_query",
              "executor": "指标查询服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_kg",
            "type": "kg_query",
            "title": "读取业务模型与知识图谱",
            "executor": "知识图谱服务",
            "system": "企业AI平台",
            "inputs": [
              "结构化需求",
              "业务对象范围"
            ],
            "outputs": [
              "业务对象关系",
              "指标口径引用"
            ],
            "timeout": "30s",
            "retry": "2 次（只读）",
            "exception": "图谱不可用 → 记录缺口并标明无证据",
            "versionRef": "@self",
            "description": "查询业务对象、关系与口径，供后续匹配和证据引用。",
            "controls": [
              "sb_c_silent"
            ],
            "position": {
              "c": 0,
              "r": 3
            },
            "no": 4,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "禁止静默切换"
            ],
            "precondition": "前置节点「读取数据：查询已有指标结果」完成后，输入：结构化需求、业务对象范围",
            "failureHandling": "图谱不可用 → 记录缺口并标明无证据",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 读取业务模型与知识图谱",
              "sourceTemplate": "策略生成与共建流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_kg",
              "nodeType": "kg_query",
              "executor": "知识图谱服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_match_history",
            "type": "subflow",
            "title": "读取并匹配历史策略",
            "executor": "策略匹配子流程",
            "system": "企业AI平台",
            "inputs": [
              "结构化需求",
              "约束清单",
              "指标结果快照"
            ],
            "outputs": [
              "候选策略列表（含来源/版本/适用条件）",
              "匹配类型"
            ],
            "timeout": "60s",
            "retry": "不重试（由子流程内部受控重试）",
            "exception": "子流程失败 → 明确报错，不静默改用其他版本",
            "versionRef": "std_strategy_match@v1.0",
            "description": "以固定版本 v1.0 调用《策略匹配与消费流程》子流程，只获取候选与匹配类型，不在本节点消费策略。",
            "controls": [
              "sb_c_version",
              "sb_c_silent"
            ],
            "position": {
              "c": 1,
              "r": 0
            },
            "subflowFlowId": "std_strategy_match",
            "subflowVersion": "1.0",
            "no": 5,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本必须冻结",
              "禁止静默切换"
            ],
            "precondition": "前置节点「读取业务模型与知识图谱」完成后，输入：结构化需求、约束清单、指标结果快照",
            "failureHandling": "子流程失败 → 明确报错，不静默改用其他版本",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 读取并匹配历史策略",
              "sourceTemplate": "策略生成与共建流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_match_history",
              "nodeType": "subflow",
              "executor": "策略匹配子流程",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_decision",
            "type": "branch_single",
            "title": "判断匹配结果",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "候选策略列表",
              "匹配类型"
            ],
            "outputs": [
              "匹配分支：唯一/多个/部分/无"
            ],
            "timeout": "5s",
            "retry": "不重试",
            "exception": "匹配类型缺失 → 按无匹配处理并记录原因",
            "versionRef": "@self",
            "description": "单选分支：唯一匹配、多个匹配、部分匹配、无匹配四选一，分支必须显式记录。",
            "controls": [
              "sb_c_multi",
              "sb_c_silent"
            ],
            "position": {
              "c": 1,
              "r": 1
            },
            "no": 6,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "多策略不得静默任选",
              "禁止静默切换"
            ],
            "precondition": "前置节点「读取并匹配历史策略」完成后，输入：候选策略列表、匹配类型",
            "failureHandling": "匹配类型缺失 → 按无匹配处理并记录原因",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sb_repair",
            "type": "retry",
            "title": "返回主 Agent 修复",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "问题清单",
              "当前草稿版本"
            ],
            "outputs": [
              "修复稿 vN+1",
              "修复追溯记录"
            ],
            "timeout": "90s",
            "retry": "最多 2 次（≤ 最大循环 3 次）",
            "exception": "修复次数 ≥ 2 或循环 ≥ 3 → 触发退出条件并终止",
            "versionRef": "@self",
            "description": "审计退回后进入修复；每轮计数 +1，受最大修复次数 2 和最大循环 3 硬约束。",
            "controls": [
              "sb_c_repair",
              "sb_c_loop",
              "sb_c_exit"
            ],
            "position": {
              "c": 1,
              "r": 2
            },
            "no": 7,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大修复次数",
              "最大循环次数",
              "退出条件必须停止",
              "失败处理节点"
            ],
            "precondition": "前置节点「是否发现问题」完成后，输入：问题清单、当前草稿版本",
            "failureHandling": "修复次数 ≥ 2 或循环 ≥ 3 → 触发退出条件并终止",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 返回主 Agent 修复",
              "sourceTemplate": "策略生成与共建流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_repair",
              "nodeType": "retry",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_exit",
            "type": "exception",
            "title": "达到上限：终止并转人工",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "循环计数",
              "修复计数",
              "问题清单"
            ],
            "outputs": [
              "终止记录",
              "人工决策事项"
            ],
            "timeout": "—",
            "retry": "不重试（硬性退出）",
            "exception": "退出条件：修复次数 ≥ 2 或循环次数 ≥ 3 → 立即停止自动流程",
            "versionRef": "@self",
            "description": "达到硬性退出条件立即停止自动流程，记录原因并转人工决策，不继续自动修复。",
            "controls": [
              "sb_c_exit",
              "sb_c_loop"
            ],
            "position": {
              "c": 1,
              "r": 3
            },
            "exitCondition": "修复次数 ≥ 2 或循环次数 ≥ 3",
            "no": 8,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "退出条件必须停止",
              "最大循环次数",
              "失败处理节点"
            ],
            "precondition": "前置节点「返回主 Agent 修复 / 用户确认共识」完成后，输入：循环计数、修复计数、问题清单",
            "failureHandling": "退出条件：修复次数 ≥ 2 或循环次数 ≥ 3 → 立即停止自动流程",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sb_reuse",
            "type": "policy_call",
            "title": "推荐复用",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "唯一候选策略",
              "适用条件校验结果"
            ],
            "outputs": [
              "复用建议（附来源、版本、适用条件）"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "适用条件不满足 → 转调整后共建",
            "versionRef": "@self",
            "description": "唯一匹配也须带出适用条件与版本；不满足条件不得直接复用。",
            "controls": [
              "sb_c_version",
              "sb_c_silent"
            ],
            "position": {
              "c": 2,
              "r": 0
            },
            "no": 9,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本必须冻结",
              "禁止静默切换"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：唯一候选策略、适用条件校验结果",
            "failureHandling": "适用条件不满足 → 转调整后共建",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 推荐复用",
              "sourceTemplate": "策略生成与共建流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_reuse",
              "nodeType": "policy_call",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_manual_select",
            "type": "human_confirm",
            "title": "人工选择",
            "executor": "策略负责人",
            "system": "企业AI平台",
            "inputs": [
              "多个候选策略",
              "各自适用条件/版本/证据"
            ],
            "outputs": [
              "选定的策略版本",
              "选择理由"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "超时未选择 → 挂起等待，不静默任选",
            "versionRef": "@self",
            "description": "多个匹配时列出候选，由人选择；系统不得静默任选。",
            "controls": [
              "sb_c_multi"
            ],
            "position": {
              "c": 2,
              "r": 1
            },
            "no": 10,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "多策略不得静默任选",
              "人工确认节点"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：多个候选策略、各自适用条件/版本/证据",
            "failureHandling": "超时未选择 → 挂起等待，不静默任选",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sb_adjust",
            "type": "agent",
            "title": "调整后共建",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "部分匹配策略",
              "约束清单"
            ],
            "outputs": [
              "调整后的策略框架要素"
            ],
            "timeout": "60s",
            "retry": "最多 2 次",
            "exception": "无法在不突破约束下调整 → 转新建策略",
            "versionRef": "@self",
            "description": "基于部分匹配策略调整，明确列出改动项与依据。",
            "controls": [
              "sb_c_loop"
            ],
            "position": {
              "c": 2,
              "r": 2
            },
            "no": 11,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大循环次数"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：部分匹配策略、约束清单",
            "failureHandling": "无法在不突破约束下调整 → 转新建策略",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 调整后共建",
              "sourceTemplate": "策略生成与共建流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_adjust",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_new",
            "type": "agent",
            "title": "新建策略",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "结构化需求",
              "无匹配说明"
            ],
            "outputs": [
              "新策略框架要素"
            ],
            "timeout": "60s",
            "retry": "最多 2 次",
            "exception": "关键信息不足 → 退回补充需求",
            "versionRef": "@self",
            "description": "无历史策略可复用，生成全新框架；不得假装引用不存在的策略。",
            "controls": [
              "sb_c_loop"
            ],
            "position": {
              "c": 2,
              "r": 3
            },
            "no": 12,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大循环次数"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：结构化需求、无匹配说明",
            "failureHandling": "关键信息不足 → 退回补充需求",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 新建策略",
              "sourceTemplate": "策略生成与共建流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_new",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_join",
            "type": "join",
            "title": "生成策略框架",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "四类匹配分支产出"
            ],
            "outputs": [
              "策略框架（问题/判断/路径/关键因素/风险/小步/待共识项）"
            ],
            "timeout": "60s",
            "retry": "不重试",
            "exception": "分支未汇合或要素缺失 → 停止并定位分支",
            "versionRef": "@self",
            "description": "汇合四类匹配路径；记录实际走的是哪条分支及依据。",
            "controls": [
              "sb_c_contract",
              "sb_c_exit"
            ],
            "position": {
              "c": 3,
              "r": 0
            },
            "no": 13,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "输入输出契约门禁",
              "退出条件必须停止"
            ],
            "precondition": "前置节点「推荐复用 / 人工选择 / 调整后共建 / 新建策略」完成后，输入：四类匹配分支产出",
            "failureHandling": "分支未汇合或要素缺失 → 停止并定位分支",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sb_draft",
            "type": "agent",
            "title": "主 Agent 形成策略草稿",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "策略框架",
              "证据引用清单"
            ],
            "outputs": [
              "策略草稿 vN",
              "草稿修订记录"
            ],
            "timeout": "90s",
            "retry": "最多 2 次（受修复上限约束）",
            "exception": "生成失败 → 记录失败原因并转人工",
            "versionRef": "@self",
            "description": "主 Agent 负责生成/修复草稿；每次修复生成新草稿版本并记录修订说明。",
            "controls": [
              "sb_c_repair",
              "sb_c_version",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 3,
              "r": 1
            },
            "no": 14,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大修复次数",
              "版本必须冻结",
              "来源与追溯链"
            ],
            "precondition": "前置节点「生成策略框架 / 返回主 Agent 修复 / 用户确认共识」完成后，输入：策略框架、证据引用清单",
            "failureHandling": "生成失败 → 记录失败原因并转人工",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 主 Agent 形成策略草稿",
              "sourceTemplate": "策略生成与共建流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_draft",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_audit",
            "type": "agent",
            "title": "审计 Agent 独立检查",
            "executor": "审计 Agent",
            "system": "企业AI平台（审计替身）",
            "inputs": [
              "策略草稿 vN",
              "证据引用清单"
            ],
            "outputs": [
              "审计意见（通过/退回）",
              "问题清单（定位/证据/影响/要求）"
            ],
            "timeout": "90s",
            "retry": "最多 1 次（只读复核）",
            "exception": "审计不可用 → 转人工复核，不默认通过",
            "versionRef": "audit-standin@v1",
            "description": "审计 Agent 与主 Agent 职责分离，只返回独立意见；不得自行修改草稿或启动修复。",
            "controls": [
              "sb_c_audit_sep",
              "sb_c_silent",
              "sb_c_no_skip_audit",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 3,
              "r": 2
            },
            "no": 15,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "主 Agent 与审计 Agent 职责分离",
              "禁止静默切换",
              "审计未通过必须退回修复",
              "来源与追溯链"
            ],
            "precondition": "前置节点「形成策略初稿」完成后，输入：策略草稿 vN、证据引用清单",
            "failureHandling": "审计不可用 → 转人工复核，不默认通过",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 审计 Agent 独立检查",
              "sourceTemplate": "策略生成与共建流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_audit",
              "nodeType": "agent",
              "executor": "审计 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_check",
            "type": "condition",
            "title": "是否发现问题",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "审计意见"
            ],
            "outputs": [
              "是否发现问题",
              "问题数量"
            ],
            "timeout": "5s",
            "retry": "不重试",
            "exception": "意见缺失 → 按退回处理并记录",
            "versionRef": "@self",
            "description": "条件判断：是 → 返回修复（受最大循环/修复次数约束）；否 → 进入共识。",
            "controls": [
              "sb_c_loop",
              "sb_c_exit",
              "sb_c_no_skip_audit"
            ],
            "position": {
              "c": 3,
              "r": 3
            },
            "no": 16,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大循环次数",
              "退出条件必须停止",
              "审计未通过必须退回修复"
            ],
            "precondition": "前置节点「审计 Agent 独立检查」完成后，输入：审计意见",
            "failureHandling": "意见缺失 → 按退回处理并记录",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sb_consensus_in",
            "type": "data_process",
            "title": "进入共识",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "通过审计的策略草稿"
            ],
            "outputs": [
              "共识包（待共识项列表）"
            ],
            "timeout": "20s",
            "retry": "不重试",
            "exception": "草稿未通过审计 → 阻断进入",
            "versionRef": "@self",
            "description": "整理待共识项并开启共识；仅通过审计的草稿可进入。",
            "controls": [
              "sb_c_consensus"
            ],
            "position": {
              "c": 4,
              "r": 0
            },
            "no": 17,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "未达成共识不能定版"
            ],
            "precondition": "前置节点「识别待确认事项」完成后，输入：通过审计的策略草稿",
            "failureHandling": "草稿未通过审计 → 阻断进入",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sb_user_consensus",
            "type": "human_confirm",
            "title": "用户确认共识",
            "executor": "策略负责人",
            "system": "企业AI平台",
            "inputs": [
              "共识包",
              "待共识项"
            ],
            "outputs": [
              "共识结论（已共识/未达成）"
            ],
            "timeout": "人工处理（不计超时，最多 3 轮）",
            "retry": "最多 3 轮共识",
            "exception": "未达成共识 → 退回补充；超过 3 轮 → 终止",
            "versionRef": "@self",
            "description": "用户逐项确认待共识项；未达成共识不能定版；轮次有上限。",
            "controls": [
              "sb_c_consensus",
              "sb_c_exit",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 4,
              "r": 1
            },
            "exitCondition": "超过 3 轮仍未达成共识 → 终止",
            "no": 18,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "未达成共识不能定版",
              "退出条件必须停止",
              "来源与追溯链",
              "人工确认节点"
            ],
            "precondition": "前置节点「进入共识」完成后，输入：共识包、待共识项",
            "failureHandling": "未达成共识 → 退回补充；超过 3 轮 → 终止",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sb_initial",
            "type": "data_process",
            "title": "形成策略初稿",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "已共识策略内容",
              "共识结论"
            ],
            "outputs": [
              "策略初稿（固定版本）"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "共识未完成 → 阻断生成",
            "versionRef": "@self",
            "description": "将已共识内容固化为策略初稿版本，保留共识记录。",
            "controls": [
              "sb_c_consensus",
              "sb_c_version",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 4,
              "r": 2
            },
            "no": 19,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "未达成共识不能定版",
              "版本必须冻结",
              "来源与追溯链"
            ],
            "precondition": "前置节点「用户确认共识」完成后，输入：已共识策略内容、共识结论",
            "failureHandling": "共识未完成 → 阻断生成",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sb_finalize",
            "type": "human_confirm",
            "title": "人工确认定版",
            "executor": "策略负责人",
            "system": "企业AI平台",
            "inputs": [
              "策略初稿",
              "变更摘要"
            ],
            "outputs": [
              "定版确认",
              "定版版本号"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "拒绝定版 → 退回初稿/草稿，不发布",
            "versionRef": "@self",
            "description": "定版是写入动作，必须人工确认；未达成共识不可到达本节点。",
            "controls": [
              "sb_c_finalize",
              "sb_c_consensus",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 4,
              "r": 3
            },
            "no": 20,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "写入/定版必须人工确认",
              "未达成共识不能定版",
              "来源与追溯链",
              "人工确认节点"
            ],
            "precondition": "前置节点「是否发现问题」完成后，输入：策略初稿、变更摘要",
            "failureHandling": "拒绝定版 → 退回初稿/草稿，不发布",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sb_publish",
            "type": "capability_call",
            "title": "发布策略版本",
            "executor": "策略发布服务",
            "system": "企业AI平台",
            "inputs": [
              "定版确认",
              "定版版本号"
            ],
            "outputs": [
              "已发布策略版本 vN",
              "发布记录"
            ],
            "timeout": "30s",
            "retry": "最多 1 次（幂等，按版本号）",
            "exception": "发布失败 → 明确报错并保留定版，不自动多次重试",
            "versionRef": "sup-strategy-publish@v1",
            "description": "发布只改变策略版本状态为“已发布”；发布不等于启用，启用由策略运行监控流程单独执行。",
            "controls": [
              "sb_c_publish_enable",
              "sb_c_version",
              "sb_c_finalize"
            ],
            "position": {
              "c": 5,
              "r": 0
            },
            "no": 21,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "发布与启用分离",
              "版本必须冻结",
              "写入/定版必须人工确认"
            ],
            "precondition": "前置节点「人工确认定版」完成后，输入：定版确认、定版版本号",
            "failureHandling": "发布失败 → 明确报错并保留定版，不自动多次重试",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 发布策略版本",
              "sourceTemplate": "策略生成与共建流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_publish",
              "nodeType": "capability_call",
              "executor": "策略发布服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_output",
            "type": "end",
            "title": "输出可消费策略",
            "executor": "策略资产服务",
            "system": "企业AI平台",
            "inputs": [
              "已发布策略版本 vN"
            ],
            "outputs": [
              "策略资产（来源/版本/适用条件/证据/可信度）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "输出失败 → 保留发布记录并告警",
            "versionRef": "@self",
            "description": "流程出口；输出可被其他 Agent 通过策略消费入口读取的策略资产，引用固定版本。",
            "controls": [
              "sb_c_version",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 5,
              "r": 1
            },
            "no": 22,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本必须冻结",
              "来源与追溯链"
            ],
            "precondition": "前置节点「发布策略版本」完成后，输入：已发布策略版本 vN",
            "failureHandling": "输出失败 → 保留发布记录并告警",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sb_pending",
            "type": "agent",
            "title": "识别待确认事项",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "策略草稿",
              "需求与约束",
              "指标结果与历史策略证据"
            ],
            "outputs": [
              "待确认事项清单（事项、建议选项、依据、影响）"
            ],
            "timeout": "60s",
            "retry": "最多 2 次",
            "exception": "待确认事项识别失败 → 明确报错并停止，不跳过确认直接定版",
            "versionRef": "@self",
            "description": "从策略草稿中提取需要用户确认的事项（目标口径、约束条件、数据缺口、风险与假设），形成待确认清单并注明建议选项与依据；未经用户确认的事项不得进入定版。",
            "controls": [
              "sb_c_consensus",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 3,
              "r": 4
            },
            "precondition": "策略草稿已生成，需求、指标与历史策略证据已就绪",
            "no": 23,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "未达成共识不能定版",
              "来源与追溯链"
            ],
            "failureHandling": "待确认事项识别失败 → 明确报错并停止，不跳过确认直接定版",
            "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 识别待确认事项",
              "sourceTemplate": "策略生成与共建流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_pending",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          }
        ],
        "edges": [
          {
            "from": "sb_start",
            "to": "sb_extract",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sb_extract",
            "to": "sb_metric",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sb_metric",
            "to": "sb_kg",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sb_kg",
            "to": "sb_match_history",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sb_match_history",
            "to": "sb_decision",
            "label": "候选与匹配类型",
            "kind": "flow"
          },
          {
            "from": "sb_decision",
            "to": "sb_reuse",
            "label": "唯一匹配",
            "kind": "branch"
          },
          {
            "from": "sb_decision",
            "to": "sb_manual_select",
            "label": "多个匹配",
            "kind": "branch"
          },
          {
            "from": "sb_decision",
            "to": "sb_adjust",
            "label": "部分匹配",
            "kind": "branch"
          },
          {
            "from": "sb_decision",
            "to": "sb_new",
            "label": "无匹配",
            "kind": "branch"
          },
          {
            "from": "sb_reuse",
            "to": "sb_join",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "sb_manual_select",
            "to": "sb_join",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "sb_adjust",
            "to": "sb_join",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "sb_new",
            "to": "sb_join",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "sb_join",
            "to": "sb_draft",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sb_repair",
            "to": "sb_draft",
            "label": "修复稿 vN+1 重新生成草稿",
            "kind": "loop"
          },
          {
            "from": "sb_repair",
            "to": "sb_exit",
            "label": "修复≥2 或循环≥3",
            "kind": "exit"
          },
          {
            "from": "sb_draft",
            "to": "sb_pending",
            "label": "草稿提交确认"
          },
          {
            "from": "sb_pending",
            "to": "sb_consensus_in",
            "label": "提交待确认事项"
          },
          {
            "from": "sb_consensus_in",
            "to": "sb_user_consensus",
            "label": "进入共识"
          },
          {
            "from": "sb_user_consensus",
            "to": "sb_initial",
            "label": "已达成共识"
          },
          {
            "from": "sb_user_consensus",
            "to": "sb_draft",
            "label": "未达成共识 · 退回补充（≤3 轮）"
          },
          {
            "from": "sb_user_consensus",
            "to": "sb_exit",
            "label": "超 3 轮未共识 → 终止"
          },
          {
            "from": "sb_initial",
            "to": "sb_audit",
            "label": "提交审计校验"
          },
          {
            "from": "sb_audit",
            "to": "sb_check",
            "label": "审计 Agent 独立检查"
          },
          {
            "from": "sb_check",
            "to": "sb_repair",
            "label": "是 · 发现问题（未达上限）"
          },
          {
            "from": "sb_check",
            "to": "sb_finalize",
            "label": "否 · 审计通过"
          },
          {
            "from": "sb_finalize",
            "to": "sb_publish",
            "label": "定版确认（写入）"
          },
          {
            "from": "sb_publish",
            "to": "sb_output",
            "label": "发布完成（未启用；可消费）"
          }
        ],
        "controls": [
          {
            "id": "sb_c_loop",
            "name": "最大循环次数",
            "level": "mandatory",
            "rule": "最大循环次数 3 次；审计退回/共识退回均计数，达到上限必须停止。"
          },
          {
            "id": "sb_c_repair",
            "name": "最大修复次数",
            "level": "mandatory",
            "rule": "最大修复次数 2 次；超过后转人工决策，不再自动修复。"
          },
          {
            "id": "sb_c_audit_sep",
            "name": "主 Agent 与审计 Agent 职责分离",
            "level": "mandatory",
            "rule": "审计 Agent 独立检查，只返回意见，不得自行修复或启动流程。"
          },
          {
            "id": "sb_c_consensus",
            "name": "未达成共识不能定版",
            "level": "mandatory",
            "rule": "未达成共识不得进入定版与发布。"
          },
          {
            "id": "sb_c_finalize",
            "name": "写入/定版必须人工确认",
            "level": "mandatory",
            "rule": "定版与发布前必须人工确认，不自动确认。"
          },
          {
            "id": "sb_c_publish_enable",
            "name": "发布与启用分离",
            "level": "mandatory",
            "rule": "发布不等于启用；启用需在策略运行监控流程中单独执行。"
          },
          {
            "id": "sb_c_version",
            "name": "版本必须冻结",
            "level": "mandatory",
            "rule": "已发布版本不可原地修改，子流程与策略资产引用固定版本。"
          },
          {
            "id": "sb_c_contract",
            "name": "输入输出契约门禁",
            "level": "mandatory",
            "rule": "关键节点缺少输入或输出契约时禁止发布。"
          },
          {
            "id": "sb_c_exit",
            "name": "退出条件必须停止",
            "level": "mandatory",
            "rule": "达到最大循环/修复/共识轮次等退出条件后必须停止并记录原因。"
          },
          {
            "id": "sb_c_silent",
            "name": "禁止静默切换",
            "level": "mandatory",
            "rule": "不允许静默切换能力、版本或数据来源；不可用必须明确报错。"
          },
          {
            "id": "sb_c_multi",
            "name": "多策略不得静默任选",
            "level": "mandatory",
            "rule": "多个匹配时必须人工选择，记录选择理由。"
          },
          {
            "id": "sb_c_source_trace",
            "name": "来源与追溯链",
            "rule": "策略生成全过程必须可追溯到输入（需求/指标）、节点、任务与确认记录；草稿、共识、初稿、定版保留版本与来源。",
            "level": "mandatory"
          },
          {
            "id": "sb_c_no_skip_audit",
            "name": "审计未通过必须退回修复",
            "rule": "审计 Agent 未通过时必须退回修复（最多 2 次），不得跳过审计直接定版或发布。",
            "level": "mandatory"
          }
        ],
        "optionalControls": [
          {
            "id": "sb_o_dual",
            "name": "多策略人工选择双人会签",
            "rule": "多个匹配时增加第二责任人会签后才进入策略框架。"
          },
          {
            "id": "sb_o_notify",
            "name": "关键节点状态变更通知",
            "rule": "审计退回、共识完成、发布完成时通知策略负责人。"
          },
          {
            "id": "sb_o_backup",
            "name": "备用审计提供方白名单",
            "rule": "仅允许使用预先登记的备用审计提供方，且必须显式切换并记录。"
          }
        ],
        "contract": {
          "inputs": [
            "策略需求单（需求描述、业务范围）"
          ],
          "outputs": [
            "策略资产（来源/版本/适用条件/证据/可信度）"
          ]
        },
        "usageCount": 42,
        "lastRunStatus": "success",
        "runs": [
          {
            "runId": "run-sb-20261223-01",
            "traceId": "tr-sb-7f3a91",
            "at": "2026-12-23 21:40",
            "trigger": "策略共建页发起",
            "version": "1.0",
            "status": "success",
            "result": "审计退回 1 次后修复通过，已达成共识并发布策略 v2",
            "duration": "8.4s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-sb-20261222-02",
            "traceId": "tr-sb-5c1e04",
            "at": "2026-12-22 16:15",
            "trigger": "自动化任务调度",
            "version": "1.0",
            "status": "warning",
            "result": "达到最大修复次数 2，已终止并转人工决策",
            "duration": "6.2s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-sb-20261221-03",
            "traceId": "tr-sb-2a9b77",
            "at": "2026-12-21 10:05",
            "trigger": "策略共建页发起",
            "version": "1.0",
            "status": "success",
            "result": "唯一匹配，推荐复用历史策略 W40–W43 并发布 v1",
            "duration": "3.1s（模拟）",
            "mode": "演示模拟"
          }
        ],
        "exceptions": [
          {
            "at": "2026-12-22 16:15",
            "nodeId": "sb_exit",
            "node": "达到上限：终止并转人工",
            "code": "MAX_REPAIR_REACHED",
            "desc": "审计连续退回 2 次，达到最大修复次数 2",
            "exitCondition": "修复次数 ≥ 2 或循环次数 ≥ 3",
            "handling": "停止自动修复，记录终止原因并转人工决策",
            "status": "已终止"
          },
          {
            "at": "2026-12-23 21:18",
            "nodeId": "sb_repair",
            "node": "返回主 Agent 修复",
            "code": "AUDIT_FINDINGS",
            "desc": "审计发现建议句缺少 W45 末 200 台量化目标",
            "exitCondition": "循环计数 1 < 3，未触发退出",
            "handling": "主 Agent 生成修复稿 v2 并重新提交审计",
            "status": "已修复"
          },
          {
            "at": "2026-12-23 21:36",
            "nodeId": "sb_user_consensus",
            "node": "用户确认共识",
            "code": "CONSENSUS_REJECTED",
            "desc": "用户否决“延后至 W43 单批启动”待共识项",
            "exitCondition": "共识轮次 1 < 3，未触发退出",
            "handling": "退回补充并开启第 2 轮共识",
            "status": "已闭环"
          }
        ],
        "trace": {
          "traceId": "tr-sb-7f3a91",
          "title": "策略资产 → 需求与证据反向追溯",
          "summary": "从最终策略资产 v2 反向回溯到原始策略需求、指标快照与审计修复记录。",
          "steps": [
            {
              "nodeId": "sb_output",
              "node": "输出策略资产",
              "fact": "输出策略资产 v2（W40–W43 启动、W42–W45 入库、W45 末 200 台）",
              "evidence": "发布记录 pub-v2 · 模板 v1.0"
            },
            {
              "nodeId": "sb_publish",
              "node": "发布策略版本",
              "fact": "定版经人工确认后发布 v2，状态=已发布（未启用）",
              "evidence": "人工确认单 CFM-20261223-01"
            },
            {
              "nodeId": "sb_audit",
              "node": "审计 Agent 独立检查",
              "fact": "复审通过：2 项审计问题均已解决",
              "evidence": "审计回执 AUD-20261223-02 · 审计替身"
            },
            {
              "nodeId": "sb_repair",
              "node": "返回主 Agent 修复",
              "fact": "按审计意见修复建议句并补全周产能约束",
              "evidence": "修复稿差异 v1 → v2"
            },
            {
              "nodeId": "sb_metric",
              "node": "查询已有指标结果",
              "fact": "读取周计划缺口与期末库存指标快照",
              "evidence": "指标快照 supply-promo-v2"
            },
            {
              "nodeId": "sb_extract",
              "node": "提取需求与约束",
              "fact": "原始需求：双十一备料，W45 末备齐 200 台，周产能上限 150 台",
              "evidence": "需求单 REQ-20261223-07"
            }
          ]
        },
        "canvas": {
          "width": 1706,
          "height": 934,
          "nodeW": 228,
          "nodeH": 150
        },
        "layout": {
          "sb_start": {
            "x": 24,
            "y": 24
          },
          "sb_extract": {
            "x": 24,
            "y": 208
          },
          "sb_metric": {
            "x": 24,
            "y": 392
          },
          "sb_kg": {
            "x": 24,
            "y": 576
          },
          "sb_match_history": {
            "x": 310,
            "y": 24
          },
          "sb_decision": {
            "x": 310,
            "y": 208
          },
          "sb_repair": {
            "x": 310,
            "y": 392
          },
          "sb_exit": {
            "x": 310,
            "y": 576
          },
          "sb_reuse": {
            "x": 596,
            "y": 24
          },
          "sb_manual_select": {
            "x": 596,
            "y": 208
          },
          "sb_adjust": {
            "x": 596,
            "y": 392
          },
          "sb_new": {
            "x": 596,
            "y": 576
          },
          "sb_join": {
            "x": 882,
            "y": 24
          },
          "sb_draft": {
            "x": 882,
            "y": 208
          },
          "sb_audit": {
            "x": 882,
            "y": 392
          },
          "sb_check": {
            "x": 882,
            "y": 576
          },
          "sb_consensus_in": {
            "x": 1168,
            "y": 24
          },
          "sb_user_consensus": {
            "x": 1168,
            "y": 208
          },
          "sb_initial": {
            "x": 1168,
            "y": 392
          },
          "sb_finalize": {
            "x": 1168,
            "y": 576
          },
          "sb_publish": {
            "x": 1454,
            "y": 24
          },
          "sb_output": {
            "x": 1454,
            "y": 208
          },
          "sb_pending": {
            "x": 882,
            "y": 760
          }
        },
        "counts": {
          "nodes": 23,
          "edges": 28
        },
        "shortName": "策略生成",
        "categoryKey": "strategy_build",
        "category": "策略生成与共建",
        "tags": [
          "策略全生命周期",
          "主Agent+审计Agent",
          "人工确认定版"
        ],
        "triggerMode": "策略需求单发起 / 指标异常触发（演示）",
        "goal": "从用户需求或指标结果形成策略草稿、共识、初稿与定版策略，发布后进入可消费状态",
        "jumpBack": [
          {
            "toFlowId": "std_strategy_match",
            "toName": "策略匹配与消费流程",
            "nodeId": "sm_start",
            "nodeTitle": "接收消费请求",
            "label": "策略发布后可被消费"
          },
          {
            "toFlowId": "std_strategy_reverse",
            "toName": "策略反向建设流程",
            "nodeId": "sr_start",
            "nodeTitle": "读取已确认策略",
            "label": "共识后缺失资产 → 反向建设"
          },
          {
            "toFlowId": "std_strategy_monitor",
            "toName": "策略运行监控与审计流程",
            "nodeId": "smon_start",
            "nodeTitle": "接收已确认采用的策略",
            "label": "策略启用后进入运行监控"
          }
        ],
        "trunk": [
          "用户需求 / 指标结果",
          "读取数据与历史策略",
          "策略草稿",
          "待确认事项",
          "用户共识",
          "策略初稿",
          "审计校验",
          "人工确认",
          "发布",
          "可消费策略"
        ]
      }
    },
    "nodes": [
      {
        "id": "sb_start",
        "type": "start",
        "title": "接收用户需求 / 指标结果",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "策略需求单（需求描述、业务范围）"
        ],
        "outputs": [
          "策略需求单",
          "请求上下文"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "参数缺失 → 退回请求方",
        "versionRef": "@self",
        "description": "接收用户提出的策略需求或指标异常/结果触发；明确需求方、目标、范围与期望产出。",
        "controls": [
          "sb_c_contract"
        ],
        "position": {
          "c": 0,
          "r": 0
        },
        "no": 1,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "输入输出契约门禁"
        ],
        "precondition": "由用户或上游模块发起（起始节点）",
        "failureHandling": "参数缺失 → 退回请求方",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sb_extract",
        "type": "agent",
        "title": "提取需求与约束",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "策略需求单",
          "请求上下文"
        ],
        "outputs": [
          "结构化需求",
          "约束清单（产能/库存/时间窗）"
        ],
        "timeout": "60s",
        "retry": "最多 2 次（幂等）",
        "exception": "抽取失败 → 转人工补充需求",
        "versionRef": "@self",
        "description": "主 Agent 解析目标、范围与硬约束；证据不足项标注待确认。",
        "controls": [
          "sb_c_loop",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 0,
          "r": 1
        },
        "no": 2,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大循环次数",
          "来源与追溯链"
        ],
        "precondition": "前置节点「接收用户需求 / 指标结果」完成后，输入：策略需求单、请求上下文",
        "failureHandling": "抽取失败 → 转人工补充需求",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 提取需求与约束",
          "sourceTemplate": "策略生成与共建流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_extract",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_metric",
        "type": "metric_query",
        "title": "读取数据：查询已有指标结果",
        "executor": "指标查询服务",
        "system": "企业AI平台",
        "inputs": [
          "结构化需求",
          "指标口径版本"
        ],
        "outputs": [
          "指标结果快照",
          "快照版本号"
        ],
        "timeout": "20s",
        "retry": "2 次（只读）",
        "exception": "指标不可用 → 明确报错并停止",
        "versionRef": "@self",
        "description": "按统一指标口径查询已有结果；无结果返回空集与原因，不伪造。",
        "controls": [
          "sb_c_silent",
          "sb_c_exit"
        ],
        "position": {
          "c": 0,
          "r": 2
        },
        "no": 3,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "禁止静默切换",
          "退出条件必须停止"
        ],
        "precondition": "前置节点「提取需求与约束」完成后，输入：结构化需求、指标口径版本",
        "failureHandling": "指标不可用 → 明确报错并停止",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 读取数据：查询已有指标结果",
          "sourceTemplate": "策略生成与共建流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_metric",
          "nodeType": "metric_query",
          "executor": "指标查询服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_kg",
        "type": "kg_query",
        "title": "读取业务模型与知识图谱",
        "executor": "知识图谱服务",
        "system": "企业AI平台",
        "inputs": [
          "结构化需求",
          "业务对象范围"
        ],
        "outputs": [
          "业务对象关系",
          "指标口径引用"
        ],
        "timeout": "30s",
        "retry": "2 次（只读）",
        "exception": "图谱不可用 → 记录缺口并标明无证据",
        "versionRef": "@self",
        "description": "查询业务对象、关系与口径，供后续匹配和证据引用。",
        "controls": [
          "sb_c_silent"
        ],
        "position": {
          "c": 0,
          "r": 3
        },
        "no": 4,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "禁止静默切换"
        ],
        "precondition": "前置节点「读取数据：查询已有指标结果」完成后，输入：结构化需求、业务对象范围",
        "failureHandling": "图谱不可用 → 记录缺口并标明无证据",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 读取业务模型与知识图谱",
          "sourceTemplate": "策略生成与共建流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_kg",
          "nodeType": "kg_query",
          "executor": "知识图谱服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_match_history",
        "type": "subflow",
        "title": "读取并匹配历史策略",
        "executor": "策略匹配子流程",
        "system": "企业AI平台",
        "inputs": [
          "结构化需求",
          "约束清单",
          "指标结果快照"
        ],
        "outputs": [
          "候选策略列表（含来源/版本/适用条件）",
          "匹配类型"
        ],
        "timeout": "60s",
        "retry": "不重试（由子流程内部受控重试）",
        "exception": "子流程失败 → 明确报错，不静默改用其他版本",
        "versionRef": "std_strategy_match@v1.0",
        "description": "以固定版本 v1.0 调用《策略匹配与消费流程》子流程，只获取候选与匹配类型，不在本节点消费策略。",
        "controls": [
          "sb_c_version",
          "sb_c_silent"
        ],
        "position": {
          "c": 1,
          "r": 0
        },
        "subflowFlowId": "std_strategy_match",
        "subflowVersion": "1.0",
        "no": 5,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本必须冻结",
          "禁止静默切换"
        ],
        "precondition": "前置节点「读取业务模型与知识图谱」完成后，输入：结构化需求、约束清单、指标结果快照",
        "failureHandling": "子流程失败 → 明确报错，不静默改用其他版本",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 读取并匹配历史策略",
          "sourceTemplate": "策略生成与共建流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_match_history",
          "nodeType": "subflow",
          "executor": "策略匹配子流程",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_decision",
        "type": "branch_single",
        "title": "判断匹配结果",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "候选策略列表",
          "匹配类型"
        ],
        "outputs": [
          "匹配分支：唯一/多个/部分/无"
        ],
        "timeout": "5s",
        "retry": "不重试",
        "exception": "匹配类型缺失 → 按无匹配处理并记录原因",
        "versionRef": "@self",
        "description": "单选分支：唯一匹配、多个匹配、部分匹配、无匹配四选一，分支必须显式记录。",
        "controls": [
          "sb_c_multi",
          "sb_c_silent"
        ],
        "position": {
          "c": 1,
          "r": 1
        },
        "no": 6,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "多策略不得静默任选",
          "禁止静默切换"
        ],
        "precondition": "前置节点「读取并匹配历史策略」完成后，输入：候选策略列表、匹配类型",
        "failureHandling": "匹配类型缺失 → 按无匹配处理并记录原因",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sb_repair",
        "type": "retry",
        "title": "返回主 Agent 修复",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "问题清单",
          "当前草稿版本"
        ],
        "outputs": [
          "修复稿 vN+1",
          "修复追溯记录"
        ],
        "timeout": "90s",
        "retry": "最多 2 次（≤ 最大循环 3 次）",
        "exception": "修复次数 ≥ 2 或循环 ≥ 3 → 触发退出条件并终止",
        "versionRef": "@self",
        "description": "审计退回后进入修复；每轮计数 +1，受最大修复次数 2 和最大循环 3 硬约束。",
        "controls": [
          "sb_c_repair",
          "sb_c_loop",
          "sb_c_exit"
        ],
        "position": {
          "c": 1,
          "r": 2
        },
        "no": 7,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大修复次数",
          "最大循环次数",
          "退出条件必须停止",
          "失败处理节点"
        ],
        "precondition": "前置节点「是否发现问题」完成后，输入：问题清单、当前草稿版本",
        "failureHandling": "修复次数 ≥ 2 或循环 ≥ 3 → 触发退出条件并终止",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 返回主 Agent 修复",
          "sourceTemplate": "策略生成与共建流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_repair",
          "nodeType": "retry",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_exit",
        "type": "exception",
        "title": "达到上限：终止并转人工",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "循环计数",
          "修复计数",
          "问题清单"
        ],
        "outputs": [
          "终止记录",
          "人工决策事项"
        ],
        "timeout": "—",
        "retry": "不重试（硬性退出）",
        "exception": "退出条件：修复次数 ≥ 2 或循环次数 ≥ 3 → 立即停止自动流程",
        "versionRef": "@self",
        "description": "达到硬性退出条件立即停止自动流程，记录原因并转人工决策，不继续自动修复。",
        "controls": [
          "sb_c_exit",
          "sb_c_loop"
        ],
        "position": {
          "c": 1,
          "r": 3
        },
        "exitCondition": "修复次数 ≥ 2 或循环次数 ≥ 3",
        "no": 8,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "退出条件必须停止",
          "最大循环次数",
          "失败处理节点"
        ],
        "precondition": "前置节点「返回主 Agent 修复 / 用户确认共识」完成后，输入：循环计数、修复计数、问题清单",
        "failureHandling": "退出条件：修复次数 ≥ 2 或循环次数 ≥ 3 → 立即停止自动流程",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sb_reuse",
        "type": "policy_call",
        "title": "推荐复用",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "唯一候选策略",
          "适用条件校验结果"
        ],
        "outputs": [
          "复用建议（附来源、版本、适用条件）"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "适用条件不满足 → 转调整后共建",
        "versionRef": "@self",
        "description": "唯一匹配也须带出适用条件与版本；不满足条件不得直接复用。",
        "controls": [
          "sb_c_version",
          "sb_c_silent"
        ],
        "position": {
          "c": 2,
          "r": 0
        },
        "no": 9,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本必须冻结",
          "禁止静默切换"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：唯一候选策略、适用条件校验结果",
        "failureHandling": "适用条件不满足 → 转调整后共建",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 推荐复用",
          "sourceTemplate": "策略生成与共建流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_reuse",
          "nodeType": "policy_call",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_manual_select",
        "type": "human_confirm",
        "title": "人工选择",
        "executor": "策略负责人",
        "system": "企业AI平台",
        "inputs": [
          "多个候选策略",
          "各自适用条件/版本/证据"
        ],
        "outputs": [
          "选定的策略版本",
          "选择理由"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "超时未选择 → 挂起等待，不静默任选",
        "versionRef": "@self",
        "description": "多个匹配时列出候选，由人选择；系统不得静默任选。",
        "controls": [
          "sb_c_multi"
        ],
        "position": {
          "c": 2,
          "r": 1
        },
        "no": 10,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "多策略不得静默任选",
          "人工确认节点"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：多个候选策略、各自适用条件/版本/证据",
        "failureHandling": "超时未选择 → 挂起等待，不静默任选",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sb_adjust",
        "type": "agent",
        "title": "调整后共建",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "部分匹配策略",
          "约束清单"
        ],
        "outputs": [
          "调整后的策略框架要素"
        ],
        "timeout": "60s",
        "retry": "最多 2 次",
        "exception": "无法在不突破约束下调整 → 转新建策略",
        "versionRef": "@self",
        "description": "基于部分匹配策略调整，明确列出改动项与依据。",
        "controls": [
          "sb_c_loop"
        ],
        "position": {
          "c": 2,
          "r": 2
        },
        "no": 11,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大循环次数"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：部分匹配策略、约束清单",
        "failureHandling": "无法在不突破约束下调整 → 转新建策略",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 调整后共建",
          "sourceTemplate": "策略生成与共建流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_adjust",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_new",
        "type": "agent",
        "title": "新建策略",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "结构化需求",
          "无匹配说明"
        ],
        "outputs": [
          "新策略框架要素"
        ],
        "timeout": "60s",
        "retry": "最多 2 次",
        "exception": "关键信息不足 → 退回补充需求",
        "versionRef": "@self",
        "description": "无历史策略可复用，生成全新框架；不得假装引用不存在的策略。",
        "controls": [
          "sb_c_loop"
        ],
        "position": {
          "c": 2,
          "r": 3
        },
        "no": 12,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大循环次数"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：结构化需求、无匹配说明",
        "failureHandling": "关键信息不足 → 退回补充需求",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 新建策略",
          "sourceTemplate": "策略生成与共建流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_new",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_join",
        "type": "join",
        "title": "生成策略框架",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "四类匹配分支产出"
        ],
        "outputs": [
          "策略框架（问题/判断/路径/关键因素/风险/小步/待共识项）"
        ],
        "timeout": "60s",
        "retry": "不重试",
        "exception": "分支未汇合或要素缺失 → 停止并定位分支",
        "versionRef": "@self",
        "description": "汇合四类匹配路径；记录实际走的是哪条分支及依据。",
        "controls": [
          "sb_c_contract",
          "sb_c_exit"
        ],
        "position": {
          "c": 3,
          "r": 0
        },
        "no": 13,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "输入输出契约门禁",
          "退出条件必须停止"
        ],
        "precondition": "前置节点「推荐复用 / 人工选择 / 调整后共建 / 新建策略」完成后，输入：四类匹配分支产出",
        "failureHandling": "分支未汇合或要素缺失 → 停止并定位分支",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sb_draft",
        "type": "agent",
        "title": "主 Agent 形成策略草稿",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "策略框架",
          "证据引用清单"
        ],
        "outputs": [
          "策略草稿 vN",
          "草稿修订记录"
        ],
        "timeout": "90s",
        "retry": "最多 2 次（受修复上限约束）",
        "exception": "生成失败 → 记录失败原因并转人工",
        "versionRef": "@self",
        "description": "主 Agent 负责生成/修复草稿；每次修复生成新草稿版本并记录修订说明。",
        "controls": [
          "sb_c_repair",
          "sb_c_version",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 3,
          "r": 1
        },
        "no": 14,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大修复次数",
          "版本必须冻结",
          "来源与追溯链"
        ],
        "precondition": "前置节点「生成策略框架 / 返回主 Agent 修复 / 用户确认共识」完成后，输入：策略框架、证据引用清单",
        "failureHandling": "生成失败 → 记录失败原因并转人工",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 主 Agent 形成策略草稿",
          "sourceTemplate": "策略生成与共建流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_draft",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_audit",
        "type": "agent",
        "title": "审计 Agent 独立检查",
        "executor": "审计 Agent",
        "system": "企业AI平台（审计替身）",
        "inputs": [
          "策略草稿 vN",
          "证据引用清单"
        ],
        "outputs": [
          "审计意见（通过/退回）",
          "问题清单（定位/证据/影响/要求）"
        ],
        "timeout": "90s",
        "retry": "最多 1 次（只读复核）",
        "exception": "审计不可用 → 转人工复核，不默认通过",
        "versionRef": "audit-standin@v1",
        "description": "审计 Agent 与主 Agent 职责分离，只返回独立意见；不得自行修改草稿或启动修复。",
        "controls": [
          "sb_c_audit_sep",
          "sb_c_silent",
          "sb_c_no_skip_audit",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 3,
          "r": 2
        },
        "no": 15,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "主 Agent 与审计 Agent 职责分离",
          "禁止静默切换",
          "审计未通过必须退回修复",
          "来源与追溯链"
        ],
        "precondition": "前置节点「形成策略初稿」完成后，输入：策略草稿 vN、证据引用清单",
        "failureHandling": "审计不可用 → 转人工复核，不默认通过",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 审计 Agent 独立检查",
          "sourceTemplate": "策略生成与共建流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_audit",
          "nodeType": "agent",
          "executor": "审计 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_check",
        "type": "condition",
        "title": "是否发现问题",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "审计意见"
        ],
        "outputs": [
          "是否发现问题",
          "问题数量"
        ],
        "timeout": "5s",
        "retry": "不重试",
        "exception": "意见缺失 → 按退回处理并记录",
        "versionRef": "@self",
        "description": "条件判断：是 → 返回修复（受最大循环/修复次数约束）；否 → 进入共识。",
        "controls": [
          "sb_c_loop",
          "sb_c_exit",
          "sb_c_no_skip_audit"
        ],
        "position": {
          "c": 3,
          "r": 3
        },
        "no": 16,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大循环次数",
          "退出条件必须停止",
          "审计未通过必须退回修复"
        ],
        "precondition": "前置节点「审计 Agent 独立检查」完成后，输入：审计意见",
        "failureHandling": "意见缺失 → 按退回处理并记录",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sb_consensus_in",
        "type": "data_process",
        "title": "进入共识",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "通过审计的策略草稿"
        ],
        "outputs": [
          "共识包（待共识项列表）"
        ],
        "timeout": "20s",
        "retry": "不重试",
        "exception": "草稿未通过审计 → 阻断进入",
        "versionRef": "@self",
        "description": "整理待共识项并开启共识；仅通过审计的草稿可进入。",
        "controls": [
          "sb_c_consensus"
        ],
        "position": {
          "c": 4,
          "r": 0
        },
        "no": 17,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "未达成共识不能定版"
        ],
        "precondition": "前置节点「识别待确认事项」完成后，输入：通过审计的策略草稿",
        "failureHandling": "草稿未通过审计 → 阻断进入",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sb_user_consensus",
        "type": "human_confirm",
        "title": "用户确认共识",
        "executor": "策略负责人",
        "system": "企业AI平台",
        "inputs": [
          "共识包",
          "待共识项"
        ],
        "outputs": [
          "共识结论（已共识/未达成）"
        ],
        "timeout": "人工处理（不计超时，最多 3 轮）",
        "retry": "最多 3 轮共识",
        "exception": "未达成共识 → 退回补充；超过 3 轮 → 终止",
        "versionRef": "@self",
        "description": "用户逐项确认待共识项；未达成共识不能定版；轮次有上限。",
        "controls": [
          "sb_c_consensus",
          "sb_c_exit",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 4,
          "r": 1
        },
        "exitCondition": "超过 3 轮仍未达成共识 → 终止",
        "no": 18,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "未达成共识不能定版",
          "退出条件必须停止",
          "来源与追溯链",
          "人工确认节点"
        ],
        "precondition": "前置节点「进入共识」完成后，输入：共识包、待共识项",
        "failureHandling": "未达成共识 → 退回补充；超过 3 轮 → 终止",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sb_initial",
        "type": "data_process",
        "title": "形成策略初稿",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "已共识策略内容",
          "共识结论"
        ],
        "outputs": [
          "策略初稿（固定版本）"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "共识未完成 → 阻断生成",
        "versionRef": "@self",
        "description": "将已共识内容固化为策略初稿版本，保留共识记录。",
        "controls": [
          "sb_c_consensus",
          "sb_c_version",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 4,
          "r": 2
        },
        "no": 19,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "未达成共识不能定版",
          "版本必须冻结",
          "来源与追溯链"
        ],
        "precondition": "前置节点「用户确认共识」完成后，输入：已共识策略内容、共识结论",
        "failureHandling": "共识未完成 → 阻断生成",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sb_finalize",
        "type": "human_confirm",
        "title": "人工确认定版",
        "executor": "策略负责人",
        "system": "企业AI平台",
        "inputs": [
          "策略初稿",
          "变更摘要"
        ],
        "outputs": [
          "定版确认",
          "定版版本号"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "拒绝定版 → 退回初稿/草稿，不发布",
        "versionRef": "@self",
        "description": "定版是写入动作，必须人工确认；未达成共识不可到达本节点。",
        "controls": [
          "sb_c_finalize",
          "sb_c_consensus",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 4,
          "r": 3
        },
        "no": 20,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "写入/定版必须人工确认",
          "未达成共识不能定版",
          "来源与追溯链",
          "人工确认节点"
        ],
        "precondition": "前置节点「是否发现问题」完成后，输入：策略初稿、变更摘要",
        "failureHandling": "拒绝定版 → 退回初稿/草稿，不发布",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sb_publish",
        "type": "capability_call",
        "title": "发布策略版本",
        "executor": "策略发布服务",
        "system": "企业AI平台",
        "inputs": [
          "定版确认",
          "定版版本号"
        ],
        "outputs": [
          "已发布策略版本 vN",
          "发布记录"
        ],
        "timeout": "30s",
        "retry": "最多 1 次（幂等，按版本号）",
        "exception": "发布失败 → 明确报错并保留定版，不自动多次重试",
        "versionRef": "sup-strategy-publish@v1",
        "description": "发布只改变策略版本状态为“已发布”；发布不等于启用，启用由策略运行监控流程单独执行。",
        "controls": [
          "sb_c_publish_enable",
          "sb_c_version",
          "sb_c_finalize"
        ],
        "position": {
          "c": 5,
          "r": 0
        },
        "no": 21,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "发布与启用分离",
          "版本必须冻结",
          "写入/定版必须人工确认"
        ],
        "precondition": "前置节点「人工确认定版」完成后，输入：定版确认、定版版本号",
        "failureHandling": "发布失败 → 明确报错并保留定版，不自动多次重试",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 发布策略版本",
          "sourceTemplate": "策略生成与共建流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_publish",
          "nodeType": "capability_call",
          "executor": "策略发布服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_output",
        "type": "end",
        "title": "输出可消费策略",
        "executor": "策略资产服务",
        "system": "企业AI平台",
        "inputs": [
          "已发布策略版本 vN"
        ],
        "outputs": [
          "策略资产（来源/版本/适用条件/证据/可信度）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "输出失败 → 保留发布记录并告警",
        "versionRef": "@self",
        "description": "流程出口；输出可被其他 Agent 通过策略消费入口读取的策略资产，引用固定版本。",
        "controls": [
          "sb_c_version",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 5,
          "r": 1
        },
        "no": 22,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本必须冻结",
          "来源与追溯链"
        ],
        "precondition": "前置节点「发布策略版本」完成后，输入：已发布策略版本 vN",
        "failureHandling": "输出失败 → 保留发布记录并告警",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sb_pending",
        "type": "agent",
        "title": "识别待确认事项",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "策略草稿",
          "需求与约束",
          "指标结果与历史策略证据"
        ],
        "outputs": [
          "待确认事项清单（事项、建议选项、依据、影响）"
        ],
        "timeout": "60s",
        "retry": "最多 2 次",
        "exception": "待确认事项识别失败 → 明确报错并停止，不跳过确认直接定版",
        "versionRef": "@self",
        "description": "从策略草稿中提取需要用户确认的事项（目标口径、约束条件、数据缺口、风险与假设），形成待确认清单并注明建议选项与依据；未经用户确认的事项不得进入定版。",
        "controls": [
          "sb_c_consensus",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 3,
          "r": 4
        },
        "precondition": "策略草稿已生成，需求、指标与历史策略证据已就绪",
        "no": 23,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "未达成共识不能定版",
          "来源与追溯链"
        ],
        "failureHandling": "待确认事项识别失败 → 明确报错并停止，不跳过确认直接定版",
        "sourceLabel": "系统预设 · 策略生成与共建流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 识别待确认事项",
          "sourceTemplate": "策略生成与共建流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_pending",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      }
    ],
    "edges": [
      {
        "from": "sb_start",
        "to": "sb_extract",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sb_extract",
        "to": "sb_metric",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sb_metric",
        "to": "sb_kg",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sb_kg",
        "to": "sb_match_history",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sb_match_history",
        "to": "sb_decision",
        "label": "候选与匹配类型",
        "kind": "flow"
      },
      {
        "from": "sb_decision",
        "to": "sb_reuse",
        "label": "唯一匹配",
        "kind": "branch"
      },
      {
        "from": "sb_decision",
        "to": "sb_manual_select",
        "label": "多个匹配",
        "kind": "branch"
      },
      {
        "from": "sb_decision",
        "to": "sb_adjust",
        "label": "部分匹配",
        "kind": "branch"
      },
      {
        "from": "sb_decision",
        "to": "sb_new",
        "label": "无匹配",
        "kind": "branch"
      },
      {
        "from": "sb_reuse",
        "to": "sb_join",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "sb_manual_select",
        "to": "sb_join",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "sb_adjust",
        "to": "sb_join",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "sb_new",
        "to": "sb_join",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "sb_join",
        "to": "sb_draft",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sb_repair",
        "to": "sb_draft",
        "label": "修复稿 vN+1 重新生成草稿",
        "kind": "loop"
      },
      {
        "from": "sb_repair",
        "to": "sb_exit",
        "label": "修复≥2 或循环≥3",
        "kind": "exit"
      },
      {
        "from": "sb_draft",
        "to": "sb_pending",
        "label": "草稿提交确认"
      },
      {
        "from": "sb_pending",
        "to": "sb_consensus_in",
        "label": "提交待确认事项"
      },
      {
        "from": "sb_consensus_in",
        "to": "sb_user_consensus",
        "label": "进入共识"
      },
      {
        "from": "sb_user_consensus",
        "to": "sb_initial",
        "label": "已达成共识"
      },
      {
        "from": "sb_user_consensus",
        "to": "sb_draft",
        "label": "未达成共识 · 退回补充（≤3 轮）"
      },
      {
        "from": "sb_user_consensus",
        "to": "sb_exit",
        "label": "超 3 轮未共识 → 终止"
      },
      {
        "from": "sb_initial",
        "to": "sb_audit",
        "label": "提交审计校验"
      },
      {
        "from": "sb_audit",
        "to": "sb_check",
        "label": "审计 Agent 独立检查"
      },
      {
        "from": "sb_check",
        "to": "sb_repair",
        "label": "是 · 发现问题（未达上限）"
      },
      {
        "from": "sb_check",
        "to": "sb_finalize",
        "label": "否 · 审计通过"
      },
      {
        "from": "sb_finalize",
        "to": "sb_publish",
        "label": "定版确认（写入）"
      },
      {
        "from": "sb_publish",
        "to": "sb_output",
        "label": "发布完成（未启用；可消费）"
      }
    ],
    "controls": [
      {
        "id": "sb_c_loop",
        "name": "最大循环次数",
        "level": "mandatory",
        "rule": "最大循环次数 3 次；审计退回/共识退回均计数，达到上限必须停止。"
      },
      {
        "id": "sb_c_repair",
        "name": "最大修复次数",
        "level": "mandatory",
        "rule": "最大修复次数 2 次；超过后转人工决策，不再自动修复。"
      },
      {
        "id": "sb_c_audit_sep",
        "name": "主 Agent 与审计 Agent 职责分离",
        "level": "mandatory",
        "rule": "审计 Agent 独立检查，只返回意见，不得自行修复或启动流程。"
      },
      {
        "id": "sb_c_consensus",
        "name": "未达成共识不能定版",
        "level": "mandatory",
        "rule": "未达成共识不得进入定版与发布。"
      },
      {
        "id": "sb_c_finalize",
        "name": "写入/定版必须人工确认",
        "level": "mandatory",
        "rule": "定版与发布前必须人工确认，不自动确认。"
      },
      {
        "id": "sb_c_publish_enable",
        "name": "发布与启用分离",
        "level": "mandatory",
        "rule": "发布不等于启用；启用需在策略运行监控流程中单独执行。"
      },
      {
        "id": "sb_c_version",
        "name": "版本必须冻结",
        "level": "mandatory",
        "rule": "已发布版本不可原地修改，子流程与策略资产引用固定版本。"
      },
      {
        "id": "sb_c_contract",
        "name": "输入输出契约门禁",
        "level": "mandatory",
        "rule": "关键节点缺少输入或输出契约时禁止发布。"
      },
      {
        "id": "sb_c_exit",
        "name": "退出条件必须停止",
        "level": "mandatory",
        "rule": "达到最大循环/修复/共识轮次等退出条件后必须停止并记录原因。"
      },
      {
        "id": "sb_c_silent",
        "name": "禁止静默切换",
        "level": "mandatory",
        "rule": "不允许静默切换能力、版本或数据来源；不可用必须明确报错。"
      },
      {
        "id": "sb_c_multi",
        "name": "多策略不得静默任选",
        "level": "mandatory",
        "rule": "多个匹配时必须人工选择，记录选择理由。"
      },
      {
        "id": "sb_c_source_trace",
        "name": "来源与追溯链",
        "rule": "策略生成全过程必须可追溯到输入（需求/指标）、节点、任务与确认记录；草稿、共识、初稿、定版保留版本与来源。",
        "level": "mandatory"
      },
      {
        "id": "sb_c_no_skip_audit",
        "name": "审计未通过必须退回修复",
        "rule": "审计 Agent 未通过时必须退回修复（最多 2 次），不得跳过审计直接定版或发布。",
        "level": "mandatory"
      }
    ],
    "optionalControls": [
      {
        "id": "sb_o_dual",
        "name": "多策略人工选择双人会签",
        "rule": "多个匹配时增加第二责任人会签后才进入策略框架。"
      },
      {
        "id": "sb_o_notify",
        "name": "关键节点状态变更通知",
        "rule": "审计退回、共识完成、发布完成时通知策略负责人。"
      },
      {
        "id": "sb_o_backup",
        "name": "备用审计提供方白名单",
        "rule": "仅允许使用预先登记的备用审计提供方，且必须显式切换并记录。"
      }
    ],
    "canvas": {
      "width": 1706,
      "height": 934,
      "nodeW": 228,
      "nodeH": 150
    },
    "layout": {
      "sb_start": {
        "x": 24,
        "y": 24
      },
      "sb_extract": {
        "x": 24,
        "y": 208
      },
      "sb_metric": {
        "x": 24,
        "y": 392
      },
      "sb_kg": {
        "x": 24,
        "y": 576
      },
      "sb_match_history": {
        "x": 310,
        "y": 24
      },
      "sb_decision": {
        "x": 310,
        "y": 208
      },
      "sb_repair": {
        "x": 310,
        "y": 392
      },
      "sb_exit": {
        "x": 310,
        "y": 576
      },
      "sb_reuse": {
        "x": 596,
        "y": 24
      },
      "sb_manual_select": {
        "x": 596,
        "y": 208
      },
      "sb_adjust": {
        "x": 596,
        "y": 392
      },
      "sb_new": {
        "x": 596,
        "y": 576
      },
      "sb_join": {
        "x": 882,
        "y": 24
      },
      "sb_draft": {
        "x": 882,
        "y": 208
      },
      "sb_audit": {
        "x": 882,
        "y": 392
      },
      "sb_check": {
        "x": 882,
        "y": 576
      },
      "sb_consensus_in": {
        "x": 1168,
        "y": 24
      },
      "sb_user_consensus": {
        "x": 1168,
        "y": 208
      },
      "sb_initial": {
        "x": 1168,
        "y": 392
      },
      "sb_finalize": {
        "x": 1168,
        "y": 576
      },
      "sb_publish": {
        "x": 1454,
        "y": 24
      },
      "sb_output": {
        "x": 1454,
        "y": 208
      },
      "sb_pending": {
        "x": 882,
        "y": 760
      }
    },
    "counts": {
      "nodes": 23,
      "edges": 28
    }
  },
  "std_strategy_reverse": {
    "flowId": "std_strategy_reverse",
    "templateKey": "strategy_reverse",
    "name": "策略反向建设流程",
    "shortName": "反向建设",
    "categoryKey": "strategy_reverse",
    "category": "策略反向建设",
    "description": "在策略已经形成用户共识后，检查策略依赖的数据对象、业务对象、指标模型、业务模型和知识图谱，识别缺失资产，生成缺失资产清单与五类分项提示词文档（一次性产物、可下载），经用户确认建设清单后按自动建设或人工建设补齐资产，校验资产完整性并返回策略继续定版或消费。",
    "goal": "补齐策略依赖的五类数据资产，资产可追溯、缺口透明，并返回策略继续定版或消费",
    "triggerMode": "策略共识完成后由用户发起（演示）",
    "tags": [
      "策略全生命周期",
      "资产反向建设",
      "一次性提示词文档"
    ],
    "trunk": [
      "已确认策略",
      "检查依赖资产",
      "生成缺失资产清单",
      "生成五类提示词文档",
      "用户确认清单",
      "自动建设或人工建设",
      "完整性校验",
      "返回定版或策略消费"
    ],
    "templateType": "system_preset",
    "systemPreset": true,
    "source": "系统内置",
    "owner": "系统",
    "ownerLabel": "系统",
    "lastModifiedBy": "系统",
    "createdAt": "2026-12-20 09:40",
    "updatedAt": "2026-12-20 09:40",
    "version": "1.0",
    "status": "published",
    "publishedVersion": "1.0",
    "draftVersion": null,
    "disabledVersion": null,
    "derivedFrom": null,
    "enabledOptionalControls": [],
    "contract": {
      "inputs": [
        "已确认策略（共识版本，固定版本号）"
      ],
      "outputs": [
        "资产完整性校验结果",
        "五类资产建设记录与追溯链",
        "返回策略定版/消费控制"
      ]
    },
    "versions": [
      {
        "version": "1.0",
        "status": "published",
        "publishedAt": "2026-12-20 09:40",
        "note": "系统标准模板首次发布",
        "modifiedBy": "系统"
      }
    ],
    "promptDoc": {
      "title": "分项提示词文档（一次性产物）",
      "notice": "本文档仅在本次执行（生成/运行模板）时于页面内存中生成：不写入数据库、不保存到浏览器存储；可下载保存；刷新页面或重新打开后不默认保留，重新执行模板即可再次生成。",
      "categories": [
        {
          "key": "biz_model",
          "name": "业务模型提示词",
          "target": "业务模型",
          "content": "你是制造企业业务建模助手。请基于已确认策略「{{策略名称}} v{{策略版本}}」与缺失资产「{{缺失资产}}」，给出业务模型补充建议：\n1) 业务过程、参与角色、对象关系与约束；\n2) 与策略引用字段的对应关系；\n3) 来源、版本与证据；\n4) 仅输出草稿建议，不直接覆盖已发布模型。"
        },
        {
          "key": "biz_object",
          "name": "业务对象提示词",
          "target": "业务对象",
          "content": "请基于策略「{{策略名称}} v{{策略版本}}」与缺失资产「{{缺失资产}}」，设计业务对象（字段、主键、关系、状态、校验规则）：\n1) 字段与策略输入/输出一一对应；\n2) 标注数据来源与口径；\n3) 说明与现有业务对象的复用关系；\n4) 仅输出建设建议草稿。"
        },
        {
          "key": "data_object",
          "name": "数据对象提示词",
          "target": "数据对象",
          "content": "请为缺失的数据对象「{{缺失资产}}」生成建设建议：\n1) 数据来源表/接口、字段映射与主键；\n2) 粒度、频率与时间范围；\n3) 与业务对象/指标模型的引用关系；\n4) 数据质量校验与缺口说明；\n5) 仅输出建议草稿，不写入数据库。"
        },
        {
          "key": "metric_model",
          "name": "指标模型提示词",
          "target": "指标模型",
          "content": "请为缺失的指标模型「{{缺失资产}}」生成建设建议：\n1) 指标名称、业务口径、计算公式；\n2) 维度、粒度、单位与数据来源；\n3) 与策略约束/目标阈值的对应关系；\n4) 缺失口径时明确标注待确认，不臆造；\n5) 仅输出建议草稿。"
        },
        {
          "key": "kg_prompt",
          "name": "知识图谱提示词",
          "target": "知识图谱",
          "content": "请为缺失的知识图谱部分「{{缺失资产}}」生成建设建议：\n1) 实体、关系与属性定义；\n2) 与业务对象、策略证据的关联；\n3) 每条事实的来源与证据链；\n4) 不确定事实标注待确认；\n5) 仅输出建议草稿。"
        }
      ]
    },
    "matchAttrs": null,
    "matchResults": null,
    "matchResultsNote": null,
    "feedbackSources": null,
    "states": null,
    "statesNote": null,
    "hardExits": null,
    "jumpBack": [
      {
        "toFlowId": "std_strategy_build",
        "toName": "策略生成与共建流程",
        "nodeId": "sb_finalize",
        "nodeTitle": "人工确认定版",
        "label": "资产补齐后返回策略定版"
      },
      {
        "toFlowId": "std_strategy_match",
        "toName": "策略匹配与消费流程",
        "nodeId": "sm_consume",
        "nodeTitle": "调用策略消费流程",
        "label": "资产补齐后返回策略消费"
      }
    ],
    "usageCount": 19,
    "lastRunStatus": "warning",
    "runs": [
      {
        "runId": "run-sr-20261223-01",
        "traceId": "tr-sr-9c3a71",
        "at": "2026-12-23 17:30",
        "trigger": "策略负责人发起（策略共识后）",
        "version": "1.0",
        "status": "warning",
        "result": "生成缺失资产清单与 5 类分项提示词文档；用户确认后人工建设 4 类、指标模型缺 1 项口径，校验未通过已停止并指出缺口",
        "duration": "12.6s（模拟）",
        "mode": "演示模拟"
      },
      {
        "runId": "run-sr-20261222-02",
        "traceId": "tr-sr-4b2e10",
        "at": "2026-12-22 11:05",
        "trigger": "策略负责人发起（策略共识后）",
        "version": "1.0",
        "status": "success",
        "result": "用户确认清单后自动建设四类资产，校验通过并返回策略继续定版",
        "duration": "18.3s（模拟）",
        "mode": "演示模拟"
      }
    ],
    "exceptions": [
      {
        "at": "2026-12-23 17:30",
        "nodeId": "sr_verify_cond",
        "node": "资产完整性是否通过？",
        "code": "ASSET_CONTRACT_MISSING",
        "desc": "“供应商交付能力评分”指标模型缺少权重口径，资产完整性校验不通过",
        "exitCondition": "资产完整性不通过 → 停止并明确指出缺口",
        "handling": "停止并列出缺口清单，回到提示词文档与确认后补齐",
        "status": "待修订"
      },
      {
        "at": "2026-12-22 15:10",
        "nodeId": "sr_build_fail",
        "node": "自动建设失败处理（不伪装成功）",
        "code": "AUTO_BUILD_FAILED",
        "desc": "知识图谱实体去重冲突，自动建设失败 1 项",
        "exitCondition": "自动建设失败 → 不写成功，转人工核实",
        "handling": "标记失败并列出失败项，转人工建设指引补建",
        "status": "已转人工"
      }
    ],
    "trace": {
      "traceId": "tr-sr-9c3a71",
      "title": "可执行策略 → 缺失资产清单、提示词文档与建设记录反向追溯",
      "summary": "从返回的策略/资产校验结果反查五类资产建设建议、用户确认记录、提示词文档生成记录与缺失资产清单。",
      "steps": [
        {
          "nodeId": "sr_return",
          "node": "返回定版或策略消费",
          "fact": "资产完整性校验通过后返回策略生成与共建定版节点",
          "evidence": "返回记录 ret-20261223-02 · 演示"
        },
        {
          "nodeId": "sr_verify",
          "node": "完整性校验",
          "fact": "五类资产中 4 类通过、1 项指标模型缺口径待补充",
          "evidence": "校验报告 chk-20261223-04"
        },
        {
          "nodeId": "sr_build_metric",
          "node": "创建或补充指标模型",
          "fact": "按指标模型提示词生成“供应商交付能力评分”草稿",
          "evidence": "建设记录 bld-20261223-metric-02 · 来源提示词文档"
        },
        {
          "nodeId": "sr_user_confirm",
          "node": "用户确认清单",
          "fact": "用户确认缺失资产清单后进入建设",
          "evidence": "确认单 CFM-SR-20261223-01"
        },
        {
          "nodeId": "sr_prompt_doc",
          "node": "生成五类提示词文档（一次性）",
          "fact": "生成 5 类分项提示词文档（一次性产物，未落库）",
          "evidence": "文档编号 pd-20261223-01（页面内存生成，可下载）"
        },
        {
          "nodeId": "sr_check_dep",
          "node": "检查策略依赖资产",
          "fact": "检查出缺失数据对象 1 项、指标模型 1 项、图谱实体 2 项",
          "evidence": "检查记录 dep-20261223-01"
        }
      ]
    },
    "defs": {
      "1.0": {
        "flowId": "std_strategy_reverse",
        "templateKey": "strategy_reverse",
        "shortName": "反向建设",
        "categoryKey": "strategy_reverse",
        "category": "策略反向建设",
        "name": "策略反向建设流程",
        "purpose": "在策略已经形成用户共识后，检查策略依赖的数据对象、业务对象、指标模型、业务模型和知识图谱，识别缺失资产，生成缺失资产清单与五类分项提示词文档（一次性产物、可下载），经用户确认建设清单后按自动建设或人工建设补齐资产，校验资产完整性并返回策略继续定版或消费。",
        "goal": "补齐策略依赖的五类数据资产，资产可追溯、缺口透明，并返回策略继续定版或消费",
        "triggerMode": "策略共识完成后由用户发起（演示）",
        "tags": [
          "策略全生命周期",
          "资产反向建设",
          "一次性提示词文档"
        ],
        "nodes": [
          {
            "id": "sr_start",
            "type": "start",
            "title": "读取已确认策略",
            "executor": "策略负责人",
            "system": "企业AI平台",
            "inputs": [
              "已确认策略（共识版本）",
              "策略范围"
            ],
            "outputs": [
              "固定策略版本与资产依赖请求"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "策略未共识或版本不可用 → 阻断并明确报错",
            "versionRef": "@self",
            "description": "仅接收已完成用户共识的策略版本（固定版本）；未共识策略不进入反向建设流程。",
            "controls": [
              "sr_c_contract",
              "sr_c_trace_chain"
            ],
            "position": {
              "c": 0,
              "r": 0
            },
            "no": 1,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "输入输出契约门禁",
              "资产建设来源与追溯链"
            ],
            "precondition": "由用户或上游模块发起（起始节点）",
            "failureHandling": "策略未共识或版本不可用 → 阻断并明确报错",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_check_dep",
            "type": "agent",
            "title": "检查策略依赖资产",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "固定策略版本",
              "策略字段与证据需求"
            ],
            "outputs": [
              "五类资产检查结果（数据对象/业务对象/指标模型/业务模型/知识图谱）"
            ],
            "timeout": "90s",
            "retry": "最多 2 次（幂等）",
            "exception": "检查失败 → 记录原因并停止，不猜测资产是否存在",
            "versionRef": "@self",
            "description": "检查策略依赖的数据对象、业务对象、指标模型、业务模型和知识图谱，逐类给出已具备/缺失/部分缺失。",
            "controls": [
              "sr_c_trace_chain",
              "sr_c_silent"
            ],
            "position": {
              "c": 1,
              "r": 0
            },
            "no": 2,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链",
              "禁止静默切换"
            ],
            "precondition": "前置节点「读取已确认策略」完成后，输入：固定策略版本、策略字段与证据需求",
            "failureHandling": "检查失败 → 记录原因并停止，不猜测资产是否存在",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 检查策略依赖资产",
              "sourceTemplate": "策略反向建设流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_check_dep",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_gap_list",
            "type": "data_process",
            "title": "生成缺失资产清单",
            "executor": "资产盘点服务",
            "system": "企业AI平台",
            "inputs": [
              "五类资产检查结果"
            ],
            "outputs": [
              "缺失资产清单（数据对象/业务对象/指标模型/业务模型/知识图谱）"
            ],
            "timeout": "15s",
            "retry": "不重试",
            "exception": "清单生成失败 → 明确报错并停止",
            "versionRef": "@self",
            "description": "汇总五类检查结果，形成缺失资产清单（分类、缺口说明、影响、建议建设方式）。",
            "controls": [
              "sr_c_stop_on_gap",
              "sr_c_trace_chain"
            ],
            "position": {
              "c": 2,
              "r": 0
            },
            "no": 3,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "缺失关键资产必须停止并指出缺口",
              "资产建设来源与追溯链"
            ],
            "precondition": "前置节点「检查策略依赖资产」完成后，输入：五类资产检查结果",
            "failureHandling": "清单生成失败 → 明确报错并停止",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_gap_cond",
            "type": "condition",
            "title": "是否存在缺失资产？",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单"
            ],
            "outputs": [
              "存在缺失 / 五类均具备"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "无法判定 → 按存在缺失处理并要求人工确认",
            "versionRef": "@self",
            "description": "五类资产均已具备时跳过建设直接校验；存在缺失（含关键资产缺失）时生成提示词文档，由人工确认清单；关键缺口必须在清单中明确标出。",
            "controls": [
              "sr_c_stop_on_gap"
            ],
            "position": {
              "c": 3,
              "r": 0
            },
            "no": 4,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "缺失关键资产必须停止并指出缺口"
            ],
            "precondition": "前置节点「生成缺失资产清单」完成后，输入：缺失资产清单",
            "failureHandling": "无法判定 → 按存在缺失处理并要求人工确认",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_prompt_doc",
            "type": "agent",
            "title": "生成五类提示词文档（一次性）",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单",
              "策略字段与证据需求"
            ],
            "outputs": [
              "分项提示词文档（5 类，一次性产物，可下载）"
            ],
            "timeout": "60s",
            "retry": "不重试",
            "exception": "生成失败 → 明确报错，不生成空白文档",
            "versionRef": "@self",
            "description": "按五类资产分别生成提示词文档（业务模型/业务对象/数据对象/指标模型/知识图谱提示词），一次性产物，可下载、不落库。",
            "controls": [
              "sr_c_prompt_once",
              "sr_c_trace_chain"
            ],
            "position": {
              "c": 4,
              "r": 0
            },
            "no": 5,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "分项提示词文档为一次性产物",
              "资产建设来源与追溯链"
            ],
            "precondition": "前置节点「是否存在缺失资产？ / 停止并明确指出缺口」完成后，输入：缺失资产清单、策略字段与证据需求",
            "failureHandling": "生成失败 → 明确报错，不生成空白文档",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 生成五类提示词文档（一次性）",
              "sourceTemplate": "策略反向建设流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_prompt_doc",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_user_confirm",
            "type": "human_confirm",
            "title": "用户确认清单",
            "executor": "用户（策略负责人）",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单",
              "分项提示词文档"
            ],
            "outputs": [
              "建设清单确认记录"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "用户不确认 → 停在清单阶段，不做任何建设",
            "versionRef": "@self",
            "description": "用户查看缺失资产清单与分项提示词文档后确认是否开始建设；未确认不得进入建设。",
            "controls": [
              "sr_c_confirm_before_build"
            ],
            "position": {
              "c": 5,
              "r": 0
            },
            "exitCondition": "用户未确认建设清单 → 不得开始建设",
            "no": 6,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "用户未确认建设清单不得开始建设",
              "人工确认节点"
            ],
            "precondition": "前置节点「生成五类提示词文档（一次性）」完成后，输入：缺失资产清单、分项提示词文档",
            "failureHandling": "用户不确认 → 停在清单阶段，不做任何建设",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_mode",
            "type": "branch_single",
            "title": "自动建设或人工建设",
            "executor": "用户（策略负责人）",
            "system": "企业AI平台",
            "inputs": [
              "建设清单确认记录",
              "分项提示词文档"
            ],
            "outputs": [
              "建设方式（自动建设 / 人工建设）"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "未选择 → 保持等待，不默认自动建设",
            "versionRef": "@self",
            "description": "用户选择建设方式：自动建设（按五类提示词由 Agent 生成建议草稿）或人工建设（下载提示词文档线下完成后回填）。",
            "controls": [
              "sr_c_silent"
            ],
            "position": {
              "c": 6,
              "r": 0
            },
            "no": 7,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "禁止静默切换",
              "人工确认节点"
            ],
            "precondition": "前置节点「用户确认清单」完成后，输入：建设清单确认记录、分项提示词文档",
            "failureHandling": "未选择 → 保持等待，不默认自动建设",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_build_model",
            "type": "agent",
            "title": "创建或补充业务模型",
            "executor": "主 Agent（自动建设）",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单（业务模型）",
              "业务模型提示词"
            ],
            "outputs": [
              "业务模型建设结果（草稿）"
            ],
            "timeout": "120s",
            "retry": "最多 2 次",
            "exception": "建设失败 → 标记失败并列出失败项，不写成功",
            "versionRef": "@self",
            "description": "按「业务模型提示词」生成或补充业务模型建议草稿，记录来源与追溯链。",
            "controls": [
              "sr_c_trace_chain",
              "sr_c_silent",
              "sr_c_no_fake_success"
            ],
            "position": {
              "c": 7,
              "r": 0
            },
            "no": 8,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链",
              "禁止静默切换",
              "自动建设失败不得伪装成功"
            ],
            "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（业务模型）、业务模型提示词",
            "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 创建或补充业务模型",
              "sourceTemplate": "策略反向建设流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_build_model",
              "nodeType": "agent",
              "executor": "主 Agent（自动建设）",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_build_data",
            "type": "agent",
            "title": "创建或补充数据对象",
            "executor": "主 Agent（自动建设）",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单（数据对象）",
              "数据对象提示词"
            ],
            "outputs": [
              "数据对象建设结果（草稿）"
            ],
            "timeout": "120s",
            "retry": "最多 2 次",
            "exception": "建设失败 → 标记失败并列出失败项，不写成功",
            "versionRef": "@self",
            "description": "按「数据对象提示词」生成或补充数据对象建议草稿，记录来源与追溯链。",
            "controls": [
              "sr_c_trace_chain",
              "sr_c_silent",
              "sr_c_no_fake_success"
            ],
            "position": {
              "c": 7,
              "r": 1
            },
            "no": 9,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链",
              "禁止静默切换",
              "自动建设失败不得伪装成功"
            ],
            "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（数据对象）、数据对象提示词",
            "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 创建或补充数据对象",
              "sourceTemplate": "策略反向建设流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_build_data",
              "nodeType": "agent",
              "executor": "主 Agent（自动建设）",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_build_metric",
            "type": "agent",
            "title": "创建或补充指标模型",
            "executor": "主 Agent（自动建设）",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单（指标模型）",
              "指标模型提示词"
            ],
            "outputs": [
              "指标模型建设结果（草稿）"
            ],
            "timeout": "120s",
            "retry": "最多 2 次",
            "exception": "建设失败 → 标记失败并列出失败项，不写成功",
            "versionRef": "@self",
            "description": "按「指标模型提示词」生成或补充指标模型建议草稿（口径、维度、公式），记录来源与追溯链。",
            "controls": [
              "sr_c_trace_chain",
              "sr_c_silent",
              "sr_c_no_fake_success"
            ],
            "position": {
              "c": 7,
              "r": 2
            },
            "no": 10,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链",
              "禁止静默切换",
              "自动建设失败不得伪装成功"
            ],
            "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（指标模型）、指标模型提示词",
            "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 创建或补充指标模型",
              "sourceTemplate": "策略反向建设流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_build_metric",
              "nodeType": "agent",
              "executor": "主 Agent（自动建设）",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_build_kg",
            "type": "agent",
            "title": "创建或补充知识图谱",
            "executor": "主 Agent（自动建设）",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单（知识图谱）",
              "知识图谱提示词"
            ],
            "outputs": [
              "知识图谱建设结果（草稿）"
            ],
            "timeout": "120s",
            "retry": "最多 2 次",
            "exception": "建设失败 → 标记失败并列出失败项，不写成功",
            "versionRef": "@self",
            "description": "按「知识图谱提示词」生成或补充实体、关系与证据建议草稿，记录来源与追溯链。",
            "controls": [
              "sr_c_trace_chain",
              "sr_c_silent",
              "sr_c_no_fake_success"
            ],
            "position": {
              "c": 7,
              "r": 3
            },
            "no": 11,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链",
              "禁止静默切换",
              "自动建设失败不得伪装成功"
            ],
            "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（知识图谱）、知识图谱提示词",
            "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 创建或补充知识图谱",
              "sourceTemplate": "策略反向建设流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_build_kg",
              "nodeType": "agent",
              "executor": "主 Agent（自动建设）",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_manual_guide",
            "type": "human_task",
            "title": "人工建设指引",
            "executor": "用户 / 资产责任人",
            "system": "企业AI平台",
            "inputs": [
              "建设清单确认记录",
              "分项提示词文档"
            ],
            "outputs": [
              "人工建设结果与回填记录"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "人工未完成 → 保持待处理，不视为已完成",
            "versionRef": "@self",
            "description": "人工方式：下载五类提示词文档，线下完成后回填资产；自动建设失败时也转此节点人工核实与补建。",
            "controls": [
              "sr_c_trace_chain"
            ],
            "position": {
              "c": 7,
              "r": 4
            },
            "no": 12,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链",
              "人工确认节点"
            ],
            "precondition": "前置节点「自动建设或人工建设 / 自动建设失败处理（不伪装成功）」完成后，输入：建设清单确认记录、分项提示词文档",
            "failureHandling": "人工未完成 → 保持待处理，不视为已完成",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 人工建设指引",
              "sourceTemplate": "策略反向建设流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_manual_guide",
              "nodeType": "human_task",
              "executor": "用户 / 资产责任人",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_build_join",
            "type": "join",
            "title": "汇合建设结果",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "四类自动建设结果",
              "人工建设结果"
            ],
            "outputs": [
              "建设结果汇总"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "汇合缺失 → 记录缺口并转校验",
            "versionRef": "@self",
            "description": "汇合自动建设四类结果与人工建设结果，统一进入校验。",
            "controls": [
              "sr_c_contract"
            ],
            "position": {
              "c": 8,
              "r": 2
            },
            "no": 13,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "输入输出契约门禁"
            ],
            "precondition": "前置节点「创建或补充业务模型 / 创建或补充数据对象 / 创建或补充指标模型 / 创建或补充知识图谱 / 人工建设指引」完成后，输入：四类自动建设结果、人工建设结果",
            "failureHandling": "汇合缺失 → 记录缺口并转校验",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_check_result",
            "type": "condition",
            "title": "自动建设结果是否全部成功？",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "建设结果汇总"
            ],
            "outputs": [
              "全部成功 / 存在失败项"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "无法判定 → 按存在失败项处理",
            "versionRef": "@self",
            "description": "校验自动建设返回状态；存在失败项时不进入资产完整性校验，转入失败处理。",
            "controls": [
              "sr_c_no_fake_success"
            ],
            "position": {
              "c": 8,
              "r": 1
            },
            "no": 14,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "自动建设失败不得伪装成功"
            ],
            "precondition": "前置节点「汇合建设结果」完成后，输入：建设结果汇总",
            "failureHandling": "无法判定 → 按存在失败项处理",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_build_fail",
            "type": "exception",
            "title": "自动建设失败处理（不伪装成功）",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "失败项列表与原因"
            ],
            "outputs": [
              "失败记录与人工处理指引"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "失败信息缺失 → 标记结果未知并告警",
            "versionRef": "@self",
            "description": "明确列出失败项与原因，转人工核实与补建；不得写成功，不得静默跳过。",
            "controls": [
              "sr_c_no_fake_success",
              "sr_c_trace_chain"
            ],
            "position": {
              "c": 9,
              "r": 3
            },
            "exitCondition": "自动建设失败 → 不写成功、不进入校验通过，转人工核实",
            "no": 15,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "自动建设失败不得伪装成功",
              "资产建设来源与追溯链",
              "失败处理节点"
            ],
            "precondition": "前置节点「自动建设结果是否全部成功？」完成后，输入：失败项列表与原因",
            "failureHandling": "失败信息缺失 → 标记结果未知并告警",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_verify",
            "type": "agent",
            "title": "完整性校验",
            "executor": "资产校验服务",
            "system": "企业AI平台",
            "inputs": [
              "建设结果汇总",
              "策略字段与证据需求"
            ],
            "outputs": [
              "资产完整性校验结果（通过/缺口明细）"
            ],
            "timeout": "60s",
            "retry": "不重试",
            "exception": "校验失败 → 明确报错并停止，不默认通过",
            "versionRef": "@self",
            "description": "校验五类资产是否满足策略字段、证据与口径要求，输出通过/不通过与缺口明细。",
            "controls": [
              "sr_c_trace_chain"
            ],
            "position": {
              "c": 10,
              "r": 1
            },
            "no": 16,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链"
            ],
            "precondition": "前置节点「是否存在缺失资产？ / 自动建设结果是否全部成功？」完成后，输入：建设结果汇总、策略字段与证据需求",
            "failureHandling": "校验失败 → 明确报错并停止，不默认通过",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 完整性校验",
              "sourceTemplate": "策略反向建设流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_verify",
              "nodeType": "agent",
              "executor": "资产校验服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_verify_cond",
            "type": "condition",
            "title": "资产完整性是否通过？",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "资产完整性校验结果"
            ],
            "outputs": [
              "通过 / 不通过（缺口明细）"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "无法判定 → 按不通过处理",
            "versionRef": "@self",
            "description": "通过则返回策略继续定版或消费；不通过则停止并明确指出缺口，补齐后重新生成清单与提示词。",
            "controls": [
              "sr_c_stop_on_gap"
            ],
            "position": {
              "c": 11,
              "r": 1
            },
            "no": 17,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "缺失关键资产必须停止并指出缺口"
            ],
            "precondition": "前置节点「完整性校验」完成后，输入：资产完整性校验结果",
            "failureHandling": "无法判定 → 按不通过处理",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_gap_stop",
            "type": "exception",
            "title": "停止并明确指出缺口",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "缺口明细"
            ],
            "outputs": [
              "缺口停止记录"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "缺口缺失 → 记录结果未知并告警转人工",
            "versionRef": "@self",
            "description": "资产完整性不通过（含缺失关键资产）时停止自动推进，明确列出缺口；补齐后回到提示词文档与确认。",
            "controls": [
              "sr_c_stop_on_gap"
            ],
            "position": {
              "c": 12,
              "r": 0
            },
            "exitCondition": "资产完整性不通过 / 缺失关键资产 → 停止自动推进并明确指出缺口",
            "no": 18,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "缺失关键资产必须停止并指出缺口",
              "失败处理节点"
            ],
            "precondition": "前置节点「资产完整性是否通过？」完成后，输入：缺口明细",
            "failureHandling": "缺口缺失 → 记录结果未知并告警转人工",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_return",
            "type": "end",
            "title": "返回定版或策略消费",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "资产完整性校验通过记录"
            ],
            "outputs": [
              "返回控制（跳回目标流程与节点）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "返回目标不可用 → 明确报错并保留来源记录",
            "versionRef": "@self",
            "description": "资产完整后回到策略生成与共建（定版）或策略匹配与消费，不在此流程内直接发布策略。",
            "controls": [
              "sr_c_confirm_before_build"
            ],
            "position": {
              "c": 12,
              "r": 1
            },
            "no": 19,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "用户未确认建设清单不得开始建设"
            ],
            "precondition": "前置节点「资产完整性是否通过？」完成后，输入：资产完整性校验通过记录",
            "failureHandling": "返回目标不可用 → 明确报错并保留来源记录",
            "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          }
        ],
        "edges": [
          {
            "from": "sr_start",
            "to": "sr_check_dep"
          },
          {
            "from": "sr_check_dep",
            "to": "sr_gap_list"
          },
          {
            "from": "sr_gap_list",
            "to": "sr_gap_cond"
          },
          {
            "from": "sr_gap_cond",
            "to": "sr_prompt_doc",
            "label": "存在缺失"
          },
          {
            "from": "sr_gap_cond",
            "to": "sr_verify",
            "label": "五类均具备"
          },
          {
            "from": "sr_prompt_doc",
            "to": "sr_user_confirm"
          },
          {
            "from": "sr_user_confirm",
            "to": "sr_mode",
            "label": "确认建设清单"
          },
          {
            "from": "sr_mode",
            "to": "sr_build_model",
            "label": "自动建设"
          },
          {
            "from": "sr_mode",
            "to": "sr_build_data",
            "label": "自动建设"
          },
          {
            "from": "sr_mode",
            "to": "sr_build_metric",
            "label": "自动建设"
          },
          {
            "from": "sr_mode",
            "to": "sr_build_kg",
            "label": "自动建设"
          },
          {
            "from": "sr_mode",
            "to": "sr_manual_guide",
            "label": "人工建设"
          },
          {
            "from": "sr_build_model",
            "to": "sr_build_join"
          },
          {
            "from": "sr_build_data",
            "to": "sr_build_join"
          },
          {
            "from": "sr_build_metric",
            "to": "sr_build_join"
          },
          {
            "from": "sr_build_kg",
            "to": "sr_build_join"
          },
          {
            "from": "sr_manual_guide",
            "to": "sr_build_join",
            "label": "人工回填"
          },
          {
            "from": "sr_build_join",
            "to": "sr_check_result"
          },
          {
            "from": "sr_check_result",
            "to": "sr_verify",
            "label": "全部成功"
          },
          {
            "from": "sr_check_result",
            "to": "sr_build_fail",
            "label": "存在失败项"
          },
          {
            "from": "sr_build_fail",
            "to": "sr_manual_guide",
            "label": "转人工核实与补建"
          },
          {
            "from": "sr_verify",
            "to": "sr_verify_cond"
          },
          {
            "from": "sr_verify_cond",
            "to": "sr_return",
            "label": "通过"
          },
          {
            "from": "sr_verify_cond",
            "to": "sr_gap_stop",
            "label": "不通过"
          },
          {
            "from": "sr_gap_stop",
            "to": "sr_prompt_doc",
            "label": "补齐后重新生成清单与提示词"
          }
        ],
        "controls": [
          {
            "id": "sr_c_confirm_before_build",
            "name": "用户未确认建设清单不得开始建设",
            "rule": "用户确认建设清单前，不得开始任何自动或人工建设动作。",
            "level": "mandatory"
          },
          {
            "id": "sr_c_stop_on_gap",
            "name": "缺失关键资产必须停止并指出缺口",
            "rule": "缺失关键资产时必须停止自动推进，并明确指出缺口类型、资产与缺少的条件。",
            "level": "mandatory"
          },
          {
            "id": "sr_c_no_fake_success",
            "name": "自动建设失败不得伪装成功",
            "rule": "自动建设失败必须标记失败并列出失败项，转入人工核实，不得写成功状态。",
            "level": "mandatory"
          },
          {
            "id": "sr_c_trace_chain",
            "name": "资产建设来源与追溯链",
            "rule": "每类资产的创建/补充必须按步骤记录来源、操作、版本、追溯链（关联策略版本与确认记录）。",
            "level": "mandatory"
          },
          {
            "id": "sr_c_prompt_once",
            "name": "分项提示词文档为一次性产物",
            "rule": "提示词文档不写入数据库、不落浏览器存储；可下载保存；刷新或重新登录后不默认保留，重新执行可再次生成。",
            "level": "mandatory"
          },
          {
            "id": "sr_c_silent",
            "name": "禁止静默切换",
            "rule": "不允许静默切换资产来源、版本或建设方式；不可用必须明确报错。",
            "level": "mandatory"
          },
          {
            "id": "sr_c_contract",
            "name": "输入输出契约门禁",
            "rule": "关键节点缺少输入或输出契约时禁止发布。",
            "level": "mandatory"
          }
        ],
        "optionalControls": [
          {
            "id": "sr_o_cross_review",
            "name": "五类建设建议交叉复核",
            "rule": "五类建设建议两两交叉复核后再汇合校验。",
            "level": "optional"
          },
          {
            "id": "sr_o_priority",
            "name": "缺失资产自动标注优先级",
            "rule": "按策略关键程度自动为缺失资产清单标注 P0/P1/P2。",
            "level": "optional"
          },
          {
            "id": "sr_o_asset_owner",
            "name": "建设完成后通知资产责任人复核",
            "rule": "自动建设完成后通知对应资产责任人复核并留痕。",
            "level": "optional"
          }
        ],
        "contract": {
          "inputs": [
            "已确认策略（共识版本，固定版本号）"
          ],
          "outputs": [
            "资产完整性校验结果",
            "五类资产建设记录与追溯链",
            "返回策略定版/消费控制"
          ]
        },
        "promptDoc": {
          "title": "分项提示词文档（一次性产物）",
          "notice": "本文档仅在本次执行（生成/运行模板）时于页面内存中生成：不写入数据库、不保存到浏览器存储；可下载保存；刷新页面或重新打开后不默认保留，重新执行模板即可再次生成。",
          "categories": [
            {
              "key": "biz_model",
              "name": "业务模型提示词",
              "target": "业务模型",
              "content": "你是制造企业业务建模助手。请基于已确认策略「{{策略名称}} v{{策略版本}}」与缺失资产「{{缺失资产}}」，给出业务模型补充建议：\n1) 业务过程、参与角色、对象关系与约束；\n2) 与策略引用字段的对应关系；\n3) 来源、版本与证据；\n4) 仅输出草稿建议，不直接覆盖已发布模型。"
            },
            {
              "key": "biz_object",
              "name": "业务对象提示词",
              "target": "业务对象",
              "content": "请基于策略「{{策略名称}} v{{策略版本}}」与缺失资产「{{缺失资产}}」，设计业务对象（字段、主键、关系、状态、校验规则）：\n1) 字段与策略输入/输出一一对应；\n2) 标注数据来源与口径；\n3) 说明与现有业务对象的复用关系；\n4) 仅输出建设建议草稿。"
            },
            {
              "key": "data_object",
              "name": "数据对象提示词",
              "target": "数据对象",
              "content": "请为缺失的数据对象「{{缺失资产}}」生成建设建议：\n1) 数据来源表/接口、字段映射与主键；\n2) 粒度、频率与时间范围；\n3) 与业务对象/指标模型的引用关系；\n4) 数据质量校验与缺口说明；\n5) 仅输出建议草稿，不写入数据库。"
            },
            {
              "key": "metric_model",
              "name": "指标模型提示词",
              "target": "指标模型",
              "content": "请为缺失的指标模型「{{缺失资产}}」生成建设建议：\n1) 指标名称、业务口径、计算公式；\n2) 维度、粒度、单位与数据来源；\n3) 与策略约束/目标阈值的对应关系；\n4) 缺失口径时明确标注待确认，不臆造；\n5) 仅输出建议草稿。"
            },
            {
              "key": "kg_prompt",
              "name": "知识图谱提示词",
              "target": "知识图谱",
              "content": "请为缺失的知识图谱部分「{{缺失资产}}」生成建设建议：\n1) 实体、关系与属性定义；\n2) 与业务对象、策略证据的关联；\n3) 每条事实的来源与证据链；\n4) 不确定事实标注待确认；\n5) 仅输出建议草稿。"
            }
          ]
        },
        "jumpBack": [
          {
            "toFlowId": "std_strategy_build",
            "toName": "策略生成与共建流程",
            "nodeId": "sb_finalize",
            "nodeTitle": "人工确认定版",
            "label": "资产补齐后返回策略定版"
          },
          {
            "toFlowId": "std_strategy_match",
            "toName": "策略匹配与消费流程",
            "nodeId": "sm_consume",
            "nodeTitle": "调用策略消费流程",
            "label": "资产补齐后返回策略消费"
          }
        ],
        "runs": [
          {
            "runId": "run-sr-20261223-01",
            "traceId": "tr-sr-9c3a71",
            "at": "2026-12-23 17:30",
            "trigger": "策略负责人发起（策略共识后）",
            "version": "1.0",
            "status": "warning",
            "result": "生成缺失资产清单与 5 类分项提示词文档；用户确认后人工建设 4 类、指标模型缺 1 项口径，校验未通过已停止并指出缺口",
            "duration": "12.6s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-sr-20261222-02",
            "traceId": "tr-sr-4b2e10",
            "at": "2026-12-22 11:05",
            "trigger": "策略负责人发起（策略共识后）",
            "version": "1.0",
            "status": "success",
            "result": "用户确认清单后自动建设四类资产，校验通过并返回策略继续定版",
            "duration": "18.3s（模拟）",
            "mode": "演示模拟"
          }
        ],
        "exceptions": [
          {
            "at": "2026-12-23 17:30",
            "nodeId": "sr_verify_cond",
            "node": "资产完整性是否通过？",
            "code": "ASSET_CONTRACT_MISSING",
            "desc": "“供应商交付能力评分”指标模型缺少权重口径，资产完整性校验不通过",
            "exitCondition": "资产完整性不通过 → 停止并明确指出缺口",
            "handling": "停止并列出缺口清单，回到提示词文档与确认后补齐",
            "status": "待修订"
          },
          {
            "at": "2026-12-22 15:10",
            "nodeId": "sr_build_fail",
            "node": "自动建设失败处理（不伪装成功）",
            "code": "AUTO_BUILD_FAILED",
            "desc": "知识图谱实体去重冲突，自动建设失败 1 项",
            "exitCondition": "自动建设失败 → 不写成功，转人工核实",
            "handling": "标记失败并列出失败项，转人工建设指引补建",
            "status": "已转人工"
          }
        ],
        "trace": {
          "traceId": "tr-sr-9c3a71",
          "title": "可执行策略 → 缺失资产清单、提示词文档与建设记录反向追溯",
          "summary": "从返回的策略/资产校验结果反查五类资产建设建议、用户确认记录、提示词文档生成记录与缺失资产清单。",
          "steps": [
            {
              "nodeId": "sr_return",
              "node": "返回定版或策略消费",
              "fact": "资产完整性校验通过后返回策略生成与共建定版节点",
              "evidence": "返回记录 ret-20261223-02 · 演示"
            },
            {
              "nodeId": "sr_verify",
              "node": "完整性校验",
              "fact": "五类资产中 4 类通过、1 项指标模型缺口径待补充",
              "evidence": "校验报告 chk-20261223-04"
            },
            {
              "nodeId": "sr_build_metric",
              "node": "创建或补充指标模型",
              "fact": "按指标模型提示词生成“供应商交付能力评分”草稿",
              "evidence": "建设记录 bld-20261223-metric-02 · 来源提示词文档"
            },
            {
              "nodeId": "sr_user_confirm",
              "node": "用户确认清单",
              "fact": "用户确认缺失资产清单后进入建设",
              "evidence": "确认单 CFM-SR-20261223-01"
            },
            {
              "nodeId": "sr_prompt_doc",
              "node": "生成五类提示词文档（一次性）",
              "fact": "生成 5 类分项提示词文档（一次性产物，未落库）",
              "evidence": "文档编号 pd-20261223-01（页面内存生成，可下载）"
            },
            {
              "nodeId": "sr_check_dep",
              "node": "检查策略依赖资产",
              "fact": "检查出缺失数据对象 1 项、指标模型 1 项、图谱实体 2 项",
              "evidence": "检查记录 dep-20261223-01"
            }
          ]
        },
        "usageCount": 19,
        "lastRunStatus": "warning",
        "trunk": [
          "已确认策略",
          "检查依赖资产",
          "生成缺失资产清单",
          "生成五类提示词文档",
          "用户确认清单",
          "自动建设或人工建设",
          "完整性校验",
          "返回定版或策略消费"
        ],
        "version": "1.0",
        "layout": {
          "sr_start": {
            "x": 24,
            "y": 24
          },
          "sr_check_dep": {
            "x": 310,
            "y": 24
          },
          "sr_gap_list": {
            "x": 596,
            "y": 24
          },
          "sr_gap_cond": {
            "x": 882,
            "y": 24
          },
          "sr_prompt_doc": {
            "x": 1168,
            "y": 24
          },
          "sr_user_confirm": {
            "x": 1454,
            "y": 24
          },
          "sr_mode": {
            "x": 1740,
            "y": 24
          },
          "sr_build_model": {
            "x": 2026,
            "y": 24
          },
          "sr_build_data": {
            "x": 2026,
            "y": 208
          },
          "sr_build_metric": {
            "x": 2026,
            "y": 392
          },
          "sr_build_kg": {
            "x": 2026,
            "y": 576
          },
          "sr_manual_guide": {
            "x": 2026,
            "y": 760
          },
          "sr_build_join": {
            "x": 2312,
            "y": 392
          },
          "sr_check_result": {
            "x": 2312,
            "y": 208
          },
          "sr_build_fail": {
            "x": 2598,
            "y": 576
          },
          "sr_verify": {
            "x": 2884,
            "y": 208
          },
          "sr_verify_cond": {
            "x": 3170,
            "y": 208
          },
          "sr_gap_stop": {
            "x": 3456,
            "y": 24
          },
          "sr_return": {
            "x": 3456,
            "y": 208
          }
        },
        "canvas": {
          "width": 3708,
          "height": 934,
          "nodeW": 228,
          "nodeH": 150
        },
        "counts": {
          "nodes": 19,
          "edges": 25
        }
      }
    },
    "nodes": [
      {
        "id": "sr_start",
        "type": "start",
        "title": "读取已确认策略",
        "executor": "策略负责人",
        "system": "企业AI平台",
        "inputs": [
          "已确认策略（共识版本）",
          "策略范围"
        ],
        "outputs": [
          "固定策略版本与资产依赖请求"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "策略未共识或版本不可用 → 阻断并明确报错",
        "versionRef": "@self",
        "description": "仅接收已完成用户共识的策略版本（固定版本）；未共识策略不进入反向建设流程。",
        "controls": [
          "sr_c_contract",
          "sr_c_trace_chain"
        ],
        "position": {
          "c": 0,
          "r": 0
        },
        "no": 1,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "输入输出契约门禁",
          "资产建设来源与追溯链"
        ],
        "precondition": "由用户或上游模块发起（起始节点）",
        "failureHandling": "策略未共识或版本不可用 → 阻断并明确报错",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_check_dep",
        "type": "agent",
        "title": "检查策略依赖资产",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "固定策略版本",
          "策略字段与证据需求"
        ],
        "outputs": [
          "五类资产检查结果（数据对象/业务对象/指标模型/业务模型/知识图谱）"
        ],
        "timeout": "90s",
        "retry": "最多 2 次（幂等）",
        "exception": "检查失败 → 记录原因并停止，不猜测资产是否存在",
        "versionRef": "@self",
        "description": "检查策略依赖的数据对象、业务对象、指标模型、业务模型和知识图谱，逐类给出已具备/缺失/部分缺失。",
        "controls": [
          "sr_c_trace_chain",
          "sr_c_silent"
        ],
        "position": {
          "c": 1,
          "r": 0
        },
        "no": 2,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链",
          "禁止静默切换"
        ],
        "precondition": "前置节点「读取已确认策略」完成后，输入：固定策略版本、策略字段与证据需求",
        "failureHandling": "检查失败 → 记录原因并停止，不猜测资产是否存在",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 检查策略依赖资产",
          "sourceTemplate": "策略反向建设流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_check_dep",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_gap_list",
        "type": "data_process",
        "title": "生成缺失资产清单",
        "executor": "资产盘点服务",
        "system": "企业AI平台",
        "inputs": [
          "五类资产检查结果"
        ],
        "outputs": [
          "缺失资产清单（数据对象/业务对象/指标模型/业务模型/知识图谱）"
        ],
        "timeout": "15s",
        "retry": "不重试",
        "exception": "清单生成失败 → 明确报错并停止",
        "versionRef": "@self",
        "description": "汇总五类检查结果，形成缺失资产清单（分类、缺口说明、影响、建议建设方式）。",
        "controls": [
          "sr_c_stop_on_gap",
          "sr_c_trace_chain"
        ],
        "position": {
          "c": 2,
          "r": 0
        },
        "no": 3,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "缺失关键资产必须停止并指出缺口",
          "资产建设来源与追溯链"
        ],
        "precondition": "前置节点「检查策略依赖资产」完成后，输入：五类资产检查结果",
        "failureHandling": "清单生成失败 → 明确报错并停止",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_gap_cond",
        "type": "condition",
        "title": "是否存在缺失资产？",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单"
        ],
        "outputs": [
          "存在缺失 / 五类均具备"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "无法判定 → 按存在缺失处理并要求人工确认",
        "versionRef": "@self",
        "description": "五类资产均已具备时跳过建设直接校验；存在缺失（含关键资产缺失）时生成提示词文档，由人工确认清单；关键缺口必须在清单中明确标出。",
        "controls": [
          "sr_c_stop_on_gap"
        ],
        "position": {
          "c": 3,
          "r": 0
        },
        "no": 4,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "缺失关键资产必须停止并指出缺口"
        ],
        "precondition": "前置节点「生成缺失资产清单」完成后，输入：缺失资产清单",
        "failureHandling": "无法判定 → 按存在缺失处理并要求人工确认",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_prompt_doc",
        "type": "agent",
        "title": "生成五类提示词文档（一次性）",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单",
          "策略字段与证据需求"
        ],
        "outputs": [
          "分项提示词文档（5 类，一次性产物，可下载）"
        ],
        "timeout": "60s",
        "retry": "不重试",
        "exception": "生成失败 → 明确报错，不生成空白文档",
        "versionRef": "@self",
        "description": "按五类资产分别生成提示词文档（业务模型/业务对象/数据对象/指标模型/知识图谱提示词），一次性产物，可下载、不落库。",
        "controls": [
          "sr_c_prompt_once",
          "sr_c_trace_chain"
        ],
        "position": {
          "c": 4,
          "r": 0
        },
        "no": 5,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "分项提示词文档为一次性产物",
          "资产建设来源与追溯链"
        ],
        "precondition": "前置节点「是否存在缺失资产？ / 停止并明确指出缺口」完成后，输入：缺失资产清单、策略字段与证据需求",
        "failureHandling": "生成失败 → 明确报错，不生成空白文档",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 生成五类提示词文档（一次性）",
          "sourceTemplate": "策略反向建设流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_prompt_doc",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_user_confirm",
        "type": "human_confirm",
        "title": "用户确认清单",
        "executor": "用户（策略负责人）",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单",
          "分项提示词文档"
        ],
        "outputs": [
          "建设清单确认记录"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "用户不确认 → 停在清单阶段，不做任何建设",
        "versionRef": "@self",
        "description": "用户查看缺失资产清单与分项提示词文档后确认是否开始建设；未确认不得进入建设。",
        "controls": [
          "sr_c_confirm_before_build"
        ],
        "position": {
          "c": 5,
          "r": 0
        },
        "exitCondition": "用户未确认建设清单 → 不得开始建设",
        "no": 6,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "用户未确认建设清单不得开始建设",
          "人工确认节点"
        ],
        "precondition": "前置节点「生成五类提示词文档（一次性）」完成后，输入：缺失资产清单、分项提示词文档",
        "failureHandling": "用户不确认 → 停在清单阶段，不做任何建设",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_mode",
        "type": "branch_single",
        "title": "自动建设或人工建设",
        "executor": "用户（策略负责人）",
        "system": "企业AI平台",
        "inputs": [
          "建设清单确认记录",
          "分项提示词文档"
        ],
        "outputs": [
          "建设方式（自动建设 / 人工建设）"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "未选择 → 保持等待，不默认自动建设",
        "versionRef": "@self",
        "description": "用户选择建设方式：自动建设（按五类提示词由 Agent 生成建议草稿）或人工建设（下载提示词文档线下完成后回填）。",
        "controls": [
          "sr_c_silent"
        ],
        "position": {
          "c": 6,
          "r": 0
        },
        "no": 7,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "禁止静默切换",
          "人工确认节点"
        ],
        "precondition": "前置节点「用户确认清单」完成后，输入：建设清单确认记录、分项提示词文档",
        "failureHandling": "未选择 → 保持等待，不默认自动建设",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_build_model",
        "type": "agent",
        "title": "创建或补充业务模型",
        "executor": "主 Agent（自动建设）",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单（业务模型）",
          "业务模型提示词"
        ],
        "outputs": [
          "业务模型建设结果（草稿）"
        ],
        "timeout": "120s",
        "retry": "最多 2 次",
        "exception": "建设失败 → 标记失败并列出失败项，不写成功",
        "versionRef": "@self",
        "description": "按「业务模型提示词」生成或补充业务模型建议草稿，记录来源与追溯链。",
        "controls": [
          "sr_c_trace_chain",
          "sr_c_silent",
          "sr_c_no_fake_success"
        ],
        "position": {
          "c": 7,
          "r": 0
        },
        "no": 8,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链",
          "禁止静默切换",
          "自动建设失败不得伪装成功"
        ],
        "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（业务模型）、业务模型提示词",
        "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 创建或补充业务模型",
          "sourceTemplate": "策略反向建设流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_build_model",
          "nodeType": "agent",
          "executor": "主 Agent（自动建设）",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_build_data",
        "type": "agent",
        "title": "创建或补充数据对象",
        "executor": "主 Agent（自动建设）",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单（数据对象）",
          "数据对象提示词"
        ],
        "outputs": [
          "数据对象建设结果（草稿）"
        ],
        "timeout": "120s",
        "retry": "最多 2 次",
        "exception": "建设失败 → 标记失败并列出失败项，不写成功",
        "versionRef": "@self",
        "description": "按「数据对象提示词」生成或补充数据对象建议草稿，记录来源与追溯链。",
        "controls": [
          "sr_c_trace_chain",
          "sr_c_silent",
          "sr_c_no_fake_success"
        ],
        "position": {
          "c": 7,
          "r": 1
        },
        "no": 9,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链",
          "禁止静默切换",
          "自动建设失败不得伪装成功"
        ],
        "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（数据对象）、数据对象提示词",
        "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 创建或补充数据对象",
          "sourceTemplate": "策略反向建设流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_build_data",
          "nodeType": "agent",
          "executor": "主 Agent（自动建设）",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_build_metric",
        "type": "agent",
        "title": "创建或补充指标模型",
        "executor": "主 Agent（自动建设）",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单（指标模型）",
          "指标模型提示词"
        ],
        "outputs": [
          "指标模型建设结果（草稿）"
        ],
        "timeout": "120s",
        "retry": "最多 2 次",
        "exception": "建设失败 → 标记失败并列出失败项，不写成功",
        "versionRef": "@self",
        "description": "按「指标模型提示词」生成或补充指标模型建议草稿（口径、维度、公式），记录来源与追溯链。",
        "controls": [
          "sr_c_trace_chain",
          "sr_c_silent",
          "sr_c_no_fake_success"
        ],
        "position": {
          "c": 7,
          "r": 2
        },
        "no": 10,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链",
          "禁止静默切换",
          "自动建设失败不得伪装成功"
        ],
        "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（指标模型）、指标模型提示词",
        "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 创建或补充指标模型",
          "sourceTemplate": "策略反向建设流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_build_metric",
          "nodeType": "agent",
          "executor": "主 Agent（自动建设）",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_build_kg",
        "type": "agent",
        "title": "创建或补充知识图谱",
        "executor": "主 Agent（自动建设）",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单（知识图谱）",
          "知识图谱提示词"
        ],
        "outputs": [
          "知识图谱建设结果（草稿）"
        ],
        "timeout": "120s",
        "retry": "最多 2 次",
        "exception": "建设失败 → 标记失败并列出失败项，不写成功",
        "versionRef": "@self",
        "description": "按「知识图谱提示词」生成或补充实体、关系与证据建议草稿，记录来源与追溯链。",
        "controls": [
          "sr_c_trace_chain",
          "sr_c_silent",
          "sr_c_no_fake_success"
        ],
        "position": {
          "c": 7,
          "r": 3
        },
        "no": 11,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链",
          "禁止静默切换",
          "自动建设失败不得伪装成功"
        ],
        "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（知识图谱）、知识图谱提示词",
        "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 创建或补充知识图谱",
          "sourceTemplate": "策略反向建设流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_build_kg",
          "nodeType": "agent",
          "executor": "主 Agent（自动建设）",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_manual_guide",
        "type": "human_task",
        "title": "人工建设指引",
        "executor": "用户 / 资产责任人",
        "system": "企业AI平台",
        "inputs": [
          "建设清单确认记录",
          "分项提示词文档"
        ],
        "outputs": [
          "人工建设结果与回填记录"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "人工未完成 → 保持待处理，不视为已完成",
        "versionRef": "@self",
        "description": "人工方式：下载五类提示词文档，线下完成后回填资产；自动建设失败时也转此节点人工核实与补建。",
        "controls": [
          "sr_c_trace_chain"
        ],
        "position": {
          "c": 7,
          "r": 4
        },
        "no": 12,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链",
          "人工确认节点"
        ],
        "precondition": "前置节点「自动建设或人工建设 / 自动建设失败处理（不伪装成功）」完成后，输入：建设清单确认记录、分项提示词文档",
        "failureHandling": "人工未完成 → 保持待处理，不视为已完成",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 人工建设指引",
          "sourceTemplate": "策略反向建设流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_manual_guide",
          "nodeType": "human_task",
          "executor": "用户 / 资产责任人",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_build_join",
        "type": "join",
        "title": "汇合建设结果",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "四类自动建设结果",
          "人工建设结果"
        ],
        "outputs": [
          "建设结果汇总"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "汇合缺失 → 记录缺口并转校验",
        "versionRef": "@self",
        "description": "汇合自动建设四类结果与人工建设结果，统一进入校验。",
        "controls": [
          "sr_c_contract"
        ],
        "position": {
          "c": 8,
          "r": 2
        },
        "no": 13,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "输入输出契约门禁"
        ],
        "precondition": "前置节点「创建或补充业务模型 / 创建或补充数据对象 / 创建或补充指标模型 / 创建或补充知识图谱 / 人工建设指引」完成后，输入：四类自动建设结果、人工建设结果",
        "failureHandling": "汇合缺失 → 记录缺口并转校验",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_check_result",
        "type": "condition",
        "title": "自动建设结果是否全部成功？",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "建设结果汇总"
        ],
        "outputs": [
          "全部成功 / 存在失败项"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "无法判定 → 按存在失败项处理",
        "versionRef": "@self",
        "description": "校验自动建设返回状态；存在失败项时不进入资产完整性校验，转入失败处理。",
        "controls": [
          "sr_c_no_fake_success"
        ],
        "position": {
          "c": 8,
          "r": 1
        },
        "no": 14,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "自动建设失败不得伪装成功"
        ],
        "precondition": "前置节点「汇合建设结果」完成后，输入：建设结果汇总",
        "failureHandling": "无法判定 → 按存在失败项处理",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_build_fail",
        "type": "exception",
        "title": "自动建设失败处理（不伪装成功）",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "失败项列表与原因"
        ],
        "outputs": [
          "失败记录与人工处理指引"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "失败信息缺失 → 标记结果未知并告警",
        "versionRef": "@self",
        "description": "明确列出失败项与原因，转人工核实与补建；不得写成功，不得静默跳过。",
        "controls": [
          "sr_c_no_fake_success",
          "sr_c_trace_chain"
        ],
        "position": {
          "c": 9,
          "r": 3
        },
        "exitCondition": "自动建设失败 → 不写成功、不进入校验通过，转人工核实",
        "no": 15,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "自动建设失败不得伪装成功",
          "资产建设来源与追溯链",
          "失败处理节点"
        ],
        "precondition": "前置节点「自动建设结果是否全部成功？」完成后，输入：失败项列表与原因",
        "failureHandling": "失败信息缺失 → 标记结果未知并告警",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_verify",
        "type": "agent",
        "title": "完整性校验",
        "executor": "资产校验服务",
        "system": "企业AI平台",
        "inputs": [
          "建设结果汇总",
          "策略字段与证据需求"
        ],
        "outputs": [
          "资产完整性校验结果（通过/缺口明细）"
        ],
        "timeout": "60s",
        "retry": "不重试",
        "exception": "校验失败 → 明确报错并停止，不默认通过",
        "versionRef": "@self",
        "description": "校验五类资产是否满足策略字段、证据与口径要求，输出通过/不通过与缺口明细。",
        "controls": [
          "sr_c_trace_chain"
        ],
        "position": {
          "c": 10,
          "r": 1
        },
        "no": 16,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链"
        ],
        "precondition": "前置节点「是否存在缺失资产？ / 自动建设结果是否全部成功？」完成后，输入：建设结果汇总、策略字段与证据需求",
        "failureHandling": "校验失败 → 明确报错并停止，不默认通过",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 完整性校验",
          "sourceTemplate": "策略反向建设流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_verify",
          "nodeType": "agent",
          "executor": "资产校验服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_verify_cond",
        "type": "condition",
        "title": "资产完整性是否通过？",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "资产完整性校验结果"
        ],
        "outputs": [
          "通过 / 不通过（缺口明细）"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "无法判定 → 按不通过处理",
        "versionRef": "@self",
        "description": "通过则返回策略继续定版或消费；不通过则停止并明确指出缺口，补齐后重新生成清单与提示词。",
        "controls": [
          "sr_c_stop_on_gap"
        ],
        "position": {
          "c": 11,
          "r": 1
        },
        "no": 17,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "缺失关键资产必须停止并指出缺口"
        ],
        "precondition": "前置节点「完整性校验」完成后，输入：资产完整性校验结果",
        "failureHandling": "无法判定 → 按不通过处理",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_gap_stop",
        "type": "exception",
        "title": "停止并明确指出缺口",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "缺口明细"
        ],
        "outputs": [
          "缺口停止记录"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "缺口缺失 → 记录结果未知并告警转人工",
        "versionRef": "@self",
        "description": "资产完整性不通过（含缺失关键资产）时停止自动推进，明确列出缺口；补齐后回到提示词文档与确认。",
        "controls": [
          "sr_c_stop_on_gap"
        ],
        "position": {
          "c": 12,
          "r": 0
        },
        "exitCondition": "资产完整性不通过 / 缺失关键资产 → 停止自动推进并明确指出缺口",
        "no": 18,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "缺失关键资产必须停止并指出缺口",
          "失败处理节点"
        ],
        "precondition": "前置节点「资产完整性是否通过？」完成后，输入：缺口明细",
        "failureHandling": "缺口缺失 → 记录结果未知并告警转人工",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_return",
        "type": "end",
        "title": "返回定版或策略消费",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "资产完整性校验通过记录"
        ],
        "outputs": [
          "返回控制（跳回目标流程与节点）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "返回目标不可用 → 明确报错并保留来源记录",
        "versionRef": "@self",
        "description": "资产完整后回到策略生成与共建（定版）或策略匹配与消费，不在此流程内直接发布策略。",
        "controls": [
          "sr_c_confirm_before_build"
        ],
        "position": {
          "c": 12,
          "r": 1
        },
        "no": 19,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "用户未确认建设清单不得开始建设"
        ],
        "precondition": "前置节点「资产完整性是否通过？」完成后，输入：资产完整性校验通过记录",
        "failureHandling": "返回目标不可用 → 明确报错并保留来源记录",
        "sourceLabel": "系统预设 · 策略反向建设流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      }
    ],
    "edges": [
      {
        "from": "sr_start",
        "to": "sr_check_dep"
      },
      {
        "from": "sr_check_dep",
        "to": "sr_gap_list"
      },
      {
        "from": "sr_gap_list",
        "to": "sr_gap_cond"
      },
      {
        "from": "sr_gap_cond",
        "to": "sr_prompt_doc",
        "label": "存在缺失"
      },
      {
        "from": "sr_gap_cond",
        "to": "sr_verify",
        "label": "五类均具备"
      },
      {
        "from": "sr_prompt_doc",
        "to": "sr_user_confirm"
      },
      {
        "from": "sr_user_confirm",
        "to": "sr_mode",
        "label": "确认建设清单"
      },
      {
        "from": "sr_mode",
        "to": "sr_build_model",
        "label": "自动建设"
      },
      {
        "from": "sr_mode",
        "to": "sr_build_data",
        "label": "自动建设"
      },
      {
        "from": "sr_mode",
        "to": "sr_build_metric",
        "label": "自动建设"
      },
      {
        "from": "sr_mode",
        "to": "sr_build_kg",
        "label": "自动建设"
      },
      {
        "from": "sr_mode",
        "to": "sr_manual_guide",
        "label": "人工建设"
      },
      {
        "from": "sr_build_model",
        "to": "sr_build_join"
      },
      {
        "from": "sr_build_data",
        "to": "sr_build_join"
      },
      {
        "from": "sr_build_metric",
        "to": "sr_build_join"
      },
      {
        "from": "sr_build_kg",
        "to": "sr_build_join"
      },
      {
        "from": "sr_manual_guide",
        "to": "sr_build_join",
        "label": "人工回填"
      },
      {
        "from": "sr_build_join",
        "to": "sr_check_result"
      },
      {
        "from": "sr_check_result",
        "to": "sr_verify",
        "label": "全部成功"
      },
      {
        "from": "sr_check_result",
        "to": "sr_build_fail",
        "label": "存在失败项"
      },
      {
        "from": "sr_build_fail",
        "to": "sr_manual_guide",
        "label": "转人工核实与补建"
      },
      {
        "from": "sr_verify",
        "to": "sr_verify_cond"
      },
      {
        "from": "sr_verify_cond",
        "to": "sr_return",
        "label": "通过"
      },
      {
        "from": "sr_verify_cond",
        "to": "sr_gap_stop",
        "label": "不通过"
      },
      {
        "from": "sr_gap_stop",
        "to": "sr_prompt_doc",
        "label": "补齐后重新生成清单与提示词"
      }
    ],
    "controls": [
      {
        "id": "sr_c_confirm_before_build",
        "name": "用户未确认建设清单不得开始建设",
        "rule": "用户确认建设清单前，不得开始任何自动或人工建设动作。",
        "level": "mandatory"
      },
      {
        "id": "sr_c_stop_on_gap",
        "name": "缺失关键资产必须停止并指出缺口",
        "rule": "缺失关键资产时必须停止自动推进，并明确指出缺口类型、资产与缺少的条件。",
        "level": "mandatory"
      },
      {
        "id": "sr_c_no_fake_success",
        "name": "自动建设失败不得伪装成功",
        "rule": "自动建设失败必须标记失败并列出失败项，转入人工核实，不得写成功状态。",
        "level": "mandatory"
      },
      {
        "id": "sr_c_trace_chain",
        "name": "资产建设来源与追溯链",
        "rule": "每类资产的创建/补充必须按步骤记录来源、操作、版本、追溯链（关联策略版本与确认记录）。",
        "level": "mandatory"
      },
      {
        "id": "sr_c_prompt_once",
        "name": "分项提示词文档为一次性产物",
        "rule": "提示词文档不写入数据库、不落浏览器存储；可下载保存；刷新或重新登录后不默认保留，重新执行可再次生成。",
        "level": "mandatory"
      },
      {
        "id": "sr_c_silent",
        "name": "禁止静默切换",
        "rule": "不允许静默切换资产来源、版本或建设方式；不可用必须明确报错。",
        "level": "mandatory"
      },
      {
        "id": "sr_c_contract",
        "name": "输入输出契约门禁",
        "rule": "关键节点缺少输入或输出契约时禁止发布。",
        "level": "mandatory"
      }
    ],
    "optionalControls": [
      {
        "id": "sr_o_cross_review",
        "name": "五类建设建议交叉复核",
        "rule": "五类建设建议两两交叉复核后再汇合校验。",
        "level": "optional"
      },
      {
        "id": "sr_o_priority",
        "name": "缺失资产自动标注优先级",
        "rule": "按策略关键程度自动为缺失资产清单标注 P0/P1/P2。",
        "level": "optional"
      },
      {
        "id": "sr_o_asset_owner",
        "name": "建设完成后通知资产责任人复核",
        "rule": "自动建设完成后通知对应资产责任人复核并留痕。",
        "level": "optional"
      }
    ],
    "canvas": {
      "width": 3708,
      "height": 934,
      "nodeW": 228,
      "nodeH": 150
    },
    "layout": {
      "sr_start": {
        "x": 24,
        "y": 24
      },
      "sr_check_dep": {
        "x": 310,
        "y": 24
      },
      "sr_gap_list": {
        "x": 596,
        "y": 24
      },
      "sr_gap_cond": {
        "x": 882,
        "y": 24
      },
      "sr_prompt_doc": {
        "x": 1168,
        "y": 24
      },
      "sr_user_confirm": {
        "x": 1454,
        "y": 24
      },
      "sr_mode": {
        "x": 1740,
        "y": 24
      },
      "sr_build_model": {
        "x": 2026,
        "y": 24
      },
      "sr_build_data": {
        "x": 2026,
        "y": 208
      },
      "sr_build_metric": {
        "x": 2026,
        "y": 392
      },
      "sr_build_kg": {
        "x": 2026,
        "y": 576
      },
      "sr_manual_guide": {
        "x": 2026,
        "y": 760
      },
      "sr_build_join": {
        "x": 2312,
        "y": 392
      },
      "sr_check_result": {
        "x": 2312,
        "y": 208
      },
      "sr_build_fail": {
        "x": 2598,
        "y": 576
      },
      "sr_verify": {
        "x": 2884,
        "y": 208
      },
      "sr_verify_cond": {
        "x": 3170,
        "y": 208
      },
      "sr_gap_stop": {
        "x": 3456,
        "y": 24
      },
      "sr_return": {
        "x": 3456,
        "y": 208
      }
    },
    "counts": {
      "nodes": 19,
      "edges": 25
    }
  },
  "std_strategy_match": {
    "flowId": "std_strategy_match",
    "templateKey": "strategy_match",
    "name": "策略匹配与消费流程",
    "shortName": "匹配消费",
    "categoryKey": "strategy_match",
    "category": "策略匹配与消费",
    "description": "统一承接用户或其他 Agent 的策略请求，先匹配属性、再校验适用条件与版本依赖，按四类匹配结果返回候选/请求选择/可调整/明确报错，并经消费入口与快照复核输出策略建议。",
    "goal": "让用户或其他 Agent 查询、匹配并消费已有策略，返回策略内容、版本、适用条件、来源与可信度",
    "triggerMode": "用户或其他 Agent 请求（演示）",
    "tags": [
      "策略全生命周期",
      "匹配不等于适用",
      "四类匹配结果"
    ],
    "trunk": [
      "消费请求",
      "AI 理解需求",
      "并行检索",
      "候选策略汇总去重",
      "属性匹配",
      "适用条件分析",
      "唯一 / 多个 / 部分 / 无匹配",
      "用户或调用方确认",
      "返回策略和版本",
      "记录消费回执"
    ],
    "templateType": "system_preset",
    "systemPreset": true,
    "source": "系统内置",
    "owner": "系统",
    "ownerLabel": "系统",
    "lastModifiedBy": "系统",
    "createdAt": "2026-12-20 09:20",
    "updatedAt": "2026-12-20 09:20",
    "version": "1.0",
    "status": "published",
    "publishedVersion": "1.0",
    "draftVersion": null,
    "disabledVersion": null,
    "derivedFrom": null,
    "enabledOptionalControls": [],
    "contract": {
      "inputs": [
        "请求方身份",
        "请求参数（对象/范围/用途）"
      ],
      "outputs": [
        "策略建议（来源/版本/适用条件/证据/可信度）或明确错误码"
      ]
    },
    "versions": [
      {
        "version": "1.0",
        "status": "published",
        "publishedAt": "2026-12-20 09:20",
        "note": "系统标准模板首次发布",
        "modifiedBy": "系统"
      }
    ],
    "promptDoc": null,
    "matchAttrs": [
      "策略目标",
      "适用场景",
      "业务对象",
      "约束条件",
      "输入数据要求",
      "输出结果类型",
      "时间条件",
      "来源和版本",
      "当前状态",
      "可信度",
      "适用范围说明"
    ],
    "matchResults": [
      {
        "key": "unique",
        "name": "唯一匹配",
        "desc": "返回 1 条候选策略；仍须校验适用条件与版本依赖，匹配到不等于自动适用。"
      },
      {
        "key": "multi",
        "name": "多个匹配",
        "desc": "返回候选列表并请求用户或调用方确认选择，不得静默任选。"
      },
      {
        "key": "partial",
        "name": "部分匹配",
        "desc": "返回可调整策略，并明确说明缺少哪些条件（场景/数据/时间/约束等）。"
      },
      {
        "key": "none",
        "name": "无匹配",
        "desc": "明确返回无法匹配与原因；只有无匹配时才可进入新建策略或策略生成与共建流程。"
      }
    ],
    "matchResultsNote": "任何消费方都必须得到策略版本、来源、适用条件、可信度和限制说明；不得因匹配成功自动发布、启用或执行策略。",
    "feedbackSources": null,
    "states": null,
    "statesNote": null,
    "hardExits": null,
    "jumpBack": [
      {
        "toFlowId": "std_strategy_build",
        "toName": "策略生成与共建流程",
        "nodeId": "sb_start",
        "nodeTitle": "接收用户需求 / 指标结果",
        "label": "无匹配 → 进入新建/共建策略"
      },
      {
        "toFlowId": "std_strategy_monitor",
        "toName": "策略运行监控与审计流程",
        "nodeId": "smon_start",
        "nodeTitle": "接收已确认采用的策略",
        "label": "策略被消费执行后进入监控"
      },
      {
        "toFlowId": "std_strategy_iterate",
        "toName": "策略迭代与复盘流程",
        "nodeId": "si_start",
        "nodeTitle": "读取执行结果",
        "label": "执行结果进入迭代与复盘"
      }
    ],
    "usageCount": 36,
    "lastRunStatus": "success",
    "runs": [
      {
        "runId": "run-sm-20261223-01",
        "traceId": "tr-sm-4d8e11",
        "at": "2026-12-23 20:55",
        "trigger": "其他 Agent 调用",
        "version": "1.0",
        "status": "success",
        "result": "唯一匹配候选策略，返回带五要素的策略建议",
        "duration": "1.8s（模拟）",
        "mode": "演示模拟"
      },
      {
        "runId": "run-sm-20261223-02",
        "traceId": "tr-sm-9a2c07",
        "at": "2026-12-23 18:20",
        "trigger": "策略生成与共建子流程",
        "version": "1.0",
        "status": "warning",
        "result": "多个匹配 → 返回候选列表并请求选择，未静默任选",
        "duration": "1.2s（模拟）",
        "mode": "演示模拟"
      },
      {
        "runId": "run-sm-20261222-03",
        "traceId": "tr-sm-1e6d52",
        "at": "2026-12-22 14:10",
        "trigger": "其他 Agent 调用",
        "version": "1.0",
        "status": "failed",
        "result": "无匹配 → 返回 STRATEGY_NOT_FOUND，未返回建议",
        "duration": "0.9s（模拟）",
        "mode": "演示模拟"
      }
    ],
    "exceptions": [
      {
        "at": "2026-12-22 14:10",
        "nodeId": "sm_no_match",
        "node": "返回无法匹配（明确报错）",
        "code": "STRATEGY_NOT_FOUND",
        "desc": "请求对象超出所有策略生效范围",
        "exitCondition": "无匹配 → 明确返回失败",
        "handling": "返回错误码与原因，记录调用结果",
        "status": "已终止"
      },
      {
        "at": "2026-12-23 11:05",
        "nodeId": "sm_ver_error",
        "node": "版本/依赖不可用（明确报错）",
        "code": "STRATEGY_VERSION_UNAVAILABLE",
        "desc": "策略 v1 依赖的指标口径 v2 已停用",
        "exitCondition": "固定版本依赖不可用 → 终止",
        "handling": "明确报错，不静默切换到其他版本",
        "status": "已终止"
      }
    ],
    "trace": {
      "traceId": "tr-sm-4d8e11",
      "title": "策略建议 → 请求与适用条件反向追溯",
      "summary": "从返回的策略建议反查请求参数、策略版本、适用条件校验与快照复核。",
      "steps": [
        {
          "nodeId": "sm_output",
          "node": "输出策略建议",
          "fact": "返回策略建议，包含来源、版本 v1.0、适用条件、证据与可信度 0.86",
          "evidence": "消费追踪号 cons-20261223-01"
        },
        {
          "nodeId": "sm_review",
          "node": "复核输入数据快照",
          "fact": "输入快照 supply-promo-v2 与适用条件一致",
          "evidence": "审计复核快照 snap-check-778"
        },
        {
          "nodeId": "sm_consume",
          "node": "调用策略消费流程",
          "fact": "按固定版本 v1.0 消费策略，未读取页面内部状态",
          "evidence": "消费入口记录 entry-20261223-55"
        },
        {
          "nodeId": "sm_check_cond",
          "node": "校验策略适用条件",
          "fact": "工厂 1200、物料 10000003、W40 均在适用范围内",
          "evidence": "适用性校验结果 apply-ok"
        },
        {
          "nodeId": "sm_parse",
          "node": "解析请求参数",
          "fact": "请求方：Agent-计划编排；用途：备料排产",
          "evidence": "请求上下文 req-20261223-09"
        }
      ]
    },
    "defs": {
      "1.0": {
        "flowId": "std_strategy_match",
        "templateKey": "strategy_match",
        "name": "策略匹配与消费流程",
        "purpose": "统一承接用户或其他 Agent 的策略请求，先匹配属性、再校验适用条件与版本依赖，按四类匹配结果返回候选/请求选择/可调整/明确报错，并经消费入口与快照复核输出策略建议。",
        "templateType": "system_preset",
        "source": "系统预置",
        "version": "1.0",
        "owner": "系统",
        "ownerLabel": "系统（预置）",
        "enabledOptionalControls": [],
        "nodes": [
          {
            "id": "sm_start",
            "type": "start",
            "title": "接收消费请求",
            "executor": "策略消费入口",
            "system": "企业AI平台",
            "inputs": [
              "请求方身份",
              "请求参数（对象/范围/用途）"
            ],
            "outputs": [
              "请求上下文"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "非登记入口/缺参 → 拒绝并记录",
            "versionRef": "@self",
            "description": "其他 Agent 和用户统一通过策略消费入口调用，不直接读取策略页面内部状态。",
            "controls": [
              "sm_c_entry",
              "sm_c_contract"
            ],
            "position": {
              "c": 0,
              "r": 0
            },
            "no": 1,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "统一策略消费入口",
              "输入输出契约门禁"
            ],
            "precondition": "由用户或上游模块发起（起始节点）",
            "failureHandling": "非登记入口/缺参 → 拒绝并记录",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_parse",
            "type": "agent",
            "title": "AI 理解需求并提取语义",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "消费请求（用户或其他 Agent）",
              "请求参数与上下文"
            ],
            "outputs": [
              "结构化检索条件",
              "语义检索要点",
              "待确认字段清单"
            ],
            "timeout": "30s",
            "retry": "最多 2 次",
            "exception": "无法理解请求或关键条件缺失 → 明确提示补充，不猜测匹配",
            "versionRef": "@self",
            "description": "由主 Agent 理解消费请求的自然语言/结构化参数，提取目标、场景、业务对象、约束、时间与期望输出，形成可检索语义与结构化条件；不确定字段标注待确认。",
            "controls": [
              "sm_c_entry"
            ],
            "position": {
              "c": 0,
              "r": 1
            },
            "no": 2,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "统一策略消费入口"
            ],
            "precondition": "前置节点「接收消费请求」完成后，输入：消费请求（用户或其他 Agent）、请求参数与上下文",
            "failureHandling": "无法理解请求或关键条件缺失 → 明确提示补充，不猜测匹配",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略匹配与消费流程 · AI 理解需求并提取语义",
              "sourceTemplate": "策略匹配与消费流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sm_parse",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sm_index",
            "type": "branch_parallel",
            "title": "并行检索候选策略",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "结构化检索条件",
              "语义检索要点",
              "策略索引与历史策略"
            ],
            "outputs": [
              "多路候选策略集合（含来源与版本）"
            ],
            "timeout": "20s",
            "retry": "2 次（只读）",
            "exception": "任一路检索不可用 → 明确报错/标注缺失，不静默回退",
            "versionRef": "@self",
            "description": "并行检索策略索引、目标/场景标签、语义、知识图谱关联与历史策略；各路检索结果统一记录来源与版本，任一路不可用必须明确报错，不静默回退。",
            "controls": [
              "sm_c_silent"
            ],
            "position": {
              "c": 0,
              "r": 2
            },
            "no": 3,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "禁止静默切换"
            ],
            "precondition": "前置节点「AI 理解需求并提取语义」完成后，输入：结构化检索条件、语义检索要点、策略索引与历史策略",
            "failureHandling": "任一路检索不可用 → 明确报错/标注缺失，不静默回退",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_match_attr",
            "type": "data_process",
            "title": "按匹配属性逐项匹配",
            "executor": "策略匹配服务",
            "system": "企业AI平台",
            "inputs": [
              "候选策略索引项",
              "请求对象/范围/用途"
            ],
            "outputs": [
              "属性匹配结果",
              "匹配类型初判"
            ],
            "timeout": "20s",
            "retry": "不重试",
            "exception": "属性缺失 → 标记部分匹配/无匹配",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_apply",
              "sm_c_no_auto_apply"
            ],
            "position": {
              "c": 0,
              "r": 3
            },
            "no": 4,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "匹配不等于适用",
              "匹配成功不等于自动适用/执行"
            ],
            "precondition": "前置节点「候选策略汇总与去重」完成后，输入：候选策略索引项、请求对象/范围/用途",
            "failureHandling": "属性缺失 → 标记部分匹配/无匹配",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_check_cond",
            "type": "condition",
            "title": "适用条件分析",
            "executor": "策略匹配服务",
            "system": "企业AI平台",
            "inputs": [
              "属性匹配结果",
              "策略适用条件"
            ],
            "outputs": [
              "适用性校验结果（适用/不适用+原因）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "适用条件无法校验 → 按不适用处理并记录",
            "versionRef": "@self",
            "description": "匹配 ≠ 适用：逐条核对生效时间、工厂/物料范围、前提条件；不适用时匹配结果降级为部分匹配或无匹配。",
            "controls": [
              "sm_c_apply",
              "sm_c_no_match",
              "sm_c_no_match_entry"
            ],
            "position": {
              "c": 1,
              "r": 0
            },
            "no": 5,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "匹配不等于适用",
              "无匹配明确报错",
              "无匹配才可进入新建/共建"
            ],
            "precondition": "前置节点「按匹配属性逐项匹配」完成后，输入：属性匹配结果、策略适用条件",
            "failureHandling": "适用条件无法校验 → 按不适用处理并记录",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_check_ver",
            "type": "condition",
            "title": "检查策略版本与依赖",
            "executor": "策略匹配服务",
            "system": "企业AI平台",
            "inputs": [
              "策略版本号",
              "依赖模型/指标版本"
            ],
            "outputs": [
              "版本与依赖校验结果"
            ],
            "timeout": "15s",
            "retry": "不重试",
            "exception": "版本或依赖不可用 → 明确报错，禁止静默切换版本",
            "versionRef": "@self",
            "description": "核对固定版本与依赖可用性；版本缺失或依赖不满足 → 走明确报错分支。",
            "controls": [
              "sm_c_version",
              "sm_c_silent"
            ],
            "position": {
              "c": 1,
              "r": 1
            },
            "no": 6,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本固定并检查依赖",
              "禁止静默切换"
            ],
            "precondition": "前置节点「适用条件分析」完成后，输入：策略版本号、依赖模型/指标版本",
            "failureHandling": "版本或依赖不可用 → 明确报错，禁止静默切换版本",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_decision",
            "type": "branch_single",
            "title": "判断匹配结果",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "适用性校验结果",
              "版本与依赖校验结果"
            ],
            "outputs": [
              "匹配分支：唯一/多个/部分/无"
            ],
            "timeout": "5s",
            "retry": "不重试",
            "exception": "匹配类型缺失 → 返回无法匹配",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_apply",
              "sm_c_multi",
              "sm_c_no_auto_apply",
              "sm_c_no_match_entry"
            ],
            "position": {
              "c": 1,
              "r": 2
            },
            "no": 7,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "匹配不等于适用",
              "多策略禁止静默任选",
              "匹配成功不等于自动适用/执行",
              "无匹配才可进入新建/共建"
            ],
            "precondition": "前置节点「检查策略版本与依赖」完成后，输入：适用性校验结果、版本与依赖校验结果",
            "failureHandling": "匹配类型缺失 → 返回无法匹配",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_ver_error",
            "type": "exception",
            "title": "版本/依赖不可用（明确报错）",
            "executor": "策略消费服务",
            "system": "企业AI平台",
            "inputs": [
              "版本与依赖校验结果"
            ],
            "outputs": [
              "错误码 STRATEGY_VERSION_UNAVAILABLE",
              "失败原因"
            ],
            "timeout": "—",
            "retry": "不重试（禁止静默换版本）",
            "exception": "退出条件：固定版本或依赖不可用 → 终止并报错",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_version",
              "sm_c_no_match",
              "sm_c_exit"
            ],
            "position": {
              "c": 1,
              "r": 3
            },
            "exitCondition": "固定版本或依赖不可用 → 终止并报错",
            "no": 8,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本固定并检查依赖",
              "无匹配明确报错",
              "退出条件必须停止",
              "失败处理节点"
            ],
            "precondition": "前置节点「检查策略版本与依赖」完成后，输入：版本与依赖校验结果",
            "failureHandling": "退出条件：固定版本或依赖不可用 → 终止并报错",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_ret_unique",
            "type": "policy_call",
            "title": "唯一匹配：返回候选策略",
            "executor": "策略消费服务",
            "system": "企业AI平台",
            "inputs": [
              "唯一匹配策略",
              "适用性校验结果"
            ],
            "outputs": [
              "候选策略（含来源/版本/适用条件/证据/可信度）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "结果封装缺字段 → 阻断返回",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_envelope",
              "sm_c_version",
              "sm_c_no_auto_apply"
            ],
            "position": {
              "c": 2,
              "r": 0
            },
            "no": 9,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "返回结果必须带五要素",
              "版本固定并检查依赖",
              "匹配成功不等于自动适用/执行"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：唯一匹配策略、适用性校验结果",
            "failureHandling": "结果封装缺字段 → 阻断返回",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略匹配与消费流程 · 唯一匹配：返回候选策略",
              "sourceTemplate": "策略匹配与消费流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sm_ret_unique",
              "nodeType": "policy_call",
              "executor": "策略消费服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sm_ret_multi",
            "type": "human_confirm",
            "title": "多个匹配：返回候选列表并请求选择",
            "executor": "请求方（人工或发起 Agent）",
            "system": "企业AI平台",
            "inputs": [
              "多个候选策略",
              "候选差异与适用条件"
            ],
            "outputs": [
              "用户选定的策略版本"
            ],
            "timeout": "人工选择（不计超时）",
            "retry": "不重试",
            "exception": "未选择 → 挂起等待，不静默任选",
            "versionRef": "@self",
            "description": "多个策略时返回候选列表并请求选择；系统不得静默任选。",
            "controls": [
              "sm_c_multi",
              "sm_c_envelope",
              "sm_c_no_auto_apply"
            ],
            "position": {
              "c": 2,
              "r": 1
            },
            "no": 10,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "多策略禁止静默任选",
              "返回结果必须带五要素",
              "匹配成功不等于自动适用/执行",
              "人工确认节点"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：多个候选策略、候选差异与适用条件",
            "failureHandling": "未选择 → 挂起等待，不静默任选",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_ret_partial",
            "type": "policy_call",
            "title": "部分匹配：返回可调整策略",
            "executor": "策略消费服务",
            "system": "企业AI平台",
            "inputs": [
              "部分匹配策略",
              "不适用原因"
            ],
            "outputs": [
              "可调整策略 + 调整项（带版本/证据）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "不可调整 → 返回无法匹配",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_envelope",
              "sm_c_apply",
              "sm_c_no_auto_apply"
            ],
            "position": {
              "c": 2,
              "r": 2
            },
            "no": 11,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "返回结果必须带五要素",
              "匹配不等于适用",
              "匹配成功不等于自动适用/执行"
            ],
            "precondition": "前置节点「适用条件分析 / 判断匹配结果」完成后，输入：部分匹配策略、不适用原因",
            "failureHandling": "不可调整 → 返回无法匹配",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略匹配与消费流程 · 部分匹配：返回可调整策略",
              "sourceTemplate": "策略匹配与消费流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sm_ret_partial",
              "nodeType": "policy_call",
              "executor": "策略消费服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sm_no_match",
            "type": "exception",
            "title": "无匹配：明确返回无法匹配",
            "executor": "策略消费服务",
            "system": "企业AI平台",
            "inputs": [
              "无匹配说明",
              "适用条件校验结果"
            ],
            "outputs": [
              "错误码 STRATEGY_NOT_FOUND",
              "无法匹配原因"
            ],
            "timeout": "—",
            "retry": "不重试",
            "exception": "退出条件：无匹配 → 明确返回失败，不返回建议",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_no_match",
              "sm_c_exit",
              "sm_c_no_match_entry"
            ],
            "position": {
              "c": 2,
              "r": 3
            },
            "exitCondition": "无匹配 → 返回错误码并终止，不返回建议",
            "no": 12,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "无匹配明确报错",
              "退出条件必须停止",
              "无匹配才可进入新建/共建",
              "失败处理节点"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：无匹配说明、适用条件校验结果",
            "failureHandling": "退出条件：无匹配 → 明确返回失败，不返回建议",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_consume",
            "type": "policy_call",
            "title": "返回策略内容和版本",
            "executor": "策略消费流程",
            "system": "企业AI平台",
            "inputs": [
              "选定/唯一/可调整策略版本",
              "请求上下文"
            ],
            "outputs": [
              "策略消费结果",
              "消费追踪号"
            ],
            "timeout": "30s",
            "retry": "最多 1 次（幂等）",
            "exception": "消费失败 → 明确报错并记录",
            "versionRef": "strategy-consume@v1.0",
            "description": "",
            "controls": [
              "sm_c_entry",
              "sm_c_version"
            ],
            "position": {
              "c": 3,
              "r": 0
            },
            "no": 13,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "统一策略消费入口",
              "版本固定并检查依赖"
            ],
            "precondition": "前置节点「用户或调用方确认」完成后，输入：选定/唯一/可调整策略版本、请求上下文",
            "failureHandling": "消费失败 → 明确报错并记录",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略匹配与消费流程 · 返回策略内容和版本",
              "sourceTemplate": "策略匹配与消费流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sm_consume",
              "nodeType": "policy_call",
              "executor": "策略消费流程",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sm_review",
            "type": "agent",
            "title": "复核输入数据快照",
            "executor": "审计 Agent",
            "system": "企业AI平台",
            "inputs": [
              "策略消费结果",
              "输入数据快照版本"
            ],
            "outputs": [
              "快照一致性结论",
              "证据引用与可信度"
            ],
            "timeout": "30s",
            "retry": "1 次（只读）",
            "exception": "快照不一致/缺失 → 阻断输出并记录",
            "versionRef": "@self",
            "description": "复核输入数据快照与策略适用条件一致，补齐证据引用与可信度。",
            "controls": [
              "sm_c_envelope",
              "sm_c_contract"
            ],
            "position": {
              "c": 3,
              "r": 1
            },
            "no": 14,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "返回结果必须带五要素",
              "输入输出契约门禁"
            ],
            "precondition": "前置节点「返回策略内容和版本」完成后，输入：策略消费结果、输入数据快照版本",
            "failureHandling": "快照不一致/缺失 → 阻断输出并记录",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略匹配与消费流程 · 复核输入数据快照",
              "sourceTemplate": "策略匹配与消费流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sm_review",
              "nodeType": "agent",
              "executor": "审计 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sm_output",
            "type": "policy_call",
            "title": "返回策略建议与版本",
            "executor": "策略消费服务",
            "system": "企业AI平台",
            "inputs": [
              "策略消费结果",
              "快照复核结论"
            ],
            "outputs": [
              "策略建议（正文）",
              "来源/版本/适用条件/证据/可信度"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "缺来源/版本/证据 → 阻断输出，不返回裸建议",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_envelope",
              "sm_c_version",
              "sm_c_no_auto_apply"
            ],
            "position": {
              "c": 3,
              "r": 2
            },
            "no": 15,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "返回结果必须带五要素",
              "版本固定并检查依赖",
              "匹配成功不等于自动适用/执行"
            ],
            "precondition": "前置节点「复核输入数据快照」完成后，输入：策略消费结果、快照复核结论",
            "failureHandling": "缺来源/版本/证据 → 阻断输出，不返回裸建议",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略匹配与消费流程 · 返回策略建议与版本",
              "sourceTemplate": "策略匹配与消费流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sm_output",
              "nodeType": "policy_call",
              "executor": "策略消费服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sm_record",
            "type": "end",
            "title": "记录消费回执",
            "executor": "调用记录服务",
            "system": "企业AI平台",
            "inputs": [
              "策略建议或错误码",
              "请求上下文/追踪号"
            ],
            "outputs": [
              "调用记录（成功/失败）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "记录失败 → 告警并保留追踪号",
            "versionRef": "@self",
            "description": "流程出口：无论成功、无匹配还是版本不可用，都记录调用结果与原因。",
            "controls": [
              "sm_c_entry"
            ],
            "position": {
              "c": 3,
              "r": 3
            },
            "no": 16,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "统一策略消费入口"
            ],
            "precondition": "前置节点「无匹配：明确返回无法匹配 / 版本/依赖不可用（明确报错） / 返回策略建议与版本」完成后，输入：策略建议或错误码、请求上下文/追踪号",
            "failureHandling": "记录失败 → 告警并保留追踪号",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_merge",
            "type": "data_process",
            "title": "候选策略汇总与去重",
            "executor": "数据处理服务",
            "system": "企业AI平台",
            "inputs": [
              "多路候选策略集合（含来源与版本）"
            ],
            "outputs": [
              "去重后的候选策略集合（含来源、版本、命中依据）"
            ],
            "timeout": "15s",
            "retry": "不重试",
            "exception": "汇总/去重失败 → 明确报错并停止，不静默丢弃候选",
            "versionRef": "@self",
            "description": "汇总并行检索得到的候选策略，按策略 ID + 版本去重并保留来源；记录每条候选的命中依据与版本号，形成可追溯候选集合。",
            "controls": [
              "sm_c_no_auto_apply",
              "sm_c_silent"
            ],
            "position": {
              "c": 0,
              "r": 4
            },
            "precondition": "并行检索完成，候选策略集合及来源版本已返回",
            "no": 17,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "匹配成功不等于自动适用/执行",
              "禁止静默切换"
            ],
            "failureHandling": "汇总/去重失败 → 明确报错并停止，不静默丢弃候选",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_confirm",
            "type": "human_confirm",
            "title": "用户或调用方确认",
            "executor": "用户 / 调用方",
            "system": "企业AI平台",
            "inputs": [
              "匹配结果（唯一/多个/部分）",
              "策略内容、版本、适用条件、来源与可信度"
            ],
            "outputs": [
              "确认采用记录（确认人/调用方、选择结果、时间）"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "用户或调用方未确认 → 保持等待，不返回策略、不进入消费",
            "versionRef": "@self",
            "description": "向用户或调用方展示匹配结果、策略内容、版本、适用条件、来源与可信度，由其确认是否采用；多个匹配必须明确选择其一，不得静默任选，匹配成功也不等于自动适用或执行。",
            "controls": [
              "sm_c_multi",
              "sm_c_no_auto_apply",
              "sm_c_envelope"
            ],
            "position": {
              "c": 2,
              "r": 4
            },
            "precondition": "匹配结果、策略版本、适用条件与来源已完整展示",
            "exitCondition": "用户或调用方未确认 → 不得返回策略或进入消费",
            "no": 18,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "多策略禁止静默任选",
              "匹配成功不等于自动适用/执行",
              "返回结果必须带五要素",
              "人工确认节点"
            ],
            "failureHandling": "用户或调用方未确认 → 保持等待，不返回策略、不进入消费",
            "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          }
        ],
        "edges": [
          {
            "from": "sm_start",
            "to": "sm_parse",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sm_parse",
            "to": "sm_index",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sm_match_attr",
            "to": "sm_check_cond",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sm_check_cond",
            "to": "sm_check_ver",
            "label": "适用 / 记录校验结果",
            "kind": "flow"
          },
          {
            "from": "sm_check_cond",
            "to": "sm_ret_partial",
            "label": "不适用：降级为可调整策略",
            "kind": "branch"
          },
          {
            "from": "sm_check_ver",
            "to": "sm_decision",
            "label": "版本与依赖可用",
            "kind": "branch"
          },
          {
            "from": "sm_check_ver",
            "to": "sm_ver_error",
            "label": "版本/依赖不可用",
            "kind": "exit"
          },
          {
            "from": "sm_decision",
            "to": "sm_ret_unique",
            "label": "唯一匹配",
            "kind": "branch"
          },
          {
            "from": "sm_decision",
            "to": "sm_ret_multi",
            "label": "多个匹配",
            "kind": "branch"
          },
          {
            "from": "sm_decision",
            "to": "sm_ret_partial",
            "label": "部分匹配",
            "kind": "branch"
          },
          {
            "from": "sm_decision",
            "to": "sm_no_match",
            "label": "无匹配",
            "kind": "branch"
          },
          {
            "from": "sm_no_match",
            "to": "sm_record",
            "label": "记录未匹配（不返回建议）",
            "kind": "exit"
          },
          {
            "from": "sm_ver_error",
            "to": "sm_record",
            "label": "记录失败原因",
            "kind": "exit"
          },
          {
            "from": "sm_consume",
            "to": "sm_review",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sm_review",
            "to": "sm_output",
            "label": "一致",
            "kind": "flow"
          },
          {
            "from": "sm_output",
            "to": "sm_record",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sm_index",
            "to": "sm_merge",
            "label": "多路候选汇合"
          },
          {
            "from": "sm_merge",
            "to": "sm_match_attr",
            "label": "候选集合去重后"
          },
          {
            "from": "sm_ret_unique",
            "to": "sm_confirm",
            "label": "待确认采用"
          },
          {
            "from": "sm_ret_multi",
            "to": "sm_confirm",
            "label": "用户选定候选后"
          },
          {
            "from": "sm_ret_partial",
            "to": "sm_confirm",
            "label": "确认调整后"
          },
          {
            "from": "sm_confirm",
            "to": "sm_consume",
            "label": "确认采用后返回策略"
          }
        ],
        "controls": [
          {
            "id": "sm_c_apply",
            "name": "匹配不等于适用",
            "level": "mandatory",
            "rule": "匹配后必须校验适用条件；不适用时不得直接返回建议。"
          },
          {
            "id": "sm_c_multi",
            "name": "多策略禁止静默任选",
            "level": "mandatory",
            "rule": "多个匹配返回候选列表并请求选择，不得静默任选。"
          },
          {
            "id": "sm_c_envelope",
            "name": "返回结果必须带五要素",
            "level": "mandatory",
            "rule": "策略返回结果必须携带来源、版本、适用条件、证据和可信度。"
          },
          {
            "id": "sm_c_entry",
            "name": "统一策略消费入口",
            "level": "mandatory",
            "rule": "其他 Agent 统一通过策略消费入口调用，不直接读取策略页面内部状态。"
          },
          {
            "id": "sm_c_version",
            "name": "版本固定并检查依赖",
            "level": "mandatory",
            "rule": "版本必须冻结；固定版本或依赖不可用时明确报错。"
          },
          {
            "id": "sm_c_no_match",
            "name": "无匹配明确报错",
            "level": "mandatory",
            "rule": "无匹配、版本不可用不得伪造建议或静默降级。"
          },
          {
            "id": "sm_c_contract",
            "name": "输入输出契约门禁",
            "level": "mandatory",
            "rule": "关键节点缺少输入或输出契约时禁止发布。"
          },
          {
            "id": "sm_c_silent",
            "name": "禁止静默切换",
            "level": "mandatory",
            "rule": "不允许静默切换能力、版本或数据来源。"
          },
          {
            "id": "sm_c_exit",
            "name": "退出条件必须停止",
            "level": "mandatory",
            "rule": "无匹配或版本不可用等终止条件触发后必须停止并记录。"
          },
          {
            "id": "sm_c_no_auto_apply",
            "name": "匹配成功不等于自动适用/执行",
            "rule": "匹配成功只返回带五要素的建议或候选；不得自动发布、启用或执行策略；后续确认由用户或调用方完成。",
            "level": "mandatory"
          },
          {
            "id": "sm_c_no_match_entry",
            "name": "无匹配才可进入新建/共建",
            "rule": "仅当匹配结果为“无匹配”时才可进入新建策略或策略生成与共建流程；部分匹配必须说明缺少的条件。",
            "level": "mandatory"
          }
        ],
        "optionalControls": [
          {
            "id": "sm_o_cache",
            "name": "只读结果短期缓存",
            "rule": "允许缓存只读策略结果，但必须携带来源与固定版本。"
          },
          {
            "id": "sm_o_audit",
            "name": "输出前第二复核人签核",
            "rule": "策略建议输出前增加第二复核人签核。"
          }
        ],
        "contract": {
          "inputs": [
            "请求方身份",
            "请求参数（对象/范围/用途）"
          ],
          "outputs": [
            "策略建议（来源/版本/适用条件/证据/可信度）或明确错误码"
          ]
        },
        "usageCount": 36,
        "lastRunStatus": "success",
        "runs": [
          {
            "runId": "run-sm-20261223-01",
            "traceId": "tr-sm-4d8e11",
            "at": "2026-12-23 20:55",
            "trigger": "其他 Agent 调用",
            "version": "1.0",
            "status": "success",
            "result": "唯一匹配候选策略，返回带五要素的策略建议",
            "duration": "1.8s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-sm-20261223-02",
            "traceId": "tr-sm-9a2c07",
            "at": "2026-12-23 18:20",
            "trigger": "策略生成与共建子流程",
            "version": "1.0",
            "status": "warning",
            "result": "多个匹配 → 返回候选列表并请求选择，未静默任选",
            "duration": "1.2s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-sm-20261222-03",
            "traceId": "tr-sm-1e6d52",
            "at": "2026-12-22 14:10",
            "trigger": "其他 Agent 调用",
            "version": "1.0",
            "status": "failed",
            "result": "无匹配 → 返回 STRATEGY_NOT_FOUND，未返回建议",
            "duration": "0.9s（模拟）",
            "mode": "演示模拟"
          }
        ],
        "exceptions": [
          {
            "at": "2026-12-22 14:10",
            "nodeId": "sm_no_match",
            "node": "返回无法匹配（明确报错）",
            "code": "STRATEGY_NOT_FOUND",
            "desc": "请求对象超出所有策略生效范围",
            "exitCondition": "无匹配 → 明确返回失败",
            "handling": "返回错误码与原因，记录调用结果",
            "status": "已终止"
          },
          {
            "at": "2026-12-23 11:05",
            "nodeId": "sm_ver_error",
            "node": "版本/依赖不可用（明确报错）",
            "code": "STRATEGY_VERSION_UNAVAILABLE",
            "desc": "策略 v1 依赖的指标口径 v2 已停用",
            "exitCondition": "固定版本依赖不可用 → 终止",
            "handling": "明确报错，不静默切换到其他版本",
            "status": "已终止"
          }
        ],
        "trace": {
          "traceId": "tr-sm-4d8e11",
          "title": "策略建议 → 请求与适用条件反向追溯",
          "summary": "从返回的策略建议反查请求参数、策略版本、适用条件校验与快照复核。",
          "steps": [
            {
              "nodeId": "sm_output",
              "node": "输出策略建议",
              "fact": "返回策略建议，包含来源、版本 v1.0、适用条件、证据与可信度 0.86",
              "evidence": "消费追踪号 cons-20261223-01"
            },
            {
              "nodeId": "sm_review",
              "node": "复核输入数据快照",
              "fact": "输入快照 supply-promo-v2 与适用条件一致",
              "evidence": "审计复核快照 snap-check-778"
            },
            {
              "nodeId": "sm_consume",
              "node": "调用策略消费流程",
              "fact": "按固定版本 v1.0 消费策略，未读取页面内部状态",
              "evidence": "消费入口记录 entry-20261223-55"
            },
            {
              "nodeId": "sm_check_cond",
              "node": "校验策略适用条件",
              "fact": "工厂 1200、物料 10000003、W40 均在适用范围内",
              "evidence": "适用性校验结果 apply-ok"
            },
            {
              "nodeId": "sm_parse",
              "node": "解析请求参数",
              "fact": "请求方：Agent-计划编排；用途：备料排产",
              "evidence": "请求上下文 req-20261223-09"
            }
          ]
        },
        "canvas": {
          "width": 1134,
          "height": 934,
          "nodeW": 228,
          "nodeH": 150
        },
        "layout": {
          "sm_start": {
            "x": 24,
            "y": 24
          },
          "sm_parse": {
            "x": 24,
            "y": 208
          },
          "sm_index": {
            "x": 24,
            "y": 392
          },
          "sm_match_attr": {
            "x": 24,
            "y": 576
          },
          "sm_check_cond": {
            "x": 310,
            "y": 24
          },
          "sm_check_ver": {
            "x": 310,
            "y": 208
          },
          "sm_decision": {
            "x": 310,
            "y": 392
          },
          "sm_ver_error": {
            "x": 310,
            "y": 576
          },
          "sm_ret_unique": {
            "x": 596,
            "y": 24
          },
          "sm_ret_multi": {
            "x": 596,
            "y": 208
          },
          "sm_ret_partial": {
            "x": 596,
            "y": 392
          },
          "sm_no_match": {
            "x": 596,
            "y": 576
          },
          "sm_consume": {
            "x": 882,
            "y": 24
          },
          "sm_review": {
            "x": 882,
            "y": 208
          },
          "sm_output": {
            "x": 882,
            "y": 392
          },
          "sm_record": {
            "x": 882,
            "y": 576
          },
          "sm_merge": {
            "x": 24,
            "y": 760
          },
          "sm_confirm": {
            "x": 596,
            "y": 760
          }
        },
        "counts": {
          "nodes": 18,
          "edges": 22
        },
        "matchAttrs": [
          "策略目标",
          "适用场景",
          "业务对象",
          "约束条件",
          "输入数据要求",
          "输出结果类型",
          "时间条件",
          "来源和版本",
          "当前状态",
          "可信度",
          "适用范围说明"
        ],
        "matchResults": [
          {
            "key": "unique",
            "name": "唯一匹配",
            "desc": "返回 1 条候选策略；仍须校验适用条件与版本依赖，匹配到不等于自动适用。"
          },
          {
            "key": "multi",
            "name": "多个匹配",
            "desc": "返回候选列表并请求用户或调用方确认选择，不得静默任选。"
          },
          {
            "key": "partial",
            "name": "部分匹配",
            "desc": "返回可调整策略，并明确说明缺少哪些条件（场景/数据/时间/约束等）。"
          },
          {
            "key": "none",
            "name": "无匹配",
            "desc": "明确返回无法匹配与原因；只有无匹配时才可进入新建策略或策略生成与共建流程。"
          }
        ],
        "matchResultsNote": "任何消费方都必须得到策略版本、来源、适用条件、可信度和限制说明；不得因匹配成功自动发布、启用或执行策略。",
        "shortName": "匹配消费",
        "categoryKey": "strategy_match",
        "category": "策略匹配与消费",
        "tags": [
          "策略全生命周期",
          "匹配不等于适用",
          "四类匹配结果"
        ],
        "triggerMode": "用户或其他 Agent 请求（演示）",
        "goal": "让用户或其他 Agent 查询、匹配并消费已有策略，返回策略内容、版本、适用条件、来源与可信度",
        "jumpBack": [
          {
            "toFlowId": "std_strategy_build",
            "toName": "策略生成与共建流程",
            "nodeId": "sb_start",
            "nodeTitle": "接收用户需求 / 指标结果",
            "label": "无匹配 → 进入新建/共建策略"
          },
          {
            "toFlowId": "std_strategy_monitor",
            "toName": "策略运行监控与审计流程",
            "nodeId": "smon_start",
            "nodeTitle": "接收已确认采用的策略",
            "label": "策略被消费执行后进入监控"
          },
          {
            "toFlowId": "std_strategy_iterate",
            "toName": "策略迭代与复盘流程",
            "nodeId": "si_start",
            "nodeTitle": "读取执行结果",
            "label": "执行结果进入迭代与复盘"
          }
        ],
        "trunk": [
          "消费请求",
          "AI 理解需求",
          "并行检索",
          "候选策略汇总去重",
          "属性匹配",
          "适用条件分析",
          "唯一 / 多个 / 部分 / 无匹配",
          "用户或调用方确认",
          "返回策略和版本",
          "记录消费回执"
        ]
      }
    },
    "nodes": [
      {
        "id": "sm_start",
        "type": "start",
        "title": "接收消费请求",
        "executor": "策略消费入口",
        "system": "企业AI平台",
        "inputs": [
          "请求方身份",
          "请求参数（对象/范围/用途）"
        ],
        "outputs": [
          "请求上下文"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "非登记入口/缺参 → 拒绝并记录",
        "versionRef": "@self",
        "description": "其他 Agent 和用户统一通过策略消费入口调用，不直接读取策略页面内部状态。",
        "controls": [
          "sm_c_entry",
          "sm_c_contract"
        ],
        "position": {
          "c": 0,
          "r": 0
        },
        "no": 1,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "统一策略消费入口",
          "输入输出契约门禁"
        ],
        "precondition": "由用户或上游模块发起（起始节点）",
        "failureHandling": "非登记入口/缺参 → 拒绝并记录",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_parse",
        "type": "agent",
        "title": "AI 理解需求并提取语义",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "消费请求（用户或其他 Agent）",
          "请求参数与上下文"
        ],
        "outputs": [
          "结构化检索条件",
          "语义检索要点",
          "待确认字段清单"
        ],
        "timeout": "30s",
        "retry": "最多 2 次",
        "exception": "无法理解请求或关键条件缺失 → 明确提示补充，不猜测匹配",
        "versionRef": "@self",
        "description": "由主 Agent 理解消费请求的自然语言/结构化参数，提取目标、场景、业务对象、约束、时间与期望输出，形成可检索语义与结构化条件；不确定字段标注待确认。",
        "controls": [
          "sm_c_entry"
        ],
        "position": {
          "c": 0,
          "r": 1
        },
        "no": 2,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "统一策略消费入口"
        ],
        "precondition": "前置节点「接收消费请求」完成后，输入：消费请求（用户或其他 Agent）、请求参数与上下文",
        "failureHandling": "无法理解请求或关键条件缺失 → 明确提示补充，不猜测匹配",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略匹配与消费流程 · AI 理解需求并提取语义",
          "sourceTemplate": "策略匹配与消费流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sm_parse",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sm_index",
        "type": "branch_parallel",
        "title": "并行检索候选策略",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "结构化检索条件",
          "语义检索要点",
          "策略索引与历史策略"
        ],
        "outputs": [
          "多路候选策略集合（含来源与版本）"
        ],
        "timeout": "20s",
        "retry": "2 次（只读）",
        "exception": "任一路检索不可用 → 明确报错/标注缺失，不静默回退",
        "versionRef": "@self",
        "description": "并行检索策略索引、目标/场景标签、语义、知识图谱关联与历史策略；各路检索结果统一记录来源与版本，任一路不可用必须明确报错，不静默回退。",
        "controls": [
          "sm_c_silent"
        ],
        "position": {
          "c": 0,
          "r": 2
        },
        "no": 3,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "禁止静默切换"
        ],
        "precondition": "前置节点「AI 理解需求并提取语义」完成后，输入：结构化检索条件、语义检索要点、策略索引与历史策略",
        "failureHandling": "任一路检索不可用 → 明确报错/标注缺失，不静默回退",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_match_attr",
        "type": "data_process",
        "title": "按匹配属性逐项匹配",
        "executor": "策略匹配服务",
        "system": "企业AI平台",
        "inputs": [
          "候选策略索引项",
          "请求对象/范围/用途"
        ],
        "outputs": [
          "属性匹配结果",
          "匹配类型初判"
        ],
        "timeout": "20s",
        "retry": "不重试",
        "exception": "属性缺失 → 标记部分匹配/无匹配",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_apply",
          "sm_c_no_auto_apply"
        ],
        "position": {
          "c": 0,
          "r": 3
        },
        "no": 4,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "匹配不等于适用",
          "匹配成功不等于自动适用/执行"
        ],
        "precondition": "前置节点「候选策略汇总与去重」完成后，输入：候选策略索引项、请求对象/范围/用途",
        "failureHandling": "属性缺失 → 标记部分匹配/无匹配",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_check_cond",
        "type": "condition",
        "title": "适用条件分析",
        "executor": "策略匹配服务",
        "system": "企业AI平台",
        "inputs": [
          "属性匹配结果",
          "策略适用条件"
        ],
        "outputs": [
          "适用性校验结果（适用/不适用+原因）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "适用条件无法校验 → 按不适用处理并记录",
        "versionRef": "@self",
        "description": "匹配 ≠ 适用：逐条核对生效时间、工厂/物料范围、前提条件；不适用时匹配结果降级为部分匹配或无匹配。",
        "controls": [
          "sm_c_apply",
          "sm_c_no_match",
          "sm_c_no_match_entry"
        ],
        "position": {
          "c": 1,
          "r": 0
        },
        "no": 5,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "匹配不等于适用",
          "无匹配明确报错",
          "无匹配才可进入新建/共建"
        ],
        "precondition": "前置节点「按匹配属性逐项匹配」完成后，输入：属性匹配结果、策略适用条件",
        "failureHandling": "适用条件无法校验 → 按不适用处理并记录",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_check_ver",
        "type": "condition",
        "title": "检查策略版本与依赖",
        "executor": "策略匹配服务",
        "system": "企业AI平台",
        "inputs": [
          "策略版本号",
          "依赖模型/指标版本"
        ],
        "outputs": [
          "版本与依赖校验结果"
        ],
        "timeout": "15s",
        "retry": "不重试",
        "exception": "版本或依赖不可用 → 明确报错，禁止静默切换版本",
        "versionRef": "@self",
        "description": "核对固定版本与依赖可用性；版本缺失或依赖不满足 → 走明确报错分支。",
        "controls": [
          "sm_c_version",
          "sm_c_silent"
        ],
        "position": {
          "c": 1,
          "r": 1
        },
        "no": 6,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本固定并检查依赖",
          "禁止静默切换"
        ],
        "precondition": "前置节点「适用条件分析」完成后，输入：策略版本号、依赖模型/指标版本",
        "failureHandling": "版本或依赖不可用 → 明确报错，禁止静默切换版本",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_decision",
        "type": "branch_single",
        "title": "判断匹配结果",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "适用性校验结果",
          "版本与依赖校验结果"
        ],
        "outputs": [
          "匹配分支：唯一/多个/部分/无"
        ],
        "timeout": "5s",
        "retry": "不重试",
        "exception": "匹配类型缺失 → 返回无法匹配",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_apply",
          "sm_c_multi",
          "sm_c_no_auto_apply",
          "sm_c_no_match_entry"
        ],
        "position": {
          "c": 1,
          "r": 2
        },
        "no": 7,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "匹配不等于适用",
          "多策略禁止静默任选",
          "匹配成功不等于自动适用/执行",
          "无匹配才可进入新建/共建"
        ],
        "precondition": "前置节点「检查策略版本与依赖」完成后，输入：适用性校验结果、版本与依赖校验结果",
        "failureHandling": "匹配类型缺失 → 返回无法匹配",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_ver_error",
        "type": "exception",
        "title": "版本/依赖不可用（明确报错）",
        "executor": "策略消费服务",
        "system": "企业AI平台",
        "inputs": [
          "版本与依赖校验结果"
        ],
        "outputs": [
          "错误码 STRATEGY_VERSION_UNAVAILABLE",
          "失败原因"
        ],
        "timeout": "—",
        "retry": "不重试（禁止静默换版本）",
        "exception": "退出条件：固定版本或依赖不可用 → 终止并报错",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_version",
          "sm_c_no_match",
          "sm_c_exit"
        ],
        "position": {
          "c": 1,
          "r": 3
        },
        "exitCondition": "固定版本或依赖不可用 → 终止并报错",
        "no": 8,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本固定并检查依赖",
          "无匹配明确报错",
          "退出条件必须停止",
          "失败处理节点"
        ],
        "precondition": "前置节点「检查策略版本与依赖」完成后，输入：版本与依赖校验结果",
        "failureHandling": "退出条件：固定版本或依赖不可用 → 终止并报错",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_ret_unique",
        "type": "policy_call",
        "title": "唯一匹配：返回候选策略",
        "executor": "策略消费服务",
        "system": "企业AI平台",
        "inputs": [
          "唯一匹配策略",
          "适用性校验结果"
        ],
        "outputs": [
          "候选策略（含来源/版本/适用条件/证据/可信度）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "结果封装缺字段 → 阻断返回",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_envelope",
          "sm_c_version",
          "sm_c_no_auto_apply"
        ],
        "position": {
          "c": 2,
          "r": 0
        },
        "no": 9,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "返回结果必须带五要素",
          "版本固定并检查依赖",
          "匹配成功不等于自动适用/执行"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：唯一匹配策略、适用性校验结果",
        "failureHandling": "结果封装缺字段 → 阻断返回",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略匹配与消费流程 · 唯一匹配：返回候选策略",
          "sourceTemplate": "策略匹配与消费流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sm_ret_unique",
          "nodeType": "policy_call",
          "executor": "策略消费服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sm_ret_multi",
        "type": "human_confirm",
        "title": "多个匹配：返回候选列表并请求选择",
        "executor": "请求方（人工或发起 Agent）",
        "system": "企业AI平台",
        "inputs": [
          "多个候选策略",
          "候选差异与适用条件"
        ],
        "outputs": [
          "用户选定的策略版本"
        ],
        "timeout": "人工选择（不计超时）",
        "retry": "不重试",
        "exception": "未选择 → 挂起等待，不静默任选",
        "versionRef": "@self",
        "description": "多个策略时返回候选列表并请求选择；系统不得静默任选。",
        "controls": [
          "sm_c_multi",
          "sm_c_envelope",
          "sm_c_no_auto_apply"
        ],
        "position": {
          "c": 2,
          "r": 1
        },
        "no": 10,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "多策略禁止静默任选",
          "返回结果必须带五要素",
          "匹配成功不等于自动适用/执行",
          "人工确认节点"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：多个候选策略、候选差异与适用条件",
        "failureHandling": "未选择 → 挂起等待，不静默任选",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_ret_partial",
        "type": "policy_call",
        "title": "部分匹配：返回可调整策略",
        "executor": "策略消费服务",
        "system": "企业AI平台",
        "inputs": [
          "部分匹配策略",
          "不适用原因"
        ],
        "outputs": [
          "可调整策略 + 调整项（带版本/证据）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "不可调整 → 返回无法匹配",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_envelope",
          "sm_c_apply",
          "sm_c_no_auto_apply"
        ],
        "position": {
          "c": 2,
          "r": 2
        },
        "no": 11,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "返回结果必须带五要素",
          "匹配不等于适用",
          "匹配成功不等于自动适用/执行"
        ],
        "precondition": "前置节点「适用条件分析 / 判断匹配结果」完成后，输入：部分匹配策略、不适用原因",
        "failureHandling": "不可调整 → 返回无法匹配",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略匹配与消费流程 · 部分匹配：返回可调整策略",
          "sourceTemplate": "策略匹配与消费流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sm_ret_partial",
          "nodeType": "policy_call",
          "executor": "策略消费服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sm_no_match",
        "type": "exception",
        "title": "无匹配：明确返回无法匹配",
        "executor": "策略消费服务",
        "system": "企业AI平台",
        "inputs": [
          "无匹配说明",
          "适用条件校验结果"
        ],
        "outputs": [
          "错误码 STRATEGY_NOT_FOUND",
          "无法匹配原因"
        ],
        "timeout": "—",
        "retry": "不重试",
        "exception": "退出条件：无匹配 → 明确返回失败，不返回建议",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_no_match",
          "sm_c_exit",
          "sm_c_no_match_entry"
        ],
        "position": {
          "c": 2,
          "r": 3
        },
        "exitCondition": "无匹配 → 返回错误码并终止，不返回建议",
        "no": 12,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "无匹配明确报错",
          "退出条件必须停止",
          "无匹配才可进入新建/共建",
          "失败处理节点"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：无匹配说明、适用条件校验结果",
        "failureHandling": "退出条件：无匹配 → 明确返回失败，不返回建议",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_consume",
        "type": "policy_call",
        "title": "返回策略内容和版本",
        "executor": "策略消费流程",
        "system": "企业AI平台",
        "inputs": [
          "选定/唯一/可调整策略版本",
          "请求上下文"
        ],
        "outputs": [
          "策略消费结果",
          "消费追踪号"
        ],
        "timeout": "30s",
        "retry": "最多 1 次（幂等）",
        "exception": "消费失败 → 明确报错并记录",
        "versionRef": "strategy-consume@v1.0",
        "description": "",
        "controls": [
          "sm_c_entry",
          "sm_c_version"
        ],
        "position": {
          "c": 3,
          "r": 0
        },
        "no": 13,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "统一策略消费入口",
          "版本固定并检查依赖"
        ],
        "precondition": "前置节点「用户或调用方确认」完成后，输入：选定/唯一/可调整策略版本、请求上下文",
        "failureHandling": "消费失败 → 明确报错并记录",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略匹配与消费流程 · 返回策略内容和版本",
          "sourceTemplate": "策略匹配与消费流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sm_consume",
          "nodeType": "policy_call",
          "executor": "策略消费流程",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sm_review",
        "type": "agent",
        "title": "复核输入数据快照",
        "executor": "审计 Agent",
        "system": "企业AI平台",
        "inputs": [
          "策略消费结果",
          "输入数据快照版本"
        ],
        "outputs": [
          "快照一致性结论",
          "证据引用与可信度"
        ],
        "timeout": "30s",
        "retry": "1 次（只读）",
        "exception": "快照不一致/缺失 → 阻断输出并记录",
        "versionRef": "@self",
        "description": "复核输入数据快照与策略适用条件一致，补齐证据引用与可信度。",
        "controls": [
          "sm_c_envelope",
          "sm_c_contract"
        ],
        "position": {
          "c": 3,
          "r": 1
        },
        "no": 14,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "返回结果必须带五要素",
          "输入输出契约门禁"
        ],
        "precondition": "前置节点「返回策略内容和版本」完成后，输入：策略消费结果、输入数据快照版本",
        "failureHandling": "快照不一致/缺失 → 阻断输出并记录",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略匹配与消费流程 · 复核输入数据快照",
          "sourceTemplate": "策略匹配与消费流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sm_review",
          "nodeType": "agent",
          "executor": "审计 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sm_output",
        "type": "policy_call",
        "title": "返回策略建议与版本",
        "executor": "策略消费服务",
        "system": "企业AI平台",
        "inputs": [
          "策略消费结果",
          "快照复核结论"
        ],
        "outputs": [
          "策略建议（正文）",
          "来源/版本/适用条件/证据/可信度"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "缺来源/版本/证据 → 阻断输出，不返回裸建议",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_envelope",
          "sm_c_version",
          "sm_c_no_auto_apply"
        ],
        "position": {
          "c": 3,
          "r": 2
        },
        "no": 15,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "返回结果必须带五要素",
          "版本固定并检查依赖",
          "匹配成功不等于自动适用/执行"
        ],
        "precondition": "前置节点「复核输入数据快照」完成后，输入：策略消费结果、快照复核结论",
        "failureHandling": "缺来源/版本/证据 → 阻断输出，不返回裸建议",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略匹配与消费流程 · 返回策略建议与版本",
          "sourceTemplate": "策略匹配与消费流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sm_output",
          "nodeType": "policy_call",
          "executor": "策略消费服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sm_record",
        "type": "end",
        "title": "记录消费回执",
        "executor": "调用记录服务",
        "system": "企业AI平台",
        "inputs": [
          "策略建议或错误码",
          "请求上下文/追踪号"
        ],
        "outputs": [
          "调用记录（成功/失败）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "记录失败 → 告警并保留追踪号",
        "versionRef": "@self",
        "description": "流程出口：无论成功、无匹配还是版本不可用，都记录调用结果与原因。",
        "controls": [
          "sm_c_entry"
        ],
        "position": {
          "c": 3,
          "r": 3
        },
        "no": 16,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "统一策略消费入口"
        ],
        "precondition": "前置节点「无匹配：明确返回无法匹配 / 版本/依赖不可用（明确报错） / 返回策略建议与版本」完成后，输入：策略建议或错误码、请求上下文/追踪号",
        "failureHandling": "记录失败 → 告警并保留追踪号",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_merge",
        "type": "data_process",
        "title": "候选策略汇总与去重",
        "executor": "数据处理服务",
        "system": "企业AI平台",
        "inputs": [
          "多路候选策略集合（含来源与版本）"
        ],
        "outputs": [
          "去重后的候选策略集合（含来源、版本、命中依据）"
        ],
        "timeout": "15s",
        "retry": "不重试",
        "exception": "汇总/去重失败 → 明确报错并停止，不静默丢弃候选",
        "versionRef": "@self",
        "description": "汇总并行检索得到的候选策略，按策略 ID + 版本去重并保留来源；记录每条候选的命中依据与版本号，形成可追溯候选集合。",
        "controls": [
          "sm_c_no_auto_apply",
          "sm_c_silent"
        ],
        "position": {
          "c": 0,
          "r": 4
        },
        "precondition": "并行检索完成，候选策略集合及来源版本已返回",
        "no": 17,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "匹配成功不等于自动适用/执行",
          "禁止静默切换"
        ],
        "failureHandling": "汇总/去重失败 → 明确报错并停止，不静默丢弃候选",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_confirm",
        "type": "human_confirm",
        "title": "用户或调用方确认",
        "executor": "用户 / 调用方",
        "system": "企业AI平台",
        "inputs": [
          "匹配结果（唯一/多个/部分）",
          "策略内容、版本、适用条件、来源与可信度"
        ],
        "outputs": [
          "确认采用记录（确认人/调用方、选择结果、时间）"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "用户或调用方未确认 → 保持等待，不返回策略、不进入消费",
        "versionRef": "@self",
        "description": "向用户或调用方展示匹配结果、策略内容、版本、适用条件、来源与可信度，由其确认是否采用；多个匹配必须明确选择其一，不得静默任选，匹配成功也不等于自动适用或执行。",
        "controls": [
          "sm_c_multi",
          "sm_c_no_auto_apply",
          "sm_c_envelope"
        ],
        "position": {
          "c": 2,
          "r": 4
        },
        "precondition": "匹配结果、策略版本、适用条件与来源已完整展示",
        "exitCondition": "用户或调用方未确认 → 不得返回策略或进入消费",
        "no": 18,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "多策略禁止静默任选",
          "匹配成功不等于自动适用/执行",
          "返回结果必须带五要素",
          "人工确认节点"
        ],
        "failureHandling": "用户或调用方未确认 → 保持等待，不返回策略、不进入消费",
        "sourceLabel": "系统预设 · 策略匹配与消费流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      }
    ],
    "edges": [
      {
        "from": "sm_start",
        "to": "sm_parse",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sm_parse",
        "to": "sm_index",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sm_match_attr",
        "to": "sm_check_cond",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sm_check_cond",
        "to": "sm_check_ver",
        "label": "适用 / 记录校验结果",
        "kind": "flow"
      },
      {
        "from": "sm_check_cond",
        "to": "sm_ret_partial",
        "label": "不适用：降级为可调整策略",
        "kind": "branch"
      },
      {
        "from": "sm_check_ver",
        "to": "sm_decision",
        "label": "版本与依赖可用",
        "kind": "branch"
      },
      {
        "from": "sm_check_ver",
        "to": "sm_ver_error",
        "label": "版本/依赖不可用",
        "kind": "exit"
      },
      {
        "from": "sm_decision",
        "to": "sm_ret_unique",
        "label": "唯一匹配",
        "kind": "branch"
      },
      {
        "from": "sm_decision",
        "to": "sm_ret_multi",
        "label": "多个匹配",
        "kind": "branch"
      },
      {
        "from": "sm_decision",
        "to": "sm_ret_partial",
        "label": "部分匹配",
        "kind": "branch"
      },
      {
        "from": "sm_decision",
        "to": "sm_no_match",
        "label": "无匹配",
        "kind": "branch"
      },
      {
        "from": "sm_no_match",
        "to": "sm_record",
        "label": "记录未匹配（不返回建议）",
        "kind": "exit"
      },
      {
        "from": "sm_ver_error",
        "to": "sm_record",
        "label": "记录失败原因",
        "kind": "exit"
      },
      {
        "from": "sm_consume",
        "to": "sm_review",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sm_review",
        "to": "sm_output",
        "label": "一致",
        "kind": "flow"
      },
      {
        "from": "sm_output",
        "to": "sm_record",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sm_index",
        "to": "sm_merge",
        "label": "多路候选汇合"
      },
      {
        "from": "sm_merge",
        "to": "sm_match_attr",
        "label": "候选集合去重后"
      },
      {
        "from": "sm_ret_unique",
        "to": "sm_confirm",
        "label": "待确认采用"
      },
      {
        "from": "sm_ret_multi",
        "to": "sm_confirm",
        "label": "用户选定候选后"
      },
      {
        "from": "sm_ret_partial",
        "to": "sm_confirm",
        "label": "确认调整后"
      },
      {
        "from": "sm_confirm",
        "to": "sm_consume",
        "label": "确认采用后返回策略"
      }
    ],
    "controls": [
      {
        "id": "sm_c_apply",
        "name": "匹配不等于适用",
        "level": "mandatory",
        "rule": "匹配后必须校验适用条件；不适用时不得直接返回建议。"
      },
      {
        "id": "sm_c_multi",
        "name": "多策略禁止静默任选",
        "level": "mandatory",
        "rule": "多个匹配返回候选列表并请求选择，不得静默任选。"
      },
      {
        "id": "sm_c_envelope",
        "name": "返回结果必须带五要素",
        "level": "mandatory",
        "rule": "策略返回结果必须携带来源、版本、适用条件、证据和可信度。"
      },
      {
        "id": "sm_c_entry",
        "name": "统一策略消费入口",
        "level": "mandatory",
        "rule": "其他 Agent 统一通过策略消费入口调用，不直接读取策略页面内部状态。"
      },
      {
        "id": "sm_c_version",
        "name": "版本固定并检查依赖",
        "level": "mandatory",
        "rule": "版本必须冻结；固定版本或依赖不可用时明确报错。"
      },
      {
        "id": "sm_c_no_match",
        "name": "无匹配明确报错",
        "level": "mandatory",
        "rule": "无匹配、版本不可用不得伪造建议或静默降级。"
      },
      {
        "id": "sm_c_contract",
        "name": "输入输出契约门禁",
        "level": "mandatory",
        "rule": "关键节点缺少输入或输出契约时禁止发布。"
      },
      {
        "id": "sm_c_silent",
        "name": "禁止静默切换",
        "level": "mandatory",
        "rule": "不允许静默切换能力、版本或数据来源。"
      },
      {
        "id": "sm_c_exit",
        "name": "退出条件必须停止",
        "level": "mandatory",
        "rule": "无匹配或版本不可用等终止条件触发后必须停止并记录。"
      },
      {
        "id": "sm_c_no_auto_apply",
        "name": "匹配成功不等于自动适用/执行",
        "rule": "匹配成功只返回带五要素的建议或候选；不得自动发布、启用或执行策略；后续确认由用户或调用方完成。",
        "level": "mandatory"
      },
      {
        "id": "sm_c_no_match_entry",
        "name": "无匹配才可进入新建/共建",
        "rule": "仅当匹配结果为“无匹配”时才可进入新建策略或策略生成与共建流程；部分匹配必须说明缺少的条件。",
        "level": "mandatory"
      }
    ],
    "optionalControls": [
      {
        "id": "sm_o_cache",
        "name": "只读结果短期缓存",
        "rule": "允许缓存只读策略结果，但必须携带来源与固定版本。"
      },
      {
        "id": "sm_o_audit",
        "name": "输出前第二复核人签核",
        "rule": "策略建议输出前增加第二复核人签核。"
      }
    ],
    "canvas": {
      "width": 1134,
      "height": 934,
      "nodeW": 228,
      "nodeH": 150
    },
    "layout": {
      "sm_start": {
        "x": 24,
        "y": 24
      },
      "sm_parse": {
        "x": 24,
        "y": 208
      },
      "sm_index": {
        "x": 24,
        "y": 392
      },
      "sm_match_attr": {
        "x": 24,
        "y": 576
      },
      "sm_check_cond": {
        "x": 310,
        "y": 24
      },
      "sm_check_ver": {
        "x": 310,
        "y": 208
      },
      "sm_decision": {
        "x": 310,
        "y": 392
      },
      "sm_ver_error": {
        "x": 310,
        "y": 576
      },
      "sm_ret_unique": {
        "x": 596,
        "y": 24
      },
      "sm_ret_multi": {
        "x": 596,
        "y": 208
      },
      "sm_ret_partial": {
        "x": 596,
        "y": 392
      },
      "sm_no_match": {
        "x": 596,
        "y": 576
      },
      "sm_consume": {
        "x": 882,
        "y": 24
      },
      "sm_review": {
        "x": 882,
        "y": 208
      },
      "sm_output": {
        "x": 882,
        "y": 392
      },
      "sm_record": {
        "x": 882,
        "y": 576
      },
      "sm_merge": {
        "x": 24,
        "y": 760
      },
      "sm_confirm": {
        "x": 596,
        "y": 760
      }
    },
    "counts": {
      "nodes": 18,
      "edges": 22
    }
  },
  "std_strategy_monitor": {
    "flowId": "std_strategy_monitor",
    "templateKey": "strategy_monitor",
    "name": "策略运行监控流程",
    "shortName": "监控审计",
    "categoryKey": "strategy_monitor",
    "category": "策略运行监控与审计",
    "description": "对已启用策略检查数据与编排/能力可用性后进入执行，由审计 Agent 复核结果并按达到预期/未达到/数据不足/执行失败/结果未知五类分支处理，最终形成监控记录并更新策略反馈。",
    "goal": "策略开始执行后持续检查执行状态和结果，由审计 Agent 复核并形成监控结论与执行/复盘记录",
    "triggerMode": "策略启用后持续监控 / 自动化监控任务（演示）",
    "tags": [
      "策略全生命周期",
      "审计Agent持续监控",
      "四态区分"
    ],
    "trunk": [
      "已确认策略",
      "检查执行前提",
      "注册或触发任务",
      "收集执行状态",
      "收集业务回执",
      "审计 Agent 检查",
      "目标结果对照",
      "告警 / 暂停 / 继续",
      "执行记录和复盘记录"
    ],
    "templateType": "system_preset",
    "systemPreset": true,
    "source": "系统内置",
    "owner": "系统",
    "ownerLabel": "系统",
    "lastModifiedBy": "系统",
    "createdAt": "2026-12-20 10:00",
    "updatedAt": "2026-12-20 10:00",
    "version": "1.0",
    "status": "published",
    "publishedVersion": "1.0",
    "draftVersion": null,
    "disabledVersion": null,
    "derivedFrom": null,
    "enabledOptionalControls": [],
    "contract": {
      "inputs": [
        "策略版本（已发布）",
        "启用范围"
      ],
      "outputs": [
        "策略反馈记录",
        "待优化事项"
      ]
    },
    "versions": [
      {
        "version": "1.0",
        "status": "published",
        "publishedAt": "2026-12-20 10:00",
        "note": "系统标准模板首次发布",
        "modifiedBy": "系统"
      }
    ],
    "promptDoc": null,
    "matchAttrs": null,
    "matchResults": null,
    "matchResultsNote": null,
    "feedbackSources": [
      "业务系统执行结果",
      "自动化任务回执",
      "线上数据变化",
      "操作日志",
      "业务人员反馈",
      "审计 Agent 分析结果"
    ],
    "states": [
      "策略适用",
      "策略已启用",
      "策略已执行",
      "策略结果达到预期"
    ],
    "statesNote": "四态严格区分、不得等同；发布/启用/执行/达成预期是四个不同状态。",
    "hardExits": null,
    "jumpBack": [
      {
        "toFlowId": "std_strategy_iterate",
        "toName": "策略迭代与复盘流程",
        "nodeId": "si_start",
        "nodeTitle": "读取执行结果",
        "label": "未达预期/偏差 → 进入迭代与复盘"
      },
      {
        "toFlowId": "std_strategy_reverse",
        "toName": "策略反向建设流程",
        "nodeId": "sr_check_dep",
        "nodeTitle": "检查策略依赖资产",
        "label": "关键数据缺口 → 反向建设补齐"
      },
      {
        "toFlowId": "std_strategy_match",
        "toName": "策略匹配与消费流程",
        "nodeId": "sm_consume",
        "nodeTitle": "调用策略消费流程",
        "label": "监控记录关联消费入口"
      }
    ],
    "usageCount": 31,
    "lastRunStatus": "warning",
    "runs": [
      {
        "runId": "run-smon-20261223-01",
        "traceId": "tr-smon-6e2b90",
        "at": "2026-12-23 22:10",
        "trigger": "自动化监控任务",
        "version": "1.0",
        "status": "warning",
        "result": "已执行但未达到预期，进入复盘并形成监控记录",
        "duration": "4.7s（模拟）",
        "mode": "演示模拟"
      },
      {
        "runId": "run-smon-20261223-02",
        "traceId": "tr-smon-1f8d44",
        "at": "2026-12-23 09:00",
        "trigger": "自动化监控任务",
        "version": "1.0",
        "status": "failed",
        "result": "结果未知 → 人工核实确认未执行 → 受控重试 1 次后成功",
        "duration": "6.1s（模拟）",
        "mode": "演示模拟"
      },
      {
        "runId": "run-smon-20261222-03",
        "traceId": "tr-smon-7b0c31",
        "at": "2026-12-22 09:00",
        "trigger": "自动化监控任务",
        "version": "1.0",
        "status": "success",
        "result": "达到预期，记录成功并更新策略反馈",
        "duration": "3.2s（模拟）",
        "mode": "演示模拟"
      }
    ],
    "exceptions": [
      {
        "at": "2026-12-23 09:00",
        "nodeId": "smon_verify",
        "node": "结果未知：人工核实，禁止直接重试",
        "code": "RESULT_UNKNOWN",
        "desc": "采集执行结果超时，无法判断策略是否已执行",
        "exitCondition": "结果未知 → 禁止直接重试，先人工核实",
        "handling": "人工核实确认未执行后进入受控重试 1 次",
        "status": "已闭环"
      },
      {
        "at": "2026-12-23 22:10",
        "nodeId": "smon_compensation",
        "node": "补偿并记录",
        "code": "MAX_RETRY_REACHED",
        "desc": "模拟连续 2 次重试失败，达到最大重试次数",
        "exitCondition": "重试次数 ≥ 2 → 停止自动重试并补偿",
        "handling": "生成补偿记录并转人工处置",
        "status": "已终止"
      },
      {
        "at": "2026-12-22 09:00",
        "nodeId": "smon_data_task",
        "node": "生成待补数据事项",
        "code": "DATA_INSUFFICIENT",
        "desc": "W45 入库数量字段缺失，数据不足",
        "exitCondition": "数据不足 → 生成待补数据事项，不进入执行",
        "handling": "生成待补数据事项单并通知数据责任人",
        "status": "待补数据"
      }
    ],
    "trace": {
      "traceId": "tr-smon-6e2b90",
      "title": "监控记录 → 执行结果与四态反向追溯",
      "summary": "从监控记录反查执行实例、审计复核结论与策略启用/适用状态。",
      "steps": [
        {
          "nodeId": "smon_feedback",
          "node": "更新策略反馈",
          "fact": "反馈：策略已启用且已执行，但结果未达到预期，进入复盘",
          "evidence": "监控记录 mon-20261223-22"
        },
        {
          "nodeId": "smon_record",
          "node": "形成监控记录",
          "fact": "汇合未达到预期分支，记录四态：适用✓ 已启用✓ 已执行✓ 达到预期✗",
          "evidence": "审计复核结论 audit-mon-91"
        },
        {
          "nodeId": "smon_review",
          "node": "进入复盘",
          "fact": "主 Agent 复盘发现 W44 入库晚于目标周",
          "evidence": "复盘记录 rev-20261223"
        },
        {
          "nodeId": "smon_audit",
          "node": "审计 Agent 检查结果",
          "fact": "审计 Agent 独立复核：未达到预期",
          "evidence": "审计替身回执 audit-standin"
        },
        {
          "nodeId": "smon_load",
          "node": "读取策略版本与适用条件",
          "fact": "读取固定版本 v1.0 与适用条件",
          "evidence": "启用记录 enable-20261223"
        }
      ]
    },
    "defs": {
      "1.0": {
        "flowId": "std_strategy_monitor",
        "templateKey": "strategy_monitor",
        "name": "策略运行监控流程",
        "purpose": "对已启用策略检查数据与编排/能力可用性后进入执行，由审计 Agent 复核结果并按达到预期/未达到/数据不足/执行失败/结果未知五类分支处理，最终形成监控记录并更新策略反馈。",
        "templateType": "system_preset",
        "source": "系统预置",
        "version": "1.0",
        "owner": "系统",
        "ownerLabel": "系统（预置）",
        "enabledOptionalControls": [],
        "nodes": [
          {
            "id": "smon_start",
            "type": "start",
            "title": "接收已确认采用的策略",
            "executor": "策略负责人",
            "system": "企业AI平台",
            "inputs": [
              "策略版本（已发布）",
              "启用范围"
            ],
            "outputs": [
              "启用记录（策略已启用）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "未发布策略不可启用 → 拒绝",
            "versionRef": "@self",
            "description": "接收用户已确认采用（启用）的策略版本与适用条件，固定策略版本；未确认采用的策略不得进入运行监控。",
            "controls": [
              "smon_c_states",
              "smon_c_publish_enable"
            ],
            "position": {
              "c": 0,
              "r": 0
            },
            "no": 1,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "四态必须区分",
              "发布/启用/执行/达成分离"
            ],
            "precondition": "由用户或上游模块发起（起始节点）",
            "failureHandling": "未发布策略不可启用 → 拒绝",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_load",
            "type": "policy_call",
            "title": "读取策略版本与适用条件",
            "executor": "策略运行服务",
            "system": "企业AI平台",
            "inputs": [
              "启用记录",
              "策略版本号"
            ],
            "outputs": [
              "固定版本与适用条件",
              "策略适用判定"
            ],
            "timeout": "20s",
            "retry": "2 次（只读）",
            "exception": "版本不可用/不适用 → 阻断并明确报错",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_version",
              "smon_c_states",
              "smon_c_silent"
            ],
            "position": {
              "c": 0,
              "r": 1
            },
            "no": 2,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本必须冻结",
              "四态必须区分",
              "禁止静默切换"
            ],
            "precondition": "前置节点「接收已确认采用的策略」完成后，输入：启用记录、策略版本号",
            "failureHandling": "版本不可用/不适用 → 阻断并明确报错",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 读取策略版本与适用条件",
              "sourceTemplate": "策略运行监控流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_load",
              "nodeType": "policy_call",
              "executor": "策略运行服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_data",
            "type": "condition",
            "title": "检查输入数据是否可用",
            "executor": "策略运行服务",
            "system": "企业AI平台",
            "inputs": [
              "输入数据源清单",
              "数据快照版本"
            ],
            "outputs": [
              "数据可用性结论（可用/不足/不可用）"
            ],
            "timeout": "30s",
            "retry": "1 次（只读）",
            "exception": "数据不足 → 生成待补数据事项",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_exit",
              "smon_c_silent"
            ],
            "position": {
              "c": 0,
              "r": 2
            },
            "no": 3,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "退出条件必须停止",
              "禁止静默切换"
            ],
            "precondition": "前置节点「读取策略版本与适用条件」完成后，输入：输入数据源清单、数据快照版本",
            "failureHandling": "数据不足 → 生成待补数据事项",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_cap",
            "type": "condition",
            "title": "检查执行前提：编排与能力可用",
            "executor": "策略运行服务",
            "system": "企业AI平台",
            "inputs": [
              "编排流程版本",
              "能力目录状态"
            ],
            "outputs": [
              "编排/能力可用性结论"
            ],
            "timeout": "20s",
            "retry": "1 次（只读）",
            "exception": "能力不可用 → 进入异常处理，不静默切换",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_silent",
              "smon_c_exit"
            ],
            "position": {
              "c": 0,
              "r": 3
            },
            "no": 4,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "禁止静默切换",
              "退出条件必须停止"
            ],
            "precondition": "前置节点「检查输入数据是否可用」完成后，输入：编排流程版本、能力目录状态",
            "failureHandling": "能力不可用 → 进入异常处理，不静默切换",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_run",
            "type": "capability_call",
            "title": "进入策略运行",
            "executor": "策略运行服务",
            "system": "企业AI平台",
            "inputs": [
              "策略版本与适用条件",
              "可用数据快照",
              "能力实例"
            ],
            "outputs": [
              "执行实例 ID",
              "执行状态（已执行）"
            ],
            "timeout": "120s",
            "retry": "最多 2 次（幂等且确认未写入）",
            "exception": "执行失败 → 进入异常处理；结果未知 → 人工核实",
            "versionRef": "strategy-runtime@v1.0",
            "description": "",
            "controls": [
              "smon_c_retry",
              "smon_c_exit",
              "smon_c_states",
              "smon_c_recheck_before_retry"
            ],
            "position": {
              "c": 1,
              "r": 0
            },
            "no": 5,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大重试次数",
              "退出条件必须停止",
              "四态必须区分",
              "执行失败先查原结果与操作号"
            ],
            "precondition": "前置节点「受控重试（≤2 次） / 注册或触发执行任务」完成后，输入：策略版本与适用条件、可用数据快照、能力实例",
            "failureHandling": "执行失败 → 进入异常处理；结果未知 → 人工核实",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 进入策略运行",
              "sourceTemplate": "策略运行监控流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_run",
              "nodeType": "capability_call",
              "executor": "策略运行服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_collect",
            "type": "metric_query",
            "title": "收集执行状态",
            "executor": "指标/运行日志服务",
            "system": "企业AI平台",
            "inputs": [
              "执行实例 ID",
              "结果指标口径"
            ],
            "outputs": [
              "执行结果数据",
              "结果完整性标记"
            ],
            "timeout": "30s",
            "retry": "2 次（只读）",
            "exception": "采集失败 → 结果未知，禁止直接重试",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_unknown",
              "smon_c_no_feedback",
              "smon_c_receipt_lost"
            ],
            "position": {
              "c": 1,
              "r": 1
            },
            "no": 6,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "结果未知禁止直接重试",
              "无反馈不等于成功",
              "回执丢失进入核查状态"
            ],
            "precondition": "前置节点「进入策略运行」完成后，输入：执行实例 ID、结果指标口径",
            "failureHandling": "采集失败 → 结果未知，禁止直接重试",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 收集执行状态",
              "sourceTemplate": "策略运行监控流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_collect",
              "nodeType": "metric_query",
              "executor": "指标/运行日志服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_audit",
            "type": "agent",
            "title": "审计 Agent 检查执行状态与回执",
            "executor": "审计 Agent",
            "system": "企业AI平台（审计替身）",
            "inputs": [
              "执行结果数据",
              "策略预期目标"
            ],
            "outputs": [
              "审计复核结论（达到/未达到/数据不足/失败/未知）"
            ],
            "timeout": "90s",
            "retry": "1 次（只读复核）",
            "exception": "审计不可用 → 结果按未知处理，转人工核实",
            "versionRef": "audit-standin@v1",
            "description": "审计 Agent 在策略执行后继续承担监控与复核职责，给出五类结论之一。",
            "controls": [
              "smon_c_audit",
              "smon_c_unknown",
              "smon_c_audit_no_confirm"
            ],
            "position": {
              "c": 1,
              "r": 2
            },
            "no": 7,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "审计 Agent 持续监控复核",
              "结果未知禁止直接重试",
              "审计不替代业务责任人确认"
            ],
            "precondition": "前置节点「收集业务回执」完成后，输入：执行结果数据、策略预期目标",
            "failureHandling": "审计不可用 → 结果按未知处理，转人工核实",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 审计 Agent 检查执行状态与回执",
              "sourceTemplate": "策略运行监控流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_audit",
              "nodeType": "agent",
              "executor": "审计 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_decide",
            "type": "condition",
            "title": "目标结果对照",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "审计复核结论"
            ],
            "outputs": [
              "结果分支：达到/未达到/数据不足/失败/未知"
            ],
            "timeout": "5s",
            "retry": "不重试",
            "exception": "结论缺失 → 按结果未知处理",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_states",
              "smon_c_exit",
              "smon_c_major_deviation",
              "smon_c_no_feedback"
            ],
            "position": {
              "c": 1,
              "r": 3
            },
            "no": 8,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "四态必须区分",
              "退出条件必须停止",
              "重大偏差必须告警或暂停",
              "无反馈不等于成功"
            ],
            "precondition": "前置节点「审计 Agent 检查执行状态与回执」完成后，输入：审计复核结论",
            "failureHandling": "结论缺失 → 按结果未知处理",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_success",
            "type": "data_process",
            "title": "记录成功并结束",
            "executor": "监控记录服务",
            "system": "企业AI平台",
            "inputs": [
              "审计复核结论：达到预期"
            ],
            "outputs": [
              "成功记录",
              "结果达成标记"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "记录失败 → 告警，保留执行实例 ID",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_states"
            ],
            "position": {
              "c": 2,
              "r": 0
            },
            "no": 9,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "四态必须区分"
            ],
            "precondition": "前置节点「告警 / 暂停 / 继续」完成后，输入：审计复核结论：达到预期",
            "failureHandling": "记录失败 → 告警，保留执行实例 ID",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_review",
            "type": "agent",
            "title": "进入复盘",
            "executor": "策略负责人 + 主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "未达预期结果",
              "差异分析输入"
            ],
            "outputs": [
              "复盘结论与改进事项"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "复盘未完成 → 保持未达预期状态",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_audit"
            ],
            "position": {
              "c": 2,
              "r": 1
            },
            "no": 10,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "审计 Agent 持续监控复核"
            ],
            "precondition": "前置节点「告警 / 暂停 / 继续」完成后，输入：未达预期结果、差异分析输入",
            "failureHandling": "复盘未完成 → 保持未达预期状态",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 进入复盘",
              "sourceTemplate": "策略运行监控流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_review",
              "nodeType": "agent",
              "executor": "策略负责人 + 主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_data_task",
            "type": "human_task",
            "title": "生成待补数据事项",
            "executor": "数据责任人",
            "system": "企业AI平台",
            "inputs": [
              "数据不足结论",
              "缺失字段/口径"
            ],
            "outputs": [
              "待补数据事项单（含责任人/期限）"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "超期未补 → 升级提醒并保持数据不足",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_exit"
            ],
            "position": {
              "c": 2,
              "r": 2
            },
            "no": 11,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "退出条件必须停止",
              "人工确认节点"
            ],
            "precondition": "前置节点「检查输入数据是否可用 / 目标结果对照」完成后，输入：数据不足结论、缺失字段/口径",
            "failureHandling": "超期未补 → 升级提醒并保持数据不足",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 生成待补数据事项",
              "sourceTemplate": "策略运行监控流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_data_task",
              "nodeType": "human_task",
              "executor": "数据责任人",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_exception",
            "type": "exception",
            "title": "进入异常处理",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "执行失败信息",
              "执行实例 ID",
              "幂等键"
            ],
            "outputs": [
              "异常单",
              "可重试判定（幂等且未写入）"
            ],
            "timeout": "—",
            "retry": "不重试（由重试节点受控执行）",
            "exception": "不可重试/超限 → 补偿并记录，停止自动重试",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_retry",
              "smon_c_exit",
              "smon_c_unknown",
              "smon_c_recheck_before_retry",
              "smon_c_receipt_lost",
              "smon_c_major_deviation"
            ],
            "position": {
              "c": 2,
              "r": 3
            },
            "no": 12,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大重试次数",
              "退出条件必须停止",
              "结果未知禁止直接重试",
              "执行失败先查原结果与操作号",
              "回执丢失进入核查状态",
              "重大偏差必须告警或暂停",
              "失败处理节点"
            ],
            "precondition": "前置节点「检查执行前提：编排与能力可用 / 告警 / 暂停 / 继续」完成后，输入：执行失败信息、执行实例 ID、幂等键",
            "failureHandling": "不可重试/超限 → 补偿并记录，停止自动重试",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_retry",
            "type": "retry",
            "title": "受控重试（≤2 次）",
            "executor": "策略运行服务",
            "system": "企业AI平台",
            "inputs": [
              "异常单",
              "可重试判定",
              "幂等键"
            ],
            "outputs": [
              "重试执行记录",
              "重试计数"
            ],
            "timeout": "120s",
            "retry": "最多 2 次（仅幂等且确认未写入）",
            "exception": "达到最大重试次数 → 补偿并记录",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_retry",
              "smon_c_exit",
              "smon_c_recheck_before_retry"
            ],
            "position": {
              "c": 3,
              "r": 0
            },
            "no": 13,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大重试次数",
              "退出条件必须停止",
              "执行失败先查原结果与操作号",
              "失败处理节点"
            ],
            "precondition": "前置节点「进入异常处理 / 结果未知：人工核实，禁止直接重试」完成后，输入：异常单、可重试判定、幂等键",
            "failureHandling": "达到最大重试次数 → 补偿并记录",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 受控重试（≤2 次）",
              "sourceTemplate": "策略运行监控流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_retry",
              "nodeType": "retry",
              "executor": "策略运行服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_verify",
            "type": "human_verify",
            "title": "结果未知：人工核实，禁止直接重试",
            "executor": "策略负责人/运维",
            "system": "企业AI平台",
            "inputs": [
              "执行实例 ID",
              "执行痕迹与幂等键"
            ],
            "outputs": [
              "核实结论（已执行/未执行/仍未知）"
            ],
            "timeout": "人工核实（不计超时）",
            "retry": "不重试（核实前禁止重试）",
            "exception": "核实未执行 → 允许受控重试；仍未知 → 继续挂起",
            "versionRef": "@self",
            "description": "结果未知状态下禁止直接重试；人工核实确认未执行后才可进入受控重试。",
            "controls": [
              "smon_c_unknown",
              "smon_c_exit",
              "smon_c_receipt_lost",
              "smon_c_recheck_before_retry"
            ],
            "position": {
              "c": 3,
              "r": 1
            },
            "no": 14,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "结果未知禁止直接重试",
              "退出条件必须停止",
              "回执丢失进入核查状态",
              "执行失败先查原结果与操作号",
              "人工确认节点"
            ],
            "precondition": "前置节点「目标结果对照」完成后，输入：执行实例 ID、执行痕迹与幂等键",
            "failureHandling": "核实未执行 → 允许受控重试；仍未知 → 继续挂起",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 结果未知：人工核实，禁止直接重试",
              "sourceTemplate": "策略运行监控流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_verify",
              "nodeType": "human_verify",
              "executor": "策略负责人/运维",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_compensation",
            "type": "compensation",
            "title": "补偿并记录",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "异常单或重试超限记录",
              "幂等键"
            ],
            "outputs": [
              "补偿记录",
              "人工处置任务"
            ],
            "timeout": "60s",
            "retry": "不重试（不可逆动作需人工）",
            "exception": "补偿失败 → 转人工处置并告警",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_exit",
              "smon_c_retry"
            ],
            "position": {
              "c": 3,
              "r": 2
            },
            "no": 15,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "退出条件必须停止",
              "最大重试次数",
              "失败处理节点"
            ],
            "precondition": "前置节点「进入异常处理 / 受控重试（≤2 次）」完成后，输入：异常单或重试超限记录、幂等键",
            "failureHandling": "补偿失败 → 转人工处置并告警",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 补偿并记录",
              "sourceTemplate": "策略运行监控流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_compensation",
              "nodeType": "compensation",
              "executor": "编排引擎",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_record",
            "type": "join",
            "title": "形成执行记录与复盘记录",
            "executor": "监控记录服务",
            "system": "企业AI平台",
            "inputs": [
              "成功/复盘/待补数据/人工核实/补偿记录"
            ],
            "outputs": [
              "监控记录（策略已执行+结果状态）"
            ],
            "timeout": "15s",
            "retry": "不重试",
            "exception": "记录失败 → 告警并保留各分支证据",
            "versionRef": "@self",
            "description": "汇合各结果分支，形成统一监控记录，明确区分四态。",
            "controls": [
              "smon_c_contract",
              "smon_c_states",
              "smon_c_trace_contract"
            ],
            "position": {
              "c": 3,
              "r": 3
            },
            "no": 16,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "输入输出契约门禁",
              "四态必须区分",
              "监控记录关联版本与快照"
            ],
            "precondition": "前置节点「结果未知：人工核实，禁止直接重试 / 记录成功并结束 / 进入复盘 / 生成待补数据事项 / 补偿并记录」完成后，输入：成功/复盘/待补数据/人工核实/补偿记录",
            "failureHandling": "记录失败 → 告警并保留各分支证据",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_feedback",
            "type": "end",
            "title": "更新策略反馈",
            "executor": "策略反馈服务",
            "system": "企业AI平台",
            "inputs": [
              "监控记录",
              "策略版本号"
            ],
            "outputs": [
              "策略反馈记录",
              "待优化事项"
            ],
            "timeout": "15s",
            "retry": "不重试",
            "exception": "更新失败 → 告警，不丢失监控记录",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_version",
              "smon_c_states",
              "smon_c_trace_contract"
            ],
            "position": {
              "c": 4,
              "r": 0
            },
            "no": 17,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本必须冻结",
              "四态必须区分",
              "监控记录关联版本与快照"
            ],
            "precondition": "前置节点「形成执行记录与复盘记录」完成后，输入：监控记录、策略版本号",
            "failureHandling": "更新失败 → 告警，不丢失监控记录",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_trigger",
            "type": "capability_call",
            "title": "注册或触发执行任务",
            "executor": "自动化任务模块",
            "system": "企业AI平台",
            "inputs": [
              "策略版本、适用条件与执行参数",
              "执行前提检查结果"
            ],
            "outputs": [
              "已注册任务标识与操作号（演示模拟）"
            ],
            "timeout": "30s",
            "retry": "最多 2 次（幂等）",
            "exception": "注册/触发失败 → 明确报错并停止，不写成功状态",
            "versionRef": "@self",
            "description": "将本次策略运行注册为自动化任务（记录任务版本、操作号与幂等键）并触发执行；注册或触发失败必须明确报错并停止，不得标记为已执行或成功。",
            "controls": [
              "smon_c_trace_contract",
              "smon_c_states"
            ],
            "position": {
              "c": 1,
              "r": 4
            },
            "precondition": "策略版本与适用条件已读取，编排流程与能力可用性检查通过",
            "no": 18,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "监控记录关联版本与快照",
              "四态必须区分"
            ],
            "failureHandling": "注册/触发失败 → 明确报错并停止，不写成功状态",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 注册或触发执行任务",
              "sourceTemplate": "策略运行监控流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_trigger",
              "nodeType": "capability_call",
              "executor": "自动化任务模块",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_receipt",
            "type": "metric_query",
            "title": "收集业务回执",
            "executor": "业务系统 / 自动化任务回执",
            "system": "企业AI平台",
            "inputs": [
              "执行任务标识与操作号",
              "执行状态记录"
            ],
            "outputs": [
              "业务回执与核对结果（成功 / 失败 / 无反馈 / 回执丢失）"
            ],
            "timeout": "60s",
            "retry": "最多 2 次（只读）",
            "exception": "回执丢失 → 进入核查状态；无反馈 → 按结果未知处理，禁止直接重试",
            "versionRef": "@self",
            "description": "按任务操作号收集自动化任务回执与业务系统回执，核对执行状态；无反馈不等于成功，回执丢失必须进入核查状态（人工核实），不得直接补写记录或标记成功。",
            "controls": [
              "smon_c_no_feedback",
              "smon_c_receipt_lost",
              "smon_c_unknown",
              "smon_c_trace_contract"
            ],
            "position": {
              "c": 1,
              "r": 5
            },
            "precondition": "任务已触发并采集到执行状态，业务回执已收集或明确标记无反馈/回执丢失",
            "no": 19,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "无反馈不等于成功",
              "回执丢失进入核查状态",
              "结果未知禁止直接重试",
              "监控记录关联版本与快照"
            ],
            "failureHandling": "回执丢失 → 进入核查状态；无反馈 → 按结果未知处理，禁止直接重试",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 收集业务回执",
              "sourceTemplate": "策略运行监控流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_receipt",
              "nodeType": "metric_query",
              "executor": "业务系统 / 自动化任务回执",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_action",
            "type": "branch_single",
            "title": "告警 / 暂停 / 继续",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "目标结果对照结论",
              "审计 Agent 检查结论",
              "偏差与回执核对结果"
            ],
            "outputs": [
              "继续 / 告警 / 暂停"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "无法判定 → 按告警/暂停处理并转人工确认，不得默认继续",
            "versionRef": "@self",
            "description": "依据目标结果对照与审计结论决定继续、告警或暂停：达到预期继续并记录成功；未达预期继续观察并进入复盘；重大偏差必须告警或暂停，等待业务责任人确认后再继续。",
            "controls": [
              "smon_c_major_deviation",
              "smon_c_exit",
              "smon_c_audit_no_confirm"
            ],
            "position": {
              "c": 2,
              "r": 4
            },
            "precondition": "目标结果对照完成，且审计 Agent 已给出检查结论",
            "no": 20,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "重大偏差必须告警或暂停",
              "退出条件必须停止",
              "审计不替代业务责任人确认"
            ],
            "failureHandling": "无法判定 → 按告警/暂停处理并转人工确认，不得默认继续",
            "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          }
        ],
        "edges": [
          {
            "from": "smon_start",
            "to": "smon_load",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "smon_load",
            "to": "smon_data",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "smon_data",
            "to": "smon_cap",
            "label": "数据可用",
            "kind": "flow"
          },
          {
            "from": "smon_data",
            "to": "smon_data_task",
            "label": "数据不足/不可用 → 生成待补数据事项",
            "kind": "branch"
          },
          {
            "from": "smon_cap",
            "to": "smon_exception",
            "label": "能力不可用 → 异常处理",
            "kind": "exit"
          },
          {
            "from": "smon_run",
            "to": "smon_collect",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "smon_audit",
            "to": "smon_decide",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "smon_decide",
            "to": "smon_data_task",
            "label": "数据不足",
            "kind": "branch"
          },
          {
            "from": "smon_decide",
            "to": "smon_verify",
            "label": "结果未知 → 禁止直接重试",
            "kind": "branch"
          },
          {
            "from": "smon_exception",
            "to": "smon_retry",
            "label": "可重试且幂等未写入",
            "kind": "branch"
          },
          {
            "from": "smon_exception",
            "to": "smon_compensation",
            "label": "超限/不可重试 → 补偿",
            "kind": "exit"
          },
          {
            "from": "smon_retry",
            "to": "smon_run",
            "label": "受控重试（≤2 次）",
            "kind": "loop"
          },
          {
            "from": "smon_retry",
            "to": "smon_compensation",
            "label": "达到最大重试次数",
            "kind": "exit"
          },
          {
            "from": "smon_verify",
            "to": "smon_retry",
            "label": "核实为未执行，允许受控重试",
            "kind": "branch"
          },
          {
            "from": "smon_verify",
            "to": "smon_record",
            "label": "核实结果已记录",
            "kind": "branch"
          },
          {
            "from": "smon_success",
            "to": "smon_record",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "smon_review",
            "to": "smon_record",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "smon_data_task",
            "to": "smon_record",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "smon_compensation",
            "to": "smon_record",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "smon_record",
            "to": "smon_feedback",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "smon_cap",
            "to": "smon_trigger",
            "label": "执行前提满足"
          },
          {
            "from": "smon_trigger",
            "to": "smon_run",
            "label": "任务已注册并触发"
          },
          {
            "from": "smon_collect",
            "to": "smon_receipt",
            "label": "执行状态汇入回执核对"
          },
          {
            "from": "smon_receipt",
            "to": "smon_audit",
            "label": "回执核对后提交审计"
          },
          {
            "from": "smon_decide",
            "to": "smon_action",
            "label": "对照结论"
          },
          {
            "from": "smon_action",
            "to": "smon_success",
            "label": "继续 · 达到预期"
          },
          {
            "from": "smon_action",
            "to": "smon_review",
            "label": "继续 · 未达预期（复盘）"
          },
          {
            "from": "smon_action",
            "to": "smon_exception",
            "label": "告警 / 暂停"
          }
        ],
        "controls": [
          {
            "id": "smon_c_states",
            "name": "四态必须区分",
            "level": "mandatory",
            "rule": "严格区分策略适用、策略已启用、策略已执行、策略结果达到预期，四态不得等同。"
          },
          {
            "id": "smon_c_unknown",
            "name": "结果未知禁止直接重试",
            "level": "mandatory",
            "rule": "结果未知时禁止直接重试，必须先由人工核实。"
          },
          {
            "id": "smon_c_retry",
            "name": "最大重试次数",
            "level": "mandatory",
            "rule": "最大重试次数 2 次；仅幂等且确认未写入时可重试。"
          },
          {
            "id": "smon_c_exit",
            "name": "退出条件必须停止",
            "level": "mandatory",
            "rule": "重试超限进入补偿/人工处置并停止自动流程；数据不足转待补事项。"
          },
          {
            "id": "smon_c_audit",
            "name": "审计 Agent 持续监控复核",
            "level": "mandatory",
            "rule": "审计 Agent 在策略执行后继续承担监控和复核职责。"
          },
          {
            "id": "smon_c_publish_enable",
            "name": "发布/启用/执行/达成分离",
            "level": "mandatory",
            "rule": "策略已启用不等于已执行，也不等于结果达到预期。"
          },
          {
            "id": "smon_c_version",
            "name": "版本必须冻结",
            "level": "mandatory",
            "rule": "按固定版本与适用条件读取策略，不静默切换版本。"
          },
          {
            "id": "smon_c_contract",
            "name": "输入输出契约门禁",
            "level": "mandatory",
            "rule": "关键节点缺少输入或输出契约时禁止发布。"
          },
          {
            "id": "smon_c_silent",
            "name": "禁止静默切换",
            "level": "mandatory",
            "rule": "不允许静默切换能力、版本或数据来源。"
          },
          {
            "id": "smon_c_recheck_before_retry",
            "name": "执行失败先查原结果与操作号",
            "rule": "执行失败不得直接重试，必须先检查原执行结果与操作号（幂等核对），确认未写入后才允许受控重试。",
            "level": "mandatory"
          },
          {
            "id": "smon_c_receipt_lost",
            "name": "回执丢失进入核查状态",
            "rule": "回执丢失时必须进入核查状态（人工核实），不得直接补写执行记录或标记成功。",
            "level": "mandatory"
          },
          {
            "id": "smon_c_no_feedback",
            "name": "无反馈不等于成功",
            "rule": "不得把“没有反馈”当成“执行成功”；无反馈按结果未知处理，进入人工核实。",
            "level": "mandatory"
          },
          {
            "id": "smon_c_major_deviation",
            "name": "重大偏差必须告警或暂停",
            "rule": "发现重大偏差时必须告警或暂停执行，等待业务责任人确认后再继续。",
            "level": "mandatory"
          },
          {
            "id": "smon_c_audit_no_confirm",
            "name": "审计不替代业务责任人确认",
            "rule": "审计 Agent 只负责收集、分析和提出结论，不替代业务责任人的最终确认。",
            "level": "mandatory"
          },
          {
            "id": "smon_c_trace_contract",
            "name": "监控记录关联版本与快照",
            "rule": "监控记录必须关联策略版本、流程版本、任务版本和当前数据快照。",
            "level": "mandatory"
          }
        ],
        "optionalControls": [
          {
            "id": "smon_o_trend",
            "name": "记录连续 3 期趋势",
            "rule": "监控记录附带连续 3 期结果趋势。"
          },
          {
            "id": "smon_o_alert",
            "name": "未达预期同时通知策略负责人",
            "rule": "未达预期分支触发时通知策略负责人。"
          }
        ],
        "contract": {
          "inputs": [
            "策略版本（已发布）",
            "启用范围"
          ],
          "outputs": [
            "策略反馈记录",
            "待优化事项"
          ]
        },
        "usageCount": 31,
        "lastRunStatus": "warning",
        "runs": [
          {
            "runId": "run-smon-20261223-01",
            "traceId": "tr-smon-6e2b90",
            "at": "2026-12-23 22:10",
            "trigger": "自动化监控任务",
            "version": "1.0",
            "status": "warning",
            "result": "已执行但未达到预期，进入复盘并形成监控记录",
            "duration": "4.7s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-smon-20261223-02",
            "traceId": "tr-smon-1f8d44",
            "at": "2026-12-23 09:00",
            "trigger": "自动化监控任务",
            "version": "1.0",
            "status": "failed",
            "result": "结果未知 → 人工核实确认未执行 → 受控重试 1 次后成功",
            "duration": "6.1s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-smon-20261222-03",
            "traceId": "tr-smon-7b0c31",
            "at": "2026-12-22 09:00",
            "trigger": "自动化监控任务",
            "version": "1.0",
            "status": "success",
            "result": "达到预期，记录成功并更新策略反馈",
            "duration": "3.2s（模拟）",
            "mode": "演示模拟"
          }
        ],
        "exceptions": [
          {
            "at": "2026-12-23 09:00",
            "nodeId": "smon_verify",
            "node": "结果未知：人工核实，禁止直接重试",
            "code": "RESULT_UNKNOWN",
            "desc": "采集执行结果超时，无法判断策略是否已执行",
            "exitCondition": "结果未知 → 禁止直接重试，先人工核实",
            "handling": "人工核实确认未执行后进入受控重试 1 次",
            "status": "已闭环"
          },
          {
            "at": "2026-12-23 22:10",
            "nodeId": "smon_compensation",
            "node": "补偿并记录",
            "code": "MAX_RETRY_REACHED",
            "desc": "模拟连续 2 次重试失败，达到最大重试次数",
            "exitCondition": "重试次数 ≥ 2 → 停止自动重试并补偿",
            "handling": "生成补偿记录并转人工处置",
            "status": "已终止"
          },
          {
            "at": "2026-12-22 09:00",
            "nodeId": "smon_data_task",
            "node": "生成待补数据事项",
            "code": "DATA_INSUFFICIENT",
            "desc": "W45 入库数量字段缺失，数据不足",
            "exitCondition": "数据不足 → 生成待补数据事项，不进入执行",
            "handling": "生成待补数据事项单并通知数据责任人",
            "status": "待补数据"
          }
        ],
        "trace": {
          "traceId": "tr-smon-6e2b90",
          "title": "监控记录 → 执行结果与四态反向追溯",
          "summary": "从监控记录反查执行实例、审计复核结论与策略启用/适用状态。",
          "steps": [
            {
              "nodeId": "smon_feedback",
              "node": "更新策略反馈",
              "fact": "反馈：策略已启用且已执行，但结果未达到预期，进入复盘",
              "evidence": "监控记录 mon-20261223-22"
            },
            {
              "nodeId": "smon_record",
              "node": "形成监控记录",
              "fact": "汇合未达到预期分支，记录四态：适用✓ 已启用✓ 已执行✓ 达到预期✗",
              "evidence": "审计复核结论 audit-mon-91"
            },
            {
              "nodeId": "smon_review",
              "node": "进入复盘",
              "fact": "主 Agent 复盘发现 W44 入库晚于目标周",
              "evidence": "复盘记录 rev-20261223"
            },
            {
              "nodeId": "smon_audit",
              "node": "审计 Agent 检查结果",
              "fact": "审计 Agent 独立复核：未达到预期",
              "evidence": "审计替身回执 audit-standin"
            },
            {
              "nodeId": "smon_load",
              "node": "读取策略版本与适用条件",
              "fact": "读取固定版本 v1.0 与适用条件",
              "evidence": "启用记录 enable-20261223"
            }
          ]
        },
        "canvas": {
          "width": 1420,
          "height": 1118,
          "nodeW": 228,
          "nodeH": 150
        },
        "layout": {
          "smon_start": {
            "x": 24,
            "y": 24
          },
          "smon_load": {
            "x": 24,
            "y": 208
          },
          "smon_data": {
            "x": 24,
            "y": 392
          },
          "smon_cap": {
            "x": 24,
            "y": 576
          },
          "smon_run": {
            "x": 310,
            "y": 24
          },
          "smon_collect": {
            "x": 310,
            "y": 208
          },
          "smon_audit": {
            "x": 310,
            "y": 392
          },
          "smon_decide": {
            "x": 310,
            "y": 576
          },
          "smon_success": {
            "x": 596,
            "y": 24
          },
          "smon_review": {
            "x": 596,
            "y": 208
          },
          "smon_data_task": {
            "x": 596,
            "y": 392
          },
          "smon_exception": {
            "x": 596,
            "y": 576
          },
          "smon_retry": {
            "x": 882,
            "y": 24
          },
          "smon_verify": {
            "x": 882,
            "y": 208
          },
          "smon_compensation": {
            "x": 882,
            "y": 392
          },
          "smon_record": {
            "x": 882,
            "y": 576
          },
          "smon_feedback": {
            "x": 1168,
            "y": 24
          },
          "smon_trigger": {
            "x": 310,
            "y": 760
          },
          "smon_receipt": {
            "x": 310,
            "y": 944
          },
          "smon_action": {
            "x": 596,
            "y": 760
          }
        },
        "counts": {
          "nodes": 20,
          "edges": 28
        },
        "states": [
          "策略适用",
          "策略已启用",
          "策略已执行",
          "策略结果达到预期"
        ],
        "statesNote": "四态严格区分、不得等同；发布/启用/执行/达成预期是四个不同状态。",
        "feedbackSources": [
          "业务系统执行结果",
          "自动化任务回执",
          "线上数据变化",
          "操作日志",
          "业务人员反馈",
          "审计 Agent 分析结果"
        ],
        "shortName": "监控审计",
        "categoryKey": "strategy_monitor",
        "category": "策略运行监控与审计",
        "tags": [
          "策略全生命周期",
          "审计Agent持续监控",
          "四态区分"
        ],
        "triggerMode": "策略启用后持续监控 / 自动化监控任务（演示）",
        "goal": "策略开始执行后持续检查执行状态和结果，由审计 Agent 复核并形成监控结论与执行/复盘记录",
        "jumpBack": [
          {
            "toFlowId": "std_strategy_iterate",
            "toName": "策略迭代与复盘流程",
            "nodeId": "si_start",
            "nodeTitle": "读取执行结果",
            "label": "未达预期/偏差 → 进入迭代与复盘"
          },
          {
            "toFlowId": "std_strategy_reverse",
            "toName": "策略反向建设流程",
            "nodeId": "sr_check_dep",
            "nodeTitle": "检查策略依赖资产",
            "label": "关键数据缺口 → 反向建设补齐"
          },
          {
            "toFlowId": "std_strategy_match",
            "toName": "策略匹配与消费流程",
            "nodeId": "sm_consume",
            "nodeTitle": "调用策略消费流程",
            "label": "监控记录关联消费入口"
          }
        ],
        "trunk": [
          "已确认策略",
          "检查执行前提",
          "注册或触发任务",
          "收集执行状态",
          "收集业务回执",
          "审计 Agent 检查",
          "目标结果对照",
          "告警 / 暂停 / 继续",
          "执行记录和复盘记录"
        ]
      }
    },
    "nodes": [
      {
        "id": "smon_start",
        "type": "start",
        "title": "接收已确认采用的策略",
        "executor": "策略负责人",
        "system": "企业AI平台",
        "inputs": [
          "策略版本（已发布）",
          "启用范围"
        ],
        "outputs": [
          "启用记录（策略已启用）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "未发布策略不可启用 → 拒绝",
        "versionRef": "@self",
        "description": "接收用户已确认采用（启用）的策略版本与适用条件，固定策略版本；未确认采用的策略不得进入运行监控。",
        "controls": [
          "smon_c_states",
          "smon_c_publish_enable"
        ],
        "position": {
          "c": 0,
          "r": 0
        },
        "no": 1,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "四态必须区分",
          "发布/启用/执行/达成分离"
        ],
        "precondition": "由用户或上游模块发起（起始节点）",
        "failureHandling": "未发布策略不可启用 → 拒绝",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_load",
        "type": "policy_call",
        "title": "读取策略版本与适用条件",
        "executor": "策略运行服务",
        "system": "企业AI平台",
        "inputs": [
          "启用记录",
          "策略版本号"
        ],
        "outputs": [
          "固定版本与适用条件",
          "策略适用判定"
        ],
        "timeout": "20s",
        "retry": "2 次（只读）",
        "exception": "版本不可用/不适用 → 阻断并明确报错",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_version",
          "smon_c_states",
          "smon_c_silent"
        ],
        "position": {
          "c": 0,
          "r": 1
        },
        "no": 2,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本必须冻结",
          "四态必须区分",
          "禁止静默切换"
        ],
        "precondition": "前置节点「接收已确认采用的策略」完成后，输入：启用记录、策略版本号",
        "failureHandling": "版本不可用/不适用 → 阻断并明确报错",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 读取策略版本与适用条件",
          "sourceTemplate": "策略运行监控流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_load",
          "nodeType": "policy_call",
          "executor": "策略运行服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_data",
        "type": "condition",
        "title": "检查输入数据是否可用",
        "executor": "策略运行服务",
        "system": "企业AI平台",
        "inputs": [
          "输入数据源清单",
          "数据快照版本"
        ],
        "outputs": [
          "数据可用性结论（可用/不足/不可用）"
        ],
        "timeout": "30s",
        "retry": "1 次（只读）",
        "exception": "数据不足 → 生成待补数据事项",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_exit",
          "smon_c_silent"
        ],
        "position": {
          "c": 0,
          "r": 2
        },
        "no": 3,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "退出条件必须停止",
          "禁止静默切换"
        ],
        "precondition": "前置节点「读取策略版本与适用条件」完成后，输入：输入数据源清单、数据快照版本",
        "failureHandling": "数据不足 → 生成待补数据事项",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_cap",
        "type": "condition",
        "title": "检查执行前提：编排与能力可用",
        "executor": "策略运行服务",
        "system": "企业AI平台",
        "inputs": [
          "编排流程版本",
          "能力目录状态"
        ],
        "outputs": [
          "编排/能力可用性结论"
        ],
        "timeout": "20s",
        "retry": "1 次（只读）",
        "exception": "能力不可用 → 进入异常处理，不静默切换",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_silent",
          "smon_c_exit"
        ],
        "position": {
          "c": 0,
          "r": 3
        },
        "no": 4,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "禁止静默切换",
          "退出条件必须停止"
        ],
        "precondition": "前置节点「检查输入数据是否可用」完成后，输入：编排流程版本、能力目录状态",
        "failureHandling": "能力不可用 → 进入异常处理，不静默切换",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_run",
        "type": "capability_call",
        "title": "进入策略运行",
        "executor": "策略运行服务",
        "system": "企业AI平台",
        "inputs": [
          "策略版本与适用条件",
          "可用数据快照",
          "能力实例"
        ],
        "outputs": [
          "执行实例 ID",
          "执行状态（已执行）"
        ],
        "timeout": "120s",
        "retry": "最多 2 次（幂等且确认未写入）",
        "exception": "执行失败 → 进入异常处理；结果未知 → 人工核实",
        "versionRef": "strategy-runtime@v1.0",
        "description": "",
        "controls": [
          "smon_c_retry",
          "smon_c_exit",
          "smon_c_states",
          "smon_c_recheck_before_retry"
        ],
        "position": {
          "c": 1,
          "r": 0
        },
        "no": 5,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大重试次数",
          "退出条件必须停止",
          "四态必须区分",
          "执行失败先查原结果与操作号"
        ],
        "precondition": "前置节点「受控重试（≤2 次） / 注册或触发执行任务」完成后，输入：策略版本与适用条件、可用数据快照、能力实例",
        "failureHandling": "执行失败 → 进入异常处理；结果未知 → 人工核实",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 进入策略运行",
          "sourceTemplate": "策略运行监控流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_run",
          "nodeType": "capability_call",
          "executor": "策略运行服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_collect",
        "type": "metric_query",
        "title": "收集执行状态",
        "executor": "指标/运行日志服务",
        "system": "企业AI平台",
        "inputs": [
          "执行实例 ID",
          "结果指标口径"
        ],
        "outputs": [
          "执行结果数据",
          "结果完整性标记"
        ],
        "timeout": "30s",
        "retry": "2 次（只读）",
        "exception": "采集失败 → 结果未知，禁止直接重试",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_unknown",
          "smon_c_no_feedback",
          "smon_c_receipt_lost"
        ],
        "position": {
          "c": 1,
          "r": 1
        },
        "no": 6,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "结果未知禁止直接重试",
          "无反馈不等于成功",
          "回执丢失进入核查状态"
        ],
        "precondition": "前置节点「进入策略运行」完成后，输入：执行实例 ID、结果指标口径",
        "failureHandling": "采集失败 → 结果未知，禁止直接重试",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 收集执行状态",
          "sourceTemplate": "策略运行监控流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_collect",
          "nodeType": "metric_query",
          "executor": "指标/运行日志服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_audit",
        "type": "agent",
        "title": "审计 Agent 检查执行状态与回执",
        "executor": "审计 Agent",
        "system": "企业AI平台（审计替身）",
        "inputs": [
          "执行结果数据",
          "策略预期目标"
        ],
        "outputs": [
          "审计复核结论（达到/未达到/数据不足/失败/未知）"
        ],
        "timeout": "90s",
        "retry": "1 次（只读复核）",
        "exception": "审计不可用 → 结果按未知处理，转人工核实",
        "versionRef": "audit-standin@v1",
        "description": "审计 Agent 在策略执行后继续承担监控与复核职责，给出五类结论之一。",
        "controls": [
          "smon_c_audit",
          "smon_c_unknown",
          "smon_c_audit_no_confirm"
        ],
        "position": {
          "c": 1,
          "r": 2
        },
        "no": 7,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "审计 Agent 持续监控复核",
          "结果未知禁止直接重试",
          "审计不替代业务责任人确认"
        ],
        "precondition": "前置节点「收集业务回执」完成后，输入：执行结果数据、策略预期目标",
        "failureHandling": "审计不可用 → 结果按未知处理，转人工核实",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 审计 Agent 检查执行状态与回执",
          "sourceTemplate": "策略运行监控流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_audit",
          "nodeType": "agent",
          "executor": "审计 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_decide",
        "type": "condition",
        "title": "目标结果对照",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "审计复核结论"
        ],
        "outputs": [
          "结果分支：达到/未达到/数据不足/失败/未知"
        ],
        "timeout": "5s",
        "retry": "不重试",
        "exception": "结论缺失 → 按结果未知处理",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_states",
          "smon_c_exit",
          "smon_c_major_deviation",
          "smon_c_no_feedback"
        ],
        "position": {
          "c": 1,
          "r": 3
        },
        "no": 8,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "四态必须区分",
          "退出条件必须停止",
          "重大偏差必须告警或暂停",
          "无反馈不等于成功"
        ],
        "precondition": "前置节点「审计 Agent 检查执行状态与回执」完成后，输入：审计复核结论",
        "failureHandling": "结论缺失 → 按结果未知处理",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_success",
        "type": "data_process",
        "title": "记录成功并结束",
        "executor": "监控记录服务",
        "system": "企业AI平台",
        "inputs": [
          "审计复核结论：达到预期"
        ],
        "outputs": [
          "成功记录",
          "结果达成标记"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "记录失败 → 告警，保留执行实例 ID",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_states"
        ],
        "position": {
          "c": 2,
          "r": 0
        },
        "no": 9,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "四态必须区分"
        ],
        "precondition": "前置节点「告警 / 暂停 / 继续」完成后，输入：审计复核结论：达到预期",
        "failureHandling": "记录失败 → 告警，保留执行实例 ID",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_review",
        "type": "agent",
        "title": "进入复盘",
        "executor": "策略负责人 + 主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "未达预期结果",
          "差异分析输入"
        ],
        "outputs": [
          "复盘结论与改进事项"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "复盘未完成 → 保持未达预期状态",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_audit"
        ],
        "position": {
          "c": 2,
          "r": 1
        },
        "no": 10,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "审计 Agent 持续监控复核"
        ],
        "precondition": "前置节点「告警 / 暂停 / 继续」完成后，输入：未达预期结果、差异分析输入",
        "failureHandling": "复盘未完成 → 保持未达预期状态",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 进入复盘",
          "sourceTemplate": "策略运行监控流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_review",
          "nodeType": "agent",
          "executor": "策略负责人 + 主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_data_task",
        "type": "human_task",
        "title": "生成待补数据事项",
        "executor": "数据责任人",
        "system": "企业AI平台",
        "inputs": [
          "数据不足结论",
          "缺失字段/口径"
        ],
        "outputs": [
          "待补数据事项单（含责任人/期限）"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "超期未补 → 升级提醒并保持数据不足",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_exit"
        ],
        "position": {
          "c": 2,
          "r": 2
        },
        "no": 11,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "退出条件必须停止",
          "人工确认节点"
        ],
        "precondition": "前置节点「检查输入数据是否可用 / 目标结果对照」完成后，输入：数据不足结论、缺失字段/口径",
        "failureHandling": "超期未补 → 升级提醒并保持数据不足",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 生成待补数据事项",
          "sourceTemplate": "策略运行监控流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_data_task",
          "nodeType": "human_task",
          "executor": "数据责任人",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_exception",
        "type": "exception",
        "title": "进入异常处理",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "执行失败信息",
          "执行实例 ID",
          "幂等键"
        ],
        "outputs": [
          "异常单",
          "可重试判定（幂等且未写入）"
        ],
        "timeout": "—",
        "retry": "不重试（由重试节点受控执行）",
        "exception": "不可重试/超限 → 补偿并记录，停止自动重试",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_retry",
          "smon_c_exit",
          "smon_c_unknown",
          "smon_c_recheck_before_retry",
          "smon_c_receipt_lost",
          "smon_c_major_deviation"
        ],
        "position": {
          "c": 2,
          "r": 3
        },
        "no": 12,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大重试次数",
          "退出条件必须停止",
          "结果未知禁止直接重试",
          "执行失败先查原结果与操作号",
          "回执丢失进入核查状态",
          "重大偏差必须告警或暂停",
          "失败处理节点"
        ],
        "precondition": "前置节点「检查执行前提：编排与能力可用 / 告警 / 暂停 / 继续」完成后，输入：执行失败信息、执行实例 ID、幂等键",
        "failureHandling": "不可重试/超限 → 补偿并记录，停止自动重试",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_retry",
        "type": "retry",
        "title": "受控重试（≤2 次）",
        "executor": "策略运行服务",
        "system": "企业AI平台",
        "inputs": [
          "异常单",
          "可重试判定",
          "幂等键"
        ],
        "outputs": [
          "重试执行记录",
          "重试计数"
        ],
        "timeout": "120s",
        "retry": "最多 2 次（仅幂等且确认未写入）",
        "exception": "达到最大重试次数 → 补偿并记录",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_retry",
          "smon_c_exit",
          "smon_c_recheck_before_retry"
        ],
        "position": {
          "c": 3,
          "r": 0
        },
        "no": 13,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大重试次数",
          "退出条件必须停止",
          "执行失败先查原结果与操作号",
          "失败处理节点"
        ],
        "precondition": "前置节点「进入异常处理 / 结果未知：人工核实，禁止直接重试」完成后，输入：异常单、可重试判定、幂等键",
        "failureHandling": "达到最大重试次数 → 补偿并记录",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 受控重试（≤2 次）",
          "sourceTemplate": "策略运行监控流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_retry",
          "nodeType": "retry",
          "executor": "策略运行服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_verify",
        "type": "human_verify",
        "title": "结果未知：人工核实，禁止直接重试",
        "executor": "策略负责人/运维",
        "system": "企业AI平台",
        "inputs": [
          "执行实例 ID",
          "执行痕迹与幂等键"
        ],
        "outputs": [
          "核实结论（已执行/未执行/仍未知）"
        ],
        "timeout": "人工核实（不计超时）",
        "retry": "不重试（核实前禁止重试）",
        "exception": "核实未执行 → 允许受控重试；仍未知 → 继续挂起",
        "versionRef": "@self",
        "description": "结果未知状态下禁止直接重试；人工核实确认未执行后才可进入受控重试。",
        "controls": [
          "smon_c_unknown",
          "smon_c_exit",
          "smon_c_receipt_lost",
          "smon_c_recheck_before_retry"
        ],
        "position": {
          "c": 3,
          "r": 1
        },
        "no": 14,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "结果未知禁止直接重试",
          "退出条件必须停止",
          "回执丢失进入核查状态",
          "执行失败先查原结果与操作号",
          "人工确认节点"
        ],
        "precondition": "前置节点「目标结果对照」完成后，输入：执行实例 ID、执行痕迹与幂等键",
        "failureHandling": "核实未执行 → 允许受控重试；仍未知 → 继续挂起",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 结果未知：人工核实，禁止直接重试",
          "sourceTemplate": "策略运行监控流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_verify",
          "nodeType": "human_verify",
          "executor": "策略负责人/运维",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_compensation",
        "type": "compensation",
        "title": "补偿并记录",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "异常单或重试超限记录",
          "幂等键"
        ],
        "outputs": [
          "补偿记录",
          "人工处置任务"
        ],
        "timeout": "60s",
        "retry": "不重试（不可逆动作需人工）",
        "exception": "补偿失败 → 转人工处置并告警",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_exit",
          "smon_c_retry"
        ],
        "position": {
          "c": 3,
          "r": 2
        },
        "no": 15,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "退出条件必须停止",
          "最大重试次数",
          "失败处理节点"
        ],
        "precondition": "前置节点「进入异常处理 / 受控重试（≤2 次）」完成后，输入：异常单或重试超限记录、幂等键",
        "failureHandling": "补偿失败 → 转人工处置并告警",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 补偿并记录",
          "sourceTemplate": "策略运行监控流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_compensation",
          "nodeType": "compensation",
          "executor": "编排引擎",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_record",
        "type": "join",
        "title": "形成执行记录与复盘记录",
        "executor": "监控记录服务",
        "system": "企业AI平台",
        "inputs": [
          "成功/复盘/待补数据/人工核实/补偿记录"
        ],
        "outputs": [
          "监控记录（策略已执行+结果状态）"
        ],
        "timeout": "15s",
        "retry": "不重试",
        "exception": "记录失败 → 告警并保留各分支证据",
        "versionRef": "@self",
        "description": "汇合各结果分支，形成统一监控记录，明确区分四态。",
        "controls": [
          "smon_c_contract",
          "smon_c_states",
          "smon_c_trace_contract"
        ],
        "position": {
          "c": 3,
          "r": 3
        },
        "no": 16,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "输入输出契约门禁",
          "四态必须区分",
          "监控记录关联版本与快照"
        ],
        "precondition": "前置节点「结果未知：人工核实，禁止直接重试 / 记录成功并结束 / 进入复盘 / 生成待补数据事项 / 补偿并记录」完成后，输入：成功/复盘/待补数据/人工核实/补偿记录",
        "failureHandling": "记录失败 → 告警并保留各分支证据",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_feedback",
        "type": "end",
        "title": "更新策略反馈",
        "executor": "策略反馈服务",
        "system": "企业AI平台",
        "inputs": [
          "监控记录",
          "策略版本号"
        ],
        "outputs": [
          "策略反馈记录",
          "待优化事项"
        ],
        "timeout": "15s",
        "retry": "不重试",
        "exception": "更新失败 → 告警，不丢失监控记录",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_version",
          "smon_c_states",
          "smon_c_trace_contract"
        ],
        "position": {
          "c": 4,
          "r": 0
        },
        "no": 17,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本必须冻结",
          "四态必须区分",
          "监控记录关联版本与快照"
        ],
        "precondition": "前置节点「形成执行记录与复盘记录」完成后，输入：监控记录、策略版本号",
        "failureHandling": "更新失败 → 告警，不丢失监控记录",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_trigger",
        "type": "capability_call",
        "title": "注册或触发执行任务",
        "executor": "自动化任务模块",
        "system": "企业AI平台",
        "inputs": [
          "策略版本、适用条件与执行参数",
          "执行前提检查结果"
        ],
        "outputs": [
          "已注册任务标识与操作号（演示模拟）"
        ],
        "timeout": "30s",
        "retry": "最多 2 次（幂等）",
        "exception": "注册/触发失败 → 明确报错并停止，不写成功状态",
        "versionRef": "@self",
        "description": "将本次策略运行注册为自动化任务（记录任务版本、操作号与幂等键）并触发执行；注册或触发失败必须明确报错并停止，不得标记为已执行或成功。",
        "controls": [
          "smon_c_trace_contract",
          "smon_c_states"
        ],
        "position": {
          "c": 1,
          "r": 4
        },
        "precondition": "策略版本与适用条件已读取，编排流程与能力可用性检查通过",
        "no": 18,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "监控记录关联版本与快照",
          "四态必须区分"
        ],
        "failureHandling": "注册/触发失败 → 明确报错并停止，不写成功状态",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 注册或触发执行任务",
          "sourceTemplate": "策略运行监控流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_trigger",
          "nodeType": "capability_call",
          "executor": "自动化任务模块",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_receipt",
        "type": "metric_query",
        "title": "收集业务回执",
        "executor": "业务系统 / 自动化任务回执",
        "system": "企业AI平台",
        "inputs": [
          "执行任务标识与操作号",
          "执行状态记录"
        ],
        "outputs": [
          "业务回执与核对结果（成功 / 失败 / 无反馈 / 回执丢失）"
        ],
        "timeout": "60s",
        "retry": "最多 2 次（只读）",
        "exception": "回执丢失 → 进入核查状态；无反馈 → 按结果未知处理，禁止直接重试",
        "versionRef": "@self",
        "description": "按任务操作号收集自动化任务回执与业务系统回执，核对执行状态；无反馈不等于成功，回执丢失必须进入核查状态（人工核实），不得直接补写记录或标记成功。",
        "controls": [
          "smon_c_no_feedback",
          "smon_c_receipt_lost",
          "smon_c_unknown",
          "smon_c_trace_contract"
        ],
        "position": {
          "c": 1,
          "r": 5
        },
        "precondition": "任务已触发并采集到执行状态，业务回执已收集或明确标记无反馈/回执丢失",
        "no": 19,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "无反馈不等于成功",
          "回执丢失进入核查状态",
          "结果未知禁止直接重试",
          "监控记录关联版本与快照"
        ],
        "failureHandling": "回执丢失 → 进入核查状态；无反馈 → 按结果未知处理，禁止直接重试",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 收集业务回执",
          "sourceTemplate": "策略运行监控流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_receipt",
          "nodeType": "metric_query",
          "executor": "业务系统 / 自动化任务回执",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_action",
        "type": "branch_single",
        "title": "告警 / 暂停 / 继续",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "目标结果对照结论",
          "审计 Agent 检查结论",
          "偏差与回执核对结果"
        ],
        "outputs": [
          "继续 / 告警 / 暂停"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "无法判定 → 按告警/暂停处理并转人工确认，不得默认继续",
        "versionRef": "@self",
        "description": "依据目标结果对照与审计结论决定继续、告警或暂停：达到预期继续并记录成功；未达预期继续观察并进入复盘；重大偏差必须告警或暂停，等待业务责任人确认后再继续。",
        "controls": [
          "smon_c_major_deviation",
          "smon_c_exit",
          "smon_c_audit_no_confirm"
        ],
        "position": {
          "c": 2,
          "r": 4
        },
        "precondition": "目标结果对照完成，且审计 Agent 已给出检查结论",
        "no": 20,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "重大偏差必须告警或暂停",
          "退出条件必须停止",
          "审计不替代业务责任人确认"
        ],
        "failureHandling": "无法判定 → 按告警/暂停处理并转人工确认，不得默认继续",
        "sourceLabel": "系统预设 · 策略运行监控流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      }
    ],
    "edges": [
      {
        "from": "smon_start",
        "to": "smon_load",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "smon_load",
        "to": "smon_data",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "smon_data",
        "to": "smon_cap",
        "label": "数据可用",
        "kind": "flow"
      },
      {
        "from": "smon_data",
        "to": "smon_data_task",
        "label": "数据不足/不可用 → 生成待补数据事项",
        "kind": "branch"
      },
      {
        "from": "smon_cap",
        "to": "smon_exception",
        "label": "能力不可用 → 异常处理",
        "kind": "exit"
      },
      {
        "from": "smon_run",
        "to": "smon_collect",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "smon_audit",
        "to": "smon_decide",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "smon_decide",
        "to": "smon_data_task",
        "label": "数据不足",
        "kind": "branch"
      },
      {
        "from": "smon_decide",
        "to": "smon_verify",
        "label": "结果未知 → 禁止直接重试",
        "kind": "branch"
      },
      {
        "from": "smon_exception",
        "to": "smon_retry",
        "label": "可重试且幂等未写入",
        "kind": "branch"
      },
      {
        "from": "smon_exception",
        "to": "smon_compensation",
        "label": "超限/不可重试 → 补偿",
        "kind": "exit"
      },
      {
        "from": "smon_retry",
        "to": "smon_run",
        "label": "受控重试（≤2 次）",
        "kind": "loop"
      },
      {
        "from": "smon_retry",
        "to": "smon_compensation",
        "label": "达到最大重试次数",
        "kind": "exit"
      },
      {
        "from": "smon_verify",
        "to": "smon_retry",
        "label": "核实为未执行，允许受控重试",
        "kind": "branch"
      },
      {
        "from": "smon_verify",
        "to": "smon_record",
        "label": "核实结果已记录",
        "kind": "branch"
      },
      {
        "from": "smon_success",
        "to": "smon_record",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "smon_review",
        "to": "smon_record",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "smon_data_task",
        "to": "smon_record",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "smon_compensation",
        "to": "smon_record",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "smon_record",
        "to": "smon_feedback",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "smon_cap",
        "to": "smon_trigger",
        "label": "执行前提满足"
      },
      {
        "from": "smon_trigger",
        "to": "smon_run",
        "label": "任务已注册并触发"
      },
      {
        "from": "smon_collect",
        "to": "smon_receipt",
        "label": "执行状态汇入回执核对"
      },
      {
        "from": "smon_receipt",
        "to": "smon_audit",
        "label": "回执核对后提交审计"
      },
      {
        "from": "smon_decide",
        "to": "smon_action",
        "label": "对照结论"
      },
      {
        "from": "smon_action",
        "to": "smon_success",
        "label": "继续 · 达到预期"
      },
      {
        "from": "smon_action",
        "to": "smon_review",
        "label": "继续 · 未达预期（复盘）"
      },
      {
        "from": "smon_action",
        "to": "smon_exception",
        "label": "告警 / 暂停"
      }
    ],
    "controls": [
      {
        "id": "smon_c_states",
        "name": "四态必须区分",
        "level": "mandatory",
        "rule": "严格区分策略适用、策略已启用、策略已执行、策略结果达到预期，四态不得等同。"
      },
      {
        "id": "smon_c_unknown",
        "name": "结果未知禁止直接重试",
        "level": "mandatory",
        "rule": "结果未知时禁止直接重试，必须先由人工核实。"
      },
      {
        "id": "smon_c_retry",
        "name": "最大重试次数",
        "level": "mandatory",
        "rule": "最大重试次数 2 次；仅幂等且确认未写入时可重试。"
      },
      {
        "id": "smon_c_exit",
        "name": "退出条件必须停止",
        "level": "mandatory",
        "rule": "重试超限进入补偿/人工处置并停止自动流程；数据不足转待补事项。"
      },
      {
        "id": "smon_c_audit",
        "name": "审计 Agent 持续监控复核",
        "level": "mandatory",
        "rule": "审计 Agent 在策略执行后继续承担监控和复核职责。"
      },
      {
        "id": "smon_c_publish_enable",
        "name": "发布/启用/执行/达成分离",
        "level": "mandatory",
        "rule": "策略已启用不等于已执行，也不等于结果达到预期。"
      },
      {
        "id": "smon_c_version",
        "name": "版本必须冻结",
        "level": "mandatory",
        "rule": "按固定版本与适用条件读取策略，不静默切换版本。"
      },
      {
        "id": "smon_c_contract",
        "name": "输入输出契约门禁",
        "level": "mandatory",
        "rule": "关键节点缺少输入或输出契约时禁止发布。"
      },
      {
        "id": "smon_c_silent",
        "name": "禁止静默切换",
        "level": "mandatory",
        "rule": "不允许静默切换能力、版本或数据来源。"
      },
      {
        "id": "smon_c_recheck_before_retry",
        "name": "执行失败先查原结果与操作号",
        "rule": "执行失败不得直接重试，必须先检查原执行结果与操作号（幂等核对），确认未写入后才允许受控重试。",
        "level": "mandatory"
      },
      {
        "id": "smon_c_receipt_lost",
        "name": "回执丢失进入核查状态",
        "rule": "回执丢失时必须进入核查状态（人工核实），不得直接补写执行记录或标记成功。",
        "level": "mandatory"
      },
      {
        "id": "smon_c_no_feedback",
        "name": "无反馈不等于成功",
        "rule": "不得把“没有反馈”当成“执行成功”；无反馈按结果未知处理，进入人工核实。",
        "level": "mandatory"
      },
      {
        "id": "smon_c_major_deviation",
        "name": "重大偏差必须告警或暂停",
        "rule": "发现重大偏差时必须告警或暂停执行，等待业务责任人确认后再继续。",
        "level": "mandatory"
      },
      {
        "id": "smon_c_audit_no_confirm",
        "name": "审计不替代业务责任人确认",
        "rule": "审计 Agent 只负责收集、分析和提出结论，不替代业务责任人的最终确认。",
        "level": "mandatory"
      },
      {
        "id": "smon_c_trace_contract",
        "name": "监控记录关联版本与快照",
        "rule": "监控记录必须关联策略版本、流程版本、任务版本和当前数据快照。",
        "level": "mandatory"
      }
    ],
    "optionalControls": [
      {
        "id": "smon_o_trend",
        "name": "记录连续 3 期趋势",
        "rule": "监控记录附带连续 3 期结果趋势。"
      },
      {
        "id": "smon_o_alert",
        "name": "未达预期同时通知策略负责人",
        "rule": "未达预期分支触发时通知策略负责人。"
      }
    ],
    "canvas": {
      "width": 1420,
      "height": 1118,
      "nodeW": 228,
      "nodeH": 150
    },
    "layout": {
      "smon_start": {
        "x": 24,
        "y": 24
      },
      "smon_load": {
        "x": 24,
        "y": 208
      },
      "smon_data": {
        "x": 24,
        "y": 392
      },
      "smon_cap": {
        "x": 24,
        "y": 576
      },
      "smon_run": {
        "x": 310,
        "y": 24
      },
      "smon_collect": {
        "x": 310,
        "y": 208
      },
      "smon_audit": {
        "x": 310,
        "y": 392
      },
      "smon_decide": {
        "x": 310,
        "y": 576
      },
      "smon_success": {
        "x": 596,
        "y": 24
      },
      "smon_review": {
        "x": 596,
        "y": 208
      },
      "smon_data_task": {
        "x": 596,
        "y": 392
      },
      "smon_exception": {
        "x": 596,
        "y": 576
      },
      "smon_retry": {
        "x": 882,
        "y": 24
      },
      "smon_verify": {
        "x": 882,
        "y": 208
      },
      "smon_compensation": {
        "x": 882,
        "y": 392
      },
      "smon_record": {
        "x": 882,
        "y": 576
      },
      "smon_feedback": {
        "x": 1168,
        "y": 24
      },
      "smon_trigger": {
        "x": 310,
        "y": 760
      },
      "smon_receipt": {
        "x": 310,
        "y": 944
      },
      "smon_action": {
        "x": 596,
        "y": 760
      }
    },
    "counts": {
      "nodes": 20,
      "edges": 28
    }
  },
  "std_strategy_iterate": {
    "flowId": "std_strategy_iterate",
    "templateKey": "strategy_iterate",
    "name": "策略迭代与复盘流程",
    "shortName": "迭代复盘",
    "categoryKey": "strategy_iterate",
    "category": "策略迭代与复盘",
    "description": "根据策略执行结果、监控结论和业务变化，判断是否达到策略目标、分析偏差原因、评估是否需要调整、形成修订建议并重新进入共识与审计，发布新版本或终止策略，形成复盘记录；内置 6 条硬性退出条件，命中即停止自动迭代。",
    "goal": "在硬性退出条件约束下完成策略迭代判断与复盘，达到目标即结束、超限即停转人工",
    "triggerMode": "策略运行监控结论产出后触发（演示）",
    "tags": [
      "策略全生命周期",
      "迭代与复盘",
      "硬性退出条件"
    ],
    "trunk": [
      "执行结果",
      "监控与审计结论",
      "判断是否达标",
      "偏差原因分析",
      "形成修订建议",
      "重新共识",
      "审计修订",
      "发布新版本或终止",
      "复盘归档"
    ],
    "templateType": "system_preset",
    "systemPreset": true,
    "source": "系统内置",
    "owner": "系统",
    "ownerLabel": "系统",
    "lastModifiedBy": "系统",
    "createdAt": "2026-12-20 10:20",
    "updatedAt": "2026-12-20 10:20",
    "version": "1.0",
    "status": "published",
    "publishedVersion": "1.0",
    "draftVersion": null,
    "disabledVersion": null,
    "derivedFrom": null,
    "enabledOptionalControls": [],
    "contract": {
      "inputs": [
        "策略执行结果",
        "监控与审计结论",
        "业务变化输入"
      ],
      "outputs": [
        "策略修订建议 / 新版本或终止记录",
        "复盘记录（关联策略/流程/任务版本与数据快照）"
      ]
    },
    "versions": [
      {
        "version": "1.0",
        "status": "published",
        "publishedAt": "2026-12-20 10:20",
        "note": "系统标准模板首次发布",
        "modifiedBy": "系统"
      }
    ],
    "promptDoc": null,
    "matchAttrs": null,
    "matchResults": null,
    "matchResultsNote": null,
    "feedbackSources": null,
    "states": null,
    "statesNote": null,
    "hardExits": [
      {
        "id": "si_c_exit_goal",
        "name": "已达到目标",
        "desc": "已达到策略目标，结束迭代",
        "action": "结束迭代，形成复盘记录"
      },
      {
        "id": "si_c_exit_max_iter",
        "name": "达到最大迭代次数",
        "desc": "达到最大迭代次数（默认 3 次）",
        "action": "停止并转人工判断"
      },
      {
        "id": "si_c_exit_max_time",
        "name": "超过最大执行时间",
        "desc": "超过最大执行时间（默认 14 天）",
        "action": "停止并告警"
      },
      {
        "id": "si_c_exit_no_improve",
        "name": "连续多轮没有改善",
        "desc": "连续 2 轮结果没有改善",
        "action": "停止继续自动迭代"
      },
      {
        "id": "si_c_exit_data_missing",
        "name": "关键数据缺失或不一致",
        "desc": "关键数据缺失或数据不一致",
        "action": "停止并要求补充数据"
      },
      {
        "id": "si_c_exit_risk",
        "name": "触发重大风险阈值",
        "desc": "触发重大风险阈值",
        "action": "立即停止自动推进并告警"
      }
    ],
    "jumpBack": [
      {
        "toFlowId": "std_strategy_build",
        "toName": "策略生成与共建流程",
        "nodeId": "sb_user_consensus",
        "nodeTitle": "用户确认共识",
        "label": "修订建议重新进入共识（对应共建流程共识节点）"
      },
      {
        "toFlowId": "std_strategy_match",
        "toName": "策略匹配与消费流程",
        "nodeId": "sm_consume",
        "nodeTitle": "调用策略消费流程",
        "label": "新版本发布后进入策略消费"
      },
      {
        "toFlowId": "std_strategy_monitor",
        "toName": "策略运行监控与审计流程",
        "nodeId": "smon_collect",
        "nodeTitle": "收集执行状态",
        "label": "新版本启用后回到运行监控"
      }
    ],
    "usageCount": 14,
    "lastRunStatus": "warning",
    "runs": [
      {
        "runId": "run-si-20261223-01",
        "traceId": "tr-si-5a71c0",
        "at": "2026-12-23 23:05",
        "trigger": "监控流程结论产出后触发（演示）",
        "version": "1.0",
        "status": "warning",
        "result": "未达到目标且未触发硬性退出条件，已完成偏差分析；修订建议经用户共识与审计通过后形成新版本 v2（待启用），并生成复盘记录",
        "duration": "9.8s（模拟）",
        "mode": "演示模拟"
      },
      {
        "runId": "run-si-20261221-02",
        "traceId": "tr-si-2d9b11",
        "at": "2026-12-21 16:20",
        "trigger": "监控流程结论产出后触发（演示）",
        "version": "1.0",
        "status": "stopped",
        "result": "连续 2 轮没有改善，命中硬性退出条件，停止自动迭代并转人工判断，形成复盘记录",
        "duration": "1.2s（模拟）",
        "mode": "演示模拟"
      }
    ],
    "exceptions": [
      {
        "at": "2026-12-21 16:20",
        "nodeId": "si_guard_stop",
        "node": "硬性退出：停止自动迭代并告警",
        "code": "HARD_EXIT_NO_IMPROVE",
        "desc": "连续 2 轮没有改善，命中硬性退出条件",
        "exitCondition": "连续多轮没有改善 → 停止继续自动迭代",
        "handling": "停止自动迭代、记录退出条件、转人工判断并形成复盘记录",
        "status": "已停止"
      },
      {
        "at": "2026-12-19 10:40",
        "nodeId": "si_guard_stop",
        "node": "硬性退出：停止自动迭代并告警",
        "code": "HARD_EXIT_MAX_TIME",
        "desc": "超过最大执行时间 14 天",
        "exitCondition": "超过最大执行时间 → 停止并告警",
        "handling": "停止并发送告警，等待业务责任人判断",
        "status": "已告警"
      }
    ],
    "trace": {
      "traceId": "tr-si-5a71c0",
      "title": "复盘记录 → 退出条件、修订建议与共识审计反向追溯",
      "summary": "从复盘记录反查修订建议、用户共识、审计意见、偏差原因与执行/监控结论。",
      "steps": [
        {
          "nodeId": "si_review_record",
          "node": "形成复盘记录",
          "fact": "复盘记录已关联策略版本 v2、流程版本 v1.0、任务版本 task-20261223-07 与数据快照 snap-20261223",
          "evidence": "复盘记录 rev-20261223-01"
        },
        {
          "nodeId": "si_publish_version",
          "node": "发布新版本",
          "fact": "审计通过并人工确认后发布新版本 v2（待启用），旧版本保留",
          "evidence": "发布记录 pub-20261223-v2 · 人工确认 CFM-SI-02"
        },
        {
          "nodeId": "si_revise_audit",
          "node": "审计修订内容",
          "fact": "审计 Agent 复审通过：修订依据与回滚说明完整",
          "evidence": "审计回执 AUD-SI-20261223-03"
        },
        {
          "nodeId": "si_reconsensus",
          "node": "重新进入共识",
          "fact": "用户共识确认修订建议",
          "evidence": "共识记录 CON-SI-20261223-01"
        },
        {
          "nodeId": "si_deviation",
          "node": "分析偏差原因",
          "fact": "主 Agent 定位偏差：W44 入库晚于目标周",
          "evidence": "偏差分析 dev-20261223-02"
        },
        {
          "nodeId": "si_guard_cond",
          "node": "硬性退出条件校验",
          "fact": "迭代 1/3 次、执行 4 天、未触发硬性退出条件",
          "evidence": "退出条件校验 guard-20261223-01"
        }
      ]
    },
    "defs": {
      "1.0": {
        "flowId": "std_strategy_iterate",
        "templateKey": "strategy_iterate",
        "shortName": "迭代复盘",
        "categoryKey": "strategy_iterate",
        "category": "策略迭代与复盘",
        "name": "策略迭代与复盘流程",
        "purpose": "根据策略执行结果、监控结论和业务变化，判断是否达到策略目标、分析偏差原因、评估是否需要调整、形成修订建议并重新进入共识与审计，发布新版本或终止策略，形成复盘记录；内置 6 条硬性退出条件，命中即停止自动迭代。",
        "goal": "在硬性退出条件约束下完成策略迭代判断与复盘，达到目标即结束、超限即停转人工",
        "triggerMode": "策略运行监控结论产出后触发（演示）",
        "tags": [
          "策略全生命周期",
          "迭代与复盘",
          "硬性退出条件"
        ],
        "nodes": [
          {
            "id": "si_start",
            "type": "start",
            "title": "读取执行结果",
            "executor": "策略负责人 / 自动化任务回执",
            "system": "企业AI平台",
            "inputs": [
              "策略执行记录",
              "自动化任务回执"
            ],
            "outputs": [
              "执行结果基线（关联策略版本、流程版本、任务版本、数据快照）"
            ],
            "timeout": "20s",
            "retry": "不重试",
            "exception": "执行记录缺失 → 明确报错并停止，不进入迭代",
            "versionRef": "@self",
            "description": "读取已确认采用策略的执行结果、回执与执行记录（固定版本）。",
            "controls": [
              "si_c_trace",
              "si_c_contract"
            ],
            "position": {
              "c": 0,
              "r": 0
            },
            "no": 1,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "全过程追溯与记录关联",
              "输入输出契约门禁"
            ],
            "precondition": "由用户或上游模块发起（起始节点）",
            "failureHandling": "执行记录缺失 → 明确报错并停止，不进入迭代",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "si_monitor",
            "type": "agent",
            "title": "读取监控与审计结论",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "监控记录",
              "审计 Agent 结论",
              "业务变化输入"
            ],
            "outputs": [
              "监控结论摘要",
              "审计意见",
              "偏差事实"
            ],
            "timeout": "60s",
            "retry": "最多 2 次（只读）",
            "exception": "监控结论缺失 → 标记数据不足并按硬性退出条件处理",
            "versionRef": "@self",
            "description": "读取策略运行监控流程结论、审计 Agent 意见与业务变化输入，形成偏差事实摘要。",
            "controls": [
              "si_c_audit_sep",
              "si_c_trace"
            ],
            "position": {
              "c": 1,
              "r": 0
            },
            "no": 2,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "审计 Agent 独立检查修订",
              "全过程追溯与记录关联"
            ],
            "precondition": "前置节点「读取执行结果」完成后，输入：监控记录、审计 Agent 结论、业务变化输入",
            "failureHandling": "监控结论缺失 → 标记数据不足并按硬性退出条件处理",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略迭代与复盘流程 · 读取监控与审计结论",
              "sourceTemplate": "策略迭代与复盘流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "si_monitor",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "si_goal_cond",
            "type": "condition",
            "title": "判断是否达标",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "策略目标阈值",
              "实际执行结果"
            ],
            "outputs": [
              "已达到目标 / 未达到目标"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "目标无法判定 → 按未达到处理并提示数据不足",
            "versionRef": "@self",
            "description": "对照策略目标判断结果：已达到目标即满足硬性退出条件 1，结束迭代；未达到则进入硬性退出条件校验。",
            "controls": [
              "si_c_exit_goal"
            ],
            "position": {
              "c": 2,
              "r": 0
            },
            "no": 3,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "硬性退出条件·已达到目标"
            ],
            "precondition": "前置节点「读取监控与审计结论」完成后，输入：策略目标阈值、实际执行结果",
            "failureHandling": "目标无法判定 → 按未达到处理并提示数据不足",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "si_guard_cond",
            "type": "condition",
            "title": "硬性退出条件校验",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "迭代次数",
              "执行时长",
              "连续未改善轮次",
              "数据完整性",
              "风险指标"
            ],
            "outputs": [
              "触发的退出条件 / 未触发"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "条件无法判定 → 停止自动迭代并转人工判断",
            "versionRef": "@self",
            "description": "逐项校验 6 条硬性退出条件：达到最大迭代次数、超过最大执行时间、连续多轮无改善、关键数据缺失/不一致、触发重大风险阈值（以及达标）。任一触发即停止自动迭代。",
            "controls": [
              "si_c_exit_max_iter",
              "si_c_exit_max_time",
              "si_c_exit_no_improve",
              "si_c_exit_data_missing",
              "si_c_exit_risk"
            ],
            "position": {
              "c": 3,
              "r": 0
            },
            "precondition": "未达到策略目标，且执行结果、监控与审计结论已就绪",
            "no": 4,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "硬性退出条件·达到最大迭代次数",
              "硬性退出条件·超过最大执行时间",
              "硬性退出条件·连续多轮没有改善",
              "硬性退出条件·关键数据缺失或不一致",
              "硬性退出条件·触发重大风险阈值"
            ],
            "failureHandling": "条件无法判定 → 停止自动迭代并转人工判断",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "si_guard_stop",
            "type": "exception",
            "title": "硬性退出：停止自动迭代并告警",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "触发的退出条件"
            ],
            "outputs": [
              "硬性退出记录",
              "告警/转人工通知"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "告警发送失败 → 记录告警失败并保留退出记录",
            "versionRef": "@self",
            "description": "命中任一硬性退出条件（已达到目标 / 达到最大迭代次数 / 超过最大执行时间 / 连续多轮无改善 / 关键数据缺失或不一致 / 触发重大风险阈值）后立即停止自动推进，记录退出条件并告警或转人工判断。",
            "controls": [
              "si_c_exit_goal",
              "si_c_exit_max_iter",
              "si_c_exit_max_time",
              "si_c_exit_no_improve",
              "si_c_exit_data_missing",
              "si_c_exit_risk"
            ],
            "position": {
              "c": 3,
              "r": 1
            },
            "exitCondition": "命中任一硬性退出条件 → 立即停止自动推进并告警/转人工判断",
            "no": 5,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "硬性退出条件·已达到目标",
              "硬性退出条件·达到最大迭代次数",
              "硬性退出条件·超过最大执行时间",
              "硬性退出条件·连续多轮没有改善",
              "硬性退出条件·关键数据缺失或不一致",
              "硬性退出条件·触发重大风险阈值",
              "失败处理节点"
            ],
            "precondition": "前置节点「判断是否达标 / 硬性退出条件校验」完成后，输入：触发的退出条件",
            "failureHandling": "告警发送失败 → 记录告警失败并保留退出记录",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "si_deviation",
            "type": "agent",
            "title": "偏差原因分析",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "未达标结果",
              "监控结论摘要",
              "审计意见",
              "业务变化"
            ],
            "outputs": [
              "偏差原因清单（按影响排序）"
            ],
            "timeout": "90s",
            "retry": "最多 2 次",
            "exception": "分析失败 → 记录原因并转人工判断，不臆断",
            "versionRef": "@self",
            "description": "基于未达标结果、监控结论与审计意见分析偏差原因，按影响程度排序；证据不足时标注待补充。",
            "controls": [
              "si_c_trace"
            ],
            "position": {
              "c": 4,
              "r": 0
            },
            "no": 6,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "全过程追溯与记录关联"
            ],
            "precondition": "前置节点「硬性退出条件校验」完成后，输入：未达标结果、监控结论摘要、审计意见、业务变化",
            "failureHandling": "分析失败 → 记录原因并转人工判断，不臆断",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略迭代与复盘流程 · 偏差原因分析",
              "sourceTemplate": "策略迭代与复盘流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "si_deviation",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "si_adjust_eval",
            "type": "agent",
            "title": "评估是否需要调整",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "偏差原因清单",
              "策略适用条件"
            ],
            "outputs": [
              "调整评估结论（需要调整 / 维持观察 / 建议终止）"
            ],
            "timeout": "60s",
            "retry": "不重试",
            "exception": "评估失败 → 转人工判断",
            "versionRef": "@self",
            "description": "结合偏差原因、策略适用条件与执行成本，评估是否需要调整策略。",
            "controls": [
              "si_c_audit_sep"
            ],
            "position": {
              "c": 5,
              "r": 0
            },
            "no": 7,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "审计 Agent 独立检查修订"
            ],
            "precondition": "前置节点「偏差原因分析」完成后，输入：偏差原因清单、策略适用条件",
            "failureHandling": "评估失败 → 转人工判断",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略迭代与复盘流程 · 评估是否需要调整",
              "sourceTemplate": "策略迭代与复盘流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "si_adjust_eval",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "si_adjust_cond",
            "type": "condition",
            "title": "是否需要调整策略？",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "调整评估结论"
            ],
            "outputs": [
              "需要调整 / 不需要调整"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "条件无法判定 → 按需要调整并提示待人工确认",
            "versionRef": "@self",
            "description": "需要调整则进入修订建议；不需要调整则维持观察并形成复盘记录。",
            "controls": [
              "si_c_trace"
            ],
            "position": {
              "c": 6,
              "r": 0
            },
            "no": 8,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "全过程追溯与记录关联"
            ],
            "precondition": "前置节点「评估是否需要调整」完成后，输入：调整评估结论",
            "failureHandling": "条件无法判定 → 按需要调整并提示待人工确认",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "si_revise",
            "type": "agent",
            "title": "形成修订建议",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "偏差原因清单",
              "调整评估结论",
              "当前策略固定版本"
            ],
            "outputs": [
              "策略修订建议（含变更点与回滚说明）"
            ],
            "timeout": "90s",
            "retry": "最多 2 次",
            "exception": "修订建议生成失败 → 保留原版本并转人工",
            "versionRef": "@self",
            "description": "基于偏差原因与调整结论形成策略修订建议（变更点、预期影响、回滚说明、来源与版本）。",
            "controls": [
              "si_c_trace",
              "si_c_version",
              "si_c_silent"
            ],
            "position": {
              "c": 7,
              "r": 0
            },
            "no": 9,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "全过程追溯与记录关联",
              "版本必须冻结与保留",
              "禁止静默切换"
            ],
            "precondition": "前置节点「是否需要调整策略？ / 审计是否通过？」完成后，输入：偏差原因清单、调整评估结论、当前策略固定版本",
            "failureHandling": "修订建议生成失败 → 保留原版本并转人工",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略迭代与复盘流程 · 形成修订建议",
              "sourceTemplate": "策略迭代与复盘流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "si_revise",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "si_reconsensus",
            "type": "human_confirm",
            "title": "重新共识",
            "executor": "用户（策略负责人）",
            "system": "企业AI平台",
            "inputs": [
              "策略修订建议"
            ],
            "outputs": [
              "共识确认记录"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "未达成共识 → 保持等待或退回修订，不得跳过",
            "versionRef": "@self",
            "description": "修订建议回到用户共识确认；未达成共识不得进入审计与发布。",
            "controls": [
              "si_c_consensus"
            ],
            "position": {
              "c": 8,
              "r": 0
            },
            "exitCondition": "未达成用户共识 → 不得进入审计与发布",
            "no": 10,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "修订必须重新进入共识",
              "人工确认节点"
            ],
            "precondition": "前置节点「形成修订建议」完成后，输入：策略修订建议",
            "failureHandling": "未达成共识 → 保持等待或退回修订，不得跳过",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "si_revise_audit",
            "type": "agent",
            "title": "审计修订",
            "executor": "审计 Agent",
            "system": "企业AI平台",
            "inputs": [
              "策略修订建议",
              "共识确认记录",
              "执行与监控证据"
            ],
            "outputs": [
              "审计意见（通过 / 退回及问题清单）"
            ],
            "timeout": "90s",
            "retry": "最多 2 次（只读）",
            "exception": "审计不可用 → 明确报错并停止，不默认通过",
            "versionRef": "@self",
            "description": "审计 Agent 独立检查修订内容、依据与回滚说明，给出通过/退回意见；不替代业务责任人确认。",
            "controls": [
              "si_c_audit_sep",
              "si_c_silent"
            ],
            "position": {
              "c": 9,
              "r": 0
            },
            "no": 11,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "审计 Agent 独立检查修订",
              "禁止静默切换"
            ],
            "precondition": "前置节点「重新共识」完成后，输入：策略修订建议、共识确认记录、执行与监控证据",
            "failureHandling": "审计不可用 → 明确报错并停止，不默认通过",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略迭代与复盘流程 · 审计修订",
              "sourceTemplate": "策略迭代与复盘流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "si_revise_audit",
              "nodeType": "agent",
              "executor": "审计 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "si_audit_cond",
            "type": "condition",
            "title": "审计是否通过？",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "审计意见"
            ],
            "outputs": [
              "通过 / 退回"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "无法判定 → 按退回处理",
            "versionRef": "@self",
            "description": "审计未通过必须退回修订；通过后进入发布新版本或终止策略选择。",
            "controls": [
              "si_c_audit_sep"
            ],
            "position": {
              "c": 10,
              "r": 0
            },
            "no": 12,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "审计 Agent 独立检查修订"
            ],
            "precondition": "前置节点「审计修订」完成后，输入：审计意见",
            "failureHandling": "无法判定 → 按退回处理",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "si_release_mode",
            "type": "branch_single",
            "title": "发布新版本或终止",
            "executor": "用户（策略负责人）",
            "system": "企业AI平台",
            "inputs": [
              "审计通过记录",
              "共识确认记录"
            ],
            "outputs": [
              "发布新版本 / 终止策略"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "未选择 → 保持等待",
            "versionRef": "@self",
            "description": "由人工选择发布新版本或终止策略；发布与启用分离，不自动执行。",
            "controls": [
              "si_c_manual_publish",
              "si_c_version"
            ],
            "position": {
              "c": 11,
              "r": 0
            },
            "no": 13,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "发布新版本或终止必须人工确认",
              "版本必须冻结与保留",
              "人工确认节点"
            ],
            "precondition": "前置节点「审计是否通过？」完成后，输入：审计通过记录、共识确认记录",
            "failureHandling": "未选择 → 保持等待",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "si_publish_version",
            "type": "capability_call",
            "title": "发布新版本",
            "executor": "策略发布服务（人工确认）",
            "system": "企业AI平台",
            "inputs": [
              "发布新版本确认",
              "修订建议"
            ],
            "outputs": [
              "新策略版本（已发布，待启用）"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "发布失败 → 保持原已发布版本不变并明确报错",
            "versionRef": "@self",
            "description": "发布新版本策略并保留旧版本（冻结）；发布后不自动启用或执行。",
            "controls": [
              "si_c_manual_publish",
              "si_c_version",
              "si_c_trace"
            ],
            "position": {
              "c": 12,
              "r": 1
            },
            "no": 14,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "发布新版本或终止必须人工确认",
              "版本必须冻结与保留",
              "全过程追溯与记录关联",
              "人工确认节点"
            ],
            "precondition": "前置节点「发布新版本或终止」完成后，输入：发布新版本确认、修订建议",
            "failureHandling": "发布失败 → 保持原已发布版本不变并明确报错",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略迭代与复盘流程 · 发布新版本",
              "sourceTemplate": "策略迭代与复盘流程",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "si_publish_version",
              "nodeType": "capability_call",
              "executor": "策略发布服务（人工确认）",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "si_terminate",
            "type": "human_confirm",
            "title": "确认终止策略",
            "executor": "用户（策略负责人）",
            "system": "企业AI平台",
            "inputs": [
              "终止建议",
              "复盘事实"
            ],
            "outputs": [
              "策略终止记录"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "未确认 → 不终止，保持原状态",
            "versionRef": "@self",
            "description": "人工确认终止策略，保存终止原因与历史版本。",
            "controls": [
              "si_c_manual_publish",
              "si_c_version"
            ],
            "position": {
              "c": 12,
              "r": 2
            },
            "no": 15,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "发布新版本或终止必须人工确认",
              "版本必须冻结与保留",
              "人工确认节点"
            ],
            "precondition": "前置节点「发布新版本或终止」完成后，输入：终止建议、复盘事实",
            "failureHandling": "未确认 → 不终止，保持原状态",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "si_review_record",
            "type": "data_process",
            "title": "形成复盘记录并归档",
            "executor": "复盘记录服务",
            "system": "企业AI平台",
            "inputs": [
              "硬性退出记录 / 调整评估结论 / 发布新版本 / 终止策略"
            ],
            "outputs": [
              "复盘记录（可追溯）",
              "待优化事项"
            ],
            "timeout": "20s",
            "retry": "不重试",
            "exception": "记录失败 → 告警并保留迭代过程证据",
            "versionRef": "@self",
            "description": "汇总迭代过程、退出条件、偏差原因、修订与发布/终止结果，形成复盘记录并关联策略版本、流程版本、任务版本与数据快照。",
            "controls": [
              "si_c_trace",
              "si_c_version"
            ],
            "position": {
              "c": 13,
              "r": 1
            },
            "no": 16,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "全过程追溯与记录关联",
              "版本必须冻结与保留"
            ],
            "precondition": "前置节点「硬性退出：停止自动迭代并告警 / 是否需要调整策略？ / 发布新版本 / 确认终止策略」完成后，输入：硬性退出记录 / 调整评估结论 / 发布新版本 / 终止策略",
            "failureHandling": "记录失败 → 告警并保留迭代过程证据",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "si_end",
            "type": "end",
            "title": "结束迭代",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "复盘记录"
            ],
            "outputs": [
              "流程结束记录"
            ],
            "timeout": "5s",
            "retry": "不重试",
            "exception": "失败 → 明确报错并停止，不静默跳过",
            "versionRef": "@self",
            "description": "结束本次策略迭代与复盘流程。",
            "controls": [
              "si_c_trace"
            ],
            "position": {
              "c": 14,
              "r": 1
            },
            "no": 17,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "全过程追溯与记录关联"
            ],
            "precondition": "前置节点「形成复盘记录并归档」完成后，输入：复盘记录",
            "failureHandling": "失败 → 明确报错并停止，不静默跳过",
            "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          }
        ],
        "edges": [
          {
            "from": "si_start",
            "to": "si_monitor"
          },
          {
            "from": "si_monitor",
            "to": "si_goal_cond"
          },
          {
            "from": "si_goal_cond",
            "to": "si_guard_stop",
            "label": "已达到目标（硬性退出）"
          },
          {
            "from": "si_goal_cond",
            "to": "si_guard_cond",
            "label": "未达到目标"
          },
          {
            "from": "si_guard_cond",
            "to": "si_guard_stop",
            "label": "触发任一硬性退出条件"
          },
          {
            "from": "si_guard_cond",
            "to": "si_deviation",
            "label": "未触发退出条件"
          },
          {
            "from": "si_guard_stop",
            "to": "si_review_record",
            "label": "记录退出条件并复盘"
          },
          {
            "from": "si_deviation",
            "to": "si_adjust_eval"
          },
          {
            "from": "si_adjust_eval",
            "to": "si_adjust_cond"
          },
          {
            "from": "si_adjust_cond",
            "to": "si_revise",
            "label": "需要调整"
          },
          {
            "from": "si_adjust_cond",
            "to": "si_review_record",
            "label": "不需要调整（维持观察）"
          },
          {
            "from": "si_revise",
            "to": "si_reconsensus"
          },
          {
            "from": "si_reconsensus",
            "to": "si_revise_audit",
            "label": "达成共识"
          },
          {
            "from": "si_revise_audit",
            "to": "si_audit_cond"
          },
          {
            "from": "si_audit_cond",
            "to": "si_revise",
            "label": "退回修订"
          },
          {
            "from": "si_audit_cond",
            "to": "si_release_mode",
            "label": "审计通过"
          },
          {
            "from": "si_release_mode",
            "to": "si_publish_version",
            "label": "发布新版本"
          },
          {
            "from": "si_release_mode",
            "to": "si_terminate",
            "label": "终止策略"
          },
          {
            "from": "si_publish_version",
            "to": "si_review_record"
          },
          {
            "from": "si_terminate",
            "to": "si_review_record"
          },
          {
            "from": "si_review_record",
            "to": "si_end"
          }
        ],
        "controls": [
          {
            "id": "si_c_exit_goal",
            "name": "硬性退出条件·已达到目标",
            "rule": "已达到策略目标 → 立即结束迭代，形成复盘记录，不再自动修订。",
            "level": "mandatory"
          },
          {
            "id": "si_c_exit_max_iter",
            "name": "硬性退出条件·达到最大迭代次数",
            "rule": "达到最大迭代次数（默认 3 次）→ 停止自动迭代并转人工判断。",
            "level": "mandatory"
          },
          {
            "id": "si_c_exit_max_time",
            "name": "硬性退出条件·超过最大执行时间",
            "rule": "超过最大执行时间（默认 14 天）→ 停止并告警。",
            "level": "mandatory"
          },
          {
            "id": "si_c_exit_no_improve",
            "name": "硬性退出条件·连续多轮没有改善",
            "rule": "连续多轮（默认 2 轮）没有改善 → 停止继续自动迭代。",
            "level": "mandatory"
          },
          {
            "id": "si_c_exit_data_missing",
            "name": "硬性退出条件·关键数据缺失或不一致",
            "rule": "关键数据缺失或数据不一致 → 停止并要求补充数据。",
            "level": "mandatory"
          },
          {
            "id": "si_c_exit_risk",
            "name": "硬性退出条件·触发重大风险阈值",
            "rule": "触发重大风险阈值 → 立即停止自动推进并告警。",
            "level": "mandatory"
          },
          {
            "id": "si_c_consensus",
            "name": "修订必须重新进入共识",
            "rule": "策略修订建议未达用户共识确认，不得进入审计与发布。",
            "level": "mandatory"
          },
          {
            "id": "si_c_audit_sep",
            "name": "审计 Agent 独立检查修订",
            "rule": "审计 Agent 只独立检查修订内容并提出意见，不自行发布；审计不通过必须退回修订。",
            "level": "mandatory"
          },
          {
            "id": "si_c_manual_publish",
            "name": "发布新版本或终止必须人工确认",
            "rule": "发布新版本、终止策略必须人工确认，不自动发布或终止。",
            "level": "mandatory"
          },
          {
            "id": "si_c_version",
            "name": "版本必须冻结与保留",
            "rule": "新版本发布不覆盖旧版本；迭代与复盘记录必须保留策略版本与来源。",
            "level": "mandatory"
          },
          {
            "id": "si_c_trace",
            "name": "全过程追溯与记录关联",
            "rule": "迭代/复盘记录必须关联策略版本、流程版本、任务版本与当前数据快照。",
            "level": "mandatory"
          },
          {
            "id": "si_c_contract",
            "name": "输入输出契约门禁",
            "rule": "关键节点缺少输入或输出契约时禁止发布。",
            "level": "mandatory"
          },
          {
            "id": "si_c_silent",
            "name": "禁止静默切换",
            "rule": "不允许静默切换版本、数据来源或模型；不可用必须明确报错。",
            "level": "mandatory"
          }
        ],
        "optionalControls": [
          {
            "id": "si_o_risk_rollback",
            "name": "风险触发时自动回退到上一已发布版本（可选）",
            "rule": "触发重大风险阈值并停止自动推进后，自动将当前版本回退为上一已发布版本；需业务责任人启用。",
            "level": "optional"
          },
          {
            "id": "si_o_weekly_remind",
            "name": "复盘周期提醒（可选）",
            "rule": "按周提醒策略负责人查看复盘记录与待优化事项。",
            "level": "optional"
          },
          {
            "id": "si_o_dual_sign",
            "name": "修订建议双人会签（可选）",
            "rule": "发布新版本前增加第二责任人会签。",
            "level": "optional"
          }
        ],
        "hardExits": [
          {
            "id": "si_c_exit_goal",
            "name": "已达到目标",
            "desc": "已达到策略目标，结束迭代",
            "action": "结束迭代，形成复盘记录"
          },
          {
            "id": "si_c_exit_max_iter",
            "name": "达到最大迭代次数",
            "desc": "达到最大迭代次数（默认 3 次）",
            "action": "停止并转人工判断"
          },
          {
            "id": "si_c_exit_max_time",
            "name": "超过最大执行时间",
            "desc": "超过最大执行时间（默认 14 天）",
            "action": "停止并告警"
          },
          {
            "id": "si_c_exit_no_improve",
            "name": "连续多轮没有改善",
            "desc": "连续 2 轮结果没有改善",
            "action": "停止继续自动迭代"
          },
          {
            "id": "si_c_exit_data_missing",
            "name": "关键数据缺失或不一致",
            "desc": "关键数据缺失或数据不一致",
            "action": "停止并要求补充数据"
          },
          {
            "id": "si_c_exit_risk",
            "name": "触发重大风险阈值",
            "desc": "触发重大风险阈值",
            "action": "立即停止自动推进并告警"
          }
        ],
        "contract": {
          "inputs": [
            "策略执行结果",
            "监控与审计结论",
            "业务变化输入"
          ],
          "outputs": [
            "策略修订建议 / 新版本或终止记录",
            "复盘记录（关联策略/流程/任务版本与数据快照）"
          ]
        },
        "jumpBack": [
          {
            "toFlowId": "std_strategy_build",
            "toName": "策略生成与共建流程",
            "nodeId": "sb_user_consensus",
            "nodeTitle": "用户确认共识",
            "label": "修订建议重新进入共识（对应共建流程共识节点）"
          },
          {
            "toFlowId": "std_strategy_match",
            "toName": "策略匹配与消费流程",
            "nodeId": "sm_consume",
            "nodeTitle": "调用策略消费流程",
            "label": "新版本发布后进入策略消费"
          },
          {
            "toFlowId": "std_strategy_monitor",
            "toName": "策略运行监控与审计流程",
            "nodeId": "smon_collect",
            "nodeTitle": "收集执行状态",
            "label": "新版本启用后回到运行监控"
          }
        ],
        "runs": [
          {
            "runId": "run-si-20261223-01",
            "traceId": "tr-si-5a71c0",
            "at": "2026-12-23 23:05",
            "trigger": "监控流程结论产出后触发（演示）",
            "version": "1.0",
            "status": "warning",
            "result": "未达到目标且未触发硬性退出条件，已完成偏差分析；修订建议经用户共识与审计通过后形成新版本 v2（待启用），并生成复盘记录",
            "duration": "9.8s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-si-20261221-02",
            "traceId": "tr-si-2d9b11",
            "at": "2026-12-21 16:20",
            "trigger": "监控流程结论产出后触发（演示）",
            "version": "1.0",
            "status": "stopped",
            "result": "连续 2 轮没有改善，命中硬性退出条件，停止自动迭代并转人工判断，形成复盘记录",
            "duration": "1.2s（模拟）",
            "mode": "演示模拟"
          }
        ],
        "exceptions": [
          {
            "at": "2026-12-21 16:20",
            "nodeId": "si_guard_stop",
            "node": "硬性退出：停止自动迭代并告警",
            "code": "HARD_EXIT_NO_IMPROVE",
            "desc": "连续 2 轮没有改善，命中硬性退出条件",
            "exitCondition": "连续多轮没有改善 → 停止继续自动迭代",
            "handling": "停止自动迭代、记录退出条件、转人工判断并形成复盘记录",
            "status": "已停止"
          },
          {
            "at": "2026-12-19 10:40",
            "nodeId": "si_guard_stop",
            "node": "硬性退出：停止自动迭代并告警",
            "code": "HARD_EXIT_MAX_TIME",
            "desc": "超过最大执行时间 14 天",
            "exitCondition": "超过最大执行时间 → 停止并告警",
            "handling": "停止并发送告警，等待业务责任人判断",
            "status": "已告警"
          }
        ],
        "trace": {
          "traceId": "tr-si-5a71c0",
          "title": "复盘记录 → 退出条件、修订建议与共识审计反向追溯",
          "summary": "从复盘记录反查修订建议、用户共识、审计意见、偏差原因与执行/监控结论。",
          "steps": [
            {
              "nodeId": "si_review_record",
              "node": "形成复盘记录",
              "fact": "复盘记录已关联策略版本 v2、流程版本 v1.0、任务版本 task-20261223-07 与数据快照 snap-20261223",
              "evidence": "复盘记录 rev-20261223-01"
            },
            {
              "nodeId": "si_publish_version",
              "node": "发布新版本",
              "fact": "审计通过并人工确认后发布新版本 v2（待启用），旧版本保留",
              "evidence": "发布记录 pub-20261223-v2 · 人工确认 CFM-SI-02"
            },
            {
              "nodeId": "si_revise_audit",
              "node": "审计修订内容",
              "fact": "审计 Agent 复审通过：修订依据与回滚说明完整",
              "evidence": "审计回执 AUD-SI-20261223-03"
            },
            {
              "nodeId": "si_reconsensus",
              "node": "重新进入共识",
              "fact": "用户共识确认修订建议",
              "evidence": "共识记录 CON-SI-20261223-01"
            },
            {
              "nodeId": "si_deviation",
              "node": "分析偏差原因",
              "fact": "主 Agent 定位偏差：W44 入库晚于目标周",
              "evidence": "偏差分析 dev-20261223-02"
            },
            {
              "nodeId": "si_guard_cond",
              "node": "硬性退出条件校验",
              "fact": "迭代 1/3 次、执行 4 天、未触发硬性退出条件",
              "evidence": "退出条件校验 guard-20261223-01"
            }
          ]
        },
        "usageCount": 14,
        "lastRunStatus": "warning",
        "trunk": [
          "执行结果",
          "监控与审计结论",
          "判断是否达标",
          "偏差原因分析",
          "形成修订建议",
          "重新共识",
          "审计修订",
          "发布新版本或终止",
          "复盘归档"
        ],
        "version": "1.0",
        "layout": {
          "si_start": {
            "x": 24,
            "y": 24
          },
          "si_monitor": {
            "x": 310,
            "y": 24
          },
          "si_goal_cond": {
            "x": 596,
            "y": 24
          },
          "si_guard_cond": {
            "x": 882,
            "y": 24
          },
          "si_guard_stop": {
            "x": 882,
            "y": 208
          },
          "si_deviation": {
            "x": 1168,
            "y": 24
          },
          "si_adjust_eval": {
            "x": 1454,
            "y": 24
          },
          "si_adjust_cond": {
            "x": 1740,
            "y": 24
          },
          "si_revise": {
            "x": 2026,
            "y": 24
          },
          "si_reconsensus": {
            "x": 2312,
            "y": 24
          },
          "si_revise_audit": {
            "x": 2598,
            "y": 24
          },
          "si_audit_cond": {
            "x": 2884,
            "y": 24
          },
          "si_release_mode": {
            "x": 3170,
            "y": 24
          },
          "si_publish_version": {
            "x": 3456,
            "y": 208
          },
          "si_terminate": {
            "x": 3456,
            "y": 392
          },
          "si_review_record": {
            "x": 3742,
            "y": 208
          },
          "si_end": {
            "x": 4028,
            "y": 208
          }
        },
        "canvas": {
          "width": 4280,
          "height": 566,
          "nodeW": 228,
          "nodeH": 150
        },
        "counts": {
          "nodes": 17,
          "edges": 21
        }
      }
    },
    "nodes": [
      {
        "id": "si_start",
        "type": "start",
        "title": "读取执行结果",
        "executor": "策略负责人 / 自动化任务回执",
        "system": "企业AI平台",
        "inputs": [
          "策略执行记录",
          "自动化任务回执"
        ],
        "outputs": [
          "执行结果基线（关联策略版本、流程版本、任务版本、数据快照）"
        ],
        "timeout": "20s",
        "retry": "不重试",
        "exception": "执行记录缺失 → 明确报错并停止，不进入迭代",
        "versionRef": "@self",
        "description": "读取已确认采用策略的执行结果、回执与执行记录（固定版本）。",
        "controls": [
          "si_c_trace",
          "si_c_contract"
        ],
        "position": {
          "c": 0,
          "r": 0
        },
        "no": 1,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "全过程追溯与记录关联",
          "输入输出契约门禁"
        ],
        "precondition": "由用户或上游模块发起（起始节点）",
        "failureHandling": "执行记录缺失 → 明确报错并停止，不进入迭代",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "si_monitor",
        "type": "agent",
        "title": "读取监控与审计结论",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "监控记录",
          "审计 Agent 结论",
          "业务变化输入"
        ],
        "outputs": [
          "监控结论摘要",
          "审计意见",
          "偏差事实"
        ],
        "timeout": "60s",
        "retry": "最多 2 次（只读）",
        "exception": "监控结论缺失 → 标记数据不足并按硬性退出条件处理",
        "versionRef": "@self",
        "description": "读取策略运行监控流程结论、审计 Agent 意见与业务变化输入，形成偏差事实摘要。",
        "controls": [
          "si_c_audit_sep",
          "si_c_trace"
        ],
        "position": {
          "c": 1,
          "r": 0
        },
        "no": 2,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "审计 Agent 独立检查修订",
          "全过程追溯与记录关联"
        ],
        "precondition": "前置节点「读取执行结果」完成后，输入：监控记录、审计 Agent 结论、业务变化输入",
        "failureHandling": "监控结论缺失 → 标记数据不足并按硬性退出条件处理",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略迭代与复盘流程 · 读取监控与审计结论",
          "sourceTemplate": "策略迭代与复盘流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "si_monitor",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "si_goal_cond",
        "type": "condition",
        "title": "判断是否达标",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "策略目标阈值",
          "实际执行结果"
        ],
        "outputs": [
          "已达到目标 / 未达到目标"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "目标无法判定 → 按未达到处理并提示数据不足",
        "versionRef": "@self",
        "description": "对照策略目标判断结果：已达到目标即满足硬性退出条件 1，结束迭代；未达到则进入硬性退出条件校验。",
        "controls": [
          "si_c_exit_goal"
        ],
        "position": {
          "c": 2,
          "r": 0
        },
        "no": 3,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "硬性退出条件·已达到目标"
        ],
        "precondition": "前置节点「读取监控与审计结论」完成后，输入：策略目标阈值、实际执行结果",
        "failureHandling": "目标无法判定 → 按未达到处理并提示数据不足",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "si_guard_cond",
        "type": "condition",
        "title": "硬性退出条件校验",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "迭代次数",
          "执行时长",
          "连续未改善轮次",
          "数据完整性",
          "风险指标"
        ],
        "outputs": [
          "触发的退出条件 / 未触发"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "条件无法判定 → 停止自动迭代并转人工判断",
        "versionRef": "@self",
        "description": "逐项校验 6 条硬性退出条件：达到最大迭代次数、超过最大执行时间、连续多轮无改善、关键数据缺失/不一致、触发重大风险阈值（以及达标）。任一触发即停止自动迭代。",
        "controls": [
          "si_c_exit_max_iter",
          "si_c_exit_max_time",
          "si_c_exit_no_improve",
          "si_c_exit_data_missing",
          "si_c_exit_risk"
        ],
        "position": {
          "c": 3,
          "r": 0
        },
        "precondition": "未达到策略目标，且执行结果、监控与审计结论已就绪",
        "no": 4,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "硬性退出条件·达到最大迭代次数",
          "硬性退出条件·超过最大执行时间",
          "硬性退出条件·连续多轮没有改善",
          "硬性退出条件·关键数据缺失或不一致",
          "硬性退出条件·触发重大风险阈值"
        ],
        "failureHandling": "条件无法判定 → 停止自动迭代并转人工判断",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "si_guard_stop",
        "type": "exception",
        "title": "硬性退出：停止自动迭代并告警",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "触发的退出条件"
        ],
        "outputs": [
          "硬性退出记录",
          "告警/转人工通知"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "告警发送失败 → 记录告警失败并保留退出记录",
        "versionRef": "@self",
        "description": "命中任一硬性退出条件（已达到目标 / 达到最大迭代次数 / 超过最大执行时间 / 连续多轮无改善 / 关键数据缺失或不一致 / 触发重大风险阈值）后立即停止自动推进，记录退出条件并告警或转人工判断。",
        "controls": [
          "si_c_exit_goal",
          "si_c_exit_max_iter",
          "si_c_exit_max_time",
          "si_c_exit_no_improve",
          "si_c_exit_data_missing",
          "si_c_exit_risk"
        ],
        "position": {
          "c": 3,
          "r": 1
        },
        "exitCondition": "命中任一硬性退出条件 → 立即停止自动推进并告警/转人工判断",
        "no": 5,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "硬性退出条件·已达到目标",
          "硬性退出条件·达到最大迭代次数",
          "硬性退出条件·超过最大执行时间",
          "硬性退出条件·连续多轮没有改善",
          "硬性退出条件·关键数据缺失或不一致",
          "硬性退出条件·触发重大风险阈值",
          "失败处理节点"
        ],
        "precondition": "前置节点「判断是否达标 / 硬性退出条件校验」完成后，输入：触发的退出条件",
        "failureHandling": "告警发送失败 → 记录告警失败并保留退出记录",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "si_deviation",
        "type": "agent",
        "title": "偏差原因分析",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "未达标结果",
          "监控结论摘要",
          "审计意见",
          "业务变化"
        ],
        "outputs": [
          "偏差原因清单（按影响排序）"
        ],
        "timeout": "90s",
        "retry": "最多 2 次",
        "exception": "分析失败 → 记录原因并转人工判断，不臆断",
        "versionRef": "@self",
        "description": "基于未达标结果、监控结论与审计意见分析偏差原因，按影响程度排序；证据不足时标注待补充。",
        "controls": [
          "si_c_trace"
        ],
        "position": {
          "c": 4,
          "r": 0
        },
        "no": 6,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "全过程追溯与记录关联"
        ],
        "precondition": "前置节点「硬性退出条件校验」完成后，输入：未达标结果、监控结论摘要、审计意见、业务变化",
        "failureHandling": "分析失败 → 记录原因并转人工判断，不臆断",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略迭代与复盘流程 · 偏差原因分析",
          "sourceTemplate": "策略迭代与复盘流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "si_deviation",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "si_adjust_eval",
        "type": "agent",
        "title": "评估是否需要调整",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "偏差原因清单",
          "策略适用条件"
        ],
        "outputs": [
          "调整评估结论（需要调整 / 维持观察 / 建议终止）"
        ],
        "timeout": "60s",
        "retry": "不重试",
        "exception": "评估失败 → 转人工判断",
        "versionRef": "@self",
        "description": "结合偏差原因、策略适用条件与执行成本，评估是否需要调整策略。",
        "controls": [
          "si_c_audit_sep"
        ],
        "position": {
          "c": 5,
          "r": 0
        },
        "no": 7,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "审计 Agent 独立检查修订"
        ],
        "precondition": "前置节点「偏差原因分析」完成后，输入：偏差原因清单、策略适用条件",
        "failureHandling": "评估失败 → 转人工判断",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略迭代与复盘流程 · 评估是否需要调整",
          "sourceTemplate": "策略迭代与复盘流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "si_adjust_eval",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "si_adjust_cond",
        "type": "condition",
        "title": "是否需要调整策略？",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "调整评估结论"
        ],
        "outputs": [
          "需要调整 / 不需要调整"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "条件无法判定 → 按需要调整并提示待人工确认",
        "versionRef": "@self",
        "description": "需要调整则进入修订建议；不需要调整则维持观察并形成复盘记录。",
        "controls": [
          "si_c_trace"
        ],
        "position": {
          "c": 6,
          "r": 0
        },
        "no": 8,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "全过程追溯与记录关联"
        ],
        "precondition": "前置节点「评估是否需要调整」完成后，输入：调整评估结论",
        "failureHandling": "条件无法判定 → 按需要调整并提示待人工确认",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "si_revise",
        "type": "agent",
        "title": "形成修订建议",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "偏差原因清单",
          "调整评估结论",
          "当前策略固定版本"
        ],
        "outputs": [
          "策略修订建议（含变更点与回滚说明）"
        ],
        "timeout": "90s",
        "retry": "最多 2 次",
        "exception": "修订建议生成失败 → 保留原版本并转人工",
        "versionRef": "@self",
        "description": "基于偏差原因与调整结论形成策略修订建议（变更点、预期影响、回滚说明、来源与版本）。",
        "controls": [
          "si_c_trace",
          "si_c_version",
          "si_c_silent"
        ],
        "position": {
          "c": 7,
          "r": 0
        },
        "no": 9,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "全过程追溯与记录关联",
          "版本必须冻结与保留",
          "禁止静默切换"
        ],
        "precondition": "前置节点「是否需要调整策略？ / 审计是否通过？」完成后，输入：偏差原因清单、调整评估结论、当前策略固定版本",
        "failureHandling": "修订建议生成失败 → 保留原版本并转人工",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略迭代与复盘流程 · 形成修订建议",
          "sourceTemplate": "策略迭代与复盘流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "si_revise",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "si_reconsensus",
        "type": "human_confirm",
        "title": "重新共识",
        "executor": "用户（策略负责人）",
        "system": "企业AI平台",
        "inputs": [
          "策略修订建议"
        ],
        "outputs": [
          "共识确认记录"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "未达成共识 → 保持等待或退回修订，不得跳过",
        "versionRef": "@self",
        "description": "修订建议回到用户共识确认；未达成共识不得进入审计与发布。",
        "controls": [
          "si_c_consensus"
        ],
        "position": {
          "c": 8,
          "r": 0
        },
        "exitCondition": "未达成用户共识 → 不得进入审计与发布",
        "no": 10,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "修订必须重新进入共识",
          "人工确认节点"
        ],
        "precondition": "前置节点「形成修订建议」完成后，输入：策略修订建议",
        "failureHandling": "未达成共识 → 保持等待或退回修订，不得跳过",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "si_revise_audit",
        "type": "agent",
        "title": "审计修订",
        "executor": "审计 Agent",
        "system": "企业AI平台",
        "inputs": [
          "策略修订建议",
          "共识确认记录",
          "执行与监控证据"
        ],
        "outputs": [
          "审计意见（通过 / 退回及问题清单）"
        ],
        "timeout": "90s",
        "retry": "最多 2 次（只读）",
        "exception": "审计不可用 → 明确报错并停止，不默认通过",
        "versionRef": "@self",
        "description": "审计 Agent 独立检查修订内容、依据与回滚说明，给出通过/退回意见；不替代业务责任人确认。",
        "controls": [
          "si_c_audit_sep",
          "si_c_silent"
        ],
        "position": {
          "c": 9,
          "r": 0
        },
        "no": 11,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "审计 Agent 独立检查修订",
          "禁止静默切换"
        ],
        "precondition": "前置节点「重新共识」完成后，输入：策略修订建议、共识确认记录、执行与监控证据",
        "failureHandling": "审计不可用 → 明确报错并停止，不默认通过",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略迭代与复盘流程 · 审计修订",
          "sourceTemplate": "策略迭代与复盘流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "si_revise_audit",
          "nodeType": "agent",
          "executor": "审计 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "si_audit_cond",
        "type": "condition",
        "title": "审计是否通过？",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "审计意见"
        ],
        "outputs": [
          "通过 / 退回"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "无法判定 → 按退回处理",
        "versionRef": "@self",
        "description": "审计未通过必须退回修订；通过后进入发布新版本或终止策略选择。",
        "controls": [
          "si_c_audit_sep"
        ],
        "position": {
          "c": 10,
          "r": 0
        },
        "no": 12,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "审计 Agent 独立检查修订"
        ],
        "precondition": "前置节点「审计修订」完成后，输入：审计意见",
        "failureHandling": "无法判定 → 按退回处理",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "si_release_mode",
        "type": "branch_single",
        "title": "发布新版本或终止",
        "executor": "用户（策略负责人）",
        "system": "企业AI平台",
        "inputs": [
          "审计通过记录",
          "共识确认记录"
        ],
        "outputs": [
          "发布新版本 / 终止策略"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "未选择 → 保持等待",
        "versionRef": "@self",
        "description": "由人工选择发布新版本或终止策略；发布与启用分离，不自动执行。",
        "controls": [
          "si_c_manual_publish",
          "si_c_version"
        ],
        "position": {
          "c": 11,
          "r": 0
        },
        "no": 13,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "发布新版本或终止必须人工确认",
          "版本必须冻结与保留",
          "人工确认节点"
        ],
        "precondition": "前置节点「审计是否通过？」完成后，输入：审计通过记录、共识确认记录",
        "failureHandling": "未选择 → 保持等待",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "si_publish_version",
        "type": "capability_call",
        "title": "发布新版本",
        "executor": "策略发布服务（人工确认）",
        "system": "企业AI平台",
        "inputs": [
          "发布新版本确认",
          "修订建议"
        ],
        "outputs": [
          "新策略版本（已发布，待启用）"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "发布失败 → 保持原已发布版本不变并明确报错",
        "versionRef": "@self",
        "description": "发布新版本策略并保留旧版本（冻结）；发布后不自动启用或执行。",
        "controls": [
          "si_c_manual_publish",
          "si_c_version",
          "si_c_trace"
        ],
        "position": {
          "c": 12,
          "r": 1
        },
        "no": 14,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "发布新版本或终止必须人工确认",
          "版本必须冻结与保留",
          "全过程追溯与记录关联",
          "人工确认节点"
        ],
        "precondition": "前置节点「发布新版本或终止」完成后，输入：发布新版本确认、修订建议",
        "failureHandling": "发布失败 → 保持原已发布版本不变并明确报错",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略迭代与复盘流程 · 发布新版本",
          "sourceTemplate": "策略迭代与复盘流程",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "si_publish_version",
          "nodeType": "capability_call",
          "executor": "策略发布服务（人工确认）",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "si_terminate",
        "type": "human_confirm",
        "title": "确认终止策略",
        "executor": "用户（策略负责人）",
        "system": "企业AI平台",
        "inputs": [
          "终止建议",
          "复盘事实"
        ],
        "outputs": [
          "策略终止记录"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "未确认 → 不终止，保持原状态",
        "versionRef": "@self",
        "description": "人工确认终止策略，保存终止原因与历史版本。",
        "controls": [
          "si_c_manual_publish",
          "si_c_version"
        ],
        "position": {
          "c": 12,
          "r": 2
        },
        "no": 15,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "发布新版本或终止必须人工确认",
          "版本必须冻结与保留",
          "人工确认节点"
        ],
        "precondition": "前置节点「发布新版本或终止」完成后，输入：终止建议、复盘事实",
        "failureHandling": "未确认 → 不终止，保持原状态",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "si_review_record",
        "type": "data_process",
        "title": "形成复盘记录并归档",
        "executor": "复盘记录服务",
        "system": "企业AI平台",
        "inputs": [
          "硬性退出记录 / 调整评估结论 / 发布新版本 / 终止策略"
        ],
        "outputs": [
          "复盘记录（可追溯）",
          "待优化事项"
        ],
        "timeout": "20s",
        "retry": "不重试",
        "exception": "记录失败 → 告警并保留迭代过程证据",
        "versionRef": "@self",
        "description": "汇总迭代过程、退出条件、偏差原因、修订与发布/终止结果，形成复盘记录并关联策略版本、流程版本、任务版本与数据快照。",
        "controls": [
          "si_c_trace",
          "si_c_version"
        ],
        "position": {
          "c": 13,
          "r": 1
        },
        "no": 16,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "全过程追溯与记录关联",
          "版本必须冻结与保留"
        ],
        "precondition": "前置节点「硬性退出：停止自动迭代并告警 / 是否需要调整策略？ / 发布新版本 / 确认终止策略」完成后，输入：硬性退出记录 / 调整评估结论 / 发布新版本 / 终止策略",
        "failureHandling": "记录失败 → 告警并保留迭代过程证据",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "si_end",
        "type": "end",
        "title": "结束迭代",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "复盘记录"
        ],
        "outputs": [
          "流程结束记录"
        ],
        "timeout": "5s",
        "retry": "不重试",
        "exception": "失败 → 明确报错并停止，不静默跳过",
        "versionRef": "@self",
        "description": "结束本次策略迭代与复盘流程。",
        "controls": [
          "si_c_trace"
        ],
        "position": {
          "c": 14,
          "r": 1
        },
        "no": 17,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "全过程追溯与记录关联"
        ],
        "precondition": "前置节点「形成复盘记录并归档」完成后，输入：复盘记录",
        "failureHandling": "失败 → 明确报错并停止，不静默跳过",
        "sourceLabel": "系统预设 · 策略迭代与复盘流程 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      }
    ],
    "edges": [
      {
        "from": "si_start",
        "to": "si_monitor"
      },
      {
        "from": "si_monitor",
        "to": "si_goal_cond"
      },
      {
        "from": "si_goal_cond",
        "to": "si_guard_stop",
        "label": "已达到目标（硬性退出）"
      },
      {
        "from": "si_goal_cond",
        "to": "si_guard_cond",
        "label": "未达到目标"
      },
      {
        "from": "si_guard_cond",
        "to": "si_guard_stop",
        "label": "触发任一硬性退出条件"
      },
      {
        "from": "si_guard_cond",
        "to": "si_deviation",
        "label": "未触发退出条件"
      },
      {
        "from": "si_guard_stop",
        "to": "si_review_record",
        "label": "记录退出条件并复盘"
      },
      {
        "from": "si_deviation",
        "to": "si_adjust_eval"
      },
      {
        "from": "si_adjust_eval",
        "to": "si_adjust_cond"
      },
      {
        "from": "si_adjust_cond",
        "to": "si_revise",
        "label": "需要调整"
      },
      {
        "from": "si_adjust_cond",
        "to": "si_review_record",
        "label": "不需要调整（维持观察）"
      },
      {
        "from": "si_revise",
        "to": "si_reconsensus"
      },
      {
        "from": "si_reconsensus",
        "to": "si_revise_audit",
        "label": "达成共识"
      },
      {
        "from": "si_revise_audit",
        "to": "si_audit_cond"
      },
      {
        "from": "si_audit_cond",
        "to": "si_revise",
        "label": "退回修订"
      },
      {
        "from": "si_audit_cond",
        "to": "si_release_mode",
        "label": "审计通过"
      },
      {
        "from": "si_release_mode",
        "to": "si_publish_version",
        "label": "发布新版本"
      },
      {
        "from": "si_release_mode",
        "to": "si_terminate",
        "label": "终止策略"
      },
      {
        "from": "si_publish_version",
        "to": "si_review_record"
      },
      {
        "from": "si_terminate",
        "to": "si_review_record"
      },
      {
        "from": "si_review_record",
        "to": "si_end"
      }
    ],
    "controls": [
      {
        "id": "si_c_exit_goal",
        "name": "硬性退出条件·已达到目标",
        "rule": "已达到策略目标 → 立即结束迭代，形成复盘记录，不再自动修订。",
        "level": "mandatory"
      },
      {
        "id": "si_c_exit_max_iter",
        "name": "硬性退出条件·达到最大迭代次数",
        "rule": "达到最大迭代次数（默认 3 次）→ 停止自动迭代并转人工判断。",
        "level": "mandatory"
      },
      {
        "id": "si_c_exit_max_time",
        "name": "硬性退出条件·超过最大执行时间",
        "rule": "超过最大执行时间（默认 14 天）→ 停止并告警。",
        "level": "mandatory"
      },
      {
        "id": "si_c_exit_no_improve",
        "name": "硬性退出条件·连续多轮没有改善",
        "rule": "连续多轮（默认 2 轮）没有改善 → 停止继续自动迭代。",
        "level": "mandatory"
      },
      {
        "id": "si_c_exit_data_missing",
        "name": "硬性退出条件·关键数据缺失或不一致",
        "rule": "关键数据缺失或数据不一致 → 停止并要求补充数据。",
        "level": "mandatory"
      },
      {
        "id": "si_c_exit_risk",
        "name": "硬性退出条件·触发重大风险阈值",
        "rule": "触发重大风险阈值 → 立即停止自动推进并告警。",
        "level": "mandatory"
      },
      {
        "id": "si_c_consensus",
        "name": "修订必须重新进入共识",
        "rule": "策略修订建议未达用户共识确认，不得进入审计与发布。",
        "level": "mandatory"
      },
      {
        "id": "si_c_audit_sep",
        "name": "审计 Agent 独立检查修订",
        "rule": "审计 Agent 只独立检查修订内容并提出意见，不自行发布；审计不通过必须退回修订。",
        "level": "mandatory"
      },
      {
        "id": "si_c_manual_publish",
        "name": "发布新版本或终止必须人工确认",
        "rule": "发布新版本、终止策略必须人工确认，不自动发布或终止。",
        "level": "mandatory"
      },
      {
        "id": "si_c_version",
        "name": "版本必须冻结与保留",
        "rule": "新版本发布不覆盖旧版本；迭代与复盘记录必须保留策略版本与来源。",
        "level": "mandatory"
      },
      {
        "id": "si_c_trace",
        "name": "全过程追溯与记录关联",
        "rule": "迭代/复盘记录必须关联策略版本、流程版本、任务版本与当前数据快照。",
        "level": "mandatory"
      },
      {
        "id": "si_c_contract",
        "name": "输入输出契约门禁",
        "rule": "关键节点缺少输入或输出契约时禁止发布。",
        "level": "mandatory"
      },
      {
        "id": "si_c_silent",
        "name": "禁止静默切换",
        "rule": "不允许静默切换版本、数据来源或模型；不可用必须明确报错。",
        "level": "mandatory"
      }
    ],
    "optionalControls": [
      {
        "id": "si_o_risk_rollback",
        "name": "风险触发时自动回退到上一已发布版本（可选）",
        "rule": "触发重大风险阈值并停止自动推进后，自动将当前版本回退为上一已发布版本；需业务责任人启用。",
        "level": "optional"
      },
      {
        "id": "si_o_weekly_remind",
        "name": "复盘周期提醒（可选）",
        "rule": "按周提醒策略负责人查看复盘记录与待优化事项。",
        "level": "optional"
      },
      {
        "id": "si_o_dual_sign",
        "name": "修订建议双人会签（可选）",
        "rule": "发布新版本前增加第二责任人会签。",
        "level": "optional"
      }
    ],
    "canvas": {
      "width": 4280,
      "height": 566,
      "nodeW": 228,
      "nodeH": 150
    },
    "layout": {
      "si_start": {
        "x": 24,
        "y": 24
      },
      "si_monitor": {
        "x": 310,
        "y": 24
      },
      "si_goal_cond": {
        "x": 596,
        "y": 24
      },
      "si_guard_cond": {
        "x": 882,
        "y": 24
      },
      "si_guard_stop": {
        "x": 882,
        "y": 208
      },
      "si_deviation": {
        "x": 1168,
        "y": 24
      },
      "si_adjust_eval": {
        "x": 1454,
        "y": 24
      },
      "si_adjust_cond": {
        "x": 1740,
        "y": 24
      },
      "si_revise": {
        "x": 2026,
        "y": 24
      },
      "si_reconsensus": {
        "x": 2312,
        "y": 24
      },
      "si_revise_audit": {
        "x": 2598,
        "y": 24
      },
      "si_audit_cond": {
        "x": 2884,
        "y": 24
      },
      "si_release_mode": {
        "x": 3170,
        "y": 24
      },
      "si_publish_version": {
        "x": 3456,
        "y": 208
      },
      "si_terminate": {
        "x": 3456,
        "y": 392
      },
      "si_review_record": {
        "x": 3742,
        "y": 208
      },
      "si_end": {
        "x": 4028,
        "y": 208
      }
    },
    "counts": {
      "nodes": 17,
      "edges": 21
    }
  },
  "tpl.derive.strategy_build": {
    "flowId": "tpl.derive.strategy_build",
    "templateKey": "strategy_build",
    "name": "策略生成与共建流程（华北区派生）",
    "shortName": "策略生成",
    "categoryKey": "strategy_build",
    "category": "策略生成与共建",
    "description": "华北区派生版本：在系统标准模板基础上启用「多策略人工选择双人会签」可选管控；所有强制管控点全部继承，不可删除。",
    "goal": "从用户需求或指标结果形成策略草稿、共识、初稿与定版策略，发布后进入可消费状态",
    "triggerMode": "策略需求单发起 / 指标异常触发（演示）",
    "tags": [
      "策略全生命周期",
      "主Agent+审计Agent",
      "人工确认定版"
    ],
    "trunk": [
      "用户需求 / 指标结果",
      "读取数据与历史策略",
      "策略草稿",
      "待确认事项",
      "用户共识",
      "策略初稿",
      "审计校验",
      "人工确认",
      "发布",
      "可消费策略"
    ],
    "templateType": "user_derived",
    "systemPreset": false,
    "source": "用户派生",
    "owner": "演示用户",
    "ownerLabel": "演示用户",
    "lastModifiedBy": "演示用户",
    "createdAt": "2026-12-22 10:00",
    "updatedAt": "2026-12-23 14:20",
    "version": "1.1",
    "status": "published",
    "publishedVersion": "1.1",
    "draftVersion": null,
    "disabledVersion": null,
    "derivedFrom": {
      "flowId": "std_strategy_build",
      "name": "策略生成与共建流程",
      "version": "1.0"
    },
    "enabledOptionalControls": [
      "sb_o_dual"
    ],
    "contract": {
      "inputs": [
        "策略需求单（需求描述、业务范围）"
      ],
      "outputs": [
        "策略资产（来源/版本/适用条件/证据/可信度）"
      ]
    },
    "versions": [
      {
        "version": "1.0",
        "status": "superseded",
        "supersededBy": "1.1",
        "publishedAt": "2026-12-22 10:00",
        "note": "由系统标准模板派生并首次发布",
        "modifiedBy": "演示用户",
        "enabledOptionalControls": []
      },
      {
        "version": "1.1",
        "status": "published",
        "publishedAt": "2026-12-23 14:20",
        "note": "启用可选管控：多策略人工选择双人会签",
        "modifiedBy": "演示用户",
        "enabledOptionalControls": [
          "sb_o_dual"
        ]
      }
    ],
    "promptDoc": null,
    "matchAttrs": null,
    "matchResults": null,
    "matchResultsNote": null,
    "feedbackSources": null,
    "states": null,
    "statesNote": null,
    "hardExits": null,
    "jumpBack": [
      {
        "toFlowId": "std_strategy_match",
        "toName": "策略匹配与消费流程",
        "nodeId": "sm_start",
        "nodeTitle": "接收消费请求",
        "label": "策略发布后可被消费"
      },
      {
        "toFlowId": "std_strategy_reverse",
        "toName": "策略反向建设流程",
        "nodeId": "sr_start",
        "nodeTitle": "读取已确认策略",
        "label": "共识后缺失资产 → 反向建设"
      },
      {
        "toFlowId": "std_strategy_monitor",
        "toName": "策略运行监控与审计流程",
        "nodeId": "smon_start",
        "nodeTitle": "接收已确认采用的策略",
        "label": "策略启用后进入运行监控"
      }
    ],
    "usageCount": 6,
    "lastRunStatus": "success",
    "runs": [
      {
        "runId": "run-sb-d1-20261223-01",
        "traceId": "tr-d1-8a2c30",
        "at": "2026-12-23 14:40",
        "trigger": "华北区策略需求单",
        "version": "1.1",
        "status": "success",
        "result": "多策略匹配经双人会签确认后形成草稿并定版（继承全部强制管控点）",
        "duration": "9.1s（模拟）",
        "mode": "演示模拟"
      }
    ],
    "exceptions": [],
    "trace": {
      "traceId": "tr-sb-7f3a91",
      "title": "策略资产 → 需求与证据反向追溯",
      "summary": "从最终策略资产 v2 反向回溯到原始策略需求、指标快照与审计修复记录。",
      "steps": [
        {
          "nodeId": "sb_output",
          "node": "输出策略资产",
          "fact": "输出策略资产 v2（W40–W43 启动、W42–W45 入库、W45 末 200 台）",
          "evidence": "发布记录 pub-v2 · 模板 v1.0"
        },
        {
          "nodeId": "sb_publish",
          "node": "发布策略版本",
          "fact": "定版经人工确认后发布 v2，状态=已发布（未启用）",
          "evidence": "人工确认单 CFM-20261223-01"
        },
        {
          "nodeId": "sb_audit",
          "node": "审计 Agent 独立检查",
          "fact": "复审通过：2 项审计问题均已解决",
          "evidence": "审计回执 AUD-20261223-02 · 审计替身"
        },
        {
          "nodeId": "sb_repair",
          "node": "返回主 Agent 修复",
          "fact": "按审计意见修复建议句并补全周产能约束",
          "evidence": "修复稿差异 v1 → v2"
        },
        {
          "nodeId": "sb_metric",
          "node": "查询已有指标结果",
          "fact": "读取周计划缺口与期末库存指标快照",
          "evidence": "指标快照 supply-promo-v2"
        },
        {
          "nodeId": "sb_extract",
          "node": "提取需求与约束",
          "fact": "原始需求：双十一备料，W45 末备齐 200 台，周产能上限 150 台",
          "evidence": "需求单 REQ-20261223-07"
        }
      ]
    },
    "defs": {
      "1.1": {
        "flowId": "std_strategy_build",
        "templateKey": "strategy_build",
        "name": "策略生成与共建流程（华北区派生）",
        "purpose": "华北区派生版本：在系统标准模板基础上启用「多策略人工选择双人会签」可选管控；所有强制管控点全部继承，不可删除。",
        "templateType": "user_derived",
        "source": "系统预置",
        "version": "1.1",
        "owner": "系统",
        "ownerLabel": "系统（预置）",
        "enabledOptionalControls": [
          "sb_o_dual"
        ],
        "nodes": [
          {
            "id": "sb_start",
            "type": "start",
            "title": "接收用户需求 / 指标结果",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "策略需求单（需求描述、业务范围）"
            ],
            "outputs": [
              "策略需求单",
              "请求上下文"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "参数缺失 → 退回请求方",
            "versionRef": "@self",
            "description": "接收用户提出的策略需求或指标异常/结果触发；明确需求方、目标、范围与期望产出。",
            "controls": [
              "sb_c_contract"
            ],
            "position": {
              "c": 0,
              "r": 0
            },
            "no": 1,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "输入输出契约门禁"
            ],
            "precondition": "由用户或上游模块发起（起始节点）",
            "failureHandling": "参数缺失 → 退回请求方",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": null
          },
          {
            "id": "sb_extract",
            "type": "agent",
            "title": "提取需求与约束",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "策略需求单",
              "请求上下文"
            ],
            "outputs": [
              "结构化需求",
              "约束清单（产能/库存/时间窗）"
            ],
            "timeout": "60s",
            "retry": "最多 2 次（幂等）",
            "exception": "抽取失败 → 转人工补充需求",
            "versionRef": "@self",
            "description": "主 Agent 解析目标、范围与硬约束；证据不足项标注待确认。",
            "controls": [
              "sb_c_loop",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 0,
              "r": 1
            },
            "no": 2,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大循环次数",
              "来源与追溯链"
            ],
            "precondition": "前置节点「接收用户需求 / 指标结果」完成后，输入：策略需求单、请求上下文",
            "failureHandling": "抽取失败 → 转人工补充需求",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 提取需求与约束",
              "sourceTemplate": "策略生成与共建流程（华北区派生）",
              "flowVersion": "1.1",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_extract",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_metric",
            "type": "metric_query",
            "title": "读取数据：查询已有指标结果",
            "executor": "指标查询服务",
            "system": "企业AI平台",
            "inputs": [
              "结构化需求",
              "指标口径版本"
            ],
            "outputs": [
              "指标结果快照",
              "快照版本号"
            ],
            "timeout": "20s",
            "retry": "2 次（只读）",
            "exception": "指标不可用 → 明确报错并停止",
            "versionRef": "@self",
            "description": "按统一指标口径查询已有结果；无结果返回空集与原因，不伪造。",
            "controls": [
              "sb_c_silent",
              "sb_c_exit"
            ],
            "position": {
              "c": 0,
              "r": 2
            },
            "no": 3,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "禁止静默切换",
              "退出条件必须停止"
            ],
            "precondition": "前置节点「提取需求与约束」完成后，输入：结构化需求、指标口径版本",
            "failureHandling": "指标不可用 → 明确报错并停止",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 读取数据：查询已有指标结果",
              "sourceTemplate": "策略生成与共建流程（华北区派生）",
              "flowVersion": "1.1",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_metric",
              "nodeType": "metric_query",
              "executor": "指标查询服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_kg",
            "type": "kg_query",
            "title": "读取业务模型与知识图谱",
            "executor": "知识图谱服务",
            "system": "企业AI平台",
            "inputs": [
              "结构化需求",
              "业务对象范围"
            ],
            "outputs": [
              "业务对象关系",
              "指标口径引用"
            ],
            "timeout": "30s",
            "retry": "2 次（只读）",
            "exception": "图谱不可用 → 记录缺口并标明无证据",
            "versionRef": "@self",
            "description": "查询业务对象、关系与口径，供后续匹配和证据引用。",
            "controls": [
              "sb_c_silent"
            ],
            "position": {
              "c": 0,
              "r": 3
            },
            "no": 4,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "禁止静默切换"
            ],
            "precondition": "前置节点「读取数据：查询已有指标结果」完成后，输入：结构化需求、业务对象范围",
            "failureHandling": "图谱不可用 → 记录缺口并标明无证据",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 读取业务模型与知识图谱",
              "sourceTemplate": "策略生成与共建流程（华北区派生）",
              "flowVersion": "1.1",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_kg",
              "nodeType": "kg_query",
              "executor": "知识图谱服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_match_history",
            "type": "subflow",
            "title": "读取并匹配历史策略",
            "executor": "策略匹配子流程",
            "system": "企业AI平台",
            "inputs": [
              "结构化需求",
              "约束清单",
              "指标结果快照"
            ],
            "outputs": [
              "候选策略列表（含来源/版本/适用条件）",
              "匹配类型"
            ],
            "timeout": "60s",
            "retry": "不重试（由子流程内部受控重试）",
            "exception": "子流程失败 → 明确报错，不静默改用其他版本",
            "versionRef": "std_strategy_match@v1.0",
            "description": "以固定版本 v1.0 调用《策略匹配与消费流程》子流程，只获取候选与匹配类型，不在本节点消费策略。",
            "controls": [
              "sb_c_version",
              "sb_c_silent"
            ],
            "position": {
              "c": 1,
              "r": 0
            },
            "subflowFlowId": "std_strategy_match",
            "subflowVersion": "1.0",
            "no": 5,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本必须冻结",
              "禁止静默切换"
            ],
            "precondition": "前置节点「读取业务模型与知识图谱」完成后，输入：结构化需求、约束清单、指标结果快照",
            "failureHandling": "子流程失败 → 明确报错，不静默改用其他版本",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 读取并匹配历史策略",
              "sourceTemplate": "策略生成与共建流程（华北区派生）",
              "flowVersion": "1.1",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_match_history",
              "nodeType": "subflow",
              "executor": "策略匹配子流程",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_decision",
            "type": "branch_single",
            "title": "判断匹配结果",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "候选策略列表",
              "匹配类型"
            ],
            "outputs": [
              "匹配分支：唯一/多个/部分/无"
            ],
            "timeout": "5s",
            "retry": "不重试",
            "exception": "匹配类型缺失 → 按无匹配处理并记录原因",
            "versionRef": "@self",
            "description": "单选分支：唯一匹配、多个匹配、部分匹配、无匹配四选一，分支必须显式记录。",
            "controls": [
              "sb_c_multi",
              "sb_c_silent"
            ],
            "position": {
              "c": 1,
              "r": 1
            },
            "no": 6,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "多策略不得静默任选",
              "禁止静默切换"
            ],
            "precondition": "前置节点「读取并匹配历史策略」完成后，输入：候选策略列表、匹配类型",
            "failureHandling": "匹配类型缺失 → 按无匹配处理并记录原因",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": null
          },
          {
            "id": "sb_repair",
            "type": "retry",
            "title": "返回主 Agent 修复",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "问题清单",
              "当前草稿版本"
            ],
            "outputs": [
              "修复稿 vN+1",
              "修复追溯记录"
            ],
            "timeout": "90s",
            "retry": "最多 2 次（≤ 最大循环 3 次）",
            "exception": "修复次数 ≥ 2 或循环 ≥ 3 → 触发退出条件并终止",
            "versionRef": "@self",
            "description": "审计退回后进入修复；每轮计数 +1，受最大修复次数 2 和最大循环 3 硬约束。",
            "controls": [
              "sb_c_repair",
              "sb_c_loop",
              "sb_c_exit"
            ],
            "position": {
              "c": 1,
              "r": 2
            },
            "no": 7,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大修复次数",
              "最大循环次数",
              "退出条件必须停止",
              "失败处理节点"
            ],
            "precondition": "前置节点「是否发现问题」完成后，输入：问题清单、当前草稿版本",
            "failureHandling": "修复次数 ≥ 2 或循环 ≥ 3 → 触发退出条件并终止",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 返回主 Agent 修复",
              "sourceTemplate": "策略生成与共建流程（华北区派生）",
              "flowVersion": "1.1",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_repair",
              "nodeType": "retry",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_exit",
            "type": "exception",
            "title": "达到上限：终止并转人工",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "循环计数",
              "修复计数",
              "问题清单"
            ],
            "outputs": [
              "终止记录",
              "人工决策事项"
            ],
            "timeout": "—",
            "retry": "不重试（硬性退出）",
            "exception": "退出条件：修复次数 ≥ 2 或循环次数 ≥ 3 → 立即停止自动流程",
            "versionRef": "@self",
            "description": "达到硬性退出条件立即停止自动流程，记录原因并转人工决策，不继续自动修复。",
            "controls": [
              "sb_c_exit",
              "sb_c_loop"
            ],
            "position": {
              "c": 1,
              "r": 3
            },
            "exitCondition": "修复次数 ≥ 2 或循环次数 ≥ 3",
            "no": 8,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "退出条件必须停止",
              "最大循环次数",
              "失败处理节点"
            ],
            "precondition": "前置节点「返回主 Agent 修复 / 用户确认共识」完成后，输入：循环计数、修复计数、问题清单",
            "failureHandling": "退出条件：修复次数 ≥ 2 或循环次数 ≥ 3 → 立即停止自动流程",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": null
          },
          {
            "id": "sb_reuse",
            "type": "policy_call",
            "title": "推荐复用",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "唯一候选策略",
              "适用条件校验结果"
            ],
            "outputs": [
              "复用建议（附来源、版本、适用条件）"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "适用条件不满足 → 转调整后共建",
            "versionRef": "@self",
            "description": "唯一匹配也须带出适用条件与版本；不满足条件不得直接复用。",
            "controls": [
              "sb_c_version",
              "sb_c_silent"
            ],
            "position": {
              "c": 2,
              "r": 0
            },
            "no": 9,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本必须冻结",
              "禁止静默切换"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：唯一候选策略、适用条件校验结果",
            "failureHandling": "适用条件不满足 → 转调整后共建",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 推荐复用",
              "sourceTemplate": "策略生成与共建流程（华北区派生）",
              "flowVersion": "1.1",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_reuse",
              "nodeType": "policy_call",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_manual_select",
            "type": "human_confirm",
            "title": "人工选择",
            "executor": "策略负责人",
            "system": "企业AI平台",
            "inputs": [
              "多个候选策略",
              "各自适用条件/版本/证据"
            ],
            "outputs": [
              "选定的策略版本",
              "选择理由"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "超时未选择 → 挂起等待，不静默任选",
            "versionRef": "@self",
            "description": "多个匹配时列出候选，由人选择；系统不得静默任选。",
            "controls": [
              "sb_c_multi"
            ],
            "position": {
              "c": 2,
              "r": 1
            },
            "no": 10,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "多策略不得静默任选",
              "人工确认节点"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：多个候选策略、各自适用条件/版本/证据",
            "failureHandling": "超时未选择 → 挂起等待，不静默任选",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": null
          },
          {
            "id": "sb_adjust",
            "type": "agent",
            "title": "调整后共建",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "部分匹配策略",
              "约束清单"
            ],
            "outputs": [
              "调整后的策略框架要素"
            ],
            "timeout": "60s",
            "retry": "最多 2 次",
            "exception": "无法在不突破约束下调整 → 转新建策略",
            "versionRef": "@self",
            "description": "基于部分匹配策略调整，明确列出改动项与依据。",
            "controls": [
              "sb_c_loop"
            ],
            "position": {
              "c": 2,
              "r": 2
            },
            "no": 11,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大循环次数"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：部分匹配策略、约束清单",
            "failureHandling": "无法在不突破约束下调整 → 转新建策略",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 调整后共建",
              "sourceTemplate": "策略生成与共建流程（华北区派生）",
              "flowVersion": "1.1",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_adjust",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_new",
            "type": "agent",
            "title": "新建策略",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "结构化需求",
              "无匹配说明"
            ],
            "outputs": [
              "新策略框架要素"
            ],
            "timeout": "60s",
            "retry": "最多 2 次",
            "exception": "关键信息不足 → 退回补充需求",
            "versionRef": "@self",
            "description": "无历史策略可复用，生成全新框架；不得假装引用不存在的策略。",
            "controls": [
              "sb_c_loop"
            ],
            "position": {
              "c": 2,
              "r": 3
            },
            "no": 12,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大循环次数"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：结构化需求、无匹配说明",
            "failureHandling": "关键信息不足 → 退回补充需求",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 新建策略",
              "sourceTemplate": "策略生成与共建流程（华北区派生）",
              "flowVersion": "1.1",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_new",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_join",
            "type": "join",
            "title": "生成策略框架",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "四类匹配分支产出"
            ],
            "outputs": [
              "策略框架（问题/判断/路径/关键因素/风险/小步/待共识项）"
            ],
            "timeout": "60s",
            "retry": "不重试",
            "exception": "分支未汇合或要素缺失 → 停止并定位分支",
            "versionRef": "@self",
            "description": "汇合四类匹配路径；记录实际走的是哪条分支及依据。",
            "controls": [
              "sb_c_contract",
              "sb_c_exit"
            ],
            "position": {
              "c": 3,
              "r": 0
            },
            "no": 13,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "输入输出契约门禁",
              "退出条件必须停止"
            ],
            "precondition": "前置节点「推荐复用 / 人工选择 / 调整后共建 / 新建策略」完成后，输入：四类匹配分支产出",
            "failureHandling": "分支未汇合或要素缺失 → 停止并定位分支",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": null
          },
          {
            "id": "sb_draft",
            "type": "agent",
            "title": "主 Agent 形成策略草稿",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "策略框架",
              "证据引用清单"
            ],
            "outputs": [
              "策略草稿 vN",
              "草稿修订记录"
            ],
            "timeout": "90s",
            "retry": "最多 2 次（受修复上限约束）",
            "exception": "生成失败 → 记录失败原因并转人工",
            "versionRef": "@self",
            "description": "主 Agent 负责生成/修复草稿；每次修复生成新草稿版本并记录修订说明。",
            "controls": [
              "sb_c_repair",
              "sb_c_version",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 3,
              "r": 1
            },
            "no": 14,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大修复次数",
              "版本必须冻结",
              "来源与追溯链"
            ],
            "precondition": "前置节点「生成策略框架 / 返回主 Agent 修复 / 用户确认共识」完成后，输入：策略框架、证据引用清单",
            "failureHandling": "生成失败 → 记录失败原因并转人工",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 主 Agent 形成策略草稿",
              "sourceTemplate": "策略生成与共建流程（华北区派生）",
              "flowVersion": "1.1",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_draft",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_audit",
            "type": "agent",
            "title": "审计 Agent 独立检查",
            "executor": "审计 Agent",
            "system": "企业AI平台（审计替身）",
            "inputs": [
              "策略草稿 vN",
              "证据引用清单"
            ],
            "outputs": [
              "审计意见（通过/退回）",
              "问题清单（定位/证据/影响/要求）"
            ],
            "timeout": "90s",
            "retry": "最多 1 次（只读复核）",
            "exception": "审计不可用 → 转人工复核，不默认通过",
            "versionRef": "audit-standin@v1",
            "description": "审计 Agent 与主 Agent 职责分离，只返回独立意见；不得自行修改草稿或启动修复。",
            "controls": [
              "sb_c_audit_sep",
              "sb_c_silent",
              "sb_c_no_skip_audit",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 3,
              "r": 2
            },
            "no": 15,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "主 Agent 与审计 Agent 职责分离",
              "禁止静默切换",
              "审计未通过必须退回修复",
              "来源与追溯链"
            ],
            "precondition": "前置节点「形成策略初稿」完成后，输入：策略草稿 vN、证据引用清单",
            "failureHandling": "审计不可用 → 转人工复核，不默认通过",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 审计 Agent 独立检查",
              "sourceTemplate": "策略生成与共建流程（华北区派生）",
              "flowVersion": "1.1",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_audit",
              "nodeType": "agent",
              "executor": "审计 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_check",
            "type": "condition",
            "title": "是否发现问题",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "审计意见"
            ],
            "outputs": [
              "是否发现问题",
              "问题数量"
            ],
            "timeout": "5s",
            "retry": "不重试",
            "exception": "意见缺失 → 按退回处理并记录",
            "versionRef": "@self",
            "description": "条件判断：是 → 返回修复（受最大循环/修复次数约束）；否 → 进入共识。",
            "controls": [
              "sb_c_loop",
              "sb_c_exit",
              "sb_c_no_skip_audit"
            ],
            "position": {
              "c": 3,
              "r": 3
            },
            "no": 16,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大循环次数",
              "退出条件必须停止",
              "审计未通过必须退回修复"
            ],
            "precondition": "前置节点「审计 Agent 独立检查」完成后，输入：审计意见",
            "failureHandling": "意见缺失 → 按退回处理并记录",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": null
          },
          {
            "id": "sb_consensus_in",
            "type": "data_process",
            "title": "进入共识",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "通过审计的策略草稿"
            ],
            "outputs": [
              "共识包（待共识项列表）"
            ],
            "timeout": "20s",
            "retry": "不重试",
            "exception": "草稿未通过审计 → 阻断进入",
            "versionRef": "@self",
            "description": "整理待共识项并开启共识；仅通过审计的草稿可进入。",
            "controls": [
              "sb_c_consensus"
            ],
            "position": {
              "c": 4,
              "r": 0
            },
            "no": 17,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "未达成共识不能定版"
            ],
            "precondition": "前置节点「识别待确认事项」完成后，输入：通过审计的策略草稿",
            "failureHandling": "草稿未通过审计 → 阻断进入",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": null
          },
          {
            "id": "sb_user_consensus",
            "type": "human_confirm",
            "title": "用户确认共识",
            "executor": "策略负责人",
            "system": "企业AI平台",
            "inputs": [
              "共识包",
              "待共识项"
            ],
            "outputs": [
              "共识结论（已共识/未达成）"
            ],
            "timeout": "人工处理（不计超时，最多 3 轮）",
            "retry": "最多 3 轮共识",
            "exception": "未达成共识 → 退回补充；超过 3 轮 → 终止",
            "versionRef": "@self",
            "description": "用户逐项确认待共识项；未达成共识不能定版；轮次有上限。",
            "controls": [
              "sb_c_consensus",
              "sb_c_exit",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 4,
              "r": 1
            },
            "exitCondition": "超过 3 轮仍未达成共识 → 终止",
            "no": 18,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "未达成共识不能定版",
              "退出条件必须停止",
              "来源与追溯链",
              "人工确认节点"
            ],
            "precondition": "前置节点「进入共识」完成后，输入：共识包、待共识项",
            "failureHandling": "未达成共识 → 退回补充；超过 3 轮 → 终止",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": null
          },
          {
            "id": "sb_initial",
            "type": "data_process",
            "title": "形成策略初稿",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "已共识策略内容",
              "共识结论"
            ],
            "outputs": [
              "策略初稿（固定版本）"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "共识未完成 → 阻断生成",
            "versionRef": "@self",
            "description": "将已共识内容固化为策略初稿版本，保留共识记录。",
            "controls": [
              "sb_c_consensus",
              "sb_c_version",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 4,
              "r": 2
            },
            "no": 19,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "未达成共识不能定版",
              "版本必须冻结",
              "来源与追溯链"
            ],
            "precondition": "前置节点「用户确认共识」完成后，输入：已共识策略内容、共识结论",
            "failureHandling": "共识未完成 → 阻断生成",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": null
          },
          {
            "id": "sb_finalize",
            "type": "human_confirm",
            "title": "人工确认定版",
            "executor": "策略负责人",
            "system": "企业AI平台",
            "inputs": [
              "策略初稿",
              "变更摘要"
            ],
            "outputs": [
              "定版确认",
              "定版版本号"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "拒绝定版 → 退回初稿/草稿，不发布",
            "versionRef": "@self",
            "description": "定版是写入动作，必须人工确认；未达成共识不可到达本节点。",
            "controls": [
              "sb_c_finalize",
              "sb_c_consensus",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 4,
              "r": 3
            },
            "no": 20,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "写入/定版必须人工确认",
              "未达成共识不能定版",
              "来源与追溯链",
              "人工确认节点"
            ],
            "precondition": "前置节点「是否发现问题」完成后，输入：策略初稿、变更摘要",
            "failureHandling": "拒绝定版 → 退回初稿/草稿，不发布",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": null
          },
          {
            "id": "sb_publish",
            "type": "capability_call",
            "title": "发布策略版本",
            "executor": "策略发布服务",
            "system": "企业AI平台",
            "inputs": [
              "定版确认",
              "定版版本号"
            ],
            "outputs": [
              "已发布策略版本 vN",
              "发布记录"
            ],
            "timeout": "30s",
            "retry": "最多 1 次（幂等，按版本号）",
            "exception": "发布失败 → 明确报错并保留定版，不自动多次重试",
            "versionRef": "sup-strategy-publish@v1",
            "description": "发布只改变策略版本状态为“已发布”；发布不等于启用，启用由策略运行监控流程单独执行。",
            "controls": [
              "sb_c_publish_enable",
              "sb_c_version",
              "sb_c_finalize"
            ],
            "position": {
              "c": 5,
              "r": 0
            },
            "no": 21,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "发布与启用分离",
              "版本必须冻结",
              "写入/定版必须人工确认"
            ],
            "precondition": "前置节点「人工确认定版」完成后，输入：定版确认、定版版本号",
            "failureHandling": "发布失败 → 明确报错并保留定版，不自动多次重试",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 发布策略版本",
              "sourceTemplate": "策略生成与共建流程（华北区派生）",
              "flowVersion": "1.1",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_publish",
              "nodeType": "capability_call",
              "executor": "策略发布服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sb_output",
            "type": "end",
            "title": "输出可消费策略",
            "executor": "策略资产服务",
            "system": "企业AI平台",
            "inputs": [
              "已发布策略版本 vN"
            ],
            "outputs": [
              "策略资产（来源/版本/适用条件/证据/可信度）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "输出失败 → 保留发布记录并告警",
            "versionRef": "@self",
            "description": "流程出口；输出可被其他 Agent 通过策略消费入口读取的策略资产，引用固定版本。",
            "controls": [
              "sb_c_version",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 5,
              "r": 1
            },
            "no": 22,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本必须冻结",
              "来源与追溯链"
            ],
            "precondition": "前置节点「发布策略版本」完成后，输入：已发布策略版本 vN",
            "failureHandling": "输出失败 → 保留发布记录并告警",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": null
          },
          {
            "id": "sb_pending",
            "type": "agent",
            "title": "识别待确认事项",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "策略草稿",
              "需求与约束",
              "指标结果与历史策略证据"
            ],
            "outputs": [
              "待确认事项清单（事项、建议选项、依据、影响）"
            ],
            "timeout": "60s",
            "retry": "最多 2 次",
            "exception": "待确认事项识别失败 → 明确报错并停止，不跳过确认直接定版",
            "versionRef": "@self",
            "description": "从策略草稿中提取需要用户确认的事项（目标口径、约束条件、数据缺口、风险与假设），形成待确认清单并注明建议选项与依据；未经用户确认的事项不得进入定版。",
            "controls": [
              "sb_c_consensus",
              "sb_c_source_trace"
            ],
            "position": {
              "c": 3,
              "r": 4
            },
            "precondition": "策略草稿已生成，需求、指标与历史策略证据已就绪",
            "no": 23,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "未达成共识不能定版",
              "来源与追溯链"
            ],
            "failureHandling": "待确认事项识别失败 → 明确报错并停止，不跳过确认直接定版",
            "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
            "versionLabel": "v1.1",
            "taskDef": {
              "taskName": "策略生成与共建流程 · 识别待确认事项",
              "sourceTemplate": "策略生成与共建流程（华北区派生）",
              "flowVersion": "1.1",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sb_pending",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          }
        ],
        "edges": [
          {
            "from": "sb_start",
            "to": "sb_extract",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sb_extract",
            "to": "sb_metric",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sb_metric",
            "to": "sb_kg",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sb_kg",
            "to": "sb_match_history",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sb_match_history",
            "to": "sb_decision",
            "label": "候选与匹配类型",
            "kind": "flow"
          },
          {
            "from": "sb_decision",
            "to": "sb_reuse",
            "label": "唯一匹配",
            "kind": "branch"
          },
          {
            "from": "sb_decision",
            "to": "sb_manual_select",
            "label": "多个匹配",
            "kind": "branch"
          },
          {
            "from": "sb_decision",
            "to": "sb_adjust",
            "label": "部分匹配",
            "kind": "branch"
          },
          {
            "from": "sb_decision",
            "to": "sb_new",
            "label": "无匹配",
            "kind": "branch"
          },
          {
            "from": "sb_reuse",
            "to": "sb_join",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "sb_manual_select",
            "to": "sb_join",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "sb_adjust",
            "to": "sb_join",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "sb_new",
            "to": "sb_join",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "sb_join",
            "to": "sb_draft",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sb_repair",
            "to": "sb_draft",
            "label": "修复稿 vN+1 重新生成草稿",
            "kind": "loop"
          },
          {
            "from": "sb_repair",
            "to": "sb_exit",
            "label": "修复≥2 或循环≥3",
            "kind": "exit"
          },
          {
            "from": "sb_draft",
            "to": "sb_pending",
            "label": "草稿提交确认"
          },
          {
            "from": "sb_pending",
            "to": "sb_consensus_in",
            "label": "提交待确认事项"
          },
          {
            "from": "sb_consensus_in",
            "to": "sb_user_consensus",
            "label": "进入共识"
          },
          {
            "from": "sb_user_consensus",
            "to": "sb_initial",
            "label": "已达成共识"
          },
          {
            "from": "sb_user_consensus",
            "to": "sb_draft",
            "label": "未达成共识 · 退回补充（≤3 轮）"
          },
          {
            "from": "sb_user_consensus",
            "to": "sb_exit",
            "label": "超 3 轮未共识 → 终止"
          },
          {
            "from": "sb_initial",
            "to": "sb_audit",
            "label": "提交审计校验"
          },
          {
            "from": "sb_audit",
            "to": "sb_check",
            "label": "审计 Agent 独立检查"
          },
          {
            "from": "sb_check",
            "to": "sb_repair",
            "label": "是 · 发现问题（未达上限）"
          },
          {
            "from": "sb_check",
            "to": "sb_finalize",
            "label": "否 · 审计通过"
          },
          {
            "from": "sb_finalize",
            "to": "sb_publish",
            "label": "定版确认（写入）"
          },
          {
            "from": "sb_publish",
            "to": "sb_output",
            "label": "发布完成（未启用；可消费）"
          }
        ],
        "controls": [
          {
            "id": "sb_c_loop",
            "name": "最大循环次数",
            "level": "mandatory",
            "rule": "最大循环次数 3 次；审计退回/共识退回均计数，达到上限必须停止。"
          },
          {
            "id": "sb_c_repair",
            "name": "最大修复次数",
            "level": "mandatory",
            "rule": "最大修复次数 2 次；超过后转人工决策，不再自动修复。"
          },
          {
            "id": "sb_c_audit_sep",
            "name": "主 Agent 与审计 Agent 职责分离",
            "level": "mandatory",
            "rule": "审计 Agent 独立检查，只返回意见，不得自行修复或启动流程。"
          },
          {
            "id": "sb_c_consensus",
            "name": "未达成共识不能定版",
            "level": "mandatory",
            "rule": "未达成共识不得进入定版与发布。"
          },
          {
            "id": "sb_c_finalize",
            "name": "写入/定版必须人工确认",
            "level": "mandatory",
            "rule": "定版与发布前必须人工确认，不自动确认。"
          },
          {
            "id": "sb_c_publish_enable",
            "name": "发布与启用分离",
            "level": "mandatory",
            "rule": "发布不等于启用；启用需在策略运行监控流程中单独执行。"
          },
          {
            "id": "sb_c_version",
            "name": "版本必须冻结",
            "level": "mandatory",
            "rule": "已发布版本不可原地修改，子流程与策略资产引用固定版本。"
          },
          {
            "id": "sb_c_contract",
            "name": "输入输出契约门禁",
            "level": "mandatory",
            "rule": "关键节点缺少输入或输出契约时禁止发布。"
          },
          {
            "id": "sb_c_exit",
            "name": "退出条件必须停止",
            "level": "mandatory",
            "rule": "达到最大循环/修复/共识轮次等退出条件后必须停止并记录原因。"
          },
          {
            "id": "sb_c_silent",
            "name": "禁止静默切换",
            "level": "mandatory",
            "rule": "不允许静默切换能力、版本或数据来源；不可用必须明确报错。"
          },
          {
            "id": "sb_c_multi",
            "name": "多策略不得静默任选",
            "level": "mandatory",
            "rule": "多个匹配时必须人工选择，记录选择理由。"
          },
          {
            "id": "sb_c_source_trace",
            "name": "来源与追溯链",
            "rule": "策略生成全过程必须可追溯到输入（需求/指标）、节点、任务与确认记录；草稿、共识、初稿、定版保留版本与来源。",
            "level": "mandatory"
          },
          {
            "id": "sb_c_no_skip_audit",
            "name": "审计未通过必须退回修复",
            "rule": "审计 Agent 未通过时必须退回修复（最多 2 次），不得跳过审计直接定版或发布。",
            "level": "mandatory"
          }
        ],
        "optionalControls": [
          {
            "id": "sb_o_dual",
            "name": "多策略人工选择双人会签",
            "rule": "多个匹配时增加第二责任人会签后才进入策略框架。"
          },
          {
            "id": "sb_o_notify",
            "name": "关键节点状态变更通知",
            "rule": "审计退回、共识完成、发布完成时通知策略负责人。"
          },
          {
            "id": "sb_o_backup",
            "name": "备用审计提供方白名单",
            "rule": "仅允许使用预先登记的备用审计提供方，且必须显式切换并记录。"
          }
        ],
        "contract": {
          "inputs": [
            "策略需求单（需求描述、业务范围）"
          ],
          "outputs": [
            "策略资产（来源/版本/适用条件/证据/可信度）"
          ]
        },
        "usageCount": 42,
        "lastRunStatus": "success",
        "runs": [
          {
            "runId": "run-sb-20261223-01",
            "traceId": "tr-sb-7f3a91",
            "at": "2026-12-23 21:40",
            "trigger": "策略共建页发起",
            "version": "1.0",
            "status": "success",
            "result": "审计退回 1 次后修复通过，已达成共识并发布策略 v2",
            "duration": "8.4s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-sb-20261222-02",
            "traceId": "tr-sb-5c1e04",
            "at": "2026-12-22 16:15",
            "trigger": "自动化任务调度",
            "version": "1.0",
            "status": "warning",
            "result": "达到最大修复次数 2，已终止并转人工决策",
            "duration": "6.2s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-sb-20261221-03",
            "traceId": "tr-sb-2a9b77",
            "at": "2026-12-21 10:05",
            "trigger": "策略共建页发起",
            "version": "1.0",
            "status": "success",
            "result": "唯一匹配，推荐复用历史策略 W40–W43 并发布 v1",
            "duration": "3.1s（模拟）",
            "mode": "演示模拟"
          }
        ],
        "exceptions": [
          {
            "at": "2026-12-22 16:15",
            "nodeId": "sb_exit",
            "node": "达到上限：终止并转人工",
            "code": "MAX_REPAIR_REACHED",
            "desc": "审计连续退回 2 次，达到最大修复次数 2",
            "exitCondition": "修复次数 ≥ 2 或循环次数 ≥ 3",
            "handling": "停止自动修复，记录终止原因并转人工决策",
            "status": "已终止"
          },
          {
            "at": "2026-12-23 21:18",
            "nodeId": "sb_repair",
            "node": "返回主 Agent 修复",
            "code": "AUDIT_FINDINGS",
            "desc": "审计发现建议句缺少 W45 末 200 台量化目标",
            "exitCondition": "循环计数 1 < 3，未触发退出",
            "handling": "主 Agent 生成修复稿 v2 并重新提交审计",
            "status": "已修复"
          },
          {
            "at": "2026-12-23 21:36",
            "nodeId": "sb_user_consensus",
            "node": "用户确认共识",
            "code": "CONSENSUS_REJECTED",
            "desc": "用户否决“延后至 W43 单批启动”待共识项",
            "exitCondition": "共识轮次 1 < 3，未触发退出",
            "handling": "退回补充并开启第 2 轮共识",
            "status": "已闭环"
          }
        ],
        "trace": {
          "traceId": "tr-sb-7f3a91",
          "title": "策略资产 → 需求与证据反向追溯",
          "summary": "从最终策略资产 v2 反向回溯到原始策略需求、指标快照与审计修复记录。",
          "steps": [
            {
              "nodeId": "sb_output",
              "node": "输出策略资产",
              "fact": "输出策略资产 v2（W40–W43 启动、W42–W45 入库、W45 末 200 台）",
              "evidence": "发布记录 pub-v2 · 模板 v1.0"
            },
            {
              "nodeId": "sb_publish",
              "node": "发布策略版本",
              "fact": "定版经人工确认后发布 v2，状态=已发布（未启用）",
              "evidence": "人工确认单 CFM-20261223-01"
            },
            {
              "nodeId": "sb_audit",
              "node": "审计 Agent 独立检查",
              "fact": "复审通过：2 项审计问题均已解决",
              "evidence": "审计回执 AUD-20261223-02 · 审计替身"
            },
            {
              "nodeId": "sb_repair",
              "node": "返回主 Agent 修复",
              "fact": "按审计意见修复建议句并补全周产能约束",
              "evidence": "修复稿差异 v1 → v2"
            },
            {
              "nodeId": "sb_metric",
              "node": "查询已有指标结果",
              "fact": "读取周计划缺口与期末库存指标快照",
              "evidence": "指标快照 supply-promo-v2"
            },
            {
              "nodeId": "sb_extract",
              "node": "提取需求与约束",
              "fact": "原始需求：双十一备料，W45 末备齐 200 台，周产能上限 150 台",
              "evidence": "需求单 REQ-20261223-07"
            }
          ]
        },
        "canvas": {
          "width": 1706,
          "height": 934,
          "nodeW": 228,
          "nodeH": 150
        },
        "layout": {
          "sb_start": {
            "x": 24,
            "y": 24
          },
          "sb_extract": {
            "x": 24,
            "y": 208
          },
          "sb_metric": {
            "x": 24,
            "y": 392
          },
          "sb_kg": {
            "x": 24,
            "y": 576
          },
          "sb_match_history": {
            "x": 310,
            "y": 24
          },
          "sb_decision": {
            "x": 310,
            "y": 208
          },
          "sb_repair": {
            "x": 310,
            "y": 392
          },
          "sb_exit": {
            "x": 310,
            "y": 576
          },
          "sb_reuse": {
            "x": 596,
            "y": 24
          },
          "sb_manual_select": {
            "x": 596,
            "y": 208
          },
          "sb_adjust": {
            "x": 596,
            "y": 392
          },
          "sb_new": {
            "x": 596,
            "y": 576
          },
          "sb_join": {
            "x": 882,
            "y": 24
          },
          "sb_draft": {
            "x": 882,
            "y": 208
          },
          "sb_audit": {
            "x": 882,
            "y": 392
          },
          "sb_check": {
            "x": 882,
            "y": 576
          },
          "sb_consensus_in": {
            "x": 1168,
            "y": 24
          },
          "sb_user_consensus": {
            "x": 1168,
            "y": 208
          },
          "sb_initial": {
            "x": 1168,
            "y": 392
          },
          "sb_finalize": {
            "x": 1168,
            "y": 576
          },
          "sb_publish": {
            "x": 1454,
            "y": 24
          },
          "sb_output": {
            "x": 1454,
            "y": 208
          },
          "sb_pending": {
            "x": 882,
            "y": 760
          }
        },
        "counts": {
          "nodes": 23,
          "edges": 28
        },
        "shortName": "策略生成",
        "categoryKey": "strategy_build",
        "category": "策略生成与共建",
        "tags": [
          "策略全生命周期",
          "主Agent+审计Agent",
          "人工确认定版"
        ],
        "triggerMode": "策略需求单发起 / 指标异常触发（演示）",
        "goal": "从用户需求或指标结果形成策略草稿、共识、初稿与定版策略，发布后进入可消费状态",
        "jumpBack": [
          {
            "toFlowId": "std_strategy_match",
            "toName": "策略匹配与消费流程",
            "nodeId": "sm_start",
            "nodeTitle": "接收消费请求",
            "label": "策略发布后可被消费"
          },
          {
            "toFlowId": "std_strategy_reverse",
            "toName": "策略反向建设流程",
            "nodeId": "sr_start",
            "nodeTitle": "读取已确认策略",
            "label": "共识后缺失资产 → 反向建设"
          },
          {
            "toFlowId": "std_strategy_monitor",
            "toName": "策略运行监控与审计流程",
            "nodeId": "smon_start",
            "nodeTitle": "接收已确认采用的策略",
            "label": "策略启用后进入运行监控"
          }
        ],
        "trunk": [
          "用户需求 / 指标结果",
          "读取数据与历史策略",
          "策略草稿",
          "待确认事项",
          "用户共识",
          "策略初稿",
          "审计校验",
          "人工确认",
          "发布",
          "可消费策略"
        ],
        "derivedFrom": {
          "flowId": "std_strategy_build",
          "name": "策略生成与共建流程",
          "version": "1.0"
        },
        "versions": [
          {
            "version": "1.0",
            "status": "superseded",
            "supersededBy": "1.1",
            "publishedAt": "2026-12-22 10:00",
            "note": "由系统标准模板派生并首次发布",
            "modifiedBy": "演示用户",
            "enabledOptionalControls": []
          },
          {
            "version": "1.1",
            "status": "published",
            "publishedAt": "2026-12-23 14:20",
            "note": "启用可选管控：多策略人工选择双人会签",
            "modifiedBy": "演示用户",
            "enabledOptionalControls": [
              "sb_o_dual"
            ]
          }
        ]
      }
    },
    "nodes": [
      {
        "id": "sb_start",
        "type": "start",
        "title": "接收用户需求 / 指标结果",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "策略需求单（需求描述、业务范围）"
        ],
        "outputs": [
          "策略需求单",
          "请求上下文"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "参数缺失 → 退回请求方",
        "versionRef": "@self",
        "description": "接收用户提出的策略需求或指标异常/结果触发；明确需求方、目标、范围与期望产出。",
        "controls": [
          "sb_c_contract"
        ],
        "position": {
          "c": 0,
          "r": 0
        },
        "no": 1,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "输入输出契约门禁"
        ],
        "precondition": "由用户或上游模块发起（起始节点）",
        "failureHandling": "参数缺失 → 退回请求方",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": null
      },
      {
        "id": "sb_extract",
        "type": "agent",
        "title": "提取需求与约束",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "策略需求单",
          "请求上下文"
        ],
        "outputs": [
          "结构化需求",
          "约束清单（产能/库存/时间窗）"
        ],
        "timeout": "60s",
        "retry": "最多 2 次（幂等）",
        "exception": "抽取失败 → 转人工补充需求",
        "versionRef": "@self",
        "description": "主 Agent 解析目标、范围与硬约束；证据不足项标注待确认。",
        "controls": [
          "sb_c_loop",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 0,
          "r": 1
        },
        "no": 2,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大循环次数",
          "来源与追溯链"
        ],
        "precondition": "前置节点「接收用户需求 / 指标结果」完成后，输入：策略需求单、请求上下文",
        "failureHandling": "抽取失败 → 转人工补充需求",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 提取需求与约束",
          "sourceTemplate": "策略生成与共建流程（华北区派生）",
          "flowVersion": "1.1",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_extract",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_metric",
        "type": "metric_query",
        "title": "读取数据：查询已有指标结果",
        "executor": "指标查询服务",
        "system": "企业AI平台",
        "inputs": [
          "结构化需求",
          "指标口径版本"
        ],
        "outputs": [
          "指标结果快照",
          "快照版本号"
        ],
        "timeout": "20s",
        "retry": "2 次（只读）",
        "exception": "指标不可用 → 明确报错并停止",
        "versionRef": "@self",
        "description": "按统一指标口径查询已有结果；无结果返回空集与原因，不伪造。",
        "controls": [
          "sb_c_silent",
          "sb_c_exit"
        ],
        "position": {
          "c": 0,
          "r": 2
        },
        "no": 3,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "禁止静默切换",
          "退出条件必须停止"
        ],
        "precondition": "前置节点「提取需求与约束」完成后，输入：结构化需求、指标口径版本",
        "failureHandling": "指标不可用 → 明确报错并停止",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 读取数据：查询已有指标结果",
          "sourceTemplate": "策略生成与共建流程（华北区派生）",
          "flowVersion": "1.1",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_metric",
          "nodeType": "metric_query",
          "executor": "指标查询服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_kg",
        "type": "kg_query",
        "title": "读取业务模型与知识图谱",
        "executor": "知识图谱服务",
        "system": "企业AI平台",
        "inputs": [
          "结构化需求",
          "业务对象范围"
        ],
        "outputs": [
          "业务对象关系",
          "指标口径引用"
        ],
        "timeout": "30s",
        "retry": "2 次（只读）",
        "exception": "图谱不可用 → 记录缺口并标明无证据",
        "versionRef": "@self",
        "description": "查询业务对象、关系与口径，供后续匹配和证据引用。",
        "controls": [
          "sb_c_silent"
        ],
        "position": {
          "c": 0,
          "r": 3
        },
        "no": 4,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "禁止静默切换"
        ],
        "precondition": "前置节点「读取数据：查询已有指标结果」完成后，输入：结构化需求、业务对象范围",
        "failureHandling": "图谱不可用 → 记录缺口并标明无证据",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 读取业务模型与知识图谱",
          "sourceTemplate": "策略生成与共建流程（华北区派生）",
          "flowVersion": "1.1",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_kg",
          "nodeType": "kg_query",
          "executor": "知识图谱服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_match_history",
        "type": "subflow",
        "title": "读取并匹配历史策略",
        "executor": "策略匹配子流程",
        "system": "企业AI平台",
        "inputs": [
          "结构化需求",
          "约束清单",
          "指标结果快照"
        ],
        "outputs": [
          "候选策略列表（含来源/版本/适用条件）",
          "匹配类型"
        ],
        "timeout": "60s",
        "retry": "不重试（由子流程内部受控重试）",
        "exception": "子流程失败 → 明确报错，不静默改用其他版本",
        "versionRef": "std_strategy_match@v1.0",
        "description": "以固定版本 v1.0 调用《策略匹配与消费流程》子流程，只获取候选与匹配类型，不在本节点消费策略。",
        "controls": [
          "sb_c_version",
          "sb_c_silent"
        ],
        "position": {
          "c": 1,
          "r": 0
        },
        "subflowFlowId": "std_strategy_match",
        "subflowVersion": "1.0",
        "no": 5,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本必须冻结",
          "禁止静默切换"
        ],
        "precondition": "前置节点「读取业务模型与知识图谱」完成后，输入：结构化需求、约束清单、指标结果快照",
        "failureHandling": "子流程失败 → 明确报错，不静默改用其他版本",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 读取并匹配历史策略",
          "sourceTemplate": "策略生成与共建流程（华北区派生）",
          "flowVersion": "1.1",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_match_history",
          "nodeType": "subflow",
          "executor": "策略匹配子流程",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_decision",
        "type": "branch_single",
        "title": "判断匹配结果",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "候选策略列表",
          "匹配类型"
        ],
        "outputs": [
          "匹配分支：唯一/多个/部分/无"
        ],
        "timeout": "5s",
        "retry": "不重试",
        "exception": "匹配类型缺失 → 按无匹配处理并记录原因",
        "versionRef": "@self",
        "description": "单选分支：唯一匹配、多个匹配、部分匹配、无匹配四选一，分支必须显式记录。",
        "controls": [
          "sb_c_multi",
          "sb_c_silent"
        ],
        "position": {
          "c": 1,
          "r": 1
        },
        "no": 6,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "多策略不得静默任选",
          "禁止静默切换"
        ],
        "precondition": "前置节点「读取并匹配历史策略」完成后，输入：候选策略列表、匹配类型",
        "failureHandling": "匹配类型缺失 → 按无匹配处理并记录原因",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": null
      },
      {
        "id": "sb_repair",
        "type": "retry",
        "title": "返回主 Agent 修复",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "问题清单",
          "当前草稿版本"
        ],
        "outputs": [
          "修复稿 vN+1",
          "修复追溯记录"
        ],
        "timeout": "90s",
        "retry": "最多 2 次（≤ 最大循环 3 次）",
        "exception": "修复次数 ≥ 2 或循环 ≥ 3 → 触发退出条件并终止",
        "versionRef": "@self",
        "description": "审计退回后进入修复；每轮计数 +1，受最大修复次数 2 和最大循环 3 硬约束。",
        "controls": [
          "sb_c_repair",
          "sb_c_loop",
          "sb_c_exit"
        ],
        "position": {
          "c": 1,
          "r": 2
        },
        "no": 7,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大修复次数",
          "最大循环次数",
          "退出条件必须停止",
          "失败处理节点"
        ],
        "precondition": "前置节点「是否发现问题」完成后，输入：问题清单、当前草稿版本",
        "failureHandling": "修复次数 ≥ 2 或循环 ≥ 3 → 触发退出条件并终止",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 返回主 Agent 修复",
          "sourceTemplate": "策略生成与共建流程（华北区派生）",
          "flowVersion": "1.1",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_repair",
          "nodeType": "retry",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_exit",
        "type": "exception",
        "title": "达到上限：终止并转人工",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "循环计数",
          "修复计数",
          "问题清单"
        ],
        "outputs": [
          "终止记录",
          "人工决策事项"
        ],
        "timeout": "—",
        "retry": "不重试（硬性退出）",
        "exception": "退出条件：修复次数 ≥ 2 或循环次数 ≥ 3 → 立即停止自动流程",
        "versionRef": "@self",
        "description": "达到硬性退出条件立即停止自动流程，记录原因并转人工决策，不继续自动修复。",
        "controls": [
          "sb_c_exit",
          "sb_c_loop"
        ],
        "position": {
          "c": 1,
          "r": 3
        },
        "exitCondition": "修复次数 ≥ 2 或循环次数 ≥ 3",
        "no": 8,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "退出条件必须停止",
          "最大循环次数",
          "失败处理节点"
        ],
        "precondition": "前置节点「返回主 Agent 修复 / 用户确认共识」完成后，输入：循环计数、修复计数、问题清单",
        "failureHandling": "退出条件：修复次数 ≥ 2 或循环次数 ≥ 3 → 立即停止自动流程",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": null
      },
      {
        "id": "sb_reuse",
        "type": "policy_call",
        "title": "推荐复用",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "唯一候选策略",
          "适用条件校验结果"
        ],
        "outputs": [
          "复用建议（附来源、版本、适用条件）"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "适用条件不满足 → 转调整后共建",
        "versionRef": "@self",
        "description": "唯一匹配也须带出适用条件与版本；不满足条件不得直接复用。",
        "controls": [
          "sb_c_version",
          "sb_c_silent"
        ],
        "position": {
          "c": 2,
          "r": 0
        },
        "no": 9,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本必须冻结",
          "禁止静默切换"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：唯一候选策略、适用条件校验结果",
        "failureHandling": "适用条件不满足 → 转调整后共建",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 推荐复用",
          "sourceTemplate": "策略生成与共建流程（华北区派生）",
          "flowVersion": "1.1",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_reuse",
          "nodeType": "policy_call",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_manual_select",
        "type": "human_confirm",
        "title": "人工选择",
        "executor": "策略负责人",
        "system": "企业AI平台",
        "inputs": [
          "多个候选策略",
          "各自适用条件/版本/证据"
        ],
        "outputs": [
          "选定的策略版本",
          "选择理由"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "超时未选择 → 挂起等待，不静默任选",
        "versionRef": "@self",
        "description": "多个匹配时列出候选，由人选择；系统不得静默任选。",
        "controls": [
          "sb_c_multi"
        ],
        "position": {
          "c": 2,
          "r": 1
        },
        "no": 10,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "多策略不得静默任选",
          "人工确认节点"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：多个候选策略、各自适用条件/版本/证据",
        "failureHandling": "超时未选择 → 挂起等待，不静默任选",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": null
      },
      {
        "id": "sb_adjust",
        "type": "agent",
        "title": "调整后共建",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "部分匹配策略",
          "约束清单"
        ],
        "outputs": [
          "调整后的策略框架要素"
        ],
        "timeout": "60s",
        "retry": "最多 2 次",
        "exception": "无法在不突破约束下调整 → 转新建策略",
        "versionRef": "@self",
        "description": "基于部分匹配策略调整，明确列出改动项与依据。",
        "controls": [
          "sb_c_loop"
        ],
        "position": {
          "c": 2,
          "r": 2
        },
        "no": 11,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大循环次数"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：部分匹配策略、约束清单",
        "failureHandling": "无法在不突破约束下调整 → 转新建策略",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 调整后共建",
          "sourceTemplate": "策略生成与共建流程（华北区派生）",
          "flowVersion": "1.1",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_adjust",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_new",
        "type": "agent",
        "title": "新建策略",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "结构化需求",
          "无匹配说明"
        ],
        "outputs": [
          "新策略框架要素"
        ],
        "timeout": "60s",
        "retry": "最多 2 次",
        "exception": "关键信息不足 → 退回补充需求",
        "versionRef": "@self",
        "description": "无历史策略可复用，生成全新框架；不得假装引用不存在的策略。",
        "controls": [
          "sb_c_loop"
        ],
        "position": {
          "c": 2,
          "r": 3
        },
        "no": 12,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大循环次数"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：结构化需求、无匹配说明",
        "failureHandling": "关键信息不足 → 退回补充需求",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 新建策略",
          "sourceTemplate": "策略生成与共建流程（华北区派生）",
          "flowVersion": "1.1",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_new",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_join",
        "type": "join",
        "title": "生成策略框架",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "四类匹配分支产出"
        ],
        "outputs": [
          "策略框架（问题/判断/路径/关键因素/风险/小步/待共识项）"
        ],
        "timeout": "60s",
        "retry": "不重试",
        "exception": "分支未汇合或要素缺失 → 停止并定位分支",
        "versionRef": "@self",
        "description": "汇合四类匹配路径；记录实际走的是哪条分支及依据。",
        "controls": [
          "sb_c_contract",
          "sb_c_exit"
        ],
        "position": {
          "c": 3,
          "r": 0
        },
        "no": 13,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "输入输出契约门禁",
          "退出条件必须停止"
        ],
        "precondition": "前置节点「推荐复用 / 人工选择 / 调整后共建 / 新建策略」完成后，输入：四类匹配分支产出",
        "failureHandling": "分支未汇合或要素缺失 → 停止并定位分支",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": null
      },
      {
        "id": "sb_draft",
        "type": "agent",
        "title": "主 Agent 形成策略草稿",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "策略框架",
          "证据引用清单"
        ],
        "outputs": [
          "策略草稿 vN",
          "草稿修订记录"
        ],
        "timeout": "90s",
        "retry": "最多 2 次（受修复上限约束）",
        "exception": "生成失败 → 记录失败原因并转人工",
        "versionRef": "@self",
        "description": "主 Agent 负责生成/修复草稿；每次修复生成新草稿版本并记录修订说明。",
        "controls": [
          "sb_c_repair",
          "sb_c_version",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 3,
          "r": 1
        },
        "no": 14,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大修复次数",
          "版本必须冻结",
          "来源与追溯链"
        ],
        "precondition": "前置节点「生成策略框架 / 返回主 Agent 修复 / 用户确认共识」完成后，输入：策略框架、证据引用清单",
        "failureHandling": "生成失败 → 记录失败原因并转人工",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 主 Agent 形成策略草稿",
          "sourceTemplate": "策略生成与共建流程（华北区派生）",
          "flowVersion": "1.1",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_draft",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_audit",
        "type": "agent",
        "title": "审计 Agent 独立检查",
        "executor": "审计 Agent",
        "system": "企业AI平台（审计替身）",
        "inputs": [
          "策略草稿 vN",
          "证据引用清单"
        ],
        "outputs": [
          "审计意见（通过/退回）",
          "问题清单（定位/证据/影响/要求）"
        ],
        "timeout": "90s",
        "retry": "最多 1 次（只读复核）",
        "exception": "审计不可用 → 转人工复核，不默认通过",
        "versionRef": "audit-standin@v1",
        "description": "审计 Agent 与主 Agent 职责分离，只返回独立意见；不得自行修改草稿或启动修复。",
        "controls": [
          "sb_c_audit_sep",
          "sb_c_silent",
          "sb_c_no_skip_audit",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 3,
          "r": 2
        },
        "no": 15,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "主 Agent 与审计 Agent 职责分离",
          "禁止静默切换",
          "审计未通过必须退回修复",
          "来源与追溯链"
        ],
        "precondition": "前置节点「形成策略初稿」完成后，输入：策略草稿 vN、证据引用清单",
        "failureHandling": "审计不可用 → 转人工复核，不默认通过",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 审计 Agent 独立检查",
          "sourceTemplate": "策略生成与共建流程（华北区派生）",
          "flowVersion": "1.1",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_audit",
          "nodeType": "agent",
          "executor": "审计 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_check",
        "type": "condition",
        "title": "是否发现问题",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "审计意见"
        ],
        "outputs": [
          "是否发现问题",
          "问题数量"
        ],
        "timeout": "5s",
        "retry": "不重试",
        "exception": "意见缺失 → 按退回处理并记录",
        "versionRef": "@self",
        "description": "条件判断：是 → 返回修复（受最大循环/修复次数约束）；否 → 进入共识。",
        "controls": [
          "sb_c_loop",
          "sb_c_exit",
          "sb_c_no_skip_audit"
        ],
        "position": {
          "c": 3,
          "r": 3
        },
        "no": 16,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大循环次数",
          "退出条件必须停止",
          "审计未通过必须退回修复"
        ],
        "precondition": "前置节点「审计 Agent 独立检查」完成后，输入：审计意见",
        "failureHandling": "意见缺失 → 按退回处理并记录",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": null
      },
      {
        "id": "sb_consensus_in",
        "type": "data_process",
        "title": "进入共识",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "通过审计的策略草稿"
        ],
        "outputs": [
          "共识包（待共识项列表）"
        ],
        "timeout": "20s",
        "retry": "不重试",
        "exception": "草稿未通过审计 → 阻断进入",
        "versionRef": "@self",
        "description": "整理待共识项并开启共识；仅通过审计的草稿可进入。",
        "controls": [
          "sb_c_consensus"
        ],
        "position": {
          "c": 4,
          "r": 0
        },
        "no": 17,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "未达成共识不能定版"
        ],
        "precondition": "前置节点「识别待确认事项」完成后，输入：通过审计的策略草稿",
        "failureHandling": "草稿未通过审计 → 阻断进入",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": null
      },
      {
        "id": "sb_user_consensus",
        "type": "human_confirm",
        "title": "用户确认共识",
        "executor": "策略负责人",
        "system": "企业AI平台",
        "inputs": [
          "共识包",
          "待共识项"
        ],
        "outputs": [
          "共识结论（已共识/未达成）"
        ],
        "timeout": "人工处理（不计超时，最多 3 轮）",
        "retry": "最多 3 轮共识",
        "exception": "未达成共识 → 退回补充；超过 3 轮 → 终止",
        "versionRef": "@self",
        "description": "用户逐项确认待共识项；未达成共识不能定版；轮次有上限。",
        "controls": [
          "sb_c_consensus",
          "sb_c_exit",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 4,
          "r": 1
        },
        "exitCondition": "超过 3 轮仍未达成共识 → 终止",
        "no": 18,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "未达成共识不能定版",
          "退出条件必须停止",
          "来源与追溯链",
          "人工确认节点"
        ],
        "precondition": "前置节点「进入共识」完成后，输入：共识包、待共识项",
        "failureHandling": "未达成共识 → 退回补充；超过 3 轮 → 终止",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": null
      },
      {
        "id": "sb_initial",
        "type": "data_process",
        "title": "形成策略初稿",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "已共识策略内容",
          "共识结论"
        ],
        "outputs": [
          "策略初稿（固定版本）"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "共识未完成 → 阻断生成",
        "versionRef": "@self",
        "description": "将已共识内容固化为策略初稿版本，保留共识记录。",
        "controls": [
          "sb_c_consensus",
          "sb_c_version",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 4,
          "r": 2
        },
        "no": 19,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "未达成共识不能定版",
          "版本必须冻结",
          "来源与追溯链"
        ],
        "precondition": "前置节点「用户确认共识」完成后，输入：已共识策略内容、共识结论",
        "failureHandling": "共识未完成 → 阻断生成",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": null
      },
      {
        "id": "sb_finalize",
        "type": "human_confirm",
        "title": "人工确认定版",
        "executor": "策略负责人",
        "system": "企业AI平台",
        "inputs": [
          "策略初稿",
          "变更摘要"
        ],
        "outputs": [
          "定版确认",
          "定版版本号"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "拒绝定版 → 退回初稿/草稿，不发布",
        "versionRef": "@self",
        "description": "定版是写入动作，必须人工确认；未达成共识不可到达本节点。",
        "controls": [
          "sb_c_finalize",
          "sb_c_consensus",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 4,
          "r": 3
        },
        "no": 20,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "写入/定版必须人工确认",
          "未达成共识不能定版",
          "来源与追溯链",
          "人工确认节点"
        ],
        "precondition": "前置节点「是否发现问题」完成后，输入：策略初稿、变更摘要",
        "failureHandling": "拒绝定版 → 退回初稿/草稿，不发布",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": null
      },
      {
        "id": "sb_publish",
        "type": "capability_call",
        "title": "发布策略版本",
        "executor": "策略发布服务",
        "system": "企业AI平台",
        "inputs": [
          "定版确认",
          "定版版本号"
        ],
        "outputs": [
          "已发布策略版本 vN",
          "发布记录"
        ],
        "timeout": "30s",
        "retry": "最多 1 次（幂等，按版本号）",
        "exception": "发布失败 → 明确报错并保留定版，不自动多次重试",
        "versionRef": "sup-strategy-publish@v1",
        "description": "发布只改变策略版本状态为“已发布”；发布不等于启用，启用由策略运行监控流程单独执行。",
        "controls": [
          "sb_c_publish_enable",
          "sb_c_version",
          "sb_c_finalize"
        ],
        "position": {
          "c": 5,
          "r": 0
        },
        "no": 21,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "发布与启用分离",
          "版本必须冻结",
          "写入/定版必须人工确认"
        ],
        "precondition": "前置节点「人工确认定版」完成后，输入：定版确认、定版版本号",
        "failureHandling": "发布失败 → 明确报错并保留定版，不自动多次重试",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 发布策略版本",
          "sourceTemplate": "策略生成与共建流程（华北区派生）",
          "flowVersion": "1.1",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_publish",
          "nodeType": "capability_call",
          "executor": "策略发布服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sb_output",
        "type": "end",
        "title": "输出可消费策略",
        "executor": "策略资产服务",
        "system": "企业AI平台",
        "inputs": [
          "已发布策略版本 vN"
        ],
        "outputs": [
          "策略资产（来源/版本/适用条件/证据/可信度）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "输出失败 → 保留发布记录并告警",
        "versionRef": "@self",
        "description": "流程出口；输出可被其他 Agent 通过策略消费入口读取的策略资产，引用固定版本。",
        "controls": [
          "sb_c_version",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 5,
          "r": 1
        },
        "no": 22,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本必须冻结",
          "来源与追溯链"
        ],
        "precondition": "前置节点「发布策略版本」完成后，输入：已发布策略版本 vN",
        "failureHandling": "输出失败 → 保留发布记录并告警",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": null
      },
      {
        "id": "sb_pending",
        "type": "agent",
        "title": "识别待确认事项",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "策略草稿",
          "需求与约束",
          "指标结果与历史策略证据"
        ],
        "outputs": [
          "待确认事项清单（事项、建议选项、依据、影响）"
        ],
        "timeout": "60s",
        "retry": "最多 2 次",
        "exception": "待确认事项识别失败 → 明确报错并停止，不跳过确认直接定版",
        "versionRef": "@self",
        "description": "从策略草稿中提取需要用户确认的事项（目标口径、约束条件、数据缺口、风险与假设），形成待确认清单并注明建议选项与依据；未经用户确认的事项不得进入定版。",
        "controls": [
          "sb_c_consensus",
          "sb_c_source_trace"
        ],
        "position": {
          "c": 3,
          "r": 4
        },
        "precondition": "策略草稿已生成，需求、指标与历史策略证据已就绪",
        "no": 23,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "未达成共识不能定版",
          "来源与追溯链"
        ],
        "failureHandling": "待确认事项识别失败 → 明确报错并停止，不跳过确认直接定版",
        "sourceLabel": "派生自 策略生成与共建流程 v1.0 · 当前版本 v1.1",
        "versionLabel": "v1.1",
        "taskDef": {
          "taskName": "策略生成与共建流程 · 识别待确认事项",
          "sourceTemplate": "策略生成与共建流程（华北区派生）",
          "flowVersion": "1.1",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sb_pending",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      }
    ],
    "edges": [
      {
        "from": "sb_start",
        "to": "sb_extract",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sb_extract",
        "to": "sb_metric",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sb_metric",
        "to": "sb_kg",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sb_kg",
        "to": "sb_match_history",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sb_match_history",
        "to": "sb_decision",
        "label": "候选与匹配类型",
        "kind": "flow"
      },
      {
        "from": "sb_decision",
        "to": "sb_reuse",
        "label": "唯一匹配",
        "kind": "branch"
      },
      {
        "from": "sb_decision",
        "to": "sb_manual_select",
        "label": "多个匹配",
        "kind": "branch"
      },
      {
        "from": "sb_decision",
        "to": "sb_adjust",
        "label": "部分匹配",
        "kind": "branch"
      },
      {
        "from": "sb_decision",
        "to": "sb_new",
        "label": "无匹配",
        "kind": "branch"
      },
      {
        "from": "sb_reuse",
        "to": "sb_join",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "sb_manual_select",
        "to": "sb_join",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "sb_adjust",
        "to": "sb_join",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "sb_new",
        "to": "sb_join",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "sb_join",
        "to": "sb_draft",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sb_repair",
        "to": "sb_draft",
        "label": "修复稿 vN+1 重新生成草稿",
        "kind": "loop"
      },
      {
        "from": "sb_repair",
        "to": "sb_exit",
        "label": "修复≥2 或循环≥3",
        "kind": "exit"
      },
      {
        "from": "sb_draft",
        "to": "sb_pending",
        "label": "草稿提交确认"
      },
      {
        "from": "sb_pending",
        "to": "sb_consensus_in",
        "label": "提交待确认事项"
      },
      {
        "from": "sb_consensus_in",
        "to": "sb_user_consensus",
        "label": "进入共识"
      },
      {
        "from": "sb_user_consensus",
        "to": "sb_initial",
        "label": "已达成共识"
      },
      {
        "from": "sb_user_consensus",
        "to": "sb_draft",
        "label": "未达成共识 · 退回补充（≤3 轮）"
      },
      {
        "from": "sb_user_consensus",
        "to": "sb_exit",
        "label": "超 3 轮未共识 → 终止"
      },
      {
        "from": "sb_initial",
        "to": "sb_audit",
        "label": "提交审计校验"
      },
      {
        "from": "sb_audit",
        "to": "sb_check",
        "label": "审计 Agent 独立检查"
      },
      {
        "from": "sb_check",
        "to": "sb_repair",
        "label": "是 · 发现问题（未达上限）"
      },
      {
        "from": "sb_check",
        "to": "sb_finalize",
        "label": "否 · 审计通过"
      },
      {
        "from": "sb_finalize",
        "to": "sb_publish",
        "label": "定版确认（写入）"
      },
      {
        "from": "sb_publish",
        "to": "sb_output",
        "label": "发布完成（未启用；可消费）"
      }
    ],
    "controls": [
      {
        "id": "sb_c_loop",
        "name": "最大循环次数",
        "level": "mandatory",
        "rule": "最大循环次数 3 次；审计退回/共识退回均计数，达到上限必须停止。"
      },
      {
        "id": "sb_c_repair",
        "name": "最大修复次数",
        "level": "mandatory",
        "rule": "最大修复次数 2 次；超过后转人工决策，不再自动修复。"
      },
      {
        "id": "sb_c_audit_sep",
        "name": "主 Agent 与审计 Agent 职责分离",
        "level": "mandatory",
        "rule": "审计 Agent 独立检查，只返回意见，不得自行修复或启动流程。"
      },
      {
        "id": "sb_c_consensus",
        "name": "未达成共识不能定版",
        "level": "mandatory",
        "rule": "未达成共识不得进入定版与发布。"
      },
      {
        "id": "sb_c_finalize",
        "name": "写入/定版必须人工确认",
        "level": "mandatory",
        "rule": "定版与发布前必须人工确认，不自动确认。"
      },
      {
        "id": "sb_c_publish_enable",
        "name": "发布与启用分离",
        "level": "mandatory",
        "rule": "发布不等于启用；启用需在策略运行监控流程中单独执行。"
      },
      {
        "id": "sb_c_version",
        "name": "版本必须冻结",
        "level": "mandatory",
        "rule": "已发布版本不可原地修改，子流程与策略资产引用固定版本。"
      },
      {
        "id": "sb_c_contract",
        "name": "输入输出契约门禁",
        "level": "mandatory",
        "rule": "关键节点缺少输入或输出契约时禁止发布。"
      },
      {
        "id": "sb_c_exit",
        "name": "退出条件必须停止",
        "level": "mandatory",
        "rule": "达到最大循环/修复/共识轮次等退出条件后必须停止并记录原因。"
      },
      {
        "id": "sb_c_silent",
        "name": "禁止静默切换",
        "level": "mandatory",
        "rule": "不允许静默切换能力、版本或数据来源；不可用必须明确报错。"
      },
      {
        "id": "sb_c_multi",
        "name": "多策略不得静默任选",
        "level": "mandatory",
        "rule": "多个匹配时必须人工选择，记录选择理由。"
      },
      {
        "id": "sb_c_source_trace",
        "name": "来源与追溯链",
        "rule": "策略生成全过程必须可追溯到输入（需求/指标）、节点、任务与确认记录；草稿、共识、初稿、定版保留版本与来源。",
        "level": "mandatory"
      },
      {
        "id": "sb_c_no_skip_audit",
        "name": "审计未通过必须退回修复",
        "rule": "审计 Agent 未通过时必须退回修复（最多 2 次），不得跳过审计直接定版或发布。",
        "level": "mandatory"
      }
    ],
    "optionalControls": [
      {
        "id": "sb_o_dual",
        "name": "多策略人工选择双人会签",
        "rule": "多个匹配时增加第二责任人会签后才进入策略框架。"
      },
      {
        "id": "sb_o_notify",
        "name": "关键节点状态变更通知",
        "rule": "审计退回、共识完成、发布完成时通知策略负责人。"
      },
      {
        "id": "sb_o_backup",
        "name": "备用审计提供方白名单",
        "rule": "仅允许使用预先登记的备用审计提供方，且必须显式切换并记录。"
      }
    ],
    "canvas": {
      "width": 1706,
      "height": 934,
      "nodeW": 228,
      "nodeH": 150
    },
    "layout": {
      "sb_start": {
        "x": 24,
        "y": 24
      },
      "sb_extract": {
        "x": 24,
        "y": 208
      },
      "sb_metric": {
        "x": 24,
        "y": 392
      },
      "sb_kg": {
        "x": 24,
        "y": 576
      },
      "sb_match_history": {
        "x": 310,
        "y": 24
      },
      "sb_decision": {
        "x": 310,
        "y": 208
      },
      "sb_repair": {
        "x": 310,
        "y": 392
      },
      "sb_exit": {
        "x": 310,
        "y": 576
      },
      "sb_reuse": {
        "x": 596,
        "y": 24
      },
      "sb_manual_select": {
        "x": 596,
        "y": 208
      },
      "sb_adjust": {
        "x": 596,
        "y": 392
      },
      "sb_new": {
        "x": 596,
        "y": 576
      },
      "sb_join": {
        "x": 882,
        "y": 24
      },
      "sb_draft": {
        "x": 882,
        "y": 208
      },
      "sb_audit": {
        "x": 882,
        "y": 392
      },
      "sb_check": {
        "x": 882,
        "y": 576
      },
      "sb_consensus_in": {
        "x": 1168,
        "y": 24
      },
      "sb_user_consensus": {
        "x": 1168,
        "y": 208
      },
      "sb_initial": {
        "x": 1168,
        "y": 392
      },
      "sb_finalize": {
        "x": 1168,
        "y": 576
      },
      "sb_publish": {
        "x": 1454,
        "y": 24
      },
      "sb_output": {
        "x": 1454,
        "y": 208
      },
      "sb_pending": {
        "x": 882,
        "y": 760
      }
    },
    "counts": {
      "nodes": 23,
      "edges": 28
    }
  },
  "tpl.derive.strategy_match_draft": {
    "flowId": "tpl.derive.strategy_match_draft",
    "templateKey": "strategy_match",
    "name": "策略匹配与消费流程（试点派生）",
    "shortName": "匹配消费",
    "categoryKey": "strategy_match",
    "category": "策略匹配与消费",
    "description": "试点派生草稿（未发布）：启用「只读结果短期缓存」可选管控；当前仅作者可继续编辑，未校验未发布。",
    "goal": "让用户或其他 Agent 查询、匹配并消费已有策略，返回策略内容、版本、适用条件、来源与可信度",
    "triggerMode": "用户或其他 Agent 请求（演示）",
    "tags": [
      "策略全生命周期",
      "匹配不等于适用",
      "四类匹配结果"
    ],
    "trunk": [
      "消费请求",
      "AI 理解需求",
      "并行检索",
      "候选策略汇总去重",
      "属性匹配",
      "适用条件分析",
      "唯一 / 多个 / 部分 / 无匹配",
      "用户或调用方确认",
      "返回策略和版本",
      "记录消费回执"
    ],
    "templateType": "user_derived",
    "systemPreset": false,
    "source": "用户派生",
    "owner": "演示用户",
    "ownerLabel": "演示用户",
    "lastModifiedBy": "演示用户",
    "createdAt": "2026-12-23 11:05",
    "updatedAt": "2026-12-23 11:05",
    "version": "1.0",
    "status": "draft",
    "publishedVersion": null,
    "draftVersion": "1.0",
    "disabledVersion": null,
    "derivedFrom": {
      "flowId": "std_strategy_match",
      "name": "策略匹配与消费流程",
      "version": "1.0"
    },
    "enabledOptionalControls": [
      "sm_o_cache"
    ],
    "contract": {
      "inputs": [
        "请求方身份",
        "请求参数（对象/范围/用途）"
      ],
      "outputs": [
        "策略建议（来源/版本/适用条件/证据/可信度）或明确错误码"
      ]
    },
    "versions": [
      {
        "version": "1.0",
        "status": "draft",
        "publishedAt": null,
        "note": "由系统标准模板派生（草稿，未校验、未发布）",
        "modifiedBy": "演示用户",
        "enabledOptionalControls": [
          "sm_o_cache"
        ]
      }
    ],
    "promptDoc": null,
    "matchAttrs": [
      "策略目标",
      "适用场景",
      "业务对象",
      "约束条件",
      "输入数据要求",
      "输出结果类型",
      "时间条件",
      "来源和版本",
      "当前状态",
      "可信度",
      "适用范围说明"
    ],
    "matchResults": [
      {
        "key": "unique",
        "name": "唯一匹配",
        "desc": "返回 1 条候选策略；仍须校验适用条件与版本依赖，匹配到不等于自动适用。"
      },
      {
        "key": "multi",
        "name": "多个匹配",
        "desc": "返回候选列表并请求用户或调用方确认选择，不得静默任选。"
      },
      {
        "key": "partial",
        "name": "部分匹配",
        "desc": "返回可调整策略，并明确说明缺少哪些条件（场景/数据/时间/约束等）。"
      },
      {
        "key": "none",
        "name": "无匹配",
        "desc": "明确返回无法匹配与原因；只有无匹配时才可进入新建策略或策略生成与共建流程。"
      }
    ],
    "matchResultsNote": "任何消费方都必须得到策略版本、来源、适用条件、可信度和限制说明；不得因匹配成功自动发布、启用或执行策略。",
    "feedbackSources": null,
    "states": null,
    "statesNote": null,
    "hardExits": null,
    "jumpBack": [
      {
        "toFlowId": "std_strategy_build",
        "toName": "策略生成与共建流程",
        "nodeId": "sb_start",
        "nodeTitle": "接收用户需求 / 指标结果",
        "label": "无匹配 → 进入新建/共建策略"
      },
      {
        "toFlowId": "std_strategy_monitor",
        "toName": "策略运行监控与审计流程",
        "nodeId": "smon_start",
        "nodeTitle": "接收已确认采用的策略",
        "label": "策略被消费执行后进入监控"
      },
      {
        "toFlowId": "std_strategy_iterate",
        "toName": "策略迭代与复盘流程",
        "nodeId": "si_start",
        "nodeTitle": "读取执行结果",
        "label": "执行结果进入迭代与复盘"
      }
    ],
    "usageCount": 0,
    "lastRunStatus": "none",
    "runs": [],
    "exceptions": [],
    "trace": {
      "traceId": "tr-sm-4d8e11",
      "title": "策略建议 → 请求与适用条件反向追溯",
      "summary": "从返回的策略建议反查请求参数、策略版本、适用条件校验与快照复核。",
      "steps": [
        {
          "nodeId": "sm_output",
          "node": "输出策略建议",
          "fact": "返回策略建议，包含来源、版本 v1.0、适用条件、证据与可信度 0.86",
          "evidence": "消费追踪号 cons-20261223-01"
        },
        {
          "nodeId": "sm_review",
          "node": "复核输入数据快照",
          "fact": "输入快照 supply-promo-v2 与适用条件一致",
          "evidence": "审计复核快照 snap-check-778"
        },
        {
          "nodeId": "sm_consume",
          "node": "调用策略消费流程",
          "fact": "按固定版本 v1.0 消费策略，未读取页面内部状态",
          "evidence": "消费入口记录 entry-20261223-55"
        },
        {
          "nodeId": "sm_check_cond",
          "node": "校验策略适用条件",
          "fact": "工厂 1200、物料 10000003、W40 均在适用范围内",
          "evidence": "适用性校验结果 apply-ok"
        },
        {
          "nodeId": "sm_parse",
          "node": "解析请求参数",
          "fact": "请求方：Agent-计划编排；用途：备料排产",
          "evidence": "请求上下文 req-20261223-09"
        }
      ]
    },
    "defs": {
      "1.0": {
        "flowId": "std_strategy_match",
        "templateKey": "strategy_match",
        "name": "策略匹配与消费流程（试点派生）",
        "purpose": "试点派生草稿（未发布）：启用「只读结果短期缓存」可选管控；当前仅作者可继续编辑，未校验未发布。",
        "templateType": "user_derived",
        "source": "系统预置",
        "version": "1.0",
        "owner": "系统",
        "ownerLabel": "系统（预置）",
        "enabledOptionalControls": [
          "sm_o_cache"
        ],
        "nodes": [
          {
            "id": "sm_start",
            "type": "start",
            "title": "接收消费请求",
            "executor": "策略消费入口",
            "system": "企业AI平台",
            "inputs": [
              "请求方身份",
              "请求参数（对象/范围/用途）"
            ],
            "outputs": [
              "请求上下文"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "非登记入口/缺参 → 拒绝并记录",
            "versionRef": "@self",
            "description": "其他 Agent 和用户统一通过策略消费入口调用，不直接读取策略页面内部状态。",
            "controls": [
              "sm_c_entry",
              "sm_c_contract"
            ],
            "position": {
              "c": 0,
              "r": 0
            },
            "no": 1,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "统一策略消费入口",
              "输入输出契约门禁"
            ],
            "precondition": "由用户或上游模块发起（起始节点）",
            "failureHandling": "非登记入口/缺参 → 拒绝并记录",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_parse",
            "type": "agent",
            "title": "AI 理解需求并提取语义",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "消费请求（用户或其他 Agent）",
              "请求参数与上下文"
            ],
            "outputs": [
              "结构化检索条件",
              "语义检索要点",
              "待确认字段清单"
            ],
            "timeout": "30s",
            "retry": "最多 2 次",
            "exception": "无法理解请求或关键条件缺失 → 明确提示补充，不猜测匹配",
            "versionRef": "@self",
            "description": "由主 Agent 理解消费请求的自然语言/结构化参数，提取目标、场景、业务对象、约束、时间与期望输出，形成可检索语义与结构化条件；不确定字段标注待确认。",
            "controls": [
              "sm_c_entry"
            ],
            "position": {
              "c": 0,
              "r": 1
            },
            "no": 2,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "统一策略消费入口"
            ],
            "precondition": "前置节点「接收消费请求」完成后，输入：消费请求（用户或其他 Agent）、请求参数与上下文",
            "failureHandling": "无法理解请求或关键条件缺失 → 明确提示补充，不猜测匹配",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略匹配与消费流程 · AI 理解需求并提取语义",
              "sourceTemplate": "策略匹配与消费流程（试点派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sm_parse",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sm_index",
            "type": "branch_parallel",
            "title": "并行检索候选策略",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "结构化检索条件",
              "语义检索要点",
              "策略索引与历史策略"
            ],
            "outputs": [
              "多路候选策略集合（含来源与版本）"
            ],
            "timeout": "20s",
            "retry": "2 次（只读）",
            "exception": "任一路检索不可用 → 明确报错/标注缺失，不静默回退",
            "versionRef": "@self",
            "description": "并行检索策略索引、目标/场景标签、语义、知识图谱关联与历史策略；各路检索结果统一记录来源与版本，任一路不可用必须明确报错，不静默回退。",
            "controls": [
              "sm_c_silent"
            ],
            "position": {
              "c": 0,
              "r": 2
            },
            "no": 3,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "禁止静默切换"
            ],
            "precondition": "前置节点「AI 理解需求并提取语义」完成后，输入：结构化检索条件、语义检索要点、策略索引与历史策略",
            "failureHandling": "任一路检索不可用 → 明确报错/标注缺失，不静默回退",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_match_attr",
            "type": "data_process",
            "title": "按匹配属性逐项匹配",
            "executor": "策略匹配服务",
            "system": "企业AI平台",
            "inputs": [
              "候选策略索引项",
              "请求对象/范围/用途"
            ],
            "outputs": [
              "属性匹配结果",
              "匹配类型初判"
            ],
            "timeout": "20s",
            "retry": "不重试",
            "exception": "属性缺失 → 标记部分匹配/无匹配",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_apply",
              "sm_c_no_auto_apply"
            ],
            "position": {
              "c": 0,
              "r": 3
            },
            "no": 4,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "匹配不等于适用",
              "匹配成功不等于自动适用/执行"
            ],
            "precondition": "前置节点「候选策略汇总与去重」完成后，输入：候选策略索引项、请求对象/范围/用途",
            "failureHandling": "属性缺失 → 标记部分匹配/无匹配",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_check_cond",
            "type": "condition",
            "title": "适用条件分析",
            "executor": "策略匹配服务",
            "system": "企业AI平台",
            "inputs": [
              "属性匹配结果",
              "策略适用条件"
            ],
            "outputs": [
              "适用性校验结果（适用/不适用+原因）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "适用条件无法校验 → 按不适用处理并记录",
            "versionRef": "@self",
            "description": "匹配 ≠ 适用：逐条核对生效时间、工厂/物料范围、前提条件；不适用时匹配结果降级为部分匹配或无匹配。",
            "controls": [
              "sm_c_apply",
              "sm_c_no_match",
              "sm_c_no_match_entry"
            ],
            "position": {
              "c": 1,
              "r": 0
            },
            "no": 5,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "匹配不等于适用",
              "无匹配明确报错",
              "无匹配才可进入新建/共建"
            ],
            "precondition": "前置节点「按匹配属性逐项匹配」完成后，输入：属性匹配结果、策略适用条件",
            "failureHandling": "适用条件无法校验 → 按不适用处理并记录",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_check_ver",
            "type": "condition",
            "title": "检查策略版本与依赖",
            "executor": "策略匹配服务",
            "system": "企业AI平台",
            "inputs": [
              "策略版本号",
              "依赖模型/指标版本"
            ],
            "outputs": [
              "版本与依赖校验结果"
            ],
            "timeout": "15s",
            "retry": "不重试",
            "exception": "版本或依赖不可用 → 明确报错，禁止静默切换版本",
            "versionRef": "@self",
            "description": "核对固定版本与依赖可用性；版本缺失或依赖不满足 → 走明确报错分支。",
            "controls": [
              "sm_c_version",
              "sm_c_silent"
            ],
            "position": {
              "c": 1,
              "r": 1
            },
            "no": 6,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本固定并检查依赖",
              "禁止静默切换"
            ],
            "precondition": "前置节点「适用条件分析」完成后，输入：策略版本号、依赖模型/指标版本",
            "failureHandling": "版本或依赖不可用 → 明确报错，禁止静默切换版本",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_decision",
            "type": "branch_single",
            "title": "判断匹配结果",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "适用性校验结果",
              "版本与依赖校验结果"
            ],
            "outputs": [
              "匹配分支：唯一/多个/部分/无"
            ],
            "timeout": "5s",
            "retry": "不重试",
            "exception": "匹配类型缺失 → 返回无法匹配",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_apply",
              "sm_c_multi",
              "sm_c_no_auto_apply",
              "sm_c_no_match_entry"
            ],
            "position": {
              "c": 1,
              "r": 2
            },
            "no": 7,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "匹配不等于适用",
              "多策略禁止静默任选",
              "匹配成功不等于自动适用/执行",
              "无匹配才可进入新建/共建"
            ],
            "precondition": "前置节点「检查策略版本与依赖」完成后，输入：适用性校验结果、版本与依赖校验结果",
            "failureHandling": "匹配类型缺失 → 返回无法匹配",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_ver_error",
            "type": "exception",
            "title": "版本/依赖不可用（明确报错）",
            "executor": "策略消费服务",
            "system": "企业AI平台",
            "inputs": [
              "版本与依赖校验结果"
            ],
            "outputs": [
              "错误码 STRATEGY_VERSION_UNAVAILABLE",
              "失败原因"
            ],
            "timeout": "—",
            "retry": "不重试（禁止静默换版本）",
            "exception": "退出条件：固定版本或依赖不可用 → 终止并报错",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_version",
              "sm_c_no_match",
              "sm_c_exit"
            ],
            "position": {
              "c": 1,
              "r": 3
            },
            "exitCondition": "固定版本或依赖不可用 → 终止并报错",
            "no": 8,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本固定并检查依赖",
              "无匹配明确报错",
              "退出条件必须停止",
              "失败处理节点"
            ],
            "precondition": "前置节点「检查策略版本与依赖」完成后，输入：版本与依赖校验结果",
            "failureHandling": "退出条件：固定版本或依赖不可用 → 终止并报错",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_ret_unique",
            "type": "policy_call",
            "title": "唯一匹配：返回候选策略",
            "executor": "策略消费服务",
            "system": "企业AI平台",
            "inputs": [
              "唯一匹配策略",
              "适用性校验结果"
            ],
            "outputs": [
              "候选策略（含来源/版本/适用条件/证据/可信度）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "结果封装缺字段 → 阻断返回",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_envelope",
              "sm_c_version",
              "sm_c_no_auto_apply"
            ],
            "position": {
              "c": 2,
              "r": 0
            },
            "no": 9,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "返回结果必须带五要素",
              "版本固定并检查依赖",
              "匹配成功不等于自动适用/执行"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：唯一匹配策略、适用性校验结果",
            "failureHandling": "结果封装缺字段 → 阻断返回",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略匹配与消费流程 · 唯一匹配：返回候选策略",
              "sourceTemplate": "策略匹配与消费流程（试点派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sm_ret_unique",
              "nodeType": "policy_call",
              "executor": "策略消费服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sm_ret_multi",
            "type": "human_confirm",
            "title": "多个匹配：返回候选列表并请求选择",
            "executor": "请求方（人工或发起 Agent）",
            "system": "企业AI平台",
            "inputs": [
              "多个候选策略",
              "候选差异与适用条件"
            ],
            "outputs": [
              "用户选定的策略版本"
            ],
            "timeout": "人工选择（不计超时）",
            "retry": "不重试",
            "exception": "未选择 → 挂起等待，不静默任选",
            "versionRef": "@self",
            "description": "多个策略时返回候选列表并请求选择；系统不得静默任选。",
            "controls": [
              "sm_c_multi",
              "sm_c_envelope",
              "sm_c_no_auto_apply"
            ],
            "position": {
              "c": 2,
              "r": 1
            },
            "no": 10,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "多策略禁止静默任选",
              "返回结果必须带五要素",
              "匹配成功不等于自动适用/执行",
              "人工确认节点"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：多个候选策略、候选差异与适用条件",
            "failureHandling": "未选择 → 挂起等待，不静默任选",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_ret_partial",
            "type": "policy_call",
            "title": "部分匹配：返回可调整策略",
            "executor": "策略消费服务",
            "system": "企业AI平台",
            "inputs": [
              "部分匹配策略",
              "不适用原因"
            ],
            "outputs": [
              "可调整策略 + 调整项（带版本/证据）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "不可调整 → 返回无法匹配",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_envelope",
              "sm_c_apply",
              "sm_c_no_auto_apply"
            ],
            "position": {
              "c": 2,
              "r": 2
            },
            "no": 11,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "返回结果必须带五要素",
              "匹配不等于适用",
              "匹配成功不等于自动适用/执行"
            ],
            "precondition": "前置节点「适用条件分析 / 判断匹配结果」完成后，输入：部分匹配策略、不适用原因",
            "failureHandling": "不可调整 → 返回无法匹配",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略匹配与消费流程 · 部分匹配：返回可调整策略",
              "sourceTemplate": "策略匹配与消费流程（试点派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sm_ret_partial",
              "nodeType": "policy_call",
              "executor": "策略消费服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sm_no_match",
            "type": "exception",
            "title": "无匹配：明确返回无法匹配",
            "executor": "策略消费服务",
            "system": "企业AI平台",
            "inputs": [
              "无匹配说明",
              "适用条件校验结果"
            ],
            "outputs": [
              "错误码 STRATEGY_NOT_FOUND",
              "无法匹配原因"
            ],
            "timeout": "—",
            "retry": "不重试",
            "exception": "退出条件：无匹配 → 明确返回失败，不返回建议",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_no_match",
              "sm_c_exit",
              "sm_c_no_match_entry"
            ],
            "position": {
              "c": 2,
              "r": 3
            },
            "exitCondition": "无匹配 → 返回错误码并终止，不返回建议",
            "no": 12,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "无匹配明确报错",
              "退出条件必须停止",
              "无匹配才可进入新建/共建",
              "失败处理节点"
            ],
            "precondition": "前置节点「判断匹配结果」完成后，输入：无匹配说明、适用条件校验结果",
            "failureHandling": "退出条件：无匹配 → 明确返回失败，不返回建议",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_consume",
            "type": "policy_call",
            "title": "返回策略内容和版本",
            "executor": "策略消费流程",
            "system": "企业AI平台",
            "inputs": [
              "选定/唯一/可调整策略版本",
              "请求上下文"
            ],
            "outputs": [
              "策略消费结果",
              "消费追踪号"
            ],
            "timeout": "30s",
            "retry": "最多 1 次（幂等）",
            "exception": "消费失败 → 明确报错并记录",
            "versionRef": "strategy-consume@v1.0",
            "description": "",
            "controls": [
              "sm_c_entry",
              "sm_c_version"
            ],
            "position": {
              "c": 3,
              "r": 0
            },
            "no": 13,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "统一策略消费入口",
              "版本固定并检查依赖"
            ],
            "precondition": "前置节点「用户或调用方确认」完成后，输入：选定/唯一/可调整策略版本、请求上下文",
            "failureHandling": "消费失败 → 明确报错并记录",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略匹配与消费流程 · 返回策略内容和版本",
              "sourceTemplate": "策略匹配与消费流程（试点派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sm_consume",
              "nodeType": "policy_call",
              "executor": "策略消费流程",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sm_review",
            "type": "agent",
            "title": "复核输入数据快照",
            "executor": "审计 Agent",
            "system": "企业AI平台",
            "inputs": [
              "策略消费结果",
              "输入数据快照版本"
            ],
            "outputs": [
              "快照一致性结论",
              "证据引用与可信度"
            ],
            "timeout": "30s",
            "retry": "1 次（只读）",
            "exception": "快照不一致/缺失 → 阻断输出并记录",
            "versionRef": "@self",
            "description": "复核输入数据快照与策略适用条件一致，补齐证据引用与可信度。",
            "controls": [
              "sm_c_envelope",
              "sm_c_contract"
            ],
            "position": {
              "c": 3,
              "r": 1
            },
            "no": 14,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "返回结果必须带五要素",
              "输入输出契约门禁"
            ],
            "precondition": "前置节点「返回策略内容和版本」完成后，输入：策略消费结果、输入数据快照版本",
            "failureHandling": "快照不一致/缺失 → 阻断输出并记录",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略匹配与消费流程 · 复核输入数据快照",
              "sourceTemplate": "策略匹配与消费流程（试点派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sm_review",
              "nodeType": "agent",
              "executor": "审计 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sm_output",
            "type": "policy_call",
            "title": "返回策略建议与版本",
            "executor": "策略消费服务",
            "system": "企业AI平台",
            "inputs": [
              "策略消费结果",
              "快照复核结论"
            ],
            "outputs": [
              "策略建议（正文）",
              "来源/版本/适用条件/证据/可信度"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "缺来源/版本/证据 → 阻断输出，不返回裸建议",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "sm_c_envelope",
              "sm_c_version",
              "sm_c_no_auto_apply"
            ],
            "position": {
              "c": 3,
              "r": 2
            },
            "no": 15,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "返回结果必须带五要素",
              "版本固定并检查依赖",
              "匹配成功不等于自动适用/执行"
            ],
            "precondition": "前置节点「复核输入数据快照」完成后，输入：策略消费结果、快照复核结论",
            "failureHandling": "缺来源/版本/证据 → 阻断输出，不返回裸建议",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略匹配与消费流程 · 返回策略建议与版本",
              "sourceTemplate": "策略匹配与消费流程（试点派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sm_output",
              "nodeType": "policy_call",
              "executor": "策略消费服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sm_record",
            "type": "end",
            "title": "记录消费回执",
            "executor": "调用记录服务",
            "system": "企业AI平台",
            "inputs": [
              "策略建议或错误码",
              "请求上下文/追踪号"
            ],
            "outputs": [
              "调用记录（成功/失败）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "记录失败 → 告警并保留追踪号",
            "versionRef": "@self",
            "description": "流程出口：无论成功、无匹配还是版本不可用，都记录调用结果与原因。",
            "controls": [
              "sm_c_entry"
            ],
            "position": {
              "c": 3,
              "r": 3
            },
            "no": 16,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "统一策略消费入口"
            ],
            "precondition": "前置节点「无匹配：明确返回无法匹配 / 版本/依赖不可用（明确报错） / 返回策略建议与版本」完成后，输入：策略建议或错误码、请求上下文/追踪号",
            "failureHandling": "记录失败 → 告警并保留追踪号",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_merge",
            "type": "data_process",
            "title": "候选策略汇总与去重",
            "executor": "数据处理服务",
            "system": "企业AI平台",
            "inputs": [
              "多路候选策略集合（含来源与版本）"
            ],
            "outputs": [
              "去重后的候选策略集合（含来源、版本、命中依据）"
            ],
            "timeout": "15s",
            "retry": "不重试",
            "exception": "汇总/去重失败 → 明确报错并停止，不静默丢弃候选",
            "versionRef": "@self",
            "description": "汇总并行检索得到的候选策略，按策略 ID + 版本去重并保留来源；记录每条候选的命中依据与版本号，形成可追溯候选集合。",
            "controls": [
              "sm_c_no_auto_apply",
              "sm_c_silent"
            ],
            "position": {
              "c": 0,
              "r": 4
            },
            "precondition": "并行检索完成，候选策略集合及来源版本已返回",
            "no": 17,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "匹配成功不等于自动适用/执行",
              "禁止静默切换"
            ],
            "failureHandling": "汇总/去重失败 → 明确报错并停止，不静默丢弃候选",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sm_confirm",
            "type": "human_confirm",
            "title": "用户或调用方确认",
            "executor": "用户 / 调用方",
            "system": "企业AI平台",
            "inputs": [
              "匹配结果（唯一/多个/部分）",
              "策略内容、版本、适用条件、来源与可信度"
            ],
            "outputs": [
              "确认采用记录（确认人/调用方、选择结果、时间）"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "用户或调用方未确认 → 保持等待，不返回策略、不进入消费",
            "versionRef": "@self",
            "description": "向用户或调用方展示匹配结果、策略内容、版本、适用条件、来源与可信度，由其确认是否采用；多个匹配必须明确选择其一，不得静默任选，匹配成功也不等于自动适用或执行。",
            "controls": [
              "sm_c_multi",
              "sm_c_no_auto_apply",
              "sm_c_envelope"
            ],
            "position": {
              "c": 2,
              "r": 4
            },
            "precondition": "匹配结果、策略版本、适用条件与来源已完整展示",
            "exitCondition": "用户或调用方未确认 → 不得返回策略或进入消费",
            "no": 18,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "多策略禁止静默任选",
              "匹配成功不等于自动适用/执行",
              "返回结果必须带五要素",
              "人工确认节点"
            ],
            "failureHandling": "用户或调用方未确认 → 保持等待，不返回策略、不进入消费",
            "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          }
        ],
        "edges": [
          {
            "from": "sm_start",
            "to": "sm_parse",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sm_parse",
            "to": "sm_index",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sm_match_attr",
            "to": "sm_check_cond",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sm_check_cond",
            "to": "sm_check_ver",
            "label": "适用 / 记录校验结果",
            "kind": "flow"
          },
          {
            "from": "sm_check_cond",
            "to": "sm_ret_partial",
            "label": "不适用：降级为可调整策略",
            "kind": "branch"
          },
          {
            "from": "sm_check_ver",
            "to": "sm_decision",
            "label": "版本与依赖可用",
            "kind": "branch"
          },
          {
            "from": "sm_check_ver",
            "to": "sm_ver_error",
            "label": "版本/依赖不可用",
            "kind": "exit"
          },
          {
            "from": "sm_decision",
            "to": "sm_ret_unique",
            "label": "唯一匹配",
            "kind": "branch"
          },
          {
            "from": "sm_decision",
            "to": "sm_ret_multi",
            "label": "多个匹配",
            "kind": "branch"
          },
          {
            "from": "sm_decision",
            "to": "sm_ret_partial",
            "label": "部分匹配",
            "kind": "branch"
          },
          {
            "from": "sm_decision",
            "to": "sm_no_match",
            "label": "无匹配",
            "kind": "branch"
          },
          {
            "from": "sm_no_match",
            "to": "sm_record",
            "label": "记录未匹配（不返回建议）",
            "kind": "exit"
          },
          {
            "from": "sm_ver_error",
            "to": "sm_record",
            "label": "记录失败原因",
            "kind": "exit"
          },
          {
            "from": "sm_consume",
            "to": "sm_review",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sm_review",
            "to": "sm_output",
            "label": "一致",
            "kind": "flow"
          },
          {
            "from": "sm_output",
            "to": "sm_record",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "sm_index",
            "to": "sm_merge",
            "label": "多路候选汇合"
          },
          {
            "from": "sm_merge",
            "to": "sm_match_attr",
            "label": "候选集合去重后"
          },
          {
            "from": "sm_ret_unique",
            "to": "sm_confirm",
            "label": "待确认采用"
          },
          {
            "from": "sm_ret_multi",
            "to": "sm_confirm",
            "label": "用户选定候选后"
          },
          {
            "from": "sm_ret_partial",
            "to": "sm_confirm",
            "label": "确认调整后"
          },
          {
            "from": "sm_confirm",
            "to": "sm_consume",
            "label": "确认采用后返回策略"
          }
        ],
        "controls": [
          {
            "id": "sm_c_apply",
            "name": "匹配不等于适用",
            "level": "mandatory",
            "rule": "匹配后必须校验适用条件；不适用时不得直接返回建议。"
          },
          {
            "id": "sm_c_multi",
            "name": "多策略禁止静默任选",
            "level": "mandatory",
            "rule": "多个匹配返回候选列表并请求选择，不得静默任选。"
          },
          {
            "id": "sm_c_envelope",
            "name": "返回结果必须带五要素",
            "level": "mandatory",
            "rule": "策略返回结果必须携带来源、版本、适用条件、证据和可信度。"
          },
          {
            "id": "sm_c_entry",
            "name": "统一策略消费入口",
            "level": "mandatory",
            "rule": "其他 Agent 统一通过策略消费入口调用，不直接读取策略页面内部状态。"
          },
          {
            "id": "sm_c_version",
            "name": "版本固定并检查依赖",
            "level": "mandatory",
            "rule": "版本必须冻结；固定版本或依赖不可用时明确报错。"
          },
          {
            "id": "sm_c_no_match",
            "name": "无匹配明确报错",
            "level": "mandatory",
            "rule": "无匹配、版本不可用不得伪造建议或静默降级。"
          },
          {
            "id": "sm_c_contract",
            "name": "输入输出契约门禁",
            "level": "mandatory",
            "rule": "关键节点缺少输入或输出契约时禁止发布。"
          },
          {
            "id": "sm_c_silent",
            "name": "禁止静默切换",
            "level": "mandatory",
            "rule": "不允许静默切换能力、版本或数据来源。"
          },
          {
            "id": "sm_c_exit",
            "name": "退出条件必须停止",
            "level": "mandatory",
            "rule": "无匹配或版本不可用等终止条件触发后必须停止并记录。"
          },
          {
            "id": "sm_c_no_auto_apply",
            "name": "匹配成功不等于自动适用/执行",
            "rule": "匹配成功只返回带五要素的建议或候选；不得自动发布、启用或执行策略；后续确认由用户或调用方完成。",
            "level": "mandatory"
          },
          {
            "id": "sm_c_no_match_entry",
            "name": "无匹配才可进入新建/共建",
            "rule": "仅当匹配结果为“无匹配”时才可进入新建策略或策略生成与共建流程；部分匹配必须说明缺少的条件。",
            "level": "mandatory"
          }
        ],
        "optionalControls": [
          {
            "id": "sm_o_cache",
            "name": "只读结果短期缓存",
            "rule": "允许缓存只读策略结果，但必须携带来源与固定版本。"
          },
          {
            "id": "sm_o_audit",
            "name": "输出前第二复核人签核",
            "rule": "策略建议输出前增加第二复核人签核。"
          }
        ],
        "contract": {
          "inputs": [
            "请求方身份",
            "请求参数（对象/范围/用途）"
          ],
          "outputs": [
            "策略建议（来源/版本/适用条件/证据/可信度）或明确错误码"
          ]
        },
        "usageCount": 36,
        "lastRunStatus": "success",
        "runs": [
          {
            "runId": "run-sm-20261223-01",
            "traceId": "tr-sm-4d8e11",
            "at": "2026-12-23 20:55",
            "trigger": "其他 Agent 调用",
            "version": "1.0",
            "status": "success",
            "result": "唯一匹配候选策略，返回带五要素的策略建议",
            "duration": "1.8s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-sm-20261223-02",
            "traceId": "tr-sm-9a2c07",
            "at": "2026-12-23 18:20",
            "trigger": "策略生成与共建子流程",
            "version": "1.0",
            "status": "warning",
            "result": "多个匹配 → 返回候选列表并请求选择，未静默任选",
            "duration": "1.2s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-sm-20261222-03",
            "traceId": "tr-sm-1e6d52",
            "at": "2026-12-22 14:10",
            "trigger": "其他 Agent 调用",
            "version": "1.0",
            "status": "failed",
            "result": "无匹配 → 返回 STRATEGY_NOT_FOUND，未返回建议",
            "duration": "0.9s（模拟）",
            "mode": "演示模拟"
          }
        ],
        "exceptions": [
          {
            "at": "2026-12-22 14:10",
            "nodeId": "sm_no_match",
            "node": "返回无法匹配（明确报错）",
            "code": "STRATEGY_NOT_FOUND",
            "desc": "请求对象超出所有策略生效范围",
            "exitCondition": "无匹配 → 明确返回失败",
            "handling": "返回错误码与原因，记录调用结果",
            "status": "已终止"
          },
          {
            "at": "2026-12-23 11:05",
            "nodeId": "sm_ver_error",
            "node": "版本/依赖不可用（明确报错）",
            "code": "STRATEGY_VERSION_UNAVAILABLE",
            "desc": "策略 v1 依赖的指标口径 v2 已停用",
            "exitCondition": "固定版本依赖不可用 → 终止",
            "handling": "明确报错，不静默切换到其他版本",
            "status": "已终止"
          }
        ],
        "trace": {
          "traceId": "tr-sm-4d8e11",
          "title": "策略建议 → 请求与适用条件反向追溯",
          "summary": "从返回的策略建议反查请求参数、策略版本、适用条件校验与快照复核。",
          "steps": [
            {
              "nodeId": "sm_output",
              "node": "输出策略建议",
              "fact": "返回策略建议，包含来源、版本 v1.0、适用条件、证据与可信度 0.86",
              "evidence": "消费追踪号 cons-20261223-01"
            },
            {
              "nodeId": "sm_review",
              "node": "复核输入数据快照",
              "fact": "输入快照 supply-promo-v2 与适用条件一致",
              "evidence": "审计复核快照 snap-check-778"
            },
            {
              "nodeId": "sm_consume",
              "node": "调用策略消费流程",
              "fact": "按固定版本 v1.0 消费策略，未读取页面内部状态",
              "evidence": "消费入口记录 entry-20261223-55"
            },
            {
              "nodeId": "sm_check_cond",
              "node": "校验策略适用条件",
              "fact": "工厂 1200、物料 10000003、W40 均在适用范围内",
              "evidence": "适用性校验结果 apply-ok"
            },
            {
              "nodeId": "sm_parse",
              "node": "解析请求参数",
              "fact": "请求方：Agent-计划编排；用途：备料排产",
              "evidence": "请求上下文 req-20261223-09"
            }
          ]
        },
        "canvas": {
          "width": 1134,
          "height": 934,
          "nodeW": 228,
          "nodeH": 150
        },
        "layout": {
          "sm_start": {
            "x": 24,
            "y": 24
          },
          "sm_parse": {
            "x": 24,
            "y": 208
          },
          "sm_index": {
            "x": 24,
            "y": 392
          },
          "sm_match_attr": {
            "x": 24,
            "y": 576
          },
          "sm_check_cond": {
            "x": 310,
            "y": 24
          },
          "sm_check_ver": {
            "x": 310,
            "y": 208
          },
          "sm_decision": {
            "x": 310,
            "y": 392
          },
          "sm_ver_error": {
            "x": 310,
            "y": 576
          },
          "sm_ret_unique": {
            "x": 596,
            "y": 24
          },
          "sm_ret_multi": {
            "x": 596,
            "y": 208
          },
          "sm_ret_partial": {
            "x": 596,
            "y": 392
          },
          "sm_no_match": {
            "x": 596,
            "y": 576
          },
          "sm_consume": {
            "x": 882,
            "y": 24
          },
          "sm_review": {
            "x": 882,
            "y": 208
          },
          "sm_output": {
            "x": 882,
            "y": 392
          },
          "sm_record": {
            "x": 882,
            "y": 576
          },
          "sm_merge": {
            "x": 24,
            "y": 760
          },
          "sm_confirm": {
            "x": 596,
            "y": 760
          }
        },
        "counts": {
          "nodes": 18,
          "edges": 22
        },
        "matchAttrs": [
          "策略目标",
          "适用场景",
          "业务对象",
          "约束条件",
          "输入数据要求",
          "输出结果类型",
          "时间条件",
          "来源和版本",
          "当前状态",
          "可信度",
          "适用范围说明"
        ],
        "matchResults": [
          {
            "key": "unique",
            "name": "唯一匹配",
            "desc": "返回 1 条候选策略；仍须校验适用条件与版本依赖，匹配到不等于自动适用。"
          },
          {
            "key": "multi",
            "name": "多个匹配",
            "desc": "返回候选列表并请求用户或调用方确认选择，不得静默任选。"
          },
          {
            "key": "partial",
            "name": "部分匹配",
            "desc": "返回可调整策略，并明确说明缺少哪些条件（场景/数据/时间/约束等）。"
          },
          {
            "key": "none",
            "name": "无匹配",
            "desc": "明确返回无法匹配与原因；只有无匹配时才可进入新建策略或策略生成与共建流程。"
          }
        ],
        "matchResultsNote": "任何消费方都必须得到策略版本、来源、适用条件、可信度和限制说明；不得因匹配成功自动发布、启用或执行策略。",
        "shortName": "匹配消费",
        "categoryKey": "strategy_match",
        "category": "策略匹配与消费",
        "tags": [
          "策略全生命周期",
          "匹配不等于适用",
          "四类匹配结果"
        ],
        "triggerMode": "用户或其他 Agent 请求（演示）",
        "goal": "让用户或其他 Agent 查询、匹配并消费已有策略，返回策略内容、版本、适用条件、来源与可信度",
        "jumpBack": [
          {
            "toFlowId": "std_strategy_build",
            "toName": "策略生成与共建流程",
            "nodeId": "sb_start",
            "nodeTitle": "接收用户需求 / 指标结果",
            "label": "无匹配 → 进入新建/共建策略"
          },
          {
            "toFlowId": "std_strategy_monitor",
            "toName": "策略运行监控与审计流程",
            "nodeId": "smon_start",
            "nodeTitle": "接收已确认采用的策略",
            "label": "策略被消费执行后进入监控"
          },
          {
            "toFlowId": "std_strategy_iterate",
            "toName": "策略迭代与复盘流程",
            "nodeId": "si_start",
            "nodeTitle": "读取执行结果",
            "label": "执行结果进入迭代与复盘"
          }
        ],
        "trunk": [
          "消费请求",
          "AI 理解需求",
          "并行检索",
          "候选策略汇总去重",
          "属性匹配",
          "适用条件分析",
          "唯一 / 多个 / 部分 / 无匹配",
          "用户或调用方确认",
          "返回策略和版本",
          "记录消费回执"
        ],
        "derivedFrom": {
          "flowId": "std_strategy_match",
          "name": "策略匹配与消费流程",
          "version": "1.0"
        },
        "versions": [
          {
            "version": "1.0",
            "status": "draft",
            "publishedAt": null,
            "note": "由系统标准模板派生（草稿，未校验、未发布）",
            "modifiedBy": "演示用户",
            "enabledOptionalControls": [
              "sm_o_cache"
            ]
          }
        ]
      }
    },
    "nodes": [
      {
        "id": "sm_start",
        "type": "start",
        "title": "接收消费请求",
        "executor": "策略消费入口",
        "system": "企业AI平台",
        "inputs": [
          "请求方身份",
          "请求参数（对象/范围/用途）"
        ],
        "outputs": [
          "请求上下文"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "非登记入口/缺参 → 拒绝并记录",
        "versionRef": "@self",
        "description": "其他 Agent 和用户统一通过策略消费入口调用，不直接读取策略页面内部状态。",
        "controls": [
          "sm_c_entry",
          "sm_c_contract"
        ],
        "position": {
          "c": 0,
          "r": 0
        },
        "no": 1,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "统一策略消费入口",
          "输入输出契约门禁"
        ],
        "precondition": "由用户或上游模块发起（起始节点）",
        "failureHandling": "非登记入口/缺参 → 拒绝并记录",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_parse",
        "type": "agent",
        "title": "AI 理解需求并提取语义",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "消费请求（用户或其他 Agent）",
          "请求参数与上下文"
        ],
        "outputs": [
          "结构化检索条件",
          "语义检索要点",
          "待确认字段清单"
        ],
        "timeout": "30s",
        "retry": "最多 2 次",
        "exception": "无法理解请求或关键条件缺失 → 明确提示补充，不猜测匹配",
        "versionRef": "@self",
        "description": "由主 Agent 理解消费请求的自然语言/结构化参数，提取目标、场景、业务对象、约束、时间与期望输出，形成可检索语义与结构化条件；不确定字段标注待确认。",
        "controls": [
          "sm_c_entry"
        ],
        "position": {
          "c": 0,
          "r": 1
        },
        "no": 2,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "统一策略消费入口"
        ],
        "precondition": "前置节点「接收消费请求」完成后，输入：消费请求（用户或其他 Agent）、请求参数与上下文",
        "failureHandling": "无法理解请求或关键条件缺失 → 明确提示补充，不猜测匹配",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略匹配与消费流程 · AI 理解需求并提取语义",
          "sourceTemplate": "策略匹配与消费流程（试点派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sm_parse",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sm_index",
        "type": "branch_parallel",
        "title": "并行检索候选策略",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "结构化检索条件",
          "语义检索要点",
          "策略索引与历史策略"
        ],
        "outputs": [
          "多路候选策略集合（含来源与版本）"
        ],
        "timeout": "20s",
        "retry": "2 次（只读）",
        "exception": "任一路检索不可用 → 明确报错/标注缺失，不静默回退",
        "versionRef": "@self",
        "description": "并行检索策略索引、目标/场景标签、语义、知识图谱关联与历史策略；各路检索结果统一记录来源与版本，任一路不可用必须明确报错，不静默回退。",
        "controls": [
          "sm_c_silent"
        ],
        "position": {
          "c": 0,
          "r": 2
        },
        "no": 3,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "禁止静默切换"
        ],
        "precondition": "前置节点「AI 理解需求并提取语义」完成后，输入：结构化检索条件、语义检索要点、策略索引与历史策略",
        "failureHandling": "任一路检索不可用 → 明确报错/标注缺失，不静默回退",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_match_attr",
        "type": "data_process",
        "title": "按匹配属性逐项匹配",
        "executor": "策略匹配服务",
        "system": "企业AI平台",
        "inputs": [
          "候选策略索引项",
          "请求对象/范围/用途"
        ],
        "outputs": [
          "属性匹配结果",
          "匹配类型初判"
        ],
        "timeout": "20s",
        "retry": "不重试",
        "exception": "属性缺失 → 标记部分匹配/无匹配",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_apply",
          "sm_c_no_auto_apply"
        ],
        "position": {
          "c": 0,
          "r": 3
        },
        "no": 4,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "匹配不等于适用",
          "匹配成功不等于自动适用/执行"
        ],
        "precondition": "前置节点「候选策略汇总与去重」完成后，输入：候选策略索引项、请求对象/范围/用途",
        "failureHandling": "属性缺失 → 标记部分匹配/无匹配",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_check_cond",
        "type": "condition",
        "title": "适用条件分析",
        "executor": "策略匹配服务",
        "system": "企业AI平台",
        "inputs": [
          "属性匹配结果",
          "策略适用条件"
        ],
        "outputs": [
          "适用性校验结果（适用/不适用+原因）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "适用条件无法校验 → 按不适用处理并记录",
        "versionRef": "@self",
        "description": "匹配 ≠ 适用：逐条核对生效时间、工厂/物料范围、前提条件；不适用时匹配结果降级为部分匹配或无匹配。",
        "controls": [
          "sm_c_apply",
          "sm_c_no_match",
          "sm_c_no_match_entry"
        ],
        "position": {
          "c": 1,
          "r": 0
        },
        "no": 5,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "匹配不等于适用",
          "无匹配明确报错",
          "无匹配才可进入新建/共建"
        ],
        "precondition": "前置节点「按匹配属性逐项匹配」完成后，输入：属性匹配结果、策略适用条件",
        "failureHandling": "适用条件无法校验 → 按不适用处理并记录",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_check_ver",
        "type": "condition",
        "title": "检查策略版本与依赖",
        "executor": "策略匹配服务",
        "system": "企业AI平台",
        "inputs": [
          "策略版本号",
          "依赖模型/指标版本"
        ],
        "outputs": [
          "版本与依赖校验结果"
        ],
        "timeout": "15s",
        "retry": "不重试",
        "exception": "版本或依赖不可用 → 明确报错，禁止静默切换版本",
        "versionRef": "@self",
        "description": "核对固定版本与依赖可用性；版本缺失或依赖不满足 → 走明确报错分支。",
        "controls": [
          "sm_c_version",
          "sm_c_silent"
        ],
        "position": {
          "c": 1,
          "r": 1
        },
        "no": 6,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本固定并检查依赖",
          "禁止静默切换"
        ],
        "precondition": "前置节点「适用条件分析」完成后，输入：策略版本号、依赖模型/指标版本",
        "failureHandling": "版本或依赖不可用 → 明确报错，禁止静默切换版本",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_decision",
        "type": "branch_single",
        "title": "判断匹配结果",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "适用性校验结果",
          "版本与依赖校验结果"
        ],
        "outputs": [
          "匹配分支：唯一/多个/部分/无"
        ],
        "timeout": "5s",
        "retry": "不重试",
        "exception": "匹配类型缺失 → 返回无法匹配",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_apply",
          "sm_c_multi",
          "sm_c_no_auto_apply",
          "sm_c_no_match_entry"
        ],
        "position": {
          "c": 1,
          "r": 2
        },
        "no": 7,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "匹配不等于适用",
          "多策略禁止静默任选",
          "匹配成功不等于自动适用/执行",
          "无匹配才可进入新建/共建"
        ],
        "precondition": "前置节点「检查策略版本与依赖」完成后，输入：适用性校验结果、版本与依赖校验结果",
        "failureHandling": "匹配类型缺失 → 返回无法匹配",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_ver_error",
        "type": "exception",
        "title": "版本/依赖不可用（明确报错）",
        "executor": "策略消费服务",
        "system": "企业AI平台",
        "inputs": [
          "版本与依赖校验结果"
        ],
        "outputs": [
          "错误码 STRATEGY_VERSION_UNAVAILABLE",
          "失败原因"
        ],
        "timeout": "—",
        "retry": "不重试（禁止静默换版本）",
        "exception": "退出条件：固定版本或依赖不可用 → 终止并报错",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_version",
          "sm_c_no_match",
          "sm_c_exit"
        ],
        "position": {
          "c": 1,
          "r": 3
        },
        "exitCondition": "固定版本或依赖不可用 → 终止并报错",
        "no": 8,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本固定并检查依赖",
          "无匹配明确报错",
          "退出条件必须停止",
          "失败处理节点"
        ],
        "precondition": "前置节点「检查策略版本与依赖」完成后，输入：版本与依赖校验结果",
        "failureHandling": "退出条件：固定版本或依赖不可用 → 终止并报错",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_ret_unique",
        "type": "policy_call",
        "title": "唯一匹配：返回候选策略",
        "executor": "策略消费服务",
        "system": "企业AI平台",
        "inputs": [
          "唯一匹配策略",
          "适用性校验结果"
        ],
        "outputs": [
          "候选策略（含来源/版本/适用条件/证据/可信度）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "结果封装缺字段 → 阻断返回",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_envelope",
          "sm_c_version",
          "sm_c_no_auto_apply"
        ],
        "position": {
          "c": 2,
          "r": 0
        },
        "no": 9,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "返回结果必须带五要素",
          "版本固定并检查依赖",
          "匹配成功不等于自动适用/执行"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：唯一匹配策略、适用性校验结果",
        "failureHandling": "结果封装缺字段 → 阻断返回",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略匹配与消费流程 · 唯一匹配：返回候选策略",
          "sourceTemplate": "策略匹配与消费流程（试点派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sm_ret_unique",
          "nodeType": "policy_call",
          "executor": "策略消费服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sm_ret_multi",
        "type": "human_confirm",
        "title": "多个匹配：返回候选列表并请求选择",
        "executor": "请求方（人工或发起 Agent）",
        "system": "企业AI平台",
        "inputs": [
          "多个候选策略",
          "候选差异与适用条件"
        ],
        "outputs": [
          "用户选定的策略版本"
        ],
        "timeout": "人工选择（不计超时）",
        "retry": "不重试",
        "exception": "未选择 → 挂起等待，不静默任选",
        "versionRef": "@self",
        "description": "多个策略时返回候选列表并请求选择；系统不得静默任选。",
        "controls": [
          "sm_c_multi",
          "sm_c_envelope",
          "sm_c_no_auto_apply"
        ],
        "position": {
          "c": 2,
          "r": 1
        },
        "no": 10,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "多策略禁止静默任选",
          "返回结果必须带五要素",
          "匹配成功不等于自动适用/执行",
          "人工确认节点"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：多个候选策略、候选差异与适用条件",
        "failureHandling": "未选择 → 挂起等待，不静默任选",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_ret_partial",
        "type": "policy_call",
        "title": "部分匹配：返回可调整策略",
        "executor": "策略消费服务",
        "system": "企业AI平台",
        "inputs": [
          "部分匹配策略",
          "不适用原因"
        ],
        "outputs": [
          "可调整策略 + 调整项（带版本/证据）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "不可调整 → 返回无法匹配",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_envelope",
          "sm_c_apply",
          "sm_c_no_auto_apply"
        ],
        "position": {
          "c": 2,
          "r": 2
        },
        "no": 11,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "返回结果必须带五要素",
          "匹配不等于适用",
          "匹配成功不等于自动适用/执行"
        ],
        "precondition": "前置节点「适用条件分析 / 判断匹配结果」完成后，输入：部分匹配策略、不适用原因",
        "failureHandling": "不可调整 → 返回无法匹配",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略匹配与消费流程 · 部分匹配：返回可调整策略",
          "sourceTemplate": "策略匹配与消费流程（试点派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sm_ret_partial",
          "nodeType": "policy_call",
          "executor": "策略消费服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sm_no_match",
        "type": "exception",
        "title": "无匹配：明确返回无法匹配",
        "executor": "策略消费服务",
        "system": "企业AI平台",
        "inputs": [
          "无匹配说明",
          "适用条件校验结果"
        ],
        "outputs": [
          "错误码 STRATEGY_NOT_FOUND",
          "无法匹配原因"
        ],
        "timeout": "—",
        "retry": "不重试",
        "exception": "退出条件：无匹配 → 明确返回失败，不返回建议",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_no_match",
          "sm_c_exit",
          "sm_c_no_match_entry"
        ],
        "position": {
          "c": 2,
          "r": 3
        },
        "exitCondition": "无匹配 → 返回错误码并终止，不返回建议",
        "no": 12,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "无匹配明确报错",
          "退出条件必须停止",
          "无匹配才可进入新建/共建",
          "失败处理节点"
        ],
        "precondition": "前置节点「判断匹配结果」完成后，输入：无匹配说明、适用条件校验结果",
        "failureHandling": "退出条件：无匹配 → 明确返回失败，不返回建议",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_consume",
        "type": "policy_call",
        "title": "返回策略内容和版本",
        "executor": "策略消费流程",
        "system": "企业AI平台",
        "inputs": [
          "选定/唯一/可调整策略版本",
          "请求上下文"
        ],
        "outputs": [
          "策略消费结果",
          "消费追踪号"
        ],
        "timeout": "30s",
        "retry": "最多 1 次（幂等）",
        "exception": "消费失败 → 明确报错并记录",
        "versionRef": "strategy-consume@v1.0",
        "description": "",
        "controls": [
          "sm_c_entry",
          "sm_c_version"
        ],
        "position": {
          "c": 3,
          "r": 0
        },
        "no": 13,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "统一策略消费入口",
          "版本固定并检查依赖"
        ],
        "precondition": "前置节点「用户或调用方确认」完成后，输入：选定/唯一/可调整策略版本、请求上下文",
        "failureHandling": "消费失败 → 明确报错并记录",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略匹配与消费流程 · 返回策略内容和版本",
          "sourceTemplate": "策略匹配与消费流程（试点派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sm_consume",
          "nodeType": "policy_call",
          "executor": "策略消费流程",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sm_review",
        "type": "agent",
        "title": "复核输入数据快照",
        "executor": "审计 Agent",
        "system": "企业AI平台",
        "inputs": [
          "策略消费结果",
          "输入数据快照版本"
        ],
        "outputs": [
          "快照一致性结论",
          "证据引用与可信度"
        ],
        "timeout": "30s",
        "retry": "1 次（只读）",
        "exception": "快照不一致/缺失 → 阻断输出并记录",
        "versionRef": "@self",
        "description": "复核输入数据快照与策略适用条件一致，补齐证据引用与可信度。",
        "controls": [
          "sm_c_envelope",
          "sm_c_contract"
        ],
        "position": {
          "c": 3,
          "r": 1
        },
        "no": 14,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "返回结果必须带五要素",
          "输入输出契约门禁"
        ],
        "precondition": "前置节点「返回策略内容和版本」完成后，输入：策略消费结果、输入数据快照版本",
        "failureHandling": "快照不一致/缺失 → 阻断输出并记录",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略匹配与消费流程 · 复核输入数据快照",
          "sourceTemplate": "策略匹配与消费流程（试点派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sm_review",
          "nodeType": "agent",
          "executor": "审计 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sm_output",
        "type": "policy_call",
        "title": "返回策略建议与版本",
        "executor": "策略消费服务",
        "system": "企业AI平台",
        "inputs": [
          "策略消费结果",
          "快照复核结论"
        ],
        "outputs": [
          "策略建议（正文）",
          "来源/版本/适用条件/证据/可信度"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "缺来源/版本/证据 → 阻断输出，不返回裸建议",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "sm_c_envelope",
          "sm_c_version",
          "sm_c_no_auto_apply"
        ],
        "position": {
          "c": 3,
          "r": 2
        },
        "no": 15,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "返回结果必须带五要素",
          "版本固定并检查依赖",
          "匹配成功不等于自动适用/执行"
        ],
        "precondition": "前置节点「复核输入数据快照」完成后，输入：策略消费结果、快照复核结论",
        "failureHandling": "缺来源/版本/证据 → 阻断输出，不返回裸建议",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略匹配与消费流程 · 返回策略建议与版本",
          "sourceTemplate": "策略匹配与消费流程（试点派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sm_output",
          "nodeType": "policy_call",
          "executor": "策略消费服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sm_record",
        "type": "end",
        "title": "记录消费回执",
        "executor": "调用记录服务",
        "system": "企业AI平台",
        "inputs": [
          "策略建议或错误码",
          "请求上下文/追踪号"
        ],
        "outputs": [
          "调用记录（成功/失败）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "记录失败 → 告警并保留追踪号",
        "versionRef": "@self",
        "description": "流程出口：无论成功、无匹配还是版本不可用，都记录调用结果与原因。",
        "controls": [
          "sm_c_entry"
        ],
        "position": {
          "c": 3,
          "r": 3
        },
        "no": 16,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "统一策略消费入口"
        ],
        "precondition": "前置节点「无匹配：明确返回无法匹配 / 版本/依赖不可用（明确报错） / 返回策略建议与版本」完成后，输入：策略建议或错误码、请求上下文/追踪号",
        "failureHandling": "记录失败 → 告警并保留追踪号",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_merge",
        "type": "data_process",
        "title": "候选策略汇总与去重",
        "executor": "数据处理服务",
        "system": "企业AI平台",
        "inputs": [
          "多路候选策略集合（含来源与版本）"
        ],
        "outputs": [
          "去重后的候选策略集合（含来源、版本、命中依据）"
        ],
        "timeout": "15s",
        "retry": "不重试",
        "exception": "汇总/去重失败 → 明确报错并停止，不静默丢弃候选",
        "versionRef": "@self",
        "description": "汇总并行检索得到的候选策略，按策略 ID + 版本去重并保留来源；记录每条候选的命中依据与版本号，形成可追溯候选集合。",
        "controls": [
          "sm_c_no_auto_apply",
          "sm_c_silent"
        ],
        "position": {
          "c": 0,
          "r": 4
        },
        "precondition": "并行检索完成，候选策略集合及来源版本已返回",
        "no": 17,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "匹配成功不等于自动适用/执行",
          "禁止静默切换"
        ],
        "failureHandling": "汇总/去重失败 → 明确报错并停止，不静默丢弃候选",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sm_confirm",
        "type": "human_confirm",
        "title": "用户或调用方确认",
        "executor": "用户 / 调用方",
        "system": "企业AI平台",
        "inputs": [
          "匹配结果（唯一/多个/部分）",
          "策略内容、版本、适用条件、来源与可信度"
        ],
        "outputs": [
          "确认采用记录（确认人/调用方、选择结果、时间）"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "用户或调用方未确认 → 保持等待，不返回策略、不进入消费",
        "versionRef": "@self",
        "description": "向用户或调用方展示匹配结果、策略内容、版本、适用条件、来源与可信度，由其确认是否采用；多个匹配必须明确选择其一，不得静默任选，匹配成功也不等于自动适用或执行。",
        "controls": [
          "sm_c_multi",
          "sm_c_no_auto_apply",
          "sm_c_envelope"
        ],
        "position": {
          "c": 2,
          "r": 4
        },
        "precondition": "匹配结果、策略版本、适用条件与来源已完整展示",
        "exitCondition": "用户或调用方未确认 → 不得返回策略或进入消费",
        "no": 18,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "多策略禁止静默任选",
          "匹配成功不等于自动适用/执行",
          "返回结果必须带五要素",
          "人工确认节点"
        ],
        "failureHandling": "用户或调用方未确认 → 保持等待，不返回策略、不进入消费",
        "sourceLabel": "派生自 策略匹配与消费流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      }
    ],
    "edges": [
      {
        "from": "sm_start",
        "to": "sm_parse",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sm_parse",
        "to": "sm_index",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sm_match_attr",
        "to": "sm_check_cond",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sm_check_cond",
        "to": "sm_check_ver",
        "label": "适用 / 记录校验结果",
        "kind": "flow"
      },
      {
        "from": "sm_check_cond",
        "to": "sm_ret_partial",
        "label": "不适用：降级为可调整策略",
        "kind": "branch"
      },
      {
        "from": "sm_check_ver",
        "to": "sm_decision",
        "label": "版本与依赖可用",
        "kind": "branch"
      },
      {
        "from": "sm_check_ver",
        "to": "sm_ver_error",
        "label": "版本/依赖不可用",
        "kind": "exit"
      },
      {
        "from": "sm_decision",
        "to": "sm_ret_unique",
        "label": "唯一匹配",
        "kind": "branch"
      },
      {
        "from": "sm_decision",
        "to": "sm_ret_multi",
        "label": "多个匹配",
        "kind": "branch"
      },
      {
        "from": "sm_decision",
        "to": "sm_ret_partial",
        "label": "部分匹配",
        "kind": "branch"
      },
      {
        "from": "sm_decision",
        "to": "sm_no_match",
        "label": "无匹配",
        "kind": "branch"
      },
      {
        "from": "sm_no_match",
        "to": "sm_record",
        "label": "记录未匹配（不返回建议）",
        "kind": "exit"
      },
      {
        "from": "sm_ver_error",
        "to": "sm_record",
        "label": "记录失败原因",
        "kind": "exit"
      },
      {
        "from": "sm_consume",
        "to": "sm_review",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sm_review",
        "to": "sm_output",
        "label": "一致",
        "kind": "flow"
      },
      {
        "from": "sm_output",
        "to": "sm_record",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "sm_index",
        "to": "sm_merge",
        "label": "多路候选汇合"
      },
      {
        "from": "sm_merge",
        "to": "sm_match_attr",
        "label": "候选集合去重后"
      },
      {
        "from": "sm_ret_unique",
        "to": "sm_confirm",
        "label": "待确认采用"
      },
      {
        "from": "sm_ret_multi",
        "to": "sm_confirm",
        "label": "用户选定候选后"
      },
      {
        "from": "sm_ret_partial",
        "to": "sm_confirm",
        "label": "确认调整后"
      },
      {
        "from": "sm_confirm",
        "to": "sm_consume",
        "label": "确认采用后返回策略"
      }
    ],
    "controls": [
      {
        "id": "sm_c_apply",
        "name": "匹配不等于适用",
        "level": "mandatory",
        "rule": "匹配后必须校验适用条件；不适用时不得直接返回建议。"
      },
      {
        "id": "sm_c_multi",
        "name": "多策略禁止静默任选",
        "level": "mandatory",
        "rule": "多个匹配返回候选列表并请求选择，不得静默任选。"
      },
      {
        "id": "sm_c_envelope",
        "name": "返回结果必须带五要素",
        "level": "mandatory",
        "rule": "策略返回结果必须携带来源、版本、适用条件、证据和可信度。"
      },
      {
        "id": "sm_c_entry",
        "name": "统一策略消费入口",
        "level": "mandatory",
        "rule": "其他 Agent 统一通过策略消费入口调用，不直接读取策略页面内部状态。"
      },
      {
        "id": "sm_c_version",
        "name": "版本固定并检查依赖",
        "level": "mandatory",
        "rule": "版本必须冻结；固定版本或依赖不可用时明确报错。"
      },
      {
        "id": "sm_c_no_match",
        "name": "无匹配明确报错",
        "level": "mandatory",
        "rule": "无匹配、版本不可用不得伪造建议或静默降级。"
      },
      {
        "id": "sm_c_contract",
        "name": "输入输出契约门禁",
        "level": "mandatory",
        "rule": "关键节点缺少输入或输出契约时禁止发布。"
      },
      {
        "id": "sm_c_silent",
        "name": "禁止静默切换",
        "level": "mandatory",
        "rule": "不允许静默切换能力、版本或数据来源。"
      },
      {
        "id": "sm_c_exit",
        "name": "退出条件必须停止",
        "level": "mandatory",
        "rule": "无匹配或版本不可用等终止条件触发后必须停止并记录。"
      },
      {
        "id": "sm_c_no_auto_apply",
        "name": "匹配成功不等于自动适用/执行",
        "rule": "匹配成功只返回带五要素的建议或候选；不得自动发布、启用或执行策略；后续确认由用户或调用方完成。",
        "level": "mandatory"
      },
      {
        "id": "sm_c_no_match_entry",
        "name": "无匹配才可进入新建/共建",
        "rule": "仅当匹配结果为“无匹配”时才可进入新建策略或策略生成与共建流程；部分匹配必须说明缺少的条件。",
        "level": "mandatory"
      }
    ],
    "optionalControls": [
      {
        "id": "sm_o_cache",
        "name": "只读结果短期缓存",
        "rule": "允许缓存只读策略结果，但必须携带来源与固定版本。"
      },
      {
        "id": "sm_o_audit",
        "name": "输出前第二复核人签核",
        "rule": "策略建议输出前增加第二复核人签核。"
      }
    ],
    "canvas": {
      "width": 1134,
      "height": 934,
      "nodeW": 228,
      "nodeH": 150
    },
    "layout": {
      "sm_start": {
        "x": 24,
        "y": 24
      },
      "sm_parse": {
        "x": 24,
        "y": 208
      },
      "sm_index": {
        "x": 24,
        "y": 392
      },
      "sm_match_attr": {
        "x": 24,
        "y": 576
      },
      "sm_check_cond": {
        "x": 310,
        "y": 24
      },
      "sm_check_ver": {
        "x": 310,
        "y": 208
      },
      "sm_decision": {
        "x": 310,
        "y": 392
      },
      "sm_ver_error": {
        "x": 310,
        "y": 576
      },
      "sm_ret_unique": {
        "x": 596,
        "y": 24
      },
      "sm_ret_multi": {
        "x": 596,
        "y": 208
      },
      "sm_ret_partial": {
        "x": 596,
        "y": 392
      },
      "sm_no_match": {
        "x": 596,
        "y": 576
      },
      "sm_consume": {
        "x": 882,
        "y": 24
      },
      "sm_review": {
        "x": 882,
        "y": 208
      },
      "sm_output": {
        "x": 882,
        "y": 392
      },
      "sm_record": {
        "x": 882,
        "y": 576
      },
      "sm_merge": {
        "x": 24,
        "y": 760
      },
      "sm_confirm": {
        "x": 596,
        "y": 760
      }
    },
    "counts": {
      "nodes": 18,
      "edges": 22
    }
  },
  "tpl.derive.strategy_monitor_disabled": {
    "flowId": "tpl.derive.strategy_monitor_disabled",
    "templateKey": "strategy_monitor",
    "name": "策略运行监控流程（旧版派生）",
    "shortName": "监控审计",
    "categoryKey": "strategy_monitor",
    "category": "策略运行监控与审计",
    "description": "已停用的旧版派生，仅保留历史版本与引用关系供查看；已停用版本不再被新流程选用。",
    "goal": "策略开始执行后持续检查执行状态和结果，由审计 Agent 复核并形成监控结论与执行/复盘记录",
    "triggerMode": "策略启用后持续监控 / 自动化监控任务（演示）",
    "tags": [
      "策略全生命周期",
      "审计Agent持续监控",
      "四态区分"
    ],
    "trunk": [
      "已确认策略",
      "检查执行前提",
      "注册或触发任务",
      "收集执行状态",
      "收集业务回执",
      "审计 Agent 检查",
      "目标结果对照",
      "告警 / 暂停 / 继续",
      "执行记录和复盘记录"
    ],
    "templateType": "user_derived",
    "systemPreset": false,
    "source": "用户派生",
    "owner": "策略运营组",
    "ownerLabel": "策略运营组",
    "lastModifiedBy": "策略运营组",
    "createdAt": "2026-12-20 18:00",
    "updatedAt": "2026-12-21 18:00",
    "version": "1.0",
    "status": "disabled",
    "publishedVersion": null,
    "draftVersion": null,
    "disabledVersion": "1.0",
    "derivedFrom": {
      "flowId": "std_strategy_monitor",
      "name": "策略运行监控流程",
      "version": "1.0"
    },
    "enabledOptionalControls": [],
    "contract": {
      "inputs": [
        "策略版本（已发布）",
        "启用范围"
      ],
      "outputs": [
        "策略反馈记录",
        "待优化事项"
      ]
    },
    "versions": [
      {
        "version": "1.0",
        "status": "disabled",
        "disabledAt": "2026-12-21 18:00",
        "note": "旧版派生，已由系统标准模板 v1.0 替代，停止使用",
        "modifiedBy": "策略运营组"
      }
    ],
    "promptDoc": null,
    "matchAttrs": null,
    "matchResults": null,
    "matchResultsNote": null,
    "feedbackSources": [
      "业务系统执行结果",
      "自动化任务回执",
      "线上数据变化",
      "操作日志",
      "业务人员反馈",
      "审计 Agent 分析结果"
    ],
    "states": [
      "策略适用",
      "策略已启用",
      "策略已执行",
      "策略结果达到预期"
    ],
    "statesNote": "四态严格区分、不得等同；发布/启用/执行/达成预期是四个不同状态。",
    "hardExits": null,
    "jumpBack": [
      {
        "toFlowId": "std_strategy_iterate",
        "toName": "策略迭代与复盘流程",
        "nodeId": "si_start",
        "nodeTitle": "读取执行结果",
        "label": "未达预期/偏差 → 进入迭代与复盘"
      },
      {
        "toFlowId": "std_strategy_reverse",
        "toName": "策略反向建设流程",
        "nodeId": "sr_check_dep",
        "nodeTitle": "检查策略依赖资产",
        "label": "关键数据缺口 → 反向建设补齐"
      },
      {
        "toFlowId": "std_strategy_match",
        "toName": "策略匹配与消费流程",
        "nodeId": "sm_consume",
        "nodeTitle": "调用策略消费流程",
        "label": "监控记录关联消费入口"
      }
    ],
    "usageCount": 3,
    "lastRunStatus": "archived",
    "runs": [
      {
        "runId": "run-smon-d3-20261220-01",
        "traceId": "tr-d3-0f6e21",
        "at": "2026-12-20 18:00",
        "trigger": "旧版自动化任务",
        "version": "1.0",
        "status": "success",
        "result": "旧版派生最后一次运行成功，随后停用",
        "duration": "3.9s（模拟）",
        "mode": "演示模拟"
      }
    ],
    "exceptions": [],
    "trace": {
      "traceId": "tr-smon-6e2b90",
      "title": "监控记录 → 执行结果与四态反向追溯",
      "summary": "从监控记录反查执行实例、审计复核结论与策略启用/适用状态。",
      "steps": [
        {
          "nodeId": "smon_feedback",
          "node": "更新策略反馈",
          "fact": "反馈：策略已启用且已执行，但结果未达到预期，进入复盘",
          "evidence": "监控记录 mon-20261223-22"
        },
        {
          "nodeId": "smon_record",
          "node": "形成监控记录",
          "fact": "汇合未达到预期分支，记录四态：适用✓ 已启用✓ 已执行✓ 达到预期✗",
          "evidence": "审计复核结论 audit-mon-91"
        },
        {
          "nodeId": "smon_review",
          "node": "进入复盘",
          "fact": "主 Agent 复盘发现 W44 入库晚于目标周",
          "evidence": "复盘记录 rev-20261223"
        },
        {
          "nodeId": "smon_audit",
          "node": "审计 Agent 检查结果",
          "fact": "审计 Agent 独立复核：未达到预期",
          "evidence": "审计替身回执 audit-standin"
        },
        {
          "nodeId": "smon_load",
          "node": "读取策略版本与适用条件",
          "fact": "读取固定版本 v1.0 与适用条件",
          "evidence": "启用记录 enable-20261223"
        }
      ]
    },
    "defs": {
      "1.0": {
        "flowId": "std_strategy_monitor",
        "templateKey": "strategy_monitor",
        "name": "策略运行监控流程（旧版派生）",
        "purpose": "已停用的旧版派生，仅保留历史版本与引用关系供查看；已停用版本不再被新流程选用。",
        "templateType": "user_derived",
        "source": "系统预置",
        "version": "1.0",
        "owner": "系统",
        "ownerLabel": "系统（预置）",
        "enabledOptionalControls": [],
        "nodes": [
          {
            "id": "smon_start",
            "type": "start",
            "title": "接收已确认采用的策略",
            "executor": "策略负责人",
            "system": "企业AI平台",
            "inputs": [
              "策略版本（已发布）",
              "启用范围"
            ],
            "outputs": [
              "启用记录（策略已启用）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "未发布策略不可启用 → 拒绝",
            "versionRef": "@self",
            "description": "接收用户已确认采用（启用）的策略版本与适用条件，固定策略版本；未确认采用的策略不得进入运行监控。",
            "controls": [
              "smon_c_states",
              "smon_c_publish_enable"
            ],
            "position": {
              "c": 0,
              "r": 0
            },
            "no": 1,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "四态必须区分",
              "发布/启用/执行/达成分离"
            ],
            "precondition": "由用户或上游模块发起（起始节点）",
            "failureHandling": "未发布策略不可启用 → 拒绝",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_load",
            "type": "policy_call",
            "title": "读取策略版本与适用条件",
            "executor": "策略运行服务",
            "system": "企业AI平台",
            "inputs": [
              "启用记录",
              "策略版本号"
            ],
            "outputs": [
              "固定版本与适用条件",
              "策略适用判定"
            ],
            "timeout": "20s",
            "retry": "2 次（只读）",
            "exception": "版本不可用/不适用 → 阻断并明确报错",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_version",
              "smon_c_states",
              "smon_c_silent"
            ],
            "position": {
              "c": 0,
              "r": 1
            },
            "no": 2,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本必须冻结",
              "四态必须区分",
              "禁止静默切换"
            ],
            "precondition": "前置节点「接收已确认采用的策略」完成后，输入：启用记录、策略版本号",
            "failureHandling": "版本不可用/不适用 → 阻断并明确报错",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 读取策略版本与适用条件",
              "sourceTemplate": "策略运行监控流程（旧版派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_load",
              "nodeType": "policy_call",
              "executor": "策略运行服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_data",
            "type": "condition",
            "title": "检查输入数据是否可用",
            "executor": "策略运行服务",
            "system": "企业AI平台",
            "inputs": [
              "输入数据源清单",
              "数据快照版本"
            ],
            "outputs": [
              "数据可用性结论（可用/不足/不可用）"
            ],
            "timeout": "30s",
            "retry": "1 次（只读）",
            "exception": "数据不足 → 生成待补数据事项",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_exit",
              "smon_c_silent"
            ],
            "position": {
              "c": 0,
              "r": 2
            },
            "no": 3,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "退出条件必须停止",
              "禁止静默切换"
            ],
            "precondition": "前置节点「读取策略版本与适用条件」完成后，输入：输入数据源清单、数据快照版本",
            "failureHandling": "数据不足 → 生成待补数据事项",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_cap",
            "type": "condition",
            "title": "检查执行前提：编排与能力可用",
            "executor": "策略运行服务",
            "system": "企业AI平台",
            "inputs": [
              "编排流程版本",
              "能力目录状态"
            ],
            "outputs": [
              "编排/能力可用性结论"
            ],
            "timeout": "20s",
            "retry": "1 次（只读）",
            "exception": "能力不可用 → 进入异常处理，不静默切换",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_silent",
              "smon_c_exit"
            ],
            "position": {
              "c": 0,
              "r": 3
            },
            "no": 4,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "禁止静默切换",
              "退出条件必须停止"
            ],
            "precondition": "前置节点「检查输入数据是否可用」完成后，输入：编排流程版本、能力目录状态",
            "failureHandling": "能力不可用 → 进入异常处理，不静默切换",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_run",
            "type": "capability_call",
            "title": "进入策略运行",
            "executor": "策略运行服务",
            "system": "企业AI平台",
            "inputs": [
              "策略版本与适用条件",
              "可用数据快照",
              "能力实例"
            ],
            "outputs": [
              "执行实例 ID",
              "执行状态（已执行）"
            ],
            "timeout": "120s",
            "retry": "最多 2 次（幂等且确认未写入）",
            "exception": "执行失败 → 进入异常处理；结果未知 → 人工核实",
            "versionRef": "strategy-runtime@v1.0",
            "description": "",
            "controls": [
              "smon_c_retry",
              "smon_c_exit",
              "smon_c_states",
              "smon_c_recheck_before_retry"
            ],
            "position": {
              "c": 1,
              "r": 0
            },
            "no": 5,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大重试次数",
              "退出条件必须停止",
              "四态必须区分",
              "执行失败先查原结果与操作号"
            ],
            "precondition": "前置节点「受控重试（≤2 次） / 注册或触发执行任务」完成后，输入：策略版本与适用条件、可用数据快照、能力实例",
            "failureHandling": "执行失败 → 进入异常处理；结果未知 → 人工核实",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 进入策略运行",
              "sourceTemplate": "策略运行监控流程（旧版派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_run",
              "nodeType": "capability_call",
              "executor": "策略运行服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_collect",
            "type": "metric_query",
            "title": "收集执行状态",
            "executor": "指标/运行日志服务",
            "system": "企业AI平台",
            "inputs": [
              "执行实例 ID",
              "结果指标口径"
            ],
            "outputs": [
              "执行结果数据",
              "结果完整性标记"
            ],
            "timeout": "30s",
            "retry": "2 次（只读）",
            "exception": "采集失败 → 结果未知，禁止直接重试",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_unknown",
              "smon_c_no_feedback",
              "smon_c_receipt_lost"
            ],
            "position": {
              "c": 1,
              "r": 1
            },
            "no": 6,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "结果未知禁止直接重试",
              "无反馈不等于成功",
              "回执丢失进入核查状态"
            ],
            "precondition": "前置节点「进入策略运行」完成后，输入：执行实例 ID、结果指标口径",
            "failureHandling": "采集失败 → 结果未知，禁止直接重试",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 收集执行状态",
              "sourceTemplate": "策略运行监控流程（旧版派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_collect",
              "nodeType": "metric_query",
              "executor": "指标/运行日志服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_audit",
            "type": "agent",
            "title": "审计 Agent 检查执行状态与回执",
            "executor": "审计 Agent",
            "system": "企业AI平台（审计替身）",
            "inputs": [
              "执行结果数据",
              "策略预期目标"
            ],
            "outputs": [
              "审计复核结论（达到/未达到/数据不足/失败/未知）"
            ],
            "timeout": "90s",
            "retry": "1 次（只读复核）",
            "exception": "审计不可用 → 结果按未知处理，转人工核实",
            "versionRef": "audit-standin@v1",
            "description": "审计 Agent 在策略执行后继续承担监控与复核职责，给出五类结论之一。",
            "controls": [
              "smon_c_audit",
              "smon_c_unknown",
              "smon_c_audit_no_confirm"
            ],
            "position": {
              "c": 1,
              "r": 2
            },
            "no": 7,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "审计 Agent 持续监控复核",
              "结果未知禁止直接重试",
              "审计不替代业务责任人确认"
            ],
            "precondition": "前置节点「收集业务回执」完成后，输入：执行结果数据、策略预期目标",
            "failureHandling": "审计不可用 → 结果按未知处理，转人工核实",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 审计 Agent 检查执行状态与回执",
              "sourceTemplate": "策略运行监控流程（旧版派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_audit",
              "nodeType": "agent",
              "executor": "审计 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_decide",
            "type": "condition",
            "title": "目标结果对照",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "审计复核结论"
            ],
            "outputs": [
              "结果分支：达到/未达到/数据不足/失败/未知"
            ],
            "timeout": "5s",
            "retry": "不重试",
            "exception": "结论缺失 → 按结果未知处理",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_states",
              "smon_c_exit",
              "smon_c_major_deviation",
              "smon_c_no_feedback"
            ],
            "position": {
              "c": 1,
              "r": 3
            },
            "no": 8,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "四态必须区分",
              "退出条件必须停止",
              "重大偏差必须告警或暂停",
              "无反馈不等于成功"
            ],
            "precondition": "前置节点「审计 Agent 检查执行状态与回执」完成后，输入：审计复核结论",
            "failureHandling": "结论缺失 → 按结果未知处理",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_success",
            "type": "data_process",
            "title": "记录成功并结束",
            "executor": "监控记录服务",
            "system": "企业AI平台",
            "inputs": [
              "审计复核结论：达到预期"
            ],
            "outputs": [
              "成功记录",
              "结果达成标记"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "记录失败 → 告警，保留执行实例 ID",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_states"
            ],
            "position": {
              "c": 2,
              "r": 0
            },
            "no": 9,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "四态必须区分"
            ],
            "precondition": "前置节点「告警 / 暂停 / 继续」完成后，输入：审计复核结论：达到预期",
            "failureHandling": "记录失败 → 告警，保留执行实例 ID",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_review",
            "type": "agent",
            "title": "进入复盘",
            "executor": "策略负责人 + 主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "未达预期结果",
              "差异分析输入"
            ],
            "outputs": [
              "复盘结论与改进事项"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "复盘未完成 → 保持未达预期状态",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_audit"
            ],
            "position": {
              "c": 2,
              "r": 1
            },
            "no": 10,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "审计 Agent 持续监控复核"
            ],
            "precondition": "前置节点「告警 / 暂停 / 继续」完成后，输入：未达预期结果、差异分析输入",
            "failureHandling": "复盘未完成 → 保持未达预期状态",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 进入复盘",
              "sourceTemplate": "策略运行监控流程（旧版派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_review",
              "nodeType": "agent",
              "executor": "策略负责人 + 主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_data_task",
            "type": "human_task",
            "title": "生成待补数据事项",
            "executor": "数据责任人",
            "system": "企业AI平台",
            "inputs": [
              "数据不足结论",
              "缺失字段/口径"
            ],
            "outputs": [
              "待补数据事项单（含责任人/期限）"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "超期未补 → 升级提醒并保持数据不足",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_exit"
            ],
            "position": {
              "c": 2,
              "r": 2
            },
            "no": 11,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "退出条件必须停止",
              "人工确认节点"
            ],
            "precondition": "前置节点「检查输入数据是否可用 / 目标结果对照」完成后，输入：数据不足结论、缺失字段/口径",
            "failureHandling": "超期未补 → 升级提醒并保持数据不足",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 生成待补数据事项",
              "sourceTemplate": "策略运行监控流程（旧版派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_data_task",
              "nodeType": "human_task",
              "executor": "数据责任人",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_exception",
            "type": "exception",
            "title": "进入异常处理",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "执行失败信息",
              "执行实例 ID",
              "幂等键"
            ],
            "outputs": [
              "异常单",
              "可重试判定（幂等且未写入）"
            ],
            "timeout": "—",
            "retry": "不重试（由重试节点受控执行）",
            "exception": "不可重试/超限 → 补偿并记录，停止自动重试",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_retry",
              "smon_c_exit",
              "smon_c_unknown",
              "smon_c_recheck_before_retry",
              "smon_c_receipt_lost",
              "smon_c_major_deviation"
            ],
            "position": {
              "c": 2,
              "r": 3
            },
            "no": 12,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大重试次数",
              "退出条件必须停止",
              "结果未知禁止直接重试",
              "执行失败先查原结果与操作号",
              "回执丢失进入核查状态",
              "重大偏差必须告警或暂停",
              "失败处理节点"
            ],
            "precondition": "前置节点「检查执行前提：编排与能力可用 / 告警 / 暂停 / 继续」完成后，输入：执行失败信息、执行实例 ID、幂等键",
            "failureHandling": "不可重试/超限 → 补偿并记录，停止自动重试",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_retry",
            "type": "retry",
            "title": "受控重试（≤2 次）",
            "executor": "策略运行服务",
            "system": "企业AI平台",
            "inputs": [
              "异常单",
              "可重试判定",
              "幂等键"
            ],
            "outputs": [
              "重试执行记录",
              "重试计数"
            ],
            "timeout": "120s",
            "retry": "最多 2 次（仅幂等且确认未写入）",
            "exception": "达到最大重试次数 → 补偿并记录",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_retry",
              "smon_c_exit",
              "smon_c_recheck_before_retry"
            ],
            "position": {
              "c": 3,
              "r": 0
            },
            "no": 13,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "最大重试次数",
              "退出条件必须停止",
              "执行失败先查原结果与操作号",
              "失败处理节点"
            ],
            "precondition": "前置节点「进入异常处理 / 结果未知：人工核实，禁止直接重试」完成后，输入：异常单、可重试判定、幂等键",
            "failureHandling": "达到最大重试次数 → 补偿并记录",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 受控重试（≤2 次）",
              "sourceTemplate": "策略运行监控流程（旧版派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_retry",
              "nodeType": "retry",
              "executor": "策略运行服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_verify",
            "type": "human_verify",
            "title": "结果未知：人工核实，禁止直接重试",
            "executor": "策略负责人/运维",
            "system": "企业AI平台",
            "inputs": [
              "执行实例 ID",
              "执行痕迹与幂等键"
            ],
            "outputs": [
              "核实结论（已执行/未执行/仍未知）"
            ],
            "timeout": "人工核实（不计超时）",
            "retry": "不重试（核实前禁止重试）",
            "exception": "核实未执行 → 允许受控重试；仍未知 → 继续挂起",
            "versionRef": "@self",
            "description": "结果未知状态下禁止直接重试；人工核实确认未执行后才可进入受控重试。",
            "controls": [
              "smon_c_unknown",
              "smon_c_exit",
              "smon_c_receipt_lost",
              "smon_c_recheck_before_retry"
            ],
            "position": {
              "c": 3,
              "r": 1
            },
            "no": 14,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "结果未知禁止直接重试",
              "退出条件必须停止",
              "回执丢失进入核查状态",
              "执行失败先查原结果与操作号",
              "人工确认节点"
            ],
            "precondition": "前置节点「目标结果对照」完成后，输入：执行实例 ID、执行痕迹与幂等键",
            "failureHandling": "核实未执行 → 允许受控重试；仍未知 → 继续挂起",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 结果未知：人工核实，禁止直接重试",
              "sourceTemplate": "策略运行监控流程（旧版派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_verify",
              "nodeType": "human_verify",
              "executor": "策略负责人/运维",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_compensation",
            "type": "compensation",
            "title": "补偿并记录",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "异常单或重试超限记录",
              "幂等键"
            ],
            "outputs": [
              "补偿记录",
              "人工处置任务"
            ],
            "timeout": "60s",
            "retry": "不重试（不可逆动作需人工）",
            "exception": "补偿失败 → 转人工处置并告警",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_exit",
              "smon_c_retry"
            ],
            "position": {
              "c": 3,
              "r": 2
            },
            "no": 15,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "退出条件必须停止",
              "最大重试次数",
              "失败处理节点"
            ],
            "precondition": "前置节点「进入异常处理 / 受控重试（≤2 次）」完成后，输入：异常单或重试超限记录、幂等键",
            "failureHandling": "补偿失败 → 转人工处置并告警",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 补偿并记录",
              "sourceTemplate": "策略运行监控流程（旧版派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_compensation",
              "nodeType": "compensation",
              "executor": "编排引擎",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_record",
            "type": "join",
            "title": "形成执行记录与复盘记录",
            "executor": "监控记录服务",
            "system": "企业AI平台",
            "inputs": [
              "成功/复盘/待补数据/人工核实/补偿记录"
            ],
            "outputs": [
              "监控记录（策略已执行+结果状态）"
            ],
            "timeout": "15s",
            "retry": "不重试",
            "exception": "记录失败 → 告警并保留各分支证据",
            "versionRef": "@self",
            "description": "汇合各结果分支，形成统一监控记录，明确区分四态。",
            "controls": [
              "smon_c_contract",
              "smon_c_states",
              "smon_c_trace_contract"
            ],
            "position": {
              "c": 3,
              "r": 3
            },
            "no": 16,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "输入输出契约门禁",
              "四态必须区分",
              "监控记录关联版本与快照"
            ],
            "precondition": "前置节点「结果未知：人工核实，禁止直接重试 / 记录成功并结束 / 进入复盘 / 生成待补数据事项 / 补偿并记录」完成后，输入：成功/复盘/待补数据/人工核实/补偿记录",
            "failureHandling": "记录失败 → 告警并保留各分支证据",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_feedback",
            "type": "end",
            "title": "更新策略反馈",
            "executor": "策略反馈服务",
            "system": "企业AI平台",
            "inputs": [
              "监控记录",
              "策略版本号"
            ],
            "outputs": [
              "策略反馈记录",
              "待优化事项"
            ],
            "timeout": "15s",
            "retry": "不重试",
            "exception": "更新失败 → 告警，不丢失监控记录",
            "versionRef": "@self",
            "description": "",
            "controls": [
              "smon_c_version",
              "smon_c_states",
              "smon_c_trace_contract"
            ],
            "position": {
              "c": 4,
              "r": 0
            },
            "no": 17,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "版本必须冻结",
              "四态必须区分",
              "监控记录关联版本与快照"
            ],
            "precondition": "前置节点「形成执行记录与复盘记录」完成后，输入：监控记录、策略版本号",
            "failureHandling": "更新失败 → 告警，不丢失监控记录",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "smon_trigger",
            "type": "capability_call",
            "title": "注册或触发执行任务",
            "executor": "自动化任务模块",
            "system": "企业AI平台",
            "inputs": [
              "策略版本、适用条件与执行参数",
              "执行前提检查结果"
            ],
            "outputs": [
              "已注册任务标识与操作号（演示模拟）"
            ],
            "timeout": "30s",
            "retry": "最多 2 次（幂等）",
            "exception": "注册/触发失败 → 明确报错并停止，不写成功状态",
            "versionRef": "@self",
            "description": "将本次策略运行注册为自动化任务（记录任务版本、操作号与幂等键）并触发执行；注册或触发失败必须明确报错并停止，不得标记为已执行或成功。",
            "controls": [
              "smon_c_trace_contract",
              "smon_c_states"
            ],
            "position": {
              "c": 1,
              "r": 4
            },
            "precondition": "策略版本与适用条件已读取，编排流程与能力可用性检查通过",
            "no": 18,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "监控记录关联版本与快照",
              "四态必须区分"
            ],
            "failureHandling": "注册/触发失败 → 明确报错并停止，不写成功状态",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 注册或触发执行任务",
              "sourceTemplate": "策略运行监控流程（旧版派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_trigger",
              "nodeType": "capability_call",
              "executor": "自动化任务模块",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_receipt",
            "type": "metric_query",
            "title": "收集业务回执",
            "executor": "业务系统 / 自动化任务回执",
            "system": "企业AI平台",
            "inputs": [
              "执行任务标识与操作号",
              "执行状态记录"
            ],
            "outputs": [
              "业务回执与核对结果（成功 / 失败 / 无反馈 / 回执丢失）"
            ],
            "timeout": "60s",
            "retry": "最多 2 次（只读）",
            "exception": "回执丢失 → 进入核查状态；无反馈 → 按结果未知处理，禁止直接重试",
            "versionRef": "@self",
            "description": "按任务操作号收集自动化任务回执与业务系统回执，核对执行状态；无反馈不等于成功，回执丢失必须进入核查状态（人工核实），不得直接补写记录或标记成功。",
            "controls": [
              "smon_c_no_feedback",
              "smon_c_receipt_lost",
              "smon_c_unknown",
              "smon_c_trace_contract"
            ],
            "position": {
              "c": 1,
              "r": 5
            },
            "precondition": "任务已触发并采集到执行状态，业务回执已收集或明确标记无反馈/回执丢失",
            "no": 19,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "无反馈不等于成功",
              "回执丢失进入核查状态",
              "结果未知禁止直接重试",
              "监控记录关联版本与快照"
            ],
            "failureHandling": "回执丢失 → 进入核查状态；无反馈 → 按结果未知处理，禁止直接重试",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略运行监控流程 · 收集业务回执",
              "sourceTemplate": "策略运行监控流程（旧版派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "smon_receipt",
              "nodeType": "metric_query",
              "executor": "业务系统 / 自动化任务回执",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "smon_action",
            "type": "branch_single",
            "title": "告警 / 暂停 / 继续",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "目标结果对照结论",
              "审计 Agent 检查结论",
              "偏差与回执核对结果"
            ],
            "outputs": [
              "继续 / 告警 / 暂停"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "无法判定 → 按告警/暂停处理并转人工确认，不得默认继续",
            "versionRef": "@self",
            "description": "依据目标结果对照与审计结论决定继续、告警或暂停：达到预期继续并记录成功；未达预期继续观察并进入复盘；重大偏差必须告警或暂停，等待业务责任人确认后再继续。",
            "controls": [
              "smon_c_major_deviation",
              "smon_c_exit",
              "smon_c_audit_no_confirm"
            ],
            "position": {
              "c": 2,
              "r": 4
            },
            "precondition": "目标结果对照完成，且审计 Agent 已给出检查结论",
            "no": 20,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "重大偏差必须告警或暂停",
              "退出条件必须停止",
              "审计不替代业务责任人确认"
            ],
            "failureHandling": "无法判定 → 按告警/暂停处理并转人工确认，不得默认继续",
            "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          }
        ],
        "edges": [
          {
            "from": "smon_start",
            "to": "smon_load",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "smon_load",
            "to": "smon_data",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "smon_data",
            "to": "smon_cap",
            "label": "数据可用",
            "kind": "flow"
          },
          {
            "from": "smon_data",
            "to": "smon_data_task",
            "label": "数据不足/不可用 → 生成待补数据事项",
            "kind": "branch"
          },
          {
            "from": "smon_cap",
            "to": "smon_exception",
            "label": "能力不可用 → 异常处理",
            "kind": "exit"
          },
          {
            "from": "smon_run",
            "to": "smon_collect",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "smon_audit",
            "to": "smon_decide",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "smon_decide",
            "to": "smon_data_task",
            "label": "数据不足",
            "kind": "branch"
          },
          {
            "from": "smon_decide",
            "to": "smon_verify",
            "label": "结果未知 → 禁止直接重试",
            "kind": "branch"
          },
          {
            "from": "smon_exception",
            "to": "smon_retry",
            "label": "可重试且幂等未写入",
            "kind": "branch"
          },
          {
            "from": "smon_exception",
            "to": "smon_compensation",
            "label": "超限/不可重试 → 补偿",
            "kind": "exit"
          },
          {
            "from": "smon_retry",
            "to": "smon_run",
            "label": "受控重试（≤2 次）",
            "kind": "loop"
          },
          {
            "from": "smon_retry",
            "to": "smon_compensation",
            "label": "达到最大重试次数",
            "kind": "exit"
          },
          {
            "from": "smon_verify",
            "to": "smon_retry",
            "label": "核实为未执行，允许受控重试",
            "kind": "branch"
          },
          {
            "from": "smon_verify",
            "to": "smon_record",
            "label": "核实结果已记录",
            "kind": "branch"
          },
          {
            "from": "smon_success",
            "to": "smon_record",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "smon_review",
            "to": "smon_record",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "smon_data_task",
            "to": "smon_record",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "smon_compensation",
            "to": "smon_record",
            "label": "汇合",
            "kind": "flow"
          },
          {
            "from": "smon_record",
            "to": "smon_feedback",
            "label": "",
            "kind": "flow"
          },
          {
            "from": "smon_cap",
            "to": "smon_trigger",
            "label": "执行前提满足"
          },
          {
            "from": "smon_trigger",
            "to": "smon_run",
            "label": "任务已注册并触发"
          },
          {
            "from": "smon_collect",
            "to": "smon_receipt",
            "label": "执行状态汇入回执核对"
          },
          {
            "from": "smon_receipt",
            "to": "smon_audit",
            "label": "回执核对后提交审计"
          },
          {
            "from": "smon_decide",
            "to": "smon_action",
            "label": "对照结论"
          },
          {
            "from": "smon_action",
            "to": "smon_success",
            "label": "继续 · 达到预期"
          },
          {
            "from": "smon_action",
            "to": "smon_review",
            "label": "继续 · 未达预期（复盘）"
          },
          {
            "from": "smon_action",
            "to": "smon_exception",
            "label": "告警 / 暂停"
          }
        ],
        "controls": [
          {
            "id": "smon_c_states",
            "name": "四态必须区分",
            "level": "mandatory",
            "rule": "严格区分策略适用、策略已启用、策略已执行、策略结果达到预期，四态不得等同。"
          },
          {
            "id": "smon_c_unknown",
            "name": "结果未知禁止直接重试",
            "level": "mandatory",
            "rule": "结果未知时禁止直接重试，必须先由人工核实。"
          },
          {
            "id": "smon_c_retry",
            "name": "最大重试次数",
            "level": "mandatory",
            "rule": "最大重试次数 2 次；仅幂等且确认未写入时可重试。"
          },
          {
            "id": "smon_c_exit",
            "name": "退出条件必须停止",
            "level": "mandatory",
            "rule": "重试超限进入补偿/人工处置并停止自动流程；数据不足转待补事项。"
          },
          {
            "id": "smon_c_audit",
            "name": "审计 Agent 持续监控复核",
            "level": "mandatory",
            "rule": "审计 Agent 在策略执行后继续承担监控和复核职责。"
          },
          {
            "id": "smon_c_publish_enable",
            "name": "发布/启用/执行/达成分离",
            "level": "mandatory",
            "rule": "策略已启用不等于已执行，也不等于结果达到预期。"
          },
          {
            "id": "smon_c_version",
            "name": "版本必须冻结",
            "level": "mandatory",
            "rule": "按固定版本与适用条件读取策略，不静默切换版本。"
          },
          {
            "id": "smon_c_contract",
            "name": "输入输出契约门禁",
            "level": "mandatory",
            "rule": "关键节点缺少输入或输出契约时禁止发布。"
          },
          {
            "id": "smon_c_silent",
            "name": "禁止静默切换",
            "level": "mandatory",
            "rule": "不允许静默切换能力、版本或数据来源。"
          },
          {
            "id": "smon_c_recheck_before_retry",
            "name": "执行失败先查原结果与操作号",
            "rule": "执行失败不得直接重试，必须先检查原执行结果与操作号（幂等核对），确认未写入后才允许受控重试。",
            "level": "mandatory"
          },
          {
            "id": "smon_c_receipt_lost",
            "name": "回执丢失进入核查状态",
            "rule": "回执丢失时必须进入核查状态（人工核实），不得直接补写执行记录或标记成功。",
            "level": "mandatory"
          },
          {
            "id": "smon_c_no_feedback",
            "name": "无反馈不等于成功",
            "rule": "不得把“没有反馈”当成“执行成功”；无反馈按结果未知处理，进入人工核实。",
            "level": "mandatory"
          },
          {
            "id": "smon_c_major_deviation",
            "name": "重大偏差必须告警或暂停",
            "rule": "发现重大偏差时必须告警或暂停执行，等待业务责任人确认后再继续。",
            "level": "mandatory"
          },
          {
            "id": "smon_c_audit_no_confirm",
            "name": "审计不替代业务责任人确认",
            "rule": "审计 Agent 只负责收集、分析和提出结论，不替代业务责任人的最终确认。",
            "level": "mandatory"
          },
          {
            "id": "smon_c_trace_contract",
            "name": "监控记录关联版本与快照",
            "rule": "监控记录必须关联策略版本、流程版本、任务版本和当前数据快照。",
            "level": "mandatory"
          }
        ],
        "optionalControls": [
          {
            "id": "smon_o_trend",
            "name": "记录连续 3 期趋势",
            "rule": "监控记录附带连续 3 期结果趋势。"
          },
          {
            "id": "smon_o_alert",
            "name": "未达预期同时通知策略负责人",
            "rule": "未达预期分支触发时通知策略负责人。"
          }
        ],
        "contract": {
          "inputs": [
            "策略版本（已发布）",
            "启用范围"
          ],
          "outputs": [
            "策略反馈记录",
            "待优化事项"
          ]
        },
        "usageCount": 31,
        "lastRunStatus": "warning",
        "runs": [
          {
            "runId": "run-smon-20261223-01",
            "traceId": "tr-smon-6e2b90",
            "at": "2026-12-23 22:10",
            "trigger": "自动化监控任务",
            "version": "1.0",
            "status": "warning",
            "result": "已执行但未达到预期，进入复盘并形成监控记录",
            "duration": "4.7s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-smon-20261223-02",
            "traceId": "tr-smon-1f8d44",
            "at": "2026-12-23 09:00",
            "trigger": "自动化监控任务",
            "version": "1.0",
            "status": "failed",
            "result": "结果未知 → 人工核实确认未执行 → 受控重试 1 次后成功",
            "duration": "6.1s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-smon-20261222-03",
            "traceId": "tr-smon-7b0c31",
            "at": "2026-12-22 09:00",
            "trigger": "自动化监控任务",
            "version": "1.0",
            "status": "success",
            "result": "达到预期，记录成功并更新策略反馈",
            "duration": "3.2s（模拟）",
            "mode": "演示模拟"
          }
        ],
        "exceptions": [
          {
            "at": "2026-12-23 09:00",
            "nodeId": "smon_verify",
            "node": "结果未知：人工核实，禁止直接重试",
            "code": "RESULT_UNKNOWN",
            "desc": "采集执行结果超时，无法判断策略是否已执行",
            "exitCondition": "结果未知 → 禁止直接重试，先人工核实",
            "handling": "人工核实确认未执行后进入受控重试 1 次",
            "status": "已闭环"
          },
          {
            "at": "2026-12-23 22:10",
            "nodeId": "smon_compensation",
            "node": "补偿并记录",
            "code": "MAX_RETRY_REACHED",
            "desc": "模拟连续 2 次重试失败，达到最大重试次数",
            "exitCondition": "重试次数 ≥ 2 → 停止自动重试并补偿",
            "handling": "生成补偿记录并转人工处置",
            "status": "已终止"
          },
          {
            "at": "2026-12-22 09:00",
            "nodeId": "smon_data_task",
            "node": "生成待补数据事项",
            "code": "DATA_INSUFFICIENT",
            "desc": "W45 入库数量字段缺失，数据不足",
            "exitCondition": "数据不足 → 生成待补数据事项，不进入执行",
            "handling": "生成待补数据事项单并通知数据责任人",
            "status": "待补数据"
          }
        ],
        "trace": {
          "traceId": "tr-smon-6e2b90",
          "title": "监控记录 → 执行结果与四态反向追溯",
          "summary": "从监控记录反查执行实例、审计复核结论与策略启用/适用状态。",
          "steps": [
            {
              "nodeId": "smon_feedback",
              "node": "更新策略反馈",
              "fact": "反馈：策略已启用且已执行，但结果未达到预期，进入复盘",
              "evidence": "监控记录 mon-20261223-22"
            },
            {
              "nodeId": "smon_record",
              "node": "形成监控记录",
              "fact": "汇合未达到预期分支，记录四态：适用✓ 已启用✓ 已执行✓ 达到预期✗",
              "evidence": "审计复核结论 audit-mon-91"
            },
            {
              "nodeId": "smon_review",
              "node": "进入复盘",
              "fact": "主 Agent 复盘发现 W44 入库晚于目标周",
              "evidence": "复盘记录 rev-20261223"
            },
            {
              "nodeId": "smon_audit",
              "node": "审计 Agent 检查结果",
              "fact": "审计 Agent 独立复核：未达到预期",
              "evidence": "审计替身回执 audit-standin"
            },
            {
              "nodeId": "smon_load",
              "node": "读取策略版本与适用条件",
              "fact": "读取固定版本 v1.0 与适用条件",
              "evidence": "启用记录 enable-20261223"
            }
          ]
        },
        "canvas": {
          "width": 1420,
          "height": 1118,
          "nodeW": 228,
          "nodeH": 150
        },
        "layout": {
          "smon_start": {
            "x": 24,
            "y": 24
          },
          "smon_load": {
            "x": 24,
            "y": 208
          },
          "smon_data": {
            "x": 24,
            "y": 392
          },
          "smon_cap": {
            "x": 24,
            "y": 576
          },
          "smon_run": {
            "x": 310,
            "y": 24
          },
          "smon_collect": {
            "x": 310,
            "y": 208
          },
          "smon_audit": {
            "x": 310,
            "y": 392
          },
          "smon_decide": {
            "x": 310,
            "y": 576
          },
          "smon_success": {
            "x": 596,
            "y": 24
          },
          "smon_review": {
            "x": 596,
            "y": 208
          },
          "smon_data_task": {
            "x": 596,
            "y": 392
          },
          "smon_exception": {
            "x": 596,
            "y": 576
          },
          "smon_retry": {
            "x": 882,
            "y": 24
          },
          "smon_verify": {
            "x": 882,
            "y": 208
          },
          "smon_compensation": {
            "x": 882,
            "y": 392
          },
          "smon_record": {
            "x": 882,
            "y": 576
          },
          "smon_feedback": {
            "x": 1168,
            "y": 24
          },
          "smon_trigger": {
            "x": 310,
            "y": 760
          },
          "smon_receipt": {
            "x": 310,
            "y": 944
          },
          "smon_action": {
            "x": 596,
            "y": 760
          }
        },
        "counts": {
          "nodes": 20,
          "edges": 28
        },
        "states": [
          "策略适用",
          "策略已启用",
          "策略已执行",
          "策略结果达到预期"
        ],
        "statesNote": "四态严格区分、不得等同；发布/启用/执行/达成预期是四个不同状态。",
        "feedbackSources": [
          "业务系统执行结果",
          "自动化任务回执",
          "线上数据变化",
          "操作日志",
          "业务人员反馈",
          "审计 Agent 分析结果"
        ],
        "shortName": "监控审计",
        "categoryKey": "strategy_monitor",
        "category": "策略运行监控与审计",
        "tags": [
          "策略全生命周期",
          "审计Agent持续监控",
          "四态区分"
        ],
        "triggerMode": "策略启用后持续监控 / 自动化监控任务（演示）",
        "goal": "策略开始执行后持续检查执行状态和结果，由审计 Agent 复核并形成监控结论与执行/复盘记录",
        "jumpBack": [
          {
            "toFlowId": "std_strategy_iterate",
            "toName": "策略迭代与复盘流程",
            "nodeId": "si_start",
            "nodeTitle": "读取执行结果",
            "label": "未达预期/偏差 → 进入迭代与复盘"
          },
          {
            "toFlowId": "std_strategy_reverse",
            "toName": "策略反向建设流程",
            "nodeId": "sr_check_dep",
            "nodeTitle": "检查策略依赖资产",
            "label": "关键数据缺口 → 反向建设补齐"
          },
          {
            "toFlowId": "std_strategy_match",
            "toName": "策略匹配与消费流程",
            "nodeId": "sm_consume",
            "nodeTitle": "调用策略消费流程",
            "label": "监控记录关联消费入口"
          }
        ],
        "trunk": [
          "已确认策略",
          "检查执行前提",
          "注册或触发任务",
          "收集执行状态",
          "收集业务回执",
          "审计 Agent 检查",
          "目标结果对照",
          "告警 / 暂停 / 继续",
          "执行记录和复盘记录"
        ],
        "derivedFrom": {
          "flowId": "std_strategy_monitor",
          "name": "策略运行监控流程",
          "version": "1.0"
        },
        "versions": [
          {
            "version": "1.0",
            "status": "disabled",
            "disabledAt": "2026-12-21 18:00",
            "note": "旧版派生，已由系统标准模板 v1.0 替代，停止使用",
            "modifiedBy": "策略运营组"
          }
        ]
      }
    },
    "nodes": [
      {
        "id": "smon_start",
        "type": "start",
        "title": "接收已确认采用的策略",
        "executor": "策略负责人",
        "system": "企业AI平台",
        "inputs": [
          "策略版本（已发布）",
          "启用范围"
        ],
        "outputs": [
          "启用记录（策略已启用）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "未发布策略不可启用 → 拒绝",
        "versionRef": "@self",
        "description": "接收用户已确认采用（启用）的策略版本与适用条件，固定策略版本；未确认采用的策略不得进入运行监控。",
        "controls": [
          "smon_c_states",
          "smon_c_publish_enable"
        ],
        "position": {
          "c": 0,
          "r": 0
        },
        "no": 1,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "四态必须区分",
          "发布/启用/执行/达成分离"
        ],
        "precondition": "由用户或上游模块发起（起始节点）",
        "failureHandling": "未发布策略不可启用 → 拒绝",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_load",
        "type": "policy_call",
        "title": "读取策略版本与适用条件",
        "executor": "策略运行服务",
        "system": "企业AI平台",
        "inputs": [
          "启用记录",
          "策略版本号"
        ],
        "outputs": [
          "固定版本与适用条件",
          "策略适用判定"
        ],
        "timeout": "20s",
        "retry": "2 次（只读）",
        "exception": "版本不可用/不适用 → 阻断并明确报错",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_version",
          "smon_c_states",
          "smon_c_silent"
        ],
        "position": {
          "c": 0,
          "r": 1
        },
        "no": 2,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本必须冻结",
          "四态必须区分",
          "禁止静默切换"
        ],
        "precondition": "前置节点「接收已确认采用的策略」完成后，输入：启用记录、策略版本号",
        "failureHandling": "版本不可用/不适用 → 阻断并明确报错",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 读取策略版本与适用条件",
          "sourceTemplate": "策略运行监控流程（旧版派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_load",
          "nodeType": "policy_call",
          "executor": "策略运行服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_data",
        "type": "condition",
        "title": "检查输入数据是否可用",
        "executor": "策略运行服务",
        "system": "企业AI平台",
        "inputs": [
          "输入数据源清单",
          "数据快照版本"
        ],
        "outputs": [
          "数据可用性结论（可用/不足/不可用）"
        ],
        "timeout": "30s",
        "retry": "1 次（只读）",
        "exception": "数据不足 → 生成待补数据事项",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_exit",
          "smon_c_silent"
        ],
        "position": {
          "c": 0,
          "r": 2
        },
        "no": 3,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "退出条件必须停止",
          "禁止静默切换"
        ],
        "precondition": "前置节点「读取策略版本与适用条件」完成后，输入：输入数据源清单、数据快照版本",
        "failureHandling": "数据不足 → 生成待补数据事项",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_cap",
        "type": "condition",
        "title": "检查执行前提：编排与能力可用",
        "executor": "策略运行服务",
        "system": "企业AI平台",
        "inputs": [
          "编排流程版本",
          "能力目录状态"
        ],
        "outputs": [
          "编排/能力可用性结论"
        ],
        "timeout": "20s",
        "retry": "1 次（只读）",
        "exception": "能力不可用 → 进入异常处理，不静默切换",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_silent",
          "smon_c_exit"
        ],
        "position": {
          "c": 0,
          "r": 3
        },
        "no": 4,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "禁止静默切换",
          "退出条件必须停止"
        ],
        "precondition": "前置节点「检查输入数据是否可用」完成后，输入：编排流程版本、能力目录状态",
        "failureHandling": "能力不可用 → 进入异常处理，不静默切换",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_run",
        "type": "capability_call",
        "title": "进入策略运行",
        "executor": "策略运行服务",
        "system": "企业AI平台",
        "inputs": [
          "策略版本与适用条件",
          "可用数据快照",
          "能力实例"
        ],
        "outputs": [
          "执行实例 ID",
          "执行状态（已执行）"
        ],
        "timeout": "120s",
        "retry": "最多 2 次（幂等且确认未写入）",
        "exception": "执行失败 → 进入异常处理；结果未知 → 人工核实",
        "versionRef": "strategy-runtime@v1.0",
        "description": "",
        "controls": [
          "smon_c_retry",
          "smon_c_exit",
          "smon_c_states",
          "smon_c_recheck_before_retry"
        ],
        "position": {
          "c": 1,
          "r": 0
        },
        "no": 5,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大重试次数",
          "退出条件必须停止",
          "四态必须区分",
          "执行失败先查原结果与操作号"
        ],
        "precondition": "前置节点「受控重试（≤2 次） / 注册或触发执行任务」完成后，输入：策略版本与适用条件、可用数据快照、能力实例",
        "failureHandling": "执行失败 → 进入异常处理；结果未知 → 人工核实",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 进入策略运行",
          "sourceTemplate": "策略运行监控流程（旧版派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_run",
          "nodeType": "capability_call",
          "executor": "策略运行服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_collect",
        "type": "metric_query",
        "title": "收集执行状态",
        "executor": "指标/运行日志服务",
        "system": "企业AI平台",
        "inputs": [
          "执行实例 ID",
          "结果指标口径"
        ],
        "outputs": [
          "执行结果数据",
          "结果完整性标记"
        ],
        "timeout": "30s",
        "retry": "2 次（只读）",
        "exception": "采集失败 → 结果未知，禁止直接重试",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_unknown",
          "smon_c_no_feedback",
          "smon_c_receipt_lost"
        ],
        "position": {
          "c": 1,
          "r": 1
        },
        "no": 6,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "结果未知禁止直接重试",
          "无反馈不等于成功",
          "回执丢失进入核查状态"
        ],
        "precondition": "前置节点「进入策略运行」完成后，输入：执行实例 ID、结果指标口径",
        "failureHandling": "采集失败 → 结果未知，禁止直接重试",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 收集执行状态",
          "sourceTemplate": "策略运行监控流程（旧版派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_collect",
          "nodeType": "metric_query",
          "executor": "指标/运行日志服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_audit",
        "type": "agent",
        "title": "审计 Agent 检查执行状态与回执",
        "executor": "审计 Agent",
        "system": "企业AI平台（审计替身）",
        "inputs": [
          "执行结果数据",
          "策略预期目标"
        ],
        "outputs": [
          "审计复核结论（达到/未达到/数据不足/失败/未知）"
        ],
        "timeout": "90s",
        "retry": "1 次（只读复核）",
        "exception": "审计不可用 → 结果按未知处理，转人工核实",
        "versionRef": "audit-standin@v1",
        "description": "审计 Agent 在策略执行后继续承担监控与复核职责，给出五类结论之一。",
        "controls": [
          "smon_c_audit",
          "smon_c_unknown",
          "smon_c_audit_no_confirm"
        ],
        "position": {
          "c": 1,
          "r": 2
        },
        "no": 7,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "审计 Agent 持续监控复核",
          "结果未知禁止直接重试",
          "审计不替代业务责任人确认"
        ],
        "precondition": "前置节点「收集业务回执」完成后，输入：执行结果数据、策略预期目标",
        "failureHandling": "审计不可用 → 结果按未知处理，转人工核实",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 审计 Agent 检查执行状态与回执",
          "sourceTemplate": "策略运行监控流程（旧版派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_audit",
          "nodeType": "agent",
          "executor": "审计 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_decide",
        "type": "condition",
        "title": "目标结果对照",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "审计复核结论"
        ],
        "outputs": [
          "结果分支：达到/未达到/数据不足/失败/未知"
        ],
        "timeout": "5s",
        "retry": "不重试",
        "exception": "结论缺失 → 按结果未知处理",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_states",
          "smon_c_exit",
          "smon_c_major_deviation",
          "smon_c_no_feedback"
        ],
        "position": {
          "c": 1,
          "r": 3
        },
        "no": 8,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "四态必须区分",
          "退出条件必须停止",
          "重大偏差必须告警或暂停",
          "无反馈不等于成功"
        ],
        "precondition": "前置节点「审计 Agent 检查执行状态与回执」完成后，输入：审计复核结论",
        "failureHandling": "结论缺失 → 按结果未知处理",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_success",
        "type": "data_process",
        "title": "记录成功并结束",
        "executor": "监控记录服务",
        "system": "企业AI平台",
        "inputs": [
          "审计复核结论：达到预期"
        ],
        "outputs": [
          "成功记录",
          "结果达成标记"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "记录失败 → 告警，保留执行实例 ID",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_states"
        ],
        "position": {
          "c": 2,
          "r": 0
        },
        "no": 9,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "四态必须区分"
        ],
        "precondition": "前置节点「告警 / 暂停 / 继续」完成后，输入：审计复核结论：达到预期",
        "failureHandling": "记录失败 → 告警，保留执行实例 ID",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_review",
        "type": "agent",
        "title": "进入复盘",
        "executor": "策略负责人 + 主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "未达预期结果",
          "差异分析输入"
        ],
        "outputs": [
          "复盘结论与改进事项"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "复盘未完成 → 保持未达预期状态",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_audit"
        ],
        "position": {
          "c": 2,
          "r": 1
        },
        "no": 10,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "审计 Agent 持续监控复核"
        ],
        "precondition": "前置节点「告警 / 暂停 / 继续」完成后，输入：未达预期结果、差异分析输入",
        "failureHandling": "复盘未完成 → 保持未达预期状态",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 进入复盘",
          "sourceTemplate": "策略运行监控流程（旧版派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_review",
          "nodeType": "agent",
          "executor": "策略负责人 + 主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_data_task",
        "type": "human_task",
        "title": "生成待补数据事项",
        "executor": "数据责任人",
        "system": "企业AI平台",
        "inputs": [
          "数据不足结论",
          "缺失字段/口径"
        ],
        "outputs": [
          "待补数据事项单（含责任人/期限）"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "超期未补 → 升级提醒并保持数据不足",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_exit"
        ],
        "position": {
          "c": 2,
          "r": 2
        },
        "no": 11,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "退出条件必须停止",
          "人工确认节点"
        ],
        "precondition": "前置节点「检查输入数据是否可用 / 目标结果对照」完成后，输入：数据不足结论、缺失字段/口径",
        "failureHandling": "超期未补 → 升级提醒并保持数据不足",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 生成待补数据事项",
          "sourceTemplate": "策略运行监控流程（旧版派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_data_task",
          "nodeType": "human_task",
          "executor": "数据责任人",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_exception",
        "type": "exception",
        "title": "进入异常处理",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "执行失败信息",
          "执行实例 ID",
          "幂等键"
        ],
        "outputs": [
          "异常单",
          "可重试判定（幂等且未写入）"
        ],
        "timeout": "—",
        "retry": "不重试（由重试节点受控执行）",
        "exception": "不可重试/超限 → 补偿并记录，停止自动重试",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_retry",
          "smon_c_exit",
          "smon_c_unknown",
          "smon_c_recheck_before_retry",
          "smon_c_receipt_lost",
          "smon_c_major_deviation"
        ],
        "position": {
          "c": 2,
          "r": 3
        },
        "no": 12,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大重试次数",
          "退出条件必须停止",
          "结果未知禁止直接重试",
          "执行失败先查原结果与操作号",
          "回执丢失进入核查状态",
          "重大偏差必须告警或暂停",
          "失败处理节点"
        ],
        "precondition": "前置节点「检查执行前提：编排与能力可用 / 告警 / 暂停 / 继续」完成后，输入：执行失败信息、执行实例 ID、幂等键",
        "failureHandling": "不可重试/超限 → 补偿并记录，停止自动重试",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_retry",
        "type": "retry",
        "title": "受控重试（≤2 次）",
        "executor": "策略运行服务",
        "system": "企业AI平台",
        "inputs": [
          "异常单",
          "可重试判定",
          "幂等键"
        ],
        "outputs": [
          "重试执行记录",
          "重试计数"
        ],
        "timeout": "120s",
        "retry": "最多 2 次（仅幂等且确认未写入）",
        "exception": "达到最大重试次数 → 补偿并记录",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_retry",
          "smon_c_exit",
          "smon_c_recheck_before_retry"
        ],
        "position": {
          "c": 3,
          "r": 0
        },
        "no": 13,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "最大重试次数",
          "退出条件必须停止",
          "执行失败先查原结果与操作号",
          "失败处理节点"
        ],
        "precondition": "前置节点「进入异常处理 / 结果未知：人工核实，禁止直接重试」完成后，输入：异常单、可重试判定、幂等键",
        "failureHandling": "达到最大重试次数 → 补偿并记录",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 受控重试（≤2 次）",
          "sourceTemplate": "策略运行监控流程（旧版派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_retry",
          "nodeType": "retry",
          "executor": "策略运行服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_verify",
        "type": "human_verify",
        "title": "结果未知：人工核实，禁止直接重试",
        "executor": "策略负责人/运维",
        "system": "企业AI平台",
        "inputs": [
          "执行实例 ID",
          "执行痕迹与幂等键"
        ],
        "outputs": [
          "核实结论（已执行/未执行/仍未知）"
        ],
        "timeout": "人工核实（不计超时）",
        "retry": "不重试（核实前禁止重试）",
        "exception": "核实未执行 → 允许受控重试；仍未知 → 继续挂起",
        "versionRef": "@self",
        "description": "结果未知状态下禁止直接重试；人工核实确认未执行后才可进入受控重试。",
        "controls": [
          "smon_c_unknown",
          "smon_c_exit",
          "smon_c_receipt_lost",
          "smon_c_recheck_before_retry"
        ],
        "position": {
          "c": 3,
          "r": 1
        },
        "no": 14,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "结果未知禁止直接重试",
          "退出条件必须停止",
          "回执丢失进入核查状态",
          "执行失败先查原结果与操作号",
          "人工确认节点"
        ],
        "precondition": "前置节点「目标结果对照」完成后，输入：执行实例 ID、执行痕迹与幂等键",
        "failureHandling": "核实未执行 → 允许受控重试；仍未知 → 继续挂起",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 结果未知：人工核实，禁止直接重试",
          "sourceTemplate": "策略运行监控流程（旧版派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_verify",
          "nodeType": "human_verify",
          "executor": "策略负责人/运维",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_compensation",
        "type": "compensation",
        "title": "补偿并记录",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "异常单或重试超限记录",
          "幂等键"
        ],
        "outputs": [
          "补偿记录",
          "人工处置任务"
        ],
        "timeout": "60s",
        "retry": "不重试（不可逆动作需人工）",
        "exception": "补偿失败 → 转人工处置并告警",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_exit",
          "smon_c_retry"
        ],
        "position": {
          "c": 3,
          "r": 2
        },
        "no": 15,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "退出条件必须停止",
          "最大重试次数",
          "失败处理节点"
        ],
        "precondition": "前置节点「进入异常处理 / 受控重试（≤2 次）」完成后，输入：异常单或重试超限记录、幂等键",
        "failureHandling": "补偿失败 → 转人工处置并告警",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 补偿并记录",
          "sourceTemplate": "策略运行监控流程（旧版派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_compensation",
          "nodeType": "compensation",
          "executor": "编排引擎",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_record",
        "type": "join",
        "title": "形成执行记录与复盘记录",
        "executor": "监控记录服务",
        "system": "企业AI平台",
        "inputs": [
          "成功/复盘/待补数据/人工核实/补偿记录"
        ],
        "outputs": [
          "监控记录（策略已执行+结果状态）"
        ],
        "timeout": "15s",
        "retry": "不重试",
        "exception": "记录失败 → 告警并保留各分支证据",
        "versionRef": "@self",
        "description": "汇合各结果分支，形成统一监控记录，明确区分四态。",
        "controls": [
          "smon_c_contract",
          "smon_c_states",
          "smon_c_trace_contract"
        ],
        "position": {
          "c": 3,
          "r": 3
        },
        "no": 16,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "输入输出契约门禁",
          "四态必须区分",
          "监控记录关联版本与快照"
        ],
        "precondition": "前置节点「结果未知：人工核实，禁止直接重试 / 记录成功并结束 / 进入复盘 / 生成待补数据事项 / 补偿并记录」完成后，输入：成功/复盘/待补数据/人工核实/补偿记录",
        "failureHandling": "记录失败 → 告警并保留各分支证据",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_feedback",
        "type": "end",
        "title": "更新策略反馈",
        "executor": "策略反馈服务",
        "system": "企业AI平台",
        "inputs": [
          "监控记录",
          "策略版本号"
        ],
        "outputs": [
          "策略反馈记录",
          "待优化事项"
        ],
        "timeout": "15s",
        "retry": "不重试",
        "exception": "更新失败 → 告警，不丢失监控记录",
        "versionRef": "@self",
        "description": "",
        "controls": [
          "smon_c_version",
          "smon_c_states",
          "smon_c_trace_contract"
        ],
        "position": {
          "c": 4,
          "r": 0
        },
        "no": 17,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "版本必须冻结",
          "四态必须区分",
          "监控记录关联版本与快照"
        ],
        "precondition": "前置节点「形成执行记录与复盘记录」完成后，输入：监控记录、策略版本号",
        "failureHandling": "更新失败 → 告警，不丢失监控记录",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "smon_trigger",
        "type": "capability_call",
        "title": "注册或触发执行任务",
        "executor": "自动化任务模块",
        "system": "企业AI平台",
        "inputs": [
          "策略版本、适用条件与执行参数",
          "执行前提检查结果"
        ],
        "outputs": [
          "已注册任务标识与操作号（演示模拟）"
        ],
        "timeout": "30s",
        "retry": "最多 2 次（幂等）",
        "exception": "注册/触发失败 → 明确报错并停止，不写成功状态",
        "versionRef": "@self",
        "description": "将本次策略运行注册为自动化任务（记录任务版本、操作号与幂等键）并触发执行；注册或触发失败必须明确报错并停止，不得标记为已执行或成功。",
        "controls": [
          "smon_c_trace_contract",
          "smon_c_states"
        ],
        "position": {
          "c": 1,
          "r": 4
        },
        "precondition": "策略版本与适用条件已读取，编排流程与能力可用性检查通过",
        "no": 18,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "监控记录关联版本与快照",
          "四态必须区分"
        ],
        "failureHandling": "注册/触发失败 → 明确报错并停止，不写成功状态",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 注册或触发执行任务",
          "sourceTemplate": "策略运行监控流程（旧版派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_trigger",
          "nodeType": "capability_call",
          "executor": "自动化任务模块",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_receipt",
        "type": "metric_query",
        "title": "收集业务回执",
        "executor": "业务系统 / 自动化任务回执",
        "system": "企业AI平台",
        "inputs": [
          "执行任务标识与操作号",
          "执行状态记录"
        ],
        "outputs": [
          "业务回执与核对结果（成功 / 失败 / 无反馈 / 回执丢失）"
        ],
        "timeout": "60s",
        "retry": "最多 2 次（只读）",
        "exception": "回执丢失 → 进入核查状态；无反馈 → 按结果未知处理，禁止直接重试",
        "versionRef": "@self",
        "description": "按任务操作号收集自动化任务回执与业务系统回执，核对执行状态；无反馈不等于成功，回执丢失必须进入核查状态（人工核实），不得直接补写记录或标记成功。",
        "controls": [
          "smon_c_no_feedback",
          "smon_c_receipt_lost",
          "smon_c_unknown",
          "smon_c_trace_contract"
        ],
        "position": {
          "c": 1,
          "r": 5
        },
        "precondition": "任务已触发并采集到执行状态，业务回执已收集或明确标记无反馈/回执丢失",
        "no": 19,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "无反馈不等于成功",
          "回执丢失进入核查状态",
          "结果未知禁止直接重试",
          "监控记录关联版本与快照"
        ],
        "failureHandling": "回执丢失 → 进入核查状态；无反馈 → 按结果未知处理，禁止直接重试",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略运行监控流程 · 收集业务回执",
          "sourceTemplate": "策略运行监控流程（旧版派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "smon_receipt",
          "nodeType": "metric_query",
          "executor": "业务系统 / 自动化任务回执",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "smon_action",
        "type": "branch_single",
        "title": "告警 / 暂停 / 继续",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "目标结果对照结论",
          "审计 Agent 检查结论",
          "偏差与回执核对结果"
        ],
        "outputs": [
          "继续 / 告警 / 暂停"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "无法判定 → 按告警/暂停处理并转人工确认，不得默认继续",
        "versionRef": "@self",
        "description": "依据目标结果对照与审计结论决定继续、告警或暂停：达到预期继续并记录成功；未达预期继续观察并进入复盘；重大偏差必须告警或暂停，等待业务责任人确认后再继续。",
        "controls": [
          "smon_c_major_deviation",
          "smon_c_exit",
          "smon_c_audit_no_confirm"
        ],
        "position": {
          "c": 2,
          "r": 4
        },
        "precondition": "目标结果对照完成，且审计 Agent 已给出检查结论",
        "no": 20,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "重大偏差必须告警或暂停",
          "退出条件必须停止",
          "审计不替代业务责任人确认"
        ],
        "failureHandling": "无法判定 → 按告警/暂停处理并转人工确认，不得默认继续",
        "sourceLabel": "派生自 策略运行监控流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      }
    ],
    "edges": [
      {
        "from": "smon_start",
        "to": "smon_load",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "smon_load",
        "to": "smon_data",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "smon_data",
        "to": "smon_cap",
        "label": "数据可用",
        "kind": "flow"
      },
      {
        "from": "smon_data",
        "to": "smon_data_task",
        "label": "数据不足/不可用 → 生成待补数据事项",
        "kind": "branch"
      },
      {
        "from": "smon_cap",
        "to": "smon_exception",
        "label": "能力不可用 → 异常处理",
        "kind": "exit"
      },
      {
        "from": "smon_run",
        "to": "smon_collect",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "smon_audit",
        "to": "smon_decide",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "smon_decide",
        "to": "smon_data_task",
        "label": "数据不足",
        "kind": "branch"
      },
      {
        "from": "smon_decide",
        "to": "smon_verify",
        "label": "结果未知 → 禁止直接重试",
        "kind": "branch"
      },
      {
        "from": "smon_exception",
        "to": "smon_retry",
        "label": "可重试且幂等未写入",
        "kind": "branch"
      },
      {
        "from": "smon_exception",
        "to": "smon_compensation",
        "label": "超限/不可重试 → 补偿",
        "kind": "exit"
      },
      {
        "from": "smon_retry",
        "to": "smon_run",
        "label": "受控重试（≤2 次）",
        "kind": "loop"
      },
      {
        "from": "smon_retry",
        "to": "smon_compensation",
        "label": "达到最大重试次数",
        "kind": "exit"
      },
      {
        "from": "smon_verify",
        "to": "smon_retry",
        "label": "核实为未执行，允许受控重试",
        "kind": "branch"
      },
      {
        "from": "smon_verify",
        "to": "smon_record",
        "label": "核实结果已记录",
        "kind": "branch"
      },
      {
        "from": "smon_success",
        "to": "smon_record",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "smon_review",
        "to": "smon_record",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "smon_data_task",
        "to": "smon_record",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "smon_compensation",
        "to": "smon_record",
        "label": "汇合",
        "kind": "flow"
      },
      {
        "from": "smon_record",
        "to": "smon_feedback",
        "label": "",
        "kind": "flow"
      },
      {
        "from": "smon_cap",
        "to": "smon_trigger",
        "label": "执行前提满足"
      },
      {
        "from": "smon_trigger",
        "to": "smon_run",
        "label": "任务已注册并触发"
      },
      {
        "from": "smon_collect",
        "to": "smon_receipt",
        "label": "执行状态汇入回执核对"
      },
      {
        "from": "smon_receipt",
        "to": "smon_audit",
        "label": "回执核对后提交审计"
      },
      {
        "from": "smon_decide",
        "to": "smon_action",
        "label": "对照结论"
      },
      {
        "from": "smon_action",
        "to": "smon_success",
        "label": "继续 · 达到预期"
      },
      {
        "from": "smon_action",
        "to": "smon_review",
        "label": "继续 · 未达预期（复盘）"
      },
      {
        "from": "smon_action",
        "to": "smon_exception",
        "label": "告警 / 暂停"
      }
    ],
    "controls": [
      {
        "id": "smon_c_states",
        "name": "四态必须区分",
        "level": "mandatory",
        "rule": "严格区分策略适用、策略已启用、策略已执行、策略结果达到预期，四态不得等同。"
      },
      {
        "id": "smon_c_unknown",
        "name": "结果未知禁止直接重试",
        "level": "mandatory",
        "rule": "结果未知时禁止直接重试，必须先由人工核实。"
      },
      {
        "id": "smon_c_retry",
        "name": "最大重试次数",
        "level": "mandatory",
        "rule": "最大重试次数 2 次；仅幂等且确认未写入时可重试。"
      },
      {
        "id": "smon_c_exit",
        "name": "退出条件必须停止",
        "level": "mandatory",
        "rule": "重试超限进入补偿/人工处置并停止自动流程；数据不足转待补事项。"
      },
      {
        "id": "smon_c_audit",
        "name": "审计 Agent 持续监控复核",
        "level": "mandatory",
        "rule": "审计 Agent 在策略执行后继续承担监控和复核职责。"
      },
      {
        "id": "smon_c_publish_enable",
        "name": "发布/启用/执行/达成分离",
        "level": "mandatory",
        "rule": "策略已启用不等于已执行，也不等于结果达到预期。"
      },
      {
        "id": "smon_c_version",
        "name": "版本必须冻结",
        "level": "mandatory",
        "rule": "按固定版本与适用条件读取策略，不静默切换版本。"
      },
      {
        "id": "smon_c_contract",
        "name": "输入输出契约门禁",
        "level": "mandatory",
        "rule": "关键节点缺少输入或输出契约时禁止发布。"
      },
      {
        "id": "smon_c_silent",
        "name": "禁止静默切换",
        "level": "mandatory",
        "rule": "不允许静默切换能力、版本或数据来源。"
      },
      {
        "id": "smon_c_recheck_before_retry",
        "name": "执行失败先查原结果与操作号",
        "rule": "执行失败不得直接重试，必须先检查原执行结果与操作号（幂等核对），确认未写入后才允许受控重试。",
        "level": "mandatory"
      },
      {
        "id": "smon_c_receipt_lost",
        "name": "回执丢失进入核查状态",
        "rule": "回执丢失时必须进入核查状态（人工核实），不得直接补写执行记录或标记成功。",
        "level": "mandatory"
      },
      {
        "id": "smon_c_no_feedback",
        "name": "无反馈不等于成功",
        "rule": "不得把“没有反馈”当成“执行成功”；无反馈按结果未知处理，进入人工核实。",
        "level": "mandatory"
      },
      {
        "id": "smon_c_major_deviation",
        "name": "重大偏差必须告警或暂停",
        "rule": "发现重大偏差时必须告警或暂停执行，等待业务责任人确认后再继续。",
        "level": "mandatory"
      },
      {
        "id": "smon_c_audit_no_confirm",
        "name": "审计不替代业务责任人确认",
        "rule": "审计 Agent 只负责收集、分析和提出结论，不替代业务责任人的最终确认。",
        "level": "mandatory"
      },
      {
        "id": "smon_c_trace_contract",
        "name": "监控记录关联版本与快照",
        "rule": "监控记录必须关联策略版本、流程版本、任务版本和当前数据快照。",
        "level": "mandatory"
      }
    ],
    "optionalControls": [
      {
        "id": "smon_o_trend",
        "name": "记录连续 3 期趋势",
        "rule": "监控记录附带连续 3 期结果趋势。"
      },
      {
        "id": "smon_o_alert",
        "name": "未达预期同时通知策略负责人",
        "rule": "未达预期分支触发时通知策略负责人。"
      }
    ],
    "canvas": {
      "width": 1420,
      "height": 1118,
      "nodeW": 228,
      "nodeH": 150
    },
    "layout": {
      "smon_start": {
        "x": 24,
        "y": 24
      },
      "smon_load": {
        "x": 24,
        "y": 208
      },
      "smon_data": {
        "x": 24,
        "y": 392
      },
      "smon_cap": {
        "x": 24,
        "y": 576
      },
      "smon_run": {
        "x": 310,
        "y": 24
      },
      "smon_collect": {
        "x": 310,
        "y": 208
      },
      "smon_audit": {
        "x": 310,
        "y": 392
      },
      "smon_decide": {
        "x": 310,
        "y": 576
      },
      "smon_success": {
        "x": 596,
        "y": 24
      },
      "smon_review": {
        "x": 596,
        "y": 208
      },
      "smon_data_task": {
        "x": 596,
        "y": 392
      },
      "smon_exception": {
        "x": 596,
        "y": 576
      },
      "smon_retry": {
        "x": 882,
        "y": 24
      },
      "smon_verify": {
        "x": 882,
        "y": 208
      },
      "smon_compensation": {
        "x": 882,
        "y": 392
      },
      "smon_record": {
        "x": 882,
        "y": 576
      },
      "smon_feedback": {
        "x": 1168,
        "y": 24
      },
      "smon_trigger": {
        "x": 310,
        "y": 760
      },
      "smon_receipt": {
        "x": 310,
        "y": 944
      },
      "smon_action": {
        "x": 596,
        "y": 760
      }
    },
    "counts": {
      "nodes": 20,
      "edges": 28
    }
  },
  "tpl.derive.strategy_reverse_ops": {
    "flowId": "tpl.derive.strategy_reverse_ops",
    "templateKey": "strategy_reverse",
    "name": "策略反向建设流程（运营组派生）",
    "shortName": "反向建设",
    "categoryKey": "strategy_reverse",
    "category": "策略反向建设",
    "description": "运营组派生版本：启用「建设完成后通知资产责任人复核」可选管控；用于演示“派生模板只有原作者可以继续编辑”，当前用户可查看、可选用，但不能编辑。",
    "goal": "补齐策略依赖的五类数据资产，资产可追溯、缺口透明，并返回策略继续定版或消费",
    "triggerMode": "策略共识完成后由用户发起（演示）",
    "tags": [
      "策略全生命周期",
      "资产反向建设",
      "一次性提示词文档"
    ],
    "trunk": [
      "已确认策略",
      "检查依赖资产",
      "生成缺失资产清单",
      "生成五类提示词文档",
      "用户确认清单",
      "自动建设或人工建设",
      "完整性校验",
      "返回定版或策略消费"
    ],
    "templateType": "user_derived",
    "systemPreset": false,
    "source": "用户派生",
    "owner": "策略运营组",
    "ownerLabel": "策略运营组",
    "lastModifiedBy": "策略运营组",
    "createdAt": "2026-12-22 16:00",
    "updatedAt": "2026-12-22 16:00",
    "version": "1.0",
    "status": "published",
    "publishedVersion": "1.0",
    "draftVersion": null,
    "disabledVersion": null,
    "derivedFrom": {
      "flowId": "std_strategy_reverse",
      "name": "策略反向建设流程",
      "version": "1.0"
    },
    "enabledOptionalControls": [
      "sr_o_asset_owner"
    ],
    "contract": {
      "inputs": [
        "已确认策略（共识版本，固定版本号）"
      ],
      "outputs": [
        "资产完整性校验结果",
        "五类资产建设记录与追溯链",
        "返回策略定版/消费控制"
      ]
    },
    "versions": [
      {
        "version": "1.0",
        "status": "published",
        "publishedAt": "2026-12-22 16:00",
        "note": "运营组派生发布（非当前用户作者）",
        "modifiedBy": "策略运营组",
        "enabledOptionalControls": [
          "sr_o_asset_owner"
        ]
      }
    ],
    "promptDoc": {
      "title": "分项提示词文档（一次性产物）",
      "notice": "本文档仅在本次执行（生成/运行模板）时于页面内存中生成：不写入数据库、不保存到浏览器存储；可下载保存；刷新页面或重新打开后不默认保留，重新执行模板即可再次生成。",
      "categories": [
        {
          "key": "biz_model",
          "name": "业务模型提示词",
          "target": "业务模型",
          "content": "你是制造企业业务建模助手。请基于已确认策略「{{策略名称}} v{{策略版本}}」与缺失资产「{{缺失资产}}」，给出业务模型补充建议：\n1) 业务过程、参与角色、对象关系与约束；\n2) 与策略引用字段的对应关系；\n3) 来源、版本与证据；\n4) 仅输出草稿建议，不直接覆盖已发布模型。"
        },
        {
          "key": "biz_object",
          "name": "业务对象提示词",
          "target": "业务对象",
          "content": "请基于策略「{{策略名称}} v{{策略版本}}」与缺失资产「{{缺失资产}}」，设计业务对象（字段、主键、关系、状态、校验规则）：\n1) 字段与策略输入/输出一一对应；\n2) 标注数据来源与口径；\n3) 说明与现有业务对象的复用关系；\n4) 仅输出建设建议草稿。"
        },
        {
          "key": "data_object",
          "name": "数据对象提示词",
          "target": "数据对象",
          "content": "请为缺失的数据对象「{{缺失资产}}」生成建设建议：\n1) 数据来源表/接口、字段映射与主键；\n2) 粒度、频率与时间范围；\n3) 与业务对象/指标模型的引用关系；\n4) 数据质量校验与缺口说明；\n5) 仅输出建议草稿，不写入数据库。"
        },
        {
          "key": "metric_model",
          "name": "指标模型提示词",
          "target": "指标模型",
          "content": "请为缺失的指标模型「{{缺失资产}}」生成建设建议：\n1) 指标名称、业务口径、计算公式；\n2) 维度、粒度、单位与数据来源；\n3) 与策略约束/目标阈值的对应关系；\n4) 缺失口径时明确标注待确认，不臆造；\n5) 仅输出建议草稿。"
        },
        {
          "key": "kg_prompt",
          "name": "知识图谱提示词",
          "target": "知识图谱",
          "content": "请为缺失的知识图谱部分「{{缺失资产}}」生成建设建议：\n1) 实体、关系与属性定义；\n2) 与业务对象、策略证据的关联；\n3) 每条事实的来源与证据链；\n4) 不确定事实标注待确认；\n5) 仅输出建议草稿。"
        }
      ]
    },
    "matchAttrs": null,
    "matchResults": null,
    "matchResultsNote": null,
    "feedbackSources": null,
    "states": null,
    "statesNote": null,
    "hardExits": null,
    "jumpBack": [
      {
        "toFlowId": "std_strategy_build",
        "toName": "策略生成与共建流程",
        "nodeId": "sb_finalize",
        "nodeTitle": "人工确认定版",
        "label": "资产补齐后返回策略定版"
      },
      {
        "toFlowId": "std_strategy_match",
        "toName": "策略匹配与消费流程",
        "nodeId": "sm_consume",
        "nodeTitle": "调用策略消费流程",
        "label": "资产补齐后返回策略消费"
      }
    ],
    "usageCount": 5,
    "lastRunStatus": "success",
    "runs": [
      {
        "runId": "run-sr-d4-20261223-01",
        "traceId": "tr-d4-5b7c30",
        "at": "2026-12-23 10:30",
        "trigger": "运营组策略建设",
        "version": "1.0",
        "status": "success",
        "result": "五类建议校验通过并形成可执行策略（引用固定 v1.0）",
        "duration": "16.2s（模拟）",
        "mode": "演示模拟"
      }
    ],
    "exceptions": [],
    "trace": {
      "traceId": "tr-sr-9c3a71",
      "title": "可执行策略 → 缺失资产清单、提示词文档与建设记录反向追溯",
      "summary": "从返回的策略/资产校验结果反查五类资产建设建议、用户确认记录、提示词文档生成记录与缺失资产清单。",
      "steps": [
        {
          "nodeId": "sr_return",
          "node": "返回定版或策略消费",
          "fact": "资产完整性校验通过后返回策略生成与共建定版节点",
          "evidence": "返回记录 ret-20261223-02 · 演示"
        },
        {
          "nodeId": "sr_verify",
          "node": "完整性校验",
          "fact": "五类资产中 4 类通过、1 项指标模型缺口径待补充",
          "evidence": "校验报告 chk-20261223-04"
        },
        {
          "nodeId": "sr_build_metric",
          "node": "创建或补充指标模型",
          "fact": "按指标模型提示词生成“供应商交付能力评分”草稿",
          "evidence": "建设记录 bld-20261223-metric-02 · 来源提示词文档"
        },
        {
          "nodeId": "sr_user_confirm",
          "node": "用户确认清单",
          "fact": "用户确认缺失资产清单后进入建设",
          "evidence": "确认单 CFM-SR-20261223-01"
        },
        {
          "nodeId": "sr_prompt_doc",
          "node": "生成五类提示词文档（一次性）",
          "fact": "生成 5 类分项提示词文档（一次性产物，未落库）",
          "evidence": "文档编号 pd-20261223-01（页面内存生成，可下载）"
        },
        {
          "nodeId": "sr_check_dep",
          "node": "检查策略依赖资产",
          "fact": "检查出缺失数据对象 1 项、指标模型 1 项、图谱实体 2 项",
          "evidence": "检查记录 dep-20261223-01"
        }
      ]
    },
    "defs": {
      "1.0": {
        "flowId": "std_strategy_reverse",
        "templateKey": "strategy_reverse",
        "shortName": "反向建设",
        "categoryKey": "strategy_reverse",
        "category": "策略反向建设",
        "name": "策略反向建设流程（运营组派生）",
        "purpose": "运营组派生版本：启用「建设完成后通知资产责任人复核」可选管控；用于演示“派生模板只有原作者可以继续编辑”，当前用户可查看、可选用，但不能编辑。",
        "goal": "补齐策略依赖的五类数据资产，资产可追溯、缺口透明，并返回策略继续定版或消费",
        "triggerMode": "策略共识完成后由用户发起（演示）",
        "tags": [
          "策略全生命周期",
          "资产反向建设",
          "一次性提示词文档"
        ],
        "nodes": [
          {
            "id": "sr_start",
            "type": "start",
            "title": "读取已确认策略",
            "executor": "策略负责人",
            "system": "企业AI平台",
            "inputs": [
              "已确认策略（共识版本）",
              "策略范围"
            ],
            "outputs": [
              "固定策略版本与资产依赖请求"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "策略未共识或版本不可用 → 阻断并明确报错",
            "versionRef": "@self",
            "description": "仅接收已完成用户共识的策略版本（固定版本）；未共识策略不进入反向建设流程。",
            "controls": [
              "sr_c_contract",
              "sr_c_trace_chain"
            ],
            "position": {
              "c": 0,
              "r": 0
            },
            "no": 1,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "输入输出契约门禁",
              "资产建设来源与追溯链"
            ],
            "precondition": "由用户或上游模块发起（起始节点）",
            "failureHandling": "策略未共识或版本不可用 → 阻断并明确报错",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_check_dep",
            "type": "agent",
            "title": "检查策略依赖资产",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "固定策略版本",
              "策略字段与证据需求"
            ],
            "outputs": [
              "五类资产检查结果（数据对象/业务对象/指标模型/业务模型/知识图谱）"
            ],
            "timeout": "90s",
            "retry": "最多 2 次（幂等）",
            "exception": "检查失败 → 记录原因并停止，不猜测资产是否存在",
            "versionRef": "@self",
            "description": "检查策略依赖的数据对象、业务对象、指标模型、业务模型和知识图谱，逐类给出已具备/缺失/部分缺失。",
            "controls": [
              "sr_c_trace_chain",
              "sr_c_silent"
            ],
            "position": {
              "c": 1,
              "r": 0
            },
            "no": 2,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链",
              "禁止静默切换"
            ],
            "precondition": "前置节点「读取已确认策略」完成后，输入：固定策略版本、策略字段与证据需求",
            "failureHandling": "检查失败 → 记录原因并停止，不猜测资产是否存在",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 检查策略依赖资产",
              "sourceTemplate": "策略反向建设流程（运营组派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_check_dep",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_gap_list",
            "type": "data_process",
            "title": "生成缺失资产清单",
            "executor": "资产盘点服务",
            "system": "企业AI平台",
            "inputs": [
              "五类资产检查结果"
            ],
            "outputs": [
              "缺失资产清单（数据对象/业务对象/指标模型/业务模型/知识图谱）"
            ],
            "timeout": "15s",
            "retry": "不重试",
            "exception": "清单生成失败 → 明确报错并停止",
            "versionRef": "@self",
            "description": "汇总五类检查结果，形成缺失资产清单（分类、缺口说明、影响、建议建设方式）。",
            "controls": [
              "sr_c_stop_on_gap",
              "sr_c_trace_chain"
            ],
            "position": {
              "c": 2,
              "r": 0
            },
            "no": 3,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "缺失关键资产必须停止并指出缺口",
              "资产建设来源与追溯链"
            ],
            "precondition": "前置节点「检查策略依赖资产」完成后，输入：五类资产检查结果",
            "failureHandling": "清单生成失败 → 明确报错并停止",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_gap_cond",
            "type": "condition",
            "title": "是否存在缺失资产？",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单"
            ],
            "outputs": [
              "存在缺失 / 五类均具备"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "无法判定 → 按存在缺失处理并要求人工确认",
            "versionRef": "@self",
            "description": "五类资产均已具备时跳过建设直接校验；存在缺失（含关键资产缺失）时生成提示词文档，由人工确认清单；关键缺口必须在清单中明确标出。",
            "controls": [
              "sr_c_stop_on_gap"
            ],
            "position": {
              "c": 3,
              "r": 0
            },
            "no": 4,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "缺失关键资产必须停止并指出缺口"
            ],
            "precondition": "前置节点「生成缺失资产清单」完成后，输入：缺失资产清单",
            "failureHandling": "无法判定 → 按存在缺失处理并要求人工确认",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_prompt_doc",
            "type": "agent",
            "title": "生成五类提示词文档（一次性）",
            "executor": "主 Agent",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单",
              "策略字段与证据需求"
            ],
            "outputs": [
              "分项提示词文档（5 类，一次性产物，可下载）"
            ],
            "timeout": "60s",
            "retry": "不重试",
            "exception": "生成失败 → 明确报错，不生成空白文档",
            "versionRef": "@self",
            "description": "按五类资产分别生成提示词文档（业务模型/业务对象/数据对象/指标模型/知识图谱提示词），一次性产物，可下载、不落库。",
            "controls": [
              "sr_c_prompt_once",
              "sr_c_trace_chain"
            ],
            "position": {
              "c": 4,
              "r": 0
            },
            "no": 5,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "分项提示词文档为一次性产物",
              "资产建设来源与追溯链"
            ],
            "precondition": "前置节点「是否存在缺失资产？ / 停止并明确指出缺口」完成后，输入：缺失资产清单、策略字段与证据需求",
            "failureHandling": "生成失败 → 明确报错，不生成空白文档",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 生成五类提示词文档（一次性）",
              "sourceTemplate": "策略反向建设流程（运营组派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_prompt_doc",
              "nodeType": "agent",
              "executor": "主 Agent",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_user_confirm",
            "type": "human_confirm",
            "title": "用户确认清单",
            "executor": "用户（策略负责人）",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单",
              "分项提示词文档"
            ],
            "outputs": [
              "建设清单确认记录"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "用户不确认 → 停在清单阶段，不做任何建设",
            "versionRef": "@self",
            "description": "用户查看缺失资产清单与分项提示词文档后确认是否开始建设；未确认不得进入建设。",
            "controls": [
              "sr_c_confirm_before_build"
            ],
            "position": {
              "c": 5,
              "r": 0
            },
            "exitCondition": "用户未确认建设清单 → 不得开始建设",
            "no": 6,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "用户未确认建设清单不得开始建设",
              "人工确认节点"
            ],
            "precondition": "前置节点「生成五类提示词文档（一次性）」完成后，输入：缺失资产清单、分项提示词文档",
            "failureHandling": "用户不确认 → 停在清单阶段，不做任何建设",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_mode",
            "type": "branch_single",
            "title": "自动建设或人工建设",
            "executor": "用户（策略负责人）",
            "system": "企业AI平台",
            "inputs": [
              "建设清单确认记录",
              "分项提示词文档"
            ],
            "outputs": [
              "建设方式（自动建设 / 人工建设）"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "未选择 → 保持等待，不默认自动建设",
            "versionRef": "@self",
            "description": "用户选择建设方式：自动建设（按五类提示词由 Agent 生成建议草稿）或人工建设（下载提示词文档线下完成后回填）。",
            "controls": [
              "sr_c_silent"
            ],
            "position": {
              "c": 6,
              "r": 0
            },
            "no": 7,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "禁止静默切换",
              "人工确认节点"
            ],
            "precondition": "前置节点「用户确认清单」完成后，输入：建设清单确认记录、分项提示词文档",
            "failureHandling": "未选择 → 保持等待，不默认自动建设",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_build_model",
            "type": "agent",
            "title": "创建或补充业务模型",
            "executor": "主 Agent（自动建设）",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单（业务模型）",
              "业务模型提示词"
            ],
            "outputs": [
              "业务模型建设结果（草稿）"
            ],
            "timeout": "120s",
            "retry": "最多 2 次",
            "exception": "建设失败 → 标记失败并列出失败项，不写成功",
            "versionRef": "@self",
            "description": "按「业务模型提示词」生成或补充业务模型建议草稿，记录来源与追溯链。",
            "controls": [
              "sr_c_trace_chain",
              "sr_c_silent",
              "sr_c_no_fake_success"
            ],
            "position": {
              "c": 7,
              "r": 0
            },
            "no": 8,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链",
              "禁止静默切换",
              "自动建设失败不得伪装成功"
            ],
            "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（业务模型）、业务模型提示词",
            "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 创建或补充业务模型",
              "sourceTemplate": "策略反向建设流程（运营组派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_build_model",
              "nodeType": "agent",
              "executor": "主 Agent（自动建设）",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_build_data",
            "type": "agent",
            "title": "创建或补充数据对象",
            "executor": "主 Agent（自动建设）",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单（数据对象）",
              "数据对象提示词"
            ],
            "outputs": [
              "数据对象建设结果（草稿）"
            ],
            "timeout": "120s",
            "retry": "最多 2 次",
            "exception": "建设失败 → 标记失败并列出失败项，不写成功",
            "versionRef": "@self",
            "description": "按「数据对象提示词」生成或补充数据对象建议草稿，记录来源与追溯链。",
            "controls": [
              "sr_c_trace_chain",
              "sr_c_silent",
              "sr_c_no_fake_success"
            ],
            "position": {
              "c": 7,
              "r": 1
            },
            "no": 9,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链",
              "禁止静默切换",
              "自动建设失败不得伪装成功"
            ],
            "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（数据对象）、数据对象提示词",
            "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 创建或补充数据对象",
              "sourceTemplate": "策略反向建设流程（运营组派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_build_data",
              "nodeType": "agent",
              "executor": "主 Agent（自动建设）",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_build_metric",
            "type": "agent",
            "title": "创建或补充指标模型",
            "executor": "主 Agent（自动建设）",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单（指标模型）",
              "指标模型提示词"
            ],
            "outputs": [
              "指标模型建设结果（草稿）"
            ],
            "timeout": "120s",
            "retry": "最多 2 次",
            "exception": "建设失败 → 标记失败并列出失败项，不写成功",
            "versionRef": "@self",
            "description": "按「指标模型提示词」生成或补充指标模型建议草稿（口径、维度、公式），记录来源与追溯链。",
            "controls": [
              "sr_c_trace_chain",
              "sr_c_silent",
              "sr_c_no_fake_success"
            ],
            "position": {
              "c": 7,
              "r": 2
            },
            "no": 10,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链",
              "禁止静默切换",
              "自动建设失败不得伪装成功"
            ],
            "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（指标模型）、指标模型提示词",
            "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 创建或补充指标模型",
              "sourceTemplate": "策略反向建设流程（运营组派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_build_metric",
              "nodeType": "agent",
              "executor": "主 Agent（自动建设）",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_build_kg",
            "type": "agent",
            "title": "创建或补充知识图谱",
            "executor": "主 Agent（自动建设）",
            "system": "企业AI平台",
            "inputs": [
              "缺失资产清单（知识图谱）",
              "知识图谱提示词"
            ],
            "outputs": [
              "知识图谱建设结果（草稿）"
            ],
            "timeout": "120s",
            "retry": "最多 2 次",
            "exception": "建设失败 → 标记失败并列出失败项，不写成功",
            "versionRef": "@self",
            "description": "按「知识图谱提示词」生成或补充实体、关系与证据建议草稿，记录来源与追溯链。",
            "controls": [
              "sr_c_trace_chain",
              "sr_c_silent",
              "sr_c_no_fake_success"
            ],
            "position": {
              "c": 7,
              "r": 3
            },
            "no": 11,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链",
              "禁止静默切换",
              "自动建设失败不得伪装成功"
            ],
            "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（知识图谱）、知识图谱提示词",
            "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 创建或补充知识图谱",
              "sourceTemplate": "策略反向建设流程（运营组派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_build_kg",
              "nodeType": "agent",
              "executor": "主 Agent（自动建设）",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_manual_guide",
            "type": "human_task",
            "title": "人工建设指引",
            "executor": "用户 / 资产责任人",
            "system": "企业AI平台",
            "inputs": [
              "建设清单确认记录",
              "分项提示词文档"
            ],
            "outputs": [
              "人工建设结果与回填记录"
            ],
            "timeout": "人工处理（不计超时）",
            "retry": "不重试",
            "exception": "人工未完成 → 保持待处理，不视为已完成",
            "versionRef": "@self",
            "description": "人工方式：下载五类提示词文档，线下完成后回填资产；自动建设失败时也转此节点人工核实与补建。",
            "controls": [
              "sr_c_trace_chain"
            ],
            "position": {
              "c": 7,
              "r": 4
            },
            "no": 12,
            "humanConfirm": true,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链",
              "人工确认节点"
            ],
            "precondition": "前置节点「自动建设或人工建设 / 自动建设失败处理（不伪装成功）」完成后，输入：建设清单确认记录、分项提示词文档",
            "failureHandling": "人工未完成 → 保持待处理，不视为已完成",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 人工建设指引",
              "sourceTemplate": "策略反向建设流程（运营组派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_manual_guide",
              "nodeType": "human_task",
              "executor": "用户 / 资产责任人",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_build_join",
            "type": "join",
            "title": "汇合建设结果",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "四类自动建设结果",
              "人工建设结果"
            ],
            "outputs": [
              "建设结果汇总"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "汇合缺失 → 记录缺口并转校验",
            "versionRef": "@self",
            "description": "汇合自动建设四类结果与人工建设结果，统一进入校验。",
            "controls": [
              "sr_c_contract"
            ],
            "position": {
              "c": 8,
              "r": 2
            },
            "no": 13,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "输入输出契约门禁"
            ],
            "precondition": "前置节点「创建或补充业务模型 / 创建或补充数据对象 / 创建或补充指标模型 / 创建或补充知识图谱 / 人工建设指引」完成后，输入：四类自动建设结果、人工建设结果",
            "failureHandling": "汇合缺失 → 记录缺口并转校验",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_check_result",
            "type": "condition",
            "title": "自动建设结果是否全部成功？",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "建设结果汇总"
            ],
            "outputs": [
              "全部成功 / 存在失败项"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "无法判定 → 按存在失败项处理",
            "versionRef": "@self",
            "description": "校验自动建设返回状态；存在失败项时不进入资产完整性校验，转入失败处理。",
            "controls": [
              "sr_c_no_fake_success"
            ],
            "position": {
              "c": 8,
              "r": 1
            },
            "no": 14,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "自动建设失败不得伪装成功"
            ],
            "precondition": "前置节点「汇合建设结果」完成后，输入：建设结果汇总",
            "failureHandling": "无法判定 → 按存在失败项处理",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_build_fail",
            "type": "exception",
            "title": "自动建设失败处理（不伪装成功）",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "失败项列表与原因"
            ],
            "outputs": [
              "失败记录与人工处理指引"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "失败信息缺失 → 标记结果未知并告警",
            "versionRef": "@self",
            "description": "明确列出失败项与原因，转人工核实与补建；不得写成功，不得静默跳过。",
            "controls": [
              "sr_c_no_fake_success",
              "sr_c_trace_chain"
            ],
            "position": {
              "c": 9,
              "r": 3
            },
            "exitCondition": "自动建设失败 → 不写成功、不进入校验通过，转人工核实",
            "no": 15,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "自动建设失败不得伪装成功",
              "资产建设来源与追溯链",
              "失败处理节点"
            ],
            "precondition": "前置节点「自动建设结果是否全部成功？」完成后，输入：失败项列表与原因",
            "failureHandling": "失败信息缺失 → 标记结果未知并告警",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_verify",
            "type": "agent",
            "title": "完整性校验",
            "executor": "资产校验服务",
            "system": "企业AI平台",
            "inputs": [
              "建设结果汇总",
              "策略字段与证据需求"
            ],
            "outputs": [
              "资产完整性校验结果（通过/缺口明细）"
            ],
            "timeout": "60s",
            "retry": "不重试",
            "exception": "校验失败 → 明确报错并停止，不默认通过",
            "versionRef": "@self",
            "description": "校验五类资产是否满足策略字段、证据与口径要求，输出通过/不通过与缺口明细。",
            "controls": [
              "sr_c_trace_chain"
            ],
            "position": {
              "c": 10,
              "r": 1
            },
            "no": 16,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "资产建设来源与追溯链"
            ],
            "precondition": "前置节点「是否存在缺失资产？ / 自动建设结果是否全部成功？」完成后，输入：建设结果汇总、策略字段与证据需求",
            "failureHandling": "校验失败 → 明确报错并停止，不默认通过",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": {
              "taskName": "策略反向建设流程 · 完整性校验",
              "sourceTemplate": "策略反向建设流程（运营组派生）",
              "flowVersion": "1.0",
              "triggerMode": "流程节点触发（演示）",
              "nodeId": "sr_verify",
              "nodeType": "agent",
              "executor": "资产校验服务",
              "status": "待注册（演示模拟）"
            }
          },
          {
            "id": "sr_verify_cond",
            "type": "condition",
            "title": "资产完整性是否通过？",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "资产完整性校验结果"
            ],
            "outputs": [
              "通过 / 不通过（缺口明细）"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "无法判定 → 按不通过处理",
            "versionRef": "@self",
            "description": "通过则返回策略继续定版或消费；不通过则停止并明确指出缺口，补齐后重新生成清单与提示词。",
            "controls": [
              "sr_c_stop_on_gap"
            ],
            "position": {
              "c": 11,
              "r": 1
            },
            "no": 17,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "缺失关键资产必须停止并指出缺口"
            ],
            "precondition": "前置节点「完整性校验」完成后，输入：资产完整性校验结果",
            "failureHandling": "无法判定 → 按不通过处理",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_gap_stop",
            "type": "exception",
            "title": "停止并明确指出缺口",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "缺口明细"
            ],
            "outputs": [
              "缺口停止记录"
            ],
            "timeout": "30s",
            "retry": "不重试",
            "exception": "缺口缺失 → 记录结果未知并告警转人工",
            "versionRef": "@self",
            "description": "资产完整性不通过（含缺失关键资产）时停止自动推进，明确列出缺口；补齐后回到提示词文档与确认。",
            "controls": [
              "sr_c_stop_on_gap"
            ],
            "position": {
              "c": 12,
              "r": 0
            },
            "exitCondition": "资产完整性不通过 / 缺失关键资产 → 停止自动推进并明确指出缺口",
            "no": 18,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "缺失关键资产必须停止并指出缺口",
              "失败处理节点"
            ],
            "precondition": "前置节点「资产完整性是否通过？」完成后，输入：缺口明细",
            "failureHandling": "缺口缺失 → 记录结果未知并告警转人工",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          },
          {
            "id": "sr_return",
            "type": "end",
            "title": "返回定版或策略消费",
            "executor": "编排引擎",
            "system": "企业AI平台",
            "inputs": [
              "资产完整性校验通过记录"
            ],
            "outputs": [
              "返回控制（跳回目标流程与节点）"
            ],
            "timeout": "10s",
            "retry": "不重试",
            "exception": "返回目标不可用 → 明确报错并保留来源记录",
            "versionRef": "@self",
            "description": "资产完整后回到策略生成与共建（定版）或策略匹配与消费，不在此流程内直接发布策略。",
            "controls": [
              "sr_c_confirm_before_build"
            ],
            "position": {
              "c": 12,
              "r": 1
            },
            "no": 19,
            "humanConfirm": false,
            "mandatory": true,
            "mandatoryReason": [
              "用户未确认建设清单不得开始建设"
            ],
            "precondition": "前置节点「资产完整性是否通过？」完成后，输入：资产完整性校验通过记录",
            "failureHandling": "返回目标不可用 → 明确报错并保留来源记录",
            "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
            "versionLabel": "v1.0",
            "taskDef": null
          }
        ],
        "edges": [
          {
            "from": "sr_start",
            "to": "sr_check_dep"
          },
          {
            "from": "sr_check_dep",
            "to": "sr_gap_list"
          },
          {
            "from": "sr_gap_list",
            "to": "sr_gap_cond"
          },
          {
            "from": "sr_gap_cond",
            "to": "sr_prompt_doc",
            "label": "存在缺失"
          },
          {
            "from": "sr_gap_cond",
            "to": "sr_verify",
            "label": "五类均具备"
          },
          {
            "from": "sr_prompt_doc",
            "to": "sr_user_confirm"
          },
          {
            "from": "sr_user_confirm",
            "to": "sr_mode",
            "label": "确认建设清单"
          },
          {
            "from": "sr_mode",
            "to": "sr_build_model",
            "label": "自动建设"
          },
          {
            "from": "sr_mode",
            "to": "sr_build_data",
            "label": "自动建设"
          },
          {
            "from": "sr_mode",
            "to": "sr_build_metric",
            "label": "自动建设"
          },
          {
            "from": "sr_mode",
            "to": "sr_build_kg",
            "label": "自动建设"
          },
          {
            "from": "sr_mode",
            "to": "sr_manual_guide",
            "label": "人工建设"
          },
          {
            "from": "sr_build_model",
            "to": "sr_build_join"
          },
          {
            "from": "sr_build_data",
            "to": "sr_build_join"
          },
          {
            "from": "sr_build_metric",
            "to": "sr_build_join"
          },
          {
            "from": "sr_build_kg",
            "to": "sr_build_join"
          },
          {
            "from": "sr_manual_guide",
            "to": "sr_build_join",
            "label": "人工回填"
          },
          {
            "from": "sr_build_join",
            "to": "sr_check_result"
          },
          {
            "from": "sr_check_result",
            "to": "sr_verify",
            "label": "全部成功"
          },
          {
            "from": "sr_check_result",
            "to": "sr_build_fail",
            "label": "存在失败项"
          },
          {
            "from": "sr_build_fail",
            "to": "sr_manual_guide",
            "label": "转人工核实与补建"
          },
          {
            "from": "sr_verify",
            "to": "sr_verify_cond"
          },
          {
            "from": "sr_verify_cond",
            "to": "sr_return",
            "label": "通过"
          },
          {
            "from": "sr_verify_cond",
            "to": "sr_gap_stop",
            "label": "不通过"
          },
          {
            "from": "sr_gap_stop",
            "to": "sr_prompt_doc",
            "label": "补齐后重新生成清单与提示词"
          }
        ],
        "controls": [
          {
            "id": "sr_c_confirm_before_build",
            "name": "用户未确认建设清单不得开始建设",
            "rule": "用户确认建设清单前，不得开始任何自动或人工建设动作。",
            "level": "mandatory"
          },
          {
            "id": "sr_c_stop_on_gap",
            "name": "缺失关键资产必须停止并指出缺口",
            "rule": "缺失关键资产时必须停止自动推进，并明确指出缺口类型、资产与缺少的条件。",
            "level": "mandatory"
          },
          {
            "id": "sr_c_no_fake_success",
            "name": "自动建设失败不得伪装成功",
            "rule": "自动建设失败必须标记失败并列出失败项，转入人工核实，不得写成功状态。",
            "level": "mandatory"
          },
          {
            "id": "sr_c_trace_chain",
            "name": "资产建设来源与追溯链",
            "rule": "每类资产的创建/补充必须按步骤记录来源、操作、版本、追溯链（关联策略版本与确认记录）。",
            "level": "mandatory"
          },
          {
            "id": "sr_c_prompt_once",
            "name": "分项提示词文档为一次性产物",
            "rule": "提示词文档不写入数据库、不落浏览器存储；可下载保存；刷新或重新登录后不默认保留，重新执行可再次生成。",
            "level": "mandatory"
          },
          {
            "id": "sr_c_silent",
            "name": "禁止静默切换",
            "rule": "不允许静默切换资产来源、版本或建设方式；不可用必须明确报错。",
            "level": "mandatory"
          },
          {
            "id": "sr_c_contract",
            "name": "输入输出契约门禁",
            "rule": "关键节点缺少输入或输出契约时禁止发布。",
            "level": "mandatory"
          }
        ],
        "optionalControls": [
          {
            "id": "sr_o_cross_review",
            "name": "五类建设建议交叉复核",
            "rule": "五类建设建议两两交叉复核后再汇合校验。",
            "level": "optional"
          },
          {
            "id": "sr_o_priority",
            "name": "缺失资产自动标注优先级",
            "rule": "按策略关键程度自动为缺失资产清单标注 P0/P1/P2。",
            "level": "optional"
          },
          {
            "id": "sr_o_asset_owner",
            "name": "建设完成后通知资产责任人复核",
            "rule": "自动建设完成后通知对应资产责任人复核并留痕。",
            "level": "optional"
          }
        ],
        "contract": {
          "inputs": [
            "已确认策略（共识版本，固定版本号）"
          ],
          "outputs": [
            "资产完整性校验结果",
            "五类资产建设记录与追溯链",
            "返回策略定版/消费控制"
          ]
        },
        "promptDoc": {
          "title": "分项提示词文档（一次性产物）",
          "notice": "本文档仅在本次执行（生成/运行模板）时于页面内存中生成：不写入数据库、不保存到浏览器存储；可下载保存；刷新页面或重新打开后不默认保留，重新执行模板即可再次生成。",
          "categories": [
            {
              "key": "biz_model",
              "name": "业务模型提示词",
              "target": "业务模型",
              "content": "你是制造企业业务建模助手。请基于已确认策略「{{策略名称}} v{{策略版本}}」与缺失资产「{{缺失资产}}」，给出业务模型补充建议：\n1) 业务过程、参与角色、对象关系与约束；\n2) 与策略引用字段的对应关系；\n3) 来源、版本与证据；\n4) 仅输出草稿建议，不直接覆盖已发布模型。"
            },
            {
              "key": "biz_object",
              "name": "业务对象提示词",
              "target": "业务对象",
              "content": "请基于策略「{{策略名称}} v{{策略版本}}」与缺失资产「{{缺失资产}}」，设计业务对象（字段、主键、关系、状态、校验规则）：\n1) 字段与策略输入/输出一一对应；\n2) 标注数据来源与口径；\n3) 说明与现有业务对象的复用关系；\n4) 仅输出建设建议草稿。"
            },
            {
              "key": "data_object",
              "name": "数据对象提示词",
              "target": "数据对象",
              "content": "请为缺失的数据对象「{{缺失资产}}」生成建设建议：\n1) 数据来源表/接口、字段映射与主键；\n2) 粒度、频率与时间范围；\n3) 与业务对象/指标模型的引用关系；\n4) 数据质量校验与缺口说明；\n5) 仅输出建议草稿，不写入数据库。"
            },
            {
              "key": "metric_model",
              "name": "指标模型提示词",
              "target": "指标模型",
              "content": "请为缺失的指标模型「{{缺失资产}}」生成建设建议：\n1) 指标名称、业务口径、计算公式；\n2) 维度、粒度、单位与数据来源；\n3) 与策略约束/目标阈值的对应关系；\n4) 缺失口径时明确标注待确认，不臆造；\n5) 仅输出建议草稿。"
            },
            {
              "key": "kg_prompt",
              "name": "知识图谱提示词",
              "target": "知识图谱",
              "content": "请为缺失的知识图谱部分「{{缺失资产}}」生成建设建议：\n1) 实体、关系与属性定义；\n2) 与业务对象、策略证据的关联；\n3) 每条事实的来源与证据链；\n4) 不确定事实标注待确认；\n5) 仅输出建议草稿。"
            }
          ]
        },
        "jumpBack": [
          {
            "toFlowId": "std_strategy_build",
            "toName": "策略生成与共建流程",
            "nodeId": "sb_finalize",
            "nodeTitle": "人工确认定版",
            "label": "资产补齐后返回策略定版"
          },
          {
            "toFlowId": "std_strategy_match",
            "toName": "策略匹配与消费流程",
            "nodeId": "sm_consume",
            "nodeTitle": "调用策略消费流程",
            "label": "资产补齐后返回策略消费"
          }
        ],
        "runs": [
          {
            "runId": "run-sr-20261223-01",
            "traceId": "tr-sr-9c3a71",
            "at": "2026-12-23 17:30",
            "trigger": "策略负责人发起（策略共识后）",
            "version": "1.0",
            "status": "warning",
            "result": "生成缺失资产清单与 5 类分项提示词文档；用户确认后人工建设 4 类、指标模型缺 1 项口径，校验未通过已停止并指出缺口",
            "duration": "12.6s（模拟）",
            "mode": "演示模拟"
          },
          {
            "runId": "run-sr-20261222-02",
            "traceId": "tr-sr-4b2e10",
            "at": "2026-12-22 11:05",
            "trigger": "策略负责人发起（策略共识后）",
            "version": "1.0",
            "status": "success",
            "result": "用户确认清单后自动建设四类资产，校验通过并返回策略继续定版",
            "duration": "18.3s（模拟）",
            "mode": "演示模拟"
          }
        ],
        "exceptions": [
          {
            "at": "2026-12-23 17:30",
            "nodeId": "sr_verify_cond",
            "node": "资产完整性是否通过？",
            "code": "ASSET_CONTRACT_MISSING",
            "desc": "“供应商交付能力评分”指标模型缺少权重口径，资产完整性校验不通过",
            "exitCondition": "资产完整性不通过 → 停止并明确指出缺口",
            "handling": "停止并列出缺口清单，回到提示词文档与确认后补齐",
            "status": "待修订"
          },
          {
            "at": "2026-12-22 15:10",
            "nodeId": "sr_build_fail",
            "node": "自动建设失败处理（不伪装成功）",
            "code": "AUTO_BUILD_FAILED",
            "desc": "知识图谱实体去重冲突，自动建设失败 1 项",
            "exitCondition": "自动建设失败 → 不写成功，转人工核实",
            "handling": "标记失败并列出失败项，转人工建设指引补建",
            "status": "已转人工"
          }
        ],
        "trace": {
          "traceId": "tr-sr-9c3a71",
          "title": "可执行策略 → 缺失资产清单、提示词文档与建设记录反向追溯",
          "summary": "从返回的策略/资产校验结果反查五类资产建设建议、用户确认记录、提示词文档生成记录与缺失资产清单。",
          "steps": [
            {
              "nodeId": "sr_return",
              "node": "返回定版或策略消费",
              "fact": "资产完整性校验通过后返回策略生成与共建定版节点",
              "evidence": "返回记录 ret-20261223-02 · 演示"
            },
            {
              "nodeId": "sr_verify",
              "node": "完整性校验",
              "fact": "五类资产中 4 类通过、1 项指标模型缺口径待补充",
              "evidence": "校验报告 chk-20261223-04"
            },
            {
              "nodeId": "sr_build_metric",
              "node": "创建或补充指标模型",
              "fact": "按指标模型提示词生成“供应商交付能力评分”草稿",
              "evidence": "建设记录 bld-20261223-metric-02 · 来源提示词文档"
            },
            {
              "nodeId": "sr_user_confirm",
              "node": "用户确认清单",
              "fact": "用户确认缺失资产清单后进入建设",
              "evidence": "确认单 CFM-SR-20261223-01"
            },
            {
              "nodeId": "sr_prompt_doc",
              "node": "生成五类提示词文档（一次性）",
              "fact": "生成 5 类分项提示词文档（一次性产物，未落库）",
              "evidence": "文档编号 pd-20261223-01（页面内存生成，可下载）"
            },
            {
              "nodeId": "sr_check_dep",
              "node": "检查策略依赖资产",
              "fact": "检查出缺失数据对象 1 项、指标模型 1 项、图谱实体 2 项",
              "evidence": "检查记录 dep-20261223-01"
            }
          ]
        },
        "usageCount": 19,
        "lastRunStatus": "warning",
        "trunk": [
          "已确认策略",
          "检查依赖资产",
          "生成缺失资产清单",
          "生成五类提示词文档",
          "用户确认清单",
          "自动建设或人工建设",
          "完整性校验",
          "返回定版或策略消费"
        ],
        "version": "1.0",
        "layout": {
          "sr_start": {
            "x": 24,
            "y": 24
          },
          "sr_check_dep": {
            "x": 310,
            "y": 24
          },
          "sr_gap_list": {
            "x": 596,
            "y": 24
          },
          "sr_gap_cond": {
            "x": 882,
            "y": 24
          },
          "sr_prompt_doc": {
            "x": 1168,
            "y": 24
          },
          "sr_user_confirm": {
            "x": 1454,
            "y": 24
          },
          "sr_mode": {
            "x": 1740,
            "y": 24
          },
          "sr_build_model": {
            "x": 2026,
            "y": 24
          },
          "sr_build_data": {
            "x": 2026,
            "y": 208
          },
          "sr_build_metric": {
            "x": 2026,
            "y": 392
          },
          "sr_build_kg": {
            "x": 2026,
            "y": 576
          },
          "sr_manual_guide": {
            "x": 2026,
            "y": 760
          },
          "sr_build_join": {
            "x": 2312,
            "y": 392
          },
          "sr_check_result": {
            "x": 2312,
            "y": 208
          },
          "sr_build_fail": {
            "x": 2598,
            "y": 576
          },
          "sr_verify": {
            "x": 2884,
            "y": 208
          },
          "sr_verify_cond": {
            "x": 3170,
            "y": 208
          },
          "sr_gap_stop": {
            "x": 3456,
            "y": 24
          },
          "sr_return": {
            "x": 3456,
            "y": 208
          }
        },
        "canvas": {
          "width": 3708,
          "height": 934,
          "nodeW": 228,
          "nodeH": 150
        },
        "counts": {
          "nodes": 19,
          "edges": 25
        },
        "templateType": "user_derived",
        "derivedFrom": {
          "flowId": "std_strategy_reverse",
          "name": "策略反向建设流程",
          "version": "1.0"
        },
        "enabledOptionalControls": [
          "sr_o_asset_owner"
        ],
        "versions": [
          {
            "version": "1.0",
            "status": "published",
            "publishedAt": "2026-12-22 16:00",
            "note": "运营组派生发布（非当前用户作者）",
            "modifiedBy": "策略运营组",
            "enabledOptionalControls": [
              "sr_o_asset_owner"
            ]
          }
        ]
      }
    },
    "nodes": [
      {
        "id": "sr_start",
        "type": "start",
        "title": "读取已确认策略",
        "executor": "策略负责人",
        "system": "企业AI平台",
        "inputs": [
          "已确认策略（共识版本）",
          "策略范围"
        ],
        "outputs": [
          "固定策略版本与资产依赖请求"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "策略未共识或版本不可用 → 阻断并明确报错",
        "versionRef": "@self",
        "description": "仅接收已完成用户共识的策略版本（固定版本）；未共识策略不进入反向建设流程。",
        "controls": [
          "sr_c_contract",
          "sr_c_trace_chain"
        ],
        "position": {
          "c": 0,
          "r": 0
        },
        "no": 1,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "输入输出契约门禁",
          "资产建设来源与追溯链"
        ],
        "precondition": "由用户或上游模块发起（起始节点）",
        "failureHandling": "策略未共识或版本不可用 → 阻断并明确报错",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_check_dep",
        "type": "agent",
        "title": "检查策略依赖资产",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "固定策略版本",
          "策略字段与证据需求"
        ],
        "outputs": [
          "五类资产检查结果（数据对象/业务对象/指标模型/业务模型/知识图谱）"
        ],
        "timeout": "90s",
        "retry": "最多 2 次（幂等）",
        "exception": "检查失败 → 记录原因并停止，不猜测资产是否存在",
        "versionRef": "@self",
        "description": "检查策略依赖的数据对象、业务对象、指标模型、业务模型和知识图谱，逐类给出已具备/缺失/部分缺失。",
        "controls": [
          "sr_c_trace_chain",
          "sr_c_silent"
        ],
        "position": {
          "c": 1,
          "r": 0
        },
        "no": 2,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链",
          "禁止静默切换"
        ],
        "precondition": "前置节点「读取已确认策略」完成后，输入：固定策略版本、策略字段与证据需求",
        "failureHandling": "检查失败 → 记录原因并停止，不猜测资产是否存在",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 检查策略依赖资产",
          "sourceTemplate": "策略反向建设流程（运营组派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_check_dep",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_gap_list",
        "type": "data_process",
        "title": "生成缺失资产清单",
        "executor": "资产盘点服务",
        "system": "企业AI平台",
        "inputs": [
          "五类资产检查结果"
        ],
        "outputs": [
          "缺失资产清单（数据对象/业务对象/指标模型/业务模型/知识图谱）"
        ],
        "timeout": "15s",
        "retry": "不重试",
        "exception": "清单生成失败 → 明确报错并停止",
        "versionRef": "@self",
        "description": "汇总五类检查结果，形成缺失资产清单（分类、缺口说明、影响、建议建设方式）。",
        "controls": [
          "sr_c_stop_on_gap",
          "sr_c_trace_chain"
        ],
        "position": {
          "c": 2,
          "r": 0
        },
        "no": 3,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "缺失关键资产必须停止并指出缺口",
          "资产建设来源与追溯链"
        ],
        "precondition": "前置节点「检查策略依赖资产」完成后，输入：五类资产检查结果",
        "failureHandling": "清单生成失败 → 明确报错并停止",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_gap_cond",
        "type": "condition",
        "title": "是否存在缺失资产？",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单"
        ],
        "outputs": [
          "存在缺失 / 五类均具备"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "无法判定 → 按存在缺失处理并要求人工确认",
        "versionRef": "@self",
        "description": "五类资产均已具备时跳过建设直接校验；存在缺失（含关键资产缺失）时生成提示词文档，由人工确认清单；关键缺口必须在清单中明确标出。",
        "controls": [
          "sr_c_stop_on_gap"
        ],
        "position": {
          "c": 3,
          "r": 0
        },
        "no": 4,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "缺失关键资产必须停止并指出缺口"
        ],
        "precondition": "前置节点「生成缺失资产清单」完成后，输入：缺失资产清单",
        "failureHandling": "无法判定 → 按存在缺失处理并要求人工确认",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_prompt_doc",
        "type": "agent",
        "title": "生成五类提示词文档（一次性）",
        "executor": "主 Agent",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单",
          "策略字段与证据需求"
        ],
        "outputs": [
          "分项提示词文档（5 类，一次性产物，可下载）"
        ],
        "timeout": "60s",
        "retry": "不重试",
        "exception": "生成失败 → 明确报错，不生成空白文档",
        "versionRef": "@self",
        "description": "按五类资产分别生成提示词文档（业务模型/业务对象/数据对象/指标模型/知识图谱提示词），一次性产物，可下载、不落库。",
        "controls": [
          "sr_c_prompt_once",
          "sr_c_trace_chain"
        ],
        "position": {
          "c": 4,
          "r": 0
        },
        "no": 5,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "分项提示词文档为一次性产物",
          "资产建设来源与追溯链"
        ],
        "precondition": "前置节点「是否存在缺失资产？ / 停止并明确指出缺口」完成后，输入：缺失资产清单、策略字段与证据需求",
        "failureHandling": "生成失败 → 明确报错，不生成空白文档",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 生成五类提示词文档（一次性）",
          "sourceTemplate": "策略反向建设流程（运营组派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_prompt_doc",
          "nodeType": "agent",
          "executor": "主 Agent",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_user_confirm",
        "type": "human_confirm",
        "title": "用户确认清单",
        "executor": "用户（策略负责人）",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单",
          "分项提示词文档"
        ],
        "outputs": [
          "建设清单确认记录"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "用户不确认 → 停在清单阶段，不做任何建设",
        "versionRef": "@self",
        "description": "用户查看缺失资产清单与分项提示词文档后确认是否开始建设；未确认不得进入建设。",
        "controls": [
          "sr_c_confirm_before_build"
        ],
        "position": {
          "c": 5,
          "r": 0
        },
        "exitCondition": "用户未确认建设清单 → 不得开始建设",
        "no": 6,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "用户未确认建设清单不得开始建设",
          "人工确认节点"
        ],
        "precondition": "前置节点「生成五类提示词文档（一次性）」完成后，输入：缺失资产清单、分项提示词文档",
        "failureHandling": "用户不确认 → 停在清单阶段，不做任何建设",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_mode",
        "type": "branch_single",
        "title": "自动建设或人工建设",
        "executor": "用户（策略负责人）",
        "system": "企业AI平台",
        "inputs": [
          "建设清单确认记录",
          "分项提示词文档"
        ],
        "outputs": [
          "建设方式（自动建设 / 人工建设）"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "未选择 → 保持等待，不默认自动建设",
        "versionRef": "@self",
        "description": "用户选择建设方式：自动建设（按五类提示词由 Agent 生成建议草稿）或人工建设（下载提示词文档线下完成后回填）。",
        "controls": [
          "sr_c_silent"
        ],
        "position": {
          "c": 6,
          "r": 0
        },
        "no": 7,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "禁止静默切换",
          "人工确认节点"
        ],
        "precondition": "前置节点「用户确认清单」完成后，输入：建设清单确认记录、分项提示词文档",
        "failureHandling": "未选择 → 保持等待，不默认自动建设",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_build_model",
        "type": "agent",
        "title": "创建或补充业务模型",
        "executor": "主 Agent（自动建设）",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单（业务模型）",
          "业务模型提示词"
        ],
        "outputs": [
          "业务模型建设结果（草稿）"
        ],
        "timeout": "120s",
        "retry": "最多 2 次",
        "exception": "建设失败 → 标记失败并列出失败项，不写成功",
        "versionRef": "@self",
        "description": "按「业务模型提示词」生成或补充业务模型建议草稿，记录来源与追溯链。",
        "controls": [
          "sr_c_trace_chain",
          "sr_c_silent",
          "sr_c_no_fake_success"
        ],
        "position": {
          "c": 7,
          "r": 0
        },
        "no": 8,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链",
          "禁止静默切换",
          "自动建设失败不得伪装成功"
        ],
        "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（业务模型）、业务模型提示词",
        "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 创建或补充业务模型",
          "sourceTemplate": "策略反向建设流程（运营组派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_build_model",
          "nodeType": "agent",
          "executor": "主 Agent（自动建设）",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_build_data",
        "type": "agent",
        "title": "创建或补充数据对象",
        "executor": "主 Agent（自动建设）",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单（数据对象）",
          "数据对象提示词"
        ],
        "outputs": [
          "数据对象建设结果（草稿）"
        ],
        "timeout": "120s",
        "retry": "最多 2 次",
        "exception": "建设失败 → 标记失败并列出失败项，不写成功",
        "versionRef": "@self",
        "description": "按「数据对象提示词」生成或补充数据对象建议草稿，记录来源与追溯链。",
        "controls": [
          "sr_c_trace_chain",
          "sr_c_silent",
          "sr_c_no_fake_success"
        ],
        "position": {
          "c": 7,
          "r": 1
        },
        "no": 9,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链",
          "禁止静默切换",
          "自动建设失败不得伪装成功"
        ],
        "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（数据对象）、数据对象提示词",
        "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 创建或补充数据对象",
          "sourceTemplate": "策略反向建设流程（运营组派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_build_data",
          "nodeType": "agent",
          "executor": "主 Agent（自动建设）",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_build_metric",
        "type": "agent",
        "title": "创建或补充指标模型",
        "executor": "主 Agent（自动建设）",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单（指标模型）",
          "指标模型提示词"
        ],
        "outputs": [
          "指标模型建设结果（草稿）"
        ],
        "timeout": "120s",
        "retry": "最多 2 次",
        "exception": "建设失败 → 标记失败并列出失败项，不写成功",
        "versionRef": "@self",
        "description": "按「指标模型提示词」生成或补充指标模型建议草稿（口径、维度、公式），记录来源与追溯链。",
        "controls": [
          "sr_c_trace_chain",
          "sr_c_silent",
          "sr_c_no_fake_success"
        ],
        "position": {
          "c": 7,
          "r": 2
        },
        "no": 10,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链",
          "禁止静默切换",
          "自动建设失败不得伪装成功"
        ],
        "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（指标模型）、指标模型提示词",
        "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 创建或补充指标模型",
          "sourceTemplate": "策略反向建设流程（运营组派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_build_metric",
          "nodeType": "agent",
          "executor": "主 Agent（自动建设）",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_build_kg",
        "type": "agent",
        "title": "创建或补充知识图谱",
        "executor": "主 Agent（自动建设）",
        "system": "企业AI平台",
        "inputs": [
          "缺失资产清单（知识图谱）",
          "知识图谱提示词"
        ],
        "outputs": [
          "知识图谱建设结果（草稿）"
        ],
        "timeout": "120s",
        "retry": "最多 2 次",
        "exception": "建设失败 → 标记失败并列出失败项，不写成功",
        "versionRef": "@self",
        "description": "按「知识图谱提示词」生成或补充实体、关系与证据建议草稿，记录来源与追溯链。",
        "controls": [
          "sr_c_trace_chain",
          "sr_c_silent",
          "sr_c_no_fake_success"
        ],
        "position": {
          "c": 7,
          "r": 3
        },
        "no": 11,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链",
          "禁止静默切换",
          "自动建设失败不得伪装成功"
        ],
        "precondition": "前置节点「自动建设或人工建设」完成后，输入：缺失资产清单（知识图谱）、知识图谱提示词",
        "failureHandling": "建设失败 → 标记失败并列出失败项，不写成功",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 创建或补充知识图谱",
          "sourceTemplate": "策略反向建设流程（运营组派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_build_kg",
          "nodeType": "agent",
          "executor": "主 Agent（自动建设）",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_manual_guide",
        "type": "human_task",
        "title": "人工建设指引",
        "executor": "用户 / 资产责任人",
        "system": "企业AI平台",
        "inputs": [
          "建设清单确认记录",
          "分项提示词文档"
        ],
        "outputs": [
          "人工建设结果与回填记录"
        ],
        "timeout": "人工处理（不计超时）",
        "retry": "不重试",
        "exception": "人工未完成 → 保持待处理，不视为已完成",
        "versionRef": "@self",
        "description": "人工方式：下载五类提示词文档，线下完成后回填资产；自动建设失败时也转此节点人工核实与补建。",
        "controls": [
          "sr_c_trace_chain"
        ],
        "position": {
          "c": 7,
          "r": 4
        },
        "no": 12,
        "humanConfirm": true,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链",
          "人工确认节点"
        ],
        "precondition": "前置节点「自动建设或人工建设 / 自动建设失败处理（不伪装成功）」完成后，输入：建设清单确认记录、分项提示词文档",
        "failureHandling": "人工未完成 → 保持待处理，不视为已完成",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 人工建设指引",
          "sourceTemplate": "策略反向建设流程（运营组派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_manual_guide",
          "nodeType": "human_task",
          "executor": "用户 / 资产责任人",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_build_join",
        "type": "join",
        "title": "汇合建设结果",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "四类自动建设结果",
          "人工建设结果"
        ],
        "outputs": [
          "建设结果汇总"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "汇合缺失 → 记录缺口并转校验",
        "versionRef": "@self",
        "description": "汇合自动建设四类结果与人工建设结果，统一进入校验。",
        "controls": [
          "sr_c_contract"
        ],
        "position": {
          "c": 8,
          "r": 2
        },
        "no": 13,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "输入输出契约门禁"
        ],
        "precondition": "前置节点「创建或补充业务模型 / 创建或补充数据对象 / 创建或补充指标模型 / 创建或补充知识图谱 / 人工建设指引」完成后，输入：四类自动建设结果、人工建设结果",
        "failureHandling": "汇合缺失 → 记录缺口并转校验",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_check_result",
        "type": "condition",
        "title": "自动建设结果是否全部成功？",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "建设结果汇总"
        ],
        "outputs": [
          "全部成功 / 存在失败项"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "无法判定 → 按存在失败项处理",
        "versionRef": "@self",
        "description": "校验自动建设返回状态；存在失败项时不进入资产完整性校验，转入失败处理。",
        "controls": [
          "sr_c_no_fake_success"
        ],
        "position": {
          "c": 8,
          "r": 1
        },
        "no": 14,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "自动建设失败不得伪装成功"
        ],
        "precondition": "前置节点「汇合建设结果」完成后，输入：建设结果汇总",
        "failureHandling": "无法判定 → 按存在失败项处理",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_build_fail",
        "type": "exception",
        "title": "自动建设失败处理（不伪装成功）",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "失败项列表与原因"
        ],
        "outputs": [
          "失败记录与人工处理指引"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "失败信息缺失 → 标记结果未知并告警",
        "versionRef": "@self",
        "description": "明确列出失败项与原因，转人工核实与补建；不得写成功，不得静默跳过。",
        "controls": [
          "sr_c_no_fake_success",
          "sr_c_trace_chain"
        ],
        "position": {
          "c": 9,
          "r": 3
        },
        "exitCondition": "自动建设失败 → 不写成功、不进入校验通过，转人工核实",
        "no": 15,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "自动建设失败不得伪装成功",
          "资产建设来源与追溯链",
          "失败处理节点"
        ],
        "precondition": "前置节点「自动建设结果是否全部成功？」完成后，输入：失败项列表与原因",
        "failureHandling": "失败信息缺失 → 标记结果未知并告警",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_verify",
        "type": "agent",
        "title": "完整性校验",
        "executor": "资产校验服务",
        "system": "企业AI平台",
        "inputs": [
          "建设结果汇总",
          "策略字段与证据需求"
        ],
        "outputs": [
          "资产完整性校验结果（通过/缺口明细）"
        ],
        "timeout": "60s",
        "retry": "不重试",
        "exception": "校验失败 → 明确报错并停止，不默认通过",
        "versionRef": "@self",
        "description": "校验五类资产是否满足策略字段、证据与口径要求，输出通过/不通过与缺口明细。",
        "controls": [
          "sr_c_trace_chain"
        ],
        "position": {
          "c": 10,
          "r": 1
        },
        "no": 16,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "资产建设来源与追溯链"
        ],
        "precondition": "前置节点「是否存在缺失资产？ / 自动建设结果是否全部成功？」完成后，输入：建设结果汇总、策略字段与证据需求",
        "failureHandling": "校验失败 → 明确报错并停止，不默认通过",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": {
          "taskName": "策略反向建设流程 · 完整性校验",
          "sourceTemplate": "策略反向建设流程（运营组派生）",
          "flowVersion": "1.0",
          "triggerMode": "流程节点触发（演示）",
          "nodeId": "sr_verify",
          "nodeType": "agent",
          "executor": "资产校验服务",
          "status": "待注册（演示模拟）"
        }
      },
      {
        "id": "sr_verify_cond",
        "type": "condition",
        "title": "资产完整性是否通过？",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "资产完整性校验结果"
        ],
        "outputs": [
          "通过 / 不通过（缺口明细）"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "无法判定 → 按不通过处理",
        "versionRef": "@self",
        "description": "通过则返回策略继续定版或消费；不通过则停止并明确指出缺口，补齐后重新生成清单与提示词。",
        "controls": [
          "sr_c_stop_on_gap"
        ],
        "position": {
          "c": 11,
          "r": 1
        },
        "no": 17,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "缺失关键资产必须停止并指出缺口"
        ],
        "precondition": "前置节点「完整性校验」完成后，输入：资产完整性校验结果",
        "failureHandling": "无法判定 → 按不通过处理",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_gap_stop",
        "type": "exception",
        "title": "停止并明确指出缺口",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "缺口明细"
        ],
        "outputs": [
          "缺口停止记录"
        ],
        "timeout": "30s",
        "retry": "不重试",
        "exception": "缺口缺失 → 记录结果未知并告警转人工",
        "versionRef": "@self",
        "description": "资产完整性不通过（含缺失关键资产）时停止自动推进，明确列出缺口；补齐后回到提示词文档与确认。",
        "controls": [
          "sr_c_stop_on_gap"
        ],
        "position": {
          "c": 12,
          "r": 0
        },
        "exitCondition": "资产完整性不通过 / 缺失关键资产 → 停止自动推进并明确指出缺口",
        "no": 18,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "缺失关键资产必须停止并指出缺口",
          "失败处理节点"
        ],
        "precondition": "前置节点「资产完整性是否通过？」完成后，输入：缺口明细",
        "failureHandling": "缺口缺失 → 记录结果未知并告警转人工",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      },
      {
        "id": "sr_return",
        "type": "end",
        "title": "返回定版或策略消费",
        "executor": "编排引擎",
        "system": "企业AI平台",
        "inputs": [
          "资产完整性校验通过记录"
        ],
        "outputs": [
          "返回控制（跳回目标流程与节点）"
        ],
        "timeout": "10s",
        "retry": "不重试",
        "exception": "返回目标不可用 → 明确报错并保留来源记录",
        "versionRef": "@self",
        "description": "资产完整后回到策略生成与共建（定版）或策略匹配与消费，不在此流程内直接发布策略。",
        "controls": [
          "sr_c_confirm_before_build"
        ],
        "position": {
          "c": 12,
          "r": 1
        },
        "no": 19,
        "humanConfirm": false,
        "mandatory": true,
        "mandatoryReason": [
          "用户未确认建设清单不得开始建设"
        ],
        "precondition": "前置节点「资产完整性是否通过？」完成后，输入：资产完整性校验通过记录",
        "failureHandling": "返回目标不可用 → 明确报错并保留来源记录",
        "sourceLabel": "派生自 策略反向建设流程 v1.0 · 当前版本 v1.0",
        "versionLabel": "v1.0",
        "taskDef": null
      }
    ],
    "edges": [
      {
        "from": "sr_start",
        "to": "sr_check_dep"
      },
      {
        "from": "sr_check_dep",
        "to": "sr_gap_list"
      },
      {
        "from": "sr_gap_list",
        "to": "sr_gap_cond"
      },
      {
        "from": "sr_gap_cond",
        "to": "sr_prompt_doc",
        "label": "存在缺失"
      },
      {
        "from": "sr_gap_cond",
        "to": "sr_verify",
        "label": "五类均具备"
      },
      {
        "from": "sr_prompt_doc",
        "to": "sr_user_confirm"
      },
      {
        "from": "sr_user_confirm",
        "to": "sr_mode",
        "label": "确认建设清单"
      },
      {
        "from": "sr_mode",
        "to": "sr_build_model",
        "label": "自动建设"
      },
      {
        "from": "sr_mode",
        "to": "sr_build_data",
        "label": "自动建设"
      },
      {
        "from": "sr_mode",
        "to": "sr_build_metric",
        "label": "自动建设"
      },
      {
        "from": "sr_mode",
        "to": "sr_build_kg",
        "label": "自动建设"
      },
      {
        "from": "sr_mode",
        "to": "sr_manual_guide",
        "label": "人工建设"
      },
      {
        "from": "sr_build_model",
        "to": "sr_build_join"
      },
      {
        "from": "sr_build_data",
        "to": "sr_build_join"
      },
      {
        "from": "sr_build_metric",
        "to": "sr_build_join"
      },
      {
        "from": "sr_build_kg",
        "to": "sr_build_join"
      },
      {
        "from": "sr_manual_guide",
        "to": "sr_build_join",
        "label": "人工回填"
      },
      {
        "from": "sr_build_join",
        "to": "sr_check_result"
      },
      {
        "from": "sr_check_result",
        "to": "sr_verify",
        "label": "全部成功"
      },
      {
        "from": "sr_check_result",
        "to": "sr_build_fail",
        "label": "存在失败项"
      },
      {
        "from": "sr_build_fail",
        "to": "sr_manual_guide",
        "label": "转人工核实与补建"
      },
      {
        "from": "sr_verify",
        "to": "sr_verify_cond"
      },
      {
        "from": "sr_verify_cond",
        "to": "sr_return",
        "label": "通过"
      },
      {
        "from": "sr_verify_cond",
        "to": "sr_gap_stop",
        "label": "不通过"
      },
      {
        "from": "sr_gap_stop",
        "to": "sr_prompt_doc",
        "label": "补齐后重新生成清单与提示词"
      }
    ],
    "controls": [
      {
        "id": "sr_c_confirm_before_build",
        "name": "用户未确认建设清单不得开始建设",
        "rule": "用户确认建设清单前，不得开始任何自动或人工建设动作。",
        "level": "mandatory"
      },
      {
        "id": "sr_c_stop_on_gap",
        "name": "缺失关键资产必须停止并指出缺口",
        "rule": "缺失关键资产时必须停止自动推进，并明确指出缺口类型、资产与缺少的条件。",
        "level": "mandatory"
      },
      {
        "id": "sr_c_no_fake_success",
        "name": "自动建设失败不得伪装成功",
        "rule": "自动建设失败必须标记失败并列出失败项，转入人工核实，不得写成功状态。",
        "level": "mandatory"
      },
      {
        "id": "sr_c_trace_chain",
        "name": "资产建设来源与追溯链",
        "rule": "每类资产的创建/补充必须按步骤记录来源、操作、版本、追溯链（关联策略版本与确认记录）。",
        "level": "mandatory"
      },
      {
        "id": "sr_c_prompt_once",
        "name": "分项提示词文档为一次性产物",
        "rule": "提示词文档不写入数据库、不落浏览器存储；可下载保存；刷新或重新登录后不默认保留，重新执行可再次生成。",
        "level": "mandatory"
      },
      {
        "id": "sr_c_silent",
        "name": "禁止静默切换",
        "rule": "不允许静默切换资产来源、版本或建设方式；不可用必须明确报错。",
        "level": "mandatory"
      },
      {
        "id": "sr_c_contract",
        "name": "输入输出契约门禁",
        "rule": "关键节点缺少输入或输出契约时禁止发布。",
        "level": "mandatory"
      }
    ],
    "optionalControls": [
      {
        "id": "sr_o_cross_review",
        "name": "五类建设建议交叉复核",
        "rule": "五类建设建议两两交叉复核后再汇合校验。",
        "level": "optional"
      },
      {
        "id": "sr_o_priority",
        "name": "缺失资产自动标注优先级",
        "rule": "按策略关键程度自动为缺失资产清单标注 P0/P1/P2。",
        "level": "optional"
      },
      {
        "id": "sr_o_asset_owner",
        "name": "建设完成后通知资产责任人复核",
        "rule": "自动建设完成后通知对应资产责任人复核并留痕。",
        "level": "optional"
      }
    ],
    "canvas": {
      "width": 3708,
      "height": 934,
      "nodeW": 228,
      "nodeH": 150
    },
    "layout": {
      "sr_start": {
        "x": 24,
        "y": 24
      },
      "sr_check_dep": {
        "x": 310,
        "y": 24
      },
      "sr_gap_list": {
        "x": 596,
        "y": 24
      },
      "sr_gap_cond": {
        "x": 882,
        "y": 24
      },
      "sr_prompt_doc": {
        "x": 1168,
        "y": 24
      },
      "sr_user_confirm": {
        "x": 1454,
        "y": 24
      },
      "sr_mode": {
        "x": 1740,
        "y": 24
      },
      "sr_build_model": {
        "x": 2026,
        "y": 24
      },
      "sr_build_data": {
        "x": 2026,
        "y": 208
      },
      "sr_build_metric": {
        "x": 2026,
        "y": 392
      },
      "sr_build_kg": {
        "x": 2026,
        "y": 576
      },
      "sr_manual_guide": {
        "x": 2026,
        "y": 760
      },
      "sr_build_join": {
        "x": 2312,
        "y": 392
      },
      "sr_check_result": {
        "x": 2312,
        "y": 208
      },
      "sr_build_fail": {
        "x": 2598,
        "y": 576
      },
      "sr_verify": {
        "x": 2884,
        "y": 208
      },
      "sr_verify_cond": {
        "x": 3170,
        "y": 208
      },
      "sr_gap_stop": {
        "x": 3456,
        "y": 24
      },
      "sr_return": {
        "x": 3456,
        "y": 208
      }
    },
    "counts": {
      "nodes": 19,
      "edges": 25
    }
  }
};
