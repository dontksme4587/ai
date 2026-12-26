/* 统一能力中心 · 三菜单交互原型 v1.1 · 规则层
 * 所有判定由当前数据推导：路由首条命中、备用降级阻断、可调用性、准入、版本生命周期、测试进度、调用尝试与回放。
 * 不连接任何真实系统；写入类动作在原型内一律为模拟或沙箱演练，并显式标注。
 */
(function () {
  'use strict';
  const U = window.UCCP;
  const S = () => U.state;

  /* ================= 基础查询 ================= */
  U.cap = (id) => U.by(S().capabilities, id);
  U.std = (id) => U.by(S().standards, id);
  U.inst = (id) => U.by(S().instances, id);
  U.prov = (id) => U.by(S().providers, id);
  U.rule = (id) => U.by(S().rules, id);
  U.ref = (id) => U.by(S().references, id);
  U.ver = (cap, v) => (cap && cap.versions ? cap.versions.find((x) => x.version === v) || null : null);
  U.currentVer = (cap) => U.ver(cap, cap.currentVersion) || (cap.versions && cap.versions[cap.versions.length - 1]) || null;
  U.publishedVersions = (cap) => (cap.versions || []).filter((v) => v.state === 'published');
  U.dep = (cap, depId) => (cap.deployments || []).find((d) => d.id === depId) || null;
  U.auth = (inst, authId) => (inst && inst.authConfigs ? inst.authConfigs.find((a) => a.id === authId) || null : null);
  U.capName = (id) => { const c = U.cap(id); return c ? c.name : '（已删除能力）'; };
  U.instName = (id) => { const i = U.inst(id); return i ? i.name : '（已删除实例）'; };

  /* ================= 部署与实例状态 ================= */
  U.deploymentState = function (cap, dep) {
    const inst = U.inst(dep.instanceId);
    if (!inst) return { state: 'abnormal', reasons: ['实例不存在'], instance: null, auth: null };
    const reasons = [];
    if (inst.manualDisabled) reasons.push('人工停用' + (inst.manualDisabledReason ? '：' + inst.manualDisabledReason : ''));
    if (inst.health === 'abnormal') reasons.push('连接异常' + (inst.healthCheck && inst.healthCheck.reason ? '：' + inst.healthCheck.reason : ''));
    if (inst.circuit && inst.circuit.state === 'open') reasons.push('已熔断' + (inst.circuit.reason ? '：' + inst.circuit.reason : ''));
    const auth = U.auth(inst, dep.authConfigId);
    if (!auth) reasons.push('认证配置不存在或已移除');
    else {
      if (auth.status === 'invalid') reasons.push('认证失效' + (auth.invalidReason ? '：' + auth.invalidReason : ''));
      if (auth.rotation && auth.rotation.state === 'pending_verify') reasons.push('新凭证待复验，暂不切换');
      if (auth.rotation && auth.rotation.state === 'failed') reasons.push('上次轮换复验失败，仍用旧凭证');
    }
    const state = inst.manualDisabled ? 'disabled' : (reasons.length ? 'abnormal' : 'normal');
    return { state: state, reasons: reasons, instance: inst, auth: auth };
  };
  U.instanceSummary = function (cap) {
    const out = { total: 0, normal: 0, abnormal: 0, disabled: 0, details: [] };
    (cap.deployments || []).forEach((d) => {
      const st = U.deploymentState(cap, d);
      out.total++;
      out[st.state]++;
      out.details.push({ depId: d.id, instanceId: d.instanceId, instanceName: st.instance ? st.instance.name : '（缺失）', env: st.instance ? st.instance.env : null, authName: st.auth ? st.auth.name : '（缺失）', state: st.state, reasons: st.reasons });
    });
    return out;
  };

  /* ================= 可调用性（按本次请求派生） =================
   * v1.1 修正：已替代（superseded）本身不构成失效或降级依据。
   * 既有直接引用、锁定路由与显式新选已替代版，在准入与实例正常时一律调用原目标（按锁定版本复验）。
   * 草稿/待确认、已停用、基线已弃用仍然阻断，不得笼统放开。
   */
  U.capabilityCallable = function (cap, version, dep, opts) {
    opts = opts || {};
    if (!cap) return { ok: false, code: 'CAPABILITY_NOT_FOUND', reason: '具体能力不存在' };
    const v = U.ver(cap, version);
    if (!v) return { ok: false, code: 'VERSION_NOT_FOUND', reason: '版本 ' + version + ' 不存在' };
    if (v.state === 'disabled') return { ok: false, code: 'CAPABILITY_DISABLED', reason: '版本已停用：禁止新绑定与新调用，历史记录保留' };
    if (v.state === 'draft' || v.state === 'pending_confirm') return { ok: false, code: 'CAPABILITY_NOT_PUBLISHED', reason: '草稿/待确认版本不可正式使用' };
    if (v.state === 'deprecated_baseline') return { ok: false, code: 'CAPABILITY_DEPRECATED', reason: '基线已弃用（保留基线原义，不改名为已替代）：本原型一律阻断新选用、新增引用与调用' };
    if (cap.admission.status !== 'admitted') return { ok: false, code: 'ADMISSION_NOT_PASSED', reason: '准入未通过：' + ((cap.admission.basis || []).join('、') || '待确认') };
    if (!dep) return { ok: false, code: 'NO_DEPLOYMENT', reason: '未确定实例：执行前必须确定唯一具体能力与实例' };
    const ds = U.deploymentState(cap, dep);
    if (ds.state === 'disabled') return { ok: false, code: 'INSTANCE_DISABLED', reason: ds.reasons.join('；') };
    if (ds.state !== 'normal') return { ok: false, code: 'TARGET_UNAVAILABLE', reason: ds.reasons.join('；') };
    return { ok: true, code: 'OK', reason: v.state === 'superseded' ? '可调用：按锁定版本调用已替代版本（已替代本身不构成失效或降级依据）' : '可调用（按本次请求派生）', superseded: v.state === 'superseded' };
  };

  /* ================= 准入与待确认 ================= */
  U.isPendingConfirm = function (cap) {
    if (!cap) return false;
    if (cap.admission && cap.admission.status === 'pending_confirm') return true;
    if ((cap.versions || []).some((v) => v.state === 'pending_confirm')) return true;
    if (cap.origin === 'external' && cap.admission.status !== 'admitted' && cap.admission.status !== 'rejected') return true;
    return false;
  };
  U.pendingReasons = function (cap) {
    const r = [];
    if (cap.admission.status === 'pending_confirm') r.push('准入待确认：' + ((cap.admission.basis || []).join('、') || '未填写依据'));
    (cap.versions || []).filter((v) => v.state === 'pending_confirm').forEach((v) => r.push('版本 ' + v.version + ' 待确认'));
    if (cap.origin === 'external' && cap.admission.status !== 'admitted') r.push('外部能力默认待确认，需明确实例归属、映射、降级策略与是否允许流程引用');
    return r;
  };
  U.decideAdmission = function (capId, decision, note) {
    const cap = U.cap(capId);
    if (!cap) return { ok: false, reason: '能力不存在' };
    if (decision === 'admit') {
      const missing = [];
      if (!cap.dataScope) missing.push('数据范围');
      if (!cap.caliber) missing.push('业务口径');
      if (!(cap.deployments || []).length) missing.push('实例绑定');
      if (cap.origin === 'external' && !cap.externalConfirmed) missing.push('外部确认项（实例归属/映射/降级策略/是否允许流程引用）');
      if (missing.length) return { ok: false, reason: '确认前需补齐：' + missing.join('、') };
      cap.admission = { status: 'admitted', basis: (cap.admission.basis || []).concat(['人工确认通过' + (note ? '：' + note : '')]), decidedAt: U.now(), decidedBy: '原型操作者（隔离模拟）', autoAdmit: false };
    } else {
      cap.admission = { status: 'rejected', basis: (cap.admission.basis || []).concat(['人工拒绝' + (note ? '：' + note : '')]), decidedAt: U.now(), decidedBy: '原型操作者（隔离模拟）', autoAdmit: false };
    }
    cap.updatedAt = U.now();
    U.audit('admission_' + decision, 'capability', cap.id, cap.currentVersion, { note: note || null, origin: cap.origin });
    U.persist();
    return { ok: true };
  };

  /* ================= OpenAPI 解析与导入 ================= */
  U.parseOpenApi = function (text) {
    let doc;
    try { doc = JSON.parse(text); } catch (e) { return { ok: false, error: '不是合法 JSON：' + e.message }; }
    if (!doc || typeof doc !== 'object') return { ok: false, error: '文件内容不是 JSON 对象' };
    if (doc.swagger) return { ok: false, error: '本原型仅支持 OpenAPI 3.x JSON；检测到 Swagger ' + doc.swagger + '，未解析' };
    const ver = doc.openapi;
    if (!ver) return { ok: false, error: '缺少 openapi 字段，无法识别为 OpenAPI 文档' };
    if (!/^3\./.test(String(ver))) return { ok: false, error: '仅支持 OpenAPI 3.x，当前 ' + ver };
    const resolve = function (node) {
      if (node && typeof node === 'object' && typeof node.$ref === 'string') {
        if (node.$ref.indexOf('#/') !== 0) return { external: true };
        const parts = node.$ref.slice(2).split('/');
        let cur = doc;
        for (let i = 0; i < parts.length; i++) { cur = cur ? cur[parts[i]] : undefined; }
        return cur || null;
      }
      return node;
    };
    const items = [];
    const paths = doc.paths || {};
    Object.keys(paths).forEach(function (p) {
      const item = paths[p] || {};
      ['get', 'post', 'put', 'patch', 'delete'].forEach(function (m) {
        const op = item[m];
        if (!op) return;
        const issues = [];
        const rawParams = (op.parameters || []).concat(item.parameters || []);
        const params = rawParams.map(resolve);
        if (params.some((x) => x && x.external)) issues.push('参数含外部 $ref，未解析');
        let reqSchema = null;
        const rb = op.requestBody ? resolve(op.requestBody) : null;
        if (rb && rb.external) issues.push('请求体含外部 $ref，未解析');
        else if (rb && rb.content) {
          const ctypes = Object.keys(rb.content);
          const j = rb.content['application/json'];
          if (j && j.schema) { const s = resolve(j.schema); if (s && s.external) issues.push('请求体 schema 含外部 $ref'); else reqSchema = s || null; }
          if (ctypes.some((c) => c !== 'application/json')) issues.push('非 JSON 请求体（' + ctypes.join('/') + '）需人工补齐');
        }
        let resSchema = null;
        const resp = op.responses || {};
        const okResp = resp['200'] || resp['201'] || resp['default'];
        if (okResp) {
          const r = resolve(okResp);
          if (r && r.external) issues.push('响应含外部 $ref');
          else if (r && r.content && r.content['application/json'] && r.content['application/json'].schema) {
            const s = resolve(r.content['application/json'].schema);
            if (s && s.external) issues.push('响应 schema 含外部 $ref'); else resSchema = s || null;
          }
        }
        items.push({
          key: m + ':' + p,
          method: m.toUpperCase(),
          path: p,
          operationId: op.operationId || null,
          summary: op.summary || op.description || '',
          params: params.filter((x) => x && !x.external).map((x) => ({ name: x.name, in: x.in, required: !!x.required, type: (x.schema && x.schema.type) || 'string' })),
          requestSchema: reqSchema,
          responseSchema: resSchema,
          effect: m === 'get' ? 'read' : 'internal_write',
          issues: issues,
          supported: issues.length === 0
        });
      });
    });
    if (!items.length) return { ok: false, error: '未解析到任何操作（paths 为空）' };
    return {
      ok: true,
      version: ver,
      title: (doc.info && doc.info.title) || '',
      items: items,
      scope: '支持范围：OpenAPI 3.x 单文件 JSON；paths 下 get/post/put/patch/delete；内部 #/ $ref；application/json 请求与响应 schema。不支持：Swagger 2.0、外部 $ref、非 JSON 请求体、webhooks、securitySchemes 自动映射——均标注为需人工补齐。'
    };
  };
  U.importOpenApiItems = function (parsed, selectedKeys, meta) {
    meta = meta || {};
    const created = [];
    const t = U.now();
    (parsed.items || []).filter((it) => selectedKeys.indexOf(it.key) >= 0).forEach(function (it) {
      const cap = {
        id: U.uid('c'), name: meta.namePrefix ? meta.namePrefix + '·' + (it.summary || it.operationId || it.method + ' ' + it.path) : (it.summary || it.operationId || it.method + ' ' + it.path),
        kind: 'concrete', type: meta.type || 'api_tool', standardId: meta.standardId || null,
        source: 'openapi_import', origin: meta.origin || 'external',
        sourceModule: 'OpenAPI 导入' + (parsed.title ? '：' + parsed.title : ''), sourceRef: it.method + ' ' + it.path, discoveredAt: t,
        interface: { protocol: 'HTTP', method: it.method, path: it.path, operationId: it.operationId },
        deployments: [], mapping: { input: [], output: [] },
        effect: it.effect, dataScope: '', caliber: '',
        idempotent: it.method === 'GET', reversible: it.method === 'GET', requiresHumanAuth: it.effect !== 'read', supportsCancel: false, supportsReceiptQuery: it.effect !== 'read', timeoutMs: 5000,
        admission: { status: 'pending_confirm', basis: ['OpenAPI 批量导入仅生成接口草稿：需补齐业务语义、适用条件、实例后测试、确认与发布'], decidedAt: null, decidedBy: null, autoAdmit: false },
        versions: [{ version: 'v1', state: 'draft', supersedes: null, supersededBy: null, createdAt: t, publishedAt: null, disabledAt: null, contractDigest: 'digest-' + U.hash(it.key + t).slice(0, 12), inputSchema: it.requestSchema, outputSchema: it.responseSchema, note: '导入草稿（' + (it.issues.length ? '含待补齐项：' + it.issues.join('；') : '解析完整') + '）', evidence: null }],
        currentVersion: 'v1', updatedAt: t, importIssues: it.issues
      };
      S().capabilities.push(cap);
      created.push(cap);
      U.audit('openapi_import_draft', 'capability', cap.id, 'v1', { source: cap.sourceRef, issues: it.issues });
    });
    U.persist();
    return created;
  };

  /* ================= 登记与发现 ================= */
  U.createCapabilityManual = function (p) {
    const t = U.now();
    const cap = {
      id: U.uid('c'), name: p.name, kind: 'concrete', type: p.type || 'api_tool', standardId: p.standardId || null,
      source: 'manual', origin: p.origin || 'internal', sourceModule: '手动登记', sourceRef: p.sourceRef || '', discoveredAt: t,
      interface: { protocol: p.protocol || 'HTTP', method: p.method || 'GET', path: p.path || '', operationId: p.operationId || '' },
      deployments: [], mapping: { input: p.mappingInput || [], output: p.mappingOutput || [] },
      effect: p.effect || 'read', dataScope: p.dataScope || '', caliber: p.caliber || '',
      idempotent: !!p.idempotent, reversible: !!p.reversible, requiresHumanAuth: !!p.requiresHumanAuth, supportsCancel: !!p.supportsCancel, supportsReceiptQuery: !!p.supportsReceiptQuery, timeoutMs: Number(p.timeoutMs) || 5000,
      admission: { status: 'pending_confirm', basis: ['手动登记：保存草稿，测试通过后人工发布'], decidedAt: null, decidedBy: null, autoAdmit: false },
      versions: [{ version: 'v1', state: 'draft', supersedes: null, supersededBy: null, createdAt: t, publishedAt: null, disabledAt: null, contractDigest: 'digest-' + U.hash(p.name + t).slice(0, 12), inputSchema: p.inputSchema || null, outputSchema: p.outputSchema || null, note: p.note || '手动登记草稿', evidence: null }],
      currentVersion: 'v1', updatedAt: t
    };
    (p.deployments || []).forEach(function (d) {
      cap.deployments.push({ id: U.uid('d'), instanceId: d.instanceId, authConfigId: d.authConfigId, addedAt: t, note: d.note || '' });
    });
    S().capabilities.push(cap);
    U.audit('capability_create_manual', 'capability', cap.id, 'v1', { name: cap.name, origin: cap.origin, deployments: cap.deployments.length });
    U.persist();
    return cap;
  };
  U.addDeployment = function (capId, instanceId, authConfigId, note) {
    const cap = U.cap(capId); const inst = U.inst(instanceId);
    if (!cap || !inst) return { ok: false, reason: '能力或实例不存在' };
    let authId = authConfigId;
    if (!authId) {
      const def = (inst.authConfigs || []).find((a) => a.isDefault);
      if (!def) return { ok: false, reason: '该实例没有默认认证配置，请显式选择认证配置' };
      authId = def.id;
    }
    if (!U.auth(inst, authId)) return { ok: false, reason: '认证配置不存在' };
    const dep = { id: U.uid('d'), instanceId: instanceId, authConfigId: authId, addedAt: U.now(), note: note || '' };
    cap.deployments.push(dep);
    cap.updatedAt = U.now();
    U.audit('deployment_add', 'capability', cap.id, cap.currentVersion, { instanceId: instanceId, authConfigId: authId, note: '绑定时解析并保存认证配置唯一标识' });
    U.persist();
    return { ok: true, dep: dep };
  };
  U.removeDeployment = function (capId, depId) {
    const cap = U.cap(capId); if (!cap) return { ok: false, reason: '能力不存在' };
    const idx = cap.deployments.findIndex((d) => d.id === depId);
    if (idx < 0) return { ok: false, reason: '部署不存在' };
    const used = S().references.filter((r) => r.capabilityId === cap.id && r.instanceId === cap.deployments[idx].instanceId && r.usageStatus === 'active');
    if (used.length) return { ok: false, reason: '仍有 ' + used.length + ' 条固定引用使用该实例，不能移除' };
    const removed = cap.deployments.splice(idx, 1)[0];
    cap.updatedAt = U.now();
    U.audit('deployment_remove', 'capability', cap.id, cap.currentVersion, { instanceId: removed.instanceId });
    U.persist();
    return { ok: true };
  };
  /* 隔离事件模拟：内部发现 / 外部发现 / 编排就地登记 —— 必须标识为模拟 */
  U.simulateDiscovery = function (kind, p) {
    const t = U.now();
    const base = {
      id: U.uid('c'), name: p.name, kind: 'concrete', type: p.type || 'api_tool', standardId: p.standardId || null,
      interface: { protocol: 'HTTP', method: p.method || 'GET', path: p.path || '', operationId: p.operationId || '' },
      deployments: [], mapping: { input: [], output: [] },
      effect: p.effect || 'read', dataScope: p.dataScope || '', caliber: p.caliber || '',
      idempotent: p.effect === 'read', reversible: p.effect === 'read', requiresHumanAuth: p.effect !== 'read', supportsCancel: false, supportsReceiptQuery: p.effect !== 'read', timeoutMs: 5000,
      versions: [], currentVersion: 'v1', updatedAt: t, simulatedEvent: true, discoveredAt: t
    };
    let state = 'draft'; let admission = { status: 'pending_confirm', basis: [], decidedAt: null, decidedBy: null, autoAdmit: false };
    if (kind === 'internal') {
      base.source = 'internal_discovery'; base.origin = 'internal'; base.sourceModule = p.sourceModule || '内部来源模块同步（模拟事件）'; base.sourceRef = p.sourceRef || '';
      if (p.published && p.admitted) {
        state = 'published';
        admission = { status: 'admitted', basis: ['内部正式发布且满足准入（模拟事件）'], decidedAt: t, decidedBy: '来源校验（模拟）', autoAdmit: true };
      } else {
        admission.basis = ['内部草稿/测试版或准入未通过：进入待确认，不可正式调用'];
      }
    } else if (kind === 'external') {
      base.source = 'external_discovery'; base.origin = 'external'; base.sourceModule = p.sourceModule || '外部系统同步（模拟事件）'; base.sourceRef = p.sourceRef || '';
      admission.basis = ['外部新接口默认待确认'];
    } else {
      base.source = 'orchestration_inplace'; base.origin = p.origin || 'internal'; base.sourceModule = '编排就地登记（模拟事件）'; base.sourceRef = (p.flowName || '未命名流程') + ' / ' + (p.nodeId || '未命名节点');
      admission.basis = ['编排就地登记仅生成草稿：只读同样须测试、人工确认、发布和准入；未通过时阻止流程正式发布与执行'];
    }
    base.admission = admission;
    base.versions = [{ version: 'v1', state: state, supersedes: null, supersededBy: null, createdAt: t, publishedAt: state === 'published' ? t : null, disabledAt: null, contractDigest: 'digest-' + U.hash(base.name + t).slice(0, 12), inputSchema: null, outputSchema: null, note: '模拟事件生成', evidence: null }];
    if (p.instanceId) {
      const inst = U.inst(p.instanceId);
      const def = inst && (inst.authConfigs || []).find((a) => a.isDefault);
      if (inst && def) base.deployments.push({ id: U.uid('d'), instanceId: inst.id, authConfigId: def.id, addedAt: t, note: '模拟事件带来的实例绑定' });
    }
    S().capabilities.push(base);
    U.audit('simulated_discovery_' + kind, 'capability', base.id, 'v1', { name: base.name, state: state, admission: admission.status, simulated: true });
    U.persist();
    return base;
  };

  /* ================= 路由 ================= */
  U.rulesOf = function (stdId) {
    return S().rules.filter((r) => r.standardId === stdId).sort((a, b) => a.order - b.order);
  };
  U.stdRuleVersion = function (std) { return std.ruleVersion || 1; };
  U.ruleSnapshot = function (stdId, ruleVersion) {
    const std = U.std(stdId);
    if (!std) return null;
    if (ruleVersion === undefined || ruleVersion === null || ruleVersion === U.stdRuleVersion(std)) return U.rulesOf(stdId);
    const snap = (std.ruleSnapshots || []).find((s) => s.ruleVersion === ruleVersion);
    return snap ? snap.rules : null;
  };
  /* 规则版本固定：保存前先把当前版本固化为快照，引用按其锁定的规则版本解析 */
  U.ensureRuleSnapshots = function () {
    S().standards.forEach(function (std) {
      const rv = U.stdRuleVersion(std);
      std.ruleSnapshots = std.ruleSnapshots || [];
      if (!std.ruleSnapshots.find((s) => s.ruleVersion === rv)) {
        std.ruleSnapshots.push({ ruleVersion: rv, savedAt: U.now(), rules: U.clone(U.rulesOf(std.id)) });
      }
    });
  };
  U.saveRuleSnapshot = function (stdId) {
    const std = U.std(stdId); if (!std) return;
    U.ensureRuleSnapshots();
    const next = U.stdRuleVersion(std) + 1;
    std.ruleVersion = next;
    std.ruleSnapshots.push({ ruleVersion: next, savedAt: U.now(), rules: U.clone(U.rulesOf(stdId)) });
    std.updatedAt = U.now();
    return next;
  };
  U.reorderRules = function (stdId, orderedIds) {
    const rules = U.rulesOf(stdId);
    if (orderedIds.length !== rules.length) return { ok: false, reason: '规则数量不一致，未保存' };
    orderedIds.forEach((id, i) => { const r = U.rule(id); if (r) { r.order = i + 1; r.updatedAt = U.now(); } });
    const rv = U.saveRuleSnapshot(stdId);
    const overlaps = U.detectOverlaps(U.rulesOf(stdId));
    U.audit('rule_reorder', 'standard', stdId, 'ruleVersion ' + rv, { order: orderedIds, overlaps: overlaps.length, note: '自上而下即优先级，首条命中即停止' });
    U.persist();
    return { ok: true, ruleVersion: rv, overlaps: overlaps };
  };
  U.upsertRule = function (p) {
    const std = U.std(p.standardId);
    if (!std) return { ok: false, reason: '标准能力不存在' };
    let r = p.id ? U.rule(p.id) : null;
    if (!r) {
      r = { id: U.uid('r'), standardId: p.standardId, order: U.rulesOf(p.standardId).length + 1, name: p.name, conditions: p.conditions || [], targetCapabilityId: p.targetCapabilityId, targetVersion: p.targetVersion || null, targetInstanceId: p.targetInstanceId || null, fallback: p.fallback || { enabled: false, capabilityId: null, version: null, note: '' }, ruleVersion: 1, updatedAt: U.now(), note: p.note || '' };
      S().rules.push(r);
    } else {
      ['name', 'conditions', 'targetCapabilityId', 'targetVersion', 'targetInstanceId', 'fallback', 'note'].forEach((k) => { if (p[k] !== undefined) r[k] = p[k]; });
      r.updatedAt = U.now();
    }
    const rv = U.saveRuleSnapshot(p.standardId);
    r.ruleVersion = rv;
    U.audit('rule_upsert', 'rule', r.id, 'ruleVersion ' + rv, { name: r.name, target: r.targetCapabilityId, fallbackEnabled: !!(r.fallback && r.fallback.enabled) });
    U.persist();
    return { ok: true, rule: r, ruleVersion: rv };
  };
  U.deleteRule = function (ruleId) {
    const r = U.rule(ruleId);
    if (!r) return { ok: false, reason: '规则不存在' };
    const used = S().references.filter((x) => x.binding === 'abstract' && x.standardId === r.standardId && x.usageStatus === 'active');
    if (used.length) return { ok: false, reason: '仍有 ' + used.length + ' 条抽象绑定引用该标准能力的路由，删除规则会使其无匹配；请先改引用或停用引用' };
    S().rules.splice(S().rules.indexOf(r), 1);
    U.rulesOf(r.standardId).forEach((x, i) => { x.order = i + 1; });
    const rv = U.saveRuleSnapshot(r.standardId);
    U.audit('rule_delete', 'rule', r.id, 'ruleVersion ' + rv, { name: r.name });
    U.persist();
    return { ok: true, ruleVersion: rv };
  };
  U.ruleFields = function (stdId) {
    const fields = {};
    U.rulesOf(stdId).forEach((r) => (r.conditions || []).forEach((c) => { fields[c.field] = fields[c.field] || { field: c.field, values: [] }; if (fields[c.field].values.indexOf(String(c.value)) < 0 && c.op !== 'neq') fields[c.field].values.push(String(c.value)); }));
    return Object.keys(fields).map((k) => fields[k]);
  };
  U.evalCondition = function (c, params) {
    const raw = params ? params[c.field] : undefined;
    const actual = (raw === undefined || raw === null) ? '' : String(raw);
    let ok = false;
    if (actual === '') ok = false;
    else if (c.op === 'eq') ok = actual === String(c.value);
    else if (c.op === 'neq') ok = actual !== String(c.value);
    else if (c.op === 'in') ok = (Array.isArray(c.value) ? c.value : String(c.value).split(',')).map(String).indexOf(actual) >= 0;
    return { field: c.field, op: c.op, value: c.value, actual: actual === '' ? '（未提供）' : actual, ok: ok };
  };
  U.evalRule = function (rule, params) {
    const detail = (rule.conditions || []).map((c) => U.evalCondition(c, params));
    const hit = detail.every((d) => d.ok);
    return { hit: hit, detail: detail };
  };
  function condConflict(a, b) {
    if (a.field !== b.field) return false;
    const av = String(a.value), bv = String(b.value);
    if (a.op === 'eq' && b.op === 'eq' && av !== bv) return true;
    if (a.op === 'eq' && b.op === 'neq' && av === bv) return true;
    if (b.op === 'eq' && a.op === 'neq' && av === bv) return true;
    if (a.op === 'in' && b.op === 'eq' && (Array.isArray(a.value) ? a.value.map(String) : String(a.value).split(',')).indexOf(bv) < 0) return true;
    if (b.op === 'in' && a.op === 'eq' && (Array.isArray(b.value) ? b.value.map(String) : String(b.value).split(',')).indexOf(av) < 0) return true;
    return false;
  }
  U.detectOverlaps = function (rules) {
    const out = [];
    for (let i = 0; i < rules.length; i++) {
      for (let j = i + 1; j < rules.length; j++) {
        const A = rules[i], B = rules[j];
        const ca = A.conditions || [], cb = B.conditions || [];
        let conflict = false;
        for (let x = 0; x < ca.length && !conflict; x++) for (let y = 0; y < cb.length && !conflict; y++) if (condConflict(ca[x], cb[y])) conflict = true;
        if (!conflict) out.push({ a: A.id, b: B.id, aName: A.name, bName: B.name, note: (ca.length === 0 || cb.length === 0) ? '存在无条件的规则，匹配范围重叠' : '两组条件可同时满足，存在重叠' });
      }
    }
    return out;
  };
  U.targetOf = function (rule, cap) {
    if (!cap) return { dep: null, reason: '目标具体能力不存在' };
    const deps = cap.deployments || [];
    if (rule.targetInstanceId) {
      const d = deps.find((x) => x.instanceId === rule.targetInstanceId);
      return d ? { dep: d, reason: null } : { dep: null, reason: '规则指定的实例未在该能力上绑定' };
    }
    if (deps.length === 1) return { dep: deps[0], reason: null };
    if (!deps.length) return { dep: null, reason: '目标能力没有实例绑定' };
    return { dep: null, reason: '目标能力有 ' + deps.length + ' 个实例，规则须显式指定实例（不得由系统猜测）' };
  };
  U.checkFallback = function (rule, primaryCap, primaryResult, ctx) {
    const fb = rule.fallback || {};
    if (!fb.enabled) return { allowed: false, code: 'FALLBACK_DISABLED', reason: '备用路径默认关闭，未启用' };
    if (ctx.effect !== 'read') return { allowed: false, code: 'WRITE_NO_AUTO_SWITCH', reason: '写入能力（含幂等写入）默认禁止自动切换' };
    if (ctx.resultUnknown) return { allowed: false, code: 'RESULT_UNKNOWN_VERIFY_FIRST', reason: '请求已发出但结果未知：优先核实原执行结果，禁止直接重试或切换' };
    if (primaryResult.ok) return { allowed: false, code: 'PRIMARY_OK', reason: '主目标可用，无需降级' };
    /* v1.1：仅「明确可降级的主目标不可用」才允许走兼容备用。
       缺证据（未发布/未准入/已停用/基线已弃用）、引用错误（版本不存在、未确定实例）、
       已替代（本身不构成失效依据）、结果未知一律不降级。 */
    const DOWNGRADEABLE = ['TARGET_UNAVAILABLE', 'INSTANCE_DISABLED'];
    if (DOWNGRADEABLE.indexOf(primaryResult.code) < 0) {
      return { allowed: false, code: 'PRIMARY_NOT_DOWNGRADEABLE', reason: '主目标不满足「明确可降级」条件（' + primaryResult.code + '）：缺证据、引用错误、已替代或结果未知均不降级：' + primaryResult.reason };
    }
    const fbCap = U.cap(fb.capabilityId);
    if (!fbCap) return { allowed: false, code: 'FALLBACK_TARGET_MISSING', reason: '备用目标不存在' };
    const std = U.std(ctx.standardId);
    if (std && fbCap.standardId !== std.id) return { allowed: false, code: 'FALLBACK_CONTRACT_MISMATCH', reason: '备用实现未挂接同一标准能力，契约不兼容' };
    if (fbCap.effect !== 'read') return { allowed: false, code: 'FALLBACK_EFFECT', reason: '备用实现不是只读能力' };
    const fbVer = U.ver(fbCap, fb.version || fbCap.currentVersion);
    if (!fbVer) return { allowed: false, code: 'FALLBACK_VERSION_MISSING', reason: '备用版本不存在' };
    if (std && fbCap.contractVersion && std.contractVersion && fbCap.contractVersion !== std.contractVersion) {
      return { allowed: false, code: 'FALLBACK_CONTRACT_VERSION', reason: '契约版本不兼容：' + fbCap.contractVersion + ' ≠ ' + std.contractVersion };
    }
    if (primaryCap && fbCap.dataScope !== primaryCap.dataScope) return { allowed: false, code: 'FALLBACK_SCOPE_MISMATCH', reason: '数据范围不一致：' + fbCap.dataScope + ' ≠ ' + primaryCap.dataScope };
    if (primaryCap && fbCap.caliber !== primaryCap.caliber) return { allowed: false, code: 'FALLBACK_CALIBER_MISMATCH', reason: '业务口径不一致：' + fbCap.caliber + ' ≠ ' + primaryCap.caliber };
    const t = U.targetOf({ targetInstanceId: fb.instanceId || null }, fbCap);
    if (!t.dep) return { allowed: false, code: 'FALLBACK_NO_INSTANCE', reason: t.reason };
    const call = U.capabilityCallable(fbCap, fbVer.version, t.dep, {});
    if (!call.ok) return { allowed: false, code: 'FALLBACK_' + call.code, reason: '备用目标不可调用：' + call.reason };
    return { allowed: true, code: 'OK', reason: '允许降级：已启用、契约兼容、数据范围与业务口径一致', capability: fbCap, version: fbVer.version, dep: t.dep };
  };
  /* 首条命中；无匹配明确报错；不把下一条规则当备用 */
  U.resolveRoute = function (stdId, params, opts) {
    opts = opts || {};
    const std = U.std(stdId);
    if (!std) return { error: { code: 'STANDARD_NOT_FOUND', message: '标准能力不存在' } };
    const rules = opts.ruleVersion ? U.ruleSnapshot(stdId, opts.ruleVersion) : U.rulesOf(stdId);
    if (!rules) {
      return { error: { code: 'RULE_VERSION_SNAPSHOT_MISSING', message: '引用锁定的规则版本 ' + opts.ruleVersion + ' 快照缺失：不以当前规则代替，需人工核对后处理' }, evaluated: [], overlaps: [], standard: std };
    }
    const evaluated = [];
    let matched = null;
    for (let i = 0; i < rules.length; i++) {
      const r = U.evalRule(rules[i], params);
      evaluated.push({ rule: rules[i], hit: r.hit, detail: r.detail, order: i + 1 });
      if (r.hit && !matched) matched = rules[i];
    }
    const overlaps = U.detectOverlaps(rules);
    if (!matched) {
      return { error: { code: 'NO_ROUTE_MATCH', message: '未命中任何路由规则：明确报错，不得用备用路径或下一条规则兜底' }, evaluated: evaluated, overlaps: overlaps, standard: std };
    }
    const cap = U.cap(matched.targetCapabilityId);
    const t = U.targetOf(matched, cap);
    const primary = U.capabilityCallable(cap, matched.targetVersion, t.dep, {});
    const ctx = { standardId: stdId, effect: cap ? cap.effect : 'unknown', resultUnknown: !!opts.resultUnknown };
    const fb = U.checkFallback(matched, cap, primary, ctx);
    return {
      standard: std, matched: matched, evaluated: evaluated, overlaps: overlaps,
      target: { capability: cap, version: matched.targetVersion, dep: t.dep, depReason: t.reason },
      primary: primary, fallback: fb, params: params || {}
    };
  };

  /* ================= 版本与引用 ================= */
  U.versionStateOf = function (cap, v) { const x = U.ver(cap, v); return x ? x.state : null; };
  U.canReference = function (cap, version, opts) {
    opts = opts || {};
    if (!cap) return { ok: false, reason: '能力不存在' };
    const v = U.ver(cap, version);
    if (!v) return { ok: false, reason: '版本不存在' };
    if (v.state === 'disabled') return { ok: false, reason: '已停用版本禁止新绑定与新调用' };
    if (v.state === 'draft' || v.state === 'pending_confirm') return { ok: false, reason: '草稿/待确认不可绑定' };
    if (v.state === 'deprecated_baseline') return { ok: false, reason: '基线已弃用：禁止新增引用（保留基线原义，不改名为已替代）' };
    if (v.state === 'superseded' && !opts.explicitSuperseded) return { ok: false, reason: '已替代版本须显式选择' };
    if (cap.admission.status !== 'admitted') return { ok: false, reason: '准入未通过，不可绑定' };
    return { ok: true };
  };
  U.addReference = function (p) {
    const cap = U.cap(p.capabilityId);
    const chk = U.canReference(cap, p.version, { explicitSuperseded: !!p.explicitSuperseded });
    if (!chk.ok) return { ok: false, reason: chk.reason };
    const inst = U.inst(p.instanceId);
    if (!inst) return { ok: false, reason: '实例不存在' };
    let authId = p.authConfigId;
    if (!authId) { const def = (inst.authConfigs || []).find((a) => a.isDefault); authId = def ? def.id : null; }
    if (!authId || !U.auth(inst, authId)) return { ok: false, reason: '认证配置不存在，绑定时须解析并保存实际标识' };
    const t = U.now();
    const ref = {
      id: U.uid('ref'), consumerModule: p.consumerModule, consumerId: p.consumerModule, assetType: p.assetType, assetId: p.assetId, assetVersion: p.assetVersion || 'v1',
      nodeId: p.nodeId || '', binding: p.binding || 'direct', standardId: p.standardId || null, capabilityId: cap.id, version: p.version,
      instanceId: inst.id, authConfigId: authId, ruleVersion: p.ruleVersion || null, usageStatus: 'active', source: 'simulated', createdAt: t, updatedAt: t, draft: null
    };
    S().references.push(ref);
    U.audit('reference_create', 'reference', ref.id, ref.version, { capability: cap.id, version: ref.version, binding: ref.binding, consumer: ref.assetId, simulated: true });
    U.persist();
    return { ok: true, ref: ref };
  };
  U.impactOf = function (capId, version) {
    const direct = S().references.filter((r) => r.capabilityId === capId && r.version === version && r.usageStatus === 'active');
    const rules = S().rules.filter((r) => r.targetCapabilityId === capId);
    const indirect = [];
    rules.forEach(function (r) {
      S().references.filter((x) => x.binding === 'abstract' && x.standardId === r.standardId && x.usageStatus === 'active').forEach(function (x) {
        if (!indirect.find((y) => y.id === x.id)) indirect.push(Object.assign({ viaRule: r.name, viaRuleId: r.id }, x));
      });
    });
    return { direct: direct, indirect: indirect, unverified: '未登记或同步失败的消费方不在影响清单内（沿用基线口径），本原型不宣称全网覆盖' };
  };
  U.diffVersions = function (capId, va, vb) {
    const cap = U.cap(capId);
    const A = U.ver(cap, va), B = U.ver(cap, vb);
    if (!A || !B) return { ok: false, reason: '版本不存在' };
    const fields = ['contractDigest', 'note'];
    const changed = fields.filter((f) => U.canon(A[f]) !== U.canon(B[f]));
    const schemaChanged = U.canon(A.inputSchema) !== U.canon(B.inputSchema) || U.canon(A.outputSchema) !== U.canon(B.outputSchema);
    return { ok: true, from: va, to: vb, changedFields: changed, schemaChanged: schemaChanged, lowRisk: !schemaChanged && A.contractDigest === B.contractDigest, note: '兼容性结论只用于建议，不自动升级' };
  };
  U.submitVersion = function (capId, version) {
    const cap = U.cap(capId); const v = U.ver(cap, version);
    if (!v) return { ok: false, reason: '版本不存在' };
    if (v.state !== 'draft') return { ok: false, reason: '仅草稿可提交待确认，当前为 ' + U.label('versionStates', v.state) };
    v.state = 'pending_confirm';
    cap.updatedAt = U.now();
    U.audit('version_submit', 'capability', cap.id, version, {});
    U.persist();
    return { ok: true };
  };
  /* ================= 发布闸门（v1.1） =================
   * 按必需项、证据有效期、版本、适用实例与测试范围核验；
   * 缺失、过期、待核实、必需调用取消或跳过都不能通过正式准入；
   * 未覆盖实例不得标为已证实可用；补测出现更新的不合格记录时不得回退旧证据。
   * 本函数只读，不产生任何变更。 */
  U.verifyEvidenceRecord = function (rec, cap, version) {
    const applicable = (cap.deployments || []).map((d) => d.instanceId);
    const covered = {};
    const unmet = [];
    const na = [];
    if (rec.items && rec.items.length) {
      const byInst = {};
      rec.items.forEach(function (i) { (byInst[i.instanceId] = byInst[i.instanceId] || []).push(i); });
      Object.keys(byInst).forEach(function (instId) {
        covered[instId] = true;
        const list = byInst[instId];
        U.REQUIRED_CHECKS.forEach(function (chk) {
          const it = list.find((x) => x.check === chk);
          const name = U.instName(instId) + ' · ' + U.label('checks', chk);
          if (!it) { unmet.push(name + '：缺失（本轮未执行该必需项）'); return; }
          if (it.notApplicable || it.na) { na.push(name + '：' + (it.naReason || it.reason || '不适用')); return; }
          if (it.status !== 'passed') unmet.push(name + '：' + (it.reason || it.status));
        });
      });
    } else if (rec.conclusion && rec.conclusion.perInstance && rec.conclusion.perInstance.length) {
      rec.conclusion.perInstance.forEach(function (p) {
        if (p.covered === false) return;
        covered[p.instanceId] = true;
        if (p.availability !== 'all') unmet.push((p.instanceName || U.instName(p.instanceId)) + '：' + (p.availability || '未证实可用'));
        if (p.requiredTotal !== undefined && p.requiredPassed !== undefined && p.requiredPassed < p.requiredTotal) {
          unmet.push((p.instanceName || U.instName(p.instanceId)) + '：必需项 ' + p.requiredPassed + '/' + p.requiredTotal + ' 未全部通过');
        }
      });
    } else {
      return { ok: false, code: 'EVIDENCE_SCOPE_MISSING', reason: '证据缺少测试范围（分项或实例覆盖）：不得据此判定可用' };
    }
    if (unmet.length) return { ok: false, code: 'EVIDENCE_REQUIRED_UNMET', reason: '必需项未通过或缺失：' + unmet.join('；'), unmet: unmet };
    const uncovered = applicable.filter((id) => !covered[id]);
    if (uncovered.length) {
      return { ok: false, code: 'EVIDENCE_COVERAGE_INCOMPLETE', reason: '证据未覆盖全部适用实例（未覆盖：' + uncovered.map((id) => U.instName(id)).join('、') + '）：不得将未覆盖实例标为已证实可用', uncovered: uncovered };
    }
    return { ok: true, covered: Object.keys(covered), notApplicable: na };
  };
  U.admissionGate = function (capId, version) {
    const cap = U.cap(capId); const v = U.ver(cap, version);
    if (!cap || !v) return { ok: false, code: 'VERSION_NOT_FOUND', reason: '版本不存在' };
    const recs = (S().tests || []).filter((t) => t.capabilityId === capId && t.version === version);
    if (!recs.length) return { ok: false, code: 'EVIDENCE_MISSING', reason: '缺少该版本的测试记录：测试结束不能自动发布，须先完成测试并复核证据' };
    const key = (t) => new Date(t.endedAt || t.startedAt || 0).getTime();
    const sorted = recs.slice().sort((a, b) => key(a) - key(b));
    const newest = sorted[sorted.length - 1];
    if (newest.status !== 'done') {
      return { ok: false, code: 'EVIDENCE_NOT_DONE', reason: '最新一次测试记录未完成（' + (newest.status || '未知') + '）：不得回退旧证据冒充通过' };
    }
    const c = newest.conclusion;
    if (!c) return { ok: false, code: 'EVIDENCE_NO_CONCLUSION', reason: '最新测试记录没有结论：不得回退旧证据' };
    if (c.admission !== 'suggest_admit') {
      const label = ({ suggest_admit: '建议准入', not_suggest: '不建议准入', pending_verify: '待核实' })[c.admission] || c.admission;
      return { ok: false, code: 'ADMISSION_' + String(c.admission).toUpperCase(), reason: '最新测试结论为「' + label + '」：' + (c.basis || '') };
    }
    if (!c.validUntil || new Date(c.validUntil).getTime() <= Date.now()) {
      return { ok: false, code: 'EVIDENCE_EXPIRED', reason: '证据已过期（有效至 ' + (c.validUntil || '—') + '）：须重新复验' };
    }
    const grade = U.evidenceGradeOf(newest);
    if (grade.grade === 'drill' || grade.grade === 'unknown') {
      return { ok: false, code: 'EVIDENCE_NOT_FORMAL', reason: '该证据为' + grade.label + '：模拟/沙箱演练不得作为生产复验证据' };
    }
    if (grade.grade === 'isolated_fixture') {
      if (!newest.evidenceLabel || !String(newest.evidenceLabel).trim()) {
        return { ok: false, code: 'EVIDENCE_UNLABELED', reason: '隔离复验夹具须显式标注来源与范围' };
      }
      if (newest.fixtureAck !== true) {
        return { ok: false, code: 'EVIDENCE_NOT_ACK', reason: '隔离复验夹具须由操作者显式确认「原型内夹具、非生产复验」后方可作为发布证据' };
      }
    }
    const ver = U.verifyEvidenceRecord(newest, cap, version);
    if (!ver.ok) return ver;
    return {
      ok: true, record: newest,
      evidence: {
        testId: newest.id, validUntil: c.validUntil, mode: newest.mode, grade: grade.grade,
        label: newest.evidenceLabel || grade.label, covered: ver.covered,
        callReverifyRequired: !!c.callReverifyRequired, notApplicable: ver.notApplicable || []
      }
    };
  };
  U.publishVersion = function (capId, version, opts) {
    opts = opts || {};
    const cap = U.cap(capId); const v = U.ver(cap, version);
    if (!cap || !v) return { ok: false, reason: '版本不存在' };
    if (v.state !== 'pending_confirm') return { ok: false, reason: '仅待确认版本可发布，当前为 ' + U.label('versionStates', v.state) };
    /* 1) 证据闸门：先完成全部校验，失败时不产生任何变更（版本、当前指针、引用、证据均不变） */
    const gate = U.admissionGate(capId, version);
    if (!gate.ok) return { ok: false, reason: gate.reason, code: gate.code, gate: gate };
    /* 2) 替代关系校验：同样先校验后提交 */
    let old = null;
    if (opts.supersedes) {
      old = U.ver(cap, opts.supersedes);
      if (!old) return { ok: false, reason: '替代关系指向的版本不存在：' + opts.supersedes, code: 'SUPERSEDE_TARGET_NOT_FOUND' };
      if (old.version === version) return { ok: false, reason: '不能替代自身：' + version, code: 'SUPERSEDE_SELF' };
      if (old.state !== 'published') return { ok: false, reason: '只能替代已发布版本，当前为 ' + U.label('versionStates', old.state), code: 'SUPERSEDE_TARGET_STATE' };
    }
    if (cap.origin === 'external' && cap.admission.status !== 'admitted') return { ok: false, reason: '外部能力须先完成人工确认（实例归属、映射、降级策略、是否允许流程引用）', code: 'EXTERNAL_NOT_CONFIRMED' };
    /* 3) 全部校验通过后再提交变更 */
    const t = U.now();
    v.state = 'published';
    v.publishedAt = t;
    v.evidence = gate.evidence;
    if (old) { old.state = 'superseded'; old.supersededBy = version; v.supersedes = old.version; }
    if (cap.origin === 'internal' && cap.admission.status !== 'admitted' && cap.admission.status !== 'rejected') {
      cap.admission = { status: 'admitted', basis: (cap.admission.basis || []).concat(['内部正式发布且满足准入（来源校验；证据 ' + gate.evidence.testId + ' · ' + gate.evidence.label + '）']), decidedAt: t, decidedBy: '来源校验（原型）', autoAdmit: true };
    }
    cap.currentVersion = version;
    cap.updatedAt = t;
    U.audit('version_publish', 'capability', cap.id, version, { supersedes: opts.supersedes || null, testId: gate.evidence.testId, evidenceGrade: gate.evidence.grade, evidenceLabel: gate.evidence.label, callReverifyRequired: gate.evidence.callReverifyRequired });
    U.persist();
    return { ok: true, evidence: gate.evidence };
  };
  U.markBaselineDeprecated = function (capId, version, note) {
    const cap = U.cap(capId); const v = U.ver(cap, version);
    if (!v) return { ok: false, reason: '版本不存在' };
    if (v.state !== 'published' && v.state !== 'superseded') return { ok: false, reason: '仅已发布/已替代版本可标记为基线已弃用' };
    v.state = 'deprecated_baseline';
    v.deprecatedNote = note || '基线 deprecated 原义：禁止新选用、新增引用与调用（保留原义，不改名为已替代）';
    cap.updatedAt = U.now();
    U.audit('version_mark_baseline_deprecated', 'capability', cap.id, version, { note: v.deprecatedNote });
    U.persist();
    return { ok: true };
  };
  U.disableVersion = function (capId, version, note) {
    const cap = U.cap(capId); const v = U.ver(cap, version);
    if (!v) return { ok: false, reason: '版本不存在' };
    if (v.state === 'disabled') return { ok: false, reason: '已是停用状态' };
    v.state = 'disabled';
    v.disabledAt = U.now();
    v.disabledNote = note || '';
    cap.updatedAt = U.now();
    U.audit('version_disable', 'capability', cap.id, version, { note: note || null });
    U.persist();
    return { ok: true };
  };
  U.createVersionDraft = function (capId, note, schemas) {
    const cap = U.cap(capId);
    if (!cap) return { ok: false, reason: '能力不存在' };
    const nums = (cap.versions || []).map((v) => parseInt(String(v.version).replace(/\D/g, ''), 10) || 0);
    const next = 'v' + (Math.max.apply(null, nums.concat([0])) + 1);
    const t = U.now();
    const v = { version: next, state: 'draft', supersedes: null, supersededBy: null, createdAt: t, publishedAt: null, disabledAt: null, contractDigest: 'digest-' + U.hash(cap.id + next + t).slice(0, 12), inputSchema: (schemas && schemas.inputSchema) || null, outputSchema: (schemas && schemas.outputSchema) || null, note: note || '新建草稿', evidence: null };
    cap.versions.push(v);
    cap.updatedAt = t;
    U.audit('version_draft_create', 'capability', cap.id, next, { note: v.note });
    U.persist();
    return { ok: true, version: v };
  };
  U.createUpgradeDrafts = function (p) {
    const cap = U.cap(p.capabilityId);
    if (!cap) return { ok: false, reason: '能力不存在' };
    const to = U.ver(cap, p.toVersion);
    if (!to) return { ok: false, reason: '目标版本不存在' };
    if (to.state === 'disabled' || to.state === 'draft' || to.state === 'pending_confirm') return { ok: false, reason: '目标版本不可用于升级（' + U.label('versionStates', to.state) + '）' };
    const created = [];
    (p.refIds || []).forEach(function (id) {
      const r = U.ref(id);
      if (!r) return;
      if (r.draft) return;
      r.draft = { id: U.uid('up'), fromVersion: r.version, toVersion: p.toVersion, state: 'draft', createdAt: U.now(), verifiedAt: null, verifyNote: null, publishedAt: null, rollback: !!p.rollback };
      r.updatedAt = U.now();
      created.push(r);
      U.audit('upgrade_draft_create', 'reference', r.id, r.version, { to: p.toVersion, rollback: !!p.rollback, note: '仅为引用方生成修改草稿，中心不直接改写流程/任务/策略' });
    });
    U.persist();
    return { ok: true, created: created };
  };
  U.verifyUpgradeDraft = function (refId, pass, note) {
    const r = U.ref(refId);
    if (!r || !r.draft) return { ok: false, reason: '没有待复验的升级草稿' };
    r.draft.state = pass ? 'verified' : 'failed';
    r.draft.verifiedAt = U.now();
    r.draft.verifyNote = note || (pass ? '复验通过（模拟）' : '复验失败（模拟）：继续使用原版本');
    r.updatedAt = U.now();
    U.audit('upgrade_draft_verify', 'reference', r.id, r.version, { to: r.draft.toVersion, pass: !!pass, note: r.draft.verifyNote });
    U.persist();
    return { ok: true };
  };
  U.publishUpgradeDraft = function (refId) {
    const r = U.ref(refId);
    if (!r || !r.draft) return { ok: false, reason: '没有升级草稿' };
    if (r.draft.state !== 'verified') return { ok: false, reason: '草稿须先复验通过才能人工发布' };
    const cap = U.cap(r.capabilityId);
    const chk = U.canReference(cap, r.draft.toVersion, { explicitSuperseded: true });
    if (!chk.ok) return { ok: false, reason: '目标版本当前不可绑定：' + chk.reason };
    const from = r.version;
    r.version = r.draft.toVersion;
    r.draft = null;
    r.updatedAt = U.now();
    U.audit('upgrade_draft_publish', 'reference', r.id, r.version, { from: from, note: '人工发布后生效；历史执行记录保持原版本' });
    U.persist();
    return { ok: true };
  };
  U.cancelUpgradeDraft = function (refId) {
    const r = U.ref(refId);
    if (!r || !r.draft) return { ok: false, reason: '没有可取消的草稿' };
    const to = r.draft.toVersion;
    r.draft = null;
    r.updatedAt = U.now();
    U.audit('upgrade_draft_cancel', 'reference', r.id, r.version, { cancelledTo: to, note: '取消不变更' });
    U.persist();
    return { ok: true };
  };

  /* ================= 提供方与实例 ================= */
  U.addProvider = function (p) {
    const t = U.now();
    const prov = { id: U.uid('p'), name: p.name, type: p.type || '内部系统', systemName: p.systemName || '', maintainer: p.maintainer || '', connection: p.connection || '', status: 'active', revision: 1, createdAt: t, updatedAt: t };
    S().providers.push(prov);
    U.audit('provider_create', 'provider', prov.id, null, { name: prov.name });
    U.persist();
    return prov;
  };
  U.updateProvider = function (id, p) {
    const prov = U.prov(id); if (!prov) return { ok: false, reason: '提供方不存在' };
    ['name', 'type', 'systemName', 'maintainer', 'connection'].forEach((k) => { if (p[k] !== undefined) prov[k] = p[k]; });
    prov.revision = (prov.revision || 1) + 1; prov.updatedAt = U.now();
    U.audit('provider_update', 'provider', prov.id, null, { name: prov.name });
    U.persist();
    return { ok: true };
  };
  U.addInstance = function (p) {
    const t = U.now();
    const inst = {
      id: U.uid('i'), providerId: p.providerId, name: p.name, env: p.env || 'production', endpoint: p.endpoint || '',
      health: 'normal', manualDisabled: false, manualDisabledReason: null, manualDisabledAt: null,
      circuit: { state: 'closed', failCount: 0, threshold: 3, probeIntervalSec: 300, lastProbeAt: t, openedAt: null, reason: null },
      authConfigs: [], advanced: { probeIntervalSec: 300, failThreshold: 3, autoRecover: true, simulatedLatencyMs: 600, simulatedWriteOutcome: 'success' },
      healthCheck: { lastAt: null, result: null, reason: null }, createdAt: t, updatedAt: t
    };
    S().instances.push(inst);
    U.audit('instance_create', 'instance', inst.id, null, { name: inst.name, env: inst.env });
    U.persist();
    return inst;
  };
  U.updateInstance = function (id, p) {
    const inst = U.inst(id); if (!inst) return { ok: false, reason: '实例不存在' };
    ['name', 'env', 'endpoint'].forEach((k) => { if (p[k] !== undefined) inst[k] = p[k]; });
    if (p.advanced) Object.assign(inst.advanced, p.advanced);
    if (p.advanced && p.advanced.failThreshold) inst.circuit.threshold = Number(p.advanced.failThreshold);
    if (p.advanced && p.advanced.probeIntervalSec) inst.circuit.probeIntervalSec = Number(p.advanced.probeIntervalSec);
    inst.updatedAt = U.now();
    U.audit('instance_update', 'instance', inst.id, null, { name: inst.name, env: inst.env });
    U.persist();
    return { ok: true };
  };
  U.addAuthConfig = function (instanceId, p) {
    const inst = U.inst(instanceId); if (!inst) return { ok: false, reason: '实例不存在' };
    const t = U.now();
    const auth = { id: U.uid('a'), name: p.name, kind: p.kind || 'api_key', accountRef: p.accountRef || '', credentialRef: p.credentialRef || ('cred-ref://' + instanceId + '/' + U.uid('c')), status: 'valid', isDefault: !!p.isDefault, lastVerifiedAt: t, invalidReason: null, rotation: { state: 'none' } };
    if (auth.isDefault) (inst.authConfigs || []).forEach((a) => { a.isDefault = false; });
    inst.authConfigs.push(auth);
    inst.updatedAt = t;
    U.audit('auth_config_create', 'instance', inst.id, null, { authId: auth.id, name: auth.name, isDefault: auth.isDefault, note: '不记录凭证明文，仅保存引用' });
    U.persist();
    return { ok: true, auth: auth };
  };
  U.setDefaultAuth = function (instanceId, authId) {
    const inst = U.inst(instanceId); if (!inst) return { ok: false, reason: '实例不存在' };
    if (!U.auth(inst, authId)) return { ok: false, reason: '认证配置不存在' };
    (inst.authConfigs || []).forEach((a) => { a.isDefault = a.id === authId; });
    inst.updatedAt = U.now();
    U.audit('auth_default_change', 'instance', inst.id, null, { authId: authId, note: '仅影响新建绑定；既有绑定及其在途调用不自动切换' });
    U.persist();
    return { ok: true };
  };
  U.authImpact = function (instanceId, authId) {
    const caps = [];
    S().capabilities.forEach(function (c) {
      (c.deployments || []).forEach(function (d) {
        if (d.instanceId === instanceId && d.authConfigId === authId) {
          const refs = S().references.filter((r) => r.capabilityId === c.id && r.instanceId === instanceId && r.authConfigId === authId && r.usageStatus === 'active');
          caps.push({ capabilityId: c.id, capabilityName: c.name, version: c.currentVersion, depId: d.id, refs: refs });
        }
      });
    });
    return { capabilities: caps, refCount: caps.reduce((n, c) => n + c.refs.length, 0) };
  };
  U.invalidateAuth = function (instanceId, authId, reason) {
    const inst = U.inst(instanceId); const auth = U.auth(inst, authId);
    if (!auth) return { ok: false, reason: '认证配置不存在' };
    auth.status = 'invalid';
    auth.invalidReason = reason || '认证失效（模拟）';
    inst.updatedAt = U.now();
    const imp = U.authImpact(instanceId, authId);
    U.audit('auth_invalidate', 'instance', inst.id, null, { authId: authId, reason: auth.invalidReason, affectedCapabilities: imp.capabilities.length, note: '失效只阻断依赖该配置的调用，同一实例其他配置不受影响' });
    U.persist();
    return { ok: true, impact: imp };
  };
  U.restoreAuth = function (instanceId, authId) {
    const inst = U.inst(instanceId); const auth = U.auth(inst, authId);
    if (!auth) return { ok: false, reason: '认证配置不存在' };
    auth.status = 'valid'; auth.invalidReason = null; auth.lastVerifiedAt = U.now();
    inst.updatedAt = U.now();
    U.audit('auth_restore', 'instance', inst.id, null, { authId: authId, note: '复验通过后恢复' });
    U.persist();
    return { ok: true };
  };
  U.startRotation = function (instanceId, authId) {
    const inst = U.inst(instanceId); const auth = U.auth(inst, authId);
    if (!auth) return { ok: false, reason: '认证配置不存在' };
    if (auth.rotation && auth.rotation.state === 'pending_verify') return { ok: false, reason: '已有待复验的轮换' };
    auth.rotation = { state: 'pending_verify', newCredentialRef: 'cred-ref://' + instanceId + '/' + U.uid('rot'), requestedAt: U.now(), verifiedAt: null, failReason: null };
    inst.updatedAt = U.now();
    U.audit('auth_rotation_start', 'instance', inst.id, null, { authId: authId, note: '同一技术账号轮换凭证：新凭证复验通过后切换，无须重新发布引用能力' });
    U.persist();
    return { ok: true };
  };
  U.finishRotation = function (instanceId, authId, pass, reason) {
    const inst = U.inst(instanceId); const auth = U.auth(inst, authId);
    if (!auth || !auth.rotation || auth.rotation.state !== 'pending_verify') return { ok: false, reason: '没有待复验的轮换' };
    if (pass) {
      auth.credentialRef = auth.rotation.newCredentialRef;
      auth.rotation = { state: 'verified', verifiedAt: U.now(), newCredentialRef: auth.credentialRef };
      auth.status = 'valid'; auth.invalidReason = null; auth.lastVerifiedAt = U.now();
      U.audit('auth_rotation_verified', 'instance', inst.id, null, { authId: authId, note: '新凭证复验通过并切换；旧凭证仅在仍有效且提供方允许时继续使用' });
    } else {
      auth.rotation = { state: 'failed', failReason: reason || '复验失败（模拟）', newCredentialRef: auth.rotation.newCredentialRef };
      U.audit('auth_rotation_failed', 'instance', inst.id, null, { authId: authId, reason: auth.rotation.failReason, note: '复验失败不启用新凭证，继续使用旧凭证' });
    }
    inst.updatedAt = U.now();
    U.persist();
    return { ok: true };
  };
  U.changeAccount = function (instanceId, authId, p) {
    const inst = U.inst(instanceId); const auth = U.auth(inst, authId);
    if (!auth) return { ok: false, reason: '认证配置不存在' };
    if (!p.confirmed) return { ok: false, reason: '更换技术账号须先列出受影响范围并人工确认' };
    if (!p.verified) return { ok: false, reason: '更换账号须复验通过后生效' };
    const imp = U.authImpact(instanceId, authId);
    auth.accountRef = p.accountRef;
    auth.credentialRef = p.credentialRef || ('cred-ref://' + instanceId + '/' + U.uid('acc'));
    auth.status = 'valid'; auth.invalidReason = null; auth.lastVerifiedAt = U.now();
    auth.rotation = { state: 'none' };
    inst.updatedAt = U.now();
    U.audit('auth_account_change', 'instance', inst.id, null, { authId: authId, accountRef: auth.accountRef, affectedCapabilities: imp.capabilities.length, affectedRefs: imp.refCount, note: '不得借同账号轮换绕过确认' });
    U.persist();
    return { ok: true, impact: imp };
  };
  U.checkHealth = function (instanceId, result, reason) {
    const inst = U.inst(instanceId); if (!inst) return { ok: false, reason: '实例不存在' };
    const t = U.now();
    inst.healthCheck = { lastAt: t, result: result, reason: reason || null };
    if (result === 'ok') {
      inst.health = 'normal';
      if (inst.circuit.state === 'open') {
        if (inst.manualDisabled) {
          U.audit('instance_probe_ok_but_manual_disabled', 'instance', inst.id, null, { note: '连接恢复但人工停用不得自动恢复' });
        } else if (inst.advanced.autoRecover === false) {
          U.audit('instance_probe_ok_no_auto_recover', 'instance', inst.id, null, { note: '高级配置关闭了自动恢复，需人工解除' });
        } else {
          inst.circuit.state = 'closed'; inst.circuit.failCount = 0; inst.circuit.reason = null; inst.circuit.openedAt = null;
          U.audit('instance_auto_recover', 'instance', inst.id, null, { note: '技术故障消除且检测通过后解除限制；恢复不补跑历史失败任务' });
        }
      }
    } else {
      inst.health = 'abnormal';
      inst.circuit.failCount = (inst.circuit.failCount || 0) + 1;
      if (inst.circuit.failCount >= (inst.circuit.threshold || 3) && inst.circuit.state !== 'open') {
        inst.circuit.state = 'open'; inst.circuit.openedAt = t; inst.circuit.reason = '连续 ' + inst.circuit.failCount + ' 次异常达到阈值 ' + inst.circuit.threshold;
        U.audit('instance_circuit_open', 'instance', inst.id, null, { reason: inst.circuit.reason });
      }
    }
    inst.circuit.lastProbeAt = t;
    inst.updatedAt = t;
    U.audit('instance_health_check', 'instance', inst.id, null, { result: result, reason: reason || null });
    U.persist();
    return { ok: true };
  };
  U.setManualDisabled = function (instanceId, disabled, reason) {
    const inst = U.inst(instanceId); if (!inst) return { ok: false, reason: '实例不存在' };
    inst.manualDisabled = !!disabled;
    inst.manualDisabledReason = disabled ? (reason || '人工停用') : null;
    inst.manualDisabledAt = disabled ? U.now() : null;
    inst.updatedAt = U.now();
    U.audit(disabled ? 'instance_manual_disable' : 'instance_manual_enable', 'instance', inst.id, null, { reason: reason || null, note: disabled ? '人工停用不得随故障恢复自动解除' : '人工恢复' });
    U.persist();
    return { ok: true };
  };

  /* ================= 测试任务 ================= */
  U.planTest = function (p) {
    const cap = U.cap(p.capabilityId);
    if (!cap) return { ok: false, reason: '能力不存在' };
    const v = U.ver(cap, p.version || cap.currentVersion);
    if (!v) return { ok: false, reason: '版本不存在' };
    const mode = p.mode || 'simulated';
    const depIds = p.depIds && p.depIds.length ? p.depIds : (cap.deployments || []).map((d) => d.id);
    if (!depIds.length) return { ok: false, reason: '该能力没有实例绑定，无法测试' };
    const checks = p.checks && p.checks.length ? p.checks : ['connectivity', 'auth', 'contract', 'call', 'routing'];
    const unpublished = v.state === 'draft' || v.state === 'pending_confirm';
    const items = [];
    depIds.forEach(function (depId) {
      const dep = U.dep(cap, depId);
      if (!dep) return;
      const inst = U.inst(dep.instanceId);
      checks.forEach(function (chk) {
        const isWrite = cap.effect !== 'read' && chk === 'call';
        const item = {
          id: U.uid('ti'), depId: dep.id, instanceId: dep.instanceId, authConfigId: dep.authConfigId, check: chk,
          status: 'pending', target: (inst ? inst.name : '（缺失实例）') + ' · ' + U.label('checks', chk),
          startedAt: null, endedAt: null, durationMs: null, reason: null, retryable: false, safe: true,
          operationId: null, receiptId: null, confirm: null, write: isWrite, irreversible: isWrite && !cap.reversible, mode: mode,
          /* v1.1：必需项与「明确不适用」分开处理；不适用项单独记录，不计入必需项判定 */
          required: true, notApplicable: false, naReason: null, na: false
        };
        if (chk === 'routing' && !cap.standardId) {
          item.notApplicable = true; item.naReason = '直接绑定能力无路由规则，本项不适用';
        }
        if (chk === 'call' && unpublished) {
          item.notApplicable = true; item.naReason = '版本未发布（草稿/待确认不可正式调用）：本轮仅核对连通、认证与契约，发布后须复验调用';
        }
        if (chk === 'call' && isWrite && !item.notApplicable) {
          if (mode === 'simulated') { item.simulated = true; item.note = '写入默认模拟，不派发真实动作'; }
          else if (mode === 'sandbox' || mode === 'isolated_reverify') {
            if (!inst || inst.env !== 'sandbox') { item.blocked = '生产实例默认禁止真实写入测试（' + (mode === 'sandbox' ? '沙箱实测' : '隔离复验') + '仅限标记为沙箱的实例）'; }
            else if (item.irreversible) { item.blocked = '不可逆操作禁止普通测试'; }
            else { item.confirm = { required: true, action: cap.name + ' · ' + (cap.interface && cap.interface.path ? cap.interface.method + ' ' + cap.interface.path : '写入'), qty: p.writeQty || 1, testData: p.testData || '（演练测试数据）', cleanup: p.cleanup || '按操作号回查并清理测试数据', decidedAt: null, decision: null }; }
          } else {
            item.blocked = '生产复验仅允许只读项；写入项不执行';
          }
        }
        items.push(item);
      });
    });
    const task = {
      id: U.uid('t'), capabilityId: cap.id, version: v.version, mode: mode, standardId: cap.standardId || null,
      ruleVersion: cap.standardId ? U.stdRuleVersion(U.std(cap.standardId)) : null,
      routeParams: p.routeParams || null, startedAt: U.now(), endedAt: null, status: 'running', cancelledAt: null,
      items: items, receipts: [], confirmations: [], conclusion: null, note: p.note || '',
      /* v1.1：证据等级与显式标注（隔离复验夹具必须标注并由操作者确认） */
      evidenceLabel: p.evidenceLabel || (mode === 'isolated_reverify' ? '隔离复验夹具（原型内，非生产复验）' : null),
      fixtureAck: !!p.fixtureAck
    };
    S().tests.push(task);
    U.audit('test_plan', 'test', task.id, v.version, { capabilityId: cap.id, mode: mode, items: items.length });
    U.persist();
    return { ok: true, task: task };
  };
  U.testProgress = function (task) {
    const ended = task.items.filter((i) => ['passed', 'failed', 'skipped', 'cancelled'].indexOf(i.status) >= 0);
    const by = { passed: 0, failed: 0, skipped: 0, cancelled: 0 };
    ended.forEach((i) => { by[i.status]++; });
    const waiting = task.items.filter((i) => i.status === 'waiting_confirm').length;
    const running = task.items.filter((i) => i.status === 'running').length;
    const unknown = task.items.filter((i) => i.status === 'unknown').length;
    const total = task.items.length;
    return { total: total, ended: ended.length, percent: total ? Math.round(ended.length / total * 100) : 0, by: by, waiting: waiting, running: running, unknown: unknown, pending: total - ended.length - waiting - running - unknown };
  };
  function itemResult(task, item) {
    const cap = U.cap(task.capabilityId);
    const dep = U.dep(cap, item.depId);
    const inst = U.inst(item.instanceId);
    const auth = inst ? U.auth(inst, item.authConfigId) : null;
    const ds = dep ? U.deploymentState(cap, dep) : { state: 'abnormal', reasons: ['部署不存在'] };
    const t = U.now();
    /* v1.1：明确不适用的项单独记录（不计入必需项判定，也不冒充通过） */
    if (item.notApplicable) { item.status = 'skipped'; item.na = true; item.reason = item.naReason; item.endedAt = t; item.durationMs = 0; return; }
    if (item.blocked) { item.status = 'skipped'; item.reason = item.blocked; item.blockedReason = item.blocked; item.endedAt = t; item.durationMs = 0; return; }
    if (item.check === 'connectivity') {
      if (inst && inst.health === 'normal' && !inst.manualDisabled && inst.circuit.state !== 'open') { item.status = 'passed'; item.reason = '连通正常（模拟探测）'; }
      else { item.status = 'failed'; item.reason = ds.reasons.join('；') || '实例不可用'; item.retryable = true; }
    } else if (item.check === 'auth') {
      if (!auth) { item.status = 'failed'; item.reason = '认证配置不存在'; item.retryable = false; }
      else if (auth.status !== 'valid') { item.status = 'failed'; item.reason = '认证失效：' + (auth.invalidReason || '未填写原因'); item.retryable = false; }
      else if (auth.rotation && auth.rotation.state === 'pending_verify') { item.status = 'failed'; item.reason = '新凭证待复验，暂不切换'; item.retryable = false; }
      else { item.status = 'passed'; item.reason = '认证有效（引用 ' + auth.credentialRef + '，不记录明文）'; }
    } else if (item.check === 'contract') {
      const std = cap.standardId ? U.std(cap.standardId) : null;
      if (!std) { item.status = 'passed'; item.reason = '独立能力：无标准契约可比对，按自身接口与映射核对'; }
      else {
        const req = (std.inputSchema && std.inputSchema.required) || [];
        const mapped = (cap.mapping.input || []).map((m) => m.from);
        const missing = req.filter((f) => mapped.indexOf(f) < 0);
        if (missing.length) { item.status = 'failed'; item.reason = '契约映射缺少必填输入：' + missing.join('、'); item.retryable = true; }
        else if (!cap.dataScope) { item.status = 'failed'; item.reason = '未填写数据范围，无法核对'; item.retryable = true; }
        else { item.status = 'passed'; item.reason = '输入输出映射覆盖契约必填项'; }
      }
    } else if (item.check === 'routing') {
      if (!cap.standardId) { item.status = 'skipped'; item.na = true; item.notApplicable = true; item.naReason = item.naReason || '直接绑定能力无路由规则，本项不适用'; item.reason = item.naReason; }
      else {
        const res = U.resolveRoute(cap.standardId, task.routeParams || {}, {});
        if (res.error) { item.status = 'failed'; item.reason = res.error.message; item.retryable = true; }
        else if (!res.primary.ok) { item.status = 'failed'; item.reason = '路由命中但目标不可调用：' + res.primary.reason; item.retryable = true; }
        else { item.status = 'passed'; item.reason = '本地路由预览命中：' + res.matched.name + ' → ' + U.capName(res.matched.targetCapabilityId) + '（仅计算路由，不发起业务调用）'; }
      }
    } else if (item.check === 'call') {
      if (item.confirm && item.confirm.required && !item.confirm.decision) { item.status = 'waiting_confirm'; item.reason = '等待人工确认后执行'; return; }
      if (auth && auth.status !== 'valid') {
        item.status = 'skipped';
        item.reason = '依赖的认证项失败，跳过：' + (auth.invalidReason || '认证失效');
        item.operationId = null;
        item.endedAt = t;
        item.durationMs = item.startedAt ? (new Date(t).getTime() - new Date(item.startedAt).getTime()) : 0;
        return;
      }
      const ver = U.ver(cap, task.version);
      if (ver && (ver.state === 'draft' || ver.state === 'pending_confirm')) {
        item.status = 'skipped';
        item.na = true; item.notApplicable = true;
        item.naReason = item.naReason || '版本未发布（草稿/待确认不可正式调用）：本轮仅核对连通、认证与契约，发布后须复验调用';
        item.reason = item.naReason;
        item.operationId = null;
        item.endedAt = t;
        item.durationMs = item.startedAt ? (new Date(t).getTime() - new Date(item.startedAt).getTime()) : 0;
        return;
      }
      const call = U.capabilityCallable(cap, task.version, dep, {});
      item.operationId = U.uid('op');
      if (!call.ok) { item.status = 'failed'; item.reason = call.reason; item.retryable = false; item.operationId = null; }
      else if (item.simulated) { item.status = 'passed'; item.reason = '模拟通过（不派发真实动作，不证明生产可调用）'; item.receiptId = 'sim-' + U.uid('r'); }
      else if (item.mode === 'isolated_reverify' && cap.effect === 'read') { item.status = 'passed'; item.reason = '隔离复验夹具通过（原型内夹具，非生产复验；仅用于正向发布流程演示）'; item.receiptId = 'iso-' + U.uid('r'); }
      else if (cap.effect === 'read') { item.status = 'passed'; item.reason = '只读探测通过（原型内模拟，未连接真实系统；不代表生产可调用）'; item.receiptId = 'sim-' + U.uid('r'); }
      else {
        const outcome = (inst && inst.advanced && inst.advanced.simulatedWriteOutcome) || 'success';
        if (outcome === 'timeout') { item.status = 'unknown'; item.reason = '已派发但结果未知：须先按原操作号核实，禁止直接重试或切换'; item.receiptId = null; }
        else if (outcome === 'fail') { item.status = 'failed'; item.reason = '沙箱写入失败（模拟）；可按操作号回查'; item.retryable = false; item.receiptId = 'rcpt-' + U.uid('r'); task.receipts.push({ operationId: item.operationId, receiptId: item.receiptId, result: 'failed' }); }
        else { item.status = 'passed'; item.reason = (item.mode === 'isolated_reverify' ? '隔离复验夹具写入完成并取得回执（隔离沙箱，非生产）' : '沙箱写入完成并取得回执（模拟沙箱，非生产）'); item.receiptId = 'rcpt-' + U.uid('r'); task.receipts.push({ operationId: item.operationId, receiptId: item.receiptId, result: 'success' }); }
      }
    }
    item.endedAt = t;
    item.durationMs = item.startedAt ? (new Date(t).getTime() - new Date(item.startedAt).getTime()) : 0;
  }
  /* 推进测试：仅推进到期的执行中项；慢项继续等待，不虚构百分比 */
  U.tickTest = function (taskId) {
    const task = U.by(S().tests, taskId);
    if (!task || task.status === 'done' || task.status === 'cancelled') return task;
    const now = Date.now();
    const cap = U.cap(task.capabilityId);
    task.items.forEach(function (item) {
      if (item.status === 'pending') {
        if (item.blocked) { itemResult(task, item); return; }
        item.status = 'running'; item.startedAt = U.now();
        const inst = U.inst(item.instanceId);
        const base = { connectivity: 400, auth: 500, contract: 600, call: 900, routing: 300 }[item.check] || 500;
        const lat = inst && inst.advanced && inst.advanced.simulatedLatencyMs !== undefined ? Number(inst.advanced.simulatedLatencyMs) : 600;
        item.plannedMs = base + (isNaN(lat) ? 600 : lat);
        return;
      }
      if (item.status === 'running') {
        const started = new Date(item.startedAt).getTime();
        if (now - started >= (item.plannedMs || 500)) itemResult(task, item);
      }
    });
    const prog = U.testProgress(task);
    const allSettled = task.items.every((i) => ['passed', 'failed', 'skipped', 'cancelled'].indexOf(i.status) >= 0);
    if (task.items.some((i) => i.status === 'waiting_confirm')) task.status = 'waiting_confirm';
    else if (allSettled && prog.unknown === 0) { task.status = 'done'; task.endedAt = U.now(); U.concludeTest(task); }
    else if (allSettled && prog.unknown > 0) { task.status = 'running'; }
    U.persist();
    return task;
  };
  U.confirmTestItem = function (taskId, itemId, decision) {
    const task = U.by(S().tests, taskId); if (!task) return { ok: false, reason: '测试任务不存在' };
    const item = task.items.find((i) => i.id === itemId);
    if (!item || !item.confirm) return { ok: false, reason: '该项不需要确认' };
    if (item.confirm.decision) return { ok: false, reason: '该项已处理' };
    item.confirm.decision = decision;
    item.confirm.decidedAt = U.now();
    task.confirmations.push({ itemId: item.id, decision: decision, at: item.confirm.decidedAt, target: item.target, action: item.confirm.action, qty: item.confirm.qty });
    if (decision === 'cancel') {
      item.status = 'cancelled'; item.reason = '人工取消：未派发任何动作'; item.endedAt = U.now();
      item.durationMs = item.startedAt ? (Date.now() - new Date(item.startedAt).getTime()) : 0;
      U.audit('test_item_cancel', 'test', task.id, task.version, { itemId: item.id, note: '取消明确记为已取消，不当作跳过，也不派发' });
    } else {
      item.status = 'running'; item.startedAt = U.now(); item.plannedMs = 900;
      U.audit('test_item_confirm', 'test', task.id, task.version, { itemId: item.id, action: item.confirm.action, qty: item.confirm.qty, note: '人工确认后在沙箱执行（模拟沙箱，禁止真实外部动作）' });
    }
    U.persist();
    return { ok: true };
  };
  U.cancelTest = function (taskId) {
    const task = U.by(S().tests, taskId); if (!task) return { ok: false, reason: '测试任务不存在' };
    const t = U.now();
    task.items.forEach(function (item) {
      if (['pending', 'running', 'waiting_confirm'].indexOf(item.status) >= 0) {
        item.status = 'cancelled'; item.reason = '整轮取消'; item.endedAt = t;
        item.durationMs = item.startedAt ? (new Date(t).getTime() - new Date(item.startedAt).getTime()) : 0;
      }
    });
    task.status = 'cancelled'; task.cancelledAt = t; task.endedAt = t;
    U.concludeTest(task);
    U.audit('test_cancel', 'test', task.id, task.version, { note: '整轮取消显示已取消与停止时进度，不强推至 100%' });
    U.persist();
    return { ok: true };
  };
  U.retryTestItem = function (taskId, itemId) {
    const task = U.by(S().tests, taskId); if (!task) return { ok: false, reason: '测试任务不存在' };
    const item = task.items.find((i) => i.id === itemId);
    if (!item) return { ok: false, reason: '分项不存在' };
    if (item.status !== 'failed') return { ok: false, reason: '仅失败项可重试（结果未知须先核实，不得直接重试）' };
    if (!item.retryable || !item.safe) return { ok: false, reason: '该项不是安全失败项，禁止重试' };
    item.status = 'pending'; item.reason = '单项重试（不整轮重跑）'; item.startedAt = null; item.endedAt = null; item.durationMs = null; item.retryCount = (item.retryCount || 0) + 1;
    if (task.status === 'done') { task.status = 'running'; task.endedAt = null; }
    U.audit('test_item_retry', 'test', task.id, task.version, { itemId: item.id, retryCount: item.retryCount });
    U.persist();
    return { ok: true };
  };
  U.verifyTestItem = function (taskId, itemId) {
    const task = U.by(S().tests, taskId); if (!task) return { ok: false, reason: '测试任务不存在' };
    const item = task.items.find((i) => i.id === itemId);
    if (!item || item.status !== 'unknown') return { ok: false, reason: '仅结果未知的项需要核实' };
    const rcpt = (task.receipts || []).find((r) => r.operationId === item.operationId);
    if (rcpt) {
      item.status = rcpt.result === 'success' ? 'passed' : 'failed';
      item.reason = '按原操作号核实到回执 ' + rcpt.receiptId + '：' + (rcpt.result === 'success' ? '已生效' : '失败');
      item.receiptId = rcpt.receiptId; item.endedAt = U.now();
      U.audit('test_item_verified', 'test', task.id, task.version, { itemId: item.id, operationId: item.operationId, receiptId: rcpt.receiptId });
    } else {
      item.reason = '按原操作号 ' + item.operationId + ' 未查到回执：保持结果未知，不重发、不切换；请向提供方核实';
      item.verifiedAt = U.now();
      U.audit('test_item_verify_no_receipt', 'test', task.id, task.version, { itemId: item.id, operationId: item.operationId, note: '查清前保持未知，不重复执行' });
    }
    U.persist();
    return { ok: true, found: !!rcpt };
  };
  /* ================= 证据等级与必需项（v1.1） =================
   * 模拟/沙箱演练保留，但不得作为生产复验证据；
   * 正向发布流程在原型内只能由「显式标注的隔离复验夹具」或生产复验提供证据。 */
  U.EVIDENCE_GRADES = {
    simulated: { grade: 'drill', label: '模拟演练（不作为生产复验证据）' },
    sandbox: { grade: 'drill', label: '沙箱演练（不作为生产复验证据）' },
    production_reverify: { grade: 'production', label: '生产复验' },
    isolated_reverify: { grade: 'isolated_fixture', label: '隔离复验夹具（原型内，非生产复验）' }
  };
  U.evidenceGradeOf = function (t) {
    return U.EVIDENCE_GRADES[t && t.mode] || { grade: 'unknown', label: '未知模式（不作为证据）' };
  };
  U.REQUIRED_CHECKS = ['connectivity', 'auth', 'contract', 'call', 'routing'];

  U.concludeTest = function (task) {
    const cap = U.cap(task.capabilityId);
    const per = {};
    const unmet = [];
    const naList = [];
    task.items.forEach(function (i) {
      const p = per[i.instanceId] = per[i.instanceId] || {
        instanceId: i.instanceId, instanceName: U.instName(i.instanceId), covered: true,
        passed: 0, failed: 0, skipped: 0, cancelled: 0, unknown: 0, na: 0, total: 0,
        requiredTotal: 0, requiredPassed: 0, requiredUnmet: [], callVerified: false, states: []
      };
      p.total++;
      if (i.notApplicable || i.na) {
        /* 明确不适用：单独记录，不计入必需项判定，也不冒充通过 */
        p.na++;
        naList.push(p.instanceName + ' · ' + U.label('checks', i.check) + '：' + (i.naReason || i.reason || '不适用'));
      } else {
        p.requiredTotal++;
        if (i.status === 'passed') { p.passed++; p.requiredPassed++; if (i.check === 'call') p.callVerified = true; }
        else {
          if (i.status === 'failed') p.failed++;
          else if (i.status === 'skipped') p.skipped++;
          else if (i.status === 'cancelled') p.cancelled++;
          else if (i.status === 'unknown') p.unknown++;
          const why = U.label('checks', i.check) + '：' + (i.reason || i.status);
          p.requiredUnmet.push(why);
          unmet.push(p.instanceName + ' · ' + why);
        }
      }
      p.states.push(i.check + ':' + i.status + ((i.notApplicable || i.na) ? '(不适用)' : ''));
    });
    /* 可用性按必需项判定：失败、取消、跳过、未知都不等于可用；未覆盖实例不得标为已证实可用 */
    const coveredIds = Object.keys(per);
    const uncovered = [];
    (cap ? (cap.deployments || []) : []).forEach(function (d) {
      if (coveredIds.indexOf(d.instanceId) >= 0) return;
      if (uncovered.find((x) => x.instanceId === d.instanceId)) return;
      uncovered.push({ instanceId: d.instanceId, instanceName: U.instName(d.instanceId) });
    });
    const perInstance = Object.keys(per).map(function (k) {
      const p = per[k];
      p.availability = p.requiredTotal === 0 ? 'untested' : (p.requiredPassed === p.requiredTotal ? 'all' : (p.requiredPassed > 0 ? 'partial' : 'none'));
      return p;
    });
    uncovered.forEach(function (u) {
      perInstance.push({
        instanceId: u.instanceId, instanceName: u.instanceName, covered: false,
        passed: 0, failed: 0, skipped: 0, cancelled: 0, unknown: 0, na: 0, total: 0,
        requiredTotal: 0, requiredPassed: 0, requiredUnmet: [], callVerified: false, states: [], availability: 'untested'
      });
    });
    const anyUnknown = task.items.some((i) => i.status === 'unknown');
    const grade = U.evidenceGradeOf(task);
    let admission = 'pending_verify';
    let basis = '';
    if (task.status === 'cancelled') { admission = 'pending_verify'; basis = '整轮已取消，未形成准入结论'; }
    else if (anyUnknown) { admission = 'pending_verify'; basis = '存在结果未知项：证据不足，显示待核实，不据此改变实例健康状态'; }
    else if (unmet.length) { admission = 'not_suggest'; basis = '必需项未通过（失败、取消、跳过、未知均不算通过）：' + unmet.join('；'); }
    else if (uncovered.length) { admission = 'pending_verify'; basis = '本次验证未覆盖全部适用实例（未覆盖：' + uncovered.map((u) => u.instanceName).join('、') + '）：不得将未覆盖实例标为已证实可用'; }
    else if (grade.grade === 'drill' || grade.grade === 'unknown') { admission = 'pending_verify'; basis = '本次为' + grade.label + '：演练证据保留，但不得作为生产复验证据；正式准入需生产复验或显式标注的隔离复验夹具'; }
    else { admission = 'suggest_admit'; basis = '本次验证范围内必需项全部通过且覆盖全部适用实例；准入仍须人工确认或内部来源校验'; }
    const hours = Number(task.validityHours) || 168;
    task.conclusion = {
      perInstance: perInstance, admission: admission, basis: basis,
      validUntil: new Date(Date.now() + hours * 3600 * 1000).toISOString(),
      scope: '本次验证范围：' + (cap ? cap.name : '') + ' ' + task.version + ' · 模式 ' + task.mode + ' · 覆盖实例 ' + coveredIds.length + '/' + (coveredIds.length + uncovered.length) + ' 个',
      evidenceGrade: grade.grade, evidenceLabel: task.evidenceLabel || grade.label,
      formal: grade.grade === 'production' || grade.grade === 'isolated_fixture',
      coverage: { covered: coveredIds.length, applicable: coveredIds.length + uncovered.length, uncovered: uncovered.map((u) => u.instanceName) },
      required: { total: perInstance.reduce((a, p) => a + p.requiredTotal, 0), passed: perInstance.reduce((a, p) => a + p.requiredPassed, 0), unmet: unmet },
      notApplicable: naList,
      callReverifyRequired: task.items.some((i) => i.check === 'call' && (i.notApplicable || i.na))
    };
    U.audit('test_conclude', 'test', task.id, task.version, { admission: admission, basis: basis, evidenceGrade: grade.grade, coverage: task.conclusion.coverage });
    return task.conclusion;
  };

  /* ================= 调用记录（隔离演练） ================= */
  U.buildCallRecord = function (ref, routeInfo, cap, version, dep, attempts, result, t0, params, p) {
    const inst = dep ? U.inst(dep.instanceId) : null;
    const auth = inst && dep ? U.auth(inst, dep.authConfigId) : null;
    const v = cap ? U.ver(cap, version) : null;
    const snapshot = (p && p.dropSnapshot) ? null : {
      capturedAt: U.now(),
      capabilityName: cap ? cap.name : null,
      version: version,
      versionState: v ? v.state : null,
      instanceName: inst ? inst.name : null,
      authConfigName: auth ? auth.name : null,
      ruleName: routeInfo && routeInfo.matched ? routeInfo.matched.name : null,
      ruleVersion: routeInfo && routeInfo.matched ? routeInfo.matched.ruleVersion : (ref.ruleVersion || null),
      contractDigest: v ? v.contractDigest : null,
      dataScope: cap ? cap.dataScope : null,
      caliber: cap ? cap.caliber : null,
      effect: cap ? cap.effect : null
    };
    const rec = {
      id: U.uid('call'), traceId: U.uid('trace'), at: U.now(), origin: 'drill',
      consumer: { module: ref.consumerModule, assetId: ref.assetId, assetVersion: ref.assetVersion, nodeId: ref.nodeId },
      binding: ref.binding, standardId: ref.standardId || null,
      ruleId: routeInfo && routeInfo.matched ? routeInfo.matched.id : null,
      ruleVersion: routeInfo && routeInfo.matched ? routeInfo.matched.ruleVersion : (ref.ruleVersion || null),
      capabilityId: cap ? cap.id : null, version: version, instanceId: dep ? dep.instanceId : null, authConfigId: dep ? dep.authConfigId : null,
      result: result, durationMs: Date.now() - t0, attempts: attempts,
      snapshot: snapshot, snapshotMissingReason: (p && p.dropSnapshot) ? '演练假设：快照缺失或无法读取' : null,
      params: params, upstream: (p && p.upstream) || null, downstream: null, auditSeqs: [], note: ''
    };
    rec.auditSeqs.push(U.audit('call_drill', 'call', rec.id, version, { result: result, attempts: attempts.length, binding: ref.binding }).seq);
    return rec;
  };
  U.simulateCall = function (p) {
    const ref = U.ref(p.refId);
    if (!ref) return { ok: false, reason: '引用不存在' };
    const params = p.params || {};
    const t0 = Date.now();
    const attempts = [];
    let routeInfo = null;
    let cap = U.cap(ref.capabilityId);
    let version = ref.version;
    let dep = null;
    if (ref.binding === 'abstract') {
      const res = U.resolveRoute(ref.standardId, params, { ruleVersion: ref.ruleVersion || null, resultUnknown: false });
      if (res.error) {
        const rec = {
          id: U.uid('call'), traceId: U.uid('trace'), at: U.now(), origin: 'drill', consumer: { module: ref.consumerModule, assetId: ref.assetId, assetVersion: ref.assetVersion, nodeId: ref.nodeId },
          binding: ref.binding, standardId: ref.standardId, ruleId: null, ruleVersion: ref.ruleVersion, capabilityId: null, version: null, instanceId: null, authConfigId: null,
          result: 'failed', durationMs: Date.now() - t0,
          attempts: [{ n: 1, at: U.now(), capabilityId: null, version: null, instanceId: null, authConfigId: null, reason: res.error.message, result: 'blocked', blockCode: res.error.code, durationMs: 0, operationId: null, receiptId: null, downgrade: false, downgradeReason: null }],
          snapshot: null, snapshotMissingReason: null, params: params, upstream: p.upstream || null, downstream: null, auditSeqs: [], note: '隔离演练：无匹配明确报错，不调用任何目标'
        };
        rec.auditSeqs.push(U.audit('call_drill_no_match', 'call', rec.id, null, { standardId: ref.standardId, params: params }).seq);
        S().calls.push(rec);
        U.persist();
        return { ok: true, call: rec };
      }
      routeInfo = res;
      cap = res.target.capability;
      version = res.target.version;
      dep = res.target.dep;
    } else {
      dep = (cap.deployments || []).find((d) => d.instanceId === ref.instanceId) || (U.inst(ref.instanceId) ? { id: 'implicit', instanceId: ref.instanceId, authConfigId: ref.authConfigId } : null);
    }
    const primaryCall = U.capabilityCallable(cap, version, dep, {});
    const attemptBase = { at: U.now(), capabilityId: cap ? cap.id : null, version: version, instanceId: dep ? dep.instanceId : null, authConfigId: dep ? dep.authConfigId : null, superseded: !!(cap && version && U.ver(cap, version) && U.ver(cap, version).state === 'superseded') };
    if (!primaryCall.ok) {
      attempts.push(Object.assign({}, attemptBase, { n: 1, reason: primaryCall.reason, result: 'blocked', blockCode: primaryCall.code, durationMs: 0, operationId: null, receiptId: null, downgrade: false, downgradeReason: null }));
      let fbAllowed = false;
      if (ref.binding === 'abstract' && routeInfo) {
        const fb = U.checkFallback(routeInfo.matched, cap, primaryCall, { standardId: ref.standardId, effect: cap ? cap.effect : 'unknown', resultUnknown: false });
        if (fb.allowed) {
          fbAllowed = true;
          attempts.push({ n: 2, at: U.now(), capabilityId: fb.capability.id, version: fb.version, instanceId: fb.dep.instanceId, authConfigId: fb.dep.authConfigId, reason: '主目标不可用，按已启用且契约、范围、口径一致的备用路径降级：' + primaryCall.reason, result: 'success', blockCode: null, durationMs: 120, operationId: U.uid('op'), receiptId: 'rcpt-' + U.uid('r'), downgrade: true, downgradeReason: primaryCall.reason });
        } else {
          attempts.push({ n: 2, at: U.now(), capabilityId: null, version: null, instanceId: null, authConfigId: null, reason: '不降级：' + fb.reason, result: 'blocked', blockCode: fb.code, durationMs: 0, operationId: null, receiptId: null, downgrade: false, downgradeReason: null });
        }
      }
      const rec = U.buildCallRecord(ref, routeInfo, cap, version, dep, attempts, fbAllowed ? 'degraded_success' : 'failed', t0, params, p);
      rec.note = fbAllowed ? '隔离演练：一次逻辑调用含两次尝试（主目标失败 + 合规降级成功）' : '隔离演练：目标不可用且不满足降级条件，未派发动作';
      S().calls.push(rec);
      U.persist();
      return { ok: true, call: rec };
    }
    if (p.simulateUnknown) {
      attempts.push(Object.assign({}, attemptBase, { n: 1, reason: '已派发但结果未知（演练假设）：优先核实原执行结果，禁止直接重试或切换', result: 'unknown', blockCode: null, durationMs: 150, operationId: U.uid('op'), receiptId: null, downgrade: false, downgradeReason: null }));
      const rec = U.buildCallRecord(ref, routeInfo, cap, version, dep, attempts, 'unknown', t0, params, p);
      rec.note = '隔离演练：结果未知，保持未知，不重发、不切换';
      S().calls.push(rec);
      U.persist();
      return { ok: true, call: rec };
    }
    attempts.push(Object.assign({}, attemptBase, { n: 1, reason: attemptBase.superseded ? '主目标可用：按锁定版本调用已替代版本（已替代本身不构成失效或降级依据）' : '主目标可用，命中即执行', result: 'success', blockCode: null, durationMs: 110, operationId: U.uid('op'), receiptId: 'rcpt-' + U.uid('r'), downgrade: false, downgradeReason: null }));
    const rec = U.buildCallRecord(ref, routeInfo, cap, version, dep, attempts, 'success', t0, params, p);
    rec.note = '隔离演练：主目标成功';
    S().calls.push(rec);
    U.persist();
    return { ok: true, call: rec };
  };
  U.verifyCallUnknown = function (callId) {
    const rec = U.by(S().calls, callId);
    if (!rec) return { ok: false, reason: '记录不存在' };
    const att = rec.attempts.find((a) => a.result === 'unknown');
    if (!att) return { ok: false, reason: '没有结果未知的尝试' };
    const receipt = (rec.receipts || []).find((r) => r.operationId === att.operationId);
    if (receipt) {
      att.result = receipt.result === 'success' ? 'success' : 'failed';
      att.receiptId = receipt.receiptId;
      att.reason = '按原操作号核实到回执 ' + receipt.receiptId;
      rec.result = att.result === 'success' ? 'success' : 'failed';
    } else {
      att.verifiedAt = U.now();
      att.reason = '按原操作号 ' + att.operationId + ' 未查到回执：保持未知，不重发、不切换';
    }
    rec.auditSeqs.push(U.audit('call_verify_unknown', 'call', rec.id, rec.version, { operationId: att.operationId, found: !!receipt }).seq);
    U.persist();
    return { ok: true, found: !!receipt };
  };
  /* 回放：只读当时快照，不重新执行、不新增作业 */
  U.replayCall = function (callId) {
    const rec = U.by(S().calls, callId);
    if (!rec) return { ok: false, reason: '记录不存在' };
    U.audit('call_replay_view', 'call', rec.id, rec.version, { note: '只读回放，不重新执行写入，不新增作业' });
    U.persist();
    if (!rec.snapshot) {
      return { ok: true, missing: true, notice: '快照缺失或无法读取：仅展示现存证据（尝试记录与审计依据），不以当前数据代替当时版本。', record: rec };
    }
    return { ok: true, missing: false, record: rec, view: rec.snapshot };
  };

  /* ================= 能力与标准能力的维护 ================= */
  const CONTRACT_FIELDS = ['interface', 'mapping', 'dataScope', 'caliber', 'effect', 'idempotent', 'reversible', 'requiresHumanAuth', 'supportsCancel', 'supportsReceiptQuery', 'timeoutMs', 'standardId'];
  U.updateCapability = function (capId, patch) {
    const cap = U.cap(capId);
    if (!cap) return { ok: false, reason: '能力不存在' };
    const v = U.currentVer(cap);
    const locked = v && ['published', 'superseded', 'deprecated_baseline', 'disabled'].indexOf(v.state) >= 0;
    const touched = CONTRACT_FIELDS.filter((k) => patch[k] !== undefined);
    if (locked && touched.length) {
      return { ok: false, reason: '当前版本为' + U.label('versionStates', v.state) + '：契约与实现内容不可原地修改（基线 IMMUTABLE 约束），请新建版本草稿。涉及：' + touched.join('、') };
    }
    Object.keys(patch).forEach(function (k) {
      if (k === 'deployments') return;
      cap[k] = patch[k];
    });
    cap.updatedAt = U.now();
    U.audit('capability_update', 'capability', cap.id, cap.currentVersion, { fields: Object.keys(patch) });
    U.persist();
    return { ok: true };
  };
  /* 改名不改变任何标识：下游候选、规则目标、引用与新调用快照随之显示新名称，历史快照保持当时名称 */
  U.renameCapability = function (capId, name) {
    const cap = U.cap(capId);
    if (!cap) return { ok: false, reason: '能力不存在' };
    if (!name || !String(name).trim()) return { ok: false, reason: '名称不能为空' };
    const old = cap.name;
    cap.name = String(name).trim();
    cap.updatedAt = U.now();
    U.audit('capability_rename', 'capability', cap.id, cap.currentVersion, { from: old, to: cap.name, note: '标识不变；历史调用快照保持当时名称' });
    U.persist();
    return { ok: true, from: old, to: cap.name };
  };
  U.setExternalConfirm = function (capId, p) {
    const cap = U.cap(capId);
    if (!cap) return { ok: false, reason: '能力不存在' };
    const cur = cap.externalConfirm || { instanceOwner: '', mappingNote: '', downgradePolicy: '', allowFlowRef: false };
    const next = Object.assign({}, cur, p);
    cap.externalConfirm = next;
    cap.externalConfirmed = !!(next.instanceOwner && next.mappingNote && next.downgradePolicy);
    cap.updatedAt = U.now();
    U.audit('external_confirm_update', 'capability', cap.id, cap.currentVersion, next);
    U.persist();
    return { ok: true, complete: cap.externalConfirmed };
  };
  U.addStandard = function (p) {
    const t = U.now();
    const std = {
      id: U.uid('s'), name: p.name, semantics: p.semantics || '', contractVersion: p.contractVersion || '1.0', effect: p.effect || 'read',
      dataScope: p.dataScope || '', caliber: p.caliber || '',
      inputSchema: p.inputSchema || { type: 'object', required: [], properties: {} },
      outputSchema: p.outputSchema || { type: 'object', properties: {} },
      allowedEnvs: p.allowedEnvs || ['production', 'sandbox', 'test'], requiredPermissions: p.requiredPermissions || [],
      ruleVersion: 1, ruleSnapshots: [], createdAt: t, updatedAt: t
    };
    S().standards.push(std);
    U.audit('standard_create', 'standard', std.id, std.contractVersion, { name: std.name });
    U.persist();
    return std;
  };
  U.updateStandard = function (id, patch) {
    const std = U.std(id);
    if (!std) return { ok: false, reason: '标准能力不存在' };
    const impls = S().capabilities.filter((c) => c.standardId === id);
    if (patch.contractVersion && patch.contractVersion !== std.contractVersion && impls.length) {
      return { ok: false, reason: '已有 ' + impls.length + ' 个具体能力挂接该契约：契约版本变更须新建契约版本并重新确认实现，不能原地修改' };
    }
    if ((patch.inputSchema || patch.outputSchema || patch.dataScope || patch.caliber) && impls.length) {
      return { ok: false, reason: '已有实现挂接：契约内容变更须新建契约版本并重新确认实现（口径或范围变化不能靠字段同名判定兼容）' };
    }
    Object.keys(patch).forEach((k) => { std[k] = patch[k]; });
    std.updatedAt = U.now();
    U.audit('standard_update', 'standard', std.id, std.contractVersion, { fields: Object.keys(patch) });
    U.persist();
    return { ok: true };
  };
  U.pendingCount = function () {
    return S().capabilities.filter((c) => U.isPendingConfirm(c)).length;
  };

  /* ================= 目录筛选 ================= */
  U.catalogItems = function (f) {
    f = f || {};
    const out = [];
    S().standards.forEach(function (s) {
      out.push({ kind: 'standard', id: s.id, name: s.name, type: null, source: null, origin: null, state: null, pending: false, updatedAt: s.updatedAt, raw: s });
    });
    S().capabilities.forEach(function (c) {
      const v = U.currentVer(c);
      out.push({ kind: 'concrete', id: c.id, name: c.name, type: c.type, source: c.source, origin: c.origin, state: v ? v.state : null, pending: U.isPendingConfirm(c), updatedAt: c.updatedAt, raw: c });
    });
    const q = (f.q || '').trim().toLowerCase();
    return out.filter(function (it) {
      if (q) {
        const hay = [it.name, it.id, it.raw.sourceRef, it.raw.sourceModule].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      if (f.kind && it.kind !== f.kind) return false;
      if (f.type && it.type !== f.type) return false;
      if (f.source && it.source !== f.source) return false;
      if (f.state && it.state !== f.state) return false;
      if (f.pending && !it.pending) return false;
      return true;
    });
  };
})();
