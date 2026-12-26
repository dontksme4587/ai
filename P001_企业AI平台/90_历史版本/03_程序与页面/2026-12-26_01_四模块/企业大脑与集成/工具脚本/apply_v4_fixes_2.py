# -*- coding: utf-8 -*-
"""v4 第二轮细节定向修正：所有替换均为精确 old->new 且断言唯一匹配，不写 00-基线。"""
from pathlib import Path

WORK = Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\01-大脑与集成")
RUN = WORK / "运行副本"
SVC = WORK / "服务"


def patch(path: Path, pairs):
    txt = path.read_text(encoding="utf-8")
    for i, (old, new) in enumerate(pairs, 1):
        n = txt.count(old)
        if n == 0 and new in txt:
            print(f"  skip already applied #{i} in {path.name}")
            continue
        assert n == 1, f"{path.name} 第{i}处匹配数={n}（应为1）: {old[:80]!r}"
        txt = txt.replace(old, new, 1)
    path.write_text(txt, encoding="utf-8")
    print(f"OK patched {path.relative_to(WORK)} ({len(pairs)}处)")


# 1) flow_backend.py：未知草稿 flowId 的 versions/layout/calls/callers 返回 200 空结构；运行排序当前场景优先、其余按时间倒序
patch(SVC / "flow_backend.py", [
    (
        """        fid = parts[2]
        if fid not in FLOW_TEMPLATES and fid not in CUSTOM_FLOWS:
            return 404, {"error": f"流程不存在：{fid}"}
        fd = _flow_def(fid)
        sub = parts[3] if len(parts) > 3 else ""
""",
        """        fid = parts[2]
        sub = parts[3] if len(parts) > 3 else ""
        if fid not in FLOW_TEMPLATES and fid not in CUSTOM_FLOWS:
            # 画布默认本地草稿 flowId（如 flow.canvas.draft）无服务端实体时返回空集合而非 404 裸对象，避免前端把错误对象当数组 map
            if sub == "versions":
                return 200, []
            if sub == "layout":
                return 200, {"nodes": {}, "edges": [], "scope": (qs.get("scope") or ["1"])[0], "snapshot": False}
            if sub == "calls":
                return 200, {"scope": "draft", "version": 1, "missing": False, "reason": "", "calls": []}
            if sub == "callers":
                return 200, []
            return 404, {"error": f"流程不存在：{fid}"}
        fd = _flow_def(fid)
""",
    ),
    (
        """    # 最新运行排前面（本场景 runId 与当前 linkage.flow_run_id 一致）
    runs.sort(key=lambda r: (0 if r["runId"] == ds.linkage_for()["flow_run_id"] else 1, r.get("startedAt", "")), reverse=False)
""",
        """    # 最新运行排前面（本场景主运行 runId 与当前 linkage.flow_run_id 一致优先，其余按开始时间倒序）
    cur_id = ds.linkage_for()["flow_run_id"]
    def _run_sort_key(r):
        try:
            ts = datetime.fromisoformat(str(r.get("startedAt"))).timestamp()
        except Exception:
            ts = 0.0
        return (0 if r["runId"] == cur_id else 1, -ts)
    runs.sort(key=_run_sort_key)
""",
    ),
])

