"""Temporary business-model instance sampling for the graph page.

The graph page keeps the semantic structure as its default view. This endpoint
is an explicit, short-lived sample request. It reuses the model sampling path
so all objects in the model are read through one business-level relation plan.
It never writes sample rows to the model catalog.
"""
from __future__ import annotations

import capability_runtime as runtime
import json
import sqlite3
from contextlib import closing

from engine import ApiError


@runtime.governed('GRAPH.QUERY')
def query(handler, body, *, progress=None):
    if not isinstance(body, dict):
        raise ApiError(400, "GRAPH_SAMPLE_INPUT", "实例取样请求格式错误。")
    model_id = str(body.get("model_id") or "").strip()
    try:
        version = int(body.get("version"))
    except (TypeError, ValueError):
        raise ApiError(400, "GRAPH_SAMPLE_VERSION", "缺少有效的业务模型版本。") from None
    if not model_id or version < 1:
        raise ApiError(400, "GRAPH_SAMPLE_VERSION", "缺少有效的业务模型版本。")

    with closing(sqlite3.connect(str(handler.model_db), timeout=10)) as db:
        row = db.execute(
            "SELECT state,payload FROM biz_versions WHERE id=? AND version_no=?",
            (model_id, version),
        ).fetchone()
    if not row:
        raise ApiError(404, "GRAPH_MODEL_NOT_FOUND", "找不到已保存的业务模型版本。")
    if row[0] not in (1, 3):
        raise ApiError(409, "GRAPH_MODEL_UNAVAILABLE", "只有已发布或历史已替代版本可以取样。")
    try:
        payload = json.loads(row[1])
        definition = payload[9]
    except (TypeError, ValueError, IndexError, KeyError):
        raise ApiError(422, "GRAPH_MODEL_INVALID", "业务模型版本内容不完整，无法取样。") from None

    import sampling

    from semantics import analyze
    from bridge8 import catalog
    if progress:progress("04", model_id=model_id,version=version)
    analysis = analyze(payload,catalog(handler.objengine,handler.bizengine))
    if body.get('path_id') and body['path_id'] != analysis['path_id']:
        raise ApiError(409,'GRAPH_CHANGED','来源或映射已变化，请刷新结构后核对。')
    failures=[r for r in analysis['checks'] if r['severity']=='阻断']
    if failures:
        raise ApiError(422,'GRAPH_GATE',failures[0]['actual'],dict(reports=analysis['checks']))
    result = sampling.run(handler.objengine, "model", definition, preview=True, progress=progress)
    result['quality'].update(analysis['quality'])
    return dict(result, path_id=analysis['path_id'], mode="temporary_validation_sample", model_id=model_id,
                version=version, model_name=payload[0])
