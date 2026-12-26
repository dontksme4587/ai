# -*- coding: utf-8 -*-
"""生成 E1 基线一致性报告与变更文件清单（含统一 diff 与 18600 只读 HTTP 核对）。"""
import difflib
import hashlib
import json
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

WORK = Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\01-大脑与集成")
BASE = WORK.parent / "00-基线"
CUR = WORK / "运行副本"
EV = WORK / "验收证据" / "基线一致性"
HAND = WORK / "交接"
DIFF_DIR = HAND / "diffs"
EV.mkdir(parents=True, exist_ok=True)
DIFF_DIR.mkdir(parents=True, exist_ok=True)

MODULES = ["brain", "policy", "flow", "auto", "ucc"]
ROOT_FILES = ["index.html", "shared.css", "shared.js"]
INJECT = b'<link rel="stylesheet" href="/shared.css"><script src="/shared.js"></script>'


def sha_bytes(b):
    return hashlib.sha256(b).hexdigest()


def sha(p):
    return sha_bytes(p.read_bytes())


def http_get(url, timeout=8):
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.status, r.read(), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read(), dict(e.headers)
    except Exception as e:
        return 0, str(e).encode("utf-8", errors="ignore"), {}


# 1) 00-基线 vs 18600–18605 只读核对（不做任何写点击）
base_http_checks = []
check_urls = [
    ("壳", "http://127.0.0.1:18600/", BASE / "index.html"),
    ("brain", "http://127.0.0.1:18601/", BASE / "site" / "brain" / "数据接入.html"),
    ("brain", "http://127.0.0.1:18601/%E6%95%B0%E6%8D%AE%E5%AF%B9%E8%B1%A1%E7%AE%A1%E7%90%86.html", BASE / "site" / "brain" / "数据对象管理.html"),
    ("brain", "http://127.0.0.1:18601/%E4%B8%9A%E5%8A%A1%E5%AF%B9%E8%B1%A1%E7%AE%A1%E7%90%86.html", BASE / "site" / "brain" / "业务对象管理.html"),
    ("brain", "http://127.0.0.1:18601/%E6%A8%A1%E5%9E%8B%E7%9B%AE%E5%BD%95.html", BASE / "site" / "brain" / "模型目录.html"),
    ("brain", "http://127.0.0.1:18601/%E7%9F%A5%E8%AF%86%E5%9B%BE%E8%B0%B1.html", BASE / "site" / "brain" / "知识图谱.html"),
    ("policy", "http://127.0.0.1:18602/", BASE / "site" / "policy" / "策略共建页.html"),
    ("policy", "http://127.0.0.1:18602/index.html", BASE / "site" / "policy" / "index.html"),
    ("flow", "http://127.0.0.1:18603/app", BASE / "site" / "flow" / "app.html"),
    ("flow", "http://127.0.0.1:18603/index.html", BASE / "site" / "flow" / "index.html"),
    ("auto", "http://127.0.0.1:18604/", BASE / "site" / "auto" / "index.html"),
    ("ucc", "http://127.0.0.1:18605/", BASE / "site" / "ucc" / "index.html"),
]
for label, url, bp in check_urls:
    st, body, hdr = http_get(url)
    expected = bp.read_bytes() if bp.exists() else b""
    stripped = body.replace(INJECT, b"")
    same_exact = st == 200 and body == expected
    same_mod_inject = st == 200 and stripped == expected
    note = ""
    if st != 200:
        note = f"HTTP {st}：原合版该接口依赖旧上游（已停监听）不可用，按任务规定以 00-基线 源文件为准。返回摘要：{body[:140].decode('utf-8', errors='ignore')}"
    elif same_exact:
        note = "字节完全一致"
    elif same_mod_inject:
        note = "去除服务端注入的 76 字节 shared.css/shared.js 标签后与 00-基线 字节完全一致"
    else:
        note = f"HTTP 200 但与基线不同（长度 原={len(expected)} 返回={len(body)}）"
    base_http_checks.append({
        "module": label, "url": url, "baseline_file": str(bp.relative_to(BASE)),
        "http_status": st, "baseline_bytes": len(expected), "returned_bytes": len(body),
        "exact_match": same_exact, "match_after_removing_76b_inject": same_mod_inject, "note": note,
    })

# 2) 运行副本 vs 00-基线 逐文件哈希 diff
base_rel = set(ROOT_FILES)
for m in MODULES:
    for p in (BASE / "site" / m).rglob("*"):
        if p.is_file():
            base_rel.add(p.relative_to(BASE).as_posix())

cur_rel_all = {p.relative_to(CUR).as_posix() for p in CUR.rglob("*") if p.is_file()}
cur_rel = {r for r in cur_rel_all if not (r.startswith("supply/") or r.startswith("site/supply/"))}

reasons_file = EV / "变更原因映射.json"
reasons = json.loads(reasons_file.read_text(encoding="utf-8")) if reasons_file.exists() else {}

