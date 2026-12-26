/* 自动化任务管理 · 四菜单交互原型 v1.0 · 唯一入口引导
 * 加载隔离本地副本（或建立空白库），渲染四菜单，暴露 window.ATP_READY。
 * 不发起任何网络请求；不连接基线服务、数据库或外部系统。
 */
(function () {
  'use strict';
  const A = window.ATP;

  /* ---------- 脚本错误留痕（供走查记录通过/偏差/未测项） ---------- */
  A.errors = [];
  function recordError(msg) {
    A.errors.push({ at: new Date().toISOString(), msg: String(msg || 'unknown') });
    let box = document.getElementById('atp-errbox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'atp-errbox';
      box.style.cssText = 'position:fixed;right:12px;bottom:12px;max-width:420px;z-index:9999;background:#fff1f0;border:1px solid #ffa39e;color:#cf1322;padding:8px 12px;border-radius:8px;font:12px/1.5 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.12)';
      document.body.appendChild(box);
    }
    box.textContent = '脚本错误 ' + A.errors.length + ' 条：' + A.errors.slice(-1)[0].msg;
  }
  window.addEventListener('error', function (e) {
    recordError((e.message || 'error') + (e.filename ? ' @ ' + e.filename + ':' + e.lineno : ''));
  });
  window.addEventListener('unhandledrejection', function (e) {
    recordError('unhandledrejection: ' + (e.reason && (e.reason.message || e.reason) || 'unknown'));
  });

  /* ---------- 启动 ---------- */
  function boot() {
    const empty = A.emptyState();
    const saved = A.storage.load();
    A.state = saved || empty;
    Object.keys(empty).forEach(function (k) {
      if (A.state[k] === undefined) A.state[k] = empty[k];
    });
    ['meta', 'sim', 'registries', 'calendars'].forEach(function (k) {
      if (!A.state[k] || typeof A.state[k] !== 'object') A.state[k] = empty[k];
    });
    ['templates', 'tasks', 'occurrences', 'runs', 'batches', 'items', 'drill', 'inspections', 'inspectionRuns', 'pendings', 'audit'].forEach(function (k) {
      if (!Array.isArray(A.state[k])) A.state[k] = [];
    });
    if (!A.state.meta.packs) A.state.meta.packs = [];
    if (typeof A.state.sim.nowMs !== 'number') A.state.sim.nowMs = A.SIM0;

    if (!(A.ui.MENUS.some(function (m) { return m.id === A.ui.V.menu; }))) A.ui.V.menu = 'tasks';
    A.on('reset', function () { A.ui.rerender(); });

    A.ui.render({ top: true });
    window.ATP_READY = true;
  }
  A.boot = boot;
  boot();
})();
