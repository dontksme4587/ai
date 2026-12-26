# -*- coding: utf-8 -*-
"""独立演示库访问层：仅 demo 库 public.strategy_entries_ztt；服务使用受限角色 eb_app。
凭据仅运行时从本机私有目录读取，不写日志/响应/文件。
"""
import json
import pathlib

import psycopg

HOST, PORT, DBNAME = "127.0.0.1", 55434, "enterprise_brain_supply_demo_v1"
SECRET = pathlib.Path(r"C:\sjw-agent-studio\企业AI大脑-本机运行\pg27\secret")
APP_SCOPE = "thunderobot_supply_balance_ztt"
SUBJECT_TYPE = "finished_good"
COLS = ["entity_key", "app_scope", "strategy_id", "revision_no", "title", "scene", "role",
        "subject_type", "subject_code", "plant", "vendor", "supplier", "priority", "status",
        "active", "is_deleted", "valid_from", "valid_to", "strategy", "source", "ref",
        "updated_by", "updated_at", "deleted_by", "deleted_at", "payload_json"]


class PgUnavailable(RuntimeError):
    pass


def _password():
    return (SECRET / "app_role_pw.txt").read_text(encoding="utf-8").strip()


def connect(readonly=False):
    try:
        conn = psycopg.connect(host=HOST, port=PORT, user="eb_app", password=_password(), dbname=DBNAME,
                               connect_timeout=6, application_name="supply-demo-v1",
                               options="-c default_transaction_read_only=on" if readonly else None)
        return conn
    except Exception as e:
        raise PgUnavailable("策略库不可用（独立演示库连接失败）") from e


def _row(r):
    d = dict(zip(COLS, r))
    try:
        d["payload"] = json.loads(d["payload_json"])
    except Exception:
        d["payload"] = {}
    return d


def list_all(include_inactive=True):
    conn = connect(readonly=True)
    try:
        with conn.cursor() as cur:
            sql = "select " + ",".join(COLS) + " from public.strategy_entries_ztt where is_deleted=0"
            if not include_inactive:
                sql += " and active=1 and status='published'"
            sql += " order by strategy_id, revision_no"
            cur.execute(sql)
            return [_row(r) for r in cur.fetchall()]
    finally:
        conn.close()


def find(strategy_id):
    conn = connect(readonly=True)
    try:
        with conn.cursor() as cur:
            cur.execute("select " + ",".join(COLS) + " from public.strategy_entries_ztt where strategy_id=%s order by revision_no", (strategy_id,))
            return [_row(r) for r in cur.fetchall()]
    finally:
        conn.close()


def publish(entry):
    """新增修订；同策略同内容幂等返回旧记录，异内容新修订；不覆盖旧行。"""
    payload = entry["payload"]
    if not isinstance(payload, dict):
        raise ValueError("payload 必须为 JSON 对象")
    payload_text = json.dumps(payload, ensure_ascii=False, sort_keys=True)
    conn = connect()
    try:
        conn.autocommit = False
        with conn.cursor() as cur:
            cur.execute("select " + ",".join(COLS) + " from public.strategy_entries_ztt where strategy_id=%s order by revision_no for update", (entry["strategy_id"],))
            rows = [_row(r) for r in cur.fetchall()]
            if rows:
                # 幂等只与同 source 的最近修订比较；其他体验（回放/从零）的修订不能导致种子每次重启都追加新修订
                same_src = [r for r in rows if r.get("source") == entry.get("source")]
                last = same_src[-1] if same_src else None
                same_payload = bool(last) and json.dumps(last["payload"], ensure_ascii=False, sort_keys=True) == payload_text
                if same_payload and last["strategy"] == entry["strategy"] and last["title"] == entry["title"]:
                    conn.rollback()
                    return {"created": False, "idempotent": True, "row": last}
                rev = max(r["revision_no"] for r in rows) + 1
            else:
                rev = 1
            entity_key = f"{entry['strategy_id']}:R{rev}"
            vals = {
                "entity_key": entity_key, "app_scope": APP_SCOPE, "strategy_id": entry["strategy_id"],
                "revision_no": rev, "title": entry["title"], "scene": entry["scene"], "role": entry["role"],
                "subject_type": SUBJECT_TYPE, "subject_code": entry["subject_code"], "plant": entry["plant"],
                "vendor": entry["vendor"], "supplier": entry.get("supplier"), "priority": entry.get("priority", 100),
                "status": "published", "active": 0, "is_deleted": 0,
                "valid_from": entry.get("valid_from", "2026-09-01"), "valid_to": entry.get("valid_to", "2027-02-28"),
                "strategy": entry["strategy"], "source": entry.get("source", "demo_co_create"),
                "ref": entry["ref"], "updated_by": entry.get("updated_by", "demo-user"),
                "updated_at": entry["updated_at"], "deleted_by": None, "deleted_at": None,
                "payload_json": payload_text,
            }
            cur.execute("insert into public.strategy_entries_ztt (" + ",".join(COLS) + ") values (" + ",".join(["%s"] * len(COLS)) + ")",
                        [vals[c] for c in COLS])
        conn.commit()
        return {"created": True, "idempotent": False, "row": vals}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def enable(strategy_id, revision_no):
    """启用指定修订，同事务把该策略其他修订 active 置 0；历史正文与版本保留。"""
    conn = connect()
    try:
        conn.autocommit = False
        with conn.cursor() as cur:
            cur.execute("select revision_no,status from public.strategy_entries_ztt where strategy_id=%s and is_deleted=0 for update", (strategy_id,))
            revs = cur.fetchall()
            if not any(r[0] == revision_no for r in revs):
                raise ValueError("策略修订不存在")
            cur.execute("update public.strategy_entries_ztt set active=0 where strategy_id=%s and active=1", (strategy_id,))
            cur.execute("update public.strategy_entries_ztt set active=1, status='published' where strategy_id=%s and revision_no=%s", (strategy_id, revision_no))
        conn.commit()
        return {"ok": True, "strategy_id": strategy_id, "active_revision": revision_no}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def lookup(app_scope, scene, role, subject_code, plant, vendor, day):
    """按范围 + 有效期 + 启用/发布/未删条件匹配，返回 active 列表。"""
    conn = connect(readonly=True)
    try:
        with conn.cursor() as cur:
            cur.execute(
                "select " + ",".join(COLS) + " from public.strategy_entries_ztt "
                "where app_scope=%s and scene=%s and role=%s and subject_type=%s "
                "and subject_code=%s and plant=%s and vendor=%s and active=1 and status='published' and is_deleted=0 "
                "and valid_from<=%s and (valid_to is null or valid_to>=%s) order by priority, strategy_id, revision_no",
                (app_scope, scene, role, SUBJECT_TYPE, subject_code, plant, vendor, day, day))
            return [_row(r) for r in cur.fetchall()]
    finally:
        conn.close()


