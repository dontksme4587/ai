# -*- coding: utf-8 -*-
"""写变更原因映射.json -> 调 build_baseline_report.py -> 补齐 supply/服务/种子/启停/工具脚本完整清单。"""
import hashlib
import json
import subprocess
from datetime import datetime
from pathlib import Path

W = Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\01-大脑与集成")
EV = W / "验收证据" / "基线一致性"
EV.mkdir(parents=True, exist_ok=True)
PY = r"C:\sjw-agent-studio\企业AI大脑-并行实施\研发库27-20261215-v1\A\.venv\Scripts\python.exe"

m = {
  "index.html": {"category": "壳路由与演示控制适配", "reason": "保留 00-基线 五菜单壳 DOM/样式；路由改为非 policy_v01 原策略共建页与同源模块端口 18861–18865（原基线默认带 policy_v01=1 与 real=1 base=18464）；新增「原型」徽标与「演示控制台」弹层按钮；postMessage origin 改同源派生以支持局域网访问。"},
  "shared.js": {"category": "同源与开发标注适配", "reason": "HUB 改由 document.referrer 同源派生（支持局域网 192.168.124.5 访问，不写死 18600）；开发旁白词表扩充（规则演示·未接模型等）并增加 isUnsafeContainer 防误标容器与自愈清理、报错节点不隐藏、隐藏 section[data-p39] 合成夹具块与 .api-banner 技术契约状态条。"},
  "site/auto/assets/real-runs.js": {"category": "端口同源化", "reason": "原页默认 base 由旧 18464 改为 window.location.origin（同源派生），去掉注释中的旧端口字面量；保留原真实只读回查代码结构。"},
  "site/auto/index.html": {"category": "演示种子注入", "reason": "13 个原 script 标签一个不少、顺序不动，仅在末尾追加 assets/supply-seed.js，用演示 bootstrap 数据填原运行态并保护原演示按钮。"},
  "site/brain/assets/dataobject.js": {"category": "原页交互修复与数据适配", "reason": "原卡片 article 补 data-open 属性以便原绑定打开详情；新建对象 groupId 在未选分组筛选时保持 null（修默认塞入当前筛选分组导致计数不一致）。"},
  "site/brain/assets/kg.js": {"category": "预设样例产销化", "reason": "仅替换写死的两条预设 sample：原「成品 A/组件 X」改为 ZERO 18 BOM 物料组成，原「设备维修·备件去向（空压机/滤芯）」改为备料计划·物料占用；节点/边/函数结构完全不变。"},
  "site/brain/assets/nav8.js": {"category": "端口同源化", "reason": "侧栏 #wkPolicy 跨页 postMessage targetOrigin 由写死 http://127.0.0.1:18600 改为从 document.referrer 派生（回退当前主机 18860）。"},
  "site/brain/数据对象管理.html": {"category": "缓存刷新参数", "reason": "dataobject.js 引用加 ?v=card2 查询串避免浏览器缓存旧卡片脚本，脚本文件本身仍用原 dataobject.js。"},
  "site/flow/app.js": {"category": "端口同源化", "reason": "默认 S.base 旧兜底 http://127.0.0.1:8766 改为 location.origin（同源调本模块 flow_backend）。"},
  "site/flow/index.html": {"category": "端口同源与样例产销适配", "reason": "8766/18793 旧端口改 location.origin；服务端/AI 地址输入框加 data-dev-note 默认隐藏；两条非产销样例策略换为 ZERO 18 双十一备料与 ZERO Air 15 试产样例；启动时支持 ?flowId= 深链先加载已发布定义与布局再 probe 连线。"},
  "site/policy/assets/policy-v01.js": {"category": "样例目标产销化", "reason": "「填入手测目标」按钮默认文案由通用供货及时率改为 ZERO 18 双十一备料 W40–W43/W42–W45/W45 末 200 台口径；抽屉结构、审计流程与接口逻辑未改。"},
  "site/policy/index.html": {"category": "本地图标与画像桥接", "reason": "原 13 脚本/样式基础上追加本地 local-icons.css 与 supply-profile-bridge.js（把画像页读取桥接到本模块演示计算结果并标版本 v1）。"},
  "site/policy/数据接入页.html": {"category": "外网依赖本地化", "reason": "Font Awesome 由 https://cdnjs.cloudflare.com 外网 CDN 改为本地 assets/local-icons.css，消除外网请求。"},
  "site/policy/策略共建页.html": {"category": "茶桌产销化/图标本地化/遮挡修正", "reason": "外链 Font Awesome 改本地 local-icons.css；茶桌静态卡与占位文案由非产销案例（华东区催交等）改为双十一备料与试产排产 3 张原结构卡，品牌副标与角标改产销场景；#pnavMount 宽度收窄自适应并给 #homeView/#workView 顶栏让出 46px（修复原固定导航条遮挡手测按钮）；加载 supply-cobuild-bridge.js 桥接发布到 PG。"},
  "site/ucc/assets/ui-joint-trace.js": {"category": "端口同源与技术说明标注", "reason": "18486/18832 旧桥接字面量改同源 /bridge；来源接口路径说明加 data-dev-note 默认隐藏；初始不自动连旧桥接。"},
  "site/ucc/assets/ui-real-trace.js": {"category": "端口同源与技术说明标注", "reason": "18832 旧桥接改同源 /bridge；桥接地址标签与技术来源说明加 data-dev-note；初始加载不自动请求桥接，仅用户点「连接真实追溯」才发只读请求。"},
  "site/ucc/index.html": {"category": "演示种子注入", "reason": "10 个原 script 标签齐全不动，仅在末尾追加 assets/supply-seed.js（用原 simulateCall 在内存生成与链路同 trace_id 的调用记录）。"},
  "console.html": {"category": "演示控制页新增", "added_category": "演示控制新增", "reason": "演示控制台独立原页（场景 A/B 切换、模拟时钟、重置演示数据不清 PG、只读回查当前有效策略正文），由壳顶栏「演示控制台」模态打开。"},
  "site/policy/assets/local-icons.css": {"category": "本地图标字体", "added_category": "外网依赖本地化", "reason": "本地 Font Awesome 替代样式（使用本地字体/符号回退），替代原 cdnjs 外链，确保零外网请求。"},
  "site/policy/assets/supply-cobuild-bridge.js": {"category": "策略发布桥接", "added_category": "演示数据适配新增", "reason": "在不改原页推演/定版函数的前提下包装 openFinalModal/publishFinalStrategyToPg：读取 #initialBrief/#initialTitle 与当前场景 POST /demo/v1/strategy/publish 真写 PG，并显示策略库修订号。"},
  "site/policy/assets/supply-profile-bridge.js": {"category": "画像数据源桥接", "added_category": "演示数据适配新增", "reason": "包装原画像模块 P30VIEW.load：把画像三视图请求桥接到演示后端的 SKU/材料/供应商计算结果（version 对齐 v1、风险方向口径修正、场景切换强制重载）。"},
  "site/auto/assets/supply-seed.js": {"category": "自动化演示种子与联动标识", "added_category": "演示数据适配新增", "reason": "读取 /demo/v1/bootstrap 清理原型演示种子、按本场景 auto_tasks 建 3 个任务与运行记录（run.flow 带 flowRunId 与 trace_id/job_id、事件带 operationId），拦截原「加载演示场景/清空隔离库」按钮重定向回当前产销种子；监听场景切换重载。"},
  "site/ucc/assets/supply-seed.js": {"category": "UCC演示种子与联动标识", "added_category": "演示数据适配新增", "reason": "用原 UCC 注册表 API 建 2 providers/3 instances/3 standards/4 capabilities/3 rules/3 references，经原 simulateCall 生成 3 条同 trace_id（当前场景）调用记录，upstream 带 flowRunId/operationId/jobId；保护原顶栏演示按钮不载入旧案例。"}
}
(EV / "变更原因映射.json").write_text(json.dumps(m, ensure_ascii=False, indent=2), encoding="utf-8")
subprocess.run([PY, "-X", "utf8", str(W / "工具脚本" / "build_baseline_report.py")], check=True)

