/* ============================================================================
 * v0.30 · 数据发布与版本（DP）
 * 职责：
 *   1) 源数据对象状态机：待解析 → 待确认 → 可发布 → 已发布 → 有更新
 *   2) 数据可用性检查（只做接入可用性，不做数据治理/清洗）
 *   3) 发布形成不可变版本快照（来源 / 字段 / 边界 / 条数 / 检查结果 / 批次）
 *   4) 下游统一按「已发布版本」取数；未发布时按草稿（已生效边界）预览
 *   5) 业务对象实例构建：属性级映射真实生效（修复“映射了还空值”）
 *   6) 全链路追溯：模型 → 对象 → 映射 → 数据版本 → 来源批次
 * ==========================================================================*/
(function (g) {
  'use strict';
  var DS = g.DS, U = g.U;
  var R = DS.reg, S = DS.sem;

  /* ---------------- 存储 ---------------- */
  function O() { return DS.state(); }
  function pubStore() { var s = O(); if (!s.pub) s.pub = {}; return s.pub; }
  function bizStore() {
    var s = O();
    if (!s.biz) s.biz = { obj: {}, rels: [], models: {}, metrics: [] };
    if (!s.biz.obj) s.biz.obj = {};
    if (!s.biz.rels) s.biz.rels = [];
    if (!s.biz.models) s.biz.models = {};
    if (!s.biz.metrics) s.biz.metrics = [];
    if (!s.biz.objGroups) s.biz.objGroups = [
      { id: 'G-PUR', name: '采购业务', order: 1 },
      { id: 'G-MASTER', name: '主数据', order: 2 },
      { id: 'G-CUSTOM', name: '企业自定义', order: 9 }
    ];
    if (!s.biz.objDefs || typeof s.biz.objDefs !== 'object') s.biz.objDefs = {};
    if (!s.biz.obj || typeof s.biz.obj !== 'object') s.biz.obj = {};
    /* 旧数据保护（返修 06）：编号非法 ≠ 可删。
     * 仅「可证明由程序生成、无业务内容且无引用」的空壳做定向迁移（保留快照、可回退、幂等）；
     * 有内容或被引用的**一律保留**，并登记为「待核对」异常（可定位、可核对恢复）；只读不改变业务资产。 */
    var bad = Object.keys(s.biz.objDefs).filter(function (k) { return !validCode(k); });
    if (bad.length) {
      var kept = [];
      s.biz.__hollow = s.biz.__hollow || { at: '', keys: [], snapshot: {} };
      s.biz.__anomaly = s.biz.__anomaly || { at: '', items: {} };
      bad.forEach(function (k) {
        var d = s.biz.objDefs[k] || {}, o2 = (s.biz.obj || {})[k] || {};
        var hasContent = (Array.isArray(d.attrs) && d.attrs.length > 0) || !!d.src || !!d.meaning || !!d.name ||
          (Array.isArray(o2.attrs) && o2.attrs.length > 0) || !!o2.src || (o2.map && Object.keys(o2.map).length > 0) ||
          (o2.boundary && o2.boundary.attr) || (o2.maps && Object.keys(o2.maps).length > 0);
        var refs = refsOfCode(s, k);
        if (hasContent || refs.length) {
          kept.push(k);
          if (!s.biz.__anomaly.items[k]) s.biz.__anomaly.items[k] = { at: now(), reason: [hasContent ? '定义或状态含内容' : '', refs.length ? ('被引用：' + refs.join('、')) : ''].filter(Boolean).join('；'), refs: refs };
        } else {
          /* 可证明的空壳：幂等迁移，保留最早快照（不覆盖已生成的快照） */
          if (s.biz.__hollow.snapshot[k] === undefined) s.biz.__hollow.snapshot[k] = { def: d, obj: o2 || null };
          if (s.biz.__hollow.keys.indexOf(k) < 0) s.biz.__hollow.keys.push(k);
          if (!s.biz.__hollow.at) s.biz.__hollow.at = now();
          delete s.biz.objDefs[k];
          if (s.biz.obj) delete s.biz.obj[k];
        }
      });
      if (s.biz.__hollow.keys.length && !s.biz.__hollow.audited) {
        s.biz.__hollow.audited = true;
        try { DS.audit('迁移非法空壳对象键', s.biz.__hollow.keys.join('、'), '存在', '已移出企业目录（快照保留于 biz.__hollow，可回退；不含内容与引用）'); } catch (e) { }
      }
      if (kept.length) { s.biz.__anomaly.at = now(); try { DS.audit('保留编号异常对象', kept.join('、'), '存在', '含内容或被引用：保留在目录并标「待核对」（不删除、不覆盖）'); } catch (e) { } }
    }
    /* 以持久化定义为准水合 DEF：无持久定义则不出现任何运行时示例 */
    Object.keys(s.biz.objDefs).forEach(function (code) {
      var d = s.biz.objDefs[code];
      if (d) { d.code = code; if (!Array.isArray(d.attrs)) d.attrs = []; if (!d.status) d.status = '启用'; DEF[code] = d; }
    });
    return s.biz;
  }
  function pad(n) { return ('0' + n).slice(-2); }
  /* 引用检查（旧数据保护 06）：模型成员 / 关系两端与中间对象 / 指标依赖（数组或对象形态都兼容） */
  function refsOfCode(s, code) {
    var out = [];
    var models = s.models || {};
    Object.keys(models).forEach(function (mid) {
      var m = models[mid] || {};
      if ((m.members || []).indexOf(code) >= 0) out.push('模型 ' + mid);
      (m.relations || []).forEach(function (r) { if (r && (r.from === code || r.to === code || r.via === code)) out.push('模型 ' + mid + ' 关系 ' + (r.name || r.id || '')); });
    });
    var rels = s.rels || [];
    (Array.isArray(rels) ? rels : Object.keys(rels).map(function (k) { return rels[k]; })).forEach(function (r) {
      if (r && (r.from === code || r.to === code || r.via === code)) out.push('关系 ' + (r.name || r.id || ''));
    });
    var mets = s.metrics || [];
    (Array.isArray(mets) ? mets : Object.keys(mets).map(function (k) { return mets[k]; })).forEach(function (mt) {
      if (mt && ((mt.deps || []).indexOf(code) >= 0 || mt.model === code)) out.push('指标 ' + (mt.name || mt.id || ''));
    });
    return out;
  }
  function now() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function hash(s) {
    var x = 5381, i; s = String(s);
    for (i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) >>> 0;
    return x.toString(16);
  }

  /* 六个采购业务对象：**可选样例**（未显式选用不进入企业目录、不占统计、不入模型对象池） */
  var EXAMPLES = {
    'OBJ-MAT': {
      name: '物料', order: 1, src: 'LO-MAT', derive: null,
      meaning: '企业采购与生产使用的物料，一行一个物料主数据。',
      attrs: [
        { code: '物料编码', req: 1, pk: 1 }, { code: '物料描述', req: 1 }, { code: '物料类型' },
        { code: '基本单位' }, { code: '物料组' }, { code: '工厂' }, { code: '状态' }
      ]
    },
    'OBJ-SUP': {
      name: '供应商', order: 2, src: 'LO-SUP', derive: null,
      meaning: '向企业提供货物或服务的外部组织，一行一个供应商。',
      attrs: [
        { code: '供应商编码', req: 1, pk: 1 }, { code: '供应商名称', req: 1 }, { code: '国家/地区' },
        { code: '城市' }, { code: '付款条件' }, { code: '供应商分组' }, { code: '币种' }, { code: '状态' }
      ]
    },
    'OBJ-PO': {
      name: '采购订单', order: 3, src: 'LO-PO', derive: 'po',
      meaning: '企业向供应商发出的采购订单，一行一张订单（由订单行汇总）。',
      attrs: [
        { code: '采购订单号', req: 1, pk: 1 }, { code: '供应商编码', req: 1 }, { code: '供应商名称' },
        { code: '订单日期' }, { code: '订单行数', auto: 1 }, { code: '交付状态' }
      ]
    },
    'OBJ-POITEM': {
      name: '采购订单行', order: 4, src: 'LO-PO', derive: null,
      meaning: '采购订单的明细行，一行一个订单行，是交付与金额的计算主体。',
      attrs: [
        { code: '采购订单号', req: 1, pk: 1 }, { code: '订单行号', req: 1, pk: 1 },
        { code: '供应商编码', req: 1 }, { code: '物料编码', req: 1 }, { code: '订单数量' },
        { code: '单位' }, { code: '订单日期' }, { code: '计划交期' }, { code: '实际到货日期' },
        { code: '到货数量' }, { code: '交付状态' }, { code: '单价(元)' }
      ]
    },
    'OBJ-RCV': {
      name: '收货记录', order: 5, src: 'LO-PO', derive: 'rcv',
      meaning: '按订单行记录的到货事实，到货数量大于 0 才形成收货记录。',
      attrs: [
        { code: '采购订单号', req: 1, pk: 1 }, { code: '订单行号', req: 1, pk: 1 },
        { code: '物料编码' }, { code: '到货数量' }, { code: '实际到货日期' }, { code: '交付状态' }
      ]
    },
    'OBJ-SUP-MAT': {
      name: '供应商供货关系', order: 6, src: 'LO-PO', derive: 'supmat',
      meaning: '供应商与物料之间的供货关系，由历史采购订单明细汇总。',
      attrs: [
        { code: '供应商编码', req: 1, pk: 1 }, { code: '物料编码', req: 1, pk: 1 },
        { code: '单价(元)' }, { code: '采购次数', auto: 1 }
      ]
    }
  };
  var SAMPLE_CODES = Object.keys(EXAMPLES);
  /* 运行时企业对象定义：只来自持久化 biz.objDefs（新用户为空） */
  var DEF = {};

  /* ---------------- 通用对象定义：目录 / 分类 / 属性 / 生命周期 ---------------- */
  function defs() {
    var b = bizStore();
    return Object.keys(DEF).filter(function (c) { return !!DEF[c]; }).sort(function (a, b2) {
      return (DEF[a].order || 99) - (DEF[b2].order || 99);
    });
  }
  /* 合法标识：拒绝空值、空白、undefined / null 及其字符串 */
  function validCode(code) { return typeof code === 'string' && code.trim() !== '' && !/^(undefined|null)$/i.test(code.trim()); }
  /* 新建对象编码规则（07）：去首尾空白并统一大写后判定 —— 1–40 位、首位英文字母，后续允许
   * 英文字母 / 数字 / 短横线 / 下划线；保留值（NULL / UNDEFINED 等）一律拒绝。
   * 该规则只用于「新建」；既有编号（含旧版 41 位合法编号）不套用长度限制、不批量改码。 */
  var CODE_RE = /^[A-Z][A-Z0-9_-]{0,39}$/;
  var RESERVED_CODES = ['NULL', 'UNDEFINED', 'NAN', 'INFINITY', 'TRUE', 'FALSE', 'OBJECT', 'ARRAY', 'STRING', 'NUMBER'];
  function normalizeCode(v) { return String(v === undefined || v === null ? '' : v).trim().toUpperCase(); }
  function checkObjectCode(v) {
    bizStore();
    var norm = normalizeCode(v);
    if (!norm) return { ok: false, code: '', err: '对象编码不能为空' };
    if (RESERVED_CODES.indexOf(norm) >= 0) return { ok: false, code: norm, err: '“' + norm + '”是系统保留值，不能作为对象编码' };
    if (!CODE_RE.test(norm)) return { ok: false, code: norm, err: '对象编码需 1–40 位、英文大写字母开头，仅含字母、数字、短横线（-）和下划线（_）：' + norm };
    if (DEF[norm]) return { ok: false, code: norm, dup: true, err: '对象编码 ' + norm + ' 已存在，请换一个或留空自动生成' };
    return { ok: true, code: norm };
  }
  function def(code) { bizStore(); return DEF[code] || null; }
  /* 可选样例：与企业目录分开登记；未显式选用则不出现在目录、统计与模型对象池 */
  /* 旧数据异常台账（06）：保留的编号异常项 + 已迁移空壳快照，供核对与恢复 */
  function anomalies() {
    var b = bizStore();
    return { hollow: (b.__hollow || { at: '', keys: [], snapshot: {} }), kept: (b.__anomaly || { at: '', items: {} }) };
  }
  function restoreHollow(key) {
    var b = bizStore(), h = b.__hollow || {};
    if (!h.snapshot || h.snapshot[String(key)] === undefined) return { err: '没有该键的迁移快照：' + String(key) };
    b.objDefs = b.objDefs || {};
    if (b.objDefs[key]) return { err: '该键已存在于目录，未覆盖' };
    var snap = h.snapshot[String(key)];
    b.objDefs[key] = snap.def; if (snap.obj) { b.obj = b.obj || {}; b.obj[key] = snap.obj; }
    h.keys = (h.keys || []).filter(function (k) { return k !== String(key); });
    DS.persist(); DS.bust();
    DS.audit('恢复迁移快照', String(key), '已移出目录', '已按快照恢复（不覆盖现有定义）');
    return { ok: true };
  }
  /* 仅由用户显式确认后移除「待核对」项（不自动删除） */
  function dropAnomaly(key) {
    var b = bizStore();
    if (!b.objDefs || b.objDefs[key] === undefined) return { err: '该待核对项不存在' };
    var refs = refsOfCode(b, key);
    if (refs.length) return { err: '该项仍被引用，请先解除引用：' + refs.join('、'), refs: refs, blocked: true };
    delete b.objDefs[key]; if (b.obj) delete b.obj[key];
    if (b.__anomaly && b.__anomaly.items) delete b.__anomaly.items[key];
    DS.persist(); DS.bust();
    DS.audit('移除待核对对象', String(key), '保留未删', '用户显式确认后移除（无引用）');
    return { ok: true };
  }
  function examples() { return SAMPLE_CODES.map(function (c) { var d = clone(EXAMPLES[c]); d.code = c; d.kind = 'platform'; d.sample = true; return d; }); }
  function installExamples(codes) {
    var b = bizStore(), added = [], skipped = [];
    (codes && codes.length ? codes : SAMPLE_CODES).forEach(function (code) {
      if (!EXAMPLES[code]) return;
      if (b.objDefs[code]) { skipped.push(code); return; }
      var d = clone(EXAMPLES[code]); if (!Array.isArray(d.attrs)) d.attrs = [];
      d.code = code; d.kind = 'platform'; d.category = 'G-PUR'; d.status = '启用';
      b.objDefs[code] = d; DEF[code] = d;
      objState(code);   /* 按定义生成属性与基线映射（来源为演示源数据对象） */
      added.push(code);
    });
    if (added.length) { DS.persist(); DS.bust(); DS.audit('装入示例业务对象', added.join('、'), '未选用', '已装入 ' + added.length + ' 个示例对象（可选样例）'); }
    return { ok: added, skipped: skipped };
  }
  function groups() { return bizStore().objGroups.slice().sort(function (a, b) { return (a.order || 9) - (b.order || 9); }); }
  function nextCode(kind) {
    var prefix = kind === 'platform' ? 'OBJ-S-' : 'OBJ-C-', n = 1;
    while (DEF[prefix + ('000' + n).slice(-3)]) n++;
    return prefix + ('000' + n).slice(-3);
  }
  function cleanAttrs(list) {
    var seen = {};
    return (list || []).map(function (a) {
      var code = String(a.code || a.name || '').trim();
      if (!code || seen[code]) return null;
      seen[code] = 1;
      return { code: code, label: String(a.label || code).trim(), type: a.type || '文本', req: a.req ? 1 : 0, pk: a.pk ? 1 : 0, auto: a.auto ? 1 : 0, constraint: a.constraint || '', status: '启用' };
    }).filter(Boolean);
  }
  function createObject(opt) {
    opt = opt || {};
    bizStore();
    var name = String(opt.name || '').trim();
    if (!name) return { err: '对象名称不能为空' };
    var kind = opt.kind === 'platform' ? 'platform' : 'custom';
    var rawCode = String(opt.code || '').trim();
    var code = rawCode ? '' : nextCode(kind);
    if (rawCode) {
      var chk = checkObjectCode(rawCode);
      if (!chk.ok) return { err: chk.err, field: 'code', dup: !!chk.dup };
      code = chk.code;
    }
    var src = opt.src || '';
    var attrs = cleanAttrs(opt.attrs);
    /* 按来源生成初始属性：仅当调用方明确要求（attrsFromSrc === true），或旧调用未表态
     * （undefined → 兼容旧默认）。attrsFromSrc === false 表示用户明确选择先只关联来源。 */
    var legacyFromSrc = (opt.attrsFromSrc === undefined);
    var wantFromSrc = opt.attrsFromSrc === true || (legacyFromSrc && !!src);
    var fromSrc = false;
    if (!attrs.length && wantFromSrc && src && obj(src)) {
      var fs = fieldsOf(src);
      var pkNames = ['采购订单号', '订单行号', '供应商编码', '物料编码'];
      var pks = fs.filter(function (f) { return pkNames.indexOf(f.code) >= 0; });
      if (!pks.length && fs.length) pks = [fs[0]];
      attrs = fs.map(function (f) {
        var isPk = pks.some(function (p) { return p.code === f.code; });
        return { code: f.code, label: f.name || f.code, type: f.type || '文本', req: isPk ? 1 : 0, pk: isPk ? 1 : 0 };
      });
      fromSrc = attrs.length > 0;
    }
    /* 07：允许创建「无属性、无来源」的业务对象；属性稍后在详情「业务属性」维护或从数据对象带入 */
    var d = {
      name: name, order: Object.keys(DEF).length + 1, src: src, derive: null,
      meaning: String(opt.meaning || '').trim() || ('企业自定义业务对象：' + name),
      kind: kind, category: opt.category || 'G-CUSTOM', group: opt.group || '',
      status: '启用', code: code, createdAt: now(), attrs: attrs,
      attrFromSrc: fromSrc
    };
    var b = bizStore();
    b.objDefs[code] = d; DEF[code] = d;
    var os = objState(code);
    os.src = src; os.attrs = clone(attrs); os.map = {}; os.maps = {};
    if (src) os.maps[src] = suggest(code, src);
    os.map = os.maps[src] || {};
    os.boundary = { attr: '', op: 'ne', value: '', text: '' };
    os.meaning = d.meaning;
    DS.persist(); DS.audit('新建业务对象', code + ' ' + name, '—', '来源 ' + (src || '未关联') + ' · ' + attrs.length + ' 个属性' + (attrs.length ? '' : '（空对象：属性稍后在详情维护或从数据对象带入）'));
    return { ok: code, def: d };
  }
  function updateObject(code, patch) {
    var d = DEF[code]; if (!d) return { err: '对象不存在' };
    patch = patch || {};
    ['name', 'meaning', 'category', 'group', 'status'].forEach(function (k) { if (patch[k] !== undefined) d[k] = patch[k]; });
    if (patch.source !== undefined && patch.source !== d.src) {
      d.src = patch.source;
      var os = objState(code);
      os.src = patch.source;
      if (patch.source && !os.maps[patch.source]) os.maps[patch.source] = suggest(code, patch.source);
      os.map = os.maps[patch.source] || {};
    }
    bizStore().objDefs[code] = d;
    DS.persist(); DS.bust();
    return { ok: true, def: d };
  }
  function copyObject(code) {
    var d = DEF[code]; if (!d) return { err: '对象不存在' };
    var base = d.name + ' 副本', name = base, n = 2;
    while (defs().some(function (c) { return DEF[c].name === name; })) { name = base + ' ' + n; n++; }
    var copy = clone(d);
    copy.name = name; copy.code = nextCode('custom'); copy.kind = 'custom'; copy.category = 'G-CUSTOM';
    copy.status = '启用'; copy.createdAt = now(); copy.order = Object.keys(DEF).length + 1;
    copy.attrs = (copy.attrs || []).map(function (a) { a.status = '启用'; return a; });
    var b = bizStore();
    b.objDefs[copy.code] = copy; DEF[copy.code] = copy;
    var src = objState(code), os = objState(copy.code);
    os.attrs = clone(copy.attrs); os.src = copy.src || '';
    os.maps = clone(src.maps || {}); os.map = os.maps[os.src] || {}; os.meaning = copy.meaning;
    DS.persist(); DS.audit('复制业务对象', code + ' → ' + copy.code, code, copy.name);
    return { ok: copy.code, def: copy };
  }
  function setObjectStatus(code, status) {
    var d = DEF[code]; if (!d) return { err: '对象不存在' };
    d.status = status === '停用' ? '停用' : '启用';
    bizStore().objDefs[code] = d; DS.persist(); DS.bust();
    DS.audit(d.status === '停用' ? '停用业务对象' : '启用业务对象', code + ' ' + d.name, '', '引用模型 ' + references(code).length + ' 个');
    return { ok: true };
  }
  function deleteObject(code) {
    if (!validCode(code)) return { err: '非法对象标识，未执行删除：' + String(code), invalid: true };
    var d = DEF[code]; if (!d) return { err: '业务对象不存在：' + code, missing: true };
    var refs = references(code);
    if (refs.length) return { err: '对象已被模型引用，不能直接删除', refs: refs, needConfirm: false };
    var b = bizStore();
    delete b.objDefs[code];
    delete b.obj[code];
    delete DEF[code];
    var st0 = O();
    if (st0.objSrc) delete st0.objSrc[code];
    /* 清理该对象的读缓存与相关派生状态，避免删除后复活或让同名新对象继承旧映射 */
    Object.keys(FP_CACHE).forEach(function (k) { if (k.indexOf(code + '|') === 0) delete FP_CACHE[k]; });
    if (b.membersMeta) { /* 模型成员引用已在 references() 中阻断，这里不做级联 */ }
    DS.persist(); DS.bust();
    DS.audit('删除业务对象', code + ' ' + d.name, '已存在', '物理删除对象定义、映射状态与实例读缓存（不涉及数据源与已发布数据版本）');
    return { ok: true, name: d.name, code: code };
  }
  function addAttr(code, a) {
    var d = DEF[code]; if (!d) return { err: '对象不存在' };
    a = a || {};
    var label0 = String(a.label || '').trim();
    var given0 = String(a.code || '').trim();
    if (!given0 && !label0) return { err: '请填写显示名（属性编码可自动生成）' };
    var newCode = given0 || nextAttrCode(code);
    var aa = cleanAttrs([{ code: newCode, label: label0 || newCode, type: a.type, req: a.req, pk: a.pk, constraint: a.constraint, auto: a.auto }])[0];
    if (!aa) return { err: '属性编码不能为空' };
    if ((d.attrs || []).some(function (x) { return x.code === aa.code; })) return { err: '属性 ' + aa.code + ' 已存在' };
    aa.autoCode = given0 ? 0 : 1;           /* 自动生成的编码：界面默认只展示显示名 */
    aa.unit = String(a.unit || '');
    aa.from = a.from || null;               /* 来源溯源（从数据对象带入时记录） */
    d.attrs = (d.attrs || []).concat([aa]);
    var os = objState(code);
    os.attrs = (os.attrs || []).concat([clone(aa)]);
    Object.keys(os.maps || {}).forEach(function (sid) {
      var f = (fieldsOf(sid) || []).filter(function (x) { return x.code === aa.code; })[0];
      os.maps[sid][aa.code] = f ? { source: sid, field: f.code, status: '待确认', conf: '中', evidence: '新增属性：来源同名字段' } : { source: sid, field: '', status: '待确认', conf: '低', evidence: '新增属性，需人工映射' };
    });
    bizStore().objDefs[code] = d; DS.persist(); DS.bust();
    DS.audit('新增对象属性', code + ' · ' + aa.code, '—', (aa.label || aa.code) + (aa.autoCode ? '（编码自动生成）' : ''));
    return { ok: true, attr: aa };
  }
  /* 属性编码自动生成（08）：对象内唯一、稳定；重命名显示名不影响引用（编码不再变化） */
  function nextAttrCode(code) {
    var d = DEF[code] || {}, n = 1, out = '';
    do { out = 'ATTR-' + ('00' + n).slice(-3); n++; }
    while ((d.attrs || []).some(function (a) { return a.code === out; }));
    return out;
  }
  function updateAttr(code, attrCode, patch) {
    var d = DEF[code]; if (!d) return { err: '对象不存在' };
    var a = (d.attrs || []).filter(function (x) { return x.code === attrCode; })[0]; if (!a) return { err: '属性不存在' };
    ['label', 'type', 'constraint', 'status'].forEach(function (k) { if (patch[k] !== undefined) a[k] = patch[k]; });
    if (patch.req !== undefined) a.req = patch.req ? 1 : 0;
    if (patch.pk !== undefined) a.pk = patch.pk ? 1 : 0;
    var os = objState(code), oa = (os.attrs || []).filter(function (x) { return x.code === attrCode; })[0];
    if (oa) { oa.label = a.label; oa.type = a.type; oa.constraint = a.constraint; oa.req = a.req; oa.pk = a.pk; oa.status = a.status || '启用'; }
    bizStore().objDefs[code] = d; DS.persist(); DS.bust();
    DS.audit('编辑对象属性', code + ' · ' + attrCode, '', '必填 ' + (a.req ? '是' : '否') + ' · 约束 ' + (a.constraint || '无'));
    return { ok: true };
  }
  function attrRefs(code, attrCode) {
    var b = bizStore(), out = [];
    Object.keys(b.models || {}).forEach(function (mid) {
      var m = b.models[mid], hitRel = [], hitMet = [];
      (m.relations || []).forEach(function (r) {
        if (r.from !== code && r.to !== code && r.via !== code) return;
        (r.joins || []).forEach(function (j) { if (j.l === attrCode || j.r === attrCode) hitRel.push(r); });
      });
      (m.metricIds || []).forEach(function (metId) {
        var mt = (b.metrics || []).filter(function (x) { return x.id === metId; })[0];
        if (mt && (mt.deps || []).some(function (d0) { return d0 === code + '.' + attrCode; })) hitMet.push(mt.name || metId);
      });
      if (hitRel.length || hitMet.length) {
        out.push({ id: mid, name: m.name, relations: hitRel.map(function (r) { return r.name || r.id; }), metrics: hitMet });
      }
    });
    return out;
  }
  function copyAttr(code, attrCode) {
    var d = DEF[code]; if (!d) return { err: '对象不存在' };
    var a = (d.attrs || []).filter(function (x) { return x.code === attrCode; })[0]; if (!a) return { err: '属性不存在' };
    var n = 1, nc = attrCode + '_C' + ('00' + n).slice(-2);
    while ((d.attrs || []).some(function (x) { return x.code === nc; })) { n++; nc = attrCode + '_C' + ('00' + n).slice(-2); }
    var c = clone(a); c.code = nc; c.pk = 0; c.req = 0; c.label = (a.label || a.code) + ' 副本'; c.status = '启用';
    d.attrs.push(c);
    var os = objState(code); os.attrs = os.attrs || []; os.attrs.push(clone(c));
    bizStore().objDefs[code] = d; DS.persist(); DS.bust();
    DS.audit('复制对象属性', code + ' · ' + attrCode + ' → ' + nc, attrCode, c.label);
    return { ok: true, code: nc, name: c.label };
  }
  function setAttrStatus(code, attrCode, status) {
    var d = DEF[code]; if (!d) return { err: '对象不存在' };
    var a = (d.attrs || []).filter(function (x) { return x.code === attrCode; })[0]; if (!a) return { err: '属性不存在' };
    var st = status === '停用' ? '停用' : '启用';
    if (st === '停用') {
      var os = objState(code);
      if (a.pk && (os.attrs || []).filter(function (x) { return x.pk && x.status !== '停用' && x.code !== attrCode; }).length === 0) {
        return { err: '不能停用对象最后一个标识属性', impacts: ['对象身份标识会失效，模型无法识别记录'], blocked: true };
      }
      if (os.boundary && os.boundary.attr === attrCode) {
        return { err: '该属性正在作为对象业务边界，不能直接停用', impacts: ['业务边界：' + (os.boundary.text || attrCode)], blocked: true };
      }
    }
    a.status = st; updateAttr(code, attrCode, { status: st });
    DS.audit(st === '停用' ? '停用对象属性' : '启用对象属性', code + ' · ' + attrCode, st === '停用' ? '启用' : '停用', st);
    return { ok: true, status: st };
  }
  function removeAttr(code, attrCode) {
    var d = DEF[code]; if (!d) return { err: '对象不存在' };
    var refs = attrRefs(code, attrCode);
    if (refs.length) return { err: '属性已被模型关系或指标引用，不能直接删除', refs: refs, blocked: true };
    var os = objState(code);
    if (os.boundary && os.boundary.attr === attrCode) return { err: '该属性正在作为对象业务边界，请先清除边界', blocked: true, impacts: ['业务边界：' + (os.boundary.text || attrCode)] };
    if ((d.attrs || []).filter(function (x) { return x.code === attrCode; })[0].pk && (d.attrs || []).filter(function (x) { return x.pk && x.code !== attrCode; }).length === 0) return { err: '不能删除对象最后一个标识属性', blocked: true, impacts: ['对象身份标识会失效'] };
    d.attrs = (d.attrs || []).filter(function (x) { return x.code !== attrCode; });
    os.attrs = (os.attrs || []).filter(function (x) { return x.code !== attrCode; });
    Object.keys(os.maps || {}).forEach(function (sid) { delete os.maps[sid][attrCode]; });
    delete os.map[attrCode];
    bizStore().objDefs[code] = d; DS.persist(); DS.bust();
    DS.audit('删除对象属性', code + ' · ' + attrCode, '启用', '物理删除对象属性与映射（已确认无模型/指标引用）');
    return { ok: true };
  }
  function groupRefs(id) {
    return Object.keys(DEF).filter(function (code) { return DEF[code] && DEF[code].category === id; }).map(function (code) { return code + ' ' + DEF[code].name; });
  }
  function deleteGroup(id) {
    var g = bizStore().objGroups.filter(function (x) { return x.id === id; })[0]; if (!g) return { err: '分类不存在' };
    var refs = groupRefs(id);
    if (refs.length) return { err: '分类下仍有业务对象，不能删除', impacts: refs, blocked: true };
    bizStore().objGroups = bizStore().objGroups.filter(function (x) { return x.id !== id; });
    DS.persist(); DS.audit('删除对象分类', id + ' ' + g.name, '已存在', '分类下无业务对象');
    return { ok: true };
  }
  function addGroup(name) {
    name = String(name || '').trim(); if (!name) return { err: '分类名称不能为空' };
    var b = bizStore(); if (b.objGroups.some(function (g) { return g.name === name; })) return { err: '分类已存在' };
    var id = 'G-' + String(Date.now()).slice(-6);
    b.objGroups.push({ id: id, name: name, order: b.objGroups.length + 1 });
    DS.persist(); return { ok: id };
  }
  function renameGroup(id, name) {
    var g = bizStore().objGroups.filter(function (x) { return x.id === id; })[0]; if (!g) return { err: '分类不存在' };
    g.name = String(name || '').trim() || g.name; DS.persist(); return { ok: true };
  }
  function references(code) {
    var b = bizStore(), out = [];
    Object.keys(b.models || {}).forEach(function (id) {
      var m = b.models[id], member = (m.members || []).indexOf(code) >= 0;
      var rel = (m.relations || []).filter(function (r) { return r.from === code || r.to === code || r.via === code; });
      if (member || rel.length) out.push({ id: id, name: m.name, status: m.status || '草稿', version: m.version || '', member: member, relations: rel.length, metrics: (m.metricIds || []).length });
    });
    return out;
  }
  function modelsUsingMetric(metricId) {
    var b = bizStore(), out = [];
    Object.keys(b.models || {}).forEach(function (id) {
      var m = b.models[id];
      if ((m.metricIds || []).indexOf(metricId) >= 0) out.push({ id: id, name: m.name, status: m.status || '草稿', version: m.version || '' });
    });
    return out;
  }

  /* ---------------- 数据对象状态 ---------------- */
  function obj(id) { return R.object(id); }
  function fieldsOf(id) { return R.fields(id); }
  function fieldMap(id) {
    var m = {}; fieldsOf(id).forEach(function (f, i) { m[f.code] = { f: f, i: i }; });
    return m;
  }
  /* 由字段列表（版本字段快照或当前结构）建立索引——保证与所用行来自同一份解析结果 */
  function fieldMapOf(list) {
    var m = {}; (list || []).forEach(function (f, i) { m[f.code] = { f: f, i: i }; });
    return m;
  }
  function draftRows(id) {
    var o = obj(id); if (!o) return [];
    if (o.enabled === false) return [];
    return S.effectiveRows(id, R.rowsOf(o));
  }
  function version(id, vid) {
    var p = pubStore()[id]; if (!p || !p.list) return null;
    return p.list.filter(function (v) { return v.id === vid; })[0] || null;
  }
  function versions(id) { var p = pubStore()[id]; return p && p.list ? p.list.slice() : []; }
  function current(id) { var p = pubStore()[id]; return p && p.current ? version(id, p.current) : null; }

  function boundaryBrief(id) {
    var b = S.boundary(id); if (!b) return '全量';
    var s = b.mode;
    if (b.mode === '按时间范围') s += ' · ' + [b.timeField, b.from, b.to].filter(Boolean).join(' ');
    if (b.filters && b.filters.length) s += ' · ' + b.filters.map(function (f) { return f.text || (f.field + ' ' + f.op + ' ' + f.value); }).join('；');
    return s;
  }
  function fp(id) {
    var o = obj(id); if (!o) return '';
    var fs = fieldsOf(id).map(function (f) { return f.code; }).join(',');
    /* 不纳入 lastParseAt：解析时间单独变化不算数据变更；内容变化由 contentHash 反映 */
    return hash([o.parseState || '', fs, boundaryBrief(id), draftRows(id).length, contentHash(id),
      S.semOf(id).apply ? 1 : 0, JSON.stringify(purposeSubstance(id)), JSON.stringify(notesSubstance(id)),
      JSON.stringify(R.fieldSrc ? R.fieldSrc(id) : {})].join('|'));
  }
  /* 内容指纹：按内容本身计算，缓存键含唯一解析令牌与边界（不含时间），
   * 使「同名 / 同行数 / 同一分钟内换内容」也能被识别，且解析时间单独变化不算数据变更。 */
  var FP_CACHE = {};
  function contentHash(id) {
    var rows = draftRows(id), o = obj(id) || {}, sm = S.semOf(id) || {};
    var key = id + '|' + rows.length + '|' + (o.parseToken || '') + '|' + boundaryBrief(id) + '|' + (sm.apply ? 1 : 0) + '|' + JSON.stringify(R.fieldSrc ? R.fieldSrc(id) : {});
    if (FP_CACHE[key] !== undefined) return FP_CACHE[key];
    var h = hash(rows.map(function (r) { return (r || []).join('\u0001'); }).join('\u0002'));
    FP_CACHE[key] = h; return h;
  }

  /* 用途 / 人工补充：完整快照（用于冻结到版本）+ 实质子集（用于判断是否有实质变化） */
  function purposeSnapshot(id) {
    var p = (S.purposeOf ? S.purposeOf(id) : null) || {};
    var roles = p.roles ? Object.keys(p.roles).sort().map(function (k) { return k + '=' + (p.roles[k] || ''); }) : [];
    return {
      kind: p.kind || '', kindName: (S.purposeName ? S.purposeName(p.kind) : (p.kind || '')),
      candidate: p.candidate || '', confirmed: !!p.confirmed, grain: p.grain || '', idMode: p.idMode || '',
      keys: (p.keys || []).slice(), roles: roles, scope: p.scope || '',
      effectiveFrom: p.effectiveFrom || '', effectiveTo: p.effectiveTo || '',
      by: p.by || '', at: p.at || '', platformTime: p.platformTime || '未知'
    };
  }
  function purposeSubstance(id) {
    var s = purposeSnapshot(id);
    return { kind: s.kind, confirmed: s.confirmed, grain: s.grain, idMode: s.idMode, keys: s.keys, roles: s.roles,
      scope: s.scope, effectiveFrom: s.effectiveFrom, effectiveTo: s.effectiveTo };
  }
  function notesSubstance(id) {
    return (S.notes ? S.notes(id) : []).map(function (n) { return { id: n.id, text: n.text, evidence: n.evidence, scope: n.scope, status: n.status }; });
  }

  // 已发布版本保留当时的字段口径。旧快照只比较其实际保存过的结构。
  function fieldSnapshot(id) {
    return fieldsOf(id).map(function (f) { return { code: f.code, name: f.name, type: f.type, pk: !!f.pk, req: !!f.req }; });
  }
  function semanticsSnapshot(id) {
    return { description: S.summaryText(id), fields: S.fieldsWithEdits(obj(id)).map(function (x) {
      return { code: x.code, meaning: x.cn, role: x.role, caliber: x.caliber, status: x.status };
    }) };
  }
  function stale(id) {
    var v = current(id); if (!v) return false;
    if (v.fp !== fp(id)) return true;
    if (JSON.stringify(v.fields) !== JSON.stringify(fieldSnapshot(id))) return true;
    if (v.semantics && JSON.stringify(v.semantics) !== JSON.stringify(semanticsSnapshot(id))) return true;
    if (v.purposeSub && JSON.stringify(v.purposeSub) !== JSON.stringify(purposeSubstance(id))) return true;
    if (v.notesSub && JSON.stringify(v.notesSub) !== JSON.stringify(notesSubstance(id))) return true;
    if (v.fieldSrc !== undefined && JSON.stringify(v.fieldSrc) !== JSON.stringify(R.fieldSrc ? R.fieldSrc(id) : {})) return true;
    return false;
  }

  function state(id) {
    var o = obj(id); if (!o) return { key: 'none', label: '对象不存在' };
    if (o.kind === '知识文档') return { key: 'doc', label: '知识文档', tone: '' };
    var fs = fieldsOf(id);
    if (!fs.length || o.parseState === '无法访问' || o.parseState === '失败') return { key: 'raw', label: '待解析' };
    var av = avail(id);
    var v = current(id);
    if (v) return stale(id) ? { key: 'stale', label: '有更新', ver: v.id, at: v.at } : { key: 'pub', label: '已发布', ver: v.id, at: v.at };
    if (av.status === '阻断') return { key: 'todo', label: '待确认', tone: 'bad', avail: av };
    var pend = pendingSem(id);
    if (pend.length) return { key: 'todo', label: '待确认', tone: 'warn', avail: av, pending: pend.length };
    return { key: 'ready', label: av.warns ? '可发布 · 有提醒' : '可发布', tone: av.warns ? 'warn' : 'ok', avail: av };
  }

  function pendingSem(id) {
    if (!S || !S.fieldsWithEdits) return [];
    return S.fieldsWithEdits(obj(id)).filter(function (f) { return f.status === '待确认' || f.status === '识别失败'; });
  }

  /* ---------------- 可用性检查（接入视角，不做治理） ---------------- */
  function avail(id) {
    var o = obj(id), items = [];
    var src = o ? R.source(o.src) : null;
    function add(key, label, level, note) { items.push({ key: key, label: label, level: level, note: note }); }

    if (!o) return { status: '阻断', items: [{ key: 'obj', label: '数据对象存在', level: 'error', note: '对象不存在' }], errors: 1, warns: 0 };
    add('src', '来源已连接', src && src.enabled ? 'ok' : 'error', src ? (src.enabled ? src.name + ' · ' + (src.type || '') : '来源已停用') : '来源不存在');
    var parsed = o.parseState === '成功' || o.parseState === '部分成功';
    add('parse', '解析完成', parsed ? 'ok' : 'error', (o.parseState || '未解析') + (o.parseNote ? '（' + o.parseNote + '）' : ''));
    /* 失效条件（整列消失）：显式阻断，禁止静默跳过并扩大范围 */
    var badConds = (S.boundaryIssues ? S.boundaryIssues(id) : []);
    if (badConds.length) add('cond', '接入条件有效', 'error', '以下条件字段在当前结构中不存在，无法判定：' + badConds.join('、') + '（请重新选择字段或改回全量）');

    var fs = fieldsOf(id);
    add('fields', '结构已识别', fs.length ? 'ok' : 'error', fs.length ? fs.length + ' 个字段' : '未生成字段结构');
    var pk = fs.filter(function (f) { return f.pk; });
    add('pk', '对象标识可用', pk.length ? 'ok' : 'warn', pk.length ? ('标识：' + pk.map(function (f) { return f.code; }).join(' + ')) : '未识别到主键，无法唯一识别记录');

    var pend = pendingSem(id);
    add('sem', '字段语义确认', pend.length ? 'warn' : 'ok', pend.length ? (pend.length + ' 个字段待确认：' + pend.slice(0, 3).map(function (f) { return f.code; }).join('、') + (pend.length > 3 ? '…' : '')) : '无待确认字段');

    var rows = draftRows(id);
    var bbrief = boundaryBrief(id);
    add('rows', '边界内有记录', rows.length ? 'ok' : 'error', rows.length ? (rows.length + ' 条 · ' + (!(S.semOf(id) || {}).apply && bbrief !== '全量' ? '全量（推荐边界未生效）' : bbrief)) : '当前边界内没有记录，请调整接入边界');

    /* 主键唯一性（真实计算） */
    if (rows.length && pk.length) {
      var fidx = fieldMap(id), seen = {}, dup = 0, sample = [];
      rows.forEach(function (r) {
        var k = pk.map(function (f) { var i = (fidx[f.code] || {}).i; return String(i === undefined ? '' : r[i]); }).join('|');
        if (k.replace(/\|/g, '') === '') return;
        if (seen[k]) { dup++; if (sample.length < 3) sample.push(k); } else seen[k] = 1;
      });
      add('dup', '主键唯一', dup ? 'error' : 'ok', dup ? (dup + ' 条重复（如 ' + sample.join('，') + '）') : '边界内无重复标识');
    } else if (rows.length) {
      add('dup', '主键唯一', 'warn', '缺少主键，无法校验唯一性');
    }

    /* 必填完整性（真实计算） */
    var req = fs.filter(function (f) { return f.req; });
    if (rows.length && req.length) {
      var fidx2 = fieldMap(id), bad = 0, worst = null;
      req.forEach(function (f) {
        var i = (fidx2[f.code] || {}).i, empty = 0;
        rows.forEach(function (r) { if (String(r[i] === undefined ? '' : r[i]).trim() === '') empty++; });
        if (empty) { bad += empty; if (!worst || empty > worst.n) worst = { f: f.code, n: empty }; }
      });
      add('req', '必填字段完整', bad ? 'warn' : 'ok', bad ? (bad + ' 处空值，最多：' + worst.f + '（' + worst.n + ' 条）') : '必填字段无空值');
    }

    /* 边界是否真正生效 */
    var sm = S.semOf(id) || {};
    var b = S.boundary(id) || {};
    if (b.saved && !sm.apply) add('apply', '接入边界', 'warn', '边界已保存但未生效，发布会按全量 ' + rows.length + ' 条接入');
    else if (!b.saved && bbrief !== '全量') {
      var rawN = R.rowsOf(o).length, recN = (S.preview(id) || { kept: rawN }).kept;
      if (recN < rawN) add('apply', '接入边界', 'warn', '系统推荐边界未采纳（推荐 ' + recN + ' / 全量 ' + rawN + ' 条），发布会按全量 ' + rows.length + ' 条接入');
      else add('apply', '接入边界', 'ok', '系统推荐边界（当前不减少记录，全量 ' + rawN + ' 条）');
    }
    else add('apply', '接入边界', 'ok', sm.apply ? '按保存边界生效 · ' + rows.length + ' 条' : '全量（无保存边界）');

    /* 多币种：存在币种字段、边界内出现多种币种、且缺少折算依据时，不得暗示可以直接合计 */
    var currF = fs.filter(function (f) { return /币种|货币|WAERS|CURR/i.test(f.code + (f.name || '')); })[0];
    var currSet = {};
    if (rows.length && currF) {
      var ci = (fieldMap(id)[currF.code] || {}).i;
      rows.forEach(function (r) { var v = String(ci === undefined ? '' : r[ci]).trim(); if (v) currSet[v] = 1; });
      var rateF = fs.filter(function (f) { return /汇率|折算|兑换|RATE|KURS/i.test(f.code + (f.name || '')); })[0];
      var cn = Object.keys(currSet);
      if (cn.length > 1 && !rateF) add('curr', '多币种折算依据', 'warn', '边界内含 ' + cn.length + ' 种币种（' + cn.slice(0, 4).join(' / ') + '）且未识别汇率 / 折算字段，金额类字段不得直接合计；跨币种分析请先补折算依据');
      else if (cn.length > 1) add('curr', '多币种折算依据', 'ok', '边界内含 ' + cn.length + ' 种币种，已识别折算字段 ' + rateF.code);
    }
    /* 只有汇总 / 缺过程记录：按字段与真实值判定（规则式，含规则版本），不阻断无关使用 */
    var hasTime = fs.some(function (f) { return f.type === '日期' || /日期|时间|date/i.test(f.code + (f.name || '')); });
    var hasDetailId = fs.some(function (f) { return f.pk; });
    var te = (S.timeEvidence ? S.timeEvidence(id) : null);
    if (rows.length && o.kind !== '知识文档' && te) {
      /* 按证据输出（含规则版本）：无字段 / 只有记录导入 / 只有计划 / 角色未定 / 有字段但无可用值 / 有空值或非法值 */
      if (!te.hits.length) add('proc', '过程记录', 'warn', te.notes[0] + '（规则 ' + te.ruleVersion + '）');
      else if (!te.hasBusinessTime) add('proc', '业务发生时间', 'warn', (te.notes[0] || '缺少可用的业务发生时间') + '（规则 ' + te.ruleVersion + '）');
      else if (!te.usableBusinessTime) add('proc', '业务发生时间可用性', 'warn', te.notes.join('；') + '（规则 ' + te.ruleVersion + '）');
      else if (te.groups['业务发生时间'][0].blank > 0 || te.groups['业务发生时间'][0].invalid > 0) add('proc', '业务发生时间完整', 'warn', te.notes.join('；') + '（规则 ' + te.ruleVersion + '）');
    } else if (rows.length && o.kind !== '知识文档' && !hasTime) {
      add('proc', '过程记录', 'warn', '该对象没有时间字段，只能用于当前快照类判断，不宜作为过程 / 履约历史分析');
    }
    /* 用途限制：结合来源用途与标识，触发依据＝当前字段与范围，不写死对象名 */
    var pu = (S.purposeOf && S.purposeOf(id)) || {};
    if (pu.kind === 'event' && !hasTime) add('evtime', '事件时间字段', 'warn', '事件日志缺少可识别的时间字段，无法按业务发生时间组织活动；历史判断受限（可人工修正时间角色后重新检查）');
    if (o.kind !== '知识文档' && !hasDetailId) add('idmod', '对象标识', 'warn', '未识别到标识字段；不影响接入，但会影响后续对象设计（请勿据此编造标识）');
    /* 多表 / 语言限定（v1.2）：只有「取值证据」才阻断 —— 同一记录在多个语言下重复且无语言限定；
     * 单表普通字段（含语言 / 文本类字段名）按当前粒度直接读取，允许发布；
     * 未接通元数据的来源（MOCK / 非本地）只作提醒，不阻断无关使用。 */
    var mt = (S.multiTableCheck ? S.multiTableCheck(id) : null);
    if (mt && mt.block) add('multitable', '多表 / 语言限定', 'error', '未接通且不可正式取用：' + mt.notes.join('；'));
    else if (mt && mt.risk) add('multitable', '多表 / 语言限定', 'warn', '待核对（当前按单表口径直接取值）：' + mt.notes.join('；'));

    /* 来源字段映射（B-04）：缺列 → 阻断；未确认的非默认映射 → 提醒并要求确认 */
    if (R.resolveFieldSrc && R.fieldSrc) {
      var rs = R.resolveFieldSrc(id), curSrc = R.fieldSrc(id) || {}, curMeta = R.fieldSrcMeta(id) || {};
      if (rs.stale.length) add('map', '来源字段映射失效', 'error', '以下字段的源列在最新结构中不存在，或候选集合已变化、无法证明仍是原列：需重新指定（不会自动改取其他列）：' + rs.stale.map(function (x) { return x.code + ' ← ' + x.col + '（' + x.why + '）'; }).join('、'));
      else if ((rs.ambiguous || []).length) add('map', '来源字段映射不唯一', 'error', '以下字段的源列重名、无法唯一定位，需按列号指定：' + rs.ambiguous.map(function (x) { return x.code + ' ← ' + x.col + '（候选列 ' + x.candidates.map(function (i) { return i + 1; }).join('/') + '）'; }).join('、'));
      else {
        var unconf = Object.keys(curSrc).filter(function (c) { return (curMeta[c] || {}).status !== '已确认'; });
        if (unconf.length) add('map', '来源字段映射确认', 'warn', unconf.length + ' 个字段的来源映射尚未人工确认：' + unconf.slice(0, 3).join('、'));
      }
    }

    var fit = [];
    var bmode = (b || {}).mode;
    if (bmode && bmode !== '全量' && rows.length) {
      if (pu.kind === 'event') fit.push('当前边界为「' + bmode + '」：结果只包含该条件下的活动（如仅「派工」），无法据此还原完整工单 / 事件周期；需要完整周期请接入全量或放宽条件。');
      else fit.push('当前边界为「' + bmode + '」：结果只覆盖该范围内记录，不代表全量；需要更完整范围请调整接入边界。');
    }
    if (Object.keys(currSet).length > 1) fit.push('含多币种，仅适合同币种内比较；跨币种结论需先补折算依据。');
    if (rows.length && !hasTime) fit.push('无时间字段，仅适合当前快照判断，不适合过程 / 趋势分析。');
    if (!fit.length) fit.push('当前字段、范围与证据未发现用途限制；仍请结合具体决策确认口径。');

    var errors = items.filter(function (x) { return x.level === 'error'; }).length;
    var warns = items.filter(function (x) { return x.level === 'warn'; }).length;
    return { status: errors ? '阻断' : (warns ? '提醒' : '通过'), items: items, fit: fit, errors: errors, warns: warns, at: now(), rows: rows.length };
  }

  /* ---------------- 发布 ---------------- */
  /* 版本序号：持久递增，不因删除中间版本而重用；≥100 用三位以上，不两位截断 */
  function verNo(n) { n = Number(n) || 0; return n < 100 ? ('0' + n).slice(-2) : String(n); }
  function seqOf(p) {
    if (p.seq === undefined || p.seq === null) {
      var max = 0;
      (p.list || []).forEach(function (v) { var m = /-(\d+)$/.exec(v.id || ''); if (m) max = Math.max(max, parseInt(m[1], 10)); });
      p.seq = max;
    }
    return p.seq;
  }
  function publish(id, opt) {
    opt = opt || {};
    var o = obj(id); if (!o) return { err: '对象不存在' };
    var av = avail(id);
    if (av.errors) return { err: '可用性检查未通过：' + av.items.filter(function (x) { return x.level === 'error'; }).map(function (x) { return x.label + '（' + x.note + '）'; }).join('；'), avail: av };
    if (av.status === '提醒' && !opt.confirmWarn) return { err: '存在提醒项，需要确认后才能发布', avail: av, needConfirm: true };
    /* 无实质变化（重复点击 / 重新读取内容完全相同）不生成重复正式版本 */
    var curV = current(id);
    if (curV && !stale(id) && !opt.force) return { err: '当前版本 ' + curV.id + ' 已是最新，无实质变化，不重复发布', noChange: true, version: curV };
    var rows = draftRows(id);
    var p = pubStore()[id] || (pubStore()[id] = { list: [], current: '' });
    p.seq = seqOf(p) + 1;
    var vid = 'DV-' + id + '-' + verNo(p.seq);
    var v = {
      id: vid, obj: id, name: o.name, at: now(), by: opt.by || '当前用户', batch: opt.batch || (o.lastParseBatch || (o.lastParseAt ? '解析批次 ' + o.lastParseAt : '手动发布')),
      src: { id: o.src, name: (R.source(o.src) || {}).name || o.src, type: (R.source(o.src) || {}).type || '', location: o.location },
      fields: fieldSnapshot(id), semantics: semanticsSnapshot(id),
      limits: av.items.filter(function (x) { return x.level === 'warn'; }).map(function (x) { return { label: x.label, note: x.note }; }),
      fit: clone(av.fit || []),
      purpose: purposeSnapshot(id), purposeSub: purposeSubstance(id),
      notesSub: notesSubstance(id),
      notes: (S.notesSnapshot ? S.notesSnapshot(id) : []),
      fieldSrc: (R.fieldSrc ? JSON.parse(JSON.stringify(R.fieldSrc(id))) : {}),
      fieldSrcMeta: (R.fieldSrcMeta ? JSON.parse(JSON.stringify(R.fieldSrcMeta(id))) : {}),
      platformTime: ((S.purposeOf && S.purposeOf(id)) || {}).platformTime || '未知',
      boundary: { text: boundaryBrief(id), applied: !!(S.semOf(id) || {}).apply, json: clone(S.boundary(id) || {}) },
      count: rows.length, rows: clone(rows), avail: av, fp: fp(id), note: opt.note || ''
    };
    p.list.unshift(v); p.current = vid;
    DS.persist();
    DS.audit('发布数据版本', '源数据对象 ' + id + ' ' + o.name, (opt.before || '未发布'), vid + ' · ' + rows.length + ' 条 · ' + av.status);
    DS.bust();
    return { ok: vid, version: v };
  }

  /* ---------------- 下游取数：已发布版本优先，否则草稿 ---------------- */
  function rows(id) {
    var o0 = obj(id);
    if (o0 && o0.enabled === false) return [];
    var v = current(id);
    if (v) return v.rows;
    return draftRows(id);
  }
  function rowsMeta(id) {
    var v = current(id);
    if (v) return { published: true, unpublished: false, ver: v.id, at: v.at, count: v.rows.length, stale: stale(id) };
    return { published: false, unpublished: true, ver: '', at: '', count: draftRows(id).length, stale: false };
  }
  /* 与建模交接：草稿预览 ≠ 正式取数。指定历史版本缺失时明确报错，禁止回退到草稿或最新版本 */
  function fetch(id, verId) {
    var f = formal(id, verId);
    if (f.ok) return { rows: f.rows, meta: f.meta };
    return { err: f.err, rows: [], meta: f.meta };
  }
  /* 正式取数：必须有明确的有效发布版本。无版本 / 指定版本缺失 / 对象不存在或停用 → 明确错误（不只靠 UI 禁用） */
  function formal(id, verId) {
    var o = obj(id);
    if (!o) return { ok: false, err: '数据对象不存在：' + id, rows: [], meta: {} };
    if (o.enabled === false) return { ok: false, err: '数据对象已停用：' + id, rows: [], meta: {} };
    var v = verId ? version(id, verId) : current(id);
    if (verId && !v) return { ok: false, err: '指定数据版本不存在：' + verId + '（不自动回退到草稿或最新版本）', rows: [], meta: { missing: true, ver: verId } };
    if (!verId && !v) return { ok: false, err: '来源尚未发布数据版本：' + id + '（正式取数必须使用已发布版本；试算请走设计预览）', rows: [], meta: { unpublished: true } };
    /* 结构缺失 / 版本内失效条件 → 明确报错（禁止用最新结构猜测或静默返回成功） */
    if (!v.fields || !v.fields.length) return { ok: false, err: '版本 ' + v.id + ' 缺少字段结构快照，无法解释历史行', rows: [], meta: { ver: v.id, broken: true } };
    var codes = {}; (v.fields || []).forEach(function (f) { codes[f.code] = 1; });
    var bj = (v.boundary || {}).json || {}, miss = [];
    (bj.filters || []).forEach(function (f) { if (f.field && !codes[f.field]) miss.push(f.text || f.field); });
    if (bj.mode === '按时间范围' && bj.timeField && !codes[bj.timeField]) miss.push('时间基准：' + bj.timeField);
    if (miss.length) return { ok: false, err: '版本 ' + v.id + ' 的筛选条件字段在版本结构中不存在：' + miss.join('、'), rows: [], meta: { ver: v.id, broken: true } };
    return { ok: true, rows: v.rows, meta: { published: true, frozen: true, ver: v.id, at: v.at, count: v.rows.length, fields: v.fields } };
  }
  /* 已发布预览：有有效发布版本时取「该版本快照行 + 版本字段结构」；否则退回草稿并显式标注 */
  function previewRows(id) {
    var o = obj(id);
    if (!o) return { ok: false, err: '数据对象不存在：' + id, rows: [], meta: {} };
    var f = formal(id);
    if (f.ok) return { ok: true, kind: 'published', rows: f.rows, meta: f.meta };
    return { ok: true, kind: 'draft', draft: true, rows: draftRows(id), meta: { published: false, unpublished: true, count: draftRows(id).length, fields: R.fields(id).map(function (x) { return x; }) } };
  }
  /* 显式草稿预览：草稿行 + 当前解析结构（草稿数据只标草稿，不冒用已发布版标签） */
  function draftPreview(id) {
    var o = obj(id);
    if (!o) return { ok: false, err: '数据对象不存在：' + id, rows: [], meta: {} };
    return { ok: true, kind: 'draft', draft: true, rows: draftRows(id), meta: { published: false, count: draftRows(id).length, fields: R.fields(id).map(function (x) { return x; }) } };
  }
  /* 正式实例：以已发布（或指定）版本为准；来源未发布 / 指定版本缺失 → 明确错误 */
  function formalInst(code, ver) {
    return inst(code, { source: 'formal', ver: ver || {} });
  }
  /* 版本差异：与上一版本比较字段 / 边界 / 记录数，并列出仍引用该版本的模型 */
  function diff(id, verId) {
    var list = versions(id), ids = list.map(function (v) { return v.id; }), i = ids.indexOf(verId);
    if (i < 0) return null;
    var cur = list[i], prev = list[i + 1] || null;
    if (!prev) return { first: true, cur: { id: cur.id, count: cur.count, boundary: cur.boundary.text }, items: [], refs: versionRefs(id, verId) };
    var items = [];
    if (prev.count !== cur.count) items.push({ kind: '记录数', from: prev.count + ' 条', to: cur.count + ' 条' });
    if ((prev.boundary || {}).text !== (cur.boundary || {}).text) items.push({ kind: '接入边界', from: (prev.boundary || {}).text || '—', to: (cur.boundary || {}).text || '—' });
    var pf = (prev.fields || []).map(function (f) { return f.code; }), cf = (cur.fields || []).map(function (f) { return f.code; });
    cf.filter(function (c) { return pf.indexOf(c) < 0; }).forEach(function (c) { items.push({ kind: '新增字段', from: '—', to: c }); });
    pf.filter(function (c) { return cf.indexOf(c) < 0; }).forEach(function (c) { items.push({ kind: '字段消失', from: c, to: '—' }); });
    (cur.fields || []).forEach(function (f) {
      var p2 = (prev.fields || []).filter(function (x) { return x.code === f.code; })[0];
      if (p2 && p2.type !== f.type) items.push({ kind: '字段类型', from: p2.code + ' ' + p2.type, to: f.code + ' ' + f.type });
    });
    var sp = prev.semantics ? JSON.stringify(prev.semantics.fields) : '', sc = cur.semantics ? JSON.stringify(cur.semantics.fields) : '';
    if (sp !== sc) items.push({ kind: '字段含义 / 口径', from: sp ? '发布时口径' : '未记录', to: sc ? '按当前口径' : '未记录' });
    /* 用途 / 人工补充（任务01-R1） */
    var pp = prev.purposeSub, cp = cur.purposeSub;
    if (pp === undefined) items.push({ kind: '来源用途', from: '旧版本未记录', to: cp ? (cp.kind + ' · ' + (cp.grain || '—')) : '未记录' });
    else if (JSON.stringify(pp) !== JSON.stringify(cp)) {
      if (pp.kind !== cp.kind) items.push({ kind: '用途类型', from: (S.purposeName ? S.purposeName(pp.kind) : pp.kind), to: (S.purposeName ? S.purposeName(cp.kind) : cp.kind) });
      if (pp.grain !== cp.grain) items.push({ kind: '每行粒度', from: pp.grain || '未记录', to: cp.grain || '未记录' });
      if (JSON.stringify(pp.keys) !== JSON.stringify(cp.keys) || pp.idMode !== cp.idMode) items.push({ kind: '标识', from: (pp.idMode || '—') + (pp.keys || []).join('+'), to: (cp.idMode || '—') + (cp.keys || []).join('+') });
      if (JSON.stringify(pp.roles) !== JSON.stringify(cp.roles)) items.push({ kind: '事件字段角色', from: '有变化', to: '按当前角色' });
      if (pp.scope !== cp.scope || pp.effectiveFrom !== cp.effectiveFrom || pp.effectiveTo !== cp.effectiveTo) items.push({ kind: '适用范围 / 有效期', from: [pp.scope, pp.effectiveFrom, pp.effectiveTo].filter(Boolean).join(' ') || '—', to: [cp.scope, cp.effectiveFrom, cp.effectiveTo].filter(Boolean).join(' ') || '—' });
      if (!!pp.confirmed !== !!cp.confirmed) items.push({ kind: '用途确认状态', from: pp.confirmed ? '已确认' : '草稿', to: cp.confirmed ? '已确认' : '草稿' });
    }
    var pn = prev.notesSub, cnn = cur.notesSub;
    if (pn === undefined) items.push({ kind: '人工补充', from: '旧版本未记录', to: (cnn || []).length + ' 条' });
    else if (JSON.stringify(pn) !== JSON.stringify(cnn)) items.push({ kind: '人工补充', from: pn.length + ' 条', to: cnn.length + ' 条' });
    /* 来源字段映射（B-04） */
    var pf = prev.fieldSrc, cf = cur.fieldSrc;
    if (pf === undefined) items.push({ kind: '来源字段映射', from: '旧版本未记录', to: Object.keys(cf || {}).length + ' 项人工指定' });
    else if (JSON.stringify(pf) !== JSON.stringify(cf)) items.push({ kind: '来源字段映射', from: Object.keys(pf || {}).length + ' 项', to: Object.keys(cf || {}).length + ' 项（取值来源已变化，受影响项待复核）' });
    if (!items.length) items.push({ kind: '字段与边界无差异', from: '—', to: '—（记录数相同，内容变化见数据指纹）' });
    return { first: false, cur: { id: cur.id, count: cur.count, boundary: (cur.boundary || {}).text }, prev: { id: prev.id, count: prev.count, boundary: (prev.boundary || {}).text }, items: items, refs: versionRefs(id, verId) };
  }
  function versionRefs(id, verId) {
    var b = bizStore(), out = [];
    Object.keys(b.models || {}).forEach(function (mid) {
      var m = b.models[mid];
      var used = (m.membersMeta || []).some(function (z) { return z.code === id && z.ver === verId; });
      if (!used && m.version && (!m.membersMeta || !m.membersMeta.length) && (m.members || []).indexOf(id) >= 0) used = true;
      if (used) out.push({ id: mid, name: m.name, status: m.status || '草稿', version: m.version || '' });
    });
    /* A1：发布快照同样冻结了数据版本引用 —— 即使模型成员已改绑，历史快照引用的版本也不得删除 */
    if (g.BMV2 && g.BMV2.snapshotRefs) {
      g.BMV2.snapshotRefs(id, verId).forEach(function (x) { out.push(x); });
    }
    var seen = {};
    out = out.filter(function (x) { var k = x.id + '#' + x.version; if (seen[k]) return false; seen[k] = 1; return true; });
    return out;
  }
  function removeVersion(id, verId) {
    var p = pubStore()[id]; if (!p || !(p.list || []).length) return { err: '数据对象没有发布版本' };
    var v = p.list.filter(function (x) { return x.id === verId; })[0]; if (!v) return { err: '数据版本不存在' };
    var refs = versionRefs(id, verId);
    if (refs.length) return { err: '该数据版本已被业务模型引用，不能删除', refs: refs, blocked: true };
    p.list = p.list.filter(function (x) { return x.id !== verId; });
    if (p.current === verId) p.current = p.list.length ? p.list[0].id : '';
    DS.persist(); DS.bust();
    DS.audit('删除数据版本', '源数据对象 ' + id + ' · ' + verId, '已发布', '物理删除版本快照（删除前已确认无模型引用）');
    return { ok: true, name: verId };
  }

  /* ---------------- 业务对象定义与映射 ---------------- */
  function objState(code) {
    var s = bizStore();
    /* 非法标识：不产生定义 / 状态 / 审计 */
    if (!validCode(code)) return { invalid: true, code: code, attrs: [], map: {}, maps: {}, aux: [], joins: {}, boundary: { attr: '', op: 'ne', value: '', text: '' } };
    /* 未知编号：返回可识别的缺失结果，不自动补建定义或状态 */
    if (!DEF[code]) return { missing: true, code: code, attrs: [], map: {}, maps: {}, aux: [], joins: {}, boundary: { attr: '', op: 'ne', value: '', text: '' } };
    if (!s.obj[code]) s.obj[code] = {};
    var o = s.obj[code];
    /* 读取健壮性：个别旧数据 / 孤立状态（定义缺属性数组、状态无对应定义）不得拖垮目录与其他对象 */
    var dd = DEF[code];
    if (!Array.isArray(dd.attrs)) dd.attrs = [];
    if (!Array.isArray(o.attrs)) o.attrs = dd.attrs.map(function (a) { return { code: a.code, req: !!a.req, pk: !!a.pk, auto: !!a.auto, status: a.status || '启用' }; });
    o.attrs = o.attrs.filter(function (a) { return dd.attrs.some(function (x) { return x.code === a.code; }); });
    (o.attrs || []).forEach(function (a) { var d0 = dd.attrs.filter(function (x) { return x.code === a.code; })[0]; if (d0 && d0.auto) a.auto = 1; if (!a.status) a.status = d0 && d0.status || '启用'; });
    if (!o.map || typeof o.map !== 'object') o.map = {};
    if (o.src === undefined) o.src = dd.src;
    if (!o.boundary) o.boundary = { attr: '', op: 'ne', value: '', text: '' };
    if (!o.meaning) o.meaning = dd.meaning;
    if (!o.maps || typeof o.maps !== 'object') o.maps = {};
    if (!Array.isArray(o.aux)) o.aux = [];
    if (!o.joins || typeof o.joins !== 'object') o.joins = {};
    /* 每个来源各自保留一套映射，来回切换不丢已确认结果 */
    if (!o.maps[o.src]) o.maps[o.src] = baselineMap(code, o.src);
    o.map = o.maps[o.src];
    return o;
  }

  /* 演示基线：把来源同名字段确认为已确认映射（不是 AI 猜测）；没有同名字段的留空待人工 */
  function baselineMap(code, srcId) {
    var m = {}, fm = {}, fs0 = fieldsOf(srcId) || [];
    fs0.forEach(function (f) { fm[f.code] = f; });
    (((DEF[code] || {}).attrs) || []).forEach(function (a) {
      if (fm[a.code]) m[a.code] = { source: srcId, field: a.code, status: '已确认', conf: '高', evidence: '演示基线：来源同名字段', by: '系统基线', at: '2026-12-12 09:50' };
      else m[a.code] = { source: srcId, field: '', status: '待确认', conf: '低', evidence: '来源无同名字段，需人工映射' };
    });
    return m;
  }
  function setSource(code, srcId) {
    if (!validCode(code) || !DEF[code]) return { err: '业务对象不存在：' + code };
    var o = objState(code);
    o.src = srcId;
    if (DEF[code]) DEF[code].src = srcId;
    if (bizStore().objDefs[code]) bizStore().objDefs[code].src = srcId;
    if (!o.maps[srcId]) o.maps[srcId] = suggest(code, srcId);   /* 新来源：AI 推荐，全部待确认 */
    o.map = o.maps[srcId];
    DS.persist();
    return { ok: true, map: o.map };
  }
  function saveMap(code, map) {
    if (!validCode(code) || !DEF[code]) return { err: '业务对象不存在：' + code };
    var o = objState(code);
    o.map = map; o.maps[o.src] = map; DS.persist(); return { ok: true };
  }

  /* ---------------- 从数据对象带入属性（08） ----------------
   * 唯一依据 = 选定「已发布数据版本」的字段定义快照；不使用草稿、不自动取最新、不复制业务记录。 */
  var ATTR_TYPE_MAP = { '字符': '文本', '文本': '文本', '字符串': '文本', '数值': '数值', '数字': '数值', '整数': '数值', '日期': '日期', '时间': '日期', '布尔': '布尔', '枚举': '枚举' };
  function attrTypeOf(t) { return ATTR_TYPE_MAP[String(t || '').trim()] || '文本'; }
  function sameAttrType(a, b) { return attrTypeOf(a) === attrTypeOf(b); }
  function srcLabel(sid) {
    var o = obj(sid); if (!o) return sid || '—';
    var s = R.source(o.src) || {};
    return (s.name ? s.name + ' · ' : '') + o.name;
  }
  /* 单位只从字段名括号或字段口径里取明确写法，不做猜测 */
  function unitOfField(f, sem) {
    var m = /[（(]([^（()）]{1,12})[)）]\s*$/.exec(String(f.name || ''));
    if (m && /^(kg|g|t|mg|m|cm|mm|km|m2|m3|个|件|箱|套|升|L|米|吨|元|天|小时|分钟|%|人|台|片|张|卷|桶|包)$/i.test(m[1].trim())) return m[1].trim();
    var cal = String((sem && sem.caliber) || '');
    var m2 = /单位[:：]?\s*([^\s；;，,。]{1,10})/.exec(cal);
    return m2 ? m2[1] : '';
  }
  function attrImportPlan(code, opt) {
    opt = opt || {};
    bizStore();
    var d = DEF[code]; if (!d) return { err: '业务对象不存在：' + code };
    var os = objState(code);
    var linked = [os.src].concat(os.aux || []).filter(Boolean);
    var valid = linked.filter(function (sid) {
      var o = obj(sid);
      return !!o && o.kind !== '知识文档' && o.enabled !== false && !o.missing;
    });
    var picked = opt.src || (valid.length === 1 ? valid[0] : '');
    function pickList() { return valid.map(function (sid) { return { id: sid, label: srcLabel(sid), main: sid === os.src }; }); }
    if (!picked) {
      if (!valid.length) return { err: '该对象尚未关联可用的数据来源：请先在「03 来源关联」选择数据对象，或先到数据接入发布来源数据版本', needSrc: true, linked: linked };
      return { err: '该对象关联了多个可用来源，请选择要带入哪一个', needPick: true, sources: pickList() };
    }
    if (valid.indexOf(picked) < 0) return { err: '所选来源不可用或未与该对象关联：' + picked, needPick: true, sources: pickList() };
    /* 关联绑定：打开弹窗时的来源必须仍与该对象关联（关联变更 → 停止写入） */
    if (opt.src && linked.indexOf(opt.src) < 0) return { err: '该对象与来源「' + srcLabel(opt.src) + '」的关联已变化：已停止写入，请刷新差异后重新选择', assocChanged: true, src: opt.src };
    var meta = rowsMeta(picked);
    if (!meta.published) return { err: '来源「' + srcLabel(picked) + '」尚未发布数据版本：正式带入只认已发布版本，不会静默改用草稿或最新', src: picked, unpublished: true, locate: true };
    /* 版本绑定：确认时必须仍是打开弹窗时的那个已发布版本（版本变化 / 缺失 → 停止，禁止静默改用最新或草稿） */
    if (opt.ver && opt.ver !== meta.ver) return { err: '确认期间来源数据版本已变化（打开时 ' + opt.ver + '，当前 ' + meta.ver + '）：已停止写入，请刷新差异后重新选择要带入的字段（不会自动改用最新版本）', versionChanged: true, wasVer: opt.ver, nowVer: meta.ver, src: picked };
    if (opt.ver && !version(picked, opt.ver)) return { err: '打开时的来源版本 ' + opt.ver + ' 已不存在（记录缺失）：已停止写入，请刷新差异后重新选择', versionMissing: true, wasVer: opt.ver, src: picked };
    var v = version(picked, meta.ver);
    if (!v) return { err: '来源版本 ' + meta.ver + ' 已不存在（记录缺失），无法带入：请重新发布来源数据版本', src: picked, versionMissing: true, locate: true };
    if (!v.fields || !v.fields.length) return { err: '来源版本 ' + meta.ver + ' 缺少字段结构快照，无法带入：请重新发布来源数据版本', src: picked, broken: true, locate: true };
    var semBy = {}; ((v.semantics || {}).fields || []).forEach(function (x) { semBy[x.code] = x; });
    /* 选择集：显式传数组（含空数组）只带入其中字段；未传表示全部。
     * 空数组 = 用户明确「一个都不选」→ 不新增、不写映射、不留变更记录。 */
    var hasSel = Array.isArray(opt.fields);
    var sel = hasSel ? opt.fields.map(String) : null;
    if (hasSel) {
      var unknownSel = sel.filter(function (c) { return !v.fields.some(function (f) { return f.code === c; }); });
      if (unknownSel.length) return { err: '所选字段不属于打开时的版本 ' + meta.ver + ' 结构（' + unknownSel.join('、') + '）：已停止写入，请刷新差异后重新选择', fieldMismatch: true, src: picked, wasVer: meta.ver };
    }
    var dup = {}; v.fields.forEach(function (f) { dup[f.code] = (dup[f.code] || 0) + 1; });
    var mappedBy = {};
    Object.keys(os.maps || {}).forEach(function (sid) {
      var mm = os.maps[sid] || {};
      Object.keys(mm).forEach(function (ac) { var e = mm[ac]; if (e && e.field) mappedBy[sid + '\u0001' + e.field] = ac; });
    });
    var existing = (d.attrs || []).slice();
    var byCode = {}; existing.forEach(function (a) { byCode[String(a.code)] = a; });
    var list = v.fields.map(function (f) {
      var sem = semBy[f.code] || {};
      var it = { field: f.code, name: sem.meaning || f.name || f.code, srcName: f.name || f.code, type: attrTypeOf(f.type), srcType: f.type || '',
        unit: unitOfField(f, sem), meaning: sem.meaning || '', caliber: sem.caliber || '', pk: !!f.pk, req: !!f.req, action: 'add', why: '' };
      if (hasSel && sel.indexOf(f.code) < 0) { it.action = 'excluded'; it.why = '本次未勾选'; return it; }
      if (dup[f.code] > 1) { it.action = 'review'; it.why = '来源字段标识重名（' + f.code + ' × ' + dup[f.code] + '），不自动合并，请人工确认'; return it; }
      var already = mappedBy[picked + '\u0001' + f.code];
      if (already) { it.action = 'skip'; it.why = '该来源字段已由属性「' + already + '」映射（稳定身份＝来源＋字段标识），不重复带入'; return it; }
      var ex = byCode[f.code];
      if (ex) {
        if (ex.status === '停用') { it.action = 'skip'; it.why = '同名属性「' + f.code + '」已停用：保留停用状态，不覆盖、不重建'; return it; }
        if (!sameAttrType(ex.type, it.type)) { it.action = 'review'; it.why = '与既有属性「' + f.code + '」类型不同（' + (ex.type || '文本') + ' / ' + it.type + '），不自动合并'; return it; }
        it.action = 'skip'; it.why = '已存在同名属性：保留人工维护结果（显示名 / 类型 / 标识 / 说明 / 映射 / 停用状态均不覆盖）'; return it;
      }
      var sameName = existing.filter(function (a) { return a.status !== '停用' && a.code !== f.code && String(a.label || a.code) === String(it.name); })[0];
      if (sameName) { it.action = 'review'; it.why = '既有属性「' + sameName.code + '」显示名相同（' + it.name + '）：同名不同义不自动合并，请人工确认'; return it; }
      return it;
    });
    var ident = identity(code);
    var pkCands = list.filter(function (x) { return x.action === 'add' && x.pk; });
    /* 标识：自动推断只出「候选」，未获用户明确确认前不得作为业务对象正式标识 */
    var suggest = { candidate: '', candidateNote: '', candidates: pkCands.map(function (x) { return x.field; }), required: [] };
    if (ident.length) suggest.candidateNote = '对象已有业务标识 ' + ident.join(' + ') + '，带入不改变';
    else if (pkCands.length === 1) suggest.candidateNote = '来源唯一键候选：' + pkCands[0].field + '（仅在属性表勾选“标识”后才成为业务标识）';
    else if (pkCands.length > 1) suggest.candidateNote = '来源有 ' + pkCands.length + ' 个唯一键候选（' + pkCands.map(function (x) { return x.field; }).join('、') + '）：均为候选，需人工确认';
    else suggest.candidateNote = '来源未标记唯一键候选，请人工指定业务标识';
    suggest.required = list.filter(function (x) { return x.action === 'add' && x.req; }).map(function (x) { return x.field; });
    return { ok: true, src: picked, srcLabel: srcLabel(picked), ver: meta.ver, verAt: meta.at, rows: meta.count, srcStale: !!meta.stale,
      fields: v.fields.length, list: list, suggest: suggest, selected: sel ? sel.length : v.fields.length,
      fieldCodes: v.fields.map(function (f) { return f.code; }),
      counts: { add: list.filter(function (x) { return x.action === 'add'; }).length, skip: list.filter(function (x) { return x.action === 'skip'; }).length,
        review: list.filter(function (x) { return x.action === 'review'; }).length, excluded: list.filter(function (x) { return x.action === 'excluded'; }).length } };
  }
  function importAttrs(code, opt) {
    opt = opt || {};
    var plan = attrImportPlan(code, opt);
    if (plan.err) return plan;
    var d = DEF[code], os = objState(code), picked = plan.src;
    var add = plan.list.filter(function (x) { return x.action === 'add'; });
    var review = plan.list.filter(function (x) { return x.action === 'review'; }).map(function (x) { return { field: x.field, name: x.name, why: x.why }; });
    var skipped = plan.list.filter(function (x) { return x.action === 'skip'; }).map(function (x) { return { field: x.field, name: x.name, why: x.why }; });
    var excluded = plan.list.filter(function (x) { return x.action === 'excluded'; }).map(function (x) { return { field: x.field, name: x.name }; });
    var base = { ok: true, src: picked, srcLabel: plan.srcLabel, ver: plan.ver, verAt: plan.verAt, suggest: plan.suggest,
      skipped: skipped, review: review, excluded: excluded, at: now(), written: false };
    /* 0 项可带入（一个都没勾 / 已全部带入 / 全为待复核）：不写属性、不写映射、不留变更记录、不影响模型结论 */
    if (!add.length) return Object.assign(base, { added: [], counts: { add: 0, skip: skipped.length, review: review.length, excluded: excluded.length },
      note: excluded.length ? '本次未勾选任何字段：未写入任何属性与映射' : '没有需要新增的属性（已全部带入或需人工处理）' });
    var newAttrs = [], mapPatch = {};
    add.forEach(function (x) {
      /* 标识一律不自动生效：来源唯一键候选只登记为 pkSuggest，需用户在属性表明确勾选“标识” */
      newAttrs.push({ code: x.field, label: x.name, type: x.type, req: x.req ? 1 : 0, pk: 0, auto: 0, constraint: x.meaning || x.caliber || '',
        status: '启用', autoCode: 0, unit: x.unit || '', pkSuggest: x.pk ? 1 : 0,
        pkSuggestBasis: x.pk ? '来源唯一键候选（需人工确认为业务标识）' : '',
        from: { src: picked, ver: plan.ver, field: x.field, at: now(), by: opt.by || '当前用户' } });
      mapPatch[x.field] = { source: picked, field: x.field, status: '待确认', conf: '高', evidence: '从数据对象带入（' + plan.ver + '）', by: opt.by || '当前用户', at: now() };
    });
    /* 先算好全部新状态，再一次性赋值：任何校验不通过都不写入，避免留下半套属性。
     * 映射写入「当前生效层」（主来源那套），条目自带 source 指向各自的来源：
     * 辅助来源带入的属性因此不会覆盖主来源或其他已确认映射。 */
    var activeSid = os.src || picked;
    var nextAttrs = (d.attrs || []).concat(newAttrs);
    var nextOsAttrs = (os.attrs || []).concat(clone(newAttrs));
    var nextMaps = {}; Object.keys(os.maps || {}).forEach(function (k) { nextMaps[k] = os.maps[k]; });
    nextMaps[activeSid] = Object.assign({}, nextMaps[activeSid] || {});
    Object.keys(mapPatch).forEach(function (k) { if (!nextMaps[activeSid][k]) nextMaps[activeSid][k] = mapPatch[k]; });
    var importId = 'IMP-' + picked + '-' + Date.now();
    d.attrs = nextAttrs; os.attrs = nextOsAttrs; os.maps = nextMaps;
    if (!os.src) { os.src = picked; if (DEF[code]) DEF[code].src = picked; if (bizStore().objDefs[code]) bizStore().objDefs[code].src = picked; }
    os.map = nextMaps[activeSid];
    os.importLog = (os.importLog || []).concat([{ id: importId, at: now(), by: opt.by || '当前用户', src: picked, ver: plan.ver,
      added: newAttrs.map(function (a) { return a.code; }), skipped: skipped.map(function (x) { return x.field; }), review: review.map(function (x) { return x.field; }) }]).slice(-20);
    bizStore().objDefs[code] = d;
    DS.persist(); DS.bust();
    DS.audit('从数据对象带入属性', code + ' · ' + plan.srcLabel + ' · ' + plan.ver, '属性 ' + (nextAttrs.length - newAttrs.length) + ' 个',
      '新增 ' + newAttrs.length + ' 个（' + newAttrs.map(function (a) { return a.code; }).join('、') + '）；跳过 ' + skipped.length + '；待复核 ' + review.length + '；来源版本 ' + plan.ver);
    return Object.assign(base, { written: true,
      added: newAttrs.map(function (a) { return { field: a.code, name: a.label, type: a.type, req: !!a.req, unit: a.unit, pkSuggest: !!a.pkSuggest }; }),
      counts: { add: newAttrs.length, skip: skipped.length, review: review.length, excluded: excluded.length }, importId: importId });
  }
  /* AI 推荐映射：按字段名 / 语义 / 样例值打分，给出依据 */
  function suggest(code, srcId) {
    var d = DEF[code], os = objState(code), fs = fieldsOf(srcId);
    if (!fs.length) return {};
    var out = {};
    (((d || {}).attrs) || []).forEach(function (a) {
      var best = null;
      fs.forEach(function (f) {
        var score = 0, why = [];
        if (f.code === a.code) { score += 60; why.push('字段名完全一致'); }
        else if (f.name === a.code) { score += 55; why.push('字段中文名一致'); }
        else if (f.code.indexOf(a.code) >= 0 || a.code.indexOf(f.code) >= 0) { score += 30; why.push('字段名包含关系'); }
        else {
          var key = a.code.replace(/[()（）]/g, '');
          if (f.name && (f.name.indexOf(key) >= 0 || key.indexOf(f.name) >= 0)) { score += 28; why.push('中文名语义相近'); }
        }
        /* 已知 SAP 字段词典 */
        var SAP = { '供应商编码': 'LIFNR', '供应商名称': 'NAME1', '国家/地区': 'LAND1', '城市': 'ORT01', '联系人': 'ANSPR', '联系电话': 'TELF1', '付款条件': 'ZTERM', '币种': 'WAERS',
          '物料编码': 'MATNR', '物料描述': 'MAKTX', '物料类型': 'MTART', '基本单位': 'MEINS', '物料组': 'MATKL', '工厂': 'WERKS',
          '采购订单号': 'EBELN', '订单行号': 'EBELP', '订单数量': 'MENGE', '单位': 'MEINS', '订单日期': 'BEDAT', '计划交期': 'EINDT',
          '实际到货日期': 'WEDAT', '到货数量': 'WEMNG', '交付状态': 'ELIKZ', '单价(元)': 'NETPR', '供应商分组': 'KTOKK', '状态': 'LOEVM' };
        if (SAP[a.code] && f.code === SAP[a.code]) { score += 50; why.push('SAP 标准字段 ' + f.code); }
        if (a.pk && f.pk) { score += 15; why.push('均为主键'); }
        if (a.req && f.req) score += 5;
        if (!best || score > best.score) best = { field: f.code, score: score, why: why, name: f.name };
      });
      if (best && best.score >= 25) {
        out[a.code] = { source: srcId, field: best.field, conf: best.score >= 50 ? '高' : (best.score >= 35 ? '中' : '低'),
          evidence: best.why.join('；') + (best.name ? '（' + best.name + '）' : ''), status: '待确认' };
      } else {
        out[a.code] = { source: srcId, field: '', conf: '低', evidence: '未找到可靠依据，需人工指定', status: '待确认' };
      }
    });
    return out;
  }

  function confirmAll(code, on, by) {
    var o = objState(code), n = 0;
    Object.keys(o.map).forEach(function (k) {
      var m = o.map[k];
      if (!m.field) return;
      m.status = on ? '已确认' : '待确认';
      m.by = by || '当前用户'; m.at = now(); n++;
    });
    DS.persist(); return { ok: n };
  }

  /* 对象身份属性 */
  function identity(code) {
    var o = objState(code), d = DEF[code];
    var k = (Array.isArray(o.attrs) ? o.attrs : []).filter(function (a) { return a.pk && a.status !== '停用'; }).map(function (a) { return a.code; });
    if (!k.length) k = (((d || {}).attrs) || []).filter(function (a) { return a.pk && a.status !== '停用'; }).map(function (a) { return a.code; });
    return k;
  }

  /* 取某对象的实例：属性级映射真实生效，支持主来源 + 辅助来源 */
  function inst(code, opt) {
    bizStore();   /* 先恢复自定义对象定义（刷新后首次调用即可用，不要求先打开建模页或预热） */
    var d = DEF[code]; if (!d) return { fields: [], rows: [], code: code, err: '业务对象不存在：' + code };
    var os = objState(code), map = os.map || {}, src = os.src || d.src;
    /* 派生对象沿用「采购订单行」已确认的字段映射（同一来源口径），避免重复维护 */
    if (d.derive) {
      var bm = (objState('OBJ-POITEM').map) || {}, merged = {};
      Object.keys(bm).forEach(function (k) { merged[k] = bm[k]; });
      Object.keys(map).forEach(function (k) { if (map[k] && map[k].field) merged[k] = map[k]; });
      map = merged;
    }
    var attrSrc = (Array.isArray(os.attrs) && os.attrs.length) ? os.attrs : (((d || {}).attrs) || []);
    var attrs = (Array.isArray(attrSrc) ? attrSrc : []).filter(function (a) { return a.status !== '停用'; }).map(function (a) { return { code: a.code, req: !!a.req, pk: !!a.pk }; });
    var outFields = attrs.map(function (a) { return { code: a.code, name: a.code }; });
    if (!src || !obj(src)) return { fields: outFields, rows: [], code: code, reason: '未选择来源', src: src };
    if (obj(src).enabled === false) return { fields: outFields, rows: [], code: code, reason: '来源数据对象已停用', src: src };

    /* 取数口径：正式（formal=必须已发布 / 指定版本）或设计预览（允许草稿）。
     * 关键（R2-A）：行与字段索引必须来自同一份解析结果——指定版本用该版本的字段快照，
     * 默认正式读取用当前有效发布版本的字段快照；禁止用实时字段顺序解释旧行。
     * 设计预览仍用当前解析结构（原有能力保留）。 */
    var optV = (opt && opt.ver) || {};
    var formalErr = '', formalMode = !!(opt && (opt.source === 'formal' || Object.keys(optV).length));
    function resolveSrc(sid) {
      var pinned = optV[sid];
      if (opt && (opt.source === 'formal' || pinned)) {
        var fv = formal(sid, pinned || '');
        if (!fv.ok) { formalErr = fv.err; return null; }
        return { rows: fv.rows, fields: fv.meta.fields || [], ver: fv.meta.ver || '', at: fv.meta.at || '' };
      }
      /* 设计预览：显式读取草稿行 + 当前解析结构（两者同源，避免用实时字段顺序解释旧行） */
      return { rows: draftRows(sid), fields: R.fields(sid).map(function (f) { return f; }), ver: '', at: '', draft: true };
    }
    var primary = resolveSrc(src);
    if (formalErr) return { fields: outFields, rows: [], code: code, err: formalErr, src: src, formal: true };
    var pRows = primary.rows;

    /* 主来源字段索引：与 pRows 同源 */
    var PF = fieldMapOf(primary.fields);
    /* 正式模式：映射所需字段必须在版本结构中存在，缺失明确报错（不回退、不猜） */
    if (formalMode) {
      var missF = [];
      Object.keys(map).forEach(function (a) { var mm = map[a]; if (mm && mm.field && (!mm.source || mm.source === src) && !PF[mm.field]) missF.push(a + ' → ' + mm.field); });
      if (missF.length) return { fields: outFields, rows: [], code: code, err: '版本结构中缺少映射所需字段：' + missF.join('、'), src: src, formal: true };
    }
    var idAttrs = identity(code);
    var idRefField = {};
    idAttrs.forEach(function (a) { idRefField[a] = (map[a] || {}).field || a; });

    /* 辅助来源索引（按身份属性对应的字段关联） */
    var aux = {};
    attrs.forEach(function (a) { var m = map[a.code]; if (m && m.field && m.source && m.source !== src) (aux[m.source] = aux[m.source] || {})[m.field] = 1; });
    var auxIdx = {}, RFM = {}, RRES = {}, auxErr = '';
    RFM[src] = PF; RRES[src] = primary;
    function resOf(sid) {
      if (RRES[sid] !== undefined) return RRES[sid];
      var r = resolveSrc(sid);
      RRES[sid] = r; RFM[sid] = r ? fieldMapOf(r.fields) : null;
      return r;
    }
    Object.keys(aux).forEach(function (sid) {
      var joinAttr = idAttrs[0] || attrs[0].code;
      var sidRes = resOf(sid), fm = RFM[sid];
      if (!sidRes || !fm) { auxIdx[sid] = null; return; }        /* 版本失败：由下方 formalErr 统一返回错误 */
      var sf = (map[joinAttr] || {}).source === sid ? (map[joinAttr] || {}).field : null;
      /* 辅助来源用同一身份属性在该来源中的映射字段；若没配，退回同名字段（仅在选定版本结构内） */
      if (!sf || !fm[sf]) sf = fm[joinAttr] ? joinAttr : null;
      if (!sf) { if (formalMode) auxErr = auxErr || ('辅助来源缺少关联键字段：' + joinAttr + ' @' + sid); auxIdx[sid] = null; return; }
      var idx = {};
      sidRes.rows.forEach(function (r) { var k = String(r[fm[sf].i] === undefined ? '' : r[fm[sf].i]).trim(); if (k && !idx[k]) idx[k] = r; });
      auxIdx[sid] = { joinField: sf, idx: idx, fields: fm };
    });
    if (formalErr) return { fields: outFields, rows: [], code: code, err: formalErr, src: src, formal: true };
    if (auxErr) return { fields: outFields, rows: [], code: code, err: auxErr, src: src, formal: true };
    /* 正式模式：辅助来源映射所需字段必须在选定版本结构中存在，缺失明确报错（不用空字符串冒充成功） */
    if (formalMode) {
      var missAux = [];
      Object.keys(map).forEach(function (a) {
        var m = map[a];
        if (m && m.field && m.source && m.source !== src) {
          var fm = RFM[m.source];
          if (!fm) missAux.push(a + ' → ' + m.field + '（来源 ' + m.source + ' 版本不可用）');
          else if (!fm[m.field]) missAux.push(a + ' → ' + m.field + ' @' + m.source);
        }
      });
      if (missAux.length) return { fields: outFields, rows: [], code: code, err: '辅助来源版本结构中缺少映射字段：' + missAux.join('、'), src: src, formal: true };
    }

    var base;
    if (d.derive === 'po') base = derivePO(code, src, pRows, PF, map, attrs);
    else if (d.derive === 'rcv') base = deriveRCV(code, src, pRows, PF, map, attrs);
    else if (d.derive === 'supmat') base = deriveSUP(code, src, pRows, PF, map, attrs);
    else {
      base = pRows.map(function (r) {
        return attrs.map(function (a) {
          var m = map[a.code];
          if (!m || !m.field || m.status !== '已确认') return '';
          if (!m.source || m.source === src) {
            var fi = (PF[m.field] || {}).i;
            return fi === undefined ? '' : String(r[fi] === undefined ? '' : r[fi]);
          }
          var ai = auxIdx[m.source];
          if (!ai) return '';
          var keyIdx = PF[idRefField[idAttrs[0]]] ? PF[idRefField[idAttrs[0]]].i : -1;
          var key = keyIdx < 0 ? '' : String(r[keyIdx] === undefined ? '' : r[keyIdx]).trim();
          var ar = ai.idx[key]; if (!ar) return '';
          var afm = ai.fields, afi = (afm[m.field] || {}).i;   /* 取值也用选定版本的字段结构 */
          return afi === undefined ? '' : String(ar[afi] === undefined ? '' : ar[afi]);
        });
      });
    }
    /* 业务对象边界（对象级，不等于接入边界） */
    var bnd = os.boundary || {};
    if (bnd.attr && bnd.value !== '' && bnd.value !== undefined) {
      var bi = attrs.map(function (a) { return a.code; }).indexOf(bnd.attr);
      if (bi >= 0) base = base.filter(function (r) {
        var v = String(r[bi] === undefined ? '' : r[bi]);
        if (bnd.op === 'eq') return v === String(bnd.value);
        if (bnd.op === 'ne') return v !== String(bnd.value);
        if (bnd.op === 'in') return String(bnd.value).split(',').map(function (x) { return x.trim(); }).indexOf(v) >= 0;
        if (bnd.op === 'notin') return String(bnd.value).split(',').map(function (x) { return x.trim(); }).indexOf(v) < 0;
        return true;
      });
    }
    /* 草稿数据只标草稿，不借用已发布版标签；同时给出当前已发布版供对照 */
    var meta = formalMode ? { published: true, frozen: true, ver: primary.ver, at: primary.at, count: pRows.length } : { published: false, draft: true };
    return { fields: outFields, rows: base, code: code, src: src, published: !!meta.published, draft: !formalMode,
      ver: meta.ver || '', verAt: meta.at || '', currentVer: formalMode ? '' : ((current(src) || {}).id || ''), formal: formalMode,
      srcName: ((R.source((obj(src) || {}).src) || {}).name || ''), srcObj: obj(src) };
  }

  function cell(r, PF, map, attr, src) {
    var m = map[attr]; if (!m || !m.field || m.status !== '已确认') return '';
    if (m.source && m.source !== src) return '';
    var fi = (PF[m.field] || {}).i;
    return fi === undefined ? '' : String(r[fi] === undefined ? '' : r[fi]);
  }

  function derivePO(code, src, pRows, PF, map, attrs) {
    var g = {};
    pRows.forEach(function (r) {
      var no = cell(r, PF, map, '采购订单号', src); if (!no) return;
      var it = g[no] || (g[no] = { no: no, sup: '', supName: '', date: '', n: 0, late: 0, done: 0, status: {} });
      it.n++;
      it.sup = it.sup || cell(r, PF, map, '供应商编码', src);
      it.supName = it.supName || cell(r, PF, map, '供应商名称', src);
      it.date = it.date || cell(r, PF, map, '订单日期', src);
      var st = cell(r, PF, map, '交付状态', src);
      if (st) it.status[st] = (it.status[st] || 0) + 1;
    });
    return Object.keys(g).map(function (k) {
      var x = g[k], st = '';
      if (x.status['延迟交付']) st = '延迟交付'; else if (x.status['按时交付']) st = '按时交付'; else st = Object.keys(x.status)[0] || '';
      return [x.no, x.sup, x.supName, x.date, String(x.n), st];
    });
  }
  function deriveRCV(code, src, pRows, PF, map, attrs) {
    var out = [];
    pRows.forEach(function (r) {
      var no = cell(r, PF, map, '采购订单号', src), it = cell(r, PF, map, '订单行号', src);
      var q = parseFloat(cell(r, PF, map, '到货数量', src) || '0');
      if (!no || !(q > 0)) return;
      out.push([no, it, cell(r, PF, map, '物料编码', src), String(q), cell(r, PF, map, '实际到货日期', src), cell(r, PF, map, '交付状态', src)]);
    });
    return out;
  }
  function deriveSUP(code, src, pRows, PF, map, attrs) {
    var g = {};
    pRows.forEach(function (r) {
      var s = cell(r, PF, map, '供应商编码', src), m = cell(r, PF, map, '物料编码', src);
      if (!s || !m) return;
      var k = s + '|' + m, x = g[k] || (g[k] = { s: s, m: m, price: '', n: 0 });
      x.n++;
      x.price = x.price || cell(r, PF, map, '单价(元)', src);
    });
    return Object.keys(g).map(function (k) { var x = g[k]; return [x.s, x.m, x.price, 'CNY', String(x.n)]; });
  }

  /* ---------------- 追溯 ---------------- */
  function traceModel(mv) {
    var out = [];
    (mv.objects || []).forEach(function (o) {
      var src = o.src, v = current(src);
      out.push({
        obj: o.code, objName: o.name, attrs: o.attrs || [], src: src, srcName: (obj(src) || {}).name || src,
        ver: v ? v.id : '未发布', at: v ? v.at : '', count: v ? v.count : 0,
        rows: (o.map || []).map(function (m) { return m; })
      });
    });
    return out;
  }

  /* ---------------- 覆盖下游实例化（真实按映射取数） ---------------- */
  var _oldInst = R.instancesOf;
  R.instancesOf = function (code) {
    if (DEF[code]) return inst(code);
    return _oldInst ? _oldInst(code) : { fields: [], rows: [] };
  };

  g.DP = {
    DEF: DEF, state: state, avail: avail, publish: publish, versions: versions, current: current, stale: stale,
    rows: rows, draftRows: draftRows, rowsMeta: rowsMeta, versionsOf: versions,
    fetch: fetch, formal: formal, previewRows: previewRows, draftPreview: draftPreview, formalInst: formalInst, diff: diff, verNo: verNo,
    purposeSnapshot: purposeSnapshot, purposeSubstance: purposeSubstance, notesSubstance: notesSubstance, contentsOf: contentHash,
    objState: objState, suggest: suggest, confirmAll: confirmAll, inst: inst, identity: identity,
    setSource: setSource, saveMap: saveMap,
    defs: defs, def: def, groups: groups, createObject: createObject, updateObject: updateObject,
    examples: examples, installExamples: installExamples, SAMPLE_CODES: SAMPLE_CODES, validCode: validCode,
    checkObjectCode: checkObjectCode, normalizeCode: normalizeCode, RESERVED_CODES: RESERVED_CODES,
    attrImportPlan: attrImportPlan, importAttrs: importAttrs, nextAttrCode: nextAttrCode, srcLabel: srcLabel,
    anomalies: anomalies, restoreHollow: restoreHollow, dropAnomaly: dropAnomaly,
    copyObject: copyObject, setObjectStatus: setObjectStatus, deleteObject: deleteObject, addAttr: addAttr, updateAttr: updateAttr,
    removeAttr: removeAttr, copyAttr: copyAttr, setAttrStatus: setAttrStatus, attrRefs: attrRefs, addGroup: addGroup, renameGroup: renameGroup, deleteGroup: deleteGroup, groupRefs: groupRefs, references: references,
    modelsUsingMetric: modelsUsingMetric, versionRefs: versionRefs, removeVersion: removeVersion,
    biz: bizStore, traceModel: traceModel, boundaryBrief: boundaryBrief, fp: fp,
    reset: function () { var s = O(); s.pub = {}; s.biz = { obj: {}, rels: [], models: {}, metrics: [] }; }
  };
})(typeof window !== 'undefined' ? window : global);
