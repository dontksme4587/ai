/* 数据对象管理页 · API 驱动逻辑（api-v2）
 * 全部数据来自 /api/v2（来源/表/字段/样例以 catalog 为主）；不使用 localStorage / sessionStorage 存业务数据。
 * 无种子对象、无预置分组、无演示卡片；断服时只显示错误条，不渲染示例数据。
 * 页面基准：v1.2 工作画布（卡片/列表/血缘图、五页签、派生选择、浮动助手、抽屉内常驻交互）。
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const S = window.BrainSite;
  const DO_API = S.DO_API_PREFIX;
  const esc = S.esc;

  /* ---------- 全局状态 ---------- */
  let meta = null;
  let groups = [], domains = [];
  let objects = [];
  let catalog = { sources: [] };
  let groupFilter = -1;          // -1 全部；否则 group_id
  let view = 0;                  // 0 卡片 1 列表 2 血缘图
  let filters = { query: '', state: '全部状态', way: '全部创建方式', src: '' };
  let detailId = null;
  let detailTab = 0;
  let detailData = null;
  let editor = null;             // 编辑器工作模型
  let graphFull = false;         // 血缘图是否展开全部字段
  let assistantHome = [];        // 首页助手消息节点（抽屉打开前备份）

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
      res = await fetch(DO_API + path, opt);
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

  /* ---------- catalog 查找 ---------- */
  function tableById(tid) {
    if (!tid) return null;
    for (const s of catalog.sources || []) {
      for (const t of (s.tables || [])) {
        if (t.id === tid) return t;
      }
    }
    return null;
  }
  function sourceById(sid) {
    return (catalog.sources || []).find((x) => x.id === sid) || null;
  }
  function fieldOf(t, pos) {
    return (t.fields || []).find((f) => f.pos === pos);
  }
  function sourceText(f) {
    return [f.raw, f.label !== f.raw && f.label].filter(Boolean).join(' · ');
  }
  function fieldLabel(t, pos) {
    const f = t && fieldOf(t, pos);
    if (!f) return '#' + pos;
    const dup = (t.fields || []).filter((x) => x.label === f.label).length > 1;
    return sourceText(f) + (dup && !f.raw ? ' #' + pos : '');
  }
  function keyFieldsOf(t) { return t.key_fields || []; }
  function usableTablesOfSource(sid) {
    const s = sourceById(sid);
    if (!s) return [];
    return (s.tables || []).filter((t) => t.enabled && t.usable);
  }

  /* ---------- 文案 / 状态 ---------- */
  const ORIGIN_LABEL = { manual: '人工创建', ai: 'AI 创建', inherit: '继承派生', copy: '复制派生' };
  function originLabel(o) { return ORIGIN_LABEL[o.origin] || o.origin_label || o.origin; }
  function statusTagCls(o) {
    if (o.status === 'published') return 'ok';
    if (o.status === 'draft') return 'warn';
    return '';
  }
  function wayMatch(o, way) {
    switch (way) {
      case '人工创建': return o.origin === 'manual';
      case 'AI 创建': return o.origin === 'ai';
      case '继承派生': return o.origin === 'inherit';
      case '复制派生': return o.origin === 'copy';
      case 'AI 反向创建': return false;
      default: return true;
    }
  }

  /* ---------- 提示条 / 错误条 ---------- */
  function showAlert(e) {
    const bar = $('alertBar');
    if (!e) { bar.classList.remove('show'); return; }
    bar.querySelector('.alert-msg').textContent =
      '无法连接隔离服务：' + (e.message || '未知原因') + '。请确认已运行 启停\\start.ps1 后重试。';
    bar.classList.add('show');
  }
  function showNotice(text) { $('note').textContent = text || ''; }

  /* ---------- 主装载 ---------- */
  async function loadAll() {
    showAlert(null);
    showNotice('');
    let healthOk = true;
    try {
      await fetch(S.API_PREFIX + '/health');
    } catch (e) {
      healthOk = false;
      showAlert({ message: (e && e.message) || '网络失败' });
    }
    if (healthOk) {
      try {
        const [m, ob, gp, cat] = await Promise.all([
          api('/meta'), api('/objects'), api('/groups'), api('/catalog')
        ]);
        meta = m; objects = ob.objects || []; groups = gp.groups || []; domains = gp.domains || []; catalog = cat || { sources: [] };
      } catch (e) {
        showAlert(e);
        objects = []; groups = []; catalog = { sources: [] };
      }
    } else {
      objects = []; groups = []; catalog = { sources: [] };
    }
    renderSide();
    renderMain();
  }

  /* ---------- 左侧分组栏 ---------- */
  function renderSide() {
    const side = $('side');
    const total = objects.length;
    let html = '<h3>对象分组<button class="primary" type="button" id="addGroupBtn">＋ 新建分组</button></h3><nav aria-label="对象分组">';
    html += '<button class="source summary ' + (groupFilter === -1 ? 'sel' : '') + '" data-g="-1">' +
      '<span class="info"><b>全部对象</b></span><strong>' + total + ' 个对象</strong></button><hr>';
    groups.forEach((g) => {
      const sel = groupFilter === g.id;
      const cnt = objects.filter((o) => o.group_id === g.id).length;
      html += '<button class="source ' + (sel ? 'sel' : '') + '" data-g="' + esc(g.id) + '" title="' + esc(g.name) + '">' +
        '<span class="info"><b>' + esc(g.name) + '</b><small>' + esc(g.domain || '待关联业务域') + '</small></span>' +
        '<small>' + cnt + ' 个对象</small></button>';
    });
    html += '</nav>';
    side.innerHTML = html;
    side.querySelectorAll('[data-g]').forEach((btn) => {
      btn.addEventListener('click', () => {
        groupFilter = btn.dataset.g === '-1' ? -1 : btn.dataset.g;
        renderSide(); renderMain();
      });
    });
    $('addGroupBtn').addEventListener('click', () => openCreateGroupPanel());
  }

  function openCreateGroupPanel(current) {
    panel(current?'编辑分组':'新建分组',
      '<form id="ng"><label>分组名称<input id="gn" maxlength="18" required placeholder="1–18 字"></label>' +
      '<label>业务域<select id="groupDomain" required><option value="">请选择业务域</option></select></label>' +
      '<div class="bar" style="margin-top:12px"><button class="primary" type="submit">保存</button>' +
      '<button type="button" class="link" id="ngCancel">取消</button></div></form><div id="ngProblem" role="status"></div>');
    for(const name of domains)$('groupDomain').add(new Option(name,name))
    $('gn').value=current?.name||''
    $('groupDomain').value=current?.domain||''
    $('ngCancel').onclick = closeDrawer;
    $('ng').onsubmit = async (e) => {
      e.preventDefault();
      const name = $('gn').value.trim();
      const problem = $('ngProblem');
      if (!name) { problem.innerHTML = '<div class="check">请填写分组名称。</div>'; return; }
      try {
        const res = await api(current?'/groups/'+encodeURIComponent(current.id):'/groups',
          {method:current?'PUT':'POST',body:{name,domain:$('groupDomain').value}});
        groupFilter = (res.group && res.group.id) || -1;
        await loadAll();
        closeDrawer();
        showNotice('已保存分组 · ' + name);
      } catch (err) {
        problem.innerHTML = '<div class="check">' + esc(err.message) + (err.code ? '（' + esc(err.code) + '）' : '') + '</div>';
      }
    };
  }

  /* ---------- 筛选 ---------- */
  function visibleObjects() {
    const q = filters.query.trim().toLowerCase();
    return objects.filter((o) => {
      if (groupFilter !== -1 && o.group_id !== groupFilter) return false;
      if (filters.state !== '全部状态' && o.status_label !== filters.state) return false;
      if (filters.src && o.source_id !== filters.src) return false;
      if (filters.way !== '全部创建方式' && !wayMatch(o, filters.way)) return false;
      if (q) {
        const hay = [o.name, o.field_text, o.table_text, (o.attribute_names || []).join(' ')]
          .join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function derivationDesc(o) {
    if (o.origin === 'inherit') return '继承自「' + (o.parent_object_name || '—') + '」v' + (o.parent_version_no || 1) + '（锁定）';
    if (o.origin === 'copy') return '复制自「' + (o.parent_object_name || '—') + '」v' + (o.parent_version_no || 1) + '（仅溯源）';
    return o.group_name || '未分组';
  }

  /* ---------- 主区渲染 ---------- */
  function renderMain() {
    const list = visibleObjects();
    const groupsEl = $('side');
    const g = groupFilter === -1 ? null : groups.find((x) => x.id === groupFilter);
    $('heading').textContent = g ? g.name : '全部对象';
    if(g){
      const btn=document.createElement('button')
      btn.type='button';btn.className='link';btn.textContent='编辑分组'
      btn.onclick=()=>openCreateGroupPanel(g)
      $('heading').append(' ',btn)
    }
    const published = list.filter((o) => o.status === 'published').length;
    $('counts').textContent = list.length + ' 个对象 · 已发布 ' + published;

    $('views').innerHTML = ['卡片', '列表', '血缘图'].map((x, k) =>
      '<button type="button" class="' + (k === view ? 'sel' : '') + '" data-view="' + k + '">' + x + '</button>').join('');
    $('views').querySelectorAll('[data-view]').forEach((b) => {
      b.onclick = () => { view = Number(b.dataset.view); renderMain(); };
    });

    const cards = $('cards');
    cards.className = ['', 'list', 'graph'][view];

    if (filters.way === 'AI 反向创建') {
      cards.innerHTML = '<div class="empty">AI 反向创建由策略共建发起，本阶段未接入。</div>';
      return;
    }
    if (!list.length) {
      cards.innerHTML = '<div class="empty">暂无数据对象：请先在「数据接入」接入并启用来源表，再点「＋ 新建对象」。' +
        '<div><a class="link" href="/数据接入.html">前往数据接入 →</a></div></div>';
      return;
    }
    cards.innerHTML = list.map((o) => view === 2 ? graphCard(o) : cardHTML(o)).join('');
    cards.querySelectorAll('[data-open]').forEach((el) => {
      el.onclick = (e) => { e.stopPropagation(); openDetail(el.dataset.open, Number(el.dataset.tab || 0)); };
    });
    cards.querySelectorAll('[data-action]').forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        const id = el.dataset.action;
        if (el.dataset.act === 'edit') openEditor(id);
        else if (el.dataset.act === 'derive') openDerive(id);
        else if (el.dataset.act === 'delete') deleteAsset('data', id);
      };
    });
  }

  function objectActions(o) {
    const del = '<button type="button" class="link danger" data-act="delete" data-action="' + esc(o.id) + '">删除</button>';
    if (o.status === 'disabled') return del;
    return del + '<button type="button" class="push" data-act="edit" data-action="' + esc(o.id) + '">编辑</button>' +
      (o.status === 'published' ? '<button type="button" data-act="derive" data-action="' + esc(o.id) + '">派生</button>' : '');
  }

  function cardHTML(o) {
    const act = objectActions(o);
    const blueTag = o.origin === 'ai' ? ' blue' : '';
    let originLine = derivationDesc(o);
    if (o.based_on_published) originLine += ' · 修改草稿（已发布 v' + (o.published_version_no || '') + ' 仍生效）';
    return '<article data-open="' + esc(o.id) + '">' +
      '<div class="row"><small>' + esc(o.source_name || '') + '</small>' +
      '<span class="push tag ' + statusTagCls(o) + '">' + esc(o.status_label) + '</span></div>' +
      '<h2><button type="button" data-open="' + esc(o.id) + '" data-tab="0">' + esc(o.name) + '</button></h2>' +
      '<small class="origin">' + esc(o.grain || '') + ' · ' + (o.attribute_count || 0) + ' 个属性 · v' + (o.latest_version_no || 1) + '</small>' +
      '<p><span class="tag' + blueTag + '">' + esc(originLabel(o)) + '</span>　' + esc(originLine) + '</p>' +
      '<footer><button type="button" class="link" data-open="' + esc(o.id) + '" data-tab="2">血缘</button>' + act + '</footer>' +
      '</article>';
  }

  function graphCard(o) {
    const children = (detailData && detailData.children) || [];
    const childNames = (o.children_names || []).length ? o.children_names.join('、') : '暂无引用';
    let parentNode = '';
    if (o.parent_object_id) {
      const modeLabel = o.origin === 'copy' ? '复制派生 · 仅溯源' : '继承派生 · 固定引用';
      parentNode = '<button type="button" data-open="' + esc(o.parent_object_id) + '" data-tab="2">' +
        '<small>' + esc(modeLabel) + '</small>' + esc(o.parent_object_name || '—') + ' v' + (o.parent_version_no || 1) + '</button>';
    }
    return '<div class="box"><div class="path">' +
      '<div><small>' + esc(o.source_name || '') + '</small>' + esc(o.main_table_name || '') + ' → ' + esc(o.field_text || '') + '</div>' +
      parentNode +
      '<button type="button" class="node" data-open="' + esc(o.id) + '" data-tab="0"><small>数据对象 · v' + (o.latest_version_no || 1) + '</small>' + esc(o.name) + '</button>' +
      '<div><small>下游引用</small>' + esc(childNames) + '</div>' +
      '</div><div class="bar">' + objectActions(o) + '</div></div>';
  }

  /* ---------- 抽屉通用 ---------- */
  function panel(title, body) {
    leaveDraftAssistant();
    if (!chatHidden()) closeChat();
    $('caption').textContent = title;
    $('pane').innerHTML = body;
    $('pane').onclick = null; $('pane').onchange = null; $('pane').onsubmit = null;
    $('drawer').classList.remove('aiwide');
    if (!$('drawer').open) $('drawer').showModal();
    $('drawer').scrollTop = 0;
    enterDraftAssistant();
  }
  function closeDrawer() { $('drawer').close(); }
  function chatHidden() { return $('chat').hidden; }

  /* ---------- 校验反馈组件 ---------- */
  function levelIcon(level) {
    if (level === 'pass') return '✓';
    if (level === 'warn') return '!';
    return '✕';
  }
  function levelTagCls(level) {
    if (level === 'pass') return 'ok';
    if (level === 'warn') return 'warn';
    return 'bad';
  }
  function renderValidation(v) {
    if (!v) return '<p class="muted-list">暂无校验结果。</p>';
    let html = '<div class="vfeedback">';
    if(v.sample_check?.warning)html+='<p class="warn">⚠ '+esc(v.sample_check.warning)+'</p>';
    else if(v.sample_check?.passed)html+='<p>样本校验通过 · '+esc(v.sample_check.checked_at)+'</p>' +
      v.sample_check.notes.map(line=>'<small>'+esc(line)+'</small>').join('<br>');
    (v.checks || []).forEach((c) => {
      html += '<div class="vcheck ' + c.level + '"><span class="vico">' + levelIcon(c.level) + '</span>' +
        '<div class="vbody"><div class="vtitle">' + esc(c.label) + '</div>' +
        '<div class="vmsg">' + esc(c.message || '') + '</div></div></div>';
    });
    const fb = (v.feedback || []).filter((f) => f.level !== 'pass');
    if (fb.length) {
      html += '<details open><summary><span class="tag">反馈明细</span></summary>';
      fb.forEach((f) => {
        html += '<p><span class="tag ' + levelTagCls(f.level) + '">' + esc(f.code || f.level) + '</span> ' +
          esc(f.title || '') + '：' + esc(f.message || '') + '</p>';
      });
      html += '</details>';
    }
    const st = (v.computed && v.computed.join_stats) || [];
    if (st.length && !v.metadata_only) {
      html += '<details open><summary><span class="tag">匹配统计</span></summary>';
      st.forEach((j) => {
        html += '<p>· ' + esc(j.table_name) + '（' + esc(j.how || '') + '）：匹配 ' + (j.matched_main || 0) +
          '，未匹配 ' + (j.unmatched_main || 0) + '，多行匹配 ' + (j.multi_match_main || 0) +
          (j.unmatched_examples && j.unmatched_examples.length ? '；样例 ' + esc(j.unmatched_examples.join('、')) : '') +
          (j.multi_match_examples && j.multi_match_examples.length ? '；多行样例 ' + esc(j.multi_match_examples.join('、')) : '') + '</p>';
      });
      if (v.computed) {
        html += '<p>· 结果行数 ' + (v.computed.result_rows != null ? v.computed.result_rows : '—') +
          '，唯一结果 ' + (v.computed.unique_result_rows != null ? v.computed.unique_result_rows : '—') + '</p>';
      }
      html += '</details>';
    }
    html += '</div>';
    return html;
  }

  /* ---------- 详情抽屉 ---------- */
  async function openDetail(id, tab) {
    detailId = id; detailTab = tab || 0;
    let d;
    try {
      d = await api('/objects/' + encodeURIComponent(id));
    } catch (e) {
      showAlert(e); return;
    }
    detailData = d;
    renderDetail();
  }

  function renderDetail() {
    const d = detailData;
    const o = d.object;
    const tabs = ['属性', '来源与关联', '血缘与影响', '版本', '数据预览'];
    const head = '<div class="row"><span class="tag ' + statusTagCls(o) + '">' + esc(o.status_label) + '</span>' +
      '<small>' + esc(originLabel(o)) + ' · v' + (o.latest_version_no || 1) + '</small>' +
      (o.based_on_published ? '<small class="warn">已发布 v' + (o.published_version_no || '') + ' 仍生效</small>' : '') +
      '<span class="push muted-list">来源：' + esc(o.source_name || '') + '　主表：' + esc(o.main_table_name || '') + '</span></div>';
    const tabsHtml = '<section class="bar tabs">' + tabs.map((x, k) =>
      '<button type="button" class="' + (k === detailTab ? 'sel' : '') + '" data-tab="' + k + '">' + x + '</button>').join('') + '</section>';
    const body = head + tabsHtml + '<div id="paneBody"></div>' + detailActionBar(o);
    panel(o.name, body);
    $('paneBody').dataset.oid = o.id;
    $('pane').querySelectorAll('[data-tab]').forEach((b) => {
      b.onclick = () => { detailTab = Number(b.dataset.tab); renderDetail(); };
    });
    renderDetailTab();
  }

  function detailActionBar(o) {
    let actions = '';
    if (o.status === 'draft') {
      actions = '<button type="button" id="actEdit">编辑草稿</button>' +
        '<button type="button" class="primary" id="actPublish">发布</button>';
    } else if (o.status === 'published') {
      actions = '<button type="button" id="actEdit">编辑新版</button>' +
        '<button type="button" class="primary" id="actDerive">派生对象</button>' +
        '<button type="button" class="push" id="actDisable">停用</button>';
    } else {
      actions = '<small>已停用，保留历史记录（不可编辑/发布/派生）。</small>';
    }
    return '<hr><div class="bar">' + actions + '</div>';
  }

  function renderDetailTab() {
    const d = detailData;
    const body = $('paneBody');
    if (!body) return;
    if (detailTab === 0) renderAttrsTab(d, body);
    else if (detailTab === 1) renderSourceRelTab(d, body);
    else if (detailTab === 2) renderLineageTab(d, body);
    else if (detailTab === 3) renderVersionsTab(d, body);
    else renderPreviewTab(d, body);

    if(detailTab===4){
      const b=document.createElement('button');b.textContent='查看实例';b.className='primary';
      b.onclick=()=>ModelSamples.view('data',d.definition);body.prepend(b);
    }
    const edit = $('actEdit');
    if (edit) edit.onclick = () => openEditor(d.object.id);
    const pub = $('actPublish');
    if (pub) pub.onclick = () => openPublish(d.object.id);
    const der = $('actDerive');
    if (der) der.onclick = () => openDerive(d.object.id);
    const dis = $('actDisable');
    if (dis) dis.onclick = () => openDisable(d.object.id);
  }

  function attrMappingInfo(a) {
    const m = a.mapping;
    if (!m || m.type == null) return { table: '—', field: '待指定', cls: 'warn', label: '待映射' };
    if (m.type === 'expression') return { table: '—', field: m.expr || '（表达式未求值）', cls: 'blue', label: '派生表达式（未求值）' };
    const t = tableById(m.table_id);
    return {
      table: t ? t.table_name : '—',
      field: t ? fieldLabel(t, m.pos) : (m.field || '—'),
      cls: 'ok', label: '直接映射'
    };
  }

  function aiTraceBox(tr) {
    if (!tr) return '';
    return '<section class="box ai-trace">' +
      '<div class="bar"><b>AI 批量创建追溯</b><span class="tag blue">本地规则 · 未接真实大模型</span>' +
        (tr.batch_id ? '<button type="button" class="link push" id="aiTraceBatch">查看来源批次</button>' : '') + '</div>' +
      '<div class="meta-row"><span>批次：<b>' + esc(tr.batch_id || '—') + '</b></span>' +
        '<span>清单：<b>' + esc(tr.list_id || '—') + ' · rev ' + esc(tr.list_rev != null ? tr.list_rev : '—') + '</b></span>' +
        '<span>系统/目录：<b>' + esc(tr.catalog_name || '—') + '</b></span>' +
        '<span>Client：<b>' + esc(tr.client || '—') + '</b></span></div>' +
      '<div class="meta-row"><span>原需求：<b>' + esc(tr.query || '—') + '</b></span></div>' +
      '<div class="meta-row"><span>来源表：<b>' + esc(tr.tech_name || '—') + ' ' + esc(tr.cn_name || '') + '</b>（' + esc(tr.resource_type || '—') + '）</span>' +
        '<span>来源版本：<b>' + esc(tr.source_version || '—') + '</b></span>' +
        '<span>规则版本：<b>' + esc(tr.rules_version || '—') + '</b></span></div>' +
      '<div class="meta-row"><span>推荐依据：<b>' + esc(tr.recommendation_basis || '—') + '</b></span>' +
        '<span>创建时间：<b>' + esc(tr.created_at || '—') + '</b></span>' +
        '<span>来源摘要：<b>' + esc(String(tr.source_digest || '').slice(0, 12) || '—') + '</b></span></div>' +
      '<p class="sub">' + esc(tr.note || '本地规则解析 · 未接真实大模型') + '</p></section>';
  }

  function renderAttrsTab(d, body) {
    const def = d.definition || { attributes: [] };
    const attrs = def.attributes || [];
    const tr = d.ai_create || (d.object && d.object.ai_create) || null;
    let html = aiTraceBox(tr);
    html += '<div class="bar"><h3 style="margin:0">字段映射</h3><small>每行代表 ' + esc(d.object.grain || '') + ' · ' + attrs.length + ' 个属性</small></div>';
    html += '<div class="table"><table><tr><th>属性编码</th><th>属性描述</th><th>来源表</th><th>原字段 / 公式</th><th>取值方式</th></tr>';
    attrs.forEach((a) => {
      const info = attrMappingInfo(a);
      const inheritTag = (a.origin === 'inherit' || a.from_parent_aid) ? ' <span class="tag blue">继承自父对象</span>' : '';
      html += '<tr><td>' + esc(a.code || '—') + '</td><td><b>' + esc(a.name) + '</b></td><td>' + esc(info.table) + '</td><td>' + esc(info.field) + '</td>' +
        '<td><span class="tag ' + info.cls + '">' + esc(info.label) + '</span>' + inheritTag + '</td></tr>';
    });
    html += '</table></div>';
    html += '<section class="box"><h3 style="margin:0 0 8px">校验摘要</h3>' + renderValidation(d.validation) + '</section>';
    body.innerHTML = html;
    const tb = $('aiTraceBatch');
    if (tb && tr) tb.onclick = () => aiOpenBatch(tr.batch_id);
  }

  /* ---------- 血缘 / 关联 SVG 图 ---------- */
  function buildGraph(def, opts) {
    opts = opts || {};
    const full = !!opts.full;
    const main = tableById(def.main_table_id);
    if (!main) return '<div class="box"><b>待选择主表</b></div>';
    const joins = def.joins || [];

    function listFields(t, j) {
      const arr = keyFieldsOf(t).map((k) => k.pos);
      if (j) {
        j.on.forEach((p) => { if (!arr.includes(p.right)) arr.push(p.right); });
        j.fixed.forEach((f) => { if (!arr.includes(f.pos)) arr.push(f.pos); });
      } else {
        joins.forEach((join) => join.on.forEach((p) => arr.push(p.left)));
      }
      if (full) return (t.fields || []).map((f) => f.pos);
      return [...new Set(arr)];
    }

    const mainFs = listFields(main, null);
    const nodes = [{ t: main, x: 10, fs: mainFs, join: null }];
    let y = 12;
    joins.forEach((j) => {
      const t = tableById(j.table_id);
      if (!t) return;
      const fs = listFields(t, j);
      nodes.push({ t, x: 408, fs, join: j, y: y });
      y += 84 + 30 * fs.length;
    });
    const H = Math.max(y, 84 + 30 * mainFs.length);
    nodes[0].y = Math.max(0, (H - 56 - mainFs.length * 30) / 2);

    let svg = '<defs><marker id="arrow-do" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path fill="#336bd8" d="M0 0L7 3.5L0 7Z"/></marker></defs>';
    nodes.forEach((n, i) => {
      const fs = n.fs;
      const h = 54 + fs.length * 30;
      svg += '<g transform="translate(' + n.x + ' ' + n.y + ')">' +
        '<rect width="276" height="' + h + '" rx="12" fill="white" stroke="#baccdf"/>' +
        '<rect x="1" y="1" width="274" height="39" rx="11" fill="#e4efff"/>' +
        '<text x="14" y="25" fill="#164eae" font-weight="600">' + esc(n.t.table_name) + '</text>' +
        '<text x="260" y="25" text-anchor="end" font-size="12" fill="#4267a1">' + (i ? esc(n.join.how + ' · 关联表') : '主表') + '</text>';
      fs.forEach((pos, k) => {
        const f = fieldOf(n.t, pos);
        const isKey = keyFieldsOf(n.t).some((kf) => kf.pos === pos);
        let fixedVal = '';
        if (n.join) {
          const fx = n.join.fixed.find((x) => x.pos === pos);
          if (fx) fixedVal = fx.value;
        }
        svg += '<g transform="translate(0 ' + (42 + 30 * k) + ')">' +
          '<rect width="275" height="29" fill="transparent"/>' +
          '<text x="12" y="20" font-size="11" fill="#987116">' + (isKey ? '关联' : '') + '</text>' +
          '<text x="40" y="20" fill="#2258b9">' + esc(f ? sourceText(f) : '#' + pos) + '</text>' +
          (fixedVal ? '<text x="260" y="20" text-anchor="end" font-size="13" fill="#5a708e">' + esc(fixedVal) + '</text>' : '') +
          '</g>';
      });
      svg += '</g>';
      if (i) {
        n.join.on.forEach((p) => {
          const sy = nodes[0].y + 57 + nodes[0].fs.indexOf(p.left) * 30;
          const ey = n.y + 57 + fs.indexOf(p.right) * 30;
          svg += '<path d="M286 ' + sy + ' C354 ' + sy + ' 340 ' + ey + ' 405 ' + ey + '" fill="none" stroke="#336bd8" stroke-width="2" marker-end="url(#arrow-do)"/>';
        });
      }
    });
    const w = joins.length ? 696 : 298;
    return '<div class="diagram"><svg viewBox="0 0 ' + w + ' ' + H + '" style="width:100%;min-width:' + (joins.length ? 560 : 260) + 'px;max-width:' + (joins.length ? 720 : 320) + 'px">' + svg + '</svg></div>';
  }

  function joinSummaryLines(def) {
    const main = tableById(def.main_table_id);
    return (def.joins || []).map((j) => {
      const t = tableById(j.table_id);
      const parts = [j.how + ' JOIN ' + (t ? t.table_name : j.table_id)];
      j.on.forEach((p) => {
        parts.push((main ? main.table_name : '主表') + '.' + fieldLabel(main, p.left) + ' = ' +
          (t ? t.table_name : '关联表') + '.' + fieldLabel(t, p.right));
      });
      j.fixed.forEach((f) => {
        parts.push(fieldLabel(t, f.pos) + ' = ' + f.value);
      });
      return parts.join('　');
    });
  }

  function renderSourceRelTab(d, body) {
    const def = d.definition || {};
    let html = '<div class="bar"><b>' + esc(d.object.source_name || '') + '</b>' +
      '<small>关联键仅用于关联配置，源表主键以数据字典为准</small>' +
      '<button type="button" class="link push" id="expandKeys">' + (graphFull ? '只看关键字段' : '展开全部字段') + '</button></div>';
    html += buildGraph(def, { full: graphFull });
    const lines = joinSummaryLines(def);
    if (lines.length) html += lines.map((x) => '<p class="sub">' + esc(x) + '</p>').join('');
    if (def.rule_text) html += '<p class="sub">关联条件：' + esc(def.rule_text) + '</p>';
    html += '<section class="box"><h3 style="margin:0 0 8px">校验与匹配情况</h3>' + renderValidation(d.validation) +
      '<p class="muted-list">蓝线由主表指向关联表。</p></section>';
    body.innerHTML = html;
    $('expandKeys').onclick = () => { graphFull = !graphFull; renderSourceRelTab(d, body); };
  }

  function renderLineageTab(d, body) {
    const o = d.object;
    let html = '<div class="path">' +
      '<div><small>' + esc(o.source_name || '') + '</small>' + esc(o.main_table_name || '') + '</div>';
    if (d.parent) {
      const p = d.parent;
      const modeLabel = p.mode === 'copy' ? '复制派生（创建血缘）' : '继承派生（锁定父版本 v' + (p.version_no || 1) + '）';
      html += '<button type="button" data-open-parent="' + esc(p.object_id) + '"><small>' + esc(modeLabel) + '</small>' +
        esc(p.name) + ' v' + (p.version_no || 1) + '</button>';
    }
    html += '<button type="button" class="node"><small>数据对象 · v' + (o.latest_version_no || 1) + '</small>' + esc(o.name) + '</button>';
    const children = d.children || [];
    html += '<div><small>下游引用</small>' + (children.length ? children.map((c) => esc(c.name)).join('、') : '暂无引用') + '</div></div>';

    if (d.parent) {
      const p = d.parent;
      html += '<section class="box"><h3 style="margin:0 0 6px">父对象</h3>' +
        '<p>' + esc(p.name) + ' v' + (p.version_no || 1) + ' · ' +
        (p.mode === 'copy' ? '复制派生（创建血缘）' : '继承派生（锁定父版本 v' + (p.version_no || 1) + '）') + '</p>' +
        (p.note ? '<p class="muted-list">' + esc(p.note) + '</p>' : '') + '</section>';
    }

    html += '<h3>派生去向与影响</h3>';
    if (children.length) {
      children.forEach((c) => {
        const note = c.mode === 'copy' ? '复制派生 · 仅溯源' : '继承 v' + (c.parent_version_no || 1) + '，升级需确认';
        html += '<p><button type="button" class="link" data-open-parent="' + esc(c.object_id) + '">' +
          esc(c.name) + ' · ' + esc(note) + '</button></p>';
      });
    } else {
      html += '<p class="muted-list">暂无派生去向。</p>';
    }
    const ds = d.downstream || {};
    html += '<section class="box"><h3 style="margin:0 0 6px">下游使用方</h3><p class="muted-list">' +
      esc(ds.message || '未接引用服务：业务对象尚未接入（阶段三），无法判断下游业务引用影响。') + '</p></section>';
    body.innerHTML = html;
    body.querySelectorAll('[data-open-parent]').forEach((el) => {
      el.onclick = () => openDetail(el.dataset.openParent, 2);
    });
  }

  function renderVersionsTab(d, body) {
    const o = d.object;
    const wv = d.working_version || {};
    let html = '<section class="box"><div class="bar"><b>v' + (wv.version_no || o.latest_version_no || 1) + '</b>' +
      '<span class="tag ' + statusTagCls(o) + '">' + esc(wv.state_label || o.status_label) + '</span>' +
      '<small>' + esc(originLabel(o)) + '</small></div>' +
      '<p class="sub">粒度：' + esc(o.grain || '') + ' · 属性 ' + (o.attribute_count || 0) + ' 个</p></section>';
    html += '<h3>版本记录</h3>';
    const versions = d.versions || [];
    if (!versions.length) html += '<p class="muted-list">暂无版本记录。</p>';
    versions.forEach((v) => {
      html += '<details class="ver-item"><summary><span class="ver-head"><span class="ver-no">v' + v.version_no + '</span>' +
        '<span class="tag ' + (v.state === 'published' ? 'ok' : v.state === 'retired' || v.state === 'discarded' ? '' : 'warn') + '">' +
        esc(v.state_label || v.state) + '</span><span class="ver-meta">' + esc(v.created_at || '') +
        '　·　粒度 ' + esc(v.grain || '') + '　·　属性 ' + (v.attribute_count || 0) + '</span></span></summary>' +
        '<div class="ver-meta" data-ver="' + v.version_no + '"><button type="button" class="link" data-replay="' + v.version_no + '">查看该版本定义</button></div></details>';
    });
    html += '<p class="muted-list">历史版本为只读快照；已发布版本的修改进入新草稿。</p>';
    body.innerHTML = html;
    body.querySelectorAll('[data-replay]').forEach((btn) => {
      btn.onclick = async () => {
        const box = body.querySelector('[data-ver="' + btn.dataset.replay + '"]');
        if (!box) return;
        box.innerHTML = '<small>加载中…</small>';
        try {
          const res = await api('/objects/' + encodeURIComponent(o.id) + '/versions/' + btn.dataset.replay);
          const def = res.definition || { attributes: [] };
          const attrs = (def.attributes || []).map((a) => a.name).join('、');
          box.innerHTML = '<div class="muted-list">属性：' + esc(attrs || '—') + '</div>' +
            '<div class="muted-list">关联：' + joinSummaryLines(def).map(esc).join('；') + '</div>' +
            renderValidation(res.validation);
        } catch (e) {
          box.innerHTML = '<small style="color:#9c2b22">版本回放失败：' + esc(e.message) + '</small>';
        }
      };
    });
  }

  function renderPreviewTab(d, body) {
    if(d.validation?.metadata_only || (!d.preview?.rows?.length && d.preview?.note?.includes('未读取业务记录'))){
      body.innerHTML='<p>按已配置的字段与关联条件临时取样，仅用于核对当前定义。</p>';
      return;
    }
    const pv = d.preview || {};
    const cols = pv.columns || [];
    const rows = pv.rows || [];
    let html = '<div class="table"><table><thead><tr>' + cols.map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>';
    rows.forEach((r) => {
      html += '<tr>' + cols.map((_, i) => '<td>' + esc(r[i] != null ? r[i] : '—') + '</td>').join('') + '</tr>';
    });
    html += '</tbody></table></div>';
    html += '<p class="muted-list">' + esc(pv.note || '预览来自源表版本快照（最多 20 行）；派生表达式仅登记不求值。') + '</p>';
    const unmatched = pv.unmatched || [];
    if (unmatched.length) {
      html += '<section class="box"><h3 style="margin:0 0 6px">未匹配信息</h3>';
      unmatched.forEach((u) => {
        html += '<p class="muted-list">· ' + esc(u.table_name) + '：' + (u.count || 0) + ' 条未匹配' +
          (u.examples && u.examples.length ? '（样例 ' + esc(u.examples.join('、')) + '）' : '') + '</p>';
      });
      html += '</section>';
    }
    body.innerHTML = html;
  }

/* ---------- AI 批量创建（自然语言选表 → 可编辑清单 → 批量创建草稿 → 结果核对） ---------- */
  const AI_PAGE_SIZES = [20, 50, 100];
  let aiMeta = null;             // /ai-create/catalogs 缓存
  let aiRecent = [];             // 最近 AI 生成记录
  let aiList = null;             // 当前建议清单（服务端 state）
  let aiBatch = null;            // 当前批次结果
  let aiSel = null;              // 多系统选择上下文 { res, query, ctxKey }
  let aiIdem = '';               // 当前清单 rev 的确认幂等键（断线重试复用）
  let aiIdemRev = 0;
  let aiUi = {
    q: '', status: '', open: {}, busy: false, msg: '', msgKind: 'ok', resultMsg: '',
    panelQuery: '', panelCtx: '', loadSeq: 0, page: 1, pageSize: 50,
    recentOpen: false, recentErr: '', adjustOpen: false,
    add: null, confirmDel: null, highlight: ''
  };

  function aiWide(on) { $('drawer').classList.toggle('aiwide', !!on); }
  function aiCtxKey(c) { return c && c.kind && c.id ? (c.kind + '::' + c.id) : ''; }
  function aiSourceText(ctx) {
    const eng = (aiMeta && aiMeta.engine) || {};
    const base = (eng.engine === 'rules_only_local' || !eng.real_model_connected)
      ? '本地规则 · 未接真实大模型' : (eng.engine || 'AI 引擎');
    if (ctx && ctx.kind === 'source') return base + ' · 本机已登记来源';
    if (ctx && ctx.is_simulation === false) return base + ' · 已登记来源';
    return base + (ctx?.is_simulation ? ' · 模拟目录' : ' · 未选择来源');
  }
  function aiSourceTag(ctx) {
    return '<span class="tag blue ai-source-tag">' + esc(aiSourceText(ctx)) + '</span>';
  }
  function aiShowMsg(text, kind) {
    aiUi.msg = text || '';
    aiUi.msgKind = kind || 'warn';
    const box = $('aiMsg');
    if (box) { box.hidden = !aiUi.msg; box.className = 'ai-note ' + aiUi.msgKind; box.textContent = aiUi.msg; }
  }
  function aiResetListUi() {
    aiUi.q = ''; aiUi.status = ''; aiUi.open = {}; aiUi.page = 1; aiUi.pageSize = 50;
    aiUi.adjustOpen = false; aiUi.add = null; aiUi.confirmDel = null; aiUi.highlight = '';
    aiUi.msg = ''; aiUi.resultMsg = ''; aiUi.busy = false;
  }

  async function openCreatePanel(prefill) {
    if (prefill && prefill.type) prefill = null;   // 点按钮传入的 Event 不是预填
    if (prefill && typeof prefill.query === 'string') aiUi.panelQuery = prefill.query;
    if (prefill && typeof prefill.ctx === 'string') aiUi.panelCtx = prefill.ctx;
    aiUi.recentOpen = false;                       // 每次打开默认折叠
    aiUi.recentErr = '';
    aiWide(true);
    const seq = ++aiUi.loadSeq;
    panel('新建数据对象', '<div class="loading">正在读取可用系统/目录与最近AI生成记录…</div>');
    aiWide(true);
    let cats = null, recent = null, errText = '', recentErr = '';
    const [cRes, rRes] = await Promise.allSettled([api('/ai-create/catalogs'), api('/ai-create/recent')]);
    if (cRes.status === 'fulfilled') cats = cRes.value; else errText = (cRes.reason && cRes.reason.message) || '请求失败';
    if (rRes.status === 'fulfilled') recent = rRes.value; else recentErr = (rRes.reason && rRes.reason.message) || '读取失败';
    if (seq !== aiUi.loadSeq || !$('drawer').open) return;
    if (!cats) {
      panel('新建数据对象',
        '<section class="box"><b>无法读取 AI 创建目录</b><p class="sub">' + esc(errText) + '；可先使用人工创建，或检查服务后重试。</p>' +
        '<div class="bar"><button type="button" class="primary" id="aiRetryLoad">重试读取</button><button type="button" id="manualBtn">人工创建</button></div></section>');
      aiWide(true);
      $('aiRetryLoad').onclick = () => openCreatePanel();
      $('manualBtn').onclick = () => openNewEditor('manual', null);
      return;
    }
    aiMeta = cats;
    aiRecent = (recent && recent.lists) || [];
    aiUi.recentErr = recentErr;
    renderCreatePanel();
  }

  function renderCreatePanel() {
    const contexts = (aiMeta && aiMeta.contexts) || [];
    const eng = (aiMeta && aiMeta.engine) || {};
    const curCtx = aiUi.panelCtx || '';
    let opts = '<option value="">自动判断（按需求识别系统/目录；匹配多个时会先问）</option>';
    contexts.forEach((c) => {
      const tags = [];
      if (c.is_simulation) tags.push(c.kind === 'source' ? '本机来源 · 规则模拟' : '模拟目录');
      if (c.connected === false) tags.push('未连接 · 仅参考');
      if (c.client) tags.push('Client ' + c.client);
      opts += '<option value="' + esc(aiCtxKey(c)) + '"' + (aiCtxKey(c) === curCtx ? ' selected' : '') + '>' +
        esc(c.label) + (tags.length ? '（' + esc(tags.join(' · ')) + '）' : '') + '</option>';
    });
    const gid = groupFilter >= 0 ? groupFilter : null;
    const grp = gid ? groups.find((g) => g.id === gid) : null;
    const body =
      '<section class="box ai-head ai-create-box">' +
        '<div class="bar"><b>AI 创建</b>' + aiSourceTag(null) + '<span class="push tag">规则版本 ' + esc(eng.rules_version || '—') + '</span></div>' +
        '<label class="ai-query-label">需求描述<textarea id="aiQuery" rows="4" maxlength="500" placeholder="例如：创建 MM 模块采购业务相关数据对象；或：我要一张采购订单明细，带供应商名称">' + esc(aiUi.panelQuery || '') + '</textarea></label>' +
        '<div class="ai-context-row"><label>系统 / 目录 <small>（可留空自动判断）</small><select id="aiCtx">' + opts + '</select></label>' +
        '<div class="sub" id="aiCtxHint"></div></div>' +
        '<div class="bar" style="margin-top:10px">' +
          '<button class="primary" type="button" id="aiGen">生成建议清单</button>' +
          '<button type="button" id="manualBtn">人工创建</button>' +
          '<small class="push">' + (grp ? '将放入分组：' + esc(grp.name) : '将放入：未分组') + ' · 只建草稿，不发布</small>' +
        '</div>' +
        '<div id="aiErr" class="ai-note warn" hidden></div>' +
      '</section>' +
      '<section class="box ai-recent-box" id="aiRecentBox">' +
        '<div class="bar"><b>最近AI生成记录</b>' +
          '<button type="button" class="link" id="aiRecentToggle" data-ai="recent-toggle">' + (aiUi.recentOpen ? '收起' : '展开') + '</button>' +
          '<button type="button" class="link" id="aiRecentRefresh" data-ai="recent-refresh"' + (aiUi.recentOpen ? '' : ' hidden') + '>刷新</button>' +
        '</div>' +
        '<div id="aiRecent"' + (aiUi.recentOpen ? '' : ' hidden') + '></div>' +
      '</section>';
    panel('新建数据对象', body);
    aiWide(true);
    const ctxSel = $('aiCtx');
    const hint = () => {
      const c = contexts.find((x) => aiCtxKey(x) === ctxSel.value);
      $('aiCtxHint').innerHTML = c
        ? esc(c.description || '') + ' · 系统：' + esc(c.system || '—') + ' · Client：' + esc(c.client || '—') +
          ' · 可建资源 ' + (c.table_count != null ? c.table_count : (c.resource_count || 0)) + ' 个' +
          (c.connected === false ? ' <span class="tag warn">未连接，仅参考，不能直接创建</span>' : '')
        : '不指定时由系统按需求关键词判断目录；若多个目录都匹配，会先让你选要用哪个系统的数据。';
    };
    ctxSel.onchange = () => { aiUi.panelCtx = ctxSel.value; hint(); };
    hint();
    $('manualBtn').onclick = () => openNewEditor('manual', null);
    $('aiGen').onclick = aiGenerate;
    $('aiQuery').onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); aiGenerate(); } };
    $('pane').onclick = aiOnClick; $('pane').onchange = null; $('pane').onsubmit = null;
    renderAiRecent();
  }

  function aiToggleRecent() {
    aiUi.recentOpen = !aiUi.recentOpen;
    const body = $('aiRecent'), btn = $('aiRecentToggle'), ref = $('aiRecentRefresh');
    if (body) body.hidden = !aiUi.recentOpen;
    if (btn) btn.textContent = aiUi.recentOpen ? '收起' : '展开';
    if (ref) ref.hidden = !aiUi.recentOpen;
    if (aiUi.recentOpen) aiLoadRecent();
  }

  function renderAiRecent() {
    const box = $('aiRecent');
    if (!box) return;
    if (aiUi.recentErr) {
      box.innerHTML = '<div class="ai-note warn">最近AI生成记录读取失败：' + esc(aiUi.recentErr) + ' <button type="button" class="link" data-ai="recent-refresh">重试</button></div>';
      return;
    }
    if (!aiRecent.length) { box.innerHTML = '<p class="sub">还没有 AI 生成记录。输入需求生成第一份建议清单试试。</p>'; return; }
    let html = '';
    aiRecent.forEach((r) => {
      const done = !!r.last_batch_id;
      html += '<div class="ai-rem-item">' +
        '<div style="flex:1;min-width:220px"><b>' + esc(r.query || '') + '</b>' +
        '<div class="ai-sub"><span>时间：' + esc(r.updated_at || '—') + '</span>' +
          '<span class="tag ' + (done ? 'ok' : 'warn') + '">' + (done ? '已确认批次' : '待确认') + '</span></div></div>' +
        '<button type="button" data-ai="recent-list" data-id="' + esc(r.list_id) + '">打开清单</button>' +
        (done ? '<button type="button" class="primary" data-ai="recent-batch" data-id="' + esc(r.last_batch_id) + '">查看批次</button>' : '') +
        '</div>';
    });
    box.innerHTML = html;
  }

  async function aiSuggest(query, ctxKey, groupId) {
    const body = { query: query };
    if (groupId) body.group_id = groupId;
    if (ctxKey) {
      const k = ctxKey.indexOf('::');
      body.context_kind = ctxKey.slice(0, k);
      body.context_id = ctxKey.slice(k + 2);
    }
    return api('/ai-create/suggest', { method: 'POST', body: body });
  }

  async function aiGenerate() {
    const qEl = $('aiQuery'), cEl = $('aiCtx'), btn = $('aiGen'), errBox = $('aiErr');
    const q = (qEl ? qEl.value : '').trim();
    if (!q) {
      if (errBox) { errBox.hidden = false; errBox.textContent = '请先输入要创建的数据对象需求，例如：创建 MM 模块采购业务相关数据对象'; }
      if (qEl) qEl.focus();
      return;
    }
    const ctxKey = cEl ? cEl.value : '';
    aiUi.panelQuery = q; aiUi.panelCtx = ctxKey;
    if (btn) { btn.disabled = true; btn.textContent = '正在按目录规则整理…'; }
    if (errBox) errBox.hidden = true;
    try {
      const res = await aiSuggest(q, ctxKey, groupFilter >= 0 ? groupFilter : null);
      if (res.needs_system_selection) { aiSel = { res: res, query: q, ctxKey: ctxKey }; renderAiSystemSelect(); return; }
      aiList = res; aiBatch = null; aiSel = null; aiIdem = ''; aiIdemRev = 0;
      aiResetListUi();
      renderAiWorkspace();
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = '生成建议清单'; }
      if (errBox) { errBox.hidden = false; errBox.textContent = '生成失败：' + ((e && e.message) || '请求失败'); }
    }
  }

  function renderAiSystemSelect() {
    aiWide(true);
    const res = aiSel.res;
    const opts = (res.options || []).map((o, i) =>
      '<button type="button" class="ai-option" data-ai="sel-option" data-idx="' + i + '">' +
        '<b>' + esc(o.label || o.id) + '</b>' +
        '<div class="ai-sub"><span class="tag">' + esc(o.system || '—') + '</span>' +
        (o.client ? '<span class="tag">Client ' + esc(o.client) + '</span>' : '') +
        (o.connected === false ? '<span class="tag warn">未连接 · 仅参考</span>' : '<span class="tag ok">已登记</span>') +
        '</div>' +
        (o.matched && o.matched.length ? '<small>命中：' + esc(o.matched.join('、')) + '</small>' : '') +
      '</button>').join('');
    const body =
      '<section class="box ai-head">' +
        '<div class="bar"><b>' + esc(res.question || '要用哪个系统的数据？') + '</b>' + aiSourceTag(null) + '</div>' +
        '<p class="sub">你的需求：<b>' + esc(aiSel.query) + '</b></p>' +
        '<p class="sub">多个已登记目录/来源都匹配到了相关内容，系统不默认选第一条，请确认要用哪个系统的数据（同名表在不同 Client 是不同对象）。</p>' +
        opts +
      '</section>' +
      '<button type="button" data-ai="sel-back">返回修改需求</button>';
    panel('AI 创建 · 选择系统', body);
    aiWide(true);
    $('pane').onclick = aiOnClick; $('pane').onchange = null; $('pane').onsubmit = null;
  }

  async function aiPickOption(idx) {
    if (!aiSel) return;
    const opt = (aiSel.res.options || [])[idx];
    if (!opt) return;
    const query = aiSel.query;
    const ctxKey = opt.kind + '::' + opt.id;
    aiUi.panelQuery = query; aiUi.panelCtx = ctxKey;
    panel('AI 创建 · 选择系统', '<div class="loading">已选「' + esc(opt.label) + '」，正在按目录规则整理清单…</div>');
    try {
      const res = await aiSuggest(query, ctxKey, groupFilter >= 0 ? groupFilter : null);
      aiList = res; aiBatch = null; aiSel = null; aiIdem = ''; aiIdemRev = 0;
      aiResetListUi();
      renderAiWorkspace();
    } catch (e) { showAlert(e); openCreatePanel({ query: query, ctx: ctxKey }); }
  }

  async function aiLoadRecent() {
    try {
      const r = await api('/ai-create/recent');
      aiRecent = r.lists || [];
      aiUi.recentErr = '';
      if ($('aiRecent')) renderAiRecent();
    } catch (e) {
      aiUi.recentErr = (e && e.message) || '读取失败';
      if ($('aiRecent')) renderAiRecent();
    }
  }

  async function aiOpenList(id) {
    try {
      if (!aiMeta) {
        try { aiMeta = await api('/ai-create/catalogs'); } catch (e) { /* 列表内容不依赖目录缓存 */ }
      }
      const res = await api('/ai-create/lists/' + encodeURIComponent(id));
      aiList = res; aiBatch = null; aiIdem = ''; aiIdemRev = 0;
      aiResetListUi();
      renderAiWorkspace();
    } catch (e) { showAlert(e); }
  }

  async function aiOpenBatch(id) {
    if (!id) return;
    try {
      const res = await api('/ai-create/batches/' + encodeURIComponent(id));
      aiBatch = res; aiUi.resultMsg = ''; aiUi.busy = false;
      renderAiResult();
    } catch (e) { showAlert(e); }
  }

  function aiCurContextResources() {
    const ctx = (aiList && aiList.context) || null;
    if (!ctx || !aiMeta) return [];
    const key = aiCtxKey(ctx);
    const c = (aiMeta.contexts || []).find((x) => aiCtxKey(x) === key);
    return (c && c.resources) || [];
  }

  function aiStats() {
    const vis = ((aiList && aiList.items) || []).filter((it) => !it.removed);
    let existing = 0, pending = 0, newcand = 0, selected = 0;
    vis.forEach((it) => {
      if (it.selection === 'reuse' || it.selection === 'reuse_edit') existing += 1;
      else if (it.selection === 'blocked' || it.selection === 'needs_ack') pending += 1;
      else { newcand += 1; if (it.selection === 'create') selected += 1; }
    });
    return { total: vis.length, newcand: newcand, existing: existing, pending: pending, selected: selected };
  }

  function aiFilterActive() { return !!(String(aiUi.q || '').trim() || aiUi.status); }

  function aiFilteredItems() {
    const q = String(aiUi.q || '').trim().toLowerCase();
    return ((aiList && aiList.items) || []).filter((it) => {
      if (it.removed) return false;
      if (aiUi.status === 'new' && !(it.selection === 'create' || it.selection === 'skip')) return false;
      if (aiUi.status === 'selected' && it.selection !== 'create') return false;
      if (aiUi.status === 'skip' && it.selection !== 'skip') return false;
      if (aiUi.status === 'existing' && !(it.selection === 'reuse' || it.selection === 'reuse_edit')) return false;
      if (aiUi.status === 'pending' && !(it.selection === 'blocked' || it.selection === 'needs_ack')) return false;
      if (!q) return true;
      return [it.tech_name, it.cn_name, it.suggested_name, it.description, it.reason, it.stage, it.action_label]
        .join(' ').toLowerCase().includes(q);
    });
  }

  function renderAiWorkspace() {
    if (!aiList) return;
    const s = aiList;
    const ctx = s.context || {};
    const scope = s.scope || {};
    aiWide(true);
    const head =
      '<section class="box ai-head">' +
        '<div class="bar"><b>建议清单</b>' +
          (ctx.label ? '<span class="tag">' + esc(ctx.label) + '</span>' : '<span class="tag warn">未匹配到系统/目录</span>') +
          aiSourceTag(ctx) +
          '<span class="push tag">rev ' + (s.rev || 1) + ' · ' + esc(s.updated_at || '') + '</span></div>' +
        '<div class="meta-row"><span>需求：<b>' + esc(s.query || '') + '</b></span>' +
          '<span>范围理解：<b>' + esc(scope.text || '—') + '</b></span>' +
          '<span>分组：<b>' + esc(s.group_name || '未分组') + '</b></span></div>' +
        (s.scope_prompt ? '<div class="ai-prompt"><b>还需要补充吗？</b> ' + esc(s.scope_prompt) + '</div>' : '') +
      '</section>';
    let extra = '';
    if (s.last_undo) extra += '<div class="ai-note ok">已撤销上一步：从 rev ' + esc(s.last_undo.from_rev) + ' 恢复到 rev ' + esc(s.last_undo.restored_rev) + ' 的清单内容（以新 rev ' + s.rev + ' 保存）。</div>';
    if (s.last_append) {
      const la = s.last_append;
      extra += '<div class="ai-note ok">已追加「' + esc(la.text || '') + '」：新增 ' + ((la.added || []).length ? esc(la.added.join('、')) : '无') +
        ((la.changed || []).length ? '；变化：' + esc(la.changed.join('；')) : '') + '</div>';
    }
    if (s.last_diff) {
      const d = s.last_diff;
      const part = (label, arr, cls) => (arr && arr.length ? '<p><span class="tag ' + (cls || '') + '">' + label + '</span> ' + esc(arr.join('；')) + '</p>' : '');
      extra += '<details class="ai-note" open style="background:#f8fbff;border-color:#c9dbfa"><summary><b>重新推荐的变化</b> <small>（保留手工改名/新增/排除，差异如下）</small></summary>' +
        part('新增', d.added, 'ok') + part('移除', d.removed, 'bad') + part('变化', d.changed, 'warn') +
        part('保留的手工修改', d.preserved_edits, 'blue') + part('保留的已移除项', d.excluded_kept, '') +
        (!(d.added || []).length && !(d.removed || []).length && !(d.changed || []).length ? '<p class="sub">与当前清单相比没有推荐变化。</p>' : '') + '</details>';
    }
    if ((s.excluded || []).length) {
      extra += '<div class="ai-note warn"><b>已按你的要求排除：</b>' + s.excluded.map((e) => '<div>· ' + esc(typeof e === 'string' ? e : (e.message || '')) + '</div>').join('') + '</div>';
    }
    if ((s.uncovered || []).length) {
      extra += '<div class="ai-note warn"><b>未纳入本次范围 / 待处理：</b>' + s.uncovered.map((u) => '<div>· ' + esc(u) + '</div>').join('') + '</div>';
    }
    const toolbar =
      '<div class="bar ai-toolbar">' +
        '<button type="button" id="aiAddRowBtn" data-ai="add-row">＋ 新增行</button>' +
        '<input type="search" id="aiSearch" placeholder="搜索：表名 / 中文名 / 对象名" value="' + esc(aiUi.q) + '">' +
        '<select id="aiStatus" aria-label="状态筛选">' +
          '<option value="">全部状态</option>' +
          '<option value="new"' + (aiUi.status === 'new' ? ' selected' : '') + '>拟新建</option>' +
          '<option value="selected"' + (aiUi.status === 'selected' ? ' selected' : '') + '>已选新建</option>' +
          '<option value="skip"' + (aiUi.status === 'skip' ? ' selected' : '') + '>未勾选</option>' +
          '<option value="existing"' + (aiUi.status === 'existing' ? ' selected' : '') + '>已有</option>' +
          '<option value="pending"' + (aiUi.status === 'pending' ? ' selected' : '') + '>待处理</option>' +
        '</select>' +
        '<button type="button" id="aiSelectAll" data-ai="select-all">全选可建项</button>' +
        '<button type="button" data-ai="undo">撤销</button>' +
        '<button type="button" class="push" data-ai="back">返回修改需求</button>' +
      '</div>' +
      '<details class="ai-adjust" id="aiAdjustBox"' + (aiUi.adjustOpen ? ' open' : '') + '><summary><b>调整需求</b></summary>' +
        '<form id="aiAppend" class="ai-inline-form"><b>追加内容</b>' +
          '<input id="aiAppendText" maxlength="300" placeholder="自然语言或表名，例如：再加供应商主数据 / 不要发票 / LFA1">' +
          '<button type="submit">追加</button></form>' +
        '<form id="aiRerunForm" class="ai-inline-form"><b>重新推荐</b>' +
          '<input id="aiRerunText" maxlength="500" value="' + esc(s.query || '') + '" placeholder="调整需求描述后重新推荐（保留手工改名/新增/排除）">' +
          '<button type="submit">重新推荐</button>' +
          '<small>会先按新需求重新识别，再合入你改过的名称、新增项和已排除项</small></form>' +
      '</details>' +
      '<div id="aiMsg" class="ai-note ' + esc(aiUi.msgKind || 'warn') + '"' + (aiUi.msg ? '' : ' hidden') + '>' + esc(aiUi.msg || '') + '</div>';
    const body =
      head +
      '<div class="ai-live-stats" id="aiLiveStats" aria-live="polite"></div>' +
      toolbar +
      '<div id="aiTableWrap"></div>' +
      '<div id="aiRemovedWrap"></div>' +
      '<div class="ai-foot"><div class="ai-sum" id="aiFootSum"></div>' +
        '<button type="button" class="primary" id="aiConfirm" data-ai="confirm">确认创建草稿</button>' +
      '</div>' +
      '<div id="aiModalWrap"></div>';
    panel('AI 创建 · 建议清单（rev ' + (s.rev || 1) + '）', extra + body);
    aiWide(true);
    const pane = $('pane');
    pane.onclick = aiOnClick; pane.onchange = aiOnChange; pane.onsubmit = aiOnSubmit;
    $('aiSearch').oninput = () => { aiUi.q = $('aiSearch').value; aiUi.page = 1; renderAiTable(); };
    $('aiStatus').onchange = () => { aiUi.status = $('aiStatus').value; aiUi.page = 1; renderAiTable(); };
    const adj = $('aiAdjustBox');
    if (adj) adj.ontoggle = () => { aiUi.adjustOpen = adj.open; };
    renderAiTable();
  }

  function aiSelCls(it) {
    if (it.selection === 'create') return 'ok';
    if (it.selection === 'reuse' || it.selection === 'reuse_edit') return 'blue';
    if (it.selection === 'blocked') return 'bad';
    if (it.selection === 'needs_ack') return 'warn';
    return '';
  }

  function aiRowHtml(it) {
    const open = !!aiUi.open[it.item_id];
    const canSel = (it.selection === 'create' || it.selection === 'skip') && !aiUi.busy;
    const checked = it.selection === 'create';
    const ro = !!it.existing_object_id;
    const unknown = !!it.unknown_table;
    const hl = aiUi.highlight === it.item_id ? ' is-hl' : '';
    let reasons = '';
    if (ro && it.existing_object_name) {
      const next = it.existing_status === 'draft' ? '打开已有草稿继续编辑，不重复创建'
        : (it.existing_status === 'published' ? '打开已有对象查看并复用，不重复创建' : '打开已停用对象查看并处理，不自动覆盖');
      reasons += '<div class="ai-row-block info"><b>已有根对象：' + esc(it.existing_object_name) + '（' + esc(it.existing_status_label || it.existing_status || '') + '）</b><small>下一步：' + esc(next) + '</small></div>';
    }
    const brs = (it.blocking_reasons || []).filter((b) => b.code !== 'EXISTING_ROOT');
    brs.slice(0, 2).forEach((b) => {
      const cls = it.selection === 'needs_ack' ? 'warn' : 'bad';
      reasons += '<div class="ai-row-block ' + cls + '"><b>' + esc(b.message || '') + '</b>' +
        (b.next_step ? '<small>下一步：' + esc(b.next_step) + '</small>' : '') + '</div>';
    });
    if (brs.length > 2) reasons += '<div class="ai-sub"><span>另有 ' + (brs.length - 2) + ' 项原因，展开详情查看</span></div>';
    let html = '<tr class="ai-row' + (checked ? '' : ' is-off') + hl + '" data-row="' + esc(it.item_id) + '">' +
      '<td class="ai-col-del"><button type="button" class="ai-trash" data-ai="ask-del" data-item="' + esc(it.item_id) + '" title="仅从本清单移出，不删除源表、已有对象或历史" aria-label="删除此行">' +
        '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></td>' +
      '<td class="ai-col-sel"><input type="checkbox" class="ai-sel" data-ai-change="sel" data-item="' + esc(it.item_id) + '"' +
        (checked ? ' checked' : '') + (canSel ? '' : ' disabled') +
        ' title="' + (it.selection === 'needs_ack' ? '需先展开确认范围' : (ro ? '已有根对象，只能复用/打开' : (it.selection === 'blocked' ? '当前项不可勾选' : '勾选后确认将新建草稿'))) + '"></td>' +
      '<td class="ai-col-tech"><b class="ai-tech-name">' + esc(it.tech_name || '') + '</b>' +
        '<div class="ai-sub"><span class="tag">' + esc(it.resource_type || '—') + '</span>' +
          (it.client ? '<span class="tag">Client ' + esc(it.client) + '</span>' : '') +
          (it.stage ? '<span class="tag">' + esc(it.stage) + '</span>' : '') +
          (unknown ? '<span class="tag warn">未知表</span>' : '') +
        '</div>' +
        '<div class="ai-sub"><button type="button" class="link ai-expand-btn" data-ai="toggle" data-item="' + esc(it.item_id) + '">' + (open ? '收起详情' : '展开详情') + '</button></div>' +
      '</td>' +
      '<td class="ai-col-cn"><span>' + esc(it.cn_name || '—') + '</span>' +
        (it.cn_source ? '<div class="ai-sub"><span>' + esc(it.cn_source) + '</span></div>' : '') +
      '</td>' +
      '<td class="ai-col-name">' +
        '<input class="ai-name" data-ai-change="name" data-item="' + esc(it.item_id) + '" data-orig="' + esc(it.suggested_name || '') + '" value="' + esc(it.suggested_name || '') + '" maxlength="42" aria-label="对象名"' +
          (ro ? ' readonly title="已有根对象，不在清单中改名；请打开已有对象编辑"' : '') + '>' +
        (it.manual_edited ? '<div class="ai-sub"><span class="tag blue">已改名</span></div>' : '') +
        (it.manual_added ? '<div class="ai-sub"><span class="tag blue">手工新增</span></div>' : '') +
      '</td>' +
      '<td class="ai-col-way"><span class="tag ' + aiSelCls(it) + '">' + esc(it.action_label || it.selection || '') + '</span>' +
        (it.scope_acknowledged ? ' <span class="tag ok">已确认范围</span>' : '') +
        reasons +
        (it.existing_object_id ? '<div class="ai-sub"><button type="button" class="link" data-ai="open-object" data-obj="' + esc(it.existing_object_id) + '" data-edit="' + (it.existing_status === 'draft' ? '1' : '0') + '">' + (it.existing_status === 'draft' ? '打开已有草稿' : '打开已有对象') + '</button></div>' : '') +
      '</td>' +
    '</tr>';
    if (open) html += '<tr class="ai-detail-row"><td colspan="6">' + aiDetailHtml(it) + '</td></tr>';
    return html;
  }

  function aiDetailHtml(it) {
    const iid = it.item_id;
    const ro = !!it.existing_object_id;
    let html = '<div class="ai-detail">';
    html += '<div class="ai-kv">' +
      '<span>处理依据：<b>' + esc(it.recommendation_basis || it.reason || '—') + '</b></span>' +
      '<span>用途：<b>' + esc(it.reason || '—') + '</b></span>' +
      '<span>描述：<b>' + esc(it.description || '—') + '</b></span>' +
      '<span>粒度：<b>' + esc(it.grain || '—') + '</b></span>' +
      '<span>关联键：<b>' + esc(it.key_text || '—') + '</b></span>' +
      '<span>来源：<b>' + esc(it.catalog_name || it.source_name || '—') + '</b></span>' +
      (it.client ? '<span>Client：<b>' + esc(it.client) + '</b></span>' : '') +
      '<span>版本：<b>' + esc(it.version_label || '—') + (it.version_status ? '（' + esc(it.version_status) + '）' : '') + '</b></span>' +
      '<span>资源状态：<b>' + esc(it.resource_status || '—') + '</b></span>' +
      '</div>';
    if (it.category_note) html += '<div class="ai-block warn">' + esc(it.category_note) + '</div>';
    (it.blocking_reasons || []).forEach((b) => {
      if (b.code === 'EXISTING_ROOT') return;
      const cls = it.selection === 'needs_ack' ? 'warn' : 'bad';
      html += '<div class="ai-block ' + cls + '"><b>' + esc(b.message || '') + '</b>' + (b.next_step ? '<small>下一步：' + esc(b.next_step) + '</small>' : '') + '</div>';
    });
    if (it.scope_ack_required) {
      html += '<div class="ai-scope"><b>范围缺口确认</b><p>' + esc(it.scope_warning || '当前对象未设置字段筛选，需确认保留完整范围。') + '</p>';
      if (it.scope_acknowledged) {
        html += '<p>✓ ' + esc(it.ack_note || '已确认') + '</p>';
      } else {
        html += '<textarea class="ai-ack-note" data-item="' + esc(iid) + '" rows="2" maxlength="200" placeholder="补充筛选需求（可选），例如：只要收货相关记录"></textarea>' +
          '<div class="bar"><button type="button" class="primary" data-ai="ack-keep" data-item="' + esc(iid) + '">确认保留完整范围</button>' +
          '<button type="button" data-ai="ack-sup" data-item="' + esc(iid) + '">记录补充需求（暂不勾选）</button></div>' +
          '<p class="sub">未提供可执行的字段值筛选：系统不会静默裁剪或自动改对象名；确认保留完整范围后才可勾选新建。</p>';
      }
      html += '</div>';
    } else {
      html += '<div class="ai-sub"><span>范围：当前按全量范围处理（未设置字段筛选）</span></div>';
    }
    const fields = it.fields || [];
    const incl = fields.filter((f) => f.included).length;
    if (it.unknown_table) {
      html += '<div class="ai-block warn"><b>尚未在当前目录核实此源表</b><small>下一步：核对技术名，或到数据接入登记来源并映射后再试；本项不会参与创建。</small></div>';
    } else {
      html += '<div class="ai-fields"><b>属性与关联键</b> <small>' + incl + ' / ' + fields.length + ' 个字段将进入草稿' + (ro ? '（已有对象，请打开后编辑）' : '') + '</small>' +
        '<div class="ai-field-grid">' + fields.map((f) =>
          '<label class="pill"><input type="checkbox" class="ai-field" data-ai-change="fields" data-item="' + esc(iid) + '" data-pos="' + f.pos + '"' +
          (f.included ? ' checked' : '') + (ro ? ' disabled' : '') + '>' +
          '<span>' + esc(f.label || f.raw) + '<small>' + esc(f.raw || '') + '</small>' + (f.is_key ? ' <span class="tag blue">关联键</span>' : '') + '</span></label>').join('') +
        '</div><p class="sub">关联键字段必须保留；取消勾选普通属性后按字段重新校验。</p></div>';
    }
    if (it.validation) {
      html += '<details class="ai-v"' + (it.validation.ok ? '' : ' open') + '><summary>校验详情 <small>' + (it.validation.ok ? '校验通过' : '存在阻断/警告') + '</small></summary>' + renderValidation(it.validation) + '</details>';
    }
    const rows = it.sample_rows || [];
    if (rows.length) {
      const cols = Object.keys(rows[0]);
      html += '<div class="ai-sample"><b>静态样例</b> <small>（目录登记的样例行，仅用于理解数据长什么样，不是实时查询结果）</small>' +
        '<div class="table"><table><tr>' + cols.map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr>' +
        rows.slice(0, 2).map((r) => '<tr>' + cols.map((c) => '<td>' + esc(r[c]) + '</td>').join('') + '</tr>').join('') +
        '</table></div></div>';
    }
    html += '</div>';
    return html;
  }

  function aiAddInfo() {
    const a = aiUi.add || {};
    const res = aiCurContextResources();
    const q = String(a.q || a.tech_name || '').trim();
    const lower = q.toLowerCase();
    let chosen = null;
    if (a.resource_key) chosen = res.find((r) => r.resource_key === a.resource_key) || null;
    if (!chosen && lower) {
      const exact = res.filter((r) => String(r.tech_name || '').toLowerCase() === lower);
      if (exact.length === 1) chosen = exact[0];
    }
    const tech = String(a.tech_name || a.q || '').trim();
    const name = String(a.name || '').trim();
    const all = (aiList && aiList.items) || [];
    let dup = null;
    if (chosen) dup = all.find((it) => it.resource_key === chosen.resource_key) || null;
    if (!dup && tech) dup = all.find((it) => String(it.tech_name || '').toLowerCase() === tech.toLowerCase()) || null;
    const matches = lower
      ? res.filter((r) => [r.tech_name, r.cn_name, r.description, r.resource_type].join(' ').toLowerCase().includes(lower)).slice(0, 8)
      : res.slice(0, 8);
    return { a: a, chosen: chosen, tech: tech, name: name, dup: dup, matches: matches, unknown: !chosen && !!tech };
  }

  function aiAddRowHtml() {
    if (!aiUi.add) return '';
    return '<tr class="ai-add-row" id="aiAddRow">' +
      '<td class="ai-col-del"><button type="button" class="ai-trash" data-ai="add-cancel" title="取消新增行" aria-label="取消新增行">×</button></td>' +
      '<td class="ai-col-sel"><span class="muted">—</span></td>' +
      '<td class="ai-col-tech"><input id="aiAddTech" type="text" maxlength="80" placeholder="输入或搜索当前目录源表" aria-label="源表名">' +
        '<div id="aiAddSuggest" class="ai-add-suggest"></div></td>' +
      '<td class="ai-col-cn" id="aiAddCn"></td>' +
      '<td class="ai-col-name"><input id="aiAddName" class="ai-name" type="text" maxlength="42" placeholder="填写对象名" aria-label="新增对象名"></td>' +
      '<td class="ai-col-way"><div id="aiAddState"></div>' +
        '<div class="bar ai-add-actions"><button type="button" class="primary" id="aiAddConfirm" data-ai="add-confirm">确定</button>' +
        '<button type="button" data-ai="add-cancel">取消</button></div></td>' +
    '</tr>';
  }

  function aiRenderAddBits() {
    if (!aiUi.add) return;
    const info = aiAddInfo();
    const a = info.a;
    if (info.chosen && !a.resource_key) a.resource_key = info.chosen.resource_key;
    if (info.chosen) {
      if ('_nameAuto' in a && a._nameAuto) a.name = info.chosen.cn_name || info.chosen.tech_name || '';
      if (!a.name) { a.name = info.chosen.cn_name || info.chosen.tech_name || ''; a._nameAuto = true; }
    } else if (a._nameAuto) {
      a.name = a.q || '';
    }
    const techEl = $('aiAddTech'), nameEl = $('aiAddName');
    if (techEl && techEl.value !== (a.tech_name || '')) techEl.value = a.tech_name || '';
    if (nameEl && nameEl.value !== (a.name || '')) nameEl.value = a.name || '';
    const cnEl = $('aiAddCn');
    if (cnEl) cnEl.innerHTML = info.chosen
      ? '<b>' + esc(info.chosen.cn_name || '—') + '</b><div class="ai-sub"><span class="tag">' + esc(info.chosen.resource_type || '—') + '</span>' +
        (info.chosen.client ? '<span class="tag">Client ' + esc(info.chosen.client) + '</span>' : '') +
        '<span>' + esc(info.chosen.version_label || '') + '</span></div>'
      : (info.tech ? '<span class="tag warn">待核实</span><div class="ai-sub"><span>当前目录未找到</span></div>' : '—');
    const sug = $('aiAddSuggest');
    if (sug) {
      sug.innerHTML = !info.tech && !info.matches.length ? '' : (info.matches.length
        ? info.matches.map((r) => '<button type="button" class="ai-suggest-item" data-ai="add-pick" data-key="' + esc(r.resource_key) + '">' +
            '<b>' + esc(r.tech_name || '') + '</b><span>' + esc(r.cn_name || '') + '</span></button>').join('')
        : '<div class="ai-suggest-empty">当前目录无匹配资源；确定后按“未知表，待核实”加入</div>');
    }
    const state = $('aiAddState');
    const btn = $('aiAddConfirm');
    let msg = '', cls = '', can = !!(info.tech && info.name && !info.dup);
    if (info.dup) {
      msg = '<div class="ai-row-block ' + (info.dup.removed ? 'warn' : 'info') + '"><b>重复主表：清单' + (info.dup.removed ? '已移除区已有' : '已有') + '「' + esc(info.dup.suggested_name || info.dup.tech_name || '') + '」</b>' +
        '<small>不重复新增；<button type="button" class="link" data-ai="add-locate" data-item="' + esc(info.dup.item_id) + '">' + (info.dup.removed ? '恢复已有项' : '定位已有项') + '</button></small></div>';
    } else if (!info.tech || !info.name) {
      msg = '<span class="tag warn">未完成</span><div class="ai-sub"><span>请选择或输入源表，并填写对象名后才能确定</span></div>';
    } else if (info.chosen) {
      const ex = info.chosen.existing_object_id;
      const blocked = info.chosen.resource_status === 'not_connected' || info.chosen.resource_status === 'reference' || !info.chosen.table_exists || (info.chosen.ready_reasons || []).length;
      if (ex) {
        msg = '<span class="tag blue">已有对象</span><div class="ai-sub"><span>预检：指向已有根对象「' + esc(info.chosen.existing_object_name || '') + '」，确定后仅复用/打开</span></div>';
      } else if (blocked) {
        msg = '<span class="tag bad">预检未就绪</span><div class="ai-sub"><span>' + esc((info.chosen.ready_reasons || ['当前资源不可直接创建'])[0]) + '</span></div>';
      } else {
        msg = '<span class="tag ok">预检通过</span><div class="ai-sub"><span>可新增为草稿行；确定后按最新目录再次预检</span></div>';
      }
    } else {
      msg = '<span class="tag warn">未知表，待核实</span><div class="ai-sub"><span>确定后加入清单“待处理”，不可勾选、不参与创建</span></div>';
    }
    if (state) state.innerHTML = msg;
    if (btn) { btn.disabled = aiUi.busy || !can; btn.title = can ? '仅加入清单，不直接创建草稿' : '请补全有效源表与对象名，或先处理重复项'; }
  }

  function aiBindAddRow() {
    if (!aiUi.add) return;
    const techEl = $('aiAddTech'), nameEl = $('aiAddName');
    if (techEl) {
      techEl.oninput = () => {
        const v = techEl.value.trim();
        const a = aiUi.add;
        a.q = v; a.tech_name = v; a.resource_key = '';
        const res = aiCurContextResources();
        const exact = res.filter((r) => String(r.tech_name || '').toLowerCase() === v.toLowerCase());
        if (exact.length === 1) {
          a.resource_key = exact[0].resource_key;
          a.cn_name = exact[0].cn_name || '';
          if (a._nameAuto || !a.name) { a.name = exact[0].cn_name || exact[0].tech_name || ''; a._nameAuto = true; }
        } else if (a._nameAuto) {
          a.name = v;
        }
        aiRenderAddBits();
      };
    }
    if (nameEl) {
      nameEl.oninput = () => {
        aiUi.add.name = nameEl.value;
        aiUi.add._nameAuto = false;
        aiRenderAddBits();
      };
    }
    aiRenderAddBits();
  }

  function aiStartAdd() {
    if (!aiList || aiUi.busy) return;
    if (!aiList.context) { aiUi.msg = '当前清单没有匹配到系统/目录，不能新增行；请返回修改需求重新选择系统/目录。'; aiUi.msgKind = 'warn'; renderAiWorkspace(); return; }
    aiUi.msg = ''; aiUi.msgKind = 'ok';
    const msgBox = $('aiMsg'); if (msgBox) { msgBox.hidden = true; msgBox.textContent = ''; }
    aiUi.add = { q: '', tech_name: '', resource_key: '', cn_name: '', name: '', _nameAuto: true };
    aiUi.page = 1; aiUi.confirmDel = null; aiUi.highlight = '';
    renderAiTable();
    const inp = $('aiAddTech'); if (inp) inp.focus();
  }

  function aiCancelAdd() {
    aiUi.add = null;
    renderAiTable();
  }

  function aiLocateItem(iid) {
    const all = (aiList && aiList.items) || [];
    const it = all.find((x) => x.item_id === iid);
    if (!it) return;
    aiUi.add = null; aiUi.q = ''; aiUi.status = ''; aiUi.page = 1; aiUi.confirmDel = null;
    if (it.removed) {
      aiUi.highlight = iid;
      aiUi.msg = '该项已在“已移出本清单”区；可点“恢复”加回清单。';
      aiUi.msgKind = 'warn';
      renderAiWorkspace();
      const rw = $('aiRemovedWrap'); if (rw) rw.scrollIntoView({ block: 'nearest' });
      return;
    }
    const active = all.filter((x) => !x.removed);
    const idx = active.findIndex((x) => x.item_id === iid);
    if (idx >= 0) aiUi.page = Math.floor(idx / aiUi.pageSize) + 1;
    aiUi.open[iid] = true; aiUi.highlight = iid;
    aiUi.msg = '已定位清单中已有项（第 ' + (idx + 1) + ' 项）：' + (it.tech_name || '') + '，不重复新增。';
    aiUi.msgKind = 'warn';
    renderAiWorkspace();
    const el = $('aiTableWrap').querySelector('tr[data-row="' + iid + '"]');
    if (el) el.scrollIntoView({ block: 'center' });
  }

  function aiAddConfirm() {
    if (!aiList || aiUi.busy || !aiUi.add) return;
    const info = aiAddInfo();
    if (!info.tech || !info.name) { aiUi.msg = '请先补全源表名和对象名'; aiUi.msgKind = 'warn'; renderAiWorkspace(); return; }
    if (info.dup) { aiLocateItem(info.dup.item_id); return; }
    aiRevise({ op: 'add_manual', resource_key: info.chosen ? info.chosen.resource_key : '', tech_name: info.tech, name: info.name }, '');
  }

  function renderAiDeleteModal() {
    const wrap = $('aiModalWrap');
    if (!wrap) return;
    if (!aiUi.confirmDel || !aiList) { wrap.innerHTML = ''; return; }
    const it = (aiList.items || []).find((x) => x.item_id === aiUi.confirmDel);
    if (!it) { wrap.innerHTML = ''; return; }
    wrap.innerHTML = '<div class="ai-modal-mask" data-ai="del-cancel">' +
      '<div class="ai-modal-card" role="dialog" aria-modal="true" aria-label="删除确认">' +
        '<b>是否确认删除此行？</b>' +
        '<p class="sub">' + esc(it.tech_name || '') + ' ' + esc(it.cn_name || '') + ' · ' + esc(it.suggested_name || '') + '</p>' +
        '<p class="sub">仅从本清单移出，不删除源表、已有对象或历史；确认后仍可点“撤销”恢复。</p>' +
        '<div class="bar"><button type="button" id="aiDelCancel" data-ai="del-cancel">取消</button>' +
        '<button type="button" class="primary" id="aiDelConfirm" data-ai="del-confirm">确认删除</button></div>' +
      '</div></div>';
    const cancel = $('aiDelCancel'); if (cancel) cancel.focus();
  }

  function renderAiTable() {
    if (!aiList) return;
    const wrap = $('aiTableWrap');
    if (!wrap) return;
    const allVisible = (aiList.items || []).filter((x) => !x.removed);
    const items = aiFilteredItems();
    const size = AI_PAGE_SIZES.includes(Number(aiUi.pageSize)) ? Number(aiUi.pageSize) : 50;
    aiUi.pageSize = size;
    const pageCount = Math.max(1, Math.ceil(items.length / size));
    if (aiUi.page > pageCount) aiUi.page = pageCount;
    if (aiUi.page < 1) aiUi.page = 1;
    const start = (aiUi.page - 1) * size;
    const pageItems = items.slice(start, start + size);
    let html = '';
    if (!allVisible.length && !aiUi.add) {
      html = '<div class="empty">' + ((aiList.notes || []).length ? esc(aiList.notes.join(' ')) : '没有找到匹配的表：可返回修改需求、改选系统/目录，或到数据导入登记来源后再试。') + '</div>';
    } else if (!items.length && !aiUi.add) {
      html = '<div class="empty">当前搜索/状态筛选下没有清单项；清空搜索或切换状态试试。</div>';
    } else {
      html += '<div class="table ai-table"><table><thead><tr>' +
        '<th class="ai-col-del" title="仅从本清单移出">删</th>' +
        '<th class="ai-col-sel" title="勾选 = 确认后新建草稿">选</th>' +
        '<th class="ai-col-tech">源表技术名</th><th class="ai-col-cn">中文名</th>' +
        '<th class="ai-col-name">可编辑对象名</th><th class="ai-col-way">处理方式 / 阻断原因与下一步</th>' +
        '</tr></thead><tbody>';
      if (aiUi.add) html += aiAddRowHtml();
      pageItems.forEach((it) => { html += aiRowHtml(it); });
      html += '</tbody></table></div>';
      html += '<p class="sub">当前显示第 ' + (items.length ? (start + 1) : 0) + '–' + (start + pageItems.length) + ' 项，共 ' + items.length + ' 项筛选结果（全清单 ' + allVisible.length + ' 项）· 取消勾选仍计入全清单总数 · 单表已有根对象的只复用/打开，不重复创建。</p>';
      if (pageCount > 1) {
        html += '<div class="bar ai-pager" id="aiPager">' +
          '<button type="button" data-ai="page-prev"' + (aiUi.page <= 1 ? ' disabled' : '') + '>上一页</button>' +
          '<span>第 <b>' + aiUi.page + '</b> / ' + pageCount + ' 页</span>' +
          '<button type="button" data-ai="page-next"' + (aiUi.page >= pageCount ? ' disabled' : '') + '>下一页</button>' +
          '<span class="push">每页 <select id="aiPageSize" aria-label="每页条数">' +
            AI_PAGE_SIZES.map((n) => '<option value="' + n + '"' + (size === n ? ' selected' : '') + '>' + n + '</option>').join('') +
          '</select> 条</span>' +
        '</div>';
      }
    }
    wrap.innerHTML = html;
    const ps = $('aiPageSize');
    if (ps) ps.onchange = () => { aiUi.pageSize = Number(ps.value) || 50; aiUi.page = 1; renderAiTable(); };
    aiBindAddRow();
    const removed = (aiList.items || []).filter((it) => it.removed);
    const rw = $('aiRemovedWrap');
    if (rw) {
      rw.innerHTML = !removed.length ? '' : '<section class="box ai-removed"><b>已移出本清单（可撤销/恢复，源表、已有对象与历史未删除）</b>' +
        removed.map((it) => '<div class="ai-rem-item"><div style="flex:1;min-width:200px"><b>' + esc(it.tech_name || '') + '</b> ' + esc(it.cn_name || '') +
          ' <small>对象名：' + esc(it.suggested_name || '') + '</small></div>' +
          '<button type="button" data-ai="restore" data-item="' + esc(it.item_id) + '">恢复</button></div>').join('') + '</section>';
    }
    renderAiDeleteModal();
    syncAiWorkspace();
  }

  function syncAiWorkspace() {
    if (!aiList) return;
    const st = aiStats();
    const live = $('aiLiveStats');
    if (live) live.innerHTML = '共 <b>' + st.total + '</b> 个数据对象 · 拟新建 <b>' + st.newcand + '</b> · 已有 <b>' + st.existing + '</b> · 待处理 <b>' + st.pending + '</b> · 已选新建 <b>' + st.selected + '</b>';
    const filtered = aiFilteredItems();
    const candidates = filtered.filter((it) => it.selection === 'skip');
    const selBtn = $('aiSelectAll');
    if (selBtn) {
      const lbl = '全选可建项（当前筛选全部页 · ' + candidates.length + ' 项）';
      selBtn.textContent = lbl;
      selBtn.disabled = aiUi.busy || !candidates.length;
      selBtn.title = candidates.length ? '对当前搜索/状态筛选覆盖的全部页可建项勾选；保留其他已勾选' : '当前筛选下没有未勾选的可建项';
    }
    const filterActive = aiFilterActive();
    const filteredIdSet = new Set(filtered.map((x) => x.item_id));
    const outside = ((aiList.items || []).filter((it) => !it.removed && it.selection === 'create' && !filteredIdSet.has(it.item_id))).length;
    const sum = $('aiFootSum');
    if (sum) sum.innerHTML = '已选 <b>' + st.selected + '</b> 个可建项（全清单共 ' + st.total + ' 项）' +
      (filterActive ? ' · 筛选外已选 <b>' + outside + '</b> 个' : '') +
      (aiUi.add ? ' · <span class="tag warn">新增行待确定/取消</span>' : '') +
      ' · 只建草稿，不发布';
    const btn = $('aiConfirm');
    if (btn) {
      btn.disabled = aiUi.busy || !!aiUi.add || st.selected <= 0;
      btn.textContent = aiUi.busy ? '正在处理…' : ('确认创建 ' + st.selected + ' 个草稿');
      btn.title = aiUi.add ? '请先确定或取消新增行，未完成的新增行不会静默提交'
        : (st.selected <= 0 ? '当前没有勾选要新建的项' : '按冻结清单创建草稿，不发布');
    }
  }

  function aiToggleOpen(iid) {
    if (aiUi.open[iid]) delete aiUi.open[iid]; else aiUi.open[iid] = true;
    renderAiTable();
  }

  function aiOnClick(e) {
    const el = e.target.closest('[data-ai]');
    if (!el || el.disabled) return;
    const act = el.dataset.ai;
    const iid = el.dataset.item || '';
    switch (act) {
      case 'recent-toggle': aiToggleRecent(); break;
      case 'recent-refresh': aiLoadRecent(); break;
      case 'recent-list': aiOpenList(el.dataset.id); break;
      case 'recent-batch': aiOpenBatch(el.dataset.id); break;
      case 'add-row': aiStartAdd(); break;
      case 'add-cancel': if (el.classList.contains('ai-modal-mask')) return; aiCancelAdd(); break;
      case 'add-confirm': aiAddConfirm(); break;
      case 'add-pick': {
        if (!aiUi.add) break;
        const key = el.dataset.key || '';
        const r = aiCurContextResources().find((x) => x.resource_key === key);
        if (!r) break;
        const a = aiUi.add;
        a.resource_key = r.resource_key; a.q = r.tech_name || ''; a.tech_name = r.tech_name || '';
        a.cn_name = r.cn_name || '';
        if (a._nameAuto || !a.name) { a.name = r.cn_name || r.tech_name || ''; a._nameAuto = true; }
        aiRenderAddBits();
        break;
      }
      case 'add-locate': aiLocateItem(iid); break;
      case 'ask-del': aiUi.confirmDel = iid; renderAiDeleteModal(); break;
      case 'del-cancel': aiUi.confirmDel = null; renderAiDeleteModal(); break;
      case 'del-confirm': {
        const did = aiUi.confirmDel;
        aiUi.confirmDel = null;
        if (did) aiRevise({ op: 'remove', item_id: did }, '已移出本清单（源表、已有对象与历史未删除）；可点“撤销”恢复');
        else renderAiDeleteModal();
        break;
      }
      case 'toggle': aiToggleOpen(iid); break;
      case 'restore': aiRevise({ op: 'restore', item_id: iid }, '已恢复到清单'); break;
      case 'ack-keep': aiRevise({ op: 'ack_scope', item_id: iid, mode: 'keep_full' }, '已确认保留完整范围（不自动改对象名、不静默裁剪）'); break;
      case 'ack-sup': {
        const ta = $('pane').querySelector('.ai-ack-note[data-item="' + iid + '"]');
        aiRevise({ op: 'ack_scope', item_id: iid, mode: 'supplement', note: ta ? ta.value.trim() : '' }, '已记录补充筛选需求（当前仅先保留完整范围，稍后可勾选新建草稿）');
        break;
      }
      case 'select-all': aiSelectAll(); break;
      case 'undo': aiRevise({ op: 'undo' }); break;
      case 'page-prev': if (aiUi.page > 1) { aiUi.page -= 1; renderAiTable(); const w = $('aiTableWrap'); if (w) w.scrollTop = 0; } break;
      case 'page-next': { const n = Math.ceil(aiFilteredItems().length / aiUi.pageSize); if (aiUi.page < n) { aiUi.page += 1; renderAiTable(); const w = $('aiTableWrap'); if (w) w.scrollTop = 0; } break; }
      case 'back': openCreatePanel({ query: (aiList && aiList.query) || aiUi.panelQuery, ctx: (aiList && aiList.context) ? aiCtxKey(aiList.context) : aiUi.panelCtx }); break;
      case 'sel-option': aiPickOption(Number(el.dataset.idx)); break;
      case 'sel-back': openCreatePanel({ query: aiSel ? aiSel.query : '', ctx: '' }); break;
      case 'open-object': aiOpenObject(el.dataset.obj, el.dataset.edit === '1'); break;
      case 'confirm': aiConfirm(); break;
      case 'result-back': aiBackToList(); break;
      case 'result-new': openCreatePanel(); break;
      case 'retry': aiRetry(); break;
      case 'refresh-all': loadAll(); break;
      case 'go-ingest': location.href = '/数据接入.html'; break;
      default: break;
    }
  }

  function aiOnChange(e) {
    const el = e.target.closest('[data-ai-change]');
    if (!el || el.disabled) return;
    const act = el.dataset.aiChange;
    const iid = el.dataset.item || '';
    if (act === 'sel') {
      aiRevise({ op: 'select', item_id: iid, selected: el.checked });
    } else if (act === 'name') {
      const v = el.value.trim();
      const orig = el.dataset.orig || '';
      if (!v) { el.value = orig; aiUi.msg = '对象名不能为空'; aiUi.msgKind = 'warn'; renderAiWorkspace(); return; }
      if (v === orig) return;
      aiRevise({ op: 'rename', item_id: iid, name: v }, '已改名：' + v);
    } else if (act === 'fields') {
      const boxes = Array.from($('pane').querySelectorAll('.ai-field[data-item="' + iid + '"]'));
      const pos = boxes.filter((b) => b.checked).map((b) => Number(b.dataset.pos));
      if (!pos.length) { el.checked = true; aiShowMsg('至少保留一个字段', 'warn'); return; }
      aiRevise({ op: 'fields', item_id: iid, positions: pos }, '已按所选字段重新校验');
    }
  }

  function aiOnSubmit(e) {
    const form = e.target;
    if (!form || !form.id) return;
    if (form.id === 'aiAppend') {
      e.preventDefault();
      const inp = $('aiAppendText');
      const text = inp ? inp.value.trim() : '';
      if (!text) { aiShowMsg('请输入要追加的内容（自然语言或表名）', 'warn'); return; }
      aiUi.adjustOpen = true;
      aiRevise({ op: 'append', text: text });
    } else if (form.id === 'aiRerunForm') {
      e.preventDefault();
      const inp = $('aiRerunText');
      const q = inp ? inp.value.trim() : '';
      if (!q) { aiShowMsg('请填写需求描述后再重新推荐', 'warn'); return; }
      aiUi.adjustOpen = true;
      aiRevise({ op: 'rerun', query: q });
    }
  }

  async function aiRevise(payload, okText) {
    if (!aiList || aiUi.busy) return;
    aiUi.busy = true;
    if (payload.op === 'undo') aiUi.add = null;
    const lid = aiList.list_id;
    const body = Object.assign({ rev: aiList.rev }, payload);
    let msg = '', kind = 'ok';
    try {
      const res = await api('/ai-create/lists/' + encodeURIComponent(lid) + '/revise', { method: 'POST', body: body });
      aiList = res;
      if (payload.op === 'add_manual') {
        aiUi.add = null;
        aiUi.page = 1;
        const ma = res.last_manual_add || null;
        if (ma && ma.item_id) aiUi.open[ma.item_id] = true;
        msg = '已新增行：' + (ma ? (ma.unknown ? (ma.tech_name + '（未知表，待核实）') : (ma.tech_name + ' → ' + ma.suggested_name)) : '');
      } else if (payload.op === 'undo') msg = '已撤销上一步（rev ' + res.rev + '）';
      else if (okText) msg = okText;
      else if (payload.op === 'append' && res.last_append) {
        const la = res.last_append;
        msg = '已追加「' + (la.text || '') + '」：新增 ' + ((la.added || []).length ? la.added.join('、') : '无') + ((la.changed || []).length ? '；变化：' + la.changed.join('；') : '');
      } else if (payload.op === 'rerun' && res.last_diff) {
        const d = res.last_diff;
        msg = '已重新推荐：新增 ' + ((d.added || []).length) + '，移除 ' + ((d.removed || []).length) + '，变化 ' + ((d.changed || []).length) + '，保留手工修改 ' + ((d.preserved_edits || []).length);
      }
    } catch (e) {
      kind = 'warn';
      if (e && e.status === 409 && e.code === 'STALE_LIST' && e.details && e.details.list) {
        aiList = e.details.list;
        msg = '清单已在别处更新，已取回最新清单（rev ' + aiList.rev + '），请核对后再操作';
      } else if (e && e.status === 409 && e.code === 'DUPLICATE_ROW') {
        msg = e.message || '重复主表';
        const did = e.details && e.details.item_id;
        aiUi.add = null;
        if (did) { aiUi.busy = false; aiLocateItem(did); return; }
      } else {
        msg = '操作未生效：' + ((e && e.message) || '请求失败') + '（已恢复为服务器当前清单）';
      }
    }
    aiUi.busy = false;
    aiUi.confirmDel = null;
    aiUi.msg = msg; aiUi.msgKind = kind;
    renderAiWorkspace();
  }

  async function aiSelectAll() {
    if (!aiList || aiUi.busy) return;
    const items = aiFilteredItems();
    const ids = items.filter((it) => it.selection === 'skip').map((it) => it.item_id);
    if (!ids.length) { aiUi.msg = '当前筛选下没有可勾选的新项'; aiUi.msgKind = 'warn'; renderAiWorkspace(); return; }
    aiUi.busy = true;
    const filterActive = aiFilterActive();
    let done = 0, fail = '';
    try {
      for (const iid of ids) {
        const cur = (aiList.items || []).find((x) => x.item_id === iid);
        if (!cur || cur.selection !== 'skip') continue;
        try {
          aiList = await api('/ai-create/lists/' + encodeURIComponent(aiList.list_id) + '/revise', { method: 'POST', body: { rev: aiList.rev, op: 'select', item_id: iid, selected: true } });
          done += 1;
        } catch (e) {
          if (e && e.status === 409 && e.code === 'STALE_LIST' && e.details && e.details.list) { aiList = e.details.list; }
          fail = (e && e.message) || '勾选失败';
          break;
        }
      }
    } finally { aiUi.busy = false; }
    aiUi.msg = '已勾选 ' + done + ' 项（当前筛选全部页' + (filterActive ? '；筛选外原有勾选保留' : '') + '）' + (fail ? '；其余未勾选：' + fail : '');
    aiUi.msgKind = fail ? 'warn' : 'ok';
    renderAiWorkspace();
  }

  function aiNewIdem() {
    const rnd = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12));
    return 'ui-' + rnd;
  }

  async function aiConfirm() {
    if (!aiList || aiUi.busy) return;
    const st = aiStats();
    if (st.selected <= 0) { aiUi.msg = '当前没有勾选要新建的项：可勾选“可选扩展”，或只查看已有对象。'; aiUi.msgKind = 'warn'; renderAiWorkspace(); return; }
    if (!aiIdem || aiIdemRev !== aiList.rev) { aiIdem = aiNewIdem(); aiIdemRev = aiList.rev; }
    const idem = aiIdem;
    aiUi.busy = true;
    aiUi.msg = '正在按冻结清单逐项复验并创建草稿…'; aiUi.msgKind = 'ok';
    renderAiWorkspace();
    try {
      const res = await api('/ai-create/lists/' + encodeURIComponent(aiList.list_id) + '/confirm', { method: 'POST', body: { rev: aiList.rev, idempotency_key: idem } });
      aiBatch = res; aiIdem = ''; aiIdemRev = 0; aiUi.busy = false; aiUi.msg = ''; aiUi.resultMsg = '';
      loadAll();
      renderAiResult();
    } catch (e) {
      aiUi.busy = false;
      if (e && e.status === 409 && e.code === 'STALE_LIST' && e.details && e.details.list) {
        aiList = e.details.list; aiIdem = ''; aiIdemRev = 0; aiUi.msg = '提交前清单已被更新，已取回最新清单（rev ' + aiList.rev + '）；请核对后再次确认。'; aiUi.msgKind = 'warn';
      } else if (!e || !e.status) {
        // 网络中断：结果未知。保留同一个幂等键，再次提交只会返回原批次或复用已建根对象，不会重复创建。
        aiUi.msg = '网络异常，提交结果未知。已保留同一个幂等键：可直接再次点击“确认创建草稿”重试（若上次已写入，会返回原批次或复用，不会重复创建）；也可关闭面板后在“最近AI生成记录”回查结果。'; aiUi.msgKind = 'warn';
      } else {
        aiIdem = ''; aiIdemRev = 0;
        aiUi.msg = '确认失败：' + (e.message || '请求失败'); aiUi.msgKind = 'warn';
      }
      renderAiWorkspace();
    }
  }

  function aiOpenObject(oid, edit) {
    if (!oid) return;
    if (edit) openEditor(oid); else openDetail(oid, 0);
  }

  function aiBackToList() {
    if (aiList) { aiUi.msg = ''; aiUi.resultMsg = ''; renderAiWorkspace(); }
    else openCreatePanel({ query: (aiBatch && aiBatch.query) || '', ctx: aiBatch && aiBatch.context ? aiCtxKey(aiBatch.context) : '' });
  }

  async function aiRetry() {
    if (!aiBatch || aiUi.busy) return;
    aiUi.busy = true;
    const btn = $('aiRetryBtn'); if (btn) { btn.disabled = true; btn.textContent = '正在重试…'; }
    try {
      const res = await api('/ai-create/batches/' + encodeURIComponent(aiBatch.batch_id) + '/retry', { method: 'POST', body: {} });
      aiBatch = res;
      if (res.retry_note) aiUi.resultMsg = res.retry_note;
      else {
        const logs = res.retries || [];
        const last = logs[logs.length - 1];
        aiUi.resultMsg = last ? ('已重试可重试项：新建 ' + (last.created || []).length + '，复用 ' + (last.reused || []).length + '，仍阻断 ' + (last.still_blocked || []).length) : '已重试';
      }
      loadAll();
    } catch (e) {
      aiUi.resultMsg = '重试失败：' + ((e && e.message) || '请求失败');
    }
    aiUi.busy = false;
    renderAiResult();
  }

  function renderAiResult() {
    if (!aiBatch) return;
    const b = aiBatch;
    const sum = b.summary || {};
    const ctx = b.context || {};
    const stMap = {
      success: ['ok', '全部完成'], partial: ['warn', '部分完成'], blocked: ['bad', '未创建']
    };
    const st = stMap[b.status] || ['', b.status || '—'];
    const all = b.items || [];
    const retryable = all.filter((x) => x.status === 'blocked' && x.retryable);
    const alreadyRetried = all.filter((x) => x.retried).length;
    aiWide(true);
    let html = '<section class="box ai-head">' +
      '<div class="bar"><b>批次结果</b><span class="tag ' + st[0] + '">' + esc(st[1]) + '</span>' +
        '<span class="tag">批次 ' + esc(b.batch_id || '') + '</span>' +
        '<span class="tag">' + esc(b.created_at || '') + '</span>' +
        (ctx.label ? '<span class="tag">' + esc(ctx.label) + '</span>' : '') +
        '<span class="push">' + aiSourceTag(ctx) + '</span></div>' +
      '<div class="meta-row"><span>需求：<b>' + esc(b.query || '') + '</b></span><span>清单：<b>' + esc(b.list_id || '') + ' · rev ' + esc(b.list_rev) + '</b></span><span>分组：<b>' + esc(b.group_name || '未分组') + '</b></span>' +
        (b.idempotency_key ? '<span>幂等键：<b>' + esc(b.idempotency_key) + '</b></span>' : '') + '</div>' +
      (b.replayed ? '<div class="ai-note ok"><b>' + esc(b.replay_note || '相同幂等键已确认过：直接返回原批次结果，未重复创建。') + '</b></div>' : '') +
      (aiUi.resultMsg ? '<div class="ai-note ' + ((b.retry_note || /失败/.test(aiUi.resultMsg)) ? 'warn' : 'ok') + '">' + esc(aiUi.resultMsg) + '</div>' : '') +
      (b.retry_note && b.retry_note !== aiUi.resultMsg ? '<div class="ai-note warn">' + esc(b.retry_note) + '</div>' : '') +
      '<div class="ai-stats">' +
        '<div class="ai-stat ok"><b>' + (sum.created || 0) + '</b><small>已创建草稿</small></div>' +
        '<div class="ai-stat blue"><b>' + (sum.reused || 0) + '</b><small>已复用（未重复创建）</small></div>' +
        '<div class="ai-stat bad"><b>' + (sum.blocked || 0) + '</b><small>需处理 / 阻断</small></div>' +
        '<div class="ai-stat"><b>' + (sum.not_executed || 0) + '</b><small>未执行（未勾选/可选）</small></div>' +
      '</div>' +
      '<div class="bar">' +
        '<button type="button" class="primary" id="aiRetryBtn" data-ai="retry"' + (aiUi.busy || !retryable.length ? ' disabled' : '') + '>' +
          (aiUi.busy ? '正在重试…' : ('仅重试可重试项（' + retryable.length + '）')) + '</button>' +
        '<button type="button" data-ai="result-back">返回清单</button>' +
        '<button type="button" data-ai="result-new">再建一批</button>' +
        '<button type="button" data-ai="refresh-all">刷新对象列表</button>' +
        '<small class="push">' + (alreadyRetried ? '本批已有 ' + alreadyRetried + ' 项经重试完成 · ' : '') + '草稿未发布，发布需打开对象手动确认</small>' +
      '</div>' +
      (!retryable.length && (sum.blocked || 0) > 0 ? '<p class="sub">剩余阻断项不可重试（如未启用、未接入、缺关联键、版本待确认等）：需按“下一步”去数据接入处理，或返回清单重新预检；已创建/已复用项不会重复执行。</p>' : '') +
    '</section>';
    if ((b.retries || []).length) {
      html += '<section class="box"><b>重试记录</b>' + b.retries.map((r, i) =>
        '<p class="sub">第 ' + (i + 1) + ' 次 · ' + esc(r.at || '') + '：新建 ' + (r.created || []).length + '，复用 ' + (r.reused || []).length + '，仍阻断 ' + (r.still_blocked || []).length + '</p>').join('') + '</section>';
    }
    html += '<div class="table ai-table"><table><thead><tr><th>结果</th><th>表 / 对象</th><th>说明与下一步</th><th style="width:170px">操作</th></tr></thead><tbody>';
    all.forEach((r) => {
      const map = { created: ['ok', '已创建草稿'], reused: ['blue', '已复用'], blocked: ['bad', '需处理'], not_executed: ['', '未执行'] };
      const mm = map[r.status] || ['', r.status || '—'];
      const canEdit = r.result_object_id && (r.status === 'created' || r.code === 'EXISTING_DRAFT');
      const needIngest = r.status === 'blocked' && /^去数据接入/.test(r.next_step || '');
      html += '<tr>' +
        '<td><span class="tag ' + mm[0] + '">' + esc(mm[1]) + '</span>' + (r.retryable && r.status === 'blocked' ? '<div class="ai-sub"><span class="tag warn">可重试</span></div>' : '') + '</td>' +
        '<td><b>' + esc(r.result_object_name || r.suggested_name || '') + '</b>' +
          '<div class="ai-sub"><b>' + esc(r.tech_name || '') + '</b><span>' + esc(r.cn_name || '') + '</span>' +
            '<span class="tag">' + esc(r.resource_type || '—') + '</span>' +
            (r.client ? '<span class="tag">Client ' + esc(r.client) + '</span>' : '') +
            (r.stage ? '<span class="tag">' + esc(r.stage) + '</span>' : '') +
            (r.result_version_no ? '<span>v' + esc(r.result_version_no) + '</span>' : '') +
          '</div></td>' +
        '<td>' + esc(r.message || '') + (r.code ? ' <span class="tag ' + (r.status === 'blocked' ? 'bad' : '') + '">' + esc(r.code) + '</span>' : '') +
          (r.next_step ? '<div class="ai-sub"><span>下一步：' + esc(r.next_step) + '</span></div>' : '') + '</td>' +
        '<td>' +
          (r.result_object_id ? '<button type="button" class="link" data-ai="open-object" data-obj="' + esc(r.result_object_id) + '" data-edit="0">打开对象</button>' : '') +
          (canEdit ? '<button type="button" class="link" data-ai="open-object" data-obj="' + esc(r.result_object_id) + '" data-edit="1">继续编辑草稿</button>' : '') +
          (r.existing_object_id && !r.result_object_id ? '<button type="button" class="link" data-ai="open-object" data-obj="' + esc(r.existing_object_id) + '" data-edit="0">打开已有对象</button>' : '') +
          (needIngest ? '<button type="button" class="link" data-ai="go-ingest">去数据接入</button>' : '') +
          (!r.result_object_id && !needIngest && r.status === 'blocked' && r.action_kind === 'scope_ack' ? '<small>需返回清单确认范围</small>' : '') +
        '</td>' +
      '</tr>';
    });
    html += '</tbody></table></div>';
    html += '<div class="ai-foot"><div class="ai-sum">已创建 ' + (sum.created || 0) + ' 个草稿 · 复用 ' + (sum.reused || 0) + ' 个 · 需处理 ' + (sum.blocked || 0) + ' 项 · 未执行 ' + (sum.not_executed || 0) + ' 项</div>' +
      '<button type="button" data-ai="result-back">返回清单</button>' +
      '<button type="button" class="primary" data-ai="result-new">再建一批</button></div>' +
      '<p class="sub">' + esc((b.ai && b.ai.note) || '') + ' · 规则版本 ' + esc((b.ai && b.ai.rules_version) || '—') + '。草稿对象已可在数据对象列表“AI 创建”筛选中查看，详情页带 AI 批次追溯。</p>';
    panel('AI 创建 · 批次结果 ' + (b.batch_id || ''), html);
    aiWide(true);
    $('pane').onclick = aiOnClick; $('pane').onchange = null; $('pane').onsubmit = null;
  }

  /* ---------- 编辑器模型 ---------- */
  function emptyEditor(createdVia) {
    return {
      mode: null, parent: null, objectId: null,
      createdVia: createdVia || 'manual',
      name: '', groupId: null, sourceId: null, mainTableId: null,
      grain: '', ruleText: '', description: '',
      joins: [], attrs: [], parentAttrs: [],
      validation: null, preview: null
    };
  }

  function openNewEditor(createdVia, prefill) {
    editor = emptyEditor(createdVia);
    if (prefill) applyPrefill(prefill);
    renderEditor();
  }

  async function openEditor(id) {
    let d;
    try { d = await api('/objects/' + encodeURIComponent(id)); } catch (e) { showAlert(e); return; }
    const def = d.definition || {};
    editor = emptyEditor(d.object.origin === 'ai' ? 'ai' : 'manual');
    editor.objectId = id;
    editor.manualKey = !!def.manual_key;
    editor.published = d.object.status === 'published';
    editor.name = def.name || d.object.name;
    editor.groupId = def.group_id || null;
    editor.sourceId = def.source_id || d.object.source_id;
    editor.mainTableId = def.main_table_id || d.object.main_table_id;
    editor.grain = def.grain || '';
    editor.ruleText = def.rule_text || '';
    editor.description = def.description || '';
    editor.joins = (def.joins || []).map((j) => ({
      table_id: j.table_id, how: j.how, card: j.card || "auto",
      on: (j.on || []).map((p) => ({ left: p.left, right: p.right })),
      fixed: (j.fixed || []).map((f) => ({ pos: f.pos, value: f.value })),
      locked: false
    }));
    editor.attrs = (def.attributes || []).map((a) => ({
      aid: a.aid || null, unique_key: !!a.unique_key, code: a.code, name: a.name,
      mapping: a.mapping ? Object.assign({}, a.mapping) : null,
      from_parent_aid: a.from_parent_aid || null,
      origin: a.origin || (a.from_parent_aid ? 'inherit' : 'own')
    }));
    editor.validation = d.validation || null;
    editor.preview = d.preview || null;
    renderEditor();
  }

  async function openDerive(parentId) {
    let d;
    try { d = await api('/objects/' + encodeURIComponent(parentId)); } catch (e) { showAlert(e); return; }
    const def = d.definition || {};
    editor = emptyEditor('manual');
    editor.mode = 'inherit';
    editor.parent = {
      object_id: d.object.id, name: d.object.name,
      version_no: d.object.published_version_no || d.object.latest_version_no || 1,
      version_id: d.object.published_version_id || null
    };
    editor.sourceId = def.source_id || d.object.source_id;
    editor.mainTableId = def.main_table_id || d.object.main_table_id;
    editor.grain = def.grain || '';
    editor.ruleText = def.rule_text || '';
    editor.joins = (def.joins || []).map((j) => ({
      table_id: j.table_id, how: j.how, card: j.card || "auto",
      on: (j.on || []).map((p) => ({ left: p.left, right: p.right })),
      fixed: (j.fixed || []).map((f) => ({ pos: f.pos, value: f.value })),
      locked: true
    }));
    editor.parentAttrs = (def.attributes || []).map((a) => ({
      aid: a.aid, unique_key: !!a.unique_key, code: a.code, name: a.name,
      mapping: a.mapping ? Object.assign({}, a.mapping) : null,
      from_parent_aid: a.aid
    }));
    editor.attrs = editor.parentAttrs.map((a) => ({
      aid: a.aid, unique_key: !!a.unique_key, code: a.code, name: a.name,
      mapping: a.mapping ? Object.assign({}, a.mapping) : null,
      from_parent_aid: a.aid, origin: 'inherit'
    }));
    editor.parentDef = def;
    renderEditor();
  }

  function applyPrefill(prefill) {
    if (!prefill) return;
    editor.name = prefill.name || '';
    editor.sourceId = prefill.source_id || null;
    editor.mainTableId = prefill.main_table_id || null;
    editor.grain = prefill.grain || '';
    editor.ruleText = prefill.rule_text || '';
    editor.description = prefill.description || '';
    editor.createdVia = prefill.created_via === 'ai' ? 'ai' : 'manual';
    editor.attrs = (prefill.attributes || []).map((a) => ({
      aid: null, name: a.name,
      mapping: a.mapping ? Object.assign({}, a.mapping) : null,
      from_parent_aid: null, origin: 'own'
    }));
    editor.joins = [];
  }

  /* ---------- 编辑器渲染 ---------- */
  function groupOptions() {
    let html = '<option value="">未分组</option>';
    groups.forEach((g) => {
      html += '<option value="' + esc(g.id) + '"' + (editor.groupId === g.id ? ' selected' : '') + '>' + esc(g.name+(g.domain?' · '+g.domain:'')) + '</option>';
    });
    return html;
  }
  function sourceOptions() {
    let html = '<option value="">请选择来源</option>';
    (catalog.sources || []).forEach((s) => {
      html += '<option value="' + esc(s.id) + '"' + (editor.sourceId === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>';
    });
    return html;
  }
  function mainTableOptions() {
    const tables = usableTablesOfSource(editor.sourceId);
    if (!tables.length) return '<option value="">'+(!editor.sourceId?'请先选择来源':sourceById(editor.sourceId)?.tables?.length?'请在数据接入中确认并启用源表':'请先在数据接入中保存源表字段配置')+'</option>';
    return '<option value="">请选择主表</option>' + tables.map((t) => '<option value="' + esc(t.id) + '"' + (editor.mainTableId === t.id ? ' selected' : '') + '>' + esc(t.table_name) + '</option>').join('');
  }
  function addTableOptions() {
    const tables = usableTablesOfSource(editor.sourceId).filter((t) =>
      t.id !== editor.mainTableId && !editor.joins.some((j) => j.table_id === t.id));
    return '<option value="">＋ 添加同源表</option>' + tables.map((t) => '<option value="' + esc(t.id) + '">' + esc(t.table_name) + '</option>').join('');
  }

  function renderEditor() {
    const e = editor;
    const derived = !!e.parent;
    const parentBox = derived ?
      '<div class="inherit"><b>' + esc(e.parent.name) + '　v' + e.parent.version_no + '</b>' +
      '<p class="sub">来源对象 · ' + esc(e.grain) + ' · 主表 ' + esc((tableById(e.mainTableId) || {}).table_name || '—') + '</p></div>' : '';
    const modePair = derived ?
      '<div class="pair">' +
      ['inherit', 'copy'].map((m) => {
        const label = m === 'inherit' ? '继承派生' : '复制派生';
        const desc = m === 'inherit' ? '锁定一个父版本，按需扩展同源属性' : '复制后独立维护，仅保留创建血缘';
        return '<button type="button" data-mode="' + m + '" class="mode ' + (e.mode === m ? 'sel' : '') + '"><b>' + label + '</b><small>' + desc + '</small></button>';
      }).join('') + '</div>' : '';

    let html = '<form id="definition">' + parentBox + modePair +
      '<div class="pair"><label>对象名称<input id="nm" maxlength="60" value="' + esc(e.name) + '" placeholder="必填 ≤60 字"></label>' +
      '<label>分组<select id="gp">' + groupOptions() + '</select></label></div>' +
      '<div class="pair"><label>来源<select id="ss" ' + (derived ? 'disabled' : '') + '>' + sourceOptions() + '</select></label>' +
      '<label>主表<select id="mt" ' + (derived ? 'disabled' : '') + '>' + mainTableOptions() + '</select></label></div>' +
      '<div class="bar"><select id="addTable" ' + (derived ? '' : '') + '>' + addTableOptions() + '</select></div>' +
      '<section id="board"></section>' +
      '<label>关联条件<input id="rr" value="' + esc(e.ruleText) + '" placeholder="可留空；服务端按关联自动生成摘要"></label>' +
      '<label>一行代表什么<input id="gg" maxlength="80" required value="' + esc(e.grain) + '" placeholder="必填，如：物料 / 物料＋工厂"></label>';

    if (derived) {
      html += '<div class="inherit"><div class="bar"><b>选择沿用的父属性</b>' +
        '<button type="button" class="link push" id="pickBase">全选</button></div><div class="pill-row" id="parentPills">';
      e.parentAttrs.forEach((a) => {
        const checked = e.attrs.some((x) => x.from_parent_aid === a.aid);
        html += '<label class="pill"><input type="checkbox" data-base="' + esc(a.aid) + '" ' + (checked ? 'checked' : '') + '>' + esc(a.name) + '</label>';
      });
      html += '</div></div>';
    }

    html += '<div class="bar"><h3 style="margin:0">属性映射</h3>' +
      '<button type="button" id="autoMap" class="primary"' + (!e.mainTableId ? ' disabled' : '') + '>自动映射</button>' +
      '<button type="button" id="manualMap">人工维护</button><small id="mapNote" role="status">自动映射按主键倒序取 100 条，补齐有值字段。人工维护不限。</small></div>' +
      '<div class="attr-row sample-head"><b>唯一键</b><b>属性编码</b><b>属性描述</b><b>来源表.字段 · 字段描述</b><b>操作</b></div>' +
      '<div id="attrRows"></div>' +
      '<div id="problem" role="status"></div>' +
      '<div class="foot"><button type="button" id="keysBtn">建议唯一键</button><button type="button" id="sampleBtn">查看实例</button><button type="button" id="validateBtn">配置检查</button>' +
      '<button type="button" class="primary" id="saveBtn">校验并保存草稿</button></div></form>';

    const title = derived ? '派生对象' : (e.objectId ? (e.published ? '编辑新版 · 保存为草稿，已发布版本仍生效' : '编辑草稿') : '新建草稿');
    panel(title + (e.createdVia === 'ai' ? ' · AI 创建' : ''), html);
    bindEditor();
  }

  function joinedTables() {
    const ids = [editor.mainTableId, ...editor.joins.map((j) => j.table_id)].filter(Boolean);
    return ids.map((id) => tableById(id)).filter(Boolean);
  }

  function nextCode(t, f, attrs) {
    const used = new Set(attrs.map(a => (a.code || '').toUpperCase()));
    const clean = v => (v || '').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^([0-9])/, '_$1');
    const raw = clean(f.raw);
    const base = /[A-Za-z0-9]/.test(raw) ? raw : 'FIELD_' + (f.pos + 1);
    const qualified = clean(t.table_name) + '_' + base;
    let code = base, i = 1;
    while (used.has(code.toUpperCase())) code = qualified + (i++ === 1 ? '' : '_' + (i - 1));
    return code;
  }

  function bindSource(a, t, f, attrs) {
    a.mapping = {type:'direct', table_id:t.id, pos:f.pos, field:f.raw, field_label:f.label};
    if (!a.code) a.code = nextCode(t, f, attrs);
    if (!a.name) {
      const label = f.label || f.raw;
      const used = new Set(attrs.map(x => x.name));
      a.name = label;
      let i = 1;
      while (used.has(a.name)) a.name = label + '（' + a.code + (i++ === 1 ? '' : '_' + (i - 1)) + '）';
    }
  }

  function mappingOptions(attr) {
    let html = '<option value="">待映射</option>';
    joinedTables().forEach((t) => {
      (t.fields || []).forEach((f) => {
        const val = t.id + ':' + f.pos;
        const sel = attr.mapping && attr.mapping.type === 'direct' && attr.mapping.table_id === t.id && attr.mapping.pos === f.pos ? ' selected' : '';
        html += '<option value="' + esc(val) + '"' + sel + '>' + esc(t.table_name + '.' + sourceText(f)) + '</option>';
      });
    });
    html += '<option value="expr"' + (attr.mapping && attr.mapping.type === 'expression' ? ' selected' : '') + '>派生表达式…</option>';
    return html;
  }

  function renderAttrRows() {
    const box = $('attrRows');
    if (!box) return;
    const e = editor;
    let html = '';
    e.attrs.forEach((a, idx) => {
      const inherit = a.origin === 'inherit' || a.from_parent_aid;
      const expr = a.mapping && a.mapping.type === 'expression';
      html += '<div class="attr-row' + (inherit ? ' inherit' : '') + '" data-idx="' + idx + '">' +
        '<input type="checkbox" aria-label="唯一键" data-unique="' + idx + '" ' + (a.unique_key ? 'checked' : '') + '>' +
        '<input class="attr-code" aria-label="属性编码" placeholder="英文编码" value="' + esc(a.code || '') + '" ' + (inherit && a.code ? 'readonly' : '') + '>' +
        '<input class="attr-name" value="' + esc(a.name) + '" maxlength="50" ' + (inherit ? 'readonly' : '') + ' placeholder="属性描述" aria-label="属性描述">' +
        '<div><select class="map-sel" aria-label="来源字段">' + mappingOptions(a) + '</select>' +
        (expr ? '<input class="expr" value="' + esc(a.mapping.expr || '') + '" maxlength="200" placeholder="派生表达式（仅登记不求值）">' : '') + '</div>' +
        (inherit ? '<span></span>' : '<button type="button" class="link" data-del="' + idx + '">删除</button>') +
        '</div>';
    });
    if (!e.attrs.length) html = '<p class="muted-list">填写属性后，在这里核对每个属性的取值来源。</p>';
    box.innerHTML = html;

    box.querySelectorAll('[data-unique]').forEach(el => el.onchange = () => {
      e.attrs[+el.dataset.unique].unique_key = el.checked;
      e.manualKey = true;
      $('mapNote').textContent='人工指定唯一键 · 已选 '+e.attrs.filter(a=>a.unique_key).length+' 项';
    });
    box.querySelectorAll('.map-sel').forEach((sel) => {
      sel.onchange = () => {
        const row = sel.closest('.attr-row');
        const idx = Number(row.dataset.idx);
        const a = e.attrs[idx];
        if (sel.value === 'expr') {
          a.mapping = { type: 'expression', expr: (a.mapping && a.mapping.expr) || '' };
        } else if (!sel.value) {
          a.mapping = null;
        } else {
          const [tid, pos] = sel.value.split(':');
          const t = tableById(tid);
          const f = fieldOf(t, Number(pos));
          bindSource(a, t, f, e.attrs);
        }
        renderAttrRows();
      };
    });
    box.querySelectorAll('.expr').forEach((inp) => {
      inp.oninput = () => {
        const row = inp.closest('.attr-row');
        const a = e.attrs[Number(row.dataset.idx)];
        if (a.mapping) a.mapping.expr = inp.value;
      };
    });
    box.querySelectorAll('.attr-code').forEach(inp => {
      inp.oninput = () => { e.attrs[Number(inp.closest('.attr-row').dataset.idx)].code = inp.value.trim(); };
    });
    box.querySelectorAll('.attr-name').forEach((inp) => {
      inp.oninput = () => {
        const a = e.attrs[Number(inp.closest('.attr-row').dataset.idx)];
        a.name = inp.value.trim();
      };
    });
    box.querySelectorAll('[data-del]').forEach((btn) => {
      btn.onclick = () => {
        e.attrs.splice(Number(btn.dataset.del), 1);
        renderAttrRows();
      };
    });
  }

  function renderBoard() {
    const board = $('board');
    if (!board) return;
    const def = { main_table_id: editor.mainTableId, joins: editor.joins };
    board.innerHTML = buildGraph(def, { full: graphFull });
  }

  function bindEditor() {
    const e = editor;
    $('nm').oninput = (ev) => { e.name = ev.target.value; };
    $('gp').onchange = (ev) => { e.groupId = ev.target.value || null; };
    $('ss').onchange = (ev) => {
      e.manualKey=false; e.sourceId = ev.target.value || null;
      e.mainTableId = null; e.joins = []; e.attrs = e.attrs.filter((a) => a.from_parent_aid);
      renderEditor();
    };
    $('mt').onchange = (ev) => {
      e.mainTableId = ev.target.value || null;
      e.joins = [];
      e.attrs = []; e.manualKey=false;
      e.ruleText = '';
      e.validation = e.preview = null;
      renderEditor();
    };
    $('addTable').onchange = (ev) => {
      const tid = ev.target.value;
      if (!tid) return;
      addJoin(tid);
      ev.target.value = '';
      renderEditor();
    };
    $('rr').oninput = (ev) => { e.ruleText = ev.target.value; };
    $('gg').oninput = (ev) => { e.grain = ev.target.value; };
    $('sampleBtn').onclick = () => ModelSamples.view('data',assembleDefinition());
    async function suggest(only) {
      if (!e.mainTableId) return BrainDialog.notice('请先选择主表。');
      if (only && e.manualKey && !await BrainDialog.ask('是否用系统建议替换人工指定的唯一键？')) return;
      const form=$('definition'), note=$('mapNote');
      form.inert=true;
      note.textContent=only?'正在读取主键定义…':'正在按主表与关联条件取样…';
      try {
        const data=await ModelSamples.request(only?'keys':'profile',assembleDefinition());
        if(!form.isConnected)return;
        const before=e.attrs.length;
        const mapped=new Set(e.attrs.filter(a=>a.mapping?.type==='direct').map(a=>a.mapping.table_id+':'+a.mapping.pos));
        let empty=0;
        if(!only)joinedTables().forEach(t=>t.fields.forEach(f=>{
          if(!data.warning && !data.tables[t.id].counts[f.pos]){empty++;return;}
          if(mapped.has(t.id+':'+f.pos))return;
          const a={origin:'own'};
          bindSource(a,t,f,e.attrs);e.attrs.push(a);
        }));
        const choices=data.suggest.map(([id,pos])=>e.attrs.find(a=>a.mapping?.table_id===id && a.mapping.pos===pos));
        let hint='保留人工指定的唯一键';
        if(only || !e.manualKey){
          if(choices.length && choices.every(Boolean)){
            e.attrs.forEach(a=>a.unique_key=choices.includes(a));e.manualKey=false;
            hint='建议唯一键 · '+choices.map(a=>a.code || a.name).join(' + ');
          }else hint='未能映射完整主键，请人工勾选唯一键';
        }
        renderAttrRows();
        note.textContent=(only?'':(data.notes.length?data.notes.join('；')+'。':'')+'新增 '+(e.attrs.length-before)+' 项，样本全空 '+empty+' 项。')+hint;
      } catch(err){note.textContent=err.message;BrainDialog.notice(err.message);}
      finally {form.inert=false;}
    }
    $('autoMap').onclick = () => suggest(false);
    $('keysBtn').onclick = () => suggest(true);
    $('manualMap').onclick = () => {
      e.attrs.push({code:'', name:'', mapping:null, origin:'own'});
      renderAttrRows();
      $('attrRows').lastElementChild.querySelector('.attr-code').focus();
    };

    const addTableSel = $('addTable');
    if (addTableSel) addTableSel.onchange = $('addTable').onchange;

    // 派生模式切换
    document.querySelectorAll('[data-mode]').forEach((b) => {
      b.onclick = () => {
        e.mode = b.dataset.mode;
        if (e.mode === 'inherit') restoreParentJoins();
        renderEditor();
      };
    });
    const pickBase = $('pickBase');
    if (pickBase) pickBase.onclick = () => {
      document.querySelectorAll('[data-base]').forEach((x) => { x.checked = true; });
      syncParentPills();
    };
    document.querySelectorAll('[data-base]').forEach((x) => {
      x.onchange = syncParentPills;
    });

    // 先绘血缘图板，再追加关联卡片与属性行（顺序不可反，否则图板会清掉卡片）
    renderBoard();
    renderJoins();
    renderAttrRows();

    $('validateBtn').onclick = runValidate;
    $('saveBtn').onclick = async () => {
      const form=$('definition');form.inert=true;$('problem').textContent='正在读取实例并校验…';
      try {await saveDraft();} finally {form.inert=false;}
    };
  }

  function restoreParentJoins() {
    if (!editor.parent) return;
    const parent = editor.parent;
    const parentDef = (editor.parentDef);
    if (!parentDef) return;
    editor.joins = (parentDef.joins || []).map((j) => ({
      table_id: j.table_id, how: j.how, card: j.card || "auto",
      on: (j.on || []).map((p) => ({ left: p.left, right: p.right })),
      fixed: (j.fixed || []).map((f) => ({ pos: f.pos, value: f.value })),
      locked: true
    }));
  }

  function syncParentPills() {
    const e = editor;
    const checked = [...document.querySelectorAll('[data-base]:checked')].map((x) => x.dataset.base);
    e.attrs = e.parentAttrs.filter((a) => checked.includes(a.aid)).map((a) => ({
      aid: a.aid, unique_key: !!a.unique_key, code: a.code, name: a.name,
      mapping: a.mapping ? Object.assign({}, a.mapping) : null,
      from_parent_aid: a.aid, origin: 'inherit'
    }));
    renderAttrRows();
  }

  function addJoin(tid) {
    const t = tableById(tid);
    const main = tableById(editor.mainTableId);
    if (!t || !main) return;
    const on = [];
    // 仅当右表主键字段名同时出现在主表列中时才自动配 = 关联；
    // 其余右表主键留空，由用户补“关联字段”或“固定筛选条件”，不按索引硬配。
    keyFieldsOf(t).forEach((kf) => {
      const mainF = main.fields.find((f) => f.raw === fieldOf(t, kf.pos)?.raw);
      if (mainF) on.push({ left: mainF.pos, right: kf.pos });
    });
    editor.joins.push({ table_id: tid, how: 'INNER', on, fixed: [], locked: false });
  }

  function missingKeyFields(j) {
    const t = tableById(j.table_id);
    if (!t) return [];
    return keyFieldsOf(t).filter((kf) =>
      !j.on.some((p) => p.right === kf.pos) && !j.fixed.some((f) => f.pos === kf.pos));
  }

  function renderJoins() {
    const box = $('board');
    if (!box) return;
    const e = editor;
    let html = '';
    e.joins.forEach((j, k) => {
      const t = tableById(j.table_id);
      if (!t) return;
      const main = tableById(e.mainTableId);
      const locked = j.locked;
      const missing = missingKeyFields(j);
      const uncovered = keyFieldsOf(t).filter((kf) => !j.on.some((p) => p.right === kf.pos));
      html += '<div class="join" data-j="' + k + '">' +
        '<div class="bar"><b>' + esc(t.table_name) + '</b>' +
        (locked ? '<span class="tag blue">继承自父对象</span>' :
          '<select data-how="' + k + '">' +
          ['INNER', 'LEFT'].map((h) => '<option' + (j.how === h ? ' selected' : '') + '>' + h + '</option>').join('') +
          '</select><select aria-label="匹配行数" data-card="'+k+'"><option value="auto">按结果唯一键检查</option><option value="N:1" '+(j.card==='N:1'?'selected':'')+'>每行至多匹配一条</option></select><button type="button" class="link push" data-remove="' + k + '">移除表</button>') +
        '</div>';
      j.on.forEach((p, n) => {
        html += '<div class="keyline">' +
          '<select data-left="' + k + ',' + n + '">' + (main ? main.fields.map((f) => '<option value="' + f.pos + '"' + (p.left === f.pos ? ' selected' : '') + '>' + esc(sourceText(f)) + '</option>').join('') : '') + '</select>' +
          '<span>=</span>' +
          '<select data-right="' + k + ',' + n + '">' + t.fields.map((f) => '<option value="' + f.pos + '"' + (p.right === f.pos ? ' selected' : '') + '>' + esc(sourceText(f)) + '</option>').join('') + '</select>' +
          (locked ? '<span></span>' : '<button type="button" class="link" data-cut="' + k + ',' + n + '">移除</button>') +
          '</div>';
      });
      if (!locked) html += '<button type="button" class="link" data-plus="' + k + '">＋ 关联字段</button>';
      uncovered.forEach((kf) => {
        const fx = j.fixed.find((f) => f.pos === kf.pos);
        html += '<label class="cond">固定 ' + esc(kf.label) +
          ' <input data-cond="' + k + ',' + kf.pos + '" placeholder="固定条件，如 ZH" value="' + esc(fx ? fx.value : '') + '"' + (locked ? ' disabled' : '') + '></label>';
      });
      html += '<small>' + (!keyFieldsOf(t).length ? '按关联条件回查，保存时检查匹配行数与结果唯一键' : missing.length ? '可能出现多行 · 未覆盖键 ' + missing.map((m) => esc(m.label)).join('、') + '（填关联字段或固定条件）' : '根据关联键，最多匹配一条') + '</small></div>';
    });
    box.insertAdjacentHTML('beforeend', html);

    box.querySelectorAll('[data-card]').forEach(el=>el.onchange=()=>e.joins[+el.dataset.card].card=el.value);
    box.querySelectorAll('[data-how]').forEach((sel) => {
      sel.onchange = () => { e.joins[Number(sel.dataset.how)].how = sel.value; };
    });
    box.querySelectorAll('[data-remove]').forEach((btn) => {
      btn.onclick = () => { e.joins.splice(Number(btn.dataset.remove), 1); renderEditor(); };
    });
    box.querySelectorAll('[data-cut]').forEach((btn) => {
      btn.onclick = () => {
        const [k, n] = btn.dataset.cut.split(',').map(Number);
        e.joins[k].on.splice(n, 1); renderEditor();
      };
    });
    box.querySelectorAll('[data-plus]').forEach((btn) => {
      btn.onclick = () => {
        const j = e.joins[Number(btn.dataset.plus)];
        const t = tableById(j.table_id);
        const main = tableById(e.mainTableId);
        const b = t.fields.find((f) => !j.on.some((p) => p.right === f.pos));
        if (b && main) {
          const mf = main.fields.find((f) => f.raw === b.raw) || main.fields[0];
          j.on.push({ left: mf ? mf.pos : 0, right: b.pos });
          j.fixed = j.fixed.filter((f) => f.pos !== b.pos);
          renderEditor();
        }
      };
    });
    box.querySelectorAll('[data-left]').forEach((sel) => {
      sel.onchange = () => {
        const [k, n] = sel.dataset.left.split(',').map(Number);
        e.joins[k].on[n].left = Number(sel.value);
      };
    });
    box.querySelectorAll('[data-right]').forEach((sel) => {
      sel.onchange = () => {
        const [k, n] = sel.dataset.right.split(',').map(Number);
        const p = e.joins[k].on[n];
        p.right = Number(sel.value);
        e.joins[k].fixed = e.joins[k].fixed.filter((f) => f.pos !== p.right);
      };
    });
    box.querySelectorAll('[data-cond]').forEach((inp) => {
      inp.oninput = () => {
        const [k, pos] = inp.dataset.cond.split(',').map(Number);
        const j = e.joins[k];
        const v = inp.value.trim();
        if (v) {
          const fx = j.fixed.find((f) => f.pos === pos);
          if (fx) fx.value = v; else j.fixed.push({ pos, value: v });
        } else {
          j.fixed = j.fixed.filter((f) => f.pos !== pos);
        }
      };
    });
  }

  function assembleDefinition() {
    const e = editor;
    return {
      name: e.name.trim(),
      group_id: e.groupId || (groupFilter !== -1 ? groupFilter : null),
      description: e.description || '',
      source_id: e.sourceId,
      main_table_id: e.mainTableId,
      manual_key: !!e.manualKey,
      grain: e.grain.trim(),
      rule_text: e.ruleText,
      joins: e.joins.map((j) => ({
        table_id: j.table_id, how: j.how, card: j.card || "auto",
        on: j.on.map((p) => ({ left: p.left, right: p.right })),
        fixed: j.fixed.filter((f) => String(f.value || '').trim())
          .map((f) => ({ pos: f.pos, value: String(f.value).trim() }))
      })),
      attributes: e.attrs.map((a) => ({
        aid: a.aid || null, unique_key: !!a.unique_key, code: a.code, name: a.name,
        mapping: a.mapping ? Object.assign({}, a.mapping) : null,
        from_parent_aid: a.from_parent_aid || null
      })),
      created_via: e.createdVia
    };
  }

  async function runValidate() {
    const problem = $('problem');
    if (!problem) return;
    try {
      const body = { object_id: editor.objectId, definition: assembleDefinition() };
      if (editor.parent) {
        body.mode = editor.mode || 'inherit';
        body.parent_object_id = editor.parent.object_id;
        if (editor.parent.version_id) body.parent_version_id = editor.parent.version_id;
      }
      const res = await api('/objects/preview', { method: 'POST', body: body });
      editor.validation = res.validation;
      editor.preview = res.preview;
      problem.innerHTML = '<div class="check">校验完成。</div>' + renderValidation(res.validation);
    } catch (err) {
      problem.innerHTML = '<div class="check">校验失败：' + esc(err.message) + '</div>';
    }
  }

  function renderProblem(e) {
    const el = $('problem');
    if (!el) return;
    if (e.status === 422 && e.details && e.details.validation) {
      const v = e.details.validation;
      let html = '<div class="check">校验未通过，请按以下原因补齐：</div>' + renderValidation(v);
      const root = e.details.root_object;
      if (root) {
        html += '<div class="check">同一来源同一主表已有根对象「' + esc(root.name) +
          '」。请复用该对象，或从它派生。<button type="button" class="link" data-root-derive="' + esc(root.id) + '">从已有对象派生</button></div>';
      }
      el.innerHTML = html;
      el.querySelectorAll('[data-root-derive]').forEach((b) => {
        b.onclick = () => openDerive(b.dataset.rootDerive);
      });
    } else {
      el.innerHTML = '<div class="check">' + esc(e.message) + (e.code ? '（' + esc(e.code) + '）' : '') + '</div>';
    }
  }

  async function saveDraft() {
    const def = assembleDefinition();
    if (!def.name || !def.grain || !def.source_id || !def.main_table_id) {
      const problem = $('problem');
      if (problem) problem.innerHTML = '<div class="check">请补全对象名称、来源、主表与「一行代表什么」。</div>';
      return;
    }
    let res;
    try {
      if (editor.objectId) {
        res = await api('/objects/' + encodeURIComponent(editor.objectId), { method: 'PUT', body: { definition: def } });
      } else if (editor.parent) {
        res = await api('/objects/' + encodeURIComponent(editor.parent.object_id) + '/derive',
          { method: 'POST', body: { mode: editor.mode || 'inherit', definition: def } });
      } else {
        res = await api('/objects', { method: 'POST', body: { definition: def } });
      }
    } catch (err) {
      renderProblem(err);
      $('problem')?.scrollIntoView({block:'nearest'});
      return;
    }
    await loadAll();
    closeDrawer();
    showNotice('已保存草稿 · ' + def.name + (res.validation?.sample_check?.warning ? ' · ⚠ '+res.validation.sample_check.warning : ''));
    openDetail(res.object.id);
  }

  /* ---------- 发布 / 停用确认面板 ---------- */
  async function openPublish(id) {
    let impact, v;
    try {
      [impact, v] = await Promise.all([
        api('/objects/' + encodeURIComponent(id) + '/impact?action=publish'),
        api('/objects/validate', { method: 'POST', body: { object_id: id, definition: detailData.definition, for_publish: true } })
      ]);
    } catch (e) { showAlert(e); return; }
    v = v.validation;
    const blocked = !v.ok;
    const children = impact.children || [];
    let html = '<div id="confirmPath"></div>';
    html += '<section class="box"><h3 style="margin:0 0 8px">发布前校验</h3>' + renderValidation(v) + '</section>';
    html += '<section class="box"><h3 style="margin:0 0 6px">影响范围</h3>';
    if (children.length) {
      children.forEach((c) => {
        html += '<p class="muted-list">· ' + esc(c.name) + ' · ' + esc(c.origin_label || '') + '（' + esc(c.note || '继承派生锁定父版本，父本次发布不改变该子对象') + '）</p>';
      });
    } else {
      html += '<p class="muted-list">暂无已知派生去向。</p>';
    }
    html += '<p class="muted-list">' + esc((impact.downstream && impact.downstream.message) || '未接引用服务：业务对象尚未接入（阶段三），无法判断下游业务引用影响。') + '</p>';
    (impact.notes || []).forEach((n) => { html += '<p class="muted-list">· ' + esc(n) + '</p>'; });
    html += '</section>';
    html += '<div class="bar"><button type="button" id="pubCancel">取消</button><button type="button" id="pubEdit">编辑</button>' +
      '<button type="button" class="primary" id="pubConfirm" ' + (blocked ? 'disabled' : '') + '>确认发布</button></div>' +
      '<div id="pubProblem" role="status"></div>';
    panel('确认发布 · ' + detailData.object.name, html);
    $('confirmPath').innerHTML = lineagePathHtml(detailData);
    $('pubCancel').onclick = closeDrawer;
    $('pubEdit').onclick = () => openEditor(id);
    $('pubConfirm').onclick = async () => {
      try {
        const res = await api('/objects/' + encodeURIComponent(id) + '/publish', { method: 'POST', body: {} });
        await loadAll();
        closeDrawer();
        showNotice('已发布 · ' + res.object.name + (res.validation?.sample_check?.warning ? ' · ⚠ '+res.validation.sample_check.warning : ''));
        openDetail(res.object.id);
      } catch (err) {
        const pb = $('pubProblem');
        if (pb) pb.innerHTML = '<div class="check">' + esc(err.message) + (err.code ? '（' + esc(err.code) + '）' : '') + '</div>';
        if (err.status === 422 && err.details && err.details.validation) {
          $('confirmPath').insertAdjacentHTML('beforeend', renderValidation(err.details.validation));
        }
      }
    };
  }

  async function openDisable(id) {
    let impact;
    try {
      impact = await api('/objects/' + encodeURIComponent(id) + '/impact?action=disable');
    } catch (e) { showAlert(e); return; }
    const children = impact.children || [];
    let html = '<section class="box"><p>停用后停止作为派生来源，历史定义与已派生对象保留。</p>';
    if (children.length) {
      children.forEach((c) => {
        html += '<p class="muted-list">· ' + esc(c.name) + ' · ' + esc(c.origin_label || '') + '（锁定父版本快照，不受本次停用影响）</p>';
      });
    }
    html += '<p class="muted-list">' + esc((impact.downstream && impact.downstream.message) || '未接引用服务：业务对象尚未接入（阶段三），无法判断下游业务引用影响。') + '</p></section>';
    html += '<div class="bar"><button type="button" id="disCancel">取消</button>' +
      '<button type="button" class="push" id="disConfirm">确认停用</button></div><div id="disProblem" role="status"></div>';
    panel('确认停用 · ' + detailData.object.name, html);
    $('disCancel').onclick = closeDrawer;
    $('disConfirm').onclick = async () => {
      try {
        const res = await api('/objects/' + encodeURIComponent(id) + '/disable', { method: 'POST', body: {} });
        await loadAll();
        closeDrawer();
        showNotice('已停用 · ' + res.object.name);
        openDetail(res.object.id);
      } catch (err) {
        const pb = $('disProblem');
        if (pb) pb.innerHTML = '<div class="check">' + esc(err.message) + (err.code ? '（' + esc(err.code) + '）' : '') + '</div>';
      }
    };
  }

  function lineagePathHtml(d) {
    const o = d.object;
    let html = '<div class="path"><div><small>' + esc(o.source_name || '') + '</small>' + esc(o.main_table_name || '') + '</div>';
    if (d.parent) html += '<div><small>父对象</small>' + esc(d.parent.name) + ' v' + (d.parent.version_no || 1) + '</div>';
    html += '<button type="button" class="node"><small>数据对象 · v' + (o.latest_version_no || 1) + '</small>' + esc(o.name) + '</button>';
    const children = d.children || [];
    html += '<div><small>下游引用</small>' + (children.length ? children.map((c) => esc(c.name)).join('、') : '暂无引用') + '</div></div>';
    return html;
  }

  /* ---------- AI 浮动助手 ---------- */
  function assistantContext() {
    if (!editor) return null;
    return {
      name: editor.name,
      source_id: editor.sourceId,
      main_table_id: editor.mainTableId,
      joined_table_ids: editor.joins.map((j) => j.table_id),
      attribute_names: editor.attrs.map((a) => a.name),
      creation_mode: editor.mode
    };
  }

  async function assistantAsk(scope, query, context) {
    const msgBox = $('messages');
    pushMsg(query, 'me');
    $('say').value = '';
    let res;
    try {
      res = await api('/assistant/ask', { method: 'POST', body: { scope: scope, query: query, context: context || {} } });
    } catch (e) {
      pushMsg('助手请求失败：' + e.message, '');
      return;
    }
    const note = res.note || '规则交互 · 未接模型';
    pushMsg(res.reply + '\n（' + note + '）', '');
    (res.suggestions || []).forEach((s) => pushSuggestion(s));
    msgBox.scrollTop = msgBox.scrollHeight;
  }

  function pushMsg(text, cls) {
    const p = document.createElement('p');
    p.textContent = text;
    if (cls) p.className = cls;
    $('messages').appendChild(p);
  }

  function pushSuggestion(s) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = s.label || '执行';
    b.onclick = () => handleSuggestion(s);
    $('messages').appendChild(b);
  }

  function handleSuggestion(s) {
    switch (s.kind) {
      case 'open_object':
        closeChat();
        openDetail(s.object_id, 0);
        break;
      case 'create_draft':
        closeChat();
        openNewEditor('ai', s.prefill);
        break;
      case 'open_editor':
        closeChat();
        openNewEditor('manual', null);
        break;
      case 'filter':
        if (s.query) { filters.query = s.query; $('query').value = s.query; }
        if (s.way) { filters.way = s.way; $('way').value = s.way; }
        renderMain();
        break;
      case 'append_join':
        appendJoinSuggestion(s);
        break;
      case 'append_attr':
        appendAttrSuggestion(s);
        break;
      default:
        break;
    }
  }

  function appendJoinSuggestion(s) {
    if (!editor) return;
    if (!editor.joins.some((j) => j.table_id === s.table_id)) {
      addJoin(s.table_id);
      renderEditor();
    }
  }

  function appendAttrSuggestion(s) {
    if (!editor) return;
    if (!editor.attrs.some((a) => a.name === s.name)) {
      editor.attrs.push({
        aid: null, name: s.name,
        mapping: { type: 'direct', table_id: s.table_id, pos: s.pos, field: s.field },
        from_parent_aid: null, origin: 'own'
      });
      renderAttrRows();
    }
  }

  function send(q) {
    q = (q || '').trim();
    if (!q) return;
    const scope = editor ? 'draft' : 'home';
    assistantAsk(scope, q, assistantContext() || {});
  }

  /* ---------- 助手 orb / chat 拖动缩放（照搬原型） ---------- */
  const orb = $('orb');
  let cw = 398, ch = 420, moved = false;
  function place(el, x, y) {
    Object.assign(el.style, {
      left: Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8)) + 'px',
      top: Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8)) + 'px',
      bottom: 'auto', right: 'auto'
    });
  }
  function sizeChat() {
    $('chat').style.width = Math.min(cw, innerWidth - 16) + 'px';
    $('chat').style.height = Math.min(ch, innerHeight - 16) + 'px';
  }
  function openChat() {
    $('chat').hidden = false; sizeChat();
    const r = orb.getBoundingClientRect();
    place($('chat'), r.left > innerWidth / 2 ? r.right - $('chat').offsetWidth : r.left,
      r.top > innerHeight / 2 ? r.top - $('chat').offsetHeight - 10 : r.bottom + 10);
    orb.setAttribute('aria-expanded', 'true');
    $('say').focus({ preventScroll: true });
  }
  function closeChat() {
    $('chat').hidden = true;
    orb.setAttribute('aria-expanded', 'false');
    orb.focus({ preventScroll: true });
  }
  function drag(handle, el, resize) {
    handle.onpointerdown = (e) => {
      if (e.button !== 0 || e.target.closest('#grip button')) return;
      const a = e.clientX, b = e.clientY, r = el.getBoundingClientRect();
      moved = false;
      handle.setPointerCapture(e.pointerId);
      handle.onpointermove = (v) => {
        const dx = v.clientX - a, dy = v.clientY - b;
        if (!moved && Math.hypot(dx, dy) < 5) return;
        moved = true;
        if (resize) {
          cw = Math.max(300, Math.min(r.width + dx, innerWidth - 16));
          ch = Math.max(235, Math.min(r.height + dy, innerHeight - 16));
          sizeChat(); place(el, r.left, r.top);
        } else {
          place(el, r.left + dx, r.top + dy);
          if (el === orb && !$('chat').hidden) closeChat();
        }
      };
      handle.onlostpointercapture = () => { handle.onpointermove = null; };
    };
  }
  drag(orb, orb);
  drag($('grip'), $('chat'));
  drag($('resize'), $('chat'), true);
  orb.onclick = (e) => {
    if (moved && e.detail) { moved = false; return; }
    $('chat').hidden ? openChat() : closeChat();
  };
  window.onresize = () => {
    place(orb, orb.offsetLeft, orb.offsetTop);
    if (!$('chat').hidden) { sizeChat(); place($('chat'), $('chat').offsetLeft, $('chat').offsetTop); }
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('drawer').open && !$('chat').hidden) closeChat();
  });

  // 抽屉打开时把 orb/chat 移入抽屉；关闭时归位（照搬原型 enterDraft/leaveDraft）
  function enterDraftAssistant() {
    if (orb.parentElement === $('drawer')) return;
    assistantHome = [...$('messages').childNodes];
    $('messages').innerHTML = editor
      ? '<p>我可以协助填写当前草稿。描述需要的属性或同源表，建议仅补空白项，不覆盖你的输入。</p>'
      : '<p>想用哪些数据？我可以帮你查找已有对象，或准备一份草稿。</p>';
    $('say').value = '';
    $('say').placeholder = editor ? '描述当前草稿的需求…' : '查找、创建或修改对象…';
    $('drawer').append(orb, $('chat'));
    orb.style.cssText = 'right:89px;top:14px;bottom:auto';
    orb.title = '协助填写当前草稿';
  }
  function leaveDraftAssistant() {
    if (orb.parentElement !== $('drawer')) return;
    $('chat').hidden = true;
    orb.setAttribute('aria-expanded', 'false');
    document.body.append(orb, $('chat'));
    orb.style.cssText = '';
    orb.title = '点击对话 · 拖动调整位置';
    $('messages').replaceChildren(...assistantHome);
    $('say').value = '';
    $('say').placeholder = '查找、创建或修改对象…';
  }
  $('drawer').addEventListener('close', leaveDraftAssistant);
  $('drawer').addEventListener('cancel', (e) => { if (!$('chat').hidden) { e.preventDefault(); closeChat(); } });

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    $('retryBtn').onclick = loadAll;
    $('newObjBtn').onclick = openCreatePanel;
    $('clearFilters').onclick = () => {
      filters = { query: '', state: '全部状态', way: '全部创建方式', src: '' };
      $('query').value = ''; $('state').selectedIndex = 0; $('way').selectedIndex = 0; $('src').selectedIndex = 0;
      renderMain();
    };
    $('query').oninput = () => { filters.query = $('query').value; renderMain(); };
    $('state').onchange = () => { filters.state = $('state').value; renderMain(); };
    $('way').onchange = () => { filters.way = $('way').value; renderMain(); };
    $('src').onchange = () => { filters.src = $('src').value; renderMain(); };
    $('talk').onsubmit = (e) => { e.preventDefault(); send($('say').value); };
    $('chatClose').onclick = closeChat;
    $('drawerClose').onclick = closeDrawer;
  }

  function fillSourceOptions() {
    const sel = $('src');
    const cur = filters.src;
    sel.innerHTML = '<option>全部来源</option>' + (catalog.sources || []).map((s) =>
      '<option value="' + esc(s.id) + '"' + (cur === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('');
  }

  // 首页助手欢迎语与示例按钮
  function welcomeAssistant() {
    const m = $('messages');
    m.innerHTML = '<p>未接入大模型：仅按当前目录真实对象筛选，或按已启用源表准备规则草稿；不会自动执行 AI 建议。</p>';
    [['查看当前目录', 'all'], ['只看 AI 创建', 'ai']].forEach(([label, q]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      b.onclick = () => {
        if (q === 'ai') { filters.way = 'AI 创建'; $('way').value = 'AI 创建'; }
        else { filters.query = ''; filters.way = ''; filters.state = ''; if ($('query')) $('query').value = ''; if ($('way')) $('way').value = ''; if ($('state')) $('state').value = ''; }
        renderMain();
      };
      m.appendChild(b);
    });
  }

  /* ---------- 测试钩子 ---------- */
  window.__openDetail = openDetail;
  window.__openEditor = openEditor;
  window.__openDerive = openDerive;
  window.__dataObjectReload = loadAll;

  // 初始化
  S.renderHeader($('siteHeader'), ['业务建模', '数据对象管理']);
  bindEvents();
  welcomeAssistant();
  const target9=new URLSearchParams(location.search).get('maintain')
  window.changed9=()=>!!editor && $('drawer').open
  if(target9&&window!==top)document.body.classList.add('embedded9')
  loadAll().then(()=>{if(target9)openDetail(target9,0)})

})();
