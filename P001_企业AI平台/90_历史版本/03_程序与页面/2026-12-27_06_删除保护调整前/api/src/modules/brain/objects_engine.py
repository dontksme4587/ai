# -*- coding: utf-8 -*-
"""
阶段二（数据对象管理）业务逻辑与确定性校验（契约 api-v2 §3/§4/§5）。

与 /api/v1 共用同一 Store / ingest.db；数据对象引用稳定 source_id / table_id /
pos+field / version_label。真实数据核验一律使用当前可用版本的行快照
rows/<table_id>/<version_label>.json 逐行计算，不凭总行数推断。

仅标准库；复用 reuse/ 阶段一模块，不新建第二套存储或解析。
"""
import json
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path

from engine import ApiError
from reuse import canonical

AI_NOTE = "规则交互 · 未接模型"
AI_ENGINE = "rules_only"

STATE_LABEL = {
    "draft": "草稿", "published": "已发布", "disabled": "已停用", "superseded": "已替代",
    "retired": "已停用", "discarded": "已丢弃",
}
ORIGIN_LABEL = {"manual": "人工创建", "ai": "AI 创建",
                "inherit": "继承派生", "copy": "复制派生"}
ORIGIN_KIND = {"manual": "manual", "ai": "ai", "inherit": "derived", "copy": "derived"}


def now_str() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def new_id(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(4)}"


