/* ============================================================================
 * v0.18 模块02：数据治理（5 页签，面向源数据对象；质量规则与问题状态只在这里维护）
 * ==========================================================================*/
(function (global) {
  'use strict';
  var U = global.U, DS = global.DS;
  var DEMO = U.tag('演示数据', 'demo');
  var F = { dim: '', lvl: '', st: '', ds: '' };
  /* 跨模块跳转：data-goto="view|tab"（模块01 的「数据质量检查入口」等处使用） */
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-goto]') : null;
    if (!el) return;
    var v = U.$('#view'), d = U.$('#drawerBody');
    if (!((v && v.contains(el)) || (d && d.contains(el)))) return;
    e.preventDefault();
    var p = String(el.dataset.goto).split('|');
    U.closeDrawer();
    U.go(p[0], p[1] ? { tab: p[1] } : {});
  });
  function tabs(tab, list) {
    return '<div class="tabs">' + list.map(function (t) {
      return '<span class="tab ' + (t.id === tab ? 'active' : '') + '" data-tab="' + t.id + '">' + U.esc(t.label) + '</span>';
    }).join('') + '</div>';
  }
  function qtag(s) {
    return U.tag(s, s === '通过' ? 'ok' : (s === '警告' ? 'warn' : (s === '阻断' ? 'bad' : '')));
  }
  function lvlTag(l) { return U.tag(l, l === '确定' ? 'bad' : 'warn'); }
  var TABS = [{ id: 'overview', label: '质量概况' }, { id: 'rules', label: '检查规则' }, { id: 'problems', label: '问题记录' },
    { id: 'handle', label: '处理与复核' }, { id: 'publish', label: '质量核准与发布' }];
  function overviewPane() {
    var list = DS.datasets(), q = DS.qCounts();
    var byDim = {};
    DS.qualityIssues().forEach(function (i) { byDim[i.dim] = (byDim[i.dim] || 0) + i.count; });
    var dims = DS.qDim;
    var stat = U.statBar([{ label: '质量问题', value: q.total, sub: '确定 ' + q.确定 + ' · 疑似 ' + q.疑似 },
      { label: '待处置', value: q.待确认, tone: q.待确认 ? 'warn' : '' }, { label: '处理中 / 待复检', value: q.处理中 + q.待复检 },
      { label: '已关闭 / 已忽略', value: q.已关闭 + q.已忽略 }]);
    var dtable = U.table({ head: ['源数据对象', '标准版本', '数据行数', '质量状态', '未关闭问题', '阻断问题', '已发布版本'],
      rows: list.map(function (d) { var p = DS.dsPublication(d.code);
        return [d.name, d.ver, d.rows.length, p.quality, p.openIssues, p.blockers, p.publishedVersion || '未发布']; }),
      rowAttr: function (r, i) { return 'data-gds="' + list[i].code + '"'; }, clickCol: 0,
      note: '质量状态：通过 = 允许发布；警告 = 允许发布但保留警告；阻断 = 不允许正式发布（数据集级 / 记录级范围控制）' });
    var dimBox = U.block({ title: '按质量维度统计（命中记录数）', body: U.hbars(dims.map(function (d) {
      return { name: d, value: byDim[d] || 0 };
    }), ' 条') + '<div class="tbl-cap">' + U.esc('准确性必须有可信参考依据（例如以采购订单行为到货数量的判定依据），不能仅凭字段格式正确就认为准确。') + '</div>' });
    return stat + dtable + dimBox +
      U.block({ title: '检查范围（每次检查必须明确）', body: U.table({ head: ['项', '内容'], cls: 'compact', rows: [
        ['检查对象', '源数据对象（不面向 SAP 原始表，也不面向业务对象模板）'],
        ['数据集版本', list.map(function (d) { return d.code + ' ' + d.ver; }).join(' · ')],
        ['检查规则版本', DS.VOCAB.ruleVer], ['检查时间', '2026-12-12 09:40（演示）'],
        ['检查范围', '全部已启用数据集 · 记录级扫描'], ['检查记录数量', U.num(DS.stats().dsRows) + ' 条'],
        ['命中问题数量', DS.qualityIssues().length + ' 类 / 合计 ' + sumCount() + ' 条记录']
      ] }) });
  }
  function sumCount() { return DS.qualityIssues().reduce(function (t, i) { return t + i.count; }, 0); }
  function rulesPane() {
    var list = DS.qualityRules();
    return U.block({ title: '检查规则', note: '可启用 / 停用；企业可调整适用范围与阈值', body: U.table({
      head: ['规则编码', '规则名称', '适用数据集', '适用字段', '维度', '检查条件', '严重程度', '阻断发布', '启用'],
      rows: list.map(function (r) { return [r.id, r.name, r.ds, r.field, r.dim, r.cond, r.sev, r.block ? '是' : '否', r.enabled ? '启用' : '停用']; }),
      rowAttr: function (r) { return 'data-rule="' + r[0] + '"'; }, clickCol: 0,
      note: '共 ' + list.length + ' 条规则，覆盖 ' + DS.qDim.length + ' 个质量维度：' + DS.qDim.join(' / ') }) }) +
      U.block({ title: '最近一次检查', body: U.table({ head: ['项', '内容'], cls: 'compact', rows: [
        ['检查运行编号', 'QR-20261212-0901（演示）'], ['数据集', '全部已启用数据集'], ['规则版本', DS.VOCAB.ruleVer],
        ['检查记录数', U.num(DS.stats().dsRows)], ['命中问题', DS.qualityIssues().length + ' 类'],
        ['确定问题', DS.qCounts().确定 + ' 类 · ' + DS.qualityIssues().filter(function (i) { return i.level === '确定'; }).reduce(function (t, i) { return t + i.count; }, 0) + ' 条记录'],
        ['疑似问题', DS.qCounts().疑似 + ' 类 · ' + DS.qualityIssues().filter(function (i) { return i.level === '疑似'; }).reduce(function (t, i) { return t + i.count; }, 0) + ' 条记录']
      ] }) });
  }
  function problemsPane() {
    var list = DS.qualityIssues();
    var f = F;
    function opt(arr, v, all) { return ['<option value="">' + all + '</option>'].concat(arr.map(function (x) {
      return '<option value="' + U.esc(x) + '"' + (v === x ? ' selected' : '') + '>' + U.esc(x) + '</option>'; })).join(''); }
    var dims = DS.qDim, sets = DS.datasets().map(function (d) { return d.code; });
    var sts = ['待确认', '已确认', '处理中', '待复检', '已解决', '已关闭', '已忽略'];
    var rows = list.filter(function (i) { return (!f.dim || i.dim === f.dim) && (!f.lvl || i.level === f.lvl) && (!f.st || i.status === f.st) && (!f.ds || i.ds === f.ds); });
    var filters = '<div class="filters" style="flex-wrap:wrap">' +
      '<select id="g-dim">' + opt(dims, f.dim, '全部维度') + '</select>' +
      '<select id="g-lvl">' + opt(['确定', '疑似'], f.lvl, '全部性质') + '</select>' +
      '<select id="g-st">' + opt(sts, f.st, '全部状态') + '</select>' +
      '<select id="g-ds">' + opt(sets, f.ds, '全部数据集') + '</select>' +
      '<span class="ev-note">确定问题 = 有明确判定依据；疑似问题 = 需要业务判断（平台不擅自认定错误）</span></div>';
    return filters + U.table({ head: ['问题编码', '维度', '性质', '源数据对象', '字段', '问题简述', '命中记录', '严重', '阻断', '状态'],
      rows: rows.map(function (i) { return [i.id, i.dim, i.level, i.ds, i.field, i.desc, i.count, i.sev, i.block ? '是' : '否', i.status]; }),
      rowAttr: function (r) { return 'data-issue="' + r[0] + '"'; }, clickCol: 0,
      note: '共 ' + list.length + ' 类问题（确定 ' + DS.qCounts().确定 + ' / 疑似 ' + DS.qCounts().疑似 + '）；点击行查看明细、依据与可用处置动作' });
  }
  function handlePane() {
    var list = DS.qualityIssues().filter(function (i) { return ['已确认', '处理中', '待复检', '已解决'].indexOf(i.status) >= 0; });
    var done = DS.qualityIssues().filter(function (i) { return ['已关闭', '已忽略'].indexOf(i.status) >= 0; });
    var open = DS.qualityIssues().filter(function (i) { return i.status === '待确认'; });
    return U.statBar([{ label: '待确认（尚未进入处置）', value: open.length, tone: open.length ? 'warn' : '' },
      { label: '处置中', value: list.length }, { label: '已关闭 / 已忽略', value: done.length },
      { label: '最近操作', value: (DS.auditLog()[0] || {}).at || '—', sub: (DS.auditLog()[0] || {}).action || '' }]) +
      (list.length ? U.table({ head: ['问题编码', '源数据对象', '性质', '当前状态', '可用动作'],
        rows: list.map(function (i) { return [i.id, i.ds, i.level, i.status, DS.qActs(i.id).join(' / ')]; }),
        rowAttr: function (r) { return 'data-issue="' + r[0] + '"'; }, clickCol: 0,
        note: '状态转换有业务条件约束：待确认 → 已确认 → 处理中 → 待复检 → 已解决 → 已关闭；复核不通过会退回处理中' })
        : '<div class="tip">当前没有处于处置中的质量问题。可在「问题记录」中确认问题后进入处置流程。</div>') +
      U.block({ title: '处置与复核记录（操作审计）', body: DS.auditLog().filter(function (a) { return a.action.indexOf('质量问题') >= 0; }).length
        ? U.table({ head: ['时间', '操作人', '动作', '对象', '变更前', '变更后', '规则版本'], cls: 'compact',
          rows: DS.auditLog().filter(function (a) { return a.action.indexOf('质量问题') >= 0; }).slice(0, 30).map(function (a) {
            return [a.at, a.who, a.action, a.target, a.before, a.after, a.ruleVer]; }) })
        : '<div class="tip">尚无质量问题的处置记录（演示数据中如实为空，不补造）。</div>' });
  }
  function publishPane() {
    var list = DS.datasets();
    var pubs = DS.auditLog().filter(function (a) { return a.action.indexOf('发布源数据对象') >= 0; });
    return U.table({ head: ['源数据对象', '标准版本', '质量状态', '未关闭问题', '阻断问题', '是否允许发布', '已发布版本', '发布时间', '操作'],
      rows: list.map(function (d) { var p = DS.dsPublication(d.code);
        return [d.name, d.ver, p.quality, p.openIssues, p.blockers, p.allowPublish ? '允许' : '不允许',
          p.publishedVersion || '未发布', p.publishedAt || '—',
          p.allowPublish ? '<span class="btn sm primary" data-pub="' + d.code + '">发布</span>' : '<span class="btn sm ghost">先处理阻断问题</span>']; }),
      raw: true, rowAttr: function (r, i) { return 'data-pds="' + list[i].code + '"'; }, clickCol: 0,
      note: '发布必须关联具体数据版本与质量检查版本；失败的新版本不覆盖已发布版本，回滚通过重新指定历史版本实现' }) +
      U.block({ title: '发布记录', body: pubs.length ? U.table({ head: ['时间', '操作人', '对象', '变更前', '变更后', '规则版本'], cls: 'compact',
        rows: pubs.map(function (a) { return [a.at, a.who, a.target, a.before, a.after, a.ruleVer]; }) })
        : '<div class="tip">尚未发布任何数据集版本。上游未发布时，图谱构建的依赖检查会明确报出缺失项。</div>' });
  }
  U.register('datagov', {
    title: '数据治理', crumb: 'AI采购与供应链策略平台 · 业务建模 · 数据治理（模块02）',
    tabs: TABS,
    render: function (p, tab) {
      tab = p && p.tab ? p.tab : (tab || 'overview');
      if (p && p.tab) U.state.tab.datagov = p.tab;
      var body = tab === 'overview' ? overviewPane() : tab === 'rules' ? rulesPane() : tab === 'problems' ? problemsPane()
        : tab === 'handle' ? handlePane() : publishPane();
      var q = DS.qCounts();
      return U.pageHead({ title: '数据治理', brief: '面向<b>源数据对象</b>的质量检查、问题识别、人工确认、修复复检与发布管理。',
        tags: [U.tag('业务建模', 'b'), U.tag('模块02', 'b'), DEMO],
        longNote: '职责：质量规则、检查运行、问题记录、问题处置（确认 / 正常 / 不适用 / 忽略 / 修复 / 转交）、复检、数据集质量状态与发布。<br><br>' +
          '<b>面向对象</b>：源数据对象（模块01 产出），不面向 SAP 原始表，也不面向业务对象模板。<br>' +
          '<b>与 v0.17 的关系</b>：沿用 v0.17 数据质量检查的六态状态机与确定 / 疑似问题区分，本次改为由统一数据底座的数据集记录实际计算（不再使用独立问题清单）。<br>' +
          '<b>AI 边界</b>：AI 可解释问题、推荐修复建议，但不得擅自确认正常、不得修改原始业务数据、不得擅自发布数据集。' }) +
        U.statBar([{ label: '数据集', value: DS.datasets().length, sub: '启用 ' + DS.stats().datasetsOn },
          { label: '质量问题', value: q.total, sub: '确定 ' + q.确定 + ' · 疑似 ' + q.疑似 },
          { label: '阻断数据集', value: DS.datasets().filter(function (d) { return DS.dsQuality(d.code).status === '阻断'; }).length, tone: 'bad' },
          { label: '已发布数据集', value: DS.datasets().filter(function (d) { return DS.dsPublication(d.code).publishedVersion; }).length }]) +
        tabs(tab, TABS) + '<div style="margin-top:14px">' + body + '</div>' +
        U.noteList([
          '质量问题由源数据对象记录按规则计算得出（当前 ' + q.total + ' 类：确定 ' + q.确定 + ' / 疑似 ' + q.疑似 + '），与模块01、图谱构建页的计数一致。',
          '准确性维度必须有可信参考依据（本原型以采购订单行作为到货数量的判定依据）；日期格式合法不代表日期准确。',
          '发布状态：通过 / 警告 / 阻断；不因一条无关记录异常就阻断整个数据集，也不因总体分数高就放过关键字段的严重问题。',
          '所有处置动作留痕（操作人 / 时间 / 前后状态 / 规则版本），可在「处理与复核」中查看。'
        ], { id: 'nt-datagov', brief: '口径与说明：问题来源 / 准确性依据 / 发布规则 / 操作留痕' });
    },
    after: function (host, p, tab) {
      tab = (p && p.tab) ? p.tab : (tab || 'overview');
      U.$$('.tab', host).forEach(function (t) { t.onclick = function () { U.go('datagov', { tab: t.dataset.tab }); }; });
      function repaint() { U.go('datagov', { tab: tab }); }
      var m = { 'g-dim': 'dim', 'g-lvl': 'lvl', 'g-st': 'st', 'g-ds': 'ds' };
      Object.keys(m).forEach(function (id) {
        var s = U.$('#' + id, host); if (s) s.onchange = function () { F[m[id]] = s.value; U.paintView(); };
      });
      U.$$('[data-rule]', host).forEach(function (tr) {
        tr.onclick = function () {
          var r = DS.qualityRules().filter(function (x) { return x.id === tr.dataset.rule; })[0];
          U.drawer({ title: U.esc('质量规则 · ' + r.id + ' ' + r.name), tag: U.tag(r.dim, 'b'),
            body: U.table({ head: ['项', '内容'], cls: 'compact', rows: [['适用数据集', r.ds], ['适用字段', r.field], ['规则类型（维度）', r.dim],
              ['检查条件', r.cond], ['严重程度', r.sev], ['是否阻断发布', r.block ? '是' : '否'], ['规则版本', r.ver], ['启用状态', r.enabled ? '启用' : '停用']] }) +
              '<div class="actions"><span class="btn primary sm" data-ruletog="' + r.id + '">' + (r.enabled ? '停用该规则' : '启用该规则') + '</span></div>',
            note: '规则可配置、可版本化；不把业务规则全部硬编码在代码里' });
        };
      });
      U.$$('[data-ruletog]', host).forEach(function (b) { b.onclick = function (e) {
        e.stopPropagation(); var r = DS.qualityRules().filter(function (x) { return x.id === b.dataset.ruletog; })[0];
        DS.setRuleEnabled(r.id, !r.enabled); U.toast('规则 ' + r.id + ' 已' + (r.enabled ? '停用' : '启用') + '，检查结果已重算（演示）'); U.closeDrawer(); repaint(); }; });
      U.$$('[data-issue]', host).forEach(function (tr) { tr.onclick = function () { openIssue(tr.dataset.issue, repaint); }; });
      U.$$('[data-pub]', host).forEach(function (b) { b.onclick = function (e) { e.stopPropagation();
        var r = DS.publishDataset(b.dataset.pub); U.toast(r.ok ? ('已发布 ' + b.dataset.pub + ' ' + r.ok) : ('发布失败：' + r.err)); repaint(); }; });
      U.$$('[data-gds]', host).forEach(function (tr) { tr.onclick = function () { U.go('datagov', { tab: 'problems' }); F.ds = tr.dataset.gds; U.paintView(); }; });
    }
  });
  function openIssue(id, repaint) {
    var i = DS.qIssue(id); if (!i) return;
    var acts = DS.qActs(id).map(function (a) {
      return '<span class="btn ' + (a === '复检通过' || a === '修复' ? 'primary ' : '') + 'sm" data-gact="' + a + '" data-gid="' + id + '">' + U.esc(a) + '</span>';
    }).join('');
    var body = U.table({ head: ['项', '内容'], cls: 'compact', rows: [
        ['问题编码', i.id], ['质量维度', i.dim], ['问题性质', i.level + (i.level === '确定' ? '（有明确判定依据）' : '（需业务判断）')],
        ['源数据对象', i.ds], ['适用字段', i.field], ['检查规则', i.rule], ['命中记录数', i.count], ['严重程度', i.sev],
        ['是否阻断发布', i.block ? '是' : '否'], ['当前状态', i.status], ['对下游的影响', i.impact]
      ] }) +
      U.block({ title: '问题明细（抽样）', body: U.table({ head: ['#', '记录'], rows: (i.samples || []).map(function (s, k) { return [k + 1, s]; }),
        note: '按记录数抽样展示，可展开至完整记录（演示数据，与数据集行数一致）' }) }) +
      U.block({ title: 'AI 解释与建议（提议 ≠ 已执行）', body: '<div class="tip">' + U.esc(i.ai) + '</div>' }) +
      '<div class="actions">' + (acts || '<span class="ev-note">该状态无可用动作</span>') + '</div>';
    U.drawer({ title: U.esc(i.id + ' · ' + i.desc), tag: lvlTag(i.level) + ' ' + U.tag(i.status, i.status === '已关闭' ? 'ok' : ''), body: body,
      note: '处置动作会真实改变问题状态与数据集质量状态（记录操作审计）' });
    U.$$('[data-gact]').forEach(function (b) { b.onclick = function (e) {
      e.stopPropagation(); var to = DS.qAct(b.dataset.gid, b.dataset.gact);
      U.toast('问题 ' + b.dataset.gid + '：' + b.dataset.gact + ' → ' + to);
      U.closeDrawer(); if (repaint) repaint(); }; });
  }
  global.GOV = { openIssue: openIssue };
})(typeof window !== 'undefined' ? window : global);
