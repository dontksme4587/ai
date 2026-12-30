"""Deterministic query-plan compiler for enterprise-brain retrieval.

The module accepts a logical plan assembled from published models. It never
accepts SQL text and never calls a source system. Source adapters consume the
compiled plan after these structural checks.
"""
from collections import Counter
import hashlib
import json


class PlanCompilationError(ValueError):
    """Raised when a logical plan cannot be compiled safely."""


MAX_TABLES = 12
MAX_FIELDS = 800
MAX_LINKS = 100
MAX_FILTERS = 2000


def compile_plan(plan, *, context="sample"):
    """Validate and annotate a logical plan.

    Returns ``(plan_copy, execution_meta)``. The SQL renderer remains an
    adapter concern. ``single_sql`` is the only SAP strategy enabled today.
    """
    if not isinstance(plan, dict):
        raise PlanCompilationError("查询计划必须是对象。")
    tables = plan.get("tables")
    links = plan.get("links", [])
    filters = plan.get("filters", [])
    if not isinstance(tables, list) or not tables:
        raise PlanCompilationError("查询计划缺少源表。")
    if not isinstance(links, list) or not isinstance(filters, list):
        raise PlanCompilationError("查询计划的关系或条件格式无效。")
    if len(tables) > MAX_TABLES:
        raise PlanCompilationError(f"查询计划最多引用 {MAX_TABLES} 个源表。")
    if sum(len(t.get("cols", [])) for t in tables) > MAX_FIELDS:
        raise PlanCompilationError(f"查询计划最多登记 {MAX_FIELDS} 个字段。")
    if len(links) > MAX_LINKS or len(filters) > MAX_FILTERS:
        raise PlanCompilationError("查询计划的关系或条件数量超过限制。")

    roots = [i + 1 for i, t in enumerate(tables)
             if isinstance(t, dict) and t.get("kind") == "ROOT"]
    if not roots:
        raise PlanCompilationError("查询计划缺少主表。")

    names = []
    for i, table in enumerate(tables, 1):
        if not isinstance(table, dict) or not table.get("tab"):
            raise PlanCompilationError(f"T{i} 缺少源表名称。")
        cols = table.get("cols")
        if not isinstance(cols, list) or not cols:
            raise PlanCompilationError(f"T{i} 缺少字段投影。")
        names.append(str(table["tab"]).upper())
        if table.get("kind") not in ("ROOT", "INNER", "LEFT"):
            raise PlanCompilationError(f"T{i} 的关联类型无效。")

    incoming = Counter()
    for edge in links:
        if not isinstance(edge, dict):
            raise PlanCompilationError("查询计划包含无效关联。")
        li, ri = edge.get("li"), edge.get("ri")
        if not isinstance(li, int) or not isinstance(ri, int) or not (1 <= li < ri <= len(tables)):
            raise PlanCompilationError("查询计划包含越界或反向关联。")
        if edge.get("lf") not in tables[li - 1]["cols"] or edge.get("rf") not in tables[ri - 1]["cols"]:
            raise PlanCompilationError("查询计划关联字段未包含在投影字段中。")
        incoming[ri] += 1

    if context != "keys":
        for i, table in enumerate(tables, 1):
            if table.get("kind") != "ROOT" and not incoming[i]:
                raise PlanCompilationError(f"T{i} 没有进入关联，不能执行。")

    duplicate_sources = sorted(name for name, count in Counter(names).items() if count > 1)
    risk_flags = []
    if duplicate_sources:
        risk_flags.append("DUPLICATE_SOURCE_TABLE")
    if len(tables) >= 7:
        risk_flags.append("HIGH_JOIN_COUNT")
    if len(links) >= 10:
        risk_flags.append("HIGH_RELATION_COUNT")

    # The SAP adapter currently supports one source-side dynamic SELECT.
    # This metadata is the seam for a future source-side staged adapter.
    # The plan id is deterministic. It identifies the logical plan without
    # storing credentials or raw business rows, and lets later evidence point
    # back to the exact structure that was compiled.
    canonical = json.dumps(plan, ensure_ascii=False, sort_keys=True,
                           separators=(",", ":"))
    plan_id = "qp_" + hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:20]
    meta = {
        "compiler": "enterprise-brain.query-planner.v1",
        "plan_id": plan_id,
        "plan_version": 1,
        "context": context,
        "strategy": "single_sql",
        "strategy_status": "enabled",
        "risk_flags": risk_flags,
        "table_count": len(tables),
        "field_count": sum(len(t.get("cols", [])) for t in tables),
        "link_count": len(links),
        "filter_count": len(filters),
        "duplicate_source_tables": duplicate_sources,
        "staged_strategy": "planned_not_enabled",
    }
    return dict(plan), meta
