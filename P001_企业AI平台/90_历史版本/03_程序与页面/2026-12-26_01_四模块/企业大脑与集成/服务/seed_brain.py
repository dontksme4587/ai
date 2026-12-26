# -*- coding: utf-8 -*-
"""
产销演示 v1.0 · 隔离 v1.2 建模后端干净种子导入脚本（唯一允许写入 服务\\ 目录的脚本）。

职责：通过 HTTP 接口在已启动的建模后端上完成——
  1) CSV 来源接入、字段映射确认、表启用；
  2) 数据对象创建并发布；
  3) 业务对象创建并发布；
  4) 指标模型 / 业务模型两阶段（草稿 → 发布）落库；
  5) 回读现状并落盘 manifest JSON。

不直接写 SQLite；不删除历史来源（引擎不支持删来源）；幂等：已存在同名前缀来源且
已发布对象数达标时，直接回读现状返回，不重复导入。

标准库实现（无 requests / openpyxl），HTTP 用 urllib.request。
"""
from __future__ import annotations

import argparse
import base64
import csv
import io
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

# ----------------------------------------------------------------------------
# 路径与常量
# ----------------------------------------------------------------------------
THIS_FILE = Path(__file__).resolve()
SERVICE_DIR = THIS_FILE.parent
SEED_DIR = SERVICE_DIR.parent / "种子"
CSV_DIR = SEED_DIR / "csv"

SOURCE_PREFIX = "雷神产销·"
DEFAULT_BASE_URL = "http://127.0.0.1:18869"
DEFAULT_SAP_CONFIG = str(SEED_DIR / "sap_catalog.json")

GROUPS = ["未分类", "产销计划", "物料与BOM", "产能与活动"]
GROUP_IDX = {name: i for i, name in enumerate(GROUPS)}

