/* 自动化任务管理 · 四菜单交互原型 v1.0 · 演示场景（必须显式加载，全部为隔离模拟数据）
 * 场景可单独加载：daily（日常调度与异常）、drill（资源争用与优先级）、batch（批量写入 100 条演练）。
 * 场景里的期次由规则计算得出，运行结果由场景计划给出；页面上的计数、日期、冲突与结论一律从这些数据推导。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const T = A.task, P = A.tpl, O = A.occ, N = A.run;
  const D = (A.demo = {});

  function pubTpl(o) {
    const tpl = {
      id: o.id, name: o.name, desc: o.desc, usage: o.usage, scope: 'public', ownerTaskId: null,
      targetKind: o.targetKind, targetRef: o.targetRef, targetName: o.targetName, targetVersion: o.targetVersion,
      effect: o.effect, idempotent: o.idempotent, createdAtMs: A.now(), currentVersion: o.currentVersion || 'v1',
      versions: o.versions, derivedFrom: null, archived: false
    };
    A.state.templates.push(tpl);
    return tpl;
  }
  function ver(o) {
    return {
      version: o.version, state: o.state || 'published', createdAtMs: A.now(), frozenAt: null, publishedAt: A.now(),
      params: o.params, resources: o.resources || [], backfillDataPolicy: o.dataPolicy || null,
      logicDigest: A.hash('logic|' + o.targetKind + '|' + o.targetRef + '|' + o.targetVersion),
      contractDigest: A.hash(A.canon(o.params)), note: o.note || '公共模板（隔离模拟）'
    };
  }
  function trig(o) {
    const g = A.rules.defaultTrigger(o.type, o.tz || A.DEFAULT_TZ);
    Object.assign(g, {
      id: o.id || A.uid('trg'), name: o.name, enabled: o.enabled !== false,
      effectiveFrom: o.effectiveFrom || '', effectiveTo: o.effectiveTo || '',
      calendarRef: o.calendarRef || null, requireWorkday: !!o.requireWorkday,
      window: o.window || null, exclusions: o.exclusions || [],
      missPolicy: o.missPolicy || 'skip', delayTarget: o.delayTarget || 'next_workday_window_start',
      conflictPolicy: o.conflictPolicy || 'queue', queueLimit: o.queueLimit === undefined ? 3 : o.queueLimit,
      queueTimeoutSec: 600, maxParallel: o.maxParallel || 1
    });
    g.spec = Object.assign({}, g.spec, o.spec || {});
    if (o.anchor) g.anchor = o.anchor;
    return g;
  }

  /* ---------------- 场景 A：日常调度与异常 ---------------- */
  D.daily = function () {
    const now = A.now();
    const cal = { calendarId: 'cal_cn_enterprise', policy: 'follow', fixedVersion: '' };
    const plantCal = { calendarId: 'cal_plant_a', policy: 'follow', fixedVersion: '' };

    const tplInspect = pubTpl({
      id: 'tpl_pub_inspect', name: '设备点检记录查询', usage: 'query',
      desc: '按设备与时间窗口查询点检记录；公共模板，供任务与编排节点分别使用',
      targetKind: 'capability', targetRef: 'cap_inspect_query', targetName: '设备点检记录查询', targetVersion: 'v1',
      effect: 'read', idempotent: true,
      versions: [ver({
        version: 'v1', targetKind: 'capability', targetRef: 'cap_inspect_query', targetVersion: 'v1',
        params: [{ key: 'deviceId', type: 'string', required: true, default: '', fixed: false, desc: '设备标识（解析资源范围）' }],
        resources: [{ key: 'res_mes', required: true, scopeParam: 'deviceId' }],
        dataPolicy: 'period_snapshot', note: '按原期次取数：补跑必须使用原期次快照'
      })]
    });
    const tplEnergy = pubTpl({
      id: 'tpl_pub_energy', name: '能耗日报取数', usage: 'query',
      desc: '按工厂与日期取能耗日报；v1 与 v2 并存，绑定不自动升级',
      targetKind: 'capability', targetRef: 'cap_energy_daily', targetName: '能耗日报取数', targetVersion: 'v2',
      effect: 'read', idempotent: true, currentVersion: 'v2',
      versions: [
        ver({
          version: 'v1', targetKind: 'capability', targetRef: 'cap_energy_daily', targetVersion: 'v1',
          params: [{ key: 'factory', type: 'string', required: true, default: '', fixed: false, desc: '工厂（解析资源范围）' }],
          resources: [{ key: 'res_energy', required: true, scopeParam: 'factory' }],
          dataPolicy: 'current_state', note: '旧版：按当前状态取数'
        }),
        ver({
          version: 'v2', targetKind: 'capability', targetRef: 'cap_energy_daily', targetVersion: 'v2',
          params: [
            { key: 'factory', type: 'string', required: true, default: '', fixed: false, desc: '工厂（解析资源范围）' },
            { key: 'dateBasis', type: 'string', required: false, default: 'period', fixed: false, desc: '取数口径' }
          ],
          resources: [{ key: 'res_energy', required: true, scopeParam: 'factory' }],
          dataPolicy: 'current_state', note: '新版：新增取数口径参数'
        })
      ]
    });
    const tplArchive = pubTpl({
      id: 'tpl_pub_archive', name: '快照归档', usage: 'action',
      desc: '把指定快照写入本地归档记录（幂等）',
      targetKind: 'native', targetRef: 'act_snapshot_archive', targetName: '快照归档', targetVersion: 'v1',
      effect: 'write', idempotent: true,
      versions: [ver({
        version: 'v1', targetKind: 'native', targetRef: 'act_snapshot_archive', targetVersion: 'v1',
        params: [{ key: 'archiveScope', type: 'string', required: true, default: '', fixed: false, desc: '归档范围（解析资源范围）' }],
        resources: [{ key: 'res_local', required: true, scopeParam: 'archiveScope' }],
        dataPolicy: 'current_state'
      })]
    });
    const tplFlow = pubTpl({
      id: 'tpl_pub_flow', name: '缺料跟进流程触发', usage: 'trigger',
      desc: '触发已发布流程；自动化只记触发与受理，不代执行',
      targetKind: 'flow', targetRef: 'flow_shortage_followup', targetName: '缺料跟进流程', targetVersion: 'v2',
      effect: 'write', idempotent: true,
      versions: [ver({
        version: 'v1', targetKind: 'flow', targetRef: 'flow_shortage_followup', targetVersion: 'v2',
        params: [{ key: 'flowInputs', type: 'object', required: false, default: '', fixed: false, desc: '传给流程的输入' }],
        resources: [], dataPolicy: null, note: '触发型模板：补跑只核对是否已受理'
      })]
    });

    /* 任务 1：设备点检日汇总（两个触发器：工作日 + 月末） */
    const t1 = {
      id: 'task_inspect', name: '设备点检日汇总', desc: '非采购场景：按设备汇总点检记录', status: 'enabled', source: 'manual',
      createdAtMs: now - 20 * 86400000, updatedAtMs: now,
      target: { kind: 'capability', refId: 'cap_inspect_query', name: '设备点检记录查询', version: 'v1' },
      templateId: tplInspect.id, templateVersion: 'v1',
      templateBinding: { lockedAt: now - 20 * 86400000, reason: '首次启用锁定' },
      params: { deviceId: 'DEV-A-01' },
      effectiveFrom: '2026-12-01', effectiveTo: '2027-06-30', exclusions: ['2026-12-31'],
      priority: 'normal',
      conflict: { policy: 'queue', queueLimit: 3, queueTimeoutSec: 600, maxParallel: 1, skippable: false, overwritable: false, bizScope: '' },
      recovery: { strategy: 'each', validDays: 7, maxPerBatch: 5, maxAttempts: 2, rateLimitPerMin: 2, onFail: 'continue', autoBackfill: true },
      configRev: 0, revisions: [], pause: null, closed: null, lastRunId: null,
      triggers: [
        trig({
          id: 'trg_inspect_workday', name: '工作日 08:00', type: 'workday', spec: { at: '08:00' },
          calendarRef: cal, window: { start: '08:00', end: '18:00' },
          missPolicy: 'delay', delayTarget: 'next_workday_window_start'
        }),
        trig({
          id: 'trg_inspect_monthend', name: '月末工作日 09:00', type: 'monthly',
          spec: { mode: 'last_workday', n: 1, unit: 'workday', at: '09:00' },
          calendarRef: cal, missPolicy: 'skip'
        })
      ]
    };
    /* 任务 2：能耗日报取数（工厂 A 日历，高优先级） */
    const t2 = {
      id: 'task_energy', name: '能耗日报取数（工厂A）', desc: '引用工厂 A 日历；优先级高', status: 'enabled', source: 'template',
      createdAtMs: now - 18 * 86400000, updatedAtMs: now,
      target: { kind: 'capability', refId: 'cap_energy_daily', name: '能耗日报取数', version: 'v2' },
      templateId: tplEnergy.id, templateVersion: 'v1',
      templateBinding: { lockedAt: now - 18 * 86400000, reason: '从模板创建并锁定 v1' },
      params: { factory: '工厂A' },
      effectiveFrom: '', effectiveTo: '', exclusions: [],
      priority: 'high',
      conflict: { policy: 'queue', queueLimit: 2, queueTimeoutSec: 600, maxParallel: 1, skippable: false, overwritable: false, bizScope: '' },
      recovery: { strategy: 'latest_only', validDays: 3, maxPerBatch: 2, maxAttempts: 2, rateLimitPerMin: 1, onFail: 'pause', autoBackfill: true },
      configRev: 0, revisions: [], pause: null, closed: null, lastRunId: null,
      triggers: [
        trig({
          id: 'trg_energy_daily', name: '每日 07:30', type: 'daily', spec: { at: '07:30' },
          calendarRef: plantCal, window: { start: '06:00', end: '20:00' }, missPolicy: 'skip'
        })
      ]
    };
    /* 任务 3：触发编排（只记触发与受理） */
    const t3 = {
      id: 'task_flow', name: '缺料跟进流程触发', desc: '触发已发布流程；自动化只记触发与受理', status: 'enabled', source: 'manual',
      createdAtMs: now - 15 * 86400000, updatedAtMs: now,
      target: { kind: 'flow', refId: 'flow_shortage_followup', name: '缺料跟进流程', version: 'v2' },
      templateId: tplFlow.id, templateVersion: 'v1',
      templateBinding: { lockedAt: now - 15 * 86400000, reason: '首次启用锁定' },
      params: { flowInputs: { scope: '工厂A' } },
      effectiveFrom: '', effectiveTo: '', exclusions: [],
      priority: 'normal',
      conflict: { policy: 'queue', queueLimit: 3, queueTimeoutSec: 600, maxParallel: 1, skippable: false, overwritable: false, bizScope: '' },
      recovery: { strategy: 'manual_confirm', validDays: 7, maxPerBatch: 5, maxAttempts: 1, rateLimitPerMin: 1, onFail: 'continue', autoBackfill: false },
      configRev: 0, revisions: [], pause: null, closed: null, lastRunId: null,
      triggers: [
        trig({
          id: 'trg_flow_cron', name: '工作日 09:00（Cron）', type: 'cron', spec: { expr: '0 9 * * 1-5' },
          calendarRef: cal, missPolicy: 'skip'
        })
      ]
    };
    /* 任务 4：编排登记来源（待编排仅作来源筛选，不是运行前置） */
    const t4 = {
      id: 'task_orch_registered', name: '库存可用量日检（编排登记）', desc: '由编排登记的定时需求，尚未启用', status: 'draft', source: 'orchestration',
      createdAtMs: now - 2 * 86400000, updatedAtMs: now,
      target: { kind: 'capability', refId: 'cap_stock_available', name: '库存可用量查询', version: 'v1' },
      templateId: null, templateVersion: null, templateBinding: null,
      params: { factory: '工厂A' }, effectiveFrom: '', effectiveTo: '', exclusions: [],
      priority: 'normal',
      conflict: { policy: 'queue', queueLimit: 3, queueTimeoutSec: 600, maxParallel: 1, skippable: false, overwritable: false, bizScope: '' },
      recovery: { strategy: 'manual_confirm', validDays: 7, maxPerBatch: 5, maxAttempts: 2, rateLimitPerMin: 2, onFail: 'continue', autoBackfill: false },
      configRev: 0, revisions: [], pause: null, closed: null, lastRunId: null, triggers: []
    };
    [t1, t2, t3, t4].forEach(function (t) {
      A.state.tasks.push(t);
      t.revisions = [{
        rev: 1, fromMs: t.createdAtMs, toMs: null, reason: '场景初始配置',
        snapshot: {
          name: t.name, target: A.clone(t.target), templateId: t.templateId, templateVersion: t.templateVersion,
          params: A.clone(t.params), effectiveFrom: t.effectiveFrom, effectiveTo: t.effectiveTo,
          exclusions: A.clone(t.exclusions), triggers: A.clone(t.triggers),
          priority: t.priority, conflict: A.clone(t.conflict), recovery: A.clone(t.recovery)
        }
      }];
      t.configRev = 1;
    });
    // 编排登记的任务补一个专用草稿模板，便于走「直接新建」之外的入口
    const tplOrch = P.createPrivateDraft(t4, t4.target, t4.params, '编排登记需求（演示）');
    t4.templateId = tplOrch.id;
    t4.templateVersion = 'v1';
    t4.revisions[0].snapshot.templateId = t4.templateId;
    t4.revisions[0].snapshot.templateVersion = 'v1';

    /* ---- 历史期次与运行（由规则计算期次，结果由场景计划给出） ---- */
    const from = now - 12 * 86400000;
    function seedHistory(task, trigger, plan) {
      const r = A.rules.compute(task, trigger, { fromMs: from, toMs: now, ignoreStatus: true });
      const items = r.items.slice().sort(function (a, b) { return a.adjustedPlannedMs - b.adjustedPlannedMs; });
      const n = items.length;
      const missedIdx = [];
      if (plan.missedEarlier && n > 3) missedIdx.push(1);
      if (plan.missedMiddle && n > 4) missedIdx.push(Math.floor(n / 2));
      const failIdx = plan.failed !== undefined ? plan.failed : -1;
      const unknownIdx = plan.unknown !== undefined ? plan.unknown : -1;
      const missedDates = [];
      items.forEach(function (it, idx) {
        const missed = missedIdx.indexOf(idx) >= 0;
        O.seedRec({
          phaseKey: it.phaseKey, taskId: task.id, triggerId: trigger.id,
          originalPlannedMs: it.originalPlannedMs, adjustedPlannedMs: it.adjustedPlannedMs,
          state: missed ? null : 'done', note: missed ? '场景：应执行未启动（用于巡检演示）' : ''
        });
        if (missed) { missedDates.push(A.fmtDate(it.adjustedPlannedMs, trigger.tz)); return; }
        const isFail = idx === failIdx, isUnknown = idx === unknownIdx;
        const status = isFail ? 'failed' : isUnknown ? 'unknown' : 'succeeded';
        const biz = isFail ? 'not_applied' : isUnknown ? 'unknown' : 'applied';
        const code = isFail ? 'service_unavailable' : isUnknown ? 'receipt_unknown_pending_reconcile' : 'none';
        const run = N.seedRun({
          taskId: task.id, triggerId: trigger.id, triggerName: trigger.name,
          phaseKey: it.phaseKey, source: 'schedule',
          originalPlannedMs: it.originalPlannedMs, adjustedPlannedMs: it.adjustedPlannedMs,
          actualStartMs: it.adjustedPlannedMs + 30000,
          status: status, bizResult: biz, errorCode: code,
          errorMessage: isFail ? '服务暂不可用（可安全重试）' : isUnknown ? '回执未知，挂起对账' : '',
          dataPolicy: task.templateId === tplInspect.id ? 'period_snapshot' : 'current_state'
        });
        const rec = O.rec(it.phaseKey);
        if (rec) { rec.state = status === 'succeeded' ? 'done' : status; rec.runIds = [run.id]; }
      });
      return { items: items, missedDates: missedDates };
    }

    const h1 = seedHistory(t1, t1.triggers[0], { missedEarlier: true, missedMiddle: true, failed: 2, unknown: 4 });
    seedHistory(t1, t1.triggers[1], {});
    seedHistory(t2, t2.triggers[0], {});
    const h3 = seedHistory(t3, t3.triggers[0], {});

    // 触发记录：流程后续失败不改变已受理事实
    (A.state.runs || []).filter(function (r) { return r.taskId === t3.id; }).forEach(function (r, i) {
      r.kind = 'trigger_record';
      r.status = 'accepted';
      r.bizResult = 'not_applied';
      r.actualStartMs = null;
      r.flow = { flowRunId: 'FR-' + (1000 + i), stepId: '', shardId: '', roundNo: 0, flowStatus: i === 0 ? 'failed' : 'running', definitionVersion: t3.target.version };
      r.events.push({ atMs: r.createdAtMs + 2000, status: 'accepted', bizResult: 'not_applied', note: '触发记录：流程实例 ' + r.flow.flowRunId + ' 已受理' });
      if (i === 0) r.events.push({ atMs: r.createdAtMs + 60000, status: 'accepted', bizResult: 'not_applied', note: '流程实例失败：触发记录仍为已受理，不重复启动' });
      const rec = O.rec(r.phaseKey);
      if (rec) rec.state = 'done';
    });
    void h3;

    // 数据可用期：让较早那期漏执行「缺历史依据」，验证不得用当前值代替
    A.state.dataAvailability = A.state.dataAvailability || [];
    if (h1.missedDates.length) {
      const d = h1.missedDates[0];
      A.state.dataAvailability.push({
        templateId: tplInspect.id, from: d, to: d, available: false,
        note: '点检历史快照缺失（演示）：按原期次取数不可补，禁止用当前值冒充'
      });
    }

    // 编排节点调用动作模板：保留底层作业与回执，不新增计划
    N.nodeCall({
      templateId: tplInspect.id, templateVersion: 'v1',
      flowRunId: 'FR-DEMO-1', stepId: 'S3', shardId: 'shard-2', roundNo: 1,
      flowName: '设备点检周报流程',
      inputs: { deviceId: 'DEV-A-01' },
      simPlan: { status: 'succeeded', bizResult: 'applied', errorCode: 'none', errorMessage: '' }
    });

    A.audit('load_demo_pack', 'prototype', 'daily', null, { after: { tasks: 4, templates: 5 } });
  };

  /* ---------------- 场景 B：资源争用与优先级（可修改的演练数据） ---------------- */
  D.drill = function () {
    const now = A.now();
    A.state.drill = [
      { id: 'd1', label: '在途作业（库存同步）', taskId: '', resourceScope: 'res_sap_east@工厂A', required: true, bizScope: 'SAP-工厂A-库存', priority: 'low', enqueueMs: now - 60000, policy: 'queue', queueLimit: 2, maxParallel: 1, skippable: false, overwritable: false, inFlight: true },
      { id: 'd2', label: '库存同步（高优先级）', taskId: '', resourceScope: 'res_sap_east@工厂A', required: true, bizScope: 'SAP-工厂A-库存', priority: 'high', enqueueMs: now, policy: 'queue', queueLimit: 2, maxParallel: 1, skippable: false, overwritable: false, inFlight: false },
      { id: 'd3', label: '库存同步（保留最新·同范围）', taskId: '', resourceScope: 'res_sap_east@工厂B', required: true, bizScope: 'SAP-工厂B-库存', priority: 'normal', enqueueMs: now + 1000, policy: 'keep_latest', queueLimit: 2, maxParallel: 1, skippable: false, overwritable: true, inFlight: false },
      { id: 'd4', label: '库存同步（保留最新·新请求）', taskId: '', resourceScope: 'res_sap_east@工厂B', required: true, bizScope: 'SAP-工厂B-库存', priority: 'normal', enqueueMs: now + 2000, policy: 'keep_latest', queueLimit: 2, maxParallel: 1, skippable: false, overwritable: true, inFlight: false },
      { id: 'd5', label: '采购申请写入（不同业务范围）', taskId: '', resourceScope: 'res_sap_east@工厂B', required: true, bizScope: 'SAP-工厂B-采购', priority: 'normal', enqueueMs: now + 3000, policy: 'keep_latest', queueLimit: 2, maxParallel: 1, skippable: false, overwritable: true, inFlight: false },
      { id: 'd6', label: '本地归档（可并行·非必需）', taskId: '', resourceScope: 'res_local@归档', required: false, bizScope: '本地归档', priority: 'low', enqueueMs: now + 4000, policy: 'parallel', queueLimit: 2, maxParallel: 2, skippable: false, overwritable: false, inFlight: false },
      { id: 'd7', label: '点检汇总（可跳过）', taskId: '', resourceScope: 'res_mes@DEV-A-01', required: true, bizScope: 'MES-DEV-A-01', priority: 'normal', enqueueMs: now + 5000, policy: 'skip', queueLimit: 2, maxParallel: 1, skippable: true, overwritable: false, inFlight: false },
      { id: 'd8', label: '点检汇总（占用中）', taskId: '', resourceScope: 'res_mes@DEV-A-01', required: true, bizScope: 'MES-DEV-A-01', priority: 'high', enqueueMs: now + 1000, policy: 'queue', queueLimit: 2, maxParallel: 1, skippable: false, overwritable: false, inFlight: true }
    ];
    A.audit('load_demo_pack', 'prototype', 'drill', null, { after: { requests: A.state.drill.length } });
  };

  /* ---------------- 场景 C：批量写入 100 条演练 ---------------- */
  D.batch = function () {
    const now = A.now();
    const res = T.createDirect({
      name: '需求申请批量写入（演练）',
      desc: '非幂等写入：必须防重与逐项对账',
      target: { kind: 'native', refId: 'act_batch_write', version: 'v1' },
      params: { factory: '工厂A' }
    });
    if (!res.ok) return res;
    const t = res.task;
    t.triggers = [trig({ id: 'trg_batch_manual', name: '手动触发', type: 'manual' })];
    t.priority = 'normal';
    t.conflict = { policy: 'queue', queueLimit: 1, queueTimeoutSec: 600, maxParallel: 1, skippable: false, overwritable: false, bizScope: '' };
    T.update(t.id, { triggers: t.triggers }, '场景：补充手动触发器');
    const en = T.enable(t.id, '场景：启用批量写入演练任务');
    const ver = T.verOf(t);
    if (ver) { ver.backfillDataPolicy = 'current_state'; t.recovery.autoBackfill = true; }

    const b = A.batch.create({
      taskId: t.id, taskName: t.name, title: '需求申请批量写入（100 条演练）',
      bizScope: 'SAP-工厂A-采购',
      plan: { success: 80, failed: 15, unknown: 5, categories: { service_unavailable: 6, business_rejected: 5, validation_error: 4 } }
    });
    const run = N.seedRun({
      taskId: t.id, triggerId: t.triggers[0].id, triggerName: '手动触发',
      source: 'manual', status: 'succeeded', bizResult: 'not_applied',
      errorCode: 'none', errorMessage: '',
      actualStartMs: now - 3600000, originalPlannedMs: null, adjustedPlannedMs: null,
      batchId: b.batch.id, note: '批量写入：批次已受理，明细逐项核对'
    });
    run.batchId = b.batch.id;
    A.state.items.forEach(function (it) { it.runId = run.id; });
    void en;
    A.audit('load_demo_pack', 'prototype', 'batch', null, { after: { task: t.id, batch: b.batch.id, total: b.batch.total } });
    return { ok: true, task: t, batch: b.batch };
  };

  D.PACKS = [
    { id: 'daily', name: '日常调度与异常', desc: '4 个任务、5 个模板、历史期次与运行、编排节点回执、触发记录、巡检与补跑素材', load: D.daily },
    { id: 'drill', name: '资源争用与优先级', desc: '8 条可修改的演练请求：在途不抢占、保留最新范围校验、并行与跳过', load: D.drill },
    { id: 'batch', name: '批量写入 100 条演练', desc: '80 成功 / 15 失败 / 5 未知，明细级防重与对账', load: D.batch }
  ];

  D.load = function (packId) {
    const pack = D.PACKS.find(function (p) { return p.id === packId; });
    if (!pack) return { ok: false, reason: '未知场景：' + packId };
    const packs = A.state.meta.packs || (A.state.meta.packs = []);
    if (packs.indexOf(packId) >= 0) return { ok: false, reason: '该场景已加载：' + pack.name };
    pack.load();
    packs.push(packId);
    A.state.meta.demoLoadedAt = new Date(A.now()).toISOString();
    A.persist();
    A.emit('reset');
    return { ok: true, pack: pack };
  };
})();
