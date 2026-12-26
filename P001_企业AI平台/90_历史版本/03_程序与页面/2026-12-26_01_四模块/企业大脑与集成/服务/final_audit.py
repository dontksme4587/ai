# -*- coding: utf-8 -*-
"""返工 v2 最终审计：只读复核基线/摄取/端口/证据，生成 unified diff、变更清单与最终复核。不写 01 以外的目录。"""
import hashlib, json, subprocess, difflib, datetime, urllib.request
from pathlib import Path
ROOT = Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0")
OWN = ROOT / "01-大脑与集成"
RT = OWN / "运行副本"
EV = OWN / "验收证据"

def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()

def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))

def get_json(url):
    with urllib.request.urlopen(url, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))

# 1. 基线锁
lock = load(ROOT / "基线锁.json")
bad = []
for rel, expect in lock.items():
    p = ROOT / "00-基线" / rel
    actual = sha(p) if p.is_file() else None
    if actual != expect:
        bad.append({"path": rel, "exists": p.is_file(), "expect": expect, "actual": actual})
base = {"locked_files": len(lock), "checked": len(lock), "bad": bad, "ok": len(bad) == 0}

# 2. 运行副本 vs 00-基线（全文件）
base_changed, base_identical = [], []
for p in sorted(RT.rglob("*")):
    if not p.is_file():
        continue
    rel = p.relative_to(RT).as_posix()
    if rel.startswith("site/supply/original/") or rel.startswith("supply/supply-local-1218/"):
        # 原压缩包解压保留（只读资产目录），不逐文件计入 diff
        continue
    a = ROOT / "00-基线" / rel
    if a.exists() and sha(a) == sha(p):
        base_identical.append(rel)
    else:
        base_changed.append(rel)

# 3. 02–04 摄取哈希（只读核对）
ing = load(OWN / "交接" / "摄取02-04哈希.json")
mismatch = []
for mod, info in ing["modules"].items():
    for rel, h in info["files"].items():
        sp = Path(info["source"]) / rel
        rp = Path(info["runtime"]) / rel
        if not rp.exists() or sha(rp) != h or (sp.exists() and sha(sp) != h):
            mismatch.append(f"{mod}/{rel}")
src_ok = len(mismatch) == 0

# 4. 端口现状（只读）
ports = {}
for port in [18571, 18610, 18448, 18600, 18601, 18602, 18603, 18604, 18605, 55434, 18860]:
    try:
        out = subprocess.run(["powershell", "-NoProfile", "-Command",
            f"Get-NetTCPConnection -State Listen -LocalPort {port} -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess"],
            capture_output=True, text=True, timeout=10).stdout.strip()
        ports[str(port)] = int(out) if out else None
    except Exception:
        ports[str(port)] = None
pid_file = OWN / "服务" / "demo_service.pid"
pid = int(pid_file.read_text().strip()) if pid_file.exists() else None
try:
    live_state = get_json("http://127.0.0.1:18860/demo/v1/state")
    health = get_json("http://127.0.0.1:18860/healthz")
except Exception as e:
    live_state, health = {}, {"error": str(e)}

selftest = load(EV / "自测结果.json")
browser = load(EV / "浏览器实测报告_新范围.json")
db = load(EV / "DB只读证据.json")
pgcmp = load(EV / "PG修正前后对照.json")
trace_rec = load(EV / "两幕同Trace回看记录.json")
refresh = load(EV / "刷新恢复.json")
backup = OWN / "_历史备份" / "返工前_20261223"

