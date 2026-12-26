# -*- coding: utf-8 -*-
import hashlib
import json
import time
from pathlib import Path

ROOT = Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0")
W = ROOT / "01-大脑与集成"
backup_ts = time.mktime(time.strptime("2026-12-23 21:38:00", "%Y-%m-%d %H:%M:%S"))

# 1) 00-基线 在返工开始后是否有文件被改写（LastWriteTime 检查）
modified_base = []
for p in (ROOT / "00-基线").rglob("*"):
    if p.is_file() and p.stat().st_mtime > backup_ts:
        modified_base.append(str(p))
print("00-基线 mtime > backup_ts count:", len(modified_base), modified_base[:10])

# 2) 运行副本 中当前相对 00-基线 的新增/修改/缺失统计
BASE = ROOT / "00-基线"
CUR = W / "运行副本"
base_rel = {"index.html", "shared.css", "shared.js"}
for m in ["brain", "policy", "flow", "auto", "ucc"]:
    for p in (BASE / "site" / m).rglob("*"):
        if p.is_file():
            base_rel.add(p.relative_to(BASE).as_posix())
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
mod, add, miss, same = [], [], [], 0
for rel in sorted(base_rel):
    bp, cp = BASE / rel, CUR / rel
    if not cp.exists():
        miss.append(rel)
    elif sha(bp) != sha(cp):
        mod.append(rel)
    else:
        same += 1
for p in CUR.rglob("*"):
    if p.is_file():
        rel = p.relative_to(CUR).as_posix()
        if rel not in base_rel:
            add.append(rel)
print("modified:", len(mod))
for x in mod: print("  M", x)
print("added:", len(add))
for x in add: print("  A", x)
print("missing:", miss)
print("same:", same)
