/* ============================================================================
 * 任务 30A · 画像取数（window.Profile30Source）
 *
 * 职责：把「已核准的画像运行」取成 B 可直接渲染、C 可直接计算的 rows。
 *   · 复用任务 29 的审核与判定（window.P29：auditRun / parseVersion / entries / state / configGaps），
 *     **不重写**工作空间、来源格式、显式映射、指标/版本/单位/期间的一致性判定；
 *   · 只读现有接口 GET /api/v1/profile-runs（由 P29 负责分页），不新增接口、不写库；
 *   · 产品配置为空时：状态 unconfigured、rows 为空、不回落任何体验端口；
 *   · 角色映射必须显式配置（config.roles[kind]），**不按字段中文名/显示名/顺序/第一条推断**。
 *
 * 对外：
 *   await Profile30Source.load(kind)   -> {status, asOf, complete, rows, gaps}
 *        status ∈ ready | partial | unconfigured | empty | unavailable
 *        rows   [{kind, space, entityType, id, label, attrs, metrics}]
 *               metrics 以**角色键**索引：{value, unit, period, version, refs, reason}
 *               并按 01-共同接口补齐 {abc, xyz, quad, valueScore, riskScore, riskLevel,
 *               riskReasons, radar, facts, evidence, gaps}（由已交付的 window.Profile30Calc.build 计算后
 *               按**完整身份 space+entityType+id** 合并回原行；原 metrics / missingRoles / 出处 / 缺口一律保留）
 *        complete 适用群体是否完整（列表被截断、或任一必需角色缺失 → false）
 *   Profile30Source.assemble(kind, rows, meta) -> 计算层调用摘要（引擎、规则版本、分组与失败标记）
 *   Profile30Source.calcState()      -> 最近一次组装的计算状态（ok | unavailable | failed）
 *   Profile30Source.roles(kind)        -> 已配置角色键数组
 *   Profile30Source.detail(kind, space, entityType, id) -> 与列表同源的单项
 *   Profile30Source.raw(kind)          -> 便于排障的未加工结果（不供渲染）
 *
 *  组装边界（与 00/01 一致）：
 *   · 计算前按**工作空间 + 实体类型**分组：禁止跨空间同号混评（C 内部按 id 索引）；
 *   · 规则（分群 / 期间 / 阈值 / 权重）只在配置内显式给出，空则留空，**不加载任何演示常量**；
 *   · 列表未截断 ≠ 群体完整：分群未全部载入或 complete=false 时不给 ABC 排位；
 *   · 计算模块缺失或抛错时明确降级（状态不再为 ready），保留已核准取值与出处、结论留空。
 * ==========================================================================*/
