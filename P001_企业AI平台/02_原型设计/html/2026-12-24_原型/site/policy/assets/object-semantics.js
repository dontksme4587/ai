/* ============================================================================
 * v0.21 新增：数据对象配置引擎（接入边界 + 贴源语义）
 *   设计立场（按用户附件）：系统先做好、用户看结果；只在低置信度与业务选择处让用户出手。
 *     1) 自动识别 → 自动推荐 → 人工确认，三者状态严格区分，不得靠"清警告"变成已确认
 *     2) 不要求用户逐字段填写；默认展示系统已完成的工作，详细配置放详情里按需展开
 *     3) 接入边界与贴源语义只解释来源对象，不替代业务建模（不提前融合同名对象）
 *   ⚠ 演示边界：内置演示对象为前端真实解析结果，预览按真实条件过滤演示行；
 *     外围系统 / API 对象为模拟适配器结果，预览明确标注 MOCK。自然语言转条件为规则式解析，未接大模型。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var DS = global.DS;
  if (!DS || !DS.reg) { if (global.console) global.console.error('[SEM] 需要先加载 data-objects.js'); return; }
  var R = DS.reg;
  var REF = DS.REF || '2026-12-12';
  function st() { return DS.state(); }
  function S() { var s = st(); if (!s.sem) s.sem = { obj: {}, fld: {} }; return s.sem; }
  function pad(n) { return ('0' + n).slice(-2); }
  function now() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function dEq(a, b) { return String(a) === String(b); }
  /* ---------------- 知识库：SAP 技术字段名 → [中文, 语义角色, 单位/口径] ---------------- */
  var SAPD = {
    MATNR: ['物料编码', '主键/关联键', '保留前导零'], MAKTX: ['物料描述', '普通属性', ''],
    MTART: ['物料类型', '状态字段', ''], MEINS: ['基本计量单位', '单位字段', '单位字段'],
    MATKL: ['物料组', '普通属性', ''], EKGRP: ['采购组', '普通属性', ''], WERKS: ['工厂', '关联键', ''],
    LGORT: ['库存地点', '关联键', ''], BRGEW: ['毛重', '数值字段', 'kg'], ERSDA: ['创建日期', '时间字段', 'YYYYMMDD'],
    LVORM: ['删除标识', '状态字段', '源系统状态'], LOEVM: ['冻结标识', '状态字段', '源系统状态'],
    LIFNR: ['供应商编号', '主键/关联键', '保留前导零'], NAME1: ['名称', '普通属性', ''],
    LAND1: ['国家/地区代码', '普通属性', ''], ORT01: ['城市', '普通属性', ''],
    KTOKK: ['供应商账户组', '普通属性', ''], TELF1: ['联系电话', '普通属性', ''],
    ZTERM: ['付款条件', '普通属性', ''], WAERS: ['币种', '关联键', '币种字段'],
    EBELN: ['采购凭证号', '主键/关联键', ''], EBELP: ['采购凭证行项目', '主键', ''],
    MENGE: ['订单数量', '数值字段', '关联计量单位'], BEDAT: ['采购凭证日期', '时间字段', 'YYYYMMDD'],
    EINDT: ['交货日期', '时间字段', '交货日期'], WEDAT: ['实际到货日期', '时间字段', '到货日期'],
    WEMNG: ['已收货数量', '数值字段', '关联计量单位'], ELIKZ: ['交货完成标识', '状态字段', '业务状态'],
    NETPR: ['净价', '数值字段', '关联币种'], PLIFZ: ['计划交货时间', '数值字段', '天'],
    AGLTZ: ['实际交货时间', '数值字段', '天'], LABST: ['非限制使用库存', '数值字段', '关联计量单位'],
    STPRS: ['标准价格', '数值字段', '关联币种'], SALK3: ['库存金额', '数值字段', '关联币种'],
    LAGE: ['库龄天数', '数值字段', '天'], CHARG: ['批次', '关联键', ''], LAEDA: ['最后移动日期', '时间字段', ''],
    ANSPR: ['联系人', '普通属性', '']
  };
  /* 中文表头常用字段（本地文件） */
  var CND = {
    '物料编码': ['物料编码', '主键/关联键', '保留前导零'], '物料描述': ['物料描述', '普通属性', ''],
    '物料类型': ['物料类型', '状态字段', ''], '基本单位': ['基本单位', '单位字段', '单位字段'],
    '物料组': ['物料组', '普通属性', ''], '采购组': ['采购组', '普通属性', ''], '工厂': ['工厂', '关联键', ''],
    '毛重(kg)': ['毛重', '数值字段', 'kg'], '有效起始日期': ['有效起始日期', '时间字段', 'YYYY-MM-DD'],
    '状态': ['状态', '状态字段', '源系统状态'], 'SKU编码': ['SKU编码', '主键/关联键', ''],
    'SKU描述': ['SKU描述', '普通属性', ''], '产品类别': ['产品类别', '普通属性', ''], '销售单位': ['销售单位', '单位字段', '单位字段'],
    '品牌': ['品牌', '普通属性', ''], '规格型号': ['规格型号', '普通属性', ''], '产品组': ['产品组', '普通属性', ''],
    '供应商编码': ['供应商编码', '主键/关联键', '保留前导零'], '供应商名称': ['供应商名称', '普通属性', ''],
    '国家/地区': ['国家/地区', '普通属性', ''], '城市': ['城市', '普通属性', ''], '联系人': ['联系人', '普通属性', ''],
    '联系电话': ['联系电话', '普通属性', ''], '付款条件': ['付款条件', '普通属性', ''], '供应商分组': ['供应商分组', '普通属性', ''],
    '币种': ['币种', '关联键', '币种字段'], '库存地点': ['库存地点', '关联键', ''], '现有库存数量': ['现有库存数量', '数值字段', '关联计量单位'],
    '单位': ['单位', '单位字段', '单位字段'], '库存单价(元)': ['库存单价', '数值字段', '关联币种'], '库存金额(元)': ['库存金额', '数值字段', '关联币种'],
    '库龄天数': ['库龄天数', '数值字段', '天'], '批次号': ['批次号', '关联键', ''], '最后移动日期': ['最后移动日期', '时间字段', ''],
    '父项SKU编码': ['父项 SKU 编码', '关联键', ''], '父项SKU描述': ['父项 SKU 描述', '普通属性', ''],
    '组件物料编码': ['组件物料编码', '关联键', ''], '组件物料描述': ['组件物料描述', '普通属性', ''],
    '组件数量': ['组件数量', '数值字段', '关联计量单位'], 'BOM用途': ['BOM 用途', '普通属性', ''], '有效期从': ['有效期从', '时间字段', ''],
    '记录编号': ['记录编号', '主键', ''], '消耗期间': ['消耗期间', '时间字段', '期间'],
    '消耗数量': ['消耗数量', '数值字段', '关联计量单位'], '需求日期': ['需求日期', '时间字段', '需求日期'], '领用部门': ['领用部门', '普通属性', ''],
    '采购订单号': ['采购订单号', '主键/关联键', ''], '订单行号': ['订单行号', '主键', ''],
    '订单数量': ['订单数量', '数值字段', '关联计量单位'], '订单日期': ['订单日期', '时间字段', 'YYYY-MM-DD'],
    '计划交期': ['计划交期', '时间字段', '交货日期'], '实际到货日期': ['实际到货日期', '时间字段', '到货日期'],
    '到货数量': ['到货数量', '数值字段', '关联计量单位'], '交付状态': ['交付状态', '状态字段', '业务状态'],
    '单价(元)': ['单价', '数值字段', '关联币种'], '货币': ['货币', '关联键', '币种字段'],
    '要求提前期(天)': ['要求提前期', '数值字段', '天'], '实际提前期(天)': ['实际提前期', '数值字段', '天'],
    '标题层级': ['标题层级', '普通属性', ''], '标题': ['标题', '普通属性', ''], '内容': ['内容', '普通属性', '']
  };
  /* ---------------- 对象类型判定与接入边界推荐 ---------------- */
  function objType(o) {
    var n = (o.name || '') + ' ' + (o.location || '');
    if (o.kind === '知识文档') return { k: 'doc', name: '知识文档' };
    if (/库存|台账/.test(n)) return { k: 'stock', name: '库存' };
    if (/BOM/i.test(n)) return { k: 'bom', name: '业务结构' };
    if (/采购订单|采购凭证|订单及交付/.test(n)) return { k: 'po', name: '采购订单' };
    if (/收货|到货/.test(n)) return { k: 'receipt', name: '业务流水（收货）' };
    if (/消耗|领用/.test(n)) return { k: 'flow', name: '业务流水（消耗）' };
    if (/物料|供应商|SKU|客户|工厂|库位|主数据/i.test(n)) return { k: 'master', name: '主数据' };
    return { k: 'other', name: '其他数据' };
  }
  function findField(o, kw) {
    var fs = R.fields(o.id), hit = null;
    fs.forEach(function (f) {
      if (hit) return;
      var cn = (analyzeField(o, f).cn || '');
      if (kw.test(f.code) || kw.test(cn)) hit = f.code;
    });
    return hit;
  }
  function recommend(o) {
    var t = objType(o);
    var b = { mode: '全量', timeField: '', from: '', to: '', filters: [], orgs: { plant: [], company: [] },
      basis: '', type: t.k, typeName: t.name, mock: !!o.mock, sourceInfo: (R.source(o.src) || {}).type || '' };
    if (t.k === 'master') { b.basis = '主数据体量可控，建议全量接入以保证对象完整'; }
    else if (t.k === 'bom') { b.basis = '结构数据建议全量接入，随物料与 SKU 变化同步'; }
    else if (t.k === 'stock') {
      b.basis = '当前库存建议全量接入；历史快照按业务需要另行接入（不同含义的库存不要混在一起过滤）';
      b.note2 = '若需要历史快照，请单独新增来源或按期间条件筛选';
    } else if (t.k === 'po') {
      var stf = findField(o, /交付状态|ELIKZ|状态标识|交货完成/);
      b.mode = '按条件筛选';
      b.filters = stf ? [{ field: stf, op: 'in', value: '未交货,部分交付', text: '仅未关闭订单（未交货 / 部分交付）' }] : [];
      b.basis = '保留未关闭订单，并按业务需要纳入历史订单；采购订单可能创建较早但至今未关闭，'
        + '仅按创建日期截取会遗漏仍有效的业务数据，因此按「交付状态」筛未关闭订单更稳妥';
    } else if (t.k === 'receipt' || t.k === 'flow') {
      var tf = findField(o, /需求日期|实际到货日期|期间|业务日期|过账/);
      b.mode = '按时间范围'; b.timeField = tf || '';
      b.from = '近 2 年'; b.to = '至今';
      b.basis = '业务流水按业务日期设置时间范围；不代表所有单据都取近两年，若有未完成 / 未过账记录需另行保留';
    } else if (t.k === 'doc') {
      b.basis = '知识文档不参与结构化接入，仅登记为来源资料（可作为字段口径参考）';
    } else {
      b.basis = '未识别对象类型，默认全量接入，建议人工确认范围';
    }
    b.recommended = true;
    return b;
  }
  /* ---------------- 字段级自动识别 ---------------- */
  function analyzeField(o, f) {
    var dict = SAPD[f.code] || CND[f.code] || null, cn = '', role = '', caliber = '', conf = '低', how = '';
    if (dict) { cn = dict[0]; role = dict[1]; caliber = dict[2]; conf = '高'; how = '内置知识库命中（' + f.code + '）'; }
    else {
      var n = f.code + '';
      if (/编码|编号|代码|code/i.test(n)) { role = '主键/关联键'; conf = '中'; how = '字段名含「编码 / 编号」'; }
      else if (/日期|时间|date|日期$/i.test(n)) { role = '时间字段'; conf = '中'; how = '字段名含「日期 / 时间」'; }
      else if (/数量|重量|库存|金额|单价|价格|qty|amt/i.test(n)) { role = '数值字段'; conf = '中'; how = '字段名含数量 / 金额类词'; }
      else if (/单位|币种|货币|uom|curr/i.test(n)) { role = /币种|货币/i.test(n) ? '关联键' : '单位字段'; conf = '中'; how = '字段名含单位 / 币种类词'; }
      else if (/状态|标识|标记|flag|status/i.test(n)) { role = '状态字段'; conf = '中'; how = '字段名含状态 / 标识类词'; }
      if (!cn) cn = f.name || f.code;
    }
    if (!role) {
      if (f.type === '数值') { role = '数值字段'; conf = conf === '低' ? '低' : conf; how = how || '按数据类型推断（数值）'; }
      else if (f.type === '日期') { role = '时间字段'; conf = '中'; how = how || '按数据类型推断（日期）'; }
      else if (f.type === '枚举') { role = '状态字段'; conf = '低'; how = how || '按取值分布推断（枚举，可能是状态或分类）'; }
      else { role = ''; conf = '低'; how = how || '未命中知识库与关键词，无法判断'; }
    }
    /* 主键 / 关联键校正：解析结论优先 */
    if (f.pk) { role = role === '主键/关联键' ? role : '主键'; }
    /* 日期细分 */
    var dateDetail = '';
    if (role === '时间字段') {
      if (/创建|ERSDA|BEDAT|订单日期/.test(f.code) || /创建/.test(cn)) dateDetail = '创建日期';
      else if (/修改|更新|AEDAT/.test(f.code)) dateDetail = '修改日期';
      else if (/过账|BUDAT/.test(f.code)) dateDetail = '过账日期';
      else if (/交货|到货|EINDT|WEDAT|计划交期|实际到货/.test(f.code) || /交货|到货/.test(cn)) dateDetail = '交货 / 到货日期';
      else if (/需求|需求日期/.test(f.code)) dateDetail = '需求日期';
      else if (/移动|LAEDA/.test(f.code)) dateDetail = '最后移动日期';
      else if (/有效|起始/.test(f.code)) dateDetail = '有效期日期';
      else dateDetail = '通用日期（含义待确认）';
    }
    /* 编码口径：前导零 / 定长 */
    if (/编码|编号|代码/.test(f.code + cn)) {
      var sam = (f.samples || []).join(' ');
      if (/0\d/.test(sam) || /^[A-Z]{1,3}\d+/.test(sam)) caliber = caliber || '保留前导零（禁止数值化）';
    }
    var statusIdx = conf === '高' ? '自动识别' : (role ? '自动识别' : '识别失败');
    if (conf === '中') statusIdx = '待确认';
    return { code: f.code, cn: cn, role: role, caliber: caliber, conf: conf, how: how,
      dateDetail: dateDetail, unit: /单位字段/.test(role) ? '单位字段' : (/关联计量单位/.test(caliber) ? '继承关联计量单位' : ''),
      status: statusIdx };
  }
  /* 字段间关系推断（数量↔单位、金额/单价↔币种） */
  function inferRelations(o, list) {
    var unitF = null, currF = null;
    list.forEach(function (x) {
      if (/单位字段/.test(x.role)) unitF = x.code;
      if (/币种字段/.test(x.caliber) || x.code === 'WAERS' || x.code === '币种' || x.code === '货币') currF = x.code;
    });
    list.forEach(function (x) {
      if (x.role === '数值字段') {
        if (/数量|库存|收货|消耗/.test(x.cn + x.code) && unitF && unitF !== x.code) { x.ref = unitF; x.refText = '计量单位：' + unitF; }
        if (/金额|单价|价格|净价/.test(x.cn + x.code) && currF && currF !== x.code) { x.ref = currF; x.refText = '币种：' + currF; }
      }
    });
    return list;
  }
  var CACHE = {};
  function auto(o) {
    if (!o) return null;
    var key = o.id + '|' + (o.lastParseAt || '') + '|' + R.fields(o.id).length;
    if (CACHE[key]) return CACHE[key];
    var fs = R.fields(o.id);
    var list = fs.map(function (f) { return analyzeField(o, f); });
    list = inferRelations(o, list);
    var t = objType(o), src = R.source(o.src) || {};
    var rec = t.k === 'doc' ? '结构化业务数据（不含业务含义判定）' : '';
    var summary = '来自' + (src.type || '') + '「' + (src.name || o.src) + '」的' + o.name + '（' + (o.location || '') + '），'
      + (t.k === 'master' ? '属于主数据，描述对象的基础属性，字段数 ' + fs.length + '。'
        : t.k === 'po' ? '属于采购订单类业务数据，记录采购物料、数量、价格与交货信息，字段数 ' + fs.length + '。'
          : t.k === 'stock' ? '属于库存类数据，记录物料在工厂 / 库存地点下的库存数量与金额，字段数 ' + fs.length + '。'
            : t.k === 'flow' || t.k === 'receipt' ? '属于业务流水中' + t.name + '数据，按业务日期组织，字段数 ' + fs.length + '。'
              : t.k === 'doc' ? '为知识文档，用于补充字段口径说明，不参与结构化接入。'
                : '字段数 ' + fs.length + '，对象类型未明确识别，建议人工确认。');
    var out = { obj: o, type: t, summary: summary, boundary: recommend(o), fields: list,
      counts: (function () {
        var c = { 自动识别: 0, 已确认: 0, 待确认: 0, 识别失败: 0 };
        list.forEach(function (x) { c[x.status] = (c[x.status] || 0) + 1; });
        return c;
      })() };
    CACHE[key] = out;
    return out;
  }
  /* ---------------- 人工修改层（不覆盖自动识别结果） ---------------- */
  function edits(objId) { return S().fld; }
  function semOf(objId) {
    var s = S(); return s.obj[objId] || {};
  }
  function fieldsWithEdits(o) {
    var a = auto(o); if (!a) return [];
    var ed = edits(o.id);
    return a.fields.map(function (x) {
      var e = ed[o.id + '|' + x.code], r = {};
      Object.keys(x).forEach(function (k) { r[k] = x[k]; });
      if (e) {
        Object.keys(e).forEach(function (k) { if (k !== 'at' && k !== 'hist') r[k] = e[k]; });
        r.manual = true; r.manualAt = e.at; r.hist = e.hist || [];
        r.status = '已确认';
      }
      return r;
    });
  }
  function saveField(objId, code, patch) {
    var o = R.object(objId); if (!o) return { err: '对象不存在' };
    var a = auto(o), x = a.fields.filter(function (y) { return y.code === code; })[0]; if (!x) return { err: '字段不存在' };
    var key = objId + '|' + code, cur = S().fld[key] || {};
    var hist = (cur.hist || []).slice();
    hist.unshift({ at: now(), from: cur.cn || x.cn, to: patch.cn || cur.cn || x.cn, note: patch.note || '人工修改' });
    S().fld[key] = { cn: patch.cn !== undefined ? patch.cn : (cur.cn || x.cn),
      role: patch.role !== undefined ? patch.role : (cur.role || x.role),
      caliber: patch.caliber !== undefined ? patch.caliber : (cur.caliber || x.caliber),
      note: patch.note !== undefined ? patch.note : (cur.note || ''),
      at: now(), hist: hist.slice(0, 10) };
    DS.persist();
    DS.audit('人工确认字段语义', '源数据对象 ' + objId + ' 字段 ' + code, x.cn + ' / ' + x.role, (S().fld[key].cn) + ' / ' + S().fld[key].role);
    return { ok: true };
  }
  function restoreField(objId, code) {
    var key = objId + '|' + code;
    if (!S().fld[key]) return { err: '该字段没有人工修改记录' };
    delete S().fld[key]; DS.persist();
    DS.audit('恢复自动识别结果', '源数据对象 ' + objId + ' 字段 ' + code, '人工修改', '恢复为系统自动识别结果');
    return { ok: true };
  }
  /* v0.30 第八轮：解析时顺带做字段映射——只补「识别失败」且别的对象已确认过同名标准名的字段，
     不拿本对象自己的低置信度猜测冒充人工确认；剩余项照样留给「调整字段映射」 */
  function mapFields(objs) {
    // 字段档案只供参考，同名字段不能自动跨对象写入。
    var applied=[], remain=[];
    (objs||[]).forEach(function(o){
      fieldsWithEdits(o).forEach(function(x){
        if(x.status!=='识别失败')return;
        remain.push(o.name+' · '+x.code);
      });
    });
    return {applied:applied,remain:remain};
  }
  function adoptAll(objId) {    var o = R.object(objId), a = auto(o); if (!a) return { err: '对象不存在' };
    var n = 0;
    a.fields.forEach(function (x) {
      var key = objId + '|' + x.code;
      if (S().fld[key]) return;
      if (x.conf === '高' && x.status === '自动识别') {
        S().fld[key] = { cn: x.cn, role: x.role, caliber: x.caliber, note: '', at: now(), hist: [{ at: now(), from: x.cn, to: x.cn, note: '一键采纳高置信度建议' }] };
        n++;
      }
    });
    DS.persist();
    DS.audit('一键采纳高置信度建议', '源数据对象 ' + objId + ' ' + o.name, '人工确认 0 个字段', '人工确认 ' + n + ' 个字段');
    return { ok: n };
  }
  function bulk(objId, codes, patch) {
    var n = 0;
    (codes || []).forEach(function (c) { if (saveField(objId, c, patch).ok) n++; });
    return { ok: n };
  }
  function saveSummary(objId, text) {
    var o = R.object(objId); if (!o) return { err: '对象不存在' };
    var s = S(); var cur = s.obj[objId] || {};
    var before = cur.summary || '';
    s.obj[objId] = { summary: text, confirmed: true, confirmedAt: now(), manual: true };
    DS.persist();
    DS.audit('修改对象级语义描述', '源数据对象 ' + objId + ' ' + o.name, before || '（自动生成）', text);
    return { ok: true };
  }
  function confirmObj(objId, on) {
    var s = S(), cur = s.obj[objId] || {};
    cur.confirmed = !!on; cur.confirmedAt = on ? now() : null;
    s.obj[objId] = cur; DS.persist();
    DS.audit(on ? '确认对象语义' : '取消对象语义确认', '源数据对象 ' + objId, on ? '未确认' : '已确认', on ? '已确认' : '未确认');
    return { ok: true };
  }
  /* ---------------- 接入边界：保存 / 生效 / 预览 / 自然语言 ---------------- */
  function boundary(objId, defaultsOnly) {
    var o = R.object(objId); if (!o) return null;
    var rec = applyPublic(o, recommend(o)), s = S().obj[objId] || {};
    if (!defaultsOnly && s.boundary) {
      var merged = Object.assign({}, rec, s.boundary, { recommended: false, saved: true });
      var objF = (s.boundary.filters || []);
      var pubF = (rec.filters || []).filter(function (f) { return /继承自数据源/.test(f.text || ''); });
      merged.filters = pubF.concat(objF.filter(function (f) { return !/继承自数据源/.test(f.text || ''); }));
      merged.inheritNotes = rec.inheritNotes;
      return merged;
    }
    return Object.assign({}, rec, { saved: false, inherited: true });
  }
  function saveBoundary(objId, b) {
    var o = R.object(objId); if (!o) return { err: '对象不存在' };
    var s = S(); var cur = s.obj[objId] || {};
    function describe(x) {
      return [x.mode,x.mode==='按时间范围'?[x.timeField,x.from,x.to].join(' '):''].concat((x.filters||[]).map(function(f){return [f.field,f.op,f.value].join(' ');})).filter(Boolean).join(' · ');
    }
    var before=describe(boundary(objId));
    cur.boundary = { mode: b.mode, timeField: b.timeField || '', from: b.from || '', to: b.to || '',
      filters: (b.filters || []).map(function (f) { return { field: f.field, op: f.op, value: f.value, text: f.text || '' }; }),
      orgs: b.orgs || { plant: [], company: [] }, nl: b.nl || '', basis: b.basis || '', savedAt: now() };
    cur.apply = cur.apply || false;
    s.obj[objId] = cur; DS.persist();
    var pv = preview(objId, cur.boundary);
    DS.bust();
    DS.audit('保存接入边界', '源数据对象 ' + objId + ' ' + o.name, before,
      describe(cur.boundary) + ' · ' + (b.basis||'手工设置') + (pv ? ('（预计接入 ' + pv.kept + ' / 共 ' + pv.total + ' 条' + (pv.mock ? '，MOCK' : '') + '）') : ''));
    return { ok: true, preview: pv };
  }
  function applyBoundary(objId, on) {
    var o = R.object(objId); if (!o) return { err: '对象不存在' };
    var s = S(), cur = s.obj[objId] || {};
    if (on && !cur.boundary) return { err: '请先保存接入边界' };
    var pv = on ? preview(objId) : null;   /* v0.30：与界面预览同口径（含继承的公共条件），看到的就是接入的 */
    cur.apply = !!on; s.obj[objId] = cur; DS.persist();
    DS.audit(on ? '按边界生效接入结果' : '取消按边界生效', '源数据对象 ' + objId + ' ' + o.name,
      on ? '未生效' : '已生效（接入 ' + (pv ? pv.kept : 0) + ' 条）', on ? ('已生效（接入 ' + (pv ? pv.kept : 0) + ' 条，原 ' + (pv ? pv.total : 0) + ' 条）') : '未生效（保留全量）');
    return { ok: true, preview: pv };
  }
  function idxOf(o, code) { var i = -1; R.fields(o.id).forEach(function (f, k) { if (f.code === code) i = k; }); return i; }
  /* 按边界过滤记录（预览与生效共用同一实现，保证「看到的就是接入的」） */
  function filterRows(o, rows, b) {
    var tf = b.timeField ? idxOf(o, b.timeField) : -1;
    var fIdx = (b.filters || []).map(function (f) {
      return { op: f.op, v: String(f.value || '').split(',').map(function (x) { return x.trim(); }), i: idxOf(o, f.field), f: f };
    });
    var limS = null, limE = null;
    if (b.mode === '按时间范围' && tf >= 0) {
      var fromS = String(b.from || '').trim(), toS = String(b.to || '').trim();
      var m = /近\s*(\d+)\s*年/.exec(fromS) || /近\s*(两|二|三|一)\s*年/.exec(fromS);
      if (m) {
        var yrs = isNaN(parseInt(m[1], 10)) ? ({'一':1,'二':2,'两':2,'三':3}[m[1]] || 2) : parseInt(m[1], 10);
        var lim = new Date(REF); lim.setFullYear(lim.getFullYear() - yrs);
        limS = lim.getFullYear() + '-' + pad(lim.getMonth() + 1) + '-' + pad(lim.getDate());
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(fromS)) {
        limS = fromS;
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(toS)) limE = toS;
    }
    /* 统一判定（R2-B）：筛选所依赖的取值缺失 / 空白 / 不可判定时，默认「不纳入」——
     * 缺失不是任何条件（含 ne / notin 等否定条件）成立的证据。
     * 预览 / 排除原因 / 草稿 / 检查 / 快照 / 正式取数共用本实现，保证完全一致。 */
    var blank = function (r, i) { return String(r[i] === undefined ? '' : r[i]).trim() === ''; };
    return rows.filter(function (r) {
      if (b.mode === '按时间范围' && tf >= 0) {
        if (blank(r, tf)) return false;            /* 时间字段缺值：无法判定是否在范围内 → 不纳入 */
        var tv = String(r[tf]);
        if (limS && tv < limS) return false;
        if (limE && tv > limE) return false;
      }
      for (var k = 0; k < fIdx.length; k++) {
        var x = fIdx[k];
        if (x.i < 0) continue;                     /* 字段已不存在：由 boundaryIssues 显式提示并阻断发布，不在此静默扩大范围 */
        if (blank(r, x.i)) return false;           /* 条件字段缺值：不可判定 → 不纳入 */
        var val = String(r[x.i] === undefined ? '' : r[x.i]);
        if (x.op === 'in') { if (x.v.indexOf(val) < 0) return false; }
        else if (x.op === 'notin') { if (x.v.indexOf(val) >= 0) return false; }
        else if (x.op === 'eq') { if (val !== x.v[0]) return false; }
        else if (x.op === 'ne') { if (val === x.v[0]) return false; }
        else if (x.op === 'gt') { if (!(parseFloat(val) > parseFloat(x.v[0]))) return false; }
        else if (x.op === 'lt') { if (!(parseFloat(val) < parseFloat(x.v[0]))) return false; }
      }
      return true;
    });
  }
  /* 失效条件：条件 / 时间基准字段在当前结构中不存在（整列消失）——显式提示并阻断发布，禁止静默跳过扩大范围 */
  function boundaryIssues(objId, b) {
    var o = R.object(objId); if (!o) return [];
    var bb = b || boundary(objId), out = [];
    (bb.filters || []).forEach(function (f) { if (f.field && idxOf(o, f.field) < 0) out.push(f.text || (f.field + ' ' + f.op + ' ' + f.value)); });
    if (bb.mode === '按时间范围' && (!bb.timeField || idxOf(o, bb.timeField) < 0)) out.push('时间基准字段：' + (bb.timeField || '未指定'));
    return out;
  }
  /* 生效后的接入记录（被下游使用；未生效则返回全量） */
  function effectiveRows(objId, rows) {
    var o = R.object(objId); if (!o) return rows;
    var s = S().obj[objId] || {};
    if (!global.MF && (!s.apply || !s.boundary)) return rows;
    return filterRows(o, rows, boundary(objId));   /* v0.30：生效口径 = 预览口径（合并继承条件） */
  }
  function preview(objId, b) {
    var o = R.object(objId); if (!o) return null;
    var rows = R.rowsOf(o), bb = b || boundary(objId);
    var t0 = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
    var kept = filterRows(o, rows, bb), dropped = rows.length - kept.length;
    var t1 = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
    return { objId: objId, mode: bb.mode, timeField: bb.timeField, from: bb.from, to: bb.to, filters: bb.filters || [],
      total: rows.length, kept: kept.length, dropped: dropped, ms: Math.max(1, Math.round(t1 - t0)),
      samples: kept.slice(0, 20).map(function (r) { return R.fields(o.id).map(function (f, i) { return String(r[i] === undefined ? '' : r[i]); }); }),
      head: R.fields(o.id).map(function (f) { return f.code; }),
      invalid: boundaryIssues(objId, bb),
      mock: !!o.mock, note: o.mock ? '模拟适配器结果（MOCK）：数量与耗时由演示数据计算，非真实 SAP / API 查询' : '真实按条件过滤演示数据行' };
  }
  function nl2cond(objId, text) {
    var o = R.object(objId); if (!o) return null;
    var applied = [], unmatched = [];
    var m;
    if ((m = /近\s*(\d+|一|两|二|三)\s*年/.exec(text))) {
      var map = { '一': 1, '两': 2, '二': 2, '三': 3 };
      var n = isNaN(parseInt(m[1], 10)) ? (map[m[1]] || 2) : parseInt(m[1], 10);
      var tf = findField(o, /需求日期|实际到货日期|订单日期|过账|业务日期/) || '';
      applied.push({ kind: '时间范围', text: '近 ' + n + ' 年（时间字段：' + (tf || '未识别') + '）', timeField: tf, from: '近 ' + n + ' 年' });
    }
    if (/过账/.test(text)) {
      var pf = findField(o, /过账|凭证状态|BUDAT/);
      if (pf) applied.push({ kind: '条件', text: '仅已过账（' + pf + '）', field: pf, op: 'ne', value: '' });
      else unmatched.push('「已过账」：本对象没有可用于判定过账状态的字段，条件未生成（未虚构字段）');
    }
    if (/作废|废单/.test(text)) {
      var zf = findField(o, /状态|标识|交付状态/);
      if (zf) applied.push({ kind: '条件', text: '排除已作废（' + zf + ' ≠ 作废）', field: zf, op: 'ne', value: '作废' });
      else unmatched.push('「排除已作废」：未找到状态类字段，条件未生成');
    }
    if (/未关闭|未完成|未结/.test(text)) {
      var cf = findField(o, /交付状态|状态|完成标识/);
      if (cf) applied.push({ kind: '条件', text: '仅未关闭（' + cf + ' 属于 未交货 / 部分交付）', field: cf, op: 'in', value: '未交货,部分交付' });
      else unmatched.push('「未关闭」：未找到交付状态类字段，条件未生成');
    }
    if (/收货|到货/.test(text) && objType(o).k !== 'receipt') {
      var rf = findField(o, /实际到货日期|到货数量/);
      if (rf) applied.push({ kind: '提示', text: '文本提到「收货记录」，但本对象是 ' + objType(o).name + '；已识别到字段 ' + rf + '，请确认是否改为按该字段筛选' });
      else unmatched.push('「收货记录」：本对象不含收货相关字段（本对象为 ' + objType(o).name + '），条件未生成');
    }
    if (!applied.length && !unmatched.length) unmatched.push('未能从描述中识别出可执行的接入条件（当前为规则式解析）');
    DS.audit('自然语言转接入条件', '源数据对象 ' + objId + ' ' + o.name, text, '生成 ' + applied.length + ' 条条件 / ' + unmatched.length + ' 条未匹配');
    return { text: text, applied: applied, unmatched: unmatched, note: '规则式解析（未接大模型）：仅把描述转成条件并展示，需用户确认后才写入接入边界' };
  }
  /* ---------------- 语义确认状态聚合 ---------------- */
  function confirmState(objId) {
    var o = R.object(objId); if (!o) return '未解析';
    if (o.parseState === '无法访问' || o.parseState === '失败') return '识别失败';
    if (!R.fields(o.id).length) return '识别失败（无字段）';
    var a = auto(o), fs = fieldsWithEdits(o), s = semOf(objId);
    var pend = fs.filter(function (x) { return x.status === '待确认' || x.status === '识别失败'; }).length;
    var conf = fs.filter(function (x) { return x.status === '已确认'; }).length;
    if (s.confirmed && !pend) return '已确认';
    if (conf && !pend) return '已确认（字段级）';
    if (pend) return pend + ' 项待确认';
    return '自动识别（未确认）';
  }
  /* ================= v0.22：批量维护（数据源级公共边界 + 跨对象字段字典 + 合并式推荐） ================= */
  /* ---- 一、数据源级公共接入边界（对象继承，对象级可覆盖） ---- */
  function srcBound(srcId) { var s = S(); s.srcBound = s.srcBound || {}; return s.srcBound[srcId] || { orgs: { plant: [], company: [] }, excludeVoided: false, note: '' }; }
  function saveSrcBound(srcId, b) {
    var s = S(); s.srcBound = s.srcBound || {};
    var before = s.srcBound[srcId] ? ('工厂 ' + (s.srcBound[srcId].orgs.plant || []).join('/') + ' · 排除已作废 ' + (s.srcBound[srcId].excludeVoided ? '是' : '否')) : '（未设置）';
    s.srcBound[srcId] = { orgs: { plant: ((b.orgs && b.orgs.plant) || []), company: ((b.orgs && b.orgs.company) || []) }, excludeVoided: !!b.excludeVoided, note: b.note || '' };
    DS.persist();
    DS.bust();
    DS.audit('保存数据源公共接入边界', '数据源 ' + srcId, before, '工厂 ' + (((b.orgs && b.orgs.plant) || []).join('/') || '—') + ' · 排除已作废 ' + (b.excludeVoided ? '是' : '否'));
    return { ok: true };
  }
  /* v0.30：自然语言 → 数据源公共约束（规则式，不编造字段；识别不到就如实说明） */
  function nl2srcBound(srcId, text) {
    var t = String(text || '').trim(), applied = [], unmatched = [], m;
    var pick = function (re) {
      var mm = re.exec(t); if (!mm) return [];
      return String(mm[1]).split(/[,，、;；/|\s]+/).map(function (x) { return x.trim(); })
        .filter(function (x) { return x && !/^(和|与|及|的|把|只|接入|限定|范围|是)$/.test(x); }).slice(0, 12);
    };
    if ((m = /(?:工厂|plant)[^\n]{0,8}?([0-9A-Za-z][0-9A-Za-z,，、;；/|\s]*)/i.exec(t))) {
      var pl = pick(/(?:工厂|plant)[^\n]{0,8}?([0-9A-Za-z][0-9A-Za-z,，、;；/|\s]*)/i);
      if (pl.length) applied.push({ k: 'plant', text: '限定工厂：' + pl.join(' / '), v: pl });
    }
    var cp = pick(/(?:公司|账套|company)[^\n]{0,8}?([0-9A-Za-z][0-9A-Za-z,，、;；/|\s]*)/i);
    if (cp.length) applied.push({ k: 'company', text: '限定公司 / 账套：' + cp.join(' / '), v: cp });
    if (/排除|剔除|去掉|不含/.test(t) && /作废|废单/.test(t) && !/不排除|无需排除/.test(t)) {
      applied.push({ k: 'void', text: '排除已作废单据（找不到状态字段的对象如实跳过）', v: true });
    } else if (/不排除|无需排除|包含作废/.test(t)) {
      applied.push({ k: 'void', text: '保留已作废单据', v: false });
    }
    if (/全部工厂|所有工厂|不限工厂/.test(t)) applied.push({ k: 'plantAll', text: '工厂范围：不限（清空限定）', v: [] });
    if (!applied.length) unmatched.push('未识别出可执行的约束（示例："只接入工厂 1000、2000，并排除已作废"）');
    DS.audit('自然语言定义公共约束', '数据源 ' + srcId, t, '识别 ' + applied.length + ' 条 / 未匹配 ' + unmatched.length + ' 条');
    return { text: t, applied: applied, unmatched: unmatched, note: '规则式解析（未接大模型）：仅把描述转成数据源公共约束，确认后才生效' };
  }
  function applyNlSrcBound(srcId, p) {
    var cur = srcBound(srcId);
    var b = { orgs: { plant: (cur.orgs.plant || []).slice(), company: (cur.orgs.company || []).slice() }, excludeVoided: !!cur.excludeVoided, note: p.text || '' };
    (p.applied || []).forEach(function (x) {
      if (x.k === 'plant' || x.k === 'plantAll') b.orgs.plant = x.v.slice();
      else if (x.k === 'company') b.orgs.company = x.v.slice();
      else if (x.k === 'void') b.excludeVoided = !!x.v;
    });
    saveSrcBound(srcId, b);
    var affected = R.objects().filter(function (o) { return o.src === srcId; }).length;
    DS.audit('应用自然语言公共约束', '数据源 ' + srcId, p.text || '', '工厂 ' + (b.orgs.plant.join('/') || '不限') + ' · 公司 ' + (b.orgs.company.join('/') || '不限') + ' · 排除作废 ' + (b.excludeVoided ? '是' : '否'));
    return { ok: true, bound: b, objects: affected };
  }
  function fieldIdxOr(o, kw) { var hit = null; R.fields(o.id).forEach(function (f) { if (hit) return; var t = analyzeField(o, f); if (kw.test(f.code) || kw.test(t.cn || '')) hit = f.code; }); return hit; }
  /* 把数据源公共条件叠加到对象边界上（找不到对应字段则如实跳过并说明） */
  function applyPublic(o, b) {
    var sb = srcBound(o.src), notes = [];
    if (sb.orgs && (sb.orgs.plant || []).length) {
      var pf = fieldIdxOr(o, /^工厂$|WERKS|工厂代码/);
      if (pf) { b.filters.push({ field: pf, op: 'in', value: sb.orgs.plant.join(','), text: '限定工厂（继承自数据源）：' + sb.orgs.plant.join('/') }); notes.push('工厂范围继承自数据源'); }
      else notes.push('数据源公共条件「限定工厂」在本对象未找到工厂字段，已跳过');
    }
    if (sb.orgs && (sb.orgs.company || []).length) {
      var cf = fieldIdxOr(o, /公司|账套|BUKRS/);
      if (cf) { b.filters.push({ field: cf, op: 'in', value: sb.orgs.company.join(','), text: '限定公司 / 账套（继承自数据源）：' + sb.orgs.company.join('/') }); notes.push('公司范围继承自数据源'); }
      else notes.push('数据源公共条件「限定公司 / 账套」在本对象未找到对应字段，已跳过');
    }
    if (sb.excludeVoided) {
      var sf = fieldIdxOr(o, /状态|标识|LOEVM|LVORM|ELIKZ/);
      if (sf) { b.filters.push({ field: sf, op: 'ne', value: '作废', text: '排除已作废（继承自数据源）' }); notes.push('排除已作废继承自数据源'); }
      else notes.push('数据源公共条件「排除已作废」在本对象未找到状态字段，已跳过');
    }
    b.inheritNotes = notes;
    return b;
  }
  /* ---- 二、跨对象字段字典（一个字段一次改，同步所有出现它的对象） ---- */
  function fieldDict() {
    var byCode = {};
    var objs = R.objects().filter(function (o) { return o.kind === '结构化数据' && R.fields(o.id).length; });
    objs.forEach(function (o) {
      fieldsWithEdits(o).forEach(function (x) {
        var rf = R.fields(o.id).filter(function (f) { return f.code === x.code; })[0] || {};
        var e = byCode[x.code] || (byCode[x.code] = { code: x.code, cn: x.cn, role: x.role, caliber: x.caliber, type: rf.type || '', pk: !!rf.pk, objs: [], manual: 0, diff: false });
        e.objs.push({ id: o.id, name: o.name, sys: o.sysName || '', status: x.status, cn: x.cn, role: x.role, caliber: x.caliber, manual: !!x.manual });
        if (x.manual) e.manual++;
        if (x.cn !== e.cn || x.role !== e.role || (x.caliber || '') !== (e.caliber || '')) e.diff = true;
      });
    });
    return Object.keys(byCode).map(function (k) { return byCode[k]; }).sort(function (a, b) { return b.objs.length - a.objs.length || (a.code < b.code ? -1 : 1); });
  }
  function saveFieldDict(code, patch, opts) {
    opts = opts || {};
    var force = !!opts.force, hit = 0, skip = 0, objs = [];
    R.objects().filter(function (o) { return o.kind === '结构化数据'; }).forEach(function (o) {
      if (opts.ids && opts.ids.indexOf(o.id)<0) return;
      var has = R.fields(o.id).filter(function (f) { return f.code === code; }).length; if (!has) return;
      var cur = fieldsWithEdits(o).filter(function (x) { return x.code === code; })[0];
      if (cur && cur.manual && !force) { skip++; return; }
      var r = saveField(o.id, code, { cn: patch.cn, role: patch.role, caliber: patch.caliber, note: (patch.note || '') + '（来自字段字典批量）' });
      if (r.ok) { hit++; objs.push(o.id); }
    });
    DS.audit('字段字典批量维护', '字段 ' + code, '人工确认 ' + skip + ' 个对象被跳过',
     '已应用到 ' + hit + ' 个对象' + (skip ? ('，跳过 ' + skip + ' 个已人工确认的对象' + (force ? '（强制覆盖）' : '（可用强制覆盖）')) : ''));
    return { ok: hit, skipped: skip, objs: objs };
  }
  /* ---- 三、对象列表批量操作 ---- */
  function batchAdopt(ids, force) {
    var n = 0, f = 0;
    (ids || []).forEach(function (id) { var r = adoptAll(id, force); if (r.ok) { n++; f += r.ok; } });
    DS.audit('批量采纳高置信度建议', '源数据对象 ' + (ids || []).length + ' 个', '人工确认 0', '对象 ' + n + ' 个 / 字段 ' + f + ' 个');
    return { ok: n, fields: f };
  }
  function batchConfirmObj(ids, on) {
    (ids || []).forEach(function (id) { confirmObj(id, on !== false); });
    DS.audit('批量确认对象语义', '源数据对象 ' + (ids || []).length + ' 个', '未确认', '已确认');
    return { ok: (ids || []).length };
  }
  /* 按类型应用推荐边界（合并数据源公共条件）；已有对象级保存的默认不覆盖 */
  function batchTypeBoundary(ids, force) {
    var hit = 0, skip = 0;
    (ids || []).forEach(function (id) {
      var o = R.object(id); if (!o) return;
      var s = S().obj[id] || {};
      if (s.boundary && !force) { skip++; return; }
      var b = applyPublic(o, recommend(o));
      saveBoundary(id, b); hit++;
    });
    DS.audit('批量套用推荐接入边界', '源数据对象 ' + (ids || []).length + ' 个', '未保存 ' + (ids || []).length + ' 个', '已保存 ' + hit + ' 个' + (skip ? ('，跳过 ' + skip + ' 个已有对象级边界') : ''));
    return { ok: hit, skipped: skip };
  }
  function previewMany(ids) {
    var rows = [], tot = 0, kept = 0;
    (ids || []).forEach(function (id) {
      var o = R.object(id); if (!o || !R.fields(o.id).length) return;
      var pv = preview(id); if (!pv) return;
      rows.push({ id: id, name: o.name, src: o.sysName || o.src, mode: pv.mode, before: pv.total, after: pv.kept, mock: pv.mock });
      tot += pv.total; kept += pv.kept;
    });
    return { rows: rows, total: tot, kept: kept, dropped: tot - kept };
  }
  function applyMany(ids, on) {
    var n = 0, skipped = [];
    (ids || []).forEach(function (id) {
      var s = S().obj[id] || {};
      if (!s.boundary && on) { skipped.push(id + '（未保存边界）'); return; }
      if (applyBoundary(id, on).ok) n++;
    });
    DS.audit(on ? '批量按边界生效接入结果' : '批量取消边界生效', '源数据对象 ' + (ids || []).length + ' 个', on ? '未生效' : '已生效', '生效 ' + n + ' 个' + (skipped.length ? ('；跳过 ' + skipped.length + ' 个：' + skipped.slice(0, 3).join('、')) : ''));
    return { ok: n, skipped: skipped };
  }
  /* 边界模板：从某对象另存，再套用到同类对象 */
  function templateOf(objId) {
    var o = R.object(objId), b = boundary(objId); if (!o) return null;
    return { from: objId, fromName: o.name, mode: b.mode, timeField: b.timeField || '', from2: b.from || '', to: b.to || '',
      filters: (b.filters || []).filter(function (f) { return !/继承自数据源/.test(f.text || ''); }).map(function (f) { return { field: f.field, op: f.op, value: f.value, text: f.text }; }),
      note: '模板来源：' + o.name };
  }
  function applyTemplate(ids, tpl, force) {
    var hit = 0, skip = 0;
    (ids || []).forEach(function (id) {
      var o = R.object(id); if (!o || !tpl) return;
      var s = S().obj[id] || {};
      if (s.boundary && !force) { skip++; return; }
      var sh = S().srcBound || {};
      var b = { mode: tpl.mode, timeField: tpl.timeField, from: tpl.from2, to: tpl.to, filters: (tpl.filters || []).map(function (f) { return { field: f.field, op: f.op, value: f.value, text: (f.text || '') + '（来自模板：' + (tpl.fromName || tpl.from) + '）' }; }),
        orgs: { plant: [], company: [] }, basis: '由模板套用（' + (tpl.fromName || tpl.from) + '）' };
      if (sh && (sh.orgs && ((sh.orgs.plant || []).length || (sh.orgs.company || []).length)) || (sh && sh.excludeVoided)) b = applyPublic(o, b);
      saveBoundary(id, b); hit++;
    });
    DS.audit('批量套用边界模板', '源数据对象 ' + (ids || []).length + ' 个', '模板 ' + (tpl && (tpl.fromName || tpl.from)), '已保存 ' + hit + ' 个' + (skip ? ('，跳过 ' + skip + ' 个已有对象级边界') : ''));
    return { ok: hit, skipped: skip };
  }
  /* ---- 四、列表汇总列（先看结果再动手） ---- */
  function rowSummary(o) {
    var s = S().obj[o.id] || {}, b = boundary(o.id), cs = confirmState(o.id);
    var bs = s.boundary ? (s.apply ? '已生效' : '已保存') : '系统推荐';
    var txt = b.mode === '全量' ? '全量' : (b.mode === '按时间范围' ? ('按时间：' + (b.timeField || '未指定') + ' ' + (b.from || '')) : ('按条件：' + ((b.filters || []).map(function (f) { return f.text || f.field; }).join('；') || '—')));
    return { boundary: bs, boundaryText: txt, confirm: cs, inheritNotes: b.inheritNotes || [] };
  }

  /* ================= 任务01 · 数据接入阶段（不建模、不治理）=================
   * 1) 来源用途识别与人工修正（主数据 / 交易明细 / 组织岗位资料 / 事件日志 / 制度文档 / 未知）
   * 2) 每行粒度与单一 / 复合标识提示；事件字段角色；组织 / 制度的适用范围与有效期
   * 3) 平台获知时间＝实际接入记录（只读，不代填业务发生时间）
   * 4) 人工补充与修订留痕（与来源观察分开保存）
   * 5) 接入边界透明：总数 / 纳入 / 排除 / 未知 + 排除原因与样本
   * ======================================================================= */
  var PURPOSES = [
    { k: 'master', name: '主数据' }, { k: 'txn', name: '交易明细' },
    { k: 'org', name: '组织岗位资料' }, { k: 'event', name: '事件日志' },
    { k: 'doc', name: '制度文档' }, { k: 'unknown', name: '未知' }
  ];
  function purposeName(k) { var p = PURPOSES.filter(function (x) { return x.k === k; })[0]; return p ? p.name : '未知'; }
  /* 候选用途：按解析到的字段名与来源位置推断，允许人工修正 / 置为未知 */
  function purposeCand(o) {
    if (!o) return 'unknown';
    if (o.kind === '知识文档' || /\.md$/i.test(o.location || '')) return 'doc';
    var n = (o.name || '') + ' ' + (o.location || '') + ' ' + R.fields(o.id).map(function (f) { return f.code + ' ' + (f.name || ''); }).join(' ');
    if (/事件|活动|工单|日志|派工|报修|记录时间|来源记录/.test(n)) return 'event';
    if (/任职|岗位|员工|人员|组织|部门|编制|入职|离职/.test(n)) return 'org';
    if (/制度|规范|政策|管理办法|SOP/.test(n)) return 'doc';
    if (/主数据|物料|供应商|客户|SKU|工厂|库位|BOM/.test(n)) return 'master';
    if (/订单|交货|收货|明细|台账|记录/.test(n)) return 'txn';
    return 'unknown';
  }
  /* 事件日志的标准字段角色（按关键词提议，识别不到留空＝未知，不编造） */
  var EV_ROLES = [
    { key: '事件标识', kw: /事件编号|事件ID|EVENT|事件标识/ },
    { key: '关联单据', kw: /工单|单据|订单|单号|WO|凭证/ },
    { key: '活动', kw: /活动|动作|操作类型|业务活动/ },
    { key: '业务发生时间', kw: /业务发生时间|发生时间|业务时间|发生日期/ },
    { key: '来源记录时间', kw: /来源记录时间|记录时间|录入时间|创建时间|系统时间/ },
    { key: '经办人', kw: /经办人|处理人|操作人|经办|人员编号|人员/ },
    { key: '岗位', kw: /岗位|职位|角色/ }
  ];
  function eventRoles(o) {
    var out = {}, fs = fieldsWithEdits(o);
    EV_ROLES.forEach(function (r) {
      var hit = '';
      fs.forEach(function (x) { if (hit) return; if (r.kw.test(x.code) || r.kw.test(x.cn || '')) hit = x.code; });
      out[r.key] = hit;
    });
    return out;
  }
  /* 每行粒度与标识：单一 / 复合；无主键＝未识别（不填零、不编造） */
  function grainOf(o) {
    var pk = R.fields(o.id).filter(function (f) { return f.pk; }).map(function (f) { return f.code; });
    return { idMode: pk.length > 1 ? '复合标识' : (pk.length === 1 ? '单一标识' : '未识别'), keys: pk, rowCount: R.rowsOf(o).length };
  }
  function purposeOf(objId) {
    var o = R.object(objId); if (!o) return null;
    var p = (S().obj[objId] || {}).purpose || {}, cand = purposeCand(o), g = grainOf(o), kind = p.kind || cand;
    return {
      kind: kind, candidate: cand, confirmed: !!p.confirmed, isAuto: !p.kind && !p.confirmed,
      grain: p.grain || '', idMode: p.idMode || g.idMode, keys: g.keys, rowCount: g.rowCount,
      roles: p.roles || (kind === 'event' ? eventRoles(o) : {}),
      scope: p.scope || '', effectiveFrom: p.effectiveFrom || '', effectiveTo: p.effectiveTo || '',
      note: p.note || '', by: p.by || '', at: p.at || '',
      /* 平台获知时间只能来自该对象对应的接入批次；缺失显示未知，不借用其他来源的时间 */
      platformTime: (function () {
        var logs = (R.parseLog ? R.parseLog() : []).filter(function (e) { return (e.objectIds || []).indexOf(objId) >= 0; });
        if (logs.length && logs[0].at) return logs[0].at;
        return o.lastParseAt || '未知';
      })()
    };
  }
  function savePurpose(objId, patch) {
    var o = R.object(objId); if (!o) return { err: '对象不存在' };
    var s = S(), cur = s.obj[objId] || {}, before = cur.purpose || null;
    var conf = patch.confirm !== undefined ? !!patch.confirm : (before ? before.confirmed : false);
    var p = Object.assign({}, before || {}, patch, { by: patch.by || '当前用户（演示，无真实身份系统）', at: now(), confirmed: conf });
    delete p.confirm;
    cur.purpose = p; s.obj[objId] = cur; DS.persist(); DS.bust();
    DS.audit('维护来源用途', '源数据对象 ' + objId + ' ' + o.name, before ? purposeName(before.kind) : '未设置', purposeName(p.kind) + (p.confirmed ? '（已确认）' : ''));
    return { ok: true, purpose: purposeOf(objId) };
  }
  /* 用途相关的界面提示与限制（触发依据＝当前字段 / 范围 / 证据，不写死对象名或结论） */
  /* 过程记录判断（B-02）：按字段类型 / 真实值可解析 / 时间角色 / 缺失 / 用途给出提醒与依据（规则式，可复算，含规则版本） */
  /* 多表 / 语言限定 / 一对多（R2-补验 04，v1.2 改为「取值证据」判定）：
   * - 字段名命中关键词只代表**可能需要核对**，绝不据此推断物理表数量、语言过滤需求或关联风险；
   * - 单表（本地文件按文件 / Sheet 读取）按当前粒度直接读取：只要来源与字段能唯一定位、其他检查通过即可发布；
   * - 只有**取值层面出现真实歧义证据**才阻断：同一记录在多个语言下重复出现（同一文本有多个候选、
   *   且适配器未提供语言限定元数据、接入边界也未声明语言过滤）→ 说明对象、字段与缺失依据。 */
  function multiTableCheck(objId) {
    var o = R.object(objId); if (!o) return { block: false, risk: false, notes: [], info: [] };
    var fields = [];
    try { fields = R.fields(o.id) || []; } catch (e) { fields = []; }
    var names = fields.map(function (f) { return f.code + ' ' + (f.name || ''); }).join(' | ');
    var notes = [], info = [], evidence = null;
    var src = R.source(o.src) || {};
    var local = (src.type === '本地文件');
    var langF = fields.filter(function (f) { return /SPRAS|LANGU|^LANG$|语言|语种|locale|LANG_/i.test(f.code + ' ' + (f.name || '')); });
    /* ① 真实歧义：同一记录在多个语言下重复 → 「唯一文本」有多个候选且无法确定语言。
     * v1.0 返修：判定必须基于**本次实际待发布的有效行集**（生效边界后的行集），与预览 / 检查 /
     * 冻结版本同一口径；不得因为存在某条筛选配置就直接放行，也不得拿原始全量行替代。 */
    if (langF.length) {
      var rows = [], rawRows = [], li = fields.map(function (f) { return f.code; }).indexOf(langF[0].code);
      try {
        rawRows = R.rowsOf(o) || [];
        rows = effectiveRows(o.id, rawRows);      /* 生效口径 = 预览 / 发布口径 */
      } catch (e) { rows = []; rawRows = []; }
      if (rows.length && li >= 0) {
        var textIdx = fields.map(function (f, i) { return /描述|名称|说明|文本|text|name|descr/i.test(f.code + ' ' + (f.name || '')) ? i : -1; }).filter(function (i) { return i >= 0; });
        var keyIdx = fields.map(function (_, i) { return i; }).filter(function (i) { return i !== li && textIdx.indexOf(i) < 0; });
        if (!keyIdx.length) keyIdx = fields.map(function (_, i) { return i; }).filter(function (i) { return i !== li; });
        var scan = function (rs) {
          var kv2lang = {}, kv2rows = {}, n = 0;
          rs.forEach(function (r) {
            var kv = keyIdx.map(function (i) { return String((r || [])[i] === undefined ? '' : r[i]).trim(); }).join('\u0001');
            if (!kv.replace(/\u0001/g, '')) return;
            n++;
            var lv = String((r || [])[li] === undefined ? '' : r[li]).trim() || '（空）';
            (kv2lang[kv] = kv2lang[kv] || {})[lv] = 1;
            (kv2rows[kv] = kv2rows[kv] || []).push(r);
          });
          return { kv2lang: kv2lang, kv2rows: kv2rows, rows: n, dupKeys: Object.keys(kv2lang).filter(function (k) { return Object.keys(kv2lang[k]).length > 1; }) };
        };
        var eff = scan(rows), raw = scan(rawRows), dupKeys = eff.dupKeys;
        var keyCols = keyIdx.map(function (i) { return fields[i].code; });
        /* 粒度：对象已明确声明「按物料 + 按语言逐行」这类复合粒度时，同键多语言是该粒度的合法明细 */
        var pu = (purposeOf ? purposeOf(o.id) : null) || {};
        var grainHasLang = /语言|语种|locale|LANG/i.test(String(pu.grain || '') + ' ' + String(pu.scope || ''));
        if (dupKeys.length) {
          var lvList = Object.keys(eff.kv2lang[dupKeys[0]]);
          var ambFields = textIdx.filter(function (i) {
            var vals = uniq(eff.kv2rows[dupKeys[0]].map(function (r) { return String((r || [])[i] === undefined ? '' : r[i]).trim(); }));
            return vals.length > 1;
          }).map(function (i) { return fields[i].code; });
          var conflictRows = dupKeys.reduce(function (s, k) { return s + eff.kv2rows[k].length; }, 0);
          var dupSample = dupKeys.slice(0, 3).map(function (k) {
            var r0 = eff.kv2rows[k][0] || [];
            return keyIdx.map(function (i) { return String(r0[i] === undefined ? '' : r0[i]); }).join('/');
          });
          if (grainHasLang) {
            info.push('对象已声明复合粒度「' + (pu.grain || '') + '」：语言字段「' + langF[0].code + '」下同键多行视为该粒度的合法明细（' + dupKeys.length + ' 个键 / ' + conflictRows + ' 条记录，语言 ' + lvList.slice(0, 3).join(' / ') + '，键 ' + dupSample.join('、') + '），不判定必须合并。');
          } else {
            notes.push('对象「' + o.id + '」本次待发布的 ' + eff.rows + ' 条记录中，语言字段「' + langF[0].code + '」下同一组键值（' + keyCols.join(' + ') + '）出现 ' + lvList.length + ' 个语言版本（' + lvList.slice(0, 3).join(' / ') + '）：冲突 ' + dupKeys.length + ' 个键（' + dupSample.join('、') + '），涉及 ' + conflictRows + ' 条记录' +
              (ambFields.length ? '，字段「' + ambFields.join('、') + '」在同一键上取值不同' : '') +
              '。适配器未提供语言限定元数据、当前生效的接入边界也未收窄到单一语言 → 无法确定唯一文本应取哪一行；请先补语言限定（或按语言拆分为独立对象，或声明复合粒度）再正式取用。');
            evidence = { object: o.id, field: langF[0].code, textFields: ambFields, keyColumns: keyCols, duplicatedKeys: dupKeys.length, conflictRows: conflictRows,
              rows: eff.rows, rawRows: raw.rows, languages: lvList.slice(0, 5), keys: dupSample };
          }
        } else if (raw.dupKeys.length) {
          /* 原始数据仍有冲突，但已被当前生效边界排除 —— 不在本次待发布范围内，如实提示而非阻断 */
          info.push('原始数据中另有 ' + raw.dupKeys.length + ' 个键存在多语言重复，已被当前接入边界排除（本次待发布 ' + eff.rows + ' / 全量 ' + raw.rows + ' 条），不影响本次发布。');
        }
      }
    }
    /* ② 未接通元数据的来源：只提醒（不得凭字段名推断物理表数量） */
    if (o.mock || !local) {
      notes.push('该来源为 ' + (src.type || '非本地文件') + (o.mock ? '（MOCK 适配器）' : '') + '：字段到物理表 / 接口路径的元数据未接通，跨表取值无法验证；当前按解析结果就地单表口径读取。');
    }
    /* ③ 仅提示（不阻断、不降级为口味性规则）：命中关键词只代表可能需要核对 */
    if (/SPRAS|LANGU|语言|语种|locale/i.test(names)) info.push('字段名含语言类字样：仅提示可能需要核对语言限定；本来源按单表读取，当前按每行直接取值。');
    if (/主表|文本表|TEXT|MAKT/i.test(names)) info.push('字段名含「主表 / 文本表 / TEXT / MAKT」等字样：仅提示可能涉及跨表，需人工核对；不得据此判定物理表数量或关联风险。');
    if (local && !notes.length) info.push('本地文件按文件 / Sheet 单表读取，当前粒度直接取值；如需按语言或范围收窄，请在「接入边界」声明条件。');
    return { block: !!evidence, risk: notes.length > 0 && !evidence, notes: notes, info: info, evidence: evidence, langFields: langF.map(function (f) { return f.code; }), mock: !!o.mock, local: local };
  }
  function uniq(a) { var seen = {}, out = []; (a || []).forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push(x); } }); return out; }
  var TIME_RULE_VERSION = 'T1-2026-12-14';
  var TIME_GROUPS = ['业务发生时间', '计划日期', '记录时间', '导入时间', '未分类时间'];
  /* 真实日历校验（含闰年）：2026-13-45 / 2026-02-29 不合法，2024-02-29 合法 */
  function isValidDate(s) {
    var m = /^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(s).trim());
    if (!m) return false;
    var y = +m[1], mo = +m[2], d = m[3] ? +m[3] : 1;
    if (mo < 1 || mo > 12) return false;
    var leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    var dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
    if (d < 1 || d > dim) return false;
    if (m[4] !== undefined) { if (+m[4] > 23 || +m[5] > 59 || (m[6] !== undefined && +m[6] > 59)) return false; }
    return true;
  }
  function timeRoleStore() { var s = S(); if (!s.timeRole) s.timeRole = {}; return s.timeRole; }
  function timeRoleOf(objId, code) { var t = timeRoleStore()[objId] || {}; return t[code] || null; }
  /* 有依据的人工角色修正（记录操作者 / 时间 / 依据）；修正后重新检查即生效 */
  function saveTimeRole(objId, patch, meta) {
    var t = timeRoleStore(); t[objId] = t[objId] || {};
    var before = [];
    Object.keys(patch || {}).forEach(function (code) {
      before.push(code + '=' + ((t[objId][code] || {}).role || '（按规则推断）'));
      t[objId][code] = { role: patch[code], by: (meta && meta.by) || '当前用户', at: now(), basis: (meta && meta.basis) || '人工修正' };
    });
    DS.persist(); DS.bust();
    DS.audit('修正时间角色', '源数据对象 ' + objId, before.join('；'), Object.keys(patch || {}).map(function (c) { return c + '=' + patch[c]; }).join('；'));
    return { ok: true };
  }
  function timeEvidence(objId) {
    var o = R.object(objId); if (!o) return null;
    var rows = R.rowsOf(o), fs = R.fields(o.id), sem = fieldsWithEdits(o);
    var groups = { '业务发生时间': [], '记录时间': [], '导入时间': [], '计划日期': [], '未分类时间': [] }, hits = [];
    fs.forEach(function (f, i) {
      var x = sem.filter(function (y) { return y.code === f.code; })[0] || {};
      var joined = f.code + ' ' + (x.cn || '') + ' ' + (x.role || '');
      var role = timeRoleOf(objId, f.code);
      var g = role ? role.role : null, basis = role ? ('人工修正（' + role.by + ' · ' + role.basis + '）') : '';
      if (!g) {
        if (/计划|需求|交期|预计/.test(joined)) { g = '计划日期'; basis = '字段名/含义含计划类词'; }
        else if (/实际|收货|到货|过账|业务发生|发生时间|业务日期|服务时间|完工/.test(joined)) { g = '业务发生时间'; basis = '字段名/含义含实际发生类词'; }
        else if (/导入|装载|ETL/.test(joined)) { g = '导入时间'; basis = '字段名含导入类词'; }
        else if (/记录时间|录入时间|创建时间|系统时间|更新时间|来源记录/.test(joined)) { g = '记录时间'; basis = '字段名含记录/录入类词'; }
        else if (x.role === '时间字段' || f.type === '日期') { g = '未分类时间'; basis = '仅识别为日期/时间字段，角色未定'; }
      }
      if (!g) return;
      var blank = 0, parsed = 0;
      rows.forEach(function (r) {
        var v = String(r[i] === undefined ? '' : r[i]).trim();
        if (!v) blank++;
        else if (isValidDate(v)) parsed++;
      });
      var rec = { code: f.code, group: g, basis: basis, manual: !!role, blank: blank, total: rows.length,
        blankRate: rows.length ? Math.round(blank / rows.length * 1000) / 10 : 0,
        parsedRate: (rows.length - blank) ? Math.round(parsed / (rows.length - blank) * 1000) / 10 : 0,
        invalid: (rows.length - blank) - parsed };
      groups[g].push(rec); hits.push(rec);
    });
    var hasBiz = groups['业务发生时间'].length > 0, biz = groups['业务发生时间'][0] || null;
    var usableBiz = hasBiz && (biz.total - biz.blank) > 0 && biz.invalid < (biz.total - biz.blank);
    var onlyRecord = !hasBiz && (groups['记录时间'].length + groups['导入时间'].length) > 0;
    var onlyPlan = !hasBiz && groups['计划日期'].length > 0 && !onlyRecord;
    var out = { ruleVersion: TIME_RULE_VERSION, hits: hits, groups: groups, hasBusinessTime: hasBiz, usableBusinessTime: usableBiz, notes: [] };
    if (!hits.length) out.notes.push('未识别到任何时间类字段：只能做当前快照判断，历史 / 履约类结论不成立。');
    else if (onlyRecord) out.notes.push('只有记录 / 导入时间（' + groups['记录时间'].concat(groups['导入时间']).map(function (x) { return x.code; }).join('、') + '）：可判断「何时进入系统」，不能当作业务发生时间或履约历史凭证。');
    else if (onlyPlan) out.notes.push('只有计划日期（' + groups['计划日期'].map(function (x) { return x.code; }).join('、') + '）：计划 ≠ 实际发生，不能作为实际发生时间或履约历史凭证。');
    if (groups['未分类时间'].length) out.notes.push('有日期字段但角色未定（' + groups['未分类时间'].map(function (x) { return x.code; }).join('、') + '）：请按业务含义指定角色后重新检查，暂不据此判断历史。');
    if (hasBiz && !usableBiz) out.notes.push('业务发生时间「' + biz.code + '」有字段但没有可用时间值（空白 ' + biz.blank + ' / 无法解析 ' + biz.invalid + '）：不能作为历史判断依据。');
    else if (biz && biz.blank > 0) out.notes.push('业务发生时间「' + biz.code + '」有 ' + biz.blank + ' 行为空：这些记录无法按业务时间归期（处理方式：不纳入时间范围，保持未知）。');
    if (biz && biz.invalid > 0) out.notes.push('业务发生时间「' + biz.code + '」有 ' + biz.invalid + ' 个取值不是合法日期（可解析率 ' + biz.parsedRate + '%）：需人工确认口径或修正数据。');
    hits.filter(function (x) { return x.group !== '业务发生时间' && x.invalid > 0; }).forEach(function (x) {
      out.notes.push('「' + x.code + '」（' + x.group + '）有 ' + x.invalid + ' 个取值不是合法日期。');
    });
    return out;
  }
  function purposeHint(objId) {
    var o = R.object(objId); if (!o) return { lines: [], limits: [] };
    var pu = purposeOf(objId), fs = fieldsWithEdits(o), lines = [], limits = [];
    if (pu.kind === 'event') {
      var missing = EV_ROLES.filter(function (r) { return !pu.roles[r.key]; }).map(function (r) { return r.key; });
      lines.push('事件日志：每行一条活动记录；请核对事件标识、关联单据、活动、业务发生时间、来源记录时间、经办人或岗位等字段角色。');
      lines.push('平台获知时间取实际接入记录（' + pu.platformTime + '），不代填业务发生时间；业务发生时间缺失的行保持未知。');
      if (missing.length) limits.push('以下事件字段未识别，保持未知：' + missing.join('、') + '（不填零、不编造岗位、不据此评人）');
    } else if (pu.kind === 'org') {
      lines.push('组织 / 岗位资料：每行一条任职记录；请保留适用范围与生效、失效时间。');
      limits.push('缺失岗位、线下确认时长等未提供的取值保持未知，不推断实际责任归属。');
    } else if (pu.kind === 'doc') {
      lines.push('制度 / 知识文档：保留原有知识材料路径，不强行进入结构化数据发布。');
      limits.push('文档只作字段口径参考；涉及适用范围与生效 / 失效时间时按原文登记，未写明则留空。');
    } else if (pu.kind === 'txn') {
      lines.push('交易明细：每行一条业务明细；如需代表完整历史，请确认是否已纳入全部相关记录——未纳入的记录不会出现在结果里。');
    } else if (pu.kind === 'master') {
      lines.push('主数据：每行一个对象实体，通常全量接入以保证对象完整。');
    } else {
      limits.push('用途未确定：未确认用途前不进入后续业务建模，避免按错误口径使用。');
    }
    if (pu.candidate !== pu.kind && pu.confirmed) lines.push('人工已从候选「' + purposeName(pu.candidate) + '」修正为「' + purposeName(pu.kind) + '」。');
    if (!pu.keys.length && pu.kind !== 'doc') limits.push('未识别到标识字段，无法唯一识别记录（保持未知，不填默认值）。');
    return { lines: lines, limits: limits, purpose: pu };
  }

  /* ---------------- 人工补充（与来源观察分开保存，支持修订留痕） ---------------- */
  function noteStore() { var s = S(); if (!s.notes) s.notes = {}; return s.notes; }
  function notes(objId) { return (noteStore()[objId] || []).slice().reverse(); }
  function addNote(objId, n) {
    var o = R.object(objId); if (!o) return { err: '对象不存在' };
    if (!n || !String(n.text || '').trim()) return { err: '请填写补充内容' };
    var list = noteStore()[objId] || (noteStore()[objId] = []);
    var seq = 0; list.forEach(function (x) { seq = Math.max(seq, parseInt(String(x.id).split('-').pop(), 10) || 0); });
    var rec = { id: 'NOTE-' + (seq + 1), text: String(n.text).trim(), evidence: n.evidence || '', scope: n.scope || '',
      status: n.status || '未确认', by: n.by || '当前用户（演示，无真实身份系统）', at: now(), hist: [] };
    list.push(rec); DS.persist(); DS.bust();
    DS.audit('新增人工补充', '源数据对象 ' + objId + ' ' + o.name, '无', rec.id + ' · ' + rec.text.slice(0, 40));
    return { ok: true, note: rec };
  }
  function editNote(objId, id, patch) {
    var list = noteStore()[objId] || [], rec = list.filter(function (x) { return x.id === id; })[0];
    if (!rec) return { err: '补充不存在' };
    var from = { text: rec.text, evidence: rec.evidence, scope: rec.scope, status: rec.status };
    ['text', 'evidence', 'scope', 'status'].forEach(function (k) { if (patch[k] !== undefined) rec[k] = String(patch[k]); });
    rec.hist.push({ at: now(), by: patch.by || '当前用户（演示，无真实身份系统）', from: from, to: { text: rec.text, evidence: rec.evidence, scope: rec.scope, status: rec.status } });
    DS.persist(); DS.bust();
    DS.audit('修订人工补充', '源数据对象 ' + objId, from.text.slice(0, 40), rec.text.slice(0, 40) + ' · 修订 ' + rec.hist.length);
    return { ok: true, note: rec };
  }
  function removeNote(objId, id) {
    var store = noteStore(), list = store[objId] || [], rec = list.filter(function (x) { return x.id === id; })[0];
    if (!rec) return { err: '补充不存在' };
    store[objId] = list.filter(function (x) { return x.id !== id; });
    DS.persist(); DS.bust();
    DS.audit('删除人工补充', '源数据对象 ' + objId, rec.id + ' · ' + rec.text.slice(0, 40), '已删除（内容随审计保留）');
    return { ok: true };
  }
  function notesSnapshot(objId) { return JSON.parse(JSON.stringify(noteStore()[objId] || [])); }

  /* ---------------- 接入边界透明：总数 / 纳入 / 排除 / 未知 + 排除原因与样本 ---------------- */
  function previewDetail(objId, b) {
    var o = R.object(objId); if (!o) return null;
    var rows = R.rowsOf(o), bb = b || boundary(objId);
    var kept = filterRows(o, rows, bb), keptSet = Object.create(null);
    kept.forEach(function (r, i) { keptSet[rows.indexOf(r)] = 1; });
    var fidx = {}; R.fields(o.id).forEach(function (f, i) { fidx[f.code] = i; });
    var pkIdx = R.fields(o.id).filter(function (f) { return f.pk; }).map(function (f) { return fidx[f.code]; });
    var conds = (bb.filters || []).filter(function (f) { return fidx[f.field] !== undefined; });
    var tIdx = bb.mode === '按时间范围' && bb.timeField && fidx[bb.timeField] !== undefined ? fidx[bb.timeField] : -1;
    function blank(v) { return String(v === undefined ? '' : v).trim() === ''; }
    /* 无法判定筛选：筛选条件字段（或时间基准字段）取值为空 → 无法判断是否命中，按「不纳入」处理 */
    var filterIdx = conds.map(function (f) { return fidx[f.field]; });
    if (tIdx >= 0) filterIdx.push(tIdx);
    var undecidable = 0, undecidedKept = 0, undecidedExcluded = 0;
    /* 完整性提示：非筛选的时间类字段缺失（不当作筛选分类，只作数据完整性提示） */
    var timeFlds = fieldsWithEdits(o).filter(function (x) { return x.role === '时间字段' && filterIdx.indexOf(fidx[x.code]) < 0 && pkIdx.indexOf(fidx[x.code]) < 0; });
    var completeness = [];
    timeFlds.forEach(function (x) {
      var ms = 0, mIn = 0, mOut = 0;
      rows.forEach(function (r) {
        if (blank(r[fidx[x.code]])) { ms++; if (keptSet[rows.indexOf(r)]) mIn++; else mOut++; }
      });
      if (ms) completeness.push({ field: x.code, missing: ms, missingKept: mIn, missingExcluded: mOut });
    });
    rows.forEach(function (r) {
      var u = false, isKept = !!keptSet[rows.indexOf(r)];
      filterIdx.forEach(function (i) { if (blank(r[i])) u = true; });
      if (u) { undecidable++; if (isKept) undecidedKept++; else undecidedExcluded++; }
    });
    /* 排除原因：逐条件单独统计命中剔除的行数（各条件分别统计，不重复计入合计） */
    var reasons = [];
    conds.forEach(function (f) {
      var single = filterRows(o, rows, { mode: bb.mode, timeField: bb.timeField, from: bb.from, to: bb.to, filters: [f] });
      reasons.push({ text: f.text || (f.field + ' ' + f.op + ' ' + f.value), count: rows.length - single.length });
    });
    if (tIdx >= 0) {
      var singleT = filterRows(o, rows, { mode: '按时间范围', timeField: bb.timeField, from: bb.from, to: bb.to, filters: [] });
      reasons.push({ text: '时间范围 ' + (bb.timeField || '未指定') + ' ' + (bb.from || '') + ' ~ ' + (bb.to || '至今'), count: rows.length - singleT.length });
    }
    var excluded = rows.length - kept.length;
    var samples = rows.filter(function (r) { return !keptSet[rows.indexOf(r)]; }).slice(0, 5).map(function (r) {
      return R.fields(o.id).map(function (f, i) { return String(r[i] === undefined ? '' : r[i]); });
    });
    return {
      total: rows.length, kept: kept.length, excluded: excluded,
      undecidable: undecidable, undecidedKept: undecidedKept, undecidedExcluded: undecidedExcluded,
      completeness: completeness,
      unknown: undecidable,
      reasons: reasons, samples: samples, head: R.fields(o.id).map(function (f) { return f.code; }),
      sampleLimit: rows.length > 2000 ? '源行快照仅保留前 2000 行，计数针对已读取行' : '已读取全部 ' + rows.length + ' 行',
      denominator: '本次解析读取 ' + rows.length + ' 行',
      timeBasis: tIdx >= 0 ? (bb.timeField + ' ' + (bb.from || '') + ' ~ ' + (bb.to || '至今')) : '无时间基准（未按时间范围）',
      invalid: boundaryIssues(objId, bb),
      multiCond: conds.length, applied: !!(S().obj[objId] || {}).apply
    };
  }

  DS.sem = {
    auto: auto, fieldsWithEdits: fieldsWithEdits, summaryText: function (objId) { var s = S().obj[objId] || {}; if (s.summary) return s.summary; var o = R.object(objId); var a = o ? auto(o) : null; return a ? a.summary : ''; },
    semOf: semOf, confirmState: confirmState, saveSummary: saveSummary, confirmObj: confirmObj,
    saveField: saveField, restoreField: restoreField, adoptAll: adoptAll, bulk: bulk,
    boundary: boundary, recommend: recommend,
    srcBound: srcBound, saveSrcBound: saveSrcBound, nl2srcBound: nl2srcBound, applyNlSrcBound: applyNlSrcBound, mapFields: mapFields, fieldDict: fieldDict, saveFieldDict: saveFieldDict,
    batchAdopt: batchAdopt, batchConfirmObj: batchConfirmObj, batchTypeBoundary: batchTypeBoundary,
    previewMany: previewMany, applyMany: applyMany, templateOf: templateOf, applyTemplate: applyTemplate, rowSummary: rowSummary, saveBoundary: saveBoundary, applyBoundary: applyBoundary,
    preview: preview, filterRows: filterRows, effectiveRows: effectiveRows, nl2cond: nl2cond, objType: objType, findField: findField,
    PURPOSES: PURPOSES, purposeName: purposeName, purposeCand: purposeCand, purposeOf: purposeOf, savePurpose: savePurpose,
    purposeHint: purposeHint, eventRoles: eventRoles, grainOf: grainOf, EV_ROLES: EV_ROLES,
    notes: notes, addNote: addNote, editNote: editNote, removeNote: removeNote, notesSnapshot: notesSnapshot,
    previewDetail: previewDetail,
    boundaryIssues: boundaryIssues,
    timeEvidence: timeEvidence, TIME_RULE_VERSION: TIME_RULE_VERSION,
    isValidDate: isValidDate, saveTimeRole: saveTimeRole, timeRoleOf: timeRoleOf, TIME_GROUPS: TIME_GROUPS,
    multiTableCheck: multiTableCheck,
    resetCache: function () { CACHE = {}; }
  };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
