/* 自动化任务管理 · 四菜单交互原型 v1.0 · 任务管理
 * 任务按自身状态管理；待编排仅作来源筛选；卡片显示名称、启停、目标及版本、最近结果、下次计划；
 * 异常摘要点击定位运行管理；新建支持选模板与直接新建；一个任务一个目标；模式自动推导；
 * 任务内维护参数、多触发器、调度、冲突及恢复配置；总开关优先，各触发器独立启停。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const ui = A.ui, esc = A.esc, T = A.task, P = A.tpl, O = A.occ;
  const V = ui.V;

  function draftKey(id) { return 'task:' + id; }
  function getDraft(t) {
    let d = ui.draft(draftKey(t.id));
    if (!d) {
      const ver = T.verOf(t);
      d = {
        id: t.id, name: t.name, desc: t.desc || '', priority: t.priority,
        effectiveFrom: t.effectiveFrom || '', effectiveTo: t.effectiveTo || '',
        exclusions: (t.exclusions || []).slice(),
        params: A.clone(t.params || {}),
        triggers: A.clone(t.triggers || []),
        conflict: A.clone(t.conflict || {}),
        recovery: A.clone(t.recovery || {}),
        target: A.clone(t.target),
        contractParams: A.clone(ver ? ver.params : []),
        reason: ''
      };
      ui.setDraft(draftKey(t.id), d);
    }
    return d;
  }
  function dirty(t, d) {
    const ver = T.verOf(t);
    return A.canon({ n: d.name, p: d.params, tr: d.triggers, c: d.conflict, r: d.recovery, t: d.target, e: [d.effectiveFrom, d.effectiveTo, d.exclusions], pr: d.priority }) !==
      A.canon({ n: t.name, p: t.params, tr: t.triggers, c: t.conflict, r: t.recovery, t: t.target, e: [t.effectiveFrom, t.effectiveTo, t.exclusions], pr: t.priority }) ||
      A.canon(d.contractParams) !== A.canon(ver ? ver.params : []);
  }

  /* ---------------- 列表 ---------------- */
  function renderList(c) {
    const f = V.tasks;
    const all = T.list({});
    const list = T.list(f);
    let h = '<div class="filters">' +
      '<label class="field"><span>搜索</span><input class="input" data-oninput="tasks-q" value="' + esc(f.q) + '" placeholder="任务名 / 目标"></label>' +
      '<label class="field"><span>状态</span><select class="select" data-onchange="tasks-status"><option value="">全部</option>' +
      A.ENUM.taskStatus.map(function (o) { return '<option value="' + o.v + '"' + (f.status === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') +
      '</select></label>' +
      '<label class="field"><span>来源（含待编排筛选）</span><select class="select" data-onchange="tasks-source"><option value="">全部</option>' +
      A.ENUM.taskSource.map(function (o) { return '<option value="' + o.v + '"' + (f.source === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') +
      '</select></label>' +
      '<label class="inline"><input type="checkbox" data-onchange="tasks-abnormal"' + (f.abnormal ? ' checked' : '') + '> 只看有异常</label>' +
      '<span class="grow"></span>' +
      '<button class="btn primary" data-act="task-new">新建任务</button>' +
      '</div>';
    h += '<div class="note info">任务按自身状态管理（草稿/已启用/已暂停/已停用/已关闭）；' + A.term('taskSource', '来源') +
      '中的「编排登记」只是来源筛选，不是运行前置条件。共 ' + all.length + ' 个任务，当前筛选 ' + list.length + ' 个。</div>';
    if (!list.length) {
      h += '<div class="empty" style="margin-top:12px">没有符合条件的任务。可点击「新建任务」从空白创建，或加载演示场景。</div>';
      c.innerHTML = h;
      return;
    }
    h += '<div class="grid" style="margin-top:12px">';
    list.forEach(function (t) {
      const s = T.summary(t);
      const ver = T.verOf(t);
      const tpl = T.tplOf(t);
      h += '<div class="card clickable" data-act="task-open" data-id="' + esc(t.id) + '">' +
        '<div class="row"><h3 style="margin:0">' + esc(t.name) + '</h3>' + ui.taskStatusBadge(t.status) +
        (t.status === 'enabled' ? ui.badge('总开关：开', 'b-green') : ui.badge('总开关：关', 'b-gray')) + '</div>' +
        '<div class="meta" style="margin-top:6px">' +
        '<span>目标：' + esc(t.target ? t.target.name : '—') + '（' + esc(A.label('targetKind', t.target && t.target.kind)) + ' ' + esc(t.target && t.target.version || '') + '）</span>' +
        '<span>模板：' + esc(tpl ? tpl.name : '—') + ' @ ' + esc(t.templateVersion || '—') + (ver ? ' ' + ui.tplStateBadge(ver.state) : '') + '</span>' +
        '<span>模式：' + esc(A.label('runMode', T.runMode(t))) + '</span>' +
        '<span>优先级：' + esc(A.label('priority', t.priority)) + '</span>' +
        '<span>触发器：' + (t.triggers || []).length + ' 个（启用 ' + (t.triggers || []).filter(function (g) { return g.enabled !== false; }).length + '）</span>' +
        '</div>' +
        '<div class="row" style="margin-top:8px">' +
        '<span class="small">最近结果：' + (s.last ? ui.jobStatusBadge(s.last.status) + ' ' + ui.bizBadge(s.last.bizResult) + ' <span class="muted">' + esc(A.fmt(s.last.actualStartMs, A.DEFAULT_TZ)) + '</span>' : '<span class="muted">暂无</span>') + '</span>' +
        '</div>' +
        '<div class="row" style="margin-top:4px"><span class="small">下次计划：' +
        (s.next ? '<span class="mono">' + esc(A.fmt(s.next.effectiveMs, A.DEFAULT_TZ)) + '</span> <span class="muted">（' + esc(s.next.triggerName) + '）</span>' : '<span class="muted">无</span>') +
        '</span></div>' +
        '<div class="row" style="margin-top:8px">' +
        (s.abnormal ? '<button class="btn small warn" data-act="task-abnormal" data-id="' + esc(t.id) + '">异常 ' + s.abnormal + ' 条 → 运行管理</button>' : '<span class="small muted">无异常</span>') +
        '<button class="btn small" data-act="task-schedule" data-id="' + esc(t.id) + '">查看排期</button>' +
        '<span class="grow"></span>' +
        '<span class="small muted">配置修订 ' + (t.configRev || 0) + '</span>' +
        '</div></div>';
    });
    h += '</div>';
    c.innerHTML = h;
  }

  /* ---------------- 详情 ---------------- */
  function renderDetail(c, t) {
    const d = getDraft(t);
    const tpl = T.tplOf(t);
    const ver = T.verOf(t);
    const reg = A.state.registries;
    const isDirty = dirty(t, d);
    let h = '<div class="row"><button class="btn small" data-act="task-back">← 返回任务列表</button>' +
      ui.taskStatusBadge(t.status) + ui.badge('来源：' + A.label('taskSource', t.source), 'b-gray') +
      ui.badge('运行模式（自动推导）：' + A.label('runMode', T.runMode(t)), 'b-blue') +
      (isDirty ? ui.badge('有未保存修改', 'b-amber') : '') + '<span class="grow"></span>' +
      '<button class="btn small primary" data-act="task-save" data-id="' + esc(t.id) + '">保存</button>' +
      (isDirty ? '<button class="btn small" data-act="task-discard" data-id="' + esc(t.id) + '">放弃未保存修改</button>' : '') +
      '</div>';

    h += '<div class="card" style="margin-top:10px"><h3>基本信息</h3><div class="field-row">' +
      ui.field('任务名称', 'x', { def: d.name }) .replace('data-uk="x"', 'data-onchange="task-field" data-field="name"') +
      ui.field('说明', 'x', { def: d.desc }).replace('data-uk="x"', 'data-onchange="task-field" data-field="desc"') +
      ui.field('优先级（' + A.term('priority') + '）', 'x', { def: d.priority, options: A.ENUM.priority }).replace('data-uk="x"', 'data-onchange="task-field" data-field="priority"') +
      '</div>' +
      '<div class="note" style="margin-top:8px">' + A.term('revision') + '：当前配置修订 ' + (t.configRev || 0) +
      '；只改时间或参数值只升配置修订，不升模板版本；逻辑、目标或参数契约变化才生成模板新版草稿。</div></div>';

    /* 目标与模板 */
    const pool = d.target.kind === 'capability' ? reg.capabilities : d.target.kind === 'flow' ? reg.flows : reg.nativeActions;
    h += '<div class="card" style="margin-top:10px"><h3>执行目标（一个任务一个目标）</h3>' +
      '<div class="field-row">' +
      '<label class="field"><span>目标类型</span><select class="select" data-onchange="task-target-kind" data-id="' + esc(t.id) + '">' +
      A.ENUM.targetKind.map(function (o) { return '<option value="' + o.v + '"' + (d.target.kind === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>目标</span><select class="select" data-onchange="task-target-ref" data-id="' + esc(t.id) + '">' +
      pool.map(function (x) { return '<option value="' + esc(x.id) + '"' + (d.target.refId === x.id ? ' selected' : '') + '>' + esc(x.name) + ' ' + esc(x.version) + '</option>'; }).join('') + '</select></label>' +
      '</div>' +
      '<div class="note warn" style="margin-top:8px">改绑目标属于执行逻辑变更：保存时生成模板新版草稿，原绑定不自动升级，需人工确认采用。多步骤组合、复杂分支与跨动作补偿请到编排（本原型不提供串接下一步）。</div>' +
      '<div class="kv" style="margin-top:8px"><dt>当前绑定模板</dt><dd>' + esc(tpl ? tpl.name : '—') + ' @ ' + esc(t.templateVersion || '—') + ' ' + (ver ? ui.tplStateBadge(ver.state) : '') + '</dd>' +
      '<dt>锁定信息</dt><dd>' + (t.templateBinding && t.templateBinding.lockedAt ? esc(A.fmt(t.templateBinding.lockedAt, A.DEFAULT_TZ)) + '（' + esc(t.templateBinding.reason || '') + '）' : '未锁定（首次启用时冻结）') + '</dd>' +
      '<dt>模板范围</dt><dd>' + (tpl ? ui.badge(A.label('tplScope', tpl.scope), tpl.scope === 'public' ? 'b-green' : 'b-teal') : '—') + '</dd>' +
      '<dt>补跑取数策略</dt><dd>' + (ver && ver.backfillDataPolicy ? A.term('data_policy') + '：' + esc(A.label('dataPolicy', ver.backfillDataPolicy)) : '<span class="badge b-amber">未声明：不得启用自动补跑</span>') + '</dd>' +
      '</div>';
    if (t._pendingTemplateId) {
      h += '<div class="note warn" style="margin-top:8px">存在待采用的专用草稿模板：' + esc(t._pendingTemplateId) +
        ' <button class="btn small" data-act="task-adopt" data-id="' + esc(t.id) + '" data-tpl="' + esc(t._pendingTemplateId) + '">查看并采用新版</button></div>';
    }
    const pend = (tpl ? tpl.versions : []).filter(function (v) { return v.version !== t.templateVersion && v.state !== 'archived'; });
    if (pend.length) {
      h += '<div class="row" style="margin-top:8px"><span class="small muted">可选版本（不自动升级）：</span>' +
        pend.map(function (v) {
          return '<button class="btn small" data-act="task-adopt" data-id="' + esc(t.id) + '" data-tpl="' + esc(tpl.id) + '" data-ver="' + esc(v.version) + '">采用 ' + esc(v.version) + '（' + esc(A.label('tplState', v.state)) + '）</button>';
        }).join('') + '</div>';
    }
    h += '</div>';

    /* 参数契约与参数值 */
    h += '<div class="card" style="margin-top:10px"><h3>参数契约与取值</h3>' +
      '<div class="note">参数<b>契约</b>（键、类型、是否必填）属于模板版本；参数<b>取值</b>属于任务配置。改取值不升模板版，改契约会生成新版草稿。</div>' +
      '<table class="table" style="margin-top:8px"><thead><tr><th>参数键</th><th>类型</th><th>必填</th><th>默认值</th><th>说明</th><th>当前取值（任务）</th><th></th></tr></thead><tbody>';
    (d.contractParams || []).forEach(function (p, i) {
      h += '<tr><td><input class="input" style="width:120px" data-onchange="task-contract" data-idx="' + i + '" data-key="key" value="' + esc(p.key) + '"></td>' +
        '<td><select class="select" data-onchange="task-contract" data-idx="' + i + '" data-key="type">' +
        ['string', 'number', 'object', 'boolean'].map(function (ty) { return '<option value="' + ty + '"' + (p.type === ty ? ' selected' : '') + '>' + ty + '</option>'; }).join('') + '</select></td>' +
        '<td><input type="checkbox" data-onchange="task-contract" data-idx="' + i + '" data-key="required"' + (p.required ? ' checked' : '') + '></td>' +
        '<td><input class="input" style="width:110px" data-onchange="task-contract" data-idx="' + i + '" data-key="default" value="' + esc(p.default === undefined ? '' : p.default) + '"></td>' +
        '<td class="small muted">' + esc(p.desc || '') + '</td>' +
        '<td><input class="input" style="width:140px" data-onchange="task-param" data-key="' + esc(p.key) + '" value="' + esc(d.params[p.key] === undefined ? '' : d.params[p.key]) + '"></td>' +
        '<td><button class="btn small danger" data-act="task-contract-del" data-idx="' + i + '">移除</button></td></tr>';
    });
    h += '</tbody></table>' +
      '<div class="row" style="margin-top:8px"><button class="btn small" data-act="task-contract-add">新增参数键（契约变化）</button>' +
      '<span class="small muted">资源范围参数用于解析互斥范围：' + esc(T.resources(Object.assign({}, t, { params: d.params })).map(function (r) { return r.scope; }).join('、') || '—') + '</span></div></div>';

    /* 触发器 */
    h += '<div class="card" style="margin-top:10px"><div class="row"><h3 style="margin:0">触发器（各触发器独立启停，任务总开关优先）</h3><span class="grow"></span>' +
      '<button class="btn small primary" data-act="trg-add" data-id="' + esc(t.id) + '">新增触发器</button></div>';
    if (!(d.triggers || []).length) {
      h += '<div class="empty" style="margin-top:8px">尚未配置触发器：只能手动运行或被外部调用。</div>';
    } else {
      (d.triggers || []).forEach(function (g) {
        const pv = A.rules.preview(Object.assign({}, t, { status: t.status, params: d.params, exclusions: d.exclusions, effectiveFrom: d.effectiveFrom, effectiveTo: d.effectiveTo }), g, { ignoreStatus: true });
        h += '<div class="card tight" style="margin-top:8px"><div class="row"><b>' + esc(g.name) + '</b>' +
          ui.badge(A.label('triggerType', g.type), 'b-blue') +
          (g.enabled === false ? ui.badge('已停用', 'b-gray') : ui.badge('启用中', 'b-green')) +
          '<span class="small muted">' + esc(A.rules.describe(g)) + '</span><span class="grow"></span>' +
          '<button class="btn small" data-act="trg-toggle" data-id="' + esc(t.id) + '" data-trg="' + esc(g.id) + '">' + (g.enabled === false ? '启用' : '停用') + '</button>' +
          '<button class="btn small" data-act="trg-edit" data-id="' + esc(t.id) + '" data-trg="' + esc(g.id) + '">编辑</button>' +
          '<button class="btn small danger" data-act="trg-del" data-id="' + esc(t.id) + '" data-trg="' + esc(g.id) + '">删除</button></div>' +
          '<div class="small muted" style="margin-top:4px">时区 ' + esc(g.tz) + '；生效期 ' + esc(g.effectiveFrom || '—') + ' ~ ' + esc(g.effectiveTo || '—') +
          '；日历 ' + (g.calendarRef ? esc(A.cal.get(g.calendarRef.calendarId) ? A.cal.get(g.calendarRef.calendarId).name : g.calendarRef.calendarId) + '（' + esc(g.calendarRef.policy === 'fixed' ? '固定 ' + g.calendarRef.fixedVersion : '跟随生效版本') + '）' : '未引用') +
          '；窗口 ' + (g.window ? esc(g.window.start + '–' + g.window.end) : '未配置') +
          '；处置 ' + esc(g.missPolicy === 'delay' ? '顺延（' + A.label('delayTarget', g.delayTarget) + '）' : '跳过') + '</div>';
        h += renderPreview(pv, g);
        h += '</div>';
      });
    }
    h += '</div>';

    /* 冲突与恢复 */
    h += '<div class="card" style="margin-top:10px"><h3>冲突、并发与优先级</h3><div class="field-row">' +
      ui.field('冲突策略', 'x', { def: d.conflict.policy, options: A.ENUM.conflictPolicy }).replace('data-uk="x"', 'data-onchange="task-conflict" data-field="policy"') +
      ui.field('排队上限', 'x', { def: d.conflict.queueLimit, type: 'number' }).replace('data-uk="x"', 'data-onchange="task-conflict" data-field="queueLimit"') +
      ui.field('排队超时（秒）', 'x', { def: d.conflict.queueTimeoutSec, type: 'number' }).replace('data-uk="x"', 'data-onchange="task-conflict" data-field="queueTimeoutSec"') +
      ui.field('最大并发数', 'x', { def: d.conflict.maxParallel, type: 'number' }).replace('data-uk="x"', 'data-onchange="task-conflict" data-field="maxParallel"') +
      '</div><div class="row" style="margin-top:8px">' +
      '<label class="inline"><input type="checkbox" data-onchange="task-conflict" data-field="skippable"' + (d.conflict.skippable ? ' checked' : '') + '> 允许跳过（仅跳过策略适用）</label>' +
      '<label class="inline"><input type="checkbox" data-onchange="task-conflict" data-field="overwritable"' + (d.conflict.overwritable ? ' checked' : '') + '> 允许被保留最新替换</label>' +
      ui.field('业务范围（保留最新判定用，留空按资源范围推导）', 'x', { def: d.conflict.bizScope || '' }).replace('data-uk="x"', 'data-onchange="task-conflict" data-field="bizScope"') +
      '</div>' +
      '<div class="note" style="margin-top:8px">' + A.term('mutex') + '；' + A.term('keep_latest') + '；' + A.term('queue_ready') + '。必需资源：' +
      esc(T.resources(Object.assign({}, t, { params: d.params })).filter(function (r) { return r.required; }).map(function (r) { return r.scope; }).join('、') || '无') + '</div></div>';

    h += '<div class="card" style="margin-top:10px"><h3>恢复与补跑</h3><div class="field-row">' +
      ui.field('补跑策略', 'x', { def: d.recovery.strategy, options: A.ENUM.backfillStrategy }).replace('data-uk="x"', 'data-onchange="task-recovery" data-field="strategy"') +
      ui.field('补跑有效期（天）', 'x', { def: d.recovery.validDays, type: 'number' }).replace('data-uk="x"', 'data-onchange="task-recovery" data-field="validDays"') +
      ui.field('每批最大期数', 'x', { def: d.recovery.maxPerBatch, type: 'number' }).replace('data-uk="x"', 'data-onchange="task-recovery" data-field="maxPerBatch"') +
      ui.field('单期最大尝试次数', 'x', { def: d.recovery.maxAttempts, type: 'number' }).replace('data-uk="x"', 'data-onchange="task-recovery" data-field="maxAttempts"') +
      ui.field('派发限流（每分钟）', 'x', { def: d.recovery.rateLimitPerMin, type: 'number' }).replace('data-uk="x"', 'data-onchange="task-recovery" data-field="rateLimitPerMin"') +
      ui.field('单期失败后', 'x', { def: d.recovery.onFail, options: [{ v: 'continue', label: '继续后续期次' }, { v: 'pause', label: '暂停后续相关期次' }] }).replace('data-uk="x"', 'data-onchange="task-recovery" data-field="onFail"') +
      '</div><div class="note" style="margin-top:8px">' + A.term('backfill') + '；' + A.term('retry') + '；' + A.term('data_policy') +
      '：' + (ver && ver.backfillDataPolicy ? esc(A.label('dataPolicy', ver.backfillDataPolicy)) : '未声明（不得启用自动补跑）') + '。人工暂停恢复默认不补。</div></div>';

    /* 生效期与排除 */
    h += '<div class="card" style="margin-top:10px"><h3>生效期限与任务排除</h3><div class="field-row">' +
      ui.field('生效起日', 'x', { def: d.effectiveFrom, ph: 'YYYY-MM-DD' }).replace('data-uk="x"', 'data-onchange="task-field" data-field="effectiveFrom"') +
      ui.field('生效止日', 'x', { def: d.effectiveTo, ph: 'YYYY-MM-DD' }).replace('data-uk="x"', 'data-onchange="task-field" data-field="effectiveTo"') +
      ui.field('任务排除日期（逗号分隔，不回写平台日历）', 'x', { def: (d.exclusions || []).join(',') }).replace('data-uk="x"', 'data-onchange="task-exclusions"') +
      '</div></div>';

    /* 变更记录 */
    h += '<div class="card" style="margin-top:10px"><h3>变更记录</h3><details class="adv"><summary>配置修订与审计（' + (t.revisions || []).length + ' 条修订）</summary>' +
      '<table class="table"><thead><tr><th>修订</th><th>生效起</th><th>生效止</th><th>原因</th><th>模板版本</th></tr></thead><tbody>' +
      (t.revisions || []).map(function (r) {
        return '<tr><td>' + r.rev + '</td><td class="mono">' + esc(A.fmt(r.fromMs, A.DEFAULT_TZ)) + '</td><td class="mono">' + (r.toMs ? esc(A.fmt(r.toMs, A.DEFAULT_TZ)) : '至今') + '</td><td>' + esc(r.reason || '') + '</td><td>' + esc(r.snapshot.templateVersion || '—') + '</td></tr>';
      }).join('') + '</tbody></table></details></div>';

    /* 操作区 */
    h += '<div class="card" style="margin-top:10px"><h3>启停与生命周期</h3><div class="row">' +
      '<button class="btn" data-act="task-enable" data-id="' + esc(t.id) + '">启用</button>' +
      '<button class="btn" data-act="task-pause" data-id="' + esc(t.id) + '">暂停</button>' +
      '<button class="btn" data-act="task-resume" data-id="' + esc(t.id) + '">恢复</button>' +
      '<button class="btn" data-act="task-disable" data-id="' + esc(t.id) + '">停用</button>' +
      '<button class="btn danger" data-act="task-close" data-id="' + esc(t.id) + '">关闭</button>' +
      '<button class="btn" data-act="task-reopen" data-id="' + esc(t.id) + '">重开</button>' +
      '<span class="grow"></span>' +
      '<button class="btn small" data-act="task-run-now" data-id="' + esc(t.id) + '">立即运行</button>' +
      '<button class="btn small warn" data-act="task-force-run" data-id="' + esc(t.id) + '">强制运行…</button>' +
      '</div><div class="note" style="margin-top:8px">人工变更确认一次并记录原因与前后差异（见审计链）。强制运行是独立入口，只豁免调度层重复触发限制。</div></div>';

    c.innerHTML = h;
  }

  function renderPreview(pv, g) {
    let h = '<details class="adv" style="margin-top:6px"><summary>未来五次实际有效期次预览（不派发作业）</summary>';
    if (!pv.ok) {
      h += '<div class="note err">无法生成预览：' + esc(pv.error) + '</div>';
    } else {
      if (pv.blocked) h += '<div class="note warn">' + esc(pv.blocked) + '</div>';
      (pv.notes || []).forEach(function (n) { h += '<div class="note warn" style="margin-top:4px">' + esc(n) + '</div>'; });
      if (!pv.items.length && !pv.suspended.length) h += '<div class="note">搜索范围内没有可列出的有效期次。</div>';
      pv.items.forEach(function (it, i) {
        h += '<div class="attempt ok"><div class="row"><b>' + (i + 1) + '. ' + esc(A.fmt(it.adjustedPlannedMs, g.tz)) + '</b>' +
          (it.delayed ? ui.badge('顺延', 'b-amber') : '') +
          (it.estimated ? ui.badge('估算', 'b-gray') : '') +
          '<span class="small muted">原始 ' + esc(A.fmt(it.originalPlannedMs, g.tz)) + '</span>' +
          '<span class="small">日历 ' + (it.calendar ? esc(it.calendar.calName + ' ' + it.calendar.version) : '—') + '</span>' +
          '<span class="small mono muted">' + esc(it.phaseKey) + '</span></div>' +
          '<details class="adv" style="margin-top:4px"><summary>命中版本与跳过、顺延依据</summary><div class="chain">' +
          it.chain.map(function (s) {
            const cls = s.s === 'hit' ? 'hit' : s.s === 'skip' ? 'skip' : s.s === 'block' ? 'block' : '';
            return '<div class="step ' + cls + '">' + esc(s.t) + '</div>';
          }).join('') + '</div></details></div>';
      });
      if (pv.suspended.length) {
        h += '<div class="note err" style="margin-top:6px"><b>挂起（不猜测）</b>：' + pv.suspended.length + ' 项</div>';
        pv.suspended.forEach(function (s) {
          h += '<div class="attempt warn"><div class="small">' + esc(s.text) + '</div>' +
            (s.chain ? '<div class="chain">' + s.chain.map(function (x) { return '<div class="step block">' + esc(x.t) + '</div>'; }).join('') + '</div>' : '') + '</div>';
        });
      }
      if (pv.skipped.length) {
        h += '<details class="adv" style="margin-top:6px"><summary>被跳过的候选（' + pv.skipped.length + '）</summary>';
        pv.skipped.slice(0, 30).forEach(function (s) {
          h += '<div class="attempt"><div class="small"><span class="mono">' + esc(A.fmt(s.ms, g.tz)) + '</span> · ' + esc(s.text || s.reason) + '</div></div>';
        });
        h += '</details>';
      }
    }
    h += '</details>';
    return h;
  }

  /* ---------------- 触发器编辑弹窗 ---------------- */
  function trigFields(g) {
    const sp = g.spec || {};
    let h = '<div class="field-row">' +
      ui.field('触发器名称', 'g.name', { def: g.name }) +
      ui.field('类型', 'g.type', { def: g.type, options: A.ENUM.triggerType }) +
      ui.field('时区（不静默使用主机时区）', 'g.tz', { def: g.tz, options: A.TZ_LIST.map(function (z) { return { v: z, label: z }; }) }) +
      '</div><div class="field-row" style="margin-top:8px">';
    if (g.type === 'cron') h += ui.field('Cron（5 段；不支持 ? L W # 与名称写法）', 'g.expr', { def: sp.expr || '' });
    if (g.type === 'daily' || g.type === 'workday') h += ui.field('执行时刻 HH:MM', 'g.at', { def: sp.at || '08:00' });
    if (g.type === 'weekly') {
      h += ui.field('星期（逗号分隔 0-6，0=周日）', 'g.weekdays', { def: (sp.weekdays || []).join(',') }) +
        ui.field('执行时刻 HH:MM', 'g.at', { def: sp.at || '08:00' });
    }
    if (g.type === 'monthly') {
      h += ui.field('月度锚点', 'g.mode', { def: sp.mode, options: A.ENUM.monthlyMode }) +
        ui.field('N（按锚点需要）', 'g.n', { def: sp.n || 1, type: 'number' }) +
        ui.field('前 N 天的单位', 'g.unit', { def: sp.unit || 'workday', options: [{ v: 'workday', label: '工作日' }, { v: 'natural', label: '自然日' }] }) +
        ui.field('执行时刻 HH:MM', 'g.at', { def: sp.at || '08:00' });
    }
    if (g.type === 'interval') {
      h += ui.field('间隔（分钟）', 'g.everyMinutes', { def: sp.everyMinutes || 60, type: 'number' }) +
        ui.field('锚点', 'g.anchorType', { def: (g.anchor && g.anchor.type) || 'created_at', options: A.ENUM.anchorType });
    }
    if (g.type === 'once') h += ui.field('日期时间 YYYY-MM-DD HH:MM', 'g.datetime', { def: sp.datetime || '' });
    if (g.type === 'event') h += ui.field('事件名', 'g.eventName', { def: sp.eventName || '' });
    if (g.type === 'condition') h += ui.field('条件表达式（复用事件或查询能力）', 'g.expr', { def: sp.expr || '' });
    if (g.type === 'api') h += ui.field('接口标识（需认证、限流与幂等）', 'g.endpointHint', { def: sp.endpointHint || '' });
    h += '</div>';
    h += '<div class="field-row" style="margin-top:8px">' +
      ui.field('生效起日', 'g.effectiveFrom', { def: g.effectiveFrom || '', ph: 'YYYY-MM-DD' }) +
      ui.field('生效止日', 'g.effectiveTo', { def: g.effectiveTo || '', ph: 'YYYY-MM-DD' }) +
      ui.field('执行窗口起 HH:MM（留空不裁剪）', 'g.winStart', { def: g.window ? g.window.start : '' }) +
      ui.field('执行窗口止 HH:MM', 'g.winEnd', { def: g.window ? g.window.end : '' }) +
      '</div>';
    h += '<div class="field-row" style="margin-top:8px">' +
      ui.field('引用日历（平台维护，任务只引用）', 'g.calendarId', {
        def: g.calendarRef ? g.calendarRef.calendarId : '',
        options: [{ v: '', label: '不引用' }].concat(A.cal.list().map(function (c) { return { v: c.id, label: c.name }; }))
      }) +
      ui.field('日历版本策略', 'g.calPolicy', { def: g.calendarRef ? g.calendarRef.policy : 'follow', options: [{ v: 'follow', label: '跟随目标日期生效版本' }, { v: 'fixed', label: '固定版本' }] }) +
      ui.field('固定版本号', 'g.fixedVersion', { def: g.calendarRef ? g.calendarRef.fixedVersion || '' : '' }) +
      ui.field('任务排除日期（逗号分隔）', 'g.exclusions', { def: (g.exclusions || []).join(',') }) +
      '</div>';
    h += '<div class="field-row" style="margin-top:8px">' +
      ui.field('日历/窗口不符处置', 'g.missPolicy', { def: g.missPolicy, options: [{ v: 'skip', label: '跳过（记录原因）' }, { v: 'delay', label: '顺延' }] }) +
      ui.field('顺延目标', 'g.delayTarget', { def: g.delayTarget, options: A.ENUM.delayTarget }) +
      ui.field('冲突策略', 'g.conflictPolicy', { def: g.conflictPolicy, options: A.ENUM.conflictPolicy }) +
      ui.field('最大并发数', 'g.maxParallel', { def: g.maxParallel || 1, type: 'number' }) +
      '</div>';
    h += '<div class="row" style="margin-top:8px"><label class="inline"><input type="checkbox" data-uk="g.requireWorkday"' + (g.requireWorkday ? ' checked' : '') + '> 需要工作日依据（缺日历则挂起，不猜测）</label>' +
      '<label class="inline"><input type="checkbox" data-uk="g.enabled"' + (g.enabled !== false ? ' checked' : '') + '> 启用该触发器</label></div>';
    return h;
  }
  function readTrig(v, base) {
    const g = A.clone(base);
    g.name = v['g.name'];
    g.type = v['g.type'];
    g.tz = v['g.tz'];
    g.spec = {};
    if (g.type === 'cron') g.spec.expr = v['g.expr'];
    if (['daily', 'workday'].indexOf(g.type) >= 0) g.spec.at = v['g.at'];
    if (g.type === 'weekly') {
      g.spec.weekdays = String(v['g.weekdays'] || '').split(',').map(function (x) { return Number(x.trim()); }).filter(function (x) { return !isNaN(x); });
      g.spec.at = v['g.at'];
    }
    if (g.type === 'monthly') { g.spec.mode = v['g.mode']; g.spec.n = Number(v['g.n'] || 1); g.spec.unit = v['g.unit']; g.spec.at = v['g.at']; }
    if (g.type === 'interval') { g.spec.everyMinutes = Number(v['g.everyMinutes'] || 60); g.anchor = { type: v['g.anchorType'], at: null }; }
    if (g.type === 'once') g.spec.datetime = v['g.datetime'];
    if (g.type === 'event') g.spec.eventName = v['g.eventName'];
    if (g.type === 'condition') g.spec.expr = v['g.expr'];
    if (g.type === 'api') g.spec.endpointHint = v['g.endpointHint'];
    g.effectiveFrom = v['g.effectiveFrom'] || '';
    g.effectiveTo = v['g.effectiveTo'] || '';
    g.window = (v['g.winStart'] && v['g.winEnd']) ? { start: v['g.winStart'], end: v['g.winEnd'] } : null;
    g.calendarRef = v['g.calendarId'] ? { calendarId: v['g.calendarId'], policy: v['g.calPolicy'] || 'follow', fixedVersion: v['g.fixedVersion'] || '' } : null;
    g.exclusions = String(v['g.exclusions'] || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    g.missPolicy = v['g.missPolicy'];
    g.delayTarget = v['g.delayTarget'];
    g.conflictPolicy = v['g.conflictPolicy'];
    g.maxParallel = Number(v['g.maxParallel'] || 1);
    g.requireWorkday = !!v['g.requireWorkday'];
    g.enabled = !!v['g.enabled'];
    return g;
  }

  /* ---------------- 新建任务 ---------------- */
  function openNew() {
    ui.openModal({
      title: '新建任务',
      wide: true,
      html: '<div class="note">新建支持<b>选模板</b>与<b>直接新建</b>。直接新建先选执行目标（已登记能力 / 已发布流程 / 自动化原生动作），系统先查重，再按需生成专用模板草稿。运行模式按入口与目标自动推导，不重复询问场景。</div>' +
        '<div class="row" style="margin-top:10px">' +
        '<button class="btn primary" data-act="new-direct">直接新建（选目标）</button>' +
        '<button class="btn" data-act="new-from-tpl">从模板创建</button>' +
        '<button class="btn" data-act="new-multi">多步骤组合？</button></div>' +
        '<div id="new-body" style="margin-top:12px"></div>',
      hideOk: true, cancelText: '关闭'
    });
  }
  function newDirectBody() {
    const reg = A.state.registries;
    let h = '<div class="field-row">' +
      ui.field('任务名称', 'n.name', { def: '' }) +
      ui.field('目标类型', 'n.kind', { def: 'capability', options: A.ENUM.targetKind }) +
      '</div><div id="new-target" style="margin-top:8px"></div>' +
      '<div id="new-dedupe" style="margin-top:8px"></div>' +
      '<div id="new-params" style="margin-top:8px"></div>' +
      '<div class="row" style="margin-top:10px"><button class="btn primary" data-act="new-direct-create">创建任务草稿</button></div>';
    document.getElementById('new-body').innerHTML = h;
    renderTargetPicker('capability');
    const sel = document.querySelector('[data-uk="n.kind"]');
    if (sel) sel.addEventListener('change', function () { renderTargetPicker(sel.value); });
  }
  function renderTargetPicker(kind) {
    const reg = A.state.registries;
    const pool = kind === 'capability' ? reg.capabilities : kind === 'flow' ? reg.flows : reg.nativeActions;
    const box = document.getElementById('new-target');
    box.innerHTML = '<label class="field"><span>目标（' + esc(A.label('targetKind', kind)) + '）</span><select class="select" data-uk="n.refId">' +
      pool.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.name) + ' ' + esc(x.version) + '（' + (x.effect === 'write' ? '写入' : '只读') + '）</option>'; }).join('') +
      '</select></label><div class="small muted" style="margin-top:4px">' + esc(pool[0] ? pool[0].desc : '') + '</div>';
    const sel = box.querySelector('[data-uk="n.refId"]');
    sel.addEventListener('change', function () { renderDedupe(kind, sel.value); });
    renderDedupe(kind, sel.value);
  }
  function renderDedupe(kind, refId) {
    const box = document.getElementById('new-dedupe');
    const hits = P.dedupe({ kind: kind, refId: refId }, {});
    let h = '';
    if (!hits.length) h = '<div class="note ok">查重：未发现覆盖同一目标的模板，将按需生成<b>专用模板草稿</b>（默认草稿、仅本任务可用）。</div>';
    else {
      h = '<div class="note warn"><b>查重命中 ' + hits.length + ' 条</b>（不自动合并、不自动改绑）</div>';
      hits.forEach(function (x) {
        h += '<div class="card tight" style="margin-top:6px"><div class="row"><b>' + esc(x.tpl.name) + '</b>' +
          ui.badge(A.label('tplScope', x.tpl.scope), x.tpl.scope === 'public' ? 'b-green' : 'b-teal') + '<span class="small">' + esc(x.text) + '</span><span class="grow"></span>' +
          (x.kind === 'public'
            ? '<button class="btn small primary" data-act="new-use-tpl" data-tpl="' + esc(x.tpl.id) + '">复用该公共模板</button>'
            : '<button class="btn small" data-act="tpl-open" data-id="' + esc(x.tpl.id) + '">查看并申请开放复用</button>') +
          '</div></div>';
      });
    }
    box.innerHTML = h;
    // 参数输入
    const src = (kind === 'capability' ? A.state.registries.capabilities : kind === 'flow' ? A.state.registries.flows : A.state.registries.nativeActions)
      .find(function (x) { return x.id === refId; });
    const contract = P.defaultContract({ kind: kind, refId: refId });
    let ph = '<div class="note">参数（契约随专用草稿保存；取值属于任务配置）</div><div class="field-row" style="margin-top:6px">';
    contract.forEach(function (p) {
      ph += ui.field(p.key + (p.required ? '（必填）' : ''), 'n.p.' + p.key, { def: '', ph: p.desc });
    });
    ph += '</div>';
    document.getElementById('new-params').innerHTML = ph;
    void src;
  }
  function newFromTplBody() {
    const pub = P.list({ scope: 'public' });
    let h = '<div class="note">公共模板可直接引用；专用模板不可跨任务直接引用（需先开放复用）。</div>';
    if (!pub.length) h += '<div class="empty" style="margin-top:8px">当前没有公共模板：请改用「直接新建」，或先在模板管理中开放复用。</div>';
    pub.forEach(function (t) {
      const ver = P.currentVersionObj(t);
      h += '<div class="card tight" style="margin-top:8px"><div class="row"><b>' + esc(t.name) + '</b>' + ui.badge(A.label('tplUsage', t.usage), 'b-blue') +
        ui.tplStateBadge(ver ? ver.state : '') + '<span class="small muted">' + esc(t.desc || '') + '</span><span class="grow"></span>' +
        '<button class="btn small primary" data-act="new-use-tpl" data-tpl="' + esc(t.id) + '" data-ver="' + esc(ver ? ver.version : '') + '">用此模板创建</button></div>' +
        '<div class="small muted">版本：' + (t.versions || []).map(function (v) { return esc(v.version + '（' + A.label('tplState', v.state) + '）'); }).join('、') + '</div></div>';
    });
    document.getElementById('new-body').innerHTML = h;
  }

  /* ---------------- 视图注册 ---------------- */
  A.views.tasks = function (c) {
    const t = V.taskId ? T.get(V.taskId) : null;
    if (t) renderDetail(c, t);
    else { V.taskId = null; renderList(c); }
  };

  /* ---------------- 动作 ---------------- */
  A.actions['tasks-q'] = function (d, el) { V.tasks.q = el.value; ui.saveView(); ui.rerender(); };
  A.actions['tasks-status'] = function (d, el) { V.tasks.status = el.value; ui.saveView(); ui.rerender(); };
  A.actions['tasks-source'] = function (d, el) { V.tasks.source = el.value; ui.saveView(); ui.rerender(); };
  A.actions['tasks-abnormal'] = function (d, el) { V.tasks.abnormal = el.checked; ui.saveView(); ui.rerender(); };

  A.actions['task-open'] = function (d) { V.taskId = d.id; ui.saveView(); ui.render({ top: true }); };
  A.actions['task-back'] = function () { V.taskId = null; ui.saveView(); ui.render({}); };
  A.actions['task-abnormal'] = function (d) {
    ui.pushCtx('任务管理 · ' + (T.get(d.id) ? T.get(d.id).name : ''));
    ui.go('runs', { keep: true, taskId: null, filter: { taskId: d.id, pending: false, status: '', kind: '', source: '', q: '' } });
  };
  A.actions['task-schedule'] = function (d) {
    ui.pushCtx('任务管理 · ' + (T.get(d.id) ? T.get(d.id).name : ''));
    ui.go('schedule', { keep: true, filter: { taskId: d.id, state: '' } });
  };
  A.actions['task-new'] = function () { openNew(); };
  A.actions['new-direct'] = function () { newDirectBody(); };
  A.actions['new-from-tpl'] = function () { newFromTplBody(); };
  A.actions['new-multi'] = function () {
    document.getElementById('new-body').innerHTML =
      '<div class="note warn"><b>一个任务只绑定一个执行目标。</b>多步骤组合、复杂分支、跨动作的重试与补偿交由编排处理。' +
      '本原型不提供串接下一步的操作，也不虚构编排入口：编排页面未接入，此处仅作提示。</div>';
  };
  A.actions['new-direct-create'] = function () {
    const v = ui.readForm(ui.modalRoot());
    const kind = v['n.kind'], refId = v['n.refId'];
    if (!v['n.name']) { ui.toast('任务名称必填', 'err'); return; }
    const params = {};
    Object.keys(v).forEach(function (k) { if (k.indexOf('n.p.') === 0) params[k.slice(4)] = v[k]; });
    const res = T.createDirect({ name: v['n.name'], target: { kind: kind, refId: refId }, params: params });
    if (!ui.ok(res, '已创建任务草稿与专用模板草稿')) return;
    ui.M = null; ui.renderOverlay();
    V.taskId = res.task.id;
    ui.saveView();
    ui.render({ top: true });
  };
  A.actions['new-use-tpl'] = function (d) {
    const tpl = P.get(d.tpl);
    if (!tpl) { ui.toast('模板不存在', 'err'); return; }
    const res = T.createFromTemplate(tpl.id, d.ver || tpl.currentVersion, { name: tpl.name + ' 任务' });
    if (!ui.ok(res, '已从模板创建任务草稿')) return;
    ui.M = null; ui.renderOverlay();
    V.taskId = res.task.id;
    ui.saveView();
    ui.render({ top: true });
  };

  function withDraft(id, fn) {
    const t = T.get(id);
    if (!t) { ui.toast('任务不存在', 'err'); return; }
    fn(getDraft(t), t);
    ui.saveView();
  }
  A.actions['task-field'] = function (d, el) { withDraft(d.id || V.taskId, function (dr) { dr[d.field] = el.type === 'checkbox' ? el.checked : el.value; }); };
  A.actions['task-exclusions'] = function (d, el) {
    withDraft(V.taskId, function (dr) {
      dr.exclusions = String(el.value || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    });
  };
  A.actions['task-param'] = function (d, el) { withDraft(V.taskId, function (dr) { dr.params[d.key] = el.value; }); ui.rerender(); };
  A.actions['task-contract'] = function (d, el) {
    withDraft(V.taskId, function (dr) {
      const p = dr.contractParams[Number(d.idx)];
      if (!p) return;
      if (d.key === 'required') p.required = el.checked;
      else p[d.key] = el.value;
    });
  };
  A.actions['task-contract-add'] = function () {
    withDraft(V.taskId, function (dr) {
      dr.contractParams.push({ key: 'param' + (dr.contractParams.length + 1), type: 'string', required: false, default: '', fixed: false, desc: '新增参数（契约变化）' });
    });
    ui.rerender();
  };
  A.actions['task-contract-del'] = function (d) {
    withDraft(V.taskId, function (dr) { dr.contractParams.splice(Number(d.idx), 1); });
    ui.rerender();
  };
  A.actions['task-target-kind'] = function (d, el) {
    withDraft(d.id, function (dr) {
      const reg = A.state.registries;
      const pool = el.value === 'capability' ? reg.capabilities : el.value === 'flow' ? reg.flows : reg.nativeActions;
      dr.target = { kind: el.value, refId: pool[0].id, name: pool[0].name, version: pool[0].version };
    });
    ui.rerender();
  };
  A.actions['task-target-ref'] = function (d, el) {
    withDraft(d.id, function (dr) {
      const reg = A.state.registries;
      const pool = dr.target.kind === 'capability' ? reg.capabilities : dr.target.kind === 'flow' ? reg.flows : reg.nativeActions;
      const src = pool.find(function (x) { return x.id === el.value; });
      if (src) dr.target = { kind: dr.target.kind, refId: src.id, name: src.name, version: src.version };
    });
    ui.rerender();
  };
  A.actions['task-conflict'] = function (d, el) {
    withDraft(V.taskId, function (dr) {
      dr.conflict[d.field] = el.type === 'checkbox' ? el.checked : (el.type === 'number' ? Number(el.value) : el.value);
    });
  };
  A.actions['task-recovery'] = function (d, el) {
    withDraft(V.taskId, function (dr) {
      dr.recovery[d.field] = el.type === 'number' ? Number(el.value) : el.value;
    });
  };

  A.actions['task-save'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    const dr = getDraft(t);
    ui.openModal({
      title: '保存任务配置（人工变更确认一次）',
      html: '<div class="note">保存会记录操作人、原因与前后差异。' +
        (A.canon(dr.contractParams) !== A.canon(T.verOf(t) ? T.verOf(t).params : []) || A.canon(dr.target) !== A.canon(t.target)
          ? '<br><b>检测到目标或参数契约变化</b>：将生成模板新版草稿，原绑定不自动升级。' : '<br>只改时间或参数值：仅记录任务配置修订，不升模板版本。') + '</div>' +
        ui.field('变更原因（留痕）', 'save.reason', { def: dr.reason || '', type: 'textarea', ph: '例如：调整触发时间；补充参数契约' }),
      okText: '确认保存',
      onOk: function (v) {
        const res = T.update(t.id, {
          name: dr.name, desc: dr.desc, priority: dr.priority,
          effectiveFrom: dr.effectiveFrom, effectiveTo: dr.effectiveTo, exclusions: dr.exclusions,
          params: dr.params, triggers: dr.triggers, conflict: dr.conflict, recovery: dr.recovery,
          target: dr.target, contractParams: dr.contractParams
        }, v['save.reason'] || '人工保存');
        if (!res.ok) { ui.toast(res.reason || '保存失败', 'err'); return false; }
        ui.clearDraft(draftKey(t.id));
        ui.toast('已保存：配置修订 ' + res.rev + (res.tplNote ? '；' + res.tplNote : ''), 'ok');
        ui.rerender();
      }
    });
  };
  A.actions['task-discard'] = function (d) { ui.clearDraft(draftKey(d.id)); ui.rerender(); ui.toast('已放弃未保存修改'); };

  function reasonModal(title, note, fn) {
    ui.openModal({
      title: title,
      html: '<div class="note">' + note + '</div>' + ui.field('原因（留痕）', 'r.reason', { def: '', type: 'textarea' }),
      okText: '确认',
      onOk: function (v) { fn(v['r.reason'] || ''); }
    });
  }
  A.actions['task-enable'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    reasonModal('启用任务', '首次启用将校验并<b>冻结专用执行版本</b>（不自动公开）；同一任务再次启用不会自动追随最新模板版本。', function (reason) {
      const r = T.enable(t.id, reason);
      if (!r.ok) {
        ui.toast(r.reason + (r.errors ? '：' + r.errors.join('；') : ''), 'err');
        return;
      }
      ui.toast('已启用' + (r.froze ? '，专用版本已冻结锁定' : ''), 'ok');
      (r.warns || []).forEach(function (w) { ui.toast(w); });
      ui.rerender();
    });
  };
  A.actions['task-pause'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    reasonModal('人工暂停', '暂停只阻止新启动，不终止在途作业；手动触发不绕过暂停。恢复默认不补跑。', function (reason) {
      ui.ok(T.pause(t.id, reason), '已暂停');
      ui.rerender();
    });
  };
  A.actions['task-resume'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    if (t.status !== 'paused') { ui.toast('只有已暂停任务可恢复', 'err'); return; }
    openResume(t);
  };
  function openResume(t) {
    const plan = A.backfill.plan(t.id, {});
    const s = plan.ok ? plan.summary : { missed: 0, can: 0, cannot: 0 };
    ui.openModal({
      title: '恢复任务（默认只恢复以后调度，不补跑）',
      wide: true,
      html: '<div class="note">暂停期间错过 <b>' + s.missed + '</b> 个期次：可补 <b>' + s.can + '</b>，不可补 <b>' + s.cannot + '</b>。' +
        '人工确认不等于强制运行；补跑按第八轮核对版本、日历与数据依据。</div>' +
        (plan.ok && plan.phases.length ? '<table class="table" style="margin-top:8px"><thead><tr><th>期次</th><th>原计划</th><th>状态</th><th>可补</th><th>原因</th></tr></thead><tbody>' +
          plan.phases.map(function (p) {
            return '<tr><td class="mono small">' + esc(p.phaseKey) + '</td><td class="mono">' + esc(A.fmt(p.originalPlannedMs, A.DEFAULT_TZ)) + '</td><td>' + esc(A.label('occState', p.kind === 'missed' ? 'missed' : p.kind)) + '</td><td>' +
              (p.can ? ui.badge('可补', 'b-green') : ui.badge('不可补', 'b-red')) + '</td><td class="small">' + esc(p.can ? p.dataBasis || '' : p.blockReasons.join('；')) + '</td></tr>';
          }).join('') + '</tbody></table>' : '') +
        ui.field('恢复原因（留痕）', 'r.reason', { def: '', type: 'textarea' }) +
        ui.field('补跑策略（默认不补跑）', 'r.strategy', { def: 'skip_all', options: [{ v: 'skip_all', label: '不补跑（默认）' }].concat(A.ENUM.backfillStrategy.filter(function (x) { return x.v !== 'skip_all'; })) }),
      okText: '确认恢复',
      onOk: function (v) {
        const r = T.resume(t.id, v['r.reason'] || '');
        if (!ui.ok(r, '已恢复以后调度')) return false;
        if (v['r.strategy'] && v['r.strategy'] !== 'skip_all') {
          const ex = A.backfill.execute(t.id, { strategy: v['r.strategy'], reason: v['r.reason'] || '恢复后补跑', confirmed: true });
          if (ex.ok) {
            const okN = ex.results.filter(function (x) { return x.outcome === 'success' || x.outcome === 'queued'; }).length;
            ui.toast('补跑策略 ' + A.label('backfillStrategy', v['r.strategy']) + '：已派发 ' + okN + ' 期', 'ok');
          } else ui.toast(ex.reason || '补跑未执行', 'err');
        }
        ui.rerender();
      }
    });
  }
  A.actions['task-disable'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    reasonModal('停用任务', '停用后所有触发器均不得发起新执行；重新启用不会覆盖各触发器自己的开关。', function (reason) {
      ui.ok(T.disable(t.id, reason), '已停用');
      ui.rerender();
    });
  };
  A.actions['task-close'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    reasonModal('关闭任务', '关闭后不再调度，历史与证据保留；可重开。', function (reason) {
      ui.ok(T.close(t.id, reason), '已关闭');
      ui.rerender();
    });
  };
  A.actions['task-reopen'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    reasonModal('重开任务', '重开后回到「已停用」状态，需重新启用。', function (reason) {
      ui.ok(T.reopen(t.id, reason), '已重开');
      ui.rerender();
    });
  };
  A.actions['task-adopt'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    const tpl = P.get(d.tpl);
    if (!tpl) { ui.toast('模板不存在', 'err'); return; }
    const versions = tpl.versions.filter(function (v) { return v.state !== 'archived'; });
    ui.openModal({
      title: '采用模板版本（人工确认，原在途任务不受影响）',
      html: '<div class="note warn">采用新版不会改写历史作业快照；原绑定保持不变直到确认。</div>' +
        ui.field('选择版本', 'adopt.ver', { def: d.ver || tpl.currentVersion, options: versions.map(function (v) { return { v: v.version, label: v.version + '（' + A.label('tplState', v.state) + '）' }; }) }) +
        ui.field('原因（留痕）', 'adopt.reason', { def: '', type: 'textarea' }),
      okText: '确认采用',
      onOk: function (v) {
        const r = T.adoptTemplateVersion(t.id, tpl.id, v['adopt.ver'], v['adopt.reason'] || '人工确认采用新版');
        if (!ui.ok(r, '已采用 ' + v['adopt.ver'])) return false;
        ui.clearDraft(draftKey(t.id));
        ui.rerender();
      }
    });
  };
  A.actions['task-run-now'] = function (d) {
    const r = A.run.runNow(d.id, { reason: '任务详情手动运行' });
    if (r.ok) {
      ui.toast(r.duplicate ? '重复请求：返回已有记录（' + A.label('jobStatus', r.run.status) + '）' : (r.queued ? '已受理并进入排队' : '已派发：' + A.label('jobStatus', r.run.status) + ' / ' + A.label('bizResult', r.run.bizResult)), 'ok');
      ui.rerender();
    } else ui.toast(r.reason, 'err');
  };
  A.actions['task-force-run'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    ui.openModal({
      title: '强制运行（独立入口 · 风险提示）',
      html: '<div class="note err"><b>强制运行只豁免调度层的重复触发限制</b>：仍须串行，仍遵守业务防重、资源互斥、任务停用与平台强制停机约束；原写入结果未知时先核实。操作留痕并关联原操作。</div>' +
        ui.field('原因（必填，留痕）', 'f.reason', { def: '', type: 'textarea' }) +
        ui.field('关联原操作号（可选）', 'f.related', { def: '' }),
      okText: '确认强制运行',
      onOk: function (v) {
        const r = A.run.forceRun(t.id, { reason: v['f.reason'], relatedOperationId: v['f.related'] });
        if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
        ui.toast('强制运行已派发：' + A.label('jobStatus', r.run.status) + ' / ' + A.label('bizResult', r.run.bizResult), 'ok');
        ui.rerender();
      }
    });
  };

  /* 触发器动作 */
  A.actions['trg-add'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    const g = A.rules.defaultTrigger('daily', A.DEFAULT_TZ);
    g.name = '新触发器';
    ui.openModal({
      title: '新增触发器', wide: true,
      html: '<div id="trg-form">' + trigFields(g) + '</div>',
      okText: '添加到草稿',
      onOk: function () {
        const v = ui.readForm(ui.modalRoot());
        const ng = readTrig(v, g);
        const chk = A.rules.validate(ng);
        if (!chk.ok) { ui.toast(chk.errors.join('；'), 'err'); return false; }
        withDraft(t.id, function (dr) { dr.triggers.push(ng); });
        ui.rerender();
      }
    });
  };
  A.actions['trg-edit'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    const dr = getDraft(t);
    const g = dr.triggers.find(function (x) { return x.id === d.trg; });
    if (!g) return;
    ui.openModal({
      title: '编辑触发器：' + g.name, wide: true,
      html: '<div id="trg-form">' + trigFields(g) + '</div>',
      okText: '保存到草稿',
      onOk: function () {
        const v = ui.readForm(ui.modalRoot());
        const ng = readTrig(v, g);
        const chk = A.rules.validate(ng);
        if (!chk.ok) { ui.toast(chk.errors.join('；'), 'err'); return false; }
        const i = dr.triggers.findIndex(function (x) { return x.id === g.id; });
        dr.triggers[i] = ng;
        ui.setDraft(draftKey(t.id), dr);
        ui.rerender();
      }
    });
  };
  A.actions['trg-del'] = function (d) {
    withDraft(d.id, function (dr) { dr.triggers = dr.triggers.filter(function (x) { return x.id !== d.trg; }); });
    ui.rerender();
  };
  A.actions['trg-toggle'] = function (d) {
    const t = T.get(d.id);
    if (!t) return;
    const dr = getDraft(t);
    const g = dr.triggers.find(function (x) { return x.id === d.trg; });
    if (!g) return;
    const next = g.enabled === false;
    ui.confirm({
      title: (next ? '启用' : '停用') + '触发器',
      html: '<div class="note">触发器独立启停；任务总开关优先：任务停用时所有触发器均不发起新执行。仅变更触发器只记录任务配置修订，不生成模板新版。</div>' +
        ui.field('原因（留痕）', 'r.reason', { def: '' }),
      okText: '确认',
      onOk: function (v) {
        // 已保存任务直接落库；未保存草稿只改草稿
        const saved = (t.triggers || []).some(function (x) { return x.id === d.trg; });
        if (saved && !dirty(t, dr)) {
          const r = T.setTriggerEnabled(t.id, d.trg, next, v['r.reason'] || '触发器启停');
          if (!ui.ok(r, '已' + (next ? '启用' : '停用') + '触发器')) return false;
          ui.clearDraft(draftKey(t.id));
        } else {
          g.enabled = next;
          ui.setDraft(draftKey(t.id), dr);
          ui.toast('已在草稿中' + (next ? '启用' : '停用') + '，保存后生效', 'ok');
        }
        ui.rerender();
      }
    });
  };
})();