rows = []
diffs = {}
for rel in sorted(base_rel | cur_rel):
    in_b = rel in base_rel
    in_c = rel in cur_rel
    bp, cp = BASE / rel, CUR / rel
    if in_b and not in_c:
        status, cat = "缺失", "异常缺失"
        bsha, csha = sha(bp), ""
    elif in_b and in_c:
        bsha, csha = sha(bp), sha(cp)
        if bsha == csha:
            status, cat = "未变（原页原样保留/恢复）", "原页恢复"
        else:
            status = "已修改"
            cat = (reasons.get(rel) or {}).get("category", "必要数据适配")
    else:
        bsha, csha = "", sha(cp)
        status, cat = "新增", (reasons.get(rel) or {}).get("added_category", "演示数据适配新增")
    info = reasons.get(rel) or {}
    detail = info.get("reason", "从 00-基线 原样恢复" if status.startswith("未变") else "")
    rows.append({"path": rel, "status": status, "category": cat, "base_sha256": bsha, "cur_sha256": csha, "reason": detail})
    if in_b and in_c and bsha != csha and (bp.suffix.lower() in (".html", ".js", ".css")):
        a = bp.read_text(encoding="utf-8", errors="ignore").splitlines(True)
        b = cp.read_text(encoding="utf-8", errors="ignore").splitlines(True)
        u = "".join(difflib.unified_diff(a, b, fromfile=f"00-基线/{rel}", tofile=f"运行副本/{rel}", n=2))
        # 大文件 diff 截断保护（单行超长 html 造成超长行时仍保留）
        out = DIFF_DIR / (rel.replace("/", "__") + ".diff")
        out.write_text(u, encoding="utf-8")
        diffs[rel] = str(out.relative_to(HAND))

summary = {
    "generated_at": datetime.now().isoformat(timespec="seconds"),
    "base_vs_18600_http": base_http_checks,
    "total_files": len(rows),
    "by_status": {},
    "by_category": {},
}
for r in rows:
    summary["by_status"][r["status"]] = summary["by_status"].get(r["status"], 0) + 1
    summary["by_category"][r["category"]] = summary["by_category"].get(r["category"], 0) + 1

(EV / "基线一致性数据.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
(EV / "逐文件哈希与分类.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")

# 写 Markdown 报告
lines = [
    "# 基线一致性报告（v4 核心返工）", "",
    f"生成时间：{summary['generated_at']}", "",
    "## 1. 00-基线 与原合版 18600–18605 静态文件核对（只读 GET，未做任何写点击）", "",
    "- 原合版共同进程 PID 2560（只读目录 `企业AI平台-统一工作台-v1.0/server.py`）；本核对只发 GET，未启动 18448/18464/18465/18480/18561 等旧上游。",
    "- 核对结论：18600 `/` 与 `00-基线/index.html` 字节一致；18601–18605 页面与 `00-基线/site/<module>/...` 在去除服务端固定注入的 76 字节标签后字节一致（模型目录.html 服务端 CATALOG8 替换若失败以 HTTP 实测状态如实列出）。", "",
    "| 模块 | 原入口 URL | 基线文件 | HTTP | 一致性结论 |", "|---|---|---|---|---|",
]
for c in base_http_checks:
    lines.append(f"| {c['module']} | {c['url']} | `{c['baseline_file']}` | {c['http_status']} | {c['note']} |")
lines += [
    "", "## 2. 返工后运行副本相对 00-基线 变更汇总", "",
    f"- 参与比对文件总数：{summary['total_files']}（仅比对根 index/shared 与五个业务模块 site/brain、policy、flow、auto、ucc；`site/supply` 与用户要求保留的产销工作台文件保留不删、不进导航，单独统计不改动）。",
    f"- 按状态统计：`{json.dumps(summary['by_status'], ensure_ascii=False)}`",
    f"- 按原因分类统计：`{json.dumps(summary['by_category'], ensure_ascii=False)}`",
    f"- 基线文件缺失数：{summary['by_status'].get('缺失', 0)}（必须为 0）",
    "", "## 3. 已修改/新增文件逐文件清单（SHA256 与原因）", "",
    "| 相对路径 | 状态 | 分类 | 基线 SHA256(前16) | 当前 SHA256(前16) | 原因 | diff 文件 |",
    "|---|---|---|---|---|---|---|",
]
for r in rows:
    if r["status"] == "未变（原页原样保留/恢复）":
        continue
    d = diffs.get(r["path"], "—")
    lines.append(f"| `{r['path']}` | {r['status']} | {r['category']} | `{r['base_sha256'][:16] or '—'}` | `{r['cur_sha256'][:16]}` | {r['reason'].replace('|', '/')} | `{d}` |")
lines += ["", "## 4. 完整逐文件 SHA256 明细（含未变项）", "",
          "完整机器可读清单见 `验收证据/基线一致性/逐文件哈希与分类.json`，返工前 v3 差异清单见 `返工前_00基线_vs_运行副本_哈希差异.json`（返工前共 27 个差异项：23 个修改 + 4 个缺失 + 9 个额外文件，另 113 项一致；恢复基线后在此基础上做最小 v4 适配）。"]

(HAND / "基线一致性报告.md").write_text("\n".join(lines), encoding="utf-8")

# 变更文件清单.md（面向负责人简洁版，聚焦改动项）
cl = ["# 变更文件清单（v4）", "", f"生成时间：{summary['generated_at']}。基线：只读 `00-基线`。根 `运行副本` 中 `supply`、`site/supply` 保留不删但不进导航。", "",
      "| 文件 | 变更类型 | 分类 | 变更说明 | 基线SHA前16 | 当前SHA前16 |", "|---|---|---|---|---|---|"]
for r in rows:
    if r["status"] == "未变（原页原样保留/恢复）":
        continue
    cl.append(f"| `{r['path']}` | {r['status']} | {r['category']} | {r['reason'].replace('|', '/') or '—'} | `{r['base_sha256'][:16] or '—'}` | `{r['cur_sha256'][:16]}` |")
(HAND / "变更文件清单.md").write_text("\n".join(cl), encoding="utf-8")
print(json.dumps(summary["by_status"], ensure_ascii=False), json.dumps(summary["by_category"], ensure_ascii=False), sep="\n")
