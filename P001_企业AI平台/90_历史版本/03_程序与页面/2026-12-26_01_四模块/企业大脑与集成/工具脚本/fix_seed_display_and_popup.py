# -*- coding: utf-8 -*-
from pathlib import Path
import subprocess

WORK = Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\01-大脑与集成")

sb = WORK / "服务" / "seed_brain.py"
t = sb.read_text(encoding="utf-8")
helper_start = t.index("def _ensure_model_metric_labels(")
helper_end = t.index("def seed_if_needed(", helper_start)
t = t[:helper_start] + t[helper_end:]
lines = [ln for ln in t.splitlines(keepends=True) if ln.strip() != "_ensure_model_metric_labels(base_url, trace)"]
t = "".join(lines)
assert "_ensure_model_metric_labels" not in t
sb.write_text(t, encoding="utf-8")
print("seed_brain.py reverted cleanly")

dsvc = WORK / "服务" / "demo_server.py"
dt = dsvc.read_text(encoding="utf-8")
old_proxy = '''        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.read(), r.headers.get("Content-Type", "application/json; charset=utf-8")'''
new_proxy = '''        with urllib.request.urlopen(req, timeout=60) as r:
            payload = r.read()
            ctype = r.headers.get("Content-Type", "application/json; charset=utf-8")
            # 仅对返回给浏览器的 GET /api/models 响应补充卡片展示用的绑定指标名称字段 r[6]，
            # 不修改已发布模型版本内容、不写库（v1.2 已发布行 PUT 会拒绝）。
            if method.upper() == "GET" and path_with_query.split("?", 1)[0] == "/api/models":
                try:
                    ms = json.loads(payload.decode("utf-8"))
                    changed = False
                    for row in ((ms.get("state") or {}).get("models") or []):
                        if isinstance(row, list) and len(row) > 15 and not row[6]:
                            binds = (row[15] or {}).get("bindings") or []
                            names = [str(b.get("name") or b.get("title") or "").strip() for b in binds]
                            names = [n for n in names if n]
                            if names:
                                row[6] = "、".join(names)
                                changed = True
                    if changed:
                        payload = json.dumps(ms, ensure_ascii=False).encode("utf-8")
                except Exception:
                    pass
            return r.status, payload, ctype'''
assert dt.count(old_proxy) == 1
dt = dt.replace(old_proxy, new_proxy, 1)
dsvc.write_text(dt, encoding="utf-8")
print("demo_server.py proxy_brain display enrichment added")

wl = WORK / "工具脚本" / "write_launchers.py"
wt = wl.read_text(encoding="utf-8")
old_mb = '''        Add-Type -AssemblyName System.Windows.Forms
        [void][System.Windows.Forms.MessageBox]::Show("产销演示启动失败：`n$msg`n`n详细日志见 服务\\logs\\ 目录。", "启动演示失败", 'OK', 'Error')'''
new_mb = '''        # 8 秒自动关闭的非阻塞提示窗，避免无人值守或脚本调用时永久等待点击
        $ws = New-Object -ComObject WScript.Shell
        [void]$ws.Popup("产销演示启动失败：$msg。详细日志见 服务\\logs\\ 目录（本提示 8 秒后自动关闭）。", 8, "启动演示失败", 48)'''
assert wt.count(old_mb) == 1
wt = wt.replace(old_mb, new_mb, 1)
wl.write_text(wt, encoding="utf-8")
subprocess.run([str(WORK / "..")], timeout=0) if False else None
print("write_launchers.py popup patched")
