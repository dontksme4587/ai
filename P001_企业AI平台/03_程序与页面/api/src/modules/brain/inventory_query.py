"""Read-only inventory queries over a published, version-locked graph."""
from contextlib import closing
from decimal import Decimal, InvalidOperation, localcontext
import json
from uuid import uuid4
import sqlite3

from bridge8 import catalog
from inventory_terms import MEASURES, filter_rows, parse_question
from engine import ApiError
from models_engine import read_state


def require(ok, code, message, status=422):
    if not ok:
        raise ApiError(status, code, message)


def select_binding(state, model_id, metric_id, measure):
    metrics = {r[15]["id"]: r for r in state["metrics"] if r[2] == 1}
    options = []
    for model in state["models"]:
        if model[2] != 1 or (model_id and model[15]["id"] != model_id):
            continue
        for binding in model[15].get("bindings", []):
            if metric_id and binding["id"] != metric_id:
                continue
            metric = metrics.get(binding["id"])
            name = metric[0] if metric else binding.get("name", "")
            if name.strip() in MEASURES[measure]:
                options.append((model, binding, metric))
    require(options, "NO_BINDING", "未找到已发布业务模型的库存指标绑定。", 409)
    if len(options) > 1:
        choices = [dict(model_id=r[15]["id"], metric_id=b["id"],
                        model_version=r[8], metric_version=b["v"], label=f"{r[0]} v{r[8]} / {b['name']} v{b['v']}")
                   for r, b, _ in options]
        raise ApiError(409, "AMBIGUOUS", "请选择业务模型和指标。", {"choices": choices})
    model, binding, metric = options[0]
    require(binding["state"] == "通过" and metric and metric[8] == binding["v"]
            and metric[15].get("checked") is True, "NOT_VERIFIED",
            "绑定未通过或指标版本不可用，请重新试算并发布。", 409)
    require(all(model[15].get(key) in (None, "", "全部") for key in ("fixed", "def")),
            "SCOPE", "当前查询不支持该模型的限定范围。")
    return model, metric


def sum_input(metric):
    cfg = metric[15]["cfg"]
    try:
        proof = json.loads(metric[15].get("proof") or "null")
    except (TypeError, ValueError):
        proof = None
    def clean(value):
        if isinstance(value, dict):
            return {k: clean(v) for k, v in value.items() if k not in ("x", "y", "out")}
        if isinstance(value, list):
            return [clean(v) for v in value]
        return value
    require(isinstance(proof, list) and len(proof) >= 3 and proof[0] == clean(cfg)
            and proof[1] is None and proof[2] in (None, "", "全部"),
            "TRIAL", "缺少与该口径一致的全量试算记录，请重新试算。")
    nodes = cfg["nodes"]
    root = nodes[cfg["root"]]
    require(root["k"] == "sum" and len(root["args"]) == 1 and not cfg.get("dim")
            and not metric[15].get("custom"), "FORMULA", "当前只支持未分组的库存数量直接求和。")
    index, field = root["args"][0]
    if isinstance(nodes, list):
        require(isinstance(index, int) and 0 <= index < len(nodes), "FORMULA", "指标输入节点无效。")
    obj = nodes[index]
    require(obj["k"] == "obj" and field, "FORMULA", "仅支持直接引用数据对象的求和指标。")
    return obj["id"], field


def instances(node, cat):
    matches = [b for b in cat["biz"] if b["active"] and
               f"{b['name']} · v{b['v']} · {b['id']}" == node["name"]]
    require(len(matches) == 1, "OBJECT_VERSION", "业务对象版本不可用。")
    obj = matches[0]
    origins = {(r[0], r[1]) for r in obj["refs"]}
    require(len(origins) == 1, "MAPPING", "单个角色存在多个来源或缺少映射，请核对。")
    source = next((d for d in cat["data"] if (d["id"],d["v"]) in origins and d["active"]), None)
    require(source and source["row_scope"] == "full_locked_snapshot"
            and source["total"] == len(source["rows"]), "SNAPSHOT", "缺少完整的已发布数据快照。")
    mapping = {to: field for _, _, field, to in obj["refs"]}
    require(len(mapping) == len(obj["refs"]) and obj["identity"]
            and all(k in mapping for k in obj["identity"])
            and all(f in source["cols"] for f in mapping.values()), "MAPPING", "缺少唯一的属性或身份映射。")
    positions = {k: source["cols"].index(v) for k, v in mapping.items()}
    seen, rows = set(), []
    for raw in source["rows"]:
        record = {k: raw[i] for k, i in positions.items()}
        identity = key_of(record, obj["identity"])
        require(identity not in seen, "DUPLICATE", "图谱实例身份重复，请核对对象粒度。")
        seen.add(identity)
        rows.append(record)
    return source, mapping, rows


def key_of(row, fields):
    key = tuple(row.get(f) for f in fields)
    require(key and all(v not in (None, "", "—") for v in key), "MISSING_KEY", "身份或关联键缺失。")
    return key


