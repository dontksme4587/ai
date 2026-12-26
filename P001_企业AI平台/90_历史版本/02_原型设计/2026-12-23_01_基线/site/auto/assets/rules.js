/* 自动化任务管理 · 四菜单交互原型 v1.0 · 调度规则与预览
 * 依据 05、06、06B：触发器、生效期限、固定间隔锚点、周期、月末与工作日、窗口、排除、时区、高级 Cron；
 * 预览最多五次「实际有效期次」，可展开命中版本与跳过、顺延依据；缺失日历不猜测（挂起）；
 * 不支持的表达式明确提示，不生成假结果。预览与排期共用同一计算逻辑。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const R = (A.rules = {});

  R.MODES_NEED_WORKDAY = ['last_workday', 'last_workday_minus', 'nth_workday', 'nth_workday_from_end'];

  R.needsCalendar = function (trigger) {
    if (!trigger) return false;
    if (trigger.type === 'workday') return true;
    if (trigger.requireWorkday) return true;
    if (trigger.type === 'monthly' && R.MODES_NEED_WORKDAY.indexOf(trigger.spec && trigger.spec.mode) >= 0) return true;
    return !!trigger.calendarRef;
  };
  R.needsWorkday = function (trigger) {
    if (!trigger) return false;
    if (trigger.type === 'workday' || trigger.requireWorkday) return true;
    return trigger.type === 'monthly' && R.MODES_NEED_WORKDAY.indexOf(trigger.spec && trigger.spec.mode) >= 0;
  };

  R.defaultTrigger = function (type, tz) {
    const t = {
      id: A.uid('trg'), name: '', enabled: true, type: type || 'daily',
      spec: {}, tz: tz || A.DEFAULT_TZ,
      effectiveFrom: '', effectiveTo: '',
      calendarRef: null, requireWorkday: false,
      window: null, exclusions: [],
      missPolicy: 'skip', delayTarget: 'next_workday_window_start',
      anchor: { type: 'created_at', at: null },
      conflictPolicy: 'queue', queueLimit: 3, queueTimeoutSec: 600, maxParallel: 1,
      manualBypassCalendar: true
    };
    if (type === 'cron') t.spec = { expr: '0 8 * * 1-5' };
    if (type === 'daily' || type === 'workday') t.spec = { at: '08:00' };
    if (type === 'weekly') t.spec = { weekdays: [1, 2, 3, 4, 5], at: '08:00' };
    if (type === 'monthly') t.spec = { mode: 'last_workday', n: 1, unit: 'workday', at: '08:00' };
    if (type === 'interval') t.spec = { everyMinutes: 60 };
    if (type === 'once') t.spec = { datetime: '' };
    if (type === 'event') t.spec = { eventName: '' };
    if (type === 'condition') t.spec = { expr: '' };
    if (type === 'api') t.spec = { endpointHint: '' };
    return t;
  };

  /* ---------- Cron（仅支持明确子集；不支持的写法直接报错，不生成假结果） ---------- */
  R.cronParse = function (expr) {
    const raw = String(expr || '').trim();
    if (!raw) return { ok: false, error: 'Cron 表达式为空' };
    const parts = raw.split(/\s+/);
    if (parts.length !== 5) {
      return { ok: false, error: '仅支持 5 段 Cron（分 时 日 月 周）；当前 ' + parts.length + ' 段，不生成结果' };
    }
    const bad = parts.filter(function (p) { return /[?LW#C]/.test(p) || /[A-Za-z]/.test(p); });
    if (bad.length) {
      return { ok: false, error: '不支持的写法：' + bad.join(' ') + '（不支持 ? L W # 与名称写法），不生成结果' };
    }
    const ranges = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
    const names = ['分', '时', '日', '月', '周'];
    const sets = [];
    for (let i = 0; i < 5; i++) {
      const set = new Set();
      const tokens = parts[i].split(',');
      for (let t = 0; t < tokens.length; t++) {
        const tok = tokens[t];
        const m = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(tok);
        if (!m) return { ok: false, error: '第 ' + (i + 1) + ' 段（' + names[i] + '）无法解析：' + tok };
        let lo, hi;
        if (m[1] === '*') { lo = ranges[i][0]; hi = ranges[i][1]; }
        else if (m[1].indexOf('-') >= 0) {
          const ab = m[1].split('-');
          lo = +ab[0]; hi = +ab[1];
        } else { lo = +m[1]; hi = m[2] ? ranges[i][1] : +m[1]; }
        const step = m[2] ? +m[2] : 1;
        if (step < 1) return { ok: false, error: '第 ' + (i + 1) + ' 段步长必须 ≥1：' + tok };
        if (lo < ranges[i][0] || hi > ranges[i][1] || lo > hi) {
          return { ok: false, error: '第 ' + (i + 1) + ' 段（' + names[i] + '）超出范围 ' + ranges[i][0] + '-' + ranges[i][1] + '：' + tok };
        }
        for (let v = lo; v <= hi; v += step) set.add(v === 7 && i === 4 ? 0 : v);
      }
      sets.push(set);
    }
    const arr = sets.map(function (s) { return Array.from(s).sort(function (a, b) { return a - b; }); });
    return {
      ok: true, expr: raw,
      minute: arr[0], hour: arr[1], dom: arr[2], month: arr[3], dow: arr[4],
      domRestricted: parts[2] !== '*', dowRestricted: parts[4] !== '*',
      bothRestricted: parts[2] !== '*' && parts[4] !== '*'
    };
  };

  /* ---------- 校验 ---------- */
  R.validate = function (trigger) {
    const errors = [], warnings = [];
    if (!trigger) return { ok: false, errors: ['触发器为空'], warnings: warnings };
    if (!trigger.name) errors.push('触发器名称必填');
    if (A.ENUM.triggerType.every(function (x) { return x.v !== trigger.type; })) errors.push('未知触发类型：' + trigger.type);
    if (A.TZ_LIST.indexOf(trigger.tz) < 0) errors.push('时区必须是明确列出的时区（不静默使用主机时区）：' + trigger.tz);
    const sp = trigger.spec || {};
    const at = sp.at ? A.parseTime(sp.at) : null;
    if (['daily', 'weekly', 'monthly', 'workday'].indexOf(trigger.type) >= 0 && !at) errors.push('执行时刻格式应为 HH:MM');
    if (trigger.type === 'weekly') {
      const wd = sp.weekdays || [];
      if (!wd.length) errors.push('每周至少选择一天');
      if (wd.some(function (d) { return !(d >= 0 && d <= 6); })) errors.push('星期取值应为 0-6');
    }
    if (trigger.type === 'monthly') {
      if (A.ENUM.monthlyMode.every(function (x) { return x.v !== sp.mode; })) errors.push('未知月度锚点：' + sp.mode);
      if (['day_of_month', 'nth_workday', 'nth_workday_from_end', 'last_workday_minus'].indexOf(sp.mode) >= 0 && !(sp.n >= 1)) {
        errors.push('该月度锚点需要 N ≥ 1');
      }
      if (R.MODES_NEED_WORKDAY.indexOf(sp.mode) >= 0 && !(trigger.calendarRef && trigger.calendarRef.calendarId)) {
        warnings.push('该锚点需要工作日依据但未引用日历：可存草稿，受影响排期将挂起，不会猜测');
      }
    }
    if (trigger.type === 'cron') {
      const c = R.cronParse(sp.expr);
      if (!c.ok) errors.push(c.error);
      else if (c.minute.length * c.hour.length > 200) warnings.push('该 Cron 每天候选超过 200 次，排期与预览将按上限截断');
    }
    if (trigger.type === 'interval') {
      if (!(sp.everyMinutes >= 1)) errors.push('固定间隔需要 everyMinutes ≥ 1');
      const at2 = (trigger.anchor && trigger.anchor.type) || 'created_at';
      if (A.ENUM.anchorType.every(function (x) { return x.v !== at2; })) errors.push('未知锚点类型：' + at2);
      if (at2 === 'last_run') warnings.push('锚点为「上次实际完成」：后续时刻只能估算，缺少上次完成时间时不生成候选');
    }
    if (trigger.type === 'once' && !A.parseDateTime(sp.datetime)) errors.push('单次触发的日期时间格式应为 YYYY-MM-DD HH:MM');
    if (trigger.window) {
      const ws = A.parseTime(trigger.window.start), we = A.parseTime(trigger.window.end);
      if (!ws || !we) errors.push('执行窗口格式应为 HH:MM');
      else if (ws.H * 60 + ws.M > we.H * 60 + we.M) errors.push('执行窗口起点不得晚于终点');
    }
    if (trigger.effectiveFrom && !A.parseDate(trigger.effectiveFrom)) errors.push('生效起日格式应为 YYYY-MM-DD');
    if (trigger.effectiveTo && !A.parseDate(trigger.effectiveTo)) errors.push('生效止日格式应为 YYYY-MM-DD');
    if (trigger.effectiveFrom && trigger.effectiveTo && trigger.effectiveTo < trigger.effectiveFrom) errors.push('生效止日不得早于起日');
    (trigger.exclusions || []).forEach(function (d) { if (!A.parseDate(d)) errors.push('任务排除日期格式错误：' + d); });
    if (trigger.calendarRef) {
      const cal = A.cal.get(trigger.calendarRef.calendarId);
      if (!cal) errors.push('引用的日历不存在：' + trigger.calendarRef.calendarId);
      if (['follow', 'fixed'].indexOf(trigger.calendarRef.policy) < 0) errors.push('日历版本策略应为 follow 或 fixed');
      if (trigger.calendarRef.policy === 'fixed' && !trigger.calendarRef.fixedVersion) errors.push('固定版本策略必须指定版本号');
    }
    if (['skip', 'delay'].indexOf(trigger.missPolicy) < 0) errors.push('处置策略应为 skip 或 delay');
    if (A.ENUM.delayTarget.every(function (x) { return x.v !== trigger.delayTarget; })) errors.push('未知顺延目标：' + trigger.delayTarget);
    if (A.ENUM.conflictPolicy.every(function (x) { return x.v !== trigger.conflictPolicy; })) errors.push('未知冲突策略：' + trigger.conflictPolicy);
    if (!(trigger.maxParallel >= 1)) errors.push('最大并发数应 ≥ 1');
    if (!(trigger.queueLimit >= 0)) errors.push('排队上限应 ≥ 0');
    if (trigger.type === 'workday' && !(trigger.calendarRef && trigger.calendarRef.calendarId)) {
      warnings.push('工作日规则需要日历依据：未引用日历时排期将挂起，不会用周一至周五冒充法定日历');
    }
    return { ok: !errors.length, errors: errors, warnings: warnings };
  };

  R.describe = function (trigger) {
    const sp = trigger.spec || {};
    const tz = trigger.tz;
    switch (trigger.type) {
      case 'cron': return 'Cron ' + sp.expr + '（' + tz + '）';
      case 'daily': return '每日 ' + sp.at + '（' + tz + '）';
      case 'weekly': return '每周 ' + (sp.weekdays || []).map(function (d) { return A.DOW[d]; }).join('、') + ' ' + sp.at;
      case 'monthly': {
        const m = A.label('monthlyMode', sp.mode);
        const n = ['day_of_month', 'nth_workday', 'nth_workday_from_end', 'last_workday_minus'].indexOf(sp.mode) >= 0 ? ' N=' + sp.n : '';
        const u = sp.mode === 'last_workday_minus' ? '（' + (sp.unit === 'natural' ? '自然日' : '工作日') + '）' : '';
        return '每月 ' + m + n + u + ' ' + sp.at;
      }
      case 'workday': return '每个工作日 ' + sp.at;
      case 'interval': {
        const a = A.label('anchorType', (trigger.anchor && trigger.anchor.type) || 'created_at');
        return '每 ' + sp.everyMinutes + ' 分钟（锚点：' + a + '）';
      }
      case 'once': return '单次 ' + sp.datetime;
      case 'manual': return '手动触发';
      case 'event': return '事件：' + (sp.eventName || '—');
      case 'condition': return '条件：' + (sp.expr || '—');
      case 'api': return '接口触发（需认证、限流与幂等）';
    }
    return trigger.type;
  };

  /* ---------- 窗口 ---------- */
  function checkWindow(ms, win, tz) {
    if (!win) return { ok: true, text: '未配置窗口（不裁剪）' };
    const ws = A.parseTime(win.start), we = A.parseTime(win.end);
    if (!ws || !we) return { ok: false, text: '窗口格式错误' };
    const p = A.parts(ms, tz);
    const m = p.H * 60 + p.M, a = ws.H * 60 + ws.M, b = we.H * 60 + we.M;
    const cur = A.pad(p.H) + ':' + A.pad(p.M);
    if (a > b) return { ok: false, text: '窗口起止颠倒' };
    if (m < a) return { ok: false, text: '候选 ' + cur + ' 早于窗口起点 ' + win.start };
    if (m > b) return { ok: false, text: '候选 ' + cur + ' 晚于窗口终点 ' + win.end };
    return { ok: true, text: '命中窗口 ' + win.start + '–' + win.end };
  }

  function effRange(ctx) {
    return {
      from: ctx.trigger.effectiveFrom || (ctx.task && ctx.task.effectiveFrom) || '',
      to: ctx.trigger.effectiveTo || (ctx.task && ctx.task.effectiveTo) || ''
    };
  }
  function taskExclusions(ctx) {
    return (ctx.trigger.exclusions || []).concat((ctx.task && ctx.task.exclusions) || []);
  }

  function nextValidDay(dateStr, ctx, includeSame) {
    let d = includeSame ? dateStr : A.addDays(dateStr, 1);
    for (let i = 0; i < 60; i++) {
      if (ctx.calId) {
        const cal = A.cal.get(ctx.calId);
        const calTz = (cal && cal.tz) || ctx.tz;
        const r = A.cal.resolve(ctx.calId, d, ctx.calOpts.policy, ctx.calOpts.fixedVersion);
        if (!r.ok) return { err: '落点 ' + d + ' 日历依据缺失：' + r.text };
        const ex = A.cal.platformExcluded(ctx.calId, d, ctx.calOpts);
        if (ex.ok && ex.excluded) { d = A.addDays(d, 1); continue; }
        if (ctx.needWorkday) {
          const w = A.cal.isWorkday(ctx.calId, d, ctx.calOpts);
          if (!w.ok) return { err: '落点 ' + d + ' 工作日依据缺失：' + w.text };
          if (!w.isWorkday) { d = A.addDays(d, 1); continue; }
        }
        void calTz;
      } else if (ctx.needWorkday) {
        return { err: '需要工作日依据但未引用日历（不猜测）' };
      }
      if (taskExclusions(ctx).indexOf(d) >= 0) { d = A.addDays(d, 1); continue; }
      return { date: d };
    }
    return { err: '顺延搜索超过 60 天' };
  }

  function delayTargetMs(c, ctx, cause) {
    const tz = ctx.tz, trig = ctx.trigger;
    const win = trig.window;
    const ws = win ? A.parseTime(win.start) : { H: 0, M: 0 };
    const we = win ? A.parseTime(win.end) : { H: 23, M: 59 };
    const wsMin = ws.H * 60 + ws.M, weMin = we.H * 60 + we.M;
    const p = A.parts(c.ms, tz);
    const cMin = p.H * 60 + p.M;
    const dateStr = A.dateStr(p.y, p.m, p.d);
    let day, timeMin, how;
    if (cause === 'out_of_window' && cMin < wsMin && trig.delayTarget === 'nearest_in_window') {
      day = dateStr; timeMin = wsMin; how = '当日窗口起点（窗口内最近点）';
    } else {
      const nv = nextValidDay(dateStr, ctx, false);
      if (nv.err) return { err: nv.err };
      day = nv.date;
      if (trig.delayTarget === 'nearest_in_window' && cMin >= wsMin && cMin <= weMin) {
        timeMin = cMin; how = '下一有效日同一时刻（窗口内最近点）';
      } else {
        timeMin = wsMin;
        how = trig.delayTarget === 'nearest_in_window' ? '下一有效日窗口起点（原时刻不在窗口内）' : '下一有效日窗口起点';
      }
    }
    const d = A.parseDate(day);
    const L = { y: d.y, m: d.m, d: d.d, H: Math.floor(timeMin / 60), M: timeMin % 60, S: 0 };
    const u = A.fromLocal(tz, L);
    if (u.kind === 'gap') return { err: '顺延落点 ' + day + ' ' + A.pad(L.H) + ':' + A.pad(L.M) + ' 为夏令时缺失时刻' };
    return { ms: u.utc, how: how, day: day, ambiguous: u.kind === 'ambiguous' };
  }

  function revalidate(ms, ctx) {
    const tz = ctx.tz;
    const dateStr = A.fmtDate(ms, tz);
    const er = effRange(ctx);
    if (er.from && dateStr < er.from) return { ok: false, text: '落点早于生效起日 ' + er.from };
    if (er.to && dateStr > er.to) return { ok: false, text: '顺延越过生效期限 ' + er.to + '（不得越过期限）' };
    let calInfo = null;
    if (ctx.calId) {
      const cal = A.cal.get(ctx.calId);
      const calTz = (cal && cal.tz) || tz;
      const calDate = A.fmtDate(ms, calTz);
      const r = A.cal.resolve(ctx.calId, calDate, ctx.calOpts.policy, ctx.calOpts.fixedVersion);
      if (!r.ok) return { ok: false, text: '落点日历依据缺失：' + r.text };
      calInfo = {
        calId: ctx.calId, calName: r.cal.name, version: r.version, basis: r.basis,
        candidates: r.candidates, warning: r.warning, calDate: calDate, calTz: calTz
      };
      const ex = A.cal.platformExcluded(ctx.calId, calDate, ctx.calOpts);
      if (ex.ok && ex.excluded) return { ok: false, text: '落点命中平台排除：' + ex.reason };
      if (ctx.needWorkday) {
        const w = A.cal.isWorkday(ctx.calId, calDate, ctx.calOpts);
        if (!w.ok) return { ok: false, text: '落点工作日依据缺失：' + w.text };
        if (!w.isWorkday) return { ok: false, text: '落点 ' + calDate + ' 非工作日' };
      }
    } else if (ctx.needWorkday) {
      return { ok: false, text: '需要工作日依据但未引用日历（不猜测）' };
    }
    if (taskExclusions(ctx).indexOf(dateStr) >= 0) return { ok: false, text: '落点命中任务排除日期 ' + dateStr };
    const w = checkWindow(ms, ctx.trigger.window, tz);
    if (!w.ok) return { ok: false, text: '落点仍在窗口外：' + w.text };
    return { ok: true, text: '落点日历版本 ' + (calInfo ? calInfo.version : '—') + '、有效期、排除与窗口复核通过', calInfo: calInfo };
  }

  function buildItem(c, ctx, calInfo, chain, adjustedMs, delay) {
    return {
      phaseKey: ctx.task.id + '|' + ctx.trigger.id + '|' + c.ms,
      taskId: ctx.task.id, triggerId: ctx.trigger.id, triggerName: ctx.trigger.name,
      originalPlannedMs: c.ms,
      adjustedPlannedMs: adjustedMs,
      delayed: !!delay,
      delayInfo: delay || null,
      calendar: calInfo || null,
      chain: chain,
      estimated: !!c.estimated,
      src: c.src
    };
  }

  function tryDelay(c, ctx, cause, chain) {
    const trig = ctx.trigger;
    if (trig.missPolicy !== 'delay') {
      chain.push({ s: 'info', t: '处置策略：跳过（未配置顺延）' });
      return null;
    }
    const tgt = delayTargetMs(c, ctx, cause);
    if (tgt.err) { chain.push({ s: 'skip', t: '顺延失败：' + tgt.err }); return null; }
    chain.push({ s: 'info', t: '处置策略：顺延 → ' + tgt.how + '，落点 ' + A.fmt(tgt.ms, ctx.tz) });
    if (tgt.ambiguous) chain.push({ s: 'info', t: '落点为夏令时重复时刻：取首次出现' });
    const re = revalidate(tgt.ms, ctx);
    if (!re.ok) { chain.push({ s: 'skip', t: '顺延落点复核未通过：' + re.text }); return null; }
    chain.push({ s: 'hit', t: '顺延落点复核：' + re.text });
    return {
      state: 'effective',
      item: buildItem(c, ctx, re.calInfo, chain, tgt.ms, { cause: cause, target: trig.delayTarget, how: tgt.how })
    };
  }

  function evaluate(c, ctx) {
    const tz = ctx.tz, trig = ctx.trigger;
    const chain = [];
    chain.push({ s: 'info', t: '候选生成：' + c.src + ' → ' + A.fmt(c.ms, tz) + '（任务时区 ' + tz + '）' });
    if (c.estimated) chain.push({ s: 'info', t: '锚点为「上次实际完成」：后续时刻为估算，非确定计划' });
    if (c.ambiguous) chain.push({ s: 'info', t: '夏令时重复时刻：取首次出现并留痕' });
    if (c.dstGap) {
      chain.push({ s: 'skip', t: '该本地时刻在时区 ' + tz + ' 不存在（夏令时缺失）→ 跳过，不猜测' });
      return { state: 'skipped', entry: { ms: c.ms, reason: 'dst_gap', text: '夏令时缺失时刻', chain: chain } };
    }
    const dateStr = A.fmtDate(c.ms, tz);
    const er = effRange(ctx);
    if (er.from && dateStr < er.from) {
      chain.push({ s: 'skip', t: '生效期限：' + dateStr + ' 早于生效起日 ' + er.from + ' → 不生成' });
      return { state: 'skipped', entry: { ms: c.ms, reason: 'out_of_effective_period', text: '早于生效起日', chain: chain } };
    }
    if (er.to && dateStr > er.to) {
      chain.push({ s: 'skip', t: '生效期限：' + dateStr + ' 晚于生效止日 ' + er.to + ' → 不生成（超出任务生效期不重跑）' });
      return { state: 'skipped', entry: { ms: c.ms, reason: 'out_of_effective_period', text: '超出生效期限', chain: chain } };
    }
    chain.push({ s: 'hit', t: '生效期限：命中' + (er.from || er.to ? '（' + (er.from || '—') + ' ~ ' + (er.to || '—') + '）' : '（未限制）') });

    let calInfo = null;
    if (ctx.calId) {
      const cal = A.cal.get(ctx.calId);
      const calTz = (cal && cal.tz) || tz;
      const calDate = A.fmtDate(c.ms, calTz);
      const r = A.cal.resolve(ctx.calId, calDate, ctx.calOpts.policy, ctx.calOpts.fixedVersion);
      if (!r.ok) {
        chain.push({ s: 'block', t: '日历解析失败：' + r.text + ' → 挂起（不猜测）' });
        return { state: 'suspended', entry: { ms: c.ms, date: calDate, reason: r.reason, text: r.text, chain: chain } };
      }
      calInfo = {
        calId: ctx.calId, calName: r.cal.name, version: r.version, basis: r.basis,
        candidates: r.candidates, warning: r.warning, calDate: calDate, calTz: calTz
      };
      chain.push({
        s: 'hit',
        t: '日历解析：' + r.cal.name + ' 版本 ' + r.version + '（' +
          (r.basis === 'fixed' ? '固定版本' : r.basis === 'overlap_latest' ? '存量重叠取最新' : '跟随目标日期生效版本') +
          '，日历日期 ' + calDate + '，时区 ' + calTz + '）'
      });
      if (r.warning) chain.push({ s: 'skip', t: '告警：' + r.warning });
      const ex = A.cal.platformExcluded(ctx.calId, calDate, ctx.calOpts);
      if (ex.ok && ex.excluded) {
        chain.push({ s: 'skip', t: '平台排除：命中「' + ex.reason + '」（' + ex.range.from + ' ~ ' + ex.range.to + '）' });
        const d = tryDelay(c, ctx, 'platform_exclusion', chain);
        if (d) return d;
        return { state: 'skipped', entry: { ms: c.ms, reason: 'platform_exclusion', text: ex.reason, chain: chain } };
      }
      chain.push({ s: 'hit', t: '平台排除：未命中' });
      if (ctx.needWorkday) {
        const w = A.cal.isWorkday(ctx.calId, calDate, ctx.calOpts);
        if (!w.ok) {
          chain.push({ s: 'block', t: '工作日判定失败：' + w.text + ' → 挂起' });
          return { state: 'suspended', entry: { ms: c.ms, date: calDate, reason: w.reason, text: w.text, chain: chain } };
        }
        if (!w.isWorkday) {
          chain.push({ s: 'skip', t: '工作日判定：' + calDate + ' 非工作日（' + w.basis + '）' });
          const d = tryDelay(c, ctx, 'non_workday', chain);
          if (d) return d;
          return { state: 'skipped', entry: { ms: c.ms, reason: 'non_workday', text: '非工作日', chain: chain } };
        }
        chain.push({ s: 'hit', t: '工作日判定：' + calDate + ' 为工作日（' + w.basis + '）' });
      }
    } else if (ctx.needWorkday) {
      chain.push({ s: 'block', t: '需要工作日依据但未引用日历 → 挂起（不猜测）' });
      return { state: 'suspended', entry: { ms: c.ms, date: dateStr, reason: 'workday_calendar_missing', text: '需要工作日依据但未引用日历', chain: chain } };
    }

    if (taskExclusions(ctx).indexOf(dateStr) >= 0) {
      chain.push({ s: 'skip', t: '任务排除：' + dateStr + ' 在任务/触发器排除日期中' });
      const d = tryDelay(c, ctx, 'task_exclusion', chain);
      if (d) return d;
      return { state: 'skipped', entry: { ms: c.ms, reason: 'task_exclusion', text: '任务排除日期', chain: chain } };
    }
    chain.push({ s: 'hit', t: '任务排除：未命中' });

    const w = checkWindow(c.ms, trig.window, tz);
    if (!w.ok) {
      chain.push({ s: 'skip', t: '执行窗口：' + w.text });
      const d = tryDelay(c, ctx, 'out_of_window', chain);
      if (d) return d;
      return { state: 'skipped', entry: { ms: c.ms, reason: 'out_of_window', text: w.text, chain: chain } };
    }
    chain.push({ s: 'hit', t: '执行窗口：' + w.text });

    if (ctx.pausedFrom !== null && ctx.pausedFrom !== undefined && c.ms >= ctx.pausedFrom && c.ms < ctx.pausedTo) {
      chain.push({ s: 'skip', t: '人工暂停期间：标记暂停未执行（暂停只阻止新启动）' });
      return { state: 'skipped', entry: { ms: c.ms, reason: 'paused', text: '暂停未执行', chain: chain, state: 'paused_missed' } };
    }
    chain.push({ s: 'hit', t: '结果：形成计划期次' });
    return { state: 'effective', item: buildItem(c, ctx, calInfo, chain, c.ms, null) };
  }

  /* ---------- 候选生成（按天推进，边生成边判定） ---------- */
  function dayCandidates(d, ctx, fromMs, toMs, res, monthsDone) {
    const trig = ctx.trigger, sp = trig.spec || {}, tz = ctx.tz;
    const out = [];
    const dp = A.parseDate(d);
    const at = sp.at ? A.parseTime(sp.at) : { H: 0, M: 0, S: 0 };
    function pushLocal(H, M, src) {
      const u = A.fromLocal(tz, { y: dp.y, m: dp.m, d: dp.d, H: H, M: M, S: 0 });
      if (u.kind === 'gap') { out.push({ ms: Date.UTC(dp.y, dp.m - 1, dp.d, H, M, 0), src: src, dstGap: true }); return; }
      out.push({ ms: u.utc, src: src, ambiguous: u.kind === 'ambiguous' });
    }
    if (trig.type === 'daily') pushLocal(at.H, at.M, '每日 ' + sp.at);
    else if (trig.type === 'workday') pushLocal(at.H, at.M, '工作日规则 ' + sp.at);
    else if (trig.type === 'weekly') {
      if ((sp.weekdays || []).indexOf(A.weekday(d)) >= 0) pushLocal(at.H, at.M, '每周 ' + A.DOW[A.weekday(d)] + ' ' + sp.at);
    } else if (trig.type === 'monthly') {
      const key = dp.y + '-' + A.pad(dp.m);
      if (!monthsDone[key]) {
        monthsDone[key] = true;
        if (R.MODES_NEED_WORKDAY.indexOf(sp.mode) >= 0 && !ctx.calId) {
          res.suspended.push({
            ms: null, date: key, reason: 'workday_calendar_missing',
            text: key + ' 的月度锚点需要工作日依据但未引用日历 → 挂起（不猜测）',
            chain: [{ s: 'block', t: '月度锚点「' + A.label('monthlyMode', sp.mode) + '」需要工作日依据，未引用日历' }]
          });
        } else {
          const an = A.cal.monthAnchor(ctx.calId, dp.y, dp.m, sp.mode, sp.n, {
            policy: ctx.calOpts ? ctx.calOpts.policy : 'follow',
            fixedVersion: ctx.calOpts ? ctx.calOpts.fixedVersion : undefined,
            unit: sp.unit
          });
          if (!an.ok) {
            res.suspended.push({ ms: null, date: key, reason: an.reason, text: key + ' 锚点无法解析：' + an.text, chain: [{ s: 'block', t: an.text }] });
          } else {
            const ap = A.parseDate(an.date);
            const u = A.fromLocal(tz, { y: ap.y, m: ap.m, d: ap.d, H: at.H, M: at.M, S: 0 });
            if (u.kind === 'gap') out.push({ ms: Date.UTC(ap.y, ap.m - 1, ap.d, at.H, at.M, 0), src: '每月 ' + an.basis, dstGap: true });
            else out.push({ ms: u.utc, src: '每月 ' + an.basis + ' ' + sp.at, ambiguous: u.kind === 'ambiguous' });
          }
        }
      }
    } else if (trig.type === 'cron') {
      const c = ctx.cron;
      if (c) {
        const month = dp.m, dom = dp.d, dow = A.weekday(d);
        let dayOk = true;
        if (c.month.indexOf(month) < 0) dayOk = false;
        else if (c.domRestricted && c.dowRestricted) dayOk = c.dom.indexOf(dom) >= 0 || c.dow.indexOf(dow) >= 0;
        else if (c.domRestricted) dayOk = c.dom.indexOf(dom) >= 0;
        else if (c.dowRestricted) dayOk = c.dow.indexOf(dow) >= 0;
        if (dayOk) {
          c.hour.forEach(function (h) {
            c.minute.forEach(function (mi) { pushLocal(h, mi, 'Cron ' + c.expr); });
          });
        }
      }
    } else if (trig.type === 'interval') {
      const every = (sp.everyMinutes || 60) * 60000;
      const atype = (trig.anchor && trig.anchor.type) || 'created_at';
      if (atype === 'created_at') {
        const anchorMs = (trig.anchor && trig.anchor.at) || (ctx.task && ctx.task.createdAtMs) || fromMs;
        let k = Math.ceil((fromMs - anchorMs) / every);
        if (k < 0) k = 0;
        for (let ms = anchorMs + k * every; ms <= toMs; ms += every) {
          out.push({ ms: ms, src: '固定间隔每 ' + sp.everyMinutes + ' 分钟（锚点=创建时间）' });
        }
      } else if (atype === 'day_start') {
        const u = A.fromLocal(tz, { y: dp.y, m: dp.m, d: dp.d, H: 0, M: 0, S: 0 });
        if (u.kind !== 'gap') {
          for (let ms = u.utc; ms < u.utc + 86400000 && ms <= toMs; ms += every) {
            if (ms >= fromMs) out.push({ ms: ms, src: '固定间隔每 ' + sp.everyMinutes + ' 分钟（锚点=自然日零点）' });
          }
        }
      } else if (atype === 'last_run') {
        if (!ctx.lastRunMs) {
          if (!res.notes.some(function (n) { return n.indexOf('上次实际完成') >= 0; })) {
            res.notes.push('固定间隔锚点为「上次实际完成」：缺少上次完成时间，不生成候选（后续时刻只能估算，不猜测）');
          }
        } else {
          for (let ms = ctx.lastRunMs + every; ms <= toMs; ms += every) {
            if (ms >= fromMs) out.push({ ms: ms, src: '固定间隔每 ' + sp.everyMinutes + ' 分钟（锚点=上次实际完成）', estimated: true });
          }
        }
      }
    }
    return out;
  }

  /* ---------- 主入口：计算期次 ---------- */
  /* opts: { fromMs, toMs, limit, lastRunMs, ignoreStatus, maxEval } */
  R.compute = function (task, trigger, opts) {
    opts = opts || {};
    const res = { ok: true, error: '', blocked: '', items: [], skipped: [], suspended: [], notes: [] };
    const v = R.validate(trigger);
    if (!v.ok) { res.ok = false; res.error = v.errors.join('；'); return res; }
    v.warnings.forEach(function (w) { res.notes.push('校验提示：' + w); });
    const tz = trigger.tz;
    if (!opts.ignoreStatus) {
      if (task && ['draft', 'disabled', 'closed'].indexOf(task.status) >= 0) {
        res.blocked = '任务未启用（' + A.label('taskStatus', task.status) + '）：不生成新期次';
        return res;
      }
      if (trigger.enabled === false) { res.blocked = '触发器已停用：不生成新期次'; return res; }
    }
    const fromMs = opts.fromMs;
    const toMs = opts.toMs;
    const limit = opts.limit || 0;
    const ctx = {
      task: task, trigger: trigger, tz: tz,
      lastRunMs: opts.lastRunMs || null,
      calId: trigger.calendarRef ? trigger.calendarRef.calendarId : null,
      calOpts: trigger.calendarRef ? { policy: trigger.calendarRef.policy || 'follow', fixedVersion: trigger.calendarRef.fixedVersion } : null,
      needWorkday: R.needsWorkday(trigger),
      pausedFrom: task && task.pause ? task.pause.fromMs : null,
      pausedTo: task && task.pause ? (task.pause.toMs === null || task.pause.toMs === undefined ? Infinity : task.pause.toMs) : null,
      cron: trigger.type === 'cron' ? R.cronParse(trigger.spec.expr) : null
    };
    if (trigger.type === 'cron' && ctx.cron && !ctx.cron.ok) { res.ok = false; res.error = ctx.cron.error; return res; }
    if (['manual', 'event', 'condition', 'api'].indexOf(trigger.type) >= 0) {
      res.notes.push('该触发方式不产生定时期次：' + A.label('triggerType', trigger.type));
      return res;
    }
    const sp = trigger.spec || {};
    const monthsDone = {};
    const maxEval = opts.maxEval || 4000;
    let evaluated = 0;

    if (trigger.type === 'once') {
      const L = A.parseDateTime(sp.datetime);
      if (L) {
        const u = A.fromLocal(tz, L);
        const c = u.kind === 'gap'
          ? { ms: Date.UTC(L.y, L.m - 1, L.d, L.H, L.M, 0), src: '单次 ' + sp.datetime, dstGap: true }
          : { ms: u.utc, src: '单次 ' + sp.datetime, ambiguous: u.kind === 'ambiguous' };
        if (c.ms >= fromMs && c.ms <= toMs) {
          const ev = evaluate(c, ctx);
          if (ev.state === 'effective') res.items.push(ev.item);
          else if (ev.state === 'suspended') res.suspended.push(ev.entry);
          else res.skipped.push(ev.entry);
        } else {
          res.notes.push('单次触发时间不在所求范围内');
        }
      }
      return res;
    }

    const fp = A.parts(fromMs, tz);
    let d = A.dateStr(fp.y, fp.m, fp.d);
    const tp = A.parts(toMs, tz);
    const endD = A.dateStr(tp.y, tp.m, tp.d);
    outer:
    for (let i = 0; i < 1500 && d <= endD; i++) {
      const cands = dayCandidates(d, ctx, fromMs, toMs, res, monthsDone);
      cands.sort(function (a, b) { return a.ms - b.ms; });
      for (let j = 0; j < cands.length; j++) {
        const c = cands[j];
        if (c.ms < fromMs || c.ms > toMs) continue;
        evaluated++;
        if (evaluated > maxEval) {
          res.notes.push('候选数量超过上限 ' + maxEval + '，已截断（未生成假结果）');
          break outer;
        }
        const ev = evaluate(c, ctx);
        if (ev.state === 'effective') {
          res.items.push(ev.item);
          if (limit && res.items.length >= limit) break outer;
        } else if (ev.state === 'suspended') {
          res.suspended.push(ev.entry);
          if (res.suspended.length > 30) break outer;
        } else {
          res.skipped.push(ev.entry);
          if (res.skipped.length > 80) break outer;
        }
      }
      d = A.addDays(d, 1);
    }
    if (limit && res.items.length < limit) {
      const days = Math.round((toMs - fromMs) / 86400000);
      res.notes.push('在搜索范围（' + days + ' 天）内只找到 ' + res.items.length + ' 次有依据的有效期次；不足时不猜测、不补齐');
    }
    return res;
  };

  /* 未来最多五次实际有效期次 */
  R.preview = function (task, trigger, opts) {
    opts = opts || {};
    const nowMs = opts.nowMs === undefined ? A.now() : opts.nowMs;
    const horizonDays = opts.horizonDays || 400;
    const r = R.compute(task, trigger, {
      fromMs: nowMs, toMs: nowMs + horizonDays * 86400000,
      limit: opts.count || 5, lastRunMs: opts.lastRunMs, ignoreStatus: opts.ignoreStatus
    });
    r.horizonDays = horizonDays;
    return r;
  };
})();