# ----------------------------------------------------------------------------
# 种子表规格：CSV 列名即字段中文名；role 由 key/num/date 声明推导。
# ----------------------------------------------------------------------------
TABLES = [
    {
        "csv": "plan_versions.csv",
        "table_name": "计划版本台账",
        "grain": "一行代表一个滚动计划版本",
        "object_name": "产销·计划版本台账",
        "object_desc": "滚动计划版本台账：版本周期、状态与参考版本（合成样本）。",
        "cols": ["版本标识", "版本号", "所属周期", "版本状态", "生成方式", "参考版本", "计划起始日", "计划截止日"],
        "key": ["版本标识"],
        "num": [],
        "date": ["计划起始日", "计划截止日"],
    },
    {
        "csv": "weekly_plans.csv",
        "table_name": "周计划明细",
        "grain": "一行代表某版本下某物料工厂某业务周的计划明细",
        "object_name": "产销·周计划明细",
        "object_desc": "周计划明细：预测、计划销量、已落实生产与产能缓冲（合成样本）。",
        "cols": ["明细标识", "版本标识", "物料编码", "物料名称", "工厂编码", "工厂名称", "业务周起始日", "业务周截止日",
                 "业务周", "预测销量", "计划销量", "已落实生产", "产能缓冲量", "调整增量", "OEM编码", "OEM名称"],
        "key": ["明细标识"],
        "num": ["预测销量", "计划销量", "已落实生产", "产能缓冲量", "调整增量"],
        "date": ["业务周起始日", "业务周截止日"],
    },
    {
        "csv": "weekly_actuals.csv",
        "table_name": "周实绩库存快照",
        "grain": "一行代表某物料工厂某业务周的库存与实绩快照",
        "object_name": "产销·周实绩库存快照",
        "object_desc": "历史周实绩与库存快照：周初/安全库存、实发与净入库（合成样本）。",
        "cols": ["快照标识", "物料编码", "工厂编码", "业务周起始日", "业务周", "期间类别", "周初库存", "安全库存",
                 "实发数量", "净入库数量", "记录截止日"],
        "key": ["快照标识"],
        "num": ["周初库存", "安全库存", "实发数量", "净入库数量"],
        "date": ["业务周起始日", "记录截止日"],
    },
    {
        "csv": "marketing_events.csv",
        "table_name": "营销活动清单",
        "grain": "一行代表一场营销活动",
        "object_name": "产销·营销活动清单",
        "object_desc": "营销活动清单：活动周期、等级与审批状态（合成样本）。",
        "cols": ["活动编号", "活动名称", "开始日期", "结束日期", "活动等级", "审批状态"],
        "key": ["活动编号"],
        "num": [],
        "date": ["开始日期", "结束日期"],
    },
    {
        "csv": "event_materials.csv",
        "table_name": "活动物料范围",
        "grain": "一行代表某活动下某物料工厂 OEM 的参与范围",
        "object_name": "产销·活动物料范围",
        "object_desc": "活动物料范围：产品定位、渠道与降幅目标（合成样本）。",
        "cols": ["范围标识", "活动编号", "物料编码", "物料名称", "工厂编码", "OEM编码", "产品定位", "销售渠道", "降价幅度", "目标销量"],
        "key": ["范围标识"],
        "num": ["降价幅度", "目标销量"],
        "date": [],
    },
    {
        "csv": "strategy_entries.csv",
        "table_name": "策略条目",
        "grain": "一行代表一条策略的一个已发布版本",
        "object_name": "产销·策略条目",
        "object_desc": "策略条目：适用场景、对象、优先级与策略正文（合成样本）。",
        "cols": ["策略编号", "修订序号", "策略名称", "适用场景", "适用角色", "对象类别", "对象编码", "工厂编码", "OEM编码",
                 "优先级", "发布状态", "启用标记", "生效起始日", "生效截止日", "策略正文", "规则来源", "依据编号", "更新日期"],
        "key": ["策略编号"],
        "num": ["修订序号", "优先级", "启用标记"],
        "date": ["生效起始日", "生效截止日", "更新日期"],
    },
    {
        "csv": "bom_catalog.csv",
        "table_name": "BOM物料构成",
        "grain": "一行代表某工厂成品物料的一份当前 BOM 清单",
        "object_name": "产销·BOM物料构成",
        "object_desc": "BOM 物料构成：清单版本、修订序号与基准数量（合成样本）。",
        "cols": ["BOM标识", "物料编码", "物料名称", "工厂编码", "清单版本", "修订序号", "基准数量", "清单来源"],
        "key": ["BOM标识"],
        "num": ["修订序号", "基准数量"],
        "date": [],
    },
    {
        "csv": "subcontract_orders.csv",
        "table_name": "委外订单明细",
        "grain": "一行代表委外订单的一个交货计划行",
        "object_name": "产销·委外订单明细",
        "object_desc": "委外订单明细：订单行、交货周、订购与已收货数量（合成样本）。",
        "cols": ["订单行标识", "订单号", "行项目号", "计划行号", "物料编码", "物料名称", "工厂编码", "工厂名称",
                 "交货周起始日", "业务周", "交货日期", "订购数量", "已收货数量", "已开工数量", "修订序号", "订单来源", "OEM编码", "OEM名称"],
        "key": ["订单行标识"],
        "num": ["订购数量", "已收货数量", "已开工数量", "修订序号"],
        "date": ["交货周起始日", "交货日期"],
    },
    {
        "csv": "weekly_plan_promo.csv",
        "table_name": "双十一备料周计划",
        "grain": "一行代表 ZERO 18 在某业务周的备料计划",
        "object_name": "产销·双十一备料周计划",
        "object_desc": "双十一备料周计划 W39–W50：预测、计划、启动/入库与期末库存（合成样本）。",
        "cols": ["计划行标识", "物料编码", "物料名称", "工厂编码", "工厂名称", "OEM编码", "OEM名称", "业务周",
                 "业务周起始日", "业务周截止日", "预测销量", "计划销量", "确认订单", "计划启动量", "其中增量启动",
                 "入库量", "期初库存", "期末库存", "W45末目标库存", "目标周标记", "场景标识"],
        "key": ["计划行标识"],
        "num": ["预测销量", "计划销量", "确认订单", "计划启动量", "其中增量启动", "入库量", "期初库存", "期末库存", "W45末目标库存"],
        "date": ["业务周起始日", "业务周截止日"],
    },
    {
        "csv": "weekly_plan_trial.csv",
        "table_name": "试产ZERO15周计划",
        "grain": "一行代表 ZERO Air 15 在某业务周的试产计划",
        "object_name": "产销·试产ZERO15周计划",
        "object_desc": "试产 ZERO Air 15 周计划 W39–W50：按确认订单保障，含启动与期末库存（合成样本）。",
        "cols": ["计划行标识", "物料编码", "物料名称", "工厂编码", "工厂名称", "OEM编码", "OEM名称", "业务周",
                 "业务周起始日", "业务周截止日", "预测销量", "计划销量", "确认订单", "计划启动量", "入库量",
                 "期初库存", "期末库存", "目标周标记", "场景标识"],
        "key": ["计划行标识"],
        "num": ["预测销量", "计划销量", "确认订单", "计划启动量", "入库量", "期初库存", "期末库存"],
        "date": ["业务周起始日", "业务周截止日"],
    },
]

