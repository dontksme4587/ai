/* 自动化任务管理 · 四菜单交互原型 v1.0 · 模板管理
 * 独立卡片目录，默认公共模板，专用可筛选；统一模板体系按用途区分；
 * 专用模板不可直接跨任务引用；可独立测试、从模板创建任务、查看版本与引用影响；
 * 禁止直接正式运行模板或删除有引用版本。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const ui = A.ui, esc = A.esc, T = A.task, P = A.tpl;
  const V = ui.V;

  function renderList(c) {
    const f = V.templates;
    const all = A.state.templates || [];
    const list = P.list(f);
    let h = '<div class="filters">' +
      '<label class="field"><span>搜索</span><input class="input" data-oninput="tpl-q" value="' + esc(f.q) + '" placeholder="模板名 / 目标"></label>' +
      '<label class="field"><span>范围</span><select class="select" data-onchange="tpl-scope">' +
      '<option value="public"' + (f.scope === 'public' ? ' selected' : '') + '>公共（默认）</option>' +
      '<option value="private"' + (f.scope === 'private' ? ' selected' : '') + '>专用</option>' +
      '<option value=""' + (f.scope === '' ? ' selected' : '') + '>全部</option></select></label>' +
      '<label class="field"><span>用途</span><select class="select" data-onchange="tpl-usage"><option value="">全部</option>' +
      A.ENUM.tplUsage.map(function (o) { return '<option value="' + o.v + '"' + (f.usage === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') +
      '</select></label>' +
      '<label class="field"><span>当前版本状态</span><select class="select" data-onchange="tpl-state"><option value="">全部</option>' +
      A.ENUM.tplState.map(function (o) { return '<option value="' + o.v + '"' + (f.state === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') +
      '</select></label>' +
      '<span class="grow"></span>' +
      '<span class="small muted">共 ' + all.length + ' 个模板，当前筛选 ' + list.length + ' 个</span></div>';
    h += '<div class="note info">统一自动化模板体系，按<b>用途</b>与<b>引用关系</b>区分，不为编排或能力中心另建模板库。' +
      '默认只看公共模板；专用模板默认不在公共候选中展示。模板可提供调度默认值，实际调度归任务。模板版本允许并存。</div>';
    if (!list.length) {
      c.innerHTML = h + '<div class="empty" style="margin-top:12px">没有符合条件的模板。专用模板需切换「范围」筛选查看。</div>';
      return;
    }
    h += '<div class="grid" style="margin-top:12px">';
    list.forEach(function (t) {
      const cur = P.currentVersionObj(t);
      const refs = P.refs(t.id);
      h += '<div class="card clickable" data-act="tpl-open" data-id="' + esc(t.id) + '">' +
        '<div class="row"><h3 style="margin:0">' + esc(t.name) + '</h3>' +
        ui.badge(A.label('tplScope', t.scope), t.scope === 'public' ? 'b-green' : 'b-teal') +
        ui.badge(A.label('tplUsage', t.usage), 'b-blue') +
        (cur ? ui.tplStateBadge(cur.state) : '') + '</div>' +
        '<div class="meta" style="margin-top:6px">' +
        '<span>目标：' + esc(t.targetName) + '（' + esc(A.label('targetKind', t.targetKind)) + ' ' + esc(t.targetVersion) + '）</span>' +
        '<span>版本：' + (t.versions || []).map(function (v) { return esc(v.version); }).join(' / ') + '</span>' +
        '<span>当前：' + esc(t.currentVersion) + '</span>' +
        '<span>引用：' + refs.length + '</span>' +
        '<span>' + A.term('data_policy') + '：' + (cur && cur.backfillDataPolicy ? esc(A.label('dataPolicy', cur.backfillDataPolicy)) : '未声明') + '</span>' +
        '</div>' +
        '<div class="small muted" style="margin-top:6px">' + esc(t.desc || '') + '</div>' +
        '<div class="row" style="margin-top:8px">' +
        '<button class="btn small" data-act="tpl-test" data-id="' + esc(t.id) + '">独立测试（模拟）</button>' +
        (t.scope === 'public' ? '<button class="btn small primary" data-act="tpl-new-task" data-id="' + esc(t.id) + '">从模板创建任务</button>' : '') +
        '<span class="grow"></span><span class="small muted">' + (t.derivedFrom ? '派生自 ' + esc(t.derivedFrom) : '') + '</span>' +
        '</div></div>';
    });
    h += '</div>';
    c.innerHTML = h;
  }

  function renderDetail(c, t) {
    const cur = P.currentVersionObj(t);
    const refs = P.refs(t.id);
    let h = '<div class="row"><button class="btn small" data-act="tpl-back">← 返回模板列表</button>' +
      ui.badge(A.label('tplScope', t.scope), t.scope === 'public' ? 'b-green' : 'b-teal') +
      ui.badge(A.label('tplUsage', t.usage), 'b-blue') + '<span class="grow"></span>' +
      '<button class="btn small" data-act="tpl-test" data-id="' + esc(t.id) + '">独立测试（模拟）</button>' +
      (t.scope === 'public' ? '<button class="btn small primary" data-act="tpl-new-task" data-id="' + esc(t.id) + '">从模板创建任务</button>' : '') +
      '</div>';
    h += '<div class="card" style="margin-top:10px"><h3>' + esc(t.name) + '</h3><div class="small muted">' + esc(t.desc || '') + '</div>' +
      '<div class="kv" style="margin-top:8px">' +
      '<dt>目标</dt><dd>' + esc(t.targetName) + '（' + esc(A.label('targetKind', t.targetKind)) + ' ' + esc(t.targetVersion) + '）</dd>' +
      '<dt>副作用</dt><dd>' + (t.effect === 'write' ? ui.badge('写入', 'b-amber') : ui.badge('只读', 'b-green')) + ' · ' + A.term('idempotent') + '：' + (t.idempotent ? '是' : '否（须防重与核对，禁止自动重试）') + '</dd>' +
      '<dt>所属任务</dt><dd>' + (t.ownerTaskId ? esc((T.get(t.ownerTaskId) || {}).name || t.ownerTaskId) : '—') + '</dd>' +
      '<dt>派生来源</dt><dd>' + esc(t.derivedFrom || '—') + '</dd>' +
      '</div>' +
      '<div class="note warn" style="margin-top:8px">模板不是正式运行主体：<b>禁止直接正式运行模板</b>；独立测试只在模拟模式下进行，不写业务。</div></div>';

    h += '<div class="card" style="margin-top:10px"><h3>版本与引用影响</h3>' +
      '<table class="table"><thead><tr><th>版本</th><th>状态</th><th>参数契约</th><th>取数策略</th><th>引用</th><th>操作</th></tr></thead><tbody>';
    (t.versions || []).forEach(function (v) {
      const vr = P.refs(t.id, v.version);
      h += '<tr><td><b>' + esc(v.version) + '</b>' + (v.version === t.currentVersion ? ' ' + ui.badge('当前', 'b-blue') : '') + '</td>' +
        '<td>' + ui.tplStateBadge(v.state) + '</td>' +
        '<td class="small">' + (v.params || []).map(function (p) { return esc(p.key + (p.required ? '*' : '') + (p.fixed ? '（固定）' : '')); }).join('、') + '</td>' +
        '<td class="small">' + esc(v.backfillDataPolicy ? A.label('dataPolicy', v.backfillDataPolicy) : '未声明') + '</td>' +
        '<td class="small">' + vr.length + ' 处' + (vr.length ? '：' + esc(vr.map(function (x) { return x.name; }).join('、')) : '') + '</td>' +
        '<td>' + (v.version !== t.currentVersion && v.state !== 'archived' ? '<button class="btn small" data-act="tpl-set-current" data-id="' + esc(t.id) + '" data-ver="' + esc(v.version) + '">设为当前版本</button>' : '') + '</td></tr>';
    });
    h += '</tbody></table>' +
      '<div class="note" style="margin-top:8px">版本并存：已有任务保持原绑定，不自动升级。删除前展示引用影响；<b>有引用不得物理删除</b>，归档须保留版本与引用依据。</div>' +
      '<div class="row" style="margin-top:8px">' +
      '<button class="btn small danger" data-act="tpl-delete" data-id="' + esc(t.id) + '">删除模板</button>' +
      '<button class="btn small" data-act="tpl-archive" data-id="' + esc(t.id) + '">归档当前版本</button>' +
      '</div></div>';

    if (t.scope === 'private') {
      const chk = P.generalityCheck(t);
      h += '<div class="card" style="margin-top:10px"><h3>开放复用（专用 → 公共）</h3>' +
        '<div class="note">开放复用前做' + A.term('generality') + '；通过后正式发布。专用模板在开放前不可被其他任务或编排直接引用。</div>';
      if (chk.issues.length) {
        h += '<div class="note err" style="margin-top:8px"><b>阻断项</b><ul style="margin:4px 0 0 18px;padding:0">' +
          chk.issues.map(function (i) { return '<li>' + esc(i.text) + '</li>'; }).join('') + '</ul></div>';
      } else h += '<div class="note ok" style="margin-top:8px">通用化检查通过。</div>';
      if (chk.warns.length) {
        h += '<div class="note warn" style="margin-top:6px"><b>提示</b><ul style="margin:4px 0 0 18px;padding:0">' +
          chk.warns.map(function (i) { return '<li>' + esc(i.text) + '</li>'; }).join('') + '</ul></div>';
      }
      h += '<div class="row" style="margin-top:8px">' +
        '<button class="btn small" data-act="tpl-unfix" data-id="' + esc(t.id) + '">去掉固定默认值（通用化）</button>' +
        '<button class="btn small" data-act="tpl-set-policy" data-id="' + esc(t.id) + '">声明补跑取数策略</button>' +
        '<span class="grow"></span>' +
        '<button class="btn small primary" data-act="tpl-publish" data-id="' + esc(t.id) + '"' + (chk.ok ? '' : ' disabled') + '>正式发布为公共模板</button>' +
        '</div></div>';
    }

    h += '<div class="card" style="margin-top:10px"><h3>独立测试记录（模拟模式）</h3>';
    const tests = (A.state.tplTests || []).filter(function (x) { return x.tplId === t.id; });
    if (!tests.length) h += '<div class="empty">暂无测试记录。</div>';
    else h += '<table class="table"><thead><tr><th>时间</th><th>版本</th><th>模式</th><th>结果</th><th>参数</th></tr></thead><tbody>' +
      tests.slice(0, 10).map(function (x) {
        return '<tr><td class="mono">' + esc(A.fmt(x.atMs, A.DEFAULT_TZ)) + '</td><td>' + esc(x.version) + '</td><td>' + esc(x.mode) + '（不写业务）</td><td>' + ui.badge(x.result === 'passed' ? '通过' : x.result, 'b-green') + '</td><td class="small">' + esc(x.params) + '</td></tr>';
      }).join('') + '</tbody></table>';
    h += '</div>';

    h += '<div class="card" style="margin-top:10px"><h3>引用影响</h3>';
    if (!refs.length) h += '<div class="empty">当前没有任务或编排引用该模板。</div>';
    else h += '<table class="table"><thead><tr><th>类型</th><th>名称</th><th>版本</th><th>状态</th></tr></thead><tbody>' +
      refs.map(function (r) {
        return '<tr><td>' + esc(r.type === 'task' ? '任务' : '编排节点') + '</td><td>' + esc(r.name) + '</td><td>' + esc(r.version) + '</td><td>' + esc(r.status ? A.label('taskStatus', r.status) : '—') + '</td></tr>';
      }).join('') + '</tbody></table>';
    h += '</div>';
    c.innerHTML = h;
    void cur;
  }

  A.views.templates = function (c) {
    const t = V.tplId ? P.get(V.tplId) : null;
    if (t) renderDetail(c, t);
    else { V.tplId = null; renderList(c); }
  };

  A.actions['tpl-q'] = function (d, el) { V.templates.q = el.value; ui.saveView(); ui.rerender(); };
  A.actions['tpl-scope'] = function (d, el) { V.templates.scope = el.value; ui.saveView(); ui.rerender(); };
  A.actions['tpl-usage'] = function (d, el) { V.templates.usage = el.value; ui.saveView(); ui.rerender(); };
  A.actions['tpl-state'] = function (d, el) { V.templates.state = el.value; ui.saveView(); ui.rerender(); };
  A.actions['tpl-open'] = function (d) { V.tplId = d.id; ui.saveView(); ui.render({ top: true }); };
  A.actions['tpl-back'] = function () { V.tplId = null; ui.saveView(); ui.render({}); };

  A.actions['tpl-test'] = function (d) {
    const r = P.test(d.id);
    if (ui.ok(r, '模板独立测试完成（模拟模式，不写业务）')) ui.rerender();
  };
  A.actions['tpl-new-task'] = function (d) {
    const tpl = P.get(d.id);
    if (!tpl) return;
    const r = T.createFromTemplate(tpl.id, tpl.currentVersion, { name: tpl.name + ' 任务' });
    if (!ui.ok(r, '已从模板创建任务草稿')) return;
    ui.pushCtx('模板管理 · ' + tpl.name);
    V.tplId = null;
    ui.go('tasks', { keep: true, taskId: r.task.id });
  };
  A.actions['tpl-set-current'] = function (d) {
    const tpl = P.get(d.id);
    if (!tpl) return;
    ui.confirm({
      title: '设为当前版本',
      html: '<div class="note warn">只改变模板的「当前版本」指针；<b>已有任务保持原绑定，不自动升级</b>。历史作业按启动时的版本快照追溯。</div>' +
        ui.field('原因（留痕）', 'r.reason', { def: '' }),
      okText: '确认',
      onOk: function (v) {
        const before = tpl.currentVersion;
        tpl.currentVersion = d.ver;
        A.audit('template_set_current', 'template', tpl.id, d.ver, { reason: v['r.reason'] || '', before: { currentVersion: before }, after: { currentVersion: d.ver } });
        A.persist();
        ui.toast('当前版本已改为 ' + d.ver, 'ok');
        ui.rerender();
      }
    });
  };
  A.actions['tpl-archive'] = function (d) {
    const tpl = P.get(d.id);
    if (!tpl) return;
    const refs = P.refs(tpl.id, tpl.currentVersion);
    ui.confirm({
      title: '归档当前版本',
      html: '<div class="note warn">归档保留版本与引用依据。当前版本被 ' + refs.length + ' 处引用：归档后这些绑定仍保留原版本快照，但该版本不能再用于新建。</div>' +
        ui.field('原因（留痕）', 'r.reason', { def: '' }),
      okText: '确认归档',
      onOk: function (v) {
        const r = P.archive(tpl.id, v['r.reason'] || '');
        if (!ui.ok(r, '已归档')) return false;
        ui.rerender();
      }
    });
  };
  A.actions['tpl-delete'] = function (d) {
    const tpl = P.get(d.id);
    if (!tpl) return;
    const refs = P.refs(tpl.id);
    ui.confirm({
      title: '删除模板',
      html: refs.length
        ? '<div class="note err"><b>有引用不得物理删除</b>：当前被 ' + refs.length + ' 处引用（' + esc(refs.map(function (x) { return x.name; }).join('、')) + '）。请改用归档。</div>'
        : '<div class="note warn">当前没有引用，可删除。删除只影响本隔离副本。</div>',
      okText: refs.length ? '知道了' : '确认删除',
      hideOk: false,
      onOk: function () {
        if (refs.length) return true;
        const r = P.remove(tpl.id);
        if (!ui.ok(r, '已删除')) return false;
        V.tplId = null; ui.saveView(); ui.render({});
      }
    });
  };
  A.actions['tpl-unfix'] = function (d) {
    const tpl = P.get(d.id);
    if (!tpl) return;
    const ver = P.currentVersionObj(tpl);
    let n = 0;
    (ver.params || []).forEach(function (p) { if (p.fixed) { p.fixed = false; p.default = ''; n++; } });
    ver.contractDigest = A.hash(A.canon(ver.params));
    A.audit('template_generality_fix', 'template', tpl.id, ver.version, { after: { unfixed: n } });
    A.persist();
    ui.toast('已去掉 ' + n + ' 个固定默认值', 'ok');
    ui.rerender();
  };
  A.actions['tpl-set-policy'] = function (d) {
    const tpl = P.get(d.id);
    if (!tpl) return;
    ui.openModal({
      title: '声明补跑取数策略（模板必填）',
      html: '<div class="note">缺少策略不得启用自动补跑；历史存量未声明时先提示补齐，禁止系统猜测。</div>' +
        ui.field('取数时点', 'p.policy', { def: P.currentVersionObj(tpl).backfillDataPolicy || 'period_snapshot', options: A.ENUM.dataPolicy }),
      okText: '保存',
      onOk: function (v) {
        const ver = P.currentVersionObj(tpl);
        ver.backfillDataPolicy = v['p.policy'];
        A.audit('template_set_data_policy', 'template', tpl.id, ver.version, { after: { backfillDataPolicy: v['p.policy'] } });
        A.persist();
        ui.toast('已声明取数策略', 'ok');
        ui.rerender();
      }
    });
  };
  A.actions['tpl-publish'] = function (d) {
    const tpl = P.get(d.id);
    if (!tpl) return;
    const chk = P.generalityCheck(tpl);
    if (!chk.ok) { ui.toast('通用化检查未通过', 'err'); return; }
    ui.confirm({
      title: '正式发布为公共模板',
      html: '<div class="note warn">发布后该模板进入公共候选，可被其他任务与编排引用；原任务的绑定版本不变。发布不带出原任务私有参数值。</div>' +
        ui.field('原因（留痕）', 'r.reason', { def: '' }),
      okText: '确认发布',
      onOk: function (v) {
        const r = P.publish(tpl.id, v['r.reason'] || '');
        if (!ui.ok(r, '已发布为公共模板')) return false;
        (r.warns || []).forEach(function (w) { ui.toast(w.text || w); });
        ui.rerender();
      }
    });
  };
})();
