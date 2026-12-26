/* 统一能力中心 · v1.2 · 调用记录页「真实调用追溯」区块（只读，隔离 UCC + 本机只读测试提供方）
 *
 * 边界（必须如实）：
 *  - 本区块只在「调用记录」页渲染，数据来自本机回环桥接（/bridge/*），桥接只读调用隔离 UCC 的真实接口；
 *    隔离 UCC 与只读测试提供方都由 启停/start.ps1 在 %TEMP%\ucc-trace-v1.2\<runId>\ 里单独起，不碰正式服务/正式库。
 *  - UCC 只「解析」不「代执行」：实际 HTTP 由调用方按 binding_ref 直连只读测试提供方；因此「实际调用」= resolve 决策 + 调用方尝试 + 真实回执。
 *  - 缺真实回执（被拒绝、未派发、传输失败）一律显示「未取得」，不伪造；拒绝不签发 decision_id。
 *  - 「准入记录」（UCC 版本状态 + 审计事件，按 capability_id+version 关联）回答「这个版本能不能用」，不是某一次调用。
 *  - 不登记、不展示任何模型调用（策略/模型调用由 01 在其入口登记）；本模块不代登记、不伪造。
 *  - file:// 离线打开时不发任何请求，只在用户点击「连接真实追溯」后才访问本机回环桥接。
 */