(function (g) {
  'use strict';
  var CFG_URL = 'assets/p29-bindings.json';
  var KINDS = ['sku', 'mat', 'sup'];
  var cache = {};
  var rawCache = {};
  var cfgCache = null;
  var calcState = { status: 'unknown', engine: '', rulesVersion: '', failed: false, groups: [], at: '' };

  function txt(v) { return v === undefined || v === null ? '' : String(v); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function getJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      return r.json().then(function (d) { return { status: r.status, data: d }; },
        function () { return { status: r.status, data: null }; });
    }, function (e) { return { status: 0, data: null, error: txt(e && e.message || e) }; });
  }

  /* 角色映射：只读配置里的 roles[kind]（产品内为空 → 不猜） */
  function config() {
    if (cfgCache) return Promise.resolve(cfgCache);
    return getJson(CFG_URL).then(function (r) {
      var c = (r.status === 200 && r.data && typeof r.data === 'object') ? r.data : {};
      cfgCache = c;
      return c;
    });
  }

  function roleDefs(kind) { return (cfgCache && cfgCache.roles && cfgCache.roles[kind]) || null; }

  /* 单个角色的取值：按 指标ID + 版本 + 期间 精确匹配（缺一则视为该角色未提供） */
  function roleValue(entity, def) {
    if (!def || !def.metricId) return null;
    var hit = null;
    arr(entity.metrics).forEach(function (m) {
      var mid = txt(m.metric && m.metric.id), mver = txt(m.metric && m.metric.version);
      var per = txt(m.run && m.run.period);
      if (mid !== txt(def.metricId)) return;
      if (def.metricVersion && mver !== txt(def.metricVersion)) return;
      if (def.period && per !== txt(def.period)) return;
      if (!hit) hit = m;
    });
    return hit;
  }

  /* 来源版本的空间段（p28-<空间段>-…）；用于把出处标成可核对的来源身份，不参与任何推断 */
  function spaceOf(version) {
    var m = /^p28-([^-]+)-/.exec(txt(version));
    return m ? m[1] : '';
  }
  /* 出处：请求号 + 来源身份 + 版本 + 期间 + 选入/总行数（页面可据此回查该值的真实运行） */
  function refsOf(run) {
    var rid = txt(run && run.requestId), per = txt(run && run.period);
    return arr(run && run.sources).map(function (s) {
      return { requestId: rid, objectId: txt(s.objectId), version: txt(s.version), space: spaceOf(s.version),
               period: per,
               totalRows: s.totalRows == null ? null : Number(s.totalRows),
               pickedRows: s.pickedRows == null ? null : Number(s.pickedRows) };
    });
  }

  function buildRows(kind, entityList, defs, gaps) {
    return entityList.map(function (e) {
      var metrics = {};
      var missing = [];
      Object.keys(defs || {}).forEach(function (role) {
        var def = defs[role] || {};
        var hit = roleValue(e, def);
        if (!hit) {
          var why = '该角色未提供已核验指标：' + txt(def.metricId) +
            (def.metricVersion ? '@' + txt(def.metricVersion) : '') +
            (def.period ? '（期间 ' + txt(def.period) + '）' : '');
          metrics[role] = { value: null, unit: txt(def.unit), period: txt(def.period),
                            version: txt(def.metricVersion), refs: [], reason: why };
          missing.push(role);
          gaps.push({ entity: e.entityId, role: role, reason: why });
          return;
        }
        var v = hit.value || {};
        var value = (v.state === 'ok' || v.state === 'zero') ? v.value : null;
        metrics[role] = {
          value: value,
          unit: txt((hit.metric && hit.metric.unit) || def.unit),
          period: txt(hit.run && hit.run.period),
          version: txt(hit.metric && hit.metric.version),
          refs: refsOf(hit.run),
          reason: value === null ? txt(v.reason) || '未取到有效值' : ''
        };
      });
      return { kind: kind, space: e.space, entityType: e.entityType, id: e.entityId,
               label: e.label, attrs: { entityType: e.entityType, space: e.space, label: e.label },
               metrics: metrics, missingRoles: missing };
    });
  }

  /* ------------------------------------------------------------------ 组装层
   * 把已核准行交给 window.Profile30Calc.build 计算，并按**完整身份**（space+entityType+id）合并回原行。
   * 计算前的分组是本层的职责：C 内部按 e.id 索引，跨空间同号若一起传会被混算。
   * 不写死任何指标 / 阈值 / 分数；rules、snapshots 为空时只给缺口，不加载演示常量。 */
  var CALC_KEYS = ['abc', 'abcRank', 'abcCum', 'xyz', 'quad', 'valueScore', 'riskScore',
                   'riskLevel', 'riskReasons', 'radar', 'radarRule', 'facts', 'evidence',
                   'structural', 'dynamic', 'unevaluated'];
  function rulesFor(kind) {
    var r = (cfgCache && cfgCache.rules) || null;
    var one = r && r[kind];
    return (one && typeof one === 'object') ? one : null;
  }
  function snapshotsFor(kind) {
    var s = (cfgCache && cfgCache.snapshots) || null;
    var one = s && s[kind];
    return (one && typeof one === 'object') ? one : null;
  }
  function factCell(cell) {
    if (!cell) {
      return { value: null, unit: '', period: '', version: '', refs: [],
               reason: '未配置该事实的已核准指标（无角色映射，不推断）' };
    }
    return { value: cell.value === undefined ? null : cell.value, unit: txt(cell.unit), period: txt(cell.period),
             version: txt(cell.version), refs: arr(cell.refs), reason: txt(cell.reason) };
  }
  function uniqPush(list, v) { if (v && list.indexOf(v) < 0) list.push(v); }
  function finiteOr(v) { return (typeof v === 'number' && isFinite(v)) ? v : null; }
  /* 雷达维度：数值必须有限；NaN / Infinity 一律降级为「不可定标」并写原因（不把非数值当成分数） */
  function saneDims(dims) {
    return arr(dims).map(function (d) {
      if (!d) return d;
      var sc = d.score;
      if (sc === null || sc === undefined) return d;
      if (finiteOr(sc) !== null) return d;
      return { name: d.name, raw: d.raw, unit: d.unit, score: null, refs: arr(d.refs),
               rule: (txt(d.rule) ? txt(d.rule) + '｜' : '') + '本群取值全同或分布不足：无法定标，不给分' };
    });
  }

  function assemble(kind, rows, meta) {
    var gaps = meta.gaps;
    var rules = rulesFor(kind), snapshots = snapshotsFor(kind);
    var Calc = g.Profile30Calc;
    var usable = !!(Calc && typeof Calc.build === 'function');
    var engine = usable ? (txt(Calc.version) || txt(Calc._internals && Calc._internals.ENGINE && Calc._internals.ENGINE.version)) : '';
    var info = { status: usable ? 'ok' : 'unavailable', engine: engine,
                 rulesVersion: (rules && rules.version) || '', group: rules ? arr(rules.group) : null,
                 period: rules ? txt(rules.period) : '', groups: [], factsKeys: [], failed: false };
    if (!usable) gaps.push({ reason: '计算模块 Profile30Calc 未就绪：只提供已核准取值与出处，不给分类/评分/等级' });

    /* ① 先为每行生成「事实与出处」：只来自已核准角色取值，不整行透传、不含未批准字段 */
    var factKeys = [];
    if (rules && rules.facts) arr(rules.facts[kind]).forEach(function (k) { uniqPush(factKeys, txt(k)); });
    Object.keys(meta.defs || {}).forEach(function (k) { uniqPush(factKeys, txt(k)); });
    info.factsKeys = factKeys.slice();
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
      r.refs = refs.map(function (x) { return JSON.parse(x); });      /* 本行全部出处（排障与核对用） */
      CALC_KEYS.forEach(function (k) { if (k !== 'facts' && k !== 'evidence') r[k] = null; });
      r.radar = []; r.riskReasons = []; r.gaps = [];
    });
    if (!rows.length) return info;

    /* ② 分组：工作空间 + 实体类型（可比前提）。组内分群、期间与阈值适用性由 rules 决定 */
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
      var miss = [];
      if (rules && arr(rules.group).length) {
        var present = {};
        entities.forEach(function (e) { present[txt(e.id)] = 1; });
        miss = arr(rules.group).filter(function (id) { return !present[txt(id)]; });
        if (miss.length) complete = false;
      }
      info.groups.push({ key: key, ids: entities.map(function (e) { return txt(e.id); }),
                         complete: complete, missing: miss, rulesPeriod: rules ? txt(rules.period) : '' });
      if (miss.length) {
        gaps.push({ reason: '规则分群未全部载入（' + key + ' 缺 ' + miss.join('/') +
                            '）：列表未截断不等于群体完整，不据此排位或断言完整（complete=false）' });
      }
      if (!usable) return;
      var out = null;
      try {
        out = Calc.build({ kind: kind, asOf: meta.asOf, complete: complete,
                           entities: entities, rules: rules, snapshots: snapshots });
      } catch (e) { out = null; }
      if (!out || !out.rows) {
        info.failed = true; info.status = 'failed';
        gaps.push({ reason: '计算模块执行失败（' + key + '）：本组不给分类/评分/等级，只保留已核准取值与出处' });
        return;
      }
      arr(out.gaps).forEach(function (x) { if (x) gaps.push({ reason: '计算层：' + txt(x) }); });
      arr(out.rows).forEach(function (x) { calcRow[key + '|' + txt(x.id)] = { row: x, complete: complete }; });
    });

    /* ③ 按完整身份合并：原行字段 + 计算结果；结论缺失一律显式 null（不留旧结论） */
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
      /* ABC 是群体累计排位：群体不完整（含分群未全部载入）一律不给，避免据截断列表排位 */
      if (!hit.complete) {
        if (r.abc !== null) r.gaps.push('群体不完整（complete=false）：不给 ABC 排位（原分位与累计不展示）');
        r.abc = null; r.abcRank = null; r.abcCum = null;
      }
      arr(x.gaps).forEach(function (g) { if (g) r.gaps.push(txt(g)); });
      arr(x.structural).forEach(function (s) {
        if (s && s.hit) r.gaps.push('结构因素：' + txt(s.label) + '（单独存在时不触发当前高风险）');
      });
      if (x.facts) {
        Object.keys(x.facts).forEach(function (k) {
          if (r.facts[k]) return;
          var f = x.facts[k] || {};
          r.facts[k] = { value: f.value === undefined ? null : f.value, unit: txt(f.unit), period: txt(f.period),
                         version: txt(f.version), refs: arr(f.refs), reason: txt(f.reason) };
        });
      }
    });
    return info;
  }

  function load(kind) {
    kind = txt(kind);
    if (KINDS.indexOf(kind) < 0) {
      return Promise.resolve({ status: 'unavailable', asOf: null, complete: false, rows: [],
                               gaps: [{ reason: '未知画像类型：' + kind }] });
    }
    var P = g.P29;
    if (!P || typeof P.load !== 'function') {
      return Promise.resolve({ status: 'unavailable', asOf: null, complete: false, rows: [],
                               gaps: [{ reason: '未加载画像取数底座 P29：无法判定来源与映射' }] });
    }
    return config().then(function () {
      return P.load();                       /* P29 内部自带守卫与分页 */
    }).then(function () {
      var st = (typeof P.state === 'function' ? P.state() : {}) || {};
      var status = txt(st.status);
      var base = { asOf: null, complete: false, rows: [], gaps: [] };
      if (status === 'disabled' || status === 'unavailable') {
        return Object.assign(base, { status: status, gaps: [{ reason: txt(st.error) || '取数不可用' }] });
      }
      if (status === 'unconfigured') {
        return Object.assign(base, { status: 'unconfigured',
          gaps: [{ reason: txt(st.error) || '未声明可信工作空间或缺少显式映射：不采纳任何运行' }] });
      }
      var ent = (typeof P.entries === 'function' ? P.entries(kind) : null) || { list: [], gaps: [] };
      var gaps = arr(ent.gaps).map(function (x) {
        return { requestId: txt(x && x.requestId), reason: arr(x && x.reasons).join('；') || '未采用' };
      });
      if (status === 'no-mapping' || !(st.bindings || []).length) {
        return Object.assign(base, { status: 'unconfigured',
          gaps: gaps.concat([{ reason: '未配置显式实体/指标映射：不展示为业务结论' }]) });
      }
      var defs = roleDefs(kind);
      var rows = buildRows(kind, arr(ent.list), defs, gaps);
      var asOf = null;
      arr(ent.list).forEach(function (e) {
        arr(e.metrics).forEach(function (m) {
          var at = txt(m.run && m.run.at);
          if (at && (!asOf || at > asOf)) asOf = at;
        });
      });
      var truncated = st.truncated === true;
      var missingAny = rows.some(function (r) { return (r.missingRoles || []).length > 0; });
      var complete = !truncated && rows.length > 0 && !missingAny && !!defs;
      if (!defs) gaps.push({ reason: '未配置角色映射（roles.' + kind + '）：只提供实体与其已核验指标，不产出画像结论' });
      if (truncated) gaps.push({ reason: '运行列表已达分页上限，可能被截断：不据此排位或断言完整（complete=false）' });
      /* 组装：缓存与返回的都是**计算后**的行（列表 / 详情 / 导出 / 矩阵 / 跨模块读同一结果） */
      var calc = assemble(kind, rows, { asOf: asOf, complete: complete, defs: defs, gaps: gaps });
      calc.at = new Date().toISOString();
      calcState = calc;
      var calcOk = (calc.status === 'ok');
      var out = { status: rows.length ? ((complete && calcOk) ? 'ready' : 'partial') : 'empty',
                  asOf: asOf, complete: complete, rows: rows, gaps: gaps,
                  roles: defs ? Object.keys(defs) : [], truncated: truncated,
                  calc: { status: calc.status, engine: calc.engine, rulesVersion: calc.rulesVersion,
                          groups: calc.groups, factsKeys: calc.factsKeys } };
      cache[kind] = out; rawCache[kind] = ent;
      return out;
    });
  }

  function detail(kind, space, entityType, id) {
    var c = cache[kind];
    if (!c) return null;
    return c.rows.filter(function (r) {
      return txt(r.space) === txt(space) && txt(r.entityType) === txt(entityType) && txt(r.id) === txt(id);
    })[0] || null;
  }

  g.Profile30Source = {
    load: load,
    detail: detail,
    assemble: assemble,
    roles: function (kind) { return roleDefs(txt(kind)) ? Object.keys(roleDefs(txt(kind))) : []; },
    raw: function (kind) { return rawCache[txt(kind)] || null; },
    config: function () { return cfgCache; },
    calcState: function () { return calcState; }
  };
})(typeof window === 'object' ? window : globalThis);
