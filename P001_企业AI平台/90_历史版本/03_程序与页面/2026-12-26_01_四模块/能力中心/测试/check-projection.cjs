/* 04-能力中心 · 投影逻辑本地快检（不打开浏览器；仅用 Node 加载页面脚本来验证事件投影结果）
 * 用法：node check-projection.cjs [fixture-state.json]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const assets = path.join(__dirname, '..', 'site', 'ucc', 'assets');
const fixture = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, 'fixture-state.json');

const store = {};
const ctx = {
  console, setTimeout, clearTimeout,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
  sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  location: { protocol: 'file:', origin: 'null', hash: '' },
  addEventListener: () => {},
  document: { addEventListener: () => {}, getElementById: () => null, querySelector: () => null, createElement: () => ({}) }
};
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['core.js', 'rules.js', 'demo.js']) {
  vm.runInContext(fs.readFileSync(path.join(assets, f), 'utf8'), ctx, { filename: f });
}
const U = ctx.UCCP;
U.loadPreset();
const fx = JSON.parse(fs.readFileSync(fixture, 'utf8'));
U.demo.applyState(fx);

const calls = U.state.calls;
const byResult = {};
calls.forEach((c) => { byResult[c.result] = (byResult[c.result] || 0) + 1; });
const caps = U.state.capabilities.length;
const callsAfterLoad = calls.length;
console.log('preset capabilities=' + caps + ' standards=' + U.state.standards.length + ' providers=' + U.state.providers.length + ' instances=' + U.state.instances.length + ' refs=' + U.state.references.length);
console.log('events=' + U.demo.meta().eventsCount + ' projectedCalls=' + callsAfterLoad + ' byResult=' + JSON.stringify(byResult));
calls.forEach((c) => {
  const a = c.attempts;
  const tag = a.map((x) => ('#' + x.n + ':' + x.result + (x.blockCode ? '[' + x.blockCode + ']' : '') + (x.downgrade ? '(降级)' : '') + (x.gateNote ? '(拒采信)' : ''))).join(' ');
  console.log('- ' + c.traceId + ' | ' + (c.snapshot.capabilityName || (c.rawCapabilityId ? c.rawCapabilityId + '(未登记)' : '(无具体能力)')) + ' ' + (c.version || '—') + ' | ' + (c.snapshot.instanceName || c.rawInstanceId || '—') + ' | ' + c.consumer.assetId + ' / ' + c.consumer.nodeId + ' | op=' + (c.operationId || '—') + ' rcpt=' + (c.receiptId || '无') + ' | ' + tag + (c.strategy ? ' | strategy=' + c.strategy.id : '') + (c.strategiesMissing ? '' : '') + ' | events=' + c.evidences.length);
});
/* 校验：查询/回放不新增调用、不重复登记能力 */
const second = U.demo.project(fx.events, U.state.calls);
const replay = U.replayCall(calls[calls.length - 1].id);
const noNewCalls = U.state.calls.length === callsAfterLoad;
const noNewCaps = U.state.capabilities.length === caps;
console.log('idempotentProject=' + (second.length === callsAfterLoad) + ' replayKeepsCalls=' + noNewCalls + ' replayMissing=' + !!(replay && replay.missing) + ' capsUnchanged=' + noNewCaps);
/* 断言 */
const assert = (cond, msg) => { if (!cond) { console.error('ASSERT FAIL: ' + msg); process.exitCode = 1; } };
const find = (trace, node) => calls.find((c) => c.traceId === trace && c.consumer.nodeId === node);
assert(calls.length === 16, 'expected 16 logical calls, got ' + calls.length);
assert(byResult.success === 9 && byResult.degraded_success === 1 && byResult.blocked === 5 && byResult.unknown === 1, 'result distribution');
assert(find('trace-demo-A1', 'step_profile').result === 'success', 'A1 profile success');
assert(find('trace-demo-A1', 'step_consume_strategy').evidences.length === 2, 'same event_id seq update merges');
assert(find('trace-demo-A1', 'step_consume_strategy').strategy.text.indexOf('双十一备料') >= 0, 'strategy text from payload.strategy');
assert(find('trace-demo-A1', 'step_match_missing').attempts[0].blockCode === 'NO_ROUTE_MATCH', 'unmatched block');
assert(find('trace-demo-A1', 'step_export').result === 'blocked', 'disabled capability blocked');
assert(find('trace-demo-A1', 'step_export').attempts[0].gateNote, 'disabled gate note not self-success');
assert(find('trace-demo-A1', 'step_trial_v2').result === 'blocked', 'draft version blocked');
assert(find('trace-demo-A1', 'step_trial_v9').result === 'blocked', 'unknown version blocked');
assert(find('trace-demo-A1', 'step_profile_off').result === 'blocked', 'disabled instance blocked');
assert(find('trace-demo-A1', 'step_retry_graph').attempts.length === 2 && find('trace-demo-A1', 'step_retry_graph').result === 'success', 'retry attempts=2 -> success');
assert(find('trace-demo-B1', 'step_monitor_b').result === 'degraded_success', 'degraded success');
assert(find('trace-demo-B1', 'step_bom_b').result === 'unknown' && !find('trace-demo-B1', 'step_bom_b').receiptId, 'unknown without receipt');
assert(!calls.some((c) => c.consumer.assetId === '策略共建（新品试产）' && c.consumer.nodeId === '（事件未带节点）'), 'consensus non-UCC event filtered');
console.log(process.exitCode ? 'CHECK FAILED' : 'CHECK OK');