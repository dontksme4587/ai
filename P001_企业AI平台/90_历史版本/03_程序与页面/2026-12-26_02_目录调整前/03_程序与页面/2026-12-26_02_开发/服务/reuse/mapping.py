# -*- coding: utf-8 -*-
"""
结构比对（阶段一适配版）

来源思路：任务39 A 集成/core/mapping.py 的 compare（加/删/改名/改序告警）。
本批按契约第 2/4.10 节重写比对口径：
  · 结构签名 = header_row + 原始列名列表；
  · 改名对按位置配对（旧列序 ↔ 新列序）；仅改列名也必须判结构变化（修复 R-04）；
  · 告警：added / removed / renamed / order_change / header_row_change / blocking。
"""


def compare_structure(old_columns: list, old_header_row: int,
                      new_columns: list, new_header_row: int) -> dict:
    old_set, new_set = set(old_columns), set(new_columns)
    added = [c for c in new_columns if c not in old_set]
    removed = [c for c in old_columns if c not in new_set]

    renamed = []
    if len(removed) == len(added) and removed:
        for old, new in zip(removed, added):
            renamed.append({"from": old, "to": new})
    elif removed and added:
        # 数量不等：按位置尽量配对，剩余记入 added/removed
        pair_n = min(len(removed), len(added))
        for i in range(pair_n):
            renamed.append({"from": removed[i], "to": added[i]})
        added = added[pair_n:]
        removed = removed[pair_n:]

    order_change = bool(old_set == new_set and old_columns != list(new_columns))
    header_row_change = None if old_header_row == new_header_row else new_header_row
    structural = bool(added or removed or renamed or order_change or header_row_change)
    return {"alerts": {"added": added, "removed": removed, "renamed": renamed,
                       "order_change": order_change, "header_row_change": header_row_change,
                       "blocking": structural},
            "blocking": structural}