# 2) seed_brain.py：幂等补齐业务模型行第6位（卡片显示的绑定指标名称）
patch(SVC / "seed_brain.py", [
    (
        """def seed_if_needed(base_url: str = DEFAULT_BASE_URL, sap_config_path: str = DEFAULT_SAP_CONFIG,""",
        """def _ensure_model_metric_labels(base_url: str, trace: list) -> None:
    \"\"\"幂等补齐业务模型行 r[6]（原模型目录卡片读取的‘、’分隔绑定指标名称字符串）。

    原页面 cardHtml 读取 r[6] 显示‘指标 · …’，关联关系本体在 r[15].bindings。
    仅当 r[6] 为空且 bindings 非空时按原命名格式回填并通过原 PUT /api/models 持久化。
    \"\"\"
    st, ms = _req("GET", base_url + "/api/models")
    _raise_on_error(st, ms, "回读 /api/models")
    state = ms.get("state") or {}
    changed = False
    for r in state.get("models") or []:
        try:
            bindings = (r[15] or {}).get("bindings") or []
            if not r[6] and bindings:
                names = [str(b.get("name") or b.get("title") or "").strip() for b in bindings]
                names = [n for n in names if n]
                if names:
                    r[6] = "、".join(names)
                    changed = True
        except Exception:
            continue
    if changed:
        body = {"rev": ms.get("rev"), "state": state}
        st_put, put_res = _req("PUT", base_url + "/api/models", body)
        _raise_on_error(st_put, put_res, "回填业务模型绑定指标显示名 r[6]")
        trace.append({"step": "biz_model_metric_labels_filled", "ok": True})


def seed_if_needed(base_url: str = DEFAULT_BASE_URL, sap_config_path: str = DEFAULT_SAP_CONFIG,""",
    ),
    (
        """        trace.append({"step": "idempotent_skip"})""",
        """        trace.append({"step": "idempotent_skip"})
        _ensure_model_metric_labels(base_url, trace)""",
    ),
    (
        """    models = _publish_models(base_url, catalog, do_by_name, biz_by_name, trace)
""",
        """    models = _publish_models(base_url, catalog, do_by_name, biz_by_name, trace)
    _ensure_model_metric_labels(base_url, trace)
""",
    ),
])

# 3) shared.js：扩展开发旁白识别关键词（仅加 data-dev-note，默认关闭）
patch(RUN / "shared.js", [
    (
        "return /同源派生|上游模拟资产|接口路径|实现原理|内部 ID",
        "return /同源派生|上游模拟资产|接口路径|实现原理|模拟模型|未接大模型|未接模型|未接企业AI大脑|未接真实模型|内置规则模拟审计|内部 ID",
    ),
])

# 4) flow/index.html：非产销样例策略替换为两幕产销策略；支持 ?flowId= 载入已发布画布
patch(RUN / "site" / "flow" / "index.html", [
    (
        """    {
      id: 'sample-001', name: '库存补货建议（样例）',
      goal: '对库存低于安全线的物料生成补货建议并人工确认',
      objective: '在不产生实际采购的前提下，给出可人工核验的补货建议',
      constraints: ['只读推演，不写业务系统', '金额与数量须人工确认', '预算上限 2,000,000 CNY'],
      basis: ['库存快照 snap-2026w1', '安全线规则(规则示例)'],
      version: 'sample-v1', source: 'SAMPLE（本地样例，未接企业AI大脑）',
      text: '查询库存，人工确认后汇总生成采购建议'
    },
    {
      id: 'sample-002', name: '合同条款核对（样例）',
      goal: '查询合同条款并人工确认异常条款',
      objective: '只读核对合同条款，输出异常清单供人工确认',
      constraints: ['只读', '条款引用须可追溯', '不内嵌端点'],
      basis: ['合同库快照(样例)'],
      version: 'sample-v1', source: 'SAMPLE（本地样例，未接企业AI大脑）',
      text: '查询合同条款，人工确认异常条款'
    }""",
        """    {
      id: 'sample-001', name: 'ZERO 18 双十一备料节奏确认（样例）',
      goal: '按 W40–W43 启动、W42–W45 入库节奏备齐 W45 末 200 台',
      objective: '核对 10000003 物料库存与缺口，计划员确认后下发联动计划',
      constraints: ['只读模拟，不写真实业务系统', '周产能上限 150 台/周（额外 50 台/周）'],
      basis: ['雷神产销·双十一备料周计划', '周产能与物料清单'],
      version: 'sample-v1', source: 'SAMPLE（本地样例，模拟规则）',
      text: '查询物料可用库存，测算周计划缺口，计划员复核确认后下发'
    },
    {
      id: 'sample-002', name: 'ZERO Air 15 试产订单排产（样例）',
      goal: '按试产确认订单 W44=200、W48=100 排产，不串用双十一促销增量',
      objective: '核对物料 10000005 试产订单与库存，计划员确认排产结果',
      constraints: ['只读模拟，不命中 W46 促销增量', '人工确认后记录'],
      basis: ['雷神产销·试产ZERO15周计划', '试产确认订单口径'],
      version: 'sample-v1', source: 'SAMPLE（本地样例，模拟规则）',
      text: '核对试产确认订单与可用库存，计划员确认后生成排产结果'
    }""",
    ),
    (
        """probe();
/* 模型/AI 服务状态改为按需探测""",
        """probe();
/* 演示适配：支持 ?flowId= 打开指定已发布流程画布（不指定时保留原默认草稿画布） */
(function(){
  const qid = new URLSearchParams(location.search).get('flowId');
  if(!qid || !/^[a-zA-Z0-9_.-]+$/.test(qid)) return;
  api('/api/flows/' + encodeURIComponent(qid) + '/published/1').then(def=>{
    if(def && Array.isArray(def.nodes)){
      S.flow = def;
      S.viewedVersion = def;
      $('flowIdInput').value = def.flowId || qid;
      switchView('author');
      renderFlowMeta();
      renderCanvas(def);
      renderVersions();
    }
  }).catch(()=>{});
})();
/* 模型/AI 服务状态改为按需探测""",
    ),
])

