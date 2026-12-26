/* ============================================================================
 * 任务 23B · 共策台首页与门户交互组件
 * 文件：assets/council-portal.js
 * 导出：window.CouncilPortal.mount(host, snapshot, actions) -> { update, destroy, sceneHost }
 *
 * 边界：
 *   - 只读 snapshot、只发 actions.send；不写存储、不读业务全局、不调 C。
 *   - 首页、62px 窄栏、展开导航、桌边底册、共识抽屉、定版弹层归本组件。
 *   - 工作区画布由 C 在 sceneHost 内渲染；sceneHost 一经创建不再被替换。
 *   - 示例只出现在输入框占位；无草稿不伪造桌上记录；零异常不显示红点。
 * ==========================================================================*/
(function (g) {
  'use strict';

  /* ---------- 基础工具 ---------- */
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function clone(o) { return o === undefined || o === null ? o : JSON.parse(JSON.stringify(o)); }
  function flat(s) { return String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function svg(inner) { return '<svg class="cp23-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>'; }
  var ICON = {
    mug: svg('<path d="M5 8h11v7a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"></path><path d="M16 9h1.5a2.5 2.5 0 0 1 0 5H16"></path><path d="M8 3.5c0 1 1 1 1 2M11.5 3c0 1 1 1 1 2"></path>'),
    bars: svg('<path d="M4 6h16M4 12h16M4 18h16"></path>'),
    layers: svg('<path d="M12 3 3 8l9 5 9-5z"></path><path d="M3 13l9 5 9-5"></path>'),
    bookmark: svg('<path d="M6 3h12v18l-6-4.5L6 21z"></path>'),
    chart: svg('<path d="M4 19h16"></path><path d="M6 16V9M11 16V5M16 16v-5"></path>'),
    gear: svg('<circle cx="12" cy="12" r="3"></circle><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.2 5.2l2.1 2.1M16.7 16.7l2.1 2.1M18.8 5.2l-2.1 2.1M7.3 16.7l-2.1 2.1"></path>'),
    user: svg('<circle cx="12" cy="12" r="9"></circle><circle cx="12" cy="10" r="3"></circle><path d="M6.6 18.9a6 6 0 0 1 10.8 0"></path>'),
    seedling: svg('<path d="M12 21v-8"></path><path d="M12 13c0-3 2-5 6-5 0 4-2.5 5-6 5z"></path><path d="M12 13C12 10 10 8 6 8c0 4 2.5 5 6 5z"></path>'),
    pen: svg('<path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path>'),
    feather: svg('<path d="M20 4c-6 0-10 4-10 10v6"></path><path d="M10 14h6"></path><path d="M4 20l6-6"></path>'),
    tree: svg('<path d="M12 3v18"></path><path d="M12 8l4-3M12 12l4-3M12 16l4-3"></path>'),
    warn: svg('<circle cx="12" cy="12" r="9"></circle><path d="M12 7.5v6"></path><circle cx="12" cy="16.5" r=".9" fill="currentColor" stroke="none"></circle>'),
    x: svg('<path d="M6 6l12 12M18 6L6 18"></path>'),
    check: svg('<path d="M5 13l4 4L19 7"></path>'),
    left: svg('<path d="M15 5l-7 7 7 7"></path>'),
    comments: svg('<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4L7 21l.5-3.4A8.4 8.4 0 1 1 21 11.5z"></path>'),
    scroll: svg('<path d="M7 4h9a2 2 0 0 1 2 2v12a2 2 0 0 0 2 2H8a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1z"></path><path d="M9 8h5M9 12h5"></path>'),
    wrench: svg('<path d="M15 4a5 5 0 0 0-4.6 7L4 17.4V20h2.6l6.4-6.4A5 5 0 0 0 20 9l-3 3-2-2z"></path>'),
    plus: svg('<path d="M12 5v14M5 12h14"></path>'),
    up: svg('<path d="M12 19V5M6 11l6-6 6 6"></path>'),
    clock: svg('<circle cx="12" cy="12" r="9"></circle><path d="M12 7.5V12l3 2"></path>')
  };

  function relTime(iso) {
    var t = Date.parse(String(iso || ''));
    if (isNaN(t)) return '';
    var d = Date.now() - t;
    if (d < 0) d = 0;
    if (d < 60000) return '刚刚';
    if (d < 3600000) return Math.floor(d / 60000) + ' 分钟前';
    if (d < 86400000) return Math.floor(d / 3600000) + ' 小时前';
    if (d < 604800000) return Math.floor(d / 86400000) + ' 天前';
    var dt = new Date(t);
    return (dt.getMonth() + 1) + '月' + dt.getDate() + '日';
  }
  function statusClass(state) {
    var t = String(state || '');
    if (/异常|失败|错误|阻塞/.test(t)) return 'bad';
    if (/部分|受限|待|未就绪|警告/.test(t)) return 'warn';
    if (/就绪|正常|完成|已启用|通过/.test(t)) return 'ok';
    return 'draft';
  }
  function initials(user) {
    var u = flat(user);
    if (!u) return '';
    var m = u.match(/[A-Za-z]/g);
    if (m && m.length) return m.slice(0, 2).join('').toUpperCase();
    return u.slice(0, 1);
  }
  var KIND_LABEL = { seed: '缘起', trunk: '主干', question: '问题拆解', path: '策略路径', factor: '考量', premise: '前提', risk: '风险/代价', action: '可试小步', step: '可试小步', root: '缘起' };

  /* ========================================================================
   * mount
   * ======================================================================*/
  function mount(host, snapshot, actions) {
    if (!host || !host.nodeType) throw new Error('CouncilPortal.mount：缺少宿主节点');
    var st = {
      snapshot: snapshot || null, destroyed: false, stack: [], hostPanel: '',
      seedText: '', seedTouched: false, growText: '', growTouched: false,
      feedback: null, lastKey: '', lastAt: 0
    };
    var root = document.createElement('div');
    root.className = 'cp23-root';
    root.setAttribute('data-cp23-root', '1');
    host.appendChild(root);

    /* 稳定容器：仅创建一次，update 不替换 */
    root.innerHTML =
      '<div class="cp23-ambient a"></div><div class="cp23-ambient b"></div><div class="cp23-ambient c"></div>' +
      '<aside class="cp23-rail" data-cp23-region="rail" role="navigation" aria-label="共策台窄栏"></aside>' +
      '<div class="cp23-shell">' +
        '<div class="cp23-home" data-cp23-region="home"></div>' +
        '<div class="cp23-scene" data-cp23-region="scene">' +
          '<div class="cp23-scenehost" data-cp23-scene="1"></div>' +
        '</div>' +
      '</div>' +
      '<div class="cp23-mask" data-cp23-region="mask"></div>' +
      '<aside class="cp23-navdrawer" data-cp23-region="nav" role="dialog" aria-label="展开导航"></aside>' +
      '<aside class="cp23-rightdrawer" data-cp23-region="ledger" role="dialog" aria-label="桌边底册"></aside>' +
      '<aside class="cp23-rightdrawer wide cp23-grow" data-cp23-region="grow" role="dialog" aria-label="与 AI 共识"></aside>' +
      '<aside class="cp23-rightdrawer" data-cp23-region="settings" role="dialog" aria-label="设置"></aside>' +
      '<div class="cp23-final-overlay" data-cp23-region="finalmask"></div>' +
      '<div class="cp23-final" data-cp23-region="final" role="dialog" aria-label="定版"></div>' +
      '<div class="cp23-toast" data-cp23-region="toast" role="status" aria-live="polite"></div>';

    var sceneHost = root.querySelector('[data-cp23-scene="1"]');
    var region = {};
    Array.prototype.forEach.call(root.querySelectorAll('[data-cp23-region]'), function (el) { region[el.getAttribute('data-cp23-region')] = el; });

    function alive() { return !st.destroyed && !!root; }
    function snap() { return st.snapshot || {}; }
    function page() { return snap().page === 'work' ? 'work' : 'home'; }
    function drafts() { return Array.isArray(snap().drafts) ? snap().drafts : []; }
    function draft() { return snap().draft || null; }
    function ledger() { return snap().ledger || null; }
    function abnormalCount() { var L = ledger(); return L && typeof L.abnormalCount === 'number' ? L.abnormalCount : null; }
    function topPanel() { return st.stack.length ? st.stack[st.stack.length - 1] : ''; }
    function setFeedback(tone, text) { st.feedback = text ? { tone: tone || 'info', text: text, at: Date.now() } : null; }

    /* ---------- 动作 ---------- */
    function send(payload) {
      if (!alive()) return Promise.resolve({ ok: false, message: '实例已销毁' });
      if (!actions || typeof actions.send !== 'function') { setFeedback('warn', '未连接宿主：仅本地展示，动作未提交。'); render(); return Promise.resolve({ ok: false }); }
      var p = payload || {};
      var key = [p.type, p.name, p.view, p.tab, p.draftId, p.nodeId, p.candidateId, p.versionId, p.mode, p.text].map(function (x) { return String(x === undefined ? '' : x); }).join('|');
      var now = Date.now();
      if (key === st.lastKey && now - st.lastAt < 320) return Promise.resolve({ ok: false, message: '' });
      st.lastKey = key; st.lastAt = now;
      var r;
      try { r = actions.send(p); } catch (e) { r = Promise.reject(e); }
      return Promise.resolve(r).then(function (res) {
        if (!alive()) return res || { ok: false };
        if (res && res.snapshot) st.snapshot = res.snapshot;
        /* 面板开关成功不再重复提示；失败与真实动作如实反馈 */
        var quiet = res && res.ok && p.type === 'panel';
        if (res && res.message && !quiet) setFeedback(res.ok ? 'ok' : 'warn', res.message);
        else if (res && !res.ok && !res.message) setFeedback('warn', '宿主未接受本次操作');
        render();
        return res;
      }, function (e) {
        if (!alive()) return { ok: false };
        setFeedback('bad', '未提交成功：' + ((e && e.message) || String(e)) + '（输入已保留）');
        render();
        return { ok: false, message: '未提交成功' };
      });
    }
    function openPanel(name) {
      if (!name) return closeTop();
      if (topPanel() === name) return Promise.resolve({ ok: true, message: '' });
      st.stack.push(name);
      render();
      return send({ type: 'panel', revision: snap().revision, name: name });
    }
    /* Esc / 遮罩 / 关闭：只关闭顶层 */
    function closeTop() {
      var frozen = st.stack.slice();
      st.stack.pop();
      render();
      var back = frozen.length;   /* 顶层是 frozen[len-1]，关闭后回到 frozen[len-2] */
      return send({ type: 'panel', revision: snap().revision, name: back > 1 ? frozen[back - 2] : '' });
    }

    /* ---------- 渲染 ---------- */
    function render() {
      if (!alive()) return;
      var a = document.activeElement, focusKey = null, selStart = null, selEnd = null;
      if (a && root.contains(a) && a.getAttribute) {
        focusKey = a.getAttribute('data-cp23-focus');
        try { if (focusKey && a.selectionStart !== undefined) { selStart = a.selectionStart; selEnd = a.selectionEnd; } } catch (e) { }
      }
      region.rail.innerHTML = railHtml();
      region.home.innerHTML = homeHtml();
      region.nav.innerHTML = navHtml();
      region.ledger.innerHTML = ledgerHtml();
      region.grow.innerHTML = growHtml();
      region.settings.innerHTML = settingsHtml();
      region.final.innerHTML = finalHtml();
      region.scene.classList.toggle('entering', page() === 'work');
      region.home.classList.toggle('leaving', page() === 'work');
      region.mask.classList.toggle('open', st.stack.length > 0);
      /* 栈内各层都保持打开：Esc / 关闭只收起顶层，下层仍在 */
      region.nav.classList.toggle('open', st.stack.indexOf('nav') >= 0);
      region.ledger.classList.toggle('open', st.stack.indexOf('ledger') >= 0);
      region.grow.classList.toggle('open', st.stack.indexOf('grow') >= 0);
      region.settings.classList.toggle('open', st.stack.indexOf('settings') >= 0);
      region.finalmask.classList.toggle('open', topPanel() === 'final' || topPanel() === 'done');
      region.final.classList.toggle('open', topPanel() === 'final' || topPanel() === 'done');
      var f = st.feedback;
      region.toast.className = 'cp23-toast' + (f && f.text ? ' show ' + esc(f.tone) : '');
      region.toast.textContent = f && f.text ? f.text : '';
      if (focusKey) {
        var el = root.querySelector('[data-cp23-focus="' + focusKey.replace(/"/g, '\\"') + '"]');
        if (el) { try { el.focus({ preventScroll: true }); if (selStart !== null && el.setSelectionRange) el.setSelectionRange(selStart, selEnd); } catch (e) { } }
      }
    }

    function railHtml() {
      var s = snap(), mut = abnormalCount();
      var homeOn = page() === 'home';
      function btn(id, icon, tip, on, badge) {
        return '<button class="cp23-rail-btn' + (on ? ' active' : '') + '" type="button" data-cp23-act="rail" data-cp23-id="' + esc(id) + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '">' +
          icon + (badge ? '<span class="cp23-badge"></span>' : '') + '<span class="cp23-tip">' + esc(tip) + '</span></button>';
      }
      var ini = initials(s.user);
      var avatar = '<button class="cp23-avatar" type="button" data-cp23-act="rail" data-cp23-id="profile" title="' + (ini ? esc(s.user) : '当前用户') + '" aria-label="当前用户">' +
        (ini ? esc(ini) : ICON.user) + '</button>';
      return '<div class="cp23-rail-logo" aria-hidden="true">策</div>' +
        btn('home', ICON.mug, '共策台', homeOn) +
        btn('nav', ICON.bars, '展开导航', topPanel() === 'nav') +
        btn('ledger', ICON.layers, '桌边底册 · 引擎与建模状态', topPanel() === 'ledger', !!(mut && mut > 0)) +
        btn('assets', ICON.bookmark, '策略资产', false) +
        btn('board', ICON.chart, '经营看板', false) +
        '<div class="cp23-rail-spacer"></div>' +
        btn('settings', ICON.gear, '设置', topPanel() === 'settings') +
        avatar;
    }

    function homeHtml() {
      var s = snap(), mut = abnormalCount(), ds = drafts();
      var pill = '';
      if (mut === null) pill = '<span class="cp23-warn-ico" aria-hidden="true">' + ICON.clock + '</span><span><b>桌边底册</b> · 状态未知</span>';
      else if (mut > 0) pill = '<span class="cp23-warn-ico" aria-hidden="true">' + ICON.warn + '</span><span><b>桌边底册</b> · ' + esc(mut) + ' 项异常（不挡推演）</span>';
      else pill = '<span class="cp23-warn-ico" aria-hidden="true">' + ICON.check + '</span><span><b>桌边底册</b> · 未见异常</span>';
      var dom = [flat(s.domain), flat(s.space)].filter(Boolean).join(' · ');
      var sorted = ds.slice().sort(function (x, y) { return (Date.parse(y.updatedAt) || 0) - (Date.parse(x.updatedAt) || 0); }).slice(0, 3);
      var cards = sorted.map(function (d, i) { return cardHtml(d, i); }).join('');
      var listBlock = sorted.length
        ? '<div class="cp23-section-caption"><h3>' + ICON.tree + ' 桌上还摊着几页推演</h3>' +
          '<span class="cp23-caption-note">点开任意一页，可切换「生长树 / 策略网」并查看思路时序线</span></div>' +
          '<section class="cp23-grid">' + cards + '</section>'
        : '';
      return '<header class="cp23-topbar">' +
          '<div class="cp23-brand"><div class="cp23-brand-text"><h1>共策台</h1>' +
            '<span>AI采购与供应链策略平台 · 咖啡还热，想法慢慢长成一棵树</span></div>' +
            (dom ? '<span class="cp23-domain-pill">' + esc(dom) + '</span>' : '') +
          '</div>' +
          '<div class="cp23-top-right"><button class="cp23-quiet-btn" type="button" data-cp23-act="panel" data-cp23-id="nav">' + ICON.bars + ' 展开导航</button></div>' +
        '</header>' +
        '<main class="cp23-stage">' +
          '<section class="cp23-opening">' +
            '<div class="cp23-eyebrow">' + ICON.seedling + ' 推演时是树，沉淀后是网，中间有一条思路时序线</div>' +
            '<h2>放下半句话，<em>让它自己长出枝桠与思路轨迹</em></h2>' +
            '<p>不挑工具、不赶事项。先看它往哪长，再顺手修剪；底册里的指标、本体与规则，会安静地供推演挂载。</p>' +
            '<div class="cp23-seed-box">' +
              '<div class="cp23-seed-label"><span>' + ICON.pen + ' 起个头，或只丢一个模糊念头</span><span>可随时停下</span></div>' +
              '<textarea class="cp23-seed-input" data-cp23-role="seed" data-cp23-focus="seed" placeholder="比如：如果华东区交货再慢一周，除了催交还能做什么？">' + esc(st.seedText) + '</textarea>' +
              '<div class="cp23-seed-footer">' +
                '<span class="cp23-seed-hint">' + ICON.feather + ' 先在树里推演，再进网里看关系与思路时序</span>' +
                '<button class="cp23-start" type="button" data-cp23-act="start">轻轻开始</button>' +
              '</div>' +
            '</div>' +
          '</section>' + listBlock +
        '</main>' +
        '<div class="cp23-pill-status" role="button" tabindex="0" data-cp23-act="panel" data-cp23-id="ledger">' + pill + '</div>';
    }
    function cardHtml(d, i) {
      var glow = ['blue', 'warm', 'sage'][i % 3];
      var bits = [];
      if (d.branchCount) bits.push('已长出 ' + d.branchCount + ' 条主枝');
      if (d.conflictCount) bits.push(d.conflictCount + ' 处冲突');
      var status = bits.length ? bits.join(' · ') : ('已生长 ' + (d.count || 0) + ' 个考量');
      var hint = d.conflictCount ? '走进推演' : ((d.branchCount || 0) >= 2 ? '继续长' : '看看怎么长');
      return '<article class="cp23-card" role="button" tabindex="0" data-cp23-act="resume" data-cp23-id="' + esc(d.id) + '" aria-label="' + esc(d.title) + '">' +
        '<span class="cp23-glow ' + glow + '" aria-hidden="true"></span>' +
        '<div class="cp23-card-status"><span class="cp23-state-dot"><i></i> ' + esc(status) + '</span><span class="cp23-card-hint">' + esc(hint) + ' →</span></div>' +
        '<h4>' + esc(flat(d.title) || '未命名草稿') + '</h4>' +
        (flat(d.summary) ? '<div class="cp23-whisper">' + esc(d.summary) + '</div>' : '') +
        '<div class="cp23-card-bottom"><span>已生长 ' + esc(d.count || 0) + ' 个考量</span><span>' + esc(relTime(d.updatedAt)) + '</span></div>' +
        '</article>';
    }

    function navHtml() {
      var s = snap(), menu = Array.isArray(s.menu) ? s.menu : [];
      var curView = s.view, curTab = s.tab;
      var body = menu.map(function (group) {
        var nm = flat(group && group.name);
        var head = nm ? '<div class="cp23-navgroup">' + esc(nm) + '</div>' : '';
        var items = ((group && group.items) || []).map(function (it) {
          if (it.page) {
            var pg = String(it.page || '');
            return '<button class="cp23-navitem" type="button" data-cp23-act="page" data-cp23-page="' + esc(pg) + '">' +
              '<span class="cp23-dot"></span><span class="cp23-label">' + esc(it.label) + '</span></button>';
          }
          var view = String(it.view || ''), tab = String(it.tab || '');
          var active = (page() === 'home' && view === 'ai' && !tab) || (curView === view && String(curTab || '') === tab && page() !== 'home');
          return '<button class="cp23-navitem' + (active ? ' active' : '') + '" type="button" data-cp23-act="navigate" data-cp23-view="' + esc(view) + '" data-cp23-tab="' + esc(tab) + '">' +
            '<span class="cp23-dot"></span><span class="cp23-label">' + esc(it.label) + '</span></button>';
        }).join('');
        return head + items;
      }).join('');
      return '<div class="cp23-drawer-head"><div><h3>AI采购与供应链策略平台</h3><p>原菜单与分组全部保留</p></div>' +
          '<button class="cp23-icon-btn" type="button" data-cp23-act="close" aria-label="关闭导航">' + ICON.x + '</button></div>' +
        '<div class="cp23-navscroll">' + (body || '<div class="cp23-empty-note">当前快照没有可用的菜单项。</div>') + '</div>';
    }

    function ledgerHtml() {
      var L = ledger();
      if (!L) return '<div class="cp23-drawer-head"><div><h3>桌边底册 · 引擎与建模状态</h3><p>尚未取到状态</p></div>' +
        '<button class="cp23-icon-btn" type="button" data-cp23-act="close" aria-label="关闭底册">' + ICON.x + '</button></div>' +
        '<div class="cp23-body"><div class="cp23-note">当前快照没有底册数据：不冒充就绪，也不伪造异常。</div></div>';
      var mut = abnormalCount();
      var items = (L.items || []).map(function (it) {
        var btnLabel = it.abnormal ? '去处理' : '去维护';
        var btn = '';
        if (it.page) {
          btn = '<button class="cp23-btn" type="button" data-cp23-act="page" data-cp23-page="' + esc(it.page) + '">' + btnLabel + '</button>';
        } else if (it.view) {
          btn = '<button class="cp23-btn" type="button" data-cp23-act="navigate" data-cp23-view="' + esc(it.view) + '" data-cp23-tab="' + esc(it.tab || '') + '">' + btnLabel + '</button>';
        }
        return '<div class="cp23-ledger-card"><div>' +
            (flat(it.no) ? '<div class="cp23-n">' + esc(it.no) + '</div>' : '') +
            '<div class="cp23-t">' + esc(flat(it.title) || '—') + '</div>' +
            '<div class="cp23-d">' + esc(flat(it.detail) || '') + '</div></div>' +
          '<div class="cp23-ledger-side">' +
            '<span class="cp23-status-tag ' + statusClass(it.state) + '">' + esc(flat(it.state) || '未知') + '</span>' +
            btn +
          '</div></div>';
      }).join('');
      var firstBad = (L.items || []).filter(function (it) { return it.abnormal && (it.view || it.page); })[0];
      return '<div class="cp23-drawer-head"><div><h3>桌边底册 · 引擎与建模状态</h3>' +
          '<p>三引擎严格递进：上游未就绪时下游标记阻塞，不冒充有效结果。' +
          (flat(L.source) ? '（来源：' + esc(flat(L.source)) + '）' : '') + '</p></div>' +
        '<button class="cp23-icon-btn" type="button" data-cp23-act="close" aria-label="关闭底册">' + ICON.x + '</button></div>' +
        '<div class="cp23-body">' +
          '<div class="cp23-note">底册异常不会直接打断你的草稿推演；但当推演引用到受影响资产时，节点会标「待确认/草稿」，定版发布前再校验。</div>' +
          (items || '<div class="cp23-empty-note">底册里还没有状态项。</div>') +
        '</div>' +
        '<div class="cp23-drawer-foot">' +
          '<button class="cp23-btn" type="button" data-cp23-act="navigate" data-cp23-view="strategya" data-cp23-tab="assets">' + ICON.bookmark + ' 策略资产</button>' +
          (mut && firstBad ? '<button class="cp23-btn primary" type="button" ' +
            (firstBad.page ? 'data-cp23-act="page" data-cp23-page="' + esc(firstBad.page) + '"' :
              'data-cp23-act="navigate" data-cp23-view="' + esc(firstBad.view) + '" data-cp23-tab="' + esc(firstBad.tab || '') + '"') +
            '>' + ICON.wrench + ' 去处理异常</button>' : '') +
        '</div>';
    }

    function settingsHtml() {
      var pd = snap().panelData || {};
      var items = (pd.settings && pd.settings.items) || [];
      return '<div class="cp23-drawer-head"><div><h3>设置</h3><p>只列出当前实际可用的项</p></div>' +
          '<button class="cp23-icon-btn" type="button" data-cp23-act="close" aria-label="关闭设置">' + ICON.x + '</button></div>' +
        '<div class="cp23-body">' + (items.length ? items.map(function (it) {
          return '<div class="cp23-ledger-card"><div><div class="cp23-t">' + esc(flat(it.label) || '—') + '</div>' +
            '<div class="cp23-d">' + esc(flat(it.detail) || '') + '</div></div>' +
            '<span class="cp23-status-tag ' + statusClass(it.value) + '">' + esc(flat(it.value) || '未知') + '</span></div>';
        }).join('') : '<div class="cp23-empty-note">当前没有可配置项。</div>') + '</div>';
    }

    function growHtml() {
      if (page() !== 'work') return '';
      var pd = snap().panelData || {}, gdata = pd.grow || null;
      var nodesMap = {};
      ((draft() && draft().nodes) || []).forEach(function (n) { nodesMap[n.id] = n; });
      var node = gdata && nodesMap[gdata.nodeId] ? nodesMap[gdata.nodeId] : null;
      var head = '<div class="cp23-drawer-head"><div><h3>' + ICON.comments + ' 与 AI 共识：这一步还长不长</h3><p>先判断缺什么，再决定是否生成新节点</p></div>' +
        '<button class="cp23-icon-btn" type="button" data-cp23-act="close" aria-label="关闭共识抽屉">' + ICON.x + '</button></div>';
      var nodeCard = node ? '<div class="cp23-node-card"><div class="cp23-k">当前讨论节点 · ' + esc(KIND_LABEL[node.kind] || node.kind || '节点') + '</div>' +
        '<div class="cp23-t">' + esc(flat(node.title) || '—') + '</div>' +
        '<div class="cp23-d">' + esc(flat(node.summary) || flat(node.detail) || '') + '</div></div>'
        : '<div class="cp23-node-card"><div class="cp23-k">当前讨论节点</div><div class="cp23-d">还没有选定节点：在画布上选一个节点，或直接用「与 AI 共识再长一步」。</div></div>';
      var verdict = '';
      if (gdata && gdata.verdict) {
        var v = gdata.verdict;
        verdict = '<div class="cp23-verdict ' + (v.allow ? 'can' : 'cannot') + '">' +
          '<div class="cp23-verdict-title">' + (v.allow ? ICON.seedling + ' 可以再长一步' : ICON.warn + ' 建议先不再长') +
            (v.kind ? '<span class="cp23-source-tag">' + esc(KIND_LABEL[v.kind] || v.kind) + '</span>' : '') +
            (v.source ? '<span class="cp23-source-tag">' + esc(v.source) + '</span>' : '') + '</div>' +
          '<div>' + esc(flat(v.reason) || '') + '</div>' +
          (flat(v.suggestion) ? '<div class="cp23-suggest"><button class="cp23-suggest-item" type="button" data-cp23-act="propose" data-cp23-id="' + esc(flat(v.suggestion)) + '" data-cp23-kind="' + esc(flat(v.kind) || '') + '">' + esc(flat(v.suggestion)) + '</button></div>' : '') +
          '</div>';
      } else {
        verdict = '<div class="cp23-verdict cannot"><div class="cp23-verdict-title">' + ICON.warn + ' 还没有判定</div>' +
          '<div>先写下这一步的补充情况或顾虑，再发起判定；未接语言服务时按规则建议处理，不会冒充模型结论。</div></div>';
      }
      var cand = '';
      if (gdata && gdata.candidate) {
        var c = gdata.candidate;
        cand = '<div class="cp23-candidate">' +
          '<div class="cp23-c-type">' + esc(KIND_LABEL[c.kind] || c.kind || '候选') + ' · ' + esc(c.status || '待确认') + '</div>' +
          '<div class="cp23-c-title">' + esc(flat(c.title) || '') + '</div>' +
          '<div class="cp23-c-desc">' + esc(flat(c.detail) || flat(c.summary) || '') + '</div>' +
          '<div class="cp23-refs">依据：' + esc((c.refs || []).length ? (c.refs || []).map(function (r) { return flat(r.title || r.id) + (r.version ? '@' + r.version : '') + (r.state ? '（' + r.state + '）' : ''); }).join('；') : '暂无已采用的依据') + '</div>' +
          '<div class="cp23-candidate-actions">' +
            '<button class="cp23-btn primary" type="button" data-cp23-act="accept" data-cp23-id="' + esc(c.id) + '">' + ICON.check + ' 生成为子节点</button>' +
            '<button class="cp23-btn" type="button" data-cp23-act="discard">先不生成</button>' +
          '</div></div>';
      }
      var replies = (gdata && gdata.replies) || [];
      var chat = replies.length ? '<div class="cp23-chat">' + replies.map(function (m) {
        return '<div class="cp23-msg ' + (m.from === 'user' ? 'user' : 'ai') + '">' + esc(flat(m.text)) + '</div>';
      }).join('') + '</div>' : '';
      var foot = '<div class="cp23-grow-foot">' +
        '<input class="cp23-grow-input" data-cp23-role="grow" data-cp23-focus="grow" value="' + esc(st.growText) + '" placeholder="补充情况或顾虑，例如：但华东仓容量不够..." aria-label="补充情况">' +
        '<button class="cp23-grow-send" type="button" data-cp23-act="propose">' + ICON.up + ' 发送</button></div>';
      return head + '<div class="cp23-body">' + nodeCard + verdict + cand + chat + '</div>' + foot;
    }

    function finalHtml() {
      var pd = snap().panelData || {}, f = pd.final || null, done = pd.done || null;
      if (done) {
        return '<div class="cp23-final-head"><div><h3>已定版 · ' + esc(flat(done.title) || '策略手札') + '</h3>' +
            '<p>版本 ' + esc(flat(done.versionId) || '—') + ' 已冻结；后续改稿不会污染这一版</p></div>' +
          '<button class="cp23-icon-btn" type="button" data-cp23-act="close" aria-label="关闭">' + ICON.x + '</button></div>' +
          '<div class="cp23-final-body"><div class="cp23-outline">定版只收敛当前保留子图；缺口与实际引用状态已随该版本冻结。</div>' +
            '<div class="cp23-handbook"><b>下一步</b>' +
              '<div class="cp23-hb-section">存入策略资产：进入资产列表并带着这一版；发起小步验证：进入验证流程，不会自动发布或执行。</div></div></div>' +
          '<div class="cp23-final-foot">' +
            '<button class="cp23-btn" type="button" data-cp23-act="toVerify" data-cp23-id="' + esc(flat(done.versionId)) + '">' + ICON.check + ' 发起小步验证</button>' +
            '<button class="cp23-btn primary" type="button" data-cp23-act="toAsset" data-cp23-id="' + esc(flat(done.versionId)) + '">' + ICON.bookmark + ' 存入策略资产</button>' +
          '</div>';
      }
      if (!f) {
        return '<div class="cp23-final-head"><div><h3>定版 · 收敛当前可执行子图</h3><p>尚未取到定版预览</p></div>' +
          '<button class="cp23-icon-btn" type="button" data-cp23-act="close" aria-label="关闭">' + ICON.x + '</button></div>' +
          '<div class="cp23-final-body"><div class="cp23-outline">当前快照没有定版预览数据。</div></div>';
      }
      var outline = (f.outline || []).map(function (o) {
        return '<div class="cp23-outline-node" style="padding-left:' + (Math.max(0, o.depth || 0) * 15) + 'px">' +
          '<span class="cp23-outline-tag">' + esc(KIND_LABEL[o.kind] || '节点') + '</span>' +
          '<span>' + esc(flat(o.title) || '') + '</span></div>';
      }).join('');
      var hb = f.handbook || {};
      var handbook = '<div class="cp23-handbook">' +
        (flat(hb.primary) ? '<div class="cp23-hb-section"><b>建议先试</b>' + esc(flat(hb.primary)) + '</div>' : '') +
        ((hb.alternatives || []).length ? '<div class="cp23-hb-section"><b>备选小步</b>' + (hb.alternatives || []).map(function (x) { return esc(flat(x)); }).join('；') + '</div>' : '') +
        ((hb.observe || []).length ? '<div class="cp23-hb-section"><b>观察什么</b>' + (hb.observe || []).map(function (x) { return esc(flat(x)); }).join('；') + '</div>' : '') +
        ((hb.stop || []).length ? '<div class="cp23-hb-section"><b>什么时候停</b>' + (hb.stop || []).map(function (x) { return esc(flat(x)); }).join('；') + '</div>' : '') +
        ((hb.refs || []).length ? '<div class="cp23-hb-section"><b>挂载依据</b>' + (hb.refs || []).map(function (r) {
          return esc(flat(r.title || r.id) + (r.version ? '@' + r.version : '') + (r.state ? '（' + r.state + '）' : ''));
        }).join('；') + '</div>' : '') +
        '</div>';
      var issues = (f.issues || []).length ? '<div class="cp23-outline" style="margin-top:10px">' + (f.issues || []).map(function (it) {
        return '<div class="cp23-final-issue"><span>' + esc(flat(it.message) || '有缺口待定位') + (it.blocking ? '（会影响定版）' : '') + '</span>' +
          (it.nodeId ? '<button class="cp23-outline-btn" type="button" data-cp23-act="locate" data-cp23-id="' + esc(it.nodeId) + '">定位</button>' : '') + '</div>';
      }).join('') + '</div>' : '';
      return '<div class="cp23-final-head"><div><h3>定版 · 收敛当前可执行子图</h3><p>树可先长到这里；定版后可沉淀为策略手札，或转策略资产/小步验证</p></div>' +
          '<button class="cp23-icon-btn" type="button" data-cp23-act="close" aria-label="关闭">' + ICON.x + '</button></div>' +
        '<div class="cp23-final-body"><div>' + (outline ? '<div class="cp23-outline">' + outline + '</div>' : '<div class="cp23-outline">当前保留子图为空。</div>') + issues + '</div>' + handbook + '</div>' +
        '<div class="cp23-final-foot">' +
          '<button class="cp23-btn" type="button" data-cp23-act="cancelFinal">再回画布看看</button>' +
          '<button class="cp23-btn primary" type="button" data-cp23-act="confirmFinal" data-cp23-id="' + esc(flat(f.previewId)) + '">' + ICON.check + ' 确认定版</button>' +
        '</div>';
    }

    /* ---------- 事件 ---------- */
    function currentText(role) {
      var el = root.querySelector('[data-cp23-role="' + role + '"]');
      if (el && el.value !== undefined) return el.value;
      return role === 'grow' ? st.growText : st.seedText;
    }
    function onInput(e) {
      if (!alive()) return;
      var t = e.target; if (!t || !t.getAttribute) return;
      var role = t.getAttribute('data-cp23-role');
      if (role === 'seed') { st.seedText = t.value; st.seedTouched = true; return; }
      if (role === 'grow') { st.growText = t.value; st.growTouched = true; return; }
    }
    function onClick(e) {
      if (!alive()) return;
      var el = e.target.closest ? e.target.closest('[data-cp23-act]') : null; if (!el) return;
      var act = el.getAttribute('data-cp23-act');
      if (act === 'rail') { doRail(el.getAttribute('data-cp23-id')); return; }
      if (act === 'panel') { openPanel(el.getAttribute('data-cp23-id')); return; }
      if (act === 'close') { closeTop(); return; }
      if (act === 'start') { doStart(); return; }
      if (act === 'resume') { send({ type: 'resume', revision: snap().revision, draftId: el.getAttribute('data-cp23-id') }); return; }
      if (act === 'navigate') { sendNavigate(el.getAttribute('data-cp23-view'), el.getAttribute('data-cp23-tab')); return; }
      if (act === 'page') { navigatePage(el.getAttribute('data-cp23-page')); return; }
      if (act === 'propose') { doPropose(el.getAttribute('data-cp23-id'), el.getAttribute('data-cp23-kind')); return; }
      if (act === 'accept') { send({ type: 'accept', revision: snap().revision, candidateId: el.getAttribute('data-cp23-id') }); return; }
      if (act === 'discard') { send({ type: 'discard', revision: snap().revision }); return; }
      if (act === 'cancelFinal') { closeTop(); return; }
      if (act === 'confirmFinal') { send({ type: 'confirmFinal', revision: snap().revision, previewId: el.getAttribute('data-cp23-id') }); return; }
      if (act === 'toAsset') { send({ type: 'toAsset', revision: snap().revision, versionId: el.getAttribute('data-cp23-id') }); return; }
      if (act === 'toVerify') { send({ type: 'toVerify', revision: snap().revision, versionId: el.getAttribute('data-cp23-id') }); return; }
      if (act === 'locate') {
        var nodeId = el.getAttribute('data-cp23-id');
        st.stack = [];
        render();
        send({ type: 'focusTree', revision: snap().revision, nodeId: nodeId });
        return;
      }
      if (act === 'mask') { closeTop(); return; }
    }
    function onKey(e) {
      if (!alive()) return;
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.getAttribute) {
        var act = e.target.getAttribute('data-cp23-act');
        if (act === 'resume' || act === 'panel') {
          e.preventDefault();
          if (act === 'resume') send({ type: 'resume', revision: snap().revision, draftId: e.target.getAttribute('data-cp23-id') });
          else openPanel(e.target.getAttribute('data-cp23-id'));
        }
      }
    }
    /* Esc：只关闭顶层。挂在 document 上，避免组件重绘丢失焦点后收不到按键 */
    function onDocKey(e) {
      if (!alive() || e.key !== 'Escape' || !st.stack.length) return;
      e.preventDefault();
      closeTop();
    }
    function doRail(id) {
      if (id === 'home') { send({ type: 'home', revision: snap().revision }); return; }
      if (id === 'nav') { openPanel('nav'); return; }
      if (id === 'ledger') { openPanel('ledger'); return; }
      if (id === 'settings') { openPanel('settings'); return; }
      if (id === 'assets') { sendNavigate('strategya', 'assets'); return; }
      if (id === 'board') { sendNavigate('dashboard', ''); return; }
      if (id === 'profile') { sendNavigate('profile', 'sku'); return; }
    }
    function sendNavigate(view, tab) {
      st.stack = [];
      render();
      send({ type: 'navigate', revision: snap().revision, view: view, tab: tab || '' });
    }
    /* 安全校验：仅允许同源目录下裸文件名 *.html，禁止 / \ : .. // 与 javascript: */
    function safePage(p) {
      if (typeof p !== 'string' || !p) return '';
      if (/^https?:\/\//i.test(p) || p.indexOf('//') === 0) return '';
      if (/[:\\/]/.test(p) || p.indexOf('..') >= 0 || /javascript:/i.test(p)) return '';
      if (!/\.html?$/i.test(p)) return '';
      return p;
    }
    function navigatePage(page) {
      var pg = safePage(page);
      if (!pg) { setFeedback('warn', '入口不存在：' + (page || '（空）')); return; }
      window.location.assign(pg);
    }
    function doStart() {
      var text = currentText('seed');
      if (!flat(text)) {
        var el = root.querySelector('[data-cp23-role="seed"]');
        if (el) el.focus();
        setFeedback('info', '先丢下半句话，或者只写一个模糊念头也行。');
        render();
        return;
      }
      send({ type: 'start', revision: snap().revision, text: text });
    }
    function doPropose(textOverride, kind) {
      var text = textOverride !== undefined && textOverride !== null ? textOverride : currentText('grow');
      if (!flat(text)) {
        var el = root.querySelector('[data-cp23-role="grow"]');
        if (el) el.focus();
        setFeedback('info', '先补充一句情况或顾虑，再发起判定。');
        render();
        return;
      }
      var pd = snap().panelData || {};
      var nodeId = (pd.grow && pd.grow.nodeId) || (snap().ui && snap().ui.selected) || '';
      if (textOverride === undefined || textOverride === null) { st.growText = ''; st.growTouched = true; }
      send({ type: 'propose', revision: snap().revision, nodeId: nodeId, text: text, kind: kind || '' });
    }

    root.addEventListener('input', onInput);
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
    document.addEventListener('keydown', onDocKey, true);
    region.mask.addEventListener('click', function () { if (alive()) closeTop(); });

    render();

    return {
      sceneHost: sceneHost,
      update: function (next) {
        if (st.destroyed) return this;
        st.snapshot = next || st.snapshot;
        var hp = String((st.snapshot && st.snapshot.panel) || '');
        if (hp !== st.hostPanel) {
          st.hostPanel = hp;
          if (!hp) st.stack = [];
          else if (topPanel() !== hp) st.stack = [hp];
        }
        if (page() === 'home') st.stack = st.stack.filter(function (n) { return n === 'nav' || n === 'ledger' || n === 'settings'; });
        render();
        return this;
      },
      destroy: function () {
        if (st.destroyed) return;
        st.destroyed = true;
        if (root) {
          root.removeEventListener('input', onInput);
          root.removeEventListener('click', onClick);
          root.removeEventListener('keydown', onKey);
          document.removeEventListener('keydown', onDocKey, true);
          if (root.parentNode) root.parentNode.removeChild(root);
        }
        st.snapshot = null; st.stack = [];
        root = null; sceneHost = null;
      }
    };
  }

  g.CouncilPortal = { mount: mount, version: '23B.1' };
  if (typeof module === 'object' && module.exports) module.exports = g.CouncilPortal;
})(typeof window !== 'undefined' ? window : globalThis);
