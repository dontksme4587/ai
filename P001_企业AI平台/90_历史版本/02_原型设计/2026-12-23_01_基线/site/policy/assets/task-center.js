/* ============================================================================
 * v0.23 新增：统一任务中心（把"跑一次批量处理"抽象成一套任务）
 *
 *   背景（用户裁决「统一」）：数据引擎的数据同步是标准 JOB，而 来源解析 / 质量检查 /
 *   图谱构建 各自是一套"记录"，同类事情两种做法。本文件把四类动作统一为一套任务：
 *     任务实例 = 任务编号 / 类型 / 触发方式（周期·事件·手动）/ 触发来源 /
 *                输入版本（数据版本·规则版本·模型版本·对象版本·构建版本）/
 *                范围 / 状态 / 开始结束时间 / 日志 / 失败原因与重试 / 可终止 / 产出与版本 / 关联入口
 *   原则：不重复造轮子 —— 运行仍然调用既有能力（R.parse / DS.qualityIssues / DS.buildGraph），
 *         任务中心只负责"统一抽象 + 统一发起 + 统一查看/重试"；既有记录在首次初始化时一次性
 *         导入为历史任务，避免出现两套互相矛盾的账。
 *   ⚠ 演示边界：任务即时完成（无真实调度与进度）；"终止"能力仅对运行中的任务开放，
 *     数据引擎既有的运行中 JOB 也纳入同一列表。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var DS = global.DS;
  if (!DS) { if (global.console) global.console.error('[TASK] 需要先加载 data-store.js'); return; }
  function st() { return DS.state(); }
  function S() { var s = st(); if (!s.tasks) s.tasks = { runs: [], imported: false }; return s.tasks; }
  function pad(n) { return ('0' + n).slice(-2); }
  function now() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function eid() { var s = S(); return 'TK-' + ('0000' + (s.runs.length + 1)).slice(-4); }
  var TYPES = [
    { k: 'data-sync', name: '数据同步', engine: '数据引擎', trig: '周期', desc: '按排程从数据源同步数据；由数据引擎执行（本中心只作统一视图）' },
    { k: 'source-parse', name: '解析与识别', engine: '数据引擎 / 数据接入', trig: '手动·事件', desc: '发现来源数据对象与字段，识别字段并保留来源差异；数据源变化后可重跑' },
    { k: 'quality-check', name: '质量检查', engine: '数据治理', trig: '事件·手动', desc: '按质量规则版本对源数据对象做检查；规则变化触发重跑' },
    { k: 'graph-build', name: '图谱构建', engine: '知识图谱引擎', trig: '事件·手动', desc: '全量 / 增量构建；依赖已发布数据集版本与模型版本' }
  ];
  function typeName(k) { var t = TYPES.filter(function (x) { return x.k === k; })[0]; return t ? t.name : k; }
  function mapStatus(s) {
    if (s === '成功' || s === '正常' || s === '已完成') return '成功';
    if (s === '部分成功') return '部分成功';
    if (s === '失败' || s === '异常') return '失败';
    if (s === '无可识别对象' || s === '无产出') return '无产出';
    if (s === '运行中') return '运行中';
    if (s === '等待') return '等待';
    if (s === '已终止') return '已终止';
    return s || '成功';
  }
  /* ---------------- 一次性导入历史（保持单一账本） ---------------- */
  function importLegacy() {
    var s = S();
    /* 旧版本把数据源解析记录导入成了「历史任务·仅日志」；解析不再保留日志，这里直接清掉 */
    if (s.runs.some(function (r) { return r.imported && r.type === 'source-parse'; })) {
      s.runs = s.runs.filter(function (r) { return !(r.imported && r.type === 'source-parse'); });
      DS.persist();
    }
    if (s.imported) return;
    /* 1) 来源解析：不再从解析日志导入（解析不保留日志，过程只存在于 5 步闭环任务卡里） */
    /* 2) 图谱构建（来自构建记录） */
    (DS.graphRuns ? DS.graphRuns() : []).slice().reverse().forEach(function (r) {
      s.runs.push({ id: 'TK-' + ('0000' + (s.runs.length + 1)).slice(-4), type: 'graph-build', typeName: '图谱构建',
        trigger: r.kind === 'incr' ? '事件' : '手动', triggerFrom: r.kind === 'incr' ? '数据变化（增量）' : '用户在模块04 手动发起',
        inputs: { modelVer: DS.VOCAB.modelVer, buildVer: r.ver },
        scope: (r.scope || []).join('；') || '全部已发布源数据对象与已发布模型',
        status: mapStatus(r.status), at: r.at, endedAt: r.at,
        output: { summary: r.status === '成功' ? ('节点 ' + r.nodes + ' / 关系 ' + r.edges + '（' + r.mode + '）') : (r.err || ''),
          version: r.ver, counts: { nodes: r.result ? r.result.nodes.length : r.nodes, edges: r.result ? r.result.edges.length : r.edges } },
        logs: [{ at: r.at, msg: '构建方式：' + r.mode + '｜依赖检查：' + (r.dep && r.dep.pass ? '通过' : '未通过') }]
          .concat(r.status === '失败' ? [{ at: r.at, msg: '失败原因：' + (r.err || '') }] : []),
        imported: true, links: { view: 'kgengine', tab: 'build' } });
    });
    /* 3) 质量检查（首轮检查，规则版本为当前版本） */
    var q = DS.qCounts ? DS.qCounts() : { total: 0 };
    s.runs.push({ id: 'TK-' + ('0000' + (s.runs.length + 1)).slice(-4), type: 'quality-check', typeName: '质量检查',
      trigger: '事件', triggerFrom: '质量规则版本 ' + DS.VOCAB.ruleVer + ' 生效',
      inputs: { ruleVer: DS.VOCAB.ruleVer },
      scope: '全部已启用源数据对象（记录级扫描）', status: '成功',
      at: '2026-12-12 09:40', endedAt: '2026-12-12 09:40',
      output: { summary: '命中问题 ' + q.total + ' 类（确定 ' + (q.确定 || 0) + ' / 疑似 ' + (q.疑似 || 0) + '）', counts: { issues: q.total } },
      logs: [{ at: '2026-12-12 09:40', msg: '按规则 ' + DS.VOCAB.ruleVer + ' 扫描完成；命中 ' + q.total + ' 类问题' }],
      imported: true, links: { view: 'datagov', tab: 'problems' } });
    s.imported = true;
    DS.persist();
  }
  /* ---------------- 统一发起：运行 / 重试 ---------------- */
  function run(type, opts) {
    opts = opts || {};
    var s = S(), at = now(), id = eid();
    var t = { id: id, type: type, typeName: typeName(type), trigger: opts.trigger || (type === 'data-sync' ? '周期' : '手动'),
      triggerFrom: opts.triggerFrom || (opts.retryOf ? ('重试自 ' + opts.retryOf) : '用户手动发起'),
      reason: opts.reason || '',
      srcIds: (opts.srcIds || []).slice(),
      objects: (opts.objects || []).slice(),
      batch: opts.batch || '',
      inputs: { dataVer: opts.dataVer || '', ruleVer: DS.VOCAB.ruleVer, modelVer: DS.VOCAB.modelVer, objVer: DS.VOCAB.objVer },
      scope: opts.scope || '', status: '运行中', at: at, endedAt: '', output: {}, logs: [{ at: at, msg: '任务开始（' + typeName(type) + '，触发方式 ' + (opts.trigger || '手动') + '）' }],
      error: '', retryOf: opts.retryOf || '', tries: opts.tries || 1 };
    if (type === 'data-sync') {
      t.run = '只读：由数据引擎执行同步，本中心提供统一视图';
      t.status = '等待'; t.logs.push({ at: at, msg: '数据同步由数据引擎按排程执行；本中心不重复实现调度' });
    } else if (type === 'source-parse') {
      if (!global.DS.reg || !DS.reg.parse) { t.status = '失败'; t.error = '数据接入能力不可用'; }
      else {
        var ids = opts.srcIds || [];
        t.scope = '数据源 ' + (ids.join(' / ') || '（未指定）');
        var res = DS.reg.parse(ids);
        var okAll = res.length && res.every(function (x) { return x.status === '成功'; });
        var anyFail = res.some(function (x) { return x.status === '失败' || x.status === '未解析'; });
        t.status = !res.length ? '无产出' : (anyFail ? (res.some(function (x) { return x.status === '成功' || x.status === '部分成功'; }) ? '部分成功' : '失败') : (okAll ? '成功' : '部分成功'));
        t.output = { summary: res.map(function (x) { return x.src + '：' + x.status + '（对象 ' + x.objects + ' 个）'; }).join('；'),
          counts: { sources: res.length, objects: res.reduce(function (a, x) { return a + (x.objects || 0); }, 0) }, detail: res };
        res.forEach(function (x) { t.logs.push({ at: at, msg: x.src + ' → ' + x.status + (x.note ? ('：' + x.note) : '') }); });
        t.links = { view: 'datahub', tab: 'objects' };
      }
    } else if (type === 'quality-check') {
      var q = DS.qualityIssues ? DS.qualityIssues() : [];
      var qc = DS.qCounts ? DS.qCounts() : { total: 0, 确定: 0, 疑似: 0 };
      t.status = '成功';
      t.scope = opts.scope || '全部已启用源数据对象（记录级扫描）';
      t.output = { summary: '命中问题 ' + qc.total + ' 类（确定 ' + qc.确定 + ' / 疑似 ' + qc.疑似 + '），命中记录 ' + q.reduce(function (a, x) { return a + (x.count || 0); }, 0) + ' 条',
        counts: { issues: qc.total, records: q.reduce(function (a, x) { return a + (x.count || 0); }, 0) } };
      t.logs.push({ at: at, msg: '按规则 ' + DS.VOCAB.ruleVer + ' 扫描完成' });
      t.links = { view: 'datagov', tab: 'problems' };
    } else if (type === 'graph-build') {
      var kind = opts.kind || 'full';
      var r = DS.buildGraph(kind);
      t.status = mapStatus(r.status);
      t.error = r.err || '';
      t.inputs.buildVer = r.ver;
      t.scope = (r.scope || []).join('；') || '全部已发布源数据对象与已发布模型';
      t.output = { summary: r.status === '成功' ? ('节点 ' + r.nodes + ' / 关系 ' + r.edges + '（' + r.mode + '）') : (r.err || ''),
        version: r.ver, counts: { nodes: r.result ? r.result.nodes.length : r.nodes, edges: r.result ? r.result.edges.length : r.edges } };
      t.logs.push({ at: at, msg: '依赖检查：' + (r.dep && r.dep.pass ? '通过' : '未通过（' + (r.dep ? r.dep.err : 0) + ' 项错误）') });
      if (r.err) t.logs.push({ at: at, msg: '失败原因：' + r.err });
      t.links = { view: 'kgengine', tab: 'build' };
    }
    t.endedAt = t.status === '运行中' ? '' : now();
    s.runs.push(t);
    DS.persist();
    DS.audit('发起任务', id + ' ' + typeName(type), (opts.retryOf ? ('重试自 ' + opts.retryOf) : '—'), t.status + (t.output.summary ? ('：' + t.output.summary.slice(0, 40)) : ''));
    return t;
  }
  function retry(taskId) {
    var t = task(taskId);
    if (!t) return { err: '任务不存在' };
    if (t.status === '运行中') return { err: '任务仍在运行中，请等结束后再重试' };
    if (t.type === 'data-sync') return { err: '数据同步任务由数据引擎负责，不在本中心重试' };
    var opts = { retryOf: taskId, tries: (t.tries || 1) + 1, trigger: t.trigger, triggerFrom: '重试自 ' + taskId };
    if (t.type === 'source-parse') {
      var scope = (t.srcIds || []).slice();
      if (!scope.length) return { err: '该任务未记录来源范围，请重新选择要解析的来源后再发起（不自动扩大到全部来源）', needReselect: true };
      /* 只重试「原始范围内」的失败项：预检失败 ∪ 执行失败；不重试已经成功的来源，也不扩大到范围外 */
      var failed = [];
      (t.preFailed || []).forEach(function (id) { if (failed.indexOf(id) < 0) failed.push(id); });
      (t.execFailed || []).forEach(function (id) { if (failed.indexOf(id) < 0) failed.push(id); });
      if (!failed.length) {
        var detail = (t.output && t.output.detail) || [];
        failed = detail.filter(function (x) { return x.status !== '成功' && x.status !== '部分成功'; }).map(function (x) { return x.src; });
      }
      failed = failed.filter(function (id) { return scope.indexOf(id) >= 0; });
      /* 资格判定：来源仍存在、已启用、且预检通过；不合资格的不重试 */
      var ineligible = [], retry = [];
      failed.forEach(function (id) {
        var s = DS.reg.source(id);
        if (!s) { ineligible.push(id + '（来源已不存在）'); return; }
        if (s.enabled === false) { ineligible.push(id + '（已停用）'); return; }
        if (!DS.reg.preCheck(id).ok) { ineligible.push(id + '（预检未通过）'); return; }
        retry.push(id);
      });
      if (!retry.length) {
        return { err: '本次范围内没有可重试的来源' + (ineligible.length ? ('（不合资格：' + ineligible.join('、') + '）') : '（无失败来源）') + '；如需改变范围请重新选择来源', ineligible: ineligible, needReselect: false };
      }
      /* 与首次发起走同一路径（runParse），保持结构化记录与防重 */
      var rp = runParse({ srcIds: retry, trigger: t.trigger, triggerFrom: '重试自 ' + taskId, reason: '重试失败部分（' + retry.length + ' 个来源' + (ineligible.length ? ('；跳过不合资格 ' + ineligible.length + ' 个') : '') + '）', retryOf: taskId, batch: t.batch });
      DS.audit('重试任务', taskId + ' → ' + typeName(t.type), '第 ' + (t.tries || 1) + ' 次', '第 ' + opts.tries + ' 次 · 重试 ' + retry.join('、') + (ineligible.length ? (' · 跳过 ' + ineligible.join('、')) : ''));
      return { ok: true, task: rp.task, done: rp.done, ineligible: ineligible, dedup: rp.dedup };
    }
    if (t.type === 'graph-build') opts.kind = (t.trigger === '事件' ? 'incr' : 'full');
    DS.audit('重试任务', taskId + ' → ' + typeName(t.type), '第 ' + (t.tries || 1) + ' 次', '第 ' + opts.tries + ' 次');
    return { ok: true, task: run(t.type, opts) };
  }
  function abort(taskId) {
    var t = task(taskId);
    if (!t) return { err: '任务不存在' };
    if (t.status !== '运行中') return { err: '仅运行中的任务可终止（当前状态：' + t.status + '）' };
    t.status = '已终止'; t.endedAt = now();
    t.logs.push({ at: t.endedAt, msg: '用户终止任务' });
    DS.persist(); DS.audit('终止任务', taskId + ' ' + typeName(t.type), '运行中', '已终止');
    return { ok: true };
  }
  function task(id) { return S().runs.filter(function (x) { return x.id === id; })[0] || null; }
  /* 数据引擎既有 JOB 也纳入同一列表（只读，避免重复造调度） */
  function syncJobs() {
    var ENG = global.ENG;
    if (!ENG || !ENG.dataJobs) return [];
    return ENG.dataJobs().map(function (j, i) {
      return { id: 'JOB-' + ('00' + (i + 1)).slice(-2), type: 'data-sync', typeName: '数据同步', trigger: '周期',
        triggerFrom: (j.schedule || '按排程') + '｜数据引擎 JOB', inputs: { dataVer: j.dataVer || '' },
        scope: j.source || j.name || '', status: mapStatus(j.status), at: j.lastRun || j.last || '—', endedAt: j.lastRun || j.last || '—',
        output: { summary: (j.name || '') + (j.result ? ('：' + j.result) : '') }, logs: [{ at: j.lastRun || '—', msg: '数据引擎 JOB 记录（本中心只读展示）' }],
        readonly: true, links: { view: 'dataengine', tab: 'jobs' } };
    });
  }
  function list(f) {
    f = f || {};
    return all().filter(function (t) {
      return (!f.type || t.type === f.type) && (!f.status || t.status === f.status) && (!f.trig || t.trigger === f.trig) && (!f.bad || t.status === '失败' || t.status === '部分成功');
    });
  }
  function all() { importLegacy(); return syncJobs().concat(S().runs.slice().reverse()); }
  function counts() {
    var l = all(), c = { total: l.length, 运行中: 0, 等待: 0, 成功: 0, 部分成功: 0, 失败: 0, 无产出: 0, 已终止: 0, 需关注: 0, 可重试: 0 };
    l.forEach(function (t) {
      c[t.status] = (c[t.status] || 0) + 1;
      if (t.status === '失败' || t.status === '部分成功') c.需关注++;
      if ((t.status === '失败' || t.status === '部分成功' || t.status === '无产出') && !t.readonly) c.可重试++;
    });
    return c;
  }
  function typeStats() {
    var l = all();
    return TYPES.map(function (t) {
      var own = l.filter(function (x) { return x.type === t.k; });
      return { k: t.k, name: t.name, engine: t.engine, trig: t.trig, desc: t.desc, count: own.length,
        last: own.length ? own[0].at : '—', bad: own.filter(function (x) { return x.status === '失败' || x.status === '部分成功'; }).length };
    });
  }
  /* ---------------- v0.30：步骤级执行器（红绿灯附件规格） ----------------
   * 真实步骤闭环：每步执行真实能力函数，记录真实计数/耗时/警告；状态由引擎规则计算，
   * 前端不得猜测；执行中=蓝、等待确认=独立琥珀、成功=绿、部分成功/无产出=黄、失败=红。
   * 步骤间仅让出主线程一帧供 UI 绘制（真实工作分块），不用定时器模拟进度。
   * 任务与步骤全程 persist，刷新/重进恢复现场。 */
  var SUBS = [];
  function subscribe(fn) { SUBS.push(fn); return function () { SUBS = SUBS.filter(function (x) { return x !== fn; }); }; }
  function notify(t) { SUBS.forEach(function (fn) { try { fn(t); } catch (e) { } }); }
  function yieldFrame() { return new Promise(function (res) { if (global.requestAnimationFrame) requestAnimationFrame(function () { res(); }); else setTimeout(res, 0); }); }
  function stamp() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
  function light(t) {
    if (!t) return 'gray';
    if (t.status === '运行中') return 'blue';
    if (t.status === '等待确认') return 'wait';
    if (t.status === '成功') return 'green';
    if (t.status === '部分成功' || t.status === '无产出') return 'yellow';
    if (t.status === '失败' || t.status === '已终止') return 'red';
    return 'gray';
  }
  function statusText(t) {
    var L = light(t);
    if (!t.steps || !t.steps.length) {
      var base = { green: '已完成', yellow: '部分成功', red: '执行失败', blue: '执行中', wait: '等待确认' }[L] || t.status;
      return base + '（历史任务·仅日志）';
    }
    if (L === 'blue') return '执行中 · 第 ' + ((t.currentStep || 0) + 1) + '/' + (t.totalSteps || (t.steps || []).length) + ' 步';
    if (L === 'wait') return '等待用户确认 · ' + (t.waitNote || '');
    if (L === 'green') return '已完成 · ' + (t.completedSteps || (t.steps || []).length) + '/' + (t.totalSteps || (t.steps || []).length) + ' 步骤';
    if (L === 'yellow') return (t.status === '无产出' ? '无产出' : '存在警告/待处理') + ' · ' + (t.warningCount || 0) + ' 项';
    if (L === 'red') return '执行失败 · ' + (t.error || '见失败步骤');
    return t.status || '—';
  }
  /* steps: [{name, tool, fn(ctx)}]；fn 返回 {summary, counts, warnings[], wait, waitNote, fail} */
  function runSteps(type, opts, steps) {
    opts = opts || {};
    var s = S(), at = stamp(), id = eid();
    var t = { id: id, type: type, typeName: typeName(type), trigger: opts.trigger || '手动',
      triggerFrom: opts.triggerFrom || '用户手动发起', inputs: { ruleVer: DS.VOCAB.ruleVer },
      scope: opts.scope || '', status: '运行中', at: at, endedAt: '', output: {}, logs: [],
      error: '', retryOf: opts.retryOf || '', tries: opts.tries || 1,
      steps: [], totalSteps: steps.length, currentStep: 0, completedSteps: 0, warningCount: 0, errorCount: 0,
      srcIds: opts.srcIds || [], mock: !!opts.mock, startedAt: at, updatedAt: at, finishedAt: '' };
    s.runs.push(t); DS.persist(); notify(t);
    var ctx = { task: t, opts: opts, data: {} };
    var chain = Promise.resolve();
    steps.forEach(function (sp, i) {
      chain = chain.then(function () {
        if (t.status === '已终止' || t.status === '等待确认' || t.status === '失败') return;
        var rec = { id: id + '-S' + (i + 1), name: sp.name, tool: sp.tool || '', order: i + 1, status: '执行中',
          startedAt: stamp(), finishedAt: '', duration: 0, summary: '', counts: null, warnings: [], error: '' };
        t.steps.push(rec); t.currentStep = i; t.updatedAt = stamp();
        t.logs.push({ at: rec.startedAt, msg: '步骤 ' + (i + 1) + ' 开始：' + sp.name });
        DS.persist(); notify(t);
        return yieldFrame().then(function () {
          var t0 = (global.performance && performance.now) ? performance.now() : Date.now();
          var out = null, err = null;
          try { out = sp.fn(ctx) || {}; } catch (e) { err = String((e && e.message) || e); }
          var t1 = (global.performance && performance.now) ? performance.now() : Date.now();
          rec.duration = Math.max(0, Math.round(t1 - t0));
          rec.finishedAt = stamp();
          if (err || out.fail) {
            rec.status = '执行失败'; rec.error = err || out.fail;
            t.errorCount++; t.error = rec.name + '：' + rec.error; t.status = '失败';
            t.logs.push({ at: rec.finishedAt, msg: '步骤 ' + (i + 1) + ' 失败：' + rec.error });
          } else {
            rec.summary = out.summary || ''; rec.counts = out.counts || null;
            rec.warnings = out.warnings || [];
            t.warningCount += rec.warnings.length;
            if (out.wait) { rec.status = '等待用户确认'; t.status = '等待确认'; t.waitNote = out.waitNote || rec.summary; }
            else if (rec.warnings.length) { rec.status = '有警告'; t.completedSteps++; }
            else { rec.status = '已完成'; t.completedSteps++; }
            t.logs.push({ at: rec.finishedAt, msg: '步骤 ' + (i + 1) + ' ' + rec.status + '：' + rec.summary + (rec.warnings.length ? ('（警告 ' + rec.warnings.length + '）') : '') });
          }
          t.updatedAt = stamp();
          if (t.status === '失败' || t.status === '等待确认') { t.endedAt = t.status === '失败' ? stamp() : ''; t.finishedAt = t.endedAt; }
          DS.persist(); notify(t);
        });
      });
    });
    var done = chain.then(function () {
      if (t.status === '运行中') {
        var anyWarn = t.steps.some(function (x) { return x.status === '有警告'; });
        t.status = anyWarn ? '部分成功' : '成功';
        t.completedSteps = t.steps.filter(function (x) { return x.status === '已完成' || x.status === '有警告'; }).length;
      }
      if (t.status !== '等待确认') { t.endedAt = stamp(); t.finishedAt = t.endedAt; }
      t.output.summary = t.steps.map(function (x) { return x.name + '：' + (x.summary || x.status); }).join('；');
      t.output.counts = ctx.data.counts || {};
      t.output.detail = ctx.data.detail || null;
      t.links = { view: 'datahub', tab: 'objects' };
      t.updatedAt = stamp();
      DS.persist(); notify(t);
      DS.audit('任务完成', id + ' ' + typeName(type), t.triggerFrom, t.status + '：' + (t.output.summary || '').slice(0, 60));
      return t;
    });
    return { task: t, done: done };
  }
  /* 来源解析闭环：6 个真实步骤（解析与字段映射合并）：数据源连通 → 数据对象识别 → 对象结构识别 → 生成默认边界 → 字段映射 → 输出解析结果 */
  var INFLIGHT = {};
  function runParse(opts) {
    opts = opts || {};
    var ids = opts.srcIds || [];
    /* 相同输入重复发起防重：同一批来源 + 同一输入批次在运行中时复用同一任务 */
    if (!opts.retryOf) {
      var sig = 'source-parse|' + ids.slice().sort().join(',') + '|' + (opts.batch || '');
      if (INFLIGHT[sig]) return { task: INFLIGHT[sig].task, done: INFLIGHT[sig].done, dedup: true };
      var out = runParseInner(opts, ids);
      INFLIGHT[sig] = out;
      if (out.done && out.done.then) out.done.then(function () { setTimeout(function () { delete INFLIGHT[sig]; }, 0); });
      return out;
    }
    return runParseInner(opts, ids);
  }
  function runParseInner(opts, ids) {
    var R = DS.reg, Se = DS.sem;
    var steps = [
      { name: '数据源连通', tool: 'reg.preCheck', fn: function (ctx) {
        var rows = ids.map(function (id) { var p = R.preCheck(id); return { id: id, ok: p.ok, reason: p.reason }; });
        ctx.data.pre = rows;
        var bad = rows.filter(function (x) { return !x.ok; });
        /* 预检失败按原始范围分别记录（重试只针对失败项，且必须重新判定资格） */
        if (ctx.task) { ctx.task.preFailed = bad.map(function (x) { return x.id; }); ctx.task.eligible = rows.filter(function (x) { return x.ok; }).map(function (x) { return x.id; }); }
        if (bad.length === rows.length) return { fail: '全部数据源连通检查未通过：' + bad.map(function (x) { return x.reason; }).join('；') };
        return { summary: (rows.length-bad.length) + ' 个数据源连通正常' + (bad.length ? ('，' + bad.length + ' 个不通过') : ''), counts: { sources: rows.length, connected: rows.length - bad.length },
          warnings: bad.map(function (x) { return { desc: (R.source(x.id) || {}).name + ' 连通检查未通过', scope: '该来源不参与本次解析', basis: x.reason, suggest: '补齐权限或配置后重试', blocking: false }; }) };
      } },
      { name: '数据对象识别', tool: 'reg.parse', fn: function (ctx) {
        var okIds = (ctx.data.pre || []).filter(function (x) { return x.ok; }).map(function (x) { return x.id; });
        if (ctx.task) ctx.task.executed = okIds.slice();
        var res = R.parse(okIds, ctx.task.id);
        if (ctx.task) ctx.task.execFailed = res.filter(function (x) { return x.status !== '成功'; }).map(function (x) { return x.src; });
        ctx.data.detail = res;
        var objs = R.objects().filter(function (o) { return okIds.indexOf(o.src) >= 0; });
        ctx.data.objs = objs;
        var warns = res.filter(function (x) { return x.status !== '成功'; }).map(function (x) {
          return { desc: x.name + '：' + x.status, scope: '该来源对象不进入后续维护', basis: x.note || x.status, suggest: x.status === '无法访问' ? '补齐账号权限后重新解析' : '检查来源内容后重新解析', blocking: false };
        });
        warns = warns.concat(objs.filter(function (o) { return o.parseState === '无法访问' || o.parseState === '失败'; }).map(function (o) {
          return { desc: o.name + '：' + o.parseState, scope: '该对象不进入后续维护', basis: o.parseNote || o.parseState, suggest: '补齐权限或修复连接后重新解析', blocking: false };
        }));
        if (!objs.length) return { summary: '未识别出数据对象', counts: { objects: 0 }, warnings: warns.concat([{ desc: '本次解析无产出', scope: '无对象进入维护', basis: '来源内无可识别表/文件', suggest: '确认来源内容或更换来源', blocking: false }]) };
        /* 来源内增量：只重建结构变化 / 新增对象；仅值变化只更新批次；其余不触碰 */
        var rp = [], vo = [], un = [];
        res.forEach(function (x) { (x.reparsed || []).forEach(function (y) { rp.push(y); }); (x.valueOnly || []).forEach(function (y) { vo.push(y); }); (x.untouched || []).forEach(function (y) { un.push(y); }); });
        if (ctx.task) ctx.task.incremental = { reparsed: rp, valueOnly: vo, untouched: un };
        var incNote = (rp.length ? ('；重解析 ' + rp.length + ' 个：' + rp.map(function (y) { return y.name + '·' + y.kind; }).join('、')) : '') +
          (vo.length ? ('；仅值更新 ' + vo.length + ' 个') : '') + (un.length ? ('；未触碰 ' + un.length + ' 个') : '');
        return { summary: '识别出 ' + objs.length + ' 个数据对象' + (res.some(function (x) { return x.mock; }) ? '（含 MOCK 适配器）' : '') + incNote,
          counts: { objects: objs.length, reparsed: rp.length, valueOnly: vo.length, untouched: un.length }, warnings: warns };
      } },
      { name: '对象结构识别', tool: 'sem.fieldsWithEdits / reg.fields', fn: function (ctx) {
        var objs = ctx.data.objs || [], tot = 0, bad = 0, pk = 0, warn = [];
        objs.forEach(function (o) {
          var fs = Se.fieldsWithEdits(o); tot += fs.length;
          fs.forEach(function (x) { if (x.status === '识别失败') { bad++; warn.push({ desc: o.name + ' · ' + x.code + ' 识别失败', scope: '仅该字段', basis: x.how || '字段名与样例无法匹配标准名', suggest: '在对象抽屉/整页人工指定标准名', blocking: false }); } });
          var n = R.fields(o.id).filter(function (f) { return f.pk; }).length; pk += n;
          if (!n) warn.push({ desc: o.name + ' 未识别主键', scope: '下游关联与校验', basis: '字段结构未命中主键规则', suggest: '在属性决策卡勾选主键', blocking: false });
        });
        ctx.data.counts = Object.assign(ctx.data.counts || {}, { fields: tot, mapped: tot - bad, pkFields: pk });
        return { summary: tot + ' 个字段，' + (tot - bad) + ' 已匹配标准名，主键 ' + pk + ' 个', counts: { fields: tot, mapped: tot - bad, pkFields: pk }, warnings: warn };
      } },
      { name: '生成默认边界', tool: 'sem.preview', fn: function (ctx) {
        var objs = ctx.data.objs || [], kept = 0, total = 0;
        objs.forEach(function (o) { var pv = Se.preview(o.id); if (pv) { kept += pv.kept; total += pv.total; } });
        ctx.data.counts = Object.assign(ctx.data.counts || {}, { kept: kept, total: total });
        return { summary: '默认边界生效，接入合计 ' + kept + ' / ' + total + ' 条（真实过滤）', counts: { kept: kept, total: total } };
      } },
      { name: '字段识别', tool: 'sem.mapFields', fn: function (ctx) {
        var objs = ctx.data.objs || [];
        var mr = Se.mapFields(objs);
        var fs = 0;
        objs.forEach(function (o) { fs += Se.fieldsWithEdits(o).length; });
        ctx.data.counts = Object.assign(ctx.data.counts || {}, { mappedFromDict: mr.applied.length, mapRemain: mr.remain.length });
        var warns = mr.remain.map(function (x) { return { desc: x + ' 未识别', scope: '仅该字段', basis: '当前来源缺少可靠识别依据', suggest: '在对象卡「字段维护」里人工指定', blocking: false }; });
        if (!fs) return { summary: '无可识别字段（对象未识别出结构）', counts: { mappedFromDict: 0, mapRemain: 0 } };
        var sum2 = mr.applied.length ? ('按字段字典补齐识别 ' + mr.applied.length + ' 个字段，' + mr.remain.length + ' 个仍待人工')
          : (mr.remain.length ? ('字段识别完成，' + mr.remain.length + ' 个字段仍无标准名、需人工指定') : '未发现识别失败字段，待确认项见结果');
        return { summary: sum2, counts: { mappedFromDict: mr.applied.length, mapRemain: mr.remain.length }, warnings: warns };
      } },
      { name: '输出解析结果', tool: 'queueItems', fn: function (ctx) {
        var objs = ctx.data.objs || [], pend = 0;
        objs.forEach(function (o) {
          pend += Se.fieldsWithEdits(o).filter(function (x) { return x.status === '待确认' || x.status === '识别失败'; }).length;
          if (!R.fields(o.id).some(function (f) { return f.pk; })) pend++;
        });
        var q = global.OBJQUEUE ? global.OBJQUEUE(objs.map(function (o) { return o.id; })).length : pend;
        ctx.data.queue = q;
        ctx.data.counts = Object.assign(ctx.data.counts || {}, { decisions: q });
        if (q) return { summary: '输出 ' + objs.length + ' 个数据对象，' + q + ' 项待人工确认', counts: { objects: objs.length, decisions: q }, wait: true, waitNote: q + ' 项待确认' };
        return { summary: '输出 ' + objs.length + ' 个数据对象，无待确认项', counts: { objects: objs.length, decisions: 0 } };
      } }
    ];
    var mock = ids.some(function (id) { var s = R.source(id); return s && s.mock; });
    /* 结构化记录：来源 ID、对象范围、输入批次、触发方式与原因（不靠显示文案反推） */
    var batch = opts.batch || ids.map(function (id) { var s = R.source(id) || {}; return (s.lastParseAt || '') + '#' + (s.files || []).length; }).join('|');
    return runSteps('source-parse', Object.assign({}, opts, { mock: mock, batch: batch, srcIds: ids,
      objects: opts.objects || [], scope: '数据源 ' + (ids.join(' / ') || '（未指定）') }), steps);
  }
  DS.task = { TYPES: TYPES, typeName: typeName, run: run, retry: retry, abort: abort, task: task, list: list, all: all,
    counts: counts, typeStats: typeStats, mapStatus: mapStatus, importLegacy: importLegacy,
    runSteps: runSteps, runParse: runParse, light: light, statusText: statusText, subscribe: subscribe };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
