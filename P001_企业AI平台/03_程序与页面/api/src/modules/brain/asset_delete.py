"""建模目录删除：预检与提交复用同一套引用规则。"""
import json
import sqlite3
from contextlib import closing

from engine import ApiError
from models_engine import _ensure, _hash, now_str, read_state

# 名称、主记录、主键、从记录及外键。SQL 标识符只取自此表。
ASSETS = {
    "table": ("源表", "source_table", "id", ("table_version", "sap_selections", "sync_attempt"), "table_id"),
    "data": ("数据对象", "data_object", "id", ("data_object_version",), "object_id"),
    "biz": ("业务对象", "biz_object", "id", ("biz_object_version",), "object_id"),
    "metric": ("指标模型", "md.metric_models", "family", ("md.metric_versions",), "model_id"),
    "business": ("业务模型", "md.biz_models", "family", ("md.biz_versions",), "model_id"),
}


def snapshot(db, kind, key):
    label, table, pk, children, fk = ASSETS[kind]
    row = db.execute(f"SELECT * FROM {table} WHERE {pk}=?", (key,)).fetchone()
    if not row:
        raise ApiError(404, "ASSET_MISSING", label + "已不存在，请刷新。")
    result = {table: dict(row)}
    for child in children:
        # 不归档连接信息或执行日志
        if child in ("sap_selections", "sync_attempt"):
            continue
        result[child] = [dict(r) for r in db.execute(
            f"SELECT * FROM {child} WHERE {fk}=? ORDER BY version_no", (key,))]
    return result


def object_links(db, kind, ids):
    table = "data_object" if kind == "table" else "biz_object"
    label = "数据对象" if kind == "table" else "业务对象"
    if kind == "data":
        for row in db.execute("SELECT * FROM data_object WHERE origin='inherit'"):
            if row["parent_object_id"] in ids:
                yield "继承的数据对象「" + row["name"] + "」"
    for row in db.execute(f"""SELECT o.name,v.version_no,v.definition FROM {table} o
            JOIN {table}_version v ON v.object_id=o.id
            AND v.id IN (o.draft_version_id,o.published_version_id)"""):
        definition = json.loads(row["definition"])
        if kind == "table":
            links = {definition.get("main_table_id")}
            links.update(j.get("table_id") for j in definition.get("joins", []))
            links.update((a.get("mapping") or {}).get("table_id") for a in definition.get("attributes", []))
        else:
            links = {o.get("object_id") for o in definition.get("objects", [])}
            links.update(m.get("object_id") for a in definition.get("attrs", []) for m in a.get("mappings", []))
        if links & ids:
            yield f'{label}「{row["name"]}」v{row["version_no"]}'


def model_links(db, kind, ids, family):
    for target in ("metric", "business"):
        label, _, _, (versions,), _ = ASSETS[target]
        for row in db.execute(f"SELECT * FROM {versions} WHERE state IN (0,1,2)"):
            if target == kind and row["model_id"] == family:
                continue
            r = json.loads(row["payload"])
            meta = r[15]
            if target == "business":
                graph = r[9]
                names = [n.get("name") for n in graph.get("nodes", [])]
                names.extend(e.get("mid") for e in graph.get("edges", []))
                links = {"biz": {str(n).rsplit(" · ", 1)[-1] for n in names},
                         "metric": {m.get("id") for m in meta.get("bindings") or []}}
            else:
                nodes = (meta.get("cfg") or {}).get("nodes") or []
                links = {"business": {meta.get("joinModel"), meta.get("verifyModel")},
                         "metric": {n.get("id") for n in nodes if n.get("k") == "ref"},
                         "data": {n.get("id") for n in nodes if n.get("k") == "obj"}}
            if ids & links.get(kind, set()):
                yield f'{label}「{r[0]}」v{row["version_no"]}'