def activate_for_mode(mode, updated_at):
    """按体验模式切换当前启用：回放选最新修正口径种子；从零共建不自动启用历史共建版本（仅本次共建发布后人工启用）。"""
    source = "demo_seed_playback" if mode == "playback" else "demo_co_create"
    conn = connect()
    try:
        conn.autocommit = False
        with conn.cursor() as cur:
            cur.execute("select distinct strategy_id from public.strategy_entries_ztt")
            sids = [r[0] for r in cur.fetchall()]
            chosen = {}
            if mode != "playback":
                cur.execute("update public.strategy_entries_ztt set active=0 where active=1")
                conn.commit()
                return {"mode": mode, "active": {}, "note": "从零共建：已停用旧启用版本，需本次共建发布并人工启用"}
            for sid in sids:
                # 仅选择当前修正口径（schema_version>=2）的回放/共建修订；旧版错稿保留为历史但不再启用
                cur.execute("select revision_no,payload_json from public.strategy_entries_ztt where strategy_id=%s and source=%s and status='published' and is_deleted=0 order by revision_no desc", (sid, source))
                r = None
                for rev, pj in cur.fetchall():
                    try:
                        if int((json.loads(pj) or {}).get("schema_version") or 0) >= 2:
                            r = (rev,)
                            break
                    except Exception:
                        continue
                cur.execute("update public.strategy_entries_ztt set active=0 where strategy_id=%s and active=1", (sid,))
                if r:
                    cur.execute("update public.strategy_entries_ztt set active=1, updated_at=%s where strategy_id=%s and revision_no=%s", (updated_at, sid, r[0]))
                    chosen[sid] = r[0]
        conn.commit()
        return {"mode": mode, "active": chosen}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def candidates(scene, role, subject_code, plant, vendor):
    """诊断用：同范围全部历史/未启用修订（只读）。"""
    conn = connect(readonly=True)
    try:
        with conn.cursor() as cur:
            cur.execute(
                "select " + ",".join(COLS) + " from public.strategy_entries_ztt "
                "where app_scope=%s and scene=%s and role=%s and subject_code=%s and plant=%s and vendor=%s "
                "order by strategy_id, revision_no", (APP_SCOPE, scene, role, subject_code, plant, vendor))
            return [_row(r) for r in cur.fetchall()]
    finally:
        conn.close()
def history_count(strategy_id):
    """只读：该策略历史修订条数（含未启用），用于证明历史不覆盖。"""
    conn = connect(readonly=True)
    try:
        with conn.cursor() as cur:
            cur.execute("select count(*) from public.strategy_entries_ztt where strategy_id=%s", (strategy_id,))
            return int(cur.fetchone()[0])
    finally:
        conn.close()


def list_rows(strategy_id=None):
    return find(strategy_id) if strategy_id else list_all(include_inactive=True)
