# -*- coding: utf-8 -*-
"""独立只读客户端核对（只读事务，不输出凭据）：
- 以受限角色 eb_app 连接独立演示库；确认非超级用户；
- 只查询 public.strategy_entries_ztt：26 列、主键、唯一约束、行数、各策略修订/active；不写库。"""
import json, sys, pathlib, datetime
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import pg_store

out = {"generated_at": datetime.datetime.now().isoformat(timespec="seconds"), "role": "eb_app", "database": pg_store.DBNAME, "host": f"{pg_store.HOST}:{pg_store.PORT}"}
conn = pg_store.connect(readonly=True)
try:
    with conn.cursor() as cur:
        cur.execute("select current_user, current_database(), (select rolsuper from pg_roles where rolname=current_user), (select count(*) from pg_tables where schemaname='public')")
        u, db, superuser, pubtables = cur.fetchone()
        out.update({"current_user": u, "current_database": db, "is_superuser": bool(superuser), "public_table_count": int(pubtables)})
        cur.execute("select column_name, data_type, is_nullable from information_schema.columns where table_schema='public' and table_name='strategy_entries_ztt' order by ordinal_position")
        cols = cur.fetchall()
        out["columns_count"] = len(cols)
        out["columns"] = [{"name": c[0], "type": c[1], "nullable": c[2]} for c in cols]
        cur.execute("select count(*) from public.strategy_entries_ztt")
        out["row_count"] = int(cur.fetchone()[0])
        cur.execute("select count(*) from public.strategy_entries_ztt where active=1")
        out["active_rows"] = int(cur.fetchone()[0])
        cur.execute("select count(*) from public.strategy_entries_ztt where supplier='OEM合作工厂C'")
        out["supplier_filled_rows"] = int(cur.fetchone()[0])
        cur.execute("select strategy_id, revision_no, active, source, status, length(strategy), payload_json::jsonb ? 'plan_version', payload_json::jsonb ->> 'schema_version' from public.strategy_entries_ztt order by strategy_id, revision_no")
        out["revisions"] = [{"strategy_id": r[0], "revision_no": r[1], "active": r[2], "source": r[3], "status": r[4], "strategy_chars": r[5], "has_plan_version": r[6], "schema_version": int(r[7]) if r[7] and str(r[7]).isdigit() else None} for r in cur.fetchall()]
        cur.execute("select source, count(*) from public.strategy_entries_ztt group by source order by source")
        out["rows_by_source"] = [{"source": r[0], "count": int(r[1])} for r in cur.fetchall()]
        cur.execute("select strategy_id, revision_no, source, active from public.strategy_entries_ztt where active=1 order by strategy_id")
        out["active_revisions"] = [{"strategy_id": r[0], "revision_no": r[1], "source": r[2], "active": r[3]} for r in cur.fetchall()]
        cur.execute("select strategy_id, source, count(*), min(revision_no), max(revision_no), count(*) filter (where active=1) from public.strategy_entries_ztt group by strategy_id, source order by strategy_id, source")
        out["by_strategy_source"] = [{"strategy_id": r[0], "source": r[1], "count": r[2], "min_revision": r[3], "max_revision": r[4], "active_count": r[5]} for r in cur.fetchall()]
        cur.execute("select count(*) from public.strategy_entries_ztt where (payload_json::jsonb ->> 'schema_version')::int >= 2")
        out["schema_v2_rows"] = int(cur.fetchone()[0])
        cur.execute("select count(*) from public.strategy_entries_ztt where source='demo_seed_playback' and active=1 and (payload_json::jsonb ->> 'schema_version')::int >= 2")
        out["active_seed_v2_rows"] = int(cur.fetchone()[0])
        cur.execute("select conname, contype, pg_get_constraintdef(oid) from pg_constraint where conrelid='public.strategy_entries_ztt'::regclass order by contype, conname")
        out["constraints"] = [{"name": c[0], "type": c[1], "def": c[2]} for c in cur.fetchall()]
finally:
    conn.close()
root = pathlib.Path(__file__).resolve().parent.parent
(root / "验收证据").mkdir(parents=True, exist_ok=True)
(root / "验收证据" / "DB只读证据.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({"current_user": out["current_user"], "is_superuser": out["is_superuser"], "public_table_count": out["public_table_count"], "columns_count": out["columns_count"], "row_count": out["row_count"], "active_rows": out["active_rows"], "revisions": len(out["revisions"])}, ensure_ascii=False))