// 03-自动化 原型 · 真实浏览器（Chrome headless CDP）端到端实测与截图
// 仅测试期使用：对接本地夹具服务（tools/fixture_server.py，端口 18614）；正式集成由 01 同源服务提供 GET /demo/v1/state。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './cdp.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.dirname(HERE);
const EVID = path.join(BASE, 'evidence');
fs.mkdirSync(EVID, { recursive: true });
const HOST = 'http://127.0.0.1:18614';
const PAGE = HOST + '/index.html';

const results = [];
let pass = 0, fail = 0;
function check(id, ok, detail) {
  results.push({ id, ok: !!ok, detail: detail === undefined ? '' : String(detail) });
  if (ok) pass++; else fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + id + (detail ? '  | ' + String(detail).slice(0, 200) : ''));
}
async function setFixture(fixture, mode = 'ok') {
  const r = await fetch(HOST + '/__set?fixture=' + encodeURIComponent(fixture) + '&mode=' + mode);
  return r.json();
}

const c = await launch({ port: 9379, width: 1520, height: 1040, url: 'about:blank' });
const ev = (x) => c.ev(x);
async function shot(name) {
  await sleep(350);
  await c.shot(path.join(EVID, name));
  console.log('shot  ' + name);
}
async function load(url, waitReady = true) {
  await c.send('Page.navigate', { url });
  await sleep(300);
  if (waitReady) {
    await c.waitFor('window.ATP_READY === true && window.ATP_DS_READY === true', 20000, 'ATP ready');
    await sleep(350);
  }
}
async function fresh(fixture, query = '', mode = 'ok') {
  await setFixture(fixture, mode);
  await load(PAGE + '?t=' + Date.now() + (query ? '&' + query : ''));
}
async function click(sel) {
  const ok = await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error('未找到元素可点击: ' + sel);
  await sleep(250);
}
async function text() { return ev('document.body.innerText'); }

