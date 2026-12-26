/* 自动化任务管理 · 原型 · 唯一入口引导（由基线 site/auto/assets/app.js 增量适配）
 * 启动演示会话只读投影（GET /demo/v1/state）；不加载、不写入任何业务 localStorage（不复用旧浏览器存储），
 * 不发起旧真实服务请求，不启动定时器/真实作业。暴露 window.ATP_READY（启动完成）与 window.ATP_DS_READY（首次读取落定）。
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
  function settle() {
    if (window.ATP_DS_READY) return;
    window.ATP_DS_READY = true;
    A.emit('ds-settled', A.ds.status);
  }
  A.on('ds-loaded', settle);
  A.on('ds-error', settle);

  function boot() {
    // 仅内存态空壳：供 core 的时间/格式化函数使用；不读写业务 localStorage（不复用旧浏览器存储）
    A.state = A.emptyState();
    A.state.sim.clockMode = 'sim';
    if (!A.ui.MENUS.some(function (m) { return m.id === A.ui.V.menu; })) A.ui.V.menu = 'tasks';
    window.ATP_READY = true;
    A.ds.start(); // 先渲染“读取中”，再 GET /demo/v1/state；成功后自动重绘并落地深链
  }
  A.boot = boot;
  boot();
})();