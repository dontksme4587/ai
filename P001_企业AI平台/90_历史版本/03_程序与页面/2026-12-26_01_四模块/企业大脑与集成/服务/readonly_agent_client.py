# -*- coding: utf-8 -*-
"""独立只读客户端：模拟其他 Agent 调用 GET /demo/v1/strategy 读取两场景×销售/计划两种用途。
只发 HTTP GET，不写会话、不写 PG、不接触数据库凭据；保存请求与返回原样样例供总设计复核。
用法：python readonly_agent_client.py --label actA_enabled --scenario promo --week 2026-W46 [--roles sales,planning]
"""
import json, argparse, urllib.request, urllib.parse, urllib.error, datetime, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "验收证据" / "独立只读客户端样例.json"
BASE = "http://127.0.0.1:18860"

def get_json(url):
    req = urllib.request.Request(url, method="GET", headers={"Accept": "application/json", "User-Agent": "independent-readonly-agent/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, dict(r.headers), json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode("utf-8"))
        except Exception:
            body = {"raw": str(e)}
        return e.code, dict(e.headers), body

def load_calls():
    if OUT.exists():
        try:
            d = json.loads(OUT.read_text(encoding="utf-8"))
            if isinstance(d, dict) and isinstance(d.get("calls"), list):
                return d
        except Exception:
            pass
    return {"generated_at": None, "note": "独立只读客户端（模拟其他 Agent）：仅 GET /demo/v1/strategy，不写会话/PG，不返回数据库凭据；用于核对启用新修订后与重置后的策略正文，不新建业务页面。", "endpoint": "/demo/v1/strategy", "calls": []}

def summarize(body):
    if not isinstance(body, dict):
        return {}
    p = body.get("payload") or {}
    ex = p.get("example_result") or {}
    return {k: body.get(k) for k in ["ok", "matched", "blocked", "code", "reason", "scenario", "role", "week_label", "read_only", "strategy_id", "revision_no", "source", "active", "status", "effective_at", "expires_at", "history_count", "projection_note"] if k in body} | {
        "schema_version": p.get("schema_version"),
        "plan_version": p.get("plan_version") or body.get("plan_version"),
        "scope_weeks_first_last": [p.get("scope_weeks", [None])[0], p.get("scope_weeks", [None])[-1]] if p.get("scope_weeks") else None,
        "activity_rule": p.get("activity_rule"),
        "example_result": ex,
        "strategy": body.get("strategy"),
    }

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--label", required=True)
    ap.add_argument("--scenario", default="promo")
    ap.add_argument("--week", default="")
    ap.add_argument("--roles", default="sales,planning")
    a = ap.parse_args()
    doc = load_calls()
    st_code, _, st = get_json(BASE + "/demo/v1/state")
    scs = ["promo", "trial"] if a.scenario == "all" else [a.scenario]
    for sc in scs:
        for role in [x.strip() for x in a.roles.split(",") if x.strip()]:
            q = {"scenario": sc, "role": role}
            if a.week:
                q["week"] = a.week
            path = "/demo/v1/strategy?" + urllib.parse.urlencode(q)
            code, hdr, body = get_json(BASE + path)
            entry = {
                "label": a.label,
                "at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
                "caller": "independent-readonly-client (模拟其他 Agent，不是前端页面)",
                "request": {"method": "GET", "url": BASE + path, "path": path, "headers": {"Accept": "application/json", "User-Agent": "independent-readonly-agent/1.0"}},
                "observed_session": {"clock": st.get("clock"), "clock_week": st.get("clock_week"), "experience_mode": st.get("experience_mode"), "scenario": st.get("scenario"), "revision": st.get("revision"), "real_now": st.get("real_now")},
                "response": {"status": code, "content_type": hdr.get("Content-Type"), "body": body},
                "summary": summarize(body),
            }
            doc["calls"].append(entry)
            print(json.dumps({"label": a.label, "scenario": sc, "role": role, "status": code, "strategy_id": body.get("strategy_id"), "revision_no": body.get("revision_no"), "source": body.get("source"), "schema": (body.get("payload") or {}).get("schema_version"), "blocked": body.get("blocked"), "code": body.get("code")}, ensure_ascii=False))
    doc["generated_at"] = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
    doc["request_count"] = len(doc["calls"])
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")

if __name__ == "__main__":
    main()