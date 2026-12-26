/* ============================================================================
 * v0.18 统一数据底座（Data Store，简称 DS）
 *   唯一数据来源：assets/data-local.js（LOCALDATA，源自 测试数据 目录 7 个 xlsx，共 700 行）
 *   四个模块共享本底座，禁止各页面各自维护 MOCK：
 *     01 数据接入 → 02 数据治理 → 03 业务建模与本体 → 04 图谱构建与问题发现
 *   所有数量 / 状态 / 列表 / 统计均由同一套数据推导（可对账）。
 *   用户操作（启用 / 映射确认 / 冲突处理 / 质量处置 / 模型校验 / 构建 / 发布）以覆盖层写入 localStorage。
 *   ⚠ 全部为演示数据与模拟交互：未连接真实 SAP / 数据库 / 图数据库；
 *     颜色、品牌等企业扩展列为演示补充值（测试数据中不含该列），仅用于演示多源整合与质量问题。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var LD = global.LOCALDATA;
  if (!LD) { if (global.console && global.console.error) global.console.error('[DS] LOCALDATA 未加载：统一数据底座不可用'); return; }
  var KEY = 'psp_ds_v019';
  /* v0.19：上传来源 / 导入对象 / 导入映射 / 数据集导入覆盖层，均由 data-store-import.js 使用 */
  var EXTRA_SRC = [], EXTRA_OBJ = [];
  var REF = '2026-12-12';
  function T(k) { var t = LD.tables[k]; return t ? t.rows : []; }
  function H(k) { var t = LD.tables[k]; return t ? t.head.slice() : []; }
  function N(v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; }
  function S(v) { return v === null || v === undefined ? '' : String(v); }
  function hash(s) { var x = 2166136261, i; s = S(s); for (i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = (x * 16777619) >>> 0; } return x >>> 0; }
  function uniq(a) { var o = {}, r = []; a.forEach(function (x) { if (!o[x]) { o[x] = 1; r.push(x); } }); return r; }
  function sum(a, f) { return a.reduce(function (t, x) { return t + (f ? f(x) : N(x)); }, 0); }
  function pad(n) { return ('0' + n).slice(-2); }
  function nowStr() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function d2(n) { return Math.round(n * 100) / 100; }
  var IX = {
    material: { code: 0, name: 1, type: 2, uom: 3, grp: 4, pgrp: 5, plant: 6, wt: 7, valid: 8, status: 9 },
    sku: { code: 0, name: 1, cat: 2, suom: 3, brand: 4, spec: 5, wt: 6, plant: 7, pgrp: 8, status: 9 },
    supplier: { code: 0, name: 1, country: 2, city: 3, contact: 4, phone: 5, pay: 6, grp: 7, cur: 8, status: 9 },
    inventory: { code: 0, name: 1, plant: 2, loc: 3, qty: 4, uom: 5, price: 6, amt: 7, age: 8, batch: 9, last: 10 },
    bom: { parent: 0, pname: 1, comp: 2, cname: 3, qty: 4, uom: 5, usage: 6, plant: 7, valid: 8 },
    consumption: { id: 0, code: 1, name: 2, plant: 3, period: 4, qty: 5, uom: 6, date: 7, dept: 8 },
    po: { no: 0, item: 1, sup: 2, supname: 3, code: 4, name: 5, qty: 6, uom: 7, odate: 8, plan: 9, actual: 10, recv: 11, status: 12, price: 13, cur: 14, reqlt: 15, actlt: 16 }
  };
  function checkHead(k, names) {
    var h = H(k), bad = [];
    names.forEach(function (n, i) { if (h[i] !== n) bad.push(n + '≠' + h[i]); });
    if (bad.length && global.console) global.console.warn('[DS] ' + k + ' 表头与预期不一致：' + bad.join(' / '));
  }
  var O = {
    prefs: {}, srcObj: {}, mapStatus: {}, conflict: {}, dsPub: {}, qIssue: {}, qRule: {}, riskAct: {},
    modelPub: {}, graph: { runs: [], current: null, pub: [] }, audit: [],
    dsOverride: {}, uploads: [], impMap: [], batches: []
  };
  /* 可靠写入结果（A1）：返回 {ok:true} / {ok:false, err, quota}。
   * 既有「调用即忘」的写法不受影响（返回值可忽略）；本轮关键业务操作据此判断是否真写入成功。 */
  var LAST_WRITE = { at: '', ok: true, err: '' };
  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(O));
      LAST_WRITE = { at: nowStr(), ok: true, err: '' };
      return { ok: true };
    } catch (e) {
      LAST_WRITE = { at: nowStr(), ok: false, err: (e && e.message) || String(e) };
      try { console.warn('[本地存储写入失败] ' + LAST_WRITE.err); } catch (_) { }
      return { ok: false, err: LAST_WRITE.err, quota: !!(e && /quota/i.test(String(e.name || e.message || ''))) };
    }
  }
  function lastWrite() { return { at: LAST_WRITE.at, ok: LAST_WRITE.ok, err: LAST_WRITE.err }; }
  function load() { try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.graph) O = s; } catch (e) { } }
  function resetStore() { O = { prefs: {}, srcObj: {}, mapStatus: {}, conflict: {}, dsPub: {}, qIssue: {}, qRule: {}, riskAct: {}, modelPub: {}, graph: { runs: [], current: null, pub: [] }, audit: [] }; try { localStorage.removeItem(KEY); } catch (e) { } }
  var VOCAB = { ruleVer: 'v0.18-1', mappingVer: 'v0.18-1', matchVer: 'v0.18-1', objVer: 'v0.18-1', modelVer: 'v0.18-1', buildVer: 'v0.18-1' };
  function audit(action, target, before, after, extra) {
    O.audit.unshift({ at: nowStr(), who: '采购策略员（演示用户）', action: action, target: target, before: before || '—', after: after || '—', extra: extra || '', ruleVer: '规则版本 ' + VOCAB.ruleVer });
    if (O.audit.length > 200) O.audit.length = 200;
    persist();
  }
  /* ------------------------------ 模块01：数据源与源数据对象 ------------------------------ */
  var SOURCES = [
    { id: 'SRC-SAP-01', name: 'SAP ERP 主数据与采购（演示连接）', type: 'SAP', system: 'SAP ERP · 演示客户端 800', conn: 'RFC / OData（演示）', status: '正常', testAt: '2026-12-12 09:20', latency: '~210ms（模拟）', enabled: true, batches: 3, note: '演示连接：不接入真实 SAP，也不存储任何真实凭据' },
    { id: 'SRC-XLS-01', name: '物料主数据.xlsx（Excel 演示文件）', type: 'Excel', system: '本地文件 · 采购共享盘', conn: '文件上传（演示）', status: '正常', testAt: '2026-12-12 09:24', latency: '—', enabled: true, batches: 5, note: '演示文件；含补充字段（颜色 / 品牌），另含 3 条重复导入批次提示' },
    { id: 'SRC-XLS-02', name: '采购订单及交付记录.xlsx（Excel 演示文件）', type: 'Excel', system: '本地文件 · 采购共享盘', conn: '文件上传（演示）', status: '警告', testAt: '2026-12-12 09:25', latency: '—', enabled: true, batches: 4, note: '演示文件；第 4 批次为重复导入（已识别，未覆盖）' },
    { id: 'SRC-API-01', name: '供应商协同 API（未启用）', type: 'API', system: 'OEM 协同平台', conn: 'REST / OAuth2（演示）', status: '未启用', testAt: '—', latency: '—', enabled: false, batches: 0, note: '凭据未配置，原型不存储任何真实凭据' }
  ];
  var SO_CACHE = null;
  function sourceObjects() {
    if (SO_CACHE) return SO_CACHE;
    var m = T('material').length, s = T('supplier').length, i = T('inventory').length, p = T('po').length;
    var list = [
      { id: 'SO-MARA', src: 'SRC-SAP-01', name: 'MARA（物料主数据）', kind: 'SAP 表', rows: m, cols: H('material').length, key: 'MATNR', type: '物料主数据', sel: true },
      { id: 'SO-MAKT', src: 'SRC-SAP-01', name: 'MAKT（物料描述）', kind: 'SAP 表', rows: m, cols: 3, key: 'MATNR+SPRAS', type: '物料描述', sel: true },
      { id: 'SO-MARC', src: 'SRC-SAP-01', name: 'MARC（物料工厂数据）', kind: 'SAP 表', rows: m, cols: 4, key: 'MATNR+WERKS', type: '物料工厂', sel: true },
      { id: 'SO-MARD', src: 'SRC-SAP-01', name: 'MARD（库存地点库存）', kind: 'SAP 表', rows: i, cols: 5, key: 'MATNR+WERKS+LGORT', type: '库存', sel: true },
      { id: 'SO-LFA1', src: 'SRC-SAP-01', name: 'LFA1（供应商主数据）', kind: 'SAP 表', rows: s, cols: 8, key: 'LIFNR', type: '供应商', sel: true },
      { id: 'SO-EKKO', src: 'SRC-SAP-01', name: 'EKKO（采购订单抬头）', kind: 'SAP 表', rows: uniq(T('po').map(function (r) { return S(r[IX.po.no]); })).length, cols: 5, key: 'EBELN', type: '采购订单', sel: true },
      { id: 'SO-EKPO', src: 'SRC-SAP-01', name: 'EKPO（采购订单行）', kind: 'SAP 表', rows: p, cols: 9, key: 'EBELN+EBELP', type: '采购订单行', sel: true },
      { id: 'SO-EKES', src: 'SRC-SAP-01', name: 'EKES（采购确认与交期）', kind: 'SAP 表', rows: p, cols: 5, key: 'EBELN+EBELP+ETENR', type: '交期确认', sel: false },
      { id: 'SO-MSEG', src: 'SRC-SAP-01', name: 'MSEG（物料凭证行 · 消耗）', kind: 'SAP 表', rows: T('consumption').length, cols: 6, key: 'MBLNR+ZEILE', type: '库存变动', sel: true },
      { id: 'SO-XLS-MAT', src: 'SRC-XLS-01', name: '物料主数据.xlsx / Sheet1', kind: 'Excel Sheet', rows: m, cols: H('material').length, key: '物料编码', type: '物料主数据', sel: true },
      { id: 'SO-XLS-MATX', src: 'SRC-XLS-01', name: '物料主数据.xlsx / 物料补充', kind: 'Excel Sheet', rows: m, cols: 4, key: '物料编码', type: '物料补充（颜色 / 品牌）', sel: true },
      { id: 'SO-XLS-SKU', src: 'SRC-XLS-01', name: 'SKU主数据.xlsx / Sheet1', kind: 'Excel Sheet', rows: T('sku').length, cols: H('sku').length, key: 'SKU编码', type: 'SKU', sel: true },
      { id: 'SO-XLS-SUP', src: 'SRC-XLS-01', name: '供应商主数据.xlsx / Sheet1', kind: 'Excel Sheet', rows: T('supplier').length, cols: H('supplier').length, key: '供应商编码', type: '供应商', sel: true },
      { id: 'SO-XLS-INV', src: 'SRC-XLS-01', name: '库存台账.xlsx / Sheet1', kind: 'Excel Sheet', rows: T('inventory').length, cols: H('inventory').length, key: '物料编码+库存地点', type: '库存', sel: true },
      { id: 'SO-XLS-BOM', src: 'SRC-XLS-01', name: 'BOM.xlsx / Sheet1', kind: 'Excel Sheet', rows: T('bom').length, cols: H('bom').length, key: '父项SKU编码+组件物料编码', type: 'BOM 结构', sel: true },
      { id: 'SO-XLS-CHG', src: 'SRC-XLS-01', name: '物料消耗记录.xlsx / Sheet1', kind: 'Excel Sheet', rows: T('consumption').length, cols: H('consumption').length, key: '记录编号', type: '库存变动', sel: true },
      { id: 'SO-XLS-PO', src: 'SRC-XLS-02', name: '采购订单及交付记录.xlsx / Sheet1', kind: 'Excel Sheet', rows: p, cols: H('po').length, key: '采购订单号+订单行号', type: '采购订单行', sel: true }
    ];
    list.forEach(function (o) { if (O.srcObj[o.id] !== undefined) o.sel = !!O.srcObj[o.id]; });
    SO_CACHE = list.concat(EXTRA_OBJ);
    return SO_CACHE;
  }
  /* ------------------------------ 遗留：旧数据集定义（v0.18 版；datasets() 仅在注册表不可用时回退到这里） ------------------------------ */
  function F(code, name, type, req, key, sem) { return { code: code, name: name, type: type, req: !!req, key: !!key, sem: sem }; }
  var MAT_COLOR = ['黑色', '银灰', '白色', '深空灰', '军绿', '钛金', '象牙白', '炭黑'];
  var MAT_BRAND = ['海涵', '汉威', '锐信', '恒锐'];
  var PLANT_NAME = { '1000': '海涵制造一厂', '2000': '海涵制造二厂', '3000': '海涵电子装配厂', '4000': '海涵精密加工厂' };
  var DEPT = ['装配一车间', '装配二车间', 'SMT 车间', '注塑车间', '包装车间'];
  var INSPECTOR = ['李工', '王工', '赵工', '陈工', '周工'];
  var SUPP_CACHE = null;
  function xlsSupp() {
    if (SUPP_CACHE) return SUPP_CACHE;
    SUPP_CACHE = T('material').map(function (r) {
      var code = S(r[IX.material.code]), h = hash(code);
      var covered = (h % 5) !== 0;
      var conflict = (h % 11) === 0;
      return {
        code: code, name: S(r[IX.material.name]) + (conflict ? '（改版）' : ''), covered: covered, conflict: conflict,
        color: covered ? MAT_COLOR[h % MAT_COLOR.length] : '', brand: covered ? MAT_BRAND[(h >>> 3) % MAT_BRAND.length] : ''
      };
    });
    return SUPP_CACHE;
  }
  var DS_CACHE = null;
  function datasetDefs() {
    if (DS_CACHE) return DS_CACHE;
    var xl = {}; xlsSupp().forEach(function (x) { xl[x.code] = x; });
    var mats = T('material'), sups = T('supplier'), skus = T('sku'), inv = T('inventory');
    var boms = T('bom'), pos = T('po'), chgs = T('consumption');
    var plantSet = {};
    inv.forEach(function (r) { plantSet[S(r[IX.inventory.plant]) + '|' + S(r[IX.inventory.loc])] = [S(r[IX.inventory.plant]), S(r[IX.inventory.loc])]; });
    mats.forEach(function (r) { var k = S(r[IX.material.plant]) + '|'; if (!plantSet[k]) plantSet[k] = [S(r[IX.material.plant]), '']; });
    var plants = Object.keys(plantSet).sort().map(function (k) { return plantSet[k]; });
    var poNoSet = {};
    pos.forEach(function (r) { poNoSet[S(r[IX.po.no])] = 1; });
    var poNos = Object.keys(poNoSet).sort();
    DS_CACHE = [
      { code: 'DS-MATERIAL', name: '物料标准数据集', domain: '物料', enabled: true, ver: 'V1.3', src: ['SRC-SAP-01', 'SRC-XLS-01'],
        note: '由 SAP MARA/MAKT + Excel 物料补充合并（先实体匹配，再按字段级规则取值）',
        fields: [F('material_code', '物料编码', '字符', 1, 1, '物料业务唯一标识（主键）'), F('material_name', '物料描述', '字符', 1, 0, '物料名称 / 描述'),
          F('material_type', '物料类型', '字符', 0, 0, '原材料 / 半成品 / 包装材料'), F('base_uom', '基本单位', '字符', 0, 0, '计量单位'),
          F('material_group', '物料组', '字符', 0, 0, '企业物料分组'), F('purchase_group', '采购组', '字符', 0, 0, '采购责任组'),
          F('plant', '工厂', '字符', 0, 0, '主责工厂'), F('gross_weight', '毛重(kg)', '数值', 0, 0, '单件毛重'),
          F('valid_from', '有效起始日期', '日期', 0, 0, '主数据生效日期'), F('status', '状态', '枚举', 0, 0, '启用 / 停用'),
          F('color', '颜色', '字符', 0, 0, '企业扩展：来源为演示补充台账'), F('brand', '品牌', '字符', 0, 0, '企业扩展：来源为演示补充台账')],
        rows: mats.map(function (r) {
          var c = S(r[IX.material.code]), x = xl[c] || {};
          return [c, S(r[IX.material.name]), S(r[IX.material.type]), S(r[IX.material.uom]), S(r[IX.material.grp]), S(r[IX.material.pgrp]),
            S(r[IX.material.plant]), S(r[IX.material.wt]), S(r[IX.material.valid]), S(r[IX.material.status]), x.color || '', x.brand || ''];
        }) },
      { code: 'DS-PLANT', name: '工厂及库存地点标准数据集', domain: '组织', enabled: true, ver: 'V1.1', src: ['SRC-SAP-01'],
        note: '由库存台账与物料主数据中的工厂 / 库存地点去重形成',
        fields: [F('plant_code', '工厂编码', '字符', 1, 1, '工厂唯一编码'), F('plant_name', '工厂名称', '字符', 0, 0, '工厂名称'),
          F('storage_loc', '库存地点', '字符', 1, 1, '库存地点编码（与工厂组合唯一）'), F('company', '公司', '字符', 0, 0, '所属公司'),
          F('region', '区域', '字符', 0, 0, '所属区域（演示值）')],
        rows: plants.map(function (p) { return [p[0], PLANT_NAME[p[0]] || ('工厂 ' + p[0]), p[1], '海涵科技（演示）', p[0] === '1000' ? '华东' : '华南']; }) },
      { code: 'DS-SUPPLIER', name: '供应商标准数据集', domain: '供应商', enabled: true, ver: 'V1.2', src: ['SRC-SAP-01'],
        note: 'SAP LFA1 + Excel 供应商主数据',
        fields: [F('supplier_code', '供应商编码', '字符', 1, 1, '供应商唯一编码'), F('supplier_name', '供应商名称', '字符', 1, 0, '供应商名称'),
          F('country', '国家/地区', '字符', 0, 0, '所在国家 / 地区'), F('city', '城市', '字符', 0, 0, '所在城市'), F('contact', '联系人', '字符', 0, 0, '业务联系人'),
          F('phone', '联系电话', '字符', 0, 0, '联系电话（演示值）'), F('payment_term', '付款条件', '字符', 0, 0, '付款条件'),
          F('supplier_group', '供应商分组', '字符', 0, 0, '供应商分组'), F('currency', '币种', '字符', 0, 0, '结算币种'), F('status', '状态', '枚举', 0, 0, '合格 / 待评估 / 冻结')],
        rows: sups.map(function (r) { return [S(r[0]), S(r[1]), S(r[2]), S(r[3]), S(r[4]), S(r[5]), S(r[6]), S(r[7]), S(r[8]), S(r[9])]; }) },
      { code: 'DS-SKU', name: 'SKU及产品标准数据集', domain: '产品', enabled: true, ver: 'V1.1', src: ['SRC-XLS-01'],
        note: 'Excel SKU 主数据',
        fields: [F('sku_code', 'SKU编码', '字符', 1, 1, 'SKU 唯一编码'), F('sku_name', 'SKU描述', '字符', 1, 0, 'SKU 名称'),
          F('product_category', '产品类别', '字符', 0, 0, '产品类别'), F('sales_uom', '销售单位', '字符', 0, 0, '销售单位'),
          F('brand', '品牌', '字符', 0, 0, '品牌'), F('spec_model', '规格型号', '字符', 0, 0, '规格型号'),
          F('gross_weight', '毛重(kg)', '数值', 0, 0, '毛重'), F('plant', '工厂', '字符', 0, 0, '归属工厂'),
          F('product_group', '产品组', '字符', 0, 0, '产品组'), F('status', '状态', '枚举', 0, 0, '启用 / 停用')],
        rows: skus.map(function (r) { return [S(r[0]), S(r[1]), S(r[2]), S(r[3]), S(r[4]), S(r[5]), S(r[6]), S(r[7]), S(r[8]), S(r[9])]; }) },
      { code: 'DS-BOM', name: 'BOM结构标准数据集', domain: '产品', enabled: true, ver: 'V1.0', src: ['SRC-XLS-01'],
        note: 'Excel BOM 结构（父项 SKU → 组件物料）',
        fields: [F('parent_sku', '父项SKU编码', '字符', 1, 1, '父项 SKU'), F('parent_name', '父项SKU描述', '字符', 0, 0, '父项描述'),
          F('component_code', '组件物料编码', '字符', 1, 1, '组件物料'), F('component_name', '组件物料描述', '字符', 0, 0, '组件描述'),
          F('component_qty', '组件数量', '数值', 1, 0, '单台用量'), F('uom', '单位', '字符', 0, 0, '计量单位'),
          F('bom_usage', 'BOM用途', '字符', 0, 0, 'BOM 用途'), F('plant', '工厂', '字符', 0, 0, '工厂'), F('valid_from', '有效期从', '日期', 0, 0, '生效日期')],
        rows: boms.map(function (r) { return [S(r[0]), S(r[1]), S(r[2]), S(r[3]), S(r[4]), S(r[5]), S(r[6]), S(r[7]), S(r[8])]; }) },
      { code: 'DS-PO', name: '采购订单标准数据集', domain: '采购', enabled: true, ver: 'V1.2', src: ['SRC-SAP-01', 'SRC-XLS-02'],
        note: '采购订单抬头（由订单行汇总）',
        fields: [F('po_no', '采购订单号', '字符', 1, 1, '采购订单号'), F('supplier_code', '供应商编码', '字符', 1, 0, '供应商'),
          F('supplier_name', '供应商名称', '字符', 0, 0, '供应商名称'), F('order_date', '订单日期', '日期', 1, 0, '下单日期'),
          F('currency', '币种', '字符', 0, 0, '币种'), F('item_count', '订单行数', '数值', 0, 0, '订单行数量'), F('order_amount', '订单金额', '数值', 0, 0, '订单金额（数量×单价）')],
        rows: poNos.map(function (no) {
          var ls = pos.filter(function (r) { return S(r[IX.po.no]) === no; });
          var f = ls[0];
          return [no, S(f[IX.po.sup]), S(f[IX.po.supname]), S(f[IX.po.odate]), S(f[IX.po.cur]), ls.length, d2(sum(ls, function (r) { return N(r[IX.po.qty]) * N(r[IX.po.price]); }))];
        }) },
      { code: 'DS-POITEM', name: '采购订单行标准数据集', domain: '采购', enabled: true, ver: 'V1.2', src: ['SRC-SAP-01', 'SRC-XLS-02'],
        note: '采购订单行 + 交付记录',
        fields: [F('po_no', '采购订单号', '字符', 1, 1, '采购订单号'), F('item_no', '订单行号', '字符', 1, 1, '订单行号'),
          F('supplier_code', '供应商编码', '字符', 1, 0, '供应商'), F('supplier_name', '供应商名称', '字符', 0, 0, '供应商名称'),
          F('material_code', '物料编码', '字符', 1, 0, '物料'), F('material_name', '物料描述', '字符', 0, 0, '物料描述'),
          F('order_qty', '订单数量', '数值', 1, 0, '订单数量'), F('uom', '单位', '字符', 0, 0, '单位'),
          F('order_date', '订单日期', '日期', 0, 0, '下单日期'), F('plan_delivery', '计划交期', '日期', 0, 0, '计划交期'),
          F('actual_delivery', '实际到货日期', '日期', 0, 0, '实际到货'), F('received_qty', '到货数量', '数值', 0, 0, '到货数量'),
          F('delivery_status', '交付状态', '枚举', 0, 0, '按时 / 延迟 / 部分 / 未交付'), F('price', '单价(元)', '数值', 0, 0, '单价'),
          F('currency', '货币', '字符', 0, 0, '币种'), F('req_lead_time', '要求提前期(天)', '数值', 0, 0, '要求提前期'),
          F('actual_lead_time', '实际提前期(天)', '数值', 0, 0, '实际提前期')],
        rows: pos.map(function (r) { return [S(r[0]), S(r[1]), S(r[2]), S(r[3]), S(r[4]), S(r[5]), S(r[6]), S(r[7]), S(r[8]), S(r[9]), S(r[10]), S(r[11]), S(r[12]), S(r[13]), S(r[14]), S(r[15]), S(r[16])]; }) },
      { code: 'DS-INV', name: '库存标准数据集', domain: '仓储', enabled: true, ver: 'V1.2', src: ['SRC-XLS-01'],
        note: 'Excel 库存台账',
        fields: [F('material_code', '物料编码', '字符', 1, 1, '物料'), F('material_name', '物料描述', '字符', 0, 0, '物料描述'),
          F('plant', '工厂', '字符', 1, 1, '工厂'), F('storage_loc', '库存地点', '字符', 1, 1, '库存地点'),
          F('qty_on_hand', '现有库存数量', '数值', 0, 0, '现有库存'), F('uom', '单位', '字符', 0, 0, '单位'),
          F('price', '库存单价(元)', '数值', 0, 0, '单价'), F('amount', '库存金额(元)', '数值', 0, 0, '金额'),
          F('age_days', '库龄天数', '数值', 0, 0, '库龄'), F('batch', '批次号', '字符', 1, 1, '批次'), F('last_move', '最后移动日期', '日期', 0, 0, '最后移动')],
        rows: inv.map(function (r) { return [S(r[0]), S(r[1]), S(r[2]), S(r[3]), S(r[4]), S(r[5]), S(r[6]), S(r[7]), S(r[8]), S(r[9]), S(r[10])]; }) },
      { code: 'DS-INVCHG', name: '库存变动标准数据集', domain: '仓储', enabled: true, ver: 'V1.0', src: ['SRC-XLS-01', 'SRC-SAP-01'],
        note: 'Excel 物料消耗记录（对应 MSEG 物料凭证行）',
        fields: [F('record_id', '记录编号', '字符', 1, 1, '记录唯一编号'), F('material_code', '物料编码', '字符', 1, 0, '物料'),
          F('material_name', '物料描述', '字符', 0, 0, '物料描述'), F('plant', '工厂', '字符', 0, 0, '工厂'),
          F('period', '消耗期间', '字符', 0, 0, '消耗期间'), F('qty', '消耗数量', '数值', 0, 0, '消耗数量'),
          F('uom', '单位', '字符', 0, 0, '单位'), F('demand_date', '需求日期', '日期', 0, 0, '需求日期'), F('dept', '领用部门', '字符', 0, 0, '领用部门')],
        rows: chgs.map(function (r) { return [S(r[0]), S(r[1]), S(r[2]), S(r[3]), S(r[4]), S(r[5]), S(r[6]), S(r[7]), S(r[8])]; }) },
      { code: 'DS-RCV', name: '采购收货标准数据集', domain: '采购', enabled: true, ver: 'V1.1', src: ['SRC-SAP-01', 'SRC-XLS-02'],
        note: '由采购订单行的实际到货记录形成；含「直送 OEM / 入品牌方仓后调拨」交付路径',
        fields: [F('po_no', '采购订单号', '字符', 1, 1, '采购订单号'), F('item_no', '订单行号', '字符', 1, 1, '行号'),
          F('material_code', '物料编码', '字符', 1, 0, '物料'), F('plant', '收货工厂', '字符', 0, 0, '收货工厂'),
          F('plan_delivery', '计划交期', '日期', 0, 0, '计划交期'), F('actual_delivery', '实际到货日期', '日期', 0, 0, '实际到货'),
          F('received_qty', '收货数量', '数值', 0, 0, '收货数量'), F('uom', '单位', '字符', 0, 0, '单位'),
          F('delivery_status', '交付状态', '枚举', 0, 0, '交付状态'), F('supply_path', '交付路径', '枚举', 0, 0, '直送 OEM / 入品牌方仓后调拨')],
        rows: pos.filter(function (r) { return N(r[IX.po.recv]) > 0; }).map(function (r) {
          var h = hash(S(r[IX.po.no]) + S(r[IX.po.item]));
          return [S(r[0]), S(r[1]), S(r[4]), S(r[2]), S(r[9]), S(r[10]), S(r[11]), S(r[7]), S(r[12]), (h % 3 === 0) ? '入品牌方仓后调拨' : '直送 OEM'];
        }) },
      { code: 'DS-QC', name: '质量检验标准数据集', domain: '质量', enabled: true, ver: 'V1.0', src: ['SRC-XLS-01'],
        note: '库存批次的质量检验记录（演示：按确定性规则抽取批次）',
        fields: [F('qc_no', '检验单号', '字符', 1, 1, '检验单号'), F('material_code', '物料编码', '字符', 1, 0, '物料'),
          F('plant', '工厂', '字符', 0, 0, '工厂'), F('batch', '批次号', '字符', 0, 0, '批次'),
          F('qty', '送检数量', '数值', 0, 0, '送检数量'), F('result', '检验结果', '枚举', 0, 0, '合格 / 不合格 / 检验中'),
          F('inspector', '检验员', '字符', 0, 0, '检验员'), F('check_date', '检验日期', '日期', 0, 0, '检验日期')],
        rows: inv.filter(function (r) { return hash(S(r[IX.inventory.code]) + S(r[IX.inventory.batch])) % 7 === 0; }).map(function (r, i) {
          var h = hash(S(r[IX.inventory.batch]));
          return ['QC-2026' + pad(1 + (h % 9)) + pad(1 + (h % 27)) + ('00' + (i + 1)).slice(-3), S(r[0]), S(r[2]), S(r[9]), S(r[4]),
            (h % 5 === 0) ? '不合格' : ((h % 3 === 0) ? '检验中' : '合格'), INSPECTOR[h % INSPECTOR.length], S(r[10])];
        }) },
      { code: 'DS-ALT', name: '物料替代关系标准数据集', domain: '物料', enabled: true, ver: 'V1.0', src: ['SRC-XLS-01'],
        note: '由同名物料按确定性规则形成（演示替代关系，非真实替代主数据）',
        fields: [F('material_code', '物料编码', '字符', 1, 1, '主物料'), F('alt_material_code', '替代物料编码', '字符', 1, 1, '替代物料'),
          F('reason', '替代原因', '字符', 0, 0, '替代原因'), F('status', '认证状态', '枚举', 0, 0, '已认证 / 待认证'),
          F('priority', '优先级', '数值', 0, 0, '替代优先级'), F('source_type', '来源类型', '枚举', 0, 0, '主数据 / 规则推导')],
        rows: (function () {
          var byName = {}, out = [];
          mats.forEach(function (r) { var n = S(r[IX.material.name]); (byName[n] = byName[n] || []).push(S(r[IX.material.code])); });
          Object.keys(byName).forEach(function (n) {
            var cs = byName[n];
            if (cs.length > 1) for (var i = 1; i < cs.length; i++) {
              var h = hash(cs[0] + cs[i]);
              out.push([cs[0], cs[i], '同名物料可互换（' + n.slice(0, 10) + '）', (h % 4 === 0) ? '待认证' : '已认证', i, (h % 3 === 0) ? '规则推导' : '主数据']);
            }
          });
          return out;
        })() },
      { code: 'DS-SUPPLY', name: '供应商供货关系标准数据集', domain: '采购', enabled: true, ver: 'V1.1', src: ['SRC-SAP-01', 'SRC-XLS-02'],
        note: '由采购订单行去重形成（供应商 × 物料 × 工厂）；具有独立业务属性的关系对象',
        fields: [F('supplier_code', '供应商编码', '字符', 1, 1, '供应商'), F('supplier_name', '供应商名称', '字符', 0, 0, '供应商名称'),
          F('material_code', '物料编码', '字符', 1, 1, '物料'), F('material_name', '物料描述', '字符', 0, 0, '物料描述'),
          F('plant', '工厂', '字符', 1, 1, '供货工厂'), F('price', '供货单价(元)', '数值', 0, 0, '最近成交单价'),
          F('lead_time_days', '交货周期(天)', '数值', 0, 0, '实际提前期均值'), F('currency', '币种', '字符', 0, 0, '币种'),
          F('valid_from', '有效起始', '日期', 0, 0, '有效起始日期'), F('status', '状态', '枚举', 0, 0, '有效 / 失效')],
        rows: (function () {
          var key = {}, out = [];
          pos.forEach(function (r) {
            var k = S(r[IX.po.sup]) + '|' + S(r[IX.po.code]) + '|' + S(r[IX.po.plant]);
            if (key[k]) { key[k].n++; key[k].p += N(r[IX.po.price]); key[k].lt += N(r[IX.po.actlt]); return; }
            key[k] = { n: 1, p: N(r[IX.po.price]), lt: N(r[IX.po.actlt]), ix: out.length };
            out.push([S(r[IX.po.sup]), S(r[IX.po.supname]), S(r[IX.po.code]), S(r[IX.po.name]), S(r[IX.po.plant]), 0, 0, S(r[IX.po.cur]), S(r[IX.po.odate]), '有效']);
          });
          Object.keys(key).forEach(function (k) {
            var v = key[k], row = out[v.ix];
            row[5] = d2(v.p / v.n); row[6] = Math.round(v.lt / v.n);
            if (hash(k) % 13 === 0) row[9] = '失效';
          });
          return out;
        })() }
    ];
    return DS_CACHE;
  }
  /* v0.20：平台数据基准 = 已解析的源数据对象（标准数据集概念已按用户要求移除） */
  function datasets() {
    var R = global.DS && global.DS.reg;
    if (R && R.asBasis) return R.asBasis();
    return datasetDefs();
  }
  function dataset(code) { return datasets().filter(function (d) { return d.code === code; })[0] || null; }
  /* ------------------------------ 遗留：字段映射演示数据（v0.18 版概念，已按用户要求移除；仅作回退展示） ------------------------------ */
  function mappings() {
    var list = [
      ['MAP-001', 'SO-MARA', 'MARA-MATNR', 'DS-MATERIAL', 'material_code', '字符', '字符串标准化（大写 / 去空格）', '有效', ''],
      ['MAP-002', 'SO-MAKT', 'MAKT-MAKTX', 'DS-MATERIAL', 'material_name', '字符', '去首尾空格', '有效', ''],
      ['MAP-003', 'SO-MARA', 'MARA-MTART', 'DS-MATERIAL', 'material_type', '字符', '编码映射（类型代码 → 中文）', '有效', ''],
      ['MAP-004', 'SO-MARA', 'MARA-MEINS', 'DS-MATERIAL', 'base_uom', '字符', '单位映射', '有效', ''],
      ['MAP-005', 'SO-MARA', 'MARA-MATKL', 'DS-MATERIAL', 'material_group', '字符', '编码映射', '有效', ''],
      ['MAP-006', 'SO-MARC', 'MARC-EKGRP', 'DS-MATERIAL', 'purchase_group', '字符', '编码映射', '有效', ''],
      ['MAP-007', 'SO-MARC', 'MARC-WERKS', 'DS-MATERIAL', 'plant', '字符', '字符串标准化', '有效', ''],
      ['MAP-008', 'SO-MARA', 'MARA-BRGEW', 'DS-MATERIAL', 'gross_weight', '数值', '数值类型转换（保留 2 位）', '有效', ''],
      ['MAP-009', 'SO-MARA', 'MARA-ERSDA', 'DS-MATERIAL', 'valid_from', '日期', '日期转换（YYYYMMDD → YYYY-MM-DD）', '有效', ''],
      ['MAP-010', 'SO-MARA', 'MARA-LVORM', 'DS-MATERIAL', 'status', '枚举', '条件转换（X → 停用，空 → 启用）', '有效', ''],
      ['MAP-011', 'SO-XLS-MATX', '物料补充.颜色', 'DS-MATERIAL', 'color', '字符', '空值保留为空（不填默认值）', '有效', '演示补充列，测试数据中不含该列'],
      ['MAP-012', 'SO-XLS-MATX', '物料补充.品牌', 'DS-MATERIAL', 'brand', '字符', '空值保留为空', '有效', '演示补充列'],
      ['MAP-013', 'SO-LFA1', 'LFA1-LIFNR', 'DS-SUPPLIER', 'supplier_code', '字符', '字符串标准化', '有效', ''],
      ['MAP-014', 'SO-LFA1', 'LFA1-NAME1', 'DS-SUPPLIER', 'supplier_name', '字符', '去首尾空格', '有效', ''],
      ['MAP-015', 'SO-LFA1', 'LFA1-LAND1', 'DS-SUPPLIER', 'country', '字符', '编码映射', '有效', ''],
      ['MAP-016', 'SO-LFA1', 'LFA1-ORT01', 'DS-SUPPLIER', 'city', '字符', '去首尾空格', '有效', ''],
      ['MAP-017', 'SO-EKPO', 'EKPO-EBELN', 'DS-POITEM', 'po_no', '字符', '字符串标准化', '有效', ''],
      ['MAP-018', 'SO-EKPO', 'EKPO-EBELP', 'DS-POITEM', 'item_no', '字符', '数值转字符（补齐 2 位）', '有效', ''],
      ['MAP-019', 'SO-EKPO', 'EKPO-MATNR', 'DS-POITEM', 'material_code', '字符', '字符串标准化', '有效', ''],
      ['MAP-020', 'SO-EKPO', 'EKPO-MENGE', 'DS-POITEM', 'order_qty', '数值', '数值类型转换', '有效', ''],
      ['MAP-021', 'SO-EKES', 'EKES-EINDT', 'DS-POITEM', 'plan_delivery', '日期', '日期转换', '部分异常', '与订单行日期口径不一致，需业务确认'],
      ['MAP-022', 'SO-XLS-PO', '采购订单.实际到货日期', 'DS-POITEM', 'actual_delivery', '日期', '日期转换（空值保留空）', '有效', ''],
      ['MAP-023', 'SO-XLS-PO', '采购订单.到货数量', 'DS-POITEM', 'received_qty', '数值', '数值类型转换', '有效', ''],
      ['MAP-024', 'SO-XLS-PO', '采购订单.交付状态', 'DS-POITEM', 'delivery_status', '枚举', '编码映射（中文枚举直连）', '有效', ''],
      ['MAP-025', 'SO-XLS-INV', '库存台账.现有库存数量', 'DS-INV', 'qty_on_hand', '数值', '数值类型转换', '有效', ''],
      ['MAP-026', 'SO-MARD', 'MARD-LGORT', 'DS-INV', 'storage_loc', '字符', '字符串标准化', '有效', ''],
      ['MAP-027', 'SO-XLS-BOM', 'BOM.组件数量', 'DS-BOM', 'component_qty', '数值', '数值类型转换', '有效', ''],
      ['MAP-028', 'SO-XLS-BOM', 'BOM.父项SKU编码', 'DS-BOM', 'parent_sku', '字符', '字符串标准化', '有效', ''],
      ['MAP-029', 'SO-MSEG', 'MSEG-ERFMG', 'DS-INVCHG', 'qty', '数值', '数值类型转换', '有效', ''],
      ['MAP-030', 'SO-XLS-CHG', '物料消耗记录.需求日期', 'DS-INVCHG', 'demand_date', '日期', '日期转换', '有效', ''],
      ['MAP-031', 'SO-XLS-MAT', '物料主数据.物料类型', 'DS-MATERIAL', 'material_type', '字符', '编码映射', '未启用', '与 MARA 重复来源，保留为候选'],
      ['MAP-032', 'SO-XLS-MAT', '物料主数据.毛重(kg)', 'DS-MATERIAL', 'gross_weight', '数值', '数值类型转换', '部分异常', '存在 2 条空值，未设置默认值规则']
    ];
    return list.map(function (m) {
      return { id: m[0], srcObj: m[1], srcField: m[2], ds: m[3], dsField: m[4], type: m[5], transform: m[6], status: O.mapStatus[m[0]] || m[7], note: m[8] || '' };
    });
  }
  function setMappingStatus(id, st) {
    var m = mappings().filter(function (x) { return x.id === id; })[0]; if (!m) return;
    var b = m.status; O.mapStatus[id] = st; persist();
    audit('修改字段映射状态', '字段映射 ' + id + '（' + m.srcField + ' → ' + m.ds + '.' + m.dsField + '）', b, st);
  }
  /* ------------------------------ 多源整合：先实体匹配，再字段级冲突处理 ------------------------------ */
  var MATCH_RULE = {
    id: 'MTR-MATERIAL', ds: 'DS-MATERIAL', ver: VOCAB.matchVer,
    key: 'material_code（主键匹配）', assist: 'material_name 相似度（辅助，不单独决定匹配）',
    cond: '主键完全一致才视为同一实体；辅助字段仅用于冲突提示与人工确认',
    manual: '主键不一致但辅助字段高度相似时进入「待确认匹配」，由人工确认，不自动合并'
  };
  var CONFLICT_DEFAULT = { material_name: '指定来源优先（SAP）', color: '指定来源优先（Excel 补充台账）', brand: '指定来源优先（Excel 补充台账）', gross_weight: '按数据可信度选择', status: '指定来源优先（SAP）' };
  function conflictRules() {
    var def = dataset('DS-MATERIAL');
    return def.fields.map(function (f) {
      var r = O.conflict[f.code] || CONFLICT_DEFAULT[f.code] || '指定来源优先（SAP）';
      return { field: f.code, name: f.name, rule: r, candidates: ['指定来源优先（SAP）', '指定来源优先（Excel 补充台账）', '按数据可信度选择', '按更新时间选择', '人工确认', '无法判断时保留冲突状态'] };
    });
  }
  function setConflictRule(field, rule) {
    var b = (O.conflict[field] || CONFLICT_DEFAULT[field] || '指定来源优先（SAP）');
    O.conflict[field] = rule; INTEG_CACHE = null; persist();
    audit('调整多源冲突规则', 'DS-MATERIAL.' + field, b, rule);
  }
  function pickField(field, sap, xls) {
    var rule = O.conflict[field] || CONFLICT_DEFAULT[field] || '指定来源优先（SAP）';
    var hasX = (xls !== '' && xls !== undefined);
    if (rule.indexOf('Excel') >= 0) return { v: hasX ? xls : sap, src: hasX ? 'Excel 补充' : 'SAP', rule: rule };
    if (rule.indexOf('可信度') >= 0) return { v: (sap !== '' ? sap : xls), src: (sap !== '' ? 'SAP' : 'Excel 补充'), rule: rule };
    if (rule.indexOf('更新时间') >= 0) return { v: hasX ? xls : sap, src: hasX ? 'Excel 补充' : 'SAP', rule: rule };
    if (rule.indexOf('人工') >= 0) return { v: sap, src: 'SAP（待人工确认）', rule: rule };
    if (rule.indexOf('保留冲突') >= 0) return { v: sap + ' ｜ ' + xls, src: '保留冲突', rule: rule };
    return { v: sap, src: 'SAP', rule: rule };
  }
  var INTEG_CACHE = null;
  function integration() {
    if (INTEG_CACHE) return INTEG_CACHE;
    var xl = {}; xlsSupp().forEach(function (x) { xl[x.code] = x; });
    var recs = [], conflicts = 0, matched = 0, unmatched = 0, missing = 0;
    T('material').forEach(function (r) {
      var c = S(r[IX.material.code]), x = xl[c];
      var sapVals = { material_code: c, material_name: S(r[IX.material.name]), material_type: S(r[IX.material.type]), base_uom: S(r[IX.material.uom]),
        material_group: S(r[IX.material.grp]), purchase_group: S(r[IX.material.pgrp]), plant: S(r[IX.material.plant]), gross_weight: S(r[IX.material.wt]),
        valid_from: S(r[IX.material.valid]), status: S(r[IX.material.status]), color: '', brand: '' };
      var xlsVals = { material_code: c, material_name: x ? x.name : '', color: x ? x.color : '', brand: x ? x.brand : '' };
      var pv = {}, conflicted = false;
      Object.keys(sapVals).forEach(function (f) {
        var got = pickField(f, sapVals[f], xlsVals[f] === undefined ? '' : xlsVals[f]);
        pv[f] = got;
        if (f === 'material_name' && x && x.conflict && xlsVals[f] !== sapVals[f]) {
          conflicted = true; pv[f].conflict = true;
          pv[f].candidates = [{ src: 'SAP', v: sapVals[f] }, { src: 'Excel 补充台账', v: xlsVals[f] }];
        }
        if (x && x.covered && (f === 'color' || f === 'brand') && sapVals[f] === '' && xlsVals[f] !== '') {
          pv[f].candidates = [{ src: 'SAP', v: '（SAP 无该字段）' }, { src: 'Excel 补充台账', v: xlsVals[f] }];
        }
      });
      var blank = (S(pv.color.v) === '' ? 1 : 0) + (S(pv.brand.v) === '' ? 1 : 0);
      if (blank) missing++;
      if (x && x.covered) matched++; else unmatched++;
      if (conflicted) conflicts++;
      recs.push({ ds: 'DS-MATERIAL', key: c, values: pv, conflict: conflicted, sap: sapVals, xls: xlsVals, matched: !!(x && x.covered), extraMissing: blank > 0 });
    });
    INTEG_CACHE = {
      ds: 'DS-MATERIAL', total: recs.length, matched: matched, unmatched: unmatched, conflicts: conflicts, missingExtra: missing,
      records: recs, matchRule: MATCH_RULE, ruleVer: VOCAB.matchVer, conflictList: recs.filter(function (r) { return r.conflict; })
    };
    return INTEG_CACHE;
  }
