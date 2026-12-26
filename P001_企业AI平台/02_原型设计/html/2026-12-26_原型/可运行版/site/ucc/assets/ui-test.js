/* 统一能力中心 · 三菜单交互原型 v1.1 · 测试（详情内独立常驻操作）
 * 总进度＝已结束项数÷计划总项数；等待确认、执行中、仍在核实不计入；慢项只显示实际耗时，不推算百分比。
 * 写入默认模拟；沙箱实测仅限标记为沙箱的实例且须人工确认；生产实例与不可逆操作禁止执行。
 */
(function () {
  'use strict';
  const U = window.UCCP;
  const ui = U.ui;
  const esc = U.esc;
  const T = (U.testUI = {});
  let timer = null;

  function currentTask() {
    const id = ui.V.testTaskId;
    return id ? U.by(U.state.tests, id) : null;
  }
  function ensureTimer() { if (!timer) timer = setInterval(tick, 400); }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  function tick() {
    const task = currentTask();
    if (!task) { stopTimer(); renderPill(); return; }
    if (task.status === 'running' || task.status === 'waiting_confirm') U.tickTest(task.id);
    renderPill();
    if (ui.M && ui.M.kind === 'test') renderProgressBody(task);
    if (task.status === 'done' || task.status === 'cancelled') { /* 保留弹窗与后台入口，供查看结论 */ }
  }

  function renderPill() {
    let el = document.getElementById('testpill');
    const task = currentTask();
    if (!task || (ui.M && (ui.M.kind === 'test' || ui.M.kind === 'testdata'))) { if (el) el.innerHTML = ''; return; }
    if (!el) { el = document.createElement('div'); el.id = 'testpill'; document.body.appendChild(el); }
    const cap = U.cap(task.capabilityId);
    const p = U.testProgress(task);
    const label = task.status === 'done' ? '测试已完成' : (task.status === 'cancelled' ? '测试已取消' : '测试后台运行');
    el.innerHTML = '<div class="test-pill"><span class="badge ' + (task.status === 'done' ? 'b-green' : (task.status === 'cancelled' ? 'b-gray' : 'b-blue')) + '" data-act="test-reopen" style="cursor:pointer">' + label + '</span>' +
      '<span data-act="test-reopen" style="cursor:pointer">' + esc(cap ? cap.name : '') + ' ' + esc(task.version) + '</span>' +
      '<span class="progress" data-act="test-reopen" style="cursor:pointer"><i style="width:' + p.percent + '%"></i></span>' +
      '<span data-act="test-reopen" style="cursor:pointer">' + p.ended + '/' + p.total + '（' + p.percent + '%）</span>' +
      (p.waiting ? '<span class="badge b-amber" data-act="test-reopen" style="cursor:pointer">等待确认 ' + p.waiting + '</span>' : '') +
      (p.unknown ? '<span class="badge b-amber" data-act="test-reopen" style="cursor:pointer">待核实 ' + p.unknown + '</span>' : '') +
      '<button class="btn small" data-act="test-pill-close">移除入口</button></div>';
  }

  /* ---------- 计划 ---------- */
  T.openPlan = function (capId, version) {
    const cap = U.cap(capId);
    if (!cap) { ui.toast('能力不存在', 'err'); return; }
    const v = U.ver(cap, version || cap.currentVersion) || U.currentVer(cap);
    const std = cap.standardId ? U.std(cap.standardId) : null;
    const deps = cap.deployments || [];
    if (!deps.length) { ui.toast('该能力没有实例绑定，无法测试', 'err'); return; }
    const fields = std ? U.ruleFields(std.id) : [];
    let h = '<div class="stack">';
    h += '<div class="note">测试是详情中随时可发起的独立操作；测试结束不会自动发布。写入默认模拟，真实写入默认关闭；模拟与真实分别标明。</div>';
    h += ui.field('测试版本', 'testplan.version', { options: (cap.versions || []).map((x) => ({ v: x.version, label: x.version + ' · ' + U.label('versionStates', x.state) })), def: v ? v.version : '' });
    h += ui.field('测试模式', 'testplan.mode', { options: [
      { v: 'simulated', label: '模拟（默认）：不派发任何真实动作' },
      { v: 'sandbox', label: '沙箱实测：仅标记为沙箱的实例可在人工确认后执行写入' },
      { v: 'production_reverify', label: '生产复验：仅只读项，写入项不执行' },
      { v: 'isolated_reverify', label: '隔离复验夹具（原型内，非生产复验）：仅用于演示正向发布流程，须显式标注并确认' }
    ], def: 'simulated' });
    h += '<div class="note warn">模拟与沙箱演练保留，但不得作为生产复验证据；发布只接受生产复验或「显式标注的隔离复验夹具」。选择隔离复验夹具时必须填写标注并勾选确认，否则该记录不可用于发布。</div>' +
      '<div class="row">' + ui.field('证据标注（隔离复验夹具必填）', 'testplan.evidenceLabel', { def: '隔离复验夹具（原型内，非生产复验）' }) +
      ui.field('确认标注', 'testplan.fixtureAck', { type: 'checkbox', text: '我确认这是原型内隔离复验夹具，不是生产复验' }) + '</div>';
    h += '<div><span class="small muted">实例（按实例独立执行，局部异常不阻断其他实例）</span><div class="stack" style="margin-top:4px">' +
      deps.map(function (d) {
        const st = U.deploymentState(cap, d);
        const inst = st.instance;
        return '<div class="row tight">' + ui.field('', 'testplan.dep_' + d.id, { type: 'checkbox', text: (inst ? inst.name : '（缺失实例）') + ' · ' + U.label('envs', inst ? inst.env : '') + ' · 认证：' + (st.auth ? st.auth.name : '（无）'), def: true }) + ui.healthBadge(st.state) + '</div>';
      }).join('') + '</div></div>';
    h += '<div><span class="small muted">检查项</span><div class="row tight" style="margin-top:4px">' +
      U.ENUM.checks.map((c) => ui.field('', 'testplan.chk_' + c.v, { type: 'checkbox', text: c.label, def: true })).join('') + '</div></div>';
    if (std && fields.length) {
      h += '<div class="note">路由预览为本地计算，不发起业务调用。输入参数：</div><div class="row">' +
        fields.map((f) => ui.field(f.field, 'testplan.route_' + f.field, { def: f.values[0] || '' })).join('') + '</div>';
    }
    if (cap.effect !== 'read') {
      h += '<div class="note warn">写入能力：确认前展示目标、动作、数量、测试数据与清理方式；等待确认不计入完成，取消记为已取消且不派发任何动作。</div>' +
        '<div class="row">' + ui.field('数量', 'testplan.writeQty', { type: 'number', def: '1' }) +
        ui.field('证据有效期（小时）', 'testplan.validityHours', { type: 'number', def: '168' }) + '</div>' +
        ui.field('测试数据', 'testplan.testData', { def: '演练测试数据（隔离沙箱）' }) +
        ui.field('清理方式', 'testplan.cleanup', { def: '按操作号回查并清理测试数据' });
    } else {
      h += ui.field('证据有效期（小时）', 'testplan.validityHours', { type: 'number', def: '168' });
    }
    h += '</div>';
    ui.openModal({
      title: '测试能力 · ' + cap.name, wide: true, html: h, okText: '开始测试',
      onOk: function (vals) { return start(vals, cap); }
    });
  };

  function start(vals, cap) {
    const depIds = Object.keys(vals).filter((k) => k.indexOf('dep_') === 0 && vals[k]).map((k) => k.slice(4));
    const checks = Object.keys(vals).filter((k) => k.indexOf('chk_') === 0 && vals[k]).map((k) => k.slice(4));
    const routeParams = {};
    Object.keys(vals).filter((k) => k.indexOf('route_') === 0).forEach((k) => { routeParams[k.slice(6)] = vals[k]; });
    if (!depIds.length) { ui.toast('请至少选择一个实例', 'err'); return false; }
    if (!checks.length) { ui.toast('请至少选择一个检查项', 'err'); return false; }
    const r = U.planTest({
      capabilityId: cap.id, version: vals.version, mode: vals.mode, depIds: depIds, checks: checks, routeParams: routeParams,
      writeQty: Number(vals.writeQty) || 1, testData: vals.testData, cleanup: vals.cleanup, validityHours: Number(vals.validityHours) || 168,
      evidenceLabel: vals.evidenceLabel || null, fixtureAck: !!vals.fixtureAck
    });
    if (!r.ok) { ui.toast(r.reason, 'err'); return false; }
    r.task.validityHours = Number(vals.validityHours) || 168;
    ui.V.testTaskId = r.task.id;
    ui.saveView();
    ui.clearUnsaved('testplan');
    T.openProgress(r.task.id);
    ensureTimer();
    return true;
  }

  /* ---------- 进度 ---------- */
  T.openProgress = function (taskId) {
    const task = U.by(U.state.tests, taskId);
    if (!task) { ui.toast('测试任务不存在', 'err'); return; }
    ui.V.testTaskId = taskId;
    ui.saveView();
    const cap = U.cap(task.capabilityId);
    ui.openModal({
      kind: 'test', title: '测试进度 · ' + (cap ? cap.name : '') + ' ' + task.version, wide: true, hideOk: true,
      cancelText: '关闭（转后台）', html: progressHtml(task),
      extraFooter: (task.status === 'running' || task.status === 'waiting_confirm')
        ? '<button class="btn danger" data-act="test-cancel-all" data-task="' + task.id + '">取消整轮</button>' : '',
      onCancel: function () { renderPill(); }
    });
    ensureTimer();
  };
  function renderProgressBody(task) {
    const root = document.getElementById('modal-root');
    if (!root) return;
    const body = root.querySelector('.body');
    if (!body) return;
    const top = body.scrollTop;
    body.innerHTML = progressHtml(task);
    body.scrollTop = top;
    const footer = root.querySelector('footer');
    if (footer) {
      const hasCancel = footer.querySelector('[data-act="test-cancel-all"]');
      const need = task.status === 'running' || task.status === 'waiting_confirm';
      if (need && !hasCancel) {
        const b = document.createElement('button');
        b.className = 'btn danger';
        b.setAttribute('data-act', 'test-cancel-all');
        b.setAttribute('data-task', task.id);
        b.textContent = '取消整轮';
        footer.insertBefore(b, footer.firstChild);
      } else if (!need && hasCancel) { hasCancel.remove(); }
    }
  }
  function progressHtml(task) {
    const cap = U.cap(task.capabilityId);
    const p = U.testProgress(task);
    const running = task.items.filter((i) => i.status === 'running');
    const waiting = task.items.filter((i) => i.status === 'waiting_confirm');
    let h = '';
    h += '<div class="card tight"><div class="row"><b>总进度</b>' +
      '<span class="badge b-blue">' + p.ended + '/' + p.total + ' 项已结束 · ' + p.percent + '%</span>' +
      (task.status === 'cancelled' ? '<span class="badge b-gray">已取消（停止时进度 ' + p.percent + '%，不强推 100%）</span>' : '') +
      (p.waiting ? '<span class="badge b-amber">等待确认 ' + p.waiting + '</span>' : '') +
      (p.unknown ? '<span class="badge b-amber">待核实 ' + p.unknown + '</span>' : '') +
      '<span class="badge b-gray">模式：' + esc({ simulated: '模拟', sandbox: '沙箱实测', production_reverify: '生产复验', isolated_reverify: '隔离复验夹具（原型内，非生产复验）' }[task.mode] || task.mode) + '</span>' +
      (task.evidenceLabel ? '<span class="badge b-amber">标注：' + esc(task.evidenceLabel) + '</span>' : '') +
      (task.mode === 'isolated_reverify' ? '<span class="badge ' + (task.fixtureAck ? 'b-green' : 'b-red') + '">' + (task.fixtureAck ? '已确认标注' : '未确认标注（不可用于发布）') + '</span>' : '') + '</div>' +
      '<div class="progress" style="margin:8px 0"><i style="width:' + p.percent + '%"></i></div>' +
      '<div class="row small muted"><span>通过 ' + p.by.passed + '</span><span>失败 ' + p.by.failed + '</span><span>明确跳过 ' + p.by.skipped + '</span><span>已取消 ' + p.by.cancelled + '</span><span>执行中 ' + p.running + '</span><span>待执行 ' + p.pending + '</span></div>' +
      '<div class="small" style="margin-top:6px">当前动作：' + (running.length ? running.map((i) => esc(i.target)).join('、') : (waiting.length ? '等待人工确认' : (task.status === 'done' ? '全部结束' : (task.status === 'cancelled' ? '已取消' : '—')))) + '</div>' +
      '<div class="small muted" style="margin-top:4px">总进度＝已结束项数÷计划总项数；执行中、等待确认与仍在核实的项不计入；慢项只显示实际耗时。</div></div>';
    if (waiting.length) {
      h += '<div class="note warn" style="margin-top:10px"><b>等待人工确认</b>（不计入完成）：' +
        waiting.map((i) => esc(i.target) + ' · 动作 ' + esc(i.confirm.action) + ' · 数量 ' + esc(i.confirm.qty)).join('；') +
        '<br>测试数据：' + esc(waiting[0].confirm.testData) + '；清理方式：' + esc(waiting[0].confirm.cleanup) +
        '<br>关闭弹窗仅转为后台运行，可随时重开；取消不派发任何动作；已派发的写入不能仅凭界面取消判定业务动作已撤销。</div>';
    }
    const groups = {};
    task.items.forEach(function (i) { (groups[i.instanceId] = groups[i.instanceId] || []).push(i); });
    Object.keys(groups).forEach(function (instId) {
      const inst = U.inst(instId);
      h += '<div class="section-title">' + esc(inst ? inst.name : '（缺失实例）') + ' · ' + esc(inst ? U.label('envs', inst.env) : '') + '</div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th style="width:86px">检查项</th><th style="width:104px">状态</th><th style="width:74px">耗时</th><th>原因</th><th style="width:190px">操作</th></tr></thead><tbody>';
      groups[instId].forEach(function (i) {
        let ops = '';
        const base = 'data-task="' + task.id + '" data-item="' + i.id + '"';
        if (i.status === 'waiting_confirm') {
          ops = '<button class="btn small" data-act="test-view-data" ' + base + '>查看测试数据</button> ' +
            '<button class="btn small" data-act="test-item-cancel" ' + base + '>取消</button> ' +
            '<button class="btn small primary" data-act="test-item-confirm" ' + base + '>确认执行</button>';
        } else if (i.status === 'unknown') {
          ops = '<button class="btn small" data-act="test-item-verify" ' + base + '>核实原操作</button>';
        } else if (i.status === 'failed' && i.retryable) {
          ops = '<button class="btn small" data-act="test-item-retry" ' + base + '>重试该项</button>';
        }
        h += '<tr><td>' + esc(U.label('checks', i.check)) + (i.simulated ? ' <span class="badge b-gray">模拟</span>' : '') + ((i.notApplicable || i.na) ? ' <span class="badge b-gray">不适用</span>' : '') + '</td>' +
          '<td>' + ui.itemBadge(i.status) + (i.status === 'running' ? ' <span class="spin"></span>' : '') + '</td>' +
          '<td>' + esc(ui.fmtDur(i.durationMs)) + '</td>' +
          '<td class="small">' + esc(i.reason || i.note || '') + (i.operationId ? '<br><span class="mono muted">操作号 ' + esc(i.operationId) + '</span>' : '') + (i.receiptId ? ' <span class="mono muted">回执 ' + esc(i.receiptId) + '</span>' : '') + '</td>' +
          '<td>' + ops + '</td></tr>';
      });
      h += '</tbody></table></div>';
    });
    if (task.conclusion) {
      const c = task.conclusion;
      const adm = { suggest_admit: '建议准入（仍须人工确认或来源校验）', not_suggest: '不建议准入', pending_verify: '待核实 / 未形成准入结论' }[c.admission] || c.admission;
      h += '<div class="section-title">结论（测试进度、检查结果、发布准入分别判定）</div><div class="card tight"><div class="stack">' +
        c.perInstance.map(function (pi) {
          const cls = pi.availability === 'all' ? 'b-green' : (pi.availability === 'partial' ? 'b-amber' : (pi.availability === 'untested' ? 'b-gray' : 'b-red'));
          const txt = pi.availability === 'all' ? '必需项全部通过' : (pi.availability === 'partial' ? '部分可用' : (pi.availability === 'untested' ? '本轮未覆盖（不得标为已证实可用）' : '不可用'));
          return '<div class="row"><b>' + esc(pi.instanceName) + '</b><span class="badge ' + cls + '">' + txt + '</span>' +
            '<span class="small muted">必需项 ' + (pi.requiredPassed || 0) + '/' + (pi.requiredTotal || 0) + ' · 通过 ' + pi.passed + ' · 失败 ' + (pi.failed || 0) + ' · 跳过 ' + (pi.skipped || 0) + ' · 已取消 ' + (pi.cancelled || 0) + ' · 不适用 ' + (pi.na || 0) + '（共 ' + pi.total + ' 项）</span>' +
            (pi.callVerified ? '<span class="badge b-green">调用已复验</span>' : '<span class="badge b-gray">调用未复验</span>') + '</div>';
        }).join('') +
        '<div class="note ' + (c.admission === 'suggest_admit' ? 'ok' : (c.admission === 'not_suggest' ? 'err' : 'warn')) + '"><b>准入结论：' + esc(adm) + '</b><br>' + esc(c.basis) +
        '<br>验证范围：' + esc(c.scope) +
        '<br>证据等级：' + esc(c.evidenceLabel || c.evidenceGrade || '—') + (c.formal ? '（可作为正式准入证据）' : '（不得作为生产复验证据）') +
        '<br>证据有效期至：' + esc(U.fmtTime(c.validUntil)) +
        (c.coverage && c.coverage.uncovered && c.coverage.uncovered.length ? '<br>未覆盖实例：' + esc(c.coverage.uncovered.join('、')) : '') +
        (c.required && c.required.unmet && c.required.unmet.length ? '<br>必需项未通过：' + esc(c.required.unmet.join('；')) : '') +
        (c.notApplicable && c.notApplicable.length ? '<br>明确不适用（单独处理，不计入必需项）：' + esc(c.notApplicable.join('；')) : '') +
        (c.callReverifyRequired ? '<br>调用项本轮不适用（版本未发布）：发布后须复验调用，未复验前不得标为已证实可调用。' : '') + '</div>' +
        '<div class="small muted">模拟通过不证明生产可调用；测试结束不会自动发布；结论不改变实例健康状态；未覆盖实例与未通过必需项都不得计为已证实可用。</div></div></div>';
    }
    if (task.confirmations && task.confirmations.length) {
      h += '<div class="section-title">确认与取消记录</div><div class="card tight"><div class="stack small">' +
        task.confirmations.map((c) => '<div>' + esc(U.fmtTime(c.at)) + ' · ' + esc(c.target) + ' · ' + (c.decision === 'confirm' ? '确认执行' : '取消（未派发）') + ' · 动作 ' + esc(c.action) + ' · 数量 ' + esc(c.qty) + '</div>').join('') + '</div></div>';
    }
    return h;
  }

  /* ---------- 操作 ---------- */
  U.actions['test-open'] = function (d) { T.openPlan(d.cap, d.ver); };
  U.actions['test-reopen'] = function () { const t = currentTask(); if (t) T.openProgress(t.id); };
  U.actions['test-pill-close'] = function () { ui.V.testTaskId = null; ui.saveView(); renderPill(); };
  U.actions['test-item-confirm'] = function (d) {
    const r = U.confirmTestItem(d.task, d.item, 'confirm');
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast('已确认：该项在沙箱执行（模拟沙箱，非生产）', 'ok');
    const t = currentTask(); if (t && ui.M && ui.M.kind === 'test') renderProgressBody(t);
  };
  U.actions['test-item-cancel'] = function (d) {
    const r = U.confirmTestItem(d.task, d.item, 'cancel');
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast('已取消该项：未派发任何动作', 'ok');
    const t = currentTask(); if (t && ui.M && ui.M.kind === 'test') renderProgressBody(t);
  };
  U.actions['test-item-retry'] = function (d) {
    const r = U.retryTestItem(d.task, d.item);
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast('已重试该项（不整轮重跑）', 'ok');
    ensureTimer();
  };
  U.actions['test-item-verify'] = function (d) {
    const r = U.verifyTestItem(d.task, d.item);
    if (!r.ok) { ui.toast(r.reason, 'err'); return; }
    ui.toast(r.found ? '已按原操作号核实到回执' : '未查到回执：保持结果未知，不重发、不切换', r.found ? 'ok' : 'err');
    const t = currentTask(); if (t && ui.M && ui.M.kind === 'test') renderProgressBody(t);
  };
  U.actions['test-view-data'] = function (d) {
    const task = U.by(U.state.tests, d.task);
    const item = task && task.items.find((i) => i.id === d.item);
    if (!item || !item.confirm) return;
    ui.openModal({
      kind: 'testdata', title: '测试数据与清理方式', hideOk: true, cancelText: '返回',
      html: '<div class="stack"><div class="kv"><dt>目标</dt><dd>' + esc(item.target) + '</dd><dt>动作</dt><dd>' + esc(item.confirm.action) + '</dd><dt>数量</dt><dd>' + esc(item.confirm.qty) + '</dd><dt>测试数据</dt><dd>' + esc(item.confirm.testData) + '</dd><dt>清理方式</dt><dd>' + esc(item.confirm.cleanup) + '</dd><dt>环境</dt><dd>' + esc(U.label('envs', (U.inst(item.instanceId) || {}).env)) + '（沙箱实测为模拟沙箱，禁止真实外部动作）</dd></div>' +
        '<div class="note warn">确认后仅在标记为沙箱的实例上执行；生产实例与不可逆操作不会被执行。已派发的写入不能仅凭界面取消判定业务动作已撤销。</div></div>',
      onCancel: function () { T.openProgress(task.id); }
    });
  };
  U.actions['test-cancel-all'] = function (d) {
    ui.confirm({
      title: '取消整轮测试',
      html: '<div class="note warn">整轮取消将把未结束项记为已取消，并显示停止时进度，不强推至 100%；已结束项的结果保留。已派发的写入不能仅凭界面取消判定业务动作已撤销。</div>',
      okText: '确认取消',
      onOk: function () {
        const r = U.cancelTest(d.task);
        if (!r.ok) { ui.toast(r.reason, 'err'); return; }
        ui.toast('已取消整轮测试', 'ok');
        T.openProgress(d.task);
      }
    });
  };

  T.boot = function () { if (currentTask()) { ensureTimer(); renderPill(); } };
})();
