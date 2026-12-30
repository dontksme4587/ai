/* 数据接入页 · v3.2 确认稿画布 + 真实 /api/v1 接入（统一版）
 * 样式 / DOM / 布局沿用 v3.2 原型；业务数据全部来自后端，空库为空态，不灌演示种子数据。
 * 未接通能力在相应位置中性标注；本机文件接入走真实解析与入库。
 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var ROLES = ['关联键', '普通属性', '数值字段', '单位字段', '时间字段'];

  /* ---------------- 状态 ---------------- */
  var sources = [];
  var tables = [];
  var picked = new Set();
  var srcFilter = -1;
  var list = false;
  var visible = [];
  var detailCache = {};
  var frame = null;

  /* ---------------- 接口封装 ---------------- */
  async function api(path, options) {
    options = options || {};
    var opt = { method: options.method || 'GET', headers: Object.assign({}, options.headers || {}) };
    if (options.body !== undefined) {
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(options.body);
    }
    var res;
    try {
      res = await fetch('/api/v1' + path, opt);
    } catch (e) {
      throw { message: (e && e.message) || '网络失败，无法连接隔离服务', code: '', details: null };
    }
    var text = await res.text();
    var data = null;
    if (text) { try { data = JSON.parse(text); } catch (e) { data = { raw: text }; } }
    if (!res.ok) {
      var err = (data && data.error) || {};
      throw { status: res.status, code: err.code || '', message: err.message || ('请求失败（HTTP ' + res.status + '）'), details: err.details || null };
    }
    return data;
  }

  /* ---------------- 状态派生 ---------------- */
  function isPending(t) { return t.mapping_status === 'pending' || !!t.pending_version; }
  function statusLabel(t) {
    if (t.pending_version) return '结构待确认（原版本仍可用）';
    if (t.mapping_status === 'pending') return '待确认（映射待确认）';
    return t.enabled ? '已启用' : '未启用';
  }
  function statusTagCls(t) {
    if (t.pending_version) return 'warn';
    if (t.mapping_status === 'pending') return 'warn';
    return t.enabled ? 'ok' : '';
  }
  function summaryText(t) {
    var parts = [t.field_count + ' 个字段', t.range || '全量'];
    if (t.pending_version) parts.push('<span class="tag warn">结构待确认</span>');
    else if (t.mapping_status === 'pending') parts.push('<span class="tag warn">映射待确认</span>');
    else parts.push('<span class="tag ok">解析完成</span>');
    return parts.join(' · ');
  }

  /* ---------------- 图标（沿用 v3.2 内联 SVG） ---------------- */
  function sourceIcon(kind) {
    var icons = [
      ['#3164d6', '#dce9ff', 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
      ['#b67717', '#fff2d9', 'M3 7V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 10h18'],
      ['#336cd7', '#e6f0ff', 'M3 21h18M5 21V3h10v18M15 9h5v12M8 7h4M8 11h4M9 21v-5h2v5'],
      ['#078779', '#dcf6f1', 'M8 6l-6 6 6 6M16 6l6 6-6 6M14 3l-4 18'],
      ['#7854c7', '#f0eaff', 'M4 6a8 3 0 1 0 16 0a8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0'],
      ['#54708a', '#e8f0f7', 'M3 5q4-2 9 1 5-3 9-1v15q-5-2-9 1-5-3-9-1z M12 6v15']
    ];
    var idx = 5;
    if (!kind) idx = 0;
    else if (/文件|本机/.test(kind)) idx = 1;
    else if (/SAP|ERP|CRM|OA/.test(kind)) idx = 2;
    else if (/API|GraphQL|Webhook|Kafka|URL|RPA|RSS/.test(kind)) idx = 3;
    else if (/SQL|Oracle|达梦|金仓|Hive|ClickHouse|Doris|StarRocks/.test(kind)) idx = 4;
    var ic = icons[idx];
    return '<span class="icon" style="--ink:' + ic[0] + ';--bg:' + ic[1] + '" title="' + esc(kind || '全部来源') + '">' +
      '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' + ic[2] + '"/></svg></span>';
  }

  /* ---------------- 提示条 ---------------- */
  function setNotice(text) {
    var n = $('notice');
    n.classList.remove('error');
    n.innerHTML = text || '';
  }
  function setError(e) {
    var n = $('notice');
    n.classList.add('error');
    n.innerHTML = '<span>无法连接隔离服务：' + esc(e.message || '未知原因') + '。请确认隔离服务已启动后重试。</span>' +
      '<button class="retry" type="button" id="retryBtn">重试</button>';
    var rb = $('retryBtn');
    if (rb) rb.onclick = loadAll;
  }

  /* ---------------- 主装载 ---------------- */
  async function loadAll() {
    setNotice('');
    var healthOk = true;
    try { await api('/health'); } catch (e) { healthOk = false; setError(e); }
    if (healthOk) {
      try {
        var r = await Promise.all([api('/sources'), api('/tables')]);
        sources = r[0].sources || [];
        tables = r[1].tables || [];
        picked.clear();
        renderSide(); paint();
        ensureBackgroundDetails();
      } catch (e) {
        setError(e);
        sources = []; tables = []; picked.clear();
        renderSide(); paint();
      }
    } else {
      sources = []; tables = []; picked.clear();
      renderSide(); paint();
    }
  }

  async function ensureBackgroundDetails() {
    for (var i = 0; i < tables.length; i++) {
      var t = tables[i];
      if (detailCache[t.id]) continue;
      try { detailCache[t.id] = await api('/tables/' + encodeURIComponent(t.id)); } catch (e) { /* 打开详情时再拉 */ }
    }
  }
  async function getDetail(id) {
    if (detailCache[id]) return detailCache[id];
    var d = await api('/tables/' + encodeURIComponent(id));
    detailCache[id] = d;
    return d;
  }
  function invalidateDetail(id) { delete detailCache[id]; }

  async function reloadAfterMutation() {
    try {
      var r = await Promise.all([api('/sources'), api('/tables')]);
      sources = r[0].sources || [];
      tables = r[1].tables || [];
    } catch (e) { /* 保留已渲染数据，错误条提示 */ }
    detailCache = {};
    picked = new Set([...picked].filter(function (id) { return tables.some(function (t) { return t.id === id; }); }));
    renderSide(); paint();
    ensureBackgroundDetails();
  }

  /* ---------------- 左侧来源栏 ---------------- */
  function renderSide() {
    var side = $('side');
    var html = '<h3>数据来源<button class="primary" onclick="wizard()">＋ 接入来源</button></h3><nav aria-label="数据来源">';
    html += '<button class="source summary ' + (srcFilter < 0 ? 'sel' : '') + '" aria-pressed="' + (srcFilter < 0) + '" onclick="scope(-1)">' +
      sourceIcon(null) + '<span class="info"><b>全部来源</b></span><strong>' + tables.length + ' 张表</strong></button><hr>';
    sources.forEach(function (s) {
      var st = tables.filter(function (t) { return t.source_id === s.id; });
      var enabled = st.filter(function (t) { return t.enabled; }).length;
      var sel = srcFilter === s.id;
      html += '<div class="source-row"><button class="source ' + (sel ? 'sel' : '') + '" aria-pressed="' + sel + '" onclick="scope(\'' + esc(s.id) + '\')" title="' + esc(s.name) + '">' +
        sourceIcon(s.kind) + '<span class="info"><b title="' + esc(s.name) + '">' + esc(s.name) + '</b>' +
        '<small>' + st.length + ' 张表　·　已启用 ' + enabled + '</small></span><span class="dot" title="已接入" aria-label="已接入"></span></button>' +
        (s.kind==='SAP'?'<button class="source-edit" title="编辑数据源" onclick="event.stopPropagation();editSourceById(\''+esc(s.id)+'\')">编辑</button>':'')+'</div>';
    });
    html += '</nav>';
    side.innerHTML = html;
  }

  function editSource(s) {
    if (!s || s.kind !== 'SAP') return;
    srcFilter=s.id;
    location.hash='edit';
  }
  window.editSourceById = function(id){ const s=sources.find(x=>x.id===id); editSource(s); };

  /* ---------------- 筛选 / 卡片 ---------------- */
  function matchQuery(t, q) {
    if (!q) return true;
    var hay = [t.table_name, t.source_name, t.origin, t.file_name, t.sheet_name]
      .map(function (x) { return String(x == null ? '' : x).toLowerCase(); });
    var d = detailCache[t.id];
    if (d && d.mapping) d.mapping.forEach(function (f) {
      hay.push(String(f.raw || '').toLowerCase(), String(f.label || '').toLowerCase());
    });
    return hay.some(function (x) { return x.includes(q); });
  }

  function computeVisible() {
    var q = $('query').value.trim().toLowerCase();
    var v = $('filter').value;
    visible = tables.filter(function (t) {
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
    var confirmLabel = isPending(t) ? '确认字段' : '查看详情';
    var actionLabel = t.enabled ? '停用' : '启用';
    return '<article>' +
      '<div class="row"><input type="checkbox" aria-label="选择' + esc(t.table_name) + '" value="' + esc(t.id) + '" onchange="__pick(this)">' +
      '<small>' + esc(t.source_name) + '</small>' +
      '<span class="tag push ' + statusTagCls(t) + '">' + esc(statusLabel(t)) + '</span></div>' +
      '<h2 class="title" onclick="__openDetail(\'' + esc(t.id) + '\')">' + esc(t.table_name) + '</h2>' +
      '<small class="origin">' + esc(t.origin || (t.file_name + ' / ' + (t.sheet_name || ''))) + (t.header_row ? ' · 标题行 ' + t.header_row : '') + '</small>' +
      '<p>' + summaryText(t) + '</p>' +
      '<footer>' +
      '<button class="link" onclick="__openDetail(\'' + esc(t.id) + '\')">' + confirmLabel + '</button>' +
      '<button class="link" onclick="__openProcess(\'' + esc(t.id) + '\')">解析过程</button>' +
      '<button class="push" onclick="__onToggle([\'' + esc(t.id) + '\'],' + (!t.enabled) + ')">' + actionLabel + '</button>' +
      '<button class="link danger" onclick="__onDelete([\'' + esc(t.id) + '\'])">删除</button>' +
      '</footer></article>';
  }

  function paint() {
    picked.clear();
    computeVisible();
    var src = srcFilter < 0 ? null : sources.find(function (x) { return x.id === srcFilter; });
    $('heading').textContent = src ? src.name : '全部源表';
    let authorize=$('authorizeSource')
    if(!authorize){
      authorize=document.createElement('button')
      authorize.id='authorizeSource'
      authorize.textContent='编辑数据源'
      $('domainButton').after(authorize)
    }
    authorize.hidden=src?.kind!=='SAP'
    authorize.onclick=()=>{ editSource(src); return; openPanel('更新 SAP 授权','<p id="authName"></p><form id="authForm"><label>账号<input id="authUser" required autocomplete="off"></label><label>密码<input id="authPass" type="password" required autocomplete="new-password"></label><p>验证通过后保存至当前用户的 Windows 凭据管理器，供本机引表与同步使用。</p><button class="primary">验证并保存</button><p id="authHint" role="status"></p></form>')
      const c=JSON.parse(src.description).connection
      $('authName').textContent=src.name+' · '+c.ashost+' · '+c.sid+' / '+c.sysnr+' / '+c.client
      const form=$('authForm'), feedback=$('authHint'), pass=$('authPass')
      form.onsubmit=async e=>{
        e.preventDefault()
        if(form.inert)return
        form.inert=true
        feedback.textContent='正在验证…'
        try{
          await api('/sap/connection/authorize',{method:'POST',body:{source_id:src.id,user:$('authUser').value.trim(),password:pass.value}})
          if(form.isConnected)closeDrawer()
          setNotice('已更新 '+src.name+' 的本机授权。')
        }catch(err){feedback.textContent=err.message}
        finally{pass.value='';form.inert=false}
      }
    }
    $('domainButton').hidden=!src
    $('domainButton').onclick=()=>{location.hash='domains'}
    var enabledCount = visible.filter(function (t) { return t.enabled && !t.pending_version; }).length;
    var pendingCount = visible.filter(isPending).length;
    $('counts').textContent = visible.length + ' 张表　已启用 ' + enabledCount + '　待确认 ' + pendingCount;
    $('switcher').textContent = list ? '卡片' : '列表';
    $('cards').className = list ? 'list' : '';
    var box;
    if (visible.length) {
      box = visible.map(cardHTML).join('');
    } else if(src && !src.table_count){
      box='<div class="empty-box"><h2>连接已保存</h2><p>从配置管理引入业务域，再按域指定源表。</p><button class="primary" onclick="location.hash=\'domains\'">引入业务域</button></div>';
    } else if(sources.length && !tables.length){
      box='<div class="empty-box"><h2>已保存系统连接</h2><p>选择左侧数据源，点击「业务域」指定源表。</p></div>'
    } else if (!sources.length) {
      box = '<div class="empty-box"><h2>尚未接入任何来源</h2><p>支持 .xlsx、.csv 文件和 SAP。</p>' +
        '<p>点击左侧「＋ 接入来源」选择本机文件或企业业务系统。</p>' +
        '<button class="primary" type="button" onclick="wizard()">＋ 接入来源</button></div>';
    } else {
      box = '<div class="box">没有匹配的源表。<button class="link" onclick="__scopeAll()">清除筛选</button></div>';
    }
    $('cards').innerHTML = box;
    renderBulk();
  }

  function renderBulk() {
    var n = picked.size;
    $('checkAll').checked = n > 0 && n === visible.length;
    $('checkAll').indeterminate = n > 0 && n < visible.length;
    $('checkAll').disabled = !visible.length;
    $('bulk').innerHTML = n ?
      '已选 ' + n + ' 张表<button type="button" data-act="enable">批量启用</button>' +
      '<button type="button" data-act="disable">批量停用</button>' +
      '<button class="danger" type="button" data-act="delete">批量删除</button>' +
      '<button class="link" type="button" data-act="clear">取消选择</button>' : '';
    $('bulk').querySelectorAll('button').forEach(function (b) {
      b.onclick = function () {
        var act = b.dataset.act;
        if (act === 'enable') openToggle([...picked], true);
        else if (act === 'disable') openToggle([...picked], false);
        else if (act === 'delete') openDelete([...picked]);
        else window.__pickAll(false);
      };
    });
  }

  /* ---------------- 勾选 ---------------- */
  window.__pick = function (el) {
    if (el.checked) picked.add(el.value); else picked.delete(el.value);
    renderBulk();
  };
  window.__pickAll = function (b) {
    document.querySelectorAll('#cards article input').forEach(function (el) {
      el.checked = b;
      if (b) picked.add(el.value); else picked.delete(el.value);
    });
    renderBulk();
  };
  window.__scopeAll = function () { srcFilter = -1; picked.clear(); renderSide(); paint(); };

  function scope(k) {
    srcFilter = k;
    $('query').value = ''; $('filter').selectedIndex = 0;
    setNotice('');
    renderSide();paint();
    if (innerWidth <= 820) {
      var sel = $('side').querySelector('.sel');
      if (sel) sel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  window.scope = scope;

  /* ---------------- 删除确认 ---------------- */
  window.__pendingDelete = [];
  async function openDelete(ids) {
    var list = tables.filter(function (t) { return ids.includes(t.id); });
    if (!list.length) return;
    window.__pendingDelete = ids.slice();
    var body = '<p>将删除以下源表的元数据、版本记录和取样记录。</p><p class="tag warn">已被数据对象或业务对象引用的源表会被拦截，需先解除引用。</p>' +
      '<section>' + list.map(function (t) { return '<p>· ' + esc(t.table_name) + '</p>'; }).join('') + '</section>' +
      '<p id="deleteFeedback" role="status"></p>' +
      '<section class="row"><button type="button" onclick="__closeDrawer()">取消</button><button type="button" class="danger" id="applyDelete" onclick="__confirmDelete()">确认删除</button></section>';
    openPanel(ids.length > 1 ? '批量删除源表' : '删除源表', body);
  }
  window.__confirmDelete = async function () {
    var button = $('applyDelete'), feedback = $('deleteFeedback');
    if (!button || button.disabled) return;
    button.disabled = true;
    feedback.textContent = '正在删除…';
    try {
      var res = await api('/tables/batch-delete', { method: 'POST', body: { ids: window.__pendingDelete } });
      var ok = (res.results || []).filter(function (x) { return x.ok; });
      var blocked = (res.results || []).filter(function (x) { return !x.ok; });
      await reloadAfterMutation();
      if (blocked.length) {
        feedback.innerHTML = '<span class="danger">' + blocked.map(function (x) { return esc(x.table_name || x.id) + '：' + esc(x.message || '删除被拦截'); }).join('<br>') + '</span>';
        button.disabled = false;
        if (ok.length) setNotice('已删除 ' + ok.length + ' 张源表，另有源表未删除。');
      } else {
        closeDrawer();
        setNotice('已删除 ' + ok.length + ' 张源表');
      }
    } catch (e) {
      feedback.innerHTML = '<span class="danger">删除失败：' + esc(e.message || '未知错误') + '</span>';
      button.disabled = false;
    }
  };
  window.__onDelete = openDelete;

  /* ---------------- 启停确认 ---------------- */
  function eligibleReason(t) {
    if (t.pending_version) return { code: 'PENDING_REVIEW', reason: '存在待确认新结构版本 ' + t.pending_version + '，请先确认字段' };
    if (t.mapping_status === 'pending') return { code: 'MAPPING_PENDING', reason: '有 ' + (t.pending_fields || 0) + ' 个字段待确认（空识别名称）' };
    if (!t.key_field_count) return { code: 'NO_KEY_FIELD', reason: '缺少关联键字段' };
    if (!t.current_version || t.current_status !== 'usable') return { code: 'NO_USABLE_VERSION', reason: '暂无可用版本（有效行 0）' };
    return null;
  }

  function openPanel(title, html) {
    $('caption').textContent = title;
    $('content').innerHTML = html;
    var drawer = $('drawer');
    if (!drawer.open) drawer.showModal();
    drawer.scrollTop = 0;
  }
  function closeDrawer() { $('drawer').close(); }
  window.__closeDrawer = closeDrawer;

  async function openToggle(ids, enabled) {
    var list = tables.filter(function (t) { return ids.includes(t.id); });
    var eligible = [], blocked = [];
    list.forEach(function (t) {
      var r = eligibleReason(t);
      if (enabled && r) blocked.push({ t: t, reason: r.reason, code: r.code });
      else eligible.push(t);
    });

    var body = '';
    if (enabled) {
      body += '<p>' + (eligible.length ? '将启用 ' + eligible.length + ' 张表。启用后可手动同步；未接定时调度。' : '没有可直接启用的表。') + '</p>';
      body += '<section>' + eligible.map(function (t) { return '<p>· ' + esc(t.table_name) + '</p>'; }).join('') + '</section>';
      if (blocked.length) {
        body += '<section>' + blocked.map(function (b) {
          return '<p>暂不启用 ' + esc(b.t.table_name) + '：' + esc(b.reason) +
            '（<button class="link" onclick="__openDetail(\'' + esc(b.t.id) + '\')">确认字段</button>）</p>';
        }).join('') + '</section>';
      }
    } else {
      body += '<div class="sync-result rejected"><div class="st-title">停用提示</div>' +
        '<div class="st-detail">停用后停止后续同步，保留映射、历史版本与已存在引用。未接引用服务，无法判断引用影响。</div></div>';
      body += '<section>' + eligible.map(function (t) { return '<p>· ' + esc(t.table_name) + '</p>'; }).join('') + '</section>';
    }
    body += '<section class="row"><button onclick="__closeDrawer()">取消</button>' +
      (eligible.length ? '<button class="primary" id="applyToggle">确认' + (enabled ? '启用' : '停用') + '</button>' : '') + '</section>';

    openPanel((enabled ? '启用' : '停用') + '源表', body);

    var apply = $('applyToggle');
    if (apply) apply.onclick = async function () {
      try {
        var res = await api('/tables/batch-status', { method: 'POST', body: { ids: eligible.map(function (t) { return t.id; }), enabled: enabled } });
        var results = res.results || [];
        var okCount = results.filter(function (r) { return r.ok; }).length;
        var blockedCount = results.filter(function (r) { return !r.ok; }).length;
        var parts = [(enabled ? '已启用' : '已停用') + ' ' + okCount + ' 张表'];
        if (blockedCount) parts.push('另有 ' + blockedCount + ' 张被拦截');
        var blockedMsgs = results.filter(function (r) { return !r.ok; })
          .map(function (r) { return esc(r.table_name) + '：' + esc(r.message || r.code || ''); });
        await reloadAfterMutation();
        closeDrawer();
        setNotice(parts.join('，') + (blockedMsgs.length ? '；' + blockedMsgs.join('；') : ''));
      } catch (e) { setError(e); }
    };
  }
  window.__onToggle = openToggle;

  /* ---------------- 详情抽屉 ---------------- */
  async function openDetail(id, tab) {
    tab = tab || 0;
    var d;
    try { d = await getDetail(id); } catch (e) { setError(e); return; }
    var t = d.table || tables.find(function (x) { return x.id === id; }) || {};
    var src = d.source || {};
    openPanel(t.table_name,
      '<small>' + esc(src.name || t.source_name || '') + '　/　' + esc(t.origin || '') + ' · ' + esc(statusLabel(t)) + '</small>' +
      '<section class="row">' +
      [['字段映射', 0], ['范围与同步', 1], ['版本记录', 2]].map(function (x) {
        return '<button class="' + (tab === x[1] ? 'sel' : '') + '" onclick="__openDetail(\'' + esc(id) + '\',' + x[1] + ')">' + x[0] + '</button>';
      }).join('') +
      '<button class="link push" onclick="__openProcess(\'' + esc(id) + '\')">解析过程</button></section>' +
      '<div id="pane"></div><p id="feedback" style="color:#986011"></p>');

    var pane = $('pane');
    if (tab === 0) renderMappingPane(d, pane);
    else if (tab === 1) renderSyncPane(d, pane);
    else renderVersionsPane(d, pane);
  }
  window.__openDetail = openDetail;

  function rawCounts(mapping) {
    var c = {};
    mapping.forEach(function (f) { c[f.raw] = (c[f.raw] || 0) + 1; });
    return c;
  }

  function renderMappingPane(d, pane) {
    var mapping = d.mapping || [];
    var counts = rawCounts(mapping);
    var pendingN = mapping.filter(function (f) { return !String(f.label || '').trim(); }).length;
    var html = '<p>共 ' + mapping.length + ' 个字段 · ' + pendingN + ' 个待确认　<small>仅调整字段含义，保留原始列名</small></p>';
    html += '<div class="fields muted"><b>来源字段</b><b>识别名称</b><b>字段角色</b><b>状态</b></div>';
    mapping.forEach(function (f) {
      var dup = counts[f.raw] > 1;
      var isPending = !String(f.label || '').trim();
      var statusTag = isPending ? '待确认' : (f.manual ? '人工修正' : '自动识别');
      var statusCls = isPending ? 'warn' : (f.manual ? 'blue' : 'ok');
      html += '<div class="fields" data-pos="' + f.pos + '">' +
        '<span>' + esc(f.raw) + (dup ? '<span class="pos-badge">#pos ' + (f.pos + 1) + '</span>' : '') + '</span>' +
        '<input maxlength="50" placeholder="填写含义（空=待确认）" value="' + esc(f.label || '') + '">' +
        '<select>' + ROLES.map(function (r) { return '<option ' + (r === f.role ? 'selected' : '') + '>' + r + '</option>'; }).join('') + '</select>' +
        '<small class="tag ' + statusCls + '">' + statusTag + '</small></div>';
    });
    html += '<section class="row"><button class="primary" id="saveMapping">保存映射</button>' +
      '<button onclick="__closeDrawer()">返回画布</button></section>';
    pane.innerHTML = html;

    $('saveMapping').onclick = async function () {
      var rows = [...pane.querySelectorAll('.fields:not(.muted)')];
      var fields = rows.map(function (r) {
        return { pos: Number(r.dataset.pos), label: r.querySelector('input').value.trim(), role: r.querySelector('select').value };
      });
      var fb = $('feedback');
      try {
        var res = await api('/tables/' + encodeURIComponent(d.table.id) + '/mapping', { method: 'PUT', body: { fields: fields } });
        invalidateDetail(d.table.id);
        var nd = await getDetail(d.table.id);
        renderMappingPane(nd, pane);
        var msg = res.notice || '映射已保存';
        if (nd.table && nd.table.mapping_version && msg.indexOf(nd.table.mapping_version) < 0) msg += '（' + nd.table.mapping_version + '）';
        if (res.notice && /新结构版本已可用/.test(res.notice)) msg += '；该版本源表仍为停用，需手动启用。';
        $('feedback').textContent = msg;
        await reloadAfterMutation();
      } catch (e) {
        fb.textContent = '保存失败：' + e.message + (e.code ? '（' + e.code + '）' : '');
      }
    };
  }

  /* ---------------- 范围与同步页签 ---------------- */
  var lastSyncResult = null;

  function renderSyncPane(d, pane) {
    var t = d.table;
    if(d.source.kind==='SAP'){pane.textContent='仅保存字段配置，不同步业务记录。';return}
    var disabled = !t.enabled;
    var pending = t.mapping_status === 'pending' || !!t.pending_version;
    var reason = '';
    if (disabled) reason = '需先启用源表，再手动同步。';
    else if (pending) reason = '请先确认字段（映射待确认 / 结构待确认）。';

    var html = '<div class="box">' +
      '<p>读取范围：<b>全量</b>　<small>本批不支持读取范围筛选（未接通）。</small></p>' +
      '<p>同步频次：<b>手动</b>　<small>未接定时调度（未接通）。</small></p>' +
      '<p class="muted-list">范围：' + esc(t.range || '全量') + '　·　同步：' + esc(t.sync || '手动') + '　·　最近同步：' + esc(t.last_sync_at || '暂无') + '</p>' +
      '</div>';
    html += '<section class="row">' +
      '<input type="file" id="syncFile" accept=".xlsx,.csv" ' + (disabled || pending ? 'disabled' : '') + '>' +
      '<button class="primary" id="syncBtn" ' + (disabled || pending ? 'disabled' : '') + '>重新选取文件并同步</button>' +
      (reason ? '<small class="tag warn">' + esc(reason) + '</small>' : '') +
      '</section>';
    html += '<div id="syncResult"></div>';
    pane.innerHTML = html;
    if (lastSyncResult && lastSyncResult.tableId === t.id) renderSyncResult(lastSyncResult);

    if(d.source.kind==='SAP'){
      pane.querySelector('.box').textContent=t.origin+' · '+t.range+' · 按原字段手动同步'
      $('syncFile').remove()
      const sync=$('syncBtn')
      sync.textContent='从 SAP 手动同步'
      sync.onclick=async()=>{
        sync.disabled=true
        try{
          const res=await api('/tables/'+encodeURIComponent(t.id)+'/sync',{
            method:'POST',body:{}
          })
          lastSyncResult={kind:res.status,title:res.message||'',detail:syncDetailText(res),raw:res,tableId:t.id}
          invalidateDetail(t.id)
          await reloadAfterMutation()
          renderSyncPane(await getDetail(t.id),pane)
        }catch(e){
          renderSyncResult({kind:'rejected',title:'同步失败',detail:e.message,raw:null,tableId:t.id})
        }finally{sync.disabled=false}
      }
      return
    }
    var fileInput = $('syncFile');
    var btn = $('syncBtn');
    btn.onclick = async function () {
      if (!fileInput.files || !fileInput.files.length) {
        renderSyncResult({ kind: 'rejected', title: '未选择文件', detail: '请先选择要重新选取的 .xlsx / .csv 文件。', raw: null, tableId: t.id });
        return;
      }
      var file = fileInput.files[0];
      var base64;
      try { base64 = await readFileBase64(file); } catch (e) {
        renderSyncResult({ kind: 'rejected', title: '读取文件失败', detail: e.message, raw: null, tableId: t.id }); return;
      }
      btn.disabled = true;
      try {
        var res = await api('/tables/' + encodeURIComponent(t.id) + '/sync', {
          method: 'POST',
          body: { file_name: file.name, content_base64: base64, header_row: t.header_row }
        });
        lastSyncResult = { kind: res.status, title: res.message || '', detail: syncDetailText(res), raw: res, tableId: t.id };
        renderSyncResult(lastSyncResult);
        invalidateDetail(t.id);
        await reloadAfterMutation();
        var nd = await getDetail(t.id);
        renderSyncPane(nd, pane);
        lastSyncResult.tableId = t.id;
      } catch (e) {
        var detail = e.details ? JSON.stringify(e.details) : '';
        lastSyncResult = { kind: 'rejected', title: '同步失败：' + e.message + (e.code ? '（' + e.code + '）' : ''), detail: detail, raw: e.details, tableId: t.id };
        renderSyncResult(lastSyncResult);
      } finally { btn.disabled = false; }
    };
  }

  function syncDetailText(res) {
    var parts = [];
    if (res.version) {
      var v = res.version;
      parts.push('版本 ' + v.version_label + '　·　有效 ' + (v.counts && v.counts.valid_rows) + ' / 坏行 ' + (v.counts && v.counts.bad_rows) +
        ' / 重复 ' + (v.counts && v.counts.duplicate_rows) + ' / 冲突 ' + (v.counts && v.counts.conflict_rows));
    }
    if (res.diff) parts.push('相对上一可用版：新增 ' + res.diff.added + ' / 删除 ' + res.diff.removed + ' / 改值 ' + res.diff.changed);
    if (res.alerts) {
      var a = res.alerts, seg = [];
      if (a.added && a.added.length) seg.push('新增列：' + a.added.join('、'));
      if (a.removed && a.removed.length) seg.push('删除列：' + a.removed.join('、'));
      if (a.renamed && a.renamed.length) seg.push('改名：' + a.renamed.map(function (x) { return x.from + '→' + x.to; }).join('、'));
      if (a.order_change) seg.push('列序变化');
      if (a.header_row_change != null) seg.push('标题行变化：' + a.header_row_change);
      if (seg.length) parts.push('结构告警：' + seg.join('；'));
    }
    return parts.join('　');
  }

  function renderSyncResult(r) {
    var box = $('syncResult');
    if (!box) return;
    var cls = r.kind === 'structure_changed' ? 'structure' : (r.kind === 'idempotent' || r.kind === 'new_version' ? 'ok' : 'rejected');
    var html = '<div class="sync-result ' + cls + '"><div class="st-title">' + esc(r.title) + '</div>';
    if (r.detail) html += '<div class="st-detail">' + esc(r.detail) + '</div>';
    if (r.kind === 'structure_changed') html += '<div class="st-detail">原版本保留；源表已暂停，请确认字段后重新启用。</div>';
    if (r.raw && r.raw.key_fields) html += '<div class="st-detail">关联键：' + esc(r.raw.key_fields.join('、')) + '；总行 ' + (r.raw.total_rows || 0) + '，有效 ' + (r.raw.valid_rows || 0) + '。</div>';
    html += '</div>';
    box.innerHTML = html;
  }

  /* ---------------- 版本记录页签 ---------------- */
  function renderVersionsPane(d, pane) {
    var versions = d.versions || [];
    if (!versions.length) { pane.innerHTML = '<p class="muted-list">暂无版本记录。</p>'; return; }
    var html = '<p class="muted-list">当前版本：' + esc(d.table.current_version || '暂无') +
      (d.table.pending_version ? '　·　待确认：' + esc(d.table.pending_version) : '') + '</p>';
    versions.forEach(function (v) {
      var c = v.counts || {};
      var alerts = v.alerts || {};
      var alertSeg = [];
      if (alerts.added && alerts.added.length) alertSeg.push('新增：' + alerts.added.join('、'));
      if (alerts.removed && alerts.removed.length) alertSeg.push('删除：' + alerts.removed.join('、'));
      if (alerts.renamed && alerts.renamed.length) alertSeg.push('改名：' + alerts.renamed.map(function (x) { return x.from + '→' + x.to; }).join('、'));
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
        '<div class="ver-rows" id="rows-' + esc(v.version_label) + '"><button class="link" onclick="__loadRows(\'' + esc(d.table.id) + '\',\'' + esc(v.version_label) + '\')">查看该版本样例</button></div>' +
        '</details>';
    });
    pane.innerHTML = html;
  }

  window.__loadRows = async function (tableId, versionLabel) {
    var box = $('rows-' + versionLabel);
    if (!box) return;
    box.innerHTML = '<small>加载中…</small>';
    try {
      var res = await api('/tables/' + encodeURIComponent(tableId) + '/versions/' + encodeURIComponent(versionLabel) + '/rows?limit=5');
      var cols = res.columns || [];
      var rows = res.rows || [];
      var html = '<table class="rows-table"><thead><tr>' + cols.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>';
      rows.forEach(function (r) {
        html += '<tr>' + cols.map(function (c, ci) {
          var val = Array.isArray(r.cells_list) ? r.cells_list[ci] : (r.cells ? r.cells[c] : '');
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

  /* ---------------- 解析过程面板 ---------------- */
  async function openProcess(id) {
    var proc;
    try {
      var d = await getDetail(id);
      proc = d.process || await api('/tables/' + encodeURIComponent(id) + '/process');
    } catch (e) { setError(e); return; }
    var t = tables.find(function (x) { return x.id === id; }) || {};
    var steps = (proc && proc.steps) || [];
    var html = '<div class="box"><h2>' + esc(t.table_name || '') + '</h2>' +
      '<p class="muted-list">真实解析记录 · 未接模型 / 引用服务。' + esc(proc && proc.truth_note ? proc.truth_note : '') + '</p></div>';
    html += '<section id="flow">' + steps.map(function (st, i) {
      return '<details><summary><b>' + (i + 1) + '. ' + esc(st.title) + '</b>　<span class="tag ' + (st.status === 'warn' ? 'warn' : 'ok') + '">' +
        (st.status === 'warn' ? '待确认' : '已完成') + '</span>　<small>查看依据</small></summary><p>' + esc(st.basis || '') + '</p></details>';
    }).join('') + '</section>';
    html += '<button class="primary" onclick="__openDetail(\'' + esc(id) + '\')">查看解析结果</button>';
    openPanel('解析过程 · ' + (t.table_name || ''), html);
  }
  window.__openProcess = openProcess;

  /* ---------------- 文件读取（base64） ---------------- */
  function readFileBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var url = String(reader.result || '');
        var idx = url.indexOf(',');
        resolve(idx >= 0 ? url.slice(idx + 1) : url);
      };
      reader.onerror = function () { reject(reader.error || new Error('文件读取失败')); };
      reader.readAsDataURL(file);
    });
  }

  /* ---------------- 接入向导（#new 路由 · iframe srcdoc） ---------------- */
  function wizard() { location.hash = 'new'; }

  var GROUPS = [
    { title: '文件与云存储', desc: '本机文件支持 .xlsx 和 .csv，云存储暂未接通。', tags: ['本机文件（浏览器授权读取）', '云存储（配置连接）'], path: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z M3 10h18', enabled: true },
    { title: '数据库与数据仓库', desc: 'MySQL / PostgreSQL / Oracle / SQL Server / 达梦 / 人大金仓；Hive / ClickHouse / Doris / StarRocks 等。', tags: ['配置连接后按库表与元数据发现读取范围'], path: 'M4 6a8 3 0 1 0 16 0a8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0', enabled: false },
    { title: '企业业务系统', desc: '配置 SAP 系统连接，测试通过后保存。', tags: ['SAP', '只读接入'], path: 'M3 21h18M5 21V4h10v17M15 10h4v11M8 8h1m2 0h1M8 12h1m2 0h1M9 21v-5h2v5', enabled: true },
    { title: 'API 与消息流', desc: 'REST API / GraphQL / Webhook / Kafka 等；按接口元数据或响应结构发现对象。', tags: ['配置认证'], path: 'M8 6l-6 6 6 6M16 6l6 6-6 6M14 3l-4 18', enabled: false },
    { title: '协同文档与知识库', desc: '飞书 / 钉钉 / Confluence / SharePoint / 在线文档。', tags: ['需授权'], path: 'M3 5q5-2 9 1 4-3 9-1v15q-5-2-9 0-4-2-9 0ZM12 6v14', enabled: false },
    { title: '网页与其他', desc: 'URL 抓取 / RSS / RPA 兜底采集。', tags: ['更多来源'], path: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18', enabled: false }
  ];

  function showSampleMethod(methodNote,sap){
    fetch('/api/fetch-methods',{cache:'no-store'}).then(r=>r.json()).then(data=>{
      const m=data.items.find(item=>item.code===(sap?'D04.RFC':'D07.FILE'))
      methodNote.textContent='建模取样 · '+m.name+(m.enabled?'':' · 已停用，请在配置管理 → 取数方式中启用')
    }).catch(()=>{methodNote.textContent='暂时无法读取取数方式状态'})
  }

  async function drawDomains(selected){
    const sap=sourceInfo.kind==='SAP', sid=sourceInfo.id
    panel.innerHTML=`<h1>业务域</h1><p id="srcTitle"></p><p class="note" id="readMethod"></p>
      <style>
      #domains select,#domains textarea{display:block;width:100%;padding:10px;border:1px solid #cbd9ea;border-radius:9px;margin:8px 0 16px;font:inherit}
      #domains button{cursor:pointer;background:#fff;border:1px solid #cbd9ea;color:#2456bc;padding:7px 14px;border-radius:8px;font:inherit}
      #domains #bindDomain{background:#245bd3;color:white}
      #domainList>div{display:flex;align-items:center;justify-content:space-between;padding:10px 0;border-top:1px solid #ebeff6}
      #domainStatus{color:#2658a4}
      #available label{display:block;padding:6px}
      </style>
      <div class="box" id="domains">
        <label>从配置管理引入业务域<select id="domainChoice"></select></label>
        <p class="note">新增、改名和排序请到模型的「配置管理 → 业务域」。</p>
        <div id="available"></div>
        <button id="bindDomain">保存关联</button> <button id="unlinkDomain">解除关联</button>
        <p id="domainStatus" role="status"></p>
        <div id="domainList"></div>
      </div>`
    const el=id=>panel.querySelector('#'+id)
    showSampleMethod(el('readMethod'),sap)
    el('srcTitle').textContent=sourceInfo.name
    if(sap && sourceInfo.connection){
      const c=sourceInfo.connection
      el('srcTitle').textContent+=' · '+c.ashost+' · '+c.sid+' / '+c.sysnr+' / '+c.client+' · '+c.lang
    }
    const choice=el('domainChoice'), available=el('available'), list=el('domainList'), status=el('domainStatus')
    let state
    function render(){
      const group=state.groups[choice.selectedIndex], tables=group.tables||[]
      el('unlinkDomain').hidden=group.tables===null
      status.textContent=group.tables===null?'当前来源尚未引入该域。':'已关联 '+tables.length+' 张源表。'
      available.replaceChildren()
      list.replaceChildren()
      if(sap){
        available.innerHTML='<label>指定 SAP 源表<textarea rows="3" placeholder="输入技术表名，多个用逗号、空格或换行分隔"></textarea></label>'
        available.firstChild.lastChild.value=tables.join('，')
      }else{
        for(const t of state.tables){
          const l=document.createElement('label'), cb=document.createElement('input')
          cb.type='checkbox';cb.value=t.id;cb.checked=tables.includes(t.id)
          l.append(cb,' '+t.name);available.append(l)
        }
      }
      for(const k of tables){
        const item=state.tables.find(t=>(sap?t.name:t.id)===k)
        const row=document.createElement('div')
        row.textContent=item?item.name+' · 已引入':k
        if(sap&&!item){
          const btn=document.createElement('button')
          btn.textContent='引入源表'
          btn.onclick=()=>{page='extract';drawSap({source_id:sid,domain:group.name,table:k})}
          row.append(btn)
        }
        list.append(row)
      }
    }
    async function load(extra={}){
      const container=el('domains')
      container.inert=true
      try{
        state=await api('/source-domains',{source_id:sid,...extra})
        if(!container.isConnected)return
        choice.replaceChildren()
        for(const g of state.groups)choice.add(new Option(g.name+(g.tables===null?'':' · 已引入'),g.name))
        const target=extra.domain||selected||state.groups.find(g=>g.tables!==null)?.name
        if(target&&state.groups.some(g=>g.name===target))choice.value=target
        render()
        if(extra.unlink)status.textContent='已解除关联，原有源表和数据保留。'
        else if(extra.domain)status.textContent='已保存关联。'+(sap?'请在下方逐表引入。':'')
      }catch(e){status.textContent=e.message}
      finally{container.inert=false}
    }
    choice.onchange=render
    el('bindDomain').onclick=()=>{
      if(!state)return
      const tables=sap?available.querySelector('textarea').value.toUpperCase().split(/[\s,，、;；]+/).filter(Boolean):
        Array.from(available.querySelectorAll(':checked'),x=>x.value)
      load({domain:choice.value,tables,previous:state.groups[choice.selectedIndex].tables})
    }
    el('unlinkDomain').onclick=async()=>{
      if(state&&await BrainDialog.ask('解除该业务域与当前来源的关联？已引入的源表和数据会保留。'))
        load({domain:choice.value,unlink:true,previous:state.groups[choice.selectedIndex].tables})
    }
    await load()
  }

  function drawSap(assignment) {
    const editing=!!(sourceInfo&&sourceInfo.edit);
    panel.innerHTML = `<h1>${editing?'编辑数据源':'接入 SAP'}</h1>
      <p>${editing?'修改连接参数并重新测试保存':'自定义应用程序服务器　·　只读'}</p>
      <style>
        #sapBox input:not([type=checkbox]),#sapBox select{display:block;width:100%;padding:9px;border:1px solid #cad9eb;border-radius:8px;margin:6px 0 12px;font:inherit}
        #sapBox button{cursor:pointer;background:#235cd5;color:white;border:none;border-radius:9px;padding:10px 16px;font:inherit}
        #sapBox button:disabled{opacity:.45;cursor:default}
        #sapBox .pair{display:grid;grid-template-columns:1fr 1fr;gap:15px}
        main:has(#sapTransfer){width:min(1040px,calc(100% - 32px))}
        #sapTransfer{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:12px;margin-bottom:16px}
        #sapTransfer section{border:1px solid #dae5f1;border-radius:12px;padding:12px;min-width:0}
        #sapTransfer section:last-child{background:#f5f9ff}
        #sapTransfer .fieldRows{height:clamp(200px,32vh,360px);overflow:auto;margin-top:8px;border-top:1px solid #dae5f1}
        #sapTransfer label:not([hidden]){display:flex;gap:7px;align-items:center;padding:6px;cursor:pointer;overflow-wrap:anywhere}
        #sapTransfer label[hidden]{display:none}
        #sapTransfer label:hover{background:#e8f1ff}
        #sapTransfer input[type=checkbox]{width:16px;height:16px;flex-shrink:0;accent-color:#235cd5}
        #sapTransfer .moves{display:grid;align-content:center;gap:10px}
        #sapTransfer #rightMove{background:white;color:#235cd5;border:1px solid #bdd1f4}
        @media(max-width:650px){#sapTransfer{gap:4px}#sapTransfer section,#sapTransfer button{padding:5px;font-size:12px}}
        #sapHint{color:#254f86;position:sticky;bottom:0;background:white;padding:10px 0}
      </style>
      <div class="box" id="sapBox">
        <div id="connectConfig"><p class="note" id="sapMethod"></p><div class="pair">
          <label>描述（选填）<input id="sapLabel" maxlength="60" placeholder="用于区分数据来源"></label>
          <label>应用服务器<input id="ashost" required maxlength="253" placeholder="IP 地址或域名"></label>
          <label>实例编号<input id="sysnr" required inputmode="numeric" maxlength="2" pattern="[0-9]{2}" placeholder="两位数字"></label>
          <label>系统标识<input id="sid" required maxlength="3" pattern="[A-Za-z][A-Za-z0-9]{2}" placeholder="三位系统标识"></label>
          <label>客户端<input id="client" required inputmode="numeric" maxlength="3" pattern="[0-9]{3}" placeholder="三位数字"></label>
          <label>登录语言<input id="lang" required maxlength="2" pattern="[A-Za-z]{2}" placeholder="两位语言代码，如 ZH 或 EN"></label>
        </div>
        <label>SAProuter 字符串（选填）<input id="saprouter" maxlength="255" placeholder="/H/主机/S/服务，不含口令"></label>
        </div><div class="pair"><label>账号<input id="su" autocomplete="off" placeholder="留空沿用已保存账号"></label>
          <label>密码<input id="sp" type="password" autocomplete="new-password" placeholder="留空沿用已保存密码"></label></div>
        <div id="connectActions"><button id="ping">测试连接</button> <button id="save" disabled>保存连接</button>
        <p>保存连接时，账号和密码将存入当前用户的 Windows 凭据管理器，供本机引表与同步使用。</p></div><div id="extract">
        <hr style="border:0;border-top:1px solid #dbe3ed;margin:18px 0">
        <label>源表名称<input id="st" placeholder="输入 SAP 表技术名称" maxlength="30"></label>
        <button id="fields">读取字段</button>
        <div id="sapSelection" hidden>
          <h3>选择接入字段</h3>
          <div id="sapTransfer">
            <section><b>可选字段　<span id="leftCount"></span></b>
              <input id="leftSearch" type="search" placeholder="筛选可选字段">
              <label><input type="checkbox" id="leftAll"> 全选 / 取消全选</label>
              <div class="fieldRows" id="leftRows"></div>
            </section>
            <div class="moves"><button id="leftMove" disabled>移入 →</button><button id="rightMove" disabled>← 移回</button></div>
            <section><b>确定接入　<span id="rightCount"></span></b>
              <input id="rightSearch" type="search" placeholder="筛选确定接入字段">
              <label><input type="checkbox" id="rightAll"> 全选 / 取消全选</label>
              <div class="fieldRows" id="rightRows"></div>
            </section>
          </div>
          <p id="sapWidth"></p>
          <p>这里只保存字段元数据和接入配置，不读取或保存业务实例数据。业务记录在正式查询或指标计算时临时读取。</p>
          <button id="metadata" disabled>保存字段配置</button>
        </div>
        </div><div id="sapHint" role="status"></div>
      </div>`
    const el=id=>panel.querySelector('#'+id)
    if(!assignment)showSampleMethod(el('sapMethod'),true)
    const box=el('sapBox'), hint=el('sapHint'), section=el('sapSelection')
    if(editing){ const c=sourceInfo.connection||{}; if(el('save')) el('save').textContent='保存修改'; for(const [id,val] of Object.entries({sapLabel:sourceInfo.name,ashost:c.ashost,sysnr:c.sysnr,sid:c.sid,client:c.client,lang:c.lang,saprouter:c.saprouter})) if(el(id)) el(id).value=val||''; }
    let ticket=''
    if(assignment){
      panel.querySelector('h1').textContent='引入源表 · '+assignment.table
      panel.querySelector('p').textContent=sourceInfo.name+' / '+assignment.domain
      el('su').closest('.pair').remove()
      el('connectConfig').remove()
      el('connectActions').remove()
      el('st').value=assignment.table
      el('st').readOnly=true
      if(back) back.textContent='← 返回业务域'
    }else el('extract').remove()
    const selected=()=>Array.from(el('rightRows').querySelectorAll('input'))
    function refresh(){
      for(const side of ['left','right']){
        const list=el(side+'Rows'), query=el(side+'Search').value.trim().toUpperCase()
        const labels=Array.from(list.children)
        let shown=0, marked=0
        for(const label of labels){
          const hit=label.textContent.toUpperCase().includes(query)
          label.hidden=!hit
          if(hit){shown++;if(label.firstChild.checked)marked++}
        }
        el(side+'Count').textContent= (query?shown+'/':'')+labels.length
        const all=el(side+'All')
        all.disabled=!shown
        all.checked=shown>0 && shown===marked
        all.indeterminate=marked>0 && marked<shown
        el(side+'Move').disabled=!marked
      }
      const count=selected().length
      el('sapWidth').textContent='已选 '+count+' 个字段'
      el('metadata').disabled=!count
    }
    if(assignment){
      for(const side of ['left','right']){
        const other=side==='left'?'right':'left'
        const list=el(side+'Rows')
        el(side+'Search').oninput=refresh
        list.onchange=refresh
        el(side+'All').onchange=e=>{
          for(const label of list.children)if(!label.hidden)label.firstChild.checked=e.target.checked
          refresh()
        }
        el(side+'Move').onclick=()=>{
          for(const label of Array.from(list.children)){
            if(label.hidden||!label.firstChild.checked)continue
            label.firstChild.checked=false
            el(other+'Rows').append(label)
          }
          el(other+'Search').value=''
          refresh()
          el(other+'Rows').scrollTop=el(other+'Rows').scrollHeight
        }
      }
    }
    const keys=['ashost','sysnr','sid','client','lang','saprouter']
    if(!assignment)for(const id of [...keys,'su','sp']) el(id).oninput=()=>{
      ticket=''
      el('save').disabled=true
      hint.textContent=''
      if(keys.includes(id)) el('sp').value=''
    }
    for(const action of (assignment?['fields','metadata']:(editing?['ping','save']:['ping','save']))) el(action).onclick=async()=>{
      const connection={}
      if(!assignment)for(const id of keys){
        if(!el(id).reportValidity())return
        connection[id]=el(id).value.trim()
      }
      const req=assignment?{...assignment}:(editing?{source_id:sourceInfo.id,connection,label:el('sapLabel').value.trim()}:{connection,label:el('sapLabel').value.trim(),ticket})
      if(!assignment){
        req.user=el('su').value.trim()
        req.password=el('sp').value
        if(!req.user||!req.password){if(!editing){hint.textContent='请填写 SAP 账号和密码。';return}}
      }
      if(action==='metadata'){
        req.fields=selected().map(f=>f.value)
      }
      if(action==='fields')section.hidden=true
      box.inert=true
      if(back) back.style.pointerEvents='none'
      if(back) back.inert=true
      if(action==='ping'){ticket='';el('save').disabled=true}
      hint.textContent=action==='save'?'正在保存连接…':'正在连接 SAP…'
      try{
        const endpoint=editing&&action==='save'?'edit':action
        const res=await api('/sap/connection/'+endpoint,req)
        if(action==='ping'){
          ticket=res.ticket
          el('save').disabled=false
          hint.textContent='连接成功 · '+res.system+' · 实例 '+res.instance+' · 客户端 '+res.client+'。请在 10 分钟内保存连接。'
        }
        if(action==='fields'){
          el('leftSearch').value=el('rightSearch').value=''
          el('leftRows').replaceChildren()
          el('rightRows').replaceChildren()
          for(const col of res.fields){
            const label=document.createElement('label'), input=document.createElement('input')
            input.type='checkbox';input.value=col.name;input.dataset.size=col.length
            label.append(input,' '+col.name+'　'+col.text+' · '+col.length)
            if(res.key_fields?.includes(col.name))label.append(' · 源主键')
            if(col.datatype)label.append(' · '+col.datatype)
            el(res.configured?.includes(col.name)?'rightRows':'leftRows').append(label)
          }
          for(const key of res.configured||[]){
            const item=selected().find(x=>x.value===key)
            if(item)el('rightRows').append(item.parentNode)
          }
          section.hidden=false
          refresh()
          hint.textContent='已读取 '+res.fields.length+' 个字段元数据，尚未读取业务数据。'+(res.changes?.length?'请核对已选字段变化：'+res.changes.join('、'):res.configured?.length?'已恢复原字段选择。':'')
        }
        if(action==='save'||action==='edit'||action==='metadata'){
          if(!assignment)el('sp').value=''
          parent.postMessage({type:'created',sourceId:res.source.id,tables:res.tables,notice:res.notice},parent.location.origin)
        }
      }catch(e){hint.textContent=e.message}
      finally{box.inert=false;if(back){back.inert=false;back.style.pointerEvents=''}}
    }
  }

  function buildSrcdoc(source) {
    var css = '*{box-sizing:border-box}body{margin:0;background:#eff4fa;color:#142640;font:14px/1.55 "Microsoft YaHei UI",system-ui,sans-serif}main{width:min(720px,calc(100% - 32px));margin:22px auto 42px}a{color:#425f82;text-decoration:none;display:inline-block;padding:5px 0;margin-bottom:14px}a:hover{color:#155bd3}section{border:1px solid #dfe7f0;background:white;padding:25px 28px 20px;border-radius:18px;box-shadow:0 6px 26px #1e477008}h1{font-size:23px;margin:0 0 3px;font-weight:650}p{margin:0;color:#677992}.list{display:grid;gap:12px;margin:20px 0 17px}button,input,select{font:inherit;color:inherit}button{cursor:pointer;background:white;border:1px solid #dce5ef;border-radius:12px;padding:12px 16px;text-align:left;transition:.16s}button:hover,button:focus-visible{background:#f5f9ff;border-color:#629af0;box-shadow:0 2px 8px #285ca00d}button:focus-visible,a:focus-visible{outline:2px solid #377ee9;outline-offset:2px}.card{width:100%;display:flex;gap:14px;align-items:flex-start}.glyph{display:grid;place-items:center;background:#eff5ff;color:#3266bf;border-radius:10px;flex:0 0 36px;height:36px;margin-top:2px}svg{width:21px;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}strong{font-size:16px;font-weight:650}.desc{display:block;font-size:13px;color:#5d7089;margin:3px 0 6px}.tags{display:flex;gap:6px;flex-wrap:wrap}small{display:inline-block;border-radius:5px;padding:2px 7px;font-size:12px;color:#536782;background:#f0f4f8}.live{color:#126855;background:#e9f7f2}footer{font-size:12px;color:#687b92;line-height:1.7}label{display:block;margin:15px 0}input:not([type=checkbox]),select{width:100%;display:block;margin-top:6px;padding:10px;border:1px solid #d3dfed;border-radius:8px;background:white}.actions{display:flex;gap:10px;justify-content:flex-end;margin-top:24px}.actions button{padding:8px 15px;border-radius:8px}.primary{background:#245fd3;color:white;border-color:#245fd3}.primary:hover{background:#174ba9}button:disabled{opacity:.45;cursor:default}.box{margin-top:20px;border:1px solid #dee6ef;border-radius:12px;padding:14px 18px;overflow-wrap:anywhere}h2{font-size:17px;margin:0 0 10px}.top,.steps,.pair,.chips,.line{display:flex;align-items:center;gap:12px}.top{justify-content:space-between}.note{font-size:13px;margin:5px 0 0}.steps{margin:21px 0 16px;gap:0}.steps span{flex:1;font-size:13px;color:#718197;border-bottom:2px solid #e6edf6;padding:0 0 10px}.steps .on{color:#205bc8;border-color:#205bc8;font-weight:600}.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:14px;margin:16px 0}.pair label,.chips label,.line{margin:0}form label,.cap{font-weight:550}form input,form select{font-weight:400;min-width:0}form input:focus,form select:focus{outline:2px solid #bfd6ff}em,[role=alert]{color:#b43e33}em{font-style:normal}.chips{flex-wrap:wrap;gap:8px;margin:8px 0}.chips label,.line{padding:9px;border:1px solid #dce5ef;border-radius:9px;font-size:13px;font-weight:400;cursor:pointer}.chips label:has(:checked),.line:has(:checked){background:#eff5ff;border-color:#82a9f4}.chips input,.line input{accent-color:#245fd3;vertical-align:middle;margin-right:7px}.line{margin:8px 0;overflow-wrap:anywhere}.line button{margin-left:auto;border:0;padding:4px;color:#2865b9}.drop{margin:8px 0;padding:19px;text-align:center;border:1px dashed #90b3e0;border-radius:12px;background:#f6faff}.drop button{padding:6px 13px;border-radius:8px;margin-top:10px;color:#245fc4}.drop input[hidden]{display:none}.actions{padding-top:18px;border-top:1px solid #e8eef5}.locked-tag{color:#97520a;background:#fff3dc}.sheet-row{border:1px solid #e3eaf3;border-radius:12px;padding:13px 15px;margin:12px 0}.sheet-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.sheet-meta{color:#667995;font-size:12px}.cols-preview table{border-collapse:collapse;width:100%;font-size:13px;margin-top:8px}.cols-preview th,.cols-preview td{border:1px solid #e3eaf3;padding:6px 9px;text-align:left}.cols-preview th{background:#f4f7fc}.warn-box{margin-top:10px;color:#b43e33;font-size:13px}@media(max-width:570px){main{margin-top:10px;width:calc(100% - 24px)}section{padding:19px 14px}.card{gap:10px;padding:12px}.glyph{flex-basis:30px;height:30px}h1{font-size:21px}.desc{overflow-wrap:anywhere}}';

    var groupsJson = JSON.stringify(GROUPS);

    var innerScript = [
      'var groups=' + groupsJson + ';',
      'var panel=document.querySelector("#panel"),back=document.querySelector("#back");',
      'var page="list",step=1,name="",desc="",file=null,fileName="",fileBase64="",preview=null,selected={},busy=false,lockedId=0;',
      'function esc(v){return String(v==null?"":v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;")}',
      'function readB64(f){return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){var u=String(r.result||"");var i=u.indexOf(",");res(i>=0?u.slice(i+1):u)};r.onerror=function(){rej(r.error||new Error("文件读取失败"))};r.readAsDataURL(f)})}',
      'async function api(path,body){var opt={method:body?"POST":"GET",headers:{"Content-Type":"application/json"}};if(body)opt.body=JSON.stringify(body);var res=await fetch("/api/v1"+path,opt);var t=await res.text();var d=t?JSON.parse(t):null;if(!res.ok){var e=(d&&d.error)||{};throw{message:e.message||("HTTP "+res.status),code:e.code||"",details:e.details||null}}return d}',
      'function nav(p){page=p;draw()}',
      'back.onclick=function(e){e.preventDefault();if(page==="extract"){nav("domains")}else if(page==="list"||page==="domains"){parent.postMessage({type:"close"},"*")}else{nav("list")}}',
      'var sourceInfo='+JSON.stringify(source?{id:source.id,name:source.name,kind:source.kind,edit:source.edit===true,connection:source.kind==='SAP'?JSON.parse(source.description).connection:null}:null).replace(/</g,'\\u003c')+';',
      showSampleMethod.toString(),
      drawDomains.toString(),
      drawSap.toString(),
      'function draw(){',
      '  if(page==="domains"){back.textContent="← 返回数据接入";return drawDomains()}',
      '  if(page==="sap")return drawSap();',
      '  if(page==="list")return drawList();',
      '  if(page.indexOf("locked/")===0)return drawLocked(Number(page.split("/")[1]));',
      '  return drawLocal();',
      '}',
      'function drawList(){',
      '  var cards=groups.map(function(g,k){',
      '    var tags=g.tags.map(function(x){return "<small>"+esc(x)+"</small>"}).join("")+',
      '      (g.enabled?"":\'<small class="locked-tag">未接通</small>\');',
      '    return "<button class=\\"card\\" data-i=\\""+k+"\\">"+',
      '      "<span class=\\"glyph\\"><svg aria-hidden=\\"true\\" viewBox=\\"0 0 24 24\\"><path d=\\""+g.path+"\\"/></svg></span>"+',
      '      "<span><strong>"+esc(g.title)+"</strong><span class=\\"desc\\">"+esc(g.desc)+"</span><span class=\\"tags\\">"+tags+"</span></span></button>";',
      '  }).join("");',
      '  panel.innerHTML="<h1>接入一个新来源</h1><p>选择来源类型。可接入本机文件或企业业务系统中的 SAP。</p><div class=\\"list\\">"+cards+"</div>" +',
      '    "<footer>本机文件在浏览器读取并提交隔离服务解析；SAP 由本机服务读取，其他系统尚未接通。</footer>";',
      '  panel.querySelectorAll(".card").forEach(function(el){el.onclick=function(){var g=groups[Number(el.dataset.i)];if(Number(el.dataset.i)===2){nav("sap")}else if(g.enabled){nav("local/1")}else{lockedId=Number(el.dataset.i);nav("locked/"+lockedId)}}})',
      '}',
      'function drawLocked(k){',
      '  var g=groups[k];',
      '  var steps=["连接配置","认证测试","发现对象","读取范围"];',
      '  panel.innerHTML="<h1>"+esc(g.title)+"</h1><p>"+esc(g.desc)+"</p>"+',
      '    "<div class=\\"steps\\">"+steps.map(function(s,i){return "<span class=\\"\\">"+(i+1)+"　"+s+"</span>"}).join("")+"</div>"+',
      '    "<div class=\\"box\\"><h2>未接通后端</h2><p class=\\"note\\">该来源类型本批未接入真实后端：不会读取外部系统、不会创建来源、不会写入任何数据。</p></div>"+',
      '    "<div class=\\"actions\\"><button type=\\"button\\" id=\\"lkBack\\">返回来源选择</button><button class=\\"primary\\" disabled>接入并自动解析（未接通）</button></div>";',
      '  document.querySelector("#lkBack").onclick=function(){nav("list")}',
      '}',
      'function drawLocal(){',
      '  step=Number(page.split("/")[1]);',
      '  if(step===1)return step1();',
      '  if(step===2)return step2();',
      '  return step3();',
      '}',
      'function step1(){',
      '  panel.innerHTML="<div class=\\"top\\"><h1>文件与云存储</h1><small class=\\"live\\">本机文件 · 浏览器读取</small></div>"+',
      '    "<p class=\\"note\\">选择 .xlsx / .csv 文件，文件在本机读取后提交隔离服务解析，不上传外部系统。</p>"+',
      '    "<div class=\\"steps\\"><span class=\\"on\\">1　选择文件</span><span>2　核对信息</span><span>3　文件清单</span><span>4　读取范围</span></div>"+',
      '    "<form autocomplete=\\"off\\"><label>来源名称 <em>*</em><input id=\\"wName\\" maxlength=\\"60\\" placeholder=\\"选择文件后自动建议，可修改\\" value=\\""+esc(name)+"\\"></label>"+',
      '    "<label>来源描述（选填）<input id=\\"wDesc\\" maxlength=\\"120\\" placeholder=\\"简要说明业务用途\\" value=\\""+esc(desc)+"\\"></label>"+',
      '    "<div class=\\"drop\\"><div style=\\"color:#3266bf;width:30px;margin:auto\\"><svg viewBox=\\"0 0 24 24\\"><path d=\\""+groups[0].path+"\\"/></svg></div><b>拖放文件到这里</b><div><button type=\\"button\\" id=\\"wPick\\">选择文件</button></div><input hidden id=\\"wFile\\" type=\\"file\\" accept=\\".xlsx,.csv\\"></div>"+',
      '    "<div class=\\"line\\" id=\\"wLine\\"></div><p class=\\"note\\">支持 xlsx / csv；仅在本机读取文件信息并提交隔离服务。</p><p role=\\"alert\\" id=\\"wErr\\"></p>"+',
      '    "<div class=\\"actions\\"><button type=\\"button\\" id=\\"wCancel\\">取消</button><button class=\\"primary\\" id=\\"wNext\\">读取文件并预览</button></div></form>";',
      '  var fInp=document.querySelector("#wFile"),wLine=document.querySelector("#wLine"),wErr=document.querySelector("#wErr");',
      '  function showLine(){wLine.innerHTML=esc(fileName)+" · "+Math.ceil(file.size/1024)+" KB<button type=\\"button\\" id=\\"wRm\\">移除</button>";document.querySelector("#wRm").onclick=function(){file=null;fileName="";fileBase64="";showLine()}}',
      '  if(file)showLine();',
      '  document.querySelector("#wPick").onclick=function(){fInp.click()};',
      '  fInp.onchange=function(){if(fInp.files&&fInp.files.length)onFile(fInp.files[0])};',
      '  var drop=document.querySelector(".drop");drop.ondragover=function(e){e.preventDefault()};drop.ondrop=function(e){e.preventDefault();if(e.dataTransfer.files&&e.dataTransfer.files.length)onFile(e.dataTransfer.files[0])};',
      '  function onFile(f){if(!/^\\.(xlsx|csv)$/i.test(f.name.slice(f.name.lastIndexOf(".")))){wErr.textContent="仅支持 .xlsx / .csv 文件。";return}file=f;fileName=f.name;if(!name){name=f.name.replace(/\\.[^.]+$/,"");document.querySelector("#wName").value=name}wErr.textContent="";showLine()}',
      '  document.querySelector("#wName").oninput=function(e){name=e.target.value};',
      '  document.querySelector("#wDesc").oninput=function(e){desc=e.target.value};',
      '  document.querySelector("#wCancel").onclick=function(){parent.postMessage({type:"close"},"*")};',
      '  document.querySelector("#wNext").onclick=async function(){',
      '    wErr.textContent="";',
      '    if(!name.trim()){wErr.textContent="请填写来源名称。";return}',
      '    if(!file){wErr.textContent="请先选择 .xlsx / .csv 文件。";return}',
      '    busy=true;document.querySelector("#wNext").disabled=true;',
      '    try{fileBase64=await readB64(file);preview=await api("/sources/preview",{file_name:fileName,content_base64:fileBase64});selected={};(preview.sheets||[]).forEach(function(sh){selected[sh.sheet_index]={checked:true,headerRow:sh.header_row}});nav("local/2")}',
      '    catch(e){wErr.textContent=e.message+(e.code?"（"+e.code+"）":"")}',
      '    finally{busy=false;var b=document.querySelector("#wNext");if(b)b.disabled=false}',
      '  }',
      '}',
      'function step2(){',
      '  var sheets=(preview&&preview.sheets)||[];',
      '  var html="<p class=\\"note\\">逐表勾选是否接入；切换标题行后自动重新预览该表。至少保留 1 张表。</p>";',
      '  sheets.forEach(function(sh){',
      '    var sel=selected[sh.sheet_index]||{checked:true,headerRow:sh.header_row};',
      '    var dup={};(sh.columns||[]).forEach(function(c){dup[c.raw]=(dup[c.raw]||0)+1});',
      '    var pendingN=(sh.columns||[]).filter(function(c){return !String(c.label||"").trim()}).length;',
      '    var cols=(sh.columns||[]).map(function(c){return "<td>"+esc(c.raw)+(dup[c.raw]>1?"<span class=\\"pos-badge\\">#pos "+(c.pos+1)+"</span>":"")+"</td>"}).join("");',
      '    var sample=(sh.sample_rows||[]).slice(0,5).map(function(row){return "<tr>"+row.map(function(v){return "<td>"+esc(v==null?"":v)+"</td>"}).join("")+"</tr>"}).join("");',
      '    html+="<div class=\\"sheet-row\\" data-sheet=\\""+sh.sheet_index+"\\">"+',
      '      "<div class=\\"sheet-head\\"><input type=\\"checkbox\\" class=\\"sc\\" "+(sel.checked?"checked":"")+">"+',
      '      "<h2>"+esc(sh.table_name||sh.sheet_name)+"</h2><span class=\\"sheet-meta\\">"+esc(sh.file_name||fileName)+" · 工作表「"+esc(sh.sheet_name||"")+"」</span>"+',
      '      "<label class=\\"sheet-meta\\">标题行 <select class=\\"hr\\">"+(sh.header_candidates||[]).map(function(r){return "<option value=\\""+r+"\\" "+(r===sel.headerRow?"selected":"")+">第 "+r+" 行</option>"}).join("")+"</select></label></div>"+',
      '      "<div class=\\"cols-preview\\"><table><thead><tr>"+cols+"</tr></thead><tbody>"+sample+"</tbody></table></div>"+',
      '      "<div class=\\"sheet-meta\\">预计待确认字段："+pendingN+" 个　·　数据行约 "+(sh.data_rows||0)+" 行</div></div>";',
      '  });',
      '  html+="<p role=\\"alert\\" id=\\"wErr\\"></p><div class=\\"actions\\"><button type=\\"button\\" id=\\"wBack\\">上一步</button><button class=\\"primary\\" id=\\"wNext\\">下一步</button></div>";',
      '  panel.innerHTML=html;',
      '  var wErr=document.querySelector("#wErr");',
      '  panel.querySelectorAll(".sheet-row").forEach(function(row){',
      '    var idx=Number(row.dataset.sheet),check=row.querySelector(".sc"),hr=row.querySelector(".hr");',
      '    check.onchange=function(){selected[idx]={checked:check.checked,headerRow:Number(hr.value)}};',
      '    hr.onchange=async function(){selected[idx]={checked:check.checked,headerRow:Number(hr.value)};wErr.textContent="";try{',
      '      var pv=await api("/sources/preview",{file_name:fileName,content_base64:fileBase64,sheets:[{sheet_index:idx,header_row:Number(hr.value)}]});',
      '      var fresh=(pv.sheets||[]).find(function(x){return x.sheet_index===idx});',
      '      if(fresh)preview.sheets=preview.sheets.map(function(x){return x.sheet_index===idx?fresh:x});',
      '      step2();',
      '    }catch(e){wErr.textContent=e.message+(e.code?"（"+e.code+"）":"")}}',
      '  });',
      '  document.querySelector("#wBack").onclick=function(){nav("local/1")};',
      '  document.querySelector("#wNext").onclick=function(){',
      '    var chosen=Object.keys(selected).filter(function(k){return selected[k].checked});',
      '    if(!chosen.length){wErr.textContent="请至少选择 1 张工作表。";return}',
      '    nav("local/3");',
      '  }',
      '}',
      'function step3(){',
      '  var chosen=(preview.sheets||[]).filter(function(sh){return selected[sh.sheet_index]&&selected[sh.sheet_index].checked});',
      '  var html="<div class=\\"box\\"><strong>"+esc(name)+"</strong><p class=\\"note\\">本机文件 · "+esc(fileName)+(desc?"　·　"+esc(desc):"")+"</p></div>";',
      '  html+="<h2 style=\\"margin-top:18px\\">确认接入（"+chosen.length+" 张源表）</h2>";',
      '  chosen.forEach(function(sh){var sel=selected[sh.sheet_index];var pendingN=(sh.columns||[]).filter(function(c){return !String(c.label||"").trim()}).length;',
      '    html+="<div class=\\"sheet-row\\"><div class=\\"sheet-head\\"><h2>"+esc(sh.table_name||sh.sheet_name)+"</h2><span class=\\"sheet-meta\\">标题行 "+sel.headerRow+"　·　"+(sh.columns||[]).length+" 列　·　待确认 "+pendingN+" 个</span></div></div>"})',
      '  html+="<p class=\\"note\\">接入后所有源表默认未启用；可在画布逐表确认字段后手动启用。</p>";',
      '  html+="<p role=\\"alert\\" id=\\"wErr\\"></p><div class=\\"actions\\"><button type=\\"button\\" id=\\"wBack\\">上一步</button><button class=\\"primary\\" id=\\"wConfirm\\">确认接入</button></div>";',
      '  panel.innerHTML=html;',
      '  var wErr=document.querySelector("#wErr");',
      '  document.querySelector("#wBack").onclick=function(){nav("local/2")};',
      '  document.querySelector("#wConfirm").onclick=async function(){',
      '    wErr.textContent="";var btn=document.querySelector("#wConfirm");btn.disabled=true;',
      '    var tablesBody=chosen.map(function(sh){var sel=selected[sh.sheet_index];return{sheet_index:sh.sheet_index,table_name:sh.table_name||sh.sheet_name,header_row:sel.headerRow}});',
      '    try{',
      '      var res=await api("/sources",{name:name.trim(),kind:"本机文件",description:desc.trim(),file_name:fileName,content_base64:fileBase64,tables:tablesBody});',
      '      parent.postMessage({type:"created",sourceId:res.source&&res.source.id,name:res.source&&res.source.name,notice:res.notice,tables:res.tables},"*");',
      '    }catch(e){wErr.textContent=e.message+(e.code?"（"+e.code+"）":"")+(e.details?"　"+JSON.stringify(e.details):"");btn.disabled=false}',
      '  }',
      '}',
      'if(sourceInfo&&!sourceInfo.edit)page="domains";else if(sourceInfo&&sourceInfo.edit)page="sap";draw();'
    ].join('\n');

    return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>接入一个新来源 · 交互预览</title><style>' + css + '</style>' +
      '<main><a id="back" href="#home">← 返回数据接入</a><section id="panel"></section></main><script>' + innerScript + '<\/script></html>';
  }

  function route() {
    if (location.hash === '#new' || location.hash==='#domains' || location.hash==='#edit') {
      const current=sources.find(s=>s.id===srcFilter)||null
      if(location.hash==='#edit'&&!current){location.replace('#home');return}
      if(location.hash==='#domains'&&!current){location.replace('#home');return}
      if (frame) return;
      frame = document.createElement('iframe');
      frame.title = location.hash==='#edit'?'编辑数据源':(current?'来源业务域':'接入新来源');
      frame.srcdoc = buildSrcdoc(location.hash==='#edit'?Object.assign({},current,{edit:true}):current);
      document.body.append(frame);
      document.body.style.overflow = 'hidden';
    } else {
      if (frame) { frame.remove(); frame = null; }
      document.body.style.overflow = '';
    }
  }
  window.onhashchange = route;

  window.onmessage = function (e) {
    if (!frame || e.source !== frame.contentWindow) return;
    var d = e.data || {};
    if (d.type === 'created') {
      reloadAfterMutation().then(function () {
        if (d.sourceId) scope(d.sourceId);
        setNotice(d.notice || ('已接入 ' + (d.tables ? d.tables.length : 0) + ' 张源表，全部默认未启用。'));
      });
    }
    location.replace('#home');
    route();
  };

  /* ---------------- AI 规则交互 ---------------- */
  function bindAsk() {
    $('ask').onsubmit = function (e) {
      e.preventDefault();
      var q = $('promptBox').value.trim();
      if (!q) return;
      var m;
      if ((m = /^只看(已启用|未启用|待确认)$/.exec(q))) {
        $('filter').value = m[1];
        $('query').value = '';
        paint();
      } else if ((m = /^(启用|停用)\s+(.+)$/.exec(q))) {
        var action = m[1] === '启用';
        var name = m[2].trim();
        var hit = tables.filter(function (t) { return (srcFilter < 0 || t.source_id === srcFilter) && t.table_name === name; });
        if (hit.length === 1) openToggle([hit[0].id], action);
        else setNotice('请先选定来源并输入唯一的完整表名；同名多表请改用卡片按钮操作。');
      } else {
        $('query').value = q.replace(/^查找/, '').trim();
        $('filter').selectedIndex = 0;
        paint();
      }
    };
  }

  /* ---------------- 事件绑定与初始化 ---------------- */
  // 内联 HTML 处理器需要的全局导出（原型 on* 属性写法保留）
  window.paint = paint;
  window.pickAll = window.__pickAll;
  window.wizard = wizard;
  window.scope = scope;
  window.__ingestReload = loadAll;
  Object.defineProperty(window, 'list', { get: function () { return list; }, set: function (v) { list = v; }, configurable: true });

  $('switcher').onclick = function () { list = !list; paint(); };
  $('query').oninput = paint;
  $('filter').onchange = paint;
  $('checkAll').onchange = function (e) { window.__pickAll(e.target.checked); };
  $('drawer').addEventListener('close', function () { lastSyncResult = null; });
  bindAsk();
  route();
  loadAll();
})();