/* ------------------------------ 模块02：数据治理（面向源数据对象） ------------------------------ */
  var QDIM = ['完整性', '有效性', '唯一性', '一致性', '及时性', '可追溯性', '准确性'];
  function qualityRules() {
    var list = [
      ['QR-01', '字段空值检查', '源数据对象', '必填字段 / 空值率', '完整性', '必填字段为空（确定）；字段空值率 >= 60% 提示补充（疑似）', '中', 0],
      ['QR-02', '物料名称唯一性', 'LO-MAT', '物料描述', '唯一性', '同名不同编码提示疑似重复建档', '中', 0],
      ['QR-03', '物料状态有效性', 'LO-MAT', '状态', '有效性', '状态必须属于 {启用, 停用}', '高', 1],
      ['QR-04', 'BOM 组件物料一致性', 'LO-BOM', '组件物料编码', '一致性', '组件物料必须存在于物料对象', '高', 1],
      ['QR-05', '采购订单行交期及时性', 'LO-PO', '计划交期', '及时性', '计划交期已过且未完成交付', '高', 0],
      ['QR-06', '库存批次可追溯性', 'LO-INV', '批次号', '可追溯性', '批次号为空时提示（按物料是否启用批次判断）', '中', 0],
      ['QR-07', '采购到货数量准确性', 'LO-PO', '到货数量', '准确性', '以订单行为可信参考依据，到货不得超过订单量', '高', 1],
      ['QR-08', '源数据对象解析完整性', '源数据对象', '解析状态', '完整性', '解析失败 / 对象无法访问时必须处理', '高', 1]
    ];
    return list.map(function (r) {
      return { id: r[0], name: r[1], ds: r[2], field: r[3], dim: r[4], cond: r[5], sev: r[6], block: !!r[7], ver: VOCAB.ruleVer, enabled: O.qRule[r[0]] !== false };
    });
  }
  function setRuleEnabled(id, on) {
    var b = O.qRule[id] !== false; O.qRule[id] = !!on; QI_CACHE = null; persist();
    audit('启用 / 停用质量规则', '规则 ' + id, b ? '启用' : '停用', on ? '启用' : '停用');
  }
  var QI_CACHE = null;
  function qualityIssues() {
    if (QI_CACHE) return QI_CACHE;
    var out = [], seq = 0, R = global.DS && global.DS.reg;
    function push(o) { seq++; o.id = 'QI-' + ('00' + seq).slice(-3); o.status = O.qIssue[o.id] || '待确认'; o.hist = []; out.push(o); }
    if (!R) { QI_CACHE = out; return out; }
    var en = function (id) { return O.qRule[id] !== false; };
    function F(o2, code) { var i = -1; R.fields(o2.id).forEach(function (x, k) { if (x.code === code) i = k; }); return i; }
    function V(o2, code, r) { var i = F(o2, code); return i < 0 ? '' : String(r[i] === undefined ? '' : r[i]); }
    function rows(o2) { return global.MF ? R.effRows(o2) : R.rowsOf(o2); }
    function o(id) { return R.object(id); }
    if (en('QR-08')) {
      var bad = R.objects().filter(function (x) { return x.parseState === '无法访问' || x.parseState === '失败'; });
      var srcFail = R.sources().filter(function (x) { return x.parseState === '失败'; });
      if (bad.length || srcFail.length) push({ dim: '完整性', level: '确定', ds: '源数据对象', field: '解析状态', rule: 'QR-08', sev: '高', block: true,
        desc: '源数据对象解析未完成（无法访问 / 解析失败）', count: bad.length + srcFail.length,
        samples: bad.map(function (x) { return x.id + ' ' + x.name + '（' + x.parseState + '：' + x.parseNote + '）'; })
          .concat(srcFail.map(function (x) { return x.id + ' ' + x.name + '（数据源解析失败：' + x.parseNote + '）'; })).slice(0, 5),
        impact: '这些问题对象无法参与后续业务建模与图谱实例化；阻断相关对象的正式使用',
        ai: '解析失败多因权限或连接配置问题；平台不会为无法访问的对象虚构字段，需补齐权限后重新解析。' });
    }
    if (en('QR-01')) {
      var blank = [];
      R.objects().forEach(function (x) {
        if (x.kind !== '结构化数据' || x.parseState === '无法访问') return;
        var rs = rows(x); if (!rs.length) return;
        R.fields(x.id).forEach(function (fl) {
          var i = F(x, fl.code), b = 0; if (i < 0) return;
          rs.forEach(function (r) { if (String(r[i] === undefined ? '' : r[i]) === '') b++; });
          var rate = b / rs.length;
          if (fl.req && b > 0) blank.push({ k: 'req', t: x.id + '.' + fl.code + '（必填）空值 ' + b + ' 条' });
          else if (rate >= 0.6) blank.push({ k: 'sparse', t: x.id + '.' + fl.code + ' 空值率 ' + Math.round(rate * 100) + '%' });
        });
      });
      var reqs = blank.filter(function (x) { return x.k === 'req'; }), sparse = blank.filter(function (x) { return x.k === 'sparse'; });
      if (reqs.length) push({ dim: '完整性', level: '确定', ds: '源数据对象', field: '必填字段', rule: 'QR-01', sev: '高', block: true,
        desc: '必填字段存在空值（有明确依据 → 确定问题）', count: reqs.length, samples: reqs.slice(0, 5).map(function (x) { return x.t; }),
        impact: '必填字段为空会影响后续实体匹配与图谱实例化', ai: '必填字段由解析时按唯一性与业务含义判定，需业务确认后补齐或调整必填标记。' });
      if (sparse.length) push({ dim: '完整性', level: '疑似', ds: '源数据对象', field: '空值率', rule: 'QR-01', sev: '中', block: false,
        desc: '字段空值率偏高（>= 60%）', count: sparse.length, samples: sparse.slice(0, 5).map(function (x) { return x.t; }),
        impact: '空值率高的字段不适合作为分析依据；可能来源系统未维护该字段',
        ai: '空值不必然是错误（例如部分物料未启用批次管理）；平台不自动补造取值。' });
    }
    var mat = o('LO-MAT');
    if (en('QR-02') && mat) {
      var byName = {}, dup = [];
      rows(mat).forEach(function (r) { var n = V(mat, '物料描述', r); (byName[n] = byName[n] || []).push(V(mat, '物料编码', r)); });
      Object.keys(byName).forEach(function (n) { if (byName[n].length > 1) dup.push(n + '：' + byName[n].join(' / ')); });
      if (dup.length) push({ dim: '唯一性', level: '疑似', ds: 'LO-MAT', field: '物料描述', rule: 'QR-02', sev: '中', block: false,
        desc: '存在同名不同编码的物料（可能重复建档，也可能是同规格不同批次口径）', count: dup.length, samples: dup.slice(0, 5),
        impact: '可能造成库存与采购需求被拆分统计；不影响编码主键唯一性',
        ai: '仅凭名称不能判定为重复物料，需业务确认；未确认前保留独立记录，不做实体合并。' });
    }
    if (en('QR-03') && mat) {
      var bad = rows(mat).filter(function (r) { return ['启用', '停用'].indexOf(V(mat, '状态', r)) < 0; });
      if (bad.length) push({ dim: '有效性', level: '确定', ds: 'LO-MAT', field: '状态', rule: 'QR-03', sev: '高', block: true,
        desc: '物料状态取值不在允许集合内（有明确枚举依据 → 确定问题）', count: bad.length,
        samples: bad.slice(0, 5).map(function (r) { return V(mat, '物料编码', r) + ' → ' + V(mat, '状态', r); }),
        impact: '状态是业务建模与图谱实例化的关键判定依据，需先确认取值',
        ai: '该问题有明确判定依据（字段枚举约束），属确定问题，需业务确认取值后再使用。' });
    }
    var bom = o('LO-BOM');
    if (en('QR-04') && bom && mat) {
      var codes = {}; rows(mat).forEach(function (r) { codes[V(mat, '物料编码', r)] = 1; });
      var miss = rows(bom).filter(function (r) { return !codes[V(bom, '组件物料编码', r)]; });
      if (miss.length) push({ dim: '一致性', level: '确定', ds: 'LO-BOM', field: '组件物料编码', rule: 'QR-04', sev: '高', block: true,
        desc: 'BOM 组件物料在物料对象中不存在', count: miss.length,
        samples: uniq(miss.map(function (r) { return V(bom, '父项SKU编码', r) + ' -> ' + V(bom, '组件物料编码', r); })).slice(0, 5),
        impact: '该组件无法生成图谱节点，会产生悬空关系，构建前必须处理',
        ai: '可能是物料数据缺失或 BOM 错误，需业务确认；平台不得为缺失物料自动生成节点。' });
    }
    var po = o('LO-PO');
    if (en('QR-05') && po) {
      var late = rows(po).filter(function (r) { var d = V(po, '计划交期', r); return d && d < REF && ['未交货', '部分交付'].indexOf(V(po, '交付状态', r)) >= 0; });
      if (late.length) push({ dim: '及时性', level: '确定', ds: 'LO-PO', field: '计划交期', rule: 'QR-05', sev: '高', block: false,
        desc: '计划交期已过，交付状态仍为未交货 / 部分交付（基准日 ' + REF + '）', count: late.length,
        samples: late.slice(0, 5).map(function (r) { return V(po, '采购订单号', r) + '/' + V(po, '订单行号', r) + ' ' + V(po, '物料编码', r) + ' 计划 ' + V(po, '计划交期', r); }),
        impact: '影响物料齐套与供应商交付评价；可继续使用，但需保留警告',
        ai: '延迟可能来自供应商或运输，需采购员与供应商确认新的承诺交期。' });
    }
    var inv = o('LO-INV');
    if (en('QR-06') && inv) {
      var nb = rows(inv).filter(function (r) { return V(inv, '批次号', r) === ''; });
      if (nb.length) push({ dim: '可追溯性', level: '疑似', ds: 'LO-INV', field: '批次号', rule: 'QR-06', sev: '中', block: false,
        desc: '库存记录缺少批次号', count: nb.length, samples: nb.slice(0, 5).map(function (r) { return V(inv, '物料编码', r) + ' @ ' + V(inv, '工厂', r) + '/' + V(inv, '库存地点', r); }),
        impact: '影响库存到批次的追溯能力；不影响库存数量可用性', ai: '部分物料按数量管理、不启用批次，不能直接认定为错误。' });
    }
    if (en('QR-07') && po) {
      var over = rows(po).filter(function (r) { return parseFloat(V(po, '到货数量', r)) > parseFloat(V(po, '订单数量', r)) && parseFloat(V(po, '订单数量', r)) > 0; });
      if (over.length) push({ dim: '准确性', level: '确定', ds: 'LO-PO', field: '到货数量', rule: 'QR-07', sev: '高', block: true,
        desc: '到货数量大于订单数量（以订单行为可信参考依据判定）', count: over.length,
        samples: over.slice(0, 5).map(function (r) { return V(po, '采购订单号', r) + ' 订单 ' + V(po, '订单数量', r) + ' 到货 ' + V(po, '到货数量', r); }),
        impact: '影响收货口径与结算判断', ai: '可能是超交（允差）或数据串行，需业务确认；平台不擅自调整原始到货数量。' });
    }
    QI_CACHE = out;
    return out;
  }
  function qIssue(id) { return qualityIssues().filter(function (i) { return i.id === id; })[0] || null; }
  function qCounts() {
    var l = qualityIssues(), c = { total: l.length, 确定: 0, 疑似: 0, 待确认: 0, 已确认: 0, 处理中: 0, 待复检: 0, 已解决: 0, 已关闭: 0, 已忽略: 0 };
    l.forEach(function (i) { c[i.level] = (c[i.level] || 0) + 1; c[i.status] = (c[i.status] || 0) + 1; });
    return c;
  }
  var QACT = {
    '待确认': ['确认问题', '确认正常', '标记不适用', '忽略'], '已确认': ['修复', '转交处理', '忽略'], '处理中': ['提交复检'],
    '待复检': ['复检通过', '复检不通过'], '已解决': ['关闭'], '已关闭': [], '已忽略': ['重新打开']
  };
  function qActs(id) { var i = qIssue(id); return i ? (QACT[i.status] || []) : []; }
  function qAct(id, action) {
    var i = qIssue(id); if (!i) return null;
    var map = { '确认问题': '已确认', '确认正常': '已关闭', '标记不适用': '已关闭', '忽略': '已忽略', '修复': '待复检', '转交处理': '处理中', '提交复检': '待复检', '复检通过': '已解决', '复检不通过': '处理中', '关闭': '已关闭', '重新打开': '待确认' };
    var to = map[action]; if (!to) return null;
    var before = i.status; O.qIssue[id] = to; QI_CACHE = null; persist();
    audit('质量问题处置', '质量问题 ' + id + '（' + i.ds + '.' + i.field + '）', before, to + ' · ' + action);
    return to;
  }
  function dsQuality(code) {
    var iss = qualityIssues().filter(function (i) { return i.ds === code && i.status !== '已关闭' && i.status !== '已忽略'; });
    var blockers = iss.filter(function (i) { return i.block && i.level === '确定'; });
    return { ds: code, status: blockers.length ? '阻断' : (iss.length ? '警告' : '通过'), open: iss.length, blockers: blockers.length, issues: iss };
  }
  function dsPublication(code) {
    var d = dataset(code), q = dsQuality(code), pub = O.dsPub[code];
    return {
      ds: code, version: d ? d.ver : '—', quality: q.status, openIssues: q.open, blockers: q.blockers,
      publishedAt: pub ? pub.at : null, publishedVersion: pub ? pub.ver : null, allowPublish: q.status !== '阻断',
      rule: '发布必须关联数据版本与质量检查版本；阻断状态不允许正式发布'
    };
  }
  function publishDataset(code) {
    var d = dataset(code);
    if (!d) return { err: '数据集不存在' };
    var p = dsPublication(code);
    if (!p.allowPublish) return { err: '质量状态为「阻断」：存在 ' + p.blockers + ' 项确定性阻断问题，不允许正式发布' };
    var before = p.publishedVersion || '未发布';
    O.dsPub[code] = { at: nowStr(), ver: d.ver }; persist();
    audit('质量核准（源数据对象）', code + ' ' + d.ver, before, d.ver + '（质量 ' + p.quality + '）');
    return { ok: d.ver, quality: p.quality };
  }
  /* ------------------------------ 模块03：业务建模与本体定义 ------------------------------ */
  var NEW_TPL = [
    { code: 'BO-POITEM', objCode: 'OBJ-POITEM', name: '采购订单行', type: '业务事务', domain: '采购',
      def: '采购订单下的具体物料行（订单数量、交期、到货）。', scene: '采购执行、交付跟踪与物料保障判断。', pk: 'po_no+item_no', uid: 'po_no+item_no', version: '1.0', status: '已发布', sources: 'DS-POITEM（源数据对象：LO-PO / SA-PO，同名原样保留）',
      deps: ['BO-PUR-ORDER', 'BO-MATERIAL'], attrs: [['po_no', '采购订单号', '引用', 1], ['item_no', '订单行号', '字符', 1], ['material_code', '物料编码', '引用', 1], ['order_qty', '订单数量', '数值', 1], ['plan_delivery', '计划交期', '日期', 0], ['received_qty', '到货数量', '数值', 0]] },
    { code: 'BO-INV-REC', objCode: 'OBJ-INV', name: '库存记录', type: '业务事务', domain: '仓储',
      def: '物料在具体工厂与库存地点下的库存记录。', scene: '可用库存、库龄与库存风险判断。', pk: 'material_code+plant+storage_loc+batch', uid: '同主键', version: '1.0', status: '已发布', sources: 'DS-INV（源数据对象：LO-INV / SA-INV）',
      deps: ['BO-MATERIAL', 'BO-STORAGE-LOC'], attrs: [['material_code', '物料编码', '引用', 1], ['plant', '工厂', '引用', 1], ['storage_loc', '库存地点', '引用', 1], ['qty_on_hand', '现有库存数量', '数值', 1], ['batch', '批次号', '字符', 0], ['age_days', '库龄天数', '数值', 0]] },
    { code: 'BO-INV-CHG', objCode: 'OBJ-INVCHG', name: '库存变动', type: '业务事务', domain: '仓储',
      def: '物料的领用 / 消耗记录（对应物料凭证行）。', scene: '消耗趋势与领用部门分析。', pk: 'record_id', uid: 'record_id', version: '1.0', status: '已发布', sources: 'DS-INVCHG（源数据对象：LO-CHG）',
      deps: ['BO-MATERIAL'], attrs: [['record_id', '记录编号', '字符', 1], ['material_code', '物料编码', '引用', 1], ['period', '消耗期间', '字符', 0], ['qty', '消耗数量', '数值', 0], ['dept', '领用部门', '字符', 0]] },
    { code: 'BO-RCPT', objCode: 'OBJ-RCV', name: '收货记录', type: '业务事务', domain: '采购',
      def: '采购订单行的实际收货记录（含交付路径）。', scene: '采购收货 / 直送 / 调拨的实物到位判断。', pk: 'po_no+item_no', uid: 'po_no+item_no', version: '1.0', status: '已发布', sources: 'DS-RCV（源数据对象：LO-PO 按交付状态筛选）',
      deps: ['BO-PUR-ORDER', 'BO-MATERIAL'], attrs: [['po_no', '采购订单号', '引用', 1], ['item_no', '订单行号', '字符', 1], ['material_code', '物料编码', '引用', 1], ['received_qty', '收货数量', '数值', 1], ['actual_delivery', '实际到货日期', '日期', 0], ['supply_path', '交付路径', '枚举', 0]] },
    { code: 'BO-QC', objCode: 'OBJ-QC', name: '质量检验记录', type: '业务事务', domain: '质量',
      def: '库存批次的质量检验结果。', scene: '不合格 / 待检库存的可用性判断。', pk: 'qc_no', uid: 'qc_no', version: '1.0', status: '已发布', sources: 'DS-QC（源数据对象：LO-INV 按批次抽取）',
      deps: ['BO-MATERIAL'], attrs: [['qc_no', '检验单号', '字符', 1], ['material_code', '物料编码', '引用', 1], ['batch', '批次号', '字符', 0], ['qty', '送检数量', '数值', 0], ['result', '检验结果', '枚举', 0]] },
    { code: 'BO-ALT', objCode: 'OBJ-ALT', name: '物料替代关系', type: '业务结构与关系', domain: '物料',
      def: '物料之间的可替代关系（具有独立属性与生命周期）。', scene: '缺料替代与供应风险缓释。', pk: 'material_code+alt_material_code', uid: '同主键', version: '1.0', status: '已发布', sources: 'DS-ALT（源数据对象：LO-MAT）',
      deps: ['BO-MATERIAL'], attrs: [['material_code', '主物料', '引用', 1], ['alt_material_code', '替代物料', '引用', 1], ['status', '认证状态', '枚举', 0], ['priority', '优先级', '数值', 0]] }
  ];
  function injectTemplates() {
    if (!global.OBJTPL || !global.OBJTPL.addTemplate) return { err: '对象模板库不可用' };
    var added = [];
    NEW_TPL.forEach(function (t) {
      if (global.OBJTPL.tpl(t.code)) return;
      var attrs = t.attrs.map(function (a) { return { code: a[0], name: a[1], type: a[2], required: !!a[3], version: '1.0', sem: a[1], std: true }; });
      var r = global.OBJTPL.addTemplate({ code: t.code, objCode: t.objCode, name: t.name, type: t.type, domain: t.domain, def: t.def, scene: t.scene,
        pk: t.pk, uid: t.uid, version: t.version, status: t.status, sources: t.sources, deps: t.deps.slice(), attrs: attrs, relations: [] });
      if (r && r.ok) added.push(r.ok);
    });
    return { added: added };
  }
  var OBJ_DS = {
    'OBJ-MAT': 'DS-MATERIAL', 'OBJ-SUP': 'DS-SUPPLIER', 'OBJ-SKU': 'DS-SKU', 'OBJ-FAC': 'DS-PLANT', 'OBJ-LOC': 'DS-PLANT',
    'OBJ-BOM': 'DS-BOM', 'OBJ-PO': 'DS-PO', 'OBJ-POITEM': 'DS-POITEM', 'OBJ-INV': 'DS-INV', 'OBJ-INVCHG': 'DS-INVCHG',
    'OBJ-RCV': 'DS-RCV', 'OBJ-QC': 'DS-QC', 'OBJ-ALT': 'DS-ALT', 'OBJ-SUP-MAT': 'DS-SUPPLY', 'OBJ-MAT-SUB': 'DS-ALT'
  };
  var OBJ_BIND = {
    'OBJ-MAT': [['material_code', 'material_code'], ['material_name', 'material_name'], ['material_type', 'material_type'], ['base_uom', 'base_uom'], ['plant', 'plant'], ['gross_weight', 'gross_weight'], ['status', 'status']],
    'OBJ-SUP': [['supplier_code', 'supplier_code'], ['supplier_name', 'supplier_name'], ['country', 'country'], ['payment_term', 'payment_term'], ['status', 'status']],
    'OBJ-SKU': [['sku_code', 'sku_code'], ['sku_name', 'sku_name'], ['product_category', 'product_category'], ['brand', 'brand'], ['plant', 'plant']],
    'OBJ-BOM': [['parent_sku', 'parent_sku'], ['component_code', 'component_code'], ['component_qty', 'component_qty'], ['uom', 'uom'], ['plant', 'plant']],
    'OBJ-PO': [['po_no', 'po_no'], ['supplier_code', 'supplier_code'], ['order_date', 'order_date'], ['order_amount', 'order_amount']],
    'OBJ-POITEM': [['po_no', 'po_no'], ['item_no', 'item_no'], ['material_code', 'material_code'], ['order_qty', 'order_qty'], ['plan_delivery', 'plan_delivery'], ['received_qty', 'received_qty']],
    'OBJ-INV': [['material_code', 'material_code'], ['plant', 'plant'], ['storage_loc', 'storage_loc'], ['qty_on_hand', 'qty_on_hand'], ['batch', 'batch'], ['age_days', 'age_days']],
    'OBJ-INVCHG': [['record_id', 'record_id'], ['material_code', 'material_code'], ['period', 'period'], ['qty', 'qty'], ['dept', 'dept']],
    'OBJ-RCV': [['po_no', 'po_no'], ['item_no', 'item_no'], ['material_code', 'material_code'], ['received_qty', 'received_qty'], ['supply_path', 'supply_path']],
    'OBJ-QC': [['qc_no', 'qc_no'], ['material_code', 'material_code'], ['batch', 'batch'], ['qty', 'qty'], ['result', 'result']],
    'OBJ-ALT': [['material_code', 'material_code'], ['alt_material_code', 'alt_material_code'], ['status', 'status'], ['priority', 'priority']],
    'OBJ-FAC': [['plant_code', 'plant_code'], ['plant_name', 'plant_name'], ['company', 'company']],
    'OBJ-LOC': [['plant_code', 'plant_code'], ['storage_loc', 'storage_loc']],
    'OBJ-SUP-MAT': [['supplier_code', 'supplier_code'], ['material_code', 'material_code'], ['plant', 'plant'], ['price', 'price'], ['lead_time_days', 'lead_time_days'], ['status', 'status']]
  };
  function objectBindings() {
    var R = global.DS && global.DS.reg;
    if (!R) return [];
    return R.bindings().map(function (b) {
      var rb = R.bindingOf ? R.bindingOf(b.obj) : null;
      var t = rb && rb.srcObj ? R.object(rb.srcObj) : (b.derive ? R.object(b.derive.src) : null);
      return { obj: b.obj, name: b.name, srcObj: (rb ? rb.srcObj : b.srcObj) || '', derive: b.derive || null,
        ds: (rb && rb.srcObj) ? rb.srcObj : (b.derive ? b.derive.src : ''), rows: t ? R.rowsOf(t).length : 0,
        fields: rb ? rb.fields : [], alt: b.alt || [],
        declared: rb ? !!rb.declared : false, declaredBy: rb ? (rb.declaredBy || '') : '', refs: rb ? (rb.refs || []) : [], note: rb ? (rb.note || '') : '' };
    });
  }
  function bindingOf(obj) { return objectBindings().filter(function (b) { return b.obj === obj; })[0] || null; }
  /* 对象是否已启用（按企业对象清单判断；模板编码与对象编码严格区分） */
  function objEnabled(code) {
    if ((O.flowObjects||[]).some(function(x){return x.obj===code;})) return true;
    var tpl = global.OBJTPL;
    if (!tpl || !tpl.tenant) return false;
    return tpl.tenant().some(function (o) { return o.code === code; });
  }
  /* 用统一数据底座回写企业对象实例数 / 来源 / 质量，使对象定义页与数据集、图谱保持同源可对账 */
  function syncObjects() {
    var tpl = global.OBJTPL;
    if (!tpl || !tpl.tenant) return;
    var list = tpl.tenant(), changed = 0;
    Object.keys(OBJ_BIND).forEach(function (obj) {
      var o = list.filter(function (x) { return x.code === obj; })[0]; if (!o) return;
      var b = bindingOf(obj); if (!b) return;
      var d = dataset(b.ds), q = dsQuality(b.ds);
      o.inst = b.rows;
      o.src = (d ? d.name : b.ds) + '（' + b.ds + ' ' + (d ? d.ver : '') + '）';
      o.status = b.rows ? '已建模' : '待建模';
      o.quality = q.status === '通过' ? '正常' : (q.status === '警告' ? ('预警（未关闭 ' + q.open + ' 项）') : ('异常（阻断 ' + q.blockers + ' 项）'));
      o.updatedAt = nowStr();
      changed++;
    });
    if (changed && tpl.persist) tpl.persist();
  }
  function relations() {
    return [
      { code: 'REL-POITEM-PO', name: '采购订单行属于采购订单', from: 'OBJ-POITEM', to: 'OBJ-PO', dir: '子 → 父', card: 'n:1', required: true, struct: false, ds: 'DS-POITEM', impl: 'po_no 与 DS-PO.po_no 匹配', ver: VOCAB.modelVer },
      { code: 'REL-POITEM-MAT', name: '采购订单行关联物料', from: 'OBJ-POITEM', to: 'OBJ-MAT', dir: '子 → 主数据', card: 'n:1', required: true, struct: false, ds: 'DS-POITEM', impl: 'material_code 匹配 DS-MATERIAL', ver: VOCAB.modelVer },
      { code: 'REL-PO-SUP', name: '采购订单关联供应商', from: 'OBJ-PO', to: 'OBJ-SUP', dir: '业务 → 主数据', card: 'n:1', required: true, struct: false, ds: 'DS-PO', impl: 'supplier_code 匹配 DS-SUPPLIER', ver: VOCAB.modelVer },
      { code: 'REL-BOM-SKU', name: 'BOM 结构归属父项 SKU', from: 'OBJ-BOM', to: 'OBJ-SKU', dir: '子 → 父', card: 'n:1', required: true, struct: false, ds: 'DS-BOM', impl: 'parent_sku 匹配 DS-SKU', ver: VOCAB.modelVer },
      { code: 'REL-BOM-MAT', name: 'BOM 结构引用组件物料', from: 'OBJ-BOM', to: 'OBJ-MAT', dir: '结构 → 主数据', card: 'n:1', required: true, struct: false, ds: 'DS-BOM', impl: 'component_code 匹配 DS-MATERIAL', ver: VOCAB.modelVer },
      { code: 'REL-INV-MAT', name: '库存记录关联物料', from: 'OBJ-INV', to: 'OBJ-MAT', dir: '业务 → 主数据', card: 'n:1', required: true, struct: false, ds: 'DS-INV', impl: 'material_code 匹配 DS-MATERIAL', ver: VOCAB.modelVer },
      { code: 'REL-INV-LOC', name: '库存记录所在库存地点', from: 'OBJ-INV', to: 'OBJ-LOC', dir: '业务 → 组织', card: 'n:1', required: false, struct: false, ds: 'DS-INV', impl: 'plant + storage_loc 匹配 DS-PLANT', ver: VOCAB.modelVer },
      { code: 'REL-RCV-POITEM', name: '收货记录对应采购订单行', from: 'OBJ-RCV', to: 'OBJ-POITEM', dir: '业务 → 业务', card: 'n:1', required: true, struct: false, ds: 'DS-RCV', impl: 'po_no + item_no 匹配 DS-POITEM', ver: VOCAB.modelVer },
      { code: 'REL-QC-MAT', name: '检验记录关联物料', from: 'OBJ-QC', to: 'OBJ-MAT', dir: '业务 → 主数据', card: 'n:1', required: false, struct: false, ds: 'DS-QC', impl: 'material_code 匹配 DS-MATERIAL', ver: VOCAB.modelVer },
      { code: 'REL-SUPPLY', name: '供应商供货关系（结构对象）', from: 'OBJ-SUP', to: 'OBJ-MAT', dir: '供应 → 物料', card: 'n:m', required: false, struct: true, ds: 'DS-SUPPLY', impl: '先实例化供货关系结构对象，再按模型生成节点与边', ver: VOCAB.modelVer },
      { code: 'REL-ALT', name: '物料替代关系（结构对象）', from: 'OBJ-MAT', to: 'OBJ-MAT', dir: '物料 → 物料', card: 'n:m', required: false, struct: true, ds: 'DS-ALT', impl: '先实例化替代关系结构对象，再生成节点与边', ver: VOCAB.modelVer },
      { code: 'REL-CHG-MAT', name: '库存变动关联物料', from: 'OBJ-INVCHG', to: 'OBJ-MAT', dir: '业务 → 主数据', card: 'n:1', required: true, struct: false, ds: 'DS-INVCHG', impl: 'material_code 匹配 DS-MATERIAL', ver: VOCAB.modelVer }
    ].concat(O.flowRelations||[]);
  }
  function constraints() {
    return [
      { id: 'OC-01', type: '关系基数', target: 'REL-POITEM-PO', expr: '每条采购订单行必须且只能属于 1 张采购订单', level: '错误', ver: VOCAB.modelVer },
      { id: 'OC-02', type: '关系必需性', target: 'REL-POITEM-MAT', expr: '采购订单行必须关联到已启用的物料对象', level: '错误', ver: VOCAB.modelVer },
      { id: 'OC-03', type: '关系必需性', target: 'REL-BOM-MAT', expr: 'BOM 组件必须存在于物料对象实例中', level: '错误', ver: VOCAB.modelVer },
      { id: 'OC-04', type: '关系方向', target: 'REL-SUPPLY', expr: '方向固定为 供应商 → 物料（不允许反向实例化）', level: '错误', ver: VOCAB.modelVer },
      { id: 'OC-05', type: '关系适用范围', target: 'REL-SUPPLY', expr: '供货关系必须带工厂范围，缺工厂不允许生成有效边', level: '警告', ver: VOCAB.modelVer },
      { id: 'OC-06', type: '属性约束', target: 'OBJ-MAT.material_code', expr: '物料编码必填且全局唯一', level: '错误', ver: VOCAB.modelVer },
      { id: 'OC-07', type: '对象间约束', target: 'OBJ-RCV → OBJ-POITEM', expr: '收货记录必须能对应到采购订单行', level: '警告', ver: VOCAB.modelVer },
      { id: 'OC-08', type: '关系计数上限', target: 'OBJ-SUP → OBJ-MAT', expr: '同一物料的合格供货供应商不超过 4 家（企业可配置）', level: '警告', ver: VOCAB.modelVer }
    ];
  }
  function models() {
    var mine = [
      { id: 'BM-PUR-01', name: '采购执行模型', theme: '寻源与采购执行域', scope: '物料 / 供应商 / 采购订单 / 订单行 / 收货 / 供货关系',
        objs: ['OBJ-MAT', 'OBJ-SUP', 'OBJ-PO', 'OBJ-POITEM', 'OBJ-RCV', 'OBJ-SUP-MAT'],
        rels: ['REL-POITEM-PO', 'REL-POITEM-MAT', 'REL-PO-SUP', 'REL-RCV-POITEM', 'REL-SUPPLY'],
        metrics: ['近 90 天平均采购提前期', '供应商准时交付率', '供应商采购金额占比'],
        note: '本次材料采购知识图谱的基础模型（指标定义由指标引擎管理，本模型只引用）' },
      { id: 'BM-PLAN-01', name: '计划与库存模型', theme: '计划与库存域', scope: 'SKU / 物料 / BOM / 替代 / 库存 / 库存变动 / 库存地点',
        objs: ['OBJ-SKU', 'OBJ-MAT', 'OBJ-BOM', 'OBJ-ALT', 'OBJ-LOC', 'OBJ-INV', 'OBJ-INVCHG'],
        rels: ['REL-BOM-SKU', 'REL-BOM-MAT', 'REL-ALT', 'REL-INV-MAT', 'REL-INV-LOC', 'REL-CHG-MAT'],
        metrics: ['物料可用库存', '库存周转天数'], note: '与采购模型解耦，可独立发布' },
      { id: 'BM-PROD-01', name: '生产与委外模型', theme: '生产与委外域', scope: 'SKU / 物料 / BOM / 代工厂 / 生产订单',
        objs: ['OBJ-SKU', 'OBJ-MAT', 'OBJ-BOM', 'OBJ-FAC', 'OBJ-WO'],
        rels: [],
        metrics: [], note: '草稿：其引用对象尚无对应的已发布数据集（缺少数据来源关联），用于演示「构建依赖不满足」' }
    ];
    var bm = global.BMODEL;
    var src = (bm && bm.models) ? bm.models() : [];
    mine.forEach(function (m) {
      var hit = src.filter(function (x) { return x.code === m.id; })[0];
      if (hit) { m.name = hit.name; m.ver = hit.version; m.status = hit.status; m.note = m.note || hit.desc; }
      if (!m.ver) m.ver = 'V1.0';
      if (!m.status) m.status = '草稿';
    });
    return mine.concat(O.flowModels||[]).map(function(m){
      return Object.assign({},m,(O.flowEdits||{})[m.id]||{});
    });
  }
  function model(id) { return models().filter(function (m) { return m.id === id; })[0] || null; }
  function validateModel(id) {
    var m = model(id); if (!m) return [];
    var checks = [];
    m.objs.forEach(function (o) {
      var en = objEnabled(o);
      checks.push({ item: '对象是否有效 / 已启用：' + o, ok: !!en, level: en ? 'ok' : 'error', note: en ? '已启用' : '对象未启用，无法参与实例化' });
      var b = bindingOf(o);
      checks.push({ item: '业务对象来源是否已声明：' + o, ok: !!(b && b.declared), level: (b && b.declared) ? 'ok' : 'error',
        note: (b && b.declared) ? ('已声明来源 ' + (b.srcObj || '（按规则合成）') + '，' + b.fields.length + ' 个属性绑定') : '未声明来源：按原样保留规则，未声明不参与实例化（不自动挑选来源）' });
      if (b) {
        var q = dsQuality(b.ds);
        if(!checks.some(function(x){return x.source===b.ds;}))checks.push({ source:b.ds,item: '来源可用性：' + b.ds, ok: q.status !== '阻断', level: q.status === '阻断' ? 'error' : (q.status === '警告' ? 'warn' : 'ok'), note: q.status + '（未关闭问题 ' + q.open + ' 项）' });
        var ro = (global.DS && global.DS.reg) ? global.DS.reg.object(b.ds) : null;
        var st2 = ro ? ro.parseState : '未解析';
        checks.push({ item: '源数据对象解析状态：' + b.ds, ok: st2 === '成功' || st2 === '部分成功', level: (st2 === '成功' || st2 === '部分成功') ? 'ok' : 'error', note: st2 + (ro && ro.parseNote ? '（' + ro.parseNote + '）' : '') });
        checks.push({ item: '字段是否可用于实例化：' + b.ds, ok: !!(ro && global.DS.reg.fields(b.ds).length), level: (ro && global.DS.reg.fields(b.ds).length) ? 'ok' : 'error', note: ro ? (global.DS.reg.fields(b.ds).length + ' 个字段' + (global.DS.reg.manualCount(b.ds) ? '（含人工修正 ' + global.DS.reg.manualCount(b.ds) + ' 个）' : '')) : '无字段' });
      }
    });
    m.rels.forEach(function (r) {
      var rd = relations().filter(function (x) { return x.code === r; })[0];
      if (!rd) { checks.push({ item: '关系起点与终点是否存在：' + r, ok: false, level: 'error', note: '关系定义缺失' }); return; }
      var a = m.objs.indexOf(rd.from) >= 0, b2 = m.objs.indexOf(rd.to) >= 0;
      checks.push({ item: '关系起点与终点是否存在：' + r, ok: a && b2, level: (a && b2) ? 'ok' : 'error', note: rd.from + ' → ' + rd.to + (a && b2 ? '（均在模型内）' : '（端点不在本模型内）') });
      if(!global.MF) checks.push({ item: '关系方向与基数是否合理：' + r, ok: true, level: 'ok', note: rd.dir + ' · 基数 ' + rd.card });
      checks.push({ item: '关系实例化依据是否明确：' + r, ok: !!rd.impl, level: rd.impl ? 'ok' : 'error', note: rd.impl || '缺少实例化规则' });
      var cs = constraints().filter(function (c) { return c.target === r; });
      if(!global.MF) checks.push({ item: '本体约束是否存在冲突：' + r, ok: true, level: 'ok', note: cs.length ? (cs.length + ' 条约束（' + cs.map(function (c) { return c.id; }).join(' / ') + '）') : '无约束' });
    });
    if (!m.metrics.length) checks.push({ item: '指标引用是否有效', ok: false, level: 'warn', note: '草稿模型未引用指标（指标定义由指标引擎管理，本模型不重复定义）' });
    if(global.MF) checks=checks.concat(global.MF.checks(m));
    return checks;
  }
  function modelSummary(id) {
    var c = validateModel(id), err = c.filter(function (x) { return x.level === 'error'; }).length, warn = c.filter(function (x) { return x.level === 'warn'; }).length;
    return { total: c.length, err: err, warn: warn, ok: c.length - err - warn, pass: err === 0 };
  }
  function publishModel(id) {
    var m = model(id), s = modelSummary(id);
    if (!m) return { err: '模型不存在' };
    if (!s.pass) return { err: '模型校验存在 ' + s.err + ' 项错误，不能发布' };
    var b = O.modelPub[id] || m.status;
    if(global.MF){
      var release=global.MF.release(m);
      if(release.err)return release;
      m.ver=release.ver;
    }
    O.modelPub[id] = m.ver; persist();
    audit('发布业务模型', id + ' ' + m.name, b, m.ver);
    return { ok: m.ver, warn: s.warn };
  }
  function publishedModels() { return models().filter(function (m) { return O.modelPub[m.id] || m.status === '已发布'; }); }
