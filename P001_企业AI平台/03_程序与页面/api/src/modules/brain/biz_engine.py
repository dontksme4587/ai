# -*- coding: utf-8 -*-
"""
阶段三（业务对象域）业务逻辑与确定性校验（契约 v3.0 §2/§3/§4）。

边界（共识 v1.1/v1.4/v1.5）：
- 业务对象只关联已发布数据对象，不直读源表、不处理具体实例；
- 不做跨源实体归并/候选匹配/编码对照；同一业务属性可映射多个数据对象属性，
  各映射独立保留来源、适用范围与版本，不设来源优先级、不按排列顺序取值、不自动去重覆盖；
- 属性可先定义后映射；未映射为提醒；发布要求至少 1 个身份标识（key）；
- 已发布版本快照不可变，上游数据对象新版本不覆盖业务对象已保存的映射与版本。

仅标准库；只读复用 ObjectsEngine 的公开/内部能力做 catalog/preview 计算，不改 objects_engine。
"""
import re
import secrets
from datetime import datetime

from engine import ApiError

AI_NOTE = "本地规则 · 未接模型"
AI_ENGINE = "rules_only"

# v3.1 §1.2 维度词典（本批只有一维）
SCOPE_DIM_DICT = {"工厂": "工厂范围"}
SCOPE_LABELS = ("工厂范围", "通用", "待确认")
SCOPE_PENDING_LABEL = "待确认"
_SCOPE_SPLIT = re.compile(r"[＋+、,，/／\s]+")

STATUS_LABEL = {"draft": "草稿", "published": "已发布", "disabled": "已停用"}
VERSION_LABEL = {"draft": "草稿", "published": "已发布", "retired": "已替代",
                 "discarded": "已丢弃"}
ORIGIN_LABEL = {"manual": "人工创建", "ai": "AI 创建"}


def now_str() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def new_id(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(4)}"


from functools import wraps
from threading import Lock


def serialized_write(fn):
    @wraps(fn)
    def write(self,*args,**kwargs):
        with self._write_lock:
            return fn(self,*args,**kwargs)
    return write


