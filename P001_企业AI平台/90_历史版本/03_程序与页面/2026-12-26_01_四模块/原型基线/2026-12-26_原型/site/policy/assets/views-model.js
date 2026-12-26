/* ============================================================================
 * 任务 30B · 业务画像：分类分布（双矩阵）与两阶段评定（行驱动）
 *
 * 视觉与结构沿用负责人定稿 v0.32（assets/sku-matrix.css）；数据只来自
 * assets/profile30-source.js（A）返回的**当前已核准行集**与 assets/profile30-calc.js（C）的字段，
 * 不再读取演示数据（MOCK / MODELS）：缺依据处显示缺口，不用固定结论兜底。
 *
 * 对外（仅画像页消费）：MVIEW.matrix(kind, rows, filter, scope) · MVIEW.stageSection(kind, row)
 * ==========================================================================*/
(function (global) {
  'use strict';
  var U = global.U;

  var QUAD_META = {
    '战略型': { cls: 'q-strategic', rule: '高价值影响 + 高供应风险', strat: '战略合作、长期协议、联合开发与产能预留' },
    '杠杆型': { cls: 'q-leverage', rule: '高价值影响 + 低供应风险', strat: '集中采购、竞价与规模化降本' },
    '瓶颈型': { cls: 'q-bottleneck', rule: '低价值影响 + 高供应风险', strat: '保供优先、开发替代源、设置安全库存' },
    '常规型': { cls: 'q-routine', rule: '低价值影响 + 低供应风险', strat: '简化流程、目录化采购、自动补货' }
  };
  /* 供应商的四象限按定稿口径（采购金额 / 履约风险） */
  var QUAD_META_SUP = {
    '战略型': { cls: 'q-strategic', rule: '高采购金额 + 高供应/履约风险', strat: '战略合作、长期协议、联合保供' },
    '杠杆型': { cls: 'q-leverage', rule: '高采购金额 + 低供应/履约风险', strat: '集中采购、竞价降本、份额动态调整' },
    '瓶颈型': { cls: 'q-bottleneck', rule: '低采购金额 + 高供应/履约风险', strat: '保供优先、开发二供、安全库存' },
    '常规型': { cls: 'q-routine', rule: '低采购金额 + 低供应/履约风险', strat: '简化流程、目录化采购、自动补货' }
  };
  var QUADS = ['战略型', '杠杆型', '瓶颈型', '常规型'];

  function esc(x) { return U.esc(x); }
  function pct(n, total) { return total ? (Math.round(n / total * 1000) / 10).toFixed(1) + '%' : '0%'; }
  function heat(n, max) {
    if (!n) return '0';
    return String(Math.max(.16, Math.min(1, n / (max || 1))));
  }
  function codeOf(row) { return String((row && (row.id || row.code)) || ''); }

  /* ---------- 统计：只统计**当前已核准行集**；不随前端筛选重算等级 ---------- */
  function tally(kind, rows) {
    var t = { nine: {}, abc: {}, quad: {}, total: rows.length, tagged: 0, high: 0 };
    ['A', 'B', 'C'].forEach(function (a) { t.abc[a] = 0; ['X', 'Y', 'Z'].forEach(function (x) { t.nine[a + x] = 0; }); });
    QUADS.forEach(function (q) { t.quad[q] = 0; });
    rows.forEach(function (r) {
      var a = r && r.abc, x = r && r.xyz, q = r && r.quad;
      if (kind === 'sup') {
        if (a && t.abc[a] !== undefined) { t.abc[a]++; t.tagged++; }
      } else if (a && x && t.nine[a + x] !== undefined) {
        t.nine[a + x]++; t.tagged++;
      }
      if (q && t.quad[q] !== undefined) t.quad[q]++;
      if (r && r.riskLevel === 'high') t.high++;
    });
    return t;
  }
  function scopeLine(scope) {
    if (!scope) return '';
    var parts = ['统计范围：当前已核准运行（' + esc(scope.count) + ' 个对象'];
    if (scope.spaces) parts.push('工作空间 ' + esc(scope.spaces));
    if (scope.asOf) parts.push('截至 ' + esc(scope.asOf));
    if (scope.complete === false) parts.push('群体不完整');
    return parts.join(' · ') + '）';
  }

  /* ---------- 分类分布卡（双矩阵） ---------- */
  function matrix(kind, rows, filter, scope) {
    kind = kind || 'sku';
    filter = filter || {};
    rows = rows || [];
    var d = tally(kind, rows);
    var isSup = kind === 'sup';
    var meta = isSup ? QUAD_META_SUP : QUAD_META;
    var total = d.total;
    var untagged = total - d.tagged;
    var focus = (d.quad['战略型'] || 0) + (d.quad['瓶颈型'] || 0);
    var hasSel = !!(filter.nine || filter.quad || filter.abc);
    /* 「清除」在任一筛选生效时都可用（组合筛选的重置入口），但不改变矩阵选中态的高亮/淡化 */
    var hasClear = hasSel || !!(filter.kw || filter.risk || filter.high || filter.source || filter.type || filter.cat || filter.line);
    var maxN = 1, maxQ = 1;
    ['A', 'B', 'C'].forEach(function (a) {
      if (isSup) { if (d.abc[a] > maxN) maxN = d.abc[a]; }
      else ['X', 'Y', 'Z'].forEach(function (x) { if (d.nine[a + x] > maxN) maxN = d.nine[a + x]; });
    });
    QUADS.forEach(function (q) { if (d.quad[q] > maxQ) maxQ = d.quad[q]; });

    var h = '<div class="mx-card' + (hasSel ? ' mx-has-sel' : '') + '" id="mxCard">' +
      '<div class="mx-head">' +
        '<div class="mx-title">分类分布 <span class="mx-stage">' + (isSup ? 'ABC → 卡拉杰克' : 'ABC+XYZ → 卡拉杰克') + '</span>' +
          '<i class="mx-info-btn" data-mxinfo="1" title="查看判据与策略">i</i></div>' +
        '<div class="mx-summary">' +
          '共 <b>' + total + '</b> ' + (isSup ? '家供应商' : (kind === 'mat' ? '项材料' : '个对象')) + '<span class="sep">·</span>' +
          '<span class="hot">战略+瓶颈 ' + focus + '</span> <span class="muted">（' + (kind === 'mat' ? '重点保供/替代' : '重点保供/控险') + '）</span>' +
          '<span class="sep">·</span>' +
          (isSup ? '高风险/关注 <b class="hot">' + d.high + '</b>'
                 : '标签覆盖 <b>' + d.tagged + '/' + total + '</b>') +
          (untagged > 0 ? ' <span class="muted">（未' + (isSup ? '分层' : '打标') + ' ' + untagged + '）</span>' : '') +
        '</div>' +
        '<div class="mx-spacer"></div>' +
        '<div class="mx-chips" id="mxChips">' +
          (filter.nine ? '<span class="mx-chip" data-clr="nine">九宫格 ' + esc(filter.nine) + ' <span class="x">✕</span></span>' : '') +
          (filter.quad ? '<span class="mx-chip" data-clr="quad">' + esc(filter.quad) + ' <span class="x">✕</span></span>' : '') +
          (filter.abc ? '<span class="mx-chip" data-clr="abc">' + esc(filter.abc) + ' 类 <span class="x">✕</span></span>' : '') +
          (hasClear ? '<span class="mx-clear-all" data-clr="all">清除</span>' : '') +
        '</div>' +
      '</div>';

    h += '<div class="mx-body' + (isSup ? ' mx-body-sup' : '') + '">';
    if (isSup) {
      h += '<div class="mx-abc-wrap"><div class="mx-abc-hint">ABC = 按采购金额 / 支出分层</div><div class="mx-abc-row">';
      ['A', 'B', 'C'].forEach(function (a) {
        var n = d.abc[a] || 0, on = filter.abc === a, hv = n ? String(Math.max(.18, Math.min(1, n / maxN))) : '0';
        h += '<div class="mx-abc-cell' + (on ? ' on' : '') + (n ? ' hz' : ' zero') + (parseFloat(hv) > 0.62 ? ' dark' : '') +
          '" data-abc="' + a + '" style="--h:' + hv + '"' +
          ' data-tip="ABC 分层 · ' + a + ' 类|分类判据：按采购金额（24 个月）降序累计分层|当前数量：' + n + ' 家">' +
          '<span class="tick">✓</span><span class="al">' + a + ' 类</span><span class="n">' + n + '</span><span class="p">' + pct(n, total) + '</span></div>';
      });
      h += '</div></div>';
    } else {
      h += '<div class="mx-nine-wrap"><div class="mx-nine-grid">';
      h += '<div class="mx-corner"><i>ABC</i><i>\\</i><i>XYZ</i></div>';
      ['X', 'Y', 'Z'].forEach(function (x) { h += '<div class="mx-collab">' + x + '</div>'; });
      ['A', 'B', 'C'].forEach(function (a) {
        h += '<div class="mx-rowlab">' + a + '</div>';
        ['X', 'Y', 'Z'].forEach(function (x) {
          var key = a + x, n = d.nine[key] || 0, on = filter.nine === key, hv = heat(n, maxN);
          h += '<div class="mx-cell' + (on ? ' on' : '') + (n ? ' hz' : ' zero') + (parseFloat(hv) > 0.62 ? ' dark' : '') +
            '" data-nine="' + key + '" style="--h:' + hv + '"' +
            ' data-tip="九宫格 ' + key + '|分类判据：ABC ' + a + ' 类（价值贡献）× XYZ ' + x + ' 类（需求稳定性）|当前数量：' + n + ' 个">' +
            '<span class="tick">✓</span><span class="n">' + n + '</span><span class="p">' + pct(n, total) + '</span></div>';
        });
      });
      h += '</div></div>';
    }
    h += '<div class="mx-link"><span class="arrow">→</span><span class="txt">映射</span></div>';
    h += '<div class="mx-quad-wrap">' +
      '<div class="mx-quad-label"><span>纵轴：' + (isSup ? '供应/履约风险' : '供应风险') + ' ↑</span><span>横轴：' + (isSup ? '采购金额/价值影响' : '价值影响') + ' →</span></div>' +
      '<div class="mx-quad-body"><div class="mx-quad-inner"><div class="mx-quad-grid">';
    [['瓶颈型', '战略型'], ['常规型', '杠杆型']].forEach(function (rowq) {
      rowq.forEach(function (q) {
        var m = meta[q], n = d.quad[q] || 0, on = filter.quad === q;
        h += '<div class="mx-qcell ' + m.cls + (on ? ' on' : '') + '" data-quad="' + q + '"' +
          ' data-tip="' + q + '|判据：' + m.rule + '|策略：' + m.strat + '|当前数量：' + n + (isSup ? ' 家' : ' 个') + '">' +
          '<span class="tick">✓</span><span class="ql">' + q + '</span><span class="n">' + n + '</span><span class="p">' + pct(n, total) + '</span></div>';
      });
    });
    h += '</div></div></div></div></div>';

    h += '<div class="mx-legend">' +
      '<span class="lg">深浅=数量/权重</span>' +
      '<span class="lg"><i class="sw s1"></i><i class="sw s2"></i><i class="sw s3"></i><i class="sw s4"></i></span>' +
      '<span class="lg"><i class="sw sz"></i>0 或未' + (isSup ? '分层' : '分类') + '</span>' +
      '<span class="lg">悬停看判据与策略</span>' +
      '<span class="lg">点击筛选，与清单同源同口径</span>' +
      '<span class="lg">' + scopeLine(scope) + '</span>' +
      '</div>';
    h += '</div>';
    return h;
  }

  /* ---------- 两阶段评定（抽屉首屏；结论只来自已核准字段） ---------- */
  function factText(row, key) {
    var f = row && row.facts ? row.facts[key] : null;
    if (!f) return null;
    if (f.value === null || f.value === undefined) return null;
    return { text: String(f.value) + (f.unit ? ' ' + f.unit : ''), period: f.period || '', version: f.version || '', refs: f.refs || [], reason: f.reason || '' };
  }
  function stageSection(kind, row) {
    var isSup = kind === 'sup';
    var abc = row && row.abc, xyz = row && row.xyz, quad = row && row.quad;
    var vs = row && row.valueScore, rs = row && row.riskScore;
    var m = (isSup ? QUAD_META_SUP : QUAD_META)[quad] || null;
    var radarOk = !!(row && row.radar && row.radar.length);
    var rows = [];
    rows.push(['① 第一阶段 ' + (isSup ? 'ABC' : 'ABC+XYZ') + ' 分类',
      (abc ? abc + ' 类' : '未分层') + (isSup ? '' : (' / ' + (xyz ? xyz + ' 类' : 'XL 未分层'))),
      isSup ? '按采购金额（24 个月）降序累计分层' : 'ABC = 价值贡献；XYZ = 需求稳定性',
      abc ? '已核准分类字段' : '依据不足：未提供分类输入或未配置分界']);
    rows.push(['② 第一层标签与依据',
      abc ? (abc + (isSup ? '' : xyz)) : '—',
      '标签与快照独立：本层只陈述标签本身，不用快照反推标签',
      abc ? '标签版本随行集（abc/xyz 字段）' : '依据不足：缺分类字段']);
    var vtxt = (vs === null || vs === undefined) ? '依据不足' : String(vs);
    var rtxt = (rs === null || rs === undefined) ? '依据不足' : String(rs);
    rows.push(['③ 卡拉杰克评分（利润影响 / 供应风险）', '价值 ' + vtxt + ' │ 风险 ' + rtxt,
      '评分由已核准规则与输入计算；规则未确认时不做后端/前端补算', (vs === null || rs === null) ? '依据不足：缺评分规则或输入' : '已核准评分字段']);
    rows.push(['④ 四象限结论', quad || '—', m ? m.rule : '未配置象限判定规则', m ? ('策略方向：' + m.strat) : '依据不足：未配置象限判定']);
    rows.push(['⑤ AI 综合解读', '未接入大模型（规则式陈述）', '仅复述上述已核准结论，不生成新事实', radarOk ? '雷达维度与评分规则可追溯' : '依据不足：无评分维度']);

    var tbl = U.table({
      head: ['阶段', '结论', '判据 / 口径', '依据'], rows: rows, cls: 'compact',
      note: '两阶段模型：第一阶段分层 → 第二阶段定位；<b>标签计算群体不随前端筛选重算</b>，缺失处如实标缺口'
    });
    var evBtns = '<span class="ev-btn" data-p30ev="abc">分类依据</span>' +
      (radarOk ? ' <span class="ev-btn" data-p30rule="1">评分规则与指标</span>' : '') +
      '<span class="ev-btn" data-p30ev="kraljic">象限依据</span>';
    return '<div class="ev-sec" style="border-left-color:var(--brand)">' +
      '<div class="k">价值分类与采购组合定位（两阶段模型） ' + evBtns + '</div>' +
      '<div class="v">' + tbl + '</div></div>';
  }

  global.MVIEW = { matrix: matrix, stageSection: stageSection, QUAD_META: QUAD_META, QUAD_ORDER: QUADS };
})(window);
