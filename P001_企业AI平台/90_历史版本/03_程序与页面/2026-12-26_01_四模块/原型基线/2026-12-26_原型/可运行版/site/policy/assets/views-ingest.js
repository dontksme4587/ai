/* ============================================================================
 * v0.20 模块01：数据接入与治理（两个页面）
 *   1) 数据源管理：新增 / 修改 / 删除 / 启用停用 / 解析源数据对象（批量）
 *   2) 源数据对象与字段映射：解析结果清单 + 字段语义的人工检查与修正
 *   已按要求删除「多源数据整合」与「标准数据集」两个页签（不留空壳）。
 *   字段映射 = 字段语义识别与修正，不映射到任何标准数据集。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var U = global.U, DS = global.DS, R = DS.reg;
  var DEMO = U.tag('演示数据 · 未连接真实 SAP', 'demo');
  if (!R) { if (global.console) global.console.error('[views-ingest v0.20] 需要 data-objects.js'); return; }
  var SEL = {};                       /* 数据源勾选 */
  var FLT = { src: '', type: '', state: '' };
  var W = { type: '', id: '', cfg: null };
  var TABS = [{ id: 'sources', label: '数据源管理' }, { id: 'objects', label: '源数据对象与字段映射' }];
  function tabs(tab, list) {
    return '<div class="tabs">' + list.map(function (t) {
      return '<span class="tab ' + (t.id === tab ? 'active' : '') + '" data-tab="' + t.id + '">' + U.esc(t.label) + '</span>';
    }).join('') + '</div>';
  }
  function stateTag(s) {
    var cls = s === '成功' ? 'ok' : (s === '失败' ? 'bad' : (s === '未解析' ? '' : 'warn'));
    return U.tag(s, cls);
  }
  function selCount() { return Object.keys(SEL).filter(function (k) { return SEL[k]; }).length; }
  /* ============================ 一、数据源管理 ============================ */
  function sourcesPane() {
    var srcs = R.sources(), objs = R.objects();
    var toolbar = '<div class="actions" style="margin-bottom:10px">' +
      '<span class="btn primary sm" id="s-new">新增数据源</span>' +
      '<span class="btn primary sm" id="s-parse">解析源数据对象' + (selCount() ? '（已选 ' + selCount() + '）' : '') + '</span>' +
      '<span class="btn ghost sm" id="s-enable">批量启用</span>' +
      '<span class="btn ghost sm" id="s-disable">批量停用</span>' +
      '<span class="ev-note">解析前检查：启用状态 + 配置完整</span></div>';
    var rows = srcs.map(function (s) {
      var n = objs.filter(function (o) { return o.src === s.id; }).length;
      return ['<input type="checkbox" data-sel="' + s.id + '"' + (SEL[s.id] ? ' checked' : '') + '>',
        s.name + (s.mock ? ' <span class="tag warn">模拟适配器</span>' : ''),
        s.type, s.system || '—', s.desc || '—', n, s.enabled ? U.tag('启用', 'ok') : U.tag('停用', ''),
        s.lastParseAt || '—', stateTag(s.parseState),
        '<span class="btn sm ghost" data-s-op="edit|' + s.id + '">修改</span>' +
        '<span class="btn sm ghost" data-s-op="toggle|' + s.id + '">' + (s.enabled ? '停用' : '启用') + '</span>' +
        '<span class="btn sm ghost" data-s-op="del|' + s.id + '">删除</span>'];
    });
    var tbl = U.table({ head: ['选', '数据源名称', '类型', '所属系统', '来源描述', '对象数', '状态', '最近解析', '解析结果', '操作'],
      rows: rows, raw: true, rowAttr: function (r, i) { return 'data-srow="' + srcs[i].id + '"'; },
      note: '新增数据源默认停用；停用状态不允许执行新的解析或数据接入任务，已有解析结果与历史记录保留；删除前会检查关联对象与解析历史' });
    return toolbar + tbl;
  }
  function sourceDrawer(id) {
    var s = R.source(id); if (!s) return;
    var objs = R.objects().filter(function (o) { return o.src === id; });
    var logs = R.parseLog().filter(function (l) { return l.src === id; });
    var cfg = Object.keys(s.config || {}).map(function (k) { return '<div>' + U.esc(k) + '：' + U.esc(String(s.config[k])) + '</div>'; }).join('');
    U.drawer({ title: U.esc('数据源 · ' + s.name), tag: stateTag(s.parseState) + ' ' + (s.enabled ? U.tag('启用', 'ok') : U.tag('停用', '')),
      body: U.table({ head: ['项', '内容'], cls: 'compact', rows: [['数据源编码', s.id], ['类型', s.type], ['所属系统', s.system || '—'],
          ['来源描述', s.desc || '—'], ['状态', s.enabled ? '启用' : '停用'], ['最近解析', s.lastParseAt || '—'], ['解析结果', s.parseState],
          ['解析说明', s.parseNote || '—'], ['连接测试', (s.connTestAt ? (s.connTestAt + ' · ' + s.connDetail) : '尚未测试')],
          ['是否模拟适配器', s.mock ? '是（MOCK，非真实连接）' : '否（前端真实解析）']] }) +

        U.block({ title: '公共接入边界（对象继承，配一次即可）', note: '与对象无关的公共条件放在数据源上，所有对象自动继承；对象级可覆盖',
          body: (function () {
            var sb = DS.sem ? DS.sem.srcBound(s.id) : { orgs: { plant: [], company: [] }, excludeVoided: false };
            return '<div class="od-filt"><span class="od-lb">限定工厂</span>'
              + '<input id="sb-plant" value="' + U.esc((sb.orgs.plant || []).join(',')) + '" placeholder="多个用逗号分隔" style="width:200px">'
              + '<span class="od-lb">限定公司 / 账套</span>'
              + '<input id="sb-company" value="' + U.esc((sb.orgs.company || []).join(',')) + '" placeholder="多个用逗号分隔" style="width:200px"></div>'
              + '<div class="od-filt"><label><input type="checkbox" id="sb-void"' + (sb.excludeVoided ? ' checked' : '')
              + '> 排除已作废（按状态字段判定；找不到状态字段的对象会如实跳过并说明）</label></div>'
              + '<div class="actions"><span class="btn primary sm" id="sb-save">保存公共边界</span>'
              + '<span class="ev-note">继承条件会显示在对象详情的接入边界里（标注「继承自数据源」）；对象级保存的边界可覆盖继承值</span></div>';
          })() }) +
        U.block({ title: '连接配置', body: '<div class="tip">' + cfg + '</div>' }) +
        U.block({ title: '关联源数据对象（' + objs.length + '）', body: objs.length ? U.table({ head: ['对象', '来源位置', '字段数', '解析状态'],
          rows: objs.map(function (o) { return [o.id + ' ' + o.name, o.location, R.fields(o.id).length, o.parseState]; }), cls: 'compact' })
          : '<div class="tip">该数据源尚未解析出对象。点上方「解析源数据对象」执行解析。</div>' }) +
        U.block({ title: '解析历史（' + logs.length + '）', body: logs.length ? U.table({ head: ['记录', '时间', '结果', '对象数', '说明'],
          rows: logs.map(function (l) { return [l.id, l.at, l.status, l.objects, l.note || '—']; }), cls: 'compact' })
          : '<div class="tip">尚无解析历史。</div>' }),
      note: '连接配置中的凭据由平台密钥库托管，原型不存储任何真实凭据' });
  }
  /* ---- 新增 / 修改数据源（类型选择 → 动态配置） ---- */
  function typeModal() {
    var cards = R.SRC_TYPES.map(function (t) {
      return '<div class="imp-drop" style="margin-bottom:8px;cursor:pointer" data-pick-type="' + U.esc(t.key) + '">' +
        '<b>' + U.esc(t.key) + '</b><div class="muted">' + U.esc(t.desc) + '</div></div>';
    }).join('');
    U.modal({ title: '新增数据源 · 选择类型', width: 'min(720px, 94vw)', body: cards + '<div class="tbl-cap">当前版本仅这三类入口，不再增加含义重复的类型</div>' });
  }
  function cfgModal(type, id) {
    W.type = type; W.id = id || ''; W.files = W.files || [];
    var s = id ? R.source(id) : null;
    var cfg = s ? JSON.parse(JSON.stringify(s.config)) : R.draft(type).config;
    W.cfg = cfg; W.files = s && s.files ? JSON.parse(JSON.stringify(s.files)) : [];
    function inp(k, label, ph, val) {
      return '<div class="field"><label>' + U.esc(label) + '</label><input class="ipt" data-cfg="' + k + '" value="' + U.esc(val === undefined ? '' : val) + '" placeholder="' + U.esc(ph || '') + '"></div>';
    }
    var name = s ? s.name : '';
    var desc = s ? s.desc : '';
    var body = '<div class="field"><label>数据源名称 *</label><input class="ipt" data-cfg="__name" value="' + U.esc(name) + '"></div>';
    if (type === '本地文件') {
      body += '<div class="field"><label>文件夹位置 *</label><div style="display:flex;gap:8px;align-items:center">' +
        '<input class="ipt" data-cfg="folder" value="' + U.esc(cfg.folder || '') + '" style="flex:1">' +
        '<span class="btn ghost sm" id="pick-folder">选择本机文件夹</span></div>' +
        '<div class="muted">浏览器支持 File System Access 时可授权读取；不支持或为 file:// 打开时需手工填写文件夹路径。' +
        '若浏览器不支持持久化文件夹授权，需重新选择文件夹，平台不会伪造本机访问能力。</div>' +
        '<div class="actions" style="margin-top:6px"><span class="btn ghost sm" id="pick-files">或选择文件（xlsx / csv / json / md）</span>' +
        '<input type="file" id="pick-files-input" multiple accept=".xls,.xlsx,.csv,.json,.md" style="display:none"></div>' +
        '<div class="muted">支持格式：' + R.LOCAL_EXT.join(' / ') + '；文件夹是数据源的来源范围，具体文件是来源中的文件实例。</div>' +
        '<div id="cfg-files">' + (s && s.files && s.files.length ? '<div class="tbl-cap">已选文件：' + U.esc(s.files.map(function (x) { return x.name; }).join('；')) + '</div>' : '') + '</div></div>';
    } else if (type === '外围系统') {
      body += '<div class="field"><label>系统类型 *</label><select class="ipt" data-cfg="__system">' +
        ['SAP', '其他系统'].map(function (x) { return '<option' + ((s ? s.system : 'SAP') === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></div>' +
        inp('host', '系统地址 / 主机地址 *', '如 sap-demo.内网', cfg.host) + inp('client', '客户端 / Client（SAP）*', '如 800', cfg.client) +
        inp('sysnr', '系统编号（SAP）', '如 00', cfg.sysnr) + inp('user', '用户名', '', s ? '' : '') +
        inp('password', '密码', '（演示不保存真实凭据）', '') + inp('conn', '连接方式 / 接口适配方式 *', '如 RFC / OData', cfg.conn);
      var mods = R.SAP_MODULES.map(function (m) {
        var on = (cfg.modules || []).indexOf(m.code) >= 0;
        return '<label style="margin-right:12px"><input type="checkbox" data-mod="' + m.code + '"' + (on ? ' checked' : '') + '> ' + m.code + ' ' + m.name + '</label>';
      }).join('');
      body += '<div class="field"><label>业务模块（SAP 多选，用于限定对象发现范围）*</label><div>' + mods + '</div>' +
        '<div class="muted">模块选择用于限定后续数据对象发现范围，不代表只扫描某个模块的全部底层表；SAP 不允许无差别扫描全部底层表。</div></div>';
    } else {
      body += inp('base', 'API 基础地址 *', 'https://api.example.com/v1', cfg.base) +
        '<div class="field"><label>认证方式 *</label><select class="ipt" data-cfg="__auth">' +
        ['无认证', 'API Key', 'Bearer Token', 'Basic Auth'].map(function (x) { return '<option' + ((cfg.auth || 'API Key') === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></div>' +
        '<div id="auth-fields"></div>' + inp('method', '默认请求方式', 'GET', cfg.method) + inp('headers', '必要请求头', 'Accept: application/json', cfg.headers) +
        '<div class="muted">API 具体接口路径可在后续解析与接口配置中维护，不要求新增时就逐个填写。</div>';
    }
    body += '<div class="field"><label>来源描述</label><input class="ipt" data-cfg="__desc" value="' + U.esc(desc) + '" placeholder="用于备注该来源的业务用途"></div>';
    body += '<div class="actions" style="margin-top:12px"><span class="btn ghost sm" id="cfg-test">测试连接</span>' +
      '<span class="btn primary sm" id="cfg-save">' + (id ? '保存修改' : '保存（默认停用）') + '</span>' +
      '<span class="ev-note" id="cfg-msg"></span></div>';
    U.modal({ title: (id ? '修改数据源 · ' : '新增数据源 · ') + type, width: 'min(760px, 94vw)',
      body: body + '<div class="tbl-cap">' + (id ? '修改连接配置后，原有解析结果不会丢失，但可能需要重新解析' : '保存后生成新数据源记录（默认停用），不自动解析、不自动同步数据') + '</div>' });
    authFields();
  }
  function authFields() {
    var host = U.$('#auth-fields'); if (!host) return;
    var auth = (U.$('[data-cfg="__auth"]') || {}).value || 'API Key';
    var h = '';
    if (auth === 'API Key') h = '<div class="field"><label>API Key *</label><input class="ipt" data-cfg="key"></div>';
    else if (auth === 'Bearer Token') h = '<div class="field"><label>Bearer Token *</label><input class="ipt" data-cfg="token"></div>';
    else if (auth === 'Basic Auth') h = '<div class="field"><label>用户名 *</label><input class="ipt" data-cfg="user"></div><div class="field"><label>密码 *</label><input class="ipt" type="password" data-cfg="pass"></div>';
    else h = '<div class="muted">当前认证方式无需额外配置。</div>';
    host.innerHTML = h;
  }
  function loadEntries(entries) {
    var usable = entries.filter(function (e) { return /\.(xlsx|xls|csv|json|md|markdown)$/i.test(e.name); });
    var skipped = entries.filter(function (e) { return usable.indexOf(e) < 0; });
    W.files = [];
    if (!usable.length) { U.toast('所选文件夹内未发现可识别文件（支持 ' + R.LOCAL_EXT.join(' / ') + '）'); return; }
    usable.reduce(function (prev, e) {
      return prev.then(function () {
        return e.getFile().then(function (file) {
          var ext = (file.name.split('.').pop() || '').toLowerCase();
          var read = (ext === 'json' || ext === 'md' || ext === 'markdown') ? file.text() : file.arrayBuffer();
          return read.then(function (c) { return R.parseLocalFile(file.name, c); });
        }).then(function (r) { W.files.push(r); })
          .catch(function (err) { W.files.push({ name: e.name, error: String((err && err.message) || err) }); });
      });
    }, Promise.resolve()).then(function () {
      var ok = W.files.filter(function (x) { return !x.error; }), bad = W.files.filter(function (x) { return x.error; });
      var box = U.$('#cfg-files');
      if (box) box.innerHTML = '<div class="tbl-cap">文件夹内文件：共 ' + entries.length + ' 个，可识别 ' + usable.length + ' 个'
        + (skipped.length ? ('，忽略 ' + skipped.length + ' 个不支持的文件') : '') + (bad.length ? ('；' + bad.length + ' 个解析失败：' + U.esc(bad.map(function (x) { return x.name + '（' + x.error + '）'; }).join('；'))) : '') + '</div>';
      U.toast('已解析 ' + ok.length + ' 个文件' + (bad.length ? ('，' + bad.length + ' 个失败') : ''));
    });
  }
  function collectCfg() {
    var body = U.$('#modalBody'); if (!body) return null;
    var cfg = {}, name = '', desc = '', system = '', mods = [];
    U.$$('[data-cfg]', body).forEach(function (el) {
      var k = el.dataset.cfg, v = el.value;
      if (k === '__name') name = v; else if (k === '__desc') desc = v;
      else if (k === '__system') system = v; else if (k === '__auth') cfg.auth = v;
      else cfg[k] = v;
    });
    U.$$('[data-mod]', body).forEach(function (el) { if (el.checked) mods.push(el.dataset.mod); });
    if (W.type === '外围系统') cfg.modules = mods;
    return { name: name, desc: desc, system: system || (W.type === '本地文件' ? '本地文件系统' : 'REST API'), config: cfg, type: W.type, files: W.files || [] };
  }
  function saveCfg() {
    var c = collectCfg(); if (!c) return;
    var res = W.id ? R.update(W.id, c) : R.add(c);
    if (res.err) { var m = U.$('#cfg-msg'); if (m) m.textContent = '保存失败：' + res.err; U.toast('保存失败：' + res.err); return; }
    U.closeModal();
    U.toast(W.id ? ('已保存修改' + (res.needReparse ? '（关联对象 ' + res.objects + ' 个，建议重新解析）' : '')) : ('已新增数据源 ' + res.ok + '（默认停用，请启用后解析）'));
    U.paintView();
  }
  /* ---- 解析源数据对象 ---- */
  function parseSelected() {
    var ids = Object.keys(SEL).filter(function (k) { return SEL[k]; });
    if (!ids.length) { U.toast('请先勾选需要解析的数据源'); return; }
    var pre = ids.map(function (id) { var s = R.source(id); return { id: id, name: s.name, pre: R.preCheck(id), re: R.reparseNote(id) }; });
    var nope = pre.filter(function (x) { return !x.pre.ok; });
    var body = U.table({ head: ['数据源', '解析前检查', '说明'], rows: pre.map(function (x) {
      return [x.id + ' ' + x.name, x.pre.ok ? U.tag('可解析', 'ok') : U.tag('不可解析', 'bad'), x.pre.ok ? x.re.note : x.pre.reason]; }), raw: true });
    body += '<div class="actions" style="margin-top:10px">' +
      (nope.length === pre.length ? '<span class="ev-note">所选数据源均不满足解析条件，请先处理</span>'
        : '<span class="btn primary sm" id="parse-go">开始解析（' + (pre.length - nope.length) + ' 个数据源）</span>') + '</div>';
    U.modal({ title: '解析源数据对象 · 解析前检查', width: 'min(800px, 94vw)',
      body: body + '<div class="tbl-cap">解析只负责发现对象、字段与结构，不等于同步业务数据</div>' });
  }
  function runParse() {
    var ids = Object.keys(SEL).filter(function (k) { return SEL[k] && R.preCheck(k).ok; });
    var rt = DS.task.runParse({ srcIds: ids, trigger: '手动', triggerFrom: '用户在模块01 手动发起' });
    rt.done.then(function (tk) {
    var res = tk.output.detail || [];
    var body = U.table({ head: ['数据源', '解析结果', '对象数', '字段数', '说明'], raw: true,
      rows: res.map(function (x) { return [x.src + ' ' + x.name, stateTag(x.status), x.objects, x.fields || 0, x.note || '—']; }),
      note: '解析结果区分：成功 / 部分成功 / 失败 / 无可识别对象；不把一个文件、一个 Sheet、一张表机械认定为一个业务数据对象' });
    res.forEach(function (x) {
      if (x.detail && x.detail.length) {
        body += U.block({ title: '解析详情 · ' + x.name, body: U.table({ head: ['对象', '结果', '来源位置 / 说明'],
          rows: x.detail.map(function (d) { return [d.name, d.ok ? U.tag('成功', 'ok') : U.tag('未完成', 'bad'), d.note]; }), raw: true, cls: 'compact' }) });
      }
      if (x.changed && x.changed.length) {
        body += U.block({ title: '字段变化提示 · ' + x.name, body: U.table({ head: ['对象', '代码', '变化'],
          rows: x.changed.reduce(function (t, c) { return t.concat(c.diff.map(function (d) { return [c.name, d.code, d.kind]; })); }, []), cls: 'compact',
          note: '已有对象按「数据源 + 对象标识」更新，不重复创建；人工修正结果保留' }) });
      }
      if (x.mock) body += '<div class="tbl-cap">' + U.esc((x.name || x.src) + '：由模拟适配器返回（MOCK），非真实连接或真实扫描') + '</div>';
    });
    body += '<div class="tbl-cap">已登记为统一任务 ' + U.esc(tk.id) + '（' + U.esc(tk.status) + '），红绿灯卡可展开看闭环步骤；「数据引擎 → 任务中心」可重试</div>';
    U.modal({ title: '解析结果', width: 'min(880px, 94vw)', body: body + '<div class="tbl-cap">解析完成后源数据对象已自动生成，可到「源数据对象与字段映射」查看与修正</div>' });
    Object.keys(SEL).forEach(function (k) { delete SEL[k]; });
    U.paintView();
    });
  }
  /* ============================ 二、源数据对象与字段映射 ============================ */
  function objectsPane() {
    var all = R.objects();
    if (!all.length) {
      return '<div class="tip" style="padding:22px;text-align:center"><b>尚未解析出任何源数据对象</b>' +
        '<div style="margin-top:8px">请先到「数据源管理」新增并启用数据源，再执行「解析源数据对象」；解析成功后此处会列出发现的对象与字段。</div></div>';
    }
    var srcs = R.sources();
    var list = all.filter(function (o) {
      var s = srcs.filter(function (x) { return x.id === o.src; })[0] || {};
      return (!FLT.src || o.src === FLT.src) && (!FLT.type || s.type === FLT.type) && (!FLT.state || o.parseState === FLT.state);
    });
    function opt(arr, v, all2) { return ['<option value="">' + all2 + '</option>'].concat(arr.map(function (x) {
      return '<option value="' + U.esc(x.v) + '"' + (x.v === v ? ' selected' : '') + '>' + U.esc(x.t) + '</option>'; })).join(''); }
    var filters = '<div class="filters" style="flex-wrap:wrap">' +
      '<select id="o-src">' + opt(srcs.map(function (s) { return { v: s.id, t: s.id + ' ' + s.name }; }), FLT.src, '全部数据源') + '</select>' +
      '<select id="o-type">' + opt(R.SRC_TYPES.map(function (t) { return { v: t.key, t: t.key }; }), FLT.type, '全部来源类型') + '</select>' +
      '<select id="o-state">' + opt(['成功', '部分成功', '失败', '无法访问', '未解析'].map(function (t) { return { v: t, t: t }; }), FLT.state, '全部解析状态') + '</select>' +
      '<span class="ev-note">共 ' + all.length + ' 个对象，当前筛选 ' + list.length + ' 个｜不同来源的同名对象分别保留，不在数据接入阶段合并</span></div>';
    var rows = list.map(function (o) {
      var s = srcs.filter(function (x) { return x.id === o.src; })[0] || {};
      var m = R.manualCount(o.id);
      return [o.name, o.src + ' ' + (s.name || ''), s.type || '—', o.sysName || '—', o.location,
        R.fields(o.id).length, stateTag(o.parseState), o.lastParseAt || '—', o.kind,
        m ? U.tag('人工修正 ' + m, 'warn') : U.tag('自动解析', ''), o.mock ? U.tag('MOCK', 'demo') : U.tag('真实解析', 'ok')];
    });
    return filters + U.table({ head: ['数据对象名称', '所属数据源', '来源类型', '来源系统', '对象来源位置', '字段数', '解析状态', '最近解析', '对象类型', '字段维护', '解析方式'],
      rows: rows, raw: true, rowAttr: function (r, i) { return 'data-orow="' + list[i].id + '"'; },
      note: '不同来源的相同数据对象原样保留，不合并、不做名称去重｜点击对象行进入详情：系统已完成对象级语义摘要与字段自动识别；你只需处理低置信度字段与业务上要明确的选择（接入边界在此确认）' });
  }
  function fieldDrawer(id) {
    var o = R.object(id); if (!o) return;
    var fs = R.fields(id), auto = R.autoFields(id);
    var autoMap = {}; auto.forEach(function (f) { autoMap[f.code] = f; });
    var rows = fs.map(function (f) {
      var a = autoMap[f.code] || {};
      function sel(cur) {
        return '<select data-fk="type" style="width:88px">' + ['字符', '数值', '日期', '枚举', '布尔'].map(function (t) {
          return '<option' + (t === cur ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select>';
      }
      return {
        code: f.code, html: ['<b>' + U.esc(f.code) + '</b>',
          '<input data-fk="name" value="' + U.esc(f.name) + '" style="width:120px">',
          '<input data-fk="desc" value="' + U.esc(f.desc || '') + '" style="width:180px">',
          sel(f.type),
          '<input type="checkbox" data-fk="pk"' + (f.pk ? ' checked' : '') + '>',
          '<input type="checkbox" data-fk="req"' + (f.req ? ' checked' : '') + '>',
          '<input data-fk="semantic" value="' + U.esc(f.semantic || '') + '" style="width:120px">',
          '<input data-fk="semanticName" value="' + U.esc(f.semanticName || '') + '" style="width:130px">',
          U.esc(f.origin || '—'),
          (f.manual ? U.tag('人工修正', 'warn') : U.tag('自动解析', 'ok'))]
      };
    });
    var body = U.table({ head: ['来源字段名', '标准字段名', '字段描述', '数据类型', '主键', '必填', '业务含义', '建议标准化名', '解析依据 / 来源位置', '状态'],
      rows: rows.map(function (r) { return r.html; }), raw: true, cls: 'compact',
      note: '字段映射 = 字段语义识别与修正的结果（维护业务含义与标准化名），不映射到任何标准数据集；自动解析结果始终保留' });
    if (o.parseState === '无法访问') {
      body = '<div class="tip">该对象解析未完成（无法访问），无字段可维护：' + U.esc(o.parseNote || '') + '</div>';
    }
    body += '<div class="actions" style="margin-top:10px">' +
      (o.parseState === '无法访问' ? '' : '<span class="btn primary sm" id="f-save">保存字段修改</span><span class="btn ghost sm" id="f-restore">恢复自动解析结果</span>') +
      '<span class="ev-note">' + (R.manualCount(id) ? ('当前 ' + R.manualCount(id) + ' 个字段为人工修正') : '当前全部为自动解析结果') + '</span></div>';
    body += U.block({ title: '对象解析说明', body: '<div class="tip" style="line-height:1.9">' +
      '来源数据源：' + U.esc((R.source(o.src) || {}).name || o.src) + '<br>' +
      '来源位置：' + U.esc(o.location) + '<br>' +
      '对象类型：' + U.esc(o.kind) + '｜解析状态：' + U.esc(o.parseState) + '｜最近解析：' + U.esc(o.lastParseAt || '—') + '<br>' +
      '解析方式：' + (o.mock ? '模拟适配器（MOCK，非真实连接）' : '前端真实解析') + '<br>' +
      U.esc(o.parseNote || '') + '</div>' });
    U.drawer({ title: U.esc('源数据对象 · ' + o.name), tag: stateTag(o.parseState) + ' ' + U.tag(o.kind, 'b'), body: body });
  }
  function saveFieldsPane() {
    var body = U.$('#drawerBody'); if (!body) return;
    var objId = body.dataset.obj || W.objId;
    var edits = [];
    U.$$('tbody tr', body).forEach(function (tr) {
      var code = tr.querySelector('b') ? tr.querySelector('b').textContent : '';
      if (!code) return;
      function g(k, isCk) { var el = tr.querySelector('[data-fk="' + k + '"]'); if (!el) return ''; return isCk ? el.checked : el.value; }
      edits.push({ code: code, name: g('name'), desc: g('desc'), type: g('type'), pk: g('pk', 1), req: g('req', 1),
        semantic: g('semantic'), semanticName: g('semanticName') });
    });
    var r = R.saveFields(objId, edits);
    U.toast(r.err ? r.err : ('已保存 ' + r.ok + ' 个字段的人工修正（原始解析结果保留）'));
    U.closeDrawer();
    U.paintView();
  }
  /* ============================ 注册视图 ============================ */
  /* 类型卡片为全局弹窗内容，用 document 级委托 */
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-pick-type]') : null;
    if (!el) return;
    var mb = U.$('#modalBody'); if (!mb || !mb.contains(el)) return;
    U.closeModal(); cfgModal(el.dataset.pickType, '');
  });
  U.register('datahub', {
    title: '数据接入', crumb: 'AI采购与供应链策略平台 · 业务建模 · 数据接入（模块01）',
    tabs: TABS,
    render: function (p, tab) {
      tab = tab || 'sources';
      var st = DS.stats();
      var body = tab === 'sources' ? sourcesPane() : objectsPane();
      return U.pageHead({ title: '数据接入', brief: '维护数据源连接配置 → 执行解析发现<b>源数据对象</b>及其字段 → 人工检查与修正字段语义。',
        tags: [U.tag('业务建模', 'b'), U.tag('模块01', 'b'), DEMO],
        longNote: '职责边界：<b>数据接入</b>发现来源与来源数据对象；<b>字段解析</b>识别对象包含哪些字段；<b>字段映射</b>修正与维护字段的业务含义；<b>业务建模</b>再按语义与边界定义业务对象、属性与关系。<br><br>' +
          '<b>本版明确移除</b>：多源数据整合、标准数据集。不同系统中同名的数据对象先分别保留，不在数据接入阶段自动合并，到业务建模时再按语义与边界融合或区分。<br><br>' +
          '<b>解析 ≠ 同步</b>：解析只发现对象、字段与结构，不搬运业务数据。<br>' +
          '<b>演示边界</b>：本地文件为前端真实解析；外围系统（SAP）与 API 为模拟适配器，结果明确标注 MOCK，不伪装成真实连接或真实扫描。' }) +
        U.statBar([{ label: '数据源', value: st.sources, sub: '启用 ' + st.sourcesOn },
          { label: '源数据对象', value: st.sourceObjects, sub: '结构化 ' + st.sourceObjectsSel },
          { label: '字段总数', value: st.fields, sub: '人工修正 ' + st.manualFields },
          { label: '解析未完成', value: (st.parseFail + st.parseNone), tone: st.parseFail ? 'bad' : '', sub: '失败 ' + st.parseFail + ' · 未解析 ' + st.parseNone }]) +
        tabs(tab, TABS) + '<div style="margin-top:14px">' + body + '</div>' +
        U.noteList([
          '数据源是来源端的连接配置，不是某一张表；数据对象通过对数据源执行解析发现，不要求人工逐个创建。',
          '新增数据源默认停用；停用状态不允许执行新的解析；启用与停用可随时切换。',
          '删除数据源前检查关联对象与解析历史，存在关联时列出影响并要求确认，不允许静默删除。',
          '重复解析按「数据源 + 对象标识」更新，不重复创建；不同来源的同名对象不合并；人工修正结果保留并提示字段变化。',
          '字段映射是字段语义识别与修正（业务含义 / 建议标准化名），不是映射到标准数据集。'
        ], { id: 'nt-datahub20', brief: '口径与说明：数据源 / 启停与删除 / 重复解析与同名对象 / 字段映射定义' });
    },
    after: function (host, p, tab) {
      tab = tab || 'sources';
      U.$$('.tab', host).forEach(function (t) { t.onclick = function () { U.go('datahub', { tab: t.dataset.tab }); }; });
      var nw = U.$('#s-new', host); if (nw) nw.onclick = typeModal;
      var ps = U.$('#s-parse', host); if (ps) ps.onclick = parseSelected;
      ['s-enable', 's-disable'].forEach(function (id) {
        var b = U.$('#' + id, host);
        if (b) b.onclick = function () {
          var ids = Object.keys(SEL).filter(function (k) { return SEL[k]; });
          if (!ids.length) { U.toast('请先勾选数据源'); return; }
          ids.forEach(function (x) { R.toggle(x, id === 's-enable'); });
          U.toast('已' + (id === 's-enable' ? '启用' : '停用') + ' ' + ids.length + ' 个数据源');
          U.paintView();
        };
      });
      U.$$('[data-sel]', host).forEach(function (ck) {
        ck.onchange = function () { SEL[ck.dataset.sel] = ck.checked; U.paintView(); };
      });
      U.$$('[data-srow]', host).forEach(function (tr) {
        tr.onclick = function (e) { if (e.target && (e.target.tagName === 'INPUT' || e.target.closest('[data-s-op]'))) return; sourceDrawer(tr.dataset.srow); };
      });
      U.$$('[data-s-op]', host).forEach(function (b) {
        b.onclick = function (e) {
          e.stopPropagation();
          var p2 = b.dataset.sOp.split('|'), op = p2[0], id = p2[1];
          if (op === 'edit') { U.closeDrawer(); cfgModal(R.source(id).type, id); return; }
          if (op === 'toggle') { var r = R.toggle(id, !R.source(id).enabled); U.toast(r.err || ('已' + (R.source(id).enabled ? '启用' : '停用') + ' ' + id)); U.closeDrawer(); U.paintView(); return; }
          if (op === 'del') {
            var res = R.remove(id);
            if (res.err) {
              U.modal({ title: '删除数据源 · 需要确认', width: 'min(760px, 94vw)',
                body: '<div class="tip">' + U.esc(res.err) + '<br>历史解析记录按规则保留，不做物理删除。</div>' + U.table({ head: ['受影响内容'], rows: (res.impacts || []).map(function (x) { return [x]; }) }) +
                  '<div class="actions"><span class="btn ghost sm" id="del-cancel">取消</span><span class="btn primary sm" id="del-force">确认删除（含上述影响）</span></div>',
                });
              var f = U.$('#del-force'); if (f) f.onclick = function () { var r2 = R.removeForce(id); U.closeModal(); U.toast('已删除 ' + id + '（同时移除关联对象 ' + r2.removedObjects + ' 个，历史记录保留）'); U.paintView(); };
              var c = U.$('#del-cancel'); if (c) c.onclick = U.closeModal;
              return;
            }
            U.toast('已删除数据源 ' + id); U.paintView();
          }
        };
      });
      var go = U.$('#parse-go'); if (go) go.onclick = runParse;
      var pf = U.$('#pick-folder', host);
      if (pf) pf.onclick = function () {
        if (window.showDirectoryPicker) {
          window.showDirectoryPicker().then(function (h) {
            var el = U.$('[data-cfg="folder"]'); if (el) el.value = h.name + '（已授权访问）';
            W.files = [];
            U.toast('已选择文件夹：' + h.name + '，正在扫描…');
            var entries = [], it = h.values ? h.values() : null;
            if (!it) { U.toast('该浏览器不支持枚举文件夹内容'); return; }
            (function step() {
              it.next().then(function (r) {
                if (r.done) { loadEntries(entries); return; }
                if (r.value && r.value.kind === 'file') entries.push(r.value);
                step();
              }).catch(function (e) { U.toast('读取文件夹失败：' + ((e && e.name) || e)); });
            })();
          }).catch(function (e) { U.toast('未获得文件夹访问授权：' + (e && e.name || e) + '（请手工填写路径或选择文件）'); });
        } else {
          U.toast('当前浏览器不支持文件夹选择器；请手工填写文件夹路径，或用「选择文件」');
        }
      };
      var pfi = U.$('#pick-files', host), pfin = U.$('#pick-files-input', host);
      if (pfi && pfin) {
        pfi.onclick = function () { pfin.click(); };
        pfin.onchange = function () {
          if (!pfin.files || !pfin.files.length) return;
          var files = Array.prototype.slice.call(pfin.files);
          var el = U.$('[data-cfg="folder"]'); if (el) el.value = files.map(function (x) { return x.name; }).join(' / ');
          W.files = [];
          U.toast('正在解析 ' + files.length + ' 个文件…');
          files.reduce(function (prev, file) {
            return prev.then(function () {
              var ext = (file.name.split('.').pop() || '').toLowerCase();
              var read = (ext === 'json' || ext === 'md' || ext === 'markdown') ? file.text() : file.arrayBuffer();
              return read.then(function (c) { return R.parseLocalFile(file.name, c); })
                .then(function (r) { W.files.push(r); })
                .catch(function (e) { W.files.push({ name: file.name, error: String((e && e.message) || e) }); });
            });
          }, Promise.resolve()).then(function () {
            var ok = W.files.filter(function (x) { return !x.error; }), bad = W.files.filter(function (x) { return x.error; });
            var list = ok.map(function (x) { return x.name + '（' + x.kind + ' · ' + x.sheets.reduce(function (t, y) { return t + (y.rowCount || 0); }, 0) + ' 行）'; })
              .concat(bad.map(function (x) { return x.name + '（解析失败：' + x.error + '）'; }));
            var box = U.$('#cfg-files'); if (box) box.innerHTML = '<div class="tbl-cap">已选择文件：' + U.esc(list.join('；')) + '</div>';
            U.toast('已解析 ' + ok.length + ' 个文件' + (bad.length ? ('，' + bad.length + ' 个失败') : ''));
          });
        };
      }
      var au = U.$('[data-cfg="__auth"]', host); if (au) au.onchange = authFields;
      var tst = U.$('#cfg-test', host);
      if (tst) tst.onclick = function () {
        var c = collectCfg();
        var errs = R.validate(c);
        var msg = U.$('#cfg-msg');
        if (errs.length) { if (msg) msg.textContent = '配置不完整：' + errs.join('；'); return; }
        var detail = c.type === '本地文件' ? '文件夹可访问（授权有效）'
          : (c.type === '外围系统' ? ('与 ' + c.system + ' 演示适配器握手成功（模拟）') : '认证成功（演示适配器返回 200）');
        if (msg) msg.textContent = '测试连接：' + detail;
      };
      var sv = U.$('#cfg-save', host); if (sv) sv.onclick = saveCfg;
      U.$$('[data-orow]', host).forEach(function (tr) { tr.onclick = function () { W.objId = tr.dataset.orow; fieldDrawer(tr.dataset.orow); }; });
      var ds2 = U.$('#o-src', host); if (ds2) ds2.onchange = function () { FLT.src = ds2.value; U.paintView(); };
      var dt = U.$('#o-type', host); if (dt) dt.onchange = function () { FLT.type = dt.value; U.paintView(); };
      var ds3 = U.$('#o-state', host); if (ds3) ds3.onchange = function () { FLT.state = ds3.value; U.paintView(); };
      /* 抽屉内：字段保存 / 恢复自动结果 */
      var db = U.$('#drawerBody');
      if (db) {
        var sv2 = U.$('#f-save', db); if (sv2) sv2.onclick = saveFieldsPane;
        var rs = U.$('#f-restore', db);
        if (rs) rs.onclick = function () {
          var r = R.restoreAuto(W.objId);
          U.toast(r.err ? r.err : ('已恢复自动解析结果（清除 ' + r.ok + ' 个字段的人工修正）'));
          U.closeDrawer(); U.paintView();
        };
      }
    }
  });
})(typeof window !== 'undefined' ? window : global);
