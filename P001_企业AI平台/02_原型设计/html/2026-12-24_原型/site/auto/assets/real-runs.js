/* 自动化任务管理 · 第三批增量（第四批沿用并加深链入口）· 运行管理「真实隔离作业（v3）只读回查」
 * 仅新增：运行管理的数据源切换 + 只读回查（GET /api/health、/api/jobs、/api/operation/{operation_id}）。
 * 原则：不提交作业、不重试、不重发、不取消；真实服务不可用或查无记录时明确报错，不回退模拟数据；
 *       触发流程只记录触发、纯判断不建作业——查无记录时不伪造作业；无任何写死业务数据。
 * 配置独立保存在 localStorage 键 atp.b3.real.cfg（与原型状态 atp.v1.state 分离）。
 * 第四批新增「按操作号定位原作业」深链入口（只影响运行管理，不扩展其他三个菜单）：
 *   index.html?op=<operation_id>[&base=<同源 origin>][&tab=lookup|list]
 *   index.html?real=1[&base=...][&tab=list|lookup]
 *   带 op 时自动切到真实模式、进入运行管理「操作号回查」并回查该操作号（只读 GET，不发写请求）；
 *   不带参数的 index.html 行为与原型基线一致（默认演示模式）。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const ui = A.ui, esc = A.esc;
  const CFG_KEY = 'atp.b3.real.cfg';
  const S = { health: null, healthErr: '', jobs: null, jobsErr: '', jobsAt: '', lookup: null, lkOp: '', lkAuth: '', tab: 'list', busy: '' };

  A.real = {
    S: S, KEY: CFG_KEY,
    CFG: { mode: 'demo', base: (window.location && window.location.origin) || '' }
  };
  try {
    const raw = window.localStorage.getItem(CFG_KEY);
    if (raw) {
      const o = JSON.parse(raw) || {};
      if (o.mode === 'real' || o.mode === 'demo') A.real.CFG.mode = o.mode;
      if (typeof o.base === 'string' && o.base) A.real.CFG.base = o.base;
    }
  } catch (e) { /* 本地存储不可用时仅本次会话生效 */ }
  function saveCfg() {
    try { window.localStorage.setItem(CFG_KEY, JSON.stringify(A.real.CFG)); } catch (e) { /* ignore */ }
  }
  A.real.enabled = function () { return A.real.CFG.mode === 'real'; };
  A.real.setMode = function (m) {
    A.real.CFG.mode = (m === 'real') ? 'real' : 'demo';
    saveCfg();
    if (!A.real.enabled()) { ui.closeDrawer(); }
  };

  /* ---------- 第四批：按操作号定位原作业的深链参数（仅真实模式入口用；不写业务请求） ---------- */
  const DEEP = (function () {
    const out = { active: false, op: '', tab: '' };
    let q;
    try { q = new URLSearchParams(window.location.search || ''); } catch (e) { return out; }
    const op = String(q.get('op') || '').trim();
    const real = String(q.get('real') || '').trim().toLowerCase();
    const base = String(q.get('base') || '').trim();
    const tab = String(q.get('tab') || '').trim();
    if (op || real === '1' || real === 'true') {
      out.active = true; out.op = op; out.tab = (tab === 'list' || tab === 'lookup') ? tab : '';
      A.real.CFG.mode = 'real';
      if (/^https?:\/\//.test(base)) A.real.CFG.base = base;
      saveCfg();
    }
    return out;
  })();
  A.real.deep = DEEP;
  A.real.deepUrl = function (op, base) {
    const b = String(base || A.real.CFG.base || '').replace(/\/+$/, '');
    return window.location.origin + window.location.pathname + '?op=' + encodeURIComponent(String(op || '')) + '&base=' + encodeURIComponent(b);
  };

  /* ---------- 只读请求（超时 5 秒；绝不回退模拟数据） ---------- */
  async function api(path, opts) {
    opts = opts || {};
    const base = String(A.real.CFG.base || '').replace(/\/+$/, '');
    if (!/^https?:\/\//.test(base)) return { http: 0, ok: false, json: null, netError: '服务地址无效：' + base };
    const ctl = new AbortController();
    const tm = setTimeout(function () { ctl.abort(); }, 5000);
    const headers = Object.assign({}, opts.headers || {});
    const init = { method: opts.method || 'GET', headers: headers, signal: ctl.signal, cache: 'no-store' };
    if (opts.body !== undefined) { init.body = JSON.stringify(opts.body); headers['Content-Type'] = 'application/json'; }
    try {
      const r = await fetch(base + path, init);
      let json = null;
      try { json = await r.json(); } catch (e) { json = null; }
      return { http: r.status, ok: r.ok, json: json };
    } catch (e) {
      const msg = (e && e.name === 'AbortError') ? '请求超时（5 秒）' : ('无法连接 ' + base + '（' + ((e && e.message) || e) + '）');
      return { http: 0, ok: false, json: null, netError: msg };
    } finally { clearTimeout(tm); }
  }

  A.real.probe = async function () {
    S.busy = 'probe';
    const r = await api('/api/health');
    if (r.ok && r.json && r.json.ok && r.json.data) { S.health = r.json.data; S.healthErr = ''; S.jobsErr = ''; }
    else { S.health = null; S.healthErr = r.netError || ('HTTP ' + r.http + ' ' + ((r.json && r.json.error) || '')); S.jobs = null; S.jobsErr = S.healthErr; }
    S.busy = '';
    ui.rerender();
  };
  A.real.refresh = async function () {
    S.busy = 'refresh';
    const r = await api('/api/jobs');
    if (r.ok && r.json && r.json.ok) { S.jobs = r.json.data || []; S.jobsErr = ''; S.jobsAt = new Date().toISOString(); S.healthErr = ''; if (!S.health) S.health = { status: 'up', note: '（列表读取成功）' }; }
    else { S.jobs = null; S.jobsErr = r.netError || ('HTTP ' + r.http + ' ' + ((r.json && r.json.error) || '')); S.health = null; S.healthErr = S.jobsErr; }
    S.busy = '';
    ui.rerender();
  };

  /* ---------- 渲染 ---------- */
  function stateChip() {
    if (S.health) return ui.badge('服务在线', 'b-green');
    if (S.healthErr) return ui.badge('服务不可用', 'b-red');
    return ui.badge('未检测', 'b-gray');
  }
  function modeBar() {
    const on = A.real.enabled();
    let h = '<div class="realbar" id="realbar"><span class="lbl"><b>数据源</b></span><span class="seg">' +
      '<button class="btn small' + (!on ? ' active' : '') + '" data-act="real-mode" data-mode="demo">原型演示数据（模拟）</button>' +
      '<button class="btn small' + (on ? ' active' : '') + '" data-act="real-mode" data-mode="real">真实隔离作业（v3 · 只读回查）</button></span>';
    if (on) {
      h += '<span class="lbl">v3 服务地址</span>' +
        '<input class="input mono" id="realBase" style="width:200px" data-onchange="real-base" value="' + esc(A.real.CFG.base) + '">' +
        '<button class="btn small" data-act="real-probe">检测连接</button>' +
        '<button class="btn small" data-act="real-refresh">刷新真实作业</button>' +
        '<span id="realSvcChip">' + stateChip() + '</span>' +
        (S.health ? '<span class="small muted">时区 ' + esc(S.health.timezone || '—') + ' · 调度线程 ' + (S.health.scheduler_alive ? '运行中' : '未启用') + '</span>' : '') +
        (S.healthErr ? '<span class="small" style="color:var(--red)">' + esc(S.healthErr) + '</span>' : '');
    }
    h += '</div>';
    return h;
  }
  function notesHtml() {
    return '<div class="note warn" id="realNote"><b>真实模式（只读回查）</b>：本菜单仅调用 v3 隔离服务的只读接口（GET /api/health、/api/jobs、/api/operation/{operation_id}），<b>不提交作业、不重试、不重发、不取消</b>；真实服务不可用时明确报错，<b>不回退模拟数据</b>。任务管理 / 调度管理 / 模板管理仍为原型演示数据，本模式不影响它们。</div>' +
      '<div class="note" id="realTriggerNote" style="margin-top:6px"><b>触发流程与纯判断</b>：编排「触发流程」受理只记录触发、纯判断节点不产生作业——自动化不会为它们建作业；按操作号回查查无记录时如实显示，<b>不伪造作业、不自动重发</b>。结果未知（unknown）的作业仅可回查，不提供自动重发。</div>';
  }
  function renderJobs() {
    if (S.jobsErr) {
      return '<div class="note err" id="realJobsErr"><b>真实服务不可用</b>：' + esc(S.jobsErr) + '。<br>真实模式不回退模拟数据；请确认 v3 临时服务已启动后点「检测连接 / 刷新真实作业」。</div>';
    }
    if (S.jobs === null) {
      return '<div class="note info" id="realJobsIdle">尚未读取真实作业列表：点上方「检测连接 / 刷新真实作业」从 v3 服务读取（只读 GET /api/jobs）。</div>';
    }
    if (!S.jobs.length) return '<div class="empty" id="realJobsEmpty">v3 服务暂无作业记录（只读回查，不伪造记录）。</div>';
    let h = '<div class="row" style="margin-bottom:8px"><span class="small muted">共 ' + S.jobs.length + ' 条真实作业（只读 GET /api/jobs）；点击任意行按 operation_id 回查完整详情（GET /api/operation/{operation_id}）。</span></div>';
    h += '<div class="table-wrap"><table class="table" id="realJobsTable"><thead><tr>' +
      '<th>作业号</th><th>操作号</th><th>模板 / 版本</th><th>流程实例</th><th>节点</th><th>分片</th><th>轮次</th><th>任务状态</th><th>业务结果</th><th>创建（UTC）</th></tr></thead><tbody>';
    S.jobs.forEach(function (j) {
      h += '<tr class="clickable" data-act="real-open" data-op="' + esc(j.operation_id || '') + '">' +
        '<td class="mono small">' + esc(j.job_id || '') + '</td>' +
        '<td class="mono small">' + esc(j.operation_id || '') + '</td>' +
        '<td>' + esc(j.template_id || '—') + ' <span class="mono small">@ ' + esc(j.template_version || '—') + '</span></td>' +
        '<td class="mono small">' + (j.flow_run_id ? esc(j.flow_run_id) : '<span class="muted">（空）</span>') + '</td>' +
        '<td class="mono small">' + (j.step_id ? esc(j.step_id) : '<span class="muted">（空）</span>') + '</td>' +
        '<td class="mono small">' + (j.shard_id ? esc(j.shard_id) : '<span class="muted">（空）</span>') + '</td>' +
        '<td class="mono small">' + esc(String(j.round_no === undefined ? '—' : j.round_no)) + '</td>' +
        '<td>' + ui.jobStatusBadge(j.status) + '</td>' +
        '<td>' + ui.bizBadge(j.biz_result) + '</td>' +
        '<td class="mono small">' + esc(j.created_at || '—') + '</td></tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }
  function lookupResultHtml() {
    const lk = S.lookup;
    if (!lk) return '';
    if (lk.kind === 'loading') return '<div class="note">正在向 v3 服务回查…</div>';
    if (lk.kind === 'notfound') {
      return '<div class="note err" id="realLkResult"><b>查无记录（' + esc(lk.code) + '）</b>：操作号 <span class="mono">' + esc(lk.op) + '</span> 在自动化服务中没有对应作业。<br>' +
        '若该操作号来自编排「触发流程」受理或纯判断节点：自动化只记录触发、<b>不为纯判断捏造作业</b>，查无记录属正常；本页不伪造作业，也不会自动重发。</div>';
    }
    if (lk.kind === 'forbidden') {
      return '<div class="note err" id="realLkResult"><b>403 ' + esc(lk.code) + '</b>：写作业须提供与作业匹配的授权引用（X-Auth-Ref）。' + (lk.note ? ' ' + esc(lk.note) : '') + '</div>';
    }
    if (lk.kind === 'error') {
      return '<div class="note err" id="realLkResult"><b>真实服务不可用</b>：' + esc(lk.message) + (lk.status ? '（HTTP ' + lk.status + '）' : '') + '。<br>真实模式不回退模拟数据，也不会自动重发；恢复 v3 服务后重新回查即可（作业与结果以服务端持久库为准）。</div>';
    }
    const d = lk.data || {}, job = d.job || {}, res = d.result || {}, ident = d.identity || {};
    const isExec = job.mode === 'execute';
    let outTxt = '—';
    if (res.output && res.output.total_qty !== undefined) outTxt = '合计 total_qty ' + esc(String(res.output.total_qty)) + ' · total_amount ' + esc(String(res.output.total_amount)) + ' · 分组 ' + esc(String((res.output.groups || []).length)) + ' 个';
    else if (res.output) outTxt = '已返回 output（字段：' + esc(Object.keys(res.output).join('、')) + '）';
    else outTxt = '无 output（状态 ' + esc(String(job.status)) + '）';
    return '<div class="card" id="realLkResult"><div class="row">' +
      ui.badge(isExec ? '写作业（execute）' : '只读查询作业（simulate）', isExec ? 'b-violet' : 'b-blue') +
      ui.jobStatusBadge(job.status) + ui.bizBadge(job.biz_result) +
      '<span class="mono small">' + esc(job.operation_id || '') + '</span><span class="grow"></span>' +
      '<button class="btn small primary" data-act="real-open-cached">打开完整详情</button></div>' +
      '<div class="small muted" style="margin-top:6px">任务状态（jobStatus）与业务结果（bizResult）分列显示：' + (isExec ? '写作业仅在 succeeded 且 applied 时才算业务生效。' : '只读汇总不产生业务入账，业务结果固定为「业务未生效」，不代表执行失败。') + '</div>' +
      '<div class="kv" style="margin-top:8px">' +
      '<dt>作业号 job_id</dt><dd class="mono">' + esc(job.job_id || '—') + '</dd>' +
      '<dt>模板 / 版本</dt><dd class="mono">' + esc(job.template_id || '—') + ' @ ' + esc(job.template_version || '—') + '</dd>' +
      '<dt>流程实例 flow_run_id</dt><dd class="mono">' + (job.flow_run_id ? esc(job.flow_run_id) : '<span class="muted">（空）</span>') + '</dd>' +
      '<dt>节点 step_id</dt><dd class="mono">' + (job.step_id ? esc(job.step_id) : '<span class="muted">（空）</span>') + '</dd>' +
      '<dt>分片 shard_id</dt><dd class="mono">' + (job.shard_id ? esc(job.shard_id) : '<span class="muted">（空）</span>') + '</dd>' +
      '<dt>轮次 round_no</dt><dd class="mono">' + esc(String(job.round_no === undefined ? '—' : job.round_no)) + '</dd>' +
      '<dt>输入摘要 input_digest</dt><dd class="mono small wrap">' + esc(ident.input_digest || '—') + '</dd>' +
      '<dt>错误</dt><dd>' + esc(A.label('errorCode', job.error_code || res.error_code || '')) + (res.error_message ? '：' + esc(res.error_message) : '') + '</dd>' +
      '<dt>实际回执</dt><dd>' + (res.receipt ? '<span class="mono small">' + esc(JSON.stringify(res.receipt)) + '</span>' : '<span class="muted">receipt = null（只读汇总，无业务入账回执）</span>') + '</dd>' +
      '<dt>结果与证据</dt><dd class="small">' + outTxt +
      (res.evidence ? ('；证据 snapshot_ref ' + esc(res.evidence.snapshot_ref || '—') + ' · row_count ' + esc(String(res.evidence.row_count)) + ' · tool_calls ' + esc(String(res.evidence.tool_calls))) : '') +
      '；事件 ' + esc(String((d.events || []).length)) + ' 条</dd>' +
      '</div></div>';
  }
  function lookupTabHtml() {
    return '<div class="row"><input class="input mono" id="realLkOp" style="width:320px" placeholder="操作号 operation_id，例如 op-inv-ro-001" value="' + esc(S.lkOp) + '">' +
      '<input class="input mono" id="realLkAuth" style="width:240px" placeholder="授权引用 X-Auth-Ref（写作业必填；只读可留空）" value="' + esc(S.lkAuth) + '">' +
      '<button class="btn primary" data-act="real-lookup">按操作号回查</button>' +
      '<span class="small muted">GET /api/operation/{operation_id}</span></div>' +
      '<div id="real-lookup-out" style="margin-top:10px">' + lookupResultHtml() + '</div>';
  }
  A.real.barHtml = modeBar; // 演示模式下也显示数据源切换条（由 ui-runs.js 调用）
  A.real.render = function (c) {
    let h = modeBar() + notesHtml();
    h += '<div class="tabs">' +
      '<button class="tab' + (S.tab === 'list' ? ' active' : '') + '" data-act="real-tab" data-tab="list">真实作业列表' + (S.jobs ? '（' + S.jobs.length + '）' : '') + '</button>' +
      '<button class="tab' + (S.tab === 'lookup' ? ' active' : '') + '" data-act="real-tab" data-tab="lookup">操作号回查</button></div>';
    if (S.tab === 'lookup') { h += lookupTabHtml(); c.innerHTML = h; return; }
    c.innerHTML = h + renderJobs();
  };

  /* ---------- 详情抽屉（只读；不提供重试/重发/取消/核实按钮） ---------- */
  function jsonBox(o) {
    return '<pre class="jsonbox">' + esc(JSON.stringify(o === undefined ? null : o, null, 2)) + '</pre>';
  }
  A.real.openDrawer = function (data) {
    const job = data.job || {}, res = data.result || job.result || {}, ident = data.identity || {};
    const isExec = job.mode === 'execute';
    let h = '<div class="row">' + ui.badge(isExec ? '写作业（execute）' : '只读查询作业（simulate · 只读）', isExec ? 'b-violet' : 'b-blue') +
      ui.jobStatusBadge(job.status) + ui.bizBadge(job.biz_result) +
      '<span class="grow"></span><span class="mono small">' + esc(job.operation_id || '') + '</span></div>';
    let split;
    if (!isExec) split = '任务状态（执行）与业务结果（业务生效）分列：只读汇总不产生业务入账，业务结果固定为「业务未生效 not_applied」，不代表执行失败；任务状态 succeeded 表示查询已执行并通过核验。';
    else if (job.biz_result === 'applied') split = '任务状态（执行）与业务结果（业务生效）分列：任务状态 succeeded 且业务结果 applied，才表示业务已生效。';
    else split = '任务状态（执行）与业务结果（业务生效）分列：当前业务结果为「' + A.label('bizResult', job.biz_result) + '」，不得汇总为业务成功。';
    h += '<div class="note info" style="margin-top:8px" id="realSplitNote">' + esc(split) + '</div>';
    h += '<div class="kv" style="margin-top:8px">' +
      '<dt>作业号 job_id</dt><dd class="mono">' + esc(job.job_id || '—') + '</dd>' +
      '<dt>操作号 operation_id</dt><dd class="mono">' + esc(job.operation_id || '—') + '</dd>' +
      '<dt>流程实例 flow_run_id</dt><dd class="mono">' + (job.flow_run_id ? esc(job.flow_run_id) : '<span class="muted">（空：未由编排节点调用）</span>') + '</dd>' +
      '<dt>节点 step_id</dt><dd class="mono">' + (job.step_id ? esc(job.step_id) : '<span class="muted">（空）</span>') + '</dd>' +
      '<dt>分片 shard_id</dt><dd class="mono">' + (job.shard_id ? esc(job.shard_id) : '<span class="muted">（空）</span>') + '</dd>' +
      '<dt>轮次 round_no</dt><dd class="mono">' + esc(String(job.round_no === undefined ? '—' : job.round_no)) + (Number(job.round_no) > 0 ? '' : ' <span class="muted small">（未提供）</span>') + '</dd>' +
      '<dt>模板 / 版本</dt><dd>模板 <span class="mono">' + esc(job.template_id || '—') + '</span> @ <span class="mono">' + esc(job.template_version || '—') + '</span></dd>' +
      '<dt>模式 mode</dt><dd>' + esc(job.mode || '—') + '</dd>' +
      '<dt>尝试 attempt</dt><dd>' + esc(String(job.attempt === undefined ? '—' : job.attempt)) + '</dd>' +
      '<dt>输入摘要 input_digest</dt><dd class="mono small wrap">' + esc(ident.input_digest || '—') + '</dd>' +
      '<dt>创建时间</dt><dd class="mono small">' + esc(job.created_at || '—') + ' <span class="muted">（服务端 UTC 原样）</span></dd>' +
      '<dt>错误</dt><dd>' + esc(A.label('errorCode', job.error_code || res.error_code || '')) + (res.error_message ? '：' + esc(res.error_message) : '') + '</dd>' +
      '</div>';
    h += '<div class="section-title">实际回执（服务端原样）</div>';
    if (res.receipt) h += jsonBox(res.receipt);
    else {
      h += '<div class="note" id="realReceiptNull">服务端返回 <span class="mono">receipt = null</span>：本作业未产生业务入账回执（' +
        (isExec ? '写作业尚未入账或未通过核验' : '只读汇总不写业务，biz_result=' + esc(String(job.biz_result))) +
        '）。页面不伪造回执；作业结果以 output / evidence / events 为准。</div>';
    }
    h += '<div class="section-title">业务结果 output</div>' + jsonBox(res.output);
    h += '<div class="section-title">证据 evidence</div>' + jsonBox(res.evidence);
    h += '<div class="section-title">事件 events（' + ((data.events || []).length) + '）</div>';
    (data.events || []).forEach(function (e) {
      const cls = e.status === 'succeeded' ? ' ok' : e.status === 'failed' ? ' bad' : (e.status === 'unknown' || e.status === 'cancel_requested') ? ' warn' : '';
      h += '<div class="attempt' + cls + '"><div class="row"><span class="mono small">#' + esc(String(e.event_no)) + ' · ' + esc(e.at || '') + '</span>' +
        ui.jobStatusBadge(e.status) + ui.bizBadge(e.biz_result) + '</div><div class="small">' + esc(e.note || '') + '</div></div>';
    });
    if (job.status === 'unknown') {
      h += '<div class="note err" style="margin-top:8px" id="realUnknownNote">结果未知（unknown）：<b>核实前不重试、不补跑、不强制重跑</b>。本页为只读回查，不提供重发/重试按钮；请按原操作号与下游回执核实。</div>';
    }
    h += '<div class="note" style="margin-top:8px" id="realReadonlyNote">只读回查：本页不对该作业做任何写操作（不重试、不取消、不重发、不提交）。</div>';
    const footer = '<button class="btn" data-act="run-close">关闭</button>' +
      '<button class="btn small" data-act="real-reopen" data-op="' + esc(job.operation_id || '') + '">重新回查该操作号</button>';
    ui.openDrawer({ title: '真实作业详情（只读回查）', html: h, footer: footer, wide: true });
  };

  /* ---------- 动作 ---------- */
  A.actions['real-mode'] = function (d) {
    A.real.setMode(d.mode);
    if (A.real.enabled()) { ui.rerender(); A.real.probe().then(function () { return A.real.refresh(); }); }
    else ui.rerender();
  };
  A.actions['real-base'] = function (d, el) {
    A.real.CFG.base = String(el.value || '').trim(); saveCfg();
    S.health = null; S.healthErr = ''; S.jobs = null; S.jobsErr = '';
    ui.toast('服务地址已更新，点「检测连接」验证', 'ok');
  };
  A.actions['real-probe'] = function () { A.real.probe(); };
  A.actions['real-refresh'] = function () { A.real.refresh(); };
  A.actions['real-tab'] = function (d) { S.tab = d.tab; ui.rerender(); };
  async function doLookup(op, auth) {
    op = String(op || '').trim();
    S.lkOp = op; S.lkAuth = String(auth === undefined ? S.lkAuth : auth).trim();
    if (!op) { ui.toast('请输入操作号 operation_id', 'err'); return; }
    S.lookup = { op: op, kind: 'loading' };
    ui.rerender();
    const headers = {};
    if (S.lkAuth) headers['X-Auth-Ref'] = S.lkAuth;
    const r = await api('/api/operation/' + encodeURIComponent(op), { headers: headers });
    if (r.netError) S.lookup = { op: op, kind: 'error', message: r.netError, status: 0 };
    else if (r.http === 404) S.lookup = { op: op, kind: 'notfound', code: (r.json && r.json.error) || 'operation_not_found' };
    else if (r.http === 403) S.lookup = { op: op, kind: 'forbidden', code: (r.json && r.json.error) || 'forbidden', note: (r.json && r.json.note) || '' };
    else if (r.ok && r.json && r.json.ok) S.lookup = { op: op, kind: 'data', data: r.json.data };
    else S.lookup = { op: op, kind: 'error', status: r.http, message: 'HTTP ' + r.http + ' ' + ((r.json && (r.json.error || r.json.error_code)) || '') };
    ui.rerender();
  }
  A.real.lookup = doLookup;
  A.actions['real-lookup'] = function () {
    const opEl = document.getElementById('realLkOp'), authEl = document.getElementById('realLkAuth');
    return doLookup(String((opEl && opEl.value) || ''), String((authEl && authEl.value) || ''));
  };
  async function openByOp(op) {
    if (!op) return;
    const headers = {};
    if (S.lkAuth) headers['X-Auth-Ref'] = S.lkAuth;
    const r = await api('/api/operation/' + encodeURIComponent(op), { headers: headers });
    if (r.ok && r.json && r.json.ok) A.real.openDrawer(r.json.data);
    else if (r.netError) { ui.toast('真实服务不可用：' + r.netError, 'err'); S.health = null; S.healthErr = r.netError; S.jobs = null; S.jobsErr = r.netError; ui.rerender(); }
    else if (r.http === 404) ui.toast('查无记录（operation_not_found）：' + op, 'err');
    else if (r.http === 403) ui.toast('写作业须提供匹配的授权引用（403）', 'err');
    else ui.toast('回查失败：HTTP ' + r.http, 'err');
  }
  A.real.openByOp = openByOp;
  A.actions['real-open'] = function (d) { openByOp(d.op); };
  A.actions['real-open-cached'] = function () { if (S.lookup && S.lookup.kind === 'data') A.real.openDrawer(S.lookup.data); };
  A.actions['real-reopen'] = function (d) { ui.closeDrawer(); openByOp(d.op); };

  /* ---------- 第四批：深链入口落地（app.js 同步 boot 后执行；只读 GET，不写业务） ---------- */
  function applyDeepLink() {
    if (!DEEP.active) return;
    ui.V.menu = 'runs'; ui.V.runId = null;
    S.tab = DEEP.op ? 'lookup' : (DEEP.tab || 'list');
    if (DEEP.op) S.lkOp = DEEP.op;
    ui.closeDrawer();
    ui.saveView();
    ui.render({ top: true });
    A.real.probe().then(function () { return A.real.refresh(); }).then(function () {
      if (DEEP.op && A.real.enabled()) return doLookup(DEEP.op);
      return null;
    });
  }
  A.real.applyDeepLink = applyDeepLink;
  /* app.js 是后续外链脚本，定时器可能早于它执行（此时 A.state 尚未建立）；等 ATP_READY 后再落地，最多等 15 秒 */
  if (DEEP.active) {
    let tries = 0;
    (function waitReady() {
      if (window.ATP_READY === true && A.state) { if (!DEEP.applied) { DEEP.applied = true; applyDeepLink(); } return; }
      if (tries++ < 750) setTimeout(waitReady, 20);
    })();
  }
})();