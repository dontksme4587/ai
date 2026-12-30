"""知识库的批次导入、反馈、适用性核对及显式 SAP 字典核验。"""
import base64
import io
import csv
import json
import zipfile
import xml.etree.ElementTree as ET
from contextlib import closing
from datetime import date
import brain_config
from engine import ApiError
from reuse import file_reader
import knowledge_support as ks
from knowledge_support import require, identity

COLUMNS={'知识类型':'kind','标准名称':'preferred_name','技术名称':'technical_name','系统':'system_name','模块':'module','业务域':'domain','别名':'aliases','定义':'definition','依据':'evidence','产品版本':'product_version','生效日期':'valid_from','失效日期':'valid_to','连接方式':'join','关联基数':'cardinality','适用粒度':'grain','关联字段对':'pairs'}

def grid(body):
    try:
        raw=base64.b64decode(body.get('file',''),validate=True)
        sheets=[]
        selected=body.get('sheet')
        if raw.startswith(b'PK'):
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                require(sum(i.file_size for i in z.infolist())<=brain_config.number('knowledge','max_unpacked_bytes'),'工作簿解压后超限，请拆分。')
                require(not any(path.lower().endswith('vbaproject.bin') for path in z.namelist()),'不支持含宏的文件。')
                tabs=file_reader.list_xlsx_sheets(raw)
                require(tabs,'工作簿中没有目录页。')
                states=[node.get('state','visible') for node in ET.fromstring(z.read('xl/workbook.xml')).iter(file_reader.NS+'sheet')]
                require(all(state=='visible' for state in states),'检测到隐藏工作表，请移除后再导入。')
                sheets=[t['sheet_name'] for t in tabs]
                require(all(sheets) and len(set(sheets))==len(sheets),'工作表名称为空或重复。')
                if selected is None and len(sheets)>1:
                    require(not body.get('selected'),'请先选择工作表并预检。')
                    return sheets,None,None,None
                selected=sheets[0] if selected is None else selected
                require(selected in sheets,'找不到指定工作表，请重新选择。')
                tab=tabs[sheets.index(selected)]
                for el in ET.fromstring(z.read(tab['target'])).iter():
                    require(el.get('hidden','0') not in ('1','true') and el.tag.split('}')[-1]!='f','所选工作表含隐藏内容或公式，请选择纯数据目录页。')
                    if el.tag.endswith('}c'):
                        require(file_reader._col_index(el.get('r','A1'))<len(COLUMNS),'请仅保留模板列。')
            rows=file_reader.read_xlsx_grid(raw,tab['sheet_index'])['grid']
        else:
            require(selected is None,'CSV 无需指定工作表。')
            text,_=file_reader.detect_decode(raw)
            rows=list(csv.reader(io.StringIO(text)))
        require(len(rows)>1,'请按模板填写至少一条知识。')
        header=[str(s).strip().lstrip('\ufeff') for s in rows[0]]
        require(set(header)<=COLUMNS.keys() and len(set(header))==len(header) and {'知识类型','标准名称','定义','依据'}<=set(header),'请使用模板列名，不能添加交易字段、重复列或空列。')
        return sheets,selected,header,rows[1:]
    except ApiError:raise
    except (ValueError,TypeError,KeyError,IndexError,ET.ParseError,csv.Error,zipfile.BadZipFile,file_reader.FileReadError) as exc:
        raise ApiError(422,'IMPORT_FORMAT','请使用有效的 CSV 或 XLSX 目录模板。') from exc

LABELS={'SAP 表名':'表名','SAP 字段名':'字段名','术语名称':'术语','业务规则':'规则名称','字段名称':'字段名','技术字段名':'字段名','技术表名':'表名',
        '适用系统':'系统','来源系统':'系统','系统名称':'系统','字段描述':'字段说明','表描述':'表说明','术语定义':'定义'}
DESCRIPTIONS=('定义','说明','描述','规则内容','字段说明','表说明','释义','含义')

def directory_header(cols):
    keys={LABELS.get(x,x) for x in cols}
    return bool(keys.intersection(('知识类型','术语','规则名称','字段名','表名')) and keys.intersection(DESCRIPTIONS))


