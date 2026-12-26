/* 自动化任务管理 · 原型 · 预置动作模板与验证口径（demo-presets.js）
 * 只预置“模板定义 + 场景元数据 + 基准验证口径”；不写死任何业务结果：
 * 作业、阶段、输入、输出、时点、回执与汇总数值一律从演示会话事件（GET /demo/v1/state）投影。
 * 预置只做一次：选择场景后只生成运行记录，不因点击而增加流程定义或周期任务。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const P = (A.presets = {});

  P.CONTRACT = {
    version: 'demo-v1.0',
    owner: '01-大脑与集成',
    endpoint: '/demo/v1/state',
    actionEndpoint: '/demo/v1/action',
    timeFormat: 'ISO 8601 +08:00'
  };

  P.PHASES = {
    graph: '图谱准备', match: '策略匹配', co_create: '共建讨论', evidence: '取证', consensus: '共识',
    trial: '试算', audit: '审计', repair: '修复', recheck: '复审', publish: '发布', enable: '启用',
    consume: '消费/提报', plan_confirm: '计划确认', monitor: '监控触发', evaluate: '评价'
  };
  P.PHASE_ORDER = ['graph', 'match', 'co_create', 'evidence', 'consensus', 'trial', 'audit', 'repair', 'recheck', 'publish', 'enable', 'consume', 'plan_confirm', 'monitor', 'evaluate'];

  P.STATUS = {
    pending: { label: '待执行', kind: 'b-gray' },
    waiting: { label: '等待中', kind: 'b-amber' },
    running: { label: '执行中', kind: 'b-teal' },
    succeeded: { label: '已完成', kind: 'b-green' },
    failed: { label: '失败', kind: 'b-red' },
    unknown: { label: '回执未知', kind: 'b-amber' },
    cancelled: { label: '已取消', kind: 'b-gray' }
  };

  P.SCENARIOS = {
    promo: {
      code: 'promo', label: 'A 双十一备料', product: 'ZERO 18',
      material: '10000003', plant: '1200', vendor: '20000003',
      desc: '活动周 W46–W47，周产能 150 台，提前期 2 周。基准口径：每周多做 50 台、累计 200 台、4 周积累（W42–W45 入库）、首批最迟 W40 启动；BOM 每台 2 件 → 每批新增毛需 100 件。'
    },
    trial: {
      code: 'trial', label: 'B 新品试产', product: 'ZERO Air 15',
      material: '10000005', plant: '1100', vendor: '20000003',
      desc: '已确认订单到期 W44 200 台、W48 100 台（合计 300）；周产能 100 台、提前期 2 周、期初合格 100 台。基准口径：先消耗合格期初，分两批 W42、W46 各启动 100 台，期末余 0。'
    }
  };

  /* 调度规则标记：
   * orchestration —— 编排/主线按需调用：保留底层作业，无独立周期、不建调度任务；
   * monitor_on_enable —— 仅启用后建一条周调度（推进一周 → 本期触发 + 关联流程）。 */
  P.TEMPLATES = [
    {
      id: 'tpl-graph-prep', key: 'graph-prep', name: '图谱准备', kind: 'analysis', phase: 'graph',
      desc: '模型发布后按锁定版本生成图谱快照：读取已发布模型与来源对象，产出节点、边与异常清单；同一数据重复准备不重复生成，缺键留待确认。',
      capability: '图谱构建 / 图数据读取（能力中心登记能力）',
      scheduleRule: 'orchestration',
      inputs: '已发布模型版本、物料/工厂范围、来源对象（数据接入 → 数据对象 → 业务对象）',
      outputs: '图谱快照号、节点数、边数、异常清单（缺键留待确认）',
      params: [
        { key: 'plan_version', label: '锁定模型版本', example: 'demo-v1' },
        { key: 'material', label: '物料编码', example: '10000003' },
        { key: 'plant', label: '工厂', example: '1200' },
        { key: 'snapshot', label: '快照标识', example: 'promo-v1' }
      ],
      keywords: ['图谱', 'graph', '节点', '边数', '快照', ' kg', 'kg_']
    },
    {
      id: 'tpl-metric-trial', key: 'metric-trial', name: '指标试算', kind: 'analysis', phase: 'graph',
      desc: '按图谱快照逐周试算指标（峰值增量、可增产量、订单净需求等中间值），校验单位、缺失与时间口径；模型发布后可随图谱准备发起。',
      capability: '数据读取 / 指标计算（能力中心登记能力）',
      scheduleRule: 'orchestration',
      inputs: '图谱快照、业务对象属性（周计划、产能日历、库存、订单、BOM）、指标计算图',
      outputs: '逐周试算结果、中间值、单位/缺失校验',
      params: [
        { key: 'metric', label: '指标', example: '峰值增量' },
        { key: 'plan_version', label: '模型版本', example: 'demo-v1' },
        { key: 'week_range', label: '周范围', example: 'W40–W48' }
      ],
      keywords: ['指标试算', '指标', 'metric']
    },
    {
      id: 'tpl-cap-backward', key: 'cap-backward', name: '产能倒排', kind: 'analysis', phase: 'trial',
      desc: '从峰值周倒排：按可用周产能、提前期与需提前备齐的增量，测算每周多做台数、积累周数、建议入库周与首批最迟启动周；峰值周口径变化时结果随之变化。',
      capability: '供需试算（能力中心登记能力）',
      scheduleRule: 'orchestration',
      inputs: '已含活动的销售计划、周产能上限、提前期、期初库存、峰值周产能口径',
      outputs: '每周增量 extra_per_week、增量合计 extra_total、积累周数 weeks、入库周 arrival_weeks、首批最迟启动周 first_start',
      params: [
        { key: 'material', label: '物料编码', example: '10000003' },
        { key: 'capacity_per_week', label: '周产能上限', example: '150' },
        { key: 'lead_weeks', label: '提前期（周）', example: '2' },
        { key: 'peak_mode', label: '峰值周产能口径', example: 'base_only（仅保留常规供给）' }
      ],
      keywords: ['产能', '倒排', 'capacity', 'backward', 'extra_per_week', 'weekly_extra', 'first_start', '增量']
    },
    {
      id: 'tpl-bom-trial', key: 'bom-trial', name: 'BOM 试算', kind: 'analysis', phase: 'trial',
      desc: '按新增产量 × 组件用量 ÷ BOM 基数拆解组件毛需求；只给毛需求，不直接生成采购申请（PR）。',
      capability: 'BOM 展开（能力中心登记能力）',
      scheduleRule: 'orchestration',
      inputs: '新增产量（每批）、组件用量、BOM 基数、锁定 BOM 版本',
      outputs: '组件 component、每台用量 per_unit、每批新增毛需 gross_qty',
      params: [
        { key: 'material', label: '成品编码', example: '10000003' },
        { key: 'component', label: '组件', example: '组件编码' },
        { key: 'usage_per_unit', label: '每台用量', example: '2' },
        { key: 'bom_base', label: 'BOM 基数', example: '1' }
      ],
      keywords: ['bom', '组件', '毛需求', 'gross', '展开']
    },
    {
      id: 'tpl-order-net', key: 'order-net', name: '订单净需求', kind: 'analysis', phase: 'trial',
      desc: '按到期周累计有效未交量，扣除可用期初、已落实可用入库与此前已给新增建议，最低为零；期初待检显示“待确认”，不得直接抵扣。',
      capability: '供需试算（能力中心登记能力）',
      scheduleRule: 'orchestration',
      inputs: '已确认订单到期、期初库存（含验收状态）、已落实入库、已给建议',
      outputs: '订单净需求 net_requirement、已确认订单 orders、期初抵扣 opening_used、期末 ending',
      params: [
        { key: 'material', label: '成品编码', example: '10000005' },
        { key: 'order_scope', label: '订单口径', example: '已确认订单' },
        { key: 'opening_policy', label: '期初口径', example: '验收合格可用' }
      ],
      keywords: ['净需求', '订单', 'net_requirement', 'net_need', 'confirmed_orders', '到期']
    },
    {
      id: 'tpl-batch-trial', key: 'batch-trial', name: '分批试算', kind: 'analysis', phase: 'trial',
      desc: '先消耗合格期初库存，再按周产能与提前期反推分批启动周与入库周；时点不足时提示风险或例外，不允许超产。',
      capability: '供需试算（能力中心登记能力）',
      scheduleRule: 'orchestration',
      inputs: '订单净需求或销售计划、合格期初库存、周产能、提前期',
      outputs: '分批 batches（week_label、qty）、期初抵扣 opening_used、期末 ending',
      params: [
        { key: 'material', label: '成品编码', example: '10000005' },
        { key: 'capacity_per_week', label: '周产能', example: '100' },
        { key: 'lead_weeks', label: '提前期（周）', example: '2' }
      ],
      keywords: ['分批', '批次', 'batches', 'lots', 'batch_plan', 'start_plan']
    },
    {
      id: 'tpl-monitor-weekly', key: 'monitor-weekly', name: '策略运行监控（按周）', kind: 'monitor', phase: 'monitor',
      desc: '策略启用且确认计划配置跟踪后，只建一条周调度；主线“推进一周”时生成本期触发：模拟读取实绩、核对回执；回执未知先核实，不重试、不重发。',
      capability: '策略读取 / 实绩读取（能力中心登记能力）',
      scheduleRule: 'monitor_on_enable',
      inputs: '已启用策略版本（strategy_id、revision_no）、期次 week_label、上一期计划与实绩',
      outputs: '本期触发 week_label、关联流程 flow_run_id、作业 job_id/operation_id、回执 receipt_id / 回执状态',
      params: [
        { key: 'strategy_id', label: '策略编号', example: 'DEMO-1111-P / DEMO-TRIAL-P' },
        { key: 'revision_no', label: '策略修订号', example: '1' },
        { key: 'week_label', label: '期次', example: '2026-W47' }
      ],
      keywords: ['监控', '实绩', 'monitor', 'weekly', '跟踪']
    }
  ];

  P.templateById = function (id) {
    return P.TEMPLATES.find(function (t) { return t.id === id; }) || null;
  };
  P.TEMPLATE_KEY_ORDER = ['tpl-bom-trial', 'tpl-order-net', 'tpl-batch-trial', 'tpl-cap-backward', 'tpl-graph-prep', 'tpl-metric-trial'];

  function safeText(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v); } catch (e) { return String(v); }
  }

  /* 从事件推导动作模板：优先 payload.template_id；其次关键词（按区分度排序）；最后按 phase 兜底。
   * 推导结果仅用于展示归类；不伪造作业、不改变事件本身。 */
  P.matchTemplate = function (ev) {
    const p = (ev && ev.payload) || {};
    const explicit = safeText(p.template_id || p.templateId || p.template || p.action_template || '').trim();
    if (explicit) {
      const hit = P.templateById(explicit) || P.TEMPLATES.find(function (t) { return t.key === explicit || t.name === explicit; });
      if (hit) return hit;
    }
    if (!ev) return null;
    if (ev.phase === 'monitor') {
      const mon = P.templateById('tpl-monitor-weekly');
      const kw = /监控|实绩|monitor|evaluate/i.test(safeText(ev.summary) + ' ' + safeText(p.outputs) + ' ' + safeText(p.inputs));
      if (kw || !p.outputs || !/交易|order|consume|消费|提报/i.test(safeText(p.step_id) + safeText(p.capability_id))) return mon;
    }
    const blob = [p.template_name, p.step_name, p.step_id, p.capability_id, p.capability, p.kind, p.action, ev.summary,
      p.outputs ? safeText(p.outputs) : '', p.inputs ? safeText(p.inputs) : ''].join(' ').toLowerCase();
    if (/monitor-weekly|策略运行监控|实绩读取/.test(blob)) return P.templateById('tpl-monitor-weekly');
    for (let i = 0; i < P.TEMPLATE_KEY_ORDER.length; i++) {
      const t = P.templateById(P.TEMPLATE_KEY_ORDER[i]);
      if (t.keywords.some(function (k) { return blob.indexOf(String(k).toLowerCase()) >= 0; })) return t;
    }
    if (ev.phase === 'graph') return P.templateById('tpl-graph-prep');
    if (ev.phase === 'trial' || ev.phase === 'audit' || ev.phase === 'repair' || ev.phase === 'recheck') return P.templateById('tpl-cap-backward');
    return null;
  };

  /* ---------- 基准验证口径（只在事件带有可解析输出时比对；缺字段不判通过） ---------- */
  function num(v) {
    if (typeof v === 'number' && isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v))) return Number(v);
    return undefined;
  }
  function wk(v) {
    if (v === null || v === undefined) return '';
    const m = String(v).toUpperCase().match(/W\s*(\d{1,2})/);
    if (m) return 'W' + Number(m[1]);
    const m2 = String(v).match(/^(?:2026)?[-_/]?(\d{2})$/);
    if (m2) return 'W' + Number(m2[1]);
    return String(v).trim().toUpperCase();
  }
  function sameWeeks(got, want) {
    const g = (got || []).map(wk).filter(Boolean).sort();
    const w = want.map(wk).sort();
    return g.length === w.length && g.every(function (x, i) { return x === w[i]; });
  }

  P.EXPECT = [
    {
      key: 'A-cap', scenario: 'promo', templateId: 'tpl-cap-backward', kind: 'cap',
      title: 'A · 产能倒排：每周 50 台',
      expected: '每周多做 50 台 · 累计 200 台 · 4 周积累（W42–W45 入库）· 首批最迟 W40 启动',
      check: function (d) {
        if (!d) return null;
        const c = [];
        if (d.perWeek !== undefined) c.push(num(d.perWeek) === 50);
        if (d.total !== undefined) c.push(num(d.total) === 200);
        if (d.weeks !== undefined) c.push(num(d.weeks) === 4);
        if (d.firstStart) c.push(wk(d.firstStart) === 'W40');
        if (d.arrivalWeeks && d.arrivalWeeks.length) c.push(sameWeeks(d.arrivalWeeks, ['W42', 'W43', 'W44', 'W45']));
        return c.length ? c.every(Boolean) : null;
      },
      text: function (d) {
        if (!d) return '';
        const parts = [];
        if (d.perWeek !== undefined) parts.push('每周多做 ' + d.perWeek + ' 台');
        if (d.total !== undefined) parts.push('累计 ' + d.total + ' 台');
        if (d.weeks !== undefined) parts.push(d.weeks + ' 周积累');
        if (d.arrivalWeeks && d.arrivalWeeks.length) parts.push(d.arrivalWeeks.map(wk).join('、') + ' 入库');
        if (d.firstStart) parts.push('首批最迟 ' + wk(d.firstStart) + ' 启动');
        if (d.startWeeks && d.startWeeks.length) parts.push('启动周 ' + d.startWeeks.map(wk).join('、'));
        if (d.mode) parts.push('口径 ' + d.mode);
        return parts.join(' · ');
      }
    },
    {
      key: 'A-bom', scenario: 'promo', templateId: 'tpl-bom-trial', kind: 'bom',
      title: 'A · BOM 试算：每批新增毛需 100 件',
      expected: '每台 2 件 → 每批新增毛需 100 件（只给毛需求，不直接生成 PR）',
      check: function (d) {
        if (!d) return null;
        const c = [];
        if (d.gross !== undefined) c.push(num(d.gross) === 100);
        if (d.perUnit !== undefined) c.push(num(d.perUnit) === 2);
        return c.length ? c.every(Boolean) : null;
      },
      text: function (d) {
        if (!d) return '';
        const parts = [];
        if (d.component) parts.push('组件 ' + d.component);
        if (d.perUnit !== undefined) parts.push('每台 ' + d.perUnit + ' 件');
        if (d.gross !== undefined) parts.push('每批新增毛需 ' + d.gross + ' 件');
        if (d.batchSize !== undefined) parts.push('每批 ' + d.batchSize + ' 台');
        return parts.join(' · ');
      }
    },
    {
      key: 'B-batch', scenario: 'trial', templateId: 'tpl-batch-trial', kind: 'batch',
      title: 'B · 分批试算：分两批',
      expected: '分两批：W42 启动 100 台、W46 启动 100 台；期初合格库存抵扣 100 台；期末余 0',
      check: function (d) {
        if (!d) return null;
        const c = [];
        if (d.batches && d.batches.length) {
          c.push(d.batches.length === 2);
          c.push(d.batches.every(function (b) { return num(b.qty) === 100; }));
          c.push(sameWeeks(d.batches.map(function (b) { return b.week; }), ['W42', 'W46']));
        }
        if (d.opening !== undefined) c.push(num(d.opening) === 100);
        if (d.ending !== undefined) c.push(num(d.ending) === 0);
        return c.length ? c.every(Boolean) : null;
      },
      text: function (d) {
        if (!d) return '';
        const parts = [];
        if (d.batches && d.batches.length) parts.push('分批：' + d.batches.map(function (b) { return wk(b.week) + ' 启动 ' + b.qty + ' 台'; }).join('、'));
        if (d.opening !== undefined) parts.push('期初抵扣 ' + d.opening + ' 台');
        if (d.ending !== undefined) parts.push('期末余 ' + d.ending + ' 台');
        if (d.note) parts.push(d.note);
        return parts.join(' · ');
      }
    },
    {
      key: 'B-order', scenario: 'trial', templateId: 'tpl-order-net', kind: 'order',
      title: 'B · 订单净需求',
      expected: '已确认订单到期 W44 200 台、W48 100 台（合计 300）；期初可用 100 台；净需求按到期周扣减，最低为零',
      check: function (d) {
        if (!d) return null;
        const c = [];
        if (d.net !== undefined) c.push(num(d.net) >= 0);
        if (d.opening !== undefined) c.push(num(d.opening) === 100);
        if (d.ending !== undefined) c.push(num(d.ending) === 0);
        return c.length ? c.every(Boolean) : null;
      },
      text: function (d) {
        if (!d) return '';
        const parts = [];
        if (d.orders !== undefined) parts.push('已确认订单 ' + (Array.isArray(d.orders) ? d.orders.map(function (o) { return (o.week ? wk(o.week) + ' ' : '') + o.qty; }).join('、') : d.orders));
        if (d.net !== undefined) parts.push('净需求 ' + d.net);
        if (d.opening !== undefined) parts.push('期初抵扣 ' + d.opening + ' 台');
        if (d.ending !== undefined) parts.push('期末余 ' + d.ending + ' 台');
        return parts.join(' · ');
      }
    }
  ];
})();