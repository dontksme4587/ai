# -*- coding: utf-8 -*-
"""批2：独立演示库初始化/核验（不写入明文口令）。
管理员只用于建库；建表与运行只用受限角色 eb_app（非超级用户）。
"""
import json
import pathlib
import sys

import psycopg

HOST, PORT, CLUSTER = "127.0.0.1", 55434, "pg27-dev-20261215"
DBNAME = "enterprise_brain_supply_demo_v1"
SECRET = pathlib.Path(r"C:\sjw-agent-studio\企业AI大脑-本机运行\pg27\secret")
DDL = pathlib.Path(__file__).resolve().parents[1] / "交接" / "DDL.sql"
COLS = [
    ("entity_key", "text", "YES"), ("app_scope", "text", "YES"), ("strategy_id", "text", "YES"),
    ("revision_no", "integer", "YES"), ("title", "text", "YES"), ("scene", "text", "YES"),
    ("role", "text", "YES"), ("subject_type", "text", "YES"), ("subject_code", "text", "NO"),
    ("plant", "text", "NO"), ("vendor", "text", "NO"), ("supplier", "text", "NO"),
    ("priority", "integer", "YES"), ("status", "text", "YES"), ("active", "integer", "YES"),
    ("is_deleted", "integer", "YES"), ("valid_from", "text", "YES"), ("valid_to", "text", "NO"),
    ("strategy", "text", "YES"), ("source", "text", "YES"), ("ref", "text", "YES"),
    ("updated_by", "text", "YES"), ("updated_at", "text", "YES"), ("deleted_by", "text", "NO"),
    ("deleted_at", "text", "NO"), ("payload_json", "text", "YES"),
]


def pw(name):
    return (SECRET / name).read_text(encoding="utf-8").strip()


def identity(conn):
    with conn.cursor() as cur:
        cur.execute("select current_user,current_database(),current_setting('port'),current_setting('cluster_name'),current_setting('server_version')")
        r = cur.fetchone()
    return {"user": r[0], "database": r[1], "port": r[2], "cluster": r[3], "version": r[4]}


def main():
    admin = psycopg.connect(host=HOST, port=PORT, user="eb_admin", password=pw("initdb_admin_pw.txt"),
                            dbname="postgres", connect_timeout=10, autocommit=True)
    with admin.cursor() as cur:
        cur.execute("select pg_get_userbyid(datdba) from pg_database where datname=%s", (DBNAME,))
        row = cur.fetchone()
        if row is None:
            cur.execute("CREATE DATABASE enterprise_brain_supply_demo_v1 OWNER eb_app")
            created = True
        else:
            if row[0] != "eb_app":
                print(json.dumps({"ok": False, "error": "目标库已存在但归属不是 eb_app，冲突不覆盖", "owner": row[0]}, ensure_ascii=False))
                return 2
            created = False
    admin.close()

    app = psycopg.connect(host=HOST, port=PORT, user="eb_app", password=pw("app_role_pw.txt"),
                          dbname=DBNAME, connect_timeout=10, autocommit=True)
    me = identity(app)
    assert me["cluster"] == CLUSTER and me["user"] == "eb_app" and me["database"] == DBNAME
    with app.cursor() as cur:
        cur.execute("select to_regclass('public.strategy_entries_ztt')")
        existed = cur.fetchone()[0] is not None
        if existed:
            cur.execute("select pg_get_userbyid(relowner) from pg_class where oid='public.strategy_entries_ztt'::regclass")
            owner = cur.fetchone()[0]
            if owner != "eb_app":
                print(json.dumps({"ok": False, "error": "目标表已存在但归属不是 eb_app，冲突不覆盖", "owner": owner}, ensure_ascii=False))
                return 3
        else:
            cur.execute(DDL.read_text(encoding="utf-8"))
        cur.execute("""select column_name,data_type,is_nullable from information_schema.columns
                       where table_schema='public' and table_name='strategy_entries_ztt' order by ordinal_position""")
        cols = cur.fetchall()
        cur.execute("""select conname,contype from pg_constraint
                       where conrelid='public.strategy_entries_ztt'::regclass order by conname""")
        cons = cur.fetchall()
        cur.execute("select count(*) from public.strategy_entries_ztt")
        total = cur.fetchone()[0]
        cur.execute("""select table_schema,count(*) from information_schema.tables
                       where table_schema not in ('pg_catalog','information_schema') group by table_schema""")
        tables = cur.fetchall()
    app.close()
    expected_cols = [("entity_key","text","NO"),("app_scope","text","NO"),("strategy_id","text","NO"),("revision_no","integer","NO"),("title","text","NO"),("scene","text","NO"),("role","text","NO"),("subject_type","text","NO"),("subject_code","text","YES"),("plant","text","YES"),("vendor","text","YES"),("supplier","text","YES"),("priority","integer","NO"),("status","text","NO"),("active","integer","NO"),("is_deleted","integer","NO"),("valid_from","text","NO"),("valid_to","text","YES"),("strategy","text","NO"),("source","text","NO"),("ref","text","NO"),("updated_by","text","NO"),("updated_at","text","NO"),("deleted_by","text","YES"),("deleted_at","text","YES"),("payload_json","text","NO")]
    expected_ok = [tuple(c) for c in cols] == expected_cols
    pk = any(n == "strategy_entries_ztt_pkey" for n, t in cons)
    uq = any(n == "uq_strategy_entries_strategy_rev" for n, t in cons)
    result = {"ok": expected_ok and pk and uq, "identity": me, "database_created_now": created,
              "table_existed": existed, "columns_count": len(cols), "columns_match_26": expected_ok,
              "constraints": cons, "primary_key": pk, "unique_strategy_rev": uq, "row_count": total,
              "non_system_tables": [{"schema": s, "count": n} for s, n in tables]}
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["ok"] else 4


if __name__ == "__main__":
    sys.exit(main())
