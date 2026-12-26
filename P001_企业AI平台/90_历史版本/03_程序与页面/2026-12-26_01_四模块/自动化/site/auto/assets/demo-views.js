/* 自动化任务管理 · 原型 · 四菜单视图（demo-views.js）
 * 由基线 site/auto 的 ui-tasks / ui-templates / ui-schedule / ui-runs / real-runs 视图增量适配而来：
 * 四菜单信息架构不变；数据一律来自演示会话投影（A.ds），只读展示，不写状态、不发起动作、不启动定时器。
 * 所有文本经 A.esc 纯文本安全渲染。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const ui = A.ui;
  const esc = A.esc;
  const P = A.presets;
  const S = A.ds;
  const DV = (A.dv = {
    runs: { tab: 'list', q: '', scenario: '', status: '', kind: '' },
    lookup: { op: '', ran: false },
    tpls: { kind: '', q: '' },
    lastJobKey: null,
    linked: false
  });

  /* ---------- 小工具 ---------- */
  function badge(text, kind) { return ui.badge(text, kind); }
  function norm(s) { s = s === undefined || s === null ? '' : String(s).toLowerCase(); return s || 'pending'; }
  function statusBadge(st) { const i = A.ds.statusInfo(norm(st)); return ui.badge(i.label, i.kind); }
  function scenarioBadge(code) {
    if (!code) return badge('场景未标注', 'b-gray');
    const sc = P.SCENARIOS[code];
    return ui.badge(sc ? sc.label + '（' + code + '）' : code, code === 'promo' ? 'b-blue' : code === 'trial' ? 'b-violet' : 'b-gray');
  }
  function jsonBox(o) { return '<pre class="jsonbox">' + esc(A.ds.jsonText(o)) + '</pre>'; }
  function srcBadge(job) {
    return job.orchestrated ? badge('编排底层作业 · 无独立周期', 'b-violet') : badge('按需动作作业', 'b-blue');
  }
  function receiptShort(job) {
    if (job.unknown) return job.verified ? '回执未知 · 已核实' : '回执未知 · 待核实';
    if (job.verified) return '曾回执未知 · 已核实';
    if (job.receipts.length) {
      const r = job.receipts[job.receipts.length - 1];
      const head = r.receipt_id ? ('回执 ' + r.receipt_id) : (r.receipt_status ? ('回执状态 ' + r.receipt_status) : '已有回执记录');
      return head;
    }
    if (job.status === 'succeeded') return '已完成（事件未带回执号）';
    return A.ds.statusInfo(job.status).label;
  }
  function receiptBadge(job) {
    if (job.unknown) return job.verified ? badge('回执未知 · 已核实', 'b-green') : badge('回执未知 · 待核实', 'b-amber');
    if (job.verified) return badge('曾回执未知 · 已核实', 'b-green');
    if (job.receipts.length) return badge(receiptShort(job), job.status === 'failed' ? 'b-red' : 'b-green');
    return badge(receiptShort(job), job.status === 'succeeded' ? 'b-green' : job.status === 'failed' ? 'b-red' : 'b-gray');
  }
  function receiptText(job) {
    if (job.verified && job.verifiedBy) {
      const v = job.verifiedBy;
      return '回执未知 → 已核实（按原操作号查回 seq ' + v._seq + '：' + A.ds.statusInfo(norm(v.status)).label + '）';
    }
    if (job.unknown) {
      if (job.verified) return '回执未知 → 已核实（seq ' + job.verifiedBy._seq + '：' + A.ds.statusInfo(norm(job.verifiedBy.status)).label + '）';
      return '回执未知 · 待核实（先核实，不重试、不重发）';
    }
    if (job.receipts.length) {
      const r = job.receipts[job.receipts.length - 1];
      return (r.receipt_id ? '回执 ' + r.receipt_id : '已有回执记录') + (r.receipt_status ? '（回执状态 ' + r.receipt_status + '）' : '');
    }
    if (job.status === 'succeeded') return '已完成（事件未带回执号）';
    return A.ds.statusInfo(job.status).label;
  }
  function kpi(v, label, id) {
    return '<div class="k"' + (id ? ' id="' + esc(id) + '"' : '') + '><b>' + esc(String(v)) + '</b><span>' + esc(label) + '</span></div>';
  }
  function staleNote() {
    if (S.status === 'error' && S.state) {
      return '<div class="note err" style="margin-bottom:8px" id="staleNote"><b>重读失败</b>：' + esc(S.error) + '。以下为上次成功快照（revision ' + esc(String(S.loadedRevision)) + ' · clock ' + esc(S.loadedClock || '—') + '），<b>不代表最新状态</b>。</div>';
    }
    return '';
  }
  function gate(c) {
    if (S.status === 'error' && !S.state) {
      c.innerHTML = '<div class="note err" id="dsGateErr"><b>读取演示会话失败</b>：' + esc(S.error) + '。' +
        '本页不伪造、不回退旧原型模拟数据，也不转发任何旧服务端口；请确认 01 演示服务已提供同源 <span class="mono">GET /demo/v1/state</span>。' +
        '<div style="margin-top:8px"><button class="btn small primary" data-act="d-refresh">重读演示状态</button></div></div>';
      return true;
    }
    if (!S.state) {
      c.innerHTML = '<div class="note" id="dsGateLoading">正在读取演示会话（<span class="mono">GET /demo/v1/state</span>）…</div>';
      return true;
    }
    return false;
  }

  /* ================= 验证口径汇总（A 每周 50 台 / B 分两批 / 改数取最新事件 / 重复事件不重复计数） ================= */
  function summaryHtml() {
    const mg = S.merge;
    let h = '<div class="section-title" style="margin-top:4px">验证口径（由演示会话最新事件投影）</div>';
    h += '<div class="note info" id="verifyCounts"><b>计数去重（不重复计数）</b>：原始事件 ' + mg.rawCount + ' 条 → 按 event_id 去重后 <b>' + mg.uniqueCount + '</b> 条（同 event_id 重复送达已吸收 <b>' + mg.dupCount + '</b> 条）；作业 <b>' + S.jobs.length + '</b> 个（按 job_id / operation_id 去重）；操作号 <b>' + Object.keys(S.opEvents).length + '</b> 个。</div>';
    h += '<div class="grid" style="margin-top:8px">';
    S.summary.checks.forEach(function (ch) {
      let b;
      if (!ch.event) b = badge('尚无事件', 'b-gray');
      else if (ch.ok === true) b = badge('与基准口径一致', 'b-green');
      else if (ch.ok === false) b = badge('与基准不一致 · 按最新事件展示', 'b-amber');
      else b = badge('事件输出未含可比对字段', 'b-gray');
      h += '<div class="card tight" data-check="' + esc(ch.key) + '">' +
        '<div class="row"><b>' + esc(ch.title) + '</b>' + b + '</div>' +
        '<div class="small" style="margin-top:4px">' +
        (ch.event ? ('最新实际：<b>' + esc(ch.actualText || '（输出未解析出口径字段，见作业详情 outputs）') + '</b>') : '<span class="muted">尚未出现该模板带 outputs 的事件</span>') +
        '</div>' +
        '<div class="small muted">基准口径：' + esc(ch.expected) + '</div>' +
        (ch.event ? '<div class="small muted">采用最新事件：<span class="mono">' + esc(ch.event.event_id) + '</span>（seq ' + esc(String(ch.event.seq)) + '）· op <span class="mono">' + esc(ch.event.operation_id || '—') + '</span>' +
          (ch.event.plan_version ? ' · plan_version ' + esc(ch.event.plan_version) : '') +
          (ch.event.revision_no !== undefined && ch.event.revision_no !== null ? ' · revision_no ' + esc(String(ch.event.revision_no)) : '') +
          (ch.event.dup ? ' · 同 event_id 重复 ' + ch.event.dup + ' 条已吸收' : '') + '</div>' : '') +
        '</div>';
    });
    h += '</div>';
    h += '<div class="small muted" style="margin-top:6px">汇总规则：同一模板/场景取 seq 最大的已归并事件（同 event_id 取最大 seq，旧 seq 仅保留历史）；改数后新事件 seq 更大，自动用最新事件；重复事件按 event_id 去重、按 job_id/operation_id 归并，不累加、不重复计数。</div>';
    return h;
  }

  /* ================= 运行管理 ================= */
  function jobsFiltered() {
    const f = DV.runs;
    const q = String(f.q || '').trim().toLowerCase();
    return S.jobs.filter(function (j) {
      if (f.scenario && j.scenario !== f.scenario) return false;
      if (f.status) {
        if (f.status === 'unknown_pending') { if (!(j.unknown && !j.verified)) return false; }
        else if (j.status !== f.status) return false;
      }
      if (f.kind === 'orchestrated' && !j.orchestrated) return false;
      if (f.kind === 'direct' && j.orchestrated) return false;
      if (q) {
        const blob = [j.job_id, j.primary_op, j.operation_ids.join(' '), j.templateName, j.flow_run_id, j.step_ids.join(' '), j.trace_id, j.scenario, j.week_label, j.capability_id].join(' ').toLowerCase();
        if (blob.indexOf(q) < 0) return false;
      }
      return true;
    });
  }
  function selOpts(list, cur) {
    return list.map(function (o) {
      return '<option value="' + esc(o.v) + '"' + (String(cur) === String(o.v) ? ' selected' : '') + '>' + esc(o.label) + '</option>';
    }).join('');
  }
  function renderRunsList() {
    const f = DV.runs;
    const list = jobsFiltered();
    let h = '<div class="filters">' +
      '<label class="field"><span>场景</span><select class="select" data-onchange="d-runs-scenario" id="fltScenario">' +
      selOpts([{ v: '', label: '全部场景' }, { v: 'promo', label: 'A 双十一备料（promo）' }, { v: 'trial', label: 'B 新品试产（trial）' }], f.scenario) + '</select></label>' +
      '<label class="field"><span>状态</span><select class="select" data-onchange="d-runs-status" id="fltStatus">' +
      selOpts([{ v: '', label: '全部状态' }, { v: 'unknown_pending', label: '回执未知 · 待核实' }, { v: 'running', label: '执行中' }, { v: 'succeeded', label: '已完成' }, { v: 'failed', label: '失败' }, { v: 'unknown', label: '回执未知' }, { v: 'waiting', label: '等待中' }, { v: 'pending', label: '待执行' }, { v: 'cancelled', label: '已取消' }], f.status) + '</select></label>' +
      '<label class="field"><span>来源</span><select class="select" data-onchange="d-runs-kind" id="fltKind">' +
      selOpts([{ v: '', label: '全部来源' }, { v: 'orchestrated', label: '编排底层作业（无独立周期）' }, { v: 'direct', label: '按需动作作业' }], f.kind) + '</select></label>' +
      '<label class="field"><span>关键字（job_id / operation_id / 流程 / 模板 / trace）</span><input class="input" id="fltQ" style="width:260px" data-onchange="d-runs-q" value="' + esc(f.q) + '" placeholder="输入后回车或失焦筛选"></label>' +
      '<button class="btn small" data-act="d-runs-clear">清空筛选</button>' +
      '<span class="small muted">显示 ' + list.length + ' / ' + S.jobs.length + ' 个作业</span></div>';
    if (!S.jobs.length) {
      return h + '<div class="empty" id="runsEmpty">演示会话尚无自动化作业事件（仅 payload 带 job_id 或 operation_id 的事件投影为作业；无编号的步骤不伪造作业）。</div>';
    }
    if (!list.length) return h + '<div class="empty" id="runsNoMatch">没有符合筛选条件的作业。</div>';
    h += '<div class="table-wrap"><table class="table" id="runsTable"><thead><tr>' +
      '<th>作业号 job_id</th><th>操作号 operation_id</th><th>动作模板（阶段）</th><th>来源</th><th>场景</th><th>状态</th><th>回执</th><th>时点（最近）</th><th>事件（去重/原始）</th></tr></thead><tbody>';
    list.forEach(function (j) {
      h += '<tr class="clickable" data-act="d-open-job" data-key="' + esc(j.key) + '" data-job="' + esc(j.job_id) + '" data-op="' + esc(j.primary_op) + '">' +
        '<td class="mono small">' + (j.job_id ? esc(j.job_id) : '<span class="muted">（无 job_id）</span>') + '</td>' +
        '<td class="mono small">' + esc(j.primary_op || '—') + (j.operation_ids.length > 1 ? '<br><span class="muted tiny">另有 ' + (j.operation_ids.length - 1) + ' 个操作号</span>' : '') + '</td>' +
        '<td>' + esc(j.templateName) + (j.phase ? ' ' + badge(A.ds.phaseLabel(j.phase), 'b-gray') : '') + '</td>' +
        '<td>' + srcBadge(j) + '</td>' +
        '<td>' + scenarioBadge(j.scenario) + '</td>' +
        '<td>' + statusBadge(j.status) + '</td>' +
        '<td>' + receiptBadge(j) + '</td>' +
        '<td class="mono small">' + esc(j.lastAt || '—') + '</td>' +
        '<td class="small">' + j.mergeCount.unique + (j.mergeCount.absorbed ? ' <span class="muted">/ ' + j.mergeCount.raw + '（吸收重复 ' + j.mergeCount.absorbed + '）</span>' : '') + '</td></tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }
  function eventsMiniTable(evs) {
    let h = '<div class="table-wrap short" style="margin-top:8px"><table class="table"><thead><tr><th>seq</th><th>阶段</th><th>状态</th><th>时点</th><th>摘要</th><th>event_id</th></tr></thead><tbody>';
    evs.forEach(function (ev) {
      const st = norm(ev.status);
      h += '<tr><td class="mono small">' + ev._seq + '</td><td>' + esc(A.ds.phaseLabel(ev.phase)) + '</td><td>' + statusBadge(st) + '</td><td class="mono small">' + esc(ev.at || '—') + '</td><td class="small">' + esc(ev.summary || '') + '</td><td class="mono tiny">' + esc(ev._event_id) + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }
  function lookupResultHtml() {
    const op = String(DV.lookup.op || '').trim();
    if (!DV.lookup.ran && !op) return '<div class="note">输入操作号 operation_id 后回查：展示该操作号所属作业的阶段、输入、输出、时点与回执（只读投影，不重发、不新建作业）。</div>';
    if (!op) return '<div class="note warn">请输入操作号 operation_id。</div>';
    const job = A.ds.findJobByOp(op);
    if (job) {
      return '<div class="card" id="lookupResult" data-lookup-op="' + esc(op) + '" data-lookup-job="' + esc(job.key) + '"><div class="row">' +
        badge('命中作业', 'b-green') + statusBadge(job.status) + receiptBadge(job) + srcBadge(job) + scenarioBadge(job.scenario) +
        '<span class="grow"></span><button class="btn small primary" data-act="d-open-job" data-key="' + esc(job.key) + '">打开完整详情</button></div>' +
        '<div class="kv" style="margin-top:8px">' +
        '<dt>作业号 job_id</dt><dd class="mono">' + esc(job.job_id || '—') + '</dd>' +
        '<dt>操作号 operation_id</dt><dd class="mono">' + esc(op) + (job.operation_ids.length > 1 ? ' <span class="muted small">（该作业共 ' + job.operation_ids.length + ' 个操作号）</span>' : '') + '</dd>' +
        '<dt>动作模板 / 阶段</dt><dd>' + esc(job.templateName) + ' <span class="muted">·</span> ' + esc(A.ds.phaseLabel(job.phase)) + '（phase ' + esc(job.phase || '—') + '）</dd>' +
        '<dt>来源</dt><dd>' + (job.orchestrated ? '编排底层作业（保留，无独立周期）' : '按需动作作业') + (job.flow_run_id ? ' · flow_run_id <span class="mono">' + esc(job.flow_run_id) + '</span>' : '') + '</dd>' +
        '<dt>时点</dt><dd class="mono small">' + esc(job.firstAt || '—') + ' → ' + esc(job.lastAt || '—') + '</dd>' +
        '<dt>回执</dt><dd>' + esc(receiptText(job)) + '</dd>' +
        '</div>' +
        '<div class="row" style="margin-top:8px"><button class="btn small" data-act="d-open-job" data-key="' + esc(job.key) + '">查看各阶段输入、输出与回执</button>' +
        (job.unknown && !job.verified ? '<button class="btn small warn" data-act="d-verify" data-op="' + esc(op) + '">核实（按原操作号只读回查）</button>' : '') + '</div></div>' +
        eventsMiniTable(job.events);
    }
    const evs = A.ds.eventsByOp(op);
    if (evs.length) {
      return '<div class="note warn" id="lookupResult" data-lookup-op="' + esc(op) + '"><b>该操作号在演示会话中有事件，但未产生自动化作业</b>：操作号 <span class="mono">' + esc(op) + '</span> 共 ' + evs.length + ' 条事件。' +
        '自动化只记录事实、不为纯判断/触发受理伪造作业，也不自动重发。</div>' + eventsMiniTable(evs);
    }
    return '<div class="note err" id="lookupResult" data-lookup-op="' + esc(op) + '"><b>查无记录</b>：演示会话中没有操作号 <span class="mono">' + esc(op) + '</span> 的事件。本页不伪造作业、不自动重发、不转发旧服务端口。</div>';
  }
  function renderLookup() {
    let h = '<div class="row"><input class="input mono" id="lkOp" style="width:340px" placeholder="操作号 operation_id，例如 op:promo:cap-backward:001" value="' + esc(DV.lookup.op) + '" data-onenter="d-lookup-run">' +
      '<button class="btn primary" data-act="d-lookup-run" id="btnLookup">按操作号回查</button>' +
      '<span class="small muted">仅查当前演示会话事件（GET /demo/v1/state 投影）；不重发、不新建作业</span>' +
      (S.link.op && DV.lookup.op === S.link.op ? badge('来自深链参数 op=' + S.link.op, 'b-blue') : '') + '</div>';
    h += '<div id="lookup-out" style="margin-top:10px">' + lookupResultHtml() + '</div>';
    return h;
  }
  function renderRuns(c) {
    if (gate(c)) return;
    let h = staleNote();
    h += '<div class="realbar" id="demoSourceBar"><span class="lbl"><b>数据源</b></span>' +
      badge('演示会话 · GET /demo/v1/state（只读投影）', 'b-blue') + badge('模拟', 'b-amber') +
      '<span class="small muted">仅 01 服务写状态；旧作业真实服务入口已移除（不请求任何旧端口）；本页不提交作业、不重试、不重发、不取消</span>' +
      '<span class="grow"></span><span class="small muted" id="runsLoaded">最近成功读取：clock ' + esc(S.loadedClock || '—') + ' · revision ' + esc(String(S.loadedRevision === null ? '—' : S.loadedRevision)) + '</span>' +
      '<button class="btn small" data-act="d-refresh">重读</button></div>';
    h += summaryHtml();
    h += '<div class="tabs" style="margin-top:14px">' +
      '<button class="tab' + (DV.runs.tab === 'list' ? ' active' : '') + '" data-act="d-runs-tab" data-tab="list" id="tabJobs">作业列表（按 job_id）' + (S.jobs.length ? '（' + S.jobs.length + '）' : '') + '</button>' +
      '<button class="tab' + (DV.runs.tab === 'lookup' ? ' active' : '') + '" data-act="d-runs-tab" data-tab="lookup" id="tabLookup">操作号回查（operation_id）</button></div>';
    h += DV.runs.tab === 'lookup' ? renderLookup() : renderRunsList();
    c.innerHTML = h;
  }

  function rawJobView(job) {
    return {
      job_id: job.job_id, operation_ids: job.operation_ids, primary_operation_id: job.primary_op,
      template: job.templateId || null, template_name: job.templateName, scenario: job.scenario, trace_id: job.trace_id,
      orchestrated: job.orchestrated, flow_run_id: job.flow_run_id || null, step_ids: job.step_ids,
      material: job.material || null, plant: job.plant || null, vendor: job.vendor || null, week_label: job.week_label || null,
      plan_version: job.plan_version || null, strategy_id: job.strategy_id || null, revision_no: job.revision_no === undefined ? null : job.revision_no,
      capability_id: job.capability_id || null, instance_id: job.instance_id || null,
      status: job.status, unknown: job.unknown, verified: job.verified, receipts: job.receipts,
      events: job.events.map(function (ev) { return { event_id: ev._event_id, seq: ev._seq, phase: ev.phase, status: ev.status, at: ev.at, summary: ev.summary, dup: ev._dup || 0, payload: ev.payload }; }),
      merge: job.mergeCount
    };
  }
  function jobDrawerHtml(job) {
    let h = '<div class="row">' + badge(job.templateName, 'b-blue') + statusBadge(job.status) + receiptBadge(job) + srcBadge(job) + scenarioBadge(job.scenario) +
      '<span class="badge b-amber">演示会话 · 模拟</span><span class="grow"></span><span class="mono small">' + esc(job.job_id || job.primary_op) + '</span></div>';
    h += '<div class="note" style="margin-top:8px">只读投影：作业来自演示会话事件（GET <span class="mono">/demo/v1/state</span>）；同 event_id 按 seq 归并并保留历史，重复送达只计一次。本页不提交、不重试、不重发、不取消、不建调度、不启动真实作业。</div>';
    if (job.verified && job.verifiedBy) {
      const vb = job.verifiedBy;
      h += '<div class="note ok" id="unknownResolved" style="margin-top:8px"><b>曾回执未知 → 已核实</b>：后续事件 seq ' + vb._seq + '（<span class="mono">' + esc(vb._event_id) + '</span>，' + esc(vb.at || '') + '）给出“' + esc(A.ds.statusInfo(norm(vb.status)).label) + '”。核实仅按原操作号查回原作业，未重试、未重发、未新建作业。</div>';
    } else if (job.unknown) {
      const op = job.primary_op;
      const v = S.verifications[op];
      {
        h += '<div class="note warn" id="unknownPending" style="margin-top:8px"><b>回执未知 · 先核实</b>：不重试、不重发、不新建操作号。核实方式：按原 operation_id <span class="mono">' + esc(op) + '</span> 重新读取演示会话并查找原作业回执。 ' +
          '<button class="btn small warn" data-act="d-verify" data-op="' + esc(op) + '" id="btnVerify">核实（按原操作号只读回查）</button>' +
          (v ? '<div class="small" style="margin-top:6px" id="verifyResult"><b>核实结果（' + esc(v.at) + '）：</b>' + (v.prefix ? esc(v.prefix) + ' ' : '') + esc(v.short) + '</div>' : '') + '</div>';
      }
    }
    h += '<div class="section-title">作业身份与关联编号</div><div class="kv">' +
      '<dt>作业号 job_id</dt><dd class="mono">' + (job.job_id ? esc(job.job_id) : '<span class="muted">（事件未带 job_id，按 operation_id 归并）</span>') + '</dd>' +
      '<dt>操作号 operation_id</dt><dd class="mono small">' + job.operation_ids.map(function (op) { return esc(op) + (op === job.primary_op ? ' <span class="badge b-gray">最新</span>' : ''); }).join('<br>') + '</dd>' +
      '<dt>动作模板 / 阶段</dt><dd>' + esc(job.templateName) + (job.templateId ? ' <span class="mono tiny muted">' + esc(job.templateId) + '</span>' : '') + ' · ' + esc(A.ds.phaseLabel(job.phase)) + '（phase ' + esc(job.phase || '—') + '）</dd>' +
      '<dt>来源</dt><dd>' + (job.orchestrated ? '编排步骤底层作业（保留底层作业；<b>无独立周期</b>，不建调度任务）' : '主线/按需动作作业') + '</dd>' +
      '<dt>flow_run_id</dt><dd class="mono small">' + (job.flow_run_id ? esc(job.flow_run_id) + ' <button class="btn small" data-act="d-open-flow" data-flow="' + esc(job.flow_run_id) + '">查看流程</button>' : '<span class="muted">（空：非编排步骤调用）</span>') + '</dd>' +
      '<dt>step_id</dt><dd class="mono small">' + esc(job.step_ids.join('、') || '—') + '</dd>' +
      '<dt>capability / instance</dt><dd class="mono small">' + esc(job.capability_id || '—') + ' / ' + esc(job.instance_id || '—') + '</dd>' +
      '<dt>trace_id</dt><dd class="mono small">' + esc(job.trace_id || '—') + '</dd>' +
      '<dt>场景</dt><dd>' + scenarioBadge(job.scenario) + (job.week_label ? ' · 期次 <span class="mono">' + esc(job.week_label) + '</span>' : '') + '</dd>' +
      '<dt>物料 / 工厂 / OEM</dt><dd class="mono small">' + esc(job.material || '—') + ' / ' + esc(job.plant || '—') + ' / ' + esc(job.vendor || '—') + '</dd>' +
      '<dt>版本口径</dt><dd class="small">plan_version <span class="mono">' + esc(job.plan_version || '—') + '</span> · strategy_id <span class="mono">' + esc(job.strategy_id || '—') + '</span> · revision_no <span class="mono">' + esc(job.revision_no === undefined || job.revision_no === null ? '—' : String(job.revision_no)) + '</span></dd>' +
      '<dt>时点</dt><dd class="mono small">首次 ' + esc(job.firstAt || '—') + ' → 最近 ' + esc(job.lastAt || '—') + '</dd>' +
      '<dt>事件口径</dt><dd class="small">去重后 ' + job.mergeCount.unique + ' 条 / 原始 ' + job.mergeCount.raw + ' 条（吸收同 event_id 重复送达 ' + job.mergeCount.absorbed + ' 条，不重复计数）</dd>' +
      '</div>';

    h += '<div class="section-title">各阶段事件（按 seq · ' + job.events.length + ' 条）</div>';
    job.events.forEach(function (ev) {
      const p = ev._p || {};
      const st = norm(ev.status);
      const si = A.ds.statusInfo(st);
      const cls = st === 'succeeded' ? ' ok' : st === 'failed' ? ' bad' : (st === 'unknown' || st === 'waiting' || st === 'running') ? ' warn' : '';
      h += '<div class="attempt' + cls + '" data-event="' + esc(ev._event_id) + '" data-seq="' + ev._seq + '">' +
        '<div class="row"><span class="mono small">seq ' + ev._seq + ' · ' + esc(ev.at || '—') + '</span>' + badge(A.ds.phaseLabel(ev.phase), 'b-blue') + ui.badge(si.label, si.kind) +
        (p.operation_id ? '<span class="mono tiny muted">op ' + esc(String(p.operation_id)) + '</span>' : '') +
        (p.receipt_id ? badge('回执 ' + String(p.receipt_id), 'b-gray') : '') +
        (ev._dup ? badge('同 event_id 重复送达 ' + ev._dup + ' 条已吸收', 'b-gray') : '') +
        '<span class="grow"></span><span class="mono tiny muted">' + esc(ev._event_id) + '</span></div>' +
        '<div class="small" style="margin-top:2px">' + esc(ev.summary || '（无摘要）') + '</div>';
      if (ev._history && ev._history.length > 1) {
        h += '<details class="adv" style="margin-top:4px"><summary>同 event_id 归并历史（' + ev._history.length + ' 条，按 seq 保留、不覆盖）</summary>' +
          ev._history.map(function (x) {
            return '<div class="small"><span class="mono">seq ' + x.seq + ' · ' + esc(x.at || '') + '</span> · ' + esc(A.ds.statusInfo(norm(x.status)).label) + ' · ' + esc(x.summary || '') + '</div>';
          }).join('') + '</details>';
      }
      if (p.inputs !== undefined && p.inputs !== null) h += '<details class="adv" style="margin-top:4px"><summary>本阶段输入 inputs</summary>' + jsonBox(p.inputs) + '</details>';
      if (p.outputs !== undefined && p.outputs !== null) h += '<details class="adv" style="margin-top:4px"' + (ev === job.latest ? ' open' : '') + '><summary>本阶段输出 outputs</summary>' + jsonBox(p.outputs) + '</details>';
      if (p.evidence !== undefined && p.evidence !== null) h += '<details class="adv" style="margin-top:4px"><summary>证据 evidence</summary>' + jsonBox(p.evidence) + '</details>';
      h += '</div>';
    });

    h += '<div class="section-title">最新输入 inputs</div>';
    if (job.inputs !== undefined) {
      h += '<div class="small muted">来自事件 <span class="mono">' + esc(job.inputEv._event_id) + '</span> · seq ' + job.inputEv._seq + ' · ' + esc(job.inputEv.at || '') + '</div>' + jsonBox(job.inputs);
    } else h += '<div class="note">尚无输入记录（事件未带 payload.inputs）。</div>';

    h += '<div class="section-title">最新输出 outputs</div>';
    if (job.outputs !== undefined) {
      h += '<div class="small muted">来自事件 <span class="mono">' + esc(job.outputEv._event_id) + '</span> · seq ' + job.outputEv._seq + ' · ' + esc(job.outputEv.at || '') + '</div>' + jsonBox(job.outputs);
    } else h += '<div class="note">尚无输出记录（当前状态：' + esc(A.ds.statusInfo(job.status).label) + '）。</div>';

    h += '<div class="section-title">回执（' + job.receipts.length + '）</div>';
    if (!job.receipts.length) {
      h += '<div class="note">尚无回执记录。' + (job.unknown ? ' 回执未知：先核实，不重试、不重发。' : '') + '</div>';
    } else {
      job.receipts.forEach(function (r) {
        const si = A.ds.statusInfo(r.status);
        h += '<div class="attempt' + (r.status === 'succeeded' ? ' ok' : r.status === 'failed' ? ' bad' : '') + '">' +
          '<div class="row"><span class="mono small">seq ' + r.seq + ' · ' + esc(r.at || '—') + '</span>' +
          badge('回执 ' + (r.receipt_id || '—'), 'b-gray') +
          (r.receipt_status ? badge('回执状态 ' + r.receipt_status, 'b-gray') : '') +
          ui.badge(si.label, si.kind) + (r.verified ? badge('已在事件中核实', 'b-green') : '') + '</div>' +
          (r.receipt !== null && r.receipt !== undefined ? jsonBox(r.receipt) : '') +
          (r.evidence !== undefined && r.evidence !== null ? '<details class="adv"><summary>回执关联证据 evidence</summary>' + jsonBox(r.evidence) + '</details>' : '') +
          '</div>';
      });
    }
    if (job.flow_run_id) {
      h += '<div class="section-title">关联流程</div><div class="note">flow_run_id <span class="mono">' + esc(job.flow_run_id) + '</span> · ' +
        '<button class="btn small" data-act="d-open-flow" data-flow="' + esc(job.flow_run_id) + '">查看关联流程事件（只读）</button> ' +
        '<span class="small muted">流程属于 Agent 编排；自动化仅保留底层作业，不另建第二条主流程。</span></div>';
    }
    h += '<details class="adv" style="margin-top:10px"><summary>作业原始投影（JSON，供复核）</summary>' + jsonBox(rawJobView(job)) + '</details>';
    return h;
  }
  function openJob(key) {
    const job = S.jobByKey[key];
    if (!job) { ui.toast('该作业不在当前演示会话快照中（可能已被重置）', 'err'); ui.closeDrawer(); return; }
    DV.lastJobKey = key;
    const footer = '<button class="btn" data-act="drawer-close">关闭</button>' +
      (job.primary_op ? '<button class="btn small" data-act="d-lookup-op" data-op="' + esc(job.primary_op) + '">按操作号回查</button>' : '');
    ui.openDrawer({ title: '作业详情 · ' + (job.job_id || job.primary_op), html: jobDrawerHtml(job), footer: footer, wide: true });
  }

  function openFlow(flowRunId) {
    const f = S.flows[flowRunId];
    if (!f) { ui.toast('演示会话中未找到该流程实例', 'err'); return; }
    let h = '<div class="row">' + badge('流程实例 flow_run_id', 'b-gray') + '<span class="mono">' + esc(flowRunId) + '</span>' + f.scenarios.map(scenarioBadge).join('') +
      '<span class="grow"></span>' + badge('只读引用 · 编排流程', 'b-violet') + '</div>';
    h += '<div class="note" style="margin-top:8px">流程属于 Agent 编排（02），本页只读引用演示会话事件；<b>流程节点回执不另建第二条主流程</b>。带 job_id / operation_id 的步骤为自动化底层作业，保留底层作业、无独立周期；无编号的步骤不伪造作业。</div>';
    h += '<div class="kv" style="margin-top:8px"><dt>流程实例</dt><dd class="mono">' + esc(flowRunId) + '</dd>' +
      '<dt>阶段顺序</dt><dd>' + f.phases.map(function (x) { return esc(A.ds.phaseLabel(x)); }).join(' → ') + '</dd>' +
      '<dt>trace_id</dt><dd class="mono small">' + esc(f.traces.join('、') || '—') + '</dd>' +
      '<dt>关联作业 job_id</dt><dd class="mono small">' + (f.jobIds.length ? f.jobIds.map(function (jid) { const j = S.jobs.find(function (x) { return x.job_id === jid; }); return j ? '<button class="btn small" data-act="d-open-job" data-key="' + esc(j.key) + '">' + esc(jid) + '</button>' : esc(jid); }).join(' ') : '<span class="muted">—</span>') + '</dd>' +
      '<dt>时点</dt><dd class="mono small">' + esc(f.firstAt || '—') + ' → ' + esc(f.lastAt || '—') + '</dd></div>';
    h += '<div class="section-title">流程事件（' + f.events.length + ' 条，按 seq）</div>';
    f.events.forEach(function (ev) {
      const p = ev._p || {};
      const st = norm(ev.status);
      const si = A.ds.statusInfo(st);
      const cls = st === 'succeeded' ? ' ok' : st === 'failed' ? ' bad' : (st === 'unknown' || st === 'waiting') ? ' warn' : '';
      h += '<div class="attempt' + cls + '"><div class="row"><span class="mono small">seq ' + ev._seq + ' · ' + esc(ev.at || '—') + '</span>' + badge(A.ds.phaseLabel(ev.phase), 'b-blue') + ui.badge(si.label, si.kind) +
        (p.step_id ? '<span class="mono tiny muted">step ' + esc(String(p.step_id)) + '</span>' : '') +
        (p.job_id ? '<span class="mono tiny muted">job ' + esc(String(p.job_id)) + '</span>' : '') +
        (p.operation_id ? '<span class="mono tiny muted">op ' + esc(String(p.operation_id)) + '</span>' : '') +
        '<span class="grow"></span><span class="mono tiny muted">' + esc(ev._event_id) + '</span></div>' +
        '<div class="small" style="margin-top:2px">' + esc(ev.summary || '（无摘要）') + '</div></div>';
    });
    ui.openDrawer({ title: '关联流程实例（只读）· ' + flowRunId, html: h, footer: '<button class="btn" data-act="drawer-close">关闭</button>', wide: true });
  }

  /* ================= 调度管理 ================= */
  function renderSchedule(c) {
    if (gate(c)) return;
    let h = staleNote();
    h += '<div class="note info" id="schedRuleNote"><b>调度规则（演示）</b>：① 编排动作只保留底层作业，<b>无独立周期</b>（不建调度任务）；② 「策略运行监控（按周）」<b>仅在启用后建 1 条调度</b>（重复启用/重复事件不新增）；③ 主线每次<b>推进一周</b>生成 1 条本期触发及关联流程（phase=monitor 事件；同周重复事件按周归并，不重复计数）。不启动真实定时器。</div>';
    const pend = S.jobs.filter(function (j) { return j.unknown && !j.verified; }).length;
    const orch = S.jobs.filter(function (j) { return j.orchestrated; });
    h += '<div class="kpi" style="margin-top:10px">' +
      kpi(S.schedules.length, '周期调度（启用后）', 'kpiSched') +
      kpi(orch.length, '编排底层作业（无独立周期）', 'kpiOrch') +
      kpi(S.triggers.length, '本期触发（推进一周）', 'kpiTrig') +
      kpi(pend, '回执未知待核实', 'kpiPend') + '</div>';

    h += '<div class="section-title">调度任务（周期任务）</div>';
    if (!S.schedules.length) {
      h += '<div class="note warn" id="schedNotEnabled"><b>监控未启用：调度 0 条</b>。启用事件（phase=enable，或 plan_confirm 且 payload.track / schedule=weekly 等配置跟踪）到达后，仅创建 1 条「策略运行监控（按周）」调度；未启用前不预建调度。</div>';
    } else {
      h += '<div class="table-wrap short"><table class="table" id="schedTable"><thead><tr><th>调度号</th><th>名称</th><th>关联模板</th><th>触发规则</th><th>创建依据（启用事件）</th><th>本期触发</th><th>关联流程</th><th>状态</th></tr></thead><tbody>';
      S.schedules.forEach(function (s) {
        h += '<tr><td class="mono small">' + esc(s.id) + '</td>' +
          '<td><b>' + esc(s.name) + '</b><br><span class="small muted">仅此 1 条（count=' + s.count + '；启用事件 ' + S.enableEvents.length + ' 条，重复不新增）</span></td>' +
          '<td class="mono small">' + esc(s.templateId) + '</td>' +
          '<td class="small">' + esc(s.rule) + '</td>' +
          '<td class="small">' + (s.enabledBy ? '<span class="mono">' + esc(s.enabledBy) + '</span> @ ' + esc(s.createdAt) : '<span class="muted">由 monitor 事件推断（未见启用事件）</span>') + '</td>' +
          '<td class="small">' + s.triggers + ' 条</td><td class="small">' + s.flows + ' 个</td>' +
          '<td>' + badge(s.status, 'b-green') + badge('模拟', 'b-amber') + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }

    h += '<div class="section-title">编排动作 → 底层作业（保留底层作业 · 无独立周期）</div>';
    if (!orch.length) {
      h += '<div class="note" id="orchEmpty">尚未出现编排步骤产生的底层作业事件（事件带 flow_run_id / step_id 且带 job_id / operation_id）。</div>';
    } else {
      h += '<div class="table-wrap"><table class="table" id="orchTable"><thead><tr><th>作业号 job_id</th><th>操作号 operation_id</th><th>动作模板</th><th>flow_run_id / step_id</th><th>状态</th><th>回执</th><th>时点</th><th>调度</th></tr></thead><tbody>';
      orch.forEach(function (j) {
        h += '<tr class="clickable" data-act="d-open-job" data-key="' + esc(j.key) + '" data-job="' + esc(j.job_id) + '" data-op="' + esc(j.primary_op) + '">' +
          '<td class="mono small">' + (j.job_id ? esc(j.job_id) : '<span class="muted">（无 job_id）</span>') + '</td>' +
          '<td class="mono small">' + esc(j.primary_op || '—') + '</td><td>' + esc(j.templateName) + '</td>' +
          '<td class="mono small">' + esc(j.flow_run_id || '—') + '<br><span class="muted">' + esc(j.step_ids.join('、') || '—') + '</span></td>' +
          '<td>' + statusBadge(j.status) + '</td><td>' + receiptBadge(j) + '</td><td class="mono small">' + esc(j.lastAt || '—') + '</td>' +
          '<td>' + badge('无独立周期', 'b-gray') + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }

    h += '<div class="section-title">本期触发（推进一周 → 本期触发 + 关联流程）</div>';
    if (!S.triggers.length) {
      h += '<div class="note" id="trigEmpty">尚无本期触发：主线“推进一周”产生 phase=monitor 事件（带 week_label、flow_run_id、job_id、operation_id、回执）后在此展示；未进入该步不预造记录。</div>';
    } else {
      h += '<div class="table-wrap"><table class="table" id="trigTable"><thead><tr><th>期次 week_label</th><th>状态</th><th>触发时点</th><th>关联流程 flow_run_id</th><th>作业 job_id</th><th>操作号 operation_id</th><th>回执</th><th>摘要</th></tr></thead><tbody>';
      S.triggers.forEach(function (t) {
        h += '<tr class="clickable" data-act="d-open-trigger" data-key="' + esc(t.key) + '">' +
          '<td class="mono small">' + esc(t.week_label) + '</td><td>' + statusBadge(t.status) + (t.absorbed ? ' ' + badge('重复已吸收 ' + t.absorbed, 'b-gray') : '') + '</td>' +
          '<td class="mono small">' + esc(t.at || '—') + '</td>' +
          '<td class="mono small">' + (t.flow_run_id ? esc(t.flow_run_id) : '<span class="muted">（空）</span>') + '</td>' +
          '<td class="mono small">' + (t.job_id ? esc(t.job_id) : '<span class="muted">（空）</span>') + '</td>' +
          '<td class="mono small">' + (t.operation_id ? esc(t.operation_id) : '<span class="muted">（空）</span>') + '</td>' +
          '<td class="small">' + (t.receipt_id ? '<span class="mono">' + esc(t.receipt_id) + '</span>' : '<span class="muted">—</span>') + (t.receipt_status ? ' ' + badge(t.receipt_status, t.receipt_status === 'unknown' ? 'b-amber' : 'b-gray') : '') + (t.status === 'unknown' && !t.receipt_id ? ' ' + badge('回执未知 · 先核实', 'b-amber') : '') + '</td>' +
          '<td class="small">' + esc(t.summary || '—') + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    c.innerHTML = h;
  }

  function openTrigger(key) {
    const t = S.triggers.find(function (x) { return x.key === key; });
    if (!t) { ui.toast('该本期触发不在当前演示会话快照中', 'err'); return; }
    const si = A.ds.statusInfo(t.status);
    const job = t.operation_id ? A.ds.findJobByOp(t.operation_id) : (t.job_id ? S.jobs.find(function (j) { return j.job_id === t.job_id; }) : null);
    let h = '<div class="row">' + badge('本期触发', 'b-teal') + badge('期次 ' + t.week_label, 'b-blue') + ui.badge(si.label, si.kind) + badge('演示会话 · 模拟', 'b-amber') +
      '<span class="grow"></span><span class="mono small">' + esc(t.event_id) + '</span></div>';
    h += '<div class="note" style="margin-top:8px">主线“推进一周”→ 生成 1 条本期触发（phase=monitor）及关联流程 flow_run_id；同一期次重复事件按周归并、不重复计数；流程节点回执不另建第二条主流程。' +
      (t.absorbed ? ' 本期已吸收同 event_id 重复送达 ' + t.absorbed + ' 条。' : '') + '</div>';
    h += '<div class="kv" style="margin-top:8px">' +
      '<dt>期次 week_label</dt><dd class="mono">' + esc(t.week_label) + '</dd>' +
      '<dt>触发时点 at</dt><dd class="mono small">' + esc(t.at || '—') + '</dd>' +
      '<dt>状态</dt><dd>' + ui.badge(si.label, si.kind) + '</dd>' +
      '<dt>关联流程 flow_run_id</dt><dd class="mono">' + (t.flow_run_id ? esc(t.flow_run_id) : '<span class="muted">（空）</span>') +
      (t.flow_run_id && S.flows[t.flow_run_id] ? ' <button class="btn small" data-act="d-open-flow" data-flow="' + esc(t.flow_run_id) + '">查看关联流程事件</button>' : '') + '</dd>' +
      '<dt>作业 job_id</dt><dd class="mono">' + (t.job_id ? esc(t.job_id) : '<span class="muted">（空）</span>') + (job ? ' <button class="btn small" data-act="d-open-job" data-key="' + esc(job.key) + '">打开作业详情</button>' : '') + '</dd>' +
      '<dt>操作号 operation_id</dt><dd class="mono">' + (t.operation_id ? esc(t.operation_id) : '<span class="muted">（空）</span>') + '</dd>' +
      '<dt>回执</dt><dd>' + (t.receipt_id ? '<span class="mono small">' + esc(t.receipt_id) + '</span>' : '') + (t.receipt_status ? ' ' + badge('回执状态 ' + t.receipt_status, t.receipt_status === 'unknown' ? 'b-amber' : 'b-gray') : '') +
      (t.status === 'unknown' ? ' ' + badge('回执未知 · 先核实', 'b-amber') + ' <span class="small muted">不重试、不重发；按原 operation_id 查回原作业回执</span>' : '') +
      (!t.receipt_id && !t.receipt_status && t.status !== 'unknown' ? '<span class="muted">尚无回执号（状态：' + esc(si.label) + '）</span>' : '') + '</dd>' +
      '<dt>场景 / trace_id</dt><dd>' + scenarioBadge(t.scenario) + ' <span class="mono small">' + esc(t.trace_id || '—') + '</span></dd>' +
      '<dt>摘要</dt><dd class="small">' + esc(t.summary || '—') + '</dd></div>';
    h += '<div class="section-title">本期输入 inputs</div>' + (t.inputs !== undefined ? jsonBox(t.inputs) : '<div class="note">事件未带 inputs 字段。</div>');
    h += '<div class="section-title">本期输出 outputs</div>' + (t.outputs !== undefined ? jsonBox(t.outputs) : '<div class="note">事件未带 outputs 字段。</div>');
    if (t.receipt !== undefined && t.receipt !== null) h += '<div class="section-title">回执原文</div>' + jsonBox(t.receipt);
    if (t.history && t.history.length > 1) {
      h += '<details class="adv" style="margin-top:8px"><summary>同组事件历史（' + t.history.length + ' 条，按 seq）</summary>' +
        t.history.map(function (x) { return '<div class="small"><span class="mono">seq ' + x._seq + ' · ' + esc(x.at || '') + '</span> · ' + esc(A.ds.statusInfo(norm(x.status)).label) + ' · ' + esc(x.summary || '') + '</div>'; }).join('') + '</details>';
    }
    let footer = '<button class="btn" data-act="drawer-close">关闭</button>';
    if (job) footer += '<button class="btn small" data-act="d-open-job" data-key="' + esc(job.key) + '">作业详情</button>';
    if (t.flow_run_id && S.flows[t.flow_run_id]) footer += '<button class="btn small" data-act="d-open-flow" data-flow="' + esc(t.flow_run_id) + '">关联流程</button>';
    ui.openDrawer({ title: '本期触发 · ' + t.week_label, html: h, footer: footer, wide: true });
  }

  /* ================= 模板管理 ================= */
  function tplJobsLatest(tplId) {
    const jobs = A.ds.jobsByTemplate(tplId);
    return { jobs: jobs, latest: jobs[0] || null };
  }
  function renderTemplates(c) {
    if (gate(c)) return;
    let h = staleNote();
    h += '<div class="note info" id="tplNote"><b>预置动作模板（只读）</b>：模板定义只预置一次；主线/编排按需调用后只生成运行记录（作业按 job_id / operation_id 投影），不会因点击而增加流程定义或周期任务。共 ' + P.TEMPLATES.length + ' 个模板。</div>';
    const f = DV.tpls;
    const q = String(f.q || '').trim().toLowerCase();
    const list = P.TEMPLATES.filter(function (t) {
      if (f.kind && t.kind !== f.kind) return false;
      if (q && (t.name + ' ' + t.id + ' ' + t.desc + ' ' + t.capability).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    h += '<div class="filters" style="margin-top:10px">' +
      '<label class="field"><span>类别</span><select class="select" data-onchange="d-tpl-kind" id="fltTplKind">' +
      selOpts([{ v: '', label: '全部类别' }, { v: 'analysis', label: '分析动作' }, { v: 'monitor', label: '监控动作' }], f.kind) + '</select></label>' +
      '<label class="field"><span>关键字</span><input class="input" id="fltTplQ" style="width:240px" data-onchange="d-tpl-q" value="' + esc(f.q) + '" placeholder="模板名 / 能力 / 说明"></label>' +
      '<span class="small muted">显示 ' + list.length + ' / ' + P.TEMPLATES.length + ' 个模板</span></div>';
    h += '<div class="grid" id="tplGrid">';
    list.forEach(function (t) {
      const tj = tplJobsLatest(t.id);
      const rule = t.scheduleRule === 'monitor_on_enable' ? '启用后建 1 条周调度' : '编排按需 · 无独立周期';
      h += '<div class="card clickable" data-act="d-tpl-open" data-id="' + esc(t.id) + '" data-tpl="' + esc(t.id) + '">' +
        '<div class="row"><h3>' + esc(t.name) + '</h3><span class="grow"></span>' +
        badge(t.kind === 'monitor' ? '监控动作' : '分析动作', t.kind === 'monitor' ? 'b-violet' : 'b-blue') +
        badge(A.ds.phaseLabel(t.phase), 'b-gray') + '</div>' +
        '<div class="small" style="margin-top:4px">' + esc(t.desc) + '</div>' +
        '<div class="meta" style="margin-top:6px"><span>模板 <span class="mono">' + esc(t.id) + '</span></span><span>能力：' + esc(t.capability.split('（')[0]) + '</span><span>规则：' + esc(rule) + '</span></div>' +
        '<div class="row" style="margin-top:6px"><span class="small muted">关联作业 ' + tj.jobs.length + ' 个</span>' +
        (tj.latest ? statusBadge(tj.latest.status) + badge(tj.latest.scenario === 'promo' ? 'A' : tj.latest.scenario === 'trial' ? 'B' : tj.latest.scenario, 'b-gray') : badge('尚未产生作业', 'b-gray')) +
        '<span class="grow"></span><span class="small" style="color:var(--accent-ink)">查看模板详情 →</span></div></div>';
    });
    h += '</div>';
    if (!list.length) h += '<div class="empty">没有符合筛选条件的模板。</div>';
    c.innerHTML = h;
  }
  function openTpl(id) {
    const t = P.templateById(id);
    if (!t) return;
    const tj = tplJobsLatest(id);
    const rule = t.scheduleRule === 'monitor_on_enable' ? '启用后建 1 条周调度（推进一周 → 本期触发 + 关联流程；重复启用/重复事件不新增）' : '编排/主线按需调用：保留底层作业，无独立周期、不建调度任务';
    let h = '<div class="row">' + badge(t.kind === 'monitor' ? '监控动作' : '分析动作', t.kind === 'monitor' ? 'b-violet' : 'b-blue') +
      badge(A.ds.phaseLabel(t.phase), 'b-gray') + badge('预置 v1.0 · 只读', 'b-green') + badge('演示预置 · 模拟', 'b-amber') + '</div>';
    h += '<div class="note" style="margin-top:8px">' + esc(t.desc) + '</div>';
    h += '<div class="kv" style="margin-top:8px">' +
      '<dt>模板号</dt><dd class="mono">' + esc(t.id) + '</dd>' +
      '<dt>类别 / 阶段</dt><dd>' + (t.kind === 'monitor' ? '监控动作' : '分析动作') + ' · ' + esc(A.ds.phaseLabel(t.phase)) + '（phase ' + esc(t.phase) + '）</dd>' +
      '<dt>对应能力</dt><dd>' + esc(t.capability) + '</dd>' +
      '<dt>输入口径</dt><dd class="small">' + esc(t.inputs) + '</dd>' +
      '<dt>输出口径</dt><dd class="small">' + esc(t.outputs) + '</dd>' +
      '<dt>调度规则</dt><dd>' + esc(rule) + '</dd></div>';
    h += '<div class="section-title">参数契约</div><table class="table" id="tplParamsTable"><thead><tr><th>参数</th><th>含义</th><th>示例</th></tr></thead><tbody>' +
      t.params.map(function (p) { return '<tr><td class="mono small">' + esc(p.key) + '</td><td>' + esc(p.label) + '</td><td class="mono small">' + esc(p.example) + '</td></tr>'; }).join('') + '</tbody></table>';
    h += '<div class="section-title">关联作业（来自演示会话事件：' + tj.jobs.length + '）</div>';
    if (!tj.jobs.length) h += '<div class="note">尚未产生该模板的作业事件（未进入该步不预造记录）。</div>';
    else {
      h += '<div class="table-wrap short"><table class="table"><thead><tr><th>作业号 job_id</th><th>操作号 operation_id</th><th>场景</th><th>状态</th><th>回执</th><th>时点</th></tr></thead><tbody>';
      tj.jobs.forEach(function (j) {
        h += '<tr class="clickable" data-act="d-tpl-job" data-key="' + esc(j.key) + '"><td class="mono small">' + (j.job_id ? esc(j.job_id) : '—') + '</td><td class="mono small">' + esc(j.primary_op || '—') + '</td>' +
          '<td>' + scenarioBadge(j.scenario) + '</td><td>' + statusBadge(j.status) + (j.orchestrated ? ' ' + badge('编排底层作业', 'b-violet') : '') + '</td><td>' + receiptBadge(j) + '</td><td class="mono small">' + esc(j.lastAt || '—') + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    if (t.id === 'tpl-monitor-weekly') {
      h += '<div class="section-title">调度与本期触发</div>' + (S.monitorEnabled
        ? '<div class="note ok" id="tplMonitorState">监控已启用：调度 ' + S.schedules.length + ' 条（<span class="mono">' + esc(S.schedules[0].id) + '</span>），本期触发 ' + S.triggers.length + ' 条。</div>'
        : '<div class="note warn" id="tplMonitorState">监控未启用：调度 0 条（未启用前不预建调度）。</div>');
    }
    ui.openDrawer({ title: '动作模板 · ' + t.name, html: h, footer: '<button class="btn" data-act="drawer-close">关闭</button>', wide: true });
  }

  /* ================= 任务管理 ================= */
  function renderTasks(c) {
    if (gate(c)) return;
    let h = staleNote();
    h += '<div class="note info" id="taskNote"><b>原型任务管理（只读）</b>：任务来自预置模板，不提供新建/编辑/启停入口（避免每点一次就多一份流程定义或周期任务）。编排动作任务由主线/编排步骤按需调用：<b>保留底层作业、无独立周期</b>；监控任务<b>仅在启用后生成 1 条周调度</b>。</div>';
    const pend = S.jobs.filter(function (j) { return j.unknown && !j.verified; }).length;
    h += '<div class="kpi" style="margin-top:10px">' +
      kpi(P.TEMPLATES.length, '预置任务（只读）', 'kpiTasks') +
      kpi(S.jobs.length, '已产生作业（按 job_id）', 'kpiTaskJobs') +
      kpi(S.schedules.length, '周期调度（启用后）', 'kpiTaskSched') +
      kpi(pend, '回执未知待核实', 'kpiTaskPend') + '</div>';

    const analysis = P.TEMPLATES.filter(function (t) { return t.kind !== 'monitor'; });
    const monitor = P.TEMPLATES.filter(function (t) { return t.kind === 'monitor'; });
    h += '<div class="section-title">编排动作任务（按需调用 · 无独立周期）</div>';
    h += '<div class="table-wrap"><table class="table" id="taskTable"><thead><tr><th>预置任务</th><th>对应动作模板</th><th>调用方式</th><th>周期 / 调度</th><th>最近作业</th><th>关联</th></tr></thead><tbody>';
    analysis.forEach(function (t) {
      const tj = tplJobsLatest(t.id);
      h += '<tr class="clickable" data-act="d-tpl-open" data-id="' + esc(t.id) + '" data-tpl="' + esc(t.id) + '">' +
        '<td><b>' + esc(t.name) + '</b><br><span class="small muted">' + esc(t.id) + '</span></td>' +
        '<td class="small">' + esc(t.phase ? A.ds.phaseLabel(t.phase) : '—') + '</td>' +
        '<td class="small">主线 / 编排步骤按需调用</td>' +
        '<td>' + badge('无独立周期', 'b-gray') + ' <span class="small muted">不建调度</span></td>' +
        '<td class="small">' + (tj.latest
          ? statusBadge(tj.latest.status) + ' <span class="mono tiny">' + esc(tj.latest.job_id || tj.latest.primary_op) + '</span><br><span class="muted">' + esc(tj.latest.lastAt || '') + '</span>'
          : '<span class="muted">尚未产生作业</span>') + '</td>' +
        '<td class="small">作业 ' + tj.jobs.length + ' 个</td></tr>';
    });
    h += '</tbody></table></div>';

    h += '<div class="section-title">监控任务（启用后建一条调度 · 推进一周生成本期触发）</div>';
    monitor.forEach(function (t) {
      const tj = tplJobsLatest(t.id);
      const on = S.monitorEnabled && S.schedules.length > 0;
      h += '<div class="card" id="monitorTaskCard" data-tpl="' + esc(t.id) + '">' +
        '<div class="row"><b>' + esc(t.name) + '</b>' + (on ? badge('已启用 · 调度 1 条', 'b-green') : badge('未启用 · 调度 0 条', 'b-amber')) + badge('模拟', 'b-amber') +
        '<span class="grow"></span><button class="btn small" data-act="d-tpl-open" data-id="' + esc(t.id) + '">查看模板</button></div>' +
        '<div class="small" style="margin-top:4px">' + esc(t.desc) + '</div>' +
        '<div class="kv" style="margin-top:8px">' +
        '<dt>触发方式</dt><dd>启用后建 1 条周调度；主线“推进一周”→ 1 条本期触发 + 关联流程（不新建第二条流程/周期任务）</dd>' +
        '<dt>当前状态</dt><dd id="monitorTaskState">' + (on
          ? '调度 <span class="mono">' + esc(S.schedules[0].id) + '</span> @ ' + esc(S.schedules[0].createdAt || '—') + '（' + (S.schedules[0].enabledBy ? '启用事件 <span class="mono">' + esc(S.schedules[0].enabledBy) + '</span>' : '由 monitor 事件推断') + '）· 本期触发 ' + S.triggers.length + ' 条'
          : '未启用：尚未创建调度（0 条）；启用事件到达后仅创建 1 条') + '</dd>' +
        '<dt>最近本期触发</dt><dd>' + (S.triggers.length ? '<button class="btn small" data-act="d-open-trigger" data-key="' + esc(S.triggers[0].key) + '">期次 ' + esc(S.triggers[0].week_label) + ' · ' + esc(S.triggers[0].at || '') + '</button>' : '<span class="muted">尚无</span>') + '</dd>' +
        '<dt>关联作业</dt><dd>' + (tj.jobs.length ? tj.jobs.length + ' 个（<button class="btn small" data-act="d-runs-tab-go">到运行管理查看</button>）' : '<span class="muted">尚无</span>') + '</dd>' +
        '</div></div>';
    });
    h += '<div class="row" style="margin-top:10px"><button class="btn small" data-act="d-go-schedule" id="btnGoSchedule">前往调度管理（' + S.schedules.length + ' 条调度 / ' + S.triggers.length + ' 条本期触发）</button>' +
      '<button class="btn small" data-act="d-go-runs" id="btnGoRuns">前往运行管理（' + S.jobs.length + ' 个作业）</button></div>';
    c.innerHTML = h;
  }

  /* ================= 动作 ================= */
  A.views.tasks = renderTasks;
  A.views.schedule = renderSchedule;
  A.views.runs = renderRuns;
  A.views.templates = renderTemplates;

  A.actions['d-runs-tab'] = function (d) { DV.runs.tab = d.tab; ui.rerender(); };
  A.actions['d-runs-tab-go'] = function () { ui.closeDrawer(); ui.go('runs'); };
  A.actions['d-go-schedule'] = function () { ui.go('schedule'); };
  A.actions['d-go-runs'] = function () { ui.go('runs'); };
  A.actions['d-runs-scenario'] = function (d, el) { DV.runs.scenario = el.value; ui.rerender(); };
  A.actions['d-runs-status'] = function (d, el) { DV.runs.status = el.value; ui.rerender(); };
  A.actions['d-runs-kind'] = function (d, el) { DV.runs.kind = el.value; ui.rerender(); };
  A.actions['d-runs-q'] = function (d, el) { DV.runs.q = el.value; ui.rerender(); };
  A.actions['d-runs-clear'] = function () { DV.runs.q = ''; DV.runs.scenario = ''; DV.runs.status = ''; DV.runs.kind = ''; ui.rerender(); };
  A.actions['d-open-job'] = function (d) { if (ui.D) ui.closeDrawer(); openJob(d.key); };
  A.actions['d-lookup-run'] = function () {
    const el = document.getElementById('lkOp');
    const op = String((el && el.value) || DV.lookup.op || '').trim();
    DV.lookup.op = op; DV.lookup.ran = true;
    ui.rerender();
  };
  A.actions['d-lookup-op'] = function (d) {
    ui.closeDrawer();
    DV.runs.tab = 'lookup'; DV.lookup.op = String(d.op || ''); DV.lookup.ran = true;
    ui.rerender();
  };
  A.actions['d-verify'] = function (d) { verifyAction(String(d.op || '')); };
  A.actions['d-open-flow'] = function (d) { if (ui.D) ui.closeDrawer(); openFlow(d.flow); };
  A.actions['d-open-trigger'] = function (d) { openTrigger(d.key); };
  A.actions['d-tpl-kind'] = function (d, el) { DV.tpls.kind = el.value; ui.rerender(); };
  A.actions['d-tpl-q'] = function (d, el) { DV.tpls.q = el.value; ui.rerender(); };
  A.actions['d-tpl-open'] = function (d) { openTpl(d.id); };
  A.actions['d-tpl-job'] = function (d) { if (ui.D) ui.closeDrawer(); openJob(d.key); };

  async function verifyAction(op) {
    if (!op) return;
    ui.toast('核实中：重读演示会话并按原操作号只读回查…');
    await A.ds.reload('verify');
    const failed = S.status === 'error' ? S.error : '';
    const res = A.ds.verifyOp(op, failed);
    ui.toast(res.prefix ? ('重读失败，按上次快照核实：' + res.short) : res.short, res.ok ? 'ok' : 'err');
    ui.rerender();
    if (DV.lastJobKey && S.jobByKey[DV.lastJobKey]) openJob(DV.lastJobKey);
  }

  /* ---------- 深链参数落地（只识别 tab/op/trace_id；旧参数 real/base 忽略） ---------- */
  function applyDeepLink() {
    if (DV.linked) return;
    const link = S.link || {};
    if (!link.op && link.tab !== 'lookup' && !link.trace) return;
    DV.linked = true;
    ui.V.menu = 'runs';
    if (link.op || link.tab === 'lookup') {
      DV.runs.tab = 'lookup';
      if (link.op) { DV.lookup.op = link.op; DV.lookup.ran = true; }
    } else if (link.trace) {
      DV.runs.tab = 'list';
      DV.runs.q = link.trace;
    }
    ui.V.stack = [];
    ui.saveView();
    ui.render({ top: true });
  }
  A.on('ds-loaded', function () { applyDeepLink(); });
})();