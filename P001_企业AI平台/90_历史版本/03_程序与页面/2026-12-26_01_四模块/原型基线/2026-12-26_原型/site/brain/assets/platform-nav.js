/* 企业 AI 策略平台 · 统一路径表与平台壳菜单渲染
 * 阶段一（数据接入）：/api/v1；阶段二（数据对象管理）：新增 /api/v2。
 * 接口前缀与路由集中在本文件，供后续阶段复用。
 */
(function (global) {
  'use strict';

  const API_PREFIX = '/api/v1';
  const DO_API_PREFIX = '/api/v2';
  const BO_API_PREFIX = '/api/v3';

  const routes = {
    // 补充令：首次交付直达业务画布（数据接入 v3.2），不再设临时导航首页
    index: './数据接入.html',
    ingest: './数据接入.html',
    dataObject: './数据对象管理.html',
    businessObject: './业务对象管理.html',
    dataMetric: '/数据指标管理.html',
    businessModel: '/业务模型管理.html'
  };

  // enabled=false 的菜单项只标注阶段，不生成可跳转链接、不建页面
  const menu = [
    { key: 'ingest', label: '数据接入', desc: '来源接入、字段映射与手动同步', route: routes.ingest, enabled: true, phase: '' },
    { key: 'dataObject', label: '数据对象管理', desc: '同源多表关联与属性选择（真实来源）', route: routes.dataObject, enabled: true, phase: '' },
    { key: 'businessObject', label: '业务对象管理', desc: '关联数据对象，定义业务属性与多来源映射', route: routes.businessObject, enabled: true, phase: '' },
    { key: 'dataMetric', label: '数据指标管理', desc: '业务指标定义与口径', route: routes.dataMetric, enabled: false, phase: '未开始' },
    { key: 'businessModel', label: '业务模型管理', desc: '业务模型编排与发布', route: routes.businessModel, enabled: false, phase: '未开始' }
  ];

  function esc(s) {
    return String(s == null ? '' : s)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  // 渲染平台壳菜单。opts: { compact:false, onEnter: fn(label, route) }
  function renderMenu(container, opts) {
    if (!container) return;
    opts = opts || {};
    const items = menu.map(function (m) {
      if (m.enabled) {
        return '<a class="menu-item on" href="' + m.route + '">' +
          '<span class="menu-name">' + esc(m.label) + '</span>' +
          (m.desc ? '<span class="menu-desc">' + esc(m.desc) + '</span>' : '') +
          '<span class="menu-arrow">→</span></a>';
      }
      return '<div class="menu-item off" aria-disabled="true">' +
        '<span class="menu-name">' + esc(m.label) + '</span>' +
        (m.desc ? '<span class="menu-desc">' + esc(m.desc) + '</span>' : '') +
        '<span class="menu-phase">' + esc(m.phase) + '</span></div>';
    }).join('');
    container.innerHTML = '<nav class="platform-menu" aria-label="业务建模菜单">' + items + '</nav>';
  }

  // 业务页顶栏：logo + 平台名 + 面包屑 + 隔离标记 + 返回平台链接
  function renderHeader(container, breadcrumb) {
    if (!container) return;
    const crumb = (breadcrumb || []).map(esc).join('　/　');
    container.innerHTML =
      '<header class="site-header">' +
      '<b class="logo">策</b>' +
      '<h3 class="site-title">企业 AI 策略平台</h3>' +
      (crumb ? '<span class="muted wide">　/　' + crumb + '</span>' : '') +
      '<span class="push tag warn">隔离体验站 · 合成数据 · 阶段三</span>' +
      '<a class="link" href="' + routes.ingest + '">数据接入 →</a>' +
      '<a class="link" href="' + routes.dataObject + '">数据对象管理 →</a>' +
      '<a class="link" href="' + routes.businessObject + '">业务对象管理 →</a>' +
      '</header>';
  }

  global.BrainSite = {
    API_PREFIX: API_PREFIX,
    DO_API_PREFIX: DO_API_PREFIX,
    BO_API_PREFIX: BO_API_PREFIX,
    routes: routes,
    menu: menu,
    esc: esc,
    renderMenu: renderMenu,
    renderHeader: renderHeader
  };
})(window);
