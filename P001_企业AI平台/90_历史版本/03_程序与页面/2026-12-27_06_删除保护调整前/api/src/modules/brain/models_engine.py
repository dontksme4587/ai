# -*- coding: utf-8 -*-
"""五菜单正式接入 · 模型与统一配置持久化（指标模型 + 业务模型 + 配置）。

设计要点（对应第二批要求）：
- SQLite 独立库 models.sqlite：按稳定模型 ID（family）与版本号（version_no）规范落表，
  不依赖浏览器缓存；历史已发布版本内容不可变，新版本发布时旧发布版转「已替代(3)」保留。
- 状态：0 草稿 / 1 已发布 / 2 已停用 / 3 已替代。
- 新版本必须先以草稿(0)落库，再以同记录 0→1 发布（禁止把新版本一步直发）。
- 发布内容不可改：已发布版本只允许 1→2（停用）或 1→3（自动替代），2、3 只读保留。
- 草稿/发布均校验真实引用：指标只接受当前可用已发布数据对象版本（active）及其属性、
  已发布指标；业务模型节点/mid 只接受当前可用已发布业务对象，绑定只接受已发布指标。
- 统一配置（业务域、关系字典、计算方式/默认规则/组合运算）随 state 持久化在 model_config，
  每次变更记入 config_history；前端选择、校验、执行均读取这份配置。
- 兼容入口仍然只有 GET/PUT /api/models；另提供只读 GET /api/models/config、/api/models/audit。
"""
from __future__ import annotations

import json
import sqlite3
import time
from contextlib import closing

from bridge8 import catalog

STATE_LABEL = {0: "草稿", 1: "已发布", 2: "已停用", 3: "已替代"}
KNOWN_OPS = ("sum", "avg", "distinct", "count", "mul", "div", "add", "sub", "ontime", "percent")

BASE_RELATIONS = [
    ["结构", "包含", "前者是整体，后者是其组成部分。", "一个集合包含多条明细。", "无"],
    ["结构", "归属", "前者纳入后者的组织或管理范围。", "下级单元归属上级单元。", "无"],
    ["流程", "承接", "后一个对象接续前一个对象的业务，记录或执行后续处理。", "前一环节完成后产生后续记录。", "无"],
    ["流程", "触发", "前者满足条件时引起后者发生。", "条件满足时产生后续任务。", "无"],
    ["流程", "转换", "前者经过处理形成新的业务对象。", "申请经确认后转为执行记录。", "无"],
    ["引用", "引用", "前者使用后者的标识或属性。", "明细引用主档编码。", "无"],
    ["引用", "对应", "两端记录按明确规则匹配，不表示先后或包含。", "两类记录按同一标识一一对应。", "无"],
    ["职责", "参与", "前者作为参与方出现在后者描述的业务中。", "一方参与另一方的业务记录。", "无"],
    ["职责", "管理", "前者负责维护或管控后者。", "管理单元维护所辖对象。", "无"],
    ["职责", "供应", "前者向业务提供后者所代表的资源。", "一方为另一方提供资源。", "无"],
    ["依赖", "依赖", "前者成立或运行需要后者作为前提。", "任务依赖前置条件。", "无"],
    ["依赖", "替代", "在约定范围内，前者可以代替后者。", "替代关系需单独确认反向。", "无"],
]

DEFAULT_CONFIG = {
    "ver": 1, "combos": [], "ops": {}, "relOff": {}, "relText": {},
    "digits": 4, "method": "累计达到目标", "history": [],
}
ALLOWED_CONFIG_KEYS = ("ver", "combos", "ops", "relOff", "relText", "digits", "method", "history")


def now_str():
    return time.strftime("%Y-%m-%d %H:%M:%S")


def _hash(obj):
    import hashlib
    return hashlib.sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")).hexdigest()


