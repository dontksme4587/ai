"""受控知识资料解析。只输出可定位纯文本和列值，不执行脚本、公式或模型指令。"""
import capability_runtime as runtime
import csv
import io
import re
import zipfile
from pathlib import Path
import brain_config
import knowledge_support as ks
from knowledge_support import require
from engine import ApiError
from reuse.file_reader import detect_decode

EXTENSIONS = ('.xlsx', '.csv', '.docx', '.pdf', '.txt', '.md', '.ddl', '.png', '.jpg', '.jpeg', '.bmp', '.tif', '.tiff')


def limit(key):
    return brain_config.number('knowledge', key)


def clean(value):
    return '' if value is None else str(value).strip()


def filter_range(root, node):
    # Excel 用隐藏名称记录自动筛选区域。只接受本工作表的纯单元格范围。
    from openpyxl.utils.cell import quote_sheetname
    if node.get('name') != '_xlnm._FilterDatabase':
        return False
    sheets = root.findall('./{*}sheets/{*}sheet')
    i = node.get('localSheetId', '')
    if not i.isdecimal() or len(i)>6 or int(i)>=len(sheets):
        return False
    name = sheets[int(i)].get('name')
    title, _, cells = (node.text or '').rpartition('!')
    return bool(name and title in (name, quote_sheetname(name)) and
                re.fullmatch(r'\$?[A-Z]{1,3}\$?[1-9][0-9]{0,6}:\$?[A-Z]{1,3}\$?[1-9][0-9]{0,6}',cells))


def office(raw, ext, attachment):
    from defusedxml.ElementTree import fromstring
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        require(sum(i.file_size for i in z.infolist()) <= limit('max_unpacked_bytes'), '解压后超限，请拆分资料。')
        for path in z.namelist():
            name = path.lower()
            require(not any(s in name for s in ('vbaproject', '/activex/', '/externallinks/')), '检测到宏、外部链接或活动对象，请移除。')
            if '/embeddings/' in name and not name.endswith('/'):
                attachment(path.rsplit('/',1)[-1],z.read(path))
                continue
            if not name.endswith(('.xml', '.rels')):
                continue
            root = fromstring(z.read(path))
            ks.precheck(' '.join(root.itertext()))
            for node in root.iter():
                tag = node.tag.split('}')[-1]
                require(node.get('TargetMode') != 'External', '请先移除外部链接，避免原件包含外部引用。')
                if ext == '.xlsx':
                    if node.get('hidden') in ('true', '1'):
                        require(name=='xl/workbook.xml' and tag=='definedName' and filter_range(root,node), '请先移除隐藏内容。')
                    if tag=='sheet':
                        require(node.get('state','visible')=='visible', '请先移除隐藏工作表。')
                    if tag == 'f':
                        require(not re.search(r'(?i)(?:HYPERLINK|WEBSERVICE|DDE|RTD)\s*\(|\|',node.text or ''),'请移除外部公式。')
                else:
                    require(tag not in ('vanish','instrText','delText'), '请移除隐藏内容、域代码或修订痕迹。')
        if ext == '.docx':
            return fromstring(z.read('word/document.xml'))


class FormulaSheet(Exception):
    pass


