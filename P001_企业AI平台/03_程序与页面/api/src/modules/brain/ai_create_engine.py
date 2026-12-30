# -*- coding: utf-8 -*-
"""数据对象 AI 批量创建引擎（原型演练，仅标准库）。

定位：本地规则解析 + 模拟 SAP 合成目录（未接真实大模型、未接真实 SAP、不占用实验 API 预算）。
能力：
  1) 自然语言 + 目录元数据生成候选对象清单（业务范围、推荐理由、粒度、键与字段、静态样例）；
  2) 清单修订：改名、勾选/取消、字段勾选、移除/撤销、追加（自然语言/搜索）、重新推荐（保留手工改名/新增/排除并给出差异）、范围缺口确认；
  3) 批量确认：冻结清单（rev + 幂等键）、逐项复验（表就绪/结构版本摘要）、调用既有 create_root 建草稿、写对象追溯；
  4) 结果核对与只重试可重试项；对并发、二次页签、已写入后断线再试命中既有根对象时只复用、不重复创建。
"""
import hashlib
import json
import re
import secrets
import sqlite3
import threading
from datetime import datetime
from pathlib import Path

from engine import ApiError

RULES_VERSION = "ai-create-rules-20261222-v1"
AI_ENGINE = "rules_only_local"
AI_MODEL = None
AI_NOTE = "本地规则解析 · 未接真实大模型或 SAP"
MAX_NAME = 42
STATUS_LABEL = {"draft": "草稿", "published": "已发布", "disabled": "已停用"}
VALID_ROLES = ("关联键", "普通属性", "时间字段")

READY_NEXT = {
    "NOT_ENABLED": "去数据接入：启用该表并确认字段映射",
    "PENDING_VERSION": "去数据接入：处理结构待确认版本",
    "NO_VERSION": "去数据接入：完成字段映射生成可用版本",
    "NO_VALID_ROWS": "去数据接入：检查表数据有效行",
    "NOT_REGISTERED": "去数据接入：登记并映射该表",
    "NOT_CONNECTED": "去数据接入：先完成该资源的适配器接入",
    "REFERENCE": "仅标准参考，未在本系统核实；如需使用请先到数据接入登记并接入",
    "NO_KEY_FIELDS": "去数据接入：把关联键字段标记为「关联键」并确认映射",
    "FIELD_KEY_MISSING": "勾选缺失的关键字段；如确需裁剪请拆分/派生子对象",
    "VALIDATION_BLOCKED": "按校验反馈处理后再重试",
    "RESOURCE_MISSING": "来源目录已变化，请返回清单重新推荐",
}


