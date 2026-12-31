# -*- coding: utf-8 -*-
"""
文件读取与编码判定（阶段一适配版）

来源：任务39 A 集成/core/file_reader.py（只读复制，最小适配）。
保留：detect_decode / _read_csv / _read_xlsx 思路；zipfile+XML 解析，不依赖 openpyxl。
适配：
  · 列出工作簿全部工作表（按 workbook.xml 顺序与名称，经 rels 定位目标 XML）；
  · 按 sheet 读取网格 + 指定 header_row 提取表头（合并单元格向上回填、空列名回退 _colN）；
  · 标题行自动探测（前 10 行，按非空列数兼顾结构化字段名、同义词命中优先、并列取最早）。
"""
from datetime import datetime, timedelta
import csv
import io
import re
import zipfile
import xml.etree.ElementTree as ET

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RNS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


class FileReadError(Exception):
    """解析失败；code 由调用层映射为契约错误码。"""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def detect_decode(raw: bytes):
    """返回 (text, encoding_label)。"""
    if raw.startswith(b"\xef\xbb\xbf"):
        return raw[3:].decode("utf-8"), "UTF-8-BOM"
    if raw.startswith(b"\xff\xfe") or raw.startswith(b"\xfe\xff"):
        return raw.decode("utf-16"), "UTF-16"
    try:
        return raw.decode("utf-8"), "UTF-8"
    except UnicodeDecodeError:
        return raw.decode("gbk"), "GBK"


def _col_index(ref: str) -> int:
    m = re.match(r"[A-Z]+", ref or "")
    if not m:
        return 0
    letters = m.group(0)
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def _shared_strings(zf: zipfile.ZipFile) -> list:
    shared = []
    if "xl/sharedStrings.xml" in zf.namelist():
        root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
        for si in root.findall(f"{NS}si"):
            shared.append("".join(t.text or "" for t in si.iter(f"{NS}t")))
    return shared


def _rels_map(zf: zipfile.ZipFile) -> dict:
    rels = {}
    name = "xl/_rels/workbook.xml.rels"
    if name in zf.namelist():
        root = ET.fromstring(zf.read(name))
        for rel in root:
            rels[rel.get("Id")] = rel.get("Target")
    return rels


def _resolve_target(target: str) -> str:
    if not target:
        return ""
    if target.startswith("/"):
        return target.lstrip("/")
    return "xl/" + target


def list_xlsx_sheets(raw: bytes) -> list:
    """按 workbook.xml 顺序返回 [{sheet_index, sheet_name, target}]。"""
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw))
    except zipfile.BadZipFile as exc:
        raise FileReadError("BAD_FILE", f"xlsx 不是有效压缩包：{exc}")
    names = zf.namelist()
    if "xl/workbook.xml" not in names:
        raise FileReadError("BAD_FILE", "xlsx 缺少 workbook.xml")
    rels = _rels_map(zf)
    wb = ET.fromstring(zf.read("xl/workbook.xml"))
    sheets = []
    for i, sh in enumerate(wb.iter(f"{NS}sheet")):
        rid = sh.get(RNS + "id")
        target = _resolve_target(rels.get(rid, ""))
        sheets.append({"sheet_index": i, "sheet_name": sh.get("name") or "",
                       "target": target})
    return sheets


class _ExcelDate(str):
    """解析值用于既有校验，序列值留作原文回放。"""
    def __new__(cls, value, raw):
        obj = super().__new__(cls, value)
        obj.raw = raw
        return obj


def _date_styles(zf):
    if "xl/styles.xml" not in zf.namelist():
        return set()
    root = ET.fromstring(zf.read("xl/styles.xml"))
    formats = {x.get("numFmtId"): x.get("formatCode", "") for x in root.iter(f"{NS}numFmt")}
    styles = set()
    for i, xf in enumerate(root.findall(f"{NS}cellXfs/{NS}xf")):
        fmt = xf.get("numFmtId", "0")
        code = re.sub(r'"[^"]*"|\\.|\[[^]]*\]', '', formats.get(fmt, "").split(";")[0])
        if fmt in {"14", "15", "16", "17", "22"} or re.search("[yd]", code, re.I):
            styles.add(str(i))
    return styles


def _excel_date(raw, mac):
    try:
        days = float(raw)
        if days < 0 or (not mac and 60 <= days < 61):
            return raw  # Excel 虚构的 1900-02-29 不作有效日期
        base = datetime(1904, 1, 1) if mac else datetime(1899, 12, 30)
        dt = base + timedelta(days=days + int(not mac and days < 60))
        return _ExcelDate(dt.isoformat() if dt.time() != datetime.min.time() else dt.date().isoformat(), raw)
    except (ValueError, OverflowError):
        return raw