# 业务对象规格：biz_name 关联到某数据对象；attrs 中 key=True 为身份标识。
BIZ_OBJECTS = [
    {
        "biz_name": "产销·物料主数据",
        "do_name": "产销·BOM物料构成",
        "grain": "一行代表一个成品物料主数据",
        "desc": "物料主数据：物料编码、名称与所属工厂（合成样本）。",
        "attrs": [("BOM标识", True), ("物料编码", False), ("物料名称", False), ("工厂编码", False), ("清单版本", False)],
    },
    {
        "biz_name": "产销·周计划与备料计划",
        "do_name": "产销·双十一备料周计划",
        "grain": "一行代表某物料某业务周的备料计划",
        "desc": "周计划与备料计划：业务周、计划销量、增量启动与期末库存（合成样本）。",
        "attrs": [("计划行标识", True), ("物料编码", False), ("业务周", False), ("计划销量", False), ("其中增量启动", False), ("期末库存", False)],
    },
    {
        "biz_name": "产销·BOM物料构成",
        "do_name": "产销·BOM物料构成",
        "grain": "一行代表成品物料的一份 BOM 清单",
        "desc": "BOM 物料构成：物料编码、清单版本与基准数量（合成样本）。",
        "attrs": [("BOM标识", True), ("物料编码", False), ("物料名称", False), ("工厂编码", False), ("基准数量", False)],
    },
    {
        "biz_name": "产销·产能与工厂日历",
        "do_name": "产销·周计划明细",
        "grain": "一行代表某工厂某业务周的产能安排",
        "desc": "产能与工厂日历：工厂、业务周与产能缓冲量（合成样本）。",
        "attrs": [("明细标识", True), ("工厂编码", False), ("工厂名称", False), ("业务周", False), ("产能缓冲量", False)],
    },
    {
        "biz_name": "产销·营销促销活动",
        "do_name": "产销·营销活动清单",
        "grain": "一行代表一场营销促销活动",
        "desc": "营销促销活动：活动周期、等级与审批状态（合成样本）。",
        "attrs": [("活动编号", True), ("活动名称", False), ("开始日期", False), ("结束日期", False), ("活动等级", False), ("审批状态", False)],
    },
    {
        "biz_name": "产销·试产周计划",
        "do_name": "产销·试产ZERO15周计划",
        "grain": "一行代表试产物料某业务周的计划",
        "desc": "试产周计划：业务周、确认订单与期末库存（合成样本）。",
        "attrs": [("计划行标识", True), ("物料编码", False), ("业务周", False), ("确认订单", False), ("期末库存", False)],
    },
    {
        "biz_name": "产销·委外订单明细",
        "do_name": "产销·委外订单明细",
        "grain": "一行代表委外订单一个交货计划行",
        "desc": "委外订单明细：订单号、物料、工厂与订购数量（合成样本）。",
        "attrs": [("订单行标识", True), ("订单号", False), ("物料编码", False), ("工厂编码", False), ("订购数量", False), ("业务周", False)],
    },
]

# 指标模型规格：op ∈ sum/avg/count/distinct/...；attr 为数据对象属性名。
METRICS = [
    {
        "family": "m-promo-extra-start",
        "name": "双十一备料增量启动合计",
        "title": "双十一备料增量启动合计",
        "group": "产销计划",
        "do_name": "产销·双十一备料周计划",
        "attr": "其中增量启动",
        "op": "sum",
        "unit": "台",
        "desc": "汇总双十一备料周计划中各周的增量启动量。",
    },
    {
        "family": "m-promo-target-stock",
        "name": "W45备料期末目标库存",
        "title": "W45备料期末目标库存",
        "group": "产销计划",
        "do_name": "产销·双十一备料周计划",
        "attr": "W45末目标库存",
        "op": "avg",
        "unit": "台",
        "desc": "按周计划口径取 W45 末目标库存参考值（目标库存列周周一致，均值即目标值）。",
    },
    {
        "family": "m-trial-confirmed-orders",
        "name": "试产确认订单总量",
        "title": "试产确认订单总量",
        "group": "产销计划",
        "do_name": "产销·试产ZERO15周计划",
        "attr": "确认订单",
        "op": "sum",
        "unit": "台",
        "desc": "汇总试产 ZERO Air 15 周计划中的确认订单数量。",
    },
]

