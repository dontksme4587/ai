/* 统一能力中心 · v1.3 · 调用记录页「真实调用追溯 · 同机联合」区块（只读）
 *
 * 只在桥接 /bridge/health 报告 mode="joint" 时接管调用记录页的真实追溯区块（替换 v1.2 的 standalone 区块）；
 * standalone 模式完全沿用 ui-real-trace.js，不做任何改动。
 *
 * 数据（全部来自本机回环桥接的只读查询）：
 *   /bridge/joint/trace   03 只读模板的调用：按真实关联标识（operationId / decisionId / jobId / capability_id@version 完全相等）关联
 *                         ① 02 证据（GET 02 /api/ucc/evidence；02 不可达时读本机证据文件并显式标注）
 *                         ② UCC 决定（本机隔离库 resolutions 行只读打开 + POST /v1/resolutions/{id}/verify 只读复验）
 *                         ③ UCC 准入（版本详情 + 审计事件）  ④ 03 作业（GET /api/operation/{operation_id} 精确回查）
 *   /bridge/joint/op      只重算/复验单个操作号（只读）
 *   /bridge/resolution    复验一个决定（只读）
 * 规则：缺证据一律显示「未知（未取得）」；不使用近似时间或时间窗拼接；不猜测、不取旧值、不写任何系统、不代理模型调用。
 */
