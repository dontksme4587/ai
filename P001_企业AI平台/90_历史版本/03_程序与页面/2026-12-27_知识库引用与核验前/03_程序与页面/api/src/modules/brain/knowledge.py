"""知识库与知识模型服务。

当前开发环境沿用企业大脑的 SQLite 运行库，知识条目和知识模型使用独立表，
不保存源系统交易明细。源表目录只读取现有元数据表，实例数据仍由源系统临时查询。
"""
from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from urllib.parse import parse_qs

from engine import ApiError


ENTRY_KINDS = ("term", "sap_table", "sap_field", "relation", "rule", "document")
ENTRY_STATES = ("草稿", "待审核", "已发布并启用", "已替代", "已停用")


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:16]}"


def _json(value, default):
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return default


class KnowledgeEngine:
    def __init__(self, data_dir: str, store=None):
        self.data_dir = data_dir
        self.store = store
        self._lock = threading.RLock()
        self._init_db()

    def _conn(self):
        c = sqlite3.connect(f"{self.data_dir}/ingest.db", timeout=10)
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA foreign_keys=ON")
        return c

    def _init_db(self):
        with self._lock, self._conn() as c:
            c.executescript("""
            CREATE TABLE IF NOT EXISTS knowledge_entry(
              id TEXT NOT NULL, version_no INTEGER NOT NULL, state TEXT NOT NULL,
              kind TEXT NOT NULL, preferred_name TEXT NOT NULL, technical_name TEXT,
              aliases TEXT, definition TEXT, system_name TEXT, product_version TEXT,
              module TEXT, domain TEXT, valid_from TEXT, valid_to TEXT,
              evidence TEXT, origin TEXT, created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL, published_at TEXT,
              PRIMARY KEY(id, version_no)
            );
            CREATE INDEX IF NOT EXISTS idx_knowledge_entry_name
              ON knowledge_entry(preferred_name, technical_name, system_name);
            CREATE TABLE IF NOT EXISTS knowledge_model(
              id TEXT NOT NULL, version_no INTEGER NOT NULL, state TEXT NOT NULL,
              name TEXT NOT NULL, domain TEXT, definition TEXT NOT NULL,
              origin TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
              published_at TEXT, PRIMARY KEY(id, version_no)
            );
            CREATE INDEX IF NOT EXISTS idx_knowledge_model_name
              ON knowledge_model(name, domain);
            CREATE TABLE IF NOT EXISTS knowledge_audit(
              id TEXT PRIMARY KEY, asset_type TEXT NOT NULL, asset_id TEXT NOT NULL,
              version_no INTEGER NOT NULL, action TEXT NOT NULL, details TEXT,
              created_at TEXT NOT NULL
            );
            """)

    @staticmethod
    def _entry(row):
        if not row:
            return None
        d = dict(row)
        d["aliases"] = _json(d.get("aliases"), [])
        d["evidence"] = _json(d.get("evidence"), [])
        return d

    @staticmethod
    def _model(row):
        if not row:
            return None
        d = dict(row)
        d["definition"] = _json(d.get("definition"), {})
        return d

    def _audit(self, c, asset_type, asset_id, version_no, action, details=None):
        c.execute(
            "INSERT INTO knowledge_audit VALUES(?,?,?,?,?,?,?)",
            (new_id("ka"), asset_type, asset_id, version_no, action,
             json.dumps(details or {}, ensure_ascii=False), now()))

    def _latest_rows(self, table: str):
        rows = self._conn().execute(
            f"SELECT * FROM {table} x WHERE x.version_no=(SELECT MAX(y.version_no) "
            f"FROM {table} y WHERE y.id=x.id) ORDER BY x.updated_at DESC, x.id DESC"
        ).fetchall()
        return rows

    # ------------------------------------------------------------------ entries
    def list_entries(self, query: str = "", kind: str = "", state: str = ""):
        with self._lock:
            c = self._conn()
            try:
                sql = ("SELECT * FROM knowledge_entry x WHERE x.version_no=("
                       "SELECT MAX(y.version_no) FROM knowledge_entry y WHERE y.id=x.id)")
                values = []
                if query:
                    sql += " AND (preferred_name LIKE ? OR technical_name LIKE ? OR aliases LIKE ? OR definition LIKE ?)"
                    q = f"%{query}%"
                    values.extend([q, q, q, q])
                if kind:
                    sql += " AND kind=?"
                    values.append(kind)
                if state:
                    sql += " AND state=?"
                    values.append(state)
                sql += " ORDER BY updated_at DESC, id DESC"
                return [self._entry(r) for r in c.execute(sql, values).fetchall()]
            finally:
                c.close()

    def get_entry(self, entry_id: str, version_no=None):
        with self._lock:
            c = self._conn()
            try:
                if version_no is None:
                    row = c.execute(
                        "SELECT * FROM knowledge_entry WHERE id=? ORDER BY version_no DESC LIMIT 1",
                        (entry_id,)).fetchone()
                else:
                    row = c.execute(
                        "SELECT * FROM knowledge_entry WHERE id=? AND version_no=?",
                        (entry_id, int(version_no))).fetchone()
                if not row:
                    raise ApiError(404, "KNOWLEDGE_NOT_FOUND", "知识条目不存在")
                return self._entry(row)
            finally:
                c.close()

    @staticmethod
    def _entry_payload(body):
        kind = str(body.get("kind") or "term").strip()
        if kind not in ENTRY_KINDS:
            raise ApiError(400, "KNOWLEDGE_KIND", "知识类型不受支持")
        name = str(body.get("preferred_name") or "").strip()
        if not name:
            raise ApiError(400, "KNOWLEDGE_NAME", "标准名称不能为空")
        aliases = body.get("aliases", [])
        if isinstance(aliases, str):
            aliases = [x.strip() for x in aliases.replace("，", ",").split(",") if x.strip()]
        if not isinstance(aliases, list):
            raise ApiError(400, "KNOWLEDGE_ALIASES", "别名必须是数组")
        evidence = body.get("evidence", [])
        if isinstance(evidence, str):
            evidence = [{"text": evidence}]
        if not isinstance(evidence, list):
            raise ApiError(400, "KNOWLEDGE_EVIDENCE", "依据必须是数组")
        return {
            "kind": kind, "preferred_name": name,
            "technical_name": str(body.get("technical_name") or "").strip(),
            "aliases": aliases,
            "definition": str(body.get("definition") or "").strip(),
            "system_name": str(body.get("system_name") or "").strip(),
            "product_version": str(body.get("product_version") or "").strip(),
            "module": str(body.get("module") or "").strip(),
            "domain": str(body.get("domain") or "").strip(),
            "valid_from": str(body.get("valid_from") or "").strip(),
            "valid_to": str(body.get("valid_to") or "").strip(),
            "evidence": evidence,
            "origin": str(body.get("origin") or "人工创建").strip(),
        }

    def save_entry(self, body: dict, entry_id: str | None = None):
        payload = self._entry_payload(body)
        with self._lock:
            c = self._conn()
            try:
                if entry_id:
                    current = c.execute(
                        "SELECT * FROM knowledge_entry WHERE id=? ORDER BY version_no DESC LIMIT 1",
                        (entry_id,)).fetchone()
                    if not current:
                        raise ApiError(404, "KNOWLEDGE_NOT_FOUND", "知识条目不存在")
                    version = int(current["version_no"])
                    if current["state"] != "草稿":
                        version += 1
                    else:
                        c.execute("DELETE FROM knowledge_entry WHERE id=? AND version_no=?",
                                  (entry_id, version))
                else:
                    entry_id, version = new_id("kn"), 1
                stamp = now()
                c.execute(
                    "INSERT INTO knowledge_entry VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (entry_id, version, "草稿", payload["kind"], payload["preferred_name"],
                     payload["technical_name"], json.dumps(payload["aliases"], ensure_ascii=False),
                     payload["definition"], payload["system_name"], payload["product_version"],
                     payload["module"], payload["domain"], payload["valid_from"], payload["valid_to"],
                     json.dumps(payload["evidence"], ensure_ascii=False), payload["origin"],
                     stamp, stamp, None))
                self._audit(c, "entry", entry_id, version, "save", payload)
                c.commit()
                return self.get_entry(entry_id)
            finally:
                c.close()

    def publish_entry(self, entry_id: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT * FROM knowledge_entry WHERE id=? ORDER BY version_no DESC LIMIT 1",
                                (entry_id,)).fetchone()
                if not row:
                    raise ApiError(404, "KNOWLEDGE_NOT_FOUND", "知识条目不存在")
                if not row["preferred_name"]:
                    raise ApiError(422, "KNOWLEDGE_INVALID", "标准名称不能为空")
                c.execute("UPDATE knowledge_entry SET state='已替代' WHERE id=? AND state='已发布并启用'",
                          (entry_id,))
                c.execute("UPDATE knowledge_entry SET state='已发布并启用', published_at=? WHERE id=? AND version_no=?",
                          (now(), entry_id, row["version_no"]))
                self._audit(c, "entry", entry_id, row["version_no"], "publish")
                c.commit()
                return self.get_entry(entry_id)
            finally:
                c.close()

    def search(self, body: dict):
        q = str(body.get("q") or body.get("query") or "").strip()
        entries = self.list_entries(q, str(body.get("kind") or ""), "已发布并启用")
        return {"status": "已命中" if entries else "无匹配", "query": q,
                "entries": entries[:100], "count": len(entries)}

    # --------------------------------------------------------------- models
    @staticmethod
    def _model_payload(body):
        name = str(body.get("name") or "").strip()
        if not name:
            raise ApiError(400, "KNOWLEDGE_MODEL_NAME", "知识模型名称不能为空")
        definition = body.get("definition", body)
        if not isinstance(definition, dict):
            raise ApiError(400, "KNOWLEDGE_MODEL_DEFINITION", "知识模型内容必须是对象")
        result = {}
        for key in ("concepts", "properties", "relations", "constraints", "mappings", "references"):
            value = definition.get(key, [])
            if isinstance(value, str):
                value = [x.strip() for x in value.splitlines() if x.strip()]
            if not isinstance(value, list):
                raise ApiError(400, "KNOWLEDGE_MODEL_LIST", f"{key} 必须是数组")
            result[key] = value
        return {"name": name, "domain": str(body.get("domain") or definition.get("domain") or "").strip(),
                "definition": result, "origin": str(body.get("origin") or "人工创建").strip()}

    @staticmethod
    def validate_model_payload(payload):
        d = payload["definition"]
        concepts = d["concepts"]
        names = []
        errors = []
        for index, item in enumerate(concepts, 1):
            if isinstance(item, str):
                item = {"name": item}
                concepts[index - 1] = item
            if not isinstance(item, dict) or not str(item.get("name") or "").strip():
                errors.append({"path": f"concepts[{index}]", "message": "概念名称不能为空"})
                continue
            name = str(item["name"]).strip()
            if name in names:
                errors.append({"path": f"concepts[{index}]", "message": "概念名称重复"})
            names.append(name)
        for index, item in enumerate(d["relations"], 1):
            if isinstance(item, str):
                parts = [x.strip() for x in item.split("|")]
                item = {"subject": parts[0] if parts else "", "predicate": parts[1] if len(parts) > 1 else "",
                        "object": parts[2] if len(parts) > 2 else "", "cardinality": parts[3] if len(parts) > 3 else ""}
                d["relations"][index - 1] = item
            if not isinstance(item, dict):
                errors.append({"path": f"relations[{index}]", "message": "关系必须是对象"})
                continue
            for side in ("subject", "object"):
                if item.get(side) not in names:
                    errors.append({"path": f"relations[{index}].{side}", "message": "关系端点必须引用已定义概念"})
            if not item.get("predicate"):
                errors.append({"path": f"relations[{index}].predicate", "message": "关系名称不能为空"})
            if item.get("cardinality") and item["cardinality"] not in ("1:1", "1:N", "N:1", "N:M"):
                errors.append({"path": f"relations[{index}].cardinality", "message": "关系基数仅支持 1:1、1:N、N:1、N:M"})
        for index, ref in enumerate(d["references"], 1):
            if isinstance(ref, dict) and ref.get("status") == "草稿":
                errors.append({"path": f"references[{index}]", "message": "知识模型不能引用草稿资产"})
            if isinstance(ref, dict) and ref.get("asset_id") and not ref.get("version"):
                errors.append({"path": f"references[{index}].version", "message": "跨模型引用必须锁定版本"})
        return {"ok": not errors, "errors": errors, "summary": f"{len(errors)} 个问题" if errors else "校验通过"}

    def list_models(self):
        with self._lock:
            c = self._conn()
            try:
                rows = c.execute(
                    "SELECT * FROM knowledge_model x WHERE x.version_no=(SELECT MAX(y.version_no) FROM knowledge_model y WHERE y.id=x.id) "
                    "ORDER BY x.updated_at DESC, x.id DESC").fetchall()
                out = []
                for row in rows:
                    item = self._model(row)
                    item["counts"] = {k: len(item["definition"].get(k, []))
                                      for k in ("concepts", "properties", "relations", "constraints", "mappings")}
                    out.append(item)
                return out
            finally:
                c.close()

    def get_model(self, model_id: str, version_no=None):
        with self._lock:
            c = self._conn()
            try:
                if version_no is None:
                    row = c.execute("SELECT * FROM knowledge_model WHERE id=? ORDER BY version_no DESC LIMIT 1",
                                    (model_id,)).fetchone()
                else:
                    row = c.execute("SELECT * FROM knowledge_model WHERE id=? AND version_no=?",
                                    (model_id, int(version_no))).fetchone()
                if not row:
                    raise ApiError(404, "KNOWLEDGE_MODEL_NOT_FOUND", "知识模型不存在")
                item = self._model(row)
                item["validation"] = self.validate_model_payload({"definition": item["definition"]})
                return item
            finally:
                c.close()

    def save_model(self, body: dict, model_id: str | None = None):
        payload = self._model_payload(body)
        validation = self.validate_model_payload(payload)
        with self._lock:
            c = self._conn()
            try:
                if model_id:
                    current = c.execute("SELECT * FROM knowledge_model WHERE id=? ORDER BY version_no DESC LIMIT 1",
                                        (model_id,)).fetchone()
                    if not current:
                        raise ApiError(404, "KNOWLEDGE_MODEL_NOT_FOUND", "知识模型不存在")
                    version = int(current["version_no"])
                    if current["state"] != "草稿":
                        version += 1
                    else:
                        c.execute("DELETE FROM knowledge_model WHERE id=? AND version_no=?", (model_id, version))
                else:
                    model_id, version = new_id("km"), 1
                stamp = now()
                c.execute("INSERT INTO knowledge_model VALUES(?,?,?,?,?,?,?,?,?,?)",
                          (model_id, version, "草稿", payload["name"], payload["domain"],
                           json.dumps(payload["definition"], ensure_ascii=False), payload["origin"],
                           stamp, stamp, None))
                self._audit(c, "model", model_id, version, "save", {"validation": validation})
                c.commit()
                return self.get_model(model_id)
            finally:
                c.close()

    def publish_model(self, model_id: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT * FROM knowledge_model WHERE id=? ORDER BY version_no DESC LIMIT 1",
                                (model_id,)).fetchone()
                if not row:
                    raise ApiError(404, "KNOWLEDGE_MODEL_NOT_FOUND", "知识模型不存在")
                payload = {"definition": _json(row["definition"], {})}
                validation = self.validate_model_payload(payload)
                if not validation["ok"]:
                    raise ApiError(422, "KNOWLEDGE_MODEL_INVALID", "知识模型校验未通过", validation)
                c.execute("UPDATE knowledge_model SET state='已替代' WHERE id=? AND state='已发布并启用'", (model_id,))
                c.execute("UPDATE knowledge_model SET state='已发布并启用', published_at=? WHERE id=? AND version_no=?",
                          (now(), model_id, row["version_no"]))
                self._audit(c, "model", model_id, row["version_no"], "publish", validation)
                c.commit()
                return self.get_model(model_id)
            finally:
                c.close()

    # ----------------------------------------------------------- source catalog
    def source_catalog(self):
        if not self.store:
            return {"tables": []}
        sources = {x["id"]: x for x in self.store.list_sources()}
        tables = []
        for table in self.store.list_tables():
            source = sources.get(table["source_id"], {})
            fields = []
            mapping = table.get("mapping") or []
            for item in mapping:
                fields.append({"technical_name": item.get("raw", ""), "label": item.get("label", ""),
                               "role": item.get("role", "普通属性"), "status": item.get("status", "")})
            tables.append({"id": table["id"], "source_id": table["source_id"],
                           "source_name": source.get("name", ""), "kind": source.get("kind", ""),
                           "table_name": table.get("table_name", ""), "origin": table.get("origin", ""),
                           "enabled": bool(table.get("enabled")), "fields": fields,
                           "mapping_status": table.get("mapping_status", "")})
        return {"tables": tables, "count": len(tables)}

    def catalog(self):
        return {"entry_kinds": list(ENTRY_KINDS), "entry_states": list(ENTRY_STATES),
                "entries": self.list_entries(), "models": self.list_models(),
                "source_catalog": self.source_catalog()}

    def published_assets(self, handler):
        """返回可被知识模型引用的已发布资产版本。只读读取现有目录。"""
        assets = []
        try:
            from bridge8 import catalog
            cat = catalog(handler.objengine, handler.bizengine)
            for kind, rows in (("data", cat.get("data", [])), ("business", cat.get("biz", []))):
                for row in rows:
                    if row.get("active"):
                        assets.append({"asset_type": kind, "asset_id": row.get("id"),
                                       "version": str(row.get("v")), "status": "已发布",
                                       "name": row.get("name", "")})
        except Exception:
            pass
        try:
            import models_engine
            with sqlite3.connect(handler.model_db) as db:
                state = models_engine.read_state(db)["state"]
            for key, kind in (("metrics", "metric"), ("models", "business_model")):
                for row in state.get(key, []):
                    if isinstance(row, list) and len(row) > 15 and row[2] == 1 and isinstance(row[15], dict):
                        assets.append({"asset_type": kind, "asset_id": row[15].get("id"),
                                       "version": str(row[8]), "status": "已发布",
                                       "name": row[0]})
        except Exception:
            pass
        return {"assets": assets}