def _ensure(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS object_group_domains(group_id TEXT PRIMARY KEY,domain TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS source_domains(source_id TEXT,domain TEXT,table_keys TEXT NOT NULL,PRIMARY KEY(source_id,domain));
    CREATE TABLE IF NOT EXISTS model_groups(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, ord INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS metric_models(family TEXT PRIMARY KEY, name TEXT, title TEXT, latest_version INTEGER, published_version INTEGER, created_at TEXT, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS metric_versions(id TEXT PRIMARY KEY, model_id TEXT NOT NULL, version_no INTEGER NOT NULL, state INTEGER NOT NULL, payload TEXT NOT NULL, definition_hash TEXT NOT NULL, ord INTEGER NOT NULL DEFAULT 0, created_at TEXT, updated_at TEXT, published_at TEXT, UNIQUE(model_id, version_no));
    CREATE TABLE IF NOT EXISTS biz_models(family TEXT PRIMARY KEY, name TEXT, latest_version INTEGER, published_version INTEGER, created_at TEXT, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS biz_versions(id TEXT PRIMARY KEY, model_id TEXT NOT NULL, version_no INTEGER NOT NULL, state INTEGER NOT NULL, payload TEXT NOT NULL, definition_hash TEXT NOT NULL, ord INTEGER NOT NULL DEFAULT 0, created_at TEXT, updated_at TEXT, published_at TEXT, UNIQUE(model_id, version_no));
    CREATE TABLE IF NOT EXISTS model_config(key TEXT PRIMARY KEY, value TEXT NOT NULL, rev INTEGER NOT NULL, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS config_history(id INTEGER PRIMARY KEY AUTOINCREMENT, rev INTEGER NOT NULL, kind TEXT NOT NULL, summary TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS revisions(rev INTEGER PRIMARY KEY, created_at TEXT NOT NULL, state_hash TEXT NOT NULL, summary TEXT NOT NULL, state_json TEXT NOT NULL);
    """)
    if db.execute("SELECT 1 FROM meta WHERE key='initialized'").fetchone() is None:
        db.execute("INSERT INTO model_groups(id,name,ord) VALUES(1,'未分类',0)")
        db.execute("INSERT INTO model_config(key,value,rev,updated_at) VALUES('relations',?,0,?)", (json.dumps(BASE_RELATIONS, ensure_ascii=False), now_str()))
        db.execute("INSERT INTO model_config(key,value,rev,updated_at) VALUES('config',?,0,?)", (json.dumps(DEFAULT_CONFIG, ensure_ascii=False), now_str()))
        db.execute("INSERT INTO meta(key,value) VALUES('rev','0')")
        db.execute("INSERT INTO meta(key,value) VALUES('initialized','1')")
        db.commit()


def sanitize_config(cfg):
    cfg = dict(cfg or {})
    clean = {k: cfg.get(k) for k in ALLOWED_CONFIG_KEYS if k in cfg}
    base = json.loads(json.dumps(DEFAULT_CONFIG, ensure_ascii=False))
    base.update(clean)
    # 示例快照/模板/示例对象别名等一律不得进入正式配置
    base.pop("snaps", None); base.pop("templates", None); base.pop("aliases", None)
    base.pop("off", None); base.pop("fields", None)
    if not isinstance(base.get("combos"), list):
        base["combos"] = []
    base["combos"] = [c for c in base["combos"] if isinstance(c, dict) and c.get("name")]
    for k in ("ops", "relOff", "relText"):
        if not isinstance(base.get(k), dict):
            base[k] = {}
    try:
        base["digits"] = max(0, min(6, int(base.get("digits", 4))))
    except Exception:
        base["digits"] = 4
    if not isinstance(base.get("history"), list):
        base["history"] = []
    base["history"] = base["history"][:50]
    return base


def _terms_clean(relations):
    out = []
    for t in relations or []:
        if not isinstance(t, (list, tuple)) or len(t) < 4:
            continue
        row = [str(t[0]).strip(), str(t[1]).strip(), str(t[2]).strip(), str(t[3]).strip()]
        if any(not x for x in row):
            continue
        row.append(str(t[4]).strip() if len(t) > 4 and t[4] else "无")
        out.append(row)
    return out


def read_state(db):
    rev = int((db.execute("SELECT value FROM meta WHERE key='rev'").fetchone() or ["0"])[0])
    groups = [r[0] for r in db.execute("SELECT name FROM model_groups ORDER BY ord,id").fetchall()] or ["未分类"]
    metrics = [json.loads(r[0]) for r in db.execute("SELECT payload FROM metric_versions ORDER BY ord, rowid").fetchall()]
    models = [json.loads(r[0]) for r in db.execute("SELECT payload FROM biz_versions ORDER BY ord, rowid").fetchall()]
    def cfgval(k, default):
        row = db.execute("SELECT value FROM model_config WHERE key=?", (k,)).fetchone()
        if not row:
            return default
        try:
            return json.loads(row[0])
        except Exception:
            return default
    relations = _terms_clean(cfgval("relations", BASE_RELATIONS)) or _terms_clean(BASE_RELATIONS)
    config = sanitize_config(cfgval("config", DEFAULT_CONFIG))
    return {"rev": rev, "state": {"groups": groups, "metrics": metrics, "models": models,
                                 "relations": relations, "config": config}}


def _fail(h, status, code, msg, details=None):
    return h.send_json(status, {"message": msg, "error": {"code": code, "message": msg, "details": details or {}}})


def validate_and_save(h, body):
    db_path = str(h.model_db)
    with closing(sqlite3.connect(db_path, timeout=10)) as db:
        _ensure(db)
        try:
            db.execute("BEGIN IMMEDIATE")
        except sqlite3.OperationalError:
            return _fail(h, 409, "DB_BUSY", "模型库繁忙，请稍后重试")
        try:
            rev = int((db.execute("SELECT value FROM meta WHERE key='rev'").fetchone() or ["0"])[0])
            if body.get("rev") != rev:
                db.rollback()
                return _fail(h, 409, "REV_CONFLICT", "目录已有新修改，请刷新后重新编辑", {"rev": rev})
            new = body.get("state")
            if not isinstance(new, dict):
                db.rollback(); return _fail(h, 400, "BAD_STATE", "state 缺失或格式错误")
            groups = [str(x).strip() for x in (new.get("groups") or []) if str(x).strip()]
            if not groups or len(set(groups)) != len(groups):
                db.rollback(); return _fail(h, 422, "BAD_GROUPS", "业务域不能为空或重名")
            relations = _terms_clean(new.get("relations") if "relations" in new else new.get("terms") or BASE_RELATIONS)
            if not relations or len({t[1] for t in relations}) != len(relations):
                db.rollback(); return _fail(h, 422, "BAD_RELATIONS", "关系定义不能为空或重名")
            config = sanitize_config(new.get("config") or {})
            metrics_in = new.get("metrics") or []
            models_in = new.get("models") or []
            if not isinstance(metrics_in, list) or not isinstance(models_in, list):
                db.rollback(); return _fail(h, 400, "BAD_STATE", "metrics/models 必须是数组")

            old_metrics = {json.loads(r[0])[15]["id"]: json.loads(r[0]) for r in db.execute("SELECT payload FROM metric_versions").fetchall()}
            old_models = {json.loads(r[0])[15]["id"]: json.loads(r[0]) for r in db.execute("SELECT payload FROM biz_versions").fetchall()}

            cur_cat = catalog(h.objengine, h.bizengine)
            def dkey(o):
                return "src_" + str(o["id"]).replace("-", "_") + "_v" + str(o["v"])
            data_by_key = {}
            for o in cur_cat["data"]:
                data_by_key[dkey(o)] = o
            biz_by_name = {o["name"] + " · v" + str(o["v"]) + " · " + o["id"]: o for o in cur_cat["biz"]}
            rel_names = {t[1] for t in relations}
            rel_off = config.get("relOff") or {}

            def eq(a, b):
                return json.dumps(a, ensure_ascii=False, sort_keys=True) == json.dumps(b, ensure_ascii=False, sort_keys=True)

            def ver_id(r):
                if not isinstance(r, list) or len(r) < 16 or not isinstance(r[15], dict):
                    return None
                return r[15].get("id")

            # ---------- 通用版本过渡/不可变检查 ----------
            errors = []
            def check_common(kind, arr, old):
                seen = set(); fam_ver = set()
                for r in arr:
                    vid = ver_id(r)
                    if not vid or not r[15].get("family") or r[15].get("id") != vid:
                        return None, "%s版本缺少稳定标识" % ("指标" if kind == "metric" else "业务")
                    if vid in seen:
                        return None, "版本标识重复：" + str(vid)
                    seen.add(vid)
                    m = r[15]
                    fv = (m.get("family"), r[8])
                    if fv in fam_ver:
                        return None, "同一模型版本号重复：%s v%s" % (r[0], r[8])
                    fam_ver.add(fv)
                    if not str(r[0]).strip() or not str(r[4]).strip():
                        return None, "模型名称与业务说明必填"
                    try:
                        gi = int(r[1])
                    except Exception:
                        gi = -1
                    if gi < 0 or gi >= len(groups):
                        return None, "业务域不存在：" + str(r[0])
                    oldr = old.get(vid)
                    st = r[2]
                    if st not in (0, 1, 2, 3):
                        return None, "未知状态：" + str(st)
                    if oldr is not None:
                        ost = oldr[2]
                        protected_changed = not eq(oldr, r)
                        if ost == 1:
                            if st not in (1, 2, 3):
                                return None, "已发布版本不可退回草稿：%s v%s" % (r[0], r[8])
                            if protected_changed:
                                # 允许的唯一变化是状态 1→2/3；其余内容不得改
                                tmp = json.loads(json.dumps(r, ensure_ascii=False)); tmp[2] = 1
                                if not eq(oldr, tmp):
                                    return None, "已发布版本受保护，不允许修改内容：%s v%s（请新建修改草稿）" % (r[0], r[8])
                        elif ost == 2:
                            if st != 2 or protected_changed:
                                return None, "已停用版本只读保留：%s v%s" % (r[0], r[8])
                        elif ost == 3:
                            if st != 3 or protected_changed:
                                return None, "已替代版本只读保留：%s v%s" % (r[0], r[8])
                        elif ost == 0:
                            if st == 3:
                                return None, "草稿不可直接标记为已替代：%s v%s" % (r[0], r[8])
                            if st == 1:
                                # 0→1 发布：先按变更内容校验
                                pass
                            if protected_changed or st != 0:
                                pass
                        if ost != 0 and protected_changed and ost == 1:
                            pass
                    else:
                        if st != 0:
                            return None, "新版本必须先生存为草稿再发布：%s v%s" % (r[0], r[8])
                for vid in old:
                    if vid not in seen:
                        return None, "不能移除历史版本：" + str(vid)
                return seen, None

            seen_m, err = check_common("metric", metrics_in, old_metrics)
            if err:
                db.rollback(); return _fail(h, 422, "VERSION_RULE", err)
            seen_b, err = check_common("biz", models_in, old_models)
            if err:
                db.rollback(); return _fail(h, 422, "VERSION_RULE", err)

            import sampling
            for r in models_in:
                prev=old_models.get(r[15]["id"])
                if prev and (prev[2]!=0 or (prev[9]==r[9] and prev[2]==r[2] and prev[15].get("logs")==r[15].get("logs"))):
                    continue
                if not sampling.valid(body.get("sample_proof"),r[9]):
                    db.rollback()
                    return _fail(h,422,"SAMPLE_REQUIRED","请重新校验业务模型实例后保存。")
            metric_by_id = {r[15]["id"]: r for r in metrics_in}
            published_metrics = {r[15]["id"] for r in metrics_in if r[2] == 1}

            def stale_data_msg(name, oid, v):
                # 找当前可用版本提示
                act = [o for o in cur_cat["data"] if o["id"] == oid and o.get("active")]
                tip = "，当前可用版本 v%s" % act[-1]["v"] if act else "，当前无可用发布版本"
                return "引用的数据对象版本不可用：%s（%s）%s；请确认升级到最新发布版本" % (name, oid, tip)

            # ---------- 指标校验 ----------
            for r in metrics_in:
                vid = r[15]["id"]
                oldr = old_metrics.get(vid)
                changed = (oldr is None) or (not eq(oldr, r))
                st = r[2]
                if not changed and st == 0:
                    continue
                if oldr is not None and oldr[2] != 0 and not (oldr[2] == 1 and st in (2, 3)):
                    # 已发布/停用/替代内容未改，跳过
                    if eq(oldr, r) or (oldr[2] == 1 and st in (2, 3)):
                        continue
                if st in (2, 3):
                    continue
                m = r[15]
                cfg = m.get("cfg") or {}
                nodes = cfg.get("nodes") or []
                root = cfg.get("root")
                if not isinstance(nodes, list) or not nodes or root is None:
                    db.rollback(); return _fail(h, 422, "METRIC_INCOMPLETE", "指标「%s」计算定义未完成" % r[0])
                if not isinstance(root, int) or root < 0 or root >= len(nodes):
                    db.rollback(); return _fail(h, 422, "METRIC_INCOMPLETE", "指标「%s」输出节点无效" % r[0])
                # 遍历输出树：循环/未接/引用
                visiting = set()
                def walk(idx):
                    if idx in visiting:
                        raise ValueError("存在循环依赖")
                    if not isinstance(idx, int) or idx < 0 or idx >= len(nodes):
                        raise ValueError("节点引用越界")
                    n = nodes[idx]
                    visiting.add(idx)
                    k = n.get("k")
                    if k == "obj":
                        oid = n.get("id")
                        hit = data_by_key.get(oid)
                        if not hit:
                            raise ValueError(stale_data_msg(str(oid), oid, None))
                        if not hit.get("active"):
                            raise ValueError(stale_data_msg(hit["name"], oid, hit["v"]))
                        for a in (n.get("args") or []):
                            if a:
                                walk(a[0])
                    elif k == "ref":
                        rid = n.get("id")
                        if rid == vid:
                            raise ValueError("不能引用自身")
                        if rid not in metric_by_id or metric_by_id[rid][2] != 1:
                            raise ValueError("引用的指标版本不可用：" + str(rid))
                        if metric_by_id[rid][15].get("family") == m.get("family"):
                            raise ValueError("不能引用同一指标的其他版本")
                    elif k in KNOWN_OPS:
                        args = n.get("args") or []
                        if len(args) != len(EXPECTED_ARGS[k]):
                            raise ValueError("运算「%s」输入数量不完整" % k)
                        for a in args:
                            if not a:
                                raise ValueError("运算「%s」存在未连接输入" % k)
                            walk(a[0])
                            if len(a) > 1 and a[1]:
                                sn = nodes[a[0]]
                                if sn.get("k") != "obj":
                                    raise ValueError("属性只能取自数据对象节点")
                                attr = a[1]
                                item = data_by_key.get(sn.get("id"))
                                if not item or attr not in item["cols"]:
                                    raise ValueError("属性不存在：" + str(attr))
                            elif k in ("sum", "avg", "distinct", "count"):
                                pass
                    else:
                        raise ValueError("未登记的运算：" + str(k))
                    visiting.discard(idx)
                try:
                    walk(root)
                except ValueError as e:
                    db.rollback(); return _fail(h, 422, "METRIC_INVALID", "指标「%s」：%s" % (r[0], str(e)))
                # 输出节点不能是明细 obj
                if nodes[root].get("k") == "obj":
                    db.rollback(); return _fail(h, 422, "METRIC_INVALID", "指标「%s」输出不能直接是明细，请增加汇总" % r[0])
                # 所有对象属性引用都核对存在 & 维度列存在
                dep_ids = []
                for n in nodes:
                    if n.get("k") == "obj" and n.get("id") not in dep_ids:
                        dep_ids.append(n.get("id"))
                for n in nodes:
                    for a in (n.get("args") or []):
                        if a and a[0] < len(nodes) and nodes[a[0]].get("k") == "obj" and a[1]:
                            o = nodes[a[0]].get("id")
                            hit = data_by_key.get(o)
                            if not hit or a[1] not in hit["cols"]:
                                db.rollback(); return _fail(h, 422, "METRIC_INVALID", "指标「%s」引用属性不存在" % r[0])
                dim = cfg.get("dim")
                if dim and dim!='按业务身份':
                    todo=[n['id'] for n in nodes if n.get('k')=='ref']
                    seen_refs=set()
                    while todo:
                        rid=todo.pop()
                        if rid in seen_refs:continue
                        seen_refs.add(rid)
                        for sub in metric_by_id[rid][15]['cfg']['nodes']:
                            if sub['k']=='obj':dep_ids.append(sub['id'])
                            elif sub['k']=='ref' and sub['id'] in metric_by_id:todo.append(sub['id'])
                    okdim = any(data_by_key.get(d) and dim in data_by_key[d]["cols"] for d in dep_ids)
                    if not okdim:
                        db.rollback(); return _fail(h, 422, "METRIC_INVALID", "指标「%s」分组维度不在输入对象中" % r[0])
                if st==1 and any(n.get('k') in ('obj','ref') for n in nodes):
                    import formal
                    if not formal.has_receipt(h,m.get('verifyTrace'),r):
                        db.rollback(); return _fail(h,422,'TRIAL_REQUIRED','未找到当前公式和单位匹配的全范围试算回执。')
                if st == 1 and not m.get("checked"):
                    db.rollback(); return _fail(h, 422, "METRIC_UNVERIFIED", "指标「%s」发布前须完成试算核对" % r[0])

            # ---------- 业务模型校验 ----------
            for r in models_in:
                vid = r[15]["id"]; oldr = old_models.get(vid)
                changed = (oldr is None) or (not eq(oldr, r))
                st = r[2]
                if oldr is not None and oldr[2] != 0 and (eq(oldr, r) or (oldr[2] == 1 and st in (2, 3))):
                    continue
                if st in (2, 3):
                    continue
                if not changed and st == 0:
                    continue
                m = r[15]
                g = r[9] if len(r) > 9 and isinstance(r[9], dict) else {}
                nodes = g.get("nodes") or []
                edges = g.get("edges") or []
                if not isinstance(nodes, list) or not nodes:
                    db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」至少添加一个业务对象" % r[0])
                names = []
                for n in nodes:
                    nm = n.get("name")
                    if nm not in biz_by_name:
                        db.rollback(); return _fail(h, 422, "BIZ_OBJECT_UNAVAILABLE", "业务模型「%s」引用的业务对象版本不可用：%s；请确认升级" % (r[0], nm))
                    if not biz_by_name[nm].get("active"):
                        db.rollback(); return _fail(h, 422, "BIZ_OBJECT_UNAVAILABLE", "业务模型「%s」引用的业务对象版本已被替代或停用：%s；请确认升级" % (r[0], nm))
                    if not str(n.get("type") or "").strip():
                        db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」对象角色未填写" % r[0])
                    names.append(nm)
                if len({(n.get("name"), n.get("type")) for n in nodes}) != len(nodes):
                    db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」同名对象需区分角色" % r[0])
                if not str(m.get("path") or "").strip():
                    db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」链路名称必填" % r[0])
                seen_edges = set()
                for e in edges:
                    a, b = e.get("a"), e.get("b")
                    if not isinstance(a, int) or not isinstance(b, int) or a < 0 or b < 0 or a >= len(nodes) or b >= len(nodes):
                        db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」关系端点无效" % r[0])
                    label = e.get("label")
                    if label not in rel_names:
                        db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」使用了未定义的关系：%s" % (r[0], label))
                    # 新建/草稿不允许新使用已停用的关系（历史已发布不动）
                    try:
                        ridx = next(i for i, t in enumerate(relations) if t[1] == label)
                    except StopIteration:
                        ridx = -1
                    if ridx >= 0 and rel_off.get(str(ridx)) and not any(x.get("a") == a and x.get("b") == b and x.get("label") == label for x in []):
                        # 仅当该关系出现在已有已发布版本中时允许保留
                        legacy = any((r0[15].get("family") == m.get("family")) and r0[2] in (1, 2, 3) and any(ee.get("label") == label for ee in ((r0[9] or {}).get("edges") or [])) for r0 in old_models.values())
                        if not legacy:
                            db.rollback(); return _fail(h, 422, "BIZ_RELATION_DISABLED", "业务模型「%s」使用了已停用的关系：%s" % (r[0], label))
                    fa = biz_by_name[names[a]]["cols"]; fb = biz_by_name[names[b]]["cols"]
                    keys = e.get("keys") or []
                    if not keys or any(not isinstance(k, (list, tuple)) or len(k) < 2 or not k[0] or not k[1] for k in keys):
                        db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」关系匹配键不完整" % r[0])
                    for k in keys:
                        if k[0] not in fa or k[1] not in fb:
                            db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」关系匹配键不在对象属性中：%s = %s" % (r[0], k[0], k[1]))
                    mid = e.get("mid") or ""
                    if mid:
                        if mid not in biz_by_name or not biz_by_name[mid].get("active"):
                            db.rollback(); return _fail(h, 422, "BIZ_OBJECT_UNAVAILABLE", "业务模型「%s」中间对象版本不可用：%s" % (r[0], mid))
                        fm = biz_by_name[mid]["cols"]
                        if e.get("left") and e["left"] not in fm or e.get("right") and e["right"] not in fm:
                            db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」中间对象匹配键不存在" % r[0])
                    for c in (e.get("conditions") or []):
                        if not isinstance(c, (list, tuple)) or len(c) < 3 or not c[0] or not c[2].strip():
                            db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」生效条件不完整" % r[0])
                    sig = json.dumps([a, b, label, mid, keys, e.get("left"), e.get("right")], ensure_ascii=False)
                    if sig in seen_edges:
                        db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」关系定义重复" % r[0])
                    seen_edges.add(sig)
                route = m.get("route") or []
                if any(not isinstance(i, int) or i < 0 or i >= len(edges) for i in route):
                    db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」取数链路引用无效" % r[0])
                for bnd in (m.get("bindings") or []):
                    bid = bnd.get("id")
                    if bid not in published_metrics:
                        db.rollback(); return _fail(h, 422, "BIZ_METRIC_UNAVAILABLE", "业务模型「%s」绑定的指标版本不可用：%s" % (r[0], bnd.get("name")))
                    if st==1 and bnd.get('state')=='通过':
                        import formal
                        metric=metric_by_id[bid]
                        if metric[15].get('verifyTrace') and not formal.has_receipt(h,bnd.get('verifyTrace'),metric,g):
                            db.rollback(); return _fail(h,422,'BIND_REQUIRED','指标公式或取数路径变化，请重新绑定试算。')
                if m.get("fixed") and m.get("fixed") not in ("全部", "") and " = " not in str(m.get("fixed")):
                    db.rollback(); return _fail(h, 422, "BIZ_INVALID", "业务模型「%s」固定范围格式无效" % r[0])

            # ---------- 发布新版本时，同族旧发布版转「已替代」----------
            retire_ids = []
            def compute_retire(arr, old):
                fams = {}
                for r in arr:
                    if r[2] == 1:
                        fams.setdefault(r[15].get("family"), []).append(r)
                for fam, rs in fams.items():
                    if len(rs) <= 1:
                        continue
                    # 同族保留版本号最大的已发布版本（新发布版本），其余旧发布版转为已替代
                    keep = max(rs, key=lambda x: int(x[8] or 0))
                    for o in rs:
                        if o is not keep:
                            retire_ids.append(o[15]["id"])
            compute_retire(metrics_in, old_metrics)
            compute_retire(models_in, old_models)
            if retire_ids:
                for r in metrics_in + models_in:
                    if r[15]["id"] in retire_ids and r[2] == 1:
                        r[2] = 3

            # ---------- 写库 ----------
            now = now_str()
            old_state = read_state(db)["state"]
            # groups 重建（保留 id 稳定、改名同步）；模型 r[1] 已按索引，按新顺序重写
            before = old_state["groups"]
            removed = set(before)-set(groups)
            added = set(groups)-set(before)
            if len(removed)==len(added)==1 and before.index(next(iter(removed)))==groups.index(next(iter(added))):
                db.execute("UPDATE source_domains SET domain=? WHERE domain=?", (next(iter(added)),next(iter(removed))))
                db.execute("UPDATE object_group_domains SET domain=? WHERE domain=?", (next(iter(added)),next(iter(removed))))
            elif any(db.execute("SELECT 1 FROM object_group_domains WHERE domain=?", (name,)).fetchone() for name in removed):
                db.rollback()
                return _fail(h,409,"DOMAIN_IN_USE","业务域已被数据对象分组引用，请先调整分组的业务域。")
            elif any(db.execute("SELECT 1 FROM source_domains WHERE domain=?", (name,)).fetchone() for name in removed):
                db.rollback()
                return _fail(h,409,"DOMAIN_IN_USE","业务域已被数据源引用，请先在数据接入中解除关联。")
            db.execute("DELETE FROM model_groups")
            for i, g in enumerate(groups):
                db.execute("INSERT INTO model_groups(id,name,ord) VALUES(?,?,?)", (i + 1, g, i))
            def save_versions(kind, arr, old):
                vt = "metric_versions" if kind == "metric" else "biz_versions"
                mt = "metric_models" if kind == "metric" else "biz_models"
                for idx, r in enumerate(arr):
                    vid = r[15]["id"]; fam = r[15]["family"]; st = r[2]; num = r[8]
                    payload = json.dumps(r, ensure_ascii=False)
                    hsh = _hash(r[15])
                    if vid in old:
                        row = db.execute("SELECT state, published_at, created_at FROM %s WHERE id=?" % vt, (vid,)).fetchone()
                        pub_at = row[1] or (now if st == 1 and row[0] != 1 else None)
                        db.execute("UPDATE %s SET state=?, payload=?, definition_hash=?, ord=?, updated_at=?, published_at=? WHERE id=?" % vt,
                                   (st, payload, hsh, idx, now, pub_at, vid))
                    else:
                        db.execute("INSERT INTO %s(id,model_id,version_no,state,payload,definition_hash,ord,created_at,updated_at,published_at) VALUES(?,?,?,?,?,?,?,?,?,?)" % vt,
                                   (vid, fam, num, st, payload, hsh, idx, now, now, now if st == 1 else None))
                # 汇总每个 family
                fams = {}
                for r in arr:
                    f = r[15]["family"]
                    d = fams.setdefault(f, {"name": r[0], "latest": 0, "pub": None, "title": r[15].get("title")})
                    d["latest"] = max(d["latest"], int(r[8] or 0))
                    if r[2] == 1:
                        d["pub"] = int(r[8] or 0)
                        d["name"] = r[0]
                for f, d in fams.items():
                    ex = db.execute("SELECT created_at FROM %s WHERE family=?" % mt, (f,)).fetchone()
                    if ex:
                        if kind == "metric":
                            db.execute("UPDATE metric_models SET name=?, title=?, latest_version=?, published_version=?, updated_at=? WHERE family=?", (d["name"], d["title"], d["latest"], d["pub"], now, f))
                        else:
                            db.execute("UPDATE biz_models SET name=?, latest_version=?, published_version=?, updated_at=? WHERE family=?", (d["name"], d["latest"], d["pub"], now, f))
                    else:
                        if kind == "metric":
                            db.execute("INSERT INTO metric_models(family,name,title,latest_version,published_version,created_at,updated_at) VALUES(?,?,?,?,?,?,?)", (f, d["name"], d["title"], d["latest"], d["pub"], now, now))
                        else:
                            db.execute("INSERT INTO biz_models(family,name,latest_version,published_version,created_at,updated_at) VALUES(?,?,?,?,?,?)", (f, d["name"], d["latest"], d["pub"], now, now))
            save_versions("metric", metrics_in, old_metrics)
            save_versions("biz", models_in, old_models)

            # 配置落表 + 变更历史
            new_rev = rev + 1
            for key, val in (("relations", relations), ("config", config)):
                db.execute("INSERT INTO model_config(key,value,rev,updated_at) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, rev=excluded.rev, updated_at=excluded.updated_at",
                           (key, json.dumps(val, ensure_ascii=False), new_rev, now))
            changes = []
            if not eq(old_state["groups"], groups):
                changes.append("业务域")
            if not eq(_terms_clean(old_state.get("relations")), relations):
                changes.append("关系定义")
            if not eq(sanitize_config(old_state.get("config")), config):
                changes.append("计算配置/默认规则/组合运算")
            for kind_label in changes:
                db.execute("INSERT INTO config_history(rev,kind,summary,created_at) VALUES(?,?,?,?)",
                           (new_rev, kind_label, "配置变更：" + kind_label, now))
            state_hash = _hash({"groups": groups, "metrics": metrics_in, "models": models_in, "relations": relations, "config": config})
            summary = "metric=%d biz=%d groups=%d relations=%d%s" % (len(metrics_in), len(models_in), len(groups), len(relations),
                                                                     ("；已替代旧发布版：" + ",".join(retire_ids)) if retire_ids else "")
            db.execute("INSERT INTO revisions(rev,created_at,state_hash,summary,state_json) VALUES(?,?,?,?,?)",
                       (new_rev, now, state_hash, summary, json.dumps({"groups": groups, "metrics": metrics_in, "models": models_in, "relations": relations, "config": config}, ensure_ascii=False)))
            db.execute("UPDATE meta SET value=? WHERE key='rev'", (str(new_rev),))
            db.commit()
            return h.send_json(200, {"rev": new_rev, "retired": retire_ids, "state": {"groups": groups, "metrics": metrics_in, "models": models_in, "relations": relations, "config": config}})
        except Exception as e:
            db.rollback()
            import logging
            logging.getLogger("brain-ingest-phase1").exception("模型保存失败")
            return _fail(h, 422, "MODEL_SAVE_FAILED", "模型保存失败：" + str(e))


EXPECTED_ARGS = {
    "sum": ["数值"], "avg": ["数值"], "distinct": ["标识"], "count": ["属性"],
    "mul": ["乘数一", "乘数二"], "div": ["分子", "分母"], "add": ["加数一", "加数二"], "sub": ["被减数", "减数"],
    "ontime": ["目标数量", "截止日期", "实际数量", "发生日期"], "percent": ["判定结果"],
}


def _contains_exact(value, target):
    if isinstance(value, dict): return any(_contains_exact(v, target) for v in value.values())
    if isinstance(value, list): return any(_contains_exact(v, target) for v in value)
    return value == target


def delete_model(h, body):
    kind = str((body or {}).get("kind") or "").strip()
    model_id = str((body or {}).get("id") or "").strip()
    if kind not in ("metric", "business") or not model_id:
        return _fail(h, 400, "BAD_REQUEST", "需要提供 kind=metric/business 和模型 id")
    table = "metric_models" if kind == "metric" else "biz_models"
    versions = "metric_versions" if kind == "metric" else "biz_versions"
    ref_tables = [("biz_versions", "业务模型版本")] if kind == "metric" else [("metric_versions", "指标模型版本")]
    with closing(sqlite3.connect(str(h.model_db), timeout=10)) as db:
        _ensure(db)
        row = db.execute(f"SELECT name FROM {table} WHERE family=?", (model_id,)).fetchone()
        if not row:
            return _fail(h, 404, "NOT_FOUND_MODEL", "模型不存在")
        refs = []
        for rt, label in ref_tables:
            for rid, rmodel, payload in db.execute(f"SELECT id,model_id,payload FROM {rt}").fetchall():
                try: data = json.loads(payload or "{}")
                except (TypeError, json.JSONDecodeError): data = {}
                if _contains_exact(data, model_id):
                    refs.append({"kind": label, "id": rid, "name": rmodel})
        if refs:
            return _fail(h, 409, "MODEL_REFERENCED", "模型仍被引用，不能删除", {"references": refs})
        db.execute(f"DELETE FROM {versions} WHERE model_id=?", (model_id,))
        db.execute(f"DELETE FROM {table} WHERE family=?", (model_id,))
        db.commit()
    return h.send_json(200, {"deleted": True, "kind": kind, "id": model_id, "message": "模型及其历史版本已删除"})


def service(h, method, path="/api/models", query=""):
    path = (path or "/api/models").rstrip("/") or "/api/models"
    db_path = str(h.model_db)
    if method == "GET" and path in ("/api/models", ""):
        with closing(sqlite3.connect(db_path, timeout=10)) as db:
            _ensure(db)
            out = read_state(db)
        return h.send_json(200, out)
    if method == "PUT" and path == "/api/models":
        return validate_and_save(h, h._read_json())
    if method == "GET" and path == "/api/models/config":
        with closing(sqlite3.connect(db_path, timeout=10)) as db:
            _ensure(db)
            st = read_state(db)
            hist = [{"rev": r[0], "kind": r[1], "summary": r[2], "created_at": r[3]} for r in db.execute("SELECT rev,kind,summary,created_at FROM config_history ORDER BY id DESC LIMIT 100").fetchall()]
            return h.send_json(200, {"rev": st["rev"], "domains": st["state"]["groups"], "relations": st["state"]["relations"],
                                     "config": st["state"]["config"], "history": hist})
        return
    if method == "GET" and path == "/api/models/audit":
        with closing(sqlite3.connect(db_path, timeout=10)) as db:
            _ensure(db)
            rows = db.execute("SELECT rev,created_at,state_hash,summary FROM revisions ORDER BY rev DESC LIMIT 50").fetchall()
            return h.send_json(200, {"revisions": [{"rev": r[0], "created_at": r[1], "state_hash": r[2], "summary": r[3]} for r in rows]})
        return
    if method == "POST" and path == "/api/models/delete":
        return delete_model(h, h._read_json())
    if method == "POST" and path == "/api/models":
        return _fail(h, 405, "METHOD_NOT_ALLOWED", "请使用 PUT /api/models 保存")
    return _fail(h, 404, "NOT_FOUND", "接口不存在")