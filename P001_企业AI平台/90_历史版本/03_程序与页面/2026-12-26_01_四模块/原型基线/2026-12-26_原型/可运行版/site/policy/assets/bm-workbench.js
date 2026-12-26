/* ============================================================================
 * v0.30 · 任务10/11B｜交互式业务建模画布（B 独立交付）
 * 文件：assets/bm-workbench.js（配合 assets/bm-workbench.css）
 *
 * 对外只暴露一个入口（原生 JS，file:// 可直接加载，不依赖任何框架）：
 *   window.BMWorkbench.mount(host, snapshot, actions) -> { destroy(), refresh() }
 *
 * snapshot（只读普通数据，宿主负责准备；计数未知可为空）：
 *   { modelId, modelName, version, status,
 *     nodes:    [{ id, name, count, status, identity, grain, srcVer, srcName, published, attrs:[{code,label,mapped,req}] }],
 *     relations:[{ id, from, to, name, card, joins:[{l,r}], constraint, desc, via,
 *                  check:{ rows, matched, unmatched, rate, error, sample, diagnosis? } }],
 *     metrics:  [{ id, name, status, objectIds, relationIds, depText }] }
 *
 * actions（宿主负责，缺项则对应入口自动隐藏）：
 *   addMember() / addMetric() / newRelation({from,to}) / editRelation(id) /
 *   openObject(code) / openMetric(id) / removeMember(code)
 *
 * 边界：本模块只负责「选中、视野、布局、临时连线」与只读展示。
 *      拖动只改摆放（写入本机显示偏好），绝不修改业务数据、不触发发布、不调用会改写状态的核验。
 * ==========================================================================*/