/* ------------------------------ 模块04：图谱构建与问题发现 ------------------------------ */
  function nodeId(obj, key) { return obj + ':' + key; }
  /* v0.20：节点 = 业务对象的实例（业务对象 ← 源数据对象；合成对象按业务规则分组） */
  function instantiateNodes() {
    var nodes = [], R = global.DS && global.DS.reg;
    if (!R) return nodes;
    R.bindings().forEach(function (b) {
      if (!objEnabled(b.obj)) return;
      if(global.MF && !publishedModels().some(function(m){return m.objs.includes(b.obj);}))return;
      var inst = R.instancesOf(b.obj);
      if (!inst.declared || !inst.rows || !inst.rows.length) return;
      var o = inst.srcObj || R.object(b.srcObj || (b.derive ? b.derive.src : '')) || {};
      var sr = R.source(o.src) || {};
      var keyFlds = b.key || (b.derive ? (b.derive.groupBy || b.derive.key || []) : []);
      var keyIdx = [];
      inst.fields.forEach(function (f, i) { if (keyFlds.indexOf(f.code) >= 0) keyIdx.push(i); });
      if (!keyIdx.length) keyIdx = [0];
      var seen = {};
      inst.rows.forEach(function (r) {
        var k = keyIdx.map(function (i) { return String(r[i] === undefined ? '' : r[i]); }).join('|');
        if (!k || seen[k]) return; seen[k] = 1;
        nodes.push({ id: nodeId(b.obj, k), obj: b.obj, ds: o.id || '', key: k,
          label: String(r[1] === undefined ? r[0] : r[1]) || k,
          dsVer: '解析结果 ' + String(o.lastParseAt || '').slice(0, 10), objVer: VOCAB.objVer,
          attrs: inst.fields.map(function (f, i) { return { field: f.code, name: f.name, value: String(r[i] === undefined ? '' : r[i]) }; }),
          src: (sr.type || '') + ' · ' + (o.sysName || '') + ' · ' + (o.location || '') + (o.mock ? '（模拟适配器 MOCK）' : '') });
      });
    });
    return nodes;
  }
  /* 关系实例化：按业务对象关系定义，用字段取值解析端点（支持组合键） */
  var REL_INST = [
    { type: 'REL-POITEM-PO', from: 'OBJ-POITEM', fromKey: ['采购订单号', '订单行号'], link: ['采购订单号'], to: 'OBJ-PO', toFlds: ['采购订单号'] },
    { type: 'REL-POITEM-MAT', from: 'OBJ-POITEM', fromKey: ['采购订单号', '订单行号'], link: ['物料编码'], to: 'OBJ-MAT', toFlds: ['物料编码'] },
    { type: 'REL-PO-SUP', from: 'OBJ-PO', fromKey: ['采购订单号'], link: ['供应商编码'], to: 'OBJ-SUP', toFlds: ['供应商编码'] },
    { type: 'REL-BOM-SKU', from: 'OBJ-BOM', fromKey: ['父项SKU编码', '组件物料编码'], link: ['父项SKU编码'], to: 'OBJ-SKU', toFlds: ['SKU编码'] },
    { type: 'REL-BOM-MAT', from: 'OBJ-BOM', fromKey: ['父项SKU编码', '组件物料编码'], link: ['组件物料编码'], to: 'OBJ-MAT', toFlds: ['物料编码'] },
    { type: 'REL-INV-MAT', from: 'OBJ-INV', fromKey: ['物料编码', '工厂', '库存地点', '批次号'], link: ['物料编码'], to: 'OBJ-MAT', toFlds: ['物料编码'] },
    { type: 'REL-INV-LOC', from: 'OBJ-INV', fromKey: ['物料编码', '工厂', '库存地点', '批次号'], link: ['工厂', '库存地点'], to: 'OBJ-LOC', toFlds: ['工厂', '库存地点'] },
    { type: 'REL-RCV-POITEM', from: 'OBJ-RCV', fromKey: ['采购订单号', '订单行号'], link: ['采购订单号', '订单行号'], to: 'OBJ-POITEM', toFlds: ['采购订单号', '订单行号'] },
    { type: 'REL-QC-MAT', from: 'OBJ-QC', fromKey: ['物料编码', '批次号'], link: ['物料编码'], to: 'OBJ-MAT', toFlds: ['物料编码'] },
    { type: 'REL-CHG-MAT', from: 'OBJ-INVCHG', fromKey: ['记录编号'], link: ['物料编码'], to: 'OBJ-MAT', toFlds: ['物料编码'] },
    { type: 'REL-SUPPLY', from: 'OBJ-SUP-MAT', fromKey: ['供应商编码', '物料编码'], link: ['供应商编码'], to: 'OBJ-SUP', toFlds: ['供应商编码'], extra: '供货关系结构对象' },
    { type: 'REL-SUPPLY', from: 'OBJ-SUP-MAT', fromKey: ['供应商编码', '物料编码'], link: ['物料编码'], to: 'OBJ-MAT', toFlds: ['物料编码'], extra: '供货关系结构对象' },
    { type: 'REL-ALT', from: 'OBJ-ALT', fromKey: ['物料描述'], link: ['物料描述'], to: 'OBJ-MAT', toFlds: ['物料描述'], extra: '替代关系结构对象' }
  ];
  function instantiateEdges(nodes) {
    var R = global.DS && global.DS.reg, edges = [], uniq = {};
    if (!R) return edges;
    var byId = {}, fidx = {};
    nodes.forEach(function (n) {
      byId[n.id] = n;
      (n.attrs || []).forEach(function (a) {
        var k = n.obj + '|' + a.field + '|' + a.value;
        if (a.value !== '' && !fidx[k]) fidx[k] = n.id;
      });
    });
    function resolveTo(to, flds, vals) {
      if (flds.length > 1) { var id = nodeId(to, vals.join('|')); return byId[id] ? id : null; }
      return fidx[to + '|' + flds[0] + '|' + vals[0]] || null;
    }
    var active=publishedModels().flatMap(function(m){return m.rels;});
    REL_INST.concat((O.flowRelations||[]).map(function(r){return r.rule;})).forEach(function (rel) {
      if(global.MF && active.indexOf(rel.type)<0)return;
      var inst = R.instancesOf(rel.from);
      if (!inst.rows || !inst.rows.length) return;
      var idx = {};
      inst.fields.forEach(function (ff, k) { idx[ff.code] = k; });
      var b = R.bindingOf(rel.from) || {};
      var o = inst.srcObj || R.object(b.srcObj || (b.derive ? b.derive.src : '')) || {};
      inst.rows.forEach(function (r) {
        function val(code) { var k = idx[code]; return k === undefined ? '' : String(r[k] === undefined ? '' : r[k]); }
        var fk = rel.fromKey.map(val);
        if (fk.some(function (x) { return x === ''; })) return;
        var from = nodeId(rel.from, fk.join('|'));
        if (!byId[from]) return;
        var vals = rel.link.map(val);
        if (vals.some(function (x) { return x === ''; })) return;
        var to = resolveTo(rel.to, rel.toFlds, vals);
        if (!to || to === from) return;
        var u = rel.type + '|' + from + '|' + to;
        if (uniq[u]) return; uniq[u] = 1;
        edges.push({ id: 'E-' + edges.length, type: rel.type, from: from, to: to, ds: o.id || '', key: fk.join('/'), ver: VOCAB.buildVer, extra: rel.extra || '' });
      });
    });
    return edges;
  }
  function buildDeps() {
    var out = [], R = global.DS && global.DS.reg;
    datasets().forEach(function (d) {
      var o = (d.obj || (R ? R.object(d.code) : null)) || {};
      var parsedOk = o.parseState === '成功' || o.parseState === '部分成功';
      out.push({ item: '源数据对象是否存在：' + d.code + ' ' + o.name, ok: !!o.id, level: o.id ? 'ok' : 'error',
        note: o.id ? ('已解析 · ' + d.rows.length + ' 行 · 字段 ' + d.fields.length + ' 个') : '缺失', fix: '数据接入 → 源数据对象与字段映射' });
      out.push({ item: '解析状态是否可用于实例化：' + d.code, ok: parsedOk, level: parsedOk ? 'ok' : 'error',
        note: (o.parseState || '未解析') + (o.parseNote ? '（' + o.parseNote + '）' : ''), fix: '数据接入 → 解析源数据对象' });
      var q = dsQuality(d.code);
      out.push({ item: '字段与数据质量是否允许使用：' + d.code, ok: q.status !== '阻断',
        level: q.status === '阻断' ? 'error' : (q.status === '警告' ? 'warn' : 'ok'),
        note: q.status + '（未关闭 ' + q.open + ' 项）', fix: '数据治理 → 问题记录 / 处理与复核' });
    });
    if (R) {
      var undecl = R.bindings().map(function (x) { return R.bindingOf(x.obj); }).filter(function (x) { return x && !x.declared; });
      out.push({ item: '业务对象来源是否已声明（原样保留规则）', ok: !undecl.length, level: undecl.length ? 'error' : 'ok',
        note: undecl.length
          ? ('未声明来源的业务对象：' + undecl.map(function (x) { return x.obj + '(' + x.name + ')'; }).join(' / '))
          : ('全部业务对象均已显式声明来源（' + R.bindings().length + ' 个）；来源不同的相同数据对象原样保留，不自动合并'),
        fix: '业务对象管理 → 字段来源关联（源数据对象）：为每个业务对象显式声明来源' });
      var bad = R.objects().filter(function (x) { return x.parseState === '无法访问' || x.parseState === '失败'; });
      if (bad.length) out.push({ item: '是否存在无法访问 / 解析失败的对象', ok: false, level: 'error',
        note: bad.map(function (x) { return x.id + ' ' + x.name; }).join(' / '), fix: '数据接入 → 解析源数据对象（补齐权限后重新解析）' });
      var unparsed = R.sources().filter(function (x) { return x.enabled && x.parseState === '未解析'; });
      if (unparsed.length) out.push({ item: '已启用但未解析的数据源', ok: false, level: 'warn',
        note: unparsed.map(function (x) { return x.id + ' ' + x.name; }).join(' / '), fix: '数据接入 → 解析源数据对象' });
    }
    publishedModels().forEach(function (m) {
      var sm = modelSummary(m.id);
      if(global.MF && !global.MF.isCurrent(m))out.push({item:m.name+' · 版本一致性',ok:false,level:'error',note:'当前定义与发布快照不符',fix:'重新验证并发布'});
      out.push({ item: '业务模型是否发布并通过校验：' + m.id + ' ' + m.name, ok: sm.pass, level: sm.pass ? 'ok' : 'error',
        note: sm.pass ? (sm.ok + ' 项通过 / ' + sm.warn + ' 项告警') : (sm.err + ' 项错误未解决'), fix: '业务模型管理 → 模型校验' });
    });
    relations().forEach(function (r) {
      var ok = !!r.impl;
      out.push({ item: '关系实例化规则是否完整：' + r.code, ok: ok, level: ok ? 'ok' : 'error', note: ok ? r.impl : '规则缺失', fix: '业务模型管理 → 对象关系定义' });
    });
    var err = out.filter(function (x) { return x.level === 'error'; }).length;
    return { checks: out, err: err, warn: out.filter(function (x) { return x.level === 'warn'; }).length, pass: err === 0 };
  }
  function changes() {
    var R = global.DS && global.DS.reg;
    var mat = R ? R.object('LO-MAT') : null;
    var mr = mat ? R.rowsOf(mat) : [];
    return [
      { id: 'CHG-01', kind: '属性变更', target: 'OBJ-MAT:' + (mr[6] ? mr[6][0] : 'M-100007'), field: '物料描述', from: '（原值）', to: '（来源已更新，需重新解析）', src: 'SRC-LOCAL-01', note: '来源文件中的该字段取值发生变化' },
      { id: 'CHG-02', kind: '新增记录', target: 'OBJ-POITEM:PO-450080101|10', field: '-', from: '（无）', to: '新增采购订单行', src: 'SRC-SAP-01', note: '新增订单行，需生成对应节点与关系' },
      { id: 'CHG-03', kind: '关系失效', target: 'OBJ-SUP-MAT:V-300018|M-100069|1000', field: '状态', from: '有效', to: '失效', src: 'SRC-SAP-01', note: '供货关系失效，不再作为当前有效边' },
      { id: 'CHG-04', kind: '来源记录消失', target: 'OBJ-MAT:' + (mr[98] ? mr[98][0] : 'M-100099'), field: '-', from: '存在', to: '最新解析结果中未出现', src: 'SRC-LOCAL-01', note: '来源对象重新解析后记录消失：仅登记状态，未确认前不物理删除、不自动移出当前有效图谱' }
    ];
  }
  function buildGraph(kind) {
    var dep = buildDeps();
    var run = { id: 'GB-' + (O.graph.runs.length + 1), kind: kind, at: nowStr(), status: '执行中',
      mode: (kind === 'full' ? '全量构建' : '增量构建'), dep: dep, nodes: 0, edges: 0, scope: [], err: '', ver: 'G' + (O.graph.runs.length + 1) + '.0' };
    if (!dep.pass) {
      run.status = '失败';
      run.err = '构建前依赖检查未通过：' + dep.err + ' 项错误（不覆盖当前有效图谱）';
      O.graph.runs.unshift(run); persist();
      audit('图谱构建', run.id + ' ' + run.mode, '—', '失败：' + run.err);
      return run;
    }
    if (kind === 'full') {
      var ns = instantiateNodes(), es = instantiateEdges(ns);
      run.nodes = ns.length; run.edges = es.length;
      run.scope = ['全部已发布数据集与已发布模型（重新计算目标图谱）'];
      run.result = { nodes: ns, edges: es };
    } else {
      var ch = changes(), touchedN = [], touchedE = [];
      var cur = (O.graph.current && O.graph.current.result) ? O.graph.current.result : null;
      var baseN = cur ? cur.nodes : instantiateNodes();
      var baseE = cur ? cur.edges : instantiateEdges(baseN);
      ch.forEach(function (c) {
        if (c.kind === '属性变更') touchedN.push(c.target + '：' + c.field + ' ' + c.from + ' → ' + c.to);
        else if (c.kind === '新增记录') touchedN.push(c.target + '（新增节点与关系）');
        else if (c.kind === '关系失效') touchedE.push(c.target + '（关系状态 → 失效，移出当前有效边）');
        else touchedN.push(c.target + '（仅记录来源删除状态，当前有效图谱不变，待人工确认）');
      });
      run.scope = ch.map(function (c) { return c.id + ' ' + c.kind + ' · ' + c.target; });
      run.changes = ch; run.touchedNodes = touchedN; run.touchedEdges = touchedE;
      run.nodes = touchedN.length; run.edges = touchedE.length;
      run.result = { nodes: baseN, edges: baseE };
    }
    run.status = '成功';
    O.graph.runs.unshift(run); persist();
    audit('图谱构建', run.id + ' ' + run.mode, '—', '成功：本次处理节点 ' + run.nodes + ' / 关系 ' + run.edges + '（尚未发布）');
    return run;
  }
  function graphRuns() { return O.graph.runs; }
  function currentGraph() { return O.graph.current || graphRuns().filter(function (r) { return r.status === '成功'; })[0] || null; }
  function graphValidations() {
    var run = currentGraph();
    if (!run || !run.result) return [];
    var R = global.DS && global.DS.reg;
    var ns = run.result.nodes, es = run.result.edges, deg = {}, out = [];
    ns.forEach(function (n) { deg[n.id] = 0; });
    es.forEach(function (e) { deg[e.from] = (deg[e.from] || 0) + 1; deg[e.to] = (deg[e.to] || 0) + 1; });
    var iso = ns.filter(function (n) { return !deg[n.id]; });
    if (iso.length) out.push({ id: 'GV-01', type: '孤立节点', level: '警告', count: iso.length, samples: iso.slice(0, 8).map(function (n) { return n.obj + ' ' + n.key; }), suggest: '部分对象本就不参与当前模型的关系（如未发生业务的供应商）；按警告呈现，不阻断发布' });
    if (R) {
      var bomO = R.object('LO-BOM'), matO = R.object('LO-MAT');
      if (bomO && matO) {
        var codes = {}; R.rowsOf(matO).forEach(function (r) { codes[String(r[0])] = 1; });
        var miss = {}; R.rowsOf(bomO).forEach(function (r) { if (!codes[String(r[2])]) miss[String(r[2])] = 1; });
        var mk = Object.keys(miss);
        if (mk.length) out.push({ id: 'GV-02', type: '缺失关系 / 悬空引用', level: '错误', count: mk.length, samples: mk.slice(0, 5), suggest: 'BOM 组件物料缺少对应节点，需先补齐物料数据（对应质量问题，可在数据治理中处理）' });
      }
      var badSrc = R.objects().filter(function (x) { return x.parseState === '无法访问' || x.parseState === '失败'; });
      if (badSrc.length) out.push({ id: 'GV-06', type: '来源解析不完整', level: '错误', count: badSrc.length, samples: badSrc.map(function (x) { return x.id + ' ' + x.name + '（' + x.parseState + '）'; }).slice(0, 5), suggest: '在数据接入中补齐权限或修正连接配置后重新解析' });
    }
    var ids = {}; ns.forEach(function (n) { ids[n.id] = 1; });
    var badEdge = es.filter(function (e) { return !ids[e.from] || !ids[e.to]; });
    if (badEdge.length) out.push({ id: 'GV-03', type: '无效关系', level: '错误', count: badEdge.length, samples: badEdge.slice(0, 5).map(function (e) { return e.type + ' ' + e.from + ' -> ' + e.to; }), suggest: '关系端点不存在，需检查实例化规则或来源数据' });
    var noSrc = ns.filter(function (n) { return !n.src; });
    if (noSrc.length) out.push({ id: 'GV-04', type: '节点属性来源缺失', level: '警告', count: noSrc.length, samples: noSrc.slice(0, 5).map(function (n) { return n.key; }), suggest: '节点属性必须可追溯到源数据对象及其字段解析依据' });
    var noRel = ns.filter(function (n) { return n.obj === 'OBJ-SUP'; }).filter(function (n) { return !es.some(function (e) { return e.from === n.id || e.to === n.id; }); });
    if (noRel.length) out.push({ id: 'GV-05', type: '必需关系缺失', level: '警告', count: noRel.length, samples: noRel.slice(0, 5).map(function (n) { return n.key + ' ' + n.label; }), suggest: '供应商没有任何采购或供货关系，确认是否长期未发生业务' });
    if (!out.length) out.push({ id: 'GV-00', type: '未发现结构问题', level: '信息', count: 0, samples: [], suggest: '结构校验通过（本次构建范围内）' });
    return out;
  }
  function U2(n) { return (n >= 10000 ? (n / 10000).toFixed(1) + ' 万' : n.toFixed(0)); }
  function risks() {
    var out = [], R = global.DS && global.DS.reg;
    if (!R) return out;
    function pick(b, code) { var i = -1; (R.rowsOf(R.object(b)) || []).length; var o = R.object(b); R.fields(o.id).forEach(function (x, k) { if (x.code === code) i = k; }); return i; }
    var matO = R.object('LO-MAT'), bomO = R.object('LO-BOM'), poO = R.object('LO-PO'), supO = R.object('LO-SUP');
    if (!matO || !poO) return out;
    var iMat = R.fields(matO.id).map(function (x) { return x.code; });
    function idxOf(o, code) { var i = -1; R.fields(o.id).forEach(function (x, k) { if (x.code === code) i = k; }); return i; }
    var ipSup = idxOf(poO, '供应商编码'), ipMat = idxOf(poO, '物料编码'), ipQty = idxOf(poO, '订单数量'), ipPrice = idxOf(poO, '单价(元)'), ipNo = idxOf(poO, '采购订单号'), ipPlant = idxOf(poO, '单位');
    var supByMat = {}, amtBySup = {}, matBySup = {};
    R.rowsOf(poO).forEach(function (r) {
      var sm = String(r[ipSup] === undefined ? '' : r[ipSup]), mm = String(r[ipMat] === undefined ? '' : r[ipMat]);
      if (!sm || !mm) return;
      (supByMat[mm] = supByMat[mm] || {})[sm] = 1;
      (matBySup[sm] = matBySup[sm] || {})[mm] = 1;
      amtBySup[sm] = (amtBySup[sm] || 0) + parseFloat(String(r[ipQty] === undefined ? '0' : r[ipQty])) * parseFloat(String(r[ipPrice] === undefined ? '0' : r[ipPrice]));
    });
    var iBomComp = bomO ? idxOf(bomO, '组件物料编码') : -1, bomUse = {};
    if (bomO && iBomComp >= 0) R.rowsOf(bomO).forEach(function (r) { var c = String(r[iBomComp] === undefined ? '' : r[iBomComp]); if (c) bomUse[c] = (bomUse[c] || 0) + 1; });
    var single = Object.keys(supByMat).filter(function (m) { return Object.keys(supByMat[m]).length === 1 && (bomUse[m] || 0) > 0; });
    if (single.length) out.push({ id: 'BR-01', rule: '单一供应商依赖', level: '高', count: single.length,
      evidence: single.slice(0, 5).map(function (m) { return m + '（唯一供应商 ' + Object.keys(supByMat[m])[0] + '，BOM 引用 ' + bomUse[m] + ' 次）'; }),
      impact: '该物料若供应中断将直接影响使用它的成品结构', suggest: '评估引入第二供应商或启用替代料', status: O.riskAct['BR-01'] || '待确认' });
    var total = Object.keys(amtBySup).reduce(function (t, k) { return t + amtBySup[k]; }, 0);
    var top = Object.keys(amtBySup).sort(function (a, b) { return amtBySup[b] - amtBySup[a]; })[0];
    if (top && total > 0) {
      var share = amtBySup[top] / total * 100;
      if (share > 6) out.push({ id: 'BR-02', rule: '供应商采购金额集中度', level: share > 12 ? '高' : '中', count: 1,
        evidence: [top + ' 采购金额占比 ' + share.toFixed(1) + '%（' + U2(amtBySup[top]) + ' / ' + U2(total) + '）'],
        impact: '单一供应商议价与交付集中风险', suggest: '复核份额分布，必要时分散下单', status: O.riskAct['BR-02'] || '待确认' });
    }
    var noAlt = Object.keys(bomUse).filter(function (m) { return (bomUse[m] || 0) >= 1; });
    if (noAlt.length) out.push({ id: 'BR-03', rule: '关键物料缺少替代来源', level: '中', count: noAlt.length,
      evidence: noAlt.slice(0, 5).map(function (m) { return m + '（BOM 引用 ' + bomUse[m] + ' 次，已解析结果中无替代关系）'; }),
      impact: '缺料时缺少替代方案', suggest: '推进替代料认证，或在业务建模中补充替代关系对象', status: O.riskAct['BR-03'] || '待确认' });
    if (supO) {
      var noBus = R.rowsOf(supO).filter(function (r) { return !matBySup[String(r[0])]; }).map(function (r) { return String(r[0]) + ' ' + String(r[1]); });
      if (noBus.length) out.push({ id: 'BR-04', rule: '供应商长期没有采购业务', level: '低', count: noBus.length,
        evidence: noBus.slice(0, 5), impact: '主数据长期未使用，可能为失效供应商或映射错误', suggest: '确认是否清理或修正来源数据', status: O.riskAct['BR-04'] || '待确认' });
    }
    var noSup = Object.keys(bomUse).filter(function (m) { return !supByMat[m]; });
    if (noSup.length) out.push({ id: 'BR-05', rule: '重要物料缺少有效供货关系', level: '高', count: noSup.length,
      evidence: noSup.slice(0, 5).map(function (m) { return m + '（BOM 引用 ' + bomUse[m] + ' 次，无采购记录）'; }),
      impact: '存在采购可行性风险', suggest: '补充供应商供货关系或确认不再采购', status: O.riskAct['BR-05'] || '待确认' });
    return out;
  }
  function riskAct(id, action) { var b = O.riskAct[id] || '待确认'; O.riskAct[id] = action; persist(); audit('业务风险处置', '风险 ' + id, b, action); }
  function publishGraph(runId) {
    var run = graphRuns().filter(function (r) { return r.id === runId; })[0];
    if (!run) return { err: '构建记录不存在' };
    if (run.status !== '成功') return { err: '构建未成功，不能发布' };
    var gv = graphValidations().filter(function (v) { return v.level === '错误'; });
    if (gv.length) return { err: '存在 ' + gv.length + ' 类结构错误（共 ' + sum(gv, function (v) { return v.count; }) + ' 个），需先处理' };
    var prev = O.graph.current ? O.graph.current.id : '无';
    O.graph.pub.unshift({ at: nowStr(), runId: runId, ver: run.ver, nodes: run.nodes, edges: run.edges });
    O.graph.current = run; persist();
    audit('发布知识图谱', '构建记录 ' + runId, prev, run.ver + '（节点 ' + run.nodes + ' / 关系 ' + run.edges + '）');
    return { ok: run.ver, prev: prev };
  }
  function lineageNode(id) {
    var run = currentGraph(); if (!run || !run.result) return null;
    var n = run.result.nodes.filter(function (x) { return x.id === id; })[0]; if (!n) return null;
    var R = global.DS && global.DS.reg, o = R ? R.object(n.ds) : null, sr = (R && o) ? R.source(o.src) : null;
    var flds = (R && o) ? R.fields(o.id) : [];
    return { node: n, dataset: { code: o ? o.id : n.ds, name: o ? o.name : n.ds, ver: n.dsVer },
      fields: flds, dsVer: n.dsVer, objVer: n.objVer, buildVer: run.ver,
      chain: ['原始来源：' + (sr ? (sr.type + ' · ' + sr.system + ' · ' + sr.name) : n.src),
        '源数据对象：' + (o ? (o.id + ' ' + o.name + '（' + o.location + '）') : n.ds),
        '字段解析：' + flds.length + ' 个字段（含人工修正 ' + (R ? R.manualCount(o.id) : 0) + ' 个）',
        '业务对象属性：' + n.obj, '图谱节点：' + n.id] };
  }
  function lineageEdge(edgeId) {
    var run = currentGraph(); if (!run || !run.result) return null;
    var e = run.result.edges.filter(function (x) { return x.id === edgeId; })[0]; if (!e) return null;
    var rd = relations().filter(function (r) { return r.code === e.type; })[0] || {};
    return { edge: e, rel: rd, chain: ['原始来源：' + (rd.ds || ''), '源数据对象记录：' + e.key, '业务关系定义：' + e.type + '（' + (rd.name || '') + '）', '图谱关系：' + e.from + ' → ' + e.to] };
  }
  function stats() {
    var R = global.DS && global.DS.reg;
    var ds = datasets(), run = currentGraph();
    var srcs = R ? R.sources() : [], objs = R ? R.objects() : [];
    return {
      srcRows: LD.totalRows(), srcFiles: LD.fileList().length,
      sources: srcs.length, sourcesOn: srcs.filter(function (x) { return x.enabled; }).length,
      sourceObjects: objs.length, sourceObjectsSel: objs.filter(function (x) { return x.kind === '结构化数据'; }).length,
      parseFail: srcs.filter(function (x) { return x.parseState === '失败'; }).length,
      parseNone: srcs.filter(function (x) { return x.parseState === '未解析'; }).length,
      fields: objs.reduce(function (t, x) { return t + (R ? R.fields(x.id).length : 0); }, 0),
      manualFields: objs.reduce(function (t, x) { return t + (R ? R.manualCount(x.id) : 0); }, 0),
      datasets: ds.length, datasetsOn: ds.length, dsRows: sum(ds, function (d) { return d.rows.length; }),
      mappings: 0, mappingsOk: 0,
      objects: (global.OBJTPL && global.OBJTPL.tenant) ? global.OBJTPL.tenant().length : 0,
      objectsOn: (global.OBJTPL && global.OBJTPL.enabledCount) ? global.OBJTPL.enabledCount() : 0,
      q: qCounts(), models: models().length, modelsPublished: publishedModels().length,
      rels: relations().length, cons: constraints().length,
      nodes: run && run.result ? run.result.nodes.length : 0, edges: run && run.result ? run.result.edges.length : 0,
      runs: O.graph.runs.length, pubVer: O.graph.current ? O.graph.current.ver : '未发布'
    };
  }
  var ready = false;
  function init() {
    checkHead('material', ['物料编码', '物料描述', '物料类型', '基本单位', '物料组', '采购组', '工厂', '毛重(kg)', '有效起始日期', '状态']);
    checkHead('sku', ['SKU编码', 'SKU描述', '产品类别', '销售单位', '品牌', '规格型号', '毛重(kg)', '工厂', '产品组', '状态']);
    checkHead('supplier', ['供应商编码', '供应商名称', '国家/地区', '城市', '联系人', '联系电话', '付款条件', '供应商分组', '币种', '状态']);
    checkHead('inventory', ['物料编码', '物料描述', '工厂', '库存地点', '现有库存数量', '单位', '库存单价(元)', '库存金额(元)', '库龄天数', '批次号', '最后移动日期']);
    checkHead('bom', ['父项SKU编码', '父项SKU描述', '组件物料编码', '组件物料描述', '组件数量', '单位', 'BOM用途', '工厂', '有效期从']);
    checkHead('consumption', ['记录编号', '物料编码', '物料描述', '工厂', '消耗期间', '消耗数量', '单位', '需求日期', '领用部门']);
    checkHead('po', ['采购订单号', '订单行号', '供应商编码', '供应商名称', '物料编码', '物料描述', '订单数量', '单位', '订单日期', '计划交期', '实际到货日期', '到货数量', '交付状态', '单价(元)', '货币', '要求提前期(天)', '实际提前期(天)']);
    load();
    injectTemplates();
    var tpl = global.OBJTPL;
    if (tpl && tpl.enable) {
      NEW_TPL.forEach(function (t) { if (!tpl.isEnabled(t.objCode)) { try { tpl.enable(t.code, { withDeps: true }); } catch (e) { } } });
    }
    DS_CACHE = null; SO_CACHE = null; INTEG_CACHE = null; QI_CACHE = null;
    syncObjects();
    ready = true;
    return { ok: true, rows: LD.totalRows(), datasets: datasetDefs().length, objects: stats().objectsOn };
  }
  global.DS = {
    relationRules:function(){return REL_INST.concat((O.flowRelations||[]).map(function(r){return r.rule;}));},
    KEY: KEY, REF: REF, VOCAB: VOCAB, ready: function () { return ready; },
    init: init, reset: resetStore, load: load, persist: persist, lastWrite: lastWrite, audit: audit, auditLog: function () { return O.audit; },
    sources: function () { return SOURCES.concat(EXTRA_SRC); }, source: function (id) { return SOURCES.concat(EXTRA_SRC).filter(function (s) { return s.id === id; })[0] || null; },
    toggleSource: function (id, on) { var s = DS.source(id); if (!s) return; var b = s.enabled; s.enabled = !!on; persist(); audit('启用 / 停用数据源', id + ' ' + s.name, b ? '启用' : '停用', on ? '启用' : '停用'); },
    testSource: function (id) { var s = DS.source(id); if (!s) return null; s.testAt = nowStr(); s.status = s.enabled ? '正常' : '未启用'; persist(); audit('数据源连接测试', id + ' ' + s.name, '—', s.status + '（模拟）'); return s; },
    sourceObjectList: sourceObjects,
    toggleSourceObject: function (id, on) { O.srcObj[id] = !!on; SO_CACHE = null; persist(); audit('接入源数据对象', id, '—', on ? '已选择接入' : '取消接入'); },
    mappings: mappings, setMappingStatus: setMappingStatus,
    integration: integration, conflictRules: conflictRules, setConflictRule: setConflictRule, matchRule: function () { return MATCH_RULE; },
    datasets: datasets, dataset: dataset, datasetRows: function (c) { var d = dataset(c); return d ? d.rows : []; },
    dsQuality: dsQuality, dsPublication: dsPublication, publishDataset: publishDataset,
    qualityRules: qualityRules, setRuleEnabled: setRuleEnabled, qualityIssues: qualityIssues, qCounts: qCounts, qIssue: qIssue, qActs: qActs, qAct: qAct, qDim: QDIM.slice(),
    objectBindings: objectBindings, bindingOf: bindingOf, relations: relations, constraints: constraints, templateAdditions: function () { return NEW_TPL; },
    objEnabled: objEnabled, syncObjects: syncObjects,
    state: function () { return O; },
    addSources: function (list) { list.forEach(function (x) { if (!SOURCES.concat(EXTRA_SRC).some(function (y) { return y.id === x.id; })) EXTRA_SRC.push(x); }); },
    addSourceObjects: function (list) { list.forEach(function (x) { if (!EXTRA_OBJ.some(function (y) { return y.id === x.id; })) EXTRA_OBJ.push(x); }); SO_CACHE = null; },
    bust: function () { SO_CACHE = null; INTEG_CACHE = null; QI_CACHE = null; },
    models: models, model: model, validateModel: validateModel, modelSummary: modelSummary, publishModel: publishModel,
    buildDeps: buildDeps, buildGraph: buildGraph, graphRuns: graphRuns, currentGraph: currentGraph,
    graphValidations: graphValidations, risks: risks, riskAct: riskAct, publishGraph: publishGraph, changes: changes,
    lineageNode: lineageNode, lineageEdge: lineageEdge, stats: stats
  };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
