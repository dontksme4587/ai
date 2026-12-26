/* ============================================================================
 * 任务 34B · 业务指标管理「重算」入口 + 结果回跳对照（视图 bizmetric 专属）
 *
 * 边界：只在业务指标管理页提供重算入口；材料画像 / 经营看板不做。
 * 复用：实体/期间/来源标识装配与画像面板同一套机制（g.P28.helpers），不另造取数与算法。
 * 接口（契约补充 §1/§2/§4）：
 *   POST /api/v1/tasks            {type:'metric_recalc', trigger:'manual', source_page:'#bizmetric',
 *                                  scope:{metric,entity,period}, params:{entity,period,metric,sources,data,entityFields}}
 *   GET  /api/v1/tasks/{task_id} （任务中心已接入；本模块仅用任务号跳转）
 *   GET  /api/v1/metric-results/{request_id}  命中：run + metric_version + previous；404 run_not_found
 * 原则：不伪造入口、不假装成功；失败与未命中如实提示；会话态记录 task_id，不写库。
 * ==========================================================================*/
(function (g) {
  'use strict';
  var U = g.U, DP = g.DP;
  var H = (g.P28 && g.P28.helpers) || {};
  var API_TASKS = '/api/v1/tasks';
  var API_RESULTS = '/api/v1/metric-results';

  var sessionTasks = {};          /* metricId -> task_id（页面会话内存，刷新即失，不写库） */
  var deep = { requestId: '', status: 'idle', data: null, error: '' };
  var panel = null;                /* 当前重算面板状态（一次打开一份） */
  var seq = 0;

  function esc(s) { return U.esc(s); }
  function txt(v) { return (v === null || v === undefined) ? '' : String(v); }
  function has(x) { return x !== null && x !== undefined && x !== ''; }
  function enabled() { var p = (g.location || {}).protocol; return p === 'http:' || p === 'https:'; }
  function name(code) { return H.name ? H.name(code) : code; }
  function fmtime(iso) { return H.fmtime ? H.fmtime(iso) : txt(iso); }

  function metrics() { return ((DP && DP.biz && DP.biz()) || {}).metrics || []; }
  function metricById(id) { return metrics().filter(function (m) { return m.id === id; })[0] || null; }

  /* ---------------- 重算入口可用性判定 ----------------
   * 可运算结构：存在计算图（nodes 非空）、非 pendingRule、有 output；所需来源已发布。
   * 任一不满足即禁用并说明原因，不提供伪造入口。 */
  function availability(mt) {
    var reasons = [];
    if (!mt) return { ok: false, reasons: ['指标不存在'] };
    var model = H.savedModel ? H.savedModel(mt) : null;
    if (!model) reasons.push('没有已保存的计算图（口径尚未对齐成可运算结构）');
    if (model && model.pendingRule) reasons.push('业务原话尚未对齐成可执行运算（pendingRule）');
    if (model && !model.output) reasons.push('计算图缺少输出节点');
    if (mt.status !== '已确认') reasons.push('口径尚未确认保存');
    if (mt.enabled === false) reasons.push('指标已停用');
    if (model && H.objectCodes) {
      H.objectCodes(model).forEach(function (code) {
        var pin = H.pinOf ? H.pinOf(code) : { published: false };
        if (!pin.published) reasons.push(name(code) + ' 的来源尚未发布数据版本');
      });
    }
    return { ok: reasons.length === 0, reasons: reasons };
  }

  /* ---------------- 指标卡注入（重算 / 查看任务进度入口） ---------------- */
  function clearInjected(card) {
    Array.prototype.slice.call(card.querySelectorAll('.mr-btn,.mr-reason,.mr-strip')).forEach(function (n) {
      n.parentNode && n.parentNode.removeChild(n);
    });
    card.classList.remove('mr-hit');
  }

  function injectCard(mt, card) {
    clearInjected(card);
    var head = card.querySelector('.h');
    if (!head) return;
    var taskId = sessionTasks[mt.id];
    var btn = g.document.createElement('button');
    btn.className = 'bz-btn sm ghost mr-btn';
    if (taskId) {
      btn.className = 'bz-btn sm primary mr-btn';
      btn.textContent = '查看任务进度';
      btn.setAttribute('data-mr', 'progress');
      btn.setAttribute('data-id', mt.id);
      btn.setAttribute('data-task', taskId);
    } else {
      var av = availability(mt);
      btn.textContent = '重算';
      btn.setAttribute('data-mr', 'open');
      btn.setAttribute('data-id', mt.id);
      if (!av.ok) {
        btn.disabled = true;
        btn.title = av.reasons.join('；');
        var reason = g.document.createElement('div');
        reason.className = 'mr-reason';
        reason.textContent = '暂不可重算：' + av.reasons.join('；');
        card.appendChild(reason);
      }
    }
    head.insertBefore(btn, head.firstChild.nextSibling || null);
  }

  function enhanceCards(host) {
    var cards = host ? host.querySelectorAll('#bmMetricCards .bm-met') : [];
    Array.prototype.slice.call(cards).forEach(function (card) {
      var id = (card.id || '').replace(/^met-/, '');
      var mt = metricById(id);
      if (mt) injectCard(mt, card);
    });
  }

  /* ---------------- 结果回跳：#bizmetric?id=<request_id> ---------------- */
  function deepRequestId() {
    var qp = (U.queryParams && typeof U.state.query === 'string') ? U.queryParams(U.state.query) : {};
    return qp.id || '';
  }
  /* 口径卡匹配：按 run.metric.id / version 匹配；本地指标 id 可能带工作空间前缀，按后缀兜底比对 */
  function matchMetric(run) {
    var mid = run && run.metric && run.metric.id;
    var mver = run && run.metric && run.metric.version;
    return metrics().filter(function (mt) {
      var idOk = (mt.id === mid) || (!!mid && mid.length > mt.id.length && mid.slice(-mt.id.length) === mt.id);
      var verOk = !mver || ('v' + (mt.specRev || 0)) === mver;
      return idOk && verOk;
    })[0] || null;
  }

  function fmtVal(v, unit) {
    if (v === null || v === undefined) return '无值';
    return String(v) + (unit ? ' ' + esc(unit) : '');
  }

  function stripHtml(data) {
    var run = data.run || {};
    var unit = (run.metric && run.metric.unit) || '';
    var prev = data.previous || null;
    var srcs = (run.sources || []).map(function (s) {
      return '<div class="mr-src">' + esc(name(s.objectId)) + ' · 来源版本 <span class="mono">' + esc(H.cleanVer ? H.cleanVer(s.version) : txt(s.version)) +
        '</span> · 选入 <b>' + esc(txt(s.pickedRows)) + '</b> 行 / 共 ' + esc(txt(s.totalRows)) + ' 行</div>';
    }).join('');
    var diff;
    if (prev) {
      var oldV = (prev.value === null || prev.value === undefined) ? '无值' : fmtVal(prev.value, '');
      diff = '<div class="mr-diff">与上一批次对照：<span class="mr-old">' + oldV + '</span>' +
        '<span class="mr-arrow">→</span><b>' + fmtVal(run.value, unit) + '</b>' +
        '（上一批次 ' + esc(prev.requestId || '—') + '）</div>';
    } else {
      diff = '<div class="mr-diff mr-prevnull">无上一批次（本指标该实体 + 期间的首批结果）</div>';
    }
    return '<div class="mr-strip" data-mr-strip="' + esc(run.requestId || '') + '">' +
      '<div class="mr-strip-head"><span class="mr-strip-title">本次重算批次</span>' +
      '<span class="mr-strip-val">' + fmtVal(run.value, unit) + '</span>' +
      '<span class="bz-chip">口径 ' + esc(((run.metric || {}).version) || (data.metric_version && data.metric_version.version) || '') + '</span></div>' +
      '<div class="mr-meta"><span>运行号 <span class="mono">' + esc(run.requestId || '—') + '</span></span>' +
      '<span>时间 ' + esc(fmtime(run.at)) + '</span>' +
      '<span>实体 ' + esc(txt((run.entity || {}).type)) + ' ' + esc(txt((run.entity || {}).id)) + '</span>' +
      '<span>期间 ' + esc(txt(run.period) || '—') + '</span></div>' +
      diff +
      (srcs || '<div class="mr-src">本次运行没有来源用量</div>') +
      (has(run.reason) ? '<div class="mr-reason">证据摘要：' + esc(run.reason) + '</div>' : '') +
      '</div>';
  }

  function renderDeepNote(host, html) {
    var old = host && host.querySelector('.mr-deepnote');
    if (old) old.parentNode.removeChild(old);
    if (!html || !host) return;
    var note = g.document.createElement('div');
    note.className = 'mr-deepnote' + (/错误|不存在|失败|不可用/.test(html) ? ' err' : '');
    note.innerHTML = html;
    host.insertBefore(note, host.firstChild);
  }

  function applyDeepToHost(host) {
    if (!host) return;
    /* 清掉旧高亮与条带 */
    Array.prototype.slice.call(host.querySelectorAll('.bm-met.mr-hit')).forEach(function (c) { c.classList.remove('mr-hit'); });
    Array.prototype.slice.call(host.querySelectorAll('.mr-strip')).forEach(function (n) { n.parentNode && n.parentNode.removeChild(n); });
    renderDeepNote(host, '');
    if (deep.status !== 'ready' || !deep.data) {
      if (deep.status === 'error') renderDeepNote(host, '<b>未找到运行号 ' + esc(deep.requestId) + ' 的重算结果</b>：' + esc(deep.error) + '。本页只展示服务端返回的真实批次，不补造数据。');
      else if (deep.status === 'loading') renderDeepNote(host, '正在读取运行号 ' + esc(deep.requestId) + ' 的重算结果…');
      return;
    }
    var mt = matchMetric(deep.data.run);
    if (!mt) {
      renderDeepNote(host, '<b>运行号 ' + esc(deep.requestId) + ' 的结果不属于本页指标口径</b>（指标 ' + esc(((deep.data.run || {}).metric || {}).id || '—') + '）：请核对后再查看。');
      return;
    }
    var card = g.document.getElementById('met-' + mt.id);
    if (!card) return;
    card.classList.add('mr-hit');
    var strip = g.document.createElement('div');
    strip.innerHTML = stripHtml(deep.data);
    while (strip.firstChild) card.appendChild(strip.firstChild);
    try { card.scrollIntoView({ block: 'center' }); } catch (e) { }
  }

  function loadDeep(host) {
    var rid = deepRequestId();
    if (!rid) { deep = { requestId: '', status: 'idle', data: null, error: '' }; applyDeepToHost(host); return; }
    if (deep.requestId === rid && deep.status !== 'loading') { applyDeepToHost(host); return; }
    deep = { requestId: rid, status: 'loading', data: null, error: '' };
    applyDeepToHost(host);
    if (!enabled()) {
      deep.status = 'error'; deep.error = '以文件方式打开：浏览器禁止读取指标结果接口';
      applyDeepToHost(host); return;
    }
    g.fetch(API_RESULTS + '/' + encodeURIComponent(rid), { headers: { Accept: 'application/json' } })
      .then(function (res) {
        return res.text().then(function (t) {
          var data = null; try { data = t ? JSON.parse(t) : null; } catch (e) { data = null; }
          return { status: res.status, data: data };
        });
      })
      .then(function (r) {
        if (r.status === 200 && r.data && r.data.run) {
          deep.status = 'ready'; deep.data = r.data; deep.error = '';
        } else if (r.status === 404) {
          deep.status = 'error'; deep.error = ((r.data && r.data.error && (r.data.error.message || r.data.error.code)) || 'run_not_found') + '（404）';
        } else {
          deep.status = 'error'; deep.error = ((r.data && r.data.error && (r.data.error.message || r.data.error.code)) || ('HTTP ' + r.status));
        }
        applyDeepToHost(host);
      })
      .catch(function (e) {
        deep.status = 'error'; deep.error = '网络异常：' + txt(e && e.message || e);
        applyDeepToHost(host);
      });
  }

  /* ---------------- 重算弹窗（复用画像面板的实体 / 期间 / 标识属性装配） ---------------- */
  function openPanel(metricId) {
    if (!enabled()) { U.toast('指标重算仅在本机 HTTP 版本提供'); return; }
    var mt = metricById(metricId);
    var av = availability(mt);
    if (!av.ok) { U.toast('暂不可重算：' + av.reasons.join('；')); return; }
    var model = H.savedModel(mt);
    var st = { mt: mt, model: model, objects: [], fields: {}, nameAttrs: {}, fieldsHow: {},
      pinsOf: {}, pins: {}, entityType: '', entityId: '', entityLabel: '',
      period: 'all', periodErr: '', validation: '', err: '', inflight: false };
    st.objects = H.objectCodes(model);
    st.objects.forEach(function (code) {
      var d = H.defaultField(model, code);
      st.fields[code] = d.attr; st.fieldsHow[code] = d.how;
      st.nameAttrs[code] = H.nameAttrOf(model, code, d.attr);
      st.pinsOf[code] = H.pinOf(code);
      st.pins[code] = {};
      if (st.pinsOf[code].published && st.pinsOf[code].src) st.pins[code][st.pinsOf[code].src] = st.pinsOf[code].ver;
    });
    var pd = H.periodOf(model);
    st.period = pd.period || 'all'; st.periodErr = pd.err || '';
    panel = st;
    U.modal({ title: '指标重算 · ' + (mt.name || mt.id), width: 'min(720px,94vw)', body: '' });
    paintPanel();
  }

  function panelFieldOptions(st, code) {
    var head = '<option value=""' + (st.fields[code] ? '' : ' selected') + '>请选择</option>';
    return head + H.candidates(st.model, code).map(function (c) {
      return '<option value="' + esc(c.attr) + '"' + (st.fields[code] === c.attr ? ' selected' : '') + '>' + esc(c.label) + '</option>';
    }).join('');
  }
  function panelEntityOptions(st) {
    var res = H.distinctEntities(st);
    if (res.err) return '<option value="">（' + esc(res.err) + '）</option>';
    if (!res.list.length) return '<option value="">（没有可选实体）</option>';
    return '<option value="">请选择</option>' + res.list.map(function (x) {
      return '<option value="' + esc(x.id) + '" data-label="' + esc(x.label) + '"' + (st.entityId === x.id ? ' selected' : '') + '>' +
        esc(x.id + (x.label ? '（' + x.label + '）' : '')) + '</option>';
    }).join('');
  }
  function panelHtml(st) {
    var ambiguous = st.objects.filter(function (code) { return st.fieldsHow[code] !== 'unique'; });
    var head = '<div class="mr-head"><span class="bz-chip blue">' + esc(st.mt.name || st.mt.id) + '</span>' +
      '<span class="bz-chip">口径 ' + esc(H.metricVersion(st.mt)) + '</span>' +
      '<span class="bz-chip ' + (st.mt.status === '已确认' ? 'ok' : 'warn') + '">' + esc(st.mt.status || '草稿') + '</span>' +
      '<span class="bz-chip">期间 ' + esc(st.periodErr ? '无法解析' : st.period) + '</span></div>';
    var pinLine = st.objects.map(function (code) {
      var p = st.pinsOf[code] || {};
      return '<span class="mr-pin">' + esc(name(code)) + '：' + (p.published ? esc(p.ver) + '（' + esc(txt(p.count)) + ' 行）' : '未发布数据版本') + '</span>';
    }).join('');
    var pick = '<div class="mr-form">' +
      '<label class="mr-lab">实体类型<input class="bz-inp" data-mr-role="entity-type" value="' + esc(st.entityType) + '" placeholder="如 材料 / SKU / 供应商"></label>' +
      '<label class="mr-lab">实体<select class="bz-sel" data-mr-role="entity-id">' + panelEntityOptions(st) + '</select></label></div>';
    var fields = ambiguous.length ? '<div class="mr-form">' + ambiguous.map(function (code) {
      return '<label class="mr-lab">' + esc(name(code)) + ' 标识属性<select class="bz-sel" data-mr-role="field" data-object="' + esc(code) + '">' + panelFieldOptions(st, code) + '</select></label>';
    }).join('') + '</div>' : '';
    var out = st.err ? '<div class="mr-err">' + esc(st.err) + '</div>'
      : (st.validation ? '<div class="mr-hint">' + esc(st.validation) + '</div>' : '');
    return '<div class="mr-panel" id="mrPanel">' + head +
      '<div class="mr-source-note">' + pinLine + '</div>' + pick + fields +
      '<div class="row mr-actions"><button class="bz-btn primary sm" data-mr="submit" data-id="' + esc(st.mt.id) + '">提交重算</button>' +
      (st.inflight ? '<span class="desc">正在提交…</span>' : '') + '</div>' +
      '<div class="mr-out">' + out + '</div></div>';
  }
  function paintPanel() {
    var host = U.$('#modalBody');
    if (host && panel) host.innerHTML = panelHtml(panel);
  }
  function collectFrom(host) {
    var st = panel; if (!st) return;
    var t = U.$('[data-mr-role="entity-type"]', host); if (t) st.entityType = t.value;
    var e = U.$('[data-mr-role="entity-id"]', host);
    if (e) {
      st.entityId = e.value;
      var opt = e.options[e.selectedIndex];
      st.entityLabel = opt ? (opt.getAttribute('data-label') || '') : '';
    }
    Array.prototype.slice.call(host.querySelectorAll('[data-mr-role="field"]')).forEach(function (sel) {
      st.fields[sel.getAttribute('data-object')] = sel.value;
    });
  }

  function submit() {
    var st = panel; if (!st) return;
    var host = U.$('#modalBody');
    collectFrom(host);
    var v = H.validate ? H.validate(st) : '';
    st.validation = v; st.err = '';
    if (v) { paintPanel(); return; }
    if (st.inflight) return;
    var draft = H.buildRequest(st, null);
    delete draft.requestId;                 /* requestId 不传，由服务端分配（v1.1 §1） */
    var body = {
      type: 'metric_recalc', trigger: 'manual', source_page: '#bizmetric',
      scope: { metric: { id: draft.metric.id, version: draft.metric.version }, entity: draft.entity, period: draft.period },
      params: draft
    };
    st.inflight = true; paintPanel();
    var token = ++seq;
    g.fetch(API_TASKS, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (res) {
      return res.text().then(function (t) {
        var data = null; try { data = t ? JSON.parse(t) : null; } catch (e) { data = null; }
        return { status: res.status, data: data };
      });
    }).then(function (r) {
      if (panel !== st || token !== seq) return;
      if (r.status === 202 || r.status === 201 || r.status === 200) {
        var tid = r.data && (r.data.task_id || r.data.taskId);
        if (!tid) { st.inflight = false; st.err = '服务受理但未返回任务编号（响应不完整）'; paintPanel(); return; }
        sessionTasks[st.mt.id] = tid;
        st.inflight = false;
        U.closeModal();
        U.toast('已受理指标重算：任务编号 ' + tid);
        U.paintView();
      } else {
        var msg = (r.data && r.data.error && (r.data.error.message || r.data.error.code)) || ('HTTP ' + r.status);
        st.inflight = false;
        st.err = '提交未被受理（' + r.status + '）：' + msg + '；本次未创建任务，未假装成功。';
        paintPanel();
      }
    }).catch(function (e) {
      if (panel !== st || token !== seq) return;
      st.inflight = false;
      st.err = '网络异常：本次未确认是否创建任务（' + txt(e && e.message || e) + '），请稍后重试。';
      paintPanel();
    });
  }

  function goTask(taskId) {
    if (!has(taskId)) { U.toast('该指标还没有受理中的任务'); return; }
    U.go('taskhub', { task: taskId }, 'task=' + encodeURIComponent(taskId));
  }

  /* ---------------- 事件委托（一次绑定） ---------------- */
  var HOOKED = false;
  function hook() {
    if (HOOKED) return; HOOKED = true;
    g.document.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('[data-mr]') : null;
      if (!el) return;
      var kind = el.getAttribute('data-mr');
      if (kind === 'open') { openPanel(el.getAttribute('data-id')); return; }
      if (kind === 'progress') { goTask(el.getAttribute('data-task') || sessionTasks[el.getAttribute('data-id')]); return; }
      if (kind === 'submit') { e.preventDefault(); submit(); return; }
    });
    g.document.addEventListener('change', function (e) {
      var el = e.target;
      if (!el || !el.getAttribute) return;
      var role = el.getAttribute('data-mr-role');
      if (role !== 'entity-id' && role !== 'entity-type' && role !== 'field') return;
      if (!panel) return;
      collectFrom(U.$('#modalBody'));
    });
  }

  /* bizmetric 视图每次渲染后调用：注入入口 + 处理回跳定位 */
  function afterRender(host) {
    hook();
    enhanceCards(host);
    loadDeep(host);
  }

  g.METRIC_RECALC = { afterRender: afterRender, availability: availability, openPanel: openPanel,
    session: sessionTasks, goTask: goTask };
})(typeof window !== 'undefined' ? window : globalThis);
