/* ============================================================================
 * offline-core.js — 原型统一浏览器端适配层（核心）
 *
 * 目标：双击 index.html 后，各业务页仍按原有 /api/...、/demo/v1/... 接口契约调用，
 * 但所有请求都在浏览器内由 offline-api.js 的本地处理器应答；数据存 localStorage，
 * 不依赖任何本地服务、网络、PostgreSQL 或真实模型。
 *
 * 职责：
 *  1) 统一状态存取（localStorage 单一键 + 修订号，跨 iframe 共享、刷新保留）；
 *  2) 拦截 window.fetch 与 XMLHttpRequest（含模型目录页的同步 XHR）；
 *  3) 路由分发（按所在模块 + 路径）与统一错误格式 {error:{code,message,details}}；
 *  4) 进度导出/恢复；重置指示。
 * 注意：这里只模拟原接口的响应与状态流转，不含任何真实数据、凭据或外部调用。
 * ============================================================================ */
(function () {
  'use strict';

  var KEY = 'sjw_offline_demo_v1';
  var SCHEMA = 2;
  var seed = window.__OFFLINE_SEED__ || { schema: SCHEMA };
  var routes = [];
  var listeners = [];

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function detectModule() {
    var p = '';
    try { p = decodeURIComponent(location.pathname || '').replace(/\\/g, '/'); } catch (_) { p = location.pathname || ''; }
    if (p.indexOf('/site/brain/') >= 0) return 'brain';
    if (p.indexOf('/site/policy/') >= 0) return 'policy';
    if (p.indexOf('/site/flow/') >= 0) return 'flow';
    if (p.indexOf('/site/auto/') >= 0) return 'auto';
    if (p.indexOf('/site/ucc/') >= 0) return 'ucc';
    if (/console(\.html)?$/i.test(p)) return 'console';
    return 'shell';
  }
  var moduleName = detectModule();

  function readStored() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var s = JSON.parse(raw); if (s && s.schema === SCHEMA) return s; }
    } catch (_) { }
    return null;
  }
  function getRev() { try { return localStorage.getItem(KEY + '.rev') || '0'; } catch (_) { return '0'; } }
  var current = null, currentRev = null;

  // metric-graph-patch v1：旧离线进度里的指标关系图是两节点占位图；若本地存的指标还没有业务口径关系图
  // （meta.graphMode!=='biz'），用种子里同 id 的新指标整体替换，避免旧浏览器缓存看不到新关系图。
  function migrate(s) {
    try {
      var sm = seed && seed.brain && seed.brain.models && seed.brain.models.state && seed.brain.models.state.metrics;
      var lm = s && s.brain && s.brain.models && s.brain.models.state && s.brain.models.state.metrics;
      if (!sm || !lm) return false;
      var changed = false;
      for (var i = 0; i < sm.length; i++) {
        var a = sm[i], meta = a && a[15];
        if (!meta || meta.graphMode !== 'biz') continue;
        var k = -1;
        for (var j = 0; j < lm.length; j++) { if (lm[j] && lm[j][15] && lm[j][15].id === meta.id) { k = j; break; } }
        if (k < 0) { lm.push(clone(a)); changed = true; continue; }
        if (!lm[k][15].graphMode || lm[k][15].graphMode !== 'biz') { lm[k] = clone(a); changed = true; }
      }
      // supplement-patch v1：旧本地进度补齐新增业务对象 / 业务模型 / 销售指标 / 策略绑定
      if (seed && seed.meta && seed.meta.supplement && seed.brain) {
        var sb = seed.brain, lb = s.brain || (s.brain = {});
        function mergeList(key, idOf) {
          var a = sb[key], b = lb[key];
          if (!a || !Array.isArray(a) || !Array.isArray(b)) return;
          var have = {};
          for (var x = 0; x < b.length; x++) { var k = idOf(b[x]); if (k) have[k] = 1; }
          for (var y = 0; y < a.length; y++) { var k2 = idOf(a[y]); if (k2 && !have[k2]) { b.push(clone(a[y])); have[k2] = 1; changed = true; } }
        }
        function idOfObj(o) { return o && o.id; }
        mergeList('v3_objects', idOfObj);
        mergeList('v3_object_details', idOfObj);
        mergeList('v3_object_impact', idOfObj);
        var sm2 = sm, lm2 = lm;
        for (var m1 = 0; m1 < sm2.length; m1++) {
          var gm = sm2[m1] && sm2[m1][15];
          if (!gm || !gm.sources) continue;
          for (var n1 = 0; n1 < lm2.length; n1++) {
            var lx = lm2[n1] && lm2[n1][15];
            if (lx && lx.id === gm.id) {
              if (!lx.sources) { lx.sources = gm.sources; lx.evidence = gm.evidence; lx.derived = gm.derived; lx.definition = gm.definition; lx.demo = gm.demo; changed = true; }
              if (sm2[m1][10] && !lm2[n1][10]) { lm2[n1][10] = sm2[m1][10]; changed = true; }
              if (gm.kgv && lx.kgv !== gm.kgv) { lm2[n1] = clone(sm2[m1]); changed = true; }
            }
          }
        }
        var sst = sb.models && sb.models.state, lst = lb.models && lb.models.state;
        if (sst && lst) {
          if (!Array.isArray(lst.models)) lst.models = [];
          var mh = {};
          for (var q = 0; q < lst.models.length; q++) { var qm = lst.models[q][15]; if (qm) mh[qm.id] = 1; }
          for (var q2 = 0; q2 < sst.models.length; q2++) {
            var am = sst.models[q2], amm = am && am[15];
            var isNewModel = amm && (amm.supplement || amm.demo || amm.id === 'b-seed-bm-promo' || amm.id === 'b-seed-bm-trial' || amm.id === 'b-seed-bm-panorama');
            if (isNewModel && !mh[amm.id]) { lst.models.push(clone(am)); changed = true; }
            else if (isNewModel && amm.kgv) {
              for (var q3 = 0; q3 < lst.models.length; q3++) {
                var em = lst.models[q3] && lst.models[q3][15];
                if (em && em.id === amm.id && em.kgv !== amm.kgv) { lst.models[q3] = clone(am); changed = true; }
              }
            }
          }
          var gh = lst.groups || [];
          (sst.groups || []).forEach(function (g) { if (gh.indexOf(g) < 0) { gh.push(g); changed = true; } });
          lst.groups = gh; lst.metric_count = lst.metrics.length;
        }
        var sc9 = sb.catalog9, lc9 = lb.catalog9;
        if (sc9 && lc9) {
          [['data', 'data'], ['biz', 'biz']].forEach(function (kk) {
            var src = sc9[kk[0]], dst = lc9[kk[1]];
            if (!Array.isArray(src) || !Array.isArray(dst)) return;
            var h = {}; dst.forEach(function (o) { if (o) h[o.id] = 1; });
            src.forEach(function (o) { if (o && !h[o.id]) { dst.push(clone(o)); changed = true; } });
          });
        }
        if (lb.meta) lb.meta.supplement = 1;
      }
      return changed;
    } catch (_) { return false; }
  }

  function ensure() {
    var rev = getRev();
    if (current && currentRev === rev) return current;
    var s = readStored();
    if (!s) { s = clone(seed); write(s); return current; }
    if (migrate(s)) { write(s); return current; }
    current = s; currentRev = rev;
    return current;
  }
  function write(s) {
    s.updated_at = new Date().toISOString();
    var rev = String((parseInt(getRev(), 10) || 0) + 1);
    current = s; currentRev = rev;
    try { localStorage.setItem(KEY, JSON.stringify(s)); localStorage.setItem(KEY + '.rev', rev); }
    catch (e) { console.error('[offline] 保存进度失败：', e); }
  }
  function state() { return ensure(); }
  function mutate(fn) {
    var s = ensure();
    var r = fn(s);
    write(s);
    notify({ type: 'offline-state-changed', by: moduleName });
    return r;
  }
  function notify(msg) {
    try { if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*'); } catch (_) { }
  }
  function resetRuntime() {
    write(clone(seed));
    notify({ type: 'offline-state-changed', by: moduleName, reset: true });
  }

  /* ---------------- 错误与路由 ---------------- */
  function ApiError(status, code, message, details) {
    this.status = status; this.code = code; this.message = message; this.details = details;
  }
  function err(status, code, message, details) { return new ApiError(status, code, message, details); }

  function route(fn) { routes.push(fn); }
  function onMutated(fn) { listeners.push(fn); }

  function isApiUrl(url) {
    var s = String(url || '');
    if (/^(data|blob|about|javascript):/i.test(s)) return false;
    s = normalizeUrl(s);
    // 页面里的接口写法：'/api/..'、'api/health'（相对）、'./demo/v1/..'、'/catalog9.json'（可能带 ?query）
    if (/^(\.\/|\/)?(api|demo\/v1)(\/|\?|$)/.test(s)) return true;
    if (/^(\.\/|\/)?catalog9\.json(\?|$)/.test(s)) return true;
    // 完整 http(s) 地址则看路径
    if (/^https?:\/\//i.test(s)) {
      try { var p = decodeURIComponent(new URL(s).pathname); return /^\/(api|demo\/v1)(\/|$)/.test(p) || /\/catalog9\.json$/.test(p); } catch (_) { return false; }
    }
    // Chrome 在 file:// 页面里 location.origin 为字符串 "file://"，页面拼出的地址形如 'file:///api/health'、'file:///demo/v1/bootstrap'：按接口根识别
    if (/^file:/i.test(s)) {
      return /(^|\/)(api|demo\/v1)(\/|\?|$)/.test(s) || /(^|\/)catalog9\.json(\?|$)/.test(s);
    }
    return false;
  }

  function normalizeUrl(url) {
    var s = String(url || '');
    // file:// 下 location.origin 为字符串 "null"，原页面里 location.origin + '/demo/v1/bootstrap' 会变成 "null/demo/v1/bootstrap"
    if (/^null\//.test(s)) s = '/' + s.slice(5);
    // S.base 在 file:// 下可能是 'file://' 去掉末尾斜杠后的 'file:'，拼出 'file:/api/..'、'file://api/flows'（被当成 host=api）等写法
    var fm = s.match(/^file:\/*(api|demo\/v1|catalog9\.json)(\/[^]*|\?[^]*|$)/i);
    if (fm) s = '/' + fm[1] + (fm[2] || '');
    return s;
  }

  function parseRequest(method, url, bodyText) {
    var rawUrl = normalizeUrl(url);
    var u;
    try { u = new URL(rawUrl, location.href); } catch (_) { u = { pathname: rawUrl.split('?')[0], search: '' }; }
    var path = u.pathname || '/';
    // file:// 下的相对解析可能把 /api/.. 解析成 /C:/.../api/...，这里收敛回接口根
    var m = path.match(/\/(api\/[^]*|demo\/v1\/[^]*|catalog9\.json)$/);
    if (m && path !== '/' + m[1]) path = '/' + m[1];
    var query = {};
    try { new URLSearchParams(u.search || '').forEach(function (v, k) { query[k] = v; }); } catch (_) { }
    var body = null;
    if (bodyText != null && bodyText !== '') {
      if (typeof bodyText === 'string') { try { body = JSON.parse(bodyText); } catch (_) { body = { _raw: bodyText }; } }
      else body = bodyText;
    }
    return { method: String(method || 'GET').toUpperCase(), path: path, query: query, body: body };
  }

  function dispatch(method, url, bodyText) {
    var req = parseRequest(method, url, bodyText);
    var ctx = { method: req.method, path: req.path, query: req.query, body: req.body, module: moduleName };
    var st = ensure();
    for (var i = 0; i < routes.length; i++) {
      var out;
      try { out = routes[i](ctx, st); }
      catch (e) {
        if (e instanceof ApiError) return { status: e.status, json: { error: { code: e.code, message: e.message, details: e.details || null } } };
        return { status: 500, json: { error: { code: 'OFFLINE_HANDLER_ERROR', message: (e && e.message) || String(e), details: null } } };
      }
      if (out) {
        if (out.raw !== undefined) return { status: out.status || 200, raw: out.raw, headers: out.headers || {} };
        if (method !== 'GET' && out.mutated !== false) { try { notify({ type: 'offline-mutated', by: moduleName, path: req.path }); } catch (_) { } }
        return { status: out.status || 200, json: out.json };
      }
    }
    return { status: 404, json: { error: { code: 'OFFLINE_NOT_BUILT', message: '原型未内置该接口：' + req.method + ' ' + req.path, details: null } } };
  }

  function toResponse(res) {
    var body = res.raw !== undefined ? res.raw : JSON.stringify(res.json === undefined ? {} : res.json);
    var headers = Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'X-Offline-Demo': '1' }, res.headers || {});
    return new Response(body, { status: res.status, headers: headers });
  }

  /* ---------------- 拦截 fetch ---------------- */
  var origFetch = window.fetch ? window.fetch.bind(window) : null;
  if (origFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var method = (init && init.method) || (input && input.method) || 'GET';
      if (isApiUrl(url)) {
        var body = init && init.body;
        if (body && typeof body !== 'string') { try { body = String(body); } catch (_) { body = null; } }
        var res = dispatch(method, url, body);
        // 异步返回，接近真实网络请求的时序
        return new Promise(function (resolve) { setTimeout(function () { resolve(toResponse(res)); }, 0); });
      }
      return origFetch(input, init);
    };
  }

  /* ---------------- 拦截 XMLHttpRequest（兼容模型目录页的同步 XHR） ---------------- */
  var OrigXHR = window.XMLHttpRequest;
  function OfflineXHR() {
    this._m = 'GET'; this._u = ''; this._async = true; this._hdr = {}; this._real = null; this._resp = null;
    this.readyState = 0; this.status = 0; this.statusText = ''; this.responseText = ''; this.response = '';
    this.onreadystatechange = null; this.onload = null; this.onerror = null; this.onloadend = null;
  }
  OfflineXHR.prototype.open = function (method, url, async) {
    this._m = method || 'GET'; this._u = url || ''; this._async = async !== false;
    if (!isApiUrl(this._u)) {
      this._real = new OrigXHR(); var self = this;
      this._real.onreadystatechange = function () { self.readyState = self._real.readyState; try { self.onreadystatechange && self.onreadystatechange(); } catch (_) { } };
      this._real.onload = function () { self.status = self._real.status; self.responseText = self._real.responseText; self.response = self._real.response; try { self.onload && self.onload(); } catch (_) { } };
      this._real.onerror = function (e) { try { self.onerror && self.onerror(e); } catch (_) { } };
      this._real.open(method, url, async);
    } else { this.readyState = 1; }
  };
  OfflineXHR.prototype.setRequestHeader = function (k, v) { if (this._real) { try { this._real.setRequestHeader(k, v); } catch (_) { } } else { this._hdr[String(k).toLowerCase()] = v; } };
  OfflineXHR.prototype.getResponseHeader = function (k) { if (this._real) return this._real.getResponseHeader(k); return String(k).toLowerCase() === 'content-type' ? 'application/json; charset=utf-8' : null; };
  OfflineXHR.prototype.getAllResponseHeaders = function () { if (this._real) return this._real.getAllResponseHeaders(); return 'content-type: application/json; charset=utf-8\r\nx-offline-demo: 1\r\n'; };
  OfflineXHR.prototype.abort = function () { try { this._real && this._real.abort(); } catch (_) { } };
  OfflineXHR.prototype.addEventListener = function (type, fn) { if (type === 'load') this.onload = fn; else if (type === 'readystatechange') this.onreadystatechange = fn; else if (type === 'error') this.onerror = fn; else if (type === 'loadend') this.onloadend = fn; };
  OfflineXHR.prototype.removeEventListener = function (type, fn) {
    if (type === 'load' && this.onload === fn) this.onload = null;
    else if (type === 'readystatechange' && this.onreadystatechange === fn) this.onreadystatechange = null;
  };
  OfflineXHR.prototype.send = function (body) {
    if (this._real) { this._real.send(body); return; }
    var self = this;
    if (!isApiUrl(this._u)) { this.readyState = 4; this.status = 404; this.responseText = ''; return; }
    var res = dispatch(this._m, this._u, typeof body === 'string' ? body : (body == null ? null : String(body)));
    function apply() {
      self.status = res.status; self.statusText = res.status === 200 ? 'OK' : 'Error';
      self.responseText = res.raw !== undefined ? res.raw : JSON.stringify(res.json === undefined ? {} : res.json);
      self.response = self.responseText; self.readyState = 4;
      try { self.onreadystatechange && self.onreadystatechange(); } catch (_) { }
      try { self.onload && self.onload(); } catch (_) { }
      try { self.onloadend && self.onloadend(); } catch (_) { }
    }
    if (this._async) setTimeout(apply, 0); else apply();
  };
  try { window.XMLHttpRequest = OfflineXHR; } catch (_) { }

  /* ---------------- 进度导出 / 恢复 ---------------- */
  function exportState() {
    return JSON.stringify({ kind: 'sjw-offline-progress', version: 1, exported_at: new Date().toISOString(), state: ensure() }, null, 1);
  }
  function importState(text) {
    var obj = JSON.parse(text);
    var s = obj && obj.kind === 'sjw-offline-progress' ? obj.state : obj;
    if (!s || s.schema !== SCHEMA || !s.brain || !s.runtime) throw new Error('进度文件格式不正确（不是本演示导出的进度文件）');
    migrate(s); // metric-graph-patch v1：旧进度文件里的占位关系图自动升级为业务口径关系图
    write(s);
    notify({ type: 'offline-state-changed', by: moduleName, imported: true });
    return s;
  }

  window.OFD = {
    KEY: KEY, SCHEMA: SCHEMA, module: moduleName,
    state: state, mutate: mutate, resetRuntime: resetRuntime, resetAll: function () { write(clone(seed)); notify({ type: 'offline-state-changed', reset: true }); },
    route: route, onMutated: onMutated, err: err, ApiError: ApiError, dispatch: dispatch,
    exportState: exportState, importState: importState, clone: clone
  };
})();
