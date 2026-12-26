/* ============================================================================
 * 任务 30B · 业务画像（SKU / 材料 / 供应商）
 *
 * 视觉、布局、交互与详情结构沿用负责人定稿 v0.32（index_v0.2.html#profile + sku-matrix.css）；
 * 只替换取数与必要行为：数据来自 assets/profile30-source.js（A 取数，内部复用任务 29 的来源校验）
 * 与 assets/profile30-calc.js（C 纯计算），不再读取演示数据（MOCK / MODELS）。
 *
 * 口径（01-共同接口）：
 *   await Profile30Source.load(kind) → {status, asOf, complete, rows, gaps}
 *   status = ready | partial | unconfigured | empty | unavailable（无配置 / 无记录 / 失败互不相同，均不显示旧值）
 *   row = {kind, space, entityType, id, label, attrs, metrics, abc, xyz, quad, valueScore, riskScore,
 *          riskLevel, riskReasons, radar, facts, evidence, gaps}
 * 缺失处一律显示缺口或空态，不用固定结论、零分或演示值兜底。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var U = global.U;
  var QUAD_ORDER = ['战略型', '杠杆型', '瓶颈型', '常规型'];
  var RISK_TEXT = { high: '高', mid: '中', low: '低' };
  var RISK_ORDER = { high: 0, mid: 1, low: 2 };

  function esc(x) { return U.esc(x); }
  function t(x) { return x === null || x === undefined ? '' : String(x); }
  function has(x) { return x !== null && x !== undefined && x !== ''; }
  function num(x) { return has(x) ? U.num(x) : '—'; }
  function rowId(r) { return t(r && (r.id || r.code)); }
  function fact(r, key) { return (r && r.facts && r.facts[key]) || null; }
  function factVal(r, key) { var f = fact(r, key); return f ? f.value : null; }
  function factUnit(r, key) { var f = fact(r, key); return f && f.unit ? ' ' + f.unit : ''; }
  function attrs(r) { return (r && r.attrs) || {}; }
  function riskOrd(r) { var v = RISK_ORDER[r && r.riskLevel]; return v === undefined ? 9 : v; }
  function quadCls(q) {
    return q === '战略型' ? 'k-strategic' : (q === '瓶颈型' ? 'k-bottleneck' : (q === '杠杆型' ? 'k-leverage' : 'k-routine'));
  }
  function refsText(refs) {
    if (!refs) return '';
    if (typeof refs === 'string') return refs;
    var arr = Array.isArray(refs) ? refs : [refs];
    return arr.map(function (x) {
      if (typeof x === 'string') return x;
      if (!x) return '';
      var bits = [];
      if (x.requestId) bits.push('请求号 ' + x.requestId);
      if (x.sourceId || x.objectId) bits.push('来源 ' + (x.sourceId || x.objectId));
      if (x.version) bits.push('版本 ' + x.version);
      if (x.period) bits.push('期间 ' + x.period);
      if (x.note) bits.push(x.note);
      return bits.length ? bits.join(' · ') : JSON.stringify(x);
    }).filter(Boolean).join('；');
  }

  /* ==================== 取数状态（按 kind 隔离；异步不串数据） ==================== */
  function blank(kind) {
    return { kind: kind, loaded: false, loading: false, status: 'idle', asOf: '',
      complete: null, rows: [], gaps: [], error: '', spaces: '', token: 0 };
  }
  var ST = { sku: blank('sku'), mat: blank('mat'), sup: blank('sup') };

  function load(kind, force) {
    var S = ST[kind];
    var P = global.Profile30Source;
    if (!P || typeof P.load !== 'function') {
      S.status = 'unavailable'; S.error = 'Profile30Source 未就绪（取数模块未加载）';
      S.rows = []; S.gaps = []; S.loaded = true; S.loading = false;
      return Promise.resolve(S);
    }
    if (S.loaded && !force) return Promise.resolve(S);
    S.loading = true; S.rows = []; S.gaps = []; S.error = '';   /* 重新载入先清空：失败不沿用旧值 */
    var my = ++S.token;
    return Promise.resolve().then(function () { return P.load(kind); }).then(function (res) {
      if (my !== S.token) return S;                              /* 期间又发起加载：丢弃过期结果 */
      res = res || {};
      S.status = t(res.status) || 'unavailable';
      S.asOf = t(res.asOf);
      S.complete = (res.complete === undefined ? null : !!res.complete);
      S.rows = Array.isArray(res.rows) ? res.rows : [];
      S.gaps = Array.isArray(res.gaps) ? res.gaps : [];
      S.error = t(res.error);
      S.spaces = S.rows.map(function (r) { return t(r && r.space); })
        .filter(function (v, i, a) { return v && a.indexOf(v) === i; }).join('/');
      S.loaded = true; S.loading = false;
      return S;
    }).catch(function (e) {
      if (my !== S.token) return S;
      S.status = 'unavailable'; S.error = t(e && e.message || e);
      S.rows = []; S.gaps = []; S.loaded = true; S.loading = false;
      return S;
    });
  }
  function ensure(kind) {
    var S = ST[kind];
    if (S.loaded || S.loading) return;
    load(kind).then(function () { try { U.paintView(); } catch (e) { } });
  }
  function withData(kind) { var s = ST[kind].status; return s === 'ready' || s === 'partial'; }
  function statusNote(kind) {
    var S = ST[kind];
    if (!S.loaded || S.loading) return '正在读取画像取数…';
    var m = {
      unconfigured: '未声明可信工作空间：不采纳任何运行（配置 assets/p29-bindings.json 的 workspaces 后才展示）',
      empty: '有配置但没有可采用的画像记录：暂无可展示的画像',
      unavailable: '画像取数不可用：' + (S.error || '服务未响应'),
      partial: '群体不完整（complete=false）：只展示当前已核准的运行'
    };
    var txt = m[S.status] || '';
    if (withData(kind) && !S.rows.length) txt = '没有可采用的画像记录（空集）';
    if (withData(kind) && S.asOf) txt = txt ? (txt + '｜截至 ' + S.asOf) : ('截至 ' + S.asOf);
    return txt;
  }

  /* ==================== 筛选 / 排序（与矩阵、清单、导出同源） ==================== */
  var FIL = {
    sku: { kw: '', line: '', kraljic: '', sort: 'annual', nine: '', quad: '', abc: '', risk: '', hidden: {} },
    mat: { kw: '', cat: '', kraljic: '', source: '', sort: 'gap', nine: '', quad: '', abc: '', risk: '',
      page: 1, pageSize: 20, hidden: {} },
    sup: { kw: '', type: '', risk: '', high: '', sort: 'amount', nine: '', quad: '', abc: '',
      page: 1, pageSize: 20, hidden: {} }
  };
  function passModel(r, f) {
    if (f.nine && (t(r.abc) + t(r.xyz)) !== f.nine) return false;
    if (f.quad && t(r.quad) !== f.quad) return false;
    if (f.abc && t(r.abc) !== f.abc) return false;
    return true;
  }
  function filtered(kind) {
    var f = FIL[kind], S = ST[kind];
    var rows = (S.rows || []).slice();
    if (!withData(kind)) return [];
    if (f.kw) {
      var kw = f.kw.toLowerCase();
      rows = rows.filter(function (r) {
        var a = attrs(r);
        return (rowId(r) + t(r.label) + t(a.line) + t(a.series) + t(a.cat) + t(a.type) + t(a.region)).toLowerCase().indexOf(kw) >= 0;
      });
    }
    if (kind === 'sku') {
      if (f.line) rows = rows.filter(function (r) { return t(attrs(r).line) === f.line; });
    }
    if (kind === 'mat') {
      if (f.cat) rows = rows.filter(function (r) { return t(attrs(r).cat) === f.cat; });
      if (f.source) {
        rows = rows.filter(function (r) {
          var ids = factVal(r, 'supplierIds');
          var single = Array.isArray(ids) ? ids.length === 1 : (fact(r, 'singleSource') ? true : null);
          return single === null ? false : (f.source === 'single' ? single : !single);
        });
      }
    }
    if (kind === 'sup') {
      if (f.type) rows = rows.filter(function (r) { return t(attrs(r).type) === f.type; });
      if (f.risk) rows = rows.filter(function (r) { return RISK_TEXT[r.riskLevel] === f.risk; });
    }
    if (kind === 'sku' || kind === 'mat') {
      if (f.kraljic) rows = rows.filter(function (r) { return t(r.quad).indexOf(f.kraljic) === 0 && r.quad; });
    }
    if (kind === 'sku' && f.risk === 'high') rows = rows.filter(function (r) { return r.riskLevel === 'high'; });
    if (kind === 'sup' && f.high === 'high') rows = rows.filter(function (r) { return r.riskLevel === 'high'; });
    rows = rows.filter(function (r) { return passModel(r, f); });
    rows.sort(function (a, b) {
      if (kind === 'sku') {
        if (f.sort === 'risk') { var d0 = riskOrd(a) - riskOrd(b); return d0 !== 0 ? d0 : (factVal(b, 'annual') || 0) - (factVal(a, 'annual') || 0); }
        if (f.sort === 'line') return t(attrs(a).line) < t(attrs(b).line) ? -1 : 1;
        return (factVal(b, 'annual') || 0) - (factVal(a, 'annual') || 0);
      }
      if (kind === 'mat') {
        if (f.sort === 'risk') { var d1 = riskOrd(a) - riskOrd(b); return d1 !== 0 ? d1 : (factVal(b, 'gap8w') || 0) - (factVal(a, 'gap8w') || 0); }
        if (f.sort === 'lt') return (factVal(b, 'ltDays') || 0) - (factVal(a, 'ltDays') || 0);
        if (f.sort === 'value') return (factVal(b, 'available') || 0) - (factVal(a, 'available') || 0);
        return (factVal(b, 'gap8w') || 0) - (factVal(a, 'gap8w') || 0);
      }
      if (f.sort === 'risk') { var d2 = riskOrd(a) - riskOrd(b); return d2 !== 0 ? d2 : (factVal(b, 'amount24m') || 0) - (factVal(a, 'amount24m') || 0); }
      return (factVal(b, 'amount24m') || 0) - (factVal(a, 'amount24m') || 0);
    });
    return rows;
  }
  function highCount(kind) {
    return (ST[kind].rows || []).filter(function (r) { return r.riskLevel === 'high'; }).length;
  }

  /* ==================== 列定义（保留定稿列；取值改由已核准字段） ==================== */
  function badge(cls, txt, sub) {
    return '<span class="badge ' + cls + '">' + esc(txt || '—') + (sub ? ' <span class="sub">' + esc(sub) + '</span>' : '') + '</span>';
  }
  function idCell(r) {
    var a = attrs(r);
    return '<div class="cell-main"><span class="m1">' + (r.riskLevel === 'high' ? '<i class="risk-flag">' + (kindOfRiskFlag(a) || '高风险') + '</i>' : '') +
      esc(rowId(r)) + '</span><span class="m2">' + esc(t(r.label)) + '</span></div>';
  }
  function kindOfRiskFlag(a) { return a && a.oem ? '缺料高' : ''; }
  function vrCell(r) {
    var vs = r.valueScore, rs = r.riskScore;
    if (!has(vs) || !has(rs)) return '<span style="color:var(--ink-3);font-size:11.5px">依据不足</span>';
    var cls = rs >= 80 ? 'bad' : (rs > 70 ? 'warn' : '');
    return '<span class="vr"><span class="v">' + esc(vs) + '</span><span class="divider">│</span><span class="r ' + cls + '">' + esc(rs) + '</span></span>';
  }
  function nineCell(r) {
    var k = (has(r.abc) || has(r.xyz)) ? (t(r.abc) || '?') + (t(r.xyz) || '?') : '—';
    var sub = k.length === 2 ? (k[0] + '×' + k[1]) : '—';
    return badge('nine', k, sub);
  }
  function kraljicCell(r) { return '<span class="badge kraljic ' + quadCls(r.quad) + '">' + esc(t(r.quad) || '—') + '</span>'; }
  function srcCell(r) {
    var ids = factVal(r, 'supplierIds');
    if (!Array.isArray(ids) || !ids.length) return '<span class="src-badge muted">依据不足</span>';
    return '<span class="src-badge ' + (ids.length === 1 ? 'single' : 'multi') + '">' + esc((ids.length === 1 ? '单源 ' : '多源 ') + ids.join('/')) + '</span>';
  }
  function gapCellCell(v, unit, extra) {
    if (!has(v)) return '<span class="gap-empty">—</span>';
    var n = Number(v);
    var cls = extra === 'hot' ? 'hot' : (n > 0 ? 'warm' : '');
    return '<span class="gap-main ' + cls + '">' + esc(v) + esc(unit || '') + '</span>' + (extra && extra !== 'hot' ? '<span class="gap-near mild">' + esc(extra) + '</span>' : '');
  }
  var COLS = {
    sku: [
      { key: 'name', label: 'SKU / 名称', fixed: true, html: idCell, text: function (r) { return rowId(r) + ' ' + t(r.label); } },
      { key: 'line', label: '产品线', html: function (r) { return esc(t(attrs(r).line) || '—'); }, text: function (r) { return t(attrs(r).line); } },
      { key: 'stage', label: '阶段 / 生命周期', html: function (r) { var a = attrs(r); return '<div class="cell-main"><span class="m1" style="font-weight:500;font-size:12px">' + esc(t(a.stage) || '—') + '</span><span class="m2">' + esc(t(a.lifecycle) || '—') + '</span></div>'; }, text: function (r) { var a = attrs(r); return t(a.stage) + ' / ' + t(a.lifecycle); } },
      { key: 'nine', label: '九宫格', html: nineCell, text: function (r) { return (has(r.abc) || has(r.xyz)) ? t(r.abc) + t(r.xyz) : ''; } },
      { key: 'kraljic', label: '卡拉杰克', html: kraljicCell, text: function (r) { return t(r.quad); } },
      { key: 'vr', label: '价值 / 风险', html: vrCell, text: function (r) { return has(r.valueScore) ? r.valueScore + ' / ' + r.riskScore : ''; } },
      { key: 'oem', label: '代工厂', html: function (r) { var o = t(attrs(r).oem); return '<span class="cap-tag' + (o ? ' warn' : '') + '">' + (o ? '单代工 ' : '') + esc(o || '—') + '</span>'; }, text: function (r) { return t(attrs(r).oem); } },
      { key: 'annual', label: '年需求(台)', cls: 'r', html: function (r) { return num(factVal(r, 'annual')); }, text: function (r) { return has(factVal(r, 'annual')) ? t(factVal(r, 'annual')) : ''; } },
      { key: 'bom', label: 'BOM 结构 <i class="th-tag">画像</i>', html: function (r) {
        var v = factVal(r, 'bomVersion');
        var key = factVal(r, 'keyCount'), single = factVal(r, 'singleCount'), longL = factVal(r, 'longLeadCount');
        if (!has(v) && !has(key)) return '<span class="bom-ver">—</span><span class="struct-tag muted">依据不足</span>';
        var bad = (Number(single) || 0) >= 4 || (Number(longL) || 0) >= 6;
        return '<span class="bom-ver">' + esc(has(v) ? v : '—') + '</span><span class="struct-tag' + (bad ? ' warn' : '') + '">关键料 ' +
          esc(has(key) ? key : '—') + ' · 单源 ' + esc(has(single) ? single : '—') + '/长交期 ' + esc(has(longL) ? longL : '—') + '</span>';
      }, text: function (r) { return [t(factVal(r, 'bomVersion')), '关键料 ' + t(factVal(r, 'keyCount')), '单源 ' + t(factVal(r, 'singleCount')), '长交期 ' + t(factVal(r, 'longLeadCount'))].join(' · '); } },
      { key: 'gap', label: '关键料缺口 <i class="th-tag snap">M+6快照</i><i class="info-i" data-tip-no-click="1" data-tip="动态快照 · 非静态画像属性|缺口项数来自当前已核准运行；近端缺口为窗口前段项数|判定阈值与窗口随运行版本保留，不在前端重算">i</i>', html: function (r) {
        var g = factVal(r, 'gapCount'), near = factVal(r, 'nearCount');
        if (!has(g)) return '<span class="gap-empty">—</span>';
        if (Number(g) === 0) return '<span class="gap-empty">—</span>';
        return '<span class="gap-main ' + (r.riskLevel === 'high' ? 'hot' : 'warm') + '">' + esc(g) + ' 项</span>' +
          (has(near) && Number(near) > 0 ? '<span class="gap-near">近端 ' + esc(near) + '</span>' : '');
      }, text: function (r) { return t(factVal(r, 'gapCount')); } }
    ],
    mat: [
      { key: 'name', label: '料号 / 名称', fixed: true, html: idCell, text: function (r) { return rowId(r) + ' ' + t(r.label); } },
      { key: 'cat', label: '类别', html: function (r) { return esc(t(attrs(r).cat) || '—'); }, text: function (r) { return t(attrs(r).cat); } },
      { key: 'nine', label: '九宫格', html: nineCell, text: function (r) { return has(r.abc) ? t(r.abc) + t(r.xyz) : ''; } },
      { key: 'kraljic', label: '卡拉杰克', html: kraljicCell, text: function (r) { return t(r.quad); } },
      { key: 'vr', label: '价值 / 风险', html: function (r) {
        if (!has(r.valueScore) || !has(r.riskScore)) return '<span style="color:var(--ink-3);font-size:11.5px">依据不足</span>';
        var cls = r.riskScore >= 80 ? 'bad' : (r.riskScore > 70 ? 'warn' : '');
        return '<span class="vr"><span class="v">价值 ' + esc(r.valueScore) + '</span><span class="divider">│</span><span class="r ' + cls + '">风险 ' + esc(r.riskScore) + '</span></span>';
      }, text: function (r) { return has(r.valueScore) ? r.valueScore + ' / ' + r.riskScore : ''; } },
      { key: 'src', label: '来源结构 <i class="th-tag">画像</i>', html: srcCell, text: function (r) { var ids = factVal(r, 'supplierIds'); return Array.isArray(ids) ? ((ids.length === 1 ? '单源 ' : '多源 ') + ids.join('/')) : ''; } },
      { key: 'lt', label: 'LT(天)', cls: 'r', html: function (r) { var v = factVal(r, 'ltDays'); if (!has(v)) return '—'; return Number(v) > 90 ? '<span class="lt-warn">' + esc(v) + '</span>' : esc(v); }, text: function (r) { return t(factVal(r, 'ltDays')); } },
      { key: 'sub', label: '替代可用性 <i class="th-tag">画像</i>', html: function (r) {
        var v = factVal(r, 'substitution');
        if (!has(v)) return '<span class="sub-badge muted">依据不足</span>';
        var cls = String(v).indexOf('无') >= 0 ? 'bad' : (String(v).indexOf('部分') >= 0 ? 'warn' : 'ok');
        return '<span class="sub-badge ' + cls + '">' + esc(v) + '</span>';
      }, text: function (r) { return t(factVal(r, 'substitution')); } },
      { key: 'avail', label: '可用', cls: 'r', html: function (r) { return num(factVal(r, 'available')); }, text: function (r) { return t(factVal(r, 'available')); } },
      { key: 'gap', label: '8周缺口 <i class="th-tag snap">8周快照</i><i class="info-i" data-tip-no-click="1" data-tip="动态快照 · 非静态画像属性|缺口与可用来自当前已核准运行；判定阈值随运行版本保留|不在前端重算风险等级">i</i>', html: function (r) {
        var g = factVal(r, 'gap8w'), av = factVal(r, 'available');
        if (!has(g) || Number(g) === 0) return '<span class="gap-empty">—</span>';
        var hot = has(av) && Number(g) > Number(av);
        return gapCellCell(g, factUnit(r, 'gap8w'), hot ? 'hot' : '可覆盖');
      }, text: function (r) { return t(factVal(r, 'gap8w')); } },
      { key: 'judge', label: '库存判定', html: function (r) {
        var v = factVal(r, 'stockVerdict');
        if (!has(v)) return '<span class="judge-badge muted">依据不足</span>';
        var cls = String(v).indexOf('短缺') >= 0 ? 'bad' : (String(v).indexOf('预') >= 0 ? 'warn' : (String(v).indexOf('呆滞') >= 0 ? 'warn' : 'ok'));
        return '<span class="judge-badge ' + cls + '">' + esc(v) + '</span>';
      }, text: function (r) { return t(factVal(r, 'stockVerdict')); } }
    ],
    sup: [
      { key: 'name', label: '供应商 / 名称', fixed: true, html: idCell, text: function (r) { return rowId(r) + ' ' + t(r.label); } },
      { key: 'type', label: '类型', html: function (r) { return esc(t(attrs(r).type) || '—'); }, text: function (r) { return t(attrs(r).type); } },
      { key: 'region', label: '地区', html: function (r) { return esc(t(attrs(r).region) || '—'); }, text: function (r) { return t(attrs(r).region); } },
      { key: 'abc', label: 'ABC', html: function (r) { return badge('nine', r.abc || '—'); }, text: function (r) { return t(r.abc); } },
      { key: 'kraljic', label: '卡拉杰克', html: kraljicCell, text: function (r) { return t(r.quad); } },
      { key: 'vr', label: '价值 / 风险', html: vrCell, text: function (r) { return has(r.valueScore) ? r.valueScore + ' / ' + r.riskScore : ''; } },
      { key: 'scope', label: '供应范围', html: function (r) {
        var a = attrs(r), mc = factVal(r, 'materialCount');
        var txt = has(a.scope) ? a.scope : (has(mc) ? '材料 ' + mc + ' 项' : '');
        return txt ? '<span class="scope-badge">' + esc(txt) + '</span>' : '<span class="scope-badge muted">依据不足</span>';
      }, text: function (r) { var a = attrs(r), mc = factVal(r, 'materialCount'); return has(a.scope) ? t(a.scope) : (has(mc) ? '材料 ' + mc + ' 项' : ''); } },
      { key: 'amount', label: '采购金额(24M) <i class="th-tag snap">24M快照</i><i class="info-i" data-tip-no-click="1" data-tip="履约与经营快照 · 非静态画像属性|统计窗口与币种随运行版本保留（24 个月口径）|金额占比 = 该供应商支出 / 群体总支出|不在前端重算">i</i>', cls: 'r', html: function (r) {
        var v = factVal(r, 'amount24m'), sh = factVal(r, 'sharePct');
        if (!has(v)) return '<span class="muted">依据不足</span>';
        return '<span class="amt">' + esc(U.money(v)) + '</span>' + (has(sh) ? '<div class="cell-sub">占比 ' + esc(sh) + '%' + (Number(sh) > 30 ? ' <i class="conc-flag">高集中</i>' : '') + '</div>' : '');
      }, text: function (r) { var v = factVal(r, 'amount24m'), sh = factVal(r, 'sharePct'); return (has(v) ? v : '') + (has(sh) ? ' (占比 ' + sh + '%)' : ''); } },
      { key: 'onTime', label: '交付及时率', cls: 'r', html: function (r) {
        var v = factVal(r, 'onTimePct');
        if (!has(v)) return '<span class="muted">暂无数据</span>';
        var cls = Number(v) < 90 ? 'bad' : (Number(v) < 95 ? 'warn' : '');
        return '<span class="' + cls + '">' + esc(v) + '%</span>';
      }, text: function (r) { var v = factVal(r, 'onTimePct'); return has(v) ? v + '%' : ''; } },
      { key: 'quality', label: '质量合格率', cls: 'r', html: function (r) {
        var v = factVal(r, 'qualityPct');
        if (!has(v)) return '<span class="muted">暂无数据</span>';
        return '<span class="' + (Number(v) < 95 ? 'warn' : '') + '">' + esc(v) + '%</span>';
      }, text: function (r) { var v = factVal(r, 'qualityPct'); return has(v) ? v + '%' : ''; } },
      { key: 'risk', label: '风险等级', html: function (r) {
        var v = RISK_TEXT[r.riskLevel];
        if (!v) return '<span class="judge-badge muted">—</span>';
        return '<span class="judge-badge ' + (v === '高' ? 'bad' : (v === '中' ? 'warn' : 'ok')) + '">' + esc(v) + '</span>';
      }, text: function (r) { return t(RISK_TEXT[r.riskLevel]); } },
      { key: 'gap', label: '能力缺口', html: function (r) {
        var v = factVal(r, 'capacityGap');
        return has(v) ? '<span class="gap-warn">⚠ ' + esc(v) + '</span>' : '<span class="gap-empty">—</span>';
      }, text: function (r) { return t(factVal(r, 'capacityGap')); } }
    ]
  };
  function colStyle(kind, key) { return (FIL[kind].hidden || {})[key] ? ' style="display:none"' : ''; }
  function visibleCols(kind) { return COLS[kind].filter(function (c) { return !(FIL[kind].hidden || {})[c.key]; }); }

  /* ==================== 清单（保留定稿列与样式） ==================== */
  function barHtml(kind) {
    var f = FIL[kind], S = ST[kind];
    var rows = filtered(kind);
    var hasFilter = !!(f.kw || f.line || f.cat || f.kraljic || f.source || f.type || f.risk || f.nine || f.quad || f.abc || f.high);
    var pill = kind === 'sku'
      ? '<span class="risk-pill' + (f.risk === 'high' ? ' on' : '') + '" id="f-risk" title="当前（动态）：近端缺口>0 ｜ 结构（原因）：单代工·单源·长交期 ｜ 点击只看缺料高风险">⚠ 缺料高风险 ' + highCount(kind) + '</span>'
      : kind === 'mat'
        ? '<span class="risk-pill' + (f.risk === 'high' ? ' on' : '') + '" id="f-risk" title="当前（动态）：8周缺口超可用 ｜ 结构（原因）：单源·长交期·无替代 ｜ 点击只看高风险">⚠ 高风险材料 ' + highCount(kind) + '</span>'
        : '<span class="risk-pill' + (f.high === 'high' ? ' on' : '') + '" id="f-risk" data-kind="sup" title="当前（动态）：交付<90% / 质量<95% / 风险等级高 ｜ 结构（原因）：高集中依赖·瓶颈品类·产能受限 ｜ 点击只看高风险">⚠ 高风险/关注供应商 ' + highCount(kind) + '</span>';
    var sorts = kind === 'sku'
      ? [['annual', '年需求 ↓'], ['risk', '缺料风险 ↓'], ['line', '产品线']]
      : kind === 'mat'
        ? [['gap', '8周缺口 ↓'], ['risk', '供应风险 ↓'], ['lt', 'LT ↓'], ['value', '库存金额 ↓']]
        : [['amount', '采购金额 ↓'], ['risk', '风险等级 ↓']];
    return '<div class="sku-tbl-bar">' +
      '<span class="t">' + (kind === 'sku' ? 'SKU 清单' : (kind === 'mat' ? '材料清单' : '供应商清单')) + '</span>' +
      '<span class="cnt">共 ' + rows.length + ' 条</span>' + pill +
      (hasFilter ? '<span class="fsum">· 已筛选</span>' : '') +
      '<span class="spacer"></span>' +
      '<select class="sortsel" id="f-sort">' + sorts.map(function (s) {
        return '<option value="' + s[0] + '"' + (f.sort === s[0] ? ' selected' : '') + '>' + s[1] + '</option>';
      }).join('') + '</select>' +
      '<span class="tool" id="' + kind + '-colset" title="切换列显隐">⚙ 列设置</span>' +
      '<span class="tool" id="' + kind + '-export" title="按当前筛选与列设置导出全部命中行（CSV）">↓ 导出</span>' +
      '</div>';
  }
  function tableHtml(kind) {
    var f = FIL[kind];
    var all = filtered(kind);
    var pageSize = f.pageSize || 20;
    var totalPages = Math.max(1, Math.ceil(all.length / pageSize));
    if (kind !== 'sku') {
      if (!f.page) f.page = 1;
      if (f.page > totalPages) f.page = totalPages;
      if (f.page < 1) f.page = 1;
    }
    var rows = kind === 'sku' ? all : all.slice((f.page - 1) * pageSize, f.page * pageSize);
    var cols = COLS[kind];
    var h = '<table class="sku-tbl"><thead><tr>' + cols.map(function (c) {
      return '<th' + (c.cls ? ' class="' + c.cls + '"' : '') + ' data-col="' + c.key + '"' + colStyle(kind, c.key) + '>' + c.label + '</th>';
    }).join('') + '<th></th></tr></thead><tbody>';
    if (!rows.length) {
      h += '<tr><td colspan="' + (cols.length + 1) + '" style="text-align:center;color:var(--ink-3);padding:26px">' +
        (withData(kind) ? '无符合当前筛选条件的' + (kind === 'sku' ? ' SKU' : (kind === 'mat' ? '材料' : '供应商')) : '暂无可展示的画像记录') + '</td></tr>';
    }
    rows.forEach(function (r) {
      h += '<tr' + (r.riskLevel === 'high' ? ' class="row-risk"' : '') + ' data-kind="' + kind + '" data-code="' + esc(rowId(r)) +
        '" data-space="' + esc(t(r.space)) + '" data-etype="' + esc(t(r.entityType)) + '"' +
        (r.riskLevel === 'high' && r.riskReasons && r.riskReasons.length ? ' title="' + esc(r.riskReasons.join('；')) + '"' : '') + '>' +
        cols.map(function (c) {
          return '<td' + (c.cls ? ' class="' + c.cls + '"' : '') + ' data-col="' + c.key + '"' + colStyle(kind, c.key) + '>' + c.html(r) + '</td>';
        }).join('') + '<td><span class="row-arrow">→</span></td></tr>';
    });
    h += '</tbody></table>';
    var foot = '共 ' + all.length + ' 条';
    if (kind !== 'sku') {
      foot += ' · 第 ' + f.page + '/' + totalPages + ' 页' +
        '<span class="spacer"></span>' +
        '<select class="sortsel" id="f-pageSize">' + [10, 20, 50].map(function (n) {
          return '<option value="' + n + '"' + (pageSize === n ? ' selected' : '') + '>' + n + ' 条/页</option>';
        }).join('') + '</select>' +
        '<span class="tool" id="' + kind + '-prev"' + (f.page <= 1 ? ' style="opacity:.45;pointer-events:none"' : '') + '>‹ 上一页</span>' +
        '<span class="tool" id="' + kind + '-next"' + (f.page >= totalPages ? ' style="opacity:.45;pointer-events:none"' : '') + '>下一页 ›</span>';
    }
    h += '<div class="sku-tbl-foot">' + foot + ' · <span style="color:var(--ink-3)">点击行查看完整画像与依据</span></div>';
    return h;
  }
  function listHtml(kind) {
    var note = statusNote(kind);
    var S = ST[kind];
    var h = '<div class="sku-tbl-wrap">' + barHtml(kind) + tableHtml(kind) + '</div>';
    if (note) h = '<div class="tbl-cap" data-p30="status">' + esc(note) + '</div>' + h;
    if (withData(kind) && S.gaps.length) {
      h += '<div class="tbl-cap" data-p30="gaps">未采用：' + S.gaps.length + ' 条（' +
        esc(S.gaps.slice(0, 3).map(function (g) {
          var id = g && (g.requestId || g.id || g.entityId || '未标主体');
          var rs = g && (g.reasons || g.gaps || g.reason);
          return id + '：' + (Array.isArray(rs) ? rs.join('、') : t(rs));
        }).join('；')) + (S.gaps.length > 3 ? ' …' : '') + '）</div>';
    }
    return h;
  }

  /* ==================== 导出（与当前筛选及列设置一致；覆盖全部命中页） ==================== */
  function csvCell(v) {
    var s = t(v);
    if (s === '') return '';
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;                 /* 防表格软件把文本当公式 */
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function csv(kind) {
    var cols = visibleCols(kind);
    var rows = filtered(kind);
    var head = cols.map(function (c) {
      return csvCell(String(c.label).replace(/<[^>]*>/g, '').trim());
    }).join(',');
    var body = rows.map(function (r) {
      return cols.map(function (c) { return csvCell(c.text(r)); }).join(',');
    });
    var stamp = t(ST[kind].asOf).replace(/[^\d]/g, '').slice(0, 12) || 'na';
    return { name: '画像-' + kind + '-' + stamp + '.csv', rows: rows.length, cols: cols.length, text: '\ufeff' + [head].concat(body).join('\r\n') };
  }
  function download(kind) {
    var d = csv(kind);
    try {
      var blob = new Blob([d.text], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = d.name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode && a.parentNode.removeChild(a); }, 0);
      U.toast('已导出 ' + d.rows + ' 行（' + d.cols + ' 列，按当前筛选与列设置）');
    } catch (e) { U.toast('导出失败：' + (e && e.message || e)); }
    return d;
  }

  /* ==================== 详情（结构沿用定稿；数据只来自已核准字段） ==================== */
  var CUR = { kind: null, id: null, row: null };
  function rowOf(kind, id) {
    return (ST[kind].rows || []).filter(function (r) { return rowId(r) === t(id); });
  }
  function radarPane(kind, r) {
    if (!r.radar || !r.radar.length) {
      return '<div class="card" style="margin-bottom:12px" data-p30="radar-gap"><h3>多维画像雷达（统一 10 分制）</h3>' +
        '<div class="tbl-cap">依据不足：该主体没有可用的评分维度（需规则、同类型样本与输入齐备；缺一项即不给分，不用中性分占位）</div></div>';
    }
    var rows = r.radar.map(function (d) {
      return [d.name, has(d.score) ? d.score + ' / 10' : '依据不足',
        has(d.raw) ? U.num(d.raw, 2) + (d.unit ? ' ' + d.unit : '') : '—（依据不足）',
        d.rule || '—',
        refsText(d.refs) || '—'];
    });
    var sc = r.radar.filter(function (d) { return has(d.score); });
    var overall = sc.length === r.radar.length
      ? (Math.round(sc.reduce(function (a, d) { return a + Number(d.score); }, 0) / sc.length * 10) / 10)
      : null;
    return '<div class="card" style="margin-bottom:12px" data-p30="radar"><h3>多维画像雷达（统一 10 分制） ' + U.tag('评分可追溯', 'b') +
      ' <span class="ev-btn" data-p30rule="1">评分规则与指标配置</span></h3>' +
      '<div class="eng-split"><div>' + radarSvg(r.radar, 264) +
      '<div class="tbl-cap" style="text-align:center">综合 ' + (overall === null ? '依据不足' : '<b class="mono">' + overall + '</b>') + ' / 10</div></div>' +
      '<div>' + U.table({ head: ['评价维度', '10 分制', '原始业务指标值', '评分规则', '出处'], rows: rows,
        note: '原始业务指标值同时保留（不只看分数）；评分由该维度在<b>同类型对象群体中的真实分布</b>与方向规则推导，规则版本随运行保留' }) + '</div></div></div>';
  }
  function radarSvg(dims, size) {
    var d = dims.filter(function (x) { return has(x.score); });
    if (!d.length) return '<div class="tbl-cap" style="text-align:center">无可绘制的评分维度</div>';
    var n = d.length, c = size / 2, R = size / 2 - 34;
    function pt(i, v) {
      var a = -Math.PI / 2 + i * 2 * Math.PI / n;
      return [c + Math.cos(a) * R * v / 10, c + Math.sin(a) * R * v / 10];
    }
    var grid = [2, 4, 6, 8, 10].map(function (g) {
      return '<polygon points="' + d.map(function (_, i) { return pt(i, g).join(','); }).join(' ') + '" fill="none" stroke="var(--line-2)" stroke-width="0.6"/>';
    }).join('');
    var poly = d.map(function (x, i) { return pt(i, Number(x.score)).join(','); }).join(' ');
    var labels = d.map(function (x, i) {
      var p = pt(i, 11.6);
      return '<text x="' + p[0] + '" y="' + p[1] + '" font-size="10" fill="var(--ink-3)" text-anchor="middle">' + esc(x.name) + ' ' + esc(x.score) + '</text>';
    }).join('');
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" data-p30="radar-svg">' +
      '<circle cx="' + c + '" cy="' + c + '" r="' + R + '" fill="var(--surface-2)" stroke="var(--line)"/>' + grid +
      '<polygon points="' + poly + '" fill="var(--brand-soft)" stroke="var(--brand)" stroke-width="1.4"/>' + labels + '</svg>';
  }
  function factsTable(kind, r) {
    var keys = Object.keys(r.facts || {});
    var rows = keys.map(function (k) {
      var f = r.facts[k] || {};
      /* U.table 会转义单元格：这里只给纯文本，避免出现字面 HTML（无值必须带原因，0 是有效零值） */
      var val = (f.value === null || f.value === undefined) ? ('无值（' + (t(f.reason) || '未给原因') + '）')
        : (f.value === 0 ? ('0' + (f.unit ? ' ' + f.unit : '') + '（有效零值）')
          : (String(f.value) + (f.unit ? ' ' + f.unit : '')));
      return [k, val, esc(t(f.period) || '—'), esc(t(f.version) || '—'), esc(refsText(f.refs) || '—')];
    });
    if (!rows.length) return '<div class="tip" data-p30="facts-gap">依据不足：该主体没有可展示的原始指标（不补造、不用演示值）</div>';
    return U.table({ head: ['指标（角色键）', '取值', '期间', '口径版本', '出处'], rows: rows, cls: 'compact',
      note: '原始指标按已核验的角色键展示；未知、0 与不适用分开，缺值不给原因以外的推断' });
  }
  function evidenceTable(kind, r) {
    var ev = r.evidence, rows = [];
    if (Array.isArray(ev)) {
      rows = ev.map(function (x) {
        if (typeof x === 'string') return [x, '', ''];
        return [t(x.field || x.key), t(x.note || x.text), refsText(x.refs || x)];
      });
    } else if (ev && typeof ev === 'object') {
      rows = Object.keys(ev).map(function (k) { return [k, '', refsText(ev[k])]; });
    }
    if (!rows.length) return '<div class="tip" data-p30="evidence-gap">依据不足：该主体没有登记出处（不引用本地缓存或演示数值）</div>';
    return U.table({ head: ['字段', '说明', '出处（请求号 / 来源与版本）'], rows: rows, cls: 'compact',
      note: '依据只来自本次运行回读的内容；点击「分类依据 / 象限依据」可按阶段查看' });
  }
  function gapsList(r) {
    var g = (r.gaps || []).concat(r.riskReasons || []);
    if (!g.length) return '<div class="tip">无缺口记录</div>';
    return '<ul>' + g.map(function (x) { return '<li>' + esc(typeof x === 'string' ? x : JSON.stringify(x)) + '</li>'; }).join('') + '</ul>';
  }
  function attrTable(r) {
    var a = attrs(r), keys = Object.keys(a);
    if (!keys.length) return '<div class="tip">依据不足：该主体没有基础展示属性</div>';
    return '<div class="grid c4">' + keys.map(function (k) {
      return '<div class="kpi" style="border-top-color:var(--line-2)"><div class="k-label">' + esc(k) + '</div>' +
        '<div class="k-val" style="font-size:14px">' + esc(a[k] === null || a[k] === undefined ? '—' : String(a[k])) + '</div></div>';
    }).join('') + '</div>';
  }
  function openDetail(kind, id, space, etype) {
    var hits = rowOf(kind, id);
    if (space !== undefined && space !== null && space !== '') {
      hits = hits.filter(function (x) { return t(x.space) === t(space); });
    }
    if (etype) hits = hits.filter(function (x) { return t(x.entityType) === t(etype); });
    if (!hits.length) {
      U.toast('没有可证明且已声明适用映射的画像依据：' + id);
      return false;
    }
    if (hits.length > 1) {
      U.toast('同一标识出现在多个工作空间：请指定工作空间后再打开（不自动拼接）');
      return false;
    }
    var r = hits[0];
    CUR = { kind: kind, id: id, row: r };
    var a = attrs(r);
    var typeLabel = t(r.entityType) + (t(r.kind) ? ' · ' + t(r.kind) : '');
    var quick = kind === 'sku'
      ? ('年需求 <span class="ob-v">' + num(factVal(r, 'annual')) + '</span>｜BOM <span class="ob-v">' + esc(t(factVal(r, 'bomVersion')) || '—') + '</span>｜代工厂 <span class="ob-v">' + esc(t(a.oem) || '—') + '</span>')
      : kind === 'mat'
        ? ('8 周缺口 <span class="ob-v">' + num(factVal(r, 'gap8w')) + '</span>｜LT <span class="ob-v">' + num(factVal(r, 'ltDays')) + ' 天</span>｜可用 <span class="ob-v">' + num(factVal(r, 'available')) + '</span>')
        : ('支出(24M) <span class="ob-v">' + (has(factVal(r, 'amount24m')) ? U.money(factVal(r, 'amount24m')) : '依据不足') + '</span>｜交付 <span class="ob-v">' + (has(factVal(r, 'onTimePct')) ? factVal(r, 'onTimePct') + '%' : '暂无') + '</span>｜风险 <span class="ob-v">' + esc(t(RISK_TEXT[r.riskLevel]) || '—') + '</span>');
    var c = r.complete === undefined ? null : r.complete;
    var trust = r.riskLevel === 'high' ? '高风险' : ((ST[kind].complete === false) ? '降级' : '正常');
    var body = '<div class="tabs" id="dTabs"><span class="tab active" data-dtab="detail">画像详情</span>' +
      '<span class="tab" data-dtab="graph">关系网络</span>' +
      '<span class="ev-note">关系网络以本对象为中心，可跨 SKU / 材料 / 供应商 / 工厂探索</span></div>' +
      '<div data-pane="detail" data-p30="detail">' +
        '<div class="objbar"><div class="ob-main"><b>' + esc(rowId(r) + ' ' + t(r.label)) + '</b><span>' + esc(typeLabel) + ' · 已核验画像运行</span></div>' +
        '<div class="ob-side"><span class="ob-k">数据可信状态</span>' + U.trustTag(trust) +
        '<span class="ob-k">工作空间 <span class="ob-v">' + esc(t(r.space) || '—') + '</span></span>' +
        '<span class="ob-k">' + quick + '</span></div></div>' +
        radarPane(kind, r) +
        global.MVIEW.stageSection(kind, r) +
        '<div class="ev-sec" data-p30="attrs"><div class="k">基础展示属性</div><div class="v">' + attrTable(r) + '</div></div>' +
        '<div class="ev-sec" data-p30="facts"><div class="k">原始指标（已核准角色键）</div><div class="v">' + factsTable(kind, r) + '</div></div>' +
        '<div class="ev-sec" data-p30="evidence"><div class="k">证据链（字段 → 出处） <span class="ev-btn" data-p30ev="all">查看依据</span></div><div class="v">' + evidenceTable(kind, r) + '</div></div>' +
        '<div class="ev-sec" data-p30="gaps"><div class="k">缺口与未采用项</div><div class="v">' + gapsList(r) + '</div></div>' +
        (global.GRAPH ? '<div class="ev-sec"><div class="k">局部关系图（知识图谱）</div><div class="v">' + U.graph(rowId(r), 2) + '</div></div>' : '') +
      '</div>' +
      '<div data-pane="graph" style="display:none"><div id="kgHost"></div></div>';
    U.drawer({ title: esc(kind === 'sku' ? 'SKU 画像 · ' : (kind === 'mat' ? '材料画像 · ' : '供应商画像 · ')) + esc(rowId(r) + ' ' + t(r.label)),
      tag: U.tag('业务画像', 'b') + U.tag('已核验运行', 'b'), kind: 'profile', body: body });
    U.animatedBars(U.$('#drawerBody')); U.animatedFills(U.$('#drawerBody'));
    return true;
  }
  U.openProfile = function (kind, code) { openDetail(kind || 'sku', code); };

  /* ==================== 事件（一次注册） ==================== */
  var HOOKED = false;
  function hook() {
    if (HOOKED) return; HOOKED = true;
    document.addEventListener('click', function (e) {
      var dEl = U.$('#drawerBody');
      var dt = e.target.closest('[data-dtab]');
      if (dt && dEl && dEl.contains(dt)) {
        var pane = dt.dataset.dtab;
        U.$$('#drawerBody [data-dtab]').forEach(function (x) { x.classList.toggle('active', x === dt); });
        U.$$('#drawerBody [data-pane]').forEach(function (p) { p.style.display = p.dataset.pane === pane ? '' : 'none'; });
        if (pane === 'graph' && global.GRAPH && CUR.row) global.GRAPH.openInto(U.$('#kgHost'), rowId(CUR.row), { panel: 'off' });
        return;
      }
      var ruleBtn = e.target.closest('[data-p30rule]');
      if (ruleBtn && CUR.row) {
        var r = CUR.row;
        var dims = (r.radar || []);
        U.drawer({
          title: esc('评分规则与指标配置 · ' + rowId(r)), tag: U.tag('画像评分', 'b'),
          body: (dims.length ? U.table({ head: ['评价维度', '10 分制', '原始值', '评分规则', '出处'], cls: 'compact',
            rows: dims.map(function (d) { return [esc(d.name), has(d.score) ? esc(d.score) + ' / 10' : '依据不足', has(d.raw) ? esc(d.raw) + esc(d.unit ? ' ' + d.unit : '') : '—', esc(d.rule || '—'), esc(refsText(d.refs) || '—')]; }),
            note: '指标定义与计算公式在「三引擎 → 指标引擎」维护；本页评分只是指标的消费方，不重复定义口径' })
            : '<div class="tbl-cap">依据不足：该主体没有已核准的评分维度（缺规则 / 样本 / 输入时不给分，不用中性分占位）</div>')
        });
        return;
      }
      var evBtn = e.target.closest('[data-p30ev]');
      if (evBtn && CUR.row) {
        var stage = evBtn.dataset.p30ev;
        var rr = CUR.row;
        if (stage === 'all' || stage === 'kraljic' || stage === 'abc') {
          U.drawer({
            title: esc('画像依据 · ' + rowId(rr) + (stage === 'all' ? '' : ('（' + (stage === 'abc' ? '分类' : '象限') + '）'))),
            tag: U.tag('证据链', 'b'),
            body: evidenceTable(CUR.kind, rr) +
              '<div class="tbl-cap">请求号、来源身份与版本来自本次运行回读；未使用本地缓存、演示数值或固定结论</div>'
          });
        }
        return;
      }
      var mi = e.target.closest('.mx-info-btn');
      if (mi) {
        var note = U.$('#view [data-page-note]');
        if (note) note.click();
      }
    });
  }

  /* ==================== 悬浮说明（与定稿同一交互） ==================== */
  var _tip = null;
  function bindTips(host) {
    if (!_tip) {
      _tip = document.getElementById('mxTip');
      if (!_tip) { _tip = document.createElement('div'); _tip.id = 'mxTip'; _tip.className = 'mx-tip'; document.body.appendChild(_tip); }
    }
    var tip = _tip;
    U.$$('[data-tip]', host).forEach(function (el) {
      el.onmouseenter = function () {
        var parts = String(el.dataset.tip || '').split('|');
        var body = parts.slice(1).map(function (p) {
          var i = p.indexOf('：');
          if (i < 0) return '<div class="tt-r">' + esc(p) + '</div>';
          return '<div class="tt-r"><span class="tt-k">' + esc(p.slice(0, i)) + '</span><span class="tt-v">' + esc(p.slice(i + 1)) + '</span></div>';
        }).join('');
        tip.innerHTML = '<div class="tt-h">' + esc(parts[0] || '') + '</div>' + body +
          (el.dataset.tipNoClick ? '' : '<div class="tt-hint">点击可筛选下方清单</div>');
        tip.classList.add('show');
      };
      el.onmousemove = function (e) {
        var x = e.clientX + 14, y = e.clientY + 16, w = tip.offsetWidth, hh = tip.offsetHeight;
        if (x + w > window.innerWidth - 12) x = e.clientX - w - 14;
        if (y + hh > window.innerHeight - 12) y = e.clientY - hh - 16;
        tip.style.left = x + 'px'; tip.style.top = y + 'px';
      };
      el.onmouseleave = function () { tip.classList.remove('show'); };
    });
  }

  /* ==================== 视图注册 ==================== */
  function head(tab, kind) {
    if (kind === 'sku') {
      return U.pageHead({ title: 'SKU 画像', tags: [], noteLabel: 'ⓘ 口径与策略',
        brief: '按价值贡献与需求稳定性双维分类，定位采购组合与保供策略。',
        longNote: '画像包含 A 基础属性 / B 需求结构与关联关系 / C 产品与生产能力模型 / D 需求与计划稳定性 / E 委外全生命周期 / F 替代料 / G 库龄与库存成本 / H 供应链风险；抽屉首屏提供「价值分类与采购组合定位」（两阶段模型）。<br><br><b>两阶段口径</b>：第一阶段 ABC（价值贡献）+ XYZ（需求稳定性）→ 九宫格；第二阶段卡拉杰克四象限（纵轴供应风险 / 横轴价值影响）。<br><br><b>边界</b>：评分可追溯原始值与规则；缺失数据不当作零分、不编造综合评分；指标单位与统计周期随详情保留。' });
    }
    if (kind === 'mat') {
      return U.pageHead({ title: '材料画像', tags: [U.tag('材料供应与库存画像', 'b')], noteLabel: 'ⓘ 口径与策略',
        brief: '材料的分类标签、供应与库存关键指标、风险与替代可用性。',
        longNote: '画像包含 A 基础属性 / B 需求结构与关联关系 / C 采购特征与约束 / D 采购提前期五阶段 / E 库龄与库存成本 / F 替代料 / G 供应链风险；抽屉首屏提供「价值分类与采购组合定位」（ABC+XYZ → 卡拉杰克）。<br><br><b>边界</b>：缺失数据不当作零分、不编造综合评分；指标单位与统计周期随详情保留。' }) +
        U.chain({ kind: 'rel', title: '材料的业务关联（仅真实关系）', nodes: [
          { t: '材料', s: '当前视角', ico: '▤', cur: true },
          { t: '供应商供货关系', s: '多源 / 单源', ico: '⇄', to: { view: 'profile', tab: 'sup' } },
          { t: 'BOM', s: '被哪些 SKU 使用', ico: '⛬', to: { view: 'bizobj', tab: 'types' } },
          { t: '库存地点', s: '库存归属与状态', ico: '▥' },
          { t: '分析模型标签', s: 'ABC / XYZ / 卡拉杰克', ico: '◆', to: { view: 'analytics', tab: 'result' } },
          { t: '适用策略', s: '共建策略（按物料生效）', ico: '◎', to: { view: 'strategya', tab: 'assets' } }
        ], note: '关系指向：这些关联已存在于业务数据中；<b>未把建议或可选操作画成必经步骤</b>。' });
    }
    return U.pageHead({ title: '供应商画像', tags: [], noteLabel: 'ⓘ 口径与策略',
      brief: '供应商的供应范围、履约表现、产能与风险等级。',
      longNote: '画像包含 A 基础与供应范围 / B 产品与生产能力 / C 委外全生命周期表现（仅 OEM）/ D 替代料 / E 计划稳定性响应 / F 提前期与交付 / G 供应链风险 / H 综合经营表现。<br><br><b>两阶段口径</b>：第一阶段 ABC（按采购金额 / 支出分层，供应商不做 XYZ 需求波动）→ 第二阶段卡拉杰克四象限。<br><br><b>数据边界</b>：交付及时率来自收货记录实算；产能为供应商报备值，<b>缺失时不按 100 处理</b>，直接计入能力缺口。' });
  }
  function filtersHtml(kind) {
    var f = FIL[kind];
    if (kind === 'sku') {
      var lines = (ST.sku.rows || []).map(function (r) { return t(attrs(r).line); }).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
      return '<div class="filters">' +
        '<input id="f-kw" placeholder="搜索 SKU / 名称 / 系列" value="' + esc(f.kw) + '">' +
        (lines.length ? '<select id="f-line"><option value="">全部产品线</option>' + lines.map(function (x) { return '<option' + (f.line === x ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>' : '') +
        '<select id="f-kraljic"><option value="">全部 Kraljic</option>' + ['战略', '杠杆', '瓶颈', '常规'].map(function (x) { return '<option ' + (f.kraljic === x ? 'selected' : '') + '>' + x + '</option>'; }).join('') + '</select>' +
        '</div>';
    }
    if (kind === 'mat') {
      var cats = (ST.mat.rows || []).map(function (r) { return t(attrs(r).cat); }).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
      return '<div class="filters">' +
        '<input id="f-kw" placeholder="搜索料号 / 名称 / 类别" value="' + esc(f.kw) + '">' +
        (cats.length ? '<select id="f-cat"><option value="">全部类别</option>' + cats.map(function (x) { return '<option' + (f.cat === x ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>' : '') +
        '<select id="f-kraljic"><option value="">全部 Kraljic</option>' + ['战略', '杠杆', '瓶颈', '常规'].map(function (x) { return '<option ' + (f.kraljic === x ? 'selected' : '') + '>' + x + '</option>'; }).join('') + '</select>' +
        '<select id="f-source"><option value="">全部来源类型</option>' +
          '<option value="single"' + (f.source === 'single' ? ' selected' : '') + '>单源</option>' +
          '<option value="multi"' + (f.source === 'multi' ? ' selected' : '') + '>多源</option></select>' +
        '</div>';
    }
    return '<div class="filters">' +
      '<input id="f-kw" placeholder="搜索供应商 / 名称 / 类型" value="' + esc(f.kw) + '">' +
      '<select id="f-type"><option value="">全部类型</option>' +
        '<option value="OEM"' + (f.type === 'OEM' ? ' selected' : '') + '>仅 OEM 代工厂</option>' +
        '<option value="MAT"' + (f.type === 'MAT' ? ' selected' : '') + '>仅材料供应商</option></select>' +
      '<select id="f-riskLevel"><option value="">全部风险等级</option>' +
        ['高', '中', '低'].map(function (x) { return '<option' + (f.risk === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') +
      '</select></div>';
  }
  function matrixScope(kind) {
    var S = ST[kind];
    return { count: (S.rows || []).length, asOf: S.asOf, complete: S.complete, spaces: S.spaces };
  }
  U.register('profile', {
    title: '业务画像', crumb: 'AI采购与供应链策略平台 · 业务画像（SKU / 材料 / 供应商）',
    tabs: [{ id: 'sku', label: 'SKU 画像' }, { id: 'mat', label: '材料画像' }, { id: 'sup', label: '供应商画像' }],
    render: function (params, tab) {
      var kind = (tab === 'mat' || tab === 'sup') ? tab : 'sku';
      ensure(kind);
      var S = ST[kind];
      if (!S.loaded) {
        return U.pageHead({ title: kind === 'sku' ? 'SKU 画像' : (kind === 'mat' ? '材料画像' : '供应商画像'), tags: [] }) +
          '<div class="card"><div class="tbl-cap" data-p30="status">正在读取画像取数…</div></div>';
      }
      return head(tab, kind) + filtersHtml(kind) +
        global.MVIEW.matrix(kind, S.rows, FIL[kind], matrixScope(kind)) +
        listHtml(kind);
    },
    after: function (host, params, tab) {
      hook();
      var kind = (tab === 'mat' || tab === 'sup') ? tab : 'sku';
      var f = FIL[kind];
      var bindSel = function (id, key, num2) {
        var el = U.$(id, host); if (!el) return;
        el.onchange = function () { f[key] = num2 ? +el.value : el.value; if (kind !== 'sku') f.page = 1; U.paintView(); };
      };
      var kw = U.$('#f-kw', host);
      if (kw) kw.oninput = function () { f.kw = kw.value; if (kind !== 'sku') f.page = 1; U.paintView(); };
      bindSel('#f-line', 'line'); bindSel('#f-cat', 'cat'); bindSel('#f-kraljic', 'kraljic');
      bindSel('#f-source', 'source'); bindSel('#f-type', 'type'); bindSel('#f-riskLevel', 'risk');
      bindSel('#f-sort', 'sort');
      /* 双矩阵：点击九宫格 / 四象限 / ABC 筛选清单（再次点击取消） */
      U.$$('.mx-cell[data-nine],.mx-qcell[data-quad],.mx-abc-cell[data-abc]', host).forEach(function (c) {
        c.onclick = function () {
          var key = c.dataset.nine ? 'nine' : (c.dataset.quad ? 'quad' : 'abc');
          var val = c.dataset.nine || c.dataset.quad || c.dataset.abc;
          f[key] = (f[key] === val ? '' : val);
          if (kind !== 'sku') f.page = 1;
          U.paintView();
        };
      });
      /* 卡头 chips：单个清除 + 全部重置 */
      U.$$('#mxChips [data-clr]', host).forEach(function (b) {
        b.onclick = function (e) {
          e.stopPropagation();
          var k = b.dataset.clr;
          if (k === 'all') { f.nine = ''; f.quad = ''; f.abc = ''; f.kw = ''; f.risk = ''; f.high = ''; f.source = ''; f.type = ''; f.cat = ''; f.line = ''; }
          else f[k] = '';
          if (kind !== 'sku') f.page = 1;
          U.paintView();
        };
      });
      U.$$('.mx-info-btn', host).forEach(function (b) {
        b.onclick = function () { var n = U.$('[data-page-note]', host); if (n) n.click(); };
      });
      /* 风险胶囊：与清单同源，筛选不重算等级 */
      var rp = U.$('#f-risk', host);
      if (rp) rp.onclick = function () {
        if (kind === 'sup') f.high = (f.high === 'high' ? '' : 'high');
        else f.risk = (f.risk === 'high' ? '' : 'high');
        if (kind !== 'sku') f.page = 1;
        U.paintView();
      };
      /* 分页 */
      var ps = U.$('#f-pageSize', host);
      if (ps) ps.onchange = function () { f.pageSize = +ps.value; f.page = 1; U.paintView(); };
      var pv = U.$('#' + kind + '-prev', host);
      if (pv) pv.onclick = function () { f.page = Math.max(1, (f.page || 1) - 1); U.paintView(); };
      var nx = U.$('#' + kind + '-next', host);
      if (nx) nx.onclick = function () { f.page = (f.page || 1) + 1; U.paintView(); };
      /* 导出：当前筛选 + 当前列设置，覆盖全部命中行 */
      var ex = U.$('#' + kind + '-export', host);
      if (ex) ex.onclick = function () { download(kind); };
      /* 列设置 */
      var cs = U.$('#' + kind + '-colset', host);
      if (cs) cs.onclick = function () {
        var hid = f.hidden || {};
        U.modal({ title: '列设置 · 选择显示的列', width: 'min(520px, 92vw)',
          body: '<div class="colset-grid">' + COLS[kind].filter(function (c) { return !c.fixed; }).map(function (c) {
            return '<label class="cp-i"><input type="checkbox" data-col="' + c.key + '"' + (hid[c.key] ? '' : ' checked') + '> ' +
              String(c.label).replace(/<[^>]*>/g, '').trim() + '</label>';
          }).join('') + '</div><div class="tbl-cap">料号 / 名称 与行尾操作固定显示；隐藏后可在本面板重新勾选恢复</div>' });
        setTimeout(function () {
          document.querySelectorAll('#modalBody input[data-col]').forEach(function (cb) {
            cb.onchange = function () {
              f.hidden = f.hidden || {};
              f.hidden[cb.dataset.col] = !cb.checked;
              U.closeModal(); U.paintView();
            };
          });
        }, 30);
      };
      bindTips(host);
      U.$$('tbody tr', host).forEach(function (tr) {
        if (!tr.dataset.code) return;
        tr.onclick = function () { openDetail(tr.dataset.kind, tr.dataset.code, tr.dataset.space, tr.dataset.etype); };
      });
    }
  });
  hook();
  global.P30VIEW = { csv: csv, csvCell: csvCell, load: load, state: function () { return ST; }, filter: FIL, openDetail: openDetail };
})(window);
