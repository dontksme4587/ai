# -*- coding: utf-8 -*-
import json
import shutil
import subprocess
import time
import urllib.request
from pathlib import Path

WORK = Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\01-大脑与集成")
BAT_DIR = WORK
PY = r"C:\sjw-agent-studio\企业AI大脑-并行实施\研发库27-20261215-v1\A\.venv\Scripts\python.exe"
BRAIN_DIR = WORK / "隔离数据" / "brain_clean_v1"
assert str(BRAIN_DIR).startswith(str(WORK) + "\\") and BRAIN_DIR.name == "brain_clean_v1"


def protected_snapshot():
    out = {}
    for pid in (2560, 1492, 20712):
        r = subprocess.run(["powershell", "-NoProfile", "-Command",
                            f"(Get-Process -Id {pid} -ErrorAction SilentlyContinue) -ne $null"],
                           capture_output=True, text=True)
        out[f"pid_{pid}_alive"] = "True" in r.stdout
    r = subprocess.run(["powershell", "-NoProfile", "-Command",
                        "(Get-NetTCPConnection -State Listen | Where-Object {$_.LocalPort -in 18600,18601,18602,18603,18604,18605,18632,55434} | Select-Object -ExpandProperty LocalPort -Unique | Sort-Object) -join ','"],
                       capture_output=True, text=True)
    out["protected_listening_ports"] = r.stdout.strip()
    return out


def run_bat(name, timeout=180):
    t0 = time.time()
    p = subprocess.Popen([str(BAT_DIR / name)], cwd=str(BAT_DIR),
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    rc = p.wait(timeout=timeout)
    return rc, round(time.time() - t0, 2)


report = {"before_stop_protected": protected_snapshot()}
report["stop1"] = run_bat("停止演示.bat")
time.sleep(3)
report["after_stop_protected"] = protected_snapshot()
report["brain_dir_existed"] = BRAIN_DIR.exists()
removed = []
if BRAIN_DIR.exists():
    for child in BRAIN_DIR.iterdir():
        removed.append(child.name)
        if child.is_dir():
            shutil.rmtree(child, ignore_errors=True)
        else:
            child.unlink(missing_ok=True)
report["brain_dir_cleared_items"] = removed

report["start1"] = run_bat("启动演示.bat", timeout=280)
# 等待内部 18869 种子导入完成（demo_server 后台线程异步导入约 9 秒）
seed_deadline = time.time() + 90
health = {}
while time.time() < seed_deadline:
    try:
        with urllib.request.urlopen("http://127.0.0.1:18860/demo/v1/health", timeout=5) as resp:
            health = json.loads(resp.read().decode("utf-8"))
        if health.get("ok") and health.get("brain_seeded"):
            break
    except Exception:
        pass
    time.sleep(2)
report["health"] = health

with urllib.request.urlopen("http://127.0.0.1:18861/api/v2/groups", timeout=10) as resp:
    groups = json.loads(resp.read().decode("utf-8"))
report["groups_after_clean_reseed"] = groups

with urllib.request.urlopen("http://127.0.0.1:18861/api/models", timeout=10) as resp:
    ms = json.loads(resp.read().decode("utf-8"))
report["biz_model_m6"] = [(r[0], r[6]) for r in ms["state"]["models"]]
report["final_protected"] = protected_snapshot()
report["18860_status"] = None
with urllib.request.urlopen("http://127.0.0.1:18860/", timeout=5) as resp:
    report["18860_status"] = resp.status

out = WORK / "验收证据" / "v4" / "clean_brain_restart_report.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({k: v for k, v in report.items() if k != "groups_after_clean_reseed"}, ensure_ascii=False, indent=2))
