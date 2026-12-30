# -*- coding: utf-8 -*-
"""
SQLite 存储（阶段一隔离口径）。
- 每请求独立连接，WAL；写操作经进程内 RLock 串行化，避免 database locked。
- 首次启动自动建库建表（空库），不预置任何来源/表/版本。
"""
import json
import sqlite3
import threading
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS source(
  id TEXT PK, name TEXT, kind TEXT, description TEXT,
  created_at TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS sap_selections(table_id TEXT PRIMARY KEY, selection TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS source_table(
  id TEXT PK, source_id TEXT, table_name TEXT, origin TEXT,
  file_name TEXT, file_format TEXT, sheet_name TEXT, sheet_index INTEGER,
  header_row INTEGER, enabled INTEGER DEFAULT 0,
  mapping TEXT, mapping_version TEXT, mapping_status TEXT,
  current_version TEXT, pending_version TEXT,
  range_mode TEXT DEFAULT '全量', sync_mode TEXT DEFAULT '手动',
  created_at TEXT, updated_at TEXT, last_sync_at TEXT
);
CREATE TABLE IF NOT EXISTS table_version(
  id TEXT PK, table_id TEXT, version_no INTEGER, version_label TEXT,
  status TEXT, raw_sha256 TEXT, structure_sha256 TEXT, content_sha256 TEXT,
  file_name TEXT, sheet_name TEXT, sheet_index INTEGER, header_row INTEGER,
  columns TEXT, mapping_version TEXT, mapping_snapshot TEXT,
  total_rows INTEGER, valid_rows INTEGER, bad_rows INTEGER,
  duplicate_rows INTEGER, conflict_rows INTEGER,
  alerts TEXT, rows_path TEXT, created_at TEXT, note TEXT
);
CREATE TABLE IF NOT EXISTS sync_attempt(
  id TEXT PK, table_id TEXT, attempted_at TEXT, file_name TEXT,
  raw_sha256 TEXT, content_sha256 TEXT, result TEXT, code TEXT,
  message TEXT, details TEXT
);
-- 阶段二增量：数据对象域（契约 §2；同一 ingest.db，v1 表结构不改）
CREATE TABLE IF NOT EXISTS do_group(
  id TEXT PK, name TEXT UNIQUE, created_at TEXT
);
CREATE TABLE IF NOT EXISTS data_object(
  id TEXT PK, name TEXT, group_id TEXT, source_id TEXT, main_table_id TEXT,
  origin TEXT, parent_object_id TEXT, parent_version_id TEXT,
  published_version_id TEXT, draft_version_id TEXT, disabled_at TEXT,
  created_at TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS data_object_version(
  id TEXT PK, object_id TEXT, version_no INTEGER, state TEXT,
  definition TEXT, validation TEXT,
  created_at TEXT, updated_at TEXT, published_at TEXT
);
-- 阶段三增量：业务对象域（契约 v3.0 §1；同库，既有表/方法不改）
CREATE TABLE IF NOT EXISTS biz_group(
  id TEXT PK, name TEXT UNIQUE, created_at TEXT
);
CREATE TABLE IF NOT EXISTS biz_object(
  id TEXT PK, name TEXT, group_id TEXT, origin TEXT,
  draft_version_id TEXT, published_version_id TEXT,
  created_at TEXT, updated_at TEXT, disabled_at TEXT
);
CREATE TABLE IF NOT EXISTS biz_object_version(
  id TEXT PK, object_id TEXT, version_no INTEGER, state TEXT,
  definition TEXT, validation TEXT,
  created_at TEXT, updated_at TEXT, published_at TEXT
);
"""

_JSON_FIELDS = {
    "source_table": ("mapping",),
    "table_version": ("columns", "mapping_snapshot", "alerts"),
    "data_object_version": ("definition", "validation"),
    "biz_object_version": ("definition", "validation"),
}


class Store:
    def __init__(self, data_dir: str):
        self.data_dir = Path(data_dir)
        for sub in ("blobs", "rows", "logs"):
            (self.data_dir / sub).mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_db()

    def _conn(self) -> sqlite3.Connection:
        c = sqlite3.connect(self.data_dir / "ingest.db", timeout=10)
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA journal_mode=WAL")
        c.execute("PRAGMA foreign_keys=ON")
        return c

    def _init_db(self):
        with self._lock:
            c = self._conn()
            try:
                c.executescript(SCHEMA)
                c.commit()
            finally:
                c.close()

    @staticmethod
    def _row_to_dict(row: sqlite3.Row, table: str) -> dict:
        d = dict(row)
        for f in _JSON_FIELDS.get(table, ()):
            if f in d and d[f] is not None:
                try:
                    d[f] = json.loads(d[f])
                except (json.JSONDecodeError, TypeError):
                    d[f] = None
        if table == "source_table" and d.get("file_format") == "sap_metadata":
            # Ignore legacy join-key guesses based on translated SAP descriptions.
            for field in d.get("mapping") or []:
                if not field.get("manual") and field.get("role") == "关联键":
                    field["role"] = "普通属性"
        return d

    # ---------------------------------------------------------- source
    def insert_source(self, src: dict):
        with self._lock:
            c = self._conn()
            try:
                c.execute(
                    "INSERT INTO source(id,name,kind,description,created_at,updated_at)"
                    " VALUES(?,?,?,?,?,?)",
                    (src["id"], src["name"], src["kind"], src.get("description", ""),
                     src["created_at"], src["updated_at"]))
                c.commit()
            finally:
                c.close()

    def get_source(self, sid: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT * FROM source WHERE id=?", (sid,)).fetchone()
                return self._row_to_dict(row, "source") if row else None
            finally:
                c.close()

    def list_sources(self):
        with self._lock:
            c = self._conn()
            try:
                rows = c.execute("SELECT * FROM source ORDER BY created_at ASC, id ASC").fetchall()
                return [self._row_to_dict(r, "source") for r in rows]
            finally:
                c.close()

    def update_source(self, sid, fields):
        allowed = {'name','kind','description','updated_at'}
        values = {k:v for k,v in fields.items() if k in allowed}
        if not values:
            return self.get_source(sid)
        values['updated_at'] = fields.get('updated_at') or values.get('updated_at')
        with self._lock:
            c=self._conn()
            try:
                if not c.execute("SELECT 1 FROM source WHERE id=?",(sid,)).fetchone():
                    return None
                c.execute("UPDATE source SET "+','.join(f"{k}=?" for k in values)+" WHERE id=?",tuple(values.values())+(sid,))
                c.commit()
            finally: c.close()
        return self.get_source(sid)

    # ---------------------------------------------------------- table
    def insert_table(self, t: dict):
        with self._lock:
            c = self._conn()
            try:
                self._insert_table(c, t)
                c.commit()
            finally:
                c.close()

    def _insert_table(self, c, t):
        mapping = json.dumps(t["mapping"], ensure_ascii=False)
        c.execute(
            "INSERT INTO source_table(id,source_id,table_name,origin,file_name,"
            "file_format,sheet_name,sheet_index,header_row,enabled,mapping,"
            "mapping_version,mapping_status,current_version,pending_version,"
            "range_mode,sync_mode,created_at,updated_at,last_sync_at) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (t["id"], t["source_id"], t["table_name"], t["origin"], t["file_name"],
             t["file_format"], t["sheet_name"], t["sheet_index"], t["header_row"],
             int(t["enabled"]), mapping, t["mapping_version"], t["mapping_status"],
             t.get("current_version"), t.get("pending_version"),
             t.get("range_mode", "全量"), t.get("sync_mode", "手动"),
             t["created_at"], t["updated_at"], t.get("last_sync_at")))
        if t.get('sap_selection'):
            c.execute("INSERT INTO sap_selections VALUES(?,?)",(t["id"],json.dumps(t["sap_selection"])))

    def register_metadata(self, table, version):
        with self._lock:
            c = self._conn()
            try:
                c.execute("BEGIN IMMEDIATE")
                self._insert_table(c, table)
                self._insert_version(c, version)
                c.commit()
            finally:
                c.close()

    def update_sap_selections(self, source_id, connection):
        with self._lock:
            c=self._conn()
            try:
                rows=c.execute("SELECT t.id,s.selection FROM source_table t JOIN sap_selections s ON s.table_id=t.id WHERE t.source_id=?",(source_id,)).fetchall()
                for row in rows:
                    value=json.loads(row[1]);value['connection']=connection
                    c.execute("UPDATE sap_selections SET selection=? WHERE table_id=?",(json.dumps(value,ensure_ascii=False),row[0]))
                c.commit()
            finally:c.close()

    def sap_selection(self, tid):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT selection FROM sap_selections WHERE table_id=?",(tid,)).fetchone()
                return json.loads(row[0]) if row else None
            finally:
                c.close()

    def get_table(self, tid: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT * FROM source_table WHERE id=?", (tid,)).fetchone()
                return self._row_to_dict(row, "source_table") if row else None
            finally:
                c.close()

    def list_tables(self):
        with self._lock:
            c = self._conn()
            try:
                rows = c.execute(
                    "SELECT t.* FROM source_table t JOIN source s ON s.id=t.source_id "
                    "ORDER BY s.created_at ASC, s.id ASC, t.sheet_index ASC, t.id ASC"
                ).fetchall()
                return [self._row_to_dict(r, "source_table") for r in rows]
            finally:
                c.close()

    def table_references(self, tid: str):
        """返回引用源表的业务对象/数据对象，删除前用于保护已建模资产。"""
        refs = []
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT id,name FROM data_object WHERE main_table_id=?", (tid,)).fetchall()
                refs.extend({"kind": "数据对象", "id": r[0], "name": r[1]} for r in row)
                def contains_id(value):
                    if isinstance(value, dict):
                        return any(contains_id(v) for v in value.values())
                    if isinstance(value, list):
                        return any(contains_id(v) for v in value)
                    return value == tid
                for table_name, kind in (("data_object_version", "数据对象版本"), ("biz_object_version", "业务对象版本")):
                    for r in c.execute(f"SELECT id,object_id,definition FROM {table_name}").fetchall():
                        try:
                            definition = json.loads(r[2] or "{}")
                        except (TypeError, json.JSONDecodeError):
                            definition = {}
                        if contains_id(definition):
                            refs.append({"kind": kind, "id": r[0], "name": r[1]})
            finally:
                c.close()
        return refs

    def delete_table(self, tid: str):
        """删除源表元数据及其版本、取样记录。调用方必须先完成引用检查。"""
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT id FROM source_table WHERE id=?", (tid,)).fetchone()
                if not row:
                    return False
                c.execute("DELETE FROM sap_selections WHERE table_id=?", (tid,))
                c.execute("DELETE FROM sync_attempt WHERE table_id=?", (tid,))
                c.execute("DELETE FROM table_version WHERE table_id=?", (tid,))
                c.execute("DELETE FROM source_table WHERE id=?", (tid,))
                c.commit()
                return True
            finally:
                c.close()
    def update_table(self, tid: str, fields: dict):
        if not fields:
            return
        sets, vals = [], []
        for k, v in fields.items():
            if k == "mapping":
                v = json.dumps(v, ensure_ascii=False)
            sets.append(f"{k}=?")
            vals.append(v)
        vals.append(tid)
        with self._lock:
            c = self._conn()
            try:
                c.execute(f"UPDATE source_table SET {', '.join(sets)} WHERE id=?", vals)
                c.commit()
            finally:
                c.close()

    # ---------------------------------------------------------- version
    def insert_version(self, v: dict):
        with self._lock:
            c = self._conn()
            try:
                self._insert_version(c, v)
                c.commit()
            finally:
                c.close()

    def _insert_version(self, c, v):
        cols = json.dumps(v["columns"], ensure_ascii=False)
        snapshot = json.dumps(v["mapping_snapshot"], ensure_ascii=False)
        alerts = json.dumps(v["alerts"], ensure_ascii=False)
        c.execute(
            "INSERT INTO table_version(id,table_id,version_no,version_label,status,"
            "raw_sha256,structure_sha256,content_sha256,file_name,sheet_name,"
            "sheet_index,header_row,columns,mapping_version,mapping_snapshot,"
            "total_rows,valid_rows,bad_rows,duplicate_rows,conflict_rows,"
            "alerts,rows_path,created_at,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (v["id"], v["table_id"], v["version_no"], v["version_label"], v["status"],
             v["raw_sha256"], v["structure_sha256"], v["content_sha256"],
             v["file_name"], v["sheet_name"], v["sheet_index"], v["header_row"],
             cols, v["mapping_version"], snapshot, v["total_rows"], v["valid_rows"],
             v["bad_rows"], v["duplicate_rows"], v["conflict_rows"], alerts,
             v["rows_path"], v["created_at"], v.get("note", "")))

    def get_version(self, table_id: str, version_label: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute(
                    "SELECT * FROM table_version WHERE table_id=? AND version_label=?",
                    (table_id, version_label)).fetchone()
                return self._row_to_dict(row, "table_version") if row else None
            finally:
                c.close()

    def list_versions(self, table_id: str):
        with self._lock:
            c = self._conn()
            try:
                rows = c.execute(
                    "SELECT * FROM table_version WHERE table_id=? ORDER BY version_no DESC",
                    (table_id,)).fetchall()
                return [self._row_to_dict(r, "table_version") for r in rows]
            finally:
                c.close()

    def update_version(self, vid: str, fields: dict):
        if not fields:
            return
        sets, vals = [], []
        for k, v in fields.items():
            if k in ("mapping_snapshot", "alerts"):
                v = json.dumps(v, ensure_ascii=False)
            sets.append(f"{k}=?")
            vals.append(v)
        vals.append(vid)
        with self._lock:
            c = self._conn()
            try:
                c.execute(f"UPDATE table_version SET {', '.join(sets)} WHERE id=?", vals)
                c.commit()
            finally:
                c.close()

    # ---------------------------------------------------------- do_group（阶段二）
    def insert_group(self, g: dict):
        with self._lock:
            c = self._conn()
            try:
                c.execute("INSERT INTO do_group(id,name,created_at) VALUES(?,?,?)",
                          (g["id"], g["name"], g["created_at"]))
                c.commit()
            finally:
                c.close()

    def get_group(self, gid: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT * FROM do_group WHERE id=?", (gid,)).fetchone()
                return dict(row) if row else None
            finally:
                c.close()

    def get_group_by_name(self, name: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT * FROM do_group WHERE name=?", (name,)).fetchone()
                return dict(row) if row else None
            finally:
                c.close()

    def list_groups(self):
        with self._lock:
            c = self._conn()
            try:
                rows = c.execute("SELECT * FROM do_group ORDER BY created_at ASC, id ASC").fetchall()
                return [dict(r) for r in rows]
            finally:
                c.close()

    # ---------------------------------------------------------- data_object（阶段二）
    def insert_object(self, o: dict):
        with self._lock:
            c = self._conn()
            try:
                c.execute(
                    "INSERT INTO data_object(id,name,group_id,source_id,main_table_id,origin,"
                    "parent_object_id,parent_version_id,published_version_id,draft_version_id,"
                    "disabled_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (o["id"], o["name"], o.get("group_id"), o["source_id"], o["main_table_id"],
                     o["origin"], o.get("parent_object_id"), o.get("parent_version_id"),
                     o.get("published_version_id"), o.get("draft_version_id"),
                     o.get("disabled_at"), o["created_at"], o["updated_at"]))
                c.commit()
            finally:
                c.close()

    def get_object(self, oid: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT * FROM data_object WHERE id=?", (oid,)).fetchone()
                return dict(row) if row else None
            finally:
                c.close()

    def list_objects(self):
        with self._lock:
            c = self._conn()
            try:
                rows = c.execute(
                    "SELECT * FROM data_object ORDER BY created_at DESC, id DESC").fetchall()
                return [dict(r) for r in rows]
            finally:
                c.close()

    def delete_object(self, oid: str):
        with self._lock:
            c = self._conn()
            try:
                if not c.execute("SELECT 1 FROM data_object WHERE id=?", (oid,)).fetchone():
                    return False
                c.execute("DELETE FROM data_object_version WHERE object_id=?", (oid,))
                c.execute("DELETE FROM data_object WHERE id=?", (oid,))
                c.commit()
                return True
            finally:
                c.close()

    def update_object(self, oid: str, fields: dict):
        if not fields:
            return
        sets, vals = [], []
        for k, v in fields.items():
            sets.append(f"{k}=?")
            vals.append(v)
        vals.append(oid)
        with self._lock:
            c = self._conn()
            try:
                c.execute(f"UPDATE data_object SET {', '.join(sets)} WHERE id=?", vals)
                c.commit()
            finally:
                c.close()

    # ---------------------------------------------------------- data_object_version（阶段二）
    def insert_object_version(self, v: dict):
        definition = json.dumps(v["definition"], ensure_ascii=False)
        validation = json.dumps(v.get("validation") or {}, ensure_ascii=False)
        with self._lock:
            c = self._conn()
            try:
                c.execute(
                    "INSERT INTO data_object_version(id,object_id,version_no,state,"
                    "definition,validation,created_at,updated_at,published_at) "
                    "VALUES(?,?,?,?,?,?,?,?,?)",
                    (v["id"], v["object_id"], v["version_no"], v["state"], definition, validation,
                     v["created_at"], v["updated_at"], v.get("published_at")))
                c.commit()
            finally:
                c.close()

    def get_object_version(self, vid: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT * FROM data_object_version WHERE id=?", (vid,)).fetchone()
                return self._row_to_dict(row, "data_object_version") if row else None
            finally:
                c.close()

    def list_object_versions(self, oid: str):
        with self._lock:
            c = self._conn()
            try:
                rows = c.execute(
                    "SELECT * FROM data_object_version WHERE object_id=? ORDER BY version_no ASC",
                    (oid,)).fetchall()
                return [self._row_to_dict(r, "data_object_version") for r in rows]
            finally:
                c.close()

    def update_object_version(self, vid: str, fields: dict):
        if not fields:
            return
        sets, vals = [], []
        for k, v in fields.items():
            if k in ("definition", "validation"):
                v = json.dumps(v, ensure_ascii=False)
            sets.append(f"{k}=?")
            vals.append(v)
        vals.append(vid)
        with self._lock:
            c = self._conn()
            try:
                c.execute(f"UPDATE data_object_version SET {', '.join(sets)} WHERE id=?", vals)
                c.commit()
            finally:
                c.close()

    # ---------------------------------------------------------- attempt
    def insert_attempt(self, a: dict):
        details = json.dumps(a.get("details", {}), ensure_ascii=False)
        with self._lock:
            c = self._conn()
            try:
                c.execute(
                    "INSERT INTO sync_attempt(id,table_id,attempted_at,file_name,raw_sha256,"
                    "content_sha256,result,code,message,details) VALUES(?,?,?,?,?,?,?,?,?,?)",
                    (a["id"], a["table_id"], a["attempted_at"], a["file_name"],
                     a["raw_sha256"], a["content_sha256"], a["result"], a["code"],
                     a["message"], details))
                c.commit()
            finally:
                c.close()

    # ---------------------------------------------------------- biz_group（阶段三）
    def insert_biz_group(self, g: dict):
        with self._lock:
            c = self._conn()
            try:
                c.execute("INSERT INTO biz_group(id,name,created_at) VALUES(?,?,?)",
                          (g["id"], g["name"], g["created_at"]))
                c.commit()
            finally:
                c.close()

    def get_biz_group(self, gid: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT * FROM biz_group WHERE id=?", (gid,)).fetchone()
                return dict(row) if row else None
            finally:
                c.close()

    def get_biz_group_by_name(self, name: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT * FROM biz_group WHERE name=?", (name,)).fetchone()
                return dict(row) if row else None
            finally:
                c.close()

    def list_biz_groups(self):
        with self._lock:
            c = self._conn()
            try:
                rows = c.execute("SELECT * FROM biz_group ORDER BY created_at ASC, id ASC").fetchall()
                return [dict(r) for r in rows]
            finally:
                c.close()

    # ---------------------------------------------------------- biz_object（阶段三）
    def insert_biz_object(self, o: dict):
        with self._lock:
            c = self._conn()
            try:
                c.execute(
                    "INSERT INTO biz_object(id,name,group_id,origin,draft_version_id,"
                    "published_version_id,created_at,updated_at,disabled_at) "
                    "VALUES(?,?,?,?,?,?,?,?,?)",
                    (o["id"], o["name"], o.get("group_id"), o["origin"],
                     o.get("draft_version_id"), o.get("published_version_id"),
                     o["created_at"], o["updated_at"], o.get("disabled_at")))
                c.commit()
            finally:
                c.close()

    def get_biz_object(self, bid: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT * FROM biz_object WHERE id=?", (bid,)).fetchone()
                return dict(row) if row else None
            finally:
                c.close()

    def list_biz_objects(self):
        with self._lock:
            c = self._conn()
            try:
                rows = c.execute(
                    "SELECT * FROM biz_object ORDER BY created_at DESC, id DESC").fetchall()
                return [dict(r) for r in rows]
            finally:
                c.close()

    def delete_biz_object(self, bid: str):
        with self._lock:
            c = self._conn()
            try:
                if not c.execute("SELECT 1 FROM biz_object WHERE id=?", (bid,)).fetchone():
                    return False
                c.execute("DELETE FROM biz_object_version WHERE object_id=?", (bid,))
                c.execute("DELETE FROM biz_object WHERE id=?", (bid,))
                c.commit()
                return True
            finally:
                c.close()

    def update_biz_object(self, bid: str, fields: dict):
        if not fields:
            return
        sets, vals = [], []
        for k, v in fields.items():
            sets.append(f"{k}=?")
            vals.append(v)
        vals.append(bid)
        with self._lock:
            c = self._conn()
            try:
                c.execute(f"UPDATE biz_object SET {', '.join(sets)} WHERE id=?", vals)
                c.commit()
            finally:
                c.close()

    # ---------------------------------------------------------- biz_object_version（阶段三）
    def list_biz_object_versions_for_scan(self):
        with self._lock:
            c = self._conn()
            try:
                return c.execute("SELECT v.id,o.name,v.definition FROM biz_object_version v JOIN biz_object o ON o.id=v.object_id").fetchall()
            finally:
                c.close()

    def insert_biz_object_version(self, v: dict):
        definition = json.dumps(v["definition"], ensure_ascii=False)
        validation = json.dumps(v.get("validation") or {}, ensure_ascii=False)
        with self._lock:
            c = self._conn()
            try:
                c.execute(
                    "INSERT INTO biz_object_version(id,object_id,version_no,state,"
                    "definition,validation,created_at,updated_at,published_at) "
                    "VALUES(?,?,?,?,?,?,?,?,?)",
                    (v["id"], v["object_id"], v["version_no"], v["state"], definition, validation,
                     v["created_at"], v["updated_at"], v.get("published_at")))
                c.commit()
            finally:
                c.close()

    def get_biz_object_version(self, vid: str):
        with self._lock:
            c = self._conn()
            try:
                row = c.execute("SELECT * FROM biz_object_version WHERE id=?", (vid,)).fetchone()
                return self._row_to_dict(row, "biz_object_version") if row else None
            finally:
                c.close()

    def list_biz_object_versions(self, bid: str):
        with self._lock:
            c = self._conn()
            try:
                rows = c.execute(
                    "SELECT * FROM biz_object_version WHERE object_id=? ORDER BY version_no ASC",
                    (bid,)).fetchall()
                return [self._row_to_dict(r, "biz_object_version") for r in rows]
            finally:
                c.close()

    def update_biz_object_version(self, vid: str, fields: dict):
        if not fields:
            return
        sets, vals = [], []
        for k, v in fields.items():
            if k in ("definition", "validation"):
                v = json.dumps(v, ensure_ascii=False)
            sets.append(f"{k}=?")
            vals.append(v)
        vals.append(vid)
        with self._lock:
            c = self._conn()
            try:
                c.execute(f"UPDATE biz_object_version SET {', '.join(sets)} WHERE id=?", vals)
                c.commit()
            finally:
                c.close()

