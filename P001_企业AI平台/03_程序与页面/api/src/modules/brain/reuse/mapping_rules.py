# -*- coding: utf-8 -*-
"""
自动映射规则（阶段一新增；契约第 3 节）

- 表头归一化：去首尾空白、去全角空格、英文转大写；
- 同义词表命中 → 标准业务名；
- 未命中：含中文 → label=raw（auto）；纯 ASCII 编码（如 ZZEXT）→ label=""、pending；
- 角色五选一：关联键 / 普通属性 / 数值字段 / 单位字段 / 时间字段。
"""
import re

ROLES = ("关联键", "普通属性", "数值字段", "单位字段", "时间字段")

# 标准业务名 -> 同义别名（别名归一化后比较）
SYNONYMS = {
    "物料编码": ["MATNR", "物料编号", "物料代码", "物料号"],
    "物料描述": ["MAKTX", "物料描述"],
    "物料名称": ["物料名称", "品名"],
    "物料组": ["MATKL"],
    "基本单位": ["单位", "MEINS"],
    "状态": ["MSTAE"],
    "语言": ["语言代码", "SPRAS", "LANG", "LANGUAGE"],
    "短文本": ["简短描述"],
    "工厂": ["WERKS", "PLANT"],
    "采购组": ["EKGRP"],
    "计划员": ["DISPO"],
    "最小起订量": ["MOQ", "最小订货量"],
    "技术图号": ["图号", "图纸号", "TECH_DRAW_NO", "DRAW_NO"],
}

KEY_LABELS = {"物料编码", "工厂", "语言", "供应商编码", "采购订单号", "行号",
              "销售订单号", "库存地点"}

_QTY_KEYWORDS = ("数量", "金额", "价格", "天数", "比例", "起订", "库存")
_ASCII_RE = re.compile(r"^[A-Z0-9_\-\./]+$")


def normalize_header(raw: str) -> str:
    s = (raw or "").replace("\u3000", " ").strip()
    s = re.sub(r"\s+", " ", s)
    return s.upper() if s.isascii() else s


def lookup(raw: str):
    """返回命中的标准业务名；未命中返回 None。"""
    norm = normalize_header(raw)
    if not norm:
        return None
    for std, aliases in SYNONYMS.items():
        if norm == std.upper() or any(norm == a.upper() for a in aliases):
            return std
    return None


def role_for(label: str) -> str:
    if label in KEY_LABELS:
        return "关联键"
    if "日期" in label or "时间" in label:
        return "时间字段"
    if "单位" in label:
        return "单位字段"
    if any(k in label for k in _QTY_KEYWORDS):
        return "数值字段"
    return "普通属性"


def _is_pure_ascii_code(raw: str) -> bool:
    return bool(_ASCII_RE.match(normalize_header(raw))) and not re.search(r"[一-鿿]", raw)


def auto_entry(pos: int, raw: str) -> dict:
    """生成单条自动映射记录。"""
    std = lookup(raw)
    if std is not None:
        label, status = std, "auto"
    elif re.search(r"[一-鿿]", raw or ""):
        label, status = raw.strip(), "auto"
    else:
        label, status = "", "pending"
    return {"pos": pos, "raw": raw, "label": label, "role": role_for(label),
            "status": status, "manual": False, "note": ""}


def auto_map(columns_raw: list) -> list:
    """按原始列名列表生成整表自动映射。"""
    return [auto_entry(i, raw) for i, raw in enumerate(columns_raw)]


def mapping_status_of(mapping: list) -> str:
    """complete：所有字段 label 非空；否则 pending。"""
    return "complete" if all(m.get("label", "") for m in mapping) else "pending"


def key_fields(mapping: list) -> list:
    return [m["label"] for m in mapping if m.get("role") == "关联键"]
