# -*- coding: utf-8 -*-
"""
规范化 / 哈希 / 版本派生（阶段一适配版）

来源：任务39 A 集成/core/canonical.py（只读复制，最小适配）。
保留：normalize_cell / infer_type 语义不变。
适配：
  · 结构签名 structure_sha256 必须含 header_row + 原始列名列表（修复旧版 R-04：
    仅改列名、数据不变也必须判为结构变化，不得因内容哈希命中而跳过告警）。
  · 内容签名 content_sha256 只含规范化数据行（逐行逐列去首尾空白、空值记 ""，
    不含表头名、不含标题行），列序按表头。
"""
import hashlib
import json
import re
from decimal import Decimal, InvalidOperation

CANON_VERSION = "canon-phase1-1.0"
NUM_RE = re.compile(r"^[+-]?\d{1,3}(,\d{3})*(\.\d+)?$|^[+-]?\d+(\.\d+)?$")
DATE_RE = re.compile(r"^\d{4}[-/]\d{1,2}[-/]\d{1,2}$")
DECIMAL_COMMA = re.compile(r"^[+-]?\d{1,3}(\.\d{3})*,\d+$")
INT_TYPES = ("int", "integer")
NUM_TYPES = ("number", "int", "integer", "decimal", "qty", "price")


def _parse_number(s: str):
    if DECIMAL_COMMA.match(s):
        s = s.replace(".", "").replace(",", ".")
    else:
        s = s.replace(",", "")
    try:
        number = Decimal(s)
        return number if number.is_finite() else None
    except InvalidOperation:
        return None


def normalize_cell(value, declared_type: str = "", scale=None) -> str:
    """按声明类型/标度规范化单元格；规则沿用旧 canon-1.1 §2。"""
    if value is None:
        return ""
    s = str(value).replace("\r\n", "\n").replace("\r", "\n").strip()
    if not s:
        return ""
    if declared_type in NUM_TYPES:
        f = _parse_number(s)
        if f is None:
            return s
        if declared_type in INT_TYPES or scale == 0:
            return str(int(round(f)))
        if scale is None:
            text = str(f)
            return text.rstrip("0").rstrip(".") if "." in text and "E" not in text else text
        return f"{f:.{scale}f}"
    return s


def infer_type(value: str) -> str:
    if value == "":
        return "text"
    if NUM_RE.match(value):
        return "number"
    if DATE_RE.match(value):
        return "date"
    return "text"


def structure_signature(header_row: int, columns: list) -> str:
    """结构签名：标题行 + 原始列名列表（改列名/改标题行/增删列/改序均变化）。"""
    payload = json.dumps([header_row, list(columns)], ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def content_signature(body: list, columns: list) -> str:
    """内容签名：规范化数据行；不含表头名与标题行。"""
    lines = []
    n = len(columns)
    for row in body:
        cells = [normalize_cell(row[i] if i < len(row) else None) for i in range(n)]
        lines.append("\t".join(cells))
    return hashlib.sha256("\n".join(lines).encode("utf-8")).hexdigest()


def unique_header(header: list) -> list:
    """重名列按列位置唯一化：`备注` 第 6/7 列 → `备注#6` / `备注#7`（1 起列位）。

    对外展示仍用原始名 + pos；此处仅供行分类内部按键区分。
    """
    counts = {}
    for name in header:
        n = "" if name is None else str(name).strip()
        counts[n] = counts.get(n, 0) + 1
    out, seen = [], {}
    for i, name in enumerate(header):
        n = "" if name is None else str(name).strip()
        if counts[n] > 1:
            seen[n] = seen.get(n, 0) + 1
            out.append(f"{n}#{i + 1}")
        else:
            out.append(n)
    return out
