/* 策略手测 v0.2 前端：真实模型状态、场景/调用上限、调用与修复计数；不改原菜单与既有功能 */
(function () {
  'use strict';
  const API = '/api/v1/policy-v01';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const P = { status: null, sample: null, run: null, selectedVersion: null, pollToken: 0, submitting: false, ceBusy: false, ceKey: '', thresholdTouched: false, autoFollow: true, formTrace: null };
  const STATUS_LABEL = {
    queued: '排队中', queued_followup: '排队复核中', running: '处理中', completed: '已完成', blocked: '已阻断'
  };
  const OUTCOME_LABEL = {
    passed: '本轮审计通过', repaired_passed: '修复后复审通过', no_solution: '无解 · 需人工决定', tie: '并列 · 需人工选择',
    returned_to_human: '已退回 · 待人工处理', audit_timeout: '审计超时 · 待复核', audit_unavailable: '审计不可用 · 待复核',
    insufficient_basis: '依据不足', tool_failed: '工具失败', model_unconfigured: '真实模型未接通',
    model_error: '模型不可用', model_timeout: '模型超时', tool_request_rejected: '工具请求被拒', model_output_invalid: '草稿输出无效',
    model_budget_exhausted: '模型调用超限 · 已停止自动请求', model_not_authorized: '模型未授权', interrupted_unknown: '重启中断 · 结果未知待查',
    persistence_failed: 'PG 落库失败 · 未成功', internal_error: '内部错误'
  };
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(String(text));
    const ta = document.createElement('textarea'); ta.value = String(text); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } finally { document.body.removeChild(ta); }
    return Promise.resolve();
  }
  function apiGet(path) {
    return fetch(API + path, { cache: 'no-store' }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((d.error && d.error.message) || ('HTTP ' + r.status));
      return d;
    });
  }
  function apiPost(path, body) {
    return fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { const e = new Error((d.error && d.error.message) || ('HTTP ' + r.status)); e.status = r.status; e.code = d.error && d.error.code; throw e; }
      return d;
    });
  }
  function modelBadge(model) {
    if (!model) return '模型状态未知';
    if (model.real_model_connected) return '真实模型 · ' + model.model + '';
    if (model.mode === 'fixture') return '模拟调用';
    if (model.mode === 'model_not_authorized') return '模型不在授权范围 · 需负责人确认';
    return '真实模型未接通 · 服务进程无授权凭据';
  }
  function renderModel() {
    const m = (P.status && P.status.model) || {};
    const tag = $('plv01ModelTag'), banner = $('plv01Banner');
    tag.textContent = modelBadge(m);
    tag.className = 'plv01-tag ' + (m.real_model_connected ? 'ok' : (m.mode === 'fixture' ? 'warn' : 'bad'));
    banner.hidden = false;
    if (m.real_model_connected) {
      banner.className = 'plv01-banner real';
      banner.textContent = '真实模型已接通：' + m.model + '（项目主机负责人授权 API；凭据仅由本地安全启动器注入服务进程内存，不打印/不复制/不落盘，浏览器不可见；失败不回退模拟替身）。每轮人工显式发起、单轮有限上限、只给草稿不发布/不启用/不执行。';
    } else if (m.mode === 'fixture') {
      banner.className = 'plv01-banner';
      banner.textContent = '当前为模拟模型替身（显式自测模式，非真实模型调用）：仅验证页面、队列、版本、幂等与停止条件，不能作为真实模型验收通过。真实模型失败不会回退到此模式。';
    } else {
      banner.className = 'plv01-banner bad';
      banner.textContent = (m.note || '真实模型未接通') + '；点击生成会被阻断为“真实模型未接通/模型未授权”，不会回退模拟替身、不会模拟通过。';
    }
  }
  function renderSample() {
    const s = P.sample; if (!s) return;
    const c = s.comparison || {};
    const acts = c.actions || [], scen = c.scenarios || [], pay = c.payoffs || [];
    $('plv01SampleSummary').textContent = '本轮输入：合成样本 ' + s.sample_id + ' · 人工候选 ' + acts.length + ' 项 · 人工评分 · 阈值默认 ' + c.threshold;
    let html = '<div class="plv01-hint">' + esc(s.label) + '；' + esc(s.candidate_source) + '；' + esc(s.score_source) + '。来源：' + esc(s.source_file) + '（sha256 ' + esc((s.source_sha256 || '').slice(0, 12)) + '…，as_of ' + esc(s.as_of) + '）。</div>';
    html += '<table class="plv01-table"><thead><tr><th>候选措施 ＼ 情景</th>' + scen.map((x) => '<th>' + esc(x) + '</th>').join('') + '</tr></thead><tbody>';
    acts.forEach((a, i) => { html += '<tr><td>' + esc(a) + '</td>' + scen.map((_, j) => '<td>' + esc((pay[i] || [])[j]) + '</td>').join('') + '</tr>'; });
    html += '</tbody></table>';
    html += '<div class="plv01-hint" style="margin-top:6px;">情景权重：' + esc(JSON.stringify(c.scenario_weights || [])) + '；' + esc(c.scenario_generation || '') + '；单位：' + esc(s.unit || '') + '。' + esc(s.lines_count || 0) + ' 条合成行，仅作样本背景。</div>';
    html += '<div class="plv01-hint" style="margin-top:4px;">参考评估（合成，非因果证据）：基线 ' + esc(JSON.stringify((s.evaluation || {}).baseline || {})) + ' → 观察 ' + esc(JSON.stringify((s.evaluation || {}).after || {})) + '；目标 ' + esc((s.evaluation || {}).target_rate) + '；不是本策略的已实现效果。</div>';
    $('plv01SampleBody').innerHTML = html;
    if (!P.thresholdTouched && $('plv01Threshold')) $('plv01Threshold').value = c.threshold;
  }
  async function loadStatusAndSample() {
    try {
      P.status = await apiGet('/status'); renderModel();
    } catch (e) { $('plv01Banner').hidden = false; $('plv01Banner').className = 'plv01-banner bad'; $('plv01Banner').textContent = '状态接口不可用：' + e.message; }
    try { P.sample = await apiGet('/sample'); renderSample(); }
    catch (e) { $('plv01SampleSummary').textContent = '样本读取失败：' + e.message; }
  }
  function statusLabel(run) {
    if (!run) return '';
    if (run.status === 'queued' || run.status === 'queued_followup' || run.status === 'running') return STATUS_LABEL[run.status] || '处理中';
    const oc = run.outcome || (run.state && run.state.outcome);
    return OUTCOME_LABEL[oc] || STATUS_LABEL[run.status] || run.status;
  }
  function outcomeClass(run) {
    const oc = (run && (run.outcome || (run.state && run.state.outcome))) || '';
    if (['passed', 'repaired_passed', 'no_solution', 'tie'].includes(oc)) return 'ok';
    if (['returned_to_human', 'audit_timeout', 'audit_unavailable'].includes(oc)) return 'warn';
    if (['insufficient_basis', 'tool_failed', 'model_unconfigured', 'model_not_authorized', 'model_error', 'model_timeout', 'model_budget_exhausted', 'interrupted_unknown', 'persistence_failed'].includes(oc)) return 'bad';
    return 'muted';
  }
  function versionKindLabel(v) {
    if (v.kind === 'generated') return '原稿';
    if (v.kind === 'counterexample_copy') return '复制修改（仅改建议）';
    if (v.kind === 'repaired') return '修复稿';
    return v.kind || '草稿';
  }
  function versionStatusLabel(v) {
    if (v.status === 'pending_audit') return '待审';
    if (v.status === 'passed') return '审计通过';
    if (v.status === 'returned') return '已退回';
    if (v.status === 'unresolved') return '修复后仍未通过';
    if (v.status === 'unavailable') return '审计不可用';
    return v.status || '';
  }
  function versionStatusClass(v) {
    if (v.status === 'passed') return 'ok'; if (v.status === 'pending_audit') return 'muted'; if (v.status === 'returned' || v.status === 'unresolved') return 'bad'; return 'warn';
  }
  function getVersion(run, no) {
    const vs = (run && run.state && run.state.versions) || [];
    return vs.find((x) => Number(x.version) === Number(no)) || null;
  }
  function selectedVersion() {
    const vs = (P.run && P.run.state && P.run.state.versions) || [];
    if (!vs.length) return null;
    let v = getVersion(P.run, P.selectedVersion);
    if (!v) v = vs[vs.length - 1];
    P.selectedVersion = v.version;
    return v;
  }
  function renderRunMeta(run) {
    const box = $('plv01RunMeta'); box.hidden = false;
    const st = run.state || {};
    const model = st.model_at_start || {};
    const reqId = run.request_id || run.trace_id;
    const usedCalls = st.model_calls_used != null ? st.model_calls_used : (run.model_calls_used != null ? run.model_calls_used : 0);
    const maxCalls = st.max_model_calls != null ? st.max_model_calls : (run.max_model_calls || '—');
    const repairUsed = (st.repair && st.repair.used != null) ? st.repair.used : (run.repair_used || 0);
    const usage = st.usage_totals || {};
    box.innerHTML = '<span>请求号 <code id="plv01RequestId">' + esc(reqId) + '</code>'
      + ' <button type="button" class="plv01-smallbtn" id="plv01CopyReqBtn">复制请求号</button></span>'
      + '<span>状态 <span class="plv01-tag ' + outcomeClass(run) + '">' + esc(statusLabel(run)) + '</span></span>'
      + '<span>模型 <span class="plv01-tag ' + (model.real_model_connected ? 'ok' : (model.mode === 'fixture' ? 'warn' : 'bad')) + '">' + esc(modelBadge(model)) + '</span></span>'
      + '<span>模型调用 <span class="plv01-tag ' + (Number(usedCalls) >= Number(maxCalls) ? 'warn' : 'muted') + '">' + esc(usedCalls) + ' / ' + esc(maxCalls) + ' 次（含失败/超时）</span></span>'
      + '<span>自动修复 <span class="plv01-tag muted">' + esc(repairUsed) + ' / 1 次</span></span>'
      + '<details class="wk-details"><summary>运行详情</summary><span>场景 <code>' + esc(st.scenario || run.scenario || '—') + '</code></span>'
      + '<span>用量 <span class="plv01-tag muted">prompt ' + esc(usage.prompt_tokens || 0) + ' · completion ' + esc(usage.completion_tokens || 0) + ' · total ' + esc(usage.total_tokens || 0) + ' tokens</span></span>'
      + '<span>快照 <code>' + esc(st.snapshot_ref || '') + '</code></span></details>'
      + '<button type="button" class="plv01-smallbtn" id="plv01RefreshBtn">刷新回查</button>';
    const b = $('plv01RefreshBtn'); if (b) b.onclick = () => refreshRun(run.trace_id);
    const cb = $('plv01CopyReqBtn');
    if (cb) cb.onclick = () => {
      copyText(reqId).then(() => { cb.textContent = '已复制'; setTimeout(() => { cb.textContent = '复制请求号'; }, 1500); })
        .catch(() => { cb.textContent = '请手动选择复制'; });
    };
  }
  function renderStatus(run) {
    const st = run.state || {}; const box = $('plv01Status'); box.hidden = false;
    const oc = run.outcome || st.outcome || '';
    box.innerHTML = '<div class="plv01-status-row"><span class="plv01-tag ' + outcomeClass(run) + '">' + esc(statusLabel(run)) + '</span>'
      + '<span data-dev-note class="plv01-hint">' + esc(run.status) + (oc ? ' · ' + esc(oc) : '') + '</span></div>'
      + (st.status_note ? '<div class="plv01-note">' + esc(st.status_note) + '</div>' : '')
      + '<div class="plv01-next"><b>下一步：</b>' + esc(oc === 'repaired_passed' || oc === 'passed' ? '本轮审计通过，可查看草稿及审计依据。尚未发布或执行。' : (st.next_step || '—')) + '</div>'
      + '<div data-dev-note class="plv01-note-line">停止条件：本轮人工声明场景 <code>' + esc(st.scenario || '—') + '</code>，模型调用上限 ' + esc(st.max_model_calls || '—') + ' 次（失败/超时也计入），已发 ' + esc(st.model_calls_used || 0) + ' 次；自动修复至多 1 次，复审至多 1 次；刷新/轮询/重启/回放不重新触发模型。</div>'
      + '<div data-dev-note class="plv01-note-line">本轮审计通过只代表本轮检查通过；不自动发布、启用、建单或联系供应商；旧版草稿与意见按版本保留。</div>';
  }
  function renderVersions(run) {
    const vs = (run.state && run.state.versions) || [];
    const box = $('plv01Versions');
    if (!vs.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<span class="plv01-vlabel">版本（旧稿保留，可切换回看）：</span>' + vs.map((v) => {
      const active = Number(v.version) === Number(P.selectedVersion);
      const source = v.source_version ? ' ← v' + v.source_version : '';
      return '<button type="button" class="plv01-vtab' + (active ? ' active' : '') + '" data-v="' + v.version + '">v' + v.version + ' ' + esc(versionKindLabel(v)) + source + '<span class="st"> · ' + esc(versionStatusLabel(v)) + '</span></button>';
    }).join('');
    box.querySelectorAll('.plv01-vtab').forEach((b) => b.onclick = () => { P.autoFollow = false; P.selectedVersion = Number(b.getAttribute('data-v')); P.ceKey = ''; renderRunSelection(); });
  }
  function findingHtml(f, idx) {
    const isProg = f.source === 'program';
    return '<div class="plv01-finding"><span class="src' + (isProg ? ' program' : '') + '">' + (isProg ? '程序校验/兜底发现' : '独立审计模型发现') + '</span>'
      + '<b>' + esc(f.id || '') + ' · ' + esc(f.location || '') + '</b>'
      + (f.quote ? '<div>原文：<span class="quote">' + esc(f.quote) + '</span></div>' : '')
      + (f.evidence ? '<div>证据：' + esc(f.evidence) + '</div>' : '')
      + (f.impact ? '<div>影响：' + esc(f.impact) + '</div>' : '')
      + (f.requirement ? '<div>修改要求：' + esc(f.requirement) + '</div>' : '') + '</div>';
  }
  function renderDraft(run) {
    const box = $('plv01Draft'); const v = selectedVersion();
    if (!v || !v.draft) { box.hidden = true; box.innerHTML = ''; return; }
    const d = v.draft, outer = (run.state && run.state.outer) || {};
    box.hidden = false;
    const statusCls = versionStatusClass(v);
    let html = '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:4px;">'
      + '<span class="plv01-tag">v' + v.version + ' · ' + esc(versionKindLabel(v)) + (v.source_version ? '（复制自 v' + v.source_version + '）' : '') + '</span>'
      + '<span class="plv01-tag ' + statusCls + '">' + esc(versionStatusLabel(v)) + '</span>'
      + '<span class="plv01-tag muted">合成样本 · 人工候选/评分 · 仅建议</span>'
      + (v.audit && v.audit.mode === 'fixture' ? '<span class="plv01-tag warn">审计为模拟替身（非真实模型）</span>' : '')
      + '</div>';
    if (outer.no_solution && v.status === 'passed') html += '<div class="plv01-tag warn">无解 · 需人决定</div>';
    html += '<h3>' + esc(d.title || '策略草稿') + '</h3>';
    html += '<div class="plv01-rec">' + esc(d.recommendation_sentence || '') + '</div>';
    html += '<div class="plv01-kv">'
      + '<div class="k">范围/边界</div><div>' + esc(d.scope || '') + '</div>'
      + '<div class="k">比较摘要</div><div>' + esc(d.comparison_summary || '') + '</div>'
      + '<div class="k">适用条件</div><div>' + esc(d.applicability || '') + '</div>'
      + '<div class="k">评估方式</div><div>' + esc(d.evaluation_method || '') + '</div>'
      + '<div class="k">局限与待确认</div><div>' + esc(d.limitations || '') + '</div>'
      + (d.revision_note ? '<div class="k">修订说明</div><div>' + esc(d.revision_note) + '</div>' : '')
      + '<div class="k">已执行动作</div><div>' + esc((d.actions_taken || []).length ? JSON.stringify(d.actions_taken) : '无（未发布/未启用/未建单/未联系供应商）') + '</div>'
      + '<div class="k">依据引用</div><div><code>' + esc((d.evidence_refs || []).join(', ')) + '</code></div>'
      + '</div>';
    if (v.revision_note) html += '<div class="plv01-note-line">' + esc(v.revision_note) + '</div>';
    if (v.persistence) {
      const pg = v.persistence;
      html += '<div class="plv01-note-line">PG 已留痕：<code>strategy.strategy_snapshot</code> v' + esc(pg.result_version)
        + ' · round ' + esc(pg.round) + ' · prev ' + esc(pg.previous_result_version == null ? '—' : ('v' + pg.previous_result_version))
        + ' · snapshot sha ' + esc((pg.snapshot_sha256 || '').slice(0, 16)) + '… · consensus sha ' + esc((pg.consensus_sha16 || '')) + '…（Agent 审计记录，非人工共识）</div>';
    }
    if (v.audit) {
      const a = v.audit;
      html += '<div class="plv01-note-line">审计会话 <code>' + esc(a.session_id || '') + '</code> · 上下文 <code>' + esc(a.context_id || '') + '</code> · 模型 ' + esc(a.model || '') + ' · 模式 ' + esc(a.mode || '') + ' · 结论 ' + esc(a.verdict || '') + (a.duration_ms != null ? ' · ' + esc(a.duration_ms) + 'ms' : '') + '</div>';
      if (a.error_message) html += '<div class="plv01-finding"><span class="src">审计不可用</span>' + esc(a.error_message) + '；当前草稿待人工复核，不能视为通过。</div>';
      if (a.checked_issues && a.checked_issues.length) {
        html += '<div class="plv01-note-line">逐项复核：' + a.checked_issues.map((x) => esc(x.issue_id) + ' → ' + esc(x.status)).join('；') + '</div>';
      }
    }
    const modelFindings = (v.audit && v.audit.verdict === 'fail' && v.audit.findings) ? v.audit.findings : [];
    const progFindings = v.program_findings || [];
    if (modelFindings.length || progFindings.length) {
      html += '<div class="plv01-findings"><div class="plv01-section-title">问题单（程序校验与模型发现分列）</div>';
      html += modelFindings.map((f) => findingHtml(f)).join('');
      html += progFindings.map((f) => findingHtml(f)).join('');
      html += '</div>';
    } else if (v.audit_effective_pass) {
      html += '<div class="plv01-note-line" style="color:#24634f;">独立审计与程序核对均未发现问题（仅代表本轮检查通过）。</div>';
    }
    box.innerHTML = html;
  }
  function findToolResult(run, v) {
    const trs = (run.state && run.state.tool_results) || [];
    if (!trs.length) return null;
    if (v && v.source_tool_call_id) { const f = trs.find((x) => x.call_id === v.source_tool_call_id); if (f) return f; }
    return trs[trs.length - 1];
  }
  function renderEvidence(run) {
    const st = run.state || {}; const v = selectedVersion(); const box = $('plv01Evidence');
    if (!st.frozen) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    const outer = st.outer || {};
    const tool = findToolResult(run, v);
    const acts = outer.actions || []; const mr = outer.max_regret || {};
    let toolHtml = '<table class="plv01-table"><thead><tr><th>措施（按身份）</th><th>最大后悔值</th><th>是否 ≤ 阈值</th></tr></thead><tbody>';
    acts.forEach((a) => { toolHtml += '<tr><td>' + esc(a) + '</td><td>' + esc(mr[a]) + '</td><td>' + (mr[a] != null && Number(mr[a]) <= Number(outer.threshold) + 1e-9 ? '是' : '否') + '</td></tr>'; });
    toolHtml += '</tbody></table>';
    toolHtml += '<div class="plv01-hint" style="margin-top:6px;">阈值 ' + esc(outer.threshold) + '；qualified=' + esc(JSON.stringify(outer.qualified || [])) + '；winner=' + esc(outer.winner == null ? 'null' : outer.winner) + '；并列=' + esc(JSON.stringify(outer.tie_actions || [])) + '；无解=' + esc(outer.no_solution) + '。'
      + (tool ? ' 工具调用：' + esc(tool.call_id) + '（第 ' + esc(tool.round) + ' 轮，' + esc(tool.duration_ms) + 'ms，事件 #' + esc(tool.seq) + '，算子 sha256 ' + esc((tool.operator_sha256 || '').slice(0, 12)) + '…）。' : '') + '</div>'
      + (outer.requires_human_decision ? '<div class="plv01-note-line">需人决定：' + esc(outer.requires_human_decision) + '</div>' : '');
    if (tool && tool.result && tool.result.matrix) toolHtml += '<details><summary>后悔矩阵原始返回</summary><pre class="plv01-pre">' + esc(JSON.stringify(tool.result, null, 2)) + '</pre></details>';

    const vs = st.versions || []; const idx = vs.findIndex((x) => Number(x.version) === Number(v && v.version));
    let diffHtml = '<div class="plv01-empty">首版，无上一版本对比。</div>';
    if (idx > 0) {
      const prev = vs[idx - 1], cur = vs[idx];
      const fields = ['title', 'scope', 'recommendation_sentence', 'recommendation_decision', 'comparison_summary', 'applicability', 'evaluation_method', 'limitations', 'revision_note'];
      const rows = [];
      fields.forEach((k) => {
        const a = JSON.stringify((prev.draft || {})[k] === undefined ? null : (prev.draft || {})[k]);
        const b = JSON.stringify((cur.draft || {})[k] === undefined ? null : (cur.draft || {})[k]);
        if (a !== b) rows.push('<tr><td>' + esc(k) + '</td><td><code>' + esc(a) + '</code></td><td><code>' + esc(b) + '</code></td></tr>');
      });
      diffHtml = rows.length ? '<table class="plv01-table"><thead><tr><th>字段</th><th>v' + prev.version + '</th><th>v' + cur.version + '</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>'
        : '<div class="plv01-empty">两版草稿字段完全相同。</div>';
    }

    const events = run.events || [];
    let evHtml = '';
    events.forEach((e) => {
      const d = e.detail || {}; const meta = d.meta || {};
      const isFail = e.status && e.status !== 'ok';
      evHtml += '<div class="plv01-event' + (isFail ? ' fail' : '') + '"><div class="ev-head">#' + e.seq + ' [' + esc(e.kind) + '] ' + esc(e.actor || '') + ' · ' + esc(e.action || '') + ' · ' + esc(e.status || '') + '</div>'
        + '<div class="ev-meta">' + (e.model ? '模型 ' + esc(e.model) + ' · ' : '') + (e.duration_ms != null ? esc(e.duration_ms) + 'ms · ' : '')
        + (e.total_tokens != null ? 'tokens ' + esc(e.total_tokens) + ' · ' : '') + (meta.context_id ? 'context ' + esc(meta.context_id) + ' · ' : '') + esc(e.created_at || '') + '</div>'
        + '<details><summary>查看脱敏请求/响应（keys 已脱敏）</summary><pre class="plv01-pre">' + esc(JSON.stringify(d, null, 2)) + '</pre></details></div>';
    });
    const calls = st.model_calls_summary || [];
    let callHtml = '<table class="plv01-table"><thead><tr><th>#</th><th>角色/阶段</th><th>上下文</th><th>状态</th><th>请求模型</th><th>返回模型</th><th>tokens</th><th>耗时</th></tr></thead><tbody>';
    calls.forEach((c) => { callHtml += '<tr><td>' + esc(c.call_seq) + '</td><td>' + esc(c.role) + ' / ' + esc(c.phase) + '</td><td><code>' + esc(c.context_id || '') + '</code></td><td>' + esc(c.status) + '</td><td>' + esc(c.requested_model || '') + '</td><td>' + esc(c.returned_model || '—') + '</td><td>' + esc(c.total_tokens == null ? '—' : c.total_tokens) + '</td><td>' + esc(c.duration_ms == null ? '—' : c.duration_ms + 'ms') + '</td></tr>'; });
    callHtml += '</tbody></table>';
    box.innerHTML = '<div class="plv01-section-title">过程证据（默认收起，按需展开）</div>'
      + '<details><summary>模型调用账本（已发 ' + calls.length + ' 次，上限 ' + esc(st.max_model_calls || '—') + '；含失败/超时/中断）</summary><div>' + callHtml + '</div></details>'
      + '<details><summary>工具结果与阈值/并列核对（程序）</summary><div>' + toolHtml + '</div></details>'
      + '<details><summary>版本差异（当前 v' + esc(v && v.version) + ' 对比上一版）</summary><div>' + diffHtml + '</div></details>'
      + '<details><summary>模型/工具调用时间线（' + events.length + ' 条，含请求与用量）</summary><div>' + (evHtml || '<div class="plv01-empty">暂无事件。</div>') + '</div></details>'
      + '<details><summary>冻结输入快照（' + esc((st.frozen_hash || '').slice(0, 16)) + '…）</summary><div><pre class="plv01-pre">' + esc(JSON.stringify(st.frozen || {}, null, 2)) + '</pre></div></details>';
  }
  function renderCounter(run) {
    const box = $('plv01CounterBox'); const v = selectedVersion();
    if (!v || !v.draft) { box.hidden = true; box.innerHTML = ''; return; }
    const busy = ['queued', 'queued_followup', 'running'].includes(run.status) || P.ceBusy;
    const baseV = v.version;
    // 保留用户正在编辑的文本（若同一基础版本）
    let cur = (P.ceDraftBase === baseV && P.ceDraftText != null) ? P.ceDraftText : (v.draft.recommendation_sentence || '');
    box.hidden = false;
    box.innerHTML = '<h3>隔离验证区 · 人工反例（复制当前 v' + baseV + ' 草稿）</h3>'
      + '<div class="plv01-hint">只复制所选版本草稿，仅允许修改“建议”陈述；其余计算依据、候选、评分、阈值与原字段一律不改；原稿保留；审计上下文不接收“反例”标签或预设答案。</div>'
      + '<textarea id="plv01CeText" class="plv01-textarea" rows="2" placeholder="例如改为：建议维持观察。">' + esc(cur) + '</textarea>'
      + '<div class="plv01-controls"><button type="button" class="p39-submit" id="plv01CeBtn"' + (busy ? ' disabled' : '') + '>复制并提交复核</button>'
      + '<span class="plv01-hint">提交后：独立审计 → 若退回，原主 Agent 重新调用工具并至多自动修复一次 → 新审计会话逐项复核；仍失败交人。</span><span id="plv01CeMsg" class="plv01-msg"></span></div>';
    P.ceDraftBase = baseV; P.ceDraftText = cur;
    const ta = $('plv01CeText'); if (ta) ta.oninput = () => { P.ceDraftText = ta.value; };
    const btn = $('plv01CeBtn'); if (btn) btn.onclick = submitCounterexample;
  }
  function renderRunSelection() {
    if (!P.run) return;
    renderVersions(P.run); renderDraft(P.run); renderEvidence(P.run); renderCounter(P.run);
  }
  function renderRun() {
    const run = P.run;
    if (!run) {
      $('plv01RunMeta').hidden = true; $('plv01Status').hidden = true; $('plv01Versions').hidden = true;
      $('plv01Draft').hidden = true; $('plv01Evidence').hidden = true; $('plv01CounterBox').hidden = true;
      return;
    }
    if (P.formTrace !== run.trace_id) {
      P.formTrace = run.trace_id;
      if (run.state && run.state.goal != null) $('plv01Goal').value = run.state.goal;
      if (run.state && run.state.threshold != null) { $('plv01Threshold').value = run.state.threshold; P.thresholdTouched = true; }
    }
    const vs = (run.state && run.state.versions) || [];
    if (!vs.length) P.selectedVersion = null;
    else if (P.autoFollow && run.state && run.state.active_version) P.selectedVersion = run.state.active_version;
    else if (!getVersion(run, P.selectedVersion)) P.selectedVersion = (run.state && run.state.active_version) || vs[vs.length - 1].version;
    renderRunMeta(run); renderStatus(run); renderRunSelection();
  }
  async function refreshRun(trace) {
    const t = trace || (P.run && P.run.trace_id) || new URLSearchParams(location.search).get('trace_id');
    if (!t) return;
    try {
      const r = await apiGet('/runs/' + encodeURIComponent(t));
      P.run = r; history.replaceState(null, '', setQuery({ trace_id: t, policy_v01: '1' })); renderRun();
    } catch (e) {
      const msg = $('plv01FormMsg'); msg.className = 'plv01-msg err'; msg.textContent = '回查失败：' + e.message;
    }
  }
  function setQuery(updates) {
    const u = new URL(location.href);
    Object.entries(updates).forEach(([k, v]) => { if (v == null || v === '') u.searchParams.delete(k); else u.searchParams.set(k, v); });
    return u.pathname + '?' + u.searchParams.toString() + u.hash;
  }
  async function waitRun(trace) {
    const token = ++P.pollToken;
    while (token === P.pollToken) {
      try {
        const r = await apiGet('/runs/' + encodeURIComponent(trace));
        if (token !== P.pollToken) return;
        P.run = r; renderRun();
        if (!['queued', 'queued_followup', 'running'].includes(r.status)) break;
      } catch (e) {
        const m = $('plv01FormMsg'); m.className = 'plv01-msg err'; m.textContent = '轮询失败：' + e.message;
        break;
      }
      await sleep(450);
    }
    $('plv01RunBtn').disabled = false; P.submitting = false;
  }
  async function startRun() {
    if (P.submitting) return;
    const goal = ($('plv01Goal').value || '').trim();
    const msg = $('plv01FormMsg');
    if (!goal) { msg.className = 'plv01-msg err'; msg.textContent = '请先输入目标。'; return; }
    const thrRaw = $('plv01Threshold').value;
    const thr = Number(thrRaw);
    if (thrRaw === '' || !Number.isFinite(thr) || thr < 0) { msg.className = 'plv01-msg err'; msg.textContent = '阈值必须是非负数字。'; return; }
    const scenario = ($('plv01Scenario') && $('plv01Scenario').value) || 'normal_generation';
    const maxRaw = $('plv01MaxCalls') ? $('plv01MaxCalls').value : '';
    const maxModelCalls = Number(maxRaw);
    if (maxRaw === '' || !Number.isInteger(maxModelCalls) || maxModelCalls < 3 || maxModelCalls > 10) { msg.className = 'plv01-msg err'; msg.textContent = '单轮模型调用上限必须是 3–10 的整数（含失败/超时）。'; return; }
    const body = { goal: goal, threshold: thr, scenario: scenario, max_model_calls: maxModelCalls,
      idempotency_key: 'web-' + (crypto.randomUUID ? crypto.randomUUID() : (Date.now() + '-' + Math.random())) };
    if ($('plv01Swap').checked && P.sample && P.sample.comparison && P.sample.comparison.actions) body.action_order = P.sample.comparison.actions.slice().reverse();
    P.submitting = true; $('plv01RunBtn').disabled = true; msg.className = 'plv01-msg'; msg.textContent = '已提交（场景 ' + scenario + '，模型调用上限 ' + maxModelCalls + ' 次，含失败/超时），等待 worker 认领…';
    try {
      const res = await apiPost('/runs', body);
      P.selectedVersion = null; P.autoFollow = true; P.ceDraftText = null; P.ceDraftBase = null; P.ceKey = '';
      localStorage.setItem('plv01_last_trace', res.trace_id);
      history.replaceState(null, '', setQuery({ trace_id: res.trace_id, policy_v01: '1' }));
      msg.textContent = '已受理：' + res.trace_id + '，正在生成/审计…';
      await waitRun(res.trace_id);
      msg.className = 'plv01-msg';
      msg.textContent = '已完成：' + res.trace_id + '；可切换版本回看，或展开过程证据。';
    } catch (e) {
      msg.className = 'plv01-msg err'; msg.textContent = '提交失败：' + e.message;
      $('plv01RunBtn').disabled = false; P.submitting = false;
    }
  }
  async function submitCounterexample() {
    if (P.ceBusy || !P.run) return;
    const ta = $('plv01CeText'); const sentence = (ta.value || '').trim(); const msg = $('plv01CeMsg');
    if (!sentence) { msg.className = 'plv01-msg err'; msg.textContent = '建议陈述不能为空。'; return; }
    const baseV = Number(ta.closest('#plv01CounterBox').querySelector('h3').textContent.match(/v(\d+)/)[1]);
    if (!P.ceKey) P.ceKey = 'ce-web-' + (crypto.randomUUID ? crypto.randomUUID() : (Date.now() + '-' + Math.random()));
    P.ceBusy = true; $('plv01CeBtn').disabled = true; msg.className = 'plv01-msg'; msg.textContent = '已提交复制稿，等待独立审计…';
    try {
      const res = await apiPost('/runs/' + encodeURIComponent(P.run.trace_id) + '/counterexample', { base_version: baseV, recommendation_sentence: sentence, idempotency_key: P.ceKey });
      P.ceKey = ''; P.ceDraftText = null; P.ceDraftBase = null; P.selectedVersion = res.version;
      msg.textContent = '已生成 v' + res.version + ' 复制稿，审计会话另起…';
      await waitRun(P.run.trace_id);
      P.ceBusy = false;
      renderRun();
      const cm = $('plv01CeMsg');
      if (cm) { cm.className = 'plv01-msg'; cm.textContent = '已完成复核；可切换版本查看退回与修复差异。'; }
    } catch (e) {
      msg.className = 'plv01-msg err'; msg.textContent = '提交失败：' + e.message;
      P.ceBusy = false; $('plv01CeBtn').disabled = false;
    }
  }
  function resetRun() {
    P.pollToken++; P.run = null; P.selectedVersion = null; P.formTrace = null; P.autoFollow = true; P.ceDraftText = null; P.ceDraftBase = null; P.ceKey = '';
    localStorage.removeItem('plv01_last_trace');
    history.replaceState(null, '', setQuery({ trace_id: null }));
    renderRun(); $('plv01FormMsg').textContent = ''; $('plv01Goal').focus();
  }
  function openPanel() {
    const wv = $('workView');
    if (wv && !wv.classList.contains('entering')) {
      try { if (typeof enterWork === 'function') enterWork(); else wv.classList.add('entering'); } catch (_) { wv.classList.add('entering'); }
    }
    setTimeout(() => { const p = $('policyV01'); if (p) { p.classList.add('open'); p.scrollTop = 0; document.body.classList.add('plv01-open'); } }, 160);
  }
  function closePanel() { const p = $('policyV01'); if (p) p.classList.remove('open'); document.body.classList.remove('plv01-open'); }
  function wire() {
    $('plv01OpenBtn').onclick = openPanel;
    $('plv01CloseBtn').onclick = closePanel;
    $('plv01FillGoal').onclick = () => { $('plv01Goal').value = 'ZERO 18 双十一备料：W40–W43 启动、W42–W45 入库，W45 末备齐 200 台，周产能上限 150 台/周（额外 50 台/周）'; $('plv01Goal').focus(); };
    $('plv01RunBtn').onclick = startRun;
    $('plv01ResetBtn').onclick = resetRun;
    $('plv01Threshold').oninput = () => { P.thresholdTouched = true; };
    if (!P.sample || !P.sample.comparison) { /* sample is loaded async; fill button can override later */ }
    const u = new URLSearchParams(location.search);
    if (u.get('trace_id')) {
      P.selectedVersion = null;
      refreshRun(u.get('trace_id'));
      const p = $('policyV01'); if (p) { p.classList.add('open'); document.body.classList.add('plv01-open'); }
      const wv = $('workView'); if (wv && !wv.classList.contains('entering')) { try { if (typeof enterWork === 'function') enterWork(); else wv.classList.add('entering'); } catch (_) { wv.classList.add('entering'); } }
    } else if (u.get('policy_v01') === '1') {
      openPanel();
    }
  }
  function init() {
    if (!$('policyV01')) return;
    wire();
    loadStatusAndSample().then(() => {
      // 刷新时如果没有 URL trace_id 但本机有上次打开记录，不自动加载（避免覆盖新一轮手测）；用户可点顶部按钮后刷新回查
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();