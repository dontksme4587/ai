/* ============================================================================
 * 任务 30C · 画像评分 / 分类 / 风险判定 / 分桶缺口 —— 纯计算模块
 *
 *   入口：window.Profile30Calc.build({kind, asOf, complete, entities, rules, snapshots})
 *         同步返回 {rows, gaps}；**不改入参**；无网络、无存储、无 DOM、无 MOCK 常量。
 *   另导出 bucketize(input) 供可复算的分桶校验（库存池结转、早缺晚到、跨期共享料）。
 *
 *   铁律（与 00/01 一致）：
 *     · 不用 MOCK / 原型样本标签 / 固定日期 / 行业演示阈值当业务事实；规则未给一律留空。
 *     · 保留有效零（0 是值）；**缺项不能用中性分代替**，缺就 null 并写原因。
 *     · 标签计算群体由 rules 明确（不随前端筛选重算）；不能凭被截断的列表排位。
 *     · 结构因素与当前动态风险分开输出；缺产能 / 单源 / 高集中**单独均不触发当前高风险**。
 *     · 每个结论都带 rule 文本与 refs（出处：请求号或来源身份+版本），可复算、可追溯。
 *
 *   rules 最小结构（未给即留空；A/B 需据此确认后填入真实配置）：
 *     { version, group:[id…], period,
 *       abc:{metric, cumulative:{a,b}, tie:'byId'},
 *       xyz:{metric, xMax, yMax, zeroPeriods:{downgrade,force}, skip:['sup']},
 *       kraljic:{split, value:[{metric,weight,dir,band?}], risk:[…]},
 *       radar:{ sku:[{name, parts:[{metric,weight,dir,band?,unit}]}], mat:[…], sup:[…] },
 *       risk:{ dynamic:[{id,label,metric,op,value,level,dir,unit,basis}],
 *              structural:[{id,label,metric,op,value,note}] },
 *       facts:{ sku:['annual',…], mat:[…], sup:[…] } }
 * ==========================================================================*/