class ObjectsEngine:
    def __init__(self, store, data_dir: str, build: str):
        self.store = store
        self.data_dir = Path(data_dir)
        self.build = build

    # ============================================================ 内部：v1 数据读取
    def _source(self, sid: str):
        return self.store.get_source(sid)

    def _table(self, tid: str):
        return self.store.get_table(tid)

    def _mapping(self, t: dict) -> list:
        return t["mapping"] or []

    def _key_positions(self, t: dict) -> list:
        return [m["pos"] for m in self._mapping(t) if m.get("role") == "关联键"]

    def _column_raw(self, t: dict, version: dict, pos: int) -> str:
        cols = version["columns"] if version else []
        if 0 <= pos < len(cols):
            return cols[pos]
        m = next((x for x in self._mapping(t) if x["pos"] == pos), None)
        return m.get("raw", "") if m else ""

    def _column_label(self, t: dict, version: dict, pos: int) -> str:
        m = next((x for x in self._mapping(t) if x["pos"] == pos), None)
        if m and (m.get("label") or m.get("raw")):
            return m.get("label") or m.get("raw")
        return self._column_raw(t, version, pos)

    def _usable_version(self, t: dict):
        if not t.get("current_version"):
            return None
        return self.store.get_version(t["id"], t["current_version"])

    def _table_ready(self, t: dict):
        reasons = []
        if not t["enabled"]:
            reasons.append("未启用：请先在数据接入完成字段映射并启用")
        v = self._usable_version(t)
        if not v:
            reasons.append("无可用版本")
        elif v["status"] != "usable":
            reasons.append("存在待确认结构版本：请先处理结构待确认")
        elif t.get("file_format") == "sap_metadata":
            if not t["mapping"] or t["mapping_status"] != "complete":
                reasons.append("请完成字段配置")
        elif v["valid_rows"] == 0:
            reasons.append("无有效行")
        return (not reasons), reasons, v

    def _load_snapshot(self, t: dict, version: dict) -> list:
        """行快照逐行展开为 [{pos: 规范化值}]；快照缺失返回空列表。"""
        if not version:
            return []
        try:
            data = json.loads((self.data_dir / version["rows_path"]).read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError, KeyError):
            return []
        columns = version["columns"]
        unique = canonical.unique_header(columns)
        out = []
        for row in data.get("rows", []):
            cu = row.get("cells", {})
            out.append({i: cu.get(unique[i], "") for i in range(len(columns))})
        return out

    # ============================================================ meta / catalog
    def meta(self) -> dict:
        return {
            "phase": "阶段二", "api_version": "api-v2", "service": "brain-object-phase2",
            "build": self.build, "data_scope": "local_import",
            "ai": {"engine": AI_ENGINE, "model": None, "note": AI_NOTE},
            "available": [
                "读取真实来源/表/字段/样例", "新建对象（人工/规则建议草稿）",
                "字段映射与样例预览",
                "根对象唯一性与同源多表关联校验（主键/粒度/关联键/固定条件/多行放大/零匹配）",
                "继承派生（单父、锁定父版本、联合键、可选属性）",
                "复制派生（保留创建血缘、独立编辑）", "草稿/已发布/已停用与版本历史",
                "人工发布与停用", "AI 规则建议（仅规则）",
                "AI 批量建议清单与批量创建草稿（本地规则解析，未接真实大模型或 SAP）"],
            "not_implemented": [
                "AI 大模型建议（仅规则交互）", "AI 反向创建（策略共建发起，未接）",
                "跨来源整合 / 实体归并 / 数据治理（归业务对象，阶段三）", "统计聚合（归指标）",
                "业务对象管理（阶段三）", "引用影响分析（未接引用服务）",
                "删除对象/分组", "源表同步后的自动重校验（发布时重新校验）"],
        }

    def catalog(self) -> dict:
        sources = self.store.list_sources()
        tables = self.store.list_tables()
        by_src = {}
        for t in tables:
            by_src.setdefault(t["source_id"], []).append(t)
        out_sources = []
        for s in sources:
            ts = []
            for t in by_src.get(s["id"], []):
                ready, reasons, v = self._table_ready(t)
                mapping = self._mapping(t)
                fields = []
                for m in mapping:
                    label = m.get("label") or m.get("raw") or ""
                    fields.append({"pos": m["pos"], "raw": m.get("raw", ""), "label": label,
                                   "role": m.get("role", ""),
                                   "is_key": m.get("role") == "关联键",
                                   "display_name": label})
                key_fields = [{"pos": m["pos"], "label": m.get("label") or m.get("raw")}
                              for m in mapping if m.get("role") == "关联键"]
                snap = [] if t["file_format"] == "sap_metadata" else self._load_snapshot(t, v)
                sample_rows = []
                for r in snap[:8]:
                    sample_rows.append({"row_no": len(sample_rows) + 1,
                                        "values": [r.get(i, "") for i in range(len(mapping))]})
                ts.append({
                    "id": t["id"], "table_name": t["table_name"], "origin": t["origin"],
                    "file_name": t["file_name"], "sheet_name": t["sheet_name"],
                    "header_row": t["header_row"], "enabled": bool(t["enabled"]),
                    "usable": ready,
                    "unavailable_reason": None if ready else "；".join(reasons),
                    "current_version": t.get("current_version"),
                    "valid_rows": v["valid_rows"] if v else 0,
                    "total_rows": v["total_rows"] if v else 0,
                    "mapping_version": t["mapping_version"],
                    "fields": fields, "key_fields": key_fields,
                    "sample_rows": sample_rows,
                })
            out_sources.append({"id": s["id"], "name": s["name"], "kind": s["kind"],
                                "tables": ts})
        return {"sources": out_sources,
                "note": "表与样例来自数据接入的版本快照；仅 enabled 且当前版本可用的表可用于数据对象；跨来源关联被拒绝。"}

    # ============================================================ 分组
    def list_groups(self) -> dict:
        from models_engine import _ensure
        with closing(sqlite3.connect(self.data_dir/'models.sqlite')) as db:
            _ensure(db)
            db.execute("BEGIN")
            domains = [r[0] for r in db.execute("SELECT name FROM model_groups ORDER BY ord,id")]
            linked = dict(db.execute("SELECT group_id,domain FROM object_group_domains"))
            groups = self.store.list_groups()
        objs = self.store.list_objects()
        # v3.1 §2：分组计数统计全部状态对象（含已停用），与默认列表卡片数一致
        by_group = {}
        for o in objs:
            by_group.setdefault(o["group_id"], 0)
            by_group[o["group_id"]] += 1
        out = []
        for g in groups:
            out.append({"id": g["id"], "name": g["name"], "created_at": g["created_at"],
                        "domain": linked.get(g["id"]), "object_count": by_group.get(g["id"], 0)})
        return {"groups": out, "total": len(out), "domains": domains}

    def create_group(self, body: dict, existing=None) -> dict:
        name = str(body.get("name") or "").strip()
        if not name or len(name) > 18:
            raise ApiError(400, "BAD_REQUEST", "分组名称须为 1–18 字")
        from models_engine import _ensure
        domain = body.get("domain")
        gid = existing or new_id("g")
        with closing(sqlite3.connect(self.data_dir/'models.sqlite',timeout=10)) as db:
            _ensure(db)
            db.execute("ATTACH DATABASE ? AS ingest", (str(self.data_dir/'ingest.db'),))
            db.execute("BEGIN IMMEDIATE")
            if not isinstance(domain,str) or not db.execute("SELECT 1 FROM model_groups WHERE name=?", (domain,)).fetchone():
                raise ApiError(422,"DOMAIN","请选择配置管理中的一个有效业务域。")
            if db.execute("SELECT 1 FROM ingest.do_group WHERE name=? AND id<>?",(name,gid)).fetchone():
                raise ApiError(409,"GROUP_EXISTS","该分组名称已存在。")
            if existing is not None:
                if not db.execute("UPDATE ingest.do_group SET name=? WHERE id=?",(name,gid)).rowcount:
                    raise ApiError(404,"GROUP","分组不存在。")
            else:
                db.execute("INSERT INTO ingest.do_group(id,name,created_at) VALUES(?,?,?)",(gid,name,now_str()))
            db.execute("INSERT OR REPLACE INTO object_group_domains VALUES(?,?)",(gid,domain))
            db.commit()
        return {"group": {"id":gid,"name":name,"domain":domain}}

    # ============================================================ 校验（契约 §4 八步）
    def validate(self, definition: dict, *, for_publish: bool = False,
                 mode: str = None, parent: dict = None, parent_def: dict = None,
                 existing: dict = None, inherit_parent_version: dict = None) -> dict:
        """返回完整校验快照；结构非法（400）在此直接抛 ApiError。"""
        fb = []  # feedback 明细
        blocks = []  # (code, message, details)
        warns = []
        passes = []

        def add_pass(msg):
            passes.append(msg)
            fb.append({"level": "pass", "code": "OK", "title": "通过", "message": msg,
                       "details": {}})

        def add_warn(code, msg, details=None):
            warns.append((code, msg))
            fb.append({"level": "warn", "code": code, "title": "提醒", "message": msg,
                       "details": details or {}})

        def add_block(code, msg, details=None):
            blocks.append((code, msg, details or {}))
            fb.append({"level": "block", "code": code, "title": "阻断", "message": msg,
                       "details": details or {}})

        # ---------- 提取与结构（400 BAD_DEFINITION）
        name = str(definition.get("name") or "").strip()
        grain = str(definition.get("grain") or "").strip()
        source_id = definition.get("source_id")
        main_table_id = definition.get("main_table_id")
        joins_in = definition.get("joins") or []
        attrs_in = definition.get("attributes") or []
        description = str(definition.get("description") or "")
        group_id = definition.get("group_id")

        if not isinstance(joins_in, list) or not isinstance(attrs_in, list):
            raise ApiError(400, "BAD_DEFINITION", "joins / attributes 须为数组")
        if not name:
            raise ApiError(400, "BAD_DEFINITION", "对象名称不能为空")
        if not grain:
            raise ApiError(400, "BAD_DEFINITION", "粒度（一行代表什么）不能为空")
        if not source_id or not main_table_id:
            raise ApiError(400, "BAD_DEFINITION", "缺少来源或主表")
        if not attrs_in:
            raise ApiError(400, "BAD_DEFINITION", "至少需要一个属性")

        # 属性名空名 → 400
        for a in attrs_in:
            if not str(a.get("name") or "").strip():
                raise ApiError(400, "BAD_DEFINITION", "存在未填写名称的属性")

        # 父属性 aid 不存在 → 400（继承派生）
        if mode == "inherit" and parent_def:
            parent_aids = {x.get("aid") for x in parent_def.get("attributes", [])}
            for a in attrs_in:
                fpa = a.get("from_parent_aid")
                if fpa and fpa not in parent_aids:
                    raise ApiError(400, "BAD_DEFINITION",
                                   f"继承属性引用的父属性 {fpa} 在父版本中不存在")

        # ---------- 表解析
        main_t = self._table(main_table_id)
        main_src = self._source(source_id)
        if not main_t:
            add_block("TABLE_NOT_FOUND", f"主表 {main_table_id} 不存在", {"table_id": main_table_id})
        elif main_t["source_id"] != source_id:
            add_block("SOURCE_TABLE_MISMATCH",
                      f"主表「{main_t['table_name']}」不属于来源「{source_id}」，请核对来源与主表。",
                      {"main_table_id": main_table_id, "source_id": source_id})

        join_tables = []  # (req, table dict)
        seen_join = {main_table_id}
        for j in joins_in:
            jtid = j.get("table_id")
            jt = self._table(jtid) if jtid else None
            if not jt:
                add_block("TABLE_NOT_FOUND", f"关联表 {jtid} 不存在", {"table_id": jtid})
                continue
            if jtid in seen_join:
                add_block("BAD_JOIN", f"关联表「{jt['table_name']}」与主表重复或重复加入",
                          {"table_id": jtid})
                continue
            seen_join.add(jtid)
            join_tables.append((j, jt))

        # 结构：how / on / fixed 合法
        for j, jt in join_tables:
            how = j.get("how", "INNER")
            if how not in ("INNER", "LEFT"):
                add_block("JOIN_FIELD_INVALID",
                          f"关联表「{jt['table_name']}」的连接方式非法：{how}（仅 INNER / LEFT）")
            on = j.get("on") or []
            fixed = j.get("fixed") or []
            left_positions = {m["pos"] for m in self._mapping(main_t)} if main_t else set()
            right_positions = {m["pos"] for m in self._mapping(jt)}
            if not isinstance(on, list) or not on:
                add_block("BAD_JOIN", f"请为关联表「{jt['table_name']}」选择关联字段。")
            elif any(not isinstance(pair, dict) or type(pair.get("left")) is not int
                     or type(pair.get("right")) is not int or pair["left"] not in left_positions
                     or pair["right"] not in right_positions for pair in on):
                add_block("JOIN_FIELD_INVALID", f"关联表「{jt['table_name']}」的关联字段无效，请重新选择。")
            if not isinstance(fixed, list) or any(not isinstance(f, dict)
                    or type(f.get("pos")) is not int or f["pos"] not in right_positions
                    or "value" not in f for f in fixed):
                add_block("JOIN_FIELD_INVALID", f"关联表「{jt['table_name']}」的固定条件无效。")
        if any(code in ("JOIN_FIELD_INVALID", "BAD_JOIN") for code, *_ in blocks):
            return dict(ok=False, has_warn=bool(warns), block_count=len(blocks),
                        warn_count=len(warns), feedback=fb, checks=self._build_checks(fb, blocks, warns, mode, parent),
                        computed={}, for_publish=for_publish)

        codes = set()
        for attr in attrs_in:
            code = str(attr.get("code") or "").strip().upper()
            if not code and "code" not in attr:
                continue  # Legacy definitions may only have a name.
            if not code or not code.isascii() or not code.replace("_","A").isalnum() or code[0].isdigit():
                add_block("INVALID_ATTR_CODE", "属性编码请使用英文字母、数字或下划线，不能以数字开头。")
            elif code in codes:
                add_block("DUPLICATE_ATTR_CODE", f"属性编码「{code}」重复")
            codes.add(code)
        # 属性名重复
        attr_names = [str(a.get("name") or "").strip() for a in attrs_in]
        dup_names = {n for n in attr_names if attr_names.count(n) > 1}
        for n in dup_names:
            add_block("DUPLICATE_ATTR_NAME", f"属性名「{n}」在对象内重复", {"attribute": n})

        # ---------- 第 2 步：跨源拦截
        if main_t and main_src:
            for j, jt in join_tables:
                if jt["source_id"] != main_t["source_id"]:
                    js = self._source(jt["source_id"])
                    ms = self._source(main_t["source_id"])
                    add_block("CROSS_SOURCE_JOIN",
                              f"表「{jt['table_name']}」属于来源「{js['name'] if js else jt['source_id']}」，"
                              f"与主表所属来源「{ms['name'] if ms else main_t['source_id']}」不同。"
                              "数据对象仅支持同一来源内多表关联；跨来源整合请使用业务对象（阶段三，未开始）。",
                              {"join_table_id": jt["id"], "main_source_id": main_t["source_id"]})

        # ---------- 第 3 步：源表可用性
        ready_map = {}
        if main_t:
            ok, reasons, v = self._table_ready(main_t)
            ready_map[main_t["id"]] = (ok, reasons, v)
            if not ok:
                add_block("TABLE_NOT_READY",
                          f"表「{main_t['table_name']}」当前未启用或没有可用版本："
                          + "；".join(reasons) + "。请先在数据接入启用并确认字段映射。",
                          {"table_id": main_t["id"]})
        for j, jt in join_tables:
            ok, reasons, v = self._table_ready(jt)
            ready_map[jt["id"]] = (ok, reasons, v)
            if not ok:
                add_block("TABLE_NOT_READY",
                          f"表「{jt['table_name']}」当前未启用或没有可用版本："
                          + "；".join(reasons) + "。请先在数据接入启用并确认字段映射。",
                          {"table_id": jt["id"]})

        # ---------- 第 4 步：根对象唯一性
        is_root = mode not in ("inherit", "copy") and parent is None
        root_object = None
        if is_root:
            existing_roots = [o for o in self.store.list_objects()
                              if not o.get("parent_object_id") and o["origin"] in ("manual", "ai")]
            for o in existing_roots:
                if existing and o["id"] == existing["id"]:
                    continue
                if o["source_id"] == source_id and o["main_table_id"] == main_table_id:
                    root_object = self._root_object_brief(o)
                    add_block("ROOT_EXISTS",
                              f"同一来源「{main_src['name'] if main_src else source_id}」的主表"
                              f"「{main_t['table_name'] if main_t else main_table_id}」已有根对象"
                              f"「{root_object['name']}」（{root_object['status_label']}）。"
                              "同一来源同一主表只允许一个根对象：请复用该对象，或从它继承派生/复制派生。",
                              {"root_object": root_object})
                    break
        else:
            add_pass("派生对象不占用根对象名额")

        # ---------- 父版本快照（继承派生）
        parent_join_map = {}
        parent_attr_map = {}
        if mode == "inherit" and parent_def:
            parent_join_map = {j["table_id"]: j for j in parent_def.get("joins", [])}
            parent_attr_map = {a.get("aid"): a for a in parent_def.get("attributes", [])}

        # ---------- 第 5 步：关联键覆盖
        main_keys = self._key_positions(main_t) if main_t else []
        join_stats = []
        uncovered_by_join = {}

        for j, jt in join_tables:
            jv = ready_map.get(jt["id"], (None, [], None))[2]
            key_pos = self._key_positions(jt)
            on = j.get("on") or []
            fixed = j.get("fixed") or []
            on_right = {p.get("right") for p in on if isinstance(p, dict)}
            fixed_pos = {f.get("pos") for f in fixed
                         if isinstance(f, dict) and str(f.get("value") or "").strip()}
            if not key_pos and jt.get("file_format") != "sap_metadata":
                add_block("NO_KEY_FIELDS",
                          f"关联表「{jt['table_name']}」未确认唯一键，同一主表记录可能匹配多行，请核对结果粒度。",
                          {"table_id": jt["id"]})
            missing = [p for p in key_pos if p not in on_right and p not in fixed_pos]
            covered = bool(key_pos) and not missing
            uncovered_by_join[jt["id"]] = {"missing": missing, "table": jt, "req": j,
                                           "key_pos": key_pos}
            key_fields = [{"pos": p, "label": self._column_label(jt, jv, p)} for p in key_pos]
            missing_labels = [self._column_label(jt, jv, p) for p in missing]
            join_stats.append({"table_id": jt["id"], "table_name": jt["table_name"],
                               "how": j.get("how", "INNER"),
                               "on": [{"left_pos": p.get("left"), "left_label": self._column_label(main_t, ready_map.get(main_table_id, (None, [], None))[2], p.get("left")),
                                       "right_pos": p.get("right"), "right_label": self._column_label(jt, jv, p.get("right"))}
                                      for p in on if isinstance(p, dict)],
                               "fixed": [{"pos": f.get("pos"), "label": self._column_label(jt, jv, f.get("pos")),
                                          "value": str(f.get("value") or "").strip()}
                                         for f in fixed if isinstance(f, dict)],
                               "key_fields": key_fields, "covered": covered,
                               "missing_keys": missing_labels,
                               "matched_main": 0, "unmatched_main": 0, "unmatched_examples": [],
                               "multi_match_main": 0, "multi_match_examples": [], "extension_keys": []})

        if main_t and not main_keys and main_t.get("file_format") != "sap_metadata":
            add_block("NO_KEY_FIELDS",
                      f"主表「{main_t['table_name']}」未确认唯一键，记录唯一性待验证。",
                      {"table_id": main_t["id"]})

        # 继承派生约束（§3.2/3.3/3.5）
        if mode == "inherit":
            if main_t and parent:
                if parent["source_id"] != source_id or parent["main_table_id"] != main_table_id:
                    add_block("INHERIT_CONSTRAINT",
                              "继承派生须沿用父对象的来源与主表；入参 source_id / main_table_id 与父对象不一致。",
                              {"parent_source_id": parent["source_id"],
                               "parent_main_table_id": parent["main_table_id"]})
            child_join_ids = {jt["id"] for _, jt in join_tables}
            for pid, pj in parent_join_map.items():
                if pid not in child_join_ids:
                    pt = self._table(pid)
                    add_block("PARENT_JOIN_LOCKED",
                              f"父对象的关联表「{pt['table_name'] if pt else pid}」被锁定，不可删除。",
                              {"table_id": pid})
            for j, jt in join_tables:
                if jt["id"] in parent_join_map:
                    pj = parent_join_map[jt["id"]]
                    if (j.get("how", "INNER") != pj.get("how", "INNER")
                            or json.dumps(j.get("on") or [], ensure_ascii=False) != json.dumps(pj.get("on") or [], ensure_ascii=False)
                            or json.dumps(j.get("fixed") or [], ensure_ascii=False) != json.dumps(pj.get("fixed") or [], ensure_ascii=False)):
                        add_block("PARENT_JOIN_LOCKED",
                                  f"父对象关联表「{jt['table_name']}」的关联条件（连接方式/关联字段/固定条件）已锁定，不可修改。",
                                  {"table_id": jt["id"]})
            inherited = [a for a in attrs_in if a.get("from_parent_aid")]
            if not inherited:
                add_block("INHERIT_NO_BASE_ATTR",
                          "继承派生至少须勾选沿用父版本的一个属性；未选择任何父属性。")

        # ---------- 第 6 步：属性与映射
        joined_ids = {main_table_id} | {jt["id"] for _, jt in join_tables}
        for a in attrs_in:
            name_a = str(a.get("name") or "").strip()
            mp = a.get("mapping")
            if mp is None:
                if for_publish:
                    add_block("UNMAPPED_ATTRIBUTE",
                              f"以下属性尚未映射：{name_a}。请补齐来源字段或派生表达式后再发布。",
                              {"attribute": name_a})
                else:
                    add_warn("UNMAPPED_ATTRIBUTE",
                             f"属性「{name_a}」尚未映射，草稿可先保存；发布前须补齐映射。",
                             {"attribute": name_a})
                continue
            if mp.get("type") == "expression":
                expr = str(mp.get("expr") or "")
                if len(expr) > 200:
                    add_block("MAPPING_FIELD_INVALID", f"属性「{name_a}」的表达式超过 200 字")
                continue
            if mp.get("type") != "direct":
                add_block("MAPPING_FIELD_INVALID", f"属性「{name_a}」的映射类型非法")
                continue
            tref = mp.get("table_id")
            pos = mp.get("pos")
            if tref not in joined_ids:
                add_block("MAPPING_TABLE_NOT_JOINED",
                          f"属性「{name_a}」映射到未加入对象的表 {tref}；请先在来源与关联中加入该表。",
                          {"attribute": name_a, "table_id": tref})
                continue
            rt = self._table(tref)
            rv = ready_map.get(tref, (None, [], None))[2] if tref in ready_map else None
            if not isinstance(pos, int) or not rt or pos < 0 or pos >= len(rt["mapping"] or []) and not rv:
                add_block("MAPPING_FIELD_INVALID",
                          f"属性「{name_a}」映射的列位 {pos} 越界或表不可用。",
                          {"attribute": name_a, "table_id": tref, "pos": pos})
                continue
            cols = rv["columns"] if rv else []
            if not isinstance(pos, int) or pos < 0 or pos >= len(cols):
                add_block("MAPPING_FIELD_INVALID",
                          f"属性「{name_a}」映射的列位 {pos} 越界（表 {rt['table_name']}）。",
                          {"attribute": name_a, "table_id": tref, "pos": pos})
                continue
            field = mp.get("field")
            mlabel = next((m.get("label") or m.get("raw") for m in rt["mapping"] if m["pos"] == pos), "")
            if field and str(field).strip() and str(field).strip() not in (cols[pos], mlabel):
                add_block("MAPPING_FIELD_MISMATCH",
                          f"属性「{name_a}」引用的字段「{field}」已失效：表 {rt['table_name']} 第 {pos + 1} 列为「{cols[pos]}」，请重新选择。",
                          {"attribute": name_a, "table_id": tref, "pos": pos, "field": field})

        # ---------- 第 7 步：真实数据核验（行快照逐行计算）
        main_v = ready_map.get(main_table_id, (None, [], None))[2] if main_t else None
        main_rows = self._load_snapshot(main_t, main_v) if main_t else []
        main_key_labels = [self._column_label(main_t, main_v, p) for p in main_keys]

        # 7a 主表标识唯一性
        dup_main = 0
        duplicate_main_detail = []
        if main_t and main_keys:
            groups = {}
            for r in main_rows:
                key = tuple(r.get(p, "") for p in main_keys)
                groups.setdefault(key, []).append(r)
            label_cols = [p for p in range(len(main_t["mapping"])) if p not in main_keys] or main_keys
            for key, recs in groups.items():
                if len(recs) > 1:
                    dup_main += len(recs) - 1
                    samples = [recs[0].get(p, "") for p in label_cols]
                    row_labels = [r.get(label_cols[0], "") for r in recs[:6]]
                    duplicate_main_detail.append({"key": list(key), "count": len(recs),
                                                  "samples": samples, "row_labels": row_labels})
            if duplicate_main_detail:
                d = duplicate_main_detail[0]
                add_block("DUPLICATE_MAIN_KEY",
                          f"主表「{main_t['table_name']}」按关联键 {('、'.join(main_key_labels))} "
                          f"存在重复主键：{d['key'][0]} 出现 {d['count']} 次（"
                          + "、".join(str(x) for x in d["row_labels"]) + "）；每条主表记录须唯一，"
                          "请先在数据接入核对该表关联键设置。",
                          {"duplicates": duplicate_main_detail})

        # 7b 逐条匹配
        result_rows = [{"tables": {main_table_id: r}, "key": tuple(r.get(p, "") for p in main_keys)}
                       for r in main_rows]
        multi_any = False
        for st in join_stats:
            jt = self._table(st["table_id"])
            jv = ready_map.get(jt["id"], (None, [], None))[2]
            jrows = self._load_snapshot(jt, jv)
            req = next((x for x, t in join_tables if t["id"] == jt["id"]), {})
            on = req.get("on") or []
            fixed = req.get("fixed") or []
            matched, unmatched, multi = [], [], []
            for mr in main_rows:
                hits = [jr for jr in jrows
                        if all(self._eq(mr.get(p.get("left")), jr.get(p.get("right"))) for p in on)
                        and all(str(jr.get(f.get("pos")) or "").strip() == str(f.get("value") or "").strip()
                                for f in fixed)]
                if hits:
                    matched.append(mr)
                    if len(hits) > 1:
                        multi.append(mr)
                else:
                    unmatched.append(mr)
            st["matched_main"] = len(matched)
            st["unmatched_main"] = len(unmatched)
            st["multi_match_main"] = len(multi)
            st["unmatched_examples"] = [mr.get(p, "") for mr in unmatched[:5] for p in main_keys]
            st["multi_match_examples"] = [
                {"key": [mr.get(p, "") for p in main_keys], "count": len(
                    [jr for jr in jrows
                     if all(self._eq(mr.get(p.get("left")), jr.get(p.get("right"))) for p in on)
                     and all(str(jr.get(f.get("pos")) or "").strip() == str(f.get("value") or "").strip()
                             for f in fixed)])}
                for mr in multi[:5]]
            if unmatched:
                sample = [mr.get(p, "") for mr in unmatched[:5] for p in main_keys]
                add_warn("UNMATCHED_ROWS",
                         f"主表 {len(main_rows)} 条中有 {len(unmatched)} 条在关联表「{jt['table_name']}」"
                         f"未匹配（{', '.join(map(str, sample))}）："
                         f"{st['how']} 关联时这些记录{'不进入结果' if st['how'] == 'INNER' else '保留为未匹配'}。",
                         {"table_id": jt["id"], "unmatched": len(unmatched)})
            if multi:
                multi_any = True
                multi_keys = [mr.get(p, "") for mr in multi[:5] for p in main_keys]
                if mode != "inherit":
                    add_block("JOIN_MULTI_MATCH",
                              f"按当前关联条件核验（样本 {jv['version_label'] if jv else 'v1'}）："
                              f"主表 {len(main_rows)} 条中有 {len(multi)} 条在关联表「{jt['table_name']}」"
                              f"匹配到多行（{', '.join(map(str, multi_keys))}），结果行数被放大；"
                              "根对象须保持主表粒度，请补齐关联键或固定筛选条件，或改用继承派生。",
                              {"table_id": jt["id"], "multi": len(multi)})

        # 关联键未全覆盖（非继承对象 → JOIN_KEY_UNCOVERED；继承新增表走 EXTEND_KEY_REQUIRED）
        for st in join_stats:
            info = uncovered_by_join.get(st["table_id"], {})
            if not info.get("missing"):
                continue
            jt = info["table"]
            jv = ready_map.get(jt["id"], (None, [], None))[2]
            key_labels = [k["label"] for k in st["key_fields"]]
            covered_labels = [o["right_label"] for o in st["on"]]
            missing_labels = st["missing_keys"]
            if mode == "inherit":
                continue
            if st["multi_match_main"] > 0:
                multi_desc = "、".join(
                    f"{e['key'][0]} 匹配 {e['count']} 行" for e in st["multi_match_examples"][:3])
                msg = (f"关联表「{jt['table_name']}」按 {'、'.join(key_labels)} 唯一，当前关联条件只覆盖 "
                       f"{'、'.join(covered_labels) or '无'}，尚缺 {'、'.join(missing_labels)}。"
                       f"按当前条件实际核验（样本 {jv['version_label'] if jv else 'v1'}）：主表 {len(main_rows)} 条中有 "
                       f"{st['multi_match_main']} 条在「{jt['table_name']}」匹配到多行（{multi_desc}），会放大结果行数（多行放大）。"
                       "根对象须保持主表粒度：请补齐关联字段或固定筛选条件；需要按该表粒度展开请使用继承派生。")
            else:
                msg = (f"关联表「{jt['table_name']}」按 {'、'.join(key_labels)} 唯一，当前关联条件只覆盖 "
                       f"{'、'.join(covered_labels) or '无'}，尚缺 {'、'.join(missing_labels)}。"
                       "当前样本未出现多行匹配，但无可靠键约束，后续同步可能产生多行放大。"
                       "请补齐关联字段或固定筛选条件，或改用继承派生。")
            add_block("JOIN_KEY_UNCOVERED", msg,
                      {"table_id": jt["id"], "missing_keys": missing_labels})

        # 7c/7e 结果行展开与唯一性
        for j, jt in join_tables:
            jv = ready_map.get(jt["id"], (None, [], None))[2]
            jrows = self._load_snapshot(jt, jv)
            on = j.get("on") or []
            fixed = j.get("fixed") or []
            how = j.get("how", "INNER")
            new_result = []
            for row in result_rows:
                hits = [jr for jr in jrows
                        if all(self._eq(row["tables"].get(main_table_id, {}).get(p.get("left")), jr.get(p.get("right"))) for p in on)
                        and all(str(jr.get(f.get("pos")) or "").strip() == str(f.get("value") or "").strip()
                                for f in fixed)]
                if hits:
                    for h in hits:
                        nr = {"tables": dict(row["tables"]), "key": row["key"]}
                        nr["tables"][jt["id"]] = h
                        new_result.append(nr)
                elif how == "LEFT":
                    new_result.append(row)
            result_rows = new_result

        result_rows_n = len(result_rows)
        if main_t and main_rows and result_rows_n == 0:
            reasons = []
            for st in join_stats:
                if st["matched_main"] == 0:
                    reasons.append(f"关联表「{st['table_name']}」固定条件无匹配记录")
            add_block("ZERO_MATCH",
                      "按当前关联与固定筛选条件核验（样本快照）：关联后结果 0 行（零匹配）。"
                      + "；".join(reasons) + "。请调整关联键或固定筛选条件。",
                      {"result_rows": 0})

        # 结果粒度键唯一性
        ext_keys = []
        for j, jt in join_tables:
            info = uncovered_by_join.get(jt["id"], {})
            for p in info.get("missing", []):
                ext_keys.append({"table_id": jt["id"], "pos": p})
        grain_key_pos = [(main_table_id, p) for p in main_keys] + [
            (e["table_id"], e["pos"]) for e in ext_keys]
        result_groups = {}
        for row in result_rows:
            gk = tuple((tid, row["tables"].get(tid, {}).get(p, "")) for tid, p in grain_key_pos)
            result_groups.setdefault(gk, []).append(row)
        dup_result = sum(len(v) - 1 for v in result_groups.values() if len(v) > 1)
        if dup_result > 0:
            add_block("RESULT_NOT_UNIQUE",
                      f"结果粒度键存在重复（{dup_result} 行）：当前关联条件下同一粒度出现多条记录，请补齐关联键/固定条件或调整粒度。",
                      {"duplicate_rows": dup_result})

        # ---------- 继承派生：扩展键须由属性 + 粒度文本承担（§3.5）
        if mode == "inherit":
            attr_map = {}
            for a in attrs_in:
                mp = a.get("mapping")
                if mp and mp.get("type") == "direct":
                    attr_map.setdefault((mp.get("table_id"), mp.get("pos")), []).append(a.get("name"))
            for j, jt in join_tables:
                if jt["id"] in parent_join_map:
                    continue
                info = uncovered_by_join.get(jt["id"], {})
                for p in info.get("missing", []):
                    label = self._column_label(jt, ready_map.get(jt["id"], (None, [], None))[2], p)
                    via_attr = (jt["id"], p) in attr_map
                    in_grain = label in grain
                    if not (via_attr and in_grain):
                        miss = []
                        if not via_attr:
                            miss.append(f"键「{label}」尚未作为属性映射到该表")
                        if not in_grain:
                            miss.append(f"键「{label}」未写入粒度文本（grain）")
                        add_block("EXTEND_KEY_REQUIRED",
                                  f"继承派生新增表「{jt['table_name']}」的扩展键「{label}」未被覆盖："
                                  + "；".join(miss) + "。扩展键须同时映射为属性并出现在粒度文本中。",
                                  {"table_id": jt["id"], "key": label})

        # ---------- 汇总校验输出
        checks = self._build_checks(fb, blocks, warns, mode, parent)
        validated_versions = {}
        if main_v:
            validated_versions[main_table_id] = main_v["version_label"]
        for j, jt in join_tables:
            jv = ready_map.get(jt["id"], (None, [], None))[2]
            if jv:
                validated_versions[jt["id"]] = jv["version_label"]

        tables_computed = []
        if main_t:
            tables_computed.append({"table_id": main_t["id"], "table_name": main_t["table_name"],
                                    "role": "main", "how": None,
                                    "version_label": main_v["version_label"] if main_v else None,
                                    "row_count": len(main_rows)})
        for j, jt in join_tables:
            jv = ready_map.get(jt["id"], (None, [], None))[2]
            tables_computed.append({"table_id": jt["id"], "table_name": jt["table_name"],
                                    "role": "join", "how": j.get("how", "INNER"),
                                    "version_label": jv["version_label"] if jv else None,
                                    "row_count": len(self._load_snapshot(jt, jv))})

        metadata_only = bool(main_t and main_t.get("file_format") == "sap_metadata")
        if metadata_only:
            for check in checks:
                if check["key"] in ("main_unique", "row_match") and check["level"] == "pass":
                    check.update(level="warn", message="仅校验字段配置，保存或发布时会重新取样。")
        validation = {
            "metadata_only": metadata_only,
            "ok": not blocks, "has_warn": bool(warns),
            "block_count": len(blocks), "warn_count": len(warns),
            "for_publish": for_publish, "checked_at": now_str(),
            "validated_versions": validated_versions, "feedback": fb, "checks": checks,
            "computed": {
                "attribute_count": len(attrs_in), "table_count": len(tables_computed),
                "tables": tables_computed,
                "unique_key": [{"name": self._column_label(main_t, main_v, p),
                                "table_id": main_table_id, "pos": p} for p in main_keys],
                "unique_key_text": "、".join(main_key_labels),
                "main_rows": len(main_rows), "main_key_labels": main_key_labels,
                "duplicate_main_keys": dup_main,
                "result_rows": result_rows_n,
                "unique_result_rows": len(result_groups),
                "duplicate_result_rows": dup_result,
                "join_stats": join_stats,
            },
        }
        return validation

    @staticmethod
    def _eq(a, b) -> bool:
        return str(a or "").strip() == str(b or "").strip()

    def _build_checks(self, fb, blocks, warns, mode, parent) -> list:
        level_of = {"OK": "pass"}
        order = ["root_uniqueness", "tables_ready", "join_keys", "main_unique",
                 "row_match", "attributes", "derivation"]
        labels = {"root_uniqueness": "根对象唯一性", "tables_ready": "源表可用性",
                  "join_keys": "关联键与固定条件覆盖", "main_unique": "主表标识唯一性",
                  "row_match": "逐条匹配与结果行数", "attributes": "属性与字段映射",
                  "derivation": "派生约束（单父/锁版本/扩展键）"}
        by_code = {}
        for f in fb:
            code = f["code"]
            by_code.setdefault(code, []).append(f["level"])
        block_codes = {b[0] for b in blocks}
        check_map = {
            "root_uniqueness": ["ROOT_EXISTS"],
            "tables_ready": ["TABLE_NOT_READY", "TABLE_NOT_FOUND", "SOURCE_TABLE_MISMATCH"],
            "join_keys": ["NO_KEY_FIELDS", "JOIN_KEY_UNCOVERED", "JOIN_FIELD_INVALID",
                          "BAD_JOIN", "EXTEND_KEY_REQUIRED"],
            "main_unique": ["DUPLICATE_MAIN_KEY"],
            "row_match": ["JOIN_MULTI_MATCH", "ZERO_MATCH", "RESULT_NOT_UNIQUE",
                          "CROSS_SOURCE_JOIN"],
            "attributes": ["INVALID_ATTR_CODE", "DUPLICATE_ATTR_CODE", "MAPPING_TABLE_NOT_JOINED", "MAPPING_FIELD_INVALID",
                            "MAPPING_FIELD_MISMATCH", "DUPLICATE_ATTR_NAME",
                            "UNMAPPED_ATTRIBUTE"],
            "derivation": ["PARENT_JOIN_LOCKED", "INHERIT_CONSTRAINT", "INHERIT_NO_BASE_ATTR"],
        }
        out = []
        for key in order:
            codes = check_map[key]
            hit_blocks = [c for c in codes if c in block_codes]
            if hit_blocks:
                level, msg = "block", "；".join(
                    next(f["message"] for f in fb if f["code"] == c) for c in hit_blocks)
            elif any(by_code.get(c) and "warn" in by_code[c] for c in codes):
                level, msg = "warn", "存在提醒，请核对"
            else:
                level, msg = "pass", f"{labels[key]}通过"
            out.append({"key": key, "label": labels[key], "level": level, "message": msg})
        return out

    # ============================================================ 定义规范化
    def _normalize(self, definition: dict, *, mode, parent_def, origin, existing_attrs=None) -> dict:
        name = str(definition.get("name") or "").strip()
        grain = str(definition.get("grain") or "").strip()
        joins = definition.get("joins") or []
        attrs = definition.get("attributes") or []
        existing_attrs = existing_attrs or {}
        out_attrs = []
        source_fields = {}
        for a in attrs:
            name_a = str(a.get("name") or "").strip()
            existing = existing_attrs.get(name_a) or {}
            code = str(a.get("code") or existing.get("code") or "").strip()
            aid = a.get("aid") or existing.get("aid") or new_id("a")
            fpa = a.get("from_parent_aid")
            mp = a.get("mapping")
            if mode == "inherit" and fpa and parent_def:
                parent_a = next((x for x in parent_def.get("attributes", []) if x.get("aid") == fpa), None)
                if parent_a:
                    name_a = parent_a["name"]
                    code = parent_a.get("code") or code
                    mp = parent_a.get("mapping")
            own = not fpa
            if mp and mp.get("type") == "direct":
                tid = mp["table_id"]
                if tid not in source_fields:
                    source_fields[tid] = {m["pos"]: m for m in self._mapping(self._table(tid))}
                col = source_fields[tid].get(mp["pos"])
                if col:
                    mp = dict(mp, field=col["raw"], field_label=col.get("label"))
            out_attrs.append({"aid": aid, "name": name_a, "unique_key": bool(a.get("unique_key")), **({"code": code} if code else {}), "mapping": mp,
                              "from_parent_aid": fpa, "origin": "own" if own else "inherit"})
        rule_auto = self._rule_auto(joins)
        return {
            "name": name, "group_id": definition.get("group_id"),
            "description": str(definition.get("description") or ""),
            "source_id": definition.get("source_id"),
            "main_table_id": definition.get("main_table_id"), "grain": grain,
            "rule_text": str(definition.get("rule_text") or ""), "rule_auto": rule_auto,
            "manual_key":bool(definition.get("manual_key")), "joins": joins, "attributes": out_attrs, "origin": origin,
        }

    @staticmethod
    def _rule_auto(joins: list) -> str:
        parts = []
        for j in joins:
            on = j.get("on") or []
            fixed = j.get("fixed") or []
            on_txt = "；".join(f"主表列{p.get('left')} = 关联表列{p.get('right')}" for p in on)
            fix_txt = "；".join(f"列{f.get('pos')} = {f.get('value')}" for f in fixed)
            parts.append(" / ".join(x for x in (on_txt, fix_txt) if x))
        return "；".join(parts)

    # ============================================================ 对象读写与流转
    def _root_object_brief(self, o: dict) -> dict:
        pub_no = None
        if o.get("published_version_id"):
            v = self.store.get_object_version(o["published_version_id"])
            pub_no = v["version_no"] if v else None
        return {"id": o["id"], "name": o["name"], "status": self._status_of(o),
                "status_label": STATE_LABEL.get(self._status_of(o), ""),
                "published_version_no": pub_no}

    @staticmethod
    def _status_of(o: dict) -> str:
        if o.get("disabled_at"):
            return "disabled"
        if o.get("draft_version_id"):
            return "draft"
        return "published"

    def _working_version(self, o: dict):
        if o.get("draft_version_id"):
            return self.store.get_object_version(o["draft_version_id"])
        if o.get("published_version_id"):
            return self.store.get_object_version(o["published_version_id"])
        versions = self.store.list_object_versions(o["id"])
        for v in reversed(versions):
            if v["state"] in ("published", "retired", "superseded"):
                return v
        return versions[-1] if versions else None

    def create_root(self, body: dict) -> dict:
        definition = body.get("definition") or {}
        created_via = definition.get("created_via") or "manual"
        if created_via == "ai_reverse":
            raise ApiError(409, "NOT_AVAILABLE",
                           "AI 反向创建由策略共建发起，本阶段未接入")
        if created_via not in ("manual", "ai"):
            raise ApiError(400, "BAD_REQUEST", "created_via 仅支持 manual / ai")
        origin = "ai" if created_via == "ai" else "manual"
        group_id = definition.get("group_id")
        if group_id and not self.store.get_group(group_id):
            raise ApiError(400, "BAD_REQUEST", "所选分组不存在")

        validation = self.validate(definition, for_publish=False, mode=None, parent=None,
                                   existing=None)
        if not validation["ok"]:
            raise ApiError(422, "DEFINITION_BLOCKED", "定义未通过校验，请按反馈补齐",
                           {"validation": validation,
                            "root_object": self._root_object_detail(validation)})

        norm = self._normalize(definition, mode=None, parent_def=None, origin=origin)
        import sampling
        sampling.check(self,"data",norm,validation)
        norm["derivation"] = None
        now = now_str()
        oid = new_id("do")
        vid = new_id("dv")
        self.store.insert_object({
            "id": oid, "name": norm["name"], "group_id": norm["group_id"],
            "source_id": norm["source_id"], "main_table_id": norm["main_table_id"],
            "origin": origin, "parent_object_id": None, "parent_version_id": None,
            "published_version_id": None, "draft_version_id": vid,
            "disabled_at": None, "created_at": now, "updated_at": now})
        self.store.insert_object_version({
            "id": vid, "object_id": oid, "version_no": 1, "state": "draft",
            "definition": norm, "validation": validation,
            "created_at": now, "updated_at": now, "published_at": None})
        return self.get_object_detail(oid)

    def _root_object_detail(self, validation):
        for f in validation["feedback"]:
            if f["code"] == "ROOT_EXISTS":
                return f["details"].get("root_object")
        return None

    def update_object(self, oid: str, body: dict) -> dict:
        o = self.store.get_object(oid)
        if not o:
            raise ApiError(404, "NOT_FOUND_OBJECT", "数据对象不存在")
        if o.get("disabled_at"):
            raise ApiError(409, "OBJECT_DISABLED", "对象已停用，不可编辑/发布/派生")
        definition = body.get("definition") or {}
        parent = None
        parent_def = None
        mode = None
        if o["origin"] in ("inherit", "copy"):
            parent = self.store.get_object(o["parent_object_id"]) if o["parent_object_id"] else None
            if parent and parent.get("published_version_id"):
                pv = self.store.get_object_version(parent["published_version_id"])
                parent_def = pv["definition"] if pv else None
            mode = "inherit" if o["origin"] == "inherit" else "copy"

        validation = self.validate(definition, for_publish=False, mode=mode, parent=parent,
                                   parent_def=parent_def, existing=o)
        if not validation["ok"]:
            raise ApiError(422, "DEFINITION_BLOCKED", "定义未通过校验，请按反馈补齐",
                           {"validation": validation})

        wv_existing = self._working_version(o)
        existing_attrs = {}
        if wv_existing:
            existing_attrs = {a["name"]: a for a in wv_existing["definition"].get("attributes", [])}
        norm = self._normalize(definition, mode=mode, parent_def=parent_def,
                               origin=o["origin"], existing_attrs=existing_attrs)
        import sampling
        sampling.check(self,"data",norm,validation)
        # 保留既有血缘
        if o["parent_object_id"]:
            pver = self.store.get_object_version(o["parent_version_id"]) if o["parent_version_id"] else None
            norm["derivation"] = {"mode": mode, "parent_object_id": o["parent_object_id"],
                                  "parent_version_id": o["parent_version_id"],
                                  "parent_version_no": pver["version_no"] if pver else None,
                                  "parent_object_name": parent["name"] if parent else None}
        else:
            norm["derivation"] = None

        now = now_str()
        versions = self.store.list_object_versions(oid)
        latest = max((v["version_no"] for v in versions), default=0)
        if o.get("draft_version_id"):
            dv = self.store.get_object_version(o["draft_version_id"])
            self.store.update_object_version(dv["id"], {"definition": norm, "validation": validation,
                                                        "updated_at": now})
        else:
            vid = new_id("dv")
            self.store.insert_object_version({
                "id": vid, "object_id": oid, "version_no": latest + 1, "state": "draft",
                "definition": norm, "validation": validation,
                "created_at": now, "updated_at": now, "published_at": None})
            self.store.update_object(oid, {"draft_version_id": vid, "updated_at": now})
        self.store.update_object(oid, {"updated_at": now})
        return self.get_object_detail(oid)

    def validate_existing(self, oid, definition, for_publish=False):
        obj = self.store.get_object(oid)
        if not obj:
            raise ApiError(404, "NOT_FOUND_OBJECT", "数据对象不存在")
        mode = obj["origin"] if obj["origin"] in ("inherit", "copy") else None
        parent = self.store.get_object(obj["parent_object_id"]) if obj["parent_object_id"] else None
        pv = self.store.get_object_version(parent["published_version_id"]) if parent and parent.get("published_version_id") else None
        return self.validate(definition, for_publish=for_publish, mode=mode,
                             parent=parent, parent_def=pv["definition"] if pv else None, existing=obj)

    def publish_object(self, oid: str) -> dict:
        o = self.store.get_object(oid)
        if not o:
            raise ApiError(404, "NOT_FOUND_OBJECT", "数据对象不存在")
        if o.get("disabled_at"):
            raise ApiError(409, "OBJECT_DISABLED", "对象已停用，不可发布")
        if not o.get("draft_version_id"):
            raise ApiError(409, "NO_DRAFT", "没有待发布的草稿（已发布版本生效中）")
        dv = self.store.get_object_version(o["draft_version_id"])
        validation = self.validate_existing(oid, dv["definition"], for_publish=True)
        if not validation["ok"]:
            raise ApiError(422, "PUBLISH_BLOCKED", "发布前校验未通过，请按反馈补齐",
                           {"validation": validation})
        now = now_str()
        import sampling
        sampling.check(self,"data",dv["definition"],validation)
        old_pub = o.get("published_version_id")
        if old_pub:
            self.store.update_object_version(old_pub, {"state": "superseded", "updated_at": now})
        self.store.update_object_version(dv["id"], {"state": "published", "definition":dv["definition"], "validation": validation,
                                                    "published_at": now, "updated_at": now})
        self.store.update_object(oid, {"published_version_id": dv["id"], "draft_version_id": None,
                                       "updated_at": now})
        return self.get_object_detail(oid)

    def disable_object(self, oid: str) -> dict:
        o = self.store.get_object(oid)
        if not o:
            raise ApiError(404, "NOT_FOUND_OBJECT", "数据对象不存在")
        if o.get("disabled_at"):
            raise ApiError(409, "OBJECT_DISABLED", "对象已停用")
        if not o.get("published_version_id"):
            raise ApiError(409, "NOT_PUBLISHED", "仅已发布对象可停用")
        if o.get("draft_version_id"):
            dv = self.store.get_object_version(o["draft_version_id"])
            raise ApiError(409, "DRAFT_EXISTS",
                           f"存在未发布的草稿版本 v{dv['version_no']}，请先发布后再停用")
        now = now_str()
        pub = self.store.get_object_version(o["published_version_id"])
        self.store.update_object_version(pub["id"], {"state": "retired", "updated_at": now})
        self.store.update_object(oid, {"disabled_at": now, "published_version_id": None,
                                      "draft_version_id": None, "updated_at": now})
        return self.get_object_detail(oid)

    def derive_object(self, oid: str, body: dict) -> dict:
        parent = self.store.get_object(oid)
        if not parent:
            raise ApiError(404, "NOT_FOUND_OBJECT", "父对象不存在")
        if parent.get("disabled_at") or not parent.get("published_version_id"):
            raise ApiError(409, "PARENT_NOT_PUBLISHED",
                           f"仅已发布对象可派生；当前对象状态：{self._status_of(parent)}")
        mode = body.get("mode")
        if mode not in ("inherit", "copy"):
            raise ApiError(400, "BAD_REQUEST", "mode 仅支持 inherit / copy")
        parent_def_v = self.store.get_object_version(parent["published_version_id"])
        parent_def = parent_def_v["definition"]
        definition = body.get("definition") or {}

        validation = self.validate(definition, for_publish=False, mode=mode, parent=parent,
                                   parent_def=parent_def, existing=None)
        if not validation["ok"]:
            raise ApiError(422, "DEFINITION_BLOCKED", "派生定义未通过校验，请按反馈补齐",
                           {"validation": validation})

        origin = mode
        norm = self._normalize(definition, mode=mode, parent_def=parent_def, origin=origin)
        import sampling
        sampling.check(self,"data",norm,validation)
        norm["derivation"] = {"mode": mode, "parent_object_id": parent["id"],
                               "parent_version_id": parent["published_version_id"],
                               "parent_version_no": parent_def_v["version_no"],
                               "parent_object_name": parent["name"]}
        now = now_str()
        new_id_o = new_id("do")
        vid = new_id("dv")
        group_id = definition.get("group_id") or parent["group_id"]
        self.store.insert_object({
            "id": new_id_o, "name": norm["name"], "group_id": group_id,
            "source_id": norm["source_id"], "main_table_id": norm["main_table_id"],
            "origin": origin, "parent_object_id": parent["id"],
            "parent_version_id": parent["published_version_id"],
            "published_version_id": None, "draft_version_id": vid,
            "disabled_at": None, "created_at": now, "updated_at": now})
        self.store.insert_object_version({
            "id": vid, "object_id": new_id_o, "version_no": 1, "state": "draft",
            "definition": norm, "validation": validation,
            "created_at": now, "updated_at": now, "published_at": None})
        return self.get_object_detail(new_id_o)

    def reference_report(self, entity_id: str, entity_kind: str = "data_object"):
        """统一删除前引用检查。只返回实际持久化引用，不用页面缓存推断。"""
        refs = []
        if entity_kind == "data_object":
            for child in self.store.list_objects():
                if child.get("parent_object_id") == entity_id:
                    refs.append({"kind": "派生数据对象", "id": child["id"], "name": child["name"]})
        if entity_kind == "business_object":
            for row in self.store.list_biz_objects():
                if row.get("id") == entity_id:
                    continue
        db_path = self.data_dir / "models.sqlite"
        def contains(value):
            if isinstance(value, dict): return any(contains(v) for v in value.values())
            if isinstance(value, list): return any(contains(v) for v in value)
            return value == entity_id
        if db_path.exists():
            with closing(sqlite3.connect(db_path)) as db:
                tables = [("metric_versions", "指标模型版本"), ("biz_versions", "业务模型版本")]
                for table, label in tables:
                    for row in db.execute(f"SELECT id,model_id,payload FROM {table}").fetchall():
                        try: payload = json.loads(row[2] or "{}")
                        except (TypeError, json.JSONDecodeError): payload = {}
                        if contains(payload):
                            refs.append({"kind": label, "id": row[0], "name": row[1]})
        # 业务对象版本直接锁定数据对象 ID
        if entity_kind == "data_object":
            for row in self.store.list_biz_object_versions_for_scan():
                try: payload = json.loads(row[2] or "{}")
                except (TypeError, json.JSONDecodeError): payload = {}
                if contains(payload): refs.append({"kind": "业务对象版本", "id": row[0], "name": row[1]})
        return refs

    def delete_object(self, oid: str) -> dict:
        o = self.store.get_object(oid)
        if not o: raise ApiError(404, "NOT_FOUND_OBJECT", "数据对象不存在")
        refs = self.reference_report(oid, "data_object")
        if refs:
            raise ApiError(409, "OBJECT_REFERENCED", "数据对象仍被引用，不能删除", {"references": refs})
        self.store.delete_object(oid)
        return {"deleted": True, "object_id": oid, "message": "数据对象及其历史版本已删除"}

    def impact(self, oid: str, action: str) -> dict:
        o = self.store.get_object(oid)
        if not o:
            raise ApiError(404, "NOT_FOUND_OBJECT", "数据对象不存在")
        if action not in ("publish", "disable"):
            raise ApiError(400, "BAD_REQUEST", "action 仅支持 publish / disable")
        children = [x for x in self.store.list_objects() if x.get("parent_object_id") == oid]
        child_out = []
        for c in children:
            pv = self.store.get_object_version(c["parent_version_id"]) if c["parent_version_id"] else None
            child_out.append({
                "object_id": c["id"], "name": c["name"],
                "mode": "inherit" if c["origin"] == "inherit" else "copy",
                "origin_label": ORIGIN_LABEL.get(c["origin"], c["origin"]),
                "parent_version_no": pv["version_no"] if pv else None,
                "note": ("继承派生锁定父版本 v" + str(pv["version_no"]) + "；父对象本次发布不会改变该子对象")
                if c["origin"] == "inherit" else "复制派生仅保留创建血缘，独立维护"})
        working_no = None
        will_replace = None
        if action == "publish":
            wv = self._working_version(o)
            working_no = wv["version_no"] if wv else None
            if o.get("published_version_id"):
                pv = self.store.get_object_version(o["published_version_id"])
                will_replace = pv["version_no"] if pv else None
        else:
            if o.get("published_version_id"):
                pv = self.store.get_object_version(o["published_version_id"])
                will_replace = pv["version_no"] if pv else None
        notes = ["发布后旧版本保留为历史记录（已替代），引用旧版本的派生对象不受影响。",
                 "停用后停止作为派生来源，历史定义与已派生对象保留。"]
        return {"object_id": oid, "object_name": o["name"], "action": action,
                "working_version_no": working_no, "previous_published_version_no": will_replace,
                "will_replace_version_no": will_replace, "children": child_out,
                "derived_count": len(child_out),
                "downstream": {"connected": False,
                               "message": "未接引用服务：业务对象尚未接入（阶段三），无法判断下游业务引用影响。"},
                "notes": notes}

    def version_replay(self, oid: str, version_no: int) -> dict:
        o = self.store.get_object(oid)
        if not o:
            raise ApiError(404, "NOT_FOUND_OBJECT", "数据对象不存在")
        v = next((x for x in self.store.list_object_versions(oid) if x["version_no"] == version_no), None)
        if not v:
            raise ApiError(404, "NOT_FOUND_VERSION", f"对象版本 v{version_no} 不存在")
        return {"version": {"version_no": v["version_no"], "state": v["state"],
                            "state_label": STATE_LABEL.get(v["state"], v["state"]),
                            "created_at": v["created_at"], "updated_at": v["updated_at"],
                            "published_at": v["published_at"],
                            "grain": v["definition"].get("grain"),
                            "attribute_count": len(v["definition"].get("attributes", []))},
                "definition": v["definition"], "validation": v.get("validation") or {}}

    # ============================================================ 列表 / 详情序列化
    def list_objects(self) -> dict:
        objs = self.store.list_objects()
        out = [self._summary(o) for o in objs]
        totals = {"objects": len(out),
                  "draft": sum(1 for x in out if x["status"] == "draft"),
                  "published": sum(1 for x in out if x["status"] == "published"),
                  "disabled": sum(1 for x in out if x["status"] == "disabled")}
        return {"objects": out, "totals": totals}

    def _summary(self, o: dict) -> dict:
        versions = self.store.list_object_versions(o["id"])
        wv = self._working_version(o)
        definition = wv["definition"] if wv else {}
        validation = wv.get("validation") or {}
        attrs = definition.get("attributes", [])
        tables = validation.get("computed", {}).get("tables", [])
        pub_no = None
        if o.get("published_version_id"):
            pv = self.store.get_object_version(o["published_version_id"])
            pub_no = pv["version_no"] if pv else None
        draft_no = None
        if o.get("draft_version_id"):
            dv = self.store.get_object_version(o["draft_version_id"])
            draft_no = dv["version_no"] if dv else None
        latest = max((v["version_no"] for v in versions), default=0)
        src = self._source(o["source_id"])
        main_t = self._table(o["main_table_id"])
        group = self.store.get_group(o["group_id"]) if o["group_id"] else None
        parent = self.store.get_object(o["parent_object_id"]) if o["parent_object_id"] else None
        status = self._status_of(o)
        return {
            "id": o["id"], "name": o["name"], "group_id": o["group_id"],
            "group_name": group["name"] if group else "未分组",
            "source_id": o["source_id"], "source_name": src["name"] if src else "",
            "main_table_id": o["main_table_id"],
            "main_table_name": main_t["table_name"] if main_t else "",
            "origin": o["origin"], "origin_label": ORIGIN_LABEL.get(o["origin"], o["origin"]),
            "origin_kind": ORIGIN_KIND.get(o["origin"], "manual"),
            "derivation_mode": definition.get("derivation", {}).get("mode") if definition.get("derivation") else None,
            "parent_object_id": o["parent_object_id"],
            "parent_object_name": parent["name"] if parent else None,
            "parent_version_no": definition.get("derivation", {}).get("parent_version_no") if definition.get("derivation") else None,
            "status": status, "status_label": STATE_LABEL.get(status, status),
            "based_on_published": bool(o.get("draft_version_id") and o.get("published_version_id")),
            "published_version_no": pub_no, "draft_version_no": draft_no,
            "latest_version_no": latest,
            "grain": definition.get("grain", ""),
            "attribute_names": [a["name"] for a in attrs],
            "attribute_count": len(attrs),
            "field_text": " ".join(a["name"] for a in attrs),
            "table_names": [t["table_name"] for t in tables],
            "table_text": ",".join(t["table_name"] for t in tables),
            "unique_key_text": validation.get("computed", {}).get("unique_key_text", ""),
            "validation_ok": bool(validation.get("ok", True)),
            "warn_count": validation.get("warn_count", 0),
            "block_count": validation.get("block_count", 0),
            "ai_assist": {"used": o["origin"] == "ai", "engine": AI_ENGINE,
                          "model": None, "note": AI_NOTE},
            "ai_create": (self.ai_trace_provider(o["id"]) if getattr(self, "ai_trace_provider", None) else None),
            "created_at": o["created_at"], "updated_at": o["updated_at"],
            "published_at": wv["published_at"] if wv else None,
            "disabled_at": o.get("disabled_at"),
        }

    def get_object_detail(self, oid: str) -> dict:
        o = self.store.get_object(oid)
        if not o:
            raise ApiError(404, "NOT_FOUND_OBJECT", "数据对象不存在")
        summary = self._summary(o)
        wv = self._working_version(o)
        definition = wv["definition"] if wv else {}
        # 读取时按当前源表重新校验一次（不落库）
        mode = "inherit" if o["origin"] == "inherit" else ("copy" if o["origin"] == "copy" else None)
        parent = self.store.get_object(o["parent_object_id"]) if o["parent_object_id"] else None
        parent_def = None
        if parent and parent.get("published_version_id"):
            pv = self.store.get_object_version(parent["published_version_id"])
            parent_def = pv["definition"] if pv else None
        live_validation = self.validate(definition, for_publish=False, mode=mode, parent=parent,
                                        parent_def=parent_def, existing=o)
        preview = self._preview(definition, live_validation)

        versions_out = []
        for v in self.store.list_object_versions(oid):
            versions_out.append({
                "version_no": v["version_no"], "state": v["state"],
                "state_label": STATE_LABEL.get(v["state"], v["state"]),
                "created_at": v["created_at"], "updated_at": v["updated_at"],
                "published_at": v["published_at"],
                "grain": v["definition"].get("grain"),
                "attribute_count": len(v["definition"].get("attributes", [])),
                "for_publish_ok": True,
                "summary": v["definition"].get("grain", "")})

        parent_info = None
        if parent:
            pv = self.store.get_object_version(parent["published_version_id"]) if parent.get("published_version_id") else None
            pver = pv["version_no"] if pv else None
            d = definition.get("derivation") or {}
            parent_info = {"object_id": parent["id"], "name": parent["name"],
                           "version_no": pver, "version_id": parent.get("published_version_id"),
                           "mode": d.get("mode"), "locked": d.get("mode") == "inherit",
                           "note": ("继承派生：锁定父版本 v" + str(pver) + "（固定引用）")
                           if d.get("mode") == "inherit" else "复制派生：保留创建血缘，独立维护"}
        children = []
        for c in self.store.list_objects():
            if c.get("parent_object_id") == oid:
                cpv = self.store.get_object_version(c["parent_version_id"]) if c["parent_version_id"] else None
                children.append({
                    "object_id": c["id"], "name": c["name"],
                    "mode": "inherit" if c["origin"] == "inherit" else "copy",
                    "origin_label": ORIGIN_LABEL.get(c["origin"], c["origin"]),
                    "parent_version_no": cpv["version_no"] if cpv else None,
                    "status": self._status_of(c),
                    "status_label": STATE_LABEL.get(self._status_of(c), ""),
                    "note": "继承 v" + str(cpv["version_no"]) + "，升级需确认；父对象后续版本不改变本对象"
                    if c["origin"] == "inherit" else "复制派生，仅溯源"})
        ancestors = []
        if parent:
            ancestors.append({"object_id": parent["id"], "name": parent["name"],
                              "version_no": parent_info["version_no"]})
        return {
            "object": summary,
            "ai_create": (self.ai_trace_provider(oid) if getattr(self, "ai_trace_provider", None) else None),
            "definition": definition,
            "working_version": {"version_no": wv["version_no"] if wv else None,
                                "state": wv["state"] if wv else None,
                                "state_label": STATE_LABEL.get(wv["state"], "") if wv else None,
                                "created_at": wv["created_at"] if wv else None,
                                "published_at": wv["published_at"] if wv else None,
                                "updated_at": wv["updated_at"] if wv else None},
            "validation": live_validation,
            "preview": preview,
            "versions": versions_out,
            "parent": parent_info,
            "children": children,
            "lineage": {"ancestors": ancestors, "children_count": len(children)},
            "downstream": {"connected": False,
                           "message": "未接引用服务：业务对象尚未接入（阶段三），无法判断下游业务引用影响。"},
        }

    def _preview(self, definition: dict, validation: dict, pinned=False) -> dict:
        if validation.get("metadata_only") or not validation.get("ok"):
            return {"columns": [a["name"] for a in definition.get("attributes", [])], "rows": [],
                    "note": "仅校验字段配置，未读取业务记录。" if validation.get("metadata_only") else "请先修正配置。"}
        def locked(t):
            label=next(x["version_label"] for x in validation["computed"]["tables"] if x["table_id"]==t["id"])
            version=self.store.get_version(t["id"],label)
            if not version or not self._load_snapshot(t,version):raise ValueError("快照缺失")
            return version
        attrs = definition.get("attributes", [])
        columns = [a["name"] for a in attrs]
        computed = validation.get("computed", {})
        join_stats = computed.get("join_stats", [])
        unmatched = [{"table_name": s["table_name"], "count": s["unmatched_main"],
                     "examples": s["unmatched_examples"]} for s in join_stats if s["unmatched_main"]]
        rows = []
        if validation.get("ok", True) or computed.get("tables"):
            # 尽可能按快照计算预览行
            main_t = self._table(definition.get("main_table_id"))
            main_v = locked(main_t) if pinned else self._usable_version(main_t) if main_t else None
            main_rows = self._load_snapshot(main_t, main_v)
            join_map = {j["table_id"]: j for j in definition.get("joins", [])}
            result = [{"tables": {main_t["id"]: r}} for r in main_rows] if main_t else []
            for jtid, jreq in join_map.items():
                jt = self._table(jtid)
                jv = locked(jt) if pinned else self._usable_version(jt) if jt else None
                jrows = self._load_snapshot(jt, jv)
                on = jreq.get("on") or []
                fixed = jreq.get("fixed") or []
                how = jreq.get("how", "INNER")
                nr = []
                for row in result:
                    hits = [jr for jr in jrows
                            if all(self._eq(row["tables"].get(main_t["id"], {}).get(p.get("left")), jr.get(p.get("right"))) for p in on)
                            and all(str(jr.get(f.get("pos")) or "").strip() == str(f.get("value") or "").strip() for f in fixed)]
                    for h in hits:
                        x = {"tables": dict(row["tables"])}
                        x["tables"][jtid] = h
                        nr.append(x)
                    if not hits and how == "LEFT":
                        nr.append(row)
                result = nr
            for row in (result if pinned else result[:20]):
                line = []
                for a in attrs:
                    mp = a.get("mapping")
                    if mp is None:
                        line.append("—")
                    elif mp.get("type") == "expression":
                        line.append("（表达式未求值）")
                    elif mp.get("type") == "direct":
                        tv = row["tables"].get(mp["table_id"], {})
                        line.append(str(tv.get(mp["pos"], "")))
                    else:
                        line.append("—")
                rows.append(line)
        return {"columns": columns, "rows": rows, "total_rows": len(rows),
                "shown": len(rows), "truncated": len(rows) > 20,
                "note": "预览来自源表版本快照（最多 20 行）；直接映射按“来源表 + 同源关联 + 固定条件”实际计算；派生表达式仅登记不求值；未映射属性显示「—」。",
                "unmatched": unmatched}

    # ============================================================ 规则助手（§5.15）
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
            name = re.sub(r"^(创建|新建|生成)\s*", "", query).strip() or "新对象"
            catalog = self.catalog()
            hit = None
            for s in catalog["sources"]:
                for t in s["tables"]:
                    if t["usable"] and t["table_name"] in query:
                        hit = (s, t)
                        break
                if hit:
                    break
            if hit:
                s, t = hit
                key_labels = [k["label"] for k in t["key_fields"]]
                attrs = [{"name": f["label"] or f["raw"],
                          "mapping": {"type": "direct", "table_id": t["id"], "pos": f["pos"],
                                      "field": f["raw"]}} for f in t["fields"]]
                prefill = {"created_via": "ai", "name": name, "source_id": s["id"],
                           "main_table_id": t["id"], "grain": "＋".join(key_labels),
                           "rule_text": "", "description": "", "joins": [], "attributes": attrs}
                return {"reply": f"规则建议（未接模型）：按当前已启用源表「{t['table_name']}」准备草稿，仅填充空白项，请核对来源与属性后保存。",
                        "suggestions": [{"kind": "create_draft", "label": f"预览草稿：{name}",
                                         "prefill": prefill}], **ai}
            return {"reply": "未在已启用源表中匹配到对应表：请先到数据接入接入并启用，或人工创建对象。",
                    "suggestions": [{"kind": "open_editor"}], **ai}
        # 查找 / 兜底（统一版修正：剥离「查找/搜索/找」等引导词，避免「查找物料」匹配不到对象名）
        objs = self.store.list_objects()
        kw = re.sub(r"^(查找|搜索|查询|找|查)\s*", "", query).strip() or query
        matched = []
        for o in objs:
            if kw in o["name"]:
                matched.append(o)
        suggestions = [{"kind": "open_object", "object_id": o["id"],
                        "label": f"{o['name']} · {self._status_of(o)}"} for o in matched[:5]]
        if not matched:
            return {"reply": "未找到匹配对象；可按对象名/属性名/表名筛选，或新建对象。",
                    "suggestions": suggestions, **ai}
        return {"reply": f"找到 {len(matched)} 个相关对象。", "suggestions": suggestions, **ai}

    def _assistant_draft(self, query: str, context: dict, ai: dict) -> dict:
        if any(k in query for k in ("发布", "停用")):
            return {"reply": "发布/停用须人工在详情确认，AI 不执行。", "suggestions": [], **ai}
        if any(k in query for k in ("推荐", "补齐", "建议", "工厂", "描述", "表", "属性", "字段")):
            catalog = self.catalog()
            main_id = context.get("main_table_id")
            joined = set(context.get("joined_table_ids") or [])
            used_attrs = set(context.get("attribute_names") or [])
            sid = context.get("source_id")
            suggestions = []
            for s in catalog["sources"]:
                if sid and s["id"] != sid:
                    continue
                for t in s["tables"]:
                    if not t["usable"] or t["id"] == main_id or t["id"] in joined:
                        continue
                    suggestions.append({"kind": "append_join", "table_id": t["id"],
                                        "table_name": t["table_name"],
                                        "key_labels": [k["label"] for k in t["key_fields"]],
                                        "fields": [{"pos": f["pos"], "label": f["label"] or f["raw"]}
                                                   for f in t["fields"]]})
            # 未使用字段补属性
            for s in catalog["sources"]:
                if sid and s["id"] != sid:
                    continue
                for t in s["tables"]:
                    if t["id"] != main_id and t["id"] not in joined:
                        continue
                    for f in t["fields"]:
                        label = f["label"] or f["raw"]
                        if label and label not in used_attrs:
                            suggestions.append({"kind": "append_attr", "name": label,
                                                "table_id": t["id"], "pos": f["pos"], "field": f["raw"]})
            if not suggestions:
                return {"reply": "当前草稿无可追加的同源表或字段。", "suggestions": [], **ai}
            return {"reply": "仅补空白项，不覆盖人工填写；采纳前不会修改草稿。",
                    "suggestions": suggestions, **ai}
        return {"reply": "继承派生提示：可勾选父属性，再追加同源表并补齐扩展键与粒度；其余操作须人工确认。",
                "suggestions": [], **ai}
