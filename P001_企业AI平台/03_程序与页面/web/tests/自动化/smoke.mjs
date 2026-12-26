// 原型冒烟：载入页面，等首次读取落定，输出状态与关键 DOM 信息
import { launch, sleep } from './cdp.mjs';

const URL0 = process.env.DEMO_URL || 'http://127.0.0.1:18614/index.html';
const c = await launch({ port: 9378, width: 1500, height: 1000, url: 'about:blank' });
try {
  await c.send('Page.navigate', { url: URL0 });
  await c.waitFor('window.ATP_READY === true && window.ATP_DS_READY === true', 15000, 'ATP ready');
  await sleep(400);
  const info = await c.ev(`(() => {
    const A = window.ATP, S = A.ds;
    return {
      title: document.title,
      errors: A.errors,
      status: S.status, error: S.error, http: S.httpStatus,
      revision: S.state && S.state.revision, session: S.state && S.state.session_id, clock: S.state && S.state.clock, scenario: S.state && S.state.scenario,
      merge: S.merge, jobs: S.jobs.length, flows: S.flows.length, triggers: S.triggers.length, schedules: S.schedules.length,
      monitorEnabled: S.monitorEnabled, counts: A.ds.counts(),
      checks: S.summary.checks.map(c => ({ key: c.key, ok: c.ok, actual: c.actualText })),
      menu: A.ui.V.menu, view: A.ui.V.runs && A.ui.V.runs.tab,
      bodyText: document.body.innerText.slice(0, 1200)
    };
  })()`);
  console.log(JSON.stringify(info, null, 2));
  console.log('consoleErrors:', JSON.stringify(c.consoleErrors));
  console.log('exceptions:', JSON.stringify(c.errors));
} catch (e) {
  console.error('SMOKE FAIL', e.message);
  console.log('consoleErrors:', JSON.stringify(c.consoleErrors));
  console.log('exceptions:', JSON.stringify(c.errors));
  process.exitCode = 1;
} finally {
  await c.close();
}