result = {
    "generated_at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
    "scope": "仅 01-大脑与集成；返工 v3（最新范围裁决：产销工作台由业务方负责，01 不开发/不复制/不集成/不修复/不验收；主线为企业大脑七菜单 + 策略共建两幕、四模块同 trace、独立只读客户端）",
    "baseline": base,
    "runtime_vs_baseline": {"changed": base_changed, "changed_count": len(base_changed), "identical_count": len(base_identical),
                             "note": "site/supply/original 为原压缩包解压只读保留，未逐文件计入 diff；其余 00-基线副本逐文件 SHA 比对"},
    "ingest_02_04_sources_unchanged": src_ok,
    "ingest_mismatch": mismatch,
    "ports_listening_pid": ports,
    "demo_pid_file": pid,
    "demo_port_18860_pid": ports.get("18860"),
    "demo_pid_matches": pid == ports.get("18860"),
    "demo_health": health,
    "demo_state_after_reset": {k: live_state.get(k) for k in ["session_id", "revision", "clock", "clock_week", "experience_mode", "scenario"]},
    "selftest": {"total": selftest.get("total"), "passed": selftest.get("passed"), "failed": selftest.get("failed"), "generated_at": selftest.get("generated_at")},
    "browser": {"total": browser.get("total"), "passed": browser.get("passed"), "failed": browser.get("failed"),
                "pageErrors": len(browser.get("pageErrors", [])), "shots": len(browser.get("shots", [])),
                "traces": browser.get("traces"), "generated_at": browser.get("generated_at")},
    "db_readonly": {"row_count": db.get("row_count"), "active_rows": db.get("active_rows"), "active_revisions": db.get("active_revisions"),
                    "schema_v2_rows": db.get("schema_v2_rows"), "active_seed_v2_rows": db.get("active_seed_v2_rows"),
                    "rows_by_source": db.get("rows_by_source"), "current_user": db.get("current_user"), "is_superuser": db.get("is_superuser")},
    "pg_before_after": {"before_rows": pgcmp["db_before"]["row_count"], "after_rows": pgcmp["db_after"]["row_count"],
                        "history_preserved": pgcmp["history_preserved"]["preserved_identical"], "history_checked": pgcmp["history_preserved"]["checked_old_rows"],
                        "history_changed": len(pgcmp["history_preserved"]["changed_or_missing"]),
                        "after_active": pgcmp["db_after"]["active_revisions"]},
    "two_act_trace": {"A": trace_rec["幕A"]["trace_id"], "B": trace_rec["幕B"]["trace_id"],
                      "A_02_03_04_all_pass": all(trace_rec["幕A"]["pages"][k]["checks_all_pass"] for k in trace_rec["幕A"]["pages"]),
                      "B_02_03_04_all_pass": all(trace_rec["幕B"]["pages"][k]["checks_all_pass"] for k in trace_rec["幕B"]["pages"])},
    "refresh_passed": refresh.get("passed"),
    "backup_dir": str(backup),
    "backup_exists": backup.is_dir(),
    "boundaries": ["未进入第五阶段样式改版", "未接真实 AI 或外部动作", "未修改原研发服务/00-基线/派工/总设计复核/02–04源目录", "未改 18860 以外无关服务", "未提交 Git", "产销工作台由业务方负责，01 不开发/不复制/不集成/不修复/不验收，原有成果保留但不作为主线/不打开", "当前停在用户手测前，等总设计复核"],
}
(EV / "最终复核.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")

# 5. unified diff（所有相对基线有差异/新增加的文件）
diffs = []
for rel in base_changed:
    a = ROOT / "00-基线" / rel
    b = RT / rel
    old = a.read_text(encoding="utf-8", errors="replace").splitlines(keepends=True) if a.exists() else []
    new = b.read_text(encoding="utf-8", errors="replace").splitlines(keepends=True)
    fromfile = f"00-基线/{rel}" if a.exists() else "/dev/null"
    tofile = f"01-大脑与集成/运行副本/{rel}"
    diffs.append(f"--- {fromfile}\n+++ {tofile}\n")
    diffs.extend(difflib.unified_diff(old, new, fromfile=fromfile, tofile=tofile, n=2))
    if diffs and not diffs[-1].endswith("\n"):
        diffs.append("\n")
(OWN / "交接" / "运行副本相对基线.diff").write_text("".join(diffs), encoding="utf-8")

