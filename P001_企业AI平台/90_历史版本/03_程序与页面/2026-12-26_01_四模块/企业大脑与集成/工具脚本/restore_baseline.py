import hashlib, json, shutil
from pathlib import Path

proj = Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0")
base = proj / "00-基线"
work = proj / "01-大脑与集成"
cur = work / "运行副本"
ev = work / "验收证据" / "基线一致性"
ev.mkdir(parents=True, exist_ok=True)

MODULES = ["brain", "policy", "flow", "auto", "ucc"]
root_files = ["index.html", "shared.css", "shared.js"]

def sha(p: Path):
    return hashlib.sha256(p.read_bytes()).hexdigest()

base_rel = set()
for rf in root_files:
    base_rel.add(rf)
for m in MODULES:
    for p in (base / "site" / m).rglob("*"):
        if p.is_file():
            base_rel.add(p.relative_to(base).as_posix())

cur_rel = set()
for p in cur.rglob("*"):
    if p.is_file():
        r = p.relative_to(cur).as_posix()
        # supply 目录保留不纳入模块恢复范围
        if r == "supply" or r.startswith("supply/") or r.startswith("site/supply/"):
            continue
        cur_rel.add(r)

before = {"generated_at": __import__("datetime").datetime.now().isoformat(), "modified": [], "missing": [], "same": [], "extra_in_modules_or_root": [], "preserved_supply_files_count": len(list((cur/"supply").rglob("*"))) if (cur/"supply").exists() else 0}
for rel in sorted(base_rel):
    bp = base / rel
    cp = cur / rel
    if not cp.exists():
        before["missing"].append({"path": rel, "base_sha256": sha(bp), "size": bp.stat().st_size})
    elif sha(bp) != sha(cp):
        before["modified"].append({"path": rel, "base_sha256": sha(bp), "cur_sha256": sha(cp), "base_size": bp.stat().st_size, "cur_size": cp.stat().st_size})
    else:
        before["same"].append(rel)
for rel in sorted(cur_rel - base_rel):
    before["extra_in_modules_or_root"].append({"path": rel, "cur_sha256": sha(cur/rel), "size": (cur/rel).stat().st_size})

(ev / "返工前_00基线_vs_运行副本_哈希差异.json").write_text(json.dumps(before, ensure_ascii=False, indent=2), encoding="utf-8")

# 恢复：从 00-基线 复制覆盖原文件；v3 注入的额外文件移除（完整副本已在回退备份中）
restored = 0
for rel in sorted(base_rel):
    dst = cur / rel
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(base / rel, dst)
    restored += 1
removed = []
for item in before["extra_in_modules_or_root"]:
    rel = item["path"]
    # 仅清理非 supply 的额外文件（cur_rel 已排除 supply）
    p = cur / rel
    if p.exists() and p.is_file():
        p.unlink()
        removed.append(rel)
# 清理空目录（不动 supply）
for m in MODULES:
    for d in sorted((cur / "site" / m).rglob("*"), reverse=True):
        if d.is_dir() and not any(d.iterdir()):
            d.rmdir()

summary = {"restored_files": restored, "removed_extra_count": len(removed), "removed_extra": removed,
           "before_modified_count": len(before["modified"]), "before_missing_count": len(before["missing"]),
           "before_same_count": len(before["same"])}
(ev / "基线恢复执行摘要.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({k: (len(v) if isinstance(v, list) else v) for k, v in summary.items()}, ensure_ascii=False))
print("modified list:", [x["path"] for x in before["modified"]])
print("missing list:", before["missing"])
print("removed extra:", removed)
