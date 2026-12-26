/* ============================================================================
 * 任务 21B · 指标共建组件（负责人指定双栏 · 可嵌入正式平台）
 * 文件：assets/metric-cobuild.js
 * 导出：window.MetricCoBuild.mount(host, snapshot, actions) -> { update, destroy }
 *
 * 边界：
 *   - 只消费 snapshot（只读）与 actions.send；不写存储、不做计算、不接大模型。
 *   - 语言服务未接时保留原话，只提供直接维护路径；不套行业模板、不假生成、不假试算。
 *   - 计算依赖只从 model.nodes / inputs / scope 派生；关系语义只从 catalog.relations 读取。
 *   - 同一指标只有一份计算定义；本组件维护候选模型，经 actions.send 由宿主确认。
 * ==========================================================================*/
(function (g) {
  'use strict';

  var OPS = [
    { key: 'divide', label: '相除（比率）', arity: 2, roles: ['numerator', 'denominator'] },
    { key: 'sum', label: '求和', arity: 1, roles: ['value'] },
    { key: 'avg', label: '平均', arity: 1, roles: ['value'] },
    { key: 'count', label: '计数', arity: 1, roles: ['value'] },
    { key: 'distinctCount', label: '去重计数', arity: 1, roles: ['value'] },
    { key: 'subtract', label: '相减', arity: 2, roles: ['left', 'right'] },
    { key: 'multiply', label: '相乘', arity: 2, roles: ['left', 'right'] },
    { key: 'add', label: '相加', arity: 2, roles: ['left', 'right'] }
  ];
  var ROLE_LABEL = {
    numerator: '分子', denominator: '分母', value: '数值', left: '左值', right: '右值',
    start: '起点', end: '终点', group: '分组', relation: '关系', filter: '条件'
  };
  var PERIODS = ['不限时间', '最近 7 天', '最近 30 天', '最近 90 天', '本月', '上月', '本季度', '本年'];
  /* 过滤运算符：取值与 metric-core 的计算约定一致，界面显示中文符号 */
  var FILTER_OPS = [
    { key: '=', label: '=' }, { key: '!=', label: '≠' }, { key: '>', label: '>' }, { key: '>=', label: '≥' },
    { key: '<', label: '<' }, { key: '<=', label: '≤' }, { key: 'in', label: '包含于' }, { key: 'notin', label: '不包含于' }
  ];
  var OP_ALIAS = { '≠': '!=', '>= ': '>=', '≥': '>=', '≤': '<=', '==': '=', '包含': 'in', '不包含': 'notin' };
  function normOp(op) { var k = String(op === undefined || op === null || op === '' ? '=' : op); return OP_ALIAS[k] || k; }
  function opLabel(op) { var k = normOp(op); for (var i = 0; i < FILTER_OPS.length; i++) if (FILTER_OPS[i].key === k) return FILTER_OPS[i].label; return k; }

  /* ---------- 基础工具 ---------- */
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function clone(o) { return o === undefined || o === null ? o : JSON.parse(JSON.stringify(o)); }
  function flat(s) { return String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function svg(inner) { return '<svg class="mcb-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>'; }
  var ICON = {
    pie: svg('<circle cx="12" cy="12" r="9"></circle><path d="M12 3v9l7 4"></path>'),
    pen: svg('<path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path>'),
    comment: svg('<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4L7 21l.5-3.4A8.4 8.4 0 1 1 21 11.5z"></path>'),
    mic: svg('<path d="M12 2a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3z"></path><path d="M19 10v1a7 7 0 0 1-14 0v-1"></path><path d="M12 18v3"></path>'),
    left: svg('<path d="M15 5l-7 7 7 7"></path>'),
    right: svg('<path d="M9 5l7 7-7 7"></path>'),
    plus: svg('<path d="M12 5v14M5 12h14"></path>'),
    robot: svg('<rect x="4" y="7" width="16" height="12" rx="3"></rect><path d="M12 3v4"></path><circle cx="9" cy="13" r="1.2" fill="currentColor" stroke="none"></circle><circle cx="15" cy="13" r="1.2" fill="currentColor" stroke="none"></circle>'),
    file: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"></path><path d="M14 3v5h5"></path><path d="M9 13h6M9 17h4"></path>'),
    code: svg('<path d="M9 18l-5-6 5-6"></path><path d="M15 6l5 6-5 6"></path>'),
    db: svg('<ellipse cx="12" cy="6" rx="7" ry="3"></ellipse><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"></path><path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"></path>'),
    cal: svg('<rect x="4" y="5" width="16" height="16" rx="2"></rect><path d="M8 3v4M16 3v4M4 11h16"></path>'),
    filter: svg('<path d="M3 5h18l-7 8v6l-4-2v-4z"></path>'),
    calc: svg('<rect x="5" y="3" width="14" height="18" rx="2"></rect><path d="M8 8h8M8 12h2M12 12h.01M16 12h.01M8 16h2M12 16h.01M16 16h.01"></path>'),
    link: svg('<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"></path><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"></path>'),
    save: svg('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><path d="M17 21v-8H7v8M7 3v5h8"></path>'),
    tag: svg('<path d="M20.6 13.4 12 22l-9-9V4a1 1 0 0 1 1-1h9z"></path><circle cx="7.5" cy="7.5" r="1.5"></circle>'),
    canvas: svg('<rect x="3" y="4" width="7" height="6" rx="1.4"></rect><rect x="14" y="14" width="7" height="6" rx="1.4"></rect><path d="M10 7h4a2 2 0 0 1 2 2v5"></path><path d="M7 10v5a2 2 0 0 0 2 2h5"></path>')
  };
  var ROUND_LABEL = { generate: '生成', discuss: '共建', correct: '修正', apply: '修订', save: '保存', resume: '续谈' };

  /* ---------- 模型派生（只读，不写回） ---------- */
  function byId(model, id) { var ns = (model && model.nodes) || []; for (var i = 0; i < ns.length; i++) if (ns[i].id === id) return ns[i]; return null; }
  function objOf(cat, id) { var a = (cat && cat.objects) || []; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function attrOf(cat, objectId, attrId) { var o = objOf(cat, objectId); if (!o) return null; var a = o.attrs || []; for (var i = 0; i < a.length; i++) if (a[i].id === attrId) return a[i]; return null; }
  function metricOf(cat, id) { var a = (cat && cat.metrics) || []; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function relOf(cat, id) { var a = (cat && cat.relations) || []; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function opMeta(op) { for (var i = 0; i < OPS.length; i++) if (OPS[i].key === op) return OPS[i]; return null; }
  function roleLabel(role) { return ROLE_LABEL[role] || role || '操作数'; }

  function labelOf(cat, n) {
    if (!n) return '（缺失节点）';
    if (n.kind === 'field') { var a = attrOf(cat, n.objectId, n.attrId); return (a && a.name) || n.name || '（待绑定字段）'; }
    if (n.kind === 'metric') { var m = metricOf(cat, n.metricId); return ((m && m.name) || n.name || '（公共指标）') + (n.version ? '@' + n.version : ''); }
    return n.name || (opMeta(n.op) ? opMeta(n.op).label : (n.op || '运算'));
  }
  /* 从 output 可达的有效节点（含环保护） */
  function reachable(model) {
    var out = [], seen = {};
    function walk(id, depth) {
      if (!id || depth > 40 || seen[id]) return;
      seen[id] = 1;
      var n = byId(model, id); if (!n) return;
      (n.inputs || []).forEach(function (i) { walk(i.node, depth + 1); });
      out.push(n);
    }
    if (model && model.output) walk(model.output, 0);
    return out;
  }
  function firstFieldBelow(model, id, depth) {
    depth = depth || 0;
    var n = byId(model, id); if (!n || depth > 40) return null;
    if (n.kind === 'field' || n.kind === 'metric') return n;
    var ins = n.inputs || [];
    for (var i = 0; i < ins.length; i++) { var f = firstFieldBelow(model, ins[i].node, depth + 1); if (f) return f; }
    return null;
  }
  /* 公式：优先用户文字，其次由运算派生 */
  function derivedFormula(model, cat) {
    if (!model || !model.output) return '（尚未定义运算）';
    var guard = {};
    function expr(id, depth) {
      if (depth > 24) return '…';
      var n = byId(model, id); if (!n) return '（缺失节点）';
      if (guard[id]) return labelOf(cat, n);
      guard[id] = 1;
      var args = (n.inputs || []).map(function (i) { return expr(i.node, depth + 1); });
      var r;
      if (n.kind === 'field' || n.kind === 'metric') r = labelOf(cat, n);
      else if (n.op === 'divide') r = args[0] + ' / ' + args[1];
      else if (n.op === 'subtract') r = args[0] + ' − ' + args[1];
      else if (n.op === 'multiply') r = args[0] + ' × ' + args[1];
      else if (n.op === 'add') r = args[0] + ' + ' + args[1];
      else if (n.op === 'sum') r = 'SUM(' + (args[0] || '') + ')';
      else if (n.op === 'avg') r = 'AVG(' + (args[0] || '') + ')';
      else if (n.op === 'count') r = 'COUNT(' + (args[0] || '') + ')';
      else if (n.op === 'distinctCount') r = 'COUNT(DISTINCT ' + (args[0] || '') + ')';
      else r = (n.op ? String(n.op).toUpperCase() : '运算') + '(' + args.join(', ') + ')';
      delete guard[id];
      return r;
    }
    return expr(model.output, 0);
  }
  function formulaText(model, cat) { return flat((model && model.formulaText) || '') || derivedFormula(model, cat); }

  function sourcesOf(model, cat) {
    var names = [], seen = {};
    reachable(model).forEach(function (n) {
      if (n.kind !== 'field' || !n.objectId) return;
      var o = objOf(cat, n.objectId); var nm = (o && o.name) || n.objectId;
      if (!seen[nm]) { seen[nm] = 1; names.push(nm); }
    });
    return names.length ? names.join(' + ') : '尚未绑定数据对象';
  }
  function aggTextOf(model, cat) {
    var o = byId(model, model && model.output);
    if (!o) return '—';
    if (o.kind === 'op') {
      var meta = opMeta(o.op);
      if (meta && meta.arity === 2) {
        var args = (o.inputs || []).map(function (i) { return labelOf(cat, byId(model, i.node)); });
        return args.join(' ÷ ') + (meta.key === 'divide' ? '' : '（' + meta.label + '）');
      }
      return meta ? meta.label : String(o.op || '运算');
    }
    return labelOf(cat, o);
  }
  function windowOf(model) {
    var w = null;
    reachable(model).forEach(function (n) { var x = n.scope && n.scope.window; if (!w && x && (x.label || x.field || x.from || x.to)) w = x; });
    return w || null;
  }
  function filterOwner(model) {
    var list = reachable(model), found = null;
    for (var i = 0; i < list.length; i++) { var f = list[i].scope && list[i].scope.filters; if (f && f.length) { found = list[i]; break; } }
    return found || byId(model, model && model.output) || list[list.length - 1] || null;
  }
  function filtersOf(model) { var o = filterOwner(model); return (o && o.scope && o.scope.filters) || []; }
  function filterText(cat, filters) {
    return (filters || []).filter(function (f) { return f && (f.attrId || f.objectId); }).map(function (f) {
      var a = attrOf(cat, f.objectId, f.attrId);
      return ((a && a.name) || f.name || f.attrId || '（待选字段）') + ' ' + opLabel(f.op) + ' ' + (f.value === undefined || f.value === '' ? '…' : f.value);
    }).join(' AND ');
  }
  /* 实际采用的关系（只读 catalog.relations；不按名称/同键自动替换） */
  function usedRelations(model, cat, lineage) {
    var out = [], seen = {};
    (Array.isArray(lineage) ? lineage : []).forEach(function (e) {
      if (!e || e.kind !== 'boundTo' || e.role !== 'relation') return;
      var rid = e.target && e.target.id;
      if (!rid || seen[rid + '|' + e.subject]) return;
      seen[rid + '|' + e.subject] = 1;
      out.push({ nodeId: e.subject, node: byId(model, e.subject), relation: relOf(cat, rid), relationId: rid });
    });
    reachable(model).forEach(function (n) {
      var rid = n.scope && n.scope.relationId;
      if (!rid || seen[rid + '|' + n.id]) return;
      seen[rid + '|' + n.id] = 1;
      out.push({ nodeId: n.id, node: n, relation: relOf(cat, rid), relationId: rid });
    });
    return out;
  }
  /* 同键（同 from/to）的兼容关系；仅用于让用户辨认后明确选择 */
  function compatibleRelations(cat, rel) {
    if (!rel) return [];
    return ((cat && cat.relations) || []).filter(function (r) { return r.from === rel.from && r.to === rel.to; });
  }
  function relReadable(cat, rel) {
    var s = rel && rel.semantic;
    var from = (objOf(cat, rel.from) || {}).name || rel.from;
    var to = (objOf(cat, rel.to) || {}).name || rel.to;
    return {
      name: (rel && rel.name) || rel.id,
      inverse: (rel && rel.inverseName) || '',
      forward: s ? (s.label || '') : '',
      backward: s ? (s.inverseLabel || '') : '',
      declared: !!(s && (s.label || s.base)),
      from: from, to: to,
      typeId: s ? s.typeId : '',
      version: s ? s.version : '',
      status: s ? (s.status || '') : ''
    };
  }

  /* ---------- 编辑态投影 ---------- */
  /* ---------- 结构辅助（从空白也能建出计算图） ---------- */
  function attrNameOf(cat, objectId, attrId) { var a = attrOf(cat, objectId, attrId); return a ? a.name : ''; }
  function nextNodeId(model, prefix) {
    var used = {}, n = 0;
    (model && model.nodes || []).forEach(function (x) { used[x.id] = 1; });
    do { n++; } while (used[prefix + n]);
    return prefix + n;
  }
  /* 只保留从 output 可达的节点：换运算后不留下的旧引用不再影响缺口与取值 */
  function pruneUnreachable(model) {
    var keep = {};
    (function walk(id) {
      if (!id || keep[id]) return;
      var n = byId(model, id); if (!n) return;
      keep[id] = 1;
      (n.inputs || []).forEach(function (i) { walk(i.node); });
    })(model.output);
    model.nodes = (model.nodes || []).filter(function (n) { return keep[n.id]; });
  }
  /* 逐「操作数位」读取当前定义：不足位数补空行，保证空白定义也能直接建结构 */
  function operandAt(model, out, i, role) {
    var inp = (out && out.inputs || [])[i] || null;
    var inner = inp ? byId(model, inp.node) : null;
    var agg = (inner && inner.kind === 'op') ? (inner.op || '') : '';
    var field = inp ? firstFieldBelow(model, inp.node) : null;
    return {
      i: i, role: role || 'value', agg: agg,
      nodeId: inp ? inp.node : '',
      fieldNodeId: field ? field.id : '',
      objectId: field ? (field.objectId || '') : '',
      attrId: field ? (field.attrId || '') : '',
      bound: !!(field && field.objectId && field.attrId)
    };
  }
  function buildEditForm(snapshot) {
    var model = (snapshot && snapshot.model) || null, cat = (snapshot && snapshot.catalog) || {};
    if (!model) return null;
    var out = byId(model, model.output);
    var op = (out && out.kind === 'op' && out.op) || 'divide';
    var meta = opMeta(op);
    var arity = meta ? meta.arity : 1;
    var operands = [];
    for (var i = 0; i < arity; i++) operands.push(operandAt(model, out, i, meta ? meta.roles[i] : 'value'));
    var w = windowOf(model);
    var owner = filterOwner(model);
    return {
      name: model.name || '',
      formula: formulaText(model, cat),
      derived: derivedFormula(model, cat),
      formulaTouched: false,
      outputId: model.output || '',
      op: op,
      operands: operands,
      time: (w && w.label) || '不限时间',
      /* 期间按来源的日期字段「明确选择」：组件只负责收集与回填，解析与判定归宿主 */
      winFields: clone((w && w.chosen) || {}),
      ownerId: owner ? owner.id : '',
      filters: clone((owner && owner.scope && owner.scope.filters) || []),
      relations: usedRelations(model, cat, snapshot && snapshot.lineage).map(function (u) { return { nodeId: u.nodeId, relationId: u.relationId }; })
    };
  }
  function applyEditToModel(model, cat, ef) {
    var m = clone(model);
    m.nodes = m.nodes || [];
    m.name = String(ef.name || '').trim();
    var beforeDerived = derivedFormula(m, cat);
    var out = byId(m, m.output);
    if (!out) {
      out = { id: nextNodeId(m, 'r'), kind: 'op', op: ef.op || 'sum', name: '', inputs: [] };
      m.nodes.push(out);
      m.output = out.id;
    }
    var op = ef.op || out.op || 'sum';
    var meta = opMeta(op) || { key: op, label: op, arity: 1, roles: ['value'] };
    var operands = (ef.operands || []).slice(0, meta.arity);
    while (operands.length < meta.arity) operands.push({ role: meta.roles[operands.length], agg: '', objectId: '', attrId: '' });
    var oldIns = (out.inputs || []).slice();
    var used = {};
    /* 输出运算与操作数：按位就地重建，相容的编辑保留，不适用的引用清除 */
    out.inputs = operands.map(function (opd, i) {
      var role = meta.roles[i] || opd.role || 'value';
      var prev = oldIns[i] ? byId(m, oldIns[i].node) : null;
      if (prev && used[prev.id]) prev = null;
      var field = prev ? firstFieldBelow(m, prev.id) : (opd.fieldNodeId ? byId(m, opd.fieldNodeId) : null);
      if (field && used[field.id]) field = null;
      if (!field || field.kind !== 'field') {
        field = { id: nextNodeId(m, 'f'), kind: 'field', name: '', objectId: '', attrId: '', type: 'number' };
        m.nodes.push(field);
      }
      used[field.id] = 1;
      field.objectId = opd.objectId || '';
      field.attrId = opd.attrId || '';
      field.name = attrNameOf(cat, field.objectId, field.attrId) || field.name || '';
      if (meta.arity !== 2) return { node: field.id, role: role };
      var agg = opd.agg || 'sum';
      var wrap = (prev && prev.kind === 'op') ? prev : null;
      if (wrap && used[wrap.id]) wrap = null;
      if (!wrap) { wrap = { id: nextNodeId(m, 'o'), kind: 'op', op: agg, name: '', inputs: [] }; m.nodes.push(wrap); }
      used[wrap.id] = 1;
      wrap.op = agg;
      wrap.inputs = [{ node: field.id, role: 'value' }];
      return { node: wrap.id, role: role };
    });
    out.op = op;
    pruneUnreachable(m);
    var afterDerived = derivedFormula(m, cat);
    var graphChanged = beforeDerived !== afterDerived;
    var hasOps = (out.inputs || []).length > 0;
    var kept = flat(m.formulaText || '');
    if (ef.formulaTouched) {
      var txt = flat(ef.formula || '');
      m.formulaText = (txt && txt !== afterDerived) ? ef.formula : '';
      m.pendingRule = !!(txt && txt !== afterDerived);
    } else if (graphChanged) {
      m.formulaText = '';
      m.pendingRule = false;
    } else {
      m.formulaText = kept;
      m.pendingRule = !!(kept && !hasOps);
    }
    /* 关系绑定（只按明确选择改写） */
    (ef.relations || []).forEach(function (rb) {
      var n = byId(m, rb.nodeId);
      if (!n) return;
      n.scope = n.scope || {};
      if (rb.relationId) n.scope.relationId = rb.relationId; else delete n.scope.relationId;
    });
    /* 时间范围 */
    var owner = byId(m, ef.ownerId) || byId(m, m.output);
    if (owner) {
      owner.scope = owner.scope || {};
      if (ef.time && ef.time !== '不限时间') {
        var ch = {};
        Object.keys(ef.winFields || {}).forEach(function (k) { if (ef.winFields[k]) ch[k] = ef.winFields[k]; });
        owner.scope.window = { objectId: (owner.scope.window || {}).objectId || '', attrId: (owner.scope.window || {}).attrId || '', from: '', to: '', label: ef.time, chosen: ch };
      } else {
        delete owner.scope.window;
      }
      var cleaned = (ef.filters || []).filter(function (f) { return f && (f.attrId || f.objectId); });
      cleaned.forEach(function (f) { f.op = normOp(f.op); });
      if (cleaned.length) owner.scope.filters = cleaned; else delete owner.scope.filters;
      if (!Object.keys(owner.scope).length) delete owner.scope;
    }
    return m;
  }
  function summarize(m, cat) {
    var s = sourcesOf(m, cat), f = filterText(cat, filtersOf(m));
    return [flat(m.name) || '未命名', aggTextOf(m, cat), s, f ? ('排除 ' + f) : ''].filter(Boolean).join(' · ');
  }

  /* ========================================================================
   * mount
   * ======================================================================*/
  function mount(host, snapshot, actions) {
    if (!host || !host.nodeType) throw new Error('MetricCoBuild.mount：缺少宿主节点');
    var st = {
      snapshot: snapshot || null, mode: 'preview', edit: null,
      text: '', textTouched: false, feedback: null, busy: false, tabScroll: null, destroyed: false
    };
    /* 已销毁的实例：异步回调不得再渲染、也不得覆盖新实例 */
    function alive() { return !st.destroyed && !!root; }
    var root = document.createElement('div');
    root.className = 'mcb-root';
    root.setAttribute('data-mcb-root', '1');
    host.appendChild(root);

    function snap() { return st.snapshot || {}; }
    function mdl() { return snap().model || null; }
    function cat() { var c = snap().catalog; return c && typeof c === 'object' ? c : { objects: [], metrics: [], relations: [] }; }
    function rds() { return Array.isArray(snap().rounds) ? snap().rounds : []; }
    function ro() { return !!snap().readOnly; }
    function activeRoundId() { return snap().activeRoundId || ''; }
    function showing() {
      var id = activeRoundId();
      if (!id) return null;
      var a = rds(); for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i];
      return null;
    }
    function readOnlyNow() { return ro(); }
    function effectiveText() {
      if (ro()) { var sr = showing(); return (sr && sr.text) || (mdl() && mdl().request) || ''; }
      return st.textTouched ? st.text : ((mdl() && mdl().request) || '');
    }
    function editDirty() {
      if (!st.edit) return false;
      try { return JSON.stringify(applyEditToModel(mdl(), cat(), st.edit)) !== JSON.stringify(mdl()); } catch (e) { return true; }
    }
    function setFeedback(tone, text) { st.feedback = text ? { tone: tone || 'info', text: text } : null; }

    function send(payload) {
      if (!alive()) return Promise.resolve({ ok: false, message: '实例已销毁' });
      if (st.busy) return Promise.resolve({ ok: false, message: '正在提交，请稍候' });
      if (!actions || typeof actions.send !== 'function') { setFeedback('warn', '未连接宿主：本组件只读展示，不能提交。'); render(); return Promise.resolve({ ok: false }); }
      st.busy = true; render();
      var p;
      try { p = actions.send(payload); } catch (e) { p = Promise.reject(e); }
      return Promise.resolve(p).then(function (res) {
        /* 已销毁：只回传结果，不再渲染，也不覆盖新实例 */
        if (!alive()) return res;
        st.busy = false;
        if (res && res.snapshot) st.snapshot = res.snapshot;
        if (res && res.ok) { st.textTouched = false; st.edit = null; st.mode = 'preview'; }
        setFeedback(res && res.ok ? 'ok' : 'warn', (res && res.message) || (res && res.ok ? '已更新' : '宿主未接受本次提交'));
        render();
        return res;
      }, function (e) {
        if (!alive()) return { ok: false, message: '实例已销毁' };
        st.busy = false;
        setFeedback('bad', '提交失败：' + ((e && e.message) || String(e)) + '（未提交内容已保留）');
        render();
        return { ok: false, message: '提交失败' };
      });
    }

    /* ---------- 渲染 ---------- */
    function render() {
      if (!alive()) return;
      var focusKey = null, selStart = null, selEnd = null, active = document.activeElement;
      if (active && root.contains(active) && active.getAttribute) {
        focusKey = active.getAttribute('data-mcb-focus');
        try { if (focusKey && active.selectionStart !== undefined) { selStart = active.selectionStart; selEnd = active.selectionEnd; } } catch (e) { }
      }
      if (!st.tabScroll && root.querySelector('[data-mcb-role="tabs"]')) st.tabScroll = root.querySelector('[data-mcb-role="tabs"]').scrollLeft;
      var keepScroll = st.tabScroll;
      root.innerHTML = shellHtml();
      var vp = root.querySelector('[data-mcb-role="tabs"]');
      if (vp) vp.scrollLeft = keepScroll || 0;
      if (focusKey) {
        var el = root.querySelector('[data-mcb-focus="' + focusKey.replace(/"/g, '\\"') + '"]');
        if (el) { try { el.focus({ preventScroll: true }); if (selStart !== null && el.setSelectionRange) el.setSelectionRange(selStart, selEnd); } catch (e) { } }
      }
    }

    function shellHtml() {
      var m = mdl(), c = cat();
      var total = rds().length;
      var sr = showing();
      var title = sr ? roundLabel(sr) : ((m && m.name) || '指标定义');
      var status = ro() ? ('第 ' + (sr ? sr.index || 1 : 1) + ' 轮 / 共 ' + total + ' 轮 · 回看') : (total ? ('第 ' + total + ' 轮 / 共 ' + total + ' 轮') : '尚未生成');
      var chips = '<span class="mcb-chip">' + ((snap().capabilities && snap().capabilities.ai) ? 'AI 已接入' : 'AI 规则式（未接大模型）') + '</span>';
      if (ro()) chips += '<span class="mcb-chip">只读</span>';
      return '' +
        '<div class="mcb-container">' +
          '<div class="mcb-topbar">' +
            '<div class="mcb-brand"><div class="mcb-brand-icon">' + ICON.pie + '</div>' +
              '<div class="mcb-brand-text"><h1>' + esc(flat(title) || '指标定义') + '</h1></div></div>' +
            '<div class="mcb-chips">' + chips + '</div>' +
          '</div>' +
          '<div class="mcb-main">' + inputHtml(status, sr, total) + outputHtml(m, c) + '</div>' +
          (st.feedback ? '<div class="mcb-feedback ' + esc(st.feedback.tone) + '">' + esc(st.feedback.text) + '</div>' : '') +
        '</div>';
    }

    function roundLabel(r) {
      var m = mdl(), c = cat();
      var base = r.label || ROUND_LABEL[r.action] || '共建';
      var t = flat(r.summary || r.text || '');
      if (t.length > 24) t = t.slice(0, 24) + '…';
      return t ? (base + '：' + t) : base;
    }
    function tabText(r) {
      var t = flat(r.summary || r.label || r.text || '');
      if (!t) t = ROUND_LABEL[r.action] || '轮次';
      return t.length > 12 ? t.slice(0, 12) + '…' : t;
    }

    function inputHtml(status, sr, total) {
      var dis = readOnlyNow() ? ' disabled' : '';
      var tabs = rds().map(function (r, i) {
        var active = activeRoundId() ? r.id === activeRoundId() : (i === total - 1);
        return '<div class="mcb-tab' + (active ? ' active' : '') + '" data-mcb-act="round" data-mcb-id="' + esc(r.id) + '" title="' + esc(flat(r.summary || r.text || '')) + '">' +
          '<span class="mcb-tab-num">' + esc(i + 1) + '</span><span>' + esc(tabText(r)) + '</span></div>';
      }).join('');
      return '<div class="mcb-col-input">' +
        '<div class="mcb-section-label">' + ICON.pen + '<span>自然语言描述</span></div>' +
        '<div class="mcb-input-card">' +
          '<div class="mcb-input-header"><div class="mcb-input-header-left">' + ICON.comment +
            '<span>' + esc(status) + '</span></div>' + ICON.mic + '</div>' +
          '<div class="mcb-tabs">' +
            '<button class="mcb-tab-nav" type="button" data-mcb-act="prev-tab" aria-label="上一轮">' + ICON.left + '</button>' +
            '<div class="mcb-tab-viewport" data-mcb-role="tabs">' + tabs + '</div>' +
            '<button class="mcb-tab-nav" type="button" data-mcb-act="next-tab" aria-label="下一轮">' + ICON.right + '</button>' +
            '<button class="mcb-add-round" type="button" data-mcb-act="add-round">' + ICON.plus + ' 新一轮</button>' +
          '</div>' +
          '<textarea class="mcb-textarea" data-mcb-role="text" data-mcb-focus="text"' + dis + ' placeholder="输入指标的自然语言描述…">' + esc(effectiveText()) + '</textarea>' +
          '<div class="mcb-divider"></div>' +
          '<div class="mcb-input-actions"><button class="mcb-ai-btn" type="button" data-mcb-act="discuss"' + (readOnlyNow() || st.busy ? ' disabled' : '') + '>' + ICON.robot + ' AI 识别并生成指标</button></div>' +
        '</div></div>';
    }

    function outputHtml(m, c) {
      var editing = st.mode === 'edit' && !readOnlyNow() && !!st.edit;
      var head = '<div class="mcb-preview-head"><div class="mcb-section-label" style="margin-bottom:0">' + ICON.file +
        '<span>' + (editing ? '编辑指标逻辑' : '指标定义预览') + '</span></div>' +
        '<div class="mcb-status' + (editing ? '' : statusCls(m)) + '">' + esc(editing ? '编辑中' : statusText(m)) + '</div></div>';
      var body;
      if (!m) body = '<div class="mcb-card"><div class="mcb-empty">尚未生成指标定义</div></div>';
      else if (editing) body = '<div class="mcb-card">' + editCardHtml(m, c) + '</div>';
      else body = '<div class="mcb-card">' + previewCardHtml(m, c) + '</div>';
      return '<div class="mcb-col-output">' + head + body + '</div>';
    }
    function statusText(m) {
      if (ro()) return '历史 · 只读';
      if (!m) return '待生成';
      var eff = snap().effectiveVersion;
      if (eff && sameSignature(m, eff)) return '已生效';
      return m.pendingRule ? '待同步运算' : '待确认';
    }
    function statusCls(m) {
      if (ro() || !m) return '';
      var eff = snap().effectiveVersion;
      return (eff && sameSignature(m, eff)) ? ' live' : '';
    }
    function sameSignature(m, eff) {
      if (!eff) return false;
      if (typeof eff === 'string') return eff === m.id;
      try { return JSON.stringify(eff.model || eff) === JSON.stringify(m); } catch (e) { return false; }
    }

    function relationBlockHtml(m, c, editing, pending) {
      var used = usedRelations(m, c, snap().lineage);
      if (!used.length) return '';
      return '<div class="mcb-relations">' + used.map(function (u) {
        var pendingId = null;
        (pending || []).forEach(function (pb) { if (pb && pb.nodeId === u.nodeId && pb.relationId) pendingId = pb.relationId; });
        var currentId = pendingId || u.relationId;
        var rel = u.relation;
        if (!rel) return '<div class="mcb-rel">' + ICON.link + '<div class="mcb-rel-main"><div class="mcb-rel-name">（关系 ' + esc(u.relationId) + ' 已不可用）</div>' +
          '<div class="mcb-rel-meta">定义里仍按原引用保留；请改用已有关系或解除。</div></div></div>';
        var r = relReadable(c, rel);
        var cands = compatibleRelations(c, rel);
        var head = '<div class="mcb-rel">' + ICON.link + '<div class="mcb-rel-main">' +
          '<div class="mcb-rel-name">' + esc(r.name) + '</div>' +
          '<div class="mcb-rel-meta">' + esc([
            r.declared ? ('正读：' + (r.forward || '—')) : '未声明通用语义',
            r.declared && r.backward ? ('反读：' + r.backward) : '',
            r.from + ' → ' + r.to,
            r.typeId ? ('类型 ' + r.typeId + (r.version ? '@' + r.version : '')) : '',
            r.status ? ('状态 ' + r.status) : ''
          ].filter(Boolean).join(' · ')) + '</div></div></div>';
        if (cands.length < 2) return head;
        return head + '<div class="mcb-rel-pick"><div class="mcb-rel-meta">这条边上有多条同键关系，取值不同，请确认实际采用哪一条（不会因同名自动替换）：</div>' +
          cands.map(function (cd) {
            var cr = relReadable(c, cd);
            return '<label class="mcb-rel-opt"><input type="radio" name="mcb-rel-' + esc(u.nodeId) + '" value="' + esc(cd.id) + '"' +
              (cd.id === currentId ? ' checked' : '') + (editing ? '' : ' disabled') + ' data-mcb-role="rel" data-mcb-node="' + esc(u.nodeId) + '">' +
              '<span><b>' + esc(cr.name) + '</b><br><span class="mcb-rel-meta">' +
              esc((cr.declared ? (cr.forward + ' / ' + (cr.backward || '—')) : '未声明通用语义') + ' · ' + cr.from + ' → ' + cr.to) + '</span></span></label>';
          }).join('') + '</div>';
      }).join('') + '</div>';
    }

    function previewCardHtml(m, c) {
      var eff = snap().effectiveVersion;
      var tag = (eff && sameSignature(m, eff)) ? '已生效' : '新指标';
      var note = '';
      var review = snap().review || {};
      if (m.pendingRule) note = '公式与运算尚未对齐：已保留你的原文，未按旧规则计算。可在「编辑逻辑」中直接对齐运算。';
      else if (review.summary && flat(review.summary) !== flat(derivedFormula(m, c))) note = flat(review.summary);
      else if (Array.isArray(review.issues) && review.issues.length) note = review.issues[0].message || '';
      var missing = missingBindings(m);
      if (!note && missing.length) note = '缺 ' + missing.length + ' 项绑定：' + missing.join('、') + '。缺数据只说明现在算不出，不影响定义是否保存。';
      if (!note) {
        var outN = byId(m, m.output);
        if (!outN || !(outN.inputs || []).length) note = '尚未建立可执行运算：缺结果运算的操作数。';
      }
      var actions = readOnlyNow()
        ? '<button class="mcb-btn-outline" type="button" data-mcb-act="current">返回当前轮</button>' +
          '<button class="mcb-btn-outline" type="button" data-mcb-act="resume" data-mcb-id="' + esc(activeRoundId()) + '">' + ICON.pen + ' 从这轮继续</button>'
        : '<button class="mcb-btn-outline" type="button" data-mcb-act="canvas">' + ICON.canvas + ' 在指标画布中查看</button>' +
          '<button class="mcb-btn-outline" type="button" data-mcb-act="edit">' + ICON.pen + ' 编辑逻辑</button>' +
          '<button class="mcb-btn-outline" type="button" data-mcb-act="save"' + (ro() ? ' disabled' : '') + '>' + ICON.save + ' 保存指标</button>';
      return '<div class="mcb-name"><h2>' + esc(flat(m.name) || '未命名指标') + '</h2><div class="mcb-tag">' + esc(tag) + '</div></div>' +
        '<div class="mcb-formula">' + ICON.code + '<span>' + esc(formulaText(m, c)) + '</span></div>' +
        '<div class="mcb-details">' +
          detailHtml('数据源', ICON.db, sourcesOf(m, c)) +
          detailHtml('时间范围', ICON.cal, (windowOf(m) && (windowOf(m).label || windowOf(m).field)) || '不限时间') +
          detailHtml('过滤条件', ICON.filter, filterText(c, filtersOf(m)) || '无') +
          detailHtml('聚合方式', ICON.calc, aggTextOf(m, c)) +
        '</div>' +
        relationBlockHtml(m, c, false) +
        (note ? '<div class="mcb-note">' + esc(note) + '</div>' : '') +
        '<div class="mcb-actions">' + actions + '</div>';
    }
    function detailHtml(label, icon, value) {
      return '<div><div class="mcb-detail-label">' + esc(label) + '</div><div class="mcb-detail-value">' + icon + '<span>' + esc(value) + '</span></div></div>';
    }
    function missingBindings(m) {
      var out = [];
      reachable(m).forEach(function (n) {
        if (n.kind !== 'field') return;
        if (!n.objectId || !n.attrId) out.push(n.name || '未命名字段');
      });
      return out;
    }

    function editCardHtml(m, c) {
      var ef = st.edit;
      var objs = (c.objects || []);
      var srcOpts = '<option value="">（尚未选择）</option>' + objs.map(function (o) {
        return '<option value="' + esc(o.id) + '"' + (o.id === primarySource(ef) ? ' selected' : '') + '>' + esc(o.name) + '</option>';
      }).join('');
      var timeList = PERIODS.slice();
      if (ef.time && timeList.indexOf(ef.time) < 0) timeList.unshift(ef.time);
      var timeOpts = timeList.map(function (p) { return '<option value="' + esc(p) + '"' + (p === ef.time ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join('');
      /* 期间按来源选日期字段：仅在「选了期间」且该来源有多个日期属性（或原选择已失效）时才需要点名，其余不打扰 */
      var winHtml = '';
      if (ef.time && ef.time !== '不限时间') {
        var dateCands = function (code) {
          var o = objOf(c, code);
          return ((o && o.attrs) || []).filter(function (a) { return a.type === '日期'; });
        };
        var seenObj = {}, winRows = [];
        (ef.operands || []).forEach(function (op) { if (op.objectId && !seenObj[op.objectId]) { seenObj[op.objectId] = 1; winRows.push(op.objectId); } });
        winRows = winRows.map(function (code) {
          var cands = dateCands(code), cur = (ef.winFields || {})[code] || '';
          var need = cands.length > 1 || (!!cur && !cands.some(function (a) { return a.id === cur; }));
          return need ? { code: code, name: (objOf(c, code) || {}).name || code, cands: cands, cur: cur } : null;
        }).filter(Boolean);
        if (winRows.length) {
          winHtml = '<div class="mcb-form-group"><div class="mcb-form-label">' + ICON.cal + ' 期间按来源的日期字段</div>' +
            winRows.map(function (w) {
              /* 原选择已失效时把它原样列出（不静默换绑，也不假装未选） */
              var o = '<option value="">（未指定）</option>';
              if (w.cur && !w.cands.some(function (a) { return a.id === w.cur; })) o += '<option value="' + esc(w.cur) + '" selected>' + esc(w.cur) + '（已不可用）</option>';
              o += w.cands.map(function (a) {
                return '<option value="' + esc(a.id) + '"' + (a.id === w.cur ? ' selected' : '') + '>' + esc(a.name) + '</option>';
              }).join('');
              return '<div class="mcb-win-row"><span class="mcb-win-obj">' + esc(w.name) + '</span>' +
                '<select class="mcb-form-control" data-mcb-role="win-field" data-mcb-obj="' + esc(w.code) + '">' + o + '</select></div>';
            }).join('') +
            '<div class="mcb-empty-line">未指定时不给数字，也不能作为有效结果发布。</div></div>';
        }
      }
      var opOpts = '<option value="">（不指定）</option>' + OPS.map(function (o) { return '<option value="' + o.key + '"' + (o.key === ef.op ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('');
      var om = opMeta(ef.op) || { key: ef.op, label: ef.op, arity: 1, roles: ['value'] };
      var ops = (ef.operands || []).map(function (op, i) {
        var o = objOf(c, op.objectId);
        var attrs = (o && o.attrs) || [];
        var fOpts = '<option value="">（待选择）</option>' + attrs.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === op.attrId ? ' selected' : '') + '>' + esc(a.name) + (a.unit ? '（' + esc(a.unit) + '）' : '') + '</option>'; }).join('');
        var objOpts = '<option value="">（选择对象）</option>' + objs.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === op.objectId ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('');
        var aggHtml = '';
        if (om.arity === 2) {
          var aggOpts = OPS.filter(function (x) { return x.arity === 1; }).map(function (x) { return '<option value="' + x.key + '"' + (x.key === (op.agg || 'sum') ? ' selected' : '') + '>' + esc(x.label) + '</option>'; }).join('');
          aggHtml = '<select class="mcb-op" data-mcb-role="op-agg" data-mcb-i="' + i + '" data-mcb-focus="op-agg-' + i + '">' + aggOpts + '</select>';
        }
        return '<div class="mcb-operand' + (op.objectId && op.attrId ? '' : ' unbound') + '" data-mcb-i="' + i + '">' +
          '<span class="mcb-role">' + esc(roleLabel(om.roles[i] || op.role)) + '</span>' +
          '<select class="mcb-fld" data-mcb-role="op-obj" data-mcb-i="' + i + '" data-mcb-focus="op-obj-' + i + '">' + objOpts + '</select>' +
          '<select class="mcb-op" data-mcb-role="op-attr" data-mcb-i="' + i + '" data-mcb-focus="op-attr-' + i + '">' + fOpts + '</select>' +
          aggHtml +
          '</div>';
      }).join('');
      var rows = (ef.filters || []).map(function (f, i) {
        var o = objOf(c, f.objectId) || objOf(c, primarySource(ef));
        var attrs = (o && o.attrs) || [];
        var fdOpts = '<option value="">（选择字段）</option>' + attrs.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === f.attrId ? ' selected' : '') + '>' + esc(a.name) + '</option>'; }).join('');
        var opOpts2 = FILTER_OPS.map(function (x) { return '<option value="' + esc(x.key) + '"' + (x.key === normOp(f.op) ? ' selected' : '') + '>' + esc(x.label) + '</option>'; }).join('');
        return '<div class="mcb-filter-row" data-mcb-i="' + i + '">' +
          '<select class="mcb-fld" data-mcb-role="f-attr" data-mcb-i="' + i + '">' + fdOpts + '</select>' +
          '<select class="mcb-op" data-mcb-role="f-op" data-mcb-i="' + i + '">' + opOpts2 + '</select>' +
          '<input type="text" data-mcb-role="f-value" data-mcb-i="' + i + '" value="' + esc(f.value || '') + '">' +
          '<button class="mcb-del" type="button" data-mcb-act="del-cond" data-mcb-i="' + i + '" aria-label="删除条件">×</button>' +
          '</div>';
      }).join('');
      return '' +
        '<div class="mcb-form-group"><div class="mcb-form-label">' + ICON.tag + ' 指标名称</div>' +
          '<input type="text" class="mcb-form-control" data-mcb-role="name" data-mcb-focus="name" value="' + esc(ef.name) + '"></div>' +
        '<div class="mcb-form-group"><div class="mcb-form-label">' + ICON.code + ' 计算公式</div>' +
          '<textarea class="mcb-form-control" rows="2" data-mcb-role="formula" data-mcb-focus="formula">' + esc(ef.formula) + '</textarea>' +
          '<div class="mcb-empty-line">留空或与下方运算一致时按运算派生；改写后保留你的文字，不按旧规则计算。</div></div>' +
        '<div class="mcb-form-row">' +
          '<div class="mcb-form-group"><div class="mcb-form-label">' + ICON.db + ' 数据源</div>' +
            '<select class="mcb-form-control" data-mcb-role="source" data-mcb-focus="source">' + srcOpts + '</select></div>' +
          '<div class="mcb-form-group"><div class="mcb-form-label">' + ICON.cal + ' 时间范围</div>' +
            '<select class="mcb-form-control" data-mcb-role="time" data-mcb-focus="time">' + timeOpts + '</select></div>' +
        '</div>' +
        winHtml +
        '<div class="mcb-cond-block"><div class="mcb-cond-head"><span class="mcb-cond-title">' + ICON.calc + ' 计算与字段</span>' +
          '<span class="mcb-empty-line">' + (om.arity === 2 ? '逐位选对象与属性；聚合方式作用在所选字段上' : '选对象与属性；聚合由结果运算决定') + '</span></div>' +
          (ops || '<div class="mcb-empty-line">先选一个结果运算。</div>') + '</div>' +
        '<div class="mcb-form-row"><div class="mcb-form-group"><div class="mcb-form-label">' + ICON.calc + ' 聚合方式（结果运算）</div>' +
          '<select class="mcb-form-control" data-mcb-role="agg" data-mcb-focus="agg">' + opOpts + '</select></div></div>' +
        '<div class="mcb-cond-block"><div class="mcb-cond-head"><span class="mcb-cond-title">' + ICON.filter + ' 过滤条件</span>' +
          '<button class="mcb-linkbtn" type="button" data-mcb-act="add-cond">添加条件</button></div>' +
          (rows || '<div class="mcb-empty-line">还没有过滤条件</div>') + '</div>' +
        relationBlockHtml(m, c, true, ef.relations) +
        '<div class="mcb-edit-actions">' +
          '<button class="mcb-btn-secondary" type="button" data-mcb-act="cancel">取消</button>' +
          '<button class="mcb-btn-primary" type="button" data-mcb-act="apply"' + (st.busy ? ' disabled' : '') + '>应用更改</button>' +
        '</div>';
    }
    function primarySource(ef) {
      var op = (ef.operands || []).filter(function (x) { return x.objectId; })[0];
      return op ? op.objectId : '';
    }

    /* ---------- 事件 ---------- */
    function onInput(e) {
      if (!alive()) return;
      var t = e.target; if (!t || !t.getAttribute) return;
      var role = t.getAttribute('data-mcb-role');
      if (role === 'text') { st.text = t.value; st.textTouched = true; return; }
      if (!st.edit) return;
      if (role === 'text') return;
      if (role === 'name') { st.edit.name = t.value; return; }
      if (role === 'formula') { st.edit.formula = t.value; st.edit.formulaTouched = true; return; }
      if (role === 'f-value') { var i = Number(t.getAttribute('data-mcb-i')); if (st.edit.filters[i]) st.edit.filters[i].value = t.value; return; }
    }
    function onChange(e) {
      if (!alive()) return;
      var t = e.target; if (!t || !t.getAttribute) return;
      var role = t.getAttribute('data-mcb-role');
      if (!st.edit && role !== 'rel') return;
      if (role === 'source') { remapSource(t.value); render(); return; }
      if (role === 'time') { st.edit.time = t.value; render(); return; }
      if (role === 'win-field') {
        var obj = t.getAttribute('data-mcb-obj');
        st.edit.winFields = st.edit.winFields || {};
        if (t.value) st.edit.winFields[obj] = t.value; else delete st.edit.winFields[obj];
        return;
      }
      if (role === 'agg') { setOp(t.value); return; }
      if (role === 'op-obj' || role === 'op-attr' || role === 'op-agg') {
        var oi = Number(t.getAttribute('data-mcb-i'));
        var op = (st.edit.operands || [])[oi];
        if (!op) return;
        if (role === 'op-obj') { op.objectId = t.value; op.attrId = ''; render(); return; }
        if (role === 'op-attr') { op.attrId = t.value; return; }
        if (role === 'op-agg') { op.agg = t.value; return; }
        return;
      }
      if (role === 'f-attr' || role === 'f-op') {
        var i2 = Number(t.getAttribute('data-mcb-i'));
        if (!st.edit.filters[i2]) return;
        if (role === 'f-attr') { st.edit.filters[i2].attrId = t.value; st.edit.filters[i2].objectId = primarySource(st.edit); }
        else st.edit.filters[i2].op = t.value;
        return;
      }
      if (role === 'rel') {
        var node = t.getAttribute('data-mcb-node');
        var cur = (st.edit.relations || []).filter(function (r) { return r.nodeId === node; })[0];
        if (cur) cur.relationId = t.value; else st.edit.relations = (st.edit.relations || []).concat([{ nodeId: node, relationId: t.value }]);
        setFeedback('info', '已把该节点改绑到所选关系；点「应用更改」后由宿主确认。');
        render(); return;
      }
    }
    /* 换运算：按新位数保留相容编辑，清除不适用的引用 */
    function setOp(next) {
      if (!st.edit) return;
      var m = opMeta(next) || { key: next, label: next, arity: 1, roles: ['value'] };
      st.edit.op = next;
      var cur = (st.edit.operands || []).slice(0, m.arity);
      while (cur.length < m.arity) cur.push({ role: m.roles[cur.length], agg: '', objectId: '', attrId: '' });
      cur.forEach(function (x, i) {
        x.role = m.roles[i] || 'value';
        if (m.arity === 2) { if (!x.agg) x.agg = 'sum'; } else x.agg = '';
      });
      st.edit.operands = cur;
      render();
    }
    function remapSource(objectId) {
      var c = cat();
      (st.edit.operands || []).forEach(function (op) {
        if (!objectId) { op.objectId = ''; op.attrId = ''; return; }
        var o = objOf(c, objectId);
        var same = ((o && o.attrs) || []).filter(function (a) { return a.id === op.attrId; })[0];
        op.objectId = objectId;
        op.attrId = same ? op.attrId : '';
      });
      (st.edit.filters || []).forEach(function (f) { f.objectId = objectId; });
      st.edit.time = st.edit.time || '不限时间';
    }
    function onClick(e) {
      if (!alive()) return;
      var el = e.target.closest ? e.target.closest('[data-mcb-act]') : null; if (!el) return;
      var act = el.getAttribute('data-mcb-act');
      if (act === 'prev-tab') { scrollTabs(-1); return; }
      if (act === 'next-tab') { scrollTabs(1); return; }
      if (act === 'round') {
        if (editDirty()) { setFeedback('warn', '有未应用的修改：请先「应用更改」或「取消」，再切换轮次。'); render(); return; }
        st.mode = 'preview'; st.edit = null; send({ type: 'history', revision: snap().revision, roundId: el.getAttribute('data-mcb-id') }); return;
      }
      if (act === 'add-round') {
        if (editDirty()) { setFeedback('warn', '有未应用的修改：请先「应用更改」或「取消」，再开始新一轮。'); render(); return; }
        st.mode = 'preview'; st.edit = null; st.text = ''; st.textTouched = true; render(); var ta = root.querySelector('[data-mcb-role="text"]'); if (ta) ta.focus(); setFeedback('info', '新一轮：沿用当前定义，写清这轮要补充什么。'); return;
      }
      if (act === 'discuss') { doDiscuss(); return; }
      if (act === 'edit') { st.edit = buildEditForm(snap()); st.mode = 'edit'; render(); var n = root.querySelector('[data-mcb-role="name"]'); if (n) n.focus(); return; }
      if (act === 'cancel') { st.mode = 'preview'; st.edit = null; setFeedback('info', '已取消修改，未写入。'); render(); return; }
      if (act === 'apply') { doApply(); return; }
      if (act === 'save') { doSave(); return; }
      if (act === 'current') { send({ type: 'current', revision: snap().revision }).then(function (r) { if (r && r.ok) setFeedback('ok', '已回到当前轮。'); }); return; }
      if (act === 'resume') { send({ type: 'resume', revision: snap().revision, roundId: el.getAttribute('data-mcb-id') || activeRoundId() }); return; }
      if (act === 'canvas') { send({ type: 'view', revision: snap().revision, target: 'canvas' }); return; }
      if (act === 'add-cond') {
        if (!st.edit) return;
        var src = primarySource(st.edit);
        st.edit.filters = (st.edit.filters || []).concat([{ objectId: src, attrId: '', op: '=', value: '' }]);
        render(); return;
      }
      if (act === 'del-cond') { var i = Number(el.getAttribute('data-mcb-i')); if (st.edit && st.edit.filters) { st.edit.filters.splice(i, 1); render(); } return; }
    }
    function scrollTabs(dir) {
      if (!alive()) return;
      var vp = root.querySelector('[data-mcb-role="tabs"]'); if (!vp) return;
      vp.scrollBy({ left: dir * Math.max(80, vp.clientWidth * 0.7), behavior: 'smooth' });
      st.tabScroll = vp.scrollLeft + dir * Math.max(80, vp.clientWidth * 0.7);
      setTimeout(function () { if (alive()) st.tabScroll = vp.scrollLeft; }, 320);
    }

    function doDiscuss() {
      var text = effectiveText();
      if (!flat(text)) { setFeedback('warn', '先写一句想看的指标。'); render(); return; }
      var payload = { type: 'discuss', revision: snap().revision, text: text };
      if (st.edit) payload.model = applyEditToModel(mdl(), cat(), st.edit);
      send(payload).then(function (res) {
        if (res && res.ok) setFeedback('ok', res.message || '已完成本轮共建。');
        else if (!(snap().capabilities && snap().capabilities.ai)) setFeedback('warn', '未接入语言服务：原话已保留，可在「编辑逻辑」中直接维护。');
      });
    }
    function doApply() {
      if (!st.edit) return;
      var m = applyEditToModel(mdl(), cat(), st.edit);
      if (!flat(m.name)) { setFeedback('warn', '先给这份定义起个业务名称。'); render(); return; }
      send({ type: 'apply', revision: snap().revision, model: m, summary: summarize(m, cat()) }).then(function (res) {
        if (res && res.ok) setFeedback('ok', res.message || '已应用更改。');
        else setFeedback('warn', (res && res.message) || '宿主未接受，未提交内容已保留。');
      });
    }
    function doSave() {
      var m = mdl(); if (!m) return;
      if (!flat(m.name)) { setFeedback('warn', '先给这份定义起个业务名称。'); render(); return; }
      send({ type: 'save', revision: snap().revision, model: m, summary: summarize(m, cat()) });
    }

    function onScrollTabs() { if (!alive()) return; var vp = root.querySelector('[data-mcb-role="tabs"]'); if (vp) st.tabScroll = vp.scrollLeft; }

    root.addEventListener('input', onInput);
    root.addEventListener('change', onChange);
    root.addEventListener('click', onClick);
    root.addEventListener('scroll', onScrollTabs, true);
    render();

    return {
      update: function (next) {
        if (st.destroyed) return this;
        st.snapshot = next || st.snapshot;
        render();
        return this;
      },
      destroy: function () {
        if (st.destroyed) return;
        st.destroyed = true;
        if (root) {
          root.removeEventListener('input', onInput);
          root.removeEventListener('change', onChange);
          root.removeEventListener('click', onClick);
          root.removeEventListener('scroll', onScrollTabs, true);
          if (root.parentNode) root.parentNode.removeChild(root);
        }
        st.snapshot = null; st.edit = null;
        root = null;
      }
    };
  }

  g.MetricCoBuild = { mount: mount, version: '21B.2' };
  if (typeof module === 'object' && module.exports) module.exports = g.MetricCoBuild;
})(typeof window !== 'undefined' ? window : globalThis);
