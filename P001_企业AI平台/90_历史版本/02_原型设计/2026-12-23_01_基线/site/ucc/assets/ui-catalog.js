/* 统一能力中心 · 三菜单交互原型 v1.1 · 能力管理（默认首页）
 * 卡片式目录 + 详情五页签（基本信息 / 契约与映射 / 实现与路由 / 引用与影响 / 版本与记录）。
 * 测试为详情内独立常驻操作；待确认放在筛选中；关系优先用图，字段多时按需展开。
 */
(function () {
  'use strict';
  const U = window.UCCP;
  const ui = U.ui;
  const esc = U.esc;
  const TABS = [
    { id: 'basic', name: '基本信息' },
    { id: 'contract', name: '契约与映射' },
    { id: 'impl', name: '实现与路由' },
    { id: 'refs', name: '引用与影响' },
    { id: 'versions', name: '版本与记录' }
  ];
  const A = U.actions;

  /* ================= 列表 ================= */
  function filterBar() {
    const f = ui.V.catalog;
    return '<div class="filters">' +
      '<label class="field" style="min-width:200px"><span>搜索</span><input class="input" data-oninput="catalog-q" value="' + esc(f.q) + '" placeholder="名称 / 标识 / 来源引用"></label>' +
      '<label class="field"><span>类别</span><select class="select" data-onchange="catalog-set" data-key="kind">' +
      opt('', '全部', f.kind) + opt('standard', '标准能力', f.kind) + opt('concrete', '具体能力', f.kind) + '</select></label>' +
      '<label class="field"><span>类型</span><select class="select" data-onchange="catalog-set" data-key="type">' + opt('', '全部', f.type) + U.ENUM.types.map((t) => opt(t.v, t.label, f.type)).join('') + '</select></label>' +
      '<label class="field"><span>来源</span><select class="select" data-onchange="catalog-set" data-key="source">' + opt('', '全部', f.source) + U.ENUM.sources.map((t) => opt(t.v, t.label, f.source)).join('') + '</select></label>' +
      '<label class="field"><span>版本状态</span><select class="select" data-onchange="catalog-set" data-key="state">' + opt('', '全部', f.state) + U.ENUM.versionStates.map((t) => opt(t.v, t.label, f.state)).join('') + '</select></label>' +
      '<label class="inline" style="height:30px"><input type="checkbox" data-onchange="catalog-pending"' + (f.pending ? ' checked' : '') + '> 待确认（' + U.pendingCount() + '）</label>' +
      '<span style="flex:1"></span>' +
      '<button class="btn" data-act="catalog-new-standard">新建标准能力</button>' +
      '<button class="btn" data-act="catalog-openapi">OpenAPI 批量导入</button>' +
      '<button class="btn" data-act="catalog-discover">模拟发现事件</button>' +
      '<button class="btn primary" data-act="catalog-manual">手动登记</button>' +
      '</div>';
  }
  function opt(v, label, cur) { return '<option value="' + esc(v) + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + esc(label) + '</option>'; }

  function listItems() {
    const items = U.catalogItems(ui.V.catalog);
    if (!items.length) {
      return '<div class="empty"><div>当前筛选条件下没有能力。</div><div class="small" style="margin-top:6px">空库不会自动填充演示数据；可手动登记、导入 OpenAPI，或在顶部显式加载演示数据（模拟）。</div></div>';
    }
    return '<div class="grid">' + items.map(function (it) {
      if (it.kind === 'standard') return standardCard(it.raw);
      return capCard(it.raw);
    }).join('') + '</div>';
  }
  function standardCard(s) {
    const impls = U.state.capabilities.filter((c) => c.standardId === s.id);
    const rules = U.rulesOf(s.id);
    return '<div class="card clickable" data-act="catalog-open" data-kind="standard" data-id="' + s.id + '">' +
      '<div class="row tight"><h3>' + esc(s.name) + '</h3><span class="badge b-teal">标准能力</span><span class="badge b-gray">契约 ' + esc(s.contractVersion) + '</span>' + ui.effectBadge(s.effect) + '</div>' +
      '<div class="small muted" style="margin:4px 0 6px">' + esc(s.semantics || '—') + '</div>' +
      '<div class="row tight small"><span class="badge b-blue">候选实现 ' + impls.length + '</span><span class="badge b-gray">路由规则 ' + rules.length + '</span><span class="badge b-gray">规则版本 ' + U.stdRuleVersion(s) + '</span></div>' +
      '<div class="small muted" style="margin-top:6px">范围：' + esc(s.dataScope || '—') + '<br>口径：' + esc(s.caliber || '—') + '</div></div>';
  }
  function capCard(c) {
    const v = U.currentVer(c);
    const sum = U.instanceSummary(c);
    const pend = U.isPendingConfirm(c);
    const abn = sum.details.filter((d) => d.state !== 'normal');
    return '<div class="card clickable" data-act="catalog-open" data-kind="concrete" data-id="' + c.id + '">' +
      '<div class="row tight"><h3>' + esc(c.name) + '</h3>' + (v ? ui.stateBadge(v.state) : '') + ui.admissionBadge(c.admission.status) + '</div>' +
      '<div class="row tight small" style="margin:4px 0">' +
      '<span class="badge b-gray">' + esc(U.label('types', c.type)) + '</span>' +
      '<span class="badge b-gray">' + esc(U.label('sources', c.source)) + '</span>' +
      '<span class="badge ' + (c.origin === 'external' ? 'b-amber' : 'b-gray') + '">' + esc(U.label('origins', c.origin)) + '</span>' +
      ui.effectBadge(c.effect) +
      (c.simulatedEvent ? '<span class="badge b-amber">模拟事件</span>' : '') + '</div>' +
      '<div class="small"><b>版本状态</b>：' + (v ? esc(v.version) + ' · ' + esc(U.label('versionStates', v.state)) : '—') + '</div>' +
      '<div class="small" style="margin-top:2px"><b>实例概况</b>：共 ' + sum.total + ' · 正常 ' + sum.normal + ' · 异常 ' + sum.abnormal + ' · 停用 ' + sum.disabled + '</div>' +
      (abn.length ? '<div class="note err" style="margin-top:6px">' + abn.slice(0, 2).map((d) => esc(d.instanceName) + '：' + esc(d.reasons.join('；'))).join('<br>') + (abn.length > 2 ? '<br>… 另有 ' + (abn.length - 2) + ' 个异常实例' : '') + '<br><button class="btn small" data-act="catalog-open" data-kind="concrete" data-id="' + c.id + '" data-tab="impl">定位异常</button></div>' : '') +
      (pend ? '<div class="note warn" style="margin-top:6px"><b>待确认</b>：' + esc(U.pendingReasons(c).join('；')) + '</div>' : '') +
      '<div class="small muted" style="margin-top:6px">更新 ' + esc(U.fmtTime(c.updatedAt)) + '</div></div>';
  }

  U.views.catalog = function (root) {
    const v = ui.V;
    if (v.detail) { renderDetail(root); return; }
    root.innerHTML = filterBar() + '<div id="catalog-list">' + listItems() + '</div>';
  };
  function rerenderList() {
    const el = document.getElementById('catalog-list');
    if (el) el.innerHTML = listItems();
    const side = document.getElementById('side');
    if (side) { /* 侧栏计数随筛选不变，仅在数据变化时整体重绘 */ }
  }
  A['catalog-q'] = function (d, el) { ui.V.catalog.q = el.value; ui.saveView(); rerenderList(); };
  A['catalog-set'] = function (d, el) { ui.V.catalog[d.key] = el.value; ui.saveView(); rerenderList(); };
  A['catalog-pending'] = function (d, el) { ui.V.catalog.pending = el.checked; ui.saveView(); rerenderList(); };
  A['catalog-open'] = function (d) { ui.openDetail(d.kind, d.id, d.tab || 'basic'); };
  A['catalog-back'] = function () { ui.back(); };

  /* ================= 登记：手动 / 模拟发现 / OpenAPI ================= */
  A['catalog-manual'] = function () {
    const insts = U.state.instances;
    let h = '<div class="stack">' +
      '<div class="note">手动登记：保存为草稿，测试通过后人工发布；草稿不可正式使用。来源与内外属性由登记时选择，来源判定不区分角色可见性。</div>' +
      ui.field('能力名称', 'manual.name', { ph: '例如：SAP 华东库存查询' }) +
      '<div class="row">' + ui.field('类型', 'manual.type', { options: U.ENUM.types, def: 'api_tool' }) +
      ui.field('来源归属', 'manual.origin', { options: U.ENUM.origins, def: 'internal' }) +
      ui.field('副作用', 'manual.effect', { options: U.ENUM.effects, def: 'read' }) + '</div>' +
      '<div class="row">' + ui.field('挂接标准能力（可选）', 'manual.standardId', { options: [{ v: '', label: '不挂接（独立能力）' }].concat(U.state.standards.map((s) => ({ v: s.id, label: s.name + ' · 契约 ' + s.contractVersion }))) }) +
      ui.field('协议', 'manual.protocol', { def: 'HTTP' }) + ui.field('方法', 'manual.method', { def: 'GET' }) + '</div>' +
      ui.field('接口路径', 'manual.path', { ph: '/api/xxx' }) +
      '<div class="row">' + ui.field('数据范围', 'manual.dataScope', { ph: '例如：华东工厂可用库存' }) +
      ui.field('业务口径', 'manual.caliber', { ph: '例如：可用量＝现有量＋在途−预留' }) + '</div>' +
      '<div class="row">' + ui.field('幂等', 'manual.idempotent', { type: 'checkbox', text: '同参数重复调用只生效一次', def: true }) +
      ui.field('可逆', 'manual.reversible', { type: 'checkbox', text: '可撤销或可回滚', def: true }) +
      ui.field('需人工授权', 'manual.requiresHumanAuth', { type: 'checkbox', text: '执行前须人工授权' }) + '</div>' +
      '<div class="row">' + ui.field('支持取消', 'manual.supportsCancel', { type: 'checkbox', text: '支持取消已派发动作' }) +
      ui.field('支持回执查询', 'manual.supportsReceiptQuery', { type: 'checkbox', text: '可按操作号查询结果' }) +
      ui.field('超时（毫秒）', 'manual.timeoutMs', { type: 'number', def: '5000' }) + '</div>' +
      '<div class="note">实例与认证在详情「实现与路由」中绑定；绑定时解析并保存认证配置唯一标识。</div>' +
      '</div>';
    ui.openModal({
      title: '手动登记能力', wide: true, okText: '保存草稿', html: h,
      onOk: function (v) {
        if (!v.name || !v.name.trim()) { ui.toast('请填写能力名称', 'err'); return false; }
        const cap = U.createCapabilityManual({
          name: v.name.trim(), type: v.type, origin: v.origin, effect: v.effect, standardId: v.standardId || null,
          protocol: v.protocol, method: v.method, path: v.path, dataScope: v.dataScope, caliber: v.caliber,
          idempotent: v.idempotent, reversible: v.reversible, requiresHumanAuth: v.requiresHumanAuth,
          supportsCancel: v.supportsCancel, supportsReceiptQuery: v.supportsReceiptQuery, timeoutMs: v.timeoutMs
        });
        ui.clearUnsaved('manual');
        ui.toast('已保存草稿：' + cap.name, 'ok');
        ui.openDetail('concrete', cap.id, 'basic');
        return true;
      }
    });
  };

  A['catalog-discover'] = function () {
    let h = '<div class="stack">' +
      '<div class="note warn">以下为<b>隔离事件模拟</b>：仅在本原型内生成待确认/草稿记录，用于走查发现与准入规则，不连接任何真实系统；生成的能力会标注「模拟事件」。</div>' +
      ui.field('事件类型', 'disc.kind', { options: [
        { v: 'external', label: '外部发现：外部新接口默认待确认' },
        { v: 'internal', label: '内部发现：正式发布且满足准入才自动可用' },
        { v: 'inplace', label: '编排就地登记：仅生成草稿，只读同样须测试与人工确认' }
      ], def: 'external' }) +
      ui.field('能力名称', 'disc.name', { ph: '例如：外部库存查询 v2' }) +
      '<div class="row">' + ui.field('来源模块', 'disc.sourceModule', { ph: '例如：外部系统同步' }) +
      ui.field('来源引用', 'disc.sourceRef', { ph: '例如：ext-inventory/v2/stock' }) + '</div>' +
      '<div class="row">' + ui.field('副作用', 'disc.effect', { options: U.ENUM.effects, def: 'read' }) +
      ui.field('挂接标准能力（可选）', 'disc.standardId', { options: [{ v: '', label: '不挂接' }].concat(U.state.standards.map((s) => ({ v: s.id, label: s.name }))) }) +
      ui.field('实例（可选）', 'disc.instanceId', { options: [{ v: '', label: '不绑定实例' }].concat(U.state.instances.map((i) => ({ v: i.id, label: i.name + ' · ' + U.label('envs', i.env) }))) }) + '</div>' +
      '<div class="row">' + ui.field('数据范围', 'disc.dataScope') + ui.field('业务口径', 'disc.caliber') + '</div>' +
      '<div class="row">' + ui.field('内部来源是否已正式发布', 'disc.published', { type: 'checkbox', text: '已正式发布' }) +
      ui.field('内部来源是否满足准入', 'disc.admitted', { type: 'checkbox', text: '准入核对通过' }) + '</div>' +
      '<div class="row">' + ui.field('流程名称（就地登记）', 'disc.flowName') + ui.field('节点标识（就地登记）', 'disc.nodeId') +
      ui.field('就地登记的来源归属', 'disc.origin', { options: U.ENUM.origins, def: 'internal' }) + '</div>' +
      '</div>';
    ui.openModal({
      title: '模拟发现事件（隔离）', wide: true, okText: '生成记录', html: h,
      onOk: function (v) {
        if (!v.name || !v.name.trim()) { ui.toast('请填写能力名称', 'err'); return false; }
        const cap = U.simulateDiscovery(v.kind, {
          name: v.name.trim(), sourceModule: v.sourceModule, sourceRef: v.sourceRef, effect: v.effect, standardId: v.standardId || null,
          instanceId: v.instanceId || null, dataScope: v.dataScope, caliber: v.caliber, published: v.published, admitted: v.admitted,
          flowName: v.flowName, nodeId: v.nodeId, origin: v.origin
        });
        ui.clearUnsaved('disc');
        ui.toast('已生成模拟事件记录：' + cap.name + '（' + U.label('versionStates', cap.versions[0].state) + '）', 'ok');
        ui.openDetail('concrete', cap.id, 'basic');
        return true;
      }
    });
  };

  A['catalog-openapi'] = function () {
    let h = '<div class="stack">' +
      '<div class="note">OpenAPI 批量导入：解析名称与输入输出，预览勾选后<b>仅生成接口草稿</b>；不支持项会标注为需人工补齐。选择本地 JSON 文件实际解析。</div>' +
      '<label class="field"><span>选择 OpenAPI JSON 文件</span><input class="input" type="file" accept=".json,application/json" id="openapi-file"></label>' +
      '<div class="row">' + ui.field('来源归属', 'oapi.origin', { options: U.ENUM.origins, def: 'external' }) +
      ui.field('能力类型', 'oapi.type', { options: U.ENUM.types, def: 'api_tool' }) +
      ui.field('挂接标准能力（可选）', 'oapi.standardId', { options: [{ v: '', label: '不挂接' }].concat(U.state.standards.map((s) => ({ v: s.id, label: s.name }))) }) + '</div>' +
      '<div id="openapi-preview" class="stack"><div class="empty small">尚未选择文件</div></div></div>';
    ui.openModal({
      title: 'OpenAPI 批量导入', wide: true, okText: '生成草稿', html: h,
      onOk: function (v) {
        const parsed = U._lastParsed;
        if (!parsed || !parsed.ok) { ui.toast('请先选择并成功解析文件', 'err'); return false; }
        const keys = [];
        document.querySelectorAll('#openapi-preview input[type=checkbox][data-key]').forEach(function (el) { if (el.checked) keys.push(el.getAttribute('data-key')); });
        if (!keys.length) { ui.toast('请至少勾选一个接口', 'err'); return false; }
        const created = U.importOpenApiItems(parsed, keys, { origin: v.origin, type: v.type, standardId: v.standardId || null });
        U._lastParsed = null;
        ui.clearUnsaved('oapi');
        ui.toast('已生成 ' + created.length + ' 份接口草稿（未发布）', 'ok');
        ui.render({ top: true });
        return true;
      }
    });
    const input = document.getElementById('openapi-file');
    if (input) {
      input.addEventListener('change', function () {
        const f = input.files && input.files[0];
        const box = document.getElementById('openapi-preview');
        if (!f) { box.innerHTML = '<div class="empty small">尚未选择文件</div>'; return; }
        const reader = new FileReader();
        reader.onload = function () {
          const res = U.parseOpenApi(String(reader.result || ''));
          U._lastParsed = res.ok ? res : null;
          if (!res.ok) { box.innerHTML = '<div class="note err">解析失败：' + esc(res.error) + '</div>'; return; }
          box.innerHTML = '<div class="note ok">已解析：' + esc(res.title || '（无标题）') + ' · OpenAPI ' + esc(res.version) + ' · 共 ' + res.items.length + ' 个操作</div>' +
            '<div class="note">' + esc(res.scope) + '</div>' +
            '<div class="table-wrap"><table class="table"><thead><tr><th style="width:34px">选择</th><th>方法</th><th>路径</th><th>名称</th><th>输入</th><th>输出</th><th>副作用</th><th>待补齐</th></tr></thead><tbody>' +
            res.items.map(function (it) {
              const ins = (it.params || []).map((p) => p.name + (p.required ? '*' : '')).join(', ') + (it.requestSchema ? ' + body' : '');
              const outs = it.responseSchema ? 'schema' : '（无 schema）';
              return '<tr><td><input type="checkbox" data-key="' + esc(it.key) + '"></td><td class="mono">' + esc(it.method) + '</td><td class="mono">' + esc(it.path) + '</td><td>' + esc(it.summary || it.operationId || '—') + '</td><td class="small">' + esc(ins || '—') + '</td><td class="small">' + esc(outs) + '</td><td>' + ui.effectBadge(it.effect) + '</td><td class="small">' + (it.issues.length ? '<span class="badge b-amber">需人工补齐</span> ' + esc(it.issues.join('；')) : '<span class="badge b-green">解析完整</span>') + '</td></tr>';
            }).join('') + '</tbody></table></div>';
        };
        reader.onerror = function () { box.innerHTML = '<div class="note err">读取文件失败</div>'; };
        reader.readAsText(f, 'utf-8');
      });
    }
  };

  A['catalog-new-standard'] = function () {
    let h = '<div class="stack">' +
      '<div class="note">标准能力只维护契约、候选实现与显式路由；具体能力维护接口、实例、认证引用与映射，可独立存在。</div>' +
      ui.field('名称', 'std.name') + ui.field('语义说明', 'std.semantics', { type: 'textarea' }) +
      '<div class="row">' + ui.field('契约版本', 'std.contractVersion', { def: '1.0' }) +
      ui.field('副作用', 'std.effect', { options: U.ENUM.effects, def: 'read' }) + '</div>' +
      '<div class="row">' + ui.field('数据范围', 'std.dataScope') + ui.field('业务口径', 'std.caliber') + '</div>' +
      ui.field('必填输入字段（逗号分隔）', 'std.required', { ph: 'factory,material' }) +
      ui.field('输出字段（逗号分隔）', 'std.outputs', { ph: 'available,unit,asOf' }) + '</div>';
    ui.openModal({
      title: '新建标准能力', wide: true, okText: '保存', html: h,
      onOk: function (v) {
        if (!v.name || !v.name.trim()) { ui.toast('请填写名称', 'err'); return false; }
        const req = (v.required || '').split(',').map((s) => s.trim()).filter(Boolean);
        const outs = (v.outputs || '').split(',').map((s) => s.trim()).filter(Boolean);
        const props = {}; req.concat(outs).forEach((k) => { props[k] = { type: 'string' }; });
        const std = U.addStandard({
          name: v.name.trim(), semantics: v.semantics, contractVersion: v.contractVersion, effect: v.effect, dataScope: v.dataScope, caliber: v.caliber,
          inputSchema: { type: 'object', required: req, properties: props }, outputSchema: { type: 'object', properties: outs.reduce((o, k) => { o[k] = { type: 'string' }; return o; }, {}) }
        });
        ui.clearUnsaved('std');
        ui.toast('已创建标准能力：' + std.name, 'ok');
        ui.openDetail('standard', std.id, 'basic');
        return true;
      }
    });
  };

  /* ================= 详情 ================= */
  function renderDetail(root) {
    const d = ui.V.detail;
    const isStd = d.kind === 'standard';
    const obj = isStd ? U.std(d.id) : U.cap(d.id);
    if (!obj) {
      root.innerHTML = '<div class="empty">该对象不存在或已被清空。<br><button class="btn" data-act="catalog-back" style="margin-top:8px">返回目录</button></div>';
      return;
    }
    const tab = ui.V.tab || 'basic';
    let head = '<div class="row" style="margin-bottom:6px"><button class="btn small" data-act="catalog-back">← 返回目录</button>' +
      (ui.V.returnTo && ui.V.returnTo.menu === 'calls' ? '<button class="btn small" data-act="calls-return">← 返回调用记录</button>' : '') +
      '<span class="muted small">返回后保留筛选、位置与未保存输入</span></div>' +
      '<div class="card"><div class="row"><h3 style="font-size:15px">' + esc(obj.name) + '</h3>' +
      (isStd ? '<span class="badge b-teal">标准能力</span><span class="badge b-gray">契约 ' + esc(obj.contractVersion) + '</span>' + ui.effectBadge(obj.effect)
        : ui.stateBadge((U.currentVer(obj) || {}).state) + ui.admissionBadge(obj.admission.status) + ui.effectBadge(obj.effect) + '<span class="badge b-gray">' + esc(U.label('types', obj.type)) + '</span>') +
      '<span style="flex:1"></span>' +
      (isStd ? '' : '<button class="btn primary" data-act="test-open" data-cap="' + obj.id + '" data-ver="' + esc((U.currentVer(obj) || {}).version || '') + '">测试能力</button>') +
      '</div>' +
      '<div class="small muted" style="margin-top:4px">标识 <span class="mono">' + esc(obj.id) + '</span>' + (isStd ? '' : ' · 来源 ' + esc(U.label('sources', obj.source)) + '（' + esc(obj.sourceModule || '—') + '）') + '</div></div>';
    let tabs = '<div class="tabs">' + TABS.map((t) => '<button class="tab' + (tab === t.id ? ' active' : '') + '" data-act="catalog-tab" data-tab="' + t.id + '">' + esc(t.name) + '</button>').join('') + '</div>';
    let body = '';
    if (tab === 'basic') body = isStd ? stdBasic(obj) : capBasic(obj);
    else if (tab === 'contract') body = isStd ? stdContract(obj) : capContract(obj);
    else if (tab === 'impl') body = isStd ? stdImpl(obj) : capImpl(obj);
    else if (tab === 'refs') body = isStd ? stdRefs(obj) : capRefs(obj);
    else body = isStd ? stdVersions(obj) : capVersions(obj);
    root.innerHTML = head + tabs + body;
  }
  A['catalog-tab'] = function (d) { ui.setTab(d.tab); };

  ui.effectBadge = function (effect) {
    const map = { read: ['b-green', '只读'], internal_write: ['b-amber', '内部写入'], external_action: ['b-red', '外部动作'], unknown: ['b-red', '未知副作用'] };
    const m = map[effect] || ['b-gray', effect || '—'];
    return '<span class="badge ' + m[0] + '">' + esc(m[1]) + '</span>';
  };

  /* ---- 基本信息 ---- */
  function capBasic(c) {
    const v = U.currentVer(c);
    const pend = U.pendingReasons(c);
    let h = '<div class="stack">';
    if (pend.length) h += '<div class="note warn"><b>待确认</b>：' + esc(pend.join('；')) + '</div>';
    h += '<div class="card"><div class="kv">' +
      '<dt>名称</dt><dd>' + esc(c.name) + ' <button class="btn small" data-act="cap-rename" data-id="' + c.id + '">改名</button></dd>' +
      '<dt>类型</dt><dd>' + esc(U.label('types', c.type)) + '</dd>' +
      '<dt>来源</dt><dd>' + esc(U.label('sources', c.source)) + ' · ' + esc(U.label('origins', c.origin)) + (c.simulatedEvent ? ' <span class="badge b-amber">模拟事件</span>' : '') + '</dd>' +
      '<dt>来源模块</dt><dd>' + esc(c.sourceModule || '—') + '</dd>' +
      '<dt>来源引用</dt><dd class="mono">' + esc(c.sourceRef || '—') + '</dd>' +
      '<dt>发现时间</dt><dd>' + esc(U.fmtTime(c.discoveredAt)) + '</dd>' +
      '<dt>接口</dt><dd class="mono">' + esc((c.interface && c.interface.protocol) || '') + ' ' + esc((c.interface && c.interface.method) || '') + ' ' + esc((c.interface && c.interface.path) || '') + '</dd>' +
      '<dt>副作用</dt><dd>' + ui.effectBadge(c.effect) + '</dd>' +
      '<dt>幂等 / 可逆</dt><dd>' + (c.idempotent ? '幂等' : '非幂等') + ' / ' + (c.reversible ? '可逆' : '不可逆') + '</dd>' +
      '<dt>人工授权</dt><dd>' + (c.requiresHumanAuth ? '执行前须人工授权' : '不需要') + '</dd>' +
      '<dt>取消 / 回执</dt><dd>' + (c.supportsCancel ? '支持取消' : '不支持取消') + ' / ' + (c.supportsReceiptQuery ? '支持按操作号回查' : '不支持回执查询') + '</dd>' +
      '<dt>超时</dt><dd>' + esc(c.timeoutMs) + ' ms</dd>' +
      '<dt>数据范围</dt><dd>' + esc(c.dataScope || '—') + '</dd>' +
      '<dt>业务口径</dt><dd>' + esc(c.caliber || '—') + '</dd>' +
      '<dt>当前版本</dt><dd>' + (v ? esc(v.version) + ' ' + ui.stateBadge(v.state) : '—') + '</dd>' +
      '<dt>准入</dt><dd>' + ui.admissionBadge(c.admission.status) + ' ' + esc((c.admission.basis || []).join('；')) + (c.admission.decidedAt ? '<br><span class="muted small">判定于 ' + esc(U.fmtTime(c.admission.decidedAt)) + ' · ' + esc(c.admission.decidedBy || '') + '</span>' : '') + '</dd>' +
      '</div></div>';
    if (c.origin === 'external') {
      const ec = c.externalConfirm || {};
      h += '<div class="card"><h3>外部确认项</h3><div class="note">外部能力确认需明确实例归属、是否挂标准能力或独立、映射、降级策略、是否允许流程引用；契约或语义变化强制重新确认与复验。</div>' +
        '<div class="row" style="margin-top:8px">' +
        ui.field('实例归属', 'extconfirm.instanceOwner', { def: ec.instanceOwner || '' }) +
        ui.field('映射说明', 'extconfirm.mappingNote', { def: ec.mappingNote || '' }) +
        ui.field('降级策略', 'extconfirm.downgradePolicy', { def: ec.downgradePolicy || '' }) +
        ui.field('允许流程引用', 'extconfirm.allowFlowRef', { type: 'checkbox', text: '允许被流程引用', def: !!ec.allowFlowRef }) +
        '<button class="btn" data-act="cap-ext-confirm" data-id="' + c.id + '">保存确认项</button></div>' +
        '<div class="small muted" style="margin-top:6px">确认项完整：' + (c.externalConfirmed ? '是' : '否（未补齐前不能确认准入）') + '</div></div>';
    }
    h += '<div class="card"><h3>准入决定</h3><div class="row">' +
      '<button class="btn" data-act="cap-admit" data-id="' + c.id + '" data-decision="admit">确认通过</button>' +
      '<button class="btn danger" data-act="cap-admit" data-id="' + c.id + '" data-decision="reject">拒绝</button>' +
      '<span class="small muted">确认前需补齐数据范围、业务口径与实例绑定；外部能力还需补齐外部确认项。</span></div></div>';
    h += '</div>';
    return h;
  }
  function stdBasic(s) {
    const impls = U.state.capabilities.filter((c) => c.standardId === s.id);
    return '<div class="stack"><div class="card"><div class="kv">' +
      '<dt>名称</dt><dd>' + esc(s.name) + '</dd>' +
      '<dt>语义</dt><dd>' + esc(s.semantics || '—') + '</dd>' +
      '<dt>契约版本</dt><dd>' + esc(s.contractVersion) + '</dd>' +
      '<dt>副作用</dt><dd>' + ui.effectBadge(s.effect) + '</dd>' +
      '<dt>数据范围</dt><dd>' + esc(s.dataScope || '—') + '</dd>' +
      '<dt>业务口径</dt><dd>' + esc(s.caliber || '—') + '</dd>' +
      '<dt>允许环境</dt><dd>' + esc((s.allowedEnvs || []).map((e) => U.label('envs', e)).join(' / ')) + '</dd>' +
      '<dt>候选实现</dt><dd>' + impls.length + ' 个：' + esc(impls.map((c) => c.name).join('、') || '—') + '</dd>' +
      '<dt>规则版本</dt><dd>' + U.stdRuleVersion(s) + '</dd>' +
      '</div><div class="row" style="margin-top:8px"><button class="btn" data-act="std-edit" data-id="' + s.id + '">编辑契约</button>' +
      '<span class="small muted">已有实现挂接时，契约内容与契约版本不可原地修改（须新建契约版本并重新确认实现）。</span></div></div></div>';
  }
  A['cap-rename'] = function (d) {
    ui.openModal({
      title: '改名', okText: '保存',
      html: '<div class="stack">' + ui.field('新名称', 'rename.name', { def: (U.cap(d.id) || {}).name || '' }) +
        '<div class="note">改名不改变标识：下游候选、规则目标、引用与新调用快照随之显示新名称；历史调用快照保持当时名称。</div></div>',
      onOk: function (v) {
        const r = U.renameCapability(d.id, v.name);
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('rename');
        ui.toast('已改名：' + r.from + ' → ' + r.to, 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };
  A['cap-ext-confirm'] = function (d) {
    const vals = readInline('extconfirm');
    const r = U.setExternalConfirm(d.id, { instanceOwner: vals.instanceOwner, mappingNote: vals.mappingNote, downgradePolicy: vals.downgradePolicy, allowFlowRef: !!vals.allowFlowRef });
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast(r.complete ? '外部确认项已补齐' : '已保存，但尚未补齐', r.complete ? 'ok' : '');
    ui.render({ keepScroll: true });
  };
  function readInline(form) {
    const out = {};
    document.querySelectorAll('[data-uk^="' + form + '."]').forEach(function (el) {
      const k = el.getAttribute('data-uk').split('.').pop();
      out[k] = el.type === 'checkbox' ? el.checked : el.value;
    });
    return out;
  }
  ui.readInline = readInline;
  A['cap-admit'] = function (d) {
    ui.confirm({
      title: d.decision === 'admit' ? '确认准入通过' : '拒绝准入',
      html: '<div class="note">准入决定只影响本能力能否被绑定与调用；已替代、已停用与基线已弃用另有独立规则。</div>' + ui.field('说明（可选）', 'admit.note'),
      okText: d.decision === 'admit' ? '确认通过' : '拒绝',
      onOk: function (v) {
        const r = U.decideAdmission(d.id, d.decision, v.note);
        if (!r.ok) { ui.toast(r.reason, 'err'); return; }
        ui.clearUnsaved('admit');
        ui.toast('已记录准入决定', 'ok');
        ui.render({ keepScroll: true });
      }
    });
  };
  A['std-edit'] = function (d) {
    const s = U.std(d.id);
    ui.openModal({
      title: '编辑契约 · ' + s.name, wide: true, okText: '保存',
      html: '<div class="stack">' + ui.field('语义说明', 'stdedit.semantics', { type: 'textarea', def: s.semantics || '' }) +
        '<div class="row">' + ui.field('契约版本', 'stdedit.contractVersion', { def: s.contractVersion }) +
        ui.field('数据范围', 'stdedit.dataScope', { def: s.dataScope || '' }) + ui.field('业务口径', 'stdedit.caliber', { def: s.caliber || '' }) + '</div>' +
        '<div class="note">已有实现挂接时，范围、口径、输入输出与契约版本变更会被阻断：口径或范围变化不能靠字段同名判定兼容。</div></div>',
      onOk: function (v) {
        const r = U.updateStandard(d.id, { semantics: v.semantics, contractVersion: v.contractVersion, dataScope: v.dataScope, caliber: v.caliber });
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('stdedit');
        ui.toast('已保存', 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };

  /* ---- 契约与映射 ---- */
  function schemaTable(schema) {
    if (!schema) return '<div class="small muted">（未声明）</div>';
    const props = schema.properties || {};
    const req = schema.required || [];
    const keys = Object.keys(props);
    if (!keys.length) return '<div class="small muted">（无字段）</div>';
    return '<table class="matrix"><thead><tr><th>字段</th><th>类型</th><th>必填</th></tr></thead><tbody>' +
      keys.map((k) => '<tr><td class="mono">' + esc(k) + '</td><td>' + esc(props[k].type || '—') + '</td><td>' + (req.indexOf(k) >= 0 ? '是' : '否') + '</td></tr>').join('') + '</tbody></table>';
  }
  function mappingMatrix(rows, label) {
    if (!rows || !rows.length) return '<div class="small muted">' + esc(label) + '：未填写</div>';
    const open = !!ui.V.matrixOpen;
    const show = open ? rows : rows.slice(0, 5);
    let h = '<table class="matrix"><thead><tr><th>来源字段</th><th>目标字段</th><th>转换</th></tr></thead><tbody>' +
      show.map((r) => '<tr><td class="mono">' + esc(r.from) + '</td><td class="mono">' + esc(r.to) + '</td><td>' + esc(r.transform || '—') + '</td></tr>').join('');
    if (!open && rows.length > 5) h += '<tr><td class="omit" colspan="3">… 其余 ' + (rows.length - 5) + ' 项已省略</td></tr>';
    h += '</tbody></table>';
    if (rows.length > 5) h += '<button class="btn small" data-act="catalog-matrix-toggle" style="margin-top:6px">' + (open ? '收起矩阵' : '展开完整矩阵（' + rows.length + ' 项）') + '</button>';
    return h;
  }
  A['catalog-matrix-toggle'] = function () { ui.V.matrixOpen = !ui.V.matrixOpen; ui.saveView(); ui.render({ keepScroll: true }); };
  function capContract(c) {
    const std = c.standardId ? U.std(c.standardId) : null;
    let h = '<div class="stack">';
    if (std) {
      const req = (std.inputSchema && std.inputSchema.required) || [];
      const mapped = (c.mapping.input || []).map((m) => m.from);
      const missing = req.filter((f) => mapped.indexOf(f) < 0);
      h += '<div class="card"><h3>标准能力契约 · ' + esc(std.name) + '（' + esc(std.contractVersion) + '）</h3>' +
        '<div class="small muted">范围：' + esc(std.dataScope || '—') + '；口径：' + esc(std.caliber || '—') + '</div>' +
        '<div class="row" style="margin-top:8px"><div style="flex:1"><div class="small muted">契约输入</div>' + schemaTable(std.inputSchema) + '</div>' +
        '<div style="flex:1"><div class="small muted">契约输出</div>' + schemaTable(std.outputSchema) + '</div></div>' +
        '<div class="note ' + (missing.length ? 'err' : 'ok') + '" style="margin-top:8px">映射覆盖契约必填输入：' + (missing.length ? '缺少 ' + esc(missing.join('、')) : '完整') + '</div>' +
        '<div class="row" style="margin-top:8px"><button class="btn small" data-act="catalog-open" data-kind="standard" data-id="' + std.id + '">查看标准能力</button></div></div>';
    } else {
      h += '<div class="card"><h3>独立能力</h3><div class="note">该能力未挂接标准能力：仅按自身接口与映射核对，不参与标准能力的候选实现与路由。</div></div>';
    }
    h += '<div class="card"><h3>映射</h3><div class="small muted" style="margin-bottom:6px">输入映射</div>' + mappingMatrix(c.mapping.input, '输入映射') +
      '<div class="small muted" style="margin:10px 0 6px">输出映射</div>' + mappingMatrix(c.mapping.output, '输出映射') +
      '<div class="row" style="margin-top:8px"><button class="btn small" data-act="cap-edit-mapping" data-id="' + c.id + '">编辑映射</button>' +
      '<span class="small muted">已发布版本的契约与实现内容不可原地修改，须新建版本草稿。</span></div></div>';
    h += '</div>';
    return h;
  }
  A['cap-edit-mapping'] = function (d) {
    const c = U.cap(d.id);
    const fmt = (rows) => (rows || []).map((r) => r.from + '>' + r.to + (r.transform ? '=' + r.transform : '')).join('\n');
    ui.openModal({
      title: '编辑映射 · ' + c.name, wide: true, okText: '保存',
      html: '<div class="stack"><div class="note">每行一条：来源字段&gt;目标字段=转换（转换可省略）。</div>' +
        ui.field('输入映射', 'mapping.input', { type: 'textarea', def: fmt(c.mapping.input) }) +
        ui.field('输出映射', 'mapping.output', { type: 'textarea', def: fmt(c.mapping.output) }) + '</div>',
      onOk: function (v) {
        const parse = (txt) => (txt || '').split('\n').map((s) => s.trim()).filter(Boolean).map(function (line) {
          const eq = line.split('=');
          const pair = eq[0].split('>');
          return { from: (pair[0] || '').trim(), to: (pair[1] || '').trim(), transform: (eq[1] || '').trim() || '原值' };
        }).filter((r) => r.from && r.to);
        const r = U.updateCapability(d.id, { mapping: { input: parse(v.input), output: parse(v.output) } });
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('mapping');
        ui.toast('已保存映射', 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };
  function stdContract(s) {
    const impls = U.state.capabilities.filter((c) => c.standardId === s.id);
    return '<div class="stack"><div class="card"><h3>契约</h3><div class="row"><div style="flex:1"><div class="small muted">输入</div>' + schemaTable(s.inputSchema) + '</div>' +
      '<div style="flex:1"><div class="small muted">输出</div>' + schemaTable(s.outputSchema) + '</div></div>' +
      '<div class="small muted" style="margin-top:8px">范围：' + esc(s.dataScope || '—') + '；口径：' + esc(s.caliber || '—') + '；允许环境：' + esc((s.allowedEnvs || []).map((e) => U.label('envs', e)).join(' / ')) + '</div></div>' +
      '<div class="card"><h3>候选实现（' + impls.length + '）</h3>' + (impls.length ? '<div class="stack">' + impls.map(function (c) {
        const v = U.currentVer(c);
        const sum = U.instanceSummary(c);
        return '<div class="list-item" data-act="catalog-open" data-kind="concrete" data-id="' + c.id + '"><div class="row tight"><b>' + esc(c.name) + '</b>' + (v ? ui.stateBadge(v.state) : '') + ui.admissionBadge(c.admission.status) +
          '<span class="badge b-gray">实例 ' + sum.total + ' · 正常 ' + sum.normal + ' · 异常 ' + sum.abnormal + ' · 停用 ' + sum.disabled + '</span></div>' +
          '<div class="small muted">范围：' + esc(c.dataScope || '—') + '；口径：' + esc(c.caliber || '—') + '</div></div>';
      }).join('') + '</div>' : '<div class="empty small">暂无实现</div>') + '</div></div>';
  }

  /* ---- 实现与路由 ---- */
  function depTable(c) {
    const deps = c.deployments || [];
    if (!deps.length) return '<div class="empty small">尚未绑定实例：执行前必须确定唯一具体能力与实例。</div>';
    return '<div class="table-wrap"><table class="table"><thead><tr><th>实例</th><th>环境</th><th>认证配置（绑定时锁定）</th><th>状态</th><th>原因</th><th>操作</th></tr></thead><tbody>' +
      deps.map(function (d) {
        const st = U.deploymentState(c, d);
        const inst = st.instance;
        return '<tr><td>' + esc(inst ? inst.name : '（缺失）') + '</td><td>' + esc(U.label('envs', inst ? inst.env : '')) + '</td>' +
          '<td>' + esc(st.auth ? st.auth.name : '（缺失）') + '<br><span class="mono muted">' + esc(d.authConfigId) + '</span></td>' +
          '<td>' + ui.healthBadge(st.state) + '</td><td class="small">' + esc(st.reasons.join('；') || '—') + '</td>' +
          '<td><button class="btn small" data-act="prov-jump" data-inst="' + d.instanceId + '">查看实例</button> <button class="btn small danger" data-act="cap-dep-remove" data-id="' + c.id + '" data-dep="' + d.id + '">移除</button></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function capImpl(c) {
    let h = '<div class="stack">';
    h += '<div class="card"><h3>部署（实例与认证引用）</h3>' + depTable(c) +
      '<div class="row" style="margin-top:8px"><button class="btn small" data-act="cap-dep-add" data-id="' + c.id + '">添加实例绑定</button>' +
      '<span class="small muted">同一实例可有多套认证配置；绑定时解析并保存实际标识，之后修改默认认证只影响新建绑定。</span></div></div>';
    const std = c.standardId ? U.std(c.standardId) : null;
    if (std) h += rulesPanel(std, c.id);
    else h += '<div class="card"><h3>路由</h3><div class="note">该能力未挂接标准能力，无路由规则；直接绑定须指定具体能力与实例。</div></div>';
    h += '</div>';
    return h;
  }
  function stdImpl(s) {
    return '<div class="stack">' + rulesPanel(s, null) + '</div>';
  }
  function rulesPanel(std, highlightCapId) {
    const rules = U.rulesOf(std.id);
    const overlaps = U.detectOverlaps(rules);
    const fields = U.ruleFields(std.id);
    let h = '<div class="card"><h3>显式路由规则 · ' + esc(std.name) + '（规则版本 ' + U.stdRuleVersion(std) + '）</h3>' +
      '<div class="note">列表自上而下即优先级，首条命中即停止；后续规则不会自动成为备用。拖动或用上下按钮调整顺序，保存时检查条件重叠并提示。</div>';
    if (overlaps.length) h += '<div class="note warn" style="margin-top:6px"><b>条件重叠提示</b>：' + overlaps.map((o) => esc(o.aName) + ' ↔ ' + esc(o.bName) + '（' + esc(o.note) + '）').join('；') + '</div>';
    h += '<div class="stack" id="rule-list" style="margin-top:8px">' + rules.map(function (r, i) {
      const cap = U.cap(r.targetCapabilityId);
      const fb = r.fallback || {};
      return '<div class="rule-row' + (highlightCapId && r.targetCapabilityId === highlightCapId ? ' hit' : '') + '" draggable="true" data-rule="' + r.id + '">' +
        '<div class="row tight"><span class="drag" title="拖动调整优先级">⠿</span><span class="badge b-blue">优先级 ' + (i + 1) + '</span><b>' + esc(r.name) + '</b>' +
        '<span class="badge b-gray">规则版本 ' + esc(r.ruleVersion) + '</span><span style="flex:1"></span>' +
        '<button class="btn small" data-act="rule-up" data-id="' + r.id + '"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button class="btn small" data-act="rule-down" data-id="' + r.id + '"' + (i === rules.length - 1 ? ' disabled' : '') + '>↓</button>' +
        '<button class="btn small" data-act="rule-edit" data-id="' + r.id + '">编辑</button>' +
        '<button class="btn small danger" data-act="rule-del" data-id="' + r.id + '">删除</button></div>' +
        '<div class="small" style="margin-top:4px">条件：' + (r.conditions || []).map((c) => '<span class="badge b-gray mono">' + esc(c.field) + ' ' + esc(c.op) + ' ' + esc(c.value) + '</span>').join(' ') + '</div>' +
        '<div class="small" style="margin-top:4px">目标：' + esc(cap ? cap.name : '（缺失）') + ' · ' + esc(r.targetVersion || '（未指定）') + (r.targetInstanceId ? ' · 实例 ' + esc(U.instName(r.targetInstanceId)) : ' · 实例：按能力绑定解析') + '</div>' +
        '<div class="small">备用：' + (fb.enabled ? '<span class="badge b-amber">已启用</span> ' + esc(fb.capabilityId ? U.capName(fb.capabilityId) : '（未指定）') + ' · ' + esc(fb.version || '') : '<span class="badge b-gray">默认关闭</span>') + (fb.note ? ' <span class="muted">' + esc(fb.note) + '</span>' : '') + '</div>' +
        '</div>';
    }).join('') + '</div>' +
      '<div class="row" style="margin-top:8px"><button class="btn small" data-act="rule-new" data-std="' + std.id + '">新增规则</button>' +
      '<span class="small muted">保存顺序会生成新的规则版本；既有引用仍按其锁定的规则版本解析。</span></div></div>';
    h += '<div class="card"><h3>路由预览（仅计算路由，不发起业务调用）</h3>' +
      '<div class="row">' + fields.map((f) => '<label class="field"><span>' + esc(f.field) + '</span><input class="input" data-oninput="route-param" data-std="' + std.id + '" data-field="' + esc(f.field) + '" value="' + esc((ui.V.routeParams && ui.V.routeParams[std.id] && ui.V.routeParams[std.id][f.field]) || '') + '" placeholder="可选值：' + esc(f.values.join(' / ')) + '"></label>').join('') + '</div>' +
      '<div id="route-preview" style="margin-top:8px">' + routePreviewHtml(std.id) + '</div></div>';
    return h;
  }
  function routePreviewHtml(stdId) {
    const params = (ui.V.routeParams && ui.V.routeParams[stdId]) || {};
    const res = U.resolveRoute(stdId, params, {});
    let h = '';
    if (res.overlaps && res.overlaps.length) h += '<div class="note warn">重叠提示：' + res.overlaps.map((o) => esc(o.aName) + ' ↔ ' + esc(o.bName)).join('；') + '</div>';
    h += '<div class="graph" style="margin-top:6px">';
    (res.evaluated || []).forEach(function (e) {
      const r = e.rule;
      h += '<div class="lane"><span>优先级 ' + e.order + '</span><div class="node ' + (e.hit ? 'hit' : 'dim') + '"><b>' + esc(r.name) + '</b> ' + (e.hit ? '<span class="badge b-green">命中</span>' : '<span class="badge b-gray">未命中</span>') +
        '<div class="small">' + (e.detail || []).map((d) => esc(d.field) + ' ' + esc(d.op) + ' ' + esc(d.value) + '（实际 ' + esc(d.actual) + '）' + (d.ok ? ' ✓' : ' ✗')).join('；') + '</div></div></div>';
    });
    h += '</div>';
    if (res.error) {
      h += '<div class="note err" style="margin-top:8px"><b>' + esc(res.error.code) + '</b>：' + esc(res.error.message) + '</div>';
      return h;
    }
    const cap = res.target.capability;
    const dep = res.target.dep;
    h += '<div class="note ' + (res.primary.ok ? 'ok' : 'err') + '" style="margin-top:8px"><b>首条命中</b>：' + esc(res.matched.name) + ' → ' + esc(cap ? cap.name : '（缺失）') + ' · ' + esc(res.target.version) +
      ' · 实例 ' + esc(dep ? U.instName(dep.instanceId) : '（未确定：' + esc(res.target.depReason || '') + '）') +
      '<br>主目标可调用性：' + (res.primary.ok ? '可调用' : esc(res.primary.code) + ' · ' + esc(res.primary.reason)) + '</div>';
    h += '<div class="note ' + (res.fallback.allowed ? 'warn' : '') + '" style="margin-top:6px"><b>备用路径</b>：' + (res.fallback.allowed ? '允许降级 → ' + esc(res.fallback.capability.name) + ' · ' + esc(res.fallback.version) + ' · 实例 ' + esc(U.instName(res.fallback.dep.instanceId)) + '（' + esc(res.fallback.reason) + '）' : '不降级 · ' + esc(res.fallback.code) + ' · ' + esc(res.fallback.reason)) + '</div>';
    return h;
  }
  A['route-param'] = function (d, el) {
    ui.V.routeParams = ui.V.routeParams || {};
    ui.V.routeParams[d.std] = ui.V.routeParams[d.std] || {};
    ui.V.routeParams[d.std][d.field] = el.value;
    ui.saveView();
    const box = document.getElementById('route-preview');
    if (box) box.innerHTML = routePreviewHtml(d.std);
  };
  A['rule-up'] = function (d) { moveRule(d.id, -1); };
  A['rule-down'] = function (d) { moveRule(d.id, 1); };
  function moveRule(id, delta) {
    const r = U.rule(id);
    if (!r) return;
    const ids = U.rulesOf(r.standardId).map((x) => x.id);
    const i = ids.indexOf(id);
    const j = i + delta;
    if (j < 0 || j >= ids.length) return;
    const tmp = ids[i]; ids[i] = ids[j]; ids[j] = tmp;
    const res = U.reorderRules(r.standardId, ids);
    if (!res.ok) { ui.toast(res.reason, 'err'); return; }
    ui.toast('已保存新顺序（规则版本 ' + res.ruleVersion + '）' + (res.overlaps.length ? '，存在 ' + res.overlaps.length + ' 处重叠' : ''), 'ok');
    ui.render({ keepScroll: true });
  }
  A['rule-new'] = function (d) { ruleModal(null, d.std); };
  A['rule-edit'] = function (d) { ruleModal(U.rule(d.id), null); };
  function ruleModal(rule, stdId) {
    const std = U.std(rule ? rule.standardId : stdId);
    const caps = U.state.capabilities.filter((c) => c.standardId === std.id);
    const fields = U.ruleFields(std.id);
    const fieldNames = fields.map((f) => f.field).concat(['factory', 'region', 'material', 'deviceId']).filter((v, i, a) => a.indexOf(v) === i);
    const condText = rule ? (rule.conditions || []).map((c) => c.field + ' ' + c.op + ' ' + c.value).join('\n') : '';
    ui.openModal({
      title: rule ? '编辑规则 · ' + rule.name : '新增规则 · ' + std.name, wide: true, okText: '保存规则',
      html: '<div class="stack">' + ui.field('规则名称', 'rule.name', { def: rule ? rule.name : '' }) +
        '<div class="note">条件每行一条：字段 运算符 值（eq / neq / in，in 用逗号分隔）。无条件的规则匹配全部请求，保存时会提示重叠。</div>' +
        ui.field('条件', 'rule.conditions', { type: 'textarea', def: condText, ph: 'factory eq 上海' }) +
        '<div class="row">' + ui.field('目标具体能力', 'rule.targetCapabilityId', { options: caps.map((c) => ({ v: c.id, label: c.name })), def: rule ? rule.targetCapabilityId : (caps[0] ? caps[0].id : '') }) +
        ui.field('目标版本', 'rule.targetVersion', { def: rule ? rule.targetVersion : 'v1' }) +
        ui.field('目标实例（可选，多实例时必填）', 'rule.targetInstanceId', { options: [{ v: '', label: '按能力绑定解析' }].concat(U.state.instances.map((i) => ({ v: i.id, label: i.name }))), def: rule ? (rule.targetInstanceId || '') : '' }) + '</div>' +
        '<div class="row">' + ui.field('启用备用路径', 'rule.fbEnabled', { type: 'checkbox', text: '启用（默认关闭）', def: rule ? !!(rule.fallback && rule.fallback.enabled) : false }) +
        ui.field('备用具体能力', 'rule.fbCapabilityId', { options: [{ v: '', label: '（不指定）' }].concat(caps.map((c) => ({ v: c.id, label: c.name }))), def: rule && rule.fallback ? (rule.fallback.capabilityId || '') : '' }) +
        ui.field('备用版本', 'rule.fbVersion', { def: rule && rule.fallback ? (rule.fallback.version || '') : '' }) +
        ui.field('备用实例（可选）', 'rule.fbInstanceId', { options: [{ v: '', label: '按能力绑定解析' }].concat(U.state.instances.map((i) => ({ v: i.id, label: i.name }))), def: rule && rule.fallback ? (rule.fallback.instanceId || '') : '' }) + '</div>' +
        ui.field('备注', 'rule.note', { def: rule ? (rule.note || '') : '' }) + '</div>',
      onOk: function (v) {
        const conditions = (v.conditions || '').split('\n').map((s) => s.trim()).filter(Boolean).map(function (line) {
          const p = line.split(/\s+/);
          return { field: p[0], op: p[1] || 'eq', value: p.slice(2).join(' ') };
        }).filter((c) => c.field && c.op);
        if (!v.name || !v.name.trim()) { ui.toast('请填写规则名称', 'err'); return false; }
        if (!v.targetCapabilityId) { ui.toast('请选择目标具体能力', 'err'); return false; }
        const r = U.upsertRule({
          id: rule ? rule.id : null, standardId: std.id, name: v.name.trim(), conditions: conditions,
          targetCapabilityId: v.targetCapabilityId, targetVersion: v.targetVersion || null, targetInstanceId: v.targetInstanceId || null,
          fallback: { enabled: !!v.fbEnabled, capabilityId: v.fbCapabilityId || null, version: v.fbVersion || null, instanceId: v.fbInstanceId || null, note: v.fbEnabled ? '' : '默认关闭备用' },
          note: v.note
        });
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('rule');
        ui.toast('已保存规则（规则版本 ' + r.ruleVersion + '）', 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  }
  A['rule-del'] = function (d) {
    ui.confirm({
      title: '删除规则', okText: '删除',
      html: '<div class="note warn">删除后该标准能力的路由将变化；仍有抽象绑定引用该标准能力时会被阻断，避免出现无匹配。</div>',
      onOk: function () {
        const r = U.deleteRule(d.id);
        if (!r.ok) { ui.toast(r.reason, 'err'); return; }
        ui.toast('已删除规则', 'ok');
        ui.render({ keepScroll: true });
      }
    });
  };
  A['cap-dep-add'] = function (d) {
    const c = U.cap(d.id);
    const insts = U.state.instances;
    if (!insts.length) { ui.toast('没有可用实例：请先在「提供方管理」创建实例', 'err'); return; }
    ui.openModal({
      title: '添加实例绑定 · ' + c.name, okText: '绑定',
      html: '<div class="stack">' + ui.field('实例', 'depadd.instanceId', { options: insts.map((i) => ({ v: i.id, label: i.name + ' · ' + U.label('envs', i.env) })) }) +
        ui.field('认证配置（留空则解析该实例当前默认配置）', 'depadd.authConfigId', { options: [{ v: '', label: '（解析默认配置）' }] }) +
        '<div class="note">绑定时解析并保存认证配置唯一标识；之后修改默认认证配置只影响新建绑定。</div></div>',
      onOk: function (v) {
        const inst = U.inst(v.instanceId);
        let authId = v.authConfigId;
        if (!authId && inst) { const def = (inst.authConfigs || []).find((a) => a.isDefault); authId = def ? def.id : null; }
        const r = U.addDeployment(d.id, v.instanceId, authId, '');
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('depadd');
        ui.toast('已绑定实例并锁定认证配置标识', 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
    const sel = document.querySelector('#modal-root select[data-uk="depadd.authConfigId"]');
    const instSel = document.querySelector('#modal-root select[data-uk="depadd.instanceId"]');
    function fill() {
      const inst = U.inst(instSel.value);
      if (!sel || !inst) return;
      sel.innerHTML = '<option value="">（解析默认配置）</option>' + (inst.authConfigs || []).map((a) => '<option value="' + esc(a.id) + '">' + esc(a.name) + (a.isDefault ? ' · 默认' : '') + '</option>').join('');
    }
    if (instSel) instSel.addEventListener('change', fill);
    fill();
  };
  A['cap-dep-remove'] = function (d) {
    const r = U.removeDeployment(d.id, d.dep);
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast('已移除绑定', 'ok');
    ui.render({ keepScroll: true });
  };
  A['prov-jump'] = function (d) { ui.V.providers.sel = d.inst; ui.saveView(); ui.go('providers'); };

  /* ---- 引用与影响 ---- */
  function refRow(r) {
    const cap = U.cap(r.capabilityId);
    const inst = U.inst(r.instanceId);
    return '<tr><td>' + esc(r.consumerModule) + ' · ' + esc(r.assetType) + '「' + esc(r.assetId) + '」' + esc(r.assetVersion || '') + (r.nodeId ? ' · 节点 ' + esc(r.nodeId) : '') + '</td>' +
      '<td>' + esc(U.label('binding', r.binding)) + '</td>' +
      '<td>' + esc(cap ? cap.name : '（缺失）') + ' · ' + esc(r.version) + (r.ruleVersion ? ' · 规则版本 ' + esc(r.ruleVersion) : '') + '</td>' +
      '<td>' + esc(inst ? inst.name : '（缺失）') + '</td>' +
      '<td>' + (r.draft ? '<span class="badge b-amber">草稿 → ' + esc(r.draft.toVersion) + '（' + esc({ draft: '待复验', verified: '复验通过', failed: '复验失败' }[r.draft.state] || r.draft.state) + '）</span>' : '<span class="badge b-green">使用中</span>') + '</td>' +
      '<td>' + (r.draft ? '<button class="btn small" data-act="up-verify" data-ref="' + r.id + '" data-pass="1">复验通过</button> <button class="btn small" data-act="up-verify" data-ref="' + r.id + '" data-pass="0">复验失败</button> ' +
        (r.draft.state === 'verified' ? '<button class="btn small primary" data-act="up-publish" data-ref="' + r.id + '">人工发布</button> ' : '') +
        '<button class="btn small danger" data-act="up-cancel" data-ref="' + r.id + '">取消</button>' : '—') + '</td></tr>';
  }
  function refGraph(cap) {
    const refs = U.state.references.filter((r) => r.capabilityId === cap.id && r.usageStatus === 'active');
    if (!refs.length) return '<div class="empty small">暂无引用</div>';
    return '<div class="graph">' + refs.map(function (r) {
      return '<div class="lane"><span>' + esc(U.label('binding', r.binding)) + '</span><div class="node hit">' + esc(r.consumerModule) + ' · ' + esc(r.assetId) + esc(r.assetVersion || '') + (r.nodeId ? ' · ' + esc(r.nodeId) : '') +
        '<div class="small muted">→ ' + esc(cap.name) + ' · ' + esc(r.version) + ' → 实例 ' + esc(U.instName(r.instanceId)) + '（认证 ' + esc(r.authConfigId) + '）</div></div></div>';
    }).join('') + '</div>';
  }
  function capRefs(c) {
    const v = U.currentVer(c);
    const direct = U.state.references.filter((r) => r.capabilityId === c.id);
    const imp = U.impactOf(c.id, v ? v.version : '');
    const targets = (c.versions || []).filter((x) => ['published', 'superseded'].indexOf(x.state) >= 0);
    let h = '<div class="stack">';
    h += '<div class="card"><h3>引用关系</h3>' + refGraph(c) +
      '<div class="table-wrap" style="margin-top:8px"><table class="table"><thead><tr><th>引用方</th><th>绑定</th><th>锁定版本</th><th>实例</th><th>状态</th><th>操作</th></tr></thead><tbody>' +
      (direct.length ? direct.map(refRow).join('') : '<tr><td colspan="6" class="muted">暂无引用</td></tr>') + '</tbody></table></div>' +
      '<div class="row" style="margin-top:8px"><button class="btn small" data-act="ref-new" data-id="' + c.id + '">模拟引用方新增绑定</button>' +
      '<span class="small muted">引用锁定版本；发布新版不自动改变已有引用。</span></div></div>';
    h += '<div class="card"><h3>影响分析（当前版本 ' + esc(v ? v.version : '—') + '）</h3>' +
      '<div class="small">直接引用 ' + imp.direct.length + ' 条；经标准能力路由的间接引用 ' + imp.indirect.length + ' 条。</div>' +
      (imp.indirect.length ? '<div class="small muted" style="margin-top:4px">间接引用：' + esc(imp.indirect.map((r) => r.assetId + '（经规则 ' + r.viaRule + '）').join('、')) + '</div>' : '') +
      '<div class="note warn" style="margin-top:6px">' + esc(imp.unverified) + '</div></div>';
    h += '<div class="card"><h3>升级 / 回滚（版本选择 → 差异预览 → 修改草稿 → 复验 → 人工发布）</h3>' +
      '<div class="row">' + ui.field('目标版本', 'upgrade.toVersion', { options: targets.map((x) => ({ v: x.version, label: x.version + ' · ' + U.label('versionStates', x.state) })), def: targets.length ? targets[targets.length - 1].version : '' }) +
      '<button class="btn" data-act="up-diff" data-id="' + c.id + '">差异预览</button>' +
      '<button class="btn primary" data-act="up-create" data-id="' + c.id + '">为选中引用生成修改草稿</button></div>' +
      '<div class="small muted" style="margin-top:6px">仅为引用方生成修改草稿，中心不直接改写流程、任务或策略；未发布或复验失败继续使用原版本；取消不变更。</div>' +
      '<div class="table-wrap" style="margin-top:8px"><table class="table"><thead><tr><th style="width:34px">选择</th><th>引用方</th><th>当前版本</th><th>草稿</th></tr></thead><tbody>' +
      (direct.length ? direct.map(function (r) {
        return '<tr><td><input type="checkbox" data-upref="' + r.id + '"' + (r.draft ? ' disabled' : '') + '></td><td>' + esc(r.consumerModule) + ' · ' + esc(r.assetId) + '</td><td>' + esc(r.version) + '</td><td>' + (r.draft ? esc(r.draft.toVersion) + ' · ' + esc(r.draft.state) : '—') + '</td></tr>';
      }).join('') : '<tr><td colspan="4" class="muted">暂无引用</td></tr>') + '</tbody></table></div>' +
      '<div id="up-diff-box" style="margin-top:8px"></div></div>';
    h += '</div>';
    return h;
  }
  function stdRefs(s) {
    const refs = U.state.references.filter((r) => r.standardId === s.id && r.usageStatus === 'active');
    return '<div class="stack"><div class="card"><h3>抽象绑定引用（' + refs.length + '）</h3>' +
      '<div class="table-wrap"><table class="table"><thead><tr><th>引用方</th><th>绑定</th><th>锁定版本</th><th>实例</th><th>状态</th><th>操作</th></tr></thead><tbody>' +
      (refs.length ? refs.map(refRow).join('') : '<tr><td colspan="6" class="muted">暂无引用</td></tr>') + '</tbody></table></div>' +
      '<div class="note">抽象绑定指定标准能力与显式路由规则；执行前必须确定唯一具体能力与实例。升级与回滚在具体能力的「引用与影响」中按引用逐条处理。</div></div></div>';
  }
  A['ref-new'] = function (d) {
    const c = U.cap(d.id);
    const versions = (c.versions || []).filter((x) => ['published', 'superseded', 'deprecated_baseline', 'disabled', 'draft', 'pending_confirm'].indexOf(x.state) >= 0);
    /* v1.1：新建引用默认推荐当前发布版；已替代版本须显式勾选后新选 */
    const pubList = (c.versions || []).filter((x) => x.state === 'published');
    const defVer = pubList.length ? pubList[pubList.length - 1].version : c.currentVersion;
    ui.openModal({
      title: '模拟引用方新增绑定 · ' + c.name, wide: true, okText: '创建引用',
      html: '<div class="stack"><div class="note">引用为模拟来源（标注 simulated），用于走查版本锁定与影响分析；不改动任何真实流程或策略。新建默认推荐当前发布版；已替代版本须显式勾选后方可新选。</div>' +
        '<div class="row">' + ui.field('引用模块', 'refnew.consumerModule', { options: [{ v: 'orchestration', label: '编排' }, { v: 'automation', label: '自动化任务' }, { v: 'strategy', label: '策略' }], def: 'orchestration' }) +
        ui.field('资产类型', 'refnew.assetType', { options: [{ v: 'flow', label: '流程' }, { v: 'template', label: '任务模板' }, { v: 'strategy', label: '策略' }], def: 'flow' }) +
        ui.field('资产名称', 'refnew.assetId', { ph: '例如：缺料风险日检' }) +
        ui.field('资产版本', 'refnew.assetVersion', { def: 'v1' }) + ui.field('节点标识', 'refnew.nodeId', { ph: '例如：node_query' }) + '</div>' +
        '<div class="row">' + ui.field('绑定方式', 'refnew.binding', { options: U.ENUM.binding, def: 'direct' }) +
        ui.field('版本', 'refnew.version', { options: versions.map((x) => ({ v: x.version, label: x.version + ' · ' + U.label('versionStates', x.state) })), def: defVer }) +
        ui.field('实例', 'refnew.instanceId', { options: U.state.instances.map((i) => ({ v: i.id, label: i.name })) }) +
        ui.field('显式选择已替代版本', 'refnew.explicitSuperseded', { type: 'checkbox', text: '允许显式新选已替代版本' }) + '</div></div>',
      onOk: function (v) {
        if (!v.assetId || !v.assetId.trim()) { ui.toast('请填写资产名称', 'err'); return false; }
        const r = U.addReference({
          consumerModule: v.consumerModule, assetType: v.assetType, assetId: v.assetId.trim(), assetVersion: v.assetVersion, nodeId: v.nodeId,
          binding: v.binding, standardId: v.binding === 'abstract' ? c.standardId : null, capabilityId: c.id, version: v.version,
          instanceId: v.instanceId, explicitSuperseded: !!v.explicitSuperseded, ruleVersion: v.binding === 'abstract' && c.standardId ? U.stdRuleVersion(U.std(c.standardId)) : null
        });
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('refnew');
        ui.toast('已创建模拟引用（锁定版本 ' + r.ref.version + '）', 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };
  A['up-diff'] = function (d) {
    const vals = readInline('upgrade');
    const c = U.cap(d.id);
    const cur = U.currentVer(c);
    const box = document.getElementById('up-diff-box');
    if (!box) return;
    const res = U.diffVersions(d.id, cur ? cur.version : '', vals.toVersion);
    if (!res.ok) { box.innerHTML = '<div class="note err">' + esc(res.reason) + '</div>'; return; }
    box.innerHTML = '<div class="note ' + (res.schemaChanged ? 'warn' : 'ok') + '"><b>差异预览</b>：' + esc(res.from) + ' → ' + esc(res.to) +
      '<br>变更字段：' + esc(res.changedFields.join('、') || '无') + '；输入输出 schema：' + (res.schemaChanged ? '有变化' : '无变化') +
      '<br>低风险标记：' + (res.lowRisk ? '是' : '否') + '（' + esc(res.note) + '）</div>';
  };
  A['up-create'] = function (d) {
    const vals = readInline('upgrade');
    const ids = [];
    document.querySelectorAll('input[data-upref]').forEach(function (el) { if (el.checked && !el.disabled) ids.push(el.getAttribute('data-upref')); });
    if (!ids.length) { ui.toast('请先勾选要生成草稿的引用', 'err'); return; }
    const c = U.cap(d.id);
    const cur = U.currentVer(c);
    const rollback = cur && vals.toVersion && vals.toVersion < cur.version;
    const r = U.createUpgradeDrafts({ capabilityId: d.id, toVersion: vals.toVersion, refIds: ids, rollback: rollback });
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast('已为 ' + r.created.length + ' 条引用生成修改草稿（未发布）', 'ok');
    ui.render({ keepScroll: true });
  };
  A['up-verify'] = function (d) {
    const r = U.verifyUpgradeDraft(d.ref, d.pass === '1');
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast(d.pass === '1' ? '复验通过：可人工发布' : '复验失败：继续使用原版本', d.pass === '1' ? 'ok' : 'err');
    ui.render({ keepScroll: true });
  };
  A['up-publish'] = function (d) {
    const r = U.publishUpgradeDraft(d.ref);
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast('已人工发布：该引用切换到目标版本', 'ok');
    ui.render({ keepScroll: true });
  };
  A['up-cancel'] = function (d) {
    const r = U.cancelUpgradeDraft(d.ref);
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast('已取消草稿：引用保持原版本', 'ok');
    ui.render({ keepScroll: true });
  };

  /* ---- 版本与记录 ---- */
  function auditTable(objectId) {
    const list = U.state.audit.filter((e) => !objectId || e.objectId === objectId).slice(-40).reverse();
    if (!list.length) return '<div class="empty small">暂无审计记录</div>';
    return '<div class="table-wrap"><table class="table"><thead><tr><th>序号</th><th>时间</th><th>动作</th><th>对象</th><th>版本</th><th>说明</th></tr></thead><tbody>' +
      list.map((e) => '<tr><td>' + e.seq + '</td><td>' + esc(U.fmtTime(e.at)) + '</td><td class="mono">' + esc(e.action) + '</td><td class="mono">' + esc(e.objectType) + ' · ' + esc(e.objectId) + '</td><td>' + esc(e.objectVersion || '—') + '</td><td class="small">' + esc(e.diff ? U.canon(e.diff).slice(0, 160) : '') + '</td></tr>').join('') + '</tbody></table></div>';
  }
  function testsTable(capId) {
    const list = U.state.tests.filter((t) => t.capabilityId === capId).slice().reverse();
    if (!list.length) return '<div class="empty small">暂无测试记录</div>';
    return '<div class="table-wrap"><table class="table"><thead><tr><th>时间</th><th>版本</th><th>模式</th><th>进度</th><th>准入结论</th><th>有效期</th><th>操作</th></tr></thead><tbody>' +
      list.map(function (t) {
        const p = U.testProgress(t);
        return '<tr><td>' + esc(U.fmtTime(t.startedAt)) + '</td><td>' + esc(t.version) + '</td><td>' + esc({ simulated: '模拟', sandbox: '沙箱实测', production_reverify: '生产复验', isolated_reverify: '隔离复验夹具' }[t.mode] || t.mode) + '</td>' +
          '<td>' + p.ended + '/' + p.total + '（' + p.percent + '%）</td>' +
          '<td>' + esc(t.conclusion ? ({ suggest_admit: '建议准入', not_suggest: '不建议准入', pending_verify: '待核实' }[t.conclusion.admission] || t.conclusion.admission) : '进行中') + '</td>' +
          '<td>' + esc(t.conclusion ? U.fmtTime(t.conclusion.validUntil) : '—') + '</td>' +
          '<td><button class="btn small" data-act="test-open-view" data-task="' + t.id + '">查看</button></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  A['test-open-view'] = function (d) { U.testUI.openProgress(d.task); };
  function capVersions(c) {
    let h = '<div class="stack">';
    h += '<div class="card"><h3>版本</h3><div class="table-wrap"><table class="table"><thead><tr><th>版本</th><th>状态</th><th>替代关系</th><th>契约摘要</th><th>说明</th><th>证据</th><th>操作</th></tr></thead><tbody>' +
      (c.versions || []).map(function (v) {
        let ops = '';
        if (v.state === 'draft') ops = '<button class="btn small" data-act="ver-submit" data-id="' + c.id + '" data-ver="' + v.version + '">提交待确认</button>';
        else if (v.state === 'pending_confirm') ops = '<button class="btn small primary" data-act="ver-publish" data-id="' + c.id + '" data-ver="' + v.version + '">发布</button> <button class="btn small danger" data-act="ver-disable" data-id="' + c.id + '" data-ver="' + v.version + '">停用</button>';
        else if (v.state === 'published') ops = '<button class="btn small" data-act="ver-deprecate" data-id="' + c.id + '" data-ver="' + v.version + '">标记基线已弃用</button> <button class="btn small danger" data-act="ver-disable" data-id="' + c.id + '" data-ver="' + v.version + '">停用</button>';
        else if (v.state === 'superseded') ops = '<button class="btn small danger" data-act="ver-disable" data-id="' + c.id + '" data-ver="' + v.version + '">停用</button>';
        return '<tr><td>' + esc(v.version) + '</td><td>' + ui.stateBadge(v.state) + '</td>' +
          '<td class="small">' + (v.supersedes ? '替代 ' + esc(v.supersedes) : '') + (v.supersededBy ? ' 被 ' + esc(v.supersededBy) + ' 替代' : '') + (v.state === 'deprecated_baseline' ? '<br><span class="muted">' + esc(v.deprecatedNote || '') + '</span>' : '') + '</td>' +
          '<td class="mono">' + esc(v.contractDigest || '—') + '</td><td class="small">' + esc(v.note || '') + '</td>' +
          '<td class="small">' + (v.evidence ? '测试 ' + esc(v.evidence.testId) + '<br>有效至 ' + esc(U.fmtTime(v.evidence.validUntil)) + (v.evidence.label ? '<br>等级：' + esc(v.evidence.label) : '') + (v.evidence.callReverifyRequired ? '<br><span class="muted">调用待复验（未复验前不得标为已证实可调用）</span>' : '') : '—') + '</td><td>' + ops + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="row" style="margin-top:8px"><button class="btn small" data-act="ver-new" data-id="' + c.id + '">新建版本草稿</button>' +
      '<span class="small muted">已替代保留追溯与既有绑定：既有直接引用、锁定路由与显式新选在准入与实例正常时一律调用原目标（已替代本身不构成失效或降级依据）；已停用禁止新绑定与新调用；基线已弃用保留原义，不改名为已替代，本原型一律阻断新选用、新增引用与调用。</span></div></div>';
    h += '<div class="card"><h3>测试记录</h3>' + testsTable(c.id) + '</div>';
    h += '<div class="card"><h3>审计记录（辅助证据，不能据此推断执行成功）</h3>' + auditTable(c.id) + '</div>';
    h += '</div>';
    return h;
  }
  function stdVersions(s) {
    const snaps = s.ruleSnapshots || [];
    return '<div class="stack"><div class="card"><h3>契约版本与规则版本</h3><div class="kv"><dt>契约版本</dt><dd>' + esc(s.contractVersion) + '</dd><dt>当前规则版本</dt><dd>' + U.stdRuleVersion(s) + '</dd></div>' +
      '<div class="table-wrap" style="margin-top:8px"><table class="table"><thead><tr><th>规则版本</th><th>保存时间</th><th>规则数</th></tr></thead><tbody>' +
      (snaps.length ? snaps.map((x) => '<tr><td>' + x.ruleVersion + '</td><td>' + esc(U.fmtTime(x.savedAt)) + '</td><td>' + x.rules.length + '</td></tr>').join('') : '<tr><td colspan="3" class="muted">暂无快照（保存规则顺序后生成）</td></tr>') + '</tbody></table></div></div>' +
      '<div class="card"><h3>审计记录</h3>' + auditTable(s.id) + '</div></div>';
  }
  A['ver-new'] = function (d) {
    ui.openModal({
      title: '新建版本草稿', okText: '创建',
      html: '<div class="stack">' + ui.field('说明', 'vernew.note', { def: '修订草稿' }) +
        '<div class="note">新版本从草稿开始；发布前需完成测试并人工发布，发布时可显式声明替代关系（不按版本号猜测）。</div></div>',
      onOk: function (v) {
        const r = U.createVersionDraft(d.id, v.note);
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('vernew');
        ui.toast('已创建草稿 ' + r.version.version, 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };
  A['ver-submit'] = function (d) {
    const r = U.submitVersion(d.id, d.ver);
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast('已提交待确认', 'ok');
    ui.render({ keepScroll: true });
  };
  A['ver-publish'] = function (d) {
    const c = U.cap(d.id);
    const cands = (c.versions || []).filter((x) => x.state === 'published');
    const imp = U.impactOf(d.id, d.ver);
    const gate = U.admissionGate(d.id, d.ver);
    let h = '<div class="stack"><div class="note">发布为人工动作；需要该版本的测试记录作为证据，测试结束不会自动发布。</div>' +
      '<div class="note ' + (gate.ok ? 'ok' : 'err') + '"><b>发布校验（证据闸门）：' + (gate.ok ? '通过' : '不通过') + '</b><br>' +
      esc(gate.ok
        ? ('证据 ' + gate.evidence.testId + ' · ' + gate.evidence.label + ' · 覆盖实例 ' + (gate.evidence.covered || []).length + ' 个 · 有效至 ' + U.fmtTime(gate.evidence.validUntil) + (gate.evidence.callReverifyRequired ? ' · 调用待复验' : ''))
        : gate.reason) +
      '<br>核验项：必需项、证据有效期、版本、适用实例、测试范围与证据等级；模拟/沙箱演练、过期、待核实、必需调用取消或跳过、未覆盖实例均不通过。</div>' +
      '<div class="small">发布后受影响的引用（按当前版本分析）：直接 ' + imp.direct.length + ' 条、间接 ' + imp.indirect.length + ' 条；已有引用锁定版本不会自动改变。</div>' +
      (cands.length ? ui.field('显式声明替代关系（可选）', 'publish.supersedes', { options: [{ v: '', label: '不声明替代' }].concat(cands.map((x) => ({ v: x.version, label: '替代 ' + x.version }))) }) : '<div class="small muted">当前没有可被替代的已发布版本。</div>') +
      '<div class="note warn">不声明替代关系时，旧版本保持已发布状态；已替代必须有明确替代关系，不能凭版本号猜测。全部校验通过后才提交变更：校验失败时版本状态、当前指针、引用与证据均不变，也不会因后续其他操作被写入。</div></div>';
    ui.openModal({
      title: '发布 ' + d.ver + ' · ' + c.name, wide: true, okText: '人工发布', html: h,
      onOk: function (v) {
        const r = U.publishVersion(d.id, d.ver, { supersedes: v.supersedes || null });
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('publish');
        ui.toast('已发布 ' + d.ver, 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };
  A['ver-deprecate'] = function (d) {
    ui.confirm({
      title: '标记为基线已弃用', okText: '标记',
      html: '<div class="note warn">基线 deprecated 原义：禁止新选用、新增引用与调用（本原型一律阻断，不得笼统放开）。本原型不把它改名为「已替代」；正式接口缺少替代关系时列为待补。</div>' + ui.field('说明', 'deprecate.note'),
      onOk: function (v) {
        const r = U.markBaselineDeprecated(d.id, d.ver, v.note);
        if (!r.ok) { ui.toast(r.reason, 'err'); return; }
        ui.clearUnsaved('deprecate');
        ui.toast('已标记为基线已弃用', 'ok');
        ui.render({ keepScroll: true });
      }
    });
  };
  A['ver-disable'] = function (d) {
    const imp = U.impactOf(d.id, d.ver);
    let h = '<div class="stack"><div class="note warn">停用后禁止新绑定与新调用，历史记录保留；停用前展示仍在使用的引用与影响。</div>' +
      '<div class="small">仍在使用的直接引用 ' + imp.direct.length + ' 条：' + esc(imp.direct.map((r) => r.assetId + '（' + r.version + '）').join('、') || '无') + '</div>' +
      '<div class="small">间接引用 ' + imp.indirect.length + ' 条：' + esc(imp.indirect.map((r) => r.assetId).join('、') || '无') + '</div>' +
      '<div class="note">' + esc(imp.unverified) + '</div>' + ui.field('停用原因', 'disable.note') + '</div>';
    ui.openModal({
      title: '停用 ' + d.ver, wide: true, okText: '确认停用', html: h,
      onOk: function (v) {
        const r = U.disableVersion(d.id, d.ver, v.note);
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('disable');
        ui.toast('已停用 ' + d.ver, 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };

  /* ---- 拖动排序（规则优先级） ---- */
  let dragId = null;
  document.addEventListener('dragstart', function (e) {
    const row = e.target.closest ? e.target.closest('.rule-row[data-rule]') : null;
    if (!row) return;
    dragId = row.getAttribute('data-rule');
    row.classList.add('dragging');
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  });
  document.addEventListener('dragend', function (e) {
    const row = e.target.closest ? e.target.closest('.rule-row[data-rule]') : null;
    if (row) row.classList.remove('dragging');
  });
  document.addEventListener('dragover', function (e) {
    const row = e.target.closest ? e.target.closest('.rule-row[data-rule]') : null;
    if (row && dragId) e.preventDefault();
  });
  document.addEventListener('drop', function (e) {
    const row = e.target.closest ? e.target.closest('.rule-row[data-rule]') : null;
    if (!row || !dragId) return;
    e.preventDefault();
    const targetId = row.getAttribute('data-rule');
    const r = U.rule(dragId);
    dragId = null;
    if (!r || targetId === r.id) return;
    const ids = U.rulesOf(r.standardId).map((x) => x.id);
    const from = ids.indexOf(r.id);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, r.id);
    const res = U.reorderRules(r.standardId, ids);
    if (!res.ok) { ui.toast(res.reason, 'err'); return; }
    ui.toast('已按拖动结果保存顺序（规则版本 ' + res.ruleVersion + '）' + (res.overlaps.length ? '，存在 ' + res.overlaps.length + ' 处重叠' : ''), 'ok');
    ui.render({ keepScroll: true });
  });
})();
