/* ============================================================================
 * v0.18 模块04：知识图谱构建与问题发现
 *   覆盖 v0.13 的 kgengine（原页面数据源为独立 MOCK，与数据集 / 对象不一致）；
 *   本版统一消费统一数据底座中「已发布的解析版本 + 已发布的模型版本」。
 *   页签：构建准备 / 图谱构建 / 图谱浏览 / 结构校验 / 问题发现 / 来源追溯 / 版本与发布
 * ==========================================================================*/
(function (global) {
  'use strict';
  var U = global.U, DS = global.DS;
  var DEMO = U.tag('演示数据 · 未连接图数据库', 'demo');
  var SEL = { node: '', filter: '' };
  function tabs(tab, list) {
    return '<div class="tabs">' + list.map(function (t) {
      return '<span class="tab ' + (t.id === tab ? 'active' : '') + '" data-tab="' + t.id + '">' + U.esc(t.label) + '</span>';
    }).join('') + '</div>';
  }
  function lvlTag(l) { return U.tag(l, l === '错误' ? 'bad' : (l === '警告' ? 'warn' : 'ok')); }
  var TABS = [{ id: 'prep', label: '构建准备' }, { id: 'build', label: '图谱构建' }, { id: 'viz', label: '图谱浏览' },
    { id: 'check', label: '结构校验' }, { id: 'risk', label: '问题发现' }, { id: 'lineage', label: '来源追溯' }, { id: 'verlog', label: '版本与发布' }];
  /* ---------------- 构建准备 ---------------- */
  function prepPane() {
    var dep = DS.buildDeps();
    var groups = { error: [], warn: [], ok: [] };
    dep.checks.forEach(function (c) { groups[c.level].push(c); });
    var stat = U.statBar([{ label: '依赖检查项', value: dep.checks.length },
      { label: '错误（阻断构建）', value: dep.err, tone: dep.err ? 'bad' : '' },
      { label: '告警', value: dep.warn, tone: dep.warn ? 'warn' : '' },
      { label: '结论', value: dep.pass ? '可以构建' : '不可构建', tone: dep.pass ? '' : 'bad' }]);
    var t = U.table({ head: ['级别', '检查项', '结果', '依据 / 缺失说明', '处理入口'],
      rows: dep.checks.map(function (c) { return [c.level === 'error' ? '错误' : (c.level === 'warn' ? '告警' : '通过'), c.item, c.ok ? '通过' : '未通过', c.note, c.fix]; }),
      note: '正式构建前必须执行依赖检查：数据集是否存在 / 是否有发布版本 / 质量是否允许 / 对象是否启用 / 属性关联是否有效 / 模型是否发布 / 关系实例化规则是否完整' });
    return stat + U.block({ title: '依赖检查明细（必须能说明依据，不只给一个「准备完成」的绿标）', body: t }) +
      U.block({ title: '本次构建将消费的版本', body: U.table({ head: ['项', '版本'], cls: 'compact', rows: [
        ['字段映射规则', DS.VOCAB.mappingVer], ['多源整合规则', DS.VOCAB.matchVer], ['业务对象定义', DS.VOCAB.objVer],
        ['业务模型与本体约束', DS.VOCAB.modelVer], ['质量规则', DS.VOCAB.ruleVer],
        ['源数据对象', DS.datasets().map(function (d) { return d.code + ' ' + d.ver; }).join(' · ')],
        ['图谱构建规则', DS.VOCAB.buildVer]
      ] }) });
  }
  /* ---------------- 图谱构建 ---------------- */
  function buildPane() {
    var runs = DS.graphRuns();
    var cur = DS.currentGraph();
    var stat = U.statBar([{ label: '构建记录', value: runs.length, sub: '全量 + 增量分别记录' },
      { label: '当前有效图谱', value: cur ? cur.ver : '未发布', sub: cur ? (cur.mode + ' · ' + (cur.result ? cur.result.nodes.length : 0) + ' 节点') : '尚未发布' },
      { label: '结构错误', value: DS.graphValidations().filter(function (v) { return v.level === '错误'; }).length, tone: 'bad' },
      { label: '业务风险', value: DS.risks().length }]);
    var t = U.table({ head: ['构建编号', '方式', '触发时间', '依赖检查', '本次处理节点', '本次处理关系', '图谱版本', '状态', '说明'],
      rows: runs.map(function (r) { return [r.id, r.mode, r.at, r.dep.pass ? '通过' : (r.dep.err + ' 项错误'), r.nodes, r.edges, r.ver, r.status, r.err || (r.kind === 'incr' ? '增量：仅处理受影响对象' : '全量：重新计算目标图谱')]; }),
      rowAttr: function (r) { return 'data-run="' + r[0] + '"'; }, clickCol: 0,
      note: '全量构建重新计算目标图谱并生成独立版本；增量构建只处理变化记录影响的节点与关系。构建失败不覆盖当前有效图谱' });
    var acts = '<div class="actions"><span class="btn primary sm" data-build="full">执行全量构建（模拟）</span>' +
      '<span class="btn ghost sm" data-build="incr">执行增量构建（模拟）</span>' +
      '<span class="ev-note">构建成功 ≠ 已发布：发布需在「版本与发布」中单独确认</span></div>';
    var ch = U.table({ head: ['变化编号', '变化类型', '影响对象', '字段', '变化前', '变化后', '来源'], cls: 'compact',
      rows: DS.changes().map(function (c) { return [c.id, c.kind, c.target, c.field, c.from, c.to, c.src]; }),
      note: '增量构建的处理范围来自变化记录；来源记录删除只登记删除状态，不物理删除、未确认前不自动移出当前有效图谱' });
    return stat + acts + U.block({ title: '构建记录', body: t }) + U.block({ title: '变化记录（增量构建的处理范围）', body: ch });
  }
  /* ---------------- 图谱浏览（以 DS 实例化结果绘制，支持点击联动与图例） ---------------- */
  var TYPE_COLOR = { 'OBJ-MAT': '#2f63e0', 'OBJ-SUP': '#c2410c', 'OBJ-SKU': '#0f766e', 'OBJ-PO': '#7c3aed', 'OBJ-POITEM': '#8b5cf6',
    'OBJ-INV': '#0e7490', 'OBJ-INVCHG': '#64748b', 'OBJ-BOM': '#b45309', 'OBJ-RCV': '#15803d', 'OBJ-QC': '#b91c1c', 'OBJ-ALT': '#9333ea',
    'OBJ-FAC': '#475569', 'OBJ-LOC': '#94a3b8', 'OBJ-SUP-MAT': '#ea580c' };
  function neighbors(nid) {
    var g = DS.currentGraph(); if (!g || !g.result) return { c: null, list: [] };
    var ns = g.result.nodes, es = g.result.edges;
    var byId = {}; ns.forEach(function (n) { byId[n.id] = n; });
    var center = byId[nid] || ns[0];
    if (!center) return { c: null, list: [] };
    var list = [];
    es.forEach(function (e) {
      if (e.from === center.id && byId[e.to]) list.push({ dir: 'out', n: byId[e.to], e: e });
      else if (e.to === center.id && byId[e.from]) list.push({ dir: 'in', n: byId[e.from], e: e });
    });
    var seen = {}, out = [];
    list.forEach(function (x) { var k = x.n.id + '|' + x.e.id; if (!seen[k]) { seen[k] = 1; out.push(x); } });
    return { c: center, list: out };
  }
  function vizPane() {
    var g = DS.currentGraph();
    if (!g || !g.result) return '<div class="tip">当前还没有可浏览的图谱：请先在「图谱构建」执行构建，并在「版本与发布」发布为当前有效版本。</div>';
    var st = DS.stats();
    var def = '';
    if (!SEL.node) {
      var m = g.result.nodes.filter(function (n) { return n.obj === 'OBJ-MAT'; })[0];
      def = m ? m.id : g.result.nodes[0].id;
    }
    var nid = SEL.node || def;
    var nb = neighbors(nid);
    var max = 16, shown = nb.list.slice(0, max);
    var W = 880, H = 420, cx = W / 2, cy = H / 2, R = 150;
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="kgsvg">';
    shown.forEach(function (x, i) {
      var a = (i / Math.max(1, shown.length)) * Math.PI * 2 - Math.PI / 2;
      var px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R;
      svg += '<line x1="' + cx + '" y1="' + cy + '" x2="' + px.toFixed(1) + '" y2="' + py.toFixed(1) + '" stroke="rgba(24,40,72,.28)" stroke-width="1.5" class="kgedge" data-edge="' + x.e.id + '"/>';
      svg += '<g class="kgnode" data-node="' + U.esc(x.n.id) + '"><circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="13" fill="' + (TYPE_COLOR[x.n.obj] || '#64748b') + '"/>' +
        '<text x="' + px.toFixed(1) + '" y="' + (py + 26).toFixed(1) + '" text-anchor="middle" font-size="10" fill="#3b4757">' + U.esc(x.n.key.slice(0, 12)) + '</text></g>';
    });
    var clr = TYPE_COLOR[nb.c.obj] || '#1b2432';
    svg += '<circle cx="' + cx + '" cy="' + cy + '" r="20" fill="' + clr + '" stroke="#fff" stroke-width="3"/>' +
      '<text x="' + cx + '" y="' + (cy + 38) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#1b2432">' + U.esc(nb.c.key.slice(0, 16)) + '</text></svg>';
    var legend = '<div class="kg-legend"><b>图例</b><div><i style="background:#2f63e0"></i>物料</div><div><i style="background:#c2410c"></i>供应商</div>' +
      '<div><i style="background:#0f766e"></i>SKU</div><div><i style="background:#7c3aed"></i>采购订单 / 行</div><div><i style="background:#0e7490"></i>库存记录</div>' +
      '<div><i style="background:#ea580c"></i>供货 / 替代结构对象</div><hr><div class="lg-line solid"></div><div class="muted">实线 = 已确认关系</div>' +
      '<div class="lg-line dashed"></div><div class="muted">虚线 = 待确认（AI 推测 / 未认证）</div></div>';
    var filters = '<div class="filters"><span class="ev-note">当前中心节点：' + U.esc(nb.c.obj + ' ' + nb.c.key) + '｜一层关系 ' + nb.list.length + ' 条（展示前 ' + shown.length + ' 条）</span>' +
      '<span class="btn ghost sm" data-reset-center="1">重置为中心视角（物料 ' + U.esc((g.result.nodes.filter(function (n) { return n.obj === 'OBJ-MAT'; })[0] || {}).key || '') + '）</span></div>';
    var rels = U.table({ head: ['关系', '方向', '对端节点', '对象类型', '来源数据集', '关系属性'],
      rows: nb.list.map(function (x) { return [x.e.type, x.dir === 'out' ? '中心 → 对端' : '对端 → 中心',
        '<span class="lnk" data-node="' + U.esc(x.n.id) + '">' + U.esc(x.n.key) + '</span>', x.n.obj, x.e.ds, x.e.extra || '—']; }),
      raw: true, note: '点击对端节点可切换中心视角（保留探索路径，可一键回到初始中心）；点击行可查看关系来源' });
    var detail = U.table({ head: ['项', '内容'], cls: 'compact', rows: [['节点 ID', nb.c.id], ['对象类型', nb.c.obj], ['业务唯一标识', nb.c.key],
      ['名称 / 描述', nb.c.label], ['来源源数据对象', nb.c.ds + ' ' + nb.c.dsVer], ['对象定义版本', nb.c.objVer],
      ['来源系统', nb.c.src], ['关系实例数', nb.list.length], ['属性数', nb.c.attrs.length]] });
    return U.statBar([{ label: '当前有效图谱', value: g.ver, sub: g.mode }, { label: '节点', value: st.nodes }, { label: '关系', value: st.edges },
      { label: '节点类型', value: 14 }]) + filters +
      '<div class="kg-wrap"><div class="kg-canvas">' + svg + legend + '</div>' +
      '<div class="kg-side">' + U.block({ title: '对象节点', body: detail }) + U.block({ title: '关系实例明细', body: rels }) + '</div></div>' +
      '<div class="tbl-cap">图谱由已发布数据集与已发布模型实例化产生：节点属性可逐项追溯到源数据对象字段与原始来源（见「来源追溯」）</div>';
  }
  /* ---------------- 结构校验 / 问题发现 ---------------- */
  function checkPane() {
    var gv = DS.graphValidations();
    var stat = U.statBar([{ label: '结构检查项', value: gv.length },
      { label: '错误', value: gv.filter(function (v) { return v.level === '错误'; }).length, tone: 'bad' },
      { label: '警告', value: gv.filter(function (v) { return v.level === '警告'; }).length, tone: 'warn' },
      { label: '结论', value: gv.some(function (v) { return v.level === '错误'; }) ? '不可发布' : '可发布' }]);
    return stat + U.table({ head: ['编号', '问题类型', '级别', '对象数', '抽样', '处理建议'],
      rows: gv.map(function (v) { return [v.id, v.type, v.level, v.count, (v.samples || []).join('；') || '—', v.suggest]; }),
      note: '结构校验 ≠ 业务风险：本页只呈现图谱结构层面问题（孤立节点 / 重复实体 / 缺失关系 / 无效关系 / 错误方向 / 基数冲突 / 必需关系缺失 / 属性来源缺失 / 版本不一致）' });
  }
  function riskPane() {
    var rs = DS.risks();
    return U.statBar([{ label: '业务风险', value: rs.length },
      { label: '高风险', value: rs.filter(function (r) { return r.level === '高'; }).length, tone: 'bad' },
      { label: '待确认', value: rs.filter(function (r) { return r.status === '待确认'; }).length, tone: 'warn' },
      { label: '已处理 / 已接受', value: rs.filter(function (r) { return r.status !== '待确认'; }).length }]) +
      U.table({ head: ['编号', '风险规则', '等级', '涉及对象数', '风险证据（抽样）', '影响范围', '处理建议', '状态'],
        rows: rs.map(function (r) { return [r.id, r.rule, r.level, r.count, (r.evidence || []).join('；'), r.impact, r.suggest, r.status]; }),
        rowAttr: function (r) { return 'data-risk="' + r[0] + '"'; }, clickCol: 0,
        note: '业务风险与图谱结构问题分开管理；「只有一个供应商」是业务风险，不是图谱错误' });
  }
  /* ---------------- 来源追溯 ---------------- */
  function lineagePane() {
    var g = DS.currentGraph();
    if (!g || !g.result) return '<div class="tip">尚未构建图谱，暂无可追溯内容。</div>';
    var nodes = g.result.nodes;
    var nid = SEL.node || (nodes[0] || {}).id;
    var ln = DS.lineageNode(nid);
    if (!ln) return '<div class="tip">未找到该节点。</div>';
    var chain = ln.chain.map(function (c, i) { return '<span class="chain-step">' + (i + 1) + '. ' + U.esc(c) + '</span>'; }).join('<span class="chain-link"> → </span>');
    var attrs = U.table({ head: ['节点属性', '标准字段', '取值', '来源源数据对象', '来源系统'], cls: 'compact',
      rows: ln.node.attrs.filter(function (a) { return a.value !== ''; }).map(function (a) {
        return [a.name, a.field, a.value, ln.node.ds + ' ' + ln.node.dsVer, ln.node.src]; }) });
    var maps = U.table({ head: ['映射编码', '来源字段', '标准字段', '转换规则', '映射状态'], cls: 'compact',
      rows: ln.mappings.map(function (m) { return [m.id, m.srcField, m.ds + '.' + m.dsField, m.transform, m.status]; }) });
    return '<div class="filters"><select id="ln-node">' + nodes.slice(0, 220).map(function (n) {
      return '<option value="' + U.esc(n.id) + '"' + (n.id === nid ? ' selected' : '') + '>' + U.esc(n.obj + ' · ' + n.key) + '</option>';
    }).join('') + '</select><span class="ev-note">数据血缘：原始来源 → 来源对象与字段映射 → 源数据对象字段 → 对象属性 → 图谱节点属性</span></div>' +
      '<div class="chain-demo">' + chain + '</div>' +
      U.block({ title: '节点属性及其来源', body: attrs }) +
      U.block({ title: '涉及的字段映射（' + ln.mappings.length + ' 条）', body: maps }) +
      U.block({ title: '版本记录', body: U.table({ head: ['项', '版本'], cls: 'compact', rows: [['源数据对象版本', ln.dsVer],
        ['对象定义版本', ln.objVer], ['图谱构建版本', ln.buildVer], ['映射规则版本', DS.VOCAB.mappingVer], ['整合规则版本', DS.VOCAB.matchVer]] }) });
  }
  /* ---------------- 版本与发布 ---------------- */
  function verlogPane() {
    var runs = DS.graphRuns();
    var gv = DS.graphValidations().filter(function (v) { return v.level === '错误'; });
    var cur = DS.currentGraph();
    var latestOk = runs.filter(function (r) { return r.status === '成功'; })[0];
    var stat = U.statBar([{ label: '当前有效图谱', value: cur ? cur.ver : '未发布', sub: cur ? cur.id : '' },
      { label: '构建版本数', value: runs.length }, { label: '阻断项', value: gv.length, tone: gv.length ? 'bad' : '' },
      { label: '发布记录', value: DS.stats().runs ? (DS.auditLog().filter(function (a) { return a.action.indexOf('发布知识图谱') >= 0; }).length) : 0 }]);
    var act = '<div class="actions">' + (latestOk
      ? '<span class="btn primary sm" data-gpub="' + latestOk.id + '">将 ' + latestOk.ver + ' 发布为当前有效图谱（模拟）</span>'
      : '<span class="btn ghost sm">尚无成功构建记录，无法发布</span>') +
      '<span class="ev-note">未通过必要校验的图谱不能直接覆盖当前有效版本；失败的新版本不影响已发布版本</span></div>';
    var t = U.table({ head: ['图谱版本', '构建编号', '方式', '时间', '节点', '关系', '是否当前有效', '说明'],
      rows: runs.map(function (r) { return [r.ver, r.id, r.mode, r.at, r.result ? r.result.nodes.length : r.nodes, r.result ? r.result.edges.length : r.edges,
        cur && cur.id === r.id ? '是' : '', r.status === '失败' ? ('失败：' + r.err) : '成功（待发布 / 已发布）']; }),
      note: '保留历史版本与来源血缘；回滚通过重新指定历史有效版本实现，不破坏历史记录' });
    var log = U.auditCardFor ? '' : U.block({ title: '图谱构建与发布审计', body: U.table({ head: ['时间', '操作人', '动作', '对象', '变更前', '变更后'],
      cls: 'compact', rows: DS.auditLog().filter(function (a) { return a.action.indexOf('图谱') >= 0; }).slice(0, 30).map(function (a) {
        return [a.at, a.who, a.action, a.target, a.before, a.after]; }) }) });
    return stat + act + t + log;
  }
  U.register('kgengine', {
    title: '知识图谱引擎 · 构建与问题发现（模块04）', crumb: 'AI采购与供应链策略平台 · 三引擎 · 知识图谱引擎（模块04）',
    tabs: TABS,
    render: function (p, tab) {
      tab = tab || 'prep';
      var body = tab === 'prep' ? prepPane() : tab === 'build' ? buildPane() : tab === 'viz' ? vizPane()
        : tab === 'check' ? checkPane() : tab === 'risk' ? riskPane() : tab === 'lineage' ? lineagePane() : verlogPane();
      var st = DS.stats();
      return U.pageHead({ title: '知识图谱构建与问题发现', brief: '消费<b>已发布的数据集与模型版本</b>实例化知识图谱，执行结构校验、业务风险发现与图谱发布。',
        tags: [U.tag('三引擎', 'b'), U.tag('模块04', 'b'), DEMO],
        longNote: '职责：构建准备（依赖检查）、节点与关系实例化、实体对齐、全量与增量构建、结构校验、业务风险发现、来源追溯、图谱发布与版本。<br><br>' +
          '<b>数据来源</b>：全部节点与关系由 assets/data-local.js 的源数据对象实例化产生（当前 ' + st.nodes + ' 节点 / ' + st.edges + ' 关系），不存在独立图谱 MOCK。<br>' +
          '<b>关键区分</b>：图谱结构问题 ≠ 业务风险；全量构建 ≠ 增量构建；构建 ≠ 发布；失败不覆盖当前有效图谱。<br>' +
          '<b>边界</b>：原型未连接图数据库，节点 / 关系保存在浏览器本地状态；图存储与查询引擎能力在真实落地时由后台图谱服务承担。' }) +
        U.statBar([{ label: '当前有效图谱', value: st.pubVer }, { label: '节点', value: st.nodes }, { label: '关系', value: st.edges },
          { label: '构建记录', value: st.runs, sub: '全量 / 增量分别记录' }]) +
        tabs(tab, TABS) + '<div style="margin-top:14px">' + body + '</div>' +
        U.noteList([
          '节点与关系数量来自统一数据底座的源数据对象（' + U.num(st.dsRows) + ' 行），与模块01 / 02 / 03 的计数一致，可对账。',
          '图谱构建必须消费已发布的解析版本与已发布的模型版本，不绕过治理直接从 Excel / SAP 生成节点。',
          '全量构建重新计算目标图谱并生成独立版本；增量构建只处理变化记录影响的节点与关系，两者实现不同。',
          '业务风险（单一供应商依赖、集中度、缺少替代来源等）与图谱结构问题分开管理与处置。'
        ], { id: 'nt-kg18', brief: '口径与说明：数据来源 / 发布依赖 / 全量与增量 / 风险与结构问题' });
    },
    after: function (host, p, tab) {
      tab = tab || 'prep';
      function repaint() { U.paintView(); }
      U.$$('.tab', host).forEach(function (t) { t.onclick = function () { U.go('kgengine', { tab: t.dataset.tab }); }; });
      U.$$('[data-build]', host).forEach(function (b) { b.onclick = function () {
        var tk = (DS.task && DS.task.run) ? DS.task.run('graph-build', { kind: b.dataset.build, trigger: '手动', triggerFrom: '用户在模块04 手动发起' }) : null;
        var r = tk ? { status: tk.status, mode: tk.typeName, nodes: (tk.output && tk.output.counts ? tk.output.counts.nodes : 0), edges: (tk.output && tk.output.counts ? tk.output.counts.edges : 0), err: tk.error, id: tk.id } : DS.buildGraph(b.dataset.build);
        U.toast(r.status === '成功' ? ('构建成功（全量/增量）：本次处理节点 ' + r.nodes + ' / 关系 ' + r.edges + '，尚未发布；任务 ' + (r.id || '') + ' 可在「数据引擎 → 任务中心」查看') : ('构建失败：' + r.err + '；任务 ' + (r.id || '') + ' 已登记，可在任务中心重试'));
        U.go('kgengine', { tab: 'build' }); }; });
      U.$$('[data-run]', host).forEach(function (tr) { tr.onclick = function () {
        var r = DS.graphRuns().filter(function (x) { return x.id === tr.dataset.run; })[0];
        var body = U.table({ head: ['项', '内容'], cls: 'compact', rows: [['构建编号', r.id], ['方式', r.mode], ['时间', r.at], ['状态', r.status],
          ['图谱版本', r.ver], ['依赖检查', r.dep.pass ? '通过' : (r.dep.err + ' 项错误')], ['本次处理节点', r.nodes], ['本次处理关系', r.edges]] }) +
          U.table({ head: ['处理范围'], rows: (r.scope || []).map(function (s) { return [s]; }) }) +
          (r.err ? '<div class="tip">失败原因：' + U.esc(r.err) + '</div>' : '');
        U.drawer({ title: U.esc('构建记录 · ' + r.id), tag: U.tag(r.status, r.status === '成功' ? 'ok' : 'bad'), body: body }); }; });
      U.$$('[data-node]', host).forEach(function (el) { el.onclick = function (e) {
        e.stopPropagation(); SEL.node = el.dataset.node; repaint(); }; });
      U.$$('[data-reset-center]', host).forEach(function (b) { b.onclick = function () { SEL.node = ''; repaint(); }; });
      U.$$('[data-risk]', host).forEach(function (tr) { tr.onclick = function () {
        var r = DS.risks().filter(function (x) { return x.id === tr.dataset.risk; })[0];
        U.drawer({ title: U.esc('业务风险 · ' + r.id + ' ' + r.rule), tag: lvlTag(r.level === '高' ? '警告' : '信息'),
          body: U.table({ head: ['项', '内容'], cls: 'compact', rows: [['风险规则', r.rule], ['风险等级', r.level], ['涉及对象数', r.count],
            ['风险证据', (r.evidence || []).join('；')], ['影响范围', r.impact], ['处理建议', r.suggest], ['当前状态', r.status]] }) +
            '<div class="actions"><span class="btn primary sm" data-riskact="确认受理|' + r.id + '">确认受理</span>' +
            '<span class="btn ghost sm" data-riskact="接受风险|' + r.id + '">接受风险</span>' +
            '<span class="btn ghost sm" data-riskact="已关闭|' + r.id + '">关闭</span></div>',
          note: 'AI 可以解释风险与提出建议，但不能把推测写成确定事实；处置结果由用户确认' }); }; });
      U.$$('[data-riskact]', host).forEach(function (b) { b.onclick = function (e) { e.stopPropagation();
        var parts = b.dataset.riskact.split('|'); DS.riskAct(parts[1], parts[0]);
        U.toast('风险 ' + parts[1] + ' → ' + parts[0]); U.closeDrawer(); U.go('kgengine', { tab: 'risk' }); }; });
      var ln = U.$('#ln-node', host); if (ln) ln.onchange = function () { SEL.node = ln.value; repaint(); };
      U.$$('[data-gpub]', host).forEach(function (b) { b.onclick = function () {
        var r = DS.publishGraph(b.dataset.gpub);
        U.toast(r.ok ? ('已发布图谱 ' + r.ok + '（原有效版本 ' + r.prev + ' 转为历史版本）') : ('发布失败：' + r.err));
        U.go('kgengine', { tab: 'verlog' }); }; });
    }
  });
})(typeof window !== 'undefined' ? window : global);
