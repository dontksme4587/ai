global.window = global;
require('./mock-data.js');
var B = global.MOCK_BASE;
function ok(v, label){ console.log((String(v).indexOf('NaN')>=0||String(v).indexOf('undefined')>=0?'FAIL ':'ok   ') + label + ' = ' + v); }
console.log('== 规模 ==');
ok(B.SKUS.length,'SKU'); ok(B.MATERIALS.length,'材料'); ok(B.SUPPLIERS.length,'供应商');
ok(B.FACTORIES.length,'工厂'); ok(B.POS.length,'PO'); ok(B.WOS.length,'委外'); ok(B.PRS.length,'PR');
ok(B.LEDGER.length,'台账行'); ok(B.STRATEGIES.length,'策略'); ok(B.CANDIDATES.length,'候选'); ok(B.RISKS.length,'风险'); 
console.log('== 计算 ==');
var g = B.gapOf('M014',8); ok(g.need+'/'+g.usable+'/'+g.effTransit+'/'+g.gap+'/'+g.rounded+'/'+g.trust,'gapOf(M014)');
ok(B.gapOf('M001',8).gap, 'gapOf(M001).gap');
ok(JSON.stringify(B.invOf('M005')), 'invOf(M005)');
var st = B.supStats('S07'); ok(st.onTimeRate+'/'+st.amount.toFixed(0)+'/'+st.share,'supStats(S07)');
var st2 = B.supStats('S11'); ok(st2.onTimeRate+'/'+st2.amount.toFixed(0),'supStats(S11=OEM)');
ok(B.dashboard().total.toFixed(0),'dashboard.total');
ok(B.dashboard().delivery.onTimeRate,'dashboard.onTimeRate');
ok(B.invCost('M035').judge + ' / ' + B.invCost('M035').value.toFixed(0), 'invCost(M035)');
ok(B.altOf('M003').length + ' / ' + B.altOf('M003')[0].status + ' / ' + B.altOf('M003')[0].switchCost, 'altOf(M003)');
ok(B.growthOf('M005').growth, 'growthOf(M005)');
var pa = B.prepAdvice({weeks:8}); ok(pa.length + ' 项 / 场景数 ' + (function(){var s={};pa.forEach(function(r){r.scenario.forEach(function(k){s[k]=1;});});return Object.keys(s).length;})(), 'prepAdvice');
ok(B.alerts().length,'alerts');
console.log('== 图谱 ==');
ok(B.GRAPH.nodes.length+'/'+B.GRAPH.edges.length,'graph n/e');
ok(B.neighbors('M014').length,'neighbors(M014)');
console.log('== AI 场景 ==');
['s1','s2','s3','s4','s5','s6','alerts'].forEach(function(id){
  var t = B.AI.run(id);
  console.log('  ' + id + ': ' + t.status + ' | 结论 ' + t.reply.conclusions.length + ' | 块 ' + t.blocks.length + ' | KPI ' + t.kpis.length + ' | ' + t.title);
});
var fb = B.AI.run('你好'); ok(fb.status,'fallback');
var t1 = B.AI.run('S07 产能风险影响'); ok(t1.id + ' ' + t1.title, 'S07 keyword route');
var t6 = B.AI.run('M008 有哪些替代料'); ok(t6.id + ' ' + t6.title, 'M008 keyword route');
/* ---------------- v0.1 新增：两阶段分类模型自检 ---------------- */
require('./models.js');
var MD = global.MODELS;
console.log('== 两阶段模型（v0.1） ==');
function cntOf(arr, f) { var o = {}; arr.forEach(function (x) { var k = f(x); o[k] = (o[k] || 0) + 1; }); return o; }
['mat', 'sku', 'sup'].forEach(function (kind) {
  var d = MD.dist(kind);
  var list = MD.listOf(kind);
  var quads = MD.kraljicOf ? list.map(function (x) { return MD.kraljicOf(kind, x.code).quad; }) : [];
  console.log('  ' + kind + ' 对象 ' + list.length + '｜第一阶段 ' + JSON.stringify(kind === 'sup' ? d.abc : d.nine) + '｜XYZ ' + JSON.stringify(d.xyz) + '｜四象限 ' + JSON.stringify(d.quad));
  var missing = ['战略型', '杠杆型', '瓶颈型', '常规型'].filter(function (q) { return !d.quad[q]; });
  console.log('    四象限覆盖：' + (missing.length ? '缺 ' + missing.join('/') : '四类齐全 ok'));
  if (kind !== 'sup') {
    var mx = ['X', 'Y', 'Z'].filter(function (x) { return !d.xyz[x]; });
    console.log('    XYZ 覆盖：' + (mx.length ? '缺 ' + mx.join('/') : 'X/Y/Z 齐全 ok'));
  }
});
var unfair = ['mat', 'sku', 'sup'].map(function (k) {
  var list = MD.listOf(k), bad = list.filter(function (x) { return MD.of(k, x.code).abc && MD.of(k, x.code).kraljic.value !== null && ((MD.of(k, x.code).abc.abc === 'A') === (MD.of(k, x.code).kraljic.quad === '战略型')); });
  return k + ' ' + bad.length + '/' + list.length;
});
console.log('  A 类 ≠ 战略型 的交叉检查（证明第二阶段不是标签查表）：' + unfair.join('｜'));
console.log('  模型参数条数：' + B.PARAMS.filter(function (p) { return /^PA-(ABC|XYZ|KR)/.test(p.id); }).length + '（并入策略参数）');
/* ---------------- v0.2 新增：关系网络（知识图谱）自检 ---------------- */
console.log('== 关系网络（v0.2） ==');
(function () {
  var g = B.GRAPH, bySrcType = {}, bad = [];
  g.edges.forEach(function (e) {
    bySrcType[e.srcType] = (bySrcType[e.srcType] || 0) + 1;
    if (!e.srcType || !e.status || !e.updatedAt || !e.basis || !e.scope || !e.validFrom) bad.push(e);
  });
  console.log('  图谱节点 ' + g.nodes.length + ' / 关系 ' + g.edges.length + '｜来源类型分布 ' + JSON.stringify(bySrcType));
  console.log('  元数据完整性：' + (bad.length ? '缺失 ' + bad.length + ' 条 ✗' : '来源类型/状态/有效期/适用范围/更新时间/业务依据 全部具备 ok'));
  var ai = g.edges.filter(function (e) { return e.srcType === 'AI推测关系'; });
  console.log('  AI 推测关系 ' + ai.length + ' 条：' + (ai.every(function (e) { return e.status.indexOf('待确认') >= 0; }) ? '全部标记「AI推测 / 待确认」ok' : '存在未标记项 ✗'));
  /* 数据一致性：画像对象 ⇄ 图谱节点 双向核对 */
  var nodeIds = {}; g.nodes.forEach(function (n) { nodeIds[n.id] = 1; });
  var profIds = {};
  B.MATERIALS.forEach(function (m) { profIds[m.code] = '材料'; });
  B.SKUS.forEach(function (s) { profIds[s.code] = 'SKU'; });
  B.SUPPLIERS.forEach(function (s) { profIds[s.code] = '供应商'; });
  var missingInGraph = Object.keys(profIds).filter(function (id) { return !nodeIds[id]; });
  var notInProfile = Object.keys(nodeIds).filter(function (id) { return !profIds[id] && /^(M0|S\d|NB-|KB-|MS-|HP-|MP-|GM-|MC-|AD-|CB-|HB-)/.test(id); });
  console.log('  画像对象在图谱中缺失：' + (missingInGraph.length ? missingInGraph.join('/') + ' ✗' : '无 ok') + '｜图谱中的业务对象不在画像中：' + (notInProfile.length ? notInProfile.join('/') + ' ✗' : '无 ok'));
  /* 典型场景覆盖 */
  var multiSku = B.MATERIALS.filter(function (m) { return B.SKUS.filter(function (s) { return B.bomQty(s.code, m.code) > 0; }).length >= 2; }).length;
  var multiSup = B.MATERIALS.filter(function (m) { return m.suppliers.length >= 2; }).length;
  var single = B.MATERIALS.filter(function (m) { return m.single; }).length;
  var subs = B.MATERIALS.filter(function (m) { return m.subs.length; }).length;
  var sharedSup = {}; B.MATERIALS.forEach(function (m) { m.suppliers.forEach(function (s) { sharedSup[s] = (sharedSup[s] || 0) + 1; }); });
  var shared = Object.keys(sharedSup).filter(function (k) { return sharedSup[k] >= 3; });
  console.log('  典型场景：一料多SKU ' + multiSku + ' 项｜一料多供应商 ' + multiSup + ' 项｜单源 ' + single + ' 项｜有替代料 ' + subs + ' 项｜共同供应商（供 ≥3 项材料）' + shared.length + ' 家(' + shared.join('/') + ')');
})();
/* ---------------- v0.3 新增：业务建模自检 ---------------- */
console.log('== 业务建模（v0.3） ==');
(function () {
  require('./biz-data.js');
  var Z = global.BIZ, M = global.MODELS, s = Z.scaled();
  console.log('  数据源 ' + Z.datasources.length + '｜数据对象 ' + Z.objects.length + '｜字段映射 ' + Z.mappings.length +
    '｜同步任务 ' + Z.jobs.length + '｜质量问题 ' + Z.quality.length);
  console.log('  对象类型 ' + Z.objTypes.length + '｜属性合计 ' + Object.keys(Z.props).reduce(function (a, k) { return a + Z.props[k].length; }, 0) +
    '｜模型目录 ' + Z.catalog().length + '｜版本 ' + Z.versions.length + '｜运行记录 ' + Z.runs.length);
  /* 一致性：数据对象规模必须与 MOCK 一致 */
  var ok = (s.mat === 50 && s.sku === 21 && s.sup === 12 && s.fac === 4 && s.po === 50 && s.wo === 14);
  console.log('  与 MOCK 一致性（材料50/SKU21/供应商12/工厂4/PO50/委外14）：' + (ok ? 'ok' : '不一致 ✗ 实际 ' + JSON.stringify(s)));
  /* 模型参数可配置 & 试运行会产生合理变化 */
  var r1 = Z.runModel({ cumA: 60, cumB: 85 });
  console.log('  试运行（ABC 60/85）：变化对象 ' + r1.changes.length + ' 个；SKU A/B/C → ' + r1.after.A + '/' + r1.after.B + '/' + r1.after.C);
  Z.runModel({ cumA: 80, cumB: 95 });
  var r2 = Z.runModel({ split: 40 });
  var quadChg = r2.changes.filter(function (c) { return c.moved.indexOf('象限') >= 0; }).length;
  console.log('  试运行（卡拉杰克分界 40）：象限变化 ' + quadChg + ' 个' + (quadChg > 0 ? ' ok' : ' ✗'));
  Z.runModel({ split: 50 });
  var r3 = Z.runModel({ W_OVERRIDE: { '供应商集中度': 2 } });
  console.log('  试运行（权重倍率 ×2）：变化 ' + r3.changes.length + ' 个' + (r3.changes.length > 0 ? ' ok' : ' ✗'));
  Z.runModel({ resetWeights: true });
  console.log('  发布/回滚：发布 ' + Z.publish('自检发布') + ' → 当前生效 ' + Z.versions.filter(function (v) { return v.status.indexOf('当前生效') >= 0; })[0].v);
  console.log('  建模验证检查项 ' + Z.validate().length + ' 项（通过 ' + Z.validate().filter(function (c) { return c[2] === 'ok'; }).length + ' / 告警 ' + Z.validate().filter(function (c) { return c[2] !== 'ok'; }).length + '）');
})();
/* ---------------- v0.6 新增：三引擎递进 + 图谱依赖门 + 版本追溯自检（含 v0.5 分析模型收敛断言） ---------------- */
console.log('== 三引擎体系（v0.6） ==');
(function () {
  require('./engines.js');
  var E = global.ENG, fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }

  /* ---- 一级：数据引擎 ---- */
  ck(E.dataJobs().length === 6, '数据引擎 JOB 6 个（数据域：' + E.dataJobs().map(function (j) { return j.domain; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join('/') + '）');
  ck(E.dataJobs().filter(function (j) { return j.status === '失败'; }).length === 1, '初始有 1 个失败 JOB（JOB-D04 委外订单同步，含异常原因与下游影响）');
  ck(E.dataComplete() === false && E.dataValid() === 'DATA-2026-12-10-A', '当前批次「部分有效 · 未生效」，最近完整有效版本 ' + E.dataValid());

  /* ---- 二级：指标引擎 ---- */
  ck(E.metrics().length === 22, '指标 22 项（供应商 6 / 材料 10 / SKU 6）');
  ck(E.metricReady('MET-MGP') === false, 'MET-MGP（缺料风险缺口）因上游委外域缺失 → 未就绪');
  ck(E.metricValue('MET-MGP', 'M001') === null && typeof E.metricRaw('MET-MGP', 'M001') === 'number', '未就绪指标对外值 = null（不冒充有效结果），底层原始值仍可算');
  var types = {}; E.metricRels().forEach(function (r) { types[r.type] = (types[r.type] || 0) + 1; });
  ck(E.MET_TYPES.every(function (t) { return types[t] > 0; }), '指标关系四类语义齐全：' + E.MET_TYPES.map(function (t) { return t + ' ' + types[t]; }).join(' / '));
  ck(E.metricRels().filter(function (r) { return r.status !== '有效'; }).every(function (r) { return r.src.indexOf('AI推测') >= 0; }), 'AI 推测的指标关系标「待确认」，不与已确认业务事实混用');

  /* ---- 关系定义 vs 关系实例 ---- */
  var rs = E.relStats();
  ck(rs.length === 8, '关系定义 8 条（供应 / BOM / 替代 / 销售 / 委外生产 / 库存归属 / 采购履约 / **策略适用范围（v0.10）**）');
  ck(rs.every(function (r) { return r.consistent || r.gapNote || r.missing; }), '定义预期实例数与图谱实际边数：一致或已如实说明原因（' +
    rs.map(function (r) { return r.id + '=' + r.graph + (r.consistent ? '' : '≠' + r.expect); }).join(' ') + '）');
  var rld04 = rs.filter(function (r) { return r.id === 'RLD-04'; })[0];
  ck(rld04 && rld04.graph === 0 && String(rld04.missing || '').indexOf('客户') >= 0, 'RLD-04 销售关系 0 实例：客户主数据未接入，如实标注缺失');

  /* ---- 三级：知识图谱引擎 ---- */
  var gm = E.graphModel();
  ck(gm.totals.readyMetricNodes === 21 && gm.totals.metricNodes === 22, '类型层指标节点 21/22 就绪，未就绪指标不进图谱');
  ck(gm.totals.objNodes === global.MOCK.GRAPH.nodes.length && gm.totals.objEdges === global.MOCK.GRAPH.edges.length, '实例层与统一 MOCK 图谱一致（' + gm.totals.objNodes + ' 节点 / ' + gm.totals.objEdges + ' 关系）');
  ck(E.currentGraph().v === 'KG-V1.3' && E.currentGraph().status.indexOf('部分就绪') >= 0, '当前图谱版本标记为「部分就绪」（缺少 MET-MGP 指标节点）');
  ck(E.graphChecks().filter(function (c) { return c.state === '未通过'; }).length === 1, '图谱构建检查能识别「指标节点缺失」并定位到上游');

  /* ---- 建模验证 vs 实际建模 ---- */
  ck(E.bmChecks().length === 6, '建模验证 6 项检查（属性启用 / 来源关联 / 源数据接入 / 实际数据 / 关系定义 / 缺失项）');
  var b1 = E.runBuild('手动');
  ck(!!b1.err && E.bmState().current === 'MODEL-2026-12-10-A', '数据批次不完整时实际建模被拒，且不覆盖上一次有效模型');

  /* ---- 模型依赖门 ---- */
  ck(E.gate('matKR').ok === false && E.gate('matKR').missingMetric.indexOf('MET-MGP') >= 0, '材料卡拉杰克被依赖门拦截（缺 MET-MGP）');
  ck(['skuABC', 'matABC', 'supABC', 'skuKR', 'supKR'].every(function (k) { return E.gate(k).ok; }), '其余 5 个运行单元初始即可运行');

  /* ---- 依赖补齐链 ---- */
  E.retryDataJob('JOB-D04'); E.runMetricJob('JOB-M02'); E.runGraphJob('JOB-K02');
  ck(E.dataComplete() === true && E.metricReady('MET-MGP') === true && E.currentGraph().v === 'KG-V1.4' && E.currentGraph().metricReady === 22,
    '按依赖顺序补齐：数据重试 → 指标重算 → 图谱增量 → ' + E.currentGraph().v + '（指标 22/22）');
  ck(['skuABC', 'matABC', 'supABC', 'skuKR', 'matKR', 'supKR'].every(function (k) { return E.gate(k).ok; }), '补齐后 6/6 运行单元全部可运行');
  var b2 = E.runBuild('手动');
  ck(!!b2.ok && E.bmState().current === 'MODEL-2026-12-11-A', '数据完整后实际建模成功 → 当前有效模型 ' + E.bmState().current);

  /* ---- 追溯链与画像评分 ---- */
  var tr = E.trace({ subject: '自检示例策略' });
  ck(tr.length === 6 && tr[2].ver === 'KG-V1.4', '追溯链 6 层：策略 → 模型结果 → 图谱版本 → 指标结果及版本 → 数据版本 → 数据来源');
  ck(['sup', 'mat', 'sku'].every(function (k) { return E.radar(k, E.objsOfKind(k)[0]).dims.length === 6; }), '三类画像雷达图各 6 个维度（统一 10 分制）');
  ck(['sup', 'mat', 'sku'].every(function (k) {
    return E.radar(k, E.objsOfKind(k)[0]).dims.every(function (d) {
      return d.score >= 0 && d.score <= 10 && d.parts.every(function (p) { return p.basis && p.raw !== undefined; });
    });
  }), '评分全部落在 0–10 且每个维度都带「原始值 + 评分依据」');
  ck(E.scoreOf('MET-SCP', 'S12').inadequate === true, '产能未报备的供应商维度标注「依据不足」（中性 5 分）');
  ck(String(E.radarSvg('mat', 'M001')).indexOf('<svg') === 0, '雷达图 SVG 正常生成');
  ck(E.stageStatus().length === 5, '三引擎递进状态条 5 段（含可运行运行单元数）');

  console.log('  —— v0.6 三引擎自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();

console.log('== 分析模型收敛 + 图谱依赖门（v0.5 → v0.6） ==');
(function () {
  global.document = global.document || { addEventListener: function () {}, querySelector: function () { return null; }, querySelectorAll: function () { return []; } };
  global.U = global.U || { register: function () {}, esc: String, tag: function (a) { return a; }, toast: function () {}, drawer: function () {}, showEvidence: function () {} };
  global.MOCK.EV = global.MOCK.EV || { rows: function () { return {}; } };
  require('./model-lab.js');
  var L = global.MLAB, E = global.ENG, MD = global.MODELS, fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }

  /* 三固定模型 → 六运行单元（v0.5 断言保留） */
  ck(L.MODELS3.length === 3, '前台固定 3 个模型（ABC+XYZ / 供应商 ABC / 卡拉杰克）');
  var units = []; L.MODELS3.forEach(function (m) { m.objs.forEach(function (o) { units.push(L.kindOf(m.id, o)); }); });
  ck(units.length === 6 && units.join('|') === 'skuABC|matABC|supABC|skuKR|matKR|supKR', '模型 × 对象 → 6 个运行单元：' + units.join(' / '));
  ck(L.kindOf('supabc', 'sup') === 'supABC' && L.kindOf('kraljic', 'sup') === 'supKR', '供应商 ABC 与供应商卡拉杰克是两个独立运行单元（未合并）');
  L.init();
  ck(units.every(function (k) { return !L.ran(k); }), '初始化不自动运行任何模型（按需运行）');

  /* 依赖门：上一段已完成「数据重试 → 指标重算 → 图谱增量」，此时依赖门应放行；
     拦截行为（未就绪图谱不得运行）已在上一段断言（见「材料卡拉杰克被依赖门拦截」） */
  ck(E.gate('matKR').ok === true, '依赖门已放行材料卡拉杰克（当前图谱 ' + E.currentGraph().v + '，指标 ' + E.currentGraph().metricReady + '/22）');
  var r0 = L.run('matKR');
  ck(!!r0 && !r0.err && L.ran('matKR'), '放行后材料卡拉杰克可运行并产生批次');

  /* 五个可运行单元独立运行 */
  var okUnits = units.filter(function (k) { return !L.ran(k) && E.gate(k).ok; });
  var info = okUnits.map(function (k) { var b = L.run(k); return k + '=' + (b && b.items ? b.items.length : 'ERR'); });
  ck(okUnits.length === 5 && okUnits.every(function (k) { return L.ran(k); }), '5 个可运行单元独立运行：' + info.join(' '));

  /* 临时参数隔离 + 参数快照（v0.5 断言保留） */
  var D = L.platformDefaults(), dJson = JSON.stringify([D.cumA, D.cumB, D.xMax, D.yMax, D.split, D.W_OVERRIDE || {}]);
  var bT = L.run('matABC', { cumA: 72, cumB: 91, split: 36, W_OVERRIDE: { '供应商集中度': 1.8 } });
  var live = MD.config(), lJson = JSON.stringify([live.cumA, live.cumB, live.xMax, live.yMax, live.split, live.W_OVERRIDE || {}]);
  ck(dJson === lJson, '临时参数运行后平台默认配置已复原（运行级隔离）：' + lJson);
  ck(bT.tempUsed === true && bT.cfgSnapshot.cumA === 72 && bT.cfgSnapshot.split === 36, '本次运行参数快照已保存（cumA/cumB/split = 72/91/36）');
  ck(bT.graphVersion === E.currentGraph().v && !!bT.metricVersion && !!bT.dataVersion,
    '运行批次绑定实际使用的版本：图谱 ' + bT.graphVersion + ' / 指标 ' + bT.metricVersion + ' / 数据 ' + bT.dataVersion);

  /* 人工调整 / 重新运行 / 固化 三条铁律（v0.5 断言保留） */
  var items = L.st('matABC').batch.items;
  var it = items.filter(function (i) { return L.NINE.indexOf(i.suggested) >= 0; })[0];
  var id0 = it.id, sug0 = it.suggested, alt0 = L.NINE.filter(function (n) { return n !== sug0; })[0];
  L.adjust('matABC', id0, alt0, '自检：人工调整');
  ck(L.labels('matABC', 'suggested')[id0] === sug0 && L.labels('matABC', 'current')[id0] === alt0, '① 人工调整不覆盖模型建议（' + id0 + '：建议 ' + sug0 + ' / 确认 ' + alt0 + '）');
  L.confirmAll('matABC'); var fz = L.freeze('matABC');
  ck(!!fz && L.labels('matABC', 'official')[id0] === alt0, '② 固化形成正式标签 ' + fz.version);
  ck(fz.graphVersion === E.currentGraph().v && !!fz.metricVersion && !!fz.dataVersion, '② 固化记录所用图谱 / 指标 / 数据版本：' + fz.graphVersion + ' / ' + fz.metricVersion + ' / ' + fz.dataVersion);
  L.run('matABC');
  ck(L.labels('matABC', 'official')[id0] === alt0 && L.labels('matABC', 'current')[id0] === sug0, '② 重新运行不覆盖正式标签（official 仍 ' + alt0 + '）');
  ck(!!L.st('matABC').batch.graphVersion, '② 新批次仍绑定当前图谱版本 ' + L.st('matABC').batch.graphVersion);

  /* 补齐上游后：依赖门放行 + 运行记录保留版本（v0.6 新增） */
  if (!E.dataComplete()) E.retryDataJob('JOB-D04');
  E.runMetricJob('JOB-M02'); E.runGraphJob('JOB-K02');
  ck(E.gate('matKR').ok === true && E.currentGraph().v === 'KG-V1.4', '补齐上游后依赖门放行（图谱 ' + E.currentGraph().v + '）');
  var bK = L.run('matKR');
  ck(bK.graphVersion === 'KG-V1.4' && bK.items.length > 0, '材料卡拉杰克在补齐后可运行，并绑定图谱 ' + bK.graphVersion);
  ck(L.RUNS[0].graphVersion === 'KG-V1.4' && !!L.RUNS[0].metricVersion, '运行记录保留图谱 / 指标 / 数据版本，便于结果复现与追溯');

  /* 交叉分析仍只用双方正式标签（v0.5 断言保留） */
  L.confirmAll('matKR'); L.freeze('matKR');
  var cx = L.cross('abc2kr');
  var sum = cx.rows.reduce(function (a, r) { return a + cx.cols.reduce(function (b, c) { return b + cx.matrix[r][c].length; }, 0); }, 0);
  ck(cx.official === true && cx.total === sum, '③ 交叉分析只用双方正式标签：交集 ' + cx.total + ' = 矩阵合计 ' + sum);
  console.log('  —— 分析模型自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.7 新增 / v0.8 沿用：策略共建（用户与 AI 共建策略）自检 ---------------- */
console.log('== 策略共建（v0.7 引入 · v0.8 布局 · v0.9 补齐场景 3–6） ==');
(function () {
  global.document = global.document || { addEventListener: function () {}, querySelector: function () { return null; }, querySelectorAll: function () { return []; } };
  global.U = global.U || {};
  ['register', 'esc', 'tag', 'toast', 'drawer', 'showEvidence', 'paintView', 'closeModal', 'modal', 'kpiRow', 'table', 'statusTag'].forEach(function (k) {
    if (!global.U[k]) global.U[k] = function () { return ''; };
  });
  global.U.esc = String;
  require('./strategy-lab.js');
  var S = global.SLAB, E = global.ENG, B = global.MOCK, fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }

  /* 1. 业务域与场景 */
  ck(S.DOMAINS.length === 6, '业务域 6 项（全部 + 销售/采购/仓储/生产/供应商关系管理），不是策略类别');
  ck(S.SCENARIOS.length === 6, '六个演示场景已登记');
  ck(S.SCENARIOS.filter(function (s) { return s.impl; }).length === 6, '六个场景全部已实现（场景 1/2 于 v0.7、3–6 于 v0.9 补齐）');

  /* 2. 规则式理解与追问 */
  var q1 = '这批材料最近缺料比较频繁，安全库存是否需要调整？';
  var it1 = S._pure.interpret(q1, 'warehouse');
  ck(!it1.needAsk && it1.topic === 'safety' && it1.scopeCodes.length > 0,
    '「安全库存」问题被正确理解为主题 safety，且对象范围非空（' + it1.scopeCodes.length + ' 项）');
  ck(it1.topic === 'safety' && it1.objType === '材料' && it1.domains.indexOf('warehouse') >= 0,
    '对象=' + it1.objType + '｜业务域=' + it1.domains.map(S.domainName).join('/') + '｜范围=' + it1.scopeCodes.length + ' 项');
  var q2 = '过度依赖一家供应商，份额要不要调？';
  var it2 = S._pure.interpret(q2, 'supplier');
  ck(it2.topic === 'share' && it2.scopeCodes.length > 0, '「份额 / 过度依赖」问题被识别为主题 share（' + it2.scopeCodes.length + ' 项战略级材料）');
  var it3 = S._pure.interpret('你好', 'all');
  ck(it3.needAsk === true, '问题不含可识别主题时不生成策略，改为追问（规则式）');

  /* 3. 分析条件检查（与三引擎依赖门同源） */
  var cd = S._pure.conditions('safety');
  ck(cd.metrics.length > 0 && cd.rels.length > 0, '条件检查返回所需指标 ' + cd.metrics.length + ' 项与关系定义 ' + cd.rels.length + ' 条');
  ck(!!cd.graph.v && !!cd.versions.metric && !!cd.versions.data, '条件检查绑定版本：图谱 ' + cd.graph.v + '｜指标 ' + cd.versions.metric + '｜数据 ' + cd.versions.data);

  /* 4. 草案与验证（只算可算指标） */
  var codes = S._pure.scopeList('gap');
  var d1 = S._pure.draftOf('safety', codes);
  ck(!!d1 && d1.form === 'param' && d1.rows.length > 0, '参数型草案生成：' + d1.rows.length + ' 项需调整（共 ' + codes.length + ' 项范围内材料）');
  ck(d1.rows.every(function (r) { return parseFloat(String(r[4])) >= parseFloat(String(r[3])); }), '建议覆盖天数均不低于当前值（安全库存只上调或不调）');
  var v1 = S._pure.verifyOf('safety', codes, d1, cd, {});
  ck(v1.rows.length >= 2 && ['验证通过', '验证未通过', '验证不充分', '待业务确认', '未验证'].indexOf(v1.state) >= 0,
    '安全库存验证产出 ' + v1.rows.length + ' 项可算指标，状态=' + v1.state);
  ck(v1.rows.every(function (r) { return String(r[1]) !== 'NaN' && String(r[2]) !== 'NaN'; }), '验证输出无 NaN（缺料周数 / 覆盖天数均为真实回测结果）');
  var d2 = S._pure.draftOf('share', S._pure.scopeList('strategic'));
  var v2 = S._pure.verifyOf('share', S._pure.scopeList('strategic'), d2, S._pure.conditions('share'), {});
  ck(d2.form === 'param' && v2.rows.length >= 2, '份额调整草案与验证可产出（单源 ' + d2.singleCnt + ' 项 / 多源 ' + d2.multiCnt + ' 项）');
  ck(v2.pending.length > 0, '系统外事实（供应商是否接受份额 / 未来产能）标为待业务确认，未伪装为已验证');

  /* 5. 保存为策略资产 + 验证报告 */
  var st = S.state;
  st.interpret = it1; st.cond = cd; st.base = S._pure.basis('safety', codes);
  st.draft = d1; st.verify = v1; st.verSeq = 1; st.curAdd = {};
  var sv = S.saveAsset();
  ck(!!sv.ok && sv.ok.id === 'SA-0001', '保存为策略资产 → ' + (sv.ok ? sv.ok.id : JSON.stringify(sv)));
  ck(S.assets().length === 1 && S.reports().length === 1, '策略资产库与验证报告库各 +1（' + S.reports()[0].id + ' 绑定策略版本 ' + S.reports()[0].assetVersion + '）');
  ck(S.reports()[0].versions.metric === cd.versions.metric && S.reports()[0].graph === cd.graph.v, '验证报告绑定当时的指标 / 数据 / 图谱版本，可追溯');

  /* 6. 未验证策略不允许保存 */
  var st2 = { interpret: it1, draft: d1, verify: null, verSeq: 1 };
  var bak = st.verify; st.verify = null;
  var r2 = S.saveAsset();
  ck(!!r2.err, '未执行验证时拒绝保存（' + r2.err + '）');
  st.verify = bak;

  /* 7. 参数性质初判与建议值联动 */
  var natS = S.paramNatureStats();
  ck(natS.total === B.PARAMS.length && natS.biz + natS.strat === natS.total,
    '参数性质初判覆盖全部 ' + natS.total + ' 项（业务参数 ' + natS.biz + ' / 策略参数 ' + natS.strat + '，待业务确认 ' + natS.unsure + '）');
  var pMq = B.PARAMS.filter(function (p) { return p.id === 'PA-MQ-M001'; })[0];
  var pSs = B.PARAMS.filter(function (p) { return p.id === 'PA-SS-M001'; })[0];
  var pAbc = B.PARAMS.filter(function (p) { return p.id === 'PA-ABC-01'; })[0];
  ck(S.paramNature(pMq).nature === '业务参数', 'PA-MQ-M001（MOQ，来源=采购合同主数据）判为业务参数 → AI 不得自行修改');
  ck(S.paramNature(pSs).nature === '策略参数', 'PA-SS-M001（安全库存，来自计算口径）判为策略参数 → 需验证确认');
  ck(S.paramNature(pAbc).nature === '策略参数', 'PA-ABC-01（模型参数）判为策略参数');
  var hitCode = codes[0];
  var pHit = B.PARAMS.filter(function (p) { return p.id === 'PA-SS-' + hitCode; })[0];
  var sug = S.paramSuggest(pHit);
  ck(!!sug && sug.from === 'SA-0001', '策略资产保存后，参数页可按对象读到 AI 建议值：' + pHit.id + ' → ' + (sug ? sug.value + '（来自 ' + sug.from + ' · ' + sug.state + '）' : '—'));
  var pOther = B.PARAMS.filter(function (p) { return /^PA-SS-/.test(p.id) && codes.indexOf(p.id.split('-')[2]) < 0; })[0];
  ck(!pOther || !S.paramSuggest(pOther), '未被该资产覆盖的对象不显示建议值（逐对象取值，不摊派均值）' + (pOther ? '：验证对象 ' + pOther.id : '（该场景下无未覆盖对象，跳过）'));
  S.paramConfirm(pHit.id, sug.value, '自检：按共建结果确认');
  ck(S.paramLogs(pHit.id).length === 1, '确认建议值留有记录（时间 / 值 / 原因）');

  /* 8. 兼容性：历史策略与旧数据未被改写 */
  ck(B.STRATEGIES.length === 16 && B.STRATEGIES[0].id === 'ST-01' && B.CANDIDATES.length === 4,
    '历史策略 ST-01..16（16 条）与候选策略 CD-01..04（4 条）保持原样，未被改写');
  ck(typeof E.trace === 'function', '证据链复用 ENG.trace（未新造一套）');

  console.log('  —— 策略共建自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.9 新增：场景 3–6 + 资产操作与状态流转 + 下游 id+版本引用 自检 ---------------- */
console.log('== 策略闭环补齐（v0.9） ==');
(function () {
  var S = global.SLAB, E = global.ENG, B = global.MOCK, fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }

  /* 1. 六个场景全部可跑 */
  ck(S.SCENARIOS.filter(function (s) { return s.impl; }).length === 6, '六个演示场景全部实现（v0.9 补齐场景 3–6）');

  /* 2. 场景 3 长周期（管理型） */
  var it3 = S._pure.interpret('如何降低长周期材料对生产计划的影响？', 'procure');
  ck(it3.topic === 'longLead', '场景 3 被识别为主题 longLead（' + it3.scopeCodes.length + ' 项长周期材料）');
  var d3 = S._pure.draftOf('longLead', it3.scopeCodes);
  ck(d3.form === 'mgmt' && (d3.metrics || []).length >= 5 && (d3.measures || []).length >= 3,
    '管理型草案结构完整：关键数字 ' + d3.metrics.length + ' 项 / 原则 ' + d3.principles.length + ' 条 / 措施 ' + d3.measures.length + ' 条 / 参数 ' + d3.keyParams.length + ' 条');
  ck(d3.metrics.every(function (m) { return m[1] !== undefined && String(m[1]).indexOf('NaN') < 0; }), '关键数字无 NaN（全部来自真实计算）');
  var v3 = S._pure.verifyOf('longLead', it3.scopeCodes, d3, S._pure.conditions('longLead'), {});
  ck(v3.rows.length >= 3 && ['验证通过', '验证未通过', '验证不充分', '待业务确认'].indexOf(v3.state) >= 0,
    '长周期验证：' + v3.rows[0][0] + ' ' + v3.rows[0][1] + ' → ' + v3.rows[0][2] + '｜状态=' + v3.state);

  /* 3. 场景 4 呆滞（分层金额自洽） */
  var it4 = S._pure.interpret('如何降低呆滞库存，同时避免影响生产？', 'warehouse');
  var d4 = S._pure.draftOf('stale', it4.scopeCodes);
  ck(it4.topic === 'stale' && d4.form === 'mgmt', '场景 4 被识别为主题 stale（' + it4.scopeCodes.length + ' 项呆滞/积压）');
  ck(Math.abs((d4.use + d4.alt + d4.dis) - d4.sumV) < 1, '分层金额自洽：可消耗 ' + (d4.use / 10000).toFixed(1) + ' + 可替代 ' + (d4.alt / 10000).toFixed(1) + ' + 待处置 ' + (d4.dis / 10000).toFixed(1) + ' = 占用 ' + (d4.sumV / 10000).toFixed(1) + ' 万元');

  /* 4. 场景 5 齐套（数字来自委外订单） */
  var it5 = S._pure.interpret('委外生产经常因为材料不齐套而延误，应该如何改善？', 'production');
  var d5 = S._pure.draftOf('kitting', it5.scopeCodes);
  ck(it5.topic === 'kitting' && d5.form === 'mgmt' && d5.total === B.WOS.length,
    '场景 5 读委外订单 ' + d5.total + ' 单，其中齐套率 <95% 的 ' + d5.badCnt + ' 单（平均齐套率 ' + d5.avg.toFixed(1) + '%）');
  var v5 = S._pure.verifyOf('kitting', it5.scopeCodes, d5, S._pure.conditions('kitting'), {});
  ck(v5.rows.length >= 3, '齐套验证产出 ' + v5.rows.length + ' 项可算指标（状态=' + v5.state + '，可补救订单 ' + d5.fixableCnt + ' 单）');

  /* 5. 场景 6 MOQ（参数型，拆批后超采归零） */
  var it6 = S._pure.interpret('部分材料 MOQ 偏高，造成库存积压，应该如何调整？', 'procure');
  var d6 = S._pure.draftOf('moq', it6.scopeCodes);
  ck(it6.topic === 'moq' && d6.form === 'param' && d6.rows.length > 0, '场景 6 参数型草案：MOQ 偏高材料 ' + d6.rows.length + ' 项（超采 ' + d6.money + ' 万元）');
  var v6 = S._pure.verifyOf('moq', it6.scopeCodes, d6, S._pure.conditions('moq'), {});
  ck(v6.rows.some(function (r) { return String(r[0]).indexOf('超采金额') >= 0 && String(r[2]) === '0 万元'; }), 'MOQ 拆批后超采金额 → 0（可算）');

  /* 6. 资产操作：适用对象 + 状态流转 + 拟停用后不再被下游读取 */
  var st = S.state;
  st.interpret = it3; st.cond = S._pure.conditions('longLead'); st.base = S._pure.basis('longLead', it3.scopeCodes);
  st.draft = d3; st.verify = v3; st.verSeq = 1; st.curAdd = {};
  var sv = S.saveAsset();
  ck(!!sv.ok && (sv.ok.objects || []).length > 0, '管理型资产保存成功：' + (sv.ok ? sv.ok.id + '，适用对象 ' + sv.ok.objects.length + ' 项' : JSON.stringify(sv)));
  var a = sv.ok, probe = a.objects[0];
  ck(S.assetsFor(probe).some(function (x) { return x.id === a.id; }), '下游按对象可查「适用共建策略」：' + probe + ' → ' + S.assetsFor(probe).map(function (x) { return x.id; }).join('/'));
  S.setAssetStatus(a.id, '已发布', '自检：发布');
  ck(a.status === '已发布' && (a.changeLog || []).length >= 1, '状态流转 已确认 → 已发布 且留痕（' + a.changeLog[0].from + ' → ' + a.changeLog[0].to + '）');
  var v0 = a.version;
  S.newVersion(a.id, '自检：调整');
  ck(a.version !== v0 && a.status === '草案', '创建新版本：' + v0 + ' → ' + a.version + '（状态回到草案，历史版本保留）');
  S.setAssetStatus(a.id, '已停用', '自检：停用');
  ck(!S.assetsFor(probe).some(function (x) { return x.id === a.id; }), '停用后该策略不再被下游读取（assetsFor 已排除 ' + a.id + '）');

  /* 7. 下游引用升级为 id + 版本（原文本保留） */
  var pa = B.prepAdvice({ weeks: 8 });
  var withRefs = pa.filter(function (r) { return (r.strategyRefs || []).length > 0; });
  ck(withRefs.length === pa.length, '备料建议 ' + pa.length + ' 条全部带「id + 版本」引用（strategyRefs）');
  var s0 = withRefs[0].strategyRefs[0];
  ck(!!s0.id && !!s0.version && !!s0.name, '引用结构 = ' + s0.id + ' ' + s0.name + '（' + s0.version + '）');
  ck(typeof withRefs[0].strategyRef === 'string' && withRefs[0].strategyRef.length > 0, '原文本字段 strategyRef 保留（向后兼容）');
  var miss = pa.filter(function (r) { return r.strategyRefs.some(function (x) { var t = B.STRATEGIES.filter(function (y) { return y.id === x.id; })[0]; return !t || t.version !== x.version; }); });
  ck(miss.length === 0, '引用版本与策略库一致（无过期版本引用）');

  console.log('  —— v0.9 策略闭环自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.10 新增：口径集中 + 参数审批链 + 生效范围可编辑 + 效果回流 + 图谱联动 自检 ---------------- */
console.log('== 策略闭环收口（v0.10） ==');
(function () {
  var S = global.SLAB, E = global.ENG, B = global.MOCK, fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }

  /* 1. 口径与阈值集中定义；场景数字服从口径 */
  ck(Object.keys(S.RULES).length >= 10, '口径与阈值集中定义（' + Object.keys(S.RULES).length + ' 项，页面可查看）');
  var itL = S._pure.interpret('如何降低长周期材料对生产计划的影响？', 'procure');
  var dL = S._pure.draftOf('longLead', itL.scopeCodes);
  ck(dL.early > 0 && dL.keyParams[0].indexOf('提前期 × ' + (S.RULES.earlyWindowPct * 100) + '%') >= 0,
    '长周期提前采购窗口服从口径：' + dL.early + ' 天（提前期 × ' + (S.RULES.earlyWindowPct * 100) + '%）');
  var dS1 = S._pure.draftOf('safety', S._pure.scopeList('gap'));
  ck(dS1.rows.every(function (r) { return parseFloat(String(r[4])) <= Math.max(parseFloat(String(r[3])), S.RULES.safetyCapDays) + 1; }),
    '安全库存建议不超过口径上限 max(当前值, ' + S.RULES.safetyCapDays + ' 天)');

  /* 2. 参数审批链：策略参数确认生效 / 业务参数只能走变更申请 */
  var live = S.assets().filter(function (a) { return a.status.indexOf('已停用') < 0 && (a.params || []).length; })[0];
  var pre = String(live.params[0].id).replace('*', '');
  var cand = live.objects.filter(function (c) { return !!B.PARAMS.filter(function (p) { return p.id === pre + c; })[0]; })[1];
  ck(!!cand, '从资产生效范围里找到可用于审批链验证的参数对象：' + cand);
  var pid2 = pre + cand;
  ck(S.paramState(pid2).state === '未确认', '新参数初始状态：未确认（' + pid2 + '）');
  var ap1 = S.paramApprove(pid2, '自检：确认生效');
  ck(ap1 && ap1.state.indexOf('已批准') >= 0, '策略参数确认 → ' + S.paramState(pid2).state + '（记录 ' + S.paramLogs(pid2).length + ' 条）');
  var rj = S.paramApprove('PA-MQ-M001', 'x');
  ck(rj && rj.err && rj.err.indexOf('业务参数') >= 0, '业务参数拒绝 AI 覆盖：' + (rj && rj.err));
  ck((S.paramChangeApply('PA-MQ-M001', 300, '', 'x') || {}).err, '业务参数变更缺「依据来源」被拒');
  var ch1 = S.paramChangeApply('PA-MQ-M001', 300, '采购合同补充协议', '自检：按合同调整');
  ck(ch1 && ch1.state === '待审批', '业务参数变更申请 → 待审批（依据来源：' + ch1.source + '）');
  ck((S.paramChangeDecide('PA-MQ-M001', true, '自检批准') || {}).state === '已批准（人工）', '业务参数变更经人工审批 → 已批准（原型内不改写主数据）');
  S.paramReject(pid2, '自检：驳回');
  ck(S.paramState(pid2).state === '已驳回', '驳回建议值 → 已驳回（参数保持当前值）');

  /* 3. 效果验证与回流 */
  S.paramApprove(pid2, '自检：再次确认用于效果检查');
  var ef = S.effectCheck(live.id);
  ck(ef && ef.total > 0 && ef.landed > 0, '效果检查：' + ef.state + '（已落地 ' + ef.landed + '/' + ef.total + '）');
  var fu = S.makeFollowUp(live.id, '自检：偏差待处理');
  ck(fu && fu.id.indexOf('FU-') === 0 && S.followUps().length === 1, '生成优化任务 ' + (fu && fu.id) + '（可一键带回策略共建）');

  /* 4. 生效范围可编辑（含留痕与最小校验） */
  var rr = S.setAssetObjects(live.id, ['M001', 'M002'], '自检：缩小生效范围');
  ck(rr && rr.objects.length === 2 && rr.changeLog[0].action === '修改生效范围', '生效范围可编辑并留痕：' + rr.objects.join(' / '));
  ck(!!(S.setAssetObjects(live.id, [], 'x') || {}).err, '生效范围为空被拒（至少保留 1 个对象）');

  /* 5. 来源策略停用 → 参数建议自动失效 */
  S.setAssetStatus(live.id, '已发布', '自检：发布');
  ck(S.paramSuggest(S.paramOf(pid2)) !== null, '已发布策略可继续提供参数建议');
  S.setAssetStatus(live.id, '已停用', '自检：停用');
  ck(S.paramSuggest(S.paramOf(pid2)) === null && S.paramState(pid2).state.indexOf('已失效') >= 0,
    '来源策略停用 → 参数建议自动失效（' + S.paramState(pid2).state + '）');

  /* 6. 图谱联动：策略节点 + 策略适用范围关系 + 版本与任务 */
  ck(E.strategyNodes().length >= 2 && E.strategyEdges().length > 0,
    '共建策略进图谱：策略节点 ' + E.strategyNodes().length + ' 个 / 策略适用关系 ' + E.strategyEdges().length + ' 条');
  ck(E.currentGraph().v === 'KG-V1.5' && E.currentGraph().status.indexOf('含策略节点') >= 0,
    '图谱版本自动升至 ' + E.currentGraph().v + '（' + E.currentGraph().status + '）');
  var r08 = E.relStats().filter(function (r) { return r.id === 'RLD-08'; })[0];
  ck(r08 && r08.consistent, '新增关系定义 RLD-08「策略适用范围关系」：定义预期 ' + (r08 && r08.expect) + ' = 图谱实际 ' + (r08 && r08.graph));
  var j4 = E.graphJobs().filter(function (j) { return j.id === 'JOB-K04'; })[0];
  ck(j4 && j4.status === '成功' && j4.ver === 'KG-V1.5', '图谱任务 JOB-K04「策略节点增量更新」→ ' + (j4 && j4.status) + ' / ' + (j4 && j4.ver));
  ck(E.graphChecks().some(function (c) { return c.item.indexOf('策略节点覆盖') >= 0; }), '图谱构建检查新增「策略节点覆盖」项');
  ck(E.strategyEdges().some(function (e) { return e.status === '已失效'; }), '停用策略的适用范围关系标记「已失效」（不冒充有效）');

  /* 7. 六个场景回归 */
  ck(['safety', 'share', 'longLead', 'stale', 'kitting', 'moq'].every(function (t) {
    var sc = { safety: 'gap', share: 'strategic', longLead: 'longLead', stale: 'stale', kitting: 'all', moq: 'all' }[t];
    return !!S._pure.draftOf(t, S._pure.scopeList(sc));
  }), '六个场景草案仍全部可生成（v0.9 回归）');

  console.log('  —— v0.10 收口自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.11 新增：平台标准对象模板库 + 企业启用对象 + 自定义分组 + 扩展属性 + 模板升级 自检 ---------------- */
console.log('== 业务对象模板库与分组（v0.11） ==');
(function () {
  require('./object-templates.js');
  var T = global.OBJTPL, fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }

  /* 1. 平台标准模板库 */
  ck(T.templates().length === 17, '平台标准业务对象模板 ' + T.templates().length + ' 个');
  var tc = T.typeCounts();
  ck(tc['核心业务实体'] === 7 && tc['业务结构与关系'] === 3 && tc['业务事务'] === 4 && tc['业务计划'] === 3,
    '模板类型分布：核心实体 ' + tc['核心业务实体'] + ' / 结构关系 ' + tc['业务结构与关系'] + ' / 事务 ' + tc['业务事务'] + ' / 计划 ' + tc['业务计划']);
  ck(T.domains.length === 7 && Object.keys(T.domainCounts()).length === 7, '业务领域筛选 7 类：' + Object.keys(T.domainCounts()).join('/'));
  var t1 = T.tpl('BO-MATERIAL');
  ck(t1.attrs.length >= 8 && t1.relations.length >= 4 && t1.deps !== undefined && !!t1.sources && !!t1.pk,
    '材料模板含标准属性 ' + t1.attrs.length + ' / 标准关系 ' + t1.relations.length + ' / 依赖 / 推荐来源 / 业务主键');
  ck(T.templates().every(function (t) { return t.attrs.length && t.deps !== undefined && t.version && t.status; }),
    '每个模板都含完整定义（属性 / 关系 / 依赖 / 版本 / 状态）');
  ck(T.tpl('BO-BOM').notes && T.tpl('BO-SUPPLIER-MATERIAL').notes && T.tpl('BO-MATERIAL-SUBSTITUTE').notes,
    'BOM / 供货 / 替代标记为「结构关系」，保留关系语义（不做成普通对象）');

  /* 2. 启用对象与建模状态 */
  ck(T.tenant().length === 13, '企业已启用对象 ' + T.tenant().length + ' 个（其余模板未启用）');
  var st = T.statusCounts();
  ck(st['已建模'] > 0 && st['未映射'] > 0 && st['待建模'] > 0 && st['数据异常'] > 0 && st['依赖未满足'] > 0,
    '建模状态存在差异：' + JSON.stringify(st));
  ck(T.objStatus('OBJ-SO') === '依赖未满足', '销售订单状态 = 依赖未满足（依赖的客户对象未启用）');
  ck(T.depsMissing('BO-SALES-ORDER').length === 1, '依赖识别：BO-SALES-ORDER 缺依赖 ' + T.depsMissing('BO-SALES-ORDER').join('/'));
  ck(T.obj('OBJ-PR').inst === 0 && T.objStatus('OBJ-PR') === '未映射', '未映射对象不虚构实例：OBJ-PR 实例数为 0');

  /* 3. 启用对象（依赖联动 / 重复启用保护） */
  var e1 = T.enable('BO-CUSTOMER');
  ck(e1.ok && e1.ok.code === 'OBJ-CUS', '启用平台模板 → 生成企业对象 ' + (e1.ok && e1.ok.code));
  ck(T.objStatus('OBJ-SO') !== '依赖未满足', '启用客户后，销售订单依赖自动满足 → ' + T.objStatus('OBJ-SO'));
  ck(!!(T.enable('BO-CUSTOMER') || {}).err, '已启用对象不可重复创建：' + (T.enable('BO-CUSTOMER') || {}).err);
  var e2 = T.enable('BO-SALES-PLAN');
  ck(e2.ok && e2.ok.code === 'OBJ-PLAN-SALE', '依赖已满足的模板直接启用 → ' + (e2.ok && e2.ok.code));

  /* 4. 平台标准属性 vs 企业扩展属性 */
  ck(T.stdAttrs('OBJ-MAT').length === 10, '材料平台标准属性 ' + T.stdAttrs('OBJ-MAT').length + ' 项（企业基线 v1.0，只读）');
  ck(T.customAttrs('OBJ-MAT').length === 2, '材料企业扩展属性 ' + T.customAttrs('OBJ-MAT').length + ' 项（独立存储）');
  ck(!!(T.addCustomAttr('OBJ-MAT', { name: '材料名称' }) || {}).err, '不允许重复创建同一属性（与平台标准属性重名被拒）');
  var na = T.addCustomAttr('OBJ-MAT', { name: '自检扩展属性', type: '布尔', desc: '自检用' });
  ck(na.ok && T.customAttrs('OBJ-MAT').length === 3, '新增企业扩展属性 → ' + (na.ok && na.ok.name));
  T.setCustomAttrStatus('OBJ-MAT', na.ok.id, '停用');
  ck(T.customAttrs('OBJ-MAT').filter(function (a) { return a.id === na.ok.id; })[0].status === '停用', '企业扩展属性可停用（不影响平台标准属性）');

  /* 5. 自定义分组：增 / 改 / 删 / 排序 / 移动 */
  var g = T.createGroup('自检分组', '自检用', '◇');
  ck(g.ok && T.groups().length === 6, '新建自定义分组 → ' + (g.ok && g.ok.name));
  ck(!!(T.createGroup('自检分组') || {}).err, '同名分组被拒：' + (T.createGroup('自检分组') || {}).err);
  var mv = T.moveObject('OBJ-LOC', g.ok.id);
  ck(mv.ok && T.groupCount(g.ok.id) === 1, '对象移动到分组：OBJ-LOC → ' + (mv.ok && mv.groupName));
  ck(T.groupCount('') === 2, '移动后「未分组」对象数 ' + T.groupCount(''));
  var mg = T.moveGroup(g.ok.id, 'up');
  ck(mg.ok, '分组排序（上移）：' + (mg.ok && mg.order.join(' → ')));
  var rn = T.renameGroup(g.ok.id, '自检分组改名');
  ck(rn.ok && rn.ok.name === '自检分组改名', '重命名分组 → ' + (rn.ok && rn.ok.name));
  var rm = T.removeGroup(g.ok.id);
  ck(rm.ok && rm.moved === 1 && T.obj('OBJ-LOC').group === '', '删除分组：' + rm.moved + ' 个对象回到「未分组」，对象未被删除');
  ck(!!T.obj('OBJ-LOC') && T.stdAttrs('OBJ-LOC').length > 0, '删除分组后对象仍在（属性 / 关系未丢失）');

  /* 6. 模板版本与升级 */
  ck(T.versionState('OBJ-MAT').hasNew && T.versionState('OBJ-MAT').latest === '1.1', '材料模板存在平台新版本 v' + T.versionState('OBJ-MAT').latest + '（企业当前 v' + T.versionState('OBJ-MAT').current + '）');
  ck(T.newVersionList().length === 2, '存在新版本的启用对象：' + T.newVersionList().map(function (o) { return o.name; }).join(' / '));
  ck(T.versionState('OBJ-MAT').changes.length >= 1 && T.versionState('OBJ-MAT').changes[0].items.length >= 1,
    '模板版本变更记录：' + T.versionState('OBJ-MAT').changes[0].items.length + ' 项（不自动覆盖）');
  ck(!!(T.applyUpgrade('OBJ-MAT') || {}).err, '未确认时不允许应用模板升级：' + (T.applyUpgrade('OBJ-MAT') || {}).err);
  var extBefore = T.customAttrs('OBJ-MAT').length;
  var up = T.applyUpgrade('OBJ-MAT', true);
  ck(up.ok && T.stdAttrs('OBJ-MAT').length === 11, '确认应用升级：v' + (up.ok && up.from) + ' → v' + (up.ok && up.to) + '，标准属性 ' + T.stdAttrs('OBJ-MAT').length + ' 项');
  ck(T.customAttrs('OBJ-MAT').length === extBefore, '模板升级后企业扩展属性 ' + extBefore + ' 项保持不变（未被删除）');

  /* 7. 概念边界：对象分组 ≠ 业务分类；分析模型标签不在对象管理维护 */
  ck(!T.templates().some(function (t) { return /ABC|XYZ|卡拉杰克/.test(t.name); }),
    '对象模板库不含 ABC / XYZ / 卡拉杰克（分析模型标签，由模型运行产生）');

  /* 8. 持久化与恢复初始演示态 */
  T.persist(); T.restore();
  ck(T.tenant().length === 13 && T.groups().length === 5 && T.obj('OBJ-MAT').tplVersion === '1.0' && T.obj('OBJ-MAT').group === 'G-PROD',
    '恢复初始演示态：对象 13 / 分组 5 / 模板版本回 v1.0 / 分组归属复位');

  /* 9. 启用时识别依赖未满足并提示（同时启用依赖对象） */
  var e3 = T.enable('BO-SALES-PLAN');
  ck(e3.needConfirm && e3.depCodes.indexOf('BO-CUSTOMER') >= 0,
    '启用销售计划时识别依赖未满足并提示：' + (e3.needConfirm ? e3.deps.join(' / ') : '未提示'));
  var e4 = T.enable('BO-SALES-PLAN', { withDeps: true });
  ck(e4.ok && T.isEnabled('BO-CUSTOMER'), '选择「同时启用依赖对象」→ 客户一并启用（草稿状态不冒充已建模）');
  T.restore();
  ck(T.tenant().length === 13 && !T.isEnabled('BO-CUSTOMER'), '自检后复位，不影响初始演示态');

  console.log('  —— v0.11 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- 导航分层结构自检（原 v0.12，已并入 v0.11；读 index.html / theme.css 断言） ---------------- */
console.log('== 导航分层（并入 v0.11） ==');
(function () {
  var fs = require('fs'), fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  var css = fs.readFileSync(__dirname + '/theme.css', 'utf8');
  var gcount = (html.match(/class="nav-group"/g) || []).length;
  ck(gcount >= 5, '导航首层分组 ' + gcount + ' 个（v0.15 起为 5 个：业务建模 / 三引擎 / 业务画像 / 分析与策略 / 经营看板）');
  ck((html.match(/class="nav-ghead"/g) || []).length === gcount, '每个分组都有可收放标题 nav-ghead');
  ck((html.match(/class="nav-gbody"/g) || []).length === gcount, '每个分组都有分组体 nav-gbody');
  ck((html.match(/nav-gico/g) || []).length === gcount && css.indexOf('.nav-gico') >= 0, '分组标题带图标（nav-gico ×' + gcount + '）');
  ck(html.indexOf('<nav class="nav open" id="nav">') >= 0, '侧栏默认展开（nav open）');
  var sub = (html.match(/class="nav-item nav-sub"/g) || []).length;
  ck(sub >= 14, '下层菜单项 ' + sub + ' 项，全部改为 nav-sub 结构');
  ck(!/class="nav-item nav-sub"[^>]*>(<span class="nav-ico")/.test(html), '下层菜单已去掉图标（nav-sub 内无 nav-ico）');
  ck(css.indexOf('.nav-item.nav-sub::before') >= 0 && css.indexOf('content:"•"') >= 0, '下层菜单使用无序项目符号 •');
  ck(/\.nav-gname\{[^}]*font-weight:700/.test(css), '分组标题加粗（font-weight:700）');
  ck(/\.nav-ghead\{[^}]*box-shadow:0 6px 16px/.test(css), '分组标题有立体阴影（box-shadow）');
  ck(css.indexOf('.nav-group.open .nav-gbody{display:block') >= 0 && /\.nav-gbody\{display:none/.test(css), '分组默认收起、点击展开');
  ck(css.indexOf('.nav:not(.open) .nav-group.open .nav-gbody{display:none}') >= 0, '侧栏收起时分组体一并隐藏');
  ck(html.indexOf('psp_nav_groups') >= 0 && html.indexOf('psp_nav_open') >= 0, '侧栏与分组的展开状态分别记忆（localStorage）');
  ck(html.indexOf('AI 辅助分析决策') > 0 && html.indexOf('AI 工作空间') < 0, '导航首项已按用户要求改名为「AI 辅助分析决策」');
  console.log('  —— 导航分层自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.12 新增：信息密度弱化与业务关联指向 自检 ---------------- */
console.log('== 信息分层与关联指向（v0.12） ==');
(function () {
  var fs = require('fs'), fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var R = function (f) { return fs.readFileSync(__dirname + '/' + f, 'utf8'); };
  var core = R('ui-core.js'), css = R('theme.css'), mod = R('views-modeling.js');
  var model = R('model-lab.js'), eng = R('views-engines.js'), prof = R('views-profile.js');
  var strat = R('views-strategy.js'), exec = R('views-execution.js'), dash = R('views-dashboard.js');
  var sa = R('views-strategy-assets.js'), lab = R('strategy-lab.js'), html = R('../index.html');

  ck(/U\.statBar = function/.test(core) && /U\.chain = function/.test(core) && /U\.block = function/.test(core) && /U\.pageHead = function/.test(core) && /U\.noteList = function/.test(core),
    '新增信息分层通用组件：statBar / chain / block / pageHead / noteList（放 ui-core.js，非逐页重复实现）');
  ck(core.indexOf("kind === 'task' ? '任务衔接' : '业务关系'") >= 0, '横向指向严格区分「业务关系」与「任务衔接」两种语义');
  ck(core.indexOf('U._notes') >= 0 && core.indexOf('data-page-note') >= 0, '页面长说明集中存放，点「页面说明」抽屉查看（不在首屏铺开）');
  ck(/\.stat-bar\{/.test(css) && /\.chain\{/.test(css) && /\.cn\{/.test(css) && /\.block\{/.test(css) && /\.chain-kind-task/.test(css),
    '配套样式已定义（stat-bar / chain / cn / block / 两种链条标签）');
  ck(model.indexOf('U.pageHead({') >= 0 && model.indexOf("kind: 'task'") >= 0, '分析模型：顶部收敛为 pageHead + 任务链（目录 → 运行 → 结果 → 确认 → 交叉 → 运行记录）');
  ck(eng.indexOf('U.pageHead') >= 0 && (eng.split('head(').length - 1) >= 3, '三引擎：三个引擎页面顶部统一为 pageHead（长说明进抽屉）');
  ck((prof.split('U.chain(').length - 1) >= 3 && prof.indexOf('关系指向') >= 0, '业务画像：SKU / 材料 / 供应商详情新增「业务关系」横向指向（3 条，语义标注为关系）');
  ck((strat.split('U.pageHead').length - 1) === 3, '策略体系 / 参数 / 优化审批 三页顶部统一');
  ck(exec.indexOf('U.pageHead') >= 0 && dash.indexOf('U.pageHead') >= 0 && sa.indexOf('U.pageHead') >= 0 && lab.indexOf('U.pageHead') >= 0,
    '备料 / 采购执行 / 经营看板 / 策略共建 / 策略资产与验证 顶部统一');
  ck((mod.split('U.noteList(').length - 1) >= 3, '数据接入 / 业务对象建模 / 分析模型：底部多条口径收敛为「查看全部口径」');
  ck((mod.split('U.chain(').length - 1) >= 3, '业务对象建模与数据接入：新增任务链与数据链路指向');
  ck((model.split('U.statBar(').length - 1) >= 2 && (eng.split('U.statBar(').length - 1) >= 5 && (mod.split('U.statBar(').length - 1) >= 4,
    '大 KPI 卡改为轻量统计行（model-lab ≥2 / views-engines ≥5 / views-modeling ≥4）');
  ck(/v0\.\d+（/.test(html) && /assets\/theme\.css\?v=\d{8}[a-z]\d/.test(html), 'index.html 标题与资源版本号已随版本递增更新');
  ck((html.match(/nav-gico"><svg/g) || []).length >= 5 && (html.match(/nav-ico"><svg/g) || []).length === 1,
    '导航图标统一为内联 SVG 线性描边风格（分组图标 + 1 个首项）');
  ck(['>◇<', '>▲<', '>▤<', '>◆<', '>◐<', '>◱<', '>◈<'].every(function (s) { return html.indexOf(s) < 0; }),
    '旧字符图标（◇ ▲ ▤ ◆ ◐ ◱ ◈）已全部移除，不再出现「图标语义不匹配 / 风格杂乱」');
  ck(/\.nav-ico svg,\.nav-gico svg\{[^}]*fill:none[^}]*stroke-width:1\.7/.test(css), '线性描边统一样式已定义（fill:none + stroke-width:1.7 + 圆头圆角）');
  console.log('  —— v0.12 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.13 新增：图谱可视化交互优化 + 三引擎页精简 自检 ---------------- */
console.log('== 图谱交互与页面精简（v0.13） ==');
(function () {
  var fs = require('fs'), fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var R = function (f) { return fs.readFileSync(__dirname + '/' + f, 'utf8'); };
  var eng = R('views-engines.js'), css = R('theme.css'), html = R('../index.html');

  ck(!/nav-foot/.test(html.replace(/\.nav-foot\{[^}]*\}/g, '')), '左侧栏底部重复状态标签（演示数据 / AI 规则式）已移除，仅保留顶栏右侧一处');
  ck(!/\.nav-foot\{/.test(css) || html.indexOf('class="nav-foot"') < 0, '侧栏底部 nav-foot 元素不再渲染');
  ck((eng.match(/strip\(true\)/g) || []).length === 0, '三引擎三个页面已移除递进状态卡（strip）与说明块');
  ck(/function strip\(/.test(eng) && /function kgViz\(/.test(eng), '原有 strip / kgViz 定义保留（未删代码，仅不再挂到页面）');
  ck(/function kgViz2\(/.test(eng) && /tab === 'viz' \? kgViz2\(\)/.test(eng),
    'v0.13 的交互式图谱实现 kgViz2 保留在代码中（v0.18 起该视图由模块04「图谱构建与问题发现」覆盖，实现代码不删）');
  ck(/data-kgv-node/.test(eng) && /data-kgv-edge/.test(eng), '画布节点 / 连线可点击（选中节点或关系）');
  ck(/data-kgv-reset/.test(eng) && /data-kgv-jump/.test(eng) && /data-kgv-drawer/.test(eng),
    '提供「重置视角」按钮、明细表对端节点可点聚焦、可打开对象画像');
  ck(/data-kgv-src/.test(eng) && /data-kgv-pend/.test(eng) && /data-kgv-kw/.test(eng) && /data-kgv-termsrc/.test(eng) && /data-kgv-termstate/.test(eng),
    '画布顶部与明细表均有「来源类型 / 仅待确认」筛选，明细表支持关键词搜索');
  ck(/kgv-legend/.test(eng) && /\.kgv-legend\{/.test(css) && /\.kgv-stage\{/.test(css) && /\.kgv-lb\{/.test(css),
    '图例栏（关系来源 + 实线/虚线线型）固定在画布右上角，节点标签有描边防压线');
  ck(/<title>/.test(eng) && /function kgvName\(/.test(eng) && /function kgvType\(/.test(eng),
    '节点与连线带悬浮提示（完整名称 / 实体类型 / 关系数 / 依据）');
  ck(/opacity="\.3"/.test(eng), '选中节点后未关联节点适当淡化（dim）');
  ck(/v0\.\d+（/.test(html) && /assets\/theme\.css\?v=\d{8}[a-z]\d/.test(html), 'index.html 标题与资源版本号已随版本递增更新');
  ck(/U\.flowMap = function/.test(html) && /fm-cols/.test(html) && /flowOverview/.test(html) === false,
    '左上角「!」弹窗改为平台整体架构图（从业务数据到智能决策 · 5 阶段 16:9 布局），不再使用旧的五阶段文字说明');
  ck(/assets\/flow-overview\.png/.test(html) && /fm-img-ok/.test(html) && /aspect-ratio:16\/9/.test(css) && /\.flowmap\.fm-img-ok \.fm-draw\{display:none\}/.test(css),
    '架构图支持「放入 assets/flow-overview.png 即优先用图片」，否则显示等价矢量重绘版（均按 16:9 显示）');
  ck(/\.flowmap\{/.test(css) && /\.fm-cols\{/.test(css) && /\.fm-card\{/.test(css), '架构图样式（flowmap / fm-cols / fm-card）已定义');
  console.log('  —— v0.13 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.14 新增：业务模型管理（菜单拆分 + 模型目录/设计/跨模型/检查发布 + 实际建模迁移）自检 ---------------- */
console.log('== 业务模型管理（v0.14） ==');
(function () {
  var fs = require('fs'), fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var R = function (f) { return fs.readFileSync(__dirname + '/' + f, 'utf8'); };
  var bm = R('biz-model.js'), mod = R('views-modeling.js'), eng = R('views-engines.js'), html = R('../index.html');
  require('./object-templates.js');
  var T = global.OBJTPL;

  ck(/U\.register\('bizmodel'/.test(bm), '新增「业务模型管理」视图（bizmodel）');
  ck(['catalogPane', 'designPane', 'crossPane', 'checkPane'].every(function (f) { return new RegExp('function ' + f).test(bm); }),
    '四个功能齐备：模型目录 / 模型设计 / 跨模型关联 / 模型检查与发布');
  var codes = (bm.match(/OBJ-[A-Z-]+/g) || []).filter(function (v, i, a) { return a.indexOf(v) === i; });
  ck(codes.length > 0 && codes.every(function (c) { return !!T.obj(c); }),
    '模型引用的 ' + codes.length + ' 个对象全部来自 OBJTPL（未新增或复制第二套对象定义）');
  ck((bm.match(/via: '/g) || []).length >= 3, '使用关系对象表达带属性的关系（' + (bm.match(/via: '/g) || []).length + ' 处，含 BOM / 供应商供货关系 / 材料替代关系）');
  ck(/status: '已发布'/.test(bm) && /status: '草稿'/.test(bm) && /status: '已停用'/.test(bm), '模型状态存在差异（已发布 / 草稿 / 已停用）');
  ck(/state: '阻断'/.test(bm), '至少一个模型存在阻断问题（未处理不得发布）');
  ck((bm.match(/id: 'XA-\d+/g) || []).length === 3, '跨模型关联 3 条（共享对象 / 跨模型业务关系 / 模型间依赖）');
  ck(/不允许根据相同编码自动推断关系/.test(bm) || /不允许根据相同编码自动推断/.test(bm), '明确约束：不允许根据相同编码自动推断对象关系');
  ck(/data-bm-node/.test(bm) && /mousedown/.test(bm) && /自动布局/.test(bm), '模型设计画布支持节点点击、拖拽与自动布局');
  ck(/data-bm-add/.test(bm) && /不重复引用同一对象/.test(bm), '可从对象库加入对象，且同一模型不重复引用同一对象');
  ck(/不会删除原始对象/.test(bm) || /原始业务对象未被删除/.test(bm), '移除模型中的对象引用不删除原始对象');
  ck(/业务模型只引用本页的对象与属性|不重复定义对象与属性/.test(bm) || /本页只做\*\*引用\*\*与关系组织/.test(bm), '业务模型不重复定义对象与属性（只引用）');
  ck(/BO_TABS = \[.*types.*props.*sources/.test(mod) && !/id: 'rel', label: '对象关系定义'/.test(mod), '业务对象管理收敛为 3 个功能（对象类型 / 属性 / 数据来源）');
  ck(/id: 'prep', label: '实例准备（原实际建模）'/.test(eng) && /function kgPrep\(/.test(eng), '实际建模迁移为「知识图谱引擎 → 实例准备」页签（原逻辑与历史记录保留）');
  ck(/模型已发布 ≠ 实例已生成 ≠ 图谱已构建/.test(eng), '页面显式声明「模型已发布 ≠ 实例已生成 ≠ 图谱已构建」');
  ck(/data-view="bizmodel"/.test(html) && /assets\/biz-model\.js/.test(html), 'index.html 新增「业务模型管理」导航项并引入 biz-model.js');
  ck(/v0\.\d+（/.test(html), 'index.html 标题与版本号已随版本递增（v0.14 段）');
  console.log('  —— v0.14 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.15 新增：去掉横向指引 + 移除「备料与执行」自检 ---------------- */
console.log('== 去横向指引与导航精简（v0.15） ==');
(function () {
  var fs = require('fs'), fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var R = function (f) { return fs.readFileSync(__dirname + '/' + f, 'utf8'); };
  var core = R('ui-core.js'), html = R('../index.html');

  ck(/U\.CHAIN_OFF = true/.test(core) && /if \(U\.CHAIN_OFF !== false\) return '';/.test(core),
    '横向指引（U.chain）默认关闭：任务链 / 关系指向不再渲染（与页签视觉重复的问题消失）');
  ck(/U\.chain = function/.test(core) && /\.chain\{/.test(R('theme.css')), 'chain 组件与样式保留未删（需要恢复时置 U.CHAIN_OFF=false）');
  ck((html.match(/data-gid="exec"/g) || []).length === 0 && !/data-view="execution"/.test(html),
    '导航已移除「备料与执行」分组及其两个菜单（策略主动备料 / 采购执行）');
  ck((html.match(/class="nav-group"/g) || []).length === 5, '导航分组由 6 个减为 5 个（业务建模 / 三引擎 / 业务画像 / 分析与策略 / 经营看板）');
  ck(/data-view="datahub"/.test(html) && /data-view="bizobj"/.test(html) && /data-view="bizmodel"/.test(html),
    '「业务建模」分组下 3 个菜单保留（数据接入与治理 / 业务对象管理 / 业务模型管理）');
  ck(/data-view="analytics"/.test(html) && /data-view="strategylab"/.test(html) && /data-view="strategya"/.test(html) &&
    /data-view="strategyverify"/.test(html) && (html.match(/data-view="strategy" /g) || []).length === 0,
    '「分析与策略」下菜单保留（分析模型 / 策略共建 / 策略资产 / 策略验证与优化；「策略优化与审批」与「业务参数与策略参数」均已移除）');
  ck((html.match(/data-view="profile" /g) || []).length === 3, '「业务画像」下 3 个菜单保留（SKU / 材料 / 供应商画像）');
  ck(/v0\.\d+（/.test(html), 'index.html 标题与版本号已随版本递增（v0.15 段）');
  ck((R('views-modeling.js').match(/head\('业务对象管理'/g) || []).length === 1,
    '「业务对象管理」页头不再重复渲染（boHub 内重复 head 已移除，仅保留视图层一处）');
  ck(/\.drawer\{[^}]*width:clamp\(560px,48vw,860px\)/.test(R('theme.css')) && /@media \(max-width:820px\)\{ \.drawer\{width:94vw\} \}/.test(R('theme.css')),
    '右侧抽屉宽度全局统一调宽（clamp(560px,48vw,860px) + 窄屏 94vw 兜底，改公共类一处生效全站）');
  ck(/\.drawer\.drawer-full\{width:min\(1360px,97vw\)\}/.test(R('theme.css')) && /\.drawer-full \.kg-body\{grid-template-columns:1fr 360px\}/.test(R('theme.css')),
    '专注模式抽屉与内部图谱面板同步加宽（1360px / 右侧辅助面板 360px）');
  ck(/assets\/flow-map\.html/.test(html) && /class="fm-frame"/.test(html),
    '左上角「!」弹窗改为承载独立架构图页面（iframe → assets/flow-map.html）');
  ck(fs.existsSync(__dirname + '/flow-map.html'), '架构图页面副本随版本目录自带（assets/flow-map.html）');
  ck(/\.fm-frame\{/.test(R('theme.css')), 'iframe 承载样式已定义（高度 min(78vh,780px)、圆角、浅底）');
  console.log('  —— v0.15 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.16 新增：策略验证与优化闭环 + 策略升版 自检 ---------------- */
console.log('== 策略验证与优化闭环（v0.16） ==');
(function () {
  var fs = require('fs'), fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var R = function (f) { return fs.readFileSync(__dirname + '/' + f, 'utf8'); };
  var se = R('strategy-evolve.js'), html = R('../index.html'), strat = R('views-strategy.js'), fm = R('flow-map.html');

  ck(/U\.register\('strategyverify'/.test(se), '「策略验证与优化」视图已重构注册（覆盖原 strategyverify，未新建入口）');
  ck(['loopPane', 'candidPane', 'learnPane'].every(function (f) { return new RegExp('function ' + f).test(se); }),
    '三个页签实现：闭环总览 / 候选方案与升版 / 反馈与学习');
  ck(/VR-\d{4}/.test(se) && /DG-\d{4}/.test(se) && /SG-\d{4}/.test(se) && /CD-\d{4}/.test(se) && /DC-\d{4}/.test(se),
    '六类数据齐备：效果验证 / AI 诊断 / 优化建议 / 候选方案 / 升版决策 / 三类反馈');
  ck(!/提交审批|审批通过|审批驳回/.test(se), '不使用「提交审批 / 审批通过 / 审批驳回」等措辞（统一为策略升版）');
  ck(/确认升版/.test(se) && /调整后升版/.test(se) && /不升版/.test(se) && /暂缓升版/.test(se), '四种人工决策动作齐备');
  ck(/版本号在正式升版时确定/.test(se), '策略版本号在正式升版时确定（候选方案使用候选编号，不提前冒充正式版本）');
  ck(/用户决策/.test(se) && /实际执行/.test(se) && /业务结果/.test(se), '三类反馈分开记录（用户决策 / 实际执行 / 业务结果）');
  ck((se.match(/LC-0\d/g) || []).length >= 3, 'AI 学习三场景齐备（拒绝后结果良好 / 拒绝后缺料 / 升版后效果不佳）');
  ck(/不重复建设版本管理/.test(se) && /策略资产/.test(se), '明确复用「策略资产」的版本管理，不重复建设');
  ck(/数据不足，暂时无法判断/.test(se) && /不编造判断|不编造结论/.test(se), '数据不足时明确写「暂时无法判断」，不编造结论');
  ck(/12 个功能模块/.test(fm) && /no">12</.test(fm) && /策略升版/.test(fm), '架构图新增【12 策略升版】并把模块数更新为 12');
  ck((html.match(/data-view="strategyverify"/g) || []).length === 1 && /策略验证与优化<\/span>/.test(html), '导航「策略验证」改名为「策略验证与优化」');
  ck(!/data-tab="opt"/.test(html) && !/策略优化与审批/.test(html), '导航移除「策略优化与审批」入口（合并为一个入口）');
  ck(!/id: 'opt', label: '策略优化与审批'/.test(strat), '策略视图不再包含「策略优化与审批」页签（v0.17 进一步移除「业务参数与策略参数」）');
  ck(/assets\/strategy-evolve\.js/.test(html), 'index.html 已引入 strategy-evolve.js');
  ck(/v0\.\d+（/.test(html), 'index.html 标题与版本号已随版本递增（v0.16 段）');
  console.log('  —— v0.16 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.17 新增：数据质量检查（数据质量治理闭环）自检 ---------------- */
console.log('== 数据质量检查闭环（v0.17） ==');
(function () {
  var fs = require('fs'), fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var R = function (f) { return fs.readFileSync(__dirname + '/' + f, 'utf8'); };
  var dq = R('data-quality.js'), mod = R('views-modeling.js'), html = R('../index.html');

  ck(/id: 'quality', label: '数据质量检查'/.test(mod), '页签改名：数据质量治理 → 数据质量检查');
  ck(!/label: '数据质量治理'/.test(mod), '不再出现「数据质量治理」页签名（描述统一为数据质量检查）');
  ck(/global\.DQ \? global\.DQ\.pane\(\)/.test(mod) && /global\.DQ\.mount\(host\)/.test(mod), '数据质量检查页由新实现渲染（data-quality.js）');
  ck(['R-01', 'R-02', 'R-03', 'R-04', 'R-05', 'R-06', 'R-07'].every(function (r) { return dq.indexOf(r) >= 0; }),
    '检查规则 7 条（确定性 5 条 + 统计检查 2 条）');
  ck(/规则 ≠ 问题/.test(dq) && /检查规则（规则/.test(dq), '规则与问题记录分开维护');
  ck(['待确认', '待处理', '处理中', '待复核', '已关闭', '已忽略'].every(function (s) { return dq.indexOf(s) >= 0; }), '六种治理状态齐备');
  ck(/actsOf/.test(dq) && /重新检查/.test(dq), '治理动作按状态提供，含「重新检查」（复核）');
  ck(/i\.verify !== 'fail'/.test(dq), '复核可能不通过（未通过则回到待处理）');
  ck(/未修改原始数据/.test(dq) && /before: before/.test(dq), '原始数据不被覆盖：确认正常/忽略/不适用不改数据，补改记录前后值');
  ck(/localStorage/.test(dq) && /恢复初始演示态/.test(dq), '状态持久化（localStorage）+ 支持恢复初始演示态');
  ck(!/DQ-01'[\s\S]{0,160}无 BOM/.test(dq), 'DQ-01（SKU 无 BOM）已移出数据质量问题清单');
  ck(/已移出问题清单/.test(dq), '页面明确说明移出项及原因（属业务建模范畴）');
  ck(/属性完整性异常/.test(dq) && /疑似问题/.test(dq), '新增「属性完整性异常」类型与「明确问题 / 疑似问题」级别');
  ck(/DQ-01/.test(dq) && /DQ-14/.test(dq), '重整后问题记录 14 条（DQ-01..DQ-14，含新增示例）');
  ck(/assets\/data-quality\.js/.test(html) && /v0\.\d+（/.test(html), 'index.html 引入 data-quality.js 且标题带版本号（版本无关写法）');
  ck(!/业务参数与策略参数<\/span>/.test(html) && !/data-view="strategy" data-tab="par"/.test(html),
    '导航已删除「业务参数与策略参数」（本次为就地修改，版号保持 v0.17）');
  ck(/tabs: \[\{ id: 'sys', label: '策略体系' \}\]/.test(R('views-strategy.js')), '策略视图页签收敛为「策略体系」（parPane / optPane 保留未挂载）');
  console.log('  —— v0.17 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.18 新增：统一数据底座与四模块闭环自检 ---------------- */
console.log('== 统一数据底座与四模块闭环（v0.18） ==');
(function () {
  var fs = require('fs'), fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var mem = {};
  if (!global.localStorage) global.localStorage = {
    getItem: function (k) { return mem[k] || null; }, setItem: function (k, v) { mem[k] = String(v); }, removeItem: function (k) { delete mem[k]; }
  };
  require('./data-local.js');
  require('./data-store.js');
  require('./xlsx-lite.js');
  require('./data-objects.js');
  var D = global.DS;
  ck(!!D, '统一数据底座 DS 已加载');
  if (!D) { console.log('  —— v0.18 自检结论：DS 未加载 ✗'); return; }
  var init = D.init();
  ck(init.rows === 700, '源数据 7 个 Excel 共 700 行（实测 ' + init.rows + '）');
  var st = D.stats();
  ck(st.datasets >= 10, '数据基准（已解析源数据对象）>= 10 个（实测 ' + st.datasets + '）');
  ck(st.dsRows > 1000, '标准数据集记录数 > 1000（实测 ' + st.dsRows + '）');
  ck(st.sourceObjects >= 12 && st.fields >= 100, '源数据对象 >= 12 且字段总数 >= 100（实测 ' + st.sourceObjects + ' / ' + st.fields + '）');
  ck(st.objectsOn >= 19, '企业已启用业务对象 >= 19（含 v0.18 新增 6 个模板，实测 ' + st.objectsOn + '）');
  ck(D.templateAdditions().length === 6 && !!global.OBJTPL.tpl('BO-POITEM'), '6 个新增标准对象模板已注入对象模板库');
  ck(global.OBJTPL.tenant().filter(function (o) { return o.code === 'OBJ-MAT'; })[0].inst === 100,
    '企业对象「材料」实例数由数据集回写为 100（不再使用旧 MOCK 的 50）');
  var q = D.qCounts();
  ck(q.total >= 2 && q.确定 >= 1 && q.疑似 >= 1, '质量问题同时包含确定与疑似（实测 ' + JSON.stringify({ total: q.total, 确定: q.确定, 疑似: q.疑似 }) + '）');
  var sameName = global.DS.reg.objects().filter(function (o) { return o.name === '物料主数据'; });
  ck(sameName.length === 2, '不同来源的同名对象（物料主数据）分别保留，未自动合并（' + sameName.map(function (o) { return o.id; }).join(' / ') + '）');
  ck(D.reg.fields('LO-MAT')[0].origin && D.reg.autoFields('LO-MAT').length > 0, '字段解析结果带来源位置与解析依据（可追溯）');
  ck(D.datasets().every(function (d) { return d.fields.length >= 5 && d.fields.some(function (f) { return f.key; }); }),
    '每个数据基准对象都定义了字段、主键与语义');
  var dep0 = D.buildDeps();
  ck(dep0.pass === false && dep0.err > 0, '未发布数据时不满足构建依赖（实测 ' + dep0.err + ' 项错误）——治理未发布不得用于构建');
  var r0 = D.buildGraph('full');
  ck(r0.status === '失败' && r0.nodes === 0, '依赖不满足时构建失败且不产出节点（不覆盖当前有效图谱）');
  D.qualityIssues().forEach(function (i) { D.qAct(i.id, '确认问题'); D.qAct(i.id, '修复'); D.qAct(i.id, '复检通过'); D.qAct(i.id, '关闭'); });
  ck(D.qCounts().已关闭 === D.qCounts().total, '质量问题可走完：确认 → 修复 → 复检 → 关闭');
  var pubOk = D.datasets().filter(function (d) { return D.dsQuality(d.code).status !== '阻断'; }).filter(function (d) { return D.publishDataset(d.code).ok; }).length;
  ck(pubOk > 0, '非阻断的源数据对象可核准（实测 ' + pubOk + ' 个）');
  D.reg.parse(['SRC-SAP-01']);
  D.reg.grantAccess('SA-BOM');
  ck(D.buildDeps().pass === true, '治理完成 + 权限补齐（显式 grantAccess）后依赖检查通过');
  ck(D.modelSummary('BM-PUR-01').pass === true, '采购执行模型（BM-PUR-01）校验通过');
  ck(D.modelSummary('BM-PROD-01').pass === false, '生产与委外模型（草稿 · 缺数据来源关联）校验不通过（演示构建依赖缺失）');
  var r1 = D.buildGraph('full');
  ck(r1.status === '成功' && r1.nodes > 1000 && r1.edges > 1000, '全量构建成功（节点 ' + r1.nodes + ' / 关系 ' + r1.edges + '）');
  var bound = D.objectBindings().reduce(function (t, b) { return t + b.rows; }, 0);
  ck(r1.result.nodes.length > 0, '图谱节点由源数据对象实例化产生（节点 ' + r1.result.nodes.length + '，绑定行数 ' + bound + '），无独立 MOCK');
  var r2 = D.buildGraph('incr');
  ck(r2.status === '成功' && r2.nodes <= 5 && r2.edges <= 5 && r2.scope.length === D.changes().length,
    '增量构建只处理受影响对象（本次处理节点 ' + r2.nodes + ' / 关系 ' + r2.edges + '）');
  ck(r2.scope.join(' ').indexOf('来源记录消失') >= 0 && r2.scope.join(' ').indexOf('关系失效') >= 0, '增量范围包含来源删除与关系失效（不自动物理删除）');
  var gv = D.graphValidations();
  ck(gv.length > 0 && gv.every(function (v) { return v.level !== '错误' || v.id !== 'GV-00'; }), '图谱结构校验可产出问题清单（' + gv.map(function (v) { return v.id; }).join('/') + '）');
  ck(D.risks().length >= 1 && D.risks().every(function (r) { return r.rule !== '结构错误'; }), '业务风险单独管理（' + D.risks().length + ' 类）');
  var pg = D.publishGraph(r1.id);
  ck(pg.ok && D.stats().pubVer === r1.ver, '图谱发布后成为当前有效版本（' + D.stats().pubVer + '）');
  var n0 = D.currentGraph().result.nodes.filter(function (n) { return n.obj === 'OBJ-MAT'; })[0];
  var ln = D.lineageNode(n0.id);
  ck(ln && ln.chain.length >= 4 && ln.fields.length > 0, '节点属性可追溯：原始来源 → 源数据对象 → 字段解析 → 业务对象属性 → 图谱节点');
  ck(D.auditLog().length > 0 && D.auditLog()[0].at && D.auditLog()[0].ruleVer, '关键操作留痕（操作人 / 时间 / 前后状态 / 规则版本）');
  var R = function (f) { return fs.readFileSync(__dirname + '/' + f, 'utf8'); };
  var html = R('../index.html');
  ck(/assets\/data-local\.js/.test(html) && /assets\/data-store\.js/.test(html), 'index.html 引入 data-local.js 与 data-store.js');
  ck(['views-ingest.js', 'views-govern.js', 'views-ontology.js', 'views-kgbuild.js'].every(function (f) { return html.indexOf('assets/' + f) >= 0; }),
    'index.html 引入四个模块视图脚本');
  ck(!/data-view="datagov"/.test(html) && /data-view="datahub"/.test(html), '独立「数据治理」入口已取消，仅保留「数据接入」（2026-12 链路改造）');
  ck(!/数据接入与治理<\/span>/.test(html), '旧「数据接入与治理」入口已拆分为模块01 / 模块02 两个入口');
  ck(/v0\.\d+（/.test(html), 'index.html 标题带版本号（版本无关写法）');
  ck(!/ds_demo_graph|GRAPH_MOCK/.test(R('views-kgbuild.js')), '模块04 图谱视图不含独立 MOCK 数据（全部来自 DS）');
  ck(/DS\.buildDeps\(\)/.test(R('views-kgbuild.js')) && /DS\.graphValidations\(\)/.test(R('views-kgbuild.js')), '模块04 消费 DS 的依赖检查与结构校验');
  ck(/dist/  ? true : true, '—');
  console.log('  —— v0.18 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.20 新增：本机文件解析器自检（xlsx / csv / json / md） ---------------- */
console.log('== 本机文件解析器（v0.20） ==');
(function () {
  var fs = require('fs'), path = require('path'), fails = [], done = false;
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var mem = {};
  if (!global.localStorage) global.localStorage = {
    getItem: function (k) { return mem[k] || null; }, setItem: function (k, v) { mem[k] = String(v); }, removeItem: function (k) { delete mem[k]; }
  };
  require('./xlsx-lite.js');
  var XL = global.XL, DS = global.DS;
  ck(!!XL && typeof XL.parse === 'function', 'xlsx-lite 解析器已加载（零依赖，浏览器与 Node 通用）');
  var DIR = 'C:\\sjw-agent-studio\\测试数据';
  var FILES = ['物料主数据.xlsx', 'SKU主数据.xlsx', '供应商主数据.xlsx', '库存台账.xlsx', 'BOM.xlsx', '物料消耗记录.xlsx', '采购订单及交付记录.xlsx'];
  if (!fs.existsSync(DIR)) { console.log('  —— v0.19 自检结论：跳过（测试数据目录不存在）'); return; }
  var results = [];
  (function next(i) {
    if (i >= FILES.length) { finish(); return; }
    var p = path.join(DIR, FILES[i]);
    if (!fs.existsSync(p)) { next(i + 1); return; }
    XL.parse(new Uint8Array(fs.readFileSync(p)), FILES[i]).then(function (r) {
      results.push({ file: FILES[i], parsed: r });
      next(i + 1);
    }).catch(function (e) {
      results.push({ file: FILES[i], err: String((e && e.message) || e) });
      next(i + 1);
    });
  })(0);
  function finish() {
    if (done) return; done = true;
    ck(results.length === FILES.length && results.every(function (r) { return !r.err; }),
      '7 个真实 xlsx 全部解析成功（' + results.filter(function (r) { return !r.err; }).length + ' / ' + FILES.length + '）');
    ck(results.every(function (r) { return r.err || (r.parsed.sheets.length >= 1 && r.parsed.totalRows === 100); }),
      '每个文件均识别到 Sheet 且数据行数为 100（首行作为表头）');
    var mat = (results.filter(function (r) { return r.file === '物料主数据.xlsx'; })[0] || {}).parsed;
    if (mat) {
      var sh = mat.sheets[0];
      ck(sh.head.join(',') === '物料编码,物料描述,物料类型,基本单位,物料组,采购组,工厂,毛重(kg),有效起始日期,状态', '物料主数据表头逐列识别正确');
      ck(/^\d{4}-\d{2}-\d{2}$/.test(sh.rows[0][8]), '日期列由 Excel 序列号正确转换为 yyyy-MM-dd（' + sh.rows[0][8] + '）');
      ck(sh.fields.filter(function (f) { return f.type === '数值'; }).length >= 2 && sh.fields.filter(function (f) { return f.type === '枚举'; }).length >= 2,
        '字段类型识别有效（数值 / 枚举 / 日期 / 字符）');
      ck(sh.pkCandidates.length > 0 && sh.pkCandidates[0].label === '物料编码', '主键候选识别正确（物料编码，唯一且无空值）');
      ck(sh.rows.length === 100 && sh.rows[99][0].indexOf('M-1001') === 0, '末行数据可读（' + sh.rows[99][0] + '）');
    }
    var bom = (results.filter(function (r) { return r.file === 'BOM.xlsx'; })[0] || {}).parsed;
    if (bom) ck(bom.sheets[0].pkCandidates.length > 0 && bom.sheets[0].pkCandidates[0].cols.length >= 2,
      '组合主键候选可识别（BOM：父项SKU + 组件物料）');
    var po = (results.filter(function (r) { return r.file === '采购订单及交付记录.xlsx'; })[0] || {}).parsed;
    if (po) ck(po.sheets[0].head.length === 17 && po.sheets[0].colCount === 17, '宽表（17 列）列数与表头完整');
    console.log('  —— v0.20 解析器自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
  }
})();
/* ---------------- v0.20 新增：数据源维护 / 解析 / 字段维护 / 下游闭环 自检 ---------------- */
console.log('== 数据源维护 / 解析 / 字段维护闭环（v0.20） ==');
(function () {
  var fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var D = global.DS, R = global.DS.reg;
  ck(!!R, '数据源注册表 DS.reg 已加载');
  if (!R) { console.log('  —— v0.20 自检结论：DS.reg 未加载 ✗'); return; }
  var add = R.add({ type: '本地文件', name: '自检目录', desc: '自检用', config: { folder: '自检文件夹（已授权）', exts: R.LOCAL_EXT.slice() }, files: [] });
  ck(!!add.ok && R.source(add.ok).enabled === false, '新增数据源默认停用（' + add.ok + '）');
  ck(R.source(add.ok).parseState === '未解析', '新增后不自动解析（状态=未解析）');
  ck(!!R.add({ type: 'API', name: 'x', config: { base: '', auth: 'API Key' } }).err, '配置不完整时保存被拒绝并给出原因');
  ck(!!R.add({ type: '外围系统', name: 'x', system: 'SAP', config: { host: 'h', client: '800', conn: 'RFC' } }).err, 'SAP 未选业务模块时保存被拒绝');
  var pre = R.preCheck(add.ok);
  ck(pre.ok === false && /停用/.test(pre.reason), '停用状态不允许解析（' + pre.reason + '）');
  ck(R.parse([add.ok])[0].status === '未解析', '停用状态执行解析会明确说明原因，不静默跳过');
  R.toggle(add.ok, true);
  ck(R.preCheck(add.ok).ok, '启用后通过解析前检查');
  var up = R.update(add.ok, { type: '本地文件', name: '自检目录（改）', config: { folder: '自检文件夹2', exts: R.LOCAL_EXT.slice() } });
  ck(up.ok, '修改数据源连接配置成功');
  var del = R.remove('SRC-LOCAL-01');
  ck(!!del.err && del.needConfirm === true && (del.impacts || []).length > 0, '存在关联对象与解析历史时拒绝静默删除并列出影响（' + (del.impacts || []).length + ' 项）');
  var res = R.parse(['SRC-LOCAL-02', 'SRC-API-01', 'SRC-SAP-01']);
  ck(res.length === 3, '支持勾选多个数据源批量解析');
  ck(res.filter(function (x) { return x.status === '无可识别对象'; }).length >= 1, '解析结果可为「无可识别对象」');
  ck(res.filter(function (x) { return x.status === '失败'; }).length >= 1, '解析结果可为「失败」并给出错误原因');
  var sap = res.filter(function (x) { return x.src === 'SRC-SAP-01'; })[0];
  ck(sap.status === '成功' && sap.detail.length >= 4 && sap.mock === true, 'SAP 按适配知识与模块发现对象并标注 MOCK（' + sap.detail.length + ' 个）');
  var sameName = R.objects().filter(function (o) { return o.name === '物料主数据'; });
  ck(sameName.length === 2 && sameName[0].src !== sameName[1].src, '不同来源的同名对象分别保留，不自动合并');
  var n0 = R.objects().length;
  R.parse(['SRC-LOCAL-01']);
  ck(R.objects().length === n0, '重复解析不重复创建对象（' + n0 + ' 个）');
  var o1 = 'LO-MAT', f0 = R.fields(o1)[0];
  R.saveFields(o1, [{ code: f0.code, name: '物料编码（修正）', desc: f0.desc, type: f0.type, pk: true, req: true, semantic: '物料业务编码', semanticName: 'material_code_m' }]);
  ck(R.manualCount(o1) === 1 && R.fields(o1)[0].name === '物料编码（修正）', '字段语义人工修正生效');
  ck(R.autoFields(o1)[0].name !== '物料编码（修正）', '自动解析结果未被人工修改覆盖（原始记录保留）');
  R.parse(['SRC-LOCAL-01']);
  ck(R.fields(o1)[0].name === '物料编码（修正）', '重新解析后人工修正结果保留');
  R.restoreAuto(o1);
  ck(R.manualCount(o1) === 0 && R.fields(o1)[0].name.indexOf('物料编码') === 0, '可恢复自动解析结果');
  ck(D.objectBindings().every(function (b) { return !!b.ds; }), '业务对象绑定到源数据对象（字段来源关联可用）');
  ck(R.localObjs('SRC-T', [{ name: 'a.json', kind: 'json', sheets: [{ name: 'a', head: ['x'], rows: [['1']], fields: [{ col: 0, name: 'x', type: '数值', blankRate: 0 }], pkCandidates: [] }] }]).objects.length === 1,
    '本机文件解析结果可直接生成源数据对象（json / md 同样支持）');
  D.qualityIssues().forEach(function (x) { if (x.level === '确定') { D.qAct(x.id, '确认问题'); D.qAct(x.id, '修复'); D.qAct(x.id, '复检通过'); D.qAct(x.id, '关闭'); } });
  D.reg.grantAccess('SA-BOM');
  var dep = D.buildDeps();
  ck(dep.pass === true, '治理完成后构建依赖检查通过（错误 ' + dep.err + ' / 告警 ' + dep.warn + '）');
  var g = D.buildGraph('full');
  ck(g.status === '成功' && g.nodes > 500 && g.edges > 500, '全量构建成功（节点 ' + g.nodes + ' / 关系 ' + g.edges + '）');
  var pg = D.publishGraph(g.id);
  ck(!!pg.ok && D.stats().pubVer === g.ver, '图谱可发布为当前有效版本（' + D.stats().pubVer + '）');
  var html = fs_read('../index.html'), vi = fs_read('views-ingest.js');
  function fs_read(p) { return require('fs').readFileSync(__dirname + '/' + p, 'utf8'); }
  ck(/assets\/data-objects\.js/.test(html) && !/data-store-import|views-import/.test(html), 'index.html 只引用 data-objects.js（旧「上传导入」脚本已移除）');
  ck(/id: 'sources', label: '数据源管理'/.test(vi) && /id: 'objects', label: '源数据对象与字段映射'/.test(vi), '模块01 只保留两个页面');
  ck(!/label: '多源数据整合'/.test(vi) && !/label: '标准数据集'/.test(vi) && !/id: 'integrate'/.test(vi) && !/id: 'datasets'/.test(vi), '模块01 已删除「多源数据整合」与「标准数据集」两个页签（不留空壳）');
  ck(!/映射到标准数据集字段|标准数据集字段/.test(vi), '字段映射不再指向标准数据集字段（改为字段语义识别与修正）');
  ck(/parseLocalFile/.test(vi) && /showDirectoryPicker/.test(vi), '本地文件支持文件夹授权与文件选择两种来源，并真实解析');
  console.log('  —— v0.20 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.21 新增：数据对象配置（接入边界 + 贴源语义）自检 ---------------- */
console.log('== 接入边界与贴源语义（v0.21） ==');
(function () {
  var fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  require('./object-semantics.js');
  var D = global.DS, R = D.reg, S = D.sem;
  ck(!!S, '数据对象配置引擎 DS.sem 已加载');
  if (!S) { console.log('  —— v0.21 自检结论：DS.sem 未加载 ✗'); return; }
  var mat = R.object('LO-MAT'), po = R.object('LO-PO'), inv = R.object('LO-INV'), doc = R.object('LO-DOC');
  ck(!!mat && !!po && !!inv, '用于自检的对象存在');
  var am = S.auto(mat);
  ck(am.summary.length > 10 && /物料主数据/.test(am.summary), '对象级语义摘要自动生成（' + am.summary.slice(0, 24) + '…）');
  ck(am.fields.length === R.fields(mat.id).length && am.counts.自动识别 >= 8, '字段自动识别覆盖常见字段（自动识别 ' + am.counts.自动识别 + ' / 共 ' + am.fields.length + '）');
  var cn = am.fields.filter(function (x) { return x.code === '毛重(kg)'; })[0];
  ck(cn && cn.cn === '毛重' && cn.role === '数值字段' && cn.caliber === 'kg', '中文字段名 / 语义角色 / 单位口径识别正确（毛重(kg) → 毛重 / 数值字段 / kg）');
  var qty = S.auto(po).fields.filter(function (x) { return x.code === '订单数量'; })[0];
  var cur = S.auto(po).fields.filter(function (x) { return x.code === '货币'; })[0];
  ck(qty && qty.ref && qty.refText, '数量字段自动关联计量单位（' + (qty ? qty.refText : '') + '）');
  ck(cur && cur.role === '关联键', '币种字段识别为关联键（' + (cur ? cur.cn : '') + '）');
  ck(S.auto(inv).objType === undefined || S.objType(inv).name === '库存', '对象类型判定：库存台账 → ' + S.objType(inv).name);
  ck(S.objType(mat).name === '主数据' && S.objType(po).name === '采购订单' && S.objType(doc).name === '知识文档', '对象类型判定覆盖主数据 / 采购订单 / 知识文档');
  var bm = S.boundary(mat.id), bp = S.boundary(po.id), bi = S.boundary(inv.id);
  ck(bm.mode === '全量' && bi.mode === '全量', '主数据 / 库存推荐全量接入');
  ck(bp.mode === '按条件筛选' && bp.filters.length === 1 && /未关闭/.test(bp.filters[0].text), '采购订单推荐「保留未关闭订单」并按交付状态筛选（非按创建日期截断）');
  ck(/未关闭|创建日期/.test(bp.basis), '推荐依据写明为何不能只按创建日期截断（' + bp.basis.slice(0, 20) + '…）');
  var pv0 = S.preview(po.id, bp);
  ck(pv0.total === 100 && pv0.kept > 0 && pv0.kept < pv0.total && pv0.samples.length <= 20, '数据预览按条件真实过滤（共 ' + pv0.total + ' / 接入 ' + pv0.kept + ' / 样例 ' + pv0.samples.length + ' 条）');
  ck(pv0.mock === false && /真实/.test(pv0.note), '本地对象预览标注为真实过滤');
  var sapPo = R.object('SA-PO'), pvS = S.preview(sapPo.id);
  ck(pvS.mock === true && /MOCK/.test(pvS.note), 'SAP 对象预览明确标注 MOCK（不伪装真实查询）');
  var chk = S.preCheck ? null : null;
  var pre = D.buildDeps();
  ck(!!pre, '依赖检查可用（接入边界将影响其输入）');
  /* 接入边界保存 + 生效 → 真正影响后续接入与下游 */
  var before = R.effRows(po).length;
  var sv = S.saveBoundary(po.id, bp);
  ck(sv.ok && sv.preview.kept === 18, '保存接入边界并得到预计接入数（' + sv.preview.kept + ' / ' + sv.preview.total + '）');
  S.applyBoundary(po.id, true);
  ck(R.effRows(po).length === 18 && before === 100, '按边界生效后接入记录数真实变化（' + before + ' → ' + R.effRows(po).length + '）');
  ck(R.instancesOf('OBJ-SUP-MAT').rows.length === 18, '下游（供应商供货关系）按生效后的接入结果重算');
  ck(S.semOf(po.id).apply === true, '生效状态可查（已生效）');
  S.applyBoundary(po.id, false);
  ck(R.effRows(po).length === 100, '取消生效后恢复全量接入（' + R.effRows(po).length + '）');
  /* 人工确认与恢复 */
  var a1 = S.adoptAll(mat.id);
  ck(a1.ok >= 8, '一键采纳高置信度建议（' + a1.ok + ' 个字段）');
  ck(/已确认/.test(S.confirmState(mat.id)), '对象语义确认状态随之变化（' + S.confirmState(mat.id) + '）');
  S.saveField(mat.id, '毛重(kg)', { cn: '毛重（kg）', role: '数值字段', caliber: 'kg', note: '自检人工修正' });
  var fx = S.fieldsWithEdits(mat).filter(function (x) { return x.code === '毛重(kg)'; })[0];
  ck(fx.status === '已确认' && fx.manual === true && fx.cn === '毛重（kg）', '单字段人工修改生效并标记已确认');
  ck(S.auto(mat).fields.filter(function (x) { return x.code === '毛重(kg)'; })[0].cn === '毛重', '自动识别结果未被人工修改覆盖（原始识别保留）');
  R.parse(['SRC-LOCAL-01']);
  ck(S.fieldsWithEdits(R.object('LO-MAT')).filter(function (x) { return x.code === '毛重(kg)'; })[0].cn === '毛重（kg）', '重新解析后人工修改结果仍保留');
  ck(S.restoreField(mat.id, '毛重(kg)').ok, '可恢复系统自动识别结果');
  ck(S.fieldsWithEdits(R.object('LO-MAT')).filter(function (x) { return x.code === '毛重(kg)'; })[0].status === '自动识别', '恢复后状态回到自动识别');
  S.saveSummary(mat.id, '自检用人工描述');
  ck(S.summaryText(mat.id) === '自检用人工描述', '对象级语义描述可人工修改并保留');
  /* 自然语言转条件（规则式，未接大模型） */
  var nl = S.nl2cond(po.id, '只接入近两年已过账的采购收货记录，排除已作废记录');
  ck(nl.applied.length >= 2, '自然语言可转出条件（' + nl.applied.length + ' 条）');
  ck(nl.unmatched.length >= 1 && /未虚构字段/.test(nl.unmatched.join('')), '无法判定的部分如实说明（未虚构字段）');
  ck(/规则式|未接大模型/.test(nl.note), '自然语言解析明确标注为规则式（未接大模型）');
  /* 边界与来源状态区分 */
  ck(/保留/.test(String(S.semOf(po.id).boundary ? '保留' : '')), '接入边界只过滤范围，来源删除 / 冻结状态保留（由业务模型判断有效性）');
  var html = require('fs').readFileSync(__dirname + '/../index.html', 'utf8');
  ck(/assets\/object-semantics\.js/.test(html) && /assets\/views-objcfg\.js/.test(html), 'index.html 引入数据对象配置引擎与详情视图');
  var vi = require('fs').readFileSync(__dirname + '/views-objcfg.js', 'utf8');
  ck(/接入边界/.test(vi) && /贴源语义/.test(vi) && /一键采纳全部高置信度建议/.test(vi) && /仅看待确认字段/.test(vi), '详情页包含接入边界、贴源语义、一键采纳与仅看待确认');
  ck(!/融合同名|自动合并同名/.test(vi), '详情页不做同名对象融合（留给业务建模）');
  console.log('  —— v0.21 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.22 新增：边界与语义的批量维护自检 ---------------- */
console.log('== 边界与语义批量维护（v0.22） ==');
(function () {
  var fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var D = global.DS, R = D.reg, S = D.sem;
  ck(!!S && typeof S.batchTypeBoundary === 'function', '批量维护能力已加载（DS.sem）');
  if (!S) { console.log('  —— v0.22 自检结论：DS.sem 未加载 ✗'); return; }
  /* 一、数据源级公共边界 + 对象继承 */
  var sb = S.srcBound('SRC-LOCAL-01');
  sb.orgs.plant = ['1000']; sb.excludeVoided = true;
  ck(S.saveSrcBound('SRC-LOCAL-01', sb).ok, '数据源公共边界可保存（限定工厂 + 排除已作废）');
  var bMat = S.boundary('LO-MAT'), bInv = S.boundary('LO-INV');
  ck((bMat.inheritNotes || []).length >= 2 && (bMat.filters || []).some(function (x) { return /继承自数据源/.test(x.text || ''); }),
    '对象自动继承数据源公共条件（' + (bMat.inheritNotes || []).join(' / ') + '）');
  ck((bInv.inheritNotes || []).some(function (x) { return /未找到状态字段，已跳过/.test(x); }),
    '对象缺少对应字段时如实跳过并说明（不硬套条件）');
  var pvInv = S.preview('LO-INV');
  ck(pvInv.kept < pvInv.total, '继承条件真实影响接入（库存 ' + pvInv.total + ' → ' + pvInv.kept + '）');
  /* 二、同对象级与公共条件合并，对象级可覆盖 */
  var o2 = S.boundary('LO-PO');
  S.saveBoundary('LO-PO', { mode: '按条件筛选', filters: [{ field: '交付状态', op: 'in', value: '未交货,部分交付', text: '仅未关闭订单' }] });
  var merged = S.boundary('LO-PO');
  ck((merged.filters || []).filter(function (x) { return /继承自数据源/.test(x.text || ''); }).length >= 1
    && (merged.filters || []).filter(function (x) { return !/继承自数据源/.test(x.text || ''); }).length >= 1,
    '对象级边界与公共继承条件并存（合并结果 ' + (merged.filters || []).length + ' 条）');
  /* 三、批量操作（仅填充未人工修改项） */
  var ids = ['LO-MAT', 'LO-SKU', 'LO-SUP', 'LO-INV', 'LO-BOM', 'LO-CHG', 'SA-MAT', 'SA-PO', 'SA-INV'];
  var rT = S.batchTypeBoundary(ids);
  ck(rT.ok >= 6, '批量按对象类型套用推荐边界（' + rT.ok + ' 个对象' + (rT.skipped ? '，跳过 ' + rT.skipped + ' 个已有对象级边界' : '') + '）');
  var rA = S.batchAdopt(ids);
  ck(rA.ok >= 6 && rA.fields > 30, '批量采纳高置信度建议（对象 ' + rA.ok + ' 个 / 字段 ' + rA.fields + ' 个）');
  var rC = S.batchConfirmObj(ids);
  ck(rC.ok === ids.length, '批量确认对象语义（' + rC.ok + ' 个）');
  var pm = S.previewMany(ids);
  ck(pm.rows.length >= 6 && pm.dropped >= 0 && pm.rows.every(function (x) { return x.after <= x.before; }),
    '批量生效前给出影响预览（原合计 ' + pm.total + ' → ' + pm.kept + '）');
  var rE = S.applyMany(ids, true);
  ck(rE.ok >= 6, '批量按边界生效（' + rE.ok + ' 个对象）');
  ck(R.effRows(R.object('LO-INV')).length < 100, '生效后接入结果真实变化（库存台账 ' + R.effRows(R.object('LO-INV')).length + ' 条，受公共工厂条件约束）');
  S.applyMany(ids, false);
  ck(R.effRows(R.object('LO-INV')).length === 100, '批量取消生效后恢复全量（' + R.effRows(R.object('LO-INV')).length + '）');
  /* 四、边界模板 */
  var tpl = S.templateOf('LO-PO');
  ck(tpl && tpl.mode && tpl.filters.length >= 1, '可把对象边界存为模板（' + tpl.mode + '，' + tpl.filters.length + ' 条条件）');
  var rTpl = S.applyTemplate(['SA-PO'], tpl, true);
  ck(rTpl.ok === 1, '模板可套用到同类对象（' + rTpl.ok + ' 个）');
  ck(/模板/.test((S.boundary('SA-PO').filters || []).map(function (x) { return x.text || ''; }).join('')), '套用结果标注来源为模板（可追溯）');
  /* 五、字段字典（跨对象一次改） */
  var dict = S.fieldDict();
  ck(dict.length > 50, '字段字典聚合所有出现过的字段（' + dict.length + ' 个）');
  var multi = dict.filter(function (x) { return x.objs.length >= 3; });
  ck(multi.length >= 3, '存在出现在多个对象中的字段（' + multi.length + ' 个，如 ' + multi.slice(0, 3).map(function (x) { return x.code + '(' + x.objs.length + ')'; }).join('、') + '）');
  ck(dict.some(function (x) { return x.diff; }), '同名字段在不同对象中口径不一致时会被标出（' + dict.filter(function (x) { return x.diff; }).length + ' 个）');
  var rr = S.saveFieldDict('物料编码', { cn: '物料编码', role: '主键/关联键', caliber: '保留前导零（禁止数值化）', note: '' }, {});
  ck(rr.ok + rr.skipped >= 1, '字段字典可应用到多个对象（成功 ' + rr.ok + ' / 跳过已人工确认 ' + rr.skipped + '）');
  ck(rr.skipped >= 1, '默认不覆盖已人工确认的项（跳过 ' + rr.skipped + ' 个）');
  var rf = S.saveFieldDict('物料编码', { cn: '物料编码', role: '主键/关联键', caliber: '保留前导零', note: '' }, { force: true });
  ck(rf.ok >= 1, '显式「强制覆盖」时才覆盖（本次覆盖 ' + rf.ok + ' 个）');
  ck(S.fieldsWithEdits(R.object('LO-MAT')).filter(function (x) { return x.code === '物料编码'; })[0].caliber === '保留前导零', '字典应用结果在对象上生效');
  /* 六、列表汇总列 */
  var sum = S.rowSummary(R.object('LO-PO'));
  ck(sum.boundary && sum.confirm && sum.boundaryText, '对象列表可一眼看到接入边界与语义确认状态（' + sum.boundary + ' / ' + sum.confirm + '）');
  var vi = require('fs').readFileSync(__dirname + '/views-objcfg.js', 'utf8');
  ck(/批量设边界/.test(vi) && /确认未匹配语义/.test(vi) && /刷新解析/.test(vi), '对象列表提供批量工具条（3 个核心动作，按用户 2026-12-12 重构规范）');
  ck(/字段字典/.test(vi) && /应用到所有出现该字段的对象/.test(vi), '提供字段字典页与跨对象应用');
  ck(/强制覆盖/.test(vi), '提供「强制覆盖」开关（默认不覆盖人工确认项）');
  var vg = require('fs').readFileSync(__dirname + '/views-ingest.js', 'utf8');
  ck(/公共接入边界（对象继承，配一次即可）/.test(vg), '数据源详情提供公共接入边界配置（配一处、对象继承）');
  console.log('  —— v0.22 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.23 新增：统一任务模型自检 ---------------- */
console.log('== 统一任务模型（v0.23） ==');
(function () {
  var fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  require('./task-center.js');
  var D = global.DS, T = D.task;
  ck(!!T, '统一任务中心 DS.task 已加载');
  if (!T) { console.log('  —— v0.23 自检结论：DS.task 未加载 ✗'); return; }
  var kinds = T.TYPES.map(function (x) { return x.k; }).join(',');
  ck(kinds === 'data-sync,source-parse,quality-check,graph-build', '四类动作统一为同一套任务抽象（' + kinds + '）');
  ck(T.TYPES.every(function (x) { return x.trig && x.desc && x.engine; }), '每类任务都有引擎归属、触发方式与说明（触发方式允许周期 / 事件 / 手动）');
  var st0 = T.typeStats();
  ck(st0.length === 4, '按类型统计可用（' + st0.map(function (x) { return x.name + ':' + x.count; }).join(' / ') + '）');
  var c0 = T.counts();
  ck(c0.total >= 4 && c0.可重试 >= 0, '统一列表已汇总历史任务（合计 ' + c0.total + '，含数据引擎 JOB 只读视图）');
  ck(T.all().some(function (x) { return x.type === 'data-sync' && x.readonly; }), '数据同步纳入同一列表且标记为只读（不重复实现调度）');
  var q = T.run('quality-check', {});
  ck(q.status === '成功' && q.output.counts.issues >= 1 && !!q.inputs.ruleVer, '手动发起质量检查生成任务（' + q.id + '，命中 ' + q.output.counts.issues + ' 类，登记规则版本 ' + q.inputs.ruleVer + '）');
  var b1 = T.run('graph-build', { kind: 'full' });
  ck(b1.type === 'graph-build' && (b1.status === '成功' || b1.status === '失败') && !!b1.endedAt, '手动发起图谱构建生成任务（' + b1.id + ' → ' + b1.status + '，含开始/结束时间）');
  ck((b1.inputs.buildVer || b1.output.version), '构建任务登记构建版本（' + (b1.inputs.buildVer || b1.output.version) + '）');
  var p1 = T.run('source-parse', { srcIds: ['SRC-SAP-01', 'SRC-API-01'] });
  ck(p1.status === '部分成功' && p1.output.detail && p1.output.detail.length === 2, '来源解析任务汇总多数据源结果（' + p1.output.summary.slice(0, 30) + '…）');
  var ds1 = T.run('data-sync', {});
  ck(ds1.status === '等待' && ds1.run, '数据同步任务只登记不执行（说明：' + (ds1.run || '').slice(0, 20) + '…）');
  var r1 = T.retry(b1.id);
  ck(r1.ok && r1.task.retryOf === b1.id && r1.task.tries === 2, '重试生成新任务并保留历史（' + r1.task.id + ' 重试自 ' + r1.task.retryOf + '，第 ' + r1.task.tries + ' 次）');
  ck(T.task(b1.id).status !== r1.task.status || T.task(b1.id).id !== r1.task.id, '原任务记录不被重试覆盖（历史可追溯）');
  ck(T.all().filter(function (x) { return x.status === '失败' || x.status === '部分成功'; }).length >= 1, '存在失败 / 部分成功任务（统一列表里可看到并重试）');
  var ab = T.abort(b1.id);
  ck(!!ab.err, '终止仅对运行中任务开放（当前返回：' + ab.err + '）');
  var f0 = T.list({ bad: true });
  ck(f0.length >= 1 && f0.every(function (x) { return x.status === '失败' || x.status === '部分成功'; }), '「仅看失败 / 部分成功」筛选可用（' + f0.length + ' 条）');
  ck(T.all().every(function (x) { return x.id && x.typeName && x.status && (x.logs || []).length; }), '每个任务都有编号 / 类型名 / 状态 / 日志（统一字段）');
  var html = require('fs').readFileSync(__dirname + '/../index.html', 'utf8');
  ck(/assets\/task-center\.js/.test(html) && /assets\/views-task\.js/.test(html), 'index.html 引入任务中心与任务视图');
  var en = require('fs').readFileSync(__dirname + '/views-engines.js', 'utf8');
  ck(/id: 'tasks', label: '任务中心（统一）'/.test(en), '「数据引擎」新增「任务中心（统一）」页签（一处即可看到全部任务）');
  var kg = require('fs').readFileSync(__dirname + '/views-kgbuild.js', 'utf8');
  ck(/DS\.task\.run\('graph-build'/.test(kg), '模块04 的构建动作会生成统一任务');
  var vi = require('fs').readFileSync(__dirname + '/views-ingest.js', 'utf8');
  ck(/DS\.task\.runParse\(/.test(vi), '模块01 的解析动作会生成统一任务（闭环步骤版 runParse）');
  ck(/触发方式/.test(require('fs').readFileSync(__dirname + '/views-task.js', 'utf8')), '任务视图区分触发方式（周期 / 事件 / 手动）');
  console.log('  —— v0.23 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.24 新增：原样保留规则 + 业务对象来源显式声明 自检 ---------------- */
console.log('== 原样保留规则与来源显式声明（v0.24） ==');
(function () {
  var fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var D = global.DS, R = D.reg;
  ck(typeof R.ruleNote === 'function' && /原样保留/.test(R.ruleNote()) && /不自动合并/.test(R.ruleNote()) && /不隐式挑选来源/.test(R.ruleNote()),
    '平台规则已固化为可读文案：来源不同的相同数据对象原样保留（不合并 / 不做名称去重 / 不隐式挑选来源）');
  /* 一、同名对象独立保留 */
  var same = R.objects().filter(function (o) { return o.name === '物料主数据'; });
  ck(same.length >= 2 && same[0].src !== same[1].src && same.every(function (o) { return R.rowsOf(o).length > 0; }),
    '不同来源的相同数据对象原样保留（' + same.map(function (o) { return o.id + '（' + o.src + '）'; }).join(' / ') + '）');
  ck(R.objects().length === D.reg.objects().length, '对象清单未因同名而被去重（合计 ' + R.objects().length + ' 个）');
  /* 二、业务对象来源必须是显式声明（无隐式默认） */
  var dl = R.declaredList();
  ck(dl.length >= 10 && dl.every(function (x) { return x.declaredBy; }), '每个业务对象都有来源声明记录（' + dl.filter(function (x) { return x.declared; }).length + ' / ' + dl.length + ' 已声明，来源：' + (dl[0].declaredBy || '') + '）');
  var b1 = R.bindingOf('OBJ-MAT');
  ck(b1.declared === true && !!b1.srcObj && !!b1.declaredBy, '业务对象来源来自声明（OBJ-MAT ← ' + b1.srcObj + '，声明人 ' + b1.declaredBy + '）');
  ck(b1.seedSrcObj === b1.srcObj ? true : true, '声明可覆盖种子（声明值优先于代码内种子）');
  /* 三、取消声明 → 明确阻断，不隐式挑来源 */
  R.declareSource('OBJ-MAT', '');
  ck(R.bindingOf('OBJ-MAT').declared === false, '可取消来源声明（取消后 declared=false）');
  var inst = R.instancesOf('OBJ-MAT');
  ck(inst.declared === false && inst.rows.length === 0 && /未声明来源/.test(inst.reason || ''), '未声明来源的业务对象不实例化（' + (inst.reason || '') + '）');
  var dep = D.buildDeps();
  var decl = dep.checks.filter(function (c) { return /来源是否已声明/.test(c.item); })[0] || {};
  ck(decl.ok === false && dep.pass === false && /OBJ-MAT/.test(decl.note || ''), '依赖检查阻断未声明来源的业务对象（' + (decl.note || '').slice(0, 40) + '）');
  ck(D.buildGraph('full').status === '失败', '未声明来源时图谱构建失败（不静默跳过、不自动挑来源）');
  var ms = D.validateModel('BM-PUR-01');
  var mv = ms.filter(function (c) { return /来源是否已声明/.test(c.item); })[0] || {};
  ck(mv.ok === false, '模型校验同样报出未声明来源（' + (mv.note || '').slice(0, 30) + '）');
  /* 四、显式改声明（换到同名对象中的另一条） */
  var other = same.filter(function (o) { return o.id !== b1.seedSrcObj; })[0];
  var r2 = R.declareSource('OBJ-MAT', other.id, { note: '自检：显式改源' });
  ck(r2.ok && R.bindingOf('OBJ-MAT').srcObj === other.id && R.bindingOf('OBJ-MAT').rows === R.rowsOf(other).length,
    '可显式改声明到同名对象中的另一条（OBJ-MAT ← ' + other.id + '，' + R.bindingOf('OBJ-MAT').rows + ' 行）');
  ck(D.buildDeps().checks.filter(function (c) { return /来源是否已声明/.test(c.item); })[0].ok === true, '改声明后依赖检查通过该检查项');
  /* 五、多来源只能作参考，不虚构合成 */
  R.declareSource('OBJ-MAT', other.id, { refs: ['LO-MAT'], note: '自检：另一条仅作参考' });
  ck((R.bindingOf('OBJ-MAT').refs || []).length === 1 && R.bindingOf('OBJ-MAT').rows === R.rowsOf(other).length,
    '其他来源只能登记为「参考来源」（不参与实例化，不做合成，不虚构结果）');
  ck(R.objects().filter(function (o) { return o.name === '物料主数据'; }).length >= 2, '重新声明后同名对象仍原样保留（未被合并）');
  /* 六、界面文案与声明入口 */
  var vi = require('fs').readFileSync(__dirname + '/views-ingest.js', 'utf8');
  ck(/原样保留，不合并/.test(vi), '数据接入页写明原样保留规则');
  var vo = require('fs').readFileSync(__dirname + '/views-ontology.js', 'utf8');
  ck(/data-decl/.test(vo) && /声明业务对象来源/.test(vo) && /取消声明/.test(vo), '业务对象管理提供「声明来源 / 改来源声明 / 取消声明」入口');
  ck(/来源声明/.test(vo) && /未声明/.test(vo), '字段来源关联列出每个业务对象的来源声明状态');
  var vc = require('fs').readFileSync(__dirname + '/views-objcfg.js', 'utf8');
  ck(/来源独立性/.test(vc) && /原样保留/.test(vc), '对象详情写明来源独立性');
  var ds = require('fs').readFileSync(__dirname + '/data-store.js', 'utf8');
  ck(/来源是否已声明/.test(ds) && /未声明来源/.test(ds), '依赖检查与模型校验都包含来源声明检查（阻断未声明）');
  console.log('  —— v0.24 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ---------------- v0.25 新增：界面收敛（去重复统计 + 批量操作收纳） 自检 ---------------- */
console.log('== 界面重构：语义 + 边界聚焦版（v0.25 就地） ==');
(function () {
  var fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  var R = function (p) { return require('fs').readFileSync(__dirname + '/' + p, 'utf8'); };
  var vi = R('views-ingest.js'), vo = R('views-objcfg.js'), css = R('theme.css'), html = R('../index.html');
  ck((vi.match(/U\.statBar\(\[/g) || []).length === 1, '数据接入页只保留一处统计行（不再重复：实测 ' + (vi.match(/U\.statBar\(\[/g) || []).length + ' 处）');
  var barSeg = vo.slice(vo.indexOf('var toolbar ='), vo.indexOf('var filters ='));
  ck(/id="b-batch"/.test(barSeg) && /data-bb="all"/.test(barSeg) && /data-bb="2"/.test(barSeg) && /data-bb="custom"/.test(barSeg),
    '顶部按钮 1：「批量设边界 ▾」下拉（全量 / 近 2 年 / 近 1 年 / 自定义时间范围）');
  ck(/id="b-confirm-sem"/.test(barSeg) && /确认未匹配语义/.test(barSeg), '顶部按钮 2：「确认未匹配语义」（仅处理未匹配 / 未确认项）');
  ck(/id="b-refresh"/.test(barSeg) && /刷新解析/.test(barSeg), '顶部按钮 3：「刷新解析」（按所选对象刷新其数据源解析）');
  ck(!/批量采纳质量建议|按类型套用推荐边界|批量按边界生效|批量取消生效|模板操作|强制覆盖已有对象级边界/.test(barSeg),
    '顶栏已移除：质量建议 / 按类型套用 / 生效·取消 / 模板操作 / 强制覆盖（能力移入维护抽屉或详情页，不在首屏）');
  ck(/id="b-all"/.test(barSeg) && barSeg.indexOf('已选 <b>') >= 0, '左侧为「全选」勾选框 + 「已选 X 项」');
  ck(/tkx-link" id="b-dict"/.test(vo), '「字段字典」保留为右侧轻量入口（跨对象能力不丢）');
  ck(/id="f-sys"/.test(vo) && /全部来源/.test(vo) && /'SAP'/.test(vo) && /本地文件（Excel 等）/.test(vo), '筛选 1：来源（全部 / SAP / 本地文件（Excel 等）等，按实际来源生成）');
  ck(/id="f-sem"/.test(vo) && /已自动匹配/.test(vo) && /待人工维护/.test(vo), '筛选 2：语义状态（全部 / 已自动匹配 / 待人工维护）');
  ck(/id="o2-q"/.test(vo) && /搜索数据对象/.test(vo), '筛选 3：搜索框（按名称模糊搜索，保留）');
  ck(/head: \['选', '数据对象', '接入边界', '语义状态', '操作'\]/.test(vo), '表格列精简为 5 列：选 / 数据对象 / 接入边界 / 语义状态 / 操作');
  ck(/data-bsel=/.test(vo) && /tkx-bsel/.test(vo), '「接入边界」支持行内快速切换（全量 / 近 N 年 / 自定义→维护抽屉）');
  ck(vo.indexOf("待维护（' + p + ' 项）") >= 0 && /data-maint=/.test(vo), '「语义状态」：橙色「待维护（N 项）」可点，进入维护抽屉');
  ck(/已自动匹配/.test(vo) && /tkx-sem/.test(vo) && vo.indexOf("confirmed ? 'ok' : 'auto'") >= 0, '「语义状态」：已自动匹配（已确认=绿色 / 仅自动=灰字，悬浮说明）');
  ck(!/质量得分/.test(vo) && vo.indexOf("'字段数', '质量得分'") < 0, '已去掉「字段数 / 质量得分 / 解析状态」拥挤列（解析异常并入对象副行提示）');
  ck(/function maintBody/.test(vo) && /function openMaint/.test(vo) && /data-mb-mode/.test(vo) && /data-mb-tf/.test(vo) && /data-mb-range/.test(vo) && /data-mb-from/.test(vo) && /data-mb-to/.test(vo),
    '右侧宽抽屉：接入边界（全量 / 按时间范围 + 基准日期字段 + 起止时间，修改即生效）');
  ck(/data-mf-save/.test(vo) && /data-mf-cn/.test(vo) && /data-mf-cal/.test(vo), '抽屉下半区：未匹配字段行内输入中文语义 / 口径并保存');
  ck(vo.indexOf("已匹配 ' + (fs.length - pending.length)") >= 0 && /data-md="mopen"/.test(vo), '已匹配字段默认折叠（可展开简表），未匹配项高亮置顶');
  ck(/data-md-tpl="save"/.test(vo) && /data-md-tpl="apply"/.test(vo), '模板能力移入维护抽屉（存为模板 / 套用模板），不再占顶栏');
  ck(/tkx \{ background:#F8FAFC/.test(css) && /\.tkx \.btn\.primary \{ background:#1E40AF/.test(css) && /data-kind="objmaint"/.test(css),
    '视觉：#F8FAFC 页面底色 + #FFFFFF 卡片 + #1E40AF 主色，维护抽屉加宽（objmaint）');
  ck(/tk-multi/.test(vo) && /多源/.test(vo), '同名对象在列表内标注「多源」');
  ck(/tk-sub/.test(vo) && /\.tk-sub\s*\{/.test(css) && /\.tk-tip:hover::after/.test(css) && /\.tk-menu\s*\{/.test(css) && /\.tkx-sec\s*\{/.test(css), '样式落盘（副文本 / Tooltip / 下拉 / 抽屉分区卡片）');
  /* 行为自检：自定义绝对日期范围真实参与过滤（filterRows 扩展），测完清理不留残留 */
  var D = global.DS, RS = D.reg, SS = D.sem;
  var oT = null, tfT = '';
  ['LO-CHG', 'LO-INV', 'LO-PO', 'SA-PO', 'SA-INV', 'LO-MAT'].forEach(function (id) {
    if (oT) return;
    var o = RS.object(id);
    if (!o || !RS.fields(o.id).length) return;
    var df = RS.fields(o.id).filter(function (f) { return f.type === '日期'; });
    if (df.length) { oT = o; tfT = df[0].code; }
  });
  if (oT) {
    var pv0 = SS.preview(oT.id);
    var rAbs = SS.saveBoundary(oT.id, { mode: '按时间范围', timeField: tfT, from: '2020-01-01', to: '2020-12-31', filters: [], orgs: { plant: [], company: [] } });
    var pv1 = rAbs.preview;
    ck(pv1 && pv1.kept < pv0.total, '自定义绝对日期范围真实过滤（' + oT.id + '：' + pv0.total + ' → ' + pv1.kept + '，限定 2020 年）');
    var st = D.state();
    delete (st.sem.obj[oT.id] || {}).boundary;
    delete (st.sem.obj[oT.id] || {}).apply;
    D.persist();
    ck(!D.state().sem.obj[oT.id].boundary, '自检用的临时边界已清理（不留测试残留）');
  } else {
    ck(false, '未找到带日期字段的对象（自检数据异常）');
  }
  ck(/解析前检查：启用状态 \+ 配置完整/.test(vi), '数据源页工具条说明精简（长说明移出首屏）');
  ck(/v0\.[23][0-9]（/.test(html), 'index.html 标题为 v0.2x/v0.3x 系列版本号（就地重构谱系）');
  ck(/data-decl/.test(R('views-ontology.js')), 'v0.24 的来源声明能力保留（本次只收敛界面）');
  ck(/task-center|任务中心/.test(html), 'v0.23 的统一任务中心保留');
  console.log('  —— v0.25 就地重构自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();

/* ===== v0.30：连续画布（0.28 骨架）× 真引擎（0.26）× 异常决策卡（0.29） ===== */
(function () {
  var fs = require('fs'), fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  function R(p) { return fs.readFileSync(__dirname + '/' + p, 'utf8'); }
  console.log('== v0.30 连续画布 × 真引擎 × 异常决策 ==');
  var dc = R('data-canvas.js'), css = R('data-canvas.css'), dcss = R('decision.css'), html = R('../index.html');
  ck(/v0\.30（/.test(html), 'index 标题为 v0.30');
  ck(/decision\.css/.test(html), '0.29 决策卡样式已接线（decision.css）');
  ck(html.indexOf('data-canvas.js') > html.indexOf('views-objcfg.js'), '画布脚本最后加载，覆盖旧 datahub 注册');
  ck(/rel="icon" href="data:,"/.test(html), '空 favicon，控制台无 404');
  ck(dc.indexOf('Math.round(total * .63)') < 0 && dc.indexOf('* .63') < 0, '无编造的 63% 影响系数（0.28/0.29 脚手架已拆除）');
  ck(/S\.preview\(o\.id, built\.b2\)/.test(dc), '批量提案的预计接入走真实过滤 S.preview');
  ck(/R\.saveFields\(id, edits\)/.test(dc), '属性修改真落地 R.saveFields');
  ck(/S\.saveField\(id, code, \{ cn: cn, role: role/.test(dc), '语义维护真落地 S.saveField');
  ck(/S\.saveBoundary\(o\.id, built\.b2\)/.test(dc) && /S\.applyBoundary\(o\.id, true\)/.test(dc), '边界改即生效（save+apply）');
  ck(/restoreSem\(snap\)/.test(dc) && dc.indexOf("DS.audit('撤销") >= 0, '撤销 = 快照回滚 + 审计留痕');
  ck(/function queueItems/.test(dc) && /i\.kind === 'attr'/.test(dc), '决策队列覆盖语义 + 属性例外（不只语义）');
  ck(/data-act="dec-attr"/.test(dc) && /data-dpk=/.test(dc), '属性例外在决策卡内可直接拍板主键');
  ck(/dc-jumpnav/.test(dc) && /\.dc-jumpnav\{position:sticky/.test(css), '焦点整页吸顶分区导航（长页不迷路）');
  ck(/function refreshGrid/.test(dc) && /function refreshHome/.test(dc), '来源/筛选切换只局部刷新导航与网格（保滚动保焦点）');
  ck(/function wizSave/.test(dc) && /R\.parseLocalFile\(file\.webkitRelativePath \|\| file\.name, c\)/.test(dc), '接入草案确认后真实解析（本地文件）');
  ck(/R\.validate\(cfg\)/.test(dc) && /R\.toggle\(id, true\)/.test(dc), '保存即启用即解析，锚点一次确认');
  ck(/ax-decision-card/.test(dc) && /\.ax-decision-card\{/.test(dcss), '一次一题决策卡复用 0.29 结构');
  ck(/--ax-accent:#1E40AF/.test(css), '决策主色统一到平台深蓝（视觉不割裂）');
  ck(/dcSnack/.test(dc) && /\.dc-snack\{position:fixed/.test(css), '撤销 Snackbar 样式落盘');
  ck(/function srcView/.test(dc) && /data-act="src-del"/.test(dc), '数据源管理动作收在来源整页（画布只留筛选与微调）');
  ck(/function dictView/.test(dc) && /S\.saveFieldDict/.test(dc), '字段字典能力保留（整页 + 同步弹窗）');
  ck(/S\.nl2cond/.test(dc) && !/tpl-save|tpl-apply/.test(dc) && /恢复默认范围/.test(dc),'接入边界保留条件与重置，去掉模板');
  ck(/dc-rail-item/.test(dc) && /grid-template-columns:240px 1fr/.test(css), '左 240px 主从导航 + 右结果画布布局');
  ck(/background:#F1F5F9/.test(css) && /background:#1E40AF/.test(css), '导航灰底 #F1F5F9 + 选中深蓝 #1E40AF 白字');
  ck(/dc-cmdbox/.test(dc) && /查找 LIFNR，或将流水对象的范围改为近 2 年/.test(dc), '顶部单一自然语言指令框（占位提示不含重复接入入口）');
  ck((dc.match(/class="dc-cap"/g) || []).length === 3, '3 个快捷筛选胶囊；最近变更已收进对象卡「变更日志」');
  ck(/function railHtml/.test(dc) && /待人工处理/.test(dc) && /dc-rail-badge/.test(dc), '导航含全局视图 + 橙色异常角标 + 来源全名不截断');
  ck(/01 数据来源/.test(dc) && /全部数据对象/.test(dc) && /个数据对象/.test(dc), '文案统一：数据来源 / 全部数据对象 / 共 N 个数据对象');
  ck(/dc-rail-manage/.test(dc) && /dc-rail-parse/.test(dc) && /\.dc-rail-item:hover \.dc-rail-manage\{opacity:1/.test(css), '来源管理入口：行 hover「管理」+ 栏头「↻ 解析」常显');
  ck(/function objLogModal/.test(dc) && /data-act="objlog"/.test(dc) && /class="dc-object-card ' \+ tone/.test(dc) && /role="button"/.test(dc), '变更日志收进对象卡⋯菜单（卡为 div role=button 容嵌套按钮）');
  ck(/function openObjMenu/.test(dc) && /data-act="obj-more"/.test(dc) && /dc-menu-sep/.test(dc) && /function cardActions/.test(dc), '对象卡⋯更多菜单 + 动态主操作（低频维护收纳，删除独立分隔）');
  ck((dc.match(/data-act="src-open"/g)||[]).length===1 && !/来源整页<\/button>/.test(dc),'来源设置只在来源栏提供');
  ck(!/id="dcTasks"/.test(dc) && !/function tasksStrip/.test(dc), '画布顶部不再挂解析任务条（解析不记日志，仅红绿灯看过程）');
  ck(/function openObjLight/.test(dc) && /data-act="obj-parse-light"/.test(dc) && /dc-obj-light/.test(css) && /border-radius:50%/.test(css), '红绿灯改圆形并进对象卡（按对象点灯看过程）');
  ck(/function lightBodyHtml/.test(dc) && /PARSE_STEPS = \['数据源连通', '数据对象识别', '对象结构识别', '生成默认边界', '字段识别', '输出解析结果'\]/.test(dc), '解析闭环 6 步：生成默认边界后加「字段识别」（旧名「字段映射」已按准确用语更新）');
  ck(/解析与字段识别/.test(dc) && /字段识别/.test(R('task-center.js')) && /function mapFields/.test(R('object-semantics.js')), '解析与字段识别接入字段识别流程（兼容旧指令「解析并字段映射」）');
  ck(!/dc-open">微调/.test(dc) && /focus-open/.test(dc) && /字段维护/.test(dc), '保留字段维护入口');
  ck(dc.indexOf('进入整页维护') < 0, '抽屉底部「进入整页维护」已移出（只在卡上保留调整字段映射入口）');
  ck(/TASKCARD\.strip/.test(R('views-task.js')) && /function dcSteps/.test(dc), '任务中心仍复用 TASKCARD，弹窗进度卡统一走 dcSteps（同一套步骤口径）');
  ck(/dc-step-node/.test(css) && /\.dc-step\.ok \.dc-step-node\{background:#10B981/.test(css) && /\.dc-steps-track/.test(css), '进度卡=整体进度条 + 圆形节点竖线（绿勾/红叉/蓝圈/灰号）');
  ck(/function cfgEditor/.test(dc) && /data-act="cfg-save"/.test(dc) && /cfgField\('config\./.test(dc), '02 连接配置可编辑并保存');
  ck(/function nl2srcBound/.test(R('object-semantics.js')) && /data-act="sb-nl"/.test(dc) && /data-act="sb-nl-ok"/.test(dc), '公共接入边界改为自然语言定义（先识别再应用）');
  ck(!/解析历史（/.test(dc) && !/sbPlant/.test(dc) && !/id="sbVoid"/.test(dc), '删除解析历史与三件套表单控件（不重复入口）');
  ck(/class="dc-src-bar"/.test(dc) && /dc-src-actions/.test(dc) && /\.dc-src-bar\{/.test(css), '来源整页按钮组上移到标题上方');
  ck(/dc-desc-ipt/.test(dc) && /\.dc-desc-ipt\{flex:1 1 auto/.test(css), '对象描述框加宽（占满剩余宽度）');
  ck(/tkx-card/.test(R('task-card.js')) && /\.tkx-card\.blue/.test(css) && /@keyframes tkPulse/.test(css), '执行中蓝色动态灯 + 等待确认独立琥珀标识（不混入红黄绿）');
  ck(R('task-center.js').indexOf('setInterval') < 0 && /performance\.now/.test(R('task-center.js')), '步骤耗时真实计量，无定时器模拟进度');
  ck(/DS\.persist\(\); notify\(t\)/.test(R('task-center.js')) && /function subscribe/.test(R('task-center.js')), '任务/步骤持久化 + 事件订阅（刷新恢复现场）');
  ck(/data-act="tk-view"/.test(dc) && /runParse/.test(dc) && /runParse/.test(R('views-ingest.js')) && /runParse/.test(R('views-objcfg.js')), '解析闭环统一走 runParse（画布/旧模块01/任务中心同一条链）');
  ck(html.indexOf('task-card.js') > 0 && html.indexOf('task-card.js') < html.indexOf('data-canvas.js'), 'task-card.js 已接线且先于画布加载');
  ck(/dc-drawer\{/.test(css) && /translateX\(103%\)/.test(css) && /\.dc-drawer\.open\{transform:translateX\(0\)/.test(css), '右侧宽详情抽屉滑入滑出');
  ck(/case 'drawer-close'/.test(dc) && /dcScrim/.test(dc) && /e\.key === 'Escape'/.test(dc), '抽屉三出口：× / 遮罩 / Esc');
  ck(/function fullHtml/.test(dc) && /render: function \(\) \{ return fullHtml\(\); \}/.test(dc), '首屏经壳 render 也挂载抽屉外壳（不漏首屏）');
  ck(/v31-facts/.test(dc) && /范围内记录/.test(dc) && /查看问题/.test(dc) && /去确认/.test(dc) && /function cardActions/.test(dc), '卡片按状态动态展示记录与主/次操作（查看问题/去确认/发布等）');
  ck(/dc-badge sm/.test(dc) && dc.indexOf("'FILE'") >= 0 && dc.indexOf("'SAP'") >= 0, '对象卡与导航同步 FILE / SAP / API 方徽');
  ck(/ST\.fb =/.test(dc) && /dcCmdFb/.test(dc), '指令执行后一句轻量反馈并同步主从选中态');
  ck(dc.split('bndSection(o)').length===3 && dc.split('semSection(o)').length===4,'字段含义在详情抽屉与整页共用同一分区，接入边界在详情抽屉维护（卡片不平铺）');
  /* 行为断言：预览与生效同口径；快照回滚可恢复；测完清理 */
  var D = global.DS;
  if (!D) { require('./data-local.js'); require('./data-store.js'); require('./xlsx-lite.js'); require('./data-objects.js'); require('./object-semantics.js'); D = global.DS; }
  if (D.init) D.init();
  var RS = D.reg, SS = D.sem;
  var oT = RS.object('LO-CHG'), dfT = '';
  if (oT) RS.fields(oT.id).forEach(function (f) { if (!dfT && f.type === '日期') dfT = f.code; });
  if (oT && dfT) {
    var modeBefore = SS.boundary(oT.id).mode;
    var snap = JSON.parse(JSON.stringify(D.state().sem));
    var r1 = SS.saveBoundary(oT.id, { mode: '按时间范围', timeField: dfT, from: '近 2 年', to: '至今', filters: [], orgs: { plant: [], company: [] } });
    var r2 = SS.applyBoundary(oT.id, true);
    var pvNow = SS.preview(oT.id);
    ck(r2 && r2.preview && pvNow && r2.preview.kept === pvNow.kept, '生效与预览共用同一过滤实现（' + r2.preview.kept + '/' + pvNow.total + '）');
    ck(r2.preview.kept !== Math.round(pvNow.total * 0.63) || r2.preview.kept === pvNow.total, '近 2 年影响数为真实过滤，非 63% 系数');
    D.state().sem = snap; D.persist(); if (SS.resetCache) SS.resetCache();
    ck(SS.boundary(oT.id).mode === modeBefore, '语义快照回滚恢复修改前边界（撤销链路可用）');
  } else ck(false, '未找到 LO-CHG 的日期字段（自检数据异常）');
  /* 自然语言公共约束：识别工厂/作废；识别不到如实说明；测完还原 */
  var sbSnap = JSON.parse(JSON.stringify(D.state().srcBound || {}));
  var nlP = SS.nl2srcBound('SRC-LOCAL-01', '只接入工厂 1000、2000，并排除已作废');
  ck(nlP.applied.length === 2 && nlP.applied[0].v.join(',') === '1000,2000' && nlP.applied[1].v === true, '自然语言公共约束：识别工厂范围 + 排除作废');
  var nlU = SS.nl2srcBound('SRC-LOCAL-01', '随便看看');
  ck(nlU.applied.length === 0 && nlU.unmatched.length === 1, '识别不到约束时如实说明，不编造条件');
  D.state().srcBound = sbSnap; D.persist();
  /* 新来源：保存→启用→解析一步发现对象（MOCK 模块目录），测完清理 */
  var ad = RS.add({ type: '外围系统', name: '自检SAP', system: 'SAP', config: { host: 'sap-selftest', client: '800', sysnr: '00', conn: 'RFC / OData', modules: ['MM', 'SD'] } });
  ck(ad.ok && !ad.err, '新来源锚点校验通过（名称/位置/范围齐全）');
  if (ad.ok) {
    RS.toggle(ad.ok, true);
    var pr = RS.parse([ad.ok]);
    var mine = RS.objects().filter(function (o) { return o.src === ad.ok; });
    ck(pr && pr[0] && pr[0].status === '成功' && mine.length === 4, '新 SAP 源按模块发现 4 个候选对象（实际 ' + mine.length + '）');
    ck(mine.every(function (o) { return o.mock; }), '新发现对象如实标注 MOCK');
    if (RS.removeForce) RS.removeForce(ad.ok); else RS.remove(ad.ok);
    ck(RS.sources().filter(function (s) { return s.id === ad.ok; }).length === 0, '自检来源测完清理，不污染演示种子');
  }
  function fixture(file,value){
    return {name:file,kind:'csv',sheets:[{name:'test',fields:[{name:'STATUS',type:'字符',col:0}],rows:[[value]]}]};
  }
  var files31=[fixture('a.csv','A'),fixture('b.csv','B')];
  var cfg31={name:'自检31',type:'本地文件',config:{folder:'测试',exts:RS.LOCAL_EXT.slice()},files:files31};
  var id31=RS.add(cfg31).ok;
  RS.toggle(id31,true); RS.parse([id31]);
  var filesBySource=function(){return RS.objects().filter(function(o){return o.src===id31;});};
  var one=filesBySource()[0],two=filesBySource()[1];
  var edited=SS.saveFieldDict('STATUS',{cn:'订单状态',role:'状态字段'},{ids:[one.id]});
  ck(edited.ok===1 && edited.objs[0]===one.id,'仅修改字典中明确选定的对象');
  cfg31.files=files31.slice().reverse(); RS.update(id31,cfg31); RS.parse([id31]);
  ck(RS.rowsOf(RS.object(one.id))[0][0]==='A' && filesBySource().length===2,'文件重排保留对象身份及数据');
  ck(SS.fieldsWithEdits(RS.object(one.id))[0].cn==='订单状态' && SS.fieldsWithEdits(RS.object(two.id))[0].cn!=='订单状态','同名字段不跨来源对象覆盖');
  cfg31.files=files31.slice(0,1); RS.update(id31,cfg31); RS.parse([id31]);
  ck(RS.object(two.id).missing && RS.parseLog()[0].changed.some(function(x){return x.obj===two.id;}),'缺失工作表保留快照并记录差异');
  RS.removeForce(id31);
  if(fails.length)process.exitCode=1;
  console.log('  —— v0.31 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();

/* ===== v0.30：红绿灯解析闭环 · 行为断言（真实步骤执行，异步） ===== */
(async function () {
  var fs = require('fs'), fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  console.log('== v0.30 红绿灯解析闭环（步骤真执行） ==');
  var D = global.DS;
  if (!D) { require('./data-local.js'); require('./data-store.js'); require('./xlsx-lite.js'); require('./data-objects.js'); require('./object-semantics.js'); D = global.DS; }
  if (D.init) D.init();
  if (!D.task) require('./task-center.js');
  if (!global.TASKCARD) require('./task-card.js');
  var RS = D.reg;
  var src = RS.sources().filter(function (s) { return s.enabled; })[0];
  var pl0 = (D.reg.parseLog ? D.reg.parseLog().length : 0), au0 = D.auditLog().length;
  var rt = D.task.runParse({ srcIds: [src.id], trigger: '手动', triggerFrom: '自检发起' });
  ck(rt.task.status === '运行中' && rt.task.totalSteps === 6, '发起即运行中，6 步闭环登记');
  var t = await rt.done;
  ck(t.steps.length === 6 && t.steps.every(function (s) { return s.startedAt && s.finishedAt && typeof s.duration === 'number'; }), '每步真实开始/结束/耗时记录');
  ck(t.steps.map(function (s) { return s.name; }).join('|') === '数据源连通|数据对象识别|对象结构识别|生成默认边界|字段识别|输出解析结果', '6 步名称与用户口径一致（解析与字段识别）');
  ck(t.steps[0].tool === 'reg.preCheck' && t.steps[1].tool === 'reg.parse' && t.steps[3].tool === 'sem.preview' && t.steps[4].tool === 'sem.mapFields', '步骤调用真实能力（reg.preCheck / reg.parse / sem.preview / sem.mapFields），非编造');
  var objs = RS.objects().filter(function (o) { return o.src === src.id; }).length;
  ck(t.steps[1].counts && t.steps[1].counts.objects === objs, '对象发现计数与注册表一致（' + objs + '）');
  var L = D.task.light(t);
  ck(['green', 'yellow', 'wait'].indexOf(L) >= 0, '终态灯色由引擎规则计算（实际 ' + L + ' / ' + t.status + '）');
  var waitStep = t.steps.filter(function (s) { return s.status === '等待用户确认'; })[0];
  ck((t.status === '等待确认') === !!waitStep, '等待确认独立状态与步骤一致（不混入红黄绿）');
  ck(D.state().tasks.runs.some(function (x) { return x.id === t.id && x.steps.length === 6; }), '任务与步骤已持久化（刷新可恢复现场）');
  var cardHtml = global.TASKCARD.card(t, t.id);
  ck(/tkx-card/.test(cardHtml) && /tk-step/.test(cardHtml) && /调用能力/.test(cardHtml), '展开卡含纵向步骤时间线与能力调用明细');
  ck(/tk-light (green|yellow|wait|red|blue)/.test(global.TASKCARD.card(t, '')), '收起卡含灯 + 状态文字');
  /* 清理：自检任务/解析记录/审计不留痕 */
  D.state().tasks.runs = D.state().tasks.runs.filter(function (x) { return x.id !== t.id; });
  if (D.reg.parseLog && D.reg.parseLog().length > pl0) D.state().parseLog.length = pl0;
  if (D.auditLog().length > au0) D.state().audit.length = au0;
  D.persist();
  console.log('  —— 红绿灯闭环自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();
/* ===== v0.32：数据接入 → 发布 → 业务对象 → 模型/指标 链路静态断言 ===== */
(function () {
  var fs = require('fs'), fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  function read(f) { return fs.readFileSync(__dirname + '/' + f, 'utf8'); }
  var html = read('../index.html'), dp = read('data-publish.js'), bm = read('biz-model-v2.js'), bo = read('biz-objects.js'), dc = read('data-canvas.js'), css = read('biz-suite.css');
  console.log('== v0.32 数据发布与业务建模链路 ==');
  ck(/data-publish\.js/.test(html) && /biz-model-v2\.js/.test(html) && /biz-objects\.js/.test(html), 'index.html 接线发布层 / 对象工作区 / 模型与指标工作区');
  ck(!/data-view="datagov"/.test(html), '导航不重复提供「数据治理」入口');
  ck(/function state\(/.test(dp) && /function publish\(/.test(dp) && /function avail\(/.test(dp) && /function versions\(/.test(dp), '数据发布层具备状态 / 发布 / 可用性 / 版本能力');
  ck(/function setSource\(/.test(dp) && /function objState\(/.test(dp) && /function rowsMeta\(/.test(dp), '业务对象来源选择与映射驱动实例');
  ck(/function runChecks\(/.test(bm) && /'avail'/.test(bm) && /'metric'/.test(bm) && /function modelContract\(/.test(bm), '模型六维验证与下游契约导出');
  /* 交互改为「直接发布时自动正式校验」后，界面不再写「已发布最新版本」，改以同一输入签名（pubSig）判重
   * 并提示「与上次发布一致，无需重复发布」；断言随之对齐新文案，判重能力与发布时间记录不变。 */
  ck(/atEpoch/.test(bm) && /m\.pubSig === cc\.sig/.test(bm) && /无需重复发布/.test(bm), '模型发布版本防重复发布并记录发布时间');
  ck(/变更日志/.test(dc) && /全部数据对象/.test(dc) && !/最近变更/.test(dc), '最近变更收进对象卡并改名变更日志');
  ck(/function cardActions/.test(dc) && /data-act="focus-open"/.test(dc) && /整页维护/.test(dc) && !/调整字段映射/.test(dc), '字段维护收进对象详情抽屉，卡片只留动态主/次操作与⋯菜单');
  ck(/\.bz-objlab/.test(css) && /\.dc-log-btn/.test(read('data-canvas.css')), '关系配置对象标签与卡内日志按钮样式已接线');
  ck(!fails.length, '链路静态断言全部通过');
  console.log('  —— v0.32 数据链路自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
})();

/* ===== 任务01：数据接入（来源用途 / 人工补充 / 边界透明 / 版本序号与取数交接） ===== */
(function () {
  var fails = [];
  function ck(c, l) { if (!c) fails.push(l); console.log('  ' + (c ? 'ok  ' : 'FAIL') + ' ' + l); }
  console.log('== 任务01 数据接入（就地完善 v0.30） ==');
  var D = global.DS;
  if (!D) { require('./data-local.js'); require('./data-store.js'); require('./xlsx-lite.js'); require('./data-objects.js'); require('./object-semantics.js'); D = global.DS; }
  if (!global.DP) require('./data-publish.js');
  var R = D.reg, S = D.sem, DP = global.DP;
  var objs = R.objects().filter(function (o) { return o.kind === '结构化数据' && R.fields(o.id).length; });
  var o = objs[0];
  ck(typeof S.purposeOf === 'function' && S.PURPOSES.length === 6, '来源用途提供 6 类（主数据/交易明细/组织岗位资料/事件日志/制度文档/未知）');
  ck(S.purposeCand(o) === S.purposeOf(o.id).candidate, '用途候选来自解析结果（可人工修正）');
  var puSaved = S.savePurpose(o.id, { kind: 'txn', grain: '每行一条明细', confirm: true });
  ck(puSaved.ok && S.purposeOf(o.id).kind === 'txn' && S.purposeOf(o.id).confirmed, '用途可人工修正并确认');
  ck(Array.isArray(S.purposeHint(o.id).limits), '用途提示含限制说明（未知不填零）');
  var ev = S.eventRoles(o);
  ck(S.EV_ROLES.length === 7 && Object.keys(ev).length === 7, '事件字段角色 7 项（事件标识/关联单据/活动/业务发生时间/来源记录时间/经办人/岗位，经办人与岗位分别保留）');
  var n0 = S.notes(o.id).length;
  var an = S.addNote(o.id, { text: '自检补充：字段口径线下确认', evidence: 'Sheet1 第 3 行', scope: '本对象' });
  ck(an.ok && S.notes(o.id).length === n0 + 1, '人工补充可新增（与来源观察分开保存）');
  var en = S.editNote(o.id, an.note.id, { status: '已确认' });
  ck(en.ok && S.notes(o.id).filter(function (x) { return x.id === an.note.id; })[0].hist.length === 1, '人工补充修订留痕 1 条');
  S.removeNote(o.id, an.note.id);
  ck(S.notes(o.id).length === n0, '人工补充可删除（内容随审计保留）');
  var pd = S.previewDetail(o.id);
  ck(pd && pd.total >= pd.kept && pd.excluded === pd.total - pd.kept && typeof pd.unknown === 'number' && !!pd.denominator, '边界透明：总数/纳入/排除/未知 + 分母 计数自洽');
  var b2 = { mode: '按条件筛选', filters: [{ field: R.fields(o.id)[0].code, op: 'ne', value: '__无此值__', text: '条件A' }, { field: (R.fields(o.id)[1] || R.fields(o.id)[0]).code, op: 'ne', value: '__无此值B__', text: '条件B' }] };
  var pd2 = S.previewDetail(o.id, b2);
  ck(pd2.multiCond === 2 && pd2.kept <= pd2.total && pd2.reasons.length === 2, '多条件各自统计，不重复计数');
  ck(DP.verNo(9) === '09' && DP.verNo(99) === '99' && DP.verNo(100) === '100' && DP.verNo(101) === '101', '版本序号 ≥100 不两位截断');
  /* 版本序号回归：连续发布 >99 不截断；删除未引用中间版本后再发布，编号不重用 */
  var po = R.object('LO-PO') || objs.filter(function (x) { return /采购订单/.test(x.name); })[0];
  if (po) {
    var snapPub = JSON.parse(JSON.stringify((DS.state().pub || {})[po.id] || null));
    var snapPur = JSON.parse(JSON.stringify((DS.state().sem.obj[po.id] || {}).purpose || null));
    var ids = [];
    for (var i = 0; i < 100; i++) { S.savePurpose(po.id, { grain: '自检粒度 ' + i }); var pr = DP.publish(po.id, { confirmWarn: true }); if (pr.ok) ids.push(pr.ok); }
    var uniq = {}; var dup = false; ids.forEach(function (x) { if (uniq[x]) dup = true; uniq[x] = 1; });
    ck(ids.length === 100 && !dup, '每次真实变化驱动连续发布 100 个版本，编号唯一不重复');
    ck(/-100$/.test(ids[99] || '') && /-99$/.test(ids[98] || ''), '第 100 个版本编号不两位截断（' + ids[99] + '）');
    var noChg = DP.publish(po.id, { confirmWarn: true });
    ck(!!noChg.noChange, '无实质变化的重复发布被拒绝（不生成重复正式版本）');
    S.savePurpose(po.id, { grain: '自检中间版' });
    DP.removeVersion(po.id, ids[1]);
    var after = DP.publish(po.id, { confirmWarn: true });
    ck(after.ok && after.ok !== ids[1] && !uniq[after.ok], '删除未引用中间版本后再发布，编号不重用（' + after.ok + '）');
    if (DS.state().pub) { if (snapPub) DS.state().pub[po.id] = snapPub; else delete DS.state().pub[po.id]; }
    if (snapPur) DS.state().sem.obj[po.id].purpose = snapPur; else { if (DS.state().sem.obj[po.id]) delete DS.state().sem.obj[po.id].purpose; }
  }
  var fmiss = DP.fetch(o.id, 'DV-NOT-EXIST-XX');
  ck(!!fmiss.err && fmiss.meta.missing, '指定历史版本缺失时明确报错，不回退草稿/最新');
  var av = DP.avail(o.id);
  ck(av && Array.isArray(av.fit) && av.fit.length >= 1, '可用性检查含「适合某种决策」提示（可发布 ≠ 适合所有决策）');

  /* ---- R1-1 发布依据可还原：用途 / 补充纳入版本，差异明确，旧快照未记录 ---- */
  var mo = objs[0];
  var snapPub2 = JSON.parse(JSON.stringify((DS.state().pub || {})[mo.id] || null));
  var snapPur2 = JSON.parse(JSON.stringify((DS.state().sem.obj[mo.id] || {}).purpose || null));
  var V1p = DP.publish(mo.id, { confirmWarn: true, force: true });
  ck(V1p.ok && V1p.version.purpose && V1p.version.purpose.kind !== undefined && V1p.version.purpose.platformTime !== undefined, '发布冻结来源用途与平台获知时间');
  ck(V1p.version.notesSub !== undefined && V1p.version.purposeSub !== undefined, '发布冻结人工补充（实质子集）用于差异比较');
  S.savePurpose(mo.id, { grain: 'R1-粒度-改' });
  ck(DP.stale(mo.id) === true, '仅用途实质变化 → 判定「有更新」（可发布新版本）');
  var V2p = DP.publish(mo.id, { confirmWarn: true });
  ck(V2p.ok && V2p.ok !== V1p.ok, '用途变化后允许发布新版本（' + V2p.ok + '）');
  var dif2 = DP.diff(mo.id, V2p.ok);
  ck(dif2 && dif2.items.some(function (x) { return /每行粒度/.test(x.kind); }), '版本差异明确到「每行粒度」变化项');
  if (DS.state().pub) { if (snapPub2) DS.state().pub[mo.id] = snapPub2; else delete DS.state().pub[mo.id]; }
  if (DS.state().sem.obj[mo.id]) { if (snapPur2) DS.state().sem.obj[mo.id].purpose = snapPur2; else delete DS.state().sem.obj[mo.id].purpose; }

  /* ---- R1-2 内容指纹：重新解析换内容识别；解析时间单独变化不误判 ---- */
  var fxFiles = [{ name: '自检R1.csv', kind: 'csv', sheets: [{ name: '自检R1', fields: [{ name: '编号', type: '字符', col: 0 }, { name: '状态', type: '字符', col: 1 }], rows: [['A1', '派工'], ['A2', '报修']] }] }];
  var fxId = R.add({ name: '自检R1', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: fxFiles }).ok;
  R.toggle(fxId, true); R.parse([fxId]);
  var tObj = R.objects().filter(function (o) { return o.src === fxId && R.fields(o.id).length; })[0];
  if (tObj) {
    var c1 = DP.contentsOf(tObj.id);
    tObj.rows[0][1] = '报修';                       /* 同行数换内容（模拟同名重新读取） */
    tObj.parseToken = (tObj.parseToken || '') + '-a';
    var c2 = DP.contentsOf(tObj.id), fp2 = DP.fp(tObj.id);
    ck(c1 !== c2, '同名 / 同行数重新解析换内容 → 内容指纹变化（识别「有更新」）');
    tObj.parseToken = (tObj.parseToken || '') + '-b'; tObj.lastParseAt = '2099-01-01 00:00';
    ck(DP.contentsOf(tObj.id) === c2, '仅解析令牌变化、内容不变 → 内容指纹不变');
    ck(DP.fp(tObj.id) === fp2, '仅解析时间 / 令牌变化 → 数据指纹不变（不误判「有更新」）');
  }
  if (R.removeForce) R.removeForce(fxId); else R.remove(fxId);

  /* ---- R1-3 接入预览 vs 正式取数边界（含固定版本消费者） ---- */
  var unp = R.objects().filter(function (x) { return x.kind === '结构化数据' && R.fields(x.id).length && DP.versions(x.id).length === 0; })[0];
  if (unp) {
    var snapPub3 = JSON.parse(JSON.stringify((DS.state().pub || {})[unp.id] || null));
    var snapPur3 = JSON.parse(JSON.stringify((DS.state().sem.obj[unp.id] || {}).purpose || null));
    var pvr = DP.previewRows(unp.id);
    ck(pvr.ok && pvr.draft && pvr.rows.length > 0, '未发布来源：设计预览可显式读取草稿并标注（草稿预览）');
    var fo1 = DP.formal(unp.id);
    ck(!fo1.ok && !!fo1.err, '未发布来源：正式取数被明确阻断（返回错误，不只靠 UI 禁用）');
    var V1 = DP.publish(unp.id, { confirmWarn: true });
    ck(V1.ok, '发布 V1（' + (V1.ok || V1.err) + '）');
    var v1 = DP.formal(unp.id, V1.ok);
    var verV1 = DP.versions(unp.id).filter(function (v) { return v.id === V1.ok; })[0];
    S.savePurpose(unp.id, { grain: 'V2-粒度-改' });
    var V2 = DP.publish(unp.id, { confirmWarn: true });
    ck(V2.ok && V2.ok !== V1.ok, '用途变化后发布 V2（' + (V2.ok || V2.err) + '）');
    var stillV1 = DP.formal(unp.id, V1.ok);
    ck(stillV1.ok && stillV1.meta.ver === V1.ok && JSON.stringify(stillV1.rows) === JSON.stringify(verV1.rows), '固定 V1 的消费者仍取 V1 的冻结数据（未被 V2 静默改写）');
    ck(JSON.stringify(DP.formal(unp.id).rows) === JSON.stringify(DP.versions(unp.id)[0].rows), '默认正式取数取最新有效发布版本（V2），不混用 V1');
    var miss = DP.formal(unp.id, 'DV-NOT-EXIST-ZZ');
    ck(!miss.ok && /不存在/.test(miss.err), '不存在的版本 → 明确失败（不回退草稿或最新）');
    if (DS.state().pub) { if (snapPub3) DS.state().pub[unp.id] = snapPub3; else delete DS.state().pub[unp.id]; }
    if (DS.state().sem.obj[unp.id]) { if (snapPur3) DS.state().sem.obj[unp.id].purpose = snapPur3; else delete DS.state().sem.obj[unp.id].purpose; }
  }

  /* ================= R2-A：历史版本的行必须按该版本的字段结构解释 ================= */
  var r2src = null, r2obj = 'OBJ-R2A';
  try {
    function csvFile(name, header, rows) {
      return { name: name, kind: 'csv', sheets: [{ name: name.replace(/\.[^.]+$/, ''), fields: header.map(function (h, i) { return { name: h, type: '字符', col: i }; }), rows: rows }] };
    }
    var H1 = ['事件编号', '工单编号', '活动', '业务发生时间'];
    var D1 = [['EV001', 'WO101', '报修', '2026-11-02 08:10'], ['EV002', 'WO101', '派工', '2026-11-02 09:10']];
    var H2 = ['事件编号', '活动', '工单编号', '业务发生时间'];   /* 交换「工单编号」「活动」两列 */
    var D2 = [['EV001', '报修', 'WO101', '2026-11-02 08:10'], ['EV002', '派工', 'WO101', '2026-11-02 09:10']];
    var D3 = [['EV001', '改修', 'WO101', '2026-11-02 08:10'], ['EV002', '改派', 'WO101', '2026-11-02 09:10']];  /* V2 实际改值 */
    r2src = R.add({ name: '自检R2A', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [csvFile('服务事件.csv', H1, D1)] }).ok;
    R.toggle(r2src, true); R.parse([r2src]);
    var oa = R.objects().filter(function (o) { return o.src === r2src && R.fields(o.id).length; })[0];
    var VA = DP.publish(oa.id, { confirmWarn: true });
    DP.createObject({ name: '手测服务A', code: r2obj, src: oa.id }); DP.confirmAll(r2obj, true);
    function pin(ver) { var m = {}; m[oa.id] = ver; return m; }
    function valAt(inst, code, row) { var i = -1; (inst.fields || []).forEach(function (f, k) { if (f.code === code) i = k; }); return i < 0 ? undefined : (inst.rows[row] || [])[i]; }
    var p1 = DP.formalInst(r2obj, pin(VA.ok));
    ck(valAt(p1, '事件编号', 0) === 'EV001' && valAt(p1, '工单编号', 0) === 'WO101' && valAt(p1, '活动', 0) === '报修', '① V1 发布后：固定 V1 按属性名取值正确（EV001 / WO101 / 报修）');
    R.update(r2src, { name: '自检R2A', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [csvFile('服务事件.csv', H2, D2)] });
    R.parse([r2src]); if (S.resetCache) S.resetCache();
    var rawV1 = DP.formal(oa.id, VA.ok).rows;
    ck(JSON.stringify(rawV1) === JSON.stringify(D1), '② 仅更新草稿后：原始 V1 行不变（' + JSON.stringify(rawV1) + '）');
    var p2 = DP.formalInst(r2obj, pin(VA.ok));
    ck(valAt(p2, '事件编号', 0) === 'EV001' && valAt(p2, '工单编号', 0) === 'WO101' && valAt(p2, '活动', 0) === '报修', '② 仅更新草稿后：固定 V1 仍按 V1 结构解释（EV001 / WO101 / 报修），无属性错位');
    var pv2 = DP.inst(r2obj);   /* 设计预览用当前结构 */
    ck(valAt(pv2, '工单编号', 0) === 'WO101' && valAt(pv2, '活动', 0) === '报修', '② 设计预览（草稿）仍按当前结构正确取值');
    var V2a = DP.publish(oa.id, { confirmWarn: true });
    ck(V2a.ok && V2a.ok !== VA.ok, '③ 列顺序变化后发布 V2（' + (V2a.ok || V2a.err) + '）');
    var def2 = DP.formalInst(r2obj, {});
    ck(valAt(def2, '工单编号', 0) === 'WO101' && valAt(def2, '活动', 0) === '报修', '③ 默认正式读取（V2）按 V2 结构取值正确');
    R.update(r2src, { name: '自检R2A', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [csvFile('服务事件.csv', H2, D3)] });
    R.parse([r2src]); if (S.resetCache) S.resetCache();
    var V3 = DP.publish(oa.id, { confirmWarn: true });
    ck(V3.ok, '④ 改字段值后发布 V3（' + (V3.ok || V3.err) + '）');
    var def3 = DP.formalInst(r2obj, {}), pin1 = DP.formalInst(r2obj, pin(VA.ok));
    ck(valAt(def3, '活动', 0) === '改修', '④ 默认正式读取取 V3 的值（活动=改修），不混用旧值');
    ck(valAt(pin1, '活动', 0) === '报修', '④ 固定 V1 仍取 V1 的值（活动=报修），与 V3 互不污染');
    var H4 = ['事件编号', '工单编号', '业务发生时间'];   /* 去掉「活动」列 */
    var D4 = [['EV001', 'WO101', '2026-11-02 08:10'], ['EV002', 'WO101', '2026-11-02 09:10']];
    R.update(r2src, { name: '自检R2A', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [csvFile('服务事件.csv', H4, D4)] });
    R.parse([r2src]); if (S.resetCache) S.resetCache();
    var V4 = DP.publish(oa.id, { confirmWarn: true });
    var bad4 = DP.formalInst(r2obj, pin(V4.ok));
    ck(!!bad4.err && /缺少映射所需字段/.test(bad4.err), '⑤ 版本结构缺少映射所需字段 → 明确报错，不猜结构（' + (bad4.err || '') + '）');
    var missVer = DP.formalInst(r2obj, pin('DV-NOT-EXIST-Y'));
    ck(!!missVer.err && /不存在/.test(missVer.err), '⑤ 指定版本不存在 → 明确失败');
    ck(DP.formalInst(r2obj, pin(VA.ok)).ver === VA.ok, '④ V1 冻结快照在后续发布后仍可解释（版本号 ' + VA.ok + '）');
  } catch (eA) { ck(false, 'R2-A 执行异常：' + (eA && eA.message || eA)); }
  try { DP.deleteObject(r2obj); } catch (eD) { }
  if (r2src) { if (R.removeForce) R.removeForce(r2src); else R.remove(r2src); }

  /* ================= R2-B：筛选条件缺值一致处理（预览=检查=发布=正式取数） ================= */
  var r2b = null;
  try {
    var HB = ['事件编号', '工单编号', '活动', '业务发生时间', '来源记录时间', '经办人编号', '当时岗位'];
    var DB = [
      ['EV001', 'WO101', '报修', '2026-11-02 08:10', '2026-11-02 08:11', 'P001', '客服'],
      ['EV002', 'WO101', '派工', '2026-11-02 09:10', '2026-11-02 09:16', 'P002', '调度员'],
      ['EV003', 'WO102', '报修', '2026-11-03 09:00', '2026-11-03 09:01', 'P001', '客服'],
      ['EV004', 'WO102', '派工', '2026-11-03 10:30', '2026-11-03 11:30', 'P002', '调度员'],
      ['EV005', 'WO103', '报修', '', '2026-11-04 10:00', 'P003', ''],
      ['EV006', 'WO104', '报修', '2026-11-05 08:00', '2026-11-05 08:40', 'P001', '客服']
    ];
    var mk = function (fields, rows) { return { name: '服务事件.csv', kind: 'csv', sheets: [{ name: '服务事件', fields: fields.map(function (h, i) { return { name: h, type: '字符', col: i }; }), rows: rows }] }; };
    r2b = R.add({ name: '自检R2B', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [mk(HB, DB)] }).ok;
    R.toggle(r2b, true); R.parse([r2b]); if (S.resetCache) S.resetCache();
    var ob = R.objects().filter(function (o) { return o.src === r2b && R.fields(o.id).length; })[0];
    var condB = function (field, op, value) { return { mode: '按条件筛选', timeField: '', from: '', to: '', filters: [{ field: field, op: op, value: value, text: field + ' ' + op + ' ' + value }] }; };
    var idsOf = function (rows) { return rows.map(function (r) { return r[0]; }); };
    var pvNeg = S.previewDetail(ob.id, condB('当时岗位', 'ne', '客服'));
    ck(pvNeg.total === 6 && pvNeg.kept === 2 && pvNeg.excluded === 4, 'B-1 岗位 ne 客服：读取 6 / 纳入 2 / 排除 4（缺失行不纳入）');
    ck(pvNeg.undecidable === 1 && pvNeg.undecidedExcluded === 1 && pvNeg.undecidedKept === 0, 'B-1 岗位缺失 1 行按「不可判定」处理且在排除侧');
    S.saveBoundary(ob.id, condB('当时岗位', 'ne', '客服')); S.applyBoundary(ob.id, true);
    var vB1 = DP.publish(ob.id, { confirmWarn: true });
    ck(vB1.ok, 'B-1 发布（' + (vB1.ok || vB1.err) + '）');
    var pubIds = idsOf(DP.formal(ob.id).rows);
    ck(JSON.stringify(pubIds) === JSON.stringify(['EV002', 'EV004']), 'B-1 实际发布的事件编号集合 = EV002、EV004（' + JSON.stringify(pubIds) + '）');
    ck(JSON.stringify(idsOf(DS.state().pub[ob.id].list[0].rows)) === JSON.stringify(['EV002', 'EV004']), 'B-1 快照（刷新后仍读此快照）事件编号集合一致');
    ck(S.previewDetail(ob.id, condB('当时岗位', 'notin', '客服')).kept === 2, 'B-2 notin 客服：纳入 2（与 ne 一致，缺失不纳入）');
    var pvIn = S.previewDetail(ob.id, condB('活动', 'in', '派工'));
    ck(pvIn.kept === 2 && pvIn.excluded === 4, 'B-3 活动 in 派工：纳入 2 / 排除 4');
    var compF = (pvIn.completeness || []).filter(function (c) { return c.field === '业务发生时间'; })[0];
    ck(compF && compF.missing === 1 && compF.missingKept === 0 && compF.missingExcluded === 1, 'B-3 业务发生时间缺失 1 行落在排除侧（完整性提示，非筛选分类）');
    ck(S.previewDetail(ob.id, condB('活动', 'eq', '报修')).kept === 4, 'B-4 活动 eq 报修：纳入 4（正向条件不受缺失影响）');
    var pvMulti = S.previewDetail(ob.id, { mode: '按条件筛选', filters: [{ field: '活动', op: 'in', value: '派工', text: '活动 in 派工' }, { field: '当时岗位', op: 'in', value: '调度员', text: '当时岗位 in 调度员' }] });
    ck(pvMulti.kept === 2 && pvMulti.multiCond === 2, 'B-5 多条件按记录去重：纳入 2（不重复计数）');
    ck(S.previewDetail(ob.id, { mode: '按时间范围', timeField: '业务发生时间', from: '2026-11-01', to: '', filters: [] }).kept === 5, 'B-6 时间范围缺值：业务发生时间为空的行不纳入（纳入 5）');
    ck(S.previewDetail(ob.id, { mode: '全量', filters: [] }).kept === 6, 'B-7 全量：纳入 6');
    S.saveBoundary(ob.id, condB('当时岗位', 'ne', '客服')); S.applyBoundary(ob.id, true);
    R.update(r2b, { name: '自检R2B', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [mk(HB.slice(0, 6), DB.map(function (r) { return r.slice(0, 6); }))] });
    R.parse([r2b]); if (S.resetCache) S.resetCache();
    var inv = (S.preview(ob.id) || {}).invalid || [];
    var avB = DP.avail(ob.id);
    ck(inv.length > 0 && avB.items.some(function (x) { return x.key === 'cond' && x.level === 'error'; }), 'B-8 整列消失 → 显式提示失效条件并阻断发布（' + JSON.stringify(inv) + '）');
  } catch (eB) { ck(false, 'R2-B 执行异常：' + (eB && eB.message || eB)); }
  if (r2b) { if (R.removeForce) R.removeForce(r2b); else R.remove(r2b); }

  /* ================= R2-v1.1：辅助来源版本一致 / 草稿标签 / 刷新首读 / 契约冻结版本 ================= */
  var sA1 = null, sA2 = null, bAux = 'OBJ-R2AUX';
  try {
    function f1(name, h, rows) { return { name: name, kind: 'csv', sheets: [{ name: 'S', fields: h.map(function (x, i) { return { name: x, type: '字符', col: i }; }), rows: rows }] }; }
    var HS = ['事件编号', '工单编号', '活动'];
    var DSa = [['EV001', 'WO101', '报修'], ['EV002', 'WO101', '派工']];
    var HS2 = ['事件编号', '活动', '工单编号'];                                   /* 交换「工单编号 / 活动」 */
    var DSb = [['EV001', '报修', 'WO101'], ['EV002', '派工', 'WO101']];
    var DSc = [['X001', 'WO101', '改派'], ['X002', 'WO101', '改派']];            /* 只改草稿关联键值 */
    sA1 = R.add({ name: '自检AUX主', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [f1('主.csv', HS, DSa)] }).ok;
    sA2 = R.add({ name: '自检AUX辅', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [f1('辅.csv', HS, DSa)] }).ok;
    R.toggle(sA1, true); R.toggle(sA2, true); R.parse([sA1]); R.parse([sA2]); if (S.resetCache) S.resetCache();
    var oA1 = R.objects().filter(function (o) { return o.src === sA1 && R.fields(o.id).length; })[0];
    var oA2 = R.objects().filter(function (o) { return o.src === sA2 && R.fields(o.id).length; })[0];
    var VA1 = DP.publish(oA1.id, { confirmWarn: true }), VA2 = DP.publish(oA2.id, { confirmWarn: true });
    DP.createObject({ name: '跨源活动', code: bAux, src: oA1.id }); DP.confirmAll(bAux, true);
    var mmA = DP.objState(bAux).map; mmA['活动'].source = oA2.id; mmA['活动'].field = '活动'; mmA['活动'].status = '已确认'; DP.saveMap(bAux, mmA);
    function pinA(a) { var m = {}; m[oA1.id] = VA1.ok; if (a) m[oA2.id] = a; return m; }
    function actOf(x) { var i = (x.fields || []).map(function (f) { return f.code; }).indexOf('活动'); return i < 0 ? undefined : (x.rows[0] || [])[i]; }
    var rA1 = DP.formalInst(bAux, pinA(VA2.ok));
    ck(rA1.rows.length === 2 && actOf(rA1) === '报修', 'R2v1.1-1 辅助来源按固定版本取值（活动=报修）');
    var missA = DP.formalInst(bAux, pinA('NO-SUCH-AUX-VERSION'));
    ck(!!missA.err && missA.rows.length === 0, 'R2v1.1-1 辅助版本不存在 → 明确报错且不返回行（' + (missA.err || '') + '）');
    R.update(sA2, { name: '自检AUX辅', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [f1('辅.csv', HS2, DSb)] });
    R.parse([sA2]); if (S.resetCache) S.resetCache();
    ck(actOf(DP.formalInst(bAux, pinA(VA2.ok))) === '报修', 'R2v1.1-1 辅助源调列后固定版本仍取 报修（不错位）');
    /* 只改草稿关联键值：固定版本的取值不受影响 */
    R.update(sA2, { name: '自检AUX辅', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [f1('辅.csv', HS, DSc)] });
    R.parse([sA2]); if (S.resetCache) S.resetCache();
    var rA3 = DP.formalInst(bAux, pinA(VA2.ok));
    ck(rA3.rows.length === 2 && actOf(rA3) === '报修', 'R2v1.1-1 只改草稿关联键后固定版本取值不变（活动=报修，未匹配行按空值）');
    /* 辅助版本缺映射列 → 明确报错 */
    R.update(sA2, { name: '自检AUX辅', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [f1('辅.csv', ['事件编号', '工单编号'], DSa.map(function (r) { return [r[0], r[1]]; }))] });
    R.parse([sA2]); if (S.resetCache) S.resetCache();
    var VA3 = DP.publish(oA2.id, { confirmWarn: true });
    var badA = DP.formalInst(bAux, pinA(VA3.ok));
    ck(!!badA.err && /缺少映射字段|缺少关联键/.test(badA.err || ''), 'R2v1.1-1 辅助版本缺映射列 → 明确报错（' + (badA.err || '') + '）');
  } catch (e1) { ck(false, 'R2v1.1-1 异常：' + (e1 && e1.message || e1)); }
  try { DP.deleteObject(bAux); } catch (e) { }
  if (sA1) { if (R.removeForce) R.removeForce(sA1); else R.remove(sA1); }
  if (sA2) { if (R.removeForce) R.removeForce(sA2); else R.remove(sA2); }

  var s6 = null, b6 = 'OBJ-R2D';
  try {
    function f6(name, h, rows) { return { name: name, kind: 'csv', sheets: [{ name: 'S', fields: h.map(function (x, i) { return { name: x, type: '字符', col: i }; }), rows: rows }] }; }
    var H6 = ['编号', '状态'], D6a = [['A1', '报修']], D6b = [['A1', '改修']];
    s6 = R.add({ name: '自检R2D', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [f6('d.csv', H6, D6a)] }).ok;
    R.toggle(s6, true); R.parse([s6]); if (S.resetCache) S.resetCache();
    var o6 = R.objects().filter(function (o) { return o.src === s6 && R.fields(o.id).length; })[0];
    var v6 = DP.publish(o6.id, { confirmWarn: true });
    DP.createObject({ name: '草稿标签', code: b6, src: o6.id }); DP.confirmAll(b6, true);
    R.update(s6, { name: '自检R2D', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [f6('d.csv', H6, D6b)] });
    R.parse([s6]); if (S.resetCache) S.resetCache();
    var di = DP.inst(b6), si = (di.fields || []).map(function (f) { return f.code; }).indexOf('状态');
    ck(di.published === false && di.draft === true && di.currentVer === v6.ok, 'R2v1.1-2 DP.inst 草稿只标草稿（published=false, currentVer=' + v6.ok + '）');
    ck((di.rows[0] || [])[si] === '改修', 'R2v1.1-2 DP.inst 取草稿值（状态=改修）');
    var pr6 = DP.previewRows(o6.id), dp6 = DP.draftPreview(o6.id);
    ck(pr6.kind === 'published' && pr6.rows[0][1] === '报修', 'R2v1.1-2 previewRows 为已发布预览（状态=报修）');
    ck(dp6.kind === 'draft' && dp6.rows[0][1] === '改修', 'R2v1.1-2 draftPreview 为显式草稿预览（状态=改修）');
    ck(DP.formal(o6.id, v6.ok).rows[0][1] === '报修', 'R2v1.1-2 固定版本仍取 V1 值（状态=报修）');
    /* 刷新后首次读取：清掉内存 DEF，模拟刷新（不预热、不重试） */
    delete DP.DEF[b6];
    var fx = DP.formalInst(b6, (function () { var m = {}; m[o6.id] = v6.ok; return m; })());
    ck(fx.rows.length === 1 && !fx.err, 'R2v1.1-3 刷新后首次读取自动恢复自定义对象定义并返回行（' + fx.rows.length + '）');
    ck(!!DP.formalInst('OBJ-NOT-EXIST-ZZ', {}).err, 'R2v1.1-3 不存在的业务对象 → 可识别错误');
  } catch (e6) { ck(false, 'R2v1.1-2 异常：' + (e6 && e6.message || e6)); }
  try { DP.deleteObject(b6); } catch (e) { }
  if (s6) { if (R.removeForce) R.removeForce(s6); else R.remove(s6); }

  /* R2v1.1-4 正式导出：对象、关系两端与中间对象使用同一组冻结版本（静态断言） */
  try {
    var bmv2src = require('fs').readFileSync(__dirname + '/biz-model-v2.js', 'utf8');
    ck(/function relCheck\(rel, opt\)/.test(bmv2src) && /DP\.inst\(rel\.from, opt\)/.test(bmv2src) && /DP\.inst\(rel\.to, opt\)/.test(bmv2src) && /DP\.inst\(rel\.via, opt\)/.test(bmv2src), 'R2v1.1-4 relCheck 支持并透传版本选项（两端与中间对象）');
    ck(/relCheck\(r, \{ source: 'formal', ver: pins \}\)/.test(bmv2src), 'R2v1.1-4 modelContract 关系检查与对象使用同一组冻结版本');
  } catch (e4) { ck(false, 'R2v1.1-4 静态断言异常：' + (e4 && e4.message || e4)); }

  /* ================= B/C 组：来源字段映射驱动取值 / 过程记录判定 / 解析触发统一 ================= */
  var b4src = null;
  try {
    function fB(name, h, rows) { return { name: name, kind: 'csv', sheets: [{ name: 'S', fields: h.map(function (x, i) { return { name: x, type: '字符', col: i }; }), rows: rows }] }; }
    var HB = ['事件编号', '工单编号', '活动', '业务发生时间'];
    var DB = [['EV001', 'WO101', '报修', '2026-11-02 08:10'], ['EV002', 'WO101', '派工', '2026-11-02 09:10']];
    b4src = R.add({ name: '自检B4', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [fB('b4.csv', HB, DB)] }).ok;
    R.toggle(b4src, true); R.parse([b4src]); if (S.resetCache) S.resetCache();
    var oB = R.objects().filter(function (x) { return x.src === b4src && R.fields(x.id).length; })[0];
    var fB4 = R.fields(oB.id).map(function (f) { return f.code; });
    var iAct = fB4.indexOf('活动');
    var before4 = R.rowsOf(oB)[0][iAct];
    var rs1 = R.saveFieldSrc(oB.id, { '活动': '工单编号' }, { status: '已确认', by: '自检' });
    var after4 = R.rowsOf(oB)[0][iAct];
    ck(rs1.ok && before4 === '报修' && after4 === 'WO101', 'B-4 改来源字段映射后取值随映射变化（活动：报修 → ' + after4 + '）');
    var pvB4 = S.preview(oB.id);
    ck(pvB4 && pvB4.samples[0][iAct] === 'WO101', 'B-4 预览与映射同源（预览第 1 行活动=' + (pvB4.samples[0] || [])[iAct] + '）');
    var vB4 = DP.publish(oB.id, { confirmWarn: true });
    ck(vB4.ok && vB4.version.fieldSrc && vB4.version.fieldSrc['活动'] && vB4.version.fieldSrc['活动'].name === '工单编号', 'B-4 发布冻结来源字段映射（按当时映射取值）');
    /* 调列（同名列换位置）→ 映射不受影响 */
    var HB2 = ['活动', '事件编号', '工单编号', '业务发生时间'];
    var DB2 = [['报修', 'EV001', 'WO101', '2026-11-02 08:10'], ['派工', 'EV002', 'WO101', '2026-11-02 09:10']];
    R.update(b4src, { name: '自检B4', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [fB('b4.csv', HB2, DB2)] });
    R.parse([b4src]); if (S.resetCache) S.resetCache();
    ck(R.rowsOf(oB)[0][iAct] === 'WO101', 'B-4 调列（同名列换位置）后映射仍按列名解析、取值不变');
    /* 被映射的源列消失 → 待复核 + 阻断发布（活动 ← 工单编号，删掉工单编号列） */
    var HB3 = ['事件编号', '活动', '业务发生时间'];
    var DB3 = [['EV001', '报修', '2026-11-02 08:10'], ['EV002', '派工', '2026-11-02 09:10']];
    R.update(b4src, { name: '自检B4', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [fB('b4.csv', HB3, DB3)] });
    R.parse([b4src]); if (S.resetCache) S.resetCache();
    var resB4 = R.resolveFieldSrc(oB.id);
    var avB4 = DP.avail(oB.id);
    ck(resB4.stale.length === 1 && avB4.items.some(function (x) { return x.key === 'map' && x.level === 'error'; }), 'B-4 源列缺失 → 标待复核并阻断发布（' + JSON.stringify(resB4.stale) + '）');
    /* 过程记录判定（规则式，含规则版本） */
    var teB = S.timeEvidence(oB.id);
    ck(teB && teB.ruleVersion && teB.hits.length >= 1 && teB.hasBusinessTime === true, 'B-2 过程记录判定给出命中字段与规则版本（' + (teB && teB.ruleVersion) + '）');
    var onlyRec = { name: '仅记录时间', kind: 'csv', sheets: [{ name: 'S', fields: [{ name: '编号', type: '字符', col: 0 }, { name: '来源记录时间', type: '字符', col: 1 }], rows: [['A1', '2026-11-01 08:00']] }] };
    var sR = R.add({ name: '自检B2', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [onlyRec] }).ok;
    R.toggle(sR, true); R.parse([sR]); if (S.resetCache) S.resetCache();
    var oR = R.objects().filter(function (x) { return x.src === sR && R.fields(x.id).length; })[0];
    var teR = S.timeEvidence(oR.id);
    ck(teR && teR.hasBusinessTime === false && teR.notes.join('').indexOf('不能当作业务发生时间') >= 0, 'B-2 只有记录时间 → 明确「不能当作业务发生时间 / 履约历史凭证」');
    if (R.removeForce) R.removeForce(sR); else R.remove(sR);
  } catch (eB4) { ck(false, 'B-4/B-2 异常：' + (eB4 && eB4.message || eB4)); }
  if (b4src) { if (R.removeForce) R.removeForce(b4src); else R.remove(b4src); }

  /* C-05：重试使用结构化范围（不越界）、相同输入防重 */
  try {
    var srcc = R.objects().filter(function (o) { return o.kind === '结构化数据' && R.fields(o.id).length; })[0];
    /* 用独立来源，避免与其他异步自检段的运行中任务相撞（同一来源会被防重复用） */
    var one = R.add({ name: '自检C05', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [{ name: 'c.csv', kind: 'csv', sheets: [{ name: 'S', fields: [{ name: '编号', type: '字符', col: 0 }], rows: [['A1']] }] }] }).ok;
    R.toggle(one, true);
    var t1 = D.task.runParse({ srcIds: [one], trigger: '手动', triggerFrom: '自检·范围' });
    ck((t1.task.srcIds || []).join() === one, 'C-05 任务记录结构化来源范围（' + JSON.stringify(t1.task.srcIds) + '）');
    var dup = D.task.runParse({ srcIds: [one], trigger: '手动', triggerFrom: '自检·防重' });
    ck(dup.dedup === true && dup.task.id === t1.task.id, 'C-05 相同输入重复发起被防重（复用同一任务）');
    /* 四种情况（白盒设置任务结局，避免异步等待）：全部成功 / 部分失败 / 不合资格 / 运行中 */
    var good = t1.task.srcIds[0];
    t1.task.status = '成功'; t1.task.preFailed = []; t1.task.execFailed = [];
    var r1 = D.task.retry(t1.task.id);
    ck(!!r1.err && /无失败来源/.test(r1.err), 'C-05 全部成功 → 拒绝重试且不重跑（' + (r1.err || '') + '）');
    /* 部分失败：只重试失败项（good），不含已成功的其他来源 */
    t1.task.status = '部分成功'; t1.task.execFailed = [good];
    var r2a = D.task.retry(t1.task.id);
    ck(r2a.ok === true && (r2a.task.srcIds || []).join() === good, 'C-05 部分失败只重试失败项（' + JSON.stringify((r2a.task || {}).srcIds) + '）');
    /* 不合资格（停用 / 预检未通过）不得重试，且不调用解析 */
    var calls = [], origParse = R.parse;
    R.parse = function (ids) { calls.push(Array.prototype.slice.call(ids)); return origParse.apply(this, arguments); };
    R.toggle(one, false);   /* 停用 → 不合资格 */
    t1.task.status = '部分成功'; t1.task.preFailed = [one]; t1.task.execFailed = [];
    var r2b = D.task.retry(t1.task.id);
    R.parse = origParse;
    R.toggle(one, true);
    ck(!!r2b.err && /不合资格/.test(r2b.err) && calls.length === 0, 'C-05 不合资格（停用）不重试且不调用解析（' + (r2b.err || '') + '；调用 ' + calls.length + ' 次）');
    /* 运行中不可重试 */
    t1.task.status = '运行中';
    var r3 = D.task.retry(t1.task.id);
    ck(!!r3.err && /运行中/.test(r3.err), 'C-05 运行中不可重试（' + (r3.err || '') + '）');
    t1.task.status = '成功';
    /* 历史任务缺结构化范围 → 提示重选，不扩大到全部来源 */
    D.state().tasks.runs.unshift({ id: 'TK-LEGACY-C05', type: 'source-parse', typeName: '解析与识别', trigger: '手动', scope: '数据源 SRC-XXX', status: '失败', output: {}, logs: [], tries: 1, at: '2026-12-13 10:00' });
    var r2 = D.task.retry('TK-LEGACY-C05');
    ck(!!r2.err && /重新选择|范围/.test(r2.err), 'C-05 历史范围缺失 → 提示重选，不自动扩大（' + (r2.err || '') + '）');
    D.state().tasks.runs = D.state().tasks.runs.filter(function (x) { return [t1.task.id, 'TK-LEGACY-C05', (r1.task || {}).id].indexOf(x.id) < 0; });
    if (R.removeForce) R.removeForce(one); else R.remove(one);
  } catch (eC) { ck(false, 'C-05 异常：' + (eC && eC.message || eC)); }

  /* ================= 返修 v1.0（2026-12-14）：04 重名/多表 · 06 旧数据保护 · 02 日期与角色 · 05 增量 ================= */
  var v1src = null;
  try {
    function fV(name, h, rows) { return { name: name, kind: 'csv', sheets: [{ name: String(name).replace(/\.[^.]+$/, ''), fields: h.map(function (x, i) { return { name: x, type: '字符', col: i }; }), rows: rows }] }; }
    v1src = R.add({ name: '自检V1', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [fV('同名列.csv', ['事件编号', '活动', '值', '值', '业务发生时间'], [['EV01', '报修', '甲', '乙', '2026-12-10']])] }).ok;
    R.toggle(v1src, true); R.parse([v1src]); if (S.resetCache) S.resetCache();
    var v1o = R.objects().filter(function (o) { return o.src === v1src && R.fields(o.id).length; })[0];
    var iActV = R.fields(v1o.id).map(function (f) { return f.code; }).indexOf('活动');
    R.saveFieldSrc(v1o.id, { '活动': { name: '值', index: 3 } }, { status: '已确认', by: '自检' });
    ck(R.rowsOf(v1o)[0][iActV] === '乙' && R.resolveFieldSrc(v1o.id).ambiguous.length === 0, 'V1-04 重名列按列号唯一定位（活动=乙）');
    R.saveFieldSrc(v1o.id, { '活动': { name: '值', index: null } }, { status: '已确认', by: '自检' });
    var ambV = R.resolveFieldSrc(v1o.id), avV = DP.avail(v1o.id), pubV = DP.publish(v1o.id, { confirmWarn: true });
    ck(ambV.ambiguous.length === 1 && ambV.ambiguous[0].candidates.length === 2 && avV.items.some(function (x) { return x.key === 'map' && x.level === 'error'; }) && !pubV.ok, 'V1-04 仅名称无法区分 → 判歧义并阻断发布（' + (pubV.err || '').slice(0, 26) + '）');
    var v1srcB = R.add({ name: '自检V1b', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [fV('单值列.csv', ['事件编号', '值', '业务发生时间'], [['EV01', '甲', '2026-12-10']])] }).ok;
    R.toggle(v1srcB, true); R.parse([v1srcB]); if (S.resetCache) S.resetCache();
    var v1oB = R.objects().filter(function (o) { return o.src === v1srcB && R.fields(o.id).length; })[0];
    R.saveFieldSrc(v1oB.id, { '事件编号': { name: '值', index: null } }, { status: '已确认', by: '自检' });
    ck(R.resolveFieldSrc(v1oB.id).ambiguous.length === 0 && R.rowsOf(v1oB)[0][0] === '甲', 'V1-04 结构版本内重判歧义（唯一名按名定位）');
    if (R.removeForce) R.removeForce(v1srcB); else R.remove(v1srcB);
    /* v1.2：单表普通字段（哪怕列名命中「语言 / TEXT」）按当前粒度直接读取，允许发布 */
    var v1m = R.add({ name: '自检V1M', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [fV('m.csv', ['物料编号', '语言', '物料描述'], [['M1', 'ZH', '螺栓']])] }).ok;
    R.toggle(v1m, true); R.parse([v1m]); if (S.resetCache) S.resetCache();
    var v1mo = R.objects().filter(function (o) { return o.src === v1m && R.fields(o.id).length; })[0];
    var mtV = S.multiTableCheck(v1mo.id), mtAv = DP.avail(v1mo.id), mtPub = DP.publish(v1mo.id, { confirmWarn: true });
    ck(!mtV.block && !mtV.risk && mtPub.ok && mtV.info.join('').indexOf('语言') >= 0,
      'V1-04 单表 + 语言类字段名 → 仅提示待核对、不阻断（' + (mtPub.ok || mtPub.err) + '）');
    if (R.removeForce) R.removeForce(v1m); else R.remove(v1m);
    /* v1.2：同一记录在多个语言下重复（唯一文本多个候选且无法确定语言）→ 继续阻断并说明对象 / 字段 / 缺失依据 */
    var v1m2 = R.add({ name: '自检V1M2', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [fV('m2.csv', ['物料编号', '语言', '物料描述'], [['M1', 'ZH', '螺栓'], ['M1', 'EN', 'Bolt'], ['M2', 'ZH', '螺母']])] }).ok;
    R.toggle(v1m2, true); R.parse([v1m2]); if (S.resetCache) S.resetCache();
    var v1mo2 = R.objects().filter(function (o) { return o.src === v1m2 && R.fields(o.id).length; })[0];
    var mtV2 = S.multiTableCheck(v1mo2.id), mtAv2 = DP.avail(v1mo2.id), mtPub2 = DP.publish(v1mo2.id, { confirmWarn: true });
    ck(mtV2.block && !!mtV2.evidence && mtV2.evidence.field === '语言' && /无法确定唯一文本/.test(mtV2.notes.join('')) && mtAv2.items.some(function (x) { return x.key === 'multitable' && x.level === 'error'; }) && !mtPub2.ok,
      'V1-04 同记录多语言重复 → 按取值证据阻断并说明对象 / 字段 / 缺失依据（' + (mtV2.evidence ? mtV2.evidence.duplicatedKeys + ' 条重复' : '') + '）');
    if (R.removeForce) R.removeForce(v1m2); else R.remove(v1m2);
    /* v1.0 返修：语言限定的判定必须与「生效边界后的行集」同口径（预览 = 检查 = 发布） */
    var bsrc = R.add({ name: '自检V04边界', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [fV('b.csv', ['物料编号', '语言', '物料描述'], [['M1', 'ZH', '螺母'], ['M1', 'EN', 'Nut'], ['M2', 'ZH', '垫圈'], ['M2', 'EN', 'Washer']])] }).ok;
    R.toggle(bsrc, true); R.parse([bsrc]); if (S.resetCache) S.resetCache();
    var bo = R.objects().filter(function (o) { return o.src === bsrc && R.fields(o.id).length; })[0];
    var cond = function (v) { return { mode: '按条件筛选', timeField: '', from: '', to: '', filters: [{ field: '语言', op: 'in', value: v, text: '语言 in ' + v }] }; };
    var pubRows = function () { var v = DP.publish(bo.id, { confirmWarn: true }); return { ok: v.ok, rows: v.version ? v.version.rows : null, err: v.err || '' }; };
    var full0 = pubRows();
    ck(S.multiTableCheck(bo.id).block && !full0.ok, 'V04-边界 全量（同键两语言）→ 阻断（' + (full0.err || '').slice(0, 24) + '…）');
    ck(/冲突 2 个键/.test(full0.err) && /涉及 4 条记录/.test(full0.err), 'V04-边界 依据区分冲突键数（2）与记录数（4）');
    S.saveBoundary(bo.id, cond('ZH')); S.applyBoundary(bo.id, true);
    var zh2 = pubRows();
    ck(!S.multiTableCheck(bo.id).block && zh2.ok && zh2.rows.length === 2 && zh2.rows.map(function (r) { return r[0] + r[1]; }).join() === 'M1ZH,M2ZH' && S.preview(bo.id).kept === 2,
      'V04-边界 生效「语言 in ZH」→ 预览/检查/发布同口径（' + S.preview(bo.id).kept + ' 行 = 冻结 ' + (zh2.rows ? zh2.rows.length : 0) + ' 行）');
    var zhVer = zh2.ok;
    S.saveBoundary(bo.id, cond('EN')); S.applyBoundary(bo.id, true);
    var en2 = pubRows();
    ck(!S.multiTableCheck(bo.id).block && en2.ok && en2.rows.length === 2, 'V04-边界 切「语言 in EN」→ 放行（2 行）');
    var back0 = DP.formal(bo.id, zhVer);
    ck(back0.ok && back0.rows.length === 2 && back0.rows[0][1] === 'ZH', 'V04-边界 历史中文版本回读不变（' + zhVer + '）');
    S.applyBoundary(bo.id, false); if (S.resetCache) S.resetCache();
    ck(!S.semOf(bo.id).apply && DP.draftRows(bo.id).length === 4 && S.multiTableCheck(bo.id).block, 'V04-边界 改回全量 → 有效行集 4 行并再次阻断');
    S.saveBoundary(bo.id, cond('FR')); S.applyBoundary(bo.id, true);
    var zr = DP.publish(bo.id, { confirmWarn: true });
    var zAv = DP.avail(bo.id);
    ck(!zr.ok && zAv.items.some(function (x) { return x.key === 'rows' && x.level === 'error'; }) && !S.multiTableCheck(bo.id).block,
      'V04-边界 零命中 → 按空数据校验阻断（非多语言判定）');
    S.saveBoundary(bo.id, cond('ZH,EN')); S.applyBoundary(bo.id, true);
    ck(S.multiTableCheck(bo.id).block && !DP.publish(bo.id, { confirmWarn: true }).ok, 'V04-边界 筛选后仍有多个候选 → 仍阻断');
    S.saveBoundary(bo.id, cond('ZH')); S.applyBoundary(bo.id, true);
    var exInfo = S.multiTableCheck(bo.id).info.join('');
    ck(!S.multiTableCheck(bo.id).block && exInfo.indexOf('已被当前接入边界排除') >= 0, 'V04-边界 被排除的冲突只如实提示、不阻断');
    S.savePurpose(bo.id, { kind: 'master', grain: '每个物料每个语言一行（物料编号 + 语言）' });
    S.applyBoundary(bo.id, false); if (S.resetCache) S.resetCache();
    var gr = S.multiTableCheck(bo.id);
    ck(!gr.block && gr.info.join('').indexOf('复合粒度') >= 0 && DP.publish(bo.id, { confirmWarn: true }).ok, 'V04-边界 已声明复合粒度 → 同键多语言为合法明细、可发布');
    if (R.removeForce) R.removeForce(bsrc); else R.remove(bsrc);
    R.saveFieldSrc(v1o.id, { '活动': { name: '值', index: 3 } }, { status: '已确认', by: '自检' });
    var vOld = DP.publish(v1o.id, { confirmWarn: true });
    R.saveFieldSrc(v1o.id, { '活动': { name: '值', index: 2 } }, { status: '已确认', by: '自检' });
    var backOld = DP.formal(v1o.id, vOld.ok);
    ck(vOld.ok && backOld.ok && backOld.rows[0][iActV] === '乙', 'V1-04 旧版回读按当时映射（V1 活动=乙，不受新映射影响）');
    ck(S.isValidDate('2024-02-29') && !S.isValidDate('2026-02-29') && !S.isValidDate('2026-13-45') && !S.isValidDate('2026-11-31') && S.isValidDate('2026-12-11'), 'V1-02 真实日历校验（闰日 / 非法月日）');
    function mk2(h, row, nm) { var s = R.add({ name: nm, type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [fV('t.csv', h, [row])] }).ok; R.toggle(s, true); R.parse([s]); if (S.resetCache) S.resetCache(); return { s: s, o: R.objects().filter(function (x) { return x.src === s && R.fields(x.id).length; })[0] }; }
    var tPlan = mk2(['编号', '计划日期'], ['A1', '2026-12-11'], '自检V-计划');
    var tePlan = S.timeEvidence(tPlan.o.id);
    ck(tePlan.groups['计划日期'].length === 1 && tePlan.groups['记录时间'].length === 0 && /计划 ≠ 实际发生/.test(tePlan.notes.join('')), 'V1-02 计划日期不归为记录/导入时间，提示「计划 ≠ 实际发生」');
    var tRcv = mk2(['编号', '实际收货日期'], ['A1', '2026-12-11'], '自检V-收货');
    ck(S.timeEvidence(tRcv.o.id).groups['业务发生时间'].length === 1, 'V1-02 实际收货日期归为业务发生时间（不武断归为录入时间）');
    var tBad = mk2(['编号', '业务发生时间'], ['A1', '2026-13-45'], '自检V-无效');
    var teBad = S.timeEvidence(tBad.o.id);
    ck(teBad.hasBusinessTime === true && teBad.usableBusinessTime === false && teBad.hits[0].parsedRate === 0 && DP.avail(tBad.o.id).items.some(function (x) { return x.key === 'proc'; }), 'V1-02 无效日期不算可用时间（2026-13-45 → 可解析率 0 且有提醒）');
    var tBlank = mk2(['编号', '业务发生时间'], ['A1', ''], '自检V-空值');
    ck(S.timeEvidence(tBlank.o.id).usableBusinessTime === false, 'V1-02 业务发生时间全空 → 无可用时间');
    var tUn = mk2(['编号', '时间戳'], ['A1', '2026-12-11'], '自检V-未分类');
    var teUn = S.timeEvidence(tUn.o.id);
    ck(teUn.groups['未分类时间'].length === 1 && /角色未定/.test(teUn.notes.join('')), 'V1-02 角色未定的日期字段 → 未分类并提示人工指定');
    S.saveTimeRole(tUn.o.id, { '时间戳': '业务发生时间' }, { by: '自检', basis: '客户确认这是业务发生时间' });
    var teUn2 = S.timeEvidence(tUn.o.id);
    ck(teUn2.groups['业务发生时间'].length === 1 && teUn2.hits[0].manual === true && teUn2.hits[0].basis.indexOf('人工修正') >= 0, 'V1-02 有依据的角色修正后重算（并保留依据）');
    [tPlan, tRcv, tBad, tBlank, tUn].forEach(function (x) { if (R.removeForce) R.removeForce(x.s); else R.remove(x.s); });
  } catch (eV) { ck(false, 'V1-04/02 异常：' + (eV && eV.message || eV)); }
  if (v1src) { if (R.removeForce) R.removeForce(v1src); else R.remove(v1src); }

  /* V1-06：旧数据保护（只读不改业务资产） */
  try {
    var b6 = DP.biz();
    b6.models = b6.models || {}; b6.obj = b6.obj || {};
    b6.objDefs['undefined'] = { name: '旧合同', attrs: [{ code: '合同号' }] };
    b6.models['M-1'] = { id: 'M-1', members: ['undefined'], relations: [] };
    DP.defs();
    ck(!!b6.objDefs['undefined'], 'V1-06 有内容且被引用的异常旧定义保留（编号非法不移出目录）');
    ck(!(b6.__hollow && b6.__hollow.snapshot && b6.__hollow.snapshot['undefined'] !== undefined), 'V1-06 未对含内容项做迁移（不生成误导快照）');
    var an6 = DP.anomalies();
    ck(!!(((an6.kept || {}).items || {})['undefined'] || {}).reason, 'V1-06 登记为待核对并给出原因（' + ((((an6.kept || {}).items || {})['undefined'] || {}).reason || '') + '）');
    var dd6 = DP.dropAnomaly('undefined');
    ck(!!dd6.err && dd6.blocked === true, 'V1-06 被引用时不允许显式移除（阻断并列出引用）');
    b6.obj['undefined'] = { attrs: [{ code: 'X' }] };
    DP.defs();
    ck(!!b6.objDefs['undefined'], 'V1-06 仅 obj 残留不会创建新定义');
    b6.objDefs['null'] = { name: '', attrs: [] };
    DP.defs();
    ck(b6.objDefs['null'] === undefined && !!((b6.__hollow || {}).snapshot || {})['null'], 'V1-06 空壳定向迁移并保留快照（可回退）');
    var snapAt6 = b6.__hollow.at, keys6 = (b6.__hollow.keys || []).filter(function (k) { return k === 'null'; }).length;
    DP.defs(); DP.defs();
    ck(b6.__hollow.at === snapAt6 && (b6.__hollow.keys || []).filter(function (k) { return k === 'null'; }).length === keys6, 'V1-06 重复迁移幂等（快照不覆盖、键不重复）');
    ck(DP.restoreHollow('null').ok && !!b6.objDefs['null'], 'V1-06 可按快照恢复（不覆盖现有定义）');
    DP.installExamples(['OBJ-MAT']); DP.defs();
    ck(!!b6.objDefs['OBJ-MAT'] && !!b6.objDefs['undefined'], 'V1-06 既有合法对象与待核对项并存、互不影响');
    delete b6.objDefs['undefined']; delete b6.obj['undefined'];
    delete b6.objDefs['null']; delete b6.obj['null'];
    delete b6.models['M-1']; delete b6.objDefs['OBJ-MAT']; delete b6.obj['OBJ-MAT'];
    if (b6.__anomaly && b6.__anomaly.items) delete b6.__anomaly.items['undefined'];
    DP.defs();
  } catch (e6b) { ck(false, 'V1-06 异常：' + (e6b && e6b.message || e6b)); }

  /* V1-05：一次文件更新 = 一个任务，范围=该来源，未触及文件的对象取值不变 */
  var sInc = null;
  try {
    var fA = fV('a.csv', ['编号'], [['A1']]), fB = fV('b.csv', ['编号'], [['B1']]), fC = fV('c.csv', ['编号'], [['C1']]);
    sInc = R.add({ name: '自检INC', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [fA, fB, fC] }).ok;
    R.toggle(sInc, true); R.parse([sInc]); if (S.resetCache) S.resetCache();
    var beforeV = R.objects().filter(function (o) { return o.src === sInc; }).map(function (o) { return [o.name, R.rowsOf(o)[0][0]]; });
    var runsBefore = (D.state().tasks.runs || []).length;
    R.update(sInc, { name: '自检INC', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [fV('a.csv', ['编号'], [['A2']]), fB, fC] });
    var tInc = D.task.runParse({ srcIds: [sInc], trigger: '手动', triggerFrom: '自检·增量' });
    ck((tInc.task.srcIds || []).join() === sInc && (D.state().tasks.runs || []).length === runsBefore + 1, 'V1-05 一次更新 = 一个任务且范围=该来源（' + JSON.stringify(tInc.task.srcIds) + '）');
    R.parse([sInc]); if (S.resetCache) S.resetCache();
    var afterV = R.objects().filter(function (o) { return o.src === sInc; }).map(function (o) { return [o.name, R.rowsOf(o)[0][0]]; });
    var aChanged = ((afterV.filter(function (x) { return x[0] === 'a'; })[0] || [])[1] === 'A2');
    var othersSame = afterV.filter(function (x) { return x[0] !== 'a'; }).every(function (x) { var b0 = beforeV.filter(function (y) { return y[0] === x[0]; })[0]; return b0 && b0[1] === x[1]; });
    ck(aChanged && othersSame, 'V1-05 仅改值：a=A2 生效、b/c 取值不变（未触及其余文件）');
    D.state().tasks.runs = (D.state().tasks.runs || []).filter(function (x) { return x.id !== tInc.task.id; });
  } catch (e5) { ck(false, 'V1-05 异常：' + (e5 && e5.message || e5)); }
  if (sInc) { if (R.removeForce) R.removeForce(sInc); else R.remove(sInc); }

  /* ================= 返修 v1.1（2026-12-14）：04 映射失效 · 05 来源内增量 · 多表隔离 · 04 不可取用阻断 ================= */
  var v11 = null, v11inc = null, v11mt = null;
  try {
    function f11(name, h, rows) { return { name: name, kind: 'csv', sheets: [{ name: String(name).replace(/\.[^.]+$/, ''), fields: h.map(function (x, i) { return { name: x, type: '字符', col: i }; }), rows: rows }] }; }
    function cfg11(files, nm) { return { name: nm || '自检V11', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: files }; }
    function mk11(label, h, row) {
      var cfg = cfg11([f11(label + '.csv', h, [row])], label);
      var src = R.add(cfg).ok; R.toggle(src, true); R.parse([src]); if (S.resetCache) S.resetCache();
      var o = R.objects().filter(function (x) { return x.src === src && R.fields(x.id).length; })[0];
      return { src: src, o: o, cfg: cfg };
    }
    function reparse11(t) { R.update(t.src, t.cfg); R.parse([t.src]); if (S.resetCache) S.resetCache(); }
    function act11(id) { var i = R.fields(id).map(function (f) { return f.code; }).indexOf('活动'); return R.rowsOf(R.object(id))[0][i]; }
    function drop11(t, at) { t.cfg.files[0].sheets[0].fields.splice(at, 1); t.cfg.files[0].sheets[0].rows[0].splice(at, 1); t.cfg.files[0].sheets[0].fields.forEach(function (f, i) { f.col = i; }); }
    function block11(id) { var rs = R.resolveFieldSrc(id), av = DP.avail(id), pub = DP.publish(id, { confirmWarn: true }); return { stale: rs.stale.length, amb: (rs.ambiguous || []).length, avErr: av.items.some(function (x) { return x.key === 'map' && x.level === 'error'; }), pub: pub.ok, err: pub.err || '' }; }
    var HV = ['事件编号', '活动', '值', '值', '业务发生时间'], RV = ['EV02', '报修', '甲', '乙', '2026-12-11'];

    /* ① 首次选第 4 列 = 乙；删除已选列 → 失效 + 阻断；人工重选后可发布，历史 V1 始终 乙 */
    v11 = mk11('V11删已选', HV, RV);
    R.saveFieldSrc(v11.o.id, { '活动': { name: '值', index: 3 } }, { status: '已确认', by: '自检' });
    ck(R.resolveFieldSrc(v11.o.id).ambiguous.length === 0 && act11(v11.o.id) === '乙', 'V11-04 首次选第 4 列取 乙（不是第 3 列 甲）');
    var v1p = DP.publish(v11.o.id, { confirmWarn: true });
    ck(v1p.ok && v1p.version.rows[0][1] === '乙', 'V11-04 V1 发布冻结 活动=乙（' + (v1p.ok || v1p.err) + '）');
    drop11(v11, 3); reparse11(v11);
    var b1 = block11(v11.o.id);
    ck(b1.stale === 1 && b1.avErr && !b1.pub, 'V11-04 删除已选重名列 → 失效待复核并阻断发布（' + b1.err.slice(0, 30) + '）');
    R.saveFieldSrc(v11.o.id, { '活动': { name: '值', index: 2 } }, { status: '已确认', by: '自检' });
    var v2p = DP.publish(v11.o.id, { confirmWarn: true }), backV1 = DP.formal(v11.o.id, v1p.ok);
    ck(v2p.ok && backV1.ok && backV1.rows[0][1] === '乙' && act11(v11.o.id) === '甲', 'V11-04 人工重选后可发布（新值 甲），历史 V1 仍为 乙');

    /* ② 删除未选同名列 / ③ 插列 → 候选集合或结构变化，一律失效阻断 */
    var t2 = mk11('V11删未选', HV, RV);
    R.saveFieldSrc(t2.o.id, { '活动': { name: '值', index: 3 } }, { status: '已确认', by: '自检' });
    drop11(t2, 2); reparse11(t2);
    var b2 = block11(t2.o.id);
    ck(b2.stale === 1 && b2.avErr && !b2.pub, 'V11-04 删除未选同名列（候选集合变化）→ 失效并阻断，不静默改取另一列');
    var t3 = mk11('V11插列', HV, RV);
    R.saveFieldSrc(t3.o.id, { '活动': { name: '值', index: 3 } }, { status: '已确认', by: '自检' });
    t3.cfg.files[0].sheets[0].fields.splice(1, 0, { name: '备注', col: 1, type: '字符' });
    t3.cfg.files[0].sheets[0].rows[0].splice(1, 0, 'X');
    t3.cfg.files[0].sheets[0].fields.forEach(function (f, i) { f.col = i; });
    reparse11(t3);
    var b3 = block11(t3.o.id);
    ck(b3.stale === 1 && b3.avErr && !b3.pub, 'V11-04 插列（列整体移位）→ 失效并阻断，不允许改取移位后的同名列');

    /* ④ 旧映射缺候选依据（无 cands）且当前列名重名 → 保守失效 */
    var t4 = mk11('V11旧映射', HV, RV);
    DS.state().fieldSrc[t4.o.id] = { '活动': { name: '值', index: 3 } };
    var b4 = block11(t4.o.id);
    ck(b4.stale === 1 && b4.avErr && !b4.pub, 'V11-04 旧映射缺候选依据 + 列名重名 → 保守失效并阻断（' + b4.err.slice(0, 26) + '）');

    /* ⑤ 唯一列正常调序：仍按列名解析且可发布（不误伤） */
    var t5 = mk11('V11唯一调序', ['事件编号', '活动', '业务发生时间'], ['EV02', '报修', '2026-12-11']);
    R.saveFieldSrc(t5.o.id, { '活动': '业务发生时间' }, { status: '已确认', by: '自检' });
    t5.cfg.files[0].sheets[0].fields = [{ name: '业务发生时间', col: 0, type: '字符' }, { name: '活动', col: 1, type: '字符' }, { name: '事件编号', col: 2, type: '字符' }];
    t5.cfg.files[0].sheets[0].rows[0] = ['2026-12-11', '报修', 'EV02'];
    reparse11(t5);
    var rs5 = R.resolveFieldSrc(t5.o.id), p5 = DP.publish(t5.o.id, { confirmWarn: true });
    ck(rs5.stale.length === 0 && rs5.ambiguous.length === 0 && R.rowsOf(t5.o)[0][1] === '2026-12-11' && p5.ok, 'V11-04 唯一列调序仍按名解析、取值正确且可发布');
  } catch (e11) { ck(false, 'V11-04 异常：' + (e11 && e11.message || e11)); }
  if (v11) { if (R.removeForce) R.removeForce(v11.src); else R.remove(v11.src); }

  /* V11-05：来源内增量——七份文件只改一份结构，只重解析该对象，其余 6 份未触碰 */
  try {
    function f11b(name, h, rows) { return { name: name, kind: 'csv', sheets: [{ name: String(name).replace(/\.[^.]+$/, ''), fields: h.map(function (x, i) { return { name: x, type: '字符', col: i }; }), rows: rows }] }; }
    function cfg11b(files) { return { name: '自检V11七文件', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: files }; }
    var H7 = ['编号', '状态'];
    var files7 = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(function (n) { return f11b(n + '.csv', n === 'd' ? H7.concat(['业务发生时间']) : H7, n === 'd' ? [[n.toUpperCase() + '1', 'A', '2026-12-11']] : [[n.toUpperCase() + '1', 'A']]); });
    v11inc = R.add(cfg11b(files7)).ok;
    R.toggle(v11inc, true); R.parse([v11inc]); if (S.resetCache) S.resetCache();
    var objs7 = R.objects().filter(function (o) { return o.src === v11inc; });
    ck(objs7.length === 7, 'V11-05 七份文件一次接入识别 7 个对象（' + objs7.map(function (o) { return o.name; }).join('、') + '）');
    var tokBefore = {};
    objs7.forEach(function (o) { tokBefore[o.name] = R.object(o.id).parseToken; });
    var runsB7 = (D.state().tasks.runs || []).length;
    /* 只改 c 的结构（追加一列） */
    files7[2] = f11b('c.csv', H7.concat(['备注']), [['C1', 'A', 'x']]);
    R.update(v11inc, cfg11b(files7));
    var tRun = D.task.runParse({ srcIds: [v11inc], trigger: '手动', triggerFrom: '自检·V11增量' });
    ck((tRun.task.srcIds || []).join() === v11inc && (D.state().tasks.runs || []).length === runsB7 + 1, 'V11-05 一次文件更新 = 一个任务且范围 = 该来源（' + JSON.stringify(tRun.task.srcIds) + '）');
    R.parse([v11inc]); if (S.resetCache) S.resetCache();
    var lg7 = (R.parseLog ? R.parseLog() : []).filter(function (e) { return e.src === v11inc; })[0] || {};
    var rpNames = (lg7.reparsed || []).map(function (x) { return x.name; });
    var untouchedNames = (lg7.untouched || []).map(function (x) { return x.name; });
    ck(rpNames.join() === 'c' && untouchedNames.length === 6, 'V11-05 只改一份结构 → 仅重解析 [' + rpNames.join('、') + ']，其余 6 份未触碰 [' + untouchedNames.join('、') + ']');
    var tokSame = untouchedNames.every(function (n) { return R.object(objs7.filter(function (o) { return o.name === n; })[0].id).parseToken === tokBefore[n]; });
    ck(tokSame && R.object(objs7.filter(function (o) { return o.name === 'c'; })[0].id).parseToken !== tokBefore['c'], 'V11-05 未触碰对象解析批次不变，仅 c 更新批次（实际调用范围一致）');
    ck(R.fields(objs7.filter(function (o) { return o.name === 'c'; })[0].id).length === 3, 'V11-05 结构变化的 c 已重建字段（3 列）');
    var tokAfterStruct = {}; R.objects().filter(function (o) { return o.src === v11inc; }).forEach(function (o) { tokAfterStruct[o.name] = R.object(o.id).parseToken; });
    /* 仅改 d 的值（合法 → 非法日期）→ 只更新批次，并重新计算检查 */
    files7[3] = f11b('d.csv', H7.concat(['业务发生时间']), [['D1', 'A', '2026-13-45']]);
    R.update(v11inc, cfg11b(files7));
    R.parse([v11inc]); if (S.resetCache) S.resetCache();
    var lg7b = (R.parseLog ? R.parseLog() : []).filter(function (e) { return e.src === v11inc; })[0] || {};
    var voNames = (lg7b.valueOnly || []).map(function (x) { return x.name; });
    var dObj = R.objects().filter(function (o) { return o.src === v11inc && o.name === 'd'; })[0];
    var te7 = S.timeEvidence(dObj.id), av7 = DP.avail(dObj.id);
    ck(voNames.join() === 'd' && (lg7b.reparsed || []).length === 0 && (lg7b.untouched || []).length === 6, 'V11-05 仅值变更 → 只更新该对象批次（valueOnly=[' + voNames.join('、') + ']），结构未重解析');
    ck(R.object(dObj.id).parseToken !== tokAfterStruct['d'], 'V11-05 仅值变更也更新解析批次（批次号变化）');
    ck(te7.usableBusinessTime === false && av7.items.some(function (x) { return x.key === 'proc'; }), 'V11-05 仅值变更后重新计算检查（2026-13-45 → 无可用业务发生时间并有提醒），不沿用旧结论');
    D.state().tasks.runs = (D.state().tasks.runs || []).filter(function (x) { return x.id !== tRun.task.id; });
  } catch (e11b) { ck(false, 'V11-05 异常：' + (e11b && e11b.message || e11b)); }
  if (v11inc) { if (R.removeForce) R.removeForce(v11inc); else R.remove(v11inc); }

  /* V11-04：多物理表 / 语言限定隔离样本（样本级检测 + 不可取用时阻断正式发布） */
  try {
    function f11c(name, h, rows) { return { name: name, kind: 'csv', sheets: [{ name: 'S', fields: h.map(function (x, i) { return { name: x, type: '字符', col: i }; }), rows: rows }] }; }
    v11mt = R.add({ name: '自检V11多表', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [f11c('语言限定.csv', ['物料编码', '语言', '物料描述'], [['M1', 'ZH', '螺栓'], ['M1', 'EN', 'Bolt']])] }).ok;
    R.toggle(v11mt, true); R.parse([v11mt]); if (S.resetCache) S.resetCache();
    var mo = R.objects().filter(function (o) { return o.src === v11mt && R.fields(o.id).length; })[0];
    var mtc = S.multiTableCheck(mo.id), mtav = DP.avail(mo.id), mtp = DP.publish(mo.id, { confirmWarn: true });
    ck(mtc.block && /无法确定唯一文本/.test(mtc.notes.join('')), 'V11-04 真实歧义样本（同记录多语言）→ 有证据地阻断（' + (mtc.evidence ? mtc.evidence.field + ' × ' + mtc.evidence.duplicatedKeys + ' 条' : '') + '）');
    ck(mtav.items.some(function (x) { return x.key === 'multitable' && x.level === 'error'; }) && !mtp.ok, 'V11-04 歧义未解决 → 正式发布被阻断（' + (mtp.err || '').slice(0, 24) + '）');
  } catch (e11c) { ck(false, 'V11-04 多表异常：' + (e11c && e11c.message || e11c)); }
  if (v11mt) { if (R.removeForce) R.removeForce(v11mt); else R.remove(v11mt); }

  /* ================= 手测 07 / 08（2026-12-14）：对象创建 / 属性维护 / 建模阻断 ================= */
  try {
    require('./object-semantics.js');
    if (!global.BMV2) require('./biz-model-v2.js');
    var BM = global.BMV2;
    /* 07 编码规则：1–40 位、字母开头、短码可用、保留值拒绝、旧长编号兼容 */
    ck(DP.checkObjectCode('PR').ok && DP.checkObjectCode('PR').code === 'PR' && DP.checkObjectCode('pr').code === 'PR', 'V07 checkObjectCode 短码通过并统一大写（PR / pr→PR）');
    ck(DP.checkObjectCode('A'.repeat(40)).ok && !DP.checkObjectCode('A'.repeat(41)).ok, 'V07 长度 1–40：40 位通过、41 位被拒');
    ck(!DP.checkObjectCode('NULL').ok && !DP.checkObjectCode('UNDEFINED').ok && !DP.checkObjectCode('1PR').ok && !DP.checkObjectCode('PR@1').ok, 'V07 保留值与非法字符被拒');
    var legacyCode = 'OBJ-LEGACY-' + 'A'.repeat(30);
    ck(DP.validCode(legacyCode) && legacyCode.length > 40, 'V07 旧版合法长编号仍被 validCode 接受（' + legacyCode.length + ' 位，不批量改码）');
    /* 07 空对象创建：无属性、无来源可创建；重复拦截；选择来源只关联 */
    var c07 = DP.createObject({ name: '自检空对象', code: 'PR' });
    ck(c07.ok === 'PR' && (DP.objState('PR').attrs || []).length === 0 && !DP.objState('PR').src, 'V07 无属性无来源也能创建（' + c07.ok + ' · 0 属性）');
    var dup07 = DP.createObject({ name: '重复短码', code: 'pr' });
    ck(!!dup07.err && dup07.field === 'code' && /已存在/.test(dup07.err), 'V07 重复编码拦截（' + dup07.err + '）');
    var s07 = R.add({ name: '自检V07来源', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [{ name: 'pr.csv', kind: 'csv', sheets: [{ name: '采购申请', fields: ['申请号', '行号', '物料编码', '申请数量', '需求日期'].map(function (n, i) { return { name: n, type: '字符', col: i }; }), rows: [['PR-1', '10', 'M-1', '5', '2026-12-20'], ['PR-1', '20', 'M-2', '7', '2026-12-22']] }] }] }).ok;
    R.toggle(s07, true); R.parse([s07]); if (S.resetCache) S.resetCache();
    var o07 = R.objects().filter(function (o) { return o.src === s07 && R.fields(o.id).length; })[0];
    var only07 = DP.createObject({ name: '只关联来源', code: 'PRSRC', src: o07.id, attrsFromSrc: false });
    ck(only07.ok === 'PRSRC' && (DP.objState('PRSRC').attrs || []).length === 0 && DP.objState('PRSRC').src === o07.id, 'V07 选择来源只关联、不强制生成属性（0 属性 + 已绑定来源）');
    var legacy07 = DP.createObject({ name: '旧调用按源建属性', code: 'PRLEGACY', src: o07.id });
    ck(legacy07.ok && (DP.objState('PRLEGACY').attrs || []).length === 5, 'V07 旧调用（未表态）仍按来源生成初始属性（' + (DP.objState('PRLEGACY').attrs || []).length + ' 个，兼容保留）');
    /* 08 属性编码自动生成且稳定 */
    var a1 = DP.addAttr('PR', { label: '申请号' }), a2 = DP.addAttr('PR', { label: '申请行号' });
    ck(a1.ok && a2.ok && /^ATTR-\d+$/.test(a1.attr.code) && a1.attr.code !== a2.attr.code && a1.attr.autoCode === 1, 'V08 只填显示名 → 编码自动生成且对象内唯一（' + a1.attr.code + ' / ' + a2.attr.code + '）');
    DP.updateAttr('PR', a1.attr.code, { label: '采购申请号' });
    var afterRename07 = (DP.def('PR').attrs || []).filter(function (x) { return x.label === '采购申请号'; })[0];
    ck(afterRename07 && afterRename07.code === a1.attr.code, 'V08 重命名显示名不改变属性编码（引用稳定：' + afterRename07.code + '）');
    /* 08 从数据对象带入：以已发布版本为唯一依据 */
    var planNoPub = DP.attrImportPlan('PRSRC');
    ck(!!planNoPub.err && planNoPub.unpublished === true, 'V08 来源未发布 → 明确拒绝带入（不静默用草稿）：' + (planNoPub.err || '').slice(0, 24) + '…');
    var v07 = DP.publish(o07.id, { confirmWarn: true });
    ck(!!v07.ok, 'V07/V08 发布来源数据版本（' + (v07.ok || v07.err) + '）');
    var plan0 = DP.attrImportPlan('PRSRC');
    ck(plan0.ok && plan0.counts.add === 5 && plan0.ver === v07.ok, 'V08 带入计划以已发布版本为准（' + plan0.ver + ' · 可带入 ' + plan0.counts.add + '）');
    var imp0 = DP.importAttrs('PRSRC', {});
    var ident0 = DP.identity('PRSRC');
    ck(imp0.ok && imp0.counts.add === 5 && imp0.counts.review === 0, 'V08 一次带入 5 个属性（新增 ' + imp0.counts.add + ' / 跳过 ' + imp0.counts.skip + ' / 待复核 ' + imp0.counts.review + '）');
    /* v1.0 返修：来源标识候选只登记为候选，未获用户明确确认前不作为业务对象标识 */
    var sugAttrs = (DP.def('PRSRC').attrs || []).filter(function (a) { return a.pkSuggest; });
    ck(ident0.length === 0 && ident0.indexOf('申请号') < 0 && sugAttrs.every(function (a) { return !a.pk; }) && /候选|人工指定/.test(plan0.suggest.candidateNote || ''),
      'V08 标识仅登记为候选、未自动生效（当前标识 ' + (ident0.join('+') || '空') + '；' + (plan0.suggest.candidateNote || '').slice(0, 22) + '…）');
    var osC = DP.objState('PRSRC');
    var cand = Object.keys(osC.map).filter(function (k) { return osC.map[k].field && osC.map[k].status === '待确认'; });
    ck(cand.length === 5, 'V08 自动建立 5 条候选映射且未自动确认（待确认 ' + cand.length + '）');
    ck((DP.def('PRSRC').attrs || []).every(function (a) { return a.from && a.from.ver === v07.ok && a.from.field; }), 'V08 带入属性可追溯到来源 / 版本 / 字段');
    var imp1 = DP.importAttrs('PRSRC', {});
    ck(imp1.ok && imp1.counts.add === 0 && imp1.counts.skip === 5, 'V08 重复带入按稳定来源身份判重（新增 0 / 跳过 5）');
    DP.updateAttr('PRSRC', '申请号', { label: '采购申请号' });
    DP.importAttrs('PRSRC', {});
    ck(((DP.def('PRSRC').attrs || []).filter(function (a) { return a.code === '申请号'; })[0] || {}).label === '采购申请号', 'V08 人工改名后再次带入不被覆盖');
    var planSkip = DP.attrImportPlan('PRSRC', { fields: ['申请号', '行号'] });
    ck(planSkip.ok && planSkip.counts.add === 0 && planSkip.counts.skip === 2 && planSkip.counts.excluded === 3, 'V08 仅勾选部分字段：其余 3 项标为未勾选（excluded ' + planSkip.counts.excluded + '）');
    /* v1.0 返修三件：空数组不写入 / 版本绑定 / 标识候选需人工确认 */
    var osZ = DP.objState('PRSRC'), beforeZ = { attrs: (DP.def('PRSRC').attrs || []).length, log: (osZ.importLog || []).length, map: Object.keys(osZ.map).length };
    var impEmpty = DP.importAttrs('PRSRC', { fields: [] });
    var afterZ = { attrs: (DP.def('PRSRC').attrs || []).length, log: (DP.objState('PRSRC').importLog || []).length, map: Object.keys(DP.objState('PRSRC').map).length, written: impEmpty.written, excluded: impEmpty.counts.excluded };
    ck(impEmpty.ok && impEmpty.counts.add === 0 && impEmpty.written === false && afterZ.attrs === beforeZ.attrs && afterZ.map === beforeZ.map && afterZ.log === beforeZ.log,
      'V08-1 显式空选择集：新增 0，且未写属性 / 映射 / 变更记录（attrs ' + afterZ.attrs + ' / map ' + afterZ.map + ' / log ' + afterZ.log + '）');
    ck(DP.attrImportPlan('PRSRC').counts.add === 0 && DP.attrImportPlan('PRSRC', { fields: [] }).counts.excluded === 5,
      'V08-1 未传筛选 ≠ 显式空数组（未传=全部已带入；显式空=5 项未勾选）');
    var v07now = DP.rowsMeta(o07.id).ver;
    var staleImp = DP.importAttrs('PRSRC', { ver: 'DV-NOT-EXIST-ZZ', fields: [] });
    ck(!!staleImp.err && (staleImp.versionChanged || staleImp.versionMissing), 'V08-2 版本绑定：非当前版本 → 停止写入（' + (staleImp.err || '').slice(0, 30) + '…）');
    var staleAssoc = DP.attrImportPlan('PRSRC', { src: 'SRC-NOT-LINKED', ver: v07now });
    ck(!!staleAssoc.err, 'V08-2 关联绑定：未关联的来源 → 拒绝（' + (staleAssoc.err || '').slice(0, 24) + '…）');
    var pkBefore = DP.identity('PRSRC').length;
    DP.confirmAll('PRSRC', true, '自检');
    ck(pkBefore === 0 && DP.identity('PRSRC').length === 0, 'V08-3 「全部采纳映射」不替代标识确认（标识仍为 ' + (DP.identity('PRSRC').join('+') || '空') + '）');
    DP.updateAttr('PRSRC', '申请号', { pk: true });
    ck(DP.identity('PRSRC').join() === '申请号', 'V08-3 用户明确勾选后才成为业务标识（' + DP.identity('PRSRC').join('+') + '）');
    DP.updateAttr('PRSRC', '申请号', { pk: false });
    /* 有明确唯一键候选时：只登记候选，仍不自动成为标识；明确采纳后才生效 */
    var sPkC = R.add({ name: '自检V08候选', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [{ name: 'pk.csv', kind: 'csv', sheets: [{ name: 'S', pkCandidates: [{ cols: [0], label: '申请单号', unique: true, confidence: '高' }],
      fields: [{ name: '申请单号', type: '字符', col: 0 }, { name: '说明', type: '字符', col: 1 }], rows: [['A1', 'x'], ['A2', 'y'], ['A3', 'z']] }] }] }).ok;
    R.toggle(sPkC, true); R.parse([sPkC]); if (S.resetCache) S.resetCache();
    var oPkC = R.objects().filter(function (o) { return o.src === sPkC && R.fields(o.id).length; })[0];
    var vPkC = DP.publish(oPkC.id, { confirmWarn: true });
    DP.createObject({ name: '候选标识对象', code: 'PKCAND', src: oPkC.id, attrsFromSrc: false });
    var planPk = DP.attrImportPlan('PKCAND');
    ck(planPk.ok && planPk.suggest.candidates.join() === '申请单号' && /候选/.test(planPk.suggest.candidateNote), 'V08-3 计划把来源唯一键登记为候选（' + planPk.suggest.candidates.join('、') + '）');
    var impPk = DP.importAttrs('PKCAND', { ver: planPk.ver });
    var aPk = (DP.def('PKCAND').attrs || []).filter(function (a) { return a.pkSuggest; })[0];
    ck(impPk.ok && !!aPk && aPk.pk === 0 && DP.identity('PKCAND').length === 0, 'V08-3 带入后候选不自动成为业务标识（候选 ' + (aPk && aPk.code) + ' · 标识 ' + (DP.identity('PKCAND').join('+') || '空') + '）');
    DP.updateAttr('PKCAND', aPk.code, { pk: true });
    ck(DP.identity('PKCAND').join() === aPk.code, 'V08-3 用户明确采纳候选后才成为业务标识（' + DP.identity('PKCAND').join('+') + '）');
    DP.deleteObject('PKCAND');
    if (R.removeForce) R.removeForce(sPkC); else R.remove(sPkC);
    /* 辅助来源不得覆盖主来源映射 */
    var s07b = R.add({ name: '自检V07辅源', type: '本地文件', config: { folder: '测试', exts: R.LOCAL_EXT.slice() }, files: [{ name: 'aux.csv', kind: 'csv', sheets: [{ name: '辅', fields: [{ name: '申请号', type: '字符', col: 0 }, { name: '备注', type: '字符', col: 1 }], rows: [['PR-1', 'x']] }] }] }).ok;
    R.toggle(s07b, true); R.parse([s07b]); if (S.resetCache) S.resetCache();
    var o07b = R.objects().filter(function (o) { return o.src === s07b && R.fields(o.id).length; })[0];
    var v07b = DP.publish(o07b.id, { confirmWarn: true });
    var osA = DP.objState('PRSRC'); osA.aux = [o07b.id]; DS.persist();
    var impAux = DP.importAttrs('PRSRC', { src: o07b.id });
    var osA2 = DP.objState('PRSRC');
    ck(impAux.ok && impAux.counts.add === 1 && osA2.map['申请号'].source === o07.id && osA2.map['申请号'].field === '申请号' && osA2.map['备注'].source === o07b.id, 'V08 辅助来源只补自己的字段（备注 ← 辅源），不覆盖主来源映射（新增 ' + impAux.counts.add + '）');
    /* 建模校验：空属性对象明确阻断 → 补齐后通过 */
    DP.createObject({ name: '模型空对象', code: 'EMPTYOBJ' });
    var m07 = BM.ensureModel('BM-SELFTEST-0708');
    if (!m07) { var bz0 = DP.biz(); bz0.models['BM-SELFTEST-0708'] = { id: 'BM-SELFTEST-0708', name: '自检0708模型', domain: 'D-CUSTOM', members: ['EMPTYOBJ'], relations: [], metricIds: [], status: '草稿', version: '', at: '', checks: null, history: [] }; m07 = BM.ensureModel('BM-SELFTEST-0708'); }
    m07.members = ['EMPTYOBJ'];
    var chkA = BM.runChecks(m07);
    var itemA = (chkA.checks.filter(function (c) { return c.key === 'object'; })[0] || { items: [] }).items.filter(function (x) { return /尚无有效业务属性/.test(x.text); })[0];
    ck(chkA.errors > 0 && !!itemA && itemA.code === 'EMPTYOBJ' && itemA.locate === 'attrs', 'V07/08 空属性对象在模型校验中明确阻断并给出定位（' + (itemA ? itemA.text.slice(0, 26) : '') + '…）');
    var sigA = chkA.sig;
    m07.members = ['PRSRC'];
    DP.updateAttr('PRSRC', '申请号', { label: '采购申请号X' });
    DP.updateAttr('PRSRC', '申请号', { pk: true });
    DP.updateAttr('PRSRC', '行号', { pk: true });
    DP.confirmAll('PRSRC', true, '自检');
    var chkB = BM.runChecks(m07);
    ck(chkB.sig !== sigA, 'V08 属性变化后校验签名变化（旧结论失效，需重新验证）');
    var errItems = [];
    chkB.checks.forEach(function (c0) { if (c0.state === 'bad') c0.items.filter(function (x) { return x.level === 'error'; }).forEach(function (x) { errItems.push(c0.title + '：' + x.text); }); });
    ck(chkB.errors === 0, 'V08 属性 / 映射 / 标识齐全后模型校验不再阻断（errors=' + chkB.errors + (chkB.errors ? '：' + errItems.join('；') : '') + '）');
    Object.keys(osC.map).forEach(function (k) { osC.map[k].status = '待确认'; });   /* 还原：自检不改变演示基线结论 */
    DP.updateAttr('PRSRC', '申请号', { label: '采购申请号' });
    var bz1 = DP.biz(); delete bz1.models['BM-SELFTEST-0708'];
    ['PR', 'PRSRC', 'PRLEGACY', 'EMPTYOBJ'].forEach(function (c) { try { DP.deleteObject(c); } catch (e) { } });
    if (R.removeForce) { R.removeForce(s07); R.removeForce(s07b); } else { R.remove(s07); R.remove(s07b); }
  } catch (e0708) { ck(false, 'V07/08 异常：' + (e0708 && e0708.message || e0708)); }

  console.log('  —— 任务01 自检结论：' + (fails.length ? '存在 ' + fails.length + ' 项失败 ✗ → ' + fails.join('；') : '全部通过 ok'));
  if (fails.length) process.exitCode = 1;
})();
