# -*- coding: utf-8 -*-
"""独立只读 PG 回查（不走演示服务的 pg_store，直连 psycopg 并强制只读事务）。"""
import json
import sys
from pathlib import Path

import psycopg

SECRET = Path(r"C:\sjw-agent-studio\企业AI大脑-本机运行\pg27\secret\app_role_pw.txt")


def verify(out_path=None):
    pw = SECRET.read_text(encoding="utf-8").strip()
    conn = psycopg.connect(
        host="127.0.0.1", port=55434, user="eb_app", password=pw,
        dbname="enterprise_brain_supply_demo_v1", connect_timeout=8,
        application_name="independent-pg-verify",
        options="-c default_transaction_read_only=on",
    )
    try:
        with conn.cursor() as cur:
            cur.execute("show transaction_read_only")
            ro = cur.fetchone()[0]
            cur.execute("select current_database(), current_user")
            db, user = cur.fetchone()
            cur.execute("select count(*) from public.strategy_entries_ztt")
            total = int(cur.fetchone()[0])
            cur.execute(
                "select strategy_id, revision_no, scene, role, subject_code, plant, active, status, source, updated_at, strategy, payload_json "
                "from public.strategy_entries_ztt where active=1 and is_deleted=0 order by strategy_id"
            )
            actives = []
            for r in cur.fetchall():
                pj_text = r[11]
                parsed = json.loads(pj_text)
                stext = r[10] or ""
                actives.append({
                    "strategy_id": r[0], "revision_no": r[1], "scene": r[2], "role": r[3],
                    "subject_code": r[4], "plant": r[5], "active": r[6], "status": r[7],
                    "source": r[8], "updated_at": str(r[9]),
                    "strategy_excerpt": stext[:500],
                    "strategy_full_len": len(stext),
                    "has_w40_43": ("W40" in stext and "W43" in stext),
                    "has_w42_45": ("W42" in stext and "W45" in stext),
                    "has_200": ("200" in stext),
                    "mentions_w46_promo_positive": ("W46 促销" in stext and "无 W46 促销" not in stext and "未命中 W46 促销" not in stext),
                    "payload_json_valid": isinstance(parsed, dict),
                    "payload_schema_version": parsed.get("schema_version"),
                    "payload_channel": parsed.get("publish_channel"),
                    "payload_cobuild_brief": (parsed.get("cobuild_brief") or "")[:160],
                })
            cur.execute(
                "select strategy_id, count(*), min(revision_no), max(revision_no) from public.strategy_entries_ztt group by strategy_id order by strategy_id"
            )
            rev_hist = [{"strategy_id": r[0], "count": int(r[1]), "min_rev": r[2], "max_rev": r[3]} for r in cur.fetchall()]
        result = {
            "ok": True, "transaction_read_only": ro, "database": db, "user": user,
            "total_rows": total, "active_rows": actives, "revision_history": rev_hist,
        }
    finally:
        conn.close()
    if out_path:
        Path(out_path).write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return result


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else None
    r = verify(out)
    print(json.dumps({"ok": r["ok"], "total_rows": r["total_rows"], "active": [(a["strategy_id"], a["revision_no"], a["role"], a["has_w40_43"], a["has_w42_45"], a["has_200"]) for a in r["active_rows"]]}, ensure_ascii=False))
