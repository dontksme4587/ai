# -*- coding: utf-8 -*-
"""
阶段一数据接入业务逻辑（契约 api-v1 第 4 节）。
无外部依赖：仅标准库 + reuse/ 复用模块。
"""
import base64
import hashlib
import json
import secrets
from datetime import datetime
from pathlib import Path

from reuse import canonical, file_reader, mapping, mapping_rules, rows
from reuse.mapping_rules import ROLES, auto_map, auto_entry, key_fields, mapping_status_of


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, details: dict = None):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.details = details or {}


def _fr(exc: file_reader.FileReadError) -> ApiError:
    return ApiError(400, exc.code, exc.message)


def now_str() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def new_id(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(4)}"


class Engine:
    def __init__(self, store, data_dir: str, site_dir: str, build: str):
        self.store = store
        self.data_dir = Path(data_dir)
        self.site_dir = Path(site_dir)
        self.build = build

    # ------------------------------------------------------------ 基础校验
    def _parse_upload(self, body: dict) -> dict:
        file_name = str(body.get("file_name") or "")
        content = body.get("content_base64") or ""
        ext = Path(file_name).suffix.lower()
        if ext not in (".xlsx", ".csv"):
            raise ApiError(400, "UNSUPPORTED_FILE", "仅支持 .xlsx / .csv 文件")
        try:
            raw = base64.b64decode(content, validate=True)
        except Exception:
            raise ApiError(400, "BAD_FILE", "文件内容 base64 解析失败")
        if len(raw) == 0:
            raise ApiError(400, "EMPTY_FILE", "文件为空")
        if len(raw) > 8 * 1024 * 1024:
            raise ApiError(413, "FILE_TOO_LARGE", "原文件超过 8MB 上限")
        return {"raw": raw, "ext": ext, "fmt": "xlsx" if ext == ".xlsx" else "csv",
                "size": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
                "file_name": file_name}

    def _parse_sheet(self, up: dict, sheet_index: int, header_row: int) -> dict:
        if up["fmt"] == "xlsx":
            return file_reader.read_xlsx(up["raw"], sheet_index, header_row)
        return file_reader.read_csv(up["raw"], header_row)

    # ------------------------------------------------------------ 健康/能力
    def health(self) -> dict:
        return {"status": "ok", "service": "brain-object-phase2", "api_version": "api-v2",
                "ingest_api": "api-v1", "phase": "阶段二", "data_scope": "local_import",
                "store": "sqlite", "build": self.build, "time": now_str()}

    def capabilities(self) -> dict:
        return {"phase": "阶段二", "api_version": "api-v2", "ingest_api": "api-v1",
                "available": ["SAP 连接保存、来源业务域、源表引入与手动同步", "本机文件接入", "多工作表 XLSX", "独立 CSV", "工作表与标题行选择",
                               "自动解析与字段映射", "人工修正字段", "单表/批量启用与停用",
                               "手动同步/重新选取文件", "新旧版本保留与历史回放", "新会话从服务端回读",
                               "数据对象管理（同源多表、草稿/发布/停用、继承/复制派生、版本历史）",
                              "业务对象管理（映射、发布、停用）", "指标与业务模型管理",
                              "图谱浏览与管理", "已发布图谱库存查询（本地规则、直接求和）"],
                "not_implemented": ["其他来源（数据库与数据仓库/除 SAP 外的企业业务系统/API 与消息流/协同文档与知识库/网页与其他）",
                                    "定时调度（仅手动同步）", "AI 大模型建议（仅规则交互）",
                                    "本机文件范围筛选", "引用影响分析（未接引用服务）",
                                    "跨模块下游业务消费", "删除来源/对象"]}

    # ------------------------------------------------------------ 预览
    def preview(self, body: dict) -> dict:
        up = self._parse_upload(body)
        req_sheets = body.get("sheets") or []
        req_by_idx = {s.get("sheet_index"): s for s in req_sheets}
        out_sheets = []

        if up["fmt"] == "xlsx":
            try:
                sheets = file_reader.list_xlsx_sheets(up["raw"])
            except file_reader.FileReadError as e:
                raise _fr(e)
            if not sheets:
                raise ApiError(400, "NO_SHEETS", "工作簿无工作表")
            chosen = [s for s in sheets if not req_sheets or s["sheet_index"] in req_by_idx]
            for s in chosen:
                try:
                    grid = file_reader.read_xlsx_grid(up["raw"], s["sheet_index"])["grid"]
                    auto = file_reader.detect_auto_header(grid)
                    hr_req = req_by_idx.get(s["sheet_index"], {}).get("header_row")
                    hr = hr_req or auto["auto_header_row"]
                    header = file_reader._extract_header(grid, hr)
                    body_rows = file_reader._drop_blank_rows(grid[hr:])
                    if not body_rows:
                        raise file_reader.FileReadError("BAD_HEADER_ROW", "标题行之下无数据行")
                except file_reader.FileReadError as e:
                    raise _fr(e)
                out_sheets.append(self._preview_sheet(s["sheet_index"], s["sheet_name"],
                                                     header, body_rows, hr, auto["candidates"]))
        else:
            try:
                pr = file_reader.read_csv(up["raw"], 1)
            except file_reader.FileReadError as e:
                raise _fr(e)
            stem = Path(up["file_name"]).stem
            out_sheets.append(self._preview_sheet(0, "", pr["header"], pr["body"], 1, [1],
                                                 table_name=stem))

        return {"file_name": up["file_name"], "file_format": up["fmt"], "size": up["size"],
                "raw_sha256": up["sha256"],
                "suggested_source_name": Path(up["file_name"]).stem,
                "sheets": out_sheets, "warnings": []}

    def _preview_sheet(self, sheet_index, sheet_name, header, body_rows, header_row,
                       candidates, table_name=None) -> dict:
        mapping = auto_map(header)
        columns = [{k: m[k] for k in ("pos", "raw", "label", "role", "status", "note")}
                   for m in mapping]
        key_pos = [m["pos"] for m in mapping if m["role"] == "关联键"]
        estimate = sum(1 for r in body_rows
                       if all(str(r[i]).strip() if i < len(r) else "" for i in key_pos))
        return {"sheet_index": sheet_index, "sheet_name": sheet_name,
                "table_name": table_name or sheet_name, "total_rows": len(body_rows),
                "auto_header_row": header_row, "header_row": header_row,
                "header_candidates": candidates, "columns": columns,
                "sample_rows": [list(r) for r in body_rows[:5]],
                "data_rows": len(body_rows), "valid_rows_estimate": estimate, "warnings": []}

    # ------------------------------------------------------------ 创建来源
    def create_source(self, body: dict, *, sap_scope=None, sap_config=None, sap_source_id=None, sap_selection=None) -> dict:
        name = str(body.get("name") or "").strip()
        if not name:
            raise ApiError(400, "BAD_REQUEST", "来源名称不能为空")
        kind = body.get("kind")
        if kind != ("SAP" if sap_scope else "本机文件"):
            raise ApiError(400, "KIND_NOT_SUPPORTED", "请使用来源对应的接入入口")
        tables = body.get("tables") or []
        if not isinstance(tables, list) or not tables:
            raise ApiError(400, "BAD_REQUEST", "至少选择一张源表")
        up = self._parse_upload(body)

        seen = set()
        for t in tables:
            si = t.get("sheet_index")
            if not isinstance(si, int):
                raise ApiError(400, "BAD_REQUEST", "sheet_index 非法")
            if si in seen:
                raise ApiError(400, "BAD_REQUEST", "同一工作表重复接入")
            seen.add(si)

        parsed = []
        for t in tables:
            si = t["sheet_index"]
            hr = t.get("header_row")
            if up["fmt"] == "csv" and si != 0:
                raise ApiError(400, "BAD_SHEET", "CSV 仅能选择第 1 张工作表（sheet_index=0）")
            try:
                if hr is None:
                    if up["fmt"] == "xlsx":
                        grid = file_reader.read_xlsx_grid(up["raw"], si)["grid"]
                        auto = file_reader.detect_auto_header(grid)
                        hr = auto["auto_header_row"]
                    else:
                        hr = 1
                pr = self._parse_sheet(up, si, hr)
            except file_reader.FileReadError as e:
                raise _fr(e)
            header, body_rows = pr["header"], pr["body"]
            mapping = auto_map(header)
            res = rows.classify(canonical.unique_header(header), body_rows, mapping, hr)
            counts = res["counts"]
            if counts["total_rows"] == 0 or counts["valid_rows"] == 0:
                raise ApiError(422, "NO_VALID_ROWS",
                               f"工作表「{pr['sheet_name'] or t.get('table_name')}」无有效行"
                               f"（有效 {counts['valid_rows']} / 共 {counts['total_rows']}），整单拒绝",
                               {"sheet_name": pr["sheet_name"],
                                "table_name": t.get("table_name") or pr["sheet_name"],
                                "key_fields": key_fields(mapping)})
            parsed.append({"table_req": t, "pr": pr, "header": header, "body": body_rows,
                           "mapping": mapping, "res": res, "counts": counts, "header_row": hr})

        sid = sap_source_id or new_id("s")
        now = now_str()
        if not sap_source_id:
            self.store.insert_source({"id": sid, "name": name, "kind": kind,
                                  "description": str(body.get("description") or ""),
                                  "created_at": now, "updated_at": now})

        summaries = []
        for i, p in enumerate(parsed):
            tid = new_id("t")
            label = "v1"
            version_no = 1
            header = p["header"]
            rows_path = f"rows/{tid}/{label}.json"
            structure_sha = canonical.structure_signature(p["header_row"], header)
            content_sha = canonical.content_signature(p["body"], header)
            v = {"id": new_id("v"), "table_id": tid, "version_no": version_no,
                 "version_label": label, "status": "usable", "raw_sha256": up["sha256"],
                 "structure_sha256": structure_sha, "content_sha256": content_sha,
                 "file_name": up["file_name"], "sheet_name": p["pr"]["sheet_name"],
                 "sheet_index": p["pr"].get("sheet_index", 0),
                 "header_row": p["header_row"], "columns": header,
                 "mapping_version": "m1", "mapping_snapshot": p["mapping"],
                 "total_rows": p["counts"]["total_rows"], "valid_rows": p["counts"]["valid_rows"],
                 "bad_rows": p["counts"]["bad_rows"],
                 "duplicate_rows": p["counts"]["duplicate_rows"],
                 "conflict_rows": p["counts"]["conflict_rows"], "alerts": self._first_alerts(),
                 "rows_path": rows_path, "created_at": now, "note": ""}
            self.store.insert_version(v)

            req = p["table_req"]
            table_name = req.get("table_name") or p["pr"]["sheet_name"] or Path(up["file_name"]).stem
            origin = f"{up['file_name']} / {p['pr']['sheet_name'] or Path(up['file_name']).stem}"
            if sap_scope:
                origin = (f"SAP {sap_config['sid']} / {sap_config['client']} / {table_name}"
                          f" · {sap_config['ashost']} · 实例 {sap_config['sysnr']}")
            self.store.insert_table({
                "id": tid, "source_id": sid, "table_name": table_name, "origin": origin,
                "file_name": up["file_name"], "file_format": up["fmt"],
                "sheet_name": p["pr"]["sheet_name"], "sheet_index": v["sheet_index"],
                "sap_selection": sap_selection, "header_row": p["header_row"], "enabled": 0, "mapping": p["mapping"],
                "mapping_version": "m1", "mapping_status": mapping_status_of(p["mapping"]),
                "current_version": label, "pending_version": None,
                "range_mode": sap_scope or "全量", "sync_mode": "手动", "created_at": now,
                "updated_at": now, "last_sync_at": None})
            self._save_blob(up)
            self._save_rows(tid, label, header, p["mapping"], p["res"])
            summaries.append(self._summary(self.store.get_table(tid), name))

        src = self.store.get_source(sid)
        return {"source": {"id": sid, "name": name, "kind": kind,
                           "description": str(body.get("description") or ""),
                           "created_at": now, "table_count": len(summaries),
                           "enabled_count": 0,
                           "pending_count": sum(1 for s in summaries if s["mapping_status"] == "pending")},
                "tables": summaries,
                "notice": f"已接入 {len(summaries)} 张源表，全部默认未启用；可在画布逐表确认字段后启用"}

    # ------------------------------------------------------------ 来源/表列表
    def list_sources(self) -> dict:
        sources = self.store.list_sources()
        tables = self.store.list_tables()
        by_src = {}
        for t in tables:
            by_src.setdefault(t["source_id"], []).append(t)
        out = []
        for s in sources:
            ts = by_src.get(s["id"], [])
            out.append({"id": s["id"], "name": s["name"], "kind": s["kind"],
                        "description": s.get("description", ""), "created_at": s["created_at"],
                        "table_count": len(ts),
                        "enabled_count": sum(1 for x in ts if x["enabled"]),
                        "pending_count": sum(1 for x in ts
                                             if x["mapping_status"] == "pending" or x.get("pending_version"))})
        return {"sources": out,
                "totals": {"sources": len(out), "tables": len(tables),
                           "enabled": sum(1 for t in tables if t["enabled"]),
                           "pending": sum(1 for t in tables
                                          if t["mapping_status"] == "pending" or t.get("pending_version"))}}

    def list_tables(self, source_id=None) -> dict:
        tables = self.store.list_tables()
        if source_id:
            tables = [t for t in tables if t["source_id"] == source_id]
        names = {s["id"]: s["name"] for s in self.store.list_sources()}
        summaries = [self._summary(t, names.get(t["source_id"], "")) for t in tables]
        return {"tables": summaries, "total": len(summaries)}

    # ------------------------------------------------------------ 汇总/详情
    def _summary(self, t: dict, source_name: str) -> dict:
        mapping = t["mapping"] or []
        pending_fields = sum(1 for m in mapping if not m.get("label"))
        key_count = sum(1 for m in mapping if m.get("role") == "关联键")
        current_status = None
        if t.get("current_version"):
            v = self.store.get_version(t["id"], t["current_version"])
            current_status = v["status"] if v else None
        return {"id": t["id"], "source_id": t["source_id"], "source_name": source_name,
                "table_name": t["table_name"], "origin": t["origin"],
                "file_name": t["file_name"], "file_format": t["file_format"],
                "sheet_name": t["sheet_name"], "sheet_index": t["sheet_index"],
                "header_row": t["header_row"], "enabled": bool(t["enabled"]),
                "mapping_status": t["mapping_status"], "pending_fields": pending_fields,
                "field_count": len(mapping), "key_field_count": key_count,
                "mapping_version": t["mapping_version"],
                "current_version": t.get("current_version"), "current_status": current_status,
                "pending_version": t.get("pending_version"),
                "version_count": len(self.store.list_versions(t["id"])),
                "range": t["range_mode"], "sync": t["sync_mode"],
                "created_at": t["created_at"], "updated_at": t["updated_at"],
                "last_sync_at": t.get("last_sync_at")}

    def _working(self, t: dict):
        if t.get("pending_version"):
            v = self.store.get_version(t["id"], t["pending_version"])
            return v, t["mapping"], (v["columns"] if v else [])
        v = self.store.get_version(t["id"], t["current_version"]) if t.get("current_version") else None
        # 负责人集成修正：可编辑映射以表当前 mapping 为准。旧实现取当前版本 mapping_snapshot（落库时的旧快照），
        # 导致保存人工修正后 GET 详情/再次保存仍回退到旧快照（新会话回读不到人工修正）。
        return v, t["mapping"], (v["columns"] if v else [])

    def get_table_detail(self, tid: str) -> dict:
        t = self.store.get_table(tid)
        if not t:
            raise ApiError(404, "NOT_FOUND_TABLE", "源表不存在")
        src = self.store.get_source(t["source_id"])
        version, mapping, columns = self._working(t)
        versions = [self._version_obj(v) for v in self.store.list_versions(tid)]
        sample_rows = self._sample_rows(tid, version)
        process = self._process(t, version)
        blob = self.data_dir / "blobs"
        size = 0
        if version:
            f = blob / f"{version['raw_sha256']}{Path(version['file_name']).suffix.lower()}"
            if f.is_file():
                size = f.stat().st_size
        detail = {"table": self._summary(t, src["name"] if src else ""),
                   "source": {"id": t["source_id"], "name": src["name"] if src else "",
                              "kind": src["kind"] if src else ""},
                   "columns": columns, "mapping": mapping,
                   "mapping_version": t["mapping_version"], "mapping_status": t["mapping_status"],
                   "mapping_saved": True,
                   "current_version_detail": self._version_obj(version) if version else None,
                   "pending_version_detail": None,
                   "versions": versions, "sample_rows": sample_rows, "process": process,
                   "file": {"name": t["file_name"], "format": t["file_format"],
                            "raw_sha256": version["raw_sha256"] if version else None, "size": size},
                   "unsupported": self.capabilities()["not_implemented"]}
        if t.get("pending_version"):
            pv = self.store.get_version(tid, t["pending_version"])
            detail["pending_version_detail"] = self._version_obj(pv) if pv else None
        return detail

    def _version_obj(self, v: dict) -> dict:
        if not v:
            return None
        return {"version_label": v["version_label"], "version_no": v["version_no"],
                "status": v["status"], "created_at": v["created_at"],
                "file_name": v["file_name"], "sheet_name": v["sheet_name"],
                "sheet_index": v["sheet_index"], "header_row": v["header_row"],
                "columns": v["columns"], "mapping_version": v["mapping_version"],
                "mapping_snapshot": v["mapping_snapshot"], "raw_sha256": v["raw_sha256"],
                "structure_sha256": v["structure_sha256"], "content_sha256": v["content_sha256"],
                "counts": {"total_rows": v["total_rows"], "valid_rows": v["valid_rows"],
                           "bad_rows": v["bad_rows"], "duplicate_rows": v["duplicate_rows"],
                           "conflict_rows": v["conflict_rows"]},
                "alerts": v["alerts"], "rows_path": v["rows_path"], "note": v.get("note", "")}

    def _sample_rows(self, tid: str, version: dict) -> list:
        if not version:
            return []
        try:
            data = json.loads((self.data_dir / version["rows_path"]).read_text(encoding="utf-8"))
            unique = canonical.unique_header(version["columns"])
            out = []
            for row in data["rows"][:5]:
                cu = row["cells"]
                cells_list = [cu.get(unique[i], "") for i in range(len(version["columns"]))]
                # cells 按原名兼容；重名列同名会碰撞，按列位置区分请用 cells_list（负责人集成修正）
                cells_out = {version["columns"][i]: cells_list[i] for i in range(len(version["columns"]))}
                out.append({"row_no": row["row_no"], "cells": cells_out, "cells_list": cells_list})
            return out
        except (OSError, json.JSONDecodeError, KeyError):
            return []

    def _process(self, t: dict, version: dict) -> dict:
        mapping = t["mapping"] or []
        total = len(mapping)
        identified = sum(1 for m in mapping if m.get("label"))
        auto_n = sum(1 for m in mapping if m.get("status") == "auto")
        manual_n = sum(1 for m in mapping if m.get("status") == "manual")
        pending_n = total - identified
        cols = version["columns"] if version else []
        if version:
            row_range = f"全量；数据行 第 {version['header_row'] + 1}–" \
                        f"{version['header_row'] + version['total_rows']} 行，共 {version['total_rows']} 行（本批不支持筛选）"
            out_basis = (f"当前版本 {version['version_label']}；有效 {version['valid_rows']} / "
                         f"坏行 {version['bad_rows']} / 重复 {version['duplicate_rows']} / "
                         f"冲突 {version['conflict_rows']}；明细 {version['rows_path']}")
        else:
            row_range = "全量（本批不支持筛选）"
            out_basis = "当前无可用版本"
        warn = t["mapping_status"] == "pending" or bool(t.get("pending_version"))
        steps = [
            {"key": "source", "title": "数据源连通", "status": "done",
             "basis": f"本机文件：{t['file_name']} · {self._blob_size(version)} 字节 · "
                      f"raw_sha256 前12位 {(version['raw_sha256'][:12] if version else '…')}…（浏览器上传内容，服务端解析）"},
            {"key": "table", "title": "源表识别", "status": "done",
             "basis": f"工作表「{t['sheet_name']}」（第 {t['sheet_index'] + 1} 张）；稳定标识：来源ID + 工作表序号"},
            {"key": "structure", "title": "源表结构识别", "status": "done",
             "basis": f"标题行 {t['header_row']}（自动识别为第 {t['header_row']} 行 / 人工指定）；"
                      f"识别 {len(cols)} 列：{', '.join(cols)}；重名列按列位置区分"},
            {"key": "range", "title": "默认读取范围", "status": "done", "basis": row_range},
            {"key": "mapping", "title": "字段映射", "status": "warn" if warn else "done",
             "basis": f"{t['mapping_version']}；已识别 {identified}/{total} 字段"
                      f"（自动 {auto_n}、人工 {manual_n}）；待确认 {pending_n}"},
            {"key": "output", "title": "输出解析结果", "status": "warn" if warn else "done",
             "basis": out_basis},
        ]
        if self.store.get_source(t['source_id'])['kind'] == 'SAP':
            steps[0]['basis'] = t['origin'] + ' · RFC 字段定义'
            steps[1]['basis'] = t['origin']
            steps[2]['basis'] = f"已选 {len(cols)} 列：" + ", ".join(cols)
            steps[3]['basis'] = t['range_mode']
            if t['file_format']=='sap_metadata':
                steps[-1]['basis']='仅保存字段配置，不读取业务记录。'
        return {"steps": steps,
                "truth_note": "以上依据来自服务端真实解析与 SQLite 记录；未接模型、未接引用服务。"}

    def _blob_size(self, version: dict) -> int:
        if not version:
            return 0
        f = self.data_dir / "blobs" / f"{version['raw_sha256']}{Path(version['file_name']).suffix.lower()}"
        return f.stat().st_size if f.is_file() else 0

    # ------------------------------------------------------------ 映射保存
    def put_mapping(self, tid: str, body: dict) -> dict:
        t = self.store.get_table(tid)
        if not t:
            raise ApiError(404, "NOT_FOUND_TABLE", "源表不存在")
        _v, old_mapping, _cols = self._working(t)
        fields = body.get("fields") or []
        old_pos = [m["pos"] for m in old_mapping]
        req_pos = [f.get("pos") for f in fields]
        if not fields or set(req_pos) != set(old_pos) or len(set(req_pos)) != len(req_pos):
            raise ApiError(400, "BAD_REQUEST", "字段映射必须覆盖当前全部列且 pos 不重复")

        new_mapping = []
        for f in fields:
            pos = f["pos"]
            existing = next(m for m in old_mapping if m["pos"] == pos)
            label = str(f.get("label") or "").strip()
            role = f.get("role")
            if role not in ROLES:
                raise ApiError(400, "BAD_REQUEST", f"字段角色非法：{role}")
            if len(label) > 50:
                raise ApiError(400, "BAD_REQUEST", "识别名称不能超过 50 字")
            modified = (label != existing["label"]) or (role != existing["role"])
            if label == "":
                status, manual = "pending", False
            elif modified:
                status, manual = "manual", True
            else:
                status, manual = existing["status"], existing["manual"]
            new_mapping.append({"pos": pos, "raw": existing["raw"], "label": label,
                                 "role": role, "status": status, "manual": manual,
                                 "note": existing.get("note", "")})

        mstatus = mapping_status_of(new_mapping)
        old_n = int((t["mapping_version"] or "m0")[1:])
        new_mv = f"m{old_n + 1}"
        update = {"mapping": new_mapping, "mapping_version": new_mv, "mapping_status": mstatus,
                  "updated_at": now_str()}

        cur = self.store.get_version(tid, t["current_version"]) if t.get("current_version") else None
        recalc_note = ""
        if not t.get("pending_version") and cur and cur["status"] == "usable":
            suffix = Path(cur["file_name"]).suffix.lower()
            blob = self.data_dir / "blobs" / f"{cur['raw_sha256']}{suffix}"
            if blob.is_file():
                raw = blob.read_bytes()
                up0 = {"raw": raw, "ext": suffix, "fmt": "xlsx" if suffix == ".xlsx" else "csv"}
                try:
                    pr0 = self._parse_sheet(up0, int(cur.get("sheet_index") or 0), int(cur["header_row"]))
                except file_reader.FileReadError as e:
                    raise _fr(e)
                res0 = rows.classify(canonical.unique_header(cur["columns"]), pr0["body"],
                                     new_mapping, int(cur["header_row"]))
                c0 = res0["counts"]
                if c0["total_rows"] == 0 or c0["valid_rows"] == 0:
                    kf = key_fields(new_mapping)
                    raise ApiError(422, "NO_VALID_ROWS",
                                   f"映射保存后无有效行（有效 {c0['valid_rows']} / 共 {c0['total_rows']} 行；"
                                   f"关联键：{', '.join(kf)}）。原映射与版本 {cur['version_label']} 保留。",
                                   {"total_rows": c0["total_rows"], "valid_rows": c0["valid_rows"],
                                    "bad_rows": c0["bad_rows"], "duplicate_rows": c0["duplicate_rows"],
                                    "conflict_rows": c0["conflict_rows"], "key_fields": kf})
                self._save_rows(tid, cur["version_label"], cur["columns"], new_mapping, res0)
                self.store.update_version(cur["id"], {
                    "mapping_version": new_mv, "mapping_snapshot": new_mapping,
                    "total_rows": c0["total_rows"], "valid_rows": c0["valid_rows"],
                    "bad_rows": c0["bad_rows"], "duplicate_rows": c0["duplicate_rows"],
                    "conflict_rows": c0["conflict_rows"]})
                recalc_note = (f"；已按新映射重算当前版本 {cur['version_label']} 快照："
                               f"有效 {c0['valid_rows']} / 共 {c0['total_rows']} 行，"
                               f"冲突 {c0['conflict_rows']}，重复 {c0['duplicate_rows']}，坏行 {c0['bad_rows']}")
            else:
                recalc_note = "；原始文件缺失，未重算当前版本快照（仅保存映射）"

        notice = ""
        if t.get("pending_version"):
            has_key = any(m["role"] == "关联键" for m in new_mapping)
            if mstatus == "complete" and has_key:
                pv = self.store.get_version(tid, t["pending_version"])
                # 负责人集成修正：待确认版本无有效行时不得提升为可用版本（无有效行/缺必要键不能产生可用版本）
                if pv and pv["valid_rows"] > 0 and pv["total_rows"] > 0:
                    self.store.update_version(pv["id"], {"status": "usable",
                                                        "mapping_snapshot": new_mapping})
                    update["current_version"] = pv["version_label"]
                    update["pending_version"] = None
                    notice = f"新结构版本 {pv['version_label']} 已可用；源表仍为停用，请手动启用"
                else:
                    notice = (f"待确认版本未提升：该版本无有效行（有效 {pv['valid_rows'] if pv else 0} / "
                              f"共 {pv['total_rows'] if pv else 0} 行），不产生可用版本")
            else:
                reasons = []
                if mstatus != "complete":
                    reasons.append("仍有字段待确认")
                if not has_key:
                    reasons.append("缺少关联键字段")
                notice = "待确认版本未提升：" + "；".join(reasons)
        else:
            notice = f"映射已保存（{new_mv}）"

        notice = notice + recalc_note
        self.store.update_table(tid, update)
        detail = self.get_table_detail(tid)
        detail["notice"] = notice
        return detail

    # ------------------------------------------------------------ 启停
    def delete_tables(self, body: dict) -> dict:
        ids = body.get("ids") if isinstance(body, dict) else None
        if not isinstance(ids, list) or not ids:
            raise ApiError(400, "BAD_REQUEST", "请至少选择一张源表")
        results = []
        for tid in dict.fromkeys(str(x) for x in ids if str(x).strip()):
            t = self.store.get_table(tid)
            if not t:
                results.append({"id": tid, "ok": False, "code": "NOT_FOUND_TABLE", "message": "源表不存在"})
                continue
            refs = self.store.table_references(tid)
            if refs:
                names = "、".join(f"{x['kind']} {x['name']}" for x in refs[:5])
                results.append({"id": tid, "table_name": t["table_name"], "ok": False,
                                "code": "TABLE_REFERENCED", "message": f"源表已被引用，不能删除：{names}",
                                "references": refs})
                continue
            self.store.delete_table(tid)
            results.append({"id": tid, "table_name": t["table_name"], "ok": True,
                            "code": None, "message": "源表及其版本记录已删除"})
        return {"results": results,
                "summary": {"requested": len(ids), "deleted": sum(1 for x in results if x.get("ok")),
                            "blocked": sum(1 for x in results if not x.get("ok"))}}
    def batch_status(self, body: dict) -> dict:
        ids = body.get("ids")
        enabled = body.get("enabled")
        if not isinstance(ids, list) or not ids or enabled is None:
            raise ApiError(400, "BAD_REQUEST", "ids 不能为空且必须指定启用/停用")
        results, blocked, unchanged, ok_n = [], 0, 0, 0
        for tid in ids:
            t = self.store.get_table(tid)
            if not t:
                results.append({"id": tid, "table_name": "", "ok": False, "enabled": False,
                                "changed": False, "code": "NOT_FOUND_TABLE", "message": "源表不存在"})
                blocked += 1
                continue
            if enabled:
                fail = self._enable_fail(t)
                if fail:
                    results.append({"id": tid, "table_name": t["table_name"], "ok": False,
                                    "enabled": False, "changed": False, "code": fail[0],
                                    "message": fail[1]})
                    blocked += 1
                else:
                    already = bool(t["enabled"])
                    self.store.update_table(tid, {"enabled": 1, "updated_at": now_str()})
                    results.append({"id": tid, "table_name": t["table_name"], "ok": True,
                                    "enabled": True, "changed": not already, "code": None,
                                    "message": "已启用（手动同步；未接定时调度）"})
                    if already:
                        unchanged += 1
                    else:
                        ok_n += 1
            else:
                already = bool(t["enabled"])
                if already:
                    self.store.update_table(tid, {"enabled": 0, "updated_at": now_str()})
                results.append({"id": tid, "table_name": t["table_name"], "ok": True,
                                "enabled": False, "changed": already, "code": None,
                                "message": "已停用：停止后续同步，保留映射、历史版本与已存在引用；"
                                           "未接引用服务，无法判断引用影响"})
                if already:
                    ok_n += 1
                else:
                    unchanged += 1
        return {"enabled": bool(enabled), "results": results,
                "summary": {"requested": len(ids), "ok": ok_n, "blocked": blocked,
                            "unchanged": unchanged}}

    def _enable_fail(self, t: dict):
        if t.get("pending_version"):
            return ("PENDING_REVIEW", f"存在待确认新结构 {t['pending_version']}，请先确认字段映射")
        mapping = t["mapping"] or []
        if t["mapping_status"] == "pending":
            pending_raw = [m["raw"] for m in mapping if not m.get("label")]
            return ("MAPPING_PENDING",
                    f"有 {len(pending_raw)} 个字段待确认（{', '.join(pending_raw)}），请先确认字段")
        if not any(m["role"] == "关联键" for m in mapping):
            return ("NO_KEY_FIELD", "缺少关联键字段，无法启用")
        cur = t.get("current_version")
        if not cur:
            return ("NO_USABLE_VERSION", "无可用版本")
        v = self.store.get_version(t["id"], cur)
        if not v or v["status"] != "usable" or v["valid_rows"] == 0:
            return ("NO_USABLE_VERSION", "无有效可用版本")
        return None

    # ------------------------------------------------------------ 同步
    def sync(self, tid: str, body: dict) -> dict:
        t = self.store.get_table(tid)
        if not t:
            raise ApiError(404, "NOT_FOUND_TABLE", "源表不存在")
        if not t["enabled"]:
            raise ApiError(409, "TABLE_DISABLED", "源表未启用，请先启用后再手动同步")
        if t.get("pending_version"):
            raise ApiError(409, "PENDING_REVIEW",
                           f"存在待确认新结构 {t['pending_version']}，请先确认字段映射")
        if t["mapping_status"] != "complete":
            raise ApiError(409, "MAPPING_PENDING", "映射有待确认字段，请先确认字段")

        src = self.store.get_source(t['source_id'])
        if src['kind'] == 'SAP':
            raise ApiError(409,'SAP_METADATA','SAP 仅配置字段，不同步业务记录。')
        up = self._parse_upload(body)
        header_row = body.get("header_row") or t["header_row"]
        if up["fmt"] == "xlsx":
            try:
                sheets = file_reader.list_xlsx_sheets(up["raw"])
            except file_reader.FileReadError as e:
                raise _fr(e)
            target = next((s for s in sheets if s["sheet_name"] == t["sheet_name"]), None)
            if not target:
                target = next((s for s in sheets if s["sheet_index"] == t["sheet_index"]), None)
            if not target:
                raise ApiError(400, "BAD_SHEET", "文件中找不到原工作表")
            try:
                pr = file_reader.read_xlsx(up["raw"], target["sheet_index"], header_row)
            except file_reader.FileReadError as e:
                raise _fr(e)
        else:
            try:
                pr = file_reader.read_csv(up["raw"], header_row)
            except file_reader.FileReadError as e:
                raise _fr(e)

        header, body_rows = pr["header"], pr["body"]
        cur_v = self.store.get_version(tid, t["current_version"])
        if not cur_v:
            raise ApiError(409, "PENDING_REVIEW", "当前无可用版本，无法同步")

        cmp_res = mapping.compare_structure(cur_v["columns"], cur_v["header_row"], header, header_row)
        if cmp_res["blocking"]:
            return self._sync_structure_changed(t, up, pr, header, body_rows, cur_v, cmp_res)

        res = rows.classify(canonical.unique_header(header), body_rows, t["mapping"], header_row)
        counts = res["counts"]
        content_sha = canonical.content_signature(body_rows, header)
        if counts["total_rows"] == 0 or counts["valid_rows"] == 0:
            kf = key_fields(t["mapping"])
            msg = (f"无有效行（有效 {counts['valid_rows']} / 共 {counts['total_rows']} 行；"
                   f"关联键：{', '.join(kf)}）。未产生新版本，原版本 {cur_v['version_label']} 保留。")
            self.store.insert_attempt({
                "id": new_id("a"), "table_id": tid, "attempted_at": now_str(),
                "file_name": up["file_name"], "raw_sha256": up["sha256"],
                "content_sha256": content_sha, "result": "rejected",
                "code": "NO_VALID_ROWS", "message": msg,
                "details": {"total_rows": counts["total_rows"], "valid_rows": counts["valid_rows"],
                             "bad_rows": counts["bad_rows"], "duplicate_rows": counts["duplicate_rows"],
                             "conflict_rows": counts["conflict_rows"], "key_fields": kf}})
            raise ApiError(422, "NO_VALID_ROWS", msg,
                           {"total_rows": counts["total_rows"], "valid_rows": counts["valid_rows"],
                            "bad_rows": counts["bad_rows"], "duplicate_rows": counts["duplicate_rows"],
                            "conflict_rows": counts["conflict_rows"], "key_fields": kf})

        if content_sha == cur_v["content_sha256"]:
            return {"status": "idempotent",
                    "message": f"相同输入（结构与内容一致），幂等命中当前版本 {cur_v['version_label']}，未新增版本",
                    "table": self._summary(self.store.get_table(tid), ""),
                    "version": self._version_obj(cur_v)}

        return self._sync_new_version(t, up, pr, header, body_rows, cur_v, res, counts)

    def _sync_structure_changed(self, t, up, pr, header, body_rows, cur_v, cmp_res) -> dict:
        new_mapping = self._regenerate_mapping(t["mapping"], cur_v["columns"], header)
        res = rows.classify(canonical.unique_header(header), body_rows, new_mapping, pr["header_row"])
        counts = res["counts"]
        if counts["total_rows"] == 0 or counts["valid_rows"] == 0:
            # 负责人集成修正：结构变化且无有效行时整单拒绝，不生成待确认版本，原版本与原表状态保留
            kf = key_fields(new_mapping)
            msg = (f"检测到结构变化，但无有效行（有效 {counts['valid_rows']} / 共 {counts['total_rows']} 行；"
                   f"关联键：{', '.join(kf)}）。未产生新版本，原版本 {cur_v['version_label']} 保留。")
            self.store.insert_attempt({
                "id": new_id("a"), "table_id": t["id"], "attempted_at": now_str(),
                "file_name": up["file_name"], "raw_sha256": up["sha256"],
                "content_sha256": canonical.content_signature(body_rows, header), "result": "rejected",
                "code": "NO_VALID_ROWS", "message": msg,
                "details": {"total_rows": counts["total_rows"], "valid_rows": counts["valid_rows"],
                             "bad_rows": counts["bad_rows"], "duplicate_rows": counts["duplicate_rows"],
                             "conflict_rows": counts["conflict_rows"], "key_fields": kf,
                             "structure_alerts": cmp_res["alerts"]}})
            raise ApiError(422, "NO_VALID_ROWS", msg,
                           {"total_rows": counts["total_rows"], "valid_rows": counts["valid_rows"],
                            "bad_rows": counts["bad_rows"], "duplicate_rows": counts["duplicate_rows"],
                            "conflict_rows": counts["conflict_rows"], "key_fields": kf,
                            "structure_alerts": cmp_res["alerts"]})
        max_no = max(v["version_no"] for v in self.store.list_versions(t["id"]))
        label = f"v{max_no + 1}"
        structure_sha = canonical.structure_signature(pr["header_row"], header)
        content_sha = canonical.content_signature(body_rows, header)
        rows_path = f"rows/{t['id']}/{label}.json"
        v = {"id": new_id("v"), "table_id": t["id"], "version_no": max_no + 1,
             "version_label": label, "status": "pending_review", "raw_sha256": up["sha256"],
             "structure_sha256": structure_sha, "content_sha256": content_sha,
             "file_name": up["file_name"], "sheet_name": pr["sheet_name"],
             "sheet_index": t["sheet_index"], "header_row": pr["header_row"], "columns": header,
             "mapping_version": t["mapping_version"], "mapping_snapshot": new_mapping,
             "total_rows": counts["total_rows"], "valid_rows": counts["valid_rows"],
             "bad_rows": counts["bad_rows"], "duplicate_rows": counts["duplicate_rows"],
             "conflict_rows": counts["conflict_rows"], "alerts": cmp_res["alerts"],
             "rows_path": rows_path, "created_at": now_str(), "note": "结构变化待确认版本"}
        self.store.insert_version(v)
        self._save_blob(up)
        self._save_rows(t["id"], label, header, new_mapping, res)
        self.store.update_table(t["id"], {
            "pending_version": label, "enabled": 0, "mapping": new_mapping,
            "mapping_status": mapping_status_of(new_mapping), "header_row": pr["header_row"],
            "sheet_name": pr["sheet_name"], "file_name": up["file_name"],
            "file_format": up["fmt"], "updated_at": now_str()})
        alerts = cmp_res["alerts"]
        msg = (f"检测到结构变化（改名 {len(alerts['renamed'])}、加列 {len(alerts['added'])}、"
               f"删列 {len(alerts['removed'])}）；已生成待确认版本 {label}，原版本 "
               f"{cur_v['version_label']} 保留；源表已暂停，请确认字段后重新启用")
        return {"status": "structure_changed", "message": msg, "alerts": alerts,
                "table": self._summary(self.store.get_table(t["id"]), ""),
                "version": self._version_obj(v)}

    def _sync_new_version(self, t, up, pr, header, body_rows, cur_v, res, counts) -> dict:
        max_no = max(v["version_no"] for v in self.store.list_versions(t["id"]))
        label = f"v{max_no + 1}"
        unique = canonical.unique_header(header)
        # 取上一可用版本的有效行做 diff（当前 cur_v 即上一可用版本）
        prev_res = self._replay_valid(cur_v)
        diff = rows.diff_against(prev_res, res["valid"], unique)
        structure_sha = canonical.structure_signature(pr["header_row"], header)
        content_sha = canonical.content_signature(body_rows, header)
        rows_path = f"rows/{t['id']}/{label}.json"
        v = {"id": new_id("v"), "table_id": t["id"], "version_no": max_no + 1,
             "version_label": label, "status": "usable", "raw_sha256": up["sha256"],
             "structure_sha256": structure_sha, "content_sha256": content_sha,
             "file_name": up["file_name"], "sheet_name": pr["sheet_name"],
             "sheet_index": t["sheet_index"], "header_row": pr["header_row"], "columns": header,
             "mapping_version": t["mapping_version"], "mapping_snapshot": t["mapping"],
             "total_rows": counts["total_rows"], "valid_rows": counts["valid_rows"],
             "bad_rows": counts["bad_rows"], "duplicate_rows": counts["duplicate_rows"],
             "conflict_rows": counts["conflict_rows"], "alerts": self._first_alerts(),
             "rows_path": rows_path, "created_at": now_str(), "note": ""}
        self.store.insert_version(v)
        self._save_blob(up)
        self._save_rows(t["id"], label, header, t["mapping"], res)
        self.store.update_table(t["id"], {"current_version": label, "last_sync_at": now_str(),
                                           "updated_at": now_str()})
        self.store.insert_attempt({
            "id": new_id("a"), "table_id": t["id"], "attempted_at": now_str(),
            "file_name": up["file_name"], "raw_sha256": up["sha256"],
            "content_sha256": content_sha, "result": "success", "code": "NEW_VERSION",
            "message": f"已生成新版本 {label}", "details": diff["counts"]})
        msg = (f"已生成新版本 {label}（相对 {cur_v['version_label']}：新增 {diff['counts']['added']} / "
               f"删除 {diff['counts']['removed']} / 改值 {diff['counts']['changed']}）")
        return {"status": "new_version", "message": msg, "diff": diff["counts"],
                "table": self._summary(self.store.get_table(t["id"]), ""),
                "version": self._version_obj(v)}

    def _replay_valid(self, version: dict) -> dict:
        """从版本行明细回放有效行（用于版本间 diff），键口径与 rows.classify 一致。"""
        try:
            data = json.loads((self.data_dir / version["rows_path"]).read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError, KeyError):
            return {}
        columns = version["columns"]
        unique = canonical.unique_header(columns)
        mapping = version["mapping_snapshot"] or []
        key_cols = [unique[i] for i, m in enumerate(mapping) if m["role"] == "关联键"]
        valid = {}
        for row in data["rows"]:
            cells_u = row["cells"]  # 行明细按列位唯一键存储
            key = tuple(cells_u.get(k, "") for k in key_cols)
            valid[key] = {"cells": cells_u, "row_no": row["row_no"]}
        return valid

    def _regenerate_mapping(self, old_mapping: list, old_columns: list, new_columns: list) -> list:
        old_by_pos = {m["pos"]: m for m in old_mapping}
        old_name_to_pos = {raw: i for i, raw in enumerate(old_columns)}
        new_mapping: list = [None] * len(new_columns)
        matched_old = set()
        for i, raw in enumerate(new_columns):
            if raw in old_name_to_pos:
                op = old_name_to_pos[raw]
                old = old_by_pos[op]
                new_mapping[i] = {"pos": i, "raw": raw, "label": old["label"],
                                   "role": old["role"], "status": old["status"],
                                   "manual": old["manual"], "note": old.get("note", "")}
                matched_old.add(op)
        unmatched_old = [p for p in sorted(old_by_pos) if p not in matched_old]
        unmatched_new = [i for i, m in enumerate(new_mapping) if m is None]
        for oi, ni in zip(unmatched_old, unmatched_new):
            old = old_by_pos[oi]
            new_mapping[ni] = {"pos": ni, "raw": new_columns[ni], "label": old["label"],
                               "role": old["role"], "status": "auto", "manual": False,
                               "note": f"列名由「{old['raw']}」更改为「{new_columns[ni]}」（按位置沿用原识别名称）"}
        for i, m in enumerate(new_mapping):
            if m is None:
                new_mapping[i] = auto_entry(i, new_columns[i])
        return new_mapping

    # ------------------------------------------------------------ 版本/回放
    def list_versions(self, tid: str) -> dict:
        t = self.store.get_table(tid)
        if not t:
            raise ApiError(404, "NOT_FOUND_TABLE", "源表不存在")
        versions = [self._version_obj(v) for v in self.store.list_versions(tid)]
        return {"table_id": tid, "current_version": t.get("current_version"),
                "pending_version": t.get("pending_version"), "versions": versions}

    def version_rows(self, tid: str, label: str, limit: int) -> dict:
        t = self.store.get_table(tid)
        if not t:
            raise ApiError(404, "NOT_FOUND_TABLE", "源表不存在")
        v = self.store.get_version(tid, label)
        if not v:
            raise ApiError(404, "NOT_FOUND_VERSION", "版本不存在")
        try:
            data = json.loads((self.data_dir / v["rows_path"]).read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError, KeyError) as e:
            raise ApiError(404, "NOT_FOUND_VERSION", f"版本明细缺失：{e}")
        rows_all = data["rows"]
        unique = canonical.unique_header(v["columns"])
        rows_out = []
        for row in rows_all[:limit]:
            cu = row["cells"]
            cells_list = [cu.get(unique[i], "") for i in range(len(v["columns"]))]
            # cells 按原名兼容；重名列同名会碰撞，按列位置区分请用 cells_list（负责人集成修正）
            cells_out = {v["columns"][i]: cells_list[i] for i in range(len(v["columns"]))}
            rows_out.append({"row_no": row["row_no"], "cells": cells_out, "cells_list": cells_list})
        return {"version": self._version_obj(v), "columns": v["columns"],
                "mapping": v["mapping_snapshot"], "rows": rows_out,
                "total_rows": len(rows_all), "truncated": len(rows_all) > limit,
                "note": "历史回放固定该版本列与映射快照"}

    def process(self, tid: str) -> dict:
        t = self.store.get_table(tid)
        if not t:
            raise ApiError(404, "NOT_FOUND_TABLE", "源表不存在")
        version, _m, _c = self._working(t)
        return self._process(t, version)

    # ------------------------------------------------------------ 文件落盘
    def _save_blob(self, up: dict):
        p = self.data_dir / "blobs" / f"{up['sha256']}{up['ext']}"
        if not p.exists():
            p.write_bytes(up["raw"])

    def _save_rows(self, tid: str, label: str, columns: list, snapshot: list, res: dict):
        unique = canonical.unique_header(columns)
        rows_out = []
        for key in res["order"]:
            rec = res["valid"][key]
            # 行明细按列位唯一键存储，避免重名列（如两个「备注」）在字典中同名碰撞
            cells = {unique[i]: rec["cells"][unique[i]] for i in range(len(columns))}
            rows_out.append({"row_no": rec["row_no"], "cells": cells})
        p = self.data_dir / "rows" / tid / f"{label}.json"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps({"version_label": label, "columns": columns,
                                 "mapping_snapshot": snapshot, "rows": rows_out},
                                ensure_ascii=False, indent=1), encoding="utf-8")

    @staticmethod
    def _first_alerts() -> dict:
        return {"added": [], "removed": [], "renamed": [], "order_change": False,
                "header_row_change": None, "blocking": False}

