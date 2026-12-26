/* 统一能力中心 · 产销滚动计划演示 v1.0 · 调用记录（由 01 演示状态事件投影）
 * 数据来源：同源 GET /demo/v1/state 的 events → U.demo.project() 投影（只读；查询/筛选/详情/回放不新增调用）。
 * 一行 = 一次逻辑调用（trace + 节点/操作号）；详情抽屉按 attempt 逐次展开，并展示命中能力版本、实例、
 * 来源流程与节点、操作号、回执、依据，以及来自 01 消费投影的 strategy 策略正文。
 * 能力目录与调用记录分开：本页不登记能力、不新增作业、不连接原 UCC、不直连 PG、不读取本地夹具。
 */
(function () {
  'use strict';
  const U = window.UCCP;
  const ui = U.ui;
  const esc = U.esc;
  const A = U.actions;

  function demoMeta() { return U.demo ? U.demo.meta() : { connected: false, status: 'idle' }; }

  function rows() {
    const f = ui.V.calls || {};
    const q = (f.q || '').trim().toLowerCase();
    return (U.state.calls || []).slice().reverse().filter(function (r) {
      if (f.result && r.result !== f.result) return false;
      if (f.scenario && r.scenario !== f.scenario) return false;
      if (q) {
        const hay = [r.id, r.traceId, r.key, r.capabilityId, r.rawCapabilityId, r.version, r.instanceId, r.rawInstanceId,
          r.operationId, r.receiptId, r.jobId, r.standardId,
          r.snapshot && r.snapshot.capabilityName, r.snapshot && r.snapshot.instanceName,
          r.consumer && r.consumer.module, r.consumer && r.consumer.assetId, r.consumer && r.consumer.flowRunId,
          r.consumer && r.consumer.nodeId, r.consumer && r.consumer.planVersion,
          r.consumer && r.consumer.material, r.consumer && r.consumer.plant, r.consumer && r.consumer.vendor, r.consumer && r.consumer.weekLabel,
          r.strategy ? r.strategy.id : '', r.strategy ? r.strategy.text : '',
          (r.attempts || []).map(function (a) { return [a.blockCode, a.reason].join(' '); }).join(' ')].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }
  function capLabel(r) {
    const s = r.snapshot || {};
    const name = s.capabilityName || (r.capabilityId && U.cap(r.capabilityId) ? U.cap(r.capabilityId).name : null);
    if (name) return name + ' · ' + (s.version || r.version || '—');
    if (r.rawCapabilityId) return r.rawCapabilityId + '（未登记）';
    return '（未确定具体能力）';
  }
  function instLabel(r) {
    const s = r.snapshot || {};
    if (s.instanceName) return s.instanceName;
    if (r.instanceId && U.inst(r.instanceId)) return U.inst(r.instanceId).name;
    if (r.rawInstanceId) return r.rawInstanceId + '（未登记）';
    return '—';
  }
  function versionBadge(vState) {
    if (vState === 'draft') return ' <span class="badge b-amber">版本草稿</span>';
    if (vState === 'disabled') return ' <span class="badge b-red">版本已停用</span>';
    if (vState === 'superseded') return ' <span class="badge b-blue">已替代</span>';
    return '';
  }
  function isNoRoute(r) {
    return (r.attempts || []).some(function (a) { return a.blockCode === 'NO_ROUTE_MATCH'; });
  }

  function statusCard() {
    const meta = demoMeta();
    const st = meta.status || 'idle';
    const badge = meta.connected ? '<span class="badge b-green" id="demo-status-badge">演示服务已同步</span>'
      : (st === 'error' ? '<span class="badge b-red" id="demo-status-badge">演示服务连接失败</span>'
        : (st === 'offline' ? '<span class="badge b-amber" id="demo-status-badge">演示服务未连接（非 http 页面）</span>'
          : '<span class="badge b-gray" id="demo-status-badge">尚未读取演示状态</span>'));
    let h = '<div class="card tight demo-status" id="demo-status">';
    h += '<div class="row">' + badge;
    if (meta.connected) {
      h += '<span class="badge b-gray">会话 <span class="mono">' + esc(meta.session_id) + '</span></span>' +
        '<span class="badge b-gray">场景 ' + esc(U.demo.scenarioLabel(meta.scenario)) + '</span>' +
        '<span class="badge b-gray">revision ' + esc(meta.revision) + '</span>' +
        '<span class="badge b-gray">时钟 ' + esc(meta.clock || '—') + '</span>' +
        '<span class="small muted">最近同步 ' + esc(U.fmtTime(meta.lastSyncAt)) + ' · 事件 ' + esc(meta.eventsCount) + ' 条 → 投影调用 ' + (U.state.calls || []).length + ' 条</span>';
    } else {
      h += '<span class="small muted">' + esc(meta.error || '首次读取尚未完成') + '</span>';
    }
    h += '<span style="flex:1"></span><button class="btn small" data-act="demo-refresh">重新读取演示状态</button></div>';
    if (meta.connected) {
      h += '<div class="small muted" style="margin-top:4px">数据来源：同源 <span class="mono">GET /demo/v1/state</span>（01 演示服务提供，只读）。初载、页面重新激活、收到父窗口同源 <span class="mono">{type:"demo.changed",revision}</span> 消息或点击按钮时重读，不轮询；本页不回写演示状态。</div>';
    } else if (st === 'error' || st === 'offline') {
      h += '<div class="note warn" style="margin-top:6px">未读到演示服务：' + esc(meta.error || '') + ' 页面仍显示预置能力目录' + ((U.state.calls || []).length ? '与上次同步的调用记录（历史保留，不新造记录）' : '；调用记录为空，不伪造成功或样本记录') + '。</div>';
    }
    h += '</div>';
    return h;
  }

  U.views.calls = function (root) {
    const f = ui.V.calls;
    const all = U.state.calls || [];
    const list = rows();
    const scenarios = [];
    all.forEach(function (r) { if (r.scenario && scenarios.indexOf(r.scenario) < 0) scenarios.push(r.scenario); });
    let h = statusCard();
    h += '<div class="section-title">演示事件投影 · 调用记录（全部为模拟）</div>' +
      '<div class="note">每行 = 一次逻辑调用（同一 trace 下按节点 / 操作号归并），由事件中的 capability / instance / operation / receipt / flow_run / step 字段投影；能力登记为预置目录（能力 <b>' + (U.state.capabilities || []).length + '</b> 项、标准能力 <b>' + (U.state.standards || []).length + '</b> 项），与调用记录分开，<b>不会为每次调用或点击重复登记能力</b>。筛选、搜索、打开详情、历史回放均不新增调用。</div>';
    h += '<div class="filters" style="margin-top:10px">' +
      '<label class="field" style="min-width:240px"><span>搜索（trace / 能力 / 实例 / 来源流程 / 节点 / 操作号 / 回执 / 策略）</span><input class="input" data-focus-key="calls-q" data-oninput="calls-q" value="' + esc(f.q || '') + '" placeholder="例如 trace-demo- 或 cap_supply_trial"></label>' +
      '<label class="field"><span>结果</span><select class="select" data-focus-key="calls-result" data-onchange="calls-set" data-key="result">' +
      ['', 'success', 'degraded_success', 'blocked', 'failed', 'unknown', 'running'].map(function (v) {
        return '<option value="' + v + '"' + ((f.result || '') === v ? ' selected' : '') + '>' + (v ? U.demo.resultLabel(v) : '全部') + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span>场景</span><select class="select" data-focus-key="calls-scenario" data-onchange="calls-set" data-key="scenario">' +
      '<option value="">全部</option>' + scenarios.map(function (s) {
        return '<option value="' + esc(s) + '"' + (f.scenario === s ? ' selected' : '') + '>' + esc(U.demo.scenarioLabel(s)) + '</option>';
      }).join('') + '</select></label>' +
      '<span style="flex:1"></span>' +
      '<button class="btn small" data-act="demo-refresh">重新读取演示状态</button></div>';
    if (!all.length) {
      h += '<div class="empty">当前没有调用记录。<br><span class="small">本页调用记录只来自演示服务 <span class="mono">GET /demo/v1/state</span> 的事件投影；未连接或事件中尚无能力调用时保持为空，不自动造记录、不提供手工发起演练。</span></div>';
    } else if (!list.length) {
      h += '<div class="empty">没有符合当前筛选条件的调用记录（共 ' + all.length + ' 条）。<br><span class="small">筛选不影响记录本身：调用记录仍为 ' + all.length + ' 条（查询不新增调用）。</span><br><button class="btn small" data-act="calls-clear" style="margin-top:8px">清除筛选</button></div>';
    } else {
      h += '<div class="small muted" style="margin-bottom:6px">显示 ' + list.length + ' / ' + all.length + ' 条（查询不新增调用，记录数不变）</div>';
      h += '<div class="table-wrap"><table class="table" id="calls-table"><thead><tr><th>时间 / 记录</th><th>命中能力及版本</th><th>来源流程 · 节点</th><th>实际实例</th><th>操作号 / 回执</th><th>结果</th><th>尝试</th><th>耗时</th><th></th></tr></thead><tbody>' +
        list.map(function (r) {
          const opTxt = r.operationId ? '<span class="mono">' + esc(r.operationId) + '</span>' : '<span class="muted">—</span>';
          const rcTxt = r.receiptId ? '<span class="mono">回执 ' + esc(r.receiptId) + '</span>' : '<span class="muted">无回执</span>';
          const noRoute = isNoRoute(r);
          const instObj = r.instanceId ? U.inst(r.instanceId) : null;
          const envTxt = instObj ? U.label('envs', instObj.env) : (r.rawInstanceId ? '目录未登记' : '—');
          return '<tr class="clickable" data-act="call-open" data-id="' + r.id + '" data-trace="' + esc(r.traceId) + '">' +
            '<td>' + esc(U.fmtTime(r.at)) + '<br><span class="mono muted">' + esc(r.id) + '</span><br><button class="btn small" data-act="calls-trace" data-trace="' + esc(r.traceId) + '" title="按同一 trace_id 筛选" style="margin-top:2px">trace ' + esc(r.traceId) + '</button></td>' +
            '<td>' + esc(capLabel(r)) + versionBadge(r.snapshot && r.snapshot.versionState) + (noRoute ? ' <span class="badge b-red">未匹配</span>' : '') + '</td>' +
            '<td>' + esc(r.consumer.module) + ' · ' + esc(r.consumer.assetId) + (r.consumer.assetVersion ? ' ' + esc(r.consumer.assetVersion) : '') + '<br><span class="small muted">节点 ' + esc(r.consumer.nodeId) + (r.consumer.flowRunId ? ' · 流程实例 ' + esc(r.consumer.flowRunId) : '') + '</span></td>' +
            '<td>' + esc(instLabel(r)) + '<br><span class="small muted">' + esc(envTxt) + '</span></td>' +
            '<td>' + opTxt + '<br>' + rcTxt + (r.jobId ? '<br><span class="small muted mono">作业 ' + esc(r.jobId) + '</span>' : '') + '</td>' +
            '<td>' + ui.resultBadge(r.result) + '</td>' +
            '<td>' + r.attempts.length + ' 次</td>' +
            '<td>' + esc(ui.fmtDur(r.durationMs)) + '</td>' +
            '<td><button class="btn small" data-act="call-open" data-id="' + r.id + '">详情</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    root.innerHTML = h;
    if (f.sel) { const rec = U.by(all, f.sel); if (rec) openDrawer(rec); }
  };
  A['calls-q'] = function (d, el) { ui.V.calls.q = el.value; ui.saveView(); ui.render({ keepScroll: true }); };
  A['calls-set'] = function (d, el) { ui.V.calls[d.key] = el.value; ui.saveView(); ui.render({ keepScroll: true }); };
  A['calls-trace'] = function (d, el, ev) {
    if (ev && ev.stopPropagation) ev.stopPropagation();
    ui.V.calls.q = d.trace || '';
    ui.V.calls.result = ''; ui.V.calls.scenario = '';
    ui.saveView();
    ui.toast('已按同一 trace_id 筛选：' + d.trace, 'ok');
    ui.render({ keepScroll: true });
  };
  A['calls-clear'] = function () { ui.V.calls.q = ''; ui.V.calls.result = ''; ui.V.calls.scenario = ''; ui.saveView(); ui.render({ keepScroll: true }); };

  /* ---------- 详情抽屉 ---------- */
  function attemptHtml(a) {
    const cls = a.result === 'success' ? 'ok' : ((a.result === 'blocked' || a.result === 'failed') ? 'bad' : 'warn');
    const capName = a.capabilityName || (a.capabilityId && U.cap(a.capabilityId) ? U.cap(a.capabilityId).name : null);
    const instName = a.instanceName || (a.instanceId && U.inst(a.instanceId) ? U.inst(a.instanceId).name : null);
    let h = '<div class="attempt ' + cls + '" data-attempt="' + a.n + '"><div class="row tight"><span class="badge b-gray">attempt ' + a.n + '</span>' +
      ui.resultBadge(a.result) +
      (a.downgrade ? '<span class="badge b-teal">降级</span>' : '') +
      (a.gateBlocked && a.gateSource === 'catalog' ? '<span class="badge b-red">目录校验阻断</span>' : '') +
      (a.gateBlocked && a.gateSource === 'event' ? '<span class="badge b-red">事件阻断</span>' : '') +
      (a.versionState === 'superseded' ? '<span class="badge b-blue">按锁定版本调用已替代版本</span>' : '') +
      '<span class="small muted">耗时 ' + esc(ui.fmtDur(a.durationMs)) + (a.phase ? ' · phase ' + esc(a.phase) : '') + '</span></div>' +
      '<div class="small" style="margin-top:4px">实际目标：<b>' + esc(capName || (a.rawCapabilityId ? a.rawCapabilityId + '（未登记）' : '（无具体能力）')) + '</b>' +
      (a.version ? ' · 版本 <span class="mono">' + esc(a.version) + '</span>' + (a.versionState ? '（' + esc(U.label('versionStates', a.versionState)) + '）' : '') : '') +
      (instName ? ' · 实例 ' + esc(instName) : (a.instanceId ? ' · 实例 ' + esc(a.instanceId) : '')) +
      (a.authConfigId ? ' · 认证 ' + esc(a.authConfigId) : '') + '</div>' +
      '<div class="small">结果依据：' + esc(a.reason || '—') + (a.blockCode ? ' <span class="mono muted">[' + esc(a.blockCode) + ']</span>' : '') + '</div>' +
      (a.gateNote ? '<div class="small" style="color:var(--red)">' + esc(a.gateNote) + '</div>' : '') +
      '<div class="small mono muted" style="margin-top:2px">' +
      (a.operationId ? '操作号 ' + esc(a.operationId) : '操作号 —') + ' · ' + (a.receiptId ? '回执 ' + esc(a.receiptId) : '无回执') + (a.jobId ? ' · 作业 ' + esc(a.jobId) : '') +
      ((a.eventSeqs || []).length ? ' · 事件 seq ' + a.eventSeqs.join(',') : '') + '</div>' +
      (a.evidence !== null && a.evidence !== undefined ? '<div class="small muted" style="margin-top:2px">依据：<span class="mono">' + esc(U.demo.jsonText(a.evidence)) + '</span></div>' : '') +
      '</div>';
    return h;
  }

  function chainHtml(r) {
    const std = r.standardId ? U.std(r.standardId) : null;
    const cap = r.capabilityId ? U.cap(r.capabilityId) : null;
    const inst = r.instanceId ? U.inst(r.instanceId) : null;
    const auth = inst && r.authConfigId ? U.auth(inst, r.authConfigId) : null;
    const hasReg = r.rawCapabilityId && !cap;
    const hasUnregInst = r.rawInstanceId && !inst;
    let h = '<div class="graph">';
    h += '<div class="lane"><span>来源流程</span><div class="node">' + esc(r.consumer.module) + ' · 「' + esc(r.consumer.assetId) + '」' + (r.consumer.assetVersion ? ' ' + esc(r.consumer.assetVersion) : '') + ' · 节点 <span class="mono">' + esc(r.consumer.nodeId) + '</span>' +
      '<div class="small muted">' + (r.consumer.flowRunId ? '流程实例 <span class="mono">' + esc(r.consumer.flowRunId) + '</span> · ' : '') +
      'trace <span class="mono">' + esc(r.traceId) + '</span>' + (r.consumer.planVersion ? ' · 计划版本 ' + esc(r.consumer.planVersion) : '') + (r.consumer.role ? ' · 角色 ' + esc(r.consumer.role) : '') + '</div>' +
      '<div class="small muted">' + [r.consumer.material ? '物料 ' + r.consumer.material : '', r.consumer.plant ? '工厂 ' + r.consumer.plant : '', r.consumer.vendor ? 'OEM ' + r.consumer.vendor : '', r.consumer.weekLabel ? '周 ' + r.consumer.weekLabel : ''].filter(Boolean).map(esc).join(' · ') + '</div>' +
      '<div class="small muted">跨模块边界：来源流程页面由 01 / 02 / 03 各自提供，本副本只展示事件携带的流程、节点标识，不提供跨模块跳转（不做空跳转）。</div></div></div>';
    h += '<div class="lane"><span>绑定方式</span><div class="node">' + esc(U.label('binding', r.binding)) + '</div></div>';
    if (r.binding === 'abstract' || std) {
      h += '<div class="lane"><span>标准能力</span><div class="node">' + esc(std ? std.name : (r.standardId || '（事件未带标准能力标识）')) + (std ? ' · 契约 ' + esc(std.contractVersion || '—') : '') + '</div></div>';
    } else {
      h += '<div class="lane"><span>标准能力</span><div class="node dim">直接绑定：省略标准能力与路由环节</div></div>';
    }
    h += '<div class="lane"><span>具体能力</span><div class="node hit">' +
      (cap ? esc(cap.name) + ' · <span class="mono">' + esc(r.version || '—') + '</span>' + versionBadge(r.snapshot && r.snapshot.versionState) + ' <button class="btn small" data-act="call-jump-cap" data-cap="' + cap.id + '" data-call="' + r.id + '">查看能力</button>'
        : (hasReg ? '<span style="color:var(--red)">未登记能力编号 <span class="mono">' + esc(r.rawCapabilityId) + '</span>（不在预置能力目录：不自动登记、不视为成功，无详情可跳）</span>'
          : '（未确定具体能力）')) + '</div></div>';
    h += '<div class="lane"><span>实例与认证</span><div class="node">' +
      (inst ? esc(inst.name) + ' <span class="badge b-gray">' + esc(U.label('envs', inst.env)) + '</span> ' + ui.healthBadge(inst.manualDisabled ? 'disabled' : (inst.health === 'abnormal' ? 'abnormal' : 'normal')) +
        (auth ? ' · 认证 ' + esc(auth.name) : (r.authConfigId ? ' · 认证 ' + esc(r.authConfigId) : '')) + ' <button class="btn small" data-act="call-jump-inst" data-inst="' + inst.id + '" data-call="' + r.id + '">查看实例</button>'
        : (hasUnregInst ? '<span style="color:var(--red)">实例编号 <span class="mono">' + esc(r.rawInstanceId) + '</span> 未在提供方目录登记（无详情可跳）</span>' : '（事件未带实例）')) + '</div></div>';
    h += '</div>';
    h += '<div class="card tight" style="margin-top:8px"><div class="kv">' +
      '<dt>作业 job_id</dt><dd class="mono">' + esc(r.jobId || '—') + '</dd>' +
      '<dt>操作号 operation_id</dt><dd class="mono">' + esc(r.operationId || '—') + '</dd>' +
      '<dt>回执 receipt_id</dt><dd class="mono">' + esc(r.receiptId || '无回执') + '</dd>' +
      '<dt>绑定来源</dt><dd>' + esc(U.label('binding', r.binding)) + (r.ruleVersion ? ' · 规则版本 ' + esc(r.ruleVersion) : '') + '</dd>' +
      '</div></div>';
    return h;
  }

  function strategyHtml(r) {
    const related = !!r.strategy || r.capabilityId === 'cap_strategy_read' || (r.phases || []).indexOf('consume') >= 0 || r.phase === 'consume';
    if (!related) return '';
    let h = '<div class="section-title">策略正文（来自 01 消费投影 strategy）</div>';
    if (r.strategy) {
      h += '<div class="card tight"><div class="row tight"><span class="badge b-blue">01 消费投影</span>' +
        (r.strategy.id ? '<span class="badge b-gray">策略 <span class="mono">' + esc(r.strategy.id) + '</span></span>' : '') +
        (r.strategy.revisionNo !== null && r.strategy.revisionNo !== undefined ? '<span class="badge b-gray">修订 ' + esc(r.strategy.revisionNo) + '</span>' : '') +
        '<span class="small muted">来源：' + esc(r.strategy.source) + '；正文原样展示，不加工、不补写</span></div>' +
        '<div class="strategy-box" id="strategy-box">' + esc(r.strategy.text) + '</div></div>';
    } else {
      h += '<div class="note warn" id="strategy-missing">本调用事件未携带 <span class="mono">strategy</span>：策略正文应由 01 的消费投影随事件提供；本页不直连 PG、不读取本地夹具、不自造策略正文。</div>';
    }
    return h;
  }

  function paramsHtml(r) {
    if (r.inputs === null || r.inputs === undefined) {
      if (r.outputs === null || r.outputs === undefined) return '';
    }
    let h = '<div class="section-title">输入 / 输出（事件携带）</div><div class="card tight">';
    if (r.inputs !== null && r.inputs !== undefined) h += '<div class="small muted">输入 inputs</div><pre class="jsonbox">' + esc(U.demo.jsonText(r.inputs)) + '</pre>';
    if (r.outputs !== null && r.outputs !== undefined) h += '<div class="small muted" style="margin-top:4px">输出 outputs</div><pre class="jsonbox">' + esc(U.demo.jsonText(r.outputs)) + '</pre>';
    h += '</div>';
    return h;
  }

  function evidenceHtml(r) {
    const list = r.evidences || [];
    if (!list.length) return '<div class="empty small">本记录未随事件提供依据字段</div>';
    return '<div class="table-wrap"><table class="table" id="evidence-table"><thead><tr><th>seq</th><th>event_id</th><th>phase / status</th><th>时间</th><th>摘要</th><th>依据 evidence</th></tr></thead><tbody>' +
      list.slice().reverse().map(function (e) {
        return '<tr><td>' + esc(e.seq) + '</td><td class="mono">' + esc(e.event_id) + '</td><td>' + esc(e.phase || '—') + '<br><span class="small muted">' + esc(e.status || '—') + '</span></td>' +
          '<td class="small">' + esc(U.fmtTime(e.at)) + '</td><td class="small">' + esc(e.summary || '—') + '</td>' +
          '<td class="small mono">' + esc(e.evidence !== null && e.evidence !== undefined ? U.demo.jsonText(e.evidence) : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function replayHtml(r) {
    const rep = ui.V.lastReplay && ui.V.lastReplay.callId === r.id ? ui.V.lastReplay : null;
    if (!rep) return '';
    let h = '<div class="section-title">历史回放（只读当时快照，不重新执行）</div><div class="card tight" id="replay-box">';
    if (rep.missing) {
      h += '<div class="note err">' + esc(rep.notice) + '</div>' +
        '<div class="small" style="margin-top:6px">现存证据：尝试记录 ' + r.attempts.length + ' 条、事件依据 ' + (r.evidences || []).length + ' 条。缺失快照时<b>不取现值</b>代替当时版本。</div>';
    } else {
      const s = rep.view || {};
      h += '<div class="kv"><dt>能力（当时）</dt><dd>' + esc(s.capabilityName || (s.rawCapabilityId ? s.rawCapabilityId + '（当时未登记）' : '—')) + ' · ' + esc(s.version || '—') + (s.versionState ? ' · 版本状态（当时）' + esc(U.label('versionStates', s.versionState)) : '') + '</dd>' +
        '<dt>实例（当时）</dt><dd>' + esc(s.instanceName || (s.rawInstanceId ? s.rawInstanceId + '（当时未登记）' : '—')) + '</dd>' +
        '<dt>认证配置（当时）</dt><dd>' + esc(s.authConfigName || '—') + '</dd>' +
        '<dt>路由（当时）</dt><dd>' + esc(s.ruleName || '（直接绑定）') + ' · 规则版本 ' + esc(s.ruleVersion || '—') + '</dd>' +
        '<dt>契约摘要</dt><dd class="mono">' + esc(s.contractDigest || '—') + '</dd>' +
        '<dt>数据范围</dt><dd>' + esc(s.dataScope || '—') + '</dd>' +
        '<dt>业务口径</dt><dd>' + esc(s.caliber || '—') + '</dd>' +
        '<dt>快照时间</dt><dd>' + esc(U.fmtTime(s.capturedAt)) + '</dd></div>';
    }
    h += '<div class="note ok" style="margin-top:8px">回放不重新执行、不新增调用、不新增作业：调用记录 ' + rep.callsBefore + ' → ' + rep.callsAfter + ' 条，测试任务 ' + rep.testsBefore + ' → ' + rep.testsAfter + ' 条；本地审计仅新增一条回放查看记录（序号 ' + rep.auditSeq + '）。</div></div>';
    return h;
  }

  function openDrawer(r) {
    ui.V.calls.sel = r.id;
    ui.saveView();
    const unknown = (r.attempts || []).some(function (a) { return a.result === 'unknown'; });
    let h = '<div class="stack" data-call-id="' + r.id + '">';
    h += '<div class="card tight"><div class="row">' + ui.resultBadge(r.result) + (isNoRoute(r) ? '<span class="badge b-red">未匹配</span>' : '') + '<span class="badge b-amber">演示事件投影 · 模拟</span>' +
      '<button class="btn small" data-act="calls-trace-drawer" data-trace="' + esc(r.traceId) + '">trace ' + esc(r.traceId) + '</button>' +
      '<span class="small muted">场景 ' + esc(U.demo.scenarioLabel(r.scenario)) + ' · 首次 ' + esc(U.fmtTime(r.at)) + ' · 耗时 ' + esc(ui.fmtDur(r.durationMs)) + ' · 事件 ' + (r.evidences || []).length + ' 条 / 尝试 ' + r.attempts.length + ' 次</span></div>' +
      '<div class="small" style="margin-top:6px">' + esc(r.note || '') + '</div></div>';
    h += '<div class="section-title">命中与调用链路（按事件字段与能力目录）</div>' + chainHtml(r);
    h += '<div class="section-title">逐次尝试 attempts（正常、失败、降级、阻断分别保留）</div>' + r.attempts.map(attemptHtml).join('');
    if (unknown) {
      h += '<div class="note warn">存在结果未知的尝试：优先按原操作号核实，禁止直接重试、重发或切换实例；本页只读，不发起真实核实动作（由原调用方按 operation_id 处理）。</div>';
    }
    h += strategyHtml(r);
    h += paramsHtml(r);
    h += '<div class="row"><button class="btn" data-act="call-replay" data-id="' + r.id + '">历史回放</button>' +
      '<span class="small muted">回放只读当时快照；快照缺失时明确提示，不以当前数据代替；回放不新增调用。</span></div>';
    h += replayHtml(r);
    h += '<div class="section-title">依据（演示事件流，审计基础）</div>' + evidenceHtml(r);
    h += '<div class="note">凭据不入记录、日志与快照；能力登记来自预置目录，调用记录来自事件投影，两者分开。全部为模拟，不产生正式调用记录。</div>';
    h += '</div>';
    ui.openDrawer({
      title: '调用详情 · ' + r.id, html: h,
      onClose: function () { ui.V.calls.sel = null; ui.saveView(); }
    });
  }
  A['call-open'] = function (d) {
    const r = U.by(U.state.calls || [], d.id);
    if (!r) { ui.toast('记录不存在（演示状态可能已刷新）', 'err'); return; }
    openDrawer(r);
  };
  A['calls-trace-drawer'] = function (d) {
    ui.closeDrawer();
    ui.V.calls.q = d.trace || ''; ui.V.calls.result = ''; ui.V.calls.scenario = '';
    ui.saveView();
    ui.render({ keepScroll: true });
  };
  A['call-replay'] = function (d) {
    const callsBefore = (U.state.calls || []).length;
    const testsBefore = (U.state.tests || []).length;
    const res = U.replayCall(d.id);
    if (!res.ok) { ui.toast(res.reason, 'err'); return; }
    const last = U.state.audit[U.state.audit.length - 1];
    ui.V.lastReplay = { callId: d.id, missing: !!res.missing, notice: res.notice || '', view: res.view || null, callsBefore: callsBefore, callsAfter: (U.state.calls || []).length, testsBefore: testsBefore, testsAfter: (U.state.tests || []).length, auditSeq: last ? last.seq : null };
    ui.saveView();
    const r = U.by(U.state.calls, d.id);
    if (r) openDrawer(r);
  };
  A['call-jump-cap'] = function (d) {
    if (!U.cap(d.cap)) { ui.toast('该能力未在目录登记，无详情可跳（不做空跳转）', 'err'); return; }
    ui.V.returnTo = { menu: 'calls', callId: d.call };
    ui.saveView();
    ui.closeDrawer();
    ui.openDetail('concrete', d.cap, 'impl');
  };
  A['call-jump-inst'] = function (d) {
    const inst = U.inst(d.inst);
    if (!inst) { ui.toast('该实例未在提供方目录登记，无详情可跳（不做空跳转）', 'err'); return; }
    ui.V.returnTo = { menu: 'calls', callId: d.call };
    ui.V.providers.sel = inst.providerId;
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
})();