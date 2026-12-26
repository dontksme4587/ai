/* 自动化任务管理 · 四菜单交互原型 v1.0 · 调度管理
 * 日历（日/周/月）、时间轴与列表共用一份排期；区分计划、实际、排队与冲突；
 * 规则修改回到任务配置；平台日历仅引用（隔离日历数据可在页面内修改以验证预览随之变化）；
 * 未来未开始计划允许拖动：预览原始与调整时间、范围及冲突，确认前不写入，取消复原，提交时复查状态；
 * 只改本期，保留期次标识；历史、实际、执行中、取消和未知状态禁止拖动；
 * 默认串行排队，支持跳过、保留最新、并行及适用性限制；三级优先级只影响就绪调度队列，必需互斥不可绕过。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const ui = A.ui, esc = A.esc, T = A.task, O = A.occ;
  const V = ui.V;

  function range(f) {
    const tz = A.DEFAULT_TZ;
    const anchor = f.anchorMs === null || f.anchorMs === undefined ? A.now() : f.anchorMs;
    const p = A.parts(anchor, tz);
    if (f.view === 'day') {
      const s = A.fromLocal(tz, { y: p.y, m: p.m, d: p.d, H: 0, M: 0, S: 0 });
      return { fromMs: s.utc, toMs: s.utc + 86400000, label: A.dateStr(p.y, p.m, p.d) };
    }
    if (f.view === 'week') {
      const d0 = A.dateStr(p.y, p.m, p.d);
      const dow = A.weekday(d0);
      const mon = A.addDays(d0, dow === 0 ? -6 : 1 - dow);
      const mp = A.parseDate(mon);
      const s = A.fromLocal(tz, { y: mp.y, m: mp.m, d: mp.d, H: 0, M: 0, S: 0 });
      return { fromMs: s.utc, toMs: s.utc + 7 * 86400000, label: mon + ' ~ ' + A.addDays(mon, 6) };
    }
    const first = A.dateStr(p.y, p.m, 1);
    const fp = A.parseDate(first);
    const dow = A.weekday(first);
    const gridStart = A.addDays(first, dow === 0 ? -6 : 1 - dow);
    const gp = A.parseDate(gridStart);
    const s = A.fromLocal(tz, { y: gp.y, m: gp.m, d: gp.d, H: 0, M: 0, S: 0 });
    const last = A.monthEnd(p.y, p.m);
    const days = Math.round((A.parseDate(last) ? (Date.UTC(p.y, p.m - 1, A.daysInMonth(p.y, p.m)) - Date.UTC(gp.y, gp.m - 1, gp.d)) / 86400000 : 30) + 1);
    const cells = Math.ceil(days / 7) * 7;
    return { fromMs: s.utc, toMs: s.utc + cells * 86400000, label: p.y + '-' + A.pad(p.m), cells: cells, gridStart: gridStart };
  }

  function conflictsOf(list) {
    const map = {};
    list.forEach(function (o) {
      const t = T.get(o.taskId);
      if (!t) return;
      if (['planned', 'queued', 'running'].indexOf(o.state) < 0) return;
      T.resources(t).filter(function (r) { return r.required; }).forEach(function (r) {
        const k = r.scope + '@' + o.effectiveMs;
        map[k] = map[k] || [];
        map[k].push(o);
      });
    });
    const out = {};
    Object.keys(map).forEach(function (k) { if (map[k].length > 1) map[k].forEach(function (o) { out[o.phaseKey] = map[k]; }); });
    return out;
  }

  function chip(o, conflicts) {
    const cls = o.state;
    const conflict = conflicts[o.phaseKey];
    return '<div class="occ ' + cls + (conflict ? ' conflict' : '') + (o.draggable ? ' draggable' : '') + '" data-act="occ-open" data-key="' + esc(o.phaseKey) + '"' +
      (o.draggable ? ' data-drag="1"' : '') + ' title="' + esc(o.taskName + ' · ' + o.triggerName) + '">' +
      '<span class="t">' + esc(A.fmt(o.effectiveMs, A.DEFAULT_TZ).slice(11, 16)) + ' ' + esc(o.taskName) + '</span>' +
      '<span class="s">' + esc(A.label('occState', o.state)) + (o.delayed ? ' · 顺延' : '') + (conflict ? ' · 资源冲突' : '') + '</span></div>';
  }

  /* ---------------- 视图 ---------------- */
  function renderViews(c, f, r) {
    const list = O.list({ fromMs: r.fromMs, toMs: r.toMs, taskId: f.taskId || undefined });
    const filtered = list.filter(function (o) { return !f.state || o.state === f.state; });
    const conflicts = conflictsOf(list);
    const now = A.now();
    let h = '';
    if (f.view === 'day') {
      h += '<div class="cal"><div class="cal-head"><b>日视图</b><span class="muted">' + esc(r.label) + '</span></div>' +
        '<div class="cal-grid day">';
      for (let hh = 0; hh < 24; hh++) {
        const slotMs = r.fromMs + hh * 3600000;
        const items = filtered.filter(function (o) { return A.parts(o.effectiveMs, A.DEFAULT_TZ).H === hh; });
        h += '<div class="cal-hour">' + A.pad(hh) + ':00</div>' +
          '<div class="cal-slot' + (now >= slotMs && now < slotMs + 3600000 ? ' now' : '') + '" data-drop="1" data-date="' + esc(A.fmtDate(slotMs, A.DEFAULT_TZ)) + '" data-hour="' + hh + '">' +
          items.map(function (o) { return chip(o, conflicts); }).join('') + '</div>';
      }
      h += '</div></div>';
    } else if (f.view === 'week') {
      h += '<div class="cal"><div class="cal-head"><b>周视图</b><span class="muted">' + esc(r.label) + '</span></div><div class="cal-grid week">';
      for (let i = 0; i < 7; i++) {
        const d = A.addDays(A.fmtDate(r.fromMs, A.DEFAULT_TZ), i);
        h += '<div class="cal-dow">' + esc(A.DOW[A.weekday(d)]) + ' ' + esc(d.slice(5)) + '</div>';
      }
      for (let i = 0; i < 7; i++) {
        const d = A.addDays(A.fmtDate(r.fromMs, A.DEFAULT_TZ), i);
        const items = filtered.filter(function (o) { return A.fmtDate(o.effectiveMs, A.DEFAULT_TZ) === d; });
        h += '<div class="cal-cell' + (d === A.fmtDate(now, A.DEFAULT_TZ) ? ' today' : '') + '" data-drop="1" data-date="' + esc(d) + '">' +
          '<div class="dnum"><b>' + esc(d.slice(8)) + '</b><span>' + items.length + ' 项</span></div>' +
          items.map(function (o) { return chip(o, conflicts); }).join('') + '</div>';
      }
      h += '</div></div>';
    } else {
      h += '<div class="cal"><div class="cal-head"><b>月视图</b><span class="muted">' + esc(r.label) + '</span></div><div class="cal-grid month">';
      for (let i = 0; i < 7; i++) h += '<div class="cal-dow">' + esc(A.DOW[(i + 1) % 7]) + '</div>';
      for (let i = 0; i < (r.cells || 35); i++) {
        const d = A.addDays(r.gridStart, i);
        const inMonth = d.slice(0, 7) === r.label;
        const items = filtered.filter(function (o) { return A.fmtDate(o.effectiveMs, A.DEFAULT_TZ) === d; });
        h += '<div class="cal-cell' + (inMonth ? '' : ' other') + (d === A.fmtDate(now, A.DEFAULT_TZ) ? ' today' : '') + '" data-drop="1" data-date="' + esc(d) + '">' +
          '<div class="dnum"><b>' + esc(d.slice(8)) + '</b><span>' + items.length + ' 项</span></div>' +
          items.map(function (o) { return chip(o, conflicts); }).join('') + '</div>';
      }
      h += '</div></div>';
    }
    void now;
    return { html: h, list: filtered, conflicts: conflicts };
  }

  function renderTimeline(f, r) {
    const tz = A.DEFAULT_TZ;
    const pxPerHour = f.zoom === 2 ? 80 : f.zoom === 0 ? 20 : 40;
    const baseMs = (f.panMs === null || f.panMs === undefined ? r.fromMs : f.panMs);
    const spanHours = Math.max(24, Math.ceil((r.toMs - baseMs) / 3600000));
    const width = spanHours * pxPerHour;
    const list = O.list({ fromMs: baseMs, toMs: baseMs + spanHours * 3600000, taskId: f.taskId || undefined })
      .filter(function (o) { return !f.state || o.state === f.state; });
    const byTask = {};
    list.forEach(function (o) { (byTask[o.taskId] = byTask[o.taskId] || []).push(o); });
    let h = '<div class="timeline"><div class="tl-head"><div class="tl-label" style="width:180px">任务</div><div style="display:flex">';
    for (let i = 0; i < spanHours; i += 2) {
      const ms = baseMs + i * 3600000;
      const p = A.parts(ms, tz);
      h += '<div class="tl-tick" style="width:' + (pxPerHour * 2) + 'px">' + (p.H === 0 ? (p.m + '/' + p.d) : (A.pad(p.H) + ':00')) + '</div>';
    }
    h += '</div></div>';
    const nowX = ((A.now() - baseMs) / 3600000) * pxPerHour;
    Object.keys(byTask).forEach(function (tid) {
      const t = T.get(tid);
      h += '<div class="tl-row" style="grid-template-columns:180px ' + width + 'px"><div class="tl-label">' + esc(t ? t.name : tid) + '</div>' +
        '<div class="tl-track" style="width:' + width + 'px">' +
        (nowX >= 0 && nowX <= width ? '<div class="tl-now" style="left:' + nowX + 'px"></div>' : '') +
        byTask[tid].map(function (o) {
          const left = ((o.effectiveMs - baseMs) / 3600000) * pxPerHour;
          const w = Math.max(18, pxPerHour / 2);
          return '<div class="tl-bar ' + o.state + (o.draggable ? ' draggable' : '') + '" data-act="occ-open" data-key="' + esc(o.phaseKey) + '"' +
            (o.draggable ? ' data-drag="1"' : '') + ' style="left:' + left + 'px;width:' + w + 'px" title="' + esc(A.fmt(o.effectiveMs, tz) + ' ' + o.taskName) + '">' +
            esc(A.fmt(o.effectiveMs, tz).slice(11, 16)) + '</div>';
        }).join('') + '</div></div>';
    });
    if (!Object.keys(byTask).length) h += '<div class="empty">该时间范围内没有排期。</div>';
    h += '</div>';
    return { html: h, list: list };
  }

  function renderListView(f, r) {
    const list = O.list({ fromMs: r.fromMs, toMs: r.toMs, taskId: f.taskId || undefined })
      .filter(function (o) { return !f.state || o.state === f.state; });
    const conflicts = conflictsOf(list);
    let h = '<div class="table-wrap"><table class="table"><thead><tr>' +
      '<th>状态</th><th>任务 / 触发器</th><th>原始计划</th><th>调整后计划</th><th>实际开始</th><th>日历版本</th><th>冲突</th><th>期次标识</th></tr></thead><tbody>';
    list.forEach(function (o) {
      const run = (o.runIds || []).length ? A.run.get(o.runIds[0]) : null;
      h += '<tr class="clickable" data-act="occ-open" data-key="' + esc(o.phaseKey) + '">' +
        '<td>' + ui.occBadge(o.state) + (o.delayed ? ' ' + ui.badge('顺延', 'b-amber') : '') + '</td>' +
        '<td>' + esc(o.taskName) + '<div class="small muted">' + esc(o.triggerName) + '</div></td>' +
        '<td class="mono">' + esc(A.fmt(o.originalPlannedMs, A.DEFAULT_TZ)) + '</td>' +
        '<td class="mono">' + esc(A.fmt(o.adjustedPlannedMs, A.DEFAULT_TZ)) + '</td>' +
        '<td class="mono">' + (run && run.actualStartMs ? esc(A.fmt(run.actualStartMs, A.DEFAULT_TZ)) : '<span class="muted">（未开始）</span>') + '</td>' +
        '<td class="small">' + (o.calendar ? esc(o.calendar.calName + ' ' + o.calendar.version) : '—') + '</td>' +
        '<td class="small">' + (conflicts[o.phaseKey] ? ui.badge('资源冲突 ' + conflicts[o.phaseKey].length, 'b-amber') : '—') + '</td>' +
        '<td class="mono small">' + esc(o.phaseKey) + '</td></tr>';
    });
    if (!list.length) h += '<tr><td colspan="8" class="center muted">该范围内没有排期</td></tr>';
    h += '</tbody></table></div>';
    return { html: h, list: list };
  }

  /* ---------------- 主渲染 ---------------- */
  function render(c) {
    const f = V.schedule;
    const r = range(f);
    const tasks = A.state.tasks || [];
    let h = '<div class="tabs">' +
      '<button class="tab' + (f.tab === 'views' ? ' active' : '') + '" data-act="sch-tab" data-tab="views">排期视图</button>' +
      '<button class="tab' + (f.tab === 'drill' ? ' active' : '') + '" data-act="sch-tab" data-tab="drill">资源争用演练</button>' +
      '<button class="tab' + (f.tab === 'calendar' ? ' active' : '') + '" data-act="sch-tab" data-tab="calendar">隔离日历数据</button>' +
      '</div>';
    if (f.tab === 'drill') { c.innerHTML = h + renderDrill(); return; }
    if (f.tab === 'calendar') { c.innerHTML = h + renderCalendarData(); return; }

    h += '<div class="filters">' +
      '<label class="field"><span>任务</span><select class="select" data-onchange="sch-task"><option value="">全部任务</option>' +
      tasks.map(function (t) { return '<option value="' + esc(t.id) + '"' + (f.taskId === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>状态</span><select class="select" data-onchange="sch-state"><option value="">全部</option>' +
      A.ENUM.occState.map(function (o) { return '<option value="' + o.v + '"' + (f.state === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>视图</span><select class="select" data-onchange="sch-view">' +
      '<option value="day"' + (f.view === 'day' ? ' selected' : '') + '>日</option>' +
      '<option value="week"' + (f.view === 'week' ? ' selected' : '') + '>周</option>' +
      '<option value="month"' + (f.view === 'month' ? ' selected' : '') + '>月</option>' +
      '<option value="timeline"' + (f.view === 'timeline' ? ' selected' : '') + '>时间轴</option>' +
      '<option value="list"' + (f.view === 'list' ? ' selected' : '') + '>列表</option>' +
      '</select></label>' +
      '<button class="btn small" data-act="sch-prev">◀ 上一段</button>' +
      '<button class="btn small" data-act="sch-now">定位当前</button>' +
      '<button class="btn small" data-act="sch-next">下一段 ▶</button>' +
      (f.view === 'timeline' ? '<button class="btn small" data-act="sch-zoom" data-z="0">缩小</button><button class="btn small" data-act="sch-zoom" data-z="1">标准</button><button class="btn small" data-act="sch-zoom" data-z="2">放大</button><button class="btn small" data-act="sch-pan" data-h="-6">◀ 平移 6 小时</button><button class="btn small" data-act="sch-pan" data-h="6">平移 6 小时 ▶</button>' : '') +
      '<span class="grow"></span>' +
      (f.taskId ? '<button class="btn small" data-act="sch-to-task" data-id="' + esc(f.taskId) + '">修改规则 → 回到任务配置</button>' : '') +
      '</div>';
    h += '<div class="note info">日历、时间轴与列表<b>共用一份排期</b>（同一期次标识）。区分计划、实际、排队与冲突；' +
      '只有<b>未来、未开始、状态确定</b>的计划可拖动；确认前不写入，取消复原。规则修改回到任务配置，平台日历仅引用。</div>';

    let body;
    if (f.view === 'timeline') body = renderTimeline(f, r);
    else if (f.view === 'list') body = renderListView(f, r);
    else body = renderViews(c, f, r);
    h += '<div style="margin-top:10px">' + body.html + '</div>';
    h += '<div class="row" style="margin-top:10px"><span class="small muted">本段共 ' + body.list.length + ' 个期次；' +
      '可拖动 ' + body.list.filter(function (o) { return o.draggable; }).length + ' 个；' +
      '冲突 ' + Object.keys(conflictsOf(body.list)).length + ' 个。</span></div>';
    c.innerHTML = h;
  }

  /* ---------------- 期次详情抽屉 ---------------- */
  function openOcc(key) {
    const o = O.byKey(key);
    if (!o) { ui.toast('期次不存在或已不在范围内', 'err'); return; }
    const t = T.get(o.taskId);
    const runs = (o.runIds || []).map(function (id) { return A.run.get(id); }).filter(Boolean);
    const pv = o.draggable ? O.previewAdjust(key, o.adjustedPlannedMs) : null;
    let h = '<div class="kv">' +
      '<dt>期次标识</dt><dd class="mono">' + esc(o.phaseKey) + '</dd>' +
      '<dt>任务 / 触发器</dt><dd>' + esc(o.taskName) + ' / ' + esc(o.triggerName) + '</dd>' +
      '<dt>状态</dt><dd>' + ui.occBadge(o.state) + '</dd>' +
      '<dt>' + A.term('three_times') + '</dt><dd class="mono">原始 ' + esc(A.fmt(o.originalPlannedMs, A.DEFAULT_TZ)) +
      '；调整后 ' + esc(A.fmt(o.adjustedPlannedMs, A.DEFAULT_TZ)) +
      '；实际开始 ' + (runs[0] && runs[0].actualStartMs ? esc(A.fmt(runs[0].actualStartMs, A.DEFAULT_TZ)) : '（未开始，留空）') + '</dd>' +
      '<dt>日历命中</dt><dd>' + (o.calendar ? esc(o.calendar.calName + ' ' + o.calendar.version + '（' + (o.calendar.basis === 'fixed' ? '固定版本' : o.calendar.basis === 'overlap_latest' ? '重叠取最新' : '跟随生效版本') + '，日历日期 ' + o.calendar.calDate + '）') : '—') + '</dd>' +
      '<dt>任务版本</dt><dd>模板 ' + esc(o.templateVersion || '—') + '；配置修订 ' + (t ? t.configRev : '—') + '</dd>' +
      '<dt>可拖动</dt><dd>' + (o.draggable ? ui.badge('可拖动（未来、未开始、状态确定）', 'b-green') : ui.badge('禁止拖动', 'b-gray')) + '</dd>' +
      '</div>';
    if (o.note) h += '<div class="note warn" style="margin-top:8px">' + esc(o.note) + '</div>';
    if (o.override) {
      h += '<div class="note warn" style="margin-top:8px">已单次改期：' + esc(A.fmt(o.override.fromMs, A.DEFAULT_TZ)) + ' → ' + esc(A.fmt(o.override.toMs, A.DEFAULT_TZ)) +
        '；原因：' + esc(o.override.reason || '—') + '；操作人：' + esc(o.override.by) + '；期次标识保留，后续周期不变。</div>';
    }
    h += '<div class="section-title">判定依据链</div><div class="chain">' +
      (o.chain || []).map(function (s) {
        const cls = s.s === 'hit' ? 'hit' : s.s === 'skip' ? 'skip' : s.s === 'block' ? 'block' : '';
        return '<div class="step ' + cls + '">' + esc(s.t) + '</div>';
      }).join('') + '</div>';
    if (pv && pv.blocking.length) {
      h += '<div class="note err" style="margin-top:8px"><b>当前不可提交改期</b>：' + esc(pv.blocking.join('；')) + '</div>';
    }
    h += '<div class="section-title">关联运行</div>';
    if (!runs.length) h += '<div class="empty">该期次尚无运行记录。</div>';
    else runs.forEach(function (r) {
      h += '<div class="attempt ' + (r.status === 'succeeded' ? 'ok' : r.status === 'failed' ? 'bad' : 'warn') + '">' +
        '<div class="row">' + ui.kindBadge(r.kind) + ui.jobStatusBadge(r.status) + ui.bizBadge(r.bizResult) +
        '<span class="mono small">' + esc(r.operationId) + '</span><span class="small muted">来源 ' + esc(A.label('runSource', r.source)) + '</span>' +
        '<span class="grow"></span><button class="btn small" data-act="occ-to-run" data-id="' + esc(r.id) + '">在运行管理中查看</button></div></div>';
    });
    const footer = '<button class="btn" data-act="occ-close">关闭</button>' +
      (o.override ? '<button class="btn" data-act="occ-revert" data-key="' + esc(key) + '">还原为原时间</button>' : '') +
      (o.draggable ? '<button class="btn" data-act="occ-adjust" data-key="' + esc(key) + '">改期（预览）</button>' : '') +
      (o.draggable ? '<button class="btn primary" data-act="occ-fire" data-key="' + esc(key) + '">模拟派发本期</button>' : '');
    ui.openDrawer({ title: '期次详情', html: h, footer: footer, onClose: function () { V.occKey = null; } });
  }

  /* ---------------- 改期预览（确认前不写入） ---------------- */
  function openAdjust(key, newMs) {
    const pv = O.previewAdjust(key, newMs);
    const o = pv.occ;
    let h = '<div class="note">拖拽预览即二次确认：<b>确认前不写入</b>，取消即复原。只改本期，保留期次标识，后续周期与模板版本不变。</div>';
    h += '<table class="diff" style="margin-top:8px"><thead><tr><th>项</th><th>原始 / 当前</th><th>拟调整</th></tr></thead><tbody>' +
      '<tr><td>计划时间</td><td class="mono">' + (o ? esc(A.fmt(o.originalPlannedMs, A.DEFAULT_TZ)) : '—') + '（原始）<br>' + (o ? esc(A.fmt(o.adjustedPlannedMs, A.DEFAULT_TZ)) : '—') + '（当前）</td>' +
      '<td class="chg mono">' + esc(A.fmt(newMs, A.DEFAULT_TZ)) + '</td></tr>' +
      '<tr><td>范围</td><td>本期（期次标识保留）</td><td class="chg">仅本期；后续周期不变；不重复补跑原时点</td></tr>' +
      '<tr><td>期次标识</td><td class="mono small">' + esc(key) + '</td><td class="mono small">' + esc(key) + '（不变）</td></tr>' +
      '</tbody></table>';
    h += '<div class="section-title">约束检查</div><table class="table"><thead><tr><th>检查项</th><th>结果</th><th>说明</th></tr></thead><tbody>' +
      (pv.checks || []).map(function (ck) {
        return '<tr><td>' + esc(ck.name) + '</td><td>' + (ck.ok ? ui.badge('通过', 'b-green') : ui.badge('不通过', 'b-red')) + '</td><td class="small">' + esc(ck.text) + '</td></tr>';
      }).join('') + '</tbody></table>';
    if (pv.conflicts && pv.conflicts.length) {
      h += '<div class="note warn" style="margin-top:8px"><b>资源冲突</b>：' +
        pv.conflicts.map(function (cf) {
          return esc(cf.resource) + '（' + cf.items.map(function (i) { return esc(i.taskName + ' ' + A.fmt(i.effectiveMs, A.DEFAULT_TZ)); }).join('、') + '）';
        }).join('；') + '</div>';
    }
    if (pv.blocking.length) {
      h += '<div class="note err" style="margin-top:8px"><b>硬约束不通过，禁止提交</b>：<ul style="margin:4px 0 0 18px;padding:0">' +
        pv.blocking.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul></div>';
    }
    h += ui.field('调整原因（留痕）', 'adj.reason', { def: '', type: 'textarea' });
    ui.openModal({
      title: '单次改期预览', wide: true, html: h,
      okText: pv.ok ? '确认提交' : '不可提交',
      cancelText: '取消（复原原位置）',
      onOk: function (v) {
        if (!pv.ok) { ui.toast('硬约束不通过，禁止提交', 'err'); return false; }
        const r = O.commitAdjust(key, newMs, v['adj.reason'] || '单次改期', o ? o.revision : undefined);
        if (!r.ok) { ui.toast(r.reason + (r.blocking ? '：' + r.blocking.join('；') : ''), 'err'); return false; }
        ui.toast('已提交：仅本期调整，期次标识保留', 'ok');
        ui.rerender();
      },
      onCancel: function () { ui.toast('已取消：位置复原，未写入'); }
    });
  }

  /* ---------------- 资源争用演练（可修改的演练数据） ---------------- */
  function renderDrill() {
    const rows = A.state.drill || [];
    const sim = A.queue.simulate(rows);
    let h = '<div class="note info">演练数据可修改：' + A.term('queue_ready') + '；' + A.term('priority') + '；' + A.term('mutex') + '；' + A.term('keep_latest') +
      '。普通用户不需要填写锁标识：资源范围来自模板声明与参数解析。</div>';
    h += '<div class="row" style="margin-top:8px"><button class="btn small primary" data-act="drill-add">新增演练请求</button>' +
      '<span class="small muted">当前 ' + rows.length + ' 条请求；结果按「优先级 → 入队先后」排序派发</span></div>';
    h += '<div class="section-title">演练请求</div>';
    rows.forEach(function (q, i) {
      h += '<div class="queue-row" style="margin-top:6px">' +
        '<span class="mono">' + (i + 1) + '</span>' +
        '<input class="input" data-onchange="drill-field" data-idx="' + i + '" data-field="label" value="' + esc(q.label) + '">' +
        '<input class="input" data-onchange="drill-field" data-idx="' + i + '" data-field="resourceScope" value="' + esc(q.resourceScope) + '" title="资源范围">' +
        '<select class="select" data-onchange="drill-field" data-idx="' + i + '" data-field="priority">' +
        A.ENUM.priority.map(function (o) { return '<option value="' + o.v + '"' + (q.priority === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select>' +
        '<select class="select" data-onchange="drill-field" data-idx="' + i + '" data-field="policy">' +
        A.ENUM.conflictPolicy.map(function (o) { return '<option value="' + o.v + '"' + (q.policy === o.v ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select>' +
        '<div class="row tight">' +
        '<label class="inline"><input type="checkbox" data-onchange="drill-field" data-idx="' + i + '" data-field="inFlight"' + (q.inFlight ? ' checked' : '') + '> 在途</label>' +
        '<label class="inline"><input type="checkbox" data-onchange="drill-field" data-idx="' + i + '" data-field="required"' + (q.required ? ' checked' : '') + '> 必需</label>' +
        '<label class="inline"><input type="checkbox" data-onchange="drill-field" data-idx="' + i + '" data-field="skippable"' + (q.skippable ? ' checked' : '') + '> 可跳过</label>' +
        '<label class="inline"><input type="checkbox" data-onchange="drill-field" data-idx="' + i + '" data-field="overwritable"' + (q.overwritable ? ' checked' : '') + '> 可覆盖</label>' +
        '<input class="input" style="width:120px" data-onchange="drill-field" data-idx="' + i + '" data-field="bizScope" value="' + esc(q.bizScope) + '" title="业务范围">' +
        '<button class="btn small danger" data-act="drill-del" data-idx="' + i + '">删除</button></div></div>';
    });
    h += '<div class="section-title">派发结果（同一资源争用）</div>';
    h += '<div class="table-wrap"><table class="table"><thead><tr><th>顺序</th><th>请求</th><th>优先级</th><th>资源范围</th><th>策略</th><th>结果</th><th>依据</th></tr></thead><tbody>';
    sim.forEach(function (r) {
      const m = { dispatched: ['b-green', '派发'], queued: ['b-violet', '排队'], blocked: ['b-red', '阻断'], skipped: ['b-gray', '跳过'], replaced: ['b-amber', '替换未开始请求'], in_flight: ['b-teal', '在途'] }[r.outcome] || ['b-gray', r.outcome];
      h += '<tr><td>' + r.order + '</td><td>' + esc(r.label) + '</td><td>' + esc(A.label('priority', r.priority)) + '</td>' +
        '<td class="mono small">' + esc(r.resourceScope) + '</td><td>' + esc(A.label('conflictPolicy', r.policy)) + '</td>' +
        '<td>' + ui.badge(m[1], m[0]) + '</td><td class="small">' + esc(r.reason) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }

  /* ---------------- 隔离日历数据（平台维护，任务只引用） ---------------- */
  function renderCalendarData() {
    let h = '<div class="note warn">本页的日历数据是<b>隔离演示数据</b>：用于验证「改日期必须影响预览」。任务只引用日历，不回写；已发布版本的事实不可改，变更须新建版本草稿并发布（发布阻止区间重叠）。</div>';
    A.cal.list().forEach(function (cal) {
      h += '<div class="card" style="margin-top:10px"><div class="row"><h3 style="margin:0">' + esc(cal.name) + '</h3>' +
        ui.badge(cal.kind, 'b-blue') + '<span class="small muted">时区 ' + esc(cal.tz) + '；' + esc(cal.desc || '') + '</span></div>';
      (cal.versions || []).forEach(function (v) {
        const refs = A.cal.refs(cal.id, v.version);
        h += '<div class="card tight" style="margin-top:8px"><div class="row"><b>' + esc(v.version) + '</b>' +
          ui.badge(A.label('tplState', v.status === 'published' ? 'published' : v.status === 'draft' ? 'draft' : 'archived'), v.status === 'published' ? 'b-green' : v.status === 'draft' ? 'b-gray' : 'b-red') +
          '<span class="small mono">[' + esc(v.effectiveFrom) + ', ' + esc(v.effectiveTo || '∞') + ')</span>' +
          '<span class="small muted">引用 ' + refs.length + ' 个触发器</span><span class="grow"></span>' +
          (v.status === 'draft' ? '<button class="btn small primary" data-act="cal-publish" data-cal="' + esc(cal.id) + '" data-ver="' + esc(v.version) + '">发布</button>' : '') +
          (v.status === 'published' ? '<button class="btn small danger" data-act="cal-retire" data-cal="' + esc(cal.id) + '" data-ver="' + esc(v.version) + '">停用</button>' : '') +
          '</div>';
        h += '<table class="table" style="margin-top:6px"><thead><tr><th>日期</th><th>类型</th><th>是否工作日</th><th>备注</th><th></th></tr></thead><tbody>';
        (v.rules || []).forEach(function (r) {
          h += '<tr><td class="mono">' + esc(r.date) + '</td><td>' + esc(r.type) + '</td><td>' + (r.isWorkday ? '是' : '否') + '</td><td class="small">' + esc(r.note || '') + '</td><td>' +
            (v.status === 'draft' ? '<button class="btn small danger" data-act="cal-rule-del" data-cal="' + esc(cal.id) + '" data-ver="' + esc(v.version) + '" data-date="' + esc(r.date) + '">删除</button>' : '<span class="small muted">已发布不可改</span>') + '</td></tr>';
        });
        if (!v.rules.length) h += '<tr><td colspan="5" class="center muted">无日期规则（按基础周一至周五）</td></tr>';
        h += '</tbody></table>';
        if ((v.exclusions || []).length) {
          h += '<div class="small" style="margin-top:4px">平台排除：' + v.exclusions.map(function (e, i) {
            return esc(e.from + '~' + e.to + '（' + e.reason + '）') + (v.status === 'draft' ? ' <button class="btn small danger" data-act="cal-ex-del" data-cal="' + esc(cal.id) + '" data-ver="' + esc(v.version) + '" data-idx="' + i + '">删除</button>' : '');
          }).join('；') + '</div>';
        }
        if (v.status === 'draft') {
          h += '<div class="row" style="margin-top:6px">' +
            '<input class="input" style="width:130px" placeholder="YYYY-MM-DD" data-uk="rule.date.' + esc(cal.id + v.version) + '">' +
            '<select class="select" data-uk="rule.type.' + esc(cal.id + v.version) + '">' +
            '<option value="statutory_holiday">法定节假日</option><option value="adjusted_workday">调休上班</option><option value="company_holiday">企业假日</option><option value="special_workday">特殊工作日</option></select>' +
            '<label class="inline"><input type="checkbox" data-uk="rule.work.' + esc(cal.id + v.version) + '"> 设为工作日</label>' +
            '<input class="input" style="width:160px" placeholder="备注" data-uk="rule.note.' + esc(cal.id + v.version) + '">' +
            '<button class="btn small" data-act="cal-rule-add" data-cal="' + esc(cal.id) + '" data-ver="' + esc(v.version) + '">添加日期规则</button>' +
            '<span class="grow"></span>' +
            '<input class="input" style="width:120px" placeholder="起 YYYY-MM-DD" data-uk="ex.from.' + esc(cal.id + v.version) + '">' +
            '<input class="input" style="width:120px" placeholder="止 YYYY-MM-DD" data-uk="ex.to.' + esc(cal.id + v.version) + '">' +
            '<input class="input" style="width:140px" placeholder="排除原因" data-uk="ex.reason.' + esc(cal.id + v.version) + '">' +
            '<button class="btn small" data-act="cal-ex-add" data-cal="' + esc(cal.id) + '" data-ver="' + esc(v.version) + '">添加平台排除</button>' +
            '</div>';
        }
        h += '</div>';
      });
      h += '<div class="row" style="margin-top:8px">' +
        '<input class="input" style="width:140px" placeholder="版本号" data-uk="nv.ver.' + esc(cal.id) + '">' +
        '<input class="input" style="width:130px" placeholder="生效起 YYYY-MM-DD" data-uk="nv.from.' + esc(cal.id) + '">' +
        '<input class="input" style="width:130px" placeholder="生效止 YYYY-MM-DD" data-uk="nv.to.' + esc(cal.id) + '">' +
        '<button class="btn small" data-act="cal-new-version" data-cal="' + esc(cal.id) + '">新建版本草稿</button></div></div>';
    });
    return h;
  }

  A.views.schedule = function (c) { render(c); };

  /* ---------------- 动作 ---------------- */
  A.actions['sch-tab'] = function (d) { V.schedule.tab = d.tab; ui.saveView(); ui.rerender(); };
  A.actions['sch-task'] = function (d, el) { V.schedule.taskId = el.value; ui.saveView(); ui.rerender(); };
  A.actions['sch-state'] = function (d, el) { V.schedule.state = el.value; ui.saveView(); ui.rerender(); };
  A.actions['sch-view'] = function (d, el) { V.schedule.view = el.value; V.schedule.panMs = null; ui.saveView(); ui.rerender(); };
  A.actions['sch-now'] = function () { V.schedule.anchorMs = A.now(); V.schedule.panMs = null; ui.saveView(); ui.rerender(); };
  A.actions['sch-prev'] = function () { shift(-1); };
  A.actions['sch-next'] = function () { shift(1); };
  function shift(dir) {
    const f = V.schedule;
    const base = f.anchorMs === null || f.anchorMs === undefined ? A.now() : f.anchorMs;
    const step = f.view === 'day' ? 86400000 : f.view === 'week' ? 7 * 86400000 : 30 * 86400000;
    f.anchorMs = base + dir * step;
    f.panMs = null;
    ui.saveView(); ui.rerender();
  }
  A.actions['sch-zoom'] = function (d) { V.schedule.zoom = Number(d.z); ui.saveView(); ui.rerender(); };
  A.actions['sch-pan'] = function (d) {
    const f = V.schedule;
    const base = f.panMs === null || f.panMs === undefined ? range(f).fromMs : f.panMs;
    f.panMs = base + Number(d.h) * 3600000;
    ui.saveView(); ui.rerender();
  };
  A.actions['sch-to-task'] = function (d) {
    ui.pushCtx('调度管理');
    ui.go('tasks', { keep: true, taskId: d.id });
  };
  A.actions['occ-open'] = function (d) { if (dragState.justDragged) { dragState.justDragged = false; return; } V.occKey = d.key; openOcc(d.key); };
  A.actions['occ-close'] = function () { ui.closeDrawer(); };
  A.actions['occ-to-run'] = function (d) {
    ui.pushCtx('调度管理 · 期次详情');
    ui.closeDrawer();
    ui.go('runs', { keep: true, runId: d.id });
  };
  A.actions['occ-adjust'] = function (d) {
    const o = O.byKey(d.key);
    if (!o) { ui.toast('期次不存在', 'err'); return; }
    ui.openModal({
      title: '改期（先预览）',
      html: '<div class="note">输入拟调整时间后进入预览；确认前不写入。</div>' +
        ui.field('拟调整时间（' + A.DEFAULT_TZ + '）', 'adj.dt', { def: A.fmt(o.adjustedPlannedMs, A.DEFAULT_TZ) }),
      okText: '预览',
      onOk: function (v) {
        const L = A.parseDateTime(v['adj.dt']);
        if (!L) { ui.toast('格式应为 YYYY-MM-DD HH:MM', 'err'); return false; }
        const u = A.fromLocal(A.DEFAULT_TZ, L);
        if (u.kind === 'gap') { ui.toast('该本地时刻不存在（夏令时缺失）', 'err'); return false; }
        ui.M = null; ui.renderOverlay();
        openAdjust(d.key, u.utc);
      }
    });
  };
  A.actions['occ-revert'] = function (d) {
    ui.confirm({
      title: '还原为原时间',
      html: '<div class="note warn">还原会记录原因与前后差异；期次标识不变。</div>' + ui.field('原因（留痕）', 'r.reason', { def: '' }),
      okText: '确认还原',
      onOk: function (v) {
        const r = O.revertAdjust(d.key, v['r.reason'] || '人工还原');
        if (!ui.ok(r, '已还原')) return false;
        ui.closeDrawer(); ui.rerender();
      }
    });
  };
  A.actions['occ-fire'] = function (d) {
    const r = A.run.firePhase(d.key, { reason: '调度管理模拟派发' });
    if (r.ok) { ui.toast(r.duplicate ? '该期次已派发：返回原记录' : (r.queued ? '已受理并排队：' + r.reason : '已派发：' + A.label('jobStatus', r.run.status) + ' / ' + A.label('bizResult', r.run.bizResult)), 'ok'); }
    else ui.toast(r.reason, 'err');
    ui.closeDrawer(); ui.rerender();
  };

  A.actions['drill-field'] = function (d, el) {
    const q = (A.state.drill || [])[Number(d.idx)];
    if (!q) return;
    q[d.field] = el.type === 'checkbox' ? el.checked : el.value;
    A.persist(); ui.rerender();
  };
  A.actions['drill-add'] = function () {
    A.state.drill = A.state.drill || [];
    A.state.drill.push({
      id: A.uid('d'), label: '新请求', taskId: '', resourceScope: 'res_sap_east@工厂A', required: true,
      bizScope: 'SAP-工厂A-库存', priority: 'normal', enqueueMs: A.now() + A.state.drill.length * 1000,
      policy: 'queue', queueLimit: 2, maxParallel: 1, skippable: false, overwritable: false, inFlight: false
    });
    A.persist(); ui.rerender();
  };
  A.actions['drill-del'] = function (d) { A.state.drill.splice(Number(d.idx), 1); A.persist(); ui.rerender(); };

  function calFormKey(calId, ver, k) { return k + calId + ver; }
  A.actions['cal-rule-add'] = function (d) {
    const root = document.getElementById('content');
    const v = ui.readForm(root);
    const key = calFormKey(d.cal, d.ver, 'rule.date.');
    const r = A.cal.addRule(d.cal, d.ver, {
      date: v[key], type: v[calFormKey(d.cal, d.ver, 'rule.type.')],
      isWorkday: !!v[calFormKey(d.cal, d.ver, 'rule.work.')], note: v[calFormKey(d.cal, d.ver, 'rule.note.')]
    });
    if (!ui.ok(r, '已添加日期规则（预览将随之变化）')) return;
    ui.rerender();
  };
  A.actions['cal-rule-del'] = function (d) {
    const r = A.cal.removeRule(d.cal, d.ver, d.date);
    if (!ui.ok(r, '已删除日期规则')) return;
    ui.rerender();
  };
  A.actions['cal-ex-add'] = function (d) {
    const v = ui.readForm(document.getElementById('content'));
    const r = A.cal.addExclusion(d.cal, d.ver, {
      from: v[calFormKey(d.cal, d.ver, 'ex.from.')], to: v[calFormKey(d.cal, d.ver, 'ex.to.')],
      reason: v[calFormKey(d.cal, d.ver, 'ex.reason.')]
    });
    if (!ui.ok(r, '已添加平台排除')) return;
    ui.rerender();
  };
  A.actions['cal-ex-del'] = function (d) {
    const r = A.cal.removeExclusion(d.cal, d.ver, Number(d.idx));
    if (!ui.ok(r, '已删除平台排除')) return;
    ui.rerender();
  };
  A.actions['cal-new-version'] = function (d) {
    const v = ui.readForm(document.getElementById('content'));
    const r = A.cal.addDraftVersion(d.cal, {
      version: v['nv.ver.' + d.cal], effectiveFrom: v['nv.from.' + d.cal], effectiveTo: v['nv.to.' + d.cal]
    });
    if (!ui.ok(r, '已新建版本草稿')) return;
    ui.rerender();
  };
  A.actions['cal-publish'] = function (d) {
    const r = A.cal.publishVersion(d.cal, d.ver);
    if (!r.ok) {
      ui.toast(r.text || r.reason + (r.conflicts ? '：' + r.conflicts.join('、') : ''), 'err');
      return;
    }
    ui.toast('已发布：受影响的未派发计划将重算预览', 'ok');
    ui.rerender();
  };
  A.actions['cal-retire'] = function (d) {
    const refs = A.cal.refs(d.cal, d.ver);
    ui.confirm({
      title: '停用日历版本',
      html: '<div class="note warn">停用前展示绑定引用：' + refs.length + ' 个触发器引用该日历' +
        (refs.length ? '（' + esc(refs.map(function (x) { return x.taskName + '/' + x.triggerName; }).join('、')) + '）' : '') +
        '。停用后若无生效版本，依赖该日历的排期将挂起并生成待人工确认处理项。</div>' + ui.field('原因（留痕）', 'r.reason', { def: '' }),
      okText: '确认停用',
      onOk: function (v) { A.cal.retireVersion(d.cal, d.ver, v['r.reason'] || ''); ui.toast('已停用', 'ok'); ui.rerender(); }
    });
  };

  /* ---------------- 拖拽（鼠标事件；确认前不写入） ---------------- */
  const dragState = { active: null, justDragged: false };
  function dropTargetAt(x, y) {
    const el = document.elementFromPoint(x, y);
    return el && el.closest ? el.closest('[data-drop]') : null;
  }
  document.addEventListener('mousedown', function (e) {
    const el = e.target.closest ? e.target.closest('[data-drag="1"]') : null;
    if (!el) return;
    dragState.active = { key: el.getAttribute('data-key'), el: el, x: e.clientX, y: e.clientY, moved: false };
  });
  document.addEventListener('mousemove', function (e) {
    const st = dragState.active;
    if (!st) return;
    if (!st.moved && Math.abs(e.clientX - st.x) + Math.abs(e.clientY - st.y) < 5) return;
    if (!st.moved) { st.moved = true; st.el.classList.add('dragging'); }
    const tgt = dropTargetAt(e.clientX, e.clientY);
    document.querySelectorAll('.cal-slot.drop-ok,.cal-cell.drop-ok').forEach(function (x) { x.classList.remove('drop-ok'); });
    if (tgt) tgt.classList.add('drop-ok');
  });
  document.addEventListener('mouseup', function (e) {
    const st = dragState.active;
    if (!st) return;
    dragState.active = null;
    document.querySelectorAll('.drop-ok').forEach(function (x) { x.classList.remove('drop-ok'); });
    st.el.classList.remove('dragging');
    if (!st.moved) return;
    dragState.justDragged = true;
    setTimeout(function () { dragState.justDragged = false; }, 300);
    const tgt = dropTargetAt(e.clientX, e.clientY);
    if (!tgt) { ui.toast('已取消：位置复原，未写入'); return; }
    const o = O.byKey(st.key);
    if (!o) { ui.toast('期次不存在', 'err'); return; }
    const date = tgt.getAttribute('data-date');
    const hourAttr = tgt.getAttribute('data-hour');
    const p = A.parts(o.adjustedPlannedMs, A.DEFAULT_TZ);
    const dp = A.parseDate(date);
    const L = { y: dp.y, m: dp.m, d: dp.d, H: hourAttr === null ? p.H : Number(hourAttr), M: hourAttr === null ? p.M : 0, S: 0 };
    const u = A.fromLocal(A.DEFAULT_TZ, L);
    if (u.kind === 'gap') { ui.toast('目标时刻在时区中不存在（夏令时缺失）', 'err'); return; }
    openAdjust(st.key, u.utc);
  });
})();
