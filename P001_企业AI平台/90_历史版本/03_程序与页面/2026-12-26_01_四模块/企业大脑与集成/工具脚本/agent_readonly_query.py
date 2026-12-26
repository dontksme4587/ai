# -*- coding: utf-8 -*-
"""独立只读客户端：模拟其他 Agent 按 场景(scene) + 用途(role: sales/planning) 读取 PG 有效策略。
全程 default_transaction_read_only=on，仅发 SELECT，不写库；口令只入内存不回显。"""
import json
import sys
from pathlib import Path

import psycopg

PW_FILE = Path(r"C:\sjw-agent-studio\企业AI大脑-本机运行\pg27\secret\app_role_pw.txt")
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\01-大脑与集成\验收证据\v4\pg_agent_read_samples.json")

REQUESTS = [
    {"request_name": "双十一场景·计划用途（模拟排产/备料 Agent 读取）", "params": {"scene": "promo_rolling", "role": "planning"}},
    {"request_name": "双十一场景·销售用途（模拟销售/营销 Agent 读取）", "params": {"scene": "promo_rolling", "role": "sales"}},
    {"request_name": "试产场景·计划用途（模拟试产计划 Agent 读取）", "params": {"scene": "trial_rolling", "role": "planning"}},
    {"request_name": "试产场景·销售用途（模拟试产销售 Agent 读取）", "params": {"scene": "trial_rolling", "role": "sales"}},
]

SQL = ("SELECT strategy_id, revision_no, scene, role, subject_code, plant, active, status, source, updated_at, strategy, payload_json "
       "FROM public.strategy_entries_ztt WHERE active=1 AND is_deleted=0 AND scene=%s AND role=%s ORDER BY strategy_id")

pw = PW_FILE.read_text(encoding="utf-8").strip()
conn = psycopg.connect(
    host="127.0.0.1", port=55434, dbname="enterprise_brain_supply_demo_v1", user="eb_app", password=pw,
    options="-c default_transaction_read_only=on", connect_timeout=8,
)
out = {"client_mode": "independent_readonly_psycopg", "dsn_target": "127.0.0.1:55434/enterprise_brain_supply_demo_v1 user=eb_app", "queries": []}
with conn.cursor() as cur:
    cur.execute("select current_setting('transaction_read_only'), current_database(), current_user")
    ro, db, usr = cur.fetchone()
    out["transaction_read_only"] = ro
    out["database"] = db
    out["db_user"] = usr
    for q in REQUESTS:
        p = q["params"]
        cur.execute(SQL, (p["scene"], p["role"]))
        rows = []
        for r in cur.fetchall():
            payload = json.loads(r[11]) if r[11] else {}
            rows.append({
                "strategy_id": r[0], "revision_no": r[1], "scene": r[2], "role": r[3],
                "subject_code": r[4], "plant": r[5], "active": r[6], "status": r[7], "source": r[8],
                "updated_at": r[9].isoformat() if hasattr(r[9], "isoformat") else str(r[9]),
                "strategy": r[10], "strategy_chars": len(r[10] or ""),
                "payload_meta": {
                    "publish_channel": payload.get("publish_channel"),
                    "trace_id": payload.get("trace_id"),
                    "schema_version": payload.get("schema_version"),
                    "example_result": payload.get("example_result"),
                },
            })
        out["queries"].append({
            "request_name": q["request_name"],
            "request_sample": {"method": "SELECT (read-only SQL)", "sql": SQL, "params": p, "active_only": True},
            "response_sample": {"http_like_code": "200 OK (DB cursor)", "row_count": len(rows), "rows": rows},
        })
conn.close()
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({"ok": True, "transaction_read_only": out["transaction_read_only"], "counts": [q["response_sample"]["row_count"] for q in out["queries"]]}, ensure_ascii=False))