def resolve_path(model):
    graph, meta = model[9], model[15]
    route = [graph["edges"][i] for i in meta.get("route") or []]
    require(route or len(graph["nodes"]) == 1, "ROUTE", "缺少连续的取数路径。")
    # Follow the configured path in both directions from the metric role.
    # Sets of row indexes prevent one-to-many fan-out from multiplying a quantity.
    path, joins = [], []
    for edge in route:
        require(edge["keys"] and not edge.get("mid") and not edge.get("conditions"),
                "RELATION", "当前仅支持直接匹配关系，不能忽略中间对象或生效条件。")
        left, right = edge["a"], edge["b"]
        left_keys, right_keys = zip(*edge["keys"])
        if meta.get("dir") == "反向":
            left, right, left_keys, right_keys = right, left, right_keys, left_keys
        if not path:
            path.append(left)
        require(left == path[-1] and right not in path, "ROUTE", "取数路径不连续或含环。")
        path.append(right)
        joins.append((left_keys, right_keys))
    return path or [0], route, joins


def graph_rows(model, cat, source_id, field, slots, resolved):
    path, route, joins = resolved
    graph = model[9]
    roles = [instances(graph["nodes"][i], cat) for i in path]
    targets = [(i, k) for i, (d, mapping, _) in enumerate(roles)
               if "src_" + d["id"].replace("-", "_") + "_v" + str(d["v"]) == source_id
               for k, f in mapping.items() if f == field]
    require(len(targets) == 1, "ROLE", "库存属性未映射或匹配多个角色。")
    target, quantity = targets[0]
    require(quantity in MEASURES[slots["measure"]],
            "MEASURE", "请核对库存数量属性，当前不支持该计量口径。")
    rows = roles[target][2]
    valid = set(range(len(rows)))
    for start, step in ((0, 1), (len(roles)-1, -1)):
        available = roles[start][2]
        for i in range(start, target, step):
            a, b = joins[min(i,i+step)][::step]
            keys = {key_of(row,a) for row in available}
            positions = {j for j,row in enumerate(roles[i+step][2]) if key_of(row,b) in keys}
            available = [roles[i+step][2][j] for j in positions]
            if i+step == target:
                valid &= positions
    trace = [dict(role=graph["nodes"][idx]["name"], object_id=d["id"], version=d["v"],
                  snapshot=d["version_id"], source=d["source"], tables=d["versions"])
             for idx,(d,_,_) in zip(path,roles)]
    source, mapping, _ = roles[target]
    result, fields = filter_rows([rows[i] for i in sorted(valid)], slots, mapping, source["cols"])
    plan = dict(operation="SUM", role=trace[target]["role"], attribute=quantity,
                data_field=field, identity_path=path, filters=fields,
                relations=[dict(label=e["label"], keys=e["keys"]) for e in route])
    return result, quantity, trace, plan


# Only the inventory intent is supported. Each resolver is local and read-only.
RESOLVERS = {
    "术语": ("企业大脑本地词典", parse_question),
    "概念": ("业务模型绑定", select_binding),
    "属性关系": ("业务模型图谱路径", resolve_path),
    "约束规则": ("指标模型试算口径", sum_input),
    "映射": ("业务对象与数据对象", catalog),
}


def query(handler, body):
    require(isinstance(body, dict), "QUESTION", "需要查询问题。", 400)
    routes = {}
    def resolve(category, *args):
        owner, resolver = RESOLVERS[category]
        routes[category] = owner
        return resolver(*args)

    intent = resolve("术语", body.get("question"))
    intent["routes"] = routes
    slots = intent["slots"]
    code = slots["material"]
    with closing(sqlite3.connect(handler.model_db)) as db:
        db.execute("BEGIN")
        state = read_state(db)
    model, metric = resolve("概念", state["state"], body.get("model_id"), body.get("metric_id"), slots["measure"])
    for key, version in (("model_version",model[8]), ("metric_version",metric[8])):
        require(body.get(key, version) == version, "VERSION", "所选版本已变化，请重新选择。", 409)
    resolved = resolve("属性关系", model)
    source_id, field = resolve("约束规则", metric)
    cat = resolve("映射", handler.objengine, handler.bizengine)
    require(not cat["errors"], "CATALOG", "发布快照读取不完整，请核对对象目录。", 409)
    rows, quantity, trace, plan = graph_rows(model, cat, source_id, field, slots, resolved)
    require(rows, "NO_ROWS", "已发布图谱范围内无匹配记录，不能推断库存为零。", 404)
    with localcontext() as ctx:
        ctx.prec = 64
        total = Decimal(0)
        units = set()
        for row in rows:
            try:
                value = Decimal(str(row[quantity]))
            except InvalidOperation:
                value = None
            require(value is not None and value.is_finite() and abs(value.adjusted()) < 25
                    and len(value.as_tuple().digits) <= 25, "INVALID_NUMBER", "库存数量缺失或无效。")
            total += value
            unit = row[plan["filters"]["unit"]] if "unit" in plan["filters"] else ""
            require("unit" not in plan["filters"] or (unit is not None and str(unit).strip() not in ("", "—")), "UNIT", "计量单位缺失。")
            units.add(str(unit).strip())
    require(len(units) == 1, "UNIT", "存在多个计量单位，不能直接求和。")
    return dict(request_id=str(uuid4()), parser="local-rules-v1", intent=intent,
                plan=plan, validation="通过", value=format(total, "f"), unit=units.pop(), count=len(rows), material=code,
                model=model[0], model_id=model[15]["id"], model_version=model[8],
                metric=metric[0], metric_id=metric[15]["id"], metric_version=metric[8],
                revision=state["rev"], path=model[15]["path"], sources=trace)
