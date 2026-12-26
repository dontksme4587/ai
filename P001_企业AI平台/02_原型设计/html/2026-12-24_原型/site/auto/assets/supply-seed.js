/* 自动化任务管理 · 产销场景种子注入（隔离模拟）
 * 等 ATP_READY 后：从同源 /demo/v1/bootstrap 取当前场景，重建干净的产销任务 / 调度 / 运行记录。
 * 不发起任何写请求；不保留设备点检、能耗等旧演示项；场景切换（message: demo-scene-changed）后整页重载。
 * 边界：本脚本只写本隔离副本的本地状态，不连接基线服务、数据库或外部系统。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const POLL_MS = 50;

  function ready() {
    return window.ATP_READY === true && A.state && A.ui && A.task && A.run && A.rules;
  }

  function makeTrigger(item) {
    const desc = item.trigger_cron_desc || '';
    const daily = /每日|每天/.test(desc);
    const type = daily ? 'daily' : 'weekly';
    const g = A.rules.defaultTrigger(type, A.DEFAULT_TZ);
    g.name = desc || ('调度 ' + (item.key || ''));
    g.enabled = true;
    const dayMap = { '日': 0, '天': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 };
    const dayMatch = /周([日天一二三四五六])/.exec(desc);
    const timeMatch = /(\d{1,2}:\d{2})/.exec(desc);
    const at = timeMatch ? timeMatch[1] : '08:00';
    g.spec = daily ? { at: at } : { weekdays: dayMatch ? [dayMap[dayMatch[1]]] : [1], at: at };
    g.effectiveFrom = '';
    g.effectiveTo = '';
    g.calendarRef = { calendarId: 'cal_cn_enterprise', policy: 'follow', fixedVersion: '' };
    g.requireWorkday = false;
    g.window = null;
    g.exclusions = [];
    g.missPolicy = 'skip';
    g.delayTarget = 'next_workday_window_start';
    g.conflictPolicy = 'queue';
    g.queueLimit = 3;
    g.maxParallel = 1;
    return g;
  }

  function apply(b) {
    const empty = A.emptyState();
    /* 保留平台通用日历与 sim 时钟配置，业务实例数据全部清成干净种子 */
    A.state.calendars = empty.calendars;
    A.state.sim = empty.sim;
    ['templates', 'tasks', 'occurrences', 'runs', 'batches', 'items', 'inspections',
      'inspectionRuns', 'pendings', 'drill', 'audit'].forEach(function (k) { A.state[k] = []; });

    /* 纯产销注册表：先清空默认点检 / 能耗 / 旧流程旧动作，再按 bootstrap 目标重建 */
    const reg = empty.registries;
    reg.capabilities = [];
    reg.flows = [];
    reg.nativeActions = [];
    reg.resources = [{ id: 'res_sap_supply', name: 'SAP 产销实例', required: true, desc: '产销计划与库存数据源（模拟）' }];
    const byKind = { capability: reg.capabilities, flow: reg.flows, nativeAction: reg.nativeActions };
    const tasks = (b.auto_tasks || []).slice();
    tasks.forEach(function (item) {
      const tgt = item.target || {};
      const pool = byKind[tgt.kind];
      if (!pool) return;
      if (!pool.find(function (x) { return x.id === tgt.refId; })) {
        pool.push({
          id: tgt.refId, name: tgt.name || tgt.refId, version: tgt.version || 'v1',
          effect: tgt.effect || 'read', idempotent: !!tgt.idempotent,
          desc: tgt.desc || item.desc || '', resources: tgt.resources || []
        });
      }
    });
    A.state.registries = reg;

    const sceneLabel = b.scene_label || '';
    const linkage = b.linkage || {};

    tasks.forEach(function (item) {
      const tgt = item.target || {};
      const triggers = [makeTrigger(item)];
      const name = sceneLabel ? (item.name + '（' + sceneLabel + '）') : item.name;
      const res = A.task.createDirect({
        name: name,
        desc: item.desc || '',
        target: { kind: tgt.kind, refId: tgt.refId, version: tgt.version || 'v1' },
        params: item.params || {},
        triggers: triggers
      });
      if (!res.ok) { console.error('[supply-seed] 任务创建失败：' + res.reason); return; }
      const task = res.task;
      /* 尝试启用；校验未通过时保持合法草稿状态，不伪造启用 */
      const en = A.task.enable(task.id, '产销场景种子初始化');
      if (!en.ok && task.status !== 'draft' && task.status !== 'enabled') task.status = 'draft';

      const note = (item.note || '') + ' · trace_id=' + item.trace_id + ' · job_id=' + item.job_id;
      const run = A.run.seedRun({
        taskId: task.id,
        operationId: item.operation_id,
        triggerName: item.trigger_cron_desc || '',
        actualStartMs: A.now(),
        status: item.status || 'succeeded',
        bizResult: item.bizResult || 'applied',
        note: note,
        flow: {
          flowRunId: linkage.flow_run_id || '',
          stepId: linkage.step_id || '',
          shardId: '',
          roundNo: 1,
          flowStatus: '已完成（模拟）· trace_id=' + (item.trace_id || linkage.trace_id || '') + ' · job_id=' + (item.job_id || linkage.job_id || '')
        }
      });
      /* 附加同号关联标识（详情事件备注里直接展示 trace_id / job_id） */
      run.traceId = item.trace_id;
      run.jobId = item.job_id;
      run.operationId = item.operation_id;
      if (run.events && run.events.length) run.events[run.events.length - 1].note = note;
    });

    A.state.meta.note = '隔离原型本地数据；产销场景种子由 /demo/v1/bootstrap 同源派生（模拟）';
    A.state.meta.demoLoadedAt = new Date(A.now()).toISOString();
    A.persist();
    A.ui.V.menu = 'tasks';
    A.ui.render({ top: true });
  }

  function seed() {
    fetch(location.origin + '/demo/v1/bootstrap', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (b) { apply(b); })
      .catch(function (e) {
        console.error('[supply-seed] bootstrap 读取失败：' + (e && e.message || e));
        /* 读取失败时仍落到干净空库，不注入旧演示数据 */
        const empty = A.emptyState();
        A.state.calendars = empty.calendars;
        A.state.sim = empty.sim;
        ['templates', 'tasks', 'occurrences', 'runs', 'batches', 'items', 'inspections',
          'inspectionRuns', 'pendings', 'drill', 'audit'].forEach(function (k) { A.state[k] = []; });
        const reg0 = empty.registries;
        reg0.capabilities = []; reg0.flows = []; reg0.nativeActions = [];
        reg0.resources = [{ id: 'res_sap_supply', name: 'SAP 产销实例', required: true, desc: '产销计划与库存数据源（模拟）' }];
        A.state.registries = reg0;
        A.persist();
        A.ui.render({ top: true });
      });
  }

  function wait() {
    if (ready()) { seed(); return; }
    setTimeout(wait, POLL_MS);
  }
  wait();

  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'demo-scene-changed') location.reload();
  });

  /* 原顶栏“加载演示场景/清空为隔离空库”会载入旧非产销样例或清空演示库：标 data-dev-note（默认隐藏），并防御性重定向回本演示种子 */
  function guardDemoButtons() {
    Array.from(document.querySelectorAll('button')).forEach(function (b) {
      const t = (b.innerText || b.textContent || '').trim();
      if (t.indexOf('加载演示场景') === 0 || t.indexOf('清空为隔离空库') === 0) {
        if (!b.hasAttribute('data-dev-note')) b.setAttribute('data-dev-note', '');
        if (!b.dataset.supplyGuard) {
          b.dataset.supplyGuard = '1';
          b.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopImmediatePropagation();
            seed();
          }, true);
        }
      }
    });
  }
  setTimeout(guardDemoButtons, 400);
  setInterval(guardDemoButtons, 2500);
})();
