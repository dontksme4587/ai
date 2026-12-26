/* ============================================================================
 * v0.30 · 业务模型管理（03）+ 业务指标管理（04）
 * 与数据接入/业务对象同一条链路：
 *   业务对象实例（已发布数据版本）
 *     → 关系真实匹配（不写死结果）
 *     → 六维验证（数据可用性/对象完整性/映射有效性/关系有效性/约束一致性/指标可计算性）
 *     → 模型版本发布（记录引用的数据版本与指标口径）
 *     → 指标自然语言定义 + 歧义确认 + 真实样本试算
 * ==========================================================================*/
(function (g) {
  'use strict';
  var DP = g.DP, U = g.U, DS = g.DS;
  var R = DS.reg;

  var ST = { model: '', relOpen: '', metricOpen: '', metricResult: {}, nl: '', nlDraft: null, trace: false, domain: '', rmCode: '', bmInst: null };
  /* 指标共建：共建区（B）与指标画布（C）共用同一会话；view 只决定挂载哪个组件 */
  ST.co = { view: 'cobuild', met: '', model: '', inst: null, snap: null };
  var PUB_BUSY = false;   /* 发布防双击：同一次发布写入完成前不接受第二次提交 */

  var DOMAINS = [
    { id: 'D-PUR', name: '采购域', desc: '采购执行、供应商与物料主数据', order: 1 },
    { id: 'D-PROD', name: '生产域', desc: '生产订单、工序与在制', order: 2 },
    { id: 'D-SALES', name: '销售域', desc: '客户、销售订单与交付', order: 3 },
    { id: 'D-INV', name: '库存域', desc: '库存、仓库与库位', order: 4 },
    { id: 'D-FIN', name: '财务域', desc: '应收应付、成本与资金', order: 5 },
    { id: 'D-CUSTOM', name: '企业自定义域', desc: '用户自定义业务领域', order: 9 }
  ];

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function biz() { return DP.biz(); }
  function now() { var d = new Date(), p = function (n) { return ('0' + n).slice(-2); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  function today() { return now().slice(0, 10); }
  function pct(n, d) { return d ? Math.round(n / d * 1000) / 10 : 0; }
  function idxOf(inst) { var m = {}; (inst.fields || []).forEach(function (f, i) { m[f.code] = i; }); return m; }
  function val(r, ix, code) { var i = ix[code]; return i === undefined ? '' : String(r[i] === undefined || r[i] === null ? '' : r[i]).trim(); }
  function num(v) { var x = parseFloat(String(v).replace(/,/g, '')); return isNaN(x) ? 0 : x; }
  function addDays(dateStr, n) { var d = new Date(dateStr + 'T00:00:00'); if (isNaN(d.getTime())) return dateStr; d.setDate(d.getDate() + n); var p = function (x) { return ('0' + x).slice(-2); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function daysBetween(a, b) { var x = new Date(a + 'T00:00:00'), y = new Date(b + 'T00:00:00'); if (isNaN(x.getTime()) || isNaN(y.getTime())) return null; return Math.round((y - x) / 86400000); }

  /* ---------------- 模型与关系默认定义 ---------------- */
  var REL_DEF = [
    { id: 'REL-PO-SUP', name: '采购订单归属于供应商', from: 'OBJ-PO', to: 'OBJ-SUP', card: 'N:1',
      joins: [{ l: '供应商编码', r: '供应商编码' }], constraint: '每张采购订单必须匹配到有效供应商',
      desc: '订单的供应方；用于交付表现、集中度与履约跟踪。' },
    { id: 'REL-ITEM-PO', name: '采购订单包含订单行', from: 'OBJ-POITEM', to: 'OBJ-PO', card: 'N:1',
      joins: [{ l: '采购订单号', r: '采购订单号' }], constraint: '订单行必须归属已存在的采购订单',
      desc: '订单与明细行的组成关系；金额、数量按行计算。' },
    { id: 'REL-ITEM-MAT', name: '订单行采购物料', from: 'OBJ-POITEM', to: 'OBJ-MAT', card: 'N:1',
      joins: [{ l: '物料编码', r: '物料编码' }], constraint: '订单行物料必须在物料主数据中存在',
      desc: '采购执行的物料维度；物料缺失会导致分析口径不完整。' },
    { id: 'REL-RCV-ITEM', name: '收货记录对应订单行', from: 'OBJ-RCV', to: 'OBJ-POITEM', card: 'N:1',
      joins: [{ l: '采购订单号', r: '采购订单号' }, { l: '订单行号', r: '订单行号' }], constraint: '收货记录必须对应订单行，且累计到货不超过订单数量',
      desc: '到货事实按订单行归集；用于交付与提前期计算。' },
    { id: 'REL-SUP-MAT', name: '供应商供应物料', from: 'OBJ-SUP', to: 'OBJ-MAT', card: 'N:M', via: 'OBJ-SUP-MAT',
      joins: [{ l: '供应商编码', r: '供应商编码' }, { l: '物料编码', r: '物料编码' }], constraint: '供货关系必须由实际采购记录支撑',
      desc: '由历史采购明细汇总出的供货关系，是供应商—物料网络。' }
  ];

  function ensureDomains() {
    var b = biz();
    if (!b.domains) b.domains = JSON.parse(JSON.stringify(DOMAINS));
    return b.domains.slice().sort(function (a, b2) { return (a.order || 9) - (b2.order || 9); });
  }
  function ensureModel(id) {
    var b = biz();
    if (!b.models) b.models = {};
    if (id) ST.model = id;
    if (!ST.model) ST.model = '';
    var m = b.models[ST.model];
    if (!m) return null;
    /* 采购执行模型作为可选样例：只在其被显式装入（或已持久化）时补齐示例关系，不自动创建 */
    if (m.id === 'BM-PROC' && !m.relations) m.relations = REL_DEF.map(function (r) { return JSON.parse(JSON.stringify(r)); });
    if (!m.members) m.members = [];
    if (!m.relations) m.relations = [];
    if (!m.history) m.history = [];
    if (!m.domain) m.domain = 'D-PUR';
    if (!m.metricIds) m.metricIds = ensureMetrics().map(function (x) { return x.id; });
    return m;
  }
  /* 显式装入示例：6 个示例业务对象 + 采购执行模型（可选样例，不自动创建） */
  function installExample() {
    DP.installExamples(DP.SAMPLE_CODES);
    var b = biz();
    b.models = b.models || {};
    if (!b.models['BM-PROC']) {
      b.models['BM-PROC'] = {
        id: 'BM-PROC', name: '采购执行模型', order: 1, domain: 'D-PUR',
        desc: '围绕采购执行主题，组织供应商、物料、采购订单、订单行、收货与供货关系，验证通过后可被知识图谱引擎引用。',
        members: ['OBJ-SUP', 'OBJ-MAT', 'OBJ-PO', 'OBJ-POITEM', 'OBJ-RCV', 'OBJ-SUP-MAT'],
        relations: REL_DEF.map(function (r) { return JSON.parse(JSON.stringify(r)); }),
        status: '草稿', version: '', at: '', checks: null, history: []
      };
    }
    DS.persist(); DS.bust();
    DS.audit('装入示例业务模型', 'BM-PROC 采购执行模型', '未选用', '已装入示例模型与 6 个示例业务对象（可选样例）');
    return { ok: 'BM-PROC' };
  }
  function saveModel() { DS.persist(); DS.bust(); }

  /* ---------------- 可靠提交（A1）----------------
   * 关键操作把「业务状态 + 成功记录」一起提交；底层写入失败必须整体回滚（含内存与引用），
   * 不先显示成功再消失，并为调用方保留输入与重试入口。 */
  function snapStore() {
    var b = biz(), s = DS.state();
    return {
      biz: JSON.stringify({ objDefs: b.objDefs, obj: b.obj, rels: b.rels, models: b.models, metrics: b.metrics,
        metricSeq: b.metricSeq, domains: b.domains, objGroups: b.objGroups }),
      pub: JSON.stringify(s.pub || {})
    };
  }
  function restoreStore(snap) {
    var b = biz(), s = DS.state(), v = JSON.parse(snap.biz);
    b.objDefs = v.objDefs; b.obj = v.obj; b.rels = v.rels; b.models = v.models; b.metrics = v.metrics;
    b.metricSeq = v.metricSeq; b.domains = v.domains; b.objGroups = v.objGroups;
    s.pub = JSON.parse(snap.pub);
    /* DEF 水合表随定义一起回滚：不留下「内存里有、存储里没有」的假对象 */
    Object.keys(DP.DEF).forEach(function (k) { if (!b.objDefs[k]) delete DP.DEF[k]; });
    Object.keys(b.objDefs).forEach(function (k) { DP.DEF[k] = b.objDefs[k]; });
    DS.bust(); if (DS.sem && DS.sem.resetCache) DS.sem.resetCache();
  }
  function commit(fn) {
    var snap = snapStore(), res;
    try { res = fn(); }
    catch (e) { restoreStore(snap); return { err: '操作失败：' + ((e && e.message) || e) + '（已回滚，请重试）', exception: true }; }
    if (res && res.err) { restoreStore(snap); return res; }
    var w = DS.persist();
    if (w && w.ok === false) {
      restoreStore(snap);
      return { err: '写入失败：' + (w.err || '本地存储不可用') + '（已回滚，未产生任何记录，请重试）', persist: true, write: w };
    }
    DS.bust();
    return res || { ok: true };
  }
  function modelById(id) { return biz().models[id] || null; }
  function domainName(id) { var d = ensureDomains().filter(function (x) { return x.id === id; })[0]; return d ? d.name : '未分域'; }
  function nextModelId() {
    var n = 1; while (biz().models['BM-C-' + ('000' + n).slice(-3)]) n++;
    return 'BM-C-' + ('000' + n).slice(-3);
  }
  function modelMetrics(m) {
    var all = ensureMetrics();
    if (!m) return [];
    /* 旧模型缺 metricIds：**不得默认为全库**（保留可核实的历史引用，不明引用另行提示复核） */
    if (!Array.isArray(m.metricIds)) return [];
    return all.filter(function (x) { return m.metricIds.indexOf(x.id) >= 0; });
  }
  /* 引用丢失：模型记录了该指标，但指标库已不存在 */
  function orphanMetricIds(m) {
    if (!m || !Array.isArray(m.metricIds)) return [];
    var all = ensureMetrics();
    return m.metricIds.filter(function (id) { return !all.some(function (x) { return x.id === id; }); });
  }
  function legacyMetricModel(m) { return !!(m && m.metricIds === undefined); }

  /* ---------------- 关系真实匹配 ---------------- */
  /* 关系观测结果的可读摘要：方向 + 两端分布（1 对 1 / 1 对多 / 无对应 / 空键，共 N）。
   * 这些数字是**当前数据事实**，不是关系合格与否的结论。 */
  function relDistText(label, d) {
    if (!d || d.total === null || d.total === undefined) return label + '：不可用（null）';
    return label + ' 共 ' + d.total + ' 条＝1 对 1 ' + d.one + ' / 1 对多 ' + d.many + ' / 无对应 ' + d.none + ' / 空键 ' + d.missingKey;
  }
  function relDiagText(d, brief) {
    if (!d) return '';
    var card = d.card || '';
    var dir = card ? ('基数 ' + card + '：' + (card === 'N:1' ? '起点多 : 终点一（起点行须对应唯一终点行）' : (card === '1:N' ? '起点一 : 终点多（终点行须对应唯一起点行）' : (card === '1:1' ? '两端都须唯一' : '多对多（经中间对象按事实校验）')))) : '未声明基数';
    var a = relDistText('（起点）', d.from), b = relDistText('（终点）', d.to);
    return brief ? '；' + dir + '；' + a + '；' + b : dir + '；' + a + '；' + b;
  }
  function keyOf(inst, row, fields) {
    var ix = idxOf(inst);
    return fields.map(function (f) { return val(row, ix, f); }).join('|');
  }
  /* 当前数据观测的一句话摘要（校验区 / 关系明细 / 快照说明共用）：两端覆盖 + 多候选 / 未命中 / 空键，
   * 并单独标出与用户声明不一致之处。只陈述事实：不给合格结论，缺数据写未取得，零命中明确写 0。 */
  function obsFactsText(r) {
    var d = (r && r.diagnosis) || null;
    if (!d) return '当前数据观测未取得';
    if (d.from && d.from.total === null) return '当前数据观测未取得（取数不可用）';
    function side(label, x) {
      if (!x || x.total === null || x.total === undefined) return label + '未取得';
      if (x.total === 0) return label + '当前 0 条记录';
      var hit = (x.one || 0) + (x.many || 0), extra = [];
      if (x.many) extra.push('多候选 ' + x.many);
      if (x.none) extra.push('未命中 ' + x.none);
      if (x.missingKey) extra.push('空键 ' + x.missingKey);
      return label + '覆盖 ' + hit + '/' + x.total + (extra.length ? '（' + extra.join('、') + '）' : '');
    }
    var t = side('起点', d.from) + ' · ' + side('终点', d.to);
    var mism = [];
    if (d.requiredFrom === true && d.from && d.from.none) mism.push('起点已声明「必须有对应」，当前 ' + d.from.none + ' 条未命中');
    if (d.requiredTo === true && d.to && d.to.none) mism.push('终点已声明「必须有对应」，当前 ' + d.to.none + ' 条未命中');
    if (mism.length) t += '；与声明不一致（声明保留、不阻断发布）：' + mism.join('；');
    return t;
  }
  /* 基数含义（声明层）的一句话解释：用于关系表单，不掺入当前数据观测 */
  function cardHint(card) {
    return card === 'N:1' ? 'N:1＝起点多 : 终点一（业务上每个起点行对应唯一终点行）'
      : (card === '1:N' ? '1:N＝起点一 : 终点多（业务上每个终点行对应唯一起点行）'
        : (card === '1:1' ? '1:1＝两端都唯一' : (card === 'N:M' ? 'N:M＝多对多（经关系对象按事实观测）' : '未声明基数')));
  }
  /* 关系状态的中性文案：定义失效 / 取数不可读 才是指向问题的状态；observed 只说明「已按当前数据观测」。 */
  function relStatusLabel(st) {
    return st === 'blocked' ? '定义失效' : (st === 'unknown' ? '取数不可读'
      : (st === 'observed' ? '已按当前数据观测' : (st === 'warn' ? '已按当前数据观测' : (st === 'pass' ? '无需说明的观测' : '观测状态未标记'))));
  }

  /* ---------------- 业务关系语义（可选 · 可复用 · 带版本） ----------------
   * 语义定义是「可复用的业务含义」；模型里的连线只是引用它（模型内连线 ID 独立，同名不自动合并）。
   * 英文编码只用于内部识别与互操作，界面一律用业务语言（label / inverseLabel）。
   * 未映射照样建模、保存与发布；这里不做实体合并、不生成因果事实。 */
  var SEM_CATEGORIES = [
    { id: 'composition', name: '组成 / 归属' }, { id: 'reference', name: '引用' }, { id: 'type', name: '类型扩展' },
    { id: 'causal', name: '因果' }, { id: 'correlation', name: '相关' }, { id: 'association', name: '一般关联' },
    { id: 'dependency', name: '依赖' }, { id: 'temporal', name: '时间先后' }, { id: 'rule', name: '规则适用' },
    { id: 'identity', name: '同一实体' }, { id: 'custom', name: '企业自定义' }
  ];
  /* 初始词汇（可扩展）。transitive / symmetric 未声明一律 null：只有用户明确指定才改变。
   * inference 默认关闭，ruleRef 为空：本轮没有可执行规则，不显示「已启用推理」。 */
  var SEM_SEED = [
    { typeId: 'SEM-HAS', version: 'V1', label: '包含', inverseLabel: '是其组成部分', base: 'has', inverse: 'isPartOf', category: 'composition',
      note: '整体包含构成部分；默认不跨层传递，不推数量、所有权或权限。' },
    { typeId: 'SEM-REF', version: 'V1', label: '引用', inverseLabel: '被引用', base: 'references', inverse: 'referencedBy', category: 'reference',
      note: '有方向的引用；被引用方是独立主体，不因引用而归属。' },
    { typeId: 'SEM-EXT', version: 'V1', label: '扩展', inverseLabel: '被扩展', base: 'extendedBy', inverse: 'extends', category: 'type',
      note: '仅用于确有继承定义的类型；分级标签、临时业务身份不能直接当作子类。' },
    { typeId: 'SEM-CAUSE', version: 'V1', label: '导致', inverseLabel: '由…引起', base: 'cause', inverse: 'isEffectOf', category: 'causal',
      note: '只记录因果主张与依据；反向读法不颠倒因果，禁止仅由时间先后或共同出现认定因果。' },
    { typeId: 'SEM-POS', version: 'V1', label: '正相关', inverseLabel: '正相关（同向）', base: 'positiveCorrelation', inverse: 'positiveCorrelation', category: 'correlation',
      note: '在给定样本、口径与方法下同向变化；不可传递，不升级为因果。' },
    { typeId: 'SEM-NEG', version: 'V1', label: '负相关', inverseLabel: '负相关（反向）', base: 'negativeCorrelation', inverse: 'negativeCorrelation', category: 'correlation',
      note: '在给定样本、口径与方法下反向变化；与正相关各自描述符号，并非互为逆关系。' },
    { typeId: 'SEM-ASSOC', version: 'V1', label: '关联', inverseLabel: '关联（对称）', base: 'associatedWith', inverse: 'associatedWith', category: 'association',
      symmetric: true, note: '一般关联；只有「关联」一词时按此处理，不擅自认定为包含。' },
    { typeId: 'SEM-DEP', version: 'V1', label: '依赖', inverseLabel: '', base: 'dependsOn', inverse: '', category: 'dependency',
      note: '依赖路径用于追溯影响；不单独推出原因。' },
    { typeId: 'SEM-PREC', version: 'V1', label: '先于', inverseLabel: '后于', base: 'precedes', inverse: 'follows', category: 'temporal',
      note: '时间先后需要时间依据，不单独推出原因。' },
    { typeId: 'SEM-REG', version: 'V1', label: '规定', inverseLabel: '受…规定', base: 'regulates', inverse: 'isRegulatedBy', category: 'rule',
      note: '规则适用对象；需要适用范围与生效时间。' },
    { typeId: 'SEM-SAME', version: 'V1', label: '同一实体', inverseLabel: '同一实体（对称）', base: 'sameAs', inverse: 'sameAs', category: 'identity',
      symmetric: true, note: '相同编码只给候选，不自动合并实体、数据或权限。' }
  ];
  function ensureSemantics() {
    var b = biz();
    if (!b.relSemantics) b.relSemantics = JSON.parse(JSON.stringify(SEM_SEED));
    return b.relSemantics;
  }
  function semList() {
    return ensureSemantics().slice().sort(function (a, b2) {
      var ca = SEM_CATEGORIES.findIndex(function (x) { return x.id === a.category; });
      var cb = SEM_CATEGORIES.findIndex(function (x) { return x.id === b2.category; });
      return (ca - cb) || String(a.label).localeCompare(String(b2.label));
    });
  }
  function semById(typeId, version) {
    return ensureSemantics().filter(function (s) { return s.typeId === typeId && (!version || s.version === version); })[0] || null;
  }
  function semCatName(id) { var c = SEM_CATEGORIES.filter(function (x) { return x.id === id; })[0]; return c ? c.name : '未分类'; }
  function semTri(v) { return v === true ? true : (v === false ? false : null); }
  function semText(sem) {
    if (!sem) return '未声明（保留业务原话）';
    return (sem.label || '') + (sem.inverseLabel ? ' ⇄ ' + sem.inverseLabel : '') + (sem.status === 'candidate' ? '（候选）' : '');
  }
  /* 进入变更判定：类型 ID、版本、方向、有效含义与范围（改正向名称也要能生成新版本） */
  function semSig(sem) {
    if (!sem) return 'none';
    return [sem.typeId || '', sem.version || '', sem.base || '', sem.inverse || '', sem.label || '', sem.inverseLabel || '',
      (sem.domain || []).join('+'), (sem.range || []).join('+'),
      sem.symmetric === true ? '1' : (sem.symmetric === false ? '0' : '-'),
      sem.transitive === true ? '1' : (sem.transitive === false ? '0' : '-'),
      sem.inference === true ? '1' : '0', sem.ruleRef || '', JSON.stringify(sem.scope || null), sem.status || ''].join('~');
  }
  function normalizeSemantic(input) {
    if (!input) return null;
    var def = semById(input.typeId, input.version) || {};
    var out = {
      typeId: String(input.typeId || def.typeId || ''),
      version: String(input.version || def.version || 'V1'),
      label: String(input.label || def.label || ''),
      inverseLabel: input.inverseLabel !== undefined ? String(input.inverseLabel || '') : String(def.inverseLabel || ''),
      base: input.base !== undefined ? String(input.base || '') : String(def.base || ''),
      inverse: input.inverse !== undefined ? String(input.inverse || '') : String(def.inverse || ''),
      domain: (input.domain || def.domain || []).slice(),
      range: (input.range || def.range || []).slice(),
      symmetric: semTri(input.symmetric !== undefined ? input.symmetric : def.symmetric),
      transitive: semTri(input.transitive !== undefined ? input.transitive : def.transitive),
      inference: input.inference === true,
      ruleRef: input.ruleRef || null,
      scope: input.scope ? JSON.parse(JSON.stringify(input.scope)) : null,
      status: input.status === 'candidate' ? 'candidate' : 'adopted'
    };
    if (!out.typeId) return null;
    return out;
  }
  /* 必需性三态的统一取值：true 必须有对应、false 允许为空、null 未声明（旧数据/旧证据无依据按未知） */
  function triOf(v) { return v === true ? true : (v === false ? false : null); }
  /* 关系检查分两层，互不混用：
   *   ① 定义是否可用（error）：端点对象、关联字段引用、关系对象字段是否失效，取数是否可读；
   *   ② 当前数据观测（info）：命中几条、覆盖多少、反向是否唯一、与声明的必需性是否一致。
   * 第 ② 层只是事实，不评价关系对错，也不阻断建立、保存、模型校验与发布（方向补充 v1.6）。 */
  function relCheck(rel, opt) {
    var from = DP.inst(rel.from, opt), to = DP.inst(rel.to, opt);
    var out = { id: rel.id, name: rel.name, from: rel.from, to: rel.to, card: rel.card, rows: from.rows.length, matched: 0, unmatched: 0, rate: 0, orphan: [], dup: 0, error: '', sample: [], diagnosis: null };
    /* 直接关系的两侧分布：以该端记录为分母，按对端命中条数互斥分为 one / many / none / missingKey，总和＝total。
     * 取数不可用时一律为 null（不补零）。many 是事实数量，不判对错。 */
    /* 声明三态原样输出：true 必须有对应、false 允许为空、null 未声明（旧证据无依据时按 null 未知） */
    var diag = { status: 'unknown', kind: 'declared-vs-observed', card: rel.card || '',
      requiredFrom: triOf(rel.requiredFrom), requiredTo: triOf(rel.requiredTo),
      from: { total: null, one: null, many: null, none: null, missingKey: null },
      to: { total: null, one: null, many: null, none: null, missingKey: null }, issues: [] };
    out.diagnosis = diag;
    function issue(code, level, text, samples, extra) {
      var it = { code: code, level: level, text: text, samples: samples || [] };
      if (extra) Object.keys(extra).forEach(function (k) { it[k] = extra[k]; });
      diag.issues.push(it);
    }
    function finish() {
      var err = diag.issues.filter(function (x) { return x.level === 'error'; });
      var obs = diag.issues.filter(function (x) { return x.level !== 'error'; });
      /* blocked＝定义失效（必须处理）；observed＝定义可用、只带当前数据事实；pass＝无需要说明的事实 */
      diag.status = err.length ? 'blocked' : (obs.length ? 'observed' : 'pass');
      out.error = err.length ? err[0].text : '';
      return out;
    }
    if (!DP.def(rel.from) || !DP.def(rel.to)) { issue('MISSING_ENDPOINT', 'error', '关系两端的业务对象不存在'); diag.status = 'blocked'; out.error = '关系两端的业务对象不存在'; return out; }
    if (from.err || to.err) { issue('DATA_UNAVAILABLE', 'error', '关系两端取数失败：' + (from.err || to.err)); diag.status = 'unknown'; out.error = '关系两端取数失败：' + (from.err || to.err); return out; }
    if (!rel.joins || !rel.joins.length || rel.joins.some(function (j) { return !j.l || !j.r; })) { issue('NO_JOIN', 'error', '尚未配置关联字段（空行 / 隐式首列不生效）'); diag.status = 'blocked'; out.error = '尚未配置关联字段'; return out; }
    /* 某一端当前 0 条记录：这是数据事实，不阻断（关系定义照常保留，观测写「当前 0 条」） */
    if (!from.rows.length || !to.rows.length) issue('EMPTY_SIDE', 'info', '当前数据：起点 ' + from.rows.length + ' 条 / 终点 ' + to.rows.length + ' 条（某端暂无记录，匹配情况暂时无法观测）', []);
    var fidx = idxOf(from);
    var lFields = rel.joins.map(function (j) { return j.l; });
    var rFields = rel.joins.map(function (j) { return j.r; });

    /* N:M 经关系对象：用关系对象的事实校验两端覆盖，不绑定具体采购对象 */
    if (rel.via && DP.def(rel.via)) {
      var via = DP.inst(rel.via, opt), vix = idxOf(via), tix0 = idxOf(to), pix = idxOf(from);
      var lf = rel.joins.map(function (j) { return j.l; });
      var rf = rel.joins.map(function (j) { return j.r; });
      var fromFields = lf.filter(function (f) { return pix[f] !== undefined; });
      var toFields = rf.filter(function (f) { return tix0[f] !== undefined; });
      var viaFields = fromFields.concat(toFields);
      var viaMissing = viaFields.filter(function (f) { return vix[f] === undefined; });
      if (!fromFields.length || !toFields.length) { issue('VIA_NO_JOIN', 'error', 'N:M 关系缺少起点或终点关联字段'); diag.status = 'blocked'; out.error = 'N:M 关系缺少起点或终点关联字段'; return out; }
      if (viaMissing.length) { issue('VIA_MISSING_FIELD', 'error', '关系对象 ' + rel.via + ' 缺少关联字段：' + viaMissing.join('、')); diag.status = 'blocked'; out.error = '关系对象 ' + rel.via + ' 缺少关联字段：' + viaMissing.join('、'); return out; }
      var fromSet = {}, toSet = {}, pair = {};
      from.rows.forEach(function (r) { fromSet[keyOf(from, r, fromFields)] = 1; });
      to.rows.forEach(function (r) { toSet[keyOf(to, r, toFields)] = 1; });
      via.rows.forEach(function (r) {
        var lk = fromFields.map(function (f) { return val(r, vix, f); }).join('|');
        var rk = toFields.map(function (f) { return val(r, vix, f); }).join('|');
        if (lk && rk) pair[lk + '::' + rk] = 1;
      });
      Object.keys(pair).forEach(function (k) {
        var parts = k.split('::');
        if (fromSet[parts[0]] && toSet[parts[1]]) out.matched++;
        else { out.unmatched++; if (out.sample.length < 5) out.sample.push(k.replace('::', ' / ')); }
      });
      out.rows = via.rows.length; out.rate = pct(out.matched, out.rows);
      out.via = rel.via; out.viaRows = via.rows.length; out.viaMatched = out.matched; out.viaRate = out.rate;
      diag.kind = 'N:M（经中间对象 ' + rel.via + '）';
      diag.from = { total: from.rows.length, one: null, many: null, none: null, missingKey: null };
      diag.to = { total: to.rows.length, one: null, many: null, none: null, missingKey: null };
      if (out.unmatched) issue('VIA_UNMATCHED', 'info', '观测：N:M 经关系对象，' + out.unmatched + ' / ' + out.rows + ' 条关系记录的一端对象当前不存在（按事实观测，不判关系合格与否）', (out.sample || []).slice(0, 3));
      if (!via.rows.length) issue('VIA_EMPTY', 'info', '当前数据：关系对象「' + ((DP.def(rel.via) || {}).name || rel.via) + '」暂无记录，N:M 的两端对应暂时无法观测', []);
      return finish();
      if (!out.rows) out.error = '关系对象实例为空，无法验证 N:M';
      else if (out.unmatched) out.error = out.unmatched + ' 条关系记录的两端对象不存在';
      return out;
    }
    var miss = lFields.filter(function (f) { return fidx[f] === undefined; }).concat(rFields.filter(function (f) { return idxOf(to)[f] === undefined; }));
    if (miss.length) { issue('MISSING_KEY_FIELD', 'error', '关联字段在当前结构中不存在：' + miss.join('、') + '（字段引用失效，需重新选择关联字段）'); diag.status = 'blocked'; out.error = '关联字段不存在：' + miss.join('、'); return out; }

    var tix = idxOf(to);
    /* 复合键按字段元组比较；任一字段为空 → 该行不参与互配（空键不互配）；值按字符串原样比较（保留前导零） */
    function tup(ix, row, fields) {
      var ks = fields.map(function (f) { return val(row, ix, f); });
      if (ks.some(function (x) { return x === ''; })) return null;
      return ks.join('\u0001');
    }
    function disp(k) { return k === null ? '（空键）' : k.split('\u0001').join('|'); }
    function identOfRow(objCode, ix, row) {
      var idf = DP.identity(objCode);
      if (idf.length) return idf.map(function (c) { return val(row, ix, c); }).join('|');
      var fs = (DP.inst(objCode, {}).fields || [])[0];
      return fs ? val(row, ix, fs.code) : '';
    }
    var toIdx = {}, fromIdx = {}, rightDup = 0, leftDup = 0;
    diag.to.total = to.rows.length; diag.from.total = from.rows.length;
    diag.to.one = 0; diag.to.many = 0; diag.to.none = 0; diag.to.missingKey = 0;
    diag.from.one = 0; diag.from.many = 0; diag.from.none = 0; diag.from.missingKey = 0;
    to.rows.forEach(function (r) {
      var k = tup(tix, r, rFields);
      if (k === null) { diag.to.missingKey++; return; }
      if (toIdx[k]) rightDup++; else toIdx[k] = [];
      toIdx[k].push(r);
    });
    from.rows.forEach(function (r) {
      var k = tup(fidx, r, lFields);
      if (k === null) { diag.from.missingKey++; return; }
      if (fromIdx[k]) leftDup++; else fromIdx[k] = [];
      fromIdx[k].push(r);
    });
    /* 两侧分布（互斥：one / many / none / missingKey，总和＝total） */
    var toManySample = [], fromManySample = [], noneSample = [];
    from.rows.forEach(function (r) {
      var k = tup(fidx, r, lFields);
      if (k === null) return;
      var n = (toIdx[k] || []).length;
      if (n === 0) { diag.from.none++; if (noneSample.length < 5) noneSample.push(disp(k)); }
      else if (n === 1) diag.from.one++;
      else { diag.from.many++; if (toManySample.length < 3) toManySample.push({ key: disp(k), n: n, from: identOfRow(rel.from, fidx, r), to: (toIdx[k] || []).slice(0, 3).map(function (x) { return identOfRow(rel.to, tix, x); }) }); }
    });
    to.rows.forEach(function (r) {
      var k = tup(tix, r, rFields);
      if (k === null) return;
      var n = (fromIdx[k] || []).length;
      if (n === 0) diag.to.none++;
      else if (n === 1) diag.to.one++;
      else { diag.to.many++; if (fromManySample.length < 3) fromManySample.push({ key: disp(k), n: n, to: identOfRow(rel.to, tix, r), from: (fromIdx[k] || []).slice(0, 3).map(function (x) { return identOfRow(rel.from, fidx, x); }) }); }
    });
    out.matched = diag.from.one + diag.from.many;
    out.unmatched = diag.from.none + diag.from.missingKey;
    out.sample = noneSample.slice(0, 5);
    out.rate = pct(out.matched, from.rows.length);
    out.dup = rightDup;
    /* 方向与基数决定「哪一端在业务上应当唯一」：N:1 是每个起点行对应唯一终点行；1:N 反之；1:1 两端都唯一。
     * 当前数据出现一对多 / 多对一，只作为观测事实列出，不作为错误，也不改写用户声明的方向与基数。 */
    var card = rel.card || 'N:1';
    var toMustOne = (card === 'N:1' || card === '1:1');
    var fromMustOne = (card === '1:N' || card === '1:1');
    if (toMustOne && diag.from.many > 0) {
      issue('TARGET_MULTI', 'info', '观测：' + diag.from.many + ' 条「' + ((DP.def(rel.from) || {}).name || rel.from) + '」按当前键命中多条「' + ((DP.def(rel.to) || {}).name || rel.to) + '」（声明为 ' + card + '：业务上每行应对应唯一终点）。计算时不取第一条、不静默去重。', toManySample);
    }
    if (fromMustOne && diag.to.many > 0) {
      issue('SOURCE_MULTI', 'info', '观测：' + diag.to.many + ' 条「' + ((DP.def(rel.to) || {}).name || rel.to) + '」按当前键命中多条「' + ((DP.def(rel.from) || {}).name || rel.from) + '」（声明为 ' + card + '：业务上每行应对应唯一起点）。', fromManySample);
    }
    if (diag.from.missingKey > 0 || diag.to.missingKey > 0) {
      issue('MISSING_KEY_ROWS', 'info', '观测：存在键为空的记录（起点 ' + diag.from.missingKey + ' 条 / 终点 ' + diag.to.missingKey + ' 条）。空键不互配，这些记录不计入命中。', []);
    }
    /* 声明与观测分开：必需性三态是用户的业务声明，当前数据是否满足只是观测，不一致也不阻断建立与发布 */
    if (reqTri(rel.requiredFrom) === 'true' && diag.from.none > 0) {
      issue('DECLARED_FROM_UNMATCHED', 'info', '观测：已声明「起点必须有对应终点」，当前有 ' + diag.from.none + ' 条起点记录没有对应终点（示例 ' + noneSample.slice(0, 3).join('、') + '）。声明保留不改，数据未到位或关系语义需调整由你判断。', noneSample.slice(0, 3));
    }
    if (reqTri(rel.requiredTo) === 'true' && diag.to.none > 0) {
      issue('DECLARED_TO_UNMATCHED', 'info', '观测：已声明「终点必须有对应起点」，当前有 ' + diag.to.none + ' 条终点记录没有对应起点。声明保留不改，不阻断发布。', []);
    }
    if (reqTri(rel.requiredFrom) === 'unset' && diag.from.none > 0) {
      issue('OBSERVED_FROM_UNMATCHED', 'info', '观测：起点『' + ((DP.def(rel.from) || {}).name || rel.from) + '』有 ' + diag.from.none + ' 条没有对应终点；该端未声明必需性（按未声明处理，不推断）。', noneSample.slice(0, 3), { side: 'from' });
    }
    if (reqTri(rel.requiredTo) === 'unset' && diag.to.none > 0) {
      issue('OBSERVED_TO_UNMATCHED', 'info', '观测：终点『' + ((DP.def(rel.to) || {}).name || rel.to) + '』有 ' + diag.to.none + ' 条没有对应起点；该端未声明必需性（按未声明处理，不推断）。', [], { side: 'to' });
    }
    if (rel.via) {
      var via = DP.inst(rel.via, opt), vix = idxOf(via);
      var pairs = {};
      via.rows.forEach(function (r) {
        var s = val(r, vix, rel.joins[0].l), m = val(r, vix, rel.joins[1].l);
        if (s && m) pairs[s + '|' + m] = 1;
      });
      var hit = 0;
      from.rows.forEach(function (r) {
        var s = val(r, fidx, rel.joins[0].l), m = val(r, fidx, rel.joins[1].l);
        if (pairs[s + '|' + m]) hit++;
      });
      out.via = rel.via; out.viaRows = via.rows.length; out.viaMatched = hit; out.viaRate = pct(hit, from.rows.length);
      if (hit < from.rows.length) issue('VIA_COVERAGE', 'info', '观测：N:M 经中间对象，起点 ' + (from.rows.length - hit) + ' / ' + from.rows.length + ' 条未在「' + ((DP.def(rel.via) || {}).name || rel.via) + '」中出现（按事实观测，不判关系合格与否）', []);
    }
    return finish();
  }

  /* ---------------- 约束检查（真实计算） ---------------- */
  /* 约束一致性必须与本次校验同一组输入：正式校验传入正式实例，不再固定读草稿 */
  function dupCheck(code, inst0) {
    var inst = inst0 || DP.inst(code), ix = idxOf(inst), pk = DP.identity(code);
    var seen = {}, dup = 0, sample = [];
    inst.rows.forEach(function (r) {
      var k = pk.map(function (f) { return val(r, ix, f); }).join('|');
      if (!k.replace(/\|/g, '')) return;
      if (seen[k]) { dup++; if (sample.length < 3) sample.push(k); } else seen[k] = 1;
    });
    return { dup: dup, sample: sample, rows: inst.rows.length };
  }
  function rcvOverQty(rcv, item) {
    var rix = idxOf(rcv), iix = idxOf(item), qty = {};
    item.rows.forEach(function (r) { qty[val(r, iix, '采购订单号') + '|' + val(r, iix, '订单行号')] = num(val(r, iix, '订单数量')); });
    var acc = {}, over = [], orphan = 0;
    rcv.rows.forEach(function (r) {
      var k = val(r, rix, '采购订单号') + '|' + val(r, rix, '订单行号');
      if (qty[k] === undefined) { orphan++; return; }
      acc[k] = (acc[k] || 0) + num(val(r, rix, '到货数量'));
    });
    Object.keys(acc).forEach(function (k) { if (qty[k] !== undefined && acc[k] > qty[k] + 0.0001) over.push({ key: k, got: acc[k], order: qty[k] }); });
    return { over: over, orphan: orphan, rows: rcv.rows.length };
  }

  /* ---------------- 指标定义与计算 ---------------- */
  var MET_DEF = [
    {
      id: 'MET-ONTIME', name: '供应商准时交付率', nl: '统计过去90天内，各供应商按计划交期完成交货的订单行比例。',
      grain: '供应商', time: '近 90 天（以数据最新订单日期为基准）',
      numerator: '准时交付的订单行数', denominator: '已交付订单行数',
      deps: ['OBJ-POITEM.供应商编码', 'OBJ-POITEM.计划交期', 'OBJ-POITEM.实际到货日期', 'OBJ-POITEM.到货数量', 'OBJ-POITEM.订单数量', 'REL-PO-SUP'],
      filters: '订单日期在窗口内；仅统计已交付订单行',
      ambiguities: [
        { key: 'partial', q: '部分交付是否算准时？', options: ['按实际到货日期判断，部分到货也算准时', '必须全部到货且不晚于计划交期'], answer: null },
        { key: 'notdue', q: '尚未到期的订单行是否纳入分母？', options: ['不纳入，仅统计已交付', '纳入，未到期视为未准时'], answer: null }
      ],
      status: '待确认', at: ''
    },
    {
      id: 'MET-LEAD', name: '平均采购提前期', nl: '按供应商统计采购订单从下单到实际到货的平均天数。',
      grain: '供应商', time: '近 12 个月（以数据最新订单日期为基准）',
      numerator: '实际到货日期 − 订单日期（天）', denominator: '已交付订单行数',
      deps: ['OBJ-POITEM.供应商编码', 'OBJ-POITEM.订单日期', 'OBJ-POITEM.计划交期', 'OBJ-POITEM.实际到货日期', 'REL-PO-SUP'],
      filters: '仅统计已交付订单行；剔除倒挂（到货早于下单）异常',
      ambiguities: [
        { key: 'start', q: '提前期从哪一天起算？', options: ['订单日期（实际下单）', '计划交期（要求到货）'], answer: null }
      ],
      status: '待确认', at: ''
    },
    {
      id: 'MET-AMOUNT', name: '采购金额（按供应商）', nl: '统计过去12个月各供应商的采购金额，按订单数量乘以单价汇总。',
      grain: '供应商', time: '近 12 个月（以数据最新订单日期为基准）',
      numerator: 'Σ 订单数量 × 单价(元)', denominator: '—（汇总型指标）',
      deps: ['OBJ-POITEM.供应商编码', 'OBJ-POITEM.订单数量', 'OBJ-POITEM.单价(元)', 'OBJ-POITEM.订单日期', 'REL-PO-SUP'],
      filters: '订单日期在窗口内；金额单位统一 CNY',
      ambiguities: [
        { key: 'undelivered', q: '未交货订单是否计入采购金额？', options: ['计入（按下单口径）', '不计入（仅已到货）'], answer: null }
      ],
      status: '待确认', at: ''
    }
  ];
  /* 指标库：**不自动填充**空库（模板定义与已存指标分离）。示例仅在用户显式「装入示例指标」时创建；
   * 旧数据（已存指标）保持原样，只补齐必要字段。 */
  function ensureMetrics() {
    var b = biz();
    if (!b.metrics) b.metrics = [];
    b.metrics.forEach(function (m) {
      if (m.enabled === undefined) m.enabled = true;
      if (m.specRev === undefined) m.specRev = 0;
    });
    return b.metrics;
  }
  function installMetricExamples() {
    var b = biz(), added = 0;
    MET_DEF.forEach(function (d) {
      if (!b.metrics.some(function (m) { return m.id === d.id; })) { b.metrics.push(JSON.parse(JSON.stringify(d))); added++; }
    });
    b.metricSeeded = true;
    saveModel();
    DS.audit('装入示例指标', '业务指标库', String(b.metrics.length - added), '新增示例 ' + added + ' 个（可选样例，不自动填充）');
    return { ok: added };
  }
  /* 指标编码：持久递增分配，删除中间或最后一项都不复用、不截断、不撞历史 ID */
  function nextMetricId() {
    var b = biz();
    var used = {}; (b.metrics || []).forEach(function (x) { used[x.id] = 1; });
    var n = Math.max(Number(b.metricSeq) || 0, 0) + 1, out;
    do { out = 'MET-C-' + ('000' + n).slice(-3); n++; } while (used[out]);
    b.metricSeq = n - 1;
    return out;
  }
  /* 安全创建：三处入口（表单 / 自然语言 / 复制）共用；不复制任何现存指标作底稿 */
  function createMetric(def) {
    def = def || {};
    var name = String(def.name || '').trim();
    if (!name) return { err: '指标名称不能为空', field: 'name' };
    var b = biz();
    var id = def.id || nextMetricId();
    if (b.metrics.some(function (x) { return x.id === id; })) return { err: '指标编码 ' + id + ' 已存在' };
    var m = {
      id: id, name: name,
      nl: String(def.nl || ''), grain: String(def.grain || ''), time: String(def.time || ''),
      numerator: String(def.numerator || ''), denominator: String(def.denominator || ''), filters: String(def.filters || ''),
      deps: def.deps ? def.deps.slice() : [], ambiguities: def.ambiguities || [],
      status: '待确认', at: '', enabled: true, template: def.template || '',
      spec: def.spec ? JSON.parse(JSON.stringify(def.spec)) : null, specRev: 0, lastSample: null,
      origin: def.origin || 'manual', createdAt: now()
    };
    /* 写入失败：整体回滚（指标、编码序、审计与选择态），不留半条数据；调用方保留输入并提示重试。
     * 注意：变更必须在 commit 内部发生，回滚点才是「变更前」。 */
    var w = commit(function () { b.metrics.push(m); });
    if (w.err) return w;
    DS.audit('新建业务指标', id + ' ' + name, '—', '来源 ' + m.origin + ' · 待确认口径' + (m.nl ? '' : ' · 业务定义待补充'));
    return { ok: id, metric: m };
  }
  function metricById(id) { return ensureMetrics().filter(function (m) { return m.id === id; })[0]; }

  /* ============================================================================
   * 指标可执行口径（spec）与通用计算引擎（09）
   * - 口径全部来自用户按业务名称选择的 对象 / 关联 / 时间字段 / 起止 / 过滤 / 分组 / 公式；
   *   不写死任何对象、供应商、90 天、人民币，也不套用「第一个模板」。
   * - 试算（草稿）与模型校验（正式）共用同一实现，只有取数来源不同。
   * ==========================================================================*/
  var SPEC_BASES = {
    rcv: { key: 'rcv', label: '按收货记录', desc: '每条有效收货记录算一个样本：收货日期不晚于计划交期即达标；统计对象＝收货记录。' },
    due: { key: 'due', label: '按到期订单行', desc: '每条到期订单行算一个样本：交期内累计有效收货量达到订购量才算达标；统计对象＝订单行。' }
  };
  var SPEC_KINDS = { rate: '比率型（达标数 / 样本数）', avg: '平均型（起止日期差）', amount: '汇总型（数值 × 单价，含单位与币种）' };
  function objAttrs(code) {
    var os = DP.objState(code);
    return (os.attrs || []).filter(function (a) { return a.status !== '停用'; }).map(function (a) { return a.code; });
  }
  function metricObjects() {
    return DP.defs().filter(function (c) { var d = DP.def(c); return d && d.status !== '停用'; })
      .map(function (c) { return { code: c, name: (DP.def(c) || {}).name || c }; });
  }
  /* 可用业务关系：平台预设 + 各模型里已配置的关系（供口径编辑器「从已有关系选用」） */
  function allRelations() {
    var out = (REL_DEF || []).map(function (r) { return { id: r.id, name: r.name, from: r.from, to: r.to, joins: r.joins, card: r.card, scope: '平台预设' }; });
    Object.keys(biz().models || {}).forEach(function (mid) {
      ((biz().models[mid] || {}).relations || []).forEach(function (r) {
        if (!out.some(function (x) { return x.id === r.id; })) out.push({ id: r.id, name: r.name, from: r.from, to: r.to, joins: r.joins, card: r.card, scope: '模型 ' + mid });
      });
    });
    return out;
  }
  /* 口径完整性：缺什么列什么（不猜测、不套模板） */
  function specMissing(spec) {
    var miss = [];
    if (!spec) return ['尚未配置可执行口径'];
    if (!spec.kind || !SPEC_KINDS[spec.kind]) miss.push('计算类型（比率 / 平均 / 汇总）');
    if (!spec.object || !DP.def(spec.object)) miss.push('统计对象');
    if (!spec.timeField) miss.push('入窗时间字段');
    if (!spec.from || !spec.to) miss.push('统计起止（含首尾）');
    /* 比率型：必须有基准与达标判定所需的关联/字段；平均型、汇总型按各自必要配置（不套用固定基准） */
    if (spec.kind === 'rate') {
      if (!spec.basis || !SPEC_BASES[spec.basis]) miss.push('计算基准（按收货记录 / 按到期订单行）');
      else if (spec.basis === 'rcv') {
        if (!spec.link || !spec.link.other || !DP.def(spec.link.other)) miss.push('关联订单行对象');
        if (!spec.link || !(spec.link.pairs || []).length) miss.push('关联字段（如 订单号 + 行号 复合键）');
        if (!spec.cmpField) miss.push('达标对比字段（关联对象的计划交期）');
      } else {
        if (!spec.link || !spec.link.other || !DP.def(spec.link.other)) miss.push('关联收货记录对象');
        if (!spec.link || !(spec.link.pairs || []).length) miss.push('关联字段（如 订单号 + 行号 复合键）');
        if (!spec.qtyField) miss.push('订购数量字段');
        if (!spec.rcvQtyField) miss.push('收货数量字段');
        if (!spec.rcvDateField) miss.push('收货日期字段');
      }
    }
    if (spec.kind === 'avg' && (!spec.avgFrom || !spec.avgTo)) miss.push('平均型起止日期字段');
    if (spec.kind === 'amount' && (!spec.amountField || !spec.priceField)) miss.push('汇总型数值字段与单价字段');
    if (spec.kind === 'amount' && !spec.currency) miss.push('汇总型币种');
    if (spec.kind === 'amount' && !spec.unit) miss.push('汇总型单位');
    return miss;
  }
  function specConfirmReady(m) {
    if (!m) return { ok: false, missing: ['指标不存在'] };
    var miss = [];
    if (!String(m.nl || '').trim()) miss.push('业务定义（按什么统计 / 看哪段时间 / 怎样算达标 / 哪些不计）');
    /* 已保存完整计算图（共建区）的新定义以计算图为准，不再要求旧口径字段；旧口径指标沿用原判定 */
    if (m.core && m.core.model && g.MetricCore && g.MetricContract) {
      var ins = g.MetricCore.inspect(m.core.model);
      (ins.errors || []).forEach(function (e) { miss.push('口径：' + (e.message || e.code || '结构有误')); });
      (ins.needs || []).forEach(function (n) { miss.push('口径缺：' + (n.name || n.node || '字段')); });
      if (m.core.model.pendingRule) miss.push('口径：业务原话尚未对齐成可执行运算');
      var gw = firstWindow(m.core.model);
      if (gw && gw.unresolved) miss.push('时间依据（已选期间「' + (gw.label || '') + '」：' + winGapWhy(gw) + '）');
      return { ok: !miss.length, missing: miss };
    }
    miss = miss.concat(specMissing(m.spec));
    return { ok: !miss.length, missing: miss };
  }
  function specFormulaText(spec) {
    /* 无定义或未选计算类型时不派生公式，避免出现 undefined 字段 */
    if (!spec || !spec.kind || !SPEC_KINDS[spec.kind]) return '（尚未配置可执行口径）';
    var oname = (DP.def(spec.object) || {}).name || spec.object || '（未选对象）';
    var other = (DP.def((spec.link || {}).other) || {}).name || (spec.link || {}).other || '（未选关联对象）';
    var win = '入窗 ' + (spec.timeField || '—') + ' ∈ [' + (spec.from || '—') + ', ' + (spec.to || '—') + ']（含首尾）';
    var flt = (spec.filters || []).map(function (f) { return '本对象 ' + f.field + ' ' + f.op + ' ' + f.value; })
      .concat((spec.otherFilters || []).map(function (f) { return other + ' ' + f.field + ' ' + f.op + ' ' + f.value; }));
    var g = spec.groupBy ? ('按 ' + (spec.groupSide === 'other' ? other + ' 的 ' : '') + spec.groupBy + ' 分组') : '不分组（整体）';
    var tail = '；' + win + '；' + g + (flt.length ? '；排除 ' + flt.join('，') : '') + '；缺关键证据的样本记「待核实」，不计入分子分母。';
    if (spec.kind === 'rate') {
      var core = spec.basis === 'rcv'
        ? ('达标 = ' + spec.timeField + ' ≤ ' + other + '·' + spec.cmpField + '（分子＝达标记录数，分母＝可判定记录数）')
        : (spec.basis === 'due'
          ? ('达标 = ' + other + ' 中「' + spec.rcvDateField + ' ≤ ' + spec.timeField + '」的累计 ' + spec.rcvQtyField + ' ≥ ' + spec.object + '·' + spec.qtyField + '（分子＝达标订单行数，分母＝可判定订单行数）')
          : '（尚未选择计算基准：按收货记录＝每条收货记录判定；按到期订单行＝交期内累计收货量判定）');
      return '按 ' + ((SPEC_BASES[spec.basis] || {}).label || '（未选基准）') + '（' + oname + '）：' + core + tail;
    }
    if (spec.kind === 'avg') return '平均型（' + oname + '）：' + spec.avgTo + ' − ' + spec.avgFrom + ' 的平均天数' + tail;
    if (!spec.amountField) return '汇总型（' + oname + '）：尚未选择汇总字段' + tail;
    return '汇总型（' + oname + '）：Σ ' + spec.amountField + (spec.priceField ? ' × ' + spec.priceField : '') + '（单位 ' + (spec.unit || '—') + ' · 币种 ' + (spec.currency || '—') + '）' + tail;
  }
  function metricAnchor(m) { return ((m || {}).spec || {}).to || today(); }
  function filterPass(row, ix, list) {
    for (var k = 0; k < (list || []).length; k++) {
      var f = list[k], i = ix[f.field];
      if (i === undefined) return { ok: false, reason: '条件字段「' + f.field + '」在当前结构中不存在' };
      var v = val(row, ix, f.field), vs = String(f.value || '').split(',').map(function (x) { return x.trim(); });
      if (f.op === 'in' && vs.indexOf(v) < 0) return { ok: false, reason: f.field + ' 不在 ' + f.value };
      if (f.op === 'notin' && vs.indexOf(v) >= 0) return { ok: false, reason: f.field + ' 属于 ' + f.value };
      if (f.op === 'eq' && v !== String(f.value)) return { ok: false, reason: f.field + ' ≠ ' + f.value };
      if (f.op === 'ne' && v === String(f.value)) return { ok: false, reason: f.field + ' = ' + f.value };
    }
    return { ok: true };
  }
  /* ============================================================================
   * 通用指标计算引擎（09 返修版 · 试算与正式校验共用同一实现）
   * 相对返修前的变化（逐条对应复核项）：
   *   1) 先按「实际所选版本」核对口径用到的全部字段（含分组 / 过滤 / 日期 / 数量 / 币种 / 汇率 / 两端键），
   *      缺列、失效、未映射一律点名阻断，不再把结构缺失当成「零达标」（缺订购量列不得返回 0/3）；
   *   2) 关联键不唯一时不得取首个候选：按歧义记未知并说明原因，歧义样本不进分子分母；
   *      到期口径要求每条有效收货先归入**唯一**订单行再累计，禁止同批收货交叉充抵多条订单行；
   *      复合键按字段元组比较，空键不互配，键值按字符串原样比较（保留前导零）；
   *   3) 未知项能确认归属的归入相应分组（该组结果为「—」），无法归属单列；
   *   4) 排除 / 未知明细给出各自粒度的记录标识与来源版本（收货凭证按记录号，不拿日期充当 ID）；
   *   5) 金额逐笔折算后汇总（每 1 原币折多少目标币，可指定方向），缺依据 / 非法汇率 / 币种不明阻断并定位；
   *      保留精度（不逐行取整），并标明原值、汇率、折算值与方向。
   * ==========================================================================*/
  function hasField(ix, code) { return !!(ix && code && ix[code] !== undefined); }
  function isDateLike(v) { return !!v && /^\d{4}-\d{2}-\d{2}/.test(String(v).trim()); }
  function isNumLike(v) { return v !== '' && v !== undefined && v !== null && !isNaN(parseFloat(String(v).replace(/,/g, ''))); }
  /* 记录标识按对象自身标识（末级兜底为第一列），保证排除/未知可定位到原始凭证 */
  function identOf(objCode, row, ix) {
    if (!row) return '（记录）';
    var idf = DP.identity(objCode);
    if (idf.length) return idf.map(function (c) { return val(row, ix, c); }).join('|');
    var fs = (DP.inst(objCode, {}).fields || [])[0];
    return fs ? val(row, ix, fs.code) : '（记录）';
  }
  /* 口径用到的字段角色清单：对象 / 字段 / 角色（用于按实际版本核对，不猜测） */
  function specFieldRoles(spec) {
    var roles = [], other = (spec.link || {}).other || '';
    function add(objCode, code, role) { if (objCode && code) roles.push({ obj: objCode, field: code, role: role }); }
    add(spec.object, spec.timeField, '入窗时间字段');
    add(spec.groupSide === 'other' ? other : spec.object, spec.groupBy, '分组属性');
    add(spec.object, spec.avgFrom, '平均起算日期');
    add(spec.object, spec.avgTo, '平均截止日期');
    add(spec.object, spec.amountField, '数值字段');
    add(spec.object, spec.priceField, '单价字段');
    add(spec.object, spec.currencyField, '币种字段');
    add(spec.object, spec.rateField, '折算依据字段');
    (spec.filters || []).forEach(function (f) { add(spec.object, f.field, '本对象过滤字段'); });
    if (spec.basis === 'rcv') add(other, spec.cmpField, '达标对比字段');
    if (spec.basis === 'due') {
      add(spec.object, spec.qtyField, '订购数量字段');
      add(other, spec.rcvQtyField, '收货数量字段');
      add(other, spec.rcvDateField, '收货日期字段');
    }
    (spec.otherFilters || []).forEach(function (f) { add(other, f.field, '关联对象过滤字段'); });
    (spec.link && spec.link.pairs || []).forEach(function (p) { add(spec.object, p.l, '本端关联键'); add(other, p.r, '对端关联键'); });
    return roles;
  }
  function calcMetric(m, opt) {
    opt = opt || {};
    if (!m) return { err: '指标不存在' };
    if (m.enabled === false) return { err: '指标已停用，不能试算' };
    if (m.status !== '已确认') return { err: '口径未确认：请先核对业务定义与可执行口径并确认', needConfirm: true };
    var spec = m.spec || null, miss = specMissing(spec);
    if (miss.length) return { err: '可执行口径不完整：' + miss.join('、'), specMissing: miss };
    var pub = (opt.source === 'formal'), pins = opt.ver || {};
    var iopt = pub ? { source: 'formal', ver: pins } : {};
    var inst = DP.inst(spec.object, iopt);
    if (inst.err) return { err: inst.err, formal: pub, src: inst.src, blocked: true };
    var ixo = idxOf(inst);
    var pairs = ((spec.link || {}).pairs || []).slice();
    var otherCode = (spec.link || {}).other || '';
    var oInst = null, ox = null;
    if (otherCode) {
      if (!DP.def(otherCode)) return { err: '可执行口径的关联对象不存在：' + otherCode, blocked: true, formal: pub };
      oInst = DP.inst(otherCode, iopt);
      if (oInst.err) return { err: oInst.err, formal: pub, src: oInst.src, blocked: true };
      ox = idxOf(oInst);
    }
    /* ① 字段核对：按实际所选版本逐个核对口径用到的字段；缺列 / 失效 / 未映射 → 点名阻断 */
    var fm = [];
    specFieldRoles(spec).forEach(function (r) {
      if (r.obj !== spec.object && r.obj !== otherCode) { fm.push(r.role + '「' + r.field + '」指向的对象 ' + r.obj + ' 不在本口径内'); return; }
      var ix = (r.obj === otherCode) ? ox : ixo;
      if (!hasField(ix, r.field)) {
        var onm = (DP.def(r.obj) || {}).name || r.obj;
        fm.push(r.role + '「' + r.field + '」在' + onm + '（' + r.obj + '）的实际结构中不存在或未映射');
      }
    });
    fm = fm.filter(function (x, i) { return fm.indexOf(x) === i; });
    if (fm.length) return { err: '口径用到的字段在当前结构中不完整：' + fm.join('；') + '（已阻断，未按零出数）', fieldsMissing: fm, blocked: true, formal: pub };
    var objLabel = (DP.def(spec.object) || {}).name || spec.object;
    var otherLabel = otherCode ? ((DP.def(otherCode) || {}).name || otherCode) : '';
    /* ② 关联索引：复合键按字段元组比较；任一键为空 → 该记录不互配（保留前导零，按字符串比较） */
    function kOf(ix, row, side) {
      if (!pairs.length) return '';
      var ks = pairs.map(function (p) { return val(row, ix, side === 'l' ? p.l : p.r); });
      if (ks.some(function (x) { return x === ''; })) return null;
      return ks.join('\u0001');
    }
    var otherByKey = {}, thisByKey = {};
    if (otherCode) {
      oInst.rows.forEach(function (r) { var k = kOf(ox, r, 'r'); if (!k) return; (otherByKey[k] = otherByKey[k] || []).push(r); });
      inst.rows.forEach(function (r) { var k = kOf(ixo, r, 'l'); if (!k) return; (thisByKey[k] = thisByKey[k] || []).push(r); });
    }
    function otherForKey(row) {
      if (!otherCode) return { one: null };
      var k = kOf(ixo, row, 'l');
      if (k === null) return { missingKey: true };
      var c = otherByKey[k] || [];
      if (!c.length) return { none: true, key: k };
      if (c.length > 1) return { many: c.length, key: k };
      return { one: c[0] };
    }
    /* 来源版本（草稿/正式分别取对应口径），用于追溯 */
    var trSrc = {};
    function trace(side, row, ixOf) {
      var objCode = side === 'this' ? spec.object : otherCode;
      if (trSrc[side] === undefined) {
        var si = side === 'this' ? inst : oInst;
        var s = (si && si.src) || '', mt = s ? DP.rowsMeta(s) : {};
        trSrc[side] = { src: s, ver: pins[s] || (pub ? ((mt || {}).ver || '（无版本）') : '草稿') };
      }
      return { id: identOf(objCode, row, ixOf), obj: objCode, objName: (DP.def(objCode) || {}).name || objCode,
        src: trSrc[side].src, ver: trSrc[side].ver };
    }
    function why(t, reason) { return { id: t.id, obj: t.obj, objName: t.objName, src: t.src, ver: t.ver, reason: reason }; }
    var groups = {}, order = [];
    function G(k) { if (!groups[k]) { groups[k] = { key: k, num: 0, den: 0, unknown: 0, sum: 0, n: 0, value: 0, samples: [] }; order.push(k); } return groups[k]; }
    var unknown = [], excluded = [], rowsIn = 0, rowsWin = 0, ambiguous = 0, conversions = [];
    /* 分组键：能确认归属的（含日期为空的未知项）都要归组，避免整体未知与分组对不齐 */
    function groupKeyOf(row, orow) {
      if (!spec.groupBy) return '（整体）';
      if (spec.groupSide === 'other') {
        if (!otherCode) return '（无法归属：未配置关联对象）';
        if (!orow) return '（无法归属）';
        return val(orow, ox, spec.groupBy) || '（未映射）';
      }
      return val(row, ixo, spec.groupBy) || '（未映射）';
    }
    if (spec.kind === 'rate' && spec.basis === 'rcv') {
      inst.rows.forEach(function (r) {
        rowsIn++;
        var cnt = otherCode ? otherForKey(r) : { one: null };
        var g = G(groupKeyOf(r, cnt.one || (cnt.many ? null : (cnt.none ? null : null))));
        var tf = val(r, ixo, spec.timeField);
        if (!tf) { g.unknown++; unknown.push(why(trace('this', r, ixo), '缺「' + spec.timeField + '」，无法判断是否在窗口内')); return; }
        if (!isDateLike(tf)) { g.unknown++; unknown.push(why(trace('this', r, ixo), '「' + spec.timeField + '」不是有效日期（' + tf + '）')); return; }
        if (tf < spec.from || tf > spec.to) return;
        rowsWin++;
        var f1 = filterPass(r, ixo, spec.filters);
        if (!f1.ok) { excluded.push(why(trace('this', r, ixo), '本对象条件：' + f1.reason)); return; }
        if (otherCode) {
          if (cnt.missingKey) { g.unknown++; unknown.push(why(trace('this', r, ixo), '关联键为空（' + pairs.map(function (p) { return p.l; }).join('+') + '），不参与互配')); return; }
          if (cnt.many) { ambiguous++; g.unknown++; unknown.push(why(trace('this', r, ixo), '按当前关联键命中 ' + cnt.many + ' 条' + otherLabel + '，无法唯一确定达标基准（不取首个候选）')); return; }
          if (cnt.none) { g.unknown++; unknown.push(why(trace('this', r, ixo), '关联不到' + otherLabel + '（键 ' + cnt.key + '）')); return; }
        }
        var orow = cnt.one;
        if (otherCode) {
          var f2 = filterPass(orow, ox, spec.otherFilters);
          if (!f2.ok) { excluded.push(why(trace('other', orow, ox), '关联对象条件：' + f2.reason)); return; }
        }
        var due = otherCode ? val(orow, ox, spec.cmpField) : '';
        if (!due) { g.unknown++; unknown.push(why(trace('other', orow, ox), '关联记录缺「' + spec.cmpField + '」')); return; }
        if (!isDateLike(due)) { g.unknown++; unknown.push(why(trace('other', orow, ox), '关联记录「' + spec.cmpField + '」不是有效日期（' + due + '）')); return; }
        g.den++;
        var ok = tf <= due;
        if (ok) g.num++;
        if (g.samples.length < 12) g.samples.push({ id: identOf(spec.object, r, ixo), ok: ok, detail: spec.timeField + '=' + tf + ' ≤ ' + spec.cmpField + '=' + due });
      });
    } else if (spec.kind === 'rate') {
      /* 到期口径：每条有效收货先归入唯一订单行再累计（禁止交叉充抵）；再按「交期内累计有效收货量 ≥ 订购量」判定 */
      if (!otherCode) return { err: '到期口径需要配置关联收货记录对象', blocked: true };
      var qtyByLine = {}, repRcv = {}, rcvUnknown = {}, lineAmb = {}, lineKeyOf = {};
      oInst.rows.forEach(function (rr) {
        var k = kOf(ox, rr, 'r');
        if (k === null) return;
        var cands = thisByKey[k] || [];
        if (!cands.length) return;
        var f2 = filterPass(rr, ox, spec.otherFilters);
        if (!f2.ok) { excluded.push(why(trace('other', rr, ox), '关联对象条件：' + f2.reason)); return; }
        var rid = identOf(otherCode, rr, ox);
        var d = val(rr, ox, spec.rcvDateField);
        if (!d || !isDateLike(d)) { cands.forEach(function (lr) { rcvUnknown[lr] = '收货 ' + rid + ' 缺或无效「' + spec.rcvDateField + '」，不能假定准时或迟到'; }); return; }
        var qv = val(rr, ox, spec.rcvQtyField);
        if (!isNumLike(qv)) { cands.forEach(function (lr) { rcvUnknown[lr] = '收货 ' + rid + ' 的「' + spec.rcvQtyField + '」缺值或非数（' + qv + '）'; }); return; }
        if (cands.length > 1) {
          ambiguous++;
          cands.forEach(function (lr) { lineAmb[lr] = '收货 ' + rid + ' 按当前键命中 ' + cands.length + ' 条订单行，无法唯一归属（禁止同一批收货交叉充抵多条订单行）'; });
          return;
        }
        var lr = cands[0];
        if (!repRcv[lr]) repRcv[lr] = rr;
        var lk = kOf(ixo, lr, 'l');
        lineKeyOf[lr] = lk;
        if (d <= val(lr, ixo, spec.timeField)) qtyByLine[lk] = (qtyByLine[lk] || 0) + num(qv);
      });
      inst.rows.forEach(function (r) {
        rowsIn++;
        var g = G(groupKeyOf(r, repRcv[r] || null));
        var plan = val(r, ixo, spec.timeField);
        if (!plan) { g.unknown++; unknown.push(why(trace('this', r, ixo), '缺「' + spec.timeField + '」，无法判断是否在窗口内')); return; }
        if (!isDateLike(plan)) { g.unknown++; unknown.push(why(trace('this', r, ixo), '「' + spec.timeField + '」不是有效日期（' + plan + '）')); return; }
        if (plan < spec.from || plan > spec.to) return;
        rowsWin++;
        var f1 = filterPass(r, ixo, spec.filters);
        if (!f1.ok) { excluded.push(why(trace('this', r, ixo), '本对象条件：' + f1.reason)); return; }
        if (lineAmb[r]) { g.unknown++; unknown.push(why(trace('this', r, ixo), lineAmb[r])); return; }
        if (rcvUnknown[r]) { g.unknown++; unknown.push(why(trace('this', r, ixo), rcvUnknown[r])); return; }
        var lk = kOf(ixo, r, 'l');
        if (lk === null) { g.unknown++; unknown.push(why(trace('this', r, ixo), '关联键为空（' + pairs.map(function (p) { return p.l; }).join('+') + '），不参与互配')); return; }
        var need = val(r, ixo, spec.qtyField);
        if (!isNumLike(need)) { g.unknown++; unknown.push(why(trace('this', r, ixo), '「' + spec.qtyField + '」缺值或非数（' + need + '）')); return; }
        var qty = qtyByLine[lk] || 0;
        g.den++;
        var ok2 = num(need) > 0 && qty >= num(need);
        if (ok2) g.num++;
        if (g.samples.length < 12) g.samples.push({ id: identOf(spec.object, r, ixo), ok: ok2, detail: '交期内累计有效收货 ' + qty + ' / 订购 ' + need });
      });
    } else if (spec.kind === 'avg') {
      inst.rows.forEach(function (r) {
        rowsIn++;
        var g = G(groupKeyOf(r, null));
        var tf = val(r, ixo, spec.timeField);
        if (!tf) { g.unknown++; unknown.push(why(trace('this', r, ixo), '缺「' + spec.timeField + '」')); return; }
        if (!isDateLike(tf)) { g.unknown++; unknown.push(why(trace('this', r, ixo), '「' + spec.timeField + '」不是有效日期（' + tf + '）')); return; }
        if (tf < spec.from || tf > spec.to) return;
        rowsWin++;
        var f1 = filterPass(r, ixo, spec.filters);
        if (!f1.ok) { excluded.push(why(trace('this', r, ixo), '本对象条件：' + f1.reason)); return; }
        var a = val(r, ixo, spec.avgFrom), b = val(r, ixo, spec.avgTo);
        if (!a || !b) { g.unknown++; unknown.push(why(trace('this', r, ixo), '缺「' + (!a ? spec.avgFrom : spec.avgTo) + '」')); return; }
        if (!isDateLike(a) || !isDateLike(b)) { g.unknown++; unknown.push(why(trace('this', r, ixo), '起止日期无效（' + a + ' → ' + b + '）')); return; }
        var d = daysBetween(a, b);
        if (d === null || d < 0) { g.unknown++; unknown.push(why(trace('this', r, ixo), '起止日期倒挂或无法计算（' + a + ' → ' + b + '）')); return; }
        g.n++; g.sum += d;
        if (g.samples.length < 12) g.samples.push({ id: identOf(spec.object, r, ixo), detail: a + ' → ' + b + ' = ' + d + ' 天' });
      });
    } else {
      /* 汇总型：逐笔折算到目标币种后汇总；缺汇率 / 非法汇率 / 币种不明阻断并定位 */
      var target = String(spec.currency || '').trim();
      var badRate = [], badCur = [], curSeen = {};
      inst.rows.forEach(function (r) {
        rowsIn++;
        var g = G(groupKeyOf(r, null));
        var tf = val(r, ixo, spec.timeField);
        if (!tf) return;
        if (!isDateLike(tf)) { g.unknown++; unknown.push(why(trace('this', r, ixo), '「' + spec.timeField + '」不是有效日期（' + tf + '）')); return; }
        if (tf < spec.from || tf > spec.to) return;
        rowsWin++;
        var f1 = filterPass(r, ixo, spec.filters);
        if (!f1.ok) { excluded.push(why(trace('this', r, ixo), '本对象条件：' + f1.reason)); return; }
        var amt = num(val(r, ixo, spec.amountField)) * num(val(r, ixo, spec.priceField));
        var cur = spec.currencyField ? String(val(r, ixo, spec.currencyField) || '').trim() : target;
        if (cur) curSeen[cur] = 1;
        var rate = 1, dir = '原币即目标币';
        if (target && cur !== target) {
          if (!spec.rateField) { badRate.push(identOf(spec.object, r, ixo) + '（' + cur + '→' + target + ' 无折算依据字段）'); return; }
          var rv = val(r, ixo, spec.rateField);
          if (!isNumLike(rv) || num(rv) <= 0) { badRate.push(identOf(spec.object, r, ixo) + '（' + cur + '→' + target + ' 汇率「' + spec.rateField + '」=' + rv + ' 缺失或非法）'); return; }
          rate = num(rv);
          if (spec.rateDir === 'div') { dir = '1 ' + target + ' × 汇率 = ' + cur + '（除法折算）'; amt = amt / rate; }
          else { dir = '1 ' + cur + ' × 汇率 = ' + target; amt = amt * rate; }
        } else if (spec.currencyField && !cur) { badCur.push(identOf(spec.object, r, ixo)); return; }
        g.n++; g.sum += amt;
        if (conversions.length < 12) conversions.push({ id: identOf(spec.object, r, ixo), raw: val(r, ixo, spec.amountField) + ' × ' + val(r, ixo, spec.priceField), currency: cur || '—', rate: rate, converted: Math.round(amt * 100) / 100, dir: dir });
        if (g.samples.length < 12) g.samples.push({ id: identOf(spec.object, r, ixo), detail: '原值 ' + val(r, ixo, spec.amountField) + ' × ' + val(r, ixo, spec.priceField) + ' ' + (cur || '') + ' → ' + (Math.round(amt * 100) / 100) + ' ' + target + (rate !== 1 ? ('（汇率 ' + rate + '）') : '') });
      });
      if (badRate.length) return { err: '缺少或存在非法汇率，不能折算：' + badRate.slice(0, 5).join('；') + (badRate.length > 5 ? (' 等 ' + badRate.length + ' 条') : '') + '（已阻断，未按未折算金额相加）', rateIssues: badRate, blocked: true, formal: pub };
      if (badCur.length) return { err: '币种为空，无法判断是否需要折算：' + badCur.slice(0, 5).join('；') + '（已阻断）', currencyIssues: badCur, blocked: true, formal: pub };
      var curList = Object.keys(curSeen);
      if (curList.length > 1 && !target) return { err: '窗口内出现 ' + curList.length + ' 种币种（' + curList.join(' / ') + '）且未指定目标币种：不能直接相加', mixedCurrency: true, currencies: curList, blocked: true, formal: pub };
    }
    var list = order.map(function (k) {
      var g = groups[k];
      if (spec.kind === 'rate') { g.value = g.den ? pct(g.num, g.den) : null; g.n = g.den; }
      else if (spec.kind === 'avg') { g.value = g.n ? Math.round(g.sum / g.n * 10) / 10 : null; }
      else { g.value = g.n ? Math.round(g.sum * 100) / 100 : null; }
      return g;
    }).sort(function (a, b) { return (b.n || 0) - (a.n || 0); });
    var num0 = list.reduce(function (s, g) { return s + (g.num || 0); }, 0);
    var den0 = list.reduce(function (s, g) { return s + (g.den || 0); }, 0);
    var unk0 = Math.max(unknown.length, list.reduce(function (s, g) { return s + (g.unknown || 0); }, 0));
    var sum0 = list.reduce(function (s, g) { return s + (g.sum || 0); }, 0);
    var n0 = list.reduce(function (s, g) { return s + (g.n || 0); }, 0);
    var basisLabel = (spec.basis && SPEC_BASES[spec.basis]) ? SPEC_BASES[spec.basis].label
      : (spec.kind === 'avg' ? '平均型（不按达标基准）' : (spec.kind === 'amount' ? '汇总型（不按达标基准）' : '未定基准'));
    var issues = [];
    if (ambiguous) issues.push({ code: 'AMBIGUOUS_MATCH', level: 'error', text: '按当前关联键有 ' + ambiguous + ' 条记录命中多个' + otherLabel + '，未取首个候选；这些样本记「待核实」，不计入分子分母。', samples: unknown.filter(function (x) { return /无法唯一/.test(x.reason); }).slice(0, 3).map(function (x) { return { id: x.id, reason: x.reason }; }) });
    var res = {
      ok: true, kind: spec.kind, basis: spec.basis, basisLabel: basisLabel,
      object: spec.object, objectLabel: objLabel, linkObject: otherCode || '', linkObjectLabel: otherLabel,
      window: spec.from + ' ~ ' + spec.to, anchor: metricAnchor(m), rowsIn: rowsIn, rowsWin: rowsWin,
      groups: list, num: num0, den: den0, unknown: unk0, excluded: excluded.length,
      excludedList: excluded.slice(0, 20), excludedTotal: excluded.length,
      unknownList: unknown.slice(0, 20), unknownTotal: unknown.length,
      ambiguous: ambiguous, issues: issues, conversions: conversions,
      unit: spec.unit || '', currency: spec.currency || '', targetCurrency: spec.currency || '',
      source: pub ? 'formal' : 'draft', pinned: pins,
      formula: specFormulaText(spec), specRev: m.specRev || 0,
      note: (pub ? '正式校验：使用已发布数据版本' : '草稿试算：使用当前草稿数据，不代表正式结果') + '；' + specFormulaText(spec)
    };
    res.metricId = m.id;
    res.sources = [{ object: spec.object, src: inst.src || '', ver: (pins[inst.src] || (pub ? (((DP.rowsMeta(inst.src) || {}).ver) || '') : '草稿')) }];
    if (oInst) res.sources.push({ object: otherCode, src: oInst.src || '', ver: (pins[oInst.src] || (pub ? (((DP.rowsMeta(oInst.src) || {}).ver) || '') : '草稿')) });
    if (spec.kind === 'rate') { res.noSample = den0 === 0; res.value = den0 ? pct(num0, den0) : null; }
    else if (spec.kind === 'avg') { res.noSample = n0 === 0; res.value = n0 ? Math.round(sum0 / n0 * 10) / 10 : null; }
    else { res.noSample = n0 === 0; res.value = n0 ? Math.round(sum0 * 100) / 100 : null; }
    return res;
  }

  function anchorDate() {
    var inst = DP.inst('OBJ-POITEM'), ix = idxOf(inst), ds = [];
    inst.rows.forEach(function (r) { var d = val(r, ix, '订单日期'); if (/^\d{4}-\d{2}-\d{2}/.test(d)) ds.push(d.slice(0, 10)); });
    ds.sort(); return ds.length ? ds[ds.length - 1] : today();
  }
  /* ---------------- 六维验证 ---------------- */
  function runChecks(m, opt) {
    opt = opt || {};
    var formal = !!opt.formal;
    var fr = formalPin(m);
    var pins = formal ? fr.pins : (opt.ver || {});
    var iopt = formal ? { source: 'formal', ver: pins } : {};
    var checks = [];
    var members = m.members.map(function (c) { return { code: c, def: DP.DEF[c], inst: DP.inst(c, iopt) }; });
    var avail = {};
    function store() {
      var errors = checks.filter(function (c) { return c.state === 'bad'; }).length;
      var warns = checks.filter(function (c) { return c.state === 'warn'; }).length;
      var infos = checks.filter(function (c) { return c.state === 'info'; }).length;   /* 中性观测类（如关系按当前数据观测），不计阻断/提醒 */
      var box = { at: now(), epoch: Date.now(), formal: formal, pins: pins, sources: fr.sources, missing: fr.missing, drift: fr.drift,
        checks: checks, errors: errors, warns: warns, infos: infos, rels: rels, state: errors ? 'bad' : (warns ? 'warn' : (infos ? 'info' : 'ok')), sig: memberSig(m) };
      if (opt.noStore) return box;                       /* 只读评估：用于渲染时给出当前正式结论，不写状态 */
      if (formal) m.formalChecks = box; else m.checks = box;
      if (!formal) m.status = errors ? '草稿' : '已验证';
      saveModel();
      return box;
    }
    var rels = [];
    if (!members.length) {
      checks.push({ key: 'object', title: '对象完整性', state: 'bad', summary: '模型尚未添加业务对象', items: [{ level: 'error', text: '空模型不能验证或发布，请先在“模型组成”中添加业务对象' }] });
      return store();
    }

    /* 1 数据可用性 */
    var items1 = [], e1 = 0, w1 = 0, srcSeen = {};
    members.forEach(function (x) {
      var nm = x.def ? x.def.name : x.code;
      if (!x.def) { items1.push({ level: 'error', text: x.code + '：业务对象不存在或已被移除' }); e1++; return; }
      if (x.def.status === '停用') { items1.push({ level: 'error', text: nm + '：业务对象已停用' }); e1++; return; }
      var src = x.inst.src, meta = DP.rowsMeta(src), o = R.object(src) || {};
      var first = !srcSeen[src]; srcSeen[src] = 1;
      var frozen = m.version && m.membersMeta ? m.membersMeta.filter(function (z) { return z.code === x.code; })[0] : null;
      if (!src) { items1.push({ level: 'error', text: nm + '（' + x.code + '）：未关联数据来源，无法取数（可在对象详情「来源关联」绑定并发布数据版本）', code: x.code, locate: 'src' }); if (first) e1++; avail[x.code] = false; return; }
      if (!meta.published) { items1.push({ level: 'error', text: nm + '（' + x.code + '）：来源 ' + ((R.source(o.src) || {}).name || src) + ' 未发布数据版本' + (formal ? '（正式取数不回退草稿）' : ''), code: x.code, locate: 'src' }); if (first) e1++; avail[x.code] = false; return; }
      if (formal) {
        /* 正式取数：使用本次候选（最新已发布）版本，并按现行模型引用版本给出差异（不擅自换版，也不回退草稿） */
        var cand = fr.pins[src] || meta.ver;
        var fi = DP.inst(x.code, { source: 'formal', ver: fr.pins });
        if (fi.err) { items1.push({ level: 'error', code: x.code, locate: 'src', text: nm + '（' + x.code + '）：正式取数失败 — ' + fi.err + '（不回退草稿）' }); if (first) e1++; avail[x.code] = false; return; }
        x.inst = fi; avail[x.code] = true;
        if (frozen && frozen.ver !== cand) { items1.push({ level: 'warn', code: x.code, locate: 'src', text: nm + '：现行模型引用 ' + frozen.ver + '，本次候选为 ' + cand + '（' + fi.rows.length + ' 条）：发布新版本将引用 ' + cand + '，旧版本仍保留 ' + frozen.ver }); if (first) w1++; }
        else if (meta.stale) { items1.push({ level: 'warn', code: x.code, locate: 'src', text: nm + '：来源 ' + cand + ' 之后仍有更新（当前 ' + meta.count + ' 条），本次正式取数固定使用 ' + cand }); if (first) w1++; }
        else items1.push({ level: 'ok', text: nm + '：正式取数 ' + cand + ' · ' + fi.rows.length + ' 条' + (frozen ? '（与现行引用一致）' : '（首次发布候选）') });
        return;
      }
      if (frozen && frozen.ver !== meta.ver) { items1.push({ level: 'warn', text: nm + '：已发布模型引用 ' + frozen.ver + '，来源已更新为 ' + meta.ver + '（' + meta.count + ' 条）——发布新版本即可引用新版本（发布时按当前输入自动正式校验）' }); if (first) w1++; }
      else if (meta.stale) { items1.push({ level: 'warn', text: nm + '：来源 ' + meta.ver + ' 之后有更新（' + meta.count + ' 条），当前模型仍引用旧版本' }); if (first) w1++; }
      else items1.push({ level: 'ok', text: nm + '：引用 ' + meta.ver + ' · ' + meta.count + ' 条' });
    });
    var srcCount = Object.keys(srcSeen).length;
    checks.push({ key: 'avail', title: formal ? '数据可用性（正式取数）' : '数据可用性', state: e1 ? 'bad' : (w1 ? 'warn' : 'ok'),
      summary: e1 ? e1 + ' / ' + Math.max(srcCount, 1) + ' 个来源未发布或对象停用' : (w1 ? w1 + ' 个来源版本与现行引用不同' : '全部 ' + srcCount + ' 个来源已发布且版本有效'), items: items1 });

    /* 2 对象完整性 */
    var items2 = [], e2 = 0, w2 = 0;
    members.forEach(function (x) {
      var nm = x.def ? x.def.name : x.code;
      if (!x.def) { items2.push({ level: 'error', text: x.code + '：对象不存在', code: x.code }); e2++; return; }
      var os = DP.objState(x.code), map = os.map || {}, attrs = (os.attrs || []).filter(function (a) { return !a.auto && a.status !== '停用'; });
      /* 07/08：任一对象没有有效启用属性 → 明确阻断；即使同时缺来源也先给这条原因 */
      if (!attrs.length) {
        items2.push({ level: 'error', code: x.code, locate: 'attrs', blocking: true,
          text: nm + '（' + x.code + '）：尚无有效业务属性，模型不能发布 —— 请先在「业务对象管理」为它新增属性或从数据对象带入' });
        e2++; return;
      }
      if (x.inst.err || avail[x.code] === false) { items2.push({ level: 'error', code: x.code, locate: 'src', text: nm + '（' + x.code + '）：正式取数不可用，无法判断对象完整性（' + (x.inst.err || '来源未发布') + '；不回退草稿）' }); e2++; return; }
      var conf = attrs.filter(function (a) { return (map[a.code] || {}).status === '已确认' && (map[a.code] || {}).field; }).length;
      var pk = DP.identity(x.code);
      var bad = [];
      if (x.def.status === '停用') bad.push('对象已停用');
      if (!os.meaning) bad.push('缺业务语义');
      var pkCand = attrs.filter(function (a) { return a.pkSuggest; }).map(function (a) { return a.code; });
      if (!pk.length) bad.push(pkCand.length ? ('未确认业务标识（来源候选 ' + pkCand.join('、') + ' 需在属性表勾选「标识」后才生效）') : '缺身份标识');
      if (conf < attrs.length) bad.push('映射 ' + conf + '/' + attrs.length);
      if (!x.inst.rows.length) bad.push('无实例');
      if (bad.length) { items2.push({ level: 'error', code: x.code, locate: (bad.join('；').indexOf('标识') >= 0 || bad.indexOf('映射 ' + conf + '/' + attrs.length) >= 0) ? 'attrs' : 'src', text: nm + '（' + x.code + '）：' + bad.join('；') }); e2++; }
      else items2.push({ level: 'ok', text: nm + '：语义/标识/映射完整，' + x.inst.rows.length.toLocaleString() + ' 条实例' });
    });
    checks.push({ key: 'object', title: '对象完整性', state: e2 ? 'bad' : 'ok', summary: e2 ? e2 + ' 个对象不完整' : members.length + ' 个对象定义与映射完整', items: items2 });

    /* 3 映射有效性（字段存在 + 必填空值） */
    var items3 = [], e3 = 0, w3 = 0;
    members.forEach(function (x) {
      if (!x.def) return;
      var os = DP.objState(x.code), map = os.map || {}, ix = idxOf(x.inst), misses = [], empties = 0, req = (os.attrs || []).filter(function (a) { return a.req && a.status !== '停用'; });
      var liveAttrs = (os.attrs || []).filter(function (a) { return a.status !== '停用'; });
      if (liveAttrs.length && (x.inst.err || avail[x.code] === false)) { items3.push({ level: 'error', code: x.code, text: x.def.name + '：正式取数不可用，无法核对字段取值（' + (x.inst.err || '来源未发布') + '）' }); e3++; return; }
      (os.attrs || []).forEach(function (a) {
        if (a.status === '停用') return;
        var mm = map[a.code]; if (a.auto || !mm || !mm.field || mm.status !== '已确认') return;
        if (ix[mm.field] === undefined && (!mm.source || mm.source === x.inst.src)) misses.push(a.code + '→' + mm.field);
      });
      x.inst.rows.forEach(function (r) { req.forEach(function (a) { if (!val(r, ix, a.code)) empties++; }); });
      if (misses.length) { items3.push({ level: 'error', text: x.def.name + '：来源字段不存在 ' + misses.join('、') }); e3++; }
      else if (empties) { items3.push({ level: 'warn', text: x.def.name + '：必填属性 ' + empties + ' 处空值' }); w3++; }
      else items3.push({ level: 'ok', text: x.def.name + '：字段均可取值，必填无空值' });
    });
    checks.push({ key: 'map', title: '映射有效性', state: e3 ? 'bad' : (w3 ? 'warn' : 'ok'), summary: e3 ? e3 + ' 个对象字段失效' : (w3 ? w3 + ' 个对象存在空值' : '映射全部可正确取值'), items: items3 });

    /* 4 关系定义与当前数据观测
     * 只有「定义失效 / 取数不可读」算问题；命中条数、覆盖多少、反向是否唯一、与声明的必需性是否一致，
     * 都是当前数据事实（观测），不阻断建立、保存、校验与发布，也不给出「关系已证明正确」的结论（方向补充 v1.6）。 */
    var items4 = [], e4 = 0, o4 = 0;
    rels = m.relations.map(function (r) { return relCheck(r, formal ? { source: 'formal', ver: pins } : {}); });   /* 与快照/导出同一组输入 */
    if (!rels.length) items4.push({ level: 'info', text: '当前模型尚未定义业务关系；单对象模型可照常发布，跨对象分析待建立关系后再做。' });
    rels.forEach(function (r) {
      var d = r.diagnosis || {}, st = d.status || 'unknown';
      if (st === 'blocked') { items4.push({ level: 'error', code: r.id, locate: 'relations', text: r.name + '：定义失效——' + (r.error || '关系定义不可用') + '（请修正端点或关联字段）' }); e4++; return; }
      if (st === 'unknown') { items4.push({ level: 'error', code: r.id, locate: 'relations', text: r.name + '：正式取数不可读，当前无法观测（不回退草稿，计数字段为 null）' }); e4++; return; }
      var facts = obsFactsText(r);
      items4.push({ level: 'info', code: r.id, locate: 'relations',
        text: r.name + '：定义可用（' + (r.card || '未声明基数') + '）' + (facts ? '；' + facts : '；当前数据无需说明的观测') + '。观测不判定业务语义是否成立。' });
      o4++;
    });
    checks.push({ key: 'rel', title: '关系定义与数据观测', state: e4 ? 'bad' : (rels.length ? 'info' : 'ok'),
      summary: e4 ? e4 + ' 条关系定义失效' : (rels.length ? '已按当前数据观测 ' + rels.length + ' 条关系（观测不判定关系合格）' : '尚未定义关系（不影响单对象模型发布）'), items: items4, rels: rels });

    /* 5 约束一致性 */
    var items5 = [], e5 = 0, w5 = 0;
    members.forEach(function (x) {
      if (!x.def) return;
      var liveA = (DP.objState(x.code).attrs || []).filter(function (a) { return a.status !== '停用'; });
      if (liveA.length && (x.inst.err || avail[x.code] === false)) { items5.push({ level: 'error', code: x.code, text: x.def.name + '：正式取数不可用，无法核对标识唯一性（' + (x.inst.err || '来源未发布') + '）' }); e5++; return; }
      var d = dupCheck(x.code, x.inst);          /* 与本次校验同一组输入 */
      if (d.dup) { items5.push({ level: 'error', text: x.def.name + '：主键重复 ' + d.dup + ' 条（' + d.sample.join('、') + '）' }); e5++; }
      else items5.push({ level: 'ok', text: x.def.name + '：标识唯一（' + d.rows + ' 条）' });
    });
    var receipt = members.find(function(x){return x.code === 'OBJ-RCV';}), line = members.find(function(x){return x.code === 'OBJ-POITEM';});
    if (receipt && line && receipt.inst && line.inst && !receipt.inst.err && !line.inst.err && avail[receipt.code] !== false && avail[line.code] !== false) {
      var oq = rcvOverQty(receipt.inst, line.inst);
      if (oq.over.length) { items5.push({ level: 'error', text: '收货记录：' + oq.over.length + ' 个订单行累计到货超过订单数量（如 ' + oq.over[0].key + '：' + oq.over[0].got + ' > ' + oq.over[0].order + '）' }); e5++; }
      if (oq.rows > oq.orphan && !oq.over.length) items5.push({ level: 'ok', text: '收货约束：已匹配记录累计到货未超过订单数量（' + (oq.rows - oq.orphan) + ' 条收货）' });
    }
    checks.push({ key: 'cons', title: '约束一致性', state: e5 ? 'bad' : (w5 ? 'warn' : 'ok'), summary: e5 ? e5 + ' 项约束冲突' : '对象与关系约束一致', items: items5 });

    /* 6 指标可计算性：与指标卡共用同一实现；正式校验统一使用「已发布来源版本」，
     * 逐项阻断（停用 / 未确认 / 口径缺项 / 对象或关联对象不在模型成员 / 引用丢失）并可定位。 */
    var items6 = [], e6 = 0, w6 = 0, ms = modelMetrics(m);
    orphanMetricIds(m).forEach(function (oid) {
      items6.push({ level: 'error', code: oid, locate: 'metrics', text: '指标引用丢失：' + oid + ' 已不在指标库中（请重新选择或移出）' });
      e6++;
    });
    ms.forEach(function (mt) {
      var st = metricCheckItems(mt, m, { source: formal ? 'formal' : 'draft', ver: pins });
      st.items.forEach(function (t) { items6.push(t); });
      e6 += st.errors; w6 += st.warns;
    });
    if (!ms.length && !items6.length) { items6.push({ level: 'warn', text: '当前模型未关联指标；仍可发布模型结构，但下游没有指标口径' }); w6++; }
    checks.push({ key: 'metric', title: '指标可计算性' + (formal ? '（正式取数）' : '（草稿预览）'), state: e6 ? 'bad' : (w6 ? 'warn' : 'ok'), summary: e6 ? e6 + ' 项指标阻断' : (ms.length ? ms.length + ' 个指标定义完整且样本可算' : '未关联指标（不阻断发布）'), items: items6 });
    return store();
  }
  /* ---------------- 正式取数的一次性解析（A1：同一组输入覆盖校验 / 计算 / 快照 / 导出） ----------------
   * 每端必需性三态：true 必须有对应、false 允许为空、undefined/null 未声明（历史无证据按未声明）。 */
  function reqTri(v) { return v === true ? 'true' : (v === false ? 'false' : 'unset'); }
  function reqLabel(v) { return v === true ? '必须有对应记录' : (v === false ? '允许为空' : '未声明'); }
  function memberSources(code) {
    var os = DP.objState(code), out = [];
    if (os.src) out.push({ object: code, src: os.src, role: '主来源' });
    (os.aux || []).forEach(function (sid) { if (sid && sid !== os.src) out.push({ object: code, src: sid, role: '辅助来源' }); });
    return out;
  }
  /* 正式输入：各成员主辅来源的**已发布**版本（缺失即列出，不回退草稿）；另附与现行模型引用版本的差异 */
  function formalPin(m) {
    var pins = {}, sources = [], missing = [], drift = [];
    (m.members || []).forEach(function (code) {
      memberSources(code).forEach(function (s) {
        var meta = DP.rowsMeta(s.src) || {};
        var frozen = (m.membersMeta || []).filter(function (z) { return z.code === s.object && (z.src === s.src); })[0];
        if (meta.published) {
          pins[s.src] = meta.ver;
          sources.push({ object: s.object, source: s.src, role: s.role, version: meta.ver, rows: meta.count, published: true });
          if (frozen && frozen.ver !== meta.ver) drift.push({ object: s.object, source: s.src, role: s.role, was: frozen.ver, now: meta.ver, rows: meta.count });
        } else {
          missing.push({ object: s.object, source: s.src, role: s.role, reason: '来源尚未发布数据版本' });
          sources.push({ object: s.object, source: s.src, role: s.role, version: '未发布', rows: meta.count || 0, published: false });
        }
      });
    });
    return { pins: pins, sources: sources, missing: missing, drift: drift, at: now() };
  }
  /* 指标实际采用的关系：显式绑定优先；唯一键与方向兼容时自动采用并记录依据；多解 / 无解 / 失效分别说明 */
  function adoptedRelation(m, mt) {
    var md = modelRelationFor(validSpecOf(mt, m) || {}, m, (mt || {}).id);
    if (!md.need) return { relId: '', how: 'none', reason: '单对象口径，不需要跨对象关系' };
    var explicit = ((m.metricRel || {})[(mt || {}).id]) || '';
    if (explicit && md.usable.some(function (c) { return c.id === explicit; })) return { relId: explicit, how: 'explicit', reason: '用户显式绑定' };
    /* 失效绑定：不返回任何有效 relId（与 modelRelationFor.chosen 同判断），只保留原编号与原因供界面提示 */
    if (explicit) return { relId: '', invalidRel: explicit, how: 'explicit-invalid', reason: '显式绑定的关系当前不可用（键 / 方向不符或关系已删除）：须重新选择，不暗中改绑', candidates: md.usable.map(function (c) { return c.id; }) };
    if (md.usable.length === 1) return { relId: md.usable[0].id, how: 'unique-compatible', reason: '模型内唯一键与方向兼容的关系（自动采用：' + md.usable[0].dir + '）' };
    if (md.usable.length > 1) return { relId: '', how: 'ambiguous', reason: '本模型内有 ' + md.usable.length + ' 条关系都可用，存在多解：须人工选择' };
    if (md.candidates.length) return { relId: '', how: 'incompatible', reason: '模型内关系键或方向与口径不符' };
    return { relId: '', how: 'missing', reason: '模型内没有与口径一致的关系' };
  }
  /* 校验 / 绑定用的口径视图：新定义（已保存计算图）派生出对象、关联对象、关联键与已登记关系；
   * 旧口径直接用 spec。这样模型校验、签名与发布对两种定义走同一套判断。 */
  function validSpecOf(mt, model) {
    if (!(mt && mt.core && mt.core.model && (mt.core.model.nodes || []).length)) return (mt || {}).spec || null;
    var nodes = mt.core.model.nodes, objs = [], relId = '';
    nodes.forEach(function (n) {
      if (n.kind !== 'field' || !n.objectId) return;
      if (objs.indexOf(n.objectId) < 0) objs.push(n.objectId);
      if (n.scope && n.scope.relationId) relId = n.scope.relationId;
    });
    var spec = { kind: 'core', object: objs[0] || '', _relId: relId, filters: [], otherFilters: [] };
    if (objs.length > 1) {
      spec.link = { other: objs[1], pairs: [] };
      /* 只认两端直接关系（N:M / 经中间对象不在此推断）；已登记关系优先，否则唯一直接关系按「唯一兼容自动采用」 */
      var rels = ((model || {}).relations || []).filter(function (r) {
        return r && !r.via && r.card !== 'N:M' && ((r.from === objs[0] && r.to === objs[1]) || (r.from === objs[1] && r.to === objs[0]));
      });
      var rel = relId ? rels.filter(function (r) { return r.id === relId; })[0] : (rels.length === 1 ? rels[0] : null);
      if (rel) spec.link.pairs = relPairsFor(rel, objs[0], objs[1]).map(function (p) { return { l: p.l, r: p.r }; });
      if (rel) spec._relId = rel.id;
    }
    return spec;
  }
  /* 校验签名：覆盖所有会改变结果的输入（主辅来源实际版本、属性与映射、两端必需性、关联字段与方向、
   * 关系 ID 与正向名称、关系语义（类型 / 版本 / 方向 / 有效含义 / 范围）、指标口径与实际采用关系）。
   * 纯展示 / 选中 / 画布位置 / 反向阅读不进入签名。 */
  function memberSig(m) {
    var parts = [], fr = formalPin(m);
    (m.members || []).forEach(function (code) {
      var os = DP.objState(code), d = DP.DEF[code] || {};
      var attrs = (os.attrs || []).map(function (a) { return [a.code, a.label || a.code, a.type || '', a.req ? 1 : 0, a.pk ? 1 : 0, a.status || '启用'].join(':'); });
      var maps = Object.keys(os.maps || {}).sort().map(function (sid) {
        return sid + '{' + Object.keys(os.maps[sid] || {}).sort().map(function (k) { var e = os.maps[sid][k] || {}; return k + '=' + (e.field || '') + '/' + (e.status || '') + '@' + (e.source || ''); }).join(',') + '}';
      });
      parts.push(code + '|' + (d.status || '') + '|' + (os.src || '') + '|' + (os.aux || []).join(',') + '|' + attrs.join(',') + '|' + maps.join(','));
    });
    /* 主辅来源的实际已发布版本：只更新来源也必须重新验证（不再出现「来源变了签名不变」） */
    fr.sources.forEach(function (s) { parts.push('SRC:' + s.object + ':' + s.role + ':' + s.source + ':' + s.version); });
    (m.relations || []).forEach(function (r) {
      parts.push('REL:' + r.id + ':' + (r.name || '') + ':' + r.from + '-' + r.to + '-' + (r.card || '') + '-' + JSON.stringify(r.joins || []) + '-' + (r.via || '')
        + '-' + reqTri(r.requiredFrom) + '-' + reqTri(r.requiredTo) + '-' + (r.inverseName || '') + '-' + (r.constraint || '')
        + '|SEM:' + semSig(r.semantic));
    });
    /* 指标口径修订 / 启停 / 依赖 / 实际采用关系 任一变化 → 旧校验与发布结论立即失效（不能只看 ID） */
    (m.metricIds || []).forEach(function (mid) {
      var mt = metricById(mid);
      if (!mt) { parts.push('MET:' + mid + ':missing'); return; }
      var sp = mt.spec || {};
      var bind = mt.spec ? [sp.basis, sp.kind, sp.object, (sp.link || {}).other, ((sp.link || {}).pairs || []).map(function (p) { return p.l + '=' + p.r; }).join('+'), sp.timeField, sp.from, sp.to, sp.groupBy || '', sp.groupSide || '', sp.cmpField || '', sp.qtyField || '', sp.rcvQtyField || '', sp.rcvDateField || '', sp.avgFrom || '', sp.avgTo || '', sp.amountField || '', sp.priceField || '', sp.unit || '', sp.currency || '', (sp.filters || []).map(function (f) { return f.field + f.op + f.value; }).join(','), (sp.otherFilters || []).map(function (f) { return f.field + f.op + f.value; }).join(',')].join('/') : 'nospec';
      var ad = adoptedRelation(m, mt);
      parts.push('MET:' + mt.id + ':' + (mt.status || '') + ':' + (mt.enabled === false ? 'off' : 'on') + ':' + (mt.specRev || 0) + ':' + bind + ':' + (mt.deps || []).join('+') + ':REL=' + ad.relId + '/' + ad.how);
    });
    return String(parts.join('||').length) + '-' + hash32(parts.join('||'));
  }
  function hash32(s) {
    var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  function impactList(m) {
    if (!m.version || !m.membersMeta) return [];
    return m.membersMeta.map(function (z) {
      var inst = DP.inst(z.code), meta = DP.rowsMeta(inst.src);
      return meta.ver !== z.ver ? { name: DP.DEF[z.code].name, old: z.ver, now: meta.ver } : null;
    }).filter(Boolean);
  }
  function impactHtml(m) {
    var list = impactList(m); if (!list.length) return '';
    return '<div class="bz-amb" style="margin:0 0 14px"><b>已发布模型的数据版本发生变化：</b>' +
      list.slice(0, 4).map(function (x) { return esc(x.name + ' ' + x.old + ' → ' + x.now); }).join('；') +
        (list.length > 4 ? ' 等 ' + list.length + ' 项' : '') + '。已发布结果不会被静默改写；如需采用新数据，直接发布新版本即可（发布时按当前输入自动正式校验）。</div>';
  }

  /* ---------------- 页面：模型目录 ---------------- */
  function modelCatalog(p) {
    var b = biz();
    var models = Object.keys(b.models || {}).map(function (id) { return b.models[id]; });
    var domains = ensureDomains();
    /* 只有显式传 domain 才改视图（含空串=全部）；未传则沿用上次筛选 */
    var dom = (p && Object.prototype.hasOwnProperty.call(p, 'domain')) ? String(p.domain || '') : String(ST.domain || '');
    if (dom && !domains.some(function (d) { return d.id === dom; })) dom = '';
    ST.domain = dom;
    var list = models.filter(function (m) { return !dom || m.domain === dom; }).sort(function (a, b2) { return (a.order || 99) - (b2.order || 99); });
    var metrics = ensureMetrics();
    var published = models.filter(function (m) { return m.version; }).length;
    var cards = list.map(function (m) {
      var mt = (m.metricIds || []).length;
      var status = m.version ? '<span class="bz-chip ok"><i class="dot"></i>已发布 ' + esc(m.version) + '</span>' : (m.status === '已验证' ? '<span class="bz-chip warn"><i class="dot"></i>已验证 · 待发布</span>' : (m.status === '停用' ? '<span class="bz-chip bad">已停用</span>' : '<span class="bz-chip"><i class="dot"></i>草稿</span>'));
      return '<article class="bm-cat-card" data-id="' + esc(m.id) + '">' +
        '<div class="bm-cat-cardtop"><span class="bz-chip blue">' + esc(m.id) + '</span>' + status + '</div>' +
        '<h4><a href="javascript:void 0" data-bm-act="open-model" data-id="' + esc(m.id) + '">' + esc(m.name) + '</a></h4>' +
        (m.desc ? '<div class="bm-cat-desc">' + esc(m.desc) + '</div>' : '') +
        '<div class="bm-cat-facts"><span>业务域 <b>' + esc(domainName(m.domain)) + '</b></span><span>对象 <b>' + (m.members || []).length + '</b></span><span>关系 <b>' + (m.relations || []).length + '</b></span><span>指标 <b>' + mt + '</b></span></div>' +
        '<div class="bm-cat-cardfoot">' +
        '<button class="bz-btn sm primary" data-bm-act="open-model" data-id="' + esc(m.id) + '">进入设计</button>' +
        '<button class="dc-more-btn" data-bm-act="bm-more" data-kind="model" data-id="' + esc(m.id) + '" aria-label="更多操作" title="更多操作">⋯</button>' +
        '</div></article>';
    }).join('');
    var railItems = ['<button type="button" class="bm-cat-item' + (dom ? '' : ' active') + '" data-bm-act="filter-domain" data-dom=""><span class="bm-cat-itemname">全部模型</span><span class="bm-cat-itemcount">' + models.length + '</span></button>']
      .concat(domains.map(function (d) {
        var n = models.filter(function (m) { return m.domain === d.id; }).length;
        return '<button type="button" class="bm-cat-item' + (dom === d.id ? ' active' : '') + '" data-bm-act="filter-domain" data-dom="' + esc(d.id) + '"><span class="bm-cat-itemname">' + esc(d.name) + '</span><span class="bm-cat-itemcount">' + n + '</span></button>';
      })).join('');
    return U.pageHead({
      title: '业务模型管理',
      brief: '', tags: []
    }) +
      '<div class="bm-cat">' +
      '<div class="bm-cat-global"><span class="bm-cat-globallabel">全局概览</span>' +
      U.statBar([
        { label: '业务模型', value: models.length, sub: '已发布 ' + published + ' 个' },
        { label: '业务域', value: domains.length, sub: '可自定义扩展' },
        { label: '业务对象', value: DP.defs().length, sub: '全局对象池' },
        { label: '业务指标', value: (metrics || []).length, sub: '可按模型关联' }
      ]) + '</div>' +
      '<div class="bm-cat-shell">' +
      '<aside class="bm-cat-rail" aria-label="业务域筛选">' +
      '<div class="bm-cat-railhead"><span class="bm-cat-railtitle">业务域</span>' +
      '<button type="button" class="bm-cat-railtool" data-bm-act="manage-domains">业务域管理</button></div>' +
      '<div class="bm-cat-list">' + railItems + '</div>' +
      '</aside>' +
      '<div class="bm-cat-main">' +
      '<div class="bm-cat-mainhead"><span class="bm-cat-status">当前筛选：<b>' + esc(dom ? domainName(dom) : '全部模型') + '</b> · 共 ' + list.length + ' 个模型</span>' +
      /* 空库可选装入示例：正常目录不展示演示入口；仅预览测试路径（window.__BM_CATALOG_TEST__）可触发 */
      (models.length || !g.__BM_CATALOG_TEST__ ? '' : '<button type="button" class="bm-cat-railtool" data-bm-act="install-example">装入示例（6 个示例对象 + 采购执行模型）</button>') +
      '<button type="button" class="bm-cat-new" data-bm-act="new-model">＋ 新建空白模型</button></div>' +
      '<div class="bm-cat-grid">' + (cards || '<div class="bm-cat-empty">当前业务域还没有模型。点「＋ 新建空白模型」从选择业务对象开始搭建。</div>') + '</div>' +
      '</div></div></div>';
  }

  /* 新建指标（与自然语言、复制共用 createMetric；不预填业务公式，也不复制任何现存指标） */
  function openNewMetricModal(opt) {
    opt = opt || {};
    var body = '<div class="bz-sec" style="border:0;padding:0">' +
      (opt.modelId ? '<div class="desc">将加入模型 <b>' + esc((modelById(opt.modelId) || {}).name || opt.modelId) + '</b>（先保存到全局指标库，再关联该模型草稿）。</div>' : '') +
      '<div class="row" style="align-items:flex-start"><label class="lb">指标名称 *</label><div style="flex:1"><input class="bz-inp wide" id="bmNewMetName" placeholder="例如：供应商交货及时率"><div class="bz-field-msg" id="bmNewMetNameMsg"></div></div></div>' +
      '<div class="row" style="align-items:flex-start"><label class="lb">业务定义</label><div style="flex:1"><textarea class="bz-inp wide" id="bmNewMetNl" rows="4" style="min-height:96px" placeholder="用业务语言写清：按什么统计、看哪段时间、怎样算达标、哪些不计。例如：按收货记录统计，2026 年 11 月内收货的记录，收货日期不晚于计划交期算及时；取消订单和已冲销记录不计。"></textarea>' +
      '<div class="desc" style="margin:4px 0 0">暂时写不清楚也可以先创建：空定义会标「待补充业务定义」，可保存、刷新续编，但**不能确认口径、不能正式计算**。</div>' +
      '</div></div>' +
      '<div class="row"><label class="lb">计算类型</label><select class="bz-sel" id="bmNewMetTpl"><option value="">（稍后在口径编辑器中按业务名称绑定）</option><option value="rate">比率型（达标数 / 样本数）</option><option value="avg">平均型（天数 / 数值）</option><option value="amount">汇总型（数量 × 单价，含单位与币种）</option></select>' +
      '<span class="desc" style="margin:0">可留空；不确定就先不选。</span></div>' +
      '<div class="desc">指标编码由系统统一分配，无需输入。</div>' +
      '<div class="row" style="justify-content:flex-end;margin-bottom:0"><button class="bz-btn ghost" data-bm-act="close-modal">取消</button>' +
      '<button class="bz-btn primary" data-bm-act="create-metric"' + (opt.modelId ? ' data-model="' + esc(opt.modelId) + '"' : '') + '>创建指标</button></div></div>';
    U.modal({ title: '新建业务指标', width: 'min(760px,94vw)', body: body });
  }
  function metricFieldMsg(id, msg) {
    var el = document.getElementById(id), box = document.getElementById(id + 'Msg');
    if (el && el.classList) { if (msg) el.classList.add('bz-err'); else el.classList.remove('bz-err'); }
    if (box) { box.textContent = msg || ''; box.style.display = msg ? 'block' : 'none'; }
  }
  function focusMetricField(id) { var el = document.getElementById(id); try { if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } } catch (e) { } }
  function createMetricFromForm() {
    if (ST.metricBusy) return;
    var nameEl = document.getElementById('bmNewMetName');
    var name = String((nameEl || {}).value || '').trim();
    if (!name) { metricFieldMsg('bmNewMetName', '必填：请填写指标名称'); focusMetricField('bmNewMetName'); return; }
    metricFieldMsg('bmNewMetName', '');
    var tplEl = document.getElementById('bmNewMetTpl');
    var nl = String((document.getElementById('bmNewMetNl') || {}).value || '');
    var modelId = (document.querySelector('[data-bm-act="create-metric"]') || {}).dataset ? (document.querySelector('[data-bm-act="create-metric"]').dataset.model || '') : '';
    ST.metricBusy = true;
    var btn = document.querySelector('[data-bm-act="create-metric"]'); if (btn) btn.setAttribute('disabled', 'disabled');
    var r = createMetric({ name: name, nl: nl, template: tplEl ? tplEl.value : '', origin: 'manual', grain: '', time: '' });
    ST.metricBusy = false;
    if (btn) btn.removeAttribute('disabled');
    if (r.err) {
      /* 保留输入 + 给出原因（写失败已回滚，不留半条数据） */
      metricFieldMsg('bmNewMetName', r.err); U.toast(r.err); return;
    }
    if (modelId) { linkMetricToModel(modelId, r.ok, true); }
    U.closeModal();
    ST.metricOpen = r.ok;
    U.toast('业务指标已创建：' + r.ok + '（可继续完善业务定义与可执行口径）');
    if (modelId) { U.go('bizmodel', { m: modelId, met: r.ok }); return; }
    U.go('bizmetric', { met: r.ok });
  }

  /* 模型内唯一主入口：向模型添加业务指标（搜索 + 选择已有 + 就地新建）。
   * 提交前明示加入哪个模型；成功后只关联本模型草稿一次；取消零写入。 */
  function openMetricPicker(modelId) {
    var m = modelById(modelId); if (!m) { U.toast('模型不存在'); return; }
    var all = ensureMetrics();
    var linked = Array.isArray(m.metricIds) ? m.metricIds.slice() : [];
    var rows = all.map(function (x) {
      var on = linked.indexOf(x.id) >= 0;
      var spec = x.spec || {};
      var ready = specConfirmReady(x);
      var tags = [x.id, x.status, (spec.basis && SPEC_BASES[spec.basis] ? SPEC_BASES[spec.basis].label : '口径未配置')];
      if (!ready.ok) tags.push('缺 ' + ready.missing.length + ' 项');
      return '<label class="bz-pick" data-pick-row="' + esc(x.id) + '"><input type="checkbox" data-bm-pick-met="' + esc(x.id) + '"' + (on ? ' checked disabled' : '') + '><span><b>' + esc(x.name) + '</b><em>' + esc(tags.join(' · ')) + (on ? ' · 已在本模型' : '') + '</em></span></label>';
    }).join('');
    var body = '<div class="bz-sec" style="border:0;padding:0">' +
      '<div class="bz-amb">将加入模型 <b>' + esc(m.name) + '</b>（' + esc(m.id) + '）：先保存到全局指标库，再仅关联本模型草稿一次；取消不写入。</div>' +
      '<div class="row" style="margin:8px 0 4px"><input class="bz-inp wide" id="metPickQ" placeholder="搜索指标名称或编码"><button class="bz-btn sm ghost" data-bm-act="met-new-inline" data-id="' + esc(m.id) + '">＋ 就地新建指标</button></div>' +
      (all.length ? '<div class="bz-scroll" style="max-height:42vh">' + rows + '</div>' : '<div class="bz-empty">指标库为空：可「＋ 就地新建指标」，与业务指标管理共用同一表单与存储。</div>') +
      '<div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bm-act="close-modal">取消</button>' +
      '<button class="bz-btn primary" data-bm-act="met-pick-save" data-id="' + esc(m.id) + '">加入所选指标</button></div></div>';
    U.modal({ title: '添加业务指标 · ' + m.name, width: 'min(700px,94vw)', body: body });
  }

  function openModelModal() {
    var doms = ensureDomains().map(function (d) { return '<option value="' + esc(d.id) + '">' + esc(d.name) + '</option>'; }).join('');
    var body = '<div class="bz-sec" style="border:0;padding:0">' +
      '<div class="row"><label class="lb">模型名称 *</label><input class="bz-inp wide" id="bmNewName" placeholder="例如：供应商交付分析模型"></div>' +
      '<div class="row"><label class="lb">模型编码</label><input class="bz-inp" id="bmNewId" placeholder="留空自动生成 BM-C-001"></div>' +
      '<div class="row"><label class="lb">业务域</label><select class="bz-sel" id="bmNewDomain">' + doms + '</select></div>' +
      '<div class="row" style="align-items:flex-start"><label class="lb">模型说明</label><textarea class="bz-inp wide" id="bmNewDesc" rows="3" placeholder="说明模型解决什么业务问题"></textarea></div>' +
      '<div class="row" style="justify-content:flex-end;margin-bottom:0"><button class="bz-btn primary" data-bm-act="create-model">创建并进入设计</button></div></div>';
    U.modal({ title: '新建空白业务模型', width: 'min(640px,94vw)', body: body });
  }
  function openModelSettings(m) {
    var doms = ensureDomains().map(function (d) { return '<option value="' + esc(d.id) + '"' + (m.domain === d.id ? ' selected' : '') + '>' + esc(d.name) + '</option>'; }).join('');
    var body = '<div class="bz-sec" style="border:0;padding:0">' +
      '<div class="row"><label class="lb">模型名称</label><input class="bz-inp wide" id="bmSetName" value="' + esc(m.name) + '"></div>' +
      '<div class="row"><label class="lb">业务域</label><select class="bz-sel" id="bmSetDomain">' + doms + '</select></div>' +
      '<div class="row" style="align-items:flex-start"><label class="lb">模型说明</label><textarea class="bz-inp wide" id="bmSetDesc" rows="3">' + esc(m.desc || '') + '</textarea></div>' +
      '<div class="row" style="justify-content:flex-end;margin-bottom:0"><button class="bz-btn primary" data-bm-act="save-settings" data-id="' + esc(m.id) + '">保存设置</button></div></div>';
    U.modal({ title: '模型设置 · ' + m.name, width: 'min(640px,94vw)', body: body });
  }
  function openDomainManager() {
    var rows = ensureDomains().map(function (d) {
      return '<div class="row"><input class="bz-inp" data-bm-domain-name="' + esc(d.id) + '" value="' + esc(d.name) + '"><span class="bz-chip">' + esc(d.id) + '</span><button class="bz-btn sm ghost" data-bm-act="save-domain" data-dom="' + esc(d.id) + '">保存</button><button class="bz-btn sm ghost" style="color:var(--bad)" data-bm-act="del-domain" data-dom="' + esc(d.id) + '">删除</button></div>';
    }).join('');
    var body = '<div class="bz-sec" style="border:0;padding:0"><div class="desc">业务域用于组织模型目录。模型可以在设置中切换业务域。</div>' + rows +
      '<div class="row" style="margin-top:12px"><input class="bz-inp" id="bmNewDomainName" placeholder="新业务域名称"><button class="bz-btn primary" data-bm-act="create-domain">新增业务域</button></div></div>';
    U.modal({ title: '业务域管理', width: 'min(620px,94vw)', body: body });
  }
  function openMemberModal(m) {
    var avail = DP.defs().filter(function (c) { return (m.members || []).indexOf(c) < 0; });
    var body = '<div class="bz-sec" style="border:0;padding:0"><div class="desc">从全局对象池选择业务对象加入模型。对象必须先有可用实例和完整映射，否则验证会阻断。</div>' +
      (avail.length ? avail.map(function (c) {
        var d = DP.DEF[c], st = DP.inst(c);
        return '<label class="bz-pick"><input type="checkbox" data-bm-pick="' + esc(c) + '"><span><b>' + esc(d.name) + '</b><em>' + esc(c) + ' · ' + (d.kind === 'platform' ? '平台标准' : '企业自定义') + ' · ' + st.rows.length + ' 条实例</em></span></label>';
      }).join('') : '<div class="bz-empty">所有业务对象都已在当前模型中。</div>') +
      '<div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn primary" data-bm-act="save-members" data-id="' + esc(m.id) + '">加入模型</button></div></div>';
    U.modal({ title: '添加业务对象 · ' + m.name, width: 'min(640px,94vw)', body: body });
  }
  /* 复合键编辑区（新建 / 配置共用）：按业务名展示、保存稳定字段编码；
   * 空行不生效、隐式首列不生效（必须显式选择）、重复与缺列在保存时被拒。 */
  function relJoinRowsHtml(fromCode, toCode, joins) {
    var rows = (joins && joins.length) ? joins : [{ l: '', r: '' }];
    var fo = fromCode ? objAttrs(fromCode) : [], to = toCode ? objAttrs(toCode) : [];
    return rows.map(function (j, i) {
      return '<div class="row" data-relpair="' + i + '" style="margin:4px 0">' +
        '<select class="bz-sel" data-rel-l><option value="">（选择字段）</option>' + fo.map(function (a) { return '<option value="' + esc(a) + '"' + (a === j.l ? ' selected' : '') + '>' + esc(a) + '</option>'; }).join('') + '</select>' +
        '<span class="desc" style="margin:0">↔</span>' +
        '<select class="bz-sel" data-rel-r><option value="">（选择字段）</option>' + to.map(function (a) { return '<option value="' + esc(a) + '"' + (a === j.r ? ' selected' : '') + '>' + esc(a) + '</option>'; }).join('') + '</select>' +
        '<button class="dc-x" data-bm-act="rel-pair-del" data-i="' + i + '" aria-label="删除关联字段">×</button></div>';
    }).join('');
  }
  function relJoinsPainter() {
    return function (keep) {
      var box = document.getElementById('relJoinBox'); if (!box) return;
      var f = (document.getElementById('bmNewRelFrom') || document.getElementById('bmRelFrom')) || null;
      var t = (document.getElementById('bmNewRelTo') || document.getElementById('bmRelTo')) || null;
      var fromCode = f && f.value ? f.value : (document.getElementById('bmRelFrom') || {}).dataset ? (document.getElementById('bmRelFrom') || {}).dataset.code : '';
      var toCode = t && t.value ? t.value : (document.getElementById('bmRelTo') || {}).dataset ? (document.getElementById('bmRelTo') || {}).dataset.code : '';
      box.innerHTML = relJoinRowsHtml(fromCode, toCode, keep);
    };
  }
  function collectRelJoins() {
    var out = [], bad = [];
    Array.prototype.forEach.call(document.querySelectorAll('[data-relpair]'), function (row) {
      var l = row.querySelector('[data-rel-l]'), r = row.querySelector('[data-rel-r]');
      var lv = l ? l.value : '', rv = r ? r.value : '';
      if (!lv && !rv) return;
      if (!lv || !rv) { bad.push('第 ' + (Number(row.dataset.relpair) + 1) + ' 组关联字段只填了一端（两端都要显式选择）'); return; }
      out.push({ l: lv, r: rv });
    });
    return { joins: out, bad: bad };
  }
  function validateRelJoins(joins, fromCode, toCode) {
    var errs = [], seen = {};
    if (!joins.length) errs.push('至少需要一组完整的关联字段（空行 / 隐式首列不生效）');
    var fo = objAttrs(fromCode), to = objAttrs(toCode);
    joins.forEach(function (j) {
      var k = j.l + '↔' + j.r;
      if (seen[k]) errs.push('关联字段重复：' + k);
      seen[k] = 1;
      if (fo.indexOf(j.l) < 0) errs.push('起点对象没有可用字段「' + j.l + '」');
      if (to.indexOf(j.r) < 0) errs.push('终点对象没有可用字段「' + j.r + '」');
    });
    return errs;
  }
  function relRequiredSelect(id, val) {
    return '<select class="bz-sel" id="' + id + '"><option value="">未声明（按待确认展示）</option>' +
      '<option value="1"' + (val === true ? ' selected' : '') + '>必须有对应记录</option>' +
      '<option value="0"' + (val === false ? ' selected' : '') + '>可以为空（方向允许零覆盖）</option></select>';
  }
  /* 「关系含义」控件（新增 / 编辑共用）：紧凑可选；高级选项按需打开；未映射不影响保存与发布。
   * pfx 为表单前缀（bmNewRel / bmRel）。 */
  function relSemanticRowsHtml(pfx, sem, members, fromCode, toCode) {
    var opts = semOptionsHtml(sem ? (sem.typeId + '@' + (sem.version || 'V1')) : '');
    var catOpts = SEM_CATEGORIES.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>'; }).join('');
    var genOpts = ['<option value="">（不挂靠通用语义）</option>'].concat(SEM_SEED.map(function (s) { return '<option value="' + esc(s.typeId + '@' + s.version) + '">' + esc(s.label + '（' + s.base + '）') + '</option>'; })).join('');
    var memOpts = function (sel) { return (members || []).map(function (c) { return '<option value="' + esc(c) + '"' + ((sel || []).indexOf(c) >= 0 ? ' selected' : '') + '>' + esc((DP.DEF[c] || {}).name || c) + '</option>'; }).join(''); };
    var tri = function (id, val, on, off) { return '<select class="bz-sel" id="' + id + '" style="width:auto"><option value=""' + (semTri(val) === null ? ' selected' : '') + '>未声明</option>' +
      '<option value="1"' + (semTri(val) === true ? ' selected' : '') + '>' + on + '</option><option value="0"' + (semTri(val) === false ? ' selected' : '') + '>' + off + '</option></select>'; };
    var cur = sem ? semById(sem.typeId, sem.version) : null;
    return '<div class="row"><label class="lb">关系含义</label><select class="bz-sel" id="' + pfx + 'Sem" data-bm-act="rel-sem-pick" style="min-width:220px">' + opts + '</select>' +
      '<span class="bz-chip ' + (sem ? '' : '') + '" id="' + pfx + 'SemChip">' + esc(sem ? (sem.status === 'candidate' ? '候选' : '已采纳') : '未映射') + '</span>' +
      '<button class="bz-btn sm ghost" data-bm-act="rel-sem-clear">撤销映射</button>' +
      '<span class="desc" style="margin:0">' + esc(sem ? ('当前含义：' + semText(sem) + (cur && cur.note ? '（' + cur.note + '）' : '')) : '不选也不影响保存、校验与发布；需要时再补。') + '</span></div>' +
      '<details class="bz-adv" id="' + pfx + 'SemAdv"><summary>关系含义 · 高级选项（端点类型 / 对称与传递 / 适用范围）</summary>' +
        '<div class="row"><label class="lb">允许的起点类型</label><select class="bz-sel" id="' + pfx + 'SemDomain" multiple size="3" style="min-width:180px">' + memOpts(sem && sem.domain) + '</select>' +
        '<label class="lb">允许的终点类型</label><select class="bz-sel" id="' + pfx + 'SemRange" multiple size="3" style="min-width:180px">' + memOpts(sem && sem.range) + '</select>' +
        '<span class="desc" style="margin:0">空＝未限定；起点 / 终点指允许的对象类型，与基数、关联键、是否必须分开记录。</span></div>' +
        '<div class="row"><label class="lb">对称性</label>' + tri(pfx + 'SemSym', sem && sem.symmetric, '对称（可交换）', '有方向') +
        '<label class="lb">传递性</label>' + tri(pfx + 'SemTrans', sem && sem.transitive, '可传递', '不可传递') +
        '<label class="lb">推理状态</label><span class="desc" style="margin:0">未启用（本轮无可执行规则；声明可传递不等于已允许自动推断）</span></div>' +
        '<div class="row"><label class="lb">适用范围</label><input class="bz-inp wide" id="' + pfx + 'SemScope" placeholder="可选：组织、有效时间等（留空为未声明）" value="' + esc(sem && sem.scope ? (typeof sem.scope === 'string' ? sem.scope : JSON.stringify(sem.scope)) : '') + '"></div>' +
        '<div class="row"><label class="lb">内部编码</label><span class="desc" style="margin:0">' + esc(sem ? (sem.typeId + '@' + sem.version + ' · ' + (sem.base || '—') + ' / ' + (sem.inverse || '—')) : '未映射；英文编码仅供内部识别，日常维护不需要它') + '</span></div>' +
      '</details>' +
      '<details class="bz-adv" id="' + pfx + 'SemNew"><summary>新建业务含义（用业务语言）</summary>' +
        '<div class="row"><label class="lb">业务名称 *</label><input class="bz-inp" id="' + pfx + 'SemNewLabel" placeholder="例如：供应、检验、替代">' +
        '<label class="lb">反读名称</label><input class="bz-inp" id="' + pfx + 'SemNewInv" placeholder="例如：由…供应"></div>' +
        '<div class="row"><label class="lb">含义类别</label><select class="bz-sel" id="' + pfx + 'SemNewCat">' + catOpts + '</select>' +
        '<label class="lb">挂靠通用语义</label><select class="bz-sel" id="' + pfx + 'SemNewBase">' + genOpts + '</select>' +
        '<button class="bz-btn sm primary" data-bm-act="rel-sem-create" data-pfx="' + pfx + '">创建并选用</button>' +
        '<span class="desc" style="margin:0">专业业务动词可独立创建，也可明确挂靠通用语义；同名不会自动合并。</span></div>' +
      '</details>';
  }
  function semOptionsHtml(selected) {
    return ['<option value="">未映射（保留业务原话）</option>'].concat(semList().map(function (s) {
      var v = s.typeId + '@' + s.version;
      return '<option value="' + esc(v) + '"' + (selected === v ? ' selected' : '') + '>' + esc(semText(s)) + '</option>';
    })).join('');
  }
  /* 从表单读取语义（未映射返回 null） */
  function readRelSemantic(pfx) {
    var sel = document.getElementById(pfx + 'Sem');
    if (!sel || !sel.value) return null;
    var parts = String(sel.value).split('@'), def = semById(parts[0], parts[1]) || {};
    var pick = function (id) { var el = document.getElementById(id); return el ? Array.prototype.slice.call(el.selectedOptions || []).map(function (o) { return o.value; }) : []; };
    var triOfSel = function (id) { var el = document.getElementById(id); if (!el) return null; return el.value === '1' ? true : (el.value === '0' ? false : null); };
    var scopeTxt = ((document.getElementById(pfx + 'SemScope') || {}).value || '').trim();
    return normalizeSemantic({
      typeId: parts[0], version: parts[1] || def.version || 'V1',
      label: def.label || '', inverseLabel: def.inverseLabel || '', base: def.base || '', inverse: def.inverse || '',
      domain: pick(pfx + 'SemDomain'), range: pick(pfx + 'SemRange'),
      symmetric: triOfSel(pfx + 'SemSym'), transitive: triOfSel(pfx + 'SemTrans'),
      inference: false, ruleRef: null, scope: scopeTxt ? { note: scopeTxt } : null,
      status: def.status || 'adopted'
    });
  }
  function openNewRelModal(m, preset) {
    preset = preset || {};
    var opts = m.members.map(function (c) { return '<option value="' + esc(c) + '"' + (preset.from === c ? ' selected' : '') + '>' + esc(DP.DEF[c].name) + ' · ' + esc(c) + '</option>'; }).join('');
    var from0 = preset.from || (m.members[0] || ''), to0 = preset.to || (m.members.filter(function (c) { return c !== from0; })[0] || '');
    var body = '<div class="bz-sec" style="border:0;padding:0">' +
      '<div class="row"><label class="lb">关系名称 *</label><input class="bz-inp wide" id="bmNewRelName" placeholder="例如：收货记录对应订单行"></div>' +
      '<div class="row"><label class="lb">起点 → 终点</label><select class="bz-sel" id="bmNewRelFrom">' + opts + '</select><span>→</span><select class="bz-sel" id="bmNewRelTo">' + m.members.map(function (c) { return '<option value="' + esc(c) + '"' + (to0 === c ? ' selected' : '') + '>' + esc(DP.DEF[c].name) + ' · ' + esc(c) + '</option>'; }).join('') + '</select></div>' +
      '<div class="desc" id="relDirHint"></div>' +
      '<div class="row"><label class="lb">关系基数</label><select class="bz-sel" id="bmNewRelCard">' + ['N:1', '1:N', 'N:M', '1:1'].map(function (c) { return '<option' + ((preset.card || 'N:1') === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select>' +
      '<span class="desc" style="margin:0">N:1＝起点多、终点一（每个起点行只能对应唯一终点行）</span></div>' +
      '<div class="row"><label class="lb">关联字段</label><div style="flex:1" id="relJoinBox">' + relJoinRowsHtml(from0, to0, preset.joins) + '</div></div>' +
      '<div class="row" style="margin:0"><button class="bz-btn sm" data-bm-act="rel-pair-add">＋ 添加一组关联字段</button><span class="desc" style="margin:0">复合键请逐组显式选择；不选即不生效。</span></div>' +
      '<div class="row"><label class="lb">反向名称</label><input class="bz-inp" id="bmNewRelInv" placeholder="例如：订单行被哪些收货引用（可选）">' +
      '<label class="lb">起点必需</label>' + relRequiredSelect('bmNewRelReqF') + '<label class="lb">终点必需</label>' + relRequiredSelect('bmNewRelReqT') + '</div>' +
      relSemanticRowsHtml('bmNewRel', null, m.members, from0, to0) +
      '<div class="row"><label class="lb">关系约束</label><input class="bz-inp wide" id="bmNewRelCons" placeholder="原文保留，不被解析成硬约束；必需性请用上面的显式声明"></div>' +
      '<div class="row" style="justify-content:flex-end;margin-bottom:0"><button class="bz-btn primary" data-bm-act="create-rel" data-id="' + esc(m.id) + '">创建关系</button></div></div>';
    U.modal({ title: '新建业务关系 · ' + m.name, width: 'min(820px,95vw)', body: body });
  }

  /* ---------------- 页面：模型设计 ---------------- */
  /* 指标行的「本模型关系选择」：跨对象指标在模型内选定使用哪条关系（按业务名称 + 方向 + 关联字段）。
   * - 从未指定且唯一兼容 → 保留自动采用（不给用户增加步骤，选项显示「自动采用」）。
   * - 多条兼容（多解）或原绑定失效 → 就地要求选择，并说明原因与影响范围（仅当前模型）。 */
  function metricRelPickerHtml(m, x) {
    var md = modelRelationFor(x.spec || {}, m, x.id);
    if (!md.need) return '';
    var ad = adoptedRelation(m, x);
    var need = ad.how === 'ambiguous' || ad.how === 'explicit-invalid';
    var autoTxt = md.usable.length > 1 ? '（未选择：多条可用，必须选择）' : (md.usable.length === 1 ? '（不指定：自动采用唯一兼容关系）' : '（无可用关系）');
    var opts = md.usable.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (ad.how === 'explicit' && ad.relId === c.id ? ' selected' : '') + '>' +
        esc(c.name + '（' + c.dir + '）· ' + c.keys) + '</option>';
    }).join('');
    var chip = need ? '<span class="bz-chip bad">待选择</span>' : (ad.how === 'unique-compatible' ? '<span class="bz-chip">自动采用</span>' : (ad.how === 'explicit' ? '<span class="bz-chip ok">已指定</span>' : ''));
    return '<div class="row" style="margin:4px 0 0;align-items:center">' +
      '<label class="lb" style="width:auto">本模型关系选择</label>' +
      '<select class="bz-sel" id="bm-metrel-' + esc(x.id) + '" data-bm-act="met-rel-bind" data-id="' + esc(m.id) + '" data-met="' + esc(x.id) + '"' +
      (need ? ' style="border-color:rgba(192,38,38,.55)"' : '') + '>' +
      '<option value=""' + (ad.how === 'explicit' ? '' : ' selected') + '>' + esc(autoTxt) + '</option>' + opts + '</select>' + chip +
      '<span class="desc" style="margin:0">' + esc(ad.reason) +
      (ad.how === 'explicit-invalid' ? ('；原绑定 ' + esc(ad.invalidRel || '—') + ' 已失效，请重新选择（不会暗中改绑）') : '') +
      '；仅影响本模型，选定后直接发布即可（发布时自动正式校验本次输入）。</span></div>';
  }
  function modelView(p) {
    if (!p || !p.m) { ST.model = ''; return modelCatalog(p || {}); }
    ST.model = p.m;
    var m = ensureModel(p.m);
    if (!m) { ST.model = ''; return modelCatalog(p || {}); }
    ensureMetrics();
    var objCount = m.members.length, relCount = m.relations.length;
    var chk = m.checks;
    /* 校验与发布只看**正式校验**（同一组已发布输入 + 当前定义）；草稿校验只作设计预览。
     * 已确认且输入未变则复用留存结论，否则按当前输入即时评估（不写状态）——界面只渲染这一份结果。
     * 首次未校验、定义换绑、来源更新都不阻断发布：点发布会在同一次操作内自动跑正式校验。 */
    var sigNow = memberSig(m);
    var fchkStore = m.formalChecks || null;
    var fchk = (fchkStore && fchkStore.sig === sigNow) ? fchkStore : runChecks(m, { formal: true, noStore: true });
    var fchkFresh = fchk.sig === sigNow;
    var noChangeNow = !!(m.version && m.pubSig && m.pubSig === fchk.sig);
    var countTxt = fchk.errors ? '<b class="bz-bad">' + fchk.errors + ' 项阻断</b>'
      : (fchk.warns ? '<b style="color:var(--warn)">' + fchk.warns + ' 项提醒</b>' : '<b class="bz-ok">无阻断、无提醒</b>');
    /* 中性观测类（如「关系定义与数据观测」）单独标注：既不算阻断/提醒，也不用绿色对钩表示匹配事实 */
    var obsChip = (fchk.infos ? '<span class="bz-chip">' + fchk.infos + ' 类含数据观测</span>' : '');
    var chkChip = (noChangeNow ? '<span class="bz-chip ok">已发布且输入未变</span> ' : '') +
      (fchk.errors ? '<span class="bz-chip bad">' + fchk.errors + ' 项阻断</span>'
        : (fchk.warns ? '<span class="bz-chip warn">' + fchk.warns + ' 项提醒</span>' : '<span class="bz-chip ok">校验通过</span>')) +
      (obsChip ? ' ' + obsChip : '');
    var chkLine = fchkFresh
      ? ('正式校验 ' + countTxt + ' · 校验时间 ' + esc(fchk.at) + (noChangeNow ? ' · 与上次发布一致，无需重复发布' : ''))
      : (fchkStore
        ? ('上次校验（' + esc(fchkStore.at) + '）的结论已失效：定义 / 映射 / 来源版本 / 关系或指标绑定已变化；以下为按当前输入即时评估 — ' + countTxt)
        : ('尚未校验；以下为按当前输入即时评估 — ' + countTxt + '。点「校验」留存本次结论，直接发布也会在同一次操作内自动校验。'));
    var frNow = formalPin(m);
    /* 草稿变更即标记：已发布版本与当前设计分开，旧版本不被新定义改写 */
    var changedSincePub = !!(m.version && m.pubSig && m.pubSig !== memberSig(m));
    var stateTag = m.version ? (changedSincePub ? U.tag('已发布 ' + m.version + ' · 输入或设计已变更（未发布）', 'warn') : U.tag('已发布 ' + m.version, 'ok')) : (m.status === '停用' ? U.tag('已停用', 'bad') : (chk ? (chk.errors ? U.tag('设计预览未通过', 'bad') : U.tag('设计预览通过 · 待正式校验', 'warn')) : U.tag('未验证', '')));
    var linked = modelMetrics(m);                       /* 仅本模型引用的指标；缺 metricIds 视为零引用 */
    var orphans = orphanMetricIds(m);
    var recs = recommendMetrics(m);
    var metricSection = '<section class="bz-sec" id="bmSecMetrics"><h3><span class="idx">03</span>指标关联 <span class="bz-chip">' + linked.length + ' 个</span>' +
      '<button class="bz-btn sm primary" style="margin-left:auto" data-bm-act="met-add" data-id="' + esc(m.id) + '">＋ 添加业务指标</button></h3>' +
      '<div class="desc">模型只引用指标；口径在「业务指标管理」维护。可在模型内直接新增（同一表单与存储），也可跳转完善后返回本页。</div>' +
      (legacyMetricModel(m) ? '<div class="bz-amb">本模型没有指标引用字段（旧数据）：已按「零引用」处理（<b>不默认引用全库</b>）。如确有历史引用，请手动重新选择并保存。</div>' : '') +
      (orphans.length ? '<div class="bz-prop-warn">引用丢失：' + esc(orphans.join('、')) + ' 已不在指标库中 → 请重新选择或移出（会阻断正式发布与导出）</div>' : '') +
      (linked.length ? linked.map(function (x) {
        var st = metricCheckItems(x, m, { source: 'formal' });
        var spec = x.spec || {};
        var bads = st.items.filter(function (t) { return t.level !== 'ok'; });
        return '<div class="bm-metrow"><div class="h"><b>' + esc(x.name) + '</b>' +
          '<span class="bz-chip ' + (x.status === '已确认' ? 'ok' : 'warn') + '">' + esc(x.enabled === false ? '停用' : x.status) + '</span>' +
          (spec.basis && SPEC_BASES[spec.basis] ? '<span class="bz-chip">' + esc(SPEC_BASES[spec.basis].label) + '</span>' : (spec.kind && SPEC_KINDS[spec.kind] ? '<span class="bz-chip">' + esc(SPEC_KINDS[spec.kind].split('（')[0]) + '</span>' : '<span class="bz-chip warn">口径未配置</span>')) +
          '<span class="bz-chip ' + (st.errors ? 'bad' : (st.warns ? 'warn' : 'ok')) + '">' + (st.errors ? (st.errors + ' 项阻断') : (st.warns ? '暂无可计算样本' : '可计算')) + '</span>' +
          '<button class="bz-text-btn" style="margin-left:auto" data-bm-act="met-goto" data-id="' + esc(m.id) + '" data-met="' + esc(x.id) + '">完善口径</button>' +
          '<button class="bz-text-btn" data-bm-act="met-unlink" data-id="' + esc(m.id) + '" data-met="' + esc(x.id) + '">移出（仅解除本模型引用）</button></div>' +
          '<div class="desc" style="margin:2px 0 0">口径摘要：' + esc(specFormulaText(spec)) + '</div>' +
          metricRelPickerHtml(m, x) +
          (bads.length ? '<div class="desc" style="margin:2px 0 0">' + esc(bads.map(function (t) { return t.text; }).join('；')) + '</div>' : '') +
          '</div>';
      }).join('') : '<div class="bz-empty">当前模型 0 个指标引用。点右上「＋ 添加业务指标」从指标库选择，或就地新建。</div>') +
      (recs.length ? '<details class="bz-adv"><summary>可复用指标推荐（' + recs.length + ' 个，需你选择）</summary><div class="desc">' +
        esc(recs.slice(0, 6).map(function (r) { return r.name + '（' + (r.score ? ('匹配度 ' + r.score) : '低匹配') + '）：' + r.why; }).join('；')) + '</div></details>' : '') +
      '</section>';
    return '<div class="bz-bar"><button class="bz-btn ghost" data-bm-act="back-catalog">← 模型目录</button><span class="sp"></span><span class="bz-chip blue">' + esc(m.id) + '</span><span class="bz-chip">' + esc(domainName(m.domain)) + '</span>' + stateTag + '</div>' +
      U.pageHead({
        title: m.name,
        brief: '把业务对象组织成可读的关系网络。<b>关系由你定义，当前数据只给观测事实</b>（命中条数不判定关系对错，也不阻断发布）；发布后形成模型版本供下游引用。',
        tags: [U.tag('业务建模', 'b'), U.tag('模块03', 'b'), U.tag(m.id, 'b')]
      }) +
      '<div class="bz-bar" style="margin:-4px 0 12px"><button class="bz-btn sm ghost" data-bm-act="model-settings" data-id="' + esc(m.id) + '">模型设置</button>' +
      '<button class="dc-more-btn" data-bm-act="bm-more" data-kind="model" data-id="' + esc(m.id) + '" aria-label="更多操作" title="更多操作">⋯</button></div>' +
      U.statBar([
        { label: '模型对象', value: objCount, sub: '可从全局对象池自由选择' },
        { label: '业务关系', value: relCount, sub: '按当前数据给出观测事实' },
        { label: '校验结果', value: chk ? (chk.errors ? chk.errors + ' 阻断' : (chk.warns ? chk.warns + ' 提醒' : '无阻断、无提醒')) : '未运行', tone: chk ? (chk.errors ? 'bad' : (chk.warns ? 'warn' : 'ok')) : '', sub: chk ? chk.at : '点「校验」查看结果' },
        { label: '当前版本', value: m.version || '—', sub: m.version ? m.at : '验证通过后可发布' }
      ]) +
      '<div class="bz-bar bz-toolbar" style="margin:-2px 0 12px"><span class="desc" style="margin:0">前置依赖可独立处理：</span>' +
      '<button class="bz-btn sm ghost" data-bm-act="go-sources">数据接入与发布</button>' +
      '<button class="bz-btn sm ghost" data-bm-act="go-metrics">业务指标管理</button>' +
      '<span class="desc" style="margin:0">来源发布与指标确认互不影响，也不阻断其他模型。</span></div>' +
      impactHtml(m) +
      '<section class="bz-sec" id="bmSecMembers"><h3><span class="idx">01</span>模型组成 <span class="bz-chip">' + esc(m.name) + '</span>' + stateTag +
      '<button class="bz-btn sm primary" style="margin-left:auto" data-bm-act="add-member" data-id="' + esc(m.id) + '">＋ 添加业务对象</button></h3>' +
      '<div class="desc">' + esc(m.desc || '尚未填写模型说明') + '</div>' +
      '<div class="bm-members">' + (m.members.length ? m.members.map(function (c) {
        var d = DP.DEF[c]; if (!d) return '<span class="bm-member bad"><b>对象不存在</b><em>' + esc(c) + '</em></span>';
        var inst = DP.inst(c);
        return '<span class="bm-member' + (d.status === '停用' ? ' bad' : '') + '" data-bm-obj="' + c + '"><b>' + esc(d.name) + '</b><em>' + inst.rows.length.toLocaleString() + ' 条</em><i class="' + (inst.published ? 'ok' : 'warn') + '"></i>' +
          '<button class="bm-x" title="从模型移除" data-bm-act="rm-member" data-id="' + esc(m.id) + '" data-code="' + esc(c) + '">×</button></span>';
      }).join('') : '<div class="bz-empty">空模型：先添加业务对象，再配置关系和指标。</div>') + '</div>' +
      '<div class="desc" style="margin:8px 0 0">对象与属性映射只在「业务对象管理」维护；本页引用，不重复定义。</div></section>' +

      '<section class="bz-sec" id="bmSecCanvas"><h3><span class="idx">02</span>关系画布' +
      '<button class="bz-btn sm" style="margin-left:auto" data-bm-act="new-rel" data-id="' + esc(m.id) + '">＋ 新建关系</button></h3><div class="desc">节点为业务对象实例数；连线为业务关系。点击节点查看对象，点击连线配置关系；当前数据的匹配情况在关系明细里按需查看。</div>' +
      (g.BMWorkbench ? bmCanvasHost() : '<div class="bz-model"><div class="bm-canvas">' + svgCanvas(m) + '</div><div class="bz-rels">' + (m.relations.length ? m.relations.map(function (r) {
        var rc = (chk && (chk.rels || []).filter(function (x) { return x.id === r.id; })[0]) || relCheck(r);
        var dg = rc.diagnosis || {}, st = dg.status || 'unknown';
        var chipTxt = relStatusLabel(st);
        return '<div class="bz-rel ' + (st === 'blocked' || st === 'unknown' ? 'bad' : '') + '"><div class="h"><b>' + esc(r.name) + '</b><span class="bz-chip">' + esc(r.card) + '</span>' +
          '<span class="bz-chip ' + (st === 'blocked' || st === 'unknown' ? 'bad' : '') + '">' + chipTxt + '</span>' +
          (r.inverseName ? '<span class="bz-chip">反向：' + esc(r.inverseName) + '</span>' : '') +
          '<button class="bz-text-btn" style="margin-left:8px" data-bm-act="rel-diag" data-id="' + esc(m.id) + '" data-rel="' + esc(r.id) + '">关系明细</button>' +
          '<button class="bz-btn sm ghost" style="margin-left:auto" data-bmv2-rel="' + esc(r.id) + '">配置</button>' +
          '<button class="dc-more-btn" data-bm-act="bm-more" data-kind="rel" data-id="' + esc(m.id) + '" data-rel="' + esc(r.id) + '" aria-label="更多操作" title="更多操作">⋯</button></div>' +
          '<div class="path">' + esc((DP.DEF[r.from] || {}).name || r.from) + ' → ' + esc((DP.DEF[r.to] || {}).name || r.to) + (r.via ? '（经 ' + esc((DP.DEF[r.via] || {}).name || r.via) + '）' : '') + ' · ' + esc((r.joins || []).map(function (j) { return j.l; }).join('+')) + '</div>' +
          '<div class="path">关系含义：' + esc(r.semantic ? semText(r.semantic) : '未声明（保留业务原话）') + '</div>' +
          '<div class="stats"><span>记录 <b>' + (rc.rows || 0).toLocaleString() + '</b></span><span>有对应 <b>' + (rc.matched || 0).toLocaleString() + '</b></span><span>无对应 <b>' + (dg.from && dg.from.none !== null ? dg.from.none : '—') + '</b></span><span>空键 <b>' + (dg.from && dg.from.missingKey !== null ? dg.from.missingKey : '—') + '</b></span></div>' +
          '<div class="path">' + esc(obsFactsText(rc)) + '</div>' +
          ((dg.issues || []).length ? '<div class="orph">' + esc((dg.issues || []).slice(0, 2).map(function (x) { return x.text; }).join('；')) + '</div>' : '') + '</div>';
      }).join('') : '<div class="bz-empty">尚未定义业务关系。单对象模型可直接验证；需要跨对象分析时点击“新建关系”。</div>') + '</div></div>') + '</section>' +

      metricSection +

      '<section class="bz-sec"><h3><span class="idx">04</span>跨模型关联</h3><div class="desc">共享同一业务对象的模型会自动形成跨模型关联；下游可按共享对象对齐口径。</div>' +
      crossModelHtml(m) + '</section>' +

      /* 05 校验与发布（合并原 05 模型验证 + 06 发布与追溯）：一个区域两种操作，校验始终执行、是否先点由用户选择 */
      '<section class="bz-sec" id="bmSecCheck"><h3><span class="idx">05</span>校验与发布 ' + chkChip +
      '<button class="bz-btn sm ghost" style="margin-left:auto" data-bm-act="check">校验</button>' +
      '<button class="bz-btn sm primary" data-bm-act="publish" data-id="' + esc(m.id) + '">' + (m.version ? '发布新版本' : '发布模型') + '</button></h3>' +
      '<div class="desc">发布与导出只认正式校验：按<b>已发布的主辅来源版本</b>与<b>当前模型定义</b>检查；草稿数据只作设计预览，不进入正式结果。</div>' +
      '<div class="desc" style="margin:6px 0 8px">' + chkLine + '</div>' +
      formalInputHtml(m, frNow) +
      checksHtml(fchk, 'formal', m) +
      /* 两个块都可展开/收起；「本次发布内容与变更」默认展开（含逐条关系的明细与配置入口），
       * 「历史版本与追溯」在已有版本时默认展开，便于逐版查看与下载。 */
      '<details class="bz-adv" style="margin-top:10px" open><summary>本次发布内容与变更</summary>' + pubScopeHtml(m, frNow, fchk) + '</details>' +
      '<details class="bz-adv" style="margin-top:6px"' + (m.history.length ? ' open' : '') + '><summary>历史版本与追溯' + (m.history.length ? '（' + m.history.length + ' 个版本）' : '') + '</summary>' + historyHtml(m) + '</details>' +
      (ST.trace && m.version ? '<div class="bz-trace" style="margin-top:12px">' + traceHtml(m) + '</div>' : '') + '</section>';
  }

  /* 正式取数输入：本次候选（最新已发布）来源版本、与现行引用版本的差异、缺失（不回退草稿）。
   * 校验与发布共用这一组输入，界面只在这里展示一次，避免两处口径不一致。 */
  function formalInputHtml(m, fr) {
    var src = (fr.sources || []).map(function (s) {
      return esc(s.object + '（' + s.role + '）' + s.source + '：' + s.version + ' · ' + s.rows + ' 条' + (s.published ? '' : '（未发布）'));
    }).join('；');
    var drift = (fr.drift || []).map(function (d) { return esc(d.object + ' ' + d.role + ' ' + d.was + ' → ' + d.now); }).join('；');
    var miss = (fr.missing || []).map(function (d) { return esc(d.object + ' ' + d.role + ' ' + d.reason); }).join('；');
    return '<div class="bz-sec" style="border:0;padding:0;margin:0 0 8px">' +
      '<div class="bz-tr"><div class="k">正式取数输入</div><div class="v">' + (src || '—') + '</div></div>' +
      (drift ? '<div class="bz-tr"><div class="k">与现行引用版本差异</div><div class="v">' + drift + '（发布新版本将引用新版本，旧版本仍保留原引用）</div></div>' : '<div class="bz-tr"><div class="k">与现行引用版本差异</div><div class="v">与现行引用一致</div></div>') +
      (miss ? '<div class="bz-prop-warn">正式取数缺少已发布版本：' + miss + '（不回退草稿）</div>' : '') +
      '</div>';
  }
  /* 本次发布将冻结的内容：成员对象引用的已发布数据版本与映射确认数、关系配置与必需性三态、指标实际采用关系。
   * 只陈述“这一次会写成什么”，不代替正式校验结论（结论只保留在 05 区一处）。 */
  function pubScopeHtml(m, fr, chk) {
    var rows = [];
    (m.members || []).forEach(function (code) {
      var d = DP.DEF[code] || {}, os = DP.objState(code);
      var main = (fr.sources || []).filter(function (x) { return x.object === code && x.role === '主来源'; })[0];
      var aux = (fr.sources || []).filter(function (x) { return x.object === code && x.role === '辅助来源'; });
      var attrs = (os.attrs || []).filter(function (a) { return !a.auto && a.status !== '停用'; });
      var conf = attrs.filter(function (a) { return ((os.map || {})[a.code] || {}).status === '已确认' && ((os.map || {})[a.code] || {}).field; }).length;
      var txt = main ? (esc(main.source) + '：' + (main.published ? esc(main.version) : '<b class="bz-bad">未发布</b>') + ' · ' + (main.rows || 0).toLocaleString() + ' 条')
        : '<b class="bz-bad">无主来源</b>';
      if (aux.length) txt += '；辅助 ' + aux.map(function (a) { return esc(a.source) + '：' + (a.published ? esc(a.version) : '<b class="bz-bad">未发布</b>'); }).join('、');
      txt += ' · 属性映射已确认 ' + conf + '/' + attrs.length;
      rows.push('<div class="bz-tr"><div class="k">' + esc(d.name || code) + '</div><div class="v">' + txt + '</div></div>');
    });
    (m.relations || []).forEach(function (r) {
      var rc = (chk && (chk.rels || []).filter(function (x) { return x.id === r.id; })[0]) || relCheck(r, { source: 'formal' });
      var dg = rc.diagnosis || {};
      rows.push('<div class="bz-tr"><div class="k">关系 · ' + esc(r.name) + '</div><div class="v">' + esc(r.card) + ' · 键 ' +
        esc((r.joins || []).map(function (j) { return j.l + '↔' + j.r; }).join('、')) + ' · 起点 ' + esc(reqLabel(r.requiredFrom)) + ' / 终点 ' + esc(reqLabel(r.requiredTo)) +
        ' · ' + esc(relStatusLabel(dg.status || 'unknown')) + '：' + esc(obsFactsText(rc)) +
        ' · 含义 ' + esc(r.semantic ? semText(r.semantic) : '未声明') +
        ' <button class="bz-text-btn" data-bm-act="rel-diag" data-id="' + esc(m.id) + '" data-rel="' + esc(r.id) + '">关系明细</button>' +
        ' <button class="bz-text-btn" data-bmv2-rel="' + esc(r.id) + '">配置关系</button></div></div>');
    });
    modelMetrics(m).forEach(function (x) {
      var ad = adoptedRelation(m, x);
      var how = ad.how === 'none' ? '单对象口径'
        : (ad.how === 'explicit' ? '已指定 ' + esc(ad.relId)
          : (ad.how === 'unique-compatible' ? '自动采用 ' + esc(ad.relId)
            : (ad.how === 'ambiguous' ? '<b class="bz-bad">多解待选择</b>'
              : (ad.how === 'explicit-invalid' ? '<b class="bz-bad">原绑定 ' + esc(ad.invalidRel || '—') + ' 已失效</b>' : '<b class="bz-bad">无可匹配关系</b>'))));
      rows.push('<div class="bz-tr"><div class="k">指标 · ' + esc(x.name) + '</div><div class="v">口径 v' + (x.specRev || 0) + ' · 关系 ' + how + '</div></div>');
    });
    return '<div class="bz-trace" style="margin-top:6px">' + (rows.length ? rows.join('') : '<div class="bz-empty">尚未添加业务对象</div>') + '</div>';
  }
  /* 历史版本与追溯：逐版查看原值与导出（冻结快照），当前版本另给追溯链与契约导出入口 */
  function historyHtml(m) {
    var body = m.history.length
      ? '<div class="bz-scroll" style="margin-top:8px"><table class="bz-table"><thead><tr><th>版本</th><th>发布时间</th><th>发布人</th><th>引用数据版本</th><th>说明</th><th style="width:150px">该版本</th></tr></thead><tbody>' +
        m.history.slice().reverse().map(function (h) {
          var hasSnap = !!((m.versions || {})[h.v]);
          return '<tr><td class="attr">' + esc(h.v) + (hasSnap ? '' : ' <span class="bz-chip warn">无快照</span>') + '</td><td>' + esc(h.at) + '</td><td>' + esc(h.by) + '</td><td>' + esc(h.dataVersions || '—') + '</td><td class="why">' + esc(h.note || '') + '</td>' +
            '<td>' + (hasSnap ? ('<button class="bz-text-btn" data-bm-act="view-ver" data-id="' + esc(m.id) + '" data-ver="' + esc(h.v) + '">查看原值</button>' +
              '<button class="bz-text-btn" data-bm-act="export" data-id="' + esc(m.id) + '" data-ver="' + esc(h.v) + '">导出</button>') : '<span class="desc" style="margin:0">无法完整还原</span>') + '</td></tr>';
        }).join('') + '</tbody></table></div>'
      : '<div class="bz-empty" style="margin-top:8px">尚未发布版本。发布后会保留每次版本引用的数据版本，便于回溯。</div>';
    return '<div class="row" style="margin-top:8px"><button class="bz-btn ghost" data-bm-act="trace" ' + (m.version ? '' : 'disabled') + '>查看追溯链</button>' +
      '<button class="bz-btn ghost" data-bm-act="export" ' + (m.version ? '' : 'disabled') + '>导出下游契约（当前版本）</button></div>' + body;
  }
  function crossModelHtml(m) {
    var out = [];
    Object.keys(biz().models || {}).forEach(function (id) {
      if (id === m.id) return;
      var o = biz().models[id], shared = (o.members || []).filter(function (c) { return (m.members || []).indexOf(c) >= 0; });
      if (shared.length) out.push({ id: id, name: o.name, shared: shared, version: o.version });
    });
    if (!out.length) return '<div class="bz-empty">当前没有其他模型共享业务对象。新建另一个模型并加入相同对象后，这里会自动出现跨模型关联。</div>';
    return out.map(function (x) {
      return '<div class="bz-tr"><div class="k">' + esc(x.name) + '</div><div class="v"><b>' + esc(x.id) + '</b> <span>共享 ' + x.shared.map(function (c) { return esc((DP.DEF[c] || {}).name || c); }).join('、') + (x.version ? ' · 已发布 ' + esc(x.version) : ' · 未发布') + '</span></div></div>';
    }).join('');
  }

  /* ---------------- 交互式画布适配层（B 交付的独立资源；宿主只提供只读快照与动作） ---------------- */
  function bmCanvasHost() { return '<div class="bmw-host" data-bm-workbench></div>'; }
  /* 节点计数与状态必须同源：优先「设计预览（草稿行）」，草稿取不到时才改用已发布版本并如实标注口径。
   * 未知一律 null（显示 —），真实 0 显示 0；不拿「存在已发布版本」去顶替草稿数量。 */
  function bmNodeMeasure(code) {
    var out = { count: null, basis: 'unknown', ver: '', pubCount: null, pubVer: '', pubErr: '', srcName: '', src: '' };
    var draft = DP.inst(code);
    out.src = draft.src || ''; out.srcName = (R.object(draft.src) || {}).name || '';
    var draftUsable = !draft.err && !draft.reason && !!draft.src;
    if (draftUsable) { out.basis = 'draft'; out.count = draft.rows.length; out.ver = draft.currentVer || ''; }
    var formal = null;
    try { formal = DP.formalInst(code); } catch (e) { formal = { err: String((e && e.message) || e) }; }
    if (formal && !formal.err && formal.rows) { out.pubCount = formal.rows.length; out.pubVer = formal.ver || ''; }
    else out.pubErr = (formal && formal.err) || '';
    if (out.basis !== 'draft' && out.pubCount !== null) { out.basis = 'formal'; out.count = out.pubCount; out.ver = out.pubVer; }
    return out;
  }
  function bmSnapshot(m, chk) {
    var nodes = (m.members || []).map(function (code) {
      var def = DP.DEF[code], os = DP.objState(code), mz = bmNodeMeasure(code);
      var attrs = (os.attrs || []).filter(function (a) { return !a.auto && a.status !== '停用'; }).map(function (a) {
        var mm = (os.map || {})[a.code] || {};
        return { code: a.code, label: a.label || a.code, req: !!a.req, mapped: !!(mm.field && mm.status === '已确认') };
      });
      return {
        id: code, name: def ? def.name : code, count: mz.count, basis: mz.basis,
        status: def ? (def.status === '停用' ? '已停用' : (mz.basis === 'formal' ? '已发布' : (mz.basis === 'draft' ? '草稿' : '口径未知'))) : '对象不存在',
        identity: DP.identity(code) || [],
        grain: def ? (def.grain || '') : '', srcVer: mz.ver, srcName: mz.srcName,
        pubCount: mz.pubCount, pubVer: mz.pubVer, pubErr: mz.pubErr,
        published: mz.basis === 'formal', attrs: attrs
      };
    });
    var rels = (m.relations || []).map(function (r) {
      var rc = (chk && (chk.rels || []).filter(function (x) { return x.id === r.id; })[0]) || relCheck(r);
      return {
        id: r.id, from: r.from, to: r.to, name: r.name, card: r.card, joins: (r.joins || []).slice(),
        constraint: r.constraint || '', desc: r.desc || '', via: r.via || '',
        inverseName: r.inverseName || '',
        requiredFrom: (r.requiredFrom === true ? true : (r.requiredFrom === false ? false : null)),
        requiredTo: (r.requiredTo === true ? true : (r.requiredTo === false ? false : null)),
        /* 关系含义（可选）：画布只读展示，正反读法由语义给出；未声明不补造 */
        semantic: r.semantic ? {
          typeId: r.semantic.typeId || '', version: r.semantic.version || '', label: r.semantic.label || '',
          inverseLabel: r.semantic.inverseLabel || '', base: r.semantic.base || '', inverse: r.semantic.inverse || '',
          symmetric: r.semantic.symmetric === true, transitive: r.semantic.transitive === true ? true : (r.semantic.transitive === false ? false : null),
          inference: r.semantic.inference === true, scope: r.semantic.scope ? JSON.parse(JSON.stringify(r.semantic.scope)) : null,
          status: r.semantic.status || 'adopted', note: (semById(r.semantic.typeId, r.semantic.version) || {}).note || ''
        } : null,
        semanticUnknown: !r.semantic,
        check: rc
      };
    });
    var metrics = modelMetrics(m).map(function (mt) {
      var ids = objIdSet(mt);
      return {
        id: mt.id, name: mt.name, status: mt.enabled === false ? '停用' : (mt.status || ''),
        objectIds: ids.objs, relationIds: ids.rels, depText: (mt.deps || []).slice(),
        specHint: (mt.spec && mt.spec.object) || '',
        relBinding: bmRelBinding(m, mt)
      };
    });
    return {
      modelId: m.id, modelName: m.name, version: m.version || '', status: m.status || '',
      nodes: nodes, relations: rels, metrics: metrics,
      basis: { relation: '设计预览（草稿行）', count: '设计预览（草稿行）', nodeLike: true }
    };
  }
  /* 指标在本模型内的实际关系绑定（与 1A modelRelationFor 同判断）：区分已选 / 未决 / 候选不兼容 / 显式绑定失效 / 无需关系。
   * 只读，不改任何业务数据；历史快照口径由指标卡与下游契约负责，本画布只显示当前设计。 */
  function bmRelBinding(m, mt) {
    var out = { available: false, need: false, other: '', chosen: '', explicit: '', usable: [], candidates: [],
      pairs: [], undecided: false, incompatible: false, stale: false, none: false, reason: '' };
    if (!BMV2.modelRelationFor) { out.reason = '宿主未提供 modelRelationFor'; return out; }
    if (!mt || !mt.spec) { out.reason = '该指标尚未配置可执行口径'; return out; }
    var md;
    /* 宿主 modelRelationFor 对 spec 缺失不做防护（会抛错）；这里兜底，避免一处口径缺失拖垮整块画布 */
    try { md = BMV2.modelRelationFor(mt.spec, m, mt.id); }
    catch (e) { out.reason = '关系绑定读取失败：' + String((e && e.message) || e); return out; }
    if (!md) { out.reason = '宿主未返回关系绑定'; return out; }
    out.available = true;
    out.need = !!md.need;
    out.other = md.other || '';
    out.chosen = md.chosen || '';
    out.explicit = ((m.metricRel || {})[mt.id]) || '';
    out.usable = (md.usable || []).map(function (c) { return c.id; });
    out.candidates = (md.candidates || []).map(function (c) { return { id: c.id, name: c.name, dir: c.dir, keys: c.keys, compat: !!c.compat }; });
    out.pairs = (md.pairs || []).map(function (p) { return p.l + ' → ' + p.r; });
    out.none = !!(md.need && !out.candidates.length);
    out.incompatible = !!(md.need && out.candidates.length && !out.usable.length);
    out.undecided = !!(md.need && out.usable.length > 1 && !out.chosen);
    out.stale = !!(out.explicit && out.usable.indexOf(out.explicit) < 0);
    return out;
  }
  function objIdSet(mt) {
    var objs = [], rels = [];
    function push(list, v) { if (v && list.indexOf(v) < 0) list.push(v); }
    (mt.deps || []).forEach(function (d) {
      var s = String(d); var i = s.indexOf('.');
      if (i > 0) push(objs, s.slice(0, i)); else if (/^REL-/i.test(s)) push(rels, s);
    });
    var spec = mt.spec || {};
    push(objs, spec.object); push(objs, (spec.link || {}).other);
    if (spec.rel && rels.indexOf(spec.rel) < 0) push(rels, spec.rel);
    return { objs: objs, rels: rels };
  }
  function bmActions(m) {
    return {
      addMember: function () { openMemberModal(modelById(m.id) || m); },
      addMetric: function () { openMetricPicker(m.id); },
      newRelation: function (preset) { openNewRelModal(modelById(m.id) || m, preset || {}); },
      editRelation: function (id) { openRelModal(id); },
      openObject: function (code) { U.go('bizobj', { obj: code }); },
      openMetric: function (id) { U.go('bizmetric', { met: id, back: m.id }); },
      removeMember: function (code) {
        /* 复用宿主既有移出流程（引用检查 / 影响清单 / 二次确认），不直接改写业务数据 */
        var btn = document.querySelector('[data-bm-act="rm-member"][data-id="' + m.id + '"][data-code="' + code + '"]');
        if (btn) btn.click(); else U.toast('未找到该对象的移出入口，请在「模型组成」中操作');
      },
      relationMore: function (id, anchor) {
        U.menu.open(anchor, 'bmw-rel:' + m.id + ':' + id,
          '<button role="menuitem" data-bm-act="copy-rel" data-id="' + esc(m.id) + '" data-rel="' + esc(id) + '">复制</button>' +
          '<div class="dc-menu-sep"></div>' +
          '<button role="menuitem" class="danger" data-bm-act="del-rel" data-id="' + esc(m.id) + '" data-rel="' + esc(id) + '">删除</button>');
      }
    };
  }
  function bmMount(host, m, chk) {
    if (!g.BMWorkbench || !host || !m) return null;
    try { if (ST.bmInst && ST.bmInst.destroy) ST.bmInst.destroy(); } catch (e) { }
    ST.bmInst = null;
    var slot = host.querySelector('[data-bm-workbench]');
    if (!slot) return null;
    try {
      ST.bmInst = g.BMWorkbench.mount(slot, bmSnapshot(m, chk), bmActions(m));
      return ST.bmInst;
    } catch (e) {
      console.error('[BMWorkbench] 画布挂载失败，回落到静态画布', e);
      slot.innerHTML = '<div class="bz-empty">交互式画布加载失败：' + esc(String((e && e.message) || e)) + '（页面其余功能不受影响）</div>';
      return null;
    }
  }

  function svgCanvas(m) {
    var W = 150, H = 62, nodes = {}, edges = [];
    var fixed = m.id === 'BM-PROC';
    if (fixed) {
      nodes = {
        'OBJ-SUP': { x: 30, y: 38 }, 'OBJ-MAT': { x: 30, y: 300 },
        'OBJ-PO': { x: 290, y: 38 }, 'OBJ-POITEM': { x: 290, y: 200 },
        'OBJ-RCV': { x: 560, y: 120 }, 'OBJ-SUP-MAT': { x: 560, y: 300 }
      };
    } else {
      m.members.forEach(function (id, i) {
        nodes[id] = { x: 30 + (i % 3) * 230, y: 30 + Math.floor(i / 3) * 120 };
      });
    }
    function center(id) { var n = nodes[id]; return n ? { x: n.x + W / 2, y: n.y + H / 2 } : null; }
    var chk = m.checks;
    function rcOf(id) { return ((chk && chk.rels) || []).filter(function (r) { return r.id === id; })[0]; }
    function edge(id, a, b, label, curve, pos) {
      if (!nodes[a] || !nodes[b]) return;
      var A = center(a), B = center(b), rc = rcOf(id);
      var color = rc ? (rc.error || rc.unmatched ? '#c03838' : '#1e40af') : '#94a3b8';
      var mid = pos || { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 - (curve || 0) };
      var path = curve ? 'M' + A.x + ' ' + A.y + ' Q' + ((A.x + B.x) / 2) + ' ' + ((A.y + B.y) / 2 - curve - 8) + ' ' + B.x + ' ' + B.y : 'M' + A.x + ' ' + A.y + ' L' + B.x + ' ' + B.y;
      edges.push('<g class="bm-edge" data-bmv2-rel="' + id + '"><path d="' + path + '" stroke="' + color + '" stroke-width="1.6" fill="none" marker-end="url(#bmArrow)"/>' +
        (label ? '<rect x="' + (mid.x - 44) + '" y="' + (mid.y - 22) + '" width="88" height="18" rx="9" fill="#fff" stroke="' + color + '" stroke-opacity=".35"/>' +
        '<text x="' + mid.x + '" y="' + (mid.y - 9) + '" text-anchor="middle" font-size="10.5" fill="' + color + '">' + esc(label) + (rc && !rc.error ? ' ' + rc.rate + '%' : '') + '</text>' : '') + '</g>');
    }
    if (fixed) {
      edge('REL-PO-SUP', 'OBJ-SUP', 'OBJ-PO', '签订 N:1', 10);
      edge('REL-ITEM-PO', 'OBJ-PO', 'OBJ-POITEM', '包含 N:1', -10);
      edge('REL-ITEM-MAT', 'OBJ-POITEM', 'OBJ-MAT', '采购 N:1', 6);
      edge('REL-RCV-ITEM', 'OBJ-POITEM', 'OBJ-RCV', '收货 N:1', 10);
      edge('REL-SUP-MAT', 'OBJ-SUP', 'OBJ-SUP-MAT', '供货 N:M', 26, { x: 620, y: 268 });
      edge('REL-SUP-MAT', 'OBJ-MAT', 'OBJ-SUP-MAT', '', -26);
    } else {
      m.relations.forEach(function (r) { edge(r.id, r.from, r.to, r.name.slice(0, 10) + ' ' + r.card, 0); });
    }
    var rows = Math.max(1, Math.ceil(m.members.length / 3));
    var height = fixed ? 400 : Math.max(260, rows * 120 + 60);
    var ns = m.members.map(function (id) {
      var n = nodes[id]; if (!n) return '';
      var d = DP.DEF[id] || { name: id }, inst = DP.inst(id);
      var label = d.name.length > 10 ? d.name.slice(0, 9) + '…' : d.name;
      return '<g class="bm-node" data-bm-obj="' + id + '"><rect x="' + n.x + '" y="' + n.y + '" width="' + W + '" height="' + H + '" rx="12" fill="#fff" stroke="#dbe3f0"/>' +
        '<text x="' + (n.x + 14) + '" y="' + (n.y + 24) + '" font-size="13" font-weight="600" fill="#16233a">' + esc(label) + '</text>' +
        '<text x="' + (n.x + 14) + '" y="' + (n.y + 44) + '" font-size="10.5" fill="#7c8798">' + inst.rows.length.toLocaleString() + ' 条 · ' + (inst.published ? '已发布' : '草稿') + '</text>' +
        '<circle cx="' + (n.x + W - 14) + '" cy="' + (n.y + 14) + '" r="4" fill="' + (inst.published ? '#0f8a5f' : '#d97706') + '"/></g>';
    }).join('');
    return '<svg viewBox="0 0 740 ' + height + '" width="100%" height="' + height + '" role="img" aria-label="' + esc(m.name) + '关系图"><defs><marker id="bmArrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#7c8798"/></marker></defs>' + edges.join('') + ns + '</svg>';
  }

  /* 单项图标：ok ✓、warn !、error ×、info（观测事实）用中性 i —— 观测事实不用绿色对钩表示 */
  function itemMark(level) {
    return level === 'ok' ? '✓' : (level === 'warn' ? '!' : (level === 'info' ? 'i' : '×'));
  }
  function itemCls(level) { return level === 'ok' ? 'ok' : (level === 'warn' ? 'warn' : (level === 'info' ? 'info' : 'bad')); }
  /* 六类正式结果只渲染这一份：异常项就地展开（含定位入口），其余默认折叠，明细仍可打开完整清单 */
  function checksHtml(chk, scope, m) {
    if (!chk) return '<div class="bz-empty">尚未校验：点「校验」可先看结果，直接点「发布模型」也会在同一次操作内自动校验。</div>';
    var formal = scope === 'formal';
    return '<div class="bz-checks">' + chk.checks.map(function (c) {
      var items = c.items.filter(function (x) { return x.level === 'bad' || x.level === 'error' || x.level === 'warn'; });
      var open = c.state === 'bad' || c.state === 'warn';
      return '<details class="bz-chkbox ' + itemCls(c.state) + '" data-bm-chkbox="' + esc(c.key) + '"' + (open ? ' open' : '') + '><summary>' +
        '<span class="ico">' + itemMark(c.state) + '</span>' +
        '<div><div class="t">' + esc(c.title) + '</div><div class="n">' + esc(c.summary) + '</div></div>' +
        '<button class="bz-btn sm ghost dim" data-bm-chk="' + c.key + '"' + (formal ? ' data-bm-scope="formal"' : '') + '>' + (items.length ? items.length + ' 项待看' : '明细') + '</button></summary>' +
        (open ? '<div class="items">' + (items.length ? items : c.items).map(function (x) { return checkItemHtml(m, x); }).join('') + '</div>' : '') +
        '</details>';
    }).join('') + '</div>';
  }
  /* 单条检查项 + 「去处理」定位入口（回到业务对象的属性区 / 来源关联，并可返回本模型继续校验） */
  function checkItemHtml(m, x) {
    return '<div class="bz-chk ' + itemCls(x.level) + '"><span class="ico">' + itemMark(x.level) + '</span>' +
      '<div><div class="t">' + esc(x.text) + '</div>' +
      (x.code && m ? '<div class="row" style="margin:6px 0 0"><button class="bz-btn sm ghost" data-bm-act="goto-obj" data-code="' + esc(x.code) + '" data-sec="' + esc(x.locate || '') + '" data-back="' + esc(m.id) + '">定位到该对象' + (x.locate === 'attrs' ? '的业务属性' : (x.locate === 'src' ? '的来源关联' : '')) + '</button></div>' : '') +
      '</div></div>';
  }
  function checkDetail(m, key, scope) {
    var box = (scope === 'formal' ? m.formalChecks : m.checks) || {};
    var c = (box.checks || []).filter(function (x) { return x.key === key; })[0];
    if (!c) return '<div class="bz-empty">尚未校验</div>';
    return '<div class="bz-checks">' + c.items.map(function (x) { return checkItemHtml(m, x); }).join('') + '</div>';
  }
  function traceHtml(m) {
    return m.members.map(function (code) {
      var inst = DP.inst(code), meta = DP.rowsMeta(inst.src), os = DP.objState(code), map = os.map || {};
      var rec = (m.membersMeta || []).filter(function (z) { return z.code === code; })[0];
      var frozenVer = rec ? rec.ver : (meta.published ? meta.ver : '未发布'), frozenCount = rec ? rec.count : meta.count;
      var attrs = (os.attrs || []).filter(function (a) { return !a.auto && a.status !== '停用'; });
      var conf = attrs.filter(function (a) { return (map[a.code] || {}).status === '已确认' && (map[a.code] || {}).field; }).length;
      return '<div class="bz-tr"><div class="k">' + esc(DP.DEF[code].name) + '</div><div class="v"><b>' + esc(code) + '</b> <span>· 映射 ' + conf + '/' + attrs.length + ' · 数据版本 </span><code>' + esc(frozenVer) + '</code> <span>· ' + frozenCount.toLocaleString() + ' 条 · 来源 ' + esc((R.object(inst.src) || {}).name || inst.src) + '</span></div></div>';
    }).join('') + '<div class="bz-tr"><div class="k">模型版本</div><div class="v"><b>' + esc(m.version) + '</b> <span>· 发布时冻结以上数据版本与关系/指标口径</span></div></div>';
  }

  /* ---------------- 页面：指标 ---------------- */
  function metricView(p) {
    p = p || {};
    /* 从模型内跳转维护：记录返回锚点并定位到该指标；从导航或其他入口进入则清除返回态 */
    if (p.back) ST.metricBackModel = p.back;
    else if (!p.met) ST.metricBackModel = '';
    if (p.met && ST.metricEntry !== p) { ST.metricEntry = p; ST.metricOpen = p.met; ST.metricScroll = p.met; ST.co.met = p.met; ST.co.view = 'cobuild'; }
    var ms = ensureMetrics();
    var conf = ms.filter(function (m) { return m.status === '已确认'; }).length;
    var backBar = ST.metricBackModel
      ? '<div class="bz-bar"><button class="bz-btn ghost" data-bm-act="met-back-model" data-model="' + esc(ST.metricBackModel) + '">← 返回模型指标区（' + esc(ST.metricBackModel) + '）</button><span class="sp"></span><span class="bz-chip blue">' + esc(ST.metricBackModel) + '</span></div>'
      : '';
    return backBar + U.pageHead({
      title: '业务指标管理',
      brief: '用业务语言写清指标，再按业务名称绑定对象、属性、关联、时间、过滤与公式。系统只做规则式识别，口径必须由你确认；确认后按真实数据试算，可下钻到来源记录。',
      tags: [U.tag('业务建模', 'b'), U.tag('模块04', 'b')],
      longNote: '指标定义分三层：<b>用户原话</b>（业务定义）、<b>系统候选</b>（规则式识别，如实标注）、<b>可执行口径</b>（由你按业务名称选择的对象/属性/关联/时间/过滤/公式）。<br>缺关键证据的样本记「待核实」，不计入分子分母；可判定样本为 0 时显示「暂无可计算样本」，不显示 0%。未关联到模型的指标不影响模型结构发布。'
    }) +
      metricToolsHtml() +
      metricStatsHtml() +
      '<section class="bz-sec"><h3><span class="idx">01</span>指标共建区<span id="bmCoChips">' + coChipsHtml() + '</span>' +
      '<button class="bz-btn sm ' + (ST.co.view === 'cobuild' ? 'primary' : 'ghost') + '" style="margin-left:auto" data-bm-act="co-view" data-view="cobuild">共建（口径与绑定）</button>' +
      '<button class="bz-btn sm ' + (ST.co.view === 'canvas' ? 'primary' : 'ghost') + '" data-bm-act="co-view" data-view="canvas">指标画布（计算依赖）</button></h3>' +
      '<div class="desc">共建区与画布是同一份定义的两种视图：左边用业务语言写清口径并绑定对象/属性/关系/时间/过滤，右边看计算依赖与影响范围。切换视图、拖动、回看都不新增轮次、不增版。</div>' +
      coHostHtml() + '</section>' +

      '<section class="bz-sec"><h3><span class="idx">02</span>指标管理 <span class="bz-chip">' + ms.length + ' 个</span></h3><div class="desc">每张卡显示：业务定义（你的原话）、可执行口径（可读公式）、分子/分母/待核实/排除与下钻。口径未确认不能试算，也不能被模型正式发布。</div>' +
      '<div id="bmMetricCards">' + ms.map(function (m) { return metricCard(m); }).join('') + '</div></section>';
  }
  function metricToolsHtml() {
    var ms = ensureMetrics();
    return '<div class="bz-bar bz-toolbar"><button class="bz-btn primary" data-bm-act="new-metric">＋ 新建业务指标</button>' +
      (ms.length ? '' : '<button class="bz-btn ghost" data-bm-act="met-install-examples">装入示例指标（3）</button>') +
      '<span class="desc" style="margin:0">' + (ms.length ? ('当前 ' + ms.length + ' 个指标；数量不设上限。') : '当前 0 个指标：可直接新建；示例指标可选装入，装入前不占统计。') + '</span></div>';
  }
  function metricStatsHtml() {
    var ms = ensureMetrics();
    var conf = ms.filter(function (m) { return m.status === '已确认'; }).length;
    return U.statBar([
      { label: '业务指标', value: ms.length, sub: ms.length ? '自定义 + 可选示例' : '空库（不自动填充）' },
      { label: '口径已确认', value: conf, tone: conf === ms.length ? 'ok' : 'warn', sub: conf < ms.length ? '确认后才能被模型引用' : '全部确认' },
      { label: '口径可执行', value: ms.filter(function (m) { return specConfirmReady(m).ok; }).length, sub: '业务定义 + 可执行口径齐全' },
      { label: '最近试算', value: (ms.filter(function (m) { return m.lastSample; }).length || 0) + ' / ' + ms.length, sub: '真实样本结果（草稿口径）' }
    ]);
  }

  /* 指标卡显示：新定义按计算图呈现，旧口径沿用 spec；两条路径都不派生 undefined 字段 */
  function cardFormula(m) {
    if (m.core && m.core.model) { var f = readableCore(m.core.model); return f || '（已创建，尚未选字段）'; }
    if (m.spec) return specFormulaText(m.spec);
    return '（尚未配置可执行口径）';
  }
  function cardObjects(m) {
    if (m.core && m.core.model) {
      var o = {}; (m.core.model.nodes || []).forEach(function (n) { if (n.kind === 'field' && n.objectId) o[n.objectId] = 1; });
      var codes = Object.keys(o);
      if (!codes.length) return '未选择';
      return codes.map(function (c) { return (DP.def(c) || {}).name || c; }).join('、');
    }
    return (m.spec && DP.def(m.spec.object)) ? (DP.def(m.spec.object).name || m.spec.object) : '未选择';
  }
  function cardWindow(m) {
    if (m.core && m.core.model) {
      var w = null; (m.core.model.nodes || []).forEach(function (n) { if (n.scope && n.scope.window && !w) w = n.scope.window; });
      return (w && (w.from || w.to)) ? (w.from + ' ~ ' + w.to) : '未设置';
    }
    return (m.spec && m.spec.from) ? (m.spec.from + ' ~ ' + m.spec.to) : '未设置';
  }
  function metricCard(m) {
    var res = ST.metricResult[m.id] || m.lastSample;
    var open = ST.metricOpen === m.id;
    var ansDone = (m.ambiguities || []).every(function (a) { return a.answer !== null && a.answer !== undefined; });
    var off = m.enabled === false;
    var ready = specConfirmReady(m);
    var hasDef = !!String(m.nl || '').trim();
    return '<div class="bm-met" id="met-' + m.id + '"' + (off ? ' style="opacity:.65"' : '') + '><div class="h"><b>' + esc(m.name) + '</b>' +
      '<span class="bz-chip ' + (off ? 'bad' : (m.status === '已确认' ? 'ok' : 'warn')) + '">' + esc(off ? '停用' : m.status) + '</span>' +
      (hasDef ? '' : '<span class="bz-chip warn">待补充业务定义</span>') +
      (m.core ? '<span class="bz-chip">共建计算图</span>' : (m.spec ? '<span class="bz-chip">' + esc((m.spec.basis && SPEC_BASES[m.spec.basis]) ? SPEC_BASES[m.spec.basis].label : (SPEC_KINDS[m.spec.kind] ? SPEC_KINDS[m.spec.kind].split('（')[0] : '基准待定')) + '</span>' : '<span class="bz-chip warn">口径未配置</span>')) +
      '<span class="bz-chip ' + (ready.ok ? 'ok' : 'warn') + '">' + (ready.ok ? '口径可执行' : ('缺 ' + ready.missing.length + ' 项')) + '</span>' +
      '<span class="bz-chip">口径版本 v' + (m.specRev || 0) + '</span>' +
      '<button class="bz-btn sm ghost" style="margin-left:auto" data-bm-act="met-expand" data-id="' + m.id + '">' + (open ? '收起' : '展开') + '</button>' +
      '<button class="dc-more-btn" data-bm-act="bm-more" data-kind="met" data-id="' + m.id + '" aria-label="更多操作" title="更多操作">⋯</button></div>' +
      '<div class="nl">' + (hasDef ? esc(m.nl) : '<span class="desc" style="margin:0">待补充业务定义（可保存、刷新续编；补充前不能确认口径、不能正式计算）</span>') + '</div>' +
      '<div class="facts"><span>可执行口径 <b>' + esc(cardFormula(m)) + '</b></span>' +
      '<span>统计对象 <b>' + esc(cardObjects(m)) + '</b></span>' +
      '<span>窗口 <b>' + esc(cardWindow(m)) + '</b></span></div>' +
      (ready.ok ? '' : '<div class="desc" style="margin:2px 0 0">还缺：' + esc(ready.missing.join('、')) + '</div>') +
      (open ? '<div class="body">' + (m.ambiguities || []).map(function (a, i) {
        return '<div class="amb"><b>需确认：' + esc(a.q) + '</b><div class="opts">' + a.options.map(function (o, k) {
          return '<label class="opt' + (a.answer === k ? ' on' : '') + '"><input type="radio" name="' + m.id + '-' + a.key + '" data-bm-amb="' + m.id + '" data-key="' + a.key + '" value="' + k + '"' + (a.answer === k ? ' checked' : '') + '>' + esc(o) + '</label>';
        }).join('') + '</div></div>';
      }).join('') +
      '<div class="amb"><b>可读公式（按你选择的绑定生成）</b><div class="desc" style="margin:2px 0 0">' + esc(cardFormula(m)) + '</div></div>' +
      '<div class="row" style="margin-bottom:0"><button class="bz-btn sm" data-bm-act="met-coedit" data-id="' + m.id + '">在共建区完善口径（按业务名称绑定）</button>' +
      '<button class="bz-btn primary sm" data-bm-act="met-save" data-id="' + m.id + '"' + (ready.ok ? '' : ' disabled') + '>确认口径并保存</button>' +
      '<button class="bz-btn sm" data-bm-act="met-calc" data-id="' + m.id + '">样本试算</button>' +
      /* 任务 28B：已保存计算图的指标提供实体画像入口（仅本机 HTTP 版本渲染；不改试算/确认逻辑） */
      ((m.core && m.core.model && g.P28 && g.P28.enabled())
        ? '<button class="bz-btn sm" data-p28="generate" data-p28-role="generate" data-metric-id="' + m.id + '">生成画像</button>' : '') +
      (m.at ? '<span class="desc" style="margin:0">确认于 ' + esc(m.at) + '</span>' : '') + '</div>' +
      (ST.specDiff && ST.specDiff[m.id] ? '<div class="bz-amb" style="margin-top:8px">口径已修订（v' + ST.specDiff[m.id].from + ' → v' + ST.specDiff[m.id].to + '）：确认与试算已失效，请按新口径重新核对。<br>修订前：' + esc(ST.specDiff[m.id].before) + '<br>修订后：' + esc(ST.specDiff[m.id].after) + '</div>' : '') +
      '<div class="row" style="margin-top:8px;margin-bottom:0"><button class="bz-btn sm ghost" data-bm-act="met-edit" data-id="' + m.id + '">编辑名称与业务定义</button><span class="desc" style="margin:0">复制、停用、删除在右上角 ⋯ 菜单</span></div>' +
      (res ? resultHtml(res) : '') + '</div>' : '') + '</div>';
  }
  function resultHtml(r) {
    if (r.err) return '<div class="bz-empty" style="margin-top:8px;color:var(--bad)">' + esc(r.err) + '</div>';
    /* 共建区保存的计算图：试算由宿主按已保存计算图 + 已发布来源实跑，只呈现结果或原因 */
    if (!Array.isArray(r.groups)) {
      var coreVal = (r.value === null || r.value === undefined)
        ? '<b>尚不具备计算条件</b><div class="desc" style="margin:2px 0 0">' + esc(r.reason || '') + '</div>'
        : '<b>试算（已保存计算图 · 已发布来源）：' + esc(String(r.value)) + (r.unit ? ' ' + esc(r.unit) : '') + '</b>';
      return '<div class="bz-amb" style="margin-top:8px">' + coreVal + '</div>';
    }
    var draft = (r.source !== 'formal');
    var big;
    if (r.noSample) big = '暂无可计算样本';
    else if (r.kind === 'rate') big = r.value + '%';
    else if (r.kind === 'avg') big = r.value + ' 天';
    else big = r.value.toLocaleString();
    var sampleN = r.kind === 'rate' ? (r.num + ' / ' + r.den + ' 条可判定样本') : (r.groups.reduce(function (s, g) { return s + g.n; }, 0) + ' 条样本');
    return '<div class="bm-res">' +
      '<div class="kpi"><b>' + esc(big) + '</b><span>' + esc(r.noSample ? '可判定样本为 0：不显示 0%，请先核对口径与数据' : sampleN) + '</span></div>' +
      '<div class="meta">' + (draft ? '<span class="bz-chip warn">草稿试算</span>' : '<span class="bz-chip ok">正式口径</span>') +
      ' ' + esc(r.basisLabel || '') + ' · 窗口 ' + esc(r.window) + ' · 口径版本 v' + (r.specRev || 0) +
      '<br>读取 ' + r.rowsIn + ' 条 · 入窗 ' + r.rowsWin + ' 条 · <b>待核实 ' + (r.unknown || 0) + '</b> · 按条件排除 ' + (r.excluded || 0) + ' 条' +
      (r.kind === 'rate' && !r.noSample ? ' · 分子 ' + r.num + ' / 分母 ' + r.den : '') + '</div>' +
      '<div class="desc" style="margin:4px 0">' + esc(r.formula || '') + '</div>' +
      '<table class="bz-table"><thead><tr><th>分组</th><th class="num">' + (r.kind === 'amount' ? '数值' : (r.kind === 'avg' ? '平均天数' : '达成率')) + '</th><th class="num">分子/分母</th><th class="num">待核实</th><th></th></tr></thead><tbody>' +
      r.groups.slice(0, 10).map(function (g) {
        return '<tr><td class="attr">' + esc(g.key) + '</td><td class="num">' + (g.value === null ? '—' : (r.kind === 'rate' ? g.value + '%' : (r.kind === 'avg' ? g.value + ' 天' : g.value.toLocaleString()))) + '</td>' +
          '<td class="num">' + (r.kind === 'rate' ? (g.num + ' / ' + g.den) : (g.n + ' 条')) + '</td><td class="num">' + (g.unknown || 0) + '</td>' +
          '<td><button class="bz-text-btn" data-bm-act="met-drill" data-id="' + esc(r.metricId || '') + '" data-group="' + esc(g.key) + '">下钻</button></td></tr>';
      }).join('') + '</tbody></table>' +
      (r.excludedList && r.excludedList.length ? '<details class="bz-adv"><summary>排除明细（' + r.excluded + ' 条，含原因）</summary><div class="desc">' + esc(r.excludedList.map(function (x) { return (x.id || '记录') + '：' + x.reason; }).join('；')) + '</div></details>' : '') +
      (r.unknownList && r.unknownList.length ? '<details class="bz-adv"><summary>待核实明细（' + r.unknown + ' 条）</summary><div class="desc">' + esc(r.unknownList.map(function (x) { return (x.id || '记录') + '：' + x.reason; }).join('；')) + '</div></details>' : '') +
      '<div class="desc">完整明细可由分组「下钻」查看（来源版本、记录标识与参与计算的值）。</div></div>';
  }

  /* 同样本复算差异（区分口径变化与经营变化） */
  function recalcDiff(metricId) {
    var m = metricById(metricId); if (!m) return null;
    var diff = (ST.specDiff || {})[metricId]; if (!diff) return null;
    var r = calcMetric(m);
    return { diff: diff, now: r };
  }
  function drillModal(metricId, groupKey) {
    var m = metricById(metricId) || {};
    var r = ST.metricResult[metricId] || m.lastSample;
    if (!r || r.err) { U.toast('请先试算，再查看明细'); return; }
    var g = (r.groups || []).filter(function (x) { return String(x.key) === String(groupKey); })[0];
    if (!g) { U.toast('该分组已不在最新结果中，请重新试算'); return; }
    var vers = (r.sources || []).map(function (s) { return ((DP.def(s.object) || {}).name || s.object) + '：' + (s.src || '—') + ' · ' + (s.ver || '草稿'); }).join('；');
    U.modal({ title: '下钻 · ' + m.name + ' · ' + groupKey, width: 'min(760px,95vw)', body: '<div class="bz-sec" style="border:0;padding:0">' +
      '<div class="desc">口径版本 v' + (r.specRev || 0) + ' · ' + esc(r.basisLabel || '') + ' · 窗口 ' + esc(r.window || '') + '<br>来源版本：' + esc(vers || '—') + '<br>' + esc(r.formula || '') + '</div>' +
      '<div class="row"><span class="bz-chip">分子 ' + (g.num || 0) + '</span><span class="bz-chip">分母 ' + (g.den || 0) + '</span><span class="bz-chip">待核实 ' + (g.unknown || 0) + '</span>' +
      '<span class="bz-chip ' + (r.source === 'formal' ? 'ok' : 'warn') + '">' + (r.source === 'formal' ? '正式口径' : '草稿试算') + '</span></div>' +
      '<table class="bz-table"><thead><tr><th>记录标识</th><th>是否达标</th><th>参与计算的值</th></tr></thead><tbody>' +
      (g.samples || []).map(function (s) { return '<tr><td class="attr">' + esc(s.id) + '</td><td>' + (s.ok === undefined ? '—' : (s.ok ? '<span class="bz-chip ok">达标</span>' : '<span class="bz-chip warn">未达标</span>')) + '</td><td class="why">' + esc(s.detail) + '</td></tr>'; }).join('') +
      '</tbody></table>' +
      (r.unknownList && r.unknownList.length ? '<div class="desc">待核实：' + esc(r.unknownList.map(function (x) { return x.id + '（' + x.reason + '）'; }).join('；')) + '</div>' : '') +
      (r.excludedList && r.excludedList.length ? '<div class="desc">排除：' + esc(r.excludedList.map(function (x) { return x.id + '（' + x.reason + '）'; }).join('；')) + '</div>' : '') +
      '<div class="row" style="justify-content:flex-end;margin:10px 0 0"><button class="bz-btn ghost" data-bm-act="close-modal">关闭</button></div></div>' });
  }
  /* 发布时冻结：本次正式校验用到的**同一份数据与配置**（成员标识/属性/映射、主辅来源版本、关系与实际键、
   * 约束与必需性、确认过的指标口径与依赖、用到的字段及核验结果）。按模型号 + 版本号调取，历史版本不被现行定义改写。 */
  function buildSnapshot(m, chk, fr) {
    fr = fr || formalPin(m);
    var pins = {};
    fr.sources.forEach(function (s) { if (s.published) pins[s.source] = s.version; });
    var publishedAt = m.at || now();
    /* 版本清单：主来源 + 辅助来源都进快照（不再只列主来源） */
    var dvList = fr.sources.map(function (s) {
      var f = s.published ? DP.formal(s.source, s.version) : { ok: false, err: '来源未发布数据版本' };
      return { object: s.object, source: s.source, role: s.role, version: s.version, rows: s.rows,
        resolved: f.ok ? 'frozen' : 'error', frozenRows: f.ok ? f.rows.length : 0, error: f.ok ? '' : (f.err || '') };
    });
    return {
      at: publishedAt, publishedAt: publishedAt, candidateAt: fr.at,
      model: { id: m.id, name: m.name, version: m.version, domain: m.domain, desc: m.desc, sig: m.pubSig || '' },
      members: m.members.map(function (code) {
        var os = DP.objState(code), d = DP.DEF[code] || {}, inst = DP.formalInst(code, pins), map = os.map || {};
        var mine = fr.sources.filter(function (s) { return s.object === code; });
        return {
          code: code, name: d.name || code, identity: DP.identity(code), aux: (os.aux || []).slice(),
          attrs: (os.attrs || []).map(function (a) {
            var e = map[a.code] || {};
            return { code: a.code, label: a.label || a.code, type: a.type || '', required: !!a.req, pk: !!a.pk, auto: !!a.auto,
              status: a.status || '启用', mapping: e.field || '', mapSource: e.source || '', mapStatus: e.status || '' };
          }),
          rows: inst.rows.length, dataError: inst.err || '',
          dataVersion: { src: os.src || '', ver: pins[os.src] || '', rows: inst.rows.length, error: inst.err || '' },
          sources: mine.map(function (s) { return { source: s.source, role: s.role, version: s.version, rows: s.rows, published: s.published }; })
        };
      }),
      dataVersions: dvList,
      relations: (m.relations || []).map(function (r) {
        var rc = relCheck(r, { source: 'formal', ver: pins });
        return { id: r.id, name: r.name, inverseName: r.inverseName || '', from: r.from, to: r.to, cardinality: r.card, via: r.via || '',
          joins: (r.joins || []).map(function (j) { return { l: j.l, r: j.r }; }), constraint: r.constraint || '', desc: r.desc || '',
          /* 三态原样冻结（null＝未声明）；requiredTriState 标记“本快照给出了三态依据”，旧快照读作未知 */
          requiredFrom: triOf(r.requiredFrom), requiredTo: triOf(r.requiredTo), requiredTriState: true,
          /* 关系语义原样冻结（缺失或 null ＝ 未声明；旧快照缺字段按未知回读，不回写、不补造） */
          semantic: r.semantic ? JSON.parse(JSON.stringify(normalizeSemantic(r.semantic))) : null,
          semanticDeclared: !!r.semantic,
          /* 数据观测原样冻结（事实，不是合格结论）；definitionOk 只表示当时端点与字段引用可用 */
          matchRate: rc.rate, matched: rc.matched, unmatched: rc.unmatched,
          observation: rc.diagnosis ? JSON.parse(JSON.stringify(rc.diagnosis)) : null,
          definitionOk: !rc.error,
          observedTrace: rc.diagnosis ? obsFactsText(rc) : '当前数据观测未取得' };
      }),
      metrics: modelMetrics(m).filter(function (x) { return x.status === '已确认'; }).map(function (x) {
        var r = metricResultOf(x, pins);
        return {
          id: x.id, name: x.name, grain: x.grain, time: x.time, specRev: x.specRev || 0,
          formula: cardFormula(x),
          core: (x.core && x.core.model) ? JSON.parse(JSON.stringify(x.core.model)) : null,
          basis: ((x.spec || {}).basis) || '', kind: ((x.spec || {}).kind) || '',
          spec: x.spec ? JSON.parse(JSON.stringify(x.spec)) : null, deps: (x.deps || []).slice(),
          boundRelation: adoptedRelation(m, x).relId,
          bindingHow: adoptedRelation(m, x).how,
          bindingReason: adoptedRelation(m, x).reason,
          sourceVersions: (r && r.sources) ? r.sources.map(function (s) { return { object: s.object, source: s.src, version: s.ver }; }) : [],
          frozen: (r && !r.err) ? { value: r.value, num: r.num, den: r.den, unknown: r.unknown, excluded: r.excluded, window: r.window } : null,
          error: (r && r.err) ? r.err : '',
          ambiguities: (x.ambiguities || []).map(function (a) { return { q: a.q, answer: a.answer, choice: a.options[a.answer] }; })
        };
      }),
      checks: chk ? { at: chk.at, state: chk.state, errors: chk.errors, warns: chk.warns, sig: chk.sig,
        items: (chk.checks || []).map(function (c) { return { key: c.key, title: c.title, state: c.state, summary: c.summary }; }) } : null
    };
  }
  /* 按模型版本调取冻结快照；没有快照就明确「无法完整还原」，绝不用当前定义补旧档 */
  function modelContract(m, verId) {
    var want = verId || m.version;
    if (!want) return { contractVersion: '1.0', generatedAt: now(),
      model: { id: m.id, name: m.name, version: '', publishedAt: m.at || '', desc: m.desc },
      restorable: false, reason: '尚未发布版本：没有可交付的冻结契约', dataVersions: [], objects: [], relations: [], metrics: [] };
    var snap = (m.versions || {})[want];
    if (!snap) return { contractVersion: '1.0', generatedAt: now(),
      model: { id: m.id, name: m.name, version: want, publishedAt: '', desc: m.desc },
      restorable: false, legacy: true,
      reason: '该版本发布于冻结快照能力之前，缺少完整证据：无法完整还原，也不用当前定义补旧档（请重新发布新版本）',
      dataVersions: [], objects: [], relations: [], metrics: [] };
    return { contractVersion: '1.0', generatedAt: now(), frozen: true, snapshotAt: snap.at,
      model: { id: snap.model.id, name: snap.model.name, version: snap.model.version, publishedAt: snap.publishedAt || snap.at, desc: snap.model.desc },
      dataVersions: snap.dataVersions, objects: snap.members, relations: contractRelations(snap), metrics: snap.metrics, checks: snap.checks };
  }
  /* 契约里的关系：三态原样输出；旧快照（无三态依据标记）一律标为未知（null），不回写、不用当前定义补旧档。
   * 观测字段：新快照写 observation；旧快照只有 diagnosis，读取时给同义别名（存储不改写）。 */
  function contractRelations(snap) {
    return ((snap || {}).relations || []).map(function (r) {
      var out = JSON.parse(JSON.stringify(r));
      if (!out.observation && out.diagnosis) out.observation = out.diagnosis;
      if (out.definitionOk === undefined) out.definitionOk = !(out.observation && out.observation.status === 'blocked');
      if (out.observedTrace === undefined) out.observedTrace = '';
      if (!r.requiredTriState) {
        out.requiredFrom = null; out.requiredTo = null; out.requiredUnknown = true;
        if (out.observation) { out.observation.requiredFrom = null; out.observation.requiredTo = null; out.observation.requiredUnknown = true; }
      }
      /* 旧快照没有语义声明 → 按未知读（不拿当前词表回填、不改写存储） */
      if (!r.semanticDeclared) { out.semantic = null; out.semanticUnknown = true; }
      return out;
    });
  }
  /* 快照引用检查：被任何已发布模型的冻结快照引用的数据版本不得删除 */
  function snapshotRefsOf(srcId, verId) {
    var out = [], b = biz();
    Object.keys(b.models || {}).forEach(function (mid) {
      var m = b.models[mid] || {}, vs = m.versions || {};
      Object.keys(vs).forEach(function (ver) {
        var ds = (vs[ver] || {}).dataVersions || [];
        if (ds.some(function (z) { return z.source === srcId && z.version === verId; })) {
          out.push({ id: mid, name: m.name || mid, status: m.status || '', version: ver, via: '发布快照' });
        }
      });
    });
    return out;
  }

  /* 已发布版本的冻结快照展示（查看旧版＝原值，不受当前设计影响） */
  function versionSnapshotHtml(m, ver, s) {
    var rows = function (label, val) { return '<div class="bz-tr"><div class="k">' + esc(label) + '</div><div class="v">' + esc(val || '—') + '</div></div>'; };
    return '<div class="bz-sec" style="border:0;padding:0">' +
      '<div class="desc">该版本为发布时冻结的不可变快照（' + esc(s.at) + '）。修改当前设计不会改写这里的值。</div>' +
      rows('模型', s.model.name + '（' + s.model.id + ' · ' + ver + '）') +
      rows('校验', s.checks ? (s.checks.errors ? (s.checks.errors + ' 项阻断') : (s.checks.warns ? (s.checks.warns + ' 项提醒') : '无阻断、无提醒') + (s.checks.infos ? '（' + s.checks.infos + ' 类含数据观测）' : '')) + ' @ ' + s.checks.at : '—') +
      '<div class="bz-scroll" style="margin-top:8px"><table class="bz-table"><thead><tr><th>对象</th><th>标识</th><th>数据版本</th><th>冻结行数</th></tr></thead><tbody>' +
      (s.members || []).map(function (x) { return '<tr><td>' + esc(x.name) + '</td><td class="attr">' + esc((x.identity || []).join('+')) + '</td><td class="attr">' + esc(x.dataVersion.ver || '—') + '</td><td class="num">' + x.rows + '</td></tr>'; }).join('') +
      '</tbody></table></div>' +
      '<div class="bz-scroll" style="margin-top:8px"><table class="bz-table"><thead><tr><th>关系</th><th>基数</th><th>键</th><th>核验</th></tr></thead><tbody>' +
      ((s.relations || []).length ? (s.relations || []).map(function (r) {
        var ob = r.observation || r.diagnosis || null;   /* 旧快照只有 diagnosis，读取时同义回读，不改写存储 */
        var semTxt = r.semantic ? semText(r.semantic) : (r.semanticUnknown ? '未声明' : '未声明');
        return '<tr><td>' + esc(r.name) + '<br><span class="desc" style="margin:0">含义 ' + esc(semTxt) + (r.semantic ? (' · ' + esc((r.semantic.version || 'V1'))) : '') + '</span></td><td>' + esc(r.cardinality) + '</td><td class="attr">' + esc((r.joins || []).map(function (j) { return j.l + '↔' + j.r; }).join('、')) + '</td><td>' +
          esc(relStatusLabel(ob && ob.status)) + ' · ' + esc(r.matchRate + '%') + '</td></tr>';
      }).join('') : '<tr><td colspan="4">该版本没有业务关系</td></tr>') +
      '</tbody></table></div>' +
      '<div class="bz-scroll" style="margin-top:8px"><table class="bz-table"><thead><tr><th>指标</th><th>口径版本</th><th>冻结结果</th><th>来源版本</th></tr></thead><tbody>' +
      ((s.metrics || []).length ? (s.metrics || []).map(function (x) {
        var fz = x.frozen ? (x.kind === 'rate' ? (x.frozen.num + '/' + x.frozen.den + ' = ' + x.frozen.value + '%') : (x.frozen.value + (x.kind === 'avg' ? ' 天' : ''))) : (x.error || '—');
        return '<tr><td>' + esc(x.name) + '</td><td class="attr">v' + x.specRev + '</td><td><b>' + esc(fz) + '</b>（窗口 ' + esc((x.frozen && x.frozen.window) || '—') + '）</td><td class="attr">' + esc((x.sourceVersions || []).map(function (v) { return v.object + ':' + v.version; }).join('；') || '—') + '</td></tr>';
      }).join('') : '<tr><td colspan="4">该版本没有已确认指标</td></tr>') +
      '</tbody></table></div>' +
      '<div class="row" style="justify-content:flex-end;margin:10px 0 0"><button class="bz-btn ghost" data-bm-act="close-modal">关闭</button>' +
      '<button class="bz-btn" data-bm-act="export" data-id="' + esc(m.id) + '" data-ver="' + esc(ver) + '">导出该版本契约</button></div></div>';
  }
  /* 关系明细：声明（用户定义）与观测（当前数据事实）分开呈现 */
  function relDiagHtml(m, r) {
    var rc = relCheck(r, { source: 'formal' });
    var d = rc.diagnosis || {};
    var fromName = (DP.def(r.from) || {}).name || r.from, toName = (DP.def(r.to) || {}).name || r.to;
    var side = function (label, x) {
      if (!x || x.total === null || x.total === undefined) return '<div class="bz-tr"><div class="k">' + esc(label) + '</div><div class="v">当前数据未取得（不补零）</div></div>';
      if (x.total === 0) return '<div class="bz-tr"><div class="k">' + esc(label) + '</div><div class="v">当前 0 条记录（暂时无法观测命中情况）</div></div>';
      var hit = (x.one || 0) + (x.many || 0);
      return '<div class="bz-tr"><div class="k">' + esc(label) + '</div><div class="v">覆盖 <b>' + hit + '/' + x.total + '</b>：唯一命中 <b>' + (x.one || 0) + '</b> · 命中多条 <b>' + (x.many || 0) + '</b> · 未命中 <b>' + (x.none || 0) + '</b> · 空键 <b>' + (x.missingKey || 0) + '</b></div></div>';
    };
    var levelName = { error: '定义失效', warn: '观测', info: '观测' };
    return '<div class="bz-sec" style="border:0;padding:0">' +
      '<div class="desc">声明与观测分开：下面是「你的关系声明」和「当前数据观测到的事实」。观测不判定业务语义是否成立，也不会阻断建立、保存、校验与发布。</div>' +
      '<div class="bz-tr"><div class="k">声明（你定义的）</div><div class="v">方向 ' + esc(fromName) + ' → ' + esc(toName) + ' · 基数 ' + esc(r.card || '未声明') + '（' + esc(cardHint(r.card)) + '） · 关联字段 ' +
        esc((r.joins || []).map(function (j) { return j.l + '=' + j.r; }).join('、') || '未配置') + ' · 起点 ' + esc(reqLabel(r.requiredFrom)) + ' / 终点 ' + esc(reqLabel(r.requiredTo)) + '</div></div>' +
      '<div class="bz-tr"><div class="k">关系含义（可选）</div><div class="v">' + esc(r.semantic ? semText(r.semantic) : '未声明（保留业务原话；不选也能保存与发布）') +
        (r.semantic ? ('<br><span class="desc" style="margin:0">' + esc(semCatName((semById(r.semantic.typeId, r.semantic.version) || {}).category || '')) +
          (r.semantic.domain && r.semantic.domain.length ? ' · 允许起点 ' + esc(r.semantic.domain.join('、')) : '') +
          (r.semantic.range && r.semantic.range.length ? ' · 允许终点 ' + esc(r.semantic.range.join('、')) : '') +
          ' · 对称 ' + esc(reqLabel(r.semantic.symmetric)) + ' · 传递 ' + esc(reqLabel(r.semantic.transitive)) +
          ' · 推理 ' + (r.semantic.inference ? '已启用' : '未启用（本轮无可执行规则）') + '</span>') : '') + '</div></div>' +
      '<div class="bz-tr"><div class="k">观测（当前数据）</div><div class="v"><b>' + esc(relStatusLabel(d.status)) + '</b>：' + esc(obsFactsText(rc)) + '</div></div>' +
      side('起点端（' + fromName + '，键 ' + (r.joins || []).map(function (j) { return j.l; }).join('+') + '）', d.from) +
      side('终点端（' + toName + '，键 ' + (r.joins || []).map(function (j) { return j.r; }).join('+') + '）', d.to) +
      ((d.issues || []).length ? '<div class="bz-scroll" style="margin-top:8px"><table class="bz-table"><thead><tr><th>代码</th><th>性质</th><th>说明</th><th>样例</th></tr></thead><tbody>' +
        d.issues.map(function (x) { return '<tr><td class="attr">' + esc(x.code) + '</td><td>' + esc(levelName[x.level] || '观测') + '</td><td class="why">' + esc(x.text) + '</td><td class="attr">' + esc((x.samples || []).map(function (s) { return typeof s === 'string' ? s : (s.key + (s.n ? ('×' + s.n) : '') + (s.from ? ('（' + s.from + '）') : '')); }).join('；')) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<div class="desc">当前没有需要说明的观测事实。</div>') +
      '<div class="row" style="justify-content:flex-end;margin:10px 0 0"><button class="bz-btn ghost" data-bm-act="close-modal">关闭</button>' +
      '<button class="bz-btn" data-bmv2-rel="' + esc(r.id) + '">配置该关系</button></div></div>';
  }

  /* ---------------- 交互 ---------------- */
  /* A1 · 发布（写入层）：同一次操作内自动正式校验 → 零阻断才写 → 无变化不增版 → 冻结快照；失败一律不写入。
   * 与校验共用同一组输入（本次待发布定义 + 已发布主辅来源版本）；校验开始后写入完成前输入变化即停止写入。 */
  function publishModel(m) {
    if (!m) return { err: '模型不存在' };
    if (PUB_BUSY) { U.toast('上一次发布仍在处理中，已忽略本次重复提交'); return { err: '上一次发布仍在处理中', busy: true }; }
    PUB_BUSY = true;
    try {
      var fr = formalPin(m);
      /* 自动正式校验：同时留存本次结论与本次确认（不额外要求用户先手工重验） */
      var cc = runChecks(m, { formal: true });
      m.formalConfirm = { at: now(), sig: cc.sig, pins: cc.pins, errors: cc.errors, warns: cc.warns };
      saveModel();
      if (fr.missing.length) {
        var em = '正式取数缺少已发布来源版本（不回退草稿）：' + fr.missing.map(function (x) { return x.object + ' ' + x.role; }).join('、') + '；请先发布数据版本';
        U.toast(em); return { err: em, blocked: true, missing: fr.missing, checks: cc };
      }
      if (cc.errors) {
        var bad = cc.checks.filter(function (c) { return c.state === 'bad'; })[0] || {};
        var e2 = '正式校验未通过（' + cc.errors + ' 项阻断）：' + (bad.summary || '') + '；已停止发布，未产生任何版本；请展开该分类处理后重试';
        U.toast(e2); return { err: e2, blocked: true, checks: cc, locate: bad.key || '' };
      }
      if (m.version && m.pubSig && m.pubSig === cc.sig) {
        var e4 = '当前版本已是最新：正式输入与上次发布一致（来源版本、映射、关系约束与指标绑定均未变化），不重复发布';
        U.toast(e4); return { err: e4, noChange: true, version: m.version };
      }
      /* 校验开始后、写入完成前输入被改变（别的入口 / 来源更新）→ 停止写入，禁止静默换版 */
      if (memberSig(m) !== cc.sig) {
        var e5 = '本次校验开始后输入已变化（定义 / 映射 / 来源版本 / 关系或指标绑定），已停止发布且未写入任何版本；请按当前输入重新校验后再发布';
        U.toast(e5); return { err: e5, changed: true };
      }
      var n = (m.history || []).length + 1, ver = m.id + '-V' + n + '.0';
      var dv = fr.sources.map(function (s) { return (DP.DEF[s.object] || {}).name + '(' + s.role + '):' + s.version; }).join('；');
      var wp = commit(function () {
        /* 写入层自校验：与本次校验的输入签名必须一致，否则整体回滚（不留下半条版本） */
        if (memberSig(m) !== cc.sig) return { err: '输入在正式校验后发生变化，已回滚本次发布' };
        m.membersMeta = fr.sources.map(function (s) { return { code: s.object, src: s.source, role: s.role, ver: s.published ? s.version : '未发布', count: s.rows, published: !!s.published }; });
        m.version = ver; m.at = now(); m.atEpoch = Date.now(); m.status = '已发布'; m.pubSig = cc.sig;
        m.versions = m.versions || {};
        m.versions[ver] = buildSnapshot(m, cc, fr);
        m.history = m.history || [];
        m.history.push({ v: ver, at: m.at, publishedAt: m.at, by: '当前用户', dataVersions: dv, snapshot: true,
          note: '正式校验通过（' + cc.checks.length + ' 项，' + cc.warns + ' 项提醒）；引用的主辅来源版本、关系约束与指标绑定已冻结为不可变快照（可查看/导出该版本原值）' });
      });
      if (wp.err) { U.toast(wp.err); return wp; }
      U.toast('已发布 ' + ver + '：正式输入已冻结' + (fr.drift.length ? ('（与上一版本相比引用版本有更新：' + fr.drift.map(function (d) { return d.object + ' ' + d.was + '→' + d.now; }).join('、') + '）') : '') + '；旧版本仍可按原版本查看/导出');
      return { ok: ver };
    } finally { PUB_BUSY = false; }
  }
  /* 发布被阻断（含来源未发布 / 六类阻断）时的定位：滚到校验与发布区并展开异常分类，
   * 让用户直接看到原因与该分类的「定位到该对象」入口——只定位、不挡页面，服务端零写入。 */
  function locateBlockedCheck(m, pr) {
    var key = (pr && pr.locate) || '';
    if (!key && pr && pr.checks) {
      var bad = (pr.checks.checks || []).filter(function (c) { return c.state === 'bad'; })[0];
      key = bad ? bad.key : '';
    }
    var target = key ? document.querySelector('#bmSecCheck details[data-bm-chkbox="' + key + '"]') : null;
    var sec = key ? document.querySelector('#bmSecCheck') : null;
    if (target && target.open === false) target.open = true;
    var to = target || sec;
    if (to && to.scrollIntoView) { try { to.scrollIntoView({ block: 'start' }); } catch (e) { } }
  }
  function createModelFromForm() {
    var name = (document.getElementById('bmNewName') || {}).value || '';
    name = String(name).trim();
    if (!name) { U.toast('模型名称不能为空'); return; }
    var id = ((document.getElementById('bmNewId') || {}).value || '').trim().toUpperCase() || nextModelId();
    if (!/^[A-Z][A-Z0-9-]{2,40}$/.test(id)) { U.toast('模型编码需以字母开头，仅含大写字母、数字和短横线'); return; }
    if (biz().models[id]) { U.toast('模型编码 ' + id + ' 已存在'); return; }
    var m = {
      id: id, name: name, domain: (document.getElementById('bmNewDomain') || {}).value || 'D-CUSTOM',
      desc: (document.getElementById('bmNewDesc') || {}).value || '', members: [], relations: [], metricIds: [],
      status: '草稿', version: '', at: '', checks: null, history: [], order: Object.keys(biz().models || {}).length + 1
    };
    var w = commit(function () { biz().models[id] = m; });
    if (w.err) { U.toast(w.err); return; }
    ST.model = id;
    DS.audit('新建业务模型', id + ' ' + name, '—', '空白模型 · ' + domainName(m.domain));
    U.closeModal(); U.toast('模型已创建，请添加业务对象'); U.go('bizmodel', { m: id });
  }
  function copyModel(id) {
    var src = modelById(id); if (!src) return;
    var name = src.name + ' 副本', n = 2;
    while (Object.keys(biz().models).some(function (k) { return biz().models[k].name === name; })) { name = src.name + ' 副本 ' + n; n++; }
    var copy = JSON.parse(JSON.stringify(src));
    copy.id = nextModelId(); copy.name = name; copy.status = '草稿'; copy.version = ''; copy.at = '';
    copy.checks = null; copy.history = []; copy.membersMeta = []; copy.atEpoch = 0;
    copy.relations = (copy.relations || []).map(function (r) { r.id = r.id + '-' + String(Date.now()).slice(-4); return r; });
    biz().models[copy.id] = copy; saveModel();
    DS.audit('复制业务模型', id + ' → ' + copy.id, id, name);
    U.toast('已复制为 ' + copy.id); U.go('bizmodel', { m: copy.id });
  }
  function deleteModel(id) {
    var m = modelById(id); if (!m) return { err: '模型不存在' };
    var b = biz(); delete b.models[id]; b.modelSeeded = true;
    if (ST.model === id) ST.model = '';
    saveModel();
    DS.audit('删除业务模型', id + ' ' + m.name, '已存在', '物理删除模型及其版本记录');
    return { ok: true, name: m.name };
  }
  function confirmModel(title, msg, action, id) {
    var body = '<div class="bz-sec" style="border:0;padding:0"><div class="desc" style="font-size:13px">' + msg + '</div>' +
      '<div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bm-act="close-modal">取消</button><button class="bz-btn primary" data-bm-act="' + action + '" data-id="' + esc(id) + '">确认</button></div></div>';
    U.modal({ title: title, width: 'min(540px,94vw)', body: body });
  }
  function commonField(a, b) {
    var fa = DP.inst(a).fields.map(function (f) { return f.code; }), fb = DP.inst(b).fields.map(function (f) { return f.code; });
    for (var i = 0; i < fa.length; i++) if (fb.indexOf(fa[i]) >= 0) return { l: fa[i], r: fa[i] };
    return { l: fa[0] || '', r: fb[0] || '' };
  }
  function addRelationFromForm(m) {
    var from = (document.getElementById('bmNewRelFrom') || {}).value || '';
    var to = (document.getElementById('bmNewRelTo') || {}).value || '';
    if (!from || !to) { U.toast('请选择关系两端对象'); return; }
    if (from === to) { U.toast('关系两端不能是同一个对象'); return; }
    var cc = collectRelJoins();
    if (cc.bad.length) { U.toast(cc.bad.join('；')); return; }
    var jerr = validateRelJoins(cc.joins, from, to);
    if (jerr.length) { U.toast('关联字段不可用：' + jerr.join('；')); return; }
    var name = (document.getElementById('bmNewRelName') || {}).value || ((DP.DEF[from] || {}).name + '关联' + (DP.DEF[to] || {}).name);
    var card = (document.getElementById('bmNewRelCard') || {}).value || 'N:1';
    var cons = (document.getElementById('bmNewRelCons') || {}).value || '';
    var inv = (document.getElementById('bmNewRelInv') || {}).value || '';
    var reqF = (document.getElementById('bmNewRelReqF') || {}).value, reqT = (document.getElementById('bmNewRelReqT') || {}).value;
    var rel = { id: 'REL-C-' + String(Date.now()).slice(-8), name: name, inverseName: inv, from: from, to: to, card: card,
      joins: cc.joins, constraint: cons, desc: '用户在模型设计中自定义的业务关系。',
      requiredFrom: reqF === '1' ? true : (reqF === '0' ? false : undefined), requiredTo: reqT === '1' ? true : (reqT === '0' ? false : undefined) };
    var sem0 = readRelSemantic('bmNewRel');
    if (sem0) rel.semantic = sem0;
    var w = commit(function () { m.relations.push(rel); m.checks = null; if (m.version) m.status = m.status; });
    if (w.err) { U.toast(w.err); return; }
    DS.audit('新建业务关系', m.id + ' · ' + rel.name, '—', from + ' → ' + to + ' · ' + cc.joins.map(function (j) { return j.l + '↔' + j.r; }).join('、'));
    U.closeModal(); runChecks(m); U.toast('关系已创建；已按当前数据更新观测（观测不判定关系合格）'); U.paintView();
  }

  function openMetricEdit(m) {
    if (!m) return;
    U.modal({ title: '编辑业务指标', width: 'min(680px,94vw)', body: '<div class="bz-sec" style="border:0;padding:0">' +
      '<div class="row"><label class="lb">指标名称</label><input class="bz-inp wide" id="bmMetName" value="' + esc(m.name) + '"></div>' +
      '<div class="row" style="align-items:flex-start"><label class="lb">业务定义</label><div style="flex:1"><textarea class="bz-inp wide" id="bmMetNl" rows="4" style="min-height:96px" placeholder="按什么统计、看哪段时间、怎样算达标、哪些不计">' + esc(m.nl) + '</textarea>' +
      '<div class="desc" style="margin:4px 0 0">只记你写的业务语言；口径与绑定在「指标共建区」里做（同一份定义，画布与共建区共用会话）。</div></div></div>' +
      '<div class="row" style="justify-content:flex-end;margin-bottom:0"><button class="bz-btn ghost" data-bm-act="close-modal">取消</button><button class="bz-btn primary" data-bm-act="met-edit-save" data-id="' + esc(m.id) + '">保存</button></div></div>' });
  }
  function saveMetricEdit(id) {
    var m = metricById(id); if (!m) return;
    var name = String((document.getElementById('bmMetName') || {}).value || '').trim();
    if (!name) { U.toast('指标名称不能为空'); return; }
    var before = m.name + ' · ' + m.nl;
    var nl = String((document.getElementById('bmMetNl') || {}).value || '').trim();
    var defChanged = (nl !== String(m.nl || '').trim());
    var w = commit(function () {
      m.name = name; m.nl = nl;
      if (defChanged) {
        /* 定义变化 → 旧确认与试算失效 */
        m.status = '待确认'; m.at = ''; m.lastSample = null;
      }
    });
    if (w.err) { U.toast(w.err); return; }
    if (defChanged) {
      ST.metricResult[id] = null;
      ST.specDiff = ST.specDiff || {};
      ST.specDiff[id] = { from: m.specRev || 0, to: m.specRev || 0, before: before, after: name + ' · ' + nl, at: now(), kind: '定义' };
    }
    U.closeModal(); DS.audit('编辑业务指标', id + ' ' + name, before, nl); U.toast(defChanged ? '业务定义已保存：旧确认与试算已失效，请重新核对' : '指标已保存'); U.paintView();
  }
  function copyMetric(id) {
    var src = metricById(id); if (!src) return;
    var r = createMetric({
      name: src.name + ' 副本', nl: src.nl, grain: src.grain, time: src.time,
      numerator: src.numerator, denominator: src.denominator, filters: src.filters,
      deps: src.deps || [], template: src.template || '', origin: 'copy',
      /* 口径复制为草稿：确认状态、试算结果、模型引用一律清除 */
      spec: src.spec ? Object.assign({}, src.spec, {}) : null,
      ambiguities: (src.ambiguities || []).map(function (a) { return Object.assign({}, a, { answer: null }); })
    });
    if (r.err) { U.toast(r.err); return; }
    DS.audit('复制业务指标', src.id + ' → ' + r.ok, src.name, r.ok + '（新草稿：未确认、无试算结果、无模型引用）');
    ST.metricOpen = r.ok;
    U.toast('已复制为 ' + r.ok + '（草稿：需重新核对并确认口径）'); U.paintView();
  }
  /* ---------------- 模型 ↔ 指标 关联（B） ---------------- */
  function linkMetricToModel(modelId, metricId, silent) {
    var m = modelById(modelId); if (!m) return { err: '模型不存在' };
    var met = metricById(metricId); if (!met) return { err: '指标不存在' };
    var w = commit(function () {
      m.metricIds = Array.isArray(m.metricIds) ? m.metricIds : [];
      if (m.metricIds.indexOf(metricId) < 0) m.metricIds.push(metricId);
      m.checks = null; m.status = m.version ? m.status : '草稿';
    });
    if (w.err) return w;
    DS.audit('模型关联业务指标', modelId + ' ← ' + metricId, '—', met.name + '（仅关联本模型草稿）');
    if (!silent) U.toast('已加入模型「' + m.name + '」：' + met.name);
    return { ok: true };
  }
  function unlinkMetricFromModel(modelId, metricId) {
    var m = modelById(modelId); if (!m) return { err: '模型不存在' };
    var met = metricById(metricId);
    var w = commit(function () {
      m.metricIds = (Array.isArray(m.metricIds) ? m.metricIds : []).filter(function (x) { return x !== metricId; });
      m.checks = null;
      if (m.metricRel) delete m.metricRel[metricId];
    });
    if (w.err) return w;
    DS.audit('模型解除指标引用', modelId + ' ← ' + metricId, (met || {}).name || metricId, '仅解除本模型引用，指标库定义保留');
    return { ok: true };
  }
  /* 可复用推荐：按当前模型的对象 / 属性 / 关系与指标口径的匹配度给依据（仅推荐，必须人工选择） */
  function recommendMetrics(m) {
    var mem = (m && m.members) || [], picked = (m && Array.isArray(m.metricIds)) ? m.metricIds : [];
    var attrs = {};
    mem.forEach(function (c) { attrs[c] = {}; objAttrs(c).forEach(function (a) { attrs[c][a] = 1; }); });
    return ensureMetrics().filter(function (x) { return picked.indexOf(x.id) < 0; }).map(function (x) {
      var spec = x.spec || {}, why = [], score = 0;
      if (spec.object && mem.indexOf(spec.object) >= 0) { score += 40; why.push('统计对象「' + ((DP.def(spec.object) || {}).name || spec.object) + '」在本模型中'); }
      if (spec.link && spec.link.other && mem.indexOf(spec.link.other) >= 0) { score += 25; why.push('关联对象「' + ((DP.def(spec.link.other) || {}).name || spec.link.other) + '」在本模型中'); }
      if (spec.timeField && spec.object && attrs[spec.object] && attrs[spec.object][spec.timeField]) { score += 15; why.push('时间字段「' + spec.timeField + '」已映射'); }
      if (spec.groupBy && spec.object && attrs[spec.object] && attrs[spec.object][spec.groupBy]) { score += 10; why.push('分组属性「' + spec.groupBy + '」已映射'); }
      if (x.status === '已确认') { score += 10; why.push('口径已确认'); }
      return { id: x.id, name: x.name, score: score, why: why.length ? why.join('；') : '与本模型对象无明显对应关系（仅供参考，请人工判断）' };
    }).sort(function (a, b) { return b.score - a.score; });
  }
  /* 指标在某个模型内的可计算状态（模型校验与指标卡共用） */
  /* 11A · 指标在本模型内的关系候选：方向可正可反（反向＝字段成对对调，复用同一关系，无须再建一条）。
   * 只认键完整且与口径一致的直接关系；N:M 或经中间对象的复杂路径不在此推断可算。 */
  function modelRelationFor(spec, model, metricId) {
    var other = (spec.link || {}).other || '';
    if (!other || other === spec.object) return { need: false };
    var pairs = (spec.link || {}).pairs || [];
    var want = pairs.map(function (p) { return p.l + '\u0001' + p.r; }).join('\u0002');
    var cands = [];
    (model.relations || []).forEach(function (r) {
      if (!r || r.card === 'N:M' || r.via) return;
      var fwd = (r.from === spec.object && r.to === other);
      var rev = (r.from === other && r.to === spec.object);
      if (!fwd && !rev) return;
      var j = (r.joins || []).filter(function (x) { return x && x.l && x.r; });
      var mine = fwd ? j.map(function (x) { return x.l; }) : j.map(function (x) { return x.r; });
      var his = fwd ? j.map(function (x) { return x.r; }) : j.map(function (x) { return x.l; });
      var have = mine.map(function (l, i) { return l + '\u0001' + his[i]; }).join('\u0002');
      cands.push({ id: r.id, name: r.name || r.id, card: r.card || '', dir: fwd ? '正向' : '反向（字段成对对调）',
        keys: mine.map(function (l, i) { return l + '↔' + his[i]; }).join('、'), compat: !!want && have === want });
    });
    var usable = cands.filter(function (c) { return c.compat; });
    /* chosen 只表示**实际生效**的绑定：显式绑定有效 → 该关系；从未指定且唯一兼容 → 自动采用；
     * 显式绑定失效 → 空（另附 invalidBinding，保留原编号与原因），绝不把其他候选取代为“已选”。 */
    var explicit = ((model || {}).metricRel || {})[metricId] || (spec && spec._relId) || '';
    var explicitValid = !!explicit && usable.some(function (c) { return c.id === explicit; });
    var chosen = explicit ? (explicitValid ? explicit : '') : (usable.length === 1 ? usable[0].id : '');
    var invalidBinding = (explicit && !explicitValid) ? { id: explicit, reason: usable.length ? '该绑定关系已不在本模型内或键/方向已变化：须重新选择' : '该绑定关系已不可用（模型内没有兼容关系）' } : null;
    return { need: true, other: other, pairs: pairs, candidates: cands, usable: usable, chosen: chosen,
      explicit: explicit, explicitValid: explicitValid, invalidBinding: invalidBinding,
      how: chosen ? (explicitValid ? 'explicit' : 'unique-compatible') : (invalidBinding ? 'explicit-invalid' : (usable.length > 1 ? 'ambiguous' : 'missing')) };
  }
  /* 复用同一关系的反向查找：按方向对调字段对，指标口径无须改字段顺序 */
  function relPairsFor(rel, objCode, otherCode) {
    var fwd = (rel.from === objCode && rel.to === otherCode);
    return (rel.joins || []).map(function (j) { return fwd ? { l: j.l, r: j.r } : { l: j.r, r: j.l }; });
  }
  function metricCheckItems(m, model, opt) {
    opt = opt || {};
    var items = [];
    if (!m) return { items: [{ level: 'error', text: '指标不存在或已被删除（引用丢失）' }], errors: 1, warns: 0 };
    if (m.enabled === false) items.push({ level: 'error', text: m.name + '：指标已停用，请启用或取消引用' });
    if (!String(m.nl || '').trim()) items.push({ level: 'error', text: m.name + '：业务定义待补充（按什么统计 / 看哪段时间 / 怎样算达标 / 哪些不计）' });
    var sv = validSpecOf(m, model);
    if (m.core && m.core.model && g.MetricCore) {
      if (m.core.model.pendingRule) items.push({ level: 'error', text: m.name + '：业务原话尚未对齐成可执行运算（请在指标共建区对齐运算后保存）' });
      var ins0 = g.MetricCore.inspect(m.core.model);
      (ins0.errors || []).forEach(function (e) { items.push({ level: 'error', text: m.name + '：口径结构有误（' + (e.message || e.code || '') + '）' }); });
      (ins0.needs || []).forEach(function (n) { items.push({ level: 'error', text: m.name + '：口径缺 ' + (n.name || n.node || '字段') }); });
    } else {
      var sm = specMissing(m.spec);
      if (sm.length) items.push({ level: 'error', text: m.name + '：可执行口径不完整 → 缺 ' + sm.join('、') });
    }
    /* 期间：选了期间却没有可用时间依据 → 定义可保留，但不能作为有效结果发布 */
    var gw0 = firstWindow(m.core && m.core.model ? m.core.model : null);
    if (gw0 && gw0.unresolved) items.push({ level: 'error', text: m.name + '：已选期间「' + (gw0.label || '') + '」但缺少时间依据（' + winGapWhy(gw0) + '）：定义可保留，但不能作为有效结果发布' });
    else if (gw0 && gw0.attrId && (gw0.from || gw0.to)) items.push({ level: 'ok', text: m.name + '：期间「' + (gw0.label || '') + '」绑定时间字段「' + gw0.attrId + '」（' + (gw0.from || '') + ' ~ ' + (gw0.to || '') + '）' });
    if (m.status !== '已确认') items.push({ level: 'error', text: m.name + '：口径未确认（修改定义或口径后需要重新核对确认）' });
    if (model && sv) {
      var mem = model.members || [];
      if (sv.object && mem.indexOf(sv.object) < 0) items.push({ level: 'error', code: sv.object, locate: 'members', text: m.name + '：统计对象「' + ((DP.def(sv.object) || {}).name || sv.object) + '」不在本模型成员中（缺对象；影响该指标能否在本模型计算；请在模型组成中加入该对象）' });
      if (sv.link && sv.link.other && mem.indexOf(sv.link.other) < 0) items.push({ level: 'error', code: sv.link.other, locate: 'members', text: m.name + '：关联对象「' + ((DP.def(sv.link.other) || {}).name || sv.link.other) + '」不在本模型成员中（缺对象 / 关联；影响达标判断）' });
      /* 11A · 模型依赖：跨对象口径必须在本模型内找到方向可解释、键完整且兼容的明确关系 */
      var md = modelRelationFor(sv, model, m.id);
      var ad = adoptedRelation(model, m);
      if (md.need && !items.some(function (t) { return t.locate === 'members'; })) {
        var pairText = md.pairs.map(function (p) { return p.l + ' ↔ ' + p.r; }).join('、');
        if (ad.how === 'explicit-invalid') {
          items.push({ level: 'error', code: md.other, locate: 'relations', text: m.name + '：' + ad.reason + '（原绑定 ' + (ad.invalidRel || '—') + '；请在指标行的「本模型关系选择」重新选择，不会暗中改绑；本模型内另有可用关系 ' + (ad.candidates || []).join('、') + '）' });
        } else if (ad.how === 'missing') {
          items.push({ level: 'error', code: md.other, locate: 'relations', text: m.name + '：本模型缺少与指标口径一致的关系（' + ((DP.def(sv.object) || {}).name || sv.object) + ' ↔ ' + ((DP.def(md.other) || {}).name || md.other) + '，键 ' + pairText + '）——' + ad.reason + '。跨对象指标必须在本模型内有明确关系；请在「关系画布」新建该关系（方向可正可反，反向查找可复用同一关系：字段成对对调即可）。' });
        } else if (ad.how === 'incompatible') {
          items.push({ level: 'error', code: md.other, locate: 'relations', text: m.name + '：本模型内的关系键与指标口径不一致（模型内：' + md.candidates.map(function (c) { return c.name + '(' + c.keys + ')'; }).join('；') + '；指标口径：' + pairText + '）。请统一键或调整口径，未匹配前不参与正式计算。' });
        } else if (ad.how === 'ambiguous') {
          items.push({ level: 'error', code: 'MULTI_REL', locate: 'relations', text: m.name + '：本模型内有 ' + md.usable.length + ' 条关系都可用于该指标（' + md.usable.map(function (c) { return c.name + '·' + c.dir; }).join('；') + '），存在多解：请在下方指标行的「本模型关系选择」里选定（按业务名称显示，仅影响本模型；同一指标可在不同模型分别绑定）。' });
        } else if (ad.relId) {
          var c0 = md.usable.filter(function (c) { return c.id === ad.relId; })[0];
          items.push({ level: 'ok', text: m.name + '：本模型关系绑定＝' + (c0 ? (c0.name + '（' + c0.dir + '）') : ad.relId) + '（' + ad.reason + '）' });
        }
      }
    }
    var errs = items.filter(function (x) { return x.level === 'error'; }).length;
    if (errs) return { items: items, errors: errs, warns: 0 };
    var r = metricResultOf(m, opt.ver || {});
    if (r.err) return { items: items.concat([{ level: 'error', text: m.name + '：无法计算 → ' + r.err }]), errors: 1, warns: 0, result: r };
    /* 新定义（已保存计算图）：按图 + 已发布来源实跑，只报实际取值或原因 */
    if (m.core && m.core.model) {
      if (r.value === null || r.value === undefined) {
        var gw2 = firstWindow(m.core.model);
        var why = (gw2 && gw2.label && gw2.label !== '不限时间')
          ? ('期间「' + gw2.label + '」内没有可用记录（不给全量数字）：' + (r.reason || ''))
          : (r.reason || '不具备计算条件');
        /* 没有可用的实际结果时不能作为有效结果发布（定义本身仍可保留） */
        return { items: items.concat([{ level: 'error', text: m.name + '：当前不具备计算条件（' + why + '）→ 定义可保留，但不能作为有效结果发布' }]), errors: 1, warns: 0, result: r };
      }
      return { items: items.concat([{ level: 'ok', text: m.name + '：可计算（已保存计算图 · 已发布来源） · ' + r.value + (r.unit ? ' ' + r.unit : ''), result: r }]), errors: 0, warns: 0, result: r };
    }
    if (r.noSample) return { items: items.concat([{ level: 'warn', text: m.name + '：暂无可计算样本（可判定样本为 0）——不显示 0%，也不算通过；' + (r.unknown ? ('其中待核实 ' + r.unknown + ' 条') : '') }]), errors: 0, warns: 1, result: r };
    var main = r.kind === 'rate' ? (r.num + '/' + r.den + ' = ' + r.value + '%') : (r.kind === 'avg' ? (r.value + ' 天（' + r.groups.reduce(function (s, g) { return s + g.n; }, 0) + ' 条样本）') : ('合计 ' + r.value.toLocaleString()));
    return { items: items.concat([{ level: 'ok', text: m.name + '：可计算（' + r.basisLabel + ' · ' + main + (r.unknown ? '；待核实 ' + r.unknown + ' 条' : '') + (r.excluded ? '；按条件排除 ' + r.excluded + ' 条' : '') + '）', result: r }]), errors: 0, warns: 0, result: r };
  }
  function toggleMetric(id) {
    var m = metricById(id); if (!m) return { err: '指标不存在' };
    var next = !(m.enabled !== false);
    var w = commit(function () { m.enabled = next; });
    if (w.err) return w;
    DS.audit(next ? '启用业务指标' : '停用业务指标', id + ' ' + m.name, next ? '停用' : '启用', next ? '启用' : '停用');
    return { ok: true, enabled: next };
  }
  function deleteMetric(id) {
    var m = metricById(id); if (!m) return { err: '指标不存在' };
    var refs = DP.modelsUsingMetric(id);
    if (refs.length) return { err: '指标已被业务模型引用，不能直接删除', refs: refs, blocked: true };
    var w = commit(function () { biz().metrics = ensureMetrics().filter(function (x) { return x.id !== id; }); });
    if (w.err) return w;
    DS.audit('删除业务指标', id + ' ' + m.name, '已存在', '物理删除指标定义（删除前已确认无模型引用）');
    return { ok: true, name: m.name };
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-bm-act],[data-bm-obj],[data-bmv2-rel],[data-bm-chk]') : null;
    if (!el) return;
    var view = document.getElementById('view'); if (!view) return;
    var act = el.dataset.bmAct, id = el.dataset.id;
    var m = (id && modelById(id)) || (ST.model && modelById(ST.model)) || null;

    if (act === 'close-modal') { U.closeModal(); return; }
    if (act === 'back-catalog') { ST.model = ''; U.go('bizmodel', {}); return; }
    if (act === 'filter-domain') { U.go('bizmodel', { domain: el.dataset.dom || '' }); return; }
    if (act === 'go-sources') { U.go('datahub', { tab: 'sources' }); return; }
    if (act === 'go-metrics') { U.go('bizmetric', {}); return; }
    if (act === 'new-model') { openModelModal(); return; }
    if (act === 'create-model') { createModelFromForm(); return; }
    if (act === 'new-metric') { openNewMetricModal(); return; }
    if (act === 'create-metric') { createMetricFromForm(); return; }
    if (act === 'manage-domains') { openDomainManager(); return; }
    if (act === 'create-domain') {
      var dn = (document.getElementById('bmNewDomainName') || {}).value || '';
      dn = String(dn).trim(); if (!dn) { U.toast('业务域名称不能为空'); return; }
      var ds = ensureDomains(); if (ds.some(function (x) { return x.name === dn; })) { U.toast('业务域已存在'); return; }
      ds.push({ id: 'D-C' + String(Date.now()).slice(-5), name: dn, desc: '', order: ds.length + 1 });
      biz().domains = ds; saveModel(); U.closeModal(); U.toast('业务域已新增'); U.paintView(); return;
    }
    if (act === 'save-domain') {
      var dd = ensureDomains().filter(function (x) { return x.id === el.dataset.dom; })[0]; if (!dd) return;
      var inp = document.querySelector('[data-bm-domain-name="' + el.dataset.dom + '"]');
      dd.name = (inp && inp.value.trim()) || dd.name; saveModel(); U.toast('业务域名称已保存'); return;
    }
    if (act === 'del-domain') {
      var did = el.dataset.dom, used = Object.keys(biz().models || {}).filter(function (k) { return biz().models[k].domain === did; });
      if (used.length) { U.toast('该业务域下仍有 ' + used.length + ' 个模型，请先调整模型业务域'); return; }
      U.modal({ title: '删除业务域', width: 'min(520px,94vw)', body: '<div class="bz-sec" style="border:0;padding:0"><div class="desc" style="font-size:13px">删除空业务域，不影响模型、对象和数据。</div><div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bm-act="close-modal">取消</button><button class="bz-btn primary" data-bm-act="do-del-domain" data-dom="' + esc(did) + '">确认删除</button></div></div>' });
      return;
    }
    if (act === 'do-del-domain') {
      var did2 = el.dataset.dom; biz().domains = ensureDomains().filter(function (x) { return x.id !== did2; });
      saveModel(); U.closeModal(); U.toast('业务域已删除'); U.paintView(); return;
    }
    if (act === 'open-model') { ST.model = id; U.go('bizmodel', { m: id }); return; }
    if (act === 'bm-more') {
      var kd = el.dataset.kind;
      if (kd === 'rel') {
        var mm0 = modelById(id); if (!mm0) return;
        var rid0 = el.dataset.rel;
        U.menu.open(el, 'rel:' + id + ':' + rid0,
          '<button role="menuitem" data-bm-act="copy-rel" data-id="' + esc(id) + '" data-rel="' + esc(rid0) + '">复制</button>' +
          '<div class="dc-menu-sep"></div>' +
          '<button role="menuitem" class="danger" data-bm-act="del-rel" data-id="' + esc(id) + '" data-rel="' + esc(rid0) + '">删除</button>');
      } else if (kd === 'met') {
        var mt0 = ensureMetrics().filter(function (x) { return x.id === id; })[0]; if (!mt0) return;
        var offM = mt0.enabled === false;
        U.menu.open(el, 'met:' + id,
          '<button role="menuitem" data-bm-act="met-copy" data-id="' + esc(id) + '">复制</button>' +
          '<button role="menuitem" data-bm-act="met-enable" data-id="' + esc(id) + '">' + (offM ? '启用' : '停用') + '</button>' +
          '<div class="dc-menu-sep"></div>' +
          '<button role="menuitem" class="danger" data-bm-act="met-del" data-id="' + esc(id) + '">删除</button>');
      } else {
        var mm = modelById(id); if (!mm) return;
        var offB = mm.status === '停用';
        U.menu.open(el, 'model:' + id,
          '<button role="menuitem" data-bm-act="copy-model" data-id="' + esc(id) + '">复制</button>' +
          '<button role="menuitem" data-bm-act="toggle-model" data-id="' + esc(id) + '">' + (offB ? '启用' : '停用') + '</button>' +
          '<div class="dc-menu-sep"></div>' +
          '<button role="menuitem" class="danger" data-bm-act="delete-model" data-id="' + esc(id) + '">删除</button>');
      }
      return;
    }
    if (act === 'copy-model') { copyModel(id || (m && m.id)); return; }
    if (act === 'toggle-model') {
      var tm = modelById(id); if (!tm) return;
      if (tm.status === '停用') confirmModel('启用模型', '启用后模型恢复为草稿状态；历史发布版本保留。', 'do-toggle-model', id);
      else confirmModel('停用模型', '停用后模型不再出现在可用模型列表，但历史版本和追溯记录保留。确认停用？', 'do-toggle-model', id);
      return;
    }
    if (act === 'do-toggle-model') {
      var tm2 = modelById(id); if (!tm2) return;
      tm2.status = tm2.status === '停用' ? (tm2.version ? '已发布' : '草稿') : '停用';
      saveModel(); U.closeModal(); U.toast(tm2.status === '停用' ? '模型已停用' : '模型已启用'); U.paintView(); return;
    }
    if (act === 'delete-model') {
      if (!m) return;
      confirmModel('删除业务模型', '将永久删除模型 <b>' + esc(m.name) + '</b>（' + esc(m.id) + '）及其版本记录，不可恢复。业务对象和数据源不会被删除。' + (m.version ? '<br><br>该模型已发布过 ' + esc(m.version) + '，下游若曾引用该版本请先确认影响。' : ''), 'do-delete-model', m.id);
      return;
    }
    if (act === 'do-delete-model') {
      var dm = deleteModel(id); U.closeModal();
      if (dm.err) { U.toast(dm.err); return; }
      U.toast('模型已删除：' + (dm.name || id)); U.go('bizmodel', {}); return;
    }
    if (act === 'model-settings') { if (m) openModelSettings(m); return; }
    if (act === 'save-settings') {
      if (!m) return;
      m.name = (document.getElementById('bmSetName') || {}).value || m.name;
      m.domain = (document.getElementById('bmSetDomain') || {}).value || m.domain;
      m.desc = (document.getElementById('bmSetDesc') || {}).value || '';
      saveModel(); U.closeModal(); U.toast('模型设置已保存'); U.paintView(); return;
    }
    if (act === 'add-member') { if (m) openMemberModal(m); return; }
    if (act === 'save-members') {
      if (!m) return;
      var picks = Array.prototype.slice.call(document.querySelectorAll('[data-bm-pick]:checked')).map(function (x) { return x.dataset.bmPick; });
      if (!picks.length) { U.toast('请至少选择一个业务对象'); return; }
      var wsm = commit(function () { m.members = (m.members || []).concat(picks.filter(function (c) { return m.members.indexOf(c) < 0; })); m.checks = null; });
      if (wsm.err) { U.toast(wsm.err); return; }
      U.closeModal(); U.toast('已加入 ' + picks.length + ' 个业务对象'); U.paintView(); return;
    }
    if (act === 'rm-member') {
      if (!m) return;
      var objRefs = modelMetrics(m).filter(function (mt) { return (mt.deps || []).some(function (d0) { return d0.indexOf(el.dataset.code + '.') === 0; }); });
      if (objRefs.length) {
        U.modal({ title: '不能移除业务对象', width: 'min(640px,94vw)', body: '<div class="bz-sec" style="border:0;padding:0"><div class="desc" style="font-size:13px">模型关联的指标仍依赖该对象的属性，请先在指标管理调整依赖或取消指标关联。</div><div class="bz-scroll" style="margin-top:10px"><table class="bz-table"><thead><tr><th>指标</th><th>依赖</th></tr></thead><tbody>' + objRefs.map(function (mt) { return '<tr><td class="attr">' + esc(mt.name) + '<span class="sub">' + esc(mt.id) + '</span></td><td>' + esc((mt.deps || []).filter(function (d0) { return d0.indexOf(el.dataset.code + '.') === 0; }).join('、')) + '</td></tr>'; }).join('') + '</tbody></table></div><div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bm-act="close-modal">知道了</button></div></div>' });
        return;
      }
      ST.rmCode = el.dataset.code;
      confirmModel('移除业务对象', '将从模型中移除该对象，并同步移除与它相关的 ' + (m.relations || []).filter(function (r) { return r.from === el.dataset.code || r.to === el.dataset.code || r.via === el.dataset.code; }).length + ' 条关系。历史发布版本不受影响。', 'do-rm-member', m.id);
      return;
    }
    if (act === 'do-rm-member') {
      if (!m || !ST.rmCode) return;
      var wrm = commit(function () {
        m.members = m.members.filter(function (c) { return c !== ST.rmCode; });
        m.relations = (m.relations || []).filter(function (r) { return r.from !== ST.rmCode && r.to !== ST.rmCode && r.via !== ST.rmCode; });
        m.checks = null; m.status = m.version ? '已发布' : '草稿';
      });
      if (wrm.err) { U.toast(wrm.err); return; }
      U.closeModal(); U.toast('对象及其相关关系已从模型移除'); ST.rmCode = ''; U.paintView(); return;
    }
    if (act === 'new-rel') { if (m) openNewRelModal(m); return; }
    if (act === 'create-rel') { if (m) addRelationFromForm(m); return; }
    if (act === 'copy-rel') {
      if (!m) return;
      var cr0 = (m.relations || []).filter(function (r) { return r.id === el.dataset.rel; })[0]; if (!cr0) return;
      var cr = JSON.parse(JSON.stringify(cr0)); cr.id = 'REL-C-' + String(Date.now()).slice(-8); cr.name = cr0.name + ' 副本';
      var wcr = commit(function () { m.relations.push(cr); m.checks = null; });
      if (wcr.err) { U.toast(wcr.err); return; }
      DS.audit('复制业务关系', m.id + ' · ' + cr0.id + ' → ' + cr.id, cr0.name, cr.name);
      U.toast('关系已复制为 ' + cr.name); U.paintView(); return;
    }
    if (act === 'del-rel') {
      if (!m) return;
      var rid = el.dataset.rel, rr = (m.relations || []).filter(function (r) { return r.id === rid; })[0]; if (!rr) return;
      var relRefs = modelMetrics(m).filter(function (mt) { return (mt.deps || []).indexOf(rid) >= 0; });
      if (relRefs.length) {
        U.modal({ title: '不能删除业务关系', width: 'min(640px,94vw)', body: '<div class="bz-sec" style="border:0;padding:0"><div class="desc" style="font-size:13px">以下指标依赖该关系，请先调整指标依赖或取消指标关联。</div><div class="bz-scroll" style="margin-top:10px"><table class="bz-table"><thead><tr><th>指标</th><th>状态</th></tr></thead><tbody>' + relRefs.map(function (mt) { return '<tr><td class="attr">' + esc(mt.name) + '<span class="sub">' + esc(mt.id) + '</span></td><td>' + esc(mt.status) + '</td></tr>'; }).join('') + '</tbody></table></div><div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bm-act="close-modal">知道了</button></div></div>' });
        return;
      }
      U.modal({ title: '删除业务关系', width: 'min(560px,94vw)', body: '<div class="bz-sec" style="border:0;padding:0"><div class="desc" style="font-size:13px">将删除关系 <b>' + esc(rr.name) + '</b>（' + esc(rr.id) + '）；模型成员对象与历史发布版本不受影响。</div><div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bm-act="close-modal">取消</button><button class="bz-btn primary" data-bm-act="do-del-rel" data-id="' + esc(m.id) + '" data-rel="' + esc(rid) + '">确认删除</button></div></div>' });
      return;
    }
    if (act === 'do-del-rel') {
      if (!m) return;
      var rid2 = el.dataset.rel, rr2 = (m.relations || []).filter(function (r) { return r.id === rid2; })[0];
      var wdr = commit(function () {
        m.relations = (m.relations || []).filter(function (r) { return r.id !== rid2; });
        m.checks = null; m.status = m.version ? '已发布' : '草稿';
        if (m.metricRel) Object.keys(m.metricRel).forEach(function (k) { if (m.metricRel[k] === rid2) delete m.metricRel[k]; });
      });
      if (wdr.err) { U.toast(wdr.err); return; }
      DS.audit('删除业务关系', m.id + ' · ' + (rr2 ? rr2.name : rid2), '已存在', '物理删除关系；成员对象保留');
      U.closeModal(); U.toast('关系已删除'); if (m.members.length) runChecks(m); U.paintView(); return;
    }
    if (el.dataset.bmObj) { U.go('bizobj', { obj: el.dataset.bmObj }); return; }
    if (el.dataset.bmv2Rel) { openRelModal(el.dataset.bmv2Rel); return; }
    if (el.dataset.bmChk) {
      /* 「明细」在折叠标题内：阻止默认切换，只打开完整清单 */
      if (e.preventDefault) e.preventDefault();
      U.modal({ title: '验证明细 · ' + el.dataset.bmChk + (el.dataset.bmScope === 'formal' ? '（正式取数）' : ''), width: 'min(720px,94vw)', body: checkDetail(m, el.dataset.bmChk, el.dataset.bmScope) });
      return;
    }

    /* 指标/口径相关动作不依赖「当前是否有模型」：口径编辑器在指标库页（无模型）也必须可编辑 */
    if (!m && !(act === 'do-met-del' || act === 'install-example' || act.indexOf('co-') === 0 || act.indexOf('met-') === 0 || act.indexOf('nl-') === 0 || act.indexOf('spec-') === 0)) return;
    if (act === 'check') {
      /* 单点「校验」：用本次待发布定义 + 已发布主辅来源版本跑正式检查，留存结论，但不写发布历史、不产生版本。
       * 同时刷新设计预览（草稿数据），供画布与对象区标注差异。 */
      var cf = runChecks(m, { formal: true });
      m.formalConfirm = { at: now(), sig: cf.sig, pins: cf.pins, errors: cf.errors, warns: cf.warns };
      var c = runChecks(m);
      saveModel();
      U.toast(cf.errors ? ('正式校验未通过：' + cf.errors + ' 项阻断（发布与导出会拒绝）；结果已列出，未产生版本')
        : (cf.warns ? '正式校验通过，有 ' + cf.warns + ' 项提醒（仅提醒不中断发布）'
          : '正式校验通过：六项检查全部通过；未产生版本'));
      U.paintView(); return;
    }
    if (act === 'met-install-examples') {
      var ie = installMetricExamples();
      U.toast('已装入示例指标 ' + ie.ok + ' 个（可选样例；空库不自动填充）'); U.paintView(); return;
    }
    if (act === 'met-add') { openMetricPicker(id); return; }
    if (act === 'rel-diag') {
      var mmd = modelById(id); if (!mmd) return;
      var rrd = (mmd.relations || []).filter(function (x) { return x.id === el.dataset.rel; })[0]; if (!rrd) return;
      U.modal({ title: '关系明细 · ' + rrd.name, width: 'min(760px,95vw)', body: relDiagHtml(mmd, rrd) });
      return;
    }
    if (act === 'rel-pair-add') { var kj = collectRelJoins().joins; kj.push({ l: '', r: '' }); relJoinsPainter()(kj); return; }
    if (act === 'rel-pair-del') { var kj2 = collectRelJoins().joins; kj2.splice(Number(el.dataset.i), 1); relJoinsPainter()(kj2); return; }
    /* 新建业务含义（用业务语言；可挂靠通用语义）→ 立即出现在本表单的「关系含义」里，不跳走、不清空已填内容 */
    if (act === 'rel-sem-create') {
      var sp = el.dataset.pfx || 'bmRel';
      var label = ((document.getElementById(sp + 'SemNewLabel') || {}).value || '').trim();
      if (!label) { U.toast('请填写业务名称'); return; }
      var invLabel = ((document.getElementById(sp + 'SemNewInv') || {}).value || '').trim();
      var cat = (document.getElementById(sp + 'SemNewCat') || {}).value || 'custom';
      var baseRef = (document.getElementById(sp + 'SemNewBase') || {}).value || '';
      var baseDef = baseRef ? semById(baseRef.split('@')[0], baseRef.split('@')[1]) : null;
      var id = 'SEM-C-' + String(Date.now()).slice(-8);
      var wsem = commit(function () {
        ensureSemantics().push({
          typeId: id, version: 'V1', label: label, inverseLabel: invLabel, base: baseDef ? baseDef.base : '', inverse: baseDef ? baseDef.inverse : '',
          category: cat, domain: [], range: [], symmetric: semTri(baseDef ? baseDef.symmetric : null),
          transitive: semTri(baseDef ? baseDef.transitive : null), inference: false, ruleRef: null, scope: null,
          status: 'adopted', custom: true, note: baseDef ? ('企业自定义，挂靠通用语义 ' + baseDef.base) : '企业自定义含义'
        });
      });
      if (wsem.err) { U.toast(wsem.err); return; }
      DS.audit('新建业务含义', label + '（' + id + '@V1）', '—', '企业自定义含义' + (baseDef ? '（挂靠 ' + baseDef.base + '）' : ''));
      var sel = document.getElementById(sp + 'Sem');
      if (sel) { sel.innerHTML = semOptionsHtml(id + '@V1'); sel.value = id + '@V1'; }
      ['SemNewLabel', 'SemNewInv'].forEach(function (k) { var e = document.getElementById(sp + k); if (e) e.value = ''; });
      var chip = document.getElementById(sp + 'SemChip'); if (chip) chip.textContent = '已采纳';
      U.toast('已创建业务含义「' + label + '」并选用（不复制来源与关联键）');
      return;
    }
    if (act === 'rel-sem-clear') {
      var sel2 = document.getElementById('bmRelSem') || document.getElementById('bmNewRelSem');
      if (sel2) sel2.value = '';
      var chip2 = document.getElementById('bmRelSemChip') || document.getElementById('bmNewRelSemChip'); if (chip2) chip2.textContent = '未映射';
      U.toast('已撤销映射（连线与业务名称保留，可随时再选）');
      return;
    }
    if (act === 'met-new-inline') { U.closeModal(); openNewMetricModal({ modelId: id }); return; }
    if (act === 'met-pick-save') {
      var mm0 = modelById(id); if (!mm0) return;
      var ids0 = Array.prototype.slice.call(document.querySelectorAll('[data-bm-pick-met]:checked')).map(function (x) { return x.dataset.bmPickMet; });
      mm0.metricIds = Array.isArray(mm0.metricIds) ? mm0.metricIds : [];
      var added0 = 0;
      ids0.forEach(function (mid) { if (mm0.metricIds.indexOf(mid) < 0) { mm0.metricIds.push(mid); added0++; } });
      mm0.checks = null; saveModel();
      DS.audit('模型关联业务指标', id, '已关联 ' + (mm0.metricIds.length - added0) + ' 个', '新增 ' + added0 + ' 个：' + (ids0.join('、') || '—'));
      U.closeModal();
      U.toast(added0 ? ('已加入 ' + added0 + ' 个指标到模型草稿（全局指标库同步保存）') : '没有新增指标关联');
      U.go('bizmodel', { m: id, sec: 'metrics' }); return;
    }
    if (act === 'met-unlink') { unlinkMetricFromModel(id, el.dataset.met); U.toast('已移出该指标（仅解除本模型引用，指标库定义保留）'); U.paintView(); return; }
    if (act === 'met-goto') { coOpen(el.dataset.met, 'cobuild', id); return; }
    if (act === 'met-back-model') { U.go('bizmodel', { m: el.dataset.model, sec: 'metrics' }); return; }
    if (act === 'met-diff-recalc') { var dr = recalcDiff(id); U.toast(dr && dr.now && !dr.now.err ? ('按当前口径与同一样本复算：' + (dr.now.kind === 'rate' ? (dr.now.num + '/' + dr.now.den + ' = ' + dr.now.value + '%') : dr.now.value)) : '复算失败：' + ((dr && dr.now && dr.now.err) || '请先确认口径')); U.paintView(); return; }
    if (act === 'met-drill') { drillModal(id, el.dataset.group); return; }
    if (act === 'nl-fill-new') { var elNew = document.getElementById('bmNewMetNl'); if (elNew) { elNew.value = el.dataset.q || ''; elNew.focus(); } return; }
    /* 「去处理」定位：对象类问题去业务对象对应分区（可返回本模型继续验证）；
     * 关系 / 成员 / 指标类问题的标识不是业务对象，就地留在本模型对应分区，或直接打开关系配置。 */
    if (act === 'goto-obj') {
      U.closeModal();
      var gcode = el.dataset.code || '', gsec = el.dataset.sec || '', mmv = modelById(id) || (ST.model ? modelById(ST.model) : null);
      function scrollToSec(sel, tip) {
        var t = document.querySelector(sel);
        if (t && t.scrollIntoView) { try { t.scrollIntoView({ block: 'start' }); } catch (e) { } }
        if (tip) U.toast(tip);
      }
      if (gsec === 'relations') {
        var rel0 = mmv && (mmv.relations || []).filter(function (r) { return r.id === gcode; })[0];
        if (rel0) { openRelModal(rel0.id); return; }                       /* 该关系已存在：直接打开配置 */
        if (gcode === 'MULTI_REL') { scrollToSec('#bmSecMetrics', '已定位到「指标关联」：请在指标行的「本模型关系选择」中选定'); return; }
        scrollToSec('#bmSecCanvas', '已定位到「关系画布」：请在该处处理关系'); return;
      }
      if (gsec === 'members') { scrollToSec('#bmSecMembers', '已定位到「模型组成」：请在该处补充成员对象'); return; }
      if (gsec === 'metrics') { scrollToSec('#bmSecMetrics', '已定位到「指标关联」：请在该处处理指标'); return; }
      U.go('bizobj', { obj: gcode, sec: gsec, back: el.dataset.back || '' });
      return;
    }
    if (act === 'install-example') {
      var ir = installExample();
      U.toast('已装入示例：' + DP.SAMPLE_CODES.length + ' 个示例业务对象 + 采购执行模型（可选样例）');
      U.go('bizmodel', { m: ir.ok });
      return;
    }
    if (act === 'publish') {
      var pr = publishModel(m);
      U.paintView();
      if (pr && pr.blocked) locateBlockedCheck(m, pr);
      return;
    }
    if (act === 'trace') { ST.trace = !ST.trace; U.paintView(); return; }
    if (act === 'export') {
      var want = el.dataset.ver || m.version;
      if (!want) { U.toast('发布模型后才能导出下游契约'); return; }
      if (!(m.versions || {})[want]) { U.toast('版本 ' + want + ' 缺少冻结快照：不能导出，也不拿当前定义代替'); U.paintView(); return; }
      /* 导出指定已发布版本 → 返回该版本原值；当前设计未发布不会借旧版号输出新结果 */
      var changed = (want === m.version) && m.pubSig && m.pubSig !== memberSig(m);
      var data = JSON.stringify(modelContract(m, want), null, 2);
      var blob = new Blob([data], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = want + '.contract.json';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      U.toast('已导出 ' + want + ' 下游契约（该版本冻结快照）' + (changed ? '；当前设计已变更但尚未发布，未写入此版本' : '')); return;
    }
    if (act === 'view-ver') {
      var vv = (m.versions || {})[el.dataset.ver];
      if (!vv) { U.toast('该版本没有冻结快照，无法完整还原（不用当前定义补旧档）'); return; }
      U.modal({ title: '已发布版本 · ' + esc(el.dataset.ver), width: 'min(820px,95vw)', body: versionSnapshotHtml(m, el.dataset.ver, vv) });
      return;
    }
    if (act === 'met-expand') { ST.metricOpen = ST.metricOpen === id ? '' : id; U.paintView(); return; }
    if (act === 'co-view') { coOpen(ST.co.met, el.dataset.view || 'cobuild', ST.co.model); return; }
    if (act === 'co-new') { coOpen('', 'cobuild', ''); return; }
    if (act === 'co-edit') { coOpen(el.dataset.met || ST.co.met, 'cobuild', ST.co.model); return; }
    if (act === 'met-edit') { coOpen(id, 'cobuild'); return; }
    if (act === 'met-coedit') { coOpen(id, 'cobuild'); return; }
    if (act === 'met-edit-save') { saveMetricEdit(id); return; }
    if (act === 'met-copy') { copyMetric(id); return; }
    if (act === 'met-enable') {
      var tm2 = toggleMetric(id); U.toast(tm2.err || (tm2.enabled ? '指标已启用' : '指标已停用')); U.paintView(); return;
    }
    if (act === 'met-del') {
      var mm2 = metricById(id); if (!mm2) return;
      var refs3 = DP.modelsUsingMetric(id);
      if (refs3.length) {
        U.modal({ title: '不能删除业务指标', width: 'min(640px,94vw)', body: '<div class="bz-sec" style="border:0;padding:0"><div class="desc" style="font-size:13px">该指标仍被以下业务模型关联，请先在模型中取消勾选后再删除。</div><div class="bz-scroll" style="margin-top:10px"><table class="bz-table"><thead><tr><th>模型编码</th><th>模型名称</th><th>状态</th></tr></thead><tbody>' + refs3.map(function (x) { return '<tr><td class="attr">' + esc(x.id) + '</td><td>' + esc(x.name) + '</td><td>' + esc(x.status) + (x.version ? ' · ' + esc(x.version) : '') + '</td></tr>'; }).join('') + '</tbody></table></div><div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bm-act="close-modal">知道了</button></div></div>' });
        return;
      }
      U.modal({ title: '删除业务指标', width: 'min(560px,94vw)', body: '<div class="bz-sec" style="border:0;padding:0"><div class="desc" style="font-size:13px">将永久删除指标 <b>' + esc(mm2.name) + '</b>（' + esc(mm2.id) + '）及其试算结果，不可恢复。</div><div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bm-act="close-modal">取消</button><button class="bz-btn primary" data-bm-act="do-met-del" data-id="' + esc(id) + '">确认删除</button></div></div>' });
      return;
    }
    if (act === 'do-met-del') { var dm2 = deleteMetric(id); U.closeModal(); U.toast(dm2.err || ('指标已删除：' + (dm2.name || id))); U.paintView(); return; }
    if (act === 'met-save') {
      var mt = metricById(id); if (!mt) return;
      if (mt.enabled === false) { U.toast('指标已停用，请先启用'); return; }
      /* 确认门槛：业务定义 + 可执行口径齐全（空定义 / 口径不全不得确认） */
      var ready1 = specConfirmReady(mt);
      if (!ready1.ok) { U.toast('还不能确认：缺 ' + ready1.missing.join('、')); return; }
      var miss = (mt.ambiguities || []).filter(function (a) { return a.answer === null || a.answer === undefined; });
      if (miss.length) { U.toast('还有 ' + miss.length + ' 个口径歧义未确认'); return; }
      mt.status = '已确认'; mt.at = now(); saveModel(); U.toast('口径已确认：' + mt.name); U.paintView(); return;
    }
    if (act === 'met-calc') {
      var mt2 = metricById(id); if (!mt2) return;
      var r = metricResultOf(mt2, {});
      ST.metricResult[id] = r;
      if (!r.err) mt2.lastSample = r;
      saveModel();
      if (r.err) U.toast(r.err);
      else if (mt2.core) U.toast('试算完成（已保存计算图 · 已发布来源）：' + ((r.value === null || r.value === undefined) ? (r.reason || '不具备计算条件') : (r.value + (r.unit ? ' ' + r.unit : ''))));
      else if (r.noSample) U.toast('试算完成：暂无可计算样本（可判定样本为 0，不显示 0%）');
      else U.toast('试算完成（草稿口径）：' + (r.kind === 'rate' ? (r.num + '/' + r.den + ' = ' + r.value + '%') : (r.kind === 'avg' ? (r.value + ' 天') : ((r.value === null || r.value === undefined) ? '—' : r.value.toLocaleString()))));
      U.paintView(); return;
    }
  });

  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el && (el.id === 'bmNewRelFrom' || el.id === 'bmNewRelTo')) { relJoinsPainter()(collectRelJoins().joins); return; }
  });
  /* 11A · 模型内关系绑定（选择控件）：同一指标可在不同模型分别绑定；多解或失效绑定由用户就地选择。
   * 保存后旧校验与确认即失效（签名含实际采用关系）；下次发布会在同一次操作内按新输入自动正式校验。 */
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (!el || !el.dataset || el.getAttribute('data-bm-act') !== 'met-rel-bind') return;
    var m = modelById(el.dataset.id); if (!m) return;
    var metId = el.dataset.met, relId = el.value, old = ((m.metricRel || {})[metId]) || '';
    var w = commit(function () {
      m.metricRel = m.metricRel || {};
      if (relId) m.metricRel[metId] = relId; else delete m.metricRel[metId];
      /* 只失效上次结论；**保留**用户上次确认的时点，便于判定“已确认输入已变化 → 需重新验证” */
      m.checks = null; m.formalChecks = null;
    });
    if (w.err) { U.toast(w.err); U.paintView(); return; }
    var met = metricById(metId) || {}, rel = (m.relations || []).filter(function (x) { return x.id === relId; })[0];
    DS.audit('模型内选定指标关系', m.id + ' ← ' + metId, old || '（未指定）', rel ? (rel.name + '(' + ((DP.def(rel.from) || {}).name || rel.from) + '→' + ((DP.def(rel.to) || {}).name || rel.to) + ')') : '（清除绑定：按自动/待选择处理）');
      U.toast(rel ? ('已选定：' + met.name + ' 在本模型使用「' + rel.name + '」；下次发布会按本选择自动正式校验') : ('已清除本模型的关系指定；下次发布会按当前定义自动正式校验'));
    U.paintView(); return;
  });
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el && el.dataset && el.dataset.bmMetric) {
      var mm = (ST.model && modelById(ST.model)) || ensureModel();
      if (!mm) return;
      mm.metricIds = mm.metricIds || [];
      if (el.checked) { if (mm.metricIds.indexOf(el.dataset.bmMetric) < 0) mm.metricIds.push(el.dataset.bmMetric); }
      else mm.metricIds = mm.metricIds.filter(function (x) { return x !== el.dataset.bmMetric; });
      mm.checks = null; saveModel(); U.toast(el.checked ? '已关联指标' : '已取消指标关联'); U.paintView(); return;
    }
    if (!el || !el.dataset || !el.dataset.bmAmb) return;
    var mt = metricById(el.dataset.bmAmb); if (!mt) return;
    (mt.ambiguities || []).forEach(function (a) { if (a.key === el.dataset.key) a.answer = parseInt(el.value, 10); });
    saveModel();
    var card = el.closest('.amb'); if (card) {
      Array.prototype.forEach.call(card.querySelectorAll('.opt'), function (o) { o.classList.remove('on'); });
      var lab = el.closest('.opt'); if (lab) lab.classList.add('on');
    }
  });

  /* 关系配置弹窗 */
  /* 指标选择器搜索：只过滤已渲染的候选行，不改变任何数据 */
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.id !== 'metPickQ') return;   /* 口径编辑器已退下：共建区自行处理输入，不再有第二套实时重算 */
    var q = String(t.value || '').trim().toLowerCase();
    Array.prototype.forEach.call(document.querySelectorAll('[data-pick-row]'), function (row) {
      row.style.display = (!q || row.textContent.toLowerCase().indexOf(q) >= 0) ? '' : 'none';
    });
  });

  function openRelModal(id) {
    var m = (ST.model && modelById(ST.model)) || ensureModel(), r = m.relations.filter(function (x) { return x.id === id; })[0]; if (!r) return;
    var body = '<div class="bz-sec" style="border:0;padding:0"><div class="row"><label class="lb">关系名称</label><input class="bz-inp wide" id="bmRelName" value="' + esc(r.name) + '"></div>' +
      '<div class="row"><label class="lb">起点 → 终点</label><b>' + esc(DP.DEF[r.from].name) + '</b><span>→</span><b>' + esc(DP.DEF[r.to].name) + '</b>' + (r.via ? '<span class="bz-chip">经 ' + esc(DP.DEF[r.via].name) + '</span>' : '') +
      '<input type="hidden" id="bmRelFrom" value="' + esc(r.from) + '" data-code="' + esc(r.from) + '"><input type="hidden" id="bmRelTo" value="' + esc(r.to) + '" data-code="' + esc(r.to) + '">' +
      '<span class="desc" style="margin:0">方向与两端对象已固定，不会因修改配置而静默改变（如需反向查找，复用同一关系并在口径侧对调字段对）。</span></div>' +
      '<div class="row"><label class="lb">关系基数</label><select class="bz-sel" id="bmRelCard">' + ['N:1', '1:N', 'N:M', '1:1'].map(function (c) { return '<option' + (c === r.card ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select>' +
      '<span class="desc" style="margin:0">' + esc(cardHint(r.card)) + '</span></div>' +
      '<div class="row" style="align-items:flex-start"><label class="lb">关联依据</label><div style="flex:1" id="relJoinBox">' + relJoinRowsHtml(r.from, r.to, r.joins) + '</div></div>' +
      '<div class="row" style="margin:0"><button class="bz-btn sm" data-bm-act="rel-pair-add">＋ 添加一组关联字段</button><span class="desc" style="margin:0">复合键按字段元组比较；空行、重复、缺列都不生效。</span></div>' +
      '<div class="row"><label class="lb">反向名称</label><input class="bz-inp" id="bmRelInv" value="' + esc(r.inverseName || '') + '" placeholder="反向语义名称（可选）">' +
      '<label class="lb">起点必需</label>' + relRequiredSelect('bmRelReqF', r.requiredFrom) + '<label class="lb">终点必需</label>' + relRequiredSelect('bmRelReqT', r.requiredTo) + '</div>' +
      relSemanticRowsHtml('bmRel', r.semantic || null, m.members, r.from, r.to) +
      '<div class="row"><label class="lb">关系约束</label><input class="bz-inp wide" id="bmRelCons" value="' + esc(r.constraint || '') + '" placeholder="原文保留，不被解析成硬约束"></div>' +
      '<div class="row"><label class="lb">说明</label><span class="desc" style="margin:0">' + esc(r.desc || '') + '</span></div>' +
      '<div class="row" style="justify-content:flex-end;margin-bottom:0"><button class="bz-btn primary" data-bm-save-rel="' + r.id + '">保存关系并更新观测</button></div></div>';
    U.modal({ title: '配置业务关系 · ' + r.name, width: 'min(760px,95vw)', body: body });
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-bm-save-rel]') : null;
    if (!el) return;
    var m = (ST.model && modelById(ST.model)) || ensureModel(), r = m.relations.filter(function (x) { return x.id === el.dataset.bmSaveRel; })[0]; if (!r) return;
    var name = (document.getElementById('bmRelName') || {}).value || r.name;
    var card = (document.getElementById('bmRelCard') || {}).value || r.card;
    var cons = (document.getElementById('bmRelCons') || {}).value || '';
    var cc = collectRelJoins();
    if (cc.bad.length) { U.toast(cc.bad.join('；')); return; }
    var jerr = validateRelJoins(cc.joins, r.from, r.to);
    if (jerr.length) { U.toast('关联字段不可用：' + jerr.join('；')); return; }
    var inv = (document.getElementById('bmRelInv') || {}).value || '';
    var reqF = (document.getElementById('bmRelReqF') || {}).value, reqT = (document.getElementById('bmRelReqT') || {}).value;
    var sem = readRelSemantic('bmRel');
    var w = commit(function () {
      r.name = name; r.card = card; r.constraint = cons; r.joins = cc.joins; r.inverseName = inv;
      r.requiredFrom = reqF === '1' ? true : (reqF === '0' ? false : undefined);
      r.requiredTo = reqT === '1' ? true : (reqT === '0' ? false : undefined);
      /* 语义调整只影响依赖它的内容：作废本模型校验结论与该关系的绑定指标试算，不动数值与成员 */
      if (sem) r.semantic = sem; else delete r.semantic;
      m.checks = null;
      (m.metricIds || []).forEach(function (mid) {
        var mt = metricById(mid);
        if (mt && adoptedRelation(m, mt).relId === r.id) mt.lastSample = null;
      });
    });
    if (w.err) { U.toast(w.err); return; }
    U.closeModal(); runChecks(m);
    U.toast('关系已保存；已按当前数据更新观测（观测不判定关系合格）'); U.paintView();
  });

  /* ---------------- 注册视图 ---------------- */
  U.register('bizmodel', {
    title: '业务模型管理',
    crumb: 'AI采购与供应链策略平台 · 业务建模 · 业务模型管理',
    render: function (p) { return '<div class="bz-wrap">' + modelView(p) + '</div>'; },
    /* 挂载交互式画布（B 交付资源）：拖动只改布局，连线的取消不写入，保存只建一条关系。
     * 从业务对象「返回模型验证」回来时，再展开对应校验明细并滚到校验与发布区。 */
    after: function (host, p) {
      var mv = (p && p.m) ? modelById(p.m) : (ST.model ? modelById(ST.model) : null);
      if (mv) bmMount(host, mv, mv.checks && mv.checks.sig === memberSig(mv) ? mv.checks : null);
      if (!p || !p.chk) return;
      var sec = host.querySelector('#bmSecCheck');
      if (sec && sec.scrollIntoView) { try { sec.scrollIntoView({ block: 'start' }); } catch (e) { } }
      var m = modelById(p.m);
      if (m) U.modal({ title: '验证明细 · ' + p.chk, width: 'min(720px,94vw)', body: checkDetail(m, p.chk) });
    }
  });
  U.register('bizmetric', {
    title: '业务指标管理',
    crumb: 'AI采购与供应链策略平台 · 业务建模 · 业务指标管理',
    render: function (p) { return '<div class="bz-wrap">' + metricView(p) + '</div>'; },
    /* 共建区 / 指标画布按当前会话挂载；从模型内跳转过来时同时定位到对应指标卡 */
    after: function (host, p) {
      if (p && p.met && ST.metricScroll === p.met) {
        ST.metricScroll = '';
        var el = document.getElementById('met-' + p.met);
        if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: 'start' }); } catch (e) { } }
      }
      mountCo(host);
      /* 任务 34B：指标卡重算入口注入 + #bizmetric?id= 结果回跳定位（模块自管可用性判定与批次条带） */
      if (g.METRIC_RECALC) g.METRIC_RECALC.afterRender(host);
      /* 任务 39B：本次测试场景（p39）指标重算预设入口 */
      if (g.P39_SCENARIO) g.P39_SCENARIO.injectMetric(host);
    }
  });

  /* ---------------- 共同快照与会话（B、C 只读消费；写入由本宿主负责） ----------------
   * 装配来源：本模型的指标口径、业务对象属性映射、已发布来源版本、业务关系（含语义）与模型版本。
   * 口径尚未对齐成可运算结构时保留原话并标 pendingRule，不用显示文案代替真实执行链。 */
  function coreModelFor(mt, m) {
    var blank = g.MetricContract ? g.MetricContract.blank() : { schema: 1, id: '', name: '', request: '', description: '', formulaText: '', pendingRule: false, output: '', nodes: [] };
    if (!mt || !g.MetricContract) return blank;
    /* 已保存的完整计算图（含节点、范围、绑定与字段引用）原样读取：刷新、续谈、模型引用与试算按同一版本，
     * 不再每次从可能过期的 spec 重建，避免旧口径覆盖新定义。 */
    if (mt.core && mt.core.model && Array.isArray(mt.core.model.nodes)) return g.MetricContract.copy(mt.core.model);
    var sp = mt.spec || {};
    var base = { schema: 1, id: mt.id, name: mt.name || mt.id, request: mt.nl || '', description: mt.desc || '',
      formulaText: specFormulaText(sp), pendingRule: false, output: 'r', nodes: [] };
    /* 只映射「确实能变成运算」的口径：金额类（数量 × 单价 / 金额字段）可对齐；比率与均值取决于
     * 窗口与逐行达标判定，属于口径层，未对齐前如实标 pendingRule，不猜算法。 */
    if (sp.kind === 'amount' && sp.object && (sp.amountField || sp.qtyField)) {
      var qty = sp.qtyField || sp.amountField, price = sp.priceField || '';
      base.nodes = [{ id: 'a', kind: 'field', name: qty, objectId: sp.object, attrId: qty, type: 'number' }];
      /* 有单价时先按行相乘再汇总（同一行的数量 × 单价），否则直接汇总该字段 */
      if (price) base.nodes.push({ id: 'b', kind: 'field', name: price, objectId: sp.object, attrId: price, type: 'number' },
        { id: 'm', kind: 'op', op: 'multiply', name: qty + ' × ' + price, inputs: [{ node: 'a', role: 'left' }, { node: 'b', role: 'right' }] },
        { id: 'r', kind: 'op', op: 'sum', name: mt.name || '汇总', inputs: [{ node: 'm', role: 'value' }] });
      else base.nodes.push({ id: 'r', kind: 'op', op: 'sum', name: mt.name || '汇总', inputs: [{ node: 'a', role: 'value' }] });
      /* 口径里的条件与分组按作用节点登记；已采用的关系落到输出节点（只有实际采用的绑定才进入追溯） */
      var other = (sp.link || {}).other || '';
      var flt = []
        .concat((sp.filters || []).map(function (f) { return { objectId: sp.object, attrId: f.field, op: f.op, value: f.value }; }))
        .concat((sp.otherFilters || []).map(function (f) { return { objectId: other, attrId: f.field, op: f.op, value: f.value }; }))
        .filter(function (f) { return f.objectId && f.attrId; });
      var ad = m ? adoptedRelation(m, mt) : null;
      base.nodes.forEach(function (n) {
        if (n.kind !== 'op') return;
        n.scope = n.scope || {};
        if (flt.length) n.scope.filters = flt;
        if (sp.groupBy) { n.scope.groupBy = [{ objectId: sp.object, attrId: sp.groupBy }]; n.scope.groupSide = sp.groupSide || 'this'; }
        /* 已选关系是「结果如何落到模型」的绑定：只挂在结果节点上，避免同一绑定重复成线 */
        if (ad && ad.relId && n.id === base.output) n.scope.relationId = ad.relId;
        if (sp.timeField && (sp.from || sp.to)) n.scope.window = { objectId: sp.object, attrId: sp.timeField, from: sp.from || '', to: sp.to || '', label: (sp.from || '') + ' ~ ' + (sp.to || '') };
      });
      return base;
    }
    base.pendingRule = true;
    base.description = '该口径尚未对齐成可运算结构（窗口 / 条件 / 达标判定由口径层给出）：' + specFormulaText(sp);
    return base;
  }
  /* 用已发布来源版本装配某个计算图所需的数据（属性 code → 值） */
  function buildData(model, pins) {
    var out = {}, objs = {};
    ((model && model.nodes) || []).forEach(function (n) { if (n.kind === 'field' && n.objectId) objs[n.objectId] = 1; });
    Object.keys(objs).forEach(function (code) {
      var os = DP.objState(code), inst = DP.inst(code, { source: 'formal', ver: pins || {} });
      if (inst.err || !inst.rows) { return; }
      var ix = idxOf(inst);
      out[code] = inst.rows.map(function (r) {
        var o = {};
        (os.attrs || []).forEach(function (a) { var m2 = (os.map || {})[a.code] || {}; if (m2.field && ix[m2.field] !== undefined) o[a.code] = r[ix[m2.field]]; });
        return o;
      });
    });
    return out;
  }
  /* 指标取值：新定义走计算图（+已发布来源），旧口径走原算法，两条路径共用同一份已发布来源 */
  function metricValueOf(ref, pins) {
    if (ref && ref.core && ref.core.model && g.MetricCore && g.MetricContract) {
      var rr = g.MetricCore.run(g.MetricContract.copy(ref.core.model), buildData(ref.core.model, pins));
      return (rr && rr.value !== null && rr.value !== undefined) ? rr.value : null;
    }
    var r = calcMetric(ref, { source: 'formal', ver: pins });
    return (r && !r.err && r.value !== null && r.value !== undefined) ? r.value : null;
  }
  function coreDataFor(mt, m, coreOverride) {
    var model = coreOverride || coreModelFor(mt, m);
    var pins = m ? formalPin(m).pins : {};
    var out = buildData(model, pins);
    var bag = {};
    ((m || {}).metricIds || []).forEach(function (id) {
      var ref = metricById(id);
      if (!ref || ref.id === (mt || {}).id) return;
      var v = metricValueOf(ref, pins);
      if (v !== null && v !== undefined) bag[ref.id + '@v' + (ref.specRev || 0)] = v;
    });
    out.__metrics = bag;
    return out;
  }
  /* 指标结果：新定义（已保存计算图）按图实跑；旧口径走原算法。两者共用同一份已发布来源。 */
  function metricResultOf(x, pins) {
    if (x && x.core && x.core.model && g.MetricCore && g.MetricContract) {
      var model = x.core.model;
      var rr = g.MetricCore.run(g.MetricContract.copy(model), buildData(model, pins));
      var srcs = [], seen = {};
      (model.nodes || []).forEach(function (n) {
        if (n.kind !== 'field' || !n.objectId || seen[n.objectId]) return;
        seen[n.objectId] = 1;
        var os = DP.objState(n.objectId);
        srcs.push({ object: n.objectId, src: os.src || '', ver: (pins || {})[os.src] || (DP.rowsMeta(os.src) || {}).ver || '' });
      });
      if (rr && rr.value !== null && rr.value !== undefined) return { value: rr.value, unit: rr.unit || '', format: rr.format || '', sources: srcs };
      return { value: null, reason: (rr && rr.reason) || '不具备计算条件', sources: srcs };
    }
    return calcMetric(x, { source: 'formal', ver: pins || {} });
  }
  /* 只读目录：对象（含发布版本与属性）、指标（含版本）、关系（含可选语义） */
  function metricCatalog(m) {
    if (!m || !g.MetricCore) return { objects: [], metrics: [], relations: [] };
    var fr = formalPin(m);
    var objects = (m.members || []).map(function (code) {
      var os = DP.objState(code), d = DP.DEF[code] || {}, meta = DP.rowsMeta(os.src) || {};
      return { id: code, name: d.name || code, version: meta.published ? meta.ver : '', published: !!meta.published,
        attrs: (os.attrs || []).filter(function (a) { return a.status !== '停用'; }).map(function (a) { return { id: a.code, name: a.label || a.code, type: a.type || '' }; }) };
    });
    var metrics = (m.metricIds || []).map(function (id) {
      var mt = metricById(id);
      return mt ? { id: mt.id, name: mt.name, version: 'v' + (mt.specRev || 0), status: mt.status || '' } : { id: id, name: id, version: '', missing: true };
    });
    return { objects: objects, metrics: metrics, relations: g.MetricCore.catalogRelations(m.relations, m.id) };
  }
  /* 由计算图派生面向用户的可读公式（只读展示，不参与计算） */
  function readableCore(model) {
    if (!model || !Array.isArray(model.nodes) || !model.nodes.length) return '';
    var byId = {}; model.nodes.forEach(function (n) { byId[n.id] = n; });
    var AGG = { sum: 'Σ', avg: '平均', count: '计数', distinctCount: '去重计数', min: '最小', max: '最大' };
    var BIN = { divide: ' ÷ ', multiply: ' × ', subtract: ' − ', add: ' + ' };
    function label(n) { if (!n) return '？（缺节点）'; return n.name || n.attrId || n.metricId || (n.op || '运算'); }
    function expr(id, depth) {
      var n = byId[id]; if (!n || depth > 8) return label(n);
      if (n.kind !== 'op' || !(n.inputs || []).length) return label(n);
      if (BIN[n.op]) return expr(n.inputs[0].node, depth + 1) + BIN[n.op] + expr((n.inputs[1] || {}).node, depth + 1);
      return (AGG[n.op] || n.op || '运算') + '(' + expr(n.inputs[0].node, depth + 1) + ')';
    }
    return expr(model.output, 0);
  }
  /* 会话的只读评估：缺口 / 问题 / 可读公式 / 试算（试算按真实发布数据执行已保存计算图） */
  /* ---------------- 期间（时间窗口）与轮次快照 ---------------- */
  /* 日期字段候选：该业务对象「启用且类型为日期」的属性；不猜、不改对象结构 */
  function timeFieldsOf(code) {
    try {
      var os = DP.objState(code);
      return (os.attrs || []).filter(function (a) { return a && a.status !== '停用' && a.type === '日期'; })
        .map(function (a) { return { id: a.code, name: a.label || a.code }; });
    } catch (e) { return []; }
  }
  /* 只有「唯一日期可用」才允许自动采用；多候选必须由用户明确指定（不按列序静默猜） */
  function timeFieldOf(code) { var l = timeFieldsOf(code); return l.length === 1 ? l[0].id : ''; }
  /* 供共建组件按需给出「期间按来源用哪个日期字段」的选择 */
  function winCandidatesOf(model) {
    var out = {}, objs = {};
    ((model && model.nodes) || []).forEach(function (n) { if (n.kind === 'field' && n.objectId) objs[n.objectId] = 1; });
    Object.keys(objs).forEach(function (code) { var l = timeFieldsOf(code); if (l.length) out[code] = l; });
    return out;
  }
  function pad2(n) { return ('0' + n).slice(-2); }
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  /* 期间标签 → 实际上下界：按「今天」解析，绝不用样本最新日期替代当前月份 */
  function resolvePeriod(label, base) {
    var t = String(label || '').trim();
    if (!t || t === '不限时间') return null;
    var d = base ? new Date(base) : new Date();
    var y = d.getFullYear(), m = d.getMonth();
    if (t === '本月') return { from: ymd(new Date(y, m, 1)), to: ymd(new Date(y, m + 1, 0)) };
    if (t === '上月') return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) };
    if (t === '本季度') { var q = Math.floor(m / 3); return { from: ymd(new Date(y, q * 3, 1)), to: ymd(new Date(y, q * 3 + 3, 0)) }; }
    if (t === '本年') return { from: y + '-01-01', to: y + '-12-31' };
    var mm = /^最近\s*(\d+)\s*天$/.exec(t);
    if (mm) { var n = Math.max(1, Number(mm[1])); return { from: ymd(new Date(y, m, d.getDate() - (n - 1))), to: ymd(new Date(y, m, d.getDate())) }; }
    var rr = /^(\d{4}-\d{2}-\d{2})\s*[~～]\s*(\d{4}-\d{2}-\d{2})$/.exec(t);
    if (rr) return { from: rr[1], to: rr[2] };
    return { unresolved: true, label: t };
  }
  function firstWindow(model) {
    var out = null, fld = null;
    ((model && model.nodes) || []).forEach(function (n) {
      var w = n.scope && n.scope.window;
      if (!w || !(w.label || w.from || w.to)) return;
      if (n.kind === 'field') { if (!fld) fld = w; }
      else if (!out) out = w;
    });
    return out || fld;
  }
  /* 把期间落到各来源自己的时间字段上；缺时间依据时保留缺口（可保存，但不给全量数字、不许当有效结果发布） */
  function resolveWindows(model) {
    var nodes = (model && model.nodes) || [];
    /* 窗口只保留在组件写入的那个节点上（运算节点优先），其余节点上的旧窗口一律清掉，避免换期后残留 */
    var owner = null, ownerFld = null;
    nodes.forEach(function (n) {
      var w = n.scope && n.scope.window;
      if (!w || !(w.label || w.from || w.to)) return;
      if (n.kind === 'field') { if (!ownerFld) ownerFld = n; } else if (!owner) owner = n;
    });
    owner = owner || ownerFld;
    var keep = owner ? owner.scope.window : null;
    var chosenIn = (keep && keep.chosen) ? keep.chosen : {};
    nodes.forEach(function (n) { if (n.scope) delete n.scope.window; });
    if (!keep) return { applied: false, missing: [], label: '不限时间' };
    var label = String(keep.label || '').trim();
    var rg = resolvePeriod(label);
    if (!rg) return { applied: false, missing: [], label: '不限时间' };
    if (rg.unresolved) return { applied: false, missing: [], label: label, badLabel: true };
    var objs = {}, missing = [], ambiguous = [], invalid = [], byObject = {};
    nodes.forEach(function (n) { if (n.kind === 'field' && n.objectId) objs[n.objectId] = 1; });
    var codes = Object.keys(objs);
    if (!codes.length) return { applied: false, missing: [], label: label };
    codes.forEach(function (code) {
      var fl = timeFieldsOf(code), pick = chosenIn[code] || '';
      var okPick = pick && fl.some(function (x) { return x.id === pick; });
      if (okPick) { byObject[code] = pick; return; }                 /* 明确绑定有效 */
      if (pick) { invalid.push(code); return; }                      /* 已选失效：不静默换绑 */
      if (fl.length === 1) { byObject[code] = fl[0].id; return; }    /* 唯一日期可用 → 自动采用 */
      if (!fl.length) { missing.push(code); return; }                /* 无日期 → 沿用现有缺口 */
      ambiguous.push(code);                                          /* 多候选且未指定 → 待指定 */
    });
    var unresolvedObjs = missing.concat(ambiguous, invalid);
    var primary = codes[0];
    owner.scope = owner.scope || {};
    owner.scope.window = { objectId: primary, attrId: byObject[primary] || '', from: rg.from, to: rg.to, label: label,
      byObject: byObject, chosen: JSON.parse(JSON.stringify(chosenIn)), missing: missing.slice(), ambiguous: ambiguous.slice(),
      invalid: invalid.slice(), unresolvedObjs: unresolvedObjs, unresolved: unresolvedObjs.length > 0 };
    return { applied: true, missing: missing, ambiguous: ambiguous, invalid: invalid, label: label, from: rg.from, to: rg.to, fields: Object.keys(byObject) };
  }
  function windowSuffix(w) {
    if (!w || !w.label || w.label === '不限时间') return '';
    if (w.unresolved) return ' · 期间「' + w.label + '」缺少时间依据（不给全量数字，也不能作为有效结果发布）';
    return ' · 期间「' + w.label + '」' + (w.from && w.to ? (' ' + w.from + ' ~ ' + w.to) : '');
  }
  /* 期间缺口的可读原因：无日期 / 多候选未指定 / 已选失效，三者分开说明 */
  function winGapWhy(win) {
    if (!win) return '未绑定可用时间字段';
    if ((win.invalid || []).length) return win.invalid.join('、') + ' 之前指定的日期字段已不可用（可能被停用或删除）：请重新指定，不会自动换绑';
    if ((win.ambiguous || []).length) return win.ambiguous.join('、') + ' 有多个日期字段，尚未指定期间用哪一个';
    return ((win.missing || []).join('、') || '未绑定可用时间字段') + ' 没有可用的日期字段';
  }
  /* 轮次快照：按轮次保留当时定义与结果（历史只读回看用） */
  function sigOf(model) {
    if (!model) return '';
    var nodes = ((model.nodes) || []).map(function (n) {
      var ww = n.scope && n.scope.window;
      var w = ww ? { objectId: ww.objectId || '', attrId: ww.attrId || '', label: ww.label || '',
        by: Object.keys(ww.byObject || {}).sort().map(function (k) { return k + '=' + ww.byObject[k]; }).join('.'),
        ch: Object.keys(ww.chosen || {}).sort().map(function (k) { return k + '=' + ww.chosen[k]; }).join('.') } : null;
      return [n.id, n.kind, n.name || '', n.op || '', n.objectId || '', n.attrId || '', n.metricId || '', n.version || '',
        ((n.inputs) || []).map(function (i) { return (i.node || '') + '/' + (i.role || ''); }).join(','),
        JSON.stringify(n.scope && n.scope.filters ? n.scope.filters : []), JSON.stringify(w)].join('|');
    });
    return JSON.stringify({ o: model.output || '', f: model.formulaText || '', p: !!model.pendingRule, n: nodes });
  }
  function sameModel(a, b) { return sigOf(a) === sigOf(b); }
  function tipRound(st) { var r = (st && st.rounds) || []; return r.length ? r[r.length - 1] : null; }
  function tipId(st) { var t = tipRound(st); return t ? t.id : ''; }
  function roundOf(st, id) { return ((st && st.rounds) || []).filter(function (x) { return x.id === id; })[0] || null; }
  /* 把「本轮当时的定义与结果」挂到当前轮次上；只挂最新轮，回看 / 续谈旧轮不覆盖其快照 */
  function attachRound(st, m, mt) {
    var list = st.rounds || [];
    var id = st.activeRoundId;
    if (!id || !list.length) return;
    var last = list[list.length - 1];
    if (!last || last.id !== id || last.model) return;
    var tv = trialForCore(mt, m, st.model);
    last.model = g.MetricContract.copy(st.model);
    last.at = now();
    last.trial = (tv && tv.value !== null && tv.value !== undefined)
      ? { value: tv.value, unit: tv.unit || '', format: tv.format || '' }
      : { value: null, reason: (tv && tv.reason) || '不具备计算条件' };
  }
  function fillSessionView(st, m, mt) {
    var core = st.model || (g.MetricContract ? g.MetricContract.blank() : { nodes: [] });
    var ins = g.MetricCore ? g.MetricCore.inspect(core) : { needs: [], errors: [] };
    var issues = [];
    (ins.errors || []).forEach(function (e) { issues.push({ node: '', code: (e && e.code) || 'ERROR', message: (e && e.message) || String(e), level: 'invalid' }); });
    (ins.needs || []).forEach(function (n) { issues.push({ node: (n && n.node) || '', code: 'MISSING', message: '缺：' + ((n && (n.name || n.node)) || '字段'), level: 'missing' }); });
    if (core && core.pendingRule) issues.push({ node: core.output || '', code: 'PENDING_RULE', message: core.description || '业务原话尚未对齐成可执行运算', level: 'ambiguous' });
    /* 期间缺口：选了期间但缺少时间依据 → 明确缺口，不给全量数字，也不能当作有效结果发布 */
    var win = firstWindow(core);
    st.winInfo = win ? { label: win.label || '', from: win.from || '', to: win.to || '', unresolved: !!win.unresolved,
      missing: (win.missing || []).slice(), ambiguous: (win.ambiguous || []).slice(), invalid: (win.invalid || []).slice(),
      byObject: win.byObject || {}, chosen: win.chosen || {} } : null;
    var gap = !!(win && win.unresolved);
    var gapWhy = '';
    if (gap) {
      gapWhy = winGapWhy(win);
      issues.push({ node: core.output || '', code: 'WINDOW_NO_TIME_FIELD', level: 'missing',
        message: '已选期间「' + (win.label || '') + '」但缺少时间依据：' + gapWhy + '；当前不给全量数字，也不能作为有效结果发布' });
    }
    st.review = { summary: (mt && mt.status) || '', formula: readableCore(core) + windowSuffix(st.winInfo), issues: issues };
    st.trial = null;
    if (gap) {
      st.trial = { value: null, reason: '已选期间「' + (win.label || '') + '」但缺少时间依据：' + gapWhy + '（不给全量数字，也不能作为有效结果发布）', unit: '', format: '' };
      return st;
    }
    /* 历史只读回看：用该轮当时冻结的结果，不用当前值冒充 */
    if (st.readOnly && st.viewRound && st.roundTrial) {
      var rt = st.roundTrial;
      st.trial = (rt.value === null || rt.value === undefined)
        ? { value: null, reason: rt.reason || '该轮当时不具备计算条件', unit: '', format: '' }
        : { value: rt.value, reason: '', unit: rt.unit || '', format: rt.format || '' };
      return st;
    }
    if (mt && !core.pendingRule && !(ins.errors || []).length && !(ins.needs || []).length) {
      var tv = trialForCore(mt, m, core);
      if (tv && tv.value !== null && tv.value !== undefined) st.trial = { value: tv.value, reason: '', unit: tv.unit || '', format: tv.format || '' };
      else if (tv && tv.reason) st.trial = { value: null, reason: tv.reason, unit: '', format: '' };
    }
    return st;
  }
  function trialForCore(mt, m, core) {
    if (!g.MetricCore) return { value: null, reason: '指标核心未加载' };
    try { return g.MetricCore.run(g.MetricContract ? g.MetricContract.copy(core) : core, coreDataFor(mt, m, core)); }
    catch (e) { return { value: null, reason: '试算失败：' + ((e && e.message) || e) }; }
  }
  function metricSnapshot(m, metricId) {
    if (!g.MetricCore) return null;
    var mt = metricId ? metricById(metricId) : null;
    var snap = g.MetricCore.snapshot(fillSessionView({ model: coreModelFor(mt, m), rounds: ((m || {}).metricRounds || []), activeRoundId: (m || {}).metricRoundActive || null,
      effectiveVersion: (mt && mt.core && mt.core.model) ? { model: g.MetricContract.copy(mt.core.model), version: 'v' + (mt.specRev || 0) } : ((m && m.version) || null),
      catalog: m ? metricCatalog(m) : globalCatalog() }, m, mt));
    snap.modelId = m ? m.id : ''; snap.metricId = mt ? mt.id : '';
    snap.winCandidates = winCandidatesOf(snap.model);
    return snap;
  }
  /* 指标页（无模型上下文）用的全量目录：全局业务对象 + 指标库 + 所有模型的业务关系（带 modelId） */
  function globalCatalog() {
    /* DP.defs() 返回的是对象编码数组；这里按编码取定义与属性，避免把编码当对象用导致目录为空 */
    var objects = DP.defs().map(function (code) {
      var d = DP.def(code) || {}, os = DP.objState(code), meta = DP.rowsMeta(os.src) || {};
      return { id: code, name: d.name || code, version: meta.published ? meta.ver : '', published: !!meta.published,
        attrs: (os.attrs || []).filter(function (a) { return a.status !== '停用'; }).map(function (a) { return { id: a.code, name: a.label || a.code, type: a.type || '' }; }) };
    });
    var metrics = ensureMetrics().map(function (mt) { return { id: mt.id, name: mt.name, version: 'v' + (mt.specRev || 0), status: mt.status || '' }; });
    var relations = [];
    Object.keys(biz().models || {}).forEach(function (mid) {
      var mm = biz().models[mid] || {};
      relations = relations.concat(g.MetricCore ? g.MetricCore.catalogRelations(mm.relations, mid) : []);
    });
    return { objects: objects, metrics: metrics, relations: relations };
  }
  /* 唯一会话：actions.send 由本宿主执行；写操作走 commit（失败回滚），只读动作不改状态。 */
  /* 指标的生效计算图与轮次：保存后冻结；旧口径指标无此结构时按 spec 派生 */
  function coreStateOf(mt, m) {
    var core = (mt && mt.core) || null;
    return {
      model: coreModelFor(mt, m),
      rounds: (core && Array.isArray(core.rounds)) ? g.MetricContract.copy(core.rounds) : (((m || {}).metricRounds) || []).slice(),
      activeRoundId: (core && core.activeRoundId) || ((m || {}).metricRoundActive) || null,
      /* 生效版用「已保存模型的签名」表示：与当前模型一致＝已生效；草稿不同＝待确认 */
      effectiveVersion: core ? { model: g.MetricContract.copy(core.model), version: 'v' + ((mt && mt.specRev) || 0) } : ((m && m.version) || null)
    };
  }
  function metricSession(m, metricId) {
    if (!g.MetricCore) return null;
    ST.metricSessions = ST.metricSessions || {};
    var key = (m ? m.id : 'global') + '#' + (metricId || '');
    var mt = metricId ? metricById(metricId) : null;
    var st = ST.metricSessions[key];
    if (!st) {
      var eff = coreStateOf(mt, m);
      st = { model: eff.model, revision: m ? memberSig(m) : ('MET-' + (metricId || '')),
        rounds: eff.rounds || [], activeRoundId: eff.activeRoundId || null, effectiveVersion: eff.effectiveVersion || null,
        readOnly: false, trial: null, catalog: null, review: null };
      ST.metricSessions[key] = st;
    }
    st.catalog = m ? metricCatalog(m) : globalCatalog();
    st.revision = m ? memberSig(m) : ('MET-' + (metricId || ''));
    fillSessionView(st, m, mt);
    return {
      snapshot: function () { var s = g.MetricCore.snapshot(st); s.winCandidates = winCandidatesOf(st.model); return s; },
      send: function (action) {
        action = action || {};
        var type = action.type;
        /* 历史只读回看：按轮次取当时定义与结果，不用当前值冒充 */
        if (type === 'history' && action.roundId) {
          var rr = roundOf(st, action.roundId);
          if (!rr) return Promise.resolve({ ok: false, message: '该轮次不存在：' + action.roundId });
          if (!rr.model) return Promise.resolve({ ok: false, message: '这一轮没有留下当时定义，无法按原值回看（不用当前值冒充）' });
          st.viewRound = rr.id; st.activeRoundId = rr.id;
          st.model = g.MetricContract.copy(rr.model);
          st.readOnly = (rr.id !== tipId(st));
          st.roundTrial = rr.trial || null;
          fillSessionView(st, m, mt);
          return Promise.resolve({ ok: true, message: '历史轮次 ' + rr.id + '（只读，按当时定义与结果）', snapshot: g.MetricCore.snapshot(st) });
        }
        if (type === 'current') {
          var tip = tipRound(st);
          if (tip && tip.model) st.model = g.MetricContract.copy(tip.model);
          if (tip) st.activeRoundId = tip.id;
          st.viewRound = ''; st.roundTrial = null; st.readOnly = false;
          fillSessionView(st, m, mt);
          return Promise.resolve({ ok: true, message: '已回到当前轮', snapshot: g.MetricCore.snapshot(st) });
        }
        if (type === 'resume') {
          var rr2 = action.roundId ? roundOf(st, action.roundId) : null;
          if (rr2 && rr2.model) {
            st.model = g.MetricContract.copy(rr2.model);
            st.activeRoundId = rr2.id;
            st.viewRound = ''; st.roundTrial = null; st.readOnly = false;
            fillSessionView(st, m, mt);
            return Promise.resolve({ ok: true, message: '已从 ' + rr2.id + ' 继续（保留该轮路径与生效版）', snapshot: g.MetricCore.snapshot(st) });
          }
        }
        /* 原样再应用：与当前定义一致时不追加空轮、不改状态 */
        if (type === 'apply' && st.model && action.model && sameModel(action.model, st.model)) {
          return Promise.resolve({ ok: true, message: '与当前定义一致：未新增轮次', snapshot: g.MetricCore.snapshot(st) });
        }
        var r = g.MetricCore.reduce(st, action);
        if (!r.ok) return Promise.resolve({ ok: false, message: r.message });
        if (type === 'cancel') {
          /* 放弃草稿：回到生效版本（不写盘、不进历史） */
          var eff = coreStateOf(mt, m);
          st.model = eff.model; st.rounds = eff.rounds || []; st.activeRoundId = eff.activeRoundId || null;
          st.effectiveVersion = eff.effectiveVersion || null; st.trial = null;
          fillSessionView(st, m, mt);
          return Promise.resolve({ ok: true, message: r.message, snapshot: g.MetricCore.snapshot(st) });
        }
        if (type === 'apply' || type === 'save') {
          /* 应用只改草稿；保存才转生效。完整定义经 commit 落盘，失败整体回滚且不报成功。 */
          var w = commit(function () { return persistCore(mt, st, type, (action || {}).summary, m); });
          if (w && w.err) return Promise.resolve({ ok: false, message: w.err });
          fillSessionView(st, m, mt);
          if (w && w.noChange) {
            if (type === 'save') st.effectiveVersion = { model: g.MetricContract.copy(mt.core.model), version: 'v' + ((mt && mt.specRev) || 0) };
            return Promise.resolve({ ok: true, message: type === 'save'
              ? '与生效版一致：保持原版本与确认状态不变（未增版、未撤销确认）'
              : '与当前定义一致：未新增轮次', snapshot: g.MetricCore.snapshot(st) });
          }
          if (type === 'save') {
            st.effectiveVersion = { model: g.MetricContract.copy(mt.core.model), version: 'v' + ((mt && mt.specRev) || 0) };
            fillSessionView(st, m, mt);
            return Promise.resolve({ ok: true, message: '已保存（生效版 v' + ((mt && mt.specRev) || 0) + '）', snapshot: g.MetricCore.snapshot(st) });
          }
        }
        fillSessionView(st, m, mt);
        return Promise.resolve({ ok: true, message: r.message, snapshot: g.MetricCore.snapshot(st) });
      }
    };
  }
  /* 应用只改草稿；保存才转生效并冻结为同一版本；完整定义（节点 / 范围 / 绑定 / 字段引用 / 轮次）一并保留。
   * 不再把新定义反推成旧 spec，避免旧口径覆盖新定义。 */
  function persistCore(mt, st, type, summary, m) {
    if (!mt) return { err: '指标不存在：无法保存口径（未产生任何记录）' };
    if (!g.MetricContract) return { err: '指标核心未加载：无法保存口径（未产生任何记录）' };
    var model = g.MetricContract.copy(st.model);
    /* 期间：先把标签解析成实际上下界并落到各来源的时间字段；缺时间依据则保留缺口 */
    var win = resolveWindows(model);
    st.win = win;
    st.model = model;
    attachRound(st, m, mt);
    var rounds = (st.rounds || []).map(function (r) { return g.MetricContract.copy(r); });
    if (type === 'apply') {
      mt.coreDraft = { model: model, rounds: rounds, activeRoundId: st.activeRoundId || null, at: now() };
      return { ok: true };
    }
    var at = now();
    /* 无实质变更：保持原版本与确认状态，不增版、不追加空轮 */
    var unchanged = !!(mt.core && mt.core.model && sameModel(model, mt.core.model));
    mt.core = { model: model, rounds: rounds, activeRoundId: st.activeRoundId || null, at: unchanged ? (mt.core.at || at) : at };
    mt.coreDraft = null;
    if (unchanged) return { ok: true, noChange: true };
    mt.specRev = (mt.specRev || 0) + 1;
    mt.status = '待确认'; mt.at = ''; mt.lastSample = null;
    DS.audit('修订指标口径', mt.id + ' ' + mt.name, '', String(summary || '共建区保存'));
    return { ok: true };
  }
  /* ---------------- 指标共建区与画布（B、C 组件；同一会话） ---------------- */
  function coChipsHtml() {
    var mt = ST.co.met ? metricById(ST.co.met) : null;
    var mm = ST.co.model ? modelById(ST.co.model) : null;
    return '<span class="bz-chip blue">' + esc(mt ? mt.name : '新指标（未保存）') + '</span>' +
      (mm ? '<span class="bz-chip">模型 ' + esc(mm.id) + '</span>' : '') +
      '<span class="bz-chip">口径 v' + (mt ? (mt.specRev || 0) : 0) + '</span>' +
      (mt && (mt.core || mt.spec) && specConfirmReady(mt).ok ? '<span class="bz-chip ok">口径可执行</span>' : '<span class="bz-chip warn">口径待补</span>');
  }
  function coHostHtml() { return '<div id="bmCoHost" data-mc-host style="min-height:420px"></div>'; }
  function coOpen(metId, view, modelId) {
    ST.co.met = metId || ''; ST.co.view = view || 'cobuild';
    if (modelId !== undefined) ST.co.model = modelId || '';
    destroyCo();
    U.paintView();
  }
  /* 只有在真正切换组件 / 换宿主时才销毁；同一视图同一宿主优先就地 update，
   * 避免组件被反复销毁重建（异步回调不再落到已销毁实例上）。 */
  function destroyCo() {
    if (ST.co.inst && ST.co.inst.destroy) { try { ST.co.inst.destroy(); } catch (e) { } }
    ST.co.inst = null; ST.co.instView = ''; ST.co.instSlot = null;
  }
  function refreshCoPanels() {
    var chips = document.getElementById('bmCoChips'); if (chips) chips.innerHTML = coChipsHtml();
    var cards = document.getElementById('bmMetricCards'); if (cards) cards.innerHTML = ensureMetrics().map(function (x) { return metricCard(x); }).join('');
    var stats = document.getElementById('bmMetricStats'); if (stats) stats.innerHTML = metricStatsHtml();
    var tools = document.getElementById('bmMetricTools'); if (tools) tools.innerHTML = metricToolsHtml();
  }
  function mountCo(host) {
    var slot = host.querySelector('#bmCoHost');
    if (!slot) return;
    var comp = ST.co.view === 'canvas' ? g.MetricCanvas : g.MetricCoBuild;
    if (!comp || !comp.mount) {
      destroyCo();
      slot.innerHTML = '<div class="bz-empty">指标组件未加载（' + esc(ST.co.view) + '）：请确认 assets/metric-cobuild.js 与 assets/metric-canvas.js 已按顺序引入。</div>';
      return;
    }
    var m = ST.co.model ? modelById(ST.co.model) : null;
    var session = metricSession(m, ST.co.met);
    if (!session) { slot.innerHTML = '<div class="bz-empty">指标核心未加载（assets/metric-core.js）</div>'; return; }
    var snap = session.snapshot();
    /* 同一视图 + 同一宿主：就地更新，不销毁重建 */
    if (ST.co.inst && ST.co.instView === ST.co.view && ST.co.instSlot === slot && ST.co.inst.update) {
      try { ST.co.inst.update(snap); } catch (e) { console.error('[指标共建区] 就地更新失败', e); }
      return;
    }
    destroyCo();
    try {
      ST.co.inst = comp.mount(slot, snap, {
        send: function (action) {
          var wantView = (action && action.type === 'view') ? (action.target === 'canvas' ? 'canvas' : 'cobuild') : null;
          return session.send(action).then(function (r) {
            if (r && r.ok && r.snapshot) ST.co.snap = r.snapshot;
            if (r && r.ok) {
              /* 真实切换视图才重绘（重挂载组件）；其余动作就地更新，不销毁 */
              if (wantView && wantView !== ST.co.view) { ST.co.view = wantView; U.paintView(); return r; }
              if (ST.co.inst && ST.co.inst.update && r.snapshot) { try { ST.co.inst.update(r.snapshot); } catch (e) { } }
              refreshCoPanels();
            }
            return r;
          });
        },
        toast: function (t) { U.toast(t); }
      });
      ST.co.instView = ST.co.view; ST.co.instSlot = slot;
    } catch (e) {
      ST.co.inst = null; ST.co.instView = ''; ST.co.instSlot = null;
      slot.innerHTML = '<div class="bz-empty">共建区加载失败：' + esc(String((e && e.message) || e)) + '（页面其余功能不受影响）</div>';
      console.error('[指标共建区] 挂载失败', e);
    }
  }

  g.BMV2 = { ensureModel: ensureModel, ensureMetrics: ensureMetrics, runChecks: runChecks, calcMetric: calcMetric,
    relCheck: relCheck, relDiagnosis: function (rel, opt) { var r = relCheck(rel, opt); return r.diagnosis || null; },
    modelRelationFor: modelRelationFor, relPairsFor: relPairsFor, snapshotRefs: snapshotRefsOf,
    snapshotOf: function (modelId, ver) { var m = modelById(modelId); return (m && (m.versions || {})[ver]) || null; },
    formalPin: formalPin, adoptedRelation: adoptedRelation, memberSig: memberSig, reqTri: reqTri, reqLabel: reqLabel,
    /* 关系语义（任务 22）与共同快照 / 会话（任务 21A） */
    semList: semList, semanticById: semById, semText: semText, semSig: semSig, semCategories: SEM_CATEGORIES, normalizeSemantic: normalizeSemantic,
    metricCatalog: metricCatalog, metricSnapshot: metricSnapshot, metricSession: metricSession,
    coreModelFor: coreModelFor, coreDataFor: coreDataFor,
    coreTrial: function (m, metricId) { return g.MetricCore ? g.MetricCore.run(coreModelFor(metricId ? metricById(metricId) : null, m), coreDataFor(metricId ? metricById(metricId) : null, m)) : { value: null, reason: '核心未加载' }; },
    publish: function (modelId) { var m = modelById(modelId); return m ? publishModel(m) : { err: '模型不存在' }; },
    anchorDate: anchorDate, contract: modelContract };
})(typeof window !== 'undefined' ? window : global);
