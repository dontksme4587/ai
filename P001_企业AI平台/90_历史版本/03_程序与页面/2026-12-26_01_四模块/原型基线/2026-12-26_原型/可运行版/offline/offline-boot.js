/* offline-boot.js — 离线模式标记与窗口级小工具（加载顺序在 core/api 之后） */
(function () {
  'use strict';
  try { document.documentElement.setAttribute('data-offline-demo', '1'); } catch (_) { }
  // 离线模式下的页面内“下载文件”工具（策略导出、进度导出共用）
  window.OFD.download = function (filename, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename; a.style.display = 'none';
      document.body.appendChild(a); a.click();
      setTimeout(function () { try { a.remove(); URL.revokeObjectURL(url); } catch (_) { } }, 1500);
      return true;
    } catch (e) { console.error('[offline] download failed', e); return false; }
  };
})();