/* ============================================================================
 * 任务 23A · 共策台会话与正式融合（A 侧宿主）
 *   - 业务状态：多草稿隔离、节点/边、依据版本、剪枝、冲突、手札
 *   - 唯一写入方：所有写操作经本模块 commit（本地存储可靠写入，失败回滚）
 *   - 组件接线：CouncilPortal（B）/ CouncilScene（C）只读快照 + actions.send
 *   - 真实跳转：沿用 U.go / syncHash / paintNav / paintView
 * 本文件不引入 CDN、不嵌原件、不使用原件 fakeJump；示例只出现在输入框占位。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var U = global.U;
  if (!U) { if (global.console) global.console.error('[COUNCIL] 需要先加载 ui-core.js'); return; }

  var KEY = 'psp_council';                 /* 草稿与会话状态（本地存储） */
  var UIKEY = 'psp_council_ui';

  /* ---------- 节点类型（业务语义，不随主题变化） ---------- */
  var KINDS = {
    root:      { label: '缘起',   stage: 'root',     tree: 1 },
    question:  { label: '问题拆解', stage: 'question', tree: 1 },
    path:      { label: '策略路径', stage: 'path',     tree: 1 },
    premise:   { label: '考量/前提', stage: 'premise', tree: 1 },
    risk:      { label: '风险/代价', stage: 'risk',    tree: 1 },
    step:      { label: '可试小步', stage: 'step',     tree: 1 },
    goal:      { label: '待确认目标', stage: 'question', tree: 1 },
    constraint:{ label: '补充约束', stage: 'premise', tree: 1 },
    action:    { label: '行动/监控', stage: 'step',    tree: 1 }
  };
  var EDGE_LABEL = { branch: '派生/分解', share: '共享/依赖', conflict: '冲突', monitor: '指标监控/相关', correlation: '相关', rule: '规则共享' };
  function kindInfo(k) { return KINDS[k] || { label: k || '节点', stage: 'question', tree: 0 }; }

  /* ---------- 工具 ---------- */
  function nowISO() { return new Date().toISOString(); }
  function uid(p) { return (p || 'N') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function clone(o) { try { return JSON.parse(JSON.stringify(o)); } catch (e) { return o; } }
  function esc(s) { return U.esc ? U.esc(s) : String(s == null ? '' : s); }
  function flat(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function arr(a) { return Array.isArray(a) ? a : []; }
  function relTime(iso) {
    var t = Date.parse(iso || ''); if (!t) return '';
    var d = Date.now() - t, m = Math.floor(d / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return m + ' 分钟前';
    var h = Math.floor(m / 60); if (h < 24) return h + ' 小时前';
    var day = Math.floor(h / 24); if (day < 30) return day + ' 天前';
    return String(iso).slice(0, 10);
  }

  /* ---------- 状态（内存 + 本地存储） ---------- */
  var ST = { drafts: {}, order: [], active: '', ui: {}, loaded: false, jump: null };

  function load() {
    if (ST.loaded) return;
    ST.loaded = true;
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
      ST.drafts = raw.drafts && typeof raw.drafts === 'object' ? raw.drafts : {};
      ST.order = arr(raw.order).filter(function (id) { return !!ST.drafts[id]; });
      ST.active = raw.active || '';
    } catch (e) { ST.drafts = {}; ST.order = []; ST.active = ''; }
    try {
      var ui = JSON.parse(localStorage.getItem(UIKEY) || '{}') || {};
      ST.ui = ui && typeof ui === 'object' ? ui : {};
    } catch (e) { ST.ui = {}; }
    /* 补齐 order：任何未登记草稿按更新时间插入 */
    Object.keys(ST.drafts).forEach(function (id) { if (ST.order.indexOf(id) < 0) ST.order.push(id); });
    sortOrder();
  }
  function sortOrder() {
    ST.order.sort(function (a, b) {
      var A = ST.drafts[a] || {}, B = ST.drafts[b] || {};
      return String(B.updatedAt || '').localeCompare(String(A.updatedAt || ''));
    });
  }
  function persist() {
    /* 可靠写入：写失败返回错误并保留内存状态由调用方回滚 */
    try {
      localStorage.setItem(KEY, JSON.stringify({ drafts: ST.drafts, order: ST.order, active: ST.active }));
      localStorage.setItem(UIKEY, JSON.stringify(ST.ui));
      if (global.DS && global.DS.audit) global.DS.audit('共策台草稿', ST.active || '（无）', '', '草稿 ' + ST.order.length + ' 份');
      return { ok: true };
    } catch (e) { return { ok: false, err: '本地存储写入失败：' + ((e && e.message) || e) }; }
  }
  function commit(fn) {
    var snap = JSON.stringify({ drafts: ST.drafts, order: ST.order, active: ST.active, ui: ST.ui });
    var res;
    try { res = fn(); } catch (e) { res = { err: '操作失败：' + ((e && e.message) || e) }; }
    if (res && res.err) { restore(snap); return res; }
    var w = persist();
    if (w && w.ok === false) { restore(snap); return { err: w.err + '（已回滚，请重试）' }; }
    return res || { ok: true };
  }
  function restore(s) {
    try {
      var o = JSON.parse(s);
      ST.drafts = o.drafts; ST.order = o.order; ST.active = o.active; ST.ui = o.ui;
    } catch (e) { }
  }
  function draftOf(id) { return ST.drafts[id] || null; }
  function uiOf(id) {
    ST.ui[id] = ST.ui[id] || { mode: 'tree', timeline: true, selected: '', folded: [], highlight: '', panel: '', previewId: '', candidate: null, seedText: '' };
    var u = ST.ui[id];
    if (!Array.isArray(u.folded)) u.folded = [];
    return u;
  }
  function touch(d) { d.updatedAt = nowISO(); }

  /* ---------- 草稿生命周期 ---------- */
  function createDraft(seed) {
    var id = uid('D');
    var s = flat(seed);
    var d = {
      id: id, seed: s, title: s.length > 26 ? (s.slice(0, 26) + '…') : s,
      rootId: '', nodes: [], edges: [], pruned: [], status: '草稿', updatedAt: nowISO()
    };
    var root = { id: uid('r'), kind: 'root', title: s || '（未命名的缘起）', summary: '先核对事实与范围', detail: '缘起：' + (s || '（空）') + '。先明确现象、影响范围与时间窗，再往下拆。', refs: [], status: '草稿' };
    d.rootId = root.id; d.nodes.push(root);
    ST.drafts[id] = d; ST.order.unshift(id); ST.active = id;
    uiOf(id);
    sortOrder();
    return d;
  }
  function deleteDraft(id) { delete ST.drafts[id]; ST.order = ST.order.filter(function (x) { return x !== id; }); delete ST.ui[id]; if (ST.active === id) ST.active = ST.order[0] || ''; }
  function recent(n) { sortOrder(); return ST.order.slice(0, n === undefined ? 3 : n).map(function (id) { return ST.drafts[id]; }).filter(Boolean); }

  /* ---------- 图投影：有效节点 / 计数 ---------- */
  function indexOf(draft) {
    var byId = {}, kids = {}, parents = {};
    arr(draft.nodes).forEach(function (n) { byId[n.id] = n; });
    arr(draft.edges).forEach(function (e) {
      if (e.kind === 'branch') { (kids[e.from] = kids[e.from] || []).push(e.to); if (!parents[e.to]) parents[e.to] = e.from; }
    });
    return { byId: byId, kids: kids, parents: parents };
  }
  /* 修剪 = 沿主父边整枝排除；返回被排除集合 */
  function excludedSet(draft) {
    var ix = indexOf(draft), ex = {};
    arr(draft.pruned).forEach(function (id) {
      (function walk(x) { if (!x || ex[x]) return; ex[x] = 1; arr(ix.kids[x]).forEach(walk); })(id);
    });
    return ex;
  }
  /* 有效集合：主父路径 + 被保留分支独立引用的共享依据 */
  function effectiveSet(draft) {
    var ix = indexOf(draft), ex = excludedSet(draft), keep = {}, linked = {};
    if (!draft.rootId || !ix.byId[draft.rootId]) return { byId: ix.byId, keep: {}, linked: {}, excluded: ex, kids: ix.kids, parents: ix.parents };
    keep[draft.rootId] = 1;
    (function walk(id) { arr(ix.kids[id]).forEach(function (c) { if (ex[c] || keep[c]) return; keep[c] = 1; walk(c); }); })(draft.rootId);
    /* 非 branch 边：被保留节点引用、且不在被排除集合中的节点 → 有效共享依据（无独立主父） */
    arr(draft.edges).forEach(function (e) {
      if (e.kind === 'branch') return;
      if (!keep[e.from]) return;
      if (ex[e.to] || keep[e.to]) return;
      linked[e.to] = 1; keep[e.to] = 1;
    });
    Object.keys(linked).forEach(function (id) { if (!ix.parents[id]) { /* 无主父 → 树中按有效引用轻量展示 */ } });
    return { byId: ix.byId, keep: keep, linked: linked, excluded: ex, kids: ix.kids, parents: ix.parents };
  }
  function countsOf(draft) {
    if (!draft) return { count: 0, branchCount: 0, conflictCount: 0, prunedCount: 0, hiddenCount: 0 };
    var ef = effectiveSet(draft), count = 0, branch = 0, conflict = 0, pruned = 0;
    Object.keys(ef.keep).forEach(function (id) {
      if (id === draft.rootId) return;
      var n = ef.byId[id]; if (!n) return;
      count++;
      if (n.kind === 'path') branch++;
    });
    arr(draft.edges).forEach(function (e) { if (e.kind === 'conflict' && !e.resolved) conflict++; });
    arr(draft.pruned).forEach(function (id) { if (ef.byId[id]) pruned++; });
    var ui = uiOf(draft.id), hidden = 0;
    arr(ui.folded).forEach(function (id) { (function walk(x) { arr(ef.kids[x]).forEach(function (c) { if (ef.keep[c]) { hidden++; walk(c); } }); })(id); });
    return { count: count, branchCount: branch, conflictCount: conflict, prunedCount: pruned, hiddenCount: hidden };
  }
  function ancestorsOf(draft, id) {
    var ix = indexOf(draft), out = [], seen = {}, cur = id;
    while (cur && !seen[cur]) { seen[cur] = 1; out.unshift(cur); cur = ix.parents[cur]; }
    return out;
  }
  function isAncestor(draft, maybeAncestor, id) {
    if (!maybeAncestor || !id) return false;
    return ancestorsOf(draft, id).indexOf(maybeAncestor) >= 0;
  }
  function traceText(draft, id) {
    var ids = ancestorsOf(draft, id), ix = indexOf(draft);
    return ids.map(function (x, i) { return (i + 1) + '. ' + ((ix.byId[x] || {}).title || x); }).join(' → ');
  }
  /* ---------- 菜单：按开工时 index.html 的 view + tab 派生（不按汉字猜路由） ---------- */
  /* 安全校验：门户抽屉直达只允许同源目录下的裸文件名 *.html，禁止 / \ : .. // 与 javascript: */
  function safeRelPage(p) {
    if (typeof p !== 'string' || !p) return '';
    if (/^https?:\/\//i.test(p) || p.indexOf('//') === 0) return '';
    if (/[:\\/]/.test(p) || p.indexOf('..') >= 0 || /javascript:/i.test(p)) return '';
    if (!/\.html?$/i.test(p)) return '';
    return p;
  }
  function navItemsOf(scope) {
    var out = [];
    U.$$('.nav-item', scope).forEach(function (n) {
      if (!n.dataset) return;
      var lb = U.$('.nav-label', n);
      var label = flat(lb ? lb.textContent : (n.dataset.view || n.dataset.page || ''));
      if (n.dataset.view) {
        out.push({ view: n.dataset.view, tab: n.dataset.tab || '', label: label });
      } else if (n.dataset.page) {
        out.push({ page: n.dataset.page, label: label });
      }
    });
    return out;
  }
  function buildMenu() {
    var host = U.$('#navItems');
    var solo = [], groups = [];
    if (host) {
      U.$$(':scope > .nav-item', host).forEach(function (n) {
        if (!n.dataset) return;
        var lb = U.$('.nav-label', n);
        var label = flat(lb ? lb.textContent : (n.dataset.view || n.dataset.page || ''));
        if (n.dataset.view) solo.push({ view: n.dataset.view, tab: n.dataset.tab || '', label: label });
        else if (n.dataset.page) solo.push({ page: n.dataset.page, label: label });
      });
      U.$$('.nav-group', host).forEach(function (g) {
        var gname = U.$('.nav-gname', g);
        var gb = U.$('.nav-gbody', g);
        var its = gb ? navItemsOf(gb) : [];
        if (its.length) groups.push({ name: flat(gname ? gname.textContent : ''), items: its });
      });
    }
    /* 共策台分组：仅保留门户首页 ai；strategylab/aihist 为旧演示/历史问答 legacy 入口，
       已统一到桥独立页（数据接入页.html / 策略共建页.html），不再在门户菜单重复暴露旧版入口。 */
    var head = { name: '共策台', items: [
      { view: 'ai', tab: '', label: '共策台（原 AI 辅助分析决策）' }
    ] };
    if (!groups.length) {
      groups = [
        { name: '业务建模', items: [{ page: '数据接入页.html', label: '数据接入' }, { view: 'bizobj', tab: 'types', label: '业务对象管理' }, { view: 'bizmetric', tab: 'catalog', label: '业务指标管理' }, { view: 'bizmodel', tab: 'catalog', label: '业务模型管理' }] },
        { name: '三引擎（严格递进）', items: [{ view: 'dataengine', tab: 'tasks', label: '数据引擎 · 任务中心' }, { view: 'metricengine', tab: 'catalog', label: '指标引擎' }, { view: 'kgengine', tab: 'prep', label: '知识图谱引擎' }] },
        { name: '业务画像', items: [{ view: 'profile', tab: 'sku', label: 'SKU 画像' }, { view: 'profile', tab: 'mat', label: '材料画像' }, { view: 'profile', tab: 'sup', label: '供应商画像' }] },
        { name: '分析与策略', items: [{ view: 'analytics', tab: 'catalog', label: '分析模型' }, { page: '策略共建页.html', label: '策略共建' }, { view: 'strategya', tab: 'assets', label: '策略资产' }, { view: 'strategyverify', tab: '', label: '策略验证与优化' }] },
        { name: '经营看板', items: [{ view: 'dashboard', tab: '', label: '采购经营看板' }] }
      ];
    }
    var out = [head].concat(groups);
    /* 原菜单里若有未登记的 solo 直达入口（除 ai 外），保留为独立轻入口 */
    solo.forEach(function (s) {
      if (s.view === 'ai') return;
      out.push({ name: '原入口', items: [s] });
    });
    return out;
  }

  /* ---------- 证据源：已有指标 / 业务关系 / 规则 / 历史策略 ---------- */
  function metricsList() {
    try { var m = global.ENG && global.ENG.metrics; var v = typeof m === 'function' ? m() : m; return arr(v); } catch (e) { return []; }
  }
  function relDefsList() { try { return arr(global.ENG && global.ENG.relDefs ? global.ENG.relDefs() : []); } catch (e) { return []; } }
  /* 规则库：strategy-lab 的阈值规则是对象（键 → 阈值），按条列出以便挂载依据 */
  function rulesList() {
    try {
      var R = global.SLAB && global.SLAB.RULES;
      if (R && typeof R === 'object') return Object.keys(R).map(function (k) { return { id: 'RULE-' + k, name: k, title: k, version: 'v1' }; });
    } catch (e) { }
    return [];
  }
  function assetsList() { try { return arr(global.SLAB && global.SLAB.assets ? global.SLAB.assets() : []); } catch (e) { return []; } }
  /* 依据 = 可定位的既有资产（带版本 / 视图定位） */
  function evidencePool() {
    if (evidencePool._c && evidencePool._t && Date.now() - evidencePool._t < 3000) return evidencePool._c;
    var out = [];
    metricsList().slice(0, 40).forEach(function (x) {
      var id = x.id || x.code || ''; if (!id) return;
      out.push({ id: id, version: x.version || x.ver || 'v1', title: x.name || x.label || id, kind: 'metric', view: 'bizmetric', tab: 'catalog', state: x.state || x.status || '' });
    });
    relDefsList().slice(0, 30).forEach(function (x) {
      var id = x.id || x.code || ''; if (!id) return;
      out.push({ id: id, version: x.version || 'v1', title: x.name || x.label || id, kind: 'relation', view: 'bizobj', tab: 'types', state: x.status || '' });
    });
    rulesList().slice(0, 30).forEach(function (x, i) {
      var id = x.id || ('R' + (i + 1));
      out.push({ id: id, version: x.version || 'v1', title: x.name || x.title || x.desc || id, kind: 'rule', view: 'slab', tab: '', state: '' });
    });
    assetsList().slice(0, 20).forEach(function (x) {
      var id = x.id || x.code || '';
      if (!id) return;
      out.push({ id: id, version: x.version || 'V1', title: x.name || id, kind: 'asset', view: 'strategya', tab: 'assets', state: x.status || '' });
    });
    evidencePool._c = out; evidencePool._t = Date.now();
    return out;
  }
  /* 文本相关性：至少 3 字连续重合才算命中（避免 2 字偶然相同当依据） */
  function related(text, title) {
    var t = flat(title), x = flat(text);
    if (!t || !x) return false;
    if (x.indexOf(t) >= 0 || t.indexOf(x) >= 0) return true;
    for (var n = Math.min(6, Math.max(3, Math.min(t.length, x.length))); n >= 3; n--) {
      for (var i = 0; i + n <= t.length; i++) { if (x.indexOf(t.slice(i, i + n)) >= 0) return true; }
    }
    return false;
  }
  /* 与文本相关的依据：按主题词命中的证据，无命中则不给（不臆造依据） */
  function matchEvidence(text, limit) {
    var pool = evidencePool(); if (!pool.length) return [];
    return pool.filter(function (e) { return related(text, e.title); })
      .slice(0, limit || 3)
      .map(function (e) { return { id: e.id, version: e.version, title: e.title, state: e.state, ready: e.ready !== false }; });
  }
  /* 依据是否仍可用：未就绪的指标 / 不存在的对象，都要如实标出 */
  function readyOf(ref) {
    if (!ref) return { ready: true, reason: '' };
    try {
      if (/^MET-/.test(ref.id) && global.ENG && global.ENG.metricReady && !global.ENG.metricReady(ref.id)) return { ready: false, reason: '依据「' + ref.title + '」当前未就绪（指标引擎未产出）' };
    } catch (e) { }
    return { ready: true, reason: '' };
  }
  function locateOf(ref) {
    if (!ref) return null;
    var pool = evidencePool();
    var hit = pool.filter(function (x) { return x.id === ref.id; })[0];
    if (!hit) return null;
    return { view: hit.view, tab: hit.tab, id: hit.id, version: ref.version || hit.version };
  }

  /* ---------- 底册：从真实数据派生（区分演示 / 真实 / 未知） ---------- */
  function srcKind() {
    try {
      var ss = global.DS && global.DS.reg ? arr(global.DS.reg.sources()) : [];
      if (!ss.length) return 'unknown';
      return ss.some(function (s) { return s && s.mock; }) ? 'demo' : 'real';
    } catch (e) { return 'unknown'; }
  }
  function ledgerBuild() {
    var items = [], stats = null, tasks = null;
    try { stats = global.DS && global.DS.stats ? global.DS.stats() : null; } catch (e) { stats = null; }
    try { tasks = global.DS && global.DS.task && global.DS.task.all ? global.DS.task.all() : null; } catch (e) { tasks = null; }
    var kind = srcKind();
    var kindText = kind === 'demo' ? '演示数据' : (kind === 'real' ? '本地接入' : '数据未就绪');
    function push(o) { items.push(o); }

    /* 1. 数据 / 对象与关系 */
    var s = stats || {};
    var d1ok = (s.sources || 0) > 0 && (s.objects || 0) > 0;
    var d1bad = (s.parseFail || 0) > 0 || (s.q && s.q.err) > 0;
    push({ group: '数据 / 对象与关系', title: '数据接入 · 业务对象与关系', page: '数据接入页.html',
      state: !s.sources && !s.objects ? '未知' : (d1bad ? '异常' : (d1ok ? '就绪' : '部分就绪')), abnormal: !!d1bad,
      detail: s.sources ? ((s.sourcesOn || 0) + '/' + s.sources + ' 数据源启用 · ' + (s.objectsOn || 0) + '/' + (s.objects || 0) + ' 业务对象 · ' + (s.rels || 0) + ' 条关系 · ' + kindText) : '尚未接入数据源', dataKind: kind });

    /* 2. 数据任务 */
    var tAll = arr(tasks), tRun = tAll.filter(function (t) { return t && (t.status === '运行中' || t.status === 'RUNNING'); }).length;
    var tFail = tAll.filter(function (t) { return t && (t.status === '失败' || t.status === 'FAILED'); }).length;
    push({ group: '数据任务', title: '数据引擎 · 任务中心', view: 'dataengine', tab: 'tasks',
      state: !tAll.length ? '未知' : (tFail ? '异常' : '就绪'), abnormal: !!tFail,
      detail: tAll.length ? (tAll.length + ' 个任务 · 运行 ' + tRun + ' · 失败 ' + tFail) : '还没有数据任务', dataKind: kind });

    /* 3. 指标 */
    var mAll = metricsList();
    var mReady = 0;
    try { mReady = mAll.filter(function (x) { return global.ENG && global.ENG.metricReady ? global.ENG.metricReady(x.id) : false; }).length; } catch (e) { mReady = 0; }
    push({ group: '指标', title: '指标引擎', view: 'metricengine', tab: 'catalog',
      state: !mAll.length ? '未知' : (mReady < mAll.length ? '部分就绪' : '就绪'), abnormal: false,
      detail: mAll.length ? (mAll.length + ' 项指标 · 就绪 ' + mReady + ' · 未就绪 ' + (mAll.length - mReady)) : '还没有指标定义', dataKind: kind });

    /* 4. 图谱 */
    var gv = '';
    try { var vs = arr(global.ENG && global.ENG.graphVersions ? global.ENG.graphVersions() : []); gv = vs.length ? (vs[0] && (vs[0].ver || vs[0].version) || '') : ''; } catch (e) { gv = ''; }
    var gNodes = (s.nodes || 0), gEdges = (s.edges || 0);
    var gPub = s.pubVer && s.pubVer !== '未发布' ? s.pubVer : '';
    push({ group: '图谱', title: '知识图谱引擎', view: 'kgengine', tab: 'prep',
      state: (!gNodes && !gPub) ? '未知' : (gPub ? '就绪' : '部分就绪'), abnormal: false,
      detail: (gPub || gv) ? ('当前版本 ' + (gPub || gv) + ' · 节点 ' + gNodes + ' · 关系 ' + gEdges) : ('尚无已发布图谱 · 草稿节点 ' + gNodes), dataKind: kind });

    /* 5. 分析与策略 */
    var as = assetsList();
    var runOk = 0, runAll = 0;
    try {
      var ks = ['skuABC', 'matABC', 'supABC', 'skuKR', 'matKR', 'supKR'];
      runAll = ks.length;
      runOk = ks.filter(function (k) { return global.ENG && global.ENG.gate && global.ENG.gate(k).ok; }).length;
    } catch (e) { runOk = 0; runAll = 0; }
    push({ group: '分析与策略', title: '分析模型与策略', view: 'analytics', tab: 'catalog',
      state: (!runAll && !as.length) ? '未知' : ((runOk === runAll && runAll) ? '就绪' : '部分受限'), abnormal: false,
      detail: (runAll ? (runOk + '/' + runAll + ' 个可运行单元') : '分析单元未就绪') + ' · 策略资产 ' + as.length + ' 项', dataKind: kind });

    var abnormal = items.filter(function (x) { return x.abnormal; }).length;
    return { abnormalCount: abnormal, source: kind === 'demo' ? '演示数据（未连接真实 SAP）' : (kind === 'real' ? '本机接入' : '状态未知'), items: items, at: nowISO() };
  }

  /* ---------- 生长判定与候选（规则式，先判定、再候选、确认才入图） ---------- */
  function childrenOf(draft, id) {
    var ix = indexOf(draft), out = [];
    arr(ix.kids[id]).forEach(function (c) { if (ix.byId[c]) out.push(ix.byId[c]); });
    return out;
  }
  /* 缺什么最要紧：一次只提一个最缺维度 */
  function verdictFor(draft, id, extraText) {
    var n = (indexOf(draft).byId[id]) || null;
    if (!n) return { allow: false, reason: '找不到该节点，请重新选择', kind: '', suggestion: '', source: '规则建议' };
    var kids = childrenOf(draft, id);
    var has = {};
    kids.forEach(function (k) { has[k.kind] = (has[k.kind] || 0) + 1; });
    var ev = matchEvidence(n.title + ' ' + (n.summary || '') + ' ' + (extraText || ''), 3);
    var src = ev.length ? '依据来自已有指标 / 关系 / 规则 / 历史策略' : '规则建议';
    if (n.kind === 'root' || n.kind === 'question') {
      if ((has.path || 0) < 3) return { allow: true, reason: '还缺可执行的策略路径（先把可选项摊开，最多 3 条主枝）', kind: 'path', suggestion: '把可行的方向拆成 1–3 条候选路径', source: src, refs: ev };
      if (!has.goal) return { allow: true, reason: '缺一个可确认的目标（用于判断这几条路径是否值得试）', kind: 'goal', suggestion: '补一个能被观测的目标', source: src, refs: ev };
      return { allow: false, reason: '这一层已经有路径与目标；先选定要试的方向，再往下补考量', kind: '', suggestion: '', source: src, refs: ev };
    }
    if (n.kind === 'path') {
      if (!has.premise) return { allow: true, reason: '缺前提/考量（这条路依赖什么）', kind: 'premise', suggestion: '补一条必须成立的前提', source: src, refs: ev };
      if (!has.risk) return { allow: true, reason: '缺代价/风险（试错的成本是什么）', kind: 'risk', suggestion: '补一条主要代价或风险', source: src, refs: ev };
      if (!has.step) return { allow: true, reason: '缺一个可试的小步（先小范围验证）', kind: 'step', suggestion: '补一个一周内能试的小步', source: src, refs: ev };
      return { allow: false, reason: '这条路已有前提、风险与小步；建议停止扩张，去做验证或补停止条件', kind: '', suggestion: '', source: src, refs: ev };
    }
    if (n.kind === 'premise' || n.kind === 'risk' || n.kind === 'constraint') {
      if (!has.step && !(kids.length >= 1)) return { allow: true, reason: '缺验证方式或停止条件（先想清楚怎么验证、什么时候停）', kind: 'step', suggestion: '补一个验证方式或停止条件', source: src, refs: ev };
      return { allow: false, reason: '已有下一层；风险与考量优先补验证或停止条件，不建议继续扩张', kind: '', suggestion: '', source: src, refs: ev };
    }
    if (n.kind === 'step' || n.kind === 'action') {
      if (extraText) return { allow: true, reason: '你补充了新情况：可破例补一条约束或待确认前提', kind: 'constraint', suggestion: '把新情况写成一条可核对的约束', source: '人工输入', refs: ev };
      return { allow: false, reason: '可试小步默认不再往下长（避免变成任务拆解）；只允许补验收或停止条件', kind: '', suggestion: '', source: src, refs: ev };
    }
    if (n.kind === 'goal') return { allow: false, reason: '目标节点不再展开；回到路径层补考量与小步', kind: '', suggestion: '', source: src, refs: ev };
    return { allow: true, reason: '缺一条下游说明（补什么最影响判断）', kind: 'premise', suggestion: '补一条最缺的考量', source: src, refs: ev };
  }
  function candidateFor(draft, id, kind, text, extraText) {
    var n = (indexOf(draft).byId[id]) || null;
    var v = verdictFor(draft, id, extraText);
    var k = kind || v.kind || 'premise';
    var base = n ? (n.title || '缘起') : '缘起';
    var t = flat(extraText);
    var titles = { path: '换一条更轻的路', goal: '先把目标定成可观测的', premise: '这条路的硬前提', risk: '试错的代价', step: '先试一个小步', constraint: '补充约束', action: '监控与行动' };
    var title = t ? (t.length > 20 ? (t.slice(0, 20) + '…') : t) : ((titles[k] || '待确认节点') + '（' + base.slice(0, 10) + '）');
    /* 摘要用用户原话（长句时补全被标题截断的部分）；短句不再重复一遍；没有原话时才用规则建议并标待确认 */
    var summary = t ? (t.length > 20 ? t : '') : (kindInfo(k).label + '：' + (v.suggestion || '待确认'));
    return {
      id: uid('P'), kind: k, title: title, summary: summary,
      detail: '围绕「' + base + '」：' + (v.reason || '') + '；' + (v.suggestion || '') + (t ? '。用户补充：' + t : '') + '。依据不足处标待确认。',
      refs: v.refs || [], status: (v.refs && v.refs.length) ? '待确认' : '草稿'
    };
  }

  /* ---------- 定版：按保留子图生成大纲与手札 ---------- */
  function outlineOf(draft) {
    var ef = effectiveSet(draft), out = [];
    function walk(id, depth) {
      if (!ef.keep[id]) return;
      var n = ef.byId[id]; if (!n) return;
      out.push({ id: id, depth: depth, title: n.title, kind: n.kind, kindLabel: kindInfo(n.kind).label, status: n.status || '草稿' });
      arr(ef.kids[id]).forEach(function (c) { walk(c, depth + 1); });
    }
    if (draft.rootId) walk(draft.rootId, 0);
    /* 无主父的共享依据按有效引用附在末尾 */
    Object.keys(ef.linked).forEach(function (id) { if (!ef.parents[id]) { var n = ef.byId[id]; if (n) out.push({ id: id, depth: 1, title: n.title, kind: n.kind, kindLabel: kindInfo(n.kind).label, status: n.status || '草稿', linked: true }); } });
    return out;
  }
  function issuesOf(draft) {
    var out = [], ef = effectiveSet(draft), ix = indexOf(draft);
    Object.keys(ef.keep).forEach(function (id) {
      var n = ef.byId[id]; if (!n || id === draft.rootId) return;
      if (n.status === '待确认' || (n.refs || []).some(function (r) { return r.state === '待确认'; })) {
        out.push({ nodeId: id, message: '依据待核对：' + (n.title || id), blocking: false });
      }
    });
    arr(draft.edges).forEach(function (e) {
      if (e.kind === 'conflict' && !e.resolved && ef.keep[e.from] && ef.keep[e.to]) {
        var a = ix.byId[e.from] || {}, b = ix.byId[e.to] || {};
        out.push({ nodeId: e.to, edgeId: e.id, message: '冲突未处置：' + (a.title || e.from) + ' ↔ ' + (b.title || e.to), blocking: false });
      }
    });
    return out;
  }
  function handbookOf(draft) {
    var ef = effectiveSet(draft), steps = [], obs = [], stop = [], refs = [];
    Object.keys(ef.keep).forEach(function (id) {
      var n = ef.byId[id]; if (!n) return;
      if (n.kind === 'step' || n.kind === 'action') steps.push(n.title);
      if (n.kind === 'risk') stop.push('出现「' + n.title + '」即停');
      (n.refs || []).forEach(function (r) { if (!refs.some(function (x) { return x.id === r.id; })) refs.push({ id: r.id, version: r.version, title: r.title }); });
      /* 观察项只写有依据的（小步确有可定位依据）；没有依据就不写默认口径，避免把占位期限当业务事实 */
      if ((n.kind === 'step' || n.kind === 'action') && arr(n.refs).length) {
        arr(n.refs).forEach(function (r) { obs.push('观察「' + (r.title || r.id) + '」'); });
      }
    });
    return { primary: steps[0] || '', alternatives: steps.slice(1), observe: obs.slice(0, 5), stop: stop, refs: refs };
  }
  /* ---------- 快照装配 ---------- */
  /* ---------------- 策略文案（24B 的 CouncilDoc）：docInput / docState / 双版冻结 ---------------- */
  /* 文案输入只含 23 当前保留子图（可达共享依据在内），折叠不影响集合，已剪路径只进 ignored 附录 */
  function docNodesOf(d) {
    var ef = effectiveSet(d), out = [];
    Object.keys(ef.keep).forEach(function (id) {
      var n = ef.byId[id]; if (!n) return;
      out.push({ id: n.id, kind: n.kind, title: n.title || '', summary: n.summary || '', detail: n.detail || '',
        status: n.status || '', refs: arr(n.refs).map(function (r) { return { id: r.id, version: r.version || '', title: r.title || '', state: r.state || '' }; }),
        root: n.id === d.rootId });
    });
    return out;
  }
  function docEdgesOf(d) {
    var ef = effectiveSet(d), out = [];
    arr(d.edges).forEach(function (e) {
      if (!e || !ef.byId[e.from] || !ef.byId[e.to]) return;
      if (!ef.keep[e.from] || !ef.keep[e.to]) return;
      out.push({ id: e.id, from: e.from, to: e.to, kind: e.kind, resolved: !!e.resolved, reason: e.reason || '', note: e.note || '' });
    });
    return out;
  }
  function ignoredOf(d) {
    var ix = indexOf(d), out = [];
    arr(d.pruned).forEach(function (id) {
      var n = ix.byId[id]; if (!n) return;
      out.push({ id: id, title: n.title || id, path: traceText(d, id), reason: '已修剪该枝（不进入正式结论）' });
    });
    return out;
  }
  /* graphKey 只随业务变化（有效节点内容 / 边与冲突处置 / 引用版本 / 剪枝记录），与视图状态和 revision 无关 */
  function graphKeyOf(d) {
    if (!d) return '';
    var parts = ['g1', d.rootId || '', flat(d.seed || ''), flat(d.title || '')];
    docNodesOf(d).forEach(function (n) {
      parts.push([n.id, n.kind, n.title, n.summary, n.status, arr(n.refs).map(function (r) { return r.id + '@' + r.version; }).join('+')].join(':'));
    });
    docEdgesOf(d).forEach(function (e) { parts.push([e.id, e.from, e.to, e.kind, e.resolved ? 'R' : '-', e.reason].join(':')); });
    ignoredOf(d).forEach(function (x) { parts.push('X' + x.id + ':' + x.title); });
    return parts.join('|');
  }
  function docInputOf(d) {
    if (!d) return null;
    var hb = handbookOf(d);
    return { draftId: d.id, graphKey: graphKeyOf(d), rootId: d.rootId, title: d.title || '', seed: d.seed || '',
      nodes: docNodesOf(d), edges: docEdgesOf(d), ignored: ignoredOf(d),
      refs: arr(hb.refs).slice(), handbook: hb, issues: issuesOf(d) };
  }
  /* 业务变化才检查文案；有未决修订时不静默覆盖（交给用户选择 keep / regenerate） */
  function syncDocState(d, choice) {
    if (!d) return null;
    var D = global.CouncilDoc;
    var input = docInputOf(d);
    var prev = d.doc || null;
    if (!D || typeof D.reconcile !== 'function') return prev;
    if (choice === undefined && prev && flat(prev.graphKey) === flat(input.graphKey)) return prev;
    var next = null;
    try { next = D.reconcile(input, prev, choice === undefined ? 'auto' : choice); } catch (e) { next = null; }
    if (next) d.doc = next;
    return d.doc;
  }
  /* 业务变了才检查文案：只对已打开过文案的草稿生效，未打开不凭空生成 */
  function syncDocIfOpen(d) { if (d && d.doc) syncDocState(d, 'auto'); }
  function docBlocksOf(d, format) {
    var doc = d && d.doc, doc2 = doc && doc[format === 'brief' ? 'brief' : 'full'];
    var secs = (doc2 && doc2.sections) || [], out = [];
    secs.forEach(function (s) { arr(s.blocks).forEach(function (b) { out.push(b); }); });
    return out;
  }
  function manualMarksOf(doc) {
    var out = [];
    ['full', 'brief'].forEach(function (f) {
      var v = doc && doc[f]; if (!v) return;
      arr(v.sections).forEach(function (s) { arr(s.blocks).forEach(function (b) { if (b && b.manual) out.push({ format: f, sectionId: s.id, blockId: b.id, text: b.text || '' }); }); });
    });
    return out;
  }
  /* 切换 / 定版前先等文案把当前输入提交完（避免丢字与循环提交） */
  function withDocFlush(fn) {
    var p;
    try { p = (SCENE && typeof SCENE.flushDoc === 'function') ? Promise.resolve(SCENE.flushDoc()) : Promise.resolve(true); }
    catch (e) { p = Promise.resolve(false); }
    return p.then(function () { return fn(); }, function () { return fn(); });
  }
  /* ---------- 快照装配 ---------- */
  function summaryOf(d) {
    var c = countsOf(d);
    return c.branchCount ? ('已长出 ' + c.branchCount + ' 条主枝' + (c.conflictCount ? ' · ' + c.conflictCount + ' 处冲突' : '')) : '刚冒出新芽';
  }
  function rev() {
    var d = ST.active ? draftOf(ST.active) : null;
    var s = d ? JSON.stringify([d.nodes.length, d.edges.length, d.pruned, d.updatedAt, d.rootId]) : 'none';
    var h = 0; for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; }
    return 'r' + (h >>> 0).toString(36);
  }
  function domainName() {
    try {
      var o = global.SLAB && global.SLAB.state && global.SLAB.state.domain;
      if (o && global.SLAB.domainName) return global.SLAB.domainName(o);
    } catch (e) { }
    return '采购域本体';
  }
  function userLabel() { return ''; }
  function panelDataOf(ui, d) {
    if (!ui.panel) return null;
    if (ui.panel === 'grow') {
      var nid = ui.growNodeId || ui.selected || '';
      var v = d ? verdictFor(d, nid, ui.growText || '') : null;
      /* 面板数据按面板名分组：组件只读当前面板那一份 */
      return { grow: { nodeId: nid, verdict: v, candidate: ui.candidate || null, text: ui.growText || '' } };
    }
    if (ui.panel === 'final') {
      if (!d) return null;
      return { final: { previewId: ui.previewId || '', outline: outlineOf(d), handbook: handbookOf(d), issues: issuesOf(d) } };
    }
    if (ui.panel === 'done') return { done: { versionId: ui.doneVersion || d.version || '', title: d ? d.title : '' } };
    if (ui.panel === 'settings') {
      return { settings: { items: [
        { label: '语言服务', value: '未接通（规则式判定 + 人工输入）' },
        { label: '本地存储', value: '浏览器本地（psp_council）' },
        { label: '草稿数', value: String(ST.order.length) },
        { label: '数据底座', value: (global.DS && global.DS.ready && global.DS.ready()) ? '已加载' : '未就绪' }
      ] } };
    }
    if (ui.panel === 'ledger') return { ledger: { items: ledgerBuild().items, source: ledgerBuild().source, abnormalCount: ledgerBuild().abnormalCount } };
    return null;
  }
  function snapshot(page) {
    load();
    page = page || (U.state.view === 'ai' ? 'home' : 'work');
    var d = ST.active ? draftOf(ST.active) : null;
    var ui = d ? uiOf(d.id) : { mode: 'tree', timeline: true, selected: '', folded: [], highlight: '', panel: '', previewId: '', candidate: null, seedText: '' };
    return {
      revision: rev(), page: page, domain: domainName(), space: '本机空间', user: userLabel(),
      menu: buildMenu(), capabilities: { ai: false },
      panel: ui.panel || '', panelData: panelDataOf(ui, d),
      ledger: ledgerBuild(),
      drafts: recent(3).map(function (x) {
        var c = countsOf(x);
        return { id: x.id, title: x.title, seed: x.seed, summary: summaryOf(x), status: x.status || '草稿', updatedAt: x.updatedAt,
          branchCount: c.branchCount, count: c.count, conflictCount: c.conflictCount, stage: c.count ? '推演中' : '刚起手' };
      }),
      draft: d ? clone({ id: d.id, seed: d.seed, title: d.title, rootId: d.rootId, nodes: d.nodes, edges: d.edges, pruned: d.pruned, updatedAt: d.updatedAt }) : null,
      ui: { mode: ui.mode, timeline: !!ui.timeline, selected: ui.selected || '', folded: arr(ui.folded).slice(), highlight: ui.highlight || '' },
      /* 第三视图（策略文案）：只读输入 + 写入归到具体草稿的状态；未打开过文案时 docState 为空 */
      docInput: d ? docInputOf(d) : null,
      docState: (d && d.doc) ? clone(d.doc) : null,
      docJumpMode: (ST.jump && d && ST.jump.draftId === d.id) ? (ST.jump.mode || 'tree') : '',
      history: arr(ST.order).slice(3).map(function (id) { var x = ST.drafts[id]; if (!x) return null; var c = countsOf(x); return { id: id, title: x.title, updatedAt: x.updatedAt, count: c.count }; }).filter(Boolean).slice(0, 20)
    };
  }

  /* ---------- 挂载与页面切换 ---------- */
  var PORTAL = null, SCENE = null, MOUNTED = '';
  function host() { return U.$('#councilHost'); }
  function mountPortal() {
    if (PORTAL) return PORTAL;
    var h = host(); if (!h) return null;
    if (!global.CouncilPortal || !global.CouncilPortal.mount) return null;
    h.innerHTML = '';
    try {
      PORTAL = global.CouncilPortal.mount(h, snapshot('home'), { send: send, toast: function (m) { if (m) U.toast(m); } });
    } catch (e) { PORTAL = null; console.error('[共策台] 门户挂载失败', e); }
    return PORTAL;
  }
  function mountScene() {
    if (SCENE) return SCENE;
    if (!PORTAL) return null;
    var sh = PORTAL.sceneHost; if (!sh) return null;
    if (!global.CouncilScene || !global.CouncilScene.mount) return null;
    try { SCENE = global.CouncilScene.mount(sh, snapshot('work'), { send: send, toast: function (m) { if (m) U.toast(m); } }); }
    catch (e) { SCENE = null; console.error('[共策台] 工作区挂载失败', e); }
    return SCENE;
  }
  function unmountScene() {
    /* 离开推演前先把文案里未提交的编辑交还（C 的 destroy 内部也会先 flush；这里显式再来一次） */
    if (SCENE && typeof SCENE.flushDoc === 'function') { try { SCENE.flushDoc(); } catch (e) { } }
    if (SCENE && SCENE.destroy) { try { SCENE.destroy(); } catch (e) { } }
    SCENE = null;
  }
  function updateAll() {
    if (!PORTAL || MOUNTED !== curPage()) return;
    var snap = snapshot(MOUNTED);
    try { if (PORTAL.update) PORTAL.update(snap); } catch (e) { console.error('[共策台] 门户更新失败', e); }
    if (SCENE && SCENE.update) { try { SCENE.update(snap); } catch (e) { console.error('[共策台] 工作区更新失败', e); } }
    /* 来源定位请求是一次性的：交给场景实例后清掉，避免每次重绘都重复滚动与高亮 */
    ST.jump = null;
  }
  function curPage() { return U.state.view === 'ai' ? 'home' : 'work'; }
  function isPortalView() { return U.state.view === 'ai' || U.state.view === 'strategylab'; }
  function showPortal() {
    load();
    var h = host();
    if (!h) return;
    var page = curPage();
    var inst = mountPortal();
    if (!inst) { document.body.classList.remove('cp23-on'); if (h) h.hidden = true; return; }
    document.body.classList.add('cp23-on');
    h.hidden = false;
    MOUNTED = page;
    if (page === 'work') mountScene(); else unmountScene();
    updateAll();
  }
  function hidePortal() {
    unmountScene();
    var h = host(); if (h) h.hidden = true;
    if (document.body) document.body.classList.remove('cp23-on');
    MOUNTED = '';
  }
  function refresh() { if (isPortalView()) showPortal(); }

  /* ---------- 草图操作（全部经 commit，失败回滚且不报成功） ---------- */
  function nodeById(d, id) { return d ? (indexOf(d).byId[id] || null) : null; }
  function addNode(d, node, parentId, edgeKind) {
    d.nodes.push(node);
    if (parentId) d.edges.push({ id: uid('L'), from: parentId, to: node.id, kind: edgeKind || 'branch', resolved: false });
    touch(d);
  }
  function freezePreview(ui, d) {
    var pid = ui.previewId || uid('F');
    ui.previewId = pid;
    return pid;
  }
  function freezeVersion(d, ui) {
    var n = (d.versions || []).length + 1;
    var ver = d.id + '-V' + n + '.0';
    /* 即使从未打开过文案，也在定版时用同一生成逻辑产出双版并一并冻结 */
    syncDocState(d, d.doc ? 'auto' : 'regenerate');
    var doc = d.doc || null;
    var docFreeze = doc ? {
      draftId: d.id, graphKey: doc.graphKey, format: doc.format || 'full',
      full: clone(doc.full), brief: clone(doc.brief),
      manual: manualMarksOf(doc), detached: clone(arr(doc.detached)),
      refs: arr(handbookOf(d).refs).slice(),
      sourceVersions: arr(handbookOf(d).refs).map(function (r) { return { id: r.id, version: r.version, title: r.title }; }),
      graphVersion: graphKeyOf(d), at: nowISO()
    } : null;
    d.versions = d.versions || [];
    d.versions.push({
      version: ver, at: nowISO(), title: d.title, rootId: d.rootId,
      outline: outlineOf(d), handbook: handbookOf(d), issues: issuesOf(d),
      nodes: clone(d.nodes), edges: clone(d.edges), pruned: arr(d.pruned).slice(),
      refs: (handbookOf(d).refs || []).slice(),
      doc: docFreeze, ignored: ignoredOf(d)
    });
    doc = null;
    d.version = ver; d.status = '已定版';
    ui.doneVersion = ver; ui.previewId = ''; ui.panel = 'done';
    return ver;
  }

  /* ---------- actions ---------- */
  function send(action) {
    action = action || {};
    var type = action.type;
    load();
    function ok(message) { refresh(); return Promise.resolve({ ok: true, message: message || '', snapshot: snapshot(MOUNTED || curPage()) }); }
    function no(message) { refresh(); return Promise.resolve({ ok: false, message: message || '未执行', snapshot: snapshot(MOUNTED || curPage()) }); }
    try {
      var d = ST.active ? draftOf(ST.active) : null;
      var ui = d ? uiOf(d.id) : null;

      if (type === 'start') {
        var text = flat(action.text);
        if (!text) return no('先在输入框写下半句话');
        var r0 = commit(function () { var nd = createDraft(text); return { ok: true, id: nd.id }; });
        if (r0.err) return no(r0.err);
        U.go('strategylab', {});
        return ok('已起手：' + text.slice(0, 22));
      }
      if (type === 'resume') {
        var rid = action.draftId || '';
        if (!draftOf(rid)) return no('草稿不存在（可能已被删除）');
        var r1 = commit(function () { ST.active = rid; touch(ST.drafts[rid]); });
        if (r1.err) return no(r1.err);
        U.go('strategylab', {});
        return ok('已恢复草稿：' + (draftOf(rid).title || rid));
      }
      if (type === 'home') { U.go('ai', {}); return Promise.resolve({ ok: true, message: '', snapshot: snapshot('home') }); }
      if (type === 'page') {
        var pg = safeRelPage(action.page);
        if (!pg) return no('入口不存在：' + (action.page || '（空）'));
        return Promise.resolve({ ok: true, message: '', page: pg, snapshot: snapshot('home') });
      }
      if (type === 'navigate') {
        var v = action.view, tb = action.tab;
        if (!v || !U.viewDef(v)) return no('入口不存在：' + (v || '（空）'));
        U.go(v, tb ? { tab: tb } : {});
        return Promise.resolve({ ok: true, message: '', snapshot: snapshot('home') });
      }
      if (!d) {
        if (type === 'panel') { return ok(''); }
        return no('还没有草稿：先写下半句话再推演');
      }
      if (type === 'panel') {
        var nm = action.name || '';
        var r2 = commit(function () {
          ui.panel = nm;
          if (nm === 'grow') { ui.growNodeId = action.nodeId || ui.selected || ''; ui.growText = ''; ui.candidate = null; }
          if (nm === 'final') freezePreview(ui, d);
          if (nm !== 'done') { /* 其它面板不改业务状态 */ }
        });
        if (r2.err) return no(r2.err);
        return ok('');
      }
      if (type === 'mode' || type === 'timeline' || type === 'select' || type === 'highlight' || type === 'fold' || type === 'focusTree') {
        var r3 = commit(function () {
          if (type === 'mode') {
            ui.mode = action.mode === 'net' ? 'net' : (action.mode === 'doc' ? 'doc' : 'tree');
            /* 首次进入文案：由宿主用同一生成逻辑产出双版并归属到本草稿 */
            if (ui.mode === 'doc') syncDocState(d, d.doc ? 'auto' : 'regenerate');
          }
          if (type === 'timeline') ui.timeline = action.on === undefined ? !ui.timeline : !!action.on;
          if (type === 'select') ui.selected = action.nodeId || '';
          if (type === 'highlight') ui.highlight = action.kind || '';
          if (type === 'fold') {
            var id0 = action.nodeId || ''; var i = arr(ui.folded).indexOf(id0);
            if (i >= 0) ui.folded.splice(i, 1); else if (id0) ui.folded.push(id0);
          }
          if (type === 'focusTree') {
            ui.mode = 'tree'; ui.selected = action.nodeId || '';
            var anc = ancestorsOf(d, action.nodeId); var f = arr(ui.folded).filter(function (x) { return anc.indexOf(x) < 0; });
            ui.folded = f;
          }
        });
        if (r3.err) return no(r3.err);
        return ok('');
      }
      /* 策略文案：写入归到本草稿，页面只发动作 */
      if (type === 'docFormat' || type === 'docEdit' || type === 'docSync' || type === 'docJump') {
        var rDoc = commit(function () {
          if (type === 'docFormat') {
            syncDocState(d, d.doc ? 'auto' : 'regenerate');
            if (d.doc) d.doc.format = (action.format === 'brief' ? 'brief' : 'full');
            return { ok: true };
          }
          if (type === 'docEdit') {
            if (!d.doc) syncDocState(d, 'regenerate');
            var fmtE = action.format === 'brief' ? 'brief' : 'full';
            var listE = docBlocksOf(d, fmtE), blkE = null;
            for (var iE = 0; iE < listE.length; iE++) { if (listE[iE].id === action.blockId) { blkE = listE[iE]; break; } }
            if (!blkE) return { err: '找不到该段落（文案可能已更新）：未写入，请刷新后重试' };
            blkE.text = String(action.text === undefined ? blkE.text : action.text);
            blkE.manual = true;
            return { ok: true };
          }
          if (type === 'docSync') {
            var chS = action.choice === 'keep' ? 'keep' : (action.choice === 'regenerate' ? 'regenerate' : 'auto');
            syncDocState(d, chS);
            return { ok: true };
          }
          /* docJump：只校验归属与保留集合，不写业务内容、不创建节点；网独有节点由场景切到网 */
          var nidJ = action.nodeId || '', eidJ = action.edgeId || '';
          var efJ = effectiveSet(d);
          if (!nidJ || !efJ.keep[nidJ]) return { err: '找不到来源：该节点已不在当前保留子图中（不创建新节点）' };
          var mmJ = action.mode === 'net' ? 'net' : 'tree';
          ui.mode = mmJ; ui.selected = nidJ;
          if (mmJ === 'tree') { var ancJ = ancestorsOf(d, nidJ); ui.folded = arr(ui.folded).filter(function (x) { return ancJ.indexOf(x) < 0; }); }
          ST.jump = { draftId: d.id, nodeId: nidJ, edgeId: eidJ, mode: mmJ };
          return { ok: true };
        });
        if (rDoc.err) return no(rDoc.err);
        return ok('');
      }
      if (type === 'prune' || type === 'restoreAll') {
        var r4 = commit(function () {
          if (type === 'restoreAll') d.pruned = [];
          else { var pid = action.nodeId || ''; if (!pid || pid === d.rootId) return { err: '缘起节点不能被修剪' }; if (arr(d.pruned).indexOf(pid) < 0) d.pruned.push(pid); touch(d); }
          syncDocIfOpen(d);
        });
        if (r4.err) return no(r4.err);
        return ok(type === 'restoreAll' ? '已恢复全部枝桠' : '已修剪该枝（可恢复）');
      }
      if (type === 'resolve') {
        var eid = action.edgeId || '';
        var r5 = commit(function () {
          var e = arr(d.edges).filter(function (x) { return x.id === eid; })[0];
          if (!e) return { err: '找不到该冲突（可能已变更）' };
          e.resolved = true; e.resolvedAt = nowISO(); touch(d);
          syncDocIfOpen(d);
        });
        if (r5.err) return no(r5.err);
        return ok('已标记冲突已解（保留处置痕迹）');
      }
      if (type === 'grow') {
        var r6 = commit(function () { ui.panel = 'grow'; ui.growNodeId = action.nodeId || ui.selected || d.rootId; ui.growText = ''; ui.candidate = null; });
        if (r6.err) return no(r6.err);
        return ok('');
      }
      if (type === 'propose') {
        var r7 = commit(function () {
          var txt = flat(action.text);
          ui.growText = txt;
          ui.growNodeId = action.nodeId || ui.growNodeId || d.rootId;
          ui.candidate = candidateFor(d, ui.growNodeId, action.kind, txt, txt);
        });
        if (r7.err) return no(r7.err);
        return ok('已生成候选（确认后才入图）');
      }
      if (type === 'discard') {
        var r8 = commit(function () { ui.candidate = null; });
        if (r8.err) return no(r8.err);
        return ok('已放弃本次候选，未写入图中');
      }
      if (type === 'accept') {
        var r9 = commit(function () {
          var c = ui.candidate;
          if (!c) return { err: '没有待确认的候选' };
          var parent = ui.growNodeId || d.rootId;
          var refs = arr(c.refs);
          var unready = refs.filter(function (r) { return !readyOf(r).ready; });
          var nid = uid('n');
          var node = { id: nid, kind: c.kind, title: c.title, summary: c.summary, detail: c.detail, refs: refs,
            status: unready.length ? '待确认' : (c.status || '草稿') };
          /* 共享依据：与该节点引用同一依据的既有节点建立 share / monitor 连接（不复制节点） */
          var sharers = [];
          arr(d.nodes).forEach(function (n) {
            if (n.id === parent || n.id === nid) return;
            var same = refs.some(function (r) { return arr(n.refs).some(function (q) { return q.id === r.id; }); });
            if (same) sharers.push(n);
          });
          var isStep = (c.kind === 'step' || c.kind === 'action');
          var fromOtherBranch = sharers.some(function (n) { return !isAncestor(d, n.id, parent); });
          if (sharers.length && !isStep && fromOtherBranch && (c.kind === 'premise' || c.kind === 'constraint')) {
            /* 被另一条路径独立引用的共享依据：不挂主父边，用 share 连接挂载（树上按有效引用展示） */
            d.nodes.push(node);
            sharers.forEach(function (n) { d.edges.push({ id: uid('L'), from: n.id, to: nid, kind: 'share', resolved: false }); });
          } else {
            addNode(d, node, parent, 'branch');
            sharers.forEach(function (n) {
              if (isStep) d.edges.push({ id: uid('L'), from: nid, to: n.id, kind: 'monitor', resolved: false });
              else d.edges.push({ id: uid('L'), from: n.id, to: nid, kind: 'share', resolved: false });
            });
          }
          touch(d);
          /* 依据未就绪：与主父之间保留一条待处置的冲突（不冒充有效） */
          if (unready.length && parent) d.edges.push({ id: uid('L'), from: parent, to: nid, kind: 'conflict', resolved: false, reason: readyOf(unready[0]).reason });
          ui.selected = nid; ui.panel = ''; ui.candidate = null; ui.growText = '';
          syncDocIfOpen(d);
        });
        if (r9.err) return no(r9.err);
        return ok('已生成为子节点');
      }
      if (type === 'previewFinal') {
        /* 预览先等文案把当前输入提交完；预览只写草稿，不写正式版本 */
        return withDocFlush(function () {
          var r10 = commit(function () { syncDocState(d, d.doc ? 'auto' : 'regenerate'); freezePreview(ui, d); ui.panel = 'final'; });
          if (r10.err) return Promise.resolve({ ok: false, message: r10.err });
          return ok('');
        });
      }
      if (type === 'confirmFinal') {
        /* 确认定版：先提交未写入的编辑，再把双版与人工标记、来源锚点、来源版本、图版本同批冻结 */
        return withDocFlush(function () {
          var ver = '';
          var r11 = commit(function () { ver = freezeVersion(d, ui); return { ok: true, version: ver }; });
          if (r11.err) return Promise.resolve({ ok: false, message: r11.err });
          return ok('已定版 ' + ver + '：可存入策略资产或发起小步验证');
        });
      }
      if (type === 'toAsset' || type === 'toVerify') {
        var vid = action.versionId || d.version || '';
        var vs = arr(d.versions).filter(function (x) { return x.version === vid; })[0];
        if (!vs) return no('该版本不存在：请先定版');
        var view = type === 'toAsset' ? 'strategya' : 'strategyverify';
        try { sessionStorage.setItem('psp_council_handoff', JSON.stringify({ versionId: vid, view: view, at: nowISO(), title: d.title })); } catch (e) { }
        U.go(view, { council: vid });
        return Promise.resolve({ ok: true, message: '已带着版本 ' + vid + ' 进入' + (type === 'toAsset' ? '策略资产' : '策略验证与优化'), snapshot: snapshot('work') });
      }
      return no('未知操作：' + type);
    } catch (e) {
      return no('操作失败：' + ((e && e.message) || e));
    }
  }

  /* ---------------- 定版交接：接收页（策略资产 / 策略验证与优化）消费入口 ----------------
   * 只认「本次明确带版本进入」：入口参数里的版本必须与刚定版传出的一致，且该版本仍在。
   * 普通菜单进入、刷新后（参数不再带版本）都不展示，避免把上次交接误当本次内容。
   * 正文一律读该版本冻结的保留子图（outline / 精简版手札），不使用含已剪节点的整图。 */
  function findVersionById(vid) {
    if (!vid) return null;
    load();
    var hit = null;
    recent(100).forEach(function (d) {
      if (hit) return;
      var v = arr(d.versions).filter(function (x) { return x.version === vid; })[0];
      if (v) hit = { draft: d, version: v };
    });
    return hit;
  }
  /* 定版时间按本地时间展示，不用原始 ISO 串 */
  function fmtAt(s) {
    var d = new Date(s);
    if (!s || isNaN(d.getTime())) return String(s || '');
    var p2 = function (n) { return ('0' + n).slice(-2); };
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  function handoffTarget(p) {
    var pv = (p && p.council) ? String(p.council) : '';
    if (!pv) return null;
    var h = null;
    try { h = JSON.parse(sessionStorage.getItem('psp_council_handoff') || 'null'); } catch (e) { h = null; }
    if (!h || String(h.versionId || '') !== pv) return null;
    var f = findVersionById(pv);
    if (!f) return null;
    var v = f.version;
    return { versionId: pv, title: v.title || f.draft.title || '', at: v.at || '', view: h.view || '',
      outline: arr(v.outline), handbook: v.handbook || {}, pruned: arr(v.pruned), doc: v.doc || null };
  }
  function handoffPanelHtml(p, opts) {
    var t = handoffTarget(p);
    if (!t) return '';
    opts = opts || {};
    var root = t.outline[0] || null;
    var subs = t.outline.slice(1, 4).map(function (o) { return o.title; }).filter(Boolean);
    var acts = '<button class="ch23-btn" type="button" data-ch-act="doc" data-ch-ver="' + esc(t.versionId) + '">打开冻结手札</button>';
    if (opts.go) acts += '<button class="ch23-btn primary" type="button" data-ch-act="go" data-ch-ver="' + esc(t.versionId) + '" data-ch-go="' + esc(opts.go) + '" data-ch-tab="' + esc(opts.tab || '') + '">' + esc(opts.goLabel || '继续') + '</button>';
    return '<div class="ch23-hand">' +
      '<div class="ch23-hand-main"><span class="ch23-hand-k">来自「策略共建」的定版</span>' +
        '<b class="ch23-hand-t">' + esc(t.title || '未命名推演') + '</b>' +
        '<code class="ch23-hand-v">' + esc(t.versionId) + '</code>' +
        (t.at ? '<span class="ch23-hand-at">' + esc(fmtAt(t.at)) + '</span>' : '') + '</div>' +
      '<div class="ch23-hand-note">保留子图 ' + t.outline.length + ' 项' +
        (root ? '（' + esc(root.title) + (subs.length ? ' / ' + esc(subs.join(' / ')) : '') + '）' : '') +
        (t.pruned.length ? '；已剪去 ' + t.pruned.length + ' 项，不进入正式结论' : '') +
        (opts.note ? '。' + esc(opts.note) : '') + '</div>' +
      '<div class="ch23-hand-acts">' + acts + '</div></div>';
  }
  function frozenDocHtml(t) {
    var hb = t.handbook || {};
    var outline = t.outline.map(function (o) {
      return '<div class="ch23-o" style="padding-left:' + (10 + (o.depth || 0) * 14) + 'px">' +
        '<span>' + esc(o.title || '') + '</span>' + (o.kindLabel ? '<span class="ch23-o-k">' + esc(o.kindLabel) + '</span>' : '') + '</div>';
    }).join('') || '<div class="ch23-line">该版本没有保留子图。</div>';
    var hbRows = [
      ['建议先试的一小步', hb.primary || '待补充'],
      ['备选路径', arr(hb.alternatives).length ? arr(hb.alternatives).join(' / ') : '暂无其他保留路径'],
      ['观察什么', arr(hb.observe).length ? arr(hb.observe).join(' / ') : '暂无可定位的观察项'],
      ['什么时候停', arr(hb.stop).length ? arr(hb.stop).join('；') : '未登记停止条件'],
      ['挂载依据', arr(hb.refs).length ? arr(hb.refs).map(function (r) { return (r.title || r.id) + (r.version ? '@' + r.version : ''); }).join(' / ') : '暂无']
    ];
    var brief = (t.doc || {}).brief || null;
    var sections = arr(brief && brief.sections).map(function (s) {
      var body = arr(s.blocks).map(function (b) {
        return '<div class="ch23-line">' + (b.label ? '<b>' + esc(b.label) + '</b>：' : '') + '<span>' + esc(b.text) + '</span></div>';
      }).join('');
      return body ? ((s.title ? '<div class="ch23-sub">' + esc(s.title) + '</div>' : '') + body) : '';
    }).join('') || '<div class="ch23-line">该版本没有冻结手札正文。</div>';
    return '<div class="ch23-doc">' +
      '<div class="ch23-doc-head"><b>' + esc(t.title || '未命名推演') + '</b><code>' + esc(t.versionId) + '</code>' + (t.at ? '<span>' + esc(fmtAt(t.at)) + '</span>' : '') + '</div>' +
      '<div class="ch23-doc-note">定版时冻结：基于当时的保留子图与人工标记；后续改稿不改写本版本，已剪路径不进入正文。</div>' +
      '<div class="ch23-sub">保留子图（' + t.outline.length + ' 项）</div>' + outline +
      '<div class="ch23-sub">手札要点</div>' +
      hbRows.map(function (r) { return '<div class="ch23-line"><b>' + esc(r[0]) + '</b>：<span>' + esc(r[1]) + '</span></div>'; }).join('') +
      '<div class="ch23-sub">策略手札（精简版）</div>' + sections +
      '</div>';
  }
  function openFrozenDoc(vid) {
    var t = handoffTarget({ council: vid });
    if (!t) { U.toast('该定版版本已不存在：不改用其它版本'); return; }
    U.drawer({ title: '冻结手札 · ' + esc(t.versionId), tag: U.tag('定版冻结', 'b'), body: frozenDocHtml(t) });
  }
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-ch-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-ch-act');
    if (act === 'doc') { openFrozenDoc(el.getAttribute('data-ch-ver')); return; }
    if (act === 'go') {
      var pr = {}, ver = el.getAttribute('data-ch-ver'), tb = el.getAttribute('data-ch-tab');
      if (ver) pr.council = ver;
      if (tb) pr.tab = tb;
      U.go(el.getAttribute('data-ch-go') || 'strategya', pr);
    }
  });

  /* ---------- 对外 ---------- */
  global.CH = {
    KEY: KEY, KINDS: KINDS, EDGE_LABEL: EDGE_LABEL, kindLabel: function (k) { return kindInfo(k).label; },
    snapshot: snapshot, send: send, refresh: refresh, countsOf: countsOf, outlineOf: outlineOf, handbookOf: handbookOf,
    issuesOf: issuesOf, verdictFor: verdictFor, effectiveSet: effectiveSet, traceText: traceText, ancestorsOf: ancestorsOf,
    drafts: function () { load(); return recent(100); }, activeDraft: function () { load(); return ST.active ? clone(ST.drafts[ST.active]) : null; },
    deleteDraft: function (id) { var r = commit(function () { deleteDraft(id); }); refresh(); return r; },
    /* 从其它入口把一个问题带成新的共策台草稿（不覆盖已有草稿） */
    intakeDraft: function (q) {
      var r = commit(function () { createDraft(q); });
      if (r.err) { U.toast(r.err); return r; }
      U.go('strategylab', {});
      U.toast('已带入共策台新草稿：' + String(q || '').slice(0, 22));
      return { ok: true };
    },
    /* 手札 / 大纲文本（供资产与验证模块读取） */
    handoff: function () { try { return JSON.parse(sessionStorage.getItem('psp_council_handoff') || 'null'); } catch (e) { return null; } },
    /* 定版交接的两个接收出口：按入口参数给定版本渲染交接条 / 打开冻结手札 */
    handoffTarget: handoffTarget, handoffPanelHtml: handoffPanelHtml, openFrozenDoc: openFrozenDoc
  };

  /* ---------- 与 ui-core 的路由一致：进入 / 离开门户时切换布局 ---------- */
  (function hook() {
    var _paintView = U.paintView;
    U.paintView = function () {
      var v = U.state.view;
      if (v === 'ai' || v === 'strategylab') {
        /* 门户页：仍写标题与地址，但正文由门户覆盖；旧布局不渲染 */
        try { U.$('#viewTitle').textContent = (U.viewDef(v) || {}).title || v; U.$('#crumb').textContent = (U.viewDef(v) || {}).crumb || ''; } catch (e) { }
        var h = U.$('#view'); if (h) h.innerHTML = '';
        showPortal();
        return;
      }
      hidePortal();
      _paintView();
    };
    window.addEventListener('load', function () { if (isPortalView()) showPortal(); });
  })();
})(typeof window !== 'undefined' ? window : globalThis);
/* ============================================================================
 * 视图注册：共策台（#ai）与推演工作区（#strategylab）承载门户；
 * 原 views-ai.js 与 strategy-lab.js 的能力整段保留，改为轻入口（#aihist / #slab）。
 * ==========================================================================*/
(function registerViews() {
  var legacyAi = U.viewDef('ai');
  var legacyLab = U.viewDef('strategylab');
  if (legacyAi) U.register('aihist', legacyAi);
  if (legacyLab) U.register('slab', legacyLab);
  function portalDef(page, title, crumb) {
    return {
      title: title, crumb: crumb,
      render: function () {
        return '<div class="cp23-fallback">共策台组件未加载：请确认 assets/council-portal.js 已引入（本页正文由共策台门户渲染）。</div>';
      },
      after: function () { }
    };
  }
  U.register('ai', portalDef('home', '共策台', 'AI采购与供应链策略平台 · 共策台'));
  U.register('strategylab', portalDef('work', '策略推演工作区', 'AI采购与供应链策略平台 · 策略共建 · 推演工作区'));
})();