# 业务模型规格：nodes 引用业务对象名；edges 的 keys 为两端对象属性名。
BIZ_MODELS = [
    {
        "family": "bm-material-bom",
        "name": "产销·物料与BOM关系",
        "group": "物料与BOM",
        "desc": "成品物料主数据与其 BOM 清单按物料编码对应。",
        "nodes": [
            {"biz_name": "产销·物料主数据", "type": "物料对象"},
            {"biz_name": "产销·BOM物料构成", "type": "物料对象"},
        ],
        "edges": [
            {"a": 0, "b": 1, "label": "包含", "keys": [["物料编码", "物料编码"]]},
        ],
        "binding_metric": None,
    },
    {
        "family": "bm-plan-subcontract",
        "name": "产销·备料计划与委外关联",
        "group": "产销计划",
        "desc": "备料周计划与委外订单按物料编码对应，绑定备料增量启动指标。",
        "nodes": [
            {"biz_name": "产销·周计划与备料计划", "type": "计划主体"},
            {"biz_name": "产销·委外订单明细", "type": "供应主体"},
        ],
        "edges": [
            {"a": 0, "b": 1, "label": "对应", "keys": [["物料编码", "物料编码"]]},
        ],
        "binding_metric": "双十一备料增量启动合计",
    },
]


# ----------------------------------------------------------------------------
# HTTP 客户端（标准库）
# ----------------------------------------------------------------------------
def _req(method: str, url: str, body: dict | None = None, timeout: int = 30):
    data = None
    headers = {"Accept": "application/json"}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            payload = json.loads(raw.decode("utf-8")) if raw else {}
            return resp.status, payload
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            payload = json.loads(raw.decode("utf-8"))
        except Exception:
            payload = {"raw": raw.decode("utf-8", "ignore")}
        return e.code, payload
    except urllib.error.URLError as e:
        return -1, {"error": {"code": "URLError", "message": str(e)}}


def _raise_on_error(status: int, payload: dict, action: str):
    if status >= 300:
        msg = payload.get("error", {}) if isinstance(payload, dict) else {}
        raise RuntimeError(f"{action} 失败：HTTP {status} {msg.get('code', '')} {msg.get('message', '')}")


def _read_csv_rows(csv_path: Path):
    text = csv_path.read_text(encoding="utf-8-sig")
    reader = list(csv.reader(io.StringIO(text)))
    header = [h.strip() for h in reader[0]]
    rows = [[(c or "").strip() for c in r] for r in reader[1:] if any((c or "").strip() for c in r)]
    return header, rows


def _role_for(col: str, spec: dict) -> str:
    if col in spec["key"]:
        return "关联键"
    if col in spec["date"]:
        return "时间字段"
    if col in spec["num"]:
        return "数值字段"
    return "普通属性"


# ----------------------------------------------------------------------------
# 来源 / 表导入
# ----------------------------------------------------------------------------
def _import_table(base_url: str, spec: dict, trace: list) -> dict:
    csv_path = CSV_DIR / spec["csv"]
    raw = csv_path.read_bytes()
    b64 = base64.b64encode(raw).decode("ascii")
    file_name = spec["csv"]
    source_name = SOURCE_PREFIX + spec["table_name"]

    # 1) 预检
    st, prev = _req("POST", base_url + "/api/v1/sources/preview",
                    {"file_name": file_name, "content_base64": b64})
    trace.append({"step": "preview", "table": spec["table_name"], "status": st})

    fields = [{"pos": i, "label": col, "role": _role_for(col, spec)} for i, col in enumerate(spec["cols"])]
    # 2) 创建来源 + 表
    body = {
        "name": source_name,
        "kind": "本机文件",
        "description": spec["object_desc"],
        "file_name": file_name,
        "content_base64": b64,
        "tables": [{
            "sheet_index": 0,
            "header_row": 1,
            "table_name": spec["table_name"],
            "field_mapping": fields,
        }],
    }
    st, created = _req("POST", base_url + "/api/v1/sources", body)
    _raise_on_error(st, created, f"创建来源 {source_name}")
    source = created["source"]
    table = created["tables"][0]
    sid, tid = source["id"], table["id"]
    trace.append({"step": "create_source", "table": spec["table_name"], "source_id": sid, "table_id": tid})

    # 3) 确认字段映射
    st, mapped = _req("PUT", base_url + f"/api/v1/tables/{tid}/mapping", {"fields": fields})
    _raise_on_error(st, mapped, f"保存映射 {spec['table_name']}")

    # 4) 启用表（如映射未同步导致失败，先补一次 sync 再启用）
    st, bat = _req("POST", base_url + "/api/v1/tables/batch-status", {"ids": [tid], "enabled": True})
    _raise_on_error(st, bat, f"启用表 {spec['table_name']}")
    res0 = bat["results"][0]
    if not res0["ok"]:
        st_sync, sync = _req("POST", base_url + f"/api/v1/tables/{tid}/sync",
                             {"file_name": file_name, "content_base64": b64, "header_row": 1})
        trace.append({"step": "sync", "table": spec["table_name"], "status": st_sync})
        st, bat = _req("POST", base_url + "/api/v1/tables/batch-status", {"ids": [tid], "enabled": True})
        _raise_on_error(st, bat, f"启用表(补sync) {spec['table_name']}")
        res0 = bat["results"][0]
        if not res0["ok"]:
            raise RuntimeError(f"表 {spec['table_name']} 启用失败：{res0.get('message')}")

    # 5) 回读表现状
    st, detail = _req("GET", base_url + f"/api/v1/tables/{tid}")
    _raise_on_error(st, detail, f"回读表 {spec['table_name']}")
    tsum = detail["table"]
    ver = detail.get("current_version_detail") or {}
    counts = ver.get("counts") or {}
    return {
        "source_id": sid,
        "source_name": source_name,
        "table_id": tid,
        "table_name": tsum["table_name"],
        "row_count": counts.get("total_rows"),
        "valid_rows": counts.get("valid_rows"),
        "bad_rows": counts.get("bad_rows"),
        "mapping_status": tsum["mapping_status"],
        "enabled": bool(tsum["enabled"]),
        "spec": spec,
    }


