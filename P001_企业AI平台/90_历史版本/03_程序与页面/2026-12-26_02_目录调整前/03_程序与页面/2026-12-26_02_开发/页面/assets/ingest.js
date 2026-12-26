/* 数据接入页 · API 驱动逻辑（api-v1）
 * 全部数据来自 /api/v1；不使用 localStorage / sessionStorage 存业务数据。
 * 无种子来源、无演示表；断服时只显示错误条，不渲染示例数据。
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const S = window.BrainSite;
  const API = S.API_PREFIX;
  const esc = S.esc;
  const ROLES = ['关联键', '普通属性', '数值字段', '单位字段', '时间字段'];

  let sources = [];
  let tables = [];
  let picked = new Set();
  let srcFilter = -1;
  let listView = false;
  let visible = [];
  const detailCache = {};

  /* ---------- 接口封装 ---------- */
  async function api(path, options) {
    options = options || {};
    const opt = { method: options.method || 'GET', headers: Object.assign({}, options.headers || {}) };
    if (options.body !== undefined) {
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(options.body);
    }
    let res;
    try {
      res = await fetch(API + path, opt);
    } catch (e) {
      throw { message: (e && e.message) || '网络失败，无法连接隔离服务' };
    }
    let data = null;
    const text = await res.text();
    if (text) { try { data = JSON.parse(text); } catch (e) { data = { raw: text }; } }
    if (!res.ok) {
      const err = (data && data.error) || {};
      throw {
        status: res.status,
        code: err.code || '',
        message: err.message || ('请求失败（HTTP ' + res.status + '）'),
        details: err.details || null
      };
    }
    return data;
  }

  /* ---------- 状态派生 ---------- */
  function statusOf(t) {
    if (t.pending_version) return '结构待确认';
    if (t.enabled) return '已启用';
    return '未启用';
  }
  function isPending(t) {
    return t.mapping_status === 'pending' || !!t.pending_version;
  }
  function statusTagClass(t) {
    const s = statusOf(t);
    if (s === '已启用') return 'ok';
    if (s === '待确认' || s === '结构待确认') return 'warn';
    return '';
  }
  function summaryText(t) {
    const parts = [t.field_count + ' 个字段', t.range || '全量'];
    if (t.pending_version) parts.push('<span class="tag warn">结构待确认</span>');
    else if (t.mapping_status === 'pending') parts.push('<span class="tag warn">映射待确认</span>');
    else parts.push('<span class="tag ok">映射完成</span>');
    return parts.join(' · ');
  }
  function tagLabel(t) {
    if (t.pending_version) return '结构待确认（原版本仍可用）';
    if (t.mapping_status === 'pending') return '待确认（映射待确认）';
    return statusOf(t);
  }

  /* ---------- 图标（沿用 v3.2 内联 SVG） ---------- */
  function sourceIcon(kind) {
    const icons = [
      ['#3164d6', '#dce9ff', 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
      ['#b67717', '#fff2d9', 'M3 7V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 10h18'],
      ['#336cd7', '#e6f0ff', 'M3 21h18M5 21V3h10v18M15 9h5v12M8 7h4M8 11h4M9 21v-5h2v5'],
      ['#078779', '#dcf6f1', 'M8 6l-6 6 6 6M16 6l6 6-6 6M14 3l-4 18'],
      ['#7854c7', '#f0eaff', 'M4 6a8 3 0 1 0 16 0a8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0'],
      ['#54708a', '#e8f0f7', 'M3 5q4-2 9 1 5-3 9-1v15q-5-2-9 1-5-3-9-1z M12 6v15']
    ];
    let idx = 5;
    if (!kind) idx = 0;
    else if (/文件|本机/.test(kind)) idx = 1;
    else if (/SAP|ERP|CRM|OA/.test(kind)) idx = 2;
    else if (/API|GraphQL|Webhook|Kafka|URL|RPA|RSS/.test(kind)) idx = 3;
    else if (/SQL|Oracle|达梦|金仓|Hive|ClickHouse|Doris|StarRocks/.test(kind)) idx = 4;
    const [ink, bg, path] = icons[idx];
    return '<span class="icon" style="--ink:' + ink + ';--bg:' + bg + '" title="' + esc(kind || '全部来源') + '">' +
      '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' + path + '"/></svg></span>';
  }

  /* ---------- 错误条 ---------- */
  function showAlert(e) {
    const bar = $('alertBar');
    if (!e) { bar.classList.remove('show'); return; }
    bar.querySelector('.alert-msg').textContent =
      '无法连接隔离服务：' + (e.message || '未知原因') + '。请确认已运行 启停\\start.ps1 后重试。';
    bar.classList.add('show');
  }
  function showNotice(text) {
    $('notice').textContent = text || '';
  }

  /* ---------- 主装载 ---------- */
  async function loadAll() {
    showAlert(null);
    showNotice('');
    let healthOk = true;
    try {
      await api('/health');
    } catch (e) {
      healthOk = false;
      showAlert(e);
    }
    if (healthOk) {
      try {
        const [src, tb] = await Promise.all([api('/sources'), api('/tables')]);
        sources = src.sources || [];
        tables = tb.tables || [];
        picked.clear();
        renderSide();
        renderMain();
        ensureBackgroundDetails();
      } catch (e) {
        showAlert(e);
        sources = []; tables = []; picked.clear();
        renderSide(); renderMain();
      }
    } else {
      sources = []; tables = []; picked.clear();
      renderSide(); renderMain();
    }
  }

  // 后台补拉详情，供字段搜索与详情抽屉复用；失败不阻塞主列表
  async function ensureBackgroundDetails() {
    for (const t of tables) {
      if (detailCache[t.id]) continue;
      try { detailCache[t.id] = await api('/tables/' + encodeURIComponent(t.id)); } catch (e) { /* 忽略，打开详情时再拉 */ }
    }
  }

  async function getDetail(id) {
    if (detailCache[id]) return detailCache[id];
    const d = await api('/tables/' + encodeURIComponent(id));
    detailCache[id] = d;
    return d;
  }
  function invalidateDetail(id) { delete detailCache[id]; }

  /* ---------- 左侧来源栏 ---------- */
  function renderSide() {
    const side = $('side');
    const totalTables = tables.length;
    let html = '<h3>数据来源<button class="primary" type="button" id="addSourceBtn">＋ 接入来源</button></h3><nav aria-label="数据来源">';
    html += '<button class="source summary ' + (srcFilter < 0 ? 'sel' : '') + '" aria-pressed="' + (srcFilter < 0) + '" data-src="-1">' +
      sourceIcon(null) + '<span class="info"><b>全部来源</b></span><strong>' + totalTables + ' 张表</strong></button><hr>';
    sources.forEach((s) => {
      const st = tables.filter((t) => t.source_id === s.id);
      const enabled = st.filter((t) => t.enabled).length;
      const sel = srcFilter === s.id;
      html += '<button class="source ' + (sel ? 'sel' : '') + '" aria-pressed="' + sel + '" data-src="' + esc(s.id) + '" title="' + esc(s.name) + '">' +
        sourceIcon(s.kind) +
        '<span class="info"><b title="' + esc(s.name) + '">' + esc(s.name) + '</b>' +
        '<small>' + st.length + ' 张表　·　已启用 ' + enabled + '</small></span>' +
        '<span class="dot" title="本机文件已接入" aria-label="本机文件已接入"></span></button>';
    });
    html += '</nav>';
    side.innerHTML = html;
    side.querySelectorAll('[data-src]').forEach((btn) => {
      btn.addEventListener('click', () => {
        srcFilter = btn.dataset.src === '-1' ? -1 : btn.dataset.src;
        picked.clear();
        renderSide(); renderMain();
      });
    });
    $('addSourceBtn').addEventListener('click', openWizard);
  }

  /* ---------- 主区：筛选 / 渲染卡片 ---------- */
  function matchQuery(t, q) {
    if (!q) return true;
    const hay = [t.table_name, t.source_name, t.origin, t.file_name, t.sheet_name]
      .map((x) => String(x == null ? '' : x).toLowerCase());
    const d = detailCache[t.id];
    if (d && d.mapping) {
      d.mapping.forEach((f) => { hay.push(String(f.raw || '').toLowerCase(), String(f.label || '').toLowerCase()); });
    }
    return hay.some((x) => x.includes(q));
  }

  function computeVisible() {
    const q = $('query').value.trim().toLowerCase();
    const v = $('filter').value;
    visible = tables.filter((t) => {
      // 负责人集成修正：服务端 source_id 为字符串（如 s-xxxx），不能用 >=0 判断是否选中来源，否则左侧来源筛选失效
      if (srcFilter !== -1 && t.source_id !== srcFilter) return false;
      if (!matchQuery(t, q)) return false;
      if (v === '全部状态') return true;
      if (v === '已启用') return t.enabled && !t.pending_version;
      if (v === '未启用') return !t.enabled && !isPending(t);
      if (v === '待确认') return isPending(t);
      return true;
    });
  }

  function cardHTML(t) {
    const d = detailCache[t.id];
    const rows = d && d.mapping ? d.mapping : [];
    const fields = rows.length ? rows : [];
    const tagCls = statusTagClass(t);
    const confirmLabel = isPending(t) ? '确认字段' : '查看详情';
    const actionLabel = t.enabled ? '停用' : '启用';
    return '<article>' +
      '<div class="row"><input type="checkbox" aria-label="选择' + esc(t.table_name) + '" value="' + esc(t.id) + '" onchange="__pick(this)">' +
      '<small>' + esc(t.source_name) + '</small>' +
      '<span class="tag push ' + tagCls + '">' + esc(tagLabel(t)) + '</span></div>' +
      '<h2 class="title" onclick="__openDetail(\'' + esc(t.id) + '\')">' + esc(t.table_name) + '</h2>' +
      '<small class="origin">' + esc(t.origin || (t.file_name + ' / ' + (t.sheet_name || ''))) + (t.header_row ? ' · 标题行 ' + t.header_row : '') + '</small>' +
      '<p>' + summaryText(t) + '</p>' +
      '<footer>' +
      '<button class="link" type="button" onclick="__openDetail(\'' + esc(t.id) + '\')">' + confirmLabel + '</button>' +
      '<button class="link" type="button" onclick="__openProcess(\'' + esc(t.id) + '\')">解析过程</button>' +
      '<button class="push" type="button" onclick="__onToggle([\'' + esc(t.id) + '\'],' + (!t.enabled) + ')">' + actionLabel + '</button>' +
      '</footer></article>';
  }

  function renderMain() {
    computeVisible();
    const src = srcFilter < 0 ? null : sources.find((x) => x.id === srcFilter);
    $('heading').textContent = src ? src.name : '全部源表';
    const enabledCount = visible.filter((t) => t.enabled && !t.pending_version).length;
    const pendingCount = visible.filter(isPending).length;
    $('counts').textContent = visible.length + ' 张表　已启用 ' + enabledCount + '　待确认 ' + pendingCount;
    $('switcher').textContent = listView ? '卡片' : '列表';
    $('cards').className = listView ? 'list' : '';
    $('cards').innerHTML = visible.map(cardHTML).join('') ||
      '<div class="empty">暂无匹配的源表。' + (srcFilter < 0 ? '点击左侧「＋ 接入来源」接入本机文件。' : '<button class="link" type="button" onclick="__scopeAll()">清除筛选</button>') + '</div>';
    renderBulk();
  }

  function renderBulk() {
    const n = picked.size;
    $('checkAll').checked = n > 0 && n === visible.length;
    $('checkAll').indeterminate = n > 0 && n < visible.length;
    $('checkAll').disabled = !visible.length;
    $('bulk').innerHTML = n ?
      '已选 ' + n + ' 张表<button type="button" data-act="enable">批量启用</button>' +
      '<button type="button" data-act="disable">批量停用</button>' +
      '<button class="link" type="button" data-act="clear">取消选择</button>' : '';
    $('bulk').querySelectorAll('button').forEach((b) => {
      b.onclick = () => {
        const act = b.dataset.act;
        if (act === 'enable') openToggle([...picked], true);
        else if (act === 'disable') openToggle([...picked], false);
        else __pickAll(false);
      };
    });
  }

  /* ---------- 勾选 ---------- */
  window.__pick = function (el) {
    if (el.checked) picked.add(el.value); else picked.delete(el.value);
    renderBulk();
  };
  window.__pickAll = function (b) {
    document.querySelectorAll('#cards article input').forEach((el) => { el.checked = b; if (b) picked.add(el.value); else picked.delete(el.value); });
    renderBulk();
  };
  window.__scopeAll = function () { srcFilter = -1; picked.clear(); renderSide(); renderMain(); };

  /* ---------- 启停确认 ---------- */
  function eligibleReason(t) {
    if (t.pending_version) return { code: 'PENDING_REVIEW', reason: '存在待确认新结构版本 ' + t.pending_version + '，请先确认字段' };
    if (t.mapping_status === 'pending') return { code: 'MAPPING_PENDING', reason: '有 ' + (t.pending_fields || 0) + ' 个字段待确认（空识别名称）' };
    if (!t.key_field_count) return { code: 'NO_KEY_FIELD', reason: '缺少关联键字段' };
    if (!t.current_version || t.current_status !== 'usable') return { code: 'NO_USABLE_VERSION', reason: '暂无可用版本（有效行 0）' };
    return null;
  }

  function openToggle(ids, enabled) {
    const list = tables.filter((t) => ids.includes(t.id));
    const eligible = [];
    const blocked = [];
    list.forEach((t) => {
      const r = eligibleReason(t);
      if (enabled && r) blocked.push({ t, reason: r.reason, code: r.code });
      else eligible.push(t);
    });

    let body = '';
    if (enabled) {
      body += '<p>' + (eligible.length ? '将启用 ' + eligible.length + ' 张表。启用后可手动同步；未接定时调度。' : '没有可直接启用的表。') + '</p>';
      body += '<section>' + eligible.map((t) => '<p>· ' + esc(t.table_name) + '</p>').join('') + '</section>';
      if (blocked.length) {
        body += '<section>' + blocked.map((b) =>
          '<p>暂不启用 ' + esc(b.t.table_name) + '：' + esc(b.reason) +
          '（<button class="link" type="button" onclick="__openDetail(\'' + esc(b.t.id) + '\')">确认字段</button>）</p>').join('') + '</section>';
      }
    } else {
      body += '<div class="sync-result rejected"><div class="st-title">停用提示</div><div class="st-msg">停用后停止后续同步，保留映射、历史版本与已存在引用。未接引用服务，无法判断引用影响。</div></div>';
      body += '<section>' + eligible.map((t) => '<p>· ' + esc(t.table_name) + '</p>').join('') + '</section>';
    }

    body += '<section class="row"><button type="button" onclick="__closeDrawer()">取消</button>' +
      (eligible.length ? '<button class="primary" type="button" id="applyToggle">确认' + (enabled ? '启用' : '停用') + '</button>' : '') + '</section>';

    openPanel((enabled ? '启用' : '停用') + '源表', body);

    const apply = $('applyToggle');
    if (apply) apply.onclick = async () => {
      try {
        const res = await api('/tables/batch-status', { method: 'POST', body: { ids: eligible.map((t) => t.id), enabled: enabled } });
        const results = res.results || [];
        const okCount = results.filter((r) => r.ok).length;
        const blockedCount = results.filter((r) => !r.ok).length;
        const parts = [];
        parts.push((enabled ? '已启用' : '已停用') + ' ' + okCount + ' 张表');
        if (blockedCount) parts.push('另有 ' + blockedCount + ' 张被拦截');
        const blockedMsgs = results.filter((r) => !r.ok).map((r) => esc(r.table_name) + '：' + esc(r.message || r.code || ''));
        await reloadAfterMutation();
        closeDrawer();
        showNotice(parts.join('，') + (blockedMsgs.length ? '；' + blockedMsgs.join('；') : ''));
      } catch (e) {
        showAlert(e);
      }
    };
  }

  async function reloadAfterMutation() {
    try {
      const [src, tb] = await Promise.all([api('/sources'), api('/tables')]);
      sources = src.sources || []; tables = tb.tables || [];
    } catch (e) { /* 保留已渲染数据，错误条提示 */ }
    Object.keys(detailCache).forEach((k) => delete detailCache[k]);
    picked = new Set([...picked].filter((id) => tables.some((t) => t.id === id)));
    renderSide(); renderMain();
    ensureBackgroundDetails();
  }

  /* ---------- 详情抽屉通用 ---------- */
  function openPanel(title, html) {
    $('caption').textContent = title;
    $('content').innerHTML = html;
    if (!$('drawer').open) $('drawer').showModal();
    $('drawer').scrollTop = 0;
  }
  window.__closeDrawer = function () { closeDrawer(); };
  function closeDrawer() { $('drawer').close(); }

  async function openDetail(id, tab) {
    tab = tab || 0;
    let d;
    try { d = await getDetail(id); } catch (e) { showAlert(e); return; }
    const t = d.table || tables.find((x) => x.id === id) || {};
    const src = d.source || {};
    const statusLabel = tagLabel(t);
    openPanel(t.table_name,
      '<small>' + esc(src.name || t.source_name || '') + '　/　' + esc(t.origin || '') + ' · ' + esc(statusLabel) + '</small>' +
      '<section class="row">' +
      [['字段映射', 0], ['范围与同步', 1], ['版本记录', 2]].map((x) =>
        '<button class="' + (tab === x[1] ? 'sel' : '') + '" type="button" onclick="__openDetail(\'' + esc(id) + '\',' + x[1] + ')">' + x[0] + '</button>').join('') +
      '<button class="link push" type="button" onclick="__openProcess(\'' + esc(id) + '\')">解析过程</button></section>' +
      '<div id="pane"></div><p id="feedback" style="color:#986011"></p>');

    if (tab === 1) lastSyncResult = null;
    const pane = $('pane');
    if (tab === 0) renderMappingPane(d, pane);
    else if (tab === 1) renderSyncPane(d, pane);
    else renderVersionsPane(d, pane);
  }

  /* ---------- 字段映射页签 ---------- */
  function rawCounts(mapping) {
    const c = {};
    mapping.forEach((f) => { c[f.raw] = (c[f.raw] || 0) + 1; });
    return c;
  }

  function renderMappingPane(d, pane) {
    const mapping = d.mapping || [];
    const counts = rawCounts(mapping);
    const pendingN = mapping.filter((f) => !String(f.label || '').trim()).length;
    let html = '<p>共 ' + mapping.length + ' 个字段 · ' + pendingN + ' 个待确认　<small>仅调整字段含义，保留原始列名</small></p>';
    html += '<div class="fields muted"><b>来源字段</b><b>识别名称</b><b>字段角色</b><b>状态</b></div>';
    mapping.forEach((f, k) => {
      const dup = counts[f.raw] > 1;
      const statusTag = !String(f.label || '').trim() ? '待确认' : (f.manual ? '人工修正' : '自动识别');
      const statusCls = !String(f.label || '').trim() ? 'warn' : (f.manual ? 'blue' : 'ok');
      html += '<div class="fields" data-pos="' + f.pos + '">' +
        '<span>' + esc(f.raw) + (dup ? '<span class="pos-badge">#pos ' + (f.pos + 1) + '</span>' : '') + '</span>' +
        '<input maxlength="50" placeholder="填写含义（空=待确认）" value="' + esc(f.label || '') + '">' +
        '<select>' + ROLES.map((r) => '<option ' + (r === f.role ? 'selected' : '') + '>' + r + '</option>').join('') + '</select>' +
        '<small class="tag ' + statusCls + '">' + statusTag + '</small></div>';
    });
    html += '<section class="row"><button class="primary" type="button" id="saveMapping">保存映射</button>' +
      '<button type="button" onclick="__closeDrawer()">返回画布</button></section>';
    pane.innerHTML = html;

    $('saveMapping').onclick = async () => {
      const rows = [...pane.querySelectorAll('.fields:not(.muted)')];
      const fields = rows.map((r) => ({
        pos: Number(r.dataset.pos),
        label: r.querySelector('input').value.trim(),
        role: r.querySelector('select').value
      }));
      try {
        const res = await api('/tables/' + encodeURIComponent(d.table.id) + '/mapping', { method: 'PUT', body: { fields: fields } });
        invalidateDetail(d.table.id);
        const nd = await getDetail(d.table.id);
        renderMappingPane(nd, pane);
        const fb = $('feedback');
        let msg = res.notice || '映射已保存';
        if (nd.table && nd.table.mapping_version && !msg.includes(nd.table.mapping_version)) {
          msg += '（' + nd.table.mapping_version + '）';
        }
        if (res.notice && /新结构版本已可用/.test(res.notice)) msg += '；该版本源表仍为停用，需手动启用。';
        fb.textContent = msg;
        await reloadAfterMutation();
      } catch (e) {
        $('feedback').textContent = '保存失败：' + e.message + (e.code ? '（' + e.code + '）' : '');
      }
    };
  }

  /* ---------- 范围与同步页签 ---------- */
  let lastSyncResult = null;

  function renderSyncPane(d, pane) {
    const t = d.table;
    const disabled = !t.enabled;
    const pending = t.mapping_status === 'pending' || !!t.pending_version;
    let reason = '';
    if (disabled) reason = '需先启用源表，再手动同步。';
    else if (pending) reason = '请先确认字段（映射待确认 / 结构待确认）。';

    let html = '<div class="box">' +
      '<p>读取范围：<b>全量</b>　<small>本批不支持读取范围筛选。</small></p>' +
      '<p>同步频次：<b>手动</b>　<small>未接定时调度。</small></p>' +
      '<p class="muted-list">范围：' + esc(t.range || '全量') + '　·　同步：' + esc(t.sync || '手动') + '　·　最近同步：' + esc(t.last_sync_at || '暂无') + '</p>' +
      '</div>';
    html += '<section class="row">' +
      '<input type="file" id="syncFile" accept=".xlsx,.csv" ' + (disabled || pending ? 'disabled' : '') + '>' +
      '<button class="primary" type="button" id="syncBtn" ' + (disabled || pending ? 'disabled' : '') + '>重新选取文件并同步</button>' +
      (reason ? '<small class="warn" style="color:#97520a;background:#fff3dc;border-radius:6px;padding:3px 8px">' + esc(reason) + '</small>' : '') +
      '</section>';
    html += '<div id="syncResult"></div>';
    pane.innerHTML = html;
    if (lastSyncResult) renderSyncResult(lastSyncResult.kind, lastSyncResult.title, lastSyncResult.detail, lastSyncResult.raw);

    const fileInput = $('syncFile');
    const btn = $('syncBtn');
    btn.onclick = async () => {
      if (!fileInput.files || !fileInput.files.length) {
        renderSyncResult('rejected', '未选择文件', '请先选择要重新选取的 .xlsx / .csv 文件。', null);
        return;
      }
      const file = fileInput.files[0];
      let base64;
      try { base64 = await readFileBase64(file); } catch (e) { renderSyncResult('rejected', '读取文件失败', e.message, null); return; }
      btn.disabled = true;
      try {
        const res = await api('/tables/' + encodeURIComponent(t.id) + '/sync', {
          method: 'POST',
          body: { file_name: file.name, content_base64: base64, header_row: t.header_row }
        });
        lastSyncResult = { kind: res.status, title: res.message || '', detail: syncDetailText(res), raw: res };
        renderSyncResult(lastSyncResult.kind, lastSyncResult.title, lastSyncResult.detail, lastSyncResult.raw);
        invalidateDetail(t.id);
        await reloadAfterMutation();
        const nd = await getDetail(t.id);
        renderSyncPane(nd, pane);
      } catch (e) {
        const detail = e.details ? JSON.stringify(e.details) : '';
        lastSyncResult = { kind: 'rejected', title: '同步失败：' + e.message + (e.code ? '（' + e.code + '）' : ''), detail: detail, raw: e.details };
        renderSyncResult(lastSyncResult.kind, lastSyncResult.title, lastSyncResult.detail, lastSyncResult.raw);
      } finally { btn.disabled = false; }
    };
  }

  function syncDetailText(res) {
    const parts = [];
    if (res.version) {
      const v = res.version;
      parts.push('版本 ' + v.version_label + '　·　有效 ' + (v.counts && v.counts.valid_rows) + ' / 坏行 ' + (v.counts && v.counts.bad_rows) +
        ' / 重复 ' + (v.counts && v.counts.duplicate_rows) + ' / 冲突 ' + (v.counts && v.counts.conflict_rows));
    }
    if (res.diff) parts.push('相对上一可用版：新增 ' + res.diff.added + ' / 删除 ' + res.diff.removed + ' / 改值 ' + res.diff.changed);
    if (res.alerts) {
      const a = res.alerts;
      const seg = [];
      if (a.added && a.added.length) seg.push('新增列：' + a.added.join('、'));
      if (a.removed && a.removed.length) seg.push('删除列：' + a.removed.join('、'));
      if (a.renamed && a.renamed.length) seg.push('改名：' + a.renamed.map((x) => x.from + '→' + x.to).join('、'));
      if (a.order_change) seg.push('列序变化');
      if (a.header_row_change != null) seg.push('标题行变化：' + a.header_row_change);
      if (seg.length) parts.push('结构告警：' + seg.join('；'));
    }
    return parts.join('　');
  }

  function renderSyncResult(kind, title, detail, raw) {
    const box = $('syncResult');
    if (!box) return;
    const cls = kind === 'structure_changed' ? 'structure' : (kind === 'idempotent' || kind === 'new_version' ? 'ok' : 'rejected');
    let html = '<div class="sync-result ' + cls + '"><div class="st-title">' + esc(title) + '</div>';
    if (detail) html += '<div class="st-detail">' + esc(detail) + '</div>';
    if (kind === 'structure_changed') html += '<div class="st-detail">原版本保留；源表已暂停，请确认字段后重新启用。</div>';
    if (raw && raw.key_fields) html += '<div class="st-detail">关联键：' + esc(raw.key_fields.join('、')) + '；总行 ' + (raw.total_rows || 0) + '，有效 ' + (raw.valid_rows || 0) + '。</div>';
    html += '</div>';
    box.innerHTML = html;
  }

  /* ---------- 版本记录页签 ---------- */
  function renderVersionsPane(d, pane) {
    const versions = d.versions || [];
    if (!versions.length) { pane.innerHTML = '<p class="muted-list">暂无版本记录。</p>'; return; }
    let html = '<p class="muted-list">当前版本：' + esc(d.table.current_version || '暂无') +
      (d.table.pending_version ? '　·　待确认：' + esc(d.table.pending_version) : '') + '</p>';
    versions.forEach((v) => {
      const c = v.counts || {};
      const alerts = v.alerts || {};
      const alertSeg = [];
      if (alerts.added && alerts.added.length) alertSeg.push('新增：' + alerts.added.join('、'));
      if (alerts.removed && alerts.removed.length) alertSeg.push('删除：' + alerts.removed.join('、'));
      if (alerts.renamed && alerts.renamed.length) alertSeg.push('改名：' + alerts.renamed.map((x) => x.from + '→' + x.to).join('、'));
      if (alerts.order_change) alertSeg.push('列序变化');
      if (alerts.header_row_change != null) alertSeg.push('标题行变化');
      html += '<details class="ver-item">' +
        '<summary><span class="ver-head">' +
        '<span class="ver-no">' + esc(v.version_label) + '</span>' +
        '<span class="tag ' + (v.status === 'usable' ? 'ok' : 'warn') + '">' + (v.status === 'usable' ? '可用' : '待确认') + '</span>' +
        '<span class="ver-meta">' + esc(v.created_at || '') + '　·　有效 ' + (c.valid_rows || 0) + ' / 坏行 ' + (c.bad_rows || 0) +
        ' / 重复 ' + (c.duplicate_rows || 0) + ' / 冲突 ' + (c.conflict_rows || 0) + '</span>' +
        '</span>' +
        (alertSeg.length ? '<div class="ver-alerts">' + alertSeg.join('；') + '</div>' : '') + '</summary>' +
        '<div class="ver-meta">文件：' + esc(v.file_name || '') + '　·　工作表：' + esc(v.sheet_name || '') + '　·　标题行：' + esc(v.header_row) +
        '　·　映射版本：' + esc(v.mapping_version || '') + '</div>' +
        '<div class="ver-rows" id="rows-' + esc(v.version_label) + '"><button class="link" type="button" onclick="__loadRows(\'' + esc(d.table.id) + '\',\'' + esc(v.version_label) + '\')">查看该版本样例</button></div>' +
        '</details>';
    });
    pane.innerHTML = html;
  }

  window.__loadRows = async function (tableId, versionLabel) {
    const box = $('rows-' + versionLabel);
    if (!box) return;
    box.innerHTML = '<small>加载中…</small>';
    try {
      const res = await api('/tables/' + encodeURIComponent(tableId) + '/versions/' + encodeURIComponent(versionLabel) + '/rows?limit=5');
      const cols = res.columns || [];
      const rows = res.rows || [];
      let html = '<table><thead><tr>' + cols.map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>';
      rows.forEach((r) => {
        // 负责人集成修正：重名列按列位置取 cells_list，避免同名键碰撞导致回放值失真
        html += '<tr>' + cols.map((c, ci) => {
          const val = Array.isArray(r.cells_list) ? r.cells_list[ci] : (r.cells ? r.cells[c] : '');
          return '<td>' + esc(val != null ? val : '') + '</td>';
        }).join('') + '</tr>';
      });
      html += '</tbody></table>';
      html += '<p class="muted-list">共 ' + (res.total_rows || 0) + ' 行；历史回放固定该版本列与映射快照。</p>';
      box.innerHTML = html;
    } catch (e) {
      box.innerHTML = '<small style="color:#9c2b22">样例加载失败：' + esc(e.message) + '</small>';
    }
  };

  /* ---------- 解析过程面板 ---------- */
  async function openProcess(id) {
    let proc;
    try {
      const d = await getDetail(id);
      proc = d.process || await api('/tables/' + encodeURIComponent(id) + '/process');
    } catch (e) { showAlert(e); return; }
    const t = tables.find((x) => x.id === id) || {};
    const steps = (proc && proc.steps) || [];
    let html = '<div class="box"><h2>' + esc(t.table_name || '') + '</h2>' +
      '<p class="muted-list">真实解析记录 · 未接模型 / 引用服务。' + esc(proc && proc.truth_note ? proc.truth_note : '') + '</p></div>';
    html += '<section id="flow">' + steps.map((st, i) =>
      '<details><summary><b>' + (i + 1) + '. ' + esc(st.title) + '</b>　<span class="tag ' + (st.status === 'warn' ? 'warn' : 'ok') + '">' +
      (st.status === 'warn' ? '待确认' : '已完成') + '</span>　<small>查看依据</small></summary><p>' + esc(st.basis || '') + '</p></details>').join('') + '</section>';
    html += '<button class="primary" type="button" onclick="__openDetail(\'' + esc(id) + '\')">查看解析结果</button>';
    openPanel('解析过程 · ' + (t.table_name || ''), html);
  }

  /* ---------- 接入向导 ---------- */
  const wiz = {
    step: 1,
    file: null,
    fileBase64: '',
    fileName: '',
    sourceName: '',
    desc: '',
    preview: null,
    selected: {} // sheet_index -> {checked, headerRow}
  };

  function openWizard() {
    wiz.step = 1; wiz.file = null; wiz.fileBase64 = ''; wiz.fileName = '';
    wiz.sourceName = ''; wiz.desc = ''; wiz.preview = null; wiz.selected = {};
    renderWizard();
    if (!$('wizard').open) $('wizard').showModal();
  }

  function readFileBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const url = String(reader.result || '');
        const idx = url.indexOf(',');
        resolve(idx >= 0 ? url.slice(idx + 1) : url);
      };
      reader.onerror = () => reject(reader.error || new Error('文件读取失败'));
      reader.readAsDataURL(file);
    });
  }

  const TYPE_GROUPS = [
    { title: '文件与云存储', desc: '本机文件支持 .xlsx / .csv；云存储支持 OSS / S3 / MinIO / SFTP / NAS。', tags: ['本机文件（浏览器授权读取）', '云存储（配置连接）'], path: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z M3 10h18', enabled: true },
    { title: '数据库与数据仓库', desc: 'MySQL / PostgreSQL / Oracle / SQL Server / 达梦 / 人大金仓；Hive / ClickHouse / Doris / StarRocks 等。', tags: ['配置连接后按库表发现读取范围'], path: 'M4 6a8 3 0 1 0 16 0a8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0', enabled: false },
    { title: '企业业务系统', desc: 'SAP 等 ERP / CRM / OA 业务系统；按系统适配器与业务模块发现对象。', tags: ['需适配器'], path: 'M3 21h18M5 21V4h10v17M15 10h4v11M8 8h1m2 0h1M8 12h1m2 0h1M9 21v-5h2v5', enabled: false },
    { title: 'API 与消息流', desc: 'REST API / GraphQL / Webhook / Kafka 等；按接口元数据或响应结构发现对象。', tags: ['配置认证'], path: 'M8 6l-6 6 6 6M16 6l6 6-6 6M14 3l-4 18', enabled: false },
    { title: '协同文档与知识库', desc: '飞书 / 钉钉 / Confluence / SharePoint / 在线文档。', tags: ['需授权'], path: 'M3 5q5-2 9 1 4-3 9-1v15q-5-2-9 0-4-2-9 0ZM12 6v14', enabled: false },
    { title: '网页与其他', desc: 'URL 抓取 / RSS / RPA 兜底采集。', tags: ['更多来源'], path: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18', enabled: false }
  ];

  function renderWizard() {
    const w = $('wizard');
    const stepLabels = ['选择类型', '本机文件', '工作表与标题行', '确认接入'];
    let head = '<div class="wiz-head"><div class="row"><b class="logo">策</b><h3 class="site-title">接入新来源</h3>' +
      '<span class="push tag warn">隔离体验站 · 合成数据 · 阶段一</span>' +
      '<button class="link" type="button" id="wizCancel">取消</button></div></div>';
    let body = '<div class="wiz-body"><div class="wiz-steps">' + stepLabels.map((x, i) =>
      '<span class="' + (wiz.step === i + 1 ? 'on' : '') + '">' + (i + 1) + '　' + x + '</span>').join('') + '</div><div id="wizPanel"></div></div>';
    w.innerHTML = head + body;
    $('wizCancel').onclick = () => closeWizard();

    if (wiz.step === 1) renderWizardStep1();
    else if (wiz.step === 2) renderWizardStep2();
    else if (wiz.step === 3) renderWizardStep3();
    else renderWizardStep4();
  }

  function closeWizard() { $('wizard').close(); }

  function renderWizardStep1() {
    const panel = $('wizPanel');
    const cards = TYPE_GROUPS.map((g, i) =>
      '<button class="type-card ' + (g.enabled ? '' : 'locked') + '" type="button" data-i="' + i + '">' +
      '<span class="glyph"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + g.path + '"/></svg></span>' +
      '<span><strong>' + esc(g.title) + '</strong><span class="desc">' + esc(g.desc) + '</span>' +
      '<span class="tags">' + g.tags.map((t) => '<small>' + esc(t) + '</small>').join('') +
      (g.enabled ? '' : '<small class="locked-tag">本批未接通</small>') + '</span></span></button>').join('');
    panel.innerHTML = '<p class="muted">选择来源类型。本批仅「本机文件」接通；其余五类入口保留，标注未接通。</p><div class="type-grid">' + cards + '</div>';
    panel.querySelectorAll('.type-card').forEach((el) => {
      el.addEventListener('click', () => {
        const g = TYPE_GROUPS[Number(el.dataset.i)];
        if (!g.enabled) return;
        wiz.step = 2; renderWizard();
      });
    });
  }

  function renderWizardStep2() {
    const panel = $('wizPanel');
    panel.innerHTML =
      '<div class="wiz-field"><label>来源名称 <em style="color:#b43e33">*</em></label>' +
      '<input id="wizName" maxlength="60" placeholder="选择文件后自动建议，可修改" value="' + esc(wiz.sourceName) + '"></div>' +
      '<div class="wiz-field"><label>来源描述（选填）</label>' +
      '<input id="wizDesc" maxlength="120" placeholder="简要说明业务用途" value="' + esc(wiz.desc) + '"></div>' +
      '<div class="drop"><div style="color:#3266bf;width:30px;margin:auto"><svg viewBox="0 0 24 24"><path d="' + TYPE_GROUPS[0].path + '"/></svg></div>' +
      '<b>拖放 .xlsx / .csv 文件到这里</b>' +
      '<div><button type="button" id="wizPick">选择文件</button></div>' +
      '<input hidden id="wizFile" type="file" accept=".xlsx,.csv"></div>' +
      '<div id="wizFileLine" class="file-line"></div>' +
      '<p class="note muted">仅在本机读取文件内容并提交隔离服务；不访问外部系统。</p>' +
      '<div class="wiz-error" id="wizError" hidden></div>' +
      '<div class="wiz-actions"><button type="button" id="wizBack1">取消</button>' +
      '<button class="primary" type="button" id="wizNext2">读取文件并预览</button></div>';

    const fileInput = $('wizFile');
    const fileLine = $('wizFileLine');
    function removeFile() { wiz.file = null; wiz.fileName = ''; fileLine.innerHTML = ''; }
    function showFileLine() {
      fileLine.innerHTML = '<span class="fname">' + esc(wiz.fileName) + ' · ' + Math.ceil(wiz.file.size / 1024) + ' KB</span><button type="button" id="wizRemove">移除</button>';
      $('wizRemove').onclick = removeFile;
    }
    // 负责人集成修正：上一步返回时回显仍保留的已选文件（wiz.file 仍在内存，wizNext2 可直接继续）
    if (wiz.file) showFileLine();
    const pick = () => fileInput.click();
    $('wizPick').onclick = pick;
    const drop = panel.querySelector('.drop');
    drop.ondragover = (e) => e.preventDefault();
    drop.ondrop = (e) => { e.preventDefault(); if (e.dataTransfer.files && e.dataTransfer.files.length) onFile(e.dataTransfer.files[0]); };

    function onFile(file) {
      if (!/^\.(xlsx|csv)$/i.test(file.name.slice(file.name.lastIndexOf('.')))) {
        showWizError('仅支持 .xlsx / .csv 文件。'); return;
      }
      wiz.file = file; wiz.fileName = file.name;
      if (!wiz.sourceName) {
        wiz.sourceName = file.name.replace(/\.[^.]+$/, '');
        // 负责人集成修正：来源名称建议需回显到输入框（此前仅写入内部状态，输入框为空）
        const nameEl = $('wizName');
        if (nameEl && !nameEl.value) nameEl.value = wiz.sourceName;
      }
      showFileLine();
      showWizError('');
    }
    fileInput.onchange = () => { if (fileInput.files && fileInput.files.length) onFile(fileInput.files[0]); };

    $('wizName').oninput = (e) => { wiz.sourceName = e.target.value; };
    $('wizDesc').oninput = (e) => { wiz.desc = e.target.value; };
    $('wizBack1').onclick = () => { wiz.step = 1; renderWizard(); };
    $('wizNext2').onclick = async () => {
      if (!wiz.sourceName.trim()) { showWizError('请填写来源名称。'); return; }
      if (!wiz.file) { showWizError('请先选择 .xlsx / .csv 文件。'); return; }
      showWizError('');
      $('wizNext2').disabled = true;
      try {
        wiz.fileBase64 = await readFileBase64(wiz.file);
        const preview = await api('/sources/preview', { method: 'POST', body: { file_name: wiz.fileName, content_base64: wiz.fileBase64 } });
        wiz.preview = preview;
        wiz.selected = {};
        (preview.sheets || []).forEach((sh) => {
          wiz.selected[sh.sheet_index] = { checked: true, headerRow: sh.header_row };
        });
        wiz.step = 3; renderWizard();
      } catch (e) {
        showWizError(e.message + (e.code ? '（' + e.code + '）' : ''));
      } finally { $('wizNext2') && ($('wizNext2').disabled = false); }
    };
  }

  function showWizError(msg) {
    const el = $('wizError');
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg || '';
  }

  function renderWizardStep3() {
    const panel = $('wizPanel');
    const sheets = (wiz.preview && wiz.preview.sheets) || [];
    let html = '<p class="muted">逐表勾选是否接入；切换标题行后自动重新预览该表。至少保留 1 张表。</p>';
    sheets.forEach((sh) => {
      const sel = wiz.selected[sh.sheet_index] || { checked: true, headerRow: sh.header_row };
      const dupMap = {};
      (sh.columns || []).forEach((c) => { dupMap[c.raw] = (dupMap[c.raw] || 0) + 1; });
      const pendingN = (sh.columns || []).filter((c) => !String(c.label || '').trim()).length;
      const cols = (sh.columns || []).map((c) =>
        '<td>' + esc(c.raw) + (dupMap[c.raw] > 1 ? '<span class="pos-badge">#pos ' + (c.pos + 1) + '</span>' : '') + '</td>').join('');
      const sample = (sh.sample_rows || []).slice(0, 5).map((row) =>
        '<tr>' + row.map((v) => '<td>' + esc(v == null ? '' : v) + '</td>').join('') + '</tr>').join('');
      html += '<div class="sheet-row" data-sheet="' + sh.sheet_index + '">' +
        '<div class="sheet-head"><input type="checkbox" class="sheet-check" ' + (sel.checked ? 'checked' : '') + '>' +
        '<h3>' + esc(sh.table_name || sh.sheet_name) + '</h3>' +
        '<span class="sheet-meta">' + esc(sh.file_name || wiz.fileName) + ' · 工作表「' + esc(sh.sheet_name || '') + '」</span>' +
        '<label class="sheet-meta">标题行 <select class="header-row">' +
        (sh.header_candidates || []).map((r) => '<option value="' + r + '" ' + (r === sel.headerRow ? 'selected' : '') + '>第 ' + r + ' 行</option>').join('') +
        '</select></label></div>' +
        '<div class="cols-preview"><table><thead><tr>' + cols + '</tr></thead><tbody>' + sample + '</tbody></table></div>' +
        '<div class="pending-est">预计待确认字段：' + pendingN + ' 个　·　数据行约 ' + (sh.data_rows || 0) + ' 行</div>' +
        '</div>';
    });
    html += '<div class="wiz-error" id="wizError" hidden></div>' +
      '<div class="wiz-actions"><button type="button" id="wizBack2">上一步</button>' +
      '<button class="primary" type="button" id="wizNext3">下一步</button></div>';
    panel.innerHTML = html;

    panel.querySelectorAll('.sheet-row').forEach((row) => {
      const idx = Number(row.dataset.sheet);
      const check = row.querySelector('.sheet-check');
      const hr = row.querySelector('.header-row');
      check.onchange = () => { wiz.selected[idx] = { checked: check.checked, headerRow: Number(hr.value) }; };
      hr.onchange = async () => {
        wiz.selected[idx] = { checked: check.checked, headerRow: Number(hr.value) };
        showWizError('');
        try {
          const preview = await api('/sources/preview', {
            method: 'POST',
            body: { file_name: wiz.fileName, content_base64: wiz.fileBase64, sheets: [{ sheet_index: idx, header_row: Number(hr.value) }] }
          });
          const fresh = (preview.sheets || []).find((x) => x.sheet_index === idx);
          if (fresh) {
            wiz.preview.sheets = wiz.preview.sheets.map((x) => x.sheet_index === idx ? fresh : x);
          }
          renderWizardStep3();
        } catch (e) {
          showWizError(e.message + (e.code ? '（' + e.code + '）' : ''));
        }
      };
    });

    $('wizBack2').onclick = () => { wiz.step = 2; renderWizard(); };
    $('wizNext3').onclick = () => {
      const chosen = Object.values(wiz.selected).filter((x) => x.checked);
      if (!chosen.length) { showWizError('请至少选择 1 张工作表。'); return; }
      wiz.step = 4; renderWizard();
    };
  }

  function renderWizardStep4() {
    const panel = $('wizPanel');
    const chosen = (wiz.preview.sheets || []).filter((sh) => wiz.selected[sh.sheet_index] && wiz.selected[sh.sheet_index].checked);
    let html = '<div class="box"><strong>' + esc(wiz.sourceName) + '</strong>' +
      '<p class="muted">本机文件 · ' + esc(wiz.fileName) + (wiz.desc ? '　·　' + esc(wiz.desc) : '') + '</p></div>';
    html += '<h2 style="margin-top:18px">确认接入（' + chosen.length + ' 张源表）</h2>';
    html += chosen.map((sh) => {
      const sel = wiz.selected[sh.sheet_index];
      const pendingN = (sh.columns || []).filter((c) => !String(c.label || '').trim()).length;
      return '<div class="sheet-row"><div class="sheet-head"><h3>' + esc(sh.table_name || sh.sheet_name) + '</h3>' +
        '<span class="sheet-meta">标题行 ' + sel.headerRow + '　·　' + (sh.columns || []).length + ' 列　·　待确认 ' + pendingN + ' 个</span></div></div>';
    }).join('');
    html += '<p class="muted-list">接入后所有源表默认未启用；可在画布逐表确认字段后手动启用。</p>';
    html += '<div class="wiz-error" id="wizError" hidden></div>' +
      '<div class="wiz-actions"><button type="button" id="wizBack3">上一步</button>' +
      '<button class="primary" type="button" id="wizConfirm">确认接入</button></div>';
    panel.innerHTML = html;

    $('wizBack3').onclick = () => { wiz.step = 3; renderWizard(); };
    $('wizConfirm').onclick = async () => {
      showWizError('');
      $('wizConfirm').disabled = true;
      const tablesBody = chosen.map((sh) => {
        const sel = wiz.selected[sh.sheet_index];
        return { sheet_index: sh.sheet_index, table_name: sh.table_name || sh.sheet_name, header_row: sel.headerRow };
      });
      try {
        const res = await api('/sources', {
          method: 'POST',
          body: {
            name: wiz.sourceName.trim(),
            kind: '本机文件',
            description: wiz.desc.trim(),
            file_name: wiz.fileName,
            content_base64: wiz.fileBase64,
            tables: tablesBody
          }
        });
        closeWizard();
        await reloadAfterMutation();
        const newSrc = res.source && res.source.id;
        if (newSrc) { srcFilter = newSrc; renderSide(); renderMain(); }
        showNotice(res.notice || ('已接入 ' + tablesBody.length + ' 张源表，全部默认未启用。'));
      } catch (e) {
        showWizError(e.message + (e.code ? '（' + e.code + '）' : '') + (e.details ? '　' + JSON.stringify(e.details) : ''));
      } finally { $('wizConfirm') && ($('wizConfirm').disabled = false); }
    };
  }

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    $('retryBtn').onclick = loadAll;
    $('switcher').onclick = () => { listView = !listView; renderMain(); };
    $('query').oninput = renderMain;
    $('filter').onchange = renderMain;
    $('checkAll').onchange = (e) => __pickAll(e.target.checked);

    $('ask').onsubmit = (e) => {
      e.preventDefault();
      const q = $('promptBox').value.trim();
      if (!q) return;
      let m;
      if ((m = /^只看(已启用|未启用|待确认)$/.exec(q))) {
        $('filter').value = m[1];
        $('query').value = '';
        renderMain();
      } else if ((m = /^(启用|停用)\s+(.+)$/.exec(q))) {
        const action = m[1] === '启用';
        const name = m[2].trim();
        const hit = tables.filter((t) => (srcFilter < 0 || t.source_id === srcFilter) && t.table_name === name);
        if (hit.length === 1) { openToggle([hit[0].id], action); }
        else showNotice('请先选定来源并输入唯一的完整表名；同名多表请改用卡片按钮操作。');
      } else {
        $('query').value = q.replace(/^查找/, '').trim();
        $('filter').selectedIndex = 0;
        renderMain();
      }
    };

    $('drawerClose').onclick = closeDrawer;
  }

  window.__openDetail = openDetail;
  window.__openProcess = openProcess;
  window.__onToggle = openToggle;
  window.__ingestReload = loadAll;

  // 初始化
  BrainSite.renderHeader($('siteHeader'), ['业务建模', '数据接入']);
  bindEvents();
  loadAll();
})();
