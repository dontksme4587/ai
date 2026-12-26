/* ============================================================================
 * v0.30 · 任务 21C + 补充单 22｜可编辑的指标计算依赖画布（C 独立交付）
 * 文件：assets/metric-canvas.js（配合 assets/metric-canvas.css）
 *
 * 对外只暴露一个入口（原生 JS，file:// 可直接加载，不依赖任何框架）：
 *   window.MetricCanvas.mount(host, snapshot, actions) -> { update(snapshot), destroy() }
 *
 * snapshot（只读普通对象，宿主负责准备；本组件不写回）：
 *   { model, revision, readOnly, rounds, activeRoundId, effectiveVersion,
 *     catalog:{ objects:[{id,name,attrs:[{id,name,type,unit}]}],
 *               metrics:[{id,name,version}],
 *               relations:[{id,name,from,to,inverseName,semantic?}] },
 *     review:{ summary, formula, issues:[{node,code,message,level}] },
 *     trial:null | {value,reason,unit}, capabilities:{ai:bool},
 *     lineage:[{kind,subject,target,role?,index?}] }
 *
 * actions（宿主负责；缺项则对应入口自动隐藏）：
 *   send({type,revision,...}) -> Promise<{ok,snapshot,message}>
 *
 * 边界：本模块只负责「选中、视野、布局、临时连线」与只读展示。
 *      拖动只改摆放（写入本机显示偏好），绝不修改业务数据、不触发发布；
 *      计算定义改动只提交一次 apply，由宿主确认后按返回快照重绘。
 *      计算依赖（dependsOn 等）绝不展示为因果 / 供应等业务关系。
 * ==========================================================================*/
