/* ============================================================================
 * v0.30 模块01：连续工作画布（0.28 骨架）× 真引擎（0.26）× 异常决策卡（0.29）
 * 设计原则（用户 2026-12-12 拍板）：
 *   1) 意图驱动：指令区 → 提案卡（真实依据与影响）→ 确认执行
 *   2) 默认自动、异常介入：确认成本与风险/不可逆程度成正比——
 *      低风险可逆操作改即生效+可撤销；锚点型操作（新来源）留一次配置草案确认
 *   3) 动态工作区 + 可溯源证据：同屏连续画布，依据内联在值旁边，审计可查
 *   4) 极简克制：每视图少数核心动作；无页签、无维护抽屉
 * 实现立场：
 *   - 全部数字走 DS.sem.preview 真实过滤；保存走 DS.reg / DS.sem 真落地
 *   - 撤销 = 语义/字段修正快照回滚 + DS.audit 留痕
 *   - 局部刷新保焦点保滚动；规则式意图理解，标注「未接大模型」；MOCK 如实标注
 * ==========================================================================*/
(function (global) {
  'use strict';
  var U = global.U, DS = global.DS, R = DS && DS.reg, S = DS && DS.sem;
  if (!U || !R || !S) return;

  /* ---------------- 界面态（业务数据一律走 DS） ---------------- */
  var ST = {
    screen: 'canvas', focusId: '', srcId: '', backScreen: 'canvas',
    src: '', filter: 'all', q: '', drawer: '', fb: '',
    proposal: null,
    semAll: false, review: false, pv: false, nl: '', nlRes: null,
    bndDet: false,
    queue: [], pos: 0,
    wiz: null, result: null, snackUndo: null, dictQ: '', srcIssue: false, tkOpen: '', sbNl: null,
    pubTrace: '', pubWarn: ''
    , deepMissing: '', noteDraft: {}, purposeDraft: {}
    , skipStash: false
  };
  function esc(x) { return U.esc(x === undefined || x === null ? '' : String(x)); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function nowStr() { var d = new Date(), p = function (n) { return ('0' + n).slice(-2); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }

  /* ---------------- 就绪 / 例外 / 边界（与 v0.26 同口径） ---------------- */
  function srcOf(o) { return R.source(o.src) || {}; }
  function sysKey(o) { var s = srcOf(o), y = s.system || s.type || ''; return /SAP/i.test(y) ? 'SAP' : (/本地/.test(y) ? '本地文件' : (y || '其他')); }
  function parseBad(o) { return o.parseState === '无法访问' || o.parseState === '失败' || !R.fields(o.id).length; }
  function dateFields(o) {
    var fs = S.fieldsWithEdits(o).filter(function (x) { return x.role === '时间字段'; }).map(function (x) { return x.code; });
    if (fs.length) return fs;
    return R.fields(o.id).filter(function (f) { return f.type === '日期'; }).map(function (f) { return f.code; });
  }
  function pendFields(o) {
    if (parseBad(o)) return [];
    return S.fieldsWithEdits(o).filter(function (x) { return x.status === '待确认' || x.status === '识别失败'; });
  }
  global.accessIssues=function(o){return issuesOf(o).items.map(function(i){return i.code||i.label;});};
  function issuesOf(o) {
    if (parseBad(o)) return { state: 'bad', items: [] };
    if(o.kind==='知识文档')return {state:'ready',items:[]};
    var items = [], a = S.auto(o);
    if (a.type.k === 'other') items.push({ kind: 'map', code: '', label: '对象类型未识别，需确认表→对象认定' });
    S.fieldsWithEdits(o).forEach(function (x) {
      if (x.status === '待确认' || x.status === '识别失败') items.push({ kind: 'sem', code: x.code, x: x });
    });
    var rf = R.fields(o.id);
    if (!rf.some(function (f) { return f.pk; })) items.push({ kind: 'attr', code: '', label: '未识别主键，需指定' });
    rf.forEach(function (f) { if (!f.type) items.push({ kind: 'attr', code: f.code, label: '缺数据类型' }); });
    return { state: items.length ? 'todo' : 'ready', items: items };
  }
  function effKept(o) {
    var s = S.semOf(o.id);
    if (s.apply && s.boundary) { var pv = S.preview(o.id); return pv ? pv.kept : R.rowsOf(o).length; }
    return R.rowsOf(o).length;
  }
  function bBrief(b) {
    if (!b) return '—';
    if (b.mode === '全量') return (b.filters||[]).length?'来源限定':'全量';
    if (b.mode === '按时间范围') { var m = /近\s*(\d+)\s*年/.exec(b.from || ''); return ((b.filters||[]).length?'组合筛选 · ':'') + (m ? ('近 ' + m[1] + ' 年') : (b.from ? String(b.from).slice(0, 10) + ' 起' : '自定义（待填起始日）')); }
    var n = (b.filters || []).filter(function (f) { return !/继承自数据源/.test(f.text || ''); }).length;
    return '条件筛选' + (n ? '（' + n + ' 条）' : '');
  }
  function samples(o, code) {
    var fs = R.fields(o.id), idx = -1;
    fs.forEach(function (f, i) { if (f.code === code) idx = i; });
    if (idx < 0) return [];
    try { return R.rowsOf(o).slice(0, 4).map(function (r) { return r[idx]; }).filter(function (v) { return v !== '' && v !== undefined && v !== null; }); } catch (e) { return []; }
  }
  function snapshotSem() { return clone(DS.state().sem || { obj: {}, fld: {} }); }
  function restoreSem(snap) { DS.state().sem = snap; DS.bust(); DS.persist(); if (S.resetCache) S.resetCache(); }
  function snapshotFieldEdit() { return clone(DS.state().fieldEdit || {}); }
  function restoreFieldEdit(snap) { DS.state().fieldEdit = snap; DS.persist(); }

  /* ---------------- Snackbar：结果 + 撤销 ---------------- */
  function snack(msg, undoFn) {
    var el = document.getElementById('dcSnack');
    if (!el) { el = document.createElement('div'); el.id = 'dcSnack'; el.className = 'dc-snack'; document.body.appendChild(el); }
    ST.snackUndo = undoFn || null;
    el.innerHTML = '<span class="dc-snack-msg">' + esc(msg) + '</span>' +
      (undoFn ? '<button class="dc-snack-undo" data-act="snack-undo">撤销</button>' : '') +
      '<button class="dc-snack-x" data-act="snack-x" aria-label="关闭">×</button>';
    el.classList.add('show');
    clearTimeout(ST._snackT);
    ST._snackT = setTimeout(function () { el.classList.remove('show'); ST.snackUndo = null; }, undoFn ? 9000 : 4200);
  }

  /* ---------------- 边界：改即生效 + 审计 + 可撤销 ---------------- */
  function buildB(o, patch) {
    var b = S.boundary(o.id); if (!b) return null;
    var pubF = (b.filters || []).filter(function (f) { return /继承自数据源/.test(f.text || ''); });
    var b2 = { mode: b.mode, timeField: b.timeField || (dateFields(o)[0] || ''), from: b.from || '', to: b.to || '至今',
      filters: (b.filters || []).slice(), orgs: b.orgs || { plant: [], company: [] }, nl: b.nl || '',
      basis: '人工调整（' + (patch.via || '画布') + '）' };
    if (patch.mode === '全量' || patch.mode === '按时间范围') {
      b2.mode = patch.mode; b2.filters = patch.mode==='全量' ? pubF.slice() : (patch.filters ? pubF.concat(patch.filters) : b2.filters);
      if (patch.mode === '按时间范围') {
        if (patch.timeField) b2.timeField = patch.timeField;
        if (!b2.timeField) return { err: '「' + o.name + '」没有可识别的时间字段' };
        if (patch.from !== undefined && patch.from !== null) { b2.from = patch.from; b2.to = patch.to || '至今'; }   /* v0.30：显式空起始日=自定义待填，不回退近2年 */
        else { b2.from = '近 ' + (patch.years || 2) + ' 年'; b2.to = '至今'; }
      }
    } else if (patch.mode === '按条件筛选') {
      b2.mode = b.mode==='按时间范围' ? b.mode : '按条件筛选';
      b2.filters = pubF.concat((patch.filters || []).filter(function (f) { return !/继承自数据源/.test(f.text || ''); }));
    }
    if (patch.orgs) b2.orgs = patch.orgs;
    return { b2: b2, droppedObjF: (b.filters || []).filter(function (f) { return !/继承自数据源/.test(f.text || ''); }).length };
  }
  function setBnd(o, patch, silent) {
    var built = buildB(o, patch);
    if (!built) { snack('对象不存在'); return null; }
    if (built.err) { snack(built.err + '（不虚构条件，已跳过）'); return null; }
    var snap = snapshotSem();
    var r1 = S.saveBoundary(o.id, built.b2);
    if (r1.err) { snack(r1.err); return null; }
    var r2 = S.applyBoundary(o.id, true);
    var pv = (r2 && r2.preview) || r1.preview;
    if (!silent) {
      snack('「' + o.name + '」已更新草稿范围，保留 ' + (pv ? pv.kept : '—') + ' / ' + (pv ? pv.total : '—') + ' 条' +
        (built.droppedObjF && patch.mode !== '按条件筛选' ? '；移除 ' + built.droppedObjF + ' 条对象级条件（公共条件保留）' : ''),
        function () { restoreSem(snap); DS.audit('撤销边界修改', '源数据对象 ' + o.id + ' ' + o.name, '已生效边界', '恢复修改前状态'); paint(true); });
    }
    return pv;
  }

  /* ---------------- 意图理解（规则式，未接大模型） ---------------- */
  function matchObjects(text) {
    return R.objects().filter(function (o) { return text.indexOf(o.name) >= 0 || (o.sysName && text.indexOf(o.sysName) >= 0); });
  }
  function parseIntent(text) {
    var t = String(text || '').trim();
    if (!t) return { kind: 'help' };
    var find=/(?:包含|查找|搜索)\s*([^\s？?]+?)(?:的对象|字段|的表|[？?]|$)/.exec(t);
    if(find) return {kind:'find',q:find[1]};
    if(/变更|变化|日志/.test(t))return {kind:'history'};
    if(/哪些|查看|列出|只看/.test(t) && /失败|异常|未成功|未就绪|待处理|待确认/.test(t)) return {kind:'filter',filter:'todo'};
    if (/(新增|接入|添加|上传|连接).*(数据源|文件夹|文件|excel|sap|api)/i.test(t) || /^(接入|新增|添加)/.test(t)) {
      var type = /sap|外围/i.test(t) ? '外围系统' : (/api/i.test(t) ? 'API' : (/excel|文件|文件夹|本地/i.test(t) ? '本地文件' : ''));
      return { kind: 'new-source', type: type };
    }
    if (/(解析|刷新)/.test(t)) {
      var objs = matchObjects(t), srcIds = [];
      objs.forEach(function (o) { if (srcIds.indexOf(o.src) < 0) srcIds.push(o.src); });
      if (!srcIds.length && /全部|所有|^解析$|^刷新$/.test(t)) R.sources().forEach(function (s) { if (s.enabled && srcIds.indexOf(s.id) < 0) srcIds.push(s.id); });
      return { kind: 'parse', srcIds: srcIds, named: objs.length > 0 };
    }
    if (/语义/.test(t) && /(确认|采纳)/.test(t) && /(全部|所有|都)/.test(t)) {
      var so = matchObjects(t);
      return { kind: 'sem-all', ids: (so.length ? so : R.objects()).map(function (o) { return o.id; }) };
    }
    if (/(待确认|待维护|未匹配|待处理|语义|例外)/.test(t) && /(处理|确认|采纳|维护|看看)/.test(t)) return { kind: 'queue' };
    if (/(哪些|列出|查看|看看|筛选|只看|仅看|只要)/.test(t) && /(待处理|未就绪|异常|待确认|需处理)/.test(t)) return { kind: 'filter', filter: 'todo' };
    if (/(哪些|列出|查看|看看|只看|仅看|只要)/.test(t) && /(就绪|完成)/.test(t)) return { kind: 'filter', filter: 'ready' };
    var scopeAll = /(全部|所有|批量|都)/.test(t);
    var targets = matchObjects(t);
    if (!targets.length && /流水/.test(t)) targets = R.objects().filter(function (o) { return /记录|台账|流水/.test(o.name); });
    var ids = (targets.length ? targets : (scopeAll && !/流水/.test(t) ? R.objects() : [])).map(function (o) { return o.id; });
    if (/全量/.test(t)) return { kind: 'boundary', patch: { mode: '全量' }, ids: ids, scopeAll: scopeAll || !targets.length, named: targets };
    var m = /近\s*(\d+|一|两|二|三)\s*年/.exec(t);
    if (m) {
      var map = { '一': 1, '两': 2, '二': 2, '三': 3 };
      var yrs = isNaN(parseInt(m[1], 10)) ? (map[m[1]] || 2) : parseInt(m[1], 10);
      return { kind: 'boundary', patch: { mode: '按时间范围', years: yrs }, ids: ids, scopeAll: scopeAll || !targets.length, named: targets };
    }
    return { kind: 'help' };
  }
  function boundaryRows(ids, patch) {
    var okRows = [], skips = [];
    ids.forEach(function (id) {
      var o = R.object(id); if (!o || parseBad(o)) { if (o) skips.push(o.name + '（解析未完成）'); return; }
      var built = buildB(o, patch);
      if (!built || built.err) { skips.push(o.name + '（无时间字段）'); return; }
      var pv = S.preview(o.id, built.b2);
      okRows.push({ id: id, name: o.name, cur: bBrief(S.boundary(o.id)), curKept: effKept(o),
        next: bBrief(built.b2), kept: pv ? pv.kept : '—', total: pv ? pv.total : '—', dropped: built.droppedObjF });
    });
    return { rows: okRows, skips: skips };
  }
  function runIntent(text) {
    var it = parseIntent(text);
    ST.proposal=null; refreshProposal();
    var scope = filteredObjects().filter(function(o){return srcOf(o).enabled;});
    var ids = scope.map(function(o){return o.id;});
    function inScope(id){return ids.indexOf(id)>=0;}
    if(it.kind==='parse' && ST.batch)it.srcIds=it.srcIds.filter(function(id){return ST.batch.indexOf(id)>=0;});
    if(it.kind==='parse' && ST.src) it.srcIds=it.srcIds.filter(function(id){return id===ST.src;});
    if(it.ids) it.ids=it.ids.filter(inScope);
    if(it.ids && !it.ids.length){snack('当前范围没有匹配的可操作对象，请检查来源和筛选。');return;}
    if(it.kind==='find'){ST.q=it.q; ST.fb='按字段或对象查找：'+it.q; paint(true);return;}
    if(it.kind==='history'){auditModal();return;}
    if (it.kind === 'new-source') { openWiz(it.type || ''); return; }
    if (it.kind === 'queue') { ST.fb = '已进入异常决策流：一次一题，只处理需要你拍板的项'; startDecisions(ids, 0); return; }
    if (it.kind === 'sem-all') {
      if(!window.confirm('确认采纳当前范围内 '+it.ids.length+' 个数据对象的高置信度建议？'))return;
      var snapS = snapshotSem();
      var rb = S.batchAdopt(it.ids); S.batchConfirmObj(it.ids, true);
      ST.fb = '已批量采纳高置信度语义建议：' + rb.ok + ' 个数据对象 / ' + rb.fields + ' 个字段确认生效';
      snack(ST.fb, function () { restoreSem(snapS); paint(true); });
      refreshHome(); return;
    }
    if (it.kind === 'filter') {
      ST.filter = it.filter; ST.screen = 'canvas';
      ST.fb = '已筛选「' + (it.filter === 'todo' ? '待人工处理' : '就绪') + '」：' + filteredObjects().length + ' 个数据对象，左侧选中态已同步';
      paint(false); return;
    }
    if (it.kind === 'help') {
      ST.proposal = { kind: 'help', title: '我可以这样帮你（规则式理解 · 未接大模型）',
        lines: ['接入新数据源 / 上传 Excel 文件夹', '解析与字段识别全部数据源（旧说：解析并字段映射；或：刷新 采购订单）', '把全部对象边界改为近 2 年（或：把 库存台账 改成全量）', '处理待确认语义', '看看哪些对象还没就绪'] };
      refreshProposal(); return;
    }
    if (it.kind === 'parse') {
      if (!it.srcIds.length) { snack('没有可解析的数据源（请先接入并启用）'); return; }
      var rows = it.srcIds.map(function (id) { var s = R.source(id) || {}; var pre = R.preCheck(id);
        return { id: id, name: s.name || id, ok: pre.ok, note: pre.ok ? R.reparseNote(id).note : pre.reason }; });
      ST.proposal = { kind: 'parse', title: '解析源数据对象', rows: rows,
        scope: ST.src ? R.source(ST.src).name+' · 整个来源' : (it.named ? '按你点名的对象所属数据源' : '全部已启用数据源'),
        note: '解析只发现对象、字段与结构，不搬运业务数据；已有对象按「数据源+对象标识」更新，人工修正保留。' };
      refreshProposal(); return;
    }
    if (it.kind === 'boundary') {
      var r = boundaryRows(it.ids, it.patch);
      if (!r.rows.length) { snack('没有可执行的对象：' + r.skips.slice(0, 3).join('、')); return; }
      ST.proposal = { kind: 'boundary', title: '批量设置接入边界', patch: it.patch, rows: r.rows, skips: r.skips,
        scope: (ST.src?R.source(ST.src).name:'当前范围') + ' · ' + r.rows.length + ' 个可执行对象',
        note: '确认后更新各对象的草稿范围，可撤销。已发布版本和数据源公共条件保持不变。' };
      refreshProposal(); return;
    }
  }
  function confirmProposal() {
    var p = ST.proposal; if (!p) return;
    if (p.kind === 'parse') {
      var ids = p.rows.filter(function (r) {
        if (!r.ok) return false;
        var cb = document.querySelector('[data-prop-src="' + r.id + '"]');
        return cb ? cb.checked : true;   /* 勾选范围（默认全选） */
      }).map(function (r) { return r.id; });
      if (!ids.length) { snack('请至少勾选一个可解析的来源'); return; }
      ST.proposal = null; refreshProposal();
      var rt = DS.task.runParse({ srcIds: ids, trigger: '手动', triggerFrom: '用户在画布指令区发起' });
      rt.done.then(function (t) {
        if (S.resetCache) S.resetCache();
        ST.result = { srcIds: ids, title: '解析 ' + ids.length + ' 个数据源', time: nowStr(), taskId: t.id, pr: t.output.detail || [] };
        ST.drawer=''; ST.proposal=null; ST.screen = 'result'; ST.srcIssue = false; paint(false);
      });
      return;
    }
    if (p.kind === 'boundary') {
      var snap = snapshotSem(), okN = 0, totK = 0, totT = 0;
      p.rows.forEach(function (r) {
        var o = R.object(r.id); if (!o) return;
        var pv = setBnd(o, p.patch, true);
        if (pv) { okN++; totK += pv.kept; totT += pv.total; }
      });
      ST.proposal = null; refreshProposal();
      ST.fb = '已为 ' + okN + ' 个数据对象更新草稿范围，共保留 ' + totK + ' / ' + totT + ' 条（可撤销）';
      snack(ST.fb,
        function () { restoreSem(snap); DS.audit('撤销批量边界', '数据接入画布', okN + ' 个数据对象已生效', '恢复修改前状态'); paint(true); });
      paint(true); return;
    }
  }

  /* ---------------- 例外队列（语义 + 属性 + 对象认定） ---------------- */
  function queueItems(ids) {
    var out = [];
    R.objects().forEach(function (o) {
      if (ids && ids.indexOf(o.id) < 0) return;
      if (parseBad(o)) return;
      pendFields(o).forEach(function (x) { out.push({ o: o, x: x, adoptable: x.conf !== '低' && !!(x.cn || x.role) }); });
      issuesOf(o).items.forEach(function (i) { if (i.kind === 'attr' || (i.kind === 'map' && !i.code)) out.push({ o: o, attr: i }); });
    });
    return out;
  }
  function startDecisions(ids, index) {
    var q = queueItems(ids);
    if (!q.length) { snack('当前没有可逐项确认的问题。连接异常请在来源中处理。'); return; }
    ST.backScreen = ST.screen === 'result' ? 'result' : (ST.screen === 'focus' ? 'focus' : 'canvas');
    ST.queue = q; ST.skipped = 0; ST.pos = Math.min(index || 0, q.length - 1); ST.start = ST.pos; ST.screen = 'decision'; paint(false);
  }
  function advanceDecision() {
    ST.pos++;
    if (ST.pos >= ST.queue.length) ST.screen = 'complete';
    paint(false);
  }

  /* ---------------- 证据（内联，真实统计） ---------------- */
  function fieldEvidence(o, x) {
    var rf = R.fields(o.id).filter(function (f) { return f.code === x.code; })[0] || {};
    var rows = R.rowsOf(o), i = -1; R.fields(o.id).forEach(function (f, k) { if (f.code === x.code) i = k; });
    var blank = 0, dist = Object.create(null);
    rows.forEach(function (r) { var v = String(r[i] === undefined ? '' : r[i]); if (v === '') blank++; else dist[v] = (dist[v] || 0) + 1; });
    var samples = (rf.samples || []).length ? rf.samples : Object.keys(dist);
    var top = Object.keys(dist).filter(function(k){return dist[k]>1;}).sort(function (a, b) { return dist[b] - dist[a]; }).slice(0, 5).map(function (k) { return esc(k) + '（' + dist[k] + '）'; }).join('　');
    var pk = R.fields(o.id).filter(function (f2) { return f2.pk; }).map(function (f2) { return f2.code; });
    var hist = (x.hist || []);
    return '<div class="dc-evd">' +
      '<div class="dc-ev-layer"><b>原始记录</b>（来源事实）<div><span class="dc-dim">来源位置：</span>' + esc(o.location || o.name) + '　<span class="dc-dim">字段原名：</span><code>' + esc(x.code) + '</code>　<span class="dc-dim">类型：</span>' + esc(rf.type || '—') + '　<span class="dc-dim">主键候选：</span>' + ((rf.pk ? '是' : '否') + (pk.length ? '（对象标识 ' + esc(pk.join('+')) + '）' : '')) + '</div>' +
        '<div><span class="dc-dim">样本值：</span>' + esc(samples.slice(0, 4).join(' / ') || '—') + '　<span class="dc-dim">空值率：</span>' + (rows.length ? Math.round(blank / rows.length * 1000) / 10 + '%' : '—') + '</div>' +
        (top ? '<div><span class="dc-dim">常见值：</span>' + top + '</div>' : '') + '</div>' +
      '<div class="dc-ev-layer"><b>系统推断</b>（可复核）<div><span class="dc-dim">识别依据：</span>' + esc(x.how || '—') + '　<span class="dc-dim">置信度：</span>' + esc(x.conf || '—') + '　<span class="dc-dim">判定：</span>' + esc(x.status || '—') + '</div></div>' +
      '<div class="dc-ev-layer"><b>人工补充</b>（人工解释）<div>' + (hist.length ? hist.map(function (hh) { return esc(hh.at + ' ' + hh.from + ' → ' + hh.to) + '（' + esc(hh.by || '人工') + '）'; }).join('<br>') : '<span class="dc-dim">暂无人工修改；人工补充见「人工补充」区块，与来源观察分开保存。</span>') + '</div></div>' +
      '</div>';
  }

  /* ---------------- 画布首页 ---------------- */
  function stateClass(s) { return s === '成功' ? 'ok' : (s === '失败' || s === '无法访问' ? 'bad' : 'warn'); }
  /* 来源=层叠卡片（Stacked Cards）：hover 前置凸显；click 抽出展开详情并联动下方对象；再点/收起回到卡堆 */
  function srcBadge(s) {
    if (!s) return 'ALL';
    if (!s.type) return 'SYS';
    if (s.type === '本地文件') return 'FILE';
    if (s.type === '外围系统') return s.system === 'SAP' ? 'SAP' : 'SYS';
    return 'API';
  }
  function srcSub(s) {
    var c = s.config || {};
    return (s.system || s.type) + (s.mock ? ' · MOCK' : '') + ' · ' + (s.desc || c.folder || c.host || c.base || '未填写位置');
  }
  /* 红绿灯：绿=解析成功 / 黄=待解析（含部分成功、无可识别对象）/ 红=解析失败 */
  function srcLight(s) {
    if (!s) return 'yellow';
    if (s.parseState === '失败') return 'red';
    if (s.parseState === '成功') return 'green';
    return 'yellow';
  }
  function lightTxt(l) { return l === 'red' ? '解析失败' : (l === 'green' ? '解析成功' : '待解析'); }
  function aggLight(sources) {
    var arr = (sources || R.sources()).map(srcLight);
    if (arr.indexOf('red') >= 0) return 'red';
    if (arr.indexOf('yellow') >= 0) return 'yellow';
    return 'green';
  }
  /* 圆形红绿灯（对象卡内）：红=解析失败 / 黄=有警告或待处理 / 绿=解析与映射都通过 */
  function objSteps(o) {
    var src = R.source(o.src) || {}, pre = R.preCheck(o.src);
    var fs = S.fieldsWithEdits(o), b = S.boundary(o.id), pv = S.preview(o.id), r = issuesOf(o);
    var pk = R.fields(o.id).filter(function (f) { return f.pk; }).length;
    var mapped = fs.filter(function (x) { return x.cn && x.status !== '识别失败' && x.status!=='待确认'; }).length;
    var bad = o.parseState === '失败' || o.parseState === '无法访问';
    return [
      { name: '数据源连通', status: pre.ok ? '已完成' : '执行失败', sum: pre.ok ? ('数据源「' + src.name + '」连通正常') : String(pre.reason || '连通检查未通过'), tool: 'reg.preCheck' },
      { name: '数据对象识别', status: bad ? '执行失败' : '已完成', sum: bad ? (o.parseNote || o.parseState) : ('识别为「' + o.name + '」，源表 ' + o.location), tool: 'reg.parse' },
      { name: '对象结构识别', status: !fs.length ? (bad ? '执行失败' : '待执行') : ((!pk && o.kind!=='知识文档') ? '有警告' : '已完成'), sum: fs.length ? (fs.length + ' 个字段 · 主键 ' + pk + ' 个') : '未生成字段结构', tool: 'reg.fields' },
      { name: '生成默认边界', status: pv ? (bad ? '已跳过' : '已完成') : '待执行', sum: bBrief(b) + ' · 范围预览 ' + (pv ? pv.kept : '—') + ' / ' + (pv ? pv.total : '—') + ' 条', tool: 'sem.preview' },
      { name: '字段映射', status: !fs.length ? (bad ? '已跳过' : '待执行') : (mapped === fs.length ? '已完成' : (mapped ? '有警告' : '执行失败')), sum: fs.length ? (mapped + ' / ' + fs.length + ' 个字段已识别' + (mapped < fs.length ? ('，' + (fs.length - mapped) + ' 个待人工指定') : '')) : (bad ? '对象结构未识别，跳过字段映射' : '无字段可映射'), tool: 'sem.fieldsWithEdits' },
      { name: '输出解析结果', status: r.state === 'bad' ? '执行失败' : (r.items.length ? '等待用户确认' : '已完成'), sum: r.state === 'bad' ? '该对象不进入后续接入' : (r.items.length ? (r.items.length + ' 项待处理') : '无例外，可直接使用'), tool: 'queueItems' }
    ];
  }
  function objLight(o) {
    var steps = objSteps(o);
    if (steps.some(function (s) { return s.status === '执行失败'; })) return 'red';
    if (steps.some(function (s) { return s.status === '有警告' || s.status === '等待用户确认' || s.status === '待执行'; })) return 'yellow';
    return 'green';
  }
  function objLightBtn(o) {
    var l = objLight(o);
    return '<button class="dc-obj-light ' + l + '" data-act="obj-parse-light" data-id="' + esc(o.id) + '" title="' + esc(o.name + ' · ' + (l==='yellow'?'待确认':lightTxt(l)) + '；点击看这个数据对象的解析过程') + '" aria-label="' + esc((l==='yellow'?'待确认':lightTxt(l)) + '，查看解析过程') + '"></button>';
  }
  /* 来源=左侧主从导航（240px 灰底窄栏）：点击即刻联动右侧结果画布 */
  function railHtml() {
    var objects = R.objects(), sources = R.sources();
    var todoN = objects.filter(function (o) { return issuesOf(o).state !== 'ready'; }).length;
    var L = aggLight(sources);
    var h = '<div class="dc-rail-head"><span>01 数据来源</span>' +
      (!ST.src && !ST.batch ? '<span class="dc-rail-tools"><button class="dc-rail-parse" data-act="eg" data-eg="解析全部数据来源" title="批量解析：先按来源预览范围（可取消勾选），再执行同一解析路径">批量解析…</button></span>' : '<span class="dc-rail-tools"></span>') + '</div>' +
      '<div class="dc-rail-item' + (!ST.src && ST.filter === 'all' ? ' active' : '') + '" role="button" tabindex="0" data-act="rail" data-id=""><span class="dc-rail-name">全部数据对象</span><span class="dc-rail-count dc-num">' + objects.length + '</span></div>' +
      '<div class="dc-rail-item' + (ST.filter === 'todo' ? ' active' : '') + '" role="button" tabindex="0" data-act="rail-todo"><span class="dc-rail-name">待人工处理</span>' +
      (todoN ? '<span class="dc-rail-badge dc-num">' + todoN + '</span>' : '<span class="dc-rail-count dc-num">0</span>') + '</div>' +
      '<div class="dc-rail-div"></div>';
    h += sources.map(function (s) {
      var n = objects.filter(function (o) { return o.src === s.id; }).length, bd = srcBadge(s);
      return '<div class="dc-rail-item' + (ST.src === s.id ? ' active' : '') + '" role="button" tabindex="0" data-act="rail" data-id="' + esc(s.id) + '">' +
        '<span class="dc-badge sm ' + bd.toLowerCase() + '">' + bd + '</span>' +
        '<button class="v31-src ' + (s.enabled?srcLight(s):'off') + '" data-act="parse-light" data-id="' + esc(s.id) + '" aria-label="' + esc(s.name+' · '+(s.enabled?s.parseState:'已停用')) + '" title="' + esc(s.enabled?s.parseState:'已停用') + '"></button><span class="dc-rail-name">' + esc(s.name) + '</span><span class="dc-rail-count dc-num">' + n + '</span>' +
        '<button class="dc-rail-manage" data-act="src-open" data-id="' + esc(s.id) + '">管理</button></div>';
    }).join('');
    return h + '<div class="dc-rail-div"></div><div class="dc-rail-foot"><button class="dc-text-btn" data-act="dict">字段字典</button></div>';
  }
  function statusHtml() {
    var s = ST.src ? R.source(ST.src) : null;
    var scope = s ? s.name : (ST.batch?'本次来源':'全部来源');
    if (ST.filter === 'todo') scope += ' · 待人工处理';
    else if (ST.filter === 'ready') scope += ' · 就绪';
    else if (ST.filter === 'bad') scope += ' · 解析未完成';
    else if (ST.filter === 'pub') scope += ' · 可发布 / 有更新';
    return '当前筛选：<b>' + esc(scope) + '</b> · 共 ' + filteredObjects().length + ' 个数据对象';
  }
  function refreshHome() {
    var rail = document.getElementById('dcRail'); if (rail) rail.innerHTML = railHtml();
    var fb = document.getElementById('dcCmdFb'); if (fb && ST.fb) fb.textContent = ST.fb;
    refreshGrid();
  }
  /* 右侧宽详情抽屉：边界 + 语义微调（与整页共用同一套分区实现） */
  function drawerShell() {
    return '<div class="dc-drawer-scrim' + (ST.drawer ? ' show' : '') + '" id="dcScrim" data-act="drawer-close"></div>' +
      '<aside class="dc-drawer' + (ST.drawer ? ' open' : '') + '" id="dcDrawer" aria-label="对象维护抽屉">' + (ST.drawer ? drawerView(R.object(ST.drawer)) : '') + '</aside>';
  }
  function refreshDrawer() {
    if(!ST.fromCheck)history.replaceState(null,'',ST.drawer?'#datahub/'+encodeURIComponent(ST.drawer)+(ST.review?'/review':'/range'):'#datahub');
    var dr = document.getElementById('dcDrawer'), sc = document.getElementById('dcScrim');
    if (!dr) return;
    stashDetailInputs(dr.dataset.obj || ST.drawer);   /* 换内容前先收回当前对象未保存的用途 / 补充输入 */
    dr.innerHTML = ST.drawer ? drawerView(R.object(ST.drawer)) : '';
    dr.dataset.obj = ST.drawer || '';
    dr.classList.toggle('open', !!ST.drawer);
    if (sc) sc.classList.toggle('show', !!ST.drawer);
  }

  function openDetails(id, review) {
    var o = R.object(id); if (!o) return;
    ST.fromDrawer = false; ST.drawer = ST.focusId = id;
    ST.review = !!review && o.kind !== '知识文档' && !parseBad(o);
    ST.pubWarn = ST.pubTrace = ST.nl = '';
    ST.semAll = ST.pv = false; ST.nlRes = null;
    if (ST.screen !== 'canvas') { ST.screen = 'canvas'; paint(false); }
    else refreshDrawer();
    var dr = document.getElementById('dcDrawer');
    if (dr) dr.scrollTop = 0;
  }

  function drawerView(o) {
    if (!o) return '';
    var src = srcOf(o), r = issuesOf(o), bd = srcBadge(src);
    var h = '<div class="dc-drawer-head"><span class="dc-badge ' + bd.toLowerCase() + '">' + bd + '</span>' +
      '<div style="min-width:0"><div class="dc-drawer-title">' + esc(o.name) + '</div><div class="dc-drawer-sub">' + esc(src.name || o.src) + ' · ' + esc(o.location) + '</div></div>' +
      '<button class="dc-drawer-x" data-act="drawer-close" aria-label="收起抽屉">×</button></div>';
    if (r.state === 'bad') return h + '<div class="dc-prop-warn">' + esc(o.parseNote || o.parseState) + '</div>' +
      (o.parseState === '无法访问' ? '<div class="dc-row"><button class="dc-secondary sm" data-act="obj-grant" data-id="' + esc(o.id) + '">补齐权限（演示）并重解析</button></div>' : '');
    var doc = o.kind === '知识文档', cur = DP.current(o.id), id = esc(o.id);
    if (!doc) {
      h += '<nav class="dc-workflow" aria-label="数据接入步骤">' +
        ['字段与范围', '检查与发布'].map(function (label, i) {
          return '<button data-act="workflow-step" data-index="' + i + '" ' + (ST.review === !!i ? 'aria-current="step"' : '') +
            '>' + label + '</button>';
        }).join('<span class="dc-workflow-line" aria-hidden="true"></span>') + '</nav>';
      if (ST.review) return h + pubSection(o);
    }
    h += semSection(o);
    if (doc) return h + '<div class="dc-pub-note">知识文档用于语义检索与图谱，不参与结构化数据发布。</div>';
    return h + bndSection(o) +
      '<div class="dc-workflow-foot"><span>' + (cur ? '下游仍使用 ' + esc(cur.id) + '（' + cur.count + ' 条）' : '尚未发布，当前仅供预览') +
      '</span><button class="dc-primary sm" data-act="workflow-step" data-index="1">下一步</button></div>';
  }

  function cardActions(o, r, ps) {
    if (o.enabled === false) return [{ act: 'obj-toggle', label: '启用', primary: true }];
    if (r.state === 'bad') return [{ act: 'obj-parse-light', label: '查看问题', primary: true }];
    if (r.state === 'todo') return [{ act: 'open', label: '去确认', primary: true }, { act: 'obj-parse-light', label: '解析过程' }];
    if (ps && ps.key === 'stale') return [{ act: 'focus-pub', label: '核对更新', primary: true }, { act: 'objlog', label: '查看变化' }];
    if (ps && ps.key === 'ready') return [{ act: 'focus-pub', label: '去检查', primary: true }, { act: 'obj-parse-light', label: '解析过程' }];
    if (ps && ps.key === 'pub') return [{ act: 'focus-pub', label: '查看版本', primary: true }, { act: 'obj-parse-light', label: '解析过程' }];
    return [{ act: 'obj-parse-light', label: '解析过程', primary: true }];
  }
  function objectCard(o) {
    var r = issuesOf(o), fs = S.fieldsWithEdits(o), b = S.boundary(o.id), src = srcOf(o);
    var pv = r.state==='bad' ? null : S.preview(o.id);
    var tone = r.state === 'bad' ? 'error' : (r.state === 'todo' ? 'attention' : '');
    var status = o.enabled === false ? '已停用' : (!src.enabled?'已停用':r.state === 'bad' ? o.parseState : (r.state === 'todo' ? '待处理 ' + r.items.length + ' 项' : '已识别'));
    var ps = global.DP ? DP.state(o.id) : null;
    var acts = cardActions(o, r, ps);
    var actHtml = acts.map(function (a) {
      return '<button class="' + (a.primary ? 'dc-map-btn' : 'dc-card-sub') + '" data-act="' + a.act + '" data-id="' + esc(o.id) + '">' + esc(a.label) + '</button>';
    }).join('');
    return '<div class="dc-object-card ' + tone + (o.enabled === false ? ' disabled' : '') + '" role="button" tabindex="0" data-act="open" data-id="' + esc(o.id) + '">' +
      '<span class="dc-object-kicker"><span class="dc-object-src"><span class="dc-badge sm ' + srcBadge(src).toLowerCase() + '">' + srcBadge(src) + '</span><span>' + esc(src.name || o.src) + '</span></span>' +
      '<span class="dc-card-state">' + objLightBtn(o) + '<span class="dc-state-dot ' + (r.state === 'bad' ? 'bad' : (r.state === 'todo' ? 'warn' : 'ok')) + '">' + esc(status) + '</span>' +
      '<span class="dc-pub-chip ' + (ps ? (ps.key === 'doc' ? '' : (ps.key === 'pub' ? 'ok' : (ps.key === 'stale' ? 'warn' : (ps.key === 'ready' ? (ps.tone === 'warn' ? 'warn' : 'blue') : 'warn')))) : '') + '">' + esc(ps ? ps.label : '待解析') + '</span>' +
      '<button class="dc-more-btn" data-act="obj-more" data-id="' + esc(o.id) + '" aria-label="更多操作" title="更多操作">⋯</button></span></span>' +
      '<span class="dc-object-name">' + esc(o.name) + '</span><span class="dc-object-location" title="' + esc(o.location) + '">' + esc(o.location) + '</span>' +
      '<span class="v31-facts">' + (pv ?
        '<span>字段 <b>' + fs.length + '</b></span><span>' + (o.totalRows>pv.total?'样本内记录':'范围内记录') + ' <b>' + pv.kept.toLocaleString() + '</b> / ' + pv.total.toLocaleString() + '</span><span>' + esc(bBrief(b)) + '</span>' :
        '<span class="v31-error">' + esc(o.parseNote || '无法获取结构，请检查来源') + '</span>') + '</span>' +
      '<span class="dc-object-foot"><span class="v31-time" title="最近解析">' + esc(o.lastParseAt || '暂无解析时间') + '</span><span class="dc-card-acts">' + actHtml + '</span></span></div>';
  }
  /* ⋯ 更多操作菜单：复用 U.menu（挂 body、防裁切、底部自动上翻、Esc/外点关闭） */
  function closeObjMenu() { U.menu.close(); }
  function openObjMenu(btn, id) {
    var o = R.object(id); if (!o) return;
    var off = o.enabled === false;
    U.menu.open(btn, 'obj:' + id,
      '<button role="menuitem" data-act="obj-rename" data-id="' + esc(id) + '">重命名</button>' +
      '<button role="menuitem" data-act="obj-copy" data-id="' + esc(id) + '">复制</button>' +
      '<button role="menuitem" data-act="objlog" data-id="' + esc(id) + '">变更日志</button>' +
      '<button role="menuitem" data-act="obj-toggle" data-id="' + esc(id) + '">' + (off ? '启用' : '停用') + '</button>' +
      '<div class="dc-menu-sep"></div>' +
      '<button role="menuitem" class="danger" data-act="obj-del" data-id="' + esc(id) + '">删除</button>');
  }
  function openSrcMenu(btn, id) {
    var s = R.source(id); if (!s) return;
    U.menu.open(btn, 'src:' + id,
      '<button role="menuitem" data-act="src-parse-one" data-id="' + esc(id) + '">重新解析（使用最近一次已保存快照）</button>' +
      (s.type === '本地文件' ? '<button role="menuitem" data-act="wiz-edit" data-id="' + esc(id) + '">重新选择文件</button>' : '') +
      '<button role="menuitem" data-act="src-copy" data-id="' + esc(id) + '">复制</button>' +
      '<button role="menuitem" data-act="src-toggle" data-id="' + esc(id) + '">' + (s.enabled ? '停用' : '启用') + '</button>' +
      '<div class="dc-menu-sep"></div>' +
      '<button role="menuitem" class="danger" data-act="src-del" data-id="' + esc(id) + '">删除</button>');
  }
  function filteredObjects() {
    return R.objects().filter(function (o) {
      var r = issuesOf(o);
      if(ST.batch && ST.batch.indexOf(o.src)<0)return false;
      if (ST.src && o.src !== ST.src) return false;
      if (ST.filter === 'todo' && r.state === 'ready') return false;
      if (ST.filter === 'ready' && r.state !== 'ready') return false;
      if (ST.filter === 'bad' && r.state !== 'bad') return false;
      if (ST.filter === 'pub' && global.DP && ['ready', 'stale'].indexOf(DP.state(o.id).key) < 0) return false;
      if (ST.q && (o.name + ' ' + (o.sysName || '') + ' ' + o.location + ' ' + S.fieldsWithEdits(o).map(function(f){return f.code+' '+f.cn;}).join(' ')).toLowerCase().indexOf(ST.q.toLowerCase()) < 0) return false;
      return true;
    });
  }
  function gridHtml() {
    var list = filteredObjects();
    if (!list.length) return '<div class="dc-empty"><span>当前范围没有匹配的对象。请清除搜索、切换来源或检查解析结果。</span></div>';
    return '<div class="dc-object-grid' + (ST.compact?' v31-list':'') + '">' + list.map(objectCard).join('') + '</div>';
  }
  function proposalHtml() {
    var p = ST.proposal; if (!p) return '';
    var h = '<div class="dc-prop"><div class="dc-prop-head"><span class="dc-ai-mark">AI</span><b>' + esc(p.title) + '</b>' +
      (p.scope ? '<span class="dc-dim">作用范围：' + esc(p.scope) + '</span>' : '') +
      '<span class="dc-sp"></span><button class="dc-text-btn" data-act="prop-no">取消</button></div>';
    if (p.kind === 'help') {
      h += '<div class="dc-prop-lines">' + p.lines.map(function (l) { return '<button class="dc-chip" data-act="eg" data-eg="' + esc(l) + '">' + esc(l) + '</button>'; }).join('') + '</div>';
    } else if (p.kind === 'parse') {
      h += '<table class="dc-t"><thead><tr><th>选</th><th>数据源</th><th>解析前检查</th><th>说明</th></tr></thead><tbody>' +
        p.rows.map(function (r) { return '<tr><td><input type="checkbox" data-prop-src="' + esc(r.id) + '"' + (r.ok ? ' checked' : ' disabled') + ' aria-label="选择来源"></td><td>' + esc(r.name) + '</td><td>' + (r.ok ? '<span class="dc-b ok">可解析</span>' : '<span class="dc-b bad">不可解析</span>') + '</td><td class="dc-dim">' + esc(r.note) + '</td></tr>'; }).join('') +
        '</tbody></table><div class="dc-prop-note">' + esc(p.note) + '</div>';
    } else {
      h += '<table class="dc-t"><thead><tr><th>数据对象</th><th>当前边界</th><th>当前接入</th><th>新边界</th><th>预计接入</th></tr></thead><tbody>' +
        p.rows.map(function (r) { return '<tr><td><b>' + esc(r.name) + '</b></td><td>' + esc(r.cur) + '</td><td class="dc-num">' + r.curKept + ' 条</td><td><b>' + esc(r.next) + '</b>' + (r.dropped ? '<span class="dc-dim">（移除 ' + r.dropped + ' 条对象级条件）</span>' : '') + '</td><td class="dc-num"><b>' + r.kept + '</b> / ' + r.total + ' 条</td></tr>'; }).join('') +
        '</tbody></table>' +
        (p.skips && p.skips.length ? '<div class="dc-prop-warn">跳过 ' + p.skips.length + ' 个：' + esc(p.skips.join('、')) + '</div>' : '') +
        '<div class="dc-prop-note">' + esc(p.note) + '</div>';
    }
    if (p.kind !== 'help') {
      var can = p.kind === 'parse' ? p.rows.some(function (r) { return r.ok; }) : p.rows.length > 0;
      h += '<div class="dc-prop-foot">' + (can ? '<button class="dc-primary" data-act="prop-ok">确认执行</button>' : '<span class="dc-dim">所选对象均不满足条件，请先处理</span>') +
        '<button class="dc-secondary" data-act="prop-no">取消</button></div>';
    }
    return h + '</div>';
  }
  function canvasView() {
    return '<div class="dc-canvas dc-home">' +
      (ST.deepMissing ? '<div class="dc-deepmiss"><span>未找到数据对象 <b>' + esc(ST.deepMissing) + '</b>（可能已删除或无权限），已返回数据接入列表。</span><button class="dc-text-btn" data-act="deep-clear">知道了</button></div>' : '') +
      '<section class="dc-cmddeck">' +
      '<form class="dc-cmdbox" id="dcCmdForm"><span class="dc-ai-mark">AI</span>' +
      '<input id="dcCmd" placeholder="查找 LIFNR，或将流水对象的范围改为近 2 年" autocomplete="off">' +
      '<button class="dc-primary" type="submit">执行</button></form>' +
      '<div class="dc-cmd-fb" id="dcCmdFb">' + esc(ST.fb || '按来源查看数据，或输入指令。涉及多个数据对象的边界变更将先展示影响范围。') + '</div>' +
      '<div class="dc-caps">' +
      '<button class="dc-cap" data-act="eg" data-eg="只看需处理项">只看需处理项</button>' +
      '<button class="dc-cap" data-act="pub-filter">只看待发布</button>' +
      '<button class="dc-cap" data-act="eg" data-eg="把流水对象边界改为近 2 年">把流水对象边界改为近 2 年</button></div>' +
      '<div id="dcProposal">' + proposalHtml() + '</div></section>' +
      '<div class="dc-shell"><aside class="dc-rail" id="dcRail">' + railHtml() + '</aside>' +
      '<div class="dc-main"><div class="dc-main-head"><span class="dc-status" id="dcStatus">' + statusHtml() + '</span>' +
      '<input type="search" id="dcFind" aria-label="搜索对象或字段" placeholder="搜索对象或字段" value="' + esc(ST.q) + '"><button class="v31-mode" data-act="density">' + (ST.compact?'卡片':'列表') + '</button><button class="dc-primary" data-act="wiz-new">＋ 接入来源</button></div>' +
      '<div id="dcGrid">' + gridHtml() + '</div>' +
      '<div class="dc-demo-note"><span>原型使用演示数据；SAP / API 为模拟适配，本地文件为前端真实解析；AI 为规则式建议，未连接真实大模型。</span></div></div></div></div>';
  }

  /* ---------------- 语义 / 边界分区（整页与抽屉共用） ---------------- */

  /* 重绘前收回「来源用途 / 人工补充」未保存输入，切步骤与关闭都不丢稿（与 wizStash 同思路） */
  function stashDetailInputs(forcedId) {
    var ed = document.getElementById('dcFocusWrap') || document.getElementById('dcDrawer');
    if (!ed) return;
    var objId = forcedId || ((ST.screen === 'focus' ? ST.focusId : (ed.dataset && ed.dataset.obj) || ST.drawer)) || '';
    if (!objId) return;
    var g = function (sel) { var e = ed.querySelector(sel); return e ? e.value : undefined; };
    if (ed.querySelector('[data-purpose-kind]')) {
      var roles = {};
      Array.prototype.forEach.call(ed.querySelectorAll('[data-evrole]'), function (s) { roles[s.getAttribute('data-evrole')] = s.value; });
      ST.purposeDraft[objId] = { kind: g('[data-purpose-kind]') || '', grain: g('[data-purpose-grain]') || '',
        roles: roles, scope: g('[data-purpose-scope]') || '', from: g('[data-purpose-from]') || '', to: g('[data-purpose-to]') || '' };
    }
    var nt = ed.querySelector('#dcNoteText');
    var ne = ed.querySelector('#dcNoteEv'), ns = ed.querySelector('#dcNoteScope');
    if (nt && (nt.value || (ne && ne.value) || (ns && ns.value))) {
      ST.noteDraft[objId] = { text: nt.value, ev: (ne && ne.value) || '', scope: (ns && ns.value) || '' };
    }
  }
  /* 来源用途：候选自动识别 + 人工修正（含未知）；关键摘要默认可见，角色 / 依据按需展开 */
  /* 来源字段映射（B-04）：目标字段 ← 源列名（按列名解析）；系统批量候选 + 人工确认；映射真实驱动取值 */
  function srcMapSection(o) {
    if (o.kind === '知识文档') return '';
    if (!R.srcColumns) return '';
    var cols = R.srcColumns(o.id);
    if (!cols.length) return '';
    var fs = R.fieldSrc(o.id), meta = R.fieldSrcMeta(o.id), res = R.resolveFieldSrc(o.id);
    var staleBy = {}; (res.stale || []).forEach(function (s) { staleBy[s.code] = s.col; });
    var ambBy = {}; (res.ambiguous || []).forEach(function (s) { ambBy[s.code] = s.candidates; });
    var list = R.fields(o.id), pv = R.rowsOf(o);
    function samplesOf(i) {
      var out = [];
      for (var k = 0; k < pv.length && out.length < 3; k++) {
        var v = String((pv[k] || [])[i] === undefined ? '' : pv[k][i]).trim();
        if (v) out.push(v.length > 14 ? v.slice(0, 14) + '…' : v);
      }
      return out.join(' / ');
    }
    /* 选项带列号：重名列也能唯一定位（值形如「列号|列名」） */
    var optHtml = function (selIdx, selName) {
      return cols.map(function (c) { var on = (c.index === selIdx && c.name === selName); return '<option value="' + c.index + '|' + esc(c.name) + '"' + (on ? ' selected' : '') + '>' + esc(c.name) + '（列 ' + (c.index + 1) + '）</option>'; }).join('');
    };
    var rows = list.map(function (f, i) {
      var v = fs[f.code];
      var curName = (v && typeof v === 'object') ? v.name : (v !== undefined ? v : (cols[i] ? cols[i].name : ''));
      var curIdx = (v && typeof v === 'object' && v.index !== null && v.index !== undefined) ? Number(v.index) : ((res.map[f.code] !== undefined) ? res.map[f.code] : (cols[i] ? cols[i].index : null));
      var idx = (res.map[f.code] !== undefined) ? res.map[f.code] : i;
      var m = meta[f.code] || {};
      var stt = staleBy[f.code] !== undefined ? '待复核' : (ambBy[f.code] ? '重名歧义·待复核' : (m.status || '自动匹配'));
      /* 失效 / 重名待指定：不静默落到其他列，显式保留原意图并要求重新指定 */
      var bad = staleBy[f.code] !== undefined || !!ambBy[f.code];
      var selHtml = bad
        ? ('<option value="" selected>' + esc((staleBy[f.code] !== undefined ? '已失效：' : '需按列号指定：') + curName + (curIdx === null || curIdx === undefined ? '' : '（列 ' + (curIdx + 1) + '）')) + '</option>' + optHtml(null, null))
        : optHtml(curIdx, curName);
      return '<tr><td><b>' + esc(f.code) + '</b></td>' +
        '<td><select class="dc-ipt sm" data-srcmap="' + esc(f.code) + '" data-id="' + esc(o.id) + '">' + selHtml + '</select></td>' +
        '<td>' + esc(f.type || '—') + '</td><td class="dc-dim">' + esc(samplesOf(idx) || '—') + '</td>' +
        '<td class="dc-dim">' + esc(f.source || (f.manual ? '人工修正' : '文件表头 + 类型推断')) + '</td>' +
        '<td><span class="dc-b ' + (stt === '已确认' ? 'ok' : (stt === '自动匹配' ? 'warn' : 'bad')) + '">' + esc(stt) + '</span></td>' +
        '<td><button class="dc-text-btn" data-act="srcmap-confirm" data-id="' + esc(o.id) + '" data-code="' + esc(f.code) + '">确认</button></td></tr>';
    }).join('');
    return '<details class="dc-adv"' + ((res.stale || []).length ? ' open' : '') + '><summary>来源字段映射（' + list.length + ' 个字段：目标字段 ← 源列）</summary>' +
      '<div class="dc-dim dc-pad">字段识别回答「这列可能表示什么」；来源字段映射回答「这个字段实际从哪取值」。系统批量给候选：唯一可靠的同名列自动匹配，需人工确认的会标出；未采纳的猜测不作为已确认事实。</div>' +
      '<table class="dc-t compact"><thead><tr><th>目标字段</th><th>源列（原名 / 位置）</th><th>类型</th><th>样例</th><th>匹配依据</th><th>状态</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' +
      ((res.stale || []).length ? '<div class="dc-prop-warn">以下映射已失效（源列不存在，或结构 / 候选列集合已变化，无法证明仍是原列）：不会自动改取其他列，请重新指定；未解决会阻断发布：' + esc(res.stale.map(function (s) { return s.code + ' ← ' + s.col + '（' + s.why + '）'; }).join('、')) + '</div>' : '') +
      ((res.ambiguous || []).length ? '<div class="dc-prop-warn">以下映射在源列中重名、无法唯一定位，需按「列号」指定（未解决会阻断发布）：' + esc(res.ambiguous.map(function (s) { return s.code + ' ← ' + s.col + '（候选列 ' + s.candidates.map(function (i) { return i + 1; }).join('/') + '）'; }).join('、')) + '</div>' : '') +
      (function () {
        var mt = S.multiTableCheck ? S.multiTableCheck(o.id) : null; if (!mt) return '';
        var lines = (mt.notes || []).concat(mt.info || []);
        if (!lines.length) return '';
        return '<div class="dc-dim dc-pad">多表 / 语言限定（' + (mt.block ? '有取值歧义，阻断发布' : (mt.risk ? '待核对' : '仅提示')) + '）：' + esc(lines.join('；')) + '</div>';
      })() +
      '<div class="dc-row"><button class="dc-secondary sm" data-act="srcmap-adopt" data-id="' + esc(o.id) + '">确认无歧义的自动匹配项</button>' +
      '<span class="dc-dim">多物理表 / 表间关联需适配器元数据，当前未接通；Excel 为本 Sheet 内列映射，CSV/JSON 按实际列或路径。</span></div></details>';
  }
  function purposeDesc(kind) {
    if (kind === 'master') return '每行一个对象实体，用于判断能支持哪些判断。';
    if (kind === 'txn') return '每行一条业务明细。';
    if (kind === 'org') return '每行一条任职记录，保留适用范围与生效、失效时间。';
    if (kind === 'event') return '每行一条活动记录，用于还原事件流转。';
    if (kind === 'doc') return '知识 / 制度材料，保留原路径，不进入结构化发布。';
    return '用途未确定；确认前不进入后续业务建模。';
  }
  function appliedLimit(o) {
    var b = S.boundary(o.id); var ap = (S.semOf(o.id) || {}).apply;
    if (!ap || !b || b.mode === '全量') return '';
    var pu = S.purposeOf(o.id);
    if (pu.kind === 'event') return '当前边界只包含该条件下的活动（如仅「派工」），无法还原完整工单 / 事件周期。';
    return '当前边界只覆盖该范围内记录，不代表全量；范围变化需重新发布新版本。';
  }
  function purposeSection(o) {
    var pu = S.purposeOf(o.id), hint = S.purposeHint(o.id), id = esc(o.id), df = ST.purposeDraft[o.id] || {};
    var kind = df.kind || pu.kind;
    var grain = (df.grain !== undefined && df.grain !== '') ? df.grain : (pu.grain || '每行一条记录（按解析到的源行）');
    var roles = Object.assign({}, pu.roles || {}, df.roles || {});
    var scope = df.scope !== undefined ? df.scope : (pu.scope || '');
    var eFrom = df.from !== undefined ? df.from : String(pu.effectiveFrom || '').slice(0, 10);
    var eTo = df.to !== undefined ? df.to : String(pu.effectiveTo || '').slice(0, 10);
    var dirty = !!ST.purposeDraft[o.id];
    var opts = S.PURPOSES.map(function (p) { return '<option value="' + p.k + '"' + (p.k === kind ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('');
    var h = '<section class="dc-work-section" id="dcSecPurpose"><div class="dc-work-head"><div><h3>来源用途</h3>' +
      '<span class="dc-work-desc">' + esc(purposeDesc(kind)) + '</span></div>' +
      '<span class="dc-ready-pill ' + (pu.confirmed ? '' : 'warn') + '">' + (pu.confirmed ? '已确认' : ('候选：' + esc(S.purposeName(pu.candidate)))) + (dirty ? ' · 有未保存修改' : '') + '</span></div>';
    h += '<div class="dc-row"><span class="dc-lb">用途类型</span><select class="dc-ipt" data-purpose-kind>' + opts + '</select>' +
      '<button class="dc-secondary sm" data-act="purpose-confirm" data-id="' + id + '">保存并确认</button>' +
      '<button class="dc-text-btn" data-act="purpose-save" data-id="' + id + '">仅存草稿</button></div>';
    h += '<div class="dc-row"><span class="dc-lb">每行粒度</span><input class="dc-ipt" data-purpose-grain value="' + esc(grain) + '" placeholder="如：每行一条记录 / 每个工单一条">' +
      '<span class="dc-lb">标识</span><span class="dc-dim">' + esc(pu.idMode) + (pu.keys.length ? '（' + esc(pu.keys.join(' + ')) + '）' : '（无标识＝未知）') + '</span></div>';
    if (kind === 'org' || kind === 'doc') {
      h += '<div class="dc-row"><span class="dc-lb">适用范围</span><input class="dc-ipt" data-purpose-scope value="' + esc(scope) + '" placeholder="如：服务中心 / 全体供应商">' +
        '<span class="dc-lb">生效</span><input type="date" class="dc-ipt sm" data-purpose-from value="' + esc(eFrom) + '">' +
        '<span class="dc-lb">失效（留空＝至今）</span><input type="date" class="dc-ipt sm" data-purpose-to value="' + esc(eTo) + '"></div>';
    }
    if (kind === 'event') {
      h += '<details class="dc-adv"><summary>事件字段角色（' + S.EV_ROLES.length + ' 项）</summary><div class="dc-purpose-roles"><table class="dc-t compact"><tbody>' +
        S.EV_ROLES.map(function (r) {
          var val = roles[r.key] || '';
          var sel = '<option value="">（未识别＝未知）</option>' + R.fields(o.id).map(function (f) { return '<option value="' + esc(f.code) + '"' + (f.code === val ? ' selected' : '') + '>' + esc(f.code) + '</option>'; }).join('');
          return '<tr><td>' + esc(r.key) + '</td><td><select class="dc-ipt sm" data-evrole="' + esc(r.key) + '">' + sel + '</select></td></tr>';
        }).join('') + '</tbody></table></div></details>';
    }
    var lim = appliedLimit(o);
    if (lim) h += '<div class="dc-prop-warn">' + esc(lim) + '</div>';
    hint.limits.forEach(function (l) { h += '<div class="dc-prop-warn">' + esc(l) + '</div>'; });
    h += '<div class="dc-dim dc-pad">平台获知时间（本对象接入批次）：' + esc(pu.platformTime) + '　·　业务发生时间由来源数据决定，平台不代填。' +
      (pu.by ? ('　·　最近维护：' + esc(pu.by) + ' ' + esc(pu.at)) : '') + '</div>';
    h += '<details class="dc-adv"><summary>说明</summary><div class="dc-dim dc-pad">' +
      hint.lines.map(function (l) { return esc(l); }).join('<br>') + '<br>接入阶段只判断每行代表什么与可支持范围，不整合多来源、不做企业级治理、不写成正式业务对象（这些在后续建模完成）。' +
      (function () {
        var te = S.timeEvidence ? S.timeEvidence(o.id) : null; if (!te) return '';
        var hit = te.hits.length ? te.hits.map(function (x) { return x.code + '（' + x.group + (x.blank ? '，空 ' + x.blank : '') + '）'; }).join('、') : '无';
        return '<br>过程记录判断（规则 ' + esc(te.ruleVersion) + '）：命中时间字段 ' + esc(hit) + '。' + te.notes.map(function (n) { return esc(n); }).join('；') +
          '<br>角色修正（有依据时）：' + te.hits.map(function (x) {
            return '<label class="dc-role-fix"><span>' + esc(x.code) + '</span><select class="dc-ipt sm" data-timerole="' + esc(x.code) + '">' +
              ['', '业务发生时间', '计划日期', '记录时间', '导入时间', '未分类时间'].map(function (g) { return '<option value="' + g + '"' + ((g && g === x.group && x.manual) ? ' selected' : '') + '>' + (g || ('（按规则：' + x.group + '）')) + '</option>'; }).join('') +
              '</select></label>';
          }).join('') +
          '<button class="dc-small-btn" data-act="timerole-save" data-id="' + esc(o.id) + '">保存角色并重新检查</button>' +
          (te.hits.some(function (x) { return x.manual; }) ? '<button class="dc-text-btn" data-act="timerole-clear" data-id="' + esc(o.id) + '">清除人工角色</button>' : '') +
          '<br>依据：' + esc(te.hits.map(function (x) { return x.code + '=' + (x.basis || '—'); }).join('；')) +
          '<br>候选推断为规则式（当前未接大模型），不向外发送业务数据。';
      })() + '</div></details>';
    return h + '</section>';
  }

  /* 人工补充（任务01·③）：来源观察与人工解释分开保存，支持修订留痕 */
  function notesSection(o) {
    var id = esc(o.id), list = S.notes(o.id), nd = ST.noteDraft[o.id] || {};
    var h = '<section class="dc-work-section" id="dcSecNotes"><div class="dc-work-head"><div><h3>人工补充</h3>' +
      '<span class="dc-work-desc">只记录你补充的说明，不覆盖解析事实。</span></div>' +
      '<span class="dc-ready-pill ' + (list.length ? '' : 'warn') + '">' + (list.length ? list.length + ' 条' : '暂无') + '</span></div>';
    h += '<details class="dc-adv"' + ((nd.text || '').length ? ' open' : '') + '><summary>＋ 添加补充</summary>' +
      '<div class="dc-row"><input class="dc-ipt" id="dcNoteText" value="' + esc(nd.text || '') + '" placeholder="补充内容，例如：该字段线下口头确认由调度员维护">' +
      '<input class="dc-ipt sm" id="dcNoteEv" value="' + esc(nd.ev || '') + '" placeholder="证据位置（文件 / Sheet / 源行或记录标识）">' +
      '<input class="dc-ipt sm" id="dcNoteScope" value="' + esc(nd.scope || '') + '" placeholder="适用范围（留空＝本对象）">' +
      '<button class="dc-secondary sm" data-act="note-add" data-id="' + id + '">添加补充</button></div>' +
      '<div class="dc-dim dc-pad">补充者按「当前用户（演示，无真实身份系统）」如实记录，不冒充实名。</div></details>';
    if (list.length) h += list.map(function (n) {
      return '<details class="dc-note"><summary><b>' + esc(n.id) + '</b> ' + esc(String(n.text).slice(0, 40)) +
        '<span class="dc-b ' + (n.status === '已确认' ? 'ok' : 'warn') + '">' + esc(n.status) + '</span></summary>' +
        '<div class="dc-row"><span class="dc-lb">内容</span><input class="dc-ipt" data-note-text value="' + esc(n.text) + '"></div>' +
        '<div class="dc-row"><span class="dc-lb">证据位置</span><input class="dc-ipt" data-note-ev value="' + esc(n.evidence) + '"><span class="dc-lb">适用范围</span><input class="dc-ipt sm" data-note-scope value="' + esc(n.scope) + '"></div>' +
        '<div class="dc-row"><span class="dc-lb">状态</span><select class="dc-ipt sm" data-note-status>' + ['未确认', '已确认'].map(function (s) { return '<option' + (s === n.status ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select>' +
        '<span class="dc-dim">' + esc(n.by) + ' · ' + esc(n.at) + (n.hist.length ? (' · 修订 ' + n.hist.length + ' 次') : '') + '</span>' +
        '<button class="dc-small-btn" data-act="note-save" data-id="' + id + '" data-note="' + esc(n.id) + '">保存修订</button>' +
        '<button class="dc-text-btn" style="color:var(--bad)" data-act="note-del" data-id="' + id + '" data-note="' + esc(n.id) + '">删除</button></div>' +
        (n.hist.length ? '<div class="dc-dim dc-pad">修订留痕：' + n.hist.map(function (x) { return esc(x.at + ' ' + String(x.from.text).slice(0, 20) + ' → ' + String(x.to.text).slice(0, 20)); }).join('；') + '</div>' : '') +
        '</details>';
    }).join('');
    return h + '</section>';
  }

  function semSection(o) {
    var fs = S.fieldsWithEdits(o), pend = pendFields(o), id = esc(o.id);
    var manual = fs.filter(function (x) { return x.manual; }).length;
    var keys = R.fields(o.id).filter(function (f) { return f.pk; }).map(function (f) { return f.code; });
    var reasons = new Map();
    fs.forEach(function (x) {
      var method = (x.how || '暂无说明').split('（')[0];
      reasons.set(method, (reasons.get(method) || 0) + 1);
    });
    var basis = Array.from(reasons, function (pair) { return esc(pair[0]) + ' ' + pair[1] + ' 项'; }).join('，');
    var h = '<section class="dc-work-section" id="dcSecSem"><div class="dc-work-head"><div><h3>字段含义</h3>' +
      '<span class="dc-work-desc">共 ' + fs.length + ' 个字段　人工确认 ' + manual + '　待确认 ' + pend.length + '</span></div>' +
      (ST.drawer ? '<button class="dc-text-btn" data-act="focus-open" data-id="' + id + '">维护结构属性</button>' : '') + '</div>' +
      '<div class="dc-row dc-desc-row"><label class="dc-lb" for="dcSum">对象描述</label><textarea rows="2" class="dc-ipt dc-desc-ipt" id="dcSum">' + esc(S.summaryText(o.id)) + '</textarea>' +
      '<button class="dc-text-btn" data-act="sum-save" data-id="' + id + '">保存描述</button></div>' +
      '<div class="dc-sem-tools"><button class="dc-text-btn" data-act="semall" aria-expanded="' + ST.semAll + '">' +
      (ST.semAll ? (pend.length ? '只看待确认' : '收起字段') : '查看全部 ' + fs.length + ' 个字段') + '</button>' +
      '<button class="dc-text-btn" data-act="object-evidence" aria-expanded="false">识别依据</button></div>' +
      '<div class="dc-inline-evidence dc-object-basis"><b>对象识别依据</b><div>来源　' + esc(srcOf(o).name || o.src) + ' / ' + esc(o.location || o.name) +
      '</div><div>结构　' + fs.length + ' 个字段，主键' + (keys.length ? '为 ' + esc(keys.join(' + ')) : '待核对') + '，本次读取 ' + R.rowsOf(o).length + ' 条</div>' +
      '<div>识别方式　' + basis +
      '</div><div>可在单个字段内核对样本、空值率和人工修改记录。</div></div>';
    var shown = ST.semAll ? fs : pend;
    h += srcMapSection(o);
    if (shown.length) h += '<div class="dc-field-list">' + shown.map(function (x) {
      var code = esc(x.code), todo = x.status === '待确认' || x.status === '识别失败';
      var attrs = ' data-id="' + id + '" data-code="' + code + '"';
      var roles = ['', '主键', '主键/关联键', '关联键', '时间字段', '数值字段', '状态字段', '单位字段', '普通属性'];
      if (x.role && roles.indexOf(x.role) < 0) roles.push(x.role);
      return '<details class="dc-field' + (todo ? ' pending' : '') + '"' + (todo ? ' open' : '') + '><summary>' +
        '<strong>' + code + '</strong><span>' + esc(x.cn && x.cn !== x.code ? x.cn + ' · ' : '') + esc(x.role || '未识别') +
        '</span><small>' + esc(x.status) + '</small></summary>' +
        '<div class="dc-field-edit"><label>中文含义<input class="dc-ipt" data-semcn="' + code + '" value="' + esc(x.cn || '') + '"></label>' +
        '<label>字段角色<select class="dc-ipt" data-semrole="' + code + '">' + roles.map(function (rr) { return '<option value="' + esc(rr) + '"' + (rr === x.role ? ' selected' : '') + '>' + esc(rr || '未识别') + '</option>'; }).join('') + '</select></label>' +
        '<label>单位 / 口径<input class="dc-ipt" data-semcal="' + code + '" value="' + esc(x.caliber || '') + '"></label></div>' +
        '<div class="dc-field-actions"><button class="dc-text-btn" data-act="ev" aria-expanded="false"' + attrs + '>字段依据</button>' +
        (x.conf !== '低' && !x.manual ? '<button class="dc-text-btn" data-act="sem-adopt"' + attrs + '>采纳建议</button>' : '') +
        '<button class="dc-small-btn" data-act="sem-save"' + attrs + '>保存</button></div>' +
        '<div class="dc-inline-evidence"></div></details>';
    }).join('') + '</div>';
    return purposeSection(o) + notesSection(o) + h + '</section>';
  }
  function bndSection(o) {
    var b = S.boundary(o.id), pv = S.preview(o.id);
    var dts = dateFields(o), isTime = b.mode === '按时间范围';
    var yr = isTime ? ((/近\s*(\d+)\s*年/.exec(b.from || '') || [])[1] || '') : '';
    var isAbs = isTime && !yr;
    var objF = (b.filters || []).filter(function (f) { return !/继承自数据源/.test(f.text || ''); });
    var pubF = (b.filters || []).filter(function (f) { return /继承自数据源/.test(f.text || ''); });
    var h = '<section class="dc-work-section" id="dcSecBnd"><div class="dc-work-head"><div><div class="dc-work-title"><h3>接入边界</h3></div>' +
      '<span class="dc-work-desc">修改仅影响本次草稿，可撤销。发布后下游才使用新范围。</span></div>' +
      '<span class="dc-ready-pill ' + (S.semOf(o.id).apply ? '' : 'warn') + '">' + (S.semOf(o.id).apply ? '已应用到草稿' : (b.saved ? '已保存' : '系统推荐')) + '</span></div>' +
      '<div class="dc-boundary-options">' + ['全量', '按时间范围', '按条件筛选'].map(function (m) {
        return '<button class="' + (b.mode === m ? 'active' : '') + '" data-act="bnd-mode" data-id="' + esc(m) + '"><span>' + m + '</span></button>'; }).join('') + '</div>' +
      '<div class="dc-boundary-current"><span class="dc-boundary-mode">' + esc(bBrief(b)) + ' · 范围预览 ' + (pv ? pv.kept : '—') + ' / ' + (pv ? pv.total : '—') + ' 条</span><span class="dc-boundary-basis">' + esc(b.basis || '系统默认建议') + '</span></div>' +
      (function () {
        var pd = S.previewDetail(o.id, b); if (!pd) return '';
        var h = '<div class="dc-bnd-trans">读取 <b>' + pd.total + '</b> 行 · 纳入 <b>' + pd.kept + '</b> 行 · 排除 <b>' + pd.excluded + '</b> 行' +
          '<span class="dc-dim">（时间基准：' + esc(pd.timeBasis) + '；' + esc(pd.multiCond > 1 ? ('多条件 ' + pd.multiCond + ' 项，同一次过滤、不重复计数') : '单条件过滤') + '；' + esc(pd.sampleLimit) + '）</span>' +
          '<button class="dc-text-btn" data-act="bnd-det" aria-expanded="' + ST.bndDet + '">' + (ST.bndDet ? '收起排除依据' : '查看排除原因与样本') + '</button></div>';
        if (pd.invalid && pd.invalid.length) h += '<div class="dc-prop-warn">失效条件（字段在当前结构中不存在，已阻断发布，请重新选择字段或改回全量）：' + esc(pd.invalid.join('、')) + '</div>';
        if (pd.undecidable) h += '<div class="dc-dim dc-pad">无法判定筛选 ' + pd.undecidable + ' 行（筛选字段取值为空，无法判断是否命中，按「不纳入」处理：纳入 ' + pd.undecidedKept + ' / 排除 ' + pd.undecidedExcluded + '）</div>';
        (pd.completeness || []).forEach(function (c) {
          h += '<div class="dc-dim dc-pad">完整性提示：' + esc(c.field) + ' 缺失 ' + c.missing + ' 行（纳入 ' + c.missingKept + ' / 排除 ' + c.missingExcluded + '）—— 这是数据完整性提示，不是筛选分类；缺失不等于零，也不用来源记录时间替代。</div>';
        });
        if (ST.bndDet) h += '<div class="dc-bnd-det">' +
          (pd.reasons.length ? pd.reasons.map(function (r) { return '<div><span class="dc-dim">按条件剔除：</span>' + esc(r.text) + '　<b>' + r.count + '</b> 行</div>'; }).join('') : '<div class="dc-dim">未设置条件，全部纳入。</div>') +
          '<div class="dc-dim dc-pad">各条件分别统计、不重复计入合计；合计排除 ' + pd.excluded + ' 行。</div>' +
          (pd.samples.length ? '<table class="dc-t compact"><thead><tr>' + pd.head.slice(0, 6).map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' + pd.samples.map(function (row) { return '<tr>' + row.slice(0, 6).map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table><div class="dc-dim dc-pad">以上为被排除记录的样例（最多 5 行，可核验排除原因）。</div>' : '') +
          '</div>';
        return h;
      })() +
      '<div class="dc-row dc-bnd-act">' +
        (!S.semOf(o.id).apply && pv && pv.kept < pv.total ? '<button class="dc-secondary sm" data-act="bnd-apply" data-id="' + esc(o.id) + '">应用到草稿（' + pv.kept + ' / ' + pv.total + ' 条）</button><span class="dc-dim">当前仅为推荐，草稿仍保留全量 ' + pv.total + ' 条</span>' : '') +
        (S.semOf(o.id).apply ? '<span class="dc-dim">草稿包含 ' + (pv ? pv.kept : '—') + ' 条</span><button class="dc-text-btn" data-act="bnd-off" data-id="' + esc(o.id) + '">改回全量</button>' : '') +
      '</div>' +
      (isTime ? '<div class="dc-row"><span class="dc-lb">基准日期</span>' +
        (dts.length ? '<select class="dc-ipt" data-chg="tf" data-id="' + esc(o.id) + '">' + dts.map(function (c) { return '<option' + (c === b.timeField ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' : '<span class="dc-b bad">无可用时间字段</span>') +
        '<span class="dc-lb">范围</span><select class="dc-ipt" data-chg="range" data-id="' + esc(o.id) + '">' +
        [['1', '近 1 年'], ['2', '近 2 年'], ['3', '近 3 年'], ['custom', '自定义']].map(function (x) { var on = x[0] === 'custom' ? isAbs : yr === x[0]; return '<option value="' + x[0] + '"' + (on ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></div>' +
        (isAbs ? '<div class="dc-row"><span class="dc-lb">起</span><input type="date" class="dc-ipt" data-chg="from" data-id="' + esc(o.id) + '" value="' + esc(String(b.from).trim().slice(0, 10)) + '"><span class="dc-lb">止（留空=至今）</span><input type="date" class="dc-ipt" data-chg="to" data-id="' + esc(o.id) + '" value="' + esc(/^\d{4}-\d{2}-\d{2}$/.test(String(b.to || '').trim()) ? String(b.to).trim().slice(0, 10) : '') + '"></div>' : '') : '') +
      ((b.mode === '按条件筛选' || objF.length || pubF.length) ? '<div class="dc-conds">' +
        pubF.map(function (f) { return '<span class="dc-cond inh" title="数据源公共条件，在来源整页维护">' + esc(f.text || (f.field + ' ' + f.op + ' ' + f.value)) + '</span>'; }).join('') +
        objF.map(function (f, i) { return '<span class="dc-cond">' + esc(f.text || (f.field + ' ' + f.op + ' ' + f.value)) + '<button class="dc-x" data-act="cond-del" data-id="' + esc(o.id) + '" data-i="' + i + '" aria-label="删除条件">×</button></span>'; }).join('') + '</div>' : '') +
      ((isTime || b.mode === '按条件筛选') ? '<div class="dc-row"><select class="dc-ipt" id="dcCondF">' + R.fields(o.id).map(function (f) { return '<option value="' + esc(f.code) + '">' + esc(f.code) + '</option>'; }).join('') + '</select>' +
        '<select class="dc-ipt sm" id="dcCondOp">' + ['in', 'notin', 'eq', 'ne', 'gt', 'lt'].map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select>' +
        '<input class="dc-ipt" id="dcCondV" placeholder="值，多个用英文逗号分隔"><button class="dc-secondary sm" data-act="cond-add" data-id="' + esc(o.id) + '">添加条件</button></div>' +
        '<div class="dc-row"><input class="dc-ipt" id="dcNl" placeholder="用一句话描述接入要求，如：只接入近两年已过账的记录，排除作废" value="' + esc(ST.nl) + '"><button class="dc-secondary sm" data-act="nl-run" data-id="' + esc(o.id) + '">转成条件</button></div>' +
        (ST.nlRes ? '<div class="dc-nlres">' + (ST.nlRes.applied.length ? '<ul>' + ST.nlRes.applied.map(function (x) { return '<li>' + esc(x.text) + '</li>'; }).join('') + '</ul>' : '') +
          (ST.nlRes.unmatched.length ? '<div class="dc-prop-warn">' + ST.nlRes.unmatched.map(function (x) { return esc(x); }).join('<br>') + '</div>' : '') +
          '<div class="dc-row"><button class="dc-primary sm" data-act="nl-apply" data-id="' + esc(o.id) + '">采纳这些条件</button><span class="dc-dim">规则式解析（未接大模型），采纳后更新草稿</span></div></div>' : '') : '') +
      '<div class="dc-row dc-foot"><button class="dc-text-btn" data-act="pv">' + (ST.pv ? '收起预览' : '预览数据（前 10 行）') + '</button>' +
      (b.saved ? '<button class="dc-text-btn" data-act="bnd-reset" data-id="' + esc(o.id) + '">恢复默认范围</button>' : '') + '</div>' +
      (ST.pv && pv ? '<table class="dc-t compact"><thead><tr>' + pv.head.slice(0, 7).map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        pv.samples.slice(0, 10).map(function (row) { return '<tr>' + row.slice(0, 7).map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>' +
        '<div class="dc-dim dc-pad">' + esc(pv.note) + ' · 耗时 ' + pv.ms + ' ms · 预览与生效共用同一过滤实现</div>' : '') +
      '</section>';

    return h;
  }

  /* ---------------- 数据发布（版本 / 可用性 / 追溯） ---------------- */
  function pubSection(o) {
    if (!global.DP) return '';
    var ps = DP.state(o.id), av = DP.avail(o.id), vs = DP.versions(o.id), cur = DP.current(o.id);
    var blocked = ps.key !== 'pub' && av.errors > 0;
    var tone = blocked ? 'bad' : (ps.key === 'stale' ? 'warn' : ps.tone || 'ok');
    var h = '<section class="dc-work-section" id="dcSecPub"><div class="dc-work-head"><div><div class="dc-work-title"><h3>' + (ps.key === 'pub' ? '当前版本' : '发布前检查') + '</h3></div>' +
      '<span class="dc-work-desc">' + (ps.key === 'pub' ? '已发布 ' + cur.count.toLocaleString() + ' 条，下游按此版本取数。' : '本次草稿 ' + DP.draftRows(o.id).length.toLocaleString() + ' 条。发布后下游按新版本取数，历史版本保留。') + '</span></div>' +
      '<span class="dc-ready-pill ' + (tone === 'ok' ? '' : tone) + '">' + esc(blocked ? '暂不可发布' : ps.label) + (cur ? ' · ' + esc(cur.id) : '') + '</span></div>';
    if (ps.key === 'doc') return h + '<div class="dc-pub-note">知识文档只参与语义检索与知识图谱，不进入结构化数据发布；如需结构化分析，请接入对应的明细数据对象。</div></section>';
    h += '<ul class="dc-avail">' + av.items.map(function (x) {
      return '<li class="' + (x.level === 'ok' ? 'ok' : (x.level === 'warn' ? 'warn' : 'error')) + '"><i></i><b>' + esc(x.label) + '</b><span>' + esc(x.note) + '</span></li>';
    }).join('') + '</ul>';
    h += '<div class="dc-row dc-pub-act">' +
      (cur && ps.key === 'pub' ? '<span class="dc-dim">当前版本 ' + esc(cur.id) + ' 已是最新，修改字段、范围或数据后可发布新版本</span>' :
        (av.errors ? '<button class="dc-secondary sm" data-act="workflow-step" data-index="0">返回处理</button>' :
          '<button class="dc-primary sm" data-act="pub" data-id="' + esc(o.id) + '">' + (ST.pubWarn === o.id ? '已了解提醒，确认发布' : (cur ? '发布新版本' : '发布数据版本')) + '</button>') +
        '<span class="dc-dim">' + (av.status === '阻断' ? '存在阻断项，先处理再发布' : (av.status === '提醒' ? '有 ' + av.warns + ' 项提醒，发布前需确认' : '可用性检查通过')) + '</span>') + '</div>';
    if (vs.length) {
      h += '<div class="dc-ver-list"><div class="dc-ver-h">版本记录（' + vs.length + '）</div>' +
        vs.map(function (v) {
          return '<div class="dc-ver' + (v.id === (cur || {}).id ? ' cur' : '') + '"><span class="dc-ver-id">' + esc(v.id) + '</span>' +
            '<span class="dc-ver-at">' + esc(v.at) + '</span><span class="dc-ver-n">' + v.count.toLocaleString() + ' 条</span>' +
            '<span class="dc-ver-av ' + (v.avail.status === '通过' ? 'ok' : (v.avail.status === '提醒' ? 'warn' : 'bad')) + '">' + esc(v.avail.status) + '</span>' +
            '<button class="dc-text-btn" data-act="pub-detail" data-id="' + esc(o.id) + '" data-ver="' + esc(v.id) + '">' + (ST.pubTrace === v.id ? '收起' : '版本详情') + '</button>' +
            '<button class="dc-text-btn" style="color:var(--bad)" data-act="ver-del" data-id="' + esc(o.id) + '" data-ver="' + esc(v.id) + '">删除</button></div>' +
            (ST.pubTrace === v.id ? '<div class="dc-ver-detail">' + verDetail(v) + '</div>' : '');
        }).join('') + '</div>';
    }
    h += '<div class="dc-dim dc-pad">发布会保留当前快照，不修改原始数据。</div></section>';
    return h;
  }
  function verDetail(v) {
    var snapshot = v.semantics ? '<details class="dc-ver-fields"><summary>发布时的字段含义（' + v.semantics.fields.length + '）</summary>' +
      '<p>' + esc(v.semantics.description) + '</p>' + v.semantics.fields.map(function (x) {
        return '<div><b>' + esc(x.code) + '</b><span>' + esc([x.meaning, x.role, x.caliber].filter(Boolean).join(' · ')) + '</span></div>';
      }).join('') + '</details>' : '<div class="dc-dim">此历史版本未记录字段含义。</div>';
    return '<div class="dc-trace"><div><span>来源</span><b>' + esc(v.src.name) + '</b><em>' + esc(v.src.location || '') + '</em></div>' +
      '<div><span>字段</span><b>' + v.fields.length + ' 个</b><em>' + esc(v.fields.slice(0, 6).map(function (f) { return f.code; }).join(' / ') + (v.fields.length > 6 ? ' …' : '')) + '</em></div>' +
      '<div><span>接入边界</span><b>' + esc(v.boundary.text) + '</b><em>' + (v.boundary.applied ? '已生效' : '全量') + '</em></div>' +
      '<div><span>记录数</span><b>' + v.count.toLocaleString() + ' 条</b></div>' +
      '<div><span>可用性</span><b>' + esc(v.avail.status) + '</b><em>' + v.avail.errors + ' 阻断 / ' + v.avail.warns + ' 提醒</em></div>' +
      '<div><span>批次</span><b>' + esc(v.batch) + '</b><em>' + esc(v.by) + ' · ' + esc(v.at) + '</em></div></div>' + snapshot +
      ((v.purpose !== undefined) ? '<details class="dc-ver-fields"><summary>发布时的来源用途</summary>' +
        '<div><b>用途</b><span>' + esc(v.purpose.kindName || v.purpose.kind || '—') + (v.purpose.confirmed ? '（已确认）' : '（草稿）') + '</span></div>' +
        '<div><b>每行粒度</b><span>' + esc(v.purpose.grain || '未记录') + '</span></div>' +
        '<div><b>标识</b><span>' + esc((v.purpose.idMode || '未记录') + ((v.purpose.keys || []).length ? '：' + v.purpose.keys.join(' + ') : '')) + '</span></div>' +
        ((v.purpose.roles || []).length ? '<div><b>事件字段角色</b><span>' + esc(v.purpose.roles.join('；')) + '</span></div>' : '') +
        ((v.purpose.scope || v.purpose.effectiveFrom || v.purpose.effectiveTo) ? '<div><b>适用范围 / 有效期</b><span>' + esc([v.purpose.scope, v.purpose.effectiveFrom, v.purpose.effectiveTo].filter(Boolean).join(' ')) + '</span></div>' : '') +
        '<div><b>平台获知时间（接入批次）</b><span>' + esc(v.purpose.platformTime || v.platformTime || '未记录') + '</span></div>' +
        (v.purpose.by ? '<div><b>用途维护</b><span>' + esc(v.purpose.by + ' · ' + v.purpose.at) + '</span></div>' : '') + '</details>'
        : '<div class="dc-dim">此历史版本未记录来源用途。</div>') +
      ((v.limits && v.limits.length) ? '<details class="dc-ver-fields"><summary>发布时的限制（' + v.limits.length + '）</summary>' + v.limits.map(function (x) { return '<div><b>' + esc(x.label) + '</b><span>' + esc(x.note) + '</span></div>'; }).join('') + '</details>' : '<div class="dc-dim">此历史版本未记录限制项（发布时无提醒）。</div>') +
      ((v.notes && v.notes.length) ? '<details class="dc-ver-fields"><summary>发布时的人工补充（' + v.notes.length + '）</summary>' + v.notes.map(function (n) { return '<div><b>' + esc(n.id) + '</b><span>' + esc(n.text) + '　' + esc(n.by || '') + ' · ' + esc(n.at || '') + (n.evidence ? (' · 证据 ' + esc(n.evidence)) : '') + '</span></div>'; }).join('') + '</details>' : '<div class="dc-dim">此历史版本未记录人工补充。</div>') +
      (function () { var d = (global.DP && DP.diff) ? DP.diff(v.obj, v.id) : null; if (!d) return '';
        if (d.first) return '<div class="dc-dim dc-pad">首个发布版本，无上一版本可比。</div>';
        return '<details class="dc-ver-fields" open><summary>与上一版本（' + esc(d.prev.id) + '）的差异</summary>' +
          d.items.map(function (x) { return '<div><b>' + esc(x.kind) + '</b><span>' + esc(x.from) + ' → ' + esc(x.to) + '</span></div>'; }).join('') +
          ((d.refs && d.refs.length) ? ('<div class="dc-dim">仍被引用：' + d.refs.map(function (r) { return esc(r.name + '（' + r.id + '）'); }).join('、') + '（删除该版本会被阻止）</div>') : '') + '</details>'; })();
  }

  /* ---------------- 对象整页焦点（四区同屏 + 吸顶分区导航） ---------------- */
  function focusView(o) {
    var src = srcOf(o), rf = R.fields(o.id), fs = S.fieldsWithEdits(o), r = issuesOf(o);
    var pend = pendFields(o), b = S.boundary(o.id), pv = S.preview(o.id);
    var bad = r.state === 'bad';
    var pkCodes = rf.filter(function (f) { return f.pk; }).map(function (f) { return f.code; });
    var h = '<div class="dc-canvas"><div id="dcFocusWrap">' +
      '<button class="dc-focus-back" data-act="' + (ST.fromDrawer ? 'open' : 'back') + '" data-id="' + esc(o.id) + '">← 返回' + (ST.fromDrawer ? '字段与范围' : '数据接入') + '</button>' +
      '<div class="dc-focus-src"><span class="dc-dim">数据接入 / ' + esc(src.name || o.src) + ' / 字段维护</span>' +
      (o.mock ? '<span class="dc-b">MOCK 适配器</span>' : '<span class="dc-b ok">真实解析</span>') + '</div>' +
      '<nav class="dc-jumpnav"><button data-act="jump" data-target="dcSecSem">字段含义</button><button data-act="jump" data-target="dcSecAttr">结构属性</button><button data-act="focus-pub" data-id="' + esc(o.id) + '">前往检查</button></nav>' +
      '<section class="dc-focus-head"><div class="dc-focus-title-row"><div><h2 class="dc-focus-title">' + esc(o.name) + '</h2><span class="dc-focus-subtitle">' + esc(o.location) + '</span></div>' +
      '<span class="dc-ready-pill ' + (bad ? 'bad' : (r.state === 'todo' ? 'warn' : '')) + '">' + (bad ? esc(o.parseState) : (r.state === 'todo' ? r.items.length + ' 项待处理' : esc(DP.state(o.id).label))) + '</span></div>' +
      '<div class="dc-focus-meta"><div class="dc-meta-item"><span class="dc-meta-label">字段</span><span class="dc-meta-value">' + rf.length + ' 个</span></div>' +
      '<div class="dc-meta-item"><span class="dc-meta-label">演示记录</span><span class="dc-meta-value">' + R.rowsOf(o).length + ' 条</span></div>' +
      '<div class="dc-meta-item"><span class="dc-meta-label">来源用途</span><span class="dc-meta-value">' + esc(S.purposeName(S.purposeOf(o.id).kind)) + (S.purposeOf(o.id).confirmed ? '' : '（候选）') + '</span></div>' +
      '<div class="dc-meta-item"><span class="dc-meta-label">最近解析</span><span class="dc-meta-value">' + esc(o.lastParseAt || '—') + '</span></div></div></section>' +
      '<div class="dc-ai-summary"><span class="dc-ai-mark">AI</span><div class="dc-ai-summary-text"><b>' +
        (bad ? '来源解析未完成，先处理权限或连接问题' : (r.state === 'todo' ? '系统已完成大部分维护，只剩 ' + r.items.length + ' 项需要你决定' : '已识别字段，请核对本次结构属性')) +
        '</b><span>' + esc(bad ? (o.parseNote || o.parseState) : S.summaryText(o.id)) + '</span></div>' +
        (r.state === 'todo' ? '<button class="dc-primary" data-act="decide-object" data-id="' + esc(o.id) + '">处理 ' + r.items.length + ' 项决策</button>' : '') + '</div>';
    if (bad) return h + '<div class="dc-demo-note"><span>解析未完成的对象不参与维护与下游接入。</span></div></div></div>';

    h += semSection(o);
    /* 02 属性 */
    var attrIssues = r.items.filter(function (i) { return i.kind === 'attr'; });
    h += '<section class="dc-work-section" id="dcSecAttr"><div class="dc-work-head"><div><div class="dc-work-title"><h3>结构属性</h3></div>' +
      '<span class="dc-work-desc">类型 / 主键 / 必填已自动推断；修改保存到草稿，发布后供下游使用，原始解析保留可恢复。</span></div>' +
      '<span class="dc-ready-pill ' + (attrIssues.length ? 'warn' : '') + '">' + (attrIssues.length ? attrIssues.length + ' 项待处理' : '主键 ' + (pkCodes.join('/') || '—')) + '</span></div>' +
      '<table class="dc-t compact"><thead><tr><th>字段</th><th>数据类型</th><th>主键</th><th>必填</th><th>单位 / 口径</th></tr></thead><tbody>' +
      rf.map(function (f) {
        var sem = fs.filter(function (x) { return x.code === f.code; })[0] || {};
        return '<tr><td><code>' + esc(f.code) + '</code>' + (f.manual ? '<span class="dc-b warn">人工</span>' : '') + '</td>' +
          '<td><select class="dc-ipt sm" data-at-type="' + esc(f.code) + '">' + ['字符', '数值', '日期', '枚举', '布尔'].map(function (t) { return '<option' + (t === f.type ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></td>' +
          '<td><input type="checkbox" data-at-pk="' + esc(f.code) + '"' + (f.pk ? ' checked' : '') + ' aria-label="主键"></td>' +
          '<td><input type="checkbox" data-at-req="' + esc(f.code) + '"' + (f.req ? ' checked' : '') + ' aria-label="必填"></td>' +
          '<td class="dc-dim">' + esc(sem.caliber || '—') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<div class="dc-row dc-foot"><button class="dc-primary sm" data-act="attr-save" data-id="' + esc(o.id) + '">保存属性修改</button>' +
      (R.manualCount(o.id) ? '<button class="dc-secondary sm" data-act="attr-restore" data-id="' + esc(o.id) + '">恢复自动解析</button>' : '') +
      '<span class="dc-dim">只保存有变化的字段</span></div></section>';


    return h + '</div></div>';
  }

  /* ---------------- 来源整页（管理动作收在这里） ---------------- */
  function sbChips(sb) {
    return '<div class="dc-conds dc-sb-chips"><span class="dc-cond inh">工厂：' + esc((sb.orgs.plant || []).join(' / ') || '不限') + '</span>' +
      '<span class="dc-cond inh">公司 / 账套：' + esc((sb.orgs.company || []).join(' / ') || '不限') + '</span>' +
      '<span class="dc-cond inh">排除已作废：' + (sb.excludeVoided ? '是' : '否') + '</span></div>';
  }
  function cfgField(k, label, val, ph) {
    return '<label class="dc-cfg-f"><span>' + esc(label) + '</span><input class="dc-ipt" data-cfg="' + esc(k) + '" value="' + esc(val == null ? '' : String(val)) + '" placeholder="' + esc(ph || '') + '"></label>';
  }
  function cfgEditor(s) {
    var c = s.config || {}, h = '<div class="dc-cfg-grid">';
    h += cfgField('name', '数据源名称', s.name, '');
    h += cfgField('desc', '描述', s.desc, '一句话说明这个来源装什么');
    if (s.type === '本地文件') {
      h += cfgField('config.folder', '文件夹 / 文件', c.folder, '如 v0.20/demo-data');
      h += cfgField('config.exts', '识别格式（逗号分隔）', (c.exts || []).join(','), 'xlsx,csv,json,md');
    } else if (s.type === '外围系统') {
      h += cfgField('config.host', '主机 / 地址', c.host, '如 sap-demo.内网');
      h += cfgField('config.client', 'Client', c.client, '800');
      h += cfgField('config.sysnr', '系统编号', c.sysnr, '00');
      h += cfgField('config.user', '账号', c.user, '演示账号');
      h += cfgField('config.conn', '连接方式', c.conn, 'RFC / OData');
      h += cfgField('config.modules', '业务模块（逗号分隔）', (c.modules || []).join(','), 'MM,PP,WM');
    } else {
      h += cfgField('config.base', '基础地址', c.base, 'https://api.example.com/v1');
      h += cfgField('config.auth', '认证方式', c.auth, 'Bearer Token');
      h += cfgField('config.method', '请求方法', c.method, 'GET');
      h += cfgField('config.headers', '请求头', c.headers, 'Accept: application/json');
    }
    return h + '</div><div class="dc-row dc-foot"><button class="dc-primary sm" data-act="cfg-save" data-id="' + esc(s.id) + '">保存连接配置</button>' +
      '<span class="dc-dim">保存后原有解析结果保留；位置或账号变了建议重新解析。凭据由平台密钥库托管，原型不存真实凭据。</span></div>';
  }
  function srcView(s) {
    var objs = R.objects().filter(function (o) { return o.src === s.id; });
    var sb = S.srcBound(s.id);
    var canGrant = objs.some(function (o) { return o.parseState === '无法访问'; });
    var nl = ST.sbNl && ST.sbNl.src === s.id ? ST.sbNl : null;
    var acts = '<div class="dc-src-bar"><div class="dc-src-actions">' +
      (canGrant ? '<button class="dc-primary sm" data-act="src-grant" data-id="' + esc(s.id) + '">补齐权限并重解析</button>' : '<span class="dc-dim">解析入口收在「⋯ → 重新解析」（单源保留一个入口）</span>') +
      '</div><span class="dc-sp"></span><span class="dc-ready-pill ' + (s.enabled ? '' : 'warn') + '">' + (s.enabled ? '启用' : '停用') + ' · ' + esc(s.parseState) + '</span>' +
      '<button class="dc-more-btn" data-act="src-more" data-id="' + esc(s.id) + '" aria-label="更多操作" title="更多操作">⋯</button></div>';
    return '<div class="dc-canvas"><button class="dc-focus-back" data-act="back-canvas">← 返回数据接入</button>' +
      '<section class="dc-focus-head">' + acts +
      '<div class="dc-focus-title-row"><div><h2 class="dc-focus-title">' + esc(s.name) + '</h2><span class="dc-focus-subtitle">' + esc(s.type + ' · ' + (s.system || '—') + (s.desc ? ' · ' + s.desc : '')) + '</span></div></div>' +
      '<div class="dc-focus-meta"><div class="dc-meta-item"><span class="dc-meta-label">适配器</span><span class="dc-meta-value">' + (s.mock ? 'MOCK（非真实连接）' : '前端真实解析') + '</span></div>' +
      '<div class="dc-meta-item"><span class="dc-meta-label">对象</span><span class="dc-meta-value">' + objs.length + ' 个</span></div>' +
      '<div class="dc-meta-item"><span class="dc-meta-label">最近解析</span><span class="dc-meta-value">' + esc(s.lastParseAt || '—') + '</span></div></div>' +
      (function () {
        var lg = (R.parseLog ? R.parseLog() : []).filter(function (e) { return e.src === s.id; })[0];
        if (!lg || !((lg.reparsed || []).length || (lg.valueOnly || []).length)) return '';
        return '<div class="dc-dim dc-pad">最近批次增量：重解析 ' + (lg.reparsed || []).length + ' 个' + ((lg.reparsed || []).length ? ('（' + esc((lg.reparsed || []).map(function (y) { return y.name + '·' + y.kind; }).join('、')) + '）') : '') + '；仅值更新 ' + (lg.valueOnly || []).length + '；未触碰 ' + (lg.untouched || []).length + '</div>';
      })() +
      (s.parseNote ? '<div class="dc-prop-warn">' + esc(s.parseNote) + '</div>' : '') + '</section>' +
      /* 01 公共接入边界：自然语言定义（规则式解析，先预览再应用） */
      '<section class="dc-work-section"><div class="dc-work-head"><div><div class="dc-work-title"><span class="dc-work-index">01</span><h3>公共接入边界</h3></div><span class="dc-work-desc">用一句话定义这个来源下所有对象的公共约束；对象继承适用条件，可追加筛选。</span></div></div>' +
      sbChips(sb) +
      '<div class="dc-nlbox"><span class="dc-ai-mark">AI</span><textarea class="dc-ipt dc-nltext" id="sbNl" rows="3" placeholder="直接说，例如：只接入工厂 1000、2000，并排除已作废单据">' + esc(nl ? nl.text : '') + '</textarea></div>' +
      '<div class="dc-row"><button class="dc-primary sm" data-act="sb-nl" data-id="' + esc(s.id) + '">解析这句话</button>' +
      '<button class="dc-text-btn" data-act="sb-nl-clear" data-id="' + esc(s.id) + '">清空公共约束</button>' +
      '<span class="dc-dim">规则式解析（未接大模型）：只把能识别的部分转成约束，识别不到会如实说明</span></div>' +
      (nl ? '<div class="dc-nlres"><div class="dc-nlres-head">识别结果' + (nl.parsed.applied.length ? '（确认后才生效）' : '') + '</div>' +
        (nl.parsed.applied.length ? '<div class="dc-conds">' + nl.parsed.applied.map(function (x) { return '<span class="dc-cond">' + esc(x.text) + '</span>'; }).join('') + '</div>' : '') +
        (nl.parsed.unmatched.length ? '<div class="dc-prop-warn">' + nl.parsed.unmatched.map(esc).join('<br>') + '</div>' : '') +
        (nl.parsed.applied.length ? '<div class="dc-row"><button class="dc-primary sm" data-act="sb-nl-ok" data-id="' + esc(s.id) + '">应用到 ' + objs.length + ' 个数据对象</button><button class="dc-secondary sm" data-act="sb-nl-cancel">取消</button></div>' : '<div class="dc-row"><button class="dc-text-btn" data-act="sb-nl-cancel">知道了</button></div>') +
        '</div>' : '') +
      '</section>' +
      /* 02 连接配置：可编辑 */
      '<section class="dc-work-section"><div class="dc-work-head"><div><div class="dc-work-title"><span class="dc-work-index">02</span><h3>连接配置</h3></div><span class="dc-work-desc">改完直接保存；改的是连接参数，不动已解析的对象与边界。</span></div><span class="dc-ready-pill">' + esc(s.type) + '</span></div>' +
      cfgEditor(s) + '</section>' +
      '<section class="dc-work-section"><div class="dc-work-head"><div><div class="dc-work-title"><span class="dc-work-index">03</span><h3>关联对象（' + objs.length + '）</h3></div></div></div>' +
      (objs.length ? '<table class="dc-t compact"><thead><tr><th>对象</th><th>字段</th><th>就绪</th></tr></thead><tbody>' +
        objs.map(function (o) { var r = issuesOf(o); return '<tr><td>' + esc(o.name) + '</td><td class="dc-num">' + R.fields(o.id).length + '</td><td>' + (r.state === 'ready' ? '<span class="dc-b ok">就绪</span>' : r.state === 'todo' ? '<span class="dc-b warn">待处理 ' + r.items.length + '</span>' : '<span class="dc-b bad">解析未完成</span>') + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="dc-dim dc-pad">尚未解析出对象。</div>') + '</section>' +
      (function () {
        var logs = (R.parseLog() || []).filter(function (l) { return l.src === s.id; });
        return '<section class="dc-work-section"><div class="dc-work-head"><div><div class="dc-work-title"><span class="dc-work-index">04</span><h3>接入批次（' + logs.length + '）</h3></div><span class="dc-work-desc">批次记录一次解析任务的时间、状态与发现对象；删除批次只清理记录，不会静默删除已解析对象。</span></div></div>' +
          (logs.length ? '<table class="dc-t compact"><thead><tr><th>批次</th><th>时间</th><th>状态</th><th>对象数</th><th>说明</th><th style="width:70px">操作</th></tr></thead><tbody>' +
            logs.map(function (l) {
              return '<tr><td class="attr">' + esc(l.id) + '</td><td class="dc-dim">' + esc(l.at) + '</td><td>' + esc(l.status) + '</td><td class="dc-num">' + (l.objects || 0) + '</td><td class="dc-dim">' + esc(l.note || '—') + '</td><td><button class="dc-text-btn" style="color:var(--bad)" data-act="batch-del" data-id="' + esc(l.id) + '">删除</button></td></tr>';
            }).join('') + '</tbody></table>' : '<div class="dc-dim dc-pad">暂无接入批次。</div>') + '</section>';
      })() +
      '<div class="dc-demo-note"><span>解析过程与每步状态在「红绿灯」里看；停用不删数据，删除前检查关联影响。</span></div></div>';
  }

  /* ---------------- 接入草案（锚点一次确认）→ 执行 → 结果面板 ---------------- */
  function openWiz(type, editId) {
    ST.wiz = { type: type || '', editId: editId || '', files: [], busy: false, err: '', errFields: [], nameAuto: false, nameAutoValue: '' };
    if (editId) { var s = R.source(editId); if (s) { ST.wiz.type = s.type; ST.wiz.files = s.files || []; } }
    ST.screen = 'wiz'; paint(false);
  }
  function wizFilesHtml() {
    var fs = (ST.wiz && ST.wiz.files) || [];
    if (!fs.length) return '';
    return '<div class="dc-filelist">' + fs.map(function (f) {
      return '<div class="dc-file' + (f.error ? ' bad' : '') + '"><span>' + esc(f.name) + '</span>' +
        (f.error ? '<span class="dc-dim">解析失败：' + esc(f.error) + '</span>' : '<span class="dc-dim">' + esc(f.kind || '') + ' · ' + ((f.sheets || []).reduce(function (t, y) { return t + (y.rowCount || 0); }, 0)) + ' 行</span>') + '</div>';
    }).join('') + '</div>';
  }
  function wizAuthHtml(cfg) {
    var a = (document.getElementById('wzAuth') || {}).value || (cfg && cfg.auth) || 'API Key';
    if (a === 'API Key') return '<div class="dc-field"><label>API Key *</label><input id="wzKey" value="' + esc((cfg && cfg.key) || '') + '"></div>';
    if (a === 'Bearer Token') return '<div class="dc-field"><label>Token *</label><input id="wzToken" value="' + esc((cfg && cfg.token) || '') + '"></div>';
    if (a === 'Basic Auth') return '<div class="dc-row"><div class="dc-field"><label>用户名 *</label><input id="wzUser" value="' + esc((cfg && cfg.user) || '') + '"></div><div class="dc-field"><label>密码 *</label><input type="password" id="wzPass"></div></div>';
    return '<div class="dc-dim dc-pad">当前认证方式无需额外配置</div>';
  }
  /* 系统建议锚点：草案预填，用户只确认/纠偏（原则2） */
  function wizSug(type) {
    if (type === '外围系统') return { name: 'SAP ERP 生产与采购（新）', host: 'sap-demo.内网', client: '800', sysnr: '00', conn: 'RFC / OData', modules: ['MM', 'SD'] };
    if (type === 'API') return { name: '供应商协同接口（新）', base: 'https://supplier-demo.example.com/v1', auth: 'API Key' };
    return { name: '' };
  }
  function wizStash() {
    var w = ST.wiz; if (!w || !w.type) return;
    var g = function (id) { var e = document.getElementById(id); return e ? e.value : undefined; };
    var d = {};
    ['wzName:name', 'wzDesc:desc', 'wzHost:host', 'wzClient:client', 'wzSysnr:sysnr', 'wzConn:conn', 'wzBase:base', 'wzFolder:folder', 'wzAuth:auth'].forEach(function (p) {
      var kv = p.split(':'), v = g(kv[0]); if (v !== undefined) d[kv[1]] = v;
    });
    w.dom = d;
    var mods = Array.prototype.slice.call(document.querySelectorAll('[data-wzmod]')).filter(function (c) { return c.checked; }).map(function (c) { return c.getAttribute('data-wzmod'); });
    if (document.querySelector('[data-wzmod]')) w.mods = mods;
  }
  function wizView() {
    var w = ST.wiz; if (!w) return canvasView();
    var edit = w.editId ? R.source(w.editId) : null;
    var h = '<div class="dc-canvas"><button class="dc-focus-back" data-act="wiz-cancel">← 返回数据接入</button>';
    if (!w.type) {
      h += '<section class="dc-add-panel"><div class="dc-add-head"><div><span class="dc-add-title">接入一个新来源</span><span class="dc-add-sub">选择来源类型，确认读取范围。</span></div></div>' +
        '<div class="dc-typecards">' + R.SRC_TYPES.map(function (t) {
          return '<button class="dc-typecard" data-act="wiz-type" data-type="' + esc(t.key) + '"><div><b>' + esc(t.key) + '</b><span class="dc-dim">' + esc(t.desc) + '</span></div><span class="dc-open">→</span></button>';
        }).join('') + '</div><div class="dc-dim dc-pad">本地文件在浏览器中读取。系统和 API 使用演示连接。</div></section>';
      return h + '</div>';
    }
    var sug = edit ? null : wizSug(w.type), dom = w.dom || {};
    var cfg = edit ? edit.config : Object.assign({}, R.draft(w.type).config, sug || {});
    if (!edit) {
      ['host', 'client', 'sysnr', 'conn', 'base', 'folder', 'auth'].forEach(function (k) { if (dom[k] !== undefined) cfg[k] = dom[k]; });
      if (w.mods) cfg.modules = w.mods;
    }
    var name = edit ? edit.name : (dom.name !== undefined ? dom.name : (sug ? sug.name : ''));
    var desc = edit ? edit.desc : (dom.desc !== undefined ? dom.desc : '');
    h += '<section class="dc-add-panel"><div class="dc-add-head"><div><span class="dc-add-title">' + (edit ? '修改数据源' : '接入新数据源') + ' · ' + esc(w.type) + '</span>' +
      '<span class="dc-add-sub">检查名称、位置与读取范围。开始接入后，系统将验证配置并自动解析。</span></div>' +
      '<button class="dc-text-btn" data-act="wiz-back">换类型</button></div>' +
      '<div class="dc-field' + ((w.errFields || []).indexOf('wzName') >= 0 ? ' dc-field-err' : '') + '"><label>来源名称 *</label><input id="wzName" class="dc-ipt' + ((w.errFields || []).indexOf('wzName') >= 0 ? ' dc-err' : '') + '" value="' + esc(name) + '" placeholder="选择文件后自动建议，可修改">' +
      ((w.errFields || []).indexOf('wzName') >= 0 ? '<div class="dc-field-msg">必填：请填写来源名称</div>' : '') + '</div>';
    if (w.type === '本地文件') {
      h += '<div class="dc-field' + ((w.errFields || []).indexOf('wzFolder') >= 0 ? ' dc-field-err' : '') + '"><label>来源文件夹 / 文件 *</label><div class="dc-row">' +
        '<input class="dc-ipt' + ((w.errFields || []).indexOf('wzFolder') >= 0 ? ' dc-err' : '') + '" id="wzFolder" value="' + esc(cfg.folder === '（未选择）' ? '' : (cfg.folder || '')) + '" placeholder="选择本机文件夹，或直接选择文件" style="flex:1">' +
        '<button class="dc-secondary sm" data-act="wiz-folder">选择文件夹</button><button class="dc-secondary sm" data-act="wiz-files">选择文件</button>' +
        '<input type="file" id="wzFileIpt" multiple accept=".xls,.xlsx,.csv,.json,.md" style="display:none"></div>' +
        '<div class="dc-dim">支持 xls / xlsx / csv / json / md；浏览器支持时授权读取文件夹，否则直接选文件。上传后保留快照，单表最多展示 2,000 行。重新选取时请包含需要保留的全部文件。</div>' +
        '<div id="wzFileList">' + wizFilesHtml() + '</div></div>';
      if (edit) {
        var keepN = ((edit.files || []).filter(function (f) { return !((w.files || []).some(function (n) { return n.name === f.name; })); }));
        if (keepN.length && !w.dropMissing) h += '<div class="dc-dim dc-pad">未重选的历史文件将保留（不悄悄移除）：<b>' + esc(keepN.map(function (f) { return f.name; }).join('、')) + '</b>　<button class="dc-text-btn" data-act="wiz-drop-missing">改为移除这些文件</button></div>';
        if (w.dropMissing) h += '<div class="dc-prop-warn">已标记：保存时将移除未重选的文件（再次重新选择即可撤销此标记）。</div>';
      }
    } else if (w.type === '外围系统') {
      h += '<div class="dc-field"><label>系统类型 *</label><select id="wzSystem"><option' + ((edit ? edit.system : 'SAP') === 'SAP' ? ' selected' : '') + '>SAP</option><option' + ((edit ? edit.system : '') === '其他系统' ? ' selected' : '') + '>其他系统</option></select></div>' +
        '<div class="dc-row"><div class="dc-field"><label>主机地址 *</label><input id="wzHost" value="' + esc(cfg.host || '') + '" placeholder="如 sap-demo.内网"></div>' +
        '<div class="dc-field"><label>Client *</label><input id="wzClient" value="' + esc(cfg.client || '') + '" placeholder="800"></div>' +
        '<div class="dc-field"><label>系统编号</label><input id="wzSysnr" value="' + esc(cfg.sysnr || '') + '" placeholder="00"></div></div>' +
        '<div class="dc-field"><label>连接方式 *</label><input id="wzConn" value="' + esc(cfg.conn || 'RFC / OData') + '"></div>' +
        '<div class="dc-field"><label>业务模块 *（限定对象发现范围）</label><div class="dc-row">' + R.SAP_MODULES.map(function (m) {
          var on = (cfg.modules || []).indexOf(m.code) >= 0;
          return '<label class="dc-rd"><input type="checkbox" data-wzmod="' + m.code + '"' + (on ? ' checked' : '') + '> ' + m.code + ' ' + m.name + '</label>'; }).join('') + '</div>' +
        '<div class="dc-dim">SAP 不允许无差别扫描全部底层表；演示环境为 MOCK 适配器，结果如实标注。</div></div>';
    } else {
      h += '<div class="dc-field"><label>API 基础地址 *</label><input id="wzBase" value="' + esc(cfg.base || '') + '" placeholder="https://api.example.com/v1"></div>' +
        '<div class="dc-field"><label>认证方式 *</label><select id="wzAuth">' + ['无认证', 'API Key', 'Bearer Token', 'Basic Auth'].map(function (x) { return '<option' + ((cfg.auth || 'API Key') === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></div>' +
        '<div id="wzAuthFields">' + wizAuthHtml(cfg) + '</div><div class="dc-dim">具体接口路径在解析时由适配器发现；演示环境为 MOCK 适配器。</div>';
    }
      h += '<div class="dc-field"><label>来源描述（选填）</label><input id="wzDesc" class="dc-ipt" value="' + esc(desc) + '" placeholder="备注业务用途，可留空"></div>' +
      (w.err ? '<div class="dc-prop-warn">' + esc(w.err) + '</div>' : '') +
      '<div class="dc-add-actions"><button class="dc-secondary" data-act="wiz-cancel">取消</button>' +
      '<button class="dc-primary" data-act="wiz-save"' + (w.busy ? ' disabled' : '') + '>' + (w.busy ? '解析中…' : (edit ? '保存修改' : '开始接入')) + '</button></div>' +
      '<div class="dc-auto-line"><i></i><span>' + (edit ? '修改后建议重新解析' : '保存 → 启用 → 解析一步完成；凭据由密钥库托管，本原型不保存真实账号密码。') + '</span></div></section></div>';
    return h;
  }
  function wizCollect() {
    var w = ST.wiz, g = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
    var cfg = { name: g('wzName'), desc: g('wzDesc'), type: w.type, files: w.files || [] };
    if (w.type === '本地文件') { cfg.system = '本地文件系统'; cfg.config = { folder: g('wzFolder') || '（未选择）', exts: R.LOCAL_EXT.slice() }; }
    else if (w.type === '外围系统') {
      cfg.system = g('wzSystem') || 'SAP';
      var mods = []; document.querySelectorAll('[data-wzmod]').forEach(function (el) { if (el.checked) mods.push(el.dataset.wzmod); });
      cfg.config = { host: g('wzHost'), client: g('wzClient'), sysnr: g('wzSysnr'), conn: g('wzConn'), modules: mods, user: '', password: '' };
    } else {
      cfg.system = 'REST API';
      cfg.config = { base: g('wzBase'), auth: g('wzAuth'), method: 'GET', headers: 'Accept: application/json' };
      if (cfg.config.auth === 'API Key') cfg.config.key = g('wzKey');
      else if (cfg.config.auth === 'Bearer Token') cfg.config.token = g('wzToken');
      else if (cfg.config.auth === 'Basic Auth') { cfg.config.user = g('wzUser'); cfg.config.pass = g('wzPass'); }
    }
    return cfg;
  }
  function wizSave() {
    var w = ST.wiz; if (!w || w.busy) return;
    var cfg = wizCollect();
    var errs = R.validate(cfg);
    if (errs.length) {
      w.err = errs.join('；');
      /* 就地标记缺失必填项，滚动并聚焦首个错误，保留已选文件与其他输入 */
      var ef = [];
      if (!String(cfg.name || '').trim()) ef.push('wzName');
      if (cfg.type === '本地文件' && (!cfg.config.folder || cfg.config.folder === '（未选择）')) ef.push('wzFolder');
      if (cfg.type === '外围系统') { if (!String(cfg.config.host || '').trim()) ef.push('wzHost'); if (cfg.system === 'SAP' && !String(cfg.config.client || '').trim()) ef.push('wzClient'); }
      if (cfg.type === 'API' && !String(cfg.config.base || '').trim()) ef.push('wzBase');
      w.errFields = ef; paint(true);
      var first = ef[0] && document.getElementById(ef[0]);
      if (first) { try { first.focus(); first.scrollIntoView({ block: 'center' }); } catch (e) { } }
      return;
    }
    w.errFields = [];
    w.err = ''; w.busy = true; paint(true);
    setTimeout(function () {
      var id = w.editId, res;
      if (id) {
        /* 重选部分文件不得悄悄移除未选项：默认保留未重选文件快照，除非用户显式移除 */
        var prevSrc = R.source(id) || {}, newNames = (cfg.files || []).map(function (f) { return f.name; });
        var missing = (prevSrc.files || []).filter(function (f) { return newNames.indexOf(f.name) < 0; });
        if (missing.length && !w.dropMissing) { cfg.files = (cfg.files || []).concat(missing); w.keptMissing = missing.map(function (f) { return f.name; }); }
        /* 仅名称 / 描述变化 → 不重新解析（结构与文件未变） */
        var structChanged = JSON.stringify(cfg.files || []) !== JSON.stringify(prevSrc.files || []) || JSON.stringify(cfg.config || {}) !== JSON.stringify(prevSrc.config || {});
        res = R.update(id, cfg); if (res.err) { w.busy = false; w.err = res.err; paint(true); return; }
        if (!structChanged) {
          w.busy = false;
          ST.wiz = null; ST.srcId = id; ST.screen = 'src'; paint(false);
          snack('已保存：仅名称 / 描述变化，未重新解析（文件与结构未变）');
          return;
        }
      }
      else { res = R.add(cfg); if (res.err) { w.busy = false; w.err = res.err; paint(true); return; } id = res.ok; w.editId=id; R.toggle(id, true); }
      var pre = R.preCheck(id);
      if (!pre.ok) { w.busy = false; w.err = '配置已保留，请修正后重试：' + pre.reason; paint(true); return; }
      var rt = DS.task.runParse({ srcIds: [id], trigger: '手动', triggerFrom: '接入草案确认后自动解析' });
      rt.done.then(function (t) {
        if (S.resetCache) S.resetCache();
        w.busy = false;
        ST.result = { srcIds: [id], title: cfg.name || (R.source(id) || {}).name || id, time: nowStr(), taskId: t.id, pr: t.output.detail || [] };
        ST.drawer=''; ST.proposal=null; ST.screen = 'result'; ST.srcIssue = false; ST.wiz = null; paint(false);
      });
    }, 350);
  }
  /* 选择目录 / 文件后建议名称（仅建议，不覆盖人工输入） */
  function suggestSourceName(files, folderName) {
    var ok = (files || []).filter(function (f) { return f && f.name && !f.error; });
    if (folderName) return folderName;
    if (ok.length === 1) return String(ok[0].name).replace(/\.[^.]+$/, '');
    var dirs = {};
    ok.forEach(function (f) { var p = String(f.webkitRelativePath || f.name).split('/'); if (p.length > 1) dirs[p[p.length - 2]] = 1; });
    var ks = Object.keys(dirs); if (ks.length === 1) return ks[0];
    return ok.length ? ('本次接入 ' + ok.length + ' 个文件') : '';
  }
  function applyNameSuggestion(files, folderName) {
    var ni = document.getElementById('wzName'); if (!ni) return;
    var cur = String(ni.value || '').trim();
    var sug = suggestSourceName(files, folderName);
    if (!sug) return;
    /* 仅在空或仍是上一次自动建议时更新，人工输入保持不变 */
    if (!cur || (ST.wiz.nameAuto && cur === ST.wiz.nameAutoValue)) {
      ni.value = sug; ST.wiz.nameAuto = true; ST.wiz.nameAutoValue = sug;
    }
  }
  function wizReadFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    ST.wiz.busy = true; ST.wiz.files = []; paint(true);
    files.reduce(function (prev, file) {
      return prev.then(function () {
        var ext = (file.name.split('.').pop() || '').toLowerCase();
        var read = (ext === 'json' || ext === 'md') ? file.text() : file.arrayBuffer();
        return read.then(function (c) { return R.parseLocalFile(file.webkitRelativePath || file.name, c); })
          .then(function (r) { ST.wiz.files.push(r); })
          .catch(function (e) { ST.wiz.files.push({ name: file.name, error: String((e && e.message) || e) }); });
      });
    }, Promise.resolve()).then(function () {
      ST.wiz.busy = false;
      var el = document.getElementById('wzFolder'); if (el && !el.value) el.value = files.map(function (f) { return f.name; }).join(' / ');
      applyNameSuggestion(ST.wiz.files);
      paint(true);
      snack('已解析 ' + ST.wiz.files.filter(function (f) { return !f.error; }).length + ' 个文件' + (ST.wiz.files.some(function (f) { return f.error; }) ? '，部分失败（见清单）' : ''));
    });
  }
  function wizReadEntries(entries) {
    var usable = entries.filter(function (x) { return /\.(xlsx|xls|csv|json|md)$/i.test(x.name); });
    if (!usable.length) { snack('文件夹内没有可识别文件（xls/xlsx/csv/json/md）'); return; }
    ST.wiz.busy = true; ST.wiz.files = []; paint(true);
    usable.reduce(function (prev, en) {
      return prev.then(function () {
        return en.getFile().then(function (file) {
          var ext = (file.name.split('.').pop() || '').toLowerCase();
          var read = (ext === 'json' || ext === 'md') ? file.text() : file.arrayBuffer();
          return read.then(function (c) { return R.parseLocalFile(file.webkitRelativePath || file.name, c); });
        }).then(function (r) { ST.wiz.files.push(r); })
          .catch(function (err) { ST.wiz.files.push({ name: en.name, error: String((err && err.message) || err) }); });
      });
    }, Promise.resolve()).then(function () { ST.wiz.busy = false; applyNameSuggestion(ST.wiz.files, ST.wiz.folderName); paint(true); snack('文件夹解析完成：' + ST.wiz.files.filter(function (f) { return !f.error; }).length + ' 个文件可用'); });
  }
  function resultObjects() {
    var ids = (ST.result && ST.result.srcIds) || [];
    return R.objects().filter(function (o) { return ids.indexOf(o.src) >= 0; });
  }
  function resultView() {
    var t = ST.result; if (!t) return canvasView();
    var objects = resultObjects(), ds = queueItems(objects.map(function (o) { return o.id; }));
    var fields = 0, ready = 0, issues = 0;
    objects.forEach(function (o) { if (!parseBad(o)) {fields += R.fields(o.id).length; ready++;} else issues++; });
    var failed = objects.filter(function (o) { return parseBad(o); });
    var semDs = ds.map(function(d,i){d.index=i;return d;}).filter(function (d) { return d.x; });
    var previews = semDs.slice(0, 3).map(function (d, i) {
      return '<div class="ax-preview-row"><span class="ax-preview-icon">?</span><div class="ax-preview-text"><span class="ax-preview-main">' + esc(d.o.name) + ' · ' + esc(d.x.code) + '：建议“' + esc(d.x.cn || d.x.code) + '”</span><span class="ax-preview-sub">' + esc(d.x.status) + ' · ' + esc(d.x.conf) + '置信度 · ' + esc(d.x.role || '普通属性') + '</span></div><button class="ax-link" data-act="decide-at" data-index="' + d.index + '">处理</button></div>';
    }).join('');
    var issueRows = failed.map(function (o) {
      return '<div class="ax-preview-row"><span class="ax-preview-icon bad">!</span><div class="ax-preview-text"><span class="ax-preview-main">' + esc(o.name) + ' · 来源解析未完成</span><span class="ax-preview-sub">' + esc(o.parseState) + '，未生成字段，不参与后续接入</span></div><button class="ax-link" data-act="src-issue">查看异常</button></div>' +
        '<div class="ax-source-detail ' + (ST.srcIssue ? 'show' : '') + '"><span>' + esc(o.parseNote || '来源权限或连接异常') + '<br>系统建议：先保留其他可用对象，不阻断本次接入；权限补齐后再重新解析该对象。</span></div>';
    }).join('');
    return '<div class="dc-canvas"><button class="dc-focus-back" data-act="back-canvas">← 返回数据接入</button>' +
      '<section class="ax-result"><div class="ax-result-head"><div><span class="ax-result-eyebrow">本次接入结果</span><span class="ax-result-title">' + esc(t.title) + '</span>' +
      '<span class="ax-result-time">' + esc(t.time) + ' · 解析结果 · 不代表已完成数据同步' + (t.taskId ? ' · 任务 ' + esc(t.taskId) : '') + '</span></div>' +
      '<span class="ax-status ' + (ds.length || issues ? 'warn' : '') + '">' + (ds.length ? ds.length + ' 项待决策' : (issues ? issues + ' 个数据对象异常' : (objects.length?'结构已识别':'未发现对象，请检查范围和权限'))) + '</span></div>' +
      '<div class="ax-summary"><div class="ax-stat"><span class="ax-stat-value">' + objects.length + '</span><span class="ax-stat-label">个数据对象 · ' + ready + ' 个可解析</span></div>' +
      '<div class="ax-stat"><span class="ax-stat-value">' + fields + '</span><span class="ax-stat-label">已发现字段</span></div>' +
      '<div class="ax-stat"><span class="ax-stat-value ' + (ds.length ? 'warn' : '') + '">' + ds.length + '</span><span class="ax-stat-label">需要人工判断</span></div>' +
      '<div class="ax-stat"><span class="ax-stat-value ' + (issues ? 'bad' : '') + '">' + issues + '</span><span class="ax-stat-label">个数据对象解析异常</span></div></div>' +
      '<div class="ax-result-actions">' + (ds.length ? '<button class="ax-primary" data-act="decide-result">处理 ' + ds.length + ' 项决策</button>' : '') +
      '<button class="ax-secondary" data-act="result-objects">查看本次数据对象</button>' +
      (t.taskId ? '<button class="ax-secondary" data-act="tk-view" data-id="' + esc(t.taskId) + '">查看解析过程（红绿灯）</button>' : '') +
      '<span class="ax-result-hint">点击解析过程可查看任务依据</span></div>' +
      (ds.length || issues ? '<div class="ax-decision-preview"><span class="ax-preview-title">只需关注以下事项</span>' + previews + issueRows + '</div>' : '') + '</section>' +
      (function () {
        var lines = (t.pr || []).map(function (x) {
          var rp = (x.reparsed || []), vo = (x.valueOnly || []), un = (x.untouched || []);
          if (!rp.length && !vo.length && !un.length) return '';
          return esc(x.name || x.src) + '：重解析 ' + rp.length + ' 个' + (rp.length ? ('（' + rp.map(function (y) { return y.name + '·' + y.kind; }).join('、') + '）') : '') + '；仅值更新 ' + vo.length + '；未触碰 ' + un.length;
        }).filter(Boolean);
        return lines.length ? '<div class="dc-dim dc-pad">来源内增量：' + lines.join('　') + '</div>' : '';
      })() +
      '<div class="dc-demo-note"><span>' + (t.pr || []).map(function (x) { return esc(x.name || x.src) + '：' + esc(x.status) + (x.mock ? '（MOCK 适配器）' : '（真实解析）'); }).join('　') + '</span></div></div>';
  }

  /* ---------------- 异常决策卡（一次一题） ---------------- */
  function decisionView() {
    if (!ST.queue.length || ST.pos >= ST.queue.length) return completeView();
    var d = ST.queue[ST.pos], o = d.o;
    var pct = Math.round(ST.pos / ST.queue.length * 100);
    var top = '<div class="ax-decision-top"><button class="ax-back" data-act="dec-back">← 返回</button><span class="ax-progress-text">待决策 ' + (ST.pos + 1) + ' / ' + ST.queue.length + '</span></div>' +
      '<div class="ax-progress-track"><div class="ax-progress-fill" style="width:' + pct + '%"></div></div>';
    var card = '';
    if (d.x) {
      var x = d.x, sample = samples(o, x.code), suggestion = x.cn || x.code;
      var rf = R.fields(o.id).filter(function (f) { return f.code === x.code; })[0] || {};
      card = '<section class="ax-decision-card"><span class="ax-decision-context">' + esc(o.name) + ' · ' + esc(o.location) + '</span>' +
        '<h2 class="ax-question">' + esc(x.code) + ' 应如何解释？</h2><div class="ax-question-sub">系统无法充分确认这个字段的业务含义。其他高置信度字段已自动生效，不需要你检查。</div>' +
        '<div class="ax-suggestion"><span class="ax-suggestion-label">AI 建议 · ' + esc(x.conf) + '置信度 · ' + esc(x.status) + '</span><span class="ax-suggestion-value">' + esc(suggestion) + ' · ' + esc(x.role || '普通属性') + '</span>' +
        '<span class="ax-suggestion-reason">' + esc(x.how || '根据字段名、来源位置与样例值推断') + '。采纳后仅修改当前数据对象的贴源语义。</span></div>' +
        '<div class="ax-evidence-grid"><div class="ax-evidence-item"><span class="ax-evidence-label">来源位置</span><span class="ax-evidence-value">' + esc(o.location) + '<br>字段 ' + esc(x.code) + '</span></div>' +
        '<div class="ax-evidence-item"><span class="ax-evidence-label">样例值</span><span class="ax-evidence-value">' + (sample.length ? esc(sample.join(' · ')) : '暂无可用样例') + '</span></div>' +
        '<div class="ax-evidence-item"><span class="ax-evidence-label">当前判断</span><span class="ax-evidence-value">类型：' + esc(rf.type || '字符') + '<br>影响范围：仅当前对象</span></div></div>' +
        '<div class="ax-decision-actions">' + (x.status==='识别失败'?'':'<button class="ax-primary" data-act="dec-adopt">采纳建议并继续</button>') + '<button class="ax-secondary" data-act="dec-skip">跳过此项</button><button class="ax-link ax-later" data-act="dec-back">退出处理</button></div>' +
        '<details class="ax-correction"' + (x.status==='识别失败'?' open':'') + '><summary>填写字段含义</summary><div class="ax-correction-row"><input id="dcCorrection" value="' + esc(x.status==='识别失败'?'':suggestion) + '" aria-label="纠正字段语义"><button class="ax-primary" data-act="dec-correct">保存纠正并继续</button></div></details></section>';
    } else if (d.attr && d.attr.kind === 'attr') {
      var rf2 = R.fields(o.id);
      var missingType = rf2.filter(function (f) { return !f.type; });
      card = '<section class="ax-decision-card"><span class="ax-decision-context">' + esc(o.name) + ' · ' + esc(o.location) + '</span>' +
        '<h2 class="ax-question">' + esc(d.attr.label) + '</h2><div class="ax-question-sub">属性规则影响下游关联与校验，需要你确认；其余属性保持自动推断。</div>' +
        '<div class="ax-evidence-grid"><div class="ax-evidence-item"><span class="ax-evidence-label">对象位置</span><span class="ax-evidence-value">' + esc(o.location) + '</span></div>' +
        '<div class="ax-evidence-item"><span class="ax-evidence-label">字段数</span><span class="ax-evidence-value">' + rf2.length + ' 个</span></div>' +
        '<div class="ax-evidence-item"><span class="ax-evidence-label">当前主键</span><span class="ax-evidence-value">' + (rf2.filter(function (f) { return f.pk; }).map(function (f) { return f.code; }).join('/') || '未识别') + '</span></div></div>' +
        '<div class="dc-attrpick">' + rf2.map(function (f) {
          return '<label class="dc-rd"><input type="checkbox" data-dpk="' + esc(f.code) + '"' + (f.pk ? ' checked' : '') + '> <code>' + esc(f.code) + '</code> ' + esc(f.name || '') + '</label>';
        }).join('') + '</div>' +
        (missingType.length ? '<div class="dc-row">' + missingType.map(function (f) {
          return '<span class="dc-lb">' + esc(f.code) + '</span><select class="dc-ipt sm" data-dtype="' + esc(f.code) + '">' + ['字符', '数值', '日期', '枚举', '布尔'].map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select>';
        }).join('') + '</div>' : '') +
        '<div class="ax-decision-actions"><button class="ax-primary" data-act="dec-attr">保存并继续</button><button class="ax-secondary" data-act="dec-skip">跳过此项</button><button class="ax-link ax-later" data-act="dec-back">退出处理</button></div></section>';
    } else {
      card = '<section class="ax-decision-card"><span class="ax-decision-context">' + esc(o.name) + ' · ' + esc(o.location) + '</span>' +
        '<h2 class="ax-question">对象类型未识别</h2><div class="ax-question-sub">系统未能把该来源表认定到平台对象类型；请在整页映射区确认表→对象认定。</div>' +
        '<div class="ax-suggestion"><span class="ax-suggestion-label">当前自动认定</span><span class="ax-suggestion-value">' + esc(S.auto(o).type.name) + '</span>' +
        '<span class="ax-suggestion-reason">依据：对象名称与字段结构匹配平台类型规则；未命中时如实标记，不猜测。</span></div>' +
        '<div class="ax-decision-actions"><button class="ax-primary" data-act="focus-open" data-id="' + esc(o.id) + '">去整页处理</button><button class="ax-secondary" data-act="dec-skip">跳过此项</button></div></section>';
    }
    return '<div class="ax-page ax-decision-shell">' + top + card +
      '<div class="ax-home-foot"><span>每次只处理一个决策点，完整字段清单保持可用</span><button class="ax-link" data-act="focus-open" data-id="' + esc(o.id) + '">查看该对象完整定义</button></div></div>';
  }
  function completeView() {
    return '<div class="ax-page ax-decision-shell"><section class="ax-complete"><span class="ax-complete-icon">✓</span><h2>本轮处理结果</h2><p>已确认 ' + (Math.max(0,ST.queue.length - queueItems(ST.queue.map(function(d){return d.o.id;})).length)) + ' 项 · 已跳过 ' + ST.skipped + ' 项。跳过项仍保留在待人工处理中。</p>' +
      '<button class="ax-primary" data-act="dec-back">返回</button> <button class="ax-secondary" data-act="back-canvas">查看数据对象</button></section></div>';
  }

  /* ---------------- 字段字典（整页 + 编辑弹窗） ---------------- */
  function dictView() {
    var d = S.fieldDict(), q = ST.dictQ.toLowerCase();
    var list = d.filter(function (x) { return !q || (x.code + x.cn + x.role).toLowerCase().indexOf(q) >= 0; });
    return '<div class="dc-canvas"><button class="dc-focus-back" data-act="back-canvas">← 返回数据接入</button>' +
      '<section class="dc-focus-head"><div class="dc-focus-title-row"><div><h2 class="dc-focus-title">字段字典</h2><span class="dc-focus-subtitle">同名字段按来源独立保留。选择对象后才会同步，默认保护人工确认结果。</span></div></div>' +
      '<div class="dc-row" style="margin-top:14px"><input class="dc-search" id="dcDQ" value="' + esc(ST.dictQ) + '" placeholder="搜索字段 / 含义 / 角色" autocomplete="off"></div></section>' +
      '<section class="dc-work-section"><table class="dc-t compact"><thead><tr><th>字段</th><th>中文含义</th><th>角色</th><th>类型 / 主键候选</th><th>出现对象</th><th>口径一致性</th><th></th></tr></thead><tbody>' +
      list.map(function (x) { return '<tr><td><code>' + esc(x.code) + '</code></td><td>' + esc(x.cn) + '</td><td>' + esc(x.role || '—') + '</td><td>' + esc(x.type || '—') + (x.pk ? ' <span class="dc-b">主键候选</span>' : '') + '</td><td class="dc-num">' + x.objs.length + '</td><td>' + (x.diff ? '<span class="dc-b warn">存在差异</span>' : '<span class="dc-b ok">一致</span>') + '</td><td><button class="dc-text-btn" data-act="dict-edit" data-code="' + esc(x.code) + '">选择范围</button></td></tr>'; }).join('') +
      '</tbody></table></section></div>';
  }
  function dictModal(code) {
    var d = S.fieldDict().filter(function (x) { return x.code === code; })[0]; if (!d) return;
    U.modal({ title: '字段字典 · ' + code, width: 'min(760px, 94vw)',
      body: '<div class="dc-canvas"><div class="dc-dim dc-pad">出现于 ' + d.objs.length + ' 个数据对象；请逐项选择含义一致的对象。未勾选的对象不变。</div>' +
        '<table class="dc-t compact"><thead><tr><th>对象</th><th>当前含义</th><th>角色</th><th>状态</th></tr></thead><tbody>' +
        d.objs.map(function (o) { return '<tr><td><label><input type="checkbox" name="ddTarget" value="' + esc(o.id) + '"> ' + esc(srcOf(R.object(o.id)).name) + ' / ' + esc(o.name) + '</label>' + '</td><td>' + esc(o.cn) + '</td><td>' + esc(o.role || '—') + '</td><td>' + esc(o.status) + '</td></tr>'; }).join('') + '</tbody></table>' +
        '<div class="dc-row"><span class="dc-lb">中文含义</span><input class="dc-ipt" id="ddCn" value="' + esc(d.cn) + '"><span class="dc-lb">角色</span><select class="dc-ipt" id="ddRole">' + ['', '主键', '主键/关联键', '关联键', '时间字段', '数值字段', '状态字段', '单位字段', '普通属性'].map(function (r) { return '<option value="' + r + '"' + (r === d.role ? ' selected' : '') + '>' + (r || '（未识别）') + '</option>'; }).join('') + '</select></div>' +
        '<div class="dc-row"><span class="dc-lb">单位/口径</span><input class="dc-ipt" id="ddCal" value="' + esc(d.caliber || '') + '"><span class="dc-lb">备注</span><input class="dc-ipt" id="ddNote" placeholder="如：企业统一口径"></div>' +
        '<div class="dc-row"><label class="dc-rd"><input type="checkbox" id="ddForce"> 强制覆盖已人工确认的项</label></div>' +
        '<div class="dc-row dc-foot"><button class="dc-primary" data-act="dict-save" data-code="' + esc(code) + '">应用到所选对象</button></div></div>' });
  }
  function auditModal() {
    var logs = DS.auditLog().slice(0, 30);
    U.modal({ title: '变更日志（全平台审计 · 前 30 条）', width: 'min(900px, 96vw)',
      body: '<div class="dc-canvas">' + (logs.length ? '<table class="dc-t compact"><thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>前</th><th>后</th></tr></thead><tbody>' + logs.map(function (l) { return '<tr><td class="dc-dim">' + esc(l.at) + '</td><td class="dc-dim">' + esc(l.who) + '</td><td>' + esc(l.action) + '</td><td>' + esc(l.target) + '</td><td class="dc-dim">' + esc(l.before) + '</td><td>' + esc(l.after) + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="dc-empty"><span>暂无变更记录</span></div>') + '</div>' });
  }

  function objLogModal(id) {
    var o = R.object(id); if (!o) return;
    var history=R.parseLog().filter(function(e){return e.src===o.src && (e.objectIds||[]).indexOf(id)>=0;});
    var summary=history.map(function(e){
      var changes=(e.changed||[]).filter(function(x){return x.obj===id;}).map(function(x){return x.diff.map(function(f){return f.code+' · '+f.kind;}).join('，');}).join('；');
      return '<div class="dc-pad">'+esc(e.at+' · '+e.id+(e.taskId?' · '+e.taskId:'')+' · '+(changes||((e.newObjects||[]).indexOf(id)>=0?'新发现对象':'结构无变化')))+'</div>';
    }).join('');
    var logs = DS.auditLog().filter(function(l){return String(l.target||'').split(/\s+/).indexOf(id)>=0;});
    U.modal({ title: '变更日志 · ' + srcOf(o).name + ' / ' + o.name + ' · ' + o.id, width: 'min(860px, 96vw)',
      body: '<div class="dc-canvas"><b>来源位置</b> · ' + esc(o.location) + '<br><b>最近解析</b> · ' + esc(o.lastParseAt||'暂无') + (summary?'<details open><summary>结构变化与解析批次</summary>'+summary+'</details>':'') + (logs.length ? '<table class="dc-t compact"><thead><tr><th>时间</th><th>操作人</th><th>动作与对象</th><th>前</th><th>后</th></tr></thead><tbody>' + logs.map(function (l) { return '<tr><td class="dc-dim">' + esc(l.at) + '</td><td>' + esc(l.who) + '</td><td>' + esc(l.action) + '<br>' + esc(l.target) + '</td><td class="dc-dim">' + esc(l.before) + '</td><td>' + esc(l.after) + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="dc-empty"><span>暂无对象级人工修改记录。</span></div>') +
        '<div class="dc-row dc-foot"><button class="dc-text-btn" data-act="audit">查看全平台审计</button><button class="dc-secondary" data-act="modal-no">关闭</button></div></div>' });
  }

  /* ---------------- 解析过程（红绿灯弹窗）：点灯看 6 步闭环状态 ---------------- */
  var PARSE_STEPS = ['数据源连通', '数据对象识别', '对象结构识别', '生成默认边界', '字段识别', '输出解析结果'];
  var lightScope = { srcId: '', taskId: '', objId: '' };
  function dotOf(st) {
    if (st === '已完成') return 'ok';
    if (st === '有警告') return 'warn';
    if (st === '执行失败') return 'bad';
    if (st === '等待用户确认') return 'wait';
    if (st === '已跳过') return 'skip';
    return 'todo';
  }
  var CN_COUNT = { sources: '来源', connected: '连通', objects: '对象', fields: '字段', mapped: '已识别', pkFields: '主键', kept: '可接入', total: '总记录', mappedFromDict: '字典补映射', mapRemain: '待人工', decisions: '待决策' };
  function countTxt(c) {
    if (!c) return '';
    return Object.keys(c).map(function (k) { return (CN_COUNT[k] || k) + ' ' + c[k]; }).join(' · ');
  }
  /* 进度卡：整体进度条 + 圆形节点竖线（参考附件样式） */
  function dcSteps(list) {
    var done = (list || []).filter(function (s) { return s.status === '已完成' || s.status === '有警告'; }).length;
    var pct = (list && list.length) ? Math.round(done * 100 / list.length) : 0;
    return '<div class="dc-steps"><div class="dc-steps-head"><span>已执行 ' + done + ' / ' + list.length + ' 步</span><b>' + pct + '%</b></div>' +
      '<div class="dc-steps-track"><i style="width:' + pct + '%"></i></div>' +
      list.map(function (s, i) {
        var tone = dotOf(s.status);
        var glyph = tone === 'ok' ? '✓' : (tone === 'bad' ? '×' : ((tone === 'warn' || tone === 'wait') ? '!' : (tone === 'skip' ? '–' : String(i + 1))));
        return '<div class="dc-step ' + tone + '"><span class="dc-step-node">' + glyph + '</span><div>' +
          '<div class="dc-step-t">' + (i + 1) + '. ' + esc(s.name) + '<em>' + esc(s.status) + '</em></div>' +
          (s.sum ? '<div class="dc-step-s">' + esc(s.sum) + '</div>' : '') +
          (s.counts ? '<div class="dc-step-tool">' + esc(countTxt(s.counts)) + '</div>' : '') +
          (s.tool ? '<details class="dc-step-tool"><summary>执行依据</summary>' + esc(s.tool) + '</details>' : '') +
          (s.warnings || []).map(function (w) {
            return '<div class="dc-step-warn"><b>' + esc(w.desc) + '</b><span>影响：' + esc(w.scope || '—') + '；依据：' + esc(w.basis || '—') + '；建议：' + esc(w.suggest || '—') + '</span></div>';
          }).join('') + '</div></div>';
      }).join('') + '</div>';
  }
  function skeletonSteps() {
      return PARSE_STEPS.map(function (n) { return { name: n, status: '待执行', sum: '点「↻ 解析与字段识别」发起；过程会在这里逐步亮灯' }; });
  }
  function lightBodyHtml() {
    var sid = lightScope.srcId;
    var srcs = R.sources().filter(function (s) { return !sid || s.id === sid; });
    var objs = R.objects().filter(function (o) { return !sid || o.src === sid; });
    var tasks = DS.task.all().filter(function (t) { return t.type === 'source-parse' && t.steps && t.steps.length; });
    if (sid) tasks = tasks.filter(function (t) { return (t.srcIds || []).indexOf(sid) >= 0; });
    var t = lightScope.taskId ? DS.task.task(lightScope.taskId) : tasks[0];
    if (t && sid && (t.srcIds || []).indexOf(sid) < 0) t = tasks[0];
    var tl = t ? DS.task.light(t) : '';
    var L = tl === 'wait' ? 'yellow' : (tl === 'blue' ? 'blue' : (tl || aggLight(srcs)));
    var bigTxt = t ? DS.task.statusText(t) : lightTxt(L);
    var badObj = objs.filter(function (o) { return o.parseState === '无法访问' || o.parseState === '失败'; });
    var steps = (t && t.steps && t.steps.length) ? t.steps.map(function (s) {
      return { name: s.name, status: s.status, sum: s.summary, tool: s.tool, counts: s.counts, warnings: s.warnings };
    }) : skeletonSteps();
    var waitStep = (t && t.steps || []).filter(function (s) { return s.status === '等待用户确认'; })[0];
    var badStep = (t && t.steps || []).filter(function (s) { return s.status === '执行失败'; })[0];
    var h = '<div id="dcLightBody" class="dc-canvas dc-modal-scope"><div class="dc-light-top">' +
      '<span class="dc-light-big ' + L + '"></span><div><b>' + esc(sid ? (R.source(sid) || {}).name : '全部数据来源') + ' · ' + esc(bigTxt) + '</b>' +
      '<span class="dc-dim">红=解析失败 / 黄=有警告或待确认 / 绿=解析成功；下面按「' + PARSE_STEPS.length + ' 步闭环」逐项给结果。</span></div></div>' +
      '<table class="dc-t compact dc-light-t"><thead><tr><th>数据来源</th><th>状态</th><th>对象</th><th>最近解析</th><th>说明</th></tr></thead><tbody>' +
      srcs.map(function (s) {
        var l = srcLight(s), n = R.objects().filter(function (o) { return o.src === s.id; }).length;
        return '<tr><td><span class="dc-light-dot ' + l + '"></span>' + esc(s.name) + '</td><td>' + esc(s.parseState || lightTxt(l)) + '</td><td class="dc-num">' + n + '</td><td class="dc-dim">' + esc(s.lastParseAt || '—') + '</td><td class="dc-dim">' + esc(s.parseNote || '—') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      (badObj.length ? '<div class="dc-prop-warn">失败对象：' + badObj.map(function (o) { return esc(o.name + '（' + o.parseState + '）'); }).join('、') + '</div>' : '') +
      '<div class="dc-light-sub">解析过程 · ' + (t ? '最近一次任务' : '尚未执行') + '</div>' +
      dcSteps(steps) +
      '<div class="dc-row dc-foot">' +
      (waitStep ? '<button class="dc-primary sm" data-act="tk-decisions" data-id="' + esc(t.id) + '">处理 ' + esc(waitStep.summary || '待决策项') + '</button>' : '') +
      (badStep ? '<button class="dc-secondary sm" data-act="tk-retry" data-id="' + esc(t.id) + '">重试解析</button>' : '') +
      (sid ? '<button class="dc-primary sm" data-act="src-parse-one" data-id="' + esc(sid) + '">↻ 解析与字段识别这个来源</button>' : '<button class="dc-primary sm" data-act="eg" data-eg="解析与字段识别全部数据来源">↻ 解析与字段识别全部来源</button>') +
      '<button class="dc-secondary sm" data-act="modal-no">收起</button></div>' +
      '<div class="dc-dim dc-pad">解析不产生日志流水：过程只保留在任务卡里，失败步骤会给出依据与处理建议。</div></div>';
    return h;
  }
  /* 对象级解析过程：同一套 6 步，按这个数据对象真实算出每一步状态（不伪造耗时） */
  function objLightBody(o) {
    var l = objLight(o), steps = objSteps(o), src = srcOf(o), fs = S.fieldsWithEdits(o), b = S.boundary(o.id), pv = S.preview(o.id);
    var problems=issuesOf(o);
    var status=!src.enabled?'来源已停用':problems.state==='bad'?'解析受阻':problems.items.length?problems.items.length+' 项待确认':'解析完成';
    var batch=R.parseLog().find(function(e){return e.src===o.src && (e.objectIds||[]).includes(o.id);});
    var hint=problems.state==='bad'?o.parseNote:problems.items.map(function(i){return i.code||i.label;}).join('、');
    return '<div id="dcObjLightBody" class="dc-canvas dc-modal-scope"><div class="mf-hero '+l+'"><strong>'+esc(status)+'</strong><span>'+esc(src.name)+' · '+esc(o.location)+'</span>'+
      (hint?'<b>'+esc(hint)+'</b>':'')+'</div><div class="mf-facts">'+
      [['已识别字段',fs.filter(function(x){return !['识别失败','待确认'].includes(x.status);}).length+' / '+fs.length],['接入范围',bBrief(b)],['范围内记录',pv && !parseBad(o)?pv.kept+' / '+pv.total:'—'],['最近解析',o.lastParseAt||'—']].map(function(x){return '<span>'+x[0]+'<b>'+esc(x[1])+'</b></span>';}).join('')+'</div>'+
      dcSteps(steps)+'<div class="mf-note">'+esc((batch?[batch.id,batch.taskId].filter(Boolean).join(' · '):'无关联批次')+' · '+(src.mock?'演示适配器':o.location))+'</div></div>';
  }
  function openObjLight(objId) {
    var o = R.object(objId); if (!o) return;
    lightScope = { srcId: '', taskId: '', objId: objId };
    U.modal({ title: '解析过程 · ' + o.name, width: 'min(880px, 96vw)', body: objLightBody(o) });
  }
  function openLight(srcId, taskId) {
    lightScope = { srcId: srcId || '', taskId: taskId || '' };
    U.modal({ title: '解析过程 · 红绿灯（' + PARSE_STEPS.length + ' 步闭环）', width: 'min(880px, 96vw)', body: lightBodyHtml() });
  }
  function refreshLight() {
    var b = document.getElementById('dcLightBody');
    if (b) { var w1 = document.createElement('div'); w1.innerHTML = lightBodyHtml(); b.parentNode.replaceChild(w1.firstChild, b); return; }
    var ob = document.getElementById('dcObjLightBody');
    if (ob) {
      var o = R.object(lightScope.objId); if (!o) return;
      var w2 = document.createElement('div'); w2.innerHTML = objLightBody(o); ob.parentNode.replaceChild(w2.firstChild, ob);
    }
  }

  /* ---------------- 渲染与局部刷新 ---------------- */
  function render() {
    if (ST.screen === 'focus') { var o = R.object(ST.focusId); if (o) return focusView(o); ST.screen = 'canvas'; }
    if (ST.screen === 'src') { var s = R.source(ST.srcId); if (s) return srcView(s); ST.screen = 'canvas'; }
    if (ST.screen === 'wiz') return wizView();
    if (ST.screen === 'result') return resultView();
    if (ST.screen === 'decision') return decisionView();
    if (ST.screen === 'complete') return completeView();
    if (ST.screen === 'dict') return dictView();
    return canvasView();
  }
  function fullHtml() {
    var html=render()+drawerShell();
    if(!ST.fromCheck && U.state.view==='datahub' && !(pendingEntry && !pendingEntry.done)){
      var at=ST.screen==='focus'?ST.focusId:ST.drawer;
      history.replaceState(null,'',at?'#datahub/'+encodeURIComponent(at)+'/'+(ST.drawer?(ST.review?'review':'range'):'fields'):'#datahub');
    }
    if(ST.fromCheck)html=html.replace(/data-act="back(?:-canvas)?">← 返回数据接入/g,'data-act="inspect-return">← 返回接入检查');
    return html;
  }
  function paint(keepScroll) {
    var host = U.$('#view'); if (!host) return;
    closeObjMenu();
    if (ST.screen === 'wiz') wizStash();   /* 重绘前收回草案输入，保用户已填内容 */
    if (ST.skipStash) ST.skipStash = false; else stashDetailInputs();   /* 保存本区时跳过（避免把已保存值当未保存再次收回） */
    var dr = document.getElementById('dcDrawer');
    var previousTop = keepScroll && dr && ST.drawer ? dr.scrollTop : 0;
    var sc = keepScroll ? host.scrollTop : 0;
    host.innerHTML = fullHtml();
    if (previousTop) document.getElementById('dcDrawer').scrollTop = previousTop;
    host.scrollTop = !keepScroll && ST.screen==='canvas' ? ST.returnTop||0 : sc;
  }
  function refreshGrid() {
    closeObjMenu();
    var g = document.getElementById('dcGrid'); if (g) g.innerHTML = gridHtml();
    var st = document.getElementById('dcStatus'); if (st) st.innerHTML = statusHtml();
  }
  function refreshProposal() { var p = document.getElementById('dcProposal'); if (p) p.innerHTML = proposalHtml(); }
  function refreshFocus() { paint(true); }

  /* ---------------- 视图注册 ---------------- */
  U.register('datahub', {
    title: '数据接入', crumb: '来源管理与数据发布',
    render: function () { return fullHtml(); },
    after: function () { resolveEntry(); }
  });
  global.accessPoint=function(p){
    ST.drawer='';ST.screen='canvas';ST.proposal=null;ST.review=false;ST.semAll=false;ST.pubWarn=ST.pubTrace='';
    ST.fromDrawer=false; ST.fromCheck=!!p.fromCheck;
    if(p && p.reset){ST.src='';ST.batch=null;ST.filter='all';ST.q='';ST.fb='';ST.returnTop=0;}
    if(p && p.object && R.object(p.object)){
      ST.focusId=p.object;ST.src=R.object(p.object).src; ST.batch=null;ST.filter='all';ST.q='';ST.nl='';ST.nlRes=null;
      if(p.issue==='fields') ST.screen='focus'; else { ST.drawer=p.object;ST.review=p.issue==='review'; }
    }else if(p && p.source){ST.srcId=p.source;ST.screen='src';}
  };
  // 还原本地页面刷新前的对象与步骤，不自动执行发布。
  // ⚠ 深链必须在 DS.init 恢复用户数据之后再消费：脚本载入时只有种子对象，新建/导入对象尚未就绪。
  //   因此只登记 pending，等对象注册表就绪（视图渲染 / after 钩子）再落地；未就绪前不得用列表地址覆盖深链。
  var entryM = /^#datahub\/([^/]+)\/(range|review|fields)$/.exec(location.hash);
  var pendingEntry = entryM ? { id: decodeURIComponent(entryM[1]), issue: entryM[2], tries: 0, done: false } : null;
  function resolveEntry() {
    if (!pendingEntry || pendingEntry.done) return;
    /* 深链已被清理（用户切到别的模块）→ 本次恢复失效，不得再夺回导航 */
    if (!/^#datahub(\/|$)/.test(location.hash)) { pendingEntry.done = true; return; }
    if (!R.object(pendingEntry.id)) {
      if (pendingEntry.tries++ < 80) { setTimeout(resolveEntry, 40); return; }
      /* 对象确实不存在：明确提示 + 返回列表（保留深链 id 用于提示，不硬编码） */
      pendingEntry.done = true; ST.deepMissing = pendingEntry.id; ST.drawer = ''; ST.screen = 'canvas'; ST.src = '';
      try { history.replaceState(null, '', location.pathname + location.search + '#datahub'); } catch (_) { }
      U.state.view = 'datahub'; try { U.go('datahub', {}); } catch (_) { }
      return;
    }
    pendingEntry.done = true; ST.deepMissing = '';
    try { global.accessPoint({ object: pendingEntry.id, issue: pendingEntry.issue }); ST.src = ''; }
    catch (_) { ST.drawer = ''; ST.screen = 'canvas'; }
    U.state.view = 'datahub';
    try { U.go('datahub', {}); } catch (_) { paint(false); }
  }
  /* 深链落地：等 DS.init 恢复用户数据（index.html 内联脚本已先执行）后再消费 */
  setTimeout(resolveEntry, 0);
  /* 前进 / 后退或地址变化时，由 ui-core 调用：按地址进入数据接入的对应对象与步骤 */
  global.__dcEntry = function (id, issue) {
    pendingEntry = null;
    if (id && R.object(id)) {
      try { global.accessPoint({ object: id, issue: issue || 'range' }); ST.deepMissing = ''; }
      catch (_) { ST.drawer = ''; ST.screen = 'canvas'; }
      ST.src = '';
    } else {
      ST.deepMissing = id || ''; ST.drawer = ''; ST.screen = 'canvas';
      if (id) { try { history.replaceState(null, '', location.pathname + location.search + '#datahub'); } catch (_) { } }
    }
    U.state.view = 'datahub';
    try { U.go('datahub', {}); } catch (_) { paint(false); }
  };
  global.OBJCFG = { open: function (id) { ST.screen = 'focus'; ST.focusId = id; ST.drawer = ''; U.go('datahub', {}); } };

  /* ---------------- 事件委托（document 级，一次绑定） ---------------- */
  function wrapVal(sel) { var w = document.getElementById('dcFocusWrap'); var x = w ? w.querySelector(sel) : document.querySelector(sel); return x ? x.value : ''; }
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    if(ST.screen==='canvas' && !ST.drawer) ST.returnTop=U.$('#view').scrollTop;
    var act = el.dataset.act, id = el.dataset.id || '', code = el.dataset.code || '', o;
    if (act === 'workflow-step' && el.hasAttribute('aria-current')) return;
    var editor = document.getElementById('dcFocusWrap') || (ST.drawer && document.getElementById('dcDrawer'));
    var repaint = ['workflow-step','focus-pub','focus-open','back','open','semall','drawer-close','sem-save','sem-adopt','sum-save','attr-save','attr-restore',
      'bnd-mode','bnd-apply','bnd-off','bnd-reset','cond-add','cond-del','nl-run','nl-apply','bnd-det','purpose-save','purpose-confirm','note-add'];
    repaint.push('srcmap-confirm', 'srcmap-adopt');
    if (editor && repaint.includes(act)) {
      var savingField = act === 'sem-save' ? el.closest('.dc-field') : null;
      var dirty = Array.from(editor.querySelectorAll('#dcSum,[data-semcn],[data-semrole],[data-semcal],[data-at-type],[data-at-pk],[data-at-req],[data-note-text],[data-note-ev],[data-note-scope],[data-note-status]')).some(function (i) {
        if (savingField && savingField.contains(i)) return false;
        if (act === 'sum-save' && i.id === 'dcSum') return false;
        if (act === 'attr-save' && i.matches('[data-at-type],[data-at-pk],[data-at-req]')) return false;
        if (i.tagName === 'SELECT') return i.selectedIndex !== Math.max(0,Array.from(i.options).findIndex(function(opt){ return opt.defaultSelected; }));
        return i.type === 'checkbox' ? i.checked !== i.defaultChecked : i.value !== i.defaultValue;
      });
      if (dirty && !global.confirm('还有未保存的修改。放弃修改并继续？')) return;
    }
    switch (act) {
      case 'obj-more': openObjMenu(el, id); break;
      case 'src-more': openSrcMenu(el, id); break;

      case 'focus-pub': U.closeModal(); openDetails(id,true); break;
      case 'workflow-step':
        if (ST.review !== (el.dataset.index === '1')) {
          openDetails(ST.drawer, el.dataset.index === '1');
          var activeStep = document.querySelector('#dcDrawer .dc-workflow [aria-current]');
          if (activeStep && e.detail === 0) activeStep.focus({ preventScroll: true });
        }
        break;
      case 'eg': U.closeModal(); var ci = document.getElementById('dcCmd'); if (ci) ci.value = el.dataset.eg; runIntent(el.dataset.eg); var ci2 = document.getElementById('dcCmd'); if (ci2) ci2.value = ''; break;
      case 'prop-ok': confirmProposal(); break;
      case 'prop-no': ST.proposal = null; refreshProposal(); break;
      case 'next-check': ST.filter = 'pub'; ST.src = ''; ST.batch = null; refreshHome(); break;
      
      case 'audit': auditModal(); break;
      case 'objlog': objLogModal(id); break;
      case 'obj-toggle': { var ot = R.object(id); var orr = R.setObjectEnabled(id, ot && ot.enabled === false); snack(orr.err || ('已' + (orr.enabled ? '启用' : '停用') + ' ' + (ot ? ot.name : id))); paint(false); break; }
      case 'obj-copy': { var oc = R.copyObject(id); snack(oc.err || ('已复制数据对象为 ' + oc.id)); paint(false); break; }
      case 'obj-rename': {
        var orn = R.object(id); if (!orn) break;
        U.modal({ title: '重命名数据对象', width: 'min(520px,94vw)', body: '<div class="dc-canvas"><label class="dc-lb">数据对象名称</label><input class="dc-ipt" id="dcRenameName" value="' + esc(orn.name) + '"><div class="dc-row dc-foot"><button class="dc-primary" data-act="do-obj-rename" data-id="' + esc(id) + '">保存名称</button><button class="dc-secondary" data-act="modal-no">取消</button></div></div>' });
        break;
      }
      case 'do-obj-rename': { var on = R.renameObject(id, (document.getElementById('dcRenameName') || {}).value); U.closeModal(); snack(on.err || ('已重命名为 ' + on.name)); paint(false); break; }
      case 'obj-del': {
        var od = R.removeObject(id);
        if (od.err) {
          U.modal({ title: od.blocked ? '不能删除数据对象' : '删除数据对象 · 需要确认', width: 'min(680px,94vw)',
            body: '<div class="dc-canvas"><div class="dc-prop-warn">' + esc(od.err) + '</div><table class="dc-t compact"><thead><tr><th>受影响内容</th></tr></thead><tbody>' + (od.impacts || []).map(function (x) { return '<tr><td>' + esc(x) + '</td></tr>'; }).join('') + '</tbody></table>' +
              (od.blocked ? '<div class="dc-dim dc-pad">请先在业务对象中解除来源关联或删除对应业务对象，再删除这条数据对象。</div><div class="dc-row dc-foot"><button class="dc-secondary" data-act="modal-no">知道了</button></div>' :
                '<div class="dc-dim dc-pad">删除后该数据对象的发布版本会一并移除，数据源本身不受影响。</div><div class="dc-row dc-foot"><button class="dc-primary danger" data-act="obj-del-force" data-id="' + esc(id) + '">确认删除（含版本）</button><button class="dc-secondary" data-act="modal-no">取消</button></div>') + '</div>' });
        } else { snack('已删除数据对象 ' + (od.name || id)); ST.drawer = ''; ST.screen = 'canvas'; paint(false); }
        break;
      }
      case 'obj-del-force': { var od2 = R.removeObjectForce(id); U.closeModal(); snack('已删除 ' + (od2.name || id) + (od2.err ? '：' + od2.err : '')); ST.drawer = ''; ST.screen = 'canvas'; paint(false); break; }
      case 'parse-light': openLight(id || '', ''); break;
      case 'obj-parse-light': openObjLight(id); break;
      case 'tk-toggle': if (!document.getElementById('dcLightBody') && !document.querySelector('.ax-result')) break; ST.tkOpen = ST.tkOpen === id ? '' : id; if (document.getElementById('dcLightBody')) { lightScope.taskId = ST.tkOpen; refreshLight(); } break;
      case 'tk-retry': { if (!document.getElementById('dcLightBody') && !document.querySelector('.ax-result')) break; var rr = DS.task.retry(id); if (rr.err) snack(rr.err); else { ST.tkOpen = rr.task.id; lightScope.taskId = rr.task.id; refreshLight(); } break; }
      case 'tk-decisions': { if (!document.getElementById('dcLightBody') && !document.querySelector('.ax-result')) break; var t1 = DS.task.task(id); if (t1 && t1.srcIds && t1.srcIds.length) { U.closeModal(); global.DCDECIDE(t1.srcIds); } break; }
      case 'tk-objects': {
        var t2=DS.task.task(id); if(!t2 || !t2.srcIds) break;
        U.closeModal(); ST.batch=t2.srcIds.slice(); ST.src=ST.batch.length===1?ST.batch[0]:'';
        ST.filter='all';ST.q=''; ST.screen='canvas';ST.fb='已定位本次解析的来源';paint(false);break;
      }
      case 'tk-view': openLight('', id); break;
      case 'src-grant': {
        var bads = R.objects().filter(function (o) { return o.src === id && o.parseState === '无法访问'; });
        bads.forEach(function (b) { R.grantAccess(b.id); });
        snack('已补齐 ' + bads.length + ' 个数据对象权限（演示操作），重新解析中');
        var rtg = DS.task.runParse({ srcIds: [id], trigger: '手动', triggerFrom: '来源整页补齐权限后重解析' });
        rtg.done.then(function (t) {
          if (S.resetCache) S.resetCache();
          ST.result = { srcIds: [id], title: (R.source(id) || {}).name || id, time: nowStr(), taskId: t.id, pr: t.output.detail || [] };
          ST.drawer=''; ST.proposal=null; ST.screen = 'result'; ST.srcIssue = false; paint(false);
        });
        break;
      }
      case 'obj-grant': {
        var rg = R.grantAccess(id);
        if (rg.err) { snack(rg.err); break; }
        var oo = R.object(id);
        snack('权限已补齐（演示操作），重新解析中');
        var rto = DS.task.runParse({ srcIds: [oo.src], trigger: '手动', triggerFrom: '对象抽屉补齐权限后重解析' });
        rto.done.then(function (t) {
          if (S.resetCache) S.resetCache();
          ST.drawer = ''; refreshHome(); refreshDrawer();
          snack('重解析完成：' + t.status + '（红绿灯卡可看步骤）');
        });
        break;
      }
      case 'pub-filter': ST.filter = (ST.filter === 'pub' ? '' : 'pub'); ST.src = ''; ST.batch = null; refreshHome(); break;
    case 'pub': {
      if (!global.DP || !ST.review || ST.drawer !== id || DP.state(id).key === 'pub') break;
      var av = DP.avail(id);
      if (av.errors) { snack('可用性检查未通过：' + av.items.filter(function (x) { return x.level === 'error'; }).map(function (x) { return x.label; }).join('、')); break; }
      if (av.status === '提醒' && ST.pubWarn !== id) { ST.pubWarn = id; refreshDrawer(); snack('有 ' + av.warns + ' 项提醒，确认无误请再次点击发布'); break; }
      var pubr = DP.publish(id, { confirmWarn: true });
      if (pubr.err) { snack(pubr.err); break; }
      ST.pubWarn = ''; ST.pubTrace = '';
      snack('已发布 ' + pubr.ok + ' · ' + pubr.version.count.toLocaleString() + ' 条（下游按此版本取数）');
      refreshHome(); refreshDrawer();
      break;
    }
    case 'pub-detail': { var pv2 = el.dataset.ver || ''; ST.pubTrace = (ST.pubTrace === pv2 ? '' : pv2); refreshDrawer(); break; }
    case 'ver-del': {
      var vrefs = DP.versionRefs(id, el.dataset.ver);
      if (vrefs.length) {
        U.modal({ title: '不能删除数据版本', width: 'min(640px,94vw)', body: '<div class="dc-canvas"><div class="dc-prop-warn">该版本仍被以下业务模型引用，请先重新发布模型或解除引用。</div><table class="dc-t compact"><thead><tr><th>模型</th><th>状态</th></tr></thead><tbody>' + vrefs.map(function (x) { return '<tr><td>' + esc(x.name) + '（' + esc(x.id) + '）</td><td>' + esc(x.status) + (x.version ? ' · ' + esc(x.version) : '') + '</td></tr>'; }).join('') + '</tbody></table><div class="dc-row dc-foot"><button class="dc-secondary" data-act="modal-no">知道了</button></div></div>' });
      } else {
        U.modal({ title: '删除数据版本', width: 'min(620px,94vw)', body: '<div class="dc-canvas"><div class="dc-prop-warn">将永久删除版本 <b>' + esc(el.dataset.ver) + '</b> 的冻结快照，不可恢复；如它是当前版本，系统会回退到上一版本，否则数据对象回到草稿状态。</div><div class="dc-row dc-foot"><button class="dc-primary danger" data-act="ver-del-force" data-id="' + esc(id) + '" data-ver="' + esc(el.dataset.ver) + '">确认删除</button><button class="dc-secondary" data-act="modal-no">取消</button></div></div>' });
      }
      break;
    }
    case 'ver-del-force': { var vr = DP.removeVersion(id, el.dataset.ver); U.closeModal(); snack(vr.err || ('已删除数据版本 ' + (vr.name || el.dataset.ver))); refreshDrawer(); refreshHome(); break; }
    case 'dict': ST.screen = 'dict'; paint(false); break;
      case 'dict-edit': dictModal(code); break;
      case 'dict-save': {
        var force = (document.getElementById('ddForce') || {}).checked;
        var snapD = snapshotSem();
        var g = function (i) { var x = document.getElementById(i); return x ? x.value : ''; };
        var targets=Array.from(document.querySelectorAll('input[name="ddTarget"]:checked'),function(x){return x.value;});
        if (!targets.length || !g('ddCn').trim()) { snack('请选择目标对象并填写字段含义'); break; }
        var r0 = S.saveFieldDict(code, { cn: g('ddCn'), role: g('ddRole'), caliber: g('ddCal'), note: g('ddNote') }, { force: force, ids: targets });
        snack('字段 ' + code + ' 已同步到 ' + r0.ok + ' 个数据对象' + (r0.skipped ? '；跳过 ' + r0.skipped + ' 个已人工确认' : ''), function () { restoreSem(snapD); paint(true); });
        U.closeModal(); paint(true); break;
      }
      case 'rail': { ST.batch=null;
        ST.src = id; ST.filter = 'all'; ST.q=''; ST.proposal=null; paint(true);
        var rs = id ? R.source(id) : null;
        ST.fb = rs ? '已切换来源：' + rs.name + ' · ' + R.objects().filter(function (o) { return o.src === id; }).length + ' 个数据对象' : '已回到全部数据对象视图';
        refreshHome(); break;
      }
      case 'rail-todo': ST.batch=null; ST.q=''; ST.proposal=null; ST.src = ''; ST.filter = 'todo'; ST.fb = '已筛选「待人工处理」：' + filteredObjects().length + ' 个数据对象'; paint(true); break;
      case 'drawer-close': ST.drawer = ''; ST.fromCheck=false; refreshDrawer(); break;
      case 'focus-open': U.closeModal(); ST.fromDrawer = ST.drawer === id; ST.drawer = ''; ST.screen = 'focus'; ST.focusId = id; ST.semAll = false; ST.pv = false; ST.nlRes = null; paint(false); break;
      case 'filter': ST.filter = id; refreshHome(); break;
      case 'open': openDetails(id,false); break;
      case 'inspect-return': ST.fromCheck=false;ST.drawer='';ST.screen='canvas';paint(false);break;
      case 'back': ST.drawer=''; ST.screen = 'canvas'; paint(false); break;
      case 'back-canvas': ST.drawer=''; ST.screen = 'canvas'; paint(false); break;
      case 'src-open': ST.drawer=''; ST.screen = 'src'; ST.srcId = id; paint(false); break;
      case 'jump': var t = document.getElementById(el.dataset.target); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); break;
      
      case 'semall': ST.semAll = !ST.semAll; refreshFocus(); break;
      case 'object-evidence':
      case 'ev': {
        var box = el.parentElement.nextElementSibling;
        if (act === 'ev' && !box.hasChildNodes()) {
          var owner = R.object(id), fld = S.fieldsWithEdits(owner).find(function(f){return f.code === code;});
          if (fld) box.innerHTML = fieldEvidence(owner,fld);
        }
        el.setAttribute('aria-expanded', String(box.classList.toggle('show')));
        break;
      }
      case 'pv': ST.pv = !ST.pv; refreshFocus(); if (ST.pv && ST.drawer) { var pvTable=document.querySelector('#dcDrawer table:last-of-type'); if(pvTable) pvTable.scrollIntoView({block:'nearest'}); } break;
      case 'sem-adopt': {
        o = R.object(id); if (!o) break;
        var x = S.fieldsWithEdits(o).filter(function (y) { return y.code === code; })[0]; if (!x) break;
        var snap = snapshotSem();
        S.saveField(id, code, { cn: x.cn, role: x.role, caliber: x.caliber, note: '画布采纳系统建议' });
        snack('字段 ' + code + ' 已采纳建议并确认', function () { restoreSem(snap); paint(true); });
        paint(true); break;
      }
      case 'sem-save': {
        var row = el.closest('.dc-field');
        var cn = row.querySelector('[data-semcn]').value, role = row.querySelector('[data-semrole]').value, cal = row.querySelector('[data-semcal]').value;
        if (!cn.trim()) { snack('请填写中文含义后再保存'); break; }
        var snap3 = snapshotSem();
        S.saveField(id, code, { cn: cn, role: role, caliber: cal, note: '画布语义维护' });
        var o2 = R.object(id); if (o2 && !pendFields(o2).length) S.confirmObj(id, true);
        snack('字段 ' + code + ' 已保存为人工口径', function () { restoreSem(snap3); paint(true); });
        paint(true); break;
      }
      case 'sum-save': { var sv = wrapVal('#dcSum'); var r = S.saveSummary(id, sv); snack(r.err || '对象语义描述已保存'); paint(true); break; }
      case 'attr-save': {
        o = R.object(id); if (!o) break;
        var rf = R.fields(o.id), edits = [], w = document.getElementById('dcFocusWrap');
        rf.forEach(function (f) {
          var tE = w.querySelector('[data-at-type="' + f.code + '"]'), pkE = w.querySelector('[data-at-pk="' + f.code + '"]'), rqE = w.querySelector('[data-at-req="' + f.code + '"]');
          var t = tE ? tE.value : f.type, pk = pkE ? pkE.checked : f.pk, rq = rqE ? rqE.checked : f.req;
          if (t !== f.type || pk !== f.pk || rq !== f.req) edits.push({ code: f.code, name: f.name, desc: f.desc, type: t, pk: pk, req: rq, semantic: f.semantic, semanticName: f.semanticName });
        });
        if (!edits.length) { snack('没有变化需要保存'); break; }
        var snapA = snapshotFieldEdit();
        var ra = R.saveFields(id, edits);
        snack(ra.err || ('已保存 ' + ra.ok + ' 个字段的属性修改（原始解析保留）'), function () { restoreFieldEdit(snapA); paint(true); });
        paint(true); break;
      }
      case 'attr-restore': {
        var snapR = snapshotFieldEdit(); var rr = R.restoreAuto(id);
        snack(rr.err || ('已恢复自动解析结果（清除 ' + rr.ok + ' 个人工修正）'), function () { restoreFieldEdit(snapR); paint(true); });
        paint(true); break;
      }
      case 'bnd-mode': { o = R.object(ST.focusId); if (o) setBnd(o, { mode: id, via: '画布边界切换' }); paint(true); break; }
      case 'bnd-apply': {
        o = R.object(id); if (!o) break;
        var bb = S.boundary(id);
        setBnd(o, { mode: bb.mode, filters: bb.filters || [], timeField: bb.timeField, from: bb.from, to: bb.to, via: '采纳系统推荐边界' });
        S.resetCache && S.resetCache(); refreshHome(); refreshDrawer(); break;
      }
      case 'bnd-off': {
        o = R.object(id); if (!o) break;
        var rr0 = S.applyBoundary(id, false);
        if (rr0 && rr0.err) { snack(rr0.err); break; }
        DS.audit('取消边界生效', '源数据对象 ' + id + ' ' + o.name, '已生效', '回到全量接入');
        snack('草稿已改回全量，已发布版本保持不变'); refreshHome(); refreshDrawer(); break;
      }
      case 'cond-add': {
        o = R.object(id); if (!o) break;
        var f = wrapVal('#dcCondF'), op = wrapVal('#dcCondOp'), v = wrapVal('#dcCondV');
        if (!v.trim()) { snack('请填写条件取值'); break; }
        var b = S.boundary(id);
        var objF = (b.filters || []).filter(function (x) { return !/继承自数据源/.test(x.text || ''); });
        objF.push({ field: f, op: op, value: v, text: '' });
        setBnd(o, { mode: '按条件筛选', filters: objF, via: '画布条件编辑' }); paint(true); break;
      }
      case 'cond-del': {
        o = R.object(id); if (!o) break;
        var b5 = S.boundary(id);
        var objF5 = (b5.filters || []).filter(function (x) { return !/继承自数据源/.test(x.text || ''); });
        objF5.splice(parseInt(el.dataset.i, 10), 1);
        setBnd(o, { mode: b5.mode==='按时间范围' ? b5.mode : (objF5.length ? '按条件筛选' : '全量'), filters: objF5, via: '画布删除条件' }); paint(true); break;
      }
      case 'nl-run': { o = R.object(id); if (!o) break; ST.nl = wrapVal('#dcNl'); ST.nlRes = S.nl2cond(id, ST.nl); refreshFocus(); break; }
      case 'nl-apply': {
        o = R.object(id); if (!o || !ST.nlRes) break;
        var b7 = S.boundary(id), objF7 = (b7.filters || []).filter(function (x) { return !/继承自数据源/.test(x.text || ''); });
        var patch = { via: '自然语言指令', filters: objF7, mode: b7.mode };
        ST.nlRes.applied.forEach(function (x) {
          if (x.kind === '时间范围') { patch.mode = '按时间范围'; patch.timeField = x.timeField; patch.from = x.from; patch.to = '至今'; }
          else if (x.field) { objF7.push({ field: x.field, op: x.op || 'in', value: x.value || '', text: x.text }); if(patch.mode!=='按时间范围') patch.mode = '按条件筛选'; }
        });
        if(ST.nlRes.unmatched.length){snack('仍有未识别条件，请调整描述后再应用');break;}
        patch.filters = objF7;
        ST.nlRes = null; ST.nl = '';
        setBnd(o, patch); paint(true); break;
      }
      case 'bnd-reset': {
        var prior=S.boundary(id), rec=S.boundary(id,true), sample=S.preview(id,rec);
        if(!window.confirm('恢复为「'+bBrief(rec)+'」？将清除本对象的自定义条件，保留来源限制。预计保留 '+sample.kept+' / '+sample.total+' 条。'))break;
        var snapB=snapshotSem(), item=DS.state().sem.obj[id];
        delete item.boundary; delete item.apply; DS.bust();
        DS.audit('恢复默认范围','源数据对象 '+id,bBrief(prior),bBrief(rec));
        snack('已恢复默认范围',function(){restoreSem(snapB);DS.audit('撤销恢复默认范围','源数据对象 '+id,bBrief(rec),bBrief(prior));paint(true);});paint(true);break;
      }
      case 'decide-object': startDecisions([id], 0); break;
      case 'decide-result': startDecisions(resultObjects().map(function (x) { return x.id; }), 0); break;
      case 'decide-at': startDecisions(resultObjects().map(function (x) { return x.id; }), Number(el.dataset.index || 0)); break;
      case 'dec-adopt': case 'dec-correct': {
        var d = ST.queue[ST.pos]; if (!d || !d.x) break;
        var input = document.getElementById('dcCorrection');
        var cn = act === 'dec-correct' && input ? input.value.trim() : (d.x.cn || d.x.code);
        if (!cn || (d.x.status==='识别失败' && (cn===d.x.code || cn===d.x.cn))) { snack('请补充实际字段含义'); break; }
        var snapS = snapshotSem();
        S.saveField(d.o.id, d.x.code, { cn: cn, role: d.x.role || '普通属性', caliber: d.x.caliber || '', note: '异常决策卡确认' });
        if (!pendFields(d.o).length) S.confirmObj(d.o.id, true);
        snack('字段 ' + d.x.code + ' 已确认', function () { restoreSem(snapS); paint(true); });
        advanceDecision(); break;
      }
      case 'dec-attr': {
        var d2 = ST.queue[ST.pos]; if (!d2 || !d2.attr) break;
        var rf3 = R.fields(d2.o.id), edits2 = [];
        rf3.forEach(function (f) {
          var pkE = document.querySelector('[data-dpk="' + f.code + '"]'), tE = document.querySelector('[data-dtype="' + f.code + '"]');
          var pk = pkE ? pkE.checked : f.pk, t = tE ? tE.value : f.type;
          if (pk !== f.pk || t !== f.type) edits2.push({ code: f.code, name: f.name, desc: f.desc, type: t, pk: pk, req: f.req, semantic: f.semantic, semanticName: f.semanticName });
        });
        if (!edits2.length) { snack('没有变化：请至少勾选一个主键或修改类型'); break; }
        var snapA2 = snapshotFieldEdit();
        var ra2 = R.saveFields(d2.o.id, edits2);
        snack(ra2.err || ('属性已保存 ' + ra2.ok + ' 个字段'), function () { restoreFieldEdit(snapA2); paint(true); });
        advanceDecision(); break;
      }
      case 'dec-skip': ST.skipped++; advanceDecision(); break;
      case 'dec-back': ST.screen = ST.backScreen || 'canvas'; paint(false); break;
      case 'src-issue': ST.srcIssue = !ST.srcIssue; paint(true); break;
      case 'result-objects': ST.batch=ST.result.srcIds.slice(); ST.src = (ST.result && ST.result.srcIds.length===1 && ST.result.srcIds[0]) || ''; ST.filter = 'all'; ST.q = ''; ST.screen = 'canvas'; paint(false); break;
      case 'density': ST.compact=!ST.compact; paint(true); break;
      case 'wiz-new': openWiz(''); break;
      case 'wiz-edit': openWiz('', id); break;
      case 'wiz-type': ST.wiz.type = el.dataset.type; ST.wiz.err = ''; ST.wiz.dom = null; ST.wiz.mods = null; paint(false); break;
      case 'wiz-back': ST.wiz.type = ''; ST.wiz.err = ''; ST.wiz.dom = null; ST.wiz.mods = null; paint(false); break;
      case 'wiz-cancel': if(ST.wiz && ST.wiz.busy){snack('任务正在执行');break;} ST.screen=ST.wiz && ST.wiz.editId?'src':'canvas'; if(ST.wiz && ST.wiz.editId)ST.srcId=ST.wiz.editId;ST.wiz=null;paint(false);break;
      case 'wiz-save': wizSave(); break;
      case 'wiz-drop-missing': if (ST.wiz) { ST.wiz.dropMissing = true; paint(true); } snack('已标记：保存时将移除未重选的文件'); break;
      case 'wiz-folder': {
        if (window.showDirectoryPicker) {
          window.showDirectoryPicker().then(function (h) {
            var elF = document.getElementById('wzFolder'); if (elF) elF.value = h.name + '（已授权）';
            if (ST.wiz) ST.wiz.folderName = h.name;
            var entries = [], it = h.values();
            (function step() { it.next().then(function (r) { if (r.done) { wizReadEntries(entries); return; } if (r.value.kind === 'file') entries.push(r.value); step(); }).catch(function (err) { snack('读取文件夹失败：' + (err && err.name || err)); }); })();
          }).catch(function (err) { snack('未获得文件夹授权：' + (err && err.name || err) + '（可直接选择文件）'); });
        } else snack('当前浏览器不支持文件夹选择器，请用「选择文件」');
        break;
      }
      case 'wiz-files': var fi = document.getElementById('wzFileIpt'); if (fi) fi.click(); break;
      case 'src-toggle': { var s = R.source(id); var r = R.toggle(id, !s.enabled); snack(r.err || ('已' + (R.source(id).enabled ? '启用' : '停用') + ' ' + s.name)); paint(true); break; }
      case 'src-copy': { var cr = R.copySource(id); if (cr.err) { snack(cr.err); break; } snack('已复制数据源为 ' + cr.id + '（停用态）'); ST.srcId = cr.id; ST.screen = 'src'; paint(false); break; }
      case 'src-parse-one': {
        U.closeModal();
        var pre = R.preCheck(id);
        if (!pre.ok) { snack('解析前检查未通过：' + pre.reason); break; }
        var rt1 = DS.task.runParse({ srcIds: [id], trigger: '手动', triggerFrom: '来源整页重新解析' });
        rt1.done.then(function (t) {
          if (S.resetCache) S.resetCache();
          ST.result = { srcIds: [id], title: (R.source(id) || {}).name || id, time: nowStr(), taskId: t.id, pr: t.output.detail || [] };
          ST.drawer=''; ST.proposal=null; ST.screen = 'result'; ST.srcIssue = false; paint(false);
        });
        break;
      }
      case 'batch-del': {
        var br = R.removeBatch(id);
        U.modal({ title: br.blocked ? '不能删除接入批次' : '删除接入批次 · 需要确认', width: 'min(640px,94vw)',
          body: '<div class="dc-canvas"><div class="dc-prop-warn">' + esc(br.err || '') + '</div><table class="dc-t compact"><thead><tr><th>影响范围</th></tr></thead><tbody>' + (br.impacts || []).map(function (x) { return '<tr><td>' + esc(x) + '</td></tr>'; }).join('') + '</tbody></table>' +
            '<div class="dc-dim dc-pad">只删除批次历史记录；已解析的数据对象保留，需在对象卡片单独删除。</div><div class="dc-row dc-foot"><button class="dc-primary danger" data-act="batch-del-force" data-id="' + esc(id) + '">确认删除批次</button><button class="dc-secondary" data-act="modal-no">取消</button></div></div>' });
        break;
      }
      case 'batch-del-force': { var br2 = R.removeBatchForce(id); U.closeModal(); snack(br2.err || ('已删除接入批次 ' + id)); paint(true); break; }
      case 'src-del': {
        var res = R.remove(id);
        if (res.err) {
          U.modal({ title: res.blocked ? '不能删除数据源' : '删除数据源 · 需要确认', width: 'min(720px, 94vw)',
            body: '<div class="dc-canvas"><div class="dc-prop-warn">' + esc(res.err) + '</div><table class="dc-t compact"><thead><tr><th>受影响内容</th></tr></thead><tbody>' + (res.impacts || []).map(function (x) { return '<tr><td>' + esc(x) + '</td></tr>'; }).join('') + '</tbody></table>' +
              (res.blocked ? '<div class="dc-dim dc-pad">请先在业务对象中解除来源关联或删除对应业务对象，再删除这个数据源。</div><div class="dc-row dc-foot"><button class="dc-secondary" data-act="modal-no">知道了</button></div>' :
                '<div class="dc-dim dc-pad">确认后会移除该来源的解析对象与接入批次记录（均已列入上方影响）。</div><div class="dc-row dc-foot"><button class="dc-primary danger" data-act="src-del-force" data-id="' + esc(id) + '">确认删除（含上述影响）</button><button class="dc-secondary" data-act="modal-no">取消</button></div>') + '</div>' });
        } else { snack('已删除数据源 ' + id); ST.screen = 'canvas'; paint(false); }
        break;
      }
      case 'src-del-force': { var r2 = R.removeForce(id); if (r2.err) { U.closeModal(); snack(r2.err); break; } U.closeModal(); snack('已删除 ' + id + '（移除关联对象 ' + r2.removedObjects + ' 个，接入批次一并移除）'); ST.screen = 'canvas'; paint(false); break; }
      case 'bnd-det': ST.bndDet = !ST.bndDet; refreshFocus(); break;
      case 'purpose-save': case 'purpose-confirm': {
        o = R.object(id); if (!o) break;
        var w0 = document.getElementById('dcFocusWrap') || document.getElementById('dcDrawer') || document;
        var kindSel = w0.querySelector('[data-purpose-kind]');
        var roles = {}; Array.prototype.forEach.call(w0.querySelectorAll('[data-evrole]'), function (s) { roles[s.getAttribute('data-evrole')] = s.value; });
        var rp = S.savePurpose(id, {
          kind: kindSel ? kindSel.value : '',
          grain: (w0.querySelector('[data-purpose-grain]') || {}).value || '',
          roles: roles,
          scope: (w0.querySelector('[data-purpose-scope]') || {}).value || '',
          effectiveFrom: (w0.querySelector('[data-purpose-from]') || {}).value || '',
          effectiveTo: (w0.querySelector('[data-purpose-to]') || {}).value || ''
        });
        if (rp.err) { snack(rp.err); break; }
        S.savePurpose(id, { confirm: act === 'purpose-confirm' });
        delete ST.purposeDraft[id]; ST.skipStash = true;
        snack('来源用途已' + (act === 'purpose-confirm' ? '保存并确认' : '保存为草稿')); paint(true); break;
      }
      case 'note-add': {
        var wa = document.getElementById('dcFocusWrap') || document.getElementById('dcDrawer') || document;
        var rn = S.addNote(id, {
          text: (document.getElementById('dcNoteText') || {}).value || '',
          evidence: (document.getElementById('dcNoteEv') || {}).value || '',
          scope: (document.getElementById('dcNoteScope') || {}).value || ''
        });
        if (rn.err) { snack(rn.err); break; }
        delete ST.noteDraft[id]; ST.skipStash = true;
        snack('已添加人工补充 ' + rn.note.id + '（来源观察未被覆盖）'); paint(true); break;
      }
      case 'note-save': {
        var wrap2 = (el.closest ? el.closest('.dc-note') : null) || document;
        var rn2 = S.editNote(id, el.dataset.note, {
          text: (wrap2.querySelector('[data-note-text]') || {}).value || '',
          evidence: (wrap2.querySelector('[data-note-ev]') || {}).value || '',
          scope: (wrap2.querySelector('[data-note-scope]') || {}).value || '',
          status: (wrap2.querySelector('[data-note-status]') || {}).value || '未确认'
        });
        snack(rn2.err || ('补充 ' + el.dataset.note + ' 已保存修订')); paint(true); break;
      }
      case 'note-del':
        U.modal({ title: '删除人工补充', width: 'min(560px,94vw)', body: '<div class="dc-canvas"><div class="dc-prop-warn">将删除补充 <b>' + esc(el.dataset.note) + '</b>；删除动作写入审计，内容随审计保留。</div><div class="dc-row dc-foot"><button class="dc-primary danger" data-act="note-del-force" data-id="' + esc(id) + '" data-note="' + esc(el.dataset.note) + '">确认删除</button><button class="dc-secondary" data-act="modal-no">取消</button></div></div>' });
        break;
      case 'note-del-force': { var rd = S.removeNote(id, el.dataset.note); U.closeModal(); snack(rd.err || ('已删除补充 ' + el.dataset.note)); paint(true); break; }
      case 'deep-clear': ST.deepMissing = ''; paint(true); break;
      case 'timerole-save': {
        o = R.object(id); if (!o || !S.saveTimeRole) break;
        var w9 = document.getElementById('dcFocusWrap') || document.getElementById('dcDrawer') || document;
        var patch9 = {};
        Array.prototype.forEach.call(w9.querySelectorAll('[data-timerole]'), function (s) { if (s.value) patch9[s.getAttribute('data-timerole')] = s.value; });
        if (!Object.keys(patch9).length) { snack('请先为需要修正的字段选择时间角色'); break; }
        var r9 = S.saveTimeRole(id, patch9, { by: '当前用户', basis: '按业务含义人工指定' });
        snack(r9.err || ('已修正 ' + Object.keys(patch9).length + ' 个字段的时间角色并重新检查')); paint(true); break;
      }
      case 'timerole-clear': {
        if (!S || !DS.state().sem || !DS.state().sem.timeRole) break;
        delete DS.state().sem.timeRole[id]; DS.persist(); DS.bust();
        snack('已清除人工时间角色（回到规则推断）'); paint(true); break;
      }
      case 'srcmap-confirm': {
        o = R.object(id); if (!o || !R.saveFieldSrc) break;
        var mv = String(wrapVal('[data-srcmap="' + code + '"]') || '');
        var parts = mv.split('|'), mix = Number(parts[0]), mnm = parts.slice(1).join('|');
        if (!mnm || isNaN(mix)) { snack('请选择有效源列'); break; }
        var mp = {}; mp[code] = { name: mnm, index: mix };
        var rsMap = R.saveFieldSrc(id, mp, { status: '已确认', by: '当前用户', basis: '人工指定源列' });
        snack(rsMap.err || ('「' + code + '」来源映射已确认为 ' + mnm + '（列 ' + (mix + 1) + '）')); paint(true); break;
      }
      case 'srcmap-adopt': {
        o = R.object(id); if (!o || !R.saveFieldSrc) break;
        var cols0 = R.srcColumns(id), list0 = R.fields(id), cur0 = R.fieldSrc(id), patch0 = {}, dupN = {};
        cols0.forEach(function (c) { dupN[c.name] = (dupN[c.name] || 0) + 1; });
        var skipped = 0;
        list0.forEach(function (f, i) {
          if (cur0[f.code] !== undefined || !cols0[i]) return;
          if (dupN[cols0[i].name] > 1) { skipped++; return; }   /* 批量确认不越过歧义 */
          patch0[f.code] = { name: cols0[i].name, index: cols0[i].index };
        });
        if (!Object.keys(patch0).length) { snack(skipped ? ('有 ' + skipped + ' 个重名列字段需按列号单独指定') : '没有需要确认的自动匹配项'); break; }
        var rsAd = R.saveFieldSrc(id, patch0, { status: '已确认', by: '当前用户', basis: '系统自动匹配同名源列' });
        snack(rsAd.err || ('已确认 ' + Object.keys(patch0).length + ' 个自动匹配项' + (skipped ? ('；' + skipped + ' 个重名列字段需按列号单独指定') : ''))); paint(true); break;
      }
      case 'modal-no': U.closeModal(); break;
      case 'sb-nl': {
        var nlTxt = (document.getElementById('sbNl') || {}).value || '';
        if (!String(nlTxt).trim()) { snack('先用一句话写下约束，例如：只接入工厂 1000、2000，并排除已作废'); break; }
        ST.sbNl = { src: id, text: nlTxt, parsed: S.nl2srcBound(id, nlTxt) };
        paint(true); break;
      }
      case 'sb-nl-ok': {
        if (!ST.sbNl || ST.sbNl.src !== id) break;
        var ap = S.applyNlSrcBound(id, ST.sbNl.parsed);
        ST.sbNl = null;
        snack('公共约束已应用：' + ap.objects + ' 个数据对象自动继承' + (ap.bound.excludeVoided ? ' · 已排除作废' : ''));
        paint(true); break;
      }
      case 'sb-nl-cancel': ST.sbNl = null; paint(true); break;
      case 'sb-nl-clear': {
        S.saveSrcBound(id, { orgs: { plant: [], company: [] }, excludeVoided: false, note: '' });
        ST.sbNl = null; snack('公共约束已清空：所有对象回到各自的接入边界'); paint(true); break;
      }
      case 'cfg-save': {
        var s0 = R.source(id); if (!s0) break;
        var gv2 = function (k) { var el = document.querySelector('[data-cfg="' + k + '"]'); return el ? String(el.value).trim() : ''; };
        var spl = function (t) { return String(t || '').split(/[,，]/).map(function (x) { return x.trim(); }).filter(function (x) { return x; }); };
        var cfg = JSON.parse(JSON.stringify(s0.config || {}));
        if (s0.type === '本地文件') { cfg.folder = gv2('config.folder') || cfg.folder; cfg.exts = spl(gv2('config.exts')).length ? spl(gv2('config.exts')) : cfg.exts; }
        else if (s0.type === '外围系统') {
          ['host', 'client', 'sysnr', 'user', 'conn'].forEach(function (k) { var v = gv2('config.' + k); if (v) cfg[k] = v; });
          var md = spl(gv2('config.modules')); if (md.length) cfg.modules = md;
        } else {
          ['base', 'auth', 'method', 'headers'].forEach(function (k) { var v = gv2('config.' + k); if (v || k === 'headers') cfg[k] = v; });
        }
        var ru = R.update(id, { type: s0.type, name: gv2('name') || s0.name, system: s0.system, desc: gv2('desc'), config: cfg });
        if (ru.err) { snack('保存失败：' + ru.err); break; }
        snack('连接配置已保存' + (ru.needReparse ? '（关联 ' + ru.objects + ' 个数据对象，建议重新解析）' : ''));
        paint(true); break;
      }
      case 'snack-undo': { var fn = ST.snackUndo; ST.snackUndo = null; var se = document.getElementById('dcSnack'); if (se) se.classList.remove('show'); if (fn) fn(); break; }
      case 'snack-x': var se2 = document.getElementById('dcSnack'); if (se2) se2.classList.remove('show'); ST.snackUndo = null; break;
    }
  });
  document.addEventListener('change', function (e) {
    var t = e.target; if (!t || !t.dataset) return;
    if (t.dataset.chg) {
      var o = R.object(t.dataset.id); if (!o) return;
      var b = S.boundary(o.id);
      if (t.dataset.chg === 'tf') setBnd(o, { mode: '按时间范围', timeField: t.value, from: b.from || '近 2 年', to: b.to || '至今', via: '画布基准日期' });
      else if (t.dataset.chg === 'range') {
        if (t.value === 'custom') { setBnd(o, { mode: '按时间范围', from: '', via: '画布自定义范围' }); paint(true); return; }
        setBnd(o, { mode: '按时间范围', years: parseInt(t.value, 10), via: '画布范围切换' });
      }
      else if (t.dataset.chg === 'from' || t.dataset.chg === 'to') {
        var w = document.getElementById('dcFocusWrap') || document.getElementById('dcDrawer');
        var f = w.querySelector('[data-chg="from"][data-id="' + o.id + '"]'), tt = w.querySelector('[data-chg="to"][data-id="' + o.id + '"]');
        if (!f || !f.value) { paint(true); return; } if(tt && tt.value && tt.value<f.value){snack('结束日期不能早于开始日期');paint(true);return;}
        setBnd(o, { mode: '按时间范围', from: f.value, to: (tt && tt.value) || '至今', via: '画布自定义范围' });
      }
      paint(true); return;
    }
    if (t.id === 'wzAuth') { var host = document.getElementById('wzAuthFields'); if (host) host.innerHTML = wizAuthHtml({}); return; }
    if (t.id === 'wzFileIpt') { wizReadFiles(t.files); return; }
    /* 人工改动名称 / 位置后，后续重新选择不再覆盖人工输入 */
    if (t.id === 'wzName' || t.id === 'wzFolder') { if (ST.wiz) ST.wiz.nameAuto = false; if (ST.wiz && t.value) ST.wiz.errFields = (ST.wiz.errFields || []).filter(function (x) { return x !== t.id; }); return; }
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'dcFind') { ST.proposal=null; refreshProposal(); ST.q=t.value.trim(); refreshGrid(); return; }
    if (t.id === 'dcDQ') { ST.dictQ = t.value; paint(true); var nq = document.getElementById('dcDQ'); if (nq) { nq.focus(); try { nq.setSelectionRange(nq.value.length, nq.value.length); } catch (err) { } } return; }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && ST.drawer && !e.defaultPrevented) { var close = document.querySelector('#dcDrawer .dc-drawer-x'); if (close) close.click(); }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList &&
      (e.target.classList.contains('dc-object-card') || e.target.classList.contains('tkx-card') || e.target.classList.contains('dc-rail-item'))) {
      e.preventDefault(); e.target.click();
    }
  });
  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'dcCmdForm') { e.preventDefault(); var ci = document.getElementById('dcCmd'); var v = ci ? ci.value : ''; if (ci) ci.value = ''; runIntent(v); }
  });
  /* 解析闭环的例外队列供任务步骤复用；任务事件驱动画布左侧红绿灯与弹窗刷新 */
  global.OBJQUEUE = queueItems;
  global.DCDECIDE = function (srcIds) {
    var oids = R.objects().filter(function (o) { return srcIds.indexOf(o.src) >= 0; }).map(function (o) { return o.id; });
    U.go('datahub', {}); startDecisions(oids);
  };
  global.DCFILTER = function (src) { ST.src = src || ''; ST.filter = 'all'; ST.fb = '已定位本次解析的对象'; U.go('datahub', {}); };
  if (DS.task && DS.task.subscribe) DS.task.subscribe(function () {
    if (document.getElementById('dcRail')) {
      var rail = document.getElementById('dcRail'); if (rail) rail.innerHTML = railHtml();
      refreshLight();
    }
  });
})(typeof window !== 'undefined' ? window : global);
