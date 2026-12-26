/* 统一能力中心 · 产销滚动计划演示 v1.0 · 核心数据层（基于基线 site/ucc 副本增量适配）
 * 隔离副本：仅本目录内运行，不连接任何真实系统、不直连 PG、不调用原 UCC、不读取外部夹具、不改基线文件。
 * 数据来源：能力目录为页面内预置（模拟）并持久化到 localStorage（键 ucp.supply-demo.v1.state，不复用旧原型存储）；
 *           调用记录由同源 GET /demo/v1/state 的事件投影（见 demo.js），能力登记与调用记录分开。
 * 所有下拉选项、名称、关系、计数与结论均由当前数据或规则推导。
 */
(function () {
  'use strict';
  const U = (window.UCCP = window.UCCP || {});
  U.VERSION = 'demo-1.0';
  U.STORAGE_KEY = 'ucp.supply-demo.v1.state';
  U.BASELINE = '产销演示 00-基线 site/ucc（只读，未改动）';

  /* ---------- 基础工具 ---------- */
  U.uid = function (prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  };
  U.now = function () { return new Date().toISOString(); };
  U.esc = function (v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  U.fmtTime = function (s) {
    if (!s) return '—';
    const d = new Date(s);
    if (isNaN(d.getTime())) return String(s);
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  };
  U.clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  U.canon = function (o) {
    if (o === null || typeof o !== 'object') return JSON.stringify(o);
    if (Array.isArray(o)) return '[' + o.map(U.canon).join(',') + ']';
    return '{' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + U.canon(o[k])).join(',') + '}';
  };
  /* 演示用哈希（FNV-1a 32 位 ×2），仅用于原型内审计链自检，不等同于基线哈希算法 */
  U.hash = function (str) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= (c + i); h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    return (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0'));
  };
  U.by = function (arr, id) { return (arr || []).find((x) => x && x.id === id) || null; };

  /* ---------- 契约级枚举（来自基线契约与本轮设计，不是业务选项） ---------- */
  U.ENUM = {
    types: [
      { v: 'api_tool', label: '通用 API·工具' },
      { v: 'external_agent_skill', label: '外部 Agent 技能' },
      { v: 'automation_template', label: '自动化任务模板' }
    ],
    envs: [
      { v: 'production', label: '生产' },
      { v: 'sandbox', label: '沙箱' },
      { v: 'test', label: '测试' }
    ],
    effects: [
      { v: 'read', label: '只读' },
      { v: 'internal_write', label: '内部写入' },
      { v: 'external_action', label: '外部动作' },
      { v: 'unknown', label: '未知副作用' }
    ],
    sources: [
      { v: 'manual', label: '手动登记' },
      { v: 'internal_discovery', label: '内部发现' },
      { v: 'external_discovery', label: '外部发现' },
      { v: 'orchestration_inplace', label: '编排就地登记' },
      { v: 'openapi_import', label: 'OpenAPI 批量导入' }
    ],
    origins: [
      { v: 'internal', label: '内部' },
      { v: 'external', label: '外部' }
    ],
    versionStates: [
      { v: 'draft', label: '草稿' },
      { v: 'pending_confirm', label: '待确认' },
      { v: 'published', label: '已发布' },
      { v: 'superseded', label: '已替代' },
      { v: 'deprecated_baseline', label: '已弃用（基线原义）' },
      { v: 'disabled', label: '已停用' }
    ],
    health: [
      { v: 'normal', label: '正常' },
      { v: 'abnormal', label: '异常' },
      { v: 'disabled', label: '已停用' }
    ],
    authKinds: [
      { v: 'api_key', label: 'API Key' },
      { v: 'oauth2', label: 'OAuth2 客户端' },
      { v: 'basic', label: '账号口令' },
      { v: 'mtls', label: '双向证书' }
    ],
    checks: [
      { v: 'connectivity', label: '连通' },
      { v: 'auth', label: '认证' },
      { v: 'contract', label: '契约' },
      { v: 'call', label: '调用' },
      { v: 'routing', label: '路由' }
    ],
    binding: [
      { v: 'direct', label: '直接绑定' },
      { v: 'abstract', label: '抽象绑定' }
    ]
  };
  U.label = function (group, v) {
    const g = U.ENUM[group] || [];
    const hit = g.find((x) => x.v === v);
    return hit ? hit.label : (v === null || v === undefined || v === '' ? '—' : String(v));
  };
  U.labels = function (group, list) {
    return (list || []).map((v) => U.label(group, v)).join(' / ') || '—';
  };

  /* ---------- 状态 ---------- */
  U.emptyState = function () {
    return {
      meta: { schema: 'ucp.supply-demo.v1', createdAt: U.now(), updatedAt: U.now(), demoLoadedAt: null, presetVersion: null, demo: { connected: false, status: 'idle', session_id: null, revision: null, clock: null, scenario: null, eventsCount: 0, lastSyncAt: null, error: null }, note: '产销演示隔离副本本地数据，全部为模拟范围' },
      providers: [], instances: [], standards: [], capabilities: [], rules: [],
      references: [], tests: [], calls: [], audit: [], drafts: {}
    };
  };
  U.state = U.emptyState();

  /* ---------- 持久化 ---------- */
  U.storage = {
    available: (function () {
      try { const k = '__uccp_probe'; window.localStorage.setItem(k, '1'); window.localStorage.removeItem(k); return true; }
      catch (e) { return false; }
    })(),
    load: function () {
      if (!this.available) return null;
      try {
        const raw = window.localStorage.getItem(U.STORAGE_KEY);
        if (!raw) return null;
        const obj = JSON.parse(raw);
        if (!obj || obj.meta === undefined) return null;
        return obj;
      } catch (e) { return null; }
    },
    save: function (state) {
      if (!this.available) return false;
      try { window.localStorage.setItem(U.STORAGE_KEY, JSON.stringify(state)); return true; }
      catch (e) { return false; }
    },
    clear: function () { if (this.available) { try { window.localStorage.removeItem(U.STORAGE_KEY); } catch (e) { /* ignore */ } } }
  };
  U.persist = function () {
    U.state.meta.updatedAt = U.now();
    const ok = U.storage.save(U.state);
    if (!ok && !U.storage.available) U.ui && U.ui.toast && U.ui.toast('当前浏览器不允许本地存储：本次修改仅在当前页面有效，刷新会丢失');
    return ok;
  };
  U.reset = function () {
    U.state = U.emptyState();
    U.storage.clear();
    U.persist();
    U.emit('reset');
  };

  /* ---------- 事件 ---------- */
  const handlers = {};
  U.on = function (name, fn) { (handlers[name] = handlers[name] || []).push(fn); };
  U.emit = function (name, payload) { (handlers[name] || []).forEach((fn) => { try { fn(payload); } catch (e) { console.error(e); } }); };

  /* ---------- 审计（只追加，演示哈希链） ---------- */
  U.audit = function (action, objectType, objectId, objectVersion, diff) {
    const list = U.state.audit;
    const prev = list.length ? list[list.length - 1] : null;
    const ev = {
      seq: list.length + 1,
      at: U.now(),
      action: action,
      objectType: objectType,
      objectId: objectId || '—',
      objectVersion: objectVersion || null,
      actor: '原型操作者（隔离模拟）',
      diff: diff || null,
      prevHash: prev ? prev.hash : 'GENESIS'
    };
    ev.hash = U.hash(ev.seq + '|' + ev.at + '|' + ev.action + '|' + ev.objectType + '|' + ev.objectId + '|' + (ev.objectVersion || '') + '|' + U.canon(ev.diff) + '|' + ev.prevHash);
    list.push(ev);
    return ev;
  };
  U.verifyAuditChain = function () {
    const list = U.state.audit;
    let prev = 'GENESIS';
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const expect = U.hash(e.seq + '|' + e.at + '|' + e.action + '|' + e.objectType + '|' + e.objectId + '|' + (e.objectVersion || '') + '|' + U.canon(e.diff) + '|' + prev);
      if (e.prevHash !== prev || e.hash !== expect) return { valid: false, brokenSeq: e.seq, count: list.length };
      prev = e.hash;
    }
    return { valid: true, count: list.length, headHash: prev };
  };

/* ---------- 产销演示预置数据（模拟；页面内预置，不读取任何外部夹具/真实系统） ---------- */
  U.PRESET = { version: 'supply-demo-v1.0', label: '产销滚动计划演示 v1.0 · 预置能力与模拟实例' };
  U.demoData = function () {
    const t = '2026-12-23T09:00:00+08:00';
    const mkCircuit = function () { return { state: 'closed', failCount: 0, threshold: 3, probeIntervalSec: 300, lastProbeAt: t, openedAt: null, reason: null }; };
    const mkAdv = function (lat) { return { probeIntervalSec: 300, failThreshold: 3, autoRecover: true, simulatedLatencyMs: lat || 600, simulatedWriteOutcome: 'success' }; };
    const mkAuth = function (id, name, kind, accountRef, credentialRef, isDefault) {
      return { id: id, name: name, kind: kind, accountRef: accountRef, credentialRef: credentialRef, status: 'valid', isDefault: !!isDefault, lastVerifiedAt: t, invalidReason: null, rotation: { state: 'none' } };
    };
    const mkInst = function (id, providerId, name, env, endpoint, auths, extra) {
      return Object.assign({ id: id, providerId: providerId, name: name, env: env, endpoint: endpoint, health: 'normal', manualDisabled: false,
        circuit: mkCircuit(), authConfigs: auths, advanced: mkAdv(600), healthCheck: { lastAt: t, result: 'ok', reason: null }, createdAt: t, updatedAt: t }, extra || {});
    };
    const providers = [
      { id: 'p_demo_brain', name: '企业 AI 大脑 · 演示能力（模拟）', type: '内部系统', systemName: 'demo-brain-sim', maintainer: '（演示）企业大脑能力组', connection: '同源演示服务 · 内存事件投影（模拟）', status: 'active', revision: 1, createdAt: t, updatedAt: t },
      { id: 'p_demo_snapshot', name: '演示只读快照服务（模拟）', type: '内部系统', systemName: 'demo-snapshot-sim', maintainer: '（演示）计划与数据组', connection: '演示会话内存 · 只读快照（模拟）', status: 'active', revision: 1, createdAt: t, updatedAt: t }
    ];
    const instances = [
      mkInst('i_demo_core', 'p_demo_brain', '演示核心实例（模拟）', 'production', 'demo://supply/core', [
        mkAuth('a_demo_core_read', '演示只读认证（模拟）', 'api_key', 'demo-svc-read', 'cred-ref://demo/core/read#1', true),
        mkAuth('a_demo_core_job', '演示作业认证（模拟）', 'oauth2', 'demo-svc-job', 'cred-ref://demo/core/job#1', false)
      ], {}),
      mkInst('i_demo_sandbox', 'p_demo_brain', '演示沙箱实例（模拟）', 'sandbox', 'demo://supply/sandbox', [
        mkAuth('a_demo_sandbox', '演示沙箱认证（模拟）', 'api_key', 'demo-svc-sandbox', 'cred-ref://demo/sandbox/read#1', true)
      ], { advanced: mkAdv(800) }),
      mkInst('i_demo_disabled', 'p_demo_brain', '演示停用实例（模拟）', 'production', 'demo://supply/off', [
        mkAuth('a_demo_disabled', '演示停用实例认证（模拟）', 'api_key', 'demo-svc-off', 'cred-ref://demo/off/read#1', true)
      ], { manualDisabled: true, manualDisabledReason: '演示预置：人工停用（用于验证停用阻断，不随健康检查恢复自动解除）', manualDisabledAt: t }),
      mkInst('i_demo_snapshot', 'p_demo_snapshot', '演示快照只读实例（模拟）', 'test', 'demo://supply/snapshot', [
        mkAuth('a_demo_snapshot', '演示快照只读认证（模拟）', 'api_key', 'demo-svc-snapshot', 'cred-ref://demo/snapshot/read#1', true)
      ], { advanced: mkAdv(400) })
    ];
    const standards = [
      { id: 'std_profile_query', name: '画像查询', semantics: '按成品、工厂、OEM、周读取画像属性、指标与来源；只读，不改变画像草稿', contractVersion: '1.0', effect: 'read',
        dataScope: '演示快照：成品 × 工厂 × OEM × 周', caliber: '画像指标口径（与产销工作台演示口径一致，模拟）',
        inputSchema: { type: 'object', required: ['material', 'plant'], properties: { material: { type: 'string' }, plant: { type: 'string' }, vendor: { type: 'string' }, week_label: { type: 'string' } } },
        outputSchema: { type: 'object', properties: { profile: { type: 'object' }, asOf: { type: 'string' } } },
        allowedEnvs: ['production', 'sandbox', 'test'], requiredPermissions: ['profile.read'], ruleVersion: 1, ruleSnapshots: [], createdAt: t, updatedAt: t },
      { id: 'std_graph_query', name: '图谱取数', semantics: '按业务事实线路读取图谱节点与边（活动范围、OEM 产能、订单行、BOM 等），不写成业务取数路线', contractVersion: '1.0', effect: 'read',
        dataScope: '演示图谱快照（锁定模型版本）', caliber: '只读图谱快照口径，缺键留待确认',
        inputSchema: { type: 'object', required: ['material', 'plant'], properties: { material: { type: 'string' }, plant: { type: 'string' }, vendor: { type: 'string' }, week_label: { type: 'string' }, route: { type: 'string' } } },
        outputSchema: { type: 'object', properties: { nodes: { type: 'array' }, edges: { type: 'array' } } },
        allowedEnvs: ['production', 'sandbox', 'test'], requiredPermissions: ['graph.read'], ruleVersion: 1, ruleSnapshots: [], createdAt: t, updatedAt: t },
      { id: 'std_supply_trial', name: '供需试算', semantics: '按周试算供需余缺、峰值增量与倒排启动周；计划余缺与订单保障分开计算', contractVersion: '1.0', effect: 'read',
        dataScope: '演示周计划：2026-W39 至 W50', caliber: '计划余缺＝期初＋本周预计入库−销售计划−安全库存；不得拿订单余额冒充计划余缺',
        inputSchema: { type: 'object', required: ['material', 'plant'], properties: { material: { type: 'string' }, plant: { type: 'string' }, vendor: { type: 'string' }, scenario: { type: 'string' } } },
        outputSchema: { type: 'object', properties: { weeks: { type: 'array' }, gap: { type: 'number' }, unit: { type: 'string' } } },
        allowedEnvs: ['production', 'sandbox', 'test'], requiredPermissions: ['trial.read'], ruleVersion: 1, ruleSnapshots: [], createdAt: t, updatedAt: t },
      { id: 'std_bom_expand', name: 'BOM 展开', semantics: '按锁定 BOM 版本与基数展开组件毛需求；缺组件库存、在途或损耗时只给毛需求', contractVersion: '1.0', effect: 'read',
        dataScope: '演示 BOM 版本（模拟）', caliber: '毛需求＝新增产量 × 组件用量 ÷ BOM 基数',
        inputSchema: { type: 'object', required: ['material', 'plant'], properties: { material: { type: 'string' }, plant: { type: 'string' }, qty: { type: 'number' } } },
        outputSchema: { type: 'object', properties: { components: { type: 'array' } } },
        allowedEnvs: ['production', 'sandbox', 'test'], requiredPermissions: ['bom.read'], ruleVersion: 1, ruleSnapshots: [], createdAt: t, updatedAt: t },
      { id: 'std_strategy_read', name: '策略读取', semantics: '按场景、角色、物料、工厂、周与版本读取已发布策略，返回正文、锁定版本与匹配依据', contractVersion: '1.0', effect: 'read',
        dataScope: '演示已发布策略投影', caliber: '策略正文仅以 strategy 为准；页面只消费 01 的消费投影，不直连 PG',
        inputSchema: { type: 'object', required: ['material', 'plant', 'role'], properties: { material: { type: 'string' }, plant: { type: 'string' }, role: { type: 'string' }, strategy_id: { type: 'string' }, revision_no: { type: 'number' } } },
        outputSchema: { type: 'object', properties: { strategy: { type: 'string' }, strategy_id: { type: 'string' }, revision_no: { type: 'number' } } },
        allowedEnvs: ['production', 'sandbox', 'test'], requiredPermissions: ['strategy.read'], ruleVersion: 1, ruleSnapshots: [], createdAt: t, updatedAt: t }
    ];
    const mkVer = function (version, state, note, digest) {
      return { version: version, state: state, supersedes: null, supersededBy: null, createdAt: t, publishedAt: state === 'draft' ? null : t, disabledAt: state === 'disabled' ? t : null, contractDigest: digest, inputSchema: null, outputSchema: null, note: note || '', evidence: null };
    };
    const mkAdmission = function () { return { status: 'admitted', basis: ['产销演示预置登记（模拟）', '准入核对通过（模拟）'], decidedAt: t, decidedBy: '演示预置（模拟）', autoAdmit: false }; };
    const mkDep = function (id, instanceId, authConfigId, note) { return { id: id, instanceId: instanceId, authConfigId: authConfigId, addedAt: t, note: note || '' }; };
    const mkCap = function (o) {
      return Object.assign({ kind: 'concrete', type: 'api_tool', source: 'manual', origin: 'internal', sourceModule: '产销演示预置（模拟）', discoveredAt: t,
        interface: { protocol: '演示事件投影', method: 'READ', path: '', operationId: '' },
        deployments: [], mapping: { input: [], output: [] },
        effect: 'read', idempotent: true, reversible: true, requiresHumanAuth: false, supportsCancel: false, supportsReceiptQuery: true, timeoutMs: 5000,
        admission: mkAdmission(), updatedAt: t }, o);
    };
    const capabilities = [
      mkCap({ id: 'cap_profile_query', name: '画像查询', standardId: 'std_profile_query', sourceRef: 'demo/preset/profile-query',
        interface: { protocol: '演示事件投影', method: 'READ', path: 'demo://supply/profile/query', operationId: 'queryProfile' },
        deployments: [mkDep('dep_profile_core', 'i_demo_core', 'a_demo_core_read', '演示核心实例（模拟）'), mkDep('dep_profile_disabled', 'i_demo_disabled', 'a_demo_disabled', '演示停用实例（模拟）')],
        mapping: { input: [{ from: 'material', to: 'material', transform: '原值' }, { from: 'plant', to: 'plant', transform: '原值' }, { from: 'vendor', to: 'vendor', transform: '原值' }, { from: 'week_label', to: 'week_label', transform: '原值' }], output: [{ from: 'profile', to: 'profile', transform: '对象' }, { from: 'asOf', to: 'asOf', transform: '原值' }] },
        dataScope: '演示快照：成品 × 工厂 × OEM × 周', caliber: '画像指标口径（与产销工作台演示口径一致，模拟）',
        versions: [mkVer('v1', 'published', '演示预置首版', 'demo-digest-profile-query-v1')], currentVersion: 'v1',
        aliases: ['profile_query', 'cap_profile', '画像查询'] }),
      mkCap({ id: 'cap_graph_query', name: '图谱取数', standardId: 'std_graph_query', sourceRef: 'demo/preset/graph-query',
        interface: { protocol: '演示事件投影', method: 'READ', path: 'demo://supply/graph/query', operationId: 'queryGraph' },
        deployments: [mkDep('dep_graph_core', 'i_demo_core', 'a_demo_core_read', '演示核心实例（模拟）')],
        mapping: { input: [{ from: 'material', to: 'material', transform: '原值' }, { from: 'plant', to: 'plant', transform: '原值' }, { from: 'route', to: 'route', transform: '原值' }], output: [{ from: 'nodes', to: 'nodes', transform: '数组' }, { from: 'edges', to: 'edges', transform: '数组' }] },
        dataScope: '演示图谱快照（锁定模型版本）', caliber: '只读图谱快照口径，缺键留待确认',
        versions: [mkVer('v1', 'published', '演示预置首版', 'demo-digest-graph-query-v1')], currentVersion: 'v1',
        aliases: ['graph_query', 'cap_graph', '图谱取数'] }),
      mkCap({ id: 'cap_supply_trial', name: '供需试算', standardId: 'std_supply_trial', sourceRef: 'demo/preset/supply-trial',
        interface: { protocol: '演示事件投影', method: 'READ', path: 'demo://supply/trial/run', operationId: 'runSupplyTrial' },
        deployments: [mkDep('dep_trial_core', 'i_demo_core', 'a_demo_core_read', '演示核心实例（模拟）'), mkDep('dep_trial_sandbox', 'i_demo_sandbox', 'a_demo_sandbox', '演示沙箱实例（模拟）')],
        mapping: { input: [{ from: 'material', to: 'material', transform: '原值' }, { from: 'plant', to: 'plant', transform: '原值' }, { from: 'scenario', to: 'scenario', transform: '原值' }], output: [{ from: 'weeks', to: 'weeks', transform: '数组' }, { from: 'gap', to: 'gap', transform: '数值' }] },
        dataScope: '演示周计划：2026-W39 至 W50', caliber: '计划余缺＝期初＋本周预计入库−销售计划−安全库存；不得拿订单余额冒充计划余缺',
        versions: [mkVer('v1', 'published', '演示预置首版（已发布）', 'demo-digest-supply-trial-v1'), mkVer('v2', 'draft', '演示预置：v2 草稿未发布（用于验证版本不符/未发布阻断）', 'demo-digest-supply-trial-v2')], currentVersion: 'v1',
        aliases: ['supply_trial', 'cap_trial', '供需试算'] }),
      mkCap({ id: 'cap_bom_expand', name: 'BOM 展开', standardId: 'std_bom_expand', sourceRef: 'demo/preset/bom-expand',
        interface: { protocol: '演示事件投影', method: 'READ', path: 'demo://supply/bom/expand', operationId: 'expandBom' },
        deployments: [mkDep('dep_bom_core', 'i_demo_core', 'a_demo_core_read', '演示核心实例（模拟）')],
        mapping: { input: [{ from: 'material', to: 'material', transform: '原值' }, { from: 'qty', to: 'qty', transform: '数值' }], output: [{ from: 'components', to: 'components', transform: '数组' }] },
        dataScope: '演示 BOM 版本（模拟）', caliber: '毛需求＝新增产量 × 组件用量 ÷ BOM 基数',
        versions: [mkVer('v1', 'published', '演示预置首版', 'demo-digest-bom-expand-v1')], currentVersion: 'v1',
        aliases: ['bom_expand', 'cap_bom', 'BOM展开', 'BOM 展开'] }),
      mkCap({ id: 'cap_strategy_read', name: '策略读取', standardId: 'std_strategy_read', sourceRef: 'demo/preset/strategy-read',
        interface: { protocol: '演示事件投影', method: 'READ', path: 'demo://supply/strategy/read', operationId: 'readStrategy' },
        deployments: [mkDep('dep_strategy_core', 'i_demo_core', 'a_demo_core_read', '演示核心实例（模拟）')],
        mapping: { input: [{ from: 'strategy_id', to: 'strategy_id', transform: '原值' }, { from: 'role', to: 'role', transform: '原值' }], output: [{ from: 'strategy', to: 'strategy', transform: '策略正文（消费投影）' }, { from: 'revision_no', to: 'revision_no', transform: '原值' }] },
        dataScope: '演示已发布策略投影', caliber: '策略正文仅以 strategy 为准；页面只消费 01 的消费投影，不直连 PG',
        versions: [mkVer('v1', 'published', '演示预置首版', 'demo-digest-strategy-read-v1')], currentVersion: 'v1',
        aliases: ['strategy_read', 'cap_strategy', '策略读取'] }),
      mkCap({ id: 'cap_legacy_export', name: '旧版产销导出（已停用）', standardId: null, sourceRef: 'demo/preset/legacy-export',
        interface: { protocol: '演示事件投影', method: 'READ', path: 'demo://supply/legacy/export', operationId: 'legacyExport' },
        deployments: [mkDep('dep_legacy_core', 'i_demo_core', 'a_demo_core_read', '演示核心实例（模拟）')],
        dataScope: '旧版导出快照（已停用）', caliber: '已停用版本口径，仅历史参考',
        versions: [mkVer('v1', 'disabled', '演示预置：已停用（用于验证停用阻断）', 'demo-digest-legacy-export-v1')], currentVersion: 'v1',
        aliases: ['legacy_export', '旧版产销导出'] })
    ];
    const rules = [];
    const references = [
      { id: 'ref_profile_build', consumerModule: 'orchestration', consumerId: 'orchestration', assetType: 'flow', assetId: '策略共建', assetVersion: 'v1', nodeId: 'step_evidence_parallel', binding: 'direct', standardId: null, capabilityId: 'cap_profile_query', version: 'v1', instanceId: 'i_demo_core', authConfigId: 'a_demo_core_read', ruleVersion: null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null },
      { id: 'ref_graph_build', consumerModule: 'orchestration', consumerId: 'orchestration', assetType: 'flow', assetId: '策略共建', assetVersion: 'v1', nodeId: 'step_evidence_parallel', binding: 'direct', standardId: null, capabilityId: 'cap_graph_query', version: 'v1', instanceId: 'i_demo_core', authConfigId: 'a_demo_core_read', ruleVersion: null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null },
      { id: 'ref_trial_build', consumerModule: 'automation', consumerId: 'automation', assetType: 'template', assetId: '产能倒排试算', assetVersion: 'v1', nodeId: 'step_trial', binding: 'direct', standardId: null, capabilityId: 'cap_supply_trial', version: 'v1', instanceId: 'i_demo_core', authConfigId: 'a_demo_core_read', ruleVersion: null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null },
      { id: 'ref_bom_build', consumerModule: 'automation', consumerId: 'automation', assetType: 'template', assetId: 'BOM 试算', assetVersion: 'v1', nodeId: 'step_bom', binding: 'direct', standardId: null, capabilityId: 'cap_bom_expand', version: 'v1', instanceId: 'i_demo_core', authConfigId: 'a_demo_core_read', ruleVersion: null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null },
      { id: 'ref_strategy_consume', consumerModule: 'orchestration', consumerId: 'orchestration', assetType: 'flow', assetId: '策略匹配与消费', assetVersion: 'v1', nodeId: 'step_consume_strategy', binding: 'direct', standardId: null, capabilityId: 'cap_strategy_read', version: 'v1', instanceId: 'i_demo_core', authConfigId: 'a_demo_core_read', ruleVersion: null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null },
      { id: 'ref_strategy_monitor', consumerModule: 'orchestration', consumerId: 'orchestration', assetType: 'flow', assetId: '策略运行监控', assetVersion: 'v1', nodeId: 'step_monitor_evidence', binding: 'direct', standardId: null, capabilityId: 'cap_supply_trial', version: 'v1', instanceId: 'i_demo_sandbox', authConfigId: 'a_demo_sandbox', ruleVersion: null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null },
      { id: 'ref_profile_snapshot', consumerModule: 'strategy', consumerId: 'strategy', assetType: 'strategy', assetId: '试产订单保障', assetVersion: 'v1', nodeId: 'step_profile_snapshot', binding: 'direct', standardId: null, capabilityId: 'cap_profile_query', version: 'v1', instanceId: 'i_demo_disabled', authConfigId: 'a_demo_disabled', ruleVersion: null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null },
      { id: 'ref_legacy_export', consumerModule: 'automation', consumerId: 'automation', assetType: 'template', assetId: '旧版产销导出（历史引用）', assetVersion: 'v1', nodeId: 'step_export', binding: 'direct', standardId: null, capabilityId: 'cap_legacy_export', version: 'v1', instanceId: 'i_demo_core', authConfigId: 'a_demo_core_read', ruleVersion: null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null }
    ];
    return { providers: providers, instances: instances, standards: standards, capabilities: capabilities, rules: rules, references: references, tests: [], calls: [] };
  };
  U.loadDemo = function () {
    const d = U.demoData();
    Object.keys(d).forEach(function (k) { U.state[k] = d[k]; });
    U.state.meta.presetVersion = U.PRESET.version;
    U.state.meta.demoLoadedAt = U.state.meta.demoLoadedAt || null;
    U.audit('load_preset', 'demo', 'supply-demo-v1.0', null, { note: '重新载入产销演示预置能力目录与模拟实例（不产生调用记录）' });
    U.persist();
    U.emit('reset');
  };
  U.loadPreset = U.loadDemo;
})();