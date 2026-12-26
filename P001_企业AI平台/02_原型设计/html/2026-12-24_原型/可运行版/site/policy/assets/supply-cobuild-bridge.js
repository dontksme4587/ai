/* ============================================================================
 * supply-cobuild-bridge.js — 策略共建页（非 SIM-01 原共策台视图）适配桥接
 *
 * 职责：
 *  1. 定版写 PG：window.publishFinalStrategyToPg() 仅在用户显式点击「确认定版 /
 *     发布并启用」时调用同源 POST /demo/v1/strategy/publish；页面加载不自动写库。
 *  2. 开发旁白 data-dev-note 补标：接口契约、内部版本串、排序调试字样等技术说明，
 *     在动态 innerHTML 重绘后由 MutationObserver 补标；正常业务提示/报错不加标。
 *
 * 本脚本只做桥接与标注，不改动原页面结构、页签、渲染函数与交互。
 * ============================================================================*/
(function () {
  'use strict';

  /* ---------------- 1. 定版发布到策略库（PG） ---------------- */
  var publishing = false;

  function draftText() {
    var el = document.getElementById('initialBrief');
    return el ? (el.innerText || el.textContent || '').trim() : '';
  }
  function draftTitle() {
    var t = document.getElementById('initialTitle');
    return t ? (t.textContent || '').trim() : '策略初稿';
  }

  function fetchJson(url, options) {
    return fetch(url, options).then(function (resp) {
      return resp.text().then(function (txt) {
        var body = null;
        try { body = txt ? JSON.parse(txt) : null; } catch (e) { body = null; }
        return { status: resp.status, body: body };
      });
    });
  }

  function setPublishStatus(cls, msg) {
    var box = document.getElementById('publishStatus');
    if (!box) return;
    box.className = cls;
    box.hidden = false;
    box.textContent = msg;
  }

  /* 原型：定版不再直接写库，而是把「待入库的策略条目」导出为 JSON 文件；
     由随包「写入PG.cmd」启动器选择该文件后直连演示库写入并回读。界面文案不得出现“入库成功”。 */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function stamp(d) { return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()); }
  function isoLocal(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); }

  window.publishFinalStrategyToPg = async function () {
    if (publishing) return;
    publishing = true;
    var btn = document.getElementById('publishStrategyBtn');
    if (btn) btn.disabled = true;
    try {
      /* 当前场景与时钟：取离线统一状态（由演示控制台切换）；拿不到按 promo 处理 */
      var scene = 'promo', clock = '', round = 2, seedEntry = null;
      try {
        var bs = await fetchJson('/demo/v1/bootstrap');
        if (bs.status === 200 && bs.body && bs.body.ok) {
          if (bs.body.scene) scene = bs.body.scene;
          if (bs.body.clock) clock = bs.body.clock;
        }
      } catch (e) { /* 读取失败不阻断导出 */ }
      try {
        var st = window.OFD && window.OFD.state ? window.OFD.state() : null;
        if (st) {
          if (st.runtime && st.runtime.scene) scene = st.runtime.scene;
          if (st.runtime && st.runtime.clock) clock = st.runtime.clock;
          if (st.runtime && st.runtime.round) round = st.runtime.round;
          seedEntry = st.demo && st.demo.strategy_entries ? st.demo.strategy_entries[scene] : null;
        }
      } catch (e2) { /* ignore */ }
      if (!seedEntry) throw new Error('离线数据包缺少该场景的策略底稿（' + scene + '），无法导出');

      var customText = draftText();
      if (!customText) throw new Error('初稿正文为空，未生成导出文件');
      var title = draftTitle() || seedEntry.title || '策略初稿';

      var entry = JSON.parse(JSON.stringify(seedEntry));
      var payload = entry.payload && typeof entry.payload === 'object' ? entry.payload : {};
      var nowIso = isoLocal(new Date());
      payload.schema_version = 2;
      payload.publish_channel = 'v4_original_cobuild';
      payload.publish_tag = nowIso;
      payload.trace_id = 'tr-ztt-' + scene + '-r' + round;
      var basisText = entry.strategy || '';
      var confirmLine = scene === 'promo'
        ? '【口径确认】双十一备料 A 链路：W40–W43 启动、W42–W45 入库、W45 末备齐 200 台（每周增量启动 50 台，周产能额外上限 50 台/周）。'
        : '【口径确认】新品试产 B 链路：按试产确认订单排产，无 W46 促销增量命中，与双十一备料场景隔离不串用。';
      entry.strategy = (customText ? (customText + '\n\n【测算口径正文】\n' + basisText) : basisText) + '\n' + confirmLine;
      if (customText) payload.cobuild_brief = customText.slice(0, 4000);
      payload.basis_strategy_text = basisText;
      payload.publish_source_note = 'cobuild_final';
      entry.payload = payload;
      entry.source = 'demo_co_create_v4';
      entry.title = String(title).slice(0, 80);
      entry.updated_by = 'demo-planner';
      entry.updated_at = nowIso;

      var expId = 'exp-' + Date.now().toString(36);
      var fileName = '策略_' + scene + '_待入库_' + stamp(new Date()) + '.json';
      var bundle = {
        kind: 'strategy-entry-export',
        app_scope: 'thunderobot_supply_balance_ztt',
        export_version: 1,
        export_id: expId,
        exported_at: nowIso,
        scene: scene,
        title: entry.title,
        note: '原型导出的策略条目。请双击随包「写入PG.cmd」并选择本文件，由本机启动器直连演示库写入并回读校验（本文件本身不会写库）。',
        entry: entry
      };
      var text = JSON.stringify(bundle, null, 1);
      if (window.OFD && typeof window.OFD.download === 'function') window.OFD.download(fileName, text, 'application/json;charset=utf-8');
      else {
        var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName;
        document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1200);
      }
      try {
        if (window.OFD && window.OFD.mutate) window.OFD.mutate(function (s) {
          s.exports = s.exports || [];
          s.exports.push({ export_id: expId, file_name: fileName, scene: scene, strategy_id: entry.strategy_id, title: entry.title, at: nowIso });
        });
      } catch (e3) { /* 记录导出历史失败不影响文件 */ }
      var msg = '已导出策略文件（未写入策略库）：' + fileName + ' · 请双击随包「写入PG」启动器并选择此文件完成入库';
      if (typeof window.toast === 'function') window.toast(msg);
      setPublishStatus('publish-ok', msg);
      return { exported: true, file_name: fileName, export_id: expId };
    } catch (e) {
      var msg2 = (e && e.message) || String(e);
      if (typeof window.toast === 'function') window.toast('导出策略文件失败：' + msg2);
      setPublishStatus('publish-err', '导出策略文件失败：' + msg2 + '（未生成任何文件，也未写库）');
      return false;
    } finally {
      publishing = false;
      if (btn) btn.disabled = false;
    }
  };

  function wirePublishBtn() {
    var btn = document.getElementById('publishStrategyBtn');
    if (btn) btn.onclick = function () { window.publishFinalStrategyToPg(); };
  }

  /* 包装原「确认定版」：原快照逻辑跑完后，仅在显式确认时写 PG */
  function wrapFinalConfirm() {
    var confirmBtn = document.getElementById('finalConfirm');
    if (!confirmBtn) return;
    var orig = confirmBtn.onclick;
    confirmBtn.onclick = function (ev) {
      if (typeof orig === 'function') orig.call(this, ev);
      if (typeof window.publishFinalStrategyToPg === 'function') window.publishFinalStrategyToPg();
    };
  }

  /* ---------------- 2. data-dev-note 补标 ---------------- */
  var DEV_TOKEN_RE = /(§12|registry_hash|dict_version|fmt_version|canon_version|operator_step_ref|metric_result_ref|caliber_version|rank_key|p28-iso34|mat\.master@|bom\.list@|code_hash|ledger_id|spec_id|trace_depth|只读重放|只读消费|SYNTHETIC\/TEST|env_fingerprint|固定合成场景|operator_registry|run_ledger|replay_diff|evidence_lr_estimator|sensitivity_flip|scenario_normalize|consensus_record|snapshot_freeze|forecast_baseline|bayes_update|decision_tree_expected_utility|rdm_regret|evidence_impact_rank|p28-t35|request_id|trace_id|step_level|result_level|口径版本|版本引用|参数依据|证据条件独立|假设空间|后验概率|似然比|后悔值|期望效用|EV_)/;

  var DEV_CONTAINER_RE = /(md-body|lp-|plv01-|consList|draftOutline|initialMethodFold|finalSnapshotCard|cons-card|outline-row|p39FreshBanner|method-drawer|spec-box|cmp-box|steps-tbl|replay-row|ledger)/;
  var DEV_CLASS_RE = /(api-banner|plv01-note-line|plv01-hint|rank-key|(^|\s)na($|\s)|v2tag|(^|\s)lv2($|\s)|(^|\s)lv3($|\s)|spec-box|cmp-box|steps-tbl|replay-row|lp-sec|plv01-sub|cons-meta|method-relation-wrap|plv01-tag\s+muted)/;

  function clsOf(el) {
    return (el && el.className && el.className.baseVal !== undefined) ? el.className.baseVal : (el.className || '');
  }

  function inDevContainer(el) {
    var node = el;
    while (node && node.nodeType === 1) {
      if (DEV_CONTAINER_RE.test(node.id || '') || DEV_CONTAINER_RE.test(clsOf(node))) return true;
      node = node.parentNode;
    }
    return false;
  }

  function markElement(el) {
    if (!el || el.nodeType !== 1 || el.hasAttribute('data-dev-note')) return false;
    var cls = clsOf(el);
    if (DEV_CLASS_RE.test(cls)) { el.setAttribute('data-dev-note', ''); return true; }
    /* 技术字样只在技术容器内补标，避免把业务提示/操作引导误隐藏 */
    if (inDevContainer(el)) {
      var txt = (el.textContent || '');
      if (txt.length <= 260 && DEV_TOKEN_RE.test(txt)) { el.setAttribute('data-dev-note', ''); return true; }
    }
    return false;
  }

  function walk(root) {
    if (!root) return;
    var nodes = root.nodeType === 1
      ? [root].concat(Array.prototype.slice.call(root.querySelectorAll('*')))
      : (root.childNodes ? Array.prototype.slice.call(root.childNodes) : []);
    nodes.forEach(markElement);
  }

  var observer = null;
  function startObserver() {
    if (observer || !('MutationObserver' in window)) return;
    observer = new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        if (m.type === 'childList') {
          Array.prototype.slice.call(m.addedNodes).forEach(walk);
        } else if (m.type === 'characterData' && m.parentNode) {
          walk(m.parentNode);
        }
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function init() {
    wirePublishBtn();
    wrapFinalConfirm();
    walk(document.body);
    startObserver();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
