/* ============================================================================
 * v0.30：通用后台任务执行状态卡片（红绿灯附件规格的统一组件）
 *   默认收起：灯 + 任务名 + 状态文字 + 步骤进度/警告数 + 展开符；
 *   点击卡内展开：基本信息 + 纵向步骤时间线 + 当前步骤详情 + 异常定位与处理入口；
 *   灯色由 DS.task.light 引擎规则计算（蓝=执行中 / 琥珀=等待确认 / 绿 / 黄 / 红）；
 *   无步骤记录的历史任务如实展示日志并注明"历史任务·仅日志"。
 *   五项能力共用本组件：画布任务条 / 任务中心 pane 均调用 TASKCARD。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var DS = global.DS;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var LIGHT_TXT = { green: '绿', yellow: '黄', red: '红', blue: '执行中', wait: '等待确认', gray: '—' };
  function stepDot(s) {
    if (s === '已完成') return 'ok';
    if (s === '有警告') return 'warn';
    if (s === '执行失败') return 'bad';
    if (s === '执行中') return 'run';
    if (s === '等待用户确认') return 'wait';
    if (s === '已跳过' || s === '已取消') return 'skip';
    return 'todo';
  }
  function countsTxt(c) {
    if (!c) return '';
    return Object.keys(c).map(function (k) { return k + ' ' + c[k]; }).join(' · ');
  }
  function warnBlock(w, t) {
    return '<div class="tk-warn"><div class="tk-warn-top"><span class="tk-warn-dot"></span><b>' + esc(w.desc) + '</b></div>' +
      '<div class="tk-warn-grid"><span>影响范围：' + esc(w.scope || '—') + '</span><span>发现依据：' + esc(w.basis || '—') + '</span>' +
      '<span>是否阻断后续：' + (w.blocking ? '是' : '否（继续执行）') + '</span><span>建议处理：' + esc(w.suggest || '—') + '</span></div></div>';
  }
  function expanded(t) {
    var h = '<div class="tk-body"><div class="tk-meta">' +
      '<span>开始 ' + esc(t.startedAt || t.at) + '</span><span>更新 ' + esc(t.updatedAt || t.endedAt || '—') + '</span>' +
      (t.finishedAt ? '<span>结束 ' + esc(t.finishedAt) + '</span>' : '') +
      '<span>步骤 ' + (t.completedSteps || 0) + '/' + (t.totalSteps || (t.steps || []).length) + '</span>' +
      (t.mock ? '<span class="tk-mock">MOCK 适配器参与</span>' : '') + '</div>';
    if (t.steps && t.steps.length) {
      h += '<div class="tk-line">' + t.steps.map(function (s) {
        var cur = s.status === '执行中' || s.status === '等待用户确认';
        return '<div class="tk-step' + (cur ? ' cur' : '') + '"><span class="tk-dot ' + stepDot(s.status) + '"></span>' +
          '<div class="tk-step-main"><div class="tk-step-head"><b>' + s.order + '. ' + esc(s.name) + '</b>' +
          '<span class="tk-step-state ' + stepDot(s.status) + '">' + esc(s.status) + '</span>' +
          (s.duration ? '<span class="tk-dim">' + s.duration + ' ms</span>' : '') + '</div>' +
          (s.summary ? '<div class="tk-step-sum">' + esc(s.summary) + '</div>' : '') +
          (s.counts ? '<div class="tk-dim">' + esc(countsTxt(s.counts)) + '</div>' : '') +
          (s.tool ? '<div class="tk-dim">调用能力：' + esc(s.tool) + '</div>' : '') +
          (s.error ? '<div class="tk-err">' + esc(s.error) + '</div>' : '') +
          (s.warnings || []).map(function (w) { return warnBlock(w, t); }).join('') +
          '</div></div>';
      }).join('') + '</div>';
      var badStep = t.steps.filter(function (s) { return s.status === '执行失败'; })[0];
      var waitStep = t.steps.filter(function (s) { return s.status === '等待用户确认'; })[0];
      if (badStep) h += '<div class="tk-act"><span class="tk-dim">失败步骤：' + esc(badStep.name) + ' · 已完成 ' + t.steps.filter(function (s) { return s.status === '已完成' || s.status === '有警告'; }).length + ' 步保留可查</span>' +
        (t.type === 'source-parse' ? '<button class="tk-btn" data-act="tk-retry" data-id="' + esc(t.id) + '">重试解析</button>' : '') + '</div>';
      if (waitStep) h += '<div class="tk-act"><span class="tk-dim">等待你拍板：' + esc(waitStep.summary) + '</span>' +
        '<button class="tk-btn primary" data-act="tk-decisions" data-id="' + esc(t.id) + '">处理待决策项</button>' +
        '<button class="tk-btn" data-act="tk-objects" data-id="' + esc(t.id) + '">查看本次对象</button></div>';
    } else {
      h += '<div class="tk-dim tk-pad">历史任务：仅日志记录，无步骤级现场。</div><div class="tk-line">' +
        (t.logs || []).map(function (l) { return '<div class="tk-step"><span class="tk-dot ok"></span><div class="tk-step-main"><div class="tk-step-sum">' + esc(l.at + ' ' + l.msg) + '</div></div></div>'; }).join('') + '</div>';
    }
    if (t.output && t.output.summary) h += '<div class="tk-result">结果摘要：' + esc(t.output.summary) + '</div>';
    return h + '</div>';
  }
  function card(t, openId) {
    var L = DS.task.light(t), open = openId === t.id;
    return '<div class="tkx-card ' + L + (open ? ' open' : '') + '" data-act="tk-toggle" data-id="' + esc(t.id) + '" role="button" tabindex="0">' +
      '<div class="tk-head"><span class="tk-light ' + L + '"></span>' +
      '<b class="tk-name">' + esc(t.typeName || t.type) + '</b>' +
      '<span class="tk-scope tk-dim">' + esc(t.scope || '') + '</span>' +
      '<span class="tk-state ' + L + '">' + esc(DS.task.statusText(t)) + '</span>' +
      '<span class="tk-chev">' + (open ? '▴' : '▾') + '</span></div>' +
      (open ? expanded(t) : '') + '</div>';
  }
  /* 任务条：某业务域内自然呈现（默认最近 3 条，收起态） */
  function strip(filter, openId, limit) {
    var list = DS.task.list(filter || {}).slice(0, limit || 3);
    if (!list.length) return '';
    return '<div class="tk-strip">' + list.map(function (t) { return card(t, openId); }).join('') + '</div>';
  }
  function pane(openId) {
    var list = DS.task.all();
    return '<div class="tk-strip full">' + list.map(function (t) { return card(t, openId); }).join('') + '</div>';
  }
  global.TASKCARD = { card: card, strip: strip, pane: pane, lightTxt: LIGHT_TXT };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));