(function (g) {
  'use strict';

  var NS = 'psp_ui_bm10_v1';
  var VERSION = '1.0.0';
  var NODE_W = 188, NODE_H = 58, M_W = 176, M_H = 46;
  var DRAG_THRESHOLD = 4;
  var MIN_K = 0.35, MAX_K = 2.4;

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function svgEl(tag, attrs) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function nodeSize(n) { return n && n.__metric ? { w: M_W, h: M_H } : { w: NODE_W, h: NODE_H }; }
  function rectOf(n) { var s = nodeSize(n); return { x: n.x, y: n.y, w: s.w, h: s.h }; }
  function centerOf(n) { var s = nodeSize(n); return { x: n.x + s.w / 2, y: n.y + s.h / 2 }; }
  function edgePoint(c, dx, dy, r) {
    var hw = r.w / 2 + 5, hh = r.h / 2 + 5;
    var tx = dx > 0 ? hw / dx : (dx < 0 ? -hw / dx : Infinity);
    var ty = dy > 0 ? hh / dy : (dy < 0 ? -hh / dy : Infinity);
    var t = Math.min(tx, ty); if (!isFinite(t) || t <= 0) t = 0;
    return { x: c.x + dx * t, y: c.y + dy * t };
  }
  function shortName(name, n) { var s = String(name || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  /* 关系状态只区分两件事：定义是否可用（blocked/unknown 才是问题）、以及是否带当前数据观测（observed）。
   * 观测不是结论，一律用中性标签，不用绿色对钩表示匹配事实。 */
  function statusChip(status) {
    var map = { pass: ['', '无需说明的观测'], observed: ['', '已按当前数据观测'], warn: ['', '已按当前数据观测'], blocked: ['bad', '定义失效'], unknown: ['bad', '取数不可读'] };
    var m = map[status];
    if (!m) return '<span class="bmw-tagchip">状态未标记</span>';
    return '<span class="bmw-tagchip ' + m[0] + '">' + m[1] + '</span>';
  }
  function diagnosticLabel(s) { return ({ pass: '无需说明的观测', observed: '已按当前数据观测', warn: '已按当前数据观测', blocked: '定义失效', unknown: '取数不可读' })[s] || '状态未标记'; }
  /* 关系状态是否指向「需要处理的问题」：只有定义失效与取数不可读算问题 */
  function isRelProblem(s) { return s === 'blocked' || s === 'unknown'; }
  /* 节点状态＝取数口径标签（与计数同源），不使用「存在已发布版本」标记草稿 */
  function basisLabel(n) {
    if (n.status === '对象不存在') return '对象不存在';
    if (n.status === '已停用') return '已停用';
    if (n.basis === 'formal') return '已发布';
    if (n.basis === 'draft') return '草稿';
    return '口径未知';
  }
  function countText(c) { return (c === null || c === undefined) ? '—' : (c.toLocaleString() + ' 条'); }
  /* 反向读法的基数：交换「起点一 / 终点一」的角色；1:1 与 N:M 不变 */
  function flipCard(card) {
    var c = String(card || '');
    if (c === 'N:1') return '1:N';
    if (c === '1:N') return 'N:1';
    return c || '未声明';
  }
  function reqText(req) { return req === true ? '必须有对应（已声明）' : (req === false ? '允许无对应（已声明）' : '未声明（按未声明处理，不推断）'); }
  function distText(d) {
    if (!d || d.total === null || d.total === undefined) return '尚未核验';
    return '唯一 ' + numCell(d.one) + ' · 多候选 ' + numCell(d.many) + ' · 无对应 ' + numCell(d.none) + ' · 键缺失 ' + numCell(d.missingKey) + ' / 合计 ' + numCell(d.total);
  }
  function numCell(v) { return (v === undefined || v === null) ? '未知' : v; }
  function sampleLabel(sp) {
    if (sp === null || sp === undefined) return '记录';
    if (typeof sp === 'string' || typeof sp === 'number') return String(sp);
    if (sp.key !== undefined && sp.key !== null) return String(sp.key);
    return '记录';
  }
  function extend(ex, x1, y1, x2, y2) {
    if (!ex) ex = { x1: x1, y1: y1, x2: x2, y2: y2 };
    else { ex.x1 = Math.min(ex.x1, x1); ex.y1 = Math.min(ex.y1, y1); ex.x2 = Math.max(ex.x2, x2); ex.y2 = Math.max(ex.y2, y2); }
    return ex;
  }

  /* ---------------- 布局显示偏好（localStorage，命名空间隔离） ---------------- */
  function storageKey(modelId) { return NS + ':' + String(modelId || 'default'); }
  function readLayout(modelId) {
    try { return JSON.parse(g.localStorage.getItem(storageKey(modelId)) || 'null') || null; } catch (e) { return null; }
  }
  function writeLayout(modelId, data) {
    try { g.localStorage.setItem(storageKey(modelId), JSON.stringify(data)); return true; } catch (e) { return false; }
  }

  /* ---------------- 实例 ---------------- */
  function create(host, snapshot, actions) {
    var S = snapshot || {}, A = actions || {};
    var state = {
      modelId: S.modelId || 'default',
      modelName: S.modelName || '',
      version: S.version || '',
      status: S.status || '',
      nodes: [],
      rels: arr(S.relations).map(function (r) { return {
        id: r.id, from: r.from, to: r.to, name: r.name, card: r.card, joins: arr(r.joins),
        constraint: r.constraint || '', desc: r.desc || '', via: r.via || '', check: r.check || null,
        inverseName: r.inverseName || '',
        /* 关系含义（可选）：只读展示；未声明不补造，反向读法只换展示 */
        semantic: r.semantic ? {
          typeId: r.semantic.typeId || '', version: r.semantic.version || '',
          label: r.semantic.label || '', inverseLabel: r.semantic.inverseLabel || '',
          base: r.semantic.base || '', inverse: r.semantic.inverse || '',
          symmetric: r.semantic.symmetric === true, transitive: r.semantic.transitive === true ? true : (r.semantic.transitive === false ? false : null),
          inference: r.semantic.inference === true, scope: r.semantic.scope || null,
          status: r.semantic.status || 'adopted', note: r.semantic.note || ''
        } : null,
        semanticUnknown: !r.semantic,
        requiredFrom: (r.requiredFrom === true ? true : (r.requiredFrom === false ? false : null)),
        requiredTo: (r.requiredTo === true ? true : (r.requiredTo === false ? false : null))
      }; }),
      metrics: arr(S.metrics).map(function (m) { return {
        id: m.id, name: m.name, status: m.status || '', objectIds: arr(m.objectIds), relationIds: arr(m.relationIds),
        depText: arr(m.depText), relBinding: m.relBinding || null
      }; }),
      basis: S.basis || null,
      view: { x: 24, y: 18, k: 1 },
      sel: null, focusId: null, q: '',
      sideCollapsed: false, expanded: false, showDeps: false, revRel: false,
      connect: null, undo: [], redo: [], saved: true,
      revMap: {}, labelExtents: null,
      sideMode: 'list', savedList: { q: '', scroll: 0 }
    };
    var seen = {};
    arr(S.nodes).forEach(function (n) {
      if (!n || seen[n.id]) return; seen[n.id] = 1;
      state.nodes.push({
        id: n.id, name: n.name || n.id, count: (n.count === 0 || n.count) ? n.count : null,
        status: n.status || '', identity: arr(n.identity), grain: n.grain || '', srcVer: n.srcVer || '',
        srcName: n.srcName || '', published: !!n.published, attrs: arr(n.attrs), x: 0, y: 0,
        basis: n.basis || (n.published ? 'formal' : 'unknown'),
        pubCount: (n.pubCount === 0 || n.pubCount) ? n.pubCount : null, pubVer: n.pubVer || '', pubErr: n.pubErr || ''
      });
    });
    var byId = {};
    state.nodes.forEach(function (n) { byId[n.id] = n; });

    host.innerHTML = '';
    var root = document.createElement('div');
    root.className = 'bmw';
    root.innerHTML =
      '<div class="bmw-head">' +
        '<span class="bmw-legend"><span class="k"><span class="sw"></span>业务关系</span>' +
        '<span class="k"><span class="sw dash"></span>指标依赖</span></span>' +
        '<span class="bmw-steps" id="bmwSteps"><span class="bmw-step" data-step="1">拖动连接点</span>' +
        '<span class="bmw-link"></span><span class="bmw-step" data-step="2">落到目标对象</span></span>' +
        '<span class="sp"></span>' +
        '<button class="bmw-btn" data-bmw="deps" title="显示 / 隐藏指标依赖（虚线）">显示指标依赖</button>' +
        '<button class="bmw-btn" data-bmw="fit" title="让全部节点适应当前视口">适配视图</button>' +
        '<button class="bmw-btn" data-bmw="auto" title="按关系重新排列节点">自动布局</button>' +
        '<button class="bmw-btn" data-bmw="undo" title="撤销布局" disabled>撤销</button>' +
        '<button class="bmw-btn" data-bmw="redo" title="重做布局" disabled>重做</button>' +
        '<button class="bmw-btn" data-bmw="expand" title="展开 / 收起大画布">大画布</button>' +
      '</div>' +
      '<div class="bmw-body" id="bmwBody">' +
        '<div class="bmw-stage" id="bmwStage">' +
          '<div class="bmw-viewport" id="bmwVp" tabindex="0" role="application" aria-label="业务模型关系画布">' +
            '<div class="bmw-world" id="bmwWorld"></div>' +
          '</div>' +
          '<div class="bmw-mini">' +
            '<button class="bmw-btn ghost" data-bmw="zoomout" aria-label="缩小">－</button>' +
            '<button class="bmw-btn ghost" data-bmw="zoomin" aria-label="放大">＋</button>' +
          '</div>' +
          '<div class="bmw-empty" id="bmwEmpty" hidden></div>' +
          '<div class="bmw-save" id="bmwSave" hidden></div>' +
        '</div>' +
        '<aside class="bmw-side" id="bmwSide"></aside>' +
      '</div>';
    host.appendChild(root);

    var vp = root.querySelector('#bmwVp');
    var world = root.querySelector('#bmwWorld');
    var stage = root.querySelector('#bmwStage');
    var side = root.querySelector('#bmwSide');
    var saveTip = root.querySelector('#bmwSave');

    var svg = svgEl('svg', { class: 'bmw-edges', width: 8000, height: 6000, viewBox: '-4000 -3000 8000 6000' });
    svg.style.left = '-4000px'; svg.style.top = '-3000px';
    var gRel = svgEl('g', {}); var gDep = svgEl('g', {});
    var gTemp = svgEl('path', { class: 'line' });
    gTemp.setAttribute('visibility', 'hidden'); gTemp.setAttribute('stroke-dasharray', '5 4'); gTemp.setAttribute('stroke', '#94a3b8');
    var defs = svgEl('defs', {});
    ['#1e40af', '#c02626', '#b26a00', '#64748b'].forEach(function (col, i) {
      var mk = svgEl('marker', { id: 'bmwArrow' + i, markerWidth: 9, markerHeight: 9, refX: 8, refY: 3, orient: 'auto' });
      mk.appendChild(svgEl('path', { d: 'M0,0 L0,6 L8,3 z', fill: col }));
      defs.appendChild(mk);
    });
    svg.appendChild(defs); svg.appendChild(gDep); svg.appendChild(gRel); svg.appendChild(gTemp);
    world.appendChild(svg);

    var nodeEls = {};
    state.nodes.forEach(function (n) {
      var d = document.createElement('div');
      d.className = 'bmw-node'; d.dataset.id = n.id; d.tabIndex = 0;
      d.setAttribute('role', 'button');
      d.setAttribute('aria-label', n.name + ' 业务对象');
      d.innerHTML = '<div class="nm">' + esc(n.name) + '</div>' +
        '<div class="meta"><span class="dot' + (n.basis === 'formal' ? ' ok' : (n.basis === 'unknown' ? ' bad' : '')) + '"></span>' +
        '<span>' + esc(basisLabel(n)) + '</span>' +
        '<span class="num">' + (n.count === null ? '—' : (n.count.toLocaleString() + ' 条')) + '</span></div>' +
        '<span class="bmw-port" data-port="' + esc(n.id) + '" role="button" tabindex="-1" title="从这里拖到目标对象以新建关系"></span>';
      d.__node = n;
      world.appendChild(d); nodeEls[n.id] = d;
    });

    /* ---------------- 视图与布局 ---------------- */
    function applyView() {
      world.style.transform = 'translate(' + state.view.x + 'px,' + state.view.y + 'px) scale(' + state.view.k + ')';
    }
    function snapshotLayout() {
      var pos = {}; state.nodes.forEach(function (n) { pos[n.id] = [Math.round(n.x), Math.round(n.y)]; });
      return { pos: pos, view: [Math.round(state.view.x), Math.round(state.view.y), Math.round(state.view.k * 1000) / 1000] };
    }
    function applyLayout(l) {
      if (!l) return;
      if (l.pos) Object.keys(l.pos).forEach(function (id) { if (byId[id]) { byId[id].x = l.pos[id][0]; byId[id].y = l.pos[id][1]; } });
      if (l.view) { state.view.x = l.view[0]; state.view.y = l.view[1]; state.view.k = l.view[2] || 1; }
    }
    var saveTimer = null;
    function scheduleSave() {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(persist, 320);
    }
    function persist() {
      var ok = writeLayout(state.modelId, snapshotLayout());
      state.saved = ok;
      saveTip.hidden = ok;
      if (!ok) saveTip.textContent = '布局未能保存（本机存储不可用或已满）；本次仍可继续操作，退出后布局不会保留。';
    }
    function autoLayout() {
      var indeg = {}, adj = {};
      state.nodes.forEach(function (n) { indeg[n.id] = 0; adj[n.id] = []; });
      state.rels.forEach(function (r) { if (byId[r.from] && byId[r.to]) { indeg[r.to] = (indeg[r.to] || 0) + 1; adj[r.from].push(r.to); } });
      var roots = state.nodes.filter(function (n) { return !indeg[n.id]; }).map(function (n) { return n.id; });
      if (!roots.length && state.nodes.length) roots = [state.nodes[0].id];
      var depth = {}, q = roots.slice(), guard = 0;
      roots.forEach(function (id) { depth[id] = 0; });
      while (q.length && guard++ < 5000) {
        var cur = q.shift();
        adj[cur].forEach(function (nx) { if (depth[nx] === undefined) { depth[nx] = depth[cur] + 1; q.push(nx); } });
      }
      state.nodes.forEach(function (n) { if (depth[n.id] === undefined) depth[n.id] = 9; });
      var cols = {};
      state.nodes.forEach(function (n) { (cols[depth[n.id]] = cols[depth[n.id]] || []).push(n); });
      var x = 40;
      Object.keys(cols).map(Number).sort(function (a, b) { return a - b; }).forEach(function (d) {
        var col = cols[d].sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
        var y0 = 40, gapY = NODE_H + 26;
        col.forEach(function (n, i) { n.x = x; n.y = y0 + i * gapY; });
        x += NODE_W + 96;
      });
    }
    /* 仅摆放在本机布局中没有坐标的新增节点（放到已有节点下方），不动已有坐标 → 节点增减不串位 */
    function placeUnplaced(placedIds) {
      var unplaced = state.nodes.filter(function (n) { return placedIds.indexOf(n.id) < 0; });
      if (!unplaced.length) return 0;
      var placed = state.nodes.filter(function (n) { return placedIds.indexOf(n.id) >= 0; });
      var x0 = 40, y0 = 40;
      if (placed.length) {
        var minX = Infinity, maxY = -Infinity;
        placed.forEach(function (n) { minX = Math.min(minX, n.x); maxY = Math.max(maxY, n.y + NODE_H); });
        x0 = isFinite(minX) ? minX : 40; y0 = maxY + 40;
      }
      var perRow = 3;
      unplaced.forEach(function (n, i) {
        n.x = x0 + (i % perRow) * (NODE_W + 42);
        n.y = y0 + Math.floor(i / perRow) * (NODE_H + 26);
      });
      return unplaced.length;
    }
    function fitView() {
      if (!state.nodes.length) { state.view = { x: 24, y: 18, k: 1 }; applyView(); return; }
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      state.nodes.forEach(function (n) {
        minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + NODE_W); maxY = Math.max(maxY, n.y + NODE_H);
      });
      /* 适配必须覆盖完整标签（含底框），否则中文标签与标签框会贴边裁切 */
      var le = state.labelExtents;
      if (le) { minX = Math.min(minX, le.x1); minY = Math.min(minY, le.y1); maxX = Math.max(maxX, le.x2); maxY = Math.max(maxY, le.y2); }
      var pad = 34, W = vp.clientWidth || 720, H = vp.clientHeight || 480;
      var k = clamp(Math.min((W - pad * 2) / Math.max(1, maxX - minX), (H - pad * 2) / Math.max(1, maxY - minY)), MIN_K, 1.1);
      state.view.k = k;
      state.view.x = pad - minX * k + Math.max(0, (W - pad * 2 - (maxX - minX) * k) / 2);
      state.view.y = pad - minY * k + Math.max(0, (H - pad * 2 - (maxY - minY) * k) / 2);
      applyView();
    }
    function pushUndo() {
      state.undo.push(snapshotLayout());
      if (state.undo.length > 40) state.undo.shift();
      state.redo.length = 0; syncHistoryButtons();
    }
    function syncHistoryButtons() {
      var u = root.querySelector('[data-bmw="undo"]'), r = root.querySelector('[data-bmw="redo"]');
      if (u) u.disabled = !state.undo.length;
      if (r) r.disabled = !state.redo.length;
    }
    function undo() { if (!state.undo.length) return; state.redo.push(snapshotLayout()); applyLayout(state.undo.pop()); syncNodePos(); renderEdges(); applyView(); scheduleSave(); syncHistoryButtons(); }
    function redo() { if (!state.redo.length) return; state.undo.push(snapshotLayout()); applyLayout(state.redo.pop()); syncNodePos(); renderEdges(); applyView(); scheduleSave(); syncHistoryButtons(); }

    /* ---------------- 边与标签 ---------------- */
    function metricNodes() {
      if (!state.showDeps || !state.metrics.length) return [];
      var maxY = 0, minX = Infinity;
      state.nodes.forEach(function (n) { maxY = Math.max(maxY, n.y + NODE_H); minX = Math.min(minX, n.x); });
      if (!state.nodes.length) { maxY = 0; minX = 40; }
      var y = maxY + 112, x0 = isFinite(minX) ? minX : 40;
      return state.metrics.map(function (m, i) {
        return { __metric: true, id: 'MET#' + m.id, mid: m.id, name: m.name, x: x0 + i * (M_W + 42), y: y };
      });
    }
    var metricEls = {};
    function renderMetricLayer() {
      Object.keys(metricEls).forEach(function (k) { metricEls[k].remove(); delete metricEls[k]; });
      var list = metricNodes();
      list.forEach(function (m) {
        var d = document.createElement('div');
        d.className = 'bmw-node metric'; d.style.width = M_W + 'px'; d.style.height = M_H + 'px';
        d.dataset.id = m.id; d.tabIndex = 0;
        d.setAttribute('aria-label', m.name + ' 业务指标');
        d.innerHTML = '<div class="nm">' + esc(shortName(m.name, 16)) + '</div>' +
          '<div class="meta"><span>指标</span><span class="num">' + esc(m.mid) + '</span></div>';
        d.__node = m; world.appendChild(d); metricEls[m.id] = d;
      });
      return list;
    }
    function syncNodePos() {
      state.nodes.forEach(function (n) { var d = nodeEls[n.id]; if (d) { d.style.left = n.x + 'px'; d.style.top = n.y + 'px'; } });
    }
    function renderEmpty() {
      var e = root.querySelector('#bmwEmpty'); if (!e) return;
      if (state.nodes.length) { e.hidden = true; e.innerHTML = ''; return; }
      e.hidden = false;
      e.innerHTML = '<div class="t">当前模型还没有业务对象</div>' +
        '<div class="d">直接加入已有业务对象即可开始建模；只有一个对象时也能维护与验证，不强迫建立关系。对象与属性映射在「业务对象管理」维护，本页只引用。</div>' +
        '<div class="bmw-actions">' +
          (A.addMember ? '<button class="bmw-btn primary" data-bmw-act="addMember">添加业务对象</button>' : '') +
          (A.addMetric ? '<button class="bmw-btn" data-bmw-act="addMetric">添加业务指标</button>' : '') +
        '</div>';
    }
    function isSel(kind, id) { return state.sel && state.sel.kind === kind && state.sel.id === id; }
    function edgeState(r) {
      /* 默认连线只表达「业务名称 + 基数」：红/橙不再由当前样本的命中分布产生，
       * 只有定义失效（端点 / 关联字段引用失效）与取数不可读才标出问题色。
       * 命中比例等数据事实放到侧栏「匹配情况」按需查看。 */
      var c = r.check || {}, d = c.diagnosis || null, s = d ? d.status : '';
      if (s === 'blocked') return { cls: 'blocked', color: '#c02626', arrow: 1, rate: '' };
      if (s === 'unknown') return { cls: 'unknown', color: '#64748b', arrow: 3, rate: '' };
      if (!d) return c.error ? { cls: 'blocked', color: '#c02626', arrow: 1, rate: '' } : { cls: 'unknown', color: '#64748b', arrow: 3, rate: '' };
      return { cls: '', color: '#1e40af', arrow: 0, rate: '' };
    }
    /* 标签避让：整块标签不能压卡片、也不能互相压；沿法线双向试探，厚度按中文字体实际测宽 */
    function labelPoint(p1, c, p2, off, nx, ny, all, placed, w, h) {
      var bx = 0.25 * p1.x + 0.5 * c.x + 0.25 * p2.x;
      var by = 0.25 * p1.y + 0.5 * c.y + 0.25 * p2.y;
      if (!off) { bx = (p1.x + p2.x) / 2; by = (p1.y + p2.y) / 2; }
      function hitNode(x, y) {
        for (var i = 0; i < all.length; i++) {
          var r = rectOf(all[i]);
          if ((x - w / 2) < (r.x + r.w + 6) && (x + w / 2) > (r.x - 6) && (y - h / 2) < (r.y + r.h + 6) && (y + h / 2) > (r.y - 6)) return true;
        }
        return false;
      }
      function hitLabel(x, y) {
        for (var i = 0; i < placed.length; i++) {
          var b = placed[i];
          if ((x - w / 2) < (b.x + b.w + 6) && (x + w / 2) > (b.x - 6) && (y - h / 2) < (b.y + b.h + 6) && (y + h / 2) > (b.y - 6)) return true;
        }
        return false;
      }
      function free(x, y) { return !hitNode(x, y) && !hitLabel(x, y); }
      if (free(bx, by)) return { x: bx, y: by };
      var dirs = off >= 0 ? [1, -1] : [-1, 1];
      for (var k = 0; k < dirs.length; k++) {
        for (var d = 26; d <= 420; d += 24) {
          var x = bx + nx * d * dirs[k], y = by + ny * d * dirs[k];
          if (free(x, y)) return { x: x, y: y };
        }
      }
      /* 兜底：沿边方向再试（避免长边中段被两端卡片夹住时无法落位） */
      for (var t = 0.2; t <= 0.81; t += 0.15) {
        var px = p1.x + (p2.x - p1.x) * t, py = p1.y + (p2.y - p1.y) * t;
        for (var k2 = 0; k2 < 2; k2++) {
          for (var d2 = 24; d2 <= 200; d2 += 24) {
            var x2 = px + nx * d2 * dirs[k2], y2 = py + ny * d2 * dirs[k2];
            if (free(x2, y2)) return { x: x2, y: y2 };
          }
        }
      }
      return { x: bx + nx * 440 * (off >= 0 ? 1 : -1), y: by + ny * 440 * (off >= 0 ? 1 : -1) };
    }
    /* 按实际渲染宽度测量中文标签（CJK 不能用字符数估算） */
    function measureWidth(tx, fallback) {
      try {
        var w = tx.getComputedTextLength ? tx.getComputedTextLength() : 0;
        if (w > 0) return w;
      } catch (e) { }
      try {
        var b = tx.getBBox ? tx.getBBox() : null;
        if (b && b.width > 0) return b.width;
      } catch (e2) { }
      return fallback;
    }
    function renderEdges() {
      gRel.innerHTML = ''; gDep.innerHTML = '';
      renderEmpty();
      var all = state.nodes.slice();
      var mlist = renderMetricLayer();
      mlist.forEach(function (m) { all.push(m); });
      var placed = [];
      var ex = null;

      var groups = {};
      state.rels.forEach(function (r) {
        if (!byId[r.from] || !byId[r.to]) return;
        var a = r.from, b = r.to, key = a < b ? a + '|' + b : b + '|' + a;
        (groups[key] = groups[key] || []).push(r);
      });
      Object.keys(groups).forEach(function (key) {
        var list = groups[key].slice().sort(function (x, y) { return String(x.id).localeCompare(String(y.id)); });
        list.forEach(function (r, i) {
          var A0 = byId[r.from], B0 = byId[r.to];
          var ca = centerOf(A0), cb = centerOf(B0);
          var dx = cb.x - ca.x, dy = cb.y - ca.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
          var nx = -dy / len, ny = dx / len;
          var off = (i - (list.length - 1) / 2) * 24;
          var p1 = edgePoint(ca, dx, dy, rectOf(A0));
          var p2 = edgePoint(cb, -dx, -dy, rectOf(B0));
          var c = { x: (ca.x + cb.x) / 2 + nx * off * 2, y: (ca.y + cb.y) / 2 + ny * off * 2 };
          var d = off ? ('M' + p1.x + ' ' + p1.y + ' Q' + c.x + ' ' + c.y + ' ' + p2.x + ' ' + p2.y)
            : ('M' + p1.x + ' ' + p1.y + ' L' + p2.x + ' ' + p2.y);
          var st = edgeState(r);
          var g1 = svgEl('g', { class: 'edge', 'data-bmw-edge': r.id });
          var full = r.name + (r.card ? ' ' + r.card : '') + (st.rate ? ' ' + st.rate : '');
          var title = svgEl('title', {});
          title.textContent = full;
          g1.appendChild(title);
          g1.setAttribute('aria-label', full);
          var hit = svgEl('path', { class: 'hit', d: d });
          var ln = svgEl('path', { class: 'line ' + st.cls + (isSel('rel', r.id) ? ' sel' : ''), d: d, 'marker-end': 'url(#bmwArrow' + st.arrow + ')' });
          var tx = svgEl('text', { class: 'lbl', x: p1.x, y: p1.y, 'text-anchor': 'middle', fill: st.color });
          tx.textContent = full;
          g1.appendChild(ln); g1.appendChild(hit); g1.appendChild(tx);
          /* 必须先进入文档再测宽：脱离文档时 getComputedTextLength 结果不可靠（中文会偏窄） */
          gRel.appendChild(g1);
          var wFull = measureWidth(tx, full.length * 7.2);
          var MAXW = 220;
          if (wFull + 16 > MAXW) {
            tx.textContent = shortName(r.name, 14) + (r.card ? ' ' + r.card : '') + (st.rate ? ' ' + st.rate : '');
            if (measureWidth(tx, 0) + 16 > MAXW) tx.textContent = shortName(r.name, 10) + (r.card ? ' ' + r.card : '');
          }
          var wpx = Math.max(46, measureWidth(tx, full.length * 7.2) + 16);
          var lp = labelPoint(p1, c, p2, off, nx, ny, all, placed, wpx, 19);
          var box = svgEl('rect', { class: 'lblbox', x: lp.x - wpx / 2, y: lp.y - 10, width: wpx, height: 19, rx: 9, stroke: st.color });
          tx.setAttribute('x', lp.x); tx.setAttribute('y', lp.y + 4);
          g1.insertBefore(box, tx);
          placed.push({ x: lp.x - wpx / 2, y: lp.y - 10, w: wpx, h: 19 });
          ex = extend(ex, lp.x - wpx / 2, lp.y - 10, lp.x + wpx / 2, lp.y + 10);
        });
      });
      state.labelExtents = ex;

      if (state.showDeps) {
        state.metrics.forEach(function (mt) {
          var mnode = null; mlist.forEach(function (x) { if (x.mid === mt.id) mnode = x; });
          if (!mnode) return;
          mt.objectIds.forEach(function (oid) {
            var tgt = byId[oid]; if (!tgt) return;
            var ca = centerOf(mnode), cb = centerOf(tgt);
            var dx = cb.x - ca.x, dy = cb.y - ca.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
            var p1 = edgePoint(ca, dx, dy, rectOf(mnode)), p2 = edgePoint(cb, -dx, -dy, rectOf(tgt));
            var path = svgEl('path', { class: 'line dep', d: 'M' + p1.x + ' ' + p1.y + ' L' + p2.x + ' ' + p2.y, 'marker-end': 'url(#bmwArrow3)' });
            gDep.appendChild(path);
          });
        });
      }
    }

    /* ---------------- 选择 / 定位 / 详情 ---------------- */
    function select(sel) {
      if (state.sideMode === 'list') state.savedList = { q: state.q, scroll: state.savedList.scroll || 0, view: [state.view.x, state.view.y, state.view.k] };
      state.sel = sel; state.sideMode = sel ? 'detail' : 'list';
      state.nodes.forEach(function (n) { var d = nodeEls[n.id]; if (d) d.classList.toggle('sel', isSel('node', n.id)); });
      if (!sel) { Object.keys(nodeEls).forEach(function (k) { nodeEls[k].classList.remove('hl'); });
        if (state.savedList.view) { state.view.x = state.savedList.view[0]; state.view.y = state.savedList.view[1]; state.view.k = state.savedList.view[2]; applyView(); } }
      renderSide(); renderEdges();
    }
    function focusNode(id) {
      var n = byId[id]; if (!n) return;
      state.focusId = id;
      var W = vp.clientWidth || 720, H = vp.clientHeight || 480;
      state.view.x = W / 2 - (n.x + NODE_W / 2) * state.view.k;
      state.view.y = H / 2 - (n.y + NODE_H / 2) * state.view.k;
      Object.keys(nodeEls).forEach(function (k) { nodeEls[k].classList.toggle('hl', k === id); });
      applyView();
    }
    function focusRel(id) {
      var r = state.rels.filter(function (x) { return x.id === id; })[0]; if (!r || !byId[r.from] || !byId[r.to]) return;
      var a = centerOf(byId[r.from]), b = centerOf(byId[r.to]);
      var W = vp.clientWidth || 720, H = vp.clientHeight || 480;
      state.view.x = W / 2 - ((a.x + b.x) / 2) * state.view.k;
      state.view.y = H / 2 - ((a.y + b.y) / 2) * state.view.k;
      applyView();
    }
    function relStats(r) {
      var c = r.check || {};
      return { rows: c.rows, matched: c.matched, unmatched: c.unmatched, rate: c.rate, error: c.error || '', sample: arr(c.sample), diag: c.diagnosis || null };
    }
    function objectDepsMetrics(code) { return state.metrics.filter(function (m) { return m.objectIds.indexOf(code) >= 0; }); }
    function relDepsMetrics(id) { return state.metrics.filter(function (m) { return m.relationIds.indexOf(id) >= 0; }); }
    function relByNode(code) { return state.rels.filter(function (r) { return r.from === code || r.to === code || r.via === code; }); }

    /* ---------------- 侧栏 ---------------- */
    var detScroll = 0;
    function renderSide() {
      var collapsed = state.sideCollapsed;
      side.classList.toggle('collapsed', collapsed);
      root.querySelector('#bmwBody').classList.toggle('side-collapsed', collapsed);
      if (collapsed) {
        side.innerHTML = '<div style="padding:10px 6px"><button class="bmw-btn ghost" data-bmw="side" title="展开上下文侧栏">‹</button></div>';
        return;
      }
      var head = '<div class="bmw-side-head"><span class="t">' + (state.sideMode === 'detail' ? '详情' : '对象 / 关系 / 指标') + '</span>' +
        (state.sideMode === 'detail' ? '<button class="bmw-btn ghost" data-bmw="back" title="返回清单">← 返回</button>' : '') +
        '<span class="sp"></span><button class="bmw-btn ghost" data-bmw="side" title="收起上下文侧栏">›</button></div>';
      if (state.sideMode === 'detail') {
        side.innerHTML = head + '<div class="bmw-det" id="bmwDet">' + detailHtml() + '</div>';
        var d = side.querySelector('#bmwDet'); if (d) d.scrollTop = detScroll;
        return;
      }
      side.innerHTML = head +
        '<input class="bmw-q" id="bmwQ" placeholder="搜索中文名或编码" value="' + esc(state.q) + '" aria-label="搜索对象、关系、指标">' +
        '<div class="bmw-list" id="bmwList">' + listHtml() + '</div>';
      var qi = side.querySelector('#bmwQ');
      if (qi) qi.addEventListener('input', function () { state.q = qi.value; renderList(); });
      var lst = side.querySelector('#bmwList');
      if (lst) lst.scrollTop = state.savedList.scroll || 0;
    }
    function renderList() {
      var lst = side.querySelector('#bmwList'); if (lst) lst.innerHTML = listHtml();
      var q = side.querySelector('#bmwQ'); if (q && document.activeElement !== q) q.focus();
    }
    function match(s, q) { return !q || String(s || '').toLowerCase().indexOf(q) >= 0; }
    function listHtml() {
      var q = String(state.q || '').trim().toLowerCase();
      var ns = state.nodes.filter(function (n) { return match(n.name, q) || match(n.id, q); });
      var rs = state.rels.filter(function (r) { return match(r.name, q) || match(r.id, q) || match(r.from, q) || match(r.to, q); });
      var ms = state.metrics.filter(function (m) { return match(m.name, q) || match(m.id, q); });
      function grp(t, c) { return '<div class="bmw-grp">' + esc(t) + '<span class="c">' + c + '</span></div>'; }
      var h = '';
      h += grp('对象', ns.length);
      h += ns.length ? ns.map(function (n) {
        var bcls = n.basis === 'formal' ? 'ok' : (n.basis === 'draft' ? 'warn' : '');
        return '<button class="bmw-row' + (isSel('node', n.id) ? ' on' : '') + '" data-row="node" data-id="' + esc(n.id) + '">' +
          '<span class="r1"><b>' + esc(n.name) + '</b><span class="bmw-tagchip ' + bcls + '">' + esc(basisLabel(n)) + '</span></span>' +
          '<span class="r2">' + esc(n.id) + ' · ' + esc(countText(n.count)) + '</span></button>';
      }).join('') : '<div class="bmw-note" style="padding:4px 9px">无匹配对象</div>';
      h += grp('关系', rs.length);
      h += rs.length ? rs.map(function (r) {
        var st = edgeState(r);
        var lbl = (r.check && r.check.diagnosis) ? diagnosticLabel(r.check.diagnosis.status) : (r.check && r.check.error ? '取数不可读' : '状态未标记');
        var cls = (st.cls === 'blocked' || st.cls === 'unknown') ? 'bad' : '';
        return '<button class="bmw-row' + (isSel('rel', r.id) ? ' on' : '') + '" data-row="rel" data-id="' + esc(r.id) + '">' +
          '<span class="r1"><b>' + esc(r.name) + '</b><span class="bmw-tagchip">' + esc(r.card) + '</span><span class="bmw-tagchip ' + cls + '">' + esc(lbl) + '</span></span>' +
          '<span class="r2">' + esc((byId[r.from] || {}).name || r.from) + ' → ' + esc((byId[r.to] || {}).name || r.to) + '</span></button>';
      }).join('') : '<div class="bmw-note" style="padding:4px 9px">无匹配关系</div>';
      h += grp('指标', ms.length);
      h += ms.length ? ms.map(function (m) {
        var b = m.relBinding || {};
        var bind = b.available ? (b.chosen ? ('绑定 1 条关系') : (b.none ? '缺关系' : (b.incompatible ? '关系键不一致' : (b.undecided ? '多解未选择' : '无需关系')))) : '依赖状态未取得';
        return '<button class="bmw-row' + (isSel('metric', m.id) ? ' on' : '') + '" data-row="metric" data-id="' + esc(m.id) + '">' +
          '<span class="r1"><b>' + esc(m.name) + '</b><span class="bmw-tagchip ' + (m.status === '已确认' ? 'ok' : 'warn') + '">' + esc(m.status || '未确认') + '</span></span>' +
          '<span class="r2">' + esc(bind) + (m.objectIds.length ? ' · 涉及 ' + m.objectIds.length + ' 对象' : '') + '</span></button>';
      }).join('') : '<div class="bmw-note" style="padding:4px 9px">' + (state.metrics.length ? '无匹配指标' : '本模型未关联指标') + '</div>';
      return h;
    }
    function detailHtml() {
      if (!state.sel) return '';
      if (state.sel.kind === 'node') return nodeDetail(state.sel.id);
      if (state.sel.kind === 'rel') return relDetail(state.sel.id);
      if (state.sel.kind === 'metric') return metricDetail(state.sel.id);
      return '';
    }
    function kv(k, v) { return '<span class="k">' + esc(k) + '</span><span class="v">' + v + '</span>'; }
    function unknown(t) { return '<span class="unknown">' + esc(t || '未知') + '</span>'; }
    function nameOf(code) { return (byId[code] || {}).name || code; }
    function metricById(id) { return state.metrics.filter(function (x) { return x.id === id; })[0] || null; }
    function relById(id) { return state.rels.filter(function (x) { return x.id === id; })[0] || null; }
    function nodeBasisLine(n) {
      if (n.basis === 'formal') return '已发布口径 · ' + countText(n.count) + (n.srcVer ? '（版本 ' + esc(n.srcVer) + '）' : '');
      if (n.basis === 'draft') return '设计预览（草稿行）· ' + countText(n.count);
      return unknown('取数不可用：数量与口径均为未知');
    }
    function nodePubLine(n) {
      if (n.pubCount !== null) return countText(n.pubCount) + (n.pubVer ? '（版本 ' + esc(n.pubVer) + '）' : '') + (n.basis === 'formal' ? ' · 与本面板同源' : ' · 与画布当前口径不同，仅供对照');
      if (n.pubErr) return unknown('未取得（' + esc(n.pubErr) + '）');
      return unknown('尚无已发布版本');
    }
    /* 反向读法视图模型：只交换「显示读法」，不改原定义、核验状态与原始证据指向 */
    function relView(r) {
      var rev = !!(r && state.revMap[r.id]);
      var d = (r && r.check && r.check.diagnosis) || null;
      var sem = (r && r.semantic) || null;
      var joins = arr(r.joins).map(function (j) { return rev ? { l: j.r, r: j.l } : { l: j.l, r: j.r }; });
      var distStart = rev && d ? d.to : (d ? d.from : null);
      var distEnd = rev && d ? d.from : (d ? d.to : null);
      return {
        rev: rev,
        startId: rev ? r.to : r.from, endId: rev ? r.from : r.to,
        startName: nameOf(rev ? r.to : r.from), endName: nameOf(rev ? r.from : r.to),
        card: rev ? flipCard(r.card) : (r.card || '未声明'),
        /* 反向读法优先用语义的反读名称；没有语义才退回反向名称 / 中性表达 */
        label: rev ? ((sem && sem.inverseLabel) ? (sem.inverseLabel + (r.name ? '（' + r.name + '）' : '')) : (r.inverseName || neutralReverseName(r))) : r.name,
        semantic: sem,
        neutral: !!(rev && !r.inverseName),
        joins: joins,
        reqStart: rev ? r.requiredTo : r.requiredFrom,
        reqEnd: rev ? r.requiredFrom : r.requiredTo,
        distStart: distStart, distEnd: distEnd,
        startManyLegal: (rev ? flipCard(r.card) : r.card) === '1:N'
      };
    }
    function neutralReverseName(r) {
      var a = nameOf(r.from), b = nameOf(r.to), n = String(r.name || '');
      if (a && b && a !== b && n.indexOf(a) >= 0 && n.indexOf(b) >= 0) {
        return n.split(a).join('\u0001').split(b).join(a).split('\u0001').join(b);
      }
      return b + '对应的' + a;
    }
    function coverageText(d) {
      if (!d || d.total === null || d.total === undefined) return '覆盖 未取得';
      if (d.total === 0) return '当前 0 条记录';
      var hit = (d.one || 0) + (d.many || 0);
      return '覆盖 ' + hit + '/' + d.total;
    }

    function nodeDetail(code) {
      var n = byId[code]; if (!n) return '<div class="bmw-note">对象已不在本模型。</div>';
      var rels = relByNode(code), ms = objectDepsMetrics(code);
      var attrs = arr(n.attrs);
      var mapped = attrs.filter(function (a) { return a.mapped; }).length;
      return '<h4>' + esc(n.name) + '</h4><div class="code">业务对象 · ' + esc(code) + '</div>' +
        '<div class="bmw-sub">概览</div>' +
        '<div class="bmw-kv">' +
          kv('粒度', n.grain ? esc(n.grain) : unknown('未知（业务对象管理未声明）')) +
          kv('标识', (n.identity && n.identity.length) ? esc(n.identity.join('、')) : unknown('未知')) +
          kv('来源', n.srcName ? esc(n.srcName) : unknown('未关联来源')) +
          kv('当前口径', nodeBasisLine(n)) +
          kv('已发布版本', nodePubLine(n)) +
          kv('属性', attrs.length ? esc(attrs.length + ' 个（已映射 ' + mapped + '）') : unknown('未知')) +
        '</div>' +
        '<div class="bmw-note" style="margin-top:6px">口径说明：画布节点计数与关系分布同源（' +
          esc((state.basis && state.basis.count) || '设计预览（草稿行）') + '）；发布口径只在「已发布版本」一行单列，不混标。</div>' +
        (attrs.length ? '<div class="bmw-sub">属性（含映射）</div><div class="bmw-note">' +
          esc(attrs.slice(0, 12).map(function (a) { return (a.label || a.code) + (a.mapped ? ' ✓' : ' ·未映射'); }).join('　')) +
          (attrs.length > 12 ? '　…共 ' + attrs.length + ' 个' : '') + '</div>' : '') +
        '<div class="bmw-sub">影响</div>' +
        '<div class="bmw-note">' +
          (rels.length ? '涉及 ' + rels.length + ' 条关系：' + esc(rels.map(function (r) { return shortName(r.name, 10); }).join('、')) : '本模型内暂无关系') + '<br>' +
          (ms.length ? '被 ' + ms.length + ' 个指标依赖：' + esc(ms.map(function (m) { return shortName(m.name, 10); }).join('、')) : '暂无指标依赖该对象') +
        '</div>' +
        '<div class="bmw-actions">' +
          (A.openObject ? '<button class="bmw-btn primary" data-bmw-act="openObject" data-bmw-code="' + esc(code) + '">维护业务对象</button>' : '') +
          (A.newRelation ? '<button class="bmw-btn" data-bmw-act="startRel" data-bmw-code="' + esc(code) + '">从此对象连出关系</button>' : '') +
          (A.removeMember ? '<button class="bmw-btn ghost" data-bmw-act="removeMember" data-bmw-code="' + esc(code) + '">移出本模型</button>' : '') +
        '</div>' +
        '<div class="bmw-note" style="margin-top:8px">移出、删除等一律走宿主既有保护流程（引用检查 → 影响清单 → 确认），本画布不直接改写业务数据。</div>';
    }

    function relDetail(id) {
      var r = state.rels.filter(function (x) { return x.id === id; })[0];
      if (!r) return '<div class="bmw-note">关系已不在本模型。</div>';
      var st = relStats(r);
      var v = relView(r);
      var h = '<h4>' + esc(v.rev ? v.label : r.name) + '</h4><div class="code">业务关系 · ' + esc(id) + (r.via ? ' · 经 ' + esc(r.via) : '') + '</div>' +
        (v.rev ? '<div class="bmw-flag info" style="margin-top:6px">反向读法：' + (r.inverseName ? '采用已配置的反向名称「' + esc(r.inverseName) + '」' : '未配置反向名称，按两端名称中性表达') + '。原定义方向仍为「' + esc(nameOf(r.from)) + ' → ' + esc(nameOf(r.to)) + '」。</div>' : '') +
        '<div class="bmw-sub">业务语义</div>' +
        '<div class="bmw-sent"><b>' + esc(v.startName) + '</b> ——·<span class="verb">' + esc(v.label) + '</span>·——&gt; <b>' + esc(v.endName) + '</b>' +
        '<div class="card">' + esc(v.rev ? '从另一端看（反向读法）' : '默认方向') + '：预期基数 <b>' + esc(v.card) + '</b>（业务约束，非统计结论）</div>' +
        '<div>端点要求：起点 ' + esc(reqText(v.reqStart)) + '；终点 ' + esc(reqText(v.reqEnd)) + '</div>' +
        (r.constraint ? '<div>业务约束：' + esc(r.constraint) + '</div>' : '') +
        (r.desc ? '<div>' + esc(r.desc) + '</div>' : '') + '</div>' +
        /* 关系含义（可选）：只读展示；未声明不补造，也不影响保存与发布 */
        (function () {
          var sem = v.semantic;
          if (!sem) return '<div class="bmw-sub">关系含义</div><div class="bmw-note">' + unknown('未声明（保留业务原话；不选也能保存与发布）') + '</div>';
          var bits = [];
          if (sem.domain && sem.domain.length) bits.push('允许起点 ' + sem.domain.map(nameOf).join('、'));
          if (sem.range && sem.range.length) bits.push('允许终点 ' + sem.range.map(nameOf).join('、'));
          bits.push('对称 ' + (sem.symmetric === true ? '是' : (sem.symmetric === false ? '否' : '未声明')));
          bits.push('传递 ' + (sem.transitive === true ? '是' : (sem.transitive === false ? '否' : '未声明')));
          bits.push('推理 ' + (sem.inference ? '已启用' : '未启用（本轮无可执行规则）'));
          if (sem.scope) bits.push('范围 ' + (typeof sem.scope === 'string' ? sem.scope : JSON.stringify(sem.scope)));
          return '<div class="bmw-sub">关系含义</div><div class="bmw-flag info">' +
            esc(sem.label || '') + (sem.inverseLabel ? ' ⇄ ' + esc(sem.inverseLabel) : '') +
            (sem.status === 'candidate' ? '（候选）' : '（已采纳）') + ' · ' + esc(sem.typeId + '@' + (sem.version || 'V1')) +
            '<div class="bmw-note" style="margin-top:4px">' + esc(bits.join(' · ')) + '</div>' +
            (sem.note ? '<div class="bmw-note" style="margin-top:4px">' + esc(sem.note) + '</div>' : '') + '</div>';
        })() +
        '<div class="bmw-dir"><button class="bmw-btn ghost" data-bmw="reverse">' + (v.rev ? '返回默认方向' : '从另一端看') + '</button>' +
        '<span class="bmw-note">切换读法只改变左右对应与展示分母，不改写关系配置。</span></div>' +
        '<div class="bmw-sub">关联字段</div>' +
        '<div class="bmw-kv">' + (v.joins.length ? v.joins.map(function (j, i) {
          return kv('字段 ' + (i + 1), esc(j.l) + ' = ' + esc(j.r));
        }).join('') : kv('关联字段', unknown('尚未配置'))) + '</div>' +
        /* 当前数据匹配情况：默认收起，按需展开；默认画布与侧栏先呈现业务名称与关系（方向 / 基数 / 必需性） */
        '<details class="bmw-fold"><summary>匹配情况（按当前数据观测）<span class="bmw-foldsum">' + esc(foldSummary(r, st, v)) + '</span></summary>' +
        '<div class="bmw-foldbody">' + diagnosisHtml(r, st, v) + '</div></details>';
      h += relMetricHtml(r);
      h +=
        '<div class="bmw-actions">' +
          (A.editRelation ? '<button class="bmw-btn primary" data-bmw-act="editRel" data-bmw-code="' + esc(id) + '">配置关系</button>' : '') +
          (A.relationMore ? '<button class="bmw-btn" data-bmw-act="relMore" data-bmw-code="' + esc(id) + '">更多操作</button>' : '') +
          (byId[v.startId] ? '<button class="bmw-btn" data-bmw-act="focusNode" data-bmw-code="' + esc(v.startId) + '">定位起点</button>' : '') +
          (byId[v.endId] ? '<button class="bmw-btn" data-bmw-act="focusNode" data-bmw-code="' + esc(v.endId) + '">定位终点</button>' : '') +
        '</div>';
      return h;
    }
    /* 影响的判断（指标）：按「本模型实际绑定」列示，不凭 deps/spec 猜测，也不隐藏“暂无” */
    function relMetricHtml(r) {
      var all = state.metrics;
      if (!all.length) return '<div class="bmw-sub">影响的判断（指标）</div><div class="bmw-note">本模型未关联指标（不阻断模型结构发布）。</div>';
      var bound = [], undecided = [], otherBound = [], stale = [], unavailable = [], none = [];
      all.forEach(function (m) {
        var b = m.relBinding;
        if (!b || !b.available) { unavailable.push(m); return; }
        if (!b.need) return;
        if (b.none) { none.push(m); return; }
        if (b.stale) { stale.push(m); }
        if (b.chosen === r.id) bound.push(m);
        else if (b.undecided && b.usable.indexOf(r.id) >= 0) undecided.push(m);
        else if (b.chosen && b.chosen !== r.id) otherBound.push(m);
      });
      var h = '<div class="bmw-sub">影响的判断（指标）</div>';
      h += bound.length
        ? '<div class="bmw-note">实际绑定本关系的指标（' + bound.length + '）：</div><div class="bmw-dep">' +
          bound.map(function (m) {
            return (A.openMetric ? '<button class="bmw-btn" data-bmw-act="openMetric" data-bmw-code="' + esc(m.id) + '">' + esc(m.name) + '</button>' : esc(m.name));
          }).join('') + '</div>'
        : '<div class="bmw-note">本模型内暂无指标选用本关系。</div>';
      if (undecided.length) h += '<div class="bmw-flag warn" style="margin-top:8px">多解未选择：' + esc(undecided.map(function (m) { return m.name; }).join('、')) + ' 与本关系在内的多条关系兼容，尚未选定（选定后才会绑定）。</div>';
      if (otherBound.length) h += '<div class="bmw-flag mute" style="margin-top:8px">已换绑：' + esc(otherBound.map(function (m) { return m.name + ' → ' + (relById(m.relBinding.chosen) ? relById(m.relBinding.chosen).name : m.relBinding.chosen); }).join('；')) + '。本关系不再是这些指标的绑定关系。</div>';
      if (stale.length) h += '<div class="bmw-flag bad" style="margin-top:8px">绑定失效：' + esc(stale.map(function (m) { return m.name; }).join('、')) + ' 的显式绑定已不在可用关系内，请到指标口径重新选择。</div>';
      if (none.length) h += '<div class="bmw-flag mute" style="margin-top:8px">缺关系：' + esc(none.map(function (m) { return m.name; }).join('、')) + ' 在本模型内没有可用关系（与本关系不兼容或未建立）。</div>';
      if (unavailable.length) h += '<div class="bmw-flag mute" style="margin-top:8px">依赖状态未取得：' + esc(unavailable.map(function (m) { return m.name; }).join('、')) + '（宿主未返回该指标在本模型的关系绑定，不推断）。</div>';
      h += '<div class="bmw-note" style="margin-top:6px">实线＝业务关系；虚线＝指标依赖。绑定按本模型实际选择读取（modelRelationFor.chosen），未决 / 失效 / 未知均如实保留。</div>';
      return h;
    }

    /* 折叠标题右侧的一句话摘要：只写事实与是否缺数据；零命中明确写 0 */
    function foldSummary(r, st, v) {
      var d = st.diag || null;
      var s = d ? d.status : '';
      if (s === 'unknown') return '取数不可读：当前数据未取得';
      if (st.error) return '定义失效：' + String(st.error).slice(0, 28);
      if (!d) return '当前观测未取得';
      var a = (d.from && d.from.total !== null) ? d.from : null, b = (d.to && d.to.total !== null) ? d.to : null;
      function one(label, x) {
        if (!x) return label + '未取得';
        if (x.total === 0) return label + ' 0 条';
        var hit = (x.one || 0) + (x.many || 0);
        return label + '覆盖 ' + hit + '/' + x.total;
      }
      return one('起点', v.rev ? b : a) + ' · ' + one('终点', v.rev ? a : b);
    }
    function diagnosisHtml(r, st, v) {
      var h = '';
      /* 声明与观测分开：先声明事实，再给当前数据事实；两者不一致只描述，不要求修改关系 */
      h += '<div class="bmw-note" style="margin-top:0">下面是<b>当前数据观测到的事实</b>，不是关系合格与否的结论。命中多少不判定业务语义是否成立，也不阻断建立、保存、校验与发布。</div>';
      h += '<div class="bmw-kv">' +
        kv('记录', st.rows === undefined || st.rows === null ? unknown('未知') : st.rows) +
        kv('匹配', st.matched === undefined || st.matched === null ? unknown('未知') : st.matched) +
        kv('未匹配', st.unmatched === undefined || st.unmatched === null ? unknown('未知') : st.unmatched) +
        kv('匹配率', st.rate === undefined || st.rate === null ? unknown('未知') : (st.rate + '%')) +
        '</div>';
      h += '<div class="bmw-note" style="margin-top:6px">口径：' + esc((state.basis && state.basis.relation) || '设计预览（草稿行）') + '；与画布节点计数同源。</div>';
      if (st.error) h += '<div class="bmw-flag bad"><b>' + ((st.diag && st.diag.status === 'unknown') ? '取数不可读（需处理）' : '定义失效（需处理）') + '</b><br>' + esc(st.error) + '</div>';
      if (st.sample && st.sample.length) {
        h += '<div class="bmw-note" style="margin-top:6px">未命中样例（可点击查看依据）：</div><div class="bmw-samples">' +
          st.sample.slice(0, 8).map(function (s, i) { return '<button class="bmw-sample" data-evi="sample" data-bmw-evirel="' + esc(r.id) + '" data-bmw-i="' + i + '">' + esc(sampleLabel(s)) + '</button>'; }).join('') + '</div>';
      }
      var d = st.diag;
      if (!d) {
        h += '<div class="bmw-flag mute" style="margin-top:8px">' + statusChip(undefined) +
          ' 两端分布未取得：当前结果只提供总计与失效原文，没有起点 / 终点的唯一命中、多候选、未命中、键值缺失分布（不补零、不推断）。</div>';
        return h;
      }
      var status = d.status;
      h += '<div class="bmw-flag ' + (isRelProblem(status) ? 'bad' : 'mute') + '" style="margin-top:8px">' +
        '关系定义：' + statusChip(status) + ' <span class="bmw-note">（定义失效 / 取数不可读才指向问题；观测事实不代表业务语义成立）</span></div>';
      h += '<table class="bmw-dist"><thead><tr><th>读取端</th><th>唯一命中</th><th>命中多条</th><th>未命中</th><th>键值缺失</th><th>合计</th></tr></thead><tbody>';
      [{ label: v.startName + '（起点记录为分母）', sd: v.distStart }, { label: v.endName + '（终点记录为分母）', sd: v.distEnd }].forEach(function (pair) {
        var sd = pair.sd || {};
        var sum = (sd.one || 0) + (sd.many || 0) + (sd.none || 0) + (sd.missingKey || 0);
        var total = (sd.total === undefined || sd.total === null) ? null : sd.total;
        var bad = total !== null && sum !== total;
        h += '<tr><td>' + esc(pair.label) + '</td><td>' + numCell(sd.one) + '</td><td>' + numCell(sd.many) + '</td><td>' +
          numCell(sd.none) + '</td><td>' + numCell(sd.missingKey) + '</td><td>' +
          (total === null ? unknown('未知') : total) + (bad ? ' <span class="bmw-tagchip bad">与分项不一致</span>' : '') + '</td></tr>';
      });
      h += '</tbody></table>';
      /* 声明与观测分开：这里只写观测到的事实，以及它与用户声明是否一致；不要求改关系、不判合格 */
      var dFrom = (v.rev ? d.to : d.from) || {}, dTo = (v.rev ? d.from : d.to) || {};
      var mism = [];
      if (v.reqStart === true && dFrom.none) mism.push('起点已声明「必须有对应」，当前 ' + dFrom.none + ' 条未命中');
      if (v.reqEnd === true && dTo.none) mism.push('终点已声明「必须有对应」，当前 ' + dTo.none + ' 条未命中');
      h += '<div class="bmw-note" style="margin-top:6px">' + esc(coverageText(v.distStart)) + ' · ' + esc(coverageText(v.distEnd)) +
        '；命中多条是事实数量，是否与你的业务预期一致由你判断。' +
        (v.rev ? '反向读法已交换分母与左右对应，原定义与原始证据指向不变。' : '') + '</div>';
      h += '<div class="bmw-flag mute" style="margin-top:6px">' + (mism.length ? ('与声明不一致：' + esc(mism.join('；')) + '（声明保留、不阻断发布）') : '当前观测与已声明的必需性一致。') + '</div>';
      var issues = arr(d.issues);
      if (issues.length) {
        h += '<div class="bmw-sub">说明（按原定义方向 ' + esc(nameOf(r.from)) + ' → ' + esc(nameOf(r.to)) + '）</div>';
        h += issues.map(function (it, i) {
          var lv = it.level === 'error' ? 'error' : (it.level === 'warn' ? 'warn' : 'info');
          var s = '<div class="bmw-issue ' + lv + '"><div class="ic">' + esc(lv === 'error' ? '定义失效' : '观测') +
            (it.code ? ' · ' + esc(it.code) : '') + '</div><div class="tx">' + esc(it.text || '') + '</div>';
          var samples = arr(it.samples);
          if (samples.length) {
            s += '<div class="bmw-samples">' + samples.slice(0, 8).map(function (sp, j) {
              return '<button class="bmw-sample" data-evi="issue" data-bmw-evirel="' + esc(r.id) + '" data-bmw-i="' + i + '" data-bmw-j="' + j + '">' + esc(sampleLabel(sp)) + '</button>';
            }).join('') + '</div>';
          }
          return s + '</div>';
        }).join('');
      } else {
        h += '<div class="bmw-note">当前没有需要说明的观测事实。</div>';
      }
      return h;
    }
    function metricDetail(id) {
      var m = metricById(id);
      if (!m) return '<div class="bmw-note">指标已不在此模型。</div>';
      var b = m.relBinding;
      var objs = m.objectIds.map(nameOf);
      var rels = m.relationIds.map(function (x) { var r = relById(x); return r ? r.name : x; });
      var h = '<h4>' + esc(m.name) + '</h4><div class="code">业务指标 · ' + esc(id) + '</div>' +
        '<div class="bmw-sub">真实依赖</div>' +
        ((m.objectIds.length || m.relationIds.length) ?
          '<div class="bmw-dep"><span class="k">对象</span><span>' + (objs.length ? esc(objs.join('、')) : '—') + '</span></div>' +
          '<div class="bmw-dep"><span class="k">关系</span><span>' + (rels.length ? esc(rels.join('、')) : '—') + '</span></div>'
          : '<div class="bmw-note">该指标未声明对象 / 关系依赖（不等于无依赖，标为不详）。</div>') +
        (m.depText.length ? '<div class="bmw-sub">依赖明细</div><div class="bmw-note">' + esc(m.depText.join('、')) + '</div>' : '') +
        '<div class="bmw-sub">本模型关系绑定</div>' + metricBindingHtml(m, b) +
        '<div class="bmw-sub">口径</div>' +
        '<div class="bmw-note">口径在「业务指标管理」维护；本画布只读展示依赖与绑定，不提供第二套指标编辑器。</div>' +
        '<div class="bmw-actions">' +
          (m.objectIds.length ? '<button class="bmw-btn" data-bmw="depshow">在画布显示依赖</button>' : '') +
          m.objectIds.map(function (o) { return byId[o] ? '<button class="bmw-btn" data-bmw-act="focusNode" data-bmw-code="' + esc(o) + '">定位 ' + esc(shortName(nameOf(o), 8)) + '</button>' : ''; }).join('') +
          m.relationIds.filter(function (x) { return !!relById(x); })
            .map(function (x) { var r = relById(x); return '<button class="bmw-btn" data-bmw-act="focusRel" data-bmw-code="' + esc(x) + '">定位 ' + esc(shortName(r.name, 8)) + '</button>'; }).join('') +
          (A.openMetric ? '<button class="bmw-btn primary" data-bmw-act="openMetric" data-bmw-code="' + esc(id) + '">完善口径（业务指标管理）</button>' : '') +
        '</div>';
      return h;
    }
    /* 绑定状态：已选 / 无需关系 / 缺关系 / 键不一致 / 多解未选择 / 绑定失效 / 状态未取得 —— 全部如实保留 */
    function metricBindingHtml(m, b) {
      if (!b || !b.available) return '<div class="bmw-flag mute">依赖状态未取得：' + esc((b && b.reason) || '宿主未返回该指标在本模型的关系绑定') + '（不推断为“无依赖”）。</div>';
      if (!b.need) return '<div class="bmw-flag mute">该指标口径不涉及跨对象关系（单对象口径），无需在本模型绑定关系。</div>';
      var otherName = nameOf(b.other);
      var h = '';
      if (b.chosen) {
        var c = (b.candidates.filter(function (x) { return x.id === b.chosen; })[0]) || {};
        h += '<div class="bmw-flag info">已绑定：<b>' + esc(c.name || b.chosen) + '</b>（' + esc(c.dir || '') + '）' +
          (c.keys ? ' · 键 ' + esc(c.keys) : '') + ' · 与口径一致</div>';
      } else if (b.none) {
        h += '<div class="bmw-flag bad">本模型缺少与口径一致的关系（需 ' + esc(nameOf(b.other)) +
          '，键 ' + esc(arr(b.pairs).join('、') || '未声明') + '）。跨对象指标必须在本模型内有明确关系，请在「关系画布」新建（方向可正可反，反向查找可复用同一关系）。</div>';
      } else if (b.incompatible) {
        h += '<div class="bmw-flag bad">本模型内的关系键与指标口径不一致：' + esc(b.candidates.map(function (x) { return x.name + '(' + x.keys + ')'; }).join('；')) + '。未匹配前不参与正式计算。</div>';
      } else if (b.undecided) {
        h += '<div class="bmw-flag warn">多解未选择：本模型内有 ' + b.usable.length + ' 条关系都可用于该指标，请在指标口径中选定（同一指标可在不同模型分别绑定）。</div>';
      } else {
        h += '<div class="bmw-flag warn">绑定状态未决：口径涉及 ' + esc(otherName) + '，但本模型未给出唯一可用关系。</div>';
      }
      if (b.stale) h += '<div class="bmw-flag bad" style="margin-top:8px">显式绑定失效：原绑定 ' + esc(b.explicit) + ' 已不在可用关系内，请重新选择。</div>';
      if (b.candidates.length) {
        h += '<div class="note" style="margin-top:6px">候选关系明细（' + b.candidates.length + ' 条，含与本指标不兼容项）：</div>' +
          b.candidates.map(function (x) {
            return '<div class="bmw-dep"><span class="k">' + (x.compat ? '可用' : '键不一致') + '</span><span>' +
              (relById(x.id) ? '<button class="bmw-btn" data-bmw-act="focusRel" data-bmw-code="' + esc(x.id) + '">' + esc(x.name) + '</button>' : esc(x.name)) +
              ' · ' + esc(x.dir) + ' · 键 ' + esc(x.keys) + '</span></div>';
          }).join('');
      }
      return h;
    }
    /* ---------------- 证据抽屉（样本 / 记录依据） ---------------- */
    var eviReturn = null;
    function closeEvidence() {
      var e = stage.querySelector('.bmw-evi');
      if (e) e.remove();
      var back = eviReturn;
      eviReturn = null;
      if (back && document.contains(back) && back.focus) { try { back.focus({ preventScroll: true }); } catch (x) { } }
    }
    function showEvidence(title, lines) {
      var prev = document.activeElement;
      closeEvidence();
      var d = document.createElement('div');
      d.className = 'bmw-evi';
      d.setAttribute('role', 'dialog');
      d.setAttribute('aria-label', title);
      d.innerHTML = '<div class="h"><b>' + esc(title) + '</b><span style="margin-left:auto"></span>' +
        '<button class="bmw-mini-btn" data-bmw="eviclose">关闭</button></div>' +
        '<div class="body" tabindex="0">' + lines + '</div>';
      stage.appendChild(d);
      eviReturn = prev && prev.focus ? prev : null;
      /* 面板固定在画布右下角；若画布未完全可见，仅在需要时把它滚入视野（不劫持整页滚动） */
      try { if (d.scrollIntoView) d.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e1) { }
      var btn = d.querySelector('[data-bmw="eviclose"]');
      if (btn) { try { btn.focus({ preventScroll: true }); } catch (e) { } }
    }
    function evidRow(k, v) { return '<div class="bmw-dep"><span class="k">' + esc(k) + '</span><span>' + v + '</span></div>'; }
    function evidCode(v) { return '<code>' + esc((v === undefined || v === null || v === '') ? '未返回' : String(v)) + '</code>'; }
    function listCandidates(list, maxShow) {
      if (!Array.isArray(list)) return { html: (list === undefined || list === null) ? '<span class="unknown">未返回候选列表</span>' : evidCode(list), note: '' };
      if (!list.length) return { html: '<span class="unknown">候选为空</span>', note: '' };
      var show = list.slice(0, maxShow || 3);
      return { html: show.map(evidCode).join('、'), note: list.length > show.length ? ('仅返回前 ' + show.length + ' 条（截断值不补猜）') : '' };
    }
    function sampleRole(code) {
      return /TARGET_NOT_UNIQUE|SOURCE_NOT_UNIQUE|_MANY|AMBIGUOUS/i.test(String(code || '')) ? '关联值' : '记录键';
    }
    function evidenceFor(relId, kind, i, j) {
      var r = relById(relId);
      if (!r || !r.check) { showEvidence('核验依据', '<div class="bmw-note">该关系暂无核验依据。</div>'); return; }
      if (kind === 'sample') {
        var s = arr(r.check.sample)[i];
        var raw = (s !== null && typeof s === 'object') ? s.key : s;
      var h0 = '<div class="bmw-note">来自当前数据观测到的未命中样本（原样展示，不补造）。</div>';
        h0 += evidRow('记录键', evidCode(raw));
        if (s !== null && typeof s === 'object') {
          if (s.from !== undefined || s.to !== undefined) {
            h0 += evidRow('起点记录', evidCode(s.from));
            var c0 = listCandidates(s.to, 3);
            h0 += evidRow('命中候选', c0.html);
            if (c0.note) h0 += '<div class="bmw-note">' + esc(c0.note) + '</div>';
          }
        }
        h0 += '<div class="bmw-note" style="margin-top:6px">逐条定位请在「业务对象管理」按来源记录核对。</div>';
      showEvidence('未命中观测样例 · 依据', h0);
        return;
      }
      var diag = (r.check && r.check.diagnosis) || {};
      var it = arr(diag.issues)[i];
      var sp = arr(it && it.samples)[j];
      var role = sampleRole(it && it.code);
      var h = '<div class="bmw-note">问题：<code>' + esc((it && it.code) || '') + '</code>' + (it ? ('（' + esc(it.level === 'error' ? '错误' : '提醒') + '）') : '') + '</div>';
      if (it && it.text) h += '<div class="bmw-note" style="margin-top:4px">' + esc(it.text) + '</div>';
      h += '<div class="bmw-sub">本条依据</div>';
      if (sp === null || sp === undefined) {
        h += evidRow(role, '<span class="unknown">未返回</span>');
      } else if (typeof sp !== 'object') {
        h += evidRow(role, evidCode(sp));
      } else if (sp.from !== undefined || sp.to !== undefined || sp.n !== undefined) {
        /* 实际格式：{key:'A', n:2, from:'R1', to:['A|10','A|20']} —— key 是关联值，from 是起点记录，to 是候选 */
        h += evidRow('关联值', evidCode(sp.key));
        h += evidRow('起点记录', evidCode(sp.from));
        if (sp.n !== undefined && sp.n !== null) h += evidRow('命中条数', esc(sp.n) + ' 条');
        var c1 = listCandidates(sp.to, 3);
        h += evidRow('命中候选' + (Array.isArray(sp.to) ? '（' + sp.to.length + ' 条）' : ''), c1.html);
        if (c1.note) h += '<div class="bmw-note">' + esc(c1.note) + '</div>';
      } else {
        /* 旧夹具格式：{key:'R1', candidates:['A/10','A/20']} */
        h += evidRow('记录键', evidCode(sp.key));
        var c2 = listCandidates(sp.candidates, 3);
        h += evidRow('命中候选' + (Array.isArray(sp.candidates) ? '（' + sp.candidates.length + ' 条）' : ''), c2.html);
        if (c2.note) h += '<div class="bmw-note">' + esc(c2.note) + '</div>';
      }
      h += '<div class="bmw-note" style="margin-top:6px">以上为诊断返回的最小业务标识；未返回的字段明确标注，不补造候选、覆盖率或置信分数。</div>';
      showEvidence('异常成因 · 依据', h);
    }
    /* ---------------- 交互 ---------------- */
    function nodeFromEvent(ev) {
      var t = ev.target.closest ? ev.target.closest('.bmw-node') : null;
      if (!t || t.classList.contains('metric')) return null;
      return byId[t.dataset.id] ? { id: t.dataset.id, el: t } : null;
    }
    function toWorld(clientX, clientY) {
      var r = vp.getBoundingClientRect();
      return { x: (clientX - r.left - state.view.x) / state.view.k, y: (clientY - r.top - state.view.y) / state.view.k };
    }
    function startConnect(code) {
      state.connect = { from: code };
      vp.classList.add('linking');
      root.querySelectorAll('.bmw-step').forEach(function (s) { s.classList.toggle('on', s.dataset.step === '1'); });
      /* 不改动视野：进入连线模式时若平移画布，目标节点会在指针释放前移开，导致连线落空 */
    }
    function cancelConnect() {
      state.connect = null; vp.classList.remove('linking');
      root.querySelectorAll('.bmw-step').forEach(function (s) { s.classList.remove('on'); });
      gTemp.setAttribute('visibility', 'hidden');
    }
    function completeConnect(to) {
      var from = state.connect && state.connect.from;
      cancelConnect();
      if (!from || from === to) return;
      if (A.newRelation) A.newRelation({ from: from, to: to });
      else if (g.U && g.U.toast) g.U.toast('宿主未提供新建关系入口');
    }

    vp.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      if (e.target.closest('.bmw-node') || e.target.closest('g.edge') || e.target.closest('button')) return;
      if (state.connect) { cancelConnect(); return; }
      select(null);
      var sx = e.clientX, sy = e.clientY, ox = state.view.x, oy = state.view.y, moved = false;
      vp.classList.add('panning');
      function mv(ev) {
        if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 2) moved = true;
        if (moved) { state.view.x = ox + (ev.clientX - sx); state.view.y = oy + (ev.clientY - sy); applyView(); }
      }
      function up() {
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
        vp.classList.remove('panning');
        if (moved) scheduleSave();
      }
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
      var port = e.target.closest ? e.target.closest('.bmw-port') : null;
      if (port) { e.stopPropagation(); e.preventDefault(); startPortDrag(port.dataset.port, e); return; }
      var hit = nodeFromEvent(e);
      if (!hit) return;
      e.stopPropagation(); e.preventDefault();
      var n = byId[hit.id], el = hit.el;
      var sx = e.clientX, sy = e.clientY, nx = n.x, ny = n.y, moved = false, undoed = false;
      function mv(ev) {
        var dx = (ev.clientX - sx) / state.view.k, dy = (ev.clientY - sy) / state.view.k;
        if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > DRAG_THRESHOLD) {
          moved = true; if (!undoed) { pushUndo(); undoed = true; } el.classList.add('dragging');
        }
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
      if (k === 'Enter' || k === ' ') {
        e.preventDefault();
        if (state.connect) completeConnect(hit.id); else select({ kind: 'node', id: hit.id });
      } else if (k === 'c' || k === 'C') {
        e.preventDefault(); startConnect(hit.id);
      } else if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
        e.preventDefault();
        var n = byId[hit.id]; pushUndo();
        var step = e.shiftKey ? 1 : 12;
        if (k === 'ArrowLeft') n.x -= step;
        if (k === 'ArrowRight') n.x += step;
        if (k === 'ArrowUp') n.y -= step;
        if (k === 'ArrowDown') n.y += step;
        hit.el.style.left = n.x + 'px'; hit.el.style.top = n.y + 'px'; renderEdges(); scheduleSave();
      }
    });
    function startPortDrag(code, e) {
      startConnect(code);
      gTemp.setAttribute('visibility', 'visible');
      var sx = e.clientX, sy = e.clientY, moved = false;
      function draw(ev) {
        if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > DRAG_THRESHOLD) moved = true;
        var a = centerOf(byId[code]), b = toWorld(ev.clientX, ev.clientY);
        var dx = b.x - a.x, dy = b.y - a.y;
        var s = edgePoint(a, dx, dy, rectOf(byId[code]));
        gTemp.setAttribute('d', 'M' + s.x + ' ' + s.y + ' L' + b.x + ' ' + b.y);
        var over = ev.target.closest ? ev.target.closest('.bmw-node') : null;
        Object.keys(nodeEls).forEach(function (k) { nodeEls[k].classList.toggle('hl', !!over && over.dataset.id === k); });
      }
      function up(ev) {
        window.removeEventListener('pointermove', draw); window.removeEventListener('pointerup', up);
        gTemp.setAttribute('visibility', 'hidden');
        Object.keys(nodeEls).forEach(function (k) { nodeEls[k].classList.remove('hl'); });
        var over = ev.target.closest ? ev.target.closest('.bmw-node') : null;
        if (over && over.dataset.id && over.dataset.id !== code && byId[over.dataset.id]) completeConnect(over.dataset.id);
        else if (!moved) { /* 单击连接点＝进入“先点起点再点终点”模式，等待用户点目标对象或按 Esc 取消 */ }
        else cancelConnect();
      }
      window.addEventListener('pointermove', draw); window.addEventListener('pointerup', up);
    }

    root.addEventListener('click', function (e) {
      var t = e.target;
      if (!t.closest) return;
      var eg = t.closest('g.edge');
      if (eg && eg.getAttribute('data-bmw-edge')) { var eid = eg.getAttribute('data-bmw-edge'); select({ kind: 'rel', id: eid }); focusRel(eid); return; }
      var row = t.closest('[data-row]');
      if (row) {
        var kind = row.dataset.row, id = row.dataset.id;
        state.sel = { kind: kind, id: id }; state.sideMode = 'detail';
        if (kind === 'rel') focusRel(id); else focusNode(id);
        renderSide(); renderEdges(); return;
      }
      var sample = t.closest('[data-evi]');
      if (sample) {
        /* 画布专有属性 + 局部处理：不匹配宿主的 [data-rel] / [data-act] 委托，避免误开画像抽屉 */
        evidenceFor(sample.getAttribute('data-bmw-evirel'), sample.getAttribute('data-evi'),
          Number(sample.getAttribute('data-bmw-i')), Number(sample.getAttribute('data-bmw-j')));
        return;
      }
      var act = t.closest('[data-bmw-act]');
      if (act) {
        var c = act.getAttribute('data-bmw-code'), a = act.getAttribute('data-bmw-act');
        if (a === 'openObject' && A.openObject) A.openObject(c);
        else if (a === 'openMetric' && A.openMetric) A.openMetric(c);
        else if (a === 'editRel' && A.editRelation) A.editRelation(c);
        else if (a === 'removeMember' && A.removeMember) A.removeMember(c);
        else if (a === 'focusNode') { select({ kind: 'node', id: c }); focusNode(c); }
        else if (a === 'focusRel') { select({ kind: 'rel', id: c }); focusRel(c); }
        else if (a === 'startRel') startConnect(c);
        else if (a === 'relMore' && A.relationMore) A.relationMore(c, act);
        else if (a === 'addMember' && A.addMember) A.addMember();
        else if (a === 'addMetric' && A.addMetric) A.addMetric();
        return;
      }
      var bm = t.closest('[data-bmw]');
      if (!bm) return;
      var k = bm.dataset.bmw;
      if (k === 'fit') fitView();
      else if (k === 'auto') { pushUndo(); autoLayout(); syncNodePos(); renderEdges(); fitView(); scheduleSave(); }
      else if (k === 'undo') undo();
      else if (k === 'redo') redo();
      else if (k === 'expand') toggleExpand();
      else if (k === 'side') { state.sideCollapsed = !state.sideCollapsed; renderSide(); }
      else if (k === 'back') {
        state.sel = null; state.sideMode = 'list'; state.focusId = null;
        Object.keys(nodeEls).forEach(function (kk) { nodeEls[kk].classList.remove('hl', 'sel'); });
        renderSide(); renderEdges();
      }
      else if (k === 'deps') toggleDeps();
      else if (k === 'depshow') toggleDeps(true);
      else if (k === 'reverse') {
        if (state.sel && state.sel.kind === 'rel') { state.revMap[state.sel.id] = !state.revMap[state.sel.id]; renderSide(); }
      }
      else if (k === 'zoomin' || k === 'zoomout') zoomBy(k === 'zoomin' ? 1.2 : 1 / 1.2);
      else if (k === 'eviclose') closeEvidence();
    });
    function toggleExpand() {
      state.expanded = !state.expanded;
      stage.classList.toggle('expanded', state.expanded);
      root.querySelector('#bmwBody').classList.toggle('stage-expanded', state.expanded);
      var b = root.querySelector('[data-bmw="expand"]'); if (b) b.classList.toggle('primary', state.expanded);
      setTimeout(fitView, 30);
      scheduleSave();
    }
    function toggleDeps(forceOn) {
      state.showDeps = forceOn === true ? true : !state.showDeps;
      var b = root.querySelector('[data-bmw="deps"]');
      if (b) { b.classList.toggle('primary', state.showDeps); b.textContent = state.showDeps ? '隐藏指标依赖' : '显示指标依赖'; }
      renderEdges();
    }
    function zoomBy(f) {
      var W = vp.clientWidth || 720, H = vp.clientHeight || 480;
      var k0 = state.view.k, k1 = clamp(k0 * f, MIN_K, MAX_K);
      var wx = (W / 2 - state.view.x) / k0, wy = (H / 2 - state.view.y) / k0;
      state.view.k = k1; state.view.x = W / 2 - wx * k1; state.view.y = H / 2 - wy * k1;
      applyView(); scheduleSave();
    }
    function onKey(e) {
      /* 宿主重绘 / 离开页面后容器已脱离文档：自行摘除监听，避免残留 */
      if (!document.contains(host)) { document.removeEventListener('keydown', onKey); return; }
      if (e.key === 'Escape') {
        if (state.connect) { cancelConnect(); return; }
        closeEvidence();
      }
    }
    document.addEventListener('keydown', onKey);
    side.addEventListener('scroll', function (e) {
      if (!e.target || !e.target.classList) return;
      if (e.target.classList.contains('bmw-det')) detScroll = e.target.scrollTop;
      if (e.target.classList.contains('bmw-list')) state.savedList.scroll = e.target.scrollTop;
    }, true);

    /* ---------------- 初始化 ---------------- */
    var saved = readLayout(state.modelId);
    var placedIds = [];
    if (saved && saved.pos) {
      state.nodes.forEach(function (n) {
        var pp = saved.pos[n.id];
        if (pp) { n.x = pp[0]; n.y = pp[1]; placedIds.push(n.id); }
      });
    }
    var unplacedCount = placeUnplaced(placedIds);
    if (saved && saved.view) { state.view.x = saved.view[0]; state.view.y = saved.view[1]; state.view.k = saved.view[2] || 1; }
    syncNodePos();
    renderEdges();
    renderSide();
    applyView();
    if (!saved || !saved.view || unplacedCount) fitView();
    syncHistoryButtons();
    persist();

    function destroy() {
      document.removeEventListener('keydown', onKey);
      /* 离开 / 重绘前把待写入的布局落盘，避免"刚拖完就切页"丢失摆放 */
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; try { persist(); } catch (e) { } }
      try { host.innerHTML = ''; host.__bmw = null; } catch (e) { }
    }
    function refresh() { renderEdges(); renderSide(); }
    return { destroy: destroy, refresh: refresh, state: state, version: VERSION };
  }

  g.BMWorkbench = {
    version: VERSION,
    NS: NS,
    mount: function (host, snapshot, actions) {
      if (!host) throw new Error('BMWorkbench.mount：缺少 host 容器');
      if (host.__bmw && host.__bmw.destroy) { try { host.__bmw.destroy(); } catch (e) { } }
      var inst = create(host, snapshot || {}, actions || {});
      host.__bmw = inst;
      return inst;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