# ----------------------------------------------------------------------------
# 数据对象 / 业务对象
# ----------------------------------------------------------------------------
def _create_data_object(base_url: str, table_info: dict, trace: list) -> dict:
    spec = table_info["spec"]
    attrs = []
    for i, col in enumerate(spec["cols"]):
        attrs.append({
            "name": col,
            "mapping": {"type": "direct", "table_id": table_info["table_id"], "pos": i, "field": col},
            "from_parent_aid": None,
            "origin": "own",
        })
    body = {
        "definition": {
            "name": spec["object_name"],
            "group_id": None,
            "description": spec["object_desc"],
            "source_id": table_info["source_id"],
            "main_table_id": table_info["table_id"],
            "grain": spec["grain"],
            "rule_text": "",
            "rule_auto": "",
            "joins": [],
            "attributes": attrs,
        }
    }
    st, created = _req("POST", base_url + "/api/v2/objects", body)
    _raise_on_error(st, created, f"创建数据对象 {spec['object_name']}")
    oid = created["object"]["id"]
    st, pub = _req("POST", base_url + f"/api/v2/objects/{oid}/publish")
    _raise_on_error(st, pub, f"发布数据对象 {spec['object_name']}")
    if pub["object"]["status"] != "published":
        raise RuntimeError(f"数据对象 {spec['object_name']} 未发布：{pub['object']['status']}")
    trace.append({"step": "data_object", "name": spec["object_name"], "id": oid,
                  "version": pub["object"].get("published_version_no")})
    return {
        "id": oid,
        "name": spec["object_name"],
        "status": pub["object"]["status"],
        "published_version_no": pub["object"].get("published_version_no"),
    }


def _create_biz_object(base_url: str, biz_spec: dict, do_by_name: dict, trace: list) -> dict:
    do = do_by_name[biz_spec["do_name"]]
    attrs = []
    for col, is_key in biz_spec["attrs"]:
        attrs.append({
            "name": col,
            "cat": "基本属性",
            "scope": "通用",
            "scope_manual": False,
            "scope_mode": "auto",
            "key": is_key,
            "show": True,
            "mappings": [{"object_id": do["id"], "attr_name": col}],
        })
    body = {
        "definition": {
            "name": biz_spec["biz_name"],
            "group_id": None,
            "origin": "manual",
            "description": biz_spec["desc"],
            "objects": [{"object_id": do["id"]}],
            "attrs": attrs,
        }
    }
    st, created = _req("POST", base_url + "/api/v3/objects", body)
    _raise_on_error(st, created, f"创建业务对象 {biz_spec['biz_name']}")
    bid = created["object"]["id"]
    st, pub = _req("POST", base_url + f"/api/v3/objects/{bid}/publish")
    _raise_on_error(st, pub, f"发布业务对象 {biz_spec['biz_name']}")
    if pub["object"]["status"] != "published":
        raise RuntimeError(f"业务对象 {biz_spec['biz_name']} 未发布：{pub['object']['status']}")
    # 校验预览非空
    preview = pub.get("preview", {})
    has_rows = any(src.get("rows") for src in preview.get("sources", []))
    trace.append({"step": "biz_object", "name": biz_spec["biz_name"], "id": bid,
                  "version": pub["object"].get("published_version_no"), "preview_rows": has_rows})
    return {
        "id": bid,
        "name": biz_spec["biz_name"],
        "status": pub["object"]["status"],
        "published_version_no": pub["object"].get("published_version_no"),
        "preview_nonempty": has_rows,
    }


# ----------------------------------------------------------------------------
# 模型（指标 / 业务模型）
# ----------------------------------------------------------------------------
def _dkey(obj_id: str, version_no: int) -> str:
    return "src_" + str(obj_id).replace("-", "_") + "_v" + str(version_no)


