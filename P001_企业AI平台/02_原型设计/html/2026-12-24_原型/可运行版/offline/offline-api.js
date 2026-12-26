/* ============================================================================
 * offline-api.js — 原型接口模拟（浏览器端“本地服务端”）
 *
 * 复用原接口契约（/api/v1 /api/v2 /api/v3 /api/models /catalog9.json /demo/v1 /api/v1 policy ...），
 * 由浏览器本地处理器应答，数据来自 offline-data.js 的初始快照与 localStorage 中的当前进度。
 * 说明：所有响应均为随包合成样本或按既有规则模拟的结果，不连接真实库、不调用真实大模型。
 * ============================================================================ */
(function () {
  'use strict';
  var OFD = window.OFD;
  if (!OFD) { console.error('[offline] core 未加载'); return; }
  var E = OFD.err;

  /* ============================ 通用工具 ============================ */
  function pad(n) { return String(n).padStart(2, '0'); }
  function nowStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  function isoNow(d) {
    d = d || new Date();
    var off = -d.getTimezoneOffset(), sign = off >= 0 ? '+' : '-', hh = pad(Math.floor(Math.abs(off) / 60)), mm = pad(Math.abs(off) % 60);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + sign + hh + ':' + mm;
  }
  function isoWeek(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    var day = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - day);
    var yStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    var wk = Math.ceil((((date - yStart) / 86400000) + 1) / 7);
    return date.getUTCFullYear() + '-W' + pad(wk);
  }
  function uid(prefix, n) {
    var s = '';
    for (var i = 0; i < (n || 8); i++) s += '0123456789abcdef'[Math.floor(Math.random() * 16)];
    return prefix + '-' + s;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ============================ /demo/v1 共享演示状态 ============================ */
  var DEFAULT_CLOCK = '2026-09-28T10:00:00+08:00';
  var SCENE_LABEL = { promo: '双十一备料（ZERO 18）', trial: '新品试产（ZERO Air 15）' };

  function baseLinkages(st) {
    var b = st.demo && st.demo.bootstrap ? st.demo.bootstrap : {};
    var promo = b.scene === 'promo' ? b.linkage : b.linkage_other_scene;
    var trial = b.scene === 'promo' ? b.linkage_other_scene : b.linkage;
    if (!promo || !trial) {
      promo = promo || { scene: 'promo', trace_id: 'tr-ztt-promo-r1', flow_run_id: 'fr-ztt-promo-r1', step_id: 'step-promo-r1-plan', operation_id: 'op-ztt-promo-r1-001', job_id: 'job-ztt-promo-r1-001', call_id: 'call-ztt-promo-r1-001', decision_id: 'dec-ztt-promo-r1', material: '10000003', product: 'ZERO 18', plant: '1200', weeks_summary: '' };
      trial = trial || { scene: 'trial', trace_id: 'tr-ztt-trial-r1', flow_run_id: 'fr-ztt-trial-r1', step_id: 'step-trial-r1-plan', operation_id: 'op-ztt-trial-r1-001', job_id: 'job-ztt-trial-r1-001', call_id: 'call-ztt-trial-r1-001', decision_id: 'dec-ztt-trial-r1', material: '10000005', product: 'ZERO Air 15', plant: '1100', weeks_summary: '' };
    }
    return { promo: promo, trial: trial };
  }
  function linkageFor(st, scene) {
    var lk = clone(baseLinkages(st)[scene]);
    var round = st.runtime.round || 1;
    ['trace_id', 'flow_run_id', 'step_id', 'operation_id', 'job_id', 'call_id', 'decision_id'].forEach(function (k) {
      if (lk[k]) lk[k] = String(lk[k]).replace(/-r\d+/, '-r' + round);
    });
    lk.clock = st.runtime.clock;
    return lk;
  }
  function buildBootstrap(st) {
    var sc = st.runtime.scene, lk = linkageFor(st, sc), other = linkageFor(st, sc === 'promo' ? 'trial' : 'promo');
    var isPromo = sc === 'promo';
    var mat = lk.material, plant = lk.plant, rnd = st.runtime.round || 1;
    var prefix = isPromo ? '双十一备料' : 'ZERO Air 15 试产';
    var flowId = isPromo ? 'flow_supply_promo' : 'flow_supply_trial';
    var flowName = isPromo ? '双十一备料排产联动流程' : '新品试产排产联动流程';
    var wkNote = isPromo ? 'W40–W43 启动口径核对完成，W45 末目标 200 台' : '试产按确认订单复核，未命中 W46 促销增量';
    var auto_tasks = [
      { key: sc + '_stock_watch', scene: sc, name: prefix + '·物料可用库存核查', desc: '核对工厂 ' + plant + ' 物料 ' + mat + ' 当前可用库存与需求窗口',
        target: { kind: 'capability', refId: 'cap_supply_stock', name: '周计划物料库存查询', version: 'v1', effect: 'read', idempotent: true, desc: '查询指定工厂与物料的周计划可用库存（模拟数据）', resources: ['res_sap_supply'] },
        params: { factory: plant, material: mat }, operation_id: lk.operation_id, job_id: lk.job_id, trace_id: lk.trace_id,
        status: 'succeeded', bizResult: 'applied', note: wkNote, trigger_cron_desc: '每周一 08:00（模拟调度）' },
      { key: sc + '_plan_recalc', scene: sc, name: prefix + '·排产联动流程触发', desc: '触发' + flowName + '并回写本幕联动单号',
        target: { kind: 'flow', refId: flowId, name: flowName, version: '1', desc: SCENE_LABEL[sc] + ' 周计划缺口与排产联动流程（模拟执行）', resources: ['res_sap_supply'] },
        params: { material: mat, plant: plant, trace_id: lk.trace_id }, operation_id: 'op-ztt-' + sc + '-r' + rnd + '-002', job_id: 'job-ztt-' + sc + '-r' + rnd + '-002', trace_id: lk.trace_id,
        status: 'succeeded', bizResult: 'applied', note: '关联 flow_run_id=' + lk.flow_run_id + ' · step_id=' + lk.step_id, trigger_cron_desc: '每日 09:30 窗口复核（模拟调度）' },
      { key: sc + '_gap_calc', scene: sc, name: prefix + '·周计划缺口测算', desc: '按周测算物料 ' + mat + ' 的缺口与到货节奏',
        target: { kind: 'capability', refId: 'cap_plan_gap_calc', name: '周计划缺口测算', version: 'v1', effect: 'read', idempotent: true, desc: '测算各周需求与库存差值（模拟计算）', resources: ['res_sap_supply'] },
        params: { factory: plant, material: mat, week: '2026-W40' }, operation_id: 'op-ztt-' + sc + '-r' + rnd + '-003', job_id: 'job-ztt-' + sc + '-r' + rnd + '-003', trace_id: lk.trace_id,
        status: 'succeeded', bizResult: 'applied', note: lk.weeks_summary, trigger_cron_desc: '每周三 10:00 复算（模拟调度）' }
    ];
    return { ok: true, version: 'v4-original-shell', scene: sc, scene_label: SCENE_LABEL[sc], clock: st.runtime.clock, clock_week: isoWeek(st.runtime.clock), linkage: lk, linkage_other_scene: other, auto_tasks: auto_tasks };
  }

  function demoRoute(ctx, st) {
    var p = ctx.path, m = ctx.method;
    if (p === '/demo/v1/bootstrap' && m === 'GET') return { json: buildBootstrap(st) };
    if (p === '/demo/v1/pg-status' && m === 'GET') {
      return { json: { reachable: false, error: '原型不连接策略库（PG）；如需入库，请使用随包「写入PG」启动器', total_count: null, active_count: null, database: 'enterprise_brain_supply_demo_v1' } };
    }
    if (p === '/demo/v1/strategy/pg-lookup' && m === 'GET') {
      return { json: { ok: false, error: '原型不连接策略库（PG）；策略定版仅导出文件，入库请使用随包「写入PG」启动器' } };
    }
    if (p === '/demo/v1/strategy/publish' && m === 'POST') {
      return { status: 409, json: { ok: false, error: { code: 'OFFLINE_NO_DIRECT_PG', message: '原型不直接写入策略库：请在策略共建页导出策略文件，再双击随包「写入PG」启动器入库' } } };
    }
    if (p === '/demo/v1/profile-entities' && m === 'GET') {
      var kind = ctx.query.kind || 'sku';
      var pe = (st.demo.profile_entities || {})[kind];
      if (!pe) return { status: 404, json: { error: { code: 'NOT_FOUND', message: '未知画像实体类型：' + kind } } };
      return { json: pe };
    }
    if (p === '/demo/v1/state' && m === 'POST') {
      var body = ctx.body || {}, action = body.action;
      if (action === 'set_scene') {
        if (body.scene !== 'promo' && body.scene !== 'trial') return { status: 400, json: { ok: false, error: { code: 'BAD_REQUEST', message: 'scene 只能是 promo 或 trial' } } };
        OFD.mutate(function (s) { s.runtime.scene = body.scene; });
        return { json: { ok: true, bootstrap: buildBootstrap(OFD.state()) } };
      }
      if (action === 'set_clock') {
        var raw = String(body.clock || '').trim();
        if (!raw) return { status: 400, json: { ok: false, error: { code: 'BAD_REQUEST', message: 'clock 不能为空' } } };
        var iso = raw;
        if (!/[+Z]/.test(raw)) iso = raw + ':00+08:00';
        if (/Z$/.test(iso)) iso = iso.slice(0, -1) + '+00:00';
        var dt = new Date(iso);
        if (isNaN(dt.getTime())) return { status: 400, json: { ok: false, error: { code: 'BAD_REQUEST', message: '演示时间格式不正确' } } };
        // 规范化成带 +08:00 的本地时间串（与原服务一致）
        var norm;
        if (/[+-]\d\d:\d\d$/.test(iso)) {
          var offMin = 0, mm2 = iso.match(/([+-])(\d\d):(\d\d)$/);
          if (mm2) offMin = (mm2[1] === '-' ? -1 : 1) * (parseInt(mm2[2], 10) * 60 + parseInt(mm2[3], 10));
          var cst = new Date(dt.getTime() + (480 - offMin) * 60000);
          norm = cst.getUTCFullYear() + '-' + pad(cst.getUTCMonth() + 1) + '-' + pad(cst.getUTCDate()) + 'T' + pad(cst.getUTCHours()) + ':' + pad(cst.getUTCMinutes()) + ':' + pad(cst.getUTCSeconds()) + '+08:00';
        } else { norm = iso; }
        OFD.mutate(function (s) { s.runtime.clock = norm; });
        return { json: { ok: true, bootstrap: buildBootstrap(OFD.state()) } };
      }
      if (action === 'reset_demo') {
        OFD.mutate(function (s) {
          s.runtime.scene = 'promo'; s.runtime.clock = DEFAULT_CLOCK; s.runtime.round = (parseInt(s.runtime.round, 10) || 1) + 1;
          s.runtime.cobuild_tasks = {}; s.runtime.strategy_results = {}; s.runtime.policy_v01_runs = {}; s.runtime.last_publishes = [];
          if (s.flow) s.flow.extra_runs = [];
        });
        return { json: { ok: true, bootstrap: buildBootstrap(OFD.state()) } };
      }
      return { status: 400, json: { ok: false, error: { code: 'BAD_REQUEST', message: '不支持的 action: ' + action } } };
    }
    return null;
  }

  /* ============================ 大脑：数据接入 / 数据对象 / 业务对象 / 模型 / 图谱 ============================ */
  function bTables(st) { return st.brain.tables.tables; }
  function findTable(st, tid) { return bTables(st).filter(function (t) { return t.id === tid; })[0] || null; }
  function findObj(st, kind, id) {
    var arr = st.brain[kind + '_objects'] || [];
    return arr.filter(function (o) { return o.id === id; })[0] || null;
  }
  function findGroup(st, kind, gid) {
    var arr = st.brain[kind + '_groups'] || [];
    return arr.filter(function (g) { return g.id === gid; })[0] || null;
  }
  function syncGroupCounts(st, kind) {
    var objs = st.brain[kind + '_objects'] || [];
    (st.brain[kind + '_groups'] || []).forEach(function (g) {
      g.object_count = objs.filter(function (o) { return o.group_id === g.id && o.status !== 'disabled'; }).length;
    });
  }
  function refreshEnabledCount(st) {
    var src = st.brain.sources[0];
    if (src) src.enabled_count = bTables(st).filter(function (t) { return t.enabled; }).length;
  }
  function vDefaultValidation() {
    return {
      ok: true, level: 'pass', block_count: 0, warn_count: 0,
      checks: [{ key: 'offline_basic', label: '原型校验', level: 'pass', message: '原型包按随包样本做基础校验（不连接真实校验服务）' }],
      feedback: []
    };
  }

  function brainRoute(ctx, st) {
    var p = ctx.path, m = ctx.method, q = ctx.query, B = st.brain;
    var mt;

    /* ---------- v1 数据接入 ---------- */
    if (p === '/api/v1/health' && m === 'GET') return { json: B.health || { ok: true } };
    if (p === '/api/v1/capabilities' && m === 'GET') return { json: B.capabilities || {} };
    if (p === '/api/v1/sources' && m === 'GET') return { json: { sources: B.sources, totals: { sources: B.sources.length, tables: bTables(st).length } } };
    if (p === '/api/v1/tables' && m === 'GET') return { json: { tables: bTables(st), total: bTables(st).length } };
    if (p === '/api/v1/tables/batch-status' && m === 'POST') {
      var ids = (ctx.body && ctx.body.ids) || [], en = !!(ctx.body && ctx.body.enabled);
      var results = [];
      OFD.mutate(function (s) {
        ids.forEach(function (tid) {
          var t = findTable(s, tid);
          if (!t) { results.push({ table_id: tid, table_name: tid, ok: false, code: 'NOT_FOUND', message: '源表不存在' }); return; }
          t.enabled = en; t.updated_at = nowStr();
          if (s.brain.table_details[tid] && s.brain.table_details[tid].table) { s.brain.table_details[tid].table.enabled = en; }
          results.push({ table_id: tid, table_name: t.table_name, ok: true });
        });
        refreshEnabledCount(s);
      });
      return { json: { results: results } };
    }
    mt = p.match(/^\/api\/v1\/tables\/([^/]+)\/mapping$/);
    if (mt && m === 'PUT') {
      var tidM = decodeURIComponent(mt[1]); var fields = (ctx.body && ctx.body.fields) || [];
      var d0 = B.table_details[tidM];
      if (!d0) return { status: 404, json: { error: { code: 'NOT_FOUND', message: '源表不存在' } } };
      OFD.mutate(function (s) {
        var d = s.brain.table_details[tidM];
        (d.mapping || []).forEach(function (f) {
          var nf = fields.filter(function (x) { return Number(x.pos) === Number(f.pos); })[0];
          if (nf) { if (nf.label !== f.label) { f.label = nf.label; f.manual = true; } if (nf.role) f.role = nf.role; }
        });
        d.table.mapping_status = (d.mapping || []).some(function (f) { return !String(f.label || '').trim(); }) ? 'pending' : 'complete';
        d.table.pending_fields = (d.mapping || []).filter(function (f) { return !String(f.label || '').trim(); }).length;
        d.table.mapping_version = 'm' + ((parseInt(String(d.table.mapping_version || 'm2').replace(/\D/g, ''), 10) || 2) + 1);
        d.mapping_version = d.table.mapping_version;
      });
      return { json: { notice: '映射已保存（原型：仅保存在本机浏览器进度中）' } };
    }
    mt = p.match(/^\/api\/v1\/tables\/([^/]+)\/sync$/);
    if (mt && m === 'POST') {
      var tidS = decodeURIComponent(mt[1]); var tS = findTable(st, tidS);
      if (!tS) return { status: 404, json: { error: { code: 'NOT_FOUND', message: '源表不存在' } } };
      return { json: { status: 'rejected', message: '原型不重新读取本机文件：当前展示随包样本，未做同步', table_id: tidS } };
    }
    if (p === '/api/v1/sources/preview' && m === 'POST') {
      return { status: 400, json: { error: { code: 'OFFLINE_READONLY_SAMPLE', message: '原型包只读展示随包样本，不解析新上传文件' } } };
    }
    if (p === '/api/v1/sources' && m === 'POST') {
      return { status: 400, json: { error: { code: 'OFFLINE_READONLY_SAMPLE', message: '原型包只读展示随包样本，不接入新来源' } } };
    }
    mt = p.match(/^\/api\/v1\/tables\/([^/]+)$/);
    if (mt && m === 'GET') {
      var tidD = decodeURIComponent(mt[1]); var dd = B.table_details[tidD];
      if (!dd) return { status: 404, json: { error: { code: 'NOT_FOUND', message: '源表不存在' } } };
      return { json: dd };
    }
    mt = p.match(/^\/api\/v1\/tables\/([^/]+)\/process$/);
    if (mt && m === 'GET') {
      var tidP = decodeURIComponent(mt[1]);
      return B.table_process[tidP] ? { json: B.table_process[tidP] } : { status: 404, json: { error: { code: 'NOT_FOUND', message: '解析过程不存在' } } };
    }
    mt = p.match(/^\/api\/v1\/tables\/([^/]+)\/versions$/);
    if (mt && m === 'GET') {
      var tidV = decodeURIComponent(mt[1]);
      return B.table_versions[tidV] ? { json: B.table_versions[tidV] } : { status: 404, json: { error: { code: 'NOT_FOUND', message: '版本记录不存在' } } };
    }
    mt = p.match(/^\/api\/v1\/tables\/([^/]+)\/versions\/([^/]+)\/rows$/);
    if (mt && m === 'GET') {
      var tidR = decodeURIComponent(mt[1]), ver = decodeURIComponent(mt[2]);
      var rr = (B.table_rows[tidR] || {})[ver];
      if (!rr) return { status: 404, json: { error: { code: 'NOT_FOUND', message: '未找到该版本样例数据' } } };
      var out = clone(rr);
      var lim = parseInt(q.limit || '0', 10) || 0;
      if (lim > 0 && out.rows && out.rows.length > lim) { out.rows = out.rows.slice(0, lim); out.truncated = true; }
      return { json: out };
    }

    /* ---------- v2 / v3 建模（数据对象 / 业务对象） ---------- */
    var mm = p.match(/^\/api\/(v2|v3)\/(.+)$/);
    if (!mm) {
      if (p === '/api/models' && m === 'GET') return { json: B.models };
      if (p === '/api/models' && m === 'PUT') {
        var newState = (ctx.body && ctx.body.state) || {};
        var rv = (parseInt((B.models && B.models.rev) || 0, 10) || 0) + 1;
        OFD.mutate(function (s) { s.brain.models = { rev: rv, state: newState }; });
        return { json: { rev: rv, state: newState } };
      }
      if (p === '/catalog9.json' && m === 'GET') return { json: B.catalog9 };
      return null;
    }
    var kind = mm[1] === 'v2' ? 'v2' : 'v3';
    var rest = mm[2];
    var groupsKey = kind + '_groups', objsKey = kind + '_objects', detKey = kind + '_object_details', impKey = kind + '_object_impact';

    if (rest === 'meta' && m === 'GET') return { json: B[kind + '_meta'] };
    if (rest === 'catalog' && m === 'GET') return { json: B[kind + '_catalog'] };
    if (rest === 'groups' && m === 'GET') {
      OFD.mutate(function (s) { syncGroupCounts(s, kind); });
      var gs = B[groupsKey] || [];
      return { json: { groups: gs, total: gs.length } };
    }
    if (rest === 'groups' && m === 'POST') {
      var gname = String((ctx.body && ctx.body.name) || '').trim();
      if (!gname || gname.length > 18) return { status: 422, json: { error: { code: 'BAD_REQUEST', message: '分组名称需为 1–18 个字' } } };
      if ((B[groupsKey] || []).some(function (g) { return g.name === gname; })) return { status: 409, json: { error: { code: 'GROUP_EXISTS', message: '分组名称已存在：' + gname } } };
      var ng = { id: uid('g'), name: gname, created_at: nowStr(), object_count: 0 };
      OFD.mutate(function (s) { s.brain[groupsKey].push(ng); });
      return { json: { group: ng, total: B[groupsKey].length } };
    }
    if (rest === 'objects' && m === 'GET') return { json: { objects: B[objsKey] || [], total: (B[objsKey] || []).length } };
    if (rest === 'objects' && m === 'POST') {
      // 离线新建根对象：基础可用（按随包样本的字段映射不能自动推导时，保留用户填写的属性名）
      var def = (ctx.body && ctx.body.definition) || {};
      if (!def.name || !def.grain || !def.source_id || !def.main_table_id) return { status: 422, json: { error: { code: 'DEFINITION_BLOCKED', message: '请补全对象名称、来源、主表与「一行代表什么」', details: { validation: vDefaultValidation() } } } };
      var tbl = findTable(st, def.main_table_id);
      var g = def.group_id ? findGroup(st, kind, def.group_id) : null;
      if (kind === 'v2') {
        var dup = (B.v2_objects || []).filter(function (o) { return o.main_table_id === def.main_table_id && !o.parent_object_id && o.status !== 'disabled'; })[0];
        if (dup) return { status: 422, json: { error: { code: 'DEFINITION_BLOCKED', message: '同一来源同一主表已有根对象「' + dup.name + '」，请复用或派生', details: { validation: vDefaultValidation(), root_object: { id: dup.id, name: dup.name } } } } };
      }
      var oidN = uid(kind === 'v2' ? 'do' : 'bo');
      var attrs = def.attributes || [];
      var names = attrs.map(function (a) { return a.name; }).filter(Boolean);
      var srcName = (B.sources && B.sources[0] && B.sources[0].name) || '';
      var objN = {
        id: oidN, name: def.name, group_id: g ? g.id : null, group_name: g ? g.name : '未分组',
        source_id: def.source_id || (B.sources[0] && B.sources[0].id) || '', source_name: srcName,
        main_table_id: def.main_table_id, main_table_name: tbl ? tbl.table_name : (def.main_table_name || ''),
        origin: (def.created_via === 'ai' ? 'ai' : 'manual'), origin_label: def.created_via === 'ai' ? 'AI 创建' : '人工创建', origin_kind: def.created_via === 'ai' ? 'ai' : 'manual',
        derivation_mode: null, parent_object_id: null, parent_object_name: null, parent_version_no: null,
        status: 'draft', status_label: '草稿', based_on_published: false, published_version_no: null, draft_version_no: 1, latest_version_no: 1,
        grain: def.grain, attribute_names: names, attribute_count: names.length,
        field_text: tbl ? (tbl.table_name + ' 主表') : '', table_names: tbl ? [tbl.table_name] : [], table_text: tbl ? tbl.table_name : '', unique_key_text: '',
        validation_ok: true, warn_count: 0, block_count: 0, ai_assist: null, ai_create: null,
        created_at: nowStr(), updated_at: nowStr(), published_at: null, disabled_at: null
      };
      var detailN = {
        object: objN, definition: def, working_version: { version_no: 1, state: 'draft', definition: def },
        validation: vDefaultValidation(), preview: { columns: (tbl && B.table_details[tbl.id] && B.table_details[tbl.id].columns) || [], rows: [] },
        versions: [{ version_no: 1, state: 'draft', state_label: '草稿', created_at: nowStr(), updated_at: nowStr(), published_at: null, grain: def.grain, attribute_count: names.length, for_publish_ok: true, summary: '原型新建草稿' }],
        parent: null, children: [], lineage: { nodes: [{ id: oidN, name: def.name, kind: 'self' }], edges: [] }, downstream: { message: '原型：未接引用服务' }, ai_create: null
      };
      OFD.mutate(function (s) { s.brain[objsKey].push(objN); s.brain[detKey][oidN] = detailN; syncGroupCounts(s, kind); });
      return { status: 201, json: detailN };
    }
    if (rest === 'objects/validate' && m === 'POST') return { json: vDefaultValidation() };
    if (rest === 'objects/preview' && m === 'POST') {
      return { json: { validation: vDefaultValidation(), preview: { columns: [], rows: [], note: '原型不重算样例预览' } } };
    }
    if (rest === 'assistant/ask' && m === 'POST') {
      return { status: 501, json: { error: { code: 'OFFLINE_NO_LLM', message: '原型不接真实大模型与在线助手' } } };
    }
    if (rest.indexOf('ai-create/') === 0 && m === 'GET') {
      if (rest === 'ai-create/catalogs') return { json: B.ai_catalogs };
      if (rest === 'ai-create/recent') return { json: B.ai_recent || { lists: [] } };
      var lm = rest.match(/^ai-create\/lists\/([^/]+)$/);
      if (lm) { var ld = (B.ai_lists || {})[decodeURIComponent(lm[1])]; return ld ? { json: ld } : { status: 404, json: { error: { code: 'NOT_FOUND', message: '未找到 AI 创建清单' } } }; }
      var bm = rest.match(/^ai-create\/batches\/([^/]+)$/);
      if (bm) { var bd = (B.ai_batches || {})[decodeURIComponent(bm[1])]; return bd ? { json: bd } : { status: 404, json: { error: { code: 'NOT_FOUND', message: '未找到 AI 创建批次' } } }; }
      return { status: 404, json: { error: { code: 'NOT_FOUND', message: '原型未内置该 AI 创建接口' } } };
    }
    var om = rest.match(/^objects\/([^/]+)$/);
    if (om) {
      var oid = decodeURIComponent(om[1]);
      var det = B[detKey] ? B[detKey][oid] : null;
      if (m === 'GET') {
        if (!det) return { status: 404, json: { error: { code: 'NOT_FOUND_OBJECT', message: '数据对象不存在' } } };
        var dGet = clone(det);
        var sum = findObj(st, kind, oid); if (sum) dGet.object = Object.assign({}, dGet.object, { group_id: sum.group_id, group_name: sum.group_name, status: sum.status, status_label: sum.status_label, based_on_published: sum.based_on_published, published_version_no: sum.published_version_no, draft_version_no: sum.draft_version_no, latest_version_no: sum.latest_version_no, name: sum.name });
        return { json: dGet };
      }
      if (m === 'PUT') {
        var bodyP = ctx.body || {};
        if (!det) return { status: 404, json: { error: { code: 'NOT_FOUND_OBJECT', message: '数据对象不存在' } } };
        // ① 移动到分组（离线专用语义）：只改归类与数量，不改发布状态、不新增版本
        if (Object.prototype.hasOwnProperty.call(bodyP, 'group_id') && !bodyP.definition) {
          var gid = bodyP.group_id || null;
          var g2 = gid ? findGroup(st, kind, gid) : null;
          if (gid && !g2) return { status: 400, json: { error: { code: 'BAD_REQUEST', message: '所选分组不存在' } } };
          OFD.mutate(function (s) {
            var o = findObj(s, kind, oid); if (o) { o.group_id = gid; o.group_name = g2 ? g2.name : '未分组'; o.updated_at = nowStr(); }
            var dd2 = s.brain[detKey][oid]; if (dd2 && dd2.object) { dd2.object.group_id = gid; dd2.object.group_name = g2 ? g2.name : '未分组'; dd2.object.updated_at = nowStr(); }
            if (dd2 && dd2.definition) dd2.definition.group_id = gid;
            syncGroupCounts(s, kind);
          });
          return { json: { ok: true, object: findObj(OFD.state(), kind, oid), detail: OFD.state().brain[detKey][oid] } };
        }
        // ② 保存草稿（编辑新版/编辑草稿）
        var defP = bodyP.definition || {};
        if (!defP.name || !defP.grain) return { status: 422, json: { error: { code: 'DEFINITION_BLOCKED', message: '请补全对象名称与「一行代表什么」', details: { validation: vDefaultValidation() } } } };
        var gidP = defP.group_id === undefined ? (det.object ? det.object.group_id : null) : (defP.group_id || null);
        var gP = gidP ? findGroup(st, kind, gidP) : null;
        OFD.mutate(function (s) {
          var d2 = s.brain[detKey][oid]; var o2 = findObj(s, kind, oid);
          var latest = 0; (d2.versions || []).forEach(function (v) { latest = Math.max(latest, v.version_no || 0); });
          var names2 = (defP.attributes || []).map(function (a) { return a.name; }).filter(Boolean);
          d2.definition = clone(defP);
          if (o2) {
            o2.name = defP.name; o2.grain = defP.grain; o2.group_id = gidP; o2.group_name = gP ? gP.name : '未分组';
            o2.attribute_names = names2; o2.attribute_count = names2.length; o2.updated_at = nowStr();
            if (o2.status === 'published' || o2.based_on_published) {
              var nextNo = (o2.draft_version_no || Math.max(o2.latest_version_no || 1, latest) + 1);
              o2.draft_version_no = nextNo; o2.latest_version_no = Math.max(o2.latest_version_no || 1, nextNo); o2.based_on_published = true; o2.status = 'draft'; o2.status_label = '草稿';
              if (!(d2.versions || []).some(function (v) { return v.version_no === nextNo; })) {
                (d2.versions = d2.versions || []).push({ version_no: nextNo, state: 'draft', state_label: '草稿', created_at: nowStr(), updated_at: nowStr(), published_at: null, grain: defP.grain, attribute_count: names2.length, for_publish_ok: true, summary: '编辑新版（原型）' });
              }
            } else if (o2.status === 'draft') {
              (d2.versions || []).forEach(function (v) { if (v.version_no === (o2.draft_version_no || 1)) { v.updated_at = nowStr(); v.grain = defP.grain; v.attribute_count = names2.length; } });
            }
          }
          d2.object = Object.assign({}, d2.object, o2 ? { name: o2.name, grain: o2.grain, group_id: o2.group_id, group_name: o2.group_name, status: o2.status, status_label: o2.status_label, based_on_published: o2.based_on_published, published_version_no: o2.published_version_no, draft_version_no: o2.draft_version_no, latest_version_no: o2.latest_version_no, attribute_names: o2.attribute_names, attribute_count: o2.attribute_count } : {});
          syncGroupCounts(s, kind);
        });
        return { json: OFD.state().brain[detKey][oid] };
      }
      return null;
    }
    var pm = rest.match(/^objects\/([^/]+)\/(publish|disable|impact|derive|versions)$/) || rest.match(/^objects\/([^/]+)\/versions\/(\d+)$/);
    if (pm) {
      var oid2 = decodeURIComponent(pm[1]); var det2 = (B[detKey] || {})[oid2]; var sum2 = findObj(st, kind, oid2);
      if (!det2 || !sum2) return { status: 404, json: { error: { code: 'NOT_FOUND_OBJECT', message: '对象不存在' } } };
      if (pm[2] === 'impact' && m === 'GET') {
        var imp = (B[impKey] || {})[oid2] || { children: (findObj(st, kind, oid2).parent_object_id ? [] : []), downstream: { message: '原型：未接引用服务，无法判断下游业务引用影响。' }, notes: [] };
        return { json: imp };
      }
      if (pm[2] === 'publish' && m === 'POST') {
        if (sum2.status === 'disabled') return { status: 409, json: { error: { code: 'OBJECT_DISABLED', message: '对象已停用，不可编辑/发布/派生' } } };
        if (sum2.status === 'published' && !sum2.based_on_published) return { status: 409, json: { error: { code: 'NO_DRAFT', message: '没有待发布的草稿（已发布版本生效中）' } } };
        OFD.mutate(function (s) {
          var o3 = findObj(s, kind, oid2); var d3 = s.brain[detKey][oid2];
          var targetNo = o3.draft_version_no || o3.latest_version_no || 1;
          (d3.versions || []).forEach(function (v) { if (v.version_no === targetNo) { v.state = 'published'; v.state_label = '已发布'; v.published_at = nowStr(); v.updated_at = nowStr(); } else if (v.state === 'published') { v.state = 'superseded'; v.state_label = '历史版本'; } });
          o3.status = 'published'; o3.status_label = '已发布'; o3.published_version_no = targetNo; o3.draft_version_no = null; o3.based_on_published = false; o3.latest_version_no = Math.max(o3.latest_version_no || 1, targetNo); o3.updated_at = nowStr(); o3.published_at = nowStr();
          d3.object = Object.assign({}, d3.object, { status: 'published', status_label: '已发布', published_version_no: targetNo, draft_version_no: null, based_on_published: false, latest_version_no: o3.latest_version_no });
        });
        return { json: OFD.state().brain[detKey][oid2] };
      }
      if (pm[2] === 'disable' && m === 'POST') {
        OFD.mutate(function (s) {
          var o4 = findObj(s, kind, oid2); var d4 = s.brain[detKey][oid2];
          o4.status = 'disabled'; o4.status_label = '已停用'; o4.disabled_at = nowStr(); o4.published_version_no = null; o4.draft_version_no = null; o4.updated_at = nowStr();
          (d4.versions || []).forEach(function (v) { if (v.state === 'published') { v.state = 'retired'; v.state_label = '已停用'; } });
          d4.object = Object.assign({}, d4.object, { status: 'disabled', status_label: '已停用', disabled_at: o4.disabled_at, published_version_no: null, draft_version_no: null });
          syncGroupCounts(s, kind);
        });
        return { json: OFD.state().brain[detKey][oid2] };
      }
      if (pm[2] === 'derive' && m === 'POST') {
        var mode = (ctx.body && ctx.body.mode) || 'inherit'; var defD = (ctx.body && ctx.body.definition) || clone(det2.definition || {});
        var newId = uid(kind === 'v2' ? 'do' : 'bo');
        var newG = defD.group_id ? findGroup(st, kind, defD.group_id) : null;
        var o5 = Object.assign({}, clone(sum2), { id: newId, name: defD.name || (sum2.name + '·派生'), origin: mode, origin_label: mode === 'inherit' ? '继承派生' : '复制派生', origin_kind: mode, derivation_mode: mode, parent_object_id: oid2, parent_object_name: sum2.name, parent_version_no: sum2.published_version_no || sum2.latest_version_no || 1, status: 'draft', status_label: '草稿', based_on_published: false, published_version_no: null, draft_version_no: 1, latest_version_no: 1, group_id: newG ? newG.id : null, group_name: newG ? newG.name : '未分组', created_at: nowStr(), updated_at: nowStr(), published_at: null, disabled_at: null });
        var d5 = { object: o5, definition: defD, working_version: { version_no: 1, state: 'draft', definition: defD }, validation: vDefaultValidation(), preview: clone(det2.preview || { columns: [], rows: [] }), versions: [{ version_no: 1, state: 'draft', state_label: '草稿', created_at: nowStr(), updated_at: nowStr(), published_at: null, grain: o5.grain, attribute_count: o5.attribute_count || 0, for_publish_ok: true, summary: '原型派生草稿' }], parent: { id: oid2, name: sum2.name }, children: [], lineage: clone(det2.lineage || {}), downstream: { message: '原型：未接引用服务' }, ai_create: null };
        OFD.mutate(function (s) { s.brain[objsKey].push(o5); s.brain[detKey][newId] = d5; syncGroupCounts(s, kind); });
        return { status: 201, json: d5 };
      }
      if (pm[2] === 'versions' && m === 'GET') {
        var no = parseInt(pm[3] || '0', 10);
        var cp = clone(det2); cp.replay_version = no; return { json: cp };
      }
    }
    return { status: 404, json: { error: { code: 'OFFLINE_NOT_BUILT', message: '原型未内置该建模接口：' + m + ' ' + p } } };
  }

  /* ============================ 策略模块（18862 契约） ============================ */
  function metricTasks(st) {
    var sc = st.runtime.scene;
    return [
      { task_id: 'mt-' + sc + '-01', request_id: 'mr-' + sc + '-plan-w40', status: 'succeeded', scope: { metric: { id: 'supply_' + sc + '_plan', name: sc === 'promo' ? '双十一备料周计划测算' : '试产订单排产测算' } } },
      { task_id: 'mt-' + sc + '-02', request_id: 'mr-' + sc + '-ending', status: 'succeeded', scope: { metric: { id: 'supply_' + sc + '_ending', name: '期末库存目标测算' } } }
    ];
  }
  function strategyResult(st, rid, ver) {
    var sc = st.runtime.scene, lk = linkageFor(st, sc), entries;
    if (sc === 'promo') {
      entries = [
        { key: 'start_window', label_key: '增量启动窗口', value: 'W40–W43', value_ref: { ref: lk.trace_id + ':start', type: 'metric', trace_depth: 0 } },
        { key: 'arrival_window', label_key: '到货入库窗口', value: 'W42–W45', value_ref: { ref: lk.trace_id + ':arrival', type: 'metric', trace_depth: 0 } },
        { key: 'ending_w45', label_key: 'W45 末目标库存（台）', value: 200, value_ref: { ref: lk.trace_id + ':w45', type: 'metric', trace_depth: 0 } },
        { key: 'weeks_summary', label_key: '备料口径摘要', value: lk.weeks_summary, value_ref: { ref: lk.trace_id + ':sum', type: 'metric', trace_depth: 0 } }
      ];
    } else {
      var m1 = /试产确认订单 (\d+) 台、启动周 ([^、]+)/.exec(lk.weeks_summary || '') || [];
      entries = [
        { key: 'orders_total', label_key: '试产确认订单（台）', value: parseInt(m1[1] || '300', 10), value_ref: { ref: lk.trace_id + ':orders', type: 'metric', trace_depth: 0 } },
        { key: 'start_weeks', label_key: '试产启动周', value: m1[2] || '', value_ref: { ref: lk.trace_id + ':sw', type: 'metric', trace_depth: 0 } },
        { key: 'weeks_summary', label_key: '试产口径摘要', value: lk.weeks_summary, value_ref: { ref: lk.trace_id + ':sum', type: 'metric', trace_depth: 0 } }
      ];
    }
    return { consistency_status: 'consistent', contract_version: 'strategy-result-v1', result_kind: 'strategy', versions: { dict_version: '1', fmt_version: '1' }, result: { request_id: rid, version: String(ver || '1'), sections: [{ section_key: 'supply_plan', entries: entries }] }, trace_summary: { step_level: 0, result_level: 1 }, warnings: [] };
  }
  function draftV1() {
    return {
      title: '双十一备料策略草稿（v1 原稿）',
      recommendation_sentence: '建议根据产能情况在 W40 至 W44 之间灵活安排备料生产，尽量满足大促供货需求。',
      scope: 'ZERO 18 · 物料 10000003 · 工厂 1200 · 2026 年 9–11 月',
      comparison_summary: '在 A1/A2/A3 三项候选中优先参考 A1，但未锁定每周启动窗口。',
      applicability: '适用于双十一备货窗口内、额外周产能 50 台/周的排产安排。',
      evaluation_method: '按周计划缺口与期末目标库存核对（合成输入）。',
      limitations: '未明确入库窗口与期末目标库存校验口径，需独立审计复核。',
      revision_note: '', actions_taken: [], evidence_refs: ['周计划明细', '产能与工作日历']
    };
  }
  function draftV2(st) {
    var rec = '';
    try { rec = ((st.demo.strategy_entries || {}).promo || {}).strategy || ''; } catch (_) { rec = ''; }
    var sentence = '建议按 W40–W43 四个周窗口分批启动额外增量各 50 台（对应 W42–W45 入库），确保 W45 末备齐 200 台，并优先保障 W45 前缺口闭合。';
    return {
      title: 'ZERO 18 双十一备料策略（修复稿）',
      recommendation_sentence: sentence + ((rec && rec.indexOf('W40') >= 0) ? (' 口径依据：' + String(rec).slice(0, 240)) : ''),
      scope: 'ZERO 18 · 物料 10000003 · 工厂 1200 · W40–W45（基准 clock 2026-W40）',
      comparison_summary: 'A1 最大后悔值 0.4 低于阈值 6.0，优于延后至 W43 单批集中启动与不加增量方案。',
      applicability: '适用于促销审批已批准、工厂 1200 周额外可用产能 50 台（上限 150 台/周）且 W40 当周可启动的前提。',
      evaluation_method: '逐周核对 starts/arrivals/ending 序列：W40–43 启动 → W42–45 入库 → W45/46/47 末 200/100/0 台。',
      limitations: '仅生成策略建议，未自动联系供应商或下发工单；若模拟时钟推迟至 W40 之后，W40 已错过需按实际可执行周重算。',
      revision_note: '按 v1 审计意见将模糊的“W40 至 W44 灵活安排”收敛为“W40–W43 启动、W42–W45 入库、W45 末 200 台”，并补充周产能 50 台约束与依据引用。',
      actions_taken: [], evidence_refs: ['周计划明细 · 10000003', '双十一活动物料范围', '周产能 150 台/周约束']
    };
  }
  function auditFail() {
    return {
      verdict: 'fail', mode: 'fixture', session_id: 'sess-audit-supply-01', context_id: 'ctx-audit-s1', model: '内置规则审计替身（fixture）', duration_ms: 12,
      findings: [
        { id: 'AUD-S1-1', source: 'model', location: 'recommendation_sentence', quote: '在 W40 至 W44 之间灵活安排备料生产', evidence: '备料口径要求 W40–W43 完成全部增量启动、W42–W45 入库；W44 启动对应 W46 入库，错过 W45 末 200 台目标。', impact: '会把最后一批入库推迟到 W46，导致 W45 峰前库存缺口 50 台。', requirement: '明确写为“W40–W43 启动、W42–W45 入库”，删除 W44 启动弹性表述。' },
        { id: 'AUD-S1-2', source: 'model', location: 'recommendation_sentence', quote: '尽量满足大促供货需求', evidence: '演示目标明确要求 W45 末 200 台，未给出可验收数值。', impact: '缺少可核对的验收目标，无法与周计划期末库存序列比对。', requirement: '写入 W45 末备齐 200 台的量化目标，并标注周产能约束前提。' }
      ]
    };
  }
  function auditPass(sfx) {
    sfx = sfx || '02';
    return { verdict: 'pass', mode: 'fixture', session_id: 'sess-audit-supply-' + sfx, context_id: 'ctx-audit-' + sfx, model: '内置规则审计替身（fixture）', duration_ms: 10, findings: [], checked_issues: [{ issue_id: 'AUD-S1-1', status: 'resolved' }, { issue_id: 'AUD-S1-2', status: 'resolved' }] };
  }
  function createPolicyRun(st, body) {
    body = body || {};
    var goal = String(body.goal || '').trim() || 'ZERO 18 双十一备料：W40–W43 启动、W42–W45 入库，W45 末备齐 200 台';
    var thr = body.threshold != null ? Number(body.threshold) : 6.0;
    var scenario = String(body.scenario || 'normal_generation');
    var maxCalls = Number(body.max_model_calls || 6);
    var d = new Date(), ts = pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
    var count = Object.keys(st.runtime.policy_v01_runs || {}).length;
    var trace = 'plv01-supply-' + ts + '-' + (count + 1);
    var v1 = { version: 1, kind: 'generated', status: 'returned', draft: draftV1(), audit: auditFail(), audit_effective_pass: false, program_findings: [{ id: 'PG-CHECK-1', source: 'program', location: 'recommendation_sentence', evidence: '规则检查：建议句未同时包含 W40、W42 与 200 台关键口径', impact: '关键时间窗/目标缺失', requirement: '补全启动窗、入库窗与期末目标' }] };
    var v2 = { version: 2, kind: 'repaired', source_version: 1, status: 'passed', draft: draftV2(st), audit: auditPass('02'), audit_effective_pass: true, program_findings: [] };
    var versions = [v1, v2];
    var run = {
      trace_id: trace, request_id: 'req-' + trace, scenario: scenario, status: 'completed', outcome: 'repaired_passed', model_calls_used: 3,
      state: {
        goal: goal, threshold: thr, scenario: scenario, max_model_calls: maxCalls, model_calls_used: 3, outcome: 'repaired_passed', active_version: 2,
        model_at_start: { real_model_connected: false, mode: 'fixture' }, usage_totals: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
        repair: { used: 1 }, status_note: '原稿 v1 经独立审计退回（2 项问题），主流程完成 1 次自动修复生成 v2，复审通过。',
        next_step: '可查看两版草稿差异；如需进入策略库，请在策略共建页导出策略文件并用随包「写入PG」启动器入库。',
        snapshot_ref: 'supply-demo-input-v1', versions: versions,
        frozen: { sample_id: 'ZTT-SUPPLY-2026W40', goal: goal, threshold: thr, weeks: ['2026-W40', '2026-W45'] }, frozen_hash: '7d2c91f0a4b6c8d0e2f4',
        outer: { actions: ['A1 按 W40–W43 分批启动备料', 'A2 延后至 W43 单批集中启动', 'A3 仅按原基础排产不加增量'], max_regret: { 'A1 按 W40–W43 分批启动备料': 0.4, 'A2 延后至 W43 单批集中启动': 4.5, 'A3 仅按原基础排产不加增量': 12.0 }, threshold: thr, qualified: ['A1 按 W40–W43 分批启动备料', 'A2 延后至 W43 单批集中启动'], winner: 'A1 按 W40–W43 分批启动备料', tie_actions: [], no_solution: false },
        tool_results: [{ call_id: 'tool-supply-calc-01', round: 1, duration_ms: 8, seq: 2, operator_sha256: '9f2a4c6e8102', result: { matrix: [[0.4, 2.1, 3.0], [4.5, 9.8, 14.2], [12.0, 22.5, 26.0]] } }],
        model_calls_summary: [
          { call_seq: 1, role: '主策略生成', phase: 'draft_v1', context_id: 'ctx-draft-s1', status: 'ok', requested_model: 'fixture', returned_model: 'fixture', total_tokens: 0, duration_ms: 5 },
          { call_seq: 2, role: '独立审计', phase: 'audit_v1', context_id: 'ctx-audit-s1', status: 'ok', requested_model: 'fixture', returned_model: 'fixture', total_tokens: 0, duration_ms: 12 },
          { call_seq: 3, role: '修复复审', phase: 'repair_and_audit_v2', context_id: 'ctx-repair-s2', status: 'ok', requested_model: 'fixture', returned_model: 'fixture', total_tokens: 0, duration_ms: 15 }
        ]
      },
      events: [
        { seq: 1, kind: 'model', actor: '主策略Agent', action: '生成原稿 v1', status: 'ok', model: 'fixture', duration_ms: 5, total_tokens: 0, created_at: isoNow(), detail: { meta: { context_id: 'ctx-draft-s1' } } },
        { seq: 2, kind: 'audit', actor: '审计Agent', action: '审计退回（verdict=fail，2 项发现）', status: 'ok', model: 'fixture', duration_ms: 12, total_tokens: 0, created_at: isoNow(), detail: { meta: { context_id: 'ctx-audit-s1' }, verdict: 'fail' } },
        { seq: 3, kind: 'model', actor: '主策略Agent', action: '按审计意见修复并复审通过 v2', status: 'ok', model: 'fixture', duration_ms: 15, total_tokens: 0, created_at: isoNow(), detail: { meta: { context_id: 'ctx-repair-s2' }, verdict: 'pass' } }
      ]
    };
    if (scenario === 'no_solution') {
      run.outcome = 'no_solution'; run.state.outcome = 'no_solution'; run.state.outer.no_solution = true; run.state.outer.winner = null;
      run.state.status_note = '在当前阈值约束下没有合格方案，交人工决策（不伪造通过）。';
    }
    return run;
  }

  function policyRoute(ctx, st) {
    var p = ctx.path, m = ctx.method, q = ctx.query, P = st.policy || {}, R = st.runtime || {};
    if (m === 'GET' && p === '/api/v1/operator-registry') return { json: P.operator_registry || {} };
    var sm = p.match(/^\/api\/v1\/strategy-results\/([^/]+)$/);
    if (m === 'GET' && sm) return { json: strategyResult(st, decodeURIComponent(sm[1]), q.version || '1') };
    if (m === 'GET' && p === '/api/v1/tasks') return { json: { items: metricTasks(st) } };
    var tm = p.match(/^\/api\/v1\/tasks\/([^/]+)$/);
    if (m === 'GET' && tm) {
      var tid = decodeURIComponent(tm[1]);
      if (R.cobuild_tasks && R.cobuild_tasks[tid]) return { json: R.cobuild_tasks[tid] };
      var mt = metricTasks(st).filter(function (x) { return x.task_id === tid; })[0];
      if (mt) { var out = Object.assign({}, mt, { output_versions: [{ kind: 'snapshot', ref: '1', version: '1' }], finished_at: isoNow() }); return { json: out }; }
      return { json: { task_id: tid, request_id: 'mr-' + R.scene + '-plan-w40', status: 'succeeded', output_versions: [{ kind: 'snapshot', ref: '1', version: '1' }], finished_at: isoNow() } };
    }
    var mrm = p.match(/^\/api\/v1\/metric-results\/([^/]+)$/);
    if (m === 'GET' && mrm) {
      var rid = decodeURIComponent(mrm[1]);
      return { json: { request_id: rid, caliber_version: 'v1', metric_version: { id: 'supply_weekly_plan_calc', version: 'v1' }, run: { request_id: rid, status: 'succeeded', snapshot_version: '1', caliber_version: 'v1', metric_version: { id: 'supply_weekly_plan_calc', version: 'v1' } } } };
    }
    if (p === '/api/v1/profile-runs' && m === 'GET') return { json: { runs: [] } };
    if (p === '/api/v1/profile-runs' && m === 'POST') return { status: 503, json: { error: { code: 'DEMO_READONLY_PROFILE', message: '演示环境画像查看已接入真实种子与计算，离线重算任务未启用（未伪造运行结果）。' } } };
    if (p === '/api/v1/policy-v01/status' && m === 'GET') return { json: P.policy_status || {} };
    if (p === '/api/v1/policy-v01/sample' && m === 'GET') { var sp = clone(P.policy_sample || {}); sp.as_of = R.clock; return { json: sp }; }
    var rm = p.match(/^\/api\/v1\/policy-v01\/runs\/([^/]+)$/);
    if (m === 'GET' && rm) {
      var tr = decodeURIComponent(rm[1]);
      var run = (R.policy_v01_runs || {})[tr];
      if (run) return { json: run };
      return { status: 404, json: { error: { code: 'NOT_FOUND', message: '未找到 trace=' + tr + ' 的运行记录（已重置或新开一轮）' } } };
    }
    if (p === '/api/v1/policy-v01/runs' && m === 'POST') {
      var created;
      OFD.mutate(function (s) { created = createPolicyRun(s, ctx.body || {}); s.runtime.policy_v01_runs[created.trace_id] = created; });
      return { json: { trace_id: created.trace_id, request_id: created.request_id, status: created.status } };
    }
    var cm = p.match(/^\/api\/v1\/policy-v01\/runs\/([^/]+)\/counterexample$/);
    if (m === 'POST' && cm) {
      var trace = decodeURIComponent(cm[1]); var found = (R.policy_v01_runs || {})[trace];
      if (!found) return { status: 404, json: { error: { code: 'NOT_FOUND', message: '未找到运行 ' + trace } } };
      var body = ctx.body || {}; var baseV = parseInt(body.base_version || 2, 10);
      var sentence = String(body.recommendation_sentence || '').trim();
      var nextNo = 0; (found.state.versions || []).forEach(function (v) { nextNo = Math.max(nextNo, v.version || 0); }); nextNo += 1;
      var stCopy = draftV2(st);
      stCopy.recommendation_sentence = sentence; stCopy.revision_note = '人工反例复制稿（基于 v' + baseV + ' 仅改建议陈述）';
      var good = sentence.indexOf('W40') >= 0 && sentence.indexOf('W42') >= 0 && sentence.indexOf('200') >= 0;
      var copyVer = { version: nextNo, kind: 'counterexample_copy', source_version: baseV, status: good ? 'passed' : 'returned', draft: stCopy, audit: good ? auditPass(String(nextNo)) : auditFail(), audit_effective_pass: good, program_findings: [] };
      var lastNo = nextNo;
      OFD.mutate(function (s) {
        var r2 = s.runtime.policy_v01_runs[trace]; var vs = r2.state.versions;
        vs.push(copyVer);
        if (good) { r2.outcome = 'passed'; r2.state.outcome = 'passed'; }
        else {
          var repNo = nextNo + 1;
          var vRep = { version: repNo, kind: 'repaired', source_version: nextNo, status: 'passed', draft: draftV2(s), audit: auditPass(String(repNo)), audit_effective_pass: true, program_findings: [] };
          vs.push(vRep); lastNo = repNo; r2.outcome = 'repaired_passed'; r2.state.outcome = 'repaired_passed';
        }
        r2.state.active_version = lastNo; r2.state.repair = r2.state.repair || {}; r2.state.repair.used = good ? 0 : 1; r2.state.versions = vs;
      });
      return { json: { version: nextNo, active_version: lastNo, trace_id: trace } };
    }
    if (p === '/api/v1/strategy-cobuild' && m === 'POST') {
      var d = new Date(), rid = 'cobuild-' + R.scene + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
      var task = { task_id: 'task-' + rid, request_id: rid, status: 'succeeded', type: 'strategy_cobuild', created_at: isoNow(), finished_at: isoNow(), output_versions: [{ kind: 'snapshot', ref: '1', version: '1' }] };
      OFD.mutate(function (s) { s.runtime.cobuild_tasks[task.task_id] = task; });
      return { json: { task_id: task.task_id, request_id: rid, status: 'succeeded' } };
    }
    return null;
  }

  /* ============================ Agent 编排（18863 契约） ============================ */
  function flowRoute(ctx, st) {
    var p = ctx.path, m = ctx.method, q = ctx.query, F = st.flow || {};
    if (m === 'GET' && p === '/api/health') return { json: F.health || { ok: true } };
    if (m === 'GET' && p === '/api/capabilities') return { json: F.capabilities || {} };
    if (m === 'GET' && p === '/api/catalog/status') return { json: F.catalog_status || {} };
    if (m === 'GET' && p === '/api/cobuild/status') return { json: F.cobuild_status || { available: false, modelConnected: false, isMock: true, notice: '原型不接真实模型，可使用画布查看与本地模拟运行' } };
    if (m === 'GET' && p === '/api/judge/status') return { json: F.judge_status || { reachable: true, note: '内置规则模拟审计（非真实模型）' } };
    if (m === 'GET' && p === '/api/flows') return { json: F.flows || [] };
    var fm = p.match(/^\/api\/flows\/([^/]+)(\/.*)?$/);
    if (fm) {
      var fid = decodeURIComponent(fm[1]), sub = fm[2] || '';
      if (m === 'GET' && sub === '') return F.flow_defs[fid] ? { json: F.flow_defs[fid] } : { status: 404, json: { error: { code: 'NOT_FOUND', message: '未找到流程 ' + fid } } };
      // 离线版补齐：设计页打开流程时读取 /draft 与 /published/{v}（原服务两者都返回流程定义）
      if (m === 'GET' && (sub === '/draft' || /^\/published\/v?\d+$/.test(sub) || /^\/versions\/v?\d+$/.test(sub))) {
        if (!F.flow_defs[fid]) return { status: 404, json: { error: { code: 'NOT_FOUND', message: '未找到流程 ' + fid } } };
        var fdOff = clone(F.flow_defs[fid]); if (sub === '/draft') fdOff.status = 'draft';
        return { json: fdOff };
      }
      if (m === 'GET' && sub === '/layout') return { json: F.flow_layouts[fid] || { nodes: [], edges: [], scope: '1', snapshot: {} } };
      if (m === 'GET' && sub === '/versions') return { json: F.flow_versions[fid] || { versions: [] } };
      if (m === 'GET' && sub === '/calls') return { json: F.flow_calls[fid] || { calls: [] } };
      if (m === 'POST' && sub === '/validate') return { json: { ok: true, valid: true, errors: [], warnings: [], note: '原型：基础校验通过（不连接真实校验服务）' } };
      if (m === 'POST' && sub === '/publish') return { status: 409, json: { error: { code: 'OFFLINE_READONLY_FLOW', message: '原型包不保存流程修改（随包展示已合并流程与运行记录）' } } };
      if (m === 'PUT' || m === 'POST') return { status: 409, json: { error: { code: 'OFFLINE_READONLY_FLOW', message: '原型包不保存流程修改（随包展示已合并流程与运行记录）' } } };
      return { status: 404, json: { error: { code: 'NOT_FOUND', message: '原型未内置该编排接口' } } };
    }
    if (m === 'GET' && p === '/api/runs') {
      var all = (F.runs || []).concat(F.extra_runs || []);
      if (q.flowId) all = all.filter(function (r) { return r.flowId === q.flowId; });
      return { json: all };
    }
    if (m === 'POST' && (p === '/api/runs' || p === '/api/runs/draft-trial')) {
      var body = ctx.body || {};
      var fid2 = body.flowId || (body.flow && body.flow.flowId) || (st.runtime.scene === 'trial' ? 'flow_supply_trial' : 'flow_supply_promo');
      var tmpl = null;
      Object.keys(F.run_details || {}).forEach(function (k) { var d0 = F.run_details[k]; if (!tmpl && d0 && d0.flowId === fid2) tmpl = d0; });
      tmpl = tmpl || (F.runs || [])[0] || {};
      var newRun = clone(tmpl);
      var rid = 'fr-offline-' + Date.now().toString(36);
      newRun.runId = rid; newRun.id = rid; newRun.flowId = fid2; newRun.flowName = (F.flow_defs && F.flow_defs[fid2] && F.flow_defs[fid2].name) || newRun.flowName;
      newRun.version = body.version || newRun.version || 1; newRun.status = 'succeeded'; newRun.outcome = 'goal_completed'; newRun.mode = 'trial';
      newRun.startedAt = isoNow(); newRun.finishedAt = isoNow();
      newRun.trace_id = 'tr-offline-' + rid; newRun.traceId = newRun.trace_id;
      newRun.context = Object.assign({}, newRun.context || {}, { trace_id: newRun.trace_id, note: '原型模拟试运行（基于随包样本）' });
      newRun.offlineSimulated = true;
      OFD.mutate(function (s) {
        s.flow.extra_runs = s.flow.extra_runs || [];
        s.flow.extra_runs.unshift(newRun);
        s.flow.run_details[rid] = newRun;
      });
      return { json: newRun };
    }
    var rdm = p.match(/^\/api\/runs\/([^/]+)$/);
    if (m === 'GET' && rdm) {
      var runId = decodeURIComponent(rdm[1]);
      var rd = (F.run_details || {})[runId];
      if (rd) return { json: rd };
      var inList = (F.extra_runs || []).filter(function (x) { return x.runId === runId || x.id === runId; })[0];
      if (inList) return { json: inList };
      return { status: 404, json: { error: { code: 'NOT_FOUND', message: '未找到运行记录 ' + runId } } };
    }
    if (m === 'POST' && /^\/api\/runs\/[^/]+\/judgment\/pull$/.test(p)) {
      return { status: 409, json: { error: { code: 'OFFLINE_JUDGE_UNAVAILABLE', message: '原型未接入在线审计替身服务，仅展示随包运行记录' } } };
    }
    if (m === 'POST' && (p === '/api/cobuild/propose' || p === '/api/cobuild/edit' || p === '/api/cobuild/merge')) {
      return { status: 409, json: { error: { code: 'OFFLINE_NO_LLM', message: '原型不接真实大模型：AI 共建需在原环境使用' } } };
    }
    return { status: 404, json: { error: { code: 'OFFLINE_NOT_BUILT', message: '原型未内置该接口：' + m + ' ' + p } } };
  }

  /* ============================ 统一路由入口 ============================ */
  OFD.route(function (ctx, st) {
    // 通用：/demo/v1 任意模块可用
    if (ctx.path.indexOf('/demo/v1/') === 0) {
      var r = demoRoute(ctx, st);
      return r || { status: 404, json: { error: { code: 'OFFLINE_NOT_BUILT', message: '原型未内置该演示接口：' + ctx.method + ' ' + ctx.path } } };
    }
    var mod = ctx.module;
    // 大脑页面：/api/v1 属数据接入；其他模块页面若访问 /api/v1 则走策略契约
    if (mod === 'brain') return brainRoute(ctx, st) || undefined;
    if (mod === 'policy') return policyRoute(ctx, st) || undefined;
    if (mod === 'flow') return flowRoute(ctx, st) || undefined;
    // 其它模块（auto / ucc / shell / console）：非 /demo/v1 的接口不在离线范围
    return undefined;
  });
})();