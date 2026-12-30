"""Explicit, local business-language rules. No model or provider calls."""
from datetime import date
import re
from engine import ApiError

FIELDS = {
    "material": ("物料编码", "物料号", "料号", "物料代码"),
    "plant": ("工厂", "工厂编码", "工厂代码", "工厂编号"),
    "date": ("库存日期", "快照日期", "日期", "统计日期", "库存时点", "业务日期"),
    "unit": ("单位", "计量单位", "基本计量单位"),
}
MEASURES = {
    "库存数量": ("库存", "库存数量", "库存量", "库存总量", "结存数量", "总库存", "库存合计", "库存数量合计"),
    "可用库存": ("可用库存", "可用库存数量", "可用库存量", "可用库存总量"),
    "在库数量": ("在库数量", "在库库存"),
}
CODE = r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}"
DATE = r"\d{4}(?:-\d{2}-\d{2}|/\d{2}/\d{2}|年\d{1,2}月\d{1,2}日)"


def normalize_date(value):
    raw = str(value).strip().replace("年","-").replace("月","-").rstrip("日").replace("/", "-")
    try:
        if not re.fullmatch(r"\d{4}-\d{1,2}-\d{1,2}", raw):
            raise ValueError
        return date(*map(int,raw.split("-"))).isoformat()
    except ValueError:
        raise ApiError(422, "DATE", "日期缺失或无法识别，请使用年-月-日。")


def clarify():
    raise ApiError(400, "QUESTION",
                   "请确认物料、工厂、日期和数量口径。例如“查询2026-12-25工厂1100物料QA025的库存”。",
                   {"confidence":"需确认","action":"补充条件后重新查询"})


def parse_question(text):
    if not isinstance(text, str) or not 0 < len(text) <= 120:
        clarify()
    # Keep adjacent codes distinct. Unconsumed words are never silently discarded.
    text = re.sub(r"^(?:请问|请帮我|请|帮我)?(?:查询|查一下|查看|查)?", "", text.strip())
    text = re.sub(r"(?:有多少|是多少|多少)?[？?。]?$", "", text).strip()
    names = {n:k for k, words in MEASURES.items() for n in words}
    hits = list(re.finditer("|".join(sorted(names,key=len,reverse=True)), text))
    if len(hits) != 1:
        clarify()
    hit = hits[0]
    rest = (text[:hit.start()]+" "+text[hit.end():]).strip()
    slots = dict(material=None, plant=None, date=None, measure=names[hit[0]])
    patterns = [
        ("date", rf"(?:日期|快照日期)?\s*({DATE})"),
        ("plant", rf"(?:工厂编码|工厂代码|工厂)\s*[:：]?\s*({CODE})"),
        ("plant", rf"({CODE})\s*工厂"),
        ("material", rf"(?:物料编码|料号|物料)\s*[:：]?\s*({CODE})"),
        ("material", rf"({CODE})"),
    ]
    while rest:
        for slot, pattern in patterns:
            match = re.match(pattern, rest)
            if not match:
                continue
            if slots[slot] is not None:
                clarify()
            slots[slot] = normalize_date(match[1]) if slot=="date" else match[1]
            rest = rest[match.end():].lstrip(" ，,的")
            break
        else:
            clarify()
    return {"intent":"库存数量查询", "confidence":"规则完整命中", "slots":slots,
            "term":hit[0]}


def filter_rows(rows, slots, mapping, source_cols):
    fields = {}
    for slot, aliases in FIELDS.items():
        matches = [k for k,v in mapping.items() if k in aliases or v in aliases]
        if len(matches)>1 or (not matches and
                (slots.get(slot) or set(aliases).intersection(source_cols))):
            raise ApiError(422, "MAPPING", f"请确认唯一的{aliases[0]}属性映射。")
        if matches:
            fields[slot] = matches[0]
    if "date" in fields:
        times = {normalize_date(r[fields["date"]]) for r in rows}
        if not slots["date"] and len(times)>1:
            raise ApiError(409, "DATE_REQUIRED", "图谱含多个库存时点，请指定日期，不能跨日相加。")
        if times and not slots["date"]:
            slots["date"] = next(iter(times))
    for slot in ("material","plant","date"):
        if slots[slot]:
            convert = normalize_date if slot=="date" else str
            rows = [r for r in rows if convert(r[fields[slot]]) == slots[slot]]
    return rows, fields
