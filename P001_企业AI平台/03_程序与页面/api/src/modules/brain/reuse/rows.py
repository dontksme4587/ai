# -*- coding: utf-8 -*-
"""
行分类：坏行 / 重复 / 冲突 / 版本 diff（阶段一适配版）

来源：任务39 A 集成/core/rows.py（只读复制，语义不改）。
保留：坏行隔离、完全重复保留首行、同主键不同值判冲突、diff 按关联键新增/删除/改值。
适配：
  · 传入 classify 的 header 已按列位置唯一化（重名列 `备注#6`/`备注#7`）；
  · 类型/日期/单位检查改为按本批角色枚举（关联键/普通属性/数值字段/单位字段/时间字段）；
  · 有效行口径：valid_rows = total - bad - duplicate - conflict（≥0）。
"""
import hashlib
import json
from decimal import Decimal, InvalidOperation
import re
from datetime import datetime

from . import canonical

DATE_RE = re.compile(r"^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$")
DECIMAL_COMMA = re.compile(r"^[+-]?\d{1,3}(\.\d{3})*,\d+$")


def _valid_date(value: str) -> bool:
    m = DATE_RE.match(value)
    if not m:
        return False
    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    try:
        datetime(y, mo, d)
        return True
    except ValueError:
        return False


def _number_ok(value: str) -> bool:
    s = value.replace(",", "")
    try:
        return Decimal(s).is_finite()
    except InvalidOperation:
        return False


def _declared_type(role: str) -> str:
    return "number" if role == "数值字段" else ""


def classify(header_unique: list, body: list, mapping: list, header_row: int) -> dict:
    entries, keys = {}, []
    for m in mapping:
        u = header_unique[m["pos"]]
        entries[u] = m
        if m["role"] == "关联键":
            keys.append(u)

    bad, valid, by_key, order, seen_hash = [], {}, {}, [], {}
    for idx, row in enumerate(body):
        row_no = header_row + idx + 1
        cells, reasons = {}, []
        for i, u in enumerate(header_unique):
            raw = row[i] if i < len(row) else None
            m = entries.get(u, {})
            cells[u] = canonical.normalize_cell(raw, _declared_type(m.get("role", "")))

        key = tuple(cells.get(k, "") for k in keys)
        if any(k == "" for k in key):
            reasons.append("missing_key")

        for u, m in entries.items():
            v = cells[u]
            if v == "":
                continue
            role = m.get("role", "")
            if role == "数值字段" and not _number_ok(v):
                reasons.append(f"not_number:{u}")
            elif role == "时间字段" and not _valid_date(v):
                reasons.append(f"invalid_date:{u}")

        if reasons:
            bad.append({"row_no": row_no, "key": list(key), "reasons": reasons, "cells": cells})
            continue

        # 未配置关联键时仅按整行判重，不能把所有行判成同一业务键。
        values = [None if i >= len(row) or row[i] is None else cells[u]
                  for i, u in enumerate(header_unique)]
        if not keys:
            key = tuple(values)
        original = [getattr(v, "raw", v) for v in row]
        row_hash = hashlib.sha256(
            json.dumps(values, ensure_ascii=False).encode("utf-8")).hexdigest()
        rec = {"row_no": row_no, "key": list(key), "cells": cells, "row_hash": row_hash, "raw_cells": original}
        if row_hash not in seen_hash:
            by_key.setdefault(key, []).append(rec)
        seen_hash.setdefault(row_hash, []).append(rec)
        if key not in valid:
            valid[key] = rec
            order.append(key)

    duplicates, conflicts = [], []
    for rh, recs in seen_hash.items():
        if len(recs) > 1:
            duplicates.extend(recs[1:])
    for _key, recs in by_key.items():
        if len({r["row_hash"] for r in recs}) > 1:
            conflicts.extend(recs[1:])

    total = len(body)
    counts = {"total_rows": total, "bad_rows": len(bad),
              "duplicate_rows": len(duplicates), "conflict_rows": len(conflicts)}
    counts["valid_rows"] = max(0, total - counts["bad_rows"] - counts["duplicate_rows"]
                               - counts["conflict_rows"])
    return {"valid": valid, "order": order, "bad_rows": bad,
            "duplicates": duplicates, "conflicts": conflicts, "counts": counts}


def diff_against(prev_valid: dict, cur_valid: dict, header_unique: list) -> dict:
    prev_keys, cur_keys = set(prev_valid), set(cur_valid)
    added, removed, changed = [], [], []
    for k in sorted(cur_keys - prev_keys):
        added.append({"key": list(k)})
    for k in sorted(prev_keys - cur_keys):
        removed.append({"key": list(k)})
    for k in sorted(prev_keys & cur_keys):
        old, new = prev_valid[k]["cells"], cur_valid[k]["cells"]
        changed_cols = []
        for name in header_unique:
            if old.get(name, "") != new.get(name, ""):
                changed_cols.append({"column": name, "old": old.get(name, ""),
                                     "new": new.get(name, "")})
        if changed_cols:
            changed.append({"key": list(k), "changes": changed_cols})
    return {"added": added, "removed": removed, "changed": changed,
            "counts": {"added": len(added), "removed": len(removed), "changed": len(changed)}}