@runtime.governed('KNOWLEDGE.PARSE')
def parse(name, raw, *, ocr=None, nested=False):
    ext = Path(name).suffix.lower()
    require(ext in EXTENSIONS, '请选择 XLSX、CSV、DOCX、PDF、MD、TXT、DDL 或常用图片。')
    blocks, warnings = [], []
    size = 0
    rejected = brain_config.value('knowledge','document_reject')

    def add(loc, text, cells=None, topic=''):
        nonlocal size
        if not text.strip():
            return
        ks.precheck([loc, text, topic])
        for key in rejected:
            if not key:
                continue
            sensitive = (cells and any(key in h for h in cells)) or re.search(
                r'(?:^|[|,，\t])\s*'+re.escape(key)+r'\s*(?:[:：=|,\t]|$)',text)
            require(not sensitive,'疑似敏感字段，请脱敏后再上传。')
            if key in text and not cells:
                note='正文提及敏感类别，请确认无实际数据后再留存。'
                if note not in warnings:
                    warnings.append(note)
        size += len((text + loc + topic).encode())
        require(size <= limit('max_unpacked_bytes') and len(blocks) < limit('document_blocks'), '解析内容过多，请拆分文件。')
        blocks.append(dict(n=len(blocks)+1, location=loc, text=text, cells=cells or {}, topic=topic))

    def table(title, rows):
        from knowledge_actions import directory_header
        headers = None
        first = None
        for n, row in enumerate(rows, 1):
            require(n <= limit('document_blocks')+1 and len(row)<=limit('document_columns'), '行列超限，请拆分资料。')
            values = [clean(x) for x in row]
            if not any(values):
                continue
            require(not any(v.startswith(('=', '@', '+', '-')) for v in values),'疑似公式，请移除后重试。')
            if headers is None or directory_header(values):
                if first and not directory_header(headers):
                    add(*first,topic=title)
                first=(f'{title} · 第{n}行',' ｜ '.join(values))
                headers = [h or f'列{i}' for i,h in enumerate(values,1)]
                ks.precheck(headers)
                require(not any(k and k in h for h in headers for k in rejected),'资料表头疑似包含敏感字段。')
                if len(set(headers))!=len(headers):
                    warnings.append(title+' 标题列重复，保留原行。')
                    headers=[f'列{i}' for i in range(1,len(values)+1)]
                    add(*first,topic=title)
                    first=None
                    continue
                continue
            if first and not directory_header(headers) and len([h for h in headers if not re.fullmatch(r'列\d+',h)])<=1:
                add(*first,topic=title)
            first=None
            cells = {(headers[i] if i<len(headers) else f'列{i+1}'):v for i,v in enumerate(values) if v}
            add(f'{title} · 第{n}行',' ｜ '.join(f'{k}={v}' for k,v in cells.items()),cells,title)

        if first:add(*first,topic=title)

    def lines(text, prefix):
        topic = ''
        for n,line in enumerate(text.splitlines(),1):
            head = re.match(r'^#{1,6}\s+(.+)',line)
            if head:
                topic = head[1].strip()
            add(f'{prefix} · 第{n}行'+(' · '+topic if topic else ''),line.strip(),topic=topic)

    from knowledge_layout import Reader
    reader=Reader(add,lines,table,warnings,ocr)
    attachments=set()
    budget=limit('document_bytes')
    def attachment(filename,data):
        nonlocal budget
        require(not nested,'不支持嵌套附件，请单独上传。')
        require(isinstance(filename,str) and not re.search(r'[/\\\x00-\x1f]',filename)
                and Path(filename).suffix.lower() in ('.txt','.md','.csv','.ddl','.xlsx','.docx'),
                '仅允许文本、CSV、XLSX 或 DOCX 附件，请移除其他嵌入对象。')
        ks.precheck(filename)
        require(filename.casefold() not in attachments and len(attachments)<limit('attachment_count'),
                '附件重名或数量超限。')
        require(0<len(data)<=budget,'附件为空或总大小超限。')
        budget-=len(data)
        attachments.add(filename.casefold())
        parts,notes=parse(filename,data,nested=True)
        prefix='附件 '+filename+' · '
        for part in parts:
            add(prefix+part['location'],part['text'],part['cells'],part['topic'])
        warnings.append(prefix+str(len(parts))+' 个片段，请对照原件核实。')
        warnings.extend(prefix+x for x in notes)
    try:
        if ext == '.xlsx':
            import openpyxl
            office(raw,ext,attachment)
            book = openpyxl.load_workbook(io.BytesIO(raw),read_only=True,keep_links=False)
            try:
                for sheet in book:
                    sheet.reset_dimensions()
                    def rows():
                        for row in sheet.rows:
                            if any(c.data_type=='f' for c in row):
                                raise FormulaSheet
                            yield [c.value for c in row]
                    start = len(blocks)
                    try:
                        table(sheet.title,rows())
                    except FormulaSheet:
                        del blocks[start:]
                        warnings.append(sheet.title+' 含公式，整页不提取，原件仍包含该页。')
            finally:
                book.close()
        elif ext == '.docx':
            reader.word(raw,office(raw,ext,attachment))
        elif ext == '.pdf':
            from pypdf import PdfReader
            pdf=PdfReader(io.BytesIO(raw))
            require(not pdf.is_encrypted,'不支持加密 PDF。')
            names=pdf.root_object['/Names'] if '/Names' in pdf.root_object else {}
            require(not any(k in pdf.root_object for k in ('/OpenAction','/AA','/JavaScript'))
                    and '/JavaScript' not in names,'请移除 PDF 动作。')
            reader.pdf(raw,attachment)
        elif ext not in ('.md','.txt','.csv','.ddl'):
            reader.image(raw,'原图')
        else:
            text,_=detect_decode(raw)
            require('\x00' not in text,'请使用纯文本或支持的文件格式。')
            if ext == '.csv':
                table('CSV',csv.reader(io.StringIO(text.lstrip('\ufeff'))))
            else:
                lines(text,'正文')
    except ApiError:
        raise
    except ImportError as ex:
        raise ApiError(503,'PARSER_UNAVAILABLE',f'服务端缺少解析组件 {ex.name}，请检查依赖。') from ex
    except Exception as ex:
        raise ApiError(422,'DOCUMENT_PARSE','无法解析，请检查文件格式、内容和编码。') from ex
    if reader.count:
        warnings.append(f'已对 {reader.count} 张图像进行本机 OCR，请对照原件核实。')
    require(blocks,'未识别到正文或数据行，请检查图片清晰度及表格公式。')
    return blocks,warnings
