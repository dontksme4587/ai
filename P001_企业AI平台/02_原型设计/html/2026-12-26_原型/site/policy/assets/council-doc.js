/* ============================================================================
 * 任务 24B · 策略文案模块（完整版 / 精简版）
 * 文件：assets/council-doc.js
 * 导出：window.CouncilDoc = { build, reconcile, mount, version }
 *
 * 边界：
 *   - build / reconcile 是纯函数，不改入参，数据均为可序列化普通对象；A 使用。
 *   - mount(host, snapshot, actions) 返回 { update, destroy, flush }；C 使用。
 *   - 只读 snapshot（docInput / docState / ui），只发 actions.send；不写存储、不建第二份业务图。
 *   - 文案全部由实际节点、边、证据与有依据的手札提炼；不套固定话术、不臆造目标/阈值/监控结果。
 *   - 锚点独立于可编辑纯文本，选择与跳转按 ID。
 * ==========================================================================*/
(function (g) {
  'use strict';

  function arr(a) { return Array.isArray(a) ? a : []; }
  function clone(o) { try { return JSON.parse(JSON.stringify(o)); } catch (e) { return o; } }
  function flat(s) { return String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function svg(inner) { return '<svg class="cd24-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>'; }
  var ICON = {
    pin: svg('<path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11z"></path><circle cx="12" cy="10" r="2.4"></circle>'),
    rotate: svg('<path d="M20 12a8 8 0 1 1-2.6-5.9"></path><path d="M20 4v4h-4"></path>'),
    copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"></rect><path d="M5 15V5a2 2 0 0 1 2-2h8"></path>'),
    link: svg('<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"></path><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"></path>')
  };
  var KIND_LABEL = {
    root: '缘起', question: '问题拆解', path: '策略路径', premise: '考量/前提', risk: '风险/代价',
    step: '可试小步', goal: '待确认目标', constraint: '补充约束', action: '行动/监控',
    monitor: '指标监控', correlation: '本体关系', rule: '共享规则', share: '共享前提'
  };
  function kindLabel(k) { return KIND_LABEL[k] || (k || '节点'); }

  /* ---------- 结构推导（纯函数，只读 input） ---------- */
  function derive(input) {
    var src = input || {};
    var nodes = arr(src.nodes), edges = arr(src.edges);
    var byId = {}, kids = {}, branchParent = {};
    nodes.forEach(function (n) { if (n && n.id) byId[n.id] = n; });
    edges.forEach(function (e) {
      if (!e || e.kind !== 'branch') return;
      (kids[e.from] = kids[e.from] || []).push(e.to);
      if (!branchParent[e.to]) branchParent[e.to] = e.from;
    });
    var rootId = src.rootId && byId[src.rootId] ? src.rootId : (nodes[0] && nodes[0].id) || '';
    var keep = {}, depth = {};
    (function walk(id, d) {
      if (!id || keep[id] || !byId[id]) return;
      keep[id] = 1; depth[id] = d;
      arr(kids[id]).forEach(function (c) { walk(c, d + 1); });
    })(rootId, 0);
    /* 非 branch 边：被保留节点引用、且不在被剪集合里的节点 → 有效共享依据 */
    var linkFrom = {};
    var grew = true;
    while (grew) {
      grew = false;
      edges.forEach(function (e) {
        if (!e || e.kind === 'branch') return;
        if (!keep[e.from] || !byId[e.to] || keep[e.to]) return;
        keep[e.to] = 1; grew = true;
      });
    }
    edges.forEach(function (e) {
      if (!e || e.kind === 'branch') return;
      if (!keep[e.from] || !byId[e.to] || !keep[e.to]) return;
      (linkFrom[e.to] = linkFrom[e.to] || []).push(e.from);
    });
    var kept = Object.keys(keep).map(function (id) { return byId[id]; }).filter(Boolean);
    var all = function (pred) { return kept.filter(pred); };
    var trunk = all(function (n) { return n.kind === 'question' || (n.kind === 'root' && false); }).filter(function (n) { return n.id !== rootId; });
    if (!trunk.length) trunk = all(function (n) { return (depth[n.id] || 0) === 1 && n.kind !== 'path'; });
    var paths = all(function (n) { return n.kind === 'path'; });
    function kidsOf(id) { return arr(kids[id]).filter(function (c) { return keep[c] && byId[c]; }).map(function (c) { return byId[c]; }); }
    var summaries = paths.map(function (p) {
      var ch = kidsOf(p.id);
      return {
        node: p,
        premise: ch.filter(function (n) { return n.kind === 'premise' || n.kind === 'constraint'; }),
        risk: ch.filter(function (n) { return n.kind === 'risk'; }),
        step: ch.filter(function (n) { return n.kind === 'step' || n.kind === 'action'; }),
        others: ch.filter(function (n) { return ['premise', 'constraint', 'risk', 'step', 'action'].indexOf(n.kind) < 0; })
      };
    });
    /* 共享依据：被多条路径引用的，或没有主父的考量 */
    var shared = kept.filter(function (n) {
      if (n.id === rootId) return false;
      if (n.kind === 'root') return false;
      var refs = arr(linkFrom[n.id]);
      if (refs.length && (n.kind === 'premise' || n.kind === 'constraint')) return true;
      return (n.kind === 'premise' || n.kind === 'constraint') && !branchParent[n.id];
    });
    var sharedIds = {};
    shared.forEach(function (n) { sharedIds[n.id] = 1; });
    /* 路径卡片里不再重复列已归入共享的前提 */
    summaries.forEach(function (s) {
      s.premise = s.premise.filter(function (n) { return !sharedIds[n.id]; });
    });
    var conflicts = edges.filter(function (e) { return e && e.kind === 'conflict' && !e.resolved && keep[e.from] && keep[e.to]; })
      .map(function (e) { return { id: e.id, from: byId[e.from], to: byId[e.to], label: e.label || '' }; });
    var monitors = kept.filter(function (n) { return n.kind === 'monitor' || n.kind === 'action'; });
    var monitorEdges = edges.filter(function (e) { return e && e.kind === 'monitor' && keep[e.from] && keep[e.to]; });
    var correlations = edges.filter(function (e) { return e && e.kind === 'correlation' && keep[e.from] && keep[e.to]; });
    var rules = edges.filter(function (e) { return e && e.kind === 'rule' && keep[e.from] && keep[e.to]; });
    var goals = all(function (n) { return n.kind === 'goal'; });
    var issues = arr(src.issues);
    var ignored = arr(src.ignored);
    return {
      src: src, byId: byId, keep: keep, depth: depth, rootId: rootId,
      root: byId[rootId] || null, trunk: trunk, paths: paths, summaries: summaries,
      shared: shared, conflicts: conflicts, monitors: monitors, monitorEdges: monitorEdges,
      correlations: correlations, rules: rules, goals: goals, issues: issues, ignored: ignored,
      handbook: src.handbook || {}, refs: arr(src.refs), edges: edges
    };
  }

  function line(label, text) { return label + '：' + (flat(text) || '待确认'); }
  function joinList(items, sep) {
    var out = arr(items).map(function (x) { return flat(x); }).filter(Boolean);
    return out.length ? out.join(sep || '；') : '';
  }

  /* ---------- build ---------- */
  function build(input) {
    var D = derive(input);
    var title = flat(D.src.title) || flat(D.root && D.root.title) || '未命名推演';
    return { full: buildFull(D, title), brief: buildBrief(D, title) };
  }

  function buildFull(D, title) {
    var sections = [];
    /* 一、缘起与背景 */
    var bgBlocks = [];
    var seedText = flat(D.src.seed) || flat(D.root && D.root.title) || title;
    bgBlocks.push({ id: 'b:seed', text: '缘起：' + seedText, nodeIds: D.rootId ? [D.rootId] : [], edgeIds: [], refIds: [], manual: false, role: 'para' });
    var bgDetail = flat(D.root && D.root.detail) || '';
    if (bgDetail && bgDetail !== seedText) {
      bgBlocks.push({ id: 'b:bg', text: bgDetail, nodeIds: D.rootId ? [D.rootId] : [], edgeIds: [], refIds: [], manual: false, role: 'para' });
    }
    sections.push({ id: 's:bg', title: '一、缘起与背景', blocks: bgBlocks });

    /* 二、问题拆解与关键发现（覆盖全部主干，不只第一条） */
    var pb = D.trunk.map(function (n) {
      return { id: 'b:trunk:' + n.id, text: line(flat(n.title) || '问题拆解', flat(n.detail) || flat(n.summary)),
        nodeIds: [n.id], edgeIds: [], refIds: refIdsOf(n), manual: false, role: 'para' };
    });
    if (!pb.length) pb.push({ id: 'b:trunk:none', text: '暂无问题拆解记录：可回到树里补一层拆解，这里会如实更新。', nodeIds: [], edgeIds: [], refIds: [], manual: false, role: 'para' });
    sections.push({ id: 's:problem', title: '二、问题拆解与关键发现', blocks: pb });

    /* 三、保留策略路径全貌（全部保留路径） */
    var pathBlocks = [];
    D.summaries.forEach(function (s) {
      var n = s.node;
      pathBlocks.push({ id: 'b:path:' + n.id, text: flat(n.title) || '策略路径', nodeIds: [n.id], edgeIds: [], refIds: refIdsOf(n),
        manual: false, role: 'path', sub: flat(n.summary) || flat(n.detail) });
      pathBlocks.push({ id: 'b:path:' + n.id + ':premise', tag: '前提', role: 'kv',
        text: joinList(s.premise.map(function (x) { return flat(x.summary) || flat(x.title); })) || '待补充',
        nodeIds: s.premise.map(function (x) { return x.id; }), edgeIds: [], refIds: [], manual: false });
      pathBlocks.push({ id: 'b:path:' + n.id + ':risk', tag: '代价/风险', cls: 'risk', role: 'kv',
        text: joinList(s.risk.map(function (x) { return flat(x.summary) || flat(x.title); })) || '待补充',
        nodeIds: s.risk.map(function (x) { return x.id; }), edgeIds: [], refIds: [], manual: false });
      pathBlocks.push({ id: 'b:path:' + n.id + ':step', tag: '可先试小步', cls: 'action', role: 'kv',
        text: joinList(s.step.map(function (x) { return (flat(x.summary) || flat(x.title)) + (flat(x.detail) ? '（' + flat(x.detail) + '）' : ''); })) || '待补充',
        nodeIds: s.step.map(function (x) { return x.id; }), edgeIds: [], refIds: [], manual: false });
    });
    if (!pathBlocks.length) pathBlocks.push({ id: 'b:path:none', text: '暂无保留路径：当前保留子图里还没有策略路径节点。', nodeIds: [], edgeIds: [], refIds: [], manual: false, role: 'para' });
    sections.push({ id: 's:paths', title: '三、保留策略路径全貌', blocks: pathBlocks });

    /* 四、共享前提、冲突约束与监控 */
    var shb = [];
    if (D.shared.length) {
      var groups = {};
      D.shared.forEach(function (n) { (groups[flat(n.summary) || flat(n.title)] = groups[flat(n.summary) || flat(n.title)] || []).push(n); });
      shb.push({ id: 'b:shared', role: 'para', manual: false, text: '• 共享前提：' + D.shared.map(function (n) {
        var by = arr(D.edges).filter(function (e) { return e && e.kind !== 'branch' && e.from && e.to === n.id; }).map(function (e) { return D.byId[e.from]; }).filter(Boolean);
        return (flat(n.title) || n.id) + (by.length ? '（' + by.map(function (x) { return flat(x.title); }).slice(0, 3).join('、') + '共享）' : '');
      }).join('；'),
        nodeIds: D.shared.map(function (n) { return n.id; }), edgeIds: [], refIds: [] });
    }
    if (D.conflicts.length) {
      shb.push({ id: 'b:conflict', role: 'para', manual: false,
        text: '• 冲突约束：' + D.conflicts.map(function (c) {
          return (flat(c.from && c.from.title) || c.from && c.from.id || '—') + ' ↔ ' + (flat(c.to && c.to.title) || c.to && c.to.id || '—') + (c.label ? '（' + flat(c.label) + '）' : '');
        }).join('；') + '。建议先确认或先不启用冲突方。',
        nodeIds: D.conflicts.map(function (c) { return c.to && c.to.id; }).filter(Boolean),
        edgeIds: D.conflicts.map(function (c) { return c.id; }), refIds: [] });
    }
    var monParts = [];
    if (D.monitors.length) monParts.push('监控 ' + D.monitors.map(function (n) { return flat(n.title) + (refIdsOf(n).length ? '（' + refIdsOf(n).join('、') + '）' : ''); }).join('、'));
    if (D.correlations.length) monParts.push('本体相关：' + D.correlations.map(function (e) { return (flat(D.byId[e.from] && D.byId[e.from].title) || e.from) + ' ↔ ' + (flat(D.byId[e.to] && D.byId[e.to].title) || e.to) + (e.label ? '（' + flat(e.label) + '）' : ''); }).join('；'));
    if (D.rules.length) monParts.push('共享规则：' + D.rules.map(function (e) { return flat(D.byId[e.to] && D.byId[e.to].title) || e.to; }).join('、'));
    if (monParts.length) {
      shb.push({ id: 'b:monitor', role: 'para', manual: false, text: '• ' + monParts.join('；'),
        nodeIds: D.monitors.map(function (n) { return n.id; }), edgeIds: D.monitorEdges.concat(D.correlations, D.rules).map(function (e) { return e.id; }), refIds: [] });
    }
    if (!shb.length) shb.push({ id: 'b:shared:none', role: 'para', manual: false, text: '当前保留子图里没有共享前提、冲突约束或监控指标。', nodeIds: [], edgeIds: [], refIds: [] });
    sections.push({ id: 's:shared', title: '四、共享前提、冲突约束与监控', blocks: shb });

    /* 五、已忽略 / 已剪去路径（不进入正式结论） */
    var prunedText;
    if (D.ignored.length) {
      prunedText = D.ignored.map(function (x) {
        return '• ' + (flat(x.title) || x.id || '已剪枝') + (flat(x.path) ? '（' + flat(x.path) + '）' : '');
      }).join('\n');
    } else prunedText = '当前没有剪去任何枝桠。';
    sections.push({ id: 's:pruned', title: '五、已忽略 / 已剪去路径（不进入正式结论）', blocks: [
      { id: 'b:pruned', role: 'pruned', manual: false, text: prunedText, nodeIds: [], edgeIds: [], refIds: [] }
    ] });

    /* 版本与来源 */
    var refText = D.refs.length ? D.refs.map(function (r) { return flat(r.title || r.id) + (r.version ? '@' + r.version : '') + (r.state ? '（' + r.state + '）' : ''); }).join(' / ') : '暂无挂载依据';
    sections.push({ id: 's:meta', title: '', blocks: [
      { id: 'b:meta', role: 'meta', manual: false, text: '版本与来源：基于当前保留子图自动生成 · 挂载依据 ' + refText, nodeIds: [], edgeIds: [], refIds: D.refs.map(function (r) { return r.id; }) }
    ] });

    return { title: '策略完整版 · ' + title, subtitle: '完整版：包含缘起、问题拆解、保留路径全貌、共享前提与冲突、已忽略路径及依据', sections: sections };
  }

  function buildBrief(D, title) {
    var hb = D.handbook || {};
    var firstStep = flat(hb.primary) || (D.summaries.filter(function (s) { return s.step.length; })[0] || { step: [] });
    var stepText = flat(hb.primary);
    if (!stepText) {
      var withStep = D.summaries.filter(function (s) { return s.step.length; })[0];
      stepText = withStep ? (flat(withStep.node.title) + '：' + (flat(withStep.step[0].summary) || flat(withStep.step[0].title))) : '待确认：当前保留子图里还没有可试小步。';
    }
    var altPaths = D.summaries;
    var stepNode = (D.summaries.filter(function (s) { return s.step.length; })[0] || {}).node;
    var observe = joinList(hb.observe, '、') || (D.monitors.length ? D.monitors.map(function (n) { return flat(n.title); }).join('、') : '待确认：还没有可观测的验收口径。');
    var stop = joinList(hb.stop, '；') || '待确认：还没有停止条件。';
    var goal = D.goals.length ? D.goals.map(function (n) { return flat(n.title) + (flat(n.summary) ? '：' + flat(n.summary) : ''); }).join('；')
      : '待确认：本次推演还没有可观测的目标节点，可在树里补一个目标。';
    var constraint = D.shared.length ? D.shared.map(function (n) { return flat(n.title) || n.id; }).join('；') : '待确认：还没有稳定的硬约束或前提。';
    var openParts = [];
    if (D.conflicts.length) openParts.push(D.conflicts.map(function (c) {
      return '「' + (flat(c.to && c.to.title) || c.to.id) + '」与「' + (flat(c.from && c.from.title) || c.from.id) + '」存在冲突';
    }).join('；'));
    D.issues.forEach(function (it) { if (it && it.message) openParts.push(flat(it.message)); });
    var confirmNodes = D.byId ? Object.keys(D.keep).map(function (id) { return D.byId[id]; }).filter(function (n) { return n && n.status === '待确认'; }) : [];
    if (confirmNodes.length) openParts.push('待确认：' + confirmNodes.map(function (n) { return flat(n.title) || n.id; }).join('、'));
    if (!openParts.length) openParts.push('当前没有未处置冲突或待确认项。');
    var obs = D.monitors.map(function (n) { return n.id; });
    var sections = [
      { id: 's:q', title: '一句话问题', blocks: [
        { id: 'b:q', role: 'para', manual: false, text: flat(D.src.seed) || title, nodeIds: D.rootId ? [D.rootId] : [], edgeIds: [], refIds: [] }
      ] },
      { id: 's:brief', title: '', blocks: [
        { id: 'b:goal', role: 'brief', label: '策略目标', manual: false, text: goal, nodeIds: D.goals.map(function (n) { return n.id; }), edgeIds: [], refIds: [] },
        { id: 'b:constraint', role: 'brief', label: '硬约束与前提', manual: false, text: constraint, nodeIds: D.shared.map(function (n) { return n.id; }), edgeIds: [], refIds: [] },
        { id: 'b:step', role: 'brief', label: '建议先试的一小步', manual: false, text: stepText, nodeIds: stepNode ? [stepNode.id] : [], edgeIds: [], refIds: [] },
        { id: 'b:observe', role: 'brief', label: '观察什么', manual: false, text: observe, nodeIds: obs, edgeIds: [], refIds: [] },
        { id: 'b:stop', role: 'brief', label: '什么时候停', manual: false, text: stop, nodeIds: [], edgeIds: [], refIds: [] },
        { id: 'b:alt', role: 'brief', label: '备选路径', manual: false,
          text: altPaths.length ? altPaths.map(function (s) { return '• ' + (flat(s.node.title) || '路径') + '：' + (flat(s.node.summary) || flat(s.node.detail) || '待补充'); }).join('\n') : '暂无其他保留路径。',
          nodeIds: altPaths.map(function (s) { return s.node.id; }), edgeIds: [], refIds: [] },
        { id: 'b:open', role: 'brief', label: '当前冲突与待确认', manual: false, text: openParts.join('；'),
          nodeIds: confirmNodes.map(function (n) { return n.id; }), edgeIds: D.conflicts.map(function (c) { return c.id; }), refIds: [] }
      ] },
      { id: 's:meta-brief', title: '', blocks: [
        { id: 'b:meta-brief', role: 'meta', manual: false,
          text: '挂载依据：' + (D.refs.length ? D.refs.map(function (r) { return flat(r.title || r.id) + (r.state ? '（' + r.state + '）' : ''); }).join('、') : '暂无'),
          nodeIds: [], edgeIds: [], refIds: D.refs.map(function (r) { return r.id; }) }
      ] }
    ];
    return { title: '策略手札 · ' + title, subtitle: '精简版 · 适合汇报与拍板', sections: sections };
  }

  function refIdsOf(node) { return arr(node && node.refs).map(function (r) { return r && (r.id || r.code); }).filter(Boolean); }

  function allBlocks(doc) {
    var out = [];
    arr(doc && doc.sections).forEach(function (s) { arr(s.blocks).forEach(function (b) { out.push({ section: s, block: b }); }); });
    return out;
  }
  function hasManual(doc) { return allBlocks(doc).some(function (x) { return !!x.block.manual; }); }
  function blockMap(doc) {
    var m = {};
    allBlocks(doc).forEach(function (x) { m[x.block.id] = { section: x.section, block: x.block }; });
    return m;
  }
  /* 合并：保留仍适用的人工段，其余取当前；失效的人工段移入 detached */
  function mergeDoc(prevDoc, curDoc, formatName, detached) {
    var pm = blockMap(prevDoc);
    var used = {};
    var sections = arr(curDoc.sections).map(function (s) {
      var blocks = arr(s.blocks).map(function (b) {
        var hit = pm[b.id];
        if (hit && hit.block.manual) {
          used[b.id] = 1;
          var merged = clone(b);
          merged.text = hit.block.text;
          merged.manual = true;
          return merged;
        }
        return clone(b);
      });
      return { id: s.id, title: s.title, blocks: blocks };
    });
    Object.keys(pm).forEach(function (id) {
      if (used[id] || !pm[id].block.manual) return;
      detached.push({
        format: formatName, sectionId: pm[id].section.id, blockId: id,
        text: pm[id].block.text, reason: '对应来源已不在当前保留子图，人工修订暂不进入正式结论'
      });
    });
    return { title: curDoc.title, subtitle: curDoc.subtitle, sections: sections };
  }
  function stateOf(input, format, docs, extra) {
    return Object.assign({
      draftId: flat(input && input.draftId), graphKey: flat(input && input.graphKey),
      format: format, full: docs.full, brief: docs.brief, pending: false, detached: []
    }, extra || {});
  }

  /* ---------- reconcile ---------- */
  function reconcile(input, previous, choice) {
    var cur = build(input);
    var prev = previous && typeof previous === 'object' ? previous : null;
    var format = prev && prev.format === 'brief' ? 'brief' : 'full';
    var c = choice || 'auto';
    if (!prev) return stateOf(input, format, cur);
    var changed = flat(prev.graphKey) !== flat(input && input.graphKey);
    var manual = hasManual(prev.full) || hasManual(prev.brief);
    if (c === 'regenerate' || (c === 'auto' && !manual)) return stateOf(input, format, cur);
    if (c === 'auto') {
      /* 有修订：内容没变就直接沿用，变了保留旧文并置待选择 */
      return stateOf(input, format, { full: clone(prev.full), brief: clone(prev.brief) },
        { pending: !!changed, detached: clone(arr(prev.detached)) });
    }
    /* keep：保留仍适用的人工段，更新其他段，失效的进 detached */
    var detached = [];
    var full = mergeDoc(prev.full, cur.full, 'full', detached);
    var brief = mergeDoc(prev.brief, cur.brief, 'brief', detached);
    return stateOf(input, format, { full: full, brief: brief }, { pending: false, detached: detached });
  }

  /* ========================================================================
   * mount（C 使用）
   * ======================================================================*/
  function mount(host, snapshot, actions) {
    if (!host || !host.nodeType) throw new Error('CouncilDoc.mount：缺少宿主节点');
    var st = { snapshot: snapshot || null, destroyed: false, local: {}, dirty: {}, feedback: null, derived: null, lastKey: '', lastAt: 0, seq: 0 };
    var root = document.createElement('div');
    root.className = 'cd24-root';
    root.setAttribute('data-cd24-root', '1');
    host.appendChild(root);

    function alive() { return !st.destroyed && !!root; }
    function snap() { return st.snapshot || {}; }
    function input() { return snap().docInput || null; }
    function stateFor() {
      var s = snap();
      if (s.docState) return s.docState;
      var i = input(); if (!i) return null;
      if (!st.derived || flat(st.derived.graphKey) !== flat(i.graphKey)) {
        st.derived = stateOf(i, 'full', build(i));
      }
      return st.derived;
    }
    function setFeedback(tone, text) {
      st.feedback = text ? { tone: tone || 'info', text: text, at: Date.now() } : null;
      if (st.feedback && st.feedbackTimer) clearTimeout(st.feedbackTimer);
      if (st.feedback) st.feedbackTimer = setTimeout(function () { st.feedback = null; if (alive()) render(); }, 4200);
    }
    function jumpMode() {
      var s = snap();
      if (s.docJumpMode === 'net') return 'net';
      if (s.ui && s.ui.mode === 'net') return 'net';
      return st.jumpMode === 'net' ? 'net' : 'tree';
    }

    function blockText(format, block) {
      var key = format + '|' + block.id;
      return Object.prototype.hasOwnProperty.call(st.local, key) ? st.local[key] : block.text;
    }
    function isDirty(format, block) {
      var key = format + '|' + block.id;
      if (!Object.prototype.hasOwnProperty.call(st.local, key)) return false;
      return st.local[key] !== block.text;
    }
    function dirtyList(format, ds) {
      var doc = ds && ds[format]; if (!doc) return [];
      return allBlocks(doc).filter(function (x) { return isDirty(format, x.block); })
        .map(function (x) { return { blockId: x.block.id, text: st.local[format + '|' + x.block.id] }; });
    }

    /* ---------- 提交 ---------- */
    function send(payload) {
      if (!alive()) return Promise.resolve({ ok: false, message: '实例已销毁' });
      if (!actions || typeof actions.send !== 'function') { setFeedback('warn', '未连接宿主：仅本地展示，动作未提交。'); render(); return Promise.resolve({ ok: false }); }
      var p = payload || {};
      var key = [p.type, p.format, p.blockId, p.graphKey, p.choice, p.mode, p.nodeId, p.edgeId].map(function (x) { return String(x === undefined ? '' : x); }).join('|');
      var now = Date.now();
      if (key === st.lastKey && now - st.lastAt < 320) return Promise.resolve({ ok: false, message: '' });
      st.lastKey = key; st.lastAt = now;
      var r;
      try { r = actions.send(p); } catch (e) { r = Promise.reject(e); }
      return Promise.resolve(r).then(function (res) {
        if (!alive()) return res || { ok: false };
        if (res && res.snapshot) st.snapshot = res.snapshot;
        if (res && res.message) setFeedback(res.ok ? 'ok' : 'warn', res.message);
        else if (res && !res.ok) setFeedback('warn', '宿主未接受本次操作');
        render();
        return res;
      }, function (e) {
        if (!alive()) return { ok: false };
        setFeedback('bad', '未提交成功：' + ((e && e.message) || String(e)) + '（输入已保留）');
        render();
        return { ok: false, message: '未提交成功' };
      });
    }
    /* 提交当前版式下所有未提交的段落；返回 Promise<boolean> */
    function commit(format, ds) {
      var list = dirtyList(format, ds);
      if (!list.length) return Promise.resolve(true);
      var i = 0, okAll = true;
      function next() {
        if (i >= list.length || !alive()) return Promise.resolve(okAll);
        var it = list[i++];
        return send({ type: 'docEdit', revision: snap().revision, format: format, blockId: it.blockId, text: it.text, graphKey: flat((input() || {}).graphKey) })
          .then(function (res) {
            if (res && res.ok) delete st.local[format + '|' + it.blockId];
            else { okAll = false; setFeedback('warn', '有段落未写入：已保留你的原文，可重试。'); }
            return next();
          });
      }
      return next().then(function (ok) { if (alive()) render(); return ok; });
    }

    /* ---------- 渲染 ---------- */
    function render() {
      if (!alive()) return;
      var a = document.activeElement, focusId = null, selStart = null, selEnd = null;
      if (a && root.contains(a) && a.getAttribute) {
        focusId = a.getAttribute('data-cd24-block');
        try { if (focusId && a.selectionStart !== undefined) { selStart = a.selectionStart; selEnd = a.selectionEnd; } } catch (e) { }
      }
      var ds = stateFor();
      root.innerHTML = shellHtml(ds);
      if (st.feedback) {
        var t = document.createElement('div');
        t.className = 'cd24-toast show ' + st.feedback.tone;
        t.setAttribute('role', 'status');
        t.textContent = st.feedback.text;
        root.appendChild(t);
      }
      if (focusId) {
        var el = root.querySelector('[data-cd24-block="' + focusId.replace(/"/g, '\\"') + '"]');
        if (el) { try { el.focus({ preventScroll: true }); if (selStart !== null && el.setSelectionRange) el.setSelectionRange(selStart, selEnd); } catch (e) { } }
      }
    }
    function anchorsHtml(block, small) {
      var out = [];
      var ids = arr(block.nodeIds);
      var edges = arr(block.edgeIds);
      ids.forEach(function (id) {
        out.push('<span class="cd24-ref-pill" role="button" tabindex="0" data-cd24-jump="node" data-cd24-id="' + esc(id) + '" title="定位到图上的该节点">' + ICON.pin + '定位</span>');
      });
      edges.forEach(function (id) {
        out.push('<span class="cd24-ref-pill" role="button" tabindex="0" data-cd24-jump="edge" data-cd24-id="' + esc(id) + '" title="定位到该条边">' + ICON.link + '边</span>');
      });
      arr(block.refIds).forEach(function (id) {
        out.push('<span class="cd24-ref-pill" data-cd24-ref="' + esc(id) + '" title="挂载依据">' + esc(id) + '</span>');
      });
      return out.length ? '<span class="cd24-anchors">' + out.join('') + '</span>' : '';
    }
    function isHit(block, selected) {
      if (!selected) return false;
      return arr(block.nodeIds).indexOf(selected) >= 0 || arr(block.edgeIds).indexOf(selected) >= 0;
    }
    function shellHtml(ds) {
      var s = snap(), ui = s.ui || {}, selected = ui.selected || '';
      if (!ds) {
        return '<div class="cd24-shell"><div class="cd24-paper"><div class="cd24-paper-header"><h2>策略文案</h2>' +
          '<p>还没有可生成的文案：请先在推演工作区里起手一棵树。</p></div></div></div>';
      }
      var format = ds.format === 'brief' ? 'brief' : 'full';
      var doc = ds[format] || { title: '策略文案', sections: [] };
      var edited = ds.pending || hasManual(ds.full) || hasManual(ds.brief) || dirtyList(format, ds).length > 0;
      var badge = ds.pending ? '待选择：画布已更新' : (edited ? '含人工修订' : '已与当前画布同步');
      var badgeCls = ds.pending ? 'pending' : (edited ? 'edited' : '');
      var body = '';
      arr(doc.sections).forEach(function (sec) {
        var title = flat(sec.title);
        body += '<div class="cd24-section">' + (title ? '<div class="cd24-section-title">' + esc(title) + '</div>' : '') +
          arr(sec.blocks).map(function (b) { return blockHtml(b, format, ds, selected); }).join('') + '</div>';
      });
      var syncBar = ds.pending ? '<div class="cd24-sync-bar show"><span>画布有更新（修剪 / 共识生长 / 冲突已解），当前文案包含人工修订。是否按新画布重生成？</span>' +
        '<div class="cd24-toolbar-side"><button class="cd24-btn" type="button" data-cd24-act="keep">保留人工修订</button>' +
        '<button class="cd24-btn primary" type="button" data-cd24-act="regen">重新生成</button></div></div>' : '';
      return '<div class="cd24-shell">' +
        '<div class="cd24-toolbar">' +
          '<div class="cd24-toolbar-side">' +
            '<span class="cd24-version-switch" role="tablist">' +
              '<button class="cd24-dv-tab' + (format === 'full' ? ' active' : '') + '" type="button" data-cd24-act="fmt" data-cd24-format="full" role="tab" aria-selected="' + (format === 'full') + '">完整版</button>' +
              '<button class="cd24-dv-tab' + (format === 'brief' ? ' active' : '') + '" type="button" data-cd24-act="fmt" data-cd24-format="brief" role="tab" aria-selected="' + (format === 'brief') + '">精简版</button>' +
            '</span>' +
            '<span class="cd24-sync-badge ' + badgeCls + '">' + esc(badge) + '</span>' +
          '</div>' +
          '<div class="cd24-toolbar-side">' +
            '<button class="cd24-btn" type="button" data-cd24-act="regen">' + ICON.rotate + ' 按画布重新生成</button>' +
            '<button class="cd24-btn primary" type="button" data-cd24-act="copy">' + ICON.copy + ' 复制文案</button>' +
          '</div>' +
        '</div>' + syncBar +
        '<div class="cd24-paper">' +
          '<div class="cd24-paper-header"><h2>' + esc(doc.title) + '</h2><p>' + esc(doc.subtitle || '') + '</p></div>' +
          body +
          (arr(ds.detached).length ? '<div class="cd24-footer-meta">待核对的人工修订（来源已失效，不进入正式结论）：' +
            arr(ds.detached).map(function (d) { return esc(d.blockId) + '（' + esc(d.format === 'brief' ? '精简版' : '完整版') + '）'; }).join('、') + '</div>' : '') +
        '</div>' +
      '</div>';
    }
    function blockHtml(b, format, ds, selected) {
      var text = blockText(format, b);
      var editable = b.role === 'para' || b.role === 'brief' || b.role === 'meta' || b.role === 'pruned';
      var hit = isHit(b, selected) ? ' hit' : '';
      var ea = editable ? ' contenteditable="true" data-cd24-block="' + esc(b.id) + '" data-cd24-format="' + esc(format) + '"' : '';
      var anchors = anchorsHtml(b);
      if (b.role === 'kv') {
        return '<div class="cd24-kv-line"><span class="cd24-kv-tag' + (b.cls ? ' ' + b.cls : '') + '">' + esc(b.tag || '') + '</span>' +
          '<span class="cd24-para-text">' + esc(text) + '</span>' + anchors + '</div>';
      }
      if (b.role === 'path') {
        return '<div class="cd24-path-card' + (isHit(b, selected) ? ' active-anchor' : '') + '">' +
          '<div class="cd24-path-head"><div><div class="cd24-path-title">' + esc(text) + '</div>' +
          (flat(b.sub) ? '<div class="cd24-path-sub">' + esc(b.sub) + '</div>' : '') + '</div>' + anchors + '</div></div>';
      }
      if (b.role === 'pruned') {
        return '<div class="cd24-pruned-list"><span class="cd24-para-text"' + ea + '>' + esc(text) + '</span>' + anchors + '</div>';
      }
      if (b.role === 'meta') {
        return '<div class="cd24-footer-meta"><span class="cd24-para-text"' + ea + '>' + esc(text) + '</span>' + anchors + '</div>';
      }
      if (b.role === 'brief') {
        return '<div class="cd24-brief-item' + (isHit(b, selected) ? ' active-anchor' : '') + '">' +
          '<div class="cd24-brief-label"><span>' + esc(b.label || '') + '</span>' + anchors + '</div>' +
          '<div class="cd24-brief-content' + hit + '"' + ea + '>' + esc(text) + '</div></div>';
      }
      return '<div class="cd24-paragraph' + hit + '"><span class="cd24-para-text"' + ea + '>' + esc(text) + '</span>' + anchors + '</div>';
    }

    /* ---------- 事件 ---------- */
    function onInput(e) {
      if (!alive()) return;
      var t = e.target; if (!t || !t.getAttribute) return;
      var id = t.getAttribute('data-cd24-block'); if (!id) return;
      var format = t.getAttribute('data-cd24-format') === 'brief' ? 'brief' : 'full';
      st.local[format + '|' + id] = t.innerText;
      var badge = root.querySelector('.cd24-sync-badge');
      if (badge) { badge.textContent = '含人工修订'; badge.className = 'cd24-sync-badge edited'; }
    }
    function onBlur(e) {
      if (!alive()) return;
      var t = e.target; if (!t || !t.getAttribute) return;
      var id = t.getAttribute('data-cd24-block'); if (!id) return;
      var format = t.getAttribute('data-cd24-format') === 'brief' ? 'brief' : 'full';
      var ds = stateFor();
      if (ds && isDirty(format, (allBlocks(ds[format]).filter(function (x) { return x.block.id === id; })[0] || { block: {} }).block)) commit(format, ds);
    }
    function onClick(e) {
      if (!alive()) return;
      var el = e.target.closest ? e.target.closest('[data-cd24-act],[data-cd24-jump]') : null; if (!el) return;
      var jump = el.getAttribute('data-cd24-jump');
      if (jump) {
        var ds0 = stateFor();
        var fid = el.getAttribute('data-cd24-id');
        var cf = ds0 && ds0.format === 'brief' ? 'brief' : 'full';
        commit(cf, ds0).then(function () {
          var id = fid;
          var nodes = arr((input() || {}).nodes);
          var known = nodes.some(function (n) { return n.id === id; });
          if (!known) { setFeedback('warn', '该来源已不在当前保留子图里，无法定位（未创建新节点）。'); render(); return; }
          send({ type: 'docJump', revision: snap().revision, mode: jumpMode(), nodeId: id, edgeId: jump === 'edge' ? id : '' });
        });
        return;
      }
      var act = el.getAttribute('data-cd24-act');
      var ds = stateFor();
      var format = ds && ds.format === 'brief' ? 'brief' : 'full';
      if (act === 'fmt') {
        var next = el.getAttribute('data-cd24-format') === 'brief' ? 'brief' : 'full';
        commit(format, ds).then(function (ok) {
          if (!ok) return;
          send({ type: 'docFormat', revision: snap().revision, format: next, graphKey: flat((input() || {}).graphKey) });
        });
        return;
      }
      if (act === 'regen') { commit(format, ds).then(function () { send({ type: 'docSync', revision: snap().revision, choice: 'regenerate' }); }); return; }
      if (act === 'keep') { commit(format, ds).then(function () { send({ type: 'docSync', revision: snap().revision, choice: 'keep' }); }); return; }
      if (act === 'copy') { doCopy(format, ds); return; }
    }
    function doCopy(format, ds) {
      commit(format, ds).then(function (ok) {
        if (!ok) return;
        var paper = root.querySelector('.cd24-paper');
        var text = paper ? (paper.innerText || paper.textContent || '') : '';
        var nav = g.navigator;
        if (!nav || !nav.clipboard || typeof nav.clipboard.writeText !== 'function') {
          setFeedback('warn', '当前环境不支持写入剪贴板：请手动选中正文复制（文案未丢失）。');
          render();
          return;
        }
        Promise.resolve(nav.clipboard.writeText(text)).then(function () {
          setFeedback('ok', '已复制当前版正文（不含按钮与锚点）。');
          render();
        }, function (err) {
          setFeedback('bad', '复制失败：' + ((err && err.message) || '浏览器未授权剪贴板') + '。正文仍在页面上，可手动选中复制。');
          render();
        });
      });
    }
    function onKey(e) {
      if (!alive()) return;
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.getAttribute && e.target.getAttribute('data-cd24-jump')) {
        e.preventDefault();
        var el = e.target;
        var ds = stateFor();
        var id = el.getAttribute('data-cd24-id');
        var nodes = arr((input() || {}).nodes);
        if (!nodes.some(function (n) { return n.id === id; })) { setFeedback('warn', '该来源已不在当前保留子图里，无法定位。'); render(); return; }
        send({ type: 'docJump', revision: snap().revision, mode: jumpMode(), nodeId: id, edgeId: '' });
      }
    }
    root.addEventListener('input', onInput);
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
    root.addEventListener('focusout', onBlur);
    render();

    return {
      update: function (next) {
        if (st.destroyed) return this;
        st.snapshot = next || st.snapshot;
        render();
        return this;
      },
      /* 供 C 的 flushDoc() 转交 A：提交当前未写入的段落 */
      flush: function () {
        if (!alive()) return Promise.resolve(false);
        var ds = stateFor();
        var format = ds && ds.format === 'brief' ? 'brief' : 'full';
        return commit(format, ds);
      },
      setJumpMode: function (m) { st.jumpMode = m === 'net' ? 'net' : 'tree'; },
      destroy: function () {
        if (st.destroyed) return;
        st.destroyed = true;
        if (root) {
          root.removeEventListener('input', onInput);
          root.removeEventListener('click', onClick);
          root.removeEventListener('keydown', onKey);
          root.removeEventListener('focusout', onBlur);
          if (root.parentNode) root.parentNode.removeChild(root);
        }
        st.snapshot = null; st.local = {}; st.dirty = {};
        root = null;
      }
    };
  }

  g.CouncilDoc = { build: build, reconcile: reconcile, mount: mount, version: '24B.1' };
  if (typeof module === 'object' && module.exports) module.exports = g.CouncilDoc;
})(typeof window !== 'undefined' ? window : globalThis);
