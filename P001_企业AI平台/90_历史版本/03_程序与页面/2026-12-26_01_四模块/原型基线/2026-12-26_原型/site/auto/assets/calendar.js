/* 自动化任务管理 · 四菜单交互原型 v1.0 · 时间与日历（隔离数据，仅引用）
 * 依据 06B 裁决：日历归平台「配置管理」，任务只引用与维护本地例外；
 * 版本区间 [from, to) 含起不含止；同一天只允许一个生效版本；发布阻止重叠；
 * 运行时发现存量重叠 → 在适用已发布候选中取最新并告警，记录候选与命中依据；
 * 依据缺失禁止猜测（返回 ok:false，由调度侧挂起）。
 * 本文件只操作本原型 state.calendars（隔离模拟数据），不回写任何平台日历。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const C = (A.cal = {});

  C.get = function (id) { return A.by(A.state.calendars, id); };
  C.list = function () { return A.state.calendars; };

  function published(cal) { return (cal.versions || []).filter(function (v) { return v.status === 'published'; }); }
  function covers(v, dateStr) {
    if (v.effectiveFrom && dateStr < v.effectiveFrom) return false;
    if (v.effectiveTo && dateStr >= v.effectiveTo) return false;   // 含起不含止
    return true;
  }

  /* 按目标日期解析版本。policy: follow | fixed */
  C.resolve = function (calId, dateStr, policy, fixedVersion) {
    if (!calId) return { ok: false, reason: 'no_calendar', text: '未引用日历' };
    const cal = C.get(calId);
    if (!cal) return { ok: false, reason: 'calendar_not_found', text: '日历不存在：' + calId };
    const pub = published(cal);
    if (policy === 'fixed') {
      if (!fixedVersion) return { ok: false, reason: 'fixed_version_missing', text: '固定版本未指定' };
      const v = pub.find(function (x) { return x.version === fixedVersion; });
      if (!v) return { ok: false, reason: 'fixed_version_not_found', text: '固定版本不存在或未发布：' + fixedVersion };
      if (!covers(v, dateStr)) {
        return { ok: false, reason: 'fixed_version_not_effective', version: v.version, text: '固定版本 ' + v.version + ' 在 ' + dateStr + ' 不生效' };
      }
      return { ok: true, cal: cal, version: v, versionObj: v, basis: 'fixed', candidates: [v.version], warning: null };
    }
    const hit = pub.filter(function (v) { return covers(v, dateStr); });
    if (!hit.length) {
      return { ok: false, reason: 'no_effective_version', text: '日历「' + cal.name + '」在 ' + dateStr + ' 无生效版本（不猜测）' };
    }
    if (hit.length > 1) {
      const sorted = hit.slice().sort(function (a, b) { return (b.seq || 0) - (a.seq || 0); });
      return {
        ok: true, cal: cal, version: sorted[0].version, versionObj: sorted[0], basis: 'overlap_latest',
        candidates: hit.map(function (v) { return v.version; }),
        warning: '存量重叠：候选 ' + hit.map(function (v) { return v.version; }).join(' / ') + '，按正式发布序号取最新 ' + sorted[0].version
      };
    }
    return { ok: true, cal: cal, version: hit[0].version, versionObj: hit[0], basis: 'follow', candidates: [hit[0].version], warning: null };
  };

  /* 工作日判定：基础周一至周五，规则覆盖；命中版本与依据一并返回 */
  C.isWorkday = function (calId, dateStr, opts) {
    opts = opts || {};
    const r = C.resolve(calId, dateStr, opts.policy || 'follow', opts.fixedVersion);
    if (!r.ok) return { ok: false, reason: r.reason, text: r.text };
    const v = r.versionObj;
    const wd = A.weekday(dateStr);
    let isWorkday = wd >= 1 && wd <= 5;
    let basis = '基础规则：' + A.DOW[wd];
    let rule = null;
    (v.rules || []).forEach(function (x) {
      if (x.date === dateStr) { rule = x; isWorkday = !!x.isWorkday; basis = '日历规则：' + x.type + (x.note ? '（' + x.note + '）' : ''); }
    });
    if (r.cal.kind === 'simple_weekday') basis = '简易日历：' + A.DOW[wd] + '（不冒充法定日历）';
    return { ok: true, isWorkday: isWorkday, basis: basis, rule: rule, version: r.version, calId: calId, warning: r.warning, candidates: r.candidates };
  };

  /* 平台级排除（全局/企业例外），来自日历版本 */
  C.platformExcluded = function (calId, dateStr, opts) {
    opts = opts || {};
    const r = C.resolve(calId, dateStr, opts.policy || 'follow', opts.fixedVersion);
    if (!r.ok) return { ok: false, reason: r.reason, text: r.text };
    const ex = (r.versionObj.exclusions || []).find(function (e) { return dateStr >= e.from && dateStr <= e.to; });
    return { ok: true, excluded: !!ex, reason: ex ? ex.reason : '', version: r.version, range: ex || null };
  };

  C.nextWorkday = function (calId, dateStr, dir, opts) {
    let d = dateStr;
    for (let i = 0; i < 400; i++) {
      d = A.addDays(d, dir > 0 ? 1 : -1);
      const w = C.isWorkday(calId, d, opts);
      if (!w.ok) return { ok: false, reason: w.reason, text: w.text, date: d };
      if (w.isWorkday) return { ok: true, date: d, version: w.version, basis: w.basis };
    }
    return { ok: false, reason: 'search_limit', text: '搜索范围已限制在 400 天内', date: d };
  };

  C.addWorkdays = function (calId, dateStr, n, opts) {
    let d = dateStr;
    const dir = n >= 0 ? 1 : -1;
    let left = Math.abs(n);
    for (let i = 0; i < 800 && left > 0; i++) {
      d = A.addDays(d, dir);
      const w = C.isWorkday(calId, d, opts);
      if (!w.ok) return { ok: false, reason: w.reason, text: w.text, date: d };
      if (w.isWorkday) left--;
    }
    return { ok: true, date: d };
  };

  C.workdaysBetween = function (calId, from, to, opts) {
    let n = 0, d = from;
    for (let i = 0; i < 2000 && d < to; i++) {
      d = A.addDays(d, 1);
      const w = C.isWorkday(calId, d, opts);
      if (!w.ok) return { ok: false, reason: w.reason, text: w.text };
      if (w.isWorkday) n++;
    }
    return { ok: true, count: n };
  };

  /* 月度锚点：自然月末 / 工作月末 / 工作月末前 N 天 / 第 N 个工作日 / 倒数第 N 个工作日 */
  C.monthAnchor = function (calId, y, m, mode, n, opts) {
    opts = opts || {};
    const last = A.monthEnd(y, m);
    const calOpts = { policy: opts.policy || 'follow', fixedVersion: opts.fixedVersion };
    if (mode === 'day_of_month') {
      const day = Math.min(n || 1, A.daysInMonth(y, m));
      return { ok: true, date: A.dateStr(y, m, day), basis: '每月第 ' + (n || 1) + ' 日' };
    }
    if (mode === 'last_natural_day') return { ok: true, date: last, basis: '最后一个自然日' };
    // 以下均需日历
    const workdays = [];
    let d = A.dateStr(y, m, 1);
    for (let i = 0; i < 32 && d <= last; i++) {
      const w = C.isWorkday(calId, d, calOpts);
      if (!w.ok) return { ok: false, reason: w.reason, text: w.text, date: d };
      if (w.isWorkday) workdays.push({ date: d, version: w.version, basis: w.basis });
      d = A.addDays(d, 1);
    }
    if (!workdays.length) return { ok: false, reason: 'no_workday_in_month', text: y + '-' + A.pad(m) + ' 无工作日依据' };
    if (mode === 'last_workday') return { ok: true, date: workdays[workdays.length - 1].date, basis: '最后一个工作日', version: workdays[workdays.length - 1].version };
    if (mode === 'nth_workday') {
      const idx = (n || 1) - 1;
      if (idx >= workdays.length) return { ok: false, reason: 'anchor_not_exist', text: '该月第 ' + (n || 1) + ' 个工作日不存在' };
      return { ok: true, date: workdays[idx].date, basis: '第 ' + (n || 1) + ' 个工作日', version: workdays[idx].version };
    }
    if (mode === 'nth_workday_from_end') {
      const idx = workdays.length - (n || 1);
      if (idx < 0) return { ok: false, reason: 'anchor_not_exist', text: '该月倒数第 ' + (n || 1) + ' 个工作日不存在' };
      return { ok: true, date: workdays[idx].date, basis: '倒数第 ' + (n || 1) + ' 个工作日', version: workdays[idx].version };
    }
    if (mode === 'last_workday_minus') {
      const base = workdays[workdays.length - 1];
      const unit = opts.unit === 'natural' ? 'natural' : 'workday';
      if (unit === 'workday') {
        const r = C.addWorkdays(calId, base.date, -(n || 0), calOpts);
        if (!r.ok) return r;
        return { ok: true, date: r.date, basis: '最后一个工作日前 ' + (n || 0) + ' 个工作日', version: base.version };
      }
      const d2 = A.addDays(base.date, -(n || 0));
      return { ok: true, date: d2, basis: '最后一个工作日前 ' + (n || 0) + ' 个自然日', version: base.version };
    }
    return { ok: false, reason: 'unknown_mode', text: '未知月度锚点：' + mode };
  };

  /* ---------- 维护（仅隔离演示数据；发布后事实不可改，变更生成新版本） ---------- */
  C.addDraftVersion = function (calId, v) {
    const cal = C.get(calId);
    if (!cal) return { ok: false, reason: '日历不存在' };
    if (!v.version) return { ok: false, reason: '版本号必填' };
    if (cal.versions.some(function (x) { return x.version === v.version; })) return { ok: false, reason: '版本号已存在：' + v.version };
    if (!A.parseDate(v.effectiveFrom)) return { ok: false, reason: '生效起日格式应为 YYYY-MM-DD' };
    if (v.effectiveTo && !A.parseDate(v.effectiveTo)) return { ok: false, reason: '生效止日格式应为 YYYY-MM-DD' };
    if (v.effectiveTo && v.effectiveTo <= v.effectiveFrom) return { ok: false, reason: '生效区间应满足 起 ≤ 止（区间含起不含止）' };
    const maxSeq = cal.versions.reduce(function (a, x) { return Math.max(a, x.seq || 0); }, 0);
    const nv = {
      version: v.version, status: 'draft', seq: maxSeq + 1, publishedAt: null,
      effectiveFrom: v.effectiveFrom, effectiveTo: v.effectiveTo || null,
      rules: v.rules || [], exclusions: v.exclusions || [], note: v.note || ''
    };
    cal.versions.push(nv);
    A.audit('calendar_add_draft', 'calendar', calId, nv.version, { after: { effectiveFrom: nv.effectiveFrom, effectiveTo: nv.effectiveTo } });
    A.persist();
    return { ok: true, version: nv };
  };

  function overlaps(a, b) {
    const aTo = a.effectiveTo || '9999-12-31', bTo = b.effectiveTo || '9999-12-31';
    return a.effectiveFrom < bTo && b.effectiveFrom < aTo;
  }

  C.publishVersion = function (calId, version) {
    const cal = C.get(calId);
    if (!cal) return { ok: false, reason: '日历不存在' };
    const v = cal.versions.find(function (x) { return x.version === version; });
    if (!v) return { ok: false, reason: '版本不存在：' + version };
    if (v.status === 'published') return { ok: false, reason: '版本已发布' };
    const conflicts = published(cal).filter(function (x) { return overlaps(v, x); });
    if (conflicts.length) {
      return {
        ok: false, reason: 'overlap_blocked',
        text: '发布被阻止：与已发布版本区间重叠（同一天只允许一个生效版本）',
        conflicts: conflicts.map(function (x) { return x.version + ' [' + x.effectiveFrom + ', ' + (x.effectiveTo || '∞') + ')'; })
      };
    }
    v.status = 'published';
    v.publishedAt = new Date(A.now()).toISOString();
    A.audit('calendar_publish', 'calendar', calId, version, { after: { status: 'published' } });
    A.persist();
    A.emit('calendar');
    return { ok: true, version: v };
  };

  C.retireVersion = function (calId, version, reason) {
    const cal = C.get(calId);
    if (!cal) return { ok: false, reason: '日历不存在' };
    const v = cal.versions.find(function (x) { return x.version === version; });
    if (!v) return { ok: false, reason: '版本不存在：' + version };
    if (v.status !== 'published') return { ok: false, reason: '只有已发布版本可停用' };
    const refs = C.refs(calId, version);
    v.status = 'retired';
    v.retiredAt = new Date(A.now()).toISOString();
    v.retireReason = reason || '';
    A.audit('calendar_retire', 'calendar', calId, version, { reason: reason || '', before: { status: 'published' }, after: { status: 'retired' }, refs: refs.length });
    A.persist();
    A.emit('calendar');
    return { ok: true, refs: refs };
  };

  C.addRule = function (calId, version, rule) {
    const cal = C.get(calId);
    const v = cal && cal.versions.find(function (x) { return x.version === version; });
    if (!v) return { ok: false, reason: '版本不存在' };
    if (v.status === 'published') return { ok: false, reason: '已发布版本的事实不可改，请新建版本草稿' };
    if (!A.parseDate(rule.date)) return { ok: false, reason: '日期格式应为 YYYY-MM-DD' };
    if (v.rules.some(function (x) { return x.date === rule.date; })) return { ok: false, reason: '该日期已有规则：' + rule.date };
    v.rules.push({ date: rule.date, type: rule.type || 'company_holiday', isWorkday: !!rule.isWorkday, note: rule.note || '', source: rule.source || 'manual' });
    A.audit('calendar_add_rule', 'calendar', calId, version, { after: rule });
    A.persist();
    A.emit('calendar');
    return { ok: true };
  };

  C.removeRule = function (calId, version, date) {
    const cal = C.get(calId);
    const v = cal && cal.versions.find(function (x) { return x.version === version; });
    if (!v) return { ok: false, reason: '版本不存在' };
    if (v.status === 'published') return { ok: false, reason: '已发布版本的事实不可改，请新建版本草稿' };
    const before = v.rules.length;
    v.rules = v.rules.filter(function (x) { return x.date !== date; });
    if (v.rules.length === before) return { ok: false, reason: '未找到该日期规则' };
    A.audit('calendar_remove_rule', 'calendar', calId, version, { before: { date: date } });
    A.persist();
    A.emit('calendar');
    return { ok: true };
  };

  C.addExclusion = function (calId, version, ex) {
    const cal = C.get(calId);
    const v = cal && cal.versions.find(function (x) { return x.version === version; });
    if (!v) return { ok: false, reason: '版本不存在' };
    if (v.status === 'published') return { ok: false, reason: '已发布版本的事实不可改，请新建版本草稿' };
    if (!A.parseDate(ex.from) || !A.parseDate(ex.to)) return { ok: false, reason: '日期格式应为 YYYY-MM-DD' };
    if (ex.to < ex.from) return { ok: false, reason: '止日不得早于起日' };
    v.exclusions.push({ from: ex.from, to: ex.to, reason: ex.reason || '' });
    A.audit('calendar_add_exclusion', 'calendar', calId, version, { after: ex });
    A.persist();
    A.emit('calendar');
    return { ok: true };
  };

  C.removeExclusion = function (calId, version, idx) {
    const cal = C.get(calId);
    const v = cal && cal.versions.find(function (x) { return x.version === version; });
    if (!v) return { ok: false, reason: '版本不存在' };
    if (v.status === 'published') return { ok: false, reason: '已发布版本的事实不可改，请新建版本草稿' };
    const before = v.exclusions[idx];
    if (!before) return { ok: false, reason: '未找到该排除项' };
    v.exclusions.splice(idx, 1);
    A.audit('calendar_remove_exclusion', 'calendar', calId, version, { before: before });
    A.persist();
    A.emit('calendar');
    return { ok: true };
  };

  /* 供页面展示：某日历版本被哪些任务触发器引用 */
  C.refs = function (calId, version) {
    const out = [];
    (A.state.tasks || []).forEach(function (t) {
      (t.triggers || []).forEach(function (g) {
        const ref = g.calendarRef;
        if (!ref || ref.calendarId !== calId) return;
        if (version && ref.policy === 'fixed' && ref.fixedVersion !== version) return;
        out.push({ taskId: t.id, taskName: t.name, triggerId: g.id, triggerName: g.name, policy: ref.policy, fixedVersion: ref.fixedVersion || '' });
      });
    });
    return out;
  };
})();
