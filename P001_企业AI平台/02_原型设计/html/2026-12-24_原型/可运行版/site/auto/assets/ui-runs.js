/* 自动化任务管理 · 四菜单交互原型 v1.0 · 运行管理
 * 列表 + 详情抽屉；待处理数量可筛选；区分独立作业、节点回执、触发记录；
 * 显示任务版本、原始计划、调整后计划、实际开始（未开始留空）、来源、操作号及结果；
 * 执行完成与业务生效分列；未知先核实；取消先显示取消中，按后续回执更新；
 * 普通立即运行与强制运行分开；批量操作逐项展示结果；人工变更确认一次并记录原因与前后差异。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const ui = A.ui, esc = A.esc, T = A.task, N = A.run;
  const V = ui.V;
  let sel = [];

  function renderList(c) {
    const f = V.runs;
    const all = N.list({});
    const list = N.list(f);
    const pend = N.pendingCount();
    let h = '<div class="tabs">' +
      '<button class="tab' + (f.tab !== 'batch' && f.tab !== 'inspect' && f.tab !== 'lookup' ? ' active' : '') + '" data-act="runs-tab" data-tab="list">运行列表</button>' +
      '<button class="tab' + (f.tab === 'batch' ? ' active' : '') + '" data-act="runs-tab" data-tab="batch">批量明细</button>' +
      '<button class="tab' + (f.tab === 'inspect' ? ' active' : '') + '" data-act="runs-tab" data-tab="inspect">巡检与补跑</button>' +
      '<button class="tab' + (f.tab === 'lookup' ? ' active' : '') + '" data-act="runs-tab" data-tab="lookup">操作号回查</button>' +
      '</div>';
    if (f.tab === 'batch') { c.innerHTML = h + renderBatches(); return; }
    if (f.tab === 'inspect') { c.innerHTML = h + renderInspect(); return; }
    if (f.tab === 'lookup') { c.innerHTML = h + renderLookup(); return; }

    h += '<div class="kpi" style="margin-bottom:10px">' +
      '<div class="k clickable" data-act="runs-kpi" data-k="all"><b>' + all.length + '</b><span>全部记录</span></div>' +
      '<div class="k clickable" data-act="runs-kpi" data-k="pending"><b>' + pend + '</b><span>待处理（可筛选）</span></div>' +
      '<div class="k clickable" data-act="runs-kpi" data-k="unknown"><b>' + all.filter(function (r) { return r.status === 'unknown'; }).length + '</b><span>结果未知</span></div>' +
      '<div class="k clickable" data-act="runs-kpi" data-k="cancel"><b>' + all.filter(function (r) { return r.status === 'cancel_requested'; }).length + '</b><span>取消中</span></div>' +
      '<div class="k clickable" data-act="runs-kpi" data-k="failed"><b>' + all.filter(function (r) { return r.status === 'failed'; }).length + '</b><span>执行失败</span></div>' +
      '<div class="k"><b>' + all.filter(function (r) { return r.status === 'succeeded' && r.bizResult === 'applied'; }).length + '</b><span>执行完成且业务生效</span></div>' +
      '</div>';
    h += '<div class="filters">' +
      '<label class="field"><span>搜索（操作号/任务/期次/流程实例）</span><input class="input" data-oninput="runs-q" value="' + esc(f.q) + '"></label>' +
      '<label class="field"><span>记录类型</span><select class="select" data-onchange="runs-kind"><option value="">全部</option>' +
      A.ENUM.runKind.map(function (o) { return '<option value="' + o.v + '"' + (f.kind === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>执行状态</span><select class="select" data-onchange="runs-status"><option value="">全部</option>' +
      A.ENUM.jobStatus.map(function (o) { return '<option value="' + o.v + '"' + (f.status === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>来源</span><select class="select" data-onchange="runs-source"><option value="">全部</option>' +
      A.ENUM.runSource.map(function (o) { return '<option value="' + o.v + '"' + (f.source === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>任务</span><select class="select" data-onchange="runs-task"><option value="">全部</option>' +
      (A.state.tasks || []).map(function (t) { return '<option value="' + esc(t.id) + '"' + (f.taskId === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="inline"><input type="checkbox" data-onchange="runs-pending"' + (f.pending ? ' checked' : '') + '> 只看待处理</label>' +
      '<span class="grow"></span>' +
      '<button class="btn small" data-act="runs-clear">清除筛选</button></div>';
    h += '<div class="row" style="margin-bottom:8px">' +
      '<span class="small muted">已选 ' + sel.length + ' 条</span>' +
      '<button class="btn small" data-act="runs-batch" data-op="verify"' + (sel.length ? '' : ' disabled') + '>批量核实</button>' +
      '<button class="btn small" data-act="runs-batch" data-op="retry"' + (sel.length ? '' : ' disabled') + '>批量重试</button>' +
      '<button class="btn small" data-act="runs-batch" data-op="cancel"' + (sel.length ? '' : ' disabled') + '>批量请求取消</button>' +
      '<button class="btn small" data-act="runs-batch" data-op="reconcile"' + (sel.length ? '' : ' disabled') + '>批量对账</button>' +
      '<span class="small muted">批量只确认一次，提交后逐项返回成功、失败、待核实或未处理及原因</span></div>';
    h += '<div class="table-wrap"><table class="table"><thead><tr>' +
      '<th style="width:28px"></th><th>类型</th><th>任务 / 版本</th><th>原始计划</th><th>调整后计划</th><th>实际开始</th><th>来源</th><th>操作号</th><th>执行状态</th><th>业务结果</th></tr></thead><tbody>';
    list.forEach(function (r) {
      const checked = sel.indexOf(r.id) >= 0;
      h += '<tr class="clickable' + (checked ? ' selected' : '') + '" data-act="run-open" data-id="' + esc(r.id) + '">' +
        '<td data-act="run-sel" data-id="' + esc(r.id) + '"><input type="checkbox"' + (checked ? ' checked' : '') + '></td>' +
        '<td>' + ui.kindBadge(r.kind) + '</td>' +
        '<td>' + esc(r.taskName || '（编排节点调用）') + '<div class="small muted">模板 ' + esc(r.templateVersion || '—') + ' · 配置修订 ' + esc(r.configRev || '—') + '</div></td>' +
        '<td class="mono">' + (r.originalPlannedMs ? esc(A.fmt(r.originalPlannedMs, A.DEFAULT_TZ)) : '<span class="muted">—</span>') + '</td>' +
        '<td class="mono">' + (r.adjustedPlannedMs ? esc(A.fmt(r.adjustedPlannedMs, A.DEFAULT_TZ)) : '<span class="muted">—</span>') + '</td>' +
        '<td class="mono">' + (r.actualStartMs ? esc(A.fmt(r.actualStartMs, A.DEFAULT_TZ)) : '<span class="muted">（未开始）</span>') + '</td>' +
        '<td>' + esc(A.label('runSource', r.source)) + (r.recovery ? ' ' + ui.badge('recovery', 'b-amber') : '') + '</td>' +
        '<td class="mono small">' + esc(r.operationId) + '</td>' +
        '<td>' + ui.jobStatusBadge(r.status) + '</td>' +
        '<td>' + ui.bizBadge(r.bizResult) + '</td></tr>';
    });
    if (!list.length) h += '<tr><td colspan="10" class="center muted">没有符合条件的运行记录</td></tr>';
    h += '</tbody></table></div>';
    c.innerHTML = h;
  }

  /* ---------------- 详情抽屉 ---------------- */
  function openRun(id) {
    const r = N.get(id);
    if (!r) { ui.toast('记录不存在', 'err'); return; }
    const t = r.taskId ? T.get(r.taskId) : null;
    let h = '<div class="row">' + ui.kindBadge(r.kind) + ui.jobStatusBadge(r.status) + ui.bizBadge(r.bizResult) +
      (r.recovery ? ui.badge('补跑 recovery', 'b-amber') : '') + '<span class="grow"></span>' +
      '<span class="mono small">' + esc(r.operationId) + '</span></div>';
    h += '<div class="kv" style="margin-top:8px">' +
      '<dt>任务</dt><dd>' + esc(r.taskName || '（编排节点调用，无所属任务）') + '</dd>' +
      '<dt>任务版本</dt><dd>模板 ' + esc(r.templateId || '—') + ' @ ' + esc(r.templateVersion || '—') + '；配置修订 ' + esc(r.configRev || '—') + '</dd>' +
      '<dt>执行目标</dt><dd>' + esc(r.targetName || '—') + '（' + esc(A.label('targetKind', r.targetKind)) + ' ' + esc(r.targetVersion || '') + '）</dd>' +
      '<dt>' + A.term('three_times') + '</dt><dd class="mono">原始 ' + (r.originalPlannedMs ? esc(A.fmt(r.originalPlannedMs, A.DEFAULT_TZ)) : '—') +
      '；调整后 ' + (r.adjustedPlannedMs ? esc(A.fmt(r.adjustedPlannedMs, A.DEFAULT_TZ)) : '—') +
      '；实际开始 ' + (r.actualStartMs ? esc(A.fmt(r.actualStartMs, A.DEFAULT_TZ)) : '（未开始，留空）') + '</dd>' +
      '<dt>来源</dt><dd>' + esc(A.label('runSource', r.source)) + (r.forcedReason ? '；强制原因：' + esc(r.forcedReason) : '') + (r.forcedFrom ? '；关联原操作 ' + esc(r.forcedFrom) : '') + '</dd>' +
      '<dt>' + A.term('operation_id') + '</dt><dd class="mono">' + esc(r.operationId) + '；尝试 ' + r.attempt + '</dd>' +
      '<dt>业务身份</dt><dd class="mono small">identity ' + esc((r.identityKey || '').slice(0, 16)) + '…；content ' + esc((r.contentDigest || '').slice(0, 16)) + '…</dd>' +
      '<dt>错误</dt><dd>' + esc(A.label('errorCode', r.errorCode)) + (r.errorMessage ? '：' + esc(r.errorMessage) : '') + '</dd>' +
      '<dt>回执</dt><dd>' + (r.receipt ? '<span class="mono">' + esc(r.receipt.receiptId) + '</span>（' + esc(r.receipt.bizStatus) + '）' : '—') + '</dd>' +
      '<dt>核实依据</dt><dd>' + esc(r.verifyBasis || '—') + '</dd>' +
      '<dt>取数依据</dt><dd>' + esc(r.dataPolicy ? A.label('dataPolicy', r.dataPolicy) : '—') + (r.dataBasis ? '；' + esc(r.dataBasis) : '') + '</dd>' +
      '<dt>期次标识</dt><dd class="mono small">' + esc(r.phaseKey || '—') + '</dd>' +
      '</div>';
    if (r.flow) {
      h += '<div class="note info" style="margin-top:8px"><b>关联编排</b>：流程实例 <span class="mono">' + esc(r.flow.flowRunId || '—') + '</span>' +
        (r.flow.stepId ? '；节点 <span class="mono">' + esc(r.flow.stepId) + '</span>' : '') +
        (r.flow.shardId ? '；分片 <span class="mono">' + esc(r.flow.shardId) + '</span>' : '') +
        (r.flow.roundNo ? '；轮次 ' + r.flow.roundNo : '') +
        '；流程状态 ' + esc(r.flow.flowStatus || '—') +
        '<br>编排入口未接入：本原型只保留可查标识，<b>不虚构跳转</b>。</div>';
    }
    if (r.kind === 'node_receipt') {
      h += '<div class="note" style="margin-top:8px">编排节点调用动作模板：<b>不继承任何任务调度，不新增计划</b>；底层作业与回执保留，节点重送不重复执行。</div>';
    }
    if (r.kind === 'trigger_record') {
      h += '<div class="note" style="margin-top:8px">触发流程默认异步：只记触发与受理，<b>不虚构本地作业</b>；流程后续失败不改变已受理事实，也不重复启动。</div>';
    }
    if (r.status === 'cancel_requested') {
      h += '<div class="note warn" style="margin-top:8px">取消请求已受理，当前显示<b>取消中</b>；最终状态按执行器回执更新（模拟回执可在顶部切换）。</div>';
    }
    if (r.status === 'unknown') {
      h += '<div class="note err" style="margin-top:8px">结果未知：<b>核实前不重试、不补跑、不强制重跑</b>。先按原操作号与目标业务回执核实。</div>';
    }
    if (r.batchId) {
      const st = A.batch.stats(r.batchId);
      h += '<div class="note info" style="margin-top:8px">关联批次：共 ' + st.total + ' 条，成功 ' + st.succeeded + '，失败 ' + st.failed + '，未知 ' + st.unknown +
        '；安全可重试 ' + st.safeRetry + ' 条。<button class="btn small" data-act="batch-open" data-id="' + esc(r.batchId) + '">查看明细</button></div>';
    }
    h += '<div class="section-title">事件与尝试</div>';
    (r.events || []).forEach(function (e) {
      h += '<div class="attempt ' + (e.status === 'succeeded' ? 'ok' : e.status === 'failed' ? 'bad' : (e.status === 'unknown' || e.status === 'cancel_requested') ? 'warn' : '') + '">' +
        '<div class="row"><span class="mono small">' + esc(A.fmt(e.atMs, A.DEFAULT_TZ, true)) + '</span>' + ui.jobStatusBadge(e.status) + ui.bizBadge(e.bizResult) + '</div>' +
        '<div class="small">' + esc(e.note || '') + '</div></div>';
    });

    let footer = '<button class="btn" data-act="run-close">关闭</button>';
    if (r.kind !== 'node_receipt' && r.taskId) {
      footer += '<button class="btn small" data-act="run-task" data-id="' + esc(r.id) + '">打开任务</button>';
    }
    if (r.status === 'unknown') footer += '<button class="btn primary" data-act="run-verify" data-id="' + esc(r.id) + '">核实未知</button>';
    if (r.status === 'failed' || (r.status === 'succeeded' && r.bizResult === 'rejected')) footer += '<button class="btn" data-act="run-retry" data-id="' + esc(r.id) + '">重试</button>';
    if (['accepted', 'running'].indexOf(r.status) >= 0) footer += '<button class="btn warn" data-act="run-cancel" data-id="' + esc(r.id) + '">请求取消</button>';
    if (r.status === 'cancel_requested') {
      footer += '<button class="btn small" data-act="run-feedback" data-id="' + esc(r.id) + '" data-fb="cancelled">投递回执：已取消</button>' +
        '<button class="btn small" data-act="run-feedback" data-id="' + esc(r.id) + '" data-fb="completed">回执：已完成</button>' +
        '<button class="btn small" data-act="run-feedback" data-id="' + esc(r.id) + '" data-fb="unknown">回执：结果不明</button>';
    }
    if (r.kind === 'trigger_record') {
      footer += '<button class="btn small" data-act="flow-result" data-id="' + esc(r.id) + '" data-st="failed">模拟流程失败</button>' +
        '<button class="btn small" data-act="flow-result" data-id="' + esc(r.id) + '" data-st="succeeded">模拟流程成功</button>';
    }
    ui.openDrawer({ title: '运行详情', html: h, footer: footer, wide: true, onClose: function () { V.runId = null; } });
    void t;
  }

  /* ---------------- 批量明细 ---------------- */
  function renderBatches() {
    const batches = A.state.batches || [];
    let h = '<div class="note info">批次只展示汇总，明细保留可稳定定位的标识、操作号、尝试、结果、下游回执与核实依据。成功项不再派发；失败项按原因分流；未知项先核实。<b>禁止整批重发</b>作为部分失败的默认处理。</div>';
    if (!batches.length) return h + '<div class="empty" style="margin-top:12px">没有批次。可在顶部「加载演示场景」中加载「批量写入 100 条演练」。</div>';
    batches.forEach(function (b) {
      const st = A.batch.stats(b.id);
      h += '<div class="card" style="margin-top:10px"><div class="row"><h3 style="margin:0">' + esc(b.title) + '</h3>' +
        '<span class="small muted">' + esc(b.taskName || '') + ' · 范围 ' + esc(b.bizScope || '—') + '</span><span class="grow"></span>' +
        '<button class="btn small" data-act="batch-open" data-id="' + esc(b.id) + '">查看明细</button>' +
        '<button class="btn small primary" data-act="batch-retry" data-id="' + esc(b.id) + '">重试安全项</button></div>' +
        '<div class="kpi" style="margin-top:8px">' +
        '<div class="k"><b>' + st.total + '</b><span>明细总数</span></div>' +
        '<div class="k"><b>' + st.succeeded + '</b><span>成功（不再派发）</span></div>' +
        '<div class="k"><b>' + st.failed + '</b><span>失败</span></div>' +
        '<div class="k"><b>' + st.unknown + '</b><span>未知（核实前不重发）</span></div>' +
        '<div class="k"><b>' + st.safeRetry + '</b><span>安全可重试</span></div></div></div>';
    });
    return h;
  }
  function openBatch(id) {
    const b = A.batch.get(id);
    if (!b) { ui.toast('批次不存在', 'err'); return; }
    const items = A.batch.items(id);
    const st = A.batch.stats(id);
    let h = '<div class="kpi">' +
      '<div class="k"><b>' + st.total + '</b><span>总数</span></div><div class="k"><b>' + st.succeeded + '</b><span>成功</span></div>' +
      '<div class="k"><b>' + st.failed + '</b><span>失败</span></div><div class="k"><b>' + st.unknown + '</b><span>未知</span></div></div>';
    h += '<div class="table-wrap" style="margin-top:10px"><table class="table"><thead><tr><th>#</th><th>业务标识</th><th>操作号</th><th>尝试</th><th>状态</th><th>业务结果</th><th>原因</th><th>回执</th><th>核实依据</th><th>操作</th></tr></thead><tbody>';
    items.forEach(function (it) {
      h += '<tr><td>' + it.seq + '</td><td class="mono small">' + esc(it.bizKey) + '</td><td class="mono small">' + esc(it.operationId) + '</td><td>' + it.attempt + '</td>' +
        '<td>' + (it.status === 'succeeded' ? ui.badge('成功', 'b-green') : it.status === 'failed' ? ui.badge('失败', 'b-red') : ui.badge('未知', 'b-amber')) + '</td>' +
        '<td>' + ui.bizBadge(it.bizResult) + '</td>' +
        '<td class="small">' + esc(A.label('errorCode', it.errorCode)) + (it.errorMessage ? '：' + esc(it.errorMessage) : '') + '</td>' +
        '<td class="mono small">' + esc(it.receiptId || '—') + '</td>' +
        '<td class="small">' + esc(it.verifyBasis || '—') + '</td>' +
        '<td>' + (it.status === 'unknown' ? '<button class="btn small" data-act="item-verify" data-id="' + esc(it.id) + '">核实</button>' : '') + '</td></tr>';
    });
    h += '</tbody></table></div>';
    ui.openDrawer({
      title: '批次明细：' + b.title, wide: true, html: h,
      footer: '<button class="btn" data-act="run-close">关闭</button>' +
        '<button class="btn primary" data-act="batch-retry" data-id="' + esc(id) + '">重试安全项（逐项结果）</button>'
    });
  }

  /* ---------------- 巡检与补跑 ---------------- */
  function renderInspect() {
    const tasks = (A.state.tasks || []).filter(function (t) { return (t.revisions || []).length; });
    let h = '<div class="note info">巡检用<b>历史生效的任务配置、触发器、日历版本与例外</b>重建应执行期次，逐期对照调度记录、作业与回执；最后成功时间只作查询辅助，不能据此忽略中间空缺。重复巡检不重复建单。缺历史依据不能用当前值代替。</div>';
    h += '<div class="row" style="margin-top:8px"><button class="btn primary" data-act="inspect-all">对全部任务巡检（近 30 天）</button>' +
      '<span class="small muted">宽限期 ' + Math.round(A.inspect.graceMs() / 60000) + ' 分钟（演示值）</span></div>';
    const recs = (A.state.inspectionRuns || []).slice(-3).reverse();
    recs.forEach(function (rec) {
      h += '<div class="card" style="margin-top:10px"><div class="row"><b>巡检 ' + esc(A.fmt(rec.atMs, A.DEFAULT_TZ)) + '</b>' +
        '<span class="small muted">' + esc(rec.heartbeat) + '</span><span class="grow"></span>' +
        ui.badge('新发现漏执行 ' + rec.freshCount, rec.freshCount ? 'b-amber' : 'b-gray') + '</div>';
      const groups = {};
      rec.findings.forEach(function (f) { (groups[f.kind] = groups[f.kind] || []).push(f); });
      Object.keys(groups).forEach(function (k) {
        h += '<details class="adv" style="margin-top:6px"><summary>' + esc(k) + '（' + groups[k].length + '）</summary>';
        groups[k].forEach(function (f) {
          h += '<div class="attempt ' + (k === 'missed' ? 'warn' : k === 'covered' ? 'ok' : '') + '"><div class="small">' +
            esc(f.taskName || '') + (f.triggerName ? ' / ' + esc(f.triggerName) : '') +
            (f.expectedMs ? ' · 应执行 ' + esc(A.fmt(f.expectedMs, A.DEFAULT_TZ)) : '') + '</div>' +
            '<div class="small muted">' + esc(f.reason || '') + (f.phaseKey ? ' · ' + esc(f.phaseKey) : '') + '</div></div>';
        });
        h += '</details>';
      });
      h += '</div>';
    });
    h += '<div class="section-title">按任务补跑</div>';
    tasks.forEach(function (t) {
      h += '<div class="card tight" style="margin-top:8px"><div class="row"><b>' + esc(t.name) + '</b>' + ui.taskStatusBadge(t.status) +
        '<span class="small muted">补跑策略 ' + esc(A.label('backfillStrategy', (t.recovery || {}).strategy)) +
        '；有效期 ' + ((t.recovery || {}).validDays || '—') + ' 天；每批 ' + ((t.recovery || {}).maxPerBatch || '—') + ' 期</span>' +
        '<span class="grow"></span><button class="btn small" data-act="backfill-open" data-id="' + esc(t.id) + '">查看可补期次</button></div></div>';
    });
    return h;
  }

  /* ---------------- 操作号回查 ---------------- */
  function renderLookup() {
    let h = '<div class="note info">按稳定操作号回查原作业（沿用基线口径）：写作业须提供匹配的授权引用。</div>' +
      '<div class="row" style="margin-top:8px">' +
      '<input class="input" style="width:320px" data-uk="lk.op" placeholder="操作号，例如 op-…">' +
      '<input class="input" style="width:220px" data-uk="lk.auth" placeholder="授权引用（写作业必填）">' +
      '<button class="btn primary" data-act="lookup-go">回查</button></div><div id="lookup-out" style="margin-top:10px"></div>';
    return h;
  }

  A.views.runs = function (c) {
    // 第三批：真实模式（v3 隔离服务只读回查）——只影响运行管理；不回退模拟数据
    if (A.real && A.real.enabled()) { V.runId = null; ui.closeDrawer(); A.real.render(c); return; }
    let opened = null;
    if (V.runId) { const r = N.get(V.runId); if (r) opened = r.id; else V.runId = null; }
    renderList(c);
    if (A.real && A.real.barHtml) c.insertAdjacentHTML('afterbegin', A.real.barHtml());
    if (opened) openRun(opened);
  };

  /* ---------------- 动作 ---------------- */
  A.actions['runs-tab'] = function (d) { V.runs.tab = d.tab; ui.saveView(); ui.rerender(); };
  A.actions['runs-q'] = function (d, el) { V.runs.q = el.value; ui.saveView(); ui.rerender(); };
  A.actions['runs-kind'] = function (d, el) { V.runs.kind = el.value; ui.saveView(); ui.rerender(); };
  A.actions['runs-status'] = function (d, el) { V.runs.status = el.value; ui.saveView(); ui.rerender(); };
  A.actions['runs-source'] = function (d, el) { V.runs.source = el.value; ui.saveView(); ui.rerender(); };
  A.actions['runs-task'] = function (d, el) { V.runs.taskId = el.value; ui.saveView(); ui.rerender(); };
  A.actions['runs-pending'] = function (d, el) { V.runs.pending = el.checked; ui.saveView(); ui.rerender(); };
  A.actions['runs-clear'] = function () {
    V.runs = { q: '', kind: '', status: '', source: '', pending: false, taskId: '', tab: V.runs.tab };
    sel = []; ui.saveView(); ui.rerender();
  };
  A.actions['runs-kpi'] = function (d) {
    const k = d.k;
    V.runs.pending = k === 'pending';
    V.runs.status = k === 'unknown' ? 'unknown' : k === 'cancel' ? 'cancel_requested' : k === 'failed' ? 'failed' : '';
    ui.saveView(); ui.rerender();
  };
  A.actions['run-sel'] = function (d, el, ev) {
    if (ev) ev.stopPropagation();
    const i = sel.indexOf(d.id);
    if (i >= 0) sel.splice(i, 1); else sel.push(d.id);
    ui.rerender();
  };
  A.actions['run-open'] = function (d) { V.runId = d.id; openRun(d.id); };
  A.actions['run-close'] = function () { ui.closeDrawer(); };
  A.actions['run-task'] = function (d) {
    const r = N.get(d.id);
    if (!r || !r.taskId) return;
    ui.pushCtx('运行管理 · ' + (r.operationId || ''));
    ui.closeDrawer();
    ui.go('tasks', { keep: true, taskId: r.taskId });
  };
  A.actions['run-verify'] = function (d) {
    const r = N.get(d.id);
    if (!r) return;
    ui.openModal({
      title: '核实未知（按原操作号与下游回执）',
      html: '<div class="note">核实前禁止重试、补跑与强制重跑。结论与依据留痕。</div>' +
        ui.field('核实结论', 'v.decision', { def: 'applied', options: [
          { v: 'applied', label: '业务已生效' }, { v: 'rejected', label: '业务未生效（明确拒绝）' },
          { v: 'still_unknown', label: '仍未知（保持未知）' }, { v: 'manual', label: '转人工裁决' }] }) +
        ui.field('核对依据', 'v.basis', { def: '按操作号 ' + r.operationId + ' 反查下游回执（模拟）' }) +
        ui.field('原因（留痕）', 'v.reason', { def: '' }),
      okText: '确认核实',
      onOk: function (v) {
        const res = N.verify(r.id, { decision: v['v.decision'], basis: v['v.basis'], reason: v['v.reason'] });
        if (!ui.ok(res, '已记录核实结论')) return false;
        ui.rerender();
        if (V.runId) openRun(r.id);
      }
    });
  };
  A.actions['run-retry'] = function (d) {
    const r = N.get(d.id);
    if (!r) return;
    ui.confirm({
      title: '重试（已执行失败）',
      html: '<div class="note">重试沿用原操作标识并追加尝试记录；非幂等写入不自动重试。未执行期次走补跑，不是重试。</div>' +
        ui.field('原因（留痕）', 'r.reason', { def: '' }),
      okText: '确认重试',
      onOk: function (v) {
        const res = N.retry(r.id, v['r.reason'] || '人工重试');
        if (!res.ok) { ui.toast(res.reason, 'err'); return false; }
        ui.toast('已重试：尝试 ' + res.run.attempt + '，' + A.label('jobStatus', res.run.status), 'ok');
        ui.rerender();
        if (V.runId) openRun(r.id);
      }
    });
  };
  A.actions['run-cancel'] = function (d) {
    const r = N.get(d.id);
    if (!r) return;
    ui.confirm({
      title: '请求取消',
      html: '<div class="note warn">未开始：确认停止派发。执行中：进入<b>取消中</b>，等待执行器回执；结果不明转核实。已产生业务影响需对账或补偿。</div>' +
        ui.field('原因（留痕）', 'r.reason', { def: '' }),
      okText: '确认请求取消',
      onOk: function (v) {
        const res = N.requestCancel(r.id, v['r.reason'] || '人工请求取消');
        if (!res.ok) { ui.toast(res.reason, 'err'); return false; }
        ui.toast(res.note, 'ok');
        ui.rerender();
        if (V.runId) openRun(r.id);
      }
    });
  };
  A.actions['run-feedback'] = function (d) {
    const res = N.deliverFeedback(d.id, d.fb);
    if (!ui.ok(res, '已接收执行器回执：' + A.label('jobStatus', res.run ? res.run.status : ''))) return;
    ui.rerender();
    if (V.runId) openRun(d.id);
  };
  A.actions['flow-result'] = function (d) {
    const res = A.flow.setResult(d.id, d.st);
    if (!ui.ok(res, '已记录流程结果（触发记录仍为已受理，不重复启动）')) return;
    ui.rerender();
    if (V.runId) openRun(d.id);
  };
  A.actions['runs-batch'] = function (d) {
    const ids = sel.slice();
    if (!ids.length) return;
    const opLabel = { verify: '批量核实', retry: '批量重试', cancel: '批量请求取消', reconcile: '批量对账' }[d.op];
    ui.openModal({
      title: opLabel + '（只确认一次）',
      wide: true,
      html: '<div class="note warn">范围：' + ids.length + ' 条记录。提交后逐项返回成功、失败、待核实或未处理及原因；支持部分失败。</div>' +
        (d.op === 'verify' ? ui.field('核实结论', 'b.decision', { def: 'applied', options: [{ v: 'applied', label: '业务已生效' }, { v: 'rejected', label: '业务未生效' }, { v: 'still_unknown', label: '仍未知' }] }) : '') +
        ui.field('原因（留痕）', 'b.reason', { def: '' }),
      okText: '确认提交',
      onOk: function (v) {
        const res = N.batchOp(ids, d.op, { decision: v['b.decision'], reason: v['b.reason'] || opLabel });
        sel = [];
        ui.M = null; ui.renderOverlay();
        showBatchResult(opLabel, res.results);
        ui.rerender();
      }
    });
  };
  function showBatchResult(title, results) {
    let h = '<table class="table"><thead><tr><th>操作号</th><th>任务</th><th>结果</th><th>原因</th></tr></thead><tbody>' +
      results.map(function (r) {
        return '<tr><td class="mono small">' + esc(r.operationId || r.runId || '') + '</td><td>' + esc(r.taskName || '') + '</td>' +
          '<td>' + (r.outcome === 'success' ? ui.badge('成功', 'b-green') : r.outcome === 'failed' ? ui.badge('失败', 'b-red') : ui.badge(r.outcome, 'b-gray')) + '</td>' +
          '<td class="small">' + esc(r.reason || '') + '</td></tr>';
      }).join('') + '</tbody></table>';
    const okN = results.filter(function (r) { return r.outcome === 'success'; }).length;
    ui.openModal({
      title: title + ' · 逐项结果（成功 ' + okN + ' / 共 ' + results.length + '）',
      wide: true, html: h, hideOk: true, cancelText: '关闭'
    });
  }

  A.actions['batch-open'] = function (d) { openBatch(d.id); };
  A.actions['batch-retry'] = function (d) {
    ui.confirm({
      title: '重试安全项',
      html: '<div class="note">只重试<b>安全可重试</b>的失败明细；成功项不再派发；未知项核实前不得重发；其余失败项按原因分流。</div>' +
        ui.field('原因（留痕）', 'r.reason', { def: '' }),
      okText: '确认重试',
      onOk: function (v) {
        const res = A.batch.retrySafe(d.id, v['r.reason'] || '批量重试安全项');
        if (!res.ok) { ui.toast(res.reason, 'err'); return false; }
        ui.M = null; ui.renderOverlay();
        showBatchResult('批量重试安全项', res.results.map(function (x) {
          return { operationId: x.itemId, taskName: '明细 #' + x.seq, outcome: x.outcome === 'success' ? 'success' : x.outcome === 'failed' ? 'failed' : 'unprocessed', reason: x.reason };
        }));
        ui.rerender();
      }
    });
  };
  A.actions['item-verify'] = function (d) {
    ui.openModal({
      title: '核实未知明细',
      html: '<div class="note">核实前不得重发；核实后更新原明细与批次统计，保留历次记录。</div>' +
        ui.field('结论', 'i.decision', { def: 'applied', options: [{ v: 'applied', label: '业务已生效' }, { v: 'rejected', label: '未生效' }, { v: 'still_unknown', label: '仍未知' }, { v: 'manual', label: '转人工裁决' }] }) +
        ui.field('依据', 'i.basis', { def: '' }),
      okText: '确认',
      onOk: function (v) {
        const res = A.batch.verifyItem(d.id, v['i.decision'], v['i.basis']);
        if (!ui.ok(res, '已核实')) return false;
        ui.rerender();
        const dr = ui.D;
        if (dr && dr.title && dr.title.indexOf('批次明细') === 0) { const id = A.by(A.state.batches, (A.state.items.find(function (x) { return x.id === d.id; }) || {}).batchId); if (id) openBatch(id.id); }
      }
    });
  };

  A.actions['inspect-all'] = function () {
    const res = A.inspect.run({});
    const missed = res.record.findings.filter(function (f) { return f.kind === 'missed'; }).length;
    ui.toast('巡检完成：发现漏执行 ' + missed + ' 个期次（重复巡检不重复建单）', missed ? 'err' : 'ok');
    ui.rerender();
  };
  A.actions['backfill-open'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    const plan = A.backfill.plan(t.id, {});
    if (!plan.ok) { ui.toast(plan.reason, 'err'); return; }
    let h = '<div class="note">补跑针对<b>未执行的期次</b>；与重试分开。补跑不改变原始或调整后计划时间，只记实际开始时间与 recovery 标记；使用原期次的模板、目标与配置版本和稳定幂等键。</div>';
    h += '<div class="kpi" style="margin-top:8px"><div class="k"><b>' + plan.summary.missed + '</b><span>错过</span></div>' +
      '<div class="k"><b>' + plan.summary.can + '</b><span>可补</span></div><div class="k"><b>' + plan.summary.cannot + '</b><span>不可补</span></div></div>';
    h += '<div class="kv" style="margin-top:8px"><dt>模板取数策略</dt><dd>' + esc(plan.dataPolicy ? A.label('dataPolicy', plan.dataPolicy) : '未声明（不得启用自动补跑）') + '</dd>' +
      '<dt>补跑有效期</dt><dd>' + plan.limits.validDays + ' 天</dd><dt>每批最大期数</dt><dd>' + plan.limits.maxPerBatch + '</dd>' +
      '<dt>单期最大尝试</dt><dd>' + plan.limits.maxAttempts + '</dd><dt>派发限流</dt><dd>每分钟 ' + plan.limits.rateLimitPerMin + '</dd></div>';
    if (plan.phases.length) {
      h += '<div class="table-wrap short" style="margin-top:8px"><table class="table"><thead><tr><th>期次</th><th>原计划</th><th>可补</th><th>依据 / 阻断原因</th></tr></thead><tbody>' +
        plan.phases.map(function (p) {
          return '<tr><td class="mono small">' + esc(p.phaseKey) + '</td><td class="mono">' + esc(A.fmt(p.originalPlannedMs, A.DEFAULT_TZ)) + '</td>' +
            '<td>' + (p.can ? ui.badge('可补', 'b-green') : ui.badge('不可补', 'b-red')) + '</td>' +
            '<td class="small">' + esc(p.can ? (p.dataBasis || '') : p.blockReasons.join('；')) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    } else h += '<div class="empty" style="margin-top:8px">没有需要补跑的期次。</div>';
    h += ui.field('补跑策略', 'bf.strategy', { def: plan.strategy, options: A.ENUM.backfillStrategy }) +
      ui.field('原因（留痕）', 'bf.reason', { def: '' });
    ui.openModal({
      title: '补跑：' + t.name, wide: true, html: h, okText: '执行补跑',
      onOk: function (v) {
        const res = A.backfill.execute(t.id, { strategy: v['bf.strategy'], reason: v['bf.reason'] || '人工补跑', confirmed: true });
        if (!res.ok) { ui.toast(res.reason, 'err'); return false; }
        ui.M = null; ui.renderOverlay();
        showBatchResult('补跑 · ' + A.label('backfillStrategy', v['bf.strategy']), res.results.map(function (x) {
          return { operationId: x.runId || x.phaseKey, taskName: t.name, outcome: x.outcome === 'success' || x.outcome === 'queued' ? 'success' : x.outcome === 'failed' ? 'failed' : 'unprocessed', reason: x.reason };
        }));
        ui.rerender();
      }
    });
  };

  A.actions['lookup-go'] = function () {
    const v = ui.readForm(document.getElementById('content'));
    const out = document.getElementById('lookup-out');
    const res = N.lookup(v['lk.op'], v['lk.auth']);
    if (!res.ok) {
      out.innerHTML = '<div class="note err"><b>' + esc(res.code || 'not_found') + '</b>：' + esc(res.reason) + '</div>';
      return;
    }
    const r = res.run;
    out.innerHTML = '<div class="card"><div class="row">' + ui.kindBadge(r.kind) + ui.jobStatusBadge(r.status) + ui.bizBadge(r.bizResult) +
      '<span class="mono small">' + esc(r.operationId) + '</span></div>' +
      '<div class="kv" style="margin-top:8px">' +
      Object.keys(res.identity).map(function (k) { return '<dt>' + esc(k) + '</dt><dd class="mono small">' + esc(res.identity[k] === '' ? '（空）' : res.identity[k]) + '</dd>'; }).join('') +
      '<dt>回执</dt><dd>' + (r.receipt ? esc(r.receipt.receiptId + '（' + r.receipt.bizStatus + '）') : '—') + '</dd>' +
      '</div><div class="row" style="margin-top:8px"><button class="btn small" data-act="run-open" data-id="' + esc(r.id) + '">打开详情</button></div></div>';
  };
})();
