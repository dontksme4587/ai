/* 自动化任务管理 · 原型 · 演示会话数据读取层（demo-session.js）
 * 数据来源：同源相对接口 GET /demo/v1/state（由 01 演示服务提供；仅 01 写状态）。
 * 本页只读投影：不调用 POST /demo/v1/action、不请求任何旧真实服务端口、不轮询、不启动定时器/真实作业。
 * 重读时机：初载、重新激活（visibilitychange / pageshow / focus）、父窗口消息 {type:'demo.changed',revision}、手动“重读”。
 * 事件归并：按 seq 升序；同一 event_id 取最大 seq 为当前状态并保留历史（同 ID 按序归并、不覆盖旧 seq）；
 *           重复送达只计一次，不重复计数（事件数按 event_id 去重，作业数按 job_id / operation_id 去重，汇总取最新事件）。
 */
(function () {
  'use strict';
  const A = window.ATP;
  if (!A) return;
  const P = A.presets || {};
  const API_STATE = '/demo/v1/state';
  const DECISIVE = ['succeeded', 'failed', 'cancelled'];

  const S = (A.ds = {
    status: 'idle',        // idle | loading | ok | error
    error: '', httpStatus: 0,
    state: null,           // 最近一次成功读取的原始 state
    loadedAt: null, loadedClock: '', loadedRevision: null,
    merge: { rawCount: 0, validCount: 0, uniqueCount: 0, dupCount: 0, invalidCount: 0 },
    events: [],            // 归并后事件（当前状态，按 seq 升序）
    rawEvents: [],
    jobs: [], jobByKey: {}, jobByOp: {}, opEvents: {},
    flows: {}, triggers: [], schedules: [], monitorEnabled: false, enableEvents: [], monitorEvents: [],
    summary: { checks: [] },
    verifications: {},     // operation_id -> { at, clock, result, short, latestSeq, receipt_id }
    fetchCount: 0, lastReason: '', lastRefreshStartAt: 0, booted: false,
    link: { tab: '', op: '', trace: '' }
  });
  const inflight = { p: null, again: false };

  /* ---------- 基础工具 ---------- */
  function str(v) { return (v === undefined || v === null) ? '' : String(v).trim(); }
  function num(v) {
    if (typeof v === 'number' && isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v))) return Number(v);
    return undefined;
  }
  function esc(v) { return A.esc === undefined ? String(v) : A.esc(v); }
  function normStatus(s) { s = str(s).toLowerCase(); return s || 'pending'; }
  function payloadOf(ev) {
    const p = ev && ev.payload;
    if (p === undefined || p === null) return {};
    if (typeof p === 'string') { try { const o = JSON.parse(p); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : { _text: p }; } catch (e) { return { _text: p }; } }
    return (typeof p === 'object' && !Array.isArray(p)) ? p : { _value: p };
  }
  function jsonText(v) { try { return JSON.stringify(v === undefined ? null : v, null, 2); } catch (e) { return String(v); } }
  function deepFind(obj, keys) {
    if (!obj || typeof obj !== 'object') return { v: undefined };
    const q = [[obj, 0]];
    while (q.length) {
      const it = q.shift(), o = it[0], d = it[1];
      if (!o || typeof o !== 'object' || d > 4) continue;
      for (let i = 0; i < keys.length; i++) {
        if (Object.prototype.hasOwnProperty.call(o, keys[i]) && o[keys[i]] !== undefined && o[keys[i]] !== null) {
          return { v: o[keys[i]], key: keys[i] };
        }
      }
      if (!Array.isArray(o)) Object.keys(o).forEach(function (k) { const x = o[k]; if (x && typeof x === 'object') q.push([x, d + 1]); });
    }
    return { v: undefined };
  }
  function wk(v) {
    if (v === null || v === undefined) return '';
    const m = String(v).toUpperCase().match(/W\s*(\d{1,2})/);
    if (m) return 'W' + Number(m[1]);
    const m2 = String(v).match(/^(?:2026)?[-_/]?(\d{1,2})$/);
    if (m2) return 'W' + Number(m2[1]);
    return String(v).trim().toUpperCase();
  }

  /* ---------- 契约读取 ---------- */
  async function fetchState() {
    const init = { method: 'GET', cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) init.signal = AbortSignal.timeout(8000);
    const res = await fetch(API_STATE, init);
    if (!res.ok) { const err = new Error('HTTP ' + res.status); err.http = res.status; throw err; }
    const txt = await res.text();
    try { return JSON.parse(txt); } catch (e) { const err = new Error('GET ' + API_STATE + ' 返回不是合法 JSON'); err.format = true; throw err; }
  }
  function validate(st) {
    if (!st || typeof st !== 'object' || Array.isArray(st)) return '返回不是 JSON 对象';
    const miss = [];
    if (typeof st.session_id !== 'string' || !st.session_id) miss.push('session_id');
    if (typeof st.revision !== 'number' || !isFinite(st.revision)) miss.push('revision(number)');
    if (typeof st.clock !== 'string' || !st.clock) miss.push('clock');
    if (!Array.isArray(st.events)) miss.push('events(array)');
    if (miss.length) return '演示会话状态缺少或非法字段：' + miss.join('、');
    return '';
  }

  /* ---------- 事件归并（同 ID 按序归并、保留历史；重复送达不重复计数） ---------- */
  function mergeEvents(raw) {
    const list = Array.isArray(raw) ? raw : [];
    const valid = [];
    let invalid = 0;
    list.forEach(function (e, i) {
      if (!e || typeof e !== 'object' || !str(e.event_id)) { invalid++; return; }
      valid.push({ e: e, i: i, seq: (e.seq !== undefined && isFinite(Number(e.seq))) ? Number(e.seq) : (i + 1) });
    });
    valid.sort(function (a, b) { return a.seq - b.seq || a.i - b.i; });
    const groups = new Map();
    valid.forEach(function (v) {
      const id = str(v.e.event_id);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(v);
    });
    const merged = [];
    let dupCount = 0;
    groups.forEach(function (arr, id) {
      const hist = arr.map(function (x) {
        const e = x.e;
        return { event_id: id, seq: x.seq, scenario: str(e.scenario), trace_id: str(e.trace_id), phase: str(e.phase), status: normStatus(e.status), at: str(e.at), summary: str(e.summary), payload: e.payload };
      });
      const cur = hist[hist.length - 1];
      const absorbed = hist.length - 1;
      dupCount += absorbed;
      const m = Object.assign({}, cur, { _event_id: id, _seq: cur.seq, _history: hist, _dup: absorbed });
      m._p = payloadOf(m);
      merged.push(m);
    });
    merged.sort(function (a, b) { return a._seq - b._seq || String(a.at || '').localeCompare(String(b.at || '')) || String(a._event_id).localeCompare(String(b._event_id)); });
    return { merged: merged, rawCount: list.length, validCount: valid.length, uniqueCount: merged.length, dupCount: dupCount, invalidCount: invalid };
  }

  /* ---------- 输出派生（只读；多别名容错；找不到可识别字段返回 null，不猜测数值） ---------- */
  function deriveCap(out) {
    if (!out || typeof out !== 'object') return null;
    let perWeek, total, weeks, arrivalWeeks, startWeeks, firstStart, mode;
    const fPer = deepFind(out, ['extra_per_week', 'weekly_extra', 'extra_qty_per_week', 'increment_per_week', 'per_week_extra', 'increment_weekly', 'extra_per_week_qty']);
    if (fPer.v !== undefined && typeof fPer.v !== 'object') perWeek = num(fPer.v);
    const fTotal = deepFind(out, ['extra_total', 'total_extra', 'increment_total', 'total_increment']);
    if (fTotal.v !== undefined && typeof fTotal.v !== 'object') total = num(fTotal.v);
    const fWeeks = deepFind(out, ['accumulate_weeks', 'accumulation_weeks', 'extra_weeks', 'weeks_needed']);
    if (fWeeks.v !== undefined && typeof fWeeks.v !== 'object') weeks = num(fWeeks.v);
    const fArr = deepFind(out, ['arrival_weeks', 'inbound_weeks', 'extra_arrival_weeks', 'stock_weeks', 'arrive_weeks', 'inbound_plan']);
    if (Array.isArray(fArr.v)) arrivalWeeks = fArr.v.map(function (x) { return typeof x === 'string' ? x : (x && (x.week_label || x.week || x.label)) || ''; }).filter(Boolean);
    const fFirst = deepFind(out, ['first_start', 'first_start_week', 'latest_first_start', 'latest_start_week', 'first_batch_week', 'first_start_label']);
    if (fFirst.v !== undefined && typeof fFirst.v !== 'object') firstStart = fFirst.v;
    const fStarts = deepFind(out, ['start_weeks', 'batch_start_weeks']);
    if (Array.isArray(fStarts.v)) startWeeks = fStarts.v.map(function (x) { return typeof x === 'string' ? x : (x && (x.week_label || x.week)) || ''; }).filter(Boolean);
    const fMode = deepFind(out, ['peak_mode', 'assumption']);
    if (fMode.v !== undefined && typeof fMode.v !== 'object') mode = String(fMode.v);
    const fRows = deepFind(out, ['weekly', 'weeks_detail', 'rows', 'by_week']);
    if (Array.isArray(fRows.v)) {
      const parsed = fRows.v.map(function (r) {
        if (!r || typeof r !== 'object') return null;
        const week = r.week_label || r.week || r.label;
        const extra = num(r.extra !== undefined ? r.extra : (r.extra_qty !== undefined ? r.extra_qty : (r.increment !== undefined ? r.increment : (r.extra_inbound !== undefined ? r.extra_inbound : r.inbound))));
        const start = num(r.start !== undefined ? r.start : r.start_qty);
        return week ? { week: week, extra: extra, start: start } : null;
      }).filter(Boolean);
      const nz = parsed.filter(function (r) { return r.extra !== undefined && r.extra > 0; });
      if (arrivalWeeks === undefined && nz.length) arrivalWeeks = nz.map(function (r) { return r.week; });
      if (perWeek === undefined && nz.length) { const vals = Array.from(new Set(nz.map(function (r) { return r.extra; }))); if (vals.length === 1) perWeek = vals[0]; }
      if (total === undefined && nz.length) total = nz.reduce(function (s, r) { return s + r.extra; }, 0);
      if (weeks === undefined && nz.length) weeks = nz.length;
      if (startWeeks === undefined) { const st = parsed.filter(function (r) { return r.start !== undefined && r.start > 0; }); if (st.length) startWeeks = st.map(function (r) { return r.week; }); }
    }
    if (weeks === undefined && arrivalWeeks && arrivalWeeks.length) weeks = arrivalWeeks.length;
    const d = { perWeek: perWeek, total: total, weeks: weeks, arrivalWeeks: arrivalWeeks, startWeeks: startWeeks, firstStart: firstStart, mode: mode };
    if (d.perWeek === undefined && d.total === undefined && d.weeks === undefined && !d.arrivalWeeks && !d.firstStart && !d.startWeeks) return null;
    return d;
  }
  function deriveBatch(out) {
    if (!out || typeof out !== 'object') return null;
    let batches = [], opening, ending, note;
    const fB = deepFind(out, ['batches', 'lots', 'batch_plan', 'batches_plan', 'start_batches', 'start_plan', 'weekly_start', 'batch_start']);
    let bv = fB.v;
    if (bv && typeof bv === 'object' && !Array.isArray(bv)) bv = Object.keys(bv).map(function (k) { return { week_label: k, qty: bv[k] }; });
    if (Array.isArray(bv)) {
      batches = bv.map(function (x) {
        if (!x || typeof x !== 'object') return null;
        const week = x.week_label || x.week || x.start_week || x.label || '';
        const qty = num(x.qty !== undefined ? x.qty : (x.quantity !== undefined ? x.quantity : (x.start_qty !== undefined ? x.start_qty : (x.start !== undefined ? x.start : x.qty_start))));
        return (week || qty !== undefined) ? { week: String(week || ''), qty: qty === undefined ? '—' : qty } : null;
      }).filter(Boolean).filter(function (b) { const n = num(b.qty); return n === undefined ? true : n > 0; });
    }
    const fO = deepFind(out, ['opening_used', 'opening_deduct', 'opening_deducted', 'opening_available', 'opening_qty', 'opening', 'initial_stock', 'opening_stock']);
    if (fO.v !== undefined && typeof fO.v !== 'object') opening = num(fO.v);
    const fE = deepFind(out, ['ending_inventory', 'ending_stock', 'ending', 'remaining', 'closing', 'end_qty']);
    if (fE.v !== undefined && typeof fE.v !== 'object') ending = num(fE.v);
    if (ending === undefined) {
      const fE2 = deepFind(out, ['ending_by_week', 'ending_series']);
      if (Array.isArray(fE2.v) && fE2.v.length) { const last = fE2.v[fE2.v.length - 1]; ending = num(last && typeof last === 'object' ? (last.ending !== undefined ? last.ending : last.qty) : last); }
    }
    const fN = deepFind(out, ['note', 'risk', 'exception']);
    if (typeof fN.v === 'string') note = fN.v;
    if (!batches.length && opening === undefined && ending === undefined) return null;
    return { batches: batches, opening: opening, ending: ending, note: note };
  }
  function deriveBom(out) {
    if (!out || typeof out !== 'object') return null;
    const g = deepFind(out, ['gross_qty', 'gross_requirement', 'component_gross', 'gross_need', 'gross']);
    const p = deepFind(out, ['per_unit', 'usage_per_unit', 'qty_per_unit', 'usage', 'dosage']);
    const c = deepFind(out, ['component', 'component_code', 'component_name', 'component_desc']);
    const b = deepFind(out, ['batch_qty', 'batch_size', 'batch_quantity']);
    const d = {
      gross: num(g.v), perUnit: num(p.v),
      component: (c.v !== undefined && typeof c.v !== 'object') ? String(c.v) : '',
      batchSize: num(b.v)
    };
    if (d.gross === undefined && d.perUnit === undefined) return null;
    return d;
  }
  function deriveOrder(out) {
    if (!out || typeof out !== 'object') return null;
    const n = deepFind(out, ['net_requirement', 'net_need', 'net_qty', 'net_requirement_qty', 'net']);
    const o = deepFind(out, ['confirmed_orders', 'orders', 'order_due', 'due_orders']);
    const op = deepFind(out, ['opening_used', 'opening_deduct', 'opening_available', 'opening_qty', 'initial_stock']);
    const e = deepFind(out, ['ending_inventory', 'ending', 'remaining', 'closing']);
    let orders;
    if (Array.isArray(o.v)) {
      orders = o.v.map(function (x) {
        if (x && typeof x === 'object') return { week: x.week_label || x.week || '', qty: num(x.qty !== undefined ? x.qty : x.quantity) };
        const q = num(x); return q === undefined ? null : { qty: q };
      }).filter(function (x) { return x && x.qty !== undefined; });
    } else if (o.v !== undefined && typeof o.v !== 'object') orders = num(o.v);
    const d = { net: (n.v !== undefined && typeof n.v !== 'object') ? num(n.v) : undefined, orders: orders, opening: (op.v !== undefined && typeof op.v !== 'object') ? num(op.v) : undefined, ending: (e.v !== undefined && typeof e.v !== 'object') ? num(e.v) : undefined };
    if (d.net === undefined && d.orders === undefined && d.opening === undefined && d.ending === undefined) return null;
    return d;
  }
  const DERIVERS = { cap: deriveCap, batch: deriveBatch, bom: deriveBom, order: deriveOrder };

  /* ---------- 投影 ---------- */
  function latestWith(events, fn) {
    for (let i = events.length - 1; i >= 0; i--) {
      const ev = events[i];
      let v;
      try { v = fn(ev._p || payloadOf(ev), ev); } catch (e) { v = undefined; }
      if (v !== undefined && v !== null) return { ev: ev, value: v };
    }
    return null;
  }
  function receiptOf(ev) {
    const p = ev._p || payloadOf(ev);
    const rid = str(p.receipt_id);
    const rc = (p.receipt && typeof p.receipt === 'object') ? p.receipt : null;
    const rstat = str(p.receipt_status || (rc && rc.status) || '');
    if (!rid && !rc && !rstat) return null;
    return {
      event_id: ev._event_id, seq: ev._seq, at: ev.at || '', status: normStatus(ev.status),
      receipt_id: rid || str(rc && (rc.receipt_id || rc.id)), receipt_status: rstat,
      receipt: rc || (p.receipt !== undefined ? p.receipt : null),
      evidence: p.evidence !== undefined ? p.evidence : null, verified: p.verified === true
    };
  }
  function isMonitorish(ev) {
    const p = ev._p || payloadOf(ev);
    const tid = str(p.template_id || p.template);
    if (p.track === false || p.monitor === false) return false; // 显式未配置跟踪：不因摘要措辞误判为监控启用
    if (tid === 'tpl-monitor-weekly') return true;
    if (p.monitor === true || p.track === true) return true;
    if (p.schedule === 'weekly' || p.schedule === 'monitor') return true;
    const blob = [tid, p.template_name, p.task_id, p.task_name, p.kind, p.capability_id, p.step_id, p.name, ev.summary].filter(Boolean).join(' ').toLowerCase();
    return /monitor|监控|跟踪|实绩/.test(blob);
  }

  function buildJobs(merged, defaultScenario) {
    const groups = new Map();
    merged.forEach(function (ev) {
      const p = ev._p || payloadOf(ev);
      const jobId = str(p.job_id);
      const opId = str(p.operation_id);
      if (!jobId && !opId) return; // 无 job/operation 编号的步骤不是自动化作业（不伪造）
      if (!ev.scenario && defaultScenario) ev.scenario = defaultScenario;
      const key = jobId ? ('job:' + jobId) : ('op:' + opId);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(ev);
    });
    const jobs = [];
    const jobByKey = {}, jobByOp = {}, opEvents = {};
    merged.forEach(function (ev) {
      const p = ev._p || payloadOf(ev);
      const op = str(p.operation_id);
      if (op) {
        if (!opEvents[op]) opEvents[op] = { op: op, events: [] };
        opEvents[op].events.push(ev);
      }
    });
    groups.forEach(function (evs, key) {
      evs.sort(function (a, b) { return a._seq - b._seq; });
      const latest = evs[evs.length - 1];
      const lp = latest._p || payloadOf(latest);
      // 操作号分组（保留顺序）
      const opsMap = new Map();
      evs.forEach(function (ev) {
        const op = str((ev._p || {}).operation_id);
        if (!op) return;
        if (!opsMap.has(op)) opsMap.set(op, { operation_id: op, events: [], firstSeq: ev._seq, lastSeq: ev._seq, status: normStatus(ev.status) });
        const o = opsMap.get(op); o.events.push(ev); o.lastSeq = ev._seq; o.status = normStatus(ev.status);
      });
      const operations = Array.from(opsMap.values());
      const jobId = str(lp.job_id) || str((evs.find(function (e) { return str((e._p || {}).job_id); }) || { _p: {} })._p.job_id) || '';
      const primaryOp = operations.length ? operations[operations.length - 1].operation_id : str(lp.operation_id);
      // 模板：优先最新事件，其次此前任一事件
      let tpl = null;
      for (let i = evs.length - 1; i >= 0 && !tpl; i--) tpl = P.matchTemplate ? P.matchTemplate(evs[i]) : null;
      const firstP = evs[0]._p || {};
      const meta = {
        scenario: latest.scenario || firstP.scenario || defaultScenario || '',
        trace_id: str(lp.trace_id) || latest.trace_id || str(firstP.trace_id),
        material: str(lp.material) || str(firstP.material),
        plant: str(lp.plant) || str(firstP.plant),
        vendor: str(lp.vendor) || str(firstP.vendor),
        week_label: str(lp.week_label) || str(firstP.week_label),
        plan_version: str(lp.plan_version) || str(firstP.plan_version),
        strategy_id: str(lp.strategy_id) || str(firstP.strategy_id),
        revision_no: (lp.revision_no !== undefined ? lp.revision_no : firstP.revision_no),
        flow_run_id: str(lp.flow_run_id) || str(firstP.flow_run_id),
        step_id: str(lp.step_id) || str(firstP.step_id),
        capability_id: str(lp.capability_id) || str(firstP.capability_id),
        instance_id: str(lp.instance_id) || str(firstP.instance_id)
      };
      // 任一事件带 flow_run_id / step_id 视为编排步骤产生的底层作业
      const orchestrated = evs.some(function (e) { const p = e._p || {}; return !!(str(p.flow_run_id) || str(p.step_id)); });
      const inputs = latestWith(evs, function (p) { return (p.inputs !== undefined && p.inputs !== null) ? p.inputs : undefined; });
      const outputs = latestWith(evs, function (p) { return (p.outputs !== undefined && p.outputs !== null) ? p.outputs : undefined; });
      const evidence = latestWith(evs, function (p) { return (p.evidence !== undefined && p.evidence !== null) ? p.evidence : undefined; });
      const receipts = [];
      evs.forEach(function (ev) { const r = receiptOf(ev); if (r) receipts.push(r); });
      const status = normStatus(latest.status);
      const unknownNow = status === 'unknown' || str(lp.receipt_status) === 'unknown';
      // 曾出现回执未知（任一事件）；其后同操作号更高 seq 的决定性状态/回执即“已核实”的结果（只读回查，不重试、不重发）
      let lastUnknownEv = null;
      for (let i = evs.length - 1; i >= 0; i--) {
        const ue = evs[i], up = ue._p || {};
        if (normStatus(ue.status) === 'unknown' || str(up.receipt_status) === 'unknown') { lastUnknownEv = ue; break; }
      }
      let verifiedBy = null;
      if (lastUnknownEv) {
        const uOp = str((lastUnknownEv._p || {}).operation_id);
        verifiedBy = evs.find(function (e) {
          if (e._seq <= lastUnknownEv._seq) return false;
          const p = e._p || {};
          if (uOp && str(p.operation_id) && str(p.operation_id) !== uOp) return false;
          return DECISIVE.indexOf(normStatus(e.status)) >= 0 || !!str(p.receipt_id) || (p.receipt && typeof p.receipt === 'object') || p.verified === true;
        }) || null;
      }
      const priorUnknown = !!lastUnknownEv;
      const verified = !!verifiedBy;
      const unknownPending = (unknownNow || priorUnknown) && !verified;
      const rawCount = evs.reduce(function (n, e) { return n + 1 + (e._dup || 0); }, 0);
      const job = {
        key: key, job_id: jobId, operation_ids: operations.map(function (o) { return o.operation_id; }),
        primary_op: primaryOp, operations: operations,
        events: evs, latest: latest, history: evs,
        scenario: meta.scenario, trace_id: meta.trace_id, material: meta.material, plant: meta.plant, vendor: meta.vendor,
        week_label: meta.week_label, plan_version: meta.plan_version, strategy_id: meta.strategy_id, revision_no: meta.revision_no,
        flow_run_id: meta.flow_run_id, step_ids: Array.from(new Set(evs.map(function (e) { return str((e._p || {}).step_id); }).filter(Boolean))),
        capability_id: meta.capability_id, instance_id: meta.instance_id,
        template: tpl, templateId: tpl ? tpl.id : '', templateName: tpl ? tpl.name : (latest.phase ? (P.PHASES[latest.phase] || latest.phase) : '未归类动作'),
        phase: str(latest.phase), status: status, orchestrated: orchestrated,
        inputEv: inputs ? inputs.ev : null, inputs: inputs ? inputs.value : undefined,
        outputEv: outputs ? outputs.ev : null, outputs: outputs ? outputs.value : undefined,
        evidence: evidence ? evidence.value : undefined, evidenceEv: evidence ? evidence.ev : null,
        receipts: receipts, unknown: unknownPending, verified: verified, priorUnknown: priorUnknown, verifiedBy: verifiedBy || null,
        firstAt: evs[0].at || '', lastAt: latest.at || '',
        firstSeq: evs[0]._seq, lastSeq: latest._seq,
        mergeCount: { unique: evs.length, raw: rawCount, absorbed: rawCount - evs.length }
      };
      jobs.push(job);
      jobByKey[key] = job;
      operations.forEach(function (o) {
        if (jobByOp[o.operation_id] === undefined) jobByOp[o.operation_id] = key;
        if (opEvents[o.operation_id]) opEvents[o.operation_id].jobKey = key;
      });
    });
    jobs.sort(function (a, b) { return b.lastSeq - a.lastSeq; });
    return { jobs: jobs, jobByKey: jobByKey, jobByOp: jobByOp, opEvents: opEvents };
  }

  function buildFlows(merged) {
    const flows = {};
    merged.forEach(function (ev) {
      const p = ev._p || {};
      const fr = str(p.flow_run_id);
      if (!fr) return;
      if (!flows[fr]) flows[fr] = { flow_run_id: fr, events: [], jobIds: [], stepIds: [], phases: [], scenarios: [], traces: [], firstAt: ev.at || '', lastAt: ev.at || '' };
      const f = flows[fr];
      f.events.push(ev);
      if (p.job_id && f.jobIds.indexOf(str(p.job_id)) < 0) f.jobIds.push(str(p.job_id));
      if (p.step_id && f.stepIds.indexOf(str(p.step_id)) < 0) f.stepIds.push(str(p.step_id));
      if (ev.phase && f.phases.indexOf(ev.phase) < 0) f.phases.push(ev.phase);
      if (ev.scenario && f.scenarios.indexOf(ev.scenario) < 0) f.scenarios.push(ev.scenario);
      if (ev.trace_id && f.traces.indexOf(ev.trace_id) < 0) f.traces.push(ev.trace_id);
      if (ev.at && (!f.firstAt || ev.at < f.firstAt)) f.firstAt = ev.at;
      if (ev.at && (!f.lastAt || ev.at > f.lastAt)) f.lastAt = ev.at;
    });
    return flows;
  }

  function buildTriggers(merged) {
    const monEvents = merged.filter(function (ev) { return ev.phase === 'monitor'; });
    const groups = new Map();
    monEvents.forEach(function (ev) {
      const p = ev._p || {};
      const w = str(p.week_label) || str(p.week);
      const fr = str(p.flow_run_id);
      const key = (w || ('seq:' + ev._seq)) + '|' + fr;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(ev);
    });
    const triggers = [];
    groups.forEach(function (evs, key) {
      evs.sort(function (a, b) { return a._seq - b._seq; });
      const cur = evs[evs.length - 1], first = evs[0], p = cur._p || {};
      const rawCount = evs.reduce(function (n, e) { return n + 1 + (e._dup || 0); }, 0);
      triggers.push({
        key: key, week_label: str(p.week_label) || str(p.week) || '—',
        at: cur.at || '', firstAt: first.at || '', status: normStatus(cur.status), summary: cur.summary || '',
        flow_run_id: str(p.flow_run_id), job_id: str(p.job_id), operation_id: str(p.operation_id),
        receipt_id: str(p.receipt_id), receipt_status: str(p.receipt_status), receipt: p.receipt !== undefined ? p.receipt : null,
        evidence: p.evidence !== undefined ? p.evidence : null, outputs: p.outputs !== undefined ? p.outputs : undefined,
        inputs: p.inputs !== undefined ? p.inputs : undefined,
        event_id: cur._event_id, seq: cur._seq, scenario: cur.scenario || '', trace_id: cur.trace_id || '',
        history: evs, mergeCount: { unique: evs.length, raw: rawCount }, absorbed: rawCount - evs.length
      });
    });
    triggers.sort(function (a, b) { return b.seq - a.seq; });
    return { triggers: triggers, monitorEvents: monEvents };
  }

  function latestForTemplate(merged, scenario, templateId) {
    for (let i = merged.length - 1; i >= 0; i--) {
      const ev = merged[i];
      if (scenario && ev.scenario && ev.scenario !== scenario) continue;
      const t = P.matchTemplate ? P.matchTemplate(ev) : null;
      if (!t || t.id !== templateId) continue;
      const p = ev._p || {};
      if (p.outputs === undefined || p.outputs === null) continue;
      return ev;
    }
    return null;
  }
  function buildSummary(merged) {
    const list = (P.EXPECT || []).map(function (exp) {
      const ev = latestForTemplate(merged, exp.scenario, exp.templateId);
      let derived = null, actualText = '', ok = null;
      if (ev) {
        derived = (DERIVERS[exp.kind] || function () { return null; })((ev._p || {}).outputs);
        actualText = derived ? (exp.text ? exp.text(derived) : jsonText(derived)) : '';
        ok = derived ? exp.check(derived) : null;
      }
      return {
        key: exp.key, scenario: exp.scenario, templateId: exp.templateId, kind: exp.kind,
        title: exp.title, expected: exp.expected, actualText: actualText, derived: derived, ok: ok,
        event: ev ? { event_id: ev._event_id, seq: ev._seq, operation_id: str((ev._p || {}).operation_id), job_id: str((ev._p || {}).job_id), at: ev.at || '', plan_version: str((ev._p || {}).plan_version), revision_no: (ev._p || {}).revision_no, strategy_id: str((ev._p || {}).strategy_id), week_label: str((ev._p || {}).week_label), dup: ev._dup || 0 } : null
      };
    });
    return { checks: list };
  }

  function ingest(json) {
    const defaultScenario = typeof json.scenario === 'string' ? json.scenario : '';
    const m = mergeEvents(json.events);
    m.merged.forEach(function (ev) { if (!ev.scenario && defaultScenario) ev.scenario = defaultScenario; });
    const merged = m.merged;
    const jp = buildJobs(merged, defaultScenario);
    const flows = buildFlows(merged);
    const tr = buildTriggers(merged);
    const enableEvs = merged.filter(function (ev) {
      const p = ev._p || {};
      if (p.enabled === false) return false;
      if (ev.status === 'cancelled' || ev.status === 'failed') return false;
      if (['enable', 'plan_confirm'].indexOf(ev.phase) < 0) return false; // 仅启用/计划确认是“启用调度”的依据；monitor 事件本身是触发，不算再次启用
      return isMonitorish(ev);
    });
    const monitorEnabled = enableEvs.length > 0 || tr.monitorEvents.length > 0;
    const enableEvent = enableEvs[0] || null;
    const schedules = [];
    if (monitorEnabled) {
      const tpl = P.templateById ? P.templateById('tpl-monitor-weekly') : null;
      const flowSet = Array.from(new Set(tr.triggers.map(function (t) { return t.flow_run_id; }).filter(Boolean)));
      schedules.push({
        id: 'sch-monitor-weekly', name: (tpl && tpl.name) || '策略运行监控（按周）', templateId: 'tpl-monitor-weekly',
        rule: '每周推进一次（演示）：主线“推进一周”→ 生成 1 条本期触发及关联流程；启用只建这一条（重复启用/重复事件不新增）',
        createdAt: enableEvent ? enableEvent.at : (tr.monitorEvents[0] ? tr.monitorEvents[0].at : ''),
        enabledBy: enableEvent ? enableEvent._event_id : '', enabledBySeq: enableEvent ? enableEvent._seq : null,
        inferred: !enableEvent, enableCount: enableEvs.length,
        triggers: tr.triggers.length, flows: flowSet.length, flowIds: flowSet, status: '生效', count: 1
      });
    }
    S.state = json;
    S.merge = { rawCount: m.rawCount, validCount: m.validCount, uniqueCount: m.uniqueCount, dupCount: m.dupCount, invalidCount: m.invalidCount };
    S.rawEvents = Array.isArray(json.events) ? json.events : [];
    S.events = merged;
    S.jobs = jp.jobs; S.jobByKey = jp.jobByKey; S.jobByOp = jp.jobByOp; S.opEvents = jp.opEvents;
    S.flows = flows; S.triggers = tr.triggers; S.monitorEvents = tr.monitorEvents;
    S.enableEvents = enableEvs; S.monitorEnabled = monitorEnabled; S.schedules = schedules;
    S.summary = buildSummary(merged);
    // 让基线 core 的时间函数与本页显示跟随演示时钟（仅内存态，不落任何浏览器存储）
    const t = Date.parse(json.clock);
    if (isFinite(t) && A.state && A.state.sim) { A.state.sim.nowMs = t; A.state.sim.clockMode = 'sim'; }
  }

  /* ---------- 刷新 ---------- */
  function failMessage(e) {
    if (!e) return '未知错误';
    if (e.format) return e.message;
    if (e.name === 'TimeoutError') return '读取超时：GET ' + API_STATE + '（8 秒无响应）';
    if (e.name === 'AbortError') return '读取被中止：GET ' + API_STATE;
    if (e.http === 404) return '未发现演示会话接口 GET ' + API_STATE + '（HTTP 404）';
    if (e.http) return '演示会话服务返回 HTTP ' + e.http + '（GET ' + API_STATE + '）';
    if (e instanceof TypeError) return '无法连接演示会话服务（GET ' + API_STATE + '）：' + (e.message || '网络错误');
    return String(e.message || e);
  }
  function runOnce(reason) {
    S.fetchCount++;
    S.lastRefreshStartAt = Date.now();
    S.lastReason = reason || 'manual';
    if (!S.state && S.status !== 'error') S.status = 'loading'; // 已有错误提示时不因重读被“loading”遮盖
    if (S.booted && A.ui && A.ui.render) A.ui.rerender();
    return (async function () {
      try {
        const json = await fetchState();
        const verr = validate(json);
        if (verr) { const e = new Error(verr); e.format = true; throw e; }
        ingest(json);
        S.status = 'ok'; S.error = ''; S.httpStatus = 200;
        S.loadedAt = new Date().toISOString(); S.loadedClock = json.clock; S.loadedRevision = json.revision;
        A.emit('ds-loaded', json);
      } catch (e) {
        S.status = 'error';
        S.httpStatus = e && e.http ? e.http : 0;
        S.error = failMessage(e);
        A.emit('ds-error', S.error);
      } finally {
        const again = inflight.again; inflight.again = false; inflight.p = null;
        if (S.booted && A.ui && A.ui.render) A.ui.rerender();
        if (again) inflight.p = runOnce('queued');
      }
    })();
  }
  A.ds.refresh = function (reason) {
    if (inflight.p) { inflight.again = true; S.lastReason = reason || S.lastReason; return inflight.p; }
    inflight.p = runOnce(reason || 'manual');
    return inflight.p;
  };
  A.ds.reload = async function (reason) {
    await A.ds.refresh(reason || 'manual');
    let n = 0;
    while (inflight.p && n++ < 3) { try { await inflight.p; } catch (e) { /* ignore */ } }
    return S.status;
  };

  /* ---------- 查询辅助 ---------- */
  A.ds.payload = payloadOf;
  A.ds.jsonText = jsonText;
  A.ds.counts = function () {
    const tplN = P.TEMPLATES ? P.TEMPLATES.length : 0;
    return {
      tasks: tplN, templates: tplN,
      schedule: S.schedules.length,
      runs: S.jobs.length,
      pending: S.jobs.filter(function (j) { return j.unknown && !j.verified; }).length,
      triggers: S.triggers.length
    };
  };
  A.ds.findJobByOp = function (op) { op = str(op); const k = S.jobByOp[op]; return k ? S.jobByKey[k] : null; };
  A.ds.eventsByOp = function (op) { op = str(op); return (S.opEvents[op] && S.opEvents[op].events) || []; };
  A.ds.jobsByTemplate = function (tplId) { return S.jobs.filter(function (j) { return j.templateId === tplId; }); };
  A.ds.statusInfo = function (st) { return (P.STATUS && P.STATUS[st]) || { label: st || '—', kind: 'b-gray' }; };
  A.ds.phaseLabel = function (ph) { return (P.PHASES && P.PHASES[ph]) || ph || '—'; };
  A.ds.scenarioLabel = function (code) { const sc = P.SCENARIOS && P.SCENARIOS[code]; return sc ? sc.label : (code || '—'); };
  A.ds.triggerForFlow = function (flowRunId) { return S.triggers.find(function (t) { return t.flow_run_id === flowRunId; }) || null; };

  /* 核实（只读）：重读演示会话后按原 operation_id 查原作业；不重试、不重发、不新建操作号/作业。不产生任何写请求。 */
  A.ds.verifyOp = function (op, fetchFailed) {
    op = str(op);
    const job = A.ds.findJobByOp(op);
    const evs = job ? job.events : A.ds.eventsByOp(op);
    let out;
    if (!evs.length) {
      out = { result: 'notfound', ok: false, short: '查无该操作号事件（不重发、不新建作业）', latestSeq: null, receipt_id: '' };
    } else {
      const last = evs[evs.length - 1];
      const p = last._p || payloadOf(last);
      const rid = str(p.receipt_id) || str(p.receipt && typeof p.receipt === 'object' && (p.receipt.receipt_id || p.receipt.id));
      const st = normStatus(last.status);
      if (DECISIVE.indexOf(st) >= 0) {
        out = { result: 'confirmed', ok: true, latestSeq: last._seq, receipt_id: rid, short: '查到原作业最新状态：' + (A.ds.statusInfo(st).label) + '（seq ' + last._seq + (rid ? ' · 回执 ' + rid : '') + '）；未重试、未重发、未新建作业' };
      } else if (st !== 'unknown' && (rid || p.receipt || p.verified === true)) {
        out = { result: 'confirmed', ok: true, latestSeq: last._seq, receipt_id: rid, short: '查到原作业回执（seq ' + last._seq + (rid ? ' · 回执 ' + rid : '') + '）；未重试、未重发、未新建作业' };
      } else {
        out = { result: 'still_unknown', ok: false, latestSeq: last._seq, receipt_id: rid, short: '仍为回执未知（seq ' + last._seq + '）：演示会话尚无该操作号后续回执；保持待核实，未重试、未重发、未新建操作号' };
      }
    }
    if (fetchFailed) out.prefix = '重读失败（' + fetchFailed + '），以下结论基于上次成功快照；';
    out.at = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    out.clock = S.loadedClock || '';
    out.op = op;
    S.verifications[op] = out;
    return out;
  };

  /* ---------- 深链参数（仅识别 tab/op/trace_id；旧参数 real/base 一律忽略） ---------- */
  (function parseLink() {
    try {
      const q = new URLSearchParams(location.search);
      const tab = q.get('tab');
      if (tab === 'lookup' || tab === 'list') S.link.tab = tab;
      const op = q.get('op');
      if (op && /^[A-Za-z0-9_.:\-]{1,160}$/.test(op)) S.link.op = op;
      const tr = q.get('trace_id');
      if (tr && /^[A-Za-z0-9_.:\-]{1,120}$/.test(tr)) S.link.trace = tr;
    } catch (e) { /* ignore */ }
  })();

  /* ---------- 重读触发：父窗口消息 + 重新激活（不轮询、无定时器） ---------- */
  window.addEventListener('message', function (e) {
    const d = e.data;
    if (!d || typeof d !== 'object' || d.type !== 'demo.changed') return;
    const fromParent = e.source === window.parent || e.source === window;
    const okOrigin = !!e.origin && /^https?:/.test(e.origin);
    if (!fromParent || !okOrigin) return;
    A.ds.refresh('message:demo.changed');
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') A.ds.refresh('visible');
  });
  window.addEventListener('pageshow', function () { A.ds.refresh('pageshow'); });
  window.addEventListener('focus', function () {
    if (!S.booted) return;
    if (Date.now() - S.lastRefreshStartAt < 800) return; // 仅去抖重复聚焦，不是轮询
    A.ds.refresh('focus');
  });

  A.ds.start = function () {
    S.booted = true;
    if (A.ui && A.ui.render) A.ui.render({ top: true });
    return A.ds.refresh('init');
  };
})();