(function (global) {
  'use strict';

  var ENGINE = {
    id: 'Profile30Calc',
    version: 'C-30.1',
    /* 引擎边界三类（与任务书一致） */
    boundaries: {
      inputShort: '输入不足：缺指标值 / 缺权重 / 缺分界 / 缺周期或分群时不给分、不给等级、不给分类；只输出缺口文字。',
      uiNeeded: '界面所需：等级、颜色、排序、分页、筛选由 B 只做统计与筛选，不二次评分。',
      preSnapshot: '预先生成快照：需要历史版本或先算后取的结果时由 snapshots 提供；缺快照不报正常，只报缺口。'
    }
  };

  var LEVELS = { high: 3, mid: 2, low: 1 };
  var QUAD = { s: '战略型', l: '杠杆型', b: '瓶颈型', n: '常规型' };

  function round(x, d) {
    var p = Math.pow(10, d === undefined ? 1 : d);
    return Math.round(x * p) / p;
  }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  /* 值对象取值：只认 {value,...}；null / 缺失一律视为无值 */
  function num(holder, key) {
    if (!holder) return null;
    var cell = holder[key];
    if (cell === undefined || cell === null) return null;
    if (typeof cell === 'object') return isNum(cell.value) ? cell.value : null;
    return isNum(cell) ? cell : null;
  }
  function cellOf(holder, key) {
    if (!holder) return null;
    var cell = holder[key];
    if (cell === undefined || cell === null) return null;
    if (typeof cell === 'object') return cell;
    return isNum(cell) ? { value: cell, unit: '', period: '', version: '', refs: [], reason: '' } : null;
  }
  function refsOf() {
    var out = [];
    for (var i = 0; i < arguments.length; i++) {
      var c = arguments[i];
      if (c && Array.isArray(c.refs)) c.refs.forEach(function (r) { if (out.indexOf(r) < 0) out.push(r); });
    }
    return out;
  }
  function cellReason(c) { return (c && c.reason) || ''; }

  /* 错版守卫：规则版本明确时，带不同版本的值一律作废（作废不等于 0，也不进任何评分） */
  function sanitize(ent, rulesVersion) {
    if (!rulesVersion) return ent;
    var metrics = {}, blocked = [];
    Object.keys(ent.metrics || {}).forEach(function (k) {
      var c = ent.metrics[k];
      var cell = (c && typeof c === 'object' && !Array.isArray(c)) ? c : { value: c };
      if (cell.version && cell.version !== rulesVersion) {
        blocked.push(k + '（值版本 ' + cell.version + ' ≠ 规则版本 ' + rulesVersion + '）');
        metrics[k] = { value: null, unit: cell.unit || '', period: cell.period || '', version: cell.version,
          refs: cell.refs || [], reason: '版本不符（错版），已作废，不参与评分' };
      } else metrics[k] = cell;
    });
    var copy = Object.assign({}, ent, { metrics: metrics, blockedMetrics: blocked });
    return copy;
  }

  /* ---------------------------------------------------------------- 分群 */
  function groupOf(kind, entities, rules) {
    var g = (rules && rules.group) || null;
    if (!g || !g.length) return { ids: entities.map(function (e) { return e.id; }), explicit: false };
    var set = {};
    g.forEach(function (id) { set[id] = 1; });
    return { ids: g.filter(function (id) { return entities.some(function (e) { return e.id === id; }); }), explicit: true, set: set };
  }

  /* ---------------------------------------------------------------- 雷达 */
  /* 0–10：方向感知线性映射；区间取**本群**该指标实际分布；缺项 → 维度 null（不用中性分） */
  function metricRange(group, metric) {
    var vals = [];
    group.forEach(function (e) { var v = num(e.metrics, metric); if (v !== null) vals.push(v); });
    if (!vals.length) return null;
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (lo === hi) return { lo: lo, hi: hi, n: vals.length, flat: true };
    return { lo: lo, hi: hi, n: vals.length, flat: false };
  }

  function partScore(ent, part) {
    var c = cellOf(ent.metrics, part.metric);
    var v = num(ent.metrics, part.metric);
    if (v === null) {
      return { name: part.metric, raw: null, unit: (part.unit || (c && c.unit) || ''), score: null,
        rule: '缺指标值，不给分（不用中性分代替）', refs: refsOf(c), reason: cellReason(c) || '无值' };
    }
    var rg = part.__range;
    if (!rg) return { name: part.metric, raw: v, unit: (part.unit || (c && c.unit) || ''), score: null,
      rule: '本群无该指标分布，无法定标（最少两个不同取值）', refs: refsOf(c), reason: '分布不足' };
    var s;
    if (part.dir === 'up') s = (v - rg.lo) / (rg.hi - rg.lo) * 10;
    else if (part.dir === 'down') s = 10 - (v - rg.lo) / (rg.hi - rg.lo) * 10;
    else if (part.dir === 'band') {
      var band = part.band || [rg.lo, rg.hi];
      s = (v >= band[0] && v <= band[1]) ? 10
        : (v < band[0] ? Math.max(0, 10 - (band[0] - v) / ((band[0] - rg.lo) || 1) * 10)
          : Math.max(0, 10 - (v - band[1]) / ((rg.hi - band[1]) || 1) * 10));
    } else return { name: part.metric, raw: v, unit: '', score: null, rule: '未配置方向（up/down/band），不给分', refs: refsOf(c) };
    return { name: part.metric, raw: v, unit: (part.unit || (c && c.unit) || ''), score: round(Math.max(0, Math.min(10, s)), 1),
      rule: '方向 ' + part.dir + '｜分布 ' + rg.lo + '~' + rg.hi + '（n=' + rg.n + '）' + (rg.flat ? '（取值全同，不可定标）' : ''),
      refs: refsOf(c) };
  }

  function radarOf(ent, kind, group, rules) {
    var dims = ((rules && rules.radar && rules.radar[kind]) || []);
    if (!dims.length) return { dims: [], overall: null, rule: '未配置评分维度（rules.radar.' + kind + '），不给分', refs: [] };
    var out = dims.map(function (d) {
      var parts = (d.parts || []).map(function (p) {
        var range = metricRange(group, p.metric);
        return partScore(ent, { metric: p.metric, weight: p.weight, dir: p.dir, band: p.band, unit: p.unit, __range: range });
      });
      var ok = parts.filter(function (p) { return p.score !== null; });
      var missing = parts.length - ok.length;
      var score = null;
      if (ok.length && !missing) {
        var sw = ok.reduce(function (a, p, i) { return a + p.score * ((d.parts[i] && d.parts[i].weight) || 1); }, 0);
        var ww = ok.reduce(function (a, p, i) { return a + ((d.parts[i] && d.parts[i].weight) || 1); }, 0);
        score = round(sw / ww, 1);
      }
      return { name: d.name, raw: ok.length === 1 ? ok[0].raw : null, unit: ok.length === 1 ? ok[0].unit : '',
        score: score,
        rule: (d.rule || '按部件加权平均') + (missing
          ? '｜缺 ' + missing + ' 项（' + parts.filter(function (p) { return p.score === null; })
            .map(function (p) { return p.name + '：' + (p.reason || '无值'); }).join('；') + '），维度不给分（不用中性分替代）'
          : ''),
        refs: refsOf.apply(null, parts), parts: parts, missing: missing };
    });
    var scored = out.filter(function (d) { return d.score !== null; });
    var overall = (scored.length === out.length && out.length) ? round(scored.reduce(function (a, d) { return a + d.score; }, 0) / out.length, 1) : null;
    return { dims: out.map(function (d) { return { name: d.name, raw: d.raw, unit: d.unit, score: d.score, rule: d.rule, refs: d.refs }; }),
      overall: overall, rule: overall === null ? '存在未定标维度，综合分不给（不平均、不用中性分）' : '各维度等权平均',
      refs: refsOf.apply(null, out) };
  }

  /* ---------------------------------------------------------------- ABC */
  function abcOf(entities, rules, kind) {
    /* 允许按对象类型给指标：rules.abc[kind] 优先，缺省回落到 rules.abc */
    var cfg = (rules && rules.abc && (rules.abc[kind] || rules.abc.metric)) ? (rules.abc[kind] || rules.abc) : null;
    if (!cfg || !cfg.metric || !cfg.cumulative || !isNum(cfg.cumulative.a) || !isNum(cfg.cumulative.b)) {
      return { map: {}, rule: '未配置 ABC（指标 / 累计分界），不给分类', total: null };
    }
    var rows = entities.map(function (e) {
      var c = cellOf(e.metrics, cfg.metric);
      return { id: e.id, amount: num(e.metrics, cfg.metric), refs: refsOf(c), unit: (c && c.unit) || '' };
    }).filter(function (r) { return r.amount !== null; });
    if (!rows.length) return { map: {}, rule: 'ABC 指标全缺值，不给分类', total: null };
    /* 排序并列：金额相同的按稳定 id 升序，保证可复算 */
    rows.sort(function (a, b) { return (b.amount - a.amount) || (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)); });
    var total = rows.reduce(function (a, r) { return a + r.amount; }, 0);
    if (!(total > 0)) return { map: {}, rule: 'ABC 群体总量为 0，不给分类', total: 0 };
    var acc = 0;
    var map = {}, ties = [];
    rows.forEach(function (r, i) {
      acc += r.amount;
      var cum = round(acc / total * 100, 2);
      var abc = cum <= cfg.cumulative.a ? 'A' : (cum <= cfg.cumulative.b ? 'B' : 'C');
      if (i > 0 && rows[i - 1].amount === r.amount) ties.push(r.id);
      map[r.id] = { abc: abc, cum: cum, rank: i + 1, amount: r.amount, unit: r.unit, refs: r.refs,
        tie: (i > 0 && rows[i - 1].amount === r.amount) };
    });
    return { map: map, rule: '按 ' + cfg.metric + ' 降序累计：≤' + cfg.cumulative.a + '% A、≤' + cfg.cumulative.b
      + '% B、其余 C；并列金额按 id 升序（' + (ties.length ? '本轮并列：' + ties.join('/') : '本轮无并列') + '）', total: total, ties: ties,
      group: rules.group || null, period: rules.period || '' };
  }

  /* ---------------------------------------------------------------- XYZ（供应商除外） */
  function xyzOf(entities, rules, kind) {
    var x = (rules && rules.xyz) || null;
    var cfg = x && (x[kind] || x.metric) ? (x[kind] || x) : null;
    /* 「该类型不使用 XYZ」是规则跳过，先于缺配置判断（供应商除外） */
    if (x && (((x.skip || []).indexOf(kind) >= 0) || (cfg && (cfg.skip || []).indexOf(kind) >= 0))) {
      return { map: {}, rule: kind + ' 不使用 XYZ（按配置跳过）', skipped: true };
    }
    if (!cfg || !cfg.metric || !isNum(cfg.xMax) || !isNum(cfg.yMax)) {
      return { map: {}, rule: '未配置 XYZ（指标 / 阈值），不给分类' };
    }
    var map = {};
    entities.forEach(function (e) {
      var c = cellOf(e.metrics, cfg.metric), cv = num(e.metrics, cfg.metric);
      if (cv === null) { map[e.id] = { xyz: null, reason: cellReason(c) || '无有效需求/波动值', refs: refsOf(c) }; return; }
      var zero = num(e.metrics, (cfg.zeroMetric || 'zeroPeriods')) || 0;
      var xyz = cv < cfg.xMax ? 'X' : (cv < cfg.yMax ? 'Y' : 'Z');
      var why = 'CV ' + cv;
      var zd = (cfg.zeroPeriods || {});
      if (isNum(zd.force) && zero >= zd.force) { xyz = 'Z'; why += '；零需求 ' + zero + ' 期 ≥' + zd.force + ' 强制 Z'; }
      else if (isNum(zd.downgrade) && zero >= zd.downgrade && xyz === 'X') { xyz = 'Y'; why += '；零需求 ' + zero + ' 期 ≥' + zd.downgrade + ' 降为 Y'; }
      map[e.id] = { xyz: xyz, why: why, refs: refsOf(c) };
    });
    return { map: map, rule: 'CV<' + cfg.xMax + ' X；<' + cfg.yMax + ' Y；其余 Z' + (cfg.period ? '；周期 ' + cfg.period : '') };
  }

  /* ---------------------------------------------------------------- 独立卡拉杰克评分 */
  function factorValue(ent, group, f) {
    var c = cellOf(ent.metrics, f.metric), v = num(ent.metrics, f.metric);
    if (v === null) return { metric: f.metric, raw: null, pts: null, refs: refsOf(c), reason: cellReason(c) || '无值' };
    var rg = metricRange(group, f.metric);
    if (!rg || rg.flat) return { metric: f.metric, raw: v, pts: null, refs: refsOf(c), reason: '本群无分布，无法定标' };
    if (f.dir === 'band') {
      var band = f.band || [rg.lo, rg.hi];
      var pts = (v >= band[0] && v <= band[1]) ? 100
        : (v < band[0] ? Math.max(0, 100 - (band[0] - v) / ((band[0] - rg.lo) || 1) * 100)
          : Math.max(0, 100 - (v - band[1]) / ((rg.hi - band[1]) || 1) * 100));
      return { metric: f.metric, raw: v, pts: round(pts, 1), refs: refsOf(c), rule: '区间最优 ' + band[0] + '~' + band[1] };
    }
    if (f.dir !== 'up' && f.dir !== 'down') return { metric: f.metric, raw: v, pts: null, refs: refsOf(c), reason: '未配置方向' };
    var raw = f.dir === 'up' ? (v - rg.lo) / (rg.hi - rg.lo) * 100 : 100 - (v - rg.lo) / (rg.hi - rg.lo) * 100;
    return { metric: f.metric, raw: v, pts: round(Math.max(0, Math.min(100, raw)), 1), refs: refsOf(c),
      rule: '方向 ' + f.dir + '｜分布 ' + rg.lo + '~' + rg.hi + '（n=' + rg.n + '）' };
  }

  function scoreSide(ent, group, factors) {
    if (!factors || !factors.length) return { score: null, rule: '未配置因素权重，不给分', factors: [] };
    var parts = factors.map(function (f) { return Object.assign({ weight: f.weight }, factorValue(ent, group, f)); });
    var ok = parts.filter(function (p) { return p.pts !== null; });
    if (!ok.length || ok.length !== parts.length) {
      return { score: null, rule: '因素缺 ' + (parts.length - ok.length) + ' 项，按不足处理不给分（不用中性分代替）', factors: parts };
    }
    var sw = ok.reduce(function (a, p) { return a + p.pts * (p.weight === undefined ? 1 : p.weight); }, 0);
    var ww = ok.reduce(function (a, p) { return a + (p.weight === undefined ? 1 : p.weight); }, 0);
    return { score: round(sw / ww, 1), rule: '因素加权平均（权重合计 ' + ww + '）', factors: parts };
  }

  function kraljicOf(ent, kind, group, rules) {
    var cfg = (rules && rules.kraljic) || null;
    if (!cfg || !isNum(cfg.split)) {
      return { valueScore: null, riskScore: null, quad: null, rule: '未配置卡拉杰克分界与因素，不给象限', valueFactors: [], riskFactors: [] };
    }
    var v = scoreSide(ent, group, cfg.value), r = scoreSide(ent, group, cfg.risk);
    var quad = null;
    if (v.score !== null && r.score !== null) {
      quad = (v.score >= cfg.split && r.score >= cfg.split) ? QUAD.s
        : (v.score >= cfg.split ? QUAD.l : (r.score >= cfg.split ? QUAD.b : QUAD.n));
    }
    return { valueScore: v.score, riskScore: r.score, quad: quad,
      rule: '价值/风险各按因素加权 0–100；≥' + cfg.split + ' 判高（' + (v.score === null || r.score === null ? '因素不足，不给象限' : '本轮给出象限') + '）',
      valueFactors: v.factors, riskFactors: r.factors,
      sideRules: { value: v.rule, risk: r.rule } };
  }

  /* ---------------------------------------------------------------- 风险 */
  function test(metric, op, threshold, val) {
    if (val === null) return null;
    switch (op) {
      case '>=': return val >= threshold;
      case '>': return val > threshold;
      case '<=': return val <= threshold;
      case '<': return val < threshold;
      case '===': return val === threshold;
      case '!==': return val !== threshold;
      default: return null;   /* 未配置比较符 → 不判 */
    }
  }

  function riskOf(ent, rules) {
    var cfg = (rules && rules.risk) || null;
    var out = { riskLevel: null, riskReasons: [], structural: [], dynamic: [], rule: '', unevaluated: [] };
    if (!cfg) { out.rule = '未配置风险规则，不给等级（缺规则不给等级）'; return out; }
    (cfg.structural || []).forEach(function (s) {
      var c = cellOf(ent.metrics, s.metric), v = num(ent.metrics, s.metric);
      var hit = test(s.metric, s.op, s.value, v);
      /* 结构因素只登记，绝不升级为当前高风险 */
      out.structural.push({ id: s.id, label: s.label, metric: s.metric, value: v, hit: hit === true,
        note: (s.note || '') + '（结构因素：单独存在时不触发当前高风险）', refs: refsOf(c) });
    });
    var levels = [], evaluated = 0;
    (cfg.dynamic || []).forEach(function (d) {
      var c = cellOf(ent.metrics, d.metric), v = num(ent.metrics, d.metric);
      var hit = test(d.metric, d.op, d.value, v);
      if (hit === null) { out.unevaluated.push({ id: d.id, label: d.label, why: v === null ? ('缺 ' + d.metric + '（' + (cellReason(c) || '无值') + '）') : '未配置比较方向' }); return; }
      if (!hit) { evaluated++; return; }
      if (!d.basis || !String(d.basis).trim()) { out.unevaluated.push({ id: d.id, label: d.label, why: '命中但缺判据（basis），不升级为等级' }); return; }
      evaluated++;
      levels.push(d.level);
      out.dynamic.push({ id: d.id, label: d.label, metric: d.metric, value: v, level: d.level,
        basis: d.basis + '｜阈值 ' + d.op + ' ' + d.value + (d.unit ? ' ' + d.unit : ''), refs: refsOf(c) });
      out.riskReasons.push(d.label + '（' + d.basis + '；' + d.metric + '=' + v + '）');
    });
    if (out.unevaluated.length) {
      out.rule = '存在未判定/不可判动态规则 ' + out.unevaluated.length + ' 项，等级按已判定项给出并标注缺口';
      out.unevaluated.forEach(function (u) { out.riskReasons.push('待核实：' + u.label + '（' + u.why + '）'); });
    }
    if (!levels.length) {
      /* 至少有一条动态规则被成功判定且未命中 → low；一条都判不了 → 不给等级（缺规则不给等级） */
      out.riskLevel = evaluated ? 'low' : null;
      out.rule += (out.riskLevel === null ? '；无可判定规则，不给等级' : '；已判定 ' + evaluated + ' 条动态规则均未命中 → low');
      return out;
    }
    var top = levels.reduce(function (a, b) { return (LEVELS[b] || 0) > (LEVELS[a] || 0) ? b : a; }, levels[0]);
    out.riskLevel = LEVELS[top] ? top : null;
    if (!LEVELS[top]) out.rule += '；等级取值非法，不给等级';
    return out;
  }

  /* ---------------------------------------------------------------- 分桶缺口（库存池结转） */
  /* 输入：
   *   demand  [{pool, key, bucket, qty}]      同一物料共用需求（按 pool 先汇总）
   *   arrivals[{pool, key, bucket, qty, onTime}]  onTime=false 视为晚到，不计入本期可用
   *   opening [{pool, qty, reservedDeducted}]   可支配期初（已扣预留则为 true）
   *   reserve [{pool, qty, deducted}]           预留：deducted=true 表示已在期初扣除，不再重扣
   *   safety  {pool: qty}                       安全库存＝保持目标（不足量＝max(目标−余额, 0)）
   *   buckets ['B1','B2',…]                     窗口顺序（明确起止由 rules 给出）
   */
  function bucketize(input) {
    var bk = (input && input.buckets) || [];
    var gaps = [], out = { pools: [], firstShortBucket: {}, peak: {}, incremental: {}, gaps: gaps };
    if (!bk.length) { gaps.push('未配置分桶窗口，无法结转（不给缺口结论）'); return out; }
    var pools = {};
    (input.demand || []).forEach(function (d) { pools[d.pool] = pools[d.pool] || { dem: {}, keys: {} }; pools[d.pool].dem[d.bucket] = (pools[d.pool].dem[d.bucket] || 0) + (d.qty || 0); pools[d.pool].keys[d.key] = 1; });
    (input.arrivals || []).forEach(function (a) { pools[a.pool] = pools[a.pool] || { dem: {}, keys: {} }; (pools[a.pool].arr = pools[a.pool].arr || {})[a.bucket] = (pools[a.pool].arr[a.bucket] || 0) + (a.onTime === false ? 0 : (a.qty || 0)); });
    Object.keys(pools).forEach(function (pool) {
      var p = pools[pool];
      var open = (input.opening || []).filter(function (o) { return o.pool === pool; })[0] || { qty: 0 };
      var res = (input.reserve || []).filter(function (r) { return r.pool === pool; })[0] || { qty: 0, deducted: false };
      var target = (input.safety || {})[pool] || 0;
      var bal = (open.qty || 0);
      if (res.qty && !res.deducted) bal -= res.qty;      /* 预留未扣则扣一次；已扣不再重扣 */
      else if (res.qty && res.deducted) gaps.push(pool + '：预留已计入期初扣除，未重复扣减');
      var rows = [], prevDeficit = 0, totalIncrement = 0, firstShort = null, peak = 0;
      bk.forEach(function (b) {
        var arr = (p.arr && p.arr[b]) || 0;
        var dem = p.dem[b] || 0;
        bal = bal + arr - dem;                            /* 按到货期结转：晚到在别桶，消灭不了本桶早缺 */
        var deficit = Math.max(target - bal, 0);
        var inc = Math.max(deficit - prevDeficit, 0);     /* 连续缺货不重复累计 */
        totalIncrement += inc;
        if (deficit > 0 && firstShort === null) firstShort = b;
        if (deficit > peak) peak = deficit;
        rows.push({ bucket: b, arrivalOnTime: arr, demand: dem, endBalance: round(bal, 3), deficit: round(deficit, 3), incrementalShortage: round(inc, 3) });
        prevDeficit = deficit;
      });
      out.pools.push({ pool: pool, keys: Object.keys(p.keys), target: target, rows: rows,
        firstShortBucket: firstShort, peakDeficit: round(peak, 3), totalIncrement: round(totalIncrement, 3) });
      out.firstShortBucket[pool] = firstShort;
      out.peak[pool] = round(peak, 3);
      out.incremental[pool] = round(totalIncrement, 3);
    });
    out.rule = '同一库存池先汇总共用需求，按到货期逐桶结转：期末余额=前期末+本期按时可用到货−本期需求；'
      + '不足量=max(安全库存目标−余额,0)；连续缺货只计增量，晚到不计入本期可用。';
    return out;
  }

  /* ---------------------------------------------------------------- 近端窗口是总窗口子集 */
  function windowCheck(rules) {
    var w = (rules && rules.windows) || null;
    if (!w || !w.total || !w.near) return { ok: false, why: '未配置总窗口与近端窗口，不给近端统计' };
    /* 要求：同截点（同一 asOf）且近端桶序列是总窗口桶序列的子集，且不与 M+6 混算 */
    var sameCut = w.total.asOf && w.near.asOf && w.total.asOf === w.near.asOf;
    var subset = (w.near.buckets || []).every(function (b) { return (w.total.buckets || []).indexOf(b) >= 0; });
    var mixed = !!(w.near.calendar === 'M+6' || w.total.calendar === 'M+6');
    return { ok: sameCut && subset && !mixed,
      why: sameCut ? (subset ? (mixed ? '近端与 M+6 混算（禁止）' : '近端为总窗口子集，截点一致') : '近端桶不在总窗口内') : '总窗口与近端截点不一致' };
  }

  /* ---------------------------------------------------------------- build */
  function build(input) {
    var src = input || {};
    var kind = src.kind, entities = src.entities || [], rules = src.rules || null;
    var gaps = [];
    if (['sku', 'mat', 'sup'].indexOf(kind) < 0) gaps.push('未知对象类型：' + kind);
    if (!entities.length) gaps.push('无适用主体：' + kind + '（清爽空态，不用演示样本填充）');
    if (!rules) gaps.push('未配置规则：不给分类、不给评分、不给等级（空配置仍空）');
    var rulesVersion = (rules && rules.version) || '';
    entities = entities.map(function (e) { return sanitize(e, rulesVersion); });
    entities.forEach(function (e) {
      if (e.blockedMetrics && e.blockedMetrics.length) gaps.push(e.id + ' 作废指标：' + e.blockedMetrics.join('；'));
    });
    var group = groupOf(kind, entities, rules);
    var gset = group.set;
    var scope = group.explicit ? entities.filter(function (e) { return gset[e.id]; }) : entities;
    if (group.explicit && !scope.length) gaps.push('规则指定的分群在本批主体中不存在，未计算');

    var abc = abcOf(scope, rules, kind);
    var xyz = xyzOf(scope, rules, kind);
    var win = windowCheck(rules);
    var factKeys = ((rules && rules.facts && rules.facts[kind]) || []);

    var rows = scope.map(function (e) {
      var radar = radarOf(e, kind, scope, rules);
      var kr = (kind === 'sup' ? { valueScore: null, riskScore: null, quad: null, rule: '供应商象限需按已确认的支出与风险因素配置，本轮未配置则不给', valueFactors: [], riskFactors: [] } : kraljicOf(e, kind, scope, rules));
      var rk = riskOf(e, rules);
      var facts = {};
      factKeys.forEach(function (k) { var c = cellOf(e.metrics, k); facts[k] = c ? { value: c.value, unit: c.unit, period: c.period, version: c.version, refs: c.refs || [], reason: c.reason || '' } : { value: null, reason: '缺该事实' }; });
      var evidence = {}, rowGaps = [];
      Object.keys(e.metrics || {}).forEach(function (k) {
        var c = cellOf(e.metrics, k);
        if (c) evidence[k] = { value: c.value, unit: c.unit, period: c.period, version: c.version, refs: c.refs || [], reason: c.reason || '' };
      });
      if (!rules) rowGaps.push('未配置规则');
      if (radar.overall === null && radar.dims.length) rowGaps.push('雷达存在未定标维度');
      if (abc.map[e.id] === undefined) rowGaps.push('ABC 无可用金额或未配置');
      if (kind !== 'sup' && xyz.map[e.id] === undefined) rowGaps.push('XYZ 未配置或无值');
      if (kr.quad === null) rowGaps.push('象限未给（因素不足或未配置）');
      if (rk.riskLevel === null) rowGaps.push('风险等级未给（缺规则或不可判）');
      rk.unevaluated.forEach(function (u) { rowGaps.push('待核实：' + u.label + '（' + u.why + '）'); });
      return {
        kind: kind, space: e.space, entityType: e.entityType, id: e.id, label: e.label, attrs: e.attrs || {},
        abc: abc.map[e.id] ? abc.map[e.id].abc : null,
        abcRank: abc.map[e.id] ? abc.map[e.id].rank : null,
        abcCum: abc.map[e.id] ? abc.map[e.id].cum : null,
        xyz: kind === 'sup' ? null : (xyz.map[e.id] ? xyz.map[e.id].xyz : null),
        quad: kr.quad, valueScore: kr.valueScore, riskScore: kr.riskScore,
        riskLevel: rk.riskLevel, riskReasons: rk.riskReasons, radar: radar, facts: facts, evidence: evidence,
        structural: rk.structural, dynamic: rk.dynamic, unevaluated: rk.unevaluated,
        gaps: rowGaps
      };
    });

    /* 引擎级缺口（输入不足 / 界面所需 / 预先生成快照） */
    var engineGaps = [];
    if (!rules) engineGaps.push('输入不足：rules 为空，全部结论留空');
    if (rules && !(rules.radar && rules.radar[kind])) engineGaps.push('输入不足：未配置 radar.' + kind + '，雷达不给分');
    if (rules && !rules.abc) engineGaps.push('输入不足：未配置 abc（指标与累计分界）');
    if (kind !== 'sup' && rules && !rules.xyz) engineGaps.push('输入不足：未配置 xyz');
    if (kind === 'sup' && rules && !rules.kraljic) engineGaps.push('输入不足：未配置 sup 的 kraljic 因素（供应商象限以支出与风险因素为准）');
    if (rules && !rules.risk) engineGaps.push('输入不足：未配置 risk 规则，等级不给');
    if (!win.ok) engineGaps.push('输入不足：' + win.why);
    if (!src.snapshots) engineGaps.push('预先生成快照：未提供 snapshots，历史版本与先算后取结果不可用（缺快照不报正常）');
    if (src.complete === false) engineGaps.push('界面所需：适用群体不完整（complete=false），列表可能被截断，不据此排位次');
    engineGaps.push('界面所需：等级/颜色/排序/筛选由 B 只做统计与筛选，不二次评分');

    return { rows: rows, gaps: gaps.concat(engineGaps),
      meta: { engine: ENGINE.id + '@' + ENGINE.version, kind: kind, asOf: src.asOf || '', rulesVersion: (rules && rules.version) || '',
        group: group.explicit ? group.ids : null, period: (rules && rules.period) || '', boundaries: ENGINE.boundaries,
        abcRule: abc.rule, xyzRule: xyz.rule, windowRule: win.why } };
  }

  var API = { build: build, bucketize: bucketize, windowCheck: windowCheck,
    _internals: { radarOf: radarOf, abcOf: abcOf, xyzOf: xyzOf, kraljicOf: kraljicOf, riskOf: riskOf, metricRange: metricRange, ENGINE: ENGINE } };
  global.Profile30Calc = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