def references(db, kind, key, versions, coordination):
    ids = {key}
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='knowledge_model'").fetchone():
        from knowledge_support import links
        target = {"biz":"business","business":"business_model"}.get(kind,kind)
        for edge in links(db):
            ref=edge["ref"]
            if ref.get("asset_type")==target and ref.get("asset_id")==key:
                yield f"知识模型「{edge['name']}」v{edge['version']}（{edge['state']}）"
        if kind=='table':
            for r in db.execute("SELECT name,definition FROM knowledge_model WHERE state IN ('草稿','已发布并启用')"):
                if any(m.get('table_id')==key for m in json.loads(r[1]).get('mappings',[]) if isinstance(m,dict)):
                    yield f"知识模型「{r[0]}」的字段映射"
    if kind in ("table", "data"):
        yield from object_links(db, kind, ids)
    if kind == "table":
        return
    ids.update(v["id"] for v in versions)
    if kind == "data":
        ids.update("src_" + key.replace("-", "_") + "_v" + str(v["version_no"]) for v in versions)
    yield from model_links(db, kind, ids, key)
    if coordination and kind in ("business", "metric"):
        # 画像、术语与活动规则按同一 ID 的最新登记生效，流程另保留可启用版本。
        for row in db.execute("""SELECT * FROM co.resources r WHERE r.status <> 'registered'
               OR NOT EXISTS (SELECT 1 FROM co.resources n WHERE n.kind=r.kind
                              AND n.id=r.id AND n.version>r.version)"""):
            cfg = json.loads(row["config"])
            pin = cfg.get("pin") or {}
            links = {pin.get("model_id")} if kind == "business" else set(cfg.get("metric_ids") or [])
            if links & ids:
                label = {"flow": "编排流程", "task": "自动化任务", "profile": "画像",
                         "activity": "活动规则", "term": "术语", "strategy": "策略"}.get(row["kind"], row["kind"])
                yield f'{label}「{cfg.get("name") or row["id"]}」v{row["version"]}'


def execute(h, body):
    kind = body.get("kind") if isinstance(body, dict) else None
    ids = body.get("ids") if isinstance(body, dict) else None
    if (not isinstance(kind, str) or kind not in ASSETS or not isinstance(ids, list) or not ids
            or not all(isinstance(i, str) and i.strip() for i in ids)
            or (kind != "table" and len(ids) != 1)):
        raise ApiError(400, "INVALID_TARGET", "请选择有效的删除目标。")
    label, table, pk, children, fk = ASSETS[kind]
    model = pk == "family"
    coordination = h.model_db.with_name("coordination.sqlite")
    with closing(sqlite3.connect(h.model_db)) as models:
        _ensure(models)
    with closing(h.engine.store._conn()) as db, db:
        db.execute("ATTACH DATABASE ? AS md", (str(h.model_db),))
        attached = coordination.exists()
        if attached:
            db.execute("ATTACH DATABASE ? AS co", (str(coordination),))
        db.execute("BEGIN IMMEDIATE")
        targets = {key: snapshot(db, kind, key) for key in ids}
        token = _hash([kind, targets])
        names, blocked = [], []
        for key, data in targets.items():
            versions = data[children[0]]
            name = data[table]["table_name" if kind == "table" else "name"]
            names.append(f"{label}「{name}」（{len(versions)} 个版本）")
            if kind == "metric":
                titles = {json.loads(v["payload"])[15].get("title") or "默认口径" for v in versions}
                names[-1] += "，包含全部口径：" + "、".join(sorted(titles))
            for ref in sorted(set(references(db, kind, key, versions, attached))):
                blocked.append(f"「{name}」被{ref}引用")
        if body.get("preview") is True:
            return dict(names=names, blocked=blocked, token=token)
        if blocked:
            raise ApiError(409, "REFERENCED", "请先解除引用或删除引用者。"+ "；".join(blocked))
        if body.get("token") != token:
            raise ApiError(409, "STALE_TARGET", "删除目标已变化，请刷新后重新确认。")
        archive = "md.deleted_assets" if model else "main.deleted_assets"
        db.execute(f"CREATE TABLE IF NOT EXISTS {archive}(kind TEXT,asset_id TEXT,deleted_at TEXT,snapshot TEXT)")
        stamp = now_str()
        for key, data in targets.items():
            db.execute(f"INSERT INTO {archive} VALUES(?,?,?,?)", (kind, key, stamp, json.dumps(data, ensure_ascii=False)))
            for child in children:
                db.execute(f"DELETE FROM {child} WHERE {fk}=?", (key,))
            db.execute(f"DELETE FROM {table} WHERE {pk}=?", (key,))
        if model:
            current = read_state(db)
            rev, state = current["rev"] + 1, current["state"]
            db.execute("INSERT OR REPLACE INTO md.meta(key,value) VALUES('rev',?)", (str(rev),))
            db.execute("INSERT INTO md.revisions(rev,created_at,state_hash,summary,state_json) VALUES(?,?,?,?,?)",
                       (rev, stamp, _hash(state), "删除" + names[0], json.dumps(state, ensure_ascii=False)))
        return dict(deleted=list(targets))