def directory_cells(cells):
    """只按明示表头和字段识别，缺少系统等上下文时不推测。"""
    c={LABELS.get(k,k):str(v).strip() for k,v in cells.items() if v}
    if len(c)!=sum(bool(v) for v in cells.values()):return {}
    if '知识类型' in c and '标准名称' in c:
        return c
    for key,kind in [('术语','术语'),('规则名称','业务规则'),('字段名','SAP 字段'),('表名','SAP 表')]:
        if key not in c:continue
        definition=next((c[k] for k in DESCRIPTIONS if k in c),None)
        if not definition:return {}
        tech=c.get('技术名称','')
        if key in ('表名','字段名'):
            # 普通数据库的字段清单不能直接当作 SAP 资产。
            if not (c.get('知识类型')==kind or 'SAP' in c.get('系统','').upper()
                    or any(k.startswith('SAP ') for k in cells)):
                return {}
            tech=c[key]
            if key=='字段名' and '.' not in tech and c.get('表名'):tech=c['表名']+'.'+tech
        return {**c,'知识类型':kind,'标准名称':c.get('标准名称') or (definition if key in ('字段名','表名') else c[key]),
                '定义':definition,'技术名称':tech}
    return {}


def candidates(parts):
    import re
    headers=None
    previous=None
    for part in parts:
        cells=part['cells']
        if not cells:
            text=part['text'].strip()
            if text.startswith(('|','｜')):text=text[1:]
            if text.endswith(('|','｜')):text=text[:-1]
            cols=[x.strip() for x in re.split(r'[|｜\t]',text)]
            scope=(part['topic'],part['location'].split(' · 第')[0])
            if scope!=previous:headers=None
            previous=scope
            if len(cols)<2:
                headers=None
                continue
            if all(re.fullmatch(r':?-{2,}:?',x) for x in cols):continue
            if directory_header(cols):
                headers=cols if all(cols) and len(set(cols))==len(cols) else None
                continue
            if not headers or len(cols)!=len(headers):
                headers=None
                continue
            cells=dict(zip(headers,cols))
        else:
            headers=None
        normalized=directory_cells(cells)
        if normalized:yield dict(part,cells=normalized)


