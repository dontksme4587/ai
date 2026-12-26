/* 统一能力中心 · 三菜单交互原型 v1.0 · 启动
 * 只读取本原型自己的 localStorage 键（uccp.v1.state）；不访问基线库、不连接任何服务。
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
  }
  U.ensureRuleSnapshots();
  U.on('reset', function () { U.ensureRuleSnapshots(); ui.render({ top: true }); });

  if (!ui.applyHash()) { /* 沿用会话中恢复的视图 */ }
  ui.render({ top: true });
  if (U.testUI && U.testUI.boot) U.testUI.boot();
  window.UCCP_READY = true;
})();
