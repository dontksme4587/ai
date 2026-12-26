/* 标准流程模板演示交互层（02-编排 · 05-原型）
 * 依赖：standard-templates.js（FLOW_TEMPLATE_SEED / META / TYPE_META）、app.html 引用的 app.js（openModal/toast/esc/renderCatalog）
 * 边界：只在 site/flow 内新增页签、抽屉、派生/编辑/模拟注册演示；不改 app.js、offline-api.js、其他模块页面与数据。
 * 所有注册、运行、版本与追溯内容均为原型模拟，不写入自动化任务模块、不执行真实业务动作。
 */
(function () {
  'use strict';

  const SEED = window.FLOW_TEMPLATE_SEED || {};
  const META = window.FLOW_TEMPLATE_SEED_META || {};
  const TYPE_META = window.FLOW_TEMPLATE_TYPE_META || {};
  const CURRENT_USER = META.currentUser || '演示用户';
  const OVERRIDE_KEY = 'flow_tpl_demo_overrides_v1';
  const REGISTRY_KEY = 'flow_tpl_demo_registry_v1';
  const TASKABLE = ['agent', 'capability_call', 'policy_call', 'metric_query', 'kg_query', 'subflow', 'human_task', 'human_verify', 'retry', 'compensation', 'wait'];
  const PROTECTED_TYPES = ['human_confirm', 'human_verify', 'human_task', 'exception', 'retry', 'compensation'];
  const NODE_W = 228, NODE_H = 150, COL_X = 24, ROW_Y = 24, COL_GAP = 286, ROW_GAP = 184;

  const byId = (id) => document.getElementById(id);
  const escH = (s) => (typeof window.esc === 'function' ? window.esc(s) : String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const pad = (n) => String(n).padStart(2, '0');
  function nowStr() { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function nowCompact() { const d = new Date(); return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()); }
  function notify(msg, type) { if (typeof window.toast === 'function') window.toast(msg, type); }
  function lsGet(key, fb) { try { const raw = window.localStorage.getItem(key); return raw ? JSON.parse(raw) : fb; } catch (e) { return fb; } }
  function lsSet(key, val) { try { window.localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; } }

  /* ============================================================
     存储：种子 + 本机 localStorage 中的派生模板/演示注册记录
     ============================================================ */
  let overrides = lsGet(OVERRIDE_KEY, {});
  let registry = lsGet(REGISTRY_KEY, []);
  if (!registry || !Array.isArray(registry)) registry = [];
  const promptDocs = {}; // 仅内存：一次性提示词文档，关闭抽屉/刷新页面即消失
  const lastSim = {};    // 仅内存：最近一次模拟运行结果
  let lastSaveError = '';

  function getDef(rec) {
    if (!rec) return null;
    if (rec.defs && rec.defs[rec.version]) return rec.defs[rec.version];
    const keys = rec.defs ? Object.keys(rec.defs) : [];
    if (keys.length) return rec.defs[keys[keys.length - 1]];
    return rec;
  }
  function allRecords() {
    const out = {};
    Object.keys(SEED).forEach((id) => { out[id] = clone(SEED[id]); });
    Object.keys(overrides || {}).forEach((id) => { out[id] = clone(overrides[id]); });
    return out;
  }
  function getRecord(flowId) {
    if (overrides && overrides[flowId]) return overrides[flowId];
    if (SEED[flowId]) return SEED[flowId];
    return null;
  }
  function persistOverrides() { lsSet(OVERRIDE_KEY, overrides || {}); }
  function persistRegistry() { lsSet(REGISTRY_KEY, registry || []); }
  function isOwnDerived(rec) { return !!rec && rec.templateType === 'user_derived' && rec.owner === CURRENT_USER; }
  function isProtectedNode(n, srcDef) {
    if (!n) return true;
    if (PROTECTED_TYPES.includes(n.type)) return true;
    if (n.humanConfirm) return true;
    if (srcDef) {
      const srcNode = (srcDef.nodes || []).find((x) => x.id === n.id);
      if (srcNode && (srcNode.humanConfirm || PROTECTED_TYPES.includes(srcNode.type))) return true;
    }
    return false;
  }
  function bumpVersion(v) {
    const m = String(v || '1.0').split('.');
    const major = parseInt(m[0], 10) || 1;
    const minor = parseInt(m[1], 10) || 0;
    return major + '.' + (minor + 1);
  }
  function layoutNodes(def) {
    let maxC = 0, maxR = 0;
    const layout = {};
    def.nodes.forEach((n) => {
      n.position = n.position || { c: 0, r: 0 };
      const c = n.position.c, r = n.position.r;
      if (c > maxC) maxC = c; if (r > maxR) maxR = r;
      layout[n.id] = { x: COL_X + c * COL_GAP, y: ROW_Y + r * ROW_GAP };
    });
    def.layout = layout;
    def.canvas = { width: COL_X + maxC * COL_GAP + NODE_W + 24, height: ROW_Y + maxR * ROW_GAP + NODE_H + 24, nodeW: NODE_W, nodeH: NODE_H };
    def.counts = { nodes: def.nodes.length, edges: def.edges.length };
    return def;
  }
  function recalcDef(def, rec, version) {
    def.version = version || def.version || '1.0';
    def.name = rec.name; def.purpose = rec.description;
    def.templateType = rec.templateType;
    def.derivedFrom = rec.derivedFrom || null;
    def.enabledOptionalControls = rec.enabledOptionalControls || [];
    const inc = {}; (def.edges || []).forEach((e) => { (inc[e.to] = inc[e.to] || []).push(e.from); });
    const cmap = {}; (def.controls || []).forEach((c) => { cmap[c.id] = c; });
    (def.nodes || []).forEach((n, i) => {
      n.no = i + 1;
      const prev = (inc[n.id] || []).map((pid) => (def.nodes || []).find((x) => x.id === pid)).filter(Boolean);
      n.humanConfirm = !!n.humanConfirm || ['human_confirm', 'human_verify', 'human_task'].includes(n.type) || /人工|用户/.test(n.executor || '');
      const attached = (n.controls || []).map((cid) => cmap[cid]).filter(Boolean);
      const mand = attached.filter((c) => c.level === 'mandatory');
      const isFail = ['exception', 'retry', 'compensation'].includes(n.type);
      n.mandatory = mand.length > 0 || n.humanConfirm || isFail;
      const reasons = [];
      mand.forEach((c) => { if (!reasons.includes(c.name)) reasons.push(c.name); });
      if (n.humanConfirm) reasons.push('人工确认节点');
      if (isFail) reasons.push('失败处理节点');
      n.mandatoryReason = reasons;
      if (!n.precondition || !String(n.precondition).trim()) {
        n.precondition = n.type === 'start' ? '由用户或上游模块发起（起始节点）' : (prev.length ? '前置节点「' + prev.map((x) => x.title).join(' / ') + '」完成后，输入：' + ((n.inputs || []).length ? n.inputs.join('、') : '上下文数据') : '输入：' + ((n.inputs || []).length ? n.inputs.join('、') : '上下文数据'));
      }
      if (!n.failureHandling) n.failureHandling = n.exception || '未配置：按失败处理，不静默跳过';
      if (rec.templateType === 'user_derived' && rec.derivedFrom) n.sourceLabel = '派生自 ' + rec.derivedFrom.name + ' v' + rec.derivedFrom.version + ' · 当前版本 v' + def.version;
      else n.sourceLabel = '系统预设 · ' + rec.name + ' v' + def.version;
      n.versionLabel = 'v' + def.version;
      n.taskDef = TASKABLE.includes(n.type) ? {
        taskName: rec.name + ' · ' + n.title,
        sourceTemplate: rec.name,
        flowVersion: def.version,
        triggerMode: '流程节点触发（演示）',
        nodeId: n.id, nodeType: n.type, executor: n.executor,
        status: '待注册（演示模拟）'
      } : null;
    });
    return layoutNodes(def);
  }

  function makeTaskDef(rec, o) {
    o = o || {};
    const version = rec.version || '1.0';
    const id = 'task-demo-' + nowCompact() + '-' + Math.floor(Math.random() * 900 + 100);
    return {
      taskId: id,
      taskName: (o.taskName || (rec.name + ' · 标准模板任务（演示）')).trim(),
      sourceTemplate: rec.name,
      sourceTemplateId: rec.flowId,
      flowVersion: version,
      triggerMode: o.triggerMode || rec.triggerMode || '手动触发（演示）',
      status: o.status || '已注册（演示模拟）',
      createdAt: nowStr(),
      mode: '演示模拟',
      note: '原型模拟注册：未写入自动化任务模块，未生成真实自动化任务，不代表真实业务执行。'
    };
  }
  function simulateRun(rec) {
    const key = rec.templateKey;
    if (key === 'strategy_reverse') {
      const doc = generatePromptDoc(rec.flowId);
      return {
        status: 'waiting_confirm',
        result: '演示模拟：读取已确认策略 → 检查五类依赖资产 → 生成缺失资产清单与 5 类分项提示词文档' + (doc ? '（一次性产物，' + doc.charCount + ' 字符，未落库、可下载）' : '') + '；当前停在「用户确认建设清单」，未确认前不开始建设（未真实执行）。',
        duration: '2.4s（模拟）', mode: '演示模拟'
      };
    }
    if (key === 'strategy_build') return { status: 'warning', result: '演示模拟：接收策略需求 → 查询指标/业务模型与历史策略 → 形成策略草稿；审计 Agent 退回 1 次后修复通过；当前停在「人工确认定版」等待用户确认（未真实执行、未发布策略）。', duration: '3.1s（模拟）', mode: '演示模拟' };
    if (key === 'strategy_match') return { status: 'waiting_confirm', result: '演示模拟：接收请求 → 检索并匹配候选策略 → 校验适用条件后判定为「多个匹配」，已返回候选列表等待用户/调用方确认（不会自动发布、启用或执行策略）。', duration: '1.8s（模拟）', mode: '演示模拟' };
    if (key === 'strategy_monitor') return { status: 'warning', result: '演示模拟：读取策略版本 → 检查执行数据与能力 → 采集执行结果时回执丢失，已进入核查状态并转人工核实（禁止直接重试，不把无反馈视为成功）。', duration: '2.9s（模拟）', mode: '演示模拟' };
    if (key === 'strategy_iterate') return { status: 'warning', result: '演示模拟：读取执行结果与监控审计结论 → 未达到目标，硬性退出条件校验未触发 → 完成偏差分析并形成策略修订建议，等待重新进入共识（未发布新版本）。', duration: '2.2s（模拟）', mode: '演示模拟' };
    return { status: 'success', result: '演示模拟：模板执行完成（不代表真实业务执行）。', duration: '1.0s（模拟）', mode: '演示模拟' };
  }

  function buildPromptDocText(rec, pd) {
    const strategyName = rec.name.replace(/流程$/, '策略（演示）');
    const lines = [];
    lines.push('# 分项提示词文档（一次性产物 · 原型）');
    lines.push('');
    lines.push('- 来源模板：' + rec.name + '（v' + rec.version + '）');
    lines.push('- 生成时间：' + nowStr());
    lines.push('- 说明：' + (pd.notice || ''));
    lines.push('');
    (pd.categories || []).forEach((c, i) => {
      lines.push('## ' + (i + 1) + '. ' + c.name + '（目标资产：' + c.target + '）');
      lines.push('');
      lines.push(String(c.content || '')
        .replace(/\{\{策略名称\}\}/g, strategyName)
        .replace(/\{\{策略版本\}\}/g, 'v' + rec.version)
        .replace(/\{\{缺失资产\}\}/g, '数据对象 1 项 / 指标模型 1 项 / 知识图谱实体 2 项（演示）'));
      lines.push('');
    });
    return lines.join('\n');
  }
  function generatePromptDoc(flowId) {
    const rec = getRecord(flowId);
    if (!rec) return null;
    const pd = getDef(rec).promptDoc || rec.promptDoc;
    if (!pd) return null;
    const categories = (pd.categories || []).map((c) => ({
      key: c.key, name: c.name, target: c.target,
      content: String(c.content || '')
        .replace(/\{\{策略名称\}\}/g, rec.name.replace(/流程$/, '策略（演示）'))
        .replace(/\{\{策略版本\}\}/g, 'v' + rec.version)
        .replace(/\{\{缺失资产\}\}/g, '数据对象 1 项 / 指标模型 1 项 / 知识图谱实体 2 项（演示）')
    }));
    const text = buildPromptDocText(rec, pd);
    const doc = { id: 'pd-' + nowCompact() + '-' + Math.floor(Math.random() * 900 + 100), generatedAt: nowStr(), title: pd.title || '分项提示词文档', notice: pd.notice || '', categories, text, charCount: text.length };
    promptDocs[flowId] = doc; // 仅内存：不写 localStorage / 不写库
    return doc;
  }
  function downloadText(filename, text) {
    try {
      if (window.OFD && typeof window.OFD.download === 'function') { window.OFD.download(filename, text, 'text/markdown'); return true; }
    } catch (e) { /* 回退到本页下载 */ }
    try {
      const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
      setTimeout(() => { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e) {} }, 300);
      return true;
    } catch (e) { return false; }
  }

  /* ============================================================
     校验 + 派生 + 保存 + 发布（全部带强制管控点保护）
     ============================================================ */
  function validateDerived(rec, srcDef) {
    const errs = [];
    const def = getDef(rec);
    if (!rec || rec.templateType !== 'user_derived') { errs.push('只有用户派生模板需要校验'); return errs; }
    if (!rec.derivedFrom || !rec.derivedFrom.flowId) errs.push('派生模板缺少来源追溯（derivedFrom）');
    if (!rec.versions || !rec.versions.length) errs.push('派生模板缺少版本记录（versions）');
    if (!srcDef) return errs;
    // 1) 强制管控点必须全部继承，不可删除
    (srcDef.controls || []).filter((c) => c.level === 'mandatory').forEach((sc) => {
      const hit = (def.controls || []).find((c) => c.id === sc.id && c.level === 'mandatory');
      if (!hit) errs.push('缺少强制管控点「' + sc.name + '」（' + sc.id + '）');
    });
    // 2) 人工确认点、失败处理节点不可删除
    (srcDef.nodes || []).filter((n) => n.humanConfirm || ['exception', 'retry', 'compensation'].includes(n.type)).forEach((sn) => {
      const hit = (def.nodes || []).find((n) => n.id === sn.id);
      if (!hit) errs.push('缺少受保护节点「' + sn.title + '」（' + (sn.humanConfirm ? '人工确认点' : '失败处理节点') + '）');
    });
    // 3) 强制退出条件（若来源模板有）不可删除
    if (srcDef.hardExits && srcDef.hardExits.length) {
      if (!rec.hardExits || rec.hardExits.length < srcDef.hardExits.length) errs.push('硬性退出条件不可删除');
    }
    // 4) 节点至少要保留开始与结束
    if (!(def.nodes || []).some((n) => n.type === 'start')) errs.push('缺少开始节点');
    if (!(def.nodes || []).some((n) => n.type === 'end')) errs.push('缺少结束节点');
    if (!(def.nodes || []).some((n) => n.type === 'human_confirm' || n.type === 'human_verify' || n.humanConfirm)) errs.push('缺少人工确认点');
    if (!(def.nodes || []).some((n) => ['exception', 'retry', 'compensation'].includes(n.type))) errs.push('缺少失败处理节点');
    return errs;
  }

  function deriveTemplate(sourceFlowId, opts) {
    opts = opts || {};
    const src = getRecord(sourceFlowId);
    if (!src) throw new Error('源模板不存在：' + sourceFlowId);
    if (src.status === 'disabled') throw new Error('已停用的模板不能派生，请选择在用模板');
    const srcDef = getDef(src);
    const id = 'tpl.derive.' + src.templateKey + '.' + Date.now().toString(36);
    const name = (opts.name || (src.name + '（派生）')).trim();
    if (!name) throw new Error('派生模板名称不能为空');
    const now = nowStr();
    const rec = {
      flowId: id, templateKey: src.templateKey, name, shortName: src.shortName,
      categoryKey: src.categoryKey, category: src.category, description: (opts.description || src.description || ''), goal: src.goal,
      triggerMode: src.triggerMode, tags: clone(src.tags || []),
      templateType: 'user_derived', systemPreset: false, source: '用户派生',
      owner: CURRENT_USER, ownerLabel: CURRENT_USER, lastModifiedBy: CURRENT_USER,
      createdAt: now, updatedAt: now,
      version: '1.0', status: 'draft', publishedVersion: null, draftVersion: '1.0', disabledVersion: null,
      derivedFrom: { flowId: src.flowId, name: src.name, version: src.version || getDef(src).version || '1.0' },
      enabledOptionalControls: [],
      contract: clone(src.contract || {}),
      promptDoc: src.promptDoc ? clone(src.promptDoc) : (srcDef.promptDoc ? clone(srcDef.promptDoc) : null),
      matchAttrs: src.matchAttrs ? clone(src.matchAttrs) : (srcDef.matchAttrs ? clone(srcDef.matchAttrs) : null),
      matchResults: src.matchResults ? clone(src.matchResults) : (srcDef.matchResults ? clone(srcDef.matchResults) : null),
      matchResultsNote: src.matchResultsNote || srcDef.matchResultsNote || null,
      feedbackSources: src.feedbackSources ? clone(src.feedbackSources) : (srcDef.feedbackSources ? clone(srcDef.feedbackSources) : null),
      states: src.states ? clone(src.states) : (srcDef.states ? clone(srcDef.states) : null),
      statesNote: src.statesNote || srcDef.statesNote || null,
      hardExits: (src.hardExits || srcDef.hardExits) ? clone(src.hardExits || srcDef.hardExits) : null,
      jumpBack: clone(src.jumpBack || srcDef.jumpBack || []),
      usageCount: 0, lastRunStatus: 'none', runs: [], exceptions: [], trace: null,
      versions: [{ version: '1.0', status: 'draft', publishedAt: null, draftAt: now, note: '由「' + src.name + ' v' + (src.version || getDef(src).version) + '」派生（草稿）', modifiedBy: CURRENT_USER }],
      defs: {}
    };
    const def = clone(srcDef);
    def.name = name;
    def.versions = clone(rec.versions);
    delete def.defs;
    rec.defs['1.0'] = recalcDef(def, rec, '1.0');
    rec.nodes = rec.defs['1.0'].nodes; rec.edges = rec.defs['1.0'].edges;
    rec.controls = rec.defs['1.0'].controls; rec.optionalControls = rec.defs['1.0'].optionalControls;
    rec.canvas = rec.defs['1.0'].canvas; rec.layout = rec.defs['1.0'].layout; rec.counts = rec.defs['1.0'].counts;
    overrides[id] = rec;
    persistOverrides();
    return rec;
  }

  function buildFromWorking(rec, working, nextVersion) {
    const curDef = getDef(rec);
    const def = clone(curDef);
    def.name = (working.name || rec.name).trim() || rec.name;
    def.version = nextVersion;
    def.purpose = working.purpose !== undefined ? working.purpose : rec.description;
    def.templateType = rec.templateType;
    def.derivedFrom = rec.derivedFrom ? clone(rec.derivedFrom) : null;
    def.enabledOptionalControls = clone(working.enabledOptionalControls || []);
    def.nodes = clone(working.nodes || []);
    const ids = new Set(def.nodes.map((n) => n.id));
    def.edges = clone(working.edges || []).filter((e) => ids.has(e.from) && ids.has(e.to));
    // 强制管控点与可选管控点定义始终保留，只允许切换可选管控是否启用
    def.controls = clone(curDef.controls || rec.controls || []);
    def.optionalControls = clone(curDef.optionalControls || rec.optionalControls || []);
    delete def.defs;
    const enriched = recalcDef(def, rec, nextVersion);
    return enriched;
  }

  function saveWorking(flowId, working) {
    lastSaveError = '';
    const rec = overrides[flowId] || getRecord(flowId);
    if (!rec) throw new Error('模板不存在');
    if (rec.templateType !== 'user_derived') throw new Error('系统预设模板只读，请先「派生模板」后再编辑');
    if (rec.owner !== CURRENT_USER) throw new Error('仅原作者（' + rec.owner + '）可编辑该派生模板；当前演示用户为「' + CURRENT_USER + '」');
    if (rec.status === 'disabled') throw new Error('已停用的派生模板不可编辑');
    const src = getRecord(rec.derivedFrom.flowId);
    const srcDef = src ? getDef(src) : null;
    const candidate = clone(rec);
    const nextVersion = bumpVersion(rec.version);
    const now = nowStr();
    candidate.name = (working.name || rec.name).trim();
    if (!candidate.name) { lastSaveError = '模板名称不能为空'; throw new Error(lastSaveError); }
    candidate.description = working.purpose !== undefined ? working.purpose : rec.description;
    candidate.enabledOptionalControls = clone(working.enabledOptionalControls || []);
    candidate.version = nextVersion;
    candidate.lastModifiedBy = CURRENT_USER;
    candidate.updatedAt = now;
    candidate.defs = {};
    candidate.defs[nextVersion] = buildFromWorking(rec, working, nextVersion);
    const def = candidate.defs[nextVersion];
    candidate.nodes = def.nodes; candidate.edges = def.edges; candidate.controls = def.controls; candidate.optionalControls = def.optionalControls;
    candidate.canvas = def.canvas; candidate.layout = def.layout; candidate.counts = def.counts;
    // 版本记录只追加、不清空
    const versions = clone(rec.versions || []);
    if (rec.status === 'published') {
      versions.forEach((v) => { if (v.version === rec.version && v.status === 'published') { v.status = 'superseded'; v.supersededBy = nextVersion; } });
      versions.push({ version: nextVersion, status: 'published', publishedAt: now, note: '编辑派生模板（名称/说明/可选管控/节点）', modifiedBy: CURRENT_USER, enabledOptionalControls: clone(candidate.enabledOptionalControls) });
      candidate.publishedVersion = nextVersion;
    } else {
      versions.forEach((v) => { if (v.version === rec.version && v.status === 'draft') { v.status = 'superseded'; v.supersededBy = nextVersion; } });
      versions.push({ version: nextVersion, status: 'draft', publishedAt: null, draftAt: now, note: '编辑派生模板（草稿，名称/说明/可选管控/节点）', modifiedBy: CURRENT_USER, enabledOptionalControls: clone(candidate.enabledOptionalControls) });
      candidate.draftVersion = nextVersion;
    }
    candidate.versions = versions;
    candidate.derivedFrom = clone(rec.derivedFrom);
    candidate.trace = rec.trace || null;
    const errs = validateDerived(candidate, srcDef);
    if (errs.length) { lastSaveError = errs.join('；'); throw new Error('保存被拒绝：' + lastSaveError); }
    overrides[flowId] = candidate;
    persistOverrides();
    return candidate;
  }

  function publishDerived(flowId) {
    const rec = overrides[flowId] || getRecord(flowId);
    if (!rec || rec.templateType !== 'user_derived') throw new Error('只有用户派生模板可以发布');
    if (rec.owner !== CURRENT_USER) throw new Error('仅原作者可发布该派生模板');
    if (rec.status !== 'draft') throw new Error('只有草稿状态的派生模板可以发布');
    const src = getRecord(rec.derivedFrom.flowId);
    const candidate = clone(rec);
    const now = nowStr();
    candidate.status = 'published';
    candidate.publishedVersion = candidate.version;
    candidate.draftVersion = null;
    candidate.updatedAt = now;
    candidate.lastModifiedBy = CURRENT_USER;
    candidate.versions = (rec.versions || []).map((v) => v.version === rec.version && v.status === 'draft' ? Object.assign({}, v, { status: 'published', publishedAt: now, note: '派生模板发布（演示发布，可被所有用户选择使用）' }) : v);
    const errs = validateDerived(candidate, src ? getDef(src) : null);
    if (errs.length) throw new Error('发布被拒绝：' + errs.join('；'));
    overrides[flowId] = candidate;
    persistOverrides();
    return candidate;
  }

  // 显式防护 API（供 UI 与验收测试调用）：尝试删除受保护内容必须被拒绝
  function tryDeleteNode(flowId, nodeId) {
    const rec = getRecord(flowId);
    if (!rec) return { ok: false, reason: '模板不存在' };
    if (rec.templateType !== 'user_derived') return { ok: false, reason: '系统预设模板只读，不能删除节点' };
    const def = getDef(rec);
    const node = (def.nodes || []).find((n) => n.id === nodeId);
    if (!node) return { ok: false, reason: '节点不存在' };
    const src = rec.derivedFrom ? getRecord(rec.derivedFrom.flowId) : null;
    if (isProtectedNode(node, src ? getDef(src) : null)) {
      const why = node.humanConfirm ? '人工确认点' : (['exception', 'retry', 'compensation'].includes(node.type) ? '失败处理节点' : '强制管控节点');
      return { ok: false, reason: '「' + node.title + '」为' + why + '，派生模板不能删除', protected: true };
    }
    return { ok: true };
  }
  function tryDeleteMandatoryControl(flowId, controlId) {
    const rec = getRecord(flowId);
    if (!rec) return { ok: false, reason: '模板不存在' };
    const def = getDef(rec);
    const ctrl = (def.controls || []).find((c) => c.id === controlId);
    if (!ctrl) return { ok: false, reason: '管控点不存在' };
    if (ctrl.level === 'mandatory') return { ok: false, reason: '「' + ctrl.name + '」为系统预设强制管控点，派生模板必须继承，不可删除', protected: true };
    return { ok: true };
  }
  function resetDemoOverrides() { overrides = {}; registry = []; lastSaveError = ''; persistOverrides(); persistRegistry(); Object.keys(promptDocs).forEach((k) => delete promptDocs[k]); }

  /* ============================================================
     页面渲染：页签切换 + 模板列表
     ============================================================ */
  const ui = { view: 'templates', cat: 'all', source: '', status: '', q: '' };
  const drawer = { flowId: null, tab: 'overview', edit: false, working: null, highlight: null };

  function catLabel(key) {
    const cm = (META.categoryMeta || {})[key];
    if (cm) return cm.label;
    const rec = Object.values(allRecords()).find((r) => r.categoryKey === key);
    return rec ? rec.category : key;
  }
  function catColor(key) {
    const cm = (META.categoryMeta || {})[key];
    return (cm && cm.color) || 'blue';
  }
  function catIcon(key) {
    const cm = (META.categoryMeta || {})[key];
    return (cm && cm.short ? cm.short.slice(0, 1) : '模');
  }
  function statusBadge(rec) {
    const map = { published: '已发布', draft: '草稿', disabled: '已停用' };
    return '<span class="tpl-badge ' + escH(rec.status) + '">' + (map[rec.status] || rec.status) + '</span>';
  }
  function typeBadge(rec) {
    return rec.templateType === 'system_preset' ? '<span class="tpl-badge sys">系统预设</span>' : '<span class="tpl-badge derived">用户派生</span>';
  }
  function accessOf(rec) {
    if (rec.templateType === 'system_preset') return '只读（系统预设）';
    if (isOwnDerived(rec)) return '可编辑（原作者：' + rec.owner + '）';
    return '只读（非原作者，作者：' + rec.owner + '）';
  }
  function ownerOf(rec) { return rec.owner || rec.ownerLabel || '系统'; }

  function updateTabCounts() {
    try {
      if (typeof S !== 'undefined' && S && Array.isArray(S.flows)) byId('ctabFlowsCount').textContent = String(S.flows.length);
      const t = byId('ctabTplCount'); if (t) t.textContent = String(Object.keys(allRecords()).length);
      const cu = byId('tplCurUser'); if (cu) cu.textContent = CURRENT_USER;
    } catch (e) {}
  }

  function switchTab(v) {
    ui.view = v;
    document.querySelectorAll('#flowViewTabs .ctab').forEach((b) => b.classList.toggle('on', b.dataset.vtab === v));
    const filters = document.querySelector('#catalogView > .cat-filters');
    const tplView = byId('tplView');
    const grid = byId('catGrid'), empty = byId('catEmpty');
    if (v === 'templates') {
      if (filters) filters.hidden = true;
      if (grid) grid.hidden = true;
      if (empty) empty.hidden = true;
      if (tplView) tplView.hidden = false;
      renderTemplateList();
    } else {
      if (tplView) tplView.hidden = true;
      if (filters) filters.hidden = false;
      if (typeof window.renderCatalog === 'function') window.renderCatalog();
    }
    updateTabCounts();
  }

  function filteredTemplates() {
    const recs = Object.values(allRecords());
    const q = (ui.q || '').trim().toLowerCase();
    return recs.filter((r) => {
      if (ui.cat !== 'all' && r.categoryKey !== ui.cat) return false;
      if (ui.source === 'system' && r.templateType !== 'system_preset') return false;
      if (ui.source === 'mine' && !(r.templateType === 'user_derived' && r.owner === CURRENT_USER)) return false;
      if (ui.source === 'others' && !(r.templateType === 'user_derived' && r.owner !== CURRENT_USER)) return false;
      if (ui.status && r.status !== ui.status) return false;
      if (q) {
        const hay = [r.name, r.description, r.category, r.owner, r.flowId, r.templateKey].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      if (a.templateType !== b.templateType) return a.templateType === 'system_preset' ? -1 : 1;
      const ka = (META.templateKeys || []).indexOf(a.templateKey);
      const kb = (META.templateKeys || []).indexOf(b.templateKey);
      if (ka !== kb) return ka - kb;
      return String(a.name).localeCompare(String(b.name), 'zh');
    });
  }

  function renderCats() {
    const box = byId('tplCats'); if (!box) return;
    const recs = Object.values(allRecords());
    const keys = ['all'].concat(META.templateKeys || ['strategy_build', 'strategy_reverse', 'strategy_match', 'strategy_monitor', 'strategy_iterate']);
    box.innerHTML = keys.map((k) => {
      const n = k === 'all' ? recs.length : recs.filter((r) => r.categoryKey === k).length;
      const label = k === 'all' ? '全部模板' : catLabel(k);
      return '<button class="tpl-cat-btn' + (ui.cat === k ? ' on' : '') + '" data-tplcat="' + escH(k) + '">' + escH(label) + ' <span class="n">' + n + '</span></button>';
    }).join('');
    box.querySelectorAll('[data-tplcat]').forEach((b) => {
      b.onclick = () => { ui.cat = b.dataset.tplcat; renderTemplateList(); };
    });
  }

  function cardHtml(rec) {
    const def = getDef(rec);
    const mandCount = (def.controls || []).filter((c) => c.level === 'mandatory').length;
    const optCount = (def.optionalControls || []).length;
    const srcLine = rec.templateType === 'system_preset'
      ? '来源：<b>系统内置</b>（系统预设 v' + escH(rec.version) + '）'
      : '来源：<b>派生自「' + escH(rec.derivedFrom ? rec.derivedFrom.name : '—') + ' v' + escH(rec.derivedFrom ? rec.derivedFrom.version : '—') + '」</b>';
    const disabled = rec.status === 'disabled';
    const own = isOwnDerived(rec);
    return '<div class="tpl-card' + (disabled ? ' disabled' : '') + '" data-tpl-card="' + escH(rec.flowId) + '" role="button" tabindex="0">'
      + '<div class="tc-top"><div class="tc-ico c-' + catColor(rec.categoryKey) + '">' + escH(catIcon(rec.categoryKey)) + '</div><div class="tc-main">'
      + '<div class="tc-name">' + escH(rec.name) + '</div>'
      + '<div class="tc-cat">' + escH(catLabel(rec.categoryKey)) + ' · 模板标识 ' + escH(rec.flowId) + '</div>'
      + '<div class="tc-badges">' + typeBadge(rec) + statusBadge(rec) + '<span class="tpl-badge version">v' + escH(rec.version) + '</span>'
      + (rec.templateType === 'system_preset' ? '<span class="tpl-badge ro">只读 · 仅可选择或派生</span>' : (own ? '<span class="tpl-badge derived">原作者可编辑</span>' : '<span class="tpl-badge ro">只读 · 非原作者</span>'))
      + '</div></div></div>'
      + '<div class="tc-purpose">' + escH(rec.description || '') + '</div>'
      + '<div class="tc-stats"><span class="tpl-chip">节点 ' + (def.nodes || []).length + '</span><span class="tpl-chip mand">强制管控 ' + mandCount + '</span><span class="tpl-chip opt">可选管控 ' + optCount + '</span><span class="tpl-chip">引用 ' + (rec.usageCount || 0) + '</span></div>'
      + '<div class="tc-src">' + srcLine + '<br>作者/拥有人：<b>' + escH(ownerOf(rec)) + '</b> · 最后修改人：<b>' + escH(rec.lastModifiedBy || ownerOf(rec)) + '</b> · 最后修改：' + escH(rec.updatedAt || rec.createdAt || '—') + '</div>'
      + '<div class="tc-actions">'
      + '<button class="btn tiny accent" data-tact="detail" data-flow="' + escH(rec.flowId) + '">查看详情</button>'
      + '<button class="btn tiny soft-green" data-tact="use" data-flow="' + escH(rec.flowId) + '"' + (disabled ? ' disabled title="已停用模板不可选用"' : '') + '>使用模板</button>'
      + '<button class="btn tiny soft-purple" data-tact="derive" data-flow="' + escH(rec.flowId) + '">派生模板</button>'
      + (own && !disabled ? '<button class="btn tiny" data-tact="edit" data-flow="' + escH(rec.flowId) + '">' + (rec.status === 'draft' ? '继续编辑' : '编辑模板') + '</button>' : '')
      + '</div></div>';
  }

  function renderTemplateList() {
    renderCats();
    const list = filteredTemplates();
    const box = byId('tplList'), empty = byId('tplEmpty');
    if (!box) return;
    byId('tplCount').textContent = list.length + ' 个模板' + (list.length !== Object.keys(allRecords()).length ? '（共 ' + Object.keys(allRecords()).length + '）' : '');
    if (!list.length) { box.innerHTML = ''; box.hidden = true; if (empty) empty.hidden = false; }
    else {
      box.hidden = false; if (empty) empty.hidden = true;
      box.innerHTML = list.map(cardHtml).join('');
      box.querySelectorAll('[data-tpl-card]').forEach((el) => {
        const fid = el.dataset.tplCard;
        el.addEventListener('click', (e) => { if (e.target.closest('button') || e.target.closest('input')) return; openDrawer(fid); });
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDrawer(fid); } });
      });
      box.querySelectorAll('[data-tact]').forEach((b) => {
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const fid = b.dataset.flow, act = b.dataset.tact;
          const rec = getRecord(fid); if (!rec) return;
          if (act === 'detail') openDrawer(fid);
          else if (act === 'use') openUseModal(rec, { run: false });
          else if (act === 'derive') openDeriveModal(rec);
          else if (act === 'edit') { startEditFor(fid); }
        });
      });
    }
    updateTabCounts();
  }

  /* ============================================================
     详情抽屉
     ============================================================ */
  function closeDrawer() {
    byId('tplDrawerRoot').innerHTML = '';
    // 一次性提示词文档不跨打开保留；重新打开需重新生成
    Object.keys(promptDocs).forEach((k) => delete promptDocs[k]);
    drawer.flowId = null; drawer.edit = false; drawer.working = null; drawer.highlight = null;
    cvState.flowId = null; cvState.sel = null; cvState.layout = null;
  }
  function openDrawer(flowId, opts) {
    opts = opts || {};
    const rec = getRecord(flowId);
    if (!rec) { notify('模板不存在：' + flowId, 'err'); return; }
    drawer.flowId = flowId;
    cvState.flowId = flowId; cvState.sel = null; cvState.scale = 1; cvState.mode = 'fit'; cvState.layout = null;
    drawer.tab = opts.tab || 'overview';
    drawer.edit = false; drawer.working = null;
    drawer.highlight = opts.node || null;
    renderDrawer();
  }
  function startEditFor(flowId) {
    const rec = getRecord(flowId);
    if (!rec) return;
    if (!isOwnDerived(rec)) { notify(rec.templateType === 'system_preset' ? '系统预设模板只读，请先「派生模板」后再编辑' : '仅原作者（' + rec.owner + '）可编辑该派生模板', 'err'); return; }
    if (rec.status === 'disabled') { notify('已停用的派生模板不可编辑', 'err'); return; }
    const def = getDef(rec);
    drawer.flowId = flowId;
    drawer.edit = true;
    drawer.working = { name: rec.name, purpose: rec.description || '', enabledOptionalControls: clone(rec.enabledOptionalControls || []), nodes: clone(def.nodes || []), edges: clone(def.edges || []) };
    if (!drawer.tab || drawer.tab === 'versions') drawer.tab = 'overview';
    renderDrawer();
  }
  function cancelEdit() { drawer.edit = false; drawer.working = null; renderDrawer(); }
  function saveEdit() {
    const rec = getRecord(drawer.flowId);
    if (!rec || !drawer.working) return;
    try {
      const saved = saveWorking(rec.flowId, drawer.working);
      drawer.edit = false; drawer.working = null;
      renderDrawer();
      renderTemplateList();
      notify('已保存派生模板修改，生成新版本 v' + saved.version + '（演示）');
    } catch (e) {
      notify(e.message || '保存失败', 'err');
      renderDrawer();
    }
  }
  function publishCurrent() {
    const rec = getRecord(drawer.flowId); if (!rec) return;
    try {
      publishDerived(rec.flowId);
      renderDrawer(); renderTemplateList();
      notify('派生模板已发布（演示发布，可被所有用户选择使用）');
    } catch (e) { notify(e.message || '发布失败', 'err'); }
  }

  function drawerRec() { return getRecord(drawer.flowId); }
  function activeDef(rec) { return getDef(rec); }
  function activeObj(rec) { return (rec.templateType === 'user_derived' && rec.owner === CURRENT_USER && drawer.edit && drawer.working) ? null : rec; }

  function metaLine(rec) {
    const def = activeDef(rec);
    const src = rec.templateType === 'system_preset' ? '系统内置（系统预设）' : '派生自「' + (rec.derivedFrom ? rec.derivedFrom.name + ' v' + rec.derivedFrom.version : '—') + '」';
    return '<div class="td-meta">'
      + '<div><span class="mk">创建方式</span><span class="mv">' + (rec.templateType === 'system_preset' ? '系统预设模板' : '用户派生模板') + '</span></div>'
      + '<div><span class="mk">来源</span><span class="mv">' + escH(src) + '</span></div>'
      + '<div><span class="mk">当前版本</span><span class="mv">v' + escH(rec.version) + '（' + (rec.status === 'published' ? '已发布' : rec.status === 'draft' ? '草稿' : '已停用') + '）</span></div>'
      + '<div><span class="mk">模板状态</span><span class="mv">' + (rec.status === 'published' ? '在用 · 已发布' : rec.status === 'draft' ? '草稿（未发布）' : '已停用（保留历史，不再被新流程选用）') + '</span></div>'
      + '<div><span class="mk">作者/拥有者</span><span class="mv">' + escH(ownerOf(rec)) + '</span></div>'
      + '<div><span class="mk">最后修改人</span><span class="mv">' + escH(rec.lastModifiedBy || ownerOf(rec)) + '（' + escH(rec.updatedAt || rec.createdAt || '—') + '）</span></div>'
      + '<div><span class="mk">节点/连线</span><span class="mv">' + (def.nodes || []).length + ' 个节点 · ' + (def.edges || []).length + ' 条连线</span></div>'
      + '<div><span class="mk">演示用户</span><span class="mv">' + escH(CURRENT_USER) + '（固定演示身份）</span></div>'
      + '</div>';
  }
  function accessBanner(rec) {
    if (rec.templateType === 'system_preset') return '<div class="td-access sys"><b>只读 · 系统预设模板</b>：可直接「使用模板」或「派生模板」；不能直接修改。修改必须先「派生模板」，派生模板继承全部强制管控点。</div>';
    if (isOwnDerived(rec)) {
      if (drawer.edit) return '<div class="td-access mine"><b>编辑中 · 原作者（' + escH(CURRENT_USER) + '）</b>：可修改名称、说明、普通节点、可选管控与业务参数；<b>强制管控点、人工确认点、版本记录、来源追溯和失败处理节点不可删除</b>。保存后自动生成新版本并保留旧版本记录。</div>';
      return '<div class="td-access mine"><b>可编辑 · 原作者（' + escH(CURRENT_USER) + '）</b>：可编辑名称、说明、普通节点、可选管控与业务参数；强制管控点、人工确认点、版本记录、来源追溯和失败处理节点不可删除。派生模板可被所有用户选择使用。</div>';
    }
    return '<div class="td-access other"><b>只读 · 非原作者</b>：原作者为「' + escH(rec.owner) + '」，当前演示用户「' + escH(CURRENT_USER) + '」不能编辑；可查看详情、选择使用或派生自己的版本。</div>';
  }

  function jumpHtml(rec) {
    const def = activeDef(rec);
    const list = def.jumpBack || rec.jumpBack || [];
    if (!list.length) return '';
    return '<div class="tpl-sec"><h4>流程回跳关系</h4><div class="jump-list">' + list.map((j) => {
      const target = getRecord(j.toFlowId);
      const tname = target ? target.name : j.toName;
      const ver = target ? (' v' + target.version) : '';
      return '<div class="jump-item"><span>' + escH(j.label || '回跳') + '</span><span>→</span><span class="j-to">' + escH(tname) + ver + '</span><span class="j-node">节点：' + escH(j.nodeId || '—') + ' · ' + escH(j.nodeTitle || '—') + '</span>'
        + (target ? '<button class="btn tiny" data-jumpflow="' + escH(j.toFlowId) + '" data-jumpnode="' + escH(j.nodeId || '') + '">查看目标模板</button>' : '') + '</div>';
    }).join('') + '</div></div>';
  }

  function specialOverview(rec, def) {
    let html = '';
    if (def.promptDoc) {
      const doc = promptDocs[rec.flowId];
      html += '<div class="tpl-sec" id="promptDocSec"><h4>分项提示词文档（一次性产物）</h4>'
        + '<div class="tpl-text">' + escH(def.promptDoc.notice || '') + '</div>'
        + '<div class="chip-row" style="margin-top:6px">' + (def.promptDoc.categories || []).map((c) => '<span class="tpl-chip">' + escH(c.name) + '</span>').join('') + '</div>'
        + '<div class="prompt-actions"><button class="btn sm accent" id="genPromptDocBtn">' + (doc ? '重新生成分项提示词文档（一次性）' : '生成分项提示词文档（一次性）') + '</button>'
        + (doc ? '<button class="btn sm" id="dlPromptDocBtn">下载 Markdown</button><span class="prompt-meta">已生成：' + escH(doc.id) + ' · ' + escH(doc.generatedAt) + ' · ' + doc.charCount + ' 字符</span>' : '<span class="prompt-meta">尚未生成（不落库、不保存到浏览器存储）</span>')
        + '</div>'
        + (doc ? '<div style="margin-top:8px">' + doc.categories.map((c) => '<div class="prompt-cat"><div class="p-head">' + escH(c.name) + '</div><pre>' + escH(c.content) + '</pre></div>').join('') + '</div>' : '')
        + '<div class="one-time-note">一次性产物：仅在本次页面内存中生成，不写入数据库、不保存到浏览器存储；可下载保存；刷新页面、关闭或重新打开抽屉后不默认保留，重新执行模板可再次生成。</div>'
        + '</div>';
    }
    if (rec.matchAttrs && rec.matchAttrs.length) {
      html += '<div class="tpl-sec"><h4>匹配属性（' + rec.matchAttrs.length + ' 项）</h4><div class="chip-row">' + rec.matchAttrs.map((a) => '<span class="tpl-chip">' + escH(a) + '</span>').join('') + '</div>'
        + '<h4 style="margin-top:10px">匹配结果分类（4 类）</h4><div class="kv-grid">' + rec.matchResults.map((r) => '<div><span class="k">' + escH(r.name) + '</span><span class="v">' + escH(r.desc) + '</span></div>').join('') + '</div>'
        + (rec.matchResultsNote ? '<div class="hint" style="margin-top:6px">' + escH(rec.matchResultsNote) + '</div>' : '') + '</div>';
    }
    if (rec.states && rec.states.length) {
      html += '<div class="tpl-sec"><h4>四态区分（不得等同）</h4><div class="chip-row">' + rec.states.map((s) => '<span class="tpl-chip on">' + escH(s) + '</span>').join('') + '</div>'
        + (rec.statesNote ? '<div class="hint" style="margin-top:4px">' + escH(rec.statesNote) + '</div>' : '')
        + (rec.feedbackSources ? '<h4 style="margin-top:10px">反馈来源（' + rec.feedbackSources.length + ' 项）</h4><div class="chip-row">' + rec.feedbackSources.map((s) => '<span class="tpl-chip">' + escH(s) + '</span>').join('') + '</div>' : '') + '</div>';
    }
    if (def.hardExits && def.hardExits.length) {
      html += '<div class="tpl-sec" id="hardExitSec"><h4>硬性退出条件（' + def.hardExits.length + ' 条 · 强制管控 · 不可删除）</h4>'
        + def.hardExits.map((h, i) => '<div class="tctl mand"><div class="tctl-ico">🔒</div><div class="tctl-main"><div class="tctl-name">' + (i + 1) + '. ' + escH(h.name) + '</div><div class="tctl-rule">' + escH(h.desc) + ' → ' + escH(h.action) + '</div></div><div class="tctl-right">强制退出</div></div>').join('')
        + '<div class="hint">其余管控点作为可选配置，由用户在派生模板时决定是否启用。</div></div>';
    }
    return html;
  }

  /* ============================================================
     只读流程画布（v10）：按执行顺序布局 + 方向箭头 + 节点详情 + 缩放
     ============================================================ */
  const CV_NW = 214, CV_NH = 96, CV_GAP_X = 44, CV_GAP_Y = 30, CV_PAD = 26;
  const cvState = { flowId: null, sel: null, scale: 1, mode: 'fit', layout: null };
  function cvXml(s) { return String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function cvPct(v) { return Math.round(v * 100) + '%'; }
  function cvLayoutOf(def) {
    const nodes = (def && def.nodes) || [];
    const edges = (def && def.edges) || [];
    const ids = {}; nodes.forEach((n) => { ids[n.id] = n; });
    const outMap = {}, inMap = {};
    nodes.forEach((n) => { outMap[n.id] = []; inMap[n.id] = []; });
    edges.forEach((e) => { if (ids[e.from] && ids[e.to]) { outMap[e.from].push(e); inMap[e.to].push(e); } });
    // 1) 识别回退/循环连线（DFS 栈内回边）用于布局分层，但仍绘制全部连线
    const visit = {}, back = new Set();
    const ordered = nodes.slice().sort((a, b) => (a.no || 0) - (b.no || 0)).map((n) => n.id);
    function dfs(u) {
      visit[u] = 1;
      (outMap[u] || []).forEach((e) => {
        const v = e.to;
        if (visit[v] === 1) back.add(e.from + '->' + e.to);
        else if (!visit[v]) dfs(v);
      });
      visit[u] = 2;
    }
    ordered.forEach((id) => { if (!visit[id]) dfs(id); });
    // 2) 按前向边做最长路径分层：层号=执行顺序（左→右列）
    const fwdOut = {}, fwdIn = {}, indeg = {};
    nodes.forEach((n) => { fwdOut[n.id] = []; fwdIn[n.id] = []; indeg[n.id] = 0; });
    edges.forEach((e) => {
      if (ids[e.from] && ids[e.to] && !back.has(e.from + '->' + e.to)) { fwdOut[e.from].push(e.to); fwdIn[e.to].push(e.from); indeg[e.to] += 1; }
    });
    const layer = {}, q = [];
    nodes.forEach((n) => { if (indeg[n.id] === 0) { layer[n.id] = 0; q.push(n.id); } });
    let qi = 0;
    while (qi < q.length) {
      const u = q[qi++];
      (fwdOut[u] || []).forEach((v) => {
        layer[v] = Math.max(layer[v] === undefined ? 0 : layer[v], layer[u] + 1);
        indeg[v] -= 1;
        if (indeg[v] === 0) q.push(v);
      });
    }
    nodes.forEach((n) => { if (layer[n.id] === undefined) layer[n.id] = 0; });
    // 3) 同层节点按原编号排序，纵向排布（分支/异常上下展开）
    const cols = {};
    nodes.forEach((n) => { const l = layer[n.id]; (cols[l] = cols[l] || []).push(n); });
    const colKeys = Object.keys(cols).map(Number).sort((a, b) => a - b);
    colKeys.forEach((l) => cols[l].sort((a, b) => (a.no || 0) - (b.no || 0)));
    const pos = {}; let maxRows = 1;
    colKeys.forEach((l, ci) => {
      maxRows = Math.max(maxRows, cols[l].length);
      cols[l].forEach((n, ri) => { pos[n.id] = { x: CV_PAD + ci * (CV_NW + CV_GAP_X), y: CV_PAD + ri * (CV_NH + CV_GAP_Y), layer: l }; });
    });
    const W = CV_PAD * 2 + colKeys.length * CV_NW + Math.max(0, colKeys.length - 1) * CV_GAP_X;
    const H = CV_PAD * 2 + maxRows * CV_NH + Math.max(0, maxRows - 1) * CV_GAP_Y;
    return { nodes, edges, ids, pos, layer, back, W, H, cols: colKeys.length, maxRows };
  }
  function cvNodeBadges(n) {
    const isFail = ['exception', 'retry', 'compensation'].includes(n.type);
    let b = '';
    if (n.mandatory) b += '<span class="cv-badge mand">🔒 强制</span>';
    if (n.humanConfirm) b += '<span class="cv-badge human">人工确认</span>';
    if (isFail) b += '<span class="cv-badge fail">失败处理</span>';
    return b;
  }
  function cvEdgesSvg(lay) {
    const parts = [];
    lay.edges.forEach((e) => {
      const sp = lay.pos[e.from], tp = lay.pos[e.to];
      if (!sp || !tp) return;
      const isBack = lay.back.has(e.from + '->' + e.to);
      const sameCol = Math.abs(sp.x - tp.x) < 1;
      let d = '', cls = 'cv-edge fwd';
      if (isBack || (tp.x < sp.x)) {
        cls = 'cv-edge back';
        const sx = sp.x + CV_NW / 2, sy = sp.y + CV_NH, tx = tp.x + CV_NW / 2, ty = tp.y + CV_NH;
        const dip = Math.max(sy, ty) + 42 + Math.min(54, Math.abs(sy - ty) * 0.12);
        d = 'M ' + sx + ' ' + sy + ' C ' + sx + ' ' + dip + ', ' + tx + ' ' + dip + ', ' + tx + ' ' + ty;
      } else if (sameCol) {
        const sx = sp.x + CV_NW / 2, sy = sp.y + CV_NH, tx = tp.x + CV_NW / 2, ty = tp.y;
        d = 'M ' + sx + ' ' + sy + ' C ' + (sx + 34) + ' ' + (sy + 18) + ', ' + (tx + 34) + ' ' + (ty - 18) + ', ' + tx + ' ' + ty;
      } else {
        const sx = sp.x + CV_NW, sy = sp.y + CV_NH / 2, tx = tp.x, ty = tp.y + CV_NH / 2;
        const dx = Math.max(24, Math.abs(tx - sx) * 0.45);
        d = 'M ' + sx + ' ' + sy + ' C ' + (sx + dx) + ' ' + sy + ', ' + (tx - dx) + ' ' + ty + ', ' + tx + ' ' + ty;
      }
      parts.push('<path d="' + d + '" class="' + cls + '" marker-end="url(#' + (cls.indexOf('back') >= 0 ? 'cvArrowB' : 'cvArrow') + ')" data-cvedge="' + cvXml(e.from + '->' + e.to) + '"/>');
      if (e.label && !sameCol) {
        const mx = (sp.x + CV_NW + tp.x) / 2;
        const my = (sp.y + tp.y) / 2 + CV_NH / 2 - 5;
        const lbl = String(e.label).length > 14 ? String(e.label).slice(0, 13) + '…' : String(e.label);
        parts.push('<text x="' + mx + '" y="' + my + '" text-anchor="middle" class="cv-edge-label' + (cls.indexOf('back') >= 0 ? ' back' : '') + '">' + cvXml(lbl) + '</text>');
      }
    });
    return parts.join('');
  }
  function canvasDetailHtml(rec, def, nodeId) {
    const n = ((def && def.nodes) || []).find((x) => x.id === nodeId);
    if (!n) return '<div class="hint">点击画布中的节点，查看输入、输出、前置条件、失败处理、任务定义与来源版本。</div>';
    const tm = TYPE_META[n.type] || {};
    const ctlNames = (n.controls || []).map((cid) => { const c = ((def.controls || []).find((x) => x.id === cid)); return c ? { name: c.name, level: c.level } : null; }).filter(Boolean);
    const td = n.taskDef;
    const tdHtml = td
      ? '<div class="full"><span class="k">任务定义</span><span class="v">' + escH(td.taskName) + ' <span class="cv-req">（' + escH(td.status) + '，演示模拟）</span></span></div>'
        + '<div><span class="k">来源模板</span><span class="v">' + escH(td.sourceTemplate) + ' v' + escH(td.flowVersion) + '</span></div>'
        + '<div><span class="k">触发方式</span><span class="v">' + escH(td.triggerMode) + '</span></div>'
        + '<div><span class="k">任务节点</span><span class="v">' + escH(td.nodeId || n.id) + ' · ' + escH(td.nodeType || n.type) + '</span></div>'
      : '<div class="full"><span class="k">任务定义</span><span class="v">不产生独立任务定义（编排/控制节点）</span></div>';
    let html = '<div class="cv-detail-head"><span class="cv-detail-title">' + escH(n.title) + '</span>'
      + '<span class="tpl-badge">' + escH(tm.label || n.type) + '</span>' + cvNodeBadges(n) + '</div>'
      + '<div class="cv-detail-grid">'
      + '<div><span class="k">节点编号 / 类型</span><span class="v">#' + escH(n.no || '—') + ' · ' + escH(tm.label || n.type) + '（' + escH(n.id) + '）</span></div>'
      + '<div><span class="k">执行者</span><span class="v">' + escH(n.executor || '—') + '</span></div>'
      + '<div class="full"><span class="k">输入</span><span class="v">' + escH((n.inputs || []).join('、') || '—') + '</span></div>'
      + '<div class="full"><span class="k">输出</span><span class="v">' + escH((n.outputs || []).join('、') || '—') + '</span></div>'
      + '<div class="full"><span class="k">前置条件</span><span class="v">' + escH(n.precondition || '—') + '</span></div>'
      + '<div class="full"><span class="k">失败处理</span><span class="v">' + escH(n.failureHandling || n.exception || '—') + '（重试：' + escH(n.retry || '不重试') + '；超时：' + escH(n.timeout || '—') + '）</span></div>'
      + tdHtml
      + '<div class="full"><span class="k">来源版本</span><span class="v">' + escH(n.sourceLabel || ((rec.templateType === 'system_preset' ? '系统预设' : '派生自 ' + (rec.derivedFrom ? rec.derivedFrom.name : '—')) + ' · ' + rec.name)) + ' · 节点版本 ' + escH(n.versionLabel || ('v' + rec.version)) + ' · versionRef=' + escH(n.versionRef || '@self') + '</span></div>'
      + (n.exitCondition ? '<div class="full"><span class="k">强制要求</span><span class="v cv-req">🔒 ' + escH(n.exitCondition) + '</span></div>' : '')
      + (ctlNames.length ? '<div class="full"><span class="k">关联管控点</span><span class="v">' + ctlNames.map((c) => (c.level === 'mandatory' ? '🔒 ' : '') + escH(c.name)).join('；') + '</span></div>' : '')
      + '</div>';
    if (n.description) html += '<div class="cv-detail-desc"><b>节点说明：</b>' + escH(n.description) + '</div>';
    return html;
  }
  function canvasSectionHtml(rec) {
    const def = activeDef(rec);
    const lay = cvLayoutOf(def);
    const nodes = lay.nodes;
    if (!nodes.length) return '';
    let sel = cvState.sel;
    if (!sel || !lay.pos[sel]) sel = nodes[0].id;
    cvState.sel = sel;
    const trunk = rec.trunk || def.trunk || [];
    let html = '<div class="tpl-sec cv-sec" id="cvSec">'
      + '<h4>流程画布 <span class="demo-badge">演示模板 · 演示流程</span><span class="tpl-badge ro">只读画布</span><span class="cv-count">' + nodes.length + ' 个节点 · ' + lay.edges.filter((e) => lay.pos[e.from] && lay.pos[e.to]).length + ' 条连线</span></h4>';
    if (trunk.length) html += '<div class="cv-trunk"><span class="cv-trunk-k">模板主干（演示）</span>' + trunk.map((s, i) => '<span class="cv-trunk-step">' + (i ? '<i>→</i>' : '') + escH(s) + '</span>').join('') + '</div>';
    const mandCtls = (def.controls || []).filter((c) => c.level === 'mandatory');
    if (mandCtls.length) html += '<div class="cv-ctls"><span class="cv-ctls-k">强制管控点（' + mandCtls.length + ' 项 · 节点 🔒 标识，点击节点查看落点与规则）</span>' + mandCtls.map((c) => '<span class="cv-ctl-chip" title="' + escH(c.rule) + '">🔒 ' + escH(c.name) + '</span>').join('') + '</div>';
    html += '<div class="cv-toolbar">'
      + '<div class="cv-zoom-btns"><button class="btn sm" data-cvzoom="fit">适应窗口</button><button class="btn sm" data-cvzoom="in">放大</button><button class="btn sm" data-cvzoom="out">缩小</button><button class="btn sm" data-cvzoom="reset">恢复原始大小</button></div>'
      + '<span class="cv-zoomlabel" id="cvZoomLabel">100%</span>'
      + '<span class="cv-legend"><span class="cv-badge mand">🔒 强制</span><span class="cv-badge human">人工确认</span><span class="cv-badge fail">失败处理</span><span class="cv-legend-edge">→ 执行方向</span><span class="cv-legend-back">┄ 回退/循环</span></span></div>'
      + '<div class="cv-stage-wrap" id="cvStageWrap"><div class="cv-pan" id="cvPan"><div class="cv-stage" id="cvStage" style="width:' + lay.W + 'px;height:' + lay.H + 'px">'
      + '<svg class="cv-edges" width="' + lay.W + '" height="' + lay.H + '" viewBox="0 0 ' + lay.W + ' ' + lay.H + '" aria-hidden="true"><defs>'
      + '<marker id="cvArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b"/></marker>'
      + '<marker id="cvArrowB" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#d97706"/></marker>'
      + '</defs>' + cvEdgesSvg(lay) + '</svg>'
      + nodes.map((n) => {
        const p = lay.pos[n.id]; const tm = TYPE_META[n.type] || {};
        const desc = n.description || n.precondition || '';
        return '<div class="cv-node cv-type-' + escH(tm.cls || 'data_process') + (n.mandatory ? ' mand' : '') + (n.humanConfirm ? ' human' : '') + (cvState.sel === n.id ? ' on' : '') + '" data-cvnode="' + escH(n.id) + '" style="left:' + p.x + 'px;top:' + p.y + 'px;width:' + CV_NW + 'px;height:' + CV_NH + 'px" title="' + escH(n.title + '：' + desc) + '">'
          + '<div class="cv-node-top"><span class="cv-ico">' + escH(tm.icon || '·') + '</span><span class="cv-title">' + escH(n.title) + '</span></div>'
          + '<div class="cv-desc">' + escH(desc) + '</div>'
          + '<div class="cv-node-foot">' + cvNodeBadges(n) + '<span class="cv-no">#' + escH(n.no || '') + '</span></div>'
          + '</div>';
      }).join('')
      + '</div></div></div>'
      + '<div class="cv-detail" id="cvDetail">' + canvasDetailHtml(rec, def, cvState.sel) + '</div>'
      + '<div class="hint" style="margin-top:5px">画布为只读演示视图：节点按执行顺序（从左到右列）排布，箭头表示流转方向（橙色虚线为回退/循环连线）；系统预设与派生模板画布均只读，本轮不提供拖拽式画布编辑。画布内容为演示模板/演示流程，不代表真实执行结果。</div>'
      + '</div>';
    return html;
  }
  function cvSetScale(scale, mode, resetScroll) {
    const wrap = byId('cvStageWrap'), stage = byId('cvStage'), pan = byId('cvPan'), lab = byId('cvZoomLabel');
    const lay = cvState.layout;
    if (!wrap || !stage || !pan || !lay) return;
    const s = Math.max(0.12, Math.min(2, scale));
    cvState.scale = s; cvState.mode = mode;
    stage.style.transform = 'scale(' + s + ')';
    pan.style.width = (lay.W * s) + 'px';
    pan.style.height = (lay.H * s) + 'px';
    wrap.style.height = Math.max(160, Math.min(480, Math.ceil(lay.H * s) + 2)) + 'px';
    if (lab) lab.textContent = cvPct(s);
    if (resetScroll) { wrap.scrollLeft = 0; wrap.scrollTop = 0; }
  }
  function cvFit() {
    const wrap = byId('cvStageWrap'), lay = cvState.layout;
    if (!wrap || !lay) return 1;
    const vw = Math.max(220, wrap.clientWidth - 4), vh = Math.max(160, wrap.clientHeight - 4);
    return Math.min(vw / lay.W, vh / lay.H, 1);
  }
  function initCanvas(rec) {
    const wrap = byId('cvStageWrap'), stage = byId('cvStage');
    if (!wrap || !stage) return;
    const def = activeDef(rec);
    const lay = cvLayoutOf(def);
    cvState.layout = lay; cvState.flowId = rec.flowId;
    cvSetScale(cvFit(), 'fit', true);
    // 工具条：适应窗口 / 放大 / 缩小 / 恢复原始大小
    document.querySelectorAll('#tplDrawerRoot [data-cvzoom]').forEach((b) => {
      b.onclick = () => {
        const act = b.dataset.cvzoom;
        if (act === 'fit') cvSetScale(cvFit(), 'fit', true);
        else if (act === 'in') cvSetScale(cvState.scale + 0.15, 'manual', false);
        else if (act === 'out') cvSetScale(cvState.scale - 0.15, 'manual', false);
        else if (act === 'reset') cvSetScale(1, 'reset', true);
      };
    });
    // 点击节点：高亮并在画布下方显示输入/输出/前置条件/失败处理/任务定义/来源版本
    stage.querySelectorAll('[data-cvnode]').forEach((el) => {
      el.onclick = () => {
        const nid = el.dataset.cvnode;
        cvState.sel = nid;
        stage.querySelectorAll('.cv-node.on').forEach((x) => x.classList.remove('on'));
        el.classList.add('on');
        const det = byId('cvDetail');
        if (det) det.innerHTML = canvasDetailHtml(rec, def, nid);
      };
    });
  }

  function overviewHtml(rec) {
    const def = activeDef(rec);
    const edit = drawer.edit && drawer.working;
    const mand = (def.controls || []).filter((c) => c.level === 'mandatory');
    const opt = (def.optionalControls || []);
    const enabledOpt = edit ? (drawer.working.enabledOptionalControls || []) : (rec.enabledOptionalControls || []);
    let html = canvasSectionHtml(rec);
    if (edit) {
      html += '<div class="tpl-sec"><h4>编辑派生模板（原作者：' + escH(CURRENT_USER) + '）</h4>'
        + '<div class="uf-row"><label>模板名称（可编辑）</label><input type="text" id="editNameInput" value="' + escH(drawer.working.name) + '"></div>'
        + '<div class="uf-row"><label>模板说明 / 用途（可编辑）</label><textarea id="editPurposeInput" class="tedit-input" style="min-height:64px">' + escH(drawer.working.purpose) + '</textarea></div>'
        + '<div class="hint">强制管控点、人工确认点、版本记录、来源追溯与失败处理节点由系统保护，保存时自动校验。</div></div>';
    } else {
      html += '<div class="tpl-sec"><h4>用途与目标</h4><div class="tpl-text">' + escH(rec.description || '') + '</div>'
        + '<div class="kv-grid" style="margin-top:8px"><div class="full"><span class="k">目标</span><span class="v">' + escH(rec.goal || def.goal || '—') + '</span></div>'
        + '<div><span class="k">触发方式</span><span class="v">' + escH(rec.triggerMode || '—') + '</span></div>'
        + '<div><span class="k">流程标识</span><span class="v">' + escH(rec.flowId) + '</span></div>'
        + '<div class="full"><span class="k">输入契约</span><span class="v">' + escH((rec.contract && rec.contract.inputs || []).join('；') || '—') + '</span></div>'
        + '<div class="full"><span class="k">输出契约</span><span class="v">' + escH((rec.contract && rec.contract.outputs || []).join('；') || '—') + '</span></div>'
        + '<div class="full"><span class="k">标签</span><span class="v">' + escH((rec.tags || []).join(' · ') || '—') + '</span></div></div></div>';
    }
    html += '<div class="tpl-sec"><h4>管控点概览</h4><div class="chip-row">'
      + '<span class="tpl-chip mand">🔒 强制管控 ' + mand.length + ' 项（派生必须继承，不可删除）</span>'
      + '<span class="tpl-chip opt">可选管控 ' + opt.length + ' 项（已启用 ' + enabledOpt.length + ' 项）</span>'
      + '<span class="tpl-chip">节点 ' + (def.nodes || []).length + '</span><span class="tpl-chip">连线 ' + (def.edges || []).length + '</span>'
      + '<span class="tpl-chip">人工确认点 ' + (def.nodes || []).filter((n) => n.humanConfirm).length + '</span>'
      + '<span class="tpl-chip">失败处理节点 ' + (def.nodes || []).filter((n) => ['exception', 'retry', 'compensation'].includes(n.type)).length + '</span>'
      + (enabledOpt.length ? '<span class="tpl-chip on">已启用可选：' + enabledOpt.map((id) => { const c = opt.find((x) => x.id === id); return c ? escH(c.name) : id; }).join('；') + '</span>' : '')
      + '</div></div>';
    html += specialOverview(rec, def);
    html += jumpHtml(rec);
    return html;
  }

  function nodeTaskDefHtml(n) {
    if (!n.taskDef) return '<span class="tf-v" style="color:var(--t3)">不产生独立任务定义（编排/控制节点）</span>';
    const td = n.taskDef;
    return '<span class="tf-taskdef"><b>任务定义：</b>' + escH(td.taskName) + ' <b>· 来源：</b>' + escH(td.sourceTemplate) + ' v' + escH(td.flowVersion) + ' <b>· 触发：</b>' + escH(td.triggerMode) + ' <b>· 状态：</b>' + escH(td.status) + '</span>';
  }
  function nodeHtml(rec, n, srcDef) {
    const edit = drawer.edit && drawer.working;
    const protectedNode = isProtectedNode(n, srcDef);
    const isFail = ['exception', 'retry', 'compensation'].includes(n.type);
    const tm = TYPE_META[n.type] || {};
    const typeText = tm.label || n.type;
    const ctrlNames = (n.controls || []).map((cid) => {
      const c = (activeDef(rec).controls || []).find((x) => x.id === cid);
      return c ? { name: c.name, level: c.level } : null;
    }).filter(Boolean);
    let html = '<div class="tnode' + (n.mandatory ? ' mandatory' : '') + (drawer.highlight === n.id ? ' hl' : '') + '" id="tnode-' + escH(n.id) + '" data-node="' + escH(n.id) + '">';
    html += '<div class="tnode-head"><span class="tnode-no">' + (n.no || '') + '</span>';
    if (edit) {
      html += '<input type="text" class="tedit-input" style="flex:1;min-width:180px" data-node-title="' + escH(n.id) + '" value="' + escH((drawer.working.nodes.find((x) => x.id === n.id) || n).title) + '">';
    } else {
      html += '<span class="tnode-title">' + escH(n.title) + '</span>';
    }
    html += '<span class="tnode-type">' + escH(typeText) + '</span>';
    if (n.mandatory) html += '<span class="tpl-badge lock">🔒 强制管控</span>';
    if (n.humanConfirm) html += '<span class="tpl-badge draft">人工确认</span>';
    if (isFail) html += '<span class="tpl-badge disabled">失败处理</span>';
    html += '<span class="tnode-exec">执行：' + escH(n.executor || '—') + '</span>';
    if (edit) {
      if (protectedNode) {
        html += '<button class="del-btn" data-del-node="' + escH(n.id) + '" data-locked="1" title="受保护节点，派生模板不可删除">🔒 受保护 · 不可删除</button>';
      } else {
        html += '<button class="del-btn" data-del-node="' + escH(n.id) + '" title="删除该普通节点">删除节点</button>';
      }
    }
    html += '</div>';
    if (edit) {
      const wn = drawer.working.nodes.find((x) => x.id === n.id) || n;
      html += '<div class="tnode-desc"><textarea class="tedit-input" data-node-desc="' + escH(n.id) + '" placeholder="节点说明 / 业务参数">' + escH(wn.description || '') + '</textarea></div>';
    } else if (n.description) {
      html += '<div class="tnode-desc">' + escH(n.description) + '</div>';
    }
    html += '<div class="tnode-grid">';
    html += '<div><span class="tf-k">输入</span><span class="tf-list">' + escH((n.inputs || []).join('、') || '—') + '</span></div>';
    html += '<div><span class="tf-k">输出</span><span class="tf-list">' + escH((n.outputs || []).join('、') || '—') + '</span></div>';
    html += '<div><span class="tf-k">前置条件</span><span class="tf-v">' + escH(n.precondition || '—') + '</span></div>';
    html += '<div><span class="tf-k">失败处理</span><span class="tf-v">' + escH(n.failureHandling || n.exception || '—') + '（重试：' + escH(n.retry || '不重试') + '；超时：' + escH(n.timeout || '—') + '）</span></div>';
    html += '<div><span class="tf-k">是否强制管控</span><span class="tf-v">' + (n.mandatory ? '是 —— ' + escH((n.mandatoryReason || []).join('；')) : '否（仅普通节点）') + '</span></div>';
    html += '<div><span class="tf-k">是否需要人工确认</span><span class="tf-v">' + (n.humanConfirm ? '是（执行：' + escH(n.executor || '人工') + '）' : '否') + '</span></div>';
    html += '<div class="full"><span class="tf-k">产生的任务定义</span>' + nodeTaskDefHtml(n) + '</div>';
    html += '<div class="full"><span class="tf-k">来源与版本</span><span class="tf-v">' + escH(n.sourceLabel || (rec.templateType === 'system_preset' ? '系统预设 · ' + rec.name : '派生自 ' + (rec.derivedFrom ? rec.derivedFrom.name : '')) + ' · v' + rec.version + ' · 节点版本 ' + escH(n.versionLabel || ('v' + rec.version)) + ' · versionRef=' + escH(n.versionRef || '@self')) + '</span></div>';
    if (n.exitCondition) html += '<div class="full"><span class="tf-k">强制退出条件</span><span class="tf-v" style="color:#b42318;font-weight:600">🔒 ' + escH(n.exitCondition) + '</span></div>';
    html += '<div class="full"><span class="tf-k">关联管控点</span>' + (ctrlNames.length ? '<span class="chip-row" style="display:inline-flex">' + ctrlNames.map((c) => '<span class="tpl-chip ' + (c.level === 'mandatory' ? 'mand' : 'opt') + '">' + (c.level === 'mandatory' ? '🔒 ' : '') + escH(c.name) + '</span>').join('') + '</span>' : '<span class="tf-v" style="color:var(--t3)">—</span>') + '</div>';
    html += '</div></div>';
    return html;
  }
  function nodesHtml(rec) {
    const def = activeDef(rec);
    const edit = drawer.edit && drawer.working;
    const srcDef = rec.derivedFrom ? (getRecord(rec.derivedFrom.flowId) ? getDef(getRecord(rec.derivedFrom.flowId)) : null) : null;
    const nodes = edit ? drawer.working.nodes : (def.nodes || []);
    // 编辑中按最新标题补齐展示字段
    let list = nodes;
    if (edit) {
      const tmpDef = buildWorkingDefView(rec);
      list = tmpDef.nodes;
    }
    let html = '<div class="tpl-sec"><h4>节点清单（' + list.length + ' 个）</h4>'
      + '<div class="hint" style="margin-bottom:8px">每个节点展示：节点名称、节点类型、输入、输出、前置条件、失败处理、是否强制管控、是否需要人工确认、产生的任务定义、来源与版本。'
      + (edit ? ' 编辑态：可改名称与说明、可增删普通节点；🔒 受保护节点（强制管控/人工确认/失败处理）不可删除。' : '') + '</div>';
    if (edit) html += '<div style="margin-bottom:8px"><button class="btn sm" id="addNodeBtn">＋ 新增普通节点（派生自定义）</button></div>';
    html += list.map((n) => nodeHtml(rec, n, srcDef)).join('') + '</div>';
    return html;
  }
  function buildWorkingDefView(rec) {
    // 不落盘：仅为编辑态生成展示用补齐字段的副本
    const tmp = clone(getDef(rec));
    tmp.nodes = clone(drawer.working.nodes);
    tmp.edges = clone(drawer.working.edges);
    tmp.name = drawer.working.name || rec.name;
    tmp.purpose = drawer.working.purpose;
    tmp.enabledOptionalControls = clone(drawer.working.enabledOptionalControls || []);
    const tmpRec = clone(rec); tmpRec.name = tmp.name; tmpRec.description = tmp.purpose; tmpRec.enabledOptionalControls = tmp.enabledOptionalControls;
    return recalcDef(tmp, tmpRec, rec.version);
  }

  function controlsHtml(rec) {
    const def = activeDef(rec);
    const edit = drawer.edit && drawer.working;
    const enabledOpt = edit ? (drawer.working.enabledOptionalControls || []) : (rec.enabledOptionalControls || []);
    const mand = (def.controls || []).filter((c) => c.level === 'mandatory');
    const opt = (def.optionalControls || []);
    let html = '<div class="tpl-sec"><h4>强制管控点（' + mand.length + ' 项）· 派生模板必须继承，不可删除</h4>'
      + '<div class="hint" style="margin-bottom:8px">强制管控点由系统预设定义；派生模板只读继承，不能删除、停用或改弱。点击锁定标记可见保护提示。</div>';
    html += mand.map((c) => '<div class="tctl mand" data-ctl="' + escH(c.id) + '"><div class="tctl-ico">🔒</div><div class="tctl-main"><div class="tctl-name">' + escH(c.name) + '</div><div class="tctl-rule">' + escH(c.rule) + '</div></div>'
      + '<div class="tctl-right"><button class="tpl-badge lock" data-lockctl="' + escH(c.id) + '" title="强制管控点不可删除">强制管控 · 不可移除</button></div></div>').join('');
    html += '</div><div class="tpl-sec"><h4>可选管控点（' + opt.length + ' 项）· 由派生作者决定是否启用</h4>'
      + '<div class="hint" style="margin-bottom:8px">' + (edit ? '勾选/取消后点击「保存修改」生效（演示）；系统预设模板只读，需派生后编辑。' : (isOwnDerived(rec) && !drawer.edit ? '点击上方「编辑模板」可调整可选管控；当前为查看态。' : '当前为只读查看态。')) + '</div>';
    html += opt.map((c) => {
      const on = enabledOpt.includes(c.id);
      return '<div class="tctl opt" data-octl="' + escH(c.id) + '"><div class="tctl-ico">' + (on ? '✓' : '＋') + '</div><div class="tctl-main"><div class="tctl-name">' + escH(c.name) + ' <span class="tpl-chip ' + (on ? 'on' : '') + '">' + (on ? '已启用' : '未启用') + '</span></div><div class="tctl-rule">' + escH(c.rule) + '</div></div>'
        + '<div class="tctl-right"><label title="可选管控开关"><input type="checkbox" data-optctl="' + escH(c.id) + '"' + (on ? ' checked' : '') + (edit ? '' : ' disabled') + '></label></div></div>';
    }).join('');
    html += '</div>';
    return html;
  }

  function versionsHtml(rec) {
    const def = activeDef(rec);
    let html = '<div class="tpl-sec"><h4>来源与追溯</h4><div class="kv-grid">';
    if (rec.templateType === 'system_preset') {
      html += '<div class="full"><span class="k">来源</span><span class="v">系统内置标准模板（系统预设），只读；首次发布 v1.0，最后修改人：系统</span></div>';
    } else {
      html += '<div class="full"><span class="k">来源链</span><span class="v">系统预设「' + escH(rec.derivedFrom ? rec.derivedFrom.name : '—') + ' v' + escH(rec.derivedFrom ? rec.derivedFrom.version : '—') + '」 → 派生模板「' + escH(rec.name) + '」v' + escH(rec.version) + '（作者：' + escH(rec.owner) + '）</span></div>';
      html += '<div><span class="k">派生自</span><span class="v">' + escH(rec.derivedFrom ? rec.derivedFrom.name + ' v' + rec.derivedFrom.version + '（' + rec.derivedFrom.flowId + '）' : '—') + '</span></div>';
      html += '<div><span class="k">继承关系</span><span class="v">继承系统预设全部强制管控点、人工确认点与失败处理节点；来源可追溯</span></div>';
    }
    html += '<div><span class="k">模板标识</span><span class="v">' + escH(rec.flowId) + '</span></div>'
      + '<div><span class="k">类别</span><span class="v">' + escH(catLabel(rec.categoryKey)) + '</span></div>'
      + '<div><span class="k">创建时间</span><span class="v">' + escH(rec.createdAt || '—') + '</span></div>'
      + '<div><span class="k">最后修改</span><span class="v">' + escH(rec.lastModifiedBy || ownerOf(rec)) + ' · ' + escH(rec.updatedAt || '—') + '</span></div>'
      + '</div></div>';
    html += '<div class="tpl-sec"><h4>版本记录（只追加，不删除）</h4><table class="tbl"><thead><tr><th>版本</th><th>状态</th><th>时间</th><th>修改人</th><th>说明</th></tr></thead><tbody>'
      + (rec.versions || []).slice().reverse().map((v) => {
        const st = v.status === 'published' ? '已发布' : v.status === 'draft' ? '草稿' : v.status === 'disabled' ? '已停用' : v.status === 'superseded' ? '已被新版本替代' : v.status;
        const time = v.publishedAt || v.draftAt || v.disabledAt || '—';
        return '<tr><td class="mono">v' + escH(v.version) + '</td><td>' + escH(st) + '</td><td>' + escH(time) + '</td><td>' + escH(v.modifiedBy || ownerOf(rec)) + '</td><td>' + escH(v.note || '') + ((v.enabledOptionalControls && v.enabledOptionalControls.length) ? '（可选管控：' + escH(v.enabledOptionalControls.join('、')) + '）' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    if (rec.trace) {
      html += '<div class="tpl-sec"><h4>来源追溯示例（演示数据）</h4><div class="hint" style="margin-bottom:5px">' + escH(rec.trace.title || '') + '：' + escH(rec.trace.summary || '') + '</div>'
        + (rec.trace.steps || []).map((s) => '<div class="run-item"><div class="r-head"><b>' + escH(s.node) + '</b><span>' + escH(s.nodeId) + '</span></div><div class="r-body">' + escH(s.fact) + ' <span style="color:var(--t3)">证据：' + escH(s.evidence || '—') + '</span></div></div>').join('') + '</div>';
    }
    return html;
  }

  function taskPreview(rec) {
    const def = activeDef(rec);
    const nodeTaskCount = (def.nodes || []).filter((n) => n.taskDef).length;
    return {
      taskName: rec.name + ' · 标准模板任务（演示）',
      sourceTemplate: rec.name, sourceTemplateId: rec.flowId,
      flowVersion: rec.version, triggerMode: rec.triggerMode || '手动触发（演示）',
      status: '待注册（演示模拟）', nodeTaskCount, mode: '演示模拟'
    };
  }
  function taskTabHtml(rec) {
    const def = activeDef(rec);
    const preview = taskPreview(rec);
    const regs = (registry || []).filter((r) => r.sourceTemplateId === rec.flowId).slice().reverse();
    const sim = lastSim[rec.flowId] || (regs[0] && regs[0].runResult ? { status: regs[0].runStatus, result: regs[0].runResult, duration: regs[0].runDuration, at: regs[0].runAt, taskId: regs[0].taskId } : null);
    const disabled = rec.status === 'disabled';
    let html = '<div class="td-demo-box"><div class="h"><span class="demo-badge">演示 / 模拟</span>任务定义预览与模拟注册</div>'
      + '<div class="hint">点击「使用模板」会先生成一份任务定义，再显示“已注册到自动化任务模块（演示模拟）”的结果。'
      + '本操作只写入本页的演示注册记录（浏览器本机 localStorage），<b>不会修改自动化任务模块原有任务，也不会创建真实自动化任务或真实执行业务动作</b>。</div>'
      + '<div class="taskdef-card" id="taskDefPreview"><div class="taskdef-kv">'
      + '<div class="full"><span class="k">任务名称</span><span class="v">' + escH(preview.taskName) + '</span></div>'
      + '<div><span class="k">来源模板</span><span class="v">' + escH(preview.sourceTemplate) + '</span></div>'
      + '<div><span class="k">模板标识</span><span class="v">' + escH(preview.sourceTemplateId) + '</span></div>'
      + '<div><span class="k">流程版本</span><span class="v">v' + escH(preview.flowVersion) + '</span></div>'
      + '<div><span class="k">触发方式</span><span class="v">' + escH(preview.triggerMode) + '</span></div>'
      + '<div><span class="k">当前状态</span><span class="v">' + escH(preview.status) + '</span></div>'
      + '<div><span class="k">可注册节点任务定义</span><span class="v">' + preview.nodeTaskCount + ' 个（见「节点」页签）</span></div>'
      + '</div></div>'
      + '<div class="td-actionbar"><button class="btn sm accent" id="tdUseBtn"' + (disabled ? ' disabled' : '') + '>使用模板（生成任务定义并模拟注册）</button>'
      + '<button class="btn sm soft-green" id="tdRunBtn"' + (disabled ? ' disabled' : '') + '>运行模板（演示运行）</button></div>';
    if (sim) {
      html += '<div class="sim-result" id="simResultBox"><div class="r-title"><span class="demo-badge green">演示模拟</span>运行模板结果（非真实执行）</div>'
        + '<div class="tpl-text">' + escH(sim.result) + '</div>'
        + '<div class="hint" style="margin-top:4px">状态：' + escH(sim.status || '—') + ' · 耗时：' + escH(sim.duration || '—') + (sim.taskId ? ' · 演示任务：' + escH(sim.taskId) : '') + '</div>'
        + '<div class="r-note">以上为原型模拟结果，未调用真实模型/业务系统，未写入自动化任务模块，不代表真实执行成功。</div></div>';
    }
    html += '</div>';
    html += '<div class="tpl-sec"><h4>本模板的演示注册记录（模拟）</h4>';
    if (!regs.length) html += '<div class="hint">暂无演示注册记录；点击上方「使用模板」可生成任务定义并模拟注册。</div>';
    else html += regs.map((r) => '<div class="run-item" data-demo-task="' + escH(r.taskId) + '"><div class="r-head"><b>' + escH(r.taskName) + '</b><span class="tid">' + escH(r.taskId) + '</span><span class="tpl-badge">' + escH(r.status) + '</span><span>' + escH(r.createdAt) + '</span></div>'
      + '<div class="r-body">来源模板：' + escH(r.sourceTemplate) + ' · 流程版本 v' + escH(r.flowVersion) + ' · 触发方式：' + escH(r.triggerMode) + (r.runResult ? '<br>演示运行：' + escH(r.runResult) : '') + '</div></div>').join('');
    html += '<div class="hint" style="margin-top:5px">以上仅为编排页的演示记录，未写入或修改自动化任务模块。</div></div>';
    if ((rec.runs || []).length) {
      html += '<div class="tpl-sec"><h4>历史运行记录（模板自带的演示模拟数据）</h4>' + rec.runs.map((r) => '<div class="run-item"><div class="r-head"><b>' + escH(r.runId) + '</b><span class="tpl-badge">' + escH(r.status) + '</span><span class="demo-badge">演示模拟</span><span>' + escH(r.at) + ' · v' + escH(r.version) + '</span></div><div class="r-body">' + escH(r.result || '') + ' <span style="color:var(--t3)">（耗时 ' + escH(r.duration || '—') + '，触发：' + escH(r.trigger || '—') + '）</span></div></div>').join('') + '</div>';
    }
    if ((rec.exceptions || []).length) {
      html += '<div class="tpl-sec"><h4>异常与退出处理记录（演示模拟数据）</h4>' + rec.exceptions.map((e) => '<div class="exc-item"><div class="e-head"><b>' + escH(e.code) + '</b><span>' + escH(e.at) + ' · ' + escH(e.node || '') + '</span><span>' + escH(e.status || '') + '</span></div><div class="e-body">' + escH(e.desc || '') + (e.exitCondition ? '<br>退出条件：' + escH(e.exitCondition) : '') + (e.handling ? '<br>处理：' + escH(e.handling) : '') + '</div></div>').join('') + '</div>';
    }
    return html;
  }

  function renderDrawer() {
    const root = byId('tplDrawerRoot'); if (!root) return;
    const rec = drawerRec(); if (!rec) { root.innerHTML = ''; return; }
    const def = activeDef(rec);
    const edit = drawer.edit && !!drawer.working;
    const own = isOwnDerived(rec);
    const nodeCountNow = edit ? drawer.working.nodes.length : (def.nodes || []).length;
    const tabs = [
      { k: 'overview', label: '概览' }, { k: 'nodes', label: '节点', n: nodeCountNow },
      { k: 'controls', label: '管控点', n: (def.controls || []).filter((c) => c.level === 'mandatory').length + '+' + (def.optionalControls || []).length },
      { k: 'versions', label: '版本与来源' }, { k: 'tasks', label: '任务定义与模拟运行' }
    ];
    let tabHtml = '';
    if (drawer.tab === 'overview') tabHtml = overviewHtml(rec);
    else if (drawer.tab === 'nodes') tabHtml = nodesHtml(rec);
    else if (drawer.tab === 'controls') tabHtml = controlsHtml(rec);
    else if (drawer.tab === 'versions') tabHtml = versionsHtml(rec);
    else if (drawer.tab === 'tasks') tabHtml = taskTabHtml(rec);

    let actionHtml = '';
    const disabled = rec.status === 'disabled';
    if (edit) {
      actionHtml = '<button class="btn accent sm" id="tdSaveBtn">保存修改（生成新版本）</button><button class="btn sm" id="tdCancelEditBtn">取消编辑</button>';
    } else if (rec.templateType === 'system_preset') {
      actionHtml = '<button class="btn accent sm" id="tdUseBtn"' + (disabled ? ' disabled' : '') + '>使用模板</button><button class="btn sm soft-purple" id="tdDeriveBtn">派生模板</button>';
    } else if (own) {
      actionHtml = '<button class="btn accent sm" id="tdEditBtn"' + (disabled ? ' disabled' : '') + '>编辑模板</button><button class="btn sm soft-green" id="tdUseBtn"' + (disabled ? ' disabled' : '') + '>使用模板</button>'
        + (rec.status === 'draft' ? '<button class="btn sm" id="tdPublishBtn">发布派生模板（演示）</button>' : '');
    } else {
      actionHtml = '<button class="btn accent sm" id="tdUseBtn"' + (disabled ? ' disabled' : '') + '>使用模板</button><button class="btn sm soft-purple" id="tdDeriveBtn">派生模板</button>';
    }

    root.innerHTML = '<div class="tpl-drawer-mask" id="tplDrawerMask"></div>'
      + '<aside class="tpl-drawer" id="tplDrawer" role="dialog" aria-modal="true" aria-label="模板详情">'
      + '<div class="td-head"><div class="td-top"><div class="td-titlebox"><div class="td-name">' + escH(rec.name) + '</div><div class="td-sub">' + escH(rec.flowId) + ' · ' + escH(catLabel(rec.categoryKey)) + '</div></div><button class="td-close" id="tdCloseBtn" title="关闭详情">×</button></div>'
      + '<div class="td-badges">' + typeBadge(rec) + statusBadge(rec) + '<span class="tpl-badge version">v' + escH(rec.version) + '</span>'
      + (rec.templateType === 'system_preset' ? '<span class="tpl-badge ro">只读</span>' : (own ? '<span class="tpl-badge derived">作者：' + escH(rec.owner) + '（可编辑）</span>' : '<span class="tpl-badge ro">作者：' + escH(rec.owner) + '（只读）</span>'))
      + '<span class="tpl-badge">最后修改人：' + escH(rec.lastModifiedBy || ownerOf(rec)) + '</span><span class="tpl-badge">最后修改：' + escH(rec.updatedAt || '—') + '</span></div>'
      + '<div class="td-actionbar">' + actionHtml + '<span class="spacer"></span></div></div>'
      + '<div class="td-body" id="tdBody">' + accessBanner(rec) + metaLine(rec)
      + '<div class="td-tabs">' + tabs.map((t) => '<button class="td-tab' + (drawer.tab === t.k ? ' on' : '') + '" data-tdt="' + t.k + '">' + escH(t.label) + (t.n !== undefined ? '<span class="n">' + t.n + '</span>' : '') + '</button>').join('') + '</div>'
      + '<div id="tdTabContent">' + tabHtml + '</div></div></aside>';
    bindDrawerEvents(rec);
    if (drawer.tab === 'overview') { try { initCanvas(rec); } catch (e) { if (window.console && console.warn) console.warn('canvas init failed', e); } }
    if (drawer.tab === 'nodes' && drawer.highlight) {
      const el = byId('tnode-' + drawer.highlight);
      if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: 'center' }); } catch (e) {} }
      drawer.highlight = null;
    }
  }

  function bindDrawerEvents(rec) {
    const root = byId('tplDrawerRoot');
    const mask = byId('tplDrawerMask'); if (mask) mask.onclick = closeDrawer;
    const closeBtn = byId('tdCloseBtn'); if (closeBtn) closeBtn.onclick = closeDrawer;
    root.querySelectorAll('[data-tdt]').forEach((b) => {
      b.onclick = () => {
        // 切页签前把当前输入同步进 working（避免编辑内容丢失）
        syncWorkingFromInputs();
        drawer.tab = b.dataset.tdt;
        renderDrawer();
        const body = byId('tdBody'); if (body) body.scrollTop = 0;
      };
    });
    const useBtn = byId('tdUseBtn'); if (useBtn) useBtn.onclick = () => openUseModal(rec, { run: false });
    const deriveBtn = byId('tdDeriveBtn'); if (deriveBtn) deriveBtn.onclick = () => openDeriveModal(rec);
    const editBtn = byId('tdEditBtn'); if (editBtn) editBtn.onclick = () => startEditFor(rec.flowId);
    const saveBtn = byId('tdSaveBtn'); if (saveBtn) saveBtn.onclick = () => { syncWorkingFromInputs(); saveEdit(); };
    const cancelBtn = byId('tdCancelEditBtn'); if (cancelBtn) cancelBtn.onclick = cancelEdit;
    const publishBtn = byId('tdPublishBtn'); if (publishBtn) publishBtn.onclick = publishCurrent;
    const runBtn = byId('tdRunBtn'); if (runBtn) runBtn.onclick = () => runTemplate(rec.flowId);

    // 编辑输入同步
    const nameIn = byId('editNameInput'); if (nameIn) nameIn.oninput = () => { if (drawer.working) drawer.working.name = nameIn.value; };
    const purposeIn = byId('editPurposeInput'); if (purposeIn) purposeIn.oninput = () => { if (drawer.working) drawer.working.purpose = purposeIn.value; };
    root.querySelectorAll('[data-node-title]').forEach((inp) => {
      inp.oninput = () => { if (!drawer.working) return; const n = drawer.working.nodes.find((x) => x.id === inp.dataset.nodeTitle); if (n) n.title = inp.value; };
    });
    root.querySelectorAll('[data-node-desc]').forEach((ta) => {
      ta.oninput = () => { if (!drawer.working) return; const n = drawer.working.nodes.find((x) => x.id === ta.dataset.nodeDesc); if (n) n.description = ta.value; };
    });
    root.querySelectorAll('[data-optctl]').forEach((cb) => {
      cb.onchange = () => {
        if (!drawer.edit || !drawer.working) { cb.checked = !cb.checked; return; }
        const id = cb.dataset.optctl;
        const arr = drawer.working.enabledOptionalControls || (drawer.working.enabledOptionalControls = []);
        if (cb.checked) { if (!arr.includes(id)) arr.push(id); } else { const i = arr.indexOf(id); if (i >= 0) arr.splice(i, 1); }
        renderDrawer();
      };
    });
    root.querySelectorAll('[data-lockctl]').forEach((b) => {
      b.onclick = () => {
        const res = tryDeleteMandatoryControl(rec.flowId, b.dataset.lockctl);
        notify(res.ok ? '可选管控点可调整启用状态' : (res.reason || '强制管控点不可删除'), res.ok ? '' : 'err');
      };
    });
    root.querySelectorAll('[data-del-node]').forEach((b) => {
      b.onclick = () => {
        const nid = b.dataset.delNode;
        const res = tryDeleteNode(rec.flowId, nid);
        if (!res.ok) { notify(res.reason || '该节点受保护，不可删除', 'err'); return; }
        if (!drawer.working) return;
        drawer.working.nodes = drawer.working.nodes.filter((n) => n.id !== nid);
        drawer.working.edges = (drawer.working.edges || []).filter((e) => e.from !== nid && e.to !== nid);
        renderDrawer();
        notify('已从工作副本移除普通节点（保存后生效）');
      };
    });
    const addBtn = byId('addNodeBtn'); if (addBtn) addBtn.onclick = () => addWorkingNode();
    const genBtn = byId('genPromptDocBtn'); if (genBtn) genBtn.onclick = () => { generatePromptDoc(rec.flowId); renderDrawer(); notify('已生成分项提示词文档（一次性产物，仅内存，可下载）'); };
    const dlBtn = byId('dlPromptDocBtn'); if (dlBtn) dlBtn.onclick = () => {
      const doc = promptDocs[rec.flowId]; if (!doc) { notify('请先生成分项提示词文档', 'err'); return; }
      const ok = downloadText('分项提示词文档_' + rec.shortName + '_v' + rec.version + '_' + nowCompact() + '.md', doc.text);
      notify(ok ? '已触发下载（一次性产物，不落库）' : '下载失败，请重试', ok ? '' : 'err');
    };
    root.querySelectorAll('[data-jumpflow]').forEach((b) => {
      b.onclick = () => { const fid = b.dataset.jumpflow; const node = b.dataset.jumpnode; openDrawer(fid, { tab: 'nodes', node }); };
    });
  }
  function syncWorkingFromInputs() {
    if (!drawer.edit || !drawer.working) return;
    const nameIn = byId('editNameInput'); if (nameIn) drawer.working.name = nameIn.value;
    const purposeIn = byId('editPurposeInput'); if (purposeIn) drawer.working.purpose = purposeIn.value;
    document.querySelectorAll('#tplDrawerRoot [data-node-title]').forEach((inp) => { const n = drawer.working.nodes.find((x) => x.id === inp.dataset.nodeTitle); if (n) n.title = inp.value; });
    document.querySelectorAll('#tplDrawerRoot [data-node-desc]').forEach((ta) => { const n = drawer.working.nodes.find((x) => x.id === ta.dataset.nodeDesc); if (n) n.description = ta.value; });
  }
  function addWorkingNode() {
    if (!drawer.edit || !drawer.working) return;
    const nodes = drawer.working.nodes;
    let maxC = 0; nodes.forEach((n) => { maxC = Math.max(maxC, (n.position && n.position.c) || 0); });
    const id = 'dtl_node_' + Date.now().toString(36);
    nodes.push({
      id, type: 'data_process', title: '新增处理节点（派生自定义）', executor: '待配置', system: '企业AI平台',
      inputs: ['上游输出'], outputs: ['处理结果'], timeout: '30s', retry: '不重试',
      exception: '失败 → 明确报错并转人工', failureHandling: '失败 → 明确报错并转人工',
      versionRef: '@self', description: '派生自定义普通节点：可编辑名称、说明与业务参数。', controls: [],
      position: { c: maxC + 1, r: 0 }
    });
    syncWorkingFromInputs();
    renderDrawer();
    notify('已新增普通节点（保存后生效）');
  }

  /* ============================================================
     使用模板 / 运行模板（任务定义 + 模拟注册）
     ============================================================ */
  function triggerOptions(selected) {
    const opts = ['手动触发（演示）', '定时调度（演示 · 每日 09:00）', '事件触发（演示 · 监控结论产出）'];
    return opts.map((o) => '<option value="' + escH(o) + '"' + (o === selected ? ' selected' : '') + '>' + escH(o) + '</option>').join('');
  }
  function useModalResultHtml(taskDef, rec, runInfo) {
    const st = runInfo ? '已运行（演示模拟）' : '已注册（演示模拟）';
    let html = '<div class="sim-result" id="useResultBox"><div class="r-title"><span class="demo-badge green">演示模拟</span>✅ 已注册到自动化任务模块（演示模拟）</div>'
      + '<div class="taskdef-kv">'
      + '<div class="full"><span class="k">任务名称</span><span class="v">' + escH(taskDef.taskName) + '</span></div>'
      + '<div><span class="k">演示任务 ID</span><span class="v">' + escH(taskDef.taskId) + '</span></div>'
      + '<div><span class="k">当前状态</span><span class="v">' + escH(runInfo ? '已运行（演示模拟）' : '已注册 · 待运行（演示模拟）') + '</span></div>'
      + '<div><span class="k">来源模板</span><span class="v">' + escH(taskDef.sourceTemplate) + '</span></div>'
      + '<div><span class="k">流程版本</span><span class="v">v' + escH(taskDef.flowVersion) + '</span></div>'
      + '<div><span class="k">触发方式</span><span class="v">' + escH(taskDef.triggerMode) + '</span></div>'
      + '<div><span class="k">注册时间</span><span class="v">' + escH(taskDef.createdAt) + '</span></div>'
      + '</div>';
    if (runInfo) html += '<div style="margin-top:8px;font-size:12px;color:var(--t2);line-height:1.65"><b>演示运行结果：</b>' + escH(runInfo.result) + ' <span style="color:var(--t3)">（耗时 ' + escH(runInfo.duration || '—') + '）</span></div>';
    html += '<div class="r-note">说明：这是原型的“模拟注册”，只在编排页本机记录（演示任务注册表）；没有写入自动化任务模块，没有创建真实自动化任务或真实调度，也不代表真实业务执行。</div></div>';
    return html;
  }
  function openUseModal(rec, opts) {
    opts = opts || {};
    if (rec.status === 'disabled') { notify('已停用模板不可选用', 'err'); return; }
    const def = getDef(rec);
    const nodeTaskCount = (def.nodes || []).filter((n) => n.taskDef).length;
    const defaultName = rec.name + ' · 标准模板任务（演示）';
    const body = '<div class="uf-note" style="margin-bottom:10px"><span class="demo-badge">演示 / 模拟</span>使用模板会先生成一份任务定义（任务名称、来源模板、流程版本、触发方式、当前状态），确认后显示“已注册到自动化任务模块（演示模拟）”的演示结果。本操作不会写入自动化任务模块，也不会真实执行。</div>'
      + '<div class="uf-grid"><div class="uf-row"><label>任务名称（可编辑）</label><input type="text" id="useTaskName" value="' + escH(defaultName) + '"></div>'
      + '<div class="uf-row"><label>来源模板（只读）</label><input type="text" readonly value="' + escH(rec.name) + '"></div>'
      + '<div class="uf-row"><label>流程版本（只读）</label><input type="text" readonly value="v' + escH(rec.version) + '（' + escH(rec.flowId) + '）"></div>'
      + '<div class="uf-row"><label>触发方式（演示）</label><select id="useTrigger">' + triggerOptions(rec.triggerMode || '手动触发（演示）') + '</select></div>'
      + '<div class="uf-row"><label>当前状态</label><input type="text" readonly value="待注册（演示模拟）"></div>'
      + '<div class="uf-row"><label>当前演示用户</label><input type="text" readonly value="' + escH(CURRENT_USER) + '（演示固定用户）"></div></div>'
      + '<div class="hint">该模板包含 <b>' + nodeTaskCount + '</b> 个可注册的节点任务定义（每个节点的任务定义见模板详情「节点」页签）。</div>'
      + '<div id="useResult"></div>'
      + '<div class="uf-tasks" id="useTaskList"></div>';
    const foot = '<button class="btn" id="useCancelBtn">取消</button>'
      + '<button class="btn accent" id="useConfirmBtn">' + (opts.run ? '确认生成、模拟注册并运行（演示）' : '确认生成并模拟注册') + '</button>';
    window.openModal('使用模板 · 生成任务定义（演示）', rec.name + ' · v' + rec.version + ' · 全部为原型模拟', body, foot, true);
    bindUseModal(rec, opts, false);
  }
  function renderUseTaskList(rec) {
    const box = byId('useTaskList'); if (!box) return;
    const regs = (registry || []).filter((r) => r.sourceTemplateId === rec.flowId).slice().reverse();
    if (!regs.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="hint" style="margin-bottom:5px">本模板已有的演示注册记录（仅编排页本机记录，未写入自动化任务模块）：</div>'
      + regs.slice(0, 4).map((r) => '<div class="task-row"><span class="tid">' + escH(r.taskId) + '</span><span>' + escH(r.taskName) + '</span><span class="tpl-badge">' + escH(r.status) + '</span><span>' + escH(r.createdAt) + '</span></div>').join('');
  }
  function bindUseModal(rec, opts, alreadyBound) {
    renderUseTaskList(rec);
    const cancelBtn = byId('useCancelBtn'); if (cancelBtn) cancelBtn.onclick = () => window.closeModal();
    const confirmBtn = byId('useConfirmBtn');
    if (confirmBtn) confirmBtn.onclick = () => {
      const nameIn = byId('useTaskName'), trigIn = byId('useTrigger');
      const taskName = (nameIn && nameIn.value || '').trim();
      if (!taskName) { notify('任务名称不能为空', 'err'); return; }
      const triggerMode = trigIn ? trigIn.value : (rec.triggerMode || '手动触发（演示）');
      const taskDef = makeTaskDef(rec, { taskName, triggerMode });
      let runInfo = null;
      let entry = Object.assign({}, taskDef, { status: '已注册（演示模拟）', sourceTemplate: rec.name, sourceTemplateId: rec.flowId, flowVersion: rec.version });
      if (opts && opts.run) {
        runInfo = simulateRun(rec);
        runInfo.at = nowStr();
        entry.status = '已运行（演示模拟）';
        entry.runAt = runInfo.at; entry.runStatus = runInfo.status; entry.runResult = runInfo.result; entry.runDuration = runInfo.duration;
        taskDef.status = '已运行（演示模拟）';
        lastSim[rec.flowId] = { status: runInfo.status, result: runInfo.result, duration: runInfo.duration, at: runInfo.at, taskId: taskDef.taskId };
      }
      registry.push(entry);
      persistRegistry();
      const res = byId('useResult'); if (res) res.innerHTML = useModalResultHtml(taskDef, rec, runInfo);
      const btn = byId('useConfirmBtn'); if (btn) { btn.disabled = true; btn.textContent = '已完成（演示模拟）'; }
      renderUseTaskList(rec);
      if (drawer.flowId === rec.flowId) renderDrawer();
      if (ui.view === 'templates') renderTemplateList();
      notify(opts && opts.run ? '已模拟注册并运行（演示，不是真实执行）' : '已生成任务定义并模拟注册（演示，不是真实执行）');
      window.__lastDemoRegistration = { taskDef, runInfo: runInfo || null, templateFlowId: rec.flowId };
    };
  }
  function runTemplate(flowId) {
    const rec = getRecord(flowId); if (!rec) return null;
    if (rec.status === 'disabled') { notify('已停用模板不可运行', 'err'); return null; }
    const taskDef = makeTaskDef(rec, {});
    const runInfo = simulateRun(rec);
    runInfo.at = nowStr();
    const entry = Object.assign({}, taskDef, {
      status: '已运行（演示模拟）', sourceTemplate: rec.name, sourceTemplateId: rec.flowId, flowVersion: rec.version,
      runAt: runInfo.at, runStatus: runInfo.status, runResult: runInfo.result, runDuration: runInfo.duration
    });
    registry.push(entry);
    persistRegistry();
    lastSim[flowId] = { status: runInfo.status, result: runInfo.result, duration: runInfo.duration, at: runInfo.at, taskId: taskDef.taskId };
    if (drawer.flowId === flowId) renderDrawer();
    if (ui.view === 'templates') renderTemplateList();
    notify('运行模板（演示模拟）完成：已生成任务定义并模拟运行，不是真实执行');
    window.__lastDemoRegistration = { taskDef, runInfo, templateFlowId: flowId };
    return { taskDef, runInfo };
  }

  /* ============================================================
     派生弹窗
     ============================================================ */
  function openDeriveModal(rec) {
    if (rec.status === 'disabled') { notify('已停用模板不能派生，请选择在用模板', 'err'); return; }
    const body = '<div class="uf-note" style="margin-bottom:10px"><span class="demo-badge">演示</span>派生规则：系统预设模板只读不可改，必须「选用并派生」后才能编辑；派生模板作者为该派生创建者（当前演示固定用户：<b>' + escH(CURRENT_USER) + '</b>），可编辑名称、说明、普通节点、可选管控与业务参数；<b>强制管控点、人工确认点、版本记录、来源追溯和失败处理节点不可删除</b>。派生模板创建后为草稿，可由原作者发布，发布后可被所有用户选择使用。</div>'
      + '<div class="uf-row"><label>源模板（只读）</label><input type="text" readonly value="' + escH(rec.name) + ' · v' + escH(rec.version) + '（' + escH(rec.flowId) + '）"></div>'
      + '<div class="uf-row"><label>新派生模板名称（可编辑）</label><input type="text" id="deriveName" value="' + escH(rec.name + '（派生）') + '"></div>'
      + '<div class="uf-row"><label>说明 / 用途（可编辑）</label><textarea id="deriveDesc" class="tedit-input" style="min-height:60px">' + escH(rec.description || '') + '</textarea></div>'
      + '<div class="kv-grid"><div><span class="k">原作者/拥有者</span><span class="v">' + escH(CURRENT_USER) + '（演示固定用户，不可更改）</span></div>'
      + '<div><span class="k">初始版本与状态</span><span class="v">v1.0 · 草稿（未发布）</span></div>'
      + '<div class="full"><span class="k">继承内容</span><span class="v">全部 ' + (getDef(rec).controls || []).filter((c) => c.level === 'mandatory').length + ' 个强制管控点、' + (getDef(rec).nodes || []).filter((n) => n.humanConfirm).length + ' 个人工确认点、' + (getDef(rec).nodes || []).filter((n) => ['exception', 'retry', 'compensation'].includes(n.type)).length + ' 个失败处理节点、版本记录与来源追溯</span></div></div>';
    const foot = '<button class="btn" id="deriveCancelBtn">取消</button><button class="btn accent" id="deriveConfirmBtn">确认派生（生成草稿，作者：' + escH(CURRENT_USER) + '）</button>';
    window.openModal('派生模板（演示）', '系统预设只读 · 派生后才能编辑', body, foot, false);
    byId('deriveCancelBtn').onclick = () => window.closeModal();
    byId('deriveConfirmBtn').onclick = () => {
      try {
        const name = (byId('deriveName').value || '').trim();
        const description = byId('deriveDesc').value || '';
        const newRec = deriveTemplate(rec.flowId, { name, description });
        window.closeModal();
        renderTemplateList();
        openDrawer(newRec.flowId, { tab: 'overview' });
        startEditFor(newRec.flowId);
        notify('已派生模板「' + newRec.name + '」：草稿 v1.0，原作者 ' + CURRENT_USER + '，可继续编辑');
      } catch (e) { notify(e.message || '派生失败', 'err'); }
    };
  }

  /* ============================================================
     初始化
     ============================================================ */
  function bindToolbar() {
    const tabs = byId('flowViewTabs');
    if (tabs) tabs.querySelectorAll('.ctab').forEach((b) => { b.onclick = () => switchTab(b.dataset.vtab); });
    const search = byId('tplSearch'); if (search) search.oninput = () => { ui.q = search.value; renderTemplateList(); };
    const src = byId('tplSource'); if (src) src.onchange = () => { ui.source = src.value; renderTemplateList(); };
    const st = byId('tplStatus'); if (st) st.onchange = () => { ui.status = st.value; renderTemplateList(); };
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (drawer.flowId) { closeDrawer(); } else if (byId('modalRoot') && byId('modalRoot').innerHTML) window.closeModal(); } });
  }

  // 对外暴露（供本页交互与验收测试调用；不作为其他模块的公共接口）
  window.FlowTemplatesStore = {
    currentUser: CURRENT_USER,
    all: () => allRecords(),
    list: () => Object.values(allRecords()),
    get: (id) => getRecord(id),
    defOf: (rec) => getDef(rec),
    derive: deriveTemplate,
    savePatch: saveWorking,
    publish: publishDerived,
    tryDeleteNode,
    tryDeleteMandatoryControl,
    validateDerived,
    registry: () => registry.slice(),
    promptDocs: () => promptDocs,
    lastSim: () => lastSim,
    lastSaveError: () => lastSaveError,
    resetDemoOverrides,
    _keys: { OVERRIDE_KEY, REGISTRY_KEY }
  };
  window.FlowTemplatesUI = {
    state: ui, drawer,
    switchTab, renderTemplateList, openDrawer, closeDrawer, startEditFor,
    openUseModal, openDeriveModal, runTemplate, generatePromptDoc,
    currentSimResult: (flowId) => lastSim[flowId] || null
  };

  function init() {
    bindToolbar();
    updateTabCounts();
    // 页面默认停留在原有「流程目录」；标准流程模板作为独立页签，用户切换后展示。
    // 首次加载后刷新一次计数（等待 app.js 的 probe 完成）
    setTimeout(() => { updateTabCounts(); if (ui.view === 'templates') renderTemplateList(); }, 1200);
    setTimeout(() => { updateTabCounts(); }, 3000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();