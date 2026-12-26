/* ============================================================
   02-编排 · 产销滚动计划演示 v1.0 · 演示适配层（demo.js）
   ------------------------------------------------------------
   定位：在基线「流程设计与共建」页面（app.html + app.js）之上做只读演示适配，
        不连接原编排服务（orchestration_server 等）。
   - 演示契约：同源 GET /demo/v1/state -> {session_id, revision, clock, scenario, events[]}
     · 初载、重新激活（visibilitychange / pageshow）、收到父窗口同源白名单消息
       {type:"demo.changed", revision} 时重读；不轮询。
     · 事件：{event_id, seq, scenario, trace_id, phase, status, at, summary, payload}
       按 seq 升序；payload 按需带 material/plant/vendor/week_label/plan_version/detail_id/
       role/strategy_id/revision_no/flow_run_id/step_id/operation_id/job_id/capability_id/
       instance_id/receipt_id/inputs/outputs/evidence 等。
   - 本文件不写死任何业务数据、结果或成功状态：
     · 三个只读流程模板是本页预置的「流程定义」（节点/边/能力引用），不是业务数据；
     · 实例、步骤时间线、等待位置、审计/修复/复审次数、关联作业与能力编号、trace
       全部由 state.events 现场投影；未进入的步骤不预造记录。
   - 所有 /api/* 请求在本文件内被虚拟应答（模板目录/流程定义/布局/能力目录/健康）；
     写操作（保存草稿、发布、试运行、AI 共建提案等）一律明确拒绝并提示只读，
     绝不转发到旧端口，也不伪造成功。
   ============================================================ */
