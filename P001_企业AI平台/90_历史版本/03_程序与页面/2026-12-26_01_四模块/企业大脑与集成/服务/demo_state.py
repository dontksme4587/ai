# -*- coding: utf-8 -*-
"""v4 共享演示状态（内存 + 本地 JSON 文件持久化）与 PG 策略读写封装。
- 除 public.strategy_entries_ztt 的策略发布/启用/修订外，其余数据全部本地内存/JSON 模拟。
- 不调用真实大模型；凭据只在 pg_store 内部读取，绝不写入本模块返回或日志。
"""
import csv
import io
import json
import sys
import threading
from datetime import datetime
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parent
WORK_ROOT = SERVICE_DIR.parent
DATA_DIR = WORK_ROOT / "隔离数据"
DATA_DIR.mkdir(parents=True, exist_ok=True)
RUNTIME_FILE = DATA_DIR / "demo_runtime_state.json"
PG_STORE_DIR = SERVICE_DIR
if str(SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(SERVICE_DIR))

import demo_core as dc  # noqa: E402
import pg_store  # noqa: E402

LOCK = threading.RLock()
DEFAULT_CLOCK = "2026-09-28T10:00:00+08:00"


def _clock_week(iso_clock: str) -> str:
    d = datetime.fromisoformat(iso_clock)
    iso = d.isocalendar()
    return f"{iso.year}-W{iso.week:02d}"


def _default_runtime():
    return {
        "scene": "promo",
        "clock": DEFAULT_CLOCK,
        "round": 1,
        "cobuild_tasks": {},
        "strategy_results": {},
        "policy_v01_runs": {},
        "last_publishes": [],
    }


RUNTIME = _default_runtime()
if RUNTIME_FILE.exists():
    try:
        loaded = json.loads(RUNTIME_FILE.read_text(encoding="utf-8"))
        if isinstance(loaded, dict):
            RUNTIME.update(loaded)
    except Exception:
        pass
dc.STATE["clock"] = RUNTIME["clock"]
dc.STATE["clock_week"] = _clock_week(RUNTIME["clock"])