def _metric_r(meta_id: str, spec: dict, group_idx: int, obj_entry: dict, state: int, checked: bool) -> list:
    obj_id = _dkey(obj_entry["id"], obj_entry["v"])
    attr = spec["attr"]
    nodes = [
        {"k": "obj", "id": obj_id, "args": [], "x": 110, "y": 95},
        {"k": spec["op"], "args": [[0, attr]], "x": 345, "y": 95},
    ]
    cfg = {"nodes": nodes, "root": 1, "dim": ""}
    formula = f"{spec['op']}({obj_entry['name']}.{attr})"
    canvas = {"nodes": [
        {"name": obj_entry["name"], "type": "数据对象", "x": 110, "y": 95},
        {"name": spec["name"], "type": "运算", "x": 345, "y": 95},
    ], "edges": []}
    meta = {
        "id": meta_id,
        "family": spec["family"],
        "variant": meta_id,
        "title": spec["title"],
        "source": "人工",
        "cfg": cfg,
        "checked": checked,
        "expect": None,
        "out": None,
        "rule": "",
        "logs": ["人工 · 种子导入"],
        "runs": [],
        "bindings": [],
        "route": [],
    }
    return [
        spec["name"], group_idx, state, 0, spec["desc"], formula, "", spec["desc"], 1,
        canvas, [], "累计达到目标", "一行一周", "业务周", spec["unit"], meta,
    ]


def _biz_model_r(meta_id: str, spec: dict, group_idx: int, biz_entries: dict,
                 edge_defs: list, bindings: list, state: int, checked: bool) -> list:
    node_names = []
    canvas_nodes = []
    for i, n in enumerate(spec["nodes"]):
        entry = biz_entries[n["biz_name"]]
        label = f"{entry['name']} · v{entry['v']} · {entry['id']}"
        node_names.append(label)
        canvas_nodes.append({"name": label, "type": n["type"], "x": 120 + i * 220, "y": 120})
    edges = []
    for e in edge_defs:
        edges.append({"a": e["a"], "b": e["b"], "label": e["label"], "keys": e["keys"]})
    meta = {
        "id": meta_id,
        "family": spec["family"],
        "variant": meta_id,
        "title": spec["name"],
        "source": "人工",
        "cfg": {"nodes": [], "root": None, "dim": ""},
        "checked": checked,
        "path": spec["name"],
        "route": [0],
        "bindings": bindings,
        "logs": ["人工 · 种子导入"],
        "runs": [],
    }
    return [
        spec["name"], group_idx, state, 0, spec["desc"], "", "", spec["desc"], 1,
        {"nodes": canvas_nodes, "edges": edges}, [], "全部", "一行一对象", "业务对象", "个", meta,
    ]


def _publish_models(base_url: str, catalog: dict, do_by_name: dict, biz_by_name: dict,
                    trace: list) -> dict:
    st, models_state = _req("GET", base_url + "/api/models")
    _raise_on_error(st, models_state, "读取模型目录")
    rev = models_state["rev"]
    old = models_state["state"]
    metrics = list(old.get("metrics") or [])
    biz_models = list(old.get("models") or [])
    relations = old.get("relations") or []
    config = old.get("config") or {}

    catalog_data = {o["name"]: o for o in catalog["data"]}
    catalog_biz = {o["name"]: o for o in catalog["biz"]}

    # ---- 指标草稿
    metric_drafts = []
    metric_published = []
    for i, spec in enumerate(METRICS):
        entry = catalog_data[spec["do_name"]]
        mid = f"m-seed-{spec['family']}"
        r = _metric_r(mid, spec, GROUP_IDX[spec["group"]], entry, state=0, checked=False)
        metric_drafts.append(r)
        metrics.append(r)
    trace.append({"step": "metric_draft", "count": len(metric_drafts)})

    # ---- 业务模型草稿（草稿阶段不挂指标绑定；指标发布后于第三阶段补绑）
    biz_drafts = []
    biz_bindings = []
    for i, spec in enumerate(BIZ_MODELS):
        edge_defs = spec["edges"]
        bindings = []
        if spec["binding_metric"]:
            bm = next((m for m in METRICS if m["name"] == spec["binding_metric"]), None)
            if bm:
                bindings.append({"id": f"m-seed-{bm['family']}", "name": bm["name"],
                                 "v": 1, "title": bm["title"]})
        biz_bindings.append(bindings)
        bid = f"b-seed-{spec['family']}"
        r = _biz_model_r(bid, spec, GROUP_IDX[spec["group"]], catalog_biz, edge_defs,
                         [], state=0, checked=False)
        biz_drafts.append(r)
        biz_models.append(r)
    trace.append({"step": "biz_model_draft", "count": len(biz_drafts)})

    def put_state(rev_no, metrics_arr, models_arr):
        body = {"rev": rev_no, "state": {
            "groups": GROUPS, "metrics": metrics_arr, "models": models_arr,
            "relations": relations, "config": config}}
        st, payload = _req("PUT", base_url + "/api/models", body)
        _raise_on_error(st, payload, "保存模型目录")
        return payload["rev"], payload["state"]

    # 第一阶段：全部草稿落库
    rev, _ = put_state(rev, metrics, biz_models)

    # 第二阶段：指标 0→1（checked=True）
    for r in metric_drafts:
        r[2] = 1
        r[15]["checked"] = True
        r[15]["logs"].append("人工 · 发布 v1")
    rev, _ = put_state(rev, metrics, biz_models)
    trace.append({"step": "metric_publish", "count": len(metric_drafts)})

    # 第三阶段：业务模型 0→1（此时指标已发布，补绑指标引用）
    for r, bindings in zip(biz_drafts, biz_bindings):
        r[2] = 1
        r[15]["checked"] = True
        r[15]["bindings"] = bindings
        r[15]["logs"].append("人工 · 发布 v1")
    rev, _ = put_state(rev, metrics, biz_models)
    trace.append({"step": "biz_model_publish", "count": len(biz_drafts)})

    # 回读结果
    st, final = _req("GET", base_url + "/api/models")
    _raise_on_error(st, final, "回读模型目录")
    return _model_summary_from_state(final)


