/* 自动化任务管理 · 原型 · 外壳（由基线 site/auto/assets/ui-shell.js 增量适配）
 * 四菜单：任务管理、调度管理、运行管理、模板管理（信息架构与视觉风格沿用基线）。
 * 原型：整页为演示会话（GET /demo/v1/state）的只读投影；仅 01 服务写状态。
 * 本文件不读写任何业务 localStorage、不请求旧真实服务端口、不启动定时器/真实作业。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const ui = (A.ui = {});
  const esc = A.esc;
  const VIEW_KEY = 'atp.demo.v1.view'; // 仅 UI 位置（菜单/筛选/滚动）；不复用旧原型 atp.v1.* 存储

  ui.MENUS = [
    { id: 'tasks', name: '任务管理', hint: '预置任务 · 编排动作 · 监控启用' },
    { id: 'schedule', name: '调度管理', hint: '周调度 · 本期触发 · 关联流程' },
    { id: 'runs', name: '运行管理', hint: 'job_id · operation_id · 回执核实' },
    { id: 'templates', name: '模板管理', hint: '动作模板 · 契约 · 关联作业' }
  ];

  ui.V = {
    menu: 'tasks',
    scroll: { tasks: 0, schedule: 0, runs: 0, templates: 0 },
    stack: []
  };
  try {
    const raw = window.sessionStorage.getItem(VIEW_KEY);
    if (raw) {
      const o = JSON.parse(raw) || {};
      if (ui.MENUS.some(function (m) { return m.id === o.menu; })) ui.V.menu = o.menu;
      if (o.scroll) Object.assign(ui.V.scroll, o.scroll);
    }
  } catch (e) { /* 视图恢复失败不影响功能 */ }

  ui.saveView = function () {
    try { window.sessionStorage.setItem(VIEW_KEY, JSON.stringify({ menu: ui.V.menu, scroll: ui.V.scroll })); } catch (e) { /* ignore */ }
  };

  /* ---------- 徽标 ---------- */
  ui.badge = function (text, kind) { return '<span class="badge ' + (kind || 'b-gray') + '">' + esc(text) + '</span>'; };

  /* ---------- 提示 ---------- */
  ui.toast = function (msg, kind) {
    const w = document.getElementById('toasts');
    if (!w) return;
    while (w.children.length >= 3) w.removeChild(w.firstChild);
    const d = document.createElement('div');
    d.className = 'toast' + (kind ? ' ' + kind : '');
    d.textContent = msg;
    w.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 4200); // 仅提示自动消失，与调度无关
  };

  /* ---------- 抽屉与弹窗 ---------- */
  ui.D = null; ui.M = null;
  ui.openDrawer = function (o) { ui.D = o; ui.renderOverlay(); };
  ui.closeDrawer = function () { ui.D = null; ui.renderOverlay(); };
  ui.openModal = function (o) { ui.M = o; ui.renderOverlay(); };
  ui.closeModal = function () { ui.M = null; ui.renderOverlay(); };
  ui.modalRoot = function () { return document.getElementById('modal-root'); };
  ui.readForm = function (root) {
    const out = {};
    if (!root) return out;
    root.querySelectorAll('[data-uk]').forEach(function (el) {
      const k = el.getAttribute('data-uk');
      out[k] = el.type === 'checkbox' ? el.checked : (el.type === 'number' ? Number(el.value) : el.value);
    });
    return out;
  };
  ui.field = function (label, uk, opts) {
    opts = opts || {};
    const v = opts.def === undefined ? '' : opts.def;
    let input;
    if (opts.options) {
      input = '<select class="select" data-uk="' + esc(uk) + '">' + opts.options.map(function (o) {
        return '<option value="' + esc(o.v) + '"' + (String(v) === String(o.v) ? ' selected' : '') + '>' + esc(o.label) + '</option>';
      }).join('') + '</select>';
    } else if (opts.type === 'textarea') {
      input = '<textarea class="textarea" data-uk="' + esc(uk) + '" placeholder="' + esc(opts.ph || '') + '">' + esc(v) + '</textarea>';
    } else if (opts.type === 'checkbox') {
      return '<label class="inline"><input type="checkbox" data-uk="' + esc(uk) + '"' + (v ? ' checked' : '') + '> ' + esc(label) + '</label>';
    } else {
      input = '<input class="input" type="' + (opts.type || 'text') + '" data-uk="' + esc(uk) + '" value="' + esc(v) + '" placeholder="' + esc(opts.ph || '') + '">';
    }
    return '<label class="field"><span>' + esc(label) + '</span>' + input + '</label>';
  };
  ui.renderOverlay = function () {
    const root = document.getElementById('overlay');
    if (!root) return;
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
      h += '<div class="mask" data-act="drawer-mask"><div class="drawer' + (ui.D.wide ? ' wide' : '') + '" id="drawer-root" role="dialog" aria-modal="true">' +
        '<header><h2>' + esc(ui.D.title) + '</h2><span style="flex:1"></span>' + (ui.D.headerExtra || '') +
        '<button class="btn small" data-act="drawer-close">关闭</button></header>' +
        '<div class="body">' + ui.D.html + '</div>' +
        (ui.D.footer ? '<footer>' + ui.D.footer + '</footer>' : '') + '</div></div>';
    }
    root.innerHTML = h;
    document.body.classList.toggle('overlay-open', !!(ui.M || ui.D));
  };

  /* ---------- 导航与返回 ---------- */
  ui.snapshot = function () {
    return {
      menu: ui.V.menu, scroll: ui.V.scroll[ui.V.menu] || 0,
      label: (ui.MENUS.find(function (m) { return m.id === ui.V.menu; }) || ui.MENUS[0]).name
    };
  };
  ui.pushCtx = function (label) {
    const s = ui.snapshot();
    if (label) s.label = label;
    ui.V.stack.push(s);
    if (ui.V.stack.length > 8) ui.V.stack.shift();
    ui.saveView();
  };
  ui.go = function (menu, opts) {
    opts = opts || {};
    if (opts.keep) ui.pushCtx(opts.label);
    ui.V.scroll[ui.V.menu] = window.scrollY || 0;
    ui.V.menu = menu;
    ui.D = null; ui.renderOverlay();
    ui.saveView();
    ui.render({ top: true });
  };
  ui.back = function () {
    const s = ui.V.stack.pop();
    if (!s) { ui.toast('没有可返回的位置'); return; }
    ui.V.menu = s.menu;
    ui.D = null; ui.renderOverlay();
    ui.saveView();
    ui.render({});
    window.scrollTo(0, s.scroll || 0);
  };
  ui.hasBack = function () { return (ui.V.stack || []).length > 0; };
  ui.backLabel = function () {
    const s = (ui.V.stack || [])[ui.V.stack.length - 1];
    return s ? s.label : '';
  };

  /* ---------- 渲染 ---------- */
  function dsCounts() {
    if (A.ds && A.ds.counts) return A.ds.counts();
    return { tasks: '—', schedule: '—', runs: '—', templates: 0, pending: 0 };
  }
  function renderSide() {
    const c = dsCounts();
    const pend = c.pending || 0;
    let h = '<div class="brand"><b>自动化任务管理</b><span>原型 · 产销演示 v1.0</span></div>';
    ui.MENUS.forEach(function (m) {
      const extra = m.id === 'runs' && pend ? ' alert' : '';
      h += '<button class="menu-item' + (ui.V.menu === m.id ? ' active' : '') + '" data-act="menu-go" data-menu="' + m.id + '">' +
        '<span>' + esc(m.name) + '<br><span class="small muted">' + esc(m.hint) + '</span></span>' +
        '<span class="count' + extra + '">' + (m.id === 'runs' && pend ? pend + ' 待核实' : c[m.id]) + '</span></button>';
    });
    h += '<div class="side-foot">演示会话只读投影' +
      '<span data-dev-note><br>数据源：GET /demo/v1/state（同源相对接口）<br>写入方：仅 01 演示服务；本页不发 POST、不轮询、不启定时器</span></div>';
    document.getElementById('side').innerHTML = h;
  }
  function renderTop() {
    const menu = ui.MENUS.find(function (m) { return m.id === ui.V.menu; }) || ui.MENUS[0];
    let h = '<h1>' + esc(menu.name) + '</h1>' +
      '<span class="badge b-blue">演示会话投影 · 模拟</span>' +
      '<span class="badge b-gray">只读：仅 01 写状态</span>' +
      '<span data-dev-note class="badge b-gray">原型 v1.0 · 基线 site/auto + 增量</span>';
    if (ui.hasBack()) h += '<button class="btn small" data-act="ctx-back">← 返回原位置：' + esc(ui.backLabel()) + '</button>';
    h += '<span class="spacer"></span><button class="btn small primary" data-act="d-refresh" id="btnRefresh">重读演示状态</button>';
    document.getElementById('topbar').innerHTML = h;
  }
  function connChip() {
    const S = A.ds ? A.ds : null;
    if (!S) return ui.badge('未读取', 'b-gray');
    if (S.status === 'error' && S.state) return ui.badge('重读失败 · 显示上次快照', 'b-red');
    if (S.status === 'error') return ui.badge('读取失败', 'b-red');
    if (S.status === 'loading') return ui.badge('读取中…', 'b-blue');
    if (S.status === 'ok') return ui.badge('已连接 · 只读', 'b-green');
    return ui.badge('未读取', 'b-gray');
  }
  function renderDemoBar() {
    const S = A.ds ? A.ds : null;
    const st = S && S.state;
    const pre = A.presets || {};
    const sc = st && pre.SCENARIOS && pre.SCENARIOS[st.scenario];
    let h = '<span class="grp"><b>演示会话</b>' + connChip();
    if (st) {
      h += '<span class="mono" id="dsSession">' + esc(st.session_id) + '</span>' +
        '<span class="muted">revision</span> <span class="mono" id="dsRevision">' + esc(String(st.revision)) + '</span>' +
        '<span class="muted">场景</span> <span id="dsScenario">' + esc(sc ? sc.label + '（' + st.scenario + '）' : (st.scenario || '—')) + '</span>' +
        '<span class="muted">演示时钟</span> <span class="mono" id="dsClock">' + esc(st.clock || '—') + '</span>';
    } else if (S && S.status === 'loading') {
      h += '<span class="muted">正在读取 GET /demo/v1/state …</span>';
    } else {
      h += '<span class="muted">尚未取得演示会话</span>';
    }
    h += '</span>';
    if (S) {
      h += '<span class="grp"><b>事件口径</b>' +
        '<span class="small">原始 <b id="dsRawCount">' + S.merge.rawCount + '</b> 条</span>' +
        '<span class="small muted">→ 去重后</span> <span class="small"><b id="dsUniqueCount">' + S.merge.uniqueCount + '</b> 条</span>' +
        '<span class="small muted">（重复送达已吸收 <b id="dsDupCount">' + S.merge.dupCount + '</b> 条，不重复计数）</span>' +
        (S.merge.invalidCount ? '<span class="small" style="color:var(--red)">无效事件 ' + S.merge.invalidCount + ' 条已跳过</span>' : '') +
        '</span>';
    }
    h += '<span class="grp small muted">重读时机：初载 / 重新激活 / 父窗口 demo.changed / 手动；不轮询</span>';
    if (S && S.loadedAt && S.status === 'ok') h += '<span data-dev-note class="grp small muted">本页最近读取于 ' + esc(new Date(S.loadedAt).toLocaleTimeString('zh-CN', { hour12: false })) + '（截图/复核用）· 原因 ' + esc(S.lastReason || '—') + '</span>';
    document.getElementById('simbar').innerHTML = h;
  }
  function renderBanner() {
    const S = A.ds ? A.ds : null;
    let h = '<b>演示边界</b>：本页是演示会话（GET <span class="mono">/demo/v1/state</span>）的只读投影，全部为本地种子与演示会话内存，模拟标识始终可见；' +
      '不连接真实服务、不转发旧端口、不启动真实定时器或真实作业、不回退旧原型模拟数据。作业与触发均从事件按 job_id / operation_id 投影，页面不写死业务结果。';
    if (S && S.status === 'error') {
      h += '<div class="note err" id="dsError" style="margin-top:6px"><b>读取演示会话失败</b>：' + esc(S.error) + '。' +
        (S.state ? '当前显示的是上次成功快照（revision ' + esc(String(S.loadedRevision)) + '，clock ' + esc(S.loadedClock || '—') + '），<b>不代表最新状态</b>。' : '尚未取得任何演示会话数据；页面不伪造/不回退模拟数据。') +
        ' 请确认 01 演示服务已提供同源 <span class="mono">GET /demo/v1/state</span> 后点「重读演示状态」。</div>';
    }
    document.getElementById('banner').innerHTML = h;
  }
  ui.render = function (opts) {
    opts = opts || {};
    renderSide();
    renderTop();
    renderDemoBar();
    renderBanner();
    const c = document.getElementById('content');
    c.innerHTML = '';
    const fn = A.views && A.views[ui.V.menu];
    if (fn) fn(c);
    if (opts.top) window.scrollTo(0, 0);
    else if (!opts.keepScroll) window.scrollTo(0, ui.V.scroll[ui.V.menu] || 0);
  };
  ui.rerender = function () { ui.render({ keepScroll: true }); };

  /* ---------- 术语悬停 ---------- */
  function bindTip() {
    const tip = document.getElementById('tip');
    document.addEventListener('mouseover', function (e) {
      const el = e.target.closest ? e.target.closest('.term') : null;
      if (!el) return;
      const t = A.TERMS && A.TERMS[el.getAttribute('data-term')];
      if (!t) return;
      tip.innerHTML = '<b>' + esc(t[0]) + '</b>' + esc(t[1]) + '<i>' + esc(t[2]) + '</i>';
      tip.hidden = false;
      const r = el.getBoundingClientRect();
      const w = Math.min(320, window.innerWidth - 20);
      let x = r.left;
      if (x + w > window.innerWidth - 10) x = window.innerWidth - w - 10;
      let y = r.bottom + 6;
      if (y + 90 > window.innerHeight) y = Math.max(8, r.top - 96);
      tip.style.left = Math.max(8, x) + 'px';
      tip.style.top = y + 'px';
      tip.style.width = w + 'px';
    });
    document.addEventListener('mouseout', function (e) {
      const el = e.target.closest ? e.target.closest('.term') : null;
      if (el) tip.hidden = true;
    });
  }

  /* ---------- 事件委托 ---------- */
  A.actions = A.actions || {};
  A.actions['menu-go'] = function (d) { ui.go(d.menu); };
  A.actions['ctx-back'] = function () { ui.back(); };
  A.actions['modal-ok'] = function () {
    const m = ui.M; if (!m) return;
    const vals = ui.readForm(ui.modalRoot());
    if (m.onOk) { const r = m.onOk(vals, ui.modalRoot()); if (r === false) return; }
    if (ui.M === m) ui.M = null;
    ui.renderOverlay();
  };
  A.actions['modal-cancel'] = function () { const m = ui.M; if (m && m.onCancel) m.onCancel(); ui.M = null; ui.renderOverlay(); };
  A.actions['modal-mask'] = function (d, el, ev) { if (ev.target === el) A.actions['modal-cancel'](); };
  A.actions['drawer-close'] = function () { ui.closeDrawer(); };
  A.actions['drawer-mask'] = function (d, el, ev) { if (ev.target === el) ui.closeDrawer(); };
  A.actions['d-refresh'] = function () {
    const btn = document.getElementById('btnRefresh');
    if (btn) { btn.disabled = true; btn.textContent = '读取中…'; }
    const p = (A.ds && A.ds.reload) ? A.ds.reload('manual') : Promise.resolve('error');
    Promise.resolve(p).then(function () {
      const S = A.ds;
      if (S.status === 'ok') ui.toast('已重读演示会话（revision ' + S.state.revision + '，去重后事件 ' + S.merge.uniqueCount + ' 条）', 'ok');
      else ui.toast('重读失败：' + S.error, 'err');
      ui.rerender();
    });
  };

  document.addEventListener('click', function (e) {
    const el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    const act = el.getAttribute('data-act');
    const fn = A.actions[act];
    if (!fn) return;
    if (act === 'modal-mask' || act === 'drawer-mask') { if (e.target !== el) return; }
    fn(el.dataset || {}, el, e);
  });
  document.addEventListener('change', function (e) {
    const el = e.target;
    if (!el || !el.getAttribute) return;
    const act = el.getAttribute('data-onchange');
    if (act && A.actions[act]) A.actions[act](el.dataset || {}, el, e);
  });
  document.addEventListener('input', function (e) {
    const el = e.target;
    if (!el || !el.getAttribute) return;
    const act = el.getAttribute('data-oninput');
    if (act && A.actions[act]) A.actions[act](el.dataset || {}, el, e);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    const el = e.target;
    if (!el || !el.getAttribute) return;
    const act = el.getAttribute('data-onenter');
    if (act && A.actions[act]) { e.preventDefault(); A.actions[act](el.dataset || {}, el, e); }
  });
  let scrollTimer = null;
  window.addEventListener('scroll', function () {
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () { ui.V.scroll[ui.V.menu] = window.scrollY || 0; ui.saveView(); }, 200);
  });

  A.views = A.views || {};
  bindTip();
})();