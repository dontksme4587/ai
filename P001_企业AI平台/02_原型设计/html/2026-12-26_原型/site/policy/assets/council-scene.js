/* ============================================================================
 * v0.30 · 任务 23C｜生长树、策略网与思路时序线（C 独立交付）
 * 文件：assets/council-scene.js（配合 assets/council-scene.css）
 *
 * 对外只暴露一个入口（原生 JS，file:// 可直接加载，不依赖任何框架）：
 *   window.CouncilScene.mount(host, snapshot, actions) -> { update(snapshot), destroy() }
 *
 * snapshot（只读普通对象，宿主负责准备；本组件不写回、不写存储）：
 *   { revision, page, domain, space, user, menu, capabilities, panel, panelData,
 *     ledger, drafts, draft:{id,seed,title,rootId,nodes,edges,pruned,updatedAt},
 *     ui:{mode:'tree'|'net', timeline:bool, selected:nodeId, folded:[], highlight:''} }
 *   node  { id, kind, title, summary, detail, refs:[{id,version,title,state,view,tab}], status }
 *   edge  { id, from, to, kind:'branch'|'share'|'conflict'|'monitor'|'correlation'|'rule', resolved }
 *
 * actions：{ send({type,revision,...}) -> Promise<{ok,message,snapshot}> }
 *   home / mode(mode) / timeline(on) / select(nodeId) / focusTree(nodeId) / highlight(kind)
 *   fold(nodeId) / prune(nodeId) / restoreAll / resolve(edgeId) / grow(nodeId) / previewFinal
 *
 * 边界：本组件只负责工作区顶栏至底栏的呈现与交互；左栏、抽屉、弹层由 B 负责。
 *      不直接增删节点（加号与底部共识按钮只发送 grow），不写存储，不读业务全局。
 * ==========================================================================*/
