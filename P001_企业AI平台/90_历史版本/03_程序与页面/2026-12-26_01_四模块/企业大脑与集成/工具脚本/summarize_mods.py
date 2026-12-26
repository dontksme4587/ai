# -*- coding: utf-8 -*-
import difflib, hashlib, json
from pathlib import Path

BASE = Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\00-基线")
CUR = Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\01-大脑与集成\运行副本")
mods = [
 "index.html", "shared.js", "site/auto/assets/real-runs.js", "site/auto/index.html",
 "site/brain/assets/dataobject.js", "site/brain/assets/kg.js", "site/brain/assets/nav8.js",
 "site/brain/数据对象管理.html", "site/flow/app.js", "site/flow/index.html",
 "site/policy/assets/policy-v01.js", "site/policy/index.html", "site/policy/数据接入页.html",
 "site/policy/策略共建页.html", "site/ucc/assets/ui-joint-trace.js",
 "site/ucc/assets/ui-real-trace.js", "site/ucc/index.html"
]
out = []
for rel in mods:
    a = (BASE / rel).read_text(encoding="utf-8", errors="ignore").splitlines()
    b = (CUR / rel).read_text(encoding="utf-8", errors="ignore").splitlines()
    d = list(difflib.unified_diff(a, b, n=0))
    plus = [x[1:] for x in d if x.startswith("+") and not x.startswith("+++")]
    minus = [x[1:] for x in d if x.startswith("-") and not x.startswith("---")]
    out.append({"rel": rel, "plus_n": len(plus), "minus_n": len(minus), "sample_plus": plus[:14], "sample_minus": minus[:8]})
print(json.dumps(out, ensure_ascii=False, indent=1))
