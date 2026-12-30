"""Capability-center lifecycle service.

This module owns capability governance metadata. It does not call SAP, an LLM,
or any other external system. Provider credentials are deliberately not stored.
Actual execution remains in the orchestration service.
"""
from __future__ import annotations

import json
import sqlite3
import time
import uuid
from contextlib import closing
from pathlib import Path

import capability_registry
import fetch_methods
from engine import ApiError


def require(condition, message, code="INVALID_REQUEST", status=422):
    if not condition:
        raise ApiError(status, code, message)


def _now():
    return int(time.time())


def _json(value):
    return json.dumps(value if value is not None else {}, ensure_ascii=False, sort_keys=True)


def _decode(value):
    try:
        return json.loads(value or "{}")
    except (TypeError, ValueError):
        return {}


def _db_path(handler_or_path):
    if hasattr(handler_or_path, "engine"):
        return Path(handler_or_path.engine.data_dir) / "coordination.sqlite"
    return Path(handler_or_path)


def connect(handler_or_path):
    db = sqlite3.connect(_db_path(handler_or_path), timeout=8)
    db.row_factory = sqlite3.Row
    return db


def _audit(db, action, entity_type, entity_id, version, reason=""):
    db.execute(
        "INSERT INTO cc_audit(id,action,entity_type,entity_id,version,reason,stamp) VALUES(?,?,?,?,?,?,?)",
        (uuid.uuid4().hex, action, entity_type, entity_id, int(version or 0), reason, _now()),
    )