def batch(engine,body,preview=None):
    parts=[]
    if preview:
        doc,parts=preview
        uid,v=doc['id'],doc['version']
    elif 'document' in body:
        import knowledge_documents as docs
        require(isinstance(body['document'],dict),'请选择资料。')
        with closing(engine._conn()) as db:
            doc=docs.document(db,body['document'])
            uid,v=docs.ref(doc)
            require(v==db.execute('SELECT MAX(version) FROM knowledge_file WHERE id=?',(uid,)).fetchone()[0],'请使用最新资料。')
            parts=[docs.block(r) for r in db.execute('SELECT * FROM knowledge_block WHERE id=? AND version=? ORDER BY n',(uid,v))]
    if preview or 'document' in body:
        parts=list(candidates(parts))
        sheets,sheet,header=[],doc['name'],list(COLUMNS)
        rows=[[p['cells'].get(k,'') for k in header] for p in parts]
        if not parts:return dict(batch=None,rows=[],sheet=sheet,sheets=[])
    else:
        sheets,sheet,header,rows=grid(body)
    if header is None:return dict(sheets=sheets,choose_sheet=True)
    if preview and len(rows)>brain_config.number('knowledge','max_import_rows'):
        return dict(batch=None,rows=[],warning='目录候选超过单批限制，本次仅留存原件。')
    require(len(rows)<=brain_config.number('knowledge','max_import_rows'),'导入行数超限，请拆分。')
    from guided import digest
    batch_id=digest([uid,v,sheet,header,rows] if parts else [sheet,header,rows])
    selected=body.get('selected',[])
    require(isinstance(selected,list) and (not selected or body.get('batch')==batch_id),'文件已变化，请重新预检。')
    kinds={v:k for k,v in ks.KINDS.items()}
    output=[]
    with engine._lock:
        exists={identity(e):e for e in engine.list_entries()+ks.published_entries(engine)}
        for n,row in enumerate(rows,2):
            if not any(row):continue
            result=dict(line=n,name=row[1] if parts else '',technical=row[2] if parts else '',kind=row[0] if parts else '',location=parts[n-2]['location'] if parts else '')
            output.append(result)
            try:
                require(len(row)<=len(header),'存在未声明的列。')
                item={COLUMNS[h]:str(x or '').strip() for h,x in zip(header,row)}
                require(not any(x.startswith(('=','@','+','-')) for x in item.values()),'疑似公式，请移除后重新导入。')
                if parts:
                    part=parts[n-2]
                    item['evidence']=[dict(text=item.get('evidence') or part['location'],
                        source=dict(id=uid,version=v,n=part['n'],value=part['text'],target=None,name=doc['name'],location=part['location']))]
                require(item.get('kind') and item.get('definition') and item.get('evidence'),'缺少类型、定义或依据。')
                item['kind']=kinds.get(item['kind'],item['kind'])
                item['origin']='导入'
                item['relation_spec']={k:item.pop(k) for k in ('join','cardinality','grain','pairs') if item.get(k)}
                p=engine._entry_payload(item)
                ks.require_relation(p)
                ks.check_entry(p)
                if p['kind'] in ('sap_table','sap_field'): require(p['technical_name'] and p['system_name'],'请补全技术名和适用系统。')
                key=identity(p)
                old=exists.get(key)
                result.update(relation_spec=p['relation_spec'],name=p['preferred_name'],technical=p['technical_name'],definition=p['definition'],evidence=p['evidence'][0]['text'])
                if old:
                    result.update(status='重复，已跳过' if all(old[k]==p[k] for k in p if k!='origin') else '同标识内容不同，请核对后修订',existing=old.get('id'),previous=old['definition'])
                    continue
                exists[key]=p
                # 结构化表格且字段、类型、定义和证据均完整时可确定入库。
                # 普通正文或语义边界不充分的候选仍允许人工确认，不自动勾选。
                certain=bool(parts and part.get('cells') and p.get('kind') in ks.KINDS.values()
                             and p.get('preferred_name') and p.get('definition') and p.get('evidence'))
                certainty='确定性工具生成' if certain else '大模型解析'
                p['aliases']=[x for x in p.get('aliases',[]) if x not in ('确定性','待确认','确定性工具生成','大模型解析')]+[certainty]
                result.update(status='可导入' if certain else '待确认',ready=True,
                              certainty=certainty,
                              confidence=0.98 if certain else 0.62,
                              auto_selected=certain)
                if n in selected:
                    saved=engine.save_entry(p)
                    result.update(status='已存草稿',ready=False,id=saved['id'],version=saved['version_no'])
            except ApiError as e:result['status']=e.message
        if selected:
            with closing(engine._conn()) as db,db:
                engine._audit(db,'batch',batch_id,0,'import',[[x['line'],x.get('id'),x.get('version'),x['status']] for x in output])
    return dict(batch=batch_id,rows=output,sheet=sheet,sheets=sheets)

def run(h,action,body):
    engine=h.knowledge
    require(isinstance(body,dict),'请检查提交内容。')
    if action=='import':return batch(engine,body)
    if action=='verify':
        import guided
        require(body.get('confirmed') is True and body.get('source') and body.get('name'),'请确认目标系统与技术表名。')
        info=guided.metadata(h,body)
        with closing(engine._conn()) as db,db:
            info['trace']=engine._audit(db,'source',body['source'],0,'verify',dict(table=body['name'],fields=len(info['fields']),keys=info['keys']))
        return info
    e=engine.get_entry(body.get('id',''))
    version=str(body.get('version',''))
    require(version.isdigit(),'请指定知识版本。')
    e=engine.get_entry(e['id'],version)
    if action=='feedback':
        note=str(body.get('note','')).strip()
        ks.precheck(note)
        require(note,'请填写反馈。')
        with closing(engine._conn()) as db,db:
            return dict(trace=engine._audit(db,'entry',e['id'],version,'feedback',dict(note=note)))
    require(e['state']==ks.ACTIVE and ks.valid(e,date.today().isoformat()),'该版本当前未生效。')
    for k in ('system_name','product_version'):
        require(not e[k] or body.get(k)==e[k],'请核对适用系统和产品版本。')
    return dict(entry=e,verified=False,status='适用范围匹配，源字典待核验' if e['kind'].startswith('sap_') else '适用范围匹配')

