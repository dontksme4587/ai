/* 统一能力中心 · 产销滚动计划演示 v1.0 · 启动
 * 只读取本演示副本自己的 localStorage 键（ucp.supply-demo.v1.state），不复用旧原型存储；
 * 能力目录为页面预置（模拟），调用记录由同源 GET /demo/v1/state 的事件投影，不轮询、不写服务。
 */
(function () {
  'use strict';
  const U = window.UCCP;
  const ui = U.ui;

  const stored = U.storage.load();
  if (stored && Array.isArray(stored.capabilities) && Array.isArray(stored.providers)) {
    U.state = stored;
    U.state.tests = U.state.tests || [];
    U.state.calls = U.state.calls || [];
    U.state.audit = U.state.audit || [];
    U.state.drafts = U.state.drafts || {};
    U.state.meta = U.state.meta || {};
  } else {
    U.loadPreset();
  }
  U.demo.meta();
  U.ensureRuleSnapshots();
  U.on('reset', function () { U.ensureRuleSnapshots(); ui.render({ top: true }); });
  U.on('demo-sync', function (info) {
    info = info || {};
    const ae = document.activeElement;
    const typing = ae && ae.tagName && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.getAttribute && ae.getAttribute('data-uk');
    if (typing && !info.force) return; /* 不打断正在填写的页面表单；状态已更新，下次渲染生效 */
    ui.render({ keepScroll: true });
  });
  if (!ui.applyHash()) { /* 沿用会话中恢复的视图 */ }
  ui.render({ top: true });
  if (U.testUI && U.testUI.boot) U.testUI.boot();
  U.demo.bind();
  U.demo.refresh({ reason: 'boot' });
  window.UCCP_READY = true;
})();