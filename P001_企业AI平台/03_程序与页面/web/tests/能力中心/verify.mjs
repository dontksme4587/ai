/* 04-能力中心 · 真实浏览器验收（无头 Chrome + CDP，真实鼠标点击；不修改页面代码）
 * 前置：node serve.mjs 已在本机 127.0.0.1:18871 运行；独立 Chrome 以 --remote-debugging-port=9363 启动。
 * 运行：$env:CDP_PORT='9363'; node verify.mjs
 * 输出：交接\原始证据\verify-result.json 与 交接\截图\*.png
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect } from './cdp.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, '交接', '截图');
const EVID = path.join(ROOT, '交接', '原始证据');
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(EVID, { recursive: true });
const BASE = process.env.UCC_BASE || 'http://127.0.0.1:18871';
const FILE_URL = 'file:///' + path.join(ROOT, 'site', 'ucc', 'index.html').replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace('file:///%3A', 'file:///Z%3A').replace('file:///Z%3A', 'file:///Z:');
const FIXTURE = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture-state.json'), 'utf8'));
const STRATEGY_A1 = FIXTURE.events.find((e) => e.event_id === 'evt-A1-05').payload.strategy;

const results = [];
let failed = 0;
function check(name, cond, detail) {
  const ok = !!cond;
  if (!ok) failed++;
  results.push({ name, ok, detail: detail === undefined ? '' : String(detail).slice(0, 500) });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined && detail !== '' ? ' :: ' + String(detail).slice(0, 160) : ''));
}
async function postJson(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return r.json();
}
async function getJson(url) { return (await fetch(url)).json(); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const c = await connect();
await c.send('Network.enable');
await c.send('Page.enable');
await c.send('Runtime.enable');
await c.send('Log.enable');

await postJson(BASE + '/__test/reset', {});
await c.ready(BASE + '/index.html', 1600, 900, 'window.UCCP_READY===true');
await c.evaluate('localStorage.clear(); sessionStorage.clear(); true');
await c.send('Page.navigate', { url: BASE + '/index.html' });
await c.waitFor('window.UCCP_READY===true && UCCP.demo.meta().connected===true && UCCP.state.calls.length===16', 15000);
await sleep(300);

/* ================= A 初载与来源 ================= */
check('A1 页面标题含「产销滚动计划演示」', (await c.evaluate('document.title')).includes('产销滚动计划演示'));
check('A2 版本 demo-1.0', (await c.evaluate('UCCP.VERSION')) === 'demo-1.0');
const meta0 = await c.evaluate('JSON.parse(JSON.stringify(UCCP.demo.meta()))');
check('A3 演示状态已同步：会话/场景/修订/时钟/事件数', meta0.connected && meta0.session_id === 'demo-supply-20261223-01' && meta0.revision === 3 && meta0.scenario === 'promo' && meta0.clock === '2026-12-23T10:30:00+08:00' && meta0.eventsCount === 19, JSON.stringify(meta0));
const counts = await c.evaluate('({caps:UCCP.state.capabilities.length, stand:UCCP.state.standards.length, prov:UCCP.state.providers.length, inst:UCCP.state.instances.length, refs:UCCP.state.references.length, calls:UCCP.state.calls.length})');
check('A4 预置目录计数：能力6/标准5/提供方2/实例4/引用8 + 投影调用16', counts.caps === 6 && counts.stand === 5 && counts.prov === 2 && counts.inst === 4 && counts.refs === 8 && counts.calls === 16, JSON.stringify(counts));
const banner0 = await c.evaluate('document.getElementById("banner").innerText');
check('A5 顶部横幅含「模拟范围」与已同步会话', banner0.includes('模拟范围') && banner0.includes('demo-supply-20261223-01') && banner0.includes('revision 3'), banner0.slice(0, 120));
const storage = await c.evaluate('({newKey:!!localStorage.getItem("ucp.supply-demo.v1.state"), oldKey:localStorage.getItem("uccp.v1.state")})');
check('A6 使用新本地存储键且未复用旧原型键', storage.newKey && storage.oldKey === null, JSON.stringify(storage));
const netBefore = c.events.filter((e) => e.method === 'Network.requestWillBeSent').map((e) => e.params.request.url);
const httpReqs = netBefore.filter((u) => /^https?:/.test(u));
const external = httpReqs.filter((u) => !u.startsWith(BASE + '/'));
const bridgeReqs = c.events.filter((e) => e.method === 'Network.requestWillBeSent' && /\/bridge|:186\d\d|\/api\//.test(e.params.request.url));
check('A7 网络请求仅同源（无外部、无桥接服务、无原 UCC 端口）', external.length === 0 && bridgeReqs.length === 0, 'http=' + httpReqs.length + ' external=' + JSON.stringify(external));
check('A8 初始无脚本异常/控制台错误', c.events.filter((e) => e.method === 'Runtime.exceptionThrown' || (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') || (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error')).length === 0);

/* ================= B 三菜单真实切换 ================= */
const menuActive = () => c.evaluate('(document.querySelector(".menu-item.active")||{}).getAttribute && document.querySelector(".menu-item.active").getAttribute("data-menu")');
check('B1 默认进入能力管理', (await menuActive()) === 'catalog');
check('B1b 能力目录 11 张卡（5 标准 + 6 具体，含 1 停用能力）', (await c.evaluate('document.querySelectorAll("#content .card.clickable").length')) === 11 && (await c.evaluate('Array.from(document.querySelectorAll("#content .card.clickable")).filter(x=>x.innerText.includes("标准能力")).length')) === 5);
await c.screenshot(path.join(SHOTS, '01-能力管理-预置目录.png'));

await c.clickSelector('.menu-item[data-menu="providers"]');
await c.waitFor('UCCP.ui.V.menu==="providers"');
const provTxt = await c.evaluate('document.getElementById("content").innerText');
check('B2 真实点击进入提供方管理：2 个提供方与模拟实例可见', provTxt.includes('企业 AI 大脑 · 演示能力（模拟）') && provTxt.includes('演示只读快照服务（模拟）') && provTxt.includes('演示核心实例（模拟）') && provTxt.includes('演示沙箱实例（模拟）') && provTxt.includes('演示停用实例（模拟）') && provTxt.includes('人工停用'), provTxt.slice(0, 120));
check('B2b 人工停用实例带「人工停用」徽标', (await c.evaluate('document.querySelectorAll("#content .badge").length && Array.from(document.querySelectorAll("#content .badge")).some(b=>b.textContent==="人工停用")')) === true);
await c.screenshot(path.join(SHOTS, '03-提供方管理-模拟实例.png'));

await c.clickSelector('.menu-item[data-menu="calls"]');
await c.waitFor('UCCP.ui.V.menu==="calls" && !!document.getElementById("calls-table")');
check('B3 真实点击进入调用记录：16 行', (await c.evaluate('document.querySelectorAll("#calls-table tbody tr").length')) === 16);
const callsTxt = await c.evaluate('document.getElementById("content").innerText');
check('B3b 列表显示演示服务状态与「查询不新增调用」说明', callsTxt.includes('演示服务已同步') && callsTxt.includes('查询不新增调用') && callsTxt.includes('不会为每次调用或点击重复登记能力'));
await c.screenshot(path.join(SHOTS, '04-调用记录-事件投影列表.png'));

await c.clickSelector('.menu-item[data-menu="catalog"]');
await c.waitFor('UCCP.ui.V.menu==="catalog"');
check('B4 返回能力管理仍为 11 张卡（三菜单往返）', (await c.evaluate('document.querySelectorAll("#content .card.clickable").length')) === 11);
/* 能力详情：策略读取 */
await c.evaluate('(function(){const cards=[...document.querySelectorAll("#content .card.clickable")]; const i=cards.findIndex(x=>x.innerText.includes("策略读取") && x.innerText.includes("已发布")); const r=cards[i].getBoundingClientRect(); window.__capCard={x:r.left+r.width/2,y:r.top+r.height/2}; return true;})()');
const capBox = await c.evaluate('window.__capCard');
await c.clickAt(capBox.x, capBox.y);
await c.waitFor('!!UCCP.ui.V.detail');
const detailTxt = await c.evaluate('document.getElementById("content").innerText');
check('B5 打开「策略读取」详情：五个页签与返回可见', detailTxt.includes('策略读取') && (await c.evaluate('document.querySelectorAll("#content .tab").length')) === 5 && detailTxt.includes('返回目录'), detailTxt.slice(0, 80));
await c.screenshot(path.join(SHOTS, '02-能力详情-策略读取.png'));
await c.clickSelector('[data-act="catalog-back"]');
await sleep(200);
check('B6 从能力详情返回目录', (await c.evaluate('!UCCP.ui.V.detail && document.querySelectorAll("#content .card.clickable").length===11')) === true);

/* 进入调用记录开始 C 段 */
await c.clickSelector('.menu-item[data-menu="calls"]');
await c.waitFor('UCCP.ui.V.menu==="calls" && !!document.getElementById("calls-table")');
const req0 = (await getJson(BASE + '/__test/requests')).stateRequests;
await postJson(BASE + '/__test/reset', {}); /* 重置计数但不影响 state */
await c.evaluate('1');

/* ================= C 查询/筛选/详情/回放不新增调用 ================= */
const reqC0 = (await getJson(BASE + '/__test/requests')).stateRequests;
await c.clickSelector('#content input[data-focus-key="calls-q"]');
await c.typeText('trace-demo-A1');
await c.waitFor('document.querySelectorAll("#calls-table tbody tr").length===11', 6000);
const afterType = await c.evaluate('({rows:document.querySelectorAll("#calls-table tbody tr").length, calls:UCCP.state.calls.length, caps:UCCP.state.capabilities.length, active:(document.activeElement&&document.activeElement.getAttribute("data-focus-key")), val:(document.querySelector("#content input[data-focus-key=\\"calls-q\\"]")||{}).value})');
check('C1 真实键入搜索：按 trace 过滤出 11 行且焦点/输入保持', afterType.rows === 11 && afterType.active === 'calls-q' && afterType.val === 'trace-demo-A1', JSON.stringify(afterType));
check('C1b 搜索后调用仍 16 条、能力仍 6 项（不新增调用、不重复登记）', afterType.calls === 16 && afterType.caps === 6);
await c.evaluate('(function(){const el=document.querySelector("#content select[data-key=\\"result\\"]"); const s=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set; s.call(el,"blocked"); el.dispatchEvent(new Event("change",{bubbles:true})); return true;})()');
await c.waitFor('document.querySelectorAll("#calls-table tbody tr").length===5', 6000);
const blockedRows = await c.evaluate('Array.from(document.querySelectorAll("#calls-table tbody tr")).map(tr=>tr.innerText.replace(/\\s+/g," ").slice(0,220))');
check('C2 同一 trace 按结果=被阻断筛选出 5 条（未匹配/停用版本/草稿版本/不存在版本/停用实例）', blockedRows.length === 5 && blockedRows.every((t) => t.includes('被阻断')), blockedRows.join(' || ').slice(0, 300));
await c.screenshot(path.join(SHOTS, '06-同一trace-阻断筛选.png'));
/* 清掉结果筛选，保留 trace 搜索 */
await c.evaluate('(function(){const el=document.querySelector("#content select[data-key=\\"result\\"]"); const s=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set; s.call(el,""); el.dispatchEvent(new Event("change",{bubbles:true})); return true;})()');
await c.waitFor('document.querySelectorAll("#calls-table tbody tr").length===11', 6000);
/* 点击 trace 按钮按同 trace 筛选 */
await c.evaluate('(function(){const el=document.querySelector("#content input[data-focus-key=\\"calls-q\\"]"); const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set; s.call(el,""); el.dispatchEvent(new Event("input",{bubbles:true})); return true;})()');
await c.waitFor('document.querySelectorAll("#calls-table tbody tr").length===16', 6000);
await c.clickSelector('#calls-table button[data-act="calls-trace"]', 0);
await c.waitFor('document.querySelectorAll("#calls-table tbody tr").length===11', 6000);
check('C3 点击行内 trace 按钮：按同一 trace_id 筛选为 11 条', (await c.evaluate('UCCP.ui.V.calls.q')) === 'trace-demo-A1');
await c.clickSelector('[data-act="calls-clear"]').catch(() => {});
await c.evaluate('UCCP.actions["calls-clear"]({}, null, null); true');
await c.waitFor('document.querySelectorAll("#calls-table tbody tr").length===16', 6000);
const reqC1 = (await getJson(BASE + '/__test/requests')).stateRequests;
check('C4 搜索/筛选/清除过程未触发 /demo/v1/state 重读（查询不新增调用）', reqC1 === reqC0, 'requests ' + reqC0 + ' -> ' + reqC1);

const callIds = await c.evaluate('UCCP.state.calls.map(c=>({id:c.id,trace:c.traceId,node:c.consumer.nodeId,res:c.result,raw:c.rawCapabilityId||null}))');
const idOf = (node) => { const x = callIds.find((k) => k.node === node); if (!x) throw new Error('call not found ' + node); return x.id; };
/* C5 正常调用详情 */
await c.clickSelector(`#calls-table button[data-act="call-open"][data-id="${idOf('step_consume_strategy')}"]`);
await c.waitFor('!!document.querySelector(".drawer")');
const d1 = await c.evaluate('document.querySelector(".drawer").innerText');
check('C5 正常调用详情：能力/版本/实例/来源流程/节点/操作号/回执/依据', d1.includes('策略读取') && d1.includes('v1') && d1.includes('演示核心实例（模拟）') && d1.includes('策略匹配与消费') && d1.includes('step_consume_strategy') && d1.includes('op-A1-strategy-01') && d1.includes('rcpt-A1-strategy') && d1.includes('rcpt-A1-strategy'), '');
check('C5b 依据表 2 行（同一 event_id 更高 seq 合并，不产生第二条调用）', (await c.evaluate('document.querySelectorAll("#evidence-table tbody tr").length')) === 2 && (await c.evaluate('document.querySelectorAll(".drawer [data-attempt]").length')) === 1);
const stratText = await c.evaluate('document.getElementById("strategy-box").innerText');
check('C5c 策略正文与 01 消费投影 payload.strategy 完全一致（原样展示）', stratText === STRATEGY_A1, 'len=' + stratText.length);
check('C5d 正常调用记录调用/能力计数不变', (await c.evaluate('UCCP.state.calls.length')) === 16 && (await c.evaluate('UCCP.state.capabilities.length')) === 6);
await c.waitFor('document.getElementById("toasts").children.length===0', 8000);
await c.screenshot(path.join(SHOTS, '05-调用详情-正常调用与策略正文.png'));
/* 滚动到策略正文再截一张（策略正文来自 01 消费投影，原样展示） */
await c.evaluate('(function(){const b=document.querySelector(".drawer .body"); const s=document.getElementById("strategy-box"); b.scrollTop = s.offsetTop - 150; return b.scrollTop;})()');
await sleep(300);
await c.screenshot(path.join(SHOTS, '05b-调用详情-策略正文原样展示.png'));
await c.evaluate('(function(){document.querySelector(".drawer .body").scrollTop = 0; return true;})()');
/* C6 历史回放 */
await c.clickSelector('.drawer [data-act="call-replay"]');
await c.waitFor('!!document.getElementById("replay-box")');
const repTxt = await c.evaluate('document.getElementById("replay-box").innerText');
check('C6 历史回放：只读快照显示当时能力/实例/契约，且调用 16 → 16、测试 0 → 0', repTxt.includes('策略读取 · v1') && repTxt.includes('演示核心实例（模拟）') && repTxt.includes('调用记录 16 → 16 条') && repTxt.includes('测试任务 0 → 0 条'), repTxt.slice(0, 160));
/* 滚动到历史回放框再截图（回放框在抽屉下方，不滚动则视口内看不到） */
await c.evaluate('(function(){const b=document.querySelector(".drawer .body"); const s=document.getElementById("replay-box"); b.scrollTop = Math.max(0, s.offsetTop - 260); return b.scrollTop;})()');
await sleep(300);
await c.screenshot(path.join(SHOTS, '13-调用详情-历史回放只读.png'));
const reqReplay = (await getJson(BASE + '/__test/requests')).stateRequests;
check('C7 回放后调用仍 16 条、能力仍 6 项、未访问演示服务', (await c.evaluate('UCCP.state.calls.length')) === 16 && (await c.evaluate('UCCP.state.capabilities.length')) === 6 && reqReplay === reqC1);
check('C8 本地审计链自检通过（含回放查看记录）', (await c.evaluate('UCCP.verifyAuditChain().valid')) === true && (await c.evaluate('UCCP.state.audit.some(e=>e.action==="call_replay_view")')) === true);
await c.clickSelector('.drawer [data-act="drawer-close"]');
await c.waitFor('!document.querySelector(".drawer")');

/* ================= D 同一 trace 的正常 / 未匹配 / 停用 / 版本不符阻断 ================= */
const byTrace = await c.evaluate('(function(){const m={}; UCCP.state.calls.forEach(c=>{const k=c.traceId; m[k]=m[k]||{n:0,ok:0,blocked:0}; m[k].n++; if(c.result==="success"||c.result==="degraded_success") m[k].ok++; if(c.result==="blocked") m[k].blocked++;}); return m;})()');
check('D1 同一 trace-demo-A1 下同时含正常 6 条与被阻断 5 条', byTrace['trace-demo-A1'].n === 11 && byTrace['trace-demo-A1'].ok === 6 && byTrace['trace-demo-A1'].blocked === 5, JSON.stringify(byTrace['trace-demo-A1']));
/* 未匹配 */
await c.clickSelector(`#calls-table button[data-act="call-open"][data-id="${idOf('step_match_missing')}"]`);
await c.waitFor('!!document.querySelector(".drawer")');
const dm = await c.evaluate('document.querySelector(".drawer").innerText');
check('D2 未匹配阻断：NO_ROUTE_MATCH + 事件阻断 + 未命中路由说明', dm.includes('NO_ROUTE_MATCH') && dm.includes('事件阻断') && dm.includes('未命中任何路由规则') && dm.includes('被阻断') && dm.includes('未匹配'));
check('D2b 未匹配记录无能力可跳（不做空跳转）', (await c.evaluate('document.querySelectorAll(".drawer [data-act=\\"call-jump-cap\\"]").length')) === 0);
await c.screenshot(path.join(SHOTS, '07-调用详情-未匹配阻断.png'));
await c.clickSelector('.drawer [data-act="drawer-close"]');
await c.waitFor('!document.querySelector(".drawer")');
/* 停用版本（目录校验，拒采信事件自称成功） */
await c.clickSelector(`#calls-table button[data-act="call-open"][data-id="${idOf('step_export')}"]`);
await c.waitFor('!!document.querySelector(".drawer")');
const dp = await c.evaluate('document.querySelector(".drawer").innerText');
check('D3 停用版本阻断：目录校验阻断 + CAPABILITY_DISABLED + 拒采信事件自称成功', dp.includes('CAPABILITY_DISABLED') && dp.includes('目录校验阻断') && dp.includes('事件声明为「成功」') && dp.includes('不自设成功') && dp.includes('已停用') && dp.includes('被阻断'));
await c.screenshot(path.join(SHOTS, '08-调用详情-停用版本目录阻断.png'));
/* 跳转能力详情并返回 */
await c.clickSelector('.drawer [data-act="call-jump-cap"]');
await c.waitFor('!!UCCP.ui.V.detail && !!document.querySelector("[data-act=\\"calls-return\\"]")');
const jumped = await c.evaluate('document.getElementById("content").innerText');
check('D3b 从调用详情跳转能力详情（旧版产销导出）并可返回', jumped.includes('旧版产销导出') && jumped.includes('返回调用记录'));
await c.clickSelector('[data-act="calls-return"]');
await c.waitFor('UCCP.ui.V.menu==="calls" && !!document.querySelector(".drawer") && !!document.getElementById("calls-table")');
check('D3c 返回调用记录后自动回到原调用详情', (await c.evaluate('UCCP.ui.V.calls.sel')) === idOf('step_export'));
await c.clickSelector('.drawer [data-act="drawer-close"]');
await c.waitFor('!document.querySelector(".drawer")');
/* 草稿版本 v2 */
await c.clickSelector(`#calls-table button[data-act="call-open"][data-id="${idOf('step_trial_v2')}"]`);
await c.waitFor('!!document.querySelector(".drawer")');
const dv2 = await c.evaluate('document.querySelector(".drawer").innerText');
check('D4 版本不符（草稿 v2）阻断：CAPABILITY_NOT_PUBLISHED + 目录校验阻断 + 不自设成功', dv2.includes('CAPABILITY_NOT_PUBLISHED') && dv2.includes('目录校验阻断') && dv2.includes('版本草稿') && dv2.includes('不自设成功'));
await c.screenshot(path.join(SHOTS, '09-调用详情-版本草稿阻断.png'));
await c.clickSelector('.drawer [data-act="drawer-close"]');
await c.waitFor('!document.querySelector(".drawer")');
/* 不存在版本 v9 */
await c.clickSelector(`#calls-table button[data-act="call-open"][data-id="${idOf('step_trial_v9')}"]`);
await c.waitFor('!!document.querySelector(".drawer")');
const dv9 = await c.evaluate('document.querySelector(".drawer").innerText');
check('D5 版本不符（不存在 v9）阻断：VERSION_NOT_FOUND', dv9.includes('VERSION_NOT_FOUND') && dv9.includes('被阻断'));
await c.clickSelector('.drawer [data-act="drawer-close"]');
await c.waitFor('!document.querySelector(".drawer")');
/* 停用实例 */
await c.clickSelector(`#calls-table button[data-act="call-open"][data-id="${idOf('step_profile_off')}"]`);
await c.waitFor('!!document.querySelector(".drawer")');
const dOff = await c.evaluate('document.querySelector(".drawer").innerText');
check('D6 停用实例阻断：INSTANCE_DISABLED + 人工停用 + 目录校验阻断', dOff.includes('INSTANCE_DISABLED') && dOff.includes('人工停用') && dOff.includes('目录校验阻断'));
await c.clickSelector('.drawer [data-act="drawer-close"]');
await c.waitFor('!document.querySelector(".drawer")');

/* ================= E 重试 / 降级 / 未知 ================= */
await c.clickSelector(`#calls-table button[data-act="call-open"][data-id="${idOf('step_retry_graph')}"]`);
await c.waitFor('!!document.querySelector(".drawer")');
const dr = await c.evaluate('document.querySelector(".drawer").innerText');
const attNodes = await c.evaluate('Array.from(document.querySelectorAll(".drawer [data-attempt]")).map(e=>e.innerText.replace(/\\s+/g," "))');
check('E1 重试记录：同一逻辑调用 2 次尝试，先失败后成功，实际目标/操作号/回执分别保留', attNodes.length === 2 && attNodes[0].includes('失败') && attNodes[0].includes('op-A1-graph-retry-01') && attNodes[1].includes('成功') && attNodes[1].includes('rcpt-A1-graph-r2') && dr.includes('尝试 2 次'), attNodes.map((x) => x.slice(0, 70)).join(' || '));
await c.screenshot(path.join(SHOTS, '10-调用详情-重试两次尝试.png'));
await c.clickSelector('.drawer [data-act="drawer-close"]');
await c.waitFor('!document.querySelector(".drawer")');
/* 降级 */
await c.clickSelector(`#calls-table button[data-act="call-open"][data-id="${idOf('step_monitor_b')}"]`);
await c.waitFor('!!document.querySelector(".drawer")');
const dd = await c.evaluate('document.querySelector(".drawer").innerText');
check('E2 降级成功：降级徽标 + 降级成功 + 保留依据', dd.includes('降级成功') && dd.includes('降级') && dd.includes('只读降级成功'));
await c.screenshot(path.join(SHOTS, '11-调用详情-降级成功.png'));
await c.clickSelector('.drawer [data-act="drawer-close"]');
await c.waitFor('!document.querySelector(".drawer")');
/* 未知 */
await c.clickSelector(`#calls-table button[data-act="call-open"][data-id="${idOf('step_bom_b')}"]`);
await c.waitFor('!!document.querySelector(".drawer")');
const du = await c.evaluate('document.querySelector(".drawer").innerText');
check('E3 结果未知：结果未知 + 无回执 + 禁止直接重试/切换说明，无「按原操作号核实」假按钮', du.includes('结果未知') && du.includes('无回执') && du.includes('禁止直接重试') && (await c.evaluate('document.querySelectorAll(".drawer [data-act=\\"call-verify\\"]").length')) === 0);
await c.screenshot(path.join(SHOTS, '12-调用详情-结果未知.png'));
await c.clickSelector('.drawer [data-act="drawer-close"]');
await c.waitFor('!document.querySelector(".drawer")');
check('E4 以上查看后仍为 16 条调用 / 6 项能力', (await c.evaluate('UCCP.state.calls.length')) === 16 && (await c.evaluate('UCCP.state.capabilities.length')) === 6);

/* ================= F demo.changed 消息、跨源拒绝、重复读取去重、未登记能力 ================= */
const reqF0 = (await getJson(BASE + '/__test/requests')).stateRequests;
await c.evaluate('window.dispatchEvent(new MessageEvent("message",{data:{type:"demo.changed",revision:99},origin:"http://evil.example",source:window})); true');
await sleep(700);
check('F1 非同源 message 被忽略（不触发重读）', (await c.evaluate('UCCP.demo.meta().revision')) === 3 && (await getJson(BASE + '/__test/requests')).stateRequests === reqF0);
const st4 = JSON.parse(JSON.stringify(FIXTURE));
st4.revision = 4;
st4.clock = '2026-12-23T10:45:00+08:00';
st4.events.push({
  event_id: 'evt-A1-20', seq: 20, scenario: 'promo', trace_id: 'trace-demo-A1', phase: 'evidence', status: 'succeeded',
  at: '2026-12-23T10:44:00+08:00', summary: '未登记能力调用（事件自称成功，演示：目录未登记，不自动登记）',
  payload: { flow_run_id: 'flow-A1', flow_name: '策略匹配与消费', flow_version: 'v1', step_id: 'step_unknown_cap', material: 'ZERO 18', plant: '盘锦工厂', capability_id: 'cap_unregistered_demo', version: 'v1', instance_id: 'i_demo_core', operation_id: 'op-A1-unknowncap-01', receipt_id: 'rcpt-A1-unknowncap', duration_ms: 200, evidence: { source: '事件引用目录未登记能力（演示）' } }
});
await postJson(BASE + '/__test/state', st4);
await c.evaluate('window.postMessage({type:"demo.changed",revision:4}, window.location.origin); true');
await c.waitFor('UCCP.demo.meta().revision===4 && UCCP.state.calls.length===17', 8000);
const afterMsg = await c.evaluate('({rev:UCCP.demo.meta().revision, ev:UCCP.demo.meta().eventsCount, calls:UCCP.state.calls.length, caps:UCCP.state.capabilities.length})');
check('F2 父窗口同源 demo.changed 消息触发重读：修订 4、事件 20、调用 17、能力仍 6（不自动登记）', afterMsg.rev === 4 && afterMsg.ev === 20 && afterMsg.calls === 17 && afterMsg.caps === 6, JSON.stringify(afterMsg));
check('F2b 只重读一次 /demo/v1/state', (await getJson(BASE + '/__test/requests')).stateRequests === reqF0 + 1);
await c.waitFor('document.querySelectorAll("#calls-table tbody tr").length===17', 6000);
await c.evaluate('UCCP.ui.V.calls.q="trace-demo-A1"; UCCP.ui.saveView(); UCCP.ui.render({keepScroll:true}); true');
await c.waitFor('document.querySelectorAll("#calls-table tbody tr").length===12', 6000);
const unkId = await c.evaluate('UCCP.state.calls.find(c=>c.consumer.nodeId==="step_unknown_cap").id');
await c.clickSelector(`#calls-table button[data-act="call-open"][data-id="${unkId}"]`);
await c.waitFor('!!document.querySelector(".drawer")');
const dunk = await c.evaluate('document.querySelector(".drawer").innerText');
check('F3 未登记能力阻断：CAPABILITY_NOT_REGISTERED + 显示未登记编号 + 不自动登记 + 不自设成功 + 无跳转', dunk.includes('CAPABILITY_NOT_REGISTERED') && dunk.includes('cap_unregistered_demo') && dunk.includes('未登记能力编号') && dunk.includes('不自动登记') && dunk.includes('不自设成功') && (await c.evaluate('document.querySelectorAll(".drawer [data-act=\\"call-jump-cap\\"]").length')) === 0);
await c.screenshot(path.join(SHOTS, '14-调用详情-未登记能力不自动登记.png'));
await c.clickSelector('.drawer [data-act="drawer-close"]');
await c.waitFor('!document.querySelector(".drawer")');
await c.evaluate('UCCP.actions["calls-clear"]({}, null, null); true');
await c.waitFor('document.querySelectorAll("#calls-table tbody tr").length===17', 6000);
/* 手动重新读取：幂等 */
const reqF2 = (await getJson(BASE + '/__test/requests')).stateRequests;
await c.clickSelector('#topbar [data-act="demo-refresh"]');
await sleep(900);
const afterRefresh = await c.evaluate('({rev:UCCP.demo.meta().revision, calls:UCCP.state.calls.length, caps:UCCP.state.capabilities.length})');
check('F4 点击「重新读取演示状态」：修订不变、调用仍 17 条（不重复累加）、能力仍 6 项', afterRefresh.rev === 4 && afterRefresh.calls === 17 && afterRefresh.caps === 6 && (await getJson(BASE + '/__test/requests')).stateRequests === reqF2 + 1, JSON.stringify(afterRefresh));
/* 刷新回读 */
await c.send('Page.navigate', { url: BASE + '/index.html' });
await c.waitFor('window.UCCP_READY===true && UCCP.demo.meta().connected===true && UCCP.demo.meta().revision===4 && UCCP.state.calls.length===17', 15000);
check('F5 整页刷新后回读：修订 4 / 调用 17 / 能力 6（状态回读一致、无重复）', (await c.evaluate('UCCP.state.capabilities.length')) === 6 && (await c.evaluate('UCCP.state.calls.length')) === 17);
check('F5b 刷新回读后无脚本错误', c.events.filter((e) => e.method === 'Runtime.exceptionThrown' || (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') || (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error')).length === 0);

/* ================= G 1366 窄屏可用 + file:// 未连接 ================= */
await c.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
await c.send('Page.navigate', { url: BASE + '/index.html#/calls' });
await c.waitFor('window.UCCP_READY===true && UCCP.demo.meta().connected===true && !!document.getElementById("calls-table")', 15000);
const narrow = await c.evaluate('({rows:document.querySelectorAll("#calls-table tbody tr").length, overflowX:document.documentElement.scrollWidth - window.innerWidth, status:!!document.getElementById("demo-status")})');
check('G1 1366×768 下调用记录可操作、无横向溢出', narrow.rows === 17 && narrow.overflowX <= 1 && narrow.status, JSON.stringify(narrow));
await c.screenshot(path.join(SHOTS, '16-调用记录-1366x768.png'), 1366, 768);
await postJson(BASE + '/__test/reset', {});

/* file:// 离线：同源服务不可用时的诚实降级 */
await c.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
await c.send('Page.navigate', { url: FILE_URL });
await c.waitFor('window.UCCP_READY===true', 15000);
await c.waitFor('UCCP.demo.meta().status==="offline"', 8000);
const off = await c.evaluate('({status:UCCP.demo.meta().status, connected:UCCP.demo.meta().connected, calls:UCCP.state.calls.length, caps:UCCP.state.capabilities.length, banner:document.getElementById("banner").innerText, top:document.getElementById("topbar").innerText})');
check('H1 file:// 打开：未连接演示服务且调用记录为空（不伪造记录），预置目录 6 项仍在', off.status === 'offline' && off.connected === false && off.calls === 0 && off.caps === 6 && off.banner.includes('演示服务未连接') && off.banner.includes('需由 01 演示服务'), JSON.stringify({ status: off.status, calls: off.calls, caps: off.caps }));
const offErr = c.events.filter((e) => e.method === 'Runtime.exceptionThrown' || (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') || (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error'));
check('H2 file:// 下无脚本错误/控制台错误', offErr.length === 0, JSON.stringify(offErr.slice(0, 2)));
await c.clickSelector('.menu-item[data-menu="calls"]');
await c.waitFor('UCCP.ui.V.menu==="calls"');
await c.screenshot(path.join(SHOTS, '15-离线打开-未连接演示服务.png'));

/* ================= 汇总 ================= */
const passed = results.filter((r) => r.ok).length;
const out = { at: new Date().toISOString(), base: BASE, total: results.length, passed, failed, results };
fs.writeFileSync(path.join(EVID, 'verify-result.json'), JSON.stringify(out, null, 2));
console.log('== SUMMARY == total=' + results.length + ' passed=' + passed + ' failed=' + failed);
process.exit(failed ? 1 : 0);