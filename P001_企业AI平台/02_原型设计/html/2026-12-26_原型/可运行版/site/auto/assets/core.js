/* 自动化任务管理 · 四菜单交互原型 v1.0 · 核心层
 * 隔离副本：仅本目录内运行；不连接任何真实系统、不读取基线数据库、不修改基线文件、不外发。
 * 数据来源：localStorage（键 atp.v1.state）。空库不自动填充演示数据，演示场景必须显式加载。
 * 页面上的候选、标题、计数、日期、冲突与结果一律由当前数据或规则推导，不写死答案。
 */
(function () {
  'use strict';
  const A = (window.ATP = window.ATP || {});
  A.VERSION = '1.0';
  A.STORAGE_KEY = 'atp.v1.state';
  A.VIEW_KEY = 'atp.v1.view';
  A.BASELINE = '四方并行实施-20261220-v1/03-自动化（v3 隔离副本 · 只读 · 未改动）';
  A.DESIGN = '2026-12-23_自动化任务管理设计讨论_v1.0（十一轮定稿）';

  /* ---------- 基础工具 ---------- */
  A.uid = function (prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  };
  A.esc = function (v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  A.clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  A.canon = function (o) {
    if (o === null || typeof o !== 'object') return JSON.stringify(o);
    if (Array.isArray(o)) return '[' + o.map(A.canon).join(',') + ']';
    return '{' + Object.keys(o).sort().map(function (k) { return JSON.stringify(k) + ':' + A.canon(o[k]); }).join(',') + '}';
  };
  /* 演示用哈希（FNV-1a 32 位 ×2）：仅用于原型内审计链自检，不等同于基线摘要算法 */
  A.hash = function (str) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= (c + i); h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  };
  A.by = function (arr, id) { return (arr || []).find(function (x) { return x && x.id === id; }) || null; };
  A.pad = function (n) { return String(n).padStart(2, '0'); };
  A.uniq = function (arr) { return Array.from(new Set(arr)); };

  /* ---------- 时间与时区（显式时区，不静默使用主机时区） ---------- */
  A.TZ_LIST = ['Asia/Shanghai', 'Asia/Tokyo', 'Asia/Singapore', 'Europe/Berlin', 'America/New_York', 'UTC'];
  const fmtCache = {};
  function dtf(tz) {
    if (!fmtCache[tz]) {
      fmtCache[tz] = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      });
    }
    return fmtCache[tz];
  }
  /* UTC 毫秒 → 指定时区的本地分量 */
  A.parts = function (ms, tz) {
    const p = {};
    dtf(tz).formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    let H = +p.hour; if (H === 24) H = 0;
    return { y: +p.year, m: +p.month, d: +p.day, H: H, M: +p.minute, S: +p.second };
  };
  A.offsetMin = function (ms, tz) {
    const p = A.parts(ms, tz);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.H, p.M, p.S);
    return Math.round((asUtc - ms) / 60000);
  };
  /* 本地分量 → UTC 毫秒；夏令时缺失(gap)与重复(ambiguous)显式返回，不猜测 */
  A.fromLocal = function (tz, L) {
    const guess = Date.UTC(L.y, L.m - 1, L.d, L.H || 0, L.M || 0, L.S || 0);
    const o1 = A.offsetMin(guess - 12 * 3600000, tz);
    const o2 = A.offsetMin(guess + 12 * 3600000, tz);
    const cands = [];
    [o1, o2].forEach(function (off) {
      const utc = guess - off * 60000;
      const b = A.parts(utc, tz);
      if (b.y === L.y && b.m === L.m && b.d === L.d && b.H === (L.H || 0) && b.M === (L.M || 0) && b.S === (L.S || 0)) {
        if (!cands.some(function (c) { return c.utc === utc; })) cands.push({ utc: utc, off: off });
      }
    });
    cands.sort(function (a, b) { return a.utc - b.utc; });
    if (!cands.length) return { kind: 'gap' };
    if (cands.length > 1) return { kind: 'ambiguous', utc: cands[0].utc, off: cands[0].off, alts: cands };
    return { kind: 'ok', utc: cands[0].utc, off: cands[0].off };
  };
  A.fmt = function (ms, tz, withSec) {
    if (ms === null || ms === undefined || ms === '') return '—';
    const t = typeof ms === 'number' ? ms : Number(ms);
    if (!isFinite(t)) return String(ms);
    const p = A.parts(t, tz || A.DEFAULT_TZ);
    return p.y + '-' + A.pad(p.m) + '-' + A.pad(p.d) + ' ' + A.pad(p.H) + ':' + A.pad(p.M) + (withSec ? ':' + A.pad(p.S) : '');
  };
  A.fmtDate = function (ms, tz) {
    if (ms === null || ms === undefined || ms === '') return '—';
    const p = A.parts(typeof ms === 'number' ? ms : Number(ms), tz || A.DEFAULT_TZ);
    return p.y + '-' + A.pad(p.m) + '-' + A.pad(p.d);
  };
  A.dayStr = function (ms, tz) { return A.fmtDate(ms, tz); };
  A.dateStr = function (y, m, d) { return y + '-' + A.pad(m) + '-' + A.pad(d); };
  A.parseDate = function (s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  };
  A.parseTime = function (s) {
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(s || '').trim());
    return m ? { H: +m[1], M: +m[2], S: +(m[3] || 0) } : null;
  };
  A.parseDateTime = function (s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(s || '').trim());
    return m ? { y: +m[1], m: +m[2], d: +m[3], H: +m[4], M: +m[5], S: +(m[6] || 0) } : null;
  };
  A.addDays = function (dateStr, n) {
    const p = A.parseDate(dateStr);
    const d = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
    return A.dateStr(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  };
  /* 0=周日 … 6=周六（按日期本身，不依赖主机时区） */
  A.weekday = function (dateStr) {
    const p = A.parseDate(dateStr);
    return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  };
  A.daysInMonth = function (y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
  A.monthEnd = function (y, m) { return A.dateStr(y, m, A.daysInMonth(y, m)); };
  A.addMonths = function (y, m, n) {
    const t = (y * 12 + (m - 1)) + n;
    return { y: Math.floor(t / 12), m: (t % 12) + 1 };
  };
  A.DEFAULT_TZ = 'Asia/Shanghai';
  A.DOW = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  /* 模拟时钟默认起点：2026-12-23 09:00（Asia/Shanghai）。可在页面内切换为跟随本机时间。 */
  A.SIM0 = Date.UTC(2026, 11, 23, 1, 0, 0);

  /* ---------- 契约级枚举（沿用基线 engine/contracts.py 语义 + 本轮设计） ---------- */
  A.ENUM = {
    taskStatus: [
      { v: 'draft', label: '草稿' }, { v: 'enabled', label: '已启用' }, { v: 'paused', label: '已暂停' },
      { v: 'disabled', label: '已停用' }, { v: 'closed', label: '已关闭' }
    ],
    taskSource: [
      { v: 'manual', label: '手工创建' }, { v: 'template', label: '从模板创建' }, { v: 'orchestration', label: '编排登记' }
    ],
    targetKind: [
      { v: 'capability', label: '已登记能力' }, { v: 'flow', label: '已发布流程' }, { v: 'native', label: '自动化原生动作' }
    ],
    runMode: [
      { v: 'independent', label: '独立运行' }, { v: 'node_call', label: '被编排调用' }, { v: 'trigger_flow', label: '触发编排' }
    ],
    triggerType: [
      { v: 'cron', label: '高级 Cron' }, { v: 'daily', label: '每日' }, { v: 'weekly', label: '每周' },
      { v: 'monthly', label: '每月' }, { v: 'workday', label: '工作日' }, { v: 'interval', label: '固定间隔' },
      { v: 'once', label: '单次' }, { v: 'manual', label: '手动' }, { v: 'event', label: '事件' },
      { v: 'condition', label: '条件' }, { v: 'api', label: '接口' }
    ],
    conflictPolicy: [
      { v: 'queue', label: '串行排队' }, { v: 'skip', label: '跳过' }, { v: 'keep_latest', label: '保留最新' }, { v: 'parallel', label: '并行' }
    ],
    priority: [{ v: 'high', label: '高' }, { v: 'normal', label: '普通' }, { v: 'low', label: '低' }],
    jobStatus: [
      { v: 'accepted', label: '已受理' }, { v: 'running', label: '执行中' }, { v: 'cancel_requested', label: '取消中' },
      { v: 'cancelled', label: '已取消' }, { v: 'succeeded', label: '执行完成' }, { v: 'failed', label: '执行失败' },
      { v: 'unknown', label: '结果未知' }
    ],
    bizResult: [
      { v: 'not_applied', label: '业务未生效' }, { v: 'applied', label: '业务已生效' },
      { v: 'rejected', label: '业务拒绝' }, { v: 'unknown', label: '业务结果未知' }
    ],
    runKind: [
      { v: 'job', label: '独立作业' }, { v: 'node_receipt', label: '节点回执' }, { v: 'trigger_record', label: '触发记录' }
    ],
    runSource: [
      { v: 'schedule', label: '定时调度' }, { v: 'manual', label: '手动运行' }, { v: 'force', label: '强制运行' },
      { v: 'event', label: '事件触发' }, { v: 'condition', label: '条件触发' }, { v: 'api', label: '接口触发' },
      { v: 'orchestration_node', label: '编排节点调用' }, { v: 'backfill', label: '补跑' }, { v: 'retry', label: '重试' }
    ],
    occState: [
      { v: 'planned', label: '计划' }, { v: 'queued', label: '排队' }, { v: 'running', label: '执行中' },
      { v: 'done', label: '已完成' }, { v: 'failed', label: '失败' }, { v: 'unknown', label: '结果未知' },
      { v: 'skipped', label: '已跳过' }, { v: 'cancelled', label: '已取消' }, { v: 'missed', label: '漏执行' },
      { v: 'paused_missed', label: '暂停未执行' }, { v: 'suspended', label: '挂起' }
    ],
    backfillStrategy: [
      { v: 'skip_all', label: '直接跳过' }, { v: 'latest_only', label: '仅补最近一次' },
      { v: 'each', label: '逐次补跑' }, { v: 'manual_confirm', label: '人工确认' }
    ],
    dataPolicy: [
      { v: 'period_snapshot', label: '按原期次取数' }, { v: 'current_state', label: '按当前状态取数' }
    ],
    tplScope: [{ v: 'public', label: '公共' }, { v: 'private', label: '专用' }],
    tplState: [
      { v: 'draft', label: '草稿' }, { v: 'frozen', label: '专用已冻结' }, { v: 'published', label: '已发布' }, { v: 'archived', label: '已归档' }
    ],
    tplUsage: [
      { v: 'query', label: '只读查询/汇总' }, { v: 'write', label: '受控写入' }, { v: 'action', label: '原生动作' }, { v: 'trigger', label: '触发流程' }
    ],
    monthlyMode: [
      { v: 'day_of_month', label: '每月第 N 日' }, { v: 'last_natural_day', label: '最后一个自然日' },
      { v: 'last_workday', label: '最后一个工作日' }, { v: 'last_workday_minus', label: '最后一个工作日前 N 天' },
      { v: 'nth_workday', label: '第 N 个工作日' }, { v: 'nth_workday_from_end', label: '倒数第 N 个工作日' }
    ],
    delayTarget: [
      { v: 'next_workday_window_start', label: '下一工作日窗口起点' }, { v: 'nearest_in_window', label: '窗口内最近点' }
    ],
    anchorType: [
      { v: 'created_at', label: '创建时间' }, { v: 'day_start', label: '自然日零点' }, { v: 'last_run', label: '上次实际完成' }
    ],
    errorCode: [
      { v: 'none', label: '无' }, { v: 'validation_error', label: '参数或配置错误' }, { v: 'business_rejected', label: '业务拒绝' },
      { v: 'receipt_unknown_pending_reconcile', label: '回执未知待对账' },
      { v: 'accepted_awaiting_business_confirmation', label: '已受理待业务确认' },
      { v: 'same_operation_key_different_params', label: '同操作号异参' },
      { v: 'same_business_identity_different_content', label: '同业务身份异内容' },
      { v: 'capability_reverify_denied', label: '执行前复验拒绝' }, { v: 'capability_reverify_unavailable', label: '执行前复验不可用' },
      { v: 'service_unavailable', label: '服务暂不可用' }, { v: 'timeout', label: '执行超时' },
      { v: 'resource_locked', label: '资源互斥等待' }, { v: 'forced_downtime', label: '平台强制停机' },
      { v: 'cancelled_before_dispatch', label: '派发前已取消' }, { v: 'flow_rejected', label: '流程拒绝受理' }
    ],
    receiptBehavior: [
      { v: 'auto', label: '按数据推导' }, { v: 'force_success', label: '模拟成功' }, { v: 'force_pending202', label: '模拟 202 待确认' },
      { v: 'force_rejected', label: '模拟业务拒绝' }, { v: 'force_unknown', label: '模拟结果未知' }, { v: 'force_timeout', label: '模拟超时' }
    ],
    executorFeedback: [
      { v: 'pending', label: '未回执（保持取消中）' }, { v: 'cancelled', label: '回执：已取消' },
      { v: 'completed', label: '回执：已完成' }, { v: 'unknown', label: '回执：结果未知' }
    ]
  };
  A.label = function (group, v) {
    const g = A.ENUM[group] || [];
    const hit = g.find(function (x) { return x.v === v; });
    return hit ? hit.label : (v === null || v === undefined || v === '' ? '—' : String(v));
  };

  /* ---------- 术语（悬停给简短解释和例子） ---------- */
  A.TERMS = {
    operation_id: ['操作号', '一次执行的稳定标识，跨重试复用；同号同参返回原记录，同号异参拒绝。', '例：op_20261223_0007 重试仍用同一操作号。'],
    phase_key: ['期次标识', '一个计划期次的稳定身份，改期只改时间不改标识，避免被识别成两期。', '例：任务A|触发器1|2026-12-28T08:00。'],
    biz_result: ['业务结果', '与执行状态分列：执行完成 ≠ 业务生效。202 已受理只算业务未生效。', '例：状态“执行完成”＋业务结果“业务未生效”。'],
    status: ['执行状态', '作业生命周期：已受理/执行中/取消中/已取消/执行完成/执行失败/结果未知。', '例：请求取消后先显示“取消中”，等执行器回执。'],
    grace: ['宽限期', '超过宽限且应执行未启动的期次才进入漏执行判定。', '例：宽限 5 分钟，08:00 的期次 08:06 仍未启动才算漏执行。'],
    delay: ['顺延', '因日历/排除/窗口不符改变计划时间；保留原计划标识并记录三个时间。', '例：月末锚点被排除后顺延到下一工作日窗口起点。'],
    backfill: ['补跑', '针对未执行的期次；与重试（针对已执行失败）分开。补跑保留计划时间并标记 recovery。', '例：故障期间漏掉的 12-28 期次补跑。'],
    retry: ['重试', '针对已执行失败的实例或明细，复用原幂等键与数据快照。', '例：网络异常的安全项重试一次。'],
    force_run: ['强制运行', '独立入口，只豁免调度层重复触发限制；仍串行、仍守业务防重、资源互斥与停用约束。', '例：同操作号已成功时，强制运行不会重复入账。'],
    keep_latest: ['保留最新', '只替换尚未开始、同一业务范围且允许覆盖的兼容请求；不同范围不得互相覆盖。', '例：同工厂同范围的两次同步只留最新一次。'],
    mutex: ['必需互斥', '模板声明的必需资源同一范围不得并发；不能被并行或强制运行绕过。', '例：两个任务同写 SAP 华东实例时串行。'],
    queue_ready: ['就绪调度队列', '优先级只在这个队列内排序；不抢占在途作业，不改变锁等待顺序。', '例：高优先级请求排在普通之前，但不打断执行中的作业。'],
    priority: ['三级优先级', '高/普通/低，只影响就绪队列先后；不改变计划时间、补跑资格或有效期。', '例：同级按入队先后。'],
    private_tpl: ['专用模板', '直接新建任务时按需生成，默认草稿、仅本任务可用；首次启用冻结执行版本。', '例：启用后版本锁定，公共列表不出现。'],
    generality: ['通用化检查', '专用转公共前识别固定实例、业务范围与专用默认值，确认后才发布。', '例：写死“上海工厂”的默认值需改为参数。'],
    effective: ['生效期限', '任务或触发器只在生效期内产生期次；超出不重跑。', '例：生效期到 2026-12-31，1 月不补跑。'],
    window: ['执行窗口', '允许执行的时间段；窗口外按策略跳过或顺延。', '例：窗口 08:00–18:00，02:00 的候选被顺延到 08:00。'],
    platform_exclusion: ['平台排除', '平台日历/例外表维护的全局排除，任务只引用、不回写。', '例：平台维护期 12-29 至 12-30。'],
    task_exclusion: ['任务排除', '任务自己的排除日期，不回写平台日历。', '例：任务在 12-31 不执行。'],
    calendar_version: ['日历版本', '按目标日期取生效版本，区间 [起, 止) 含起不含止；同一天只允许一个生效版本。', '例：2026-12-28 命中 v2026.1。'],
    suspend: ['挂起', '依赖的日历依据缺失时不猜测，挂起受影响排期并生成待人工确认处理项。', '例：2027 年无日历版本时排期挂起。'],
    idempotent: ['幂等', '重复执行不产生额外业务影响；幂等不能单独证明可并行。', '例：同操作号重复送达返回原回执。'],
    stable_key: ['稳定幂等键', '补跑沿用原期次的模板、目标与配置版本生成的键，防止重复入账。', '例：补跑 12-28 期次仍用原期次键。'],
    data_policy: ['补跑取数策略', '模板必填：按原期次取数或按当前状态取数；缺历史依据不得用当前值冒充。', '例：昨日日报必须按原期次取数。'],
    queue_limit: ['排队上限', '串行排队的最大积压与超时；排队超时与业务执行失败分开记录。', '例：上限 3 条，超时 10 分钟。'],
    pending_verify: ['待核实', '结果未知时先按原操作号核实；核实前不重试、不补跑、不强制重跑。', '例：5 条未知明细核实前不得重发。'],
    batch_item: ['批量明细', '批次只展示汇总，明细保留可稳定定位的标识、操作号、尝试、结果与回执。', '例：100 条中 80 成功、15 失败、5 未知。'],
    node_receipt: ['节点回执', '编排节点调用动作模板产生的底层作业回执；不继承定时、不新增计划。', '例：流程实例 FR-1 的节点 S3 回执。'],
    trigger_record: ['触发记录', '触发已发布流程只记触发与受理；流程后续失败不改变已受理事实。', '例：受理成功后流程失败，触发记录仍为已受理。'],
    three_times: ['三个时间', '原始计划时间、调整后计划时间、实际开始时间；未开始则实际开始留空。', '例：顺延后原始 12-31，调整后 01-02。'],
    revision: ['配置修订', '任务配置版本号；只改时间或参数值只升配置修订，不升模板版本。', '例：改触发时间 → 配置修订 +1。'],
    fire_key: ['时槽键', '同一调度时槽只派发一次的判定键，来自基线 scheduler。', '例：daily-2026-12-28。']
  };
  A.term = function (key, text) {
    const t = A.TERMS[key];
    if (!t) return A.esc(text === undefined ? key : text);
    return '<span class="term" data-term="' + A.esc(key) + '">' + A.esc(text === undefined ? t[0] : text) + '</span>';
  };

  /* ---------- 状态 ---------- */
  A.emptyState = function () {
    const now = A.SIM0;
    return {
      meta: {
        schema: 'atp.v1', createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
        demoLoadedAt: null, packs: [], note: '隔离原型本地数据；平台引用目录与日历为隔离模拟数据'
      },
      registries: A.defaultRegistries(),
      calendars: A.defaultCalendars(),
      templates: [], tasks: [], occurrences: [], runs: [], batches: [], items: [],
      drill: [], inspections: [], inspectionRuns: [], pendings: [], audit: [],
      sim: {
        nowMs: now, clockMode: 'sim', receiptBehavior: 'auto', forcedDowntime: false,
        executorFeedback: 'pending', seq: 0
      }
    };
  };

  /* 平台引用目录（隔离模拟）：已登记能力 / 已发布流程 / 原生动作 / 资源声明 */
  A.defaultRegistries = function () {
    return {
      capabilities: [
        { id: 'cap_inspect_query', name: '设备点检记录查询', version: 'v1', effect: 'read', idempotent: true,
          desc: '按设备与时间窗口查询点检记录（能力中心已登记，隔离模拟）',
          resources: [{ key: 'res_mes', required: true, scopeParam: 'deviceId' }] },
        { id: 'cap_energy_daily', name: '能耗日报取数', version: 'v2', effect: 'read', idempotent: true,
          desc: '按工厂与日期取能耗日报（能力中心已登记，隔离模拟）',
          resources: [{ key: 'res_energy', required: true, scopeParam: 'factory' }] },
        { id: 'cap_stock_available', name: '库存可用量查询', version: 'v1', effect: 'read', idempotent: true,
          desc: '按工厂与物料查询可用库存（能力中心已登记，隔离模拟）',
          resources: [{ key: 'res_sap_east', required: true, scopeParam: 'factory' }] }
      ],
      flows: [
        { id: 'flow_inspect_weekly', name: '设备点检周报流程', version: 'v1', effect: 'write', idempotent: true,
          desc: '已发布流程；自动化只记触发与受理，执行结果归流程实例（隔离模拟）', resources: [] },
        { id: 'flow_shortage_followup', name: '缺料跟进流程', version: 'v2', effect: 'write', idempotent: true,
          desc: '已发布流程；异步受理（隔离模拟）', resources: [] }
      ],
      nativeActions: [
        { id: 'act_snapshot_archive', name: '快照归档', version: 'v1', effect: 'write', idempotent: true,
          desc: '把指定快照写入本地归档记录（幂等，隔离模拟）', resources: [{ key: 'res_local', required: true, scopeParam: 'archiveScope' }] },
        { id: 'act_local_notify', name: '本地通知记录', version: 'v1', effect: 'write', idempotent: true,
          desc: '只写本地通知记录，不外发（隔离模拟）', resources: [{ key: 'res_local', required: false, scopeParam: 'channel' }] },
        { id: 'act_batch_write', name: '批量写入（受控）', version: 'v1', effect: 'write', idempotent: false,
          desc: '非幂等写入，必须防重与逐项对账（隔离模拟）', resources: [{ key: 'res_sap_east', required: true, scopeParam: 'factory' }] }
      ],
      resources: [
        { id: 'res_sap_east', name: 'SAP 华东实例', required: true, desc: '必需互斥资源；同范围不得并发' },
        { id: 'res_mes', name: 'MES 点检库', required: true, desc: '必需互斥资源' },
        { id: 'res_energy', name: '能耗数据服务', required: true, desc: '必需互斥资源' },
        { id: 'res_local', name: '本地记录库', required: false, desc: '非必需资源，可按配置并行' }
      ]
    };
  };

  /* 隔离日历数据（演示用，可在页面内修改以验证预览随之变化；不回写任何平台日历） */
  A.defaultCalendars = function () {
    return [
      {
        id: 'cal_cn_enterprise', name: '企业默认日历（中国）', kind: 'enterprise', tz: 'Asia/Shanghai',
        desc: '平台维护；任务只引用。2027 年版本未发布，用于演示缺失挂起。',
        versions: [
          {
            version: 'v2026.1', status: 'published', seq: 1, publishedAt: '2026-01-05T09:00:00+08:00',
            effectiveFrom: '2026-01-01', effectiveTo: '2027-01-01',
            rules: [
              { date: '2026-10-01', type: 'statutory_holiday', isWorkday: false, note: '国庆（演示）', source: 'official' },
              { date: '2026-10-02', type: 'statutory_holiday', isWorkday: false, note: '国庆（演示）', source: 'official' },
              { date: '2026-12-25', type: 'company_holiday', isWorkday: false, note: '企业假日（演示）', source: 'manual' },
              { date: '2026-12-27', type: 'adjusted_workday', isWorkday: true, note: '调休上班（演示）', source: 'official' }
            ],
            exclusions: [
              { from: '2026-12-29', to: '2026-12-30', reason: '平台维护期（演示）' }
            ]
          },
          {
            version: 'v2027.1-draft', status: 'draft', seq: 2, publishedAt: null,
            effectiveFrom: '2027-01-01', effectiveTo: '2028-01-01', rules: [], exclusions: [],
            note: '草稿：未发布不参与解析'
          }
        ]
      },
      {
        id: 'cal_plant_a', name: '工厂 A 日历', kind: 'factory', tz: 'Asia/Shanghai',
        desc: '工厂级覆盖（演示）：含工厂停机日。',
        versions: [
          {
            version: 'v2026.3', status: 'published', seq: 1, publishedAt: '2026-03-01T09:00:00+08:00',
            effectiveFrom: '2026-01-01', effectiveTo: '2027-01-01',
            rules: [{ date: '2026-12-28', type: 'company_holiday', isWorkday: false, note: '工厂停机（演示）', source: 'manual' }],
            exclusions: []
          }
        ]
      },
      {
        id: 'cal_simple_weekday', name: '简易周一至周五', kind: 'simple_weekday', tz: 'Asia/Shanghai',
        desc: '显式可选的简易日历：只有周一至周五，不冒充法定日历。',
        versions: [
          { version: 'v1', status: 'published', seq: 1, publishedAt: '2026-01-01T09:00:00+08:00', effectiveFrom: '2026-01-01', effectiveTo: null, rules: [], exclusions: [] }
        ]
      }
    ];
  };

  A.state = null;

  /* ---------- 持久化 ---------- */
  A.storage = {
    available: (function () {
      try { window.localStorage.setItem('__atp_probe', '1'); window.localStorage.removeItem('__atp_probe'); return true; }
      catch (e) { return false; }
    })(),
    load: function () {
      if (!this.available) return null;
      try {
        const raw = window.localStorage.getItem(A.STORAGE_KEY);
        if (!raw) return null;
        const obj = JSON.parse(raw);
        if (!obj || !obj.meta || obj.meta.schema !== 'atp.v1') return null;
        return obj;
      } catch (e) { return null; }
    },
    save: function (state) {
      if (!this.available) return false;
      try { window.localStorage.setItem(A.STORAGE_KEY, JSON.stringify(state)); return true; }
      catch (e) { return false; }
    },
    clear: function () { if (this.available) { try { window.localStorage.removeItem(A.STORAGE_KEY); } catch (e) { /* ignore */ } } }
  };
  A.persist = function () {
    A.state.meta.updatedAt = new Date(A.now()).toISOString();
    const ok = A.storage.save(A.state);
    if (!ok && !A.storage.available && A.ui && A.ui.toast) {
      A.ui.toast('当前浏览器不允许本地存储：本次修改仅在当前页面有效，刷新会丢失');
    }
    return ok;
  };
  A.reset = function () {
    A.state = A.emptyState();
    A.storage.clear();
    A.persist();
    A.emit('reset');
  };

  /* ---------- 模拟时钟（可受控切换） ---------- */
  A.now = function () { return A.state ? A.state.sim.nowMs : A.SIM0; };
  A.setNow = function (ms) {
    A.state.sim.nowMs = ms;
    A.persist();
    A.emit('clock');
  };

  /* ---------- 事件 ---------- */
  const handlers = {};
  A.on = function (name, fn) { (handlers[name] = handlers[name] || []).push(fn); };
  A.emit = function (name, payload) {
    (handlers[name] || []).forEach(function (fn) { try { fn(payload); } catch (e) { console.error(e); } });
  };

  /* ---------- 审计（只追加；人工变更记录原因与前后差异） ---------- */
  A.audit = function (action, objectType, objectId, objectVersion, diff) {
    const list = A.state.audit;
    const prev = list.length ? list[list.length - 1] : null;
    const ev = {
      seq: list.length + 1,
      at: new Date(A.now()).toISOString(),
      action: action,
      objectType: objectType,
      objectId: objectId || '—',
      objectVersion: objectVersion || null,
      actor: '原型操作者（隔离模拟）',
      reason: (diff && diff.reason) || '',
      before: (diff && diff.before) || null,
      after: (diff && diff.after) || null,
      prevHash: prev ? prev.hash : 'GENESIS'
    };
    ev.hash = A.hash(ev.seq + '|' + ev.at + '|' + ev.action + '|' + ev.objectType + '|' + ev.objectId + '|' +
      (ev.objectVersion || '') + '|' + A.canon({ b: ev.before, a: ev.after, r: ev.reason }) + '|' + ev.prevHash);
    list.push(ev);
    return ev;
  };
  A.verifyAuditChain = function () {
    const list = A.state.audit;
    let prev = 'GENESIS';
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const expect = A.hash(e.seq + '|' + e.at + '|' + e.action + '|' + e.objectType + '|' + e.objectId + '|' +
        (e.objectVersion || '') + '|' + A.canon({ b: e.before, a: e.after, r: e.reason }) + '|' + prev);
      if (e.prevHash !== prev || e.hash !== expect) return { valid: false, brokenSeq: e.seq, count: list.length };
      prev = e.hash;
    }
    return { valid: true, count: list.length, headHash: prev };
  };

  /* ---------- 待处理计数（运行管理提醒） ---------- */
  A.pendingCount = function () {
    const runs = (A.state && A.state.runs) || [];
    return runs.filter(function (r) {
      return r.status === 'unknown' || r.status === 'cancel_requested' ||
        r.errorCode === 'accepted_awaiting_business_confirmation' ||
        (r.items && r.items.some(function (i) { return i.status === 'unknown'; }));
    }).length;
  };
})();
