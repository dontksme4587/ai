/* 统一能力中心 · 三菜单交互原型 v1.0 · 提供方管理
 * 左侧提供方列表、右侧实例卡片；实例维护连接地址、环境、认证配置与健康检查。
 * 修改默认认证只影响新建绑定；认证失效只影响依赖该配置的调用；人工停用不随故障恢复。
 */
(function () {
  'use strict';
  const U = window.UCCP;
  const ui = U.ui;
  const esc = U.esc;
  const A = U.actions;

  function providerList() {
    const st = U.state;
    if (!st.providers.length) {
      return '<div class="empty small">暂无提供方。<br>空库不会自动填充演示数据。</div>';
    }
    return '<div class="stack">' + st.providers.map(function (p) {
      const insts = st.instances.filter((i) => i.providerId === p.id);
      const abn = insts.filter((i) => i.health === 'abnormal' || i.manualDisabled || (i.circuit && i.circuit.state === 'open')).length;
      return '<div class="list-item' + (ui.V.providers.sel === p.id ? ' active' : '') + '" data-act="prov-sel" data-id="' + p.id + '">' +
        '<b>' + esc(p.name) + '</b><div class="small muted">' + esc(p.type || '—') + ' · ' + esc(p.systemName || '—') + '</div>' +
        '<div class="row tight small" style="margin-top:4px"><span class="badge b-gray">实例 ' + insts.length + '</span>' + (abn ? '<span class="badge b-red">需关注 ' + abn + '</span>' : '') + '</div></div>';
    }).join('') + '</div>';
  }

  function authRow(inst, a) {
    const imp = U.authImpact(inst.id, a.id);
    const rot = a.rotation || { state: 'none' };
    let ops = '';
    if (!a.isDefault) ops += '<button class="btn small" data-act="auth-default" data-inst="' + inst.id + '" data-auth="' + a.id + '">设为默认</button> ';
    if (rot.state === 'pending_verify') {
      ops += '<button class="btn small" data-act="auth-rot-finish" data-inst="' + inst.id + '" data-auth="' + a.id + '" data-pass="1">复验通过</button> ' +
        '<button class="btn small" data-act="auth-rot-finish" data-inst="' + inst.id + '" data-auth="' + a.id + '" data-pass="0">复验失败</button> ';
    } else {
      ops += '<button class="btn small" data-act="auth-rot-start" data-inst="' + inst.id + '" data-auth="' + a.id + '">模拟轮换</button> ';
    }
    if (a.status === 'valid') ops += '<button class="btn small danger" data-act="auth-invalidate" data-inst="' + inst.id + '" data-auth="' + a.id + '">模拟失效</button> ';
    else ops += '<button class="btn small" data-act="auth-restore" data-inst="' + inst.id + '" data-auth="' + a.id + '">复验恢复</button> ';
    ops += '<button class="btn small" data-act="auth-change-account" data-inst="' + inst.id + '" data-auth="' + a.id + '">更换账号</button>';
    return '<tr><td><b>' + esc(a.name) + '</b>' + (a.isDefault ? ' <span class="badge b-blue">默认</span>' : '') + '<br><span class="mono muted">' + esc(a.id) + '</span></td>' +
      '<td>' + esc(U.label('authKinds', a.kind)) + '<br><span class="mono muted">账号 ' + esc(a.accountRef || '—') + '</span><br><span class="mono muted">凭证 ' + esc(a.credentialRef || '—') + '</span></td>' +
      '<td>' + (a.status === 'valid' ? '<span class="badge b-green">有效</span>' : '<span class="badge b-red">失效</span>') +
      (a.invalidReason ? '<br><span class="small">' + esc(a.invalidReason) + '</span>' : '') +
      (rot.state === 'pending_verify' ? '<br><span class="badge b-amber">新凭证待复验</span>' : '') +
      (rot.state === 'failed' ? '<br><span class="badge b-amber">轮换复验失败：' + esc(rot.failReason || '') + '</span>' : '') +
      (rot.state === 'verified' ? '<br><span class="badge b-green">轮换已切换</span>' : '') + '</td>' +
      '<td class="small">能力 ' + imp.capabilities.length + ' · 引用 ' + imp.refCount + '</td>' +
      '<td>' + ops + '</td></tr>';
  }

  function instanceCard(inst) {
    const caps = U.state.capabilities.filter((c) => (c.deployments || []).some((d) => d.instanceId === inst.id));
    const circuit = inst.circuit || { state: 'closed' };
    const adv = inst.advanced || {};
    let h = '<div class="card"><div class="row"><h3>' + esc(inst.name) + '</h3>' + ui.healthBadge(inst.manualDisabled ? 'disabled' : (inst.health === 'abnormal' ? 'abnormal' : 'normal')) +
      '<span class="badge b-gray">' + esc(U.label('envs', inst.env)) + '</span>' +
      (circuit.state === 'open' ? '<span class="badge b-red">已熔断</span>' : '') +
      (inst.manualDisabled ? '<span class="badge b-gray">人工停用</span>' : '') +
      '<span style="flex:1"></span><button class="btn small" data-act="inst-edit" data-inst="' + inst.id + '">编辑</button></div>' +
      '<div class="small muted mono" style="margin-top:2px">' + esc(inst.endpoint || '（未填写连接地址）') + '</div>' +
      '<div class="row tight small" style="margin-top:6px"><span class="badge b-gray">认证配置 ' + (inst.authConfigs || []).length + '</span>' +
      '<span class="badge b-gray">绑定能力 ' + caps.length + '</span>' +
      '<span class="badge b-gray">连续异常 ' + (circuit.failCount || 0) + ' / 阈值 ' + (circuit.threshold || 3) + '</span>' +
      (inst.healthCheck && inst.healthCheck.lastAt ? '<span class="badge b-gray">最近检查 ' + esc(U.fmtTime(inst.healthCheck.lastAt)) + ' · ' + esc(inst.healthCheck.result === 'ok' ? '通过' : '失败') + '</span>' : '') + '</div>';
    if (inst.manualDisabled) h += '<div class="note" style="margin-top:6px">人工停用：' + esc(inst.manualDisabledReason || '未填写原因') + '（' + esc(U.fmtTime(inst.manualDisabledAt)) + '）。人工停用不得随故障恢复自动解除。</div>';
    if (circuit.state === 'open') h += '<div class="note err" style="margin-top:6px">已熔断：' + esc(circuit.reason || '') + '。按探测间隔自动探测，仅在故障消除、检测通过且满足准入条件后解除；恢复不补跑历史失败任务。</div>';
    h += '<div class="row" style="margin-top:8px">' +
      '<button class="btn small" data-act="inst-health" data-inst="' + inst.id + '" data-result="ok">健康检查：正常</button>' +
      '<button class="btn small" data-act="inst-health" data-inst="' + inst.id + '" data-result="fail">健康检查：异常</button>' +
      (inst.manualDisabled ? '<button class="btn small" data-act="inst-manual" data-inst="' + inst.id + '" data-off="0">人工恢复</button>'
        : '<button class="btn small danger" data-act="inst-manual" data-inst="' + inst.id + '" data-off="1">人工停用</button>') +
      '<button class="btn small" data-act="auth-new" data-inst="' + inst.id + '">新增认证配置</button></div>';
    h += '<div class="section-title">认证配置（技术连接配置，独立于平台角色权限；不记录凭证明文）</div>';
    if (!(inst.authConfigs || []).length) h += '<div class="empty small">尚无认证配置</div>';
    else h += '<div class="table-wrap"><table class="table"><thead><tr><th>配置</th><th>类型与引用</th><th>状态</th><th>影响</th><th>操作</th></tr></thead><tbody>' + (inst.authConfigs || []).map((a) => authRow(inst, a)).join('') + '</tbody></table></div>';
    h += '<details class="adv" style="margin-top:8px"><summary>高级设置（默认收起）</summary><div class="row">' +
      ui.field('探测间隔（秒）', 'adv_' + inst.id + '.probeIntervalSec', { type: 'number', def: adv.probeIntervalSec || 300 }) +
      ui.field('熔断阈值（连续异常次数）', 'adv_' + inst.id + '.failThreshold', { type: 'number', def: adv.failThreshold || 3 }) +
      ui.field('故障消除后自动恢复', 'adv_' + inst.id + '.autoRecover', { type: 'checkbox', text: '允许自动恢复', def: adv.autoRecover !== false }) +
      ui.field('演练响应延迟（毫秒，用于验证慢项进度）', 'adv_' + inst.id + '.simulatedLatencyMs', { type: 'number', def: adv.simulatedLatencyMs === undefined ? 600 : adv.simulatedLatencyMs }) +
      ui.field('沙箱写入演练结果', 'adv_' + inst.id + '.simulatedWriteOutcome', { options: [{ v: 'success', label: '成功并取得回执' }, { v: 'fail', label: '失败并取得回执' }, { v: 'timeout', label: '结果未知（无回执）' }], def: adv.simulatedWriteOutcome || 'success' }) +
      '<button class="btn small" data-act="inst-adv-save" data-inst="' + inst.id + '">保存高级设置</button></div></details>';
    h += '</div>';
    return h;
  }

  U.views.providers = function (root) {
    const st = U.state;
    let sel = ui.V.providers.sel;
    let p = sel ? U.prov(sel) : null;
    if (!p && st.providers.length) { p = st.providers[0]; ui.V.providers.sel = p.id; sel = p.id; }
    let h = '<div class="split"><div><div class="row" style="margin-bottom:8px"><b>提供方</b><span style="flex:1"></span><button class="btn small primary" data-act="prov-new">新建提供方</button></div>' + providerList() + '</div><div>';
    if (ui.V.returnTo && ui.V.returnTo.menu === 'calls') h = '<div class="row" style="margin-bottom:8px"><button class="btn small" data-act="calls-return">← 返回调用记录</button></div>' + h;
    if (!p) {
      h += '<div class="empty">请选择或新建一个提供方。<br><span class="small">提供方维护名称、类型、说明与通用连接方式；实例维护连接地址、环境类型、认证配置与健康检查。</span></div>';
    } else {
      const insts = st.instances.filter((i) => i.providerId === p.id);
      h += '<div class="card" style="margin-bottom:10px"><div class="row"><h3>' + esc(p.name) + '</h3><span class="badge b-gray">' + esc(p.type || '—') + '</span><span class="badge b-gray">修订 ' + (p.revision || 1) + '</span>' +
        '<span style="flex:1"></span><button class="btn small" data-act="prov-edit" data-id="' + p.id + '">编辑</button>' +
        '<button class="btn small primary" data-act="inst-new" data-prov="' + p.id + '">新建实例</button></div>' +
        '<div class="kv" style="margin-top:6px"><dt>系统名称</dt><dd>' + esc(p.systemName || '—') + '</dd><dt>维护方</dt><dd>' + esc(p.maintainer || '—') + '</dd><dt>通用连接方式</dt><dd>' + esc(p.connection || '—') + '</dd></div></div>';
      if (!insts.length) h += '<div class="empty small">该提供方下暂无实例。</div>';
      else h += '<div class="stack">' + insts.map(instanceCard).join('') + '</div>';
    }
    h += '</div></div>';
    root.innerHTML = h;
  };

  A['prov-sel'] = function (d) { ui.V.providers.sel = d.id; ui.saveView(); ui.render({ keepScroll: true }); };
  A['prov-new'] = function () {
    ui.openModal({
      title: '新建提供方', okText: '创建',
      html: '<div class="stack">' + ui.field('名称', 'provnew.name') + '<div class="row">' + ui.field('类型', 'provnew.type', { def: '内部系统' }) + ui.field('系统名称', 'provnew.systemName') + '</div>' +
        ui.field('维护方', 'provnew.maintainer') + ui.field('通用连接方式', 'provnew.connection', { ph: '例如：内网 HTTPS · 受控网关' }) + '</div>',
      onOk: function (v) {
        if (!v.name || !v.name.trim()) { ui.toast('请填写名称', 'err'); return false; }
        const p = U.addProvider({ name: v.name.trim(), type: v.type, systemName: v.systemName, maintainer: v.maintainer, connection: v.connection });
        ui.clearUnsaved('provnew');
        ui.V.providers.sel = p.id;
        ui.saveView();
        ui.toast('已创建提供方：' + p.name, 'ok');
        ui.render({ top: true });
        return true;
      }
    });
  };
  A['prov-edit'] = function (d) {
    const p = U.prov(d.id);
    ui.openModal({
      title: '编辑提供方 · ' + p.name, okText: '保存',
      html: '<div class="stack">' + ui.field('名称', 'provedit.name', { def: p.name }) + '<div class="row">' + ui.field('类型', 'provedit.type', { def: p.type || '' }) + ui.field('系统名称', 'provedit.systemName', { def: p.systemName || '' }) + '</div>' +
        ui.field('维护方', 'provedit.maintainer', { def: p.maintainer || '' }) + ui.field('通用连接方式', 'provedit.connection', { def: p.connection || '' }) + '</div>',
      onOk: function (v) {
        const r = U.updateProvider(d.id, v);
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('provedit');
        ui.toast('已保存', 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };
  A['inst-new'] = function (d) {
    ui.openModal({
      title: '新建实例', okText: '创建',
      html: '<div class="stack">' + ui.field('实例名称', 'instnew.name') + '<div class="row">' + ui.field('环境类型', 'instnew.env', { options: U.ENUM.envs, def: 'production' }) + '</div>' +
        ui.field('连接地址', 'instnew.endpoint', { ph: 'https://...' }) + '</div>',
      onOk: function (v) {
        if (!v.name || !v.name.trim()) { ui.toast('请填写实例名称', 'err'); return false; }
        const inst = U.addInstance({ providerId: d.prov, name: v.name.trim(), env: v.env, endpoint: v.endpoint });
        ui.clearUnsaved('instnew');
        ui.toast('已创建实例：' + inst.name, 'ok');
        ui.render({ top: true });
        return true;
      }
    });
  };
  A['inst-edit'] = function (d) {
    const inst = U.inst(d.inst);
    ui.openModal({
      title: '编辑实例 · ' + inst.name, okText: '保存',
      html: '<div class="stack">' + ui.field('实例名称', 'instedit.name', { def: inst.name }) +
        '<div class="row">' + ui.field('环境类型', 'instedit.env', { options: U.ENUM.envs, def: inst.env }) + '</div>' +
        ui.field('连接地址', 'instedit.endpoint', { def: inst.endpoint || '' }) + '</div>',
      onOk: function (v) {
        const r = U.updateInstance(d.inst, v);
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('instedit');
        ui.toast('已保存', 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };
  A['inst-health'] = function (d) {
    const inst = U.inst(d.inst);
    if (d.result === 'ok') {
      const r = U.checkHealth(d.inst, 'ok', null);
      if (!r.ok) { ui.toast(r.reason, 'err'); return; }
      ui.toast(inst.manualDisabled ? '连接恢复，但人工停用不会自动解除' : '健康检查通过', inst.manualDisabled ? '' : 'ok');
      ui.render({ keepScroll: true });
      return;
    }
    ui.openModal({
      title: '记录健康检查异常 · ' + inst.name, okText: '记录异常',
      html: '<div class="stack">' + ui.field('原因', 'healthfail.reason', { def: '连接超时（模拟）' }) +
        '<div class="note warn">连续异常达到阈值将熔断并暂停受影响调用；单套认证异常不会扩大到其他正常配置。熔断不改变版本生命周期。</div></div>',
      onOk: function (v) {
        const r = U.checkHealth(d.inst, 'fail', v.reason);
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('healthfail');
        ui.toast('已记录异常', 'err');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };
  A['inst-manual'] = function (d) {
    const inst = U.inst(d.inst);
    if (d.off === '0') {
      const r = U.setManualDisabled(d.inst, false, null);
      if (!r.ok) { ui.toast(r.reason, 'err'); return; }
      ui.toast('已人工恢复', 'ok');
      ui.render({ keepScroll: true });
      return;
    }
    ui.openModal({
      title: '人工停用 · ' + inst.name, okText: '确认停用',
      html: '<div class="stack">' + ui.field('停用原因', 'manualoff.reason', { def: '计划内维护（模拟）' }) +
        '<div class="note warn">人工停用与故障不同：故障消除后可按探测自动恢复，人工停用不得自动恢复；恢复后允许符合条件的新调用，历史失败任务是否补跑由原调用方决定，能力中心不自行补跑。</div></div>',
      onOk: function (v) {
        const r = U.setManualDisabled(d.inst, true, v.reason);
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('manualoff');
        ui.toast('已人工停用', 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };
  A['inst-adv-save'] = function (d) {
    const vals = ui.readInline('adv_' + d.inst);
    const r = U.updateInstance(d.inst, { advanced: { probeIntervalSec: Number(vals.probeIntervalSec) || 300, failThreshold: Number(vals.failThreshold) || 3, autoRecover: !!vals.autoRecover, simulatedLatencyMs: Number(vals.simulatedLatencyMs), simulatedWriteOutcome: vals.simulatedWriteOutcome } });
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.clearUnsaved('adv_' + d.inst);
    ui.toast('已保存高级设置', 'ok');
    ui.render({ keepScroll: true });
  };
  A['auth-new'] = function (d) {
    ui.openModal({
      title: '新增认证配置', okText: '创建',
      html: '<div class="stack">' + ui.field('配置名称', 'authnew.name') + '<div class="row">' + ui.field('类型', 'authnew.kind', { options: U.ENUM.authKinds, def: 'api_key' }) +
        ui.field('技术账号标识', 'authnew.accountRef', { ph: '例如：svc-stock-read' }) + '</div>' +
        ui.field('凭证引用', 'authnew.credentialRef', { ph: '留空则生成引用占位；不记录明文' }) +
        ui.field('设为默认', 'authnew.isDefault', { type: 'checkbox', text: '作为该实例的默认配置（仅影响新建绑定）' }) + '</div>',
      onOk: function (v) {
        if (!v.name || !v.name.trim()) { ui.toast('请填写配置名称', 'err'); return false; }
        const r = U.addAuthConfig(d.inst, { name: v.name.trim(), kind: v.kind, accountRef: v.accountRef, credentialRef: v.credentialRef || undefined, isDefault: !!v.isDefault });
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('authnew');
        ui.toast('已新增认证配置（仅保存引用，不记录明文）', 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };
  A['auth-default'] = function (d) {
    const r = U.setDefaultAuth(d.inst, d.auth);
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast('已更改默认认证配置：仅影响新建绑定，既有绑定保持原标识', 'ok');
    ui.render({ keepScroll: true });
  };
  A['auth-invalidate'] = function (d) {
    ui.openModal({
      title: '模拟认证失效', okText: '标记失效',
      html: '<div class="stack">' + ui.field('原因', 'authinv.reason', { def: '凭证过期（模拟）' }) +
        '<div class="note warn">失效只阻断依赖该配置的调用，同一实例其他正常配置保留；按第二轮判断是否降级，不擅自换账号或改用默认配置。</div></div>',
      onOk: function (v) {
        const r = U.invalidateAuth(d.inst, d.auth, v.reason);
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('authinv');
        ui.toast('已标记失效：受影响能力 ' + r.impact.capabilities.length + ' 个、引用 ' + r.impact.refCount + ' 条', 'err');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };
  A['auth-restore'] = function (d) {
    const r = U.restoreAuth(d.inst, d.auth);
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast('复验通过，已恢复', 'ok');
    ui.render({ keepScroll: true });
  };
  A['auth-rot-start'] = function (d) {
    const r = U.startRotation(d.inst, d.auth);
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast('已发起同账号凭证轮换：新凭证待复验，暂不切换', 'ok');
    ui.render({ keepScroll: true });
  };
  A['auth-rot-finish'] = function (d) {
    const pass = d.pass === '1';
    const r = U.finishRotation(d.inst, d.auth, pass, pass ? null : '新凭证复验失败（模拟）');
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast(pass ? '复验通过：已切换到新凭证，无须重新发布引用能力' : '复验失败：不启用新凭证，继续使用旧凭证', pass ? 'ok' : 'err');
    ui.render({ keepScroll: true });
  };
  A['auth-change-account'] = function (d) {
    const inst = U.inst(d.inst);
    const auth = U.auth(inst, d.auth);
    const imp = U.authImpact(d.inst, d.auth);
    ui.openModal({
      title: '更换技术账号 · ' + auth.name, wide: true, okText: '确认更换',
      html: '<div class="stack"><div class="note warn">更换技术账号须先列出受影响实例、能力版本及下游引用，人工确认并复验通过后生效；不得借同账号轮换绕过确认。</div>' +
        '<div class="card tight"><b>受影响范围</b><div class="small" style="margin-top:4px">实例：' + esc(inst.name) + '</div>' +
        '<div class="small">能力版本：' + (imp.capabilities.length ? esc(imp.capabilities.map((c) => c.capabilityName + ' ' + c.version).join('、')) : '无') + '</div>' +
        '<div class="small">下游引用：' + imp.refCount + ' 条' + (imp.refCount ? '（' + esc(imp.capabilities.map((c) => c.refs.map((r) => r.assetId).join('、')).join('；')) + '）' : '') + '</div></div>' +
        '<div class="row">' + ui.field('新技术账号标识', 'authacc.accountRef', { def: auth.accountRef || '' }) + ui.field('新凭证引用', 'authacc.credentialRef', { ph: '留空则生成引用占位' }) + '</div>' +
        ui.field('人工确认', 'authacc.confirmed', { type: 'checkbox', text: '我已核对受影响范围并确认更换' }) +
        ui.field('复验', 'authacc.verified', { type: 'checkbox', text: '新账号已复验通过（模拟）' }) + '</div>',
      onOk: function (v) {
        const r = U.changeAccount(d.inst, d.auth, { accountRef: v.accountRef, credentialRef: v.credentialRef || undefined, confirmed: !!v.confirmed, verified: !!v.verified });
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.clearUnsaved('authacc');
        ui.toast('已更换技术账号（受影响能力 ' + r.impact.capabilities.length + ' 个、引用 ' + r.impact.refCount + ' 条）', 'ok');
        ui.render({ keepScroll: true });
        return true;
      }
    });
  };
})();
