/* 统一能力中心 · 产销滚动计划演示 v1.0 · 演示会话同步与事件投影
 * 数据来源：同源 GET /demo/v1/state（由 01 演示服务提供）与页面内预置能力目录（core.js）。
 * 本文件只读演示状态，不写服务、不直连 PG、不调用原 UCC、不读外部夹具；
 * 调用记录只由演示事件投影得出：查询、筛选、打开详情、回放均不会新增调用；也不为事件重复登记能力。
 */
(function () {
  'use strict';
  const U = window.UCCP;
  const D = (U.demo = {});
  const API = '/demo/v1/state';
  D.API = API;
  D.inflight = false;

  D.meta = function () {
    U.state.meta = U.state.meta || {};
    U.state.meta.demo = U.state.meta.demo || { connected: false, status: 'idle', session_id: null, revision: null, clock: null, scenario: null, eventsCount: 0, lastSyncAt: null, error: null };
    return U.state.meta.demo;
  };
  function isHttp() { return window.location && (window.location.protocol === 'http:' || window.location.protocol === 'https:'); }
  D.isHttp = isHttp;
  D.scenarioLabel = function (s) {
    return ({ promo: 'A 双十一备料（ZERO 18）', trial: 'B 新品试产（ZERO Air 15）' })[s] || (s || '—');
  };
  function payloadOf(ev) { return (ev && ev.payload && typeof ev.payload === 'object') ? ev.payload : {}; }
  function pick(obj, keys) {
    for (let i = 0; i < keys.length; i++) {
      const v = obj[keys[i]];
      if (v !== undefined && v !== null && v !== '') return v;
    }
    return null;
  }
  function jsonText(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v, null, 2); } catch (e) { return String(v); }
  }
  D.jsonText = jsonText;

  /* ---------- 事件字段归一（兼容契约下划线字段与常见驼峰） ---------- */
  function extract(ev) {
    const p = payloadOf(ev);
    const evd = (p.evidence && typeof p.evidence === 'object') ? p.evidence : {};
    const x = {
      phase: String(ev.phase || p.phase || ''),
      capId: pick(p, ['capability_id', 'capabilityId', 'cap_id', 'capId']),
      instId: pick(p, ['instance_id', 'instanceId', 'inst_id', 'instId']),
      opId: pick(p, ['operation_id', 'operationId', 'op_id', 'opId']),
      rcptId: pick(p, ['receipt_id', 'receiptId', 'receipt_no', 'receiptNo']),
      jobId: pick(p, ['job_id', 'jobId']),
      flowRun: pick(p, ['flow_run_id', 'flowRunId']),
      flowName: pick(p, ['flow_name', 'flowName', 'source_flow']),
      flowVer: pick(p, ['flow_version', 'flowVersion']),
      stepId: pick(p, ['step_id', 'stepId', 'node_id', 'nodeId']),
      stdId: pick(p, ['standard_id', 'standardId']),
      version: pick(p, ['version', 'capability_version', 'capabilityVersion', 'version_no', 'versionNo']),
      capabilityName: pick(p, ['capability_name', 'capabilityName', 'cap_name']),
      instanceName: pick(p, ['instance_name', 'instanceName', 'inst_name']),
      authConfigId: pick(p, ['auth_config_id', 'authConfigId']),
      attempt: pick(p, ['attempt', 'attempt_no', 'attemptNo']),
      binding: pick(p, ['binding']),
      ruleVersion: pick(p, ['rule_version', 'ruleVersion']),
      module: pick(p, ['consumer_module', 'source_module', 'sourceModule', 'module']),
      strategyId: pick(p, ['strategy_id', 'strategyId']),
      revisionNo: pick(p, ['revision_no', 'revisionNo']),
      role: pick(p, ['role']),
      planVersion: pick(p, ['plan_version', 'planVersion']),
      material: pick(p, ['material']),
      plant: pick(p, ['plant']),
      vendor: pick(p, ['vendor']),
      weekLabel: pick(p, ['week_label', 'weekLabel']),
      detailId: pick(p, ['detail_id', 'detailId']),
      blockCode: pick(p, ['block_code', 'blockCode', 'block']) || pick(evd, ['block_code', 'blockCode', 'code']),
      reason: pick(p, ['reason', 'block_reason', 'blockReason', 'message']) || pick(evd, ['reason', 'message']),
      blocked: p.blocked === true || p.match === 'no_match' || p.matched === false,
      declaredResult: pick(p, ['result', 'outcome']),
      degraded: p.degraded === true,
      durationMs: (typeof p.duration_ms === 'number') ? p.duration_ms : (typeof p.durationMs === 'number' ? p.durationMs : null),
      evidence: (p.evidence !== undefined) ? p.evidence : (p.basis !== undefined ? p.basis : null),
      inputs: (p.inputs !== undefined) ? p.inputs : null,
      outputs: (p.outputs !== undefined) ? p.outputs : null,
      strategy: (p.strategy !== undefined && p.strategy !== null && p.strategy !== '') ? p.strategy : ((ev.strategy !== undefined && ev.strategy !== null && ev.strategy !== '') ? ev.strategy : null)
    };
    x.relevant = !!(x.capId || x.instId || x.opId || x.rcptId || x.jobId || x.stdId || x.blockCode || x.blocked);
    return x;
  }

  /* ---------- 目录查询（按标识或预置别名；只读目录，不新增登记） ---------- */
  D.findCap = function (raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    const id = String(raw);
    return U.cap(id) || (U.state.capabilities || []).find(function (c) { return (c.aliases || []).indexOf(id) >= 0; }) || null;
  };
  D.findInst = function (raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    const id = String(raw);
    return U.inst(id) || (U.state.instances || []).find(function (i) { return (i.aliases || []).indexOf(id) >= 0; }) || null;
  };
  function findDep(cap, instRaw, authRaw) {
    const deps = cap.deployments || [];
    if (instRaw) {
      const hit = deps.find(function (d) { return d.instanceId === instRaw; });
      if (!hit) return null;
      return authRaw ? Object.assign({}, hit, { authConfigId: authRaw }) : hit;
    }
    if (deps.length === 1) return deps[0];
    if (deps.length > 1) {
      const okd = deps.find(function (d) { return U.deploymentState(cap, d).state === 'normal'; });
      return okd || deps[0];
    }
    return null;
  }

  /* ---------- 目录闸门：按当前目录判断可调用性（不以事件自称成功为准） ---------- */
  function gate(x) {
    const cap = D.findCap(x.capId);
    const inst = x.instId ? D.findInst(x.instId) : null;
    const version = x.version || (cap ? cap.currentVersion : null);
    const base = { cap: cap, inst: inst, version: version, versionFromCatalog: !x.version && !!cap, dep: null, auth: null };
    if (x.blockCode || x.blocked) {
      return Object.assign(base, { blocked: true, blockCode: String(x.blockCode || 'BLOCKED_BY_EVENT'), reason: x.reason || '演示事件标记为阻断（未命中 / 被拒绝）', source: 'event' });
    }
    if (!x.capId) {
      return Object.assign(base, { blocked: true, blockCode: 'CAPABILITY_MISSING', reason: '事件未携带 capability_id，无法确定命中的具体能力', source: 'catalog' });
    }
    if (!cap) {
      return Object.assign(base, { blocked: true, blockCode: 'CAPABILITY_NOT_REGISTERED', reason: '事件引用的能力编号「' + x.capId + '」未在能力目录登记：不自动登记、不视为成功', source: 'catalog' });
    }
    if (x.instId && !inst) {
      return Object.assign(base, { blocked: true, blockCode: 'INSTANCE_NOT_REGISTERED', reason: '事件引用的实例编号「' + x.instId + '」未在提供方目录登记', source: 'catalog' });
    }
    if (x.instId && !(cap.deployments || []).some(function (d) { return d.instanceId === x.instId; })) {
      return Object.assign(base, { blocked: true, blockCode: 'INSTANCE_NOT_BOUND', reason: '实例「' + x.instId + '」未绑定在能力「' + cap.name + '」上：不猜测其他实例', source: 'catalog' });
    }
    const dep = findDep(cap, x.instId, x.authConfigId);
    const call = U.capabilityCallable(cap, version, dep, {});
    const resolvedInst = inst || (dep ? U.inst(dep.instanceId) : null);
    const auth = resolvedInst && dep ? U.auth(resolvedInst, dep.authConfigId || x.authConfigId) : null;
    const out = Object.assign(base, { inst: resolvedInst, dep: dep, auth: auth, version: version, versionFromCatalog: !x.version });
    if (!call.ok) {
      return Object.assign(out, { blocked: true, blockCode: call.code, reason: call.reason, source: 'catalog' });
    }
    return Object.assign(out, { blocked: false, blockCode: null, reason: call.reason, source: 'catalog-ok', superseded: !!call.superseded });
  }

  const RESULT_LABEL = { success: '成功', degraded_success: '降级成功', failed: '失败', blocked: '被阻断', unknown: '结果未知', running: '进行中', cancelled: '已取消' };
  D.resultLabel = function (r) { return RESULT_LABEL[r] || r || '—'; };

  function declaredResultOf(items) {
    const last = items[items.length - 1];
    const stMap = { succeeded: 'success', success: 'success', failed: 'failed', failure: 'failed', blocked: 'blocked', unknown: 'unknown', cancelled: 'cancelled', pending: 'running', running: 'running', waiting: 'running' };
    let r;
    if (last.x.declaredResult) {
      const v = String(last.x.declaredResult);
      r = stMap[v] || v;
    } else {
      r = stMap[String(last.ev.status || '').toLowerCase()] || 'unknown';
    }
    if (r === 'success' && items.some(function (it) { return it.x.degraded; })) r = 'degraded_success';
    return r;
  }

  function callKey(ev, x) {
    const tr = ev.trace_id || '(无 trace_id)';
    if (x.stepId) return tr + '|step:' + x.stepId + '|' + (x.capId || 'none');
    if (x.opId) return tr + '|op:' + x.opId;
    return tr + '|evt:' + (ev.event_id !== undefined ? ev.event_id : ev.seq);
  }

  function buildAttempt(n, items, callKeyStr) {
    const last = items[items.length - 1];
    let x = last.x;
    /* 跨事件合并：后出现的非空字段覆盖（例如回执、结果在后续事件补全） */
    const merged = {};
    ['capId', 'instId', 'opId', 'rcptId', 'jobId', 'version', 'capabilityName', 'instanceName', 'authConfigId', 'stdId', 'reason', 'blockCode', 'blocked', 'flowRun', 'flowName', 'flowVer', 'stepId', 'strategyId', 'revisionNo', 'role', 'planVersion', 'material', 'plant', 'vendor', 'weekLabel', 'detailId', 'module'].forEach(function (k) {
      let v = null;
      items.forEach(function (it) { if (it.x[k] !== null && it.x[k] !== undefined && it.x[k] !== '') v = it.x[k]; });
      merged[k] = v;
    });
    const g = gate(merged);
    const declared = declaredResultOf(items);
    const blockByEvent = g.source === 'event';
    let result;
    let reason;
    let blockCode = g.blockCode;
    let gateNote = null;
    if (g.blocked) {
      result = 'blocked';
      reason = g.reason;
      if (!blockByEvent && declared && declared !== 'blocked' && declared !== 'failed' && declared !== 'unknown' && declared !== 'running' && declared !== 'cancelled') {
        gateNote = '事件声明为「' + D.resultLabel(declared) + '」，但按能力目录校验被阻断：不采信为成功（不自设成功）';
      }
    } else {
      result = declared;
      reason = result === 'success' ? (g.superseded ? '按锁定版本调用已替代版本（可调用）' : '按目录校验可调用；按事件记录为成功')
        : result === 'degraded_success' ? '事件记录为降级成功'
        : result === 'unknown' ? '事件记录结果未知：优先按原操作号核实，禁止直接重试或切换'
        : result === 'failed' ? (last.x.reason || '事件记录为失败')
        : result === 'cancelled' ? '事件记录为已取消'
        : '事件尚未给出最终结果（进行中/等待）';
    }
    const snapCap = g.cap;
    const snapVer = snapCap && g.version ? U.ver(snapCap, g.version) : null;
    const out = {
      n: n, at: last.ev.at || null, phase: x.phase,
      capabilityId: g.cap ? g.cap.id : merged.capId, rawCapabilityId: merged.capId,
      capabilityName: g.cap ? g.cap.name : (merged.capabilityName || null),
      version: g.version, versionState: snapVer ? snapVer.state : null,
      instanceId: g.inst ? g.inst.id : merged.instId, instanceName: g.inst ? g.inst.name : (merged.instanceName || null),
      authConfigId: g.dep ? g.dep.authConfigId : merged.authConfigId,
      jobId: merged.jobId, operationId: merged.opId, receiptId: merged.rcptId,
      result: result, declaredResult: declared,
      blockCode: blockCode, reason: reason, gateNote: gateNote, gateBlocked: g.blocked, gateSource: g.source,
      downgrade: result === 'degraded_success',
      durationMs: last.x.durationMs,
      evidence: last.x.evidence,
      eventSeqs: items.map(function (it) { return it.ev.seq; }),
      eventIds: items.map(function (it) { return it.ev.event_id; })
    };
    return { attempt: out, gate: g };
  }

  function buildCall(key, id, items, prev) {
    items = items.slice().sort(function (a, b) { return (Number(a.ev.seq) || 0) - (Number(b.ev.seq) || 0); });
    const firstEv = items[0].ev;
    const lastEv = items[items.length - 1].ev;
    const groups = new Map();
    items.forEach(function (it) {
      const k = it.x.attempt !== null ? ('n:' + it.x.attempt) : (it.x.opId ? ('op:' + it.x.opId) : (it.x.capId ? ('cap:' + it.x.capId) : 'a1'));
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(it);
    });
    const built = [];
    let i = 0;
    groups.forEach(function (gitems) { i++; built.push(buildAttempt(i, gitems, key)); });
    /* 最后一次尝试的目录结果作为主快照来源 */
    const lastGate = built[built.length - 1].gate;
    const attempts = built.map(function (b) { return b.attempt; });
    const lastAttempt = attempts[attempts.length - 1];
    const cap = lastGate.cap;
    const ver = cap && lastGate.version ? U.ver(cap, lastGate.version) : null;
    const inst = lastGate.inst;
    const auth = lastGate.auth;

    /* 取最新非空的公共字段 */
    const agg = {};
    ['capId', 'instId', 'opId', 'rcptId', 'jobId', 'stdId', 'flowRun', 'flowName', 'flowVer', 'stepId', 'role', 'planVersion', 'material', 'plant', 'vendor', 'weekLabel', 'detailId', 'binding', 'ruleVersion', 'module', 'strategyId', 'revisionNo'].forEach(function (k) {
      let v = null;
      items.forEach(function (it) { if (it.x[k] !== null && it.x[k] !== undefined && it.x[k] !== '') v = it.x[k]; });
      agg[k] = v;
    });
    let inputs = null, outputs = null, durationMs = null, strategyRaw = null;
    items.forEach(function (it) {
      if (it.x.inputs !== null) inputs = it.x.inputs;
      if (it.x.outputs !== null) outputs = it.x.outputs;
      if (it.x.durationMs !== null) durationMs = it.x.durationMs;
      if (it.x.strategy !== null) strategyRaw = it.x.strategy;
    });
    if (durationMs === null && items.length > 1 && firstEv.at && lastEv.at) {
      const a = Date.parse(firstEv.at), b = Date.parse(lastEv.at);
      if (!isNaN(a) && !isNaN(b) && b >= a) durationMs = b - a;
    }
    let strategy = null;
    if (strategyRaw !== null) {
      strategy = {
        id: agg.strategyId || null,
        revisionNo: agg.revisionNo !== null && agg.revisionNo !== undefined ? agg.revisionNo : null,
        text: jsonText(strategyRaw),
        isText: typeof strategyRaw === 'string',
        source: '01 消费投影（事件 payload.strategy）'
      };
    }
    const eventRefs = items.map(function (it) {
      return { event_id: it.ev.event_id, seq: it.ev.seq, scenario: it.ev.scenario, trace_id: it.ev.trace_id, phase: it.ev.phase, status: it.ev.status, at: it.ev.at, summary: it.ev.summary, evidence: it.x.evidence };
    });
    const digest = U.hash(U.canon(eventRefs) + '|' + key);

    let snapshot;
    if (prev && prev.snapshot && prev._digest === digest) snapshot = prev.snapshot;
    else {
      snapshot = {
        capturedAt: U.now(),
        capabilityName: cap ? cap.name : null,
        rawCapabilityId: agg.capId || null,
        version: lastGate.version || null,
        versionState: ver ? ver.state : null,
        instanceName: inst ? inst.name : null,
        rawInstanceId: agg.instId || null,
        authConfigName: auth ? auth.name : null,
        ruleName: null, ruleVersion: agg.ruleVersion || null,
        contractDigest: ver ? ver.contractDigest : null,
        dataScope: cap ? cap.dataScope : null,
        caliber: cap ? cap.caliber : null,
        effect: cap ? cap.effect : null,
        resultAtCapture: lastAttempt.result
      };
    }

    const phases = [];
    items.forEach(function (it) { const ph = it.ev.phase || it.x.phase; if (ph && phases.indexOf(ph) < 0) phases.push(ph); });
    const scenario = lastEv.scenario || firstEv.scenario || null;
    const rec = {
      id: id, origin: 'demo_event', key: key,
      traceId: lastEv.trace_id || firstEv.trace_id || '(无 trace_id)',
      scenario: scenario,
      at: firstEv.at || null, endAt: lastEv.at || null,
      phase: lastEv.phase || lastAttempt.phase || '',
      phases: phases,
      consumer: {
        module: agg.module || ((agg.flowRun || agg.flowName) ? '来源流程' : '事件来源'),
        assetId: agg.flowName || agg.flowRun || '（事件未带来源流程）',
        assetVersion: agg.flowVer || '',
        nodeId: agg.stepId || '（事件未带节点）',
        flowRunId: agg.flowRun || null, stepId: agg.stepId || null,
        role: agg.role || null, planVersion: agg.planVersion || null,
        material: agg.material || null, plant: agg.plant || null, vendor: agg.vendor || null, weekLabel: agg.weekLabel || null, detailId: agg.detailId || null
      },
      binding: agg.binding || (agg.stdId ? 'abstract' : 'direct'),
      standardId: agg.stdId || (cap ? cap.standardId : null),
      ruleId: null, ruleVersion: agg.ruleVersion || null,
      capabilityId: cap ? cap.id : (agg.capId || null),
      rawCapabilityId: agg.capId || null,
      version: lastGate.version || null,
      instanceId: inst ? inst.id : (agg.instId || null),
      rawInstanceId: agg.instId || null,
      authConfigId: agg.authConfigId || (lastGate.dep ? lastGate.dep.authConfigId : null),
      jobId: agg.jobId || null,
      operationId: agg.opId || null,
      receiptId: agg.rcptId || null,
      result: lastAttempt.result,
      durationMs: durationMs,
      attempts: attempts,
      snapshot: snapshot,
      snapshotMissingReason: null,
      params: inputs || {},
      inputs: inputs, outputs: outputs,
      strategy: strategy,
      evidences: eventRefs,
      note: '演示事件投影：同一逻辑调用 ' + items.length + ' 条事件、' + attempts.length + ' 次尝试；全部为模拟，不代表真实执行。',
      auditSeqs: [],
      _digest: digest, _firstSeq: Number(firstEv.seq) || 0, _lastSeq: Number(lastEv.seq) || 0,
      _scenario: scenario,
      _capSearch: [cap ? cap.name : '', agg.capabilityName || '', agg.capId || '', lastGate.version || ''].join(' ')
    };
    return rec;
  }

  D.project = function (events, prevCalls) {
    const list = (events || []).filter(function (ev) { return ev && typeof ev === 'object' && (ev.event_id !== undefined || ev.seq !== undefined); })
      .slice().sort(function (a, b) { return (Number(a.seq) || 0) - (Number(b.seq) || 0); });
    const prevById = {};
    (prevCalls || []).forEach(function (c) { if (c && c.origin === 'demo_event') prevById[c.id] = c; });
    const groups = new Map();
    list.forEach(function (ev) {
      const x = extract(ev);
      if (!x.relevant) return;
      const k = callKey(ev, x);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push({ ev: ev, x: x });
    });
    const calls = [];
    groups.forEach(function (items, key) {
      const id = 'call_' + U.hash('supply-demo|' + key).slice(0, 12);
      calls.push(buildCall(key, id, items, prevById[id] || null));
    });
    calls.sort(function (a, b) { return (a._lastSeq || 0) - (b._lastSeq || 0); });
    return calls;
  };

  D.applyState = function (data) {
    const meta = D.meta();
    const prevDigest = meta.eventsDigest || null;
    const prevSession = meta.session_id || null;
    const events = Array.isArray(data.events) ? data.events : [];
    const dig = U.hash(U.canon(events));
    U.state.calls = D.project(events, U.state.calls);
    meta.connected = true;
    meta.status = 'ok';
    meta.session_id = data.session_id;
    meta.revision = data.revision;
    meta.clock = data.clock || null;
    meta.scenario = data.scenario || null;
    meta.eventsCount = events.length;
    meta.lastSyncAt = U.now();
    meta.eventsDigest = dig;
    meta.error = null;
    if (prevDigest !== dig || prevSession !== meta.session_id) {
      U.audit('demo_event_sync', 'demo', String(data.session_id), 'r' + data.revision, { events: events.length, calls: U.state.calls.length, digest: dig.slice(0, 8), note: '读取演示状态并投影调用记录（只读，不写服务）' });
    }
    U.persist();
  };

  /* ---------- 读取：初载 / 重新激活 / 父窗口 demo.changed / 手动按钮；不轮询 ---------- */
  D.refresh = function (opts) {
    opts = opts || {};
    const meta = D.meta();
    D.lastTryAt = U.now();
    if (!isHttp()) {
      meta.connected = false; meta.status = 'offline';
      meta.error = '当前以 ' + window.location.protocol + ' 打开：无法访问同源 /demo/v1/state；需由 01 演示服务托管（http/https）后读取演示状态。';
      D.persistLight();
      U.emit('demo-sync', { force: !!opts.manual, ok: false, reason: 'offline' });
      return Promise.resolve({ ok: false, reason: 'offline' });
    }
    if (D.inflight && !opts.force) return D.inflight;
    D.inflight = fetch(API, { method: 'GET', cache: 'no-store', credentials: 'same-origin', headers: { 'Accept': 'application/json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('GET ' + API + ' HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || typeof data !== 'object' || data.session_id === undefined || data.revision === undefined || !Array.isArray(data.events)) {
          throw new Error('GET ' + API + ' 返回结构不符合演示契约（需要 session_id / revision / events）');
        }
        D.applyState(data);
        D.lastSyncAt = U.now();
        U.emit('demo-sync', { force: true, ok: true, reason: opts.reason || 'fetch' });
        return { ok: true, state: data };
      })
      .catch(function (err) {
        meta.connected = false; meta.status = 'error';
        meta.error = String((err && err.message) || err);
        U.persist();
        U.emit('demo-sync', { force: !!opts.manual, ok: false, reason: meta.error });
        return { ok: false, reason: meta.error };
      })
      .then(function (r) { D.inflight = false; return r; }, function (e) { D.inflight = false; throw e; });
    return D.inflight;
  };
  D.persistLight = function () { try { U.persist(); } catch (e) { /* ignore */ } };

  D.bind = function () {
    if (D._bound) return;
    D._bound = true;
    window.addEventListener('message', function (e) {
      if (!isHttp()) return;
      if (e.origin !== window.location.origin) return;       /* 只接受同源 */
      if (e.source !== window.parent) return;                /* 只接受父窗口白名单 */
      const d = e.data;
      if (d && typeof d === 'object' && d.type === 'demo.changed') D.refresh({ reason: 'demo.changed', force: true });
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) D.refresh({ reason: 'reactivated' });
    });
    window.addEventListener('pageshow', function (e) { if (e.persisted) D.refresh({ reason: 'pageshow' }); });
  };
})();