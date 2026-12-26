/* ==========================================================================
 * platform-nav.js — 统一平台导航桥（唯一菜单来源，壳与独立页共用）
 *
 * 职责：
 *  - NAV_MENU 是全站菜单的唯一定义；壳侧栏、独立页顶部导航条都由它渲染。
 *  - 壳内（存在 window.U 与 #view）点击走 U.go 壳内路由；壳外（独立页直接 URL 打开）
 *    跳转回 index.html#<view> 或对应独立页，不再丢失平台导航。
 *  - 统一读取/回传业务上下文：from / task_id / request_id / version / fresh 等，
 *    供「返回平台 / 返回原任务」使用；不改既有结果深链契约（缺 rid/version 不硬跳）。
 *
 * 不做：不写业务库、不发起导入/重算/推演；导航切换不重复触发业务动作。
 * 兼容：ES5 风格，与既有 ui-core / views-* 代码一致。
 * ========================================================================== */
(function (global) {
  'use strict';

  /* 菜单数据：target 二选一
   *   { view: '<壳视图 key>', tab: '<可选子页签>' }
   *   { page: '<独立页文件名>.html' }
   * icon 为 Font Awesome 类名（壳与独立页样式共用）。
   */
  var NAV_MENU = [
    { type: 'solo', key: 'taskhub', label: '任务中心', icon: 'fa-list-check',
      target: { view: 'taskhub' } },
    { type: 'solo', key: 'ai', label: 'AI 辅助分析决策', icon: 'fa-comment-dots',
      target: { view: 'ai' } },
    { type: 'group', key: 'model', label: '业务建模', icon: 'fa-sitemap', children: [
      { key: 'ingest', label: '数据接入', icon: 'fa-arrow-right-to-bracket', target: { page: '数据接入页.html' } },
      { key: 'bizobj', label: '业务对象管理', icon: 'fa-cubes', target: { view: 'bizobj', tab: 'types' } },
      { key: 'bizmetric', label: '业务指标管理', icon: 'fa-ruler-combined', target: { view: 'bizmetric', tab: 'catalog' } },
      { key: 'bizmodel', label: '业务模型管理', icon: 'fa-diagram-project', target: { view: 'bizmodel', tab: 'catalog' } }
    ] },
    { type: 'group', key: 'engine', label: '三引擎（严格递进）', icon: 'fa-gears', children: [
      { key: 'dataengine', label: '数据引擎 · 任务中心', icon: 'fa-database', target: { view: 'dataengine', tab: 'tasks' } },
      { key: 'metricengine', label: '指标引擎', icon: 'fa-calculator', target: { view: 'metricengine', tab: 'catalog' } },
      { key: 'kgengine', label: '知识图谱引擎 · 构建与问题发现', icon: 'fa-share-nodes', target: { view: 'kgengine', tab: 'prep' } }
    ] },
    { type: 'group', key: 'profile', label: '业务画像', icon: 'fa-user-shield', children: [
      { key: 'profile-sku', label: 'SKU 画像', icon: 'fa-box', target: { view: 'profile', tab: 'sku' } },
      { key: 'profile-mat', label: '材料画像', icon: 'fa-layer-group', target: { view: 'profile', tab: 'mat' } },
      { key: 'profile-sup', label: '供应商画像', icon: 'fa-handshake', target: { view: 'profile', tab: 'sup' } },
      { key: 'p28run', label: '画像记录', icon: 'fa-book-open', target: { view: 'p28run' } }
    ] },
    { type: 'group', key: 'strategy', label: '分析与策略', icon: 'fa-bullseye', children: [
      { key: 'analytics', label: '分析模型', icon: 'fa-chart-line', target: { view: 'analytics', tab: 'catalog' } },
      { key: 'strategylab', label: '策略共建', icon: 'fa-mug-hot', target: { page: '策略共建页.html' } },
      { key: 'strategya', label: '策略资产', icon: 'fa-bookmark', target: { view: 'strategya', tab: 'assets' } },
      { key: 'strategyverify', label: '策略验证与优化', icon: 'fa-circle-check', target: { view: 'strategyverify' } }
    ] },
    { type: 'group', key: 'board', label: '经营看板', icon: 'fa-gauge-high', children: [
      { key: 'dashboard', label: '采购经营看板', icon: 'fa-table-columns', target: { view: 'dashboard' } }
    ] }
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  /* 壳内未引入 FA 字体：用通用内联圆点 SVG，避免图标空白（与既有 .nav-ico svg 同规格） */
  function shellIconSVG() {
    return '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/></svg>';
  }

  /* 当前 URL 业务上下文（query + hash 内 query），只读；不回写地址 */
  function currentCtx() {
    var ctx = { from: '', fromTab: '', task_id: '', request_id: '', version: '', fresh: '', tab: '', raw: {} };
    var q = {};
    try {
      var sp = new URLSearchParams(location.search || '');
      sp.forEach(function (v, k) { q[k] = v; });
      var hm = /^#[A-Za-z0-9_-]+(?:\?([^#]*))?$/.exec(location.hash || '');
      if (hm && hm[1]) new URLSearchParams(hm[1]).forEach(function (v, k) { q[k] = q[k] || v; });
    } catch (e) { }
    ctx.raw = q;
    ctx.from = q.from || '';
    ctx.fromTab = q.fromTab || '';
    ctx.task_id = q.task_id || q.task || '';
    ctx.request_id = q.request_id || '';
    ctx.version = q.version || '';
    ctx.fresh = q.fresh || '';
    ctx.tab = q.tab || '';
    return ctx;
  }

  /* 壳特征：存在 U 路由且有 #view 容器；独立页直接打开时为 false */
  function isShell() {
    try { return !!(global.U && global.U.viewDef && document.getElementById('view')); }
    catch (e) { return false; }
  }

  /* 目标 → 可跳转 URL（壳外使用）。extraQuery 为对象，追加到查询串。 */
  function targetHref(target, extraQuery) {
    var q = {};
    if (extraQuery) { for (var k in extraQuery) if (extraQuery[k] != null) q[k] = extraQuery[k]; }
    var qs = Object.keys(q).filter(function (k) { return q[k] !== ''; })
      .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(q[k]); }).join('&');
    if (target.page) {
      return target.page + (qs ? '?' + qs : '');
    }
    var view = target.view;
    var frag = '#' + view;
    var inner = [];
    if (target.tab) inner.push('tab=' + encodeURIComponent(target.tab));
    Object.keys(q).forEach(function (k) { inner.push(encodeURIComponent(k) + '=' + encodeURIComponent(q[k])); });
    if (inner.length) frag += '?' + inner.join('&');
    return 'index.html' + frag;
  }

  /* 导航：壳内走 U.go（保留壳内状态/高亮），壳外 location.href。 */
  function navigate(target, extraQuery) {
    var q = extraQuery || {};
    var ctx = currentCtx();
    /* 跨到独立页时透传来源上下文（from 来源视图 / fromTab 来源页签 / task_id），便于返回平台回到原工作区；显式传入优先 */
    if (target.page) {
      if (q.from == null && ctx.from) q.from = ctx.from;
      if (q.fromTab == null && ctx.fromTab) q.fromTab = ctx.fromTab;
      if (q.task_id == null && ctx.task_id) q.task_id = ctx.task_id;
      /* 壳内跳转：把当前壳视图与页签作为来源，返回时据此回原工作区 */
      if (isShell() && global.U && global.U.state) {
        var cur = global.U.state.view;
        var curTab = (global.U.state.tab && global.U.state.tab[cur]) || '';
        if (q.from == null && cur) q.from = cur;
        if (q.fromTab == null && curTab) q.fromTab = curTab;
      }
    }
    if (isShell()) {
      if (target.view) {
        var params = {};
        if (target.tab) params.tab = target.tab;
        for (var k in q) if (q[k] != null) params[k] = q[k];
        global.U.go(target.view, params);
        return;
      }
      if (target.page) { location.href = targetHref(target, q); return; }
      return;
    }
    location.href = targetHref(target, q);
  }

  /* 返回平台：按来源上下文回原工作区（from 来源视图 / fromTab 来源页签）；无来源默认回共策台 #ai。
     任务号随 URL 透传，不改变结果深链契约（缺 rid/version 不硬跳）。 */
  function backToPlatform(extraQuery) {
    var ctx = currentCtx();
    var q = extraQuery || {};
    if (ctx.task_id) q.task_id = ctx.task_id;
    if (ctx.fromTab) q.fromTab = ctx.fromTab;
    var from = ctx.from;
    if (from === 'taskhub') {
      var th = 'index.html#taskhub' + (ctx.task_id ? '?task=' + encodeURIComponent(ctx.task_id) : '');
      location.href = th; return;
    }
    if (from && from !== 'ai') {
      var tab = ctx.fromTab || '';
      var frag = '#' + from + (tab ? '?tab=' + encodeURIComponent(tab) : '');
      location.href = 'index.html' + frag; return;
    }
    location.href = targetHref({ view: 'ai' }, q);
  }

  /* 返回原任务中心并定位到 task_id（来自策略共建页等独立页）；保留随 URL 带来的页签/筛选上下文 */
  function backToTaskhub(taskId) {
    var ctx = currentCtx();
    var tid = taskId || ctx.task_id;
    if (!tid) { backToPlatform(); return; }
    var qs = ['task=' + encodeURIComponent(tid)];
    if (ctx.tab) qs.push('tab=' + encodeURIComponent(ctx.tab));
    ['type', 'status', 'trigger', 'q'].forEach(function (k) {
      if (ctx.raw[k]) qs.push(k + '=' + encodeURIComponent(ctx.raw[k]));
    });
    location.href = 'index.html#taskhub?' + qs.join('&');
  }

  /* ---- 壳侧栏渲染（复用现有 CSS class，高亮/分组记忆由既有逻辑继续生效） ---- */
  function shellItemHTML(item) {
    var t = item.target || {};
    var viewKey = t.view || '';
    var tabAttr = t.tab ? ' data-tab="' + esc(t.tab) + '"' : '';
    var attr;
    if (t.page) attr = ' data-page="' + esc(t.page) + '"';
    else attr = ' data-view="' + esc(viewKey) + '"' + tabAttr;
    var icon = '<span class="nav-ico">' + shellIconSVG() + '</span>';
    return '<div class="nav-item nav-sub"' + attr + ' data-nav-key="' + esc(item.key) + '">' + icon +
      '<span class="nav-label">' + esc(item.label) + '</span></div>';
  }

  function renderShell(container) {
    var box = typeof container === 'string' ? document.getElementById(container) : container;
    if (!box) return;
    var html = '';
    NAV_MENU.forEach(function (node) {
      if (node.type === 'solo') {
        var t = node.target;
        var attr = t.page ? ' data-page="' + esc(t.page) + '"'
          : ' data-view="' + esc(t.view) + '"' + (t.tab ? ' data-tab="' + esc(t.tab) + '"' : '');
        var icon = '<span class="nav-ico">' + shellIconSVG() + '</span>';
        html += '<div class="nav-item nav-solo"' + attr + ' data-nav-key="' + esc(node.key) + '">' + icon +
          '<span class="nav-label">' + esc(node.label) + '</span></div>';
      } else {
        html += '<div class="nav-group" data-gid="' + esc(node.key) + '">';
        html += '<div class="nav-ghead"><span class="nav-gico">' + shellIconSVG() + '</span>' +
          '<span class="nav-gname">' + esc(node.label) + '</span><span class="nav-gcaret">▸</span></div>';
        html += '<div class="nav-gbody">' + node.children.map(shellItemHTML).join('') + '</div></div>';
      }
    });
    box.innerHTML = html;
  }

  /* 壳内接管点击：唯一来源导航桥；壳内 view 走 U.go，独立页目标走 location.href（带上下文透传）。 */
  function bindShellClicks(container) {
    var box = typeof container === 'string' ? document.getElementById(container) : container;
    if (!box) return;
    box.onclick = function (e) {
      var it = e.target.closest ? e.target.closest('.nav-item') : null;
      if (!it) return;
      var node = findByKey(it.dataset.navKey);
      if (node && node.target) { navigate(node.target); return; }
      if (it.dataset.page) { location.href = it.dataset.page; return; }
      var view = it.dataset.view;
      if (!view) return;
      var params = {};
      if (it.dataset.tab) params.tab = it.dataset.tab;
      global.U.go(view, params);
    };
  }

  /* ---- 独立页导航条（直接 URL 打开时注入；可折叠，有清晰展开入口） ---- */
  function standaloneBarHTML(ctx) {
    var groups = NAV_MENU;
    var solo = groups.filter(function (n) { return n.type === 'solo'; });
    var menus = groups.filter(function (n) { return n.type === 'group'; });
    var shtml = solo.map(function (n) {
      return '<div class="pn-item" data-nav-key="' + esc(n.key) + '"><i class="fas ' + esc(n.icon) + '"></i><span>' + esc(n.label) + '</span></div>';
    }).join('');
    var ghtml = menus.map(function (g) {
      var subs = g.children.map(function (c) {
        return '<div class="pn-sub" data-nav-key="' + esc(c.key) + '"><i class="fas ' + esc(c.icon) + '"></i><span>' + esc(c.label) + '</span></div>';
      }).join('');
      return '<div class="pn-group"><div class="pn-ghead"><i class="fas ' + esc(g.icon) + '"></i><span>' + esc(g.label) + '</span></div><div class="pn-subs">' + subs + '</div></div>';
    }).join('');

    return '<div class="pn-bar" id="pnBar">' +
      '<div class="pn-menu" id="pnMenu" hidden>' + shtml + ghtml + '</div>' +
      '</div>';
  }

  function bindStandalone(container) {
    var box = typeof container === 'string' ? document.getElementById(container) : container;
    if (!box) return;
    var ctx = currentCtx();
    box.innerHTML = standaloneBarHTML(ctx);
    var bar = box;
    var toggle = bar.querySelector('#pnToggle');
    var menu = bar.querySelector('#pnMenu');
    function toggleMenu(force) {
      var show = force != null ? force : menu.hidden;
      menu.hidden = !show;
      if (toggle) toggle.setAttribute('aria-expanded', String(show));
    }
    if (toggle) toggle.onclick = function () { toggleMenu(); };
    bar.addEventListener('click', function (e) {
      var back = e.target.closest('[data-pn="back"]');
      if (back) { e.preventDefault(); backToPlatform(); return; }
      var item = e.target.closest('[data-nav-key]');
      if (!item) return;
      var key = item.getAttribute('data-nav-key');
      var node = findByKey(key);
      if (!node) return;
      var target = node.target || (node.children && node.children[0] && node.children[0].target);
      if (node.target) navigate(node.target);
      else if (node.children) {
        var sub = node.children.filter(function (c) { return c.key === key; })[0];
        if (sub) navigate(sub.target);
      }
    });
  }

  function findByKey(key) {
    var found = null;
    NAV_MENU.forEach(function (n) {
      if (n.key === key) found = n;
      (n.children || []).forEach(function (c) { if (c.key === key) found = c; });
    });
    return found;
  }

  var PlatformNav = {
    menu: NAV_MENU,
    currentCtx: currentCtx,
    isShell: isShell,
    targetHref: targetHref,
    navigate: navigate,
    backToPlatform: backToPlatform,
    backToTaskhub: backToTaskhub,
    renderShell: renderShell,
    bindShellClicks: bindShellClicks,
    mountStandalone: bindStandalone,
    findByKey: findByKey
  };

  global.PlatformNav = PlatformNav;
})(window);
