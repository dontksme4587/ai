// 正式页面冒烟：验证 auto.html 的真实创建入口与向导交互，不依赖旧版 ATP 演示标志。
import { launch, sleep } from './cdp.mjs';
const URL0 = process.env.AUTO_URL || 'http://127.0.0.1:18459/auto.html';
const c = await launch({ port: 9378, width: 1500, height: 1000, url: 'about:blank' });
const result = { url: URL0, checks: [], consoleErrors: [], exceptions: [] };
const check = (name, ok, detail='') => { result.checks.push({ name, ok, detail }); if (!ok) throw new Error(name + (detail ? ': ' + detail : '')); };
try {
  await c.send('Page.navigate', { url: URL0 }); await sleep(1200);
  check('正式页面标题', await c.ev(`document.title === '自动化任务'`));
  check('任务管理入口', await c.ev(`document.body.innerText.includes('任务管理')`));
  check('新建任务按钮', await c.ev(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='新建任务')`));
  await c.ev(`(()=>{[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='新建任务').click();return true})()`); await sleep(250);
  check('创建向导打开', await c.ev(`document.querySelector('dialog')?.innerText.includes('创建自动化任务')`));
  check('三种创建入口', await c.ev(`['描述工作','选择已有流程','从模板创建'].every(x=>document.querySelector('dialog')?.innerText.includes(x))`));
  check('业务语言输入', await c.ev(`!!document.querySelector('dialog textarea[aria-label="希望系统完成什么工作"]')`));
  await c.ev(`(()=>{[...document.querySelectorAll('dialog button')].find(x=>x.textContent.trim().startsWith('选择已有流程')).click();return true})()`); await sleep(150);
  check('已有流程入口可切换', await c.ev(`document.querySelector('dialog')?.innerText.includes('当前可用') || document.querySelector('dialog')?.innerText.includes('当前没有可执行流程')`));
  await c.ev(`(()=>{[...document.querySelectorAll('dialog button')].find(x=>x.textContent.trim().startsWith('从模板创建')).click();return true})()`); await sleep(150);
  check('模板入口可切换', await c.ev(`document.querySelector('dialog')?.innerText.includes('已发布模板') || document.querySelector('dialog')?.innerText.includes('当前没有已发布模板')`));
  await c.ev(`document.querySelector('dialog')?.close()`);
  result.consoleErrors = c.consoleErrors; result.exceptions = c.errors;
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  result.error = e.message; result.consoleErrors = c.consoleErrors; result.exceptions = c.errors;
  console.error('SMOKE FAIL', JSON.stringify(result, null, 2)); process.exitCode = 1;
} finally { await c.close(); }