class BizEngine:
    def __init__(self, store, obj_engine, build: str):
        self._write_lock = Lock()
        self.store = store
        self.obj = obj_engine
        self.build = build

    # ============================================================ 内部：数据对象读取
    def _do(self, did: str):
        return self.store.get_object(did)

    def _do_pub_version(self, do_obj: dict):
        if not do_obj or not do_obj.get("published_version_id"):
            return None
        return self.store.get_object_version(do_obj["published_version_id"])

    @staticmethod
    def _do_status(do_obj: dict) -> str:
        if not do_obj:
            return "unknown"
        if do_obj.get("disabled_at"):
            return "disabled"
        if do_obj.get("draft_version_id"):
            return "draft"
        return "published"

    def _working_version(self, b: dict):
        if b.get("draft_version_id"):
            return self.store.get_biz_object_version(b["draft_version_id"])
        if b.get("published_version_id"):
            return self.store.get_biz_object_version(b["published_version_id"])
        versions = self.store.list_biz_object_versions(b["id"])
        for v in reversed(versions):
            if v["state"] in ("published", "retired"):
                return v
        return versions[-1] if versions else None

    @staticmethod
    def _status_of(b: dict) -> str:
        if b.get("draft_version_id"):
            return "draft"
        if b.get("disabled_at"):
            return "disabled"
        return "published"

    # ============================================================ v3.1 适用范围识别
    @staticmethod
    def _split_tokens(grain: str) -> list:
        return [t for t in _SCOPE_SPLIT.split(str(grain or "").strip()) if t]

    @staticmethod
    def _attr_names(defn: dict) -> list:
        return [x.get("name") for x in (defn or {}).get("attributes", [])]

    def _parent_def(self, do_obj: dict, deriv: dict):
        pid = deriv.get("parent_version_id") or (do_obj.get("parent_version_id") if do_obj else None)
        if not pid:
            return None, []
        pv = self.store.get_object_version(pid)
        if not pv:
            return None, []
        parent_def = pv["definition"] or {}
        return parent_def, self._split_tokens(parent_def.get("grain", ""))

    def _auto_scope_ref(self, do_obj: dict, pub_def: dict, attr_name: str) -> dict:
        """按 v3.1 §1.2 自动识别单条映射的适用范围引用（source 一律 auto）。"""
        grain = str(pub_def.get("grain") or "").strip()
        tokens = self._split_tokens(grain)
        deriv = pub_def.get("derivation") or {}
        mode = deriv.get("mode") or (do_obj.get("origin") if do_obj else None)
        parent_def, parent_tokens = self._parent_def(do_obj, deriv)
        object_name = do_obj["name"] if do_obj else (pub_def.get("name") or "")
        object_id = do_obj["id"] if do_obj else None
        version_no = None
        if do_obj:
            pv = self._do_pub_version(do_obj)
            version_no = pv["version_no"] if pv else None

        def _ref(dimension, label, scope_attr, basis, status, reason, basis_grain):
            return {"dimension": dimension, "label": label, "object_id": object_id,
                    "object_version_no": version_no, "object_name": object_name,
                    "attr_name": attr_name, "scope_attr": scope_attr, "grain": basis_grain,
                    "basis": basis, "status": status, "source": "auto", "reason": reason}

        # 3) 粒度当前命中维度
        hit = next((d for d in SCOPE_DIM_DICT if d in tokens), None)
        if hit:
            if hit in self._attr_names(pub_def):
                new_dim = mode == "inherit" and hit not in parent_tokens
                basis = "derived_grain" if new_dim else "inherited_grain"
                reason = (f"来源对象为继承派生，粒度为 {grain}，含范围属性 {hit}"
                          if basis == "derived_grain"
                          else f"来源对象继承父粒度 {grain}，范围属性 {hit}")
                return _ref(hit, SCOPE_DIM_DICT[hit], hit, basis, "confirmed", reason, grain)
            return _ref(hit, SCOPE_PENDING_LABEL, None, "insufficient", "pending",
                        f"粒度含 {hit} 但未找到同名属性", grain)

        # 4) 当前粒度无维度
        parent_has_dim = any(d in parent_tokens for d in SCOPE_DIM_DICT)
        if tokens and (mode != "inherit" or not parent_has_dim):
            return _ref(None, "通用", None, "root_grain", "confirmed",
                        f"根对象粒度为 {grain}，无附加范围维度", grain)
        if mode == "inherit" and parent_has_dim:
            pd = next(d for d in SCOPE_DIM_DICT if d in parent_tokens)
            if pd in self._attr_names(parent_def or {}):
                return _ref(pd, SCOPE_DIM_DICT[pd], pd, "inherited_grain", "confirmed",
                            f"继承父粒度维度 {pd}（粒度 {grain}）", grain)
            return _ref(pd, SCOPE_PENDING_LABEL, None, "inherited_grain", "pending",
                        f"父粒度含 {pd} 但父定义中未找到同名属性", grain)

        return _ref(None, SCOPE_PENDING_LABEL, None, "insufficient", "pending",
                    "粒度信息不足，无法判断适用范围", grain)

    def _normalize_mapping(self, do_obj: dict, pv, mid: str, attr_name: str, mp: dict) -> dict:
        pub_def = pv["definition"] if pv else {}
        version_no = pv["version_no"] if pv else None
        source_ref = {"object_id": mid, "object_version_no": version_no, "attr_name": attr_name}
        manual_label = None
        if mp.get("scope_manual"):
            ml = (mp.get("scope_ref") or {}).get("label")
            if ml in SCOPE_LABELS:
                manual_label = ml
        if manual_label:
            dimension = "工厂" if manual_label == "工厂范围" else None
            scope_attr = ("工厂" if manual_label == "工厂范围"
                          and "工厂" in self._attr_names(pub_def) else None)
            scope_ref = {
                "dimension": dimension, "label": manual_label, "object_id": mid,
                "object_version_no": version_no,
                "object_name": do_obj["name"] if do_obj else mid, "attr_name": attr_name,
                "scope_attr": scope_attr, "grain": pub_def.get("grain"),
                "basis": "manual", "status": "pending" if manual_label == SCOPE_PENDING_LABEL else "confirmed",
                "source": "manual", "reason": "人工指定适用范围"}
            scope_manual = True
        else:
            scope_ref = self._auto_scope_ref(do_obj, pub_def, attr_name)
            scope_manual = False
        return {"object_id": mid, "object_version_no": version_no, "attr_name": attr_name,
                "source_ref": source_ref, "scope_manual": scope_manual, "scope_ref": scope_ref}

    @staticmethod
    def _aggregate_scope(labels: list) -> str:
        if not labels:
            return SCOPE_PENDING_LABEL
        uniq = set(labels)
        return labels[0] if len(uniq) == 1 else "按来源"

    def _normalize_attrs(self, definition: dict, existing_attrs: list = None) -> list:
        objects_in = definition.get("objects") or []
        do_by_id = {}
        for ref in objects_in:
            did = ref.get("object_id")
            if not did:
                continue
            do_obj = self._do(did)
            do_by_id[did] = (do_obj, self._do_pub_version(do_obj))
        existing_aids = {a["name"]: a.get("aid") for a in (existing_attrs or [])}
        out = []
        for a in definition.get("attrs") or []:
            an = str(a.get("name") or "").strip()
            cat = a.get("cat") or "基本属性"
            key = bool(a.get("key"))
            show = bool(a.get("show", True))
            manual_in = bool(a.get("scope_manual"))
            mappings, seen = [], set()
            for mp in (a.get("mappings") or []):
                mid = mp.get("object_id")
                if not mid or mid in seen or mid not in do_by_id:
                    continue
                do_obj, pv = do_by_id[mid]
                attr_name = str(mp.get("attr_name") or "").strip()
                if pv:
                    pv_attr_names = self._attr_names(pv["definition"])
                    if attr_name not in pv_attr_names:
                        continue
                mappings.append(self._normalize_mapping(do_obj, pv, mid, attr_name, mp))
                seen.add(mid)
            if manual_in and str(a.get("scope") or "").strip():
                attr_scope = str(a.get("scope")).strip()[:20]
                attr_mode, attr_manual = "manual", True
            else:
                attr_scope = self._aggregate_scope([m["scope_ref"]["label"] for m in mappings])
                attr_mode, attr_manual = "auto", False
            aid = a.get("aid") or existing_aids.get(an) or new_id("a")
            out.append({"aid": aid, "name": an, "cat": cat, "scope": attr_scope,
                        "scope_manual": attr_manual, "scope_mode": attr_mode,
                        "key": key, "show": show, "mappings": mappings})
        return out


    # ============================================================ meta
    def meta(self) -> dict:
        return {
            "phase": "阶段三", "api_version": "api-v3",
            "service": "brain-bizobject-phase3", "build": self.build,
            "data_scope": "local_import",
            "ai": {"engine": AI_ENGINE, "model": None, "note": AI_NOTE},
            "available": [
                "定义业务对象并关联已发布数据对象",
                "多来源属性映射（各映射独立保留来源与版本，不设来源优先级）",
                "属性分组（cat）、适用范围（scope）、身份标识（key）、默认展示（show）",
                "草稿 / 已发布 / 已停用生命周期与版本历史",
                "人工发布与停用", "规则建议（仅规则，未接模型）",
                "适用范围引用（source_ref / scope_ref）：按上游数据对象粒度自动识别工厂/通用范围，可按来源人工调整，证据不足标待确认"],
            "scope_dimensions": ["工厂", "通用", "待确认"],
            "not_implemented": [
                "AI 大模型建议", "AI 反向创建", "实体归并/数据治理",
                "业务模型关系与下游引用影响", "统计聚合", "删除对象/分组",
                "快照物化取数"]}

    # ============================================================ catalog
    def _catalog_scope(self, do_obj: dict, pv, attr_name: str) -> dict:
        base = {"object_id": do_obj["id"] if do_obj else None,
                "object_version_no": pv["version_no"] if pv else None,
                "object_name": do_obj["name"] if do_obj else None, "attr_name": attr_name}
        if not pv:
            base.update({"label": "待确认", "dimension": None, "scope_attr": None,
                         "grain": None, "basis": "insufficient", "status": "pending"})
            return base
        ref = self._auto_scope_ref(do_obj, pv["definition"], attr_name)
        base.update({k: ref[k] for k in ("label", "dimension", "scope_attr", "grain",
                                         "basis", "status")})
        return base

    def catalog(self) -> dict:
        out = []
        for do_obj in self.store.list_objects():
            pv = self._do_pub_version(do_obj)
            usable = bool(pv) and not do_obj.get("disabled_at")
            do_def = pv["definition"] if pv else {}
            do_attrs = do_def.get("attributes", [])
            # 样例值：复用 ObjectsEngine 的预览计算，按属性名对齐取值
            sample_map = {}
            if pv:
                try:
                    dv = self.obj.validate(do_def, for_publish=False)
                    dp = self.obj._preview(do_def, dv)
                    cols = dp.get("columns", [])
                    for i, col in enumerate(cols):
                        vals = []
                        for r in dp.get("rows", [])[:8]:
                            v = r[i] if i < len(r) else ""
                            if v and v != "—":
                                vals.append(v)
                        sample_map[col] = vals[:6]
                except ApiError:
                    sample_map = {}
            identity = {a['name'] for a in do_attrs if a.get('unique_key')}
            if pv and not identity and not do_def.get('manual_key') and do_def.get('main_table_id'):
                from sampling import Sampler
                suggested = Sampler(self.obj).metadata_keys(do_def)
                direct = {(m.get('table_id'),m.get('pos')):a['name'] for a in do_attrs
                          for m in [a.get('mapping') or {}] if m.get('type')=='direct'}
                if suggested and all(k in direct for k in suggested):
                    identity = {direct[k] for k in suggested}
            attributes = [{"name": a["name"], "unique_key": a["name"] in identity,
                           "sample_values": sample_map.get(a["name"], []),
                           "scope": self._catalog_scope(do_obj, pv, a["name"])}
                          for a in do_attrs]
            out.append({
                "id": do_obj["id"], "name": do_obj["name"],
                "status": self._do_status(do_obj),
                "status_label": STATUS_LABEL.get(self._do_status(do_obj), ""),
                "usable": usable,
                "version_no": pv["version_no"] if pv else None,
                "attr_count": len(do_attrs),
                "attributes": attributes})
        return {"objects": out,
                "note": "可关联的数据对象目录：仅已发布且未停用的数据对象可勾选；未发布/已停用置灰不可选。"
                        "样例来自数据对象发布版本的快照计算结果。"}

    # ============================================================ 分组
    def list_groups(self) -> dict:
        groups = self.store.list_biz_groups()
        objs = self.store.list_biz_objects()
        # v3.1 §2：分组计数统计全部状态对象（含已停用）
        by_group = {}
        for o in objs:
            by_group.setdefault(o["group_id"], 0)
            by_group[o["group_id"]] += 1
        out = [{"id": g["id"], "name": g["name"], "created_at": g["created_at"],
                "object_count": by_group.get(g["id"], 0)} for g in groups]
        return {"groups": out, "total": len(out)}

    def create_group(self, body: dict) -> dict:
        name = str(body.get("name") or "").strip()
        if not name or len(name) > 18:
            raise ApiError(400, "BAD_REQUEST", "分组名称须为 1–18 字")
        if self.store.get_biz_group_by_name(name):
            raise ApiError(409, "BIZ_GROUP_EXISTS", f"分组「{name}」已存在")
        gid = new_id("bg")
        now = now_str()
        self.store.insert_biz_group({"id": gid, "name": name, "created_at": now})
        return {"group": {"id": gid, "name": name, "created_at": now, "object_count": 0}}

    # ============================================================ 校验（§3）
    def _raw_objects(self, definition: dict) -> list:
        return definition.get("objects") or []

    def _raw_attrs(self, definition: dict) -> list:
        return definition.get("attrs") or []

    def validate(self, definition: dict, *, for_publish: bool = False) -> dict:
        fb, blocks, warns, passes = [], [], [], []

        def add_pass(msg):
            passes.append(msg)
            fb.append({"level": "pass", "code": "BASIC_OK", "title": "通过",
                       "message": msg, "details": {}})

        def add_warn(code, msg, details=None):
            warns.append((code, msg))
            fb.append({"level": "warn", "code": code, "title": "提醒",
                       "message": msg, "details": details or {}})

        def add_block(code, msg, details=None):
            blocks.append((code, msg))
            fb.append({"level": "block", "code": code, "title": "阻断",
                       "message": msg, "details": details or {}})

        name = str(definition.get("name") or "").strip()
        objects_in = self._raw_objects(definition)
        attrs_in = self._raw_attrs(definition)

        # 1) 基本信息
        if not name or len(name) > 45:
            add_block("NAME_REQUIRED", "对象名称必填，至多 45 字。",
                      {"name": name, "length": len(name)})
        else:
            add_pass("对象名称符合要求。")

        # 2) 数据对象可用性
        do_refs = {}  # object_id -> (do_obj, pub_version)
        object_ids = [r.get("object_id") for r in objects_in if r.get("object_id")]
        for ref in objects_in:
            did = ref.get("object_id")
            if not did:
                continue
            do_obj = self._do(did)
            if not do_obj:
                add_block("OBJECT_NOT_FOUND", f"数据对象「{did}」不存在。",
                          {"object_id": did})
                continue
            if do_obj.get("disabled_at"):
                add_block("OBJECT_DISABLED", f"数据对象「{do_obj['name']}」已停用，不可关联。",
                          {"object_id": did, "name": do_obj["name"]})
                continue
            if not do_obj.get("published_version_id"):
                add_block("OBJECT_NOT_PUBLISHED",
                          f"数据对象「{do_obj['name']}」尚无已发布版本，仅已发布数据对象可被关联。",
                          {"object_id": did, "name": do_obj["name"]})
                continue
            do_refs[did] = (do_obj, self._do_pub_version(do_obj))

        # 3) 属性名唯一
        seen_names, dup_names = set(), set()
        for a in attrs_in:
            an = str(a.get("name") or "").strip()
            if not an:
                continue
            if an in seen_names:
                dup_names.add(an)
            seen_names.add(an)
        for an in dup_names:
            add_block("DUPLICATE_ATTR_NAME", f"属性名「{an}」在对象内重复。",
                      {"attribute": an})

        # 4) 映射目标合法性
        valid_do_attrs = {}
        for did, (_, pv) in do_refs.items():
            valid_do_attrs[did] = [x["name"] for x in pv["definition"].get("attributes", [])] \
                if pv else []
        for a in attrs_in:
            an = str(a.get("name") or "").strip()
            for mp in (a.get("mappings") or []):
                mid = mp.get("object_id")
                attr_name = str(mp.get("attr_name") or "").strip()
                if mid not in object_ids:
                    add_block("MAPPING_TARGET_NOT_FOUND",
                              f"属性「{an}」映射的数据对象「{mid}」不在本对象关联列表中。",
                              {"attribute": an, "object_id": mid, "attr_name": attr_name})
                    continue
                if mid in do_refs and attr_name not in valid_do_attrs[mid]:
                    add_block("MAPPING_TARGET_NOT_FOUND",
                              f"属性「{an}」映射的来源属性「{attr_name}」不在数据对象"
                              f"「{do_refs[mid][0]['name']}」已发布版本属性中。",
                              {"attribute": an, "object_id": mid, "attr_name": attr_name})

        # 5) 提醒码
        if not objects_in:
            add_warn("NO_OBJECTS", "尚未关联任何数据对象，可后续补充。")

        unmapped = [str(a.get("name") or "").strip() for a in attrs_in
                    if not (a.get("mappings") or [])]
        if unmapped:
            add_warn("UNMAPPED_ATTRS",
                     f"有 {len(unmapped)} 个属性未映射：{', '.join(unmapped)}。"
                     "可先定义后映射；发布后仅用于定义，不产生实例值。",
                     {"unmapped": unmapped})

        has_key = any(bool(a.get("key")) for a in attrs_in)
        if not has_key:
            if for_publish:
                add_block("KEY_ATTR_REQUIRED",
                          "发布前须至少指定 1 个身份标识（key）属性。")
            else:
                add_warn("KEY_ATTR_MISSING", "尚未指定身份标识（key）属性。")

        # v3.1 适用范围识别（与保存/目录共用同一规范化）
        norm_attrs = self._normalize_attrs(definition)
        attr_scopes, pending_items = [], []
        for na in norm_attrs:
            sources = []
            for m in na["mappings"]:
                sr = m["scope_ref"]
                sources.append({
                    "object_id": sr["object_id"], "object_name": sr["object_name"],
                    "object_version_no": sr["object_version_no"], "attr_name": sr["attr_name"],
                    "label": sr["label"], "dimension": sr["dimension"],
                    "scope_attr": sr["scope_attr"], "grain": sr["grain"],
                    "basis": sr["basis"], "status": sr["status"], "source": sr["source"]})
                if sr["status"] == "pending":
                    pending_items.append({"attribute": na["name"], "object_id": sr["object_id"],
                                          "object_name": sr["object_name"], "reason": sr["reason"]})
            attr_scopes.append({"name": na["name"], "scope": na["scope"],
                                "scope_mode": na["scope_mode"], "sources": sources})
        if pending_items:
            names = "、".join(f"{p['attribute']}（{p['object_name']}）" for p in pending_items)
            add_warn("SCOPE_PENDING",
                     f"有 {len(pending_items)} 条来源映射的适用范围证据不足，标为「待确认」：{names}。"
                     "可人工指定适用范围，不阻断保存/发布。", {"pending": pending_items})
        mapped_total = sum(len(a["mappings"]) for a in norm_attrs)
        if mapped_total > 0 and not pending_items:
            fb.append({"level": "pass", "code": "SCOPE_OK", "title": "通过",
                       "message": "适用范围识别：按上游数据对象粒度与属性映射自动识别（可人工调整），"
                                  "各来源独立保留范围引用。", "details": {}})

        # 6) 通过项
        if not any(c == "OBJECT_NOT_FOUND" for _, c in blocks) \
                and not any(c == "OBJECT_NOT_PUBLISHED" for _, c in blocks) \
                and not any(c == "OBJECT_DISABLED" for _, c in blocks):
            fb.append({"level": "pass", "code": "OBJECTS_OK", "title": "通过",
                       "message": "关联数据对象状态可用。", "details": {}})
        if not dup_names:
            fb.append({"level": "pass", "code": "ATTRS_OK", "title": "通过",
                       "message": "属性名称无重复。", "details": {}})
        if not any(c == "MAPPING_TARGET_NOT_FOUND" for _, c in blocks):
            fb.append({"level": "pass", "code": "MAPPING_OK", "title": "通过",
                       "message": "属性映射目标均有效。", "details": {}})
        fb.append({"level": "pass", "code": "GOVERNANCE_OK", "title": "通过",
                   "message": "不做跨源实体归并；各映射独立保留来源与版本，"
                              "不设来源优先级、不按排列顺序取值。", "details": {}})

        # computed
        attr_count = len(attrs_in)
        mapping_count = sum(len(a.get("mappings") or []) for a in attrs_in)
        mapped_attr_count = sum(1 for a in attrs_in if a.get("mappings"))
        unmapped_attrs = [str(a.get("name") or "").strip() for a in attrs_in
                           if not a.get("mappings")]
        key_attrs = [str(a.get("name") or "").strip() for a in attrs_in if a.get("key")]
        objects_computed = []
        for ref in objects_in:
            did = ref.get("object_id")
            do_obj = self._do(did)
            pv = self._do_pub_version(do_obj) if do_obj else None
            dname = do_obj["name"] if do_obj else ref.get("name", "")
            dversion = pv["version_no"] if pv else ref.get("version_no")
            attr_names = [x["name"] for x in pv["definition"].get("attributes", [])] if pv else []
            mapped = [m for a in attrs_in for m in (a.get("mappings") or [])
                      if m.get("object_id") == did]
            objects_computed.append({
                "object_id": did, "name": dname, "version_no": dversion,
                "status": self._do_status(do_obj),
                "mapped_count": len(mapped), "attr_count": len(attr_names)})

        def worst_level(items):
            codes = [c for _, c in items]
            if any(c in ("NAME_REQUIRED", "DUPLICATE_ATTR_NAME", "OBJECT_NOT_FOUND",
                         "OBJECT_NOT_PUBLISHED", "OBJECT_DISABLED",
                         "MAPPING_TARGET_NOT_FOUND", "KEY_ATTR_REQUIRED") for c in codes):
                return "block"
            if items:
                return "warn"
            return "pass"

        checks = [
            {"key": "basic", "title": "对象基本信息", "status": worst_level(blocks[:1]),
             "summary": "名称必填且至多 45 字。"},
            {"key": "objects", "title": "数据对象可用性", "status": worst_level(
                [(c, x) for x, c in blocks if x in ("OBJECT_NOT_FOUND", "OBJECT_NOT_PUBLISHED", "OBJECT_DISABLED")]),
             "summary": "关联数据对象须已发布且未停用。"},
            {"key": "attrs", "title": "属性与身份标识", "status": worst_level(
                [(c, x) for x, c in blocks if x in ("DUPLICATE_ATTR_NAME", "KEY_ATTR_REQUIRED")] +
                [(c, x) for x, c in warns if x == "KEY_ATTR_MISSING"]),
             "summary": "属性名唯一；发布至少 1 个身份标识。"},
            {"key": "mapping", "title": "属性映射完整性", "status": worst_level(
                [(c, x) for x, c in blocks if x == "MAPPING_TARGET_NOT_FOUND"] +
                [(c, x) for x, c in warns if x in ("UNMAPPED_ATTRS",)]),
             "summary": "映射目标有效；未映射属性可先定义。"},
            {"key": "scope", "title": "适用范围识别",
             "status": "warn" if pending_items else "pass",
             "summary": "按上游数据对象粒度与属性映射识别；可人工调整；证据不足标待确认"},
            {"key": "governance", "title": "跨来源说明", "status": "pass",
             "summary": "不做跨源实体归并，各映射独立保留。"}]

        return {
            "ok": len(blocks) == 0, "has_warn": len(warns) > 0,
            "block_count": len(blocks), "warn_count": len(warns),
            "for_publish": for_publish, "checked_at": now_str(),
            "feedback": fb, "checks": checks,
            "computed": {
                "attr_count": attr_count, "mapped_attr_count": mapped_attr_count,
                "unmapped_attrs": unmapped_attrs, "key_attrs": key_attrs,
                "object_count": len(objects_in), "mapping_count": mapping_count,
                "attr_scopes": attr_scopes,
                "objects": objects_computed}}

    # ============================================================ 规范化（保存落库）
    def _normalize(self, definition: dict, existing_attrs: list = None) -> dict:
        name = str(definition.get("name") or "").strip()
        group_id = definition.get("group_id")
        origin = definition.get("origin") or "manual"
        description = str(definition.get("description") or "")
        objects_in = definition.get("objects") or []

        # 对象引用去重；name/version_no 以服务端已发布版本为准
        do_by_id, objects, seen = {}, [], set()
        for ref in objects_in:
            did = ref.get("object_id")
            if not did or did in seen:
                continue
            seen.add(did)
            do_obj = self._do(did)
            pv = self._do_pub_version(do_obj) if do_obj else None
            do_by_id[did] = (do_obj, pv)
            objects.append({"object_id": did,
                            "name": do_obj["name"] if do_obj else ref.get("name", ""),
                            "version_no": pv["version_no"] if pv else ref.get("version_no")})

        # 属性与映射：复用统一规范化（含 source_ref / scope_ref / 人工保留 / 自动重算）
        attrs = self._normalize_attrs(definition, existing_attrs=existing_attrs)

        return {"name": name, "group_id": group_id, "origin": origin,
                "description": description, "objects": objects, "attrs": attrs}

    # ============================================================ 列表 / 摘要
    def _summary(self, b: dict) -> dict:
        versions = self.store.list_biz_object_versions(b["id"])
        wv = self._working_version(b)
        definition = wv["definition"] if wv else {}
        status = self._status_of(b)
        group = self.store.get_biz_group(b["group_id"]) if b.get("group_id") else None

        objects_out, source_systems = [], []
        for ref in definition.get("objects", []):
            do_obj = self._do(ref["object_id"])
            dstatus = self._do_status(do_obj)
            objects_out.append({"object_id": ref["object_id"], "name": ref["name"],
                                "version_no": ref.get("version_no"), "status": dstatus})
            if do_obj:
                src = self.store.get_source(do_obj["source_id"])
                if src and src["name"] not in source_systems:
                    source_systems.append(src["name"])

        attrs = definition.get("attrs", [])
        attr_names = [a["name"] for a in attrs]
        mapped_attrs = [a for a in attrs if a["mappings"]]
        mapping_count = sum(len(a["mappings"]) for a in attrs)
        mapped_attr_count = len(mapped_attrs)
        if not attrs:
            mapping_status = "none"
        elif mapped_attr_count == len(attrs):
            mapping_status = "complete"
        else:
            mapping_status = "partial"
        mapping_status_label = {"complete": "已完整映射", "partial": "部分映射",
                                 "none": "未映射"}[mapping_status]
        key_attr_names = [a["name"] for a in attrs if a["key"]]
        pub_no = None
        if b.get("published_version_id") and not b.get("disabled_at"):
            pv = self.store.get_biz_object_version(b["published_version_id"])
            pub_no = pv["version_no"] if pv else None
        draft_no = None
        if b.get("draft_version_id"):
            dv = self.store.get_biz_object_version(b["draft_version_id"])
            draft_no = dv["version_no"] if dv else None
        latest = max((v["version_no"] for v in versions), default=0)

        return {
            "id": b["id"], "name": b["name"], "group_id": b["group_id"],
            "group_name": group["name"] if group else "未分组",
            "origin": b["origin"], "origin_label": ORIGIN_LABEL.get(b["origin"], b["origin"]),
            "status": status, "status_label": STATUS_LABEL.get(status, status),
            "based_on_published": bool(draft_no and pub_no),
            "published_version_no": pub_no, "draft_version_no": draft_no,
            "latest_version_no": latest,
            "description": definition.get("description", ""), "rule_text": "",
            "object_ids": [o["object_id"] for o in objects_out],
            "object_names": [o["name"] for o in objects_out],
            "objects": objects_out,
            "source_systems": source_systems,
            "attr_count": len(attrs), "attribute_names": attr_names,
            "field_text": " ".join(attr_names),
            "mapped_attr_count": mapped_attr_count, "mapping_count": mapping_count,
            "mapping_status": mapping_status, "mapping_status_label": mapping_status_label,
            "key_attr_names": key_attr_names,
            "validation_ok": bool((wv or {}).get("validation", {}).get("ok", True)),
            "warn_count": (wv or {}).get("validation", {}).get("warn_count", 0),
            "block_count": (wv or {}).get("validation", {}).get("block_count", 0),
            "created_at": b["created_at"], "updated_at": b["updated_at"],
            "published_at": wv["published_at"] if wv else None,
            "disabled_at": b.get("disabled_at")}

    def list_objects(self) -> dict:
        out = [self._summary(b) for b in self.store.list_biz_objects()]
        totals = {"objects": len(out),
                  "draft": sum(1 for x in out if x["status"] == "draft"),
                  "published": sum(1 for x in out if x["status"] == "published"),
                  "disabled": sum(1 for x in out if x["status"] == "disabled")}
        return {"objects": out, "totals": totals}

    # ============================================================ preview（分来源）
    def _preview(self, definition: dict) -> dict:
        sources = []
        for ref in definition.get("objects", []):
            did = ref["object_id"]
            do_obj = self._do(did)
            pv = self._do_pub_version(do_obj) if do_obj else None
            dstatus = self._do_status(do_obj)
            rows = []
            if pv:
                do_def = pv["definition"]
                try:
                    dv = self.obj.validate(do_def, for_publish=False)
                    dp = self.obj._preview(do_def, dv)
                except ApiError:
                    dp = {"columns": [], "rows": []}
                col_idx = {c: i for i, c in enumerate(dp.get("columns", []))}
                for a in definition.get("attrs", []):
                    if not a.get("show", True):
                        continue
                    mp = next((m for m in a["mappings"] if m["object_id"] == did), None)
                    if not mp or mp["attr_name"] not in col_idx:
                        continue
                    i = col_idx[mp["attr_name"]]
                    values = []
                    for r in dp.get("rows", [])[:8]:
                        v = r[i] if i < len(r) else ""
                        if v and v != "—":
                            values.append(v)
                    rows.append({"attr_name": a["name"], "source_attr": mp["attr_name"],
                                  "values": values[:8]})
            sources.append({"object_id": did, "name": ref["name"],
                            "version_no": ref.get("version_no"), "status": dstatus, "rows": rows})
        return {"sources": sources,
                "note": "分来源展示映射样例，不执行实体归并；仅显示可见（show=true）且已映射的属性；"
                        "样例来自数据对象发布版本的快照计算结果，每列至多 8 个非空值。"}

    # ============================================================ 详情 / 版本
    def _versions_out(self, bid: str) -> list:
        out = []
        for v in self.store.list_biz_object_versions(bid):
            defn = v["definition"] or {}
            attrs = defn.get("attrs", [])
            mapped = sum(1 for a in attrs if a["mappings"])
            out.append({
                "version_no": v["version_no"], "state": v["state"],
                "state_label": VERSION_LABEL.get(v["state"], v["state"]),
                "created_at": v["created_at"], "updated_at": v["updated_at"],
                "published_at": v["published_at"],
                "attr_count": len(attrs), "mapped_attr_count": mapped,
                "summary": f"{len(attrs)} 个属性，已映射 {mapped} 个"})
        return out

    def get_object_detail(self, bid: str) -> dict:
        b = self.store.get_biz_object(bid)
        if not b:
            raise ApiError(404, "NOT_FOUND_OBJECT", "业务对象不存在")
        summary = self._summary(b)
        wv = self._working_version(b)
        definition = wv["definition"] if wv else {}
        live_validation = self.validate(definition, for_publish=False)
        previous_check=((wv or {}).get('validation') or {}).get('sample_check')
        if previous_check:
            live_validation['sample_check']=previous_check
        preview = self._preview(definition)
        versions = self._versions_out(bid)

        lineage_objects = [{"object_id": o["object_id"], "name": o["name"],
                            "version_no": o["version_no"], "status": o["status"]}
                           for o in summary["objects"]]
        return {
            "object": summary, "definition": definition,
            "working_version": {"version_no": wv["version_no"] if wv else None,
                                "state": wv["state"] if wv else None,
                                "state_label": VERSION_LABEL.get(wv["state"], "") if wv else None,
                                "created_at": wv["created_at"] if wv else None,
                                "updated_at": wv["updated_at"] if wv else None,
                                "published_at": wv["published_at"] if wv else None},
            "validation": live_validation, "preview": preview, "versions": versions,
            "lineage": {"objects": lineage_objects,
                        "downstream": {"connected": False,
                                       "message": "未接业务模型/引用服务：下游引用影响暂无法判断"}},
            "ai_assist": {"used": b["origin"] == "ai", "engine": AI_ENGINE,
                          "model": None, "note": AI_NOTE}}

    def version_replay(self, bid: str, version_no: int) -> dict:
        b = self.store.get_biz_object(bid)
        if not b:
            raise ApiError(404, "NOT_FOUND_OBJECT", "业务对象不存在")
        v = next((x for x in self.store.list_biz_object_versions(bid)
                  if x["version_no"] == version_no), None)
        if not v:
            raise ApiError(404, "NOT_FOUND_VERSION", "版本不存在")
        defn = v["definition"] or {}
        attrs = defn.get("attrs", [])
        mapped = sum(1 for a in attrs if a["mappings"])
        return {"version": {
                    "version_no": v["version_no"], "state": v["state"],
                    "state_label": VERSION_LABEL.get(v["state"], v["state"]),
                    "created_at": v["created_at"], "updated_at": v["updated_at"],
                    "published_at": v["published_at"], "attr_count": len(attrs),
                    "mapped_attr_count": mapped,
                    "summary": f"{len(attrs)} 个属性，已映射 {mapped} 个"},
                "definition": defn, "validation": v.get("validation") or {}}

    # ============================================================ 新建 / 保存 / 发布 / 停用
    @staticmethod
    def _extract_definition(body: dict) -> dict:
        if not isinstance(body, dict):
            raise ApiError(400, "BAD_REQUEST", "请求体须为对象")
        if "definition" in body and isinstance(body["definition"], dict):
            return body["definition"]
        return body

    def _check_name(self, definition, bid=None):
        name = str(definition.get("name") or "").strip()
        if name and any(row["id"] != bid and row["name"].strip().casefold() == name.casefold()
                        for row in self.store.list_biz_objects()):
            raise ApiError(409, "BIZ_NAME_EXISTS", f"业务对象「{name}」已存在，请更换名称。")

    @serialized_write
    def create_object(self, body: dict) -> dict:
        definition = self._extract_definition(body)
        self._check_name(definition)
        if definition.get("group_id") and not self.store.get_biz_group(definition["group_id"]):
            raise ApiError(400, "BAD_REQUEST", "所选分组不存在")
        validation = self.validate(definition, for_publish=False)
        if not validation["ok"]:
            raise ApiError(422, "DEFINITION_BLOCKED", "定义未通过校验，请按反馈补齐",
                           {"validation": validation})
        norm = self._normalize(definition)
        import sampling
        sampling.check(self.obj,"business",norm,validation)
        origin = norm["origin"] if norm["origin"] in ("manual", "ai") else "manual"
        now = now_str()
        bid = new_id("bo")
        vid = new_id("bv")
        self.store.insert_biz_object({
            "id": bid, "name": norm["name"], "group_id": norm["group_id"],
            "origin": origin, "draft_version_id": vid, "published_version_id": None,
            "created_at": now, "updated_at": now, "disabled_at": None})
        self.store.insert_biz_object_version({
            "id": vid, "object_id": bid, "version_no": 1, "state": "draft",
            "definition": norm, "validation": validation,
            "created_at": now, "updated_at": now, "published_at": None})
        return self.get_object_detail(bid)

    @serialized_write
    def update_object(self, bid: str, body: dict) -> dict:
        b = self.store.get_biz_object(bid)
        if not b:
            raise ApiError(404, "NOT_FOUND_OBJECT", "业务对象不存在")
        if b.get("published_version_id") and not b.get("disabled_at") and not b.get("draft_version_id"):
            raise ApiError(409, "OBJECT_ACTIVE", "业务对象启用中，请先停用再编辑。")
        definition = self._extract_definition(body)
        self._check_name(definition, bid)
        validation = self.validate(definition, for_publish=False)
        if not validation["ok"]:
            raise ApiError(422, "DEFINITION_BLOCKED", "定义未通过校验，请按反馈补齐",
                           {"validation": validation})
        existing = self._working_version(b)
        existing_attrs = existing["definition"].get("attrs", []) if existing else []
        norm = self._normalize(definition, existing_attrs=existing_attrs)
        import sampling
        sampling.check(self.obj,"business",norm,validation)
        now = now_str()

        if b.get("draft_version_id"):
            dv = self.store.get_biz_object_version(b["draft_version_id"])
            self.store.update_biz_object_version(dv["id"], {
                "definition": norm, "validation": validation, "updated_at": now})
        else:
            versions = self.store.list_biz_object_versions(bid)
            latest = max((v["version_no"] for v in versions), default=0)
            vid = new_id("bv")
            self.store.insert_biz_object_version({
                "id": vid, "object_id": bid, "version_no": latest + 1, "state": "draft",
                "definition": norm, "validation": validation,
                "created_at": now, "updated_at": now, "published_at": None})
            self.store.update_biz_object(bid, {"draft_version_id": vid, "updated_at": now})
        self.store.update_biz_object(bid, {"name": norm["name"], "group_id": norm["group_id"],
                                           "updated_at": now})
        return self.get_object_detail(bid)

    @serialized_write
    def publish_object(self, bid: str) -> dict:
        b = self.store.get_biz_object(bid)
        if not b:
            raise ApiError(404, "NOT_FOUND_OBJECT", "业务对象不存在")
        if not b.get("draft_version_id"):
            raise ApiError(409, "NO_DRAFT", "当前没有可发布的草稿版本")
        dv = self.store.get_biz_object_version(b["draft_version_id"])
        self._check_name(dv["definition"], bid)
        validation = self.validate(dv["definition"], for_publish=True)
        if not validation["ok"]:
            raise ApiError(422, "PUBLISH_BLOCKED", "发布校验未通过，请按反馈补齐",
                           {"validation": validation})
        now = now_str()
        import sampling
        sampling.check(self.obj,"business",dv["definition"],validation)
        # 旧发布版本置 retired
        if b.get("published_version_id"):
            self.store.update_biz_object_version(b["published_version_id"],
                                                 {"state": "retired", "updated_at": now})
        self.store.update_biz_object_version(dv["id"], {
            "state": "published", "validation": validation,
            "updated_at": now, "published_at": now})
        self.store.update_biz_object(bid, {
            "published_version_id": dv["id"], "disabled_at": None, "draft_version_id": None, "updated_at": now})
        return self.get_object_detail(bid)

    @serialized_write
    def disable_object(self, bid: str) -> dict:
        b = self.store.get_biz_object(bid)
        if not b:
            raise ApiError(404, "NOT_FOUND_OBJECT", "业务对象不存在")
        if b.get("disabled_at"):
            raise ApiError(409, "OBJECT_DISABLED", "对象已处于停用状态")
        now = now_str()
        # 草稿版本置 discarded；已发布版本保留为历史
        if b.get("draft_version_id"):
            self.store.update_biz_object_version(b["draft_version_id"],
                                                 {"state": "discarded", "updated_at": now})
        self.store.update_biz_object(bid, {"disabled_at": now, "draft_version_id": None,
                                           "updated_at": now})
        return self.get_object_detail(bid)

    # ============================================================ 影响分析
    def impact(self, bid: str, action: str) -> dict:
        if action not in ("publish", "disable"):
            raise ApiError(400, "BAD_REQUEST", "action 仅支持 publish / disable")
        b = self.store.get_biz_object(bid)
        if not b:
            raise ApiError(404, "NOT_FOUND_OBJECT", "业务对象不存在")
        wv = self._working_version(b)
        pub_no = None
        if b.get("published_version_id") and not b.get("disabled_at"):
            pv = self.store.get_biz_object_version(b["published_version_id"])
            pub_no = pv["version_no"] if pv else None
        return {
            "object_id": bid, "object_name": b["name"], "action": action,
            "working_version_no": wv["version_no"] if wv else None,
            "previous_published_version_no": pub_no,
            "will_replace_version_no": wv["version_no"] if b.get("draft_version_id") else None,
            "children": [],
            "downstream": {"connected": False,
                           "message": "未接业务模型/引用服务：下游引用影响暂无法判断"}}

    # ============================================================ 规则助手（§4）
    def assistant_ask(self, body: dict) -> dict:
        scope = body.get("scope")
        query = str(body.get("query") or "").strip()
        if not query:
            raise ApiError(400, "BAD_REQUEST", "query 不能为空")
        context = body.get("context") or {}
        ai = {"engine": AI_ENGINE, "model": None, "note": AI_NOTE}
        if scope == "draft":
            return self._assistant_draft(query, context, ai)
        return self._assistant_home(query, ai)

    def _assistant_home(self, query: str, ai: dict) -> dict:
        if any(k in query for k in ("发布", "停用")):
            return {"reply": "发布/停用须人工在对象详情确认，AI 不执行该操作。",
                    "suggestions": [], **ai}
        if "反向创建" in query:
            return {"reply": "AI 反向创建由策略共建发起，本阶段未接入，暂不提供可执行建议。",
                    "suggestions": [{"kind": "none"}], **ai}
        if re.match(r"^(创建|新建|生成)\s*", query):
            name = re.sub(r"^(创建|新建|生成)\s*", "", query).strip() or "新业务对象"
            catalog = self.catalog()["objects"]
            hit = next((c for c in catalog if c["usable"] and name and name in c["name"]), None)
            if hit:
                prefill_attrs = [{"name": a["name"],
                                  "mappings": [{"object_id": hit["id"],
                                                "attr_name": a["name"]}]}
                                 for a in hit["attributes"]]
                prefill = {"name": name, "origin": "ai",
                           "object_ids": [hit["id"]], "attrs": prefill_attrs}
                return {"reply": f"规则建议（未接模型）：按已发布数据对象「{hit['name']}」准备草稿，"
                                 "仅填充空白项，请核对来源与属性后保存。",
                        "suggestions": [{"kind": "create_draft", "label": "查看草稿建议",
                                         "prefill": prefill}], **ai}
            return {"reply": "未在已发布数据对象中匹配到对应对象：请先发布数据对象，或人工新建。",
                    "suggestions": [{"kind": "open_create"}], **ai}
        # 查找兜底
        kw = re.sub(r"^(查找|搜索|查询|找|查)\s*", "", query).strip() or query
        matched = []
        for b in self.store.list_biz_objects():
            summ = self._summary(b)
            if kw in summ["name"] or any(kw in n for n in summ["attribute_names"]):
                matched.append((b, summ))
        suggestions = [{"kind": "open_object", "object_id": b["id"],
                       "label": f"{s['name']} · {s['status_label']}"} for b, s in matched[:5]]
        if not matched:
            return {"reply": "未找到匹配对象；可按对象名/属性名筛选，或新建对象。",
                    "suggestions": suggestions, **ai}
        return {"reply": f"找到 {len(matched)} 个相关对象。", "suggestions": suggestions, **ai}

    def _assistant_draft(self, query: str, context: dict, ai: dict) -> dict:
        definition = context.get("definition") or {}
        attrs = definition.get("attrs") or []

        def attr_mappings(a):
            return a.get("mappings") or []

        if "未映射" in query:
            unmapped = [a["name"] for a in attrs if not attr_mappings(a)]
            if not unmapped:
                return {"reply": "所有属性都已映射。", "suggestions": [], **ai}
            return {"reply": "未映射属性：" + "、".join(unmapped) + "。",
                    "suggestions": [], **ai}

        if "来源" in query:
            lines = []
            for ref in definition.get("objects", []):
                do_obj = self._do(ref["object_id"])
                oname = do_obj["name"] if do_obj else ref.get("name", ref["object_id"])
                cnt = sum(1 for a in attrs
                          if any(m["object_id"] == ref["object_id"] for m in attr_mappings(a)))
                lines.append(f"{oname}：{cnt} 个映射")
            return {"reply": "；".join(lines) if lines else "当前草稿尚未关联数据对象。",
                    "suggestions": [], **ai}

        # 命中具体属性名（最长匹配）
        hit_attr = None
        for a in attrs:
            an = a.get("name", "")
            if an and an in query and (hit_attr is None or len(an) > len(hit_attr.get("name", ""))):
                hit_attr = a
        if hit_attr:
            maps = attr_mappings(hit_attr)
            if not maps:
                return {"reply": f"「{hit_attr['name']}」未映射。", "suggestions": [], **ai}
            parts = []
            for m in maps:
                do_obj = self._do(m["object_id"])
                oname = do_obj["name"] if do_obj else m["object_id"]
                parts.append(f"{hit_attr['name']} · {oname} / {m['attr_name']}")
            return {"reply": "，".join(parts) + "。", "suggestions": [], **ai}

        n = len(attrs)
        m = sum(1 for a in attrs if attr_mappings(a))
        return {"reply": f"{definition.get('name', '当前对象')} 共 {n} 个属性，已映射 {m} 个。"
                         "可输入具体属性名称查看来源。", "suggestions": [], **ai}