def service(handler, method: str, path: str, query: str = ""):
    engine: KnowledgeEngine = handler.knowledge
    parts = [x for x in path.split("/") if x]
    seg = parts[2:]
    if method == "GET" and seg == ["catalog"]:
        return engine.catalog()
    if method == "GET" and seg == ["source-catalog"]:
        return engine.source_catalog()
    if method == "GET" and seg == ["assets"]:
        return engine.published_assets(handler)
    if method == "POST" and seg == ["search"]:
        return engine.search(handler._read_json())
    if method == "GET" and seg == ["entries"]:
        qs = parse_qs(query)
        return {"entries": engine.list_entries(qs.get("q", [""])[0], qs.get("kind", [""])[0],
                                               qs.get("state", [""])[0])}
    if method == "POST" and seg == ["entries"]:
        return engine.save_entry(handler._read_json())
    if len(seg) == 2 and seg[0] == "entries":
        if method == "GET":
            return engine.get_entry(seg[1])
        if method == "PUT":
            return engine.save_entry(handler._read_json(), seg[1])
    if len(seg) == 3 and seg[0] == "entries" and seg[2] == "publish" and method == "POST":
        return engine.publish_entry(seg[1])
    if method == "GET" and seg == ["models"]:
        return {"models": engine.list_models()}
    if method == "POST" and seg == ["models"]:
        return engine.save_model(handler._read_json())
    if len(seg) == 2 and seg[0] == "models":
        if method == "GET":
            return engine.get_model(seg[1])
        if method == "PUT":
            return engine.save_model(handler._read_json(), seg[1])
    if len(seg) == 3 and seg[0] == "models" and seg[2] == "publish" and method == "POST":
        return engine.publish_model(seg[1])
    raise ApiError(404, "NOT_FOUND", "知识库接口不存在")
