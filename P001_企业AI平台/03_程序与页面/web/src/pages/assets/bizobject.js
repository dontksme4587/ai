/* 业务对象管理页 · API 驱动逻辑（api-v3）
 * 全部数据来自 /api/v3（meta/catalog/groups/objects/validate/publish/disable/versions/impact/assistant）。
 * 不使用 localStorage / sessionStorage 存业务数据；无种子对象、无预置分组、无演示卡片。
 * 页面基准：v1.1 工作画布（分组/筛选/三视图、新建面板、五页签、关系图聚合与属性级展开、矩阵、管理来源、浮动助手抽屉内常驻）。
 * 边界：只关联已发布数据对象；不做跨源实体归并；各映射独立保留来源/范围/版本，不设来源优先级。
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const S = window.BrainSite;
  const BO_API = S.BO_API_PREFIX;
  const esc = S.esc;

  /* 原型保留的同名属性建议词典（仅作预填建议，保存后以服务端规范化结果为准） */
  const NAMES = {
    '物料描述': '物料名称', '零件编号': '物料编码', '零件名称': '物料名称',
    '规格': '规格型号', '图纸编号': '技术图号', '供应商编号': '供应商编码', '企业名称': '供应商名称'
  };

  /* ---------- 全局状态 ---------- */
  let meta = null;
  let groups = [];
  let objects = [];
  let catalog = { objects: [] };

  let groupFilter = -1;          // -1 全部；否则 group_id
  let view = 0;                  // 0 卡片 1 列表 2 血缘图
  let filters = { query: '', state: '全部状态', way: '全部创建方式', src: '全部映射状态' };

  let detailId = null;
  let detailTab = 0;
  let detailData = null;
  let cur = null;                // 草稿/详情工作模型
  let dirty = false;
  let editing = false;

  /* 映射视图局部状态（关系图 / 矩阵） */
  let mode = 0;                  // 0 关系图·聚合 1 关系图·属性级展开 2 映射矩阵
  let selected = -1;
  let focusAttr = -1;
  let expanded = new Set();
  let positions = {};
  let scale = 1;
  let search = '';
  let full = false;
  let homeAI = null;             // 首页助手消息节点备份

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
      res = await fetch(BO_API + path, opt);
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

  /* ---------- 提示条 / 错误条 ---------- */
  function showAlert(e) {
    const bar = $('alertBar');
    if (!e) { bar.classList.remove('show'); return; }
    bar.querySelector('.alert-msg').textContent =
      '无法连接隔离服务：' + (e.message || '未知原因') + '。请确认已运行 启停\\start.ps1 后重试。';
    bar.classList.add('show');
  }
  function showNotice(text) { $('note').textContent = text || ''; }

  /* ---------- 目录 / 对象辅助 ---------- */
  function catalogObject(id) { return (catalog.objects || []).find((o) => o.id === id) || null; }
  function groupName(gid) { const g = groups.find((x) => x.id === gid); return g ? g.name : '未分组'; }
  function mapOf(attr, objectId) { return (attr.mappings || []).find((m) => m.object_id === objectId); }
  function num(attr) { return (attr.mappings || []).length; }
  function covered(o) { return (o.attrs || []).filter((a) => num(a)).length; }
  function mappingStatus(o) {
    if (o.attr_count != null) return !o.attr_count || !o.mapped_attr_count ? 'none' : o.mapped_attr_count === o.attr_count ? 'complete' : 'partial';
    const n = (o.attrs || []).length;
    if (!n) return 'none';
    return covered(o) === n ? 'complete' : 'partial';
  }
  function namedField(name) { return !/^_col\d+$/i.test(name); }
  function attrNamesOf(objectId) {
    const c = catalogObject(objectId);
    return c ? (c.attributes || []).map((a) => a.name) : [];
  }

  /* ---------- 适用范围（scope_ref / source_ref）辅助 ---------- */
  function nameOf(oid) { const c = catalogObject(oid); return c ? c.name : oid; }
  function catalogAttr(oid, attrName) {
    const c = catalogObject(oid);
    if (!c) return null;
    return (c.attributes || []).find((a) => a.name === attrName) || null;
  }
  /* 由 catalog attributes[].scope 生成本地 scope_ref 预览；保存后以服务端返回为准 */
  function scopeRefFromCatalog(oid, attrName, ver, objectName) {
    const ca = catalogAttr(oid, attrName);
    const sc = ca && ca.scope ? ca.scope : null;
    return {
      dimension: (sc && sc.dimension) || null,
      label: (sc && sc.label) || '通用',
      scope_attr: (sc && sc.scope_attr) || null,
      grain: (sc && sc.grain) || null,
      basis: (sc && sc.basis) || 'insufficient',
      status: (sc && sc.status) || 'pending',
      object_id: oid, object_version_no: ver, object_name: objectName || nameOf(oid), attr_name: attrName,
      source: 'auto', reason: (sc && sc.reason) || ''
    };
  }
  /* 属性级自动汇总：空 → 待确认；单一只 → 该值；混合 → 按来源 */
  function autoAttrScope(attr) {
    const labels = (attr.mappings || []).map((m) => m.scope_ref && m.scope_ref.label).filter(Boolean);
    if (!labels.length) return '待确认';
    const uniq = [...new Set(labels)];
    return uniq.length === 1 ? uniq[0] : '按来源';
  }
  function recomputeAttrScope(attr) {
    if (!attr.scope_manual) attr.scope = autoAttrScope(attr);
  }
  function basisLabel(b) {
    return ({ derived_grain: '派生粒度', inherited_grain: '继承粒度', root_grain: '根粒度',
      manual: '人工指定', insufficient: '证据不足' })[b] || b || '—';
  }
  function sourceSystems(o) { return o.source_systems || []; }
  function sourceIcon(c) {
    const kind = c ? (c.source_system || c.kind || '文件') : 'ALL';
    const icons = [
      ['#3164d6', '#dce9ff', 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
      ['#b67717', '#fff2d9', 'M3 7V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 10h18'],
      ['#336cd7', '#e6f0ff', 'M3 21h18M5 21V3h10v18M15 9h5v12M8 7h4M8 11h4M9 21v-5h2v5'],
      ['#078779', '#dcf6f1', 'M8 6l-6 6 6 6M16 6l6 6-6 6M14 3l-4 18'],
      ['#7854c7', '#f0eaff', 'M4 6a8 3 0 1 0 16 0a8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0'],
      ['#54708a', '#e8f0f7', 'M3 5q4-2 9 1 5-3 9-1v15q-5-2-9 1-5-3-9-1z M12 6v15']
    ];
    const idx = kind === 'ALL' ? 0 : /文件|OSS|S3|MinIO|SFTP|NAS/.test(kind) ? 1 : /SAP|ERP|CRM|OA/.test(kind) ? 2 : /API|GraphQL|Webhook|Kafka|URL|RPA|RSS/.test(kind) ? 3 : /SQL|Oracle|达梦|金仓|Hive|ClickHouse|Doris|StarRocks/.test(kind) ? 4 : 5;
    const [ink, bg, path] = icons[idx];
    return '<span class="icon" style="--ink:' + ink + ';--bg:' + bg + '" title="' + esc(kind === 'ALL' ? '全部来源' : kind) + '">' +
      '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' + path + '"/></svg></span>';
  }

  /* ---------- 主装载 ---------- */
  async function loadAll() {
    $('newObjBtn').disabled=true;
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
        meta = m; objects = ob.objects || []; groups = gp.groups || []; catalog = cat || { objects: [] };
      } catch (e) {
        showAlert(e); objects = []; groups = []; catalog = { objects: [] };
      }
    } else {
      objects = []; groups = []; catalog = { objects: [] };
    }
    paint();
    $('newObjBtn').disabled=false;
  }

  /* ---------- 首页渲染 ---------- */
  function matchFilters(o) {
    if (groupFilter !== -1 && o.group_id !== groupFilter) return false;
    const q = filters.query.trim().toLowerCase();
    if (q && [o.name, ...(o.attribute_names || [])].join(' ').toLowerCase().indexOf(q) < 0) return false;
    if (filters.state !== '全部状态' && o.status_label !== filters.state) return false;
    if (filters.way !== '全部创建方式') {
      const w = filters.way === 'AI 反向创建' ? 'ai_reverse' : o.origin_label;
      if (w !== filters.way) return false;
    }
    if (filters.src !== '全部映射状态') {
      const st = mappingStatus(o);
      const label = { complete: '已完整映射', partial: '部分映射', none: '未映射' }[st];
      if (label !== filters.src) return false;
    }
    return true;
  }

  function paint() {
    const side = $('side');
    if (!side) return;
    let html = '<h3>对象分组<button class="primary" onclick="newGroup()">＋ 新建分组</button></h3><nav>';
    html += '<button class="source ' + (groupFilter < 0 ? 'sel ' : '') + 'summary" onclick="scope(-1)">' +
      '<span class="info"><b>全部对象</b></span><small>' + objects.length + '</small></button><hr>';
    groups.forEach((g) => {
      const cnt = objects.filter((o) => o.group_id === g.id).length;
      html += '<button class="source ' + (groupFilter === g.id ? 'sel ' : '') + '" onclick="scope(\'' + g.id + '\')">' +
        '<span class="info"><b>' + esc(g.name) + '</b></span><small>' + cnt + '</small></button>';
    });
    side.innerHTML = html + '</nav>';

    const list = objects.filter(matchFilters);
    $('heading').textContent = groupFilter < 0 ? '全部对象' : groupName(groupFilter);
    $('counts').textContent = list.length + ' 个对象 · 已发布 ' + list.filter((o) => o.status === 'published').length;
    $('views').innerHTML = ['卡片', '列表', '血缘图'].map((x, j) =>
      '<button class="' + (j === view ? 'sel' : '') + '" onclick="setView(' + j + ')">' + x + '</button>').join('');
    $('cards').className = ['', 'list', 'graph'][view];

    if (!list.length) {
      $('cards').innerHTML = '<div class="empty"><div>暂无业务对象：请先在「数据对象管理」发布数据对象，再点「＋ 新建对象」。</div>' +
        '<a class="link" href="' + S.routes.dataObject + '">前往数据对象管理 →</a></div>';
      return;
    }

    if (view === 2) {
      $('cards').innerHTML = list.map((o) => '<div class="box">' + path(o) + '</div>').join('');
      return;
    }

    $('cards').innerHTML = list.map((o) => {
      const v = o.latest_version_no || o.draft_version_no || o.published_version_no || 1;
      const sys = sourceSystems(o).join(' · ');
      return '<article onclick="if(!event.target.closest(\'button\'))openDetail(\'' + o.id + '\')">' +
        '<div class="row"><small>' + esc(groupName(o.group_id)) + '</small><span class="push">' + statusTag(o) + '</span></div>' +
        '<h2><button onclick="openDetail(\'' + o.id + '\')">' + esc(o.name) + '</button></h2>' +
        '<small class="origin">' + (o.object_ids || []).length + ' 个数据对象 · ' + (o.attr_count || 0) + ' 个属性 · v' + v + '</small>' +
        (o.based_on_published ? '<small class="bp-note">草稿 v' + (o.draft_version_no || '?') + ' · 已发布 v' + (o.published_version_no || '?') + ' 保持不变</small>' : '') +
        '<p><span class="tag ' + (o.origin === 'ai' ? 'blue' : '') + '">' + esc(o.origin_label || o.origin) + '</span>　已映射 ' +
        (o.mapped_attr_count || 0) + ' / ' + (o.attr_count || 0) + '</p>' +
        '<footer><button class="link" onclick="openDetail(\'' + o.id + '\',1)">映射与来源</button>' +
        '<button class="link" onclick="openDetail(\'' + o.id + '\',2)">血缘</button>' +
        '<a class="link" target="_blank" rel="noopener" onclick="event.stopPropagation()" href="/知识库.html?type=business&asset=' + encodeURIComponent(o.id) + '">知识引用</a>' + '<button type="button" class="link danger" data-id="' + esc(o.id) + '" onclick="event.stopPropagation();deleteAsset(\'biz\',this.dataset.id)">删除</button>' +
        '<span class="push muted">' + esc(sys || '—') + '</span></footer></article>';
    }).join('');
  }

  function statusTag(o) {
    const cls = { draft: 'warn', published: 'ok', disabled: '' }[o.status] || '';
    return '<span class="tag ' + cls + '">' + esc(o.status_label || o.status) + '</span>';
  }

  function path(o) {
    const v = o.latest_version_no || o.draft_version_no || o.published_version_no || 1;
    const down = (o.lineage && o.lineage.downstream) || {};
    return '<div class="path"><div><small>数据对象</small>' + (o.object_names || []).map(esc).join('<br>') + '</div>' +
      '<button class="node" onclick="openDetail(\'' + o.id + '\',1)"><small>业务对象</small>' + esc(o.name) + ' · v' + v + '</button>' +
      '<div><small>下游引用</small>' + esc(down.message || '未接业务模型/引用服务，无法判断下游引用') + '</div></div>';
  }

  function setView(v) { view = v; paint(); }
  function toggleFull() { full = !full; show(1); }
  function scope(id) { groupFilter = id; paint(); }
  function resetFilters() {
    filters = { query: '', state: '全部状态', way: '全部创建方式', src: '全部映射状态' };
    $('query').value = '';
    ['state', 'way', 'src'].forEach((id) => { $(id).value = $(id).options[0].value; });
    paint();
  }

  /* ---------- 抽屉 / 助手常驻 ---------- */
  function panel(title, body) {
    if (!drawer.open && !chat.hidden) closeChat();
    $('caption').textContent = title;
    $('pane').innerHTML = body;
    if (!drawer.open) drawer.showModal();
    drawer.scrollTop = 0;
  }

  function attachAssistant() {
    if (homeAI) return;
    homeAI = { style: orb.style.cssText, items: [...$('messages').childNodes], text: $('say').value, placeholder: $('say').placeholder };
    drawer.append(orb, chat);
    orb.style.cssText = 'position:fixed;right:106px;top:16px;left:auto;bottom:auto';
    $('say').value = ''; $('say').placeholder = '查看属性、映射或来源…';
    $('messages').innerHTML = '<p>正在查看「' + esc(cur.name) + '」。可以询问映射情况，或输入属性名称查找来源。</p>' +
      '<button onclick="send(this.textContent)">哪些属性未映射</button><button onclick="send(this.textContent)">查看全部来源</button>';
  }
  function detachAssistant() {
    if (!homeAI) return;
    chat.hidden = true; orb.setAttribute('aria-expanded', 'false');
    document.body.append(orb, chat);
    orb.style.cssText = homeAI.style;
    $('messages').replaceChildren(...homeAI.items); $('say').value = homeAI.text; $('say').placeholder = homeAI.placeholder;
    homeAI = null;
  }
  async function quit() {
    if (saving) return;
    if (dirty && !await BrainDialog.ask('放弃尚未保存的调整？')) return;
    dirty = false; drawer.classList.remove('full'); detachAssistant(); drawer.close();
  }

  /* ---------- 详情 ---------- */
  async function openDetail(id, tab) {
    detailId = id; detailTab = tab || 0;
    let d;
    try {
      d = await api('/objects/' + encodeURIComponent(id));
    } catch (e) { showAlert(e); return; }
    displayDetail(d, tab);
  }

  function displayDetail(d, tab) {
    detailId = d.object.id;
    detailTab = tab || 0;
    detailData = d;
    const def = d.definition || {};
    cur = {
      id: d.object.id, name: def.name || d.object.name, groupId: def.group_id || d.object.group_id,
      origin: def.origin || d.object.origin, description: def.description || '',
      objects: (def.objects || []).map((o) => ({ object_id: o.object_id, name: o.name, version_no: o.version_no })),
      attrs: (def.attrs || []).map((a) => {
        const mappings = (a.mappings || []).map((m) => {
          const ver = m.object_version_no || (def.objects.find((o) => o.object_id === m.object_id) || {}).version_no;
          const sr = m.scope_ref || scopeRefFromCatalog(m.object_id, m.attr_name, ver, nameOf(m.object_id));
          return {
            object_id: m.object_id, object_version_no: ver, attr_name: m.attr_name,
            source_ref: m.source_ref || { object_id: m.object_id, object_version_no: ver, attr_name: m.attr_name },
            scope_manual: !!m.scope_manual, scope_ref: sr
          };
        });
        const attr = {
          aid: a.aid || null, name: a.name, cat: a.cat || '基本属性',
          scope: a.scope || '通用', key: !!a.key, show: !!a.show, mappings
        };
        attr.scope_manual = !!a.scope_manual;
        attr.scope_mode = a.scope_mode || (attr.scope_manual ? 'manual' : 'auto');
        recomputeAttrScope(attr);
        return attr;
      }),
      status: d.object.status, based_on_published: !!d.object.based_on_published,
      published_version_no: d.object.published_version_no, draft_version_no: d.object.draft_version_no,
      latest_version_no: d.object.latest_version_no,
      versions: d.versions || [], validation: d.validation || null,
      preview: d.preview || null, lineage: d.lineage || null
    };
    dirty = false; editing = cur.status === 'draft';
    resetGraph(); show(detailTab);
  }

  function show(tab) {
    detailTab = tab; attachAssistant();
    drawer.classList.toggle('full', full && tab === 1);
    const o = detailData ? detailData.object : null;
    const originLabel = (cur.origin_label || { manual: '人工创建', ai: 'AI 创建', ai_reverse: 'AI 反向创建' }[cur.origin] || cur.origin);
    const statusLabel = (o && o.status_label) || { draft: '草稿', published: '已发布', disabled: '已停用' }[cur.status];
    const bp = !!(o && (o.based_on_published || cur.based_on_published));
    const bpNote = bp ? '　草稿 v' + (o.draft_version_no || cur.draft_version_no || '?') + ' · 已发布 v' +
      (o.published_version_no || cur.published_version_no || '?') + ' 保持不变' : '';
    panel(cur.name,
      '<div class="bar">' + statusTag({ status: cur.status, status_label: statusLabel }) + '<small>' + esc(originLabel) + ' · v' +
      (o && o.latest_version_no || 1) + '　' + esc(groupName(cur.groupId)) + esc(bpNote) + '</small>' +
      (cur.id?'<a class="link" target="_blank" rel="noopener" href="/知识库.html?type=business&asset='+encodeURIComponent(cur.id)+'">知识引用</a>':'')+'<span class="push minor" id="tot"></span></div>' +
      '<section class="bar tabs">' + ['属性', '映射与来源', '血缘与影响', '版本', '数据预览'].map((x, i) =>
        '<button class="' + (detailTab === i ? 'sel' : '') + '" onclick="show(' + i + ')">' + x + '</button>').join('') + '</section>' +
      '<div class="bar"><button id="viewBizSample" type="button">查看实例</button>' +
      (editing?'<label>对象名称 <input id="bizName" maxlength="45" value="'+esc(cur.name)+'"></label>':'')+
      '<small id="identityLink"></small></div>' +
      '<div id="work"></div><div class="bottom" id="bottom"></div>');
    $('viewBizSample').onclick=()=>ModelSamples.view('business',assembleDefinition());
    if(editing)$('bizName').oninput=ev=>{cur.name=ev.target.value;change();foot();};
    update();
  }

  function foot() {
    const link=$('identityLink');
    if(link) {
      const ids=cur.attrs.filter(a=>a.key);
      link.textContent=cur.objects.length<2?(ids.length?'身份标识 · '+ids.map(a=>a.name).join(' + ')+'（可在属性页调整）':''):!ids.length?'请在属性页勾选身份标识，用于匹配多个数据对象。':
        '按身份标识匹配 · '+cur.objects.map(o=>o.name+'（'+ids.map(a=>mapOf(a,o.object_id)?.attr_name||'未映射').join(' + ')+'）').join(' → ');
    }
    if(link && cur.objects.length) {
      const refs=cur.objects.map(o=>o.name+' v'+o.version_no);
      const skipped=cur.objects.flatMap(o=>attrNamesOf(o.object_id).filter(n=>!namedField(n) &&
        !cur.attrs.some(a=>mapOf(a,o.object_id)?.attr_name===n)));
      link.textContent += ' ｜ 来源 '+refs.join('、')+(skipped.length?' ｜ 未自动映射 '+skipped.join('、'):'');
    }
    const tot = $('tot');
    if (tot) tot.textContent = '已映射 ' + covered(cur) + ' / ' + cur.attrs.length + ' 个属性';
    const bottom = $('bottom');
    if (!bottom) return;
    const o = detailData ? detailData.object : {};
    const bp = !!(o.based_on_published || cur.based_on_published);
    const pub = o.published_version_no || cur.published_version_no;
    const latest = o.latest_version_no || cur.latest_version_no || cur.draft_version_no || pub || 1;
    let note;
    if (cur.status === 'disabled') {
      note = editing ? '保存生成新草稿，重新发布后生效' : '已停用，可编辑为新草稿';
    } else if (cur.status === 'published') {
      note = '启用中 · 只读，停用后可编辑';
    } else if (bp) {
      note = dirty
        ? '修改中：保存将生成新草稿 v' + (pub + 1) + '，已发布版本 v' + pub + ' 保持不变'
        : '已发布 v' + pub + ' 生效中；修改内容将保存为新草稿，已发布版本保持不变';
    } else {
      note = dirty ? '草稿未保存' : '草稿已保存';
    }
    let html = '<small>' + esc(note) + '</small><span class="push"></span>';
    if (editing) {
      html += '<button class="primary" onclick="save()">校验并保存草稿</button>';
    } else if(cur.status==='disabled'){
      html += '<button class="primary" onclick="editVersion()">编辑</button>';
    }
    if (cur.status === 'draft') html += '<button onclick="publish()">发布</button>';
    if (cur.status === 'published' && !editing) html += '<button onclick="disableObj()">停用</button>';
    bottom.innerHTML = html;
  }

  function update() {
    foot();
    const w = $('work');
    if (!w) return;
    if (detailTab === 1) { mappingView(); return; }
    if (detailTab === 0) { renderAttrs(w);
      if(editing && cur.objects.length){
       const sub=document.createElement('details')
       sub.className='visit9';sub.innerHTML='<summary>缺少来源属性？维护数据对象</summary>'
       for(let o of cur.objects){
        let b=document.createElement('button');b.textContent=o.name+' · v'+o.version_no;b.type='button'
        b.onclick=()=>visitObject9(false,o.object_id,async()=>{
         let next=await apiSource9(o.object_id)
         if(!next||next===o.version_no)return
         if(await BrainDialog.ask(o.name+' 已发布 v'+next+'，将当前业务对象草稿的来源升级并核对映射？')){
          await loadAll()
          const d=await fetch('/api/v2/objects/'+encodeURIComponent(o.object_id)).then(r=>r.json())
          if(d.working_version.version_no!==next)return BrainDialog.notice('存在未发布的更新，请先核对来源版本')
          const names=d.definition.attributes.map(a=>a.name)
          o.version_no=next
          for(let a of cur.attrs){
           a.mappings=a.mappings.filter(m=>m.object_id!==o.object_id||names.includes(m.attr_name))
           for(let m of a.mappings)if(m.object_id===o.object_id){m.object_version_no=next;if(m.source_ref)m.source_ref.object_version_no=next}
          }
          change();show(1)
         }
        })
        sub.append(b)
       }
       w.prepend(sub)
      }
      return; }
    if (detailTab === 2) { renderLineage(w); return; }
    if (detailTab === 3) { renderVersions(w); return; }
    if (detailTab === 4) { renderPreview(w); return; }
  }

  /* ---------- 属性页签 ---------- */
  function renderAttrs(w) {
    const cats = [...new Set(cur.attrs.map((a) => a.cat))];
    let html = '<div class="bar"><b>业务属性</b><small>身份标识用于唯一识别一条业务记录，可勾选多项组成联合标识。发布前至少选一项。</small>' +
      (editing ? '<button class="push" onclick="addAttr()">＋ 添加属性</button>' : '') + '</div>';
    if (cur.origin === 'ai_reverse') html += '<p class="sub">AI 反向创建由策略共建发起，本阶段未接入；当前仅展示人工维护的草稿。</p>';
    cats.forEach((c) => {
      html += '<details open><summary><b>' + esc(c) + '</b>（' + cur.attrs.filter((a) => a.cat === c).length + ' 个属性）</summary>' +
        '<div class="table"><table><tr><th>属性</th><th>身份标识</th><th>适用范围</th><th>显示</th><th>来源</th></tr>' +
        cur.attrs.map((a, i) => a.cat !== c ? '' :
          '<tr><td>' + esc(a.name) + '</td>' +
          '<td>' + (editing ? '<input type="checkbox" data-key="' + i + '" ' + (a.key ? 'checked' : '') + '>' : a.key ? '是' : '否') + '</td>' +
          '<td>' + (editing ? '<input aria-label="范围" data-scope="' + i + '" value="' + esc(a.scope) + '">' + scopeHint(a, i) : esc(a.scope)) + '</td>' +
          '<td>' + (editing ? '<input type="checkbox" data-show="' + i + '" ' + (a.show ? 'checked' : '') + '>' : a.show ? '是' : '否') + '</td>' +
          '<td><button class="link" onclick="focusOn(' + i + ')">' + (num(a) ? num(a) + ' 个来源' : '未映射') + '</button></td></tr>')
          .join('') + '</table></div></details>';
    });
    w.innerHTML = html;
    if(cur.id&&cur.published_version_no&&!editing&&!cur.draft_version_no){
      const box=document.createElement('details')
      box.innerHTML='<summary>图谱来源偏好 · 本机原型</summary><p>按属性适用范围保存。只展示偏好，不合并身份，也不会替换正式计算依据。</p>'
      for(const a of cur.attrs){
        if(!a.mappings.length)continue
        const k='kg10:pref:'+JSON.stringify([cur.id,cur.published_version_no,a.name]),p=JSON.parse(localStorage.getItem(k)||'{}')
        const row=document.createElement('div')
        row.className='bar';row.innerHTML='<b>'+esc(a.name)+'</b>　'+esc(a.scope)+'　查看时优先显示 <select><option value="">不指定</option></select><label><input type="checkbox"> 同时用于计算</label>'
        const s=row.querySelector('select'),c=row.querySelector('input')
        for(let m of a.mappings)s.add(new Option(nameOf(m.object_id)+' · '+m.attr_name,m.object_id+'@'+m.object_version_no))
        s.value=p.pick||'';c.disabled=!s.value;c.checked=!!s.value&&!!p.calc
        function save(){localStorage.setItem(k,JSON.stringify({pick:s.value,display:s.selectedOptions[0].text,scope:a.scope,calc:c.checked}))}
        s.onchange=()=>{c.disabled=!s.value;c.checked=false;save()};c.onchange=save;box.append(row)
      }
      w.prepend(box)
    }
    w.querySelectorAll('[data-key]').forEach((el) => el.onchange = () => { cur.attrs[+el.dataset.key].key = el.checked; change(); foot(); });
    w.querySelectorAll('[data-scope]').forEach((el) => {
      const apply = () => {
        const a = cur.attrs[+el.dataset.scope];
        a.scope = el.value; a.scope_manual = true; a.scope_mode = 'manual';
        change();
      };
      // input 时同步底部提示；change（失焦）时不再重建 #bottom，避免点击「保存草稿」时按钮被替换导致丢点击
      el.oninput = () => { apply(); foot(); };
      el.onchange = apply;
    });
    w.querySelectorAll('[data-scope-reset]').forEach((el) => el.onclick = () => {
      const a = cur.attrs[+el.dataset.scopeReset];
      a.scope_manual = false; a.scope_mode = 'auto'; recomputeAttrScope(a);
      change(); update();
    });
    w.querySelectorAll('[data-show]').forEach((el) => el.onchange = () => { cur.attrs[+el.dataset.show].show = el.checked; change(); foot(); });
  }

  function scopeHint(a, i) {
    if (a.scope_manual) {
      return '<small class="scope-hint" data-scope-hint="' + i + '">已人工指定；' +
        '<button type="button" data-scope-reset="' + i + '">恢复自动识别</button></small>';
    }
    const parts = (a.mappings || []).map((m) => {
      const r = m.scope_ref || {};
      return esc(r.label || '待确认') + '（' + esc(r.object_name || nameOf(m.object_id)) + ' v' + (r.object_version_no || '?') + '）';
    });
    const text = parts.length ? '自动：' + parts.join(' ／ ') : '自动：待确认（证据不足）';
    return '<small class="scope-hint" data-scope-hint="' + i + '">' + text + '</small>';
  }

  async function addAttr() {
    const n = await BrainDialog.input('属性名称'); if (!n) return;
    const name = n.trim();
    if (!name || cur.attrs.some((a) => a.name === name)) return;
    const cat = await BrainDialog.input('属性分组', '基本属性'); if (cat == null) return;
    cur.attrs.push({ aid: null, name, cat: cat || '基本属性', scope: '待确认', scope_manual: false, scope_mode: 'auto', key: false, show: true, mappings: [] });
    change(); update();
  }

  /* ---------- 映射与来源 ---------- */
  function focusOn(i) { resetGraph(); focusAttr = i; mode = 1; show(1); }
  function switchMode(j) { mode = j; search = ''; positions = {}; mappingView(); }
  function resetGraph() { selected = focusAttr = -1; positions = {}; scale = 1; expanded.clear(); search = ''; }

  function mappingView() {
    const logical = mode === 0;
    $('work').innerHTML =
      '<div class="bar"><div class="seg">' + ['关系图', '映射矩阵'].map((x, j) =>
        '<button class="' + ((mode === 2) === !!j ? 'sel' : '') + '" onclick="switchMode(' + (j ? 2 : (lastLevel || 0)) + ')">' + x + '</button>').join('') +
        '</div>' + (mode !== 2 ? '<label class="toggle"><input type="checkbox" role="switch" aria-label="属性级展开" ' + (mode === 1 ? 'checked' : '') + ' onchange="switchMode(this.checked?1:0)">属性级展开</label>' : '') +
        '<button onclick="manage()" ' + (!editing ? 'disabled' : '') + '>管理来源</button><span class="push"></span>' +
        (mode !== 2 ? '<button aria-label="缩小" onclick="zoom(-.1)">−</button><small id="percent"></small><button aria-label="放大" onclick="zoom(.1)">＋</button>' : '') +
        '<button onclick="resetGraph();mappingView()">还原</button><button onclick="toggleFull()">' + (full ? '退出全屏' : '全屏') + '</button></div>' +
      '<div class="bar" style="margin-top:10px"><select id="sel" aria-label="选择来源"><option value="-1">全部来源</option>' +
        cur.objects.map((o, i) => '<option value="' + i + '">' + esc(o.name) + '</option>').join('') + '</select>' +
        '<select id="fa" aria-label="聚焦属性"><option value="-1">全部属性</option>' +
        cur.attrs.map((a, i) => '<option value="' + i + '">' + esc(a.name) + '</option>').join('') + '</select>' +
        (mode === 2 ? '<input type="search" id="find" placeholder="搜索属性或来源">' : '') + '</div>' +
      '<div id="stats" class="sub"></div><div id="result"></div>';
    $('sel').value = selected; $('fa').value = focusAttr;
    $('sel').onchange = () => { selected = +$('sel').value; positions = {}; draw(); };
    $('fa').onchange = () => { focusAttr = +$('fa').value; positions = {}; draw(); };
    if ($('find')) { $('find').value = search; $('find').oninput = (e) => { search = e.target.value; draw(); }; }
    draw();
  }

  let lastLevel = 0;
  function zoom(n) { scale = Math.max(.45, Math.min(1.6, scale + n)); fit(); }
  function fit() {
    const st = $('stage'); if (!st) return;
    const s = Math.max(.54, Math.min(1, ($('board').clientWidth - 4) / 880, innerHeight * .61 / st.offsetHeight)) * scale;
    st.style.transform = 'scale(' + s + ')';
    $('holder').style.width = st.offsetWidth * s + 'px'; $('holder').style.height = st.offsetHeight * s + 'px';
    $('percent').textContent = Math.round(s * 100) + '%';
  }

  function draw() {
    const O = cur.objects, A = cur.attrs;
    const total = A.reduce((v, a) => v + num(a), 0);
    const att = A[focusAttr];
    const r = $('result');
    if (!r) return;
    const logical = mode === 0;

    if (mode === 2) {
      const filtered = A.map((a, j) => j).filter((j) => {
        const a = A[j];
        return (!att || j === focusAttr) && [a.name, a.cat, ...(a.mappings || []).map((m) => m.attr_name)].join(' ')
          .toLowerCase().indexOf(search.trim().toLowerCase()) >= 0;
      });
      $('stats').textContent = '显示 ' + filtered.length + ' / ' + A.length + ' 个属性 · ' + O.length + ' / ' + O.length + ' 个来源 · ' +
        (!editing ? '只读' : '选择单元格调整映射，空白表示未映射');
      r.innerHTML = '<div class="table"><table><tr><th>业务属性</th>' +
        O.map((o) => '<th>' + esc(o.name) + '</th>').join('') + '</tr>' +
        filtered.map((j) => {
          const a = A[j];
          return '<tr><td><b>' + esc(a.name) + '</b><br><small>' + esc(a.cat) + '</small></td>' +
            O.map((o) => {
              const m = mapOf(a, o.object_id);
              const opts = ['<option value="">—</option>'].concat(attrNamesOf(o.object_id).map((x) =>
                '<option ' + (m && m.attr_name === x ? 'selected' : '') + '>' + esc(x) + '</option>'));
              return '<td><select ' + (!editing ? 'disabled' : '') + ' class="' + (m ? 'filled' : '') +
                '" aria-label="' + esc(a.name + ' ' + o.name) + '" onchange="setMap(' + j + ',\'' + o.object_id + '\',this)">' + opts.join('') + '</select></td>';
            }).join('') + '</tr>';
        }).join('') + '</table></div>';
      renderScopeRefs(r);
      return;
    }

    lastLevel = mode;
    const edges = [];
    let y = 22, blocks = [];
    const ordered = A.slice().sort((a, b) => Number(b === att) - Number(a === att) || Number(b.key) - Number(a.key) ||
      Number(!!mapOf(b, O[selected] ? O[selected].object_id : '')) - Number(!!mapOf(a, O[selected] ? O[selected].object_id : '')));
    const visible = logical ? [] : ordered.slice(0, expanded.has(-1) ? Infinity : 6);

    O.forEach((o) => {
      const linked = A.filter((a) => mapOf(a, o.object_id) && (!att || a === att));
      if (logical && linked.length) edges.push({ o, attrs: [], n: linked.length });
      if (!logical) visible.forEach((a) => {
        const m = mapOf(a, o.object_id);
        if (m && (!att || focusAttr === A.indexOf(a))) edges.push({ o, attr: a, n: 1 });
      });
      const c = catalogObject(o.object_id);
      const head = '<div class="ghead" data-drag="' + blocks.length + '">' + sourceIcon(c) +
        '<div><b>' + esc(o.name) + '</b><small>' + attrNamesOf(o.object_id).length + ' 个属性 · ' +
        A.filter((a) => mapOf(a, o.object_id)).length + ' 条映射</small></div></div>';
      let content = head;
      if (logical) {
        content += '<button class="more" onclick="inspect(\'' + o.object_id + '\')">查看属性映射</button>';
      } else {
        const vf = [...new Set([...visible.map((a) => mapOf(a, o.object_id) && mapOf(a, o.object_id).attr_name).filter(Boolean), ...attrNamesOf(o.object_id)])];
        content += vf.map((f, h) => '<button id="p' + blocks.length + 'x' + h + '" class="' + (att && att.mappings.some((m) => m.object_id === o.object_id && m.attr_name === f) ? 'active' : '') +
          '" onclick="matrixFor(\'' + o.object_id + '\',this)"><span>' + esc(f) + '</span><span class="port">' +
          (A.some((a) => mapOf(a, o.object_id) && mapOf(a, o.object_id).attr_name === f) ? '●' : '') + '</span></button>').join('');
        const more = attrNamesOf(o.object_id).length - vf.length;
        content += more > 0 ? '<button class="more" onclick="expandNode(' + blocks.length + ')">··· 还有 ' + more + ' 个属性</button>' :
          expanded.has(blocks.length) ? '<button class="more" onclick="expandNode(' + blocks.length + ')">收起</button>' : '';
      }
      blocks.push({ i: o.object_id, x: 34, y, content, dim: att && !mapOf(att, o.object_id) });
      y += logical ? 133 : 128 + visible.length * 35;
    });

    const height = Math.max(390, y, logical ? 0 : visible.length * 35 + 175);
    blocks.push({ i: -1, x: 556, y: Math.max(20, (height - (logical ? 110 : visible.length * 35 + 106)) / 2),
      content: '<div class="ghead" data-drag="' + blocks.length + '">' + sourceIcon(null) +
        '<div><b>' + esc(cur.name) + '</b><small>业务对象 · ' + A.length + ' 个属性</small></div></div>' +
        (logical ? '<button class="more" onclick="switchMode(2)">查看属性映射</button>' :
          visible.map((a, j) => '<button id="a' + j + '" class="' + (j === focusAttr ? 'active' : '') +
            '" onclick="focusOn(' + j + ')"><span>' + esc(a.name) + '</span><span class="port">' + num(a) + ' 来源</span></button>').join('') +
          (A.length - visible.length > 0 ? '<button class="more" onclick="expandNode(-1)">··· 还有 ' + (A.length - visible.length) + ' 个属性</button>' : '')) });

    const n = edges.reduce((v, e) => v + e.n, 0);
    const scopeParts = {};
    A.forEach((a) => (a.mappings || []).forEach((m) => {
      const l = m.scope_ref && m.scope_ref.label;
      if (l) scopeParts[l] = (scopeParts[l] || 0) + 1;
    }));
    const scopeLine = Object.keys(scopeParts).length
      ? '　适用范围：' + Object.keys(scopeParts).map((k) => k + '×' + scopeParts[k]).join(' · ') : '';
    $('stats').innerHTML = (logical ? '当前 ' + edges.length + ' 条来源连线，汇总 ' : '当前展示 ') + n + ' / ' + total + ' 条属性映射' +
      (n < total ? '　<b>··· 其余 ' + (total - n) + ' 条未显示</b>' : '') + scopeLine +
      '　<button class="link smallbtn" onclick="resetGraph();switchMode(2)">查看完整矩阵</button>';

    r.innerHTML = '<div id="board"><div id="holder"><div id="stage" style="width:880px;height:' + height + 'px"><svg width="880" height="' + height + '"></svg>' +
      blocks.map((b) => '<div class="gnode ' + (b.i < 0 ? 'target' : '') + '" id="n' + b.i + '" style="left:' + (positions[b.i] ? positions[b.i].x : b.x) + 'px;top:' + (positions[b.i] ? positions[b.i].y : b.y) + 'px;opacity:' + (b.dim ? '.48' : '1') + '">' + b.content + '</div>').join('') +
      '</div></div></div><small>拖动标题移动节点 · 点击连线查看映射 · ' + (logical ? '打开属性级展开查看连接细节' : '点击右侧属性聚焦，点击左侧属性查看矩阵') + '</small>';
    _blocks = blocks; _edges = edges; _att = att; _logical = logical;
    wires();
    fit();
    bindGraphDrag(height);
  }

  function wires() {
    const dest = $('n-1'); if (!dest) return;
    const stage = $('stage').querySelector('svg');
    stage.innerHTML = '<defs><marker id="tip" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path fill="#5480da" d="M0 0L7 3.5L0 7Z"/></marker></defs>';
    const A = cur.attrs;
    _edges.forEach((e, index) => {
      const a = $('n' + e.o.object_id), b = dest; if (!a || !b) return;
      const rev = a.offsetLeft > b.offsetLeft;
      const x = a.offsetLeft + (rev ? 0 : 288), u = b.offsetLeft + (rev ? 288 : 0), mid = (x + u) / 2;
      const by = b.offsetTop + (_logical ? 48 + (index - (_edges.length - 1) / 2) * 17 : ($('a' + (e.attr ? A.indexOf(e.attr) : -1)) ? $('a' + A.indexOf(e.attr)).offsetTop + 18 : 48));
      const path = 'M' + x + ' ' + a.offsetTop + ' C' + mid + ' ' + a.offsetTop + ' ' + mid + ' ' + by + ' ' + u + ' ' + by;
      const label = _logical ? '<rect x="' + (mid - 35) + '" y="' + ((a.offsetTop + by) / 2 - 13) + '" width="70" height="26" rx="13" fill="#fff" stroke="#b9cef5"/><text x="' + mid + '" y="' + ((a.offsetTop + by) / 2 + 5) + '" text-anchor="middle" fill="#305cab" font-size="12">' + e.n + ' 条映射</text>' : '';
      stage.innerHTML += '<g onclick="matrixLink(\'' + e.o.object_id + '\',' + (e.attr ? A.indexOf(e.attr) : -1) + ')" style="cursor:pointer"><path class="wire" d="' + path + '"/><path pointer-events="none" d="' + path + '" fill="none" stroke="#5480da" opacity="' + (_logical || _att ? 1 : .68) + '" stroke-width="' + (_logical ? 2 : 1.6) + '" marker-end="url(#tip)"/>' + label + '</g>';
    });
  }

  function bindGraphDrag(height) {
    document.querySelectorAll('.ghead').forEach((el) => {
      el.onpointerdown = (e) => {
        if (e.button !== 0) return;
        const box = el.parentNode, bi = +el.dataset.drag, s = $('stage').getBoundingClientRect().width / 880;
        const x = box.offsetLeft, y = box.offsetTop, dx = e.clientX, dy = e.clientY, h = box.offsetHeight;
        let dragged = false;
        el.setPointerCapture(e.pointerId);
        el.onpointermove = (v) => {
          if (Math.hypot(v.clientX - dx, v.clientY - dy) < 4) return; dragged = true;
          const a = Math.max(0, Math.min(592, x + (v.clientX - dx) / s));
          const b = Math.max(0, Math.min(height - h, y + (v.clientY - dy) / s));
          box.style.left = a + 'px'; box.style.top = b + 'px';
          _blocks[bi].x = a; _blocks[bi].y = b; positions[_blocks[bi].i] = { x: a, y: b };
          wires();
        };
        el.onpointerup = () => {
          el.onpointermove = null;
          if (!dragged) { _blocks[bi].i < 0 ? switchMode(2) : inspect(_blocks[bi].i); }
        };
      };
    });
  }

  let _blocks = [], _edges = [], _att = null, _logical = false;

  function expandNode(i) { expanded.has(i) ? expanded.delete(i) : expanded.add(i); positions = {}; draw(); }
  function inspect(objectId) { resetGraph(); selected = cur.objects.findIndex((o) => o.object_id === objectId); switchMode(1); }
  function matrixLink(objectId, j) { selected = cur.objects.findIndex((o) => o.object_id === objectId); focusAttr = j; switchMode(2); }
  function matrixFor(objectId, b) {
    const f = b.firstChild.textContent; selected = cur.objects.findIndex((o) => o.object_id === objectId);
    focusAttr = -1; mode = 2; search = cur.attrs.some((a) => a.mappings.some((m) => m.object_id === objectId && m.attr_name === f)) ? f : '';
    mappingView();
  }
  function setMap(j, objectId, el) {
    const a = cur.attrs[j];
    if (el.value) {
      const ver = (cur.objects.find((o) => o.object_id === objectId) || {}).version_no;
      const m = mapOf(a, objectId);
      if (m) {
        m.attr_name = el.value;
        m.scope_ref = scopeRefFromCatalog(objectId, el.value, ver, nameOf(objectId));
        m.source_ref = { object_id: objectId, object_version_no: ver, attr_name: el.value };
      } else {
        a.mappings.push({ object_id: objectId, object_version_no: ver, attr_name: el.value,
          source_ref: { object_id: objectId, object_version_no: ver, attr_name: el.value },
          scope_manual: false, scope_ref: scopeRefFromCatalog(objectId, el.value, ver, nameOf(objectId)) });
      }
    } else {
      a.mappings = a.mappings.filter((m) => m.object_id !== objectId);
    }
    recomputeAttrScope(a);
    el.className = el.value ? 'filled' : ''; change(); foot();
  }

  /* ---------- 各来源适用范围与引用（矩阵模式 #scopeRefs） ---------- */
  function renderScopeRefs(box) {
    let host = box ? box.querySelector('#scopeRefs') : document.getElementById('scopeRefs');
    if (!host) {
      if (!box) return;
      box.insertAdjacentHTML('beforeend', '<div id="scopeRefs"></div>');
      host = box.querySelector('#scopeRefs');
    }
    const disabled = !editing;
    const rows = [];
    cur.attrs.forEach((a, j) => {
      (a.mappings || []).forEach((m) => {
        const r = m.scope_ref || {};
        const label = r.label || '通用';
        const statusTag = r.status === 'pending' ? '<span class="st-pending">待确认</span>' : '<span class="st-ok">已确认</span>';
        const selVal = m.scope_manual ? label : 'auto';
        const opts = ['<option value="auto">自动识别</option>',
          '<option value="通用"' + (selVal === '通用' ? ' selected' : '') + '>通用</option>',
          '<option value="工厂范围"' + (selVal === '工厂范围' ? ' selected' : '') + '>工厂范围</option>',
          '<option value="待确认"' + (selVal === '待确认' ? ' selected' : '') + '>待确认</option>'];
        rows.push('<tr data-source-ref="' + esc(m.object_id + ':' + m.object_version_no + ':' + m.attr_name) +
          '" data-scope-ref="' + esc((r.dimension || '') + ':' + (r.scope_attr || '')) + '">' +
          '<td><b>' + esc(a.name) + '</b></td>' +
          '<td>' + esc(r.object_name || nameOf(m.object_id)) + ' v' + (r.object_version_no || '?') + '</td>' +
          '<td>' + esc(m.attr_name) + '</td>' +
          '<td>' + esc(label) + ' ' + statusTag + '</td>' +
          '<td>' + esc(r.scope_attr || '—') + '</td>' +
          '<td>' + esc(r.grain || '—') + '</td>' +
          '<td>' + esc(basisLabel(r.basis)) + '</td>' +
          '<td><select data-scope-map="' + j + '|' + m.object_id + '" ' + (disabled ? 'disabled' : '') + '>' + opts.join('') + '</select></td></tr>');
      });
    });
    if (!rows.length) {
      host.innerHTML = '<h3 style="margin:14px 0 8px">各来源适用范围与引用（可逐来源人工指定）</h3><p class="sub">暂无已映射来源。</p>';
      return;
    }
    host.innerHTML = '<h3 style="margin:14px 0 8px">各来源适用范围与引用（可逐来源人工指定）</h3><div class="table"><table class="scope-ref-table">' +
      '<tr><th>业务属性</th><th>来源数据对象</th><th>来源属性</th><th>范围标签</th><th>范围属性</th><th>粒度</th><th>依据</th><th>人工指定</th></tr>' +
      rows.join('') + '</table></div>';
    host.querySelectorAll('[data-scope-map]').forEach((el) => el.onchange = () => changeScopeMap(el));
  }

  function changeScopeMap(el) {
    const parts = el.dataset.scopeMap.split('|');
    const a = cur.attrs[+parts[0]];
    const oid = parts[1];
    const m = mapOf(a, oid);
    if (!m) return;
    const ver = m.object_version_no || (cur.objects.find((o) => o.object_id === oid) || {}).version_no;
    const val = el.value;
    if (val === 'auto') {
      m.scope_manual = false;
      m.scope_ref = scopeRefFromCatalog(oid, m.attr_name, ver, nameOf(oid));
    } else {
      const c = catalogObject(oid);
      const hasFactoryAttr = !!(c && (c.attributes || []).some((x) => x.name === '工厂'));
      m.scope_manual = true;
      m.scope_ref = Object.assign(m.scope_ref || {}, {
        label: val, source: 'manual', basis: 'manual',
        status: val === '待确认' ? 'pending' : 'confirmed',
        dimension: val === '工厂范围' ? '工厂' : null,
        scope_attr: val === '工厂范围' ? (hasFactoryAttr ? '工厂' : null) : null
      });
    }
    recomputeAttrScope(a);
    change(); foot(); renderScopeRefs();
  }

  function manage() {
    const usable = catalog.objects || [];
    $('work').innerHTML = '<h2>选择数据对象</h2><p class="sub">勾选需保留的来源。解除关联仅移除本草稿中该来源的映射，属性定义保留。</p><div class="pair">' +
      usable.map((c) => {
        const on = cur.objects.some((o) => o.object_id === c.id);
        const reason = c.usable ? '' : '<span class="reason">' + esc(c.status_label || '未发布/已停用') + '，不可关联</span>';
        return '<label class="pick"><input type="checkbox" value="' + c.id + '" ' + (on ? 'checked' : '') + ' ' + (c.usable ? '' : 'disabled') + '>' +
          esc(c.name) + (c.version_no ? ' v'+esc(c.version_no) : '') + '　<small>' + (c.attr_count ?? c.attributes?.length ?? 0) + ' 字段</small> ' + reason + '</label>';
      }).join('') + '</div>' +
      '<label><input type="checkbox" id="match" checked>新增来源按同名属性预填映射</label>' +
      '<button onclick="mappingView()">取消</button> <button class="primary" id="apply">应用到草稿</button>';
    $('bottom').innerHTML = '';
    $('apply').onclick = () => {
      const ids = [...document.querySelectorAll('.pick input:checked')].map((e) => e.value);
      const prefill = $('match').checked;
      cur.attrs.forEach((a) => {
        a.mappings = a.mappings.filter((m) => ids.includes(m.object_id));
        if (prefill) {
          ids.forEach((oid) => {
            if (!mapOf(a, oid)) {
              const cand = attrNamesOf(oid).find((x) => namedField(x) && (x === a.name || NAMES[x] === a.name));
              if (cand) {
                const ver = (cur.objects.find((o) => o.object_id === oid) || {}).version_no || (catalogObject(oid) || {}).version_no;
                a.mappings.push({ object_id: oid, object_version_no: ver, attr_name: cand,
                  source_ref: { object_id: oid, object_version_no: ver, attr_name: cand },
                  scope_manual: false, scope_ref: scopeRefFromCatalog(oid, cand, ver, nameOf(oid)) });
              }
            }
          });
        }
      });
      const kept=cur.objects.filter(o=>ids.includes(o.object_id));
      const added=catalog.objects.filter(c=>ids.includes(c.id) && !kept.some(o=>o.object_id===c.id));
      cur.objects=kept.concat(added.map(c=>({object_id:c.id,name:c.name,version_no:c.version_no})));
      cur.attrs.forEach((a) => recomputeAttrScope(a));
      change(); resetGraph(); mode = 0; update();
    };
  }

  /* ---------- 血缘 / 版本 / 预览 ---------- */
  function renderLineage(w) {
    const o = detailData ? detailData.object : {
      object_names: cur.objects.map((n) => n.name), latest_version_no: 1,
      lineage: { downstream: (cur.lineage && cur.lineage.downstream) || {} }
    };
    const ln = cur.lineage || (detailData && detailData.lineage) || {};
    const down = ln.downstream || {};
    w.innerHTML = path(o) + '<p class="sub">显示来源和下游模型引用，调整映射前请核对影响。</p>' +
      '<section class="box"><h3 style="margin:0 0 8px">下游引用</h3>' +
      '<p class="muted-list">' + esc(down.message || '未接业务模型/引用服务，无法判断下游引用。') + '</p></section>';
  }

  function renderVersions(w) {
    const versions = cur.versions || [];
    if (!versions.length) { w.innerHTML = '<p class="sub">暂无历史版本。</p>'; return; }
    w.innerHTML = versions.map((v) =>
      '<details><summary>v' + v.version_no + '　' + esc(v.state_label || v.state) + ' · ' + (v.mapped_attr_count || 0) + ' 个属性已映射</summary>' +
      '<p class="muted-list">发布时间：' + esc(v.published_at || '—') + '</p>' +
      '<button class="link" onclick="replayVersion(' + v.version_no + ')">回放该版本定义</button><div id="replay' + v.version_no + '"></div></details>').join('');
  }

  async function replayVersion(n) {
    const box = $('replay' + n); if (!box) return;
    try {
      const d = await api('/objects/' + encodeURIComponent(cur.id) + '/versions/' + n);
      const def = d.definition || {};
      box.innerHTML = (def.attrs || []).map((a) =>
        '<p>' + esc(a.name) + '　' + (a.mappings || []).map((m) => esc(m.attr_name)).join('、') + '</p>').join('') || '<p class="muted-list">无属性映射。</p>';
    } catch (e) { box.innerHTML = '<p class="muted-list">回放失败：' + esc(e.message) + '</p>'; }
  }

  function renderPreview(w) {
    const pv = cur.preview || detailData?.preview || null;
    if (!pv || !(pv.sources || []).length) {
      w.innerHTML = '<small>SAP 按完整关联关系一次取样，校验业务对象整体身份。</small><p class="sub">点击上方“查看实例”临时取样。</p>';
      return;
    }
    let html = '<small>下方仅展示映射说明。点击“查看实例”按当前关联关系校验业务对象。</small>';
    pv.sources.forEach((s) => {
      html += '<div class="box"><b>' + esc(s.name) + '</b><div class="table"><table><tr><th>属性</th><th>来源属性</th><th>来源样例</th></tr>' +
        (s.rows || []).map((r) => '<tr><td>' + esc(r.attr_name) + '</td><td>' + esc(r.source_attr) + '</td><td>' + esc((r.values || []).slice(0, 8).join('、')) + '</td></tr>').join('') +
        '</table></div></div>';
    });
    if (pv.note) html += '<p class="muted-list">' + esc(pv.note) + '</p>';
    w.innerHTML = html;
  }

  /* ---------- 保存 / 发布 / 停用 ---------- */
  function assembleDefinition() {
    return {
      name: cur.name.trim(),
      group_id: cur.groupId || null,
      origin: cur.origin,
      description: cur.description || '',
      objects: cur.objects.map((o) => ({ object_id: o.object_id, name: o.name, version_no: o.version_no })),
      attrs: cur.attrs.map((a) => {
        const out = {
          aid: a.aid || null, name: a.name, cat: a.cat, scope: a.scope,
          key: !!a.key, show: !!a.show
        };
        if (a.scope_manual) { out.scope_manual = true; out.scope_mode = 'manual'; }
        out.mappings = a.mappings.map((m) => {
          const mm = { object_id: m.object_id, object_version_no: m.object_version_no, attr_name: m.attr_name };
          if (m.scope_manual && m.scope_ref && m.scope_ref.label) {
            mm.scope_manual = true;
            mm.scope_ref = { label: m.scope_ref.label };
          }
          return mm;
        });
        return out;
      })
    };
  }

  function renderValidation(v) {
    if (!v) return '<p class="muted-list">暂无校验结果。</p>';
    let html = '<div class="vfeedback">';
    if(v.sample_check?.warning)html+='<p class="warn">⚠ '+esc(v.sample_check.warning)+'</p>';
    else if(v.sample_check?.passed)html+='<p>样本校验通过 · '+esc(v.sample_check.checked_at)+'</p>' +
      v.sample_check.notes.map(line=>'<small>'+esc(line)+'</small>').join('<br>');
    (v.checks || []).forEach((c) => {
      const lv = c.status || c.level || 'pass';
      html += '<div class="vcheck ' + lv + '"><span class="vico">' + (lv === 'pass' ? '✓' : lv === 'warn' ? '!' : '×') + '</span>' +
        '<div class="vbody"><div class="vtitle">' + esc(c.title || c.label || '') + '</div><div class="vmsg">' + esc(c.summary || c.message || '') + '</div></div></div>';
    });
    const fb = (v.feedback || []).filter((f) => f.level !== 'pass');
    if (fb.length) {
      html += '<details open><summary><span class="tag">反馈明细</span></summary>';
      fb.forEach((f) => {
        html += '<p><span class="tag ' + (f.level === 'block' ? '' : f.level === 'warn' ? 'warn' : 'blue') + '">' + esc(f.code || f.level) + '</span> ' +
          esc(f.title || '') + '：' + esc(f.message || '') + '</p>';
      });
      html += '</details>';
    }
    html += '</div>';
    return html;
  }

  function showProblem(html) {
    let box = $('problem');
    if (!box) {
      $('work').insertAdjacentHTML('beforeend', '<div id="problem" class="box"></div>');
      box = $('problem');
    }
    box.innerHTML = html;
    box.scrollIntoView({block:'center'});
  }

  function applyResult(res) {
    const obj = res.object;
    const index = objects.findIndex(o => o.id === obj.id);
    if (index < 0) objects.unshift(obj);
    else objects[index] = obj;
    paint();
    displayDetail(res, detailTab);
  }

  let saving = false;
  function duplicate(name,id){
    const key=name.trim().toLowerCase();
    return objects.some(o=>o.id!==id && o.name.trim().toLowerCase()===key);
  }
  async function save() {
    if(!editing || cur.status==='published')return;
    if(duplicate(cur.name,detailId)){
      showProblem('<div class="check">业务对象名称已存在，请更换名称。</div>');
      $('bizName')?.focus();return false;
    }
    if (!cur.name.trim()) { showProblem('<div class="check">对象名称必填。</div>'); return; }
    if (saving) return;
    saving = true;
    if($('bizName'))$('bizName').disabled=true;
    const def = assembleDefinition();
    const bottom = $('bottom');
    bottom.querySelectorAll('button').forEach(b => b.disabled = true);
    bottom.querySelector('small').textContent = '正在校验并保存…';
    $('work').inert = true;
    try {
      const res = detailId
        ? await api('/objects/' + encodeURIComponent(detailId), {method:'PUT', body:def})
        : await api('/objects', {method:'POST', body:def});
      applyResult(res);
      showNotice('已保存草稿「' + res.object.name + '」' + (res.validation?.sample_check?.warning ? ' · ⚠ '+res.validation.sample_check.warning : ''));
      return true;
    } catch (e) {
      foot();
      showProblem(e.details?.validation ? renderValidation(e.details.validation) :
        '<div class="check">' + esc(e.message || '保存失败，请重试。') + '</div>');
      return false;
    } finally {
      saving = false;
      if($('bizName'))$('bizName').disabled=false;
      if ($('work')) $('work').inert = false;
    }
  }

  function actionDialog(title, content, label, submit) {
    const dlg = document.createElement('dialog');
    dlg.className = 'biz-action';
    dlg.setAttribute('aria-label', title);
    dlg.innerHTML = '<form><h2>' + esc(title) + '</h2>' + content +
      '<div role="alert"></div><div class="bar"><button type="button" class="push">取消</button>' +
      '<button type="submit" class="primary">' + esc(label) + '</button></div></form>';
    document.body.append(dlg);
    dlg.onclose = () => dlg.remove();
    dlg.querySelector('button').onclick = () => dlg.close();
    let busy = false;
    dlg.oncancel = e => { if (busy) e.preventDefault(); };
    dlg.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      dlg.querySelectorAll('button').forEach(b => b.disabled = true);
      try {
        await submit(dlg);
        dlg.close();
      } catch (err) {
        const msg = dlg.querySelector('[role=alert]');
        if (err.details?.validation) msg.innerHTML = renderValidation(err.details.validation);
        else msg.textContent = err.message || '操作失败，请重试。';
      } finally {
        busy = false;
        dlg.querySelectorAll('button').forEach(b => b.disabled = false);
      }
    };
    dlg.showModal();
  }

  async function publish() {
    if(cur.status!=='draft')return;
    if(duplicate(cur.name,detailId))return BrainDialog.notice('业务对象名称已存在，请更换名称。');
    if (saving) return;
    const keys = cur.attrs.filter(a => a.key).map(a => a.name);
    if (!keys.length) {
      show(0);
      $('bottom').querySelector('small').textContent = '请先勾选身份标识，可选择多个属性。';
      $('work').querySelector('[data-key]')?.focus();
      return;
    }
    const needsSave = dirty || !detailId;
    actionDialog('发布业务对象', '<p>对象名称　<b>' + esc(cur.name) + '</b></p>' +
      '<p>身份标识　' + esc(keys.join(' + ')) + '</p>' +
      '<p>数据对象　'+esc(cur.objects.map(o=>o.name+' v'+o.version_no).join('、'))+'</p><p>发布后请查看实例核对映射。对象之间的关联键和基数在业务模型中维护。</p>' +
      '<p>已映射 ' + covered(cur) + ' / ' + cur.attrs.length + ' 个属性。</p>' +
      (covered(cur) < cur.attrs.length ? '<p>未映射的属性仅用于定义。</p>' : ''),
      needsSave ? '保存并发布' : '确认发布', async () => {
        const {validation} = await api('/objects/validate', {method:'POST', body:{definition:assembleDefinition(), for_publish:true}});
        if (!validation.ok) throw {details:{validation}};
        if (needsSave && (dirty || !detailId) && !await save()) throw Error('草稿保存失败，请取消后查看校验结果。');
        const res = await api('/objects/' + encodeURIComponent(detailId) + '/publish', {method:'POST'});
        applyResult(res);
        showNotice('已发布「' + cur.name + '」' + (res.validation?.sample_check?.warning ? ' · ⚠ '+res.validation.sample_check.warning : ''));
      });
  }

  async function editVersion() {
    if(cur.status!=='disabled')return;
    try {
      editing=true;show(detailTab);
    } catch (e) {
      if (e.details && e.details.validation) { showProblem('<div class="check">保存未通过：</div>' + renderValidation(e.details.validation)); }
      else showAlert(e);
    }
  }

  async function disableObj() {
    if (!await BrainDialog.ask('确认停用「' + cur.name + '」？停用后可编辑，历史版本保留。')) return;
    try {
      const res = await api('/objects/' + encodeURIComponent(detailId) + '/disable', { method: 'POST' });
      applyResult(res);
      showNotice('已停用「' + cur.name + '」');
    } catch (e) { showAlert(e); }
  }

  /* ---------- 新建面板 ---------- */
  function createObj(prefill) {
    prefill = prefill || {};
    panel('新建业务对象',
      '<form id="create"><label>对象名称<input id="nm" value="' + esc(prefill.name || '') + '" required maxlength="45" placeholder="例如 物料"></label>' +
      '<label>分组<select id="gp">' + groups.map((g) => '<option value="' + g.id + '"' + (g.id === groupFilter ? ' selected' : '') + '>' + esc(g.name) + '</option>').join('') + '</select></label>' +
      '<h3>选择数据对象</h3><small>沿用数据对象中的源表关联。按主数据对象的唯一键预选身份标识，可在属性页调整。</small><div class="pair">' +
      catalog.objects.map((c) => {
        const on = (prefill.object_ids || []).includes(c.id);
        const reason = c.usable ? '' : '<span class="reason">' + esc(c.status_label || '未发布/已停用') + '，不可关联</span>';
        return '<label class="pick"><input type="checkbox" value="' + c.id + '" ' + (on ? 'checked' : '') + ' ' + (c.usable ? '' : 'disabled') + '>' +
          esc(c.name) + '　<small>' + (c.attr_count || 0) + ' 字段</small> ' + reason + '</label>';
      }).join('') + '</div><label id="primaryLabel" hidden>主数据对象<select id="primaryObject"></select></label><button class="primary">生成草稿预览</button></form>');
    const primary=$('primaryObject');
    function refreshPrimary(){
      const previous=primary.value;
      const choices=[...$('create').querySelectorAll('.pick input:checked')];
      primary.replaceChildren(...choices.map(x=>new Option(catalogObject(x.value).name,x.value)));
      if(choices.some(x=>x.value===previous))primary.value=previous;
      $('primaryLabel').hidden=choices.length<2;
    }
    $('create').querySelectorAll('.pick input').forEach(x=>x.addEventListener('change',refreshPrimary));
    refreshPrimary();
    $('create').onsubmit = (e) => {
      e.preventDefault();
      const name = $('nm').value.trim(); if (!name) return;
      if(duplicate(name,null)){
        const input=$('nm');
        input.setCustomValidity('业务对象名称已存在，请更换名称。');
        input.oninput=()=>input.setCustomValidity('');
        input.reportValidity();return;
      }
      const groupId = $('gp').value;
      const ids = [...document.querySelectorAll('.pick input:checked')].map((x) => x.value);
      const objects = catalog.objects.filter((c) => ids.includes(c.id)).map((c) => ({ object_id: c.id, name: c.name, version_no: c.version_no }));
      objects.sort((a,b)=>Number(b.object_id===primary.value)-Number(a.object_id===primary.value));
      const attrs = [];
      objects.forEach((o) => {
        attrNamesOf(o.object_id).filter(namedField).forEach((fn) => {
          const exist = attrs.find((a) => a.name === fn || NAMES[fn] === a.name);
          if (!exist) attrs.push({ aid: null, name: NAMES[fn] || fn, cat: '基本属性', scope: '待确认',
            scope_manual: false, scope_mode: 'auto', key: false, show: true, mappings: [] });
          const a = attrs.find((x) => x.name === (NAMES[fn] || fn));
          if (a && !a.mappings.some((m) => m.object_id === o.object_id)) {
            a.mappings.push({ object_id: o.object_id, object_version_no: o.version_no, attr_name: fn,
              source_ref: { object_id: o.object_id, object_version_no: o.version_no, attr_name: fn },
              scope_manual: false, scope_ref: scopeRefFromCatalog(o.object_id, fn, o.version_no, o.name) });
          }
        });
      });
      const main=objects[0]?.object_id;
      const keys=(catalogObject(main)?.attributes||[]).filter(f=>f.unique_key);
      const suggested=keys.map(f=>attrs.find(a=>mapOf(a,main)?.attr_name===f.name));
      const complete=keys.length && new Set(suggested).size===keys.length &&
        suggested.every(a=>a && objects.every(o=>mapOf(a,o.object_id)));
      if(complete)suggested.forEach(a=>a.key=true);
      attrs.forEach(recomputeAttrScope);
      cur = { id: null, name, groupId, origin: prefill.origin || 'manual', description: '', objects, attrs,
        status: 'draft', based_on_published: false, published_version_no: null, draft_version_no: 1, latest_version_no: 1,
        versions: [], validation: null, preview: null, lineage: null };
      detailId = null; detailData = null; dirty = true; editing = true; resetGraph(); mode = 0;
      show(objects.length ? 1 : 0);
      if(objects.length && !complete)showNotice('主数据对象缺少完整唯一键或跨对象映射，请在属性页手动指定身份标识。');
    };
  }

  function newGroup() {
    actionDialog('新建业务对象分组',
      '<label>分组名称<input name="groupName" required autofocus maxlength="18" placeholder="请输入分组名称"></label>',
      '保存', async dlg => {
        const name = dlg.querySelector('input').value.trim();
        if (!name) throw Error('请填写分组名称。');
        const res = await api('/groups', {method:'POST', body:{name}});
        groups.push(res.group);
        paint();
        showNotice('已创建分组「' + name + '」');
      });
  }

  /* ---------- 助手 ---------- */
  function renderHomeAssistant() {
    if (homeAI) return;
    $('messages').innerHTML = '<p>未接入大模型：仅按当前目录的真实对象名称、属性或来源筛选。</p>' +
      '<button onclick="filters.query=&#39;&#39;;filters.state=&#39;&#39;;filters.way=&#39;&#39;;if($(&#39;query&#39;))$(&#39;query&#39;).value=&#39;&#39;;if($(&#39;state&#39;))$(&#39;state&#39;).value=&#39;&#39;;if($(&#39;way&#39;))$(&#39;way&#39;).value=&#39;&#39;;paint()">查看当前目录</button>' +
      '<button onclick="send(this.textContent)">只看 AI 反向创建</button>';
  }

  function pushMsg(text, cls) {
    const m = $('messages'); const p = document.createElement('p');
    if (cls) p.className = cls; p.textContent = text; m.append(p); m.scrollTop = m.scrollHeight;
  }

  async function send(q) {
    q = (q || '').trim(); if (!q) return;
    pushMsg(q, 'me'); $('say').value = '';
    const scope = homeAI ? 'draft' : 'home';
    const context = scope === 'draft' && cur ? { definition: assembleDefinition() } : {};
    let res;
    try {
      res = await api('/assistant/ask', { method: 'POST', body: { scope, query: q, context } });
    } catch (e) { pushMsg('助手暂时不可用：' + (e.message || '网络失败')); return; }
    pushMsg(res.reply + '\n（' + (res.note || '本地规则 · 未接模型') + '）', '');
    (res.suggestions || []).forEach((sg) => {
      const b = document.createElement('button');
      b.textContent = sg.label || ({ open_object: '打开对象', create_draft: '查看草稿建议', open_create: '新建对象', none: '无建议' }[sg.kind] || '');
      b.onclick = () => applySuggestion(sg);
      $('messages').appendChild(b);
    });
  }

  function applySuggestion(sg) {
    if (sg.kind === 'open_object' && sg.object_id) openDetail(sg.object_id);
    else if (sg.kind === 'create_draft') createObj(sg.prefill || {});
    else if (sg.kind === 'open_create') createObj({});
  }

  /* ---------- 助手悬浮 / 拖动 ---------- */
  const orb = $('orb'), chat = $('chat'), drawer = $('drawer');
  const clamp = (v, l, h) => Math.max(l, Math.min(v, h));
  let cw = 398, ch = 420, moved = false;

  function place(el, x, y) {
    Object.assign(el.style, { left: clamp(x, 8, innerWidth - el.offsetWidth - 8) + 'px', top: clamp(y, 8, innerHeight - el.offsetHeight - 8) + 'px', bottom: 'auto', right: 'auto' });
  }
  function size() { chat.style.width = Math.min(cw, innerWidth - 16) + 'px'; chat.style.height = Math.min(ch, innerHeight - 16) + 'px'; }
  function openChat() {
    chat.hidden = false; size();
    const r = orb.getBoundingClientRect();
    place(chat, r.left > innerWidth / 2 ? r.right - chat.offsetWidth : r.left, r.top > innerHeight / 2 ? r.top - chat.offsetHeight - 10 : r.bottom + 10);
    orb.setAttribute('aria-expanded', 'true'); $('say').focus({ preventScroll: true });
  }
  function closeChat() { chat.hidden = true; orb.setAttribute('aria-expanded', 'false'); orb.focus({ preventScroll: true }); }

  function drag(handle, el, resize) {
    handle.onpointerdown = (e) => {
      if (e.button !== 0 || e.target.closest('#grip button')) return;
      let a = e.clientX, b = e.clientY, r = el.getBoundingClientRect(); moved = false;
      handle.setPointerCapture(e.pointerId);
      handle.onpointermove = (v) => {
        const dx = v.clientX - a, dy = v.clientY - b;
        if (!moved && Math.hypot(dx, dy) < 5) return; moved = true;
        if (resize) { cw = clamp(r.width + dx, 300, innerWidth - 16); ch = clamp(r.height + dy, 235, innerHeight - 16); size(); place(el, r.left, r.top); }
        else { place(el, r.left + dx, r.top + dy); if (el === orb && !chat.hidden) closeChat(); }
      };
      handle.onlostpointercapture = () => { handle.onpointermove = null; };
    };
  }
  drag(orb, orb); drag($('grip'), chat); drag($('resize'), chat, true);
  orb.onclick = (e) => { if (moved && e.detail) { moved = false; return; } chat.hidden ? openChat() : closeChat(); };
  window.onresize = () => { place(orb, orb.offsetLeft, orb.offsetTop); if (!chat.hidden) { size(); place(chat, chat.offsetLeft, chat.offsetTop); } };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !drawer.open && !chat.hidden) closeChat(); });

  /* ---------- 事件绑定 ---------- */
  function change() { if(editing)dirty = true; }

  $('retryBtn').onclick = loadAll;
  $('newObjBtn').onclick = () => createObj({});
  $('clearFilters').onclick = resetFilters;
  ['query', 'state', 'way', 'src'].forEach((id) => {
    $(id).oninput = () => { filters[id] = $(id).value; paint(); };
    $(id).onchange = () => { filters[id] = $(id).value; paint(); };
  });
  $('talk').onsubmit = (e) => { e.preventDefault(); send($('say').value); };
  $('drawerClose').onclick = quit;
  drawer.oncancel = (e) => { e.preventDefault(); if (!chat.hidden) closeChat(); else quit(); };

  /* ---------- 初始化 ---------- */
  Object.assign(window, {
    scope, setView, openDetail, createObj, newGroup, show, addAttr, focusOn, switchMode,
    manage, zoom, resetGraph, mappingView, toggleFull, inspect, expandNode, matrixLink,
    matrixFor, setMap, save, publish, editVersion, disableObj, replayVersion, send, change, foot
  });
  S.renderHeader($('siteHeader'), ['业务建模', '业务对象管理']);
  renderHomeAssistant();
  async function apiSource9(id){let r=await fetch('/api/v2/objects/'+encodeURIComponent(id));if(!r.ok)throw Error('来源读取失败');return (await r.json()).object.published_version_no}
  const target9=new URLSearchParams(location.search).get('maintain')
  window.changed9=()=>dirty
  if(target9&&window!==top)document.body.classList.add('embedded9')
  loadAll().then(async()=>{
    if(!target9)return
    const version=new URLSearchParams(location.search).get('knowledgeVersion')
    if(!version||!/^\d+$/.test(version))return openDetail(target9,0)
    await openDetail(target9,3)
    const box=$('replay'+version)
    if(box){box.closest('details').open=true;await replayVersion(version)}
    else BrainDialog.notice('未找到锁定版本，请在知识库核对引用。')
  })


  /* 测试钩子 */
  window.__openDetail = openDetail;
  window.__bizReload = loadAll;
  window.__getCur = () => cur;
  window.__getDetailData = () => detailData;
  window.__bizObjects = () => objects;
  window.__getDirty = () => dirty;
})();
