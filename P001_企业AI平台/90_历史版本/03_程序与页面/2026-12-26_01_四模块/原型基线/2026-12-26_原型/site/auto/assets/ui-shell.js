/* 自动化任务管理 · 四菜单交互原型 v1.0 · 外壳
 * 四菜单：任务管理（默认）、调度管理、运行管理、模板管理。
 * 统一左侧导航；跨页携带筛选与上下文；返回保留位置与未保存内容。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const ui = (A.ui = {});
  const esc = A.esc;

  ui.MENUS = [
    { id: 'tasks', name: '任务管理', hint: '创建 · 启停 · 触发器' },
    { id: 'schedule', name: '调度管理', hint: '日历 · 时间轴 · 列表' },
    { id: 'runs', name: '运行管理', hint: '监控 · 异常 · 补跑 · 核实' },
    { id: 'templates', name: '模板管理', hint: '版本 · 复用 · 引用影响' }
  ];

  ui.V = {
    menu: 'tasks',
    taskId: null, tplId: null, runId: null, occKey: null,
    tasks: { q: '', status: '', source: '', abnormal: false },
    schedule: { view: 'week', anchorMs: null, taskId: '', state: '', zoom: 1, tab: 'views' },
    runs: { q: '', kind: '', status: '', source: '', pending: false, taskId: '' },
    templates: { q: '', scope: 'public', usage: '', state: '' },
    scroll: { tasks: 0, schedule: 0, runs: 0, templates: 0 },
    unsaved: {},
    stack: []
  };
  try {
    const raw = window.sessionStorage.getItem(A.VIEW_KEY);
    if (raw) {
      const o = JSON.parse(raw);
      Object.keys(o || {}).forEach(function (k) {
        if (k === 'scroll') Object.assign(ui.V.scroll, o.scroll);
        else if (['tasks', 'schedule', 'runs', 'templates'].indexOf(k) >= 0) Object.assign(ui.V[k], o[k]);
        else ui.V[k] = o[k];
      });
    }
  } catch (e) { /* 视图恢复失败不影响功能 */ }
  ui.saveView = function () {
    try { window.sessionStorage.setItem(A.VIEW_KEY, JSON.stringify(ui.V)); } catch (e) { /* ignore */ }
  };
  ui.draft = function (key) { return ui.V.unsaved[key] || null; };
  ui.setDraft = function (key, obj) { ui.V.unsaved[key] = obj; ui.saveView(); };
  ui.clearDraft = function (key) { delete ui.V.unsaved[key]; ui.saveView(); };

  /* ---------- 徽标 ---------- */
  ui.badge = function (text, kind) { return '<span class="badge ' + (kind || 'b-gray') + '">' + esc(text) + '</span>'; };
  ui.taskStatusBadge = function (s) {
    const m = { draft: 'b-gray', enabled: 'b-green', paused: 'b-amber', disabled: 'b-gray', closed: 'b-red' };
    return ui.badge(A.label('taskStatus', s), m[s] || 'b-gray');
  };
  ui.jobStatusBadge = function (s) {
    const m = { accepted: 'b-blue', running: 'b-teal', cancel_requested: 'b-amber', cancelled: 'b-gray', succeeded: 'b-green', failed: 'b-red', unknown: 'b-amber' };
    return ui.badge(A.label('jobStatus', s), m[s] || 'b-gray');
  };
  ui.bizBadge = function (b) {
    const m = { applied: 'b-green', not_applied: 'b-gray', rejected: 'b-red', unknown: 'b-amber' };
    return ui.badge(A.label('bizResult', b), m[b] || 'b-gray');
  };
  ui.occBadge = function (s) {
    const m = { planned: 'b-blue', queued: 'b-violet', running: 'b-teal', done: 'b-green', failed: 'b-red', unknown: 'b-amber', skipped: 'b-gray', cancelled: 'b-gray', missed: 'b-amber', paused_missed: 'b-amber', suspended: 'b-amber' };
    return ui.badge(A.label('occState', s), m[s] || 'b-gray');
  };
  ui.kindBadge = function (k) {
    const m = { job: 'b-blue', node_receipt: 'b-violet', trigger_record: 'b-teal' };
    return ui.badge(A.label('runKind', k), m[k] || 'b-gray');
  };
  ui.tplStateBadge = function (s) {
    const m = { draft: 'b-gray', frozen: 'b-teal', published: 'b-green', archived: 'b-gray' };
    return ui.badge(A.label('tplState', s), m[s] || 'b-gray');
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
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 4200);
  };
  ui.ok = function (r, msg) {
    if (r && r.ok) { ui.toast(msg || '已完成', 'ok'); return true; }
    ui.toast((r && (r.reason || (r.errors && r.errors.join('；')))) || '操作未执行', 'err');
    return false;
  };

  /* ---------- 抽屉与弹窗 ---------- */
  ui.D = null; ui.M = null;
  ui.openDrawer = function (o) { ui.D = o; ui.renderOverlay(); };
  ui.closeDrawer = function () { if (ui.D && ui.D.onClose) ui.D.onClose(); ui.D = null; ui.renderOverlay(); };
  ui.openModal = function (o) { ui.M = o; ui.renderOverlay(); };
  ui.closeModal = function () { ui.M = null; ui.renderOverlay(); };
  ui.confirm = function (o) {
    ui.openModal({
      title: o.title || '请确认', html: o.html || '', okText: o.okText || '确认', cancelText: o.cancelText || '取消',
      wide: !!o.wide, onOk: o.onOk, extraFooter: o.extraFooter || '', hideOk: !!o.hideOk
    });
  };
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
      h += '<div class="mask" data-act="drawer-mask"><div class="drawer' + (ui.D.wide ? ' wide' : '') + '" id="drawer-root">' +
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
      menu: ui.V.menu, taskId: ui.V.taskId, tplId: ui.V.tplId, runId: ui.V.runId, occKey: ui.V.occKey,
      tasks: A.clone(ui.V.tasks), schedule: A.clone(ui.V.schedule), runs: A.clone(ui.V.runs), templates: A.clone(ui.V.templates),
      scroll: ui.V.scroll[ui.V.menu] || 0, label: ui.MENUS.find(function (m) { return m.id === ui.V.menu; }).name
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
    if (opts.taskId !== undefined) ui.V.taskId = opts.taskId;
    if (opts.tplId !== undefined) ui.V.tplId = opts.tplId;
    if (opts.runId !== undefined) ui.V.runId = opts.runId;
    if (opts.occKey !== undefined) ui.V.occKey = opts.occKey;
    if (opts.filter) {
      Object.keys(opts.filter).forEach(function (k) {
        if (ui.V[menu] && k in ui.V[menu]) ui.V[menu][k] = opts.filter[k];
      });
    }
    if (!opts.keep) { ui.V.taskId = null; ui.V.tplId = null; ui.V.runId = null; ui.V.occKey = null; }
    ui.D = null; ui.renderOverlay();
    ui.saveView();
    ui.render({ top: true });
  };
  ui.back = function () {
    const s = ui.V.stack.pop();
    if (!s) { ui.toast('没有可返回的位置'); return; }
    ui.V.menu = s.menu; ui.V.taskId = s.taskId; ui.V.tplId = s.tplId; ui.V.runId = s.runId; ui.V.occKey = s.occKey;
    ui.V.tasks = s.tasks; ui.V.schedule = s.schedule; ui.V.runs = s.runs; ui.V.templates = s.templates;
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
  function counts() {
    const st = A.state;
    const real = !!(A.real && A.real.enabled());
    return {
      tasks: (st.tasks || []).length,
      schedule: A.occ.list({ fromMs: A.now() - 7 * 86400000, toMs: A.now() + 30 * 86400000 }).length,
      runs: real ? (A.real.S.jobs ? A.real.S.jobs.length : '—') : (st.runs || []).length,
      templates: (st.templates || []).length
    };
  }
  function renderSide() {
    const c = counts();
    const realOn = !!(A.real && A.real.enabled());
    const pend = realOn ? 0 : A.run.pendingCount();
    let h = '<div class="brand"><b>自动化任务管理</b><span data-dev-note>四菜单交互原型 v' + esc(A.VERSION) + '</span></div>';
    ui.MENUS.forEach(function (m) {
      const extra = m.id === 'runs' && pend ? ' alert' : '';
      h += '<button class="menu-item' + (ui.V.menu === m.id ? ' active' : '') + '" data-act="menu-go" data-menu="' + m.id + '">' +
        '<span>' + esc(m.name) + '<br><span class="small muted">' + esc(m.hint) + '</span></span>' +
        '<span class="count' + extra + '">' + (m.id === 'runs' && pend ? pend + ' 待处理' : c[m.id]) + '</span></button>';
    });
    h += '<div class="side-foot">待处理：' + (realOn ? '—（真实模式只读）' : pend) + '<span data-dev-note><br>数据源：' + (realOn ? '运行管理=v3 隔离服务只读回查；其余=localStorage' : 'localStorage（' + esc(A.STORAGE_KEY) + '）') + '<br>基线：只读，未改动</span></div>';
    document.getElementById('side').innerHTML = h;
  }
  function renderTop() {
    const menu = ui.MENUS.find(function (m) { return m.id === ui.V.menu; }) || ui.MENUS[0];
    const chain = A.verifyAuditChain();
    let h = '<h1>' + esc(menu.name) + '</h1><span class="badge b-blue">任务配置模拟 · 作业可只读查询</span>' +
      '<span data-dev-note class="badge b-blue">隔离原型 v' + esc(A.VERSION) + '</span>' +
      '<span data-dev-note class="badge b-gray">只读基线 v3 隔离副本</span>' +
      '<span class="badge ' + (chain.valid ? 'b-green' : 'b-red') + '">审计链 ' + (chain.valid ? '自检通过' : '断裂 @' + chain.brokenSeq) + ' · ' + chain.count + ' 条</span>';
    if (ui.hasBack()) {
      h += '<button class="btn small" data-act="ctx-back">← 返回原位置：' + esc(ui.backLabel()) + '</button>';
    }
    h += '<span class="spacer"></span>' +
      '<button class="btn small" data-act="open-pack">加载演示场景（模拟）</button>' +
      '<button class="btn small" data-act="reset-state">清空为隔离空库</button>';
    document.getElementById('topbar').innerHTML = h;
  }
  function renderSim() {
    const sim = A.state.sim;
    const tz = A.DEFAULT_TZ;
    let h = '<span class="grp"><b>模拟时钟</b><span class="mono">' + esc(A.fmt(sim.nowMs, tz)) + '</span>' +
      '<span class="muted">（' + esc(tz) + '）</span>' +
      '<button class="btn small" data-act="clock-set">设置</button>' +
      '<button class="btn small" data-act="clock-plus" data-ms="3600000">+1 小时</button>' +
      '<button class="btn small" data-act="clock-plus" data-ms="86400000">+1 天</button>' +
      '<button class="btn small' + (sim.clockMode === 'real' ? ' active' : '') + '" data-act="clock-real">跟随本机时间</button></span>';
    h += '<span class="grp"><b>模拟回执</b><select class="select" data-onchange="sim-receipt">' +
      A.ENUM.receiptBehavior.map(function (o) {
        return '<option value="' + esc(o.v) + '"' + (sim.receiptBehavior === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>';
      }).join('') + '</select></span>';
    h += '<span class="grp"><b>执行器回执</b><select class="select" data-onchange="sim-feedback">' +
      A.ENUM.executorFeedback.map(function (o) {
        return '<option value="' + esc(o.v) + '"' + (sim.executorFeedback === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>';
      }).join('') + '</select></span>';
    h += '<span class="grp"><label class="inline"><input type="checkbox" data-onchange="sim-downtime"' + (sim.forcedDowntime ? ' checked' : '') + '> 平台强制停机</label></span>';
    h += '<span data-dev-note class="grp muted">模拟功能与真实联调分栏：本页全部为模拟，未接真实调度、资源锁与下游对账</span>';
    document.getElementById('simbar').innerHTML = h;
  }
  function renderBanner() {
    const st = A.state;
    let h = '<b>演示边界</b>：本原型为隔离副本，未连接任何真实系统、不读取基线库、不改基线文件；写入类动作仅以模拟呈现。';
    if (A.real && A.real.enabled()) {
      h += '<b> 真实模式已开启（仅运行管理）</b>：运行管理改为对 v3 隔离服务的只读回查（不回退模拟数据）；任务管理 / 调度管理 / 模板管理仍为原型演示数据。';
    }
    if (st.meta.demoLoadedAt) {
      h += '当前含<b>显式加载的演示场景</b>（' + esc((st.meta.packs || []).join('、') || '—') + '，加载于 ' + esc(A.fmt(new Date(st.meta.demoLoadedAt).getTime(), A.DEFAULT_TZ)) + '）。';
    } else {
      h += '当前<b>未加载演示场景</b>：空库或自建数据，系统不会自动填充。';
    }
    h = '<span data-dev-note>' + h + '</span>';
    if (!A.storage.available) h += ' <b>本地存储不可用</b>：刷新将丢失本次修改。';
    document.getElementById('banner').innerHTML = h;
  }
  ui.render = function (opts) {
    opts = opts || {};
    renderSide();
    renderTop();
    renderSim();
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
      const t = A.TERMS[el.getAttribute('data-term')];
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
  A.actions['open-pack'] = function () { ui.openPackModal(); };
  A.actions['reset-state'] = function () {
    ui.confirm({
      title: '清空为隔离空库',
      html: '<div class="note warn">将清除本原型在浏览器本地保存的全部数据（任务、模板、期次、运行、批量与审计），用于从空白开始走查。只影响本隔离副本。</div>',
      okText: '清空',
      onOk: function () {
        A.reset();
        ui.V.taskId = ui.V.tplId = ui.V.runId = ui.V.occKey = null;
        ui.V.unsaved = {}; ui.V.stack = [];
        ui.saveView();
        ui.toast('已清空为隔离空库', 'ok');
      }
    });
  };
  A.actions['clock-set'] = function () {
    ui.openModal({
      title: '设置模拟时钟',
      html: '<div class="note">时钟只影响本原型的预览、排期与宽限判定，不改变任何真实系统时间。</div>' +
        ui.field('日期时间（' + A.DEFAULT_TZ + '）', 'clock.dt', { def: A.fmt(A.now(), A.DEFAULT_TZ) }),
      okText: '应用',
      onOk: function (v) {
        const L = A.parseDateTime(v['clock.dt']);
        if (!L) { ui.toast('格式应为 YYYY-MM-DD HH:MM', 'err'); return false; }
        const u = A.fromLocal(A.DEFAULT_TZ, L);
        if (u.kind === 'gap') { ui.toast('该本地时刻不存在（夏令时缺失）', 'err'); return false; }
        A.state.sim.clockMode = 'sim';
        A.setNow(u.utc);
        ui.toast('模拟时钟已更新', 'ok');
        ui.rerender();
      }
    });
  };
  A.actions['clock-plus'] = function (d) { A.advanceClock(Number(d.ms)); ui.rerender(); };
  A.actions['clock-real'] = function () {
    A.state.sim.clockMode = A.state.sim.clockMode === 'real' ? 'sim' : 'real';
    if (A.state.sim.clockMode === 'real') A.setNow(Date.now()); else A.setNow(A.SIM0);
    ui.rerender();
  };
  A.actions['sim-receipt'] = function (d, el) { A.state.sim.receiptBehavior = el.value; A.persist(); ui.toast('模拟回执行为：' + A.label('receiptBehavior', el.value)); };
  A.actions['sim-feedback'] = function (d, el) { A.state.sim.executorFeedback = el.value; A.persist(); };
  A.actions['sim-downtime'] = function (d, el) {
    A.state.sim.forcedDowntime = el.checked;
    A.audit('sim_forced_downtime', 'platform', 'forced_downtime', null, { after: { on: el.checked } });
    A.persist();
    ui.rerender();
  };

  ui.openPackModal = function () {
    const loaded = A.state.meta.packs || [];
    ui.openModal({
      title: '加载演示场景（全部为隔离模拟数据）',
      wide: true,
      html: '<div class="note warn">场景可单独加载；加载后写入本原型本地副本，不连接任何真实系统。已加载的场景不会重复加载。</div>' +
        '<div class="stack" style="margin-top:10px">' + A.demo.PACKS.map(function (p) {
          const done = loaded.indexOf(p.id) >= 0;
          return '<div class="card tight"><div class="row"><b>' + esc(p.name) + '</b>' +
            (done ? ui.badge('已加载', 'b-green') : '') + '<span class="grow"></span>' +
            '<button class="btn small primary" data-act="pack-load" data-pack="' + esc(p.id) + '"' + (done ? ' disabled' : '') + '>加载</button></div>' +
            '<div class="small muted">' + esc(p.desc) + '</div></div>';
        }).join('') + '</div>',
      hideOk: true, cancelText: '关闭'
    });
  };
  A.actions['pack-load'] = function (d) {
    const r = A.demo.load(d.pack);
    if (!ui.ok(r, '已加载场景：' + (r.pack && r.pack.name))) return;
    ui.M = null; ui.renderOverlay();
    ui.rerender();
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
  let scrollTimer = null;
  window.addEventListener('scroll', function () {
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () { ui.V.scroll[ui.V.menu] = window.scrollY || 0; ui.saveView(); }, 200);
  });

  A.views = A.views || {};
  bindTip();
})();