(function () {
  'use strict';
  const U = window.UCCP;
  const ui = U.ui;
  const esc = U.esc;
  const A = U.actions;
  const LS_KEY = 'uccp.v1.bridge';

  const RT = {
    conn: 'idle',          // idle | offline | loading | ok | down | neterr
    error: null, detail: null,
    health: null, data: null, stats: null,
    q: '', sel: null, replay: null, live: null,
    base: null, autoTried: false, lastAt: null
  };
  U.realTrace = RT;

  /* ---------- 基础 ---------- */
  function defaultBase() {
    if (window.location && window.location.origin && window.location.origin !== 'null' && location.origin !== 'file:' && location.origin !== 'file://') return window.location.origin + '/bridge';
    return '/bridge';
  }
  function baseUrl() {
    if (RT.base) return RT.base.replace(/\/+$/, '');
    try { const s = window.localStorage.getItem(LS_KEY); if (s) return s.replace(/\/+$/, ''); } catch (e) { /* ignore */ }
    return defaultBase();
  }
  function getJson(url, opts) {
    return new Promise(function (resolve) {
      let done = false;
      const timer = setTimeout(function () { if (!done) { done = true; resolve({ status: 0, json: null, neterr: '请求超时' }); } }, 15000);
      let p;
      try { p = fetch(url, Object.assign({ cache: 'no-store' }, opts || {})); }
      catch (e) { clearTimeout(timer); resolve({ status: 0, json: null, neterr: String(e && e.message || e) }); return; }
      p.then(function (r) {
        return r.text().then(function (t) {
          let j = null; try { j = JSON.parse(t); } catch (e) { /* 非 JSON */ }
          return { status: r.status, httpOk: r.ok, json: j };
        });
      }).then(function (res) {
        if (done) return; done = true; clearTimeout(timer); resolve(res);
      }).catch(function (e) {
        if (done) return; done = true; clearTimeout(timer);
        resolve({ status: 0, json: null, neterr: String(e && e.message || e) });
      });
    });
  }
  function items() { return (RT.data && RT.data.items) || []; }
  function item(id) { return items().filter(function (x) { return x.id === id; })[0] || null; }
  function filtered() {
    const q = (RT.q || '').trim().toLowerCase();
    if (!q) return items();
    return items().filter(function (it) {
      const parts = [it.id, it.traceId, it.capabilityId, it.capabilityName, it.version, it.providerId, it.bindingRef, it.label, it.result,
        it.consumer && it.consumer.module, it.consumer && it.consumer.assetId, it.consumer && it.consumer.assetVersion,
        it.consumer && it.consumer.nodeId, it.consumer && it.consumer.consumerId, it.receipt && it.receipt.requestId];
      (it.attempts || []).forEach(function (a) {
        parts.push(a.decisionId, a.reasonCode, a.reason, a.kind, a.receipt && a.receipt.requestId,
          a.decision && a.decision.decision, a.http && a.http.status);
      });
      return parts.filter(Boolean).join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function isHttp() { return window.location && window.location.protocol === 'http:'; }

  /* ---------- 徽标 ---------- */
  function resBadge(result) {
    const map = { success: ['b-green', '成功'], blocked: ['b-red', '被阻断'], failed: ['b-red', '失败'], unknown: ['b-amber', '结果未知'] };
    const m = map[result] || ['b-gray', result || '—'];
    return '<span class="badge ' + m[0] + '">' + esc(m[1]) + '</span>';
  }
  function stateBadge(state) {
    const map = { draft: ['b-gray', '草稿'], validated: ['b-blue', '已验证（未提交审核）'], pending_approval: ['b-amber', '待审核'], published: ['b-green', '已发布'], deprecated: ['b-gray', '已弃用（deprecated）'], disabled: ['b-red', '已停用（disabled）'], superseded: ['b-blue', '已替代'] };
    const m = map[state] || ['b-gray', state || '—'];
    return '<span class="badge ' + m[0] + '">' + esc(m[1]) + '</span>';
  }
  function atkBadge(result) {
    const map = { success: ['b-green', '成功'], blocked: ['b-red', '被阻断'], failed: ['b-red', '失败'], unknown: ['b-amber', '结果未知'] };
    const m = map[result] || ['b-gray', result || '—'];
    return '<span class="badge ' + m[0] + '">' + esc(m[1]) + '</span>';
  }
  function connBadge() {
    if (RT.conn === 'ok') return '<span class="badge b-green" id="rt-conn-badge">已连接 · 本次查询于 ' + esc(U.fmtTime(RT.lastAt)) + '</span>';
    if (RT.conn === 'loading') return '<span class="badge b-blue" id="rt-conn-badge">查询中…</span>';
    if (RT.conn === 'down') return '<span class="badge b-red" id="rt-conn-badge">隔离 UCC 不可达</span>';
    if (RT.conn === 'neterr') return '<span class="badge b-red" id="rt-conn-badge">桥接未连接</span>';
    if (RT.conn === 'offline') return '<span class="badge b-gray" id="rt-conn-badge">离线打开 · 未连接</span>';
    return '<span class="badge b-gray" id="rt-conn-badge">未连接</span>';
  }
  function receiptCell(it) {
    if (it.receipt && it.receipt.requestId) {
      return '<span class="mono">' + esc(it.receipt.requestId) + '</span>' + (it.receipt.inProviderLog === false ? ' <span class="badge b-amber">提供方日志未见</span>' : '');
    }
    return '<span class="badge b-red">未取得</span>';
  }
  function decisionCell(it) {
    const last = (it.attempts || [])[(it.attempts || []).length - 1];
    const d = last && last.decision;
    if (!d) return '<span class="badge b-gray">无决策响应</span>';
    if (d.decision === 'allow') return '<span class="badge b-green">allow · ' + esc(d.reason_code || 'OK') + '</span>';
    return '<span class="badge b-red">deny · ' + esc(d.reason_code || '—') + '</span>';
  }

  /* ---------- 区块 HTML ---------- */
  function healthStrip() {
    const h = RT.health;
    let s = '<div class="row tight" style="margin-top:6px">';
    if (h && h.ucc) {
      s += '<span class="badge ' + (h.ucc.reachable ? 'b-green' : 'b-red') + '">隔离 UCC ' + (h.ucc.reachable ? '可达' : '不可达') + ' · ' + esc(h.ucc.base) + ' · v' + esc(h.ucc.version || '—') + '</span>';
    }
    if (h && h.provider) {
      s += '<span class="badge ' + (h.provider.reachable ? 'b-green' : 'b-amber') + '">只读测试提供方 ' + (h.provider.reachable ? '可达' : '不可达') + ' · 请求日志 ' + esc(h.provider.logLines) + ' 行</span>';
    }
    if (h && h.auditChain) {
      const b = h.auditChain.body;
      if (b) s += '<span class="badge ' + (b.valid ? 'b-green' : 'b-red') + '">UCC 审计链自检 ' + (b.valid ? '通过' : '异常') + ' · ' + esc(b.count) + ' 条</span>';
    }
    if (RT.data) s += '<span class="badge b-blue">真实操作 ' + esc(items().length) + ' 条 · 台账共 ' + esc(RT.data.total) + ' 条</span>';
    s += '</div>';
    return s;
  }
  function listHtml() {
    if (RT.conn === 'loading') return '<div class="empty">正在向本机回环桥接查询隔离 UCC 的真实记录…</div>';
    if (RT.conn !== 'ok') return '';
    if (!items().length) return '<div class="empty">查询成功，但本次隔离运行的真实调用台账为空（不显示模拟数据代替）。</div>';
    const list = filtered();
    if (!list.length) return '<div class="empty">没有匹配「' + esc(RT.q) + '」的记录。可按操作号 / 决策号 / 能力标识 / 版本 / 提供方 / 回执号过滤。</div>';
    return '<div class="table-wrap"><table class="table" id="rt-table"><thead><tr><th>时间</th><th>操作号</th><th>能力及版本</th><th>提供方 · 绑定地址（实例）</th><th>决策</th><th>尝试</th><th>结果</th><th>真实回执</th></tr></thead><tbody>' +
      list.map(function (it) {
        const att = it.attempts || [];
        return '<tr class="clickable" data-act="rt-open" data-id="' + esc(it.id) + '">' +
          '<td>' + esc(U.fmtTime(it.at)) + '</td>' +
          '<td><span class="mono">' + esc(it.id) + '</span><br><span class="small muted">' + esc(it.label || '') + '</span></td>' +
          '<td>' + esc(it.capabilityName || '') + '<br><span class="mono small">' + esc(it.capabilityId) + '@' + esc(it.version) + '</span></td>' +
          '<td><span class="mono small">' + esc(it.providerId) + '</span><br><span class="mono small muted">' + esc(it.bindingRef) + '</span></td>' +
          '<td>' + decisionCell(it) + '</td>' +
          '<td>' + att.length + ' 次' + (it.failedAttempts ? ' <span class="badge b-amber">含失败</span>' : '') + '</td>' +
          '<td>' + resBadge(it.result) + '</td>' +
          '<td>' + receiptCell(it) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function sectionHtml() {
    let h = '<div id="rt-section" style="margin-bottom:14px">';
    h += '<div class="section-title">真实调用追溯 · 隔离 UCC（只读）</div>';
    h += '<div class="row">' + '<span class="badge b-amber">真实记录 · 隔离环境</span>' + connBadge() +
      '<span class="spacer" style="flex:1"></span>' +
      '<button class="btn small primary" data-act="rt-refresh">查询 / 刷新真实审计</button></div>';
    if (RT.conn === 'idle' || RT.conn === 'offline') {
      h += '<div class="note" id="rt-hint" data-dev-note>当前以 <b>file://</b> 离线打开：页面不会自动发请求（离线走查不依赖任何服务）。' +
        '要查看本次隔离演练产生的真实调用追溯，先在本机运行 <span class="mono">启停/start.ps1</span>，再点「连接真实追溯」（同源回环桥接 <span class="mono">' + esc(baseUrl()) + '</span>）。</div>';
    }
    if (RT.conn === 'loading') h += '<div class="note" data-dev-note>正在查询隔离 UCC…（只读：/v1/audit-events · /v1/audit-events/verify · /v1/capabilities/…/versions/… · /v1/resolutions/…/verify）</div>';
    if (RT.conn === 'down' || RT.conn === 'neterr') {
      h += '<div class="note err" id="rt-error"><b>' + esc(RT.error || '本次真实审计未取得') + '</b>' +
        (RT.detail ? '<br><span class="small">' + esc(RT.detail) + '</span>' : '') +
        '<br><span class="small">本次查询失败后列表已清空：不显示旧值或模拟数据冒充当前结果。</span></div>';
    }
    if (RT.conn === 'ok') {
      h += healthStrip();
      if (RT.data && RT.data.errors && RT.data.errors.length) {
        h += '<div class="note warn" style="margin-top:6px">部分实时查询有错误：' + esc(RT.data.errors.join('；')) + '</div>';
      }
      h += '<div class="filters" style="margin-top:8px">' +
        '<label class="field" style="min-width:280px"><span>按关联标识过滤（操作号 / 决策号 / 能力标识 / 版本 / 提供方 / 回执号）</span>' +
        '<input class="input" id="rt-q" data-oninput="rt-q" value="' + esc(RT.q) + '" placeholder="例如 dec_… / cap_… / req_… / 弃用-blocked"></label>' +
        '<span class="small muted" id="rt-count" style="align-self:flex-end;padding-bottom:6px">显示 ' + filtered().length + ' / ' + items().length + ' 条</span></div>';
    }
    if (RT.conn !== 'ok' || !isHttp()) {
      h += '<div class="row" style="margin-top:8px"><label class="field" style="min-width:320px"><span data-dev-note>本机回环桥接地址</span>' +
        '<input class="input mono" id="rt-base" value="' + esc(baseUrl()) + '" placeholder="/bridge"></label>' +
        '<button class="btn small" data-act="rt-connect" style="align-self:flex-end;margin-bottom:1px">连接真实追溯</button></div>';
    }
    h += '<div id="rt-list-wrap" style="margin-top:8px">' + listHtml() + '</div>';
    h += '<div class="note small" data-dev-note style="margin-top:8px">来源：隔离 UCC（只读基线 ucc-v1.0.1）解析决定 + 调用方按 <span class="mono">binding_ref</span> 对<b>本机只读测试提供方</b>发起的真实 GET；' +
      'UCC 只解析不代执行。<b>不含任何模型调用</b>（策略/模型调用由 01 在其入口登记，本模块不代登记）。点任意一行看「准入记录 vs 实际调用」。</div>';
    h += '</div>';
    return h;
  }

  /* ---------- 查询 ---------- */
  function refreshUI(opts) {
    opts = opts || {};
    if (ui.V.menu === 'calls' && !opts.onlyList) ui.render({ keepScroll: true });
    else if (ui.V.menu === 'calls') repaintList();
    if (RT.sel && ui.D) paintDrawer();
  }
  function repaintList() {
    const w = document.getElementById('rt-list-wrap');
    if (w) w.innerHTML = listHtml();
    const c = document.getElementById('rt-count');
    if (c) c.textContent = '显示 ' + filtered().length + ' / ' + items().length + ' 条';
  }
  RT.load = function () {
    if (RT.conn === 'loading') return Promise.resolve();
    RT.conn = 'loading'; RT.error = null; RT.detail = null; RT.replay = null; RT.live = null;
    refreshUI();
    const base = baseUrl();
    /* 先 health（会向只读测试提供方发一次 GET /health，只读健康探测）与 trace，再读桥接本地计数器：
       这样 RT.stats 的日志行数包含本次 health 探测，回放后核验才有可比基线。 */
    return Promise.all([
      getJson(base + '/health'),
      getJson(base + '/trace')
    ]).then(function (rs) {
      const hres = rs[0], tres = rs[1];
      RT.lastAt = new Date().toISOString();
      if (tres.status === 0) {
        RT.conn = 'neterr'; RT.data = null; RT.health = null; RT.stats = null;
        RT.error = '桥接未连接：本次真实审计未取得';
        RT.detail = '请求 ' + base + ' 失败（' + (tres.neterr || '网络错误') + '）。请确认已运行 启停/start.ps1（同源回环桥接）。';
      } else if (tres.json && tres.json.ok === false) {
        RT.conn = 'down'; RT.data = null; RT.health = null; RT.stats = null;
        RT.error = tres.json.error || '隔离 UCC 不可达：本次真实审计未取得';
        RT.detail = tres.json.detail || ('HTTP ' + tres.status);
      } else if (!tres.json || !tres.json.ok) {
        RT.conn = 'neterr'; RT.data = null; RT.health = null; RT.stats = null;
        RT.error = '桥接返回异常：本次真实审计未取得';
        RT.detail = 'HTTP ' + tres.status;
      } else {
        RT.conn = 'ok';
        RT.data = tres.json;
        RT.health = (hres.json && hres.json.ok) ? hres.json : null;
      }
      if (RT.conn !== 'ok') return null;
      return getJson(base + '/stats').then(function (sres) { RT.stats = (sres.json && sres.json.ok) ? sres.json : null; });
    }).then(function () { refreshUI(); });
  };

  /* ---------- 抽屉：真实调用详情 ---------- */
  function brief(obj, n) {
    let s = '';
    try { s = JSON.stringify(obj); } catch (e) { s = String(obj); }
    if (!s) return '';
    return s.length > (n || 160) ? s.slice(0, n || 160) + '…' : s;
  }
  function diffBrief(e) {
    const d = e.diff || {};
    switch (e.action) {
      case 'capability.probed': return '探测 ' + (d.result || '—') + ' · http ' + (d.http_status === null || d.http_status === undefined ? '—' : d.http_status) + ' · ' + (d.latency_ms !== undefined ? d.latency_ms + ' ms' : '—');
      case 'capability.validated': return '校验 valid=' + d.valid + ' · 错误 ' + ((d.errors || []).length) + ' 条';
      case 'capability.validation_failed': return '校验失败 · 错误 ' + ((d.errors || []).length) + ' 条';
      case 'capability.created': return '创建草稿 · ' + (d.type || '') + '/' + (d.effect || '') + ' · 契约摘要 ' + String(d.contract_digest || '').slice(0, 12) + '…';
      case 'capability.published':
      case 'capability.disabled':
      case 'capability.deprecated':
      case 'capability.review_submitted':
      case 'capability.review_rejected': return (d.from_state || '—') + ' → ' + (d.to_state || '—') + ' · revision ' + (d.revision === undefined ? '—' : d.revision) + (d.revocation_seq ? ' · 撤销序号 ' + d.revocation_seq : '');
      case 'references.synced': return 'sync_seq ' + d.sync_seq + ' · 引用 ' + d.count + ' 条 · 新增 ' + brief(d.added, 80);
      default: return brief(d, 120);
    }
  }
  function auditTable(ev) {
    const list = (ev && ev.items) || [];
    if (!ev || !ev.ok) return '<div class="note err">真实审计事件未取得：' + esc(ev && ev.error ? brief(ev.error, 160) : '（查询失败）') + '</div>';
    if (!list.length) return '<div class="empty small">该能力版本没有审计事件</div>';
    return '<div class="table-wrap"><table class="table" id="rt-audit-table"><thead><tr><th>序号</th><th>时间</th><th>动作</th><th>操作者</th><th>摘要</th></tr></thead><tbody>' +
      list.map(function (e) {
        const actor = (e.actor && (e.actor.principal_id + ' / ' + ((e.actor.roles || []).join('+'))) ) || '—';
        return '<tr><td>' + esc(e.seq) + '</td><td>' + esc(U.fmtTime(e.occurred_at || e.at)) + '</td><td class="mono small">' + esc(e.action) + '</td>' +
          '<td class="small">' + esc(actor) + '</td><td class="small">' + esc(diffBrief(e)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function admissionHtml(it) {
    const live = (RT.live && RT.live.opId === it.id) ? RT.live : null;
    let h = '';
    if (live && live.error) {
      h += '<div class="note err">按标识重新实查失败：' + esc(live.error) + '（本次未取得，不显示旧值代替）</div>';
    }
    const src = live ? live : (it.live || {});
    const ver = src.version;
    const ev = src.auditEvents;
    h += '<div class="card tight" id="rt-admission">';
    h += '<div class="small muted">实时来源：只读查询隔离 UCC · ' + esc(src.queriedAt ? U.fmtTime(src.queriedAt) : (RT.lastAt || '')) + (live ? '（按标识重新实查）' : '（本次加载时查询）') + '</div>';
    if (!ver) {
      h += '<div class="note err" style="margin-top:6px">版本记录未取得（隔离 UCC 未返回）</div>';
    } else if (!ver.ok || !ver.body) {
      h += '<div class="note err" style="margin-top:6px">版本记录未取得：HTTP ' + esc(ver.httpStatus) + ' ' + esc(brief(ver.error, 140)) + '</div>';
    } else {
      const b = ver.body, v = b.validation || {};
      h += '<div class="row tight" style="margin-top:6px">' + stateBadge(b.state) + '<span class="badge b-gray">revision ' + esc(b.revision) + '</span>' +
        '<span class="badge b-gray">只读能力 · effect=' + esc((b.definition && b.definition.effect) || '—') + '</span>' +
        '<span class="small muted">发布 ' + esc(U.fmtTime(b.published_at)) + (b.disabled_at ? ' · 停用 ' + esc(U.fmtTime(b.disabled_at)) : '') + '</span></div>';
      h += '<div class="kv" style="margin-top:6px">' +
        '<dt>能力版本</dt><dd>' + esc(b.capability_id) + '@' + esc(b.version) + ' · ' + esc((b.definition && b.definition.name) || '') + '</dd>' +
        '<dt>契约摘要</dt><dd class="mono small">' + esc(b.contract_digest) + '</dd>' +
        '<dt>准入校验</dt><dd>' + esc(v.validation_state || '—') +
        ' · 结构校验 ' + esc((v.structural || {}).status || '—') + (v.structural && v.structural.observed_at ? '（' + esc(U.fmtTime(v.structural.observed_at)) + '）' : '') +
        ' · 只读探测 ' + esc((v.readonly_probe || {}).status || '—') + (v.readonly_probe && v.readonly_probe.observed_at ? '（' + esc(U.fmtTime(v.readonly_probe.observed_at)) + '）' : '') +
        (v.readonly_probe && v.readonly_probe.expires_at ? ' · 探测有效期至 ' + esc(U.fmtTime(v.readonly_probe.expires_at)) : '') + '</dd>' +
        '<dt>连通状态</dt><dd>' + esc(v.connectivity || '—') + (v.readonly_probe && v.readonly_probe.failure_reason ? ' · 最近失败：' + esc(v.readonly_probe.failure_reason) : '') + '</dd>' +
        '</div>';
    }
    h += '<div class="small muted" style="margin-top:8px">审计事件（按 capability_id + version 关联：GET /v1/audit-events?object_type=capability&amp;object_id=' + esc(it.capabilityId) + '&amp;object_version=' + esc(it.version) + '）</div>';
    h += auditTable(ev);
    h += '<div class="row" style="margin-top:8px"><button class="btn small" data-act="rt-live" data-id="' + esc(it.id) + '">按标识重新实查（版本 / 审计 / 决议复验）</button>' +
      '<span class="small muted">仅只读查询；不签发、不写入。</span></div>';
    h += '</div>';
    return h;
  }
  function verifyNowHtml(a) {
    const lv = a.liveVerify;
    if (!lv) return '';
    if (!lv.ok || !lv.body) return '<div class="small">决议当前复验：<span class="badge b-amber">未取得</span> <span class="small muted">HTTP ' + esc(lv.httpStatus) + '</span></div>';
    const b = lv.body;
    return '<div class="small">决议当前复验：' + (b.valid ? '<span class="badge b-green">仍有效 · ' + esc(b.reason_code || 'OK') + '</span>' : '<span class="badge b-red">已不可用 · ' + esc(b.reason_code || '—') + '</span>') +
      ' <span class="small muted">' + esc(b.reason || '') + ' · 复验于 ' + esc(U.fmtTime(b.checked_at || '')) + '（这是查询时刻的结果：决定有 TTL，且受之后停用/撤销影响，与调用当时是否成功无关）</span></div>';
  }
  function attemptCard(it, a) {
    const cls = a.result === 'success' ? 'ok' : (a.result === 'blocked' || a.result === 'failed' ? 'bad' : 'warn');
    const d = a.decision || {};
    let h = '<div class="attempt ' + cls + '" data-attempt="' + esc(a.n) + '">';
    h += '<div class="row tight"><span class="badge b-gray">attempt ' + esc(a.n) + '</span>' + atkBadge(a.result) +
      (a.dispatched ? '<span class="badge b-blue">已派发真实 HTTP</span>' : '<span class="badge b-red">未派发</span>') +
      (a.httpStatus ? '<span class="badge b-gray">HTTP ' + esc(a.httpStatus) + '</span>' : '') +
      (a.reasonCode ? '<span class="badge ' + (a.reasonCode === 'OK' ? 'b-green' : 'b-red') + '">' + esc(a.reasonCode) + '</span>' : '') +
      '<span class="small muted">' + esc(U.fmtTime(a.at)) + ' · ' + esc(a.kind || '') + '</span></div>';
    /* 1) 解析决定 resolve */
    h += '<div class="small" style="margin-top:6px"><b>resolve</b>：' +
      (a.decisionHttpStatus && a.decisionHttpStatus !== 200 ? 'HTTP ' + esc(a.decisionHttpStatus) + ' ' : '') +
      (d.decision === 'allow'
        ? '<span class="badge b-green">allow</span> ' + esc(d.reason_code || 'OK') + ' ' + esc(d.reason || '') + ' · <span class="mono">决定号 ' + esc(a.decisionId || d.decision_id || '—') + '</span>' + (d.expires_at ? ' · 有效至 ' + esc(U.fmtTime(d.expires_at)) : '')
        : (d.decision === 'deny'
          ? '<span class="badge b-red">deny</span> ' + esc(d.reason_code || '—') + ' ' + esc(d.reason || '') + ' · <span class="muted">拒绝不签发 decision_id（无决定号）</span>'
          : '无决策响应')) + '</div>';
    /* 2) 当时复验 verify */
    if (a.verify) {
      if (a.verify.valid === true) h += '<div class="small"><b>verify（当时）</b>：<span class="badge b-green">有效 · ' + esc(a.verify.reason_code || 'OK') + '</span> ' + esc(a.verify.reason || '') + ' · ' + esc(U.fmtTime(a.verify.checked_at || '')) + '</div>';
      else if (a.verify.valid === false) h += '<div class="small"><b>verify（当时）</b>：<span class="badge b-red">无效 · ' + esc(a.verify.reason_code || '—') + '</span> ' + esc(a.verify.reason || '') + '</div>';
      else h += '<div class="small"><b>verify（当时）</b>：未取得 ' + esc(brief(a.verify, 120)) + '</div>';
    }
    /* 3) 探测（重试时重新探测） */
    if (a.probe) {
      h += '<div class="small"><b>只读探测</b>：' + (a.probe.status === 'success' ? '<span class="badge b-green">成功</span>' : '<span class="badge b-red">失败</span>') +
        ' · http ' + esc(a.probe.http_status === null || a.probe.http_status === undefined ? '—' : a.probe.http_status) + (a.probe.connectivity ? ' · 连通性 ' + esc(a.probe.connectivity) : '') +
        (a.probe.failure_reason ? ' · ' + esc(a.probe.failure_reason) : '') + (a.probe.evidence_id ? ' · 证据 <span class="mono">' + esc(a.probe.evidence_id) + '</span>' : '') + '</div>';
    }
    /* 4) 实际 HTTP（仅派发时） */
    if (a.http && a.http.dispatched) {
      h += '<div class="small"><b>实际目标</b>：<span class="mono">' + esc(a.http.method) + ' ' + esc(a.http.url) + '</span></div>';
      if (a.http.status) {
        const r = a.http.response || {};
        h += '<div class="small">HTTP 响应：<b>' + esc(a.http.status) + '</b> · ' + esc(a.http.duration_ms) + ' ms' +
          (r.request_id ? ' · <span class="mono">' + esc(r.request_id) + '</span>' : '') +
          (r.available !== undefined ? ' · available ' + esc(r.available) + esc(r.unit || '') + '（on_hand ' + esc(r.on_hand) + ' / reserved ' + esc(r.reserved) + '）' : '') +
          (r.source_version ? ' · 来源版本 ' + esc(r.source_version) : '') + '</div>';
      } else {
        h += '<div class="small">HTTP 响应：<span class="badge b-red">无响应</span> ' + esc(a.http.transport_error || '') + '（' + esc(a.http.duration_ms) + ' ms）</div>';
      }
    } else {
      h += '<div class="small">实际目标：<span class="muted">未派发（被阻断，未向提供方发请求）</span></div>';
    }
    /* 5) 回执 */
    if (a.receipt && a.receipt.requestId) {
      h += '<div class="small"><b>回执</b>：<span class="mono">' + esc(a.receipt.requestId) + '</span> · ' + esc(U.fmtTime(a.receipt.servedAt)) +
        ' · ' + (a.receipt.inProviderLog ? '<span class="badge b-green">提供方请求日志中已找到</span>' : '<span class="badge b-amber">提供方请求日志中未见该回执号</span>') + '</div>';
    } else {
      h += '<div class="small"><b>回执</b>：<span class="badge b-red">未取得</span> <span class="small muted">（' + (a.result === 'blocked' ? '未派发，没有回执' : '传输失败，未取得回执') + '；不伪造回执号）</span></div>';
    }
    h += '<div class="small">原因：' + esc(a.reason || '—') + '</div>';
    h += verifyNowHtml(a);
    h += '</div>';
    return h;
  }
  function replayHtml(it) {
    const rep = RT.replay && RT.replay.opId === it.id ? RT.replay : null;
    let h = '<div class="row"><button class="btn" data-act="rt-replay" data-id="' + esc(it.id) + '">历史回放（只读快照）</button>' +
      '<span class="small muted">回放在点击当时把本条记录冻结为页面内快照；回放期间不调用桥接、不访问 UCC、不请求提供方。</span></div>';
    if (!rep) return h;
    const s = rep.snap;
    h += '<div class="card tight" id="rt-replay-card">';
    h += '<div class="small muted">快照冻结于 ' + esc(U.fmtTime(rep.at)) + '（此后 UCC/提供方的现值变化不会改变这里）</div>';
    h += '<div class="kv" style="margin-top:6px"><dt>操作号</dt><dd class="mono">' + esc(s.id) + ' · ' + esc(s.label || '') + '</dd>' +
      '<dt>能力版本（当时）</dt><dd>' + esc(s.capabilityName || '') + ' · ' + esc(s.capabilityId) + '@' + esc(s.version) + '</dd>' +
      '<dt>提供方 · 绑定（当时）</dt><dd class="mono small">' + esc(s.providerId) + ' · ' + esc(s.bindingRef) + '</dd>' +
      '<dt>结果（当时）</dt><dd>' + resBadge(s.result) + ' · 尝试 ' + esc(s.attempts.length) + ' 次</dd>' +
      '<dt>真实回执（当时）</dt><dd>' + (s.receipt ? '<span class="mono">' + esc(s.receipt.requestId) + '</span>' : '<span class="badge b-red">未取得</span>') + '</dd></div>';
    h += '<div style="margin-top:6px">' + s.attempts.map(function (a) {
      return '<div class="small">attempt ' + esc(a.n) + ' · ' + atkBadge(a.result) + ' · ' + esc(a.reasonCode || '—') + (a.dispatched ? ' · 已派发' : ' · 未派发') +
        ' · 回执 ' + (a.receipt ? '<span class="mono">' + esc(a.receipt.requestId) + '</span>' : '未取得') + '</div>';
    }).join('') + '</div>';
    h += '<div class="note ok" style="margin-top:8px" id="rt-replay-note">回放不重新调用：本次回放未向 UCC、桥接或提供方发起任何请求，也未重新执行任何动作；以上只读点击时冻结的快照（含当时的拒绝原因与回执），不取现值。</div>';
    /* 回放后核验：读取桥接本地计数器（/bridge/stats 只读本地文件与计数，不访问 UCC/提供方） */
    const chk = rep.check;
    if (!chk) {
      h += '<div class="row" style="margin-top:6px"><button class="btn small" data-act="rt-replay-check" data-id="' + esc(it.id) + '">核验未重调（读桥接本地计数器）</button>' +
        '<span class="small muted">只读 /bridge/stats：不改 UCC、不请求提供方。</span></div>';
    } else if (chk.error) {
      h += '<div class="note err" style="margin-top:6px">核验未取得：' + esc(chk.error) + '</div>';
    } else {
      const b0 = chk.before || {}, b1 = chk.after || {};
      const same = (b0.trace === b1.trace) && (b0.providerLogLines === b1.providerLogLines) && (b0.ledgerCount === b1.ledgerCount);
      h += '<div class="note ' + (same ? 'ok' : 'err') + '" style="margin-top:6px" id="rt-replay-check">核验（' + esc(U.fmtTime(chk.at)) + '）：桥接 /bridge/trace 计数 ' + esc(b0.trace) + ' → ' + esc(b1.trace) +
        '；提供方请求日志行数 ' + esc(b0.providerLogLines) + ' → ' + esc(b1.providerLogLines) + '；台账条数 ' + esc(b0.ledgerCount) + ' → ' + esc(b1.ledgerCount) +
        ' → ' + (same ? '一致：回放未产生新的调用或查询' : '不一致：回放期间有新的请求发生，请复核') + '</div>';
    }
    h += '</div>';
    return h;
  }
  function drawerHtml(it) {
    let h = '<div class="stack">';
    /* 头部 */
    h += '<div class="card tight"><div class="row">' + resBadge(it.result) + '<span class="badge b-amber">真实 · 隔离环境</span>' +
      (it.attemptCount > 1 ? '<span class="badge b-blue">同一操作 ' + esc(it.attemptCount) + ' 次尝试</span>' : '') +
      '<span class="badge b-gray">trace ' + esc(it.traceId) + '</span>' +
      '<span class="small muted">' + esc(U.fmtTime(it.at)) + ' · 耗时 ' + esc(ui.fmtDur(it.durationMs)) + '</span></div>' +
      '<div class="small" style="margin-top:6px">' + esc(it.note || '') + '</div></div>';

    /* ① 标识 */
    h += '<div class="section-title">① 关联标识（一次逻辑调用一行）</div><div class="card tight"><div class="kv">' +
      '<dt>操作号</dt><dd class="mono">' + esc(it.id) + '</dd>' +
      '<dt>能力及版本</dt><dd>' + esc(it.capabilityName || '') + ' · <span class="mono">' + esc(it.capabilityId) + '@' + esc(it.version) + '</span></dd>' +
      '<dt>契约摘要</dt><dd class="mono small">' + esc(it.contractDigest || '—') + '</dd>' +
      '<dt>提供方 · 实例</dt><dd><span class="mono">' + esc(it.providerId) + '</span> · 绑定地址 <span class="mono small">' + esc(it.bindingRef) + '</span><br><span class="small muted">真实 UCC 没有独立的“实例”实体：这里以 provider_id + binding_ref（能力版本里登记的探测/绑定地址）表示实际目标；本次真实 HTTP 的 /inventory/stock 由调用方按同一主机端口推导。</span></dd>' +
      '<dt>引用方</dt><dd>' + esc(it.consumer.module) + ' · ' + esc(it.consumer.assetType) + '「' + esc(it.consumer.assetId) + '」' + esc(it.consumer.assetVersion) + ' · 节点 <span class="mono">' + esc(it.consumer.nodeId) + '</span><br><span class="small muted">消费方 ' + esc(it.consumer.consumerId) + ' · 凭证主体 ' + esc(it.consumer.principalId) + ' · mode=' + esc(it.consumer.resolveMode) + ' env=' + esc(it.consumer.env) + '</span></dd>' +
      '<dt>目的</dt><dd class="small">' + esc(it.consumer.purpose || '—') + '</dd>' +
      '<dt>参数</dt><dd class="mono small">' + esc(brief(it.params, 160)) + '</dd>' +
      '</div></div>';

    /* ② 准入记录 */
    h += '<div class="section-title">② 准入记录（UCC 真实，只读）</div>' +
      '<div class="note" style="margin-bottom:6px">回答「<b>这个能力版本能不能用、经过哪些准入动作</b>」。按 capability_id + version 关联，<b>不是某一次调用</b>；与下面 ③「实际调用」分开看。</div>' +
      admissionHtml(it);

    /* ③ 实际调用 */
    h += '<div class="section-title">③ 实际调用（每次尝试一条：决策 → 复验 → 目标 → 结果 → 回执）</div>' +
      '<div class="note" style="margin-bottom:6px">同一次逻辑调用的多次尝试都在这一条记录下；被拒绝的尝试<b>未派发</b>、无回执，页面只显示「未取得」。</div>';
    (it.attempts || []).forEach(function (a) { h += attemptCard(it, a); });

    /* ④ 回放 */
    h += '<div class="section-title">④ 历史回放（只读快照，不重调）</div>' + replayHtml(it);

    /* ⑤ 边界 */
    h += '<div class="section-title">⑤ 边界说明</div><div class="note">' +
      '<b>真实部分</b>：隔离 UCC 的版本/审计/解析/复验接口为真实调用；实际 HTTP 为本机只读测试提供方（GET /inventory/stock）真实回执；回执号已与提供方请求日志核对。' +
      '<br><b>不含任何模型调用</b>：策略/模型调用由 01 在其入口登记，本模块不登记、不代登记、不伪造；也不含任何外部系统写入、生产库或正式服务。' +
      '<br><b>不做空跳转</b>：真实能力的页面在 UCC 管理台（正式服务，本次不改不连）；本原型的「能力管理 / 提供方管理」只展示浏览器本地模拟数据，与本条真实记录不是同一数据源，因此这里不提供跳到模拟详情的按钮。' +
      '<br><b>缺口</b>：UCC v1.0.1 没有「决议/拒绝/尝试」查询接口，resolve 与 deny 也不写审计事件（审计只记录准入与引用）；本页的尝试与拒绝原因来自调用方台账（ledger.jsonl，只记录摘要与脱敏字段），决议复验是只读接口。</div>';
    h += '</div>';
    return h;
  }
  function paintDrawer() {
    const it = item(RT.sel);
    if (!it) { RT.sel = null; if (ui.D) ui.closeDrawer(); return; }
    ui.openDrawer({
      title: '真实调用详情 · ' + it.id + '（隔离 UCC）',
      html: drawerHtml(it),
      onClose: function () { RT.sel = null; RT.replay = null; RT.live = null; }
    });
  }

  /* ---------- 动作 ---------- */
  A['rt-refresh'] = function () { RT.load(); };
  A['rt-connect'] = function () {
    const el = document.getElementById('rt-base');
    const v = (el && el.value || '').trim() || defaultBase();
    RT.base = v.replace(/\/+$/, '');
    try { window.localStorage.setItem(LS_KEY, RT.base); } catch (e) { /* ignore */ }
    RT.load();
  };
  A['rt-q'] = function (d, el) { RT.q = el.value; repaintList(); };
  A['rt-open'] = function (d) {
    if (!item(d.id)) { ui.toast('记录不存在（可能已被刷新移除）', 'err'); return; }
    RT.sel = d.id; RT.replay = null; RT.live = null;
    paintDrawer();
  };
  A['rt-replay'] = function (d) {
    const it = item(d.id);
    if (!it) { ui.toast('记录不存在', 'err'); return; }
    /* 只读点击时冻结在页面内的快照；此处不发任何请求 */
    RT.replay = { opId: it.id, at: new Date().toISOString(), snap: JSON.parse(JSON.stringify(it)), check: null };
    RT.live = null;
    paintDrawer();
  };
  A['rt-replay-check'] = function (d) {
    const rep = RT.replay;
    if (!rep || rep.opId !== d.id) return;
    const before = (RT.stats && RT.stats.counters) ? { trace: RT.stats.counters.trace || 0, providerLogLines: RT.stats.providerLogLines, ledgerCount: RT.stats.ledgerCount } : null;
    getJson(baseUrl() + '/stats').then(function (r) {
      if (!r.json || !r.json.ok) { rep.check = { at: new Date().toISOString(), error: 'HTTP ' + r.status + ' ' + (r.neterr || '') }; }
      else {
        rep.check = { at: new Date().toISOString(), before: before, after: { trace: (r.json.counters && r.json.counters.trace) || 0, providerLogLines: r.json.providerLogLines, ledgerCount: r.json.ledgerCount } };
        if (!before) rep.check.error = '回放前没有取到桥接计数器基线（回放前需先有一次成功的查询）';
      }
      if (RT.sel === d.id) paintDrawer();
    });
  };
  A['rt-live'] = function (d) {
    const it = item(d.id);
    if (!it) return;
    RT.live = { opId: it.id, queriedAt: new Date().toISOString() };
    paintDrawer();
    const base = baseUrl();
    const q1 = '/version?capability_id=' + encodeURIComponent(it.capabilityId) + '&version=' + encodeURIComponent(it.version);
    const q2 = '/audit?capability_id=' + encodeURIComponent(it.capabilityId) + '&version=' + encodeURIComponent(it.version) + '&limit=200';
    const dids = (it.attempts || []).map(function (a) { return a.decisionId; }).filter(Boolean);
    const ps = [getJson(base + q1), getJson(base + q2)].concat(dids.map(function (id) { return getJson(base + '/resolution?id=' + encodeURIComponent(id), { method: 'POST' }); }));
    Promise.all(ps).then(function (rs) {
      if (!RT.live || RT.live.opId !== it.id) return;
      const out = { opId: it.id, queriedAt: new Date().toISOString(), source: 'live-recheck', verifies: {} };
      const vr = rs[0], ar = rs[1];
      if (vr.status === 0 || (vr.json && vr.json.ok === false)) out.error = (vr.json && vr.json.error) || ('桥接未连接：' + (vr.neterr || ''));
      else out.version = { ok: !!(vr.json && vr.json.ok), httpStatus: vr.json && vr.json.httpStatus, body: vr.json && vr.json.body, error: vr.json && vr.json.error };
      if (ar.json && ar.json.ok) out.auditEvents = { ok: true, httpStatus: ar.json.httpStatus, items: (ar.json.body && ar.json.body.items) || [] };
      else out.auditEvents = { ok: false, httpStatus: ar.json && ar.json.httpStatus, error: ar.json && ar.json.error || ('HTTP ' + ar.status) };
      dids.forEach(function (id, i) {
        const rr = rs[2 + i];
        out.verifies[id] = { ok: !!(rr.json && rr.json.ok), httpStatus: rr.json && rr.json.httpStatus, body: rr.json && rr.json.body, error: rr.json && rr.json.error };
        it.attempts.forEach(function (a) { if (a.decisionId === id) a.liveVerify = out.verifies[id]; });
      });
      RT.live = out;
      if (RT.sel === it.id) { if (ui.V.menu === 'calls') ui.render({ keepScroll: true }); paintDrawer(); }
    });
  };

  /* ---------- 渲染挂接（由 ui-calls.js 调用） ---------- */
  RT.sectionHtml = sectionHtml;
  RT.afterRender = function () {
    if (RT.sel && !ui.D) { RT.sel = null; RT.replay = null; RT.live = null; }
    /* 初始加载不自动请求桥接：保持 idle，仅在用户点击「连接真实追溯」后由 RT.load() 发起只读请求。 */
    if (!isHttp() && RT.conn === 'idle') {
      RT.conn = 'offline';
      const b = document.getElementById('rt-conn-badge');
      if (b) { b.className = 'badge b-gray'; b.textContent = '离线打开 · 未连接'; }
      if (!document.getElementById('rt-hint')) {
        const sec = document.getElementById('rt-section');
        if (sec) {
          const hint = document.createElement('div');
          hint.className = 'note'; hint.id = 'rt-hint';
          hint.innerHTML = '当前以 <b>file://</b> 离线打开：页面不会自动发请求（离线走查不依赖任何服务）。要查看本次隔离演练产生的真实调用追溯，先在本机运行 <span class="mono">启停/start.ps1</span>，再点「连接真实追溯」（同源回环桥接 <span class="mono">' + esc(baseUrl()) + '</span>）。';
          sec.insertBefore(hint, sec.children[1] || null);
        }
      }
      const btn = document.querySelector('#rt-section [data-act="rt-connect"]');
      if (btn) btn.className = 'btn small primary';
    }
  };
  RT.reset = function () { RT.conn = isHttp() ? 'idle' : 'offline'; RT.data = null; RT.health = null; RT.stats = null; RT.error = null; RT.detail = null; RT.sel = null; RT.replay = null; RT.live = null; RT.q = ''; };
})();