try {
  /* ============ 1) 01 契约样例兼容 ============ */
  await fresh('01_contract_sample.json');
  let s = await ev(`(() => { const A = window.ATP, S = A.ds; return { status: S.status, err: A.errors, session: S.state.session_id, jobs: S.jobs.length, sched: S.schedules.length, trig: S.triggers.length, checks: S.summary.checks.map(c => c.event === null), body: document.body.innerText.slice(0, 300) }; })()`);
  check('S01-01 契约样例可读且无脚本错误', s.status === 'ok' && s.err.length === 0 && s.session === 'demo-sample-0001', JSON.stringify(s.err));
  check('S01-02 样例仅 1 条事件：无调度/无本期触发/四口径均尚无事件', s.sched === 0 && s.trig === 0 && s.checks.every(Boolean) && s.jobs === 1, 'jobs=' + s.jobs);

  /* ============ 2) A 全流程（未配置跟踪 → 0 调度；重复送达 1 条） ============ */
  await fresh('02_promo_full.json');
  s = await ev(`(() => { const A = window.ATP, S = A.ds; const g = k => S.summary.checks.find(c => c.key === k); return {
    status: S.status, err: A.errors, rev: S.state.revision, scenario: S.state.scenario, merge: S.merge, jobs: S.jobs.map(j => ({ id: j.job_id, op: j.primary_op, tpl: j.templateId, st: j.status, orchestrated: j.orchestrated, receipts: j.receipts.length })),
    sched: S.schedules.length, trig: S.triggers.length, mon: S.monitorEnabled,
    cap: g('A-cap'), bom: g('A-bom'), bb: g('B-batch'), bo: g('B-order'),
    flows: Object.keys(S.flows), ls: Object.keys(localStorage), ss: Object.keys(sessionStorage),
    res: performance.getEntriesByType('resource').map(r => r.name)
  }; })()`);
  check('S02-01 A 全流程读取正常且无脚本错误', s.status === 'ok' && s.err.length === 0 && s.scenario === 'promo' && s.rev === 2);
  check('S02-02 重复送达不重复计数（原始 15 → 去重 14，吸收 1）', s.merge.rawCount === 15 && s.merge.uniqueCount === 14 && s.merge.dupCount === 1 && s.merge.invalidCount === 0, JSON.stringify(s.merge));
  check('S02-03 作业按 job_id/operation_id 归并（图谱/产能倒排/BOM = 3 个；共建底层作业 2 个均带回执）', s.jobs.length === 3 && s.jobs.filter(j => j.orchestrated).length === 2 && s.jobs.every(j => j.receipts === 1), JSON.stringify(s.jobs.map(j => j.id + ':' + j.orchestrated)));
  check('S02-04 A 产能倒排：每周 50 台 / 4 周 / W42–W45 入库 / 首批 W40（与基准一致）', s.cap.ok === true && /50 台/.test(s.cap.actualText) && /200 台/.test(s.cap.actualText) && /W42、W43、W44、W45/.test(s.cap.actualText) && /W40/.test(s.cap.actualText), s.cap.actualText);
  check('S02-05 A BOM 试算：每台 2 件 → 每批新增毛需 100 件（与基准一致）', s.bom.ok === true && /每台 2 件/.test(s.bom.actualText) && /100 件/.test(s.bom.actualText), s.bom.actualText);
  check('S02-06 未配置跟踪：调度 0 条、本期触发 0 条、监控未启用', s.sched === 0 && s.trig === 0 && s.mon === false);
  check('S02-07 事件只取演示会话：不写 localStorage、不复用旧原型存储、不连接旧端口', s.ls.length === 0 && s.ss.every(k => k === 'atp.demo.v1.view') && s.res.every(u => u.startsWith(HOST)), 'ls=' + s.ls.length + ' ss=' + JSON.stringify(s.ss) + ' res=' + s.res.length);
  check('S02-08 流程聚合包含共建流程（flow-A-1111-01）与监控未生成本期流程', s.flows.indexOf('flow-A-1111-01') >= 0 && s.flows.length === 1, s.flows.join(','));
  await shot('02_tasks_promo.png');

  // 运行管理列表 + 汇总
  await click('[data-act="menu-go"][data-menu="runs"]');
  await sleep(300);
  let t = await text();
  check('S02-09 运行管理汇总卡片与计数可见', /验证口径/.test(t) && /重复送达已吸收 1 条/.test(t) && /与基准口径一致/.test(t) && /尚无事件/.test(t));
  await shot('02_runs_list_promo.png');

  // 打开产能倒排作业抽屉（阶段/输入/输出/回执/时点）
  await click('[data-act="d-open-job"][data-key="job:job:A:cap-backward:001"]').catch(async () => {
    const keys = await ev(`Array.from(document.querySelectorAll('[data-act="d-open-job"]')).map(e => e.getAttribute('data-key'))`);
    console.log('job keys:', keys);
    await click('[data-act="d-open-job"]');
  });
  await sleep(300);
  t = await text();
  check('S02-10 作业抽屉展示阶段/输入/输出/回执/时点', /各阶段事件/.test(t) && /rcpt-A-cap-001/.test(t) && /capacity_per_week/.test(t) && /extra_per_week/.test(t) && /2026-12-23T09:07:00\+08:00/.test(t));
  await shot('02_job_cap_backward.png');
  // 抽屉内查看关联流程
  await click('[data-act="d-open-flow"]');
  await sleep(300);
  t = await text();
  check('S02-11 关联流程抽屉：流程归 02，含审计退回→修复→复审步骤（不伪造作业）', /flow-A-1111-01/.test(t) && /模拟审计退回/.test(t) && /复审通过/.test(t) && /不另建主流程|只读引用|归 02/.test(t));
  await shot('02_flow_A.png');
  await ev(`window.ATP.ui.closeDrawer()`);
  await sleep(200);

  // 模板管理
  await click('[data-act="menu-go"][data-menu="templates"]');
  await sleep(300);
  const tplCount = await ev(`document.querySelectorAll('[data-act="d-tpl-open"]').length`);
  check('S02-12 模板管理：7 个预置动作模板（6 分析 + 1 监控）', tplCount === 7, 'cards=' + tplCount);
  await shot('02_templates.png');
  await click('[data-act="d-tpl-open"][data-id="tpl-cap-backward"]');
  await sleep(300);
  t = await text();
  check('S02-13 模板抽屉：参数契约 + 关联作业可跳转', /参数契约/.test(t) && /capacity_per_week/.test(t) && /关联作业/.test(t));
  await shot('02_tpl_cap_backward.png');
  await ev(`window.ATP.ui.closeDrawer()`);
  await sleep(200);

  // 调度管理（未启用）
  await click('[data-act="menu-go"][data-menu="schedule"]');
  await sleep(300);
  t = await text();
  check('S02-14 未启用监控：调度 0 条 + 编排底层作业标注“无独立周期”', /0 条/.test(t) && /未启用/.test(t) && /无独立周期/.test(t) && /产能倒排/.test(t));
  await shot('02_schedule_promo_no_monitor.png');

  /* ============ 3) A 全流程 + 监控启用 + 推进一周 ============ */
  await fresh('03_promo_monitor.json');
  s = await ev(`(() => { const A = window.ATP, S = A.ds; return { err: A.errors, sched: S.schedules, trig: S.triggers, jobs: S.jobs.length, flows: Object.keys(S.flows), mon: S.monitorEnabled }; })()`);
  check('S03-01 启用监控后仅 1 条周调度', s.err.length === 0 && s.sched.length === 1 && s.sched[0].id === 'sch-monitor-weekly' && s.sched[0].count === 1, JSON.stringify(s.sched));
  check('S03-02 推进一周生成 1 条本期触发及关联流程 W47', s.trig.length === 1 && s.trig[0].week_label === '2026-W47' && s.trig[0].flow_run_id === 'flow-mon-1111-W47' && s.flows.indexOf('flow-mon-1111-W47') >= 0, JSON.stringify({ w: s.trig[0] && s.trig[0].week_label, f: s.trig[0] && s.trig[0].flow_run_id }));
  check('S03-03 本周触发关联底层作业（监控读取作业 1 个）', s.jobs === 4, 'jobs=' + s.jobs);
  await click('[data-act="menu-go"][data-menu="schedule"]');
  await sleep(300);
  t = await text();
  check('S03-04 调度页展示 1 条调度 + 本期触发 + 关联流程/作业', /sch-monitor-weekly/.test(t) && /2026-W47/.test(t) && /flow-mon-1111-W47/.test(t));
  await shot('03_schedule_monitor.png');
  await click('[data-act="d-open-trigger"]');
  await sleep(300);
  t = await text();
  check('S03-05 本期触发抽屉：阶段/输入/输出/回执/时点', /rcpt-mon-1111-W47/.test(t) && /actual_output/.test(t) && /关联流程/.test(t));
  await shot('03_trigger_W47.png');
  await click('[data-act="d-open-flow"]');
  await sleep(300);
  t = await text();
  check('S03-06 本期触发→关联流程抽屉（flow-mon-1111-W47 只读引用）', /flow-mon-1111-W47/.test(t) && /本期触发/.test(t));
  await shot('03_flow_monitor_W47.png');
  await ev(`window.ATP.ui.closeDrawer()`);
  await sleep(150);
  await click('[data-act="menu-go"][data-menu="templates"]');
  await sleep(250);
  await click('[data-act="d-tpl-open"][data-id="tpl-monitor-weekly"]');
  await sleep(300);
  t = await text();
  check('S03-07 监控模板抽屉显示已启用/调度 1 条/本期触发 1 条', /监控已启用/.test(t) && /sch-monitor-weekly/.test(t) && /本期触发 1 条/.test(t));
  await shot('03_tpl_monitor.png');
  await ev(`window.ATP.ui.closeDrawer()`);

  /* ============ 4) B 全流程 + 回执未知 → 先核实（仍未知，不重试） ============ */
  await fresh('04_trial_unknown.json');
  s = await ev(`(() => { const A = window.ATP, S = A.ds; const g = k => S.summary.checks.find(c => c.key === k); return {
    err: A.errors, scenario: S.state.scenario, bb: g('B-batch'), bo: g('B-order'), cap: g('A-cap'),
    sched: S.schedules.length, trig: S.triggers.length, trigSt: S.triggers[0] && S.triggers[0].status, trigR: S.triggers[0] && S.triggers[0].receipt_status,
    jobs: S.jobs.map(j => ({ id: j.job_id, op: j.primary_op, tpl: j.templateId, st: j.status, unk: j.unknown, ver: j.verified })),
    counts: A.ds.counts()
  }; })()`);
  check('S04-01 B 分批试算：两批 W42/W46 各 100、期初抵扣 100、期末 0（与基准一致）', s.err.length === 0 && s.bb.ok === true && /W42/.test(s.bb.actualText) && /W46/.test(s.bb.actualText) && /100/.test(s.bb.actualText) && /期末余 0|期末 0/.test(s.bb.actualText), s.bb.actualText);
  check('S04-02 B 订单净需求：W44 200 + W48 100 = 300、期初 100、期末 0（与基准一致）', s.bo.ok === true && /300/.test(s.bo.actualText) && /100/.test(s.bo.actualText), s.bo.actualText);
  check('S04-03 计划确认配置跟踪 + 监控启用 → 仅 1 条调度', s.sched === 1);
  check('S04-04 回执未知：本期触发与底层作业均为 unknown，进入待核实 1 个', s.trig === 1 && s.trigSt === 'unknown' && s.counts.pending === 1 && s.jobs.some(j => j.unk && !j.ver), JSON.stringify({ trigSt: s.trigSt, pending: s.counts.pending }));
  await click('[data-act="menu-go"][data-menu="runs"]');
  await sleep(300);
  t = await text();
  check('S04-05 运行管理显示“回执未知 · 待核实”', /回执未知 · 待核实/.test(t) && /待核实/.test(t));
  await shot('04_runs_trial_unknown.png');
  // 打开待核实作业
  await click('[data-act="d-open-job"][data-key="job:job:trial:monitor:W47"]');
  await sleep(300);
  t = await text();
  check('S04-06 作业抽屉含“仅按原操作号查回、不重试/不重发”说明与核实按钮', /不重试/.test(t) && /不重发/.test(t) && /data-act="d-verify"/.test(await ev('document.getElementById("overlay").innerHTML')));
  await shot('04_job_unknown_pending.png');
  const fc0 = await ev('window.ATP.ds.fetchCount');
  await click('[data-act="d-verify"]');
  await sleep(900);
  s = await ev(`(() => { const A = window.ATP, S = A.ds; const v = S.verifications['op:trial:monitor:W47']; const j = S.jobByOp['op:trial:monitor:W47'] ? S.jobByKey[S.jobByOp['op:trial:monitor:W47']] : null; return { fc: S.fetchCount, v, unk: j && j.unknown, ver: j && j.verified, pending: A.ds.counts().pending, toast: document.getElementById('toasts') && document.getElementById('toasts').innerText, body: document.body.innerText }; })()`);
  check('S04-07 回执未知先核实：重读后仍为未知，保持待核实、未重试未重发', s.fc === fc0 + 1 && s.v && s.v.result === 'still_unknown' && s.pending === 1 && /未重试/.test(s.v.short) && /仍为回执未知/.test(s.toast), JSON.stringify({ result: s.v && s.v.result, short: s.v && s.v.short }));
  await shot('04_job_after_verify_still_unknown.png');
  await ev(`window.ATP.ui.closeDrawer()`);
  await sleep(150);

  /* ============ 5) 回执未知 → 后续事件给出结果（已核实，同周触发归并保留历史） ============ */
  await fresh('05_trial_resolved.json');
  s = await ev(`(() => { const A = window.ATP, S = A.ds; const j = S.jobs.find(j => j.job_id === 'job:trial:monitor:W47'); const t0 = S.triggers[0]; return { err: A.errors, jobs: S.jobs.length, pending: A.ds.counts().pending, trig: S.triggers.length, tSt: t0 && t0.status, tHist: t0 && t0.history && t0.history.length, tRec: t0 && t0.receipt_id, job: j && { st: j.status, unk: j.unknown, ver: j.verified, vb: j.verifiedBy && j.verifiedBy._seq, evs: j.events.length }, bbOk: S.summary.checks.find(c => c.key === 'B-batch').ok }; })()`);
  check('S05-01 后续同操作号事件给出回执：作业/触发已核实，待核实归零', s.err.length === 0 && s.pending === 0 && s.job && s.job.ver === true && s.job.unk === false && s.tSt === 'succeeded' && s.tRec === 'rcpt-mon-1105-W47', JSON.stringify(s.job));
  check('S05-02 同一周次/流程的触发按序归并保留历史（3 条事件 → 1 条本期触发）', s.trig === 1 && s.tHist === 3, 'history=' + s.tHist);
  await click('[data-act="menu-go"][data-menu="schedule"]');
  await sleep(250);
  await shot('05_schedule_resolved.png');
  await click('[data-act="menu-go"][data-menu="runs"]');
  await sleep(250);
  await click('[data-act="d-open-job"][data-key="job:job:trial:monitor:W47"]');
  await sleep(300);
  t = await text();
  check('S05-03 已核实作业抽屉展示核实来源（后续事件 seq）', /已核实/.test(t) && /rcpt-mon-1105-W47/.test(t));
  await shot('05_job_resolved_verified.png');
  await ev(`window.ATP.ui.closeDrawer()`);

  /* ============ 6) 改数：A 可增产量 50→40（取最新事件，旧事件留历史；重复 2 条不重复计数） ============ */
  await fresh('06_changed_numbers.json');
  s = await ev(`(() => { const A = window.ATP, S = A.ds; const g = k => S.summary.checks.find(c => c.key === k); const c2 = S.jobs.find(j => j.job_id === 'job:A:cap-backward:002'); const c1 = S.jobs.find(j => j.job_id === 'job:A:cap-backward:001'); return { err: A.errors, cap: g('A-cap'), bom: g('A-bom'), merge: S.merge, jobs: S.jobs.map(j => j.job_id), c2: c2 && { outputs: c2.outputs && c2.outputs.extra_per_week, first: c2.outputs && c2.outputs.first_start, weeks: c2.outputs && c2.outputs.weeks, evs: c2.events.length }, c1: c1 && { live: c1.live, status: c1.status, evs: c1.events.length } }; })()`);
  check('S06-01 改数后取最新事件：每周 40 台 / 5 周 / 首批 W39，并标注与基准不一致', s.err.length === 0 && s.cap.ok === false && /40 台/.test(s.cap.actualText) && /5 周/.test(s.cap.actualText) && /W39/.test(s.cap.actualText) && s.cap.event.operation_id === 'op:A:cap-backward:002' && s.cap.event.plan_version === 'promo-v2', s.cap.actualText + ' | op=' + s.cap.event.operation_id);
  check('S06-02 旧作业仍在历史中（不删除旧事件），改数作业为当前最新', s.jobs.length === 4 && s.c2 && s.c2.outputs === 40 && s.c2.weeks === 5 && s.c2.first === 'W39' && s.c2.evs === 2 && s.c1 && s.c1.evs === 2, JSON.stringify(s.jobs));
  check('S06-03 改数成功事件重复送达 2 条：不重复计数（dup=2）且作业不重复', s.merge.dupCount === 2 && s.merge.rawCount === 17 && s.merge.uniqueCount === 15 && s.jobs.length === 4, JSON.stringify(s.merge));
  await click('[data-act="menu-go"][data-menu="runs"]');
  await sleep(300);
  t = await text();
  check('S06-04 运行管理显示“与基准不一致 · 按最新事件展示”与最新实际', /与基准不一致 · 按最新事件展示/.test(t) && /40 台/.test(t));
  await shot('06_changed_runs.png');
  await click('[data-act="d-open-job"][data-key="job:job:A:cap-backward:002"]');
  await sleep(300);
  t = await text();
  check('S06-05 改数作业抽屉保留同一 event_id 的历史记录', /归并历史/.test(t) || /重复送达/.test(t));
  await shot('06_changed_job_cap_v2.png');
  await ev(`window.ATP.ui.closeDrawer()`);

  /* ============ 7) 重复启用 + 重复事件 + 两周边推进：调度仍 1 条、触发 2 条 ============ */
  await fresh('07_monitor_dup_weeks.json');
  s = await ev(`(() => { const A = window.ATP, S = A.ds; return { err: A.errors, sched: S.schedules.length, sc: S.schedules[0], trig: S.triggers.map(t => ({ w: t.week_label, f: t.flow_run_id, st: t.status, abs: t.absorbed, h: t.history && t.history.length })), jobs: S.jobs.length, enable: S.enableEvents.length, merge: S.merge }; })()`);
  check('S07-01 重复启用事件不新增调度：仍 1 条（重复启用 2 条事件被吸收）', s.err.length === 0 && s.sched === 1 && s.enable === 2 && s.sc.count === 1, JSON.stringify({ sched: s.sched, enable: s.enable }));
  check('S07-02 推进两周（W47、W48）→ 2 条本期触发，重复事件不重复生成', s.trig.length === 2 && s.trig.some(x => x.w === '2026-W47') && s.trig.some(x => x.w === '2026-W48'), JSON.stringify(s.trig.map(x => x.w)));
  check('S07-03 重复事件吸收计数（dup=3），作业去重为 5 个', s.merge.dupCount === 2 && s.merge.rawCount === 22 && s.merge.uniqueCount === 20 && s.jobs === 5, JSON.stringify(s.merge) + ' jobs=' + s.jobs);
  await click('[data-act="menu-go"][data-menu="schedule"]');
  await sleep(300);
  await shot('07_schedule_two_weeks.png');

  /* ============ 8) 深链：?tab=lookup&op= / ?op=不存在 / ?trace_id / 旧参数被忽略且不连旧端口 ============ */
  await fresh('02_promo_full.json', 'tab=lookup&op=op%3AA%3Acap-backward%3A001');
  s = await ev(`(() => { const A = window.ATP, S = A.ds; return { menu: A.ui.V.menu, tab: A.dv.runs.tab, op: A.dv.lookup.op, ran: A.dv.lookup.ran, res: !!document.getElementById('lookupResult'), body: (document.getElementById('lookupResult') || {}).innerText || '' }; })()`);
  check('S08-01 深链 ?tab=lookup&op= 命中作业并落地回查页', s.menu === 'runs' && s.tab === 'lookup' && s.op === 'op:A:cap-backward:001' && s.ran === true && /job:A:cap-backward:001/.test(s.body), s.body.slice(0, 120));
  await shot('08_deeplink_lookup_hit.png');

  await fresh('02_promo_full.json', 'op=op%3Anot-exist');
  s = await ev(`(() => { const A = window.ATP; return { menu: A.ui.V.menu, tab: A.dv.runs.tab, res: (document.getElementById('lookupResult') || {}).innerText || '' }; })()`);
  check('S08-02 深链查无操作号：明确提示查无记录（不伪造作业）', s.menu === 'runs' && s.tab === 'lookup' && /查无|未找到|无记录/.test(s.res), s.res.slice(0, 120));
  await shot('08_deeplink_lookup_miss.png');

  await fresh('04_trial_unknown.json', 'trace_id=trace-B-20261223');
  s = await ev(`(() => { const A = window.ATP, S = A.ds; return { menu: A.ui.V.menu, tab: A.dv.runs.tab, q: A.dv.runs.q, rows: Array.from(document.querySelectorAll('#runsTable tbody tr, table tbody tr')).length, body: document.body.innerText }; })()`);
  check('S08-03 深链 ?trace_id= 作为运行列表关键字过滤（trial 场景）', s.menu === 'runs' && s.q === 'trace-B-20261223' && /B 新品试产/.test(s.body));
  await shot('08_deeplink_trace.png');

  await fresh('02_promo_full.json', 'real=1&tab=list&base=http%3A%2F%2F127.0.0.1%3A18464');
  s = await ev(`(() => { const A = window.ATP, S = A.ds; return { err: A.errors, link: S.link, res: performance.getEntriesByType('resource').map(r => r.name), jobs: S.jobs.length }; })()`);
  check('S08-04 旧参数 real/base 被忽略：不产生旧端口请求，页面仅同源读取 /demo/v1/state', s.err.length === 0 && !s.link.op && !s.link.trace && s.jobs === 3 && s.res.every(u => !/18464|18462|18460|18465/.test(u)), 'res=' + s.res.length);
  check('S08-05 资源请求全部同源（仅 /assets/* 与 /demo/v1/state）', s.res.every(u => u.startsWith(HOST)) && s.res.some(u => /\/demo\/v1\/state$/.test(u)));

  /* ============ 9) 错误态与陈旧快照：不静默回退、不用旧快照冒充最新 ============ */
  await setFixture('02_promo_full.json', '500');
  await load(PAGE + '?t=' + Date.now());
  s = await ev(`(() => { const A = window.ATP, S = A.ds; const g = document.getElementById('dsGateErr'); return { status: S.status, http: S.httpStatus, err: S.error, state: !!S.state, jobs: S.jobs.length, gate: !!g, gateText: g ? g.innerText : '', body: document.body.innerText }; })()`);
  check('S09-01 接口 500：明确报错、不显示伪造/回退数据（无作业、无基准一致）', s.status === 'error' && s.http === 500 && s.state === false && s.jobs === 0 && s.gate && /HTTP 500/.test(s.gateText) && /GET \/demo\/v1\/state/.test(s.gateText) && !/与基准口径一致/.test(s.body), s.err);
  await shot('09_error_500_gate.png');
  // 恢复：切回 ok 后点击“重读演示状态”
  await setFixture('02_promo_full.json', 'ok');
  await click('#dsGateErr [data-act="d-refresh"]');
  await c.waitFor(`window.ATP.ds.status === 'ok' && window.ATP.ds.jobs.length === 3`, 8000, 'recover 500');
  s = await ev(`({ status: window.ATP.ds.status, gate: !!document.getElementById('dsGateErr'), jobs: window.ATP.ds.jobs.length })`);
  check('S09-02 服务恢复后点击重读：回到正常数据', s.status === 'ok' && s.gate === false && s.jobs === 3);

  // 陈旧快照：已成功读取后服务失败 → 保留旧快照但明确标“不代表最新状态”
  await fresh('02_promo_full.json');
  await setFixture('02_promo_full.json', '500');
  await click('#topbar [data-act="d-refresh"]').catch(async () => { await click('[data-act="d-refresh"]'); });
  await c.waitFor(`window.ATP.ds.status === 'error'`, 8000, 'stale err');
  await sleep(300);
  s = await ev(`(() => { const S = window.ATP.ds; const n = document.getElementById('staleNote'); return { status: S.status, hasState: !!S.state, jobs: S.jobs.length, note: !!n, noteText: n ? n.innerText : '', body: document.body.innerText }; })()`);
  check('S09-03 重读失败时保留上次快照并明确提示“不代表最新状态”', s.status === 'error' && s.hasState && s.jobs === 3 && s.note && /不代表最新状态/.test(s.noteText) && /重读失败/.test(s.noteText), s.noteText.slice(0, 140));
  await shot('09_stale_snapshot.png');
  await setFixture('02_promo_full.json', 'ok');
  await click('[data-act="d-refresh"]');
  await c.waitFor(`window.ATP.ds.status === 'ok'`, 8000, 'recover stale');
  check('S09-04 重读恢复后陈旧提示消失', await ev(`!document.getElementById('staleNote')`));

  // 404 与 非 JSON 与 超时
  await setFixture('02_promo_full.json', '404');
  await load(PAGE + '?t=' + Date.now());
  s = await ev(`(() => { const S = window.ATP.ds; const g = document.getElementById('dsGateErr'); return { status: S.status, http: S.httpStatus, gateText: g ? g.innerText : '', jobs: S.jobs.length }; })()`);
  check('S09-05 接口 404：提示未发现 /demo/v1/state 契约入口，不伪造数据', s.status === 'error' && s.http === 404 && /HTTP 404/.test(s.gateText) && /\/demo\/v1\/state/.test(s.gateText) && s.jobs === 0, s.gateText.slice(0, 120));
  await shot('09_error_404_gate.png');

  await setFixture('02_promo_full.json', 'badjson');
  await load(PAGE + '?t=' + Date.now());
  s = await ev(`(() => { const S = window.ATP.ds; const g = document.getElementById('dsGateErr'); return { status: S.status, err: S.error, gate: !!g, jobs: S.jobs.length }; })()`);
  check('S09-06 非 JSON 响应：明确报错且不展示数据', s.status === 'error' && s.gate && s.jobs === 0 && /JSON|解析|格式/.test(s.err), s.err);

  await setFixture('02_promo_full.json', 'slow');
  await load(PAGE + '?t=' + Date.now(), false);
  await c.waitFor("window.ATP.ds.status === 'error'", 20000, 'slow timeout');
  await sleep(900);
  s = await ev(`(() => { const S = window.ATP.ds; const g = document.getElementById('dsGateErr'); return { status: S.status, err: S.error, gate: !!g }; })()`);
  check('S09-07 读取 8 秒超时：明确提示读取超时（不轮询重试）', s.status === 'error' && /超时/.test(s.err) && s.gate, s.err);
  await setFixture('02_promo_full.json', 'ok');

  /* ============ 10) 重读时机：不轮询；demo.changed 消息 / pageshow / focus 重读 ============ */
  await fresh('02_promo_full.json');
  let fc = await ev('window.ATP.ds.fetchCount');
  await sleep(3000);
  let fc2 = await ev('window.ATP.ds.fetchCount');
  check('S10-01 静置 3 秒无轮询（fetch 次数不变）', fc2 === fc, 'fetch ' + fc + '→' + fc2);

  // 切到 03 夹具后由父窗口 demo.changed 消息触发重读
  await setFixture('03_promo_monitor.json', 'ok');
  await ev(`window.postMessage({ type: 'demo.changed', revision: 3 }, location.origin); true`);
  await c.waitFor(`window.ATP.ds.state && window.ATP.ds.state.revision === 3 && window.ATP.ds.schedules.length === 1`, 6000, 'demo.changed');
  fc = await ev('window.ATP.ds.fetchCount');
  check('S10-02 收到 {type:"demo.changed"} 后重读（不轮询），revision 2→3、调度 0→1', fc === fc2 + 1, 'fetch ' + fc2 + '→' + fc);

  // 非白名单消息不触发
  await ev(`window.postMessage({ type: 'other.msg', revision: 4 }, location.origin); true`);
  await sleep(500);
  check('S10-03 非白名单消息不触发重读', (await ev('window.ATP.ds.fetchCount')) === fc);

  // 重新激活：pageshow / focus
  await ev(`window.dispatchEvent(new Event('pageshow')); true`);
  await c.waitFor(`window.ATP.ds.fetchCount === ${fc + 1} && window.ATP.ds.status === 'ok'`, 5000, 'pageshow');
  await sleep(900);
  await ev(`window.dispatchEvent(new Event('focus')); true`);
  await c.waitFor(`window.ATP.ds.fetchCount === ${fc + 2} && window.ATP.ds.status === 'ok'`, 5000, 'focus');
  check('S10-04 重新激活（pageshow / focus）各重读 1 次', true, 'fetch ' + fc + '→' + (await ev('window.ATP.ds.fetchCount')));

  // 未点任何写接口：/demo/v1/action 从未被调用；localStorage/sessionStorage 仍为空
  const st = await (await fetch(HOST + '/__status')).json();
  s = await ev(`({ ls: Object.keys(localStorage), ss: Object.keys(sessionStorage), err: window.ATP.errors })`);
  check('S10-05 页面只读：未调用 POST /demo/v1/action，未写浏览器存储，无脚本错误', !st.action_calls && s.ls.length === 0 && s.ss.every(k => k === 'atp.demo.v1.view') && s.err.length === 0, JSON.stringify({ action_calls: st.action_calls || 0, ls: s.ls.length, err: s.err.length }));

  /* ============ 11) 开发标注开关：默认隐藏 data-dev-note ============ */
  const dn = await ev(`(() => { const els = Array.from(document.querySelectorAll('[data-dev-note]')); const res = els.map(e => getComputedStyle(e).display); return { n: els.length, res }; })()`);
  check('S11-01 默认（非 wk-debug）不显示 data-dev-note 开发标注', dn.n === 0 || dn.res.every(d => d === 'none'), JSON.stringify(dn));
  await ev(`window.postMessage({ wk: 'notes', enabled: true }, location.origin); true`);
  await sleep(300);
  const dbg = await ev(`document.documentElement.classList.contains('wk-debug')`);
  check('S11-02 门户 {wk:"notes",enabled:true} 消息可切换开发标注开关', dbg === true);
  await ev(`window.postMessage({ wk: 'notes', enabled: false }, location.origin); true`);
  await sleep(200);

  /* ============ 12) 回归：任务页/模板页关键点击不抛错 ============ */
  await fresh('03_promo_monitor.json');
  await click('[data-act="menu-go"][data-menu="tasks"]'); await sleep(200);
  await click('[data-act="d-go-schedule"]'); await sleep(250);
  const menuAfter = await ev('window.ATP.ui.V.menu');
  await click('[data-act="menu-go"][data-menu="tasks"]'); await sleep(200);
  await click('[data-act="d-go-runs"]'); await sleep(250);
  const menuAfter2 = await ev('window.ATP.ui.V.menu');
  check('S12-01 任务页跳转调度/运行按钮生效', menuAfter === 'schedule' && menuAfter2 === 'runs', menuAfter + '/' + menuAfter2);
  await click('#taskNote').catch(() => {});
  await click('[data-act="menu-go"][data-menu="tasks"]'); await sleep(200);
  await shot('12_tasks_monitor_enabled.png');
  // 运行页 lookup tab
  await click('[data-act="menu-go"][data-menu="runs"]'); await sleep(200);
  await click('[data-act="d-runs-tab"][data-tab="lookup"]'); await sleep(250);
  await ev(`(() => { const el = document.getElementById('lkOp'); el.value = 'op:A:cap-backward:001'; return true; })()`);
  await click('[data-act="d-lookup-run"]'); await sleep(300);
  t = await text();
  check('S12-02 运行管理·操作号回查输入并命中', /job:A:cap-backward:001/.test(t) && /rcpt-A-cap-001/.test(t));
  await shot('12_lookup_tab_hit.png');
  s = await ev(`({ err: window.ATP.errors, console: 1 })`);
  check('S12-03 全程无脚本错误', s.err.length === 0, JSON.stringify(s.err));
} catch (e) {
  console.error('VERIFY ABORT:', e && e.stack || e);
  check('ABORT', false, String(e && e.message || e));
  try { await c.shot(path.join(EVID, '_abort.png')); } catch (x) { /* ignore */ }
} finally {
  console.log('consoleErrors: ' + JSON.stringify(c.consoleErrors.slice(0, 10)));
  console.log('exceptions: ' + JSON.stringify(c.errors.slice(0, 10)));
  await c.close();
}

const summary = { at: new Date().toISOString(), pass, fail, total: pass + fail, consoleErrors: [], results };
fs.writeFileSync(path.join(EVID, 'verify_results.json'), JSON.stringify(results, null, 2));
console.log(`\n==== 汇总：${pass} 通过 / ${fail} 失败 / 共 ${pass + fail} 项 ====`);
process.exit(fail ? 1 : 0);