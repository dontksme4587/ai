/* ============================================================================
 * v0.18 模块03：业务建模与本体定义（不改写 v0.11 / v0.14 页面，追加数据底座驱动的页签）
 *   追加页签：
 *     业务对象管理 → 数据来源关联（源数据对象字段） / 对象关系定义
 *     业务模型管理 → 本体约束 / 模型校验（数据底座） / 模型发布
 *   原则：业务对象（语义）、业务模型（组织）、本体约束（规则）、指标定义（指标引擎）四者分离。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var U = global.U, DS = global.DS;
  function bindCount(obj) { var b = DS.bindingOf(obj); return b ? b.fields.length : 0; }
  function dsbindPane() {
    var adds = DS.templateAdditions();
    var tpl = global.OBJTPL;
    var tenant = tpl && tpl.tenant ? tpl.tenant() : [];
    var stat = U.statBar([{ label: '平台标准对象模板', value: (tpl && tpl.templates ? tpl.templates().length : 0), sub: '含 v0.18 新增 ' + adds.length + ' 个' },
      { label: '企业已启用对象', value: tenant.length, sub: '按模板启用生成' },
      { label: '已绑定源数据对象', value: DS.objectBindings().length, sub: '对象属性 ← 数据集字段' },
      { label: '源数据对象', value: DS.datasets().length }]);
    var t = U.table({ head: ['业务对象', '对象类型', '实例数（来自源数据对象）', '来源声明', '来源源数据对象', '参考来源', '解析版本', '质量状态', '绑定属性数', '操作'],
      rows: DS.objectBindings().map(function (b) {
        var o = tenant.filter(function (x) { return x.code === b.obj; })[0] || {};
        var src = !b.declared ? null : DS.reg.object(b.srcObj || ((b.derive && b.derive.src) || ''));
        return [b.obj + ' ' + (o.name || ''), (tpl && tpl.tpl(o.tpl) ? tpl.tpl(o.tpl).type : '—'),
          b.declared ? b.rows : 0,
          b.declared ? U.tag('已声明（' + (b.declaredBy || '') + '）', 'ok') : U.tag('未声明', 'bad'),
          b.declared ? (src ? (src.id + ' ' + src.name + '（' + (src.sysName || '') + '）') : (b.srcObj || '（按规则合成）')) : '—',
          (b.refs && b.refs.length) ? b.refs.join(' / ') + '（仅参考）' : '—',
          src ? '解析结果 ' + String(src.lastParseAt || '').slice(0, 10) : '—',
          b.ds ? DS.dsQuality(b.ds).status : '—', b.fields.length,
          '<span class="btn sm ghost" data-decl="' + b.obj + '">' + (b.declared ? '改来源声明' : '声明来源') + '</span>'];
      }), rowAttr: function (r, i) { return 'data-bind="' + DS.objectBindings()[i].obj + '"'; },
      note: DS.reg.ruleNote() + '｜业务对象属性引用源数据对象字段；来源字段的解析与修正属于「数据接入与整合」，不在此重复配置' });
    var nt = U.table({ head: ['新增对象模板', '对象编码', '类型', '业务域', '主键', '依赖对象', '来源源数据对象'],
      rows: adds.map(function (x) { return [x.name, x.objCode, x.type, x.domain, x.pk, x.deps.join(' / '), x.sources]; }),
      note: 'v0.18 新增 ' + adds.length + ' 个平台标准对象模板（只追加，不修改既有模板）；已按模板启用并绑定数据集' });
    return stat + U.block({ title: '业务对象属性 ↔ 源数据对象字段', body: t }) +
      U.block({ title: 'v0.18 新增平台标准对象模板', body: nt });
  }
  function reldefPane() {
    var rels = DS.relations();
    var g = DS.currentGraph();
    var cnt = {};
    if (g && g.result) g.result.edges.forEach(function (e) { cnt[e.type] = (cnt[e.type] || 0) + 1; });
    return U.statBar([{ label: '对象关系定义', value: rels.length, sub: '结构对象 ' + rels.filter(function (r) { return r.struct; }).length + ' 个' },
      { label: '必需关系', value: rels.filter(function (r) { return r.required; }).length },
      { label: '当前图谱已实例化', value: g ? Object.keys(cnt).length + ' 类' : '未构建', sub: g ? g.ver : '' }]) +
      U.table({ head: ['关系编码', '关系名称', '起点对象', '终点对象', '方向', '基数', '必需', '结构对象', '来源数据集', '实例化规则', '图谱实例'],
        rows: rels.map(function (r) { return [r.code, r.name, r.from, r.to, r.dir, r.card, r.required ? '是' : '否', r.struct ? '是' : '否', r.ds, r.impl, cnt[r.code] || 0]; }),
        rowAttr: function (r) { return 'data-rel="' + r[0] + '"'; }, clickCol: 0,
        note: '具有独立业务属性的关系（供货关系 / BOM / 替代）按结构对象建模，不压缩成没有属性的边' });
  }
  function ontologyPane() {
    var cons = DS.constraints();
    return U.statBar([{ label: '本体约束', value: cons.length, sub: '错误 ' + cons.filter(function (c) { return c.level === '错误'; }).length + ' · 警告 ' + cons.filter(function (c) { return c.level === '警告'; }).length },
      { label: '约束版本', value: DS.VOCAB.modelVer }, { label: '参与模型校验', value: '是', sub: '约束变化会影响模型校验与图谱结构校验' }]) +
      U.table({ head: ['约束编码', '约束类型', '作用对象', '约束表达式', '级别', '版本'],
        rows: cons.map(function (c) { return [c.id, c.type, c.target, c.expr, c.level, c.ver]; }),
        rowAttr: function (r) { return 'data-cons="' + r[0] + '"'; }, clickCol: 0,
        note: '本体约束负责业务语义与关系约束（方向 / 基数 / 适用范围 / 必需性 / 属性约束 / 对象间约束），可配置、可校验、可版本化' }) +
      U.block({ title: '对象语义与属性语义（示例依据）', body: U.table({ head: ['语义类型', '内容'], cls: 'compact', rows: [
        ['对象语义', '采购订单行属于采购订单；采购订单关联供应商；BOM 组件属于物料'], ['属性语义', '物料编码为全局唯一业务标识；采购订单行数量为订单数量'],
        ['关系方向', '供应商供货关系固定为 供应商 → 物料'], ['关系基数', '采购订单行 : 采购订单 = n:1'],
        ['关系适用范围', '供货关系必须带工厂范围'], ['关系必需性', 'BOM 组件必须存在于物料对象实例'],
        ['属性约束', '物料编码必填且唯一'], ['对象间约束', '收货记录必须能对应到采购订单行'], ['模型适用条件', '模型发布后才允许参与图谱构建依赖检查']
      ] }) });
  }
  function dscheckPane() {
    var ms = DS.models();
    var sel = (U.state.params && U.state.params.m) || (ms[0] || {}).id;
    var m = DS.model(sel);
    var checks = DS.validateModel(sel), s = DS.modelSummary(sel);
    var opts = '<div class="filters"><select id="mv-model">' + ms.map(function (x) {
      return '<option value="' + x.id + '"' + (x.id === sel ? ' selected' : '') + '>' + x.id + ' ' + U.esc(x.name) + '（' + x.ver + ' · ' + x.status + '）</option>';
    }).join('') + '</select><span class="ev-note">模型校验通过 ≠ 图谱已构建；模型发布也不代表图谱已发布</span></div>';
    var stat = U.statBar([{ label: '检查项', value: s.total }, { label: '通过', value: s.ok },
      { label: '错误', value: s.err, tone: s.err ? 'bad' : '' }, { label: '告警', value: s.warn, tone: s.warn ? 'warn' : '' }]);
    var t = U.table({ head: ['类别', '检查项', '结果', '说明'], rows: checks.map(function (c) {
      return [c.level === 'error' ? '错误' : (c.level === 'warn' ? '告警' : '通过'), c.item, c.ok ? '通过' : '未通过', c.note]; }),
      note: '检查内容：对象有效性 / 属性完整性 / 数据来源关联 / 关系端点 / 关系方向与基数 / 实例化依据 / 指标引用 / 本体约束冲突' });
    var act = m ? '<div class="actions"><span class="btn primary sm" data-mpub="' + m.id + '">发布该模型版本</span>' +
      '<span class="btn ghost sm" data-mrecheck="1">重新执行模型校验</span><span class="ev-note">当前模型 ' + m.id + ' ' + m.ver + ' · ' + m.status + '</span></div>' : '';
    return opts + stat + t + act;
  }
  function releasePane() {
    var pubs = DS.auditLog().filter(function (a) { return a.action.indexOf('发布业务模型') >= 0; });
    return U.table({ head: ['模型编码', '模型名称', '业务主题', '版本', '状态', '校验结果', '引用对象', '引用关系', '引用指标', '是否已发布'],
      rows: DS.models().map(function (m) { var s = DS.modelSummary(m.id);
        return [m.id, m.name, m.theme, m.ver, m.status, (s.pass ? '通过' : (s.err + ' 项错误')), m.objs.length, m.rels.length, m.metrics.length,
          (DS.models().length && (DS.auditLog().some(function (a) { return a.target.indexOf(m.id) >= 0 && a.action.indexOf('发布业务模型') >= 0; }) || m.status === '已发布')) ? '已发布' : '未发布']; }),
      note: '模型发布只代表模型定义可用；图谱必须在数据集与模型都已发布后单独构建与发布' }) +
      U.block({ title: '模型发布记录', body: pubs.length ? U.table({ head: ['时间', '操作人', '对象', '变更前', '变更后', '规则版本'], cls: 'compact',
        rows: pubs.map(function (a) { return [a.at, a.who, a.target, a.before, a.after, a.ruleVer]; }) })
        : '<div class="tip">尚无模型发布记录（演示数据中如实为空）。</div>' });
  }
  /* v0.24：业务对象来源声明面板（原样保留规则下的显式声明） */
  function declDrawer(obj) {
    var R = DS.reg, b = DS.bindingOf(obj), list = R.objects().filter(function (o) { return o.kind === '结构化数据' && R.fields(o.id).length; });
    var cur = b.srcObj || '';
    var rows = list.map(function (o) {
      return ['<input type="radio" name="declsrc" value="' + U.esc(o.id) + '"' + (o.id === cur ? ' checked' : '') + '>',
        o.id, U.esc(o.name), (o.sysName || '') + ' · ' + (o.location || ''), R.fields(o.id).length];
    });
    U.drawer({ title: U.esc('声明业务对象来源 · ' + obj + (b.name ? ('（' + b.name + '）') : '')), tag: U.tag(b.declared ? '已声明' : '未声明', b.declared ? 'ok' : 'bad'),
      body: '<div class="tip">' + U.esc(R.ruleNote()) + '</div>' +
        U.table({ head: ['选', '源数据对象', '名称', '来源', '字段数'], rows: rows, raw: true, cls: 'compact',
          note: '同名对象会在列表中出现多条（来自不同来源）—— 这是刻意的：原样保留，由你显式选择用哪一条' }) +
        '<div class="od-filt"><span class="od-lb">声明备注</span><input id="decl-note" value="' + U.esc(b.note || '') + '" style="width:360px" placeholder="例如：本企业物料以该来源为准"></div>' +
        '<div class="actions"><span class="btn primary sm" id="decl-save">保存声明</span>' +
        '<span class="btn ghost sm" id="decl-clear">取消声明（不实例化）</span>' +
        '<span class="ev-note">未声明的业务对象会在图谱构建依赖检查中被阻断，不会隐式挑选来源</span></div>' });
  }
  document.addEventListener('click', function (e) {
    var d = U.$('#drawerBody'), el = e.target.closest ? e.target.closest('[data-decl],#decl-save,#decl-clear') : null;
    if (!el || !d || !d.contains(el)) return;
    if (el.dataset.decl) { declDrawer(el.dataset.decl); return; }
    var title = (U.$('#drawerTitle') || {}).textContent || '';
    var obj = title.replace('声明业务对象来源 · ', '').replace(/（.*$/, '').trim();
    if (el.id === 'decl-save') {
      var sel = U.$('input[name="declsrc"]:checked', d);
      if (!sel) { U.toast('请先选择一个源数据对象'); return; }
      var r = DS.reg.declareSource(obj, sel.value, { note: (U.$('#decl-note', d) || {}).value });
      U.toast(r.err ? r.err : ('已声明 ' + obj + ' 的来源：' + sel.value));
    } else {
      var r2 = DS.reg.declareSource(obj, '', {});
      U.toast(r2.err ? r2.err : ('已取消 ' + obj + ' 的来源声明（该对象不再参与实例化）'));
    }
    U.closeDrawer(); U.paintView();
  });
  function patchView(id, additions, afterHook) {
    var def = U.viewDef(id);
    if (!def || def.__v18) return;
    var base = (def.tabs || []).slice();
    var ids = {};
    base.forEach(function (t) { ids[t.id] = 1; });
    additions.forEach(function (a) { if (!ids[a.id]) base.push(a); });
    def.tabs = base;
    function mkBar(cur) {
      return '<div class="tabs">' + base.map(function (t) {
        return '<span class="tab' + (t.id === cur ? ' active' : '') + '" data-tab="' + t.id + '">' + U.esc(t.label) + '</span>';
      }).join('') + '</div>';
    }
    var oldRender = def.render, oldAfter = def.after;
    def.render = function (p, tab) {
      if (afterHook && afterHook.render && afterHook.render[tab]) return mkBar(tab) + '<div style="margin-top:14px">' + afterHook.render[tab](p, tab) + '</div>';
      var html = oldRender.apply(null, arguments);
      /* 旧页面在自己的 render 内用旧页签数组生成页签条，这里替换为合并后的完整页签条 */
      return String(html).replace(/<div class="tabs">[\s\S]*?<\/div>/, mkBar(tab));
    };
    def.after = function (host, p, tab) {
      if (afterHook && afterHook.after && afterHook.after[tab]) return afterHook.after[tab](host, p, tab);
      if (oldAfter) return oldAfter.apply(null, arguments);
    };
    def.__v18 = true;
  }
  function bindDrawer(obj) {
    var b = DS.bindingOf(obj);
    if (!b.declared) {
      U.drawer({ title: U.esc('字段来源关联 · ' + obj), tag: U.tag('未声明来源', 'bad'),
        body: '<div class="tip">该业务对象尚未声明来源。按平台规则「来源不同的相同数据对象原样保留」，系统不会自动挑选来源；'
          + '请点「声明来源」显式指定一个源数据对象后再实例化。</div>' });
      return;
    }
    var d = DS.dataset(b.ds);
    var fset = {}; d.fields.forEach(function (f) { fset[f.code] = f; });
    var rows = b.fields.map(function (x) {
      var f = fset[x.field] || {};
      return [x.attr, f.name || '（字段不存在）', f.type || '—', f.code || x.field, f.sem || '—', f ? '有效' : '无效'];
    });
    U.drawer({ title: U.esc('数据来源关联 · ' + obj), tag: U.tag('对象属性 ← 数据集字段', 'b'),
      body: U.table({ head: ['对象属性', '标准字段名称', '字段类型', '标准字段编码', '字段语义', '关联校验'], rows: rows,
        note: '每个属性引用一个源数据对象字段（当前 ' + b.fields.length + ' 项）；关联有效性参与模型校验' }) +
        '<div class="tbl-cap">' + U.esc('来源源数据对象：' + d.name + '（' + d.code + ' ' + d.ver + '，' + d.rows.length + ' 行）｜SAP 字段到平台字段的映射在「数据接入与整合 → 字段映射」维护') + '</div>' });
  }
  function relDrawer(code) {
    var r = DS.relations().filter(function (x) { return x.code === code; })[0];
    var cons = DS.constraints().filter(function (c) { return c.target === code; });
    var g = DS.currentGraph(), inst = [];
    if (g && g.result) inst = g.result.edges.filter(function (e) { return e.type === code; }).slice(0, 12).map(function (e) {
      return [e.from, '→', e.to, e.ds, e.key, e.extra || '—']; });
    U.drawer({ title: U.esc('对象关系定义 · ' + code), tag: U.tag(r.struct ? '结构对象关系' : '图谱边', 'b'),
      body: U.table({ head: ['项', '内容'], cls: 'compact', rows: [['关系名称', r.name], ['起点对象', r.from], ['终点对象', r.to], ['关系方向', r.dir],
        ['基数', r.card], ['是否必需', r.required ? '是' : '否'], ['是否具有独立业务属性', r.struct ? '是（结构对象）' : '否'],
        ['来源源数据对象', r.ds], ['实例化规则', r.impl], ['定义版本', r.ver]] }) +
        (cons.length ? U.table({ head: ['约束编码', '类型', '表达式', '级别'], rows: cons.map(function (c) { return [c.id, c.type, c.expr, c.level]; }) }) : '') +
        (inst.length ? U.table({ head: ['起点节点', '', '终点节点', '来源数据集', '来源记录', '关系属性'], rows: inst }) : '<div class="tip">当前有效图谱中尚无该关系的实例（需先完成构建）。</div>') });
  }
  patchView('bizobj', [{ id: 'dsbind', label: '字段来源关联（源数据对象）' }, { id: 'reldef', label: '对象关系定义' }], {
    render: { dsbind: dsbindPane, reldef: reldefPane },
    after: {
      dsbind: function (host) {
        U.$$('.tab', host).forEach(function (t) { t.onclick = function () { U.go('bizobj', { tab: t.dataset.tab }); }; });
        U.$$('[data-bind]', host).forEach(function (tr) { tr.onclick = function () { bindDrawer(tr.dataset.bind); }; });
      },
      reldef: function (host) {
        U.$$('.tab', host).forEach(function (t) { t.onclick = function () { U.go('bizobj', { tab: t.dataset.tab }); }; });
        U.$$('[data-rel]', host).forEach(function (tr) { tr.onclick = function () { relDrawer(tr.dataset.rel); }; });
      }
    }
  });
  patchView('bizmodel', [{ id: 'ontology', label: '本体约束' }, { id: 'dscheck', label: '模型校验（数据底座）' }, { id: 'release', label: '模型发布' }], {
    render: { ontology: ontologyPane, dscheck: dscheckPane, release: releasePane },
    after: {
      ontology: function (host) {
        U.$$('.tab', host).forEach(function (t) { t.onclick = function () { U.go('bizmodel', { tab: t.dataset.tab }); }; });
        U.$$('[data-cons]', host).forEach(function (tr) { tr.onclick = function () {
          var c = DS.constraints().filter(function (x) { return x.id === tr.dataset.cons; })[0];
          U.drawer({ title: U.esc('本体约束 · ' + c.id), tag: U.tag(c.type, 'b'), body: U.table({ head: ['项', '内容'], cls: 'compact',
            rows: [['约束类型', c.type], ['作用对象', c.target], ['约束表达式', c.expr], ['级别', c.level], ['版本', c.ver]] }),
            note: '约束变化会影响模型校验与图谱结构校验；不要求用户每次变化都从头执行整个流程' }); }; });
      },
      dscheck: function (host) {
        U.$$('.tab', host).forEach(function (t) { t.onclick = function () { U.go('bizmodel', { tab: t.dataset.tab }); }; });
        var s = U.$('#mv-model', host);
        if (s) s.onchange = function () { U.state.params = { m: s.value }; U.paintView(); };
        U.$$('[data-mrecheck]', host).forEach(function (b) { b.onclick = function () { U.toast('已重新执行模型校验（基于当前已发布数据集与对象状态）'); U.paintView(); }; });
        U.$$('[data-mpub]', host).forEach(function (b) { b.onclick = function () {
          var r = DS.publishModel(b.dataset.mpub);
          U.toast(r.ok ? ('模型已发布 ' + b.dataset.mpub + ' ' + r.ok + (r.warn ? '（' + r.warn + ' 项告警）' : '')) : ('发布失败：' + r.err));
          U.go('bizmodel', { tab: 'release' }); }; });
      },
      release: function (host) { U.$$('.tab', host).forEach(function (t) { t.onclick = function () { U.go('bizmodel', { tab: t.dataset.tab }); }; }); }
    }
  });
})(typeof window !== 'undefined' ? window : global);