def init(handler_or_path):
    """Create governance tables and seed only platform-owned capabilities."""
    with closing(connect(handler_or_path)) as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS cc_providers(
              id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL,
              description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL,
              version INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, updated INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS cc_instances(
              id TEXT PRIMARY KEY, provider_id TEXT NOT NULL, name TEXT NOT NULL,
              environment TEXT NOT NULL DEFAULT '', endpoint_ref TEXT NOT NULL DEFAULT '',
              status TEXT NOT NULL, health TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL,
              FOREIGN KEY(provider_id) REFERENCES cc_providers(id)
            );
            CREATE TABLE IF NOT EXISTS cc_capabilities(
              id TEXT NOT NULL, version INTEGER NOT NULL, standard_id TEXT NOT NULL,
              name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '',
              state TEXT NOT NULL, contract TEXT NOT NULL DEFAULT '{}', adapter TEXT NOT NULL DEFAULT '',
              external_write INTEGER NOT NULL DEFAULT 0, registration TEXT NOT NULL DEFAULT 'manual',
              created INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(id,version)
            );
            CREATE TABLE IF NOT EXISTS cc_routes(
              id TEXT PRIMARY KEY, standard_id TEXT NOT NULL, capability_id TEXT NOT NULL,
              capability_version INTEGER NOT NULL, instance_id TEXT NOT NULL, priority INTEGER NOT NULL DEFAULT 100,
              conditions TEXT NOT NULL DEFAULT '{}', state TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS cc_tests(
              id TEXT PRIMARY KEY, capability_id TEXT NOT NULL, capability_version INTEGER NOT NULL,
              instance_id TEXT, mode TEXT NOT NULL, status TEXT NOT NULL, evidence TEXT NOT NULL DEFAULT '{}',
              created INTEGER NOT NULL, expires INTEGER
            );
            CREATE TABLE IF NOT EXISTS cc_audit(
              id TEXT PRIMARY KEY, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
              version INTEGER NOT NULL, reason TEXT NOT NULL DEFAULT '', stamp INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS cc_routes_lookup ON cc_routes(standard_id,state,priority);
            CREATE INDEX IF NOT EXISTS cc_tests_lookup ON cc_tests(capability_id,capability_version,status,created);
            """
        )
        stamp = _now()
        platform_items = list(capability_registry.records())
        if hasattr(handler_or_path, "engine"):
            method_items = fetch_methods.catalog(handler_or_path.engine.data_dir).get("items", [])
            for method in method_items:
                platform_items.append({
                    "capability_id": method["code"], "name": method["name"],
                    "usage": method.get("usage", ""), "implemented": bool(method.get("adapter")),
                    "adapter": method.get("adapter", ""), "external_write": False,
                    "contract_version": 1,
                })
        for item in platform_items:
            exists = db.execute(
                "SELECT 1 FROM cc_capabilities WHERE id=? AND version=1", (item["capability_id"],)
            ).fetchone()
            if exists:
                continue
            state = "published" if item["implemented"] else "pending"
            db.execute(
                """INSERT INTO cc_capabilities
                   (id,version,standard_id,name,description,category,state,contract,adapter,external_write,registration,created,updated)
                   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    item["capability_id"], 1, item["capability_id"], item["name"], item.get("usage", ""),
                    "平台能力", state, _json({"contract_version": item.get("contract_version", 1)}),
                    item.get("adapter") or "", int(bool(item.get("external_write"))), "builtin", stamp, stamp,
                ),
            )
            _audit(db, "seed", "capability", item["capability_id"], 1, "平台内置能力登记")
        db.commit()


def _row_cap(row):
    d = dict(row)
    d["contract"] = _decode(d.get("contract"))
    d["external_write"] = bool(d.get("external_write"))
    return d


def snapshot(handler):
    init(handler)
    with closing(connect(handler)) as db:
        providers = [dict(r) for r in db.execute("SELECT * FROM cc_providers ORDER BY name,id")]
        instances = [dict(r) for r in db.execute("SELECT * FROM cc_instances ORDER BY name,id")]
        capabilities = [_row_cap(r) for r in db.execute("SELECT * FROM cc_capabilities ORDER BY category,id,version")]
        routes = []
        for r in db.execute("SELECT * FROM cc_routes ORDER BY standard_id,priority,id"):
            d = dict(r)
            d["conditions"] = _decode(d.get("conditions"))
            routes.append(d)
        tests = []
        for r in db.execute("SELECT * FROM cc_tests ORDER BY created DESC LIMIT 200"):
            d = dict(r)
            d["evidence"] = _decode(d.get("evidence"))
            tests.append(d)
        audit = [dict(r) for r in db.execute("SELECT * FROM cc_audit ORDER BY stamp DESC LIMIT 200")]
    return dict(providers=providers, instances=instances, capabilities=capabilities, routes=routes, tests=tests, audit=audit)


def _text(body, key, required=True, limit=120):
    value = body.get(key)
    if not required and value is None:
        return ""
    require(isinstance(value, str) and value.strip() and len(value.strip()) <= limit, f"{key}不能为空且不超过{limit}字。")
    return value.strip()


def _id(body, key, required=True):
    value = body.get(key)
    if not required and value is None:
        return ""
    require(isinstance(value, str) and 1 <= len(value) <= 120 and all(c.isalnum() or c in "._-" for c in value), f"{key}格式不正确。")
    return value


def _write(handler, action, body):
    init(handler)
    with closing(connect(handler)) as db:
        now = _now()
        if action == "provider.create":
            pid = _id(body, "id")
            require(not db.execute("SELECT 1 FROM cc_providers WHERE id=?", (pid,)).fetchone(), "提供方编号已存在。", "DUPLICATE", 409)
            db.execute("INSERT INTO cc_providers VALUES(?,?,?,?,?,?,?,?)", (pid, _text(body, "name"), _text(body, "kind"), body.get("description", "")[:500], "active", 1, now, now))
            _audit(db, action, "provider", pid, 1)
            result = {"id": pid, "version": 1, "status": "active"}
        elif action == "provider.update":
            pid = _id(body, "id")
            row = db.execute("SELECT * FROM cc_providers WHERE id=?", (pid,)).fetchone()
            require(row, "提供方不存在。", "NOT_FOUND", 404)
            version = int(row["version"]) + 1
            db.execute("UPDATE cc_providers SET name=?,kind=?,description=?,version=?,updated=? WHERE id=?", (_text(body, "name"), _text(body, "kind"), body.get("description", "")[:500], version, now, pid))
            _audit(db, action, "provider", pid, version)
            result = {"id": pid, "version": version, "status": row["status"]}
        elif action == "provider.disable":
            pid = _id(body, "id")
            row = db.execute("SELECT * FROM cc_providers WHERE id=?", (pid,)).fetchone()
            require(row, "提供方不存在。", "NOT_FOUND", 404)
            db.execute("UPDATE cc_providers SET status='disabled',updated=? WHERE id=?", (now, pid))
            db.execute("UPDATE cc_instances SET status='disabled',updated=? WHERE provider_id=?", (now, pid))
            _audit(db, action, "provider", pid, row["version"])
            result = {"id": pid, "status": "disabled"}
        elif action == "instance.create":
            iid = _id(body, "id")
            pid = _id(body, "provider_id")
            require(db.execute("SELECT 1 FROM cc_providers WHERE id=? AND status='active'", (pid,)).fetchone(), "提供方不存在或已停用。", "NOT_FOUND", 404)
            require(not db.execute("SELECT 1 FROM cc_instances WHERE id=?", (iid,)).fetchone(), "实例编号已存在。", "DUPLICATE", 409)
            # endpoint_ref is an operator-managed reference, never a credential or secret.
            db.execute("INSERT INTO cc_instances VALUES(?,?,?,?,?,?,?,?,?)", (iid, pid, _text(body, "name"), body.get("environment", "")[:80], body.get("endpoint_ref", "")[:240], "pending", "unknown", now, now))
            _audit(db, action, "instance", iid, 1)
            result = {"id": iid, "status": "pending", "health": "unknown"}
        elif action == "instance.update":
            iid = _id(body, "id")
            row = db.execute("SELECT * FROM cc_instances WHERE id=?", (iid,)).fetchone()
            require(row, "实例不存在。", "NOT_FOUND", 404)
            db.execute("UPDATE cc_instances SET name=?,environment=?,endpoint_ref=?,updated=? WHERE id=?", (_text(body, "name"), body.get("environment", "")[:80], body.get("endpoint_ref", "")[:240], now, iid))
            _audit(db, action, "instance", iid, 1)
            result = {"id": iid, "status": row["status"], "health": row["health"]}
        elif action in ("instance.activate", "instance.disable"):
            iid = _id(body, "id")
            row = db.execute("SELECT * FROM cc_instances WHERE id=?", (iid,)).fetchone()
            require(row, "实例不存在。", "NOT_FOUND", 404)
            status = "active" if action.endswith("activate") else "disabled"
            db.execute("UPDATE cc_instances SET status=?,updated=? WHERE id=?", (status, now, iid))
            _audit(db, action, "instance", iid, 1)
            result = {"id": iid, "status": status, "health": row["health"]}
        elif action == "instance.health":
            iid = _id(body, "id")
            health = body.get("health")
            require(health in ("healthy", "degraded", "unhealthy", "unknown"), "健康状态不合法。")
            row = db.execute("SELECT * FROM cc_instances WHERE id=?", (iid,)).fetchone()
            require(row, "实例不存在。", "NOT_FOUND", 404)
            db.execute("UPDATE cc_instances SET health=?,updated=? WHERE id=?", (health, now, iid))
            _audit(db, action, "instance", iid, 1, body.get("reason", ""))
            result = {"id": iid, "status": row["status"], "health": health}
        elif action == "capability.register":
            cid = _id(body, "id")
            latest = db.execute("SELECT MAX(version) AS v FROM cc_capabilities WHERE id=?", (cid,)).fetchone()["v"]
            version = int(body.get("version") or ((latest or 0) + 1))
            require(not db.execute("SELECT 1 FROM cc_capabilities WHERE id=? AND version=?", (cid, version)).fetchone(), "能力版本已存在。", "DUPLICATE", 409)
            state = body.get("state", "pending")
            require(state in ("draft", "pending"), "新能力只能从草稿或待确认开始。")
            db.execute("INSERT INTO cc_capabilities VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", (cid, version, body.get("standard_id", cid), _text(body, "name"), body.get("description", "")[:500], body.get("category", ""), state, _json(body.get("contract", {})), body.get("adapter", "")[:240], int(bool(body.get("external_write"))), "manual", now, now))
            _audit(db, action, "capability", cid, version)
            result = {"id": cid, "version": version, "state": state}
        elif action == "capability.test":
            cid = _id(body, "capability_id")
            version = int(body.get("version", 1))
            row = db.execute("SELECT * FROM cc_capabilities WHERE id=? AND version=?", (cid, version)).fetchone()
            require(row, "能力版本不存在。", "NOT_FOUND", 404)
            mode = body.get("mode", "contract")
            require(mode in ("contract", "connectivity", "sandbox", "read_only", "local_static"), "测试方式不合法。")
            status = body.get("status", "unknown")
            require(status in ("passed", "failed", "unknown", "cancelled"), "测试结果不合法。")
            tid = uuid.uuid4().hex
            evidence = body.get("evidence") if isinstance(body.get("evidence"), dict) else {"summary": ""}
            db.execute("INSERT INTO cc_tests VALUES(?,?,?,?,?,?,?,?,?)", (tid, cid, version, body.get("instance_id"), mode, status, _json(evidence), now, body.get("expires")))
            _audit(db, action, "capability", cid, version, status)
            result = {"id": tid, "capability_id": cid, "version": version, "status": status}
        elif action in ("capability.publish", "capability.disable"):
            cid = _id(body, "id")
            version = int(body.get("version", 1))
            row = db.execute("SELECT * FROM cc_capabilities WHERE id=? AND version=?", (cid, version)).fetchone()
            require(row, "能力版本不存在。", "NOT_FOUND", 404)
            if action == "capability.publish":
                tested = db.execute("SELECT 1 FROM cc_tests WHERE capability_id=? AND capability_version=? AND status='passed'", (cid, version)).fetchone()
                require(tested or row["registration"] == "builtin", "发布前必须有通过的测试证据。", "TEST_REQUIRED", 409)
                state = "published"
            else:
                state = "disabled"
            db.execute("UPDATE cc_capabilities SET state=?,updated=? WHERE id=? AND version=?", (state, now, cid, version))
            _audit(db, action, "capability", cid, version)
            result = {"id": cid, "version": version, "state": state}
        elif action == "route.create":
            rid = _id(body, "id")
            cid = _id(body, "capability_id")
            version = int(body.get("capability_version", 1))
            iid = _id(body, "instance_id")
            require(db.execute("SELECT 1 FROM cc_capabilities WHERE id=? AND version=? AND state='published'", (cid, version)).fetchone(), "只能路由到已发布能力。", "INVALID_ROUTE", 409)
            require(db.execute("SELECT 1 FROM cc_instances WHERE id=? AND status='active' AND health='healthy'", (iid,)).fetchone(), "实例必须处于启用且健康状态。", "INVALID_ROUTE", 409)
            require(not db.execute("SELECT 1 FROM cc_routes WHERE id=?", (rid,)).fetchone(), "路由编号已存在。", "DUPLICATE", 409)
            db.execute("INSERT INTO cc_routes VALUES(?,?,?,?,?,?,?,?,?,?)", (rid, body.get("standard_id", cid), cid, version, iid, int(body.get("priority", 100)), _json(body.get("conditions", {})), "active", now, now))
            _audit(db, action, "route", rid, version)
            result = {"id": rid, "state": "active"}
        elif action == "route.disable":
            rid = _id(body, "id")
            row = db.execute("SELECT * FROM cc_routes WHERE id=?", (rid,)).fetchone()
            require(row, "路由不存在。", "NOT_FOUND", 404)
            db.execute("UPDATE cc_routes SET state='disabled',updated=? WHERE id=?", (now, rid))
            _audit(db, action, "route", rid, row["capability_version"])
            result = {"id": rid, "state": "disabled"}
        else:
            raise ApiError(422, "UNSUPPORTED_ACTION", "能力中心不支持该操作。")
        db.commit()
    return result


def route_preview(handler, body):
    init(handler)
    standard = _id(body, "standard_id")
    with closing(connect(handler)) as db:
        rows = db.execute(
            """SELECT r.*, c.name, c.state AS capability_state, i.name AS instance_name,
                      i.status AS instance_status, i.health
               FROM cc_routes r JOIN cc_capabilities c ON c.id=r.capability_id AND c.version=r.capability_version
               JOIN cc_instances i ON i.id=r.instance_id
               WHERE r.standard_id=? AND r.state='active' AND c.state='published'
                 AND i.status='active' AND i.health='healthy' ORDER BY r.priority ASC,r.id""", (standard,)
        ).fetchall()
    if not rows:
        return {"status": "no_match", "code": "NO_MATCH", "routes": []}
    best = int(rows[0]["priority"])
    winners = [dict(r) for r in rows if int(r["priority"]) == best]
    if len(winners) != 1:
        return {"status": "conflict", "code": "ROUTE_CONFLICT", "routes": winners}
    return {"status": "matched", "code": "OK", "route": winners[0], "routes": [dict(r) for r in rows]}


def impact(handler, capability_id):
    """Find references in orchestration resources without modifying them."""
    init(handler)
    refs = []
    with closing(connect(handler)) as db:
        try:
            rows = db.execute("SELECT kind,id,version,status,config FROM resources").fetchall()
        except sqlite3.OperationalError:
            rows = []
        for row in rows:
            text = row["config"] or ""
            if capability_id in text:
                refs.append({"kind": row["kind"], "id": row["id"], "version": row["version"], "status": row["status"]})
    return {"capability_id": capability_id, "references": refs, "deletable": not refs}


def service(handler, method, path):
    init(handler)
    if method == "GET":
        if path.rstrip("/") == "/api/capability-center":
            return handler.send_json(200, snapshot(handler))
        if path.startswith("/api/capability-center/impact/"):
            return handler.send_json(200, impact(handler, path.rsplit("/", 1)[1]))
        if path.startswith("/api/capability-center/route-preview/"):
            return handler.send_json(200, route_preview(handler, {"standard_id": path.rsplit("/", 1)[1]}))
        raise ApiError(404, "NOT_FOUND", "能力中心接口不存在。")
    require(method == "POST", "能力中心只支持读取或提交操作。", "METHOD", 405)
    body = handler._read_json()
    action = body.get("action")
    if action == "route.preview":
        return handler.send_json(200, route_preview(handler, body))
    if action == "impact":
        return handler.send_json(200, impact(handler, _id(body, "capability_id")))
    return handler.send_json(200, _write(handler, action, body))