def _now() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _sha(obj) -> str:
    text = json.dumps(obj, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


class AiCreateEngine:
    def __init__(self, store, objects_engine, sap_adapter, base_dir: str, knowledge_engine=None):
        self.store = store
        self.oe = objects_engine
        self.sap = sap_adapter
        self.knowledge = knowledge_engine
        self.base_dir = Path(base_dir)
        self.db_path = self.base_dir / "ingest.db"
        self._confirm_lock = threading.RLock()
        self._init_db()

    # ============================================================ DB
    def _conn(self):
        c = sqlite3.connect(str(self.db_path), timeout=20)
        c.row_factory = sqlite3.Row
        return c

    def _init_db(self):
        with self._conn() as c:
            c.executescript("""
            CREATE TABLE IF NOT EXISTS ai_object_list (
              id TEXT PRIMARY KEY, rev INTEGER NOT NULL, query TEXT, context_kind TEXT, context_id TEXT,
              group_id TEXT, state_json TEXT NOT NULL, created_by TEXT, created_at TEXT, updated_at TEXT
            );
            CREATE TABLE IF NOT EXISTS ai_object_list_history (
              id INTEGER PRIMARY KEY AUTOINCREMENT, list_id TEXT NOT NULL, rev INTEGER NOT NULL,
              state_json TEXT NOT NULL, op TEXT, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS ai_object_batch (
              id TEXT PRIMARY KEY, list_id TEXT, list_rev INTEGER, idempotency_key TEXT UNIQUE,
              state TEXT, result_json TEXT NOT NULL, request_json TEXT, created_at TEXT, finished_at TEXT
            );
            CREATE TABLE IF NOT EXISTS ai_object_trace (
              id INTEGER PRIMARY KEY AUTOINCREMENT, object_id TEXT NOT NULL, batch_id TEXT, list_id TEXT,
              list_rev INTEGER, item_id TEXT, query TEXT, catalog_id TEXT, catalog_name TEXT, client TEXT,
              tech_name TEXT, cn_name TEXT, resource_type TEXT, source_id TEXT, table_id TEXT,
              source_version TEXT, reason TEXT, basis TEXT, definition_digest TEXT, source_digest TEXT,
              rules_version TEXT, engine TEXT, model TEXT, created_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_ai_trace_object ON ai_object_trace(object_id);
            CREATE INDEX IF NOT EXISTS idx_ai_list_updated ON ai_object_list(updated_at);
            """)

    def _new_id(self, prefix: str) -> str:
        return prefix + "-" + secrets.token_hex(4)

    # ============================================================ 视图构建
    def _fields_from_mapping(self, mapping: list) -> list:
        out = []
        for m in mapping or []:
            pos = m.get("pos")
            if not isinstance(pos, int):
                continue
            out.append({"pos": pos, "raw": m.get("raw") or "", "label": m.get("label") or m.get("raw") or f"列{pos + 1}",
                        "role": m.get("role") or "普通属性", "is_key": (m.get("role") == "关联键")})
        out.sort(key=lambda x: x["pos"])
        return out

    def _view_from_meta(self, meta: dict, catalog: dict) -> dict:
        fields = []
        for i, f in enumerate(meta.get("fields") or []):
            role = f.get("role") or "普通属性"
            fields.append({"pos": i, "raw": f.get("raw") or "", "label": f.get("label") or f.get("raw") or f"列{i + 1}",
                           "role": role, "is_key": role == "关联键"})
        connected_cat = bool(catalog and catalog.get("connected"))
        if connected_cat:
            rstatus = "not_connected"
            note = meta.get("unavailable_note") or "未接入：当前仅有目录元数据，尚未登记到数据接入"
        else:
            rstatus = "reference"
            note = meta.get("unavailable_note") or "未连接：标准参考，未在本系统核实"
        cid = catalog["id"] if catalog else (meta.get("catalog_id") or "")
        cname = catalog["name"] if catalog else (meta.get("catalog_name") or "")
        tech = meta.get("tech_name") or ""
        cn = meta.get("cn_name") or tech
        keys = meta.get("keywords") or []
        if not keys:
            keys = [tech, cn] + [f["label"] for f in fields if f["label"]]
        return {
            "key": cid + ":tech:" + tech,
            "catalog_id": cid, "catalog_name": cname, "catalog_connected": connected_cat,
            "is_simulation": bool(catalog.get("is_simulation")) if catalog else True,
            "system": catalog.get("system") if catalog else "", "client": catalog.get("client") if catalog else None,
            "tech_name": tech, "cn_name": cn, "cn_source": meta.get("cn_source") or "AI 建议",
            "suggested_name": meta.get("suggested_name") or cn, "resource_type": meta.get("resource_type") or "物理表",
            "module": meta.get("module"), "domain": meta.get("domain"), "stage": meta.get("stage") or "未分环节",
            "stage_order": meta.get("stage_order") or 99, "scope_role": meta.get("scope_role") or "core",
            "extension_label": meta.get("extension_label"),
            "tags": meta.get("tags") or [], "keywords": keys,
            "reason": meta.get("reason") or "目录元数据命中", "description": meta.get("description") or "",
            "grain": meta.get("grain") or "", "category_field": meta.get("category_field"),
            "category_note": meta.get("category_note"), "event_field": meta.get("event_field"),
            "fields": fields, "table_id": None, "source_id": None, "table": None, "version": None,
            "version_label": None, "version_status": None, "resource_status": rstatus,
            "ready": False, "ready_reasons": [note], "sample_rows": [],
        }

    def _view_from_table(self, table_id: str, ctx_id: str = None) -> dict:
        t = self.store.get_table(table_id)
        meta = self.sap.get_meta_for_table(table_id)
        if not t:
            if meta:
                cat = self.sap.by_id.get(meta.get("catalog_id"))
                return self._view_from_meta(meta, cat)
            return None
        s = self.store.get_source(t["source_id"]) or {}
        cat = self.sap.get_catalog_for_source(t["source_id"])
        mapping = self.oe._mapping(t)
        fields = self._fields_from_mapping(mapping)
        ok, reasons, v = self.oe._table_ready(t)
        version_label = v["version_label"] if v else None
        version_status = v["status"] if v else None
        if meta:
            tech = meta.get("tech_name") or (t["table_name"].split(" ")[0] if t["table_name"] else "")
            cn = meta.get("cn_name") or t["table_name"]
            cn_source = meta.get("cn_source") or "源描述"
            suggested_name = meta.get("suggested_name") or cn
            rtype = meta.get("resource_type") or "物理表"
            module, domain = meta.get("module"), meta.get("domain")
            stage, stage_order = meta.get("stage") or "未分环节", meta.get("stage_order") or 99
            scope_role, ext_label = meta.get("scope_role") or "core", meta.get("extension_label")
            tags = meta.get("tags") or []
            keywords = meta.get("keywords") or []
            reason = meta.get("reason") or "目录元数据命中"
            desc = meta.get("description") or ""
            grain = meta.get("grain") or ""
            category_field, category_note, event_field = meta.get("category_field"), meta.get("category_note"), meta.get("event_field")
            catalog_id = meta.get("catalog_id")
            catalog_name = meta.get("catalog_name")
            is_sim = bool(meta.get("is_simulation"))
            system, client = meta.get("system"), meta.get("client")
            catalog_connected = True
        else:
            tech = t["table_name"]; cn = t["table_name"]; cn_source = "源描述"
            suggested_name = t["table_name"]; rtype = "本机文件表"
            module, domain = None, None
            stage, stage_order = "已登记来源表", 50
            scope_role, ext_label = "core", None
            tags = []
            src_name = s.get("name") or ""
            src_clean = re.sub(r"（[^）]*）", "", src_name)
            keywords = [t["table_name"], src_name, src_clean] + [f["label"] for f in fields] + [t["table_name"].replace("（合成）", "")]
            reason = "已登记来源主表"
            desc = (s.get("description") or ("来源：" + s.get("name", "")))
            grain = "一行一条" + t["table_name"] + "记录（按关联键）"
            category_field = category_note = event_field = None
            catalog_id = ctx_id or t["source_id"]
            catalog_name = s.get("name") or t["source_id"]
            is_sim = True
            system, client = "本机已登记来源", None
            catalog_connected = True
        if not keywords:
            keywords = [tech, cn] + [f["label"] for f in fields]
        key = (catalog_id or t["source_id"]) + ":" + table_id

        view = {
            "key": key, "catalog_id": catalog_id or t["source_id"], "catalog_name": catalog_name or s.get("name", ""),
            "catalog_connected": catalog_connected, "is_simulation": is_sim, "system": system or "", "client": client,
            "tech_name": tech, "cn_name": cn, "cn_source": cn_source, "suggested_name": suggested_name,
            "resource_type": rtype, "module": module, "domain": domain, "stage": stage, "stage_order": stage_order,
            "scope_role": scope_role, "extension_label": ext_label, "tags": tags, "keywords": keywords,
            "reason": reason, "description": desc, "grain": grain, "category_field": category_field,
            "category_note": category_note, "event_field": event_field,
            "fields": fields, "table_id": table_id, "source_id": t["source_id"], "table": t, "version": v,
            "version_label": version_label, "version_status": version_status, "resource_status": "connected",
            "ready": bool(ok), "ready_reasons": list(reasons), "sample_rows": [],
        }
        if v and v.get("status") == "usable":
            try:
                rows = self.oe._load_snapshot(t, v)
                out = []
                for r in rows[:3]:
                    d = {}
                    for f in fields:
                        val = str(r.get(f["pos"], ""))
                        d[f["label"]] = val if len(val) <= 60 else val[:57] + "…"
                    out.append(d)
                view["sample_rows"] = out
            except Exception:
                view["sample_rows"] = []
        return view

    def _resources_for_context(self, ctx: dict) -> list:
        views = []
        if ctx["kind"] == "sap_catalog":
            c = self.sap.by_id.get(ctx["id"])
            if not c:
                return []
            for r in c.get("resources") or []:
                tid = r.get("table_id")
                if tid:
                    v = self._view_from_table(tid, c["id"])
                else:
                    v = self._view_from_meta(r, c)
                if v:
                    views.append(v)
        elif ctx["kind"] == "source":
            for t in self.store.list_tables():
                if t["source_id"] != ctx["id"]:
                    continue
                v = self._view_from_table(t["id"], ctx["id"])
                if v:
                    if v.get("catalog_id") != ctx["id"]:
                        v["key"] = ctx["id"] + ":" + t["id"]
                        v["catalog_id"] = ctx["id"]
                        v["catalog_name"] = ctx.get("label") or v["catalog_name"]
                    views.append(v)
        return views

    # ============================================================ 上下文
    def _context_resources(self, ctx: dict) -> list:
        """给前端“新增行”搜索当前目录资源用；不包含字段/样例行。"""
        out = []
        try:
            views = self._resources_for_context({"kind": ctx.get("kind"), "id": ctx.get("id")})
        except Exception:
            views = []
        for v in views:
            ex = self._existing_root(v)
            ex_st = self.oe._status_of(ex) if ex else None
            out.append({
                "resource_key": v.get("key"), "tech_name": v.get("tech_name"), "cn_name": v.get("cn_name"),
                "resource_type": v.get("resource_type"), "stage": v.get("stage"), "client": v.get("client"),
                "description": v.get("description"), "grain": v.get("grain"),
                "version_label": v.get("version_label"), "version_status": v.get("version_status"),
                "resource_status": v.get("resource_status"),
                "ready_reasons": v.get("ready_reasons") or [],
                "table_exists": bool(v.get("table")),
                "existing_object_id": ex.get("id") if ex else None,
                "existing_object_name": ex.get("name") if ex else None,
                "existing_object_status": ex_st,
            })
        return out

    def _contexts(self) -> list:
        out = []
        for c in self.sap.catalogs:
            out.append({
                "kind": "sap_catalog", "id": c["id"], "label": c["name"],
                "short_name": c.get("short_name") or c["name"], "system": c.get("system"),
                "client": c.get("client"), "connected": bool(c.get("connected")),
                "is_simulation": bool(c.get("is_simulation")), "description": c.get("description", ""),
                "resource_count": len(c.get("resources") or []),
                "table_count": sum(1 for r in (c.get("resources") or []) if r.get("table_id")),
            })
        for s in self.store.list_sources():
            if self.sap.is_sap_source(s["id"]):
                continue
            ts = [t for t in self.store.list_tables() if t["source_id"] == s["id"]]
            out.append({
                "kind": "source", "id": s["id"], "label": s["name"], "short_name": s["name"],
                "system": "本机已登记来源", "client": None, "connected": True,
                "is_simulation": True, "description": s.get("description", ""),
                "resource_count": len(ts), "table_count": len(ts),
            })
        # 已连接在前，未连接参考目录在后；保持各自原有顺序
        return [c for c in out if c["connected"]] + [c for c in out if not c["connected"]]

    def _ctx_obj(self, ctx_ref: dict) -> dict:
        cid = ctx_ref.get("id")
        if ctx_ref.get("kind") == "sap_catalog":
            c = self.sap.by_id.get(cid)
            if not c:
                raise ApiError(400, "BAD_CONTEXT", "所选系统/目录不存在")
            return {"kind": "sap_catalog", "id": c["id"], "label": c["name"], "system": c.get("system"),
                    "client": c.get("client"), "connected": bool(c.get("connected")),
                    "is_simulation": bool(c.get("is_simulation"))}
        if ctx_ref.get("kind") == "source":
            s = self.store.get_source(cid)
            if not s or self.sap.is_sap_source(cid):
                raise ApiError(400, "BAD_CONTEXT", "所选系统/目录不存在")
            return {"kind": "source", "id": s["id"], "label": s["name"], "system": "本机已登记来源",
                    "client": None, "connected": True, "is_simulation": True}
        raise ApiError(400, "BAD_CONTEXT", "所选系统/目录不存在")

    def _find_context(self, kind: str, cid: str) -> dict:
        for c in self._contexts():
            if c["kind"] == kind and c["id"] == cid:
                return {"kind": c["kind"], "id": c["id"], "label": c["label"], "system": c.get("system"),
                        "client": c.get("client"), "connected": bool(c.get("connected")),
                        "is_simulation": bool(c.get("is_simulation"))}
        raise ApiError(404, "CONTEXT_NOT_FOUND", "清单所属系统/目录已不存在")

    def catalogs(self) -> dict:
        contexts = self._contexts()
        for c in contexts:
            c["resources"] = self._context_resources(c)
        return {
            "engine": {"engine": AI_ENGINE, "model": AI_MODEL, "note": AI_NOTE, "rules_version": RULES_VERSION,
                       "real_model_connected": False, "real_sap_connected": False},
            "contexts": contexts,
            "note": "当前为本地规则解析 + 模拟 SAP 合成目录：未接真实大模型、未接真实 SAP、不使用实验 API 预算。",
        }
    # ============================================================ 解析与打分
    @staticmethod
    def _parse_query(text: str, views: list) -> dict:
        q = (text or "").strip()
        low = q.lower()
        known_modules = {str(v.get("module") or "").upper() for v in views if v.get("module")}
        toks = re.findall(r"(?<![A-Za-z0-9])([A-Za-z]{2,4})(?![A-Za-z0-9])", q)
        module_tokens = []
        for t in toks:
            tu = t.upper()
            if tu in known_modules and tu not in module_tokens:
                module_tokens.append(tu)
        strip_chars = " 的了“”\"「」'‘’"
        only_terms = []
        for m in re.finditer(r"(?:只要|只需要|仅要|仅建|只建|只保留|仅保留|只做)([^，,。；;但\n]+)", q):
            term = m.group(1).strip(strip_chars)
            if term and term not in only_terms:
                only_terms.append(term)
        exclude_terms = []
        for m in re.finditer(r"(?:暂时不要|先不要|不要|不含|排除|去掉|别加|不建|取消)([^，,。；;但\n]+)", q):
            term = m.group(1).strip(strip_chars)
            if term and term not in exclude_terms:
                exclude_terms.append(term)
        expand_all = any(k in q for k in ("全流程", "全部环节", "所有环节", "全都", "全部建", "全要"))
        single_intent = bool(re.search(r"(?:一张|一个|一条|单个)[^，,。；;\n]{0,12}(?:对象|明细|记录|表)", q)) \
            or bool(re.search(r"(?:带|附带|包含)[^，,。；;\n]{0,14}(?:名称|信息|描述|属性)", q))
        return {"query": q, "low": low, "module_tokens": module_tokens, "only_terms": only_terms,
                "exclude_terms": exclude_terms, "expand_all": expand_all, "single_intent": single_intent}

    def _score(self, low: str, view: dict, module_tokens: list):
        if module_tokens:
            vm = str(view.get("module") or "").upper()
            if not vm or vm not in module_tokens:
                return 0, []
        score = 40 if module_tokens else 0
        cand = list(view.get("keywords") or []) + list(view.get("tags") or []) + \
            [view.get("tech_name"), view.get("cn_name"), view.get("suggested_name"), view.get("extension_label")]
        seen = set()
        hits = []
        for w in cand:
            w = str(w or "").strip()
            if not w:
                continue
            wl = w.lower()
            if wl in seen:
                continue
            seen.add(wl)
            if wl in low:
                hits.append(w)
                score += max(2, len(w)) ** 2
            elif len(low) >= 2 and low in wl and len(wl) <= len(low) + 8:
                hits.append(w)
                score += max(2, len(low)) ** 2
        return score, hits

    @staticmethod
    def _haystack(view: dict) -> str:
        parts = [view.get("tech_name"), view.get("cn_name"), view.get("suggested_name"), view.get("stage"),
                 view.get("extension_label"), view.get("reason"), view.get("description"), view.get("module"),
                 view.get("domain")]
        parts += list(view.get("tags") or []) + list(view.get("keywords") or [])
        return " ".join(str(x or "") for x in parts)

    def _match_only(self, view: dict, terms: list) -> list:
        hay = self._haystack(view)
        matched = []
        for t in terms or []:
            pieces = [p for p in re.split(r"[、/与和及\s]+", t) if p]
            if not pieces:
                continue
            if any(p in hay for p in pieces):
                matched.append(t)
        return matched

    def _excluded_by_term(self, view: dict, term: str) -> bool:
        hay = self._haystack(view)
        if term in hay:
            return True
        pieces = [p for p in re.split(r"[、/与和及\s]+", term) if p]
        return bool(pieces) and all(p in hay for p in pieces)

    def _event_hit(self, view: dict, term: str) -> list:
        ef = view.get("event_field") or {}
        vals = ef.get("values") or {}
        hits = []
        for k, label in vals.items():
            lab = str(label)
            if term and (term in lab or lab in term):
                hits.append({"code": str(k), "label": lab})
        return hits

    @staticmethod
    def _mixed_warning(view: dict, mixed: list) -> str:
        ef = view.get("event_field") or {}
        vals = "、".join(f"{k}={v}" for k, v in (ef.get("values") or {}).items())
        terms = "、".join(f"「{term}」" for term, _ in mixed)
        return (f"该表同时包含不同业务事件（{ef.get('label', '事件类型')}字段取值：{vals}），"
                f"无法只排除{terms}而保留其余，也未提供可执行的字段值筛选；为避免误删有效明细，未自动排除该表。"
                "需确认保留完整范围后再勾选新建。")

    @staticmethod
    def _only_warning(view: dict, only_terms: list) -> str:
        term_txt = "、".join(only_terms)
        cf = view.get("category_field")
        if cf:
            vals = " / ".join(str(x) for x in (cf.get("values") or []))
            return (f"你希望只保留「{term_txt}」，但该表包含不同{cf.get('label', '类别')}"
                    f"（{cf.get('label', '')} {cf.get('raw', '')}：{vals}），当前对象未设置筛选；"
                    "需确认保留完整范围（不自动改对象名/不静默扩围）。")
        cn = view.get("category_note")
        if cn:
            return (f"你希望只保留「{term_txt}」，但当前对象未设置筛选：{cn} "
                    "需确认保留完整范围（不自动改对象名/不静默扩围）。")
        return (f"你希望只保留「{term_txt}」，但当前对象未提供可执行的字段筛选；"
                "需确认保留完整范围后再勾选新建。")

    # ============================================================ 清单项构建与校验
    def _existing_root(self, view: dict):
        if not view or not view.get("table_id") or not view.get("source_id"):
            return None
        for o in self.store.list_objects():
            if o.get("parent_object_id"):
                continue
            if o.get("origin") not in ("manual", "ai"):
                continue
            if o.get("source_id") == view["source_id"] and o.get("main_table_id") == view["table_id"]:
                return o
        return None

    @staticmethod
    def _source_digest(view: dict) -> str:
        return _sha({"table_id": view.get("table_id"), "tech_name": view.get("tech_name"),
                     "version_label": view.get("version_label"), "version_status": view.get("version_status"),
                     "resource_status": view.get("resource_status"),
                     "fields": [[f["pos"], f["raw"], f["label"], f["role"]] for f in view.get("fields") or []]})

    def _build_definition(self, view: dict, fields: list, name: str, group_id: str) -> dict:
        attrs = []
        used = set()
        for f in fields:
            if not f.get("included", True):
                continue
            nm = (f.get("label") or f.get("raw") or "").strip() or ("列" + str(f["pos"] + 1))
            base, k = nm, 2
            while nm in used:
                nm = f"{base} {k}"
                k += 1
            used.add(nm)
            attrs.append({"aid": None, "name": nm,
                          "mapping": {"type": "direct", "table_id": view.get("table_id"), "pos": f["pos"], "field": f["raw"]},
                          "from_parent_aid": None, "origin": "own"})
        return {"name": (name or "").strip(), "group_id": group_id or None,
                "description": view.get("description") or "", "source_id": view.get("source_id"),
                "main_table_id": view.get("table_id"), "grain": view.get("grain") or "",
                "rule_text": "", "joins": [], "attributes": attrs, "created_via": "ai"}

    def _validate_item(self, item: dict, view: dict) -> dict:
        blocks, checks = [], []
        warn_count, computed = 0, {}
        rstatus = view.get("resource_status")
        if rstatus in ("reference", "not_connected"):
            code = "REFERENCE" if rstatus == "reference" else "NOT_CONNECTED"
            blocks.append({"code": code, "message": (view.get("ready_reasons") or ["未接入"])[0]})
        elif not view.get("table"):
            blocks.append({"code": "NOT_REGISTERED", "message": "该表尚未登记到数据接入"})
        else:
            for r in view.get("ready_reasons") or []:
                if "未启用" in r:
                    blocks.append({"code": "NOT_ENABLED", "message": r})
                elif "结构" in r:
                    blocks.append({"code": "PENDING_VERSION", "message": r})
                elif "无有效行" in r:
                    blocks.append({"code": "NO_VALID_ROWS", "message": r})
                elif "版本" in r:
                    blocks.append({"code": "NO_VERSION", "message": r})
                else:
                    blocks.append({"code": "VALIDATION_BLOCKED", "message": r})
            included = [f for f in item.get("fields") or [] if f.get("included", True)]
            if not included:
                blocks.append({"code": "NO_ATTRIBUTES", "message": "未勾选任何字段"})
            else:
                missing = [f["label"] for f in item.get("fields") or [] if f.get("is_key") and not f.get("included", True)]
                if missing:
                    blocks.append({"code": "FIELD_KEY_MISSING",
                                   "message": "未包含身份关键字段：" + "、".join(missing) + "，无法保证一行一条明细"})
                try:
                    v = self.oe.validate(item["definition"], for_publish=False)
                    warn_count = v.get("warn_count", 0)
                    comp = v.get("computed") or {}
                    computed = {"main_rows": comp.get("main_rows"), "result_rows": comp.get("result_rows"),
                                "unique_result_rows": comp.get("unique_result_rows"),
                                "unique_key_text": comp.get("unique_key_text"),
                                "main_key_labels": comp.get("main_key_labels")}
                    checks = [{"key": c.get("key"), "label": c.get("label"), "level": c.get("level"),
                               "message": c.get("message")} for c in (v.get("checks") or []) if c.get("level") != "pass"]
                    for f in v.get("feedback") or []:
                        if f.get("level") == "block" and f.get("code") not in ("ROOT_EXISTS", "TABLE_NOT_READY"):
                            blocks.append({"code": f.get("code") or "VALIDATION_BLOCKED",
                                           "message": f.get("message") or "校验未通过"})
                except ApiError as e:
                    blocks.append({"code": e.code, "message": e.message})
        uniq, seen = [], set()
        for b in blocks:
            key = (b["code"], b["message"])
            if key in seen:
                continue
            seen.add(key)
            uniq.append(b)
        return {"ok": not uniq, "blocks": uniq, "checks": checks, "warn_count": warn_count, "computed": computed}

    def _derive_state(self, item: dict, view: dict):
        if item.get("removed"):
            item["blocking_reasons"] = []
            item["selection"] = "removed"
            item["action_kind"] = "removed"
            item["action_label"] = "已移除"
            return
        ex_id = item.get("existing_object_id")
        if ex_id:
            ex_st = item.get("existing_status")
            msg = f"同一来源同一主表已有根对象「{item.get('existing_object_name')}」（{item.get('existing_status_label')}）"
            if ex_st == "draft":
                item["action_kind"] = "reuse_edit"
                item["selection"] = "reuse_edit"
                item["action_label"] = "已有草稿，继续编辑"
                nxt = "打开已有草稿继续编辑，不会重复创建"
            elif ex_st == "published":
                item["action_kind"] = "reuse"
                item["selection"] = "reuse"
                item["action_label"] = "已有，查看并复用"
                nxt = "打开已有对象查看并复用，不重复创建"
            else:
                item["action_kind"] = "existing_disabled"
                item["selection"] = "blocked"
                item["action_label"] = "已有停用对象，查看并处理"
                nxt = "打开已停用对象查看；如需新对象请人工处理或在其上派生，不自动覆盖"
            item["blocking_reasons"] = [{"code": "EXISTING_ROOT", "message": msg, "next_step": nxt}]
            return
        rstatus = view.get("resource_status") if view else None
        if rstatus == "reference":
            item["selection"] = "blocked"
            item["action_kind"] = "reference"
            item["action_label"] = "仅参考，未接入"
            item["blocking_reasons"] = [{"code": "REFERENCE", "message": (view.get("ready_reasons") or ["标准参考，未连接"])[0],
                                         "next_step": READY_NEXT["REFERENCE"]}]
            return
        if rstatus == "not_connected":
            item["selection"] = "blocked"
            item["action_kind"] = "not_connected"
            item["action_label"] = "未接入：去数据接入"
            item["blocking_reasons"] = [{"code": "NOT_CONNECTED", "message": (view.get("ready_reasons") or ["未接入"])[0],
                                         "next_step": READY_NEXT["NOT_CONNECTED"]}]
            return
        blocks = (item.get("validation") or {}).get("blocks") or []
        if blocks:
            reasons = [{"code": b["code"], "message": b["message"],
                        "next_step": READY_NEXT.get(b["code"], READY_NEXT["VALIDATION_BLOCKED"])} for b in blocks]
            label_map = {"NOT_ENABLED": "未启用：去数据接入", "PENDING_VERSION": "结构待确认：去数据接入",
                         "NO_VERSION": "无可用版本：去数据接入", "NO_VALID_ROWS": "无有效行：去数据接入",
                         "FIELD_KEY_MISSING": "缺少关键字段：需处理", "NO_KEY_FIELDS": "缺关联键：需处理"}
            item["selection"] = "blocked"
            item["action_kind"] = "blocked"
            item["action_label"] = label_map.get(blocks[0]["code"], "需处理：校验未通过")
            item["blocking_reasons"] = reasons
            return
        if item.get("scope_ack_required") and not item.get("scope_acknowledged"):
            item["selection"] = "needs_ack"
            item["action_kind"] = "scope_ack"
            item["action_label"] = "需确认范围后再勾选"
            item["blocking_reasons"] = [{"code": "SCOPE_ACK_REQUIRED",
                                         "message": item.get("scope_warning") or "当前对象未设置筛选，需确认保留完整范围",
                                         "next_step": "展开该行，确认“保留完整范围”后才能勾选新建"}]
            return
        if item.get("user_selected") is True:
            item["selection"] = "create"
            item["action_kind"] = "create"
            item["action_label"] = "勾选，新建草稿" + ("（已确认保留完整范围）" if item.get("scope_acknowledged") else "")
        elif item.get("user_selected") is False:
            item["selection"] = "skip"
            item["action_kind"] = "optional" if item.get("scope_role") == "extension" else "create"
            item["action_label"] = "未勾选"
        elif item.get("preselect"):
            item["selection"] = "create"
            item["action_kind"] = "create"
            item["action_label"] = "勾选，新建草稿"
        else:
            item["selection"] = "skip"
            if item.get("scope_role") == "extension":
                item["action_kind"] = "optional"
                item["action_label"] = "可选扩展，未勾选"
            elif item.get("role") == "related":
                item["action_kind"] = "related"
                item["action_label"] = "关联建议，不自动新建"
            else:
                item["action_kind"] = "skip"
                item["action_label"] = "未勾选"
        item["blocking_reasons"] = []

    def _refresh_item(self, item: dict, view: dict, group_id: str, preselect=None):
        if preselect is not None:
            item["preselect"] = bool(preselect)
        if item.get("unknown_table"):
            tech = item.get("tech_name") or ""
            item["fields"] = []
            item["field_count"] = 0
            item["key_text"] = "待核实"
            item["cn_name"] = "待核实"
            item["resource_type"] = "待核实"
            item["selection"] = "blocked"
            item["action_kind"] = "unknown"
            item["action_label"] = "未知表，待核实"
            item["blocking_reasons"] = [{"code": "NOT_REGISTERED",
                                         "message": f"当前目录未找到源表「{tech}」",
                                         "next_step": "核对技术名，或到数据接入登记并映射后再试"}]
            return
        if view is None:
            item["selection"] = "blocked"
            item["action_kind"] = "blocked"
            item["action_label"] = "资源已不在目录"
            item["blocking_reasons"] = [{"code": "RESOURCE_MISSING", "message": "该资源已不在当前目录/来源中",
                                         "next_step": READY_NEXT["RESOURCE_MISSING"]}]
            return
        old_fields = {f["pos"]: f for f in item.get("fields") or []}
        new_fields = []
        for f in view.get("fields") or []:
            nf = dict(f)
            old = old_fields.get(f["pos"])
            if old is not None and old.get("raw") == f["raw"]:
                nf["included"] = bool(old.get("included", True))
            else:
                nf["included"] = True
            new_fields.append(nf)
        item["fields"] = new_fields
        item["source_digest"] = self._source_digest(view)
        for k in ("tech_name", "cn_name", "cn_source", "resource_type", "module", "stage", "stage_order",
                  "scope_role", "extension_label", "client", "system", "catalog_id", "catalog_name",
                  "is_simulation", "description", "grain", "reason", "version_label", "version_status",
                  "resource_status", "table_id", "source_id", "sample_rows"):
            item[k] = view.get(k)
        item["category_note"] = view.get("category_note")
        item["field_count"] = len(new_fields)
        kls = [f["label"] for f in new_fields if f.get("is_key")]
        item["key_text"] = "、".join(kls) if kls else "（目录未登记关联键）"
        item["suggested_name"] = (item.get("suggested_name") or view.get("suggested_name") or view.get("cn_name") or "").strip()
        item["definition"] = self._build_definition(view, new_fields, item["suggested_name"], group_id)
        item["definition_digest"] = _sha(item["definition"])
        ex = self._existing_root(view)
        if ex:
            st = self.oe._status_of(ex)
            vers = self.store.list_object_versions(ex["id"])
            item["existing_object_id"] = ex["id"]
            item["existing_object_name"] = ex["name"]
            item["existing_status"] = st
            item["existing_status_label"] = STATUS_LABEL.get(st, st)
            item["existing_version_no"] = max((v["version_no"] for v in vers), default=0)
        else:
            for k in ("existing_object_id", "existing_object_name", "existing_status",
                      "existing_status_label", "existing_version_no"):
                item[k] = None
        item["validation"] = self._validate_item(item, view)
        self._derive_state(item, view)

    def _make_item(self, view: dict, role: str, preselect: bool, group_id: str, hits: list = None,
                   scope_ack_required: bool = False, scope_warning: str = None, scope_kind: str = None,
                   manual_added: bool = False) -> dict:
        item = {
            "item_id": "it-" + secrets.token_hex(4),
            "resource_key": view["key"],
            "role": role,
            "preselect": bool(preselect),
            "user_selected": None,
            "manual_edited": False,
            "manual_added": bool(manual_added),
            "removed": False,
            "scope_ack_required": bool(scope_ack_required),
            "scope_acknowledged": False,
            "scope_ack_mode": None,
            "scope_warning": scope_warning,
            "scope_warning_kind": scope_kind,
            "suggested_name": view.get("suggested_name") or view.get("cn_name") or "",
            "recommendation_basis": ("命中：" + "、".join((hits or [])[:8])) if hits else "目录元数据命中",
        }
        self._refresh_item(item, view, group_id)
        return item

    def _make_unknown_item(self, tech_name: str, name: str, ctx: dict) -> dict:
        """手工新增但当前目录找不到的源表：保留待核实，不伪造字段/定义，不参与创建。"""
        tech = (tech_name or "").strip()
        nm = (name or tech).strip()
        return {
            "item_id": "it-" + secrets.token_hex(4),
            "resource_key": "manual-unknown:" + tech.lower(),
            "role": "added", "preselect": False, "user_selected": False,
            "manual_edited": bool(name and name.strip() != tech), "manual_added": True,
            "removed": False, "unknown_table": True,
            "scope_ack_required": False, "scope_acknowledged": False,
            "scope_ack_mode": None, "scope_warning": None, "scope_warning_kind": None,
            "suggested_name": nm, "recommendation_basis": "手工新增：输入表名当前目录未命中，待核实",
            "tech_name": tech, "cn_name": "待核实", "cn_source": "当前目录未找到",
            "resource_type": "待核实", "module": None, "stage": "待核实", "stage_order": 999,
            "scope_role": "core", "extension_label": None,
            "client": (ctx or {}).get("client"), "system": (ctx or {}).get("system"),
            "catalog_id": (ctx or {}).get("id"), "catalog_name": (ctx or {}).get("label"),
            "is_simulation": bool((ctx or {}).get("is_simulation")),
            "description": "当前目录未找到该源表，保留为待核实项。",
            "grain": "", "reason": "手工输入的源表名不在当前目录", "field_count": 0,
            "version_label": "—", "version_status": "", "resource_status": "unknown",
            "table_id": None, "source_id": None, "fields": [], "key_text": "待核实",
            "sample_rows": [], "definition": None, "definition_digest": None, "source_digest": None,
            "validation": {"ok": False, "blocks": [{"code": "NOT_REGISTERED", "message": f"当前目录未找到源表「{tech}」"}],
                           "checks": [], "warn_count": 0, "computed": {}},
            "existing_object_id": None, "existing_object_name": None, "existing_status": None,
            "existing_status_label": None, "existing_version_no": None,
            "selection": "blocked", "action_kind": "unknown", "action_label": "未知表，待核实",
            "blocking_reasons": [{"code": "NOT_REGISTERED", "message": f"当前目录未找到源表「{tech}」",
                                  "next_step": "核对技术名，或到数据接入登记并映射后再试"}],
        }

    # ============================================================ 清单规划
    def _plan_items(self, query: str, ctx: dict, group_id: str, explicit_append: bool = False) -> dict:
        views = self._resources_for_context(ctx)
        parsed = self._parse_query(query, views)
        low = parsed["low"]
        scored = []
        for v in views:
            sc, hits = self._score(low, v, parsed["module_tokens"])
            scored.append({"view": v, "score": sc, "hits": hits})
        matched = [x for x in scored if x["score"] > 0]
        notes, excluded_notes = [], []
        if not views:
            notes.append("当前所选目录/来源没有可读取的资源。")
        if matched and not explicit_append:
            best = max(x["score"] for x in matched)
            threshold = max(2, best * 0.55)
            cands = [x for x in matched if x["score"] >= threshold]
        elif explicit_append:
            cands = list(matched)
        else:
            cands = []
        if parsed["module_tokens"] and not any((v.get("module") or "").upper() in parsed["module_tokens"] for v in views):
            notes.append("当前目录未发现 " + "、".join(parsed["module_tokens"]) + " 模块的资源。")
        if not cands and views and not explicit_append:
            notes.append("没有匹配的资源：可换一种说法、改选系统/目录，或先到数据接入登记来源。")
        # 只要 X：限定资源范围
        if parsed["only_terms"] and cands:
            cands = [x for x in cands if self._match_only(x["view"], parsed["only_terms"])]
            if not cands:
                notes.append("当前目录没有同时满足「" + "、".join(parsed["only_terms"]) + "」的资源。")
        # 排除词：整表排除 / 混合用途事件表保留并标缺口
        final = []
        for x in cands:
            v = x["view"]
            mixed, dropped = [], []
            for term in parsed["exclude_terms"]:
                ev = self._event_hit(v, term)
                if ev:
                    mixed.append((term, ev))
                elif self._excluded_by_term(v, term):
                    dropped.append(term)
            if dropped and not mixed:
                excluded_notes.append({"term": "、".join(dropped), "tech_name": v["tech_name"], "cn_name": v["cn_name"],
                                       "message": f"按排除词「{'、'.join(dropped)}」排除：{v['tech_name']} {v['cn_name']} 不在本次建议范围。"})
                continue
            x["mixed"] = mixed
            final.append(x)
        # 混合用途历史表：只要 X 的限定把它滤掉了，但排除词命中它的混合事件 → 补入并标缺口
        if parsed["exclude_terms"] and parsed["only_terms"]:
            have = {x["view"]["key"] for x in final}
            for v in views:
                if v["key"] in have or v.get("scope_role") != "core":
                    continue
                if not self._match_only(v, parsed["only_terms"]):
                    continue
                mixed = []
                for term in parsed["exclude_terms"]:
                    ev = self._event_hit(v, term)
                    if ev:
                        mixed.append((term, ev))
                if mixed:
                    final.append({"view": v, "score": 0, "hits": [], "mixed": mixed})
                    notes.append(f"保留与「{'、'.join(parsed['only_terms'])}」相关的混合用途表 {v['tech_name']} {v['cn_name']}，并标明范围缺口（未静默删除）。")
        # 角色、勾选默认值与范围缺口
        items = []
        if parsed["single_intent"] and final:
            final.sort(key=lambda x: (-x["score"], x["view"].get("stage_order") or 99))
            primary_key = final[0]["view"]["key"]
        else:
            primary_key = None
        final.sort(key=lambda x: ((x["view"].get("stage_order") or 99), -(x["score"] or 0), x["view"]["tech_name"]))
        for x in final:
            v, key = x["view"], x["view"]["key"]
            if explicit_append:
                role, preselect = "added", True
            elif parsed["single_intent"]:
                if key == primary_key:
                    role, preselect = "core", True
                else:
                    role, preselect = "related", False
            else:
                role = v.get("scope_role") or "core"
                preselect = (role == "core")
                if role == "extension" and parsed["expand_all"]:
                    preselect = True
            ack_req, warning, kind = False, None, None
            mixed = x.get("mixed") or []
            if mixed and role != "related":
                ack_req, warning, kind = True, self._mixed_warning(v, mixed), "mixed_event"
            elif parsed["only_terms"] and role != "related":
                ack_req, warning, kind = True, self._only_warning(v, parsed["only_terms"]), "field_filter"
            item = self._make_item(v, role, preselect, group_id, hits=x["hits"],
                                   scope_ack_required=ack_req, scope_warning=warning, scope_kind=kind,
                                   manual_added=explicit_append)
            items.append(item)
        # 业务范围与提示
        domains = []
        for x in final:
            d = x["view"].get("domain")
            if d and d not in domains:
                domains.append(d)
        mods = parsed["module_tokens"] or sorted({str(x["view"].get("module")) for x in final if x["view"].get("module")})
        scope_parts = []
        if mods:
            scope_parts.append("、".join(mods) + " 模块")
        if domains:
            scope_parts.append("、".join(domains) + "业务")
        if parsed["single_intent"]:
            scope_parts.append("单个对象意图")
        elif not parsed["only_terms"] and not parsed["expand_all"] and any(x["view"].get("scope_role") == "extension" for x in final):
            scope_parts.append("先按核心对象整理，扩展对象可选")
        if parsed["only_terms"]:
            scope_parts.append("限定：" + "、".join(parsed["only_terms"]) + "（未设字段筛选，需确认范围）")
        if parsed["exclude_terms"]:
            scope_parts.append("排除：" + "、".join(parsed["exclude_terms"]))
        if not scope_parts:
            scope_parts.append(ctx.get("label") or "当前目录")
        scope = {
            "text": " · ".join(scope_parts), "modules": mods, "domains": domains,
            "only_terms": parsed["only_terms"], "exclude_terms": parsed["exclude_terms"],
            "single_intent": parsed["single_intent"], "expand_all": parsed["expand_all"],
            "context_label": ctx.get("label"), "context_client": ctx.get("client"),
            "context_system": ctx.get("system"),
        }
        notes.append(f"来源：{ctx.get('label')}" + (f"（Client {ctx.get('client')}）" if ctx.get("client") and str(ctx.get("client")) not in str(ctx.get("label")) else ""))
        if not ctx.get("connected"):
            notes.append("该目录为未连接的标准参考：只能查看参考信息，不能创建，不会伪装为已连接。")
        return {"items": items, "parsed": parsed, "scope": scope, "notes": notes,
                "excluded": excluded_notes, "group_id": group_id}

    def _compose_state(self, list_id: str, rev: int, query: str, ctx: dict, group_id: str, plan: dict,
                       created_at: str = None) -> dict:
        now = _now()
        items = plan["items"]
        state = {
            "list_id": list_id, "rev": rev, "query": query, "context": ctx,
            "group_id": group_id or None,
            "group_name": (self.store.get_group(group_id)["name"] if group_id and self.store.get_group(group_id) else "未分组"),
            "items": items, "scope": plan["scope"], "excluded": plan.get("excluded") or [],
            "notes": plan.get("notes") or [],
            "scope_prompt": self._scope_prompt(items, plan["scope"]),
            "uncovered": self._uncovered(items, plan.get("excluded") or []),
            "summary": self._summary(items), "last_diff": None, "last_batch_id": None,
            "last_confirm": None,
            "ai": {"engine": AI_ENGINE, "model": AI_MODEL, "note": AI_NOTE, "rules_version": RULES_VERSION},
            "rules_version": RULES_VERSION, "created_at": created_at or now, "updated_at": now,
        }
        return state

    @staticmethod
    def _scope_prompt(items: list, scope: dict) -> str:
        if scope.get("single_intent"):
            return None
        core_stages, ext_labels = [], []
        for it in items:
            if it.get("removed") or it.get("unknown_table") or it.get("manual_added") or it.get("stage") == "待核实":
                continue
            if it.get("scope_role") == "extension":
                lab = it.get("extension_label") or it.get("cn_name")
                if lab and lab not in ext_labels:
                    ext_labels.append(lab)
            else:
                st = it.get("stage")
                if st and st not in core_stages:
                    core_stages.append(st)
        if not ext_labels:
            return None
        if len(ext_labels) == 1:
            ext_txt = ext_labels[0]
        else:
            ext_txt = "、".join(ext_labels[:-1]) + "或" + ext_labels[-1]
        return f"我先按{'、'.join(core_stages)}整理。还需要{ext_txt}吗？"

    @staticmethod
    def _uncovered(items: list, excluded: list) -> list:
        out = []
        for it in items:
            if it.get("role") == "related" or it.get("selection") != "blocked":
                continue
            for r in it.get("blocking_reasons") or []:
                if r["code"] == "EXISTING_ROOT":
                    continue
                out.append(f"{it.get('tech_name')} {it.get('cn_name')}：{r['message']}")
                break
        for e in excluded or []:
            out.append(e.get("message") or "")
        return [x for x in out if x]

    @staticmethod
    def _summary(items: list) -> dict:
        vis = [i for i in items if not i.get("removed")]
        return {
            "total": len(vis),
            "create_count": sum(1 for i in vis if i.get("selection") == "create"),
            "reuse_count": sum(1 for i in vis if i.get("selection") in ("reuse", "reuse_edit")),
            "blocked_count": sum(1 for i in vis if i.get("selection") == "blocked"),
            "needs_ack_count": sum(1 for i in vis if i.get("selection") == "needs_ack"),
            "skip_count": sum(1 for i in vis if i.get("selection") == "skip"),
            "removed_count": sum(1 for i in items if i.get("removed")),
            "create_names": [i.get("suggested_name") for i in vis if i.get("selection") == "create"],
        }

    # ============================================================ 存储
    def _save_list(self, state: dict, op: str = "revise"):
        state["updated_at"] = _now()
        state["summary"] = self._summary(state.get("items") or [])
        state["uncovered"] = self._uncovered(state.get("items") or [], state.get("excluded") or [])
        ctx = state.get("context") or {}
        with self._conn() as c:
            c.execute(
                "INSERT OR REPLACE INTO ai_object_list (id, rev, query, context_kind, context_id, group_id, state_json, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (state["list_id"], state["rev"], state.get("query"), ctx.get("kind"), ctx.get("id"),
                 state.get("group_id"), json.dumps(state, ensure_ascii=False), "web",
                 state.get("created_at"), state["updated_at"]))
            c.execute("INSERT INTO ai_object_list_history (list_id, rev, state_json, op, created_at) VALUES (?,?,?,?,?)",
                      (state["list_id"], state["rev"], json.dumps(state, ensure_ascii=False), op, state["updated_at"]))

    def _get_state(self, list_id: str) -> dict:
        with self._conn() as c:
            row = c.execute("SELECT state_json FROM ai_object_list WHERE id=?", (list_id,)).fetchone()
        if not row:
            raise ApiError(404, "LIST_NOT_FOUND", "AI 创建清单不存在或已过期，请重新生成建议清单")
        return json.loads(row["state_json"])

    def get_list(self, list_id: str) -> dict:
        return self._get_state(list_id)

    def _find_item(self, state: dict, item_id: str) -> dict:
        for it in state.get("items") or []:
            if it.get("item_id") == item_id:
                return it
        raise ApiError(404, "ITEM_NOT_FOUND", "清单项不存在，请刷新清单")
    # ============================================================ 自动判断系统
    def _auto_context(self, query: str) -> list:
        raw = []
        for c in self._contexts():
            if not c["connected"]:
                continue
            ctx = {"kind": c["kind"], "id": c["id"]}
            views = self._resources_for_context(ctx)
            parsed = self._parse_query(query, views)
            hits = []
            for v in views:
                sc, kws = self._score(parsed["low"], v, parsed["module_tokens"])
                if sc > 0:
                    # 语境排序取“最强单关键词命中强度”，避免同一来源多个别名命中把分值抬高而挤掉同名来源
                    strength = max([max(2, min(len(k), len(parsed["low"])) or 2) ** 2 for k in kws] or [0])
                    strength = max(strength, 20 if parsed["module_tokens"] else 0)
                    hits.append((strength, sc, v))
            if hits:
                hits.sort(key=lambda x: (-x[0], -x[1]))
                raw.append((c, [(sc, v) for _, sc, v in hits], hits[0][0]))
        if not raw:
            return []
        best = max(x[2] for x in raw)
        cutoff = max(9, best * 0.55) if best >= 9 else 1
        matches = []
        for c, hits, top in raw:
            if top >= cutoff:
                labs = []
                for _, v in hits[:4]:
                    tn, cn = v.get('tech_name') or '', v.get('cn_name') or ''
                    lab = cn if (not tn or tn == cn) else f"{tn} {cn}"
                    if lab not in labs:
                        labs.append(lab)
                matches.append((c, labs))
        return matches

    def suggest(self, body: dict) -> dict:
        query = str(body.get("query") or "").strip()
        if not query:
            raise ApiError(400, "BAD_REQUEST", "请先输入要创建的数据对象需求")
        if len(query) > 500:
            raise ApiError(400, "BAD_REQUEST", "需求描述请控制在 500 字以内")
        group_id = body.get("group_id") or None
        knowledge_result = {"status": "未接入", "entries": [], "count": 0}
        if self.knowledge is not None:
            try:
                knowledge_result = self.knowledge.search({"q": query})
            except Exception:
                knowledge_result = {"status": "服务不可用", "entries": [], "count": 0}
        if group_id and not self.store.get_group(group_id):
            raise ApiError(400, "BAD_REQUEST", "所选分组不存在")
        ctx = None
        ref_kind = body.get("context_kind") or ("sap_catalog" if body.get("catalog_id") else ("source" if body.get("source_id") else None))
        ref_id = body.get("context_id") or body.get("catalog_id") or body.get("source_id")
        if ref_kind and ref_id:
            ctx = self._ctx_obj({"kind": ref_kind, "id": ref_id})
        else:
            matches = self._auto_context(query)
            if len(matches) > 1:
                return {"needs_system_selection": True, "query": query, "question": "要用哪个系统的数据？",
                        "options": [{"kind": c["kind"], "id": c["id"], "label": c["label"], "system": c.get("system"),
                                     "client": c.get("client"), "connected": c["connected"], "matched": m}
                                    for c, m in matches],
                        "knowledge": knowledge_result,
                        "ai": {"engine": AI_ENGINE, "model": AI_MODEL, "note": AI_NOTE, "rules_version": RULES_VERSION}}
            if len(matches) == 1:
                c = matches[0][0]
                ctx = self._ctx_obj({"kind": c["kind"], "id": c["id"]})
        list_id = self._new_id("al")
        if ctx is None:
            now = _now()
            state = {
                "list_id": list_id, "rev": 1, "query": query, "context": None, "group_id": group_id or None,
                "group_name": (self.store.get_group(group_id)["name"] if group_id and self.store.get_group(group_id) else "未分组"),
                "items": [], "scope": {"text": "未匹配到已登记的系统/目录", "modules": [], "domains": [],
                                       "only_terms": [], "exclude_terms": [], "single_intent": False, "expand_all": False},
                "excluded": [], "uncovered": [],
                "notes": ["当前已登记的系统/来源里没有匹配该需求的资源；可改选系统/目录，或先到数据接入登记来源/目录后再试。"],
                "scope_prompt": None, "summary": self._summary([]), "last_diff": None, "last_batch_id": None,
                "last_confirm": None,
                "knowledge": knowledge_result,
                "ai": {"engine": AI_ENGINE, "model": AI_MODEL, "note": AI_NOTE, "rules_version": RULES_VERSION},
                "rules_version": RULES_VERSION, "created_at": now, "updated_at": now,
            }
        else:
            plan = self._plan_items(query, ctx, group_id)
            state = self._compose_state(list_id, 1, query, ctx, group_id, plan)
            state["knowledge"] = knowledge_result
        self._save_list(state, op="suggest")
        return state

    # ============================================================ 清单修订
    def revise(self, list_id: str, body: dict) -> dict:
        op = str(body.get("op") or "").strip()
        if not op:
            raise ApiError(400, "BAD_REQUEST", "缺少 op")
        state = self._get_state(list_id)
        rev = body.get("rev")
        if rev is None or int(rev) != int(state["rev"]):
            raise ApiError(409, "STALE_LIST", f"清单已更新（当前 rev {state['rev']}），已取回最新清单，请重试操作",
                           {"latest_rev": state["rev"], "list": state})
        ctx = state.get("context")
        if ctx is None and op != "rerun":
            raise ApiError(409, "NO_CONTEXT", "该清单没有匹配的系统/目录，请重新生成建议清单")
        group_id = state.get("group_id")
        views = self._resources_for_context(ctx) if ctx and ctx.get("kind") in ("sap_catalog", "source") else []
        vmap = {v["key"]: v for v in views}

        if op == "rename":
            item = self._find_item(state, body.get("item_id"))
            if item.get("removed"):
                raise ApiError(409, "ITEM_REMOVED", "该清单项已移除，请先撤销再改名")
            if item.get("existing_object_id"):
                raise ApiError(422, "READONLY_EXISTING", "该项对应已有对象，不在清单中改名；请打开对象编辑")
            name = str(body.get("name") or "").strip()
            if not name:
                raise ApiError(400, "BAD_REQUEST", "对象名不能为空")
            if len(name) > MAX_NAME:
                raise ApiError(400, "BAD_REQUEST", f"对象名请控制在 {MAX_NAME} 字以内")
            item["suggested_name"] = name
            item["manual_edited"] = True
            self._refresh_item(item, vmap.get(item["resource_key"]), group_id)

        elif op == "select":
            item = self._find_item(state, body.get("item_id"))
            if item.get("removed"):
                raise ApiError(409, "ITEM_REMOVED", "该清单项已移除，请先撤销")
            selected = bool(body.get("selected"))
            view = vmap.get(item["resource_key"])
            self._refresh_item(item, view, group_id)
            if selected:
                if item.get("selection") in ("reuse", "reuse_edit"):
                    raise ApiError(409, "ITEM_REUSE_ONLY", "该表已有根对象，只能复用/打开，不重复创建")
                if item.get("action_kind") in ("reference", "not_connected", "blocked", "existing_disabled"):
                    msg = (item.get("blocking_reasons") or [{"message": "当前项不可新建"}])[0]["message"]
                    raise ApiError(422, "ITEM_BLOCKED", "当前项不可勾选新建：" + msg)
                if item.get("scope_ack_required") and not item.get("scope_acknowledged"):
                    raise ApiError(422, "SCOPE_NOT_ACK", "当前项范围未确认：请先展开该行确认“保留完整范围”后再勾选新建")
                item["user_selected"] = True
            else:
                item["user_selected"] = False
            self._refresh_item(item, view, group_id)

        elif op == "ack_scope":
            item = self._find_item(state, body.get("item_id"))
            if item.get("removed"):
                raise ApiError(409, "ITEM_REMOVED", "该清单项已移除，请先撤销")
            if not item.get("scope_ack_required"):
                raise ApiError(422, "NO_SCOPE_GAP", "当前项没有需要确认的范围缺口")
            mode = str(body.get("mode") or "keep_full")
            if mode not in ("keep_full", "supplement"):
                raise ApiError(400, "BAD_REQUEST", "mode 仅支持 keep_full / supplement")
            item["scope_acknowledged"] = True
            item["scope_ack_mode"] = mode
            item["scope_ack_at"] = _now()
            if mode == "keep_full":
                item["user_selected"] = True
                item["ack_note"] = "已确认：保留完整范围（当前未设置字段筛选，不自动改对象名、不静默扩围）。"
            else:
                item["user_selected"] = False
                note = str(body.get("note") or "").strip()
                item["ack_note"] = ("已记录补充筛选需求" + (f"（{note}）" if note else "") +
                                    "；当前未配置字段值筛选，仅先确认保留完整范围，不按关键词过滤；勾选后可新建完整范围草稿。")
            self._refresh_item(item, vmap.get(item["resource_key"]), group_id)

        elif op in ("remove", "restore"):
            item = self._find_item(state, body.get("item_id"))
            if op == "remove":
                if not item.get("removed"):
                    item["_prev_user_selected"] = item.get("user_selected")
                    item["removed"] = True
            else:
                if item.get("removed"):
                    item["removed"] = False
                    prev = item.pop("_prev_user_selected", None)
                    if item.get("scope_ack_required") and not item.get("scope_acknowledged") and prev is True:
                        item["user_selected"] = None
                    else:
                        item["user_selected"] = prev
            self._refresh_item(item, vmap.get(item["resource_key"]), group_id)

        elif op == "fields":
            item = self._find_item(state, body.get("item_id"))
            if item.get("removed"):
                raise ApiError(409, "ITEM_REMOVED", "该清单项已移除，请先撤销")
            if item.get("existing_object_id"):
                raise ApiError(422, "READONLY_EXISTING", "该项对应已有对象，字段调整请打开对象编辑")
            positions = body.get("positions")
            if not isinstance(positions, list):
                raise ApiError(400, "BAD_REQUEST", "positions 须为数组")
            try:
                pos_set = {int(p) for p in positions}
            except (TypeError, ValueError):
                raise ApiError(400, "BAD_REQUEST", "positions 含非法列位")
            if not pos_set:
                raise ApiError(400, "BAD_REQUEST", "至少保留一个字段")
            known = {f["pos"] for f in item.get("fields") or []}
            if not pos_set <= known:
                raise ApiError(400, "BAD_REQUEST", "positions 含不存在的列位")
            for f in item.get("fields") or []:
                f["included"] = (f["pos"] in pos_set)
            item["user_selected"] = None
            self._refresh_item(item, vmap.get(item["resource_key"]), group_id)

        elif op == "add_manual":
            tech_in = str(body.get("tech_name") or "").strip()
            rkey = str(body.get("resource_key") or "").strip()
            name = str(body.get("name") or "").strip()
            if not tech_in and not rkey:
                raise ApiError(400, "BAD_REQUEST", "请填写或选择源表名后再添加")
            if name and len(name) > MAX_NAME:
                raise ApiError(400, "BAD_REQUEST", f"对象名请控制在 {MAX_NAME} 字以内")
            view = vmap.get(rkey) if rkey else None
            if view is None and tech_in:
                exact = [v for v in views if str(v.get("tech_name") or "").strip().lower() == tech_in.lower()]
                if len(exact) == 1:
                    view = exact[0]
            if view is not None:
                tech_in = view.get("tech_name") or tech_in
                existing = next((it for it in state["items"] if it.get("resource_key") == view["key"]), None)
                if existing is not None:
                    raise ApiError(409, "DUPLICATE_ROW",
                                   f"该源表已在清单中（{existing.get('suggested_name') or existing.get('tech_name')}），不重复新增",
                                   {"item_id": existing.get("item_id"), "removed": bool(existing.get("removed"))})
                item = self._make_item(view, "added", True, group_id, manual_added=True)
                auto_name = view.get("suggested_name") or view.get("cn_name") or tech_in
                nm = name or auto_name
                item["suggested_name"] = nm
                item["manual_edited"] = bool(name and name != auto_name)
                item["recommendation_basis"] = "手工新增：按当前目录资源匹配"
                self._refresh_item(item, view, group_id)
                state["items"].insert(0, item)
            else:
                if not tech_in:
                    raise ApiError(400, "BAD_REQUEST", "当前目录资源缺少技术名")
                dup = next((it for it in state["items"] if str(it.get("tech_name") or "").strip().lower() == tech_in.lower()), None)
                if dup is not None:
                    raise ApiError(409, "DUPLICATE_ROW",
                                   f"源表「{tech_in}」已在清单中（{dup.get('suggested_name') or dup.get('tech_name')}），不重复新增",
                                   {"item_id": dup.get("item_id"), "removed": bool(dup.get("removed"))})
                item = self._make_unknown_item(tech_in, name or tech_in, ctx)
                state["items"].insert(0, item)
            state["last_manual_add"] = {"at": _now(), "item_id": item["item_id"], "tech_name": item.get("tech_name"),
                                        "suggested_name": item.get("suggested_name"), "unknown": bool(item.get("unknown_table"))}

        elif op == "append":
            text = str(body.get("text") or "").strip()
            if not text:
                raise ApiError(400, "BAD_REQUEST", "请输入要追加的内容（自然语言或表名）")
            if len(text) > 300:
                raise ApiError(400, "BAD_REQUEST", "追加内容请控制在 300 字以内")
            parsed_add = self._parse_query(text, views)
            existing_by_key = {it["resource_key"]: it for it in state["items"]}
            changed = []
            # 追加内容里的排除词：对已有项生效（不静默删除混合用途表，只标缺口并让其重新确认）
            for it in state["items"]:
                if it.get("removed"):
                    continue
                v = vmap.get(it["resource_key"])
                if not v:
                    continue
                for term in parsed_add["exclude_terms"]:
                    ev = self._event_hit(v, term)
                    if ev:
                        if it.get("scope_warning_kind") != "mixed_event":
                            it["scope_ack_required"] = True
                            it["scope_warning_kind"] = "mixed_event"
                            it["scope_warning"] = self._mixed_warning(v, [(term, ev)])
                            it["scope_acknowledged"] = False
                            it["scope_ack_mode"] = None
                            it["user_selected"] = None
                            self._refresh_item(it, v, group_id)
                            changed.append(f"范围缺口待确认：{it['tech_name']}（{term}）")
                    elif self._excluded_by_term(v, term):
                        if not it.get("removed"):
                            it["_prev_user_selected"] = it.get("user_selected")
                            it["removed"] = True
                            self._refresh_item(it, v, group_id)
                            note = {"term": term, "tech_name": it["tech_name"], "cn_name": it["cn_name"],
                                    "message": f"按追加内容中的排除词「{term}」排除：{it['tech_name']} {it['cn_name']} 已移出本次范围（可点“撤销”恢复）。"}
                            if note not in (state.get("excluded") or []):
                                state.setdefault("excluded", []).append(note)
                            changed.append(f"已排除：{it['tech_name']} {it['cn_name']}（{term}）")
            plan_add = self._plan_items(text, ctx, group_id, explicit_append=True)
            added = []
            for new in plan_add["items"]:
                key = new["resource_key"]
                old = existing_by_key.get(key)
                if old is not None:
                    if old.get("removed") and not old.get("manual_added"):
                        continue
                    if old.get("role") == "related" and not old.get("removed"):
                        old["role"] = "core"
                        old["preselect"] = True
                        old["user_selected"] = None
                        self._refresh_item(old, vmap.get(key), group_id)
                        changed.append(f"升级为新建建议：{old['tech_name']} {old['cn_name']}")
                    continue
                state["items"].append(new)
                existing_by_key[key] = new
                added.append(f"{new['tech_name']} {new['cn_name']}")
            for e in plan_add.get("excluded") or []:
                if e not in (state.get("excluded") or []):
                    state.setdefault("excluded", []).append(e)
            add_notes = [n for n in (plan_add.get("notes") or []) if n not in (state.get("notes") or []) and not n.startswith("来源：")]
            state["notes"] = (state.get("notes") or []) + add_notes
            state["last_append"] = {"at": _now(), "text": text, "added": added, "changed": changed}
            state["items"].sort(key=lambda it: ((it.get("stage_order") or 99), it.get("tech_name") or ""))

        elif op == "rerun":
            new_query = str(body.get("query") or "").strip() or state.get("query")
            new_ctx = ctx
            rk = body.get("context_kind") or ("sap_catalog" if body.get("catalog_id") else ("source" if body.get("source_id") else None))
            rid = body.get("context_id") or body.get("catalog_id") or body.get("source_id")
            if rk and rid:
                new_ctx = self._ctx_obj({"kind": rk, "id": rid})
            fresh_plan = self._plan_items(new_query, new_ctx, group_id)
            merged = self._merge_rerun(state, fresh_plan)
            state["query"] = new_query
            state["context"] = new_ctx
            state["items"] = merged["items"]
            state["scope"] = fresh_plan["scope"]
            state["excluded"] = fresh_plan.get("excluded") or []
            state["notes"] = fresh_plan.get("notes") or []
            state["last_diff"] = merged["diff"]
            state["scope_prompt"] = self._scope_prompt(state["items"], state["scope"])

        elif op == "undo":
            # 撤销上一步：取上一 rev 的清单快照恢复为当前内容（保留最新批次/确认关联，便于回查已创建草稿）
            prev_rev = int(state["rev"]) - 1
            with self._conn() as c:
                row = c.execute("SELECT state_json FROM ai_object_list_history WHERE list_id=? AND rev=? ORDER BY id DESC LIMIT 1",
                                (list_id, prev_rev)).fetchone()
            if not row:
                raise ApiError(422, "NOTHING_TO_UNDO", "没有可撤销的上一步操作（已是初始清单）")
            cur_rev = int(state["rev"])
            restored = json.loads(row["state_json"])
            restored["rev"] = cur_rev - 1
            restored["last_batch_id"] = state.get("last_batch_id")
            restored["last_confirm"] = state.get("last_confirm")
            restored["last_undo"] = {"at": _now(), "from_rev": cur_rev, "restored_rev": cur_rev - 1}
            state = restored

        else:
            raise ApiError(400, "BAD_REQUEST", "不支持的清单操作：" + op)

        # 提示信息只保留本次操作产生的，避免上次“撤销/追加/重新推荐”的提示串到后续操作
        if op != "undo":
            state.pop("last_undo", None)
        if op != "append":
            state.pop("last_append", None)
        if op != "rerun":
            state.pop("last_diff", None)

        state["rev"] = int(state["rev"]) + 1
        if ctx is not None:
            state["scope_prompt"] = self._scope_prompt(state.get("items") or [], state.get("scope") or {})
        self._save_list(state, op=op if op != "rerun" else "rerun")
        return state

    def _merge_rerun(self, state: dict, fresh_plan: dict) -> dict:
        old_items = state.get("items") or []
        fresh_items = fresh_plan.get("items") or []
        fresh_by_key = {it["resource_key"]: it for it in fresh_items}
        merged, used = [], set()
        diff = {"added": [], "removed": [], "changed": [], "preserved_edits": [], "excluded_kept": []}
        for old in old_items:
            key = old["resource_key"]
            fresh = fresh_by_key.get(key)
            if old.get("removed"):
                merged.append(old)
                used.add(key)
                diff["excluded_kept"].append(f"{old['tech_name']} {old['cn_name']}")
                continue
            if old.get("manual_added"):
                merged.append(old)
                used.add(key)
                diff["preserved_edits"].append(f"手工新增：{old['suggested_name']}")
                continue
            if fresh is None:
                diff["removed"].append(f"{old['tech_name']} {old['cn_name']}")
                continue
            if old.get("manual_edited"):
                fresh["suggested_name"] = old["suggested_name"]
                fresh["manual_edited"] = True
                fresh["definition"]["name"] = old["suggested_name"]
                fresh["definition_digest"] = _sha(fresh["definition"])
                diff["preserved_edits"].append(f"手工改名：{old['suggested_name']}")
            if old.get("source_digest") != fresh.get("source_digest"):
                diff["changed"].append(f"{fresh['tech_name']} {fresh['cn_name']}：字段/版本变化")
            elif old.get("action_label") != fresh.get("action_label"):
                diff["changed"].append(f"{fresh['tech_name']} {fresh['cn_name']}：{old.get('action_label')} → {fresh.get('action_label')}")
            merged.append(fresh)
            used.add(key)
        for fresh in fresh_items:
            if fresh["resource_key"] in used:
                continue
            merged.append(fresh)
            used.add(fresh["resource_key"])
            diff["added"].append(f"{fresh['tech_name']} {fresh['cn_name']}")
        return {"items": merged, "diff": diff}

    # ============================================================ 渲染与字段
    def _rebuild_def(self, item: dict, view: dict, fields: list, name: str, group_id: str):
        item["suggested_name"] = name
        item["fields"] = fields
        item["definition"] = self._build_definition(view, fields, name, group_id)
        item["definition_digest"] = _sha(item["definition"])
        item["source_digest"] = self._source_digest(view)
        item["validation"] = self._validate_item(item, view)

    def _views_map(self, state: dict) -> dict:
        ctx = state.get("context") or {}
        if ctx.get("kind") not in ("sap_catalog", "source") or not ctx.get("id"):
            return {}
        try:
            return {v["key"]: v for v in self._resources_for_context(ctx)}
        except Exception:
            return {}

    # ============================================================ 批次确认 / 重试 / 回查
    RETRYABLE_CODES = {"NOT_ENABLED", "PENDING_VERSION", "NO_VERSION", "NO_VALID_ROWS", "NO_KEY_FIELDS", "VALIDATION_BLOCKED"}

    @staticmethod
    def _base_result(item: dict) -> dict:
        return {
            "item_id": item.get("item_id"), "tech_name": item.get("tech_name"), "cn_name": item.get("cn_name"),
            "suggested_name": item.get("suggested_name"), "resource_type": item.get("resource_type"),
            "module": item.get("module"), "stage": item.get("stage"), "client": item.get("client"),
            "source_name": item.get("catalog_name"), "cn_source": item.get("cn_source"),
            "selection": item.get("selection"), "action_kind": item.get("action_kind"),
            "result_object_id": None, "result_object_name": None, "result_version_no": None,
            "status": "not_executed", "code": None, "message": "", "next_step": None, "retryable": False,
            "existing_object_id": item.get("existing_object_id"),
        }

    def _insert_trace(self, oid: str, batch_id: str, state: dict, item: dict):
        ctx = state.get("context") or {}
        with self._conn() as c:
            c.execute(
                "INSERT INTO ai_object_trace (object_id,batch_id,list_id,list_rev,item_id,query,catalog_id,catalog_name,client,tech_name,cn_name,resource_type,source_id,table_id,source_version,reason,basis,definition_digest,source_digest,rules_version,engine,model,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (oid, batch_id, state.get("list_id"), state.get("rev"), item.get("item_id"), state.get("query"),
                 ctx.get("id") or item.get("catalog_id"), ctx.get("label") or item.get("catalog_name"),
                 ctx.get("client") or item.get("client"), item.get("tech_name"), item.get("cn_name"),
                 item.get("resource_type"), item.get("source_id"), item.get("table_id"),
                 item.get("version_label") or item.get("resource_status"), item.get("reason"),
                 item.get("recommendation_basis"), item.get("definition_digest"), item.get("source_digest"),
                 RULES_VERSION, AI_ENGINE, AI_MODEL, _now()))

    def _process_create(self, item: dict, view: dict, state: dict, batch_id: str, op: str = "confirm") -> dict:
        r = self._base_result(item)
        r["selection"] = "create"
        if view is None:
            r.update(status="blocked", code="RESOURCE_MISSING", message="该资源已不在当前目录/来源中",
                     next_step=READY_NEXT["RESOURCE_MISSING"], retryable=False, action_kind="blocked")
            return r
        if not view.get("table"):
            code = "REFERENCE" if view.get("resource_status") == "reference" else "NOT_CONNECTED"
            r.update(status="blocked", code=code, message=(view.get("ready_reasons") or ["未接入"])[0],
                     next_step=READY_NEXT.get(code), retryable=False,
                     action_kind="reference" if code == "REFERENCE" else "not_connected")
            return r
        if item.get("source_digest") != self._source_digest(view):
            r.update(status="blocked", code="SOURCE_CHANGED",
                     message="清单生成后来源结构/映射/版本已变化（字段与版本摘要不一致），该项已挂起",
                     next_step="返回清单，点击“重新推荐/重新预检”核对并合入变化后再确认", retryable=False,
                     action_kind="blocked")
            return r
        if item.get("scope_ack_required") and not item.get("scope_acknowledged"):
            r.update(status="blocked", code="SCOPE_NOT_ACK", message="该项范围未确认，不能创建",
                     next_step="返回清单，展开该项确认“保留完整范围”后再勾选", retryable=False, action_kind="scope_ack")
            return r
        ex = self._existing_root(view)
        if ex:
            st = self.oe._status_of(ex)
            if st == "disabled":
                r.update(status="blocked", code="EXISTING_DISABLED",
                         message=f"同一主表已有停用根对象「{ex['name']}」，未自动覆盖",
                         next_step="打开已停用对象查看；如需新对象请人工处理或在其上派生", retryable=False,
                         action_kind="existing_disabled", existing_object_id=ex["id"])
                return r
            vers = self.store.list_object_versions(ex["id"])
            r.update(status="reused", result_object_id=ex["id"], result_object_name=ex["name"],
                     result_version_no=max((v["version_no"] for v in vers), default=0),
                     message=("已有草稿对象「%s」，复用该草稿（未新建）" if st == "draft" else "已有已发布根对象「%s」，直接复用（未重复创建）") % ex["name"],
                     action_kind="open_object", code=("EXISTING_DRAFT" if st == "draft" else "EXISTING_PUBLISHED"))
            return r
        fresh = dict(item)
        fresh["fields"] = [dict(f) for f in item.get("fields") or []]
        fresh["definition"] = json.loads(json.dumps(item["definition"], ensure_ascii=False))
        val = self._validate_item(fresh, view)
        if not val["ok"]:
            b = val["blocks"][0]
            r.update(status="blocked", code=b["code"], message=b["message"],
                     next_step=READY_NEXT.get(b["code"], READY_NEXT["VALIDATION_BLOCKED"]),
                     retryable=b["code"] in self.RETRYABLE_CODES, action_kind="blocked")
            return r
        try:
            detail = self.oe.create_root({"definition": fresh["definition"]})
        except ApiError as e:
            details = e.details or {}
            root = details.get("root_object")
            if e.code == "DEFINITION_BLOCKED" and root:
                rst = root.get("status")
                if rst == "disabled":
                    r.update(status="blocked", code="EXISTING_DISABLED",
                             message=f"同一主表已有停用根对象「{root.get('name')}」，未自动覆盖",
                             next_step="打开已停用对象查看；如需新对象请人工处理或在其上派生", retryable=False,
                             action_kind="existing_disabled", existing_object_id=root.get("id"))
                else:
                    r.update(status="reused", result_object_id=root.get("id"), result_object_name=root.get("name"),
                             result_version_no=root.get("published_version_no") or 1,
                             message=f"命中既有根对象「{root.get('name')}」（{root.get('status_label')}），未重复创建",
                             action_kind="open_object",
                             code=("EXISTING_DRAFT" if rst == "draft" else "EXISTING_PUBLISHED"))
                return r
            r.update(status="blocked", code=e.code or "DEFINITION_BLOCKED", message=e.message or "定义未通过校验",
                     next_step=READY_NEXT["VALIDATION_BLOCKED"],
                     retryable=(e.code not in ("BAD_REQUEST", "BAD_DEFINITION")), action_kind="blocked")
            return r
        except Exception as e:  # noqa: BLE001 —— 写入异常按可重试阻断处理，重试时仍走根对象唯一性防重
            r.update(status="blocked", code="CREATE_FAILED", message="写入失败：" + str(e),
                     next_step="稍后在批次结果中重试；若已写入，重试只会复用不会重复创建",
                     retryable=True, action_kind="blocked")
            return r
        oid = detail["object"]["id"]
        self._insert_trace(oid, batch_id, state, item)
        r.update(status="created", result_object_id=oid, result_object_name=detail["object"]["name"],
                 result_version_no=1, message="已创建草稿（未发布）",
                 action_kind="open_object", code=None, retryable=False)
        return r

    def confirm(self, list_id: str, body: dict) -> dict:
        idem = str(body.get("idempotency_key") or "").strip()
        if not idem:
            raise ApiError(400, "BAD_REQUEST", "缺少幂等键 idempotency_key")
        if len(idem) > 120:
            raise ApiError(400, "BAD_REQUEST", "幂等键过长")
        rev = body.get("rev")

        def _replay():
            with self._conn() as c:
                row = c.execute("SELECT id, result_json FROM ai_object_batch WHERE idempotency_key=?", (idem,)).fetchone()
            if not row:
                return None
            res = json.loads(row["result_json"])
            res["replayed"] = True
            res["replay"] = True
            res["replay_note"] = "相同幂等键已确认过：直接返回原批次结果，未重复创建。"
            return res

        hit = _replay()
        if hit:
            return hit
        with self._confirm_lock:
            with self.oe.store._lock:
                hit = _replay()
                if hit:
                    return hit
                state = self._get_state(list_id)
                if rev is None or int(rev) != int(state["rev"]):
                    raise ApiError(409, "STALE_LIST",
                                   f"清单已更新（当前 rev {state['rev']}），已取回最新清单，请核对后再提交",
                                   {"latest_rev": state["rev"], "list": state})
                batch_id = self._new_id("ab")
                now = _now()
                views = self._views_map(state)
                results, snapshot = [], []
                for item in state["items"]:
                    snapshot.append({"item_id": item.get("item_id"), "tech_name": item.get("tech_name"),
                                     "cn_name": item.get("cn_name"), "suggested_name": item.get("suggested_name"),
                                     "selection": item.get("selection"), "action_label": item.get("action_label"),
                                     "scope_role": item.get("scope_role"), "stage": item.get("stage"),
                                     "resource_type": item.get("resource_type"), "client": item.get("client")})
                    sel = item.get("selection")
                    if sel == "removed":
                        r = self._base_result(item)
                        r.update(status="not_executed", message="已移除，不参与本次创建", action_kind="removed")
                        results.append(r)
                        continue
                    if sel in ("reuse", "reuse_edit"):
                        view = views.get(item["resource_key"])
                        ex = self._existing_root(view) if view else None
                        r = self._base_result(item)
                        if ex:
                            st = self.oe._status_of(ex)
                            if st == "disabled":
                                r.update(status="blocked", code="EXISTING_DISABLED",
                                         message=f"同一主表已有停用根对象「{ex['name']}」，未自动覆盖",
                                         next_step="打开已停用对象查看；如需新对象请人工处理或在其上派生",
                                         action_kind="existing_disabled", retryable=False)
                            else:
                                vers = self.store.list_object_versions(ex["id"])
                                r.update(status="reused", result_object_id=ex["id"], result_object_name=ex["name"],
                                         result_version_no=max((v["version_no"] for v in vers), default=0),
                                         message=("已有草稿对象，复用该草稿（未新建）" if st == "draft" else "已有已发布根对象，直接复用（未重复创建）"),
                                         action_kind="open_object", code=("EXISTING_DRAFT" if st == "draft" else "EXISTING_PUBLISHED"))
                        else:
                            r.update(status="blocked", code="EXISTING_MISSING", message="原已有对象状态已变化，请返回清单重新确认",
                                     next_step="返回清单重新推荐", action_kind="blocked", retryable=False)
                        results.append(r)
                        continue
                    if sel in ("blocked", "needs_ack"):
                        r = self._base_result(item)
                        rs = item.get("blocking_reasons") or []
                        codes = {b.get("code") for b in ((item.get("validation") or {}).get("blocks") or [])}
                        retryable = (item.get("action_kind") == "blocked" and bool(codes & self.RETRYABLE_CODES))
                        r.update(status="blocked", code=(rs[0]["code"] if rs else "BLOCKED"),
                                 message=(rs[0]["message"] if rs else "当前项被阻断，未创建"),
                                 next_step=(rs[0].get("next_step") if rs else None),
                                 action_kind=item.get("action_kind"), retryable=retryable)
                        results.append(r)
                        continue
                    if sel == "create":
                        results.append(self._process_create(item, views.get(item["resource_key"]), state, batch_id))
                        continue
                    r = self._base_result(item)
                    if item.get("scope_role") == "extension":
                        msg = "可选扩展未勾选，未执行"
                    elif item.get("role") == "related":
                        msg = "关联建议，不自动新建"
                    else:
                        msg = "未勾选，未执行"
                    r.update(status="not_executed", message=msg, action_kind=item.get("action_kind"))
                    results.append(r)
                created = [r for r in results if r["status"] == "created"]
                reused = [r for r in results if r["status"] == "reused"]
                blocked = [r for r in results if r["status"] == "blocked"]
                not_exec = [r for r in results if r["status"] == "not_executed"]
                status = "success" if not blocked else ("partial" if (created or reused) else "blocked")
                result = {
                    "batch_id": batch_id, "list_id": list_id, "list_rev": state["rev"], "query": state.get("query"),
                    "context": state.get("context"), "group_id": state.get("group_id"), "group_name": state.get("group_name"),
                    "created_at": now, "finished_at": _now(), "idempotency_key": idem, "status": status,
                    "summary": {"total": len(results), "created": len(created), "reused": len(reused),
                                "blocked": len(blocked), "not_executed": len(not_exec)},
                    "items": results, "retries": [],
                    "list_snapshot": {"list_id": list_id, "rev": state["rev"], "query": state.get("query"),
                                      "items": snapshot, "scope_prompt": state.get("scope_prompt"),
                                      "notes": state.get("notes"), "ai": state.get("ai")},
                    "ai": {"engine": AI_ENGINE, "model": AI_MODEL, "note": AI_NOTE, "rules_version": RULES_VERSION},
                    "replay": False, "replayed": False,
                }
                with self._conn() as c:
                    c.execute(
                        "INSERT INTO ai_object_batch (id, list_id, list_rev, idempotency_key, state, result_json, request_json, created_at, finished_at) VALUES (?,?,?,?,?,?,?,?,?)",
                        (batch_id, list_id, state["rev"], idem, status, json.dumps(result, ensure_ascii=False),
                         json.dumps(body, ensure_ascii=False), now, result["finished_at"]))
                state["last_batch_id"] = batch_id
                state["last_confirm"] = {"batch_id": batch_id, "summary": result["summary"], "status": status,
                                         "finished_at": result["finished_at"]}
                self._save_list(state, op="confirm")
                return result

    def _update_result_summary(self, result: dict):
        rs = result["items"]
        result["summary"] = {
            "total": len(rs),
            "created": sum(1 for r in rs if r["status"] == "created"),
            "reused": sum(1 for r in rs if r["status"] == "reused"),
            "blocked": sum(1 for r in rs if r["status"] == "blocked"),
            "not_executed": sum(1 for r in rs if r["status"] == "not_executed"),
        }
        result["status"] = "success" if result["summary"]["blocked"] == 0 else (
            "partial" if (result["summary"]["created"] or result["summary"]["reused"]) else "blocked")

    def retry(self, batch_id: str, body: dict) -> dict:
        with self._confirm_lock:
            with self.oe.store._lock:
                with self._conn() as c:
                    row = c.execute("SELECT result_json FROM ai_object_batch WHERE id=?", (batch_id,)).fetchone()
                if not row:
                    raise ApiError(404, "BATCH_NOT_FOUND", "批次不存在")
                result = json.loads(row["result_json"])
                state = self._get_state(result["list_id"])
                items_by_id = {i["item_id"]: i for i in state.get("items") or []}
                requested = body.get("item_ids")
                req_set = set(requested) if isinstance(requested, list) and requested else None
                targets = [r for r in result["items"] if r["status"] == "blocked" and r.get("retryable")
                           and (req_set is None or r["item_id"] in req_set)]
                if not targets:
                    result["retry_note"] = "没有可重试项：仅“可重试”的阻断项参与重试；已创建/已复用/未勾选/需返回清单处理的项不会重复执行。"
                    return result
                log = {"at": _now(), "requested": [t["item_id"] for t in targets],
                       "created": [], "reused": [], "still_blocked": []}
                views = self._views_map(state)
                for tr in targets:
                    item = items_by_id.get(tr["item_id"])
                    if not item:
                        tr.update(status="blocked", code="ITEM_MISSING", message="清单项已不存在，无法重试",
                                  next_step="返回清单重新推荐", retryable=False)
                        log["still_blocked"].append(tr["item_id"])
                        continue
                    view = views.get(item["resource_key"])
                    if item.get("source_digest") != (self._source_digest(view) if view else None):
                        tr.update(status="blocked", code="SOURCE_CHANGED",
                                  message="来源结构/映射/版本已变化，清单需重新预检后才能重试",
                                  next_step="返回清单，点击“重新推荐/重新预检”合入变化后再确认",
                                  retryable=False, action_kind="blocked")
                        log["still_blocked"].append(tr["item_id"])
                        continue
                    rr = self._process_create(item, view, state, batch_id, op="retry")
                    for k in ("status", "code", "message", "next_step", "retryable", "action_kind",
                              "result_object_id", "result_object_name", "result_version_no"):
                        tr[k] = rr.get(k)
                    if rr["status"] == "created":
                        tr["retried"] = True
                        log["created"].append(tr["item_id"])
                    elif rr["status"] == "reused":
                        tr["retried"] = True
                        log["reused"].append(tr["item_id"])
                    else:
                        log["still_blocked"].append(tr["item_id"])
                result.setdefault("retries", []).append(log)
                result["finished_at"] = _now()
                result["retry_note"] = None
                self._update_result_summary(result)
                with self._conn() as c:
                    c.execute("UPDATE ai_object_batch SET state=?, result_json=?, finished_at=? WHERE id=?",
                              (result["status"], json.dumps(result, ensure_ascii=False), result["finished_at"], batch_id))
                return result

    def get_batch(self, batch_id: str) -> dict:
        with self._conn() as c:
            row = c.execute("SELECT result_json FROM ai_object_batch WHERE id=?", (batch_id,)).fetchone()
        if not row:
            raise ApiError(404, "BATCH_NOT_FOUND", "批次不存在")
        return json.loads(row["result_json"])

    def recent(self) -> dict:
        with self._conn() as c:
            rows = c.execute("SELECT id, state_json, updated_at FROM ai_object_list ORDER BY updated_at DESC, rowid DESC LIMIT 10").fetchall()
        out = []
        for r in rows:
            try:
                st = json.loads(r["state_json"])
            except Exception:
                continue
            ctx = st.get("context") or {}
            out.append({"list_id": st["list_id"], "rev": st.get("rev"), "query": st.get("query"),
                        "context": {"kind": ctx.get("kind"), "id": ctx.get("id"), "label": ctx.get("label"),
                                    "client": ctx.get("client"), "system": ctx.get("system")},
                        "updated_at": r["updated_at"], "scope_text": (st.get("scope") or {}).get("text"),
                        "summary": st.get("summary") or self._summary(st.get("items") or []),
                        "last_batch_id": st.get("last_batch_id")})
        return {"lists": out}

    def trace_for_object(self, object_id: str):
        with self._conn() as c:
            row = c.execute("SELECT * FROM ai_object_trace WHERE object_id=? ORDER BY id DESC LIMIT 1", (object_id,)).fetchone()
        if not row:
            return None
        d = dict(row)
        return {
            "batch_id": d["batch_id"], "list_id": d["list_id"], "list_rev": d["list_rev"],
            "item_id": d["item_id"], "query": d["query"], "catalog_id": d["catalog_id"],
            "catalog_name": d["catalog_name"], "client": d["client"], "tech_name": d["tech_name"],
            "cn_name": d["cn_name"], "resource_type": d["resource_type"], "source_id": d["source_id"],
            "table_id": d["table_id"], "source_version": d["source_version"], "reason": d["reason"],
            "recommendation_basis": d["basis"], "definition_digest": d["definition_digest"],
            "source_digest": d["source_digest"], "rules_version": d["rules_version"],
            "engine": d["engine"], "model": d["model"], "created_at": d["created_at"], "note": AI_NOTE,
        }
