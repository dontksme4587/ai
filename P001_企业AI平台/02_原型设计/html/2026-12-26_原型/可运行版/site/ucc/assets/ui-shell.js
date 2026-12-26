/* 统一能力中心 · 三菜单交互原型 v1.0 · 外壳（导航、路由、弹窗、抽屉、通用组件）
 * 三菜单：能力管理（默认）、提供方管理、调用记录。返回时保留筛选、滚动位置与未保存输入。
 */
(function () {
  'use strict';
  const U = window.UCCP;
  const ui = (U.ui = {});
  const esc = U.esc;
  const VIEW_KEY = 'uccp.v1.view';

  ui.MENUS = [
    { id: 'catalog', name: '能力管理', hint: '登记 · 维护 · 测试 · 发布' },
    { id: 'providers', name: '提供方管理', hint: '连接 · 认证 · 健康' },
    { id: 'calls', name: '调用记录', hint: '查询 · 追溯 · 异常分析' }
  ];

  ui.V = {
    menu: 'catalog',
    catalog: { q: '', kind: '', type: '', source: '', state: '', pending: false },
    detail: null,
    tab: 'basic',
    providers: { sel: null },
    calls: { q: '', result: '', binding: '', sel: null },
    scroll: { catalog: 0, providers: 0, calls: 0 },
    unsaved: {},
    testTaskId: null
  };
  try {
    const raw = window.sessionStorage.getItem(VIEW_KEY);
    if (raw) {
      const o = JSON.parse(raw);
      Object.keys(o || {}).forEach(function (k) { if (k === 'scroll') Object.assign(ui.V.scroll, o.scroll); else if (k === 'catalog' || k === 'providers' || k === 'calls') Object.assign(ui.V[k], o[k]); else ui.V[k] = o[k]; });
    }
  } catch (e) { /* 视图恢复失败不影响功能 */ }
  ui.saveView = function () { try { window.sessionStorage.setItem(VIEW_KEY, JSON.stringify(ui.V)); } catch (e) { /* ignore */ } };
  ui.clearUnsaved = function (form) { delete ui.V.unsaved[form]; ui.saveView(); };
  ui.f = function (form, field, def) {
    const f = ui.V.unsaved[form];
    return f && f[field] !== undefined ? f[field] : def;
  };

  /* ---------- 徽标 ---------- */
  ui.stateBadge = function (state) {
    const map = { draft: 'b-gray', pending_confirm: 'b-amber', published: 'b-green', superseded: 'b-blue', deprecated_baseline: 'b-gray', disabled: 'b-red' };
    return '<span class="badge ' + (map[state] || 'b-gray') + '">' + esc(U.label('versionStates', state)) + '</span>';
  };
  ui.healthBadge = function (state) {
    const map = { normal: 'b-green', abnormal: 'b-red', disabled: 'b-gray' };
    const text = { normal: '正常', abnormal: '异常', disabled: '已停用' }[state] || state;
    return '<span class="badge ' + (map[state] || 'b-gray') + '">' + esc(text) + '</span>';
  };
  ui.admissionBadge = function (status) {
    const map = { admitted: ['b-green', '准入通过'], pending_confirm: ['b-amber', '待确认'], rejected: ['b-red', '已拒绝'] };
    const m = map[status] || ['b-gray', status || '—'];
    return '<span class="badge ' + m[0] + '">' + esc(m[1]) + '</span>';
  };
  ui.resultBadge = function (result) {
    const map = { success: ['b-green', '成功'], degraded_success: ['b-teal', '降级成功'], failed: ['b-red', '失败'], unknown: ['b-amber', '结果未知'] };
    const m = map[result] || ['b-gray', result || '—'];
    return '<span class="badge ' + m[0] + '">' + esc(m[1]) + '</span>';
  };
  ui.itemBadge = function (status) {
    const map = { passed: ['b-green', '通过'], failed: ['b-red', '失败'], skipped: ['b-gray', '明确跳过'], cancelled: ['b-gray', '已取消'], running: ['b-blue', '执行中'], waiting_confirm: ['b-amber', '等待确认'], unknown: ['b-amber', '结果未知'], pending: ['b-gray', '待执行'] };
    const m = map[status] || ['b-gray', status];
    return '<span class="badge ' + m[0] + '">' + esc(m[1]) + '</span>';
  };
  ui.fmtDur = function (ms) {
    if (ms === null || ms === undefined) return '—';
    if (ms < 1000) return ms + ' ms';
    return (ms / 1000).toFixed(1) + ' s';
  };

  /* ---------- 提示 ---------- */
  ui.toast = function (msg, kind) {
    const w = document.getElementById('toasts');
    if (!w) return;
    while (w.children.length >= 3) w.removeChild(w.firstChild);
    const d = document.createElement('div');
    d.className = 'toast' + (kind ? ' ' + kind : '');
    d.textContent = msg;
    w.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 3600);
  };
  ui.fail = function (r) { ui.toast((r && r.reason) || '操作未执行', 'err'); return false; };

  /* ---------- 抽屉与弹窗 ---------- */
  ui.D = null;
  ui.M = null;
  ui.openDrawer = function (o) { ui.D = o; ui.renderOverlay(); };
  ui.closeDrawer = function () { if (ui.D && ui.D.onClose) ui.D.onClose(); ui.D = null; ui.renderOverlay(); };
  ui.openModal = function (o) { ui.M = o; ui.renderOverlay(); };
  ui.closeModal = function () { ui.M = null; ui.renderOverlay(); };
  ui.confirm = function (o) {
    ui.openModal({ title: o.title || '请确认', html: o.html || '', okText: o.okText || '确认', cancelText: o.cancelText || '取消', wide: !!o.wide, onOk: o.onOk, extraFooter: o.extraFooter || '' });
  };
  ui.modalValues = function () {
    const root = document.getElementById('modal-root');
    const out = {};
    if (!root) return out;
    root.querySelectorAll('[data-uk]').forEach(function (el) {
      const k = el.getAttribute('data-uk').split('.').pop();
      out[k] = el.type === 'checkbox' ? el.checked : el.value;
    });
    return out;
  };
  ui.field = function (label, uk, opts) {
    opts = opts || {};
    const parts = uk.split('.');
    const form = parts[0], field = parts[1];
    const v = ui.f(form, field, opts.def === undefined ? '' : opts.def);
    let input;
    if (opts.options) {
      input = '<select class="select" data-uk="' + esc(uk) + '">' + opts.options.map(function (o) {
        return '<option value="' + esc(o.v) + '"' + (String(v) === String(o.v) ? ' selected' : '') + '>' + esc(o.label) + '</option>';
      }).join('') + '</select>';
    } else if (opts.type === 'textarea') {
      input = '<textarea class="textarea" data-uk="' + esc(uk) + '" placeholder="' + esc(opts.ph || '') + '">' + esc(v) + '</textarea>';
    } else if (opts.type === 'checkbox') {
      return '<div class="stack"><span class="small muted">' + esc(label) + '</span><label class="inline"><input type="checkbox" data-uk="' + esc(uk) + '"' + (v ? ' checked' : '') + '> ' + esc(opts.text || '') + '</label></div>';
    } else {
      input = '<input class="input" type="' + (opts.type || 'text') + '" data-uk="' + esc(uk) + '" value="' + esc(v) + '" placeholder="' + esc(opts.ph || '') + '">';
    }
    return '<label class="field"><span>' + esc(label) + '</span>' + input + '</label>';
  };
  ui.renderOverlay = function () {
    const root = document.getElementById('overlay');
    let h = '';
    if (ui.M) {
      h += '<div class="modal-mask" data-act="modal-mask"><div class="modal' + (ui.M.wide ? ' wide' : '') + '" id="modal-root" role="dialog" aria-modal="true">' +
        '<header><h2>' + esc(ui.M.title) + '</h2><span style="flex:1"></span><button class="btn small" data-act="modal-cancel">关闭</button></header>' +
        '<div class="body">' + ui.M.html + '</div>' +
        '<footer>' + (ui.M.extraFooter || '') + '<span style="flex:1"></span>' +
        '<button class="btn" data-act="modal-cancel">' + esc(ui.M.cancelText || '取消') + '</button>' +
        (ui.M.hideOk ? '' : '<button class="btn primary" data-act="modal-ok">' + esc(ui.M.okText || '确定') + '</button>') +
        '</footer></div></div>';
    } else if (ui.D) {
      h += '<div class="mask" data-act="drawer-mask"><div class="drawer" id="drawer-root">' +
        '<header><h2>' + esc(ui.D.title) + '</h2><span style="flex:1"></span>' + (ui.D.headerExtra || '') + '<button class="btn small" data-act="drawer-close">关闭</button></header>' +
        '<div class="body">' + ui.D.html + '</div>' +
        (ui.D.footer ? '<footer>' + ui.D.footer + '</footer>' : '') + '</div></div>';
    }
    root.innerHTML = h;
  };

  /* ---------- 导航与路由 ---------- */
  ui.go = function (menu, opts) {
    opts = opts || {};
    const v = ui.V;
    v.scroll[v.menu] = window.scrollY || 0;
    v.menu = menu;
    v.detail = null;
    if (menu === 'providers' && !v.providers.sel) v.providers.sel = U.state.providers[0] ? U.state.providers[0].id : null;
    if (menu === 'calls') { if (!opts.keepSel) { v.calls.sel = null; ui.D = null; ui.renderOverlay(); } }
    else { v.calls.sel = null; ui.D = null; ui.renderOverlay(); }
    ui.saveView();
    ui.render({ top: true });
  };
  ui.openDetail = function (kind, id, tab) {
    const v = ui.V;
    v.scroll[v.menu] = window.scrollY || 0;
    v.menu = 'catalog';
    v.detail = { kind: kind, id: id };
    v.tab = tab || 'basic';
    ui.saveView();
    ui.render({ top: true });
  };
  ui.back = function () {
    ui.V.detail = null;
    ui.saveView();
    ui.render({});
  };
  ui.setTab = function (tab) { ui.V.tab = tab; ui.saveView(); ui.render({ keepScroll: true }); };
  ui.writeHash = function () {
    const v = ui.V;
    let h = '#/' + v.menu;
    if (v.menu === 'catalog' && v.detail) h += '/' + v.detail.kind + '/' + v.detail.id + '/' + (v.tab || 'basic');
    if (v.menu === 'providers' && v.providers.sel) h += '/' + v.providers.sel;
    if (v.menu === 'calls' && v.calls.sel) h += '/call/' + v.calls.sel;
    if (window.location.hash !== h) { ui._selfHash = h; window.location.hash = h; }
  };
  ui.applyHash = function () {
    const p = (window.location.hash || '').replace(/^#\/?/, '').split('/').filter(Boolean);
    if (!p.length) return false;
    if (['catalog', 'providers', 'calls'].indexOf(p[0]) < 0) return false;
    const v = ui.V;
    v.menu = p[0];
    v.detail = null;
    v.calls.sel = null;
    if (p[0] === 'catalog' && p[1] && p[2]) { v.detail = { kind: p[1], id: p[2] }; v.tab = p[3] || 'basic'; }
    if (p[0] === 'providers' && p[1]) v.providers.sel = p[1];
    if (p[0] === 'calls' && p[1] === 'call' && p[2]) v.calls.sel = p[2];
    ui.saveView();
    return true;
  };

  /* ---------- 渲染 ---------- */
  function renderSide() {
    const st = U.state;
    const counts = { catalog: st.capabilities.length + st.standards.length, providers: st.providers.length, calls: st.calls.length };
    let h = '<div class="brand"><b>统一能力中心</b><span data-dev-note>三菜单交互原型 v' + esc(U.VERSION) + '</span></div>';
    ui.MENUS.forEach(function (m) {
      h += '<button class="menu-item' + (ui.V.menu === m.id ? ' active' : '') + '" data-act="menu-go" data-menu="' + m.id + '">' +
        '<span>' + esc(m.name) + '<br><span class="small muted">' + esc(m.hint) + '</span></span>' +
        '<span class="count">' + counts[m.id] + '</span></button>';
    });
    const pend = U.pendingCount();
    h += '<div class="side-foot">待确认能力：' + pend + '<span data-dev-note><br>数据源：localStorage（' + esc(U.STORAGE_KEY) + '）</span></div>';
    document.getElementById('side').innerHTML = h;
  }
  function renderTop() {
    const menu = ui.MENUS.find((m) => m.id === ui.V.menu) || ui.MENUS[0];
    const chain = U.verifyAuditChain();
    let h = '<h1>' + esc(menu.name) + '</h1><span class="badge b-blue">管理模拟 · 联调记录只读</span>' +
      '<span data-dev-note class="badge b-blue">隔离原型 v' + esc(U.VERSION) + '</span>' +
      '<span data-dev-note class="badge b-gray">只读基线 ' + esc(U.BASELINE) + '</span>' +
      '<span class="badge ' + (chain.valid ? 'b-green' : 'b-red') + '">审计链 ' + (chain.valid ? '自检通过' : '断裂 @' + chain.brokenSeq) + ' · ' + chain.count + ' 条</span>' +
      '<span class="spacer"></span>' +
      '<button class="btn small" data-act="load-demo">加载演示数据（模拟）</button>' +
      '<button class="btn small" data-act="reset-state">清空为隔离空库</button>';
    document.getElementById('topbar').innerHTML = h;
  }
  function renderBanner() {
    const st = U.state;
    let h = '<b>模拟范围</b>：本原型为隔离副本，未连接任何真实系统、不读取基线库、不改原管理台与后台；写入类动作仅以模拟或沙箱演练呈现。';
    if (st.meta.demoLoadedAt) h += '当前含<b>显式加载的演示数据</b>（加载于 ' + esc(U.fmtTime(st.meta.demoLoadedAt)) + '，全部为模拟）。';
    else h += '当前<b>未加载演示数据</b>：空库或自建数据，系统不会自动填充。';
    h = '<span data-dev-note>' + h + '</span>';
    if (!U.storage.available) h += ' <b>本地存储不可用</b>：刷新将丢失本次修改。';
    document.getElementById('banner').innerHTML = h;
  }
  ui.render = function (opts) {
    opts = opts || {};
    renderSide();
    renderTop();
    renderBanner();
    const c = document.getElementById('content');
    c.innerHTML = '';
    const fn = U.views && U.views[ui.V.menu];
    if (fn) fn(c);
    ui.writeHash();
    if (opts.top) window.scrollTo(0, 0);
    else if (!opts.keepScroll) window.scrollTo(0, ui.V.scroll[ui.V.menu] || 0);
  };

  /* ---------- 事件委托 ---------- */
  U.actions = U.actions || {};
  U.actions['menu-go'] = function (d) { ui.go(d.menu); };
  U.actions['modal-ok'] = function () {
    const m = ui.M; if (!m) return;
    const vals = ui.modalValues();
    if (m.onOk) { const r = m.onOk(vals); if (r === false) return; }
    if (ui.M === m) ui.M = null;
    ui.renderOverlay();
  };
  U.actions['modal-cancel'] = function () { const m = ui.M; if (m && m.onCancel) m.onCancel(); ui.M = null; ui.renderOverlay(); };
  U.actions['modal-mask'] = function (d, el, ev) { if (ev.target === el) U.actions['modal-cancel'](); };
  U.actions['drawer-close'] = function () { ui.closeDrawer(); };
  U.actions['drawer-mask'] = function (d, el, ev) { if (ev.target === el) ui.closeDrawer(); };
  U.actions['load-demo'] = function () {
    ui.confirm({
      title: '加载演示数据（全部为模拟）',
      html: '<div class="note warn">演示数据会覆盖当前隔离副本中的提供方、实例、能力、规则与引用；测试与调用记录保留在本地副本中。演示数据仅用于走查，不连接任何真实系统。</div>',
      okText: '加载演示数据',
      onOk: function () { U.loadDemo(); ui.clearUnsaved('manual'); ui.toast('已显式加载演示数据（模拟）', 'ok'); }
    });
  };
  U.actions['reset-state'] = function () {
    ui.confirm({
      title: '清空为隔离空库',
      html: '<div class="note warn">将清除本原型在浏览器本地保存的全部数据（含测试与调用记录），用于从空库开始手工走查。此操作只影响本隔离副本。</div>',
      okText: '清空',
      onOk: function () { U.reset(); ui.V.detail = null; ui.V.providers.sel = null; ui.V.calls.sel = null; ui.saveView(); ui.toast('已清空为隔离空库', 'ok'); }
    });
  };

  document.addEventListener('click', function (e) {
    const el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    const act = el.getAttribute('data-act');
    const fn = U.actions[act];
    if (!fn) return;
    if (act === 'modal-mask' || act === 'drawer-mask') { if (e.target !== el) return; }
    fn(el.dataset || {}, el, e);
  });
  document.addEventListener('input', function (e) {
    const el = e.target;
    if (!el || !el.getAttribute) return;
    const uk = el.getAttribute('data-uk');
    if (uk) {
      const parts = uk.split('.');
      const f = (ui.V.unsaved[parts[0]] = ui.V.unsaved[parts[0]] || {});
      f[parts[1]] = el.type === 'checkbox' ? el.checked : el.value;
      ui.saveView();
      return;
    }
    const act = el.getAttribute('data-oninput');
    if (act && U.actions[act]) U.actions[act](el.dataset || {}, el, e);
  });
  document.addEventListener('change', function (e) {
    const el = e.target;
    if (!el || !el.getAttribute) return;
    const act = el.getAttribute('data-onchange');
    if (act && U.actions[act]) U.actions[act](el.dataset || {}, el, e);
  });
  let scrollTimer = null;
  window.addEventListener('scroll', function () {
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () { ui.V.scroll[ui.V.menu] = window.scrollY || 0; ui.saveView(); }, 180);
  });
  window.addEventListener('hashchange', function () {
    if (ui._selfHash && window.location.hash === ui._selfHash) { ui._selfHash = null; return; }
    if (ui.applyHash()) ui.render({ top: true });
  });

  U.views = U.views || {};
})();