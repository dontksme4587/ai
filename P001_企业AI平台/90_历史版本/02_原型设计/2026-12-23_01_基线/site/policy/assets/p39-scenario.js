/* 任务 39B · 本次测试场景（p39）预设入口
 * 业务指标管理（#bizmetric）/ 画像记录（#p28run）各注入一条可点击预设；
 * 载荷仍走真实 POST /api/v1/tasks，取数来自只读批次行接口，不在前端手填数值。
 * 全程 SYNTHETIC/TEST；不直连 DB、不绕过页面。
 */
(function (g) {
  'use strict';
  var U = g.U;
  var API_TASKS = '/api/v1/tasks';

  function esc(v) { return U ? U.esc(v) : String(v == null ? '' : v); }
  function get(path) {
    return g.fetch(path, { headers: { 'Accept': 'application/json' } }).then(function (r) {
      return r.text().then(function (t) { var d = null; try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; } return { status: r.status, body: d }; });
    });
  }
  function post(path, body) {
    return g.fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
      return r.text().then(function (t) { var d = null; try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; } return { status: r.status, body: d }; });
    });
  }

  var SCEN = {
    metric: {
      type: 'metric_recalc', source_page: '#bizmetric',
      metric: { id: 'p39-MAT-LEAD', version: 'v1', name: '物料提前期合计', unit: '天' },
      entity: { id: 'M-100001', type: '材料', label: '直齿轮 模数2 20齿' },
      period: 'all', object: 'mat.master', source_version: 'v-bcde3be20687',
      entityField: '物料编码', metricField: '提前期(天)',
      expected: '12 天',
      model: {
        id: 'p39-MAT-LEAD', name: '物料提前期合计',
        note: '任务39 阶段一补强 synthetic 指标：按物料编码定位单行，提前期(天)求和；独立复算：取该物料编码行的 提前期(天) 数值。',
        nodes: [
          { id: 'a', kind: 'field', name: '提前期(天)', type: 'number', attrId: '提前期(天)', objectId: 'mat.master' },
          { id: 'r', op: 'sum', kind: 'op', name: '提前期合计', inputs: [{ node: 'a', role: 'value' }] }
        ],
        output: 'r', schema: 1, pendingRule: false, synthetic_test_only: true
      }
    },
    profile: {
      type: 'profile_refresh', source_page: '#p28run',
      metric: { id: 'p39-BOM-QTY', version: 'v1', name: 'BOM 用量合计', unit: 'kg' },
      entity: { id: 'M-100115', type: '材料', label: '控制模块 PCB 预焊' },
      period: 'all', object: 'bom.list', source_version: 'v-a681285bb70b',
      entityField: '子项物料编码', metricField: '用量',
      expected: '4 kg',
      model: {
        id: 'p39-BOM-QTY', name: 'BOM 用量合计',
        note: '任务39 阶段一补强 synthetic 指标：按子项物料编码定位单行，用量求和；独立复算：取该子项物料编码行的 用量 数值。',
        nodes: [
          { id: 'a', kind: 'field', name: '用量', type: 'number', attrId: '用量', objectId: 'bom.list' },
          { id: 'r', op: 'sum', kind: 'op', name: '用量合计', inputs: [{ node: 'a', role: 'value' }] }
        ],
        output: 'r', schema: 1, pendingRule: false, synthetic_test_only: true
      }
    }
  };

  function pickRow(sc, rows) {
    for (var i = 0; i < rows.length; i++) {
      var cells = rows[i].cells || rows[i];
      if (cells[sc.entityField] === sc.entity.id) return cells;
    }
    return null;
  }

  function buildBody(sc, row) {
    var metric = {
      id: sc.metric.id, version: sc.metric.version, name: sc.metric.name, unit: sc.metric.unit,
      model: sc.model
    };
    return {
      type: sc.type, trigger: 'manual', source_page: sc.source_page,
      scope: { entity: { id: sc.entity.id, type: sc.entity.type }, metric: { id: sc.metric.id, version: sc.metric.version }, period: sc.period },
      params: {
        entity: { id: sc.entity.id, type: sc.entity.type, label: sc.entity.label },
        period: sc.period, metric: metric,
        sources: {}, data: {}, entityFields: {}
      }
    };
  }

  function inject(host, kind) {
    if (!host || host.querySelector('[data-p39="' + kind + '"]')) return;
    var sc = SCEN[kind]; if (!sc) return;
    var objLabel = sc.object + '@' + sc.source_version;
    var sec = document.createElement('section');
    sec.setAttribute('data-p39', kind);
    sec.className = 'p39-scenario';
    sec.style.cssText = 'margin:12px 0;padding:12px 14px;border:1px solid #cfe0f2;border-radius:12px;background:#f4f8fd;';
    var actionLabel = kind === 'metric' ? '指标重算' : '画像刷新';
    sec.innerHTML =
      '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">' +
      '<span style="font-size:11px;font-weight:600;color:#1f3447;">本次测试场景（p39）· SYNTHETIC/TEST</span>' +
      '<span style="font-size:10.5px;color:#5a6b7b;">基于 <b>' + esc(objLabel) + '</b> 发起' + esc(sc.metric.name) +
      '（' + esc(sc.metric.id) + ' ' + esc(sc.metric.version) + '，' + esc(sc.entity.type) + ' ' + esc(sc.entity.id) + '，预期 ' + esc(sc.expected) +
      '）。取数来自只读批次行接口，不在前端手填数值。</span></div>' +
      '<div style="font-size:10px;color:#8494a4;margin-top:4px;">固定合成场景（固定数据版本 mat.master@v-bcde3be20687 / bom.list@v-a681285bb70b），非任意上传自动映射。</div>' +
      '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px;">' +
      '<span class="desc" style="font-size:10.5px;color:#5a6b7b;">来源版本 <code>' + esc(objLabel) + '</code></span>' +
      '<button class="bz-btn primary sm" type="button" data-p39-submit="' + kind + '">提交本次' + actionLabel + '（' + esc(sc.metric.id) + '）</button>' +
      '<span data-p39-out="' + kind + '" style="font-size:10.5px;color:#5a6b7b;"></span></div>';
    host.insertBefore(sec, host.firstChild);
  }

  function submit(kind) {
    var sc = SCEN[kind]; if (!sc) return;
    var out = document.querySelector('[data-p39-out="' + kind + '"]');
    var objLabel = sc.object + '@' + sc.source_version;
    if (out) out.textContent = '正在读取批次行…';
    get('/api/v1/source-batches/' + encodeURIComponent(sc.object) + '/rows?version=' + encodeURIComponent(sc.source_version)).then(function (r) {
      if (r.status !== 200 || !r.body) throw new Error('批次行接口 HTTP ' + r.status);
      var rows = r.body.rows || [];
      var row = pickRow(sc, rows);
      if (!row) throw new Error('未在 ' + objLabel + ' 找到实体 ' + sc.entity.id);
      var body = buildBody(sc, row);
      body.params.sources[sc.object] = sc.source_version;
      body.params.data[sc.object] = [row];
      body.params.entityFields[sc.object] = sc.entityField;
      if (out) out.textContent = '正在提交…';
      return post(API_TASKS, body);
    }).then(function (r) {
      var d = r.body || {};
      if (r.status === 202 || r.status === 201 || r.status === 200) {
        var tid = d.task_id || d.taskId; var rid = d.request_id || d.requestId;
        if (!tid && !rid) { if (out) out.textContent = '服务受理但未返回任务号/运行号（响应不完整），未假装成功。'; return; }
        if (out) out.innerHTML = '已受理：任务号 <code>' + esc(tid || '—') + '</code>，运行号 <code>' + esc(rid || '—') + '</code>。';
        if (U && U.go) U.go('taskhub', { task: tid });
      } else {
        var msg = (d.error && (d.error.message || d.error.code)) || ('HTTP ' + r.status);
        if (out) out.textContent = '提交未被受理（' + r.status + '）：' + msg + '；本次未创建任务，未冒充成功。';
      }
    }).catch(function (e) {
      if (out) out.textContent = '网络/接口异常：' + (e && e.message || e) + '；本次未确认是否创建任务，未假装成功。';
    });
  }

  function onDocClick(e) {
    var el = e.target.closest ? e.target.closest('[data-p39-submit]') : null;
    if (!el) return;
    submit(el.getAttribute('data-p39-submit'));
  }

  g.P39_SCENARIO = {
    injectMetric: function (host) { inject(host, 'metric'); },
    injectProfile: function (host) { inject(host, 'profile'); },
    submit: submit
  };
  document.addEventListener('click', onDocClick);
})(typeof window !== 'undefined' ? window : globalThis);
