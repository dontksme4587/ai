"""Deterministic query-plan compiler for enterprise-brain retrieval.

The module accepts a logical plan assembled from published models. It never
accepts SQL text and never calls a source system. Source adapters consume the
compiled plan after these structural checks.
"""
from collections import Counter
import hashlib
import os
from pathlib import Path
import re
import json
import brain_config


class PlanCompilationError(ValueError):
    """Raised when a logical plan cannot be compiled safely."""


def limit(key):
    return brain_config.number("query_planner",key)

def weight(key):
    return brain_config.decimal("query_planner",key)



def resolve_reference(signature):
    # Registry is version-controlled, never supplied by the browser.
    try:
        entries = json.loads(Path(__file__).with_name('query_assets.json').read_text(encoding='utf8'))
    except (ValueError,OSError) as exc:
        raise PlanCompilationError("预定义查询目录读取失败。") from exc
    if not isinstance(entries,list):
        raise PlanCompilationError("预定义查询目录格式无效。")
    selected = None
    seen = set()
    for e in entries:
        if (not isinstance(e,dict) or set(e)!={'id','version','method','shape','enabled'}
                or e['method'] not in ('D02.VIEW','D04.CDS','D02.TEMPLATE')
                or type(e['version']) is not int or e['version']<1 or type(e['enabled']) is not bool
                or not isinstance(e['id'],str) or not re.fullmatch('[A-Z][A-Z0-9_]{0,29}',e['id'])
                or not re.fullmatch('shape_[0-9a-f]{24}',str(e['shape']))
                or (e['id'],e['version']) in seen):
            raise PlanCompilationError("预定义查询须为唯一的受控编号、版本、方式与计划结构。")
        seen.add((e['id'],e['version']))
        if e['shape']==signature and e['enabled']:
            if selected:
                raise PlanCompilationError("同一计划命中多个预定义引用，请确认版本。")
            selected=e
    return selected


def route_plan(*, table_count, link_count, filter_count, root_filters, batch_filters, high_card, context):
    """Choose a deterministic physical route from plan shape only.

    The model never emits this choice. It is a bounded cost heuristic used to
    explain why the adapter will push down, stage root keys, or stop for review.
    """
    if context == "keys":
        return dict(route="key_probe", reason="结构校验只取身份键", score=0,
                    estimated_rows="key_only")
    fanout = 1 + (weight("many_relation_fanout") if high_card else 0) + max(0, table_count-limit("simple_max_tables")) * weight("score_table_weight")
    selectivity = max(weight("min_selectivity"), 1 - min(weight("max_selectivity_reduction"), root_filters * weight("root_selectivity_weight") + batch_filters * weight("batch_selectivity_weight")))
    score = round(table_count * fanout * selectivity + link_count * weight("score_link_weight") + filter_count * weight("score_filter_weight"), 2)
    if table_count <= limit("simple_max_tables") and link_count <= limit("simple_max_links") and not high_card and not batch_filters:
        return dict(route="source_pushdown", reason="低表数、低关联数且无多对多关系，源端一次关联", score=score,
                    estimated_rows="bounded_by_source_filters")
    if batch_filters or root_filters or table_count >= limit("staged_min_tables") or link_count >= limit("staged_min_links") or high_card:
        reason=[]
        if root_filters or batch_filters: reason.append("已有主键批次")
        if table_count >= limit("staged_min_tables"): reason.append("源表较多")
        if link_count >= limit("staged_min_links"): reason.append("关联较多")
        if high_card: reason.append("存在多对多关系")
        return dict(route="staged_keyset", reason="、".join(reason)+"，先确定根键再分阶段回查", score=score,
                    estimated_rows="root_key_cap_then_detail")
    return dict(route="source_pushdown_review", reason="计划处于边界规模，需按源端执行能力确认", score=score,
                estimated_rows="requires_source_estimate")