(function () {
  'use strict';

  var REAL_FETCH = window.fetch ? window.fetch.bind(window) : null;

  /* ---------------- 基础工具 ---------------- */
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uniq(arr) { var out = []; arr.forEach(function (x) { if (x !== undefined && x !== null && x !== '' && out.indexOf(x) < 0) out.push(x); }); return out; }
  function field(ev, key) {
    if (!ev) return undefined;
    var p = ev.payload || {};
    if (p[key] !== undefined && p[key] !== null) return p[key];
    if (ev[key] !== undefined && ev[key] !== null) return ev[key];
    return undefined;
  }
  function fmtAt(v) {
    if (!v) return '—';
    var s = String(v);
    return s.replace('T', ' ').replace(/\+08:00$/, '').replace(/\.\d+Z$/, '');
  }
  
  /* ---------------- 枚举文案（演示契约固定枚举） ---------------- */
  var PHASE_ORDER = ['graph', 'match', 'co_create', 'evidence', 'consensus', 'trial', 'audit', 'repair', 'recheck', 'publish', 'enable', 'consume', 'plan_confirm', 'monitor', 'evaluate'];
  var PHASE_LABEL = {
    graph: '图谱就绪', match: '策略匹配', co_create: '共建草稿', evidence: '并行取证', consensus: '等待共识',
    trial: '试算', audit: '审计', repair: '一次修复', recheck: '复审', publish: '发布', enable: '启用',
    consume: '消费/建议', plan_confirm: '业务确认', monitor: '监控取证', evaluate: '评价'
  };
  var STATUS_LABEL = {
    pending: '待执行', running: '执行中', waiting: '等待中', succeeded: '已完成', failed: '失败', unknown: '结果未知', cancelled: '已停止'
  };
  var INST_STATUS_LABEL = {
    running: '进行中', waiting: '等待用户/业务', succeeded: '已完成', failed: '失败', unknown: '结果未知', stopped: '已停止', pending: '待执行'
  };
  var SCENARIO_LABEL = { promo: 'A 路 · 双十一促销（promo）', trial: 'B 路 · 新品试产（trial）' };

  /* ---------------- 能力目录（演示预置，虚拟 /api/capabilities） ---------------- */
  function cap(id, name, desc, req, outs) {
    var props = {}, r = [];
    (req || []).forEach(function (k) { props[k] = { type: 'string' }; r.push(k); });
    var oprops = {};
    (outs || []).forEach(function (k) { oprops[k] = { type: 'string' }; });
    return {
      capabilityId: id, version: 'v1', name: name, description: desc + '（演示预置能力，模拟调用）',
      visibility: 'enabled',
      paramSchema: { type: 'object', properties: props, required: r },
      outputSchema: { type: 'object', properties: oprops }
    };
  }
  var CAPS = [
    cap('demo-graph-fetch', '图谱取数', '按锁定图谱快照读取节点、边与依据清单', ['snapshot', 'material'], ['facts', 'edges']),
    cap('demo-profile-query', '画像查询', '按成品、工厂、OEM、周读取画像指标与来源', ['material', 'plant', 'vendor', 'week_label'], ['profile', 'facts']),
    cap('demo-supply-calc', '供需试算', '按计划版本与产能日历试算净需求与可增产（含 BOM 展开）', ['material', 'plant', 'plan_version'], ['weeks', 'summary']),
    cap('demo-bom-expand', 'BOM 展开', '按锁定 BOM 版本展开组件毛需求（缺损耗时只给毛需求）', ['material', 'plant'], ['components', 'basis']),
    cap('demo-strategy-read', '策略读取', '按场景、物料、工厂、周读取已发布/已启用策略并核对适用条件', ['material', 'plant', 'week_label', 'role'], ['matched', 'strategy_id', 'revision_no']),
    cap('demo-capability-registry', '能力检索与复用', '核对能力登记、版本与复用记录，不另开旁路', ['scene', 'subject'], ['hits', 'reuse']),
    cap('demo-strategy-audit', '策略审计', '按程序规则核对草稿与依据：审计、复审核对差异清单', ['draft', 'facts'], ['findings', 'passed']),
    cap('demo-run-evaluate', '运行评价', '按演示时钟推进后的实绩评价按期供给、积压与目标偏差', ['week_label', 'plan_version'], ['evaluation', 'gaps'])
  ];

  /* ---------------- 三个只读流程模板（页面预置定义，不是业务数据） ---------------- */
  function layoutOf(nodes) {
    var lay = {};
    nodes.forEach(function (n, i) { lay[n.id] = { x: 40 + i * 208, y: 190 }; });
    return lay;
  }
  var TEMPLATES = [
    {
      flowId: 'flow.demo.cobuild', name: '策略共建',
      purpose: '读取图谱与画像并行取证，等待用户共识；试算、审计与最多一次修复及复审；人工发布启用后供策略服务读取（演示只读模板）。',
      version: 1, status: 'published', creationSource: 'manual',
      goal: '形成可复用策略，经人工发布并启用',
      phaseList: ['graph', 'co_create', 'evidence', 'consensus', 'trial', 'audit', 'repair', 'recheck', 'publish', 'enable'],
      terminalStep: 'n7',
      nodes: [
        { id: 'start', type: 'start', title: '开始', paramMap: {}, condition: '' },
        { id: 'n1', type: 'capability', title: '并行取证', capabilityId: 'demo-profile-query', capabilityVersion: 'v1', paramMap: { material: '$.start.material', plant: '$.start.plant', vendor: '$.start.vendor', week_label: '$.start.week_label' }, condition: '', required: true },
        { id: 'n2', type: 'human_gate', title: '等待用户共识', paramMap: {}, condition: '', gate: { mode: 'approve_reject', bindTo: 'candidate.digest' }, required: true },
        { id: 'n3', type: 'capability', title: '试算（供需/BOM）', capabilityId: 'demo-supply-calc', capabilityVersion: 'v1', paramMap: { material: '$.start.material', plant: '$.start.plant', plan_version: '$.start.plan_version' }, condition: '', required: true },
        { id: 'n4', type: 'capability', title: '审计', capabilityId: 'demo-strategy-audit', capabilityVersion: 'v1', paramMap: { draft: '$.n3.summary', facts: '$.n1.facts' }, condition: '', required: true },
        { id: 'n5', type: 'capability', title: '修复（最多一次）', capabilityId: 'demo-strategy-audit', capabilityVersion: 'v1', paramMap: { draft: '$.n3.summary', facts: '$.n4.findings' }, condition: '', required: false },
        { id: 'n6', type: 'capability', title: '复审', capabilityId: 'demo-strategy-audit', capabilityVersion: 'v1', paramMap: { draft: '$.n5.summary', facts: '$.n1.facts' }, condition: '', required: false },
        { id: 'n7', type: 'human_task', title: '发布与启用', paramMap: {}, condition: '', outputs: [{ name: 'strategy_id' }, { name: 'revision_no' }], required: true },
        { id: 'end', type: 'end', title: '结束', paramMap: {}, condition: '' }
      ],
      edges: [{ from: 'start', to: 'n1' }, { from: 'n1', to: 'n2' }, { from: 'n2', to: 'n3' }, { from: 'n3', to: 'n4' }, { from: 'n4', to: 'n5' }, { from: 'n5', to: 'n6' }, { from: 'n6', to: 'n7' }, { from: 'n7', to: 'end' }]
    },
    {
      flowId: 'flow.demo.match', name: '策略匹配与消费',
      purpose: '按周格请求匹配已发布策略、模拟呈现建议并回业务确认；流程页只记录与回查，不在流程页重复审批（演示只读模板）。',
      version: 1, status: 'published', creationSource: 'manual',
      goal: '按同一条已发布策略版本给出建议并留消费记录',
      phaseList: ['match', 'consume', 'plan_confirm'],
      terminalStep: 'n4',
      nodes: [
        { id: 'start', type: 'start', title: '开始', paramMap: {}, condition: '' },
        { id: 'n1', type: 'capability', title: '策略匹配', capabilityId: 'demo-strategy-read', capabilityVersion: 'v1', paramMap: { material: '$.start.material', plant: '$.start.plant', week_label: '$.start.week_label', role: '$.start.role' }, condition: '', required: true },
        { id: 'n2', type: 'capability', title: '建议预览（模拟）', capabilityId: 'demo-strategy-read', capabilityVersion: 'v1', paramMap: { material: '$.start.material', plan_version: '$.start.plan_version' }, condition: '', required: true },
        { id: 'n3', type: 'human_gate', title: '业务确认（回产销页面）', paramMap: {}, condition: '', gate: { mode: 'approve_reject', bindTo: 'candidate.digest' }, required: true },
        { id: 'n4', type: 'capability', title: '消费回执', capabilityId: 'demo-strategy-read', capabilityVersion: 'v1', paramMap: { strategy_id: '$.n1.strategy_id' }, condition: '', required: true },
        { id: 'end', type: 'end', title: '结束', paramMap: {}, condition: '' }
      ],
      edges: [{ from: 'start', to: 'n1' }, { from: 'n1', to: 'n2' }, { from: 'n2', to: 'n3' }, { from: 'n3', to: 'n4' }, { from: 'n4', to: 'end' }]
    },
    {
      flowId: 'flow.demo.monitor', name: '策略运行监控',
      purpose: '按演示时钟推进一周：监控取数、评价按期供给与目标偏差，并对异常做审计汇总（演示只读模板）。',
      version: 1, status: 'published', creationSource: 'manual',
      goal: '按周监控执行结果并汇总证据',
      phaseList: ['monitor', 'evaluate', 'audit'],
      terminalStep: 'n3',
      nodes: [
        { id: 'start', type: 'start', title: '开始', paramMap: {}, condition: '' },
        { id: 'n1', type: 'capability', title: '监控取证', capabilityId: 'demo-graph-fetch', capabilityVersion: 'v1', paramMap: { snapshot: '$.start.snapshot', material: '$.start.material' }, condition: '', required: true },
        { id: 'n2', type: 'capability', title: '评价', capabilityId: 'demo-run-evaluate', capabilityVersion: 'v1', paramMap: { week_label: '$.start.week_label', plan_version: '$.start.plan_version' }, condition: '', required: true },
        { id: 'n3', type: 'capability', title: '异常审计', capabilityId: 'demo-strategy-audit', capabilityVersion: 'v1', paramMap: { draft: '$.n2.evaluation', facts: '$.n1.facts' }, condition: '', required: false },
        { id: 'end', type: 'end', title: '结束', paramMap: {}, condition: '' }
      ],
      edges: [{ from: 'start', to: 'n1' }, { from: 'n1', to: 'n2' }, { from: 'n2', to: 'n3' }, { from: 'n3', to: 'end' }]
    }
  ];
  var TPL_MAP = {};
  TEMPLATES.forEach(function (t) { TPL_MAP[t.flowId] = t; });
  TEMPLATES.forEach(function (t) { t.layout = layoutOf(t.nodes); });

  function templateDef(t) {
    var def = {
      flowId: t.flowId, name: t.name, purpose: t.purpose, version: t.version, status: 'published',
      creationSource: t.creationSource, goal: t.goal,
      nodes: clone(t.nodes), edges: clone(t.edges),
      requiredSteps: t.nodes.filter(function (n) { return n.required; }).map(function (n) { return n.id; }),
      optionalSteps: t.nodes.filter(function (n) { return n.type !== 'start' && n.type !== 'end' && !n.required; }).map(function (n) { return n.id; }),
      goalStatus: 'ready',
      budget: { maxAmount: 0, currency: 'CNY', maxRounds: 1 }
    };
    return def;
  }
  function nodeOf(tpl, id) { return (tpl.nodes || []).filter(function (n) { return n.id === id; })[0] || null; }

  /* ---------------- 演示会话状态 ---------------- */
  var DEMO = {
    state: null, stateError: '', inflight: null, loaded: false,
    openFlowId: '', tab: 'templates', modalRun: null,
    lastScenario: null, lastRevision: null, switchingNoted: false, lastProject: null
  };

  function fetchState() {
    if (DEMO.inflight) return DEMO.inflight;
    DEMO.inflight = (REAL_FETCH ? REAL_FETCH('/demo/v1/state', { cache: 'no-store', headers: { 'Accept': 'application/json' } }) : Promise.reject(new Error('浏览器不支持 fetch')))
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (st) {
        if (!st || typeof st !== 'object') throw new Error('返回不是 JSON 对象');
        if (!st.session_id) throw new Error('返回缺少 session_id');
        if (typeof st.revision !== 'number') throw new Error('返回缺少 revision');
        if (!st.scenario) throw new Error('返回缺少 scenario');
        if (!Array.isArray(st.events)) throw new Error('返回缺少 events 数组');
        st.events.forEach(function (e, i) {
          if (!e || typeof e !== 'object' || e.event_id === undefined || e.seq === undefined) throw new Error('events[' + i + '] 缺少 event_id/seq');
        });
        DEMO.state = st; DEMO.stateError = ''; DEMO.loaded = true;
        afterStateChange();
        return st;
      })
      .catch(function (e) {
        DEMO.state = null; DEMO.loaded = true;
        DEMO.stateError = '演示会话状态不可用：GET /demo/v1/state 失败（' + (e && e.message ? e.message : e) + '）。不回退原接口、不使用示例数据；请确认演示服务已启动后重试。';
        afterStateChange();
        return null;
      })
      .then(function (x) { DEMO.inflight = null; return x; });
    return DEMO.inflight;
  }

  function afterStateChange() {
    var st = DEMO.state;
    if (st) {
      var scnChanged = DEMO.lastScenario !== null && DEMO.lastScenario !== st.scenario;
      DEMO.lastScenario = st.scenario; DEMO.lastRevision = st.revision;
      if (scnChanged) {
        DEMO.modalRun = null; closeDModal();
        if (typeof window.toast === 'function') { try { window.toast('演示场景已切换为「' + (SCENARIO_LABEL[st.scenario] || st.scenario) + '」：实例与节点记录按当前场景重新投影，不串用上一场景', 'ok'); } catch (e) {} }
      }
    }
    renderDemoBar();
    updateTabCount();
    if (DEMO.tab === 'instances') renderInstances();
    decorateCards();
    if (DEMO.modalRun) {
      var inst = findInstance(DEMO.modalRun);
      if (inst) renderDModal(inst); else { DEMO.modalRun = null; closeDModal(); }
    }
    augmentProps();
  }

  /* ---------------- 事件投影 ---------------- */
  function prevScenarioEvents() { return (DEMO.state && DEMO.state.events) || []; }
  function activeEvents() {
    var st = DEMO.state; if (!st) return [];
    return st.events.filter(function (e) { return e.scenario === st.scenario || e.scenario === undefined || e.scenario === null; })
      .slice().sort(function (a, b) { return (Number(a.seq) || 0) - (Number(b.seq) || 0); });
  }
  function inferTemplate(evs) {
    for (var i = 0; i < evs.length; i++) {
      var p = evs[i].payload || {};
      var tid = p.flow_id || p.template_id || p.template;
      if (tid && TPL_MAP[tid]) return TPL_MAP[tid];
      if (tid) { var hit = TEMPLATES.filter(function (t) { return t.name === tid || t.flowId === tid; })[0]; if (hit) return hit; }
    }
    var phases = {};
    evs.forEach(function (e) { if (e.phase) phases[e.phase] = (phases[e.phase] || 0) + 1; });
    var best = null, bestScore = -1;
    TEMPLATES.forEach(function (t) {
      var s = 0; t.phaseList.forEach(function (p) { if (phases[p]) s += phases[p]; });
      if (s > bestScore) { best = t; bestScore = s; }
    });
    return best || TEMPLATES[0];
  }
  function latestBy(list, cmp) {
    var m = null; list.forEach(function (e) { if (!m || cmp(e, m) > 0) m = e; }); return m;
  }
  function bySeq(a, b) { return (Number(a.seq) || 0) - (Number(b.seq) || 0); }

  function buildInstance(runId, evs) {
    evs = evs.slice().sort(bySeq);
    var tpl = inferTemplate(evs);
    var statusOf = function (e) { return e.status || 'pending'; };
    var last = evs[evs.length - 1];
    // 每个（步骤|阶段）键的最新事件；并行取证分路按 branch 独立取最新
    var keyLatest = {};
    evs.forEach(function (e) {
      var p = field(e, 'step_id') || '';
      var br = (e.payload && (e.payload.branch || e.payload.branch_id || e.payload.source || e.payload.channel)) || '';
      var k = e.phase + '|' + p + '|' + br;
      if (!keyLatest[k] || bySeq(e, keyLatest[k]) > 0) keyLatest[k] = e;
    });
    var waitingEv = null;
    Object.keys(keyLatest).forEach(function (k) { if (statusOf(keyLatest[k]) === 'waiting') { if (!waitingEv || bySeq(keyLatest[k], waitingEv) > 0) waitingEv = keyLatest[k]; } });
    var stoppedEv = null;
    evs.forEach(function (e) { if (statusOf(e) === 'cancelled' || (e.payload && e.payload.stop === true)) { if (!stoppedEv || bySeq(e, stoppedEv) >= 0) stoppedEv = e; } });

    var stepLatest = {};
    evs.forEach(function (e) { var s = field(e, 'step_id'); if (!s) return; if (!stepLatest[s] || bySeq(e, stepLatest[s]) > 0) stepLatest[s] = e; });
    var termEv = null;
    evs.forEach(function (e) { if (field(e, 'step_id') === tpl.terminalStep && statusOf(e) === 'succeeded') { if (!termEv || bySeq(e, termEv) > 0) termEv = e; } });

    var statusKey = 'running';
    if (stoppedEv) statusKey = 'stopped';
    else if (waitingEv) statusKey = 'waiting';
    else if (statusOf(last) === 'failed') statusKey = 'failed';
    else if (statusOf(last) === 'unknown') statusKey = 'unknown';
    else if (statusOf(last) === 'succeeded' && termEv) statusKey = 'succeeded';
    else if (statusOf(last) === 'pending') statusKey = 'pending';
    else statusKey = 'running';

    var evidenceEvs = evs.filter(function (e) { return e.phase === 'evidence'; });
    var branches = {};
    evidenceEvs.forEach(function (e) {
      var p = e.payload || {};
      var name = p.branch || p.branch_id || p.source || p.channel || (field(e, 'step_id') || '分路');
      if (!branches[name]) branches[name] = [];
      branches[name].push(e);
    });
    var branchList = Object.keys(branches).map(function (name) {
      var list = branches[name].slice().sort(bySeq);
      return { name: name, events: list, latest: list[list.length - 1] };
    });

    var auditAll = evs.filter(function (e) { return e.phase === 'audit' && statusOf(e) !== 'cancelled'; });
    var auditFailed = evs.filter(function (e) { return e.phase === 'audit' && statusOf(e) === 'failed'; });
    var repairs = evs.filter(function (e) { return e.phase === 'repair' && statusOf(e) !== 'cancelled'; });
    var rechecks = evs.filter(function (e) { return e.phase === 'recheck' && statusOf(e) !== 'cancelled'; });

    var jobs = [], caps = [], ops = [], receipts = [];
    evs.forEach(function (e) {
      var j = field(e, 'job_id'); if (j) jobs.push(String(j));
      var c = field(e, 'capability_id'); if (c) caps.push(String(c));
      var o = field(e, 'operation_id'); if (o) ops.push(String(o));
      var rc = field(e, 'receipt_id'); if (rc) receipts.push(String(rc));
    });
    var updatedAt = last.at || '';

    return {
      runId: runId, tpl: tpl, traceId: evs[0].trace_id || '', events: evs, last: last,
      statusKey: statusKey, waitingEv: waitingEv, stoppedEv: stoppedEv, stepLatest: stepLatest, termEv: termEv,
      branches: branchList, auditAll: auditAll, auditFailed: auditFailed, repairs: repairs, rechecks: rechecks,
      jobs: uniq(jobs), caps: uniq(caps), ops: uniq(ops), receipts: uniq(receipts),
      updatedAt: updatedAt
    };
  }

  function project() {
    var evs = activeEvents();
    var byRun = {}, order = [];
    evs.forEach(function (e) {
      var rid = field(e, 'flow_run_id');
      if (!rid) return;
      if (!byRun[rid]) { byRun[rid] = []; order.push(rid); }
      byRun[rid].push(e);
    });
    var instances = order.map(function (rid) { return buildInstance(rid, byRun[rid]); });
    instances.sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
    var others = evs.filter(function (e) { return !field(e, 'flow_run_id'); });
    DEMO.lastProject = { instances: instances, others: others };
    return DEMO.lastProject;
  }
  function instancesForFlow(flowId) {
    return project().instances.filter(function (i) { return i.tpl.flowId === flowId; });
  }
  function findInstance(runId) {
    return project().instances.filter(function (i) { return i.runId === runId; })[0] || null;
  }
  function nodeStatusOf(inst, nodeId) {
    var e = inst.stepLatest[nodeId];
    if (!e) return null;
    if (inst.stoppedEv && inst.stoppedEv === e) return 'cancelled';
    return e.status || 'pending';
  }
  function badge(status) {
    var s = String(status || 'pending');
    var cls = ({ succeeded: 'succeeded', running: 'running', waiting: 'waiting', failed: 'failed', unknown: 'unknown', cancelled: 'stopped', stopped: 'stopped', pending: 'pending' })[s] || 'pending';
    var label = STATUS_LABEL[s] || INST_STATUS_LABEL[s] || s;
    return '<span class="demo-st s-' + cls + '">' + esc(label) + '</span>';
  }
  function instBadge(inst) {
    var label = INST_STATUS_LABEL[inst.statusKey] || inst.statusKey;
    return '<span class="demo-st s-' + inst.statusKey + '">' + esc(label) + '</span>';
  }
  function actorOf(e) {
    var p = e.payload || {};
    var a = p.actor || p.kind;
    if (a === 'human' || a === 'user') return '<span class="actor human">人工</span>';
    if (a === 'agent' || a === 'sim_agent' || a === 'simulated_agent') return '<span class="actor">模拟 Agent</span>';
    if (a === 'program' || a === 'compute' || a === 'calc') return '<span class="actor">程序计算</span>';
    if (e.phase === 'consensus' || e.phase === 'plan_confirm' || e.phase === 'publish' || e.phase === 'enable') return '<span class="actor human">人工</span>';
    if (field(e, 'capability_id')) return '<span class="actor">程序计算 · 模拟</span>';
    return '<span class="actor">模拟</span>';
  }
  function eventChips(e, opts) {
    opts = opts || {};
    var out = [];
    var c = field(e, 'capability_id'); if (c) out.push('<span class="chip demo-cap" title="能力编号">' + esc(c) + '</span>');
    var j = field(e, 'job_id'); if (j) out.push('<span class="chip demo-job" title="自动化作业号">作业 ' + esc(j) + '</span>');
    var o = field(e, 'operation_id'); if (o) out.push('<span class="chip demo-op" title="操作号">操作 ' + esc(o) + '</span>');
    var rc = field(e, 'receipt_id'); if (rc) out.push('<span class="chip demo-op" title="回执号">回执 ' + esc(rc) + '</span>');
    var sid = field(e, 'strategy_id'); if (sid) out.push('<span class="chip demo-cap" title="策略编号与修订号">策略 ' + esc(sid) + (field(e, 'revision_no') !== undefined ? ' · r' + esc(field(e, 'revision_no')) : '') + '</span>');
    return out.join('');
  }

  /* ---------------- 演示条 / 页签 ---------------- */
  function scenarioLabel(s) { return SCENARIO_LABEL[s] || (s ? String(s) : '—'); }
  function renderDemoBar() {
    var bar = document.getElementById('demoBar'); if (!bar) return;
    bar.hidden = false;
    if (DEMO.stateError) {
      bar.className = 'demo-bar err';
      bar.innerHTML = '<b class="db-tag">演示会话异常</b><span id="demoBarErr">' + esc(DEMO.stateError) + '</span><span class="db-sp"></span><button class="db-btn" id="demoRetryBar">重新读取</button>';
      var b = document.getElementById('demoRetryBar'); if (b) b.onclick = function () { fetchState(); };
      return;
    }
    var st = DEMO.state;
    if (!st) {
      bar.className = 'demo-bar';
      bar.innerHTML = '<b class="db-tag">演示数据（模拟）</b><span>正在读取同源演示会话 GET /demo/v1/state …</span>';
      return;
    }
    var n = project().instances.length;
    bar.className = 'demo-bar';
    bar.innerHTML = '<b class="db-tag">演示数据（模拟）</b>'
      + '<span class="db-scn">场景：' + esc(scenarioLabel(st.scenario)) + '</span><span class="db-sep"></span>'
      + '<span class="db-kv">会话 ' + esc(st.session_id) + ' · revision ' + esc(st.revision) + ' · 演示时钟 ' + esc(fmtAt(st.clock)) + '</span><span class="db-sep"></span>'
      + '<span class="db-kv">本场景实例 ' + n + ' 条</span>'
      + '<span class="db-sp"></span><span class="db-kv">只读投影 · 事件按 seq 归并 · 刷新不新增实例</span>';
  }
  function updateTabCount() {
    var c = document.getElementById('demoInstCount'); if (!c) return;
    try { c.textContent = DEMO.state ? String(project().instances.length) : '—'; } catch (e) { c.textContent = '—'; }
    var tt = document.getElementById('dtabTemplates'), ti = document.getElementById('dtabInstances');
    if (tt && ti) { tt.classList.toggle('on', DEMO.tab === 'templates'); ti.classList.toggle('on', DEMO.tab === 'instances'); }
  }
  function setTab(t) {
    DEMO.tab = t === 'instances' ? 'instances' : 'templates';
    var cf = document.getElementById('catFilters'), grid = document.getElementById('catGrid'), empty = document.getElementById('catEmpty'), inst = document.getElementById('demoInstances');
    updateTabCount();
    if (!cf || !grid || !empty || !inst) return;
    if (DEMO.tab === 'instances') {
      cf.hidden = true; grid.hidden = true; empty.hidden = true; inst.hidden = false;
      renderInstances();
    } else {
      inst.hidden = true; cf.hidden = false;
      if (typeof window.renderCatalog === 'function') { try { window.renderCatalog(); } catch (e) {} }
      else { grid.hidden = false; empty.hidden = false; }
    }
  }

  /* ---------------- 目录卡装饰（演示只读模板 + 实例数） ---------------- */
  function decorateCards() {
    var cards = document.querySelectorAll('#catGrid .card[data-flow]');
    Array.prototype.forEach.call(cards, function (card) {
      var fid = card.dataset.flow; var tpl = TPL_MAP[fid]; if (!tpl) return;
      var n = 0; try { n = instancesForFlow(fid).length; } catch (e) {}
      var vr = card.querySelector('.ver-row');
      var chip = card.querySelector('.chip.demo-ro');
      if (!chip && vr) { chip = document.createElement('span'); chip.className = 'chip demo-ro'; vr.insertBefore(chip, vr.firstChild); }
      if (chip) chip.textContent = '演示只读模板 · 实例 ' + n;
      var acts = card.querySelector('.card-actions');
      if (acts) {
        acts.innerHTML = '<button class="btn sm" data-demo-inst="' + esc(fid) + '">查看运行实例（' + n + '）</button>';
        var b = acts.querySelector('[data-demo-inst]');
        if (b) b.onclick = function (e) { e.stopPropagation(); setTab('instances'); };
      }
    });
  }

  /* ---------------- 运行实例列表 ---------------- */
  function phaseStates(inst) {
    var out = [];
    inst.tpl.phaseList.forEach(function (ph) {
      var evs = inst.events.filter(function (e) { return e.phase === ph; });
      if (!evs.length) { out.push({ phase: ph, status: null }); return; }
      // 最新事件（等待优先显示 waiting）
      var lastEv = null, waitEv = null;
      evs.forEach(function (e) { if (!lastEv || bySeq(e, lastEv) >= 0) lastEv = e; if (e.status === 'waiting' && (!waitEv || bySeq(e, waitEv) >= 0)) waitEv = e; });
      var st = lastEv.status || 'pending';
      if (waitEv && st !== 'succeeded' && st !== 'cancelled') st = 'waiting';
      if (inst.stoppedEv && inst.stoppedEv.phase === ph && (!lastEv || bySeq(inst.stoppedEv, lastEv) >= 0)) st = 'cancelled';
      out.push({ phase: ph, status: st });
    });
    return out;
  }
  function instCardHtml(inst) {
    var p = inst.last.payload || {};
    var ps = phaseStates(inst);
    var pipe = ps.map(function (x) {
      var cls = x.status ? ('s-' + ({ succeeded: 'succeeded', failed: 'failed', waiting: 'waiting', running: 'running', cancelled: 'stopped', pending: 'pending', unknown: 'unknown' }[x.status] || 'pending')) : 's-pending';
      var label = PHASE_LABEL[x.phase] || x.phase;
      return '<span class="demo-st ' + cls + '" title="' + esc((PHASE_LABEL[x.phase] || x.phase) + '：' + (x.status ? (STATUS_LABEL[x.status] || x.status) : '尚未进入')) + '">' + esc(label) + '</span>';
    }).join('');
    var extra = [];
    if (inst.branches.length) extra.push('并行取证 ' + inst.branches.length + ' 路');
    if (inst.auditFailed.length) extra.push('审计退回 ' + inst.auditFailed.length + ' 次');
    if (inst.repairs.length) extra.push('修复 ' + inst.repairs.length + ' 次');
    if (inst.rechecks.length) extra.push('复审 ' + inst.rechecks.length + ' 次');
    extra.push('作业 ' + inst.jobs.length + ' 条');
    extra.push('能力 ' + inst.caps.length + ' 个');
    var waitTxt = '';
    if (inst.statusKey === 'waiting' && inst.waitingEv) {
      waitTxt = '<div class="di-sum"><b>等待中：</b>' + esc(inst.waitingEv.summary || '') + (field(inst.waitingEv, 'phase') || inst.waitingEv.phase ? '（' + esc(PHASE_LABEL[inst.waitingEv.phase] || inst.waitingEv.phase) + '）' : '') + '</div>';
    }
    if (inst.statusKey === 'stopped' && inst.stoppedEv) {
      waitTxt = '<div class="di-sum"><b>已停止：</b>' + esc(inst.stoppedEv.summary || '') + '</div>';
    }
    return '<div class="demo-inst" data-run="' + esc(inst.runId) + '" tabindex="0" role="button" aria-label="查看流程实例 ' + esc(inst.runId) + '">'
      + '<div class="di-top"><span class="di-tpl">' + esc(inst.tpl.name) + '</span>'
      + '<span class="di-run" title="flow_run_id（实例唯一键）">' + esc(inst.runId) + '</span>'
      + instBadge(inst) + '<span class="chip demo-sim">模拟推演</span>'
      + '<span class="di-trace">trace ' + esc(inst.traceId || '—') + '</span></div>'
      + '<div class="di-sum">' + esc(inst.last.summary || '（无摘要）') + '</div>' + waitTxt
      + '<div class="di-top">' + pipe + '</div>'
      + '<div class="di-meta"><span>' + extra.map(function (x) { return '<b>' + esc(x) + '</b>'; }).join(' · ') + '</span>'
      + '<span>更新 ' + esc(fmtAt(inst.updatedAt)) + '</span>'
      + (field(inst.last, 'strategy_id') ? '<span>策略 ' + esc(field(inst.last, 'strategy_id')) + (field(inst.last, 'revision_no') ? ' r' + esc(field(inst.last, 'revision_no')) : '') + '</span>' : '')
      + '</div></div>';
  }
  function renderInstances() {
    var box = document.getElementById('demoInstances'); if (!box) return;
    if (DEMO.stateError) {
      box.innerHTML = '<div class="demo-empty"><div>' + esc(DEMO.stateError) + '</div><button class="btn sm" id="demoRetryBtn">重新读取演示状态</button></div>';
      var rb = document.getElementById('demoRetryBtn'); if (rb) rb.onclick = function () { fetchState(); };
      return;
    }
    if (!DEMO.state) { box.innerHTML = '<div class="demo-empty"><div>正在读取演示会话状态…</div></div>'; return; }
    var insts = project().instances;
    if (!insts.length) {
      box.innerHTML = '<div class="demo-empty"><div>当前场景（' + esc(scenarioLabel(DEMO.state.scenario)) + '）还没有流程实例。</div>'
        + '<div>实例由主线演示动作推进生成；本页只读投影，不新建实例，也不为尚未进入的步骤补造记录。</div></div>';
      return;
    }
    box.innerHTML = insts.map(instCardHtml).join('');
    Array.prototype.forEach.call(box.querySelectorAll('.demo-inst'), function (el) {
      el.onclick = function () { openInstance(el.dataset.run); };
      el.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openInstance(el.dataset.run); } };
    });
  }

  /* ---------------- 实例详情弹层 ---------------- */
  function host() {
    var h = document.getElementById('demoModalHost');
    if (!h) { h = document.createElement('div'); h.id = 'demoModalHost'; document.body.appendChild(h); }
    return h;
  }
  function closeDModal() { var h = document.getElementById('demoModalHost'); if (h) h.innerHTML = ''; }
  function openInstance(runId) {
    var inst = findInstance(runId);
    if (!inst) {
      if (typeof window.toast === 'function') { try { window.toast('未找到实例 ' + runId + '（可能演示场景已切换）；未新建记录', 'warn'); } catch (e) {} }
      return;
    }
    DEMO.modalRun = runId;
    renderDModal(inst);
  }
  function traceKeysHtml(inst) {
    var keys = ['plan_version', 'detail_id', 'revision_no', 'week_label', 'material', 'plant', 'vendor', 'role', 'strategy_id', 'flow_run_id', 'step_id', 'operation_id', 'job_id', 'capability_id', 'instance_id', 'receipt_id'];
    var vals = {};
    keys.forEach(function (k) { vals[k] = []; });
    inst.events.forEach(function (e) { keys.forEach(function (k) { var v = field(e, k); if (v !== undefined && v !== null && v !== '' && typeof v !== 'object') vals[k].push(String(v)); }); });
    keys.forEach(function (k) { vals[k] = uniq(vals[k]); });
    var rows = keys.filter(function (k) { return vals[k].length; }).map(function (k) {
      return '<div class="row"><span class="k">' + esc(k) + '</span><span class="v">' + esc(vals[k].join(' / ')) + '</span></div>';
    }).join('');
    return rows || '<div class="row"><span class="k">—</span><span class="v">事件未携带追踪字段</span></div>';
  }
  function waitingNoteHtml(inst) {
    if (!inst.waitingEv) return '';
    var ph = inst.waitingEv.phase;
    var p = inst.waitingEv.payload || {};
    var txt = inst.waitingEv.summary || '';
    if (ph === 'consensus') {
      return '<div class="dnote warn"><b>等待用户共识：</b>' + esc(txt) + '<br>共识确认在<b>共策台</b>完成（确认后由主线动作推进，本页收到 <code>demo.changed</code> 自动刷新）；流程页不重复确认、不提供审批按钮。'
        + '<button class="dbtn" data-demo-goto="policy">前往共策台</button></div>';
    }
    if (ph === 'plan_confirm' || ph === 'trial' && inst.tpl.flowId === 'flow.demo.match') {
      return '<div class="dnote warn"><b>等待业务确认：</b>' + esc(txt) + '<br>销售/计划员的业务确认在<b>产销工作台</b>对应周格或建议卡完成；流程页只记录与回查，<b>不重复审批</b>。'
        + '<button class="dbtn" data-demo-goto="supply">前往产销工作台</button></div>';
    }
    if (ph === 'publish' || ph === 'enable') {
      return '<div class="dnote warn"><b>等待人工发布/启用：</b>' + esc(txt) + '<br>发布与启用分离，人工在企业大脑/共策台发布并启用后才允许其他 Agent 使用；流程页不重复审批。</div>';
    }
    return '<div class="dnote warn"><b>等待中：</b>' + esc(txt) + '（阶段：' + esc(PHASE_LABEL[ph] || ph) + '）</div>';
  }
  function repairNoteHtml(inst) {
    var af = inst.auditFailed.length, rp = inst.repairs.length, rc = inst.rechecks.length;
    if (!inst.auditAll.length && !rp && !rc) return '';
    var tpl = inst.tpl;
    var tone = 'info', txt = '';
    if (af === 0) {
      txt = '<b>审计与复审：</b>审计正常通过（退回 0 次），不触发修复' + (rc ? '；复审记录 ' + rc + ' 条' : '') + '。';
      tone = 'ok';
    } else {
      var recheckOk = inst.rechecks.some(function (e) { return e.status === 'succeeded'; });
      var recheckFail = inst.rechecks.some(function (e) { return e.status === 'failed'; });
      txt = '<b>审计与复审：</b>审计退回 ' + af + ' 次；修复 ' + rp + ' 次（规则上限一次）；复审 ' + rc + ' 次'
        + (recheckOk ? '（复审通过）' : recheckFail ? '（复审未通过）' : '（复审尚未完成）') + '。';
      if (rp > 1) { txt += ' <b>注意：修复次数超过一次，与“最多修复一次”规则不符。</b>'; tone = 'err'; }
      else if (recheckFail && rc && !recheckOk) { txt += ' 复审仍失败：按规则停在此处，不自动再次修复。'; tone = 'err'; }
    }
    if (inst.stoppedEv) { txt += ' <b>实例已停止：</b>' + esc(inst.stoppedEv.summary || '后续步骤未执行') + '。'; tone = 'err'; }
      return '<div class="dnote ' + tone + '">' + txt + '</div>';
    }
  function timelineHtml(inst) {
    var sorted = inst.events.slice().sort(function (a, b) {
      var ia = PHASE_ORDER.indexOf(a.phase), ib = PHASE_ORDER.indexOf(b.phase);
      if (ia < 0) ia = 99; if (ib < 0) ib = 99;
      if (ia !== ib) return ia - ib;
      return bySeq(a, b);
    });
    return sorted.map(function (e) {
      var node = nodeOf(inst.tpl, field(e, 'step_id'));
      var chips = eventChips(e);
      var payload = e.payload && Object.keys(e.payload).length ? JSON.stringify(e.payload, null, 2) : '';
      return '<div class="ev">'
        + '<div class="ph"><span class="pname">' + esc(PHASE_LABEL[e.phase] || e.phase || '—') + '</span>' + badge(e.status) + '</div>'
        + '<div class="bd"><div class="l1">'
        + (field(e, 'step_id') ? '<span class="step">' + esc(field(e, 'step_id')) + (node ? ' · ' + esc(node.title) : '') + '</span>' : '')
        + actorOf(e) + '<span class="at">seq ' + esc(e.seq) + ' · ' + esc(fmtAt(e.at)) + '</span></div>'
        + '<div class="sum">' + esc(e.summary || '（无摘要）') + '</div>'
        + (chips ? '<div class="chips">' + chips + '</div>' : '')
        + (payload ? '<details><summary>事件载荷（inputs / outputs / evidence）</summary><pre>' + esc(payload) + '</pre></details>' : '')
        + '</div></div>';
    }).join('');
  }
  function chainHtml(inst) {
    var tpl = inst.tpl, cur = field(inst.last, 'step_id');
    var order = [];
    // 按边从 start 起做线性顺序（模板为链式）
    var byFrom = {}; (tpl.edges || []).forEach(function (e) { byFrom[e.from] = e.to; });
    var curId = 'start', guard = 0;
    while (curId && guard++ < 40) {
      order.push(curId);
      if (curId === 'end') break;
      curId = byFrom[curId];
    }
    if (order.length < tpl.nodes.length) tpl.nodes.forEach(function (n) { if (order.indexOf(n.id) < 0) order.push(n.id); });
    var parts = [];
    order.forEach(function (id, i) {
      var n = nodeOf(tpl, id); if (!n) return;
      var e = inst.stepLatest[id];
      var st = e ? (e.status || 'pending') : null;
      var stCls = st ? 's-' + ({ succeeded: 'succeeded', failed: 'failed', waiting: 'waiting', running: 'running', cancelled: 'stopped', pending: 'pending', unknown: 'unknown' }[st] || 'pending') : 's-pending';
      var job = e ? field(e, 'job_id') : '';
      var capId = e ? field(e, 'capability_id') : (n.capabilityId || '');
      parts.push('<div class="cn' + (id === cur ? ' cur' : '') + '" data-node="' + esc(id) + '">'
        + '<div class="ct">' + esc(n.title || id) + '</div>'
        + '<div class="cid">' + esc(id) + (capId ? ' · ' + esc(capId) : '') + '</div>'
        + (job ? '<div class="cid">作业 ' + esc(job) + '</div>' : '')
        + '<div class="cs"><span class="demo-st ' + stCls + '">' + esc(st ? (STATUS_LABEL[st] || st) : '尚未进入') + '</span></div>'
        + '</div>');
      if (i < order.length - 1) parts.push('<span class="arr">→</span>');
    });
    return parts.join('');
  }
  function otherTraceHtml(inst) {
    var all = (DEMO.state && DEMO.state.events) || [];
    var sc = DEMO.state.scenario;
    var others = all.filter(function (e) {
      return (e.scenario === sc || !e.scenario) && e.trace_id === inst.traceId && !field(e, 'flow_run_id');
    }).sort(bySeq);
    if (!others.length) return '';
    return '<div class="dm-sec"><h4>同 trace 上下游事件（其他模块，不在本流程实例内）<span class="cnt">' + others.length + '</span></h4><div class="dtrace-other">'
      + others.map(function (e) {
          return '<div class="ot"><span class="ph">' + esc(PHASE_LABEL[e.phase] || e.phase) + '</span>' + badge(e.status)
            + '<span>' + esc(e.summary || '') + '</span>'
            + (field(e, 'strategy_id') ? '<span class="chip demo-cap">' + esc(field(e, 'strategy_id')) + (field(e, 'revision_no') ? ' r' + esc(field(e, 'revision_no')) : '') + '</span>' : '')
            + '</div>';
        }).join('') + '</div></div>';
  }
  function detailHtml(inst) {
    var st = DEMO.state || {};
    var p = inst.last.payload || {};
    var waitPhase = inst.waitingEv ? inst.waitingEv.phase : '';
    var curNode = nodeOf(inst.tpl, field(inst.last, 'step_id'));
    var html = '<div class="dmask" id="dmask"><div class="dmodal" role="dialog" aria-modal="true" aria-label="流程实例详情">'
      + '<div class="dm-head"><div><div class="t">流程实例 · ' + esc(inst.tpl.name) + ' ' + instBadge(inst) + '<span class="chip demo-sim">演示数据（模拟）</span></div>'
      + '<div class="s">flow_run_id ' + esc(inst.runId) + ' · trace_id ' + esc(inst.traceId || '—') + ' · ' + esc(inst.tpl.flowId) + ' v' + esc(inst.tpl.version) + '（只读模板）</div></div>'
      + '<button class="dm-close" id="dmClose">关闭</button></div>'
      + '<div class="dm-body">';
    // 摘要
    html += '<div class="dm-sec"><h4>实例摘要<span class="cnt">实例按 flow_run_id 唯一</span></h4><div class="dkv">'
      + '<div class="row"><span class="k">flow_run_id</span><span class="v">' + esc(inst.runId) + '</span></div>'
      + '<div class="row"><span class="k">trace_id</span><span class="v">' + esc(inst.traceId || '—') + '</span></div>'
      + '<div class="row"><span class="k">模板</span><span class="v">' + esc(inst.tpl.name + '（' + inst.tpl.flowId + '@v1）') + '</span></div>'
      + '<div class="row"><span class="k">场景</span><span class="v">' + esc(scenarioLabel(st.scenario)) + '</span></div>'
      + '<div class="row"><span class="k">最近阶段/步骤</span><span class="v">' + esc((PHASE_LABEL[inst.last.phase] || inst.last.phase || '—') + (field(inst.last, 'step_id') ? ' · ' + field(inst.last, 'step_id') + (curNode ? ' ' + curNode.title : '') : '')) + '</span></div>'
      + '<div class="row"><span class="k">最近更新</span><span class="v">' + esc(fmtAt(inst.updatedAt)) + '</span></div>'
      + '<div class="row"><span class="k">会话 revision</span><span class="v">' + esc(st.revision) + ' · 演示时钟 ' + esc(fmtAt(st.clock)) + '</span></div>'
      + '<div class="row"><span class="k">并行取证 / 作业 / 能力</span><span class="v">' + inst.branches.length + ' 路 / ' + inst.jobs.length + ' 条 / ' + inst.caps.length + ' 个</span></div>'
      + '</div></div>';
    // 等待/停止/修复摘要
    html += waitingNoteHtml(inst) + repairNoteHtml(inst);
    if (inst.stoppedEv && inst.statusKey === 'stopped') {
      html += '<div class="dnote err"><b>实例已停止：</b>' + esc(inst.stoppedEv.summary || '') + '（阶段：' + esc(PHASE_LABEL[inst.stoppedEv.phase] || inst.stoppedEv.phase) + '）停止后未执行的步骤不预造记录。</div>';
    }
    // 并行取证
    if (inst.branches.length) {
      html += '<div class="dm-sec"><h4>并行取证<span class="cnt">' + inst.branches.length + ' 路 · 同一事件族并行，按 trace 归并</span></h4><div class="dpar">'
        + inst.branches.map(function (b) {
            var le = b.latest, pp = le.payload || {};
            return '<div class="pcard"><div class="ph"><span class="pn">' + esc(b.name) + '</span>' + badge(le.status)
              + (b.events.length > 1 ? '<span class="chip demo-op">更新 ' + b.events.length + ' 次</span>' : '') + '</div>'
              + '<div class="ps">' + esc(le.summary || '') + '</div>'
              + '<div class="ph">' + eventChips(le) + '</div>'
              + (Object.keys(pp).length ? '<details><summary>分支事件载荷</summary><pre>' + esc(JSON.stringify(pp, null, 2)) + '</pre></details>' : '')
              + '</div>';
          }).join('') + '</div></div>';
    }
    // 上下游 trace 链
    html += '<div class="dm-sec"><h4>上下游 trace（按模板连线）<span class="cnt">当前：' + esc(field(inst.last, 'step_id') || '—') + ' ' + esc(curNode ? curNode.title : '') + '</span></h4><div class="dchain">' + chainHtml(inst) + '</div></div>';
    // 追踪键
    html += '<div class="dm-sec"><h4>统一 trace 标识（均取自同一事件 payload）<span class="cnt">缺失即不显示</span></h4><div class="dkv">' + traceKeysHtml(inst) + '</div></div>';
    // 时间线
    html += '<div class="dm-sec"><h4>步骤时间线<span class="cnt">' + inst.events.length + ' 条事件 · 按阶段与 seq 归并，保留历史</span></h4><div class="dtl">' + timelineHtml(inst) + '</div></div>';
    html += otherTraceHtml(inst);
    html += '<div class="dnote info">数据来源：同源演示会话 <code>GET /demo/v1/state</code>（session ' + esc(st.session_id) + ' · revision ' + esc(st.revision) + ' · scenario ' + esc(st.scenario) + '）。本页为模拟推演，不调用真实模型、不连接原编排服务；点「前往共策台/产销工作台」只切换主入口页签，不在此页审批。</div>';
    html += '</div></div></div>';
    return html;
  }
  function renderDModal(inst) {
    var h = host();
    h.innerHTML = detailHtml(inst);
    var c = document.getElementById('dmClose'); if (c) c.onclick = closeDModal;
    var mask = document.getElementById('dmask'); if (mask) mask.addEventListener('click', function (e) { if (e.target.id === 'dmask') closeDModal(); });
    Array.prototype.forEach.call(h.querySelectorAll('[data-demo-goto]'), function (b) {
      b.onclick = function () {
        var to = b.dataset.demoGoto;
        try {
          if (to === 'policy') window.parent.postMessage({ wk: 'policy' }, location.origin);
          window.parent.postMessage({ wk: to }, location.origin);
        } catch (e) {}
        if (typeof window.toast === 'function') { try { window.toast('已请求主入口切换到' + (to === 'policy' ? '共策台' : '产销工作台') + '；确认请在该页面完成，流程页不重复审批', 'ok'); } catch (e) {} }
      };
    });
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && DEMO.modalRun) { DEMO.modalRun = null; closeDModal(); } });

  /* ---------------- 画布节点详情里的演示记录 ---------------- */
  function augmentProps() {
    var props = document.getElementById('props'); if (!props) return;
    var body = props.querySelector('.props-body'); if (!body) return;
    var tpl = TPL_MAP[DEMO.openFlowId];
    var sel = document.querySelector('#nodes .node.selected');
    var old = props.querySelector('#demoNodeTrace');
    if (!tpl || !sel || !nodeOf(tpl, sel.dataset.node)) { if (old) old.remove(); return; }
    var nodeId = sel.dataset.node; var node = nodeOf(tpl, nodeId);
    var sig = [tpl.flowId, nodeId, DEMO.state ? (DEMO.state.scenario + '#' + DEMO.state.revision + '#' + DEMO.state.events.length) : 'none', DEMO.stateError ? 'err' : 'ok'].join('|');
    if (old && old.dataset.sig === sig) return; // 已渲染同一节点同一状态，避免观察器自触发循环
    if (old) old.remove();
    var wrap = document.createElement('div'); wrap.id = 'demoNodeTrace'; wrap.dataset.sig = sig;
    // 放在节点头部与配置区之间，进入节点即可看到；原配置区继续保留在下方
    var place = function () { props.insertBefore(wrap, body); };
    var html = '<div class="dn-title">演示实例记录（模拟）· 节点 ' + esc(nodeId) + '</div>';
    if (DEMO.stateError) {
      html += '<div class="dn-empty">' + esc(DEMO.stateError) + '</div>';
      wrap.innerHTML = html; place(); return;
    }
    if (!DEMO.state) { html += '<div class="dn-empty">正在读取演示会话状态…</div>'; wrap.innerHTML = html; place(); return; }
    var insts = instancesForFlow(tpl.flowId);
    var rows = [];
    insts.forEach(function (inst) {
      inst.events.forEach(function (e) {
        if (field(e, 'step_id') !== nodeId) return;
        rows.push({ inst: inst, ev: e });
      });
    });
    if (!rows.length) {
      if (node.type === 'start' || node.type === 'end') {
        html += '<div class="dn-empty">起点/终点节点不产生作业或能力调用记录。</div>';
      } else {
        html += '<div class="dn-empty">本节点在当前场景（' + esc(scenarioLabel(DEMO.state.scenario)) + '）尚未进入执行，不预造记录。</div>';
      }
      wrap.innerHTML = html; place(); return;
    }
    html += rows.map(function (r) {
      var e = r.ev;
      var chips = eventChips(e);
      return '<div class="dn-inst"><div class="dn-h"><button class="dn-run" data-run="' + esc(r.inst.runId) + '" title="查看实例详情">' + esc(r.inst.runId) + '</button>'
        + '<span class="chip demo-op">' + esc(PHASE_LABEL[e.phase] || e.phase) + '</span>' + badge(e.status) + '</div>'
        + '<div class="dn-sum">' + esc(e.summary || '') + '</div>'
        + (chips ? '<div class="dn-chips">' + chips + '</div>' : '<div class="dn-sum" style="font-size:11px;color:#6b7f9b">该事件未关联作业或能力编号（人工步骤不伪造）</div>')
        + '</div>';
    }).join('');
    html += '<div class="dn-empty" style="border-style:solid">节点关联的作业号 job_id、能力编号 capability_id、操作号 operation_id 均取自同一事件 payload；未携带则不显示。节点层级的能力引用：' + esc(node.capabilityId || '（人工节点）') + '</div>';
    wrap.innerHTML = html; place();
    Array.prototype.forEach.call(wrap.querySelectorAll('.dn-run'), function (b) { b.onclick = function () { openInstance(b.dataset.run); }; });
  }

  /* ---------------- 虚拟 /api/*（绝不转发旧编排服务） ---------------- */
  function jsonResp(obj) {
    return new Response(JSON.stringify(obj), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  }
  function ok(data) { return jsonResp({ ok: true, data: data }); }
  function fail(msg) { return jsonResp({ ok: false, error: msg }); }
  var READONLY_MSG = '演示模式只读：本页不连接原编排服务，不保存草稿、不发布流程、不发起试运行，也不调用 AI 共建服务；流程模板为预置只读，实例由主线演示动作（/demo/v1/action）推进生成。';

  function demoFlowsCatalog() {
    var insts = DEMO.state ? project().instances : [];
    var clock = DEMO.state && DEMO.state.clock ? DEMO.state.clock : '';
    return TEMPLATES.map(function (t) {
      var n = insts.filter(function (i) { return i.tpl.flowId === t.flowId; }).length;
      return {
        flowId: t.flowId, name: t.name, purpose: t.purpose, creationSource: 'manual',
        published: { version: t.version, status: 'published', publishedAt: clock },
        draft: null,
        versions: [{ version: t.version, status: 'published', publishedAt: clock }],
        calls: [], callerCount: 0, updatedAt: clock,
        demo: { readonly: true, template: true, instanceCount: n }
      };
    });
  }
  function runSummary(inst) {
    return {
      runId: inst.runId, flowId: inst.tpl.flowId, version: inst.tpl.version, status: inst.statusKey,
      mode: 'demo', createdAt: inst.events[0].at, updatedAt: inst.updatedAt, summary: inst.last.summary || '',
      traceId: inst.traceId, scenario: DEMO.state ? DEMO.state.scenario : ''
    };
  }
  function runDetail(inst) {
    return {
      runId: inst.runId, flowId: inst.tpl.flowId, version: inst.tpl.version, status: inst.statusKey, mode: 'demo',
      steps: inst.events.map(function (e) {
        return {
          id: e.seq, nodeId: field(e, 'step_id') || e.phase, phase: e.phase, status: e.status, title: e.summary || '',
          agent: field(e, 'capability_id') || '', ts: e.at, operationId: field(e, 'operation_id') || '',
          output: e.payload || {}, realTimestamp: e.at
        };
      })
    };
  }

  function handleApi(pathname, search, init) {
    var method = String((init && init.method) || 'GET').toUpperCase();
    var body = null;
    try { body = init && init.body ? JSON.parse(init.body) : null; } catch (e) {}
    // 只读拒绝所有写操作
    if (method !== 'GET' && method !== 'HEAD') {
      return fail(READONLY_MSG);
    }
    var p = pathname.replace(/\/+$/, '');
    if (p === '/api/health') return ok({ ok: true, demo: true, name: '产销滚动计划演示 · 02 编排（模拟会话）' });
    if (p === '/api/capabilities') return ok(CAPS);
    if (p === '/api/catalog/status') return ok({ configured: false, available: true, sources: [], demo: true });
    if (p === '/api/cobuild/status') return ok({ available: true, modelConnected: true, isMock: true, notice: '演示环境：模拟模型（无真实大模型调用）；AI 共建在共策台完成，本页 AI 共建入口保留但不发起提案。' });
    if (p === '/api/judge/status') return ok({ reachable: true, note: '演示环境：模拟审计（预置分支；正常与退回修复均由主线演示动作驱动）' });
    if (p === '/api/flows') return ok(demoFlowsCatalog());

    var m = /^\/api\/flows\/([^/]+)\/(published|draft|layout|calls|callers|impact|upgrade-preview|validate|publish|versions)(?:\/([^/]+))?$/.exec(p);
    if (m) {
      var fid = decodeURIComponent(m[1]), act = m[2], arg = m[3] ? decodeURIComponent(m[3]) : '';
      var tpl = TPL_MAP[fid];
      if (!tpl) return fail('演示环境只有三个预置只读模板（策略共建 / 策略匹配与消费 / 策略运行监控），没有流程 ' + fid);
      if (act === 'published') {
        if (String(arg) !== String(tpl.version)) return fail('模板 ' + fid + ' 没有发布版本 v' + arg + '（只读模板仅 v' + tpl.version + '）');
        DEMO.openFlowId = fid;
        var def = templateDef(tpl);
        if (DEMO.state && DEMO.state.clock) def.publishedAt = DEMO.state.clock;
        return ok(def);
      }
      if (act === 'draft') return fail('只读模板没有草稿；演示环境不修改预置模板。');
      if (act === 'layout') return ok({ nodes: clone(tpl.layout), edges: [], snapshot: true });
      if (act === 'calls') return ok([]);
      if (act === 'callers') return ok({ callers: [], total: 0 });
      if (act === 'versions') return ok([{ version: tpl.version, status: 'published' }]);
      return fail('演示环境未提供该接口：' + pathname + '（不转发原编排服务）');
    }
    if (p === '/api/runs') {
      var fm = /[?&]flowId=([^&]+)/.exec(search || '');
      var list = DEMO.state ? project().instances : [];
      if (fm) { var f = decodeURIComponent(fm[1]); list = list.filter(function (i) { return i.tpl.flowId === f; }); }
      return ok(list.map(runSummary));
    }
    var rm = /^\/api\/runs\/([^/]+)(?:\/(.*))?$/.exec(p);
    if (rm) {
      var rid = decodeURIComponent(rm[1]), sub = rm[2] || '';
      var inst = DEMO.state ? findInstance(rid) : null;
      if (!inst) return fail('演示会话中未找到实例 ' + rid + '（当前场景 ' + (DEMO.state ? DEMO.state.scenario : '未加载') + '）');
      if (!sub) return ok(runDetail(inst));
      return fail('演示环境未提供该运行子接口：' + pathname + '（不转发原编排服务）');
    }
    if (p === '/api/cobuild/propose' || p === '/api/cobuild/edit' || p === '/api/cobuild/merge') {
      return fail('演示环境：AI 共建对话在共策台完成；本页不调用原 AI 服务，不生成草稿。');
    }
    return fail('演示模式：接口 ' + pathname + ' 不在演示契约中（不转发原编排服务，不回退示例数据）');
  }

  if (REAL_FETCH) {
    window.fetch = function (input, init) {
      var raw = '';
      try { raw = typeof input === 'string' ? input : (input && input.url) || ''; } catch (e) {}
      var u = null;
      try { u = new URL(raw, location.href); } catch (e) {}
      if (u && u.pathname.indexOf('/api/') === 0) {
        // 无论 S.base 指向哪里（含旧编排端口），/api/* 一律本地虚拟应答，绝不出站。
        // 若首次 state 仍在途，等它落定再应答目录/流程定义，避免首屏实例数与时钟不一致。
        var pending = DEMO.inflight || Promise.resolve();
        return pending.then(function () { return handleApi(u.pathname, u.search, init); });
      }
      return REAL_FETCH(input, init);
    };
  }

  /* ---------------- 演示器 UI 绑定与观察 ---------------- */
  function initUi() {
    // 隐藏原服务端地址与检测按钮（演示不接原服务）
    var bi = document.getElementById('baseInput'); if (bi) bi.style.display = 'none';
    var pb = document.getElementById('probeBtn'); if (pb) pb.style.display = 'none';
    Array.prototype.forEach.call(document.querySelectorAll('[data-dev-note]'), function (el) {
      if (el.tagName === 'SMALL') el.textContent = '产销演示 v1.0 · 模拟数据（只读）';
    });
    var tabs = document.getElementById('demoTabs'); if (tabs) tabs.hidden = false;
    var tt = document.getElementById('dtabTemplates'), ti = document.getElementById('dtabInstances');
    if (tt) tt.onclick = function () { setTab('templates'); };
    if (ti) ti.onclick = function () { setTab('instances'); };
    // 设计器顶部演示条
    var cw = document.querySelector('#designerView .canvas-wrap');
    if (cw && !cw.querySelector('.demo-designer-bar')) {
      var bar = document.createElement('div'); bar.className = 'demo-designer-bar'; bar.id = 'demoDesignerBar';
      bar.innerHTML = '<b>演示只读模板</b><span id="demoDName">—</span><span>· 点击画布节点，右侧属性面板上方显示该节点在演示实例中的记录（含关联作业与能力编号），原配置区保留在下方</span>'
        + '<span style="flex:1"></span><button class="db-btn" id="demoToInstances">返回目录看运行实例</button>';
      cw.insertBefore(bar, cw.firstChild);
      var b = document.getElementById('demoToInstances');
      if (b) b.onclick = function () { var bk = document.getElementById('backCatBtn'); if (bk) bk.click(); setTab('instances'); };
    }
    // 观察原页面渲染，追加演示装饰（不修改 app.js 逻辑）
    var grid = document.getElementById('catGrid');
    if (grid) new MutationObserver(function () { decorateCards(); }).observe(grid, { childList: true });
    var props = document.getElementById('props');
    if (props) new MutationObserver(function () { augmentProps(); }).observe(props, { childList: true });
    var ro = document.getElementById('roBar');
    if (ro) new MutationObserver(function () { styleRoBar(); }).observe(ro, { childList: true, attributes: true, attributeFilter: ['hidden'] });
    var wf = document.getElementById('wfNameText');
    if (wf) new MutationObserver(function () { updateDesignerBar(); }).observe(wf, { childList: true, characterData: true, subtree: true });
    ['designerView', 'saveBtn'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) new MutationObserver(function () { syncDesignerChrome(); }).observe(el, { attributes: true, attributeFilter: ['hidden'] });
    });
    var chip = document.getElementById('connChip');
    if (chip) {
      if (chip.textContent === '服务端在线') chip.textContent = '演示会话在线';
      new MutationObserver(function () { if (chip.textContent === '服务端在线') chip.textContent = '演示会话在线'; }).observe(chip, { childList: true, characterData: true, subtree: true });
    }
    updateDesignerBar();
    syncDesignerChrome();
    renderDemoBar(); updateTabCount();
    decorateCards();
    if (DEMO.tab === 'instances') renderInstances();
  }
  function updateDesignerBar() {
    var el = document.getElementById('demoDName'); if (!el) return;
    var tpl = TPL_MAP[DEMO.openFlowId];
    el.textContent = tpl ? ('｜' + tpl.name + '（' + tpl.flowId + ' · v' + tpl.version + '）') : '';
    syncDesignerChrome();
  }
  // 只读模板查看态：隐藏「试运行 / AI 共建」等写入口（原草稿编辑态保持基线行为）
  function syncDesignerChrome() {
    var dv = document.getElementById('designerView'); if (!dv) return;
    var save = document.getElementById('saveBtn');
    var editingDraft = save && !save.hidden; // 可编辑草稿（如「人工创建」入口）时保存按钮可见
    var isTplView = !dv.hidden && !!TPL_MAP[DEMO.openFlowId] && !editingDraft;
    ['trialBtn', 'cobuildBtn'].forEach(function (id) {
      var b = document.getElementById(id); if (!b) return;
      b.style.display = isTplView ? 'none' : '';
    });
  }
  function styleRoBar() {
    var bar = document.getElementById('roBar'); if (!bar || bar.hidden) return;
    var tpl = TPL_MAP[DEMO.openFlowId]; if (!tpl) return;
    var want = '<span><b>演示只读模板 ｜ ' + esc(tpl.name) + ' v' + esc(tpl.version) + '</b>：模板节点固定只读，不保存、不发布、不在此试运行；运行实例、关联作业 job_id 与能力编号 capability_id 全部来自演示会话事件（模拟）。返回目录看「运行实例」。</span>';
    if (bar.innerHTML !== want) { bar.className = 'ro-bar'; bar.innerHTML = want; }
  }

  /* ---------------- 重新激活 / 父窗口消息 -> 重读（不轮询） ---------------- */
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') fetchState(); });
  window.addEventListener('pageshow', function () { fetchState(); });
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin) return;
    var d = e.data || {};
    if (d.type === 'demo.changed') fetchState();
  });
  document.addEventListener('DOMContentLoaded', initUi);

  // 启动：先读一次状态
  fetchState();

  // 暴露只读调试句柄（供验证脚本读取投影；不提供写操作）
  window.DEMO_FLOW = {
    templates: function () { return TEMPLATES.map(function (t) { return { flowId: t.flowId, name: t.name, version: t.version, nodes: t.nodes.length }; }); },
    snapshot: function () {
      var p = project();
      return {
        state: DEMO.state ? { session_id: DEMO.state.session_id, revision: DEMO.state.revision, scenario: DEMO.state.scenario, clock: DEMO.state.clock, events: DEMO.state.events.length } : null,
        error: DEMO.stateError, tab: DEMO.tab, openFlowId: DEMO.openFlowId, modalRun: DEMO.modalRun,
        instances: p.instances.map(function (i) {
          return {
            runId: i.runId, flowId: i.tpl.flowId, template: i.tpl.name, status: i.statusKey, traceId: i.traceId,
            branches: i.branches.map(function (b) { return b.name; }), auditFailed: i.auditFailed.length, repairs: i.repairs.length, rechecks: i.rechecks.length,
            jobs: i.jobs, caps: i.caps, ops: i.ops, waitingPhase: i.waitingEv ? i.waitingEv.phase : null, stopped: !!i.stoppedEv
          };
        })
      };
    }
  };
})();