# 5) supply-profile-bridge.js：规则版本对齐 v1、风险缺口方向改 up、桥接加载后强制重载 P30VIEW 缓存
patch(RUN / "site" / "policy" / "assets" / "supply-profile-bridge.js", [
    ("version: 'v1-supply-demo',", "version: 'v1',"),
    ("rules.kraljic.risk = [{ metric: 'gapCount', weight: 1, dir: 'down' }];",
     "rules.kraljic.risk = [{ metric: 'gapCount', weight: 1, dir: 'up' }];"),
    ("rules.kraljic.risk = [{ metric: 'gap8w', weight: 1, dir: 'down' }];",
     "rules.kraljic.risk = [{ metric: 'gap8w', weight: 1, dir: 'up' }];"),
    (
        """  Object.assign(g.Profile30Source || (g.Profile30Source = {}), {
    load: load, detail: detail, roles: roles, raw: raw, config: config, calcState: calcState,
    assemble: function () { return state.calcState; }
  });""",
        """  Object.assign(g.Profile30Source || (g.Profile30Source = {}), {
    load: load, detail: detail, roles: roles, raw: raw, config: config, calcState: calcState,
    assemble: function () { return state.calcState; }
  });

  /* index.html 内联启动早于本桥接执行，首次画像渲染可能已缓存空状态；此处用原导出的 P30VIEW.load(force) 重载并重绘 */
  function forceReloadViews() {
    try {
      state.cache = {};
      state.asOf = '';
      var V = g.P30VIEW;
      if (V && typeof V.load === 'function') {
        Promise.all(KINDS.map(function (k) { return V.load(k, true); })).then(function () {
          try { if (g.U && typeof g.U.paintView === 'function') g.U.paintView(); } catch (_) {}
        });
      }
    } catch (_) {}
  }
  setTimeout(forceReloadViews, 80);
  window.addEventListener('demo-scene-changed', forceReloadViews);
  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'demo-scene-changed') forceReloadViews();
  });""",
    ),
])

# 6) auto supply-seed.js：flowStatus 携带 trace_id/job_id 在原“关联编排”框展示；顶栏模拟载入/清空按钮标 dev-note 并重定向到本种子
patch(RUN / "site" / "auto" / "assets" / "supply-seed.js", [
    (
        "          flowStatus: '已受理（模拟）'",
        "          flowStatus: '已完成（模拟）· trace_id=' + (item.trace_id || linkage.trace_id || '') + ' · job_id=' + (item.job_id || linkage.job_id || '')",
    ),
    (
        """  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'demo-scene-changed') location.reload();
  });
})();""",
        """  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'demo-scene-changed') location.reload();
  });

  /* 原顶栏“加载演示场景/清空为隔离空库”会载入旧非产销样例或清空演示库：标 data-dev-note（默认隐藏），并防御性重定向回本演示种子 */
  function guardDemoButtons() {
    Array.from(document.querySelectorAll('button')).forEach(function (b) {
      const t = (b.innerText || b.textContent || '').trim();
      if (t.indexOf('加载演示场景') === 0 || t.indexOf('清空为隔离空库') === 0) {
        if (!b.hasAttribute('data-dev-note')) b.setAttribute('data-dev-note', '');
        if (!b.dataset.supplyGuard) {
          b.dataset.supplyGuard = '1';
          b.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopImmediatePropagation();
            seed();
          }, true);
        }
      }
    });
  }
  setTimeout(guardDemoButtons, 400);
  setInterval(guardDemoButtons, 2500);
})();""",
    ),
])

