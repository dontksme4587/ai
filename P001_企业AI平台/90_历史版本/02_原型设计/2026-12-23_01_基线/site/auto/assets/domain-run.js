/* 自动化任务管理 · 四菜单交互原型 v1.0 · 领域层（运行、异常、补跑、批量、队列、巡检）
 * 依据 01、04、06B、07–10：三种运行归属（独立作业 / 节点回执 / 触发记录）、执行完成与业务生效分列、
 * 取消受理与最终状态分离、未知先核实、重试与补跑分开、四种补跑策略与必填取数策略、
 * 三级优先级只作用于就绪队列、必需互斥不可绕过、批量逐项结果。
 * 全部为隔离模拟：不触发外部系统、不写业务、不外发。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const T = A.task;
  const O = A.occ;
  const N = (A.run = {});
  const B = (A.batch = {});
  const BF = (A.backfill = {});
  const Q = (A.queue = {});
  const I = (A.inspect = {});
  const F = (A.flow = {});

  const SAFE_RETRY_CODES = ['service_unavailable'];
  const GRACE_MS = 5 * 60 * 1000;   // 宽限期（演示值，可在页面调整）

  function nextSeq() { A.state.sim.seq = (A.state.sim.seq || 0) + 1; return A.state.sim.seq; }
  function stableOp(prefix, key) { return prefix + '-' + A.hash(key).slice(0, 12); }

  N.get = function (id) { return A.by(A.state.runs, id); };
  N.byOperation = function (opId) {
    return (A.state.runs || []).find(function (r) { return r.operationId === opId; }) || null;
  };
  N.list = function (f) {
    f = f || {};
    return (A.state.runs || []).filter(function (r) {
      if (f.kind && r.kind !== f.kind) return false;
      if (f.taskId && r.taskId !== f.taskId) return false;
      if (f.status && r.status !== f.status) return false;
      if (f.source && r.source !== f.source) return false;
      if (f.pending && !N.isPending(r)) return false;
      if (f.q) {
        const s = (r.operationId + ' ' + r.taskName + ' ' + (r.phaseKey || '') + ' ' + (r.flow && r.flow.flowRunId || '')).toLowerCase();
        if (s.indexOf(String(f.q).toLowerCase()) < 0) return false;
      }
      return true;
    }).sort(function (a, b) { return (b.createdAtMs || 0) - (a.createdAtMs || 0); });
  };
  N.isPending = function (r) {
    if (r.status === 'unknown' || r.status === 'cancel_requested') return true;
    if (r.errorCode === 'accepted_awaiting_business_confirmation') return true;
    if (r.batchId) {
      const items = B.items(r.batchId);
      if (items.some(function (i) { return i.status === 'unknown'; })) return true;
    }
    return false;
  };
  N.pendingCount = function () { return (A.state.runs || []).filter(N.isPending).length; };

  /* ---------- 业务身份与内容摘要（沿用基线四层分离） ---------- */
  function identityOf(task, revision) {
    return A.hash('intent:' + task.target.kind + ':' + task.target.refId + '|scope:' + T.bizScope(task) + '|rev:' + (revision || 1));
  }
  function contentOf(task) { return A.hash(A.canon(task.params || {})); }

  function bizDedup(task, revision) {
    const key = identityOf(task, revision);
    const content = contentOf(task);
    const hits = (A.state.runs || []).filter(function (r) {
      return r.identityKey === key && r.kind !== 'trigger_record';
    });
    if (!hits.length) return { ok: true };
    const applied = hits.find(function (r) { return r.status === 'succeeded' && r.bizResult === 'applied'; });
    const unknown = hits.find(function (r) { return r.status === 'unknown'; });
    const diffContent = hits.find(function (r) { return r.contentDigest && r.contentDigest !== content; });
    if (diffContent) {
      return { ok: false, code: 'same_business_identity_different_content', reason: '同一业务身份下内容不一致：须走明确授权的业务变更（提升 revision）', existing: diffContent };
    }
    if (applied) return { ok: false, code: 'duplicate_applied', reason: '同一业务身份已入账生效：不重复写入', existing: applied };
    if (unknown) return { ok: false, code: 'pending_verify', reason: '同一业务身份存在结果未知的执行：先核实，不重发', existing: unknown };
    return { ok: true, existing: hits[0] };
  }

  /* ---------- 模拟回执（可受控切换；默认按数据/规则推导） ---------- */
  function deriveOutcome(seedKey, plan) {
    const b = A.state.sim.receiptBehavior;
    if (b === 'force_success') return { status: 'succeeded', bizResult: 'applied', errorCode: 'none', errorMessage: '' };
    if (b === 'force_pending202') return { status: 'succeeded', bizResult: 'not_applied', errorCode: 'accepted_awaiting_business_confirmation', errorMessage: '已受理待业务确认（202 不算成功）' };
    if (b === 'force_rejected') return { status: 'succeeded', bizResult: 'rejected', errorCode: 'business_rejected', errorMessage: '业务明确拒绝，不自动重试' };
    if (b === 'force_unknown') return { status: 'unknown', bizResult: 'unknown', errorCode: 'receipt_unknown_pending_reconcile', errorMessage: '回执未知，挂起对账' };
    if (b === 'force_timeout') return { status: 'unknown', bizResult: 'unknown', errorCode: 'timeout', errorMessage: '执行超时，结果未知' };
    if (plan) return plan;
    const h = parseInt(A.hash(seedKey).slice(0, 4), 16) % 100;
    if (h < 88) return { status: 'succeeded', bizResult: 'applied', errorCode: 'none', errorMessage: '' };
    if (h < 93) return { status: 'failed', bizResult: 'not_applied', errorCode: 'service_unavailable', errorMessage: '服务暂不可用（可安全重试）' };
    if (h < 96) return { status: 'succeeded', bizResult: 'rejected', errorCode: 'business_rejected', errorMessage: '业务拒绝' };
    return { status: 'unknown', bizResult: 'unknown', errorCode: 'receipt_unknown_pending_reconcile', errorMessage: '回执未知' };
  }

  function newRun(o) {
    const now = A.now();
    const r = {
      id: A.uid('run'), kind: o.kind || 'job',
      taskId: o.taskId || '', taskName: o.taskName || '',
      triggerId: o.triggerId || '', triggerName: o.triggerName || '',
      phaseKey: o.phaseKey || '',
      templateId: o.templateId || '', templateVersion: o.templateVersion || '',
      configRev: o.configRev || 0,
      targetKind: o.targetKind || '', targetRef: o.targetRef || '', targetName: o.targetName || '', targetVersion: o.targetVersion || '',
      originalPlannedMs: o.originalPlannedMs === undefined ? null : o.originalPlannedMs,
      adjustedPlannedMs: o.adjustedPlannedMs === undefined ? null : o.adjustedPlannedMs,
      actualStartMs: o.actualStartMs === undefined ? null : o.actualStartMs,
      source: o.source || 'manual',
      operationId: o.operationId || ('op-' + nextSeq()),
      attempt: o.attempt || 1,
      status: o.status || 'accepted',
      bizResult: o.bizResult || 'not_applied',
      errorCode: o.errorCode || 'none',
      errorMessage: o.errorMessage || '',
      mode: o.mode || 'simulate',
      authRef: o.authRef || '',
      identityKey: o.identityKey || '', contentDigest: o.contentDigest || '',
      receipt: o.receipt || null,
      verifyBasis: o.verifyBasis || '',
      flow: o.flow || null,
      recovery: !!o.recovery,
      recoveryOf: o.recoveryOf || '',
      dataPolicy: o.dataPolicy || '',
      dataBasis: o.dataBasis || '',
      batchId: o.batchId || '',
      cancelRequestedAtMs: null,
      createdAtMs: now,
      events: [{ atMs: now, status: o.status || 'accepted', bizResult: o.bizResult || 'not_applied', note: o.note || '受理' }],
      simPlan: o.simPlan || null
    };
    A.state.runs.push(r);
    return r;
  }
  function ev(r, status, bizResult, note) {
    r.status = status; r.bizResult = bizResult;
    r.events.push({ atMs: A.now(), status: status, bizResult: bizResult, note: note || '' });
  }

  /* 资源占用：同范围必需资源不可并发 */
  function occupiedScopes() {
    const map = {};
    (A.state.runs || []).forEach(function (r) {
      if (r.status !== 'running' && r.status !== 'accepted') return;
      const t = T.get(r.taskId);
      if (!t) return;
      T.resources(t).forEach(function (res) {
        if (!res.required) return;
        map[res.scope] = map[res.scope] || [];
        map[res.scope].push(r);
      });
    });
    return map;
  }

  /* ---------- 派发（定时/手动/强制/补跑/重试 共用） ---------- */
  /* o: { taskId, triggerId, phaseKey, source, force, reason, simPlan, operationId, attempt, recovery, dataPolicy, dataBasis } */
  N.dispatch = function (o) {
    const t = T.get(o.taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    const now = A.now();
    if (A.state.sim.forcedDowntime) return { ok: false, code: 'forced_downtime', reason: '平台强制停机中：禁止派发（含手动与强制运行）' };
    if (['draft', 'disabled', 'closed'].indexOf(t.status) >= 0) {
      return { ok: false, code: 'task_not_enabled', reason: '任务未启用（' + A.label('taskStatus', t.status) + '）：不发起新执行（强制运行同样遵守停用约束）' };
    }
    if (t.status === 'paused') {
      return { ok: false, code: 'task_paused', reason: '任务处于人工暂停：暂停只阻止新启动（手动与强制运行均不绕过）' };
    }
    if (o.triggerId && ['schedule', 'event', 'condition', 'api'].indexOf(o.source) >= 0) {
      const g = (t.triggers || []).find(function (x) { return x.id === o.triggerId; });
      if (g && g.enabled === false) return { ok: false, code: 'trigger_disabled', reason: '触发器已停用：不发起新执行' };
    }
    // 调度层防重（同 phaseKey 已派发）——只有强制运行与重试可豁免这一层
    if (o.phaseKey && !o.bypassPhaseDedup) {
      const dupRun = (A.state.runs || []).find(function (r) { return r.phaseKey === o.phaseKey && r.kind !== 'trigger_record'; });
      if (dupRun) {
        return { ok: true, duplicate: true, run: dupRun, reason: '同一期次已派发：返回原记录（重复送达不重复执行）' };
      }
    }
    // 业务防重（强制运行也不可绕过）
    const dd = bizDedup(t, o.revision || 1);
    if (!dd.ok) return { ok: false, code: dd.code, reason: dd.reason, existing: dd.existing };

    const ver = T.verOf(t);
    const resources = T.resources(t);
    const occ = occupiedScopes();
    // 资源互斥与冲突策略
    let queueNote = '';
    for (let i = 0; i < resources.length; i++) {
      const res = resources[i];
      if (!res.required) continue;
      const holders = (occ[res.scope] || []).filter(function (r) { return r.id !== o.excludeRunId; });
      if (!holders.length) continue;
      const policy = (t.conflict && t.conflict.policy) || 'queue';
      if (policy === 'skip') {
        if (!(t.conflict && t.conflict.skippable)) {
          return { ok: false, code: 'resource_locked', reason: '资源 ' + res.scope + ' 被占用；任务未声明可跳过，不能按跳过处理' };
        }
        return { ok: false, code: 'skipped_by_policy', reason: '资源 ' + res.scope + ' 被占用：按跳过策略处置（记录计划时间与原因）', holders: holders };
      }
      if (policy === 'keep_latest') {
        const sameScope = holders.every(function (h) { return T.bizScope(T.get(h.taskId) || t) === T.bizScope(t); });
        const notStarted = holders.every(function (h) { return !h.actualStartMs; });
        if (!sameScope) return { ok: false, code: 'scope_mismatch', reason: '资源 ' + res.scope + ' 被不同业务范围占用：不同范围不得互相覆盖' };
        if (!notStarted) return { ok: false, code: 'resource_locked', reason: '资源 ' + res.scope + ' 上已有开始执行的请求：保留最新只替换尚未开始的请求' };
        if (!(t.conflict && t.conflict.overwritable)) return { ok: false, code: 'resource_locked', reason: '任务未声明允许被覆盖：保留最新不适用' };
        holders.forEach(function (h) {
          h.replacedBy = o.operationId || '';
          ev(h, 'cancelled', h.bizResult, '被保留最新策略替换（保留被替换记录与关系）');
        });
        queueNote = '已按保留最新替换 ' + holders.length + ' 条未开始请求';
      }
      if (policy === 'parallel') {
        if (res.required) return { ok: false, code: 'resource_locked', reason: '必需资源 ' + res.scope + ' 冲突：必需互斥不可绕过，不能强行并发' };
      }
      if (policy === 'queue' || policy === 'parallel') {
        const limit = (t.conflict && t.conflict.queueLimit) || 0;
        const waiting = (A.state.runs || []).filter(function (r) { return r.status === 'accepted' && !r.actualStartMs; }).length;
        if (limit && waiting >= limit) {
          return { ok: false, code: 'queue_overflow', reason: '排队已达上限 ' + limit + '：记录积压并转人工处置（排队超时与业务执行失败分开）' };
        }
        queueNote = '资源 ' + res.scope + ' 被占用：进入串行排队（不抢占在途作业）';
      }
    }

    const isFlow = t.target.kind === 'flow';
    const operationId = o.operationId || (o.phaseKey ? stableOp('op', o.phaseKey) : 'op-' + nextSeq());
    const base = {
      taskId: t.id, taskName: t.name, triggerId: o.triggerId || '', triggerName: o.triggerName || '',
      phaseKey: o.phaseKey || '',
      templateId: t.templateId, templateVersion: t.templateVersion, configRev: t.configRev,
      targetKind: t.target.kind, targetRef: t.target.refId, targetName: t.target.name, targetVersion: t.target.version,
      originalPlannedMs: o.originalPlannedMs === undefined ? null : o.originalPlannedMs,
      adjustedPlannedMs: o.adjustedPlannedMs === undefined ? null : o.adjustedPlannedMs,
      source: o.source || 'manual',
      operationId: operationId,
      attempt: o.attempt || 1,
      mode: 'simulate',
      identityKey: identityOf(t, o.revision || 1),
      contentDigest: contentOf(t),
      recovery: !!o.recovery, recoveryOf: o.recoveryOf || '',
      dataPolicy: o.dataPolicy || (ver && ver.backfillDataPolicy) || '',
      dataBasis: o.dataBasis || '',
      simPlan: o.simPlan || null,
      note: queueNote || '受理'
    };

    if (isFlow) {
      // 触发编排：默认异步，只记触发与受理，不虚构本地作业
      const r = newRun(Object.assign({}, base, {
        kind: 'trigger_record',
        status: 'accepted', bizResult: 'not_applied',
        errorCode: 'none', errorMessage: '',
        actualStartMs: null,
        flow: { flowRunId: 'FR-' + nextSeq(), stepId: '', shardId: '', roundNo: 0, flowStatus: 'running', definitionVersion: t.target.version },
        note: '已触发并受理（执行结果归流程实例）'
      }));
      r.events.push({ atMs: A.now(), status: 'accepted', bizResult: 'not_applied', note: '触发记录：流程实例 ' + r.flow.flowRunId + ' 已受理' });
      linkOcc(o.phaseKey, r);
      A.audit('flow_trigger', 'run', r.id, r.operationId, { reason: o.reason || '', after: { flowRunId: r.flow.flowRunId, status: 'accepted' } });
      A.persist();
      return { ok: true, run: r, queued: false };
    }

    const r = newRun(Object.assign({}, base, { kind: 'job', status: 'accepted', bizResult: 'not_applied' }));
    if (queueNote) {
      // 排队：不开始执行，等待资源
      r.queued = true;
      r.queueNote = queueNote;
      A.audit('run_queued', 'run', r.id, r.operationId, { reason: queueNote });
      linkOcc(o.phaseKey, r);
      A.persist();
      return { ok: true, run: r, queued: true, reason: queueNote };
    }
    ev(r, 'running', 'not_applied', '开始执行');
    r.actualStartMs = A.now();
    const out = deriveOutcome(operationId + '|' + (o.attempt || 1), o.simPlan);
    r.status = out.status;
    r.bizResult = out.bizResult;
    r.errorCode = out.errorCode;
    r.errorMessage = out.errorMessage || '';
    r.events.push({ atMs: A.now(), status: out.status, bizResult: out.bizResult, note: out.errorMessage || '执行完成' });
    if (out.status === 'succeeded' && out.bizResult === 'applied') {
      r.receipt = { receiptId: 'RC-' + A.hash(r.operationId).slice(0, 8), atMs: A.now(), bizStatus: 'applied' };
    } else if (out.status === 'succeeded') {
      r.receipt = { receiptId: 'RC-' + A.hash(r.operationId).slice(0, 8), atMs: A.now(), bizStatus: out.bizResult };
    } else if (out.status === 'unknown') {
      r.receipt = null;
      r.verifyBasis = '';
    } else {
      r.receipt = null;
    }
    linkOcc(o.phaseKey, r);
    t.lastRunId = r.id;
    A.audit('run_dispatch', 'run', r.id, r.operationId, {
      reason: o.reason || '', source: r.source,
      after: { status: r.status, bizResult: r.bizResult, errorCode: r.errorCode }
    });
    A.persist();
    return { ok: true, run: r, queued: false };
  };

  function linkOcc(phaseKey, run) {
    if (!phaseKey) return;
    const rec = O.rec(phaseKey);
    if (!rec) {
      A.state.occurrences.push({
        phaseKey: phaseKey, taskId: run.taskId, triggerId: run.triggerId,
        originalPlannedMs: run.originalPlannedMs, adjustedPlannedMs: run.adjustedPlannedMs,
        override: null, state: null, stateNote: '', runIds: [run.id], revision: 0, simOutcome: null, history: []
      });
    } else {
      rec.runIds = rec.runIds || [];
      if (rec.runIds.indexOf(run.id) < 0) rec.runIds.push(run.id);
    }
  }

  /* 定时派发某期次 */
  N.firePhase = function (phaseKey, opts) {
    opts = opts || {};
    const o = O.byKey(phaseKey);
    if (!o) return { ok: false, reason: '期次不存在' };
    return N.dispatch({
      taskId: o.taskId, triggerId: o.triggerId, triggerName: o.triggerName, phaseKey: phaseKey,
      originalPlannedMs: o.originalPlannedMs, adjustedPlannedMs: o.adjustedPlannedMs,
      source: opts.source || 'schedule', reason: opts.reason || '按计划派发',
      simPlan: opts.simPlan || null
    });
  };

  /* 普通立即运行：走防重、并发与资源互斥 */
  N.runNow = function (taskId, o) {
    o = o || {};
    return N.dispatch({
      taskId: taskId, source: 'manual', reason: o.reason || '手动立即运行',
      force: false, simPlan: o.simPlan || null, revision: o.revision
    });
  };

  /* 强制运行：独立入口，只豁免调度层防重；仍串行、仍守业务防重/互斥/停用 */
  N.forceRun = function (taskId, o) {
    o = o || {};
    if (!o.reason) return { ok: false, reason: '强制运行必须填写原因（留痕）' };
    const t = T.get(taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    const res = N.dispatch({
      taskId: taskId, source: 'force', reason: o.reason, bypassPhaseDedup: true,
      operationId: 'op-force-' + nextSeq(), simPlan: o.simPlan || null, revision: o.revision
    });
    if (res.ok && res.run) {
      res.run.forcedFrom = o.relatedOperationId || '';
      res.run.forcedReason = o.reason;
      A.audit('run_force', 'run', res.run.id, res.run.operationId, {
        reason: o.reason, after: { relatedOperationId: o.relatedOperationId || '', status: res.run.status }
      });
      A.persist();
    }
    return res;
  };

  /* ---------- 取消：受理与最终状态分离 ---------- */
  N.requestCancel = function (runId, reason) {
    const r = N.get(runId);
    if (!r) return { ok: false, reason: '运行记录不存在' };
    if (['succeeded', 'failed', 'cancelled'].indexOf(r.status) >= 0) {
      return { ok: false, reason: '作业已处于终态（' + A.label('jobStatus', r.status) + '），不能取消' };
    }
    if (r.status === 'unknown') return { ok: false, reason: '结果未知：先核实，不直接取消' };
    if (r.kind === 'trigger_record') return { ok: false, reason: '已触发的流程由编排处置，自动化不代为取消' };
    r.cancelRequestedAtMs = A.now();
    r.cancelReason = reason || '';
    if (!r.actualStartMs) {
      // 未开始：确认停止派发
      ev(r, 'cancelled', r.bizResult, '未开始：确认停止派发');
      A.audit('run_cancel_not_started', 'run', r.id, r.operationId, { reason: reason || '', after: { status: 'cancelled' } });
      A.persist();
      return { ok: true, run: r, final: true, note: '未开始，已停止派发' };
    }
    ev(r, 'cancel_requested', r.bizResult, '已请求取消：等待执行器回执（不得直接显示已取消）');
    A.audit('run_cancel_requested', 'run', r.id, r.operationId, { reason: reason || '', after: { status: 'cancel_requested' } });
    A.persist();
    return { ok: true, run: r, final: false, note: '已受理取消请求，当前显示「取消中」' };
  };

  /* 执行器回执（模拟，可受控切换） */
  N.deliverFeedback = function (runId, feedback) {
    const r = N.get(runId);
    if (!r) return { ok: false, reason: '运行记录不存在' };
    if (r.status !== 'cancel_requested') return { ok: false, reason: '只有「取消中」的作业可接收执行器回执' };
    if (feedback === 'cancelled') {
      ev(r, 'cancelled', r.bizResult, '执行器回执：已取消');
    } else if (feedback === 'completed') {
      r.actualStartMs = r.actualStartMs || A.now();
      ev(r, 'succeeded', 'applied', '执行器回执：取消前已完成（业务已生效，需对账）');
      r.receipt = { receiptId: 'RC-' + A.hash(r.operationId).slice(0, 8), atMs: A.now(), bizStatus: 'applied' };
    } else if (feedback === 'unknown') {
      ev(r, 'unknown', 'unknown', '执行器回执：结果不明 → 转核实');
      r.errorCode = 'receipt_unknown_pending_reconcile';
    } else {
      return { ok: false, reason: '未知回执类型' };
    }
    A.audit('run_executor_feedback', 'run', r.id, r.operationId, { after: { feedback: feedback, status: r.status } });
    A.persist();
    return { ok: true, run: r };
  };

  /* ---------- 核实未知 ---------- */
  N.verify = function (runId, o) {
    o = o || {};
    const r = N.get(runId);
    if (!r) return { ok: false, reason: '运行记录不存在' };
    if (r.status !== 'unknown') return { ok: false, reason: '只有结果未知的记录需要核实' };
    const decision = o.decision;
    if (['applied', 'rejected', 'still_unknown', 'manual'].indexOf(decision) < 0) return { ok: false, reason: '核实结论无效' };
    r.verifyBasis = o.basis || ('按原操作号 ' + r.operationId + ' 查询下游回执（模拟）');
    if (decision === 'applied') {
      ev(r, 'succeeded', 'applied', '核实：业务已生效');
      r.errorCode = 'none'; r.errorMessage = '';
      r.receipt = { receiptId: 'RC-' + A.hash(r.operationId).slice(0, 8), atMs: A.now(), bizStatus: 'applied', verified: true };
    } else if (decision === 'rejected') {
      ev(r, 'failed', 'rejected', '核实：业务未生效且已明确拒绝');
      r.errorCode = 'business_rejected'; r.errorMessage = '核实后确认未生效';
    } else if (decision === 'manual') {
      r.events.push({ atMs: A.now(), status: r.status, bizResult: r.bizResult, note: '转人工裁决（保持未知，禁止重发）' });
      r.manualAdjudication = true;
    } else {
      r.events.push({ atMs: A.now(), status: r.status, bizResult: r.bizResult, note: '核实后仍未知：保持未知，禁止重试/补跑/强制重跑' });
    }
    A.audit('run_verify', 'run', r.id, r.operationId, { reason: o.reason || '', after: { decision: decision, basis: r.verifyBasis } });
    A.persist();
    return { ok: true, run: r };
  };

  /* ---------- 重试（已执行失败；与补跑分开） ---------- */
  N.retry = function (runId, reason) {
    const r = N.get(runId);
    if (!r) return { ok: false, reason: '运行记录不存在' };
    if (r.status === 'unknown') return { ok: false, reason: '结果未知：核实前不重试' };
    if (r.status !== 'failed' && !(r.status === 'succeeded' && r.bizResult === 'rejected')) {
      return { ok: false, reason: '只有已执行失败的实例可重试（未执行期次走补跑）' };
    }
    if (SAFE_RETRY_CODES.indexOf(r.errorCode) < 0) {
      return { ok: false, reason: '错误类型「' + A.label('errorCode', r.errorCode) + '」不允许自动重试：需定位修正或人工处理' };
    }
    const t = T.get(r.taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    const maxAttempts = (t.recovery && t.recovery.maxAttempts) || 2;
    if (r.attempt >= maxAttempts) return { ok: false, reason: '已达单期最大尝试次数 ' + maxAttempts + '（耗尽需告警）' };
    if (A.state.sim.forcedDowntime) return { ok: false, code: 'forced_downtime', reason: '平台强制停机中：禁止派发' };
    if (['draft', 'disabled', 'closed'].indexOf(t.status) >= 0) return { ok: false, code: 'task_not_enabled', reason: '任务未启用：不发起新执行' };
    if (t.status === 'paused') return { ok: false, code: 'task_paused', reason: '任务处于人工暂停：暂停只阻止新启动' };
    const occ = occupiedScopes();
    const blocked = T.resources(t).filter(function (x) { return x.required; }).filter(function (x) {
      return (occ[x.scope] || []).some(function (h) { return h.id !== r.id; });
    });
    if (blocked.length) return { ok: false, code: 'resource_locked', reason: '资源 ' + blocked[0].scope + ' 被占用：重试仍遵守必需互斥' };
    const dd = bizDedup(t, 1);
    if (!dd.ok && dd.code !== 'pending_verify') return { ok: false, code: dd.code, reason: dd.reason, existing: dd.existing };
    r.attempt += 1;
    ev(r, 'running', 'not_applied', '第 ' + r.attempt + ' 次尝试开始（沿用原操作号与数据快照）');
    const out = deriveOutcome(r.operationId + '|' + r.attempt, r.simPlan);
    r.status = out.status; r.bizResult = out.bizResult;
    r.errorCode = out.errorCode; r.errorMessage = out.errorMessage || '';
    r.events.push({ atMs: A.now(), status: out.status, bizResult: out.bizResult, note: out.errorMessage || '重试完成' });
    r.receipt = out.status === 'succeeded' ? { receiptId: 'RC-' + A.hash(r.operationId + r.attempt).slice(0, 8), atMs: A.now(), bizStatus: out.bizResult } : null;
    r.dataBasis = r.dataBasis || '复用原数据快照';
    A.audit('run_retry', 'run', r.id, r.operationId, { reason: reason || '', after: { attempt: r.attempt, status: r.status, bizResult: r.bizResult } });
    A.persist();
    return { ok: true, run: r };
  };

  /* 操作号回查（沿用基线：写作业须匹配授权引用） */
  N.lookup = function (opId, authRef) {
    const r = N.byOperation(opId);
    if (!r) return { ok: false, code: 'operation_not_found', reason: '未找到该操作号：' + opId };
    if (r.mode === 'execute' && r.authRef && authRef !== r.authRef) {
      return { ok: false, code: 'forbidden', reason: '写作业须提供匹配的授权引用（基线口径）', run: r };
    }
    return {
      ok: true, run: r,
      identity: {
        operation_id: r.operationId, job_id: r.id,
        flow_run_id: (r.flow && r.flow.flowRunId) || '', step_id: (r.flow && r.flow.stepId) || '',
        shard_id: (r.flow && r.flow.shardId) || '', round_no: (r.flow && r.flow.roundNo) || 0,
        template_id: r.templateId, template_version: r.templateVersion, mode: r.mode,
        identity_key: r.identityKey, content_digest: r.contentDigest
      }
    };
  };

  /* ---------- 编排节点调用动作模板：不继承定时、不新增计划，保留底层作业 ---------- */
  N.nodeCall = function (o) {
    const tpl = A.tpl.get(o.templateId);
    if (!tpl) return { ok: false, reason: '模板不存在' };
    const ver = A.tpl.version(tpl, o.templateVersion || tpl.currentVersion);
    if (!ver) return { ok: false, reason: '模板版本不存在' };
    if (ver.state === 'archived') return { ok: false, reason: '已归档版本不可被调用' };
    if (tpl.scope === 'private') return { ok: false, reason: '专用模板未开放复用：编排不能直接引用' };
    const operationId = o.operationId || ('op-node-' + nextSeq());
    const dup = N.byOperation(operationId);
    if (dup) {
      if (A.canon(o.inputs || {}) !== A.canon(dup.nodeInputs || {})) {
        return { ok: false, code: 'same_operation_key_different_params', reason: '同操作号异参：拒绝覆盖原结果', existing: dup };
      }
      return { ok: true, duplicate: true, run: dup, reason: '节点重送：返回原记录，不重复执行' };
    }
    const now = A.now();
    const r = newRun({
      kind: 'node_receipt', taskId: '', taskName: '（编排节点调用）',
      templateId: tpl.id, templateVersion: ver.version,
      targetKind: tpl.targetKind, targetRef: tpl.targetRef, targetName: tpl.targetName, targetVersion: tpl.targetVersion,
      source: 'orchestration_node', operationId: operationId,
      status: 'running', bizResult: 'not_applied',
      originalPlannedMs: null, adjustedPlannedMs: null, actualStartMs: now,
      flow: {
        flowRunId: o.flowRunId || '', stepId: o.stepId || '', shardId: o.shardId || '', roundNo: o.roundNo || 0,
        flowStatus: 'running', definitionVersion: ''
      },
      note: '编排节点调用动作模板：保留底层作业与回执，不继承任何任务调度'
    });
    r.nodeInputs = A.clone(o.inputs || {});
    const out = deriveOutcome(operationId, o.simPlan || null);
    r.status = out.status; r.bizResult = out.bizResult; r.errorCode = out.errorCode; r.errorMessage = out.errorMessage || '';
    r.events.push({ atMs: A.now(), status: out.status, bizResult: out.bizResult, note: out.errorMessage || '节点执行完成' });
    if (out.status === 'succeeded') r.receipt = { receiptId: 'RC-' + A.hash(operationId).slice(0, 8), atMs: A.now(), bizStatus: out.bizResult };
    A.state.orchRefs = A.state.orchRefs || [];
    A.state.orchRefs.push({
      id: A.uid('or'), templateId: tpl.id, templateVersion: ver.version,
      flowName: o.flowName || '（编排流程）', flowRunId: r.flow.flowRunId, stepId: r.flow.stepId, createdAtMs: now
    });
    A.audit('orchestration_node_call', 'run', r.id, operationId, {
      after: { flowRunId: r.flow.flowRunId, stepId: r.flow.stepId, shardId: r.flow.shardId, roundNo: r.flow.roundNo, status: r.status }
    });
    A.persist();
    return { ok: true, run: r };
  };

  /* ---------- 触发流程后续结果：不改变已受理事实，不重复启动 ---------- */
  F.setResult = function (runId, flowStatus) {
    const r = N.get(runId);
    if (!r || r.kind !== 'trigger_record') return { ok: false, reason: '不是触发记录' };
    if (!r.flow) return { ok: false, reason: '缺少流程关联' };
    const before = r.flow.flowStatus;
    r.flow.flowStatus = flowStatus;
    r.events.push({ atMs: A.now(), status: r.status, bizResult: r.bizResult, note: '流程实例状态：' + flowStatus + '（触发记录仍为已受理，不重复启动）' });
    A.audit('flow_result', 'run', r.id, r.operationId, { before: { flowStatus: before }, after: { flowStatus: flowStatus, triggerStatus: r.status } });
    A.persist();
    return { ok: true, run: r };
  };

  /* ================= 批量写入（明细级） ================= */
  B.get = function (id) { return A.by(A.state.batches, id); };
  B.items = function (batchId) { return (A.state.items || []).filter(function (i) { return i.batchId === batchId; }); };
  B.stats = function (batchId) {
    const items = B.items(batchId);
    const s = { total: items.length, succeeded: 0, failed: 0, unknown: 0, safeRetry: 0 };
    items.forEach(function (i) {
      if (i.status === 'succeeded') s.succeeded++;
      else if (i.status === 'failed') s.failed++;
      else if (i.status === 'unknown') s.unknown++;
      if (i.status === 'failed' && SAFE_RETRY_CODES.indexOf(i.errorCode) >= 0) s.safeRetry++;
    });
    return s;
  };

  /* 按批次计划生成明细（结果由规则生成，不是固定答案文本） */
  B.create = function (o) {
    const plan = o.plan || { success: 0, failed: 0, unknown: 0, categories: {} };
    const total = plan.success + plan.failed + plan.unknown;
    const batch = {
      id: A.uid('batch'), taskId: o.taskId || '', taskName: o.taskName || '', title: o.title || '批量写入（演练）',
      createdAtMs: A.now(), total: total, plan: A.clone(plan), bizScope: o.bizScope || ''
    };
    A.state.batches.push(batch);
    const failSeq = [];
    Object.keys(plan.categories || {}).forEach(function (code) {
      for (let i = 0; i < plan.categories[code]; i++) failSeq.push(code);
    });
    for (let i = 0; i < total; i++) {
      let status, bizResult, errorCode = 'none', errorMessage = '';
      if (i < plan.success) { status = 'succeeded'; bizResult = 'applied'; }
      else if (i < plan.success + plan.failed) {
        status = 'failed'; bizResult = 'not_applied';
        errorCode = failSeq[i - plan.success] || 'service_unavailable';
        errorMessage = A.label('errorCode', errorCode);
      } else { status = 'unknown'; bizResult = 'unknown'; errorCode = 'receipt_unknown_pending_reconcile'; errorMessage = '回执未知，先核实'; }
      A.state.items.push({
        id: A.uid('item'), batchId: batch.id, seq: i + 1,
        bizKey: (o.bizScope || 'BIZ') + '-' + A.pad(i + 1),
        operationId: 'op-item-' + A.hash(batch.id + ':' + (i + 1)).slice(0, 10),
        attempt: 1, status: status, bizResult: bizResult, errorCode: errorCode, errorMessage: errorMessage,
        receiptId: status === 'succeeded' ? 'RC-' + A.hash(batch.id + i).slice(0, 8) : '',
        verifyBasis: '', history: [{ atMs: A.now(), action: 'created', status: status }],
        simVerify: null
      });
    }
    A.audit('batch_create', 'batch', batch.id, null, { after: { total: total, plan: plan } });
    A.persist();
    return { ok: true, batch: batch };
  };

  /* 批量重试：只选安全可重试项；未知项核实前不得重发；逐项返回结果 */
  B.retrySafe = function (batchId, reason) {
    const batch = B.get(batchId);
    if (!batch) return { ok: false, reason: '批次不存在' };
    const items = B.items(batchId);
    const results = [];
    items.forEach(function (it) {
      if (it.status === 'succeeded') { results.push({ itemId: it.id, seq: it.seq, outcome: 'unprocessed', reason: '已成功：不再派发' }); return; }
      if (it.status === 'unknown') { results.push({ itemId: it.id, seq: it.seq, outcome: 'blocked', reason: '结果未知：核实前不得重发' }); return; }
      if (SAFE_RETRY_CODES.indexOf(it.errorCode) < 0) {
        results.push({ itemId: it.id, seq: it.seq, outcome: 'blocked', reason: '失败原因「' + A.label('errorCode', it.errorCode) + '」不属于安全可重试' });
        return;
      }
      const out = deriveOutcome(it.operationId + '|retry', it.simRetryPlan || { status: 'succeeded', bizResult: 'applied', errorCode: 'none', errorMessage: '' });
      it.attempt += 1;
      it.status = out.status; it.bizResult = out.bizResult; it.errorCode = out.errorCode; it.errorMessage = out.errorMessage || '';
      it.receiptId = out.status === 'succeeded' ? 'RC-' + A.hash(it.operationId + it.attempt).slice(0, 8) : '';
      it.history.push({ atMs: A.now(), action: 'retry', attempt: it.attempt, status: it.status });
      results.push({ itemId: it.id, seq: it.seq, outcome: it.status === 'succeeded' ? 'success' : 'failed', reason: it.errorMessage || '重试完成', attempt: it.attempt });
    });
    A.audit('batch_retry_safe', 'batch', batchId, null, { reason: reason || '', after: { results: results.length } });
    A.persist();
    return { ok: true, results: results };
  };

  B.verifyItem = function (itemId, decision, basis) {
    const it = (A.state.items || []).find(function (x) { return x.id === itemId; });
    if (!it) return { ok: false, reason: '明细不存在' };
    if (it.status !== 'unknown') return { ok: false, reason: '只有未知明细需要核实' };
    if (['applied', 'rejected', 'still_unknown', 'manual'].indexOf(decision) < 0) return { ok: false, reason: '核实结论无效' };
    it.verifyBasis = basis || ('按操作号 ' + it.operationId + ' 反查下游（模拟）');
    if (decision === 'applied') { it.status = 'succeeded'; it.bizResult = 'applied'; it.errorCode = 'none'; it.errorMessage = ''; it.receiptId = 'RC-' + A.hash(it.operationId).slice(0, 8); }
    else if (decision === 'rejected') { it.status = 'failed'; it.bizResult = 'rejected'; it.errorCode = 'business_rejected'; it.errorMessage = '核实后确认未生效'; }
    else if (decision === 'manual') { it.manualAdjudication = true; }
    it.history.push({ atMs: A.now(), action: 'verify', decision: decision, status: it.status });
    A.audit('batch_item_verify', 'batch_item', it.id, it.operationId, { after: { decision: decision, status: it.status } });
    A.persist();
    return { ok: true, item: it };
  };

  /* ================= 队列演练（资源争用、优先级、冲突策略） ================= */
  /* 请求：{ id, label, taskId, resourceScope, required, bizScope, priority, enqueueMs, policy, maxParallel, queueLimit, skippable, overwritable, inFlight } */
  Q.simulate = function (requests) {
    const rows = [];
    const occupancy = {};   // scope -> [{id,label,inFlight,bizScope}]
    const rank = { high: 0, normal: 1, low: 2 };
    // 在途作业先登记占用：优先级不抢占在途作业
    (requests || []).filter(function (q) { return q.inFlight; }).forEach(function (q) {
      occupancy[q.resourceScope] = occupancy[q.resourceScope] || [];
      occupancy[q.resourceScope].push({ id: q.id, label: q.label, inFlight: true, bizScope: q.bizScope });
    });
    const sorted = (requests || []).filter(function (q) { return !q.inFlight; }).sort(function (a, b) {
      const ra = rank[a.priority] === undefined ? 1 : rank[a.priority];
      const rb = rank[b.priority] === undefined ? 1 : rank[b.priority];
      if (ra !== rb) return ra - rb;
      return (a.enqueueMs || 0) - (b.enqueueMs || 0);
    });
    (requests || []).filter(function (q) { return q.inFlight; }).forEach(function (q, i) {
      rows.push({
        order: i + 1, id: q.id, label: q.label, priority: q.priority, enqueueMs: q.enqueueMs,
        resourceScope: q.resourceScope, bizScope: q.bizScope, policy: q.policy || 'queue',
        outcome: 'in_flight', reason: '已在途作业：优先级不抢占在途作业', preempted: false
      });
    });
    sorted.forEach(function (q, idx) {
      const row = {
        order: rows.length + 1, id: q.id, label: q.label, priority: q.priority, enqueueMs: q.enqueueMs,
        resourceScope: q.resourceScope, bizScope: q.bizScope, policy: q.policy || 'queue',
        outcome: 'dispatched', reason: '', preempted: false
      };
      const holders = occupancy[q.resourceScope] || [];
      if (!holders.length) {
        occupancy[q.resourceScope] = occupancy[q.resourceScope] || [];
        occupancy[q.resourceScope].push({ id: q.id, label: q.label, inFlight: false, bizScope: q.bizScope });
        row.outcome = 'dispatched';
        row.reason = '资源空闲：按就绪队列派发';
        rows.push(row);
        return;
      }
      const policy = q.policy || 'queue';
      const blocking = holders;
      if (policy === 'parallel') {
        if (q.required) {
          row.outcome = 'blocked';
          row.reason = '必需互斥不可绕过：不能强行并发';
        } else {
          const cur = occupancy[q.resourceScope].length;
          if (cur < (q.maxParallel || 1)) {
            row.outcome = 'dispatched';
            row.reason = '并行策略：当前并发 ' + (cur + 1) + '/' + (q.maxParallel || 1);
          } else {
            row.outcome = 'queued';
            row.reason = '并行已达上限 ' + (q.maxParallel || 1) + '：进入等待';
          }
        }
      } else if (policy === 'skip') {
        if (q.skippable) { row.outcome = 'skipped'; row.reason = '资源被占用：按跳过策略处置并留痕'; }
        else { row.outcome = 'blocked'; row.reason = '任务未声明可跳过：不能按跳过处理'; }
      } else if (policy === 'keep_latest') {
        const sameScope = blocking.every(function (h) { return h.bizScope === q.bizScope; });
        const notStarted = blocking.every(function (h) { return !h.inFlight; });
        if (!sameScope) { row.outcome = 'blocked'; row.reason = '不同业务范围不得互相覆盖'; }
        else if (!notStarted) { row.outcome = 'blocked'; row.reason = '已有开始执行的请求：保留最新只替换未开始请求'; }
        else if (!q.overwritable) { row.outcome = 'blocked'; row.reason = '未声明允许被覆盖：保留最新不适用'; }
        else {
          row.outcome = 'replaced';
          row.reason = '同一业务范围：替换 ' + blocking.length + ' 条未开始请求（保留被替换记录与关系）';
          row.replaced = blocking.map(function (h) { return h.label; });
          occupancy[q.resourceScope] = [];
        }
      } else {
        const waiting = rows.filter(function (x) { return x.resourceScope === q.resourceScope && x.outcome === 'queued'; }).length;
        if (q.queueLimit && waiting >= q.queueLimit) {
          row.outcome = 'blocked';
          row.reason = '排队已达上限 ' + q.queueLimit + '：记录积压并转人工处置';
        } else {
          row.outcome = 'queued';
          row.reason = '资源被占用：串行排队，不抢占在途作业';
        }
      }
      if (row.outcome === 'dispatched' || row.outcome === 'replaced') {
        occupancy[q.resourceScope] = occupancy[q.resourceScope] || [];
        occupancy[q.resourceScope].push({ id: q.id, label: q.label, inFlight: false, bizScope: q.bizScope });
      }
      rows.push(row);
    });
    return rows;
  };

  /* ================= 巡检：按期次核对（用历史生效配置，不用当前值代替） ================= */
  I.graceMs = function () { return GRACE_MS; };

  I.run = function (o) {
    o = o || {};
    const now = A.now();
    const toMs = o.toMs === undefined ? now : o.toMs;
    const fromMs = o.fromMs === undefined ? now - 30 * 86400000 : o.fromMs;
    const findings = [];
    const tasks = o.taskId ? [T.get(o.taskId)] : (A.state.tasks || []);
    tasks.filter(Boolean).forEach(function (t) {
      const revs = t.revisions || [];
      if (!revs.length) {
        findings.push({ taskId: t.id, taskName: t.name, kind: 'cannot_verify', reason: '缺少历史配置依据：不能用当前值代替', phaseKey: '', expectedMs: null });
        return;
      }
      revs.forEach(function (rev) {
        const segFrom = Math.max(fromMs, rev.fromMs);
        const segTo = Math.min(toMs, rev.toMs === null || rev.toMs === undefined ? toMs : rev.toMs);
        if (segFrom > segTo) return;
        const snap = rev.snapshot;
        const pseudo = {
          id: t.id, name: t.name, status: 'enabled', effectiveFrom: snap.effectiveFrom, effectiveTo: snap.effectiveTo,
          exclusions: snap.exclusions, createdAtMs: t.createdAtMs, pause: null, priority: snap.priority
        };
        (snap.triggers || []).forEach(function (g) {
          const r = A.rules.compute(pseudo, g, { fromMs: segFrom, toMs: segTo, ignoreStatus: true });
          r.items.forEach(function (it) {
            const rec = O.rec(it.phaseKey);
            const runs = (A.state.runs || []).filter(function (x) { return x.phaseKey === it.phaseKey; });
            const expected = it.adjustedPlannedMs;
            const base = {
              taskId: t.id, taskName: t.name, triggerId: g.id, triggerName: g.name,
              phaseKey: it.phaseKey, originalPlannedMs: it.originalPlannedMs, expectedMs: expected,
              rev: rev.rev, calendar: it.calendar, delayed: it.delayed
            };
            if (runs.length) {
              findings.push(Object.assign(base, { kind: 'covered', reason: '已有执行记录（' + runs.map(function (x) { return A.label('jobStatus', x.status); }).join('/') + '）' }));
            } else if (rec && rec.state === 'skipped') {
              findings.push(Object.assign(base, { kind: 'explicitly_skipped', reason: '已明确跳过：按原处置记录，不改判漏执行' }));
            } else if (rec && rec.state === 'cancelled') {
              findings.push(Object.assign(base, { kind: 'explicitly_cancelled', reason: '已取消：按原处置记录' }));
            } else if (rec && rec.override) {
              findings.push(Object.assign(base, { kind: 'adjusted', reason: '已单次改期到 ' + A.fmt(rec.override.toMs) + '：不重复补原时点' }));
            } else if (expected > now - GRACE_MS) {
              findings.push(Object.assign(base, { kind: 'pending', reason: '仍在宽限期内或未到计划时间：不判漏执行' }));
            } else {
              findings.push(Object.assign(base, { kind: 'missed', reason: '应执行且超过宽限期未启动 → 漏执行（保留原计划时间，补跑标记 recovery）' }));
            }
          });
        });
      });
      // 覆盖窗口内没有修订的时段
      const covered = revs.some(function (r) { return r.fromMs <= fromMs && (r.toMs === null || r.toMs === undefined || r.toMs >= fromMs); });
      if (!covered) {
        findings.push({ taskId: t.id, taskName: t.name, kind: 'cannot_verify', phaseKey: '', expectedMs: null, reason: '该时段没有历史配置修订：不能用当前值代替，需人工核对' });
      }
    });
    // 重复巡检不重复建单
    const store = A.state.inspections || (A.state.inspections = []);
    const fresh = [];
    findings.forEach(function (f) {
      if (f.kind !== 'missed') return;
      const dup = store.find(function (s) { return s.phaseKey === f.phaseKey && s.kind === 'missed'; });
      if (dup) { f.duplicateOf = dup.id; f.reason += '（已存在巡检单 ' + dup.id + '，不重复建单）'; }
      else {
        const id = A.uid('insp');
        store.push({ id: id, phaseKey: f.phaseKey, taskId: f.taskId, kind: 'missed', atMs: now, expectedMs: f.expectedMs });
        f.inspectionId = id;
        fresh.push(id);
      }
    });
    const rec = {
      id: A.uid('insp-run'), atMs: now, fromMs: fromMs, toMs: toMs,
      findings: findings, freshCount: fresh.length,
      heartbeat: '巡检心跳 ' + A.fmt(now) + '；核对依据：历史配置修订 + 日历版本 + 期次记录'
    };
    (A.state.inspectionRuns || (A.state.inspectionRuns = [])).push(rec);
    A.audit('inspection_run', 'inspection', rec.id, null, { after: { findings: findings.length, missed: findings.filter(function (f) { return f.kind === 'missed'; }).length } });
    A.persist();
    return { ok: true, record: rec };
  };

  /* ================= 补跑 ================= */
  function dataAvailable(task, dateStr) {
    const list = A.state.dataAvailability || [];
    const hit = list.find(function (d) {
      return (!d.templateId || d.templateId === task.templateId) && dateStr >= d.from && dateStr <= d.to;
    });
    if (!hit) return { ok: true, basis: '无声明限制' };
    return { ok: !!hit.available, basis: hit.note || (hit.available ? '数据可用' : '数据不可用'), range: hit };
  }

  /* 列出候选补跑期次（含可补/不可补与原因） */
  BF.plan = function (taskId, o) {
    o = o || {};
    const t = T.get(taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    const now = A.now();
    const fromMs = o.fromMs === undefined ? now - 30 * 86400000 : o.fromMs;
    const insp = I.run({ taskId: taskId, fromMs: fromMs, toMs: now });
    const ver = T.verOf(t);
    const policy = ver ? ver.backfillDataPolicy : null;
    const rec = t.recovery || {};
    const phases = [];
    insp.record.findings.forEach(function (f) {
      if (f.kind !== 'missed' && f.kind !== 'paused_missed' && !(o.includePaused && f.kind === 'pending')) return;
      const p = {
        phaseKey: f.phaseKey, originalPlannedMs: f.originalPlannedMs, expectedMs: f.expectedMs,
        kind: f.kind, reason: f.reason, can: true, blockReasons: [], dataPolicy: policy || ''
      };
      if (!policy) { p.can = false; p.blockReasons.push('模板未声明补跑取数策略：不得启用自动补跑（历史存量须先补齐，禁止系统猜测）'); }
      if (policy === 'period_snapshot') {
        const d = dataAvailable(t, A.fmtDate(f.expectedMs, A.DEFAULT_TZ));
        if (!d.ok) { p.can = false; p.blockReasons.push('按原期次取数但缺历史依据：' + d.basis + '（禁止用当前值冒充历史值）'); }
        p.dataBasis = '按原期次取数：保留原业务日期 ' + A.fmtDate(f.expectedMs, A.DEFAULT_TZ);
      } else if (policy === 'current_state') {
        p.dataBasis = '按当前状态取数：留存实际取数时点 ' + A.fmt(now);
      }
      const validDays = rec.validDays || 7;
      if (now - f.expectedMs > validDays * 86400000) { p.can = false; p.blockReasons.push('超出补跑有效期 ' + validDays + ' 天'); }
      if (t.effectiveTo && A.fmtDate(f.expectedMs, A.DEFAULT_TZ) > t.effectiveTo) { p.can = false; p.blockReasons.push('任务已超生效期：不补跑'); }
      const rev = T.configAt(t, f.originalPlannedMs);
      if (!rev) { p.can = false; p.blockReasons.push('缺少原期次的配置版本依据：不能用当前配置代替'); }
      else p.configRev = rev.rev;
      const v2 = T.verOf(t);
      if (!v2 || v2.state === 'archived') { p.can = false; p.blockReasons.push('原版本已停用或不兼容：阻断并提示，不静默改绑'); }
      if (t.status === 'paused') { p.can = false; p.blockReasons.push('任务仍处于人工暂停：恢复前不补跑'); }
      phases.push(p);
    });
    return {
      ok: true, phases: phases,
      summary: {
        missed: phases.length,
        can: phases.filter(function (p) { return p.can; }).length,
        cannot: phases.filter(function (p) { return !p.can; }).length
      },
      strategy: rec.strategy || 'manual_confirm',
      dataPolicy: policy || '',
      limits: { validDays: rec.validDays, maxPerBatch: rec.maxPerBatch, maxAttempts: rec.maxAttempts, rateLimitPerMin: rec.rateLimitPerMin }
    };
  };

  /* 执行补跑：四种策略、限流、原期次版本与稳定幂等键 */
  BF.execute = function (taskId, o) {
    o = o || {};
    const t = T.get(taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    const rec = t.recovery || {};
    const strategy = o.strategy || rec.strategy || 'manual_confirm';
    const plan = BF.plan(taskId, { fromMs: o.fromMs });
    if (!plan.ok) return plan;
    let chosen = plan.phases.filter(function (p) { return p.can; });
    const results = [];
    if (strategy === 'skip_all') {
      plan.phases.forEach(function (p) {
        results.push({ phaseKey: p.phaseKey, outcome: 'skipped', reason: '策略：直接跳过（记录期次与原因）' });
      });
      A.audit('backfill_skip_all', 'task', t.id, null, { reason: o.reason || '', after: { count: plan.phases.length } });
      A.persist();
      return { ok: true, results: results, strategy: strategy };
    }
    if (strategy === 'latest_only') {
      chosen.sort(function (a, b) { return b.expectedMs - a.expectedMs; });
      chosen = chosen.slice(0, 1);
      plan.phases.forEach(function (p) {
        if (!p.can) results.push({ phaseKey: p.phaseKey, outcome: 'blocked', reason: p.blockReasons.join('；') });
        else if (chosen.indexOf(p) < 0) results.push({ phaseKey: p.phaseKey, outcome: 'skipped', reason: '策略：仅补最近一次，其余期次逐项记录原因' });
      });
    } else if (strategy === 'manual_confirm') {
      if (!o.confirmed) return { ok: false, reason: '人工确认策略：需先确认补跑范围', needsConfirm: true, plan: plan };
    } else if (strategy === 'each') {
      chosen.sort(function (a, b) { return a.expectedMs - b.expectedMs; });
    }
    const maxPerBatch = rec.maxPerBatch || 5;
    if (chosen.length > maxPerBatch) {
      const over = chosen.slice(maxPerBatch);
      chosen = chosen.slice(0, maxPerBatch);
      over.forEach(function (p) {
        results.push({ phaseKey: p.phaseKey, outcome: 'unprocessed', reason: '超出每批最大期数 ' + maxPerBatch + '：分批确认处置，不丢期次' });
      });
    }
    chosen.forEach(function (p) {
      const r = N.dispatch({
        taskId: t.id, phaseKey: p.phaseKey, source: 'backfill', reason: o.reason || '补跑',
        originalPlannedMs: p.originalPlannedMs, adjustedPlannedMs: p.expectedMs,
        operationId: stableOp('op-bf', p.phaseKey), attempt: 1,
        recovery: true, recoveryOf: p.phaseKey,
        dataPolicy: p.dataPolicy, dataBasis: p.dataBasis,
        force: false
      });
      if (r.ok && r.run) {
        r.run.recovery = true;
        r.run.configRev = p.configRev || t.configRev;
        results.push({ phaseKey: p.phaseKey, outcome: r.queued ? 'queued' : 'success', runId: r.run.id, reason: r.reason || '补跑已派发（保留原计划时间，标记 recovery）' });
      } else {
        results.push({ phaseKey: p.phaseKey, outcome: 'failed', reason: r.reason || '补跑未派发', code: r.code });
      }
    });
    A.audit('backfill_execute', 'task', t.id, null, {
      reason: o.reason || '', after: { strategy: strategy, chosen: chosen.length, results: results.length }
    });
    A.persist();
    return { ok: true, results: results, strategy: strategy, plan: plan };
  };

  /* ================= 批量操作（运行管理） ================= */
  N.batchOp = function (runIds, op, o) {
    o = o || {};
    const results = [];
    (runIds || []).forEach(function (id) {
      const r = N.get(id);
      if (!r) { results.push({ runId: id, outcome: 'unprocessed', reason: '记录不存在' }); return; }
      let res;
      if (op === 'verify') res = N.verify(id, { decision: o.decision || 'applied', reason: o.reason, basis: o.basis });
      else if (op === 'retry') res = N.retry(id, o.reason);
      else if (op === 'cancel') res = N.requestCancel(id, o.reason);
      else if (op === 'reconcile') res = { ok: true, run: r, note: '对账：按操作号与业务账本核对（模拟）' };
      else res = { ok: false, reason: '未知批量操作：' + op };
      results.push({
        runId: id, operationId: r.operationId, taskName: r.taskName,
        outcome: res.ok ? 'success' : 'failed',
        reason: res.ok ? (res.note || res.reason || '已处理') : (res.reason || '未处理')
      });
    });
    A.audit('run_batch_op', 'run_batch', op, null, { reason: o.reason || '', after: { count: results.length, op: op } });
    A.persist();
    return { ok: true, results: results };
  };

  /* 演示数据用：按显式事实落一条运行记录（时间与结果由调用方给出，不经派发判定） */
  N.seedRun = function (o) {
    const t = o.taskId ? T.get(o.taskId) : null;
    const r = newRun({
      kind: o.kind || 'job',
      taskId: o.taskId || '', taskName: t ? t.name : (o.taskName || ''),
      triggerId: o.triggerId || '', triggerName: o.triggerName || '',
      phaseKey: o.phaseKey || '',
      templateId: o.templateId || (t && t.templateId) || '', templateVersion: o.templateVersion || (t && t.templateVersion) || '',
      configRev: o.configRev || (t && t.configRev) || 0,
      targetKind: t ? t.target.kind : (o.targetKind || ''), targetRef: t ? t.target.refId : (o.targetRef || ''),
      targetName: t ? t.target.name : (o.targetName || ''), targetVersion: t ? t.target.version : (o.targetVersion || ''),
      originalPlannedMs: o.originalPlannedMs === undefined ? null : o.originalPlannedMs,
      adjustedPlannedMs: o.adjustedPlannedMs === undefined ? null : o.adjustedPlannedMs,
      actualStartMs: o.actualStartMs === undefined ? null : o.actualStartMs,
      source: o.source || 'schedule',
      operationId: o.operationId || stableOp('op', o.phaseKey || A.uid('seed')),
      attempt: o.attempt || 1,
      status: o.status || 'succeeded', bizResult: o.bizResult || 'applied',
      errorCode: o.errorCode || 'none', errorMessage: o.errorMessage || '',
      mode: o.mode || 'simulate', authRef: o.authRef || '',
      identityKey: t ? identityOf(t, 1) : '', contentDigest: t ? contentOf(t) : '',
      receipt: o.receipt === undefined
        ? (o.status === 'succeeded' || !o.status ? { receiptId: 'RC-' + A.hash(o.operationId || o.phaseKey || '').slice(0, 8), atMs: o.actualStartMs || A.now(), bizStatus: o.bizResult || 'applied' } : null)
        : o.receipt,
      verifyBasis: o.verifyBasis || '',
      flow: o.flow || null, recovery: !!o.recovery,
      dataPolicy: o.dataPolicy || '', dataBasis: o.dataBasis || '',
      batchId: o.batchId || '', note: o.note || '演示数据'
    });
    r.createdAtMs = o.createdAtMs || o.actualStartMs || A.now();
    r.events = [
      { atMs: r.createdAtMs, status: 'accepted', bizResult: 'not_applied', note: '受理' }
    ];
    if (o.actualStartMs) r.events.push({ atMs: o.actualStartMs, status: 'running', bizResult: 'not_applied', note: '开始执行' });
    r.events.push({ atMs: (o.actualStartMs || r.createdAtMs) + 1000, status: r.status, bizResult: r.bizResult, note: o.errorMessage || '执行完成' });
    if (o.cancelRequestedAtMs) { r.cancelRequestedAtMs = o.cancelRequestedAtMs; }
    linkOcc(o.phaseKey, r);
    return r;
  };

  /* 模拟时钟推进（演示用：推进后不自动派发，仅刷新预览与排期） */
  A.advanceClock = function (deltaMs) {
    A.setNow(A.now() + deltaMs);
  };
})();
