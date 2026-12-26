/* ============================================================================
 * v0.21 新增：数据对象详情（接入边界 + 贴源语义）
 *   交互立场：系统先做好、用户看结果；默认只展示推荐结果与已完成的识别，
 *             详细配置与字段编辑按需展开（「调整范围」「仅看待确认」「点字段看详情」）。
 *   做法：包装 datahub 视图 —— 点击对象行进入详情页，其余页面不变。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var U = global.U, DS = global.DS, R = DS.reg, S = DS.sem;
  if (!S) { if (global.console) global.console.error('[views-objcfg] 需要 object-semantics.js'); return; }
  var SEL = { obj: '', adjust: false, preview: false, onlyPending: false, q: '', pick: {}, bulkRole: '', nl: '', nlResult: null,
    view: 'list', sel: {}, dict: '', mOpen: false, mPv: false, mObj: '', menu: false };
  var FLT2 = { sys: '', sem: '', q: '' };
  var TPL = {};   /* 边界模板暂存 */
  function tag(text, cls) { return U.tag(text, cls); }
  function roleOptions(cur) {
    return ['', '主键', '主键/关联键', '关联键', '时间字段', '数值字段', '状态字段', '单位字段', '普通属性']
      .map(function (r) { return '<option value="' + r + '"' + (r === cur ? ' selected' : '') + '>' + (r || '（未识别）') + '</option>'; }).join('');
  }
  /* ---------------- 顶部概览 ---------------- */
  function overview(o, a) {
    var src = R.source(o.src) || {};
    var cs = S.confirmState(o.id);
    return '<div class="od-card">' +
      '<div class="od-head"><span class="btn sm ghost" id="od-back">← 返回对象列表</span>' +
      '<b class="od-title">' + U.esc(o.name) + '</b>' +
      tag(o.parseState, o.parseState === '成功' ? 'ok' : (o.parseState === '无法访问' || o.parseState === '失败' ? 'bad' : 'warn')) +
      tag('语义确认：' + cs, /已确认/.test(cs) ? 'ok' : (/待确认|失败/.test(cs) ? 'warn' : '')) +
      (o.mock ? tag('模拟适配器 MOCK', 'demo') : tag('前端真实解析', 'ok')) + '</div>' +
      U.table({ head: ['项', '内容'], cls: 'compact', rows: [
        ['来源数据源', (src.name || o.src) + '（' + (src.type || '') + ' · ' + (src.system || '') + '）'],
        ['来源位置', o.location],
        ['字段数量', R.fields(o.id).length + ' 个（自动识别 ' + a.counts.自动识别 + ' / 待确认 ' + a.counts.待确认 + ' / 识别失败 ' + a.counts.识别失败 + ' / 已确认 ' + a.counts.已确认 + '）'],
        ['解析状态', o.parseState + (o.parseNote ? '（' + o.parseNote + '）' : '')],
        ['对象类型（自动识别）', a.type.name + '（决定接入边界的推荐口径）'],
        ['来源独立性', '本对象为独立来源对象；与其他来源的相同数据对象原样保留、不合并（业务对象的来源需在业务建模中显式声明）']
      ] }) + '</div>';
  }
  /* ---------------- 区块一：接入边界 ---------------- */
  function boundaryBlock(o, a) {
    var b = S.boundary(o.id);
    var saved = !!b.saved, applied = !!(S.semOf(o.id).apply), pv = SEL.preview ? S.preview(o.id, b) : null;
    var rows = [
      ['接入范围', b.mode + (saved ? '' : '（系统推荐）')],
      ['时间字段', b.timeField || '—'],
      ['时间范围', b.mode === '按时间范围' ? (b.from + ' ~ ' + b.to) : '—'],
      ['其他过滤条件', (b.filters && b.filters.length) ? b.filters.map(function (f) { return f.text || (f.field + ' ' + f.op + ' ' + f.value); }).join('；') : '—'],
      ['组织范围', (b.orgs && (b.orgs.plant.length || b.orgs.company.length)) ? ('工厂 ' + (b.orgs.plant.join('/') || '—') + ' · 账套 ' + (b.orgs.company.join('/') || '—')) : '未限定']
    ];
    var head = '<div class="od-block-t">接入边界' + ' ' +
      (applied ? tag('已生效（按边界接入）', 'ok') : (saved ? tag('已保存（仅登记）', 'warn') : tag('系统推荐', 'b'))) + '</div>' +
      '<div class="od-basis">推荐依据：' + U.esc(b.basis || '—') + '</div>' +
      U.table({ head: ['项', '内容'], cls: 'compact', rows: rows }) +
      '<div class="actions"><span class="btn ghost sm" id="od-adjust">' + (SEL.adjust ? '收起详细配置' : '调整范围') + '</span>' +
      '<span class="btn ghost sm" id="od-preview">' + (SEL.preview ? '收起数据预览' : '预览数据') + '</span>' +
      (o.kind === '知识文档' ? '' : ('<span class="btn primary sm" id="od-apply">' + (applied ? '取消按边界生效' : '按此边界生效接入结果') + '</span>' +
        '<span class="ev-note">生效会改变该对象提供给下游的接入记录数（不会修改来源数据）</span>')) + '</div>';
    if (SEL.adjust) head += adjustForm(o, b);
    if (SEL.preview && pv) head += previewBlock(o, pv);
    return '<div class="od-card">' + head + '</div>';
  }
  function adjustForm(o, b) {
    var fs = R.fields(o.id);
    function fOpt(cur, onlyDate) {
      return ['<option value="">（不指定）</option>'].concat(fs.filter(function (f) {
        if (!onlyDate) return true;
        var t = S.auto(o).fields.filter(function (x) { return x.code === f.code; })[0] || {};
        return t.role === '时间字段';
      }).map(function (f) {
        var t = S.auto(o).fields.filter(function (x) { return x.code === f.code; })[0] || {};
        return '<option value="' + U.esc(f.code) + '"' + (f.code === cur ? ' selected' : '') + '>' + U.esc(f.code + '（' + (t.cn || '') + '）') + '</option>';
      })).join('');
    }
    var filt = (b.filters || []).map(function (f, i) {
      return '<div class="od-filt"><select data-bf="field" data-i="' + i + '">' + fOpt(f.field, false) + '</select>' +
        '<select data-bf="op" data-i="' + i + '">' + ['in', 'notin', 'eq', 'ne', 'gt', 'lt'].map(function (x) {
          return '<option value="' + x + '"' + (x === f.op ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>' +
        '<input data-bf="value" data-i="' + i + '" value="' + U.esc(f.value) + '" placeholder="多个值用英文逗号分隔">' +
        '<span class="btn sm ghost" data-bf-del="' + i + '">删除</span></div>';
    }).join('');
    return '<div class="od-adjust"><div class="tbl-cap">详细配置（仅在需要时使用）</div>' +
      '<div class="od-filt"><span class="od-lb">接入范围</span><select id="od-mode">' +
      ['全量', '按时间范围', '按条件筛选'].map(function (m) { return '<option' + (m === b.mode ? ' selected' : '') + '>' + m + '</option>'; }).join('') +
      '</select><span class="od-lb">时间字段</span><select id="od-tf">' + fOpt(b.timeField, true) + '</select>' +
      '<span class="od-lb">时间范围</span><input id="od-from" value="' + U.esc(b.from || '') + '" placeholder="如：近 2 年" style="width:120px">' +
      '<span class="od-lb">至</span><input id="od-to" value="' + U.esc(b.to || '') + '" placeholder="至今" style="width:100px"></div>' +
      (filt || '') + '<div class="actions"><span class="btn sm ghost" id="od-addf">添加过滤条件</span></div>' +
      '<div class="od-filt"><span class="od-lb">组织范围</span><input id="od-plant" value="' + U.esc((b.orgs && b.orgs.plant || []).join(',')) + '" placeholder="工厂，多个用逗号分隔" style="width:180px">' +
      '<input id="od-company" value="' + U.esc((b.orgs && b.orgs.company || []).join(',')) + '" placeholder="账套 / 公司" style="width:180px"></div>' +
      '<div class="od-filt"><span class="od-lb">用一句话描述接入要求（AI 转条件，需确认）</span></div>' +
      '<div class="od-filt"><input id="od-nl" value="' + U.esc(SEL.nl) + '" placeholder="例如：只接入近两年已过账的采购收货记录，排除已作废记录" style="flex:1">' +
      '<span class="btn sm primary" id="od-nl-run">转成条件</span></div>' +
      (SEL.nlResult ? nlResultBlock(SEL.nlResult) : '') +
      '<div class="actions"><span class="btn primary sm" id="od-save">保存接入边界</span>' +
      '<span class="btn ghost sm" id="od-reset">恢复系统推荐</span>' +
      '<span class="tbl-cap" style="margin:0">' + U.esc('接入范围过滤决定哪些记录进入平台；来源中的删除 / 冻结 / 关闭状态会被保留，业务有效性由后续业务模型与分析规则判断，不因存在删除标记就滤掉历史数据。') + '</span></div></div>';
  }
  function nlResultBlock(r) {
    return '<div class="od-nlres"><b>规则式解析结果（未接大模型，需你确认）</b>' +
      (r.applied.length ? U.table({ head: ['类型', '生成的条件'], rows: r.applied.map(function (x) { return [x.kind, x.text]; }), cls: 'compact' }) : '') +
      (r.unmatched.length ? '<div class="tip">' + r.unmatched.map(function (x) { return U.esc(x); }).join('<br>') + '</div>' : '') +
      '<div class="actions"><span class="btn sm primary" id="od-nl-apply">采纳这些条件</span>' +
      '<span class="ev-note">采纳后写入上方详细配置，仍需点「保存接入边界」才生效</span></div></div>';
  }
  function previewBlock(o, pv) {
    var stat = U.statBar([{ label: '预计接入记录', value: pv.kept }, { label: '将被过滤', value: pv.dropped, tone: pv.dropped ? 'warn' : '' },
      { label: '来源记录合计', value: pv.total }, { label: '查询耗时', value: pv.ms + ' ms', sub: pv.mock ? 'MOCK 计算' : '本地真实过滤' }]);
    return '<div class="od-pv">' + stat +
      '<div class="tip">' + U.esc(pv.note) + '｜当前条件：' + U.esc(pv.mode + (pv.mode === '按时间范围' ? ('（' + pv.timeField + '，' + pv.from + ' ~ ' + pv.to + '）') : '') +
        (pv.filters && pv.filters.length ? ('；' + pv.filters.map(function (f) { return f.field + ' ' + f.op + ' ' + f.value; }).join('；')) : '')) + '</div>' +
      U.table({ head: pv.head, rows: pv.samples, cls: 'compact', note: '代表性样例（最多 20 条）' }) + '</div>';
  }
  /* ---------------- 区块二：贴源语义 ---------------- */
  function semanticsBlock(o, a) {
    var fs = S.fieldsWithEdits(o);
    var list = fs.filter(function (x) {
      if (SEL.onlyPending && x.status !== '待确认' && x.status !== '识别失败') return false;
      if (SEL.q && (x.code + x.cn + x.role).toLowerCase().indexOf(SEL.q.toLowerCase()) < 0) return false;
      return true;
    });
    var summary = S.summaryText(o.id), manual = !!(S.semOf(o.id).summary);
    var head = '<div class="od-block-t">贴源语义 ' + tag(manual ? '描述已人工修改' : '描述自动生成', manual ? 'warn' : 'b') +
      ' ' + tag(SEL.onlyPending ? '仅看待确认（' + fs.filter(function (x) { return x.status === '待确认' || x.status === '识别失败'; }).length + '）' : '全部字段', '') + '</div>' +
      '<div class="tbl-cap">对象级语义（自动生成，可直接修改）</div>' +
      '<div class="od-filt"><input id="od-sum" value="' + U.esc(summary) + '" style="flex:1"></div>' +
      '<div class="actions"><span class="btn ghost sm" id="od-sum-save">保存描述</span>' +
      '<span class="btn ghost sm" id="od-obj-confirm">' + (S.semOf(o.id).confirmed ? '取消确认对象语义' : '确认对象语义') + '</span>' +
      '<span class="ev-note">本页只解释来源对象与其字段含义，不定义企业最终业务对象（由业务建模决定）</span></div>';
    head += '<div class="od-filt" style="margin-top:10px"><input id="od-q" value="' + U.esc(SEL.q) + '" placeholder="搜索字段 / 中文含义 / 语义角色" style="width:260px">' +
      '<span class="btn sm ghost" id="od-pending">' + (SEL.onlyPending ? '显示全部字段' : '仅看待确认字段') + '</span>' +
      '<span class="btn sm primary" id="od-adopt">一键采纳全部高置信度建议</span>' +
      '<span class="od-lb">批量改语义角色</span><select id="od-brole">' + roleOptions(SEL.bulkRole) + '</select>' +
      '<span class="btn sm ghost" id="od-bapply">应用到勾选</span>' +
      '<span class="btn sm ghost" id="od-ball">全选 / 取消</span></div>';
    var rows = list.map(function (x) {
      var st = x.status === '已确认' ? tag('已确认', 'ok') : (x.status === '待确认' ? tag('待确认', 'warn') : (x.status === '识别失败' ? tag('识别失败', 'bad') : tag('自动识别', '')));
      return ['<input type="checkbox" data-pick="' + U.esc(x.code) + '"' + (SEL.pick[x.code] ? ' checked' : '') + '>',
        '<span class="od-code">' + U.esc(x.code) + '</span>', U.esc(x.cn), U.esc(x.role || '—'),
        U.esc([x.caliber, x.refText].filter(function (y) { return y; }).join(' · ') || '—') + (x.note ? '<div class="tbl-cap" style="margin:0">' + U.esc(x.note) + '</div>' : ''),
        st];
    });
    return '<div class="od-card">' + head + U.table({ head: ['选', '字段', '中文含义', '语义角色', '单位 / 口径（含关联字段）', '识别状态'],
      rows: rows, raw: true, cls: 'compact',
      note: '共 ' + fs.length + ' 个字段，当前显示 ' + list.length + ' 个；点击字段行可看详情（点击「字段」列）或直接用批量操作处理' }) + '</div>';
  }
  /* ---------------- 字段详情抽屉 ---------------- */
  function fieldDrawer(o, code) {
    var fs = S.fieldsWithEdits(o), x = fs.filter(function (y) { return y.code === code; })[0]; if (!x) return;
    var auto = S.auto(o).fields.filter(function (y) { return y.code === code; })[0] || {};
    var rows = R.rowsOf(o), i = -1;
    R.fields(o.id).forEach(function (f, k) { if (f.code === code) i = k; });
    var total = rows.length, blank = 0, dist = {};
    rows.forEach(function (r) {
      var v = String(r[i] === undefined ? '' : r[i]);
      if (v === '') blank++; else dist[v] = (dist[v] || 0) + 1;
    });
    var top = Object.keys(dist).sort(function (a2, b2) { return dist[b2] - dist[a2]; }).slice(0, 5)
      .map(function (k) { return k + '（' + dist[k] + '）'; }).join('　');
    var body = U.table({ head: ['项', '内容'], cls: 'compact', rows: [
      ['字段原始名称', x.code], ['中文含义', x.cn], ['数据类型', x.type || (R.fields(o.id).filter(function (f) { return f.code === code; })[0] || {}).type || '—'],
      ['样本值', (auto.samples || (R.fields(o.id).filter(function (f) { return f.code === code; })[0] || {}).samples || []).slice(0, 5).join(' / ')],
      ['空值率', total ? (Math.round(blank / total * 1000) / 10 + '%') : '—'], ['常见值分布', top || '—'],
      ['自动识别依据', auto.how || '—'], ['语义角色（自动）', auto.role || '—'], ['单位 / 口径（自动）', auto.caliber || auto.unit || '—']
    ] }) +
      (x.hist && x.hist.length ? U.table({ head: ['时间', '修改前', '修改后', '说明'], cls: 'compact',
        rows: x.hist.map(function (h) { return [h.at, h.from, h.to, h.note || '']; }), note: '人工修改记录（自动识别结果始终保留）' })
        : '<div class="tbl-cap">尚无人工修改记录</div>') +
      '<div class="od-filt"><span class="od-lb">中文含义</span><input id="fd-cn" value="' + U.esc(x.cn) + '" style="width:200px">' +
      '<span class="od-lb">语义角色</span><select id="fd-role">' + roleOptions(x.role) + '</select></div>' +
      '<div class="od-filt"><span class="od-lb">单位 / 口径备注</span><input id="fd-cal" value="' + U.esc(x.caliber || '') + '" style="width:260px">' +
      '<span class="od-lb">人工备注</span><input id="fd-note" value="' + U.esc(x.note || '') + '" style="width:200px"></div>' +
      '<div class="actions"><span class="btn primary sm" id="fd-save">保存并确认</span>' +
      '<span class="btn ghost sm" id="fd-restore">恢复系统自动识别结果</span>' +
      (x.manual ? tag('已有人工修改（' + x.manualAt + '）', 'warn') : tag('尚未人工修改', '')) + '</div>';
    U.drawer({ title: U.esc('字段详情 · ' + x.code), tag: (x.status === '已确认' ? tag('已确认', 'ok') : tag(x.status, x.status === '待确认' ? 'warn' : '')), body: body,
      kind: 'objfield' });
  }
  /* ---------------- 详情页装配 ---------------- */
  function detailPane(objId) {
    var o = R.object(objId);
    if (!o) return '<div class="tip">对象不存在或已被删除。<span class="btn sm ghost" id="od-back">返回对象列表</span></div>';
    var a = S.auto(o);
    return '<div class="od">' + overview(o, a) + boundaryBlock(o, a) + semanticsBlock(o, a) + '</div>';
  }
  /* ---------------- 对象列表（本页只维护两件事：语义 + 边界） ---------------- */
  function selIds() { return Object.keys(SEL.sel).filter(function (k) { return SEL.sel[k]; }); }
  /* 待人工维护的字段数（-1 = 解析未完成，无法计算，不虚构） */
  function pendOf(o) {
    if (o.parseState === '无法访问' || o.parseState === '失败' || !R.fields(o.id).length) return -1;
    var fs = S.fieldsWithEdits(o);
    return fs.filter(function (x) { return x.status === '待确认' || x.status === '识别失败'; }).length;
  }
  /* 对象可用的基准日期字段（语义角色优先，其次字段类型；都没有就如实说明） */
  function dateFields(o) {
    var fs = S.fieldsWithEdits(o).filter(function (x) { return x.role === '时间字段'; }).map(function (x) { return x.code; });
    if (fs.length) return fs;
    return R.fields(o.id).filter(function (f) { return f.type === '日期'; }).map(function (f) { return f.code; });
  }
  /* 边界概要：b=合并后边界；objF=对象级条件；pubF=数据源公共条件；brief=列表展示文本 */
  function bndOf(o) {
    var b = S.boundary(o.id); if (!b) return null;
    var objF = (b.filters || []).filter(function (f) { return !/继承自数据源/.test(f.text || ''); });
    var pubF = (b.filters || []).filter(function (f) { return /继承自数据源/.test(f.text || ''); });
    var brief;
    if (b.mode === '全量') brief = '全量';
    else if (b.mode === '按时间范围') {
      var m = /近\s*(\d+)\s*年/.exec(b.from || '');
      brief = m ? ('近 ' + m[1] + ' 年') : (b.from ? (String(b.from).slice(0, 10) + ' 起') : '按时间范围');
    } else brief = '条件筛选' + (objF.length ? ('（' + objF.length + ' 条）') : '');
    return { b: b, objF: objF, pubF: pubF, brief: brief };
  }
  /* 设置边界并立即生效（保存 + 按新边界重新接入）。
     改为「全量 / 按时间范围」会移除对象级条件（数据源公共条件不受影响，仍在数据源管理页配置）；审计留痕 */
  function setBoundary(o, patch) {
    var cur = bndOf(o);
    if (!cur) { U.toast('对象不存在'); return null; }
    var b = cur.b;
    var b2 = { mode: b.mode, timeField: b.timeField || (dateFields(o)[0] || ''), from: b.from || '', to: b.to || '至今',
      filters: (b.filters || []).slice(), orgs: b.orgs || { plant: [], company: [] }, nl: b.nl || '',
      basis: '人工调整（' + (patch.via || '对象列表') + '）' };
    var dropped = cur.objF.length;
    if (patch.mode === '全量' || patch.mode === '按时间范围') {
      b2.mode = patch.mode;
      b2.filters = cur.pubF.slice();
      if (patch.mode === '按时间范围') {
        if (patch.timeField) b2.timeField = patch.timeField;
        if (!b2.timeField) { U.toast('「' + o.name + '」没有可识别的时间字段，未改为时间范围（不虚构条件）'); return null; }
        if (patch.from) { b2.from = patch.from; b2.to = patch.to || '至今'; }
        else if (patch.years) { b2.from = '近 ' + patch.years + ' 年'; b2.to = '至今'; }
        else if (!b2.from) { b2.from = '近 2 年'; b2.to = '至今'; }
      }
    }
    var r1 = S.saveBoundary(o.id, b2);
    if (r1.err) { U.toast(r1.err); return null; }
    var r2 = S.applyBoundary(o.id, true);
    var pv = (r2 && r2.preview) || r1.preview;
    if (!patch.silent) U.toast('「' + o.name + '」边界已生效：接入 ' + (pv ? pv.kept : '—') + ' 条（原 ' + (pv ? pv.total : '—') + ' 条）' +
      (dropped ? ('；已移除 ' + dropped + ' 条对象级条件（数据源公共条件不受影响）') : ''));
    return pv;
  }
  function sysKeyOf(o, srcs) {
    var s = srcs.filter(function (x) { return x.id === o.src; })[0] || {};
    var y = s.system || s.type || '';
    return /SAP/i.test(y) ? 'SAP' : (/本地/.test(y) ? '本地文件' : (y || '其他'));
  }
  function pageList() {
    var srcs = R.sources(), all = R.objects();
    return all.filter(function (o) {
      var hitQ = !FLT2.q || (o.name + ' ' + (o.sysName || '')).toLowerCase().indexOf(FLT2.q.toLowerCase()) >= 0;
      var hitSys = !FLT2.sys || sysKeyOf(o, srcs) === FLT2.sys;
      var p = pendOf(o);
      var hitSem = !FLT2.sem || (FLT2.sem === 'auto' ? p === 0 : p > 0);
      return hitQ && hitSys && hitSem;
    });
  }
  function listPane() {
    var srcs = R.sources();
    var all = R.objects();
    var nameCount = {};
    all.forEach(function (o) { nameCount[o.name] = (nameCount[o.name] || 0) + 1; });
    var list = pageList();
    var n = selIds().length;
    /* 顶部：只保留 3 个核心动作（批量设边界 / 确认未匹配语义 / 刷新解析） */
    var toolbar = '<div class="tkx-top">' +
      '<label class="tkx-ck"><input type="checkbox" id="b-all"' + (list.length && n >= list.length ? ' checked' : '') + '> 全选</label>' +
      '<span class="tkx-count">已选 <b>' + n + '</b> 项</span>' +
      '<span class="tkx-menu-wrap"><span class="btn sm primary" id="b-batch">批量设边界 ▾</span>' +
      (SEL.menu ? ('<div class="tk-menu tkx-menu">' +
        '<div data-bb="all">全量</div>' +
        '<div data-bb="2">近 2 年</div>' +
        '<div data-bb="1">近 1 年</div>' +
        '<div data-bb="custom">自定义时间范围…</div></div>') : '') + '</span>' +
      '<span class="btn sm tkx-2nd" id="b-confirm-sem">确认未匹配语义</span>' +
      '<span class="btn sm tkx-2nd" id="b-refresh">刷新解析</span>' +
      '<span class="tkx-sp"></span>' +
      '<span class="tkx-link" id="b-dict">字段字典 →</span>' +
      '</div>';
    /* 筛选：来源 / 语义状态 / 搜索（一行） */
    var seen = {}, sysOpts = [];
    all.forEach(function (o) { var k = sysKeyOf(o, srcs); if (k && !seen[k]) { seen[k] = 1; sysOpts.push(k); } });
    ['SAP', '本地文件', 'API'].forEach(function (k) { if (seen[k] && sysOpts.indexOf(k) < 0) sysOpts.push(k); });
    var filters = '<div class="tkx-filters">' +
      '<select id="f-sys">' + ['<option value="">全部来源</option>'].concat(sysOpts.map(function (k) {
        return '<option value="' + U.esc(k) + '"' + (k === FLT2.sys ? ' selected' : '') + '>' + U.esc(k === '本地文件' ? '本地文件（Excel 等）' : k) + '</option>';
      })).join('') + '</select>' +
      '<select id="f-sem">' + [['', '全部语义状态'], ['auto', '已自动匹配'], ['pending', '待人工维护']].map(function (x) {
        return '<option value="' + x[0] + '"' + (x[0] === FLT2.sem ? ' selected' : '') + '>' + x[1] + '</option>';
      }).join('') + '</select>' +
      '<span class="tk-search"><i>🔍</i><input id="o2-q" value="' + U.esc(FLT2.q) + '" placeholder="搜索数据对象"></span>' +
      '<span class="tkx-note">共 ' + all.length + ' 个对象 · 当前 ' + list.length + ' 个</span></div>';
    var rows = list.map(function (o) {
      var bd = bndOf(o);
      var p = pendOf(o);
      var nameCell = '<b>' + U.esc(o.name) + '</b>' +
        (nameCount[o.name] > 1 ? '<span class="tk-multi" title="存在来自不同来源的同名对象（原样保留，需由业务对象显式声明来源）">多源</span>' : '') +
        '<span class="tkx-src">' + U.esc(sysKeyOf(o, srcs)) + '</span>' +
        '<div class="tk-sub">' + U.esc((o.sysName || '') + ' · ' + o.location) + (p < 0 ? ' · <span class="tkx-warn">解析未完成</span>' : '') + '</div>';
      var bCell;
      if (!bd) bCell = '<span class="tkx-muted">—</span>';
      else if (bd.b.mode === '按条件筛选') bCell = '<span class="tkx-bchip tk-tip" data-tip="' + U.esc(bd.b.basis || '按条件筛选：进入「维护」查看与调整') + '">🔎 ' + U.esc(bd.brief) + '</span>';
      else {
        var isTime = bd.b.mode === '按时间范围';
        var curYr = isTime ? ((/近\s*(\d+)\s*年/.exec(bd.b.from || '') || [])[1] || '') : '';
        var curCustom = isTime && !curYr;
        bCell = '<select class="tkx-bsel" data-bsel="' + U.esc(o.id) + '">' +
          [['all', '全量', bd.b.mode === '全量'], ['2', '近 2 年', isTime && curYr === '2'], ['1', '近 1 年', isTime && curYr === '1'],
           ['3', '近 3 年', isTime && curYr === '3'], ['custom', '自定义…', curCustom]].map(function (x) {
            return '<option value="' + x[0] + '"' + (x[2] ? ' selected' : '') + '>' + x[1] + '</option>';
          }).join('') + '</select>';
      }
      var semCell;
      if (p < 0) semCell = '<span class="tkx-sem bad" title="解析未完成：' + U.esc(o.parseNote || o.parseState) + '"><i></i>解析异常</span>';
      else if (p > 0) semCell = '<span class="tk-todo" data-maint="' + U.esc(o.id) + '" title="点击进入维护：处理未匹配字段"><i></i>待维护（' + p + ' 项）</span>';
      else semCell = '<span class="tkx-sem ' + (S.semOf(o.id).confirmed ? 'ok' : 'auto') + '" title="' + (S.semOf(o.id).confirmed ? '语义已人工确认' : '系统自动匹配，未经人工确认') + '"><i></i>已自动匹配</span>';
      return ['<input type="checkbox" data-sel2="' + U.esc(o.id) + '"' + (SEL.sel[o.id] ? ' checked' : '') + '>',
        nameCell, bCell, semCell,
        '<span class="btn sm tkx-2nd" data-maint="' + U.esc(o.id) + '">维护</span>' +
        '<span class="btn sm ghost" data-open="' + U.esc(o.id) + '">详情</span>'];
    });
    return '<div class="tkx">' + toolbar + filters + U.table({ head: ['选', '数据对象', '接入边界', '语义状态', '操作'],
      rows: rows, raw: true, rowAttr: function (r, i) { return 'data-orow="' + list[i].id + '"'; },
      note: '本页只维护两件事：语义（系统自动匹配，仅处理未匹配项）与边界（默认全量，可改近 N 年 / 自定义范围）；修改即生效并重新计算接入记录' }) + '</div>';
  }
  /* ---------------- 右侧维护抽屉：上半 接入边界 / 下半 字段与对象语义 ---------------- */
  function maintBody(o) {
    var bd = bndOf(o), b = bd.b, p = pendOf(o);
    var pv = S.preview(o.id);
    var dts = dateFields(o);
    if (p < 0) {
      return '<div class="tkx-sec"><div class="tkx-sec-t">接入边界 ' + tag(String(o.parseState), 'bad') + '</div>' +
        '<div class="tip">该对象解析未完成（' + U.esc(o.parseNote || o.parseState) + '）：无法维护边界与语义；请先在「数据源管理」处理解析问题，再回来维护。</div></div>' +
        '<div class="tkx-sec"><div class="tkx-sec-t">字段与对象语义</div><div class="tkx-note">解析未完成，暂无字段可维护（不虚构字段）。</div></div>';
    }
    var s1 = '<div class="tkx-sec"><div class="tkx-sec-t">接入边界 ' +
      tag(S.semOf(o.id).apply ? '已生效' : (b.saved ? '已保存' : '系统推荐'), S.semOf(o.id).apply ? 'ok' : 'warn') + '</div>' +
      '<div class="tkx-row">' +
      '<label class="tkx-rd"><input type="radio" name="mbm" value="全量" data-mb-mode="全量"' + (b.mode === '全量' ? ' checked' : '') + '> 全量</label>' +
      '<label class="tkx-rd"><input type="radio" name="mbm" value="按时间范围" data-mb-mode="按时间范围"' + (b.mode === '按时间范围' ? ' checked' : '') + '> 按时间范围（默认近 2 年）</label>' +
      '</div>';
    if (b.mode === '按条件筛选') s1 += '<div class="tkx-note">当前为「按条件筛选」（对象级条件 ' + bd.objF.length + ' 条' + (bd.pubF.length ? (' + 数据源公共条件 ' + bd.pubF.length + ' 条') : '') + '）；选择上方任一模式会覆盖它（对象级条件被移除并留审计，公共条件保留）。</div>';
    if (b.mode === '按时间范围') {
      var mYr = (/近\s*(\d+)\s*年/.exec(b.from || '') || [])[1] || '';
      var isAbs = !mYr && /^\d{4}-\d{2}-\d{2}$/.test(String(b.from || '').trim());
      s1 += '<div class="tkx-row"><span class="tkx-lb">基准日期字段</span>' +
        (dts.length ? '<select class="tkx-ipt" data-mb-tf>' + dts.map(function (c) {
          return '<option value="' + U.esc(c) + '"' + (c === b.timeField ? ' selected' : '') + '>' + U.esc(c) + '</option>';
        }).join('') + '</select>' : '<span class="tkx-warn">本对象没有可识别的时间字段</span>') +
        '<span class="tkx-lb">范围</span><select class="tkx-ipt" data-mb-range>' +
        [['1', '近 1 年'], ['2', '近 2 年'], ['3', '近 3 年'], ['custom', '自定义']].map(function (x) {
          var on = (x[0] === 'custom') ? isAbs : (mYr === x[0]);
          return '<option value="' + x[0] + '"' + (on ? ' selected' : '') + '>' + x[1] + '</option>';
        }).join('') + '</select></div>';
      if (isAbs) s1 += '<div class="tkx-row"><span class="tkx-lb">起</span><input type="date" class="tkx-ipt" data-mb-from value="' + U.esc(String(b.from).trim().slice(0, 10)) + '">' +
        '<span class="tkx-lb">止（留空 = 至今）</span><input type="date" class="tkx-ipt" data-mb-to value="' + U.esc(/^\d{4}-\d{2}-\d{2}$/.test(String(b.to || '').trim()) ? String(b.to).trim().slice(0, 10) : '') + '"></div>';
    }
    if ((b.filters || []).length) {
      s1 += '<div class="tkx-cond">' + b.filters.map(function (f) {
        var inh = /继承自数据源/.test(f.text || '');
        return '<span class="tkx-chip' + (inh ? ' inh' : '') + '" title="' + U.esc(f.text || (f.field + ' ' + f.op + ' ' + f.value)) + '">' +
          U.esc((inh ? '数据源 · ' : '') + (f.text || (f.field + ' ' + f.op + ' ' + f.value))) + '</span>';
      }).join('') + '</div>' +
      '<div class="tkx-note">「数据源 ·」开头的是数据源公共条件（在「数据源管理」配置，本抽屉不改动）；其余为对象级条件，改为「全量 / 按时间范围」时会被移除（审计留痕）。</div>';
    }
    s1 += '<div class="tkx-row">当前接入 <b>' + (pv ? pv.kept : '—') + '</b> 条（来源共 ' + (pv ? pv.total : '—') + ' 条）· 修改即生效</div>' +
      '<div class="tkx-row"><span class="tkx-link" data-md-tpl="save">存为模板</span>' +
      '<span class="tkx-link" data-md-tpl="apply">套用模板' + (TPL.mode ? ('（' + U.esc(TPL.fromName || '') + '）') : '（暂无）') + '</span>' +
      '<span class="tkx-link" data-md="pv">' + (SEL.mPv ? '收起数据预览' : '预览数据（前 10 行）') + '</span></div>';
    if (SEL.mPv && pv) s1 += U.table({ head: pv.head.slice(0, 6), rows: pv.samples.slice(0, 10).map(function (r) { return r.slice(0, 6); }), cls: 'compact', note: '按当前边界过滤后的前 10 行样例（仅显示前 6 列）' });
    s1 += '</div>';
    var fs = S.fieldsWithEdits(o);
    var pending = fs.filter(function (x) { return x.status === '待确认' || x.status === '识别失败'; });
    var sum = S.summaryText(o.id), manual = !!(S.semOf(o.id).summary);
    var s2 = '<div class="tkx-sec"><div class="tkx-sec-t">字段与对象语义 ' +
      tag(pending.length ? ('待维护 ' + pending.length + ' 项') : '已自动匹配', pending.length ? 'warn' : 'ok') + '</div>' +
      '<div class="tkx-row"><span class="tkx-lb">对象语义</span><input class="tkx-ipt" id="md-sum" value="' + U.esc(sum) + '" style="flex:1;min-width:260px">' +
      '<span class="btn sm tkx-2nd" id="md-sum-save">保存</span>' +
      '<span class="btn sm tkx-2nd" id="md-obj-confirm">' + (S.semOf(o.id).confirmed ? '取消确认对象语义' : '确认对象语义') + '</span>' +
      (manual ? tag('已人工修改', 'warn') : '') + '</div>';
    if (pending.length) {
      s2 += '<div class="tkx-note">以下字段系统未能自动匹配（低置信度 / 识别失败）。给出中文语义后点「保存」，保存即确认为人工口径（自动识别结果保留在修改历史里）。</div>';
      s2 += pending.map(function (x) {
        return '<div class="tkx-mf"><code>' + U.esc(x.code) + '</code>' +
          '<span class="tkx-lb">系统建议：</span><span>' + U.esc(x.cn || '—') + ' · ' + U.esc(x.role || '—') + (x.conf ? (' · 置信度 ' + U.esc(x.conf)) : '') + '</span>' +
          '<input class="tkx-ipt" data-mf-cn="' + U.esc(x.code) + '" value="' + U.esc(x.cn || '') + '" placeholder="中文语义" style="width:130px">' +
          '<input class="tkx-ipt" data-mf-cal="' + U.esc(x.code) + '" value="' + U.esc(x.caliber || '') + '" placeholder="单位 / 口径" style="width:120px">' +
          '<span class="btn sm tkx-2nd" data-mf-save="' + U.esc(x.code) + '">保存</span></div>';
      }).join('');
    }
    s2 += '<div class="tkx-row"><span class="tkx-link" data-md="mopen">' + (SEL.mOpen ? '收起已匹配字段' : ('已匹配 ' + (fs.length - pending.length) + ' 项 ▾')) + '</span>' +
      '<span class="tkx-link" data-md="detail">打开完整详情 →</span></div>';
    if (SEL.mOpen) {
      s2 += U.table({ head: ['字段', '中文语义', '语义角色', '状态'], cls: 'compact',
        rows: fs.filter(function (x) { return x.status !== '待确认' && x.status !== '识别失败'; }).map(function (x) {
          return [U.esc(x.code), U.esc(x.cn), U.esc(x.role || '—'), x.status === '已确认' ? tag('人工确认', 'ok') : tag('自动识别', '')];
        }) });
    }
    s2 += '</div>';
    return s1 + s2;
  }
  function openMaint(id) {
    var o = R.object(id); if (!o) return;
    SEL.mObj = id;
    var p = pendOf(o);
    U.drawer({ title: U.esc('维护 · ' + o.name), kind: 'objmaint',
      tag: tag(o.parseState === '成功' ? (p > 0 ? ('待维护 ' + p + ' 项') : '已自动匹配') : String(o.parseState), p > 0 ? 'warn' : (p < 0 ? 'bad' : 'ok')),
      body: maintBody(o) });
  }
  function customRangeModal(ids) {
    U.modal({ title: '批量设置自定义时间范围（' + ids.length + ' 个对象）', width: 'min(540px, 94vw)',
      body: '<div class="tkx-row"><span class="tkx-lb">起</span><input type="date" class="tkx-ipt" id="cr-from">' +
        '<span class="tkx-lb">止（留空 = 至今）</span><input type="date" class="tkx-ipt" id="cr-to"></div>' +
        '<div class="tkx-note">将按各对象默认的基准日期字段过滤；没有可识别时间字段的对象会被跳过并列出，不做静默处理。</div>' +
        '<div class="actions"><span class="btn sm primary" id="cr-go">应用并生效</span><span class="btn sm ghost" id="cr-cancel">取消</span></div>' });
    var go = U.$('#cr-go');
    if (go) go.onclick = function () {
      var from = (U.$('#cr-from') || {}).value || '';
      var to = (U.$('#cr-to') || {}).value || '';
      if (!from) { U.toast('请选择起始日期'); return; }
      U.closeModal();
      var okN = 0, totK = 0, totT = 0, skip = [];
      ids.forEach(function (id) {
        var o = R.object(id); if (!o) return;
        var pv = setBoundary(o, { mode: '按时间范围', from: from, to: (to || '至今'), via: '批量自定义范围', silent: true });
        if (pv) { okN++; totK += pv.kept; totT += pv.total; } else skip.push(o.name);
      });
      U.toast('自定义范围已生效：' + okN + ' 个对象，接入合计 ' + totK + ' 条（原 ' + totT + ' 条）' +
        (skip.length ? ('；跳过 ' + skip.length + ' 个（无时间字段）：' + skip.slice(0, 3).join('、')) : ''));
      U.paintView();
    };
    var c = U.$('#cr-cancel'); if (c) c.onclick = U.closeModal;
  }
  /* ---------------- v0.22：字段字典（跨对象一次改，同步所有出现的对象） ---------------- */
  function dictPane() {
    var d = S.fieldDict();
    var q = (SEL.q || '').toLowerCase();
    var list = d.filter(function (x) { return !q || (x.code + x.cn + x.role).toLowerCase().indexOf(q) >= 0; });
    var bar = '<div class="actions" style="margin-bottom:10px;flex-wrap:wrap">' +
      '<input id="d-q" value="' + U.esc(SEL.q) + '" placeholder="搜索字段 / 中文含义 / 语义角色" style="width:260px;padding:6px 9px;border:1px solid #E2E8F0;border-radius:8px">' +
      '<span class="btn ghost sm" id="d-back">返回对象列表</span>' +
      '<span class="ev-note">共 ' + d.length + ' 个字段（按出现对象数排序）｜改一次 → 同步到所有出现该字段的对象；默认只填充尚未人工修改的项</span></div>';
    var rows = list.map(function (x) {
      var st = x.diff ? tag('口径存在差异', 'warn') : tag('口径一致', 'ok');
      return [U.esc(x.code), U.esc(x.cn), U.esc(x.role || '—'), U.esc(x.caliber || '—'),
        x.objs.length + ' 个', st, x.manual ? tag('人工确认 ' + x.manual, 'warn') : tag('全部自动识别', ''),
        '<span class="btn sm ghost" data-dict="' + U.esc(x.code) + '">编辑并同步</span>'];
    });
    return bar + U.table({ head: ['字段', '中文含义', '语义角色', '单位 / 口径', '出现对象数', '口径一致性', '人工确认', '操作'],
      rows: rows, raw: true, note: '字段字典把"字段级语义"从逐对象维护升级为按字段一次成型，避免同一字段在不同对象里口径不一致' });
  }
  function dictDrawer(code) {
    var d = S.fieldDict().filter(function (x) { return x.code === code; })[0]; if (!d) return;
    var body = U.table({ head: ['出现于对象', '来源系统', '当前中文含义', '当前角色', '状态'],
      rows: d.objs.map(function (o) { return [o.id + ' ' + o.name, o.sys, o.cn, o.role, o.status]; }), cls: 'compact',
      note: '共 ' + d.objs.length + ' 个对象包含该字段' }) +
      '<div class="od-filt"><span class="od-lb">中文含义</span><input id="dd-cn" value="' + U.esc(d.cn) + '" style="width:200px">' +
      '<span class="od-lb">语义角色</span><select id="dd-role">' + roleOptions(d.role) + '</select>' +
      '<span class="od-lb">单位 / 口径</span><input id="dd-cal" value="' + U.esc(d.caliber || '') + '" style="width:220px"></div>' +
      '<div class="od-filt"><span class="od-lb">备注</span><input id="dd-note" value="" placeholder="如：企业统一口径" style="width:260px">' +
      '<label style="margin-left:10px"><input type="checkbox" id="dd-force"> 强制覆盖已人工确认的项</label></div>' +
      '<div class="actions"><span class="btn primary sm" id="dd-save">应用到所有出现该字段的对象</span>' +
      '<span class="ev-note">默认跳过已人工确认的对象（不覆盖你的判断）；勾选「强制覆盖」才覆盖</span></div>';
    U.drawer({ title: U.esc('字段字典 · ' + code), tag: tag(d.objs.length + ' 个对象', 'b'), body: body, kind: 'objfield' });
  }
  /* ---------------- 包装 datahub 视图 ---------------- */
  var def = U.viewDef('datahub');
  if (def && !def.__v21) {
    var oldRender = def.render, oldAfter = def.after;
    def.render = function (p, tab) {
      var t = (p && p.tab) ? p.tab : (tab || 'sources');
      if (t === 'objects' && SEL.obj) return detailPane(SEL.obj);
      if (t === 'objects' && SEL.view === 'dict') return dictPane();
      if (t === 'objects') return listPane();
      return oldRender.apply(null, arguments);
    };
    def.after = function (host, p, tab) {
      if (oldAfter) oldAfter.apply(null, arguments);
      var t = (p && p.tab) ? p.tab : (tab || 'sources');
      if (t !== 'objects') return;
      if (SEL.obj) return bindDetail(host);
      bindList(host);
      bindBatch(host);
    };
    def.__v21 = true;
  }
  function bindList(host) {
    U.$$('[data-orow]', host).forEach(function (tr) {
      tr.onclick = function (e) {
        if (e.target && e.target.closest && e.target.closest('input,select,.btn,.tk-todo')) return;
        SEL.obj = tr.dataset.orow; SEL.adjust = false; SEL.preview = false; SEL.nlResult = null; U.paintView();
      };
    });
  }
  /* ---------------- v0.22：批量工具条与字段字典绑定 ---------------- */
  function bindBatch(host) {
    function repaint() { U.paintView(); }
    var s1 = U.$('#f-sys', host); if (s1) s1.onchange = function () { FLT2.sys = s1.value; repaint(); };
    var s2 = U.$('#f-sem', host); if (s2) s2.onchange = function () { FLT2.sem = s2.value; repaint(); };
    U.$$('[data-sel2]', host).forEach(function (ck) { ck.onchange = function () { SEL.sel[ck.dataset.sel2] = ck.checked; repaint(); }; });
    var all = U.$('#b-all', host);
    if (all) all.onchange = function () {
      var on = all.checked;
      SEL.sel = {};
      if (on) pageList().forEach(function (o) { SEL.sel[o.id] = true; });
      repaint();
    };
    U.$$('[data-open]', host).forEach(function (b) { b.onclick = function (e) {
      e.stopPropagation(); SEL.obj = b.dataset.open; SEL.adjust = false; SEL.preview = false; SEL.nlResult = null; repaint(); }; });
    U.$$('[data-maint]', host).forEach(function (b) { b.onclick = function (e) {
      e.stopPropagation(); openMaint(b.dataset.maint); }; });
    U.$$('[data-bsel]', host).forEach(function (sel) { sel.onchange = function () {
      var o = R.object(sel.dataset.bsel); if (!o) return;
      var v = sel.value;
      if (v === 'custom') { openMaint(o.id); return; }
      var pv = setBoundary(o, v === 'all' ? { mode: '全量', via: '行内切换' } : { mode: '按时间范围', years: parseInt(v, 10), via: '行内切换' });
      if (pv) repaint();
    }; });
    var sq = U.$('#o2-q', host);
    if (sq) { sq.oninput = function () { FLT2.q = sq.value; repaint(); }; }
    var mb = U.$('#b-batch', host); if (mb) mb.onclick = function () { SEL.menu = !SEL.menu; repaint(); };
    U.$$('[data-bb]', host).forEach(function (it) { it.onclick = function () {
      SEL.menu = false;
      var ids = selIds();
      if (!ids.length) { U.toast('请先勾选对象（可点左侧「全选」）'); repaint(); return; }
      var k = it.dataset.bb;
      if (k === 'custom') { customRangeModal(ids); return; }
      var okN = 0, totK = 0, totT = 0, skip = [];
      ids.forEach(function (id) {
        var o = R.object(id); if (!o) return;
        var pv = setBoundary(o, k === 'all' ? { mode: '全量', via: '批量设边界', silent: true }
          : { mode: '按时间范围', years: parseInt(k, 10), via: '批量设边界', silent: true });
        if (pv) { okN++; totK += pv.kept; totT += pv.total; } else skip.push(o.name);
      });
      if (!okN) { U.toast('没有对象被更新' + (skip.length ? ('：' + skip.slice(0, 3).join('、')) : '')); repaint(); return; }
      U.toast('已为 ' + okN + ' 个对象设置边界并生效：接入合计 ' + totK + ' 条（原 ' + totT + ' 条）' +
        (skip.length ? ('；跳过 ' + skip.length + ' 个（无时间字段）：' + skip.slice(0, 3).join('、')) : ''));
      repaint();
    }; });
    var cf = U.$('#b-confirm-sem', host);
    if (cf) cf.onclick = function () {
      var ids = selIds();
      if (!ids.length) { U.toast('请先勾选对象（可点左侧「全选」）'); return; }
      var todo = ids.filter(function (id) {
        var o = R.object(id); if (!o) return false;
        return pendOf(o) !== 0 || !S.semOf(id).confirmed;
      });
      if (!todo.length) { U.toast('所选对象语义均已自动匹配且已确认，无需处理'); return; }
      var ra = S.batchAdopt(todo);
      var rc = S.batchConfirmObj(todo);
      var pend = 0;
      todo.forEach(function (id) { var o = R.object(id); if (o) { var p = pendOf(o); if (p > 0) pend += p; } });
      U.toast('已处理 ' + rc.ok + ' 个对象：自动采纳高置信度字段 ' + ra.fields + ' 个' +
        (pend ? ('；仍有 ' + pend + ' 个字段待人工维护（请点「维护」逐项确认）') : '；所选对象语义已全部匹配'));
      repaint();
    };
    var rf = U.$('#b-refresh', host);
    if (rf) rf.onclick = function () {
      var ids = selIds();
      if (!ids.length) { U.toast('请先勾选对象（刷新会重新解析其所属数据源）'); return; }
      var srcIds = [];
      ids.forEach(function (id) { var o = R.object(id); if (o && srcIds.indexOf(o.src) < 0) srcIds.push(o.src); });
      var okIds = srcIds.filter(function (x) { return R.preCheck(x).ok; });
      var badIds = srcIds.filter(function (x) { return okIds.indexOf(x) < 0; });
      if (!okIds.length) {
        U.toast('所选数据源均不满足解析条件：' + badIds.map(function (x) {
          var s = R.source(x) || {}; return (s.name || x) + '（' + ((R.preCheck(x) || {}).reason || '配置不完整') + '）';
        }).join('；'));
        return;
      }
      var rt = DS.task.runParse({ srcIds: okIds, trigger: '手动', triggerFrom: '用户在模块01 对象列表点「刷新解析」' });
      rt.done.then(function (tk) {
      var res = tk.output.detail || [];
      if (S.resetCache) S.resetCache();
      U.toast('刷新解析完成：' + res.map(function (x) { return (x.name || x.src) + ' → ' + x.status + '（对象 ' + x.objects + '）'; }).join('；') +
        '；已登记任务 ' + tk.id + '（红绿灯卡可看步骤）' +
        (badIds.length ? ('；未解析：' + badIds.join('、') + '（配置不完整）') : ''));
      repaint();
      });
    };
    var vw = U.$('#b-dict', host);
    if (vw) vw.onclick = function () { SEL.view = SEL.view === 'dict' ? 'list' : 'dict'; repaint(); };
    var dq = U.$('#d-q', host);
    if (dq) { dq.oninput = function () { SEL.q = dq.value; }; dq.onkeydown = function (e) { if (e.key === 'Enter') { SEL.q = dq.value; repaint(); } }; }
    var db = U.$('#d-back', host); if (db) db.onclick = function () { SEL.view = 'list'; repaint(); };
    U.$$('[data-dict]', host).forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); dictDrawer(b.dataset.dict); }; });
  }
  function repaint() { U.paintView(); }
  function bindDetail(host) {
    var o = R.object(SEL.obj); if (!o) return;
    var back = U.$('#od-back', host); if (back) back.onclick = function () { SEL.obj = ''; SEL.pick = {}; U.paintView(); };
    var adj = U.$('#od-adjust', host); if (adj) adj.onclick = function () { SEL.adjust = !SEL.adjust; repaint(); };
    var pv = U.$('#od-preview', host); if (pv) pv.onclick = function () { SEL.preview = !SEL.preview; repaint(); };
    var ap = U.$('#od-apply', host);
    if (ap) ap.onclick = function () {
      var r = S.applyBoundary(SEL.obj, !S.semOf(SEL.obj).apply);
      if (r.err) { U.toast(r.err); return; }
      U.toast(r.preview ? ('已按边界生效：接入 ' + r.preview.kept + ' 条（原 ' + r.preview.total + ' 条）') : '已取消按边界生效');
      repaint();
    };
    function readB() {
      function g(id) { var el = U.$('#' + id, host); return el ? el.value : ''; }
      var cur = S.boundary(SEL.obj);
      var filters = (cur.filters || []).map(function (f, i) {
        var fd = U.$('[data-bf="field"][data-i="' + i + '"]', host), op = U.$('[data-bf="op"][data-i="' + i + '"]', host), vv = U.$('[data-bf="value"][data-i="' + i + '"]', host);
        return { field: fd ? fd.value : f.field, op: op ? op.value : f.op, value: vv ? vv.value : f.value, text: '' };
      });
      return { mode: g('od-mode') || cur.mode, timeField: g('od-tf') || cur.timeField, from: g('od-from') || cur.from, to: g('od-to') || cur.to,
        filters: filters, orgs: { plant: (g('od-plant') || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x; }),
          company: (g('od-company') || (cur.orgs && cur.orgs.company || []).join(',')).split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x; }) },
        nl: g('od-nl') || SEL.nl, basis: cur.basis };
    }
    U.$$('[data-bf-del]', host).forEach(function (b) { b.onclick = function () {
      var b2 = readB(); b2.filters.splice(+b.dataset.bfDel, 1);
      S.saveBoundary(SEL.obj, b2); U.toast('已删除该过滤条件'); repaint(); }; });
    var addf = U.$('#od-addf', host);
    if (addf) addf.onclick = function () {
      var b2 = readB(); b2.filters.push({ field: R.fields(SEL.obj)[0].code, op: 'in', value: '', text: '（新增条件，请选择字段与取值）' });
      S.saveBoundary(SEL.obj, b2); U.toast('已添加条件，请选择字段与取值'); repaint();
    };
    var sv = U.$('#od-save', host);
    if (sv) sv.onclick = function () {
      var b2 = readB(), r = S.saveBoundary(SEL.obj, b2);
      if (r.err) { U.toast(r.err); return; }
      U.toast('接入边界已保存：预计接入 ' + r.preview.kept + ' / 共 ' + r.preview.total + ' 条' + (r.preview.mock ? '（MOCK）' : ''));
      SEL.preview = true; repaint();
    };
    var rs = U.$('#od-reset', host);
    if (rs) rs.onclick = function () {
      var s = DS.state().sem; delete s.obj[SEL.obj].boundary; delete s.obj[SEL.obj].apply; DS.persist();
      U.toast('已恢复系统推荐的接入边界'); repaint();
    };
    var nr = U.$('#od-nl-run', host);
    if (nr) nr.onclick = function () {
      var el = U.$('#od-nl', host); SEL.nl = el ? el.value : '';
      SEL.nlResult = S.nl2cond(SEL.obj, SEL.nl);
      if (!SEL.nlResult.applied.length && !SEL.nlResult.unmatched.length) U.toast('没有识别出条件');
      repaint();
    };
    var na = U.$('#od-nl-apply', host);
    if (na) na.onclick = function () {
      var b2 = readB(), r = SEL.nlResult || { applied: [] };
      r.applied.forEach(function (x) {
        if (x.kind === '时间范围') { b2.mode = '按时间范围'; b2.timeField = x.timeField; b2.from = x.from; b2.to = '至今'; }
        else if (x.field) b2.filters.push({ field: x.field, op: x.op || 'in', value: x.value || '', text: x.text });
      });
      S.saveBoundary(SEL.obj, b2);
      SEL.nlResult = null; SEL.nl = '';
      U.toast('已把解析出的条件写入详细配置（还需点「保存接入边界」确认）'); repaint();
    };
    var sm = U.$('#od-sum-save', host);
    if (sm) sm.onclick = function () {
      var el = U.$('#od-sum', host);
      var r = S.saveSummary(SEL.obj, el ? el.value : '');
      U.toast(r.err ? r.err : '对象级语义描述已保存（人工修改）'); repaint();
    };
    var oc = U.$('#od-obj-confirm', host);
    if (oc) oc.onclick = function () {
      var on = !S.semOf(SEL.obj).confirmed;
      S.confirmObj(SEL.obj, on);
      U.toast(on ? '已确认对象语义' : '已取消对象语义确认'); repaint();
    };
    var q = U.$('#od-q', host);
    if (q) { q.oninput = function () { SEL.q = q.value; }; q.onkeydown = function (e) { if (e.key === 'Enter') { SEL.q = q.value; repaint(); } }; }
    var pd = U.$('#od-pending', host);
    if (pd) pd.onclick = function () { SEL.onlyPending = !SEL.onlyPending; repaint(); };
    var ad = U.$('#od-adopt', host);
    if (ad) ad.onclick = function () {
      var r = S.adoptAll(SEL.obj);
      U.toast(r.err ? r.err : ('已采纳 ' + r.ok + ' 个高置信度字段（低置信度仍为待确认，需你判断）'));
      repaint();
    };
    var br = U.$('#od-brole', host); if (br) br.onchange = function () { SEL.bulkRole = br.value; };
    var ba = U.$('#od-bapply', host);
    if (ba) ba.onclick = function () {
      var codes = Object.keys(SEL.pick).filter(function (k) { return SEL.pick[k]; });
      if (!codes.length) { U.toast('请先勾选字段'); return; }
      if (!SEL.bulkRole) { U.toast('请先选择要应用的语义角色'); return; }
      var r = S.bulk(SEL.obj, codes, { role: SEL.bulkRole });
      U.toast('已把 ' + r.ok + ' 个字段的语义角色改为「' + SEL.bulkRole + '」并标记为已确认');
      SEL.pick = {}; repaint();
    };
    var bl = U.$('#od-ball', host);
    if (bl) bl.onclick = function () {
      var fs = S.fieldsWithEdits(R.object(SEL.obj));
      var all = Object.keys(SEL.pick).filter(function (k) { return SEL.pick[k]; }).length >= fs.length;
      SEL.pick = {}; if (!all) fs.forEach(function (x) { SEL.pick[x.code] = true; });
      repaint();
    };
    U.$$('[data-pick]', host).forEach(function (ck) {
      ck.onchange = function () { SEL.pick[ck.dataset.pick] = ck.checked; };
    });
    /* 字段行点击 → 详情抽屉（点勾选框不触发） */
    U.$$('tbody tr', host).forEach(function (tr) {
      var ck = tr.querySelector('[data-pick]');
      if (!ck) return;
      tr.style.cursor = 'pointer';
      tr.onclick = function (e) {
        if (e.target && e.target.tagName === 'INPUT') return;
        fieldDrawer(R.object(SEL.obj), ck.dataset.pick);
      };
    });
  }
  /* 抽屉内的字段编辑按钮（document 级委托，抽屉不在 #view 内） */
  /* v0.22：数据源公共接入边界的保存（数据源详情抽屉内，document 级委托） */
  document.addEventListener('click', function (e) {
    /* ---- 维护抽屉（objmaint）：字段行内保存 / 对象语义 / 模板 / 折叠切换 ---- */
    var mfBtn = e.target.closest ? e.target.closest('[data-mf-save]') : null;
    if (mfBtn) {
      var mdb = U.$('#drawerBody'); if (!mdb || !mdb.contains(mfBtn)) return;
      var mo = R.object(SEL.mObj); if (!mo) return;
      var mcode = mfBtn.getAttribute('data-mf-save');
      var cnI = mdb.querySelector('[data-mf-cn="' + mcode + '"]'), calI = mdb.querySelector('[data-mf-cal="' + mcode + '"]');
      var mr = S.saveField(mo.id, mcode, { cn: cnI ? cnI.value : undefined, caliber: calI ? calI.value : undefined, note: '维护抽屉人工确认' });
      U.toast(mr.err ? mr.err : ('字段 ' + mcode + ' 已保存为人工口径'));
      openMaint(mo.id); U.paintView();
      return;
    }
    if (e.target.closest && e.target.closest('#md-sum-save')) {
      var msb = U.$('#drawerBody'), mso = R.object(SEL.mObj);
      if (msb && mso) {
        var mv = U.$('#md-sum', msb);
        var mr2 = S.saveSummary(mso.id, mv ? mv.value : '');
        U.toast(mr2.err ? mr2.err : '对象语义已保存（人工修改）');
        openMaint(mso.id); U.paintView();
      }
      return;
    }
    if (e.target.closest && e.target.closest('#md-obj-confirm')) {
      var mco = R.object(SEL.mObj);
      if (mco) {
        var on2 = !S.semOf(mco.id).confirmed;
        S.confirmObj(mco.id, on2);
        U.toast(on2 ? '已确认对象语义' : '已取消对象语义确认');
        openMaint(mco.id); U.paintView();
      }
      return;
    }
    var mdLink = e.target.closest ? e.target.closest('[data-md]') : null;
    if (mdLink) {
      var mdb2 = U.$('#drawerBody'); if (!mdb2 || !mdb2.contains(mdLink)) return;
      var mk = mdLink.getAttribute('data-md');
      if (mk === 'mopen') { SEL.mOpen = !SEL.mOpen; openMaint(SEL.mObj); return; }
      if (mk === 'pv') { SEL.mPv = !SEL.mPv; openMaint(SEL.mObj); return; }
      if (mk === 'detail') {
        U.closeDrawer(); SEL.obj = SEL.mObj; SEL.mObj = '';
        SEL.adjust = false; SEL.preview = false; SEL.nlResult = null; U.paintView();
        return;
      }
    }
    var tplLink = e.target.closest ? e.target.closest('[data-md-tpl]') : null;
    if (tplLink) {
      var mdb3 = U.$('#drawerBody'); if (!mdb3 || !mdb3.contains(tplLink)) return;
      var to = R.object(SEL.mObj); if (!to) return;
      if (tplLink.getAttribute('data-md-tpl') === 'save') {
        TPL = S.templateOf(to.id) || {};
        U.toast('已把「' + to.name + '」的接入边界存为模板' + (TPL.mode ? ('（' + TPL.mode + '）') : ''));
        openMaint(to.id);
        return;
      }
      if (!TPL.mode) { U.toast('暂无模板：请先在某个对象的维护抽屉里「存为模板」'); return; }
      var rt = S.applyTemplate([to.id], TPL, true);
      U.toast(rt.ok ? ('已把模板（' + (TPL.fromName || '') + '）套用到本对象并保存') : '模板套用未生效');
      openMaint(to.id); U.paintView();
      return;
    }
    var sbBtn = e.target.closest ? e.target.closest('#sb-save') : null;
    if (sbBtn) {
      var dbS = U.$('#drawerBody'); if (!dbS || !dbS.contains(sbBtn)) return;
      var tS = (U.$('#drawerTitle') || {}).textContent || '';
      var sId = (tS.match(/SRC-[A-Z0-9-]+/) || [''])[0];
      if (!sId) { U.toast('未识别数据源编码，请从数据源详情页保存'); return; }
      function vS(id) { var x = U.$('#' + id, dbS); return x ? x.value : ''; }
      function spS(t) { return String(t || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x; }); }
      var rS = S.saveSrcBound(sId, { orgs: { plant: spS(vS('sb-plant')), company: spS(vS('sb-company')) },
        excludeVoided: !!(U.$('#sb-void', dbS) && U.$('#sb-void', dbS).checked) });
      U.toast(rS.err ? rS.err : ('已保存数据源公共边界（' + sId + '）：所有对象自动继承，对象级可覆盖'));
      U.closeDrawer(); U.paintView();
      return;
    }
    var el2 = e.target.closest ? e.target.closest('#dd-save') : null;
    if (el2) {
      var db2 = U.$('#drawerBody'); if (!db2 || !db2.contains(el2)) return;
      var title = (U.$('#drawerTitle') || {}).textContent || '';
      var code2 = title.replace('字段字典 · ', '');
      var force = (U.$('#dd-force') || {}).checked;
      var r0 = S.saveFieldDict(code2, { cn: (U.$('#dd-cn') || {}).value, role: (U.$('#dd-role') || {}).value,
        caliber: (U.$('#dd-cal') || {}).value, note: (U.$('#dd-note') || {}).value }, { force: force });
      U.toast('字段 ' + code2 + ' 已同步到 ' + r0.ok + ' 个对象' + (r0.skipped ? ('；跳过 ' + r0.skipped + ' 个已人工确认（未覆盖）') : ''));
      U.closeDrawer(); U.paintView();
      return;
    }
    var el = e.target.closest ? e.target.closest('#fd-save,#fd-restore') : null;
    if (!el) return;
    var db = U.$('#drawerBody'); if (!db || !db.contains(el)) return;
    var o = R.object(SEL.obj); if (!o) return;
    var code = (U.$('#drawerTitle') || {}).textContent ? U.$('#drawerTitle').textContent.replace('字段详情 · ', '') : '';
    if (el.id === 'fd-save') {
      var r = S.saveField(o.id, code, { cn: (U.$('#fd-cn') || {}).value, role: (U.$('#fd-role') || {}).value,
        caliber: (U.$('#fd-cal') || {}).value, note: (U.$('#fd-note') || {}).value });
      U.toast(r.err ? r.err : ('字段 ' + code + ' 已保存并确认为「' + (U.$('#fd-role') || {}).value + '」'));
    } else {
      var r2 = S.restoreField(o.id, code);
      U.toast(r2.err ? r2.err : ('字段 ' + code + ' 已恢复为系统自动识别结果'));
    }
    U.closeDrawer(); U.paintView();
  });
  /* ---- 维护抽屉：边界控件变更（模式 / 基准字段 / 范围 / 起止日期），document 级委托 ---- */
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.hasAttribute) return;
    if (!t.hasAttribute('data-mb-mode') && !t.hasAttribute('data-mb-tf') && !t.hasAttribute('data-mb-range') &&
      !t.hasAttribute('data-mb-from') && !t.hasAttribute('data-mb-to')) return;
    var db = U.$('#drawerBody'); if (!db || !db.contains(t)) return;
    var o = R.object(SEL.mObj); if (!o) return;
    var modeEl = db.querySelector('[data-mb-mode]:checked');
    var patch = { mode: modeEl ? modeEl.value : '全量', via: '维护抽屉' };
    if (patch.mode === '按时间范围') {
      var tf = db.querySelector('[data-mb-tf]');
      var rg = db.querySelector('[data-mb-range]');
      var fi = db.querySelector('[data-mb-from]');
      var to = db.querySelector('[data-mb-to]');
      if (tf) patch.timeField = tf.value;
      if (rg && rg.value === 'custom') {
        if (fi && fi.value) { patch.from = fi.value; patch.to = (to && to.value) ? to.value : '至今'; }
        else { openMaint(o.id); return; } /* 先展示日期输入，选好再生效 */
      } else patch.years = rg ? parseInt(rg.value, 10) : 2;
    }
    setBoundary(o, patch);
    openMaint(o.id); U.paintView();
  });
  global.OBJCFG = { open: function (id) { SEL.obj = id; U.go('datahub', { tab: 'objects' }); } };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