def _sheet_grid(zf: zipfile.ZipFile, target: str, shared: list) -> list:
    if target not in zf.namelist():
        raise FileReadError("BAD_FILE", f"工作表目标文件不存在：{target}")
    root = ET.fromstring(zf.read(target))
    styles = _date_styles(zf)
    props = ET.fromstring(zf.read("xl/workbook.xml")).find(f"{NS}workbookPr")
    mac = props is not None and props.get("date1904") in ("1", "true")
    grid = []
    max_col = 0
    for row in root.iter(f"{NS}row"):
        cells = {}
        for c in row.findall(f"{NS}c"):
            ci = _col_index(c.get("r"))
            max_col = max(max_col, ci)
            t = c.get("t")
            if t == "s":
                v = c.find(f"{NS}v")
                cells[ci] = shared[int(v.text)] if v is not None and v.text is not None else None
            elif t == "inlineStr":
                is_el = c.find(f"{NS}is")
                cells[ci] = "".join(x.text or "" for x in is_el.iter(f"{NS}t")) if is_el is not None else None
            else:
                v = c.find(f"{NS}v")
                cells[ci] = v.text if (v is not None and v.text is not None) else None
                if cells[ci] and t in (None, "n") and c.get("s", "0") in styles:
                    cells[ci] = _excel_date(cells[ci], mac)
        grid.append([cells.get(i) for i in range(max_col + 1)])
    grid = [r + [None] * (max_col + 1 - len(r)) for r in grid]
    return grid


def _clean(v):
    if v is None:
        return ""
    s = str(v).strip()
    return s


def _extract_header(grid: list, header_row: int) -> list:
    """标题行内最近非空向上回填（合并单元格）；空列名回退 _colN。"""
    header = []
    ncol = max((len(r) for r in grid), default=0)
    for ci in range(ncol):
        val = None
        for r in range(min(header_row, len(grid))):
            if ci < len(grid[r]) and _clean(grid[r][ci]):
                val = _clean(grid[r][ci])
        header.append(val if val is not None else f"_col{ci + 1}")
    return header


def _drop_blank_rows(rows: list) -> list:
    return [r for r in rows if any(_clean(x) for x in r)]


def read_xlsx_grid(raw: bytes, sheet_index: int) -> dict:
    """先取网格（供标题行自动探测），不绑定 header_row。"""
    sheets = list_xlsx_sheets(raw)
    if not sheets:
        raise FileReadError("NO_SHEETS", "工作簿无工作表")
    if sheet_index < 0 or sheet_index >= len(sheets):
        raise FileReadError("BAD_SHEET", f"sheet_index={sheet_index} 不存在")
    target = sheets[sheet_index]["target"]
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw))
    except zipfile.BadZipFile as exc:
        raise FileReadError("BAD_FILE", f"xlsx 解析失败：{exc}")
    shared = _shared_strings(zf)
    grid = _sheet_grid(zf, target, shared)
    return {"sheet_name": sheets[sheet_index]["sheet_name"], "sheet_index": sheet_index,
            "grid": grid}


def read_xlsx(raw: bytes, sheet_index: int, header_row: int) -> dict:
    g = read_xlsx_grid(raw, sheet_index)
    grid = g["grid"]
    if header_row < 1:
        raise FileReadError("BAD_HEADER_ROW", "标题行必须 ≥ 1")
    if header_row > len(grid):
        raise FileReadError("BAD_HEADER_ROW", "标题行越界（超出工作表行数）")
    header = _extract_header(grid, header_row)
    body = _drop_blank_rows(grid[header_row:])
    if not body:
        raise FileReadError("BAD_HEADER_ROW", "标题行之下无数据行")
    return {"sheet_name": g["sheet_name"], "sheet_index": sheet_index, "header": header,
            "body": body, "grid": grid, "header_row": header_row}


def read_csv(raw: bytes, header_row: int) -> dict:
    try:
        text, encoding = detect_decode(raw)
    except UnicodeDecodeError as exc:
        raise FileReadError("BAD_FILE", f"CSV 编码解析失败：{exc}")
    reader = csv.reader(io.StringIO(text))
    rows = _drop_blank_rows(list(reader))
    if not rows:
        raise FileReadError("EMPTY_FILE", "CSV 无有效行")
    if header_row < 1 or header_row > len(rows):
        raise FileReadError("BAD_HEADER_ROW", "CSV 标题行越界")
    header = [h.strip() for h in rows[header_row - 1]]
    body = _drop_blank_rows(rows[header_row:])
    if not body:
        raise FileReadError("BAD_HEADER_ROW", "标题行之下无数据行")
    return {"sheet_name": "", "header": header, "body": body,
            "encoding": encoding, "header_row": header_row}


def _synonym_hits(values: list) -> int:
    """供标题行探测使用：命中同义词表的单元格数。"""
    from . import mapping_rules
    return sum(1 for v in values if v and mapping_rules.lookup(v) is not None)


def detect_auto_header(grid: list) -> dict:
    """前 10 行：非空单元格数最多、同义词命中优先；并列取最早。

    返回 {auto_header_row, candidates}（行号 1 起）。
    """
    candidates, best_key, best_row = [], None, 1
    for ri, row in enumerate(grid[:10]):
        nonempty = [_clean(c) for c in row if _clean(c)]
        if not nonempty:
            continue
        candidates.append(ri + 1)
        hits = _synonym_hits(nonempty)
        # 多个结构化字段名可弥补一列缺标题，避免更满的样本行挤掉字段行。
        identifiers = sum(bool(re.fullmatch(r"[A-Za-z]\w*_[A-Za-z]\w*", v)) for v in nonempty)
        structured = identifiers >= 2 and identifiers * 2 > len(nonempty)
        key = (len(nonempty) + int(structured), hits, structured, -ri)
        if best_key is None or key > best_key:
            best_key, best_row = key, ri + 1
    if not candidates:
        best_row = 1
    return {"auto_header_row": best_row, "candidates": candidates}