(function (g) {
  'use strict';

  var NS = 'psp_ui_cs23_v1';
  var VERSION = '1.0.0';

  /* 画布几何（与原件同量级） */
  var T_START_X = 30, T_START_Y = 46, T_X_GAP = 248, T_SLOT_H = 98, T_NODE_W = 190, T_NODE_H = 72;
  var T_LINK_H = 30, T_LINK_W = 190;
  var N_START_X = 34, N_START_Y = 52, N_X_GAP = 240, N_SLOT_H = 86, N_NODE_W = 172;
  var MIN_W = 1050, MIN_H = 520;

  var KIND_LABEL = { root: '缘起', question: '问题拆解', path: '策略路径', premise: '考量/前提', risk: '风险/代价', step: '可试小步' };
  var KIND_SKIN = { root: 'seed', question: 'trunk', path: 'trunk', premise: 'factor', risk: 'risk', step: 'action' };
  var EDGE_LABEL = { branch: '派生/分解', share: '共享/依赖', conflict: '冲突', monitor: '指标监控/相关', correlation: '相关', rule: '规则共享' };
  /* 策略网四阶段（按节点类型归列；未知类型按主父深度兜底） */
  var NET_PHASE_OF = { root: 0, question: 0, path: 1, premise: 2, risk: 2, step: 3 };
  var NET_PHASES = ['缘起/现象', '策略拆解', '共享前提/约束', '行动/监控'];
  var TREE_PHASES = ['缘起', '问题拆解', '策略路径', '考量/小步'];

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
  }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function kindLabel(k) { return KIND_LABEL[k] || (k ? String(k) : '节点'); }
  function kindSkin(k) { return KIND_SKIN[k] || 'trunk'; }
  function edgeLabel(k) { return EDGE_LABEL[k] || '关联'; }

  /* 本地 SVG 图标（原件用外部字体，离线缺失，这里用本地矢量恢复） */
  function icon(name, cls) {
    var P = {
      back: 'M12 4.5L6.8 9l5.2 4.5',
      tree: 'M5.5 3v10M5.5 6.4h4a2.6 2.6 0 012.6 2.6v1.6M5.5 10.2h3',
      net: 'M3.2 3.6h4.2v3.6H3.2zM8.6 9.6h4.2v3.6H8.6zM11.6 3.6h4.2v3.6h-4.2zM7.4 5.4h4.2M10.7 7.2v2.4',
      seed: 'M8 13.2V8.4M8 8.4C8 5.6 9.9 3.6 12.6 3.6c0 2.8-1.9 4.8-4.6 4.8zM8 8.4C8 5.6 6.1 3.6 3.4 3.6c0 2.8 1.9 4.8 4.6 4.8z',
      cut: 'M5.2 3.6l5.6 7.4M10.8 3.6L5.2 11M4 12.6a1.5 1.5 0 103 0 1.5 1.5 0 00-3 0zM9 12.6a1.5 1.5 0 103 0 1.5 1.5 0 00-3 0z',
      time: 'M2.4 8.2h11.2M3.8 4v8.4M12.2 4v8.4',
      scroll: 'M4.4 3.2h7.2v9.6H4.4zM6.4 5.8h3.2M6.4 8.4h3.2',
      plus: 'M8 3.4v9.2M3.4 8h9.2',
      fold: 'M4.4 6h7.2M4.4 10h7.2',
      unfold: 'M4.4 8h7.2M8 3.4v9.2',
      check: 'M3.4 8.2l3.2 3.2 6-6.4',
      reset: 'M3.2 8a4.8 4.8 0 108-3.6M11.2 2v2.8H8.4',
      share: 'M5.2 3.2a1.6 1.6 0 100 3.2 1.6 1.6 0 000-3.2zM10.8 6.4a1.6 1.6 0 100 3.2 1.6 1.6 0 000-3.2zM5.2 9.6a1.6 1.6 0 100 3.2 1.6 1.6 0 000-3.2zM6.6 5.5l2.8 1.5M6.6 10.5l2.8-1.5',
      warn: 'M8 2.4l5.8 11H2.2zM8 6.2v3.2M8 11.2h.01',
      talk: 'M2.6 3.4h10.8v7.2H8l-2.8 2v-2H2.6z',
      file: 'M4.6 2.6h4.6l2.6 2.6v8.2H4.6zM9.2 2.6v2.8h2.8M6.4 8.4h4M6.4 10.8h4'
    };
    return '<svg class="cs23-ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 16 16" aria-hidden="true">' +
      '<path d="' + (P[name] || P.talk) + '" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  /* ---------------- 派生模型：主父、深度、折叠、剪枝、有效引用 ---------------- */
  function derive(S) {
    var d = S.draft || null;
    var nodes = arr(d && d.nodes), edges = arr(d && d.edges);
    var pruned = arr(d && d.pruned), foldedArr = arr(S.ui && S.ui.folded);
    var byId = {}, i;
    for (i = 0; i < nodes.length; i++) if (nodes[i] && nodes[i].id) byId[nodes[i].id] = nodes[i];

    var parent = {}, parentEdge = {};
    arr(edges).forEach(function (e) {
      if (e && e.kind === 'branch' && e.to && byId[e.to] && parent[e.to] === undefined) { parent[e.to] = e.from; parentEdge[e.to] = e; }
    });
    var rootId = (d && d.rootId) || '';
    if (!rootId || !byId[rootId]) {
      var roots = nodes.filter(function (n) { return parent[n.id] === undefined; });
      rootId = (roots[0] || {}).id || '';
    }

    var folded = {}, prunedSet = {};
    foldedArr.forEach(function (id) { folded[id] = 1; });
    function markSubtree(id) {
      if (!id || prunedSet[id]) return;
      prunedSet[id] = 1;
      nodes.forEach(function (n) { if (parent[n.id] === id) markSubtree(n.id); });
    }
    pruned.forEach(markSubtree);

    function kids(id) { return nodes.filter(function (n) { return parent[n.id] === id; }); }
    function descendants(id) {
      var out = [];
      (function walk(x) { kids(x).forEach(function (n) { out.push(n); walk(n.id); }); })(id);
      return out;
    }
    function rank(id) { var r = 0, cur = id, guard = 0; while (parent[cur] !== undefined && guard++ < 400) { cur = parent[cur]; r++; } return r; }
    function effective(id) { return !prunedSet[id]; }
    function hiddenByFold(id) {
      var cur = parent[id], guard = 0;
      while (cur !== undefined && guard++ < 400) { if (folded[cur]) return true; cur = parent[cur]; }
      return false;
    }
    function trailOf(id) {
      var out = [], cur = id, guard = 0;
      while (cur !== undefined && byId[cur] && guard++ < 400) { out.unshift(byId[cur]); cur = parent[cur]; }
      return out;
    }

    var effNodes = nodes.filter(function (n) { return effective(n.id); });
    var count = effNodes.filter(function (n) { return n.id !== rootId; }).length;
    var hiddenCount = {};
    foldedArr.forEach(function (id) {
      if (!byId[id]) return;
      hiddenCount[id] = descendants(id).filter(function (n) { return effective(n.id); }).length;
    });

    /* 非树节点（无主父）：由网边挂载，树中以轻量链接呈现，不复制真实节点 */
    var netOnly = effNodes.filter(function (n) { return n.id !== rootId && parent[n.id] === undefined; });
    var chipsUnder = {};
    netOnly.forEach(function (n) {
      var anchors = effNodes.filter(function (t) {
        if (t.id === n.id || parent[t.id] === undefined && t.id !== rootId) return false;
        return edges.some(function (e) { return e && e.kind !== 'branch' && ((e.from === t.id && e.to === n.id) || (e.from === n.id && e.to === t.id)); });
      });
      if (!anchors.length) return;
      anchors.sort(function (a, b) { return (rank(a.id) - rank(b.id)) || String(a.id).localeCompare(String(b.id)); });
      var host = anchors[0].id;
      (chipsUnder[host] = chipsUnder[host] || []).push(n.id);
    });

    return {
      d: d, nodes: nodes, edges: edges, byId: byId, parent: parent, parentEdge: parentEdge, rootId: rootId,
      folded: folded, prunedSet: prunedSet, foldedArr: foldedArr, prunedArr: pruned,
      kids: kids, descendants: descendants, rank: rank, effective: effective, hiddenByFold: hiddenByFold,
      trailOf: trailOf, count: count, hiddenCount: hiddenCount, netOnly: netOnly, chipsUnder: chipsUnder
    };
  }

  /* ---------------- 布局 ---------------- */
  function treeLayout(D) {
    var items = {}, order = [], slot = 0;
    function placeNode(id, rank) {
      var sub = [];
      if (!D.folded[id]) {
        D.kids(id).forEach(function (n) { if (D.effective(n.id)) sub.push(placeNode(n.id, rank + 1)); });
        arr(D.chipsUnder[id]).forEach(function (cid) {
          var it = { id: cid, kind: 'link', rank: rank + 1, x: T_START_X + (rank + 1) * T_X_GAP, y: T_START_Y + slot * T_SLOT_H, h: T_LINK_H };
          slot++; items[cid] = it; order.push(it); sub.push(it);
        });
      }
      var y;
      if (!sub.length) { y = T_START_Y + slot * T_SLOT_H; slot++; }
      else { var ys = sub.map(function (c) { return c.y; }); y = (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2; }
      var it = { id: id, kind: 'node', rank: rank, x: T_START_X + rank * T_X_GAP, y: y, h: T_NODE_H };
      items[id] = it; order.push(it);
      return it;
    }
    if (D.rootId && D.byId[D.rootId] && D.effective(D.rootId)) placeNode(D.rootId, 0);
    var maxX = 0, maxY = 0;
    order.forEach(function (it) { maxX = Math.max(maxX, it.x); maxY = Math.max(maxY, it.y + it.h); });
    return { items: items, order: order, width: Math.max(MIN_W, maxX + T_NODE_W + 70), height: Math.max(MIN_H, maxY + 90), phases: TREE_PHASES, gap: T_X_GAP, startX: T_START_X, nodeW: T_NODE_W, nodeH: T_NODE_H };
  }
  function netLayout(D) {
    var cols = {};
    D.nodes.forEach(function (n) {
      if (!D.effective(n.id)) return;
      var col = NET_PHASE_OF[n.kind];
      if (col === undefined) col = clamp(D.rank(n.id), 0, 3);
      col = clamp(col, 0, 3);
      (cols[col] = cols[col] || []).push(n);
    });
    var items = {}, order = [], maxY = 0;
    Object.keys(cols).forEach(function (k) {
      var list = cols[k].slice().sort(function (a, b) { return (D.rank(a.id) - D.rank(b.id)) || String(a.id).localeCompare(String(b.id)); });
      list.forEach(function (n, i) {
        var it = { id: n.id, kind: 'node', col: Number(k), x: N_START_X + Number(k) * N_X_GAP, y: N_START_Y + i * N_SLOT_H, h: 62 };
        items[n.id] = it; order.push(it); maxY = Math.max(maxY, it.y + 62);
      });
    });
    return { items: items, order: order, width: Math.max(MIN_W, N_START_X + 3 * N_X_GAP + N_NODE_W + 70), height: Math.max(MIN_H, maxY + 90), phases: NET_PHASES, gap: N_X_GAP, startX: N_START_X, nodeW: N_NODE_W, nodeH: 62 };
  }
  function edgePath(a, b, w, h) {
    var x1 = a.x + w, y1 = a.y + (a.h || h) / 2, x2 = b.x, y2 = b.y + (b.h || h) / 2;
    var mid = (x1 + x2) / 2;
    return 'M ' + x1 + ' ' + y1 + ' C ' + mid + ' ' + y1 + ', ' + mid + ' ' + y2 + ', ' + x2 + ' ' + y2;
  }

  /* ---------------- 实例 ---------------- */
  function create(host, snapshot, actions) {
    if (!host) throw new Error('CouncilScene.mount：缺少 host 容器');
    var A = actions || {};
    var state = { S: {}, D: null, mode: 'tree', sel: '', selEdge: '', highlight: '',
      scroll: { tree: { x: 0, y: 0 }, net: { x: 0, y: 0 } }, tipId: '',
      localSelect: '', pendingLocate: '', lastLayout: null, pendingLeave: '' };
    var docInst = null, destroyed = false;

    host.innerHTML = '';
    var root = document.createElement('div');
    root.className = 'cs23';
    root.setAttribute('data-cs23-root', '1');
    /* 骨架只建一次：区域各自更新 innerHTML，文档宿主与悬浮层不随重绘销毁 */
    root.innerHTML =
      '<header class="cs23-top" id="cs23Top">' + topBarInner() + '</header>' +
      '<div class="cs23-body">' +
      '<div class="cs23-canvas" id="cs23CanvasRegion"></div>' +
      '<div class="cs23-dochost" id="cs23DocHost" data-cs23-doc-host="1" hidden></div>' +
      '</div>' +
      '<div class="cs23-prunedbar" id="cs23PrunedRegion" hidden></div>' +
      '<div class="cs23-detail" id="cs23DetailRegion"></div>';
    host.appendChild(root);
    var topEl = root.querySelector('#cs23Top');
    var canvasEl = root.querySelector('#cs23CanvasRegion');
    var docHost = root.querySelector('#cs23DocHost');
    var prunedEl = root.querySelector('#cs23PrunedRegion');
    var detailEl = root.querySelector('#cs23DetailRegion');
    var tip = document.createElement('div');
    tip.className = 'cs23-tip'; tip.hidden = true;
    root.appendChild(tip);

    function send(msg) { if (A.send) { try { return Promise.resolve(A.send(msg)); } catch (e) { return Promise.resolve({ ok: false, message: String((e && e.message) || e) }); } } return Promise.resolve({ ok: false, message: '宿主未提供提交入口' }); }

    function load(S) {
      state.S = S || {};
      var ui = state.S.ui || {};
      state.mode = ui.mode === 'doc' ? 'doc' : (ui.mode === 'net' ? 'net' : 'tree');
      state.sel = ui.selected || '';
      state.highlight = ui.highlight || '';
      state.D = derive(state.S);
      if (state.sel && !state.D.byId[state.sel]) state.sel = '';
      if (state.selEdge && !state.D.edges.some(function (e) { return e && e.id === state.selEdge; })) state.selEdge = '';
    }

    /* ---------------- 渲染 ---------------- */
    function counts() {
      var D = state.D;
      return D ? { grown: D.count, pruned: D.prunedArr.length } : { grown: 0, pruned: 0 };
    }
    function topBarInner() {
      var S = state.S, c = counts(), on = !!(S.ui && S.ui.timeline);
      return '<div class="cs23-left">' +
        '<button class="cs23-btn cs23-back" type="button" data-cs23-top="home">' + icon('back') + '回到茶桌</button>' +
        '<div class="cs23-title"><h2>策略推演工作区</h2><p>推演看树，沉淀看网，阶段线看思路时序</p></div>' +
        '<div class="cs23-switch" role="tablist">' +
        '<button class="cs23-tab' + (state.mode === 'tree' ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (state.mode === 'tree') + '" data-cs23-top="mode" data-mode="tree">' + icon('tree') + '生长树</button>' +
        '<button class="cs23-tab' + (state.mode === 'net' ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (state.mode === 'net') + '" data-cs23-top="mode" data-mode="net">' + icon('net') + '策略网</button>' +
        '<button class="cs23-tab' + (state.mode === 'doc' ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (state.mode === 'doc') + '" data-cs23-top="mode" data-mode="doc">' + icon('file') + '策略文案</button>' +
        '</div></div>' +
        '<div class="cs23-right">' +
        '<span class="cs23-pill" data-cs23-count="grown">' + icon('seed') + '已长出 ' + c.grown + ' 个考量</span>' +
        '<span class="cs23-pill" data-cs23-count="pruned">' + icon('cut') + '已剪去 ' + c.pruned + ' 枝</span>' +
        '<button class="cs23-pill' + (on ? ' on' : '') + '" type="button" data-cs23-top="timeline" aria-pressed="' + on + '">' + icon('time') + '时序线：' + (on ? '开' : '关') + '</button>' +
        '<button class="cs23-final" type="button" data-cs23-top="final">' + icon('scroll') + '定版</button>' +
        '</div>';
    }
    /* 顶栏就地刷新：只改文案与选中态，**不替换按钮元素**。
     * 文案正文失焦会同步触发一次 update（B 提交人工修订）；若此时替换按钮，
     * 指针下的按钮在 mousedown 与 mouseup 之间被换掉，单击就点不中 → 出现「第一次不切换」。 */
    function paintTop() {
      var c = counts(), on = !!(state.S.ui && state.S.ui.timeline);
      Array.prototype.forEach.call(topEl.querySelectorAll('.cs23-tab'), function (b) {
        var act = b.getAttribute('data-mode') === state.mode;
        b.classList.toggle('active', act);
        b.setAttribute('aria-selected', act ? 'true' : 'false');
      });
      var g = topEl.querySelector('[data-cs23-count="grown"]');
      if (g) g.innerHTML = icon('seed') + '已长出 ' + c.grown + ' 个考量';
      var p = topEl.querySelector('[data-cs23-count="pruned"]');
      if (p) p.innerHTML = icon('cut') + '已剪去 ' + c.pruned + ' 枝';
      var t = topEl.querySelector('[data-cs23-top="timeline"]');
      if (t) { t.classList.toggle('on', on); t.setAttribute('aria-pressed', on ? 'true' : 'false'); t.innerHTML = icon('time') + '时序线：' + (on ? '开' : '关'); }
    }
    function netBarHtml() {
      if (state.mode !== 'net') return '';
      var hl = state.highlight;
      return '<div class="cs23-netbar">' +
        '<div class="cs23-legend">' +
        '<span class="cs23-lg"><span class="cs23-lgline"></span>' + edgeLabel('branch') + '</span>' +
        '<span class="cs23-lg"><span class="cs23-lgline dash"></span>' + edgeLabel('share') + '</span>' +
        '<span class="cs23-lg"><span class="cs23-lgline conflict"></span>' + edgeLabel('conflict') + '</span>' +
        '<span class="cs23-lg"><span class="cs23-lgline monitor"></span>' + edgeLabel('monitor') + '</span>' +
        '</div>' +
        '<div class="cs23-netacts">' +
        '<button class="cs23-btn' + (hl === 'conflict' ? ' on' : '') + '" type="button" data-cs23-net="highlight" data-kind="conflict">' + icon('warn') + '高亮冲突</button>' +
        '<button class="cs23-btn' + (hl === 'shared' ? ' on' : '') + '" type="button" data-cs23-net="highlight" data-kind="shared">' + icon('share') + '高亮共享依赖</button>' +
        '<button class="cs23-btn" type="button" data-cs23-net="highlight" data-kind="">' + icon('reset') + '重置高亮</button>' +
        '</div></div>';
    }

    function nodeCardHtml(D, n) {
      var isSel = state.sel === n.id;
      var trail = D.trailOf(n.id);
      var stepIdx = '';
      if (trail.length > 1) { stepIdx = trail.findIndex(function (x) { return x.id === n.id; }) + 1; }
      var kids = D.kids(n.id).filter(function (k) { return D.effective(k.id); });
      var folded = !!D.folded[n.id];
      var hidden = D.hiddenCount[n.id] || 0;
      var cls = 'cs23-card cs23-' + kindSkin(n.kind) + (isSel ? ' selected' : '');
      var onPathCls = !isSel && trail.length > 1 && state.sel && D.trailOf(state.sel).some(function (x) { return x.id === n.id; }) ? ' on-path' : '';
      var stepTxt = '';
      if (state.sel) {
        var selTrail = D.trailOf(state.sel);
        var idx = selTrail.findIndex(function (x) { return x.id === n.id; });
        if (idx >= 0) stepTxt = '<div class="cs23-step">步骤 ' + (idx + 1) + '</div>';
      }
      var canPrune = n.id !== D.rootId;
      var h = '<div class="' + cls + onPathCls + '" data-cs23-node="' + esc(n.id) + '" tabindex="0" role="button" aria-label="' + esc(kindLabel(n.kind) + '：' + n.title) + '">' +
        '<div class="cs23-badge">' + esc(kindLabel(n.kind)) + (isSel ? ' · 讨论中' : '') + '</div>' +
        '<div class="cs23-acts">' +
        (kids.length ? '<button class="cs23-mini" type="button" tabindex="-1" data-cs23-act="fold" data-id="' + esc(n.id) + '" title="' + (folded ? '展开' : '折叠') + '子树" aria-label="' + (folded ? '展开' : '折叠') + '子树">' + icon(folded ? 'fold' : 'unfold') + '</button>' : '') +
        '<button class="cs23-mini" type="button" tabindex="-1" data-cs23-act="grow" data-id="' + esc(n.id) + '" title="与 AI 共识再长一步" aria-label="与 AI 共识再长一步">' + icon('plus') + '</button>' +
        (canPrune ? '<button class="cs23-mini warn" type="button" tabindex="-1" data-cs23-act="prune" data-id="' + esc(n.id) + '" title="修剪此枝" aria-label="修剪此枝">' + icon('cut') + '</button>' : '') +
        '</div>' +
        '<div class="cs23-ntitle">' + esc(n.title || n.id) + '</div>' +
        '<div class="cs23-nsub">' + esc(n.summary || '') + '</div>' +
        stepTxt +
        (kids.length ? '<div class="cs23-fold" data-cs23-act="fold" data-id="' + esc(n.id) + '" title="' + (folded ? '展开子树' : '折叠子树') + '">' + (folded ? '+' + hidden : '−') + '</div>' : '') +
        '</div>';
      return h;
    }
    function linkCardHtml(D, n) {
      return '<div class="cs23-card cs23-link' + (state.sel === n.id ? ' selected' : '') + '" data-cs23-node="' + esc(n.id) + '" tabindex="0" role="button" aria-label="共享依据：' + esc(n.title || n.id) + '">' +
        '<span class="cs23-lk">' + icon('share') + '共享依据</span>' +
        '<span class="cs23-lt">' + esc(n.title || n.id) + '</span></div>';
    }

    function canvasHtml() {
      var D = state.D;
      if (!D.d) return '<div class="cs23-empty"><div class="cs23-et">还没有推演草稿</div><div class="cs23-ed">在茶桌放下半句话后，这里会长出枝条与思路轨迹。</div></div>';
      var L = state.mode === 'net' ? netLayout(D) : treeLayout(D);
      state.lastLayout = L;
      var showPhases = !!(state.S.ui && state.S.ui.timeline);
      var svg = '';
      if (showPhases) {
        for (var i = 0; i < L.phases.length; i++) {
          var px = L.startX + i * L.gap - 22;
          svg += '<line x1="' + px + '" y1="26" x2="' + px + '" y2="' + (L.height - 12) + '" class="cs23-phase"/>' +
            '<text x="' + (px + 7) + '" y="17" class="cs23-phaselb">' + esc(L.phases[i]) + '</text>';
        }
      }
      var visEdges = [];
      arr(D.edges).forEach(function (e) {
        if (!e || !e.from || !e.to) return;
        var a = L.items[e.from], b = L.items[e.to];
        if (!a || !b) return;
        if (state.mode === 'tree' && e.kind !== 'branch') return;
        visEdges.push({ e: e, a: a, b: b });
      });
      visEdges.forEach(function (v) {
        var e = v.e, kind = e.kind || 'branch';
        var onPath = state.sel && D.parentEdge[state.sel] && D.parentEdge[state.sel].id === e.id && kind === 'branch';
        var cls = 'cs23-edge cs23-e-' + kind + (e.resolved ? ' resolved' : '') + (onPath ? ' onpath' : '');
        if (state.highlight === 'conflict') cls += (kind === 'conflict' ? ' hl' : ' dim');
        if (state.highlight === 'shared') cls += ((kind === 'share' || kind === 'monitor' || kind === 'correlation' || kind === 'rule') ? ' hl' : ' dim');
        svg += '<path d="' + edgePath(v.a, v.b, L.nodeW, L.nodeH) + '" class="' + cls + '" data-cs23-edge="' + esc(e.id) + '"/>';
      });
      var cards = '';
      /* 节点按布局顺序绘制；选中的最后绘制以置顶 */
      var list = L.order.slice().sort(function (a, b) { return (a.id === state.sel ? 1 : 0) - (b.id === state.sel ? 1 : 0); });
      list.forEach(function (it) {
        var n = D.byId[it.id]; if (!n) return;
        var inner = it.kind === 'link' ? linkCardHtml(D, n) : nodeCardHtml(D, n);
        cards += '<g transform="translate(' + it.x + ',' + it.y + ')"><foreignObject x="0" y="0" width="' + (L.nodeW + 24) + '" height="' + ((it.h || L.nodeH) + 24) + '" style="overflow:visible">' +
          '<div xmlns="http://www.w3.org/1999/xhtml" class="cs23-fo">' + inner + '</div></foreignObject></g>';
      });
      return '<div class="cs23-stage" style="width:' + L.width + 'px;height:' + L.height + 'px">' +
        '<svg class="cs23-svg" width="' + L.width + '" height="' + L.height + '" viewBox="0 0 ' + L.width + ' ' + L.height + '" role="img" aria-label="' + (state.mode === 'net' ? '策略网' : '生长树') + '">' + svg + cards + '</svg></div>';
    }

    function conflictForSelection() {
      var D = state.D;
      if (!state.sel) return null;
      var hits = D.edges.filter(function (e) { return e && e.kind === 'conflict' && !e.resolved && (e.from === state.sel || e.to === state.sel); });
      return hits.length === 1 ? hits[0] : null;
    }
    function detailHtml() {
      var D = state.D;
      if (!D.d) return '<div class="cs23-dl"><div class="cs23-dtitle">还没有推演草稿</div><div class="cs23-ddesc">先在茶桌放下半句话。</div></div>';
      var n = state.sel ? D.byId[state.sel] : null;
      if (!n) {
        return '<div class="cs23-dl">' +
          '<div class="cs23-dtitle">请选择' + (state.mode === 'net' ? '网上' : '树上') + '任意一个节点<span class="cs23-dtype">—</span></div>' +
          '<div class="cs23-ddesc">' + (state.mode === 'net' ? '策略网点节点看共享、冲突与思路轨迹。' : '树视图点节点看推演；悬浮可看完整说明与依据。') + '</div>' +
          '</div>';
      }
      var trail = D.trailOf(n.id);
      if (!trail.length) trail = [n];
      var trailTxt = trail.map(function (x) { return x.title || x.id; }).join(' → ');
      var refs = arr(n.refs).map(function (r) { return (r.title || r.id) + (r.version ? ' ' + r.version : '') + (r.state ? '（' + r.state + '）' : ''); }).join('、');
      var up = D.edges.filter(function (e) { return e && e.to === n.id && e.kind !== 'branch'; }).map(function (e) { return (D.byId[e.from] || {}).title || e.from; });
      var down = D.edges.filter(function (e) { return e && e.from === n.id && e.kind !== 'branch'; }).map(function (e) { return (D.byId[e.to] || {}).title || e.to; });
      var h = '<div class="cs23-dl">' +
        '<div class="cs23-dtitle">' + esc(n.title || n.id) + '<span class="cs23-dtype">' + esc(kindLabel(n.kind)) + '</span>' +
        (state.sel === n.id ? '<span class="cs23-chip">讨论中</span>' : '') + '</div>' +
        '<div class="cs23-dtrail">思路轨迹：' + esc(trailTxt) + '</div>' +
        '<div class="cs23-ddesc">' + esc(n.detail || n.summary || '') + '</div>' +
        (refs ? '<div class="cs23-drefs">依据：' + esc(refs) + '</div>' : '') +
        (state.mode === 'net' && (up.length || down.length)
          ? '<div class="cs23-drel">' + (up.length ? '上游：' + esc(up.join('、')) + '　' : '') + (down.length ? '下游：' + esc(down.join('、')) : '') + '</div>' : '') +
        '</div><div class="cs23-dacts">';
      if (state.mode === 'tree') {
        var kids = D.kids(n.id).filter(function (k) { return D.effective(k.id); });
        h += '<button class="cs23-btn primary" type="button" data-cs23-det="grow" data-id="' + esc(n.id) + '">' + icon('talk') + '与 AI 共识再长一步</button>' +
          '<button class="cs23-btn"' + (kids.length ? '' : ' disabled') + ' type="button" data-cs23-det="fold" data-id="' + esc(n.id) + '">' + icon(D.folded[n.id] ? 'unfold' : 'fold') + (D.folded[n.id] ? '展开此枝' : '折叠此枝') + '</button>' +
          '<button class="cs23-btn warn"' + (n.id === D.rootId ? ' disabled' : '') + ' type="button" data-cs23-det="prune" data-id="' + esc(n.id) + '">' + icon('cut') + '修剪此枝</button>';
      } else {
        var cf = conflictForSelection();
        h += '<button class="cs23-btn" type="button" data-cs23-det="focusTree" data-id="' + esc(n.id) + '">' + icon('tree') + '在树中定位</button>' +
          '<button class="cs23-btn warn"' + (cf ? '' : ' disabled') + ' type="button" data-cs23-det="resolve" data-id="' + esc(cf ? cf.id : '') + '">' + icon('check') + '标记冲突已解</button>';
      }
      h += '</div>';
      return h;
    }

    function prunedBarHtml() {
      var D = state.D, n = D.prunedArr.length;
      if (!n) return '';
      return icon('cut') + '已剪去 ' + n + ' 枝<button class="cs23-restore" type="button" data-cs23-restore="1">恢复全部</button>';
    }

    function render() {
      var keep = { x: canvasEl.scrollLeft, y: canvasEl.scrollTop };
      if (state.mode !== 'doc') state.scroll[state.mode] = keep;
      var focusKey = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-cs23-node');
      paintTop();
      if (state.mode === 'doc') {
        /* 文案视图：让出画布与图专有底部详情空间，交给 B 的纸张 */
        canvasEl.hidden = true; canvasEl.innerHTML = '';
        prunedEl.hidden = true; prunedEl.innerHTML = '';
        detailEl.hidden = true; detailEl.innerHTML = '';
        docHost.hidden = false;
        hideTip();
      } else {
        docHost.hidden = true;
        canvasEl.hidden = false;
        canvasEl.innerHTML = netBarHtml() + canvasHtml();
        var pb = prunedBarHtml();
        prunedEl.innerHTML = pb; prunedEl.hidden = !pb;
        detailEl.hidden = false; detailEl.innerHTML = detailHtml();
        canvasEl.scrollLeft = keep.x; canvasEl.scrollTop = keep.y;
      }
      root.appendChild(tip);   /* 悬浮层随重绘保留，不丢引用 */
      if (focusKey) { var f = root.querySelector('[data-cs23-node="' + focusKey + '"]'); if (f) f.focus(); }
      syncDoc();
      tryLocate();
    }

    /* ---------------- 第三视图：文案宿主（B 的 CouncilDoc） ---------------- */
    function docActions() { return { send: send, toast: function (m) { if (A.toast) A.toast(m); } }; }
    function syncDoc() {
      if (state.mode !== 'doc') return;
      var D = g.CouncilDoc;
      if (!D || typeof D.mount !== 'function') return;
      if (!docInst) { try { docInst = D.mount(docHost, state.S, docActions()); } catch (e) { docInst = null; if (g.console) g.console.error('[共策台] 策略文案挂载失败', e); } }
      else if (typeof docInst.update === 'function') { try { docInst.update(state.S); } catch (e) { } }
    }
    /* 离开文案前交还未提交编辑；由场景实例 flushDoc() 转交 A */
    function flushDoc() {
      if (!docInst || typeof docInst.flush !== 'function') return Promise.resolve(true);
      try { return Promise.resolve(docInst.flush()); } catch (e) { return Promise.resolve(false); }
    }
    /* 离开文案前必须拿到 flush 的布尔结果：false = 正文仍在提交，
     * 此时留在文案、保留文字、不发送切换；重试成功才离开。 */
    function leaveDocTo(m, done) {
      state.pendingLeave = m;
      flushDoc().then(function (ok) {
        if (destroyed) return;
        state.pendingLeave = '';
        if (ok === false) {
          state.mode = 'doc';
          render();
          if (A.toast) A.toast('文案还有未提交的修改，已留在文案；稍后再切换');
          return;
        }
        state.mode = m;
        render();
        if (done) done();
      });
    }
    function requestMode(m) {
      if (!m || m === state.mode) return;
      if (state.mode === 'doc') {
        leaveDocTo(m, function () { send({ type: 'mode', revision: state.S.revision, mode: m }); });
        return;
      }
      state.mode = m; render();
      send({ type: 'mode', revision: state.S.revision, mode: m });
    }

    /* ---------------- 来源定位（docJump 落点必须真的可见） ---------------- */
    function scrollToNode(id) {
      var L = state.lastLayout, it = L && L.items[id];
      if (!it) return;
      var pad = 40, w = L.nodeW || 190, h = it.h || L.nodeH || 72;
      if (it.x - pad < canvasEl.scrollLeft) canvasEl.scrollLeft = Math.max(0, it.x - pad);
      if (it.y - pad < canvasEl.scrollTop) canvasEl.scrollTop = Math.max(0, it.y - pad);
      if (it.x + w + pad > canvasEl.scrollLeft + canvasEl.clientWidth) canvasEl.scrollLeft = it.x + w + pad - canvasEl.clientWidth;
      if (it.y + h + pad > canvasEl.scrollTop + canvasEl.clientHeight) canvasEl.scrollTop = it.y + h + pad - canvasEl.clientHeight;
      state.scroll[state.mode] = { x: canvasEl.scrollLeft, y: canvasEl.scrollTop };
    }
    function flashLocated(id) {
      var el = root.querySelector('[data-cs23-node="' + id + '"]');
      if (!el) return;
      el.classList.add('located');
      setTimeout(function () { if (el.classList) el.classList.remove('located'); }, 1600);
    }
    function tryLocate() {
      var id = state.pendingLocate;
      if (!id || state.mode === 'doc') return;
      var D = state.D;
      if (!D || !D.byId[id]) { state.pendingLocate = ''; return; }
      var inTree = (D.parent[id] !== undefined) || id === D.rootId;
      if (!inTree && state.mode === 'tree') { requestMode('net'); return; }  /* 网独有共享节点 → 到网 */
      if (state.mode === 'tree' && D.hiddenByFold(id)) {
        /* 折叠祖先：就近展开一层，随后由下一次更新继续定位 */
        var cur = D.parent[id], guard = 0, anc = '';
        while (cur !== undefined && guard++ < 200) { if (D.folded[cur]) anc = cur; cur = D.parent[cur]; }
        if (anc) { send({ type: 'fold', revision: state.S.revision, nodeId: anc }); return; }
      }
      if (!state.lastLayout || !state.lastLayout.items[id]) return;
      scrollToNode(id); flashLocated(id);
      state.pendingLocate = '';
    }

    /* ---------------- 悬浮层 ---------------- */
    function placeTip(ev) {
      var x = ev.clientX + 16, y = ev.clientY + 16;
      var r = tip.getBoundingClientRect();
      if (x + r.width > window.innerWidth - 14) x = ev.clientX - r.width - 16;
      if (y + r.height > window.innerHeight - 14) y = ev.clientY - r.height - 16;
      tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
    }
    function showTip(id, ev) {
      var D = state.D, n = D.byId[id];
      if (!n) return;
      var refs = arr(n.refs).map(function (r) { return (r.title || r.id) + (r.version ? ' ' + r.version : ''); }).join('、');
      var up = [], down = [];
      if (state.mode === 'net') {
        up = D.edges.filter(function (e) { return e && e.to === id && e.kind !== 'branch'; }).map(function (e) { return (D.byId[e.from] || {}).title || e.from; });
        down = D.edges.filter(function (e) { return e && e.from === id && e.kind !== 'branch'; }).map(function (e) { return (D.byId[e.to] || {}).title || e.to; });
      }
      tip.innerHTML = '<div class="cs23-tt-t">' + esc(n.title || n.id) + '</div>' +
        '<div class="cs23-tt-y">' + esc(kindLabel(n.kind)) + ' · 点击选中</div>' +
        '<div class="cs23-tt-d">' + esc(n.detail || n.summary || '') + '</div>' +
        (refs ? '<div class="cs23-tt-e">依据：' + esc(refs) + '</div>' : '') +
        (state.mode === 'net' && (up.length || down.length)
          ? '<div class="cs23-tt-e">' + (up.length ? '上游：' + esc(up.join('、')) + '<br/>' : '') + (down.length ? '下游：' + esc(down.join('、')) : '') + '</div>' : '');
      tip.hidden = false;
      placeTip(ev);
      state.tipId = id;
    }
    function hideTip() { tip.hidden = true; tip.innerHTML = ''; state.tipId = ''; }

    /* ---------------- 交互（全部限定在本组件根节点内） ---------------- */
    root.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      /* 1) 节点上的小操作：不触发选择 */
      var act = t.closest('[data-cs23-act]');
      if (act) {
        e.stopPropagation();
        var k = act.getAttribute('data-cs23-act'), id = act.getAttribute('data-id');
        if (k === 'grow') send({ type: 'grow', revision: state.S.revision, nodeId: id });
        else if (k === 'fold') send({ type: 'fold', revision: state.S.revision, nodeId: id });
        else if (k === 'prune') send({ type: 'prune', revision: state.S.revision, nodeId: id });
        return;
      }
      /* 2) 顶栏 / 网工具条 / 底栏操作 */
      var top = t.closest('[data-cs23-top]');
      if (top) {
        var a = top.getAttribute('data-cs23-top');
        if (a === 'home') send({ type: 'home', revision: state.S.revision });
        else if (a === 'mode') { requestMode(top.getAttribute('data-mode')); }
        else if (a === 'timeline') send({ type: 'timeline', revision: state.S.revision, on: !(state.S.ui && state.S.ui.timeline) });
        else if (a === 'final') send({ type: 'previewFinal', revision: state.S.revision });
        return;
      }
      var net = t.closest('[data-cs23-net]');
      if (net) { send({ type: 'highlight', revision: state.S.revision, kind: net.getAttribute('data-kind') || '' }); return; }
      var det = t.closest('[data-cs23-det]');
      if (det) {
        var dk = det.getAttribute('data-cs23-det'), did = det.getAttribute('data-id');
        if (det.hasAttribute('disabled')) return;
        if (dk === 'grow') send({ type: 'grow', revision: state.S.revision, nodeId: did });
        else if (dk === 'fold') send({ type: 'fold', revision: state.S.revision, nodeId: did });
        else if (dk === 'prune') send({ type: 'prune', revision: state.S.revision, nodeId: did });
        else if (dk === 'focusTree') send({ type: 'focusTree', revision: state.S.revision, nodeId: did });
        else if (dk === 'resolve') send({ type: 'resolve', revision: state.S.revision, edgeId: did });
        return;
      }
      var rs = t.closest('[data-cs23-restore]');
      if (rs) { send({ type: 'restoreAll', revision: state.S.revision }); return; }
      var ed = t.closest('[data-cs23-edge]');
      if (ed) { state.selEdge = ed.getAttribute('data-cs23-edge'); render(); return; }
      /* 3) 选中节点 */
      var nd = t.closest('[data-cs23-node]');
      if (nd) { state.sel = nd.getAttribute('data-cs23-node'); state.localSelect = state.sel; render(); send({ type: 'select', revision: state.S.revision, nodeId: state.sel }); }
    });
    root.addEventListener('keydown', function (e) {
      var nd = e.target && e.target.closest ? e.target.closest('[data-cs23-node]') : null;
      if (!nd) return;
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        state.sel = nd.getAttribute('data-cs23-node'); state.localSelect = state.sel; render();
        send({ type: 'select', revision: state.S.revision, nodeId: state.sel });
      }
    });
    root.addEventListener('mouseover', function (e) {
      var nd = e.target && e.target.closest ? e.target.closest('[data-cs23-node]') : null;
      if (!nd) return;
      showTip(nd.getAttribute('data-cs23-node'), e);
    });
    root.addEventListener('mousemove', function (e) {
      if (!tip.hidden) placeTip(e);
    });
    root.addEventListener('mouseout', function (e) {
      var nd = e.target && e.target.closest ? e.target.closest('[data-cs23-node]') : null;
      if (nd && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.cs23-tip'))) hideTip();
    });
    root.addEventListener('scroll', function (e) {
      if (e.target && e.target.classList && e.target.classList.contains('cs23-canvas')) {
        state.scroll[state.mode] = { x: e.target.scrollLeft, y: e.target.scrollTop };
      }
    }, true);
    root.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('.cs23-mini, .cs23-fold')) hideTip();
    });

    load(snapshot);
    state.localSelect = state.sel;   /* 首次挂载不当作外部定位请求 */
    render();

    function update(next) {
      if (destroyed) return;
      if (state.mode !== 'doc') state.scroll[state.mode] = { x: canvasEl.scrollLeft, y: canvasEl.scrollTop };
      var keepSel = state.sel, keepEdge = state.selEdge, keepHl = state.highlight;
      var prevMode = state.mode;
      var prevDocScroll = docHost.scrollTop;
      load(next || {});
      if (!state.sel && keepSel && state.D.byId[keepSel]) state.sel = keepSel;
      if (!state.selEdge) state.selEdge = keepEdge;
      if (!state.S.ui || state.S.ui.highlight === undefined) state.highlight = keepHl;
      /* 来源定位请求：显式字段优先，其次按「非本组件发起的选中变化」判断 */
      var ui = state.S.ui || {};
      var explicit = ui.jump || state.S.docJump || null;
      var wantId = explicit ? String(explicit.nodeId || explicit) : '';
      if (!wantId && state.sel && state.sel !== state.localSelect) wantId = state.sel;
      if (!wantId && prevMode === 'doc' && state.mode !== 'doc' && state.sel) wantId = state.sel;   /* docJump 回跳 */
      if (wantId) { state.pendingLocate = wantId; state.localSelect = wantId; }
      if (prevMode === 'doc' && state.mode !== 'doc') {
        /* 宿主已把 mode 切走：仍要等 flush 结论；false 则留在文案并保留文字 */
        var target = state.mode;
        state.mode = 'doc';
        render();
        docHost.scrollTop = prevDocScroll;
        if (!state.pendingLeave) leaveDocTo(target, null);
        return;
      }
      render();
      docHost.scrollTop = prevDocScroll;
    }
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      try { hideTip(); } catch (e) { }
      try { flushDoc(); } catch (e) { }
      if (docInst && typeof docInst.destroy === 'function') { try { docInst.destroy(); } catch (e) { } }
      docInst = null;
      try { host.innerHTML = ''; } catch (e) { }
      state.D = null;
    }
    return { update: update, destroy: destroy, state: state, version: VERSION, flushDoc: flushDoc };
  }

  var api = {
    version: VERSION, NS: NS, KIND_LABEL: KIND_LABEL,
    mount: function (host, snapshot, actions) { return create(host, snapshot, actions); }
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else g.CouncilScene = api;
})(typeof window === 'object' ? window : globalThis);
