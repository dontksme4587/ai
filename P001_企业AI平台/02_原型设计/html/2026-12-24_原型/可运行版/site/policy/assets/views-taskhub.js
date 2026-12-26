/* ============================================================================
 * 任务 33B · 统一任务中心（视图 id：taskhub）
 *
 * 交互基线：负责人任务中心原型（deepseek_html_20261216_208587.html）
 * 视觉基线：任务 32 体验站外壳与主题（theme.css 令牌 + taskhub.css）
 * 数据来源：任务 33「01-共同接口与验收」真实接口
 *   GET  /api/v1/tasks?type=&status=&trigger=&q=&from=&to=&limit=&cursor=
 *   GET  /api/v1/tasks/{task_id}          POST /api/v1/tasks/{task_id}/retry
 *   POST /api/v1/tasks/{task_id}/cancel   GET  /api/v1/engines/status
 *
 * 原则：不展示演示任务 / 演示进度 / 演示计划；未接入类型不提供伪造入口；
 *      空库、未配置、失败、部分完成均如实显示；状态以业务状态为主显示，技术状态放详情。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var U = global.U;
  var TASKS = '/api/v1/tasks';
  var ENGINES = '/api/v1/engines/status';
  var PAGE_LIMIT = 50;

  /* 任务类型（与 01 契约第 2 节一致；本轮只有 profile_refresh 真实执行） */
  var TYPE_META = {
    profile_refresh: { label: '画像刷新', cls: 'metric', eng: 'metric' },
    metric_recalc: { label: '指标重算', cls: 'metric', eng: 'metric' },
    data_sync: { label: '数据同步', cls: 'data', eng: 'data' },
    kg_sync: { label: '图谱同步', cls: 'kg', eng: 'kg' },
    analysis_run: { label: '分析推演', cls: 'analysis', eng: 'analysis' },
    strategy_run: { label: '策略推演', cls: 'strategy', eng: 'strategy' }
  };
  var BIZ = {
    waiting: '等待中', running: '运行中', succeeded: '成功', partial: '部分成功', failed: '失败',
    cancelled: '已终止', retrying: '重试中', blocked: '待补充依据', pending_confirm: '待用户确认', monitoring: '监测中'
  };
  var BIZ_CLS = {
    waiting: 'st-wait', running: 'st-run', succeeded: 'st-ok', partial: 'st-warn', failed: 'st-fail',
    cancelled: 'st-wait', retrying: 'st-run', blocked: 'st-warn', pending_confirm: 'st-warn', monitoring: 'st-run'
  };
  var STEP_CLS = { waiting: 'wait', running: 'running', succeeded: 'done', partial: 'running', failed: 'fail', cancelled: 'wait' };
  var TRIGGER = { manual: '手动发起', schedule: '定时执行', event: '事件触发', upstream: '上游任务完成' };
  var ENG_NAME = { metric: '指标引擎', data: '数据引擎', kg: '知识图谱引擎', analysis: '分析与推演引擎', strategy: '策略引擎' };
  var DEGRADE = { none: '无', partial: '部分', fallback: '回退' };

  function esc(x) { return U.esc(x); }
  function t(x) { return x === null || x === undefined ? '' : String(x); }
  function has(x) { return x !== null && x !== undefined && x !== ''; }
  function summ(v) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'string') return v;
    if (Array.isArray(v)) return v.map(summ).filter(Boolean).join('、');
    if (typeof v === 'object') {
      return Object.keys(v).map(function (k) { return k + '：' + summ(v[k]); }).join('；');
    }
    return String(v);
  }
  function fmtTime(iso) {
    if (!has(iso)) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return t(iso);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  function fmtDur(ms) {
    if (!has(ms)) return '';
    var n = Number(ms);
    if (!isFinite(n)) return '';
    if (n < 1000) return n + ' 毫秒';
    if (n < 60000) return Math.round(n / 100) / 10 + ' 秒';
    var m = Math.floor(n / 60000), s = Math.round((n % 60000) / 1000);
    return m + ' 分 ' + s + ' 秒';
  }
  function durBetween(a, b) {
    if (!has(a)) return '';
    var end = has(b) ? new Date(b).getTime() : Date.now();
    var st = new Date(a).getTime();
    if (isNaN(st) || isNaN(end)) return '';
    return fmtDur(end - st);
  }
  function bizOf(task) {
    if (has(task.biz_status_text)) return t(task.biz_status_text);
    if (has(task.biz_status) && BIZ[task.biz_status]) return BIZ[task.biz_status];
    if (has(task.biz_status)) return t(task.biz_status);
    return BIZ[task.status] || t(task.status);
  }
  function bizKey(task) {
    if (has(task.biz_status)) return t(task.biz_status);
    return t(task.status);
  }
  function enabled() { var p = (global.location || {}).protocol; return p === 'http:' || p === 'https:'; }
  function versionChips(list, empty) {
    if (!Array.isArray(list) || !list.length) return '<span class="th-kv"><span>' + esc(empty || '无版本引用') + '</span></span>';
    return '<span class="th-links">' + list.map(function (v) {
      var s = v && typeof v === 'object' ? ([t(v.kind), t(v.ref), t(v.version)].filter(Boolean).join(' · ')) : t(v);
      return '<span class="th-lnk" title="版本引用">' + esc(s) + '</span>';
    }).join('') + '</span>';
  }
  function snapshotVer(task) {
    if (!task || !Array.isArray(task.output_versions)) return '';
    for (var i = 0; i < task.output_versions.length; i++) {
      var v = task.output_versions[i];
      if (v && v.kind === 'snapshot') return v.ref || v.version || '';
    }
    return '';
  }
  function routeGo(page) {
    if (!has(page)) return false;
    var s = t(page).replace(/^#/, '');
    var qi = s.indexOf('?');
    var view = qi >= 0 ? s.slice(0, qi) : s;
    var query = qi >= 0 ? s.slice(qi + 1) : '';
    if (!U.viewDef || !U.viewDef(view)) { U.toast('目标页面未在本副本注册：' + view + '（集成后由 A 确认导航）'); return false; }
    /* 查询串原样透传（保留百分号编码、不截断、不二次编码）；视图自己解析 task / id / tab 等定位键 */
    var params = U.queryParams ? U.queryParams(query) : {};
    U.go(view, params, query);
    return true;
  }

  /* ==================== 状态与取数 ==================== */
  var ST = {
    tab: 'run',
    filt: { type: '', status: '', trigger: '', q: '' },
    list: { status: 'idle', items: [], total: null, cursor: null, error: '', loadingMore: false },
    counts: { status: 'idle', running: null, waiting: null, failed: null, doneToday: null, error: '' },
    detail: {},      /* task_id -> {status,data,error} */
    expanded: {},    /* task_id -> bool */
    engines: { status: 'idle', items: [], error: '' },
    focus: { id: '', status: 'idle', data: null, error: '' }   /* #taskhub?task=<id> 定位展开（列表无该任务时就地展示） */
  };

  function req(url, opt) {
    if (!enabled()) return Promise.resolve({ ok: false, status: 0, data: null, error: '以文件方式打开：浏览器禁止读取任务接口' });
    return global.fetch(url, opt || { headers: { Accept: 'application/json' } }).then(function (res) {
      return res.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
        if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status, data: data, error: '' };
        var msg = (data && data.error && (data.error.message || data.error.code)) || ('HTTP ' + res.status);
        return { ok: false, status: res.status, data: data, error: msg, code: (data && data.error && data.error.code) || '' };
      });
    }).catch(function (e) {
      return { ok: false, status: 0, data: null, error: t(e && e.message || e) || '网络不可用' };
    });
  }
  function listQuery(cursor) {
    var f = ST.filt, qs = [];
    if (f.type) qs.push('type=' + encodeURIComponent(f.type));
    if (f.status) qs.push('status=' + encodeURIComponent(f.status));
    if (f.trigger) qs.push('trigger=' + encodeURIComponent(f.trigger));
    if (f.q) qs.push('q=' + encodeURIComponent(f.q));
    qs.push('limit=' + PAGE_LIMIT);
    if (cursor) qs.push('cursor=' + encodeURIComponent(cursor));
    return TASKS + '?' + qs.join('&');
  }
  function loadList(more) {
    var L = ST.list;
    if (!more) { L.status = 'loading'; L.items = []; L.total = null; L.cursor = null; L.error = ''; }
    else L.loadingMore = true;
    return req(listQuery(more ? L.cursor : null)).then(function (r) {
      L.loadingMore = false;
      if (!r.ok) { L.status = 'error'; L.error = r.error; if (!more) { L.items = []; L.total = null; } return L; }
      var d = r.data || {};
      var items = Array.isArray(d.items) ? d.items : [];
      L.items = more ? L.items.concat(items) : items;
      L.total = (d.total === undefined || d.total === null) ? L.items.length : d.total;
      L.cursor = d.next_cursor || null;
      L.status = 'ready'; L.error = '';
      return L;
    });
  }
  function loadCounts() {
    var C = ST.counts;
    C.status = 'loading'; C.error = '';
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var jobs = [
      ['running', TASKS + '?status=running&limit=1'],
      ['waiting', TASKS + '?status=waiting&limit=1'],
      ['failed', TASKS + '?status=failed&limit=1'],
      ['doneToday', TASKS + '?status=succeeded&from=' + encodeURIComponent(today.toISOString()) + '&limit=1']
    ];
    return Promise.all(jobs.map(function (j) { return req(j[1]); })).then(function (rs) {
      var bad = rs.filter(function (r) { return !r.ok; })[0];
      if (bad) { C.status = 'error'; C.error = bad.error; return C; }
      jobs.forEach(function (j, i) {
        var d = rs[i].data || {};
        C[j[0]] = (d.total === undefined || d.total === null) ? (Array.isArray(d.items) ? d.items.length : 0) : d.total;
      });
      C.status = 'ready';
      return C;
    });
  }
  function loadDetail(id) {
    ST.detail[id] = { status: 'loading', data: null, error: '' };
    return req(TASKS + '/' + encodeURIComponent(id)).then(function (r) {
      if (!r.ok) { ST.detail[id] = { status: 'error', data: null, error: r.error, code: r.code }; return ST.detail[id]; }
      ST.detail[id] = { status: 'ready', data: r.data, error: '' };
      return ST.detail[id];
    });
  }
  function loadEngines() {
    ST.engines.status = 'loading';
    return req(ENGINES).then(function (r) {
      if (!r.ok) { ST.engines = { status: 'error', items: [], error: r.error }; return ST.engines; }
      var d = r.data;
      var items = Array.isArray(d) ? d : (d && Array.isArray(d.items) ? d.items : (d && Array.isArray(d.engines) ? d.engines : []));
      ST.engines = { status: 'ready', items: items, error: '' };
      return ST.engines;
    });
  }
  function ensure(force) {
    var jobs = [];
    if (force || ST.list.status === 'idle') jobs.push(loadList(false));
    if (force || ST.counts.status === 'idle') jobs.push(loadCounts());
    if (!jobs.length) return Promise.resolve();
    return Promise.all(jobs).then(function () {
      try { U.paintView(); } catch (e) { }
      evaluateFocus();
    });
  }

  /* ==================== 渲染：工具条与筛选 ==================== */
  function tabHtml() {
    var tabs = U.viewDef('taskhub').tabs;
    return '<div class="th-tabs">' + tabs.map(function (x) {
      return '<button class="th-tab' + (x.id === ST.tab ? ' active' : '') + '" data-thtab="' + esc(x.id) + '">' + esc(x.label) + '</button>';
    }).join('') + '</div>';
  }
  function overviewHtml() {
    var C = ST.counts;
    if (C.status === 'error') return '<span class="th-overview">统计不可用：' + esc(C.error) + '</span>';
    if (C.status !== 'ready') return '<span class="th-overview">统计读取中…</span>';
    var n = function (v) { return v === null ? '—' : v; };
    return '<span class="th-overview">' +
      '<span><i class="th-dot run"></i><b>' + n(C.running) + '</b>运行中</span>' +
      '<span><i class="th-dot wait"></i><b>' + n(C.waiting) + '</b>等待中</span>' +
      '<span><i class="th-dot err"></i><b>' + n(C.failed) + '</b>异常</span>' +
      '<span><i class="th-dot ok"></i><b>' + n(C.doneToday) + '</b>今日完成</span>' +
      '</span>';
  }
  function filterHtml() {
    var f = ST.filt;
    var types = '<button class="th-chip' + (!f.type ? ' active' : '') + '" data-thtype="">全部</button>' +
      Object.keys(TYPE_META).map(function (k) {
        return '<button class="th-chip' + (f.type === k ? ' active' : '') + '" data-thtype="' + esc(k) + '">' + esc(TYPE_META[k].label) + '</button>';
      }).join('');
    var statuses = '<select class="th-select" id="th-status"><option value="">全部业务状态</option>' +
      Object.keys(BIZ).map(function (k) { return '<option value="' + esc(k) + '"' + (f.status === k ? ' selected' : '') + '>' + esc(BIZ[k]) + '</option>'; }).join('') + '</select>';
    var triggers = '<select class="th-select" id="th-trigger"><option value="">全部触发方式</option>' +
      Object.keys(TRIGGER).map(function (k) { return '<option value="' + esc(k) + '"' + (f.trigger === k ? ' selected' : '') + '>' + esc(TRIGGER[k]) + '</option>'; }).join('') + '</select>';
    return '<div class="th-filters">' + types + statuses + triggers +
      '<span class="th-search"><input id="th-q" placeholder="搜索任务名 / 范围" value="' + esc(f.q) + '"></span>' +
      '<span class="th-spacer"></span>' +
      '<span class="th-note" id="th-total">' + (ST.list.total === null ? '' : ('筛选结果 ' + ST.list.total + ' 条')) + '</span>' +
      '<button class="th-btn" id="th-reload">重新加载</button>' +
      '</div>';
  }
  function statusCell(task) {
    var key = bizKey(task), cls = BIZ_CLS[key] || 'st-wait';
    var det = ST.detail[task.task_id];
    var p = task.progress || (det && det.status === 'ready' && det.data && det.data.progress) || {};
    var done = has(p.done_steps) ? Number(p.done_steps) : null;
    var total = has(p.total_steps) ? Number(p.total_steps) : null;
    var pct = (done !== null && total) ? Math.round(done / total * 100) : null;
    var h = '<div class="th-status"><span class="th-badge ' + cls + '"><i class="th-dot"></i>' + esc(bizOf(task)) + '</span>';
    if (pct !== null) h += '<span class="th-progress"><i class="' + (key === 'failed' ? 'warn' : '') + '" style="width:' + pct + '%"></i></span>';
    h += '<span class="th-stepcount">' + (done !== null && total !== null ? ('步骤 ' + done + '/' + total) : '步骤 —') + '</span></div>';
    return h;
  }
  function actionsCell(task) {
    var key = bizKey(task);
    var h = '<div class="th-actions">';
    if (key === 'failed') h += '<button class="th-btn primary" data-thact="retry" data-id="' + esc(task.task_id) + '">重试</button>';
    if (key === 'waiting' || key === 'running') {
      var hint = key === 'running' ? ' title="运行中的终止由服务端判定（可能返回 409 already_running）"' : ' title="终止等待中的任务：不执行计算"';
      h += '<button class="th-btn danger" data-thact="cancel" data-id="' + esc(task.task_id) + '"' + hint + '>终止</button>';
    }
    if (has(task.result_page)) h += '<button class="th-btn" data-thact="result" data-id="' + esc(task.task_id) + '">查看结果</button>';
    h += '</div>';
    return h;
  }
  function rowHtml(task, isChild) {
    var ty = TYPE_META[task.type] || { label: t(task.type_name) || t(task.type), cls: '', eng: t(task.engine) };
    var key = bizKey(task);
    var children = childIds(task.task_id);
    return '<div class="th-row' + (isChild ? ' child' : '') + (ST.expanded[task.task_id] ? ' expanded' : '') +
      '" data-throw="' + esc(task.task_id) + '">' +
      '<button class="th-expand" data-thact="toggle" data-id="' + esc(task.task_id) + '" aria-label="展开详情">' + (ST.expanded[task.task_id] ? '▾' : '▸') + '</button>' +
      '<div class="th-main"><span class="th-name">' + esc(task.title || task.task_id) +
        (children.length ? ' <span class="th-stepcount">含 ' + children.length + ' 个子任务</span>' : '') + '</span>' +
        '<span class="th-sub">' + esc(t(task.type_name) || ty.label) + ' · ' + esc(t(summ(task.scope)) || '未填范围') +
        (task.source_page ? ' · 发起 ' + esc(task.source_page) : '') + '</span></div>' +
      '<div><span class="th-type ' + esc(ty.cls) + '">' + esc(ty.label) + '</span></div>' +
      '<div>' + statusCell(task) + '</div>' +
      '<div><span class="th-trigger">' + esc(TRIGGER[task.trigger] || t(task.trigger) || '—') + '</span></div>' +
      '<div class="th-time">' + esc(fmtTime(task.started_at || task.created_at) || '—') +
        '<small>' + (has(task.finished_at) ? ('耗时 ' + esc(durBetween(task.started_at, task.finished_at))) : (key === 'running' ? '已运行 ' + esc(durBetween(task.started_at)) : '未开始')) + '</small></div>' +
      actionsCell(task) + '</div>';
  }
  function detailHtml(task) {
    var d = ST.detail[task.task_id] || { status: 'idle' };
    if (d.status === 'error') {
      return '<div class="th-detail"><div class="th-deg">详情不可用：' + esc(d.error) +
        '　<button class="th-btn" data-thact="reload-detail" data-id="' + esc(task.task_id) + '">重新加载详情</button></div></div>';
    }
    if (d.status !== 'ready') return '<div class="th-detail"><div class="th-note">正在读取任务详情…</div></div>';
    var T = d.data || {};
    var steps = Array.isArray(T.steps) ? T.steps : [];
    var key = bizKey(T);
    var children = childIds(T.task_id);

    var stepHtml = steps.length ? steps.map(function (s) {
      var k = t(s.status) || 'waiting';
      var cls = STEP_CLS[k] || 'wait';
      var icon = cls === 'done' ? '✓' : (cls === 'fail' ? '✕' : (cls === 'running' ? '▶' : '·'));
      return '<div class="th-step"><div class="th-sicon ' + cls + '">' + icon + '</div><div class="th-sbody">' +
        '<div class="th-stitle">' + esc(s.step_name || ('步骤 ' + (s.step_no || ''))) +
          ' <span class="th-stepcount">' + esc(BIZ[k] || k) + '</span>' +
          ' <span class="th-type">' + esc(ENG_NAME[s.engine] || t(s.engine) || '—') + '</span>' +
          (has(s.duration_ms) ? ' <span class="th-stepcount">耗时 ' + esc(fmtDur(s.duration_ms)) + '</span>' : '') +
          (has(s.degrade_status) && t(s.degrade_status) !== 'none' ? ' <span class="th-stepcount">降级：' + esc(DEGRADE[t(s.degrade_status)] || t(s.degrade_status)) + '</span>' : '') +
        '</div>' +
        '<div class="th-smeta">' + esc(fmtTime(s.started_at) || '—') + ' → ' + esc(fmtTime(s.finished_at) || (cls === 'running' ? '进行中' : '—')) +
          (has(s.basis_source) ? ' · 依据来源 ' + esc(summ(s.basis_source)) : '') +
          (has(s.detail_ref) ? ' · 详情引用 ' + esc(summ(s.detail_ref)) : '') + '</div>' +
        '<div class="th-smeta">输入版本：' + versionChips(s.input_versions, '无') + ' ｜ 输出版本：' + versionChips(s.output_versions, '无') +
          ' ｜ 采用结果：' + esc(has(s.adopted_result) ? summ(s.adopted_result) : '未采用（如实为空）') + '</div>' +
        (has(s.message) ? '<div class="th-sdesc">' + esc(summ(s.message)) + '</div>' : '') +
        '</div></div>';
    }).join('') : '<div class="th-note">该任务暂无步骤记录。</div>';

    var alerts = [];
    if (key === 'failed' && T.failure) {
      alerts.push('<div class="th-alert err"><b>失败原因</b>' + esc(T.failure.message || '—') +
        '（' + esc(T.failure.code || '—') + (T.failure.gap_type ? ' · 缺口类型 ' + esc(T.failure.gap_type) : '') + '）</div>');
      if (has(T.failure.fix_page)) {
        alerts.push('<div class="th-alert warn"><b>修复入口</b>到「' + esc(T.failure.fix_page) + '」完成补充后重试；重试只重跑失败步骤。</div>');
      } else {
        alerts.push('<div class="th-alert warn"><b>修复入口</b>该失败未登记修复页面，请按失败原因核实。</div>');
      }
    }
    if (key === 'running' || key === 'waiting') {
      alerts.push('<div class="th-alert info"><b>当前进度</b>' + esc(bizOf(T)) +
        (has(T.progress && T.progress.total_steps) ? '，已完成 ' + T.progress.done_steps + '/' + T.progress.total_steps + ' 步。' : '。') +
        '技术状态 ' + esc(t(T.status) || '—') + '。</div>');
    }
    if (key === 'cancelled') alerts.push('<div class="th-alert info"><b>已终止</b>等待中的任务被终止，未执行计算。</div>');
    if (key === 'succeeded') alerts.push('<div class="th-alert info"><b>已完成</b>步骤完成且结果已写入' + (has(T.request_id) ? '，运行号 ' + esc(T.request_id) : '') + '。</div>');
    if (!alerts.length) alerts.push('<div class="th-alert info"><b>说明</b>暂无可补充的卡点。</div>');
    if (children.length) {
      alerts.push('<div class="th-alert info"><b>子任务（' + children.length + '）</b>' +
        children.map(function (cid) {
          var c = ST.list.items.filter(function (x) { return x.task_id === cid; })[0];
          return '<span class="th-lnk" data-thact="open-child" data-id="' + esc(cid) + '">' + esc((c && c.title) || cid) + '</span>';
        }).join(' ') + '　（默认收起，点击展开该子任务）</div>');
    }

    var facts = '<div class="th-kv">' +
      '<div><span>任务编号</span> <code>' + esc(T.task_id) + '</code></div>' +
      '<div><span>技术状态</span> ' + esc(t(T.status) || '—') + '（业务：' + esc(bizOf(T)) + '）</div>' +
      '<div><span>执行引擎</span> ' + esc(ENG_NAME[T.engine] || t(T.engine) || '—') + '</div>' +
      '<div><span>发起页面</span> ' + esc(t(T.source_page) || '—') + '</div>' +
      '<div><span>范围</span> ' + esc(summ(T.scope) || '—') + '</div>' +
      '<div><span>重试</span> ' + esc(has(T.retry_count) ? T.retry_count + ' 次' : '0 次') + (has(T.retry_of) ? '（来源尝试 ' + esc(T.retry_of) + '）' : '') + '</div>' +
      '<div><span>运行号</span> ' + (has(T.request_id) ? '<code>' + esc(T.request_id) + '</code>' : '—') + '</div>' +
      '<div><span>依赖任务</span> ' + (Array.isArray(T.depends_on) && T.depends_on.length ? esc(T.depends_on.join('、')) : '无') + '</div>' +
      '<div><span>创建 / 开始 / 结束</span> ' + esc(fmtTime(T.created_at) || '—') + ' / ' + esc(fmtTime(T.started_at) || '—') + ' / ' + esc(fmtTime(T.finished_at) || '—') + '</div>' +
      '<div><span>输入版本</span> ' + versionChips(T.input_versions, '无已发布版本') + '</div>' +
      '<div><span>输出版本</span> ' + versionChips(T.output_versions, '无产出') + '</div>' +
      '<div><span>结果回跳</span> ' + (has(T.result_page) ? '<span class="th-lnk" data-thact="result" data-id="' + esc(T.task_id) + '">' + esc(T.result_page) + '</span>' : '—') + '</div>' +
      '</div>';

    return '<div class="th-detail"><div class="th-grid">' +
      '<div><div class="th-side-title">执行过程</div><div class="th-steps">' + stepHtml + '</div></div>' +
      '<div class="th-side"><div class="th-side-title">卡点与处理</div>' + alerts.join('') +
      '<div class="th-side-title" style="margin-top:4px">任务字段与证据</div>' + facts +
      '<div class="th-links">' +
        (key === 'failed' ? '<button class="th-btn primary" data-thact="retry" data-id="' + esc(T.task_id) + '">重试</button>' : '') +
        ((key === 'waiting' || key === 'running') ? '<button class="th-btn danger" data-thact="cancel" data-id="' + esc(T.task_id) + '">终止</button>' : '') +
        (has(T.result_page) ? '<button class="th-btn" data-thact="result" data-id="' + esc(T.task_id) + '">查看结果</button>' : '') +
      '</div></div></div></div>';
  }
  function childIds(id) {
    return ST.list.items.filter(function (x) {
      return Array.isArray(x.depends_on) && x.depends_on.indexOf(id) >= 0;
    }).map(function (x) { return x.task_id; });
  }
  function listHtml() {
    var L = ST.list;
    if (L.status === 'error') {
      return '<div class="th-deg">任务列表不可用：' + esc(L.error) + '（未显示任何任务，避免误导）</div>' +
        '<div class="th-card"><div class="th-empty"><b>接口不可用</b>请确认后台服务已启动后重试；本页不使用演示任务填充。</div></div>';
    }
    if (L.status === 'loading') return '<div class="th-card"><div class="th-empty">正在读取任务列表…</div></div>';
    if (!L.items.length) {
      return '<div class="th-card"><div class="th-empty"><b>暂无任务</b>' +
        (ST.filt.type || ST.filt.status || ST.filt.trigger || ST.filt.q
          ? '当前筛选下没有任务记录。'
          : '还没有任务记录。业务页面发起任务后会在此出现；本轮只有「画像刷新」为真实任务类型。') +
        '</div></div>';
    }
    var focusInList = ST.focus.id && L.items.some(function (x) { return x.task_id === ST.focus.id; });
    var h = (ST.focus.id && !focusInList) ? focusPanelHtml() : '';
    h += '<div class="th-card">';
    L.items.forEach(function (task) {
      if (isChildTask(task)) return;                 /* 子任务随主任务分组显示（默认收起） */
      h += rowHtml(task, false);
      if (ST.expanded[task.task_id]) {
        h += detailHtml(task);
        childIds(task.task_id).forEach(function (cid) {
          var c = L.items.filter(function (x) { return x.task_id === cid; })[0];
          if (c) { h += rowHtml(c, true); if (ST.expanded[cid]) h += detailHtml(c); }
        });
      }
    });
    h += '</div>';
    if (L.cursor) h += '<div style="margin-top:10px;text-align:center"><button class="th-btn" id="th-more">加载更多（已显示 ' + L.items.length + (L.total !== null ? ' / ' + L.total : '') + '）</button></div>';
    return h;
  }
  function isChildTask(task) {
    return ST.list.items.some(function (x) {
      return Array.isArray(task.depends_on) && task.depends_on.indexOf(x.task_id) >= 0;
    });
  }
  function scheduleHtml() {
    return '<div class="th-sched-empty"><b>还没有调度计划</b>' +
      '自动调度尚未接入：本轮不建调度表、不提供调度接口，因此这里不展示任何演示计划。<br>' +
      '需要自动运行的同步、指标计算、图谱更新与持续监测，将在调度能力接入后于本视图配置。</div>' +
      '<div class="th-note" style="margin-top:10px">口径：任务中心的职责是「运行与调度」；触发方式与频率属于调度能力，配置与治理在各自业务页面完成。</div>';
  }
  function enginesBody() {
    var E = ST.engines;
    if (E.status === 'error') return '<div class="th-deg">引擎状态不可用：' + esc(E.error) + '</div>';
    if (E.status !== 'ready') return '<div class="th-note">正在读取引擎状态…</div>';
    if (!E.items.length) return '<div class="th-note">接口未返回引擎状态。</div>';
    return E.items.map(function (e) {
      var key = t(e.status);
      var cls = key === 'available' || key === 'ok' ? 'st-ok' : (key === 'degraded' || key === 'recent_failure' ? 'st-warn' : (key === 'down' || key === 'error' ? 'st-fail' : 'st-wait'));
      var rt = Array.isArray(e.real_task_types) && e.real_task_types.length
        ? e.real_task_types.map(function (k) { return (TYPE_META[k] || {}).label || k; }).join('、')
        : '暂无已接入真实任务';
      var owner = e.config_owner || {};
      return '<div class="th-eng"><div class="t">' + esc(e.name || e.key) +
        '<span class="th-badge ' + cls + '"><i class="th-dot"></i>' + esc(e.status_text || key || '—') + '</span></div>' +
        '<div class="d">已接入真实任务：' + esc(rt) + '</div>' +
        '<div class="r">配置归属：' + esc(owner.name || '—') +
        (has(owner.page) ? '　<span class="p" data-thgo="' + esc(owner.page) + '">跳转配置页面</span>' : '') + '</div></div>';
    }).join('') + '<div class="th-note">状态由后台按真实数据推导；本抽屉只读，配置在各自业务页面维护。</div>';
  }
  function openEngines() {
    U.drawer({ title: '引擎状态与配置归属', tag: U.tag('只读', 'b'), kind: 'taskhub',
      body: '<div id="th-eng-body">' + enginesBody() + '</div>' });
    if (ST.engines.status === 'idle' || ST.engines.status === 'error') {
      loadEngines().then(function () {
        var host = U.$('#th-eng-body');
        if (host) host.innerHTML = enginesBody();
      });
    }
  }

  /* ==================== 事件 ==================== */
  var HOOKED = false;
  function hook() {
    if (HOOKED) return; HOOKED = true;
    document.addEventListener('click', function (e) {
      var go = e.target.closest('[data-thgo]');
      if (go) { routeGo(go.dataset.thgo); return; }
      var tabBtn = e.target.closest('[data-thtab]');
      if (tabBtn) { U.go('taskhub', { tab: tabBtn.dataset.thtab }); return; }
      var typeBtn = e.target.closest('[data-thtype]');
      if (typeBtn) {
        var tv = typeBtn.dataset.thtype;
        ST.filt.type = (ST.filt.type === tv ? '' : tv);
        loadList(false).then(function () { U.paintView(); });
        return;
      }
      var act = e.target.closest('[data-thact]');
      if (act) {
        e.stopPropagation();
        var id = act.dataset.id, kind = act.dataset.thact;
        if (kind === 'toggle' || kind === 'open-child') {
          ST.expanded[id] = !ST.expanded[id];
          if (ST.expanded[id] && (!ST.detail[id] || ST.detail[id].status === 'error')) {
            loadDetail(id).then(function () { U.paintView(); });
            U.paintView();
          } else U.paintView();
          return;
        }
        if (kind === 'reload-detail') { loadDetail(id).then(function () { U.paintView(); }); return; }
        if (kind === 'result') {
          var task = findByTask(id);
          var detail = (ST.detail[id] && ST.detail[id].data) || null;
          var page = (task && task.result_page) || (detail && detail.result_page);
          var ttype = (task && task.type) || (detail && detail.type) || '';
          var isStrategy = ttype === 'strategy_run' || page === '#strategylab';
          if (isStrategy) {
            var rid = (task && task.request_id) || (detail && detail.request_id) || '';
            var ver = snapshotVer(task) || snapshotVer(detail) || '';
            var openStrategy = function (r2, v2) {
              if (!has(r2) || !has(v2)) { U.toast('任务缺少策略运行号/结果版本，无法定位结果，请在任务详情核对'); return; }
              /* 透传任务中心当前页签与筛选，返回原任务时据此恢复；不改变 rid/version 深链契约 */
              var qs = ['request_id=' + encodeURIComponent(r2), 'version=' + encodeURIComponent(v2), 'fresh=1',
                'from=taskhub', 'task_id=' + encodeURIComponent(id)];
              if (ST.tab) qs.push('tab=' + encodeURIComponent(ST.tab));
              if (ST.filt.type) qs.push('type=' + encodeURIComponent(ST.filt.type));
              if (ST.filt.status) qs.push('status=' + encodeURIComponent(ST.filt.status));
              if (ST.filt.trigger) qs.push('trigger=' + encodeURIComponent(ST.filt.trigger));
              if (ST.filt.q) qs.push('q=' + encodeURIComponent(ST.filt.q));
              var url = '策略共建页.html?' + qs.join('&');
              global.location.assign(url);
            };
            if (!has(rid) || !has(ver)) {
              /* 列表/详情快照未带全：回读任务详情补取 request_id 与快照版本，不硬跳 */
              loadDetail(id).then(function () {
                var dd = (ST.detail[id] && ST.detail[id].data) || null;
                openStrategy((dd && dd.request_id) || rid, snapshotVer(dd) || ver);
              }).catch(function () { openStrategy(rid, ver); });
              return;
            }
            openStrategy(rid, ver);
            return;
          }
          if (!has(page)) { U.toast('该任务没有登记结果页面'); return; }
          routeGo(page);
          return;
        }
        if (kind === 'retry') {
          if (!global.confirm('重试该任务？将生成新的尝试，已成功步骤不重算。')) return;
          req(TASKS + '/' + encodeURIComponent(id) + '/retry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
            .then(function (r) {
              if (r.ok) U.toast('已受理重试：' + ((r.data && r.data.task_id) || id));
              else U.toast('重试未执行（HTTP ' + r.status + '）：' + r.error);
              return refresh(id);
            });
          return;
        }
        if (kind === 'cancel') {
          if (!global.confirm('终止该任务？等待中的任务将被终止且不执行计算。')) return;
          req(TASKS + '/' + encodeURIComponent(id) + '/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
            .then(function (r) {
              if (r.ok) U.toast('已终止：' + id);
              else U.toast('终止未执行（HTTP ' + r.status + '）：' + r.error);
              return refresh(id);
            });
          return;
        }
      }
      var row = e.target.closest('[data-throw]');
      if (row) {
        var rid = row.getAttribute('data-throw');
        ST.expanded[rid] = !ST.expanded[rid];
        if (ST.expanded[rid] && (!ST.detail[rid] || ST.detail[rid].status === 'error')) {
          loadDetail(rid).then(function () { U.paintView(); });
          U.paintView();
        } else U.paintView();
      }
    });
  }
  function findByTask(id) {
    return ST.list.items.filter(function (x) { return x.task_id === id; })[0] ||
      (ST.detail[id] && ST.detail[id].data) || null;
  }
  function refresh(id) {
    return Promise.all([loadList(false), loadCounts(), id ? loadDetail(id) : Promise.resolve()])
      .then(function () { U.paintView(); });
  }

  /* ==================== #taskhub?task=<task_id> 定位展开 ==================== */
  /* 列表就绪后再判定：在列表内则展开定位该行；不在列表则就地展示详情面板。
     列表未就绪时直接返回，由 ensure 取数完成后的回调再次进入，避免在空列表上重入。 */
  function evaluateFocus() {
    var id = ST.focus.id;
    if (!id) return;
    if (ST.list.status !== 'ready') return;
    var inList = ST.list.items.some(function (x) { return x.task_id === id; });
    if (inList) {
      ST.expanded[id] = true;
      ST.focus.status = 'ready';   /* 已在列表内定位：置非 idle，守卫后续重渲染不再重入 */
      if (!ST.detail[id] || ST.detail[id].status === 'error') {
        loadDetail(id).then(function () { U.paintView(); scrollFocus(id); });
      } else { U.paintView(); }
      scrollFocus(id);
      return;
    }
    /* 不在列表：就地展示详情面板；已有 ready 数据不重复拉取 */
    if (ST.focus.status === 'ready' && ST.focus.data) { scrollFocus(id); return; }
    ST.focus.status = 'loading'; ST.focus.data = null; ST.focus.error = '';
    U.paintView();
    loadDetail(id).then(function (d) {
      if (d.status === 'ready') { ST.focus.status = 'ready'; ST.focus.data = d.data; ST.detail[id] = d; }
      else { ST.focus.status = 'error'; ST.focus.data = null; ST.focus.error = d.error; }
      U.paintView(); scrollFocus(id);
    });
  }
  /* 从地址恢复页签与筛选（返回原任务 / 前进后退 / 刷新场景）；空值表示「全部」，允许清空 */
  function restoreFromHash() {
    var qp = (U.queryParams && typeof U.state.query === 'string') ? U.queryParams(U.state.query) : {};
    if (Object.prototype.hasOwnProperty.call(qp, 'tab')) ST.tab = (qp.tab === 'schedule') ? 'schedule' : 'run';
    ['type', 'status', 'trigger', 'q'].forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(qp, k)) ST.filt[k] = qp[k] || '';
    });
  }
  function focusFromHash() {
    var qp = (U.queryParams && typeof U.state.query === 'string') ? U.queryParams(U.state.query) : {};
    var id = qp.task || '';
    if (!id) {
      if (ST.focus.id) ST.focus = { id: '', status: 'idle', data: null, error: '' };
      return;
    }
    /* 守卫：同一任务一旦已进入定位（loading/ready/error）就不在重渲染时重入；仅换 task id 才重新发起。
       after() 在每次渲染后都会回调本函数，若不在此拦截，已提交的定位会被反复重置。 */
    if (ST.focus.id === id && ST.focus.status !== 'idle') return;
    ST.focus.id = id;
    evaluateFocus();
  }
  function scrollFocus(id) {
    setTimeout(function () {
      var sel = '[data-throw="' + t(id).replace(/["\\]/g, '\\$&') + '"]';
      var el = U.$(sel) || U.$('#th-focus-card');
      if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: 'center' }); } catch (e) { } }
    }, 80);
  }
  function focusPanelHtml() {
    var f = ST.focus, id = f.id;
    if (f.status === 'loading') {
      return '<div class="th-card" id="th-focus-card"><div class="th-empty">正在定位任务 <code>' + esc(id) + '</code>…</div></div>';
    }
    if (f.status === 'error') {
      return '<div class="th-card" id="th-focus-card"><div class="th-empty"><b>未找到任务 ' + esc(id) + '</b><br>' +
        esc(f.error || '任务不存在或详情不可用') + '。本页只展示服务端返回的真实任务记录，不补造演示任务。</div></div>';
    }
    if (f.status === 'ready' && f.data) {
      return '<div class="th-card" id="th-focus-card"><div class="th-row expanded" data-throw="' + esc(id) + '">' +
        '<div class="th-main"><span class="th-name">已定位：' + esc(f.data.title || id) + '</span>' +
        '<span class="th-sub">由地址定位键 task=' + esc(id) + ' 进入；列表中未出现该任务，详情就地展示。</span></div></div>' +
        detailHtml(f.data) + '</div>';
    }
    return '';
  }

  /* ==================== 视图注册 ==================== */
  U.register('taskhub', {
    title: '任务中心', crumb: 'AI采购与供应链策略平台 · 统一任务中心（运行任务 / 调度计划）',
    tabs: [{ id: 'run', label: '运行任务' }, { id: 'schedule', label: '调度计划' }],
    render: function (params, tab) {
      ST.tab = (tab === 'schedule') ? 'schedule' : 'run';
      ensure(false);
      var head = U.pageHead({
        title: '任务中心',
        tags: [U.tag('统一任务中心', 'b')],
        brief: '所有耗时与后台动作的统一入口：查询与结果回各自页面，执行在后台。',
        noteLabel: 'ⓘ 口径与归属',
        longNote: '职责：任务中心只负责「运行与调度」——发起后的跟踪、重试与终止；结果的确认、采用、定版留在业务页面。<br><br>' +
          '<b>状态口径</b>：列表以业务状态主显示，技术状态在详情中保留原值；进度按已完成步骤数计算，不造平滑百分比。<br>' +
          '<b>数据边界</b>：本页只读真实任务记录，空库即空态；未接入的任务类型只保留契约位，调用时明确报不支持。'
      });
      if (!enabled()) {
        return head + '<div class="th-deg">当前以文件方式打开：浏览器不允许读取任务接口，未展示任何任务。请通过本机 HTTP 入口访问。</div>';
      }
      var toolbar = '<div class="th-toolbar">' + tabHtml() + overviewHtml() + '<span class="th-spacer"></span>' +
        '<button class="th-btn" id="th-engines">引擎状态与配置归属</button></div>';
      var body = ST.tab === 'schedule'
        ? scheduleHtml()
        : (filterHtml() + listHtml());
      return head + toolbar + body;
    },
    after: function (host) {
      hook();
      /* 直链 / 前进后退 / 刷新：先按地址恢复页签与筛选，再按 task= 定位并展开该任务 */
      restoreFromHash();
      ensure(false).then(function () { focusFromHash(); });
      var q = U.$('#th-q', host);
      if (q) {
        var timer = null;
        q.oninput = function () {
          ST.filt.q = q.value;
          clearTimeout(timer);
          timer = setTimeout(function () { loadList(false).then(function () { U.paintView(); }); }, 260);
        };
      }
      var st = U.$('#th-status', host);
      if (st) st.onchange = function () { ST.filt.status = st.value; loadList(false).then(function () { U.paintView(); }); };
      var tg = U.$('#th-trigger', host);
      if (tg) tg.onchange = function () { ST.filt.trigger = tg.value; loadList(false).then(function () { U.paintView(); }); };
      var rl = U.$('#th-reload', host);
      if (rl) rl.onclick = function () { ensure(true); };
      var more = U.$('#th-more', host);
      if (more) more.onclick = function () { loadList(true).then(function () { U.paintView(); }); };
      var en = U.$('#th-engines', host);
      if (en) en.onclick = openEngines;
    }
  });
  hook();
  global.TASKHUB = { state: ST, load: loadList, counts: loadCounts, detail: loadDetail, engines: loadEngines };
})(window);
