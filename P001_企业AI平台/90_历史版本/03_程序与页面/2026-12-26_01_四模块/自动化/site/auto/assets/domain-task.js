/* 自动化任务管理 · 四菜单交互原型 v1.0 · 领域层（任务、模板、期次）
 * 依据 02–05、06B、10：模板版本固定与专用冻结、任务配置修订、单目标、运行模式推导、
 * 多触发器与总开关、期次标识与单次改期（确认前不写入）。
 * 只操作本原型 state，不改基线、不触发外部系统。
 */
(function () {
  'use strict';
  const A = window.ATP;
  const T = (A.task = {});
  const P = (A.tpl = {});
  const O = (A.occ = {});

  /* ================= 模板 ================= */
  P.get = function (id) { return A.by(A.state.templates, id); };
  P.version = function (tpl, v) {
    if (!tpl) return null;
    return (tpl.versions || []).find(function (x) { return x.version === v; }) || null;
  };
  P.currentVersionObj = function (tpl) { return tpl ? P.version(tpl, tpl.currentVersion) : null; };
  P.contract = function (tpl, v) {
    const ver = P.version(tpl, v || (tpl && tpl.currentVersion));
    return (ver && ver.params) || [];
  };
  P.refs = function (tplId, version) {
    const out = [];
    (A.state.tasks || []).forEach(function (t) {
      if (t.templateId !== tplId) return;
      if (version && t.templateVersion !== version) return;
      out.push({ type: 'task', id: t.id, name: t.name, version: t.templateVersion, status: t.status });
    });
    (A.state.orchRefs || []).forEach(function (r) {
      if (r.templateId !== tplId) return;
      if (version && r.templateVersion !== version) return;
      out.push({ type: 'orchestration', id: r.id, name: r.flowName + ' / ' + r.stepId, version: r.templateVersion });
    });
    return out;
  };
  P.list = function (f) {
    f = f || {};
    return (A.state.templates || []).filter(function (t) {
      if (f.scope && t.scope !== f.scope) return false;
      if (f.usage && t.usage !== f.usage) return false;
      if (f.state) {
        const cur = P.currentVersionObj(t);
        if (!cur || cur.state !== f.state) return false;
      }
      if (f.q) {
        const s = (t.name + ' ' + t.desc + ' ' + t.targetName).toLowerCase();
        if (s.indexOf(String(f.q).toLowerCase()) < 0) return false;
      }
      return true;
    });
  };

  /* 查重：命中公共模板建议复用；命中其他任务专用模板只提示可申请开放复用 */
  P.dedupe = function (target, params) {
    const hits = [];
    (A.state.templates || []).forEach(function (t) {
      const hitTarget = (t.targetKind === target.kind && t.targetRef === target.refId) ||
        (t.versions || []).some(function (v) { return v.targetKind === target.kind && v.targetRef === target.refId; });
      if (!hitTarget) return;
      const ver = P.currentVersionObj(t);
      if (!ver || ver.state === 'archived') return;
      const keys = (ver.params || []).map(function (p) { return p.key; });
      const given = Object.keys(params || {});
      const missing = given.filter(function (k) { return keys.indexOf(k) < 0; });
      if (t.scope === 'public') {
        hits.push({ tpl: t, kind: 'public', text: '公共模板「' + t.name + '」已覆盖同一目标，建议复用', missingKeys: missing });
      } else {
        hits.push({
          tpl: t, kind: 'private',
          text: '另一任务的专用模板「' + t.name + '」覆盖同一目标：不能直接跨任务引用，可申请开放复用',
          missingKeys: missing
        });
      }
    });
    return hits;
  };

  P.defaultContract = function (target) {
    const reg = A.state.registries;
    const src = (target.kind === 'capability' ? reg.capabilities : target.kind === 'flow' ? reg.flows : reg.nativeActions)
      .find(function (x) { return x.id === target.refId; });
    const params = [];
    if (src) {
      (src.resources || []).forEach(function (r) {
        if (r.scopeParam) params.push({ key: r.scopeParam, type: 'string', required: true, default: '', fixed: false, desc: '资源范围参数（用于解析互斥范围）' });
      });
    }
    if (target.kind === 'flow') {
      params.push({ key: 'flowInputs', type: 'object', required: false, default: '', fixed: false, desc: '传给流程的输入（自动化只触发，不代执行）' });
    }
    if (!params.length) params.push({ key: 'scope', type: 'string', required: true, default: '', fixed: false, desc: '业务范围标识' });
    return params;
  };

  P.createPrivateDraft = function (task, target, params, reason) {
    const reg = A.state.registries;
    const src = (target.kind === 'capability' ? reg.capabilities : target.kind === 'flow' ? reg.flows : reg.nativeActions)
      .find(function (x) { return x.id === target.refId; });
    const usage = target.kind === 'flow' ? 'trigger' : (src && src.effect === 'write' ? (target.kind === 'native' ? 'action' : 'write') : 'query');
    const contract = P.defaultContract(target).map(function (p) {
      const val = params && params[p.key];
      return Object.assign({}, p, {
        default: val === undefined ? '' : val,
        fixed: val !== undefined && val !== '' && p.key !== 'flowInputs'
      });
    });
    const tpl = {
      id: A.uid('tpl'), name: task.name + ' · 专用模板', desc: '直接新建任务时按需生成，默认草稿、仅本任务可用',
      usage: usage, scope: 'private', ownerTaskId: task.id,
      targetKind: target.kind, targetRef: target.refId, targetName: src ? src.name : target.refId,
      targetVersion: target.version || (src ? src.version : 'v1'),
      effect: src ? src.effect : 'read', idempotent: src ? !!src.idempotent : true,
      createdAtMs: A.now(), currentVersion: 'v1',
      versions: [{
        version: 'v1', state: 'draft', createdAtMs: A.now(), frozenAt: null, publishedAt: null,
        params: contract,
        resources: src ? (src.resources || []) : [],
        backfillDataPolicy: null,
        logicDigest: A.hash('logic|' + target.kind + '|' + target.refId + '|' + (target.version || '')),
        contractDigest: A.hash(A.canon(contract)),
        note: '随任务保存的专用草稿'
      }],
      derivedFrom: null, archived: false
    };
    A.state.templates.push(tpl);
    A.audit('template_create_private_draft', 'template', tpl.id, 'v1', { reason: reason || '直接新建任务', after: { scope: 'private', target: tpl.targetName } });
    return tpl;
  };

  /* 新版草稿：逻辑、目标或参数契约变化时生成；原绑定不自动升级 */
  P.newVersionDraft = function (tpl, patch, reason) {
    const cur = P.currentVersionObj(tpl);
    const nextNo = (tpl.versions || []).reduce(function (a, v) {
      const m = /^v(\d+)$/.exec(v.version);
      return Math.max(a, m ? +m[1] : 0);
    }, 0) + 1;
    const nv = {
      version: 'v' + nextNo, state: 'draft', createdAtMs: A.now(), frozenAt: null, publishedAt: null,
      params: patch.params || A.clone(cur.params || []),
      resources: patch.resources || A.clone(cur.resources || []),
      backfillDataPolicy: patch.backfillDataPolicy === undefined ? cur.backfillDataPolicy : patch.backfillDataPolicy,
      logicDigest: patch.logicDigest || cur.logicDigest,
      contractDigest: A.hash(A.canon(patch.params || cur.params || [])),
      note: reason || '契约或目标变化生成的新版草稿'
    };
    /* 目标变化只记录在新版草稿上，不回写模板级或已冻结旧版的目标字段 */
    if (patch.targetKind) {
      nv.targetKind = patch.targetKind; nv.targetRef = patch.targetRef;
      nv.targetName = patch.targetName; nv.targetVersion = patch.targetVersion;
    }
    tpl.versions.push(nv);
    A.audit('template_new_version_draft', 'template', tpl.id, nv.version, {
      reason: reason || '', before: { version: cur.version }, after: { version: nv.version, state: 'draft' }
    });
    return nv;
  };

  /* 首次启用：校验通过后冻结并锁定专用执行版本（不自动公开） */
  P.freeze = function (tpl, version, reason) {
    const v = P.version(tpl, version);
    if (!v) return { ok: false, reason: '版本不存在：' + version };
    if (v.state === 'frozen' || v.state === 'published') return { ok: true, version: v, already: true };
    if (v.state === 'archived') return { ok: false, reason: '已归档版本不能冻结' };
    v.state = 'frozen';
    v.frozenAt = A.now();
    v.frozenReason = reason || '首次启用任务';
    A.audit('template_freeze', 'template', tpl.id, version, { reason: reason || '', after: { state: 'frozen' } });
    return { ok: true, version: v };
  };

  /* 通用化检查：识别固定实例、业务范围与专用默认值 */
  P.generalityCheck = function (tpl) {
    const issues = [], warns = [];
    const ver = P.currentVersionObj(tpl);
    if (!ver) return { ok: false, issues: ['模板没有可用版本'], warns: warns };
    (ver.params || []).forEach(function (p) {
      if (p.fixed) issues.push({ level: 'block', text: '参数「' + p.key + '」写死为「' + (p.default || '—') + '」：需改为可配置（去掉固定值）' });
      if (p.required && !p.type) warns.push({ level: 'warn', text: '参数「' + p.key + '」缺少类型声明' });
    });
    if (!ver.backfillDataPolicy) warns.push({ level: 'warn', text: '未声明补跑取数策略：发布后使用该模板的任务不能启用自动补跑' });
    if (tpl.ownerTaskId && (A.by(A.state.tasks, tpl.ownerTaskId) || {}).name === tpl.name.replace(' · 专用模板', '')) {
      warns.push({ level: 'warn', text: '模板名称仍带原任务名，建议改为通用名称' });
    }
    return { ok: !issues.length, issues: issues, warns: warns };
  };

  P.publish = function (tplId, reason) {
    const tpl = P.get(tplId);
    if (!tpl) return { ok: false, reason: '模板不存在' };
    const chk = P.generalityCheck(tpl);
    if (!chk.ok) return { ok: false, reason: '通用化检查未通过', issues: chk.issues, warns: chk.warns };
    const ver = P.currentVersionObj(tpl);
    if (ver.state === 'archived') return { ok: false, reason: '已归档版本不能发布' };
    ver.state = 'published';
    ver.publishedAt = A.now();
    tpl.scope = 'public';
    tpl.ownerTaskId = null;
    A.audit('template_publish', 'template', tpl.id, ver.version, { reason: reason || '', before: { scope: 'private' }, after: { scope: 'public', state: 'published' } });
    A.persist();
    return { ok: true, warns: chk.warns };
  };

  P.archive = function (tplId, reason) {
    const tpl = P.get(tplId);
    if (!tpl) return { ok: false, reason: '模板不存在' };
    const ver = P.currentVersionObj(tpl);
    ver.state = 'archived';
    ver.archivedAt = A.now();
    A.audit('template_archive', 'template', tpl.id, ver.version, { reason: reason || '', refs: P.refs(tpl.id, ver.version).length });
    A.persist();
    return { ok: true };
  };

  P.remove = function (tplId) {
    const tpl = P.get(tplId);
    if (!tpl) return { ok: false, reason: '模板不存在' };
    const refs = P.refs(tplId);
    if (refs.length) {
      return { ok: false, reason: '有引用不得物理删除（保留版本与引用依据）', refs: refs };
    }
    A.state.templates = A.state.templates.filter(function (x) { return x.id !== tplId; });
    A.audit('template_delete', 'template', tplId, null, { before: { name: tpl.name } });
    A.persist();
    return { ok: true };
  };

  /* 独立测试：只允许模拟模式，不作为正式运行主体 */
  P.test = function (tplId, version) {
    const tpl = P.get(tplId);
    const ver = P.version(tpl, version || tpl.currentVersion);
    if (!ver) return { ok: false, reason: '版本不存在' };
    if (ver.state === 'archived') return { ok: false, reason: '已归档版本不可测试' };
    A.state.tplTests = A.state.tplTests || [];
    const rec = {
      id: A.uid('tt'), tplId: tpl.id, version: ver.version, atMs: A.now(),
      mode: 'simulate', write: false,
      result: 'passed',
      note: '模板独立测试（模拟模式，不写业务、不作为正式运行）',
      params: (ver.params || []).map(function (p) { return p.key + '=' + (p.default || '—'); }).join(', ')
    };
    A.state.tplTests.unshift(rec);
    A.audit('template_test', 'template', tpl.id, ver.version, { after: { mode: 'simulate', result: rec.result } });
    A.persist();
    return { ok: true, record: rec };
  };

  /* ================= 任务 ================= */
  T.get = function (id) { return A.by(A.state.tasks, id); };
  T.list = function (f) {
    f = f || {};
    return (A.state.tasks || []).filter(function (t) {
      if (f.status && t.status !== f.status) return false;
      if (f.source && t.source !== f.source) return false;
      if (f.q) {
        const s = (t.name + ' ' + (t.desc || '') + ' ' + (t.target && t.target.name || '')).toLowerCase();
        if (s.indexOf(String(f.q).toLowerCase()) < 0) return false;
      }
      if (f.abnormal) {
        const ab = T.abnormalCount(t.id);
        if (!ab) return false;
      }
      return true;
    });
  };
  T.runMode = function (t) {
    if (!t || !t.target) return 'independent';
    return t.target.kind === 'flow' ? 'trigger_flow' : 'independent';
  };
  T.tplOf = function (t) { return t ? P.get(t.templateId) : null; };
  T.verOf = function (t) { const tpl = T.tplOf(t); return tpl ? P.version(tpl, t.templateVersion) : null; };

  T.resources = function (t) {
    const ver = T.verOf(t);
    const decl = (ver && ver.resources) || [];
    return decl.map(function (d) {
      const val = (t.params || {})[d.scopeParam];
      const scope = d.key + '@' + (val === undefined || val === '' ? '默认范围' : val);
      return { key: d.key, required: !!d.required, scopeParam: d.scopeParam, scopeValue: val === undefined ? '' : val, scope: scope };
    });
  };
  T.bizScope = function (t) {
    if (t.conflict && t.conflict.bizScope) return t.conflict.bizScope;
    const rs = T.resources(t).filter(function (r) { return r.required; });
    if (rs.length) return rs[0].scope;
    return t.target.kind + ':' + t.target.refId;
  };

  function snapshotOf(t) {
    return {
      name: t.name, target: A.clone(t.target), templateId: t.templateId, templateVersion: t.templateVersion,
      params: A.clone(t.params || {}), effectiveFrom: t.effectiveFrom || '', effectiveTo: t.effectiveTo || '',
      exclusions: A.clone(t.exclusions || []), triggers: A.clone(t.triggers || []),
      priority: t.priority, conflict: A.clone(t.conflict || {}), recovery: A.clone(t.recovery || {})
    };
  }
  function pushRevision(t, reason) {
    const now = A.now();
    const list = t.revisions || (t.revisions = []);
    if (list.length) { const last = list[list.length - 1]; if (last.toMs === null || last.toMs === undefined) last.toMs = now; }
    const rev = (t.configRev || 0) + 1;
    t.configRev = rev;
    list.push({ rev: rev, fromMs: now, toMs: null, reason: reason || '', snapshot: snapshotOf(t) });
    return rev;
  }
  T.configAt = function (t, ms) {
    const list = (t && t.revisions) || [];
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i];
      if (r.fromMs <= ms && (r.toMs === null || r.toMs === undefined || ms < r.toMs)) return r;
    }
    return null;
  };

  T.createDirect = function (o) {
    const now = A.now();
    const reg = A.state.registries;
    const pool = o.target.kind === 'capability' ? reg.capabilities : o.target.kind === 'flow' ? reg.flows : reg.nativeActions;
    const src = pool.find(function (x) { return x.id === o.target.refId; });
    if (!src) return { ok: false, reason: '目标不存在：' + o.target.refId };
    const t = {
      id: A.uid('task'), name: o.name || '', desc: o.desc || '', status: 'draft', source: 'manual',
      createdAtMs: now, updatedAtMs: now,
      target: { kind: o.target.kind, refId: src.id, name: src.name, version: o.target.version || src.version },
      templateId: null, templateVersion: null, templateBinding: null,
      params: A.clone(o.params || {}), effectiveFrom: o.effectiveFrom || '', effectiveTo: o.effectiveTo || '',
      exclusions: [], triggers: [], priority: 'normal',
      conflict: { policy: 'queue', queueLimit: 3, queueTimeoutSec: 600, maxParallel: 1, skippable: false, overwritable: false, bizScope: '' },
      recovery: { strategy: 'manual_confirm', validDays: 7, maxPerBatch: 5, maxAttempts: 2, rateLimitPerMin: 2, onFail: 'continue', autoBackfill: false },
      configRev: 0, revisions: [], pause: null, closed: null, lastRunId: null
    };
    A.state.tasks.push(t);
    const tpl = P.createPrivateDraft(t, t.target, t.params, '直接新建任务');
    t.templateId = tpl.id;
    t.templateVersion = 'v1';
    t.triggers = (o.triggers || []).map(function (g) { return g; });
    pushRevision(t, '创建任务草稿');
    A.audit('task_create_direct', 'task', t.id, 'rev' + t.configRev, { after: { name: t.name, target: t.target.name, template: tpl.id + '@v1' } });
    A.persist();
    return { ok: true, task: t, template: tpl };
  };

  T.createFromTemplate = function (tplId, version, o) {
    const tpl = P.get(tplId);
    if (!tpl) return { ok: false, reason: '模板不存在' };
    const ver = P.version(tpl, version || tpl.currentVersion);
    if (!ver) return { ok: false, reason: '版本不存在' };
    if (ver.state === 'archived') return { ok: false, reason: '已归档版本不可用于创建任务' };
    if (tpl.scope === 'private' && tpl.ownerTaskId && tpl.ownerTaskId !== (o && o.ownerTaskId)) {
      return { ok: false, reason: '专用模板不可直接跨任务引用：请先申请开放复用（通用化检查后发布）' };
    }
    const now = A.now();
    const t = {
      id: A.uid('task'), name: (o && o.name) || (tpl.name + ' 任务'), desc: (o && o.desc) || '',
      status: 'draft', source: 'template', createdAtMs: now, updatedAtMs: now,
      target: { kind: ver.targetKind || tpl.targetKind, refId: ver.targetRef || tpl.targetRef,
        name: ver.targetName || tpl.targetName, version: ver.targetVersion || tpl.targetVersion },
      templateId: tpl.id, templateVersion: ver.version, templateBinding: { lockedAt: null, reason: '从模板创建' },
      params: A.clone((o && o.params) || {}), effectiveFrom: '', effectiveTo: '', exclusions: [],
      triggers: (o && o.triggers) || [], priority: 'normal',
      conflict: { policy: 'queue', queueLimit: 3, queueTimeoutSec: 600, maxParallel: 1, skippable: false, overwritable: false, bizScope: '' },
      recovery: { strategy: 'manual_confirm', validDays: 7, maxPerBatch: 5, maxAttempts: 2, rateLimitPerMin: 2, onFail: 'continue', autoBackfill: !!ver.backfillDataPolicy },
      configRev: 0, revisions: [], pause: null, closed: null, lastRunId: null
    };
    A.state.tasks.push(t);
    pushRevision(t, '从模板创建任务');
    A.audit('task_create_from_template', 'task', t.id, 'rev' + t.configRev, { after: { template: tpl.id + '@' + ver.version } });
    A.persist();
    return { ok: true, task: t };
  };

  /* 保存：区分「只改时间/参数值」与「逻辑/目标/参数契约变化」 */
  T.update = function (taskId, patch, reason) {
    const t = T.get(taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    if (t.status === 'closed') return { ok: false, reason: '任务已关闭：请先重开再编辑' };
    const before = snapshotOf(t);
    let tplNote = '';
    const tpl = T.tplOf(t);
    const curVer = T.verOf(t);

    const targetChanged = patch.target && (patch.target.kind !== t.target.kind || patch.target.refId !== t.target.refId ||
      (patch.target.version || '') !== (t.target.version || ''));
    const contractChanged = patch.contractParams && A.canon(patch.contractParams) !== A.canon(curVer ? curVer.params : []);

    if (targetChanged || contractChanged) {
      const reg = A.state.registries;
      const pool = patch.target && patch.target.kind === 'capability' ? reg.capabilities
        : patch.target && patch.target.kind === 'flow' ? reg.flows : reg.nativeActions;
      const src = patch.target ? pool.find(function (x) { return x.id === patch.target.refId; }) : null;
      if (patch.target && !src) return { ok: false, reason: '目标不存在：' + patch.target.refId };
      const newParams = patch.contractParams || A.clone(curVer.params || []);
      const newResources = src ? (src.resources || []) : A.clone(curVer.resources || []);
      const logicDigest = A.hash('logic|' + (patch.target ? patch.target.kind + '|' + patch.target.refId + '|' + (patch.target.version || '') : t.target.kind + '|' + t.target.refId + '|' + t.target.version));
      if (tpl.scope === 'private' && tpl.ownerTaskId === t.id) {
        const nv = P.newVersionDraft(tpl, {
          params: newParams, resources: newResources, logicDigest: logicDigest,
          targetKind: patch.target ? patch.target.kind : undefined,
          targetRef: patch.target ? patch.target.refId : undefined,
          targetName: patch.target ? src.name : undefined,
          targetVersion: patch.target ? (patch.target.version || src.version) : undefined
        }, reason || (targetChanged ? '改绑目标' : '参数契约变化'));
        tplNote = '已生成模板新版草稿 ' + nv.version + '；原绑定 ' + t.templateVersion + ' 不自动升级，需人工确认采用';
      } else {
        // 公共模板：不得改动共享资产，改为派生专用草稿
        const derived = {
          id: A.uid('tpl'), name: t.name + ' · 专用模板', desc: '由公共模板派生（目标或契约变化）',
          usage: tpl.usage, scope: 'private', ownerTaskId: t.id,
          targetKind: patch.target ? patch.target.kind : tpl.targetKind,
          targetRef: patch.target ? patch.target.refId : tpl.targetRef,
          targetName: patch.target ? src.name : tpl.targetName,
          targetVersion: patch.target ? (patch.target.version || src.version) : tpl.targetVersion,
          effect: src ? src.effect : tpl.effect, idempotent: src ? !!src.idempotent : tpl.idempotent,
          createdAtMs: A.now(), currentVersion: 'v1', derivedFrom: tpl.id + '@' + t.templateVersion,
          versions: [{
            version: 'v1', state: 'draft', createdAtMs: A.now(), frozenAt: null, publishedAt: null,
            params: newParams, resources: newResources,
            backfillDataPolicy: curVer ? curVer.backfillDataPolicy : null,
            logicDigest: logicDigest, contractDigest: A.hash(A.canon(newParams)),
            note: '派生专用草稿（原公共模板未改动）'
          }],
          archived: false
        };
        A.state.templates.push(derived);
        A.audit('template_derive_private', 'template', derived.id, 'v1', { reason: reason || '', after: { derivedFrom: derived.derivedFrom } });
        tplNote = '公共模板未改动；已派生专用草稿 ' + derived.id + '，原绑定 ' + t.templateVersion + ' 不自动升级';
        t._pendingTemplateId = derived.id;
      }
      if (patch.target) {
        t.target = { kind: patch.target.kind, refId: src.id, name: src.name, version: patch.target.version || src.version };
      }
    }

    ['name', 'desc', 'effectiveFrom', 'effectiveTo', 'priority'].forEach(function (k) {
      if (patch[k] !== undefined) t[k] = patch[k];
    });
    if (patch.params) t.params = A.clone(patch.params);
    if (patch.exclusions) t.exclusions = A.clone(patch.exclusions);
    if (patch.triggers) t.triggers = A.clone(patch.triggers);
    if (patch.conflict) t.conflict = Object.assign({}, t.conflict, patch.conflict);
    if (patch.recovery) t.recovery = Object.assign({}, t.recovery, patch.recovery);
    t.updatedAtMs = A.now();

    const after = snapshotOf(t);
    const onlyScheduleOrValues = !targetChanged && !contractChanged;
    const rev = pushRevision(t, reason || (onlyScheduleOrValues ? '配置修订（时间/参数值）' : '配置修订'));
    A.audit('task_update', 'task', t.id, 'rev' + rev, {
      reason: reason || '',
      before: { configRev: rev - 1, target: before.target, params: before.params, triggers: before.triggers.length },
      after: { configRev: rev, target: after.target, params: after.params, triggers: after.triggers.length, tplNote: tplNote }
    });
    A.persist();
    return { ok: true, task: t, tplNote: tplNote, templateChanged: !!(targetChanged || contractChanged), rev: rev };
  };

  T.adoptTemplateVersion = function (taskId, tplId, version, reason) {
    const t = T.get(taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    const tpl = P.get(tplId);
    if (!tpl) return { ok: false, reason: '模板不存在' };
    const ver = P.version(tpl, version);
    if (!ver) return { ok: false, reason: '版本不存在：' + version };
    if (ver.state === 'archived') return { ok: false, reason: '已归档版本不可采用' };
    const before = { templateId: t.templateId, templateVersion: t.templateVersion };
    t.templateId = tpl.id;
    t.templateVersion = ver.version;
    t.templateBinding = { lockedAt: A.now(), reason: reason || '人工确认采用新版' };
    const tk = ver.targetKind || tpl.targetKind;
    if (tk) t.target = { kind: tk, refId: ver.targetRef || tpl.targetRef, name: ver.targetName || tpl.targetName, version: ver.targetVersion || tpl.targetVersion };
    t._pendingTemplateId = null;
    t.updatedAtMs = A.now();
    const rev = pushRevision(t, reason || '采用模板新版');
    A.audit('task_adopt_template_version', 'task', t.id, 'rev' + rev, {
      reason: reason || '', before: before, after: { templateId: t.templateId, templateVersion: t.templateVersion }
    });
    A.persist();
    return { ok: true, task: t };
  };

  function validateForEnable(t) {
    const errs = [], warns = [];
    if (!t.name) errs.push('任务名称必填');
    if (!t.target || !t.target.refId) errs.push('必须绑定一个执行目标');
    if (!t.templateId || !t.templateVersion) errs.push('底层必须有模板并固定版本');
    const ver = T.verOf(t);
    if (!ver) errs.push('模板版本不存在：' + t.templateVersion);
    if (ver && ver.state === 'archived') errs.push('绑定的模板版本已归档');
    (t.triggers || []).forEach(function (g) {
      const v = A.rules.validate(g);
      v.errors.forEach(function (e) { errs.push('触发器「' + (g.name || g.id) + '」：' + e); });
      v.warnings.forEach(function (w) { warns.push('触发器「' + (g.name || g.id) + '」：' + w); });
    });
    if (!(t.triggers || []).length) warns.push('未配置触发器：只能手动或被外部调用');
    if (ver && !ver.backfillDataPolicy && t.recovery && t.recovery.strategy !== 'skip_all') {
      warns.push('模板未声明补跑取数策略：自动补跑不可启用（缺少策略不得启用自动补跑）');
    }
    return { ok: !errs.length, errors: errs, warns: warns };
  }

  T.enable = function (taskId, reason) {
    const t = T.get(taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    if (t.status === 'closed') return { ok: false, reason: '任务已关闭：请先重开' };
    const chk = validateForEnable(t);
    if (!chk.ok) return { ok: false, reason: '启用校验未通过', errors: chk.errors, warns: chk.warns };
    const tpl = T.tplOf(t);
    const ver = T.verOf(t);
    let froze = false;
    if (tpl && ver && ver.state === 'draft') {
      const f = P.freeze(tpl, ver.version, reason || '首次启用任务');
      if (!f.ok) return { ok: false, reason: f.reason };
      froze = true;
    }
    if (!t.templateBinding || !t.templateBinding.lockedAt) {
      t.templateBinding = { lockedAt: A.now(), reason: reason || '首次启用锁定' };
    }
    const ver2 = T.verOf(t);
    if (ver2 && !ver2.backfillDataPolicy) t.recovery.autoBackfill = false;
    t.status = 'enabled';
    t.pause = null;
    t.updatedAtMs = A.now();
    A.audit('task_enable', 'task', t.id, t.templateVersion, {
      reason: reason || '', before: { status: 'draft' }, after: { status: 'enabled', frozePrivateVersion: froze, lockedVersion: t.templateVersion }
    });
    A.persist();
    return { ok: true, task: t, froze: froze, warns: chk.warns };
  };

  T.disable = function (taskId, reason) {
    const t = T.get(taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    const before = t.status;
    t.status = 'disabled';
    t.updatedAtMs = A.now();
    A.audit('task_disable', 'task', t.id, null, { reason: reason || '', before: { status: before }, after: { status: 'disabled' } });
    A.persist();
    return { ok: true, task: t };
  };

  /* 人工暂停：只阻止新启动，不终止在途作业 */
  T.pause = function (taskId, reason) {
    const t = T.get(taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    if (t.status !== 'enabled') return { ok: false, reason: '只有已启用任务可暂停' };
    t.status = 'paused';
    t.pause = { fromMs: A.now(), toMs: null, reason: reason || '', by: '原型操作者（隔离模拟）' };
    t.updatedAtMs = A.now();
    A.audit('task_pause', 'task', t.id, null, { reason: reason || '', before: { status: 'enabled' }, after: { status: 'paused', fromMs: t.pause.fromMs } });
    A.persist();
    return { ok: true, task: t };
  };

  /* 恢复：默认只恢复以后调度，不补跑；展示错过、可补、不可补 */
  T.resume = function (taskId, reason) {
    const t = T.get(taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    if (t.status !== 'paused') return { ok: false, reason: '只有已暂停任务可恢复' };
    const from = t.pause.fromMs;
    t.status = 'enabled';
    t.pause = { fromMs: from, toMs: A.now(), reason: t.pause.reason, by: t.pause.by, resumedReason: reason || '' };
    t.updatedAtMs = A.now();
    A.audit('task_resume', 'task', t.id, null, {
      reason: reason || '', before: { status: 'paused' }, after: { status: 'enabled', pausedFrom: from, pausedTo: t.pause.toMs }
    });
    A.persist();
    return { ok: true, task: t };
  };

  T.close = function (taskId, reason) {
    const t = T.get(taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    const before = t.status;
    t.status = 'closed';
    t.closed = { atMs: A.now(), reason: reason || '' };
    t.updatedAtMs = A.now();
    A.audit('task_close', 'task', t.id, null, { reason: reason || '', before: { status: before }, after: { status: 'closed' } });
    A.persist();
    return { ok: true, task: t };
  };

  T.reopen = function (taskId, reason) {
    const t = T.get(taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    if (t.status !== 'closed') return { ok: false, reason: '只有已关闭任务可重开' };
    t.status = 'disabled';
    t.closed = null;
    t.updatedAtMs = A.now();
    A.audit('task_reopen', 'task', t.id, null, { reason: reason || '', before: { status: 'closed' }, after: { status: 'disabled' } });
    A.persist();
    return { ok: true, task: t };
  };

  T.setTriggerEnabled = function (taskId, triggerId, enabled, reason) {
    const t = T.get(taskId);
    if (!t) return { ok: false, reason: '任务不存在' };
    const g = (t.triggers || []).find(function (x) { return x.id === triggerId; });
    if (!g) return { ok: false, reason: '触发器不存在' };
    const before = g.enabled;
    g.enabled = !!enabled;
    t.updatedAtMs = A.now();
    const rev = pushRevision(t, reason || '触发器启停');
    A.audit('trigger_toggle', 'trigger', g.id, 'rev' + rev, { reason: reason || '', before: { enabled: before }, after: { enabled: g.enabled } });
    A.persist();
    return { ok: true, trigger: g, rev: rev };
  };

  T.abnormalCount = function (taskId) {
    return (A.state.runs || []).filter(function (r) {
      return r.taskId === taskId && (r.status === 'failed' || r.status === 'unknown' || r.status === 'cancel_requested' ||
        r.errorCode === 'accepted_awaiting_business_confirmation');
    }).length;
  };

  T.lastResult = function (taskId) {
    const runs = (A.state.runs || []).filter(function (r) { return r.taskId === taskId && r.kind !== 'trigger_record'; });
    if (!runs.length) return null;
    runs.sort(function (a, b) { return (b.actualStartMs || b.createdAtMs || 0) - (a.actualStartMs || a.createdAtMs || 0); });
    return runs[0];
  };

  /* ================= 期次（计划） ================= */
  O.rec = function (phaseKey) {
    return (A.state.occurrences || []).find(function (x) { return x.phaseKey === phaseKey; }) || null;
  };
  O.ensureRec = function (item) {
    let r = O.rec(item.phaseKey);
    if (!r) {
      r = {
        phaseKey: item.phaseKey, taskId: item.taskId, triggerId: item.triggerId,
        originalPlannedMs: item.originalPlannedMs, adjustedPlannedMs: item.adjustedPlannedMs,
        override: null, state: null, stateNote: '', runIds: [], revision: 0, simOutcome: null, history: []
      };
      A.state.occurrences.push(r);
    }
    return r;
  };

  function lastRunMsOf(taskId, triggerId) {
    const runs = (A.state.runs || []).filter(function (r) {
      return r.taskId === taskId && (!triggerId || r.triggerId === triggerId) && r.actualStartMs;
    });
    if (!runs.length) return null;
    return runs.reduce(function (a, r) { return Math.max(a, r.actualStartMs); }, 0);
  }

  /* 合并「规则计算」与「已落库期次记录」：一份排期，三视图共用 */
  O.list = function (f) {
    f = f || {};
    const fromMs = f.fromMs, toMs = f.toMs;
    const out = [];
    const seen = {};
    (A.state.tasks || []).forEach(function (t) {
      if (f.taskId && t.id !== f.taskId) return;
      (t.triggers || []).forEach(function (g) {
        const r = A.rules.compute(t, g, {
          fromMs: fromMs, toMs: toMs, lastRunMs: lastRunMsOf(t.id, g.id), ignoreStatus: !!f.ignoreStatus
        });
        r.items.forEach(function (it) { out.push(mergeItem(t, g, it)); seen[it.phaseKey] = true; });
        r.skipped.forEach(function (s) {
          if (s.reason === 'paused') out.push(mergeSkipped(t, g, s));
        });
        r.suspended.forEach(function (s) { out.push(mergeSuspended(t, g, s)); });
      });
    });
    (A.state.occurrences || []).forEach(function (rec) {
      if (seen[rec.phaseKey]) return;
      if (f.taskId && rec.taskId !== f.taskId) return;
      const t = T.get(rec.taskId);
      if (!t) return;
      const base = rec.originalPlannedMs;
      const eff = rec.adjustedPlannedMs || base;
      if (fromMs !== undefined && eff < fromMs && base < fromMs) return;
      if (toMs !== undefined && eff > toMs && base > toMs) return;
      const g = (t.triggers || []).find(function (x) { return x.id === rec.triggerId; }) || { id: rec.triggerId, name: '（历史触发器）' };
      out.push(mergeHistorical(t, g, rec));
    });
    out.sort(function (a, b) { return (a.effectiveMs || 0) - (b.effectiveMs || 0); });
    return out;
  };

  function baseFields(t, g) {
    return {
      taskId: t.id, taskName: t.name, triggerId: g.id, triggerName: g.name,
      taskStatus: t.status, priority: t.priority, target: t.target, templateVersion: t.templateVersion
    };
  }
  function mergeItem(t, g, it) {
    const rec = O.rec(it.phaseKey);
    const o = Object.assign(baseFields(t, g), {
      phaseKey: it.phaseKey,
      originalPlannedMs: it.originalPlannedMs,
      adjustedPlannedMs: rec && rec.override ? rec.override.toMs : it.adjustedPlannedMs,
      ruleAdjustedMs: it.adjustedPlannedMs,
      delayed: it.delayed, delayInfo: it.delayInfo,
      calendar: it.calendar, chain: it.chain, estimated: it.estimated, src: it.src,
      kind: 'planned', state: 'planned', effectiveMs: 0, runIds: [], override: rec ? rec.override : null,
      revision: rec ? rec.revision : 0, simOutcome: rec ? rec.simOutcome : null, history: rec ? rec.history : []
    });
    if (rec && rec.state) o.state = rec.state;
    if (rec && rec.runIds && rec.runIds.length) o.runIds = rec.runIds;
    o.effectiveMs = o.adjustedPlannedMs;
    o.draggable = o.state === 'planned';
    return o;
  }
  function mergeSkipped(t, g, s) {
    return Object.assign(baseFields(t, g), {
      phaseKey: t.id + '|' + g.id + '|' + s.ms,
      originalPlannedMs: s.ms, adjustedPlannedMs: s.ms, ruleAdjustedMs: s.ms,
      delayed: false, delayInfo: null, calendar: null, chain: s.chain, estimated: false, src: '',
      kind: 'planned', state: 'paused_missed', effectiveMs: s.ms, runIds: [], override: null, revision: 0,
      draggable: false, note: s.text
    });
  }
  function mergeSuspended(t, g, s) {
    return Object.assign(baseFields(t, g), {
      phaseKey: t.id + '|' + g.id + '|suspended|' + (s.date || s.ms || ''),
      originalPlannedMs: s.ms, adjustedPlannedMs: s.ms, ruleAdjustedMs: s.ms,
      delayed: false, delayInfo: null, calendar: null, chain: s.chain, estimated: false, src: '',
      kind: 'suspended', state: 'suspended', effectiveMs: s.ms || (fromGuess(s.date)), runIds: [], override: null, revision: 0,
      draggable: false, note: s.text, reason: s.reason
    });
  }
  function fromGuess(dateStr) {
    if (!dateStr || dateStr.length < 10) return A.now();
    const p = A.parseDate(dateStr.slice(0, 10));
    if (!p) return A.now();
    const u = A.fromLocal(A.DEFAULT_TZ, { y: p.y, m: p.m, d: p.d, H: 0, M: 0, S: 0 });
    return u.kind === 'gap' ? A.now() : u.utc;
  }
  function mergeHistorical(t, g, rec) {
    return Object.assign(baseFields(t, g), {
      phaseKey: rec.phaseKey,
      originalPlannedMs: rec.originalPlannedMs,
      adjustedPlannedMs: rec.override ? rec.override.toMs : (rec.adjustedPlannedMs || rec.originalPlannedMs),
      ruleAdjustedMs: rec.adjustedPlannedMs || rec.originalPlannedMs,
      delayed: false, delayInfo: null, calendar: rec.calendar || null, chain: rec.chain || [], estimated: false, src: '历史期次记录',
      kind: 'planned', state: rec.state || 'planned',
      effectiveMs: rec.override ? rec.override.toMs : (rec.adjustedPlannedMs || rec.originalPlannedMs),
      runIds: rec.runIds || [], override: rec.override || null, revision: rec.revision || 0,
      simOutcome: rec.simOutcome || null, history: rec.history || [], draggable: false, note: rec.stateNote || ''
    });
  }

  O.byKey = function (phaseKey) {
    const all = O.list({ fromMs: A.now() - 400 * 86400000, toMs: A.now() + 400 * 86400000 });
    return all.find(function (x) { return x.phaseKey === phaseKey; }) || null;
  };

  /* 下一计划（任务卡片用） */
  O.nextOf = function (taskId) {
    const now = A.now();
    const list = O.list({ fromMs: now, toMs: now + 400 * 86400000, taskId: taskId })
      .filter(function (x) { return x.state === 'planned'; });
    return list.length ? list[0] : null;
  };

  /* ---------- 单次改期：预览（确认前不写入） ---------- */
  O.previewAdjust = function (phaseKey, newMs) {
    const o = O.byKey(phaseKey);
    const checks = [];
    const res = { ok: false, occ: o, checks: checks, blocking: [], conflicts: [], before: null, after: null };
    if (!o) { res.blocking.push('期次不存在或已不在排期范围内'); return res; }
    const t = T.get(o.taskId);
    const g = (t.triggers || []).find(function (x) { return x.id === o.triggerId; });
    const now = A.now();
    res.before = { originalPlannedMs: o.originalPlannedMs, adjustedPlannedMs: o.adjustedPlannedMs, state: o.state, revision: o.revision };
    res.after = { adjustedPlannedMs: newMs, state: o.state, revision: o.revision };
    // 可拖动前提
    if (o.state !== 'planned') { res.blocking.push('当前状态为「' + A.label('occState', o.state) + '」：历史、实际、执行中、取消与未知状态禁止拖动'); }
    if (o.originalPlannedMs <= now || o.adjustedPlannedMs <= now) res.blocking.push('已到计划时间或已过期：只能调整未来未开始的计划');
    if (o.runIds && o.runIds.length) res.blocking.push('该期次已关联执行记录，禁止拖动');
    if (t.status === 'paused') res.blocking.push('任务处于人工暂停：暂停期间不启动，改期后仍受暂停约束');
    if (A.state.sim.forcedDowntime) res.blocking.push('平台强制停机中：禁止提交改期');
    if (t.status === 'disabled' || t.status === 'closed' || t.status === 'draft') res.blocking.push('任务未启用（' + A.label('taskStatus', t.status) + '）：不生成新计划');
    // 生效期
    const tz = (g && g.tz) || A.DEFAULT_TZ;
    const dateStr = A.fmtDate(newMs, tz);
    const from = (g && g.effectiveFrom) || t.effectiveFrom, to = (g && g.effectiveTo) || t.effectiveTo;
    if (from && dateStr < from) res.blocking.push('调整后日期 ' + dateStr + ' 早于生效起日 ' + from);
    if (to && dateStr > to) res.blocking.push('调整后日期 ' + dateStr + ' 晚于生效止日 ' + to);
    checks.push({ name: '生效期限', ok: !(from && dateStr < from) && !(to && dateStr > to), text: (from || '—') + ' ~ ' + (to || '—') });
    // 窗口
    if (g && g.window) {
      const ws = A.parseTime(g.window.start), we = A.parseTime(g.window.end);
      const p = A.parts(newMs, tz);
      const m = p.H * 60 + p.M;
      const ok = m >= ws.H * 60 + ws.M && m <= we.H * 60 + we.M;
      checks.push({ name: '执行窗口', ok: ok, text: g.window.start + '–' + g.window.end });
      if (!ok) res.blocking.push('调整后时刻 ' + A.pad(p.H) + ':' + A.pad(p.M) + ' 不在执行窗口 ' + g.window.start + '–' + g.window.end + ' 内');
    } else checks.push({ name: '执行窗口', ok: true, text: '未配置窗口' });
    // 日历与工作日
    if (g && g.calendarRef) {
      const cal = A.cal.get(g.calendarRef.calendarId);
      const calTz = (cal && cal.tz) || tz;
      const calDate = A.fmtDate(newMs, calTz);
      const r = A.cal.resolve(g.calendarRef.calendarId, calDate, g.calendarRef.policy || 'follow', g.calendarRef.fixedVersion);
      if (!r.ok) { res.blocking.push('调整后日期日历依据缺失：' + r.text + '（不猜测）'); checks.push({ name: '日历版本', ok: false, text: r.text }); }
      else {
        checks.push({ name: '日历版本', ok: true, text: r.cal.name + ' ' + r.version + '（' + calDate + '）' });
        const ex = A.cal.platformExcluded(g.calendarRef.calendarId, calDate, { policy: g.calendarRef.policy, fixedVersion: g.calendarRef.fixedVersion });
        if (ex.ok && ex.excluded) { res.blocking.push('调整后日期命中平台排除：' + ex.reason); checks.push({ name: '平台排除', ok: false, text: ex.reason }); }
        else checks.push({ name: '平台排除', ok: true, text: '未命中' });
        if (A.rules.needsWorkday(g)) {
          const w = A.cal.isWorkday(g.calendarRef.calendarId, calDate, { policy: g.calendarRef.policy, fixedVersion: g.calendarRef.fixedVersion });
          if (!w.ok) { res.blocking.push('调整后日期工作日依据缺失：' + w.text); checks.push({ name: '工作日', ok: false, text: w.text }); }
          else if (!w.isWorkday) { res.blocking.push('调整后日期 ' + calDate + ' 非工作日（' + w.basis + '）'); checks.push({ name: '工作日', ok: false, text: w.basis }); }
          else checks.push({ name: '工作日', ok: true, text: w.basis });
        }
      }
    }
    // 任务排除
    const exList = ((g && g.exclusions) || []).concat(t.exclusions || []);
    if (exList.indexOf(dateStr) >= 0) { res.blocking.push('调整后日期命中任务排除：' + dateStr); checks.push({ name: '任务排除', ok: false, text: dateStr }); }
    else checks.push({ name: '任务排除', ok: true, text: '未命中' });
    // 资源与并发（同一必需资源范围的时间重叠）
    const myRes = T.resources(t).filter(function (r) { return r.required; });
    const others = O.list({ fromMs: newMs - 86400000, toMs: newMs + 86400000 }).filter(function (x) {
      return x.phaseKey !== phaseKey && (x.state === 'planned' || x.state === 'queued' || x.state === 'running');
    });
    myRes.forEach(function (r) {
      const clash = others.filter(function (x) {
        const ot = T.get(x.taskId);
        if (!ot) return false;
        return T.resources(ot).some(function (or) { return or.required && or.scope === r.scope; }) &&
          Math.abs((x.effectiveMs || 0) - newMs) < 60000;
      });
      if (clash.length) {
        const policy = (t.conflict && t.conflict.policy) || 'queue';
        const text = '资源 ' + r.scope + ' 在同一时刻已有 ' + clash.length + ' 个计划（' +
          clash.map(function (c) { return c.taskName; }).join('、') + '）';
        if (policy === 'parallel' && t.conflict.maxParallel > 1) {
          checks.push({ name: '资源互斥', ok: true, text: text + '：并行策略，按最大并发 ' + t.conflict.maxParallel + ' 判定；必需互斥不可绕过' });
          if (clash.length + 1 > t.conflict.maxParallel) res.blocking.push(text + '：超过最大并发 ' + t.conflict.maxParallel);
        } else if (policy === 'skip') {
          checks.push({ name: '资源互斥', ok: true, text: text + '：冲突策略为跳过，提交后该期次可能按策略跳过' });
        } else if (policy === 'keep_latest') {
          const sameScope = clash.every(function (c) { return T.bizScope(T.get(c.taskId)) === T.bizScope(t); });
          checks.push({ name: '资源互斥', ok: sameScope, text: text + (sameScope ? '：同一业务范围，保留最新策略可替换未开始请求' : '：不同业务范围不得互相覆盖') });
          if (!sameScope) res.blocking.push(text + '：不同业务范围不能互相替换');
        } else {
          checks.push({ name: '资源互斥', ok: true, text: text + '：串行排队，提交后进入就绪队列' });
        }
        res.conflicts.push({ resource: r.scope, items: clash.map(function (c) { return { phaseKey: c.phaseKey, taskName: c.taskName, effectiveMs: c.effectiveMs }; }) });
      } else {
        checks.push({ name: '资源互斥', ok: true, text: r.scope + ' 无同时刻占用' });
      }
    });
    // 数据可用期（补跑/改期不越必要数据可用期）
    const ver = T.verOf(t);
    if (ver && ver.backfillDataPolicy === 'period_snapshot' && newMs < o.originalPlannedMs) {
      checks.push({ name: '数据可用期', ok: true, text: '按原期次取数：调整后时间不改变取数口径（保留原业务日期）' });
    } else checks.push({ name: '数据可用期', ok: true, text: '无阻断' });
    checks.push({ name: '只改本期', ok: true, text: '仅调整本期；后续周期与模板版本不变；期次标识 ' + phaseKey + ' 保留' });
    res.ok = !res.blocking.length;
    return res;
  };

  O.commitAdjust = function (phaseKey, newMs, reason, expectRev) {
    const pv = O.previewAdjust(phaseKey, newMs);
    if (!pv.ok) return { ok: false, reason: '提交前复查未通过', blocking: pv.blocking, checks: pv.checks };
    const o = pv.occ;
    if (expectRev !== undefined && expectRev !== null && o.revision !== expectRev) {
      return { ok: false, reason: '期次修订号已变化（' + o.revision + ' ≠ ' + expectRev + '），请重新预览', blocking: ['提交时复查状态未通过'] };
    }
    const item = {
      phaseKey: phaseKey, taskId: o.taskId, triggerId: o.triggerId,
      originalPlannedMs: o.originalPlannedMs, adjustedPlannedMs: o.ruleAdjustedMs
    };
    const rec = O.ensureRec(item);
    const before = { adjustedPlannedMs: rec.override ? rec.override.toMs : rec.adjustedPlannedMs, state: rec.state };
    rec.override = { fromMs: before.adjustedPlannedMs, toMs: newMs, reason: reason || '', by: '原型操作者（隔离模拟）', atMs: A.now() };
    rec.adjustedPlannedMs = newMs;
    rec.revision = (rec.revision || 0) + 1;
    rec.history = rec.history || [];
    rec.history.push({ atMs: A.now(), action: 'adjust', fromMs: before.adjustedPlannedMs, toMs: newMs, reason: reason || '' });
    A.audit('occurrence_adjust', 'occurrence', phaseKey, 'rev' + rec.revision, {
      reason: reason || '',
      before: { adjustedPlannedMs: before.adjustedPlannedMs, state: before.state },
      after: { adjustedPlannedMs: newMs, state: rec.state, originalPlannedMs: rec.originalPlannedMs }
    });
    A.persist();
    return { ok: true, rec: rec };
  };

  O.revertAdjust = function (phaseKey, reason) {
    const rec = O.rec(phaseKey);
    if (!rec || !rec.override) return { ok: false, reason: '该期次没有单次调整记录' };
    const before = { adjustedPlannedMs: rec.override.toMs };
    rec.history.push({ atMs: A.now(), action: 'revert', fromMs: rec.override.toMs, toMs: rec.override.fromMs, reason: reason || '' });
    rec.adjustedPlannedMs = rec.override.fromMs;
    rec.override = null;
    rec.revision = (rec.revision || 0) + 1;
    A.audit('occurrence_revert', 'occurrence', phaseKey, 'rev' + rec.revision, {
      reason: reason || '', before: before, after: { adjustedPlannedMs: rec.adjustedPlannedMs }
    });
    A.persist();
    return { ok: true, rec: rec };
  };

  O.setState = function (phaseKey, state, note) {
    const rec = O.rec(phaseKey);
    if (!rec) return null;
    rec.state = state;
    rec.stateNote = note || '';
    rec.revision = (rec.revision || 0) + 1;
    A.persist();
    return rec;
  };

  /* 演示数据用：按显式事实落一条期次记录 */
  O.seedRec = function (o) {
    let r = O.rec(o.phaseKey);
    if (!r) {
      r = {
        phaseKey: o.phaseKey, taskId: o.taskId, triggerId: o.triggerId,
        originalPlannedMs: o.originalPlannedMs, adjustedPlannedMs: o.adjustedPlannedMs || o.originalPlannedMs,
        override: o.override || null, state: o.state || null, stateNote: o.note || '',
        runIds: o.runIds || [], revision: o.revision || 0, simOutcome: o.simOutcome || null, history: o.history || []
      };
      A.state.occurrences.push(r);
    } else {
      if (o.state) r.state = o.state;
      if (o.note) r.stateNote = o.note;
      if (o.override) r.override = o.override;
      if (o.simOutcome) r.simOutcome = o.simOutcome;
    }
    return r;
  };

  /* 任务卡片用：最近结果与异常摘要 */
  T.summary = function (t) {
    const last = T.lastResult(t.id);
    const next = O.nextOf(t.id);
    return {
      last: last,
      next: next,
      abnormal: T.abnormalCount(t.id)
    };
  };
})();
