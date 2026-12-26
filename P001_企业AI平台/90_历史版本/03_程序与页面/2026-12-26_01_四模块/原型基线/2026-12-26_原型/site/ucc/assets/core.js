/* 统一能力中心 · 三菜单交互原型 v1.2 · 核心数据层（v1.2 = v1.1 副本 + 调用记录页真实调用追溯区块）
 * 隔离副本：仅本目录内运行，不连接任何真实系统、不读取基线数据库、不改基线文件。
 * 数据来源：localStorage（键 uccp.v1.state）。空库不自动填充演示数据，演示数据必须显式加载。
 * 所有下拉选项、名称、关系、计数与结论均由当前数据或规则推导，不写死业务内容。
 */
(function () {
  'use strict';
  const U = (window.UCCP = window.UCCP || {});
  U.VERSION = '1.2';
  U.STORAGE_KEY = 'uccp.v1.state';
  U.BASELINE = 'ucc-v1.0.1-20261220（只读基线，未改动）';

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
      meta: { schema: 'uccp.v1', createdAt: U.now(), updatedAt: U.now(), demoLoadedAt: null, note: '隔离原型本地数据，全部为模拟范围' },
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

  /* ---------- 演示数据（必须显式加载，全部为模拟） ---------- */
  U.demoData = function () {
    const t = U.now();
    const providers = [
      { id: 'p_sap', name: 'SAP 采购与库存系统', type: '内部系统', systemName: 'SAP S/4HANA', maintainer: '（演示）计划与采购组', connection: '内网 HTTPS · 受控网关', status: 'active', revision: 1, createdAt: t, updatedAt: t },
      { id: 'p_ext', name: '外部库存数据服务', type: '外部服务', systemName: '第三方库存 API', maintainer: '（演示）外部对接人', connection: '公网 HTTPS · 需人工确认', status: 'active', revision: 1, createdAt: t, updatedAt: t },
      { id: 'p_mes', name: '设备点检系统', type: '内部系统', systemName: 'MES 点检模块', maintainer: '（演示）设备管理组', connection: '内网 HTTPS', status: 'active', revision: 1, createdAt: t, updatedAt: t }
    ];
    const instances = [
      { id: 'i_sap_east', providerId: 'p_sap', name: 'SAP 华东生产实例', env: 'production', endpoint: 'https://sap-east.example.internal', health: 'normal', manualDisabled: false,
        circuit: { state: 'closed', failCount: 0, threshold: 3, probeIntervalSec: 300, lastProbeAt: t, openedAt: null, reason: null },
        authConfigs: [
          { id: 'a_sap_east_read', name: '查询账号（只读）', kind: 'api_key', accountRef: 'svc-stock-read', credentialRef: 'cred-ref://sap-east/read#1', status: 'valid', isDefault: true, lastVerifiedAt: t, invalidReason: null, rotation: { state: 'none' } },
          { id: 'a_sap_east_write', name: '写入账号（内部写）', kind: 'oauth2', accountRef: 'svc-followup-write', credentialRef: 'cred-ref://sap-east/write#1', status: 'valid', isDefault: false, lastVerifiedAt: t, invalidReason: null, rotation: { state: 'none' } }
        ],
        advanced: { probeIntervalSec: 300, failThreshold: 3, autoRecover: true, simulatedLatencyMs: 600, simulatedWriteOutcome: 'success' },
        healthCheck: { lastAt: t, result: 'ok', reason: null }, createdAt: t, updatedAt: t },
      { id: 'i_sap_east_dr', providerId: 'p_sap', name: 'SAP 华东灾备实例', env: 'production', endpoint: 'https://sap-east-dr.example.internal', health: 'normal', manualDisabled: false,
        circuit: { state: 'closed', failCount: 0, threshold: 3, probeIntervalSec: 300, lastProbeAt: t, openedAt: null, reason: null },
        authConfigs: [{ id: 'a_sap_east_dr_read', name: '查询账号（只读）', kind: 'api_key', accountRef: 'svc-stock-read-dr', credentialRef: 'cred-ref://sap-east-dr/read#1', status: 'valid', isDefault: true, lastVerifiedAt: t, invalidReason: null, rotation: { state: 'none' } }],
        advanced: { probeIntervalSec: 300, failThreshold: 3, autoRecover: true, simulatedLatencyMs: 600, simulatedWriteOutcome: 'success' },
        healthCheck: { lastAt: t, result: 'ok', reason: null }, createdAt: t, updatedAt: t },
      { id: 'i_sap_south', providerId: 'p_sap', name: 'SAP 华南生产实例', env: 'production', endpoint: 'https://sap-south.example.internal', health: 'normal', manualDisabled: false,
        circuit: { state: 'closed', failCount: 0, threshold: 3, probeIntervalSec: 300, lastProbeAt: t, openedAt: null, reason: null },
        authConfigs: [{ id: 'a_sap_south_read', name: '查询账号（只读）', kind: 'api_key', accountRef: 'svc-stock-read-south', credentialRef: 'cred-ref://sap-south/read#1', status: 'valid', isDefault: true, lastVerifiedAt: t, invalidReason: null, rotation: { state: 'none' } }],
        advanced: { probeIntervalSec: 300, failThreshold: 3, autoRecover: true, simulatedLatencyMs: 600, simulatedWriteOutcome: 'success' },
        healthCheck: { lastAt: t, result: 'ok', reason: null }, createdAt: t, updatedAt: t },
      { id: 'i_ext_sandbox', providerId: 'p_ext', name: '外部库存沙箱实例', env: 'sandbox', endpoint: 'https://sandbox.ext-inventory.example', health: 'normal', manualDisabled: false,
        circuit: { state: 'closed', failCount: 0, threshold: 3, probeIntervalSec: 600, lastProbeAt: t, openedAt: null, reason: null },
        authConfigs: [{ id: 'a_ext_sandbox', name: '沙箱调用账号', kind: 'api_key', accountRef: 'ext-sandbox-app', credentialRef: 'cred-ref://ext/sandbox#1', status: 'valid', isDefault: true, lastVerifiedAt: t, invalidReason: null, rotation: { state: 'none' } }],
        advanced: { probeIntervalSec: 600, failThreshold: 3, autoRecover: true, simulatedLatencyMs: 600, simulatedWriteOutcome: 'success' },
        healthCheck: { lastAt: t, result: 'ok', reason: null }, createdAt: t, updatedAt: t },
      { id: 'i_mes_prod', providerId: 'p_mes', name: 'MES 点检生产实例', env: 'production', endpoint: 'https://mes.example.internal', health: 'normal', manualDisabled: false,
        circuit: { state: 'closed', failCount: 0, threshold: 3, probeIntervalSec: 300, lastProbeAt: t, openedAt: null, reason: null },
        authConfigs: [{ id: 'a_mes_read', name: '点检查询账号', kind: 'basic', accountRef: 'svc-inspect-read', credentialRef: 'cred-ref://mes/read#1', status: 'valid', isDefault: true, lastVerifiedAt: t, invalidReason: null, rotation: { state: 'none' } }],
        advanced: { probeIntervalSec: 300, failThreshold: 3, autoRecover: true, simulatedLatencyMs: 600, simulatedWriteOutcome: 'success' },
        healthCheck: { lastAt: t, result: 'ok', reason: null }, createdAt: t, updatedAt: t }
    ];
    const standards = [
      { id: 's_stock', name: '库存可用量查询', semantics: '按工厂与物料查询当前可用库存，用于缺料判断与跟催决策', contractVersion: '1.0', effect: 'read',
        dataScope: '指定工厂的可用库存', caliber: '可用量＝现有量＋在途−预留',
        inputSchema: { type: 'object', required: ['factory', 'material'], properties: { factory: { type: 'string' }, material: { type: 'string' }, date: { type: 'string' } } },
        outputSchema: { type: 'object', properties: { available: { type: 'number' }, unit: { type: 'string' }, asOf: { type: 'string' } } },
        allowedEnvs: ['production', 'sandbox', 'test'], requiredPermissions: ['stock.read'], createdAt: t, updatedAt: t },
      { id: 's_followup', name: '缺料跟进单创建', semantics: '对同一偏差事件创建内部跟进任务，同事件同动作同参数只建一次', contractVersion: '1.0', effect: 'internal_write',
        dataScope: '内部跟进单', caliber: '同偏差事件、同动作、同参数合并为一次跟进',
        inputSchema: { type: 'object', required: ['orderId', 'line', 'factory', 'material', 'qty', 'assignee', 'deadline'], properties: { orderId: { type: 'string' }, line: { type: 'string' }, factory: { type: 'string' }, material: { type: 'string' }, qty: { type: 'number' }, requiredDate: { type: 'string' }, promisedDate: { type: 'string' }, assignee: { type: 'string' }, deadline: { type: 'string' } } },
        outputSchema: { type: 'object', properties: { taskId: { type: 'string' }, operationId: { type: 'string' } } },
        allowedEnvs: ['production', 'sandbox'], requiredPermissions: ['followup.write'], createdAt: t, updatedAt: t },
      { id: 's_inspect', name: '设备点检记录查询', semantics: '按设备与时间窗口查询点检记录，用于设备状态复核', contractVersion: '1.0', effect: 'read',
        dataScope: '指定设备的点检记录', caliber: '按设备＋时间倒序返回，缺记录标注为未点检',
        inputSchema: { type: 'object', required: ['deviceId'], properties: { deviceId: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } } },
        outputSchema: { type: 'object', properties: { records: { type: 'array' }, missing: { type: 'array' } } },
        allowedEnvs: ['production', 'sandbox', 'test'], requiredPermissions: ['inspect.read'], createdAt: t, updatedAt: t }
    ];
    const capabilities = [
      { id: 'c_stock_east_a', name: 'SAP 华东库存查询（主）', kind: 'concrete', type: 'api_tool', standardId: 's_stock', source: 'internal_discovery', origin: 'internal',
        sourceModule: '企业 AI 大脑 · 数据接入', sourceRef: 'sap-east/stock-available', discoveredAt: t,
        interface: { protocol: 'HTTP', method: 'GET', path: '/api/stock/available', operationId: 'getAvailableStock' },
        deployments: [{ id: 'd_stock_east_a', instanceId: 'i_sap_east', authConfigId: 'a_sap_east_read', addedAt: t, note: '默认实例' }],
        mapping: { input: [{ from: 'factory', to: 'plant', transform: '原值' }, { from: 'material', to: 'materialNo', transform: '原值' }], output: [{ from: 'availableQty', to: 'available', transform: '数值' }, { from: 'unit', to: 'unit', transform: '原值' }] },
        effect: 'read', dataScope: '华东工厂可用库存', caliber: '可用量＝现有量＋在途−预留', idempotent: true, reversible: true, requiresHumanAuth: false, supportsCancel: false, supportsReceiptQuery: false, timeoutMs: 5000,
        admission: { status: 'admitted', basis: ['内部正式发布', '准入核对通过（模拟）'], decidedAt: t, decidedBy: '原型操作者（隔离模拟）', autoAdmit: false },
        versions: [{ version: 'v1', state: 'published', supersedes: null, supersededBy: null, createdAt: t, publishedAt: t, disabledAt: null, contractDigest: 'demo-digest-stock-east-a-v1', inputSchema: null, outputSchema: null, note: '首版', evidence: null }],
        currentVersion: 'v1', updatedAt: t },
      { id: 'c_stock_east_b', name: 'SAP 华东库存查询（备）', kind: 'concrete', type: 'api_tool', standardId: 's_stock', source: 'internal_discovery', origin: 'internal',
        sourceModule: '企业 AI 大脑 · 数据接入', sourceRef: 'sap-east-dr/stock-available', discoveredAt: t,
        interface: { protocol: 'HTTP', method: 'GET', path: '/api/stock/available', operationId: 'getAvailableStock' },
        deployments: [{ id: 'd_stock_east_b', instanceId: 'i_sap_east_dr', authConfigId: 'a_sap_east_dr_read', addedAt: t, note: '灾备实例' }],
        mapping: { input: [{ from: 'factory', to: 'plant', transform: '原值' }, { from: 'material', to: 'materialNo', transform: '原值' }], output: [{ from: 'availableQty', to: 'available', transform: '数值' }, { from: 'unit', to: 'unit', transform: '原值' }] },
        effect: 'read', dataScope: '华东工厂可用库存', caliber: '可用量＝现有量＋在途−预留', idempotent: true, reversible: true, requiresHumanAuth: false, supportsCancel: false, supportsReceiptQuery: false, timeoutMs: 5000,
        admission: { status: 'admitted', basis: ['内部正式发布', '准入核对通过（模拟）'], decidedAt: t, decidedBy: '原型操作者（隔离模拟）', autoAdmit: false },
        versions: [{ version: 'v1', state: 'published', supersedes: null, supersededBy: null, createdAt: t, publishedAt: t, disabledAt: null, contractDigest: 'demo-digest-stock-east-b-v1', inputSchema: null, outputSchema: null, note: '首版', evidence: null }],
        currentVersion: 'v1', updatedAt: t },
      { id: 'c_stock_south', name: 'SAP 华南库存查询', kind: 'concrete', type: 'api_tool', standardId: 's_stock', source: 'internal_discovery', origin: 'internal',
        sourceModule: '企业 AI 大脑 · 数据接入', sourceRef: 'sap-south/stock-available', discoveredAt: t,
        interface: { protocol: 'HTTP', method: 'GET', path: '/api/stock/available', operationId: 'getAvailableStock' },
        deployments: [{ id: 'd_stock_south', instanceId: 'i_sap_south', authConfigId: 'a_sap_south_read', addedAt: t, note: '华南实例' }],
        mapping: { input: [{ from: 'factory', to: 'plant', transform: '原值' }, { from: 'material', to: 'materialNo', transform: '原值' }], output: [{ from: 'onHandQty', to: 'available', transform: '数值' }] },
        effect: 'read', dataScope: '华南工厂可用库存', caliber: '可用量＝现有量−预留（不含在途）', idempotent: true, reversible: true, requiresHumanAuth: false, supportsCancel: false, supportsReceiptQuery: false, timeoutMs: 5000,
        admission: { status: 'admitted', basis: ['内部正式发布', '准入核对通过（模拟）'], decidedAt: t, decidedBy: '原型操作者（隔离模拟）', autoAdmit: false },
        versions: [{ version: 'v1', state: 'published', supersedes: null, supersededBy: null, createdAt: t, publishedAt: t, disabledAt: null, contractDigest: 'demo-digest-stock-south-v1', inputSchema: null, outputSchema: null, note: '首版', evidence: null }],
        currentVersion: 'v1', updatedAt: t },
      { id: 'c_ext_stock', name: '外部库存查询（沙箱）', kind: 'concrete', type: 'api_tool', standardId: 's_stock', source: 'external_discovery', origin: 'external',
        sourceModule: '外部系统同步', sourceRef: 'ext-inventory/v1/stock', discoveredAt: t,
        interface: { protocol: 'HTTP', method: 'GET', path: '/v1/stock', operationId: 'queryStock' },
        deployments: [{ id: 'd_ext_stock', instanceId: 'i_ext_sandbox', authConfigId: 'a_ext_sandbox', addedAt: t, note: '沙箱实例' }],
        mapping: { input: [{ from: 'factory', to: 'siteCode', transform: '映射表' }, { from: 'material', to: 'sku', transform: '映射表' }], output: [{ from: 'bookQty', to: 'available', transform: '数值' }] },
        effect: 'read', dataScope: '全国账面库存（含冻结）', caliber: '账面库存口径，与可用量口径不同', idempotent: true, reversible: true, requiresHumanAuth: false, supportsCancel: false, supportsReceiptQuery: false, timeoutMs: 8000,
        admission: { status: 'pending_confirm', basis: ['外部新接口默认待确认'], decidedAt: null, decidedBy: null, autoAdmit: false },
        versions: [{ version: 'v1', state: 'draft', supersedes: null, supersededBy: null, createdAt: t, publishedAt: null, disabledAt: null, contractDigest: 'demo-digest-ext-stock-v1', inputSchema: null, outputSchema: null, note: '外部发现草稿', evidence: null }],
        currentVersion: 'v1', updatedAt: t },
      { id: 'c_followup', name: 'SAP 内部跟进单创建', kind: 'concrete', type: 'api_tool', standardId: 's_followup', source: 'manual', origin: 'internal',
        sourceModule: '手动登记', sourceRef: 'sap-east/followup-create', discoveredAt: t,
        interface: { protocol: 'HTTP', method: 'POST', path: '/api/followup/tasks', operationId: 'createFollowupTask' },
        deployments: [{ id: 'd_followup', instanceId: 'i_sap_east', authConfigId: 'a_sap_east_write', addedAt: t, note: '写入账号' }],
        mapping: { input: [{ from: 'orderId', to: 'orderNo', transform: '原值' }, { from: 'line', to: 'lineNo', transform: '原值' }, { from: 'factory', to: 'plant', transform: '原值' }, { from: 'material', to: 'materialNo', transform: '原值' }, { from: 'qty', to: 'quantity', transform: '数值' }, { from: 'assignee', to: 'owner', transform: '原值' }, { from: 'deadline', to: 'dueDate', transform: '日期' }], output: [{ from: 'taskNo', to: 'taskId', transform: '原值' }, { from: 'opId', to: 'operationId', transform: '原值' }] },
        effect: 'internal_write', dataScope: '内部跟进单', caliber: '同偏差事件、同动作、同参数合并为一次跟进', idempotent: true, reversible: false, requiresHumanAuth: true, supportsCancel: false, supportsReceiptQuery: true, timeoutMs: 8000,
        admission: { status: 'admitted', basis: ['手动登记', '测试通过后人工发布（模拟）'], decidedAt: t, decidedBy: '原型操作者（隔离模拟）', autoAdmit: false },
        versions: [{ version: 'v1', state: 'published', supersedes: null, supersededBy: null, createdAt: t, publishedAt: t, disabledAt: null, contractDigest: 'demo-digest-followup-v1', inputSchema: null, outputSchema: null, note: '首版', evidence: null }],
        currentVersion: 'v1', updatedAt: t },
      { id: 'c_mes_inspect', name: 'MES 点检记录查询', kind: 'concrete', type: 'api_tool', standardId: 's_inspect', source: 'manual', origin: 'internal',
        sourceModule: '手动登记', sourceRef: 'mes/inspect-records', discoveredAt: t,
        interface: { protocol: 'HTTP', method: 'GET', path: '/api/inspect/records', operationId: 'listInspectRecords' },
        deployments: [{ id: 'd_mes_inspect', instanceId: 'i_mes_prod', authConfigId: 'a_mes_read', addedAt: t, note: '生产实例' }],
        mapping: { input: [{ from: 'deviceId', to: 'deviceNo', transform: '原值' }, { from: 'from', to: 'startTime', transform: '时间' }], output: [{ from: 'items', to: 'records', transform: '数组' }] },
        effect: 'read', dataScope: '指定设备的点检记录', caliber: '按设备＋时间倒序返回，缺记录标注为未点检', idempotent: true, reversible: true, requiresHumanAuth: false, supportsCancel: false, supportsReceiptQuery: false, timeoutMs: 5000,
        admission: { status: 'admitted', basis: ['手动登记', '测试通过后人工发布（模拟）'], decidedAt: t, decidedBy: '原型操作者（隔离模拟）', autoAdmit: false },
        versions: [{ version: 'v1', state: 'published', supersedes: null, supersededBy: null, createdAt: t, publishedAt: t, disabledAt: null, contractDigest: 'demo-digest-inspect-v1', inputSchema: null, outputSchema: null, note: '首版', evidence: null }],
        currentVersion: 'v1', updatedAt: t }
    ];
    const rules = [
      { id: 'r_stock_sh', standardId: 's_stock', order: 1, name: '上海工厂 → 华东主实现', conditions: [{ field: 'factory', op: 'eq', value: '上海' }], targetCapabilityId: 'c_stock_east_a', targetVersion: 'v1', fallback: { enabled: true, capabilityId: 'c_stock_east_b', version: 'v1', note: '同契约、同范围、同口径的灾备实现' }, ruleVersion: 1, updatedAt: t, note: '演示：与下一条规则在“上海＋华东”时重叠' },
      { id: 'r_stock_ec', standardId: 's_stock', order: 2, name: '华东大区 → 华东主实现', conditions: [{ field: 'region', op: 'eq', value: '华东' }], targetCapabilityId: 'c_stock_east_a', targetVersion: 'v1', fallback: { enabled: false, capabilityId: null, version: null, note: '默认关闭备用' }, ruleVersion: 1, updatedAt: t, note: '演示：与上一条规则重叠' },
      { id: 'r_stock_sc', standardId: 's_stock', order: 3, name: '华南大区 → 华南实现', conditions: [{ field: 'region', op: 'eq', value: '华南' }], targetCapabilityId: 'c_stock_south', targetVersion: 'v1', fallback: { enabled: true, capabilityId: 'c_ext_stock', version: 'v1', note: '口径不同，用于演示阻断' }, ruleVersion: 1, updatedAt: t, note: '演示：备用口径不兼容应被阻断' },
      { id: 'r_inspect', standardId: 's_inspect', order: 1, name: '设备点检 → MES 点检查询（单一实现）', conditions: [{ field: 'deviceId', op: 'neq', value: '' }], targetCapabilityId: 'c_mes_inspect', targetVersion: 'v1', fallback: { enabled: false, capabilityId: null, version: null, note: '默认关闭备用' }, ruleVersion: 1, updatedAt: t, note: '非采购场景：验证通用性；设备标识非空即命中' }
    ];
    const references = [
      { id: 'ref_flow_stock', consumerModule: 'orchestration', consumerId: 'orchestration', assetType: 'flow', assetId: '缺料风险日检', assetVersion: 'v3', nodeId: 'node_query_stock', binding: 'abstract', standardId: 's_stock', capabilityId: 'c_stock_east_a', version: 'v1', instanceId: 'i_sap_east', authConfigId: 'a_sap_east_read', ruleVersion: 1, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null },
      { id: 'ref_tpl_stock', consumerModule: 'automation', consumerId: 'automation', assetType: 'template', assetId: '库存快照模板', assetVersion: 'v2', nodeId: 'step_call', binding: 'direct', standardId: null, capabilityId: 'c_stock_east_a', version: 'v1', instanceId: 'i_sap_east', authConfigId: 'a_sap_east_read', ruleVersion: null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null },
      { id: 'ref_strategy_followup', consumerModule: 'strategy', consumerId: 'strategy', assetType: 'strategy', assetId: '履约改善策略', assetVersion: 'v2', nodeId: 'measure_followup', binding: 'direct', standardId: null, capabilityId: 'c_followup', version: 'v1', instanceId: 'i_sap_east', authConfigId: 'a_sap_east_write', ruleVersion: null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null },
      { id: 'ref_flow_inspect', consumerModule: 'orchestration', consumerId: 'orchestration', assetType: 'flow', assetId: '设备点检周报', assetVersion: 'v1', nodeId: 'node_query_inspect', binding: 'abstract', standardId: 's_inspect', capabilityId: 'c_mes_inspect', version: 'v1', instanceId: 'i_mes_prod', authConfigId: 'a_mes_read', ruleVersion: 1, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null }
    ];
    return { providers: providers, instances: instances, standards: standards, capabilities: capabilities, rules: rules, references: references, tests: [], calls: [] };
  };
  U.loadDemo = function () {
    const d = U.demoData();
    Object.keys(d).forEach((k) => { U.state[k] = d[k]; });
    /* 演示用的高级配置：慢实例用于验证“慢项进度不虚增”，可在实例高级设置中修改 */
    U.state.instances.forEach(function (i) {
      i.advanced = Object.assign({ probeIntervalSec: 300, failThreshold: 3, autoRecover: true, simulatedLatencyMs: 600, simulatedWriteOutcome: 'success' }, i.advanced || {});
    });
    const dr = U.state.instances.find((i) => i.id === 'i_sap_east_dr');
    if (dr) dr.advanced.simulatedLatencyMs = 4000;
    U.state.meta.demoLoadedAt = U.now();
    U.audit('load_demo_data', 'prototype', 'demo', null, { note: '显式加载演示数据（全部为模拟）' });
    U.persist();
    U.emit('reset');
  };
})();
