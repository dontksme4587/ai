/* 任务 28B · 实体画像接入（本机 HTTP 版本专有；文件模式不改变原有功能）
 *
 * 复用（不做第二套算法、不搬平台状态）：
 *   · 保存的完整计算图：metric.core.model（共建区保存的定义，含节点、范围、绑定）
 *   · 已发布来源版本：DP.rowsMeta / DP.inst(code,{source:'formal',ver:pins})（与试算同一份取数）
 *   · 正式来源的属性映射：DP.objState(code).map（属性 code → 来源字段 code）
 *   · 最小适配 biz-model-v2.js 中 buildData 的取数方式（属性 code → 值），只取本次需要的属性
 *
 * 只提交业务属性行 + 身份映射 + 已保存定义；不传结果、不传调用状态、不传 SQL、不传平台状态。
 * 结果一律来自服务端返回（run）；页面不本地算画像值。
 */
(function (g) {
  'use strict';
  var U = g.U, DP = g.DP;
  var API = '/api/v1/profile-runs';
  var RID_PREFIX = 'p28-';                 /* 只展示本轮页面提交的运行（01-接口与验收） */
  var WS_KEY = 'p28_ws';
  var state = null;                        /* 当前面板状态（一次打开一份） */
  var seq = 0;                             /* 选择令牌：晚到响应不串到新实体 */

  function esc(s) { return U.esc(s); }
  function q(sel, root) { return (root || document).querySelector(sel); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function txt(v) { return (v === null || v === undefined) ? '' : String(v); }
  function name(code) { var d = (DP.def ? DP.def(code) : (DP.DEF || {})[code]) || {}; return d.name || code; }

  /* 只在支持本服务的本机 HTTP 版本启用；文件模式（file:）保持原样 */
  function enabled() { var p = (g.location || {}).protocol; return p === 'http:' || p === 'https:'; }

  function uuid() {
    if (g.crypto && g.crypto.randomUUID) return g.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }
  function newRequestId() { return RID_PREFIX + uuid(); }

  /* 稳定空间前缀：本机自增来源编号在不同浏览器会撞号，来源身份必须带空间前缀 */
  function wsId() {
    var v = '';
    try { v = g.localStorage.getItem(WS_KEY) || ''; } catch (e) { v = ''; }
    if (!v) {
      v = 'w' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
      try { g.localStorage.setItem(WS_KEY, v); } catch (e) { /* 无痕模式：本次会话内仍用同一值 */ }
    }
    return v;
  }
  function verTag(ver) { var m = /([0-9]+)\s*$/.exec(txt(ver)); return m ? ('v' + m[1]) : (txt(ver) || 'v0'); }
  /* 16 位稳定短摘要（FNV-1a + djb2，无 crypto 依赖；同一输入跨浏览器同结果） */
  function shortHash(text) {
    var h1 = 0x811c9dc5, h2 = 5381;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      h1 = ((h1 ^ c) * 16777619) >>> 0;
      h2 = (((h2 * 33) >>> 0) ^ c) >>> 0;
    }
    function hx(n) { return ('0000000' + n.toString(16)).slice(-8); }
    return hx(h1) + hx(h2);
  }

  /* ---------------- 读保存定义 / 已发布来源 / 属性映射 ---------------- */
  function metrics() { return ((DP.biz() || {}).metrics || []); }
  function metricById(id) { return metrics().filter(function (x) { return x.id === id; })[0] || null; }
  function savedModel(mt) {
    if (!(mt && mt.core && mt.core.model && Array.isArray(mt.core.model.nodes) && mt.core.model.nodes.length)) return null;
    var m2 = g.MetricContract.copy(mt.core.model);
    m2.id = mt.id;                          /* 01：metric.id 与 model.id 一致 */
    return m2;
  }
  function objectCodes(model) {
    var out = [];
    (model.nodes || []).forEach(function (n) {
      if (n.kind === 'field' && n.objectId && out.indexOf(n.objectId) < 0) out.push(n.objectId);
    });
    return out;
  }
  function graphAttrs(model, code) {
    var out = [];
    (model.nodes || []).forEach(function (n) {
      if (n.kind === 'field' && n.objectId === code && n.attrId && out.indexOf(n.attrId) < 0) out.push(n.attrId);
    });
    return out;
  }
  /* 条件 / 时间窗口 / 分组所用属性：只用于把「实际过滤用到的列」一并提交，
   * **不能**作为实体身份依据（筛选、窗口、分组本身都证明不了实体身份）。 */
  function condAttrs(model, code) {
    var out = [];
    (model.nodes || []).forEach(function (n) {
      var s = n.scope || {};
      (s.groupBy || []).forEach(function (x) { if (x && x.objectId === code && x.attrId) out.push(x.attrId); });
      (s.filters || []).forEach(function (x) { if (x && x.objectId === code && x.attrId) out.push(x.attrId); });
      if (s.window && s.window.objectId === code && s.window.attrId) out.push(s.window.attrId);
    });
    return out;
  }
  /* 实体标识候选：已确认映射到来源字段、且不是「每行唯一编号」（pk）的属性 */
  function candidates(model, code) {
    var os = DP.objState(code), map = os.map || {}, used = graphAttrs(model, code), cond = condAttrs(model, code);
    var out = [];
    (os.attrs || []).forEach(function (a) {
      if (a.status === '停用' || a.pk) return;
      var mp = map[a.code] || {};
      if (!mp.field || mp.status !== '已确认') return;
      var used_ = used.indexOf(a.code) >= 0, cond_ = cond.indexOf(a.code) >= 0;
      var rank = 3;                                  /* 3=运算属性或条件属性（只供人工选择，不作默认） */
      if (!used_ && !cond_) rank = (a.type === '数值') ? 2 : 1;
      out.push({ attr: a.code, label: a.label || a.code, type: a.type || '', rank: rank,
                 inGraph: used_, inCond: cond_, namey: /名称|name/i.test(a.label || '') });
    });
    return out.sort(function (x, y) { return x.rank - y.rank; });
  }
  function defaultField(model, code) {
    var cs = candidates(model, code);
    if (!cs.length) return { attr: '', how: 'none' };
    /* 只有「唯一一个既非运算属性、也非条件属性的候选」才自动采用；
     * 其余（含唯一候选本身就是运算 / 条件属性）一律保持未选，由用户明确选择。 */
    var plain = cs.filter(function (c) { return !c.inGraph && !c.inCond; });
    if (plain.length === 1) return { attr: plain[0].attr, how: 'unique' };
    return { attr: '', how: 'choose' };
  }
  function nameAttrOf(model, code, idAttr) {
    var cs = candidates(model, code), hit = cs.filter(function (c) { return c.namey && c.attr !== idAttr; });
    return hit.length ? hit[0].attr : '';
  }
  function pinOf(code) {
    var os = DP.objState(code), meta = DP.rowsMeta(os.src) || {};
    return { src: os.src, published: !!meta.published, ver: meta.ver || '', count: meta.count || 0, at: meta.at || '' };
  }
  function instOf(code, pins) {
    var inst = DP.inst(code, { source: 'formal', ver: pins || {} });
    if (!inst || inst.err || !inst.rows) return { err: (inst && inst.err) || '来源不可用', rows: [], fields: [] };
    return inst;
  }
  function fieldIndex(inst) { var m = {}; (inst.fields || []).forEach(function (f, i) { m[f.code] = i; }); return m; }
  function cellOf(os, ix, row, attr) {
    var f = ((os.map || {})[attr] || {}).field;
    if (!f || ix[f] === undefined) return undefined;
    return row[ix[f]];
  }
  /* 期间：保存图里实际生效的期间；无不限时间传 all；解析不出统一区间就不按全量执行 */
  function periodOf(model) {
    var wins = [];
    (model.nodes || []).forEach(function (n) {
      var w = (n.scope || {}).window;
      if (w && (w.from || w.to)) wins.push(w);
    });
    if (!wins.length) return { period: 'all' };
    var f = {}, t = {};
    wins.forEach(function (w) { if (w.from) f[w.from] = 1; if (w.to) t[w.to] = 1; });
    var fs = Object.keys(f), ts = Object.keys(t);
    if (fs.length === 1 && ts.length === 1) return { period: fs[0] + '..' + ts[0] };
    return { err: '保存图里的期间无法解析成统一区间（起止不一致或缺失）：不按全量执行' };
  }
  function unitOf(model) {
    var hit = ((model && model.nodes) || []).filter(function (n) { return n.id === model.output; })[0] || {};
    return txt(hit.unit);
  }
  function metricVersion(mt) { return 'v' + ((mt && mt.specRev) || 0); }

  /* ---------------- 数据行（最小适配 buildData：属性 code → 值） ---------------- */
  /* 图里条件 / 窗口 / 分组用到的列：本对象命中的直接取；同名属性在其他来源也存在时也要带上
   * （后台会把共享运算节点上的条件按属性名下推到它的各来源字段，缺列会导致该来源整批被排除、
   *  等于算不出或算成全量）。只按「同一属性编码在本对象有已确认映射」判定，不按字段名设黑名单。 */
  function condColumnsFor(st, code) {
    var map = (DP.objState(code).map) || {}, out = [];
    (st.model.nodes || []).forEach(function (n) {
      var s = n.scope || {};
      var fs = [].concat(s.filters || [], s.groupBy || [], (s.window ? [s.window] : []));
      fs.forEach(function (f) {
        var a = f && f.attrId;
        if (!a || out.indexOf(a) >= 0) return;
        var mp = map[a] || {};
        if (f.objectId === code || (mp.field && mp.status === '已确认')) out.push(a);
      });
    });
    return out;
  }
  /* 本次为该来源提交的列：实体标识属性 + 算术操作数（图中用到的属性）
   * + **条件 / 窗口 / 分组实际用到的列** + 名称提示属性（去重、稳定顺序）。
   * 条件列必须一并带上：否则后台无法按图过滤，等于默算全量。 */
  function submitColumns(st, code) {
    var keys = [st.fields[code]];
    graphAttrs(st.model, code).forEach(function (a) { if (a && keys.indexOf(a) < 0) keys.push(a); });
    condColumnsFor(st, code).forEach(function (a) { if (a && keys.indexOf(a) < 0) keys.push(a); });
    if (st.nameAttrs[code] && keys.indexOf(st.nameAttrs[code]) < 0) keys.push(st.nameAttrs[code]);
    return keys.filter(function (a) { return !!a; });
  }
  /* 字段投影标识：按稳定排序的属性编码及其来源字段映射生成；与实体、行值与请求号无关 */
  function projectionOf(st, code) {
    var map = (DP.objState(code).map) || {};
    return submitColumns(st, code).map(function (a) {
      return a + '=' + (((map[a] || {}).field) || '');
    }).sort().join(',');
  }
  /* 来源身份：p28-<工作空间>-<来源编号>-v<已发布版本>+f<字段投影>（真实源版本保留在 v<NN>，投影可复现）
   * 同一映射切实体 / 重复提交 / 换行值 → 标识不变；同版不同列或不同映射 → 标识不同（不再撞同批次冲突） */
  function sourcePin(st, code) {
    var pin = st.pinsOf[code] || {};
    return RID_PREFIX + wsId() + '-' + pin.src + '-' + verTag(pin.ver) + '+f' + shortHash(projectionOf(st, code));
  }
  /* 显示用：只去掉字段投影后缀（界面保持简洁），完整标识仍在 data-version */
  function cleanVer(ver) { return txt(ver).replace(/\+f[0-9a-f]{8,}$/i, ''); }
  function rowsFor(st, code) {
    var os = DP.objState(code), inst = instOf(code, st.pins), ix = fieldIndex(inst);
    var idAttr = st.fields[code], nameAttr = st.nameAttrs[code];
    var keys = submitColumns(st, code);
    return inst.rows.map(function (r) {
      var o = {};
      keys.forEach(function (a) { var v = cellOf(os, ix, r, a); if (v !== undefined) o[a] = v; });
      return o;
    });
  }
  function entitiesOfSource(st, code) {
    var os = DP.objState(code), inst = instOf(code, st.pins);
    if (inst.err) return { err: inst.err, list: [] };
    var ix = fieldIndex(inst), idAttr = st.fields[code], nameAttr = st.nameAttrs[code];
    if (!idAttr) return { err: '该来源没有可用的实体标识属性', list: [] };
    var seen = {}, list = [];
    inst.rows.forEach(function (r) {
      var v = cellOf(os, ix, r, idAttr);
      if (v === undefined || v === null || txt(v) === '') return;
      var k = txt(v);
      if (!seen[k]) { seen[k] = 1; list.push({ id: k, label: nameAttr ? txt(cellOf(os, ix, r, nameAttr)) : '' }); }
    });
    return { list: list };
  }
  /* 实体候选 = 各来源标识值的并集（只出现在部分来源的实体也可选：结果会给出实际原因） */
  function distinctEntities(st) {
    var seen = {}, list = [], bad = '';
    st.objects.forEach(function (code) {
      var one = entitiesOfSource(st, code);
      if (one.err && !bad) bad = one.err;
      one.list.forEach(function (x) {
        if (!seen[x.id]) { seen[x.id] = { id: x.id, label: x.label, sources: [] }; list.push(seen[x.id]); }
        if (!x.label && !seen[x.id].label) seen[x.id].label = x.label;
        seen[x.id].sources.push(code);
      });
    });
    list.sort(function (x, y) { return x.id.localeCompare(y.id, 'zh-CN', { numeric: true }); });
    return { list: list, err: list.length ? '' : bad };
  }

  /* ---------------- 请求体（只提交业务属性行与身份映射） ---------------- */
  /* 跨工作空间唯一的 API 指标 ID：沿用已有稳定工作空间标识前缀。
   * 本地指标编号、版本与显示名一律不动；只改提交副本的 id（metric.id 与 metric.model.id 同步）。 */
  function apiMetricId(st) { return RID_PREFIX + wsId() + '-' + st.mt.id; }
  function buildRequest(st, rid) {
    var data = {}, sources = {}, entityFields = {};
    st.objects.forEach(function (code) {
      data[code] = rowsFor(st, code);
      sources[code] = sourcePin(st, code);
      entityFields[code] = st.fields[code];
    });
    var model = g.MetricContract.copy(st.model);
    model.id = apiMetricId(st);
    return {
      requestId: rid || st.requestId || newRequestId(), question: '',
      entity: { type: st.entityType, id: st.entityId, label: st.entityLabel || '' },
      period: st.period,
      metric: { id: model.id, version: metricVersion(st.mt), name: st.mt.name || st.mt.id,
                unit: unitOf(st.model), model: model },
      sources: sources, data: data, entityFields: entityFields
    };
  }
  function validate(st) {
    if (!st.mt) return '指标不存在';
    if (!st.model) return '该指标没有已保存的计算图：不冒充生效计算图，不能执行画像';
    if (st.model.pendingRule) return '该定义尚未对齐成可执行计算图：不能执行画像';
    if (st.mt.status !== '已确认') return '该指标口径尚未确认：请先确认口径并保存';
    if (st.mt.enabled === false) return '该指标已停用：请先启用';
    var miss = [];
    st.objects.forEach(function (code) {
      if (!st.fields[code]) miss.push(name(code) + ' 未选实体标识属性');
      if (!(st.pinsOf[code] || {}).published) miss.push(name(code) + ' 的来源尚未发布数据版本');
    });
    if (miss.length) return '还缺：' + miss.join('；');
    if (st.periodErr) return st.periodErr;
    if (!txt(st.entityType).trim()) return '缺少实体类型';
    if (!txt(st.entityId).trim()) return '未选择实体';
    return '';
  }

  /* ---------------- 服务端 ---------------- */
  function postRun(body) {
    return g.fetch(API, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (res) {
      return res.text().then(function (t) {
        var data = null;
        try { data = t ? JSON.parse(t) : null; } catch (e) { data = null; }
        return { status: res.status, data: data };
      });
    });
  }
  function getList(params) {
    var qs = Object.keys(params || {}).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
    return g.fetch(API + (qs ? '?' + qs : ''), { headers: { 'Accept': 'application/json' } }).then(function (res) {
      return res.text().then(function (t) {
        var data = null;
        try { data = t ? JSON.parse(t) : null; } catch (e) { data = null; }
        return { status: res.status, data: data };
      });
    });
  }
  function errText(res, fallback) {
    var m = res && res.data && res.data.error && res.data.error.message;
    return m || fallback;
  }
  function fmtime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return txt(iso);
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* ---------------- 面板渲染 ---------------- */
  function fieldOptions(st, code) {
    var head = '<option value=""' + (st.fields[code] ? '' : ' selected') + '>请选择</option>';
    return head + candidates(st.model, code).map(function (c) {
      return '<option value="' + esc(c.attr) + '"' + (st.fields[code] === c.attr ? ' selected' : '') + '>' +
        esc(c.label) + '</option>';
    }).join('');
  }
  function entityOptions(st) {
    var res = distinctEntities(st);
    if (res.err) return '<option value="">（' + esc(res.err) + '）</option>';
    if (!res.list.length) return '<option value="">（没有可选实体）</option>';
    return '<option value="">请选择</option>' + res.list.map(function (x) {
      return '<option value="' + esc(x.id) + '" data-label="' + esc(x.label) + '"' +
        (st.entityId === x.id ? ' selected' : '') + '>' + esc(x.id + (x.label ? '（' + x.label + '）' : '')) + '</option>';
    }).join('');
  }
  function resultHtml(st) {
    if (st.err) {
      return '<div class="p28-err" data-p28-role="error">' + esc(st.err) +
        (st.retrySame ? ' <button class="bz-text-btn" data-p28-role="retry">重试（同请求号）</button>' : '') +
        (st.newIdRetry ? ' <button class="bz-text-btn" data-p28-role="retry-new">以新请求号重试</button>' : '') + '</div>';
    }
    if (!st.run) {
      return '<div class="p28-hint"' + (st.validation ? ' data-p28-role="validation"' : '') + '>' +
        (st.validation ? esc(st.validation) : '') + '</div>';
    }
    var r = st.run, val;
    if (r.value === null || r.value === undefined) {
      val = '<b>无值</b><span class="p28-reason">' + esc(r.reason || '不具备计算条件') + '</span>';
    } else {
      val = '<b>' + esc(String(r.value)) + '</b>' + (r.metric && r.metric.unit ? ' ' + esc(r.metric.unit) : '');
    }
    var src = (r.sources || []).map(function (s) {
      var pinnedVer = ((st.pinsOf || {})[s.objectId] || {}).ver || '';
      return '<div class="p28-src" data-p28="source" data-object="' + esc(s.objectId) + '" data-version="' + esc(s.version) +
        '" data-source-version="' + esc(pinnedVer) + '" data-total="' + esc(txt(s.totalRows)) + '" data-picked="' +
        esc(txt(s.pickedRows)) + '" title="' + esc(s.version) + '">' +
        esc(name(s.objectId)) + ' · 来源版本 <span class="mono">' + esc(cleanVer(s.version)) + '</span> · 选入 <b>' + esc(txt(s.pickedRows)) +
        '</b> 行 / 共 ' + esc(txt(s.totalRows)) + ' 行</div>';
    }).join('');
    return '<div class="p28-res" data-p28="result" data-request-id="' + esc(r.requestId) + '" data-replayed="' +
      (st.replayed ? '1' : '0') + '" data-entity-type="' + esc((r.entity || {}).type) + '" data-entity-id="' +
      esc((r.entity || {}).id) + '" data-value="' + esc(r.value === null || r.value === undefined ? '' : String(r.value)) +
      '" data-unit="' + esc((r.metric || {}).unit || '') + '" data-reason="' + esc(r.reason || '') + '">' +
      '<div class="p28-line">实体 <b>' + esc((r.entity || {}).type) + ' ' + esc((r.entity || {}).id) + '</b>' +
      (st.replayed ? '<span class="bz-chip">原样重放</span>' : '') + '</div>' +
      '<div class="p28-val">' + val + '</div>' +
      '<details class="bz-adv p28-adv"><summary>依据（时间 / 口径版本 / 各来源版本与选入行数）</summary>' +
      '<div class="desc">时间 ' + esc(fmtime(r.at)) + ' · 口径 <b>' + esc(((r.metric || {}).name || '')) + '</b> ' +
      esc(((r.metric || {}).version) || '') + ' · 请求号 <span class="mono">' + esc(r.requestId) + '</span></div>' +
      (src || '<div class="desc">本次运行没有来源用量</div>') + '</details></div>';
  }
  function panelHtml(st) {
    /* 选择入口：除「唯一候选自动采用」之外，都要给用户可改的标识属性下拉 */
    var ambiguous = st.objects.filter(function (code) { return st.fieldsHow[code] !== 'unique'; });
    var head = '<div class="p28-head"><span class="bz-chip blue">' + esc(st.mt.name || st.mt.id) + '</span>' +
      '<span class="bz-chip">口径 ' + esc(metricVersion(st.mt)) + '</span>' +
      '<span class="bz-chip ' + (st.mt.status === '已确认' ? 'ok' : 'warn') + '">' + esc(st.mt.status || '草稿') + '</span>' +
      '<span class="bz-chip">期间 ' + esc(st.periodErr ? '无法解析' : st.period) + '</span>' +
      '<span class="spacer" style="flex:1"></span>' +
      '<button class="bz-btn sm ghost" data-p28="history" data-p28-role="open-history">画像记录</button></div>';
    var pick = '<div class="p28-form">' +
      '<label class="p28-lab">实体类型<input class="bz-inp" data-p28-role="entity-type" value="' + esc(st.entityType) + '" placeholder=""></label>' +
      '<label class="p28-lab">实体<select class="bz-sel" data-p28-role="entity-id">' + entityOptions(st) + '</select></label>' +
      '</div>';
    var fields = ambiguous.length ? '<div class="p28-form">' + ambiguous.map(function (code) {
      return '<label class="p28-lab">' + esc(name(code)) + ' 标识属性<select class="bz-sel" data-p28-role="field" data-object="' +
        esc(code) + '">' + fieldOptions(st, code) + '</select></label>';
    }).join('') + '</div>' : '';
    var pinLine = st.objects.map(function (code) {
      var p = st.pinsOf[code] || {};
      return '<span class="p28-pin">' + esc(name(code)) + '：' + (p.published ? esc(p.ver) + '（' + esc(txt(p.count)) + ' 行）' : '未发布数据版本') + '</span>';
    }).join('');
    return '<div class="p28-panel" id="p28Panel" data-p28-panel="profile">' + head +
      '<div class="p28-source-note">' + pinLine + '</div>' + pick + fields +
      '<div class="row p28-actions"><button class="bz-btn primary sm" data-p28="submit" data-p28-role="submit"' +
      '>生成画像</button>' +
      (st.inflight ? '<span class="desc">正在生成…</span>' : '') + '</div>' +
      '<div class="p28-out">' + resultHtml(st) + '</div></div>';
  }
  function paint() {
    var host = q('#modalBody');
    if (!host || !state) return;
    host.innerHTML = panelHtml(state);
  }
  /* 只更新结果区（换实体 / 改类型时无需重建整个面板，也不打断焦点） */
  function paintOut() {
    var host = q('#modalBody');
    if (!host || !state) return;
    var box = q('.p28-out', host);
    if (box) box.innerHTML = resultHtml(state);
  }
  /* 延迟整体重绘：change/blur 事件处理里同步重写 DOM 会被浏览器报错（节点在 blur 中已被移除） */
  function paintSoon() { g.setTimeout(function () { paint(); }, 0); }

  /* ---------------- 面板打开与交互 ---------------- */
  function open(metricId) {
    if (!enabled()) { U.toast('实体画像仅在本机 HTTP 版本提供'); return; }
    var mt = metricById(metricId);
    var model = savedModel(mt);
    var st = { metricId: metricId, mt: mt, model: model, objects: [], fields: {}, nameAttrs: {},
      fieldsHow: {}, pinsOf: {}, pins: {}, entityType: '', entityId: '', entityLabel: '', period: 'all',
      periodErr: '', validation: '', run: null, err: '', replayed: false, inflight: false,
      retrySame: false, newIdRetry: false, requestId: newRequestId() };
    if (model) {
      st.objects = objectCodes(model);
      st.objects.forEach(function (code) {
        var d = defaultField(model, code);
        st.fields[code] = d.attr;
        st.fieldsHow[code] = d.how;
        st.nameAttrs[code] = nameAttrOf(model, code, d.attr);
        st.pinsOf[code] = pinOf(code);
        st.pins[code] = {};                        /* 与试算同一份取数：按来源 id 固定已发布版本 */
        if (st.pinsOf[code].published && st.pinsOf[code].src) st.pins[code][st.pinsOf[code].src] = st.pinsOf[code].ver;
      });
      var pd = periodOf(model);
      st.period = pd.period || 'all';
      st.periodErr = pd.err || '';
      /* 实体类型：一律留空，由使用者在面板内明确填写。
       * 不从列标签、也不从筛选 / 窗口 / 分组这些条件推导（它们都证明不了实体身份）。 */
      st.entityType = '';
    }
    state = st;
    U.modal({ title: '生成画像 · ' + ((mt && (mt.name || mt.id)) || metricId), width: 'min(720px,94vw)', body: '' });
    paint();
  }

  function collectFrom(host) {
    var st = state; if (!st) return;
    var t = q('[data-p28-role="entity-type"]', host);
    if (t) st.entityType = t.value;
    var e = q('[data-p28-role="entity-id"]', host);
    if (e) {
      st.entityId = e.value;
      var opt = e.options[e.selectedIndex];
      st.entityLabel = opt ? (opt.getAttribute('data-label') || '') : '';
    }
    qa('[data-p28-role="field"]', host).forEach(function (sel) { st.fields[sel.getAttribute('data-object')] = sel.value; });
  }

  function submit(host) {
    var st = state; if (!st) return;
    collectFrom(host);
    var v = validate(st);
    st.validation = v; st.err = ''; st.run = null; st.replayed = false;
    if (v) { paint(); return; }
    /* 一次业务动作一个请求号：同一动作的幂等重试沿用原号；换了实体/内容就是新动作，换新号。
     * 选择令牌与冻结内容一起记录，晚到响应不串到新实体。 */
    var draft = buildRequest(st, 'p28-content');   /* 固定占位：内容指纹与请求号无关 */
    var contentKey = JSON.stringify(draft);
    /* 重复点击：同一次动作（内容完全一致）在飞期间只发一次；换了实体＝新动作，允许提交 */
    if (st.inflight && st.frozen && st.frozen.contentKey === contentKey) return;
    var token = ++seq;
    /* 同一动作的幂等重试（内容未变 + 上次是失败未确认）沿用原请求号；否则新动作换新号 */
    var same = !!(st.frozen && st.frozen.contentKey === contentKey);
    var rid = (same && st.retrySame) ? st.frozen.requestId : newRequestId();
    if (!(same && st.retrySame)) st.retrySame = false;
    st.requestId = rid;
    var body = Object.assign({}, draft, { requestId: rid });
    st.frozen = { requestId: rid, contentKey: contentKey };
    st.inflight = true; st.lastToken = token; st.newIdRetry = false;
    paint();
    postRun(body).then(function (res) {
      if (!state || state !== st) return;
      if (st.lastToken !== token) return;      /* 晚到响应：整体丢弃，不改状态、不重绘 */
      if (res.status === 201 || res.status === 200) {
        if (!res.data || !res.data.run) st.err = '服务返回内容不完整（缺少 run）';
        else { st.run = res.data.run; st.replayed = !!res.data.replayed; st.retrySame = false; }
      } else if (res.status === 409) {
        st.err = errText(res, '同请求号输入不一致（409）：已拒写'); st.newIdRetry = true;
        st.frozen = null; st.requestId = newRequestId();
      } else if (res.status === 503) {
        st.err = errText(res, '服务不可用（503）：本次未保存'); st.retrySame = true;
      } else {
        st.err = errText(res, '请求未通过校验（' + res.status + '）');
      }
      completeUI(st, token);
    }).catch(function (e) {
      if (!state || state !== st) return;
      if (st.lastToken !== token) return;      /* 晚到失败同样丢弃 */
      st.err = '网络异常：本次未确认是否保存（' + (e && e.message || e) + '）'; st.retrySame = true;
      completeUI(st, token);
    });
  }
  function completeUI(st, token) {
    if (st.lastToken !== token) return;                  /* 有更新的请求在飞：本次结果作废，不串到新实体 */
    st.inflight = false;
    if (!q('#p28Panel')) return;
    paint();
  }

  /* ---------------- 画像记录（服务端历史；空库也可打开） ---------------- */
  function historyRow(r) {
    var v = (r.value === null || r.value === undefined)
      ? '<span class="p28-reason">无值：' + esc(r.reason || '不具备计算条件') + '</span>'
      : '<b>' + esc(String(r.value)) + '</b>' + ((r.metric && r.metric.unit) ? ' ' + esc(r.metric.unit) : '');
    var src = (r.sources || []).map(function (s) {
      return '<div class="p28-src" data-p28="source" data-object="' + esc(s.objectId) + '" data-version="' + esc(s.version) +
        '" data-total="' + esc(txt(s.totalRows)) + '" data-picked="' + esc(txt(s.pickedRows)) + '" title="' + esc(s.version) + '">' +
        esc(name(s.objectId)) + ' · <span class="mono">' + esc(cleanVer(s.version)) + '</span> · 选入 <b>' + esc(txt(s.pickedRows)) +
        '</b> / ' + esc(txt(s.totalRows)) + ' 行</div>';
    }).join('');
    return '<div class="p28-row" data-p28="run-row" data-request-id="' + esc(r.requestId) + '">' +
      '<div class="p28-rowh"><span class="mono p28-rid">' + esc(r.requestId) + '</span>' +
      '<span class="p28-ent">' + esc((r.entity || {}).type || '') + ' ' + esc((r.entity || {}).id || '') + '</span>' +
      '<span class="p28-mt">' + esc((r.metric || {}).name || (r.metric || {}).id || '') + ' ' + esc((r.metric || {}).version || '') + '</span>' +
      '<span class="p28-v">' + v + '</span><span class="p28-at">' + esc(fmtime(r.at)) + '</span></div>' +
      '<div class="p28-rowb">' + (src || '<div class="desc">没有来源用量</div>') + '</div></div>';
  }
  /* ---------------- 结果回跳定位（#p28run?id=<request_id>） ----------------
   * 入口：任务中心「查看结果」（result_page=#p28run?id=…）、直链、浏览器前进后退、页内刷新。
   * 只按服务端返回的记录定位：命中则高亮并滚动到可见；未命中则明确提示，不补造记录。 */
  var DEEP = { id: '' };
  var DEEP_LIMIT = 20;                          /* 与 getList 的 limit 一致，用于提示文案 */

  function hashId() {
    var h = txt(g.location.hash);
    if (!/^#p28run\b/.test(h)) return '';
    var m = /(?:^|[?&])id=([^&]*)/.exec(h);
    return m ? decodeURIComponent(m[1]) : '';
  }
  function deepHash(rid) { return '#p28run' + (rid ? ('?id=' + encodeURIComponent(rid)) : ''); }
  /* 地址栏保留定位键：只在画像记录视图上写，不抢壳的路由 */
  function ensureDeepHash() {
    if (!DEEP.id) return;
    if (!g.U || !g.U.state || g.U.state.view !== 'p28run') return;
    if (!/^#p28run(\?[^#]*)?$/.test(txt(g.location.hash))) return;
    var want = deepHash(DEEP.id);
    if (txt(g.location.hash) === want) return;
    try { g.history.replaceState(null, '', g.location.pathname + g.location.search + want); } catch (e) { }
  }
  function ensureDeepStyle() {
    if (document.getElementById('p28-deep-style')) return;
    var st = document.createElement('style');
    st.id = 'p28-deep-style';
    st.textContent = '.p28-row.p28-hit{box-shadow:inset 3px 0 0 var(--brand,#2f6fed);background:rgba(47,111,237,.07)}' +
      '.p28-deepnote{margin:0 0 10px;padding:9px 12px;border:1px solid #e8c17a;background:#fff8e6;color:#7a5a10;' +
      'border-radius:8px;font-size:13px;line-height:1.6}';
    document.head.appendChild(st);
  }
  function applyDeep(host) {
    var box = q('[data-p28="history"]', host);
    if (!box) return;
    ensureDeepStyle();
    var old = q('[data-p28="deep-note"]', host);
    if (old && old.parentNode) old.parentNode.removeChild(old);
    qa('.p28-row.p28-hit', box).forEach(function (r) { r.classList.remove('p28-hit'); });
    var rid = DEEP.id;
    if (!rid) return;
    var row = q('.p28-row[data-request-id="' + txt(rid).replace(/["\\]/g, '\\$&') + '"]', box);
    if (row) {
      row.classList.add('p28-hit');
      try { row.scrollIntoView({ block: 'center' }); } catch (e) { }
      return;
    }
    var note = document.createElement('div');
    note.className = 'p28-deepnote';
    note.setAttribute('data-p28', 'deep-note');
    note.innerHTML = '<b>未找到运行号 ' + esc(rid) + ' 的记录</b>（可能不在最近 ' + DEEP_LIMIT +
      ' 条中）：本页只展示服务端返回的真实记录，不补造数据。';
    box.insertBefore(note, box.firstChild);
  }
  /* 任务中心「查看结果」：任务中心视图的 routeGo 只透传 tab，故在它改写地址前于捕获阶段记下目标运行号 */
  function ridOfResultEntry(el) {
    var m = /#p28run\?[^\s"'<>]*\bid=([^&\s"'<>]+)/.exec(txt(el.textContent));
    if (m) return decodeURIComponent(m[1]);
    var tid = el.getAttribute ? el.getAttribute('data-id') : '';
    var hub = g.TASKHUB && g.TASKHUB.state;
    if (tid && hub) {
      var det = (hub.detail && hub.detail[tid] && hub.detail[tid].data) || null;
      var it = ((hub.list && hub.list.items) || []).filter(function (x) { return x.task_id === tid; })[0] || null;
      var page = (det && det.result_page) || (it && it.result_page) || '';
      m = /#p28run\?[^\s"'<>]*\bid=([^&\s"'<>]+)/.exec(txt(page));
      if (m) return decodeURIComponent(m[1]);
    }
    return '';
  }
  function bindDeep() {
    document.addEventListener('click', function (e) {
      var t2 = e.target;
      if (!t2 || !t2.closest) return;
      var hit = t2.closest('[data-thact="result"]');
      if (hit) { var rid = ridOfResultEntry(hit); if (rid) DEEP.id = rid; return; }
      if (t2.closest('#navItems .nav-item[data-view="p28run"]')) DEEP.id = '';   /* 裸入口：不带定位键 */
    }, true);
    function onNav() {
      if (!/^#p28run\b/.test(txt(g.location.hash))) { DEEP.id = ''; return; }
      DEEP.id = hashId();
      if (g.U && g.U.state && g.U.state.view !== 'p28run') { g.U.go('p28run', {}); return; }
      var host = document.getElementById('view');
      if (host) { ensureDeepHash(); applyDeep(host); }
    }
    g.addEventListener('popstate', onNav);
    g.addEventListener('hashchange', onNav);
    /* 启动时壳会把非 datahub 深链归一到 #<view>（丢掉 ?id=）：这里把地址栏定位键补回 */
    g.addEventListener('load', function () { ensureDeepHash(); });
  }

  function loadHistory(host, box) {
    var target = box || q('[data-p28="history"]', host);
    if (!target) return;
    if (!enabled()) { target.innerHTML = '<div class="p28-hint" data-p28-role="error">本机服务未启用：请通过本机 HTTP 地址打开页面</div>'; return; }
    target.innerHTML = '<div class="p28-hint" data-p28-role="loading">读取中…</div>';
    getList({ limit: 20 }).then(function (res) {
      if (res.status !== 200 || !res.data || !Array.isArray(res.data.runs)) {
        target.innerHTML = '<div class="p28-err" data-p28-role="error">' + esc(errText(res, '读取画像记录失败（' + res.status + '）')) +
          ' <button class="bz-text-btn" data-p28-role="refresh">重试</button></div>';
        return;
      }
      var runs = res.data.runs;
      target.innerHTML = runs.length ? runs.map(historyRow).join('') : '<div class="p28-hint" data-p28-role="empty">暂无画像记录</div>';
      applyDeep(host);                                  /* 列表就绪后定位并高亮（未命中则明确提示） */
    }).catch(function (e) {
      target.innerHTML = '<div class="p28-err" data-p28-role="error">网络异常：' + esc(e && e.message || e) +
        ' <button class="bz-text-btn" data-p28-role="refresh">重试</button></div>';
    });
  }

  /* ---------------- 事件（一次绑定，委托到 document） ---------------- */
  function bind() {
    document.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('[data-p28-role]') : null;
      if (!el) return;
      var role = el.getAttribute('data-p28-role');
      var host = q('#modalBody');
      if (role === 'submit') { e.preventDefault(); submit(host); return; }
      if (role === 'generate') { e.preventDefault(); open(el.getAttribute('data-metric-id') || el.getAttribute('data-id')); return; }
      if (role === 'open-history') { U.closeModal(); U.go('p28run'); return; }
      if (role === 'refresh') { loadHistory(document.getElementById('view')); return; }
      if (role === 'retry') { if (state) state.err = ''; submit(host); return; }
      if (role === 'retry-new') {
        if (state) { state.err = ''; state.frozen = null; state.retrySame = false; }
        submit(host); return;
      }
    }, true);
    document.addEventListener('change', function (e) {
      var el = e.target;
      if (!el || !el.getAttribute) return;
      var role = el.getAttribute('data-p28-role');
      if (role !== 'entity-id' && role !== 'entity-type' && role !== 'field') return;
      if (!state) return;
      collectFrom(q('#modalBody'));
      if (role === 'field') {
        /* 标识变了：实体候选随之更新；清空已选实体与旧结果（不带旧结果提交），
         * 使用者已填写的实体类型保留。 */
        state.entityId = ''; state.entityLabel = ''; state.run = null;
        state.err = ''; state.validation = '';
        paintSoon();
        return;
      } else if (role === 'entity-id') {
        state.run = null; state.err = '';              /* 换实体：旧结果不再展示，提交时不带旧结果 */
      } else {
        state.run = null; state.err = '';
      }
      paintOut();
    });
  }

  /* ---------------- 视图注册 ---------------- */
  function register() {
    U.register('p28run', {
      title: '画像记录',
      crumb: 'AI采购与供应链策略平台 · 业务画像 · 画像记录',
      render: function () {
        return '<div class="p28-wrap"><div class="p28-bar">' +
          '<button class="bz-btn sm ghost" data-p28-role="refresh">刷新</button>' +
          '<span class="desc">记录来自服务端，本机浏览器存储为空也能查看</span></div>' +
          '<div class="p28-hist" data-p28="history" data-p28-role="history-list"></div></div>';
      },
      after: function (host) {
        var fromHash = hashId();
        if (fromHash) DEEP.id = fromHash;            /* 直链 / 前进后退：以地址栏为准 */
        ensureDeepHash();
        loadHistory(host);
        /* 任务 39B：本次测试场景（p39）画像刷新预设入口 */
        if (g.P39_SCENARIO) g.P39_SCENARIO.injectProfile(host);
      }
    });
  }

  function init() {
    if (!enabled()) {
      /* 文件模式：不提供画像入口（原功能与导航保持原样） */
      qa('#navItems .nav-item[data-view="p28run"]').forEach(function (it) { it.style.display = 'none'; });
      return;
    }
    DEEP.id = hashId();                 /* 启动时的直链定位键：壳重写地址前先记下 */
    bindDeep();
    bind(); register();
  }

  g.P28 = { enabled: enabled, open: open, init: init, loadHistory: loadHistory,
            _panel: function () { return state; }, _build: buildRequest, _validate: validate,
            /* 任务 34B：暴露纯函数供业务指标管理「重算」入口复用同一套实体/期间/来源装配机制（不改画像行为） */
            helpers: {
              metrics: metrics, metricById: metricById, savedModel: savedModel, objectCodes: objectCodes,
              candidates: candidates, defaultField: defaultField, nameAttrOf: nameAttrOf, pinOf: pinOf,
              periodOf: periodOf, unitOf: unitOf, metricVersion: metricVersion, instOf: instOf,
              fieldIndex: fieldIndex, cellOf: cellOf, rowsFor: rowsFor, entitiesOfSource: entitiesOfSource,
              distinctEntities: distinctEntities, buildRequest: buildRequest, validate: validate,
              name: name, cleanVer: cleanVer, fmtime: fmtime, txt: txt
            } };
  /* 立即初始化：视图必须在壳的内联启动脚本（按 hash 打开 #p28run）之前注册 */
  try { init(); } catch (e) { /* 画像模块异常不得影响原页面 */ }
})(typeof window !== 'undefined' ? window : globalThis);
