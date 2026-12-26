/* 统一能力中心 · 三菜单交互原型 v1.2 · 调用记录（v1.2：列表顶部新增「真实调用追溯」区块，由 ui-real-trace.js 提供）
 * 列表按一次逻辑调用展示；详情抽屉串联策略/流程/节点、标准能力、路由版本、具体能力版本、实例与回执，
 * 逐次展开 trace 下的 attempt。历史回放只读当时快照，不重新执行、不新增作业。
 * 记录来源为隔离演练，与正式调用区分；正式调用记录需由正式后端提供，本原型不产生。
 */
(function () {
  'use strict';
  const U = window.UCCP;
  const ui = U.ui;
  const esc = U.esc;
  const A = U.actions;

  function rows() {
    const f = ui.V.calls;
    const q = (f.q || '').trim().toLowerCase();
    return U.state.calls.slice().reverse().filter(function (r) {
      if (f.result && r.result !== f.result) return false;
      if (f.binding && r.binding !== f.binding) return false;
      if (q) {
        const hay = [r.id, r.traceId, r.consumer && r.consumer.assetId, r.snapshot && r.snapshot.capabilityName, r.snapshot && r.snapshot.instanceName].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }
  function capLabel(r) {
    if (r.snapshot && r.snapshot.capabilityName) return r.snapshot.capabilityName + ' · ' + (r.snapshot.version || r.version || '—');
    if (r.capabilityId) return U.capName(r.capabilityId) + ' · ' + (r.version || '—') + '（快照缺失，按现存标识显示）';
    return '（未确定具体能力）';
  }
  function instLabel(r) {
    if (r.snapshot && r.snapshot.instanceName) return r.snapshot.instanceName;
    if (r.instanceId) return U.instName(r.instanceId) + '（快照缺失）';
    return '—';
  }

  U.views.calls = function (root) {
    const f = ui.V.calls;
    const list = rows();
    /* v1.2：真实调用追溯区块（隔离 UCC 只读，见 ui-real-trace.js）。离线打开时不发请求、不显示模拟数据代替。 */
    let h = (U.realTrace && U.realTrace.sectionHtml) ? U.realTrace.sectionHtml() : '';
    h += '<div class="section-title">模拟与隔离演练记录（本原型内，不连接真实系统）</div>' +
      '<div class="note">以下调用记录仅来自本原型内的<b>隔离演练</b>（浏览器本地模拟），与上方「真实调用追溯」不是同一数据源；演练不会连接任何真实系统。正式调用记录需由正式后端提供，本原型不产生。</div>' +
      '<div class="filters" style="margin-top:10px">' +
      '<label class="field" style="min-width:200px"><span>搜索</span><input class="input" data-oninput="calls-q" value="' + esc(f.q) + '" placeholder="记录 / trace / 引用方 / 能力"></label>' +
      '<label class="field"><span>结果</span><select class="select" data-onchange="calls-set" data-key="result">' +
      '<option value="">全部</option><option value="success"' + (f.result === 'success' ? ' selected' : '') + '>成功</option>' +
      '<option value="degraded_success"' + (f.result === 'degraded_success' ? ' selected' : '') + '>降级成功</option>' +
      '<option value="failed"' + (f.result === 'failed' ? ' selected' : '') + '>失败</option>' +
      '<option value="unknown"' + (f.result === 'unknown' ? ' selected' : '') + '>结果未知</option></select></label>' +
      '<label class="field"><span>绑定方式</span><select class="select" data-onchange="calls-set" data-key="binding">' +
      '<option value="">全部</option><option value="direct"' + (f.binding === 'direct' ? ' selected' : '') + '>直接绑定</option>' +
      '<option value="abstract"' + (f.binding === 'abstract' ? ' selected' : '') + '>抽象绑定</option></select></label>' +
      '<span style="flex:1"></span>' +
      '<button class="btn primary" data-act="call-drill">发起隔离演练</button></div>';
    if (!list.length) {
      h += '<div class="empty">当前没有调用记录。<br><span class="small">可通过「发起隔离演练」按引用产生记录；空库不会自动填充。</span></div>';
    } else {
      h += '<div class="table-wrap"><table class="table"><thead><tr><th>时间</th><th>能力及版本</th><th>来源</th><th>实际实例</th><th>结果</th><th>尝试</th><th>耗时</th><th>操作</th></tr></thead><tbody>' +
        list.map(function (r) {
          return '<tr class="clickable" data-act="call-open" data-id="' + r.id + '">' +
            '<td>' + esc(U.fmtTime(r.at)) + '<br><span class="mono muted">' + esc(r.id) + '</span></td>' +
            '<td>' + esc(capLabel(r)) + '</td>' +
            '<td>' + esc(r.consumer.module) + ' · ' + esc(r.consumer.assetId) + esc(r.consumer.assetVersion || '') + (r.consumer.nodeId ? ' · ' + esc(r.consumer.nodeId) : '') + '<br><span class="badge b-gray">' + esc(U.label('binding', r.binding)) + '</span> <span class="badge b-amber">隔离演练</span></td>' +
            '<td>' + esc(instLabel(r)) + '</td>' +
            '<td>' + ui.resultBadge(r.result) + '</td>' +
            '<td>' + r.attempts.length + ' 次</td>' +
            '<td>' + esc(ui.fmtDur(r.durationMs)) + '</td>' +
            '<td><button class="btn small" data-act="call-open" data-id="' + r.id + '">详情</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    root.innerHTML = h;
    if (U.realTrace && U.realTrace.afterRender) U.realTrace.afterRender();
    if (ui.V.calls.sel) { const rec = U.by(U.state.calls, ui.V.calls.sel); if (rec) openDrawer(rec); }
  };
  A['calls-q'] = function (d, el) { ui.V.calls.q = el.value; ui.saveView(); ui.render({ keepScroll: true }); };
  A['calls-set'] = function (d, el) { ui.V.calls[d.key] = el.value; ui.saveView(); ui.render({ keepScroll: true }); };

  /* ---------- 详情抽屉 ---------- */
  function attemptHtml(a, i) {
    const cls = a.result === 'success' ? 'ok' : (a.result === 'blocked' || a.result === 'failed' ? 'bad' : 'warn');
    return '<div class="attempt ' + cls + '"><div class="row tight"><span class="badge b-gray">attempt ' + a.n + '</span>' +
      (a.downgrade ? '<span class="badge b-teal">降级</span>' : '') +
      (a.superseded ? '<span class="badge b-blue">按锁定版本调用已替代版本</span>' : '') +
      (a.result === 'blocked' ? '<span class="badge b-red">未派发</span>' : '') +
      '<span class="badge ' + (a.result === 'success' ? 'b-green' : (a.result === 'blocked' ? 'b-red' : 'b-amber')) + '">' + esc({ success: '成功', blocked: '被阻断', failed: '失败', unknown: '结果未知' }[a.result] || a.result) + '</span>' +
      '<span class="small muted">耗时 ' + esc(ui.fmtDur(a.durationMs)) + '</span></div>' +
      '<div class="small" style="margin-top:4px">实际目标：' + esc(a.capabilityId ? U.capName(a.capabilityId) : '（无）') + (a.version ? ' · ' + esc(a.version) : '') + (a.instanceId ? ' · 实例 ' + esc(U.instName(a.instanceId)) : '') + (a.authConfigId ? ' · 认证 ' + esc(a.authConfigId) : '') + '</div>' +
      '<div class="small">原因：' + esc(a.reason || '—') + (a.blockCode ? ' <span class="mono muted">' + esc(a.blockCode) + '</span>' : '') + '</div>' +
      (a.operationId ? '<div class="small mono muted">操作号 ' + esc(a.operationId) + (a.receiptId ? ' · 回执 ' + esc(a.receiptId) : ' · 无回执') + '</div>' : '') +
      '</div>';
  }
  function chainHtml(r) {
    const std = r.standardId ? U.std(r.standardId) : null;
    const rule = r.ruleId ? U.rule(r.ruleId) : null;
    const cap = r.capabilityId ? U.cap(r.capabilityId) : null;
    const inst = r.instanceId ? U.inst(r.instanceId) : null;
    const auth = inst && r.authConfigId ? U.auth(inst, r.authConfigId) : null;
    let h = '<div class="graph">';
    h += '<div class="lane"><span>引用方</span><div class="node">' + esc(r.consumer.module) + ' · ' + esc(r.consumer.assetType || '') + '「' + esc(r.consumer.assetId) + '」' + esc(r.consumer.assetVersion || '') + (r.consumer.nodeId ? ' · 节点 ' + esc(r.consumer.nodeId) : '') +
      '<div class="small muted">本原型未接入该模块页面：仅展示记录中的引用方标识，不提供跳转（边界说明，不做空跳转）。</div></div></div>';
    h += '<div class="lane"><span>绑定方式</span><div class="node">' + esc(U.label('binding', r.binding)) + '</div></div>';
    if (r.binding === 'abstract') {
      h += '<div class="lane"><span>标准能力</span><div class="node">' + esc(std ? std.name : '（缺失）') + (std ? ' · 契约 ' + esc(std.contractVersion) : '') + '</div></div>';
      h += '<div class="lane"><span>路由规则</span><div class="node">' + esc(rule ? rule.name : (r.snapshot && r.snapshot.ruleName ? r.snapshot.ruleName : '（无匹配）')) + ' · 规则版本 ' + esc(r.ruleVersion || (r.snapshot && r.snapshot.ruleVersion) || '—') + '</div></div>';
    } else {
      h += '<div class="lane"><span>标准能力</span><div class="node dim">直接绑定：省略标准能力与路由环节</div></div>';
    }
    h += '<div class="lane"><span>具体能力</span><div class="node hit">' + esc(cap ? cap.name : (r.snapshot && r.snapshot.capabilityName ? r.snapshot.capabilityName : '（未确定）')) + ' · ' + esc(r.version || '—') +
      (cap ? ' <button class="btn small" data-act="call-jump-cap" data-cap="' + cap.id + '" data-call="' + r.id + '">查看能力</button>' : '') + '</div></div>';
    h += '<div class="lane"><span>实例与认证</span><div class="node">' + esc(inst ? inst.name : (r.snapshot && r.snapshot.instanceName ? r.snapshot.instanceName : '—')) + (auth ? ' · 认证 ' + esc(auth.name) : (r.authConfigId ? ' · 认证 ' + esc(r.authConfigId) : '')) +
      (inst ? ' <button class="btn small" data-act="call-jump-inst" data-inst="' + inst.id + '" data-call="' + r.id + '">查看实例</button>' : '') + '</div></div>';
    h += '</div>';
    return h;
  }
  function auditHtml(r) {
    const list = U.state.audit.filter((e) => (r.auditSeqs || []).indexOf(e.seq) >= 0 || e.objectId === r.id);
    if (!list.length) return '<div class="empty small">暂无审计依据</div>';
    return '<div class="table-wrap"><table class="table"><thead><tr><th>序号</th><th>时间</th><th>动作</th><th>说明</th></tr></thead><tbody>' +
      list.map((e) => '<tr><td>' + e.seq + '</td><td>' + esc(U.fmtTime(e.at)) + '</td><td class="mono">' + esc(e.action) + '</td><td class="small">' + esc(e.diff ? U.canon(e.diff).slice(0, 180) : '') + '</td></tr>').join('') + '</tbody></table></div>';
  }
  function replayHtml(r) {
    const rep = ui.V.lastReplay && ui.V.lastReplay.callId === r.id ? ui.V.lastReplay : null;
    if (!rep) return '';
    let h = '<div class="section-title">历史回放（只读当时快照）</div><div class="card tight">';
    if (rep.missing) {
      h += '<div class="note err">' + esc(rep.notice) + '</div>' +
        '<div class="small" style="margin-top:6px">现存证据：尝试记录 ' + r.attempts.length + ' 条、审计依据 ' + (r.auditSeqs || []).length + ' 条。缺失快照时<b>不取现值</b>代替当时版本。</div>';
    } else {
      const s = rep.view;
      h += '<div class="kv"><dt>能力（当时）</dt><dd>' + esc(s.capabilityName || '—') + ' · ' + esc(s.version || '—') + (s.versionState ? ' · 版本状态（当时）' + esc(U.label('versionStates', s.versionState)) : '') + '</dd>' +
        '<dt>实例（当时）</dt><dd>' + esc(s.instanceName || '—') + '</dd>' +
        '<dt>认证配置（当时）</dt><dd>' + esc(s.authConfigName || '—') + '</dd>' +
        '<dt>路由（当时）</dt><dd>' + esc(s.ruleName || '（直接绑定）') + ' · 规则版本 ' + esc(s.ruleVersion || '—') + '</dd>' +
        '<dt>契约摘要</dt><dd class="mono">' + esc(s.contractDigest || '—') + '</dd>' +
        '<dt>数据范围</dt><dd>' + esc(s.dataScope || '—') + '</dd>' +
        '<dt>业务口径</dt><dd>' + esc(s.caliber || '—') + '</dd>' +
        '<dt>快照时间</dt><dd>' + esc(U.fmtTime(s.capturedAt)) + '</dd></div>';
    }
    h += '<div class="note ok" style="margin-top:8px">回放不重新执行写入、不新增作业：调用记录 ' + rep.callsBefore + ' → ' + rep.callsAfter + ' 条，测试任务 ' + rep.testsBefore + ' → ' + rep.testsAfter + ' 条；审计新增一条回放查看记录（序号 ' + rep.auditSeq + '）。</div></div>';
    return h;
  }
  function openDrawer(r) {
    ui.V.calls.sel = r.id;
    ui.saveView();
    const unknown = r.attempts.find((a) => a.result === 'unknown');
    let h = '<div class="stack">';
    h += '<div class="card tight"><div class="row">' + ui.resultBadge(r.result) + '<span class="badge b-amber">隔离演练</span><span class="badge b-gray">trace ' + esc(r.traceId) + '</span>' +
      '<span class="small muted">' + esc(U.fmtTime(r.at)) + ' · 耗时 ' + esc(ui.fmtDur(r.durationMs)) + '</span></div>' +
      '<div class="small" style="margin-top:6px">' + esc(r.note || '') + '</div></div>';
    h += '<div class="section-title">链路（仅串联实际存在的环节）</div>' + chainHtml(r);
    h += '<div class="section-title">尝试（初次执行、重试与降级分别保留）</div>' + r.attempts.map(attemptHtml).join('');
    if (unknown) {
      h += '<div class="note warn">存在结果未知的尝试：优先核实原执行结果，禁止直接重试或切换。' +
        '<button class="btn small" data-act="call-verify" data-id="' + r.id + '">按原操作号核实</button></div>';
    }
    if (r.params && Object.keys(r.params).length) {
      h += '<div class="section-title">关键参数摘要</div><div class="card tight"><div class="kv">' +
        Object.keys(r.params).map((k) => '<dt>' + esc(k) + '</dt><dd>' + esc(r.params[k]) + '</dd>').join('') + '</div></div>';
    }
    h += '<div class="row"><button class="btn" data-act="call-replay" data-id="' + r.id + '">历史回放</button>' +
      '<span class="small muted">回放只读当时快照；快照缺失时明确提示，不以当前数据代替。</span></div>';
    h += replayHtml(r);
    h += '<div class="section-title">审计依据（辅助证据，不能据此推断执行成功）</div>' + auditHtml(r);
    h += '<div class="note">凭据不入记录、日志与快照；敏感字段脱敏。本原型不产生正式调用记录。</div>';
    h += '</div>';
    ui.openDrawer({
      title: '调用详情 · ' + r.id, html: h,
      onClose: function () { ui.V.calls.sel = null; ui.saveView(); }
    });
  }
  A['call-open'] = function (d) {
    const r = U.by(U.state.calls, d.id);
    if (!r) { ui.toast('记录不存在', 'err'); return; }
    openDrawer(r);
  };
  A['call-replay'] = function (d) {
    const callsBefore = U.state.calls.length;
    const testsBefore = U.state.tests.length;
    const res = U.replayCall(d.id);
    if (!res.ok) { ui.toast(res.reason, 'err'); return; }
    const last = U.state.audit[U.state.audit.length - 1];
    ui.V.lastReplay = { callId: d.id, missing: !!res.missing, notice: res.notice || '', view: res.view || null, callsBefore: callsBefore, callsAfter: U.state.calls.length, testsBefore: testsBefore, testsAfter: U.state.tests.length, auditSeq: last ? last.seq : null };
    ui.saveView();
    const r = U.by(U.state.calls, d.id);
    openDrawer(r);
  };
  A['call-verify'] = function (d) {
    const res = U.verifyCallUnknown(d.id);
    if (!res.ok) { ui.toast(res.reason, 'err'); return; }
    ui.toast(res.found ? '已核实到回执' : '未查到回执：保持结果未知，不重发、不切换', res.found ? 'ok' : 'err');
    const r = U.by(U.state.calls, d.id);
    if (r) openDrawer(r);
  };
  A['call-jump-cap'] = function (d) {
    ui.V.returnTo = { menu: 'calls', callId: d.call };
    ui.saveView();
    ui.closeDrawer();
    ui.openDetail('concrete', d.cap, 'impl');
  };
  A['call-jump-inst'] = function (d) {
    ui.V.returnTo = { menu: 'calls', callId: d.call };
    ui.V.providers.sel = d.inst;
    ui.saveView();
    ui.closeDrawer();
    ui.go('providers');
  };
  A['calls-return'] = function () {
    const rt = ui.V.returnTo;
    ui.V.returnTo = null;
    ui.V.calls.sel = rt ? rt.callId : null;
    ui.saveView();
    ui.go('calls', { keepSel: true });
  };

  /* ---------- 隔离演练 ---------- */
  A['call-drill'] = function () {
    const refs = U.state.references.filter((r) => r.usageStatus === 'active');
    if (!refs.length) { ui.toast('没有可用引用：请先在能力详情的「引用与影响」中模拟新增绑定', 'err'); return; }
    ui.openModal({
      title: '发起隔离演练', wide: true, okText: '执行演练',
      html: '<div class="stack"><div class="note warn">演练只在原型内计算路由与可调用性，并生成<b>隔离演练</b>记录；不会连接任何真实系统，也不会派发真实写入。写入类引用只做只读演练推演，不执行动作。</div>' +
        ui.field('引用（锁定版本与绑定方式）', 'drill.refId', { options: refs.map((r) => ({ v: r.id, label: r.consumerModule + ' · ' + r.assetId + ' · ' + U.label('binding', r.binding) + ' · ' + U.capName(r.capabilityId) + ' ' + r.version })) }) +
        '<div id="drill-params" class="row"></div>' +
        ui.field('演练假设：结果未知（已派发但无回执）', 'drill.simulateUnknown', { type: 'checkbox', text: '用于验证“结果未知优先核实、不重试不切换”' }) +
        ui.field('演练假设：快照缺失', 'drill.dropSnapshot', { type: 'checkbox', text: '用于验证“缺快照不取现值”' }) +
        ui.field('上游链路标识（可选）', 'drill.upstream', { ph: '例如：trace-upstream-001' }) +
        '<div class="note">要验证降级，请先在「提供方管理」把主目标实例置为异常或人工停用，再执行演练；降级只在备用已启用、契约兼容、数据范围与业务口径一致时发生。</div></div>',
      onOk: function (v) {
        const params = {};
        document.querySelectorAll('#drill-params [data-drill-param]').forEach(function (el) { params[el.getAttribute('data-drill-param')] = el.value; });
        const res = U.simulateCall({ refId: v.refId, params: params, simulateUnknown: !!v.simulateUnknown, dropSnapshot: !!v.dropSnapshot, upstream: v.upstream || null });
        if (!res.ok) { ui.toast(res.reason, 'err'); return false; }
        ui.clearUnsaved('drill');
        ui.toast('演练完成：' + res.call.attempts.length + ' 次尝试，结果 ' + res.call.result, res.call.result === 'failed' ? 'err' : 'ok');
        ui.V.calls.sel = res.call.id;
        ui.saveView();
        ui.render({ top: true });
        return true;
      }
    });
    const refSel = document.querySelector('#modal-root select[data-uk="drill.refId"]');
    function fillParams() {
      const box = document.getElementById('drill-params');
      if (!box || !refSel) return;
      const ref = U.ref(refSel.value);
      if (!ref || ref.binding !== 'abstract') { box.innerHTML = '<span class="small muted">直接绑定：无需路由参数</span>'; return; }
      const fields = U.ruleFields(ref.standardId);
      box.innerHTML = fields.map((f) => '<label class="field"><span>' + esc(f.field) + '</span><input class="input" data-drill-param="' + esc(f.field) + '" placeholder="可选值：' + esc(f.values.join(' / ')) + '"></label>').join('');
    }
    if (refSel) refSel.addEventListener('change', fillParams);
    fillParams();
  };
})();