(function () {
  'use strict';
  const U = window.UCCP;
  const ui = U.ui;
  const esc = U.esc;
  const A = U.actions;
  const RT = U.realTrace;
  const origLoad = RT.load.bind(RT);
  const origSection = RT.sectionHtml;
  const LS_KEY = 'uccp.v1.bridge';
  const UNKNOWN = '<span class="badge b-amber">未知（未取得）</span>';

  const JT = {
    active: false, loading: false, conn: 'idle', error: null, detail: null,
    health: null, data: null, q: '', sel: null, live: null, liveDec: null, lastAt: null, base: null, autoTried: false
  };
  U.jointTrace = JT;

  /* ---------- 基础 ---------- */
  function jtBase() {
    if (JT.base) return JT.base.replace(/\/+$/, '');
    if (window.location && window.location.origin && window.location.origin !== 'null' && location.origin !== 'file:' && location.origin !== 'file://') return window.location.origin + '/bridge';
    try { const s = window.localStorage.getItem(LS_KEY); if (s) return s.replace(/\/+$/, ''); } catch (e) { /* ignore */ }
    return '/bridge';
  }
  function getJson(url, opts) {
    return new Promise(function (resolve) {
      let done = false;
      const timer = setTimeout(function () { if (!done) { done = true; resolve({ status: 0, json: null, neterr: '请求超时' }); } }, 20000);
      let p;
      try { p = fetch(url, Object.assign({ cache: 'no-store' }, opts || {})); }
      catch (e) { clearTimeout(timer); resolve({ status: 0, json: null, neterr: String(e && e.message || e) }); return; }
      p.then(function (r) {
        return r.text().then(function (t) {
          let j = null; try { j = JSON.parse(t); } catch (e) { /* 非 JSON */ }
          return { status: r.status, json: j };
        });
      }).then(function (res) { if (done) return; done = true; clearTimeout(timer); resolve(res); })
        .catch(function (e) { if (done) return; done = true; clearTimeout(timer); resolve({ status: 0, json: null, neterr: String(e && e.message || e) }); });
    });
  }
  function items() { return (JT.data && JT.data.items) || []; }
  function item(op) { return items().filter(function (x) { return x.operationId === op; })[0] || null; }
  function hay(it) {
    const parts = [it.operationId, it.label, it.flowRunId, it.stepId, it.snapshotRef, it.outcome,
      it.capability && it.capability.capabilityId, it.capability && it.capability.version, it.capability && it.capability.name, it.capability && it.capability.sourceKey,
      it.decision && it.decision.decisionId, it.decision && it.decision.decision, it.decision && it.decision.reasonCode,
      it.decision && it.decision.bindingRef, it.job && it.job.jobId, it.job && it.job.status,
      it.job && it.job.identity && it.job.identity.flowRunId, it.job && it.job.identity && it.job.identity.stepId];
    (it.dispatch && it.dispatch.attempts || []).forEach(function (a) { parts.push(a.decisionId, a.jobId, a.actualTaskEndpoint, a.transportError); });
    return parts.filter(Boolean).join(' ').toLowerCase();
  }
  function filtered() {
    const q = (JT.q || '').trim().toLowerCase();
    if (!q) return items();
    return items().filter(function (it) { return hay(it).indexOf(q) >= 0; });
  }

  /* ---------- 徽标 ---------- */
  function yesBadge(v, yes, no) {
    if (v === true) return '<span class="badge b-green">' + esc(yes) + '</span>';
    if (v === false) return '<span class="badge b-red">' + esc(no) + '</span>';
    return UNKNOWN;
  }
  function connBadge() {
    if (JT.active && JT.conn === 'ok') return '<span class="badge b-green" id="jt-conn-badge">已连接联合同机环境 · 本次查询于 ' + esc(U.fmtTime(JT.lastAt)) + '</span>';
    if (JT.loading) return '<span class="badge b-blue" id="jt-conn-badge">查询中…</span>';
    if (JT.conn === 'down') return '<span class="badge b-red" id="jt-conn-badge">隔离 UCC 不可达</span>';
    if (JT.conn === 'neterr') return '<span class="badge b-red" id="jt-conn-badge">桥接未连接</span>';
    return '';
  }
  function admittedText(it) {
    const t = it.triad || {};
    if (t.admitted === true) {
      const v = (it.admission && it.admission.version) || {};
      if (v.state === 'disabled') return '已准入（已发布 · 现停用）';
      return '已准入（已发布）';
    }
    if (t.admitted === false) return '未准入（未发布）';
    return '准入未知';
  }
  function admittedBadge(it) {
    const t = it.triad || {};
    if (t.admitted === true) return '<span class="badge ' + (((it.admission || {}).version || {}).state === 'disabled' ? 'b-gray' : 'b-green') + '">' + esc(admittedText(it)) + '</span>';
    if (t.admitted === false) return '<span class="badge b-red">' + esc(admittedText(it)) + '</span>';
    return '<span class="badge b-amber">已准入？未知</span>';
  }
  function dispatchedBadge(it) {
    const t = it.triad || {};
    if (t.dispatched === true) return '<span class="badge b-green">已派发 · ' + esc((it.dispatch || {}).count) + ' 次尝试</span>';
    if (t.dispatched === false) {
      const rc = (it.decision || {}).reasonCode;
      return '<span class="badge b-red">未派发（阻断' + (rc ? ' · ' + esc(rc) : '') + '）</span>';
    }
    return '<span class="badge b-amber">派发未知</span>';
  }
  function receiptBadge(it) {
    const r = (it.triad || {}).receipt;
    if (r === 'obtained') return '<span class="badge b-green">已取得回执</span>';
    if (r === 'mismatch') return '<span class="badge b-red">回执不一致</span>';
    if (r === 'not_returned_job_found') return '<span class="badge b-amber">回执未送达 02 · 03 可查回作业</span>';
    if (r === 'not_obtained_no_job') return '<span class="badge b-red">未取得 · 03 查无作业</span>';
    if (r === 'not_dispatched') return '<span class="badge b-red">无回执（未派发）</span>';
    return '<span class="badge b-amber">回执未知</span>';
  }
  function outcomeBadge(o) {
    const map = { ok: ['b-green', '一次逻辑调用 · 已取得回执'], blocked: ['b-red', '被 UCC 阻断 · 未派发'], unknown: ['b-amber', '结果未知（缺证据）'], mismatch: ['b-red', '跨源不一致'] };
    const m = map[o] || ['b-gray', o || '—'];
    return '<span class="badge ' + m[0] + '">' + esc(m[1]) + '</span>';
  }
  function safe(v) {
    if (v === null || v === undefined || v === '') return UNKNOWN;
    return esc(String(v));
  }
  function short(s, n) {
    s = String(s || '');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  /* ---------- 区块 HTML ---------- */
  function sourcesStrip() {
    const h = JT.health || {};
    const d = JT.data || {};
    const src = d.sources || {};
    let s = '<div class="row tight" style="margin-top:6px">';
    s += '<span class="badge ' + ((h.ucc && h.ucc.reachable) ? 'b-green' : 'b-red') + '">04 UCC ' + ((h.ucc && h.ucc.reachable) ? '可达' : '不可达') + ' · ' + esc((h.ucc || {}).base || '') + ' · v' + esc((h.ucc || {}).version || '—') + '</span>';
    const au = src.auto || h.auto || {};
    s += '<span class="badge ' + (au.reachable ? 'b-green' : 'b-red') + '">03 只读模板服务 ' + (au.reachable ? '可达' : '不可达') + ' · ' + esc(au.base || '') + '</span>';
    const ev = src.evidence || {};
    if (ev.type === 'orch_api') s += '<span class="badge b-green">02 证据 · GET /api/ucc/evidence · ' + esc(ev.count) + ' 条</span>';
    else if (ev.type === 'file_fallback') s += '<span class="badge b-amber">02 服务不可达 · 暂读本机证据文件 · ' + esc(ev.count) + ' 条</span>';
    else if (ev.type === 'file') s += '<span class="badge b-blue">本机证据文件（非 02 服务）· ' + esc(ev.count) + ' 条</span>';
    else s += '<span class="badge b-amber">证据来源未知</span>';
    const b = (d.auditChain || {}).body;
    if (b) s += '<span class="badge ' + (b.valid ? 'b-green' : 'b-red') + '">UCC 审计链自检 ' + (b.valid ? '通过' : '异常') + ' · ' + esc(b.count) + ' 条</span>';
    if (JT.data) s += '<span class="badge b-blue">逻辑调用 ' + esc(items().length) + ' 条</span>';
    s += '</div>';
    return s;
  }
  function listHtml() {
    if (JT.loading && !JT.data) return '<div class="empty">正在向本机回环桥接查询同机联合证据（只读）…</div>';
    if (JT.conn !== 'ok') return '';
    if (!items().length) return '<div class="empty">查询成功，但本次联合运行没有可关联的调用记录（不显示模拟数据或旧值代替）。</div>';
    const list = filtered();
    if (!list.length) return '<div class="empty">没有匹配「' + esc(JT.q) + '」的逻辑调用。可按操作号 / 流程运行号 / 决定号 / 钉住 job / 能力标识 / 版本 / 场景标签过滤。</div>';
    let h = '<div class="table-wrap"><table class="table" id="jt-table"><thead><tr><th>操作号 · 场景</th><th>能力 · 锁定版本 · 实例</th><th>决定</th><th>已准入</th><th>已派发 / 尝试</th><th>已取得回执 · 03 作业</th></tr></thead><tbody>';
    list.forEach(function (it) {
      const dec = it.decision || {};
      const cap = it.capability || {};
      const job = it.job || {};
      const att = (it.dispatch && it.dispatch.attempts) || [];
      let decCell;
      if (dec.decision === 'allow') decCell = '<span class="badge b-green">allow</span> <span class="mono small">' + esc(short(dec.decisionId, 18)) + '</span>';
      else if (dec.decision === 'deny') decCell = '<span class="badge b-red">deny · ' + esc(dec.reasonCode || '—') + '</span>' + (dec.decisionId ? ' <span class="mono small">' + esc(short(dec.decisionId, 18)) + '</span>' : '<br><span class="small muted">拒绝不签发决定号</span>');
      else decCell = UNKNOWN;
      let jobCell;
      if (job.found) jobCell = '<span class="mono small">' + esc(job.jobId) + '</span><br><span class="small muted">' + esc(job.status || '—') + ' · biz ' + esc(job.bizResult || '—') + '</span>';
      else if (job.httpStatus === 404) jobCell = '<span class="badge b-gray">03 查无作业</span>';
      else if (job.httpStatus) jobCell = '<span class="badge b-amber">03 查询异常 HTTP ' + esc(job.httpStatus) + '</span>';
      else jobCell = UNKNOWN;
      h += '<tr class="clickable" data-act="jt-open" data-id="' + esc(it.operationId) + '">' +
        '<td><span class="mono">' + esc(it.operationId) + '</span><br><span class="small muted">' + esc(it.label || '（无场景标签）') + (it.flowRunId ? ' · ' + esc(it.flowRunId) : '') + '</span></td>' +
        '<td>' + esc(cap.name || cap.sourceKey || '—') + ' <span class="mono small">' + esc(cap.sourceKey || '') + '@' + esc((dec.lockedVersion || cap.version || '—')) + '</span><br><span class="mono small muted">' + esc(dec.bindingRef || (att[0] && att[0].actualTaskEndpoint) || '实例未知') + '</span></td>' +
        '<td>' + decCell + '</td>' +
        '<td>' + admittedBadge(it) + '</td>' +
        '<td>' + dispatchedBadge(it) + (it.dispatch && it.dispatch.failedAttempts ? ' <span class="badge b-amber">含回执丢失</span>' : '') + '</td>' +
        '<td>' + receiptBadge(it) + '<br>' + jobCell + '</td></tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }
  function sectionHtml() {
    let h = '<div id="jt-section" style="margin-bottom:14px">';
    h += '<div class="section-title">真实调用追溯 · 同机联合（04 UCC + 03 只读模板，只读）</div>';
    h += '<div class="row"><span class="badge b-blue">联合 · 仅本机回环</span>' + connBadge() + '<span style="flex:1"></span>' +
      '<button class="btn small primary" data-act="jt-refresh">查询 / 刷新联合追溯</button></div>';
    if (JT.loading) h += '<div class="note">正在只读查询：04 证据/决定/准入 + 03 作业回查（不写任何系统、不重发业务请求）…</div>';
    if (JT.conn === 'down' || JT.conn === 'neterr') {
      h += '<div class="note err" id="jt-error"><b>' + esc(JT.error || '本次同机联合追溯未取得') + '</b>' + (JT.detail ? '<br><span class="small">' + esc(JT.detail) + '</span>' : '') +
        '<br><span class="small">查询失败后列表已清空：不显示旧值或模拟数据冒充当前结果。</span></div>';
    }
    if (JT.conn === 'ok') {
      h += sourcesStrip();
      if (JT.data && JT.data.errors && JT.data.errors.length) h += '<div class="note warn" style="margin-top:6px">来源提示：' + esc(JT.data.errors.join('；')) + '</div>';
      h += '<div class="note" style="margin-top:6px">三态分开看：<b>已准入</b>＝该能力版本在 UCC 有发布记录（回答「能不能用」，不是调用）；<b>已派发</b>＝调用方拿到 allow 决定并发起派发；<b>已取得回执</b>＝02 回填了 03 的同步响应回执（jobId + 摘要 + digest）且 03 能按操作号查回<b>同一 jobId</b>（只读模板作业 biz_result=not_applied、receipt=null 属预期）。任一来源缺失显示「未知（未取得）」，<b>不按近似时间拼接</b>。</div>';
      h += '<div class="filters" style="margin-top:8px"><label class="field" style="min-width:300px"><span>按关联标识过滤（操作号 / 流程运行号 / 决定号 / job / 能力 / 版本 / 场景）</span>' +
        '<input class="input" id="jt-q" data-oninput="jt-q" value="' + esc(JT.q) + '" placeholder="例如 op-… / run-… / dec_… / job-… / CAPABILITY_DISABLED"></label>' +
        '<span class="small muted" id="jt-count" style="align-self:flex-end;padding-bottom:6px">显示 ' + filtered().length + ' / ' + items().length + ' 条</span></div>';
    }
    if (JT.conn !== 'ok') {
      h += '<div class="row" style="margin-top:8px"><label class="field" style="min-width:320px"><span>同源回环桥接地址</span><input class="input mono" id="jt-base" value="' + esc(jtBase()) + '" placeholder="/bridge"></label>' +
        '<button class="btn small" data-act="jt-connect" style="align-self:flex-end;margin-bottom:1px">连接联合追溯</button></div>';
    }
    h += '<div id="jt-list-wrap" style="margin-top:8px">' + listHtml() + '</div>';
    h += '<div class="note small" data-dev-note style="margin-top:8px">来源：02 证据（<span class="mono">/api/ucc/evidence</span>，不可达时读本机证据文件并标注）· UCC 决定行（本机隔离库只读打开）+ 决定复验 · UCC 准入（版本 + 审计事件）· 03 作业（<span class="mono">/api/operation/{{operation_id}}</span>）。只按完全相等的标识关联；不写任何系统；<b>不含模型调用</b>。点任意一行看决定、锁定版本、实例与逐次尝试。</div>';
    h += '</div>';
    return h;
  }

  /* ---------- 抽屉 ---------- */
  function triadHtml(it) {
    const t = it.triad || {};
    const dec = it.decision || {};
    const job = it.job || {};
    let h = '<div class="stack">';
    h += '<div class="section-title">① 三态结论</div>';
    h += '<div class="row tight">' +
      '<div class="note" style="flex:1;min-width:180px"><b>已准入</b>（UCC 发布记录）：' + admittedBadge(it) + '<br><span class="small">' + esc(admittedText(it)) + ' · 不是一次调用</span></div>' +
      '<div class="note" style="flex:1;min-width:180px"><b>已派发</b>：' + dispatchedBadge(it) + '<br><span class="small">' + (t.dispatched === true ? '调用方按 allow 决定发起派发（含失败尝试）' : (t.dispatched === false ? 'UCC 拒绝，调用方未派发' : '无派发证据')) + '</span></div>' +
      '<div class="note" style="flex:1;min-width:180px"><b>已取得回执</b>：' + receiptBadge(it) + '<br><span class="small">' + (t.receipt === 'obtained' ? '02 回填 jobId，且 03 查回同一 job' : (t.receipt === 'not_dispatched' ? '未派发，无回执' : '见下方 03 作业回查')) + '</span></div>' +
      '</div>';
    if (it.blocked) {
      const b = it.blocked;
      const delta = (typeof b.jobsBefore === 'number' && typeof b.jobsAfter === 'number') ? (b.jobsAfter - b.jobsBefore) : null;
      h += '<div class="note warn"><b>阻断旁证（驱动台账）</b>：UCC 返回 deny · ' + esc(dec.reasonCode || '—') + '（' + esc(dec.reason || '') + '）；<b>未派发</b>，03 作业数 ' + esc(b.jobsBefore) + ' → ' + esc(b.jobsAfter) + '（增量 ' + esc(delta === null ? '—' : delta) + '），按新操作号到 03 回查 HTTP ' + esc(b.lookupHttp) + (b.lookupError ? ' · ' + esc(b.lookupError) : '') + '。' + (b.note ? '<br><span class="small">' + esc(b.note) + '</span>' : '') + '</div>';
    }
    h += '</div>';
    return h;
  }
  function decisionHtml(it) {
    const d = it.decision || {};
    const lv = d.liveVerify;
    let h = '<div class="stack">';
    h += '<div class="section-title">② 决定与锁定（UCC 真实，只读）</div>';
    if (!d || (!d.found && !d.decisionId)) {
      h += '<div class="note warn">' + UNKNOWN + ' 没有决定证据：02 证据/步骤台账里未记录该操作的 decision_id，不能推断是否已决策。</div></div>';
      return h;
    }
    if (d.decisionId) h += '<div class="row tight"><span class="badge ' + (d.decision === 'allow' ? 'b-green' : 'b-red') + '">' + esc(d.decision || '—') + (d.reasonCode ? ' · ' + esc(d.reasonCode) : '') + '</span><span class="mono small">' + esc(d.decisionId) + '</span></div>';
    else h += '<div class="row tight"><span class="badge b-red">deny · ' + esc(d.reasonCode || '—') + '</span><span class="small muted">拒绝不签发决定号；无锁定版本/实例（以下为 UCC 拒绝响应原文，来自驱动台账）</span></div>';
    h += '<div class="table-wrap"><table class="table"><tbody>' +
      '<tr><th style="width:150px">决定 / 原因码</th><td>' + safe(d.decision) + (d.reasonCode ? ' · ' + esc(d.reasonCode) : '') + (d.reason ? '<br><span class="small muted">' + esc(d.reason) + '</span>' : '') + '</td></tr>' +
      '<tr><th>锁定能力 · 版本</th><td>' + (d.lockedCapabilityId ? '<span class="mono">' + esc(d.lockedCapabilityId) + '</span>' : UNKNOWN) + ' · ' + (d.lockedVersion ? '<span class="badge b-blue">' + esc(d.lockedVersion) + '</span>' : UNKNOWN) + '</td></tr>' +
      '<tr><th>实例（绑定地址）</th><td>' + (d.bindingRef ? '<span class="mono small">' + esc(d.bindingRef) + '</span>' : UNKNOWN) + '<br><span class="small muted">UCC v1.0.1 无独立「实例」实体：以 decide 时锁定的 binding_ref 表示提供方实例；实际派发目标见 ③</span></td></tr>' +
      '<tr><th>模式 · 环境 · 消费方</th><td>' + safe(d.mode) + ' · ' + safe(d.env) + ' · ' + safe(d.consumerId) + '</td></tr>' +
      '<tr><th>签发 · 到期（UCC 时钟）</th><td>' + (d.issuedAt ? esc(U.fmtTime(d.issuedAt)) : UNKNOWN) + ' → ' + (d.expiresAt ? esc(U.fmtTime(d.expiresAt)) : UNKNOWN) + '</td></tr>' +
      '<tr><th>契约摘要</th><td>' + (d.contractDigest ? '<span class="mono small">' + esc(d.contractDigest) + '</span>' : UNKNOWN) + '</td></tr>' +
      '<tr><th>只读复验（本次查询时）</th><td>' + (lv && lv.ok ? ('<span class="badge ' + (lv.valid ? 'b-green' : 'b-amber') + '">valid=' + esc(String(lv.valid)) + ' · ' + esc(lv.reasonCode || '—') + '</span> <span class="small muted">复验于 ' + esc(U.fmtTime(lv.checkedAt)) + '</span>') : UNKNOWN) + '</td></tr>' +
      (d.dbError ? '<tr><th>决定明细</th><td><span class="badge b-amber">未知（未取得）</span> <span class="small muted">' + esc(d.dbError) + '</span></td></tr>' : '') +
      '</tbody></table></div>';
    h += '<div class="small muted">来源：' + (d.fromLedger ? '驱动台账保存的 UCC 拒绝响应原文' : '本机隔离库 resolutions 行（sqlite 只读打开，按 decision_id 精确匹配）+ 决定复验接口') + '。' + (d.allDecisionIds && d.allDecisionIds.length > 1 ? '该操作有 ' + d.allDecisionIds.length + ' 个决定号（逐次尝试），此处展示最近一次有效行。' : '') + '</div>';
    if (d.decisionId) h += '<div class="row tight"><button class="btn small" data-act="jt-verify-dec" data-id="' + esc(d.decisionId) + '">复验此决定（只读 verify）</button>' + (JT.liveDec && JT.liveDec.id === d.decisionId ? '<span class="badge ' + (JT.liveDec.ok ? (JT.liveDec.body && JT.liveDec.body.valid ? 'b-green' : 'b-amber') : 'b-red') + '">' + esc(JT.liveDec.text) + '</span>' : '') + '</div>';
    h += '</div>';
    return h;
  }
  function attemptsHtml(it) {
    const att = (it.dispatch && it.dispatch.attempts) || [];
    let h = '<div class="stack">';
    h += '<div class="section-title">③ 派发尝试（逐次：按同一操作号精确归组，顺序=证据记录顺序）</div>';
    if (!att.length) { h += '<div class="note">无派发尝试记录（' + (it.triad && it.triad.dispatched === false ? 'UCC 已拒绝，调用方未派发' : '证据缺失：' + UNKNOWN) + '）。</div></div>'; return h; }
    att.forEach(function (a) {
      const rs = a.resultSummary || {};
      const bad = !!a.transportError;
      h += '<div class="attempt ' + (bad ? 'warn' : 'ok') + '" data-attempt="' + esc(a.n) + '">';
      h += '<div class="row tight"><b>第 ' + esc(a.n) + ' 次尝试</b>' + (bad ? '<span class="badge b-amber">回执未送达 02（结果未知）</span>' : '<span class="badge b-green">已回填回执</span>') + '<span class="small muted">记录于 ' + (a.checkedAt ? esc(U.fmtTime(a.checkedAt)) : '—') + '</span></div>';
      h += '<div class="small">决定号：' + (a.decisionId ? '<span class="mono">' + esc(a.decisionId) + '</span>' : '—') + ' · 模式：' + safe(a.mode) + ' · 实际目标：' + (a.actualTaskEndpoint ? '<span class="mono small">' + esc(a.actualTaskEndpoint) + '</span>' : UNKNOWN) + '</div>';
      if (bad) h += '<div class="note warn">' + esc(a.transportError) + '</div>';
      if (a.jobId) h += '<div class="small">02 回填 jobId：<span class="mono">' + esc(a.jobId) + '</span>' + (rs.duplicate === true ? ' <span class="badge b-blue">duplicate=true（同操作重送，03 返回原作业）</span>' : (rs.duplicate === false ? ' <span class="badge b-gray">duplicate=false（首次建作业）</span>' : '')) + '</div>';
      if (rs && (rs.status || rs.biz_result || rs.total_qty !== undefined && rs.total_qty !== null)) {
        h += '<div class="small muted">同步响应摘要：status=' + esc(rs.status || '—') + ' · biz_result=' + esc(rs.biz_result || '—') + (rs.total_qty !== undefined && rs.total_qty !== null ? ' · total_qty=' + esc(rs.total_qty) : '') + ' · receipt=' + esc(rs.receipt === null ? 'null（只读作业无业务回执）' : (rs.receipt || '—')) + '</div>';
      }
      if (a.digest) h += '<div class="small muted mono">响应摘要 digest：' + esc(short(a.digest, 46)) + '</div>';
      h += '</div>';
    });
    h += '</div>';
    return h;
  }
  function jobHtml(it) {
    const j = it.job || {};
    let h = '<div class="stack">';
    h += '<div class="section-title">④ 03 作业回查（GET /api/operation/{{operation_id}}，只读）</div>';
    if (j.found) {
      const ident = j.identity || {};
      const out = j.output || {};
      h += '<div class="row tight"><span class="badge ' + (j.status === 'succeeded' ? 'b-green' : 'b-gray') + '">03 作业 ' + esc(j.status || '—') + '</span>' +
        (j.jobIdMatch === true ? '<span class="badge b-green">与 02 回填 jobId 一致</span>' : (j.jobIdMatch === false ? '<span class="badge b-red">与 02 回填 jobId 不一致</span>' : '<span class="badge b-amber">02 未回填 jobId · 无法比对</span>')) + '</div>';
      h += '<div class="table-wrap"><table class="table"><tbody>' +
        '<tr><th style="width:150px">03 job_id</th><td><span class="mono">' + esc(j.jobId) + '</span></td></tr>' +
        '<tr><th>状态 · 业务结果</th><td>' + safe(j.status) + ' · biz_result=' + safe(j.bizResult) + (j.errorCode && j.errorCode !== 'none' ? ' · error=' + esc(j.errorCode) : '') + '</td></tr>' +
        '<tr><th>输出摘要</th><td>' + (out.total_qty !== undefined ? 'total_qty=' + esc(out.total_qty) + ' · total_amount=' + esc(out.total_amount) + ' · groups=' + esc((out.groups || []).length) + ' 组' : safe(out.total_qty)) + '</td></tr>' +
        '<tr><th>业务回执 receipt</th><td>' + (j.receipt === null || j.receipt === undefined ? '<span class="badge b-gray">null（03 只读作业不产生业务回执，属预期）</span>' : '<span class="mono small">' + esc(JSON.stringify(j.receipt)) + '</span>') + '</td></tr>' +
        '<tr><th>任务身份（03 回显）</th><td class="small">flow_run_id=' + safe(ident.flowRunId) + ' · step_id=' + safe(ident.stepId) + ' · shard_id=' + safe(ident.shardId) + ' · round_no=' + safe(ident.roundNo) + ' · template=' + safe(ident.templateId) + '@' + safe(ident.templateVersion) + '</td></tr>' +
        '<tr><th>事件数</th><td>' + esc(j.eventsCount === undefined ? '—' : j.eventsCount) + '</td></tr>' +
        '</tbody></table></div>';
    } else if (j.httpStatus === 404) {
      h += '<div class="note">03 返回 <b>404 · ' + esc(j.error || 'operation_not_found') + '</b>：按该操作号查无作业。' + (it.triad && it.triad.dispatched === false ? '与「未派发（UCC 拒绝）」一致。' : '证据不足，不能据此判定是未派发还是作业未创建；保持未知。') + '</div>';
    } else if (j.httpStatus) {
      h += '<div class="note warn">03 查询异常：HTTP ' + esc(j.httpStatus) + ' ' + esc(j.error || '') + ' → ' + UNKNOWN + '</div>';
    } else {
      h += '<div class="note warn">03 不可达：' + UNKNOWN + '（错误：' + esc(j.error || '无') + '）</div>';
    }
    h += '</div>';
    return h;
  }
  function admissionHtml(it) {
    const ad = it.admission || {};
    const v = ad.version;
    const au = ad.audit;
    const cap = it.capability || {};
    let h = '<div class="stack">';
    h += '<div class="section-title">⑤ 准入记录（UCC 真实，只读；回答「该版本能不能用」，不是某一次调用）</div>';
    if (!ad.ok || !v) {
      h += '<div class="note warn">' + UNKNOWN + ' ' + esc(ad.error || (v && v.error) || '') + '</div></div>';
      return h;
    }
    const val = v.validation || {};
    h += '<div class="row tight"><span class="badge ' + (v.state === 'published' ? 'b-green' : (v.state === 'disabled' ? 'b-red' : 'b-gray')) + '">state=' + esc(v.state || '—') + '</span><span class="badge b-gray">revision=' + esc(v.revision) + '</span>' +
      '<span class="badge ' + (val.connectivity === 'connected' ? 'b-green' : 'b-amber') + '">只读连通性=' + esc(val.connectivity || '—') + '</span>' +
      (v.effect ? '<span class="badge b-blue">effect=' + esc(v.effect) + '</span>' : '') + '</div>';
    h += '<div class="table-wrap"><table class="table"><tbody>' +
      '<tr><th style="width:150px">能力 · 版本</th><td>' + esc(v.name || cap.name || '—') + ' · <span class="mono small">' + esc(cap.capabilityId) + '@' + esc(cap.version) + '</span></td></tr>' +
      '<tr><th>发布 · 停用时间</th><td>' + (v.published_at ? esc(U.fmtTime(v.published_at)) : UNKNOWN) + ' → ' + (v.disabled_at ? esc(U.fmtTime(v.disabled_at)) : '<span class="small muted">未停用</span>') + '</td></tr>' +
      '<tr><th>契约摘要</th><td>' + (v.contract_digest ? '<span class="mono small">' + esc(v.contract_digest) + '</span>' : UNKNOWN) + '</td></tr>' +
      '<tr><th>校验证据</th><td class="small">结构校验：' + esc(val.structural || '—') + '（' + (val.structural_at ? esc(U.fmtTime(val.structural_at)) : '—') + '）· 只读探测：' + esc(val.probe || '—') + (val.probe_http ? ' HTTP ' + esc(val.probe_http) : '') + '（' + (val.probe_at ? esc(U.fmtTime(val.probe_at)) : '—') + '）</td></tr>' +
      '<tr><th>绑定地址（实例）</th><td class="mono small">' + safe(v.binding_ref) + '</td></tr>' +
      '</tbody></table></div>';
    if (au && au.ok) {
      h += '<div class="small muted">审计事件 ' + esc(au.count) + ' 条：</div><div class="table-wrap"><table class="table"><thead><tr><th>#</th><th>时间</th><th>动作</th><th>操作者</th><th>说明</th></tr></thead><tbody>' +
        (au.actions || []).map(function (a) {
          let ex = '';
          if (a.diff) { const d = a.diff || {}; ex = (d.from_state ? d.from_state + ' → ' : '') + (d.to_state || '') + (d.revision !== undefined ? ' · rev ' + d.revision : ''); }
          return '<tr><td>' + esc(a.seq) + '</td><td class="small">' + (a.occurred_at ? esc(U.fmtTime(a.occurred_at)) : '—') + '</td><td><span class="mono small">' + esc(a.action) + '</span></td><td class="small">' + esc(a.actor || '—') + '</td><td class="small">' + esc(a.reason || ex || '') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    } else {
      h += '<div class="note warn">审计事件未取得：' + UNKNOWN + '</div>';
    }
    h += '</div>';
    return h;
  }
  function drawerHtml(it) {
    const cap = it.capability || {};
    let h = '<div class="stack">';
    h += '<div class="row tight"><span class="badge b-blue">同机联合 · 只读</span>' + outcomeBadge(it.outcome) + '<span class="spacer" style="flex:1"></span>' +
      '<button class="btn small" data-act="jt-reverify" data-id="' + esc(it.operationId) + '">只读复验本条（重新读取来源）</button></div>';
    h += '<div class="table-wrap"><table class="table"><tbody>' +
      '<tr><th style="width:150px">操作号</th><td><span class="mono">' + esc(it.operationId) + '</span> <span class="small muted">' + esc(it.label || '') + '</span></td></tr>' +
      '<tr><th>流程运行 · 步骤</th><td>' + safe(it.flowRunId) + ' · ' + safe(it.stepId) + (it.snapshotRef ? ' · 快照 ' + esc(it.snapshotRef) : '') + (it.flowRunId ? '' : ' <span class="small muted">（03 无作业回显时取驱动台账）</span>') + '</td></tr>' +
      '<tr><th>能力</th><td>' + esc(cap.name || '—') + ' · <span class="mono small">' + esc(cap.sourceKey || '') + '@' + esc(cap.version || '—') + '</span> · ' + safe(cap.capabilityId) + '</td></tr>' +
      '<tr><th>契约摘要（证据侧）</th><td>' + (it.contractDigest ? '<span class="mono small">' + esc(it.contractDigest) + '</span>' : UNKNOWN) + '</td></tr>' +
      '</tbody></table></div>';
    if (it.versionMismatch) h += '<div class="note err">版本不一致：决定锁定 v' + esc(it.versionMismatch.locked) + '，证据记录 v' + esc(it.versionMismatch.evidence.join('/')) + ' — 不合并展示，按未知处理。</div>';
    if (JT.live && JT.live.opId === it.operationId) {
      h += '<div class="note">' + (JT.live.error ? ('本次只读复验失败：' + esc(JT.live.error) + ' → 以下仍为上次查询结果，不更新') : ('本次只读复验于 ' + esc(U.fmtTime(JT.live.at)) + ' 完成（仅重新读取，不重发业务请求）。')) + '</div>';
    }
    h += triadHtml(it);
    h += decisionHtml(it);
    h += attemptsHtml(it);
    h += jobHtml(it);
    h += admissionHtml(it);
    h += '<div class="section-title">⑥ 来源与边界</div><div class="note">' +
      '<b>只读</b>：本页所有查询均为 GET 或只读复验（POST …/verify、POST …/probe），不写 UCC、不写 03、不写 02；刷新/复验/打开抽屉只会重新读取，<b>不会重发业务请求、不会新增作业</b>（可对比 04 侧只读复验证据与 03 作业列表）。' +
      '<br><b>关联规则</b>：只按完全相等的 operationId / decisionId / jobId / capability_id@version 关联；不使用近似时间或时间窗拼接；缺失字段显示「未知（未取得）」。' +
      '<br><b>边界</b>：03 只读模板（inventory-summary@v1/v2，simulate）与 04 隔离 UCC；不接真实外部系统、不涉及模型调用；02 真机联调时证据来自 02 <span class="mono">/api/ucc/evidence</span>，本页不修改 02 状态。' +
      '<br><b>缺口</b>：① UCC v1.0.1 无「决定/拒绝/尝试」列表接口，决定明细由桥接在本机 %TEMP% 内以 sqlite <span class="mono">mode=ro</span> 只读打开隔离库 resolutions 表；② 02 证据接口只记「已复验通过并派发」的操作，<b>被 UCC 拒绝而未派发的操作不在 02 证据里</b>（本页的阻断行来自样例驱动台账；真机需 02 在其证据中补 blocked 记录或由 02 运行详情查看）；③ UCC 无独立实例实体，实例以锁定 binding_ref 表示；④ 只读模板作业 receipt=null 属预期，「已取得回执」指 02 收到同步响应回执（jobId/摘要/digest）且 03 可查回同一 job。</div>';
    h += '</div>';
    return h;
  }
  function paintDrawer() {
    const it = item(JT.sel);
    if (!it) { JT.sel = null; if (ui.D) ui.closeDrawer(); return; }
    ui.openDrawer({ title: '联合调用详情 · ' + it.operationId, html: drawerHtml(it), onClose: function () { JT.sel = null; JT.live = null; JT.liveDec = null; } });
  }
  function repaint() {
    if (ui.V.menu === 'calls') ui.render({ keepScroll: true });
  }

  /* ---------- 加载 ---------- */
  RT.load = function () {
    if (JT.loading) return Promise.resolve();
    JT.loading = true; JT.error = null; JT.detail = null;
    if (JT.active) repaint();
    const base = jtBase();
    /* 先只读探 /health 判模式：standalone 直接把加载交回 v1.2 原实现（不发任何联合端点请求） */
    return getJson(base + '/health').then(function (hres) {
      const mode = (hres.json && hres.json.ok) ? hres.json.mode : null;
      if (mode !== 'joint') {
        JT.loading = false;
        if (JT.active) { JT.active = false; JT.data = null; JT.health = null; }
        return origLoad();
      }
      JT.health = hres.json;
      return getJson(base + '/joint/trace').then(function (tres) {
        JT.active = true; JT.loading = false; JT.lastAt = new Date().toISOString();
        if (tres.status === 0) {
          JT.conn = 'neterr'; JT.data = null; JT.error = '桥接未连接：本次同机联合追溯未取得'; JT.detail = '请求 ' + base + ' 失败（' + (tres.neterr || '网络错误') + '）。请确认已运行 启停/start.ps1 -Mode Joint。';
        } else if (tres.json && tres.json.ok === false) {
          JT.conn = 'down'; JT.data = null; JT.error = tres.json.error || '隔离 UCC 不可达：本次同机联合追溯未取得'; JT.detail = tres.json.detail || ('HTTP ' + tres.status);
        } else if (!tres.json || !tres.json.ok) {
          JT.conn = 'neterr'; JT.data = null; JT.error = '桥接返回异常：本次同机联合追溯未取得'; JT.detail = 'HTTP ' + tres.status;
        } else {
          JT.conn = 'ok'; JT.data = tres.json;
        }
        RT.conn = (JT.conn === 'ok') ? 'ok' : (JT.conn === 'down' ? 'down' : 'neterr');
        RT.health = JT.health; RT.lastAt = JT.lastAt;
        if (JT.sel && !item(JT.sel)) { JT.sel = null; JT.live = null; if (ui.D) ui.closeDrawer(); }
        repaint();
        if (JT.sel) paintDrawer();
        return null;
      });
    });
  };
  A['jt-refresh'] = function () { RT.load(); };
  A['jt-connect'] = function () {
    const el = document.getElementById('jt-base');
    const v = (el && el.value || '').trim() || jtBase();
    JT.base = v.replace(/\/+$/, '');
    try { window.localStorage.setItem(LS_KEY, JT.base); } catch (e) { /* ignore */ }
    RT.load();
  };
  A['jt-q'] = function (d, el) {
    JT.q = el.value || '';
    const w = document.getElementById('jt-list-wrap'); if (w) w.innerHTML = listHtml();
    const c = document.getElementById('jt-count'); if (c) c.textContent = '显示 ' + filtered().length + ' / ' + items().length + ' 条';
  };
  A['jt-open'] = function (d) {
    if (!item(d.id)) { ui.toast('记录不存在（可能已被刷新移除）', 'err'); return; }
    JT.sel = d.id; JT.live = null; JT.liveDec = null;
    paintDrawer();
  };
  A['jt-reverify'] = function (d) {
    const base = jtBase();
    JT.live = { opId: d.id, at: new Date().toISOString(), error: null };
    if (JT.sel === d.id) paintDrawer();
    getJson(base + '/joint/op?op=' + encodeURIComponent(d.id)).then(function (r) {
      if (!JT.live || JT.live.opId !== d.id) return;
      if (!r.json || r.json.ok === false || !r.json.item) {
        JT.live.error = (r.json && (r.json.error || JSON.stringify(r.json.detail || ''))) || ('桥接未连接 HTTP ' + r.status + ' ' + (r.neterr || ''));
      } else {
        const fresh = r.json.item;
        const list = (JT.data && JT.data.items) || [];
        for (let i = 0; i < list.length; i++) if (list[i].operationId === fresh.operationId) { list[i] = fresh; break; }
        JT.lastAt = new Date().toISOString();
      }
      if (ui.V.menu === 'calls') ui.render({ keepScroll: true });
      if (JT.sel === d.id) paintDrawer();
    });
  };
  A['jt-verify-dec'] = function (d) {
    JT.liveDec = { id: d.id, ok: false, text: '复验中…' };
    paintDrawer();
    getJson(jtBase() + '/resolution?id=' + encodeURIComponent(d.id), { method: 'POST' }).then(function (r) {
      const b = r.json && r.json.body;
      if (r.json && r.json.ok && b) {
        JT.liveDec = { id: d.id, ok: true, body: b, text: 'valid=' + b.valid + ' · ' + (b.reason_code || b.reason || '—') + ' · 复验于 ' + U.fmtTime(b.checked_at) };
      } else {
        JT.liveDec = { id: d.id, ok: false, text: '复验未取得：' + ((r.json && r.json.error) || ('HTTP ' + r.status + ' ' + (r.neterr || ''))) };
      }
      paintDrawer();
    });
  };

  /* 暴露给测试/走查 */
  JT.sectionHtml = sectionHtml;
  JT.listHtml = listHtml;
  JT.drawerHtml = drawerHtml;
  JT.load = function () { return RT.load(); };

  /* 包装区块渲染：联合模式接管，其余沿用 v1.2 */
  RT.sectionHtml = function () { return JT.active ? sectionHtml() : origSection(); };
})();