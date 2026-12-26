/* 任务 29B · 画像取数适配（只读；无可靠映射不拼接、不用零分或假分类占位）
 *
 * 依赖：任务 28 已验收接口（同源、只读）
 *   GET /api/v1/profile-runs?limit=…            列表（可能被截断）
 *   GET /api/v1/profile-runs/{requestId}        单条详情（主体 / 口径 / 期间 / 单位 / 来源版本与选入行数）
 *
 * 配置：assets/p29-bindings.json（产品内**保持为空** → 本页默认空态，不采纳任何运行）
 *   workspaces[]      许可的工作空间段（**空 = 不采纳任何运行**，不因“四要素齐全”放行）
 *   trustSpaceless    显式声明「无空间段来源可信」，默认 false；仅当来源确实没有空间段且已被确认时才开启
 *   bindings[]        显式「适用映射」：kind(sku/mat/sup) + space + entityType + entityId
 *                     + metricId/metricVersion/unit/period（声明了就精确匹配）
 *   rules.<kind>      评分规则（默认空 → 雷达“依据不足”，不给分）
 *
 * 采用口径（返修 R1，逐条对应 00-裁决与验收）：
 *   ① 原样空配置 / 配置缺失或解析失败 / 曾成功再加载失败：**都不采纳运行**，不沿用旧数据、不显示「已核验」；
 *      未配置与「有配置但无记录」分开；不改动正常画像记录历史。
 *   ② 每个来源都必须是 `p28-<空间段>-…` 的约定格式并**精确命中**许可；缺来源、无空间段、畸形、
 *      未声明、仅前缀相似、多个来源里夹一个不合格 → **整次运行不采用**；一次运行内的来源必须同一空间
 *      （不同空间不自动拼接），同类型同 ID 跨空间不混算。
 *   ③ 列表、直接详情、跨模块打开、依据、评分与样本范围共用同一判定；主体归入 sku/mat/sup **只认显式映射**，
 *      指标须符合显式绑定的版本/单位/期间；未声明映射不展示为业务结论（同空间也不把产线放进 SKU）。
 *   ④ 不写库、不写用户存储、不改缓存；示例只在输入框占位。
 *
 * 测试接缝：`P29.__useConfig()` / `P29.__useDataset()` / `P29.__useRules()` 仅由隔离测试宿主调用。
 */
