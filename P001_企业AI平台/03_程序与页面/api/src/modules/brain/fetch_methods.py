"""Method dictionary. Only registered adapters can read a source."""
from pathlib import Path
import json
import re
import sqlite3
from contextlib import closing
from engine import ApiError

GROUPS = [
    ('D01','动态参数化 SQL','实时','已授权的关系数据库', [('SQL','参数化 SQL')]),
    ('D02','预定义查询','按源端刷新','固定口径和高频查询', [('VIEW','数据库视图'),('TEMPLATE','SQL 模板'),('PROC','只读存储过程')]),
    ('D03','已物化数据','按批次','企业已有数仓或分析副本', [('ETL','ETL 结果'),('ELT','ELT 结果')]),
    ('D04','接口与数据服务','按接口契约','业务系统授权接口', [('REST','REST API'),('RFC','SAP RFC'),('ODP','SAP ODP'),('CDS','SAP CDS 服务'),('ODATA','OData')]),
    ('D05','图查询','按图版本','关系分析或授权的虚拟图', [('GRAPH','图数据库查询'),('VIRTUAL','虚拟图查询')]),
    ('D07','文件与非关系存储','按来源版本','文件和专用存储', [('FILE','已接入文件快照'),('NOSQL','NoSQL 查询'),('OBJECT','对象存储读取')])
]
ADAPTERS = {'D04.RFC':'SAP 建模取样','D07.FILE':'文件快照取样'}
BUILTIN = {group+'.'+suffix:dict(code=group+'.'+suffix, name=name, group=group,
           timing=timing, usage=usage, enabled=True)
           for group,_,timing,usage,items in GROUPS for suffix,name in items}
FIELDS = {'code','name','group','timing','usage','enabled'}


def catalog(directory, change=None):
    items = BUILTIN.copy()
    version = 0
    with closing(sqlite3.connect(directory/'models.sqlite',timeout=5)) as db:
        if change is not None:
            db.execute('BEGIN IMMEDIATE')
            db.execute('CREATE TABLE IF NOT EXISTS fetch_methods(code TEXT PRIMARY KEY, item TEXT NOT NULL, revision INTEGER NOT NULL)')
        if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fetch_methods'").fetchone():
            for code, text, rev in db.execute('SELECT code,item,revision FROM fetch_methods ORDER BY code'):
                items[code] = json.loads(text)
                version = max(version,rev)
        if change is not None:
            if not isinstance(change,dict) or set(change)!={'revision','item','action'} or not isinstance(change['item'],dict):
                raise ApiError(400,'METHOD_INPUT','请提交目录版本及方式定义。')
            if type(change['revision']) is not int or change['revision']!=version:
                raise ApiError(409,'METHOD_STALE','目录已更新，请刷新后重试。')
            item=change['item']
            if set(item)!=FIELDS or type(item['enabled']) is not bool:
                raise ApiError(422,'METHOD_FIELDS','仅允许维护取数方式的基本信息与状态。')
            for field,limit in [('code',40),('name',48),('group',3),('timing',32),('usage',160)]:
                value=item[field]
                if not isinstance(value,str) or not 0<len(value.strip())<=limit:
                    raise ApiError(422,'METHOD_VALUE','请填写完整的编码、名称、分类、时效和适用场景，并检查长度。')
                item[field]=value.strip()
            code=item['code']
            if item['group'] not in {g[0] for g in GROUPS} or not re.fullmatch(item['group']+r'\.[A-Z][A-Z0-9_]{0,35}',code):
                raise ApiError(422,'METHOD_CODE','编码须为分类码加英文标识，例如 D04.RFC。')
            if change['action'] not in ('add','edit') or (code in items)!=(change['action']=='edit'):
                raise ApiError(409,'METHOD_CODE_CONFLICT','编码已存在或要编辑的方式不存在。')
            if any(k!=code and v['name'].casefold()==item['name'].casefold() for k,v in items.items()):
                raise ApiError(409,'METHOD_EXISTS','取数方式名称重复。')
            if code in BUILTIN and item['name']!=BUILTIN[code]['name']:
                raise ApiError(422,'METHOD_BUILTIN','系统方式名称固定。')
            version+=1
            db.execute('INSERT OR REPLACE INTO fetch_methods VALUES(?,?,?)',(code,json.dumps(item,ensure_ascii=False),version))
            db.commit()
            items[code]=item
    return dict(revision=version,groups=[dict(code=g[0],name=g[1]) for g in GROUPS],
                items=[dict(v,builtin=k in BUILTIN,adapter=ADAPTERS.get(k)) for k,v in items.items()])


def sample_method(directory, is_sap):
    directory=Path(directory)
    code='D04.RFC' if is_sap else 'D07.FILE'
    if (directory/'coordination.sqlite').exists():
        import capability_center
        capability_center.check_directory(directory,[code,'MODEL.SAMPLING','QUERY.PLAN'])
    method=next(m for m in catalog(directory)['items'] if m['code']==code)
    if not method['enabled']:
        raise ApiError(409,'METHOD_DISABLED',method['name']+' 已停用，请在配置管理 → 取数方式中启用。')
    return method
