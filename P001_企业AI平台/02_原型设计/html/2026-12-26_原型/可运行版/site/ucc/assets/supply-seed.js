/* 统一能力中心 · 产销场景种子注入（隔离模拟）
 * 等 UCCP_READY 后：从同源 /demo/v1/bootstrap 取当前场景，重建纯产销的提供方 / 实例 /
 * 标准能力 / 具体能力 / 路由规则 / 引用，并通过原 simulateCall 生成同一 trace 关联的调用记录。
 * 不发真实网络请求、不连接基线服务或数据库；点检 / 外部库存沙箱等旧案例一律不保留。
 */
(function () {
  'use strict';
  const U = window.UCCP;
  const POLL_MS = 50;

  function ready() {
    return window.UCCP_READY === true && U.state && U.ui && U.simulateCall;
  }

  function buildState(b) {
    const t = U.now();
    const linkage = b.linkage || {};
    const sceneLabel = b.scene_label || '';
    const flowName = sceneLabel ? (sceneLabel + ' · 备料/试产联动流程') : '备料/试产联动流程';

    const providers = [
      { id: 'p_sap_supply', name: 'SAP 产销计划与库存系统', type: '内部系统', systemName: 'SAP S/4HANA', maintainer: '（模拟）计划与采购组', connection: '内网 HTTPS · 受控网关', status: 'active', revision: 1, createdAt: t, updatedAt: t },
      { id: 'p_mes_supply', name: '制造排产与工单系统（产销联动）', type: '内部系统', systemName: 'APS/MES 排产模块', maintainer: '（模拟）排产与工单组', connection: '内网 HTTPS', status: 'active', revision: 1, createdAt: t, updatedAt: t }
    ];

    const instances = [
      { id: 'i_sap_zt_main', providerId: 'p_sap_supply', name: 'SAP 产销主实例', env: 'production', endpoint: 'https://sap-zt.example.internal', health: 'normal', manualDisabled: false,
        circuit: { state: 'closed', failCount: 0, threshold: 3, probeIntervalSec: 300, lastProbeAt: t, openedAt: null, reason: null },
        authConfigs: [
          { id: 'a_sap_main_read', name: '查询账号（只读）', kind: 'api_key', accountRef: 'svc-supply-read', credentialRef: 'cred-ref://demo/sap-main/read#1', status: 'valid', isDefault: true, lastVerifiedAt: t, invalidReason: null, rotation: { state: 'none' } },
          { id: 'a_sap_main_write', name: '联动记录账号（内部写）', kind: 'oauth2', accountRef: 'svc-supply-write', credentialRef: 'cred-ref://demo/sap-main/write#1', status: 'valid', isDefault: false, lastVerifiedAt: t, invalidReason: null, rotation: { state: 'none' } }
        ],
        advanced: { probeIntervalSec: 300, failThreshold: 3, autoRecover: true, simulatedLatencyMs: 600, simulatedWriteOutcome: 'success' },
        healthCheck: { lastAt: t, result: 'ok', reason: null }, createdAt: t, updatedAt: t },
      { id: 'i_sap_zt_dr', providerId: 'p_sap_supply', name: 'SAP 产销备实例', env: 'production', endpoint: 'https://sap-zt-dr.example.internal', health: 'normal', manualDisabled: false,
        circuit: { state: 'closed', failCount: 0, threshold: 3, probeIntervalSec: 300, lastProbeAt: t, openedAt: null, reason: null },
        authConfigs: [{ id: 'a_sap_dr_read', name: '查询账号（只读）', kind: 'api_key', accountRef: 'svc-supply-read-dr', credentialRef: 'cred-ref://demo/sap-dr/read#1', status: 'valid', isDefault: true, lastVerifiedAt: t, invalidReason: null, rotation: { state: 'none' } }],
        advanced: { probeIntervalSec: 300, failThreshold: 3, autoRecover: true, simulatedLatencyMs: 600, simulatedWriteOutcome: 'success' },
        healthCheck: { lastAt: t, result: 'ok', reason: null }, createdAt: t, updatedAt: t },
      { id: 'i_aps_sim', providerId: 'p_mes_supply', name: '排产模拟实例', env: 'production', endpoint: 'https://aps-sim.example.internal', health: 'normal', manualDisabled: false,
        circuit: { state: 'closed', failCount: 0, threshold: 3, probeIntervalSec: 300, lastProbeAt: t, openedAt: null, reason: null },
        authConfigs: [{ id: 'a_aps_read', name: '排产查询账号', kind: 'api_key', accountRef: 'svc-aps-read', credentialRef: 'cred-ref://demo/aps/read#1', status: 'valid', isDefault: true, lastVerifiedAt: t, invalidReason: null, rotation: { state: 'none' } }],
        advanced: { probeIntervalSec: 300, failThreshold: 3, autoRecover: true, simulatedLatencyMs: 600, simulatedWriteOutcome: 'success' },
        healthCheck: { lastAt: t, result: 'ok', reason: null }, createdAt: t, updatedAt: t }
    ];

    const standards = [
      { id: 's_stock', name: '库存可用量查询', semantics: '按工厂与物料查询当前可用库存，用于备料与缺料判断', contractVersion: '1.0', effect: 'read',
        dataScope: '指定工厂的可用库存', caliber: '可用量＝现有量＋在途−预留',
        inputSchema: { type: 'object', required: ['factory', 'material'], properties: { factory: { type: 'string' }, material: { type: 'string' }, region: { type: 'string' } } },
        outputSchema: { type: 'object', properties: { available: { type: 'number' }, unit: { type: 'string' }, asOf: { type: 'string' } } },
        allowedEnvs: ['production'], requiredPermissions: ['stock.read'], createdAt: t, updatedAt: t },
      { id: 's_plan_recalc', name: '周计划与排产缺口测算', semantics: '按物料与周次测算计划缺口与排产余量，供备料决策', contractVersion: '1.0', effect: 'read',
        dataScope: '指定物料周次的计划缺口', caliber: '缺口＝需求−可用−在途；排产余量按工单产能估算',
        inputSchema: { type: 'object', required: ['material', 'week'], properties: { material: { type: 'string' }, week: { type: 'string' }, factory: { type: 'string' }, region: { type: 'string' } } },
        outputSchema: { type: 'object', properties: { shortageQty: { type: 'number' }, available: { type: 'number' }, advice: { type: 'string' } } },
        allowedEnvs: ['production'], requiredPermissions: ['plan.read'], createdAt: t, updatedAt: t },
      { id: 's_plan_publish', name: '备料计划联动下发记录', semantics: '记录备料计划联动下发的操作号与回执，供产销联动追溯', contractVersion: '1.0', effect: 'read',
        dataScope: '内部联动下发记录', caliber: '同计划、同物料、同周次只记一条联动记录',
        inputSchema: { type: 'object', required: ['material', 'plan'], properties: { material: { type: 'string' }, plan: { type: 'string' }, factory: { type: 'string' } } },
        outputSchema: { type: 'object', properties: { recordId: { type: 'string' }, operationId: { type: 'string' } } },
        allowedEnvs: ['production'], requiredPermissions: ['plan.publish.read'], createdAt: t, updatedAt: t }
    ];

    const capabilities = [
      { id: 'c_stock_main', name: 'SAP 产销库存查询（主）', kind: 'concrete', type: 'api_tool', standardId: 's_stock', source: 'manual', origin: 'internal',
        sourceModule: '企业 AI 大脑 · 数据接入', sourceRef: 'sap-zt/stock-available', discoveredAt: t,
        interface: { protocol: 'HTTP', method: 'GET', path: '/api/demo/stock', operationId: 'getAvailableStock' },
        deployments: [{ id: 'd_stock_main', instanceId: 'i_sap_zt_main', authConfigId: 'a_sap_main_read', addedAt: t, note: '主实例' }],
        mapping: { input: [{ from: 'factory', to: 'plant', transform: '原值' }, { from: 'material', to: 'materialNo', transform: '原值' }], output: [{ from: 'availableQty', to: 'available', transform: '数值' }, { from: 'unit', to: 'unit', transform: '原值' }] },
        effect: 'read', dataScope: '主实例工厂可用库存', caliber: '可用量＝现有量＋在途−预留', idempotent: true, reversible: true, requiresHumanAuth: false, supportsCancel: false, supportsReceiptQuery: false, timeoutMs: 5000,
        admission: { status: 'admitted', basis: ['演示准入核对通过（模拟）'], decidedAt: t, decidedBy: '演示操作者', autoAdmit: false },
        versions: [{ version: 'v1', state: 'published', supersedes: null, supersededBy: null, createdAt: t, publishedAt: t, disabledAt: null, contractDigest: 'demo-digest-stock-main-v1', inputSchema: null, outputSchema: null, note: '首版', evidence: null }],
        currentVersion: 'v1', updatedAt: t },
      { id: 'c_stock_dr', name: 'SAP 产销库存查询（备）', kind: 'concrete', type: 'api_tool', standardId: 's_stock', source: 'manual', origin: 'internal',
        sourceModule: '企业 AI 大脑 · 数据接入', sourceRef: 'sap-zt-dr/stock-available', discoveredAt: t,
        interface: { protocol: 'HTTP', method: 'GET', path: '/api/demo/stock', operationId: 'getAvailableStock' },
        deployments: [{ id: 'd_stock_dr', instanceId: 'i_sap_zt_dr', authConfigId: 'a_sap_dr_read', addedAt: t, note: '灾备实例' }],
        mapping: { input: [{ from: 'factory', to: 'plant', transform: '原值' }, { from: 'material', to: 'materialNo', transform: '原值' }], output: [{ from: 'availableQty', to: 'available', transform: '数值' }] },
        effect: 'read', dataScope: '备实例工厂可用库存', caliber: '可用量＝现有量＋在途−预留', idempotent: true, reversible: true, requiresHumanAuth: false, supportsCancel: false, supportsReceiptQuery: false, timeoutMs: 5000,
        admission: { status: 'admitted', basis: ['演示准入核对通过（模拟）'], decidedAt: t, decidedBy: '演示操作者', autoAdmit: false },
        versions: [{ version: 'v1', state: 'published', supersedes: null, supersededBy: null, createdAt: t, publishedAt: t, disabledAt: null, contractDigest: 'demo-digest-stock-dr-v1', inputSchema: null, outputSchema: null, note: '首版', evidence: null }],
        currentVersion: 'v1', updatedAt: t },
      { id: 'c_recalc', name: '排产缺口测算能力', kind: 'concrete', type: 'api_tool', standardId: 's_plan_recalc', source: 'manual', origin: 'internal',
        sourceModule: '手动登记', sourceRef: 'aps/plan-recalc', discoveredAt: t,
        interface: { protocol: 'HTTP', method: 'GET', path: '/api/demo/plan-recalc', operationId: 'recalcPlanGap' },
        deployments: [{ id: 'd_recalc', instanceId: 'i_aps_sim', authConfigId: 'a_aps_read', addedAt: t, note: '排产实例' }],
        mapping: { input: [{ from: 'factory', to: 'plant', transform: '原值' }, { from: 'material', to: 'materialNo', transform: '原值' }, { from: 'week', to: 'weekNo', transform: '原值' }], output: [{ from: 'shortage', to: 'shortageQty', transform: '数值' }, { from: 'advice', to: 'advice', transform: '原值' }] },
        effect: 'read', dataScope: '周次计划缺口测算', caliber: '缺口＝需求−可用−在途', idempotent: true, reversible: true, requiresHumanAuth: false, supportsCancel: false, supportsReceiptQuery: false, timeoutMs: 5000,
        admission: { status: 'admitted', basis: ['演示准入核对通过（模拟）'], decidedAt: t, decidedBy: '演示操作者', autoAdmit: false },
        versions: [{ version: 'v1', state: 'published', supersedes: null, supersededBy: null, createdAt: t, publishedAt: t, disabledAt: null, contractDigest: 'demo-digest-recalc-v1', inputSchema: null, outputSchema: null, note: '首版', evidence: null }],
        currentVersion: 'v1', updatedAt: t },
      { id: 'c_plan_pub', name: '备料计划联动下发记录能力', kind: 'concrete', type: 'api_tool', standardId: 's_plan_publish', source: 'manual', origin: 'internal',
        sourceModule: '手动登记', sourceRef: 'sap-zt/plan-publish', discoveredAt: t,
        interface: { protocol: 'HTTP', method: 'GET', path: '/api/demo/plan-publish', operationId: 'recordPlanPublish' },
        deployments: [{ id: 'd_plan_pub', instanceId: 'i_sap_zt_main', authConfigId: 'a_sap_main_write', addedAt: t, note: '联动记录账号' }],
        mapping: { input: [{ from: 'material', to: 'materialNo', transform: '原值' }, { from: 'plan', to: 'planNo', transform: '原值' }], output: [{ from: 'recordNo', to: 'recordId', transform: '原值' }, { from: 'opId', to: 'operationId', transform: '原值' }] },
        effect: 'read', dataScope: '联动下发记录', caliber: '同计划、同物料、同周次只记一条', idempotent: true, reversible: true, requiresHumanAuth: false, supportsCancel: false, supportsReceiptQuery: false, timeoutMs: 5000,
        admission: { status: 'admitted', basis: ['演示准入核对通过（模拟）'], decidedAt: t, decidedBy: '演示操作者', autoAdmit: false },
        versions: [{ version: 'v1', state: 'published', supersedes: null, supersededBy: null, createdAt: t, publishedAt: t, disabledAt: null, contractDigest: 'demo-digest-plan-pub-v1', inputSchema: null, outputSchema: null, note: '首版', evidence: null }],
        currentVersion: 'v1', updatedAt: t }
    ];

    const rules = [
      { id: 'r_stock_main', standardId: 's_stock', order: 1, name: '工厂 1200 → 主实现', conditions: [{ field: 'factory', op: 'eq', value: '1200' }], targetCapabilityId: 'c_stock_main', targetVersion: 'v1', fallback: { enabled: true, capabilityId: 'c_stock_dr', version: 'v1', note: '同契约、同范围、同口径的灾备实现' }, ruleVersion: 1, updatedAt: t, note: '演示：工厂 1200 命中主实现' },
      { id: 'r_recalc_aps', standardId: 's_plan_recalc', order: 1, name: '物料非空 → 排产测算实现', conditions: [{ field: 'material', op: 'neq', value: '' }], targetCapabilityId: 'c_recalc', targetVersion: 'v1', fallback: { enabled: false, capabilityId: null, version: null, note: '默认关闭备用' }, ruleVersion: 1, updatedAt: t, note: '物料标识非空即命中' },
      { id: 'r_publish_sap', standardId: 's_plan_publish', order: 1, name: '物料非空 → 联动记录实现', conditions: [{ field: 'material', op: 'neq', value: '' }], targetCapabilityId: 'c_plan_pub', targetVersion: 'v1', fallback: { enabled: false, capabilityId: null, version: null, note: '默认关闭备用' }, ruleVersion: 1, updatedAt: t, note: '物料标识非空即命中' }
    ];

    const references = [
      { id: 'ref_flow_stock', consumerModule: 'orchestration', consumerId: 'orchestration', assetType: 'flow', assetId: flowName, assetVersion: 'v1', nodeId: 'node_query_stock', binding: 'abstract', standardId: 's_stock', capabilityId: 'c_stock_main', version: 'v1', instanceId: 'i_sap_zt_main', authConfigId: 'a_sap_main_read', ruleVersion: 1, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null },
      { id: 'ref_tpl_recalc', consumerModule: 'automation', consumerId: 'automation', assetType: 'template', assetId: '周计划缺口测算模板', assetVersion: 'v1', nodeId: 'step_recalc', binding: 'direct', standardId: null, capabilityId: 'c_recalc', version: 'v1', instanceId: 'i_aps_sim', authConfigId: 'a_aps_read', ruleVersion: null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null },
      { id: 'ref_strategy_publish', consumerModule: 'strategy', consumerId: 'strategy', assetType: 'strategy', assetId: '备料联动策略', assetVersion: 'v1', nodeId: 'measure_publish', binding: 'direct', standardId: null, capabilityId: 'c_plan_pub', version: 'v1', instanceId: 'i_sap_zt_main', authConfigId: 'a_sap_main_write', ruleVersion: null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null }
    ];

    return { providers, instances, standards, capabilities, rules, references, tests: [], calls: [] };
  }

  function seedCalls(b) {
    const linkage = b.linkage || {};
    const upstream = {
      flowRunId: linkage.flow_run_id || '',
      operationId: linkage.operation_id || '',
      jobId: linkage.job_id || '',
      traceId: linkage.trace_id || '',
      scenario: b.scene || ''
    };
    const plan = (b.linkage && b.linkage.weeks_summary) || 'W40–W43';
    const seed = [
      { refId: 'ref_flow_stock', params: { factory: '1200', material: linkage.material || '10000003', region: '华东' } },
      { refId: 'ref_tpl_recalc', params: { factory: '1200', material: linkage.material || '10000003', week: 'W40' } },
      { refId: 'ref_strategy_publish', params: { factory: '1200', material: linkage.material || '10000003', plan: plan } }
    ];
    const results = [];
    seed.forEach(function (s) {
      const res = U.simulateCall({ refId: s.refId, params: s.params, upstream: upstream, dropSnapshot: false });
      if (!res.ok) { results.push({ refId: s.refId, ok: false, reason: res.reason }); return; }
      const call = res.call;
      call.traceId = linkage.trace_id;
      call.upstream = upstream;
      call.jobId = linkage.job_id;
      call.decisionId = linkage.decision_id;
      (call.attempts || []).forEach(function (a) {
        a.operationId = linkage.operation_id;
        /* receiptId 保留原模拟回执；不伪造真实回执 */
      });
      results.push({ refId: s.refId, ok: true, result: call.result, attemptCount: call.attempts.length });
    });
    return results;
  }

  function apply(b) {
    const d = buildState(b);
    U.state = U.emptyState();
    Object.keys(d).forEach(function (k) { U.state[k] = d[k]; });
    U.state.audit = [];
    U.state.drafts = {};
    U.state.meta.note = '隔离原型本地数据；产销场景种子由 /demo/v1/bootstrap 同源派生（模拟）';
    U.state.meta.demoLoadedAt = U.now();

    U.ensureRuleSnapshots();
    /* 每个标准能力固化一条规则快照；引用 ruleVersion 对齐到固化版本 */
    U.state.standards.forEach(function (std) {
      const rv = U.saveRuleSnapshot(std.id);
      (U.state.references || []).forEach(function (ref) {
        if (ref.binding === 'abstract' && ref.standardId === std.id) ref.ruleVersion = rv;
      });
    });

    const callResults = seedCalls(b);
    U.audit('load_supply_seed', 'prototype', 'demo', null, { note: '产销场景种子注入（模拟）', calls: callResults.length });
    U.persist();

    U.ui.applyHash();
    if (!window.location.hash) U.ui.V.menu = 'calls';
    U.ui.render({ top: true });
    return callResults;
  }

  function seed() {
    fetch(location.origin + '/demo/v1/bootstrap', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (b) { apply(b); })
      .catch(function (e) {
        console.error('[supply-seed] bootstrap 读取失败：' + (e && e.message || e));
        /* 读取失败时落到干净空库，不注入旧点检/沙箱案例 */
        U.state = U.emptyState();
        U.state.meta.note = '隔离原型本地数据；bootstrap 未读取成功，当前为空库（模拟）';
        U.persist();
        U.ui.applyHash();
        U.ui.render({ top: true });
      });
  }

  function wait() {
    if (ready()) { seed(); return; }
    setTimeout(wait, POLL_MS);
  }
  wait();

  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'demo-scene-changed') location.reload();
  });

  function guardDemoButtons() {
    Array.from(document.querySelectorAll('button')).forEach(function (b) {
      const t = (b.innerText || b.textContent || '').trim();
      if (t.indexOf('加载演示数据') === 0 || t.indexOf('清空为隔离空库') === 0) {
        if (!b.hasAttribute('data-dev-note')) b.setAttribute('data-dev-note', '');
        if (!b.dataset.supplyGuard) {
          b.dataset.supplyGuard = '1';
          b.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopImmediatePropagation();
            seed();
          }, true);
        }
      }
    });
  }
  setTimeout(guardDemoButtons, 400);
  setInterval(guardDemoButtons, 2500);
})();
