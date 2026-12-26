/* ============================================================================
 * v0.23 新增：统一任务中心视图
 *   把 数据同步 / 来源解析 / 质量检查 / 图谱构建 放在同一张表里统一查看、统一发起、统一重试。
 *   接入方式：注册为独立视图 taskcenter，同时作为「数据引擎」的一个页签（避免重复建页面）。
 *   事件用 document 级委托绑定，不改动既有视图的 after 逻辑。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var U = global.U, DS = global.DS, T = DS && DS.task;
  if (!U || !T) { if (global.console) global.console.error('[views-task] 需要 task-center.js'); return; }
  var FLT = { type: '', status: '', trig: '', bad: false };
  var TOPEN = '';
  function tag2(text, cls) { return U.tag(text, cls); }
  function statusTag(s) {
    return tag2(s, s === '成功' ? 'ok' : (s === '失败' ? 'bad' : (s === '运行中' || s === '等待' ? 'b' : 'warn')));
  }
  function pane() {
    if (T.importLegacy) T.importLegacy();
    var c = T.counts(), ts = T.typeStats();
    var stat = U.statBar([{ label: '任务合计', value: c.total, sub: '含数据引擎 JOB（统一视图）' },
      { label: '运行中 / 等待', value: (c.运行中 + c.等待), sub: '可终止 0（演示任务即时完成）' },
      { label: '成功', value: c.成功 }, { label: '需关注（失败 / 部分成功）', value: c.需关注, tone: c.需关注 ? 'bad' : '' },
      { label: '可重试', value: c.可重试, tone: c.可重试 ? 'warn' : '' }]);
    var cards = ts.map(function (t) {
      return '<div class="tk-card"><div class="tk-cname">' + U.esc(t.name) + '</div>' +
        '<div class="tk-cmeta">' + U.esc(t.engine) + '｜触发方式：' + U.esc(t.trig) + '</div>' +
        '<div class="tk-cnum">' + t.count + ' <span class="tk-unit">个任务</span>' + (t.bad ? (' <span class="tk-bad">失败/部分成功 ' + t.bad + '</span>') : '') + '</div>' +
        '<div class="tk-cnote">' + U.esc(t.desc) + '</div>' +
        '<div class="tk-cnote">最近：' + U.esc(t.last) + '</div></div>';
    }).join('');
    var bar = '<div class="actions" style="flex-wrap:wrap">' +
      '<span class="btn primary sm" data-tk-run="quality-check">手动发起质量检查</span>' +
      '<span class="btn ghost sm" data-tk-run="graph-build:full">手动发起图谱构建（全量）</span>' +
      '<span class="btn ghost sm" data-tk-run="graph-build:incr">手动发起图谱构建（增量）</span>' +
      '<span class="btn ghost sm" data-tk-parse="1">发起来源解析（选数据源）</span>' +
      '<span class="ev-note">数据同步不在本中心发起（由数据引擎按排程执行，这里统一可见）</span></div>';
    var filters = '<div class="filters" style="flex-wrap:wrap">' +
      '<select data-tk-f="type">' + ['', 'data-sync', 'source-parse', 'quality-check', 'graph-build'].map(function (k) {
        return '<option value="' + k + '"' + (FLT.type === k ? ' selected' : '') + '>' + (k ? T.typeName(k) : '全部类型') + '</option>'; }).join('') + '</select>' +
      '<select data-tk-f="status">' + ['', '成功', '部分成功', '失败', '无产出', '等待', '等待确认', '运行中', '已终止'].map(function (k) {
        return '<option value="' + k + '"' + (FLT.status === k ? ' selected' : '') + '>' + (k || '全部状态') + '</option>'; }).join('') + '</select>' +
      '<select data-tk-f="trig">' + ['', '周期', '事件', '手动'].map(function (k) {
        return '<option value="' + k + '"' + (FLT.trig === k ? ' selected' : '') + '>' + (k ? ('触发：' + k) : '全部触发方式') + '</option>'; }).join('') + '</select>' +
      '<label><input type="checkbox" data-tk-f="bad"' + (FLT.bad ? ' checked' : '') + '> 仅看失败 / 部分成功</label>' +
      '<span class="ev-note">同一套任务抽象：任务编号 / 类型 / 触发方式 / 输入版本 / 状态 / 日志 / 重试 / 可终止 / 产出</span></div>';
    var rows = T.list({ type: FLT.type, status: FLT.status, trig: FLT.trig, bad: FLT.bad }).map(function (t) {
      var canRetry = !t.readonly && (t.status === '失败' || t.status === '部分成功' || t.status === '无产出');
      var canAbort = t.status === '运行中';
      return [t.id, U.esc(t.typeName), U.esc(t.trigger), U.esc(t.triggerFrom || '—'),
        U.esc([t.inputs && t.inputs.ruleVer, t.inputs && t.inputs.modelVer, t.inputs && t.inputs.buildVer].filter(function (x) { return x; }).join(' / ') || '—'),
        statusTag(t.status), U.esc(t.at), '<span title="' + U.esc(t.scope || '') + '">' + U.esc((t.output && t.output.summary ? t.output.summary : t.scope) || '—').slice(0, 46) + '</span>',
        '<span class="btn sm ghost" data-tk-view="' + t.id + '">日志</span>' +
        (canRetry ? '<span class="btn sm primary" data-tk-retry="' + t.id + '">重试</span>' : '') +
        (t.readonly ? '<span class="tag">只读（数据引擎）</span>' : (canAbort ? '<span class="btn sm ghost" data-tk-abort="' + t.id + '">终止</span>' : ''))];
    });
    return stat + (global.TASKCARD ? '<div class="dc-tasks">' + TASKCARD.strip({ type: FLT.type }, TOPEN, 6) + '</div>' : '') +
      '<div class="tk-cards">' + cards + '</div>' + bar + filters +
      U.table({ head: ['任务编号', '类型', '触发', '触发来源', '输入版本', '状态', '开始时间', '产出摘要', '操作'],
        rows: rows, raw: true, note: '共 ' + rows.length + ' 条（筛选后）；「日志」查看任务详情与日志，「重试」按原类型重新发起并保留历史' });
  }
  function taskDrawer(id) {
    var t = T.task(id) || T.all().filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    var body = U.table({ head: ['项', '内容'], cls: 'compact', rows: [
      ['任务编号', t.id], ['任务类型', t.typeName + '（' + t.type + '）'], ['触发方式', t.trigger], ['触发来源', t.triggerFrom || '—'],
      ['范围', t.scope || '—'], ['状态', t.status], ['开始时间', t.at], ['结束时间', t.endedAt || '—'],
      ['重试次数', (t.tries || 1) + ' 次' + (t.retryOf ? ('（重试自 ' + t.retryOf + '）') : '')],
      ['输入版本', '规则 ' + ((t.inputs && t.inputs.ruleVer) || '—') + '｜模型 ' + ((t.inputs && t.inputs.modelVer) || '—') + '｜对象 ' + ((t.inputs && t.inputs.objVer) || '—') + '｜构建 ' + ((t.inputs && t.inputs.buildVer) || '—')],
      ['产出', (t.output && t.output.summary) || '—'], ['产出版本', (t.output && t.output.version) || '—'],
      ['失败原因', t.error || '—'], ['是否只读', t.readonly ? '是（数据引擎执行，本中心统一展示）' : '否']
    ] }) +
      U.table({ head: ['时间', '日志'], rows: (t.logs || []).map(function (l) { return [l.at, l.msg]; }), cls: 'compact', note: '任务日志（统一格式）' }) +
      '<div class="actions">' + ((!t.readonly && (t.status === '失败' || t.status === '部分成功' || t.status === '无产出'))
        ? '<span class="btn primary sm" data-tk-retry="' + t.id + '">重试</span>' : '') +
        (t.links ? '<span class="btn ghost sm" data-goto="' + t.links.view + '|' + t.links.tab + '">查看产出</span>' : '') + '</div>';
    U.drawer({ title: U.esc('任务详情 · ' + t.id), tag: statusTag(t.status) + ' ' + tag2(t.typeName, 'b'), body: body });
  }
  function parsePicker() {
    var srcs = global.DS.reg ? DS.reg.sources() : [];
    var rows = srcs.map(function (s) {
      return ['<input type="checkbox" data-tk-src="' + U.esc(s.id) + '"' + (s.enabled && s.parseState !== '未解析' ? ' checked' : '') + '>',
        s.id, U.esc(s.name), s.type, s.enabled ? '启用' : '停用', U.esc(s.parseState)];
    });
    U.modal({ title: '发起来源解析（统一任务）', width: 'min(760px, 94vw)',
      body: U.table({ head: ['选', '编码', '名称', '类型', '状态', '解析结果'], rows: rows, raw: true,
        note: '解析前检查仍会执行：停用或配置不完整的数据源会被拦下并说明原因' }) +
        '<div class="actions"><span class="btn primary sm" id="tk-parse-go">发起解析任务</span>' +
        '<span class="ev-note">只发现对象与字段，不等于同步业务数据</span></div>' });
  }
  /* ---------------- 事件委托（document 级，避免改动既有 after） ---------------- */
  document.addEventListener('click', function (e) {
    var v = U.$('#view'); if (!v) return;
    /* 红绿灯任务卡：画布在场时归 data-canvas 处理；任务中心/引擎页签归本视图 */
    if (!document.getElementById('dcTasks')) {
      var ae = e.target.closest ? e.target.closest('[data-act="tk-toggle"],[data-act="tk-retry"],[data-act="tk-decisions"],[data-act="tk-objects"]') : null;
      if (ae && v.contains(ae)) {
        var aa = ae.dataset.act, tid = ae.dataset.id;
        if (aa === 'tk-toggle') { TOPEN = TOPEN === tid ? '' : tid; U.paintView(); return; }
        if (aa === 'tk-retry') { var rrt = T.retry(tid); U.toast(rrt.err || ('已重试：' + rrt.task.id + ' → ' + rrt.task.status)); if (rrt.task) TOPEN = rrt.task.id; U.paintView(); return; }
        if (aa === 'tk-decisions') { var ttd = T.task(tid); if (global.DCDECIDE && ttd) global.DCDECIDE(ttd.srcIds || []); return; }
        if (aa === 'tk-objects') { var tto = T.task(tid); if (global.DCFILTER) global.DCFILTER(tto && tto.srcIds ? tto.srcIds[0] : ''); return; }
      }
    }
    var el = e.target.closest ? e.target.closest('[data-tk-run],[data-tk-parse],[data-tk-view],[data-tk-retry],[data-tk-abort]') : null;
    if (!el) return;
    if (!v.contains(el) && !(U.$('#drawerBody') && U.$('#drawerBody').contains(el))) return;
    if (el.dataset.tkRun) {
      var p = el.dataset.tkRun.split(':');
      var t = T.run(p[0], p[0] === 'graph-build' ? { kind: p[1] === 'incr' ? 'incr' : 'full', scope: '全部已处理对象' } : {});
      U.toast('已发起任务 ' + t.id + '（' + t.typeName + '）：' + t.status + (t.error ? ('｜' + t.error.slice(0, 40)) : ''));
      U.closeDrawer(); U.paintView(); return;
    }
    if (el.dataset.tkParse) { parsePicker(); return; }
    if (el.dataset.tkView) { taskDrawer(el.dataset.tkView); return; }
    if (el.dataset.tkRetry) {
      var r = T.retry(el.dataset.tkRetry);
      U.toast(r.err ? r.err : ('已重试：' + r.task.id + '（' + r.task.typeName + '）→ ' + r.task.status + (r.task.error ? ('｜' + r.task.error.slice(0, 40)) : '')));
      U.closeDrawer(); U.paintView(); return;
    }
    if (el.dataset.tkAbort) {
      var a = T.abort(el.dataset.tkAbort);
      U.toast(a.err ? a.err : ('已终止 ' + el.dataset.tkAbort));
      U.closeDrawer(); U.paintView(); return;
    }
  });
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('#tk-parse-go') : null;
    if (!el) return;
    var m = U.$('#modalBody'); if (!m || !m.contains(el)) return;
    var ids = [];
    U.$$('[data-tk-src]', m).forEach(function (c) { if (c.checked) ids.push(c.dataset.tkSrc); });
    if (!ids.length) { U.toast('请至少勾选一个数据源'); return; }
    var rt = T.runParse({ srcIds: ids, trigger: '手动', triggerFrom: '用户在任务中心发起' });
    U.closeModal();
    U.toast('已发起解析任务 ' + rt.task.id + '：闭环步骤执行中，红绿灯卡可见过程');
    rt.done.then(function () { U.paintView(); });
  });
  document.addEventListener('change', function (e) {
    var el = e.target.closest ? e.target.closest('[data-tk-f]') : null;
    if (!el) return;
    var v = U.$('#view'); if (!v || !v.contains(el)) return;
    var k = el.dataset.tkF;
    if (k === 'bad') FLT.bad = !!el.checked; else FLT[k] = el.value;
    U.paintView();
  });
  U.register('taskcenter', {
    title: '任务中心（统一任务模型）', crumb: 'AI采购与供应链策略平台 · 三引擎 · 任务中心（统一）', tabs: [],
    render: function () {
      return U.pageHead({ title: '任务中心（统一任务模型）', brief: '数据同步 / 来源解析 / 质量检查 / 图谱构建 **归入同一套任务抽象**：编号、类型、触发方式（周期·事件·手动）、输入版本、状态、日志、重试、可终止、产出。',
        tags: [U.tag('三引擎', 'b'), U.tag('统一任务', 'b'), U.tag('演示数据', 'demo')],
        longNote: '统一的原因（按用户裁决）：这四类动作本质相同——用某个输入版本跑一次批量处理，有进度、可能失败、可重试、产出新版本。统一后：<br>① 一处就能看到"最近跑了什么、哪个失败要不要重试"；<br>② 数据引擎本来就是调度中枢，解析 / 检查 / 构建未来都可由它排程；<br>③ 重试、终止、日志只实现一套，不重复造轮子。<br><br>' +
          '<b>触发方式</b>允许不同：周期（数据同步）/ 事件（数据变化→增量构建、规则变化→质量检查）/ 手动（解析、检查、构建）。事件触发不等于另建一套。<br><br>' +
          '<b>边界</b>：数据同步不在本中心发起（由数据引擎按排程执行，这里统一可见，标记「只读（数据引擎）」）；运行中任务才可终止（当前演示任务即时完成，因此多数为已结束状态）。' }) + pane();
    },
    after: function () { }
  });
  global.TASKVIEW = { pane: pane, flt: FLT };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