def compile_plan(plan, *, context="sample", grain=(), cards=(), mappings=()):
    """Validate and annotate a logical plan.

    Returns ``(plan_copy, execution_meta)``. The SQL renderer remains an
    adapter concern. ``single_sql`` remains the default strategy.
    """
    if (not isinstance(plan,dict) or set(plan)-{'protocol','operation','tables','links','filters'}
            or plan.get('operation','sample') not in ('keys','sample') or plan.get('protocol',1)!=1):
        raise PlanCompilationError("查询计划必须是对象。")
    tables = plan.get("tables")
    links = plan.get("links", [])
    filters = plan.get("filters", [])
    if not isinstance(tables, list) or not tables:
        raise PlanCompilationError("查询计划缺少源表。")
    if not isinstance(links, list) or not isinstance(filters, list):
        raise PlanCompilationError("查询计划的关系或条件格式无效。")
    if len(tables) > limit("max_tables"):
        raise PlanCompilationError(f"查询计划最多引用 {limit('max_tables')} 个源表。")
    if any(not isinstance(t,dict) or not isinstance(t.get("cols"),list) for t in tables):
        raise PlanCompilationError("表和投影必须为结构化定义。")
    if sum(len(t.get("cols", [])) for t in tables) > limit("max_fields"):
        raise PlanCompilationError(f"查询计划最多登记 {limit('max_fields')} 个字段。")
    if len(links) > limit("max_links") or len(filters) > limit("max_filters"):
        raise PlanCompilationError("查询计划的关系或条件数量超过限制。")

    roots = [i + 1 for i, t in enumerate(tables)
             if isinstance(t, dict) and t.get("kind") == "ROOT"]
    if not roots or roots[0] != 1:
        raise PlanCompilationError("查询计划缺少主表。")

    names = []
    for i, table in enumerate(tables, 1):
        if set(table)!={"tab","kind","cols"} or not table.get("tab"):
            raise PlanCompilationError(f"T{i} 缺少源表名称。")
        cols = table.get("cols")
        if not isinstance(cols, list) or not cols:
            raise PlanCompilationError(f"T{i} 缺少字段投影。")
        if any(not isinstance(c,str) or not re.fullmatch('[A-Z0-9_]{1,30}',c)
               for c in [table["tab"],*cols]):
            raise PlanCompilationError("只允许登记的表和技术字段名。")
        names.append(str(table["tab"]).upper())
        if table.get("kind") not in ("ROOT", "INNER", "LEFT"):
            raise PlanCompilationError(f"T{i} 的关联类型无效。")


    for edge in links:
        if not isinstance(edge, dict) or set(edge)!={"li","lf","ri","rf"}:
            raise PlanCompilationError("查询计划包含无效关联。")
        li, ri = edge.get("li"), edge.get("ri")
        if not isinstance(li, int) or not isinstance(ri, int) or not (1 <= li < ri <= len(tables)):
            raise PlanCompilationError("查询计划包含越界或反向关联。")
        if edge.get("lf") not in tables[li - 1]["cols"] or edge.get("rf") not in tables[ri - 1]["cols"]:
            raise PlanCompilationError("查询计划关联字段未包含在投影字段中。")


    if context != "keys":
        for start, stop in zip(roots, roots[1:]+[len(tables)+1]):
            group = [e for e in links if start <= e['ri'] < stop]
            if start>1 and not any(e['li'] < start for e in group):
                raise PlanCompilationError(f"T{start} 所属数据对象缺少跨对象关联。")
            for i in range(start+1,stop):
                if not any(e['ri']==i and e['li']==start for e in group):
                    raise PlanCompilationError(f"T{i} 缺少主表关联。")
    last = 0
    for item in filters:
        if not isinstance(item,dict) or set(item)!={"field","idx","val","batch"}:
            raise PlanCompilationError("条件格式不正确。")
        i, batch = item.get("idx"), item.get("batch")
        if (type(i)!=int or not 1<=i<=len(tables) or type(batch)!=int or
                not 0<=batch<=limit("max_batch_keys") or (batch and not last<=batch<=last+1)
                or (batch==0 and i in roots) or item.get("field") not in tables[i-1]["cols"]
                or not isinstance(item.get("val"),str) or not 0<len(item["val"])<=limit("max_filter_value_length")):
            raise PlanCompilationError("筛选条件超出有效范围。")
        if batch:
            last = batch

    duplicate_sources = sorted(name for name, count in Counter(names).items() if count > 1)
    risk_flags = []
    if duplicate_sources:
        risk_flags.append("DUPLICATE_SOURCE_TABLE")
    if len(tables) >= limit("staged_min_tables"):
        risk_flags.append("HIGH_JOIN_COUNT")
    if len(links) >= limit("staged_min_links"):
        risk_flags.append("HIGH_RELATION_COUNT")

    high_card = any(x in ("N:N","N:M") for x in cards)
    if high_card:
        risk_flags.append("MANY_TO_MANY")
    root_filters=sum(1 for x in filters if x["idx"] in roots and x["batch"]==0)
    batch_filters=sum(1 for x in filters if x["batch"]>0)
    route=route_plan(table_count=len(tables),link_count=len(links),filter_count=len(filters),
                     root_filters=root_filters,batch_filters=batch_filters,
                     high_card=high_card,context=context)
    staged = route["route"] == "staged_keyset"
    # Backtracking is already bounded by the upstream key sets.
    limited = staged and last > 0
    strategy = "staged_source_plan" if staged and not limited else "single_sql"
    enabled = not staged or limited or os.environ.get("P001_SAP_STAGED_V1_1")=="1"
    compiled = dict(plan)
    if staged and not limited:
        compiled["operation"]="staged"
    if context=="formal":
        compiled["operation"]="full_staged" if staged and not limited else "full"
        enabled=os.environ.get("P001_SAP_FULL_V1_2")=="1" and (
            compiled["operation"]=="full" or os.environ.get("P001_SAP_FULL_STAGED_V1_3")=="1")
    shape=json.dumps([tables,links,[f for f in filters if not f['batch']],sorted(mappings),
                      list(grain),list(cards)],ensure_ascii=False,sort_keys=True,separators=(",",":"))
    signature="shape_"+hashlib.sha256(shape.encode()).hexdigest()[:24]
    ref=resolve_reference(signature) if context!='keys' else None
    if route["route"] == "source_pushdown_review":
        risk_flags.append("ROUTE_REVIEW_REQUIRED")
        enabled=False
    status="enabled" if enabled else "requires_route_review" if route["route"] == "source_pushdown_review" else "requires_source_upgrade"
    if ref and ref["method"]!="D02.TEMPLATE":
        # The current adapter can only bind the approved relational projection.
        status="requires_registered_adapter"
    canonical = json.dumps([compiled,signature,ref,strategy,2],
                           ensure_ascii=False,sort_keys=True,separators=(",", ":"))
    plan_id = "qp_" + hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:20]
    meta = {
        "compiler": "enterprise-brain.query-planner.v2",
        "plan_id": plan_id,
        "plan_version": 2,
        "context": context,
        "strategy": strategy,
        "grain": list(grain),
        "stages": (["按上游键集限定","源端关联回查"] if limited else
                   [f"源端完整关联确定全部主键，超过 {limit('max_batch_keys')} 组停止","按完整键集取明细"] if context=="formal" and staged else [f"源端完整关联确定前 {limit('default_root_sample')} 组主键","按键集关联取明细"] if staged else ["源端关联"]),
        "estimated_rows": None if context=="formal" else min(limit("estimate_cap"),(last or limit("default_root_sample"))*limit("estimate_fanout")**sum(c in ("1:N","N:N","N:M") for c in cards))
                          if len(cards)==len(tables)-1 and all(cards) else None,
        "estimate_basis": "每个声明多端按 5 倍估算，缺基数不估算",
        "join_count": len(tables)-1,
        "strategy_status": status, "shape":signature, "reference":ref,
        "risk_flags": risk_flags,
        "table_count": len(tables),
        "field_count": sum(len(t.get("cols", [])) for t in tables),
        "link_count": len(links),
        "filter_count": len(filters),
        "duplicate_source_tables": duplicate_sources,
        "route": route["route"],
        "route_reason": route["reason"],
        "cost_score": route["score"],
        "cost_model": "shape-heuristic.v1",
        "root_filter_count": root_filters,
        "batch_filter_count": batch_filters,

    }
    return compiled, meta

