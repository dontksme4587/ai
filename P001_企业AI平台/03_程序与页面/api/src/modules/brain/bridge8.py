# -*- coding: utf-8 -*-
"""模型目录桥接：只读真实业务对象/数据对象的已发布版本，不产生任何示例记录。

返回结构（供「模型目录.html」/「/catalog9.json」消费）：
  {
    data: [ {id,name,v,version_id,active,status,source,cols,rows,total,row_scope,versions,grain} ],
    biz:  [ {id,name,v,version_id,active,status,cols,refs,attr_scopes,grain} ],
    errors: [ "对象名 · 原因" ]
  }
- data/biz 列出每个对象的**全部已发布历史版本**：active=true 仅当前最新已发布且未停用的版本（可供新选）；
  历史版本（被替代）与停用对象保留为 active=false，保证既有模型锁定版本引用可读、可回放，但不可新选。
- 默认只返回元数据，旧文件指标试算按 include_rows 单独读取锁定文件快照。
  交易事实仍以源系统为准，图谱页面默认只展示结构。正式实例查看应按业务对象整体关系重新取样。
"""
from __future__ import annotations

import hashlib
import json


def _mapping_version(value, fallback):
    raw = json.dumps(value or [], ensure_ascii=False, sort_keys=True,
                     separators=(",", ":"))
    return "map_" + hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16] if raw != "[]" else str(fallback)


def mapping_id(d):
    # Identity is independent of the containing object's display name/status.
    keys = ("source_id", "main_table_id", "joins", "attributes", "objects", "attrs")
    return _mapping_version({k: d[k] for k in keys if k in d}, "unbound")


def physical_fields(de, d):
    result = []
    tables = {}
    for attr in d.get("attributes", []):
        m = attr.get("mapping") or {}
        tid = m.get("table_id")
        if m.get("type") != "direct" or not tid:
            result.append(dict(name=attr["name"], status="未直接映射"))
            continue
        if tid not in tables:
            tables[tid] = de._table(tid) or {}
        table = tables[tid]
        field = next((x for x in table.get("mapping") or [] if x["pos"] == m.get("pos")), {})
        raw = field.get("raw")
        expected = m.get("field") or raw
        status = "有效" if raw and expected == raw and table.get("enabled") else "来源已变化或停用"
        result.append(dict(name=attr["name"], table_id=tid, table=table.get("table_name"),
                           field=expected, current=raw, status=status,
                           version=table.get("mapping_version")))
    return result


def catalog(de, be, *, include_rows=False):
    out = {"data": [], "biz": [], "errors": []}
    store = getattr(de, "store", None)

    # ---------------- 数据对象（可作指标输入）
    try:
        rows = de.list_objects()["objects"]
    except Exception as e:
        rows = []
        out["errors"].append("数据对象目录读取失败：%s" % e)
    for row in rows:
        oid = row["id"]
        try:
            versions = store.list_object_versions(oid) if store else []
            if not versions:
                num = row.get("published_version_no")
                if num:
                    doc = de.version_replay(oid, num)
                    versions = [{"version_no": num, "state": "published", "definition": doc["definition"],
                                 "validation": doc.get("validation") or {}}]
            disabled = row.get("status") == "disabled"
            current_num = row.get("published_version_no") if not disabled else None
            for v in versions:
                st = v.get("state")
                num = v.get("version_no")
                if not (v.get("published_at") or st in ("published", "superseded", "retired")):
                    continue
                try:
                    doc = v
                    d = doc["definition"]
                    validation = doc.get("validation") or v.get("validation") or {}
                    sample = de._preview(d, validation, True) if include_rows else {}
                    item = {
                        "id": oid,
                        "name": d.get("name") or row.get("name"),
                        "v": num,
                        "version_id": v.get("id"),
                        "active": bool((not disabled) and current_num == num and st == "published"),
                        "status": "disabled" if disabled else st,
                        "owner_status": row.get("status"),
                        "source": row.get("source_name") or "",
                        "cols": [a["name"] for a in d.get("attributes", [])],
                        "rows": sample.get("rows") or [],
                        "total": int(sample.get("total_rows") or len(sample.get("rows") or [])),
                        "row_scope": "validation_snapshot" if include_rows else "metadata_only",
                        "fields": physical_fields(de, d),
                        "identity": [a["name"] for a in d.get("attributes", []) if a.get("unique_key")],
                        "instance_policy": "temporary_validation_only",
                        "versions": (validation or {}).get("computed", {}).get("tables", []),
                        "grain": d.get("grain") or "",
                        "mapping_version": mapping_id(d),
                    }
                    out["data"].append(item)
                except Exception as e:
                    out["errors"].append("%s v%s 读取失败：%s" % (row.get("name"), num, e))
        except Exception as e:
            out["errors"].append("%s 读取失败：%s" % (row.get("name"), e))

    # ---------------- 业务对象（可作业务模型节点）
    try:
        brows = be.list_objects()["objects"]
    except Exception as e:
        brows = []
        out["errors"].append("业务对象目录读取失败：%s" % e)
    for row in brows:
        bid = row["id"]
        try:
            versions = store.list_biz_object_versions(bid) if store else []
            if not versions:
                num = row.get("published_version_no")
                if num:
                    doc = be.version_replay(bid, num)
                    versions = [{"version_no": num, "state": "published", "definition": doc["definition"],
                                 "validation": doc.get("validation") or {}}]
            disabled = row.get("status") == "disabled"
            current_num = row.get("published_version_no") if not disabled else None
            for v in versions:
                st = v.get("state")
                num = v.get("version_no")
                if not (v.get("published_at") or st in ("published", "superseded", "retired")):
                    continue
                try:
                    doc = v
                    d = doc["definition"]
                    attrs = d.get("attrs", [])
                    item = {
                        "id": bid,
                        "name": d.get("name") or row.get("name"),
                        "v": num,
                        "version_id": v.get("id"),
                        "active": bool((not disabled) and current_num == num and st == "published"),
                        "status": "disabled" if disabled else st,
                        "owner_status": row.get("status"),
                        "cols": [a["name"] for a in attrs],
                        "refs": [[m["object_id"], m.get("object_version_no"), m.get("attr_name"), a["name"]]
                                 for a in attrs for m in (a.get("mappings") or [])],
                        "identity": [a["name"] for a in attrs if a.get("key") or a.get("is_key") or a.get("is_identity")], "attr_scopes": {a["name"]: a.get("scope") for a in attrs},
                        "grain": d.get("grain") or "",
                        "mapping_version": mapping_id(d),
                    }
                    out["biz"].append(item)
                except Exception as e:
                    out["errors"].append("%s v%s 读取失败：%s" % (row.get("name"), num, e))
        except Exception as e:
            out["errors"].append("%s 读取失败：%s" % (row.get("name"), e))
    return out
