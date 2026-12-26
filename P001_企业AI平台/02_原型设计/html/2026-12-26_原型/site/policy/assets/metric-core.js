/* ============================================================================
 * v0.30 · 指标核心（任务 21A / 补充 22 的共同边界）
 * 文件：assets/metric-core.js（配合 assets/metric-contract.js）
 *
 * 只做三件事，且都有明确依据：
 *   ① 计算：按 inputs 的有效路径真实取值（字段 → 聚合 → 运算）；缺依据只给原因，不补数。
 *   ② 投影：由计算定义派生只读的依赖线（snapshot.lineage）与关系目录（catalog.relations[].semantic）。
 *   ③ 会话：actions.send 的规约与快照装配（写入由宿主负责，本模块不直接落盘）。
 *
 * 边界：
 *   - 不从名称、箭头或分子/分母反推业务谓词；语义只来自业务关系上的显式声明。
 *   - 不建独立存储、不写库、不做假试算；未接的能力如实说明。
 *   - 公共指标按引用版本读取，不复制目标公式。
 * ==========================================================================*/
(function (g) {
  'use strict';

  var C = g.MetricContract || (typeof require === 'function' ? require('./metric-contract.js') : null);
  if (!C) throw new Error('metric-core 需要先加载 metric-contract.js');

  var AGG_OPS = { sum: 1, avg: 1, count: 1, distinctCount: 1, min: 1, max: 1 };
  var BINARY_OPS = { divide: 1, subtract: 1, multiply: 1, add: 1 };
  var BINARY_ROLES = {
    divide: ['numerator', 'denominator'],
    subtract: ['left', 'right'],
    multiply: ['left', 'right'],
    add: ['left', 'right']
  };

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function toNum(v) {
    if (isNum(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v))) return Number(v);
    return null;
  }
  function reasonOf(issue) {
    var map = {
      CYCLE: '存在循环引用：当前路径无法计算，请先解除循环',
      MISSING_NODE: '缺少输入节点：引用的节点不存在',
      FIELD: '缺字段：字段或属性未绑定，无法取值',
      REFERENCE: '缺公共指标引用：需要指标与版本',
      OUTPUT: '未指定结果节点',
      PENDING_RULE: '公式待同步：原话尚未对齐成可执行运算，不能按旧规则计算',
      NODE_ID: '节点标识重复或缺失'
    };
    return map[(issue && issue.code) || ''] || '不具备计算条件';
  }

  /* ---------------- ① 计算 ---------------- */
  /* data: { [objectId]: rows[] }；公共指标取值用 data.__metrics['MET@V1'] 或 data.__metrics['MET']。
   * 返回 {value, reason, unit, detail}；value 为 null 时 reason 必填（0 是合法结果）。 */
  function run(model, data) {
    if (!model || !Array.isArray(model.nodes)) return { value: null, reason: '模型结构不可用' };
    var ins = C.inspect(model);
    if (ins.errors.length) {
      var pend = ins.errors.filter(function (e) { return e.code === 'PENDING_RULE'; })[0];
      if (pend) return { value: null, reason: reasonOf(pend), pendingRule: true };
      var first = ins.errors[0];
      return { value: null, reason: reasonOf(first), issues: ins.errors };
    }
    if (ins.needs.length) return { value: null, reason: reasonOf(ins.needs[0]), issues: ins.needs };

    data = data || {};
    var byId = {}, reached = {}, memo = {};
    model.nodes.forEach(function (n) { byId[n.id] = n; });
    (function walk(id) {
      if (!id || reached[id]) return;
      var n = byId[id]; if (!n) return;
      reached[id] = true;
      (n.inputs || []).forEach(function (i) { walk(i.node); });
    })(model.output);

    function fieldValues(n) {
      var rows = data[n.objectId];
      if (!Array.isArray(rows)) return null;                       /* 没有这份数据：不补零 */
      /* 生效过滤：本节点的条件 + 上游运算节点作用到它的条件（口径里的条件项按作用节点读取） */
      var fs = (n.scope && n.scope.filters ? n.scope.filters : []).concat(extra[n.id] || []).filter(function (f) { return f && f.attrId; });
      /* 期间（时间窗口）：本节点或上游节点声明的窗口按「各来源自己的时间字段」实际筛选，
       * 只有 attrId 与上下界齐全时才生效；缺依据时由宿主判定为缺口，不在这里猜日期字段。 */
      var win = (n.scope && n.scope.window) || extraWin[n.id] || null;
      var winTf = win ? (((win.byObject || {})[n.objectId]) || win.attrId || '') : '';
      var winOn = !!(win && winTf && (win.from || win.to));
      var out = [];
      rows.forEach(function (r) {
        for (var i = 0; i < fs.length; i++) { if (!matchFilter(r, fs[i])) return; }
        if (winOn) {
          var dv = String(r[winTf] === undefined || r[winTf] === null ? '' : r[winTf]).slice(0, 10);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dv)) return;
          if (win.from && dv < win.from) return;
          if (win.to && dv > win.to) return;
        }
        var v = toNum(r[n.attrId]); if (v !== null) out.push(v);
      });
      return out;
    }
    function matchFilter(row, f) {
      var v = row[f.attrId], t = f.value;
      switch (String(f.op || '=')) {
        case '=': case '==': return String(v) === String(t);
        case '!=': case '<>': return String(v) !== String(t);
        case 'in': return String(t == null ? '' : t).split(',').map(function (x) { return x.trim(); }).indexOf(String(v)) >= 0;
        case 'notin': return String(t == null ? '' : t).split(',').map(function (x) { return x.trim(); }).indexOf(String(v)) < 0;
        case '>': return toNum(v) !== null && toNum(t) !== null && toNum(v) > toNum(t);
        case '<': return toNum(v) !== null && toNum(t) !== null && toNum(v) < toNum(t);
        case '>=': return toNum(v) !== null && toNum(t) !== null && toNum(v) >= toNum(t);
        case '<=': return toNum(v) !== null && toNum(t) !== null && toNum(v) <= toNum(t);
        default: return true;
      }
    }
    /* 上游运算节点上的条件作用到它下面的字段节点 */
    var extra = {};
    model.nodes.forEach(function (n) {
      if (!reached[n.id] || !(n.scope && (n.scope.filters || []).length)) return;
      (function walkDown(id) {
        var x = byId[id]; if (!x) return;
        if (x.kind === 'field') { extra[id] = (extra[id] || []).concat(n.scope.filters); return; }
        (x.inputs || []).forEach(function (i) { walkDown(i.node); });
      })(n.id);
    });
    /* 上游运算节点上的期间同样作用到它下面的字段节点（字段节点自己声明的优先） */
    var extraWin = {};
    model.nodes.forEach(function (n) {
      if (!reached[n.id] || !(n.scope && n.scope.window)) return;
      (function walkDown(id) {
        var x = byId[id]; if (!x) return;
        if (x.kind === 'field') { if (!extraWin[id]) extraWin[id] = n.scope.window; return; }
        (x.inputs || []).forEach(function (i) { walkDown(i.node); });
      })(n.id);
    });
    /* 期间缺口：声明了期间但某个来源没有可用的时间字段 → 拒绝给数字，绝不用全量结果冒充期间结果 */
    var winGap = '';
    model.nodes.forEach(function (n) {
      if (n.kind !== 'field') return;
      var w = (n.scope && n.scope.window) || extraWin[n.id] || null;
      if (!w || (!w.from && !w.to)) return;
      var tf = ((w.byObject || {})[n.objectId]) || w.attrId || '';
      if (!tf && !winGap) winGap = '已选期间「' + (w.label || '') + '」但缺少时间依据：' + n.objectId + ' 未绑定可用时间字段（不给全量数字）';
    });
    if (winGap) return { value: null, reason: winGap, windowGap: true };
    function value(id) {
      if (Object.prototype.hasOwnProperty.call(memo, id)) return memo[id];
      var n = byId[id];
      if (!n) { memo[id] = { value: null, reason: '缺少输入节点：' + id }; return memo[id]; }
      var res;
      if (n.kind === 'field') {
        var vs = fieldValues(n);
        if (vs === null) res = { value: null, reason: '缺少数据：对象 ' + n.objectId + ' 在当前输入中不可用', bound: { objectId: n.objectId, attrId: n.attrId } };
        else if (!vs.length) res = { value: null, reason: '该字段当前没有可用取值（' + n.objectId + '.' + n.attrId + '）', bound: { objectId: n.objectId, attrId: n.attrId } };
        else res = { value: null, values: vs, bound: { objectId: n.objectId, attrId: n.attrId } };
        memo[id] = res; return res;
      }
      if (n.kind === 'metric') {
        var bag = data.__metrics || {};
        var key = n.metricId + '@' + n.version;
        var v = Object.prototype.hasOwnProperty.call(bag, key) ? bag[key] : bag[n.metricId];
        var num = toNum(v);
        res = (num === null)
          ? { value: null, reason: '公共指标未提供取值：' + n.metricId + (n.version ? '@' + n.version : '') + '（按引用版本读取，不复制目标公式）' }
          : { value: num, metricId: n.metricId, version: n.version };
        memo[id] = res; return res;
      }
      var inputs = n.inputs || [];
      var vals = inputs.map(function (i) { return value(i.node); });
      var badInput = null;
      for (var k = 0; k < vals.length; k++) if (vals[k].value === null && !vals[k].values) { badInput = vals[k]; break; }
      if (badInput) { memo[id] = { value: null, reason: badInput.reason }; return memo[id]; }
      if (AGG_OPS[n.op]) {
        /* 聚合：只按本节点的输入取值到数，再汇总；不同来源之间不做行级相乘（不产生笛卡尔） */
        if (n.op === 'count') { memo[id] = { value: vals[0].values.length }; return memo[id]; }
        if (n.op === 'distinctCount') {
          var seen = {}; vals[0].values.forEach(function (x) { seen[String(x)] = 1; });
          memo[id] = { value: Object.keys(seen).length }; return memo[id];
        }
        var vs2 = vals[0].values;
        if (!vs2.length) { memo[id] = { value: null, reason: '聚合没有可取值（' + n.name + '）' }; return memo[id]; }
        var sum = vs2.reduce(function (a, b) { return a + b; }, 0);
        var out = n.op === 'sum' ? sum : (n.op === 'avg' ? Math.round(sum / vs2.length * 10000) / 10000
          : (n.op === 'min' ? Math.min.apply(null, vs2) : Math.max.apply(null, vs2)));
        memo[id] = { value: out, count: vs2.length }; return memo[id];
      }
      if (BINARY_OPS[n.op]) {
        var roles = BINARY_ROLES[n.op];
        /* 角色缺失按位置兜底，但只在角色确实未声明时使用，避免把分子/分母混用 */
        var lr = null, rr = null;
        inputs.forEach(function (i, pos) {
          var role = i.role || roles[pos];
          if (role === roles[0]) lr = vals[pos];
          else if (role === roles[1]) rr = vals[pos];
        });
        if (!lr || !rr) { memo[id] = { value: null, reason: '运算缺少操作数（' + n.name + '）' }; return memo[id]; }
        function apply(a, b2) {
          var x = n.op === 'divide' ? a / b2 : (n.op === 'subtract' ? a - b2 : (n.op === 'multiply' ? a * b2 : a + b2));
          return Math.round(x * 10000) / 10000;
        }
        /* 两侧都是逐行取值 → 按行运算（同一行的数量 × 单价），长度不一致时明确说不可算，不产生行间笛卡尔 */
        if (lr.values && rr.values) {
          if (lr.values.length !== rr.values.length) {
            memo[id] = { value: null, reason: '逐行运算的两侧行数不一致（' + lr.values.length + ' / ' + rr.values.length + '）：请先各自汇总或明确对齐键，不能行间相乘' };
            return memo[id];
          }
          memo[id] = { value: null, values: lr.values.map(function (v, i) { return apply(v, rr.values[i]); }) };
          return memo[id];
        }
        var left = lr.value, right = rr.value;
        if (left === null || right === null) { memo[id] = { value: null, reason: '运算缺少操作数（' + n.name + '）' }; return memo[id]; }
        if (n.op === 'divide' && right === 0) { memo[id] = { value: null, reason: '分母为 0：不具备计算条件', denominatorZero: true }; return memo[id]; }
        memo[id] = { value: apply(left, right), left: left, right: right }; return memo[id];
      }
      memo[id] = { value: null, reason: '不支持的运算：' + n.op + '（请在对齐入口补齐后重试）' };
      return memo[id];
    }
    var res = value(model.output);
    if (res.value === null) return { value: null, reason: res.reason || '不具备计算条件' };
    var unit = '';
    (function find(m) { m.nodes.forEach(function (n) { if (n.id === m.output && n.unit) unit = n.unit; }); })(model);
    return { value: res.value, reason: '', unit: unit, format: (model.nodes.filter(function (n) { return n.id === model.output; })[0] || {}).format || '' };
  }

  /* ---------------- ② 投影（只读依赖线） ---------------- */
  /* 由计算定义派生：dependsOn / derivedFrom / aggregatedFrom / filteredBy / boundTo。
   * 只投影从 output 可达且有依据的内容；缺项交给 review.issues，不伪造来源。 */
  function project(model, catalog) {
    var out = [];
    if (!model || !Array.isArray(model.nodes)) return out;
    catalog = catalog || {};
    var byId = {}, reached = {};
    model.nodes.forEach(function (n) { byId[n.id] = n; });
    (function walk(id) {
      if (!id || reached[id]) return;
      var n = byId[id]; if (!n) return;
      reached[id] = true;
      (n.inputs || []).forEach(function (i) { walk(i.node); });
    })(model.output);

    var metricVer = {};
    (catalog.metrics || []).forEach(function (m) { metricVer[m.id] = m.version || ''; });
    var seenField = {}, seenMetric = {};

    model.nodes.forEach(function (n) {
      if (!reached[n.id]) return;
      /* 依赖：一个输入位置一条线，保留角色与位置（分子 / 分母是计算角色，不是关系类型） */
      (n.inputs || []).forEach(function (i, pos) {
        if (!reached[i.node]) return;
        out.push({ kind: 'dependsOn', subject: n.id, target: { kind: 'node', id: i.node }, role: i.role || '', index: pos });
      });
      /* 聚合：只登记真正做汇总的操作数；相除不是汇总 */
      if (n.kind === 'op' && AGG_OPS[n.op]) {
        (n.inputs || []).forEach(function (i) {
          if (reached[i.node]) out.push({ kind: 'aggregatedFrom', subject: n.id, target: { kind: 'node', id: i.node }, role: i.role || '' });
        });
      }
      /* 条件：按节点作用域逐个登记（全局与局部可区分） */
      var sc = n.scope || {};
      (sc.filters || []).forEach(function (f, idx) {
        out.push({ kind: 'filteredBy', subject: n.id, target: { kind: 'filter', index: idx }, objectId: f.objectId || '', attrId: f.attrId || '', op: f.op || '' });
      });
      /* 绑定：字段落到数据属性；分组维度与已选关系各自成线 */
      if (n.kind === 'field' && n.objectId && n.attrId) {
        var dedupe = n.objectId + '|' + n.attrId;
        if (!seenField[dedupe]) {
          seenField[dedupe] = 1;
          var role = '';
          model.nodes.forEach(function (c) { (c.inputs || []).forEach(function (i) { if (i.node === n.id && !role) role = i.role || ''; }); });
          out.push({ kind: 'boundTo', subject: n.id, role: role || 'value', target: { kind: 'field', objectId: n.objectId, attrId: n.attrId } });
        }
      }
      (sc.groupBy || []).forEach(function (gb, idx) {
        if (!gb || !gb.objectId || !gb.attrId) return;
        out.push({ kind: 'boundTo', subject: n.id, role: 'group', target: { kind: 'field', objectId: gb.objectId, attrId: gb.attrId }, index: idx });
      });
      if (sc.relationId) out.push({ kind: 'boundTo', subject: n.id, role: 'relation', target: { kind: 'relation', id: sc.relationId } });
      /* 公共指标引用：按引用版本读取，可追溯时附来源版本 */
      if (n.kind === 'metric' && n.metricId && n.version) {
        var mk = n.metricId + '@' + n.version;
        if (!seenMetric[mk]) {
          seenMetric[mk] = 1;
          out.push({ kind: 'derivedFrom', subject: model.output, target: { kind: 'metric', id: n.metricId, version: n.version, sourceVersion: metricVer[n.metricId] || '' } });
        }
      }
    });
    /* 结果追溯到来源属性：从有效路径回溯，去重后各成一条 */
    model.nodes.forEach(function (n) {
      if (!reached[n.id] || n.kind !== 'field' || !n.objectId || !n.attrId) return;
      var key = n.objectId + '|' + n.attrId;
      if (seenField['DER:' + key]) return;
      seenField['DER:' + key] = 1;
      var src = ((catalog.objects || []).filter(function (o) { return o.id === n.objectId; })[0] || {});
      out.push({ kind: 'derivedFrom', subject: model.output, target: { kind: 'field', objectId: n.objectId, attrId: n.attrId, sourceVersion: src.version || src.dataVersion || '' } });
    });
    return out;
  }

  /* ---------------- 关系目录（只读；语义可选） ---------------- */
  /* 单模型给 id/name/from/to/inverseName + 可选 semantic；混合多模型时附 modelId。 */
  function catalogRelations(relations, modelId) {
    return (relations || []).map(function (r) {
      var out = { id: r.id, name: r.name, from: r.from, to: r.to, inverseName: r.inverseName || '' };
      if (modelId) out.modelId = modelId;
      if (r.card) out.card = r.card;
      if (r.via) out.via = r.via;
      if (r.semantic) {
        var s = r.semantic;
        out.semantic = {
          typeId: s.typeId || '', version: s.version || '',
          label: s.label || '', inverseLabel: s.inverseLabel || '',
          base: s.base || '', inverse: s.inverse || '',
          domain: (s.domain || []).slice(), range: (s.range || []).slice(),
          symmetric: s.symmetric === true, transitive: s.transitive === true ? true : (s.transitive === false ? false : null),
          inference: s.inference === true, ruleRef: s.ruleRef || null,
          scope: s.scope ? JSON.parse(JSON.stringify(s.scope)) : null,
          status: s.status || 'adopted'
        };
      } else out.semantic = null;           /* 未声明：不补造 */
      return out;
    });
  }

  /* ---------------- ③ 快照与会话 ---------------- */
  function snapshot(state) {
    state = state || {};
    var model = C.copy(state.model || C.blank());
    var catalog = state.catalog || { objects: [], metrics: [], relations: [] };
    return {
      schema: 1, model: model, revision: String(state.revision || ''),
      readOnly: !!state.readOnly,
      rounds: (state.rounds || []).map(function (r) { return C.copy(r); }),
      activeRoundId: state.activeRoundId || null,
      effectiveVersion: state.effectiveVersion || null,
      catalog: { objects: catalog.objects || [], metrics: catalog.metrics || [], relations: catalog.relations || [] },
      review: state.review || { summary: '', formula: '', issues: [] },
      trial: state.trial === undefined ? null : state.trial,
      capabilities: state.capabilities || { ai: false },
      lineage: project(model, catalog)
    };
  }
  /* 会话规约：所有写操作都返回 {ok, message, state?}；真正的落盘由宿主完成（可靠写入）。
   * 切换视图 / 拖动 / 回看 / 重复保存都不新增讨论轮次。 */
  function reduce(state, action) {
    state = state || {};
    action = action || {};
    var rev = state.revision || 'r0';
    function bump() { rev = 'r' + (parseInt(String(rev).replace(/\D/g, '') || '0', 10) + 1); state.revision = rev; }
    function round(label, text, summary) {
      state.rounds = state.rounds || [];
      var id = 'R' + (state.rounds.length + 1);
      state.rounds.push({ id: id, parentId: state.activeRoundId || null, label: label || '', text: text || '', summary: summary || '' });
      state.activeRoundId = id; return id;
    }
    if (state.readOnly && ['apply', 'discuss', 'save', 'trial', 'cancel', 'promote'].indexOf(action.type) >= 0) {
      return { ok: false, message: '历史轮次只读：可以查看与续谈，不能改写' };
    }
    switch (action.type) {
      case 'apply':
        if (!action.model) return { ok: false, message: '缺少候选模型' };
        state.model = C.copy(action.model); bump(); round('共建', '', action.summary || '');
        return { ok: true, message: '已应用候选定义', state: state, roundId: state.activeRoundId };
      case 'discuss':
        bump(); round('讨论', String(action.text || ''), '');
        return { ok: true, message: '已记录原话（未接大模型时保留原文，进入人工共建）', state: state, roundId: state.activeRoundId };
      case 'history':
        return { ok: true, message: '历史轮次', state: state, rounds: (state.rounds || []).slice() };
      case 'resume':
        if (!(state.rounds || []).some(function (r) { return r.id === action.roundId; })) return { ok: false, message: '轮次不存在：' + action.roundId };
        state.activeRoundId = action.roundId; return { ok: true, message: '已切到 ' + action.roundId, state: state };
      case 'current':
        return { ok: true, message: '当前轮次 ' + (state.activeRoundId || '—'), state: state };
      case 'save':
        bump(); state.effectiveVersion = action.version || state.effectiveVersion || null;
        return { ok: true, message: '已保存（生效版 ' + (state.effectiveVersion || '—') + '）', state: state };
      case 'trial':
        state.trial = action.trial === undefined ? null : action.trial;
        return { ok: true, message: '试算结果已更新', state: state };
      case 'cancel':
        state.trial = null; return { ok: true, message: '已放弃草稿（不影响正式历史）', state: state };
      case 'view':
        return { ok: true, message: '已切到 ' + (action.target || 'editor'), state: state, target: action.target || 'editor' };
      case 'locate':
        return { ok: true, message: '已定位 ' + (action.nodeId || ''), state: state, nodeId: action.nodeId || '' };
      case 'promote':
        if (!action.nodeId) return { ok: false, message: '缺少要转为公共指标的节点' };
        return { ok: true, message: '转为公共指标需明确确认', state: state, needConfirm: true };
      default:
        return { ok: false, message: '未知操作：' + action.type };
    }
  }

  var api = Object.freeze({
    schema: 1, blank: C.blank, copy: C.copy, links: C.links, inspect: C.inspect,
    run: run, project: project, catalogRelations: catalogRelations, snapshot: snapshot, reduce: reduce,
    reasonOf: reasonOf, aggOps: Object.keys(AGG_OPS), binaryOps: Object.keys(BINARY_OPS)
  });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else g.MetricCore = api;
})(typeof window === 'object' ? window : globalThis);
