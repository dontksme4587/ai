/* ============================================================================
 * supply-profile-bridge.js — 业务画像取数桥接（产销演示口径）
 *
 * 覆盖 window.Profile30Source 的 load / detail / roles / raw / config / calcState：
 *  - load(kind) 从同源 GET /demo/v1/profile-entities?kind=... 取 SKU / 材料 / 供应商实体；
 *  - 指标键按 views-profile.js 期望的角色键做显式别名映射（不按中文名/顺序推断）；
 *  - 评分/分类优先复用页面已加载的 window.Profile30Calc.build；规则缺失或分布不足时
 *    输出真实降级结果（null + 缺口文字），不伪造评分；
 *  - 不改 views-profile.js / profile30-source.js / profile30-calc.js 原渲染与计算逻辑。
 *
 * 实体口径：来自主 Agent 按 demo_core.py 产销口径生成的干净种子（SKU：ZERO 18
 * 物料 10000003、ZERO Air 15 物料 10000005 等；材料：CPU/GPU/内存/SSD/屏幕/电池等；
 * 供应商：OEM 合作工厂与零部件供应商），不含旧演示遗留的非产销采购案例。
 * ============================================================================*/
(function (g) {
  'use strict';

  var KINDS = ['sku', 'mat', 'sup'];
  var ROLE_KEYS = {
    sku: ['annual', 'bomVersion', 'keyCount', 'singleCount', 'longLeadCount', 'gapCount', 'nearCount', 'supplierIds'],
    mat: ['supplierIds', 'ltDays', 'substitution', 'available', 'gap8w', 'stockVerdict'],
    sup: ['materialCount', 'amount24m', 'sharePct', 'onTimePct', 'qualityPct', 'capacityGap']
  };

  /* 后端可能给出的指标键 → 页面角色键（显式别名，未命中的键原样保留进 metrics） */
  var ALIASES = {
    annual: ['annual', 'annualDemand', 'yearDemand', 'annualDemandQty', 'demandAnnual', 'annualQty'],
    bomVersion: ['bomVersion', 'bom_version', 'bomVer', 'bom'],
    keyCount: ['keyCount', 'key_count', 'keyCountN', 'keyN'],
    singleCount: ['singleCount', 'single_source_count', 'singleCountN', 'singleSourceCount'],
    longLeadCount: ['longLeadCount', 'long_lead_count', 'longLeadN', 'longLeadDays'],
    gapCount: ['gapCount', 'gap_count', 'gapN', 'shortageCount'],
    nearCount: ['nearCount', 'near_count', 'nearN', 'nearLeadCount'],
    supplierIds: ['supplierIds', 'supplier_ids', 'supplierId', 'suppliers', 'supplierList'],
    ltDays: ['ltDays', 'lt_days', 'leadTimeDays', 'leadDays', 'leadTime'],
    substitution: ['substitution', 'substitutable', 'substitute', 'substitutionFlag'],
    available: ['available', 'availability', 'availStock', 'availableStock', 'stockQty'],
    gap8w: ['gap8w', 'gap_8w', 'gap8Week', 'shortage8w', 'gap8'],
    stockVerdict: ['stockVerdict', 'stock_verdict', 'stockStatus', 'verdict'],
    materialCount: ['materialCount', 'material_count', 'materialN', 'materials'],
    amount24m: ['amount24m', 'amount_24m', 'spend24m', 'amount24', 'purchaseAmount', 'spend'],
    sharePct: ['sharePct', 'share_pct', 'share', 'shareRate'],
    onTimePct: ['onTimePct', 'on_time_pct', 'onTimeRate', 'otifPct', 'onTime'],
    qualityPct: ['qualityPct', 'quality_pct', 'qualityRate', 'passRate', 'quality'],
    capacityGap: ['capacityGap', 'capacity_gap', 'capGap', 'capacityShortage']
  };

  var ATTR_ALIASES = {
    line: ['line', 'productLine', 'product_line'],
    series: ['series', 'family'],
    cat: ['cat', 'category', 'categoryName'],
    type: ['type', 'entityType'],
    region: ['region', 'location'],
    stage: ['stage', 'lifecycleStage'],
    lifecycle: ['lifecycle', 'lifeCycle'],
    oem: ['oem', 'manufacturer', 'supplierName', 'factoryName'],
    scope: ['scope', 'range'],
    singleSource: ['singleSource', 'single_source']
  };

  var state = {
    cache: {},      // kind -> rows（已合并计算结果）
    rawCache: {},   // kind -> 后端原始实体
    asOf: '',
    scene: '',
    gaps: [],
    calcState: { status: 'unknown', engine: '', rulesVersion: '', failed: false, groups: [], at: '' }
  };

  function txt(v) { return v === undefined || v === null ? '' : String(v); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function finiteOr(v) { return (typeof v === 'number' && isFinite(v)) ? v : null; }
  function uniqPush(list, v) { if (v && list.indexOf(v) < 0) list.push(v); }

  function fetchJson(url) {
    return fetch(url, { cache: 'no-store', headers: { 'Accept': 'application/json' } })
      .then(function (r) {
        return r.json().then(function (d) { return { status: r.status, body: d }; },
          function () { return { status: r.status, body: null }; });
      });
  }

  function normalizeCell(cell) {
    if (cell === null || cell === undefined) {
      return { value: null, unit: '', period: '', version: '', refs: [], reason: '' };
    }
    if (typeof cell !== 'object' || Array.isArray(cell)) {
      return { value: (typeof cell === 'number' || typeof cell === 'string') ? cell : null,
        unit: '', period: '', version: '', refs: [], reason: '' };
    }
    return {
      value: cell.value === undefined ? null : cell.value,
      unit: txt(cell.unit),
      period: txt(cell.period),
      version: txt(cell.version),
      refs: arr(cell.refs),
      reason: txt(cell.reason)
    };
  }

  /* 把后端 metrics（键名可能是别名）归并到角色键 */
  function mapMetrics(backendMetrics, kind) {
    var metrics = {};
    var raw = backendMetrics || {};
    var roleOf = {};
    Object.keys(ALIASES).forEach(function (role) {
      ALIASES[role].forEach(function (a) { roleOf[a] = role; });
    });
    Object.keys(raw).forEach(function (key) {
      var role = roleOf[key] || key;
      if (metrics[role] === undefined) metrics[role] = normalizeCell(raw[key]);
    });
    /* 角色缺项：补空壳，理由显式留空（不伪造取值） */
    ROLE_KEYS[kind].forEach(function (role) {
      if (metrics[role] === undefined) metrics[role] = { value: null, unit: '', period: '', version: '', refs: [], reason: '后端未提供该指标' };
    });
    return metrics;
  }

  function mapAttrs(backendAttrs, ent) {
    var src = Object.assign({}, backendAttrs || {});
    var out = {};
    Object.keys(ATTR_ALIASES).forEach(function (attr) {
      var v = '';
      for (var i = 0; i < ATTR_ALIASES[attr].length; i++) {
        var k = ATTR_ALIASES[attr][i];
        if (src[k] !== undefined && src[k] !== null) { v = src[k]; break; }
      }
      out[attr] = v;
    });
    /* 未识别的附加属性原样保留，供详情抽屉展示 */
    Object.keys(src).forEach(function (k) {
      if (out[k] === undefined) out[k] = src[k];
    });
    out.entityType = ent.entityType || out.entityType || '';
    out.space = ent.space || out.space || '';
    out.label = ent.label || out.label || '';
    return out;
  }

  /* 本地规则：仅在页面既有指标上构造最小规则；阈值用演示口径分界，缺分布时由 calc 降级 */
  function localRules(kind, rows, asOf) {
    var rules = {
      version: 'v1',
      period: asOf || '',
      group: rows.map(function (r) { return r.id; }),
      facts: { sku: ROLE_KEYS.sku, mat: ROLE_KEYS.mat, sup: ROLE_KEYS.sup },
      abc: {},
      kraljic: { split: 50, value: [], risk: [] }
    };
    if (kind === 'sku') {
      rules.abc[kind] = { metric: 'annual', cumulative: { a: 80, b: 95 } };
      rules.kraljic.value = [{ metric: 'annual', weight: 1, dir: 'up' }];
      rules.kraljic.risk = [{ metric: 'gapCount', weight: 1, dir: 'up' }];
    } else if (kind === 'mat') {
      rules.abc[kind] = { metric: 'gap8w', cumulative: { a: 80, b: 95 } };
      rules.kraljic.value = [{ metric: 'available', weight: 1, dir: 'up' }];
      rules.kraljic.risk = [{ metric: 'gap8w', weight: 1, dir: 'up' }];
    } else if (kind === 'sup') {
      rules.abc[kind] = { metric: 'amount24m', cumulative: { a: 80, b: 95 } };
      rules.kraljic.value = [{ metric: 'amount24m', weight: 1, dir: 'up' }];
      rules.kraljic.risk = [{ metric: 'capacityGap', weight: 1, dir: 'down' }];
    }
    return rules;
  }

  function factCell(cell) {
    if (!cell) return { value: null, unit: '', period: '', version: '', refs: [], reason: '未配置该事实指标' };
    return { value: cell.value === undefined ? null : cell.value, unit: txt(cell.unit),
      period: txt(cell.period), version: txt(cell.version), refs: arr(cell.refs), reason: txt(cell.reason) };
  }

  function saneDims(dims) {
    return arr(dims).map(function (d) {
      if (!d) return d;
      if (finiteOr(d.score) !== null) return d;
      return { name: d.name, raw: d.raw, unit: d.unit, score: null, refs: arr(d.refs),
        rule: (txt(d.rule) ? txt(d.rule) + '｜' : '') + '本群取值全同或分布不足：无法定标，不给分' };
    });
  }

  /* 按 space|entityType 分组交 Profile30Calc 计算，再按完整身份合并回原行 */
  function assemble(kind, rows, meta) {
    var gaps = meta.gaps;
    var rules = localRules(kind, rows, meta.asOf);
    var Calc = g.Profile30Calc;
    var usable = !!(Calc && typeof Calc.build === 'function');
    var engine = usable ? (txt(Calc.version) || '') : '';
    state.calcState = { status: usable ? 'ok' : 'unavailable', engine: engine,
      rulesVersion: rules.version, failed: false, groups: [], at: meta.asOf || '' };
    if (!usable) gaps.push({ reason: '计算模块 Profile30Calc 未就绪：只提供已核准取值，不给分类/评分/等级' });

    /* ① 事实与出处（与原 profile30-source 合并口径一致） */
    var factKeys = ROLE_KEYS[kind].slice();
    rows.forEach(function (r) {
      var facts = {}, evidence = [], refs = [];
      factKeys.forEach(function (k) { facts[k] = factCell(r.metrics[k]); });
      Object.keys(r.metrics || {}).forEach(function (k) {
        var c = r.metrics[k] || {}, v = c.value;
        arr(c.refs).forEach(function (x) { uniqPush(refs, JSON.stringify(x)); });
        evidence.push({ field: k, refs: arr(c.refs),
          note: (v === null || v === undefined)
            ? ('无值（' + (txt(c.reason) || '未给原因') + '）')
            : (txt(v) + (c.unit ? ' ' + txt(c.unit) : '') + '｜期间 ' + (txt(c.period) || '—') +
               '｜口径版本 ' + (txt(c.version) || '—')) });
      });
      r.facts = facts; r.evidence = evidence;
      r.refs = refs.map(function (x) { return JSON.parse(x); });
      ['abc', 'abcRank', 'abcCum', 'xyz', 'quad', 'valueScore', 'riskScore',
       'riskLevel', 'riskReasons', 'radar', 'radarRule', 'radarOverall',
       'structural', 'dynamic', 'unevaluated'].forEach(function (k) { r[k] = null; });
      r.radar = []; r.riskReasons = []; r.gaps = [];
    });
    if (!rows.length) return;

    /* ② 分组计算 */
    var order = [], groups = {};
    rows.forEach(function (r) {
      var key = txt(r.space) + '|' + txt(r.entityType);
      if (!groups[key]) { groups[key] = { key: key, space: r.space, entityType: r.entityType, rows: [] }; order.push(key); }
      groups[key].rows.push(r);
    });
    var calcRow = {};
    order.forEach(function (key) {
      var grp = groups[key];
      var entities = grp.rows.map(function (r) {
        return { kind: kind, space: r.space, entityType: r.entityType, id: r.id, label: r.label,
          attrs: r.attrs, metrics: r.metrics };
      });
      var complete = meta.complete === true;
      infoGroup(state.calcState.groups, key, entities.map(function (e) { return e.id; }));
      if (!usable) return;
      var out = null;
      try {
        out = Calc.build({ kind: kind, asOf: meta.asOf, complete: complete, entities: entities, rules: rules, snapshots: null });
      } catch (e) { out = null; }
      if (!out || !out.rows) {
        state.calcState.failed = true; state.calcState.status = 'failed';
        gaps.push({ reason: '计算模块执行失败（' + key + '）：本组不给分类/评分/等级，只保留取值与出处' });
        return;
      }
      arr(out.gaps).forEach(function (x) { if (x) gaps.push({ reason: '计算层：' + txt(x) }); });
      arr(out.rows).forEach(function (x) { calcRow[key + '|' + txt(x.id)] = { row: x, complete: complete }; });
    });

    /* ③ 合并回原行 */
    rows.forEach(function (r) {
      var hit = calcRow[txt(r.space) + '|' + txt(r.entityType) + '|' + txt(r.id)];
      if (!hit) {
        if (usable) r.gaps.push('未参与本组评分：该主体不在规则分群内，或本组计算未产出（不给分类/评分/等级）');
        return;
      }
      var x = hit.row;
      r.abc = x.abc === undefined ? null : x.abc;
      r.abcRank = finiteOr(x.abcRank);
      r.abcCum = finiteOr(x.abcCum);
      r.xyz = x.xyz === undefined ? null : x.xyz;
      r.quad = x.quad === undefined ? null : x.quad;
      r.valueScore = finiteOr(x.valueScore);
      r.riskScore = finiteOr(x.riskScore);
      r.riskLevel = x.riskLevel === undefined ? null : x.riskLevel;
      r.riskReasons = arr(x.riskReasons).slice();
      r.radar = saneDims(x.radar && x.radar.dims);
      r.radarRule = (x.radar && txt(x.radar.rule)) || '';
      r.radarOverall = (x.radar && finiteOr(x.radar.overall));
      r.structural = arr(x.structural);
      r.dynamic = arr(x.dynamic);
      r.unevaluated = arr(x.unevaluated);
      if (!hit.complete) {
        if (r.abc !== null) r.gaps.push('群体不完整（complete=false）：不给 ABC 排位（原分位与累计不展示）');
        r.abc = null; r.abcRank = null; r.abcCum = null;
      }
      arr(x.gaps).forEach(function (gg) { if (gg) r.gaps.push(txt(gg)); });
      if (x.facts) {
        Object.keys(x.facts).forEach(function (k) {
          if (r.facts[k]) return;
          var f = x.facts[k] || {};
          r.facts[k] = { value: f.value === undefined ? null : f.value, unit: txt(f.unit), period: txt(f.period),
            version: txt(f.version), refs: arr(f.refs), reason: txt(f.reason) };
        });
      }
    });
  }

  function infoGroup(list, key, ids) {
    var g = { key: key, ids: ids };
    list.push(g);
  }

  function ensureBootstrap() {
    if (state.asOf) return Promise.resolve();
    return fetchJson('/demo/v1/bootstrap').then(function (r) {
      if (r.status === 200 && r.body && r.body.ok) {
        state.scene = txt(r.body.scene);
        state.asOf = txt(r.body.clock || r.body.clock_week || r.body.asOf || '');
      }
    }).catch(function () { /* 取不到 bootstrap 不阻断画像展示 */ });
  }

  function toRow(kind, ent) {
    return {
      kind: kind,
      space: txt(ent.space),
      entityType: txt(ent.entityType),
      id: txt(ent.id),
      label: txt(ent.label),
      attrs: mapAttrs(ent.attrs, ent),
      metrics: mapMetrics(ent.metrics, kind),
      missingRoles: []
    };
  }

  function load(kind) {
    kind = txt(kind);
    if (KINDS.indexOf(kind) < 0) return Promise.resolve({ status: 'unavailable', asOf: '', complete: false, rows: [], gaps: [{ reason: '未知画像类型：' + kind }] });
    if (state.cache[kind]) {
      return Promise.resolve({ status: 'ready', asOf: state.asOf, complete: true, rows: state.cache[kind], gaps: state.gaps.slice() });
    }
    return ensureBootstrap().then(function () {
      return fetchJson('/demo/v1/profile-entities?kind=' + encodeURIComponent(kind));
    }).then(function (r) {
      var body = r.body;
      if (r.status !== 200 || !body || body.ok === false) {
        var msg = (body && body.error && body.error.message) || ('HTTP ' + r.status);
        return { status: 'unavailable', asOf: state.asOf, complete: false, rows: [], gaps: [{ reason: '画像取数失败：' + msg }] };
      }
      var entities = arr(body.entities);
      state.rawCache[kind] = entities;
      var rows = entities.map(function (e) { return toRow(kind, e); });
      var gaps = [];
      assemble(kind, rows, { asOf: state.asOf, complete: true, gaps: gaps });
      state.cache[kind] = rows;
      state.gaps = gaps;
      return { status: rows.length ? 'ready' : 'empty', asOf: state.asOf, complete: true, rows: rows, gaps: gaps, meta: { scene: state.scene, product_note: body.meta && body.meta.product_note } };
    }).catch(function (e) {
      return { status: 'unavailable', asOf: state.asOf, complete: false, rows: [], gaps: [{ reason: '画像取数异常：' + (e && e.message || e) }] };
    });
  }

  function detail(kind, space, entityType, id) {
    var rows = state.cache[kind] || [];
    var hit = rows.find(function (r) {
      return txt(r.id) === txt(id) && (space === undefined || txt(r.space) === txt(space)) &&
             (entityType === undefined || txt(r.entityType) === txt(entityType));
    });
    return hit || null;
  }

  function roles(kind) { return (ROLE_KEYS[kind] || []).slice(); }
  function raw(kind) { return state.rawCache[kind] || []; }
  function config() { return { roles: ROLE_KEYS, source: '/demo/v1/profile-entities' }; }
  function calcState() { return state.calcState; }

  /* 原对象方法覆盖：防止 views-profile.js 闭包缓存旧引用 */
  Object.assign(g.Profile30Source || (g.Profile30Source = {}), {
    load: load, detail: detail, roles: roles, raw: raw, config: config, calcState: calcState,
    assemble: function () { return state.calcState; }
  });

  /* index.html 内联启动早于本桥接执行，首次画像渲染可能已缓存空状态；此处用原导出的 P30VIEW.load(force) 重载并重绘 */
  function forceReloadViews() {
    try {
      state.cache = {};
      state.asOf = '';
      var V = g.P30VIEW;
      if (V && typeof V.load === 'function') {
        Promise.all(KINDS.map(function (k) { return V.load(k, true); })).then(function () {
          try { if (g.U && typeof g.U.paintView === 'function') g.U.paintView(); } catch (_) {}
        });
      }
    } catch (_) {}
  }
  setTimeout(forceReloadViews, 80);
  window.addEventListener('demo-scene-changed', forceReloadViews);
  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'demo-scene-changed') forceReloadViews();
  });

  /* 暴露场景标注（trial 场景下画像仍展示主数据，note 如实标注时点） */
  g.Profile30Bridge = { scene: function () { return state.scene; }, asOf: function () { return state.asOf; } };
})(window);
