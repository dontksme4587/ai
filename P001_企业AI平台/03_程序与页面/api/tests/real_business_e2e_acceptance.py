"""真实 SAP 业务对象取数验收。

只读取当前本机开发库中已发布的 SAP 业务对象，并通过正式的 sampling
服务链路向 SAP 发起一次关联取样。不会写入业务对象、实例数据或凭据。
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "api" / "src"
sys.path[:0] = [str(SRC / "modules" / "brain"), str(SRC / "modules"), str(SRC)]

from store import Store  # noqa: E402
from objects_engine import ObjectsEngine  # noqa: E402
import sampling  # noqa: E402


def find_published_sap_business_object(store: Store):
    for item in store.list_biz_objects():
        if not item.get("published_version_id") or item.get("disabled_at"):
            continue
        version = store.get_biz_object_version(item.get("published_version_id"))
        if not version:
            continue
        definition = version.get("definition") or {}
        for ref in definition.get("objects", []):
            obj = store.get_object(ref.get("object_id"))
            if not obj or obj.get("published_version_id") is None:
                continue
            obj_version = store.get_object_version(obj["published_version_id"])
            if not obj_version:
                continue
            table = store.get_table(obj_version["definition"].get("main_table_id"))
            if table and table.get("file_format") == "sap_metadata":
                return item, version, definition
    return None


def main() -> int:
    data_dir = Path(os.environ.get("P001_DATA_DIR", Path(os.environ["LOCALAPPDATA"]) / "P001" / "development-02"))
    store = Store(str(data_dir))
    engine = ObjectsEngine(store, str(data_dir), "real-business-e2e")
    found = find_published_sap_business_object(store)
    if not found:
        raise SystemExit("没有找到已发布 SAP 业务对象，未执行查询")
    item, version, definition = found
    result = sampling.run(engine, "business", definition, preview=True)
    if not result.get("evidence"):
        raise SystemExit("真实业务对象取样未返回 SAP evidence")
    evidence = [x for x in result["evidence"] if x.get("kind") == "sap"]
    if not evidence:
        raise SystemExit("真实业务对象取样未返回 SAP evidence")
    if not result.get("passed"):
        raise SystemExit("业务对象真实取样未通过：" + "；".join(result.get("notes") or []))
    plans = result.get("plans") or []
    print(json.dumps({
        "business_object": item.get("name"),
        "version": version.get("version_no"),
        "passed": result.get("passed"),
        "view_totals": [(x.get("name"), x.get("total")) for x in result.get("views", [])],
        "plan_ids": [x.get("plan_id") for x in plans],
        "strategies": [x.get("strategy") for x in plans],
        "routes": [x.get("route") for x in plans],
        "evidence": [{
            "sid": x.get("sid"),
            "client": x.get("client"),
            "returned": x.get("returned"),
            "selected": x.get("selected"),
            "source_time": x.get("source_time"),
            "sql_present": bool(x.get("sql")),
        } for x in evidence],
        "notes": result.get("notes"),
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