# ----------------------------------------------------------------------------
# 现状回读 / manifest
# ----------------------------------------------------------------------------
def _read_current(base_url: str) -> dict:
    st, srcs = _req("GET", base_url + "/api/v1/sources")
    _raise_on_error(st, srcs, "回读来源列表")
    st, dos = _req("GET", base_url + "/api/v2/objects")
    _raise_on_error(st, dos, "回读数据对象列表")
    st, bos = _req("GET", base_url + "/api/v3/objects")
    _raise_on_error(st, bos, "回读业务对象列表")
    st, catalog = _req("GET", base_url + "/catalog9.json")
    _raise_on_error(st, catalog, "回读 catalog9")
    st, models_state = _req("GET", base_url + "/api/models")
    _raise_on_error(st, models_state, "回读模型目录")
    return {"sources": srcs["sources"], "data_objects": dos["objects"],
            "biz_objects": bos["objects"], "catalog": catalog,
            "models": models_state}


def _model_summary_from_state(models_state: dict) -> dict:
    out_metrics, out_biz = [], []
    for r in models_state["state"]["metrics"]:
        m = r[15]
        out_metrics.append({"id": m["id"], "family": m.get("family"), "name": r[0],
                            "title": m.get("title"), "v": r[8], "state": r[2],
                            "checked": bool(m.get("checked"))})
    for r in models_state["state"]["models"]:
        m = r[15]
        out_biz.append({"id": m["id"], "family": m.get("family"), "name": r[0],
                        "title": m.get("title"), "v": r[8], "state": r[2],
                        "path": m.get("path"), "route": m.get("route")})
    return {"rev": models_state["rev"], "metrics": out_metrics, "biz_models": out_biz}


def _build_manifest(base_url: str, current: dict, tables: list, do_list: list,
                     biz_list: list, models: dict) -> dict:
    name_map = {}
    for b in current["biz_objects"]:
        name_map[b["name"]] = f"{b['name']} · v{b.get('published_version_no')} · {b['id']}"
    return {
        "base_url": base_url,
        "generated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "sources": [{"id": s["id"], "name": s["name"]} for s in current["sources"]
                    if s["name"].startswith(SOURCE_PREFIX)],
        "tables": [{"id": t["table_id"], "table_name": t["table_name"],
                     "row_count": t["row_count"], "valid_rows": t["valid_rows"],
                     "bad_rows": t["bad_rows"], "mapping_status": t["mapping_status"],
                     "enabled": t["enabled"]} for t in tables],
        "data_objects": [{"id": o["id"], "name": o["name"], "status": o["status"],
                          "published_version_no": o["published_version_no"]} for o in do_list],
        "biz_objects": [{"id": o["id"], "name": o["name"], "status": o["status"],
                         "published_version_no": o["published_version_no"],
                         "preview_nonempty": o.get("preview_nonempty")} for o in biz_list],
        "metrics": models.get("metrics", []),
        "biz_models": models.get("biz_models", []),
        "model_rev": models.get("rev"),
        "object_name_map": name_map,
        "counts": {
            "sources": sum(1 for s in current["sources"] if s["name"].startswith(SOURCE_PREFIX)),
            "tables": len(tables),
            "data_objects": len(do_list),
            "biz_objects": len(biz_list),
            "metrics_published": sum(1 for m in models.get("metrics", []) if m["state"] == 1),
            "biz_models_published": sum(1 for m in models.get("biz_models", []) if m["state"] == 1),
        },
    }