(function (g) {
  'use strict';
  var API = '/api/v1/profile-runs';
  var CFG_URL = 'assets/p29-bindings.json';
  var PAGE_LIMIT = 100;
  var MAX_PAGES = 5;
  var SPACE_RE = /^p28-([a-z0-9]{2,32})-(.+)$/;      /* 约定格式：p28-<小写空间段>-<其余> */
  var P29 = {};                                        /* 本地对象：渲染函数与导出共用（避免依赖全局时序） */

  var S = {
    status: 'idle',                 /* idle | disabled | loading | ok | empty | unconfigured | no-mapping | unavailable */
    error: '', loaded: false, configOk: false,
    workspaces: [], trustSpaceless: false, bindings: [], rules: {},
    runs: [], truncated: false, listLimit: 0,
    dataset: null                   /* 仅测试宿主注入（评分样本补充） */
  };

  function enabled() { var p = (g.location || {}).protocol; return p === 'http:' || p === 'https:'; }
  function txt(v) { return v === null || v === undefined ? '' : String(v); }
  function isZero(v) { return v === 0 || v === '0'; }
  function num(v) { if (v === null || v === undefined || v === '') return null; var n = Number(v); return isNaN(n) ? null : n; }

  function getJson(url) {
    return g.fetch(url, { headers: { 'Accept': 'application/json' } }).then(function (res) {
      return res.text().then(function (t) {
        var data = null;
        try { data = t ? JSON.parse(t) : null; } catch (e) { data = null; }
        return { status: res.status, data: data };
      });
    });
  }

  /* ---------------- 空间段与许可 ---------------- */
  function parseVersion(version) {
    var v = txt(version);
    var m = SPACE_RE.exec(v);
    if (!m) return { ok: false, reason: '来源版本不符合约定格式（应为 p28-<空间段>-…）：' + (v || '（空）') };
    return { ok: true, space: m[1] };
  }
  function canAdoptAnything() { return S.workspaces.length > 0 || S.trustSpaceless; }

  /* ---------------- 主体证明：一条运行自己带主体 / 口径 / 期间 / 单位 / 来源版本 ---------------- */
  function auditRun(run) {
    var bad = [];
    if (!run || typeof run !== 'object') return { ok: false, reasons: ['缺少运行内容'], space: '' };
    if (!canAdoptAnything()) return { ok: false, reasons: ['未声明可信工作空间：不采纳任何运行'], space: '' };
    var ent = run.entity || {}, mt = run.metric || {};
    if (!txt(ent.type)) bad.push('运行未声明实体类型');
    if (!txt(ent.id)) bad.push('运行未声明实体标识');
    if (!txt(mt.id)) bad.push('运行未声明指标');
    if (!txt(mt.version)) bad.push('运行未声明指标版本');
    if (!txt(run.period)) bad.push('运行未声明期间');
    if (txt(run.requestId).indexOf('p28-') !== 0) bad.push('运行缺少 p28- 请求号');
    var srcs = run.sources || [];
    if (!srcs.length) bad.push('运行没有来源用量');
    var spaces = [];
    srcs.forEach(function (s) {
      if (!txt(s.objectId)) bad.push('来源缺少对象标识');
      if (num(s.pickedRows) === null) bad.push('来源缺少选入行数');
      if (num(s.totalRows) === null) bad.push('来源缺少总行数');
      var p = parseVersion(s.version);
      if (p.ok) {
        spaces.push(p.space);
        if (S.workspaces.indexOf(p.space) < 0) bad.push('来源版本的空间未获许可：' + p.space + '（对象 ' + txt(s.objectId) + '）');
      } else if (!S.trustSpaceless) {
        bad.push(p.reason + '（对象 ' + txt(s.objectId) + '）');
      }
    });
    var uniq = spaces.filter(function (x, i) { return spaces.indexOf(x) === i; });
    if (uniq.length > 1) bad.push('同一运行跨多个工作空间，不自动拼接：' + uniq.join('/'));
    return { ok: bad.length === 0, reasons: bad, space: uniq.length === 1 ? uniq[0] : (spaces[0] || '') };
  }

  /* ---------------- 适用映射（kind + space + 主体 + 指标口径） ---------------- */
  function bindingFor(kind, space, type, id) {
    return (S.bindings || []).filter(function (b) {
      if (!b) return false;
      if (txt(b.kind) !== kind) return false;
      if (txt(b.space) !== space) return false;
      return txt(b.entityType) === type && txt(b.entityId) === id;
    })[0] || null;
  }
  function metricMatches(b, run) {
    var mt = run.metric || {}, bad = [];
    if (txt(b.metricId) && txt(mt.id) !== txt(b.metricId)) bad.push('指标不是绑定指标');
    if (txt(b.metricVersion) && txt(mt.version) !== txt(b.metricVersion)) bad.push('指标版本不是适用版本');
    if (b.unit !== undefined && txt(mt.unit) !== txt(b.unit)) bad.push('单位与绑定不一致');
    if (txt(b.period) && txt(run.period) !== txt(b.period)) bad.push('期间与绑定不一致');
    return bad;
  }

  /* ---------------- 值语义 ---------------- */
  function valueOf(run) {
    var v = run.value, unit = txt((run.metric || {}).unit);
    if (isZero(v)) return { state: 'zero', value: 0, text: '0' + (unit ? ' ' + unit : '') };
    if (v === null || v === undefined || v === '') return { state: 'no-value', value: null, text: '无值（' + (txt(run.reason) || '未给原因') + '）' };
    var n = num(v);
    if (n === null) return { state: 'no-value', value: null, text: '无值（取值不是数字：' + txt(v) + '）' };
    return { state: 'ok', value: n, text: txt(run.value) + (unit ? ' ' + unit : '') };
  }
  function sourceRows(run) {
    return (run.sources || []).map(function (s) {
      var p = parseVersion(s.version);
      return { objectId: txt(s.objectId), version: txt(s.version), space: p.ok ? p.space : '',
        totalRows: num(s.totalRows), pickedRows: num(s.pickedRows) };
    });
  }

  /* ---------------- 载入 ---------------- */
  function loadConfig() {
    if (!enabled()) { S.status = 'disabled'; S.error = '本页以文件方式打开：不读取画像接口'; return Promise.resolve(S); }
    return getJson(CFG_URL).then(function (r) {
      var ok = r.status === 200 && r.data && typeof r.data === 'object';
      S.configOk = !!ok;
      var cfg = ok ? r.data : {};
      S.workspaces = Array.isArray(cfg.workspaces) ? cfg.workspaces.map(txt).filter(Boolean) : [];
      S.trustSpaceless = cfg.trustSpaceless === true;
      S.bindings = Array.isArray(cfg.bindings) ? cfg.bindings : [];
      S.rules = cfg.rules && typeof cfg.rules === 'object' ? cfg.rules : {};
      if (!ok) S.error = '取数配置缺失或无法解析（HTTP ' + r.status + '）：不采纳任何运行';
      return S;
    });
  }
  function loadList(page, acc) {
    page = page || 0; acc = acc || [];
    return getJson(API + '?limit=' + PAGE_LIMIT).then(function (r) {
      if (r.status !== 200 || !r.data || !Array.isArray(r.data.runs)) throw new Error('列表不可用（HTTP ' + r.status + '）');
      var runs = r.data.runs, all = acc.concat(runs);
      if (runs.length === PAGE_LIMIT && page + 1 < MAX_PAGES) return loadList(page + 1, all);
      S.truncated = runs.length === PAGE_LIMIT;         /* 触顶：可能被截断，不当作“无历史” */
      S.listLimit = PAGE_LIMIT;
      return all;
    });
  }
  function statusOf(adopted) {
    if (S.status === 'disabled') return 'disabled';
    if (!canAdoptAnything()) return 'unconfigured';
    if (!(S.bindings || []).length) return 'no-mapping';
    return adopted ? 'ok' : 'empty';
  }
  function load(opt) {
    opt = opt || {};
    if (S.loaded && !opt.force) return Promise.resolve(S);
    S.status = 'loading'; S.error = ''; S.runs = [];      /* 重新载入先清空，失败不沿用旧数据 */
    return loadConfig().then(function () {
      if (S.status === 'disabled') { S.loaded = true; return S; }
      return loadList(0, []).then(function (runs) {
        S.runs = runs; S.loaded = true;
        var adopted = entries('sku').list.length + entries('mat').list.length + entries('sup').list.length + entries('').list.length;
        S.status = statusOf(adopted > 0);
        return S;
      }).catch(function (e) {
        S.loaded = true; S.status = 'unavailable'; S.error = txt(e && e.message || e); S.runs = [];
        return S;
      });
    });
  }
  function reload() { S.loaded = false; return load({ force: true }); }

  /* ---------------- 采纳判定（列表 / 详情 / 跨模块 / 依据 / 评分共用） ---------------- */
  function entries(kind) {
    var out = {}, gaps = [];
    if (S.status === 'disabled' || S.status === 'unavailable' || !canAdoptAnything() || !(S.bindings || []).length) {
      return { list: [], gaps: [] };
    }
    (S.runs || []).forEach(function (run) {
      var a = auditRun(run);
      if (!a.ok) {
        /* 逐条记录：不按序号截断“未采用”计数（只截断展示文本），避免把不合格运行静默隐藏 */
        gaps.push({ requestId: txt(run && run.requestId), reasons: a.reasons });
        return;
      }
      var ent = run.entity;
      var b = bindingFor(kind, a.space, txt(ent.type), txt(ent.id));
      if (!b) { gaps.push({ requestId: txt(run.requestId), reasons: ['未声明适用映射（' + (kind || '未指定类型') + '）：不作为业务结论展示'] }); return; }
      var mm = metricMatches(b, run);
      if (mm.length) { gaps.push({ requestId: txt(run.requestId), reasons: mm }); return; }
      var key = kind + '|' + a.space + '|' + txt(ent.type) + '|' + txt(ent.id);
      if (!out[key]) {
        out[key] = { kind: kind, space: a.space, entityType: txt(ent.type), entityId: txt(ent.id),
          label: txt(b.label) || txt(ent.label), metrics: [] };
      }
      out[key].metrics.push({ run: run, metric: run.metric, value: valueOf(run) });
    });
    var list = Object.keys(out).map(function (k) { return out[k]; });
    list.forEach(function (x) {
      x.metrics.sort(function (m1, m2) { return txt(m1.metric && m1.metric.id).localeCompare(txt(m2.metric && m2.metric.id)); });
      x.status = 'ok';
    });
    return { list: list, gaps: gaps };
  }
  /* 跨模块/详情统一入口：按 (kind, id) 在**已采纳**集合里找；多空间同 ID 时不猜 */
  function find(kind, id) {
    var hits = [];
    ['sku', 'mat', 'sup'].forEach(function (k) { if (!kind || k === kind) hits = hits.concat(entries(k).list); });
    var same = hits.filter(function (x) { return x.entityId === txt(id); });
    if (same.length === 1) return { ok: true, entity: same[0] };
    if (!same.length) return { ok: false, reason: '没有可证明且已声明适用映射的画像依据：' + txt(id) };
    return { ok: false, reason: '同一标识出现在多个工作空间：请指定工作空间后再打开（不自动拼接）' };
  }
  function detailOf(x) {
    if (!x) return null;
    return {
      kind: x.kind, space: x.space, entityType: x.entityType, entityId: x.entityId, label: x.label,
      metrics: x.metrics.map(function (m) {
        var run = m.run;
        return { metricId: txt(run.metric.id), metricName: txt(run.metric.name), version: txt(run.metric.version),
          unit: txt(run.metric.unit), period: txt(run.period), at: txt(run.at), requestId: txt(run.requestId),
          value: m.value, sources: sourceRows(run), model: (run.metric && run.metric.model) || null,
          advice: run.advice || null, spaces: x.space ? [x.space] : [] };
      })
    };
  }
  function detail(kind, id) { var f = find(kind, id); return f.ok ? detailOf(f.entity) : null; }
  function detailExact(kind, space, type, id) {
    var hit = entries(kind).list.filter(function (x) {
      return x.space === space && x.entityType === type && x.entityId === id;
    })[0];
    return detailOf(hit);
  }

  /* ---------------- 评分：同一判定（同 kind + 同空间 + 同指标同版本） ---------------- */
  function ruleOf(kind) { var r = S.rules ? S.rules[kind] : null; return (r && Array.isArray(r.dims) && r.dims.length) ? r : null; }
  function sampleValues(kind, space, metricId, metricVersion) {
    var vals = [];
    entries(kind).list.filter(function (x) { return x.space === space; }).forEach(function (x) {
      x.metrics.forEach(function (m) {
        if (txt(m.metric && m.metric.id) !== txt(metricId)) return;
        if (metricVersion && txt(m.metric && m.metric.version) !== txt(metricVersion)) return;
        if (m.value.state === 'ok' || m.value.state === 'zero') vals.push(m.value.value);
      });
    });
    var ds = S.dataset && S.dataset[kind];
    if (ds && Array.isArray(ds[metricId])) vals = vals.concat(ds[metricId]);
    return vals;
  }
  function scoreDim(dim, v, vals) {
    if (v === null) return { inadequate: true, reason: '该实体没有可用取值' };
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max === min) return { inadequate: true, reason: '同类型样本无区分度（全部相同）' };
    var dir = dim.direction || 'up';
    if (dir === 'band' && Array.isArray(dim.band) && dim.band.length === 2) {
      var lo = num(dim.band[0]), hi = num(dim.band[1]);
      if (lo === null || hi === null || hi <= lo) return { inadequate: true, reason: '区间规则不完整' };
      if (v >= lo && v <= hi) return { score: 10, basis: '落在最优区间 ' + lo + ' ~ ' + hi };
      var dist = v < lo ? (lo - v) : (v - hi), span = (hi - lo);
      return { score: Math.max(0, Math.round((10 - dist / span * 10) * 10) / 10),
        basis: '超出最优区间，偏差 ' + Math.round(dist * 100) / 100 };
    }
    var t = (v - min) / (max - min);
    if (dir === 'down') t = 1 - t;
    return { score: Math.round(t * 100) / 10,
      basis: '同类型同空间样本 ' + min + ' ~ ' + max + '（' + (dir === 'down' ? '越小越好' : '越大越好') + '），本值 ' + v };
  }
  function radar(kind, entity) {
    var rule = ruleOf(kind);
    if (!rule) return { status: 'no-rule', gaps: ['缺评分规则：rules.' + (kind || '未声明') + ' 未配置（不以中性分占位）'] };
    if (!entity) return { status: 'no-entity', gaps: ['该实体没有可证明的运行'] };
    var dims = [], gaps = [];
    rule.dims.forEach(function (dim) {
      var vals = sampleValues(kind, entity.space, dim.metricId, dim.metricVersion);
      var min = rule.sample && num(rule.sample.min) !== null ? num(rule.sample.min) : 2;
      var mine = null;
      entity.metrics.forEach(function (m) {
        if (txt(m.metric && m.metric.id) !== txt(dim.metricId)) return;
        mine = (m.value.state === 'ok' || m.value.state === 'zero') ? m.value.value : null;
      });
      if (vals.length < min) {
        dims.push({ name: dim.name, metricId: dim.metricId, weight: num(dim.weight) || 1, inadequate: true,
          reason: '同类型同空间样本不足（需 ≥' + min + ' 个，实测 ' + vals.length + ' 个）' });
        return;
      }
      var s = scoreDim(dim, mine, vals);
      dims.push({ name: dim.name, metricId: dim.metricId, weight: num(dim.weight) || 1, value: mine,
        score: s.inadequate ? null : s.score, inadequate: !!s.inadequate, reason: s.reason || '', basis: s.basis || '' });
    });
    var good = dims.filter(function (x) { return !x.inadequate; });
    if (!good.length) {
      gaps.push('评分依据不足：' + dims.map(function (x) { return x.name + '（' + (x.reason || '缺输入') + '）'; }).join('；'));
      return { status: 'inadequate', dims: dims, overall: null, gaps: gaps, ruleVersion: txt(rule.version) };
    }
    var wsum = good.reduce(function (a, x) { return a + x.weight; }, 0);
    var overall = Math.round(good.reduce(function (a, x) { return a + x.score * x.weight; }, 0) / wsum * 10) / 10;
    dims.forEach(function (x) { if (x.inadequate) gaps.push(x.name + '：' + (x.reason || '依据不足')); });
    return { status: 'ok', dims: dims, overall: overall, gaps: gaps, ruleVersion: txt(rule.version) };
  }
  /* 分类（ABC/XYZ/卡拉杰克）：需要台账 / 主数据，本轮没有可证明的输入 → 明确留空 */
  function classify() {
    return { status: 'inadequate', value: null,
      gaps: ['ABC/XYZ 需要同口径的收入或消耗台账（含期间与总量），当前只有单项指标运行，未接入',
        '卡拉杰克两象限需要利润影响与供应风险两组成熟输入；缺少其中一组时不给象限'] };
  }

  /* ---------------- 测试接缝（仅隔离测试宿主调用） ---------------- */
  function useConfig(cfg) {
    cfg = cfg || {};
    S.configOk = true;
    S.workspaces = Array.isArray(cfg.workspaces) ? cfg.workspaces.map(txt).filter(Boolean) : [];
    S.trustSpaceless = cfg.trustSpaceless === true;
    S.bindings = Array.isArray(cfg.bindings) ? cfg.bindings : [];
    S.rules = cfg.rules && typeof cfg.rules === 'object' ? cfg.rules : {};
    S.loaded = false;
  }
  function useDataset(ds) { S.dataset = ds || null; }
  function reset() { S.runs = []; S.loaded = false; S.status = 'idle'; S.error = ''; S.truncated = false; }

  /* ==================== 渲染（沿用既有样式类，不新增控件、不加常驻说明） ==================== */
  function u() { return g.U; }
  function esc(x) { return u().esc(x); }
  function statusNote() {
    var m = { idle: '尚未读取画像取数配置', loading: '正在读取画像取数…', disabled: '文件方式打开：不读取画像接口',
      unconfigured: '未声明可信工作空间：不采纳任何运行（配置 assets/p29-bindings.json 的 workspaces 后才展示）',
      'no-mapping': '未声明实体与指标映射：运行不作为业务结论展示',
      empty: '有配置但没有符合映射的记录：暂无可展示的画像',
      unavailable: '画像取数不可用：' + (S.error || '服务未响应'),
      ok: '' };
    var t = m[S.status] || '';
    if (S.status === 'ok' && S.truncated) t = '列表已到上限（' + S.listLimit + ' 条/页 × ' + MAX_PAGES + ' 页）：可能存在更早的历史，未当作“无记录”';
    return t ? '<div class="tbl-cap" data-p29="status">' + esc(t) + '</div>' : '<div class="tbl-cap" data-p29="status"></div>';
  }
  P29.listHtml = function (kind, filt) {
    var e = entries(kind);
    var kw = txt(filt && filt.kw);
    var list = e.list.filter(function (x) { return !kw || (x.entityType + x.entityId + txt(x.label)).indexOf(kw) >= 0; });
    if (!list.length && !e.gaps.length) {
      return statusNote() + '<div class="empty" data-p29="empty">' +
        esc(S.status === 'ok' ? '没有符合映射的画像记录' : '暂无画像数据') + '</div>';
    }
    var rows = list.map(function (x) {
      var latest = x.metrics[x.metrics.length - 1].run;
      return [esc(x.entityType), esc(x.entityId) + (x.label ? '（' + esc(x.label) + '）' : ''), esc(x.space),
        x.metrics.length + ' 项', esc(txt((latest.metric || {}).name) || txt((latest.metric || {}).id)),
        esc(txt(latest.at)), esc(x.metrics[0].value.text)];
    });
    var html = statusNote() + u().table({
      head: ['实体类型', '实体标识', '工作空间', '可用指标', '最近指标', '最近运行时间', '最近取值'], rows: rows,
      rowAttr: function (r, i) {
        return 'data-kind="' + esc(list[i].kind) + '" data-space="' + esc(list[i].space) +
          '" data-etype="' + esc(list[i].entityType) + '" data-code="' + esc(list[i].entityId) + '"';
      },
      clickCol: 0,
      note: '只展示「有显式适用映射 + 能证明主体 / 工作空间 / 指标口径 / 版本与来源用量」的运行；' +
        '未声明映射或空间不合格的运行列为未采用，不作为业务结论'
    });
    if (e.gaps.length) {
      html += '<div class="tbl-cap" data-p29="gaps">未采用：' + e.gaps.length + ' 条（' +
        esc(e.gaps.slice(0, 3).map(function (g) { return (g.requestId || '未标请求') + '：' + g.reasons.join('、'); }).join('；')) +
        (e.gaps.length > 3 ? ' …' : '') + '）</div>';
    }
    return html;
  };
  function radarSvg(dims, size) {
    var n = dims.length; if (!n) return '';
    var cx = size / 2, cy = size / 2, R = size / 2 - 34;
    function pt(i, v) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * R * v / 10, cy + Math.sin(a) * R * v / 10]; }
    var grid = [2, 4, 6, 8, 10].map(function (g2) {
      var p = dims.map(function (_, i) { return pt(i, g2).join(','); }).join(' ');
      return '<polygon points="' + p + '" fill="none" stroke="var(--line-2)" stroke-width="0.6"/>';
    }).join('');
    var poly = dims.map(function (d, i) { return pt(i, d.inadequate ? 0 : d.score).join(','); }).join(' ');
    var labels = dims.map(function (d, i) {
      var p = pt(i, 11.6);
      return '<text x="' + p[0] + '" y="' + p[1] + '" font-size="10" fill="var(--ink-3)" text-anchor="middle">' +
        esc(d.name) + (d.inadequate ? '' : ' ' + d.score) + '</text>';
    }).join('');
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" data-p29="radar">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="var(--surface-2)" stroke="var(--line)"/>' + grid +
      '<polygon points="' + poly + '" fill="var(--brand-soft)" stroke="var(--brand)" stroke-width="1.4"/>' + labels + '</svg>';
  }
  function metricBlock(m, i) {
    var src = m.sources.map(function (s) {
      return '<div class="p28-src">' + esc(s.objectId) + ' · <span class="mono">' + esc(s.version) + '</span> · 选入 <b>' +
        esc(s.pickedRows) + '</b> / ' + esc(s.totalRows) + ' 行' + (s.space ? ' · 空间 ' + esc(s.space) : '') + '</div>';
    }).join('');
    var advice = m.advice ? ('模型：' + (m.advice.mode === 'live' ? '联网' : (m.advice.mode === 'fixture' ? '替身' : '离线')) +
      '｜调用：' + (m.advice.called ? '是' : '否') + '｜采用：' + (m.advice.adopted ? '是' : '否')) : '模型：未记录';
    return '<div class="ev-sec" data-p29="metric" data-metric="' + esc(m.metricId) + '"><div class="k">' +
      esc(m.metricName || m.metricId) + ' <span class="bz-chip">' + esc(m.version) + '</span>' +
      ' <span class="ev-btn" data-p29ev="' + esc(i) + '">查看依据</span></div><div class="v">' +
      '<div class="grid c3"><div class="kpi"><div class="k-label">取值</div><div class="k-val">' +
      (m.value.state === 'no-value' ? '<span style="color:var(--warn)">无值</span>' : esc(m.value.text)) + '</div>' +
      '<div class="k-sub">' + (m.value.state === 'zero' ? '真实零值' : (m.value.state === 'no-value' ? esc(txt(m.value.text)) : '实际取值')) + '</div></div>' +
      '<div class="kpi"><div class="k-label">期间 / 单位</div><div class="k-val" style="font-size:14px">' + esc(m.period) + ' · ' + esc(m.unit || '—') + '</div>' +
      '<div class="k-sub">口径版本 ' + esc(m.version) + '</div></div>' +
      '<div class="kpi"><div class="k-label">运行</div><div class="k-val" style="font-size:13px" class="mono">' + esc(m.at || '—') + '</div>' +
      '<div class="k-sub">' + esc(m.requestId) + '</div></div></div>' +
      '<div class="tbl-cap">来源（版本与选入行数）</div>' + (src || '<div class="desc">没有来源用量</div>') +
      '<div class="tbl-cap">' + esc(advice) + '</div></div></div>';
  }
  P29.detailHtml = function (kind, space, entityType, entityId) {
    var d = detailExact(kind, space, entityType, entityId) || detail(kind, entityId);
    if (!d) return statusNote() + '<div class="empty" data-p29="empty">没有可证明且已声明适用映射的画像依据：' + esc(entityId) + '</div>';
    var ent = entries(kind).list.filter(function (x) { return x.entityId === d.entityId && x.space === d.space; })[0];
    var rad = radar(kind, ent);
    var cls = classify(kind);
    var radarHtml;
    if (rad.status === 'ok' || rad.status === 'inadequate') {
      var rows = rad.dims.map(function (x) {
        return [x.name, x.inadequate ? '依据不足' : (x.score + ' / 10'),
          (x.value === null || x.value === undefined) ? '—' : esc(txt(x.value)), esc(x.basis || ''),
          x.inadequate ? esc(x.reason || '依据不足') : '按同类型同空间样本分布与方向规则'];
      });
      radarHtml = '<div class="card" style="margin-bottom:12px" data-p29="radar-card"><h3>多维画像雷达（统一 10 分制） ' +
        '<span class="ev-btn" data-p29rule="' + esc(kind) + '">评分规则与指标配置</span></h3>' +
        '<div class="grid c2"><div>' + radarSvg(rad.dims, 264) +
        '<div class="tbl-cap" style="text-align:center">综合 ' + (rad.overall === null ? '依据不足' : '<b class="mono">' + rad.overall + '</b> / 10') +
        (rad.ruleVersion ? '（规则 ' + esc(rad.ruleVersion) + '）' : '') + '</div></div><div>' +
        u().table({ head: ['评价维度', '10 分制', '原始业务指标值', '评分依据', '说明'], rows: rows,
          note: '评分只在「规则 + 同类型同空间样本范围 + 输入」齐备时给出；缺一项即为“依据不足”，不计入综合分（不用中性分或零分占位）' }) +
        '</div></div></div>';
    } else {
      radarHtml = '<div class="card" style="margin-bottom:12px" data-p29="radar-card"><h3>多维画像雷达（统一 10 分制）</h3>' +
        '<div class="tbl-cap" data-p29="radar-gap">' + esc((rad.gaps || []).join('；') || '依据不足') + '</div></div>';
    }
    var gapsHtml = (rad.gaps || []).concat(cls.gaps || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
    return '<div class="objbar"><div class="ob-main"><b>' + esc(entityType + ' ' + entityId) +
      (d.label ? '（' + esc(d.label) + '）' : '') + '</b><span>' + esc(kind) + ' 画像 · 已声明适用映射</span></div>' +
      '<div class="ob-side"><span class="ob-k">数据可信状态</span>' + u().trustTag('已核验（画像运行）') +
      '<span class="ob-k">工作空间 <span class="ob-v">' + esc(d.space) + '</span></span>' +
      '<span class="ob-k">指标 <span class="ob-v">' + d.metrics.length + ' 项</span></span></div></div>' +
      radarHtml +
      '<div class="ev-sec" data-p29="classify"><div class="k">A 基础属性与分类</div><div class="v">' +
      u().table({ head: ['项', '值'], rows: [['画像类型', esc(kind)], ['实体类型', esc(entityType)], ['实体标识', esc(entityId)],
        ['工作空间', esc(d.space)],
        ['ABC / XYZ', '<span style="color:var(--warn)">留空</span>（' + esc((cls.gaps || [])[0] || '依据不足') + '）'],
        ['卡拉杰克象限', '<span style="color:var(--warn)">留空</span>（缺少利润影响 / 供应风险两组成熟输入）'],
        ['数据来源', '任务 28 画像运行（只读，含请求号与来源版本）']], cls: 'compact', note: '不具备的评分与分类一律留空，并给出缺口' }) +
      '</div></div>' +
      d.metrics.map(metricBlock).join('') +
      '<div class="ev-sec" data-p29="gaps"><div class="k">缺口与未采用项</div><div class="v"><ul>' +
      (gapsHtml || '<li>无</li>') + '</ul></div></div>';
  };
  P29.evidenceHtml = function (kind, space, entityType, entityId, index) {
    var d = detailExact(kind, space, entityType, entityId) || detail(kind, entityId);
    if (!d) return '';
    var m = d.metrics[Number(index) || 0]; if (!m) return '';
    var rows = m.sources.map(function (s) { return [esc(s.objectId), esc(s.version), esc(s.pickedRows), esc(s.totalRows), esc(s.space)]; });
    var model = m.model ? ('节点 ' + ((m.model.nodes || []).length) + ' 个｜输出 ' + esc(txt(m.model.output)) +
      '｜口径 ' + esc(txt(m.model.name)) + (m.model.pendingRule ? '（未对齐成可执行结构）' : '')) : '未记录口径结构';
    return u().table({ head: ['项', '值'], rows: [['请求号', esc(m.requestId)], ['运行时间', esc(m.at || '—')],
      ['画像类型 / 工作空间', esc(kind + ' · ' + d.space)], ['实体', esc(entityType + ' ' + entityId)],
      ['指标', esc(m.metricId + ' ' + m.version)], ['期间 / 单位', esc(m.period + ' · ' + (m.unit || '—'))],
      ['取值', esc(m.value.text)], ['口径', model], ['来源与选入行数', rows.length ? '' : '无']], cls: 'compact',
      note: '依据只来自本次运行回读的内容：请求号、口径版本、来源版本与选入行数；没有本地缓存或演示数值参与' }) +
      (rows.length ? u().table({ head: ['来源对象', '来源版本', '选入行数', '总行数', '工作空间'], rows: rows, cls: 'compact' }) : '');
  };
  P29.configGaps = function () {
    return { configOk: S.configOk, workspaces: S.workspaces, trustSpaceless: S.trustSpaceless,
      bindings: (S.bindings || []).length, status: S.status, error: S.error, truncated: S.truncated };
  };

  P29.load = load; P29.reload = reload; P29.reset = reset; P29.enabled = enabled;
  P29.state = function () { return S; };
  P29.entries = entries; P29.find = find; P29.detail = detail; P29.detailExact = detailExact;
  P29.radar = radar; P29.classify = classify; P29.auditRun = auditRun;
  P29.parseVersion = parseVersion; P29.valueOf = valueOf;
  P29.__useConfig = useConfig; P29.__useDataset = useDataset;
  g.P29 = P29;
})(typeof window !== 'undefined' ? window : globalThis);