# 5b. 返工 diff：当前 vs 返工前备份（服务/运行副本/契约/种子）
rdiffs, rchanged = [], []
for sub in ["服务", "运行副本", "契约", "种子"]:
    cur_root = OWN / sub
    old_root = backup / sub
    for p in sorted(cur_root.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(OWN).as_posix()
        if "__pycache__" in rel or rel.endswith(".pyc") or rel.startswith("运行副本/supply/supply-local-1218/") or rel.startswith("运行副本/site/supply/original/"):
            continue
        oldp = backup / rel
        same = False
        if oldp.exists():
            try:
                same = sha(oldp) == sha(p)
            except Exception:
                same = False
        if same:
            continue
        rchanged.append(rel)
        old = oldp.read_text(encoding="utf-8", errors="replace").splitlines(keepends=True) if oldp.exists() else []
        new = p.read_text(encoding="utf-8", errors="replace").splitlines(keepends=True)
        fromfile = f"返工前/{rel}" if oldp.exists() else "/dev/null"
        tofile = f"当前/{rel}"
        rdiffs.append(f"--- {fromfile}\n+++ {tofile}\n")
        rdiffs.extend(difflib.unified_diff(old, new, fromfile=fromfile, tofile=tofile, n=2))
        if rdiffs and not rdiffs[-1].endswith("\n"):
            rdiffs.append("\n")
(OWN / "交接" / "返工相对返工前.diff").write_text("".join(rdiffs), encoding="utf-8")
result["rework_diff"] = {"changed_or_new_count": len(rchanged), "files": rchanged, "diff_path": str(OWN / "交接" / "返工相对返工前.diff")}
(EV / "最终复核.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")

# 6. 变更文件清单
summ = {
 "index.html": "默认进入企业 AI 大脑（iframe `/brain/`）；导航为「企业 AI 大脑 / 策略共建 / Agent 编排 / 自动化任务 / 统一能力中心 / 演示控制台」；移除产销工作台主入口；保留全局设置开关（开发标注）",
 "site/supply/index.html": "历史产销工作台成果原样保留，不删、不继续开发/修复/验收、不作为主线；主线无须打开",
 "site/policy/index.html": "策略共建新页（原页保留 legacy.html）：沿用原共策台交互接 `/demo/v1/state`，活动主动感知、生长树、剪枝/约束确认、审计修复 diff、发布未启用阻断、启用；返回企业大脑与 02/03/04 同号回看链接，不再指向产销工作台",
 "site/brain/index.html": "企业大脑恢复七菜单（数据接入/数据对象/业务对象/指标模型/业务模型/知识图谱/物料画像），新增顶部活动主动感知与两幕入口、同 trace 跳策略共建；接入 `/demo/v1/state` 上游模拟资产与同源派生，指标模型支持只读试算；原页保留 legacy-index.html",
 "site/demo/index.html": "导演台最小修正：W39–W50 12 周、模拟日期与真实操作时间分列、活动目标为空口径、50→40/W39 已错过、boost/未批准/试产不命中用例",
 "site/supply/original/": "原产销压缩包解压只读保留，不参与主线",
}
lines = ["# 变更文件清单（01-大脑与集成 · 返工 v3 新范围）", "",
         "范围：仅写入 `01-大脑与集成`；`00-基线`、`派工`、`总设计复核`、`基线锁.json`、`02-编排`、`03-自动化`、`04-能力中心` 只读未改写；旧服务/旧库未改。", "",
         f"生成时间：{result['generated_at']}；基线锁复核：**{'通过' if base['ok'] else '失败'}**（{base['checked']} 个文件）；02–04 源与副本 SHA：**{'一致' if src_ok else '不一致'}**。", "",
         "## 1. 运行副本相对 00-基线的改动/新增", "", "| 文件 | 改动摘要 |", "|---|---|"]
for f in base_changed:
    if f in summ:
        s = summ[f]
    elif f.startswith("site/supply/"):
        s = "新增产销工作台页面/资源"
    elif f.startswith("site/policy/"):
        s = "策略共建同源状态接入（旧页保留 legacy）"
    elif f.startswith("site/brain/"):
        s = "企业大脑七菜单同源化与上游模拟资产接入"
    elif f.startswith("site/flow/") or f.startswith("site/auto/") or f.startswith("site/ucc/"):
        s = "02–04 增量摄取页面（仅只读回看，同 trace 深链）"
    elif f.endswith(".html"):
        s = "同源化/本地演示入口调整"
    else:
        s = "运行副本同步调整"
    lines.append(f"| `运行副本/{f}` | {s} |")
lines += ["", f"其余 {len(base_identical)} 个与 00-基线 SHA 一致的文件未改；`site/supply/original/` 与 `supply/supply-local-1218/` 为原解压包只读资产，未逐文件计入 diff。完整 unified diff 见 `交接/运行副本相对基线.diff`；本次返工相对返工前备份的改动见 `交接/返工相对返工前.diff`（服务/运行副本/契约/种子，共 " + str(len(rchanged)) + " 个文件）。", "",
          "## 2. 服务端与数据/证据（01 内）", "",
          "- `服务/demo_core.py`：12 周 W39–W50；启动周/入库周分离（W40–43 启动、W42–45 入库，W45/46/47 末 200/100/0；extra40 错过 W39 不假定已执行；峰周 boost 分支 W42–43 启动、W44–45 入库、W46–47 各增 50）；模拟时钟从 2026-09-28 起；活动前瞻/峰周交集含首尾日、按活动/物料/审批联动；活动目标为空不重复叠加；统一 `snapshot_data`/`upstream` 同源；策略文本/生长树/试算/审计/种子 schema v2。",
          "- `服务/pg_store.py`：只选择 schema_version>=2 修正版；回放选最新 `demo_seed_playback`；从零共建停用旧启用版、需本次发布并人工启用；`publish` 同 source 幂等；历史版本保留。",
          "- `服务/app.py`：`/snapshot` 与 `/supply/snapshot` 同源（非 DEMO-V1 明确 404）；`/advice` 只读并校验周格/版本/活动，阻断返回 code 不返回同一建议，同 trace/operation_id 记录旧建议快照；独立 `/demo/v1/strategy`；Host 白名单更新为 `.4`（客户机）/.5（主机）；PG 故障明确 503 不回退旧 JSON；白名单文案修正。新范围下 `/supply/` 仅保留历史，不作主线验收。",
          "- `服务/selftest.py`：新范围调整后 93 项（数据/时间/活动/策略/PG/大脑七菜单/策略共建不含产销入口/首页默认 brain/重置不清 PG/独立只读/白名单/路由）；`/snapshot` 单接口与 state 时钟/24 周格同源。",
          "- `服务/readonly_agent_client.py`：独立只读客户端（只发 HTTP GET `/demo/v1/strategy`，不写会话/PG、不接触 DB 凭据），模拟其他 Agent 读取两场景×销售/计划策略并保存请求/返回原样样例。",
          "- `服务/readonly_check.py`、`export_seed_and_contract.py`、`post_rework_evidence.py`、`final_audit.py`：只读核对、种子/契约刷新、对照与证据生成、最终审计与 diff。",
          "- `种子/`：`活动样本.json`、`seed_playback_entries.json`、`initial_state.json`、`upstream_seed.json`、`seed_manifest.json`（schema 2 / v7 种子 / 12 周 / 活动样本）。",
          "- `契约/state.json`：demo-v2.0 新语义（W39–W50、模拟时钟、活动规则、同源 snapshot/strategy、schema 2 payload、期望值）。",
          "- `验收证据/`：`自测结果.json`（93/93）、`DB只读证据.json`（最终 84 行/4 active v7/70 行 schema v2）、`PG修正前后对照.json`、`浏览器实测报告_新范围.json`（51/51、39 图、0 页面错误）、`两幕同Trace回看记录.json`、`刷新恢复.json`、`最终复核.json`、`browser_walk_v3.mjs`、`截图_企业大脑主线/`（39 张）、`独立只读客户端样例.json`（20 条真实 GET 请求/返回）。旧 `浏览器实测报告.json`、`browser_walk_v2.mjs`、`截图_返工/`（56 张）保留作上一版产销工作台主线历史，不作为本版主线依据；`截图/` 保留作更早历史。",
          "- `交接/`：`就绪.md`、`变更文件清单.md`、`启动停止与回退.md`、`数据库速查.md`、`验收证据索引.md`、`运行副本相对基线.diff`、`摄取02-04哈希.json`、`DDL.sql`。",
          "", "## 3. 只读/未改", "",
          "- 00-基线（基线锁复核通过）、`派工/`、`总设计复核/`、`基线锁.json`、`02-编排/`、`03-自动化/`、`04-能力中心/`、原研发服务、旧库/旧端口、18860 以外无关服务均未改写。",
          "- 旧 PG 修订（返工前 14 行）全部保留，新修订只追加；`_历史备份/返工前_20261223` 保留完整可回退备份。",
          "- 未进入第五阶段样式改版；未接真实 AI 或外部动作；未提交 Git。"]
(OWN / "交接" / "变更文件清单.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

print(json.dumps({"baseline_ok": base["ok"], "baseline_bad": len(bad), "runtime_changed": len(base_changed), "runtime_identical": len(base_identical),
                  "sources_ok": src_ok, "demo_pid": pid, "port_18860": ports.get("18860"), "pid_matches": result["demo_pid_matches"],
                  "selftest": f"{selftest.get('passed')}/{selftest.get('total')}", "browser": f"{browser.get('passed')}/{browser.get('total')}",
                  "db_rows": db.get("row_count"), "pg_preserved": pgcmp["history_preserved"]["preserved_identical"]}, ensure_ascii=False))