def sha16(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()[:16]

# 追加 supply/site/supply 完整清单与 运行副本 之外的服务/种子/启停/工具脚本清单
CUR = W / "运行副本"
BASE = W.parent / "00-基线"
supply_files = sorted([p for p in (CUR / "supply").rglob("*") if p.is_file()], key=lambda p: str(p)) + [CUR / "site" / "supply" / "index.html"]
supply_files = [p for p in supply_files if p.exists()]
base_supply_names = {p.relative_to(BASE).as_posix() for p in (BASE / "site" / "supply").rglob("*") if p.is_file()} if (BASE / "site" / "supply").exists() else set()

cl_path = W / "交接" / "变更文件清单.md"
txt = cl_path.read_text(encoding="utf-8")
extra = [
    "", "## 附 A：按负责人要求保留但不进主线/导航的 supply 与 site/supply 文件（逐项解释）", "",
    f"- 共 {len(supply_files)} 个文件（含 `__pycache__` 编译缓存）。均位于 `运行副本/supply/supply-local-1218/` 与 `运行副本/site/supply/index.html`。",
    "- 处置原则：按用户指令保留不删；不接入壳五菜单导航、不作为策略发布或业务闭环入口；`site/supply/index.html` 相对 00-基线 为保留的旧验证入口（不进导航），`supply/supply-local-1218/` 为历史本地试算副本原样保留。", "",
    "| 相对 运行副本 路径 | 状态 | 原因 | 当前SHA前16 |", "|---|---|---|---|"
]
for p in supply_files:
    rel = p.relative_to(CUR).as_posix()
    st = "与基线同名（内容核对）" if rel in base_supply_names and (BASE / rel).exists() and p.read_bytes() == (BASE / rel).read_bytes() else ("与基线同名但内容有旧适配" if rel in base_supply_names else "新增/保留文件")
    reason = ("__pycache__ Python 字节码缓存文件，随目录一并保留不删" if "__pycache__" in rel else
              ("site/supply 原外部产销工作台本地入口：按要求保留文件但不进壳导航与演示主线" if rel == "site/supply/index.html" else "supply-local-1218 本地试算工作台目录组件：按用户要求保留不删、不进主线"))
    extra.append(f"| `{rel}` | {st} | {reason} | `{sha16(p)}` |")

extra += [
    "", "## 附 B：`运行副本` 之外 `01-大脑与集成` 内的服务、种子、启停脚本与工具脚本（自建支撑文件）", "",
    "- 这些文件不在 `00-基线` 内（`00-基线` 只含合版前端静态页），是本轮为原页面提供产销数据、模拟执行接口、PG 发布回查与本地启停的独立支撑代码，全部在 `01-大脑与集成` 目录内。",
    "- `回退备份/20261223_213841/` 为返工前整包备份（只读留存用于回退，不运行）；`隔离数据/brain_clean_v1/` 为内部隔离建模后端 18869 的独立运行数据库目录（含模型/对象元数据 sqlite，运行时读写）；`_历史备份/` 为历史留档不运行。", "",
    "### B1. 服务脚本（`服务/*.py`）", "", "| 文件 | 当前SHA前16 | 作用 |", "|---|---|---|"
]
role_map = {
    "demo_server.py": "统一反向代理与静态页服务（18860–18865），注入 shared.css/js，转发 brain v1.2 与内部接口，返回前动态补业务模型卡片指标展示名（不写库）",
    "demo_state.py": "演示运行态与联动 ID（trace/flow_run/operation/job）生成、场景与时钟切换、policy-v01 模拟运行状态机、策略发布到 PG（新修订插入+同事务启用）",
    "flow_backend.py": "flow 原页 API 模拟实现：流程目录/已发布定义/布局/能力/运行 envelope（兼容 index.html 与 app.js）/steps/evidence/replay",
    "policy_backend.py": "policy 原页画像计算与画像记录接口、policy-v01 状态/样本/运行/反例接口",
    "pg_store.py": "PostgreSQL 策略表读写封装（publish/enable 同事务、active=1 唯一切换、lookup 回查）",
    "seed_brain.py": "隔离建模 v1.2 干净库初始化与产销数据源/数据对象/业务对象/指标模型/业务模型种子（已去除对已发布版本的改写逻辑）",
    "brain_backend.py": "早期自建简化后端残留备份/不挂主路由（若存在仅留档，实际 brain 由 18869 v1.2 承担）",
}
for p in sorted((W / "服务").glob("*.py")):
    desc = role_map.get(p.name, "服务辅助模块（供 demo_server/demo_state 调用）")
    extra.append(f"| `服务/{p.name}` | `{sha16(p)}` | {desc} |")

extra += ["", "### B2. 种子文件（`种子/` 下 csv/py/json 等，不含 __pycache__）", "", "| 文件 | 大小(字节) | 当前SHA前16 |", "|---|---|---|"]
for p in sorted((W / "种子").rglob("*")):
    if p.is_file() and "__pycache__" not in str(p):
        extra.append(f"| `{p.relative_to(W).as_posix()}` | {p.stat().st_size} | `{sha16(p)}` |")

extra += ["", "### B3. 根目录启停 BAT / PS1 与配置", "", "| 文件 | 当前SHA前16 | 说明 |", "|---|---|---|"]
for p in sorted(W.glob("*.bat")) + sorted(W.glob("*.ps1")):
    extra.append(f"| `{p.name}` | `{sha16(p)}` | 启停/自检脚本（由 工具脚本/write_launchers.py 生成，BAT 纯 ASCII CRLF 无 BOM，失败提示改 8 秒非阻塞 Popup） |")

extra += ["", "### B4. 本次验收与治理工具脚本（`工具脚本/*.py`）", "", "| 文件 | 当前SHA前16 |", "|---|---|"]
for p in sorted((W / "工具脚本").glob("*.py")):
    extra.append(f"| `工具脚本/{p.name}` | `{sha16(p)}` |")

cl_path.write_text(txt + "\n" + "\n".join(extra) + "\n", encoding="utf-8")

# 同步在基线一致性报告末尾加一段口径说明
bp = W / "交接" / "基线一致性报告.md"
bt = bp.read_text(encoding="utf-8")
bt += f"\n\n## 5. 补充范围说明（运行副本之外的支撑目录与保留目录）\n\n- `00-基线` 全目录在返工后 mtime 改动数为 **0**（`check_merge_boundary.py` 实测）。\n- `运行副本` 相对 `00-基线` 未变文件 123 个、缺失 0 个；修改 17 个（逐条原因见上表与 `变更文件清单.md`）。\n- 新增保留类文件共 {len(supply_files)} 个属 `supply/` 与 `site/supply/index.html`（不进导航，已逐项列于 `变更文件清单.md` 附 A）；非保留类新增共 6 个（`console.html`、本地图标 css、3 个桥接脚本与 auto/ucc 种子脚本，见上表）。\n- `服务/`、`种子/`、`工具脚本/`、根目录启停脚本与运行数据库 `隔离数据/` 均为 `01-大脑与集成` 内自建支撑/运行产物，清单与哈希见 `变更文件清单.md` 附 B。\n"
bp.write_text(bt, encoding="utf-8")
print("manifest finalized; supply_files=", len(supply_files))