def _already_seeded(current: dict) -> bool:
    src_ok = sum(1 for s in current["sources"] if s["name"].startswith(SOURCE_PREFIX)) >= len(TABLES)
    do_ok = sum(1 for o in current["data_objects"] if o["status"] == "published") >= len(TABLES)
    bo_ok = sum(1 for o in current["biz_objects"] if o["status"] == "published") >= len(BIZ_OBJECTS)
    return src_ok and do_ok and bo_ok


# ----------------------------------------------------------------------------
# 主入口
# ----------------------------------------------------------------------------
def seed_if_needed(base_url: str = DEFAULT_BASE_URL, sap_config_path: str = DEFAULT_SAP_CONFIG,
                   manifest_path: str | None = None, force: bool = False) -> dict:
    """幂等导入产销种子。返回 manifest dict。

    :param base_url: 已启动建模后端的根地址
    :param sap_config_path: 自定义 SAP 目录（仅供启动后端使用，导入流程不直接消费）
    :param manifest_path: 落盘 manifest 的 JSON 路径；为空则不落盘
    :param force: 不删除历史；仅在全新空库执行首次导入（重复调用仍走幂等回读）
    """
    trace: list = []
    current = _read_current(base_url)
    if _already_seeded(current) and not force:
        st, tbls = _req("GET", base_url + "/api/v1/tables")
        _raise_on_error(st, tbls, "回读表列表")
        seed_source_ids = {s["id"] for s in current["sources"] if s["name"].startswith(SOURCE_PREFIX)}
        idle_tables = [{"id": t["id"], "table_id": t["id"], "table_name": t["table_name"],
                         "row_count": None, "valid_rows": None, "bad_rows": None,
                         "mapping_status": t["mapping_status"], "enabled": bool(t["enabled"])}
                        for t in tbls["tables"] if t["source_id"] in seed_source_ids]
        idle_models = _model_summary_from_state(current["models"])
        manifest = _build_manifest(base_url, current, idle_tables, current["data_objects"],
                                  current["biz_objects"], idle_models)
        manifest["idempotent_hit"] = True
        trace.append({"step": "idempotent_skip"})
        manifest["trace"] = trace
        if manifest_path:
            Path(manifest_path).write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
        return manifest

    # 1) 来源 / 表
    tables = []
    for spec in TABLES:
        tables.append(_import_table(base_url, spec, trace))

    # 2) 数据对象
    do_list = []
    do_by_name = {}
    for t in tables:
        do = _create_data_object(base_url, t, trace)
        do_list.append(do)
        do_by_name[do["name"]] = do

    # 3) 业务对象
    biz_list = []
    biz_by_name = {}
    for biz_spec in BIZ_OBJECTS:
        bo = _create_biz_object(base_url, biz_spec, do_by_name, trace)
        biz_list.append(bo)
        biz_by_name[bo["name"]] = bo

    # 4) 模型
    st, catalog = _req("GET", base_url + "/catalog9.json")
    _raise_on_error(st, catalog, "导入后回读 catalog9")
    models = _publish_models(base_url, catalog, do_by_name, biz_by_name, trace)

    current = _read_current(base_url)
    manifest = _build_manifest(base_url, current, tables, do_list, biz_list, models)
    manifest["idempotent_hit"] = False
    manifest["trace"] = trace
    if manifest_path:
        Path(manifest_path).parent.mkdir(parents=True, exist_ok=True)
        Path(manifest_path).write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    return manifest


def main():
    ap = argparse.ArgumentParser(description="产销演示种子导入脚本")
    ap.add_argument("--base", default=DEFAULT_BASE_URL, help="后端根地址，如 http://127.0.0.1:18869")
    ap.add_argument("--sap-config", default=DEFAULT_SAP_CONFIG, help="自定义 SAP 目录 JSON 路径")
    ap.add_argument("--manifest", default="", help="manifest 落盘路径（JSON）")
    ap.add_argument("--force", action="store_true", help="不删除历史；重复调用仍按幂等回读处理")
    args = ap.parse_args()
    manifest = seed_if_needed(base_url=args.base, sap_config_path=args.sap_config,
                              manifest_path=args.manifest or None, force=args.force)
    print(json.dumps({"counts": manifest["counts"], "model_rev": manifest["model_rev"],
                      "idempotent_hit": manifest["idempotent_hit"]}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