(function (g) {
  'use strict';

  var NS = 'psp_ui_mc21_v1';
  var VERSION = '1.0.0';
  var NODE_W = 196, NODE_H = 64, GAP_X = 86, GAP_Y = 26;
  var MIN_K = 0.35, MAX_K = 2.4;
  var DRAG_THRESHOLD = 4;

  var KIND_LABEL = { field: '字段', op: '运算', metric: '公共指标' };
  var OP_LABEL = { sum: '汇总', avg: '平均', count: '计数', distinctCount: '去重计数', divide: '相除', subtract: '相减', multiply: '相乘', add: '相加' };
  var ROLE_LABEL = { value: '取值', numerator: '分子', denominator: '分母', left: '左值', right: '右值', group: '分组', relation: '关系' };
  var ROLE_OPTIONS = ['value', 'numerator', 'denominator', 'left', 'right', 'group', 'relation'];
  var AGG_OPS = { sum: 1, avg: 1, count: 1, distinctCount: 1 };
  var ISSUE_LEVEL = { ambiguous: 'warn', missing: 'error', invalid: 'error', info: 'info' };

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function copy(x) { return JSON.parse(JSON.stringify(x === undefined ? null : x)); }
  function roleLabel(r) { return ROLE_LABEL[r] || (r ? String(r) : '取值'); }
  function opLabel(op) { return OP_LABEL[op] || (op ? String(op) : '运算'); }

  /* ---------------- 计算依赖投影（真实逻辑；宿主未提供 snapshot.lineage 时兜底） ----------------
   * 只投影「从 output 可达且有依据」的内容。语义读作「主体如何依赖目标」。
   * 不产出 cause / positiveCorrelation / negativeCorrelation 等业务或因果类型。 */
  function project(model, catalog) {
    var out = [];
    if (!model || !Array.isArray(model.nodes)) return out;
    var byId = {};
    arr(model.nodes).forEach(function (n) { if (n && n.id) byId[n.id] = n; });
    var order = [], seen = {};
    (function walk(id, depth) {
      if (depth > 400 || id === undefined || id === null) return;
      var n = byId[id]; if (!n || seen[id]) return;
      seen[id] = 1; order.push(id);
      arr(n.inputs).forEach(function (i) { if (i && i.node !== undefined) walk(i.node, depth + 1); });
    })(model.output, 0);

    order.forEach(function (id) {
      var n = byId[id];
      arr(n.inputs).forEach(function (i, pos) {
        if (!i || !byId[i.node]) return;
        out.push({ kind: 'dependsOn', subject: id, target: { kind: 'node', id: i.node }, role: i.role || '', index: pos });
      });
    });
    order.forEach(function (id) {
      var n = byId[id];
      if (n.kind !== 'op' || !AGG_OPS[n.op]) return;
      arr(n.inputs).forEach(function (i) {
        if (!i || !byId[i.node]) return;
        out.push({ kind: 'aggregatedFrom', subject: id, target: { kind: 'node', id: i.node } });
      });
    });
    order.forEach(function (id) {
      var n = byId[id];
      if (n.kind === 'field') {
        if (n.objectId && n.attrId) out.push({ kind: 'boundTo', subject: id, role: 'value', target: { kind: 'field', objectId: n.objectId, attrId: n.attrId } });
        arr((n.scope || {}).groupBy).forEach(function (gp) {
          if (gp && gp.objectId && gp.attrId) out.push({ kind: 'boundTo', subject: id, role: 'group', target: { kind: 'field', objectId: gp.objectId, attrId: gp.attrId } });
        });
      }
      if ((n.scope || {}).relationId) out.push({ kind: 'boundTo', subject: id, role: 'relation', target: { kind: 'relation', id: n.scope.relationId } });
      arr((n.scope || {}).filters).forEach(function (f, i) {
        if (!f) return;
        out.push({ kind: 'filteredBy', subject: id, target: { kind: 'filter', index: i } });
      });
    });
    var outId = model.output, seenSrc = {};
    if (outId && byId[outId]) {
      (function back(id, depth) {
        if (depth > 400) return;
        var n = byId[id]; if (!n) return;
        if (n.kind === 'field') {
          var k = 'F:' + id;
          if (!seenSrc[k] && n.objectId && n.attrId) { seenSrc[k] = 1; out.push({ kind: 'derivedFrom', subject: outId, target: { kind: 'field', objectId: n.objectId, attrId: n.attrId } }); }
          return;
        }
        if (n.kind === 'metric') {
          var k2 = 'M:' + id;
          if (!seenSrc[k2]) {
            seenSrc[k2] = 1;
            var t = { kind: 'metric', id: n.metricId || '' };
            if (n.version) t.version = n.version;
            out.push({ kind: 'derivedFrom', subject: outId, target: t });
          }
          return;
        }
        arr(n.inputs).forEach(function (i) { if (i && i.node !== undefined) back(i.node, depth + 1); });
      })(outId, 0);
    }
    return out;
  }

  function svgEl(tag, attrs) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function centerOf(n) { return { x: n.x + NODE_W / 2, y: n.y + NODE_H / 2 }; }
  function edgePoint(c, dx, dy) {
    var hw = NODE_W / 2 + 6, hh = NODE_H / 2 + 6;
    var tx = dx > 0 ? hw / dx : (dx < 0 ? -hw / dx : Infinity);
    var ty = dy > 0 ? hh / dy : (dy < 0 ? -hh / dy : Infinity);
    var t = Math.min(tx, ty); if (!isFinite(t) || t <= 0) t = 0;
    return { x: c.x + dx * t, y: c.y + dy * t };
  }
  function storageKey(modelId) { return NS + ':' + String(modelId || 'default'); }
  function readLayout(modelId) { try { return JSON.parse(g.localStorage.getItem(storageKey(modelId)) || 'null') || null; } catch (e) { return null; } }
  function writeLayout(modelId, data) { try { g.localStorage.setItem(storageKey(modelId), JSON.stringify(data)); return true; } catch (e) { return false; } }

  /* ---------------- 实例 ---------------- */
  function create(host, snapshot, actions) {
    if (!host) throw new Error('MetricCanvas.mount：缺少 host 容器');
    var A = actions || {};
    var state = {
      modelId: 'default', revision: '', readOnly: false, model: null, catalog: { objects: [], metrics: [], relations: [] },
      review: null, trial: null, capabilities: {}, lineage: [], lineageProvided: false,
      nodes: [], byId: {}, view: { x: 24, y: 18, k: 1 }, sel: null, connect: null,
      undo: [], redo: [], saved: true, busy: false, pendingPromote: '', filterOpen: {}
    };

    var nodeEls = {}, saveTimer = null, scrollTop = 0;

    host.innerHTML = '';
    var root = document.createElement('div');
    root.className = 'mc';
    root.setAttribute('data-mc-root', '1');
    root.innerHTML =
      '<div class="mc-head">' +
      '<span class="mc-legend"><span class="k"><span class="sw"></span>计算依赖（输入 → 结果）</span>' +
      '<span class="k"><span class="sw dash"></span>公共指标引用</span></span>' +
      '<span class="mc-steps" id="mcSteps"><span class="mc-step" data-step="1">拖动连接点</span>' +
      '<span class="mc-link"></span><span class="mc-step" data-step="2">落到运算节点</span></span>' +
      '<span class="sp"></span>' +
      '<span class="mc-ro" id="mcRo" hidden>只读历史</span>' +
      '<button class="mc-btn" data-mc="fit" title="让全部节点适应当前视口">适配视图</button>' +
      '<button class="mc-btn" data-mc="auto" title="按计算依赖重新排列节点">自动布局</button>' +
      '<button class="mc-btn" data-mc="undo" title="撤销布局" disabled>撤销</button>' +
      '<button class="mc-btn" data-mc="redo" title="重做布局" disabled>重做</button>' +
      '<button class="mc-btn" data-mc="expand" title="展开 / 收起大画布">大画布</button>' +
      '</div>' +
      '<div class="mc-body" id="mcBody">' +
      '<div class="mc-stage" id="mcStage">' +
      '<div class="mc-viewport" id="mcVp" tabindex="0" role="application" aria-label="指标计算依赖画布">' +
      '<div class="mc-world" id="mcWorld"></div></div>' +
      '<div class="mc-mini"><button class="mc-btn ghost" data-mc="zoomout" aria-label="缩小">－</button>' +
      '<button class="mc-btn ghost" data-mc="zoomin" aria-label="放大">＋</button></div>' +
      '<div class="mc-empty" id="mcEmpty" hidden></div>' +
      '<div class="mc-save" id="mcSave" hidden></div>' +
      '</div>' +
      '<aside class="mc-side" id="mcSide"></aside>' +
      '</div>';
    host.appendChild(root);

    var vp = root.querySelector('#mcVp'), world = root.querySelector('#mcWorld');
    var stage = root.querySelector('#mcStage'), side = root.querySelector('#mcSide');
    var saveTip = root.querySelector('#mcSave'), emptyEl = root.querySelector('#mcEmpty');
    var roChip = root.querySelector('#mcRo');

    var svg = svgEl('svg', { class: 'mc-edges', width: 8000, height: 6000, viewBox: '-4000 -3000 8000 6000' });
    svg.style.left = '-4000px'; svg.style.top = '-3000px';
    var gEdges = svgEl('g', {});
    var gTemp = svgEl('path', { class: 'line' });
    gTemp.setAttribute('visibility', 'hidden'); gTemp.setAttribute('stroke-dasharray', '5 4'); gTemp.setAttribute('stroke', '#94a3b8');
    var defs = svgEl('defs', {});
    [['mcArrow', '#1e40af'], ['mcArrowDim', '#94a3b8'], ['mcArrowSel', '#1d4ed8']].forEach(function (p) {
      var mk = svgEl('marker', { id: p[0], markerWidth: 9, markerHeight: 9, refX: 8, refY: 3, orient: 'auto' });
      mk.appendChild(svgEl('path', { d: 'M0,0 L0,6 L8,3 z', fill: p[1] }));
      defs.appendChild(mk);
    });
    svg.appendChild(defs); svg.appendChild(gEdges); svg.appendChild(gTemp);
    world.appendChild(svg);

    /* ---------------- 数据装载 ---------------- */
    function objDef(id) { return arr(state.catalog.objects).filter(function (o) { return o && o.id === id; })[0] || null; }
    function metDef(id) { return arr(state.catalog.metrics).filter(function (m) { return m && m.id === id; })[0] || null; }
    function relDef(id) { return arr(state.catalog.relations).filter(function (r) { return r && r.id === id; })[0] || null; }
    function attrDef(objectId, attrId) {
      var o = objDef(objectId); if (!o) return null;
      return arr(o.attrs).filter(function (a) { return a && a.id === attrId; })[0] || null;
    }
    function fieldText(objectId, attrId) {
      var o = objDef(objectId), a = attrDef(objectId, attrId);
      if (!o && !a) return '';
      return (o ? o.name : objectId) + ' · ' + (a ? a.name : attrId);
    }

    function load(S) {
      S = S || {};
      state.revision = S.revision || '';
      state.readOnly = !!S.readOnly;
      state.model = S.model || null;
      state.catalog = S.catalog || { objects: [], metrics: [], relations: [] };
      state.review = S.review || null;
      state.trial = S.trial === undefined ? null : S.trial;
      state.capabilities = S.capabilities || {};
      state.modelId = (state.model && state.model.id) || 'default';
      state.lineageProvided = Array.isArray(S.lineage) && S.lineage.length > 0;
      state.lineage = state.lineageProvided ? arr(S.lineage).map(function (e) { return { kind: e.kind, subject: e.subject, target: e.target || {}, role: e.role, index: e.index }; }) : project(state.model, state.catalog);

      state.nodes = [];
      state.byId = {};
      arr(state.model && state.model.nodes).forEach(function (n) {
        if (!n || !n.id || state.byId[n.id]) return;
        var item = {
          id: n.id, name: n.name || n.id, kind: n.kind || 'op', op: n.op || '', objectId: n.objectId || '', attrId: n.attrId || '',
          type: n.type || '', metricId: n.metricId || '', version: n.version || '', inputs: arr(n.inputs), scope: n.scope || null,
          x: 0, y: 0
        };
        state.nodes.push(item); state.byId[item.id] = item;
      });
      if (state.sel && state.sel.kind === 'node' && !state.byId[state.sel.id]) state.sel = null;
      if (state.sel && state.sel.kind === 'dep' && !state.byId[state.sel.subject]) state.sel = null;
    }

    /* ---------------- 血缘查询 ---------------- */
    function lineageOf(subject) { return state.lineage.filter(function (e) { return e.subject === subject; }); }
    function kindOf(list, kind) { return list.filter(function (e) { return e.kind === kind; }); }
    function depsOf(id) {
      return lineageOf(id).filter(function (e) { return e.kind === 'dependsOn'; })
        .sort(function (a, b) { return (a.index === undefined ? 99 : a.index) - (b.index === undefined ? 99 : b.index); });
    }
    /* 反查影响：沿输入向下游找（相反阅读方向），不画线、不反写 inputs */
    function downstreamOf(id) {
      var out = [], seen = {};
      (function walk(cur, depth) {
        if (depth > 200) return;
        state.lineage.filter(function (e) { return e.kind === 'dependsOn' && e.target && e.target.kind === 'node' && e.target.id === cur; })
          .forEach(function (e) {
            if (seen[e.subject]) return; seen[e.subject] = 1; out.push(e.subject); walk(e.subject, depth + 1);
          });
      })(id, 0);
      return out;
    }
    function nodeShort(id) {
      var n = state.byId[id];
      if (!n) return String(id);
      if (n.kind === 'field') return n.name + (fieldText(n.objectId, n.attrId) ? '（' + fieldText(n.objectId, n.attrId) + '）' : '');
      if (n.kind === 'metric') { var md = metDef(n.metricId); return n.name + (md ? '（' + md.name + (n.version ? ' ' + n.version : '') + '）' : ''); }
      return n.name + '（' + opLabel(n.op) + '）';
    }

    /* ---------------- 布局 ---------------- */
    function snapshotLayout() {
      var pos = {}; state.nodes.forEach(function (n) { pos[n.id] = [Math.round(n.x), Math.round(n.y)]; });
      return { pos: pos, view: [Math.round(state.view.x), Math.round(state.view.y), Math.round(state.view.k * 1000) / 1000] };
    }
    function applyLayout(l) {
      if (!l) return;
      if (l.pos) Object.keys(l.pos).forEach(function (id) { if (state.byId[id]) { state.byId[id].x = l.pos[id][0]; state.byId[id].y = l.pos[id][1]; } });
      if (l.view) { state.view.x = l.view[0]; state.view.y = l.view[1]; state.view.k = l.view[2] || 1; }
    }
    function autoLayout(keep) {
      var depth = {}, guard = 0;
      function d(id) {
        if (depth[id] !== undefined) return depth[id];
        if (guard++ > 4000) return 0;
        var n = state.byId[id]; if (!n) return 0;
        var mx = 0;
        n.inputs.forEach(function (i) { if (i && state.byId[i.node]) mx = Math.max(mx, d(i.node) + 1); });
        depth[id] = mx; return mx;
      }
      state.nodes.forEach(function (n) { d(n.id); });
      var cols = {};
      state.nodes.forEach(function (n) { (cols[depth[n.id]] = cols[depth[n.id]] || []).push(n); });
      var x = 40;
      Object.keys(cols).map(Number).sort(function (a, b) { return a - b; }).forEach(function (k) {
        var col = cols[k].slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
        col.forEach(function (n, i) { n.x = x; n.y = 40 + i * (NODE_H + GAP_Y); });
        x += NODE_W + GAP_X;
      });
      if (keep !== true) return;
    }
    /* 仅摆放本机布局中没有坐标的新增节点（放到已有节点下方），不动已有坐标 → 节点增减不串位 */
    function placeUnplaced(placedIds) {
      var unplaced = state.nodes.filter(function (n) { return placedIds.indexOf(n.id) < 0; });
      if (!unplaced.length) return 0;
      var placed = state.nodes.filter(function (n) { return placedIds.indexOf(n.id) >= 0; });
      var x0 = 40, y0 = 40;
      if (placed.length) {
        var minX = Infinity, maxY = -Infinity;
        placed.forEach(function (n) { minX = Math.min(minX, n.x); maxY = Math.max(maxY, n.y + NODE_H); });
        x0 = isFinite(minX) ? minX : 40; y0 = maxY + 44;
      }
      var perRow = 3;
      unplaced.forEach(function (n, i) { n.x = x0 + (i % perRow) * (NODE_W + 42); n.y = y0 + Math.floor(i / perRow) * (NODE_H + GAP_Y); });
      return unplaced.length;
    }
    function applyView() { world.style.transform = 'translate(' + state.view.x + 'px,' + state.view.y + 'px) scale(' + state.view.k + ')'; }
    function fitView() {
      if (!state.nodes.length) { state.view = { x: 24, y: 18, k: 1 }; applyView(); return; }
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      state.nodes.forEach(function (n) {
        minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + NODE_W); maxY = Math.max(maxY, n.y + NODE_H);
      });
      var pad = 34, W = vp.clientWidth || 720, H = vp.clientHeight || 480;
      var k = clamp(Math.min((W - pad * 2) / Math.max(1, maxX - minX), (H - pad * 2) / Math.max(1, maxY - minY)), MIN_K, 1.1);
      state.view.k = k;
      state.view.x = pad - minX * k + Math.max(0, (W - pad * 2 - (maxX - minX) * k) / 2);
      state.view.y = pad - minY * k + Math.max(0, (H - pad * 2 - (maxY - minY) * k) / 2);
      applyView();
    }
    function pushUndo() { state.undo.push(snapshotLayout()); if (state.undo.length > 40) state.undo.shift(); state.redo.length = 0; syncHistoryButtons(); }
    function syncHistoryButtons() {
      var u = root.querySelector('[data-mc="undo"]'), r = root.querySelector('[data-mc="redo"]');
      if (u) u.disabled = !state.undo.length; if (r) r.disabled = !state.redo.length;
    }
    function scheduleSave() { if (saveTimer) clearTimeout(saveTimer); saveTimer = setTimeout(persist, 320); }
    function persist() {
      var ok = writeLayout(state.modelId, snapshotLayout()); state.saved = ok;
      saveTip.hidden = ok;
      if (!ok) saveTip.textContent = '布局未能保存（本机存储不可用或已满）；退出后布局不会保留。';
    }

    /* ---------------- 渲染：节点与连线 ---------------- */
    function syncNodePos() { state.nodes.forEach(function (n) { var el = nodeEls[n.id]; if (el) { el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; } }); }
    function renderNodes() {
      Object.keys(nodeEls).forEach(function (k) { nodeEls[k].remove(); delete nodeEls[k]; });
      state.nodes.forEach(function (n) {
        var d = document.createElement('div');
        d.className = 'mc-node kind-' + esc(n.kind);
        d.dataset.id = n.id; d.tabIndex = 0; d.setAttribute('role', 'button');
        d.setAttribute('aria-label', n.name + ' ' + (KIND_LABEL[n.kind] || '节点'));
        d.style.width = NODE_W + 'px'; d.style.height = NODE_H + 'px';
        var sub = '';
        if (n.kind === 'field') sub = fieldText(n.objectId, n.attrId) || '未绑定字段';
        else if (n.kind === 'metric') { var md = metDef(n.metricId); sub = (md ? md.name : n.metricId || '公共指标') + (n.version ? ' · ' + n.version : ''); }
        else sub = opLabel(n.op);
        d.innerHTML = '<div class="nm">' + esc(n.name) + '</div>' +
          '<div class="meta"><span class="kd">' + esc(KIND_LABEL[n.kind] || '') + '</span>' +
          '<span class="sub" title="' + esc(sub) + '">' + esc(sub) + '</span></div>' +
          '<span class="mc-port" data-port="' + esc(n.id) + '" title="从这里拖到运算节点，作为它的输入"></span>';
        world.appendChild(d); nodeEls[n.id] = d;
      });
    }
    function edgePath(a, b) {
      var p1 = centerOf(a), p2 = centerOf(b);
      var dx = p2.x - p1.x, dy = p2.y - p1.y;
      var s = edgePoint(p1, dx, dy), t = edgePoint(p2, -dx, -dy);
      var mx = (s.x + t.x) / 2;
      return { d: 'M' + s.x + ' ' + s.y + ' C' + mx + ' ' + s.y + ' ' + mx + ' ' + t.y + ' ' + t.x + ' ' + t.y, mid: { x: mx, y: (s.y + t.y) / 2 } };
    }
    function renderEdges() {
      while (gEdges.firstChild) gEdges.removeChild(gEdges.firstChild);
      var list = state.lineage.filter(function (e) { return e.kind === 'dependsOn' && e.target && e.target.kind === 'node'; });
      list.forEach(function (e, i) {
        var a = state.byId[e.target.id], b = state.byId[e.subject];
        if (!a || !b) return;
        var p = edgePath(a, b);
        var sel = state.sel && ((state.sel.kind === 'dep' && state.sel.subject === e.subject && state.sel.index === e.index) ||
          (state.sel.kind === 'node' && (state.sel.id === e.subject || state.sel.id === e.target.id)));
        var g = svgEl('g', { class: 'edge' + (sel ? ' sel' : '') });
        g.setAttribute('data-mc-edge', e.subject + '|' + (e.index === undefined ? i : e.index));
        g.setAttribute('data-subject', e.subject);
        g.setAttribute('data-index', e.index === undefined ? i : e.index);
        g.appendChild(svgEl('path', { class: 'hit', d: p.d }));
        /* 公共指标引用用虚线：来源是公共指标节点时 */
        g.appendChild(svgEl('path', { class: 'line' + (a.kind === 'metric' ? ' ref' : ''), d: p.d, 'marker-end': 'url(#' + (sel ? 'mcArrowSel' : (a.kind === 'metric' ? 'mcArrowDim' : 'mcArrow')) + ')' }));
        var lbl = roleLabel(e.role);
        var w = Math.max(28, lbl.length * 11 + 12);
        g.appendChild(svgEl('rect', { class: 'lblbox', x: p.mid.x - w / 2, y: p.mid.y - 9, width: w, height: 18, rx: 9 }));
        var t = svgEl('text', { class: 'lbl', x: p.mid.x, y: p.mid.y + 3.5, 'text-anchor': 'middle' });
        t.textContent = lbl;
        g.appendChild(t);
        gEdges.appendChild(g);
      });
    }

    /* ---------------- 渲染：右侧详情 ---------------- */
    function nodeIssues(id) { return arr(state.review && state.review.issues).filter(function (x) { return x && x.node === id; }); }
    function kvRow(k, v, cls) { return v ? '<div class="k">' + esc(k) + '</div><div class="v' + (cls ? ' ' + cls : '') + '">' + v + '</div>' : ''; }
    function listRow(main, sub, attrs) {
      return '<div class="mc-row" ' + (attrs || '') + '><div class="r1">' + main + '</div>' + (sub ? '<div class="r2">' + sub + '</div>' : '') + '</div>';
    }
    function secTitle(t, right) { return '<div class="mc-sub">' + esc(t) + (right ? '<span class="sp">' + right + '</span>' : '') + '</div>'; }
    function roleSelect(subject, index, role, disabled) {
      return '<select class="mc-sel" data-mc-role="' + esc(subject) + '" data-mc-i="' + index + '"' + (disabled ? ' disabled' : '') + '>' +
        ROLE_OPTIONS.map(function (r) { return '<option value="' + r + '"' + (r === (role || 'value') ? ' selected' : '') + '>' + esc(roleLabel(r)) + '</option>'; }).join('') +
        '</select>';
    }
    function filterText(f) {
      if (!f) return '';
      var left = f.attrId ? fieldText(f.objectId, f.attrId) : ((objDef(f.objectId) || {}).name || f.objectId || '');
      return left + ' ' + (f.op || '=') + ' ' + (f.value === undefined || f.value === null || f.value === '' ? '（空）' : f.value);
    }
    function windowText(w) {
      if (!w) return '';
      var left = w.attrId ? fieldText(w.objectId, w.attrId) : ((objDef(w.objectId) || {}).name || w.objectId || '');
      var range = [w.from, w.to].filter(function (x) { return x !== undefined && x !== null && x !== ''; }).join(' ~ ');
      return left + (range ? '（' + range + (w.label ? ' · ' + w.label : '') + '）' : (w.label ? '（' + w.label + '）' : ''));
    }
    function relationText(id) {
      var r = relDef(id);
      if (!r) return esc(id) + '<span class="unknown">（已不在关系目录中）</span>';
      var sem = r.semantic || null;
      var s = esc(r.name || id);
      if (sem && (sem.label || sem.inverseLabel)) s += '<span class="mc-mute"> · 读作「' + esc(sem.label || '') + (sem.inverseLabel ? ' / 反向：' + esc(sem.inverseLabel) : '') + '」</span>';
      return s;
    }

    function sideOverview() {
      var m = state.model || {};
      var h = '<div class="mc-det">';
      h += '<h4>指标概览<span class="mc-chip blue">' + esc(m.id || '未定义') + '</span></h4>';
      if (m.name) h += '<div class="mc-code">' + esc(m.name) + '</div>';
      h += '<div class="mc-kv">' +
        kvRow('公式', esc(m.formulaText || (state.review && state.review.formula) || '')) +
        kvRow('请求原话', esc(m.request || '')) +
        kvRow('有效版本', esc(state.effectiveVersionText || '')) +
        '</div>';
      if (m.pendingRule) h += '<div class="mc-flag warn">公式待对齐：文字尚未转成可执行运算，<b>不按旧公式计算</b>。</div>';
      var trial = state.trial;
      h += secTitle('试算');
      if (!trial) h += '<div class="mc-note">尚未运行；不显示试算数值。</div>';
      else if (trial.value === null || trial.value === undefined) h += '<div class="mc-note">' + esc(trial.reason || '不可计算') + '</div>';
      else h += '<div class="mc-trial">' + esc(String(trial.value)) + (trial.unit ? ' ' + esc(trial.unit) : '') + '</div>';
      var issues = arr(state.review && state.review.issues);
      h += secTitle('当前问题', issues.length ? issues.length + ' 项' : '无');
      if (!issues.length) h += '<div class="mc-note">未发现缺口。</div>';
      else h += issues.slice(0, 8).map(function (x, i) {
        return '<div class="mc-issue ' + esc(ISSUE_LEVEL[x.level] || 'info') + '" data-mc-goto="' + esc(x.node || '') + '">' +
          '<div class="ic">' + esc(x.code || '') + '</div><div class="tx">' + esc(x.message || '') + '</div></div>';
      }).join('');
      h += secTitle('节点', state.nodes.length + ' 个');
      h += state.nodes.length ? state.nodes.map(function (n) {
        return listRow('<b>' + esc(n.name) + '</b><span class="mc-chip">' + esc(KIND_LABEL[n.kind] || '') + '</span>',
          esc(n.kind === 'field' ? (fieldText(n.objectId, n.attrId) || '未绑定字段') : (n.kind === 'metric' ? ((metDef(n.metricId) || {}).name || n.metricId || '') : opLabel(n.op))),
          'data-mc-row="node" data-id="' + esc(n.id) + '"');
      }).join('') : '<div class="mc-note">尚未定义计算节点。</div>';
      if (state.lineageProvided === false && state.nodes.length) h += '<div class="mc-note" style="margin-top:8px">宿主未提供 lineage：以下内容仅按 inputs 展示直接依赖，其它按未知处理。</div>';
      h += '</div>';
      return h;
    }

    function sideNode(id) {
      var n = state.byId[id]; if (!n) return sideOverview();
      var ro = state.readOnly;
      var deps = depsOf(id);
      var agg = kindOf(lineageOf(id), 'aggregatedFrom');
      var filt = kindOf(lineageOf(id), 'filteredBy');
      var binds = kindOf(lineageOf(id), 'boundTo');
      var down = downstreamOf(id);
      var h = '<div class="mc-det">';
      h += '<div class="mc-back"><button class="mc-mini-btn" data-mc="back">← 返回概览</button></div>';
      h += '<h4>' + esc(n.name) + '<span class="mc-chip ' + (n.kind === 'metric' ? '' : 'blue') + '">' + esc(KIND_LABEL[n.kind] || '') + '</span>' +
        (n.kind === 'op' ? '<span class="mc-chip">' + esc(opLabel(n.op)) + '</span>' : '') + '</h4>';
      h += '<div class="mc-code">' + esc(n.id) + '</div>';

      /* 依赖什么 */
      if (n.kind === 'op') {
        h += secTitle('依赖什么', deps.length + ' 项');
        h += deps.length ? deps.map(function (e) {
          var src = state.byId[e.target.id];
          return '<div class="mc-deprow" data-mc-row="dep" data-id="' + esc(e.subject) + '" data-i="' + (e.index === undefined ? '' : e.index) + '">' +
            '<span class="dn">' + esc(src ? nodeShort(e.target.id) : String(e.target.id) + '（缺失节点）') + '</span>' +
            roleSelect(e.subject, e.index, e.role, ro) +
            (ro ? '' : '<button class="mc-mini-btn" data-mc="unlink" data-id="' + esc(e.subject) + '" data-i="' + e.index + '">解除</button>') +
            '</div>';
        }).join('') : '<div class="mc-note">该运算没有输入。</div>';
      } else if (n.kind === 'field') {
        h += secTitle('依赖什么');
        var b = binds.filter(function (x) { return x.role === 'value' || !x.role; })[0];
        h += '<div class="mc-kv">' + kvRow('绑定字段', b ? esc(fieldText(b.target.objectId, b.target.attrId)) : '<span class="unknown">未绑定</span>') + '</div>';
      } else {
        h += secTitle('依赖什么');
        var md = metDef(n.metricId);
        h += '<div class="mc-kv">' + kvRow('公共指标', esc((md ? md.name : n.metricId) || '') + (n.version ? ' · ' + esc(n.version) : '')) + '</div>';
        h += '<div class="mc-note">公共指标只引用版本，不复制其内部公式。</div>';
      }

      /* 汇总了什么 */
      if (n.kind === 'op' && AGG_OPS[n.op]) {
        h += secTitle('汇总了什么', agg.length ? '按 ' + esc(opLabel(n.op)) : '');
        h += agg.length ? agg.map(function (e) {
          var sc = n.scope || {};
          var tail = [sc.grain ? '粒度 ' + sc.grain : '', sc.unit ? '单位 ' + sc.unit : ''].filter(Boolean).join(' · ');
          return listRow(esc(nodeShort(e.target.id)), tail ? esc(tail) : '');
        }).join('') : '<div class="mc-note">该运算没有可汇总的操作数。</div>';
      }

      /* 追溯到什么（结果回溯来源属性 / 公共指标版本） */
      var derived = kindOf(lineageOf(id), 'derivedFrom');
      if (derived.length) {
        h += secTitle('追溯到什么', derived.length + ' 项');
        h += derived.map(function (e) {
          if (e.target.kind === 'metric') {
            var md2 = metDef(e.target.id);
            return listRow(esc((md2 ? md2.name : e.target.id) || '') + (e.target.version ? ' · ' + esc(e.target.version) : ''), '<span class="mc-mute">公共指标版本</span>');
          }
          return listRow(esc(fieldText(e.target.objectId, e.target.attrId)), '');
        }).join('');
      }

      /* 过滤了什么（只属于当前节点） */
      var filters = arr((n.scope || {}).filters);
      if (filt.length || filters.length) {
        h += secTitle('过滤了什么', filters.length + ' 项');
        h += filters.map(function (f, i) {
          var win = windowText(f && f.window);
          return listRow(esc(filterText(f)), win ? '时间窗 ' + esc(win) : '');
        }).join('') || '<div class="mc-note">条件未返回。</div>';
        h += '<div class="mc-note">条件只作用于本节点，不代表整个指标或另一节点的条件。</div>';
      }

      /* 绑定到哪里 */
      var groupBinds = binds.filter(function (x) { return x.role === 'group'; });
      var relBinds = binds.filter(function (x) { return x.role === 'relation'; });
      if (relBinds.length) {
        h += secTitle('绑定到哪里', '业务关系');
        h += relBinds.map(function (e) { return '<div class="mc-dep"><span class="k">已选关系</span><span class="v">' + relationText(e.target.id) + '</span></div>'; }).join('');
        h += '<div class="mc-note">只读已采用的业务关系；通用语义未声明时保留业务名称，不代替计算依赖。</div>';
      }
      if (groupBinds.length) {
        h += secTitle('分组维度');
        h += groupBinds.map(function (e) { return listRow(esc(fieldText(e.target.objectId, e.target.attrId)), ''); }).join('');
      }

      /* 影响哪些结果（反查，仅文字） */
      h += secTitle('影响哪些结果', down.length ? down.length + ' 个' : '');
      h += down.length ? down.map(function (id) { return listRow(esc(nodeShort(id)), ''); }).join('')
        : '<div class="mc-note">没有下游结果依赖本节点。</div>';

      /* 当前问题 */
      var iss = nodeIssues(id);
      if (iss.length) {
        h += secTitle('当前问题', iss.length + ' 项');
        h += iss.map(function (x) { return '<div class="mc-issue ' + esc(ISSUE_LEVEL[x.level] || 'info') + '"><div class="ic">' + esc(x.code || '') + '</div><div class="tx">' + esc(x.message || '') + '</div></div>'; }).join('');
      }

      /* 操作 */
      h += '<div class="mc-actions">';
      if (A.send) h += '<button class="mc-btn" data-mc="toEditor" data-id="' + esc(n.id) + '">回到共建</button>';
      if (!ro && n.kind === 'field') h += '<button class="mc-mini-btn" data-mc="pickField" data-id="' + esc(n.id) + '">调整引用</button>';
      if (!ro && n.kind === 'op') {
        if (state.pendingPromote === n.id) h += '<button class="mc-btn primary" data-mc="promote" data-id="' + esc(n.id) + '">确认转为公共指标</button>' +
          '<button class="mc-mini-btn" data-mc="promoteCancel">取消</button>';
        else h += '<button class="mc-mini-btn" data-mc="promoteAsk" data-id="' + esc(n.id) + '">转为公共指标…</button>';
      }
      h += '</div>';
      if (!ro && n.kind === 'field' && state.pickFieldFor === n.id) h += fieldPicker(n);
      h += '</div>';
      return h;
    }

    function fieldPicker(n) {
      var h = '<div class="mc-picker"><div class="mc-sub">调整引用</div>' +
        '<div class="mc-row"><label class="lb">业务对象</label><select class="mc-sel" data-mc-pick="object">' +
        arr(state.catalog.objects).map(function (o) { return '<option value="' + esc(o.id) + '"' + (o.id === n.objectId ? ' selected' : '') + '>' + esc(o.name || o.id) + '</option>'; }).join('') +
        '</select></div>' +
        '<div class="mc-row"><label class="lb">业务属性</label><select class="mc-sel" data-mc-pick="attr">' +
        arr(((objDef(n.objectId) || {}).attrs)).map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === n.attrId ? ' selected' : '') + '>' + esc(a.name || a.id) + '</option>'; }).join('') +
        '</select></div>' +
        '<div class="mc-actions"><button class="mc-btn primary" data-mc="applyField" data-id="' + esc(n.id) + '">应用</button>' +
        '<button class="mc-mini-btn" data-mc="pickFieldCancel">取消</button></div></div>';
      return h;
    }

    function sideDep(subject, index) {
      var e = state.lineage.filter(function (x) { return x.kind === 'dependsOn' && x.subject === subject && x.index === index; })[0];
      if (!e) return sideNode(subject);
      var src = state.byId[e.target.id], dst = state.byId[subject];
      var h = '<div class="mc-det">';
      h += '<div class="mc-back"><button class="mc-mini-btn" data-mc="back">← 返回概览</button></div>';
      h += '<h4>计算依赖<span class="mc-chip blue">' + esc(roleLabel(e.role)) + '</span></h4>';
      h += '<div class="mc-code">' + esc((src ? src.name : e.target.id) + ' → ' + (dst ? dst.name : subject)) + '</div>';
      h += '<div class="mc-kv">' +
        kvRow('输入（来源）', esc(src ? nodeShort(e.target.id) : String(e.target.id))) +
        kvRow('结果（依赖方）', esc(dst ? nodeShort(subject) : String(subject))) +
        kvRow('角色', esc(roleLabel(e.role))) +
        kvRow('位置', e.index === undefined ? '' : '第 ' + (e.index + 1) + ' 个操作数') +
        '</div>';
      h += '<div class="mc-note">语义读作「结果依赖输入」；反查影响时沿相反方向查找，不重复画线。</div>';
      h += '<div class="mc-actions">';
      if (A.send) h += '<button class="mc-btn" data-mc="toEditor" data-id="' + esc(subject) + '">回到共建</button>';
      if (!state.readOnly) h += '<button class="mc-mini-btn" data-mc="unlink" data-id="' + esc(subject) + '" data-i="' + esc(index) + '">解除这条依赖</button>';
      h += '</div></div>';
      return h;
    }

    function renderSide() {
      var html = !state.sel ? sideOverview()
        : (state.sel.kind === 'dep' ? sideDep(state.sel.subject, state.sel.index) : sideNode(state.sel.id));
      var prev = side.scrollTop;
      side.innerHTML = html;
      side.scrollTop = scrollTop || prev || 0;
    }

    /* ---------------- 编辑：只提交一次 apply ---------------- */
    function candidateModel() { return copy(state.model); }
    function submit(model, summary, done) {
      if (!A.send) { toast('宿主未提供提交入口'); return; }
      if (state.busy) return;
      state.busy = true;
      Promise.resolve(A.send({ type: 'apply', revision: state.revision, model: model, summary: summary }))
        .then(function (res) {
          state.busy = false;
          if (!res || res.ok === false) { toast((res && res.message) || '未写入：宿主拒绝了本次修改'); renderSide(); return; }
          if (res.snapshot) update(res.snapshot, true);
          else renderAll(false);
          if (done) done();
        })
        .catch(function (err) { state.busy = false; toast('提交失败：' + ((err && err.message) || err)); renderSide(); });
    }
    function toast(msg) {
      if (A.toast) { A.toast(msg); return; }
      if (g.U && g.U.toast) { g.U.toast(msg); return; }
      saveTip.hidden = false; saveTip.textContent = msg;
      setTimeout(function () { saveTip.hidden = true; }, 2600);
    }
    function unlink(subject, index) {
      var m = candidateModel(); var n = m && (m.nodes || []).filter(function (x) { return x.id === subject; })[0];
      if (!n) return;
      n.inputs = arr(n.inputs).filter(function (x, i) { return i !== index; });
      submit(m, '解除依赖：' + (state.byId[subject] || {}).name + ' 的第 ' + (index + 1) + ' 个操作数');
    }
    function setRole(subject, index, role) {
      var m = candidateModel(); var n = m && (m.nodes || []).filter(function (x) { return x.id === subject; })[0];
      if (!n || !n.inputs || !n.inputs[index]) return;
      n.inputs[index].role = role;
      submit(m, '调整角色：' + (state.byId[subject] || {}).name + ' 第 ' + (index + 1) + ' 个操作数 → ' + roleLabel(role));
    }
    function applyField(id, objectId, attrId, nodeName) {
      var m = candidateModel(); var n = m && (m.nodes || []).filter(function (x) { return x.id === id; })[0];
      if (!n) return;
      n.objectId = objectId; n.attrId = attrId;
      submit(m, '调整引用：' + (nodeName || id) + ' → ' + fieldText(objectId, attrId));
    }
    function addDependency(from, to) {
      var m = candidateModel();
      var t = m && (m.nodes || []).filter(function (x) { return x.id === to; })[0];
      var f = m && (m.nodes || []).filter(function (x) { return x.id === from; })[0];
      if (!t || !f) return;
      if (t.kind !== 'op' && t.kind !== 'metric') { toast('只有运算节点或公共指标可以有输入'); return; }
      if (t.kind === 'metric') { toast('公共指标引用不展开内部输入'); return; }
      t.inputs = arr(t.inputs);
      if (t.inputs.some(function (i) { return i && i.node === from && (i.role || 'value') === 'value'; }) && t.op !== 'divide') {
        /* 不重复追加同源同角色；不静默替换已有分母 */
        var hasRole = t.inputs.some(function (i) { return i && i.role === 'value'; });
        if (hasRole) { toast('该运算已有一个「取值」输入；如需另一个角色请在详情中调整'); return; }
      }
      t.inputs.push({ node: from, role: defaultRole(t) });
      submit(m, '新增依赖：' + f.name + ' → ' + t.name + '（' + roleLabel(t.inputs[t.inputs.length - 1].role) + '）');
    }
    function defaultRole(t) {
      var used = {}; arr(t.inputs).forEach(function (i) { if (i) used[i.role || 'value'] = 1; });
      if (t.op === 'divide') return used.numerator ? (used.denominator ? 'value' : 'denominator') : 'numerator';
      if (t.op === 'subtract' || t.op === 'multiply' || t.op === 'add') return used.left ? (used.right ? 'value' : 'right') : 'left';
      return 'value';
    }

    /* ---------------- 交互 ---------------- */
    function select(sel) { state.sel = sel; renderSide(); renderEdges(); }
    function nodeFromEvent(ev) {
      var t = ev.target.closest ? ev.target.closest('.mc-node') : null;
      return t && state.byId[t.dataset.id] ? { id: t.dataset.id, el: t } : null;
    }
    function toWorld(clientX, clientY) {
      var r = vp.getBoundingClientRect();
      return { x: (clientX - r.left - state.view.x) / state.view.k, y: (clientY - r.top - state.view.y) / state.view.k };
    }
    function startConnect(code) {
      state.connect = { from: code }; vp.classList.add('linking');
      root.querySelectorAll('.mc-step').forEach(function (s) { s.classList.toggle('on', s.dataset.step === '1'); });
    }
    function cancelConnect() {
      state.connect = null; vp.classList.remove('linking');
      root.querySelectorAll('.mc-step').forEach(function (s) { s.classList.remove('on'); });
      gTemp.setAttribute('visibility', 'hidden');
    }
    function completeConnect(to) {
      var from = state.connect && state.connect.from; cancelConnect();
      if (!from || from === to) return;
      addDependency(from, to);
    }
    function startPortDrag(code, e) {
      startConnect(code);
      gTemp.setAttribute('visibility', 'visible');
      var sx = e.clientX, sy = e.clientY, moved = false;
      function draw(ev) {
        if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > DRAG_THRESHOLD) moved = true;
        var a = centerOf(state.byId[code]), b = toWorld(ev.clientX, ev.clientY);
        var dx = b.x - a.x, dy = b.y - a.y;
        var s = edgePoint(a, dx, dy);
        gTemp.setAttribute('d', 'M' + s.x + ' ' + s.y + ' L' + b.x + ' ' + b.y);
        var over = ev.target.closest ? ev.target.closest('.mc-node') : null;
        Object.keys(nodeEls).forEach(function (k) { nodeEls[k].classList.toggle('hl', !!over && over.dataset.id === k); });
      }
      function up(ev) {
        window.removeEventListener('pointermove', draw); window.removeEventListener('pointerup', up);
        gTemp.setAttribute('visibility', 'hidden');
        Object.keys(nodeEls).forEach(function (k) { nodeEls[k].classList.remove('hl'); });
        var over = ev.target.closest ? ev.target.closest('.mc-node') : null;
        if (over && over.dataset.id && over.dataset.id !== code && state.byId[over.dataset.id]) completeConnect(over.dataset.id);
        else if (moved) cancelConnect();
      }
      window.addEventListener('pointermove', draw); window.addEventListener('pointerup', up);
    }

    vp.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      if (e.target.closest('.mc-node') || e.target.closest('g.edge') || e.target.closest('button')) return;
      if (state.connect) { cancelConnect(); return; }
      select(null);
      var sx = e.clientX, sy = e.clientY, ox = state.view.x, oy = state.view.y, moved = false;
      vp.classList.add('panning');
      function mv(ev) {
        if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 2) moved = true;
        if (moved) { state.view.x = ox + (ev.clientX - sx); state.view.y = oy + (ev.clientY - sy); applyView(); }
      }
      function up() { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); vp.classList.remove('panning'); if (moved) scheduleSave(); }
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    });
    vp.addEventListener('wheel', function (e) {
      var r = vp.getBoundingClientRect();
      var sx = e.clientX - r.left, sy = e.clientY - r.top;
      var k0 = state.view.k, k1 = clamp(k0 * Math.pow(1.0016, -e.deltaY), MIN_K, MAX_K);
      if (k1 === k0) return;
      e.preventDefault(); e.stopPropagation();
      var wx = (sx - state.view.x) / k0, wy = (sy - state.view.y) / k0;
      state.view.k = k1; state.view.x = sx - wx * k1; state.view.y = sy - wy * k1;
      applyView(); scheduleSave();
    }, { passive: false });
    world.addEventListener('pointerdown', function (e) {
      var port = e.target.closest ? e.target.closest('.mc-port') : null;
      if (port) { e.stopPropagation(); e.preventDefault(); startPortDrag(port.dataset.port, e); return; }
      var hit = nodeFromEvent(e); if (!hit) return;
      e.stopPropagation(); e.preventDefault();
      var n = state.byId[hit.id], el = hit.el;
      var sx = e.clientX, sy = e.clientY, nx = n.x, ny = n.y, moved = false, undoed = false;
      function mv(ev) {
        var dx = (ev.clientX - sx) / state.view.k, dy = (ev.clientY - sy) / state.view.k;
        if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > DRAG_THRESHOLD) { moved = true; if (!undoed) { pushUndo(); undoed = true; } el.classList.add('dragging'); }
        if (moved) { n.x = Math.round(nx + dx); n.y = Math.round(ny + dy); el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; renderEdges(); }
      }
      function up() {
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
        el.classList.remove('dragging');
        if (moved) scheduleSave();
        else if (state.connect) completeConnect(hit.id);
        else select({ kind: 'node', id: hit.id });
      }
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    });
    world.addEventListener('keydown', function (e) {
      var hit = nodeFromEvent(e); if (!hit) return;
      var k = e.key;
      if (k === 'Enter' || k === ' ') { e.preventDefault(); if (state.connect) completeConnect(hit.id); else select({ kind: 'node', id: hit.id }); }
      else if (k === 'c' || k === 'C') { e.preventDefault(); startConnect(hit.id); }
      else if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
        e.preventDefault();
        var n = state.byId[hit.id]; pushUndo();
        var step = e.shiftKey ? 1 : 12;
        if (k === 'ArrowLeft') n.x -= step; if (k === 'ArrowRight') n.x += step;
        if (k === 'ArrowUp') n.y -= step; if (k === 'ArrowDown') n.y += step;
        hit.el.style.left = n.x + 'px'; hit.el.style.top = n.y + 'px'; renderEdges(); scheduleSave();
      }
    });

    root.addEventListener('click', function (e) {
      var t = e.target; if (!t.closest) return;
      var eg = t.closest('g.edge');
      if (eg && eg.getAttribute('data-mc-edge') !== null) {
        select({ kind: 'dep', subject: eg.getAttribute('data-subject'), index: Number(eg.getAttribute('data-index')) }); return;
      }
      /* 动作按钮优先于所在行：行内按钮（解除 / 调整引用等）不被行点击吞掉 */
      var act = t.closest('[data-mc]');
      if (!act) {
        var go = t.closest('[data-mc-goto]');
        if (go && go.getAttribute('data-mc-goto')) { select({ kind: 'node', id: go.getAttribute('data-mc-goto') }); return; }
        var row = t.closest('[data-mc-row]');
        if (row) {
          if (row.dataset.mcRow === 'dep') select({ kind: 'dep', subject: row.dataset.id, index: Number(row.dataset.i) });
          else select({ kind: 'node', id: row.dataset.id });
        }
        return;
      }
      var k = act.dataset.mc, id = act.dataset.id;
      if (k === 'fit') fitView();
      else if (k === 'auto') { pushUndo(); autoLayout(); syncNodePos(); renderEdges(); fitView(); scheduleSave(); }
      else if (k === 'undo') { if (!state.undo.length) return; state.redo.push(snapshotLayout()); applyLayout(state.undo.pop()); syncNodePos(); renderEdges(); applyView(); scheduleSave(); syncHistoryButtons(); }
      else if (k === 'redo') { if (!state.redo.length) return; state.undo.push(snapshotLayout()); applyLayout(state.redo.pop()); syncNodePos(); renderEdges(); applyView(); scheduleSave(); syncHistoryButtons(); }
      else if (k === 'expand') { state.expanded = !state.expanded; stage.classList.toggle('expanded', state.expanded); root.querySelector('#mcBody').classList.toggle('stage-expanded', state.expanded); act.classList.toggle('primary', state.expanded); setTimeout(fitView, 30); }
      else if (k === 'zoomin' || k === 'zoomout') zoomBy(k === 'zoomin' ? 1.2 : 1 / 1.2);
      else if (k === 'back') { select(null); }
      else if (k === 'toEditor') { if (A.send) Promise.resolve(A.send({ type: 'view', revision: state.revision, target: 'editor', nodeId: id })).catch(function () { }); }
      else if (k === 'unlink') { if (state.readOnly) return; unlink(id, Number(act.dataset.i)); }
      else if (k === 'pickField') { state.pickFieldFor = id; renderSide(); }
      else if (k === 'pickFieldCancel') { state.pickFieldFor = ''; renderSide(); }
      else if (k === 'applyField') { applyPickField(id); }
      else if (k === 'promoteAsk') { state.pendingPromote = id; renderSide(); }
      else if (k === 'promoteCancel') { state.pendingPromote = ''; renderSide(); }
      else if (k === 'promote') {
        state.pendingPromote = '';
        if (!A.send) { toast('宿主未提供提交入口'); return; }
        Promise.resolve(A.send({ type: 'promote', revision: state.revision, nodeId: id }))
          .then(function (res) { if (!res || res.ok === false) toast((res && res.message) || '宿主拒绝了转为公共指标'); else if (res.snapshot) update(res.snapshot, true); })
          .catch(function (err) { toast('提交失败：' + ((err && err.message) || err)); });
      }
    });
    function applyPickField(id) {
      var box = side.querySelector('.mc-picker'); if (!box) return;
      var o = box.querySelector('[data-mc-pick="object"]'), a = box.querySelector('[data-mc-pick="attr"]');
      var objectId = o ? o.value : '', attrId = a ? a.value : '';
      if (!objectId || !attrId) { toast('请选择业务对象与业务属性'); return; }
      state.pickFieldFor = '';
      applyField(id, objectId, attrId, (state.byId[id] || {}).name);
    }
    side.addEventListener('change', function (e) {
      var s = e.target.closest ? e.target.closest('[data-mc-role]') : null;
      if (s) { if (state.readOnly) { renderSide(); return; } setRole(s.dataset.mcRole, Number(s.dataset.mcI), s.value); return; }
      var o = e.target.closest ? e.target.closest('[data-mc-pick="object"]') : null;
      if (o) {
        var cur = state.byId[state.pickFieldFor];
        if (cur) { cur.objectId = o.value; cur.attrId = (arr((objDef(o.value) || {}).attrs)[0] || {}).id || ''; renderSide(); }
      }
    });
    side.addEventListener('scroll', function (e) { if (e.target && e.target.classList && e.target.classList.contains('mc-det')) scrollTop = e.target.scrollTop; }, true);
    function zoomBy(f) {
      var W = vp.clientWidth || 720, H = vp.clientHeight || 480;
      var k0 = state.view.k, k1 = clamp(k0 * f, MIN_K, MAX_K);
      var wx = (W / 2 - state.view.x) / k0, wy = (H / 2 - state.view.y) / k0;
      state.view.k = k1; state.view.x = W / 2 - wx * k1; state.view.y = H / 2 - wy * k1;
      applyView(); scheduleSave();
    }
    function onKey(e) {
      if (!document.contains(host)) { document.removeEventListener('keydown', onKey); return; }
      if (e.key === 'Escape' && state.connect) cancelConnect();
    }
    document.addEventListener('keydown', onKey);

    /* ---------------- 初始化 / 更新 ---------------- */
    function renderAll(refit) {
      renderNodes(); syncNodePos(); renderEdges(); renderSide(); syncHistoryButtons();
      emptyEl.hidden = state.nodes.length > 0;
      roChip.hidden = !state.readOnly;
      if (!state.nodes.length) emptyEl.innerHTML = '<div class="t">尚未定义指标计算</div><div class="d">从共建区确认口径后，这里会显示计算节点与依赖。</div>';
      if (refit) fitView();
    }
    function initialPlace() {
      var saved = readLayout(state.modelId);
      /* 没有本机布局时按计算依赖自动布局（输入在左、结果在右），不用通用网格 */
      if (!saved || !saved.pos) { autoLayout(); return { saved: saved, unplaced: 0 }; }
      var placed = [];
      if (saved && saved.pos) state.nodes.forEach(function (n) { var p = saved.pos[n.id]; if (p) { n.x = p[0]; n.y = p[1]; placed.push(n.id); } });
      var unplaced = placeUnplaced(placed);
      if (saved && saved.view) { state.view.x = saved.view[0]; state.view.y = saved.view[1]; state.view.k = saved.view[2] || 1; }
      return { saved: saved, unplaced: unplaced };
    }

    load(snapshot);
    var init = initialPlace();
    renderAll(false);
    applyView();
    if (!init.saved || !init.saved.view || init.unplaced) fitView();
    persist();

    function update(next, keepSel) {
      var keepView = { x: state.view.x, y: state.view.y, k: state.view.k };
      var keepSelState = keepSel ? state.sel : null;
      var keepScroll = scrollTop;
      var keepPick = state.pickFieldFor, keepPromote = state.pendingPromote;
      load(next || {});
      state.view = keepView;
      state.sel = keepSelState;
      state.pickFieldFor = keepPick; state.pendingPromote = keepPromote;
      if (state.sel && state.sel.kind === 'node' && !state.byId[state.sel.id]) state.sel = null;
      var placed = [];
      var saved = readLayout(state.modelId);
      if (saved && saved.pos) state.nodes.forEach(function (n) { var p = saved.pos[n.id]; if (p) { n.x = p[0]; n.y = p[1]; placed.push(n.id); } });
      if (!saved || !saved.pos) autoLayout(); else placeUnplaced(placed);
      renderAll(false);
      applyView();
      scrollTop = keepScroll;
      if (side.querySelector('.mc-det')) side.scrollTop = keepScroll;
    }

    function destroy() {
      document.removeEventListener('keydown', onKey);
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; try { persist(); } catch (e) { } }
      try { host.innerHTML = ''; } catch (e) { }
    }
    return { update: update, destroy: destroy, state: state, version: VERSION };
  }

  var api = {
    version: VERSION, NS: NS, project: project,
    mount: function (host, snapshot, actions) { return create(host, snapshot, actions); }
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else g.MetricCanvas = api;
})(typeof window === 'object' ? window : globalThis);
