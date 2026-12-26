/* ============================================================================
 * v0.30 · 业务对象管理（bizobj）
 * 通用能力：目录/分类、新建/编辑/复制/停用、标准/自定义、属性定义、来源映射、
 *           数据预览、被引用与变更影响分析。
 * 六个采购对象只是初始化示例，不是平台能力边界。
 * ==========================================================================*/
(function (g) {
  'use strict';
  var U = g.U, DS = g.DS, R = DS.reg, DP = g.DP;
  var esc = U.esc;
  /* 页面内临时状态：带入结果明细（不落库，关闭即清） */
  var ST = { importResult: null };

  function page() { return document.getElementById('view'); }
  function q(s) { var p = page(); return p ? p.querySelector(s) : null; }
  function qa(s) { var p = page(); return p ? Array.prototype.slice.call(p.querySelectorAll(s)) : []; }
  function def(code) { return DP.def(code); }
  function allDefs() { return DP.defs().map(function (c) { return DP.def(c); }).filter(Boolean); }
  function groupName(id) { var g0 = DP.groups().filter(function (x) { return x.id === id; })[0]; return g0 ? g0.name : '未分类'; }
  function kindLabel(k) { return k === 'platform' ? '平台标准' : '企业自定义'; }
  function statusChip(d) {
    if (d.status === '停用') return '<span class="bz-chip bad"><i class="dot"></i>已停用</span>';
    if (d.status === '草稿') return '<span class="bz-chip warn"><i class="dot"></i>草稿</span>';
    return '<span class="bz-chip ok"><i class="dot"></i>启用</span>';
  }
  function objStatus(code) {
    var os = DP.objState(code), map = os.map || {}, attrs = (os.attrs || []).filter(function (a) { return !a.auto; });
    var enabled = attrs.filter(function (a) { return a.status !== '停用'; });
    var conf = attrs.filter(function (a) { return (map[a.code] || {}).status === '已确认' && (map[a.code] || {}).field; }).length;
    if (def(code) && def(code).status === '停用') return { key: 'stopped', label: '已停用', tone: 'bad' };
    /* 07/08：没有有效启用属性 → 待完善（先于来源判定，即使同时缺来源也显示这条） */
    if (!enabled.length) return { key: 'noattr', label: (attrs.length ? '属性全部停用' : '待完善 · 尚无属性'), tone: 'warn' };
    if (!os.src) return { key: 'none', label: '未关联来源', tone: '' };
    /* 目录只按定义与可用统计判定，不在打开目录时实例化对象 */
    var m = DP.rowsMeta(os.src);
    if (m.published && !m.count) return { key: 'empty', label: '无可用记录', tone: 'warn' };
    if (!conf) return { key: 'draft', label: '待映射', tone: 'warn' };
    if (conf < attrs.length) return { key: 'part', label: '映射待完善', tone: 'warn' };
    if (!m.published) return { key: 'unpub', label: '映射就绪 · 待发布', tone: 'warn' };
    return { key: 'ready', label: '可用于建模', tone: 'ok' };
  }
  /* 单个对象卡片：按定义 + 已发布统计渲染，不实例化；任一对象异常只影响该卡片 */
  function objCard(d) {
    var code = d.code, os = DP.objState(code), map = os.map || {};
    if (!DP.validCode(code)) return objCardAnomaly(d);
    var c = (os.attrs || []).filter(function (a) { return !a.auto && (map[a.code] || {}).status === '已确认' && (map[a.code] || {}).field; }).length;
    var den = (os.attrs || []).filter(function (a) { return !a.auto; }).length;
    var m = os.src ? DP.rowsMeta(os.src) : null;
    var instTxt = (m && m.published) ? m.count.toLocaleString() : '—';
    var instTitle = (m && m.published) ? ('已发布 ' + m.ver + ' · ' + m.count + ' 条') : '未加载（打开对象、发布来源后可见）';
    var stc = objStatus(code);
    return '<article class="bz-card" data-bz-open="' + code + '">' +
      '<div class="top"><span class="bz-chip blue">' + esc(code) + '</span>' + statusChip(d) +
      (stc.key !== 'ready' && stc.key !== 'stopped' ? '<span class="bz-chip ' + (stc.tone || '') + '">' + esc(stc.label) + '</span>' : '') + '<span class="bz-chip">' + esc(kindLabel(d.kind)) + '</span></div>' +
      '<h4>' + esc(d.name) + '</h4><div class="sub">' + esc(os.meaning || d.meaning) + '</div>' +
      '<div class="meta"><span>分类 <b>' + esc(groupName(d.category)) + '</b></span><span>来源 <b>' + (os.src ? esc((R.object(os.src) || {}).name || os.src) : '未关联') + '</b></span>' +
      '<span>映射 <b>' + c + '/' + den + '</b></span><span>实例 <b title="' + esc(instTitle) + '">' + instTxt + '</b></span></div>' +
      '<div class="bz-card-actions" data-no-open="1">' +
      '<button class="bz-btn sm primary" data-bz-act="edit-object" data-code="' + code + '">编辑</button>' +
      '<button class="dc-more-btn" style="margin-left:auto" data-bz-act="bz-more" data-kind="object" data-code="' + code + '" aria-label="更多操作" title="更多操作">⋯</button>' +
      '</div></article>';
  }
  /* 编号异常的旧定义：保留在目录、标明待核对并提供可定位的核对 / 恢复入口 */
  function objCardAnomaly(d) {
    var an = ((DP.anomalies ? DP.anomalies().kept.items : {}) || {})[String(d.code)] || {};
    return '<article class="bz-card"><div class="top"><span class="bz-chip bad"><i class="dot"></i>编号异常 · 待核对</span><span class="bz-chip">' + esc(kindLabel(d.kind)) + '</span></div>' +
      '<h4>' + esc(d.name || '（无名称）') + '</h4><div class="sub">该定义编号不合法（' + esc(String(d.code)) + '），已**保留未删除**；请核对后修复或显式移除。</div>' +
      '<div class="meta">' + (an.reason ? '<span>原因 <b>' + esc(an.reason) + '</b></span>' : '') + ((an.refs || []).length ? '<span>引用 <b>' + esc(an.refs.join('、')) + '</b></span>' : '') + '</div>' +
      '<div class="bz-card-actions" data-no-open="1"><button class="bz-btn sm ghost" data-bz-act="anomaly-detail" data-code="' + esc(String(d.code)) + '">查看原因 / 迁移快照</button></div></article>';
  }
  /* 读取异常的对象：保留名称与可定位提示 + 恢复入口，不阻塞其他对象 / 新建 / 分类 */
  function objCardError(d, e) {
    var msg = String((e && e.message) || e || '未知错误');
    U.pageErrors = U.pageErrors || [];
    U.pageErrors.unshift({ at: new Date().toISOString(), view: 'bizobj', label: '业务对象目录', code: d.code, msg: '对象读取异常：' + msg, stack: String((e && e.stack) || '').split('\n').slice(0, 6).join('\n') });
    if (U.pageErrors.length > 20) U.pageErrors.length = 20;
    return '<article class="bz-card"><div class="top"><span class="bz-chip blue">' + esc(d.code) + '</span><span class="bz-chip bad"><i class="dot"></i>读取异常</span></div>' +
      '<h4>' + esc(d.name) + '</h4><div class="sub">该对象读取失败，已隔离；其他对象、新建与维护不受影响。</div>' +
      '<div class="meta"><span>定位 <b>' + esc(d.code) + '</b></span><span>原因 <b>' + esc(msg) + '</b></span></div>' +
      '<div class="bz-card-actions" data-no-open="1">' +
      '<button class="bz-btn sm ghost" data-bz-act="err-detail" data-code="' + esc(d.code) + '">查看原因</button>' +
      '<button class="bz-btn sm ghost" data-bz-act="edit-object" data-code="' + esc(d.code) + '">打开</button></div></article>';
  }
  function srcName(id) {
    var o = R.object(id); if (!o) return id || '—';
    var s = R.source(o.src) || {};
    return (s.name || '') + ' · ' + o.name;
  }
  function srcVer(id) {
    var m = DP.rowsMeta(id);
    return m.published ? '<span class="bz-chip ok">' + esc(m.ver) + ' · ' + m.count + ' 条</span>' : '<span class="bz-chip warn">源未发布</span>';
  }
  function pct(a, b) { return b ? Math.round(a / b * 1000) / 10 : 0; }
  /* 表单就地提示：错误时标红并聚焦（07：校验规则、提示与提交逻辑一致） */
  function fieldMsg(inputId, msg) {
    var el = document.getElementById(inputId), box = document.getElementById(inputId + 'Msg');
    if (el && el.classList) { if (msg) el.classList.add('bz-err'); else el.classList.remove('bz-err'); }
    if (box) { box.textContent = msg || ''; box.style.display = msg ? 'block' : 'none'; }
  }
  function focusField(el) { try { if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } } catch (e) { } }
  function srcOptions(selected) {
    return R.objects().filter(function (o) { return o.kind === '结构化数据' && !o.missing; }).map(function (o) {
      var m = DP.rowsMeta(o.id);
      return '<option value="' + esc(o.id) + '"' + (selected === o.id ? ' selected' : '') + '>' + esc((R.source(o.src) || {}).name + ' · ' + o.name) + (m.published ? '（' + m.ver + '·' + m.count + ' 条）' : '（未发布）') + '</option>';
    }).join('');
  }

  /* ---------------- 列表 ---------------- */
  function listView(p) {
    var defs = allDefs(), cat = p && p.cat || '', status = p && p.status || '';
    var visible = defs.filter(function (d) {
      if (cat && d.category !== cat) return false;
      if (status && d.status !== status) return false;
      return true;
    });
    var ready = 0, confirm = 0, insts = 0, instUnknown = 0, custom = 0, errN = 0;
    visible.forEach(function (d) {
      try {
        var st = objStatus(d.code); if (st.key === 'ready') ready++;
        if (d.kind === 'custom') custom++;
        var os = DP.objState(d.code), map = os.map || {};
        confirm += (os.attrs || []).filter(function (a) { return !a.auto && (map[a.code] || {}).status === '已确认' && (map[a.code] || {}).field; }).length;
        var m = os.src ? DP.rowsMeta(os.src) : null;
        if (m && m.published) insts += m.count; else instUnknown++;
      } catch (e) { errN++; }
    });
    var tabs = ['<button class="bz-btn sm ' + (!cat ? 'primary' : 'ghost') + '" data-bz-act="filter-cat" data-cat="">全部 ' + defs.length + '</button>'].concat(DP.groups().map(function (g0) {
      var n = defs.filter(function (d) { return d.category === g0.id; }).length;
      return '<button class="bz-btn sm ' + (cat === g0.id ? 'primary' : 'ghost') + '" data-bz-act="filter-cat" data-cat="' + esc(g0.id) + '">' + esc(g0.name) + ' ' + n + '</button>';
    })).join('');
    var cards = visible.map(function (d) {
      try { return objCard(d); }
      catch (e) { errN++; return objCardError(d, e); }
    }).join('');

    return U.pageHead({
      title: '业务对象管理',
      brief: '定义企业有哪些业务对象、数据从哪里来。<b>对象、属性、来源与映射都在这里维护</b>，模型只引用。',
      tags: [U.tag('业务建模', 'b'), U.tag('模块02', 'b')]
    }) +
      '<div class="bz-bar bz-toolbar"><button class="bz-btn primary" data-bz-act="new-object">＋ 新建业务对象</button>' +
      '<button class="bz-btn ghost" data-bz-act="manage-groups">分类与分组管理</button>' +
      (defs.length ? '' : '<button class="bz-btn ghost" data-bz-act="install-samples">装入示例对象（6）</button>') +
      '<span class="sp"></span><span class="desc" style="margin:0">' + (defs.length ? '支持平台标准对象与企业自定义对象；模型只引用，不重复维护。' : '新企业从 0 个业务对象开始；示例对象可选装入，装入前不占统计、不入对象池。') + '</span></div>' +
      U.statBar([
        { label: '业务对象', value: defs.length, sub: '平台标准 ' + defs.filter(function (d) { return d.kind === 'platform'; }).length + ' · 自定义 ' + custom },
        { label: '可用于建模', value: ready, tone: ready === visible.length && visible.length ? 'ok' : 'warn', sub: ready < visible.length ? '需发布来源或补齐映射' : '当前筛选全部就绪' },
        { label: '已确认映射', value: confirm, sub: '属性级（不含派生）' },
        { label: '对象实例', value: (visible.length && instUnknown === visible.length) ? '—' : insts.toLocaleString(), sub: instUnknown ? (instUnknown + ' 个来源未加载（打开对象或发布后可见）') : '按已发布数据版本' }
      ]) +
      (errN ? '<div class="bz-bar" style="margin-top:10px"><span class="bz-chip bad"><i class="dot"></i>' + errN + ' 个对象读取异常（已隔离）</span><span class="desc" style="margin:0">其余对象、新建、分类与维护不受影响；可在对应卡片点「查看原因」。</span></div>' : '') +
      '<div class="bz-bar" style="flex-wrap:wrap;margin-top:14px">' + tabs +
      '<span class="sp"></span><select class="bz-sel" data-bz-act="filter-status"><option value="">全部状态</option>' +
      ['启用', '停用'].map(function (s) { return '<option value="' + s + '"' + (status === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') +
      '</select></div>' +
      '<div class="bz-grid" style="margin-top:12px">' + (cards || '<div class="bz-empty">当前筛选下没有对象。可切换分类，或新建一个业务对象。</div>') + '</div>' +
      '<div class="bz-empty" style="margin-top:14px">对象完整性 = 基本定义 + 属性 + 身份标识 + 业务边界 + 来源关联 + 属性映射。映射确认后才会真实影响取数。</div>';
  }

  /* ---------------- 详情 ---------------- */
  function detailView(code, p) {
    var d = def(code); if (!d) return '<div class="bz-empty">对象不存在</div>';
    var os = DP.objState(code), inst = DP.inst(code), st = objStatus(code);
    var allAttrs = os.attrs || [], attrs = allAttrs.filter(function (a) { return a.status !== '停用'; });
    var map = os.map || {}, ident = DP.identity(code);
    var fidx = {}; (inst.fields || []).forEach(function (f, i) { fidx[f.code] = i; });

    var rows = inst.rows || [];
    var idIdx = ident.map(function (a) { return attrs.map(function (x) { return x.code; }).indexOf(a); }).filter(function (i) { return i >= 0; });
    var seen = {}, dup = 0, blankId = 0;
    rows.forEach(function (r) {
      var k = idIdx.map(function (i) { return String(r[i] === undefined ? '' : r[i]).trim(); }).join('|');
      if (!k.replace(/\|/g, '')) { blankId++; return; }
      if (seen[k]) dup++; else seen[k] = 1;
    });
    var reqAttrs = attrs.filter(function (a) { return a.req; });
    var reqCells = 0, reqEmpty = 0;
    rows.forEach(function (r) {
      reqAttrs.forEach(function (a) {
        var i = attrs.map(function (x) { return x.code; }).indexOf(a.code);
        reqCells++; if (String(r[i] === undefined ? '' : r[i]).trim() === '') reqEmpty++;
      });
    });
    var unmapped = attrs.filter(function (a) { if (a.auto) return false; var m = map[a.code] || {}; return !m.field || m.status !== '已确认'; }).length;
    var refs = DP.references(code);

    /* 01 基本定义 */
    var sec1 = '<section class="bz-sec"><h3><span class="idx">01</span>基本定义</h3><div class="desc">对象名称、分类、标准/自定义属性与业务边界均可维护；对象编码创建后固定。</div>' +
      '<div class="row"><label class="lb">对象编码</label><b>' + esc(code) + '</b><span class="bz-chip">' + esc(kindLabel(d.kind)) + '</span>' + statusChip(d) + '</div>' +
      '<div class="row"><label class="lb">维护状态</label><span class="bz-chip ' + (st.tone || '') + '">' + esc(st.label) + '</span><span class="desc" style="margin:0">' +
      (st.key === 'noattr' ? '属性补齐后按现有条件自动重算；启停状态见上方胶囊。' : '按来源发布、映射确认与实例情况实时判定；启停状态见上方胶囊。') + '</span></div>' +
      '<div class="row"><label class="lb">对象名称</label><input class="bz-inp wide" id="bzName" value="' + esc(d.name) + '"></div>' +
      '<div class="row"><label class="lb">所属分类</label><select class="bz-sel" id="bzCategory">' + DP.groups().map(function (g0) { return '<option value="' + esc(g0.id) + '"' + (d.category === g0.id ? ' selected' : '') + '>' + esc(g0.name) + '</option>'; }).join('') + '</select>' +
      '<input class="bz-inp" id="bzGroup" value="' + esc(d.group || '') + '" placeholder="分组（可选，如 采购执行）"></div>' +
      '<div class="row"><label class="lb">业务语义</label><input class="bz-inp wide" id="bzMeaning" value="' + esc(os.meaning || d.meaning) + '" placeholder="一句话说明一条记录代表什么"></div>' +
      '<div class="row"><label class="lb">身份标识</label>' + (ident.length ? ident.map(function (a) { return '<span class="bz-chip blue">' + esc(a) + '</span>'; }).join('') : '<span class="bz-chip bad">未设置</span>') +
      '<span class="desc" style="margin:0">唯一识别一条记录；多字段为组合标识。可在属性表中调整“标识”。</span></div>' +
      '<div class="row"><label class="lb">业务边界</label>' +
      '<select class="bz-sel" id="bzBndAttr"><option value="">不限（全部记录）</option>' + attrs.map(function (a) { return '<option value="' + esc(a.code) + '"' + (os.boundary.attr === a.code ? ' selected' : '') + '>' + esc(a.code) + '</option>'; }).join('') + '</select>' +
      '<select class="bz-sel" id="bzBndOp">' + [['ne', '不等于'], ['eq', '等于'], ['in', '属于'], ['notin', '不属于']].map(function (x) { return '<option value="' + x[0] + '"' + (os.boundary.op === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
      '<input class="bz-inp wide" id="bzBndVal" value="' + esc(os.boundary.value || '') + '" placeholder="值（多个用英文逗号分隔）">' +
      '<button class="bz-btn" data-bz-act="save-def" data-code="' + code + '">保存定义</button></div>' +
      '<div class="desc" style="margin:2px 0 0">业务边界用于定义“哪些记录算有效业务记录”，不改变接入的数据量；接入边界在数据接入维护。</div></section>';

    /* 02 业务属性（07/08）：按中文名日常维护，技术编码自动生成并放在后面 */
    var imp = null;
    try { imp = DP.attrImportPlan(code); } catch (e) { imp = { err: '来源带入检查失败：' + ((e && e.message) || e) }; }
    var attrRows = allAttrs.map(function (a) {
      var off = a.status === '停用';
      return '<tr' + (off ? ' style="opacity:.58"' : '') + '><td><b>' + esc(a.label || a.code) + '</b>' +
        (a.auto ? ' <span class="bz-chip" style="height:18px;font-size:10px">派生</span>' : '') + (off ? ' <span class="bz-chip bad" style="height:18px;font-size:10px">停用</span>' : '') +
        (a.unit ? ' <span class="bz-chip" style="height:18px;font-size:10px">' + esc(a.unit) + '</span>' : '') + '</td>' +
        '<td class="attr">' + esc(a.code) + (a.autoCode ? ' <span class="desc" style="margin:0">自动</span>' : '') + '</td><td>' + esc(a.type || '文本') + '</td>' +
        '<td>' + (a.req ? '<span class="bz-chip ok">必填</span>' : '<span class="desc" style="margin:0">—</span>') + '</td>' +
        '<td>' + (a.pk ? '<span class="bz-chip blue">标识</span>' : (a.pkSuggest && !off ? '<span class="bz-chip warn" title="' + esc(a.pkSuggestBasis || '来源唯一键候选，需你确认为业务标识') + '">标识候选</span>' : '<span class="desc" style="margin:0">—</span>')) + '</td>' +
        '<td class="why">' + esc(a.constraint || '—') + '</td>' +
        '<td>' + (a.from ? '<span class="bz-chip" title="' + esc('来源 ' + a.from.src + ' · ' + a.from.ver + ' · 字段 ' + a.from.field) + '">来源带入</span>' : '') + '</td>' +
        '<td><button class="bz-btn sm ghost" data-bz-act="edit-attr" data-code="' + code + '" data-attr="' + esc(a.code) + '">编辑</button>' +
        '<button class="dc-more-btn" data-bz-act="bz-more" data-kind="attr" data-code="' + code + '" data-attr="' + esc(a.code) + '" aria-label="更多操作" title="更多操作">⋯</button></td></tr>';
    }).join('') || '<tr><td colspan="8"><div class="bz-empty"><b>待完善 · 尚无属性</b><div class="desc" style="margin:4px 0 0">属性是对象可供模型引用的字段；可手工新增、批量录入，或从已关联的数据对象一键带入。</div></div></td></tr>';
    var impLine = '';
    if (os.src) {
      var sm0 = DP.rowsMeta(os.src);
      impLine = '<div class="row" style="margin:2px 0 6px"><span class="bz-chip">来源 ' + esc(srcName(os.src)) + '</span>' +
        (sm0.published ? '<span class="bz-chip ok">已发布 ' + esc(sm0.ver) + ' · ' + sm0.count + ' 条</span>' : '<span class="bz-chip warn">来源未发布</span>') +
        (imp && imp.ok ? '<span class="desc" style="margin:0">可带入 ' + imp.counts.add + ' 项（跳过 ' + imp.counts.skip + ' · 待复核 ' + imp.counts.review + '）</span>'
          : '<span class="desc" style="margin:0">' + esc(imp && imp.err || '') + '</span>') + '</div>';
    }
    var sec2 = '<section class="bz-sec" id="bzSecAttrs"><h3><span class="idx">02</span>业务属性 <span class="bz-chip">' + allAttrs.length + ' 个</span>' +
      '<button class="bz-btn sm" style="margin-left:auto" data-bz-act="bulk-attr" data-code="' + code + '">批量录入</button>' +
      '<button class="bz-btn sm" data-bz-act="import-attrs" data-code="' + code + '">从数据对象带入</button>' +
      '<button class="bz-btn sm primary" data-bz-act="new-attr" data-code="' + code + '">＋ 新增属性</button></h3>' +
      '<div class="desc">日常按中文显示名维护；技术编码自动生成且在对象内唯一、稳定（重命名不影响引用），可在属性「高级设置」查看。必填影响完整性校验，标识用于唯一性校验，说明参与模型验证。</div>' +
      impLine +
      (function () {
        var ir = ST.importResult;
        if (!ir || ir.code !== code) return '';
        var r = ir.r;
        return '<div class="bz-import-res"><div class="row" style="margin:0"><b>上次带入结果</b><span class="desc" style="margin:0">' + esc(r.srcLabel) + ' · ' + esc(r.ver) + ' · ' + esc(r.at) + '</span>' +
          '<button class="bz-btn sm ghost" style="margin-left:auto" data-bz-act="import-result-close" data-code="' + esc(code) + '">收起</button></div>' +
          '<div class="row" style="margin:4px 0 0"><span class="bz-chip ok">新增 ' + r.counts.add + '</span><span class="bz-chip">跳过 ' + r.counts.skip + '</span><span class="bz-chip ' + (r.counts.review ? 'bad' : '') + '">待复核 ' + r.counts.review + '</span>' +
          (r.added.length ? '<span class="desc" style="margin:0">新增：' + esc(r.added.map(function (a) { return a.name || a.field; }).join('、')) + '</span>' : '') + '</div>' +
          (r.review.length ? '<div class="desc" style="margin:2px 0 0">待复核：' + esc(r.review.map(function (x) { return x.name + '（' + x.why + '）'; }).join('；')) + '</div>' : '') +
          (r.suggest && r.suggest.candidateNote ? '<div class="desc" style="margin:2px 0 0">标识：' + esc(r.suggest.candidateNote) + '</div>' : '') +
          (r.skipped.length ? '<details class="bz-adv"><summary>查看 ' + r.skipped.length + ' 项跳过原因</summary><div class="desc">' + esc(r.skipped.map(function (x) { return x.name + '：' + x.why; }).join('；')) + '</div></details>' : '') +
          '<div class="desc" style="margin:2px 0 0">带入的映射为<b>候选（待确认）</b>，确认后才参与取数；未改变来源数据与历史版本。</div></div>';
      })() +
      (allAttrs.length ? '' : '<div class="row" style="margin:2px 0 0">' +
        (os.src ? '' : '<span class="desc" style="margin:0">尚未关联数据来源</span><select class="bz-sel" id="bzEmptySrc"><option value="">选择数据对象（需已发布数据版本）</option>' + srcOptions('') + '</select><button class="bz-btn sm" data-bz-act="empty-src-save" data-code="' + code + '">关联来源</button>') +
        '</div>') +
      '<div class="bz-scroll"><table class="bz-table"><thead><tr><th>显示名</th><th>属性编码</th><th>类型</th><th>必填</th><th>标识</th><th>说明 / 口径</th><th>来源</th><th style="width:96px">操作</th></tr></thead><tbody>' + attrRows + '</tbody></table></div></section>';

    /* 03 来源关联 */
    var candidates = R.objects().filter(function (o) { return o.kind === '结构化数据' && !o.missing; });
    var opts = srcOptions(os.src);
    var sec3 = '<section class="bz-sec" id="bzSecSrc"><h3><span class="idx">03</span>来源关联</h3><div class="desc">主来源提供对象身份与主体属性；一个对象可引用多个已发布数据对象，各来源独立保留。</div>' +
      '<div class="row"><label class="lb">主来源</label><select class="bz-sel wide" id="bzSrc" data-code="' + code + '"><option value="">未关联来源</option>' + opts + '</select>' +
      (os.src ? srcVer(os.src) : '') + '</div>' +
      '<div class="row"><label class="lb">来源版本</label><span class="desc" style="margin:0">' +
      (os.src ? (DP.rowsMeta(os.src).published ? '使用已发布版本 ' + DP.rowsMeta(os.src).ver + '，共 ' + DP.rowsMeta(os.src).count + ' 条；发布后变化不会静默影响下游。' : '来源尚未发布：当前只能做草稿预览，模型验证会被拦截。') : '请选择来源；也可以暂不关联，稍后配置。') + '</span></div>' +
      ((os.aux || []).length ? '<div class="row"><label class="lb">辅助来源</label>' + (os.aux || []).map(function (sid) {
        var jf = (os.joins || {})[sid] || '';
        return '<span class="bz-chip blue">' + esc(srcName(sid)) + (jf ? ' · 按 ' + esc(jf) + ' 关联' : '') + '</span><button class="bz-btn sm ghost" data-bz-act="rm-aux" data-code="' + code + '" data-src="' + esc(sid) + '">移除</button>';
      }).join('') + '</div>' : '') +
      '<div class="row"><button class="bz-btn sm ghost" data-bz-act="add-aux" data-code="' + code + '">＋ 添加辅助来源</button><span class="desc" style="margin:0">辅助来源只用于扩展字段，不合并原始记录。</span></div></section>';

    /* 04 属性映射 */
    var srcOpts = [os.src].concat(os.aux || []).filter(Boolean);
    var mapRows = attrs.map(function (a) {
      if (a.auto) return '<tr><td class="attr">' + esc(a.code) + ' <span class="bz-chip" style="height:18px;font-size:10px">派生</span></td>' +
        '<td colspan="2"><span class="bz-chip blue">自动派生</span></td><td><span class="bz-chip ok">已就绪</span></td>' +
        '<td class="why">由来源记录按规则汇总计算，无需人工映射</td><td></td></tr>';
      var m = map[a.code] || { source: os.src, field: '', status: '待确认', evidence: '未映射' };
      var sid = m.source || os.src;
      var fs = R.fields(sid) || [];
      var fieldOpts = ['<option value="">（未映射）</option>'].concat(fs.map(function (f) {
        return '<option value="' + esc(f.code) + '"' + (m.field === f.code ? ' selected' : '') + '>' + esc(f.code) + (f.name && f.name !== f.code ? ' · ' + esc(f.name) : '') + '</option>';
      })).join('');
      var stTag = m.status === '已确认' ? '<span class="bz-chip ok">已确认</span>' : (m.field ? '<span class="bz-chip warn">待确认</span>' : '<span class="bz-chip bad">未映射</span>');
      return '<tr class="' + (m.status !== '已确认' ? (m.field ? 'warn' : 'bad') : '') + '">' +
        '<td class="attr">' + esc(a.code) + (a.req ? ' <span class="bz-chip" style="height:18px;font-size:10px">必填</span>' : '') + (a.pk ? ' <span class="bz-chip blue" style="height:18px;font-size:10px">标识</span>' : '') + '</td>' +
        '<td><select class="bz-sel" data-bz-map-src="' + esc(a.code) + '" data-code="' + code + '">' + (srcOpts.length ? srcOpts.map(function (s) { return '<option value="' + esc(s) + '"' + (s === sid ? ' selected' : '') + '>' + esc((R.object(s) || {}).name || s) + '</option>'; }).join('') : '<option value="">未关联来源</option>') + '</select></td>' +
        '<td><select class="bz-sel" data-bz-map-field="' + esc(a.code) + '" data-code="' + code + '">' + fieldOpts + '</select></td>' +
        '<td>' + stTag + '</td>' +
        '<td class="why" title="' + esc(m.evidence || '') + '">' + esc(m.evidence || '—') + '</td>' +
        '<td>' + (m.field && m.status !== '已确认' ? '<button class="bz-btn sm" data-bz-act="confirm" data-code="' + code + '" data-attr="' + esc(a.code) + '">确认</button>' : (m.status === '已确认' ? '<button class="bz-btn sm ghost" data-bz-act="unconfirm" data-code="' + code + '" data-attr="' + esc(a.code) + '">取消确认</button>' : '')) + '</td></tr>';
    }).join('');
    var sec4 = '<section class="bz-sec"><h3><span class="idx">04</span>属性映射</h3><div class="desc">AI 依据字段名、语义与 SAP 字段词典给出建议；<b>确认后才参与取数</b>，可逐项调整。' +
      '<button class="bz-btn sm" style="margin-left:auto" data-bz-act="suggest" data-code="' + code + '">AI 重新推荐</button>' +
      '<button class="bz-btn sm primary" data-bz-act="confirm-all" data-code="' + code + '">全部采纳</button></h3>' +
      '<div class="bz-scroll"><table class="bz-table"><thead><tr><th style="width:170px">业务属性</th><th style="width:170px">来源对象</th><th>来源字段</th><th style="width:86px">状态</th><th>推荐依据</th><th style="width:100px"></th></tr></thead><tbody>' + mapRows + '</tbody></table></div>' +
      '<div class="row" style="margin-top:8px"><span class="desc" style="margin:0">未确认 ' + unmapped + ' 项。未确认属性为空且不计入必填完整性；确认后立即反映到下方预览。</span></div></section>';

    /* 05 验证与预览 */
    var head1 = attrs.map(function (a) { return '<th>' + esc(a.code) + '</th>'; }).join('');
    var head2 = attrs.map(function (a) {
      if (a.auto) return '<th style="font-weight:400;color:var(--grey)">自动派生</th>';
      var m = map[a.code] || {};
      return '<th style="font-weight:400;color:' + (m.status === '已确认' ? 'var(--grey)' : 'var(--bad)') + '">' + esc(m.status === '已确认' ? (m.field || '—') : '未确认') + '</th>';
    }).join('');
    var body = rows.slice(0, 8).map(function (r) {
      return '<tr>' + attrs.map(function (a, i) {
        var v = r[i] === undefined ? '' : r[i];
        return '<td' + (String(v).trim() === '' && a.req ? ' style="background:rgba(192,38,38,.05)"' : '') + '>' + esc(String(v) || '—') + '</td>';
      }).join('') + '</tr>';
    }).join('') || '<tr><td colspan="' + Math.max(attrs.length, 1) + '"><div class="bz-empty">当前映射/边界下没有可读取记录。</div></td></tr>';
    var sec5 = '<section class="bz-sec"><h3><span class="idx">05</span>验证与预览</h3><div class="desc">进入模型之前，先确认这个对象能不能用：记录数、标识唯一性、必填完整性、未映射属性与实际数据。</div>' +
      '<div class="bz-kpis">' +
      '<div class="bz-kpi' + (rows.length ? ' ok' : ' bad') + '"><b>' + rows.length.toLocaleString() + '</b><span>可读取记录</span></div>' +
      '<div class="bz-kpi' + (dup || blankId ? ' bad' : ' ok') + '"><b>' + (rows.length ? pct(rows.length - dup - blankId, rows.length) : 0) + '%</b><span>标识唯一率' + (dup + blankId ? ' · 重复/空 ' + (dup + blankId) : '') + '</span></div>' +
      '<div class="bz-kpi' + (reqEmpty ? ' warn' : ' ok') + '"><b>' + (reqCells ? pct(reqCells - reqEmpty, reqCells) : 0) + '%</b><span>必填完整率' + (reqEmpty ? ' · 空 ' + reqEmpty : '') + '</span></div>' +
      '<div class="bz-kpi' + (unmapped ? ' warn' : ' ok') + '"><b>' + unmapped + '</b><span>未映射属性</span></div></div>' +
      (function () {
        var pm = inst.src ? DP.rowsMeta(inst.src) : null;
        if (pm && pm.published) return '<div class="row"><span class="bz-chip ok">已发布 ' + esc(pm.ver) + '</span><span class="desc" style="margin:0">冻结快照 ' + esc(pm.at || '') + '；下表预览按当前草稿，来源更新需重新发布</span></div>';
        return '<div class="row"><span class="bz-chip warn">草稿预览</span><span class="desc" style="margin:0">来源尚未发布，正式模型验证会被拦截</span></div>';
      })() +
      '<div class="bz-scroll" style="max-height:260px"><table class="bz-table"><thead><tr>' + head1 + '</tr><tr>' + head2 + '</tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="desc" style="margin:8px 0 0">第二行是每个属性实际取值的来源字段；空白表示未映射或来源无值。</div></section>';

    /* 06 引用与影响 */
    var refRows = refs.map(function (r) {
      return '<tr><td class="attr">' + esc(r.id) + '</td><td>' + esc(r.name) + '</td><td>' + (r.member ? '<span class="bz-chip blue">成员对象</span>' : '') + (r.relations ? '<span class="bz-chip warn">' + r.relations + ' 条关系</span>' : '') + '</td><td>' + esc(r.status) + (r.version ? ' · ' + esc(r.version) : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="4"><div class="bz-empty">尚未被任何业务模型引用。</div></td></tr>';
    var sec6 = '<section class="bz-sec"><h3><span class="idx">06</span>被引用情况与变更影响</h3><div class="desc">停用对象、停用属性或改变标识会影响下列模型；发布前应重新验证。</div>' +
      '<div class="bz-scroll"><table class="bz-table"><thead><tr><th>模型编码</th><th>模型名称</th><th>引用方式</th><th>状态</th></tr></thead><tbody>' + refRows + '</tbody></table></div>' +
      '<div class="row" style="margin-top:10px"><span class="desc" style="margin:0">当前被 ' + refs.length + ' 个模型引用。停用对象不会删除历史数据，但引用它的模型验证会失败。</span>' +
      '<button class="bz-btn sm ghost" style="margin-left:auto" data-bz-act="toggle-object" data-code="' + code + '">' + (d.status === '停用' ? '启用对象' : '停用对象') + '</button>' +
      '<button class="dc-more-btn" data-bz-act="bz-more" data-kind="object" data-code="' + code + '" aria-label="更多操作" title="更多操作">⋯</button></div></section>';

    var backBar = (p && p.back)
      ? '<div class="bz-bar"><button class="bz-btn ghost" data-bz-act="back">← 业务对象目录</button>' +
        '<button class="bz-btn sm" style="margin-left:10px" data-bz-act="back-to-model" data-model="' + esc(p.back) + '">← 返回模型验证（' + esc(p.back) + '）</button><span class="sp"></span>' + statusChip(d) + '</div>'
      : '<div class="bz-bar"><button class="bz-btn ghost" data-bz-act="back">← 业务对象目录</button><span class="sp"></span>' + statusChip(d) + '</div>';
    return backBar +
      U.pageHead({ title: d.name, brief: esc(os.meaning || d.meaning), tags: [U.tag(code, 'b'), U.tag(kindLabel(d.kind), 'b'), U.tag(groupName(d.category), 'b')] }) +
      sec1 + sec2 + sec3 + sec4 + sec5 + sec6;
  }

  U.register('bizobj', {
    title: '业务对象管理',
    crumb: 'AI采购与供应链策略平台 · 业务建模 · 业务对象管理',
    render: function (p) {
      var obj = p && p.obj;
      if (obj) {
        try { return '<div class="bz-wrap">' + detailView(obj, p) + '</div>'; }
        catch (e) { return '<div class="bz-wrap">' + objDetailError(obj, e) + '</div>'; }
      }
      return '<div class="bz-wrap">' + listView(p) + '</div>';
    },
    /* 从模型校验定位过来时，直接滚到对应分区（业务属性 / 来源关联） */
    after: function (host, p) {
      if (!p || !p.sec) return;
      var id = p.sec === 'attrs' ? 'bzSecAttrs' : (p.sec === 'src' ? 'bzSecSrc' : '');
      var el = id ? host.querySelector('#' + id) : null;
      if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: 'start' }); } catch (e) { } }
    }
  });
  /* 单个对象详情读取失败：明确提示 + 重试 + 返回目录（不阻塞其他对象） */
  function objDetailError(code, e) {
    var msg = String((e && e.message) || e || '未知错误');
    U.pageErrors = U.pageErrors || [];
    U.pageErrors.unshift({ at: new Date().toISOString(), view: 'bizobj', label: '业务对象详情', code: code, msg: '对象详情读取异常：' + msg, stack: String((e && e.stack) || '').split('\n').slice(0, 6).join('\n') });
    if (U.pageErrors.length > 20) U.pageErrors.length = 20;
    try { console.error('[业务对象详情失败] ' + code + ' · ' + msg); } catch (_) { }
    var d = DP.def(code) || {};
    return '<div class="bz-sec"><h3>' + esc(d.name || code) + '</h3>' +
      '<div class="desc">该对象的详情读取失败，已隔离；目录与其他对象不受影响。</div>' +
      '<div class="bz-amb" style="margin:8px 0">定位：<b>' + esc(code) + '</b>　原因：' + esc(msg) + '</div>' +
      '<div class="row"><button class="bz-btn primary" data-bz-act="back-list">返回业务对象目录</button>' +
      '<button class="bz-btn ghost" data-bz-act="err-detail" data-code="' + esc(code) + '">查看原因</button></div></div>';
  }

  /* ---------------- 弹窗 ---------------- */
  function openNewObject() {
    var cats = DP.groups().map(function (g0) { return '<option value="' + esc(g0.id) + '"' + (g0.id === 'G-CUSTOM' ? ' selected' : '') + '>' + esc(g0.name) + '</option>'; }).join('');
    var body = '<div class="bz-sec" style="border:0;padding:0">' +
      '<div class="row" style="align-items:flex-start"><label class="lb">对象名称 *</label><div style="flex:1"><input class="bz-inp wide" id="bzNewName" placeholder="例如：采购申请"><div class="bz-field-msg" id="bzNewNameMsg"></div></div></div>' +
      '<div class="row" style="align-items:flex-start"><label class="lb">对象编码</label><div style="flex:1"><input class="bz-inp" id="bzNewCode" placeholder="留空自动生成（如 OBJ-C-001）" maxlength="40" autocomplete="off"><div class="bz-field-msg" id="bzNewCodeMsg"></div>' +
      '<div class="desc" style="margin:2px 0 0">1–40 位，英文大写字母开头，可用字母、数字、短横线（-）与下划线（_）；短码可直接用，例如 <b>PR</b> / <b>PO</b> / <b>GR</b>。留空自动生成。</div></div></div>' +
      '<div class="row"><label class="lb">对象类型</label><select class="bz-sel" id="bzNewKind"><option value="custom">企业自定义</option><option value="platform">平台标准</option></select>' +
      '<select class="bz-sel" id="bzNewCat">' + cats + '</select></div>' +
      '<div class="row"><label class="lb">业务语义</label><input class="bz-inp wide" id="bzNewMeaning" placeholder="一句话说明一条记录代表什么"></div>' +
      '<div class="row"><label class="lb">主来源</label><select class="bz-sel wide" id="bzNewSrc"><option value="">暂不关联</option>' + srcOptions('') + '</select></div>' +
      '<div class="desc" style="margin:2px 0 0">可以暂不关联来源、不填属性直接创建；属性稍后在详情「业务属性」新增、批量录入或从数据对象一键带入（选择来源时只做关联，不强制生成属性）。</div>' +
      '<div class="row" style="justify-content:flex-end;margin-bottom:0"><button class="bz-btn ghost" data-bz-act="close-modal">取消</button><button class="bz-btn primary" data-bz-act="create-object">创建对象</button></div></div>';
    U.modal({ title: '新建业务对象', width: 'min(720px,95vw)', body: body });
  }
  /* 批量录入解析（08）：换行分行；含「|」按旧格式（编码|显示名|必填|标识|约束），
   * 否则按「、，, 制表符」分列（显示名[、类型][、必填][、标识][、说明]）。不强制每行一条。 */
  function parseAttrLines(text) {
    var lines = String(text || '').split(/\r?\n/);
    var out = [], seq = 0;
    lines.forEach(function (raw, li) {
      var line = String(raw || '').trim();
      if (!line) return;
      seq++;
      var cells, legacy = line.indexOf('|') >= 0;
      if (legacy) cells = line.split('|').map(function (x) { return x.trim(); });
      else cells = line.split(/[、，,\t]+/).map(function (x) { return x.trim(); });
      var code = legacy ? (cells[0] || '') : '';
      var label = legacy ? (cells[1] || cells[0] || '') : (cells[0] || '');
      var type = legacy ? '' : (cells[1] || '');
      var req = legacy ? cells[2] : cells[2];
      var pk = legacy ? cells[3] : cells[3];
      var cons = (legacy ? cells[4] : cells[4]) || '';
      var row = { line: li + 1, seq: seq, code: code, label: label, type: type,
        req: req === '1' || req === '是' || req === '必填' || req === 'Y', pk: pk === '1' || pk === '是' || pk === '标识' || pk === 'Y',
        constraint: cons, err: '' };
      if (!row.label) row.err = '缺少显示名';
      else if (row.code && !DP.validCode(row.code)) row.err = '属性编码非法';
      else if (row.type && ['文本', '数值', '日期', '布尔', '枚举'].indexOf(row.type) < 0) { row.err = '类型「' + row.type + '」不识别（按文本处理）'; }
      out.push(row);
    });
    return out;
  }
  function openAttr(code, attrCode) {
    var d = def(code); if (!d) return;
    var a = attrCode ? (d.attrs || []).filter(function (x) { return x.code === attrCode; })[0] : null;
    var autoCode = DP.nextAttrCode(code);
    var body = '<div class="bz-sec" style="border:0;padding:0">' +
      '<div class="row" style="align-items:flex-start"><label class="lb">显示名 *</label><div style="flex:1"><input class="bz-inp wide" id="bzAttrLabel" value="' + esc(a ? (a.label || a.code) : '') + '" placeholder="业务人员看的中文名，例如：申请号"><div class="bz-field-msg" id="bzAttrLabelMsg"></div></div></div>' +
      '<div class="row"><label class="lb">数据类型</label><select class="bz-sel" id="bzAttrType">' + ['文本', '数值', '日期', '布尔', '枚举'].map(function (t) { return '<option' + (a && a.type === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select>' +
      '<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="bzAttrReq" ' + (a && a.req ? 'checked' : '') + '> 必填</label>' +
      '<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="bzAttrPk" ' + (a && a.pk ? 'checked' : '') + '> 标识字段</label></div>' +
      '<div class="row"><label class="lb">说明 / 口径</label><input class="bz-inp wide" id="bzAttrCons" value="' + esc(a ? (a.constraint || '') : '') + '" placeholder="例如：非空 / 大于 0 / 口径说明"></div>' +
      '<div class="row"><label class="lb">单位</label><input class="bz-inp" id="bzAttrUnit" value="' + esc(a ? (a.unit || '') : '') + '" placeholder="选填，如 kg / 件 / 元"></div>' +
      '<details class="bz-adv"' + (a ? ' open' : '') + '><summary>高级设置（技术编码）</summary>' +
      '<div class="row"><label class="lb">属性编码</label><input class="bz-inp" id="bzAttrCode" value="' + esc(a ? a.code : autoCode) + '" ' + (a ? 'disabled' : '') + '><span class="desc" style="margin:0">默认自动生成，对象内唯一；创建后不可修改，重命名显示名不影响引用。</span></div></details>' +
      '<div class="row" style="justify-content:flex-end;margin-bottom:0"><button class="bz-btn primary" data-bz-act="save-attr" data-code="' + code + '" data-attr="' + esc(attrCode || '') + '">' + (a ? '保存属性' : '新增属性') + '</button></div></div>';
    U.modal({ title: (a ? '编辑属性 · ' + a.code : '新增属性 · ' + d.name), width: 'min(600px,94vw)', body: body });
  }
  /* 批量录入（08）：容错分隔符（顿号 / 中英文逗号 / 制表符 / 换行）+ 预览纠错，不强制每行一条 */
  function openBulkAttr(code) {
    var d = def(code); if (!d) return;
    var body = '<div class="bz-sec" style="border:0;padding:0">' +
      '<div class="desc">每行一个属性，也可以用顿号 / 逗号 / 制表符连着写；旧格式「编码|显示名|必填|标识|说明」同样兼容。</div>' +
      '<textarea class="bz-inp wide" id="bzBulkText" rows="6" style="min-height:120px" placeholder="例如：&#10;申请号、文本、必填、标识、采购申请单号&#10;申请行号、文本、必填&#10;物料编码&#10;申请数量、数值&#10;需求日期、日期"></textarea>' +
      '<div id="bzBulkPreview"></div>' +
      '<div class="row" style="justify-content:space-between;margin:10px 0 0"><span class="desc" style="margin:0">只新增；已存在的属性编码会跳过，不覆盖人工维护结果。</span>' +
      '<span><button class="bz-btn ghost" data-bz-act="close-modal">取消</button><button class="bz-btn primary" data-bz-act="do-bulk-attr" data-code="' + code + '">确认录入</button></span></div></div>';
    U.modal({ title: '批量录入属性 · ' + d.name, width: 'min(700px,94vw)', body: body });
    paintBulkPreview();
  }
  function paintBulkPreview() {
    var box = document.getElementById('bzBulkPreview'); if (!box) return;
    var btn = document.querySelector('[data-bz-act="do-bulk-attr"]');
    var code = btn && btn.dataset ? btn.dataset.code : '';
    var rows = parseAttrLines((document.getElementById('bzBulkText') || {}).value || '');
    if (!rows.length) { box.innerHTML = '<div class="desc" style="margin:8px 0 0">输入或粘贴后，这里会显示解析预览与纠错提示。</div>'; return; }
    var existing = {}; ((def(code) || {}).attrs || []).forEach(function (a) { existing[a.code] = 1; });
    var linked = DP.srcLabel(DP.objState(code).src || '');
    var srcHit = {}; R.fields(DP.objState(code).src || '').forEach(function (f) { srcHit[f.code] = 1; });
    var html = rows.map(function (r) {
      var dup = r.code && existing[r.code];
      var auto = !r.code && !r.label ? '' : (!r.code ? DP.nextAttrCode(code) + '（自动）' : '');
      var note = dup ? '已存在同名属性，将跳过' : (r.err || (r.code && srcHit[r.code] ? '与来源字段同名，可映射' : r.constraint || '—'));
      return '<tr' + (r.err && !dup ? ' class="bad"' : '') + '><td>' + r.seq + '</td><td>' + esc(r.label || '—') + '</td><td class="attr">' + esc(r.code || '自动生成') + '</td><td>' + esc(r.type || '文本') + '</td>' +
        '<td>' + (r.req ? '必填' : '—') + '</td><td>' + (r.pk ? '标识' : '—') + '</td><td class="why">' + esc(note) + '</td></tr>';
    }).join('');
    box.innerHTML = '<div class="bz-scroll" style="max-height:190px;margin-top:8px"><table class="bz-table"><thead><tr><th>#</th><th>显示名</th><th>属性编码</th><th>类型</th><th>必填</th><th>标识</th><th>提示</th></tr></thead><tbody>' + html + '</tbody></table></div>' +
      '<div class="desc" style="margin:4px 0 0">共 ' + rows.length + ' 行' + (linked ? '；当前来源 ' + esc(linked) : '；尚未关联来源') + '。有提示的行可改好再录入。</div>';
  }
  /* 从数据对象带入（08）：来源 / 数据对象 / 已发布版本 / 可带入数量一次说明，一个按钮完成 */
  /* 已选数量与确认按钮状态：选 0 项时禁用确认（底层空数组同样不写入） */
  function refreshImpSel() {
    var boxes = Array.prototype.slice.call(document.querySelectorAll('[data-imp-field]'));
    if (!boxes.length) return;
    var n = boxes.filter(function (b) { return b.checked; }).length;
    var cnt = document.getElementById('bzImpSel'); if (cnt) cnt.textContent = String(n);
    var all = document.getElementById('bzImpAll'); if (all) { all.checked = n === boxes.length; all.indeterminate = n > 0 && n < boxes.length; }
    var btn = document.querySelector('[data-bz-act="do-import-attrs"]');
    if (btn) { if (n) btn.removeAttribute('disabled'); else btn.setAttribute('disabled', 'disabled'); }
  }
  function openImportAttrs(code, opt) {
    opt = opt || {};
    var d = def(code); if (!d) return;
    var plan = (function () { try { return DP.attrImportPlan(code, opt); } catch (e) { return { err: '来源带入检查失败：' + ((e && e.message) || e) }; } })();
    if (plan.err) {
      var extra = '';
      if (plan.needPick && plan.sources) extra = '<div class="row" style="margin:10px 0 0">' + plan.sources.map(function (s) {
        return '<button class="bz-btn sm" data-bz-act="import-src-pick" data-code="' + esc(code) + '" data-src="' + esc(s.id) + '">' + esc(s.label) + (s.main ? '（主来源）' : '（辅助来源）') + '</button>';
      }).join('') + '</div>';
      if (plan.needSrc) extra = '<div class="row" style="margin:10px 0 0"><button class="bz-btn primary" data-bz-act="goto-src" data-code="' + esc(code) + '">去「来源关联」选择数据对象</button></div>';
      U.modal({ title: '从数据对象带入属性', width: 'min(600px,94vw)', body: '<div class="bz-sec" style="border:0;padding:0"><div class="bz-amb">' + esc(plan.err) + '</div>' + extra +
        '<div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bz-act="close-modal">知道了</button></div></div>' });
      return;
    }
    var srcSel = '';
    if (plan.sources && plan.sources.length > 1) {
      srcSel = '<div class="row"><label class="lb">引入来源</label><select class="bz-sel" data-bz-imp-src data-code="' + esc(code) + '">' +
        plan.sources.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === plan.src ? ' selected' : '') + '>' + esc(s.label) + (s.main ? '（主来源）' : '（辅助来源）') + '</option>'; }).join('') + '</select>' +
        '<span class="desc" style="margin:0">辅助来源只补属性，不覆盖主来源或其他已确认映射。</span></div>';
    }
    var selCount = plan.counts.add;
    var rows = plan.list.map(function (x) {
      if (x.action === 'add') {
        return '<tr><td><input type="checkbox" data-imp-field="' + esc(x.field) + '" checked></td><td><b>' + esc(x.name) + '</b></td><td class="attr">' + esc(x.srcName || x.field) + '</td><td>' + esc(x.type) + '</td>' +
          '<td><span class="bz-chip ok">新增</span>' + (x.pk ? ' <span class="bz-chip blue">标识候选（需你确认）</span>' : '') + (x.req ? ' <span class="bz-chip">建议必填</span>' : '') + '</td></tr>';
      }
      if (x.action === 'review') {
        return '<tr class="bad"><td></td><td><b>' + esc(x.name) + '</b></td><td class="attr">' + esc(x.srcName || x.field) + '</td><td>' + esc(x.type) + '</td><td><span class="bz-chip bad">待复核</span> <span class="desc" style="margin:0">' + esc(x.why) + '</span></td></tr>';
      }
      return '<tr style="opacity:.62"><td></td><td>' + esc(x.name) + '</td><td class="attr">' + esc(x.srcName || x.field) + '</td><td>' + esc(x.type) + '</td><td><span class="bz-chip">跳过</span> <span class="desc" style="margin:0">' + esc(x.why) + '</span></td></tr>';
    }).join('');
    var body = '<div class="bz-sec" style="border:0;padding:0">' +
      '<div class="row"><span class="bz-chip">数据对象 ' + esc(plan.srcLabel) + '</span><span class="bz-chip ok">已发布 ' + esc(plan.ver) + '</span><span class="bz-chip">' + plan.rows.toLocaleString() + ' 条</span><span class="desc" style="margin:0">字段 ' + plan.fields + ' 个（按该版本字段定义）</span></div>' +
      (plan.srcStale ? '<div class="bz-prop-warn">该版本之后来源仍有更新：本次仍按已发布版本 ' + esc(plan.ver) + ' 带入，不会静默改用草稿或最新版本。</div>' : '') +
      srcSel +
      '<div class="desc">默认勾选全部可带入字段（可逐项取消）；冲突项（重名 / 类型冲突 / 同名不同义）单列<b>待复核</b>，不自动合并、不默认取第一列。带入只在<b>已发布版本 ' + esc(plan.ver) + '</b> 内取值；确认时若版本已变化会停止写入并要求重新选择。</div>' +
      '<div class="desc">' + esc(plan.suggest.candidateNote || '') + (plan.suggest.required.length ? '；建议必填：' + esc(plan.suggest.required.join('、')) : '') + '。带入的属性默认<b>不是</b>业务标识，需你在属性表勾选「标识」后才生效。</div>' +
      '<div class="bz-scroll" style="max-height:260px"><table class="bz-table"><thead><tr><th style="width:34px"><input type="checkbox" id="bzImpAll" checked aria-label="全选"></th><th>带入显示名</th><th>来源字段</th><th>类型</th><th>结果</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="row" style="justify-content:space-between;margin:10px 0 0"><span class="desc" style="margin:0">已选 <b id="bzImpSel">' + selCount + '</b> / 共 ' + plan.counts.add + ' 项可带入 · 跳过 ' + plan.counts.skip + ' · 待复核 ' + plan.counts.review + '</span>' +
      '<span><button class="bz-btn ghost" data-bz-act="close-modal">取消</button>' +
      '<button class="bz-btn primary" data-bz-act="do-import-attrs" data-code="' + esc(code) + '" data-src="' + esc(plan.src) + '" data-ver="' + esc(plan.ver) + '"' + (selCount ? '' : ' disabled') + '>确认带入</button>' +
      '</span></div></div>';
    U.modal({ title: '从数据对象带入属性 · ' + d.name, width: 'min(720px,94vw)', body: body });
  }
  function openGroups() {
    var rows = DP.groups().map(function (g0) {
      return '<div class="row"><input class="bz-inp" data-bz-group-name="' + esc(g0.id) + '" value="' + esc(g0.name) + '"><span class="bz-chip">' + esc(g0.id) + '</span><button class="bz-btn sm ghost" data-bz-act="save-group" data-gid="' + esc(g0.id) + '">保存名称</button><button class="bz-btn sm ghost" style="color:var(--bad)" data-bz-act="delete-group" data-gid="' + esc(g0.id) + '">删除</button></div>';
    }).join('');
    var body = '<div class="bz-sec" style="border:0;padding:0"><div class="desc">分类用于组织对象目录；删除分类前请先确认没有对象使用它。这里不提供删除，避免误伤对象。</div>' +
      rows + '<div class="row" style="margin-top:12px"><input class="bz-inp" id="bzNewGroup" placeholder="新分类名称"><button class="bz-btn primary" data-bz-act="create-group">新增分类</button></div></div>';
    U.modal({ title: '分类与分组管理', width: 'min(620px,94vw)', body: body });
  }
  function confirmBox(title, msg, act, code) {
    var body = '<div class="bz-sec" style="border:0;padding:0"><div class="desc" style="font-size:13px">' + msg + '</div>' +
      '<div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bz-act="close-modal">取消</button><button class="bz-btn primary" data-bz-act="' + act + '" data-code="' + code + '">确认</button></div></div>';
    U.modal({ title: title, width: 'min(540px,94vw)', body: body });
  }
  function showAttrRefs(title, msg, lines) {
    U.modal({ title: title, width: 'min(640px,94vw)', body: '<div class="bz-sec" style="border:0;padding:0"><div class="desc" style="font-size:13px">' + msg + '</div><div class="bz-scroll" style="margin-top:10px"><table class="bz-table"><thead><tr><th>引用方</th></tr></thead><tbody>' + (lines || []).map(function (x) { return '<tr><td>' + esc(x) + '</td></tr>'; }).join('') + '</tbody></table></div><div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bz-act="close-modal">知道了</button></div></div>' });
  }

  /* ---------------- 交互 ---------------- */
  function repaint() { U.paintView(); }
  function save(obj, code) { DP.saveMap(code, obj); DS.bust(); }
  function codeOf(el) {
    var c = el.dataset.code || (U.state.params && U.state.params.obj) || '';
    /* 卡片、编辑、删除、分类、计数、模型选取共用同一有效编号：非法标识一律拒绝 */
    return DP.validCode(c) ? c : '';
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-bz-act],[data-bz-open]') : null;
    if (!el) return;
    if (el.dataset.bzAct === 'filter-status') return;
    if (el.dataset.bzOpen) { U.go('bizobj', { obj: el.dataset.bzOpen }); return; }
    var act = el.dataset.bzAct, code = codeOf(el);
    if (act === 'back') { U.go('bizobj', {}); return; }
    if (act === 'close-modal') { U.closeModal(); return; }
    if (act === 'back-list') { U.go('bizobj', {}); return; }
    if (act === 'err-detail') {
      var recs0 = (U.pageErrors || []).filter(function (x) { return x.code === code; }).slice(0, 3);
      U.modal({ title: '读取原因 · ' + code, width: 'min(760px, 94vw)',
        body: '<div class="bz-wrap"><div class="desc" style="margin:0 0 8px">以下为技术信息（不含原始业务数据），用于定位该对象为何读取失败。</div>' +
          '<div class="bz-scroll" style="max-height:320px"><pre style="white-space:pre-wrap;font-size:12px;margin:0">' +
          esc(recs0.length ? recs0.map(function (x) { return x.at + ' · ' + x.view + (x.code ? (' · ' + x.code) : '') + '\n' + x.msg + (x.stack ? ('\n' + x.stack) : ''); }).join('\n\n') : '未记录到该对象的错误详情。') +
          '</pre></div><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="bz-btn primary" data-bz-act="back-list">返回目录</button></div></div>' });
      return;
    }
    if (act === 'anomaly-detail') {
      var anAll = (DP.anomalies ? DP.anomalies() : { hollow: { snapshot: {} }, kept: { items: {} } });
      var anIt = (anAll.kept.items || {})[code] || {};
      var snap = (anAll.hollow.snapshot || {})[code];
      var defNow = (DP.biz().objDefs || {})[code];
      U.modal({ title: '编号异常 · 待核对 · ' + code, width: 'min(760px, 94vw)',
        body: '<div class="bz-wrap"><div class="desc" style="margin:0 0 8px">该定义编号不合法，但含内容或被引用，已<b>保留未删除</b>；只读目录不会改动业务资产。</div>' +
          '<table class="bz-table"><tbody>' +
          '<tr><td class="attr">原因</td><td>' + esc(anIt.reason || '编号非法（undefined / null / 空串）') + '</td></tr>' +
          '<tr><td class="attr">引用</td><td>' + esc((anIt.refs || []).length ? anIt.refs.join('、') : '未检测到引用') + '</td></tr>' +
          '<tr><td class="attr">定义内容</td><td>' + esc(defNow ? ('属性 ' + ((defNow.attrs || []).length) + ' 个' + (defNow.src ? (' · 来源 ' + defNow.src) : '') + (defNow.name ? (' · 名称 ' + defNow.name) : '')) : '（无）') + '</td></tr>' +
          '<tr><td class="attr">迁移快照</td><td>' + (snap ? ('有（' + esc(anAll.hollow.at || '') + '）；' + (DP.validCode(code) ? '' : '编号非法不能按快照「恢复」为正式对象，请先修复引用与编号')) : '无（该项未做迁移）') + '</td></tr>' +
          '</tbody></table>' +
          '<div class="row" style="justify-content:flex-end;margin-top:12px">' +
          (snap && !defNow ? '<button class="bz-btn ghost" data-bz-act="do-restore-hollow" data-code="' + esc(code) + '">按快照恢复</button>' : '') +
          '<button class="bz-btn ghost" data-bz-act="do-drop-anomaly" data-code="' + esc(code) + '">移除待核对项</button>' +
          '<button class="bz-btn primary" data-bz-act="back-list">返回目录</button></div></div>' });
      return;
    }
    if (act === 'do-restore-hollow') {
      var rr0 = DP.restoreHollow(code); U.closeModal();
      U.toast(rr0.err || ('已按快照恢复 ' + code)); U.go('bizobj', {}); return;
    }
    if (act === 'do-drop-anomaly') {
      var dd0 = DP.dropAnomaly(code); U.closeModal();
      if (dd0.err) { U.toast(dd0.err); return; }
      U.toast('已移除待核对项 ' + code); U.go('bizobj', {}); return;
    }
    if (act === 'new-object') { openNewObject(); return; }
    if (act === 'manage-groups') { openGroups(); return; }
    if (act === 'filter-cat') { U.go('bizobj', { cat: el.dataset.cat || '' }); return; }
    if (act === 'create-object') {
      var nameEl = document.getElementById('bzNewName'), codeEl = document.getElementById('bzNewCode');
      var name = (nameEl || {}).value || '', codeRaw = (codeEl || {}).value || '';
      /* 与底层同一套规则做即时校验：就地提示 + 聚焦，保留已填内容 */
      if (!String(name).trim()) { fieldMsg('bzNewName', '必填：请填写对象名称'); focusField(nameEl); return; }
      fieldMsg('bzNewName', '');
      if (String(codeRaw).trim()) {
        var codChk = DP.checkObjectCode(codeRaw);
        if (!codChk.ok) { fieldMsg('bzNewCode', codChk.err); focusField(codeEl); return; }
        fieldMsg('bzNewCode', '将使用编码 ' + codChk.code);
      } else fieldMsg('bzNewCode', '');
      var r = DP.createObject({
        name: name, code: codeRaw, kind: (document.getElementById('bzNewKind') || {}).value || 'custom',
        category: (document.getElementById('bzNewCat') || {}).value || 'G-CUSTOM', meaning: (document.getElementById('bzNewMeaning') || {}).value || '',
        src: (document.getElementById('bzNewSrc') || {}).value || '', attrs: [],
        /* 07：创建窗口只做关联，不再强制生成属性（属性在详情维护 / 一键带入） */
        attrsFromSrc: false
      });
      if (r.err) { fieldMsg(r.field === 'code' ? 'bzNewCode' : 'bzNewName', r.err); U.toast(r.err); return; }
      U.closeModal();
      U.toast('业务对象已创建：' + r.ok + ' · 属性待完善（可在详情新增或从数据对象带入）');
      U.go('bizobj', { obj: r.ok, sec: 'attrs' });
      return;
    }
    if (act === 'create-group') {
      var gn = (document.getElementById('bzNewGroup') || {}).value || '';
      var gr = DP.addGroup(gn); if (gr.err) { U.toast(gr.err); return; }
      U.closeModal(); U.toast('分类已新增'); repaint(); return;
    }
    if (act === 'save-group') {
      var gi = document.querySelector('[data-bz-group-name="' + el.dataset.gid + '"]');
      var rr = DP.renameGroup(el.dataset.gid, gi ? gi.value : ''); U.toast(rr.err || '分类名称已保存'); return;
    }
    if (act === 'delete-group') {
      var dg = DP.groupRefs(el.dataset.gid);
      if (dg.length) { showAttrRefs('不能删除分类', '该分类下仍有业务对象，请先移动或删除对象。', dg); return; }
      U.modal({ title: '删除对象分类', width: 'min(520px,94vw)', body: '<div class="bz-sec" style="border:0;padding:0"><div class="desc" style="font-size:13px">删除空分类，不影响业务对象和数据。</div><div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bz-act="close-modal">取消</button><button class="bz-btn primary" data-bz-act="do-delete-group" data-gid="' + esc(el.dataset.gid) + '">确认删除</button></div></div>' });
      return;
    }
    if (act === 'do-delete-group') { var dgr = DP.deleteGroup(el.dataset.gid); U.closeModal(); U.toast(dgr.err || '分类已删除'); repaint(); return; }
    if (act === 'bz-more') {
      var kd = el.dataset.kind, mc = el.dataset.code;
      if (!DP.validCode(mc)) { U.toast('该条目缺少有效编号，已跳过操作'); return; }
      if (kd === 'attr') {
        var dA = def(mc), at = el.dataset.attr;
        var aA = dA && (dA.attrs || []).filter(function (x) { return x.code === at; })[0];
        var offA = aA && aA.status === '停用';
        U.menu.open(el, 'attr:' + mc + ':' + at,
          '<button role="menuitem" data-bz-act="' + (aA && aA.pk ? 'unset-pk' : 'adopt-pk') + '" data-code="' + esc(mc) + '" data-attr="' + esc(at) + '">' + (aA && aA.pk ? '取消业务标识' : (aA && aA.pkSuggest ? '采纳为业务标识（来源候选）' : '设为业务标识')) + '</button>' +
          '<button role="menuitem" data-bz-act="copy-attr" data-code="' + esc(mc) + '" data-attr="' + esc(at) + '">复制</button>' +
          '<button role="menuitem" data-bz-act="toggle-attr" data-code="' + esc(mc) + '" data-attr="' + esc(at) + '" data-status="' + (offA ? '启用' : '停用') + '">' + (offA ? '启用' : '停用') + '</button>' +
          '<div class="dc-menu-sep"></div>' +
          '<button role="menuitem" class="danger" data-bz-act="del-attr" data-code="' + esc(mc) + '" data-attr="' + esc(at) + '">删除</button>');
      } else {
        var dB = def(mc); if (!dB) return;
        var offB = dB.status === '停用';
        U.menu.open(el, 'bzobj:' + mc,
          '<button role="menuitem" data-bz-act="copy-object" data-code="' + esc(mc) + '">复制</button>' +
          '<button role="menuitem" data-bz-act="toggle-object" data-code="' + esc(mc) + '">' + (offB ? '启用' : '停用') + '</button>' +
          '<div class="dc-menu-sep"></div>' +
          '<button role="menuitem" class="danger" data-bz-act="delete-object" data-code="' + esc(mc) + '">删除</button>');
      }
      return;
    }
    if (act === 'edit-object') { U.go('bizobj', { obj: code }); return; }
    if (act === 'copy-object') {
      var cr = DP.copyObject(code); if (cr.err) { U.toast(cr.err); return; }
      U.toast('已复制为 ' + cr.ok); U.go('bizobj', { obj: cr.ok }); return;
    }
    if (act === 'toggle-object') {
      var d = def(code); if (!d) return;
      if (d.status === '停用') throw0('启用对象', '启用后可用于新建模型；已有模型引用不会恢复验证结果。', 'do-toggle-object', code);
      else {
        var refs = DP.references(code);
        throw0('停用对象', '当前有 ' + refs.length + ' 个模型引用此对象。停用后对象仍保留历史数据，但引用它的模型验证会失败。确认停用？', 'do-toggle-object', code);
      }
      return;
    }
    if (act === 'do-toggle-object') {
      var d0 = def(code); var r0 = DP.setObjectStatus(code, d0.status === '停用' ? '启用' : '停用');
      U.closeModal(); U.toast(r0.err || (d0.status === '停用' ? '对象已停用' : '对象已启用')); repaint(); return;
    }
    if (act === 'delete-object') {
      var refs = DP.references(code);
      if (refs.length) {
        U.modal({ title: '不能删除业务对象', width: 'min(640px,94vw)', body: '<div class="bz-sec" style="border:0;padding:0"><div class="desc" style="font-size:13px">该对象仍被以下模型引用，请先从模型中移除对象或相关关系后再删除：</div><div class="bz-scroll" style="margin-top:10px"><table class="bz-table"><thead><tr><th>模型</th><th>状态</th><th>引用方式</th></tr></thead><tbody>' + refs.map(function (x) { return '<tr><td class="attr">' + esc(x.name) + '<span class="sub">' + esc(x.id) + '</span></td><td>' + esc(x.status) + (x.version ? ' · ' + esc(x.version) : '') + '</td><td>' + (x.member ? '成员' : '') + (x.relations ? ' · 关系 ' + x.relations : '') + '</td></tr>'; }).join('') + '</tbody></table></div><div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bz-act="close-modal">知道了</button></div></div>' });
        return;
      }
      throw0('删除业务对象', '将永久删除对象 <b>' + esc(def(code).name) + '</b>（' + esc(code) + '）及其映射状态，不可恢复。历史数据源不会被删除。确认删除？', 'do-delete-object', code);
      return;
    }
    if (act === 'do-delete-object') {
      var dr = DP.deleteObject(code); U.closeModal();
      if (dr.err) { U.toast(dr.err); return; }
      U.toast('业务对象已删除：' + (dr.name || code) + '（数据源与已发布数据版本不受影响）');
      U.go('bizobj', {});   /* 清除当前选中项，回到目录 */
      return;
    }
    if (act === 'install-samples') {
      var is = DP.installExamples(DP.SAMPLE_CODES);
      U.toast(is.ok.length ? ('已装入 ' + is.ok.length + ' 个示例对象（可选样例）') : '示例对象已存在，无需重复装入');
      repaint(); return;
    }
    if (act === 'new-attr') { openAttr(code, ''); return; }
    if (act === 'edit-attr') { openAttr(code, el.dataset.attr); return; }
    if (act === 'copy-attr') {
      var ca = DP.copyAttr(code, el.dataset.attr);
      if (ca.err) { U.toast(ca.err); return; }
      U.toast('已复制属性：' + ca.name); U.paintView(); return;
    }
    if (act === 'save-attr') {
      var ac = (document.getElementById('bzAttrCode') || {}).value || '';
      var label = String((document.getElementById('bzAttrLabel') || {}).value || '').trim();
      var unit = (document.getElementById('bzAttrUnit') || {}).value || '';
      var labelEl = document.getElementById('bzAttrLabel');
      if (!el.dataset.attr && !label && !ac) { fieldMsg('bzAttrLabel', '必填：请填写显示名（属性编码可自动生成）'); focusField(labelEl); return; }
      fieldMsg('bzAttrLabel', '');
      var payload = { label: label, type: (document.getElementById('bzAttrType') || {}).value || '文本', req: !!(document.getElementById('bzAttrReq') || {}).checked, pk: !!(document.getElementById('bzAttrPk') || {}).checked, constraint: (document.getElementById('bzAttrCons') || {}).value || '', unit: unit };
      var ar = el.dataset.attr ? DP.updateAttr(code, el.dataset.attr, payload) : DP.addAttr(code, { code: label ? ac : ac, label: label, type: payload.type, req: payload.req, pk: payload.pk, constraint: payload.constraint, unit: unit });
      if (ar.err) { fieldMsg('bzAttrLabel', ar.err); U.toast(ar.err); return; }
      U.closeModal(); U.toast(el.dataset.attr ? '属性已保存' : '属性已新增'); repaint(); return;
    }
    /* 批量录入（08）：容错分隔 + 预览纠错 */
    if (act === 'bulk-attr') { openBulkAttr(code); return; }
    if (act === 'do-bulk-attr') {
      var rows0 = parseAttrLines((document.getElementById('bzBulkText') || {}).value || '');
      if (!rows0.length) { U.toast('请先输入或粘贴属性清单'); return; }
      var existing0 = {}; ((def(code) || {}).attrs || []).forEach(function (a) { existing0[a.code] = 1; });
      var nAdd = 0, nSkip = 0, errs = [];
      rows0.forEach(function (r0) {
        if (!r0.label) { errs.push('第 ' + r0.line + ' 行缺少显示名'); return; }
        if (r0.code && existing0[r0.code]) { nSkip++; return; }
        var res0 = DP.addAttr(code, { code: r0.code, label: r0.label, type: r0.type || '文本', req: r0.req, pk: r0.pk, constraint: r0.constraint });
        if (res0.err) { if (/已存在/.test(res0.err)) nSkip++; else errs.push('第 ' + r0.line + ' 行：' + res0.err); return; }
        existing0[res0.attr.code] = 1; nAdd++;
      });
      U.closeModal();
      U.toast('批量录入完成：新增 ' + nAdd + ' 个' + (nSkip ? '，跳过 ' + nSkip + ' 个（已存在）' : '') + (errs.length ? '；' + errs.length + ' 行需修正：' + errs.slice(0, 2).join('；') : ''));
      repaint(); return;
    }
    /* 从数据对象带入（08） */
    if (act === 'import-attrs') { openImportAttrs(code, { src: el.dataset.src || '' }); return; }
    if (act === 'import-src-pick') { openImportAttrs(code, { src: el.dataset.src || '' }); return; }
    if (act === 'import-result-close') { ST.importResult = null; repaint(); return; }
    if (act === 'do-import-attrs') {
      var boxes = Array.prototype.slice.call(document.querySelectorAll('[data-imp-field]'));
      var pickedF = boxes.filter(function (x) { return x.checked; }).map(function (x) { return x.dataset.impField; });
      /* 选择集永远显式传入（含空数组）：空数组 = 用户明确一个都不选 → 不写入任何内容 */
      var opts = { src: el.dataset.src || '', ver: el.dataset.ver || '', fields: pickedF };
      var ir = DP.importAttrs(code, opts);
      if (ir.err) {
        /* 版本变化 / 版本缺失 / 关联变化 / 字段不属于该版本：停止写入，提示刷新差异后重新选择 */
        if (ir.versionChanged || ir.versionMissing || ir.assocChanged || ir.fieldMismatch) {
          U.modal({ title: '本次带入已停止（未写入任何内容）', width: 'min(620px,94vw)', body:
            '<div class="bz-sec" style="border:0;padding:0"><div class="bz-amb">' + esc(ir.err) + '</div>' +
            (ir.versionChanged ? '<div class="row" style="margin:8px 0 0"><span class="bz-chip">打开时 ' + esc(ir.wasVer) + '</span><span class="bz-chip warn">当前 ' + esc(ir.nowVer) + '</span><span class="desc" style="margin:0">差异需你确认后再选字段，禁止自动改用最新版本或草稿。</span></div>' : '') +
            '<div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bz-act="close-modal">稍后处理</button>' +
            '<button class="bz-btn primary" data-bz-act="import-refresh" data-code="' + esc(code) + '">刷新并重新选择</button></div></div>' });
          return;
        }
        U.closeModal(); U.toast(ir.err); repaint(); return;
      }
      U.closeModal();
      ST.importResult = { code: code, r: ir };
      U.toast(ir.counts.add ? ('已带入 ' + ir.counts.add + ' 个属性（跳过 ' + ir.counts.skip + ' · 待复核 ' + ir.counts.review + '）；映射为候选，确认后才参与取数') : '未勾选任何字段：没有写入任何属性与映射');
      repaint(); return;
    }
    if (act === 'import-refresh') { U.closeModal(); openImportAttrs(code, {}); return; }
    /* 标识：只有用户显式操作才成为业务对象标识（来源候选不会自动生效） */
    if (act === 'adopt-pk') {
      var apk = DP.updateAttr(code, el.dataset.attr, { pk: true });
      if (apk.err) { U.toast(apk.err); return; }
      U.toast('已将属性「' + el.dataset.attr + '」确认为业务标识' + (DP.identity(code).length > 1 ? '（当前为组合标识：' + DP.identity(code).join(' + ') + '）' : ''));
      repaint(); return;
    }
    if (act === 'unset-pk') {
      var upk = DP.setAttrStatus ? DP.updateAttr(code, el.dataset.attr, { pk: false }) : { err: '不支持' };
      if (upk.err) { U.toast(upk.err); return; }
      U.toast('已取消属性「' + el.dataset.attr + '」的业务标识');
      repaint(); return;
    }
    if (act === 'empty-src-save') {
      var es = (document.getElementById('bzEmptySrc') || {}).value || '';
      if (!es) { U.toast('请选择要关联的数据对象'); return; }
      DP.setSource(code, es);
      U.toast('已关联来源，可点「从数据对象带入」生成属性');
      repaint(); return;
    }
    if (act === 'back-to-model') { U.go('bizmodel', { m: el.dataset.model, chk: 'object' }); return; }
    if (act === 'goto-src') { U.go('bizobj', { obj: code, sec: 'src' }); return; }
    if (act === 'toggle-attr') {
      var tr = DP.setAttrStatus(code, el.dataset.attr, el.dataset.status);
      if (tr.err) { showAttrRefs('不能变更属性状态', tr.err, tr.impacts || []); return; }
      U.toast('属性已' + tr.status); repaint(); return;
    }
    if (act === 'del-attr') {
      var refs2 = DP.attrRefs(code, el.dataset.attr);
      if (refs2.length) { showAttrRefs('不能删除业务属性', '该属性仍被以下模型关系或指标引用，请先解除引用。', refs2.map(function (x) { return x.name + '（' + x.id + '）' + (x.relations.length ? ' · 关系 ' + x.relations.join('、') : '') + (x.metrics.length ? ' · 指标 ' + x.metrics.join('、') : ''); })); return; }
      U.modal({ title: '删除业务属性', width: 'min(560px,94vw)', body: '<div class="bz-sec" style="border:0;padding:0"><div class="desc" style="font-size:13px">将永久删除属性 <b>' + esc(el.dataset.attr) + '</b> 及其映射状态，不可恢复；历史数据版本不受影响。</div><div class="row" style="justify-content:flex-end;margin:14px 0 0"><button class="bz-btn ghost" data-bz-act="close-modal">取消</button><button class="bz-btn primary" data-bz-act="do-del-attr" data-code="' + esc(code) + '" data-attr="' + esc(el.dataset.attr) + '">确认删除</button></div></div>' });
      return;
    }
    if (act === 'do-del-attr') {
      var dr2 = DP.removeAttr(code, el.dataset.attr); U.closeModal();
      if (dr2.err) { U.toast(dr2.err); return; }
      U.toast('属性已删除：' + el.dataset.attr); repaint(); return;
    }
    if (!code) return;
    if (act === 'save-def') {
      var os = DP.objState(code);
      var nm = (q('#bzName') || {}).value || def(code).name;
      var up = DP.updateObject(code, { name: nm, meaning: (q('#bzMeaning') || {}).value || os.meaning, category: (q('#bzCategory') || {}).value || def(code).category, group: (q('#bzGroup') || {}).value || '' });
      os = DP.objState(code);
      os.meaning = (q('#bzMeaning') || {}).value || os.meaning;
      os.boundary = { attr: (q('#bzBndAttr') || {}).value || '', op: (q('#bzBndOp') || {}).value || 'ne', value: (q('#bzBndVal') || {}).value || '' };
      DS.persist(); U.toast(up.err || '对象定义已保存（业务边界已生效）'); repaint(); return;
    }
    if (act === 'suggest') {
      var os2 = DP.objState(code);
      var sg = DP.suggest(code, os2.src);
      Object.keys(sg).forEach(function (k) { sg[k].status = '待确认'; });
      DP.saveMap(code, sg); U.toast('AI 已重新推荐 ' + Object.keys(sg).length + ' 个属性映射，请逐项确认'); repaint(); return;
    }
    if (act === 'confirm-all') {
      var os3 = DP.objState(code), n = 0;
      Object.keys(os3.map).forEach(function (k) { if (os3.map[k].field) { os3.map[k].status = '已确认'; os3.map[k].by = '当前用户'; os3.map[k].at = (new Date()).toLocaleString('zh-CN'); n++; } });
      DP.saveMap(code, os3.map); U.toast('已确认 ' + n + ' 项映射，预览已按新映射重算'); repaint(); return;
    }
    if (act === 'confirm' || act === 'unconfirm') {
      var m = DP.objState(code).map, a = el.dataset.attr;
      if (m[a]) { m[a].status = act === 'confirm' ? '已确认' : '待确认'; m[a].by = '当前用户'; m[a].at = (new Date()).toLocaleString('zh-CN'); }
      DP.saveMap(code, m); repaint(); return;
    }
    if (act === 'add-aux') {
      var avail = R.objects().filter(function (o) { return o.kind === '结构化数据' && !o.missing && o.id !== DP.objState(code).src; });
      if (!avail.length) { U.toast('没有可用的辅助来源'); return; }
      var sid = avail[0].id;
      var os4 = DP.objState(code);
      os4.aux = (os4.aux || []).concat([sid]);
      os4.joins = os4.joins || {};
      var idf = DP.identity(code)[0];
      var fm = {}; R.fields(sid).forEach(function (f) { fm[f.code] = f; });
      os4.joins[sid] = fm[idf] ? idf : (R.fields(sid)[0] || {}).code || '';
      DS.persist(); U.toast('已添加辅助来源 ' + srcName(sid) + '，请在属性映射中指向它的字段'); repaint(); return;
    }
    if (act === 'rm-aux') {
      var os5 = DP.objState(code), sid2 = el.dataset.src;
      os5.aux = (os5.aux || []).filter(function (x) { return x !== sid2; });
      Object.keys(os5.map).forEach(function (k) { if (os5.map[k].source === sid2) { os5.map[k].source = os5.src; os5.map[k].field = ''; os5.map[k].status = '待确认'; } });
      DS.persist(); repaint(); return;
    }
  });

  function throw0(title, msg, act, code) { confirmBox(title, msg, act, code); }

  document.addEventListener('change', function (e) {
    var el = e.target;
    if (!el || !page() || !page().contains(el)) return;
    if (el.id === 'bzEmptySrc') return;
    if (el.dataset && el.dataset.bzAct === 'filter-status') { U.go('bizobj', { status: el.value, cat: (U.state.params || {}).cat || '' }); return; }
    if (el.id === 'bzSrc') {
      if (!el.value) { var os0 = DP.objState(el.dataset.code); os0.src = ''; if (DP.def(el.dataset.code)) DP.def(el.dataset.code).src = ''; DS.persist(); U.toast('已解除来源关联'); repaint(); return; }
      DP.setSource(el.dataset.code, el.value);
      U.toast('已切换来源，映射已按新来源重新推荐，请逐项确认');
      repaint(); return;
    }
    if (el.dataset && el.dataset.bzMapField) {
      var code = el.dataset.code, attr = el.dataset.bzMapField;
      var os = DP.objState(code), m = os.map[attr] || (os.map[attr] = {});
      m.field = el.value; m.status = '待确认'; m.evidence = m.evidence || '人工指定';
      DP.saveMap(code, os.map); repaint(); return;
    }
    if (el.dataset && el.dataset.bzMapSrc) {
      var code2 = el.dataset.code, attr2 = el.dataset.bzMapSrc;
      var os2 = DP.objState(code2), m2 = os2.map[attr2] || (os2.map[attr2] = {});
      m2.source = el.value; m2.field = ''; m2.status = '待确认'; m2.conf = '低'; m2.evidence = '已改指向 ' + srcName(el.value);
      DP.saveMap(code2, os2.map); repaint(); return;
    }
  });
  /* 输入时即时校验（07：提示与规则一致）与批量预览（08） */
  /* 弹窗内的来源切换（带入来源）不在 #view 内，单独监听 */
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (!el || !el.dataset || el.dataset.bzImpSrc === undefined) return;
    openImportAttrs(el.dataset.code, { src: el.value || '' });
  });
  document.addEventListener('input', function (e) {
    var el = e.target;
    if (!el) return;
    /* 带入弹窗的勾选（无 id，靠 data-imp-field 识别）：实时刷新已选数量与确认按钮 */
    if (el.dataset && el.dataset.impField !== undefined) {
      if (el.id === 'bzImpAll') return;   /* 全选由 change 处理 */
      refreshImpSel(); return;
    }
    if (el.id === 'bzImpAll') {
      Array.prototype.slice.call(document.querySelectorAll('[data-imp-field]')).forEach(function (b) { b.checked = el.checked; });
      refreshImpSel(); return;
    }
    if (!el.id) return;
    if (el.id === 'bzNewCode') {
      var v = String(el.value || '');
      if (!v.trim()) { fieldMsg('bzNewCode', ''); return; }
      var chk = DP.checkObjectCode(v);
      fieldMsg('bzNewCode', chk.ok ? ('将使用编码 ' + chk.code) : chk.err);
      return;
    }
    if (el.id === 'bzNewName') { if (String(el.value || '').trim()) fieldMsg('bzNewName', ''); return; }
    if (el.id === 'bzAttrLabel' || el.id === 'bzAttrCode') { if (String((document.getElementById('bzAttrLabel') || {}).value || '').trim() || String((document.getElementById('bzAttrCode') || {}).value || '').trim()) fieldMsg('bzAttrLabel', ''); return; }
    if (el.id === 'bzBulkText') { paintBulkPreview(); return; }
  });
})(typeof window !== 'undefined' ? window : global);