# 7) ucc supply-seed.js：顶栏按钮同样标 data-dev-note 并重定向到本种子
patch(RUN / "site" / "ucc" / "assets" / "supply-seed.js", [
    (
        """  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'demo-scene-changed') location.reload();
  });
})();""",
        """  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'demo-scene-changed') location.reload();
  });

  function guardDemoButtons() {
    Array.from(document.querySelectorAll('button')).forEach(function (b) {
      const t = (b.innerText || b.textContent || '').trim();
      if (t.indexOf('加载演示数据') === 0 || t.indexOf('清空为隔离空库') === 0) {
        if (!b.hasAttribute('data-dev-note')) b.setAttribute('data-dev-note', '');
        if (!b.dataset.supplyGuard) {
          b.dataset.supplyGuard = '1';
          b.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopImmediatePropagation();
            seed();
          }, true);
        }
      }
    });
  }
  setTimeout(guardDemoButtons, 400);
  setInterval(guardDemoButtons, 2500);
})();""",
    ),
])

# 8) ucc ui-real-trace.js：只给标签文字 span 加 data-dev-note，不隐藏整个 label 改变布局
patch(RUN / "site" / "ucc" / "assets" / "ui-real-trace.js", [
    ('<span>本机回环桥接地址</span>', '<span data-dev-note>本机回环桥接地址</span>'),
])

# 9) kg.js：原写死示例预设数组替换为产销物料/BOM/备料预设（保留 sample 结构与函数不变）
patch(RUN / "site" / "brain" / "assets" / "kg.js", [
    (
        """ {id:'bom',name:'物料组成 · 三路追踪',types:['物料'],nodes:['成品 A','组件 X','组件 Y','组件 Z','原料 B'].map((name,i)=>({name,t:0,attrs:{物料编码:['A','X','Y','Z','B'][i]}})),edges:[[0,1],[0,2],[1,4],[1,3],[3,4],[2,4]].map(([a,b],i)=>({a,b,label:'使用',id:'用料行 '+(i+1)})),target:4},
 {id:'service',name:'设备维修 · 备件去向',types:['设备','维修工单','备件'],nodes:['空压机 D01','工单 W01','工单 W02','滤芯 P01'].map((name,i)=>({name,t:[0,1,1,2][i],attrs:{记录:name}})),edges:[[0,1],[0,2],[1,3],[2,3]].map(([a,b],i)=>({a,b,label:i<2?'产生':'领用',id:'维修明细 '+(i+1)})),target:3}""",
        """ {id:'bom',name:'物料组成 · ZERO 18 BOM',types:['物料'],nodes:['ZERO 18 整机','主板组件','内存组件','SSD 固态盘','电源组件'].map((name,i)=>({name,t:0,attrs:{物料编码:['10000003','M-CPU','M-RAM','M-SSD','M-PWR'][i]}})),edges:[[0,1],[0,2],[1,4],[1,3],[3,4],[2,4]].map(([a,b],i)=>({a,b,label:'使用',id:'用料行 '+(i+1)})),target:4},
 {id:'service',name:'备料计划 · 物料占用',types:['备料计划','成品物料','关键物料'],nodes:['双十一备料计划','ZERO 18 (10000003)','ZERO Air 15 (10000005)','长周期关键物料'].map((name,i)=>({name,t:[0,1,1,2][i],attrs:{记录:name}})),edges:[[0,1],[0,2],[1,3],[2,3]].map(([a,b],i)=>({a,b,label:i<2?'关联':'占用',id:'备料明细 '+(i+1)})),target:3}""",
    ),
])
print("ALL PATCHES OK")