def save_runtime():
    with LOCK:
        tmp = RUNTIME_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(RUNTIME, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
        tmp.replace(RUNTIME_FILE)


def current_scene():
    with LOCK:
        return RUNTIME["scene"]


def linkage_for(scene=None):
    with LOCK:
        sc = scene or RUNTIME["scene"]
        rnd = RUNTIME["round"]
        clk = RUNTIME["clock"]
    tag = f"{sc}-r{rnd}"
    if sc == "promo":
        p = dc.compute_promo()
        mat, plant, prod = "10000003", "1200", "ZERO 18"
        ws = p.get("planned_start_weeks") or p.get("extra_weeks") or []
        wa = p["arrival_weeks"]
        end45 = int(p["ending"][dc.WEEKS.index("2026-W45")])
        end46 = int(p["ending"][dc.WEEKS.index("2026-W46")])
        end47 = int(p["ending"][dc.WEEKS.index("2026-W47")])
        summary = f"W40–W43 启动（{ws[0] if ws else '—'} 起）、W42–W45 入库（{wa[0] if wa else '—'} 起）、W45 末 {end45} 台、W46 末 {end46} 台、W47 末 {end47} 台"
    else:
        t = dc.compute_trial()
        mat, plant, prod = "10000005", "1100", "ZERO Air 15"
        summary = f"试产确认订单 {t.get('orders_total', 300)} 台、启动周 {', '.join(t.get('start_weeks', []))}、无 W46 促销命中、推荐期末 {t.get('recommended_ending', '—')} 台"
    return {
        "scene": sc, "trace_id": f"tr-ztt-{tag}", "flow_run_id": f"fr-ztt-{tag}",
        "step_id": f"step-{tag}-plan", "operation_id": f"op-ztt-{tag}-001",
        "job_id": f"job-ztt-{tag}-001", "call_id": f"call-ztt-{tag}-001",
        "decision_id": f"dec-ztt-{tag}", "material": mat, "product": prod, "plant": plant,
        "weeks_summary": summary, "clock": clk,
    }


def bootstrap():
    with LOCK:
        sc = RUNTIME["scene"]
        clk = RUNTIME["clock"]
    lk = linkage_for(sc)
    other = linkage_for("trial" if sc == "promo" else "promo")
    is_promo = sc == "promo"
    scene_label = "双十一备料（ZERO 18）" if is_promo else "新品试产（ZERO Air 15）"
    mat = lk["material"]
    plant = lk["plant"]
    prefix = "双十一备料" if is_promo else "ZERO Air 15 试产"
    flow_id = "flow_supply_promo" if is_promo else "flow_supply_trial"
    flow_name = "双十一备料排产联动流程" if is_promo else "新品试产排产联动流程"
    wk_note = "W40–W43 启动口径核对完成，W45 末目标 200 台" if is_promo else "试产按确认订单复核，未命中 W46 促销增量"
    auto_tasks = [
        {
            "key": f"{sc}_stock_watch", "scene": sc,
            "name": f"{prefix}·物料可用库存核查",
            "desc": f"核对工厂 {plant} 物料 {mat} 当前可用库存与需求窗口",
            "target": {"kind": "capability", "refId": "cap_supply_stock", "name": "周计划物料库存查询",
                       "version": "v1", "effect": "read", "idempotent": True,
                       "desc": "查询指定工厂与物料的周计划可用库存（模拟数据）", "resources": ["res_sap_supply"]},
            "params": {"factory": plant, "material": mat},
            "operation_id": lk["operation_id"], "job_id": lk["job_id"], "trace_id": lk["trace_id"],
            "status": "succeeded", "bizResult": "applied", "note": wk_note,
            "trigger_cron_desc": "每周一 08:00（模拟调度）",
        },
        {
            "key": f"{sc}_plan_recalc", "scene": sc,
            "name": f"{prefix}·排产联动流程触发",
            "desc": f"触发{flow_name}并回写本幕联动单号",
            "target": {"kind": "flow", "refId": flow_id, "name": flow_name, "version": "1",
                       "desc": f"{scene_label} 周计划缺口与排产联动流程（模拟执行）", "resources": ["res_sap_supply"]},
            "params": {"material": mat, "plant": plant, "trace_id": lk["trace_id"]},
            "operation_id": f"op-ztt-{sc}-r{RUNTIME['round']}-002",
            "job_id": f"job-ztt-{sc}-r{RUNTIME['round']}-002",
            "trace_id": lk["trace_id"],
            "status": "succeeded", "bizResult": "applied",
            "note": f"关联 flow_run_id={lk['flow_run_id']} · step_id={lk['step_id']}",
            "trigger_cron_desc": "每日 09:30 窗口复核（模拟调度）",
        },
        {
            "key": f"{sc}_gap_calc", "scene": sc,
            "name": f"{prefix}·周计划缺口测算",
            "desc": f"按周测算物料 {mat} 的缺口与到货节奏",
            "target": {"kind": "capability", "refId": "cap_plan_gap_calc", "name": "周计划缺口测算",
                       "version": "v1", "effect": "read", "idempotent": True,
                       "desc": "测算各周需求与库存差值（模拟计算）", "resources": ["res_sap_supply"]},
            "params": {"factory": plant, "material": mat, "week": "2026-W40"},
            "operation_id": f"op-ztt-{sc}-r{RUNTIME['round']}-003",
            "job_id": f"job-ztt-{sc}-r{RUNTIME['round']}-003",
            "trace_id": lk["trace_id"],
            "status": "succeeded", "bizResult": "applied", "note": lk["weeks_summary"],
            "trigger_cron_desc": "每周三 10:00 复算（模拟调度）",
        },
    ]
    return {
        "ok": True, "version": "v4-original-shell", "scene": sc, "scene_label": scene_label,
        "clock": clk, "clock_week": _clock_week(clk), "linkage": lk, "linkage_other_scene": other,
        "auto_tasks": auto_tasks,
    }


def apply_action(body: dict):
    action = body.get("action")
    with LOCK:
        if action == "set_scene":
            sc = body.get("scene")
            if sc not in ("promo", "trial"):
                raise ValueError("scene 只能是 promo 或 trial")
            RUNTIME["scene"] = sc
        elif action == "set_clock":
            raw = str(body.get("clock") or "").strip()
            if not raw:
                raise ValueError("clock 不能为空")
            iso = raw if "+" in raw or raw.endswith("Z") else raw + ":00+08:00"
            if iso.endswith("Z"):
                iso = iso[:-1] + "+00:00"
            dt = datetime.fromisoformat(iso)
            iso_norm = dt.strftime("%Y-%m-%dT%H:%M:%S+08:00") if dt.tzinfo is None else iso
            RUNTIME["clock"] = iso_norm
            dc.STATE["clock"] = iso_norm
            dc.STATE["clock_week"] = _clock_week(iso_norm)
        elif action == "reset_demo":
            # 只重置本地模拟状态，绝不触碰 PG
            RUNTIME["scene"] = "promo"
            RUNTIME["clock"] = DEFAULT_CLOCK
            RUNTIME["round"] = int(RUNTIME.get("round", 1)) + 1
            RUNTIME["cobuild_tasks"] = {}
            RUNTIME["strategy_results"] = {}
            RUNTIME["policy_v01_runs"] = {}
            dc.STATE["clock"] = DEFAULT_CLOCK
            dc.STATE["clock_week"] = _clock_week(DEFAULT_CLOCK)
        else:
            raise ValueError(f"不支持的 action: {action}")
        save_runtime()
    return {"ok": True, "bootstrap": bootstrap()}


def publish_strategy_to_pg(body: dict):
    sc = body.get("scenario") or current_scene()
    if sc not in ("promo", "trial"):
        sc = "promo"
    entry = dc.strategy_entry(sc, "planning")
    payload = dict(entry.get("payload") or {})
    payload["schema_version"] = 2
    payload["publish_channel"] = "v4_original_cobuild"
    payload["publish_tag"] = datetime.now().isoformat(timespec="seconds")
    payload["trace_id"] = linkage_for(sc)["trace_id"]
    custom_text = str(body.get("strategy_text") or "").strip()
    basis_text = entry["strategy"]
    if sc == "promo":
        confirm_line = "【口径确认】双十一备料 A 链路：W40–W43 启动、W42–W45 入库、W45 末备齐 200 台（每周增量启动 50 台，周产能额外上限 50 台/周）。"
    else:
        confirm_line = "【口径确认】新品试产 B 链路：按试产确认订单排产，无 W46 促销增量命中，与双十一备料场景隔离不串用。"
    full_strategy = (custom_text + "\n\n【测算口径正文】\n" + basis_text if custom_text else basis_text) + "\n" + confirm_line
    entry["strategy"] = full_strategy
    if custom_text:
        payload["cobuild_brief"] = custom_text[:4000]
    payload["basis_strategy_text"] = basis_text
    payload["publish_source_note"] = str(body.get("source") or "cobuild_final")
    entry["payload"] = payload
    entry["source"] = "demo_co_create_v4"
    if body.get("title"):
        entry["title"] = str(body["title"])[:80]
    entry["updated_by"] = "demo-planner"
    pub = pg_store.publish(entry)
    row = pub["row"]
    rev = int(row["revision_no"])
    en = pg_store.enable(entry["strategy_id"], rev)
    with LOCK:
        RUNTIME["last_publishes"].append({
            "strategy_id": entry["strategy_id"], "revision_no": rev, "created": pub["created"],
            "scene": row["scene"], "role": row["role"], "at": datetime.now().isoformat(timespec="seconds"),
        })
        RUNTIME["last_publishes"] = RUNTIME["last_publishes"][-20:]
        save_runtime()
    lk_rows = pg_store.lookup(pg_store.APP_SCOPE, row["scene"], row["role"], row["subject_code"], row["plant"], row["vendor"], "2026-10-05")
    matched = any(r["revision_no"] == rev and r["active"] == 1 for r in lk_rows)
    return {
        "ok": True, "strategy_id": entry["strategy_id"], "revision_no": rev,
        "active_revision": en["active_revision"], "created": pub["created"],
        "strategy": row["strategy"], "payload_json": json.dumps(payload, ensure_ascii=False, sort_keys=True),
        "scene": row["scene"], "role": row["role"], "lookup_hit": matched,
        "lookup_active_count": len(lk_rows),
    }


def pg_status():
    try:
        conn = pg_store.connect(readonly=True)
        try:
            with conn.cursor() as cur:
                cur.execute("select count(*), coalesce(sum(case when active=1 and is_deleted=0 then 1 else 0 end),0) from public.strategy_entries_ztt where app_scope=%s", (pg_store.APP_SCOPE,))
                total, active = cur.fetchone()
                cur.execute("select current_database()")
                db = cur.fetchone()[0]
            return {"reachable": True, "total_count": int(total), "active_count": int(active), "database": db}
        finally:
            conn.close()
    except Exception as e:
        return {"reachable": False, "error": str(e), "total_count": None, "active_count": None, "database": pg_store.DBNAME}


def pg_lookup():
    try:
        conn = pg_store.connect(readonly=True)
        try:
            with conn.cursor() as cur:
                cur.execute("select strategy_id, revision_no, scene, role, subject_code, plant, updated_at, strategy, payload_json "
                            "from public.strategy_entries_ztt where app_scope=%s and active=1 and is_deleted=0 order by scene, role, revision_no",
                            (pg_store.APP_SCOPE,))
                rows = []
                for r in cur.fetchall():
                    pj = r[8]
                    json.loads(pj)  # 校验可解析 JSON 文本
                    rows.append({
                        "strategy_id": r[0], "revision_no": r[1], "scene": r[2], "role": r[3],
                        "subject_code": r[4], "plant": r[5], "updated_at": r[6].isoformat() if hasattr(r[6], "isoformat") else str(r[6]),
                        "strategy": r[7], "payload_json": pj,
                    })
            return {"ok": True, "rows": rows}
        finally:
            conn.close()
    except Exception as e:
        return {"ok": False, "error": str(e)}


# ---------------- 画像实体（纯产销主数据与测算指标） ----------------
_CACHE = {"xlsx_rows": None, "entities": {}}


def _load_dict_sample():
    if _CACHE["xlsx_rows"] is not None:
        return _CACHE["xlsx_rows"]
    sys.path.insert(0, r"C:\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_业务建模与知识图谱七菜单_v1.2\服务")
    from reuse import file_reader
    raw = (WORK_ROOT.parent / "00-基线" / "雷神产销协同工作台数据字典及演示样本.xlsx").read_bytes()
    tables = {}
    for idx in (1, 10, 6, 7, 13):
        grid = file_reader.read_xlsx_grid(raw, idx)["grid"]
        # 字段定义在首个“字段名”表头之后
        header_i = next(i for i, r in enumerate(grid) if r and r[0] == "字段名")
        fields = []
        for r in grid[header_i + 1:]:
            if not r or not r[0]:
                break
            if r[0] == "字段名":
                continue
            fields.append(str(r[0]))
        demo_i = next(i for i, r in enumerate(grid) if r and str(r[0]).startswith("字段名") and i > header_i + 2)
        rec_rows = []
        for col in range(2, len(grid[demo_i])):
            vals = {}
            for r in grid[demo_i + 1:]:
                if not r or not r[0]:
                    break
                vals[str(r[0])] = r[col] if col < len(r) else None
            if vals:
                rec_rows.append(vals)
        tables[idx] = rec_rows
    _CACHE["xlsx_rows"] = tables
    return tables


def _m(value, unit="", period="2026-W40", refs=None):
    return {"value": value, "unit": unit, "period": period, "version": "v1",
            "refs": refs or ["supply_seed_v1"], "reason": "来自本次产销样本与周计划测算"}


def profile_entities(kind):
    with LOCK:
        if kind in _CACHE["entities"]:
            return {"ok": True, "kind": kind, "asOf": RUNTIME["clock"], "complete": True,
                    "entities": _CACHE["entities"][kind], "meta": {"scene": RUNTIME["scene"]}}
    tables = _load_dict_sample()
    lk = linkage_for()
    p = dc.compute_promo()
    t = dc.compute_trial()
    end45 = int(p["ending"][dc.WEEKS.index("2026-W45")])
    out = []
    if kind == "sku":
        attrs_list = [
            {"id": "10000003", "label": "ZERO 18", "line": "ZERO", "stage": "量产", "lifecycle": "成熟主力", "oem": "OEM合作工厂C",
             "annual": 1200, "bomVersion": "BOM-18-V3", "keyCount": 8, "singleCount": 2, "longLeadCount": 3, "gapCount": 2, "nearCount": 1,
             "stockVerdict": f"W45末 {end45} 台"},
            {"id": "10000005", "label": "ZERO Air 15", "line": "ZERO Air", "stage": "试产", "lifecycle": "新品导入", "oem": "OEM合作工厂C",
             "annual": 600, "bomVersion": "BOM-A15-V1", "keyCount": 7, "singleCount": 1, "longLeadCount": 2, "gapCount": 1, "nearCount": 0,
             "stockVerdict": "试产订单排产"},
            {"id": "10000004", "label": "ZERO 18 Pro", "line": "ZERO", "stage": "量产", "lifecycle": "高配迭代", "oem": "OEM合作工厂A",
             "annual": 900, "bomVersion": "BOM-18P-V2", "keyCount": 9, "singleCount": 2, "longLeadCount": 4, "gapCount": 0, "nearCount": 0,
             "stockVerdict": "库存平稳"},
            {"id": "10000006", "label": "911 猎刃", "line": "911", "stage": "量产", "lifecycle": "稳定供货", "oem": "OEM合作工厂B",
             "annual": 800, "bomVersion": "BOM-911-V4", "keyCount": 6, "singleCount": 0, "longLeadCount": 2, "gapCount": 0, "nearCount": 0,
             "stockVerdict": "库存充足"},
        ]
        for a in attrs_list:
            m = {k: _m(v) for k, v in a.items() if isinstance(v, (int, float)) or k == "stockVerdict"}
            m["annual"] = _m(a["annual"], "台", refs=["周计划明细"])
            m["bomVersion"] = _m(a["bomVersion"], "", refs=["BOM清单"])
            m["keyCount"] = _m(a["keyCount"], "项", refs=["BOM清单"])
            m["singleCount"] = _m(a["singleCount"], "项", refs=["BOM清单"])
            m["longLeadCount"] = _m(a["longLeadCount"], "项", refs=["BOM清单"])
            m["gapCount"] = _m(a["gapCount"], "项", refs=["周计划明细"])
            m["nearCount"] = _m(a["nearCount"], "项", refs=["周计划明细"])
            m["stockVerdict"] = _m(a["stockVerdict"], "", refs=["周计划明细"])
            m["available"] = _m(200 if a["id"] == "10000003" else 120, "台")
            m["ltDays"] = _m(21, "天")
            m["substitution"] = _m(0.65 if a["line"] != "911" else 0.8, "")
            out.append({"id": a["id"], "label": a["label"], "space": "prod", "entityType": "sku",
                        "attrs": {"line": a["line"], "stage": a["stage"], "lifecycle": a["lifecycle"], "oem": a["oem"], "plant": "1200" if a["id"] != "10000005" else "1100"},
                        "metrics": m})
    elif kind == "mat":
        mats = [
            {"id": "20000101", "label": "酷睿 i9 处理器", "cat": "CPU", "gap8w": 120, "ltDays": 35, "substitution": 0.2, "available": 860, "supplierIds": "S01/S02"},
            {"id": "20000102", "label": "RTX 独显芯片组", "cat": "GPU", "gap8w": 95, "ltDays": 42, "substitution": 0.15, "available": 520, "supplierIds": "S02"},
            {"id": "20000103", "label": "32GB DDR5 内存条", "cat": "内存", "gap8w": 0, "ltDays": 14, "substitution": 0.9, "available": 2400, "supplierIds": "S03/S04"},
            {"id": "20000104", "label": "1TB NVMe 固态硬盘", "cat": "存储", "gap8w": 0, "ltDays": 12, "substitution": 0.95, "available": 3100, "supplierIds": "S03/S05"},
            {"id": "20000105", "label": "18英寸 2.5K 面板", "cat": "显示屏", "gap8w": 40, "ltDays": 28, "substitution": 0.4, "available": 640, "supplierIds": "S06"},
            {"id": "20000106", "label": "90Wh 电池模组", "cat": "电源电池", "gap8w": 0, "ltDays": 18, "substitution": 0.8, "available": 1500, "supplierIds": "S07"},
        ]
        for a in mats:
            m = {k: _m(a[k]) for k in ("gap8w", "ltDays", "substitution", "available")}
            m["ltDays"]["unit"] = "天"
            m["gap8w"]["unit"] = "件"
            m["available"]["unit"] = "件"
            m["gapCount"] = _m(1 if a["gap8w"] > 0 else 0, "项")
            m["keyCount"] = _m(1, "项")
            out.append({"id": a["id"], "label": a["label"], "space": "prod", "entityType": "material",
                        "attrs": {"cat": a["cat"], "uom": "件", "abcClass": "A" if a["ltDays"] >= 30 else "B"},
                        "metrics": m})
    elif kind == "sup":
        sups = [
            {"id": "20000003", "label": "OEM合作工厂C", "type": "OEM整机代工", "onTimePct": 94, "qualityPct": 98.5, "amount24m": 42000000, "sharePct": 46, "capacityGap": 0, "materialCount": 6, "ltDays": 7},
            {"id": "20000001", "label": "OEM合作工厂A", "type": "OEM整机代工", "onTimePct": 91, "qualityPct": 98.1, "amount24m": 31000000, "sharePct": 31, "capacityGap": 0, "materialCount": 4, "ltDays": 7},
            {"id": "20000002", "label": "OEM合作工厂B", "type": "OEM整机代工", "onTimePct": 87, "qualityPct": 97.4, "amount24m": 23000000, "sharePct": 23, "capacityGap": 20, "materialCount": 3, "ltDays": 9},
            {"id": "30000001", "label": "核心芯片供应一厂", "type": "关键部件供应", "onTimePct": 92, "qualityPct": 99.2, "amount24m": 18500000, "sharePct": 52, "capacityGap": 10, "materialCount": 2, "ltDays": 35},
            {"id": "30000003", "label": "存储模组联合供应商", "type": "标准部件供应", "onTimePct": 97, "qualityPct": 99.5, "amount24m": 9600000, "sharePct": 60, "capacityGap": 0, "materialCount": 3, "ltDays": 12},
        ]
        for a in sups:
            m = {k: _m(a[k]) for k in ("onTimePct", "qualityPct", "amount24m", "sharePct", "capacityGap", "materialCount", "ltDays")}
            m["onTimePct"]["unit"] = "%"
            m["qualityPct"]["unit"] = "%"
            m["amount24m"]["unit"] = "元"
            m["sharePct"]["unit"] = "%"
            m["ltDays"]["unit"] = "天"
            m["supplierIds"] = _m(a["id"], "")
            m["annual"] = _m(a["amount24m"], "元")
            out.append({"id": a["id"], "label": a["label"], "space": "prod", "entityType": "supplier",
                        "attrs": {"type": a["type"], "tier": "核心", "region": "华东/华南制造带"}, "metrics": m})
    with LOCK:
        _CACHE["entities"][kind] = out
    return {"ok": True, "kind": kind, "asOf": RUNTIME["clock"], "complete": True,
            "entities": out, "meta": {"scene": current_scene(), "linkage_trace_id": lk["trace_id"]}}


# ---------------- 策略共建原共策页契约数据 ----------------
def operator_registry():
    return {
        "contract_version": "operator-registry-v1",
        "entries": [{"operator_id": "metric_ref", "admission_status": "admitted"},
                    {"operator_id": "bom.list", "admission_status": "admitted"}],
        "assets": [{"asset_id": "supply_weekly_plan", "version": "v1"}],
        "closed_list": True, "runtime_selection": False,
        "registry_hash": "supply-demo-registry-v1",
    }


def strategy_result(request_id, version="1"):
    sc = current_scene()
    lk = linkage_for(sc)
    t = dc.compute_trial() if sc == "trial" else dc.compute_promo()
    if sc == "promo":
        entries = [
            {"key": "start_window", "label_key": "增量启动窗口", "value": "W40–W43", "value_ref": {"ref": lk["trace_id"] + ":start", "type": "metric", "trace_depth": 0}},
            {"key": "arrival_window", "label_key": "到货入库窗口", "value": "W42–W45", "value_ref": {"ref": lk["trace_id"] + ":arrival", "type": "metric", "trace_depth": 0}},
            {"key": "ending_w45", "label_key": "W45 末目标库存（台）", "value": int(t["ending"][dc.WEEKS.index("2026-W45")]), "value_ref": {"ref": lk["trace_id"] + ":w45", "type": "metric", "trace_depth": 0}},
            {"key": "weeks_summary", "label_key": "备料口径摘要", "value": lk["weeks_summary"], "value_ref": {"ref": lk["trace_id"] + ":sum", "type": "metric", "trace_depth": 0}},
        ]
    else:
        entries = [
            {"key": "orders_total", "label_key": "试产确认订单（台）", "value": t.get("orders_total", 300), "value_ref": {"ref": lk["trace_id"] + ":orders", "type": "metric", "trace_depth": 0}},
            {"key": "start_weeks", "label_key": "试产启动周", "value": ", ".join(t.get("start_weeks", [])), "value_ref": {"ref": lk["trace_id"] + ":sw", "type": "metric", "trace_depth": 0}},
            {"key": "weeks_summary", "label_key": "试产口径摘要", "value": lk["weeks_summary"], "value_ref": {"ref": lk["trace_id"] + ":sum", "type": "metric", "trace_depth": 0}},
        ]
    return {
        "consistency_status": "consistent", "contract_version": "strategy-result-v1", "result_kind": "strategy",
        "versions": {"dict_version": "1", "fmt_version": "1"},
        "result": {"request_id": request_id, "version": str(version), "sections": [{"section_key": "supply_plan", "entries": entries}]},
        "trace_summary": {"step_level": 0, "result_level": 1}, "warnings": [],
    }


def metric_tasks():
    sc = current_scene()
    return [
        {"task_id": f"mt-{sc}-01", "request_id": f"mr-{sc}-plan-w40", "status": "succeeded",
         "scope": {"metric": {"id": f"supply_{sc}_plan", "name": "双十一备料周计划测算" if sc == "promo" else "试产订单排产测算"}}},
        {"task_id": f"mt-{sc}-02", "request_id": f"mr-{sc}-ending", "status": "succeeded",
         "scope": {"metric": {"id": f"supply_{sc}_ending", "name": "期末库存目标测算"}}},
    ]


# ---------------- policy-v01 审计退回 → 修复 → 复审闭环模拟（显式 fixture） ----------------
def policy_v01_status():
    return {"model": {"real_model_connected": False, "mode": "fixture", "model": "supply-fixture-v1", "note": "模拟模型替身（固定规则闭环，不接真实大模型）"},
            "mode": "fixture", "real_model_connected": False}


def policy_v01_sample():
    return {
        "sample_id": "ZTT-SUPPLY-2026W40", "label": "雷神 ZERO 18 双十一备料候选情景测算（合成输入样本）",
        "candidate_source": "业务计划员基于产能约束给出的候选措施", "score_source": "内置规则对时间窗口/缺口覆盖打分",
        "source_file": "种子/周计划_双十一备料.csv", "source_sha256": "supplyw40v4seed", "as_of": dc.STATE["clock"],
        "unit": "综合扣分（越小越优）", "lines_count": 24,
        "comparison": {
            "actions": ["A1 按 W40–W43 分批启动备料", "A2 延后至 W43 单批集中启动", "A3 仅按原基础排产不加增量"],
            "scenarios": ["基准促销节奏", "需求上修 40 台", "到货顺延 1 周"],
            "payoffs": [[0.4, 2.1, 3.0], [4.5, 9.8, 14.2], [12.0, 22.5, 26.0]],
            "threshold": 6.0, "scenario_weights": [0.5, 0.3, 0.2], "scenario_generation": "W40–W43 窗口与 150 台/周上限约束组合",
        },
        "evaluation": {"baseline": {"w45_ending": 120}, "after": {"w45_ending": 200}, "target_rate": 1.0},
    }


def _draft_v1(goal):
    return {
        "title": "双十一备料策略草稿（v1 原稿）",
        "recommendation_sentence": "建议根据产能情况在 W40 至 W44 之间灵活安排备料生产，尽量满足大促供货需求。",
        "scope": "ZERO 18 · 物料 10000003 · 工厂 1200 · 2026 年 9–11 月",
        "comparison_summary": "在 A1/A2/A3 三项候选中优先参考 A1，但未锁定每周启动窗口。",
        "applicability": "适用于双十一备货窗口内、额外周产能 50 台/周的排产安排。",
        "evaluation_method": "按周计划缺口与期末目标库存核对（合成输入）。",
        "limitations": "未明确入库窗口与期末目标库存校验口径，需独立审计复核。",
        "revision_note": "", "actions_taken": [], "evidence_refs": ["周计划明细", "产能与工作日历"],
    }


def _draft_v2(goal):
    rec = ""
    try:
        s = dc.strategy_texts("promo", "planning")
        if isinstance(s, (list, tuple)):
            rec = " ".join(str(x) for x in s)
        elif isinstance(s, dict):
            rec = str(s.get("body") or s.get("strategy") or "")
        else:
            rec = str(s)
    except Exception:
        rec = ""
    sentence = "建议按 W40–W43 四个周窗口分批启动额外增量各 50 台（对应 W42–W45 入库），确保 W45 末备齐 200 台，并优先保障 W45 前缺口闭合。"
    return {
        "title": "ZERO 18 双十一备料策略（修复稿）",
        "recommendation_sentence": sentence + ((" 口径依据：" + str(rec)[:240]) if rec and "W40" in str(rec) else ""),
        "scope": "ZERO 18 · 物料 10000003 · 工厂 1200 · W40–W45（基准 clock 2026-W40）",
        "comparison_summary": "A1 最大后悔值 0.4 低于阈值 6.0，优于延后至 W43 单批集中启动与不加增量方案。",
        "applicability": "适用于促销审批已批准、工厂 1200 周额外可用产能 50 台（上限 150 台/周）且 W40 当周可启动的前提。",
        "evaluation_method": "逐周核对 starts/arrivals/ending 序列：W40–43 启动 → W42–45 入库 → W45/46/47 末 200/100/0 台。",
        "limitations": "仅生成策略建议，未自动联系供应商或下发工单；若模拟时钟推迟至 W40 之后，W40 已错过需按实际可执行周重算。",
        "revision_note": "按 v1 审计意见将模糊的“W40 至 W44 灵活安排”收敛为“W40–W43 启动、W42–W45 入库、W45 末 200 台”，并补充周产能 50 台约束与依据引用。",
        "actions_taken": [], "evidence_refs": ["周计划明细 · 10000003", "双十一活动物料范围", "周产能 150 台/周约束"],
    }


def _audit_fail():
    return {
        "verdict": "fail", "mode": "fixture", "session_id": "sess-audit-supply-01", "context_id": "ctx-audit-s1",
        "model": "内置规则审计替身（fixture）", "duration_ms": 12,
        "findings": [
            {"id": "AUD-S1-1", "source": "model", "location": "recommendation_sentence", "quote": "在 W40 至 W44 之间灵活安排备料生产",
             "evidence": "备料口径要求 W40–W43 完成全部增量启动、W42–W45 入库；W44 启动对应 W46 入库，错过 W45 末 200 台目标。",
             "impact": "会把最后一批入库推迟到 W46，导致 W45 峰前库存缺口 50 台。",
             "requirement": "明确写为“W40–W43 启动、W42–W45 入库”，删除 W44 启动弹性表述。"},
            {"id": "AUD-S1-2", "source": "model", "location": "recommendation_sentence", "quote": "尽量满足大促供货需求",
             "evidence": "演示目标明确要求 W45 末 200 台，未给出可验收数值。",
             "impact": "缺少可核对的验收目标，无法与周计划期末库存序列比对。",
             "requirement": "写入 W45 末备齐 200 台的量化目标，并标注周产能约束前提。"},
        ],
    }


def _audit_pass(session_suffix="02"):
    return {
        "verdict": "pass", "mode": "fixture", "session_id": f"sess-audit-supply-{session_suffix}", "context_id": f"ctx-audit-{session_suffix}",
        "model": "内置规则审计替身（fixture）", "duration_ms": 10, "findings": [],
        "checked_issues": [{"issue_id": "AUD-S1-1", "status": "resolved"}, {"issue_id": "AUD-S1-2", "status": "resolved"}],
    }


def create_policy_v01_run(body):
    with LOCK:
        goal = str(body.get("goal") or "").strip() or "ZERO 18 双十一备料：W40–W43 启动、W42–W45 入库，W45 末备齐 200 台"
        thr = float(body.get("threshold", 6.0))
        scenario = str(body.get("scenario") or "normal_generation")
        max_calls = int(body.get("max_model_calls") or 6)
        trace = "plv01-supply-" + datetime.now().strftime("%H%M%S") + f"-{len(RUNTIME['policy_v01_runs']) + 1}"
        v1 = {
            "version": 1, "kind": "generated", "status": "returned", "draft": _draft_v1(goal),
            "audit": _audit_fail(), "audit_effective_pass": False,
            "program_findings": [{"id": "PG-CHECK-1", "source": "program", "location": "recommendation_sentence",
                                  "evidence": "规则检查：建议句未同时包含 W40、W42 与 200 台关键口径", "impact": "关键时间窗/目标缺失",
                                  "requirement": "补全启动窗、入库窗与期末目标"}],
        }
        v2 = {
            "version": 2, "kind": "repaired", "source_version": 1, "status": "passed", "draft": _draft_v2(goal),
            "audit": _audit_pass(), "audit_effective_pass": True, "program_findings": [],
        }
        outcome = "repaired_passed"
        versions = [v1, v2]
        status_note = "原稿 v1 经独立审计退回（2 项问题），主流程完成 1 次自动修复生成 v2，复审通过。"
        next_step = "可查看两版草稿差异；如需进入策略库，请在策略共建页点击“发布并启用/定版确认”（届时才写 PG）。"
        run = {
            "trace_id": trace, "request_id": f"req-{trace}", "scenario": scenario, "status": "completed",
            "outcome": outcome, "model_calls_used": 3,
            "state": {
                "goal": goal, "threshold": thr, "scenario": scenario, "max_model_calls": max_calls,
                "model_calls_used": 3, "outcome": outcome, "active_version": 2,
                "model_at_start": {"real_model_connected": False, "mode": "fixture"},
                "usage_totals": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
                "repair": {"used": 1}, "status_note": status_note, "next_step": next_step,
                "snapshot_ref": "supply-demo-input-v1", "versions": versions,
                "frozen": {"sample_id": "ZTT-SUPPLY-2026W40", "goal": goal, "threshold": thr, "weeks": ["2026-W40", "2026-W45"]},
                "frozen_hash": "7d2c91f0a4b6c8d0e2f4",
                "outer": {"actions": ["A1 按 W40–W43 分批启动备料", "A2 延后至 W43 单批集中启动", "A3 仅按原基础排产不加增量"],
                          "max_regret": {"A1 按 W40–W43 分批启动备料": 0.4, "A2 延后至 W43 单批集中启动": 4.5, "A3 仅按原基础排产不加增量": 12.0},
                          "threshold": thr, "qualified": ["A1 按 W40–W43 分批启动备料", "A2 延后至 W43 单批集中启动"],
                          "winner": "A1 按 W40–W43 分批启动备料", "tie_actions": [], "no_solution": False},
                "tool_results": [{"call_id": "tool-supply-calc-01", "round": 1, "duration_ms": 8, "seq": 2,
                                  "operator_sha256": "9f2a4c6e8102", "result": {"matrix": [[0.4, 2.1, 3.0], [4.5, 9.8, 14.2], [12.0, 22.5, 26.0]]}}],
                "model_calls_summary": [
                    {"call_seq": 1, "role": "主策略生成", "phase": "draft_v1", "context_id": "ctx-draft-s1", "status": "ok", "requested_model": "fixture", "returned_model": "fixture", "total_tokens": 0, "duration_ms": 5},
                    {"call_seq": 2, "role": "独立审计", "phase": "audit_v1", "context_id": "ctx-audit-s1", "status": "ok", "requested_model": "fixture", "returned_model": "fixture", "total_tokens": 0, "duration_ms": 12},
                    {"call_seq": 3, "role": "修复复审", "phase": "repair_and_audit_v2", "context_id": "ctx-repair-s2", "status": "ok", "requested_model": "fixture", "returned_model": "fixture", "total_tokens": 0, "duration_ms": 15},
                ],
            },
            "events": [
                {"seq": 1, "kind": "model", "actor": "主策略Agent", "action": "生成原稿 v1", "status": "ok", "model": "fixture", "duration_ms": 5, "total_tokens": 0, "created_at": datetime.now().isoformat(timespec="seconds"), "detail": {"meta": {"context_id": "ctx-draft-s1"}}},
                {"seq": 2, "kind": "audit", "actor": "审计Agent", "action": "审计退回（verdict=fail，2 项发现）", "status": "ok", "model": "fixture", "duration_ms": 12, "total_tokens": 0, "created_at": datetime.now().isoformat(timespec="seconds"), "detail": {"meta": {"context_id": "ctx-audit-s1"}, "verdict": "fail"}},
                {"seq": 3, "kind": "model", "actor": "主策略Agent", "action": "按审计意见修复并复审通过 v2", "status": "ok", "model": "fixture", "duration_ms": 15, "total_tokens": 0, "created_at": datetime.now().isoformat(timespec="seconds"), "detail": {"meta": {"context_id": "ctx-repair-s2"}, "verdict": "pass"}},
            ],
        }
        RUNTIME["policy_v01_runs"][trace] = run
        save_runtime()
        return run
