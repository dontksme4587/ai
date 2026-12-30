"""在服务端读取版面和扫描文字。原件与识别片段均不写临时文件。"""
import capability_runtime as runtime
import sys
import json
import hashlib
from io import BytesIO
import os
from pathlib import Path
import re
import subprocess
import zipfile
import brain_config
from engine import ApiError
from knowledge_support import require
from knowledge_parser import limit


class Reader:
    def __init__(self,add,lines,table,warnings,ocr=None):
        self.add,self.lines,self.table,self.warnings=add,lines,table,warnings
        self.count=0
        self.ocr=ocr

    @runtime.governed('KNOWLEDGE.OCR')
    def image(self,raw,loc):
        from PIL import Image, ImageOps
        require(self.count < limit('ocr_pages'),'识别页数超限，请拆分文档。')
        self.count+=1
        if os.name!='nt':
            raise ApiError(503,'OCR_UNAVAILABLE','服务端需要 Windows OCR 及配置的语言包。')
        with Image.open(BytesIO(raw)) as source:
            require(source.format in ('PNG','JPEG','BMP','TIFF'),'不支持此图片编码。')
            require(source.width*source.height<=limit('raster_limit'),'图片像素过大，请缩小后上传。')
            if getattr(source,'n_frames',1)>1:
                raise ApiError(422,'OCR_MULTIFRAME','请拆分多帧图片后上传。')
            im=ImageOps.exif_transpose(source)
            bound=limit('ocr_pixels')
            im.thumbnail((bound,bound))
            if 'A' in im.getbands():
                background=Image.new('RGB',im.size,'white')
                background.paste(im,mask=im.getchannel('A'))
                im=background
            buf=BytesIO()
            im.convert('RGB').save(buf,format='PNG')
        language=brain_config.value('knowledge','ocr_language')
        key=hashlib.sha256(language.encode()+b'\0'+buf.getvalue()).hexdigest()
        if self.ocr is not None and key in self.ocr['previous']:
            self.ocr['reused']+=1
            self.recognized(key,self.ocr['previous'][key],loc)
            return
        command=[sys.executable,'-B',str(Path(__file__).with_name('knowledge_ocr.py')),language]
        try:
            result=subprocess.run(command,input=buf.getvalue(),capture_output=True,
                                  timeout=limit('ocr_timeout'),creationflags=subprocess.CREATE_NO_WINDOW)
        except subprocess.TimeoutExpired:
            raise ApiError(504,'OCR_TIMEOUT',loc+' 识别超时，请拆分后重试。') from None
        except OSError:
            raise ApiError(503,'OCR_UNAVAILABLE','无法启动 Windows OCR 服务组件。') from None
        if result.returncode:
            raise ApiError(503,'OCR_UNAVAILABLE',loc+' 识别失败，请检查 Windows OCR 语言包及服务端 WinRT 组件。')
        text='\n'.join(json.loads(result.stdout.decode('utf-8-sig'))).strip()
        text=re.sub(r'(?<=[\u3400-\u9fff]) +(?=[\u3400-\u9fff])','',text)
        self.recognized(key,text,loc)

    def recognized(self,key,text,loc):
        if text:
            self.lines(text,loc+' · OCR')
            if self.ocr is not None:
                self.ocr['current'][key]=text
        else:
            self.warnings.append(loc+' 无可识别文字。')

    def pdf(self,raw,attachment):
        import pymupdf as pdf
        with pdf.open(stream=raw,filetype='pdf') as doc:
            require(not doc.needs_pass,'请移除 PDF 密码。')
            require(doc.embfile_count()<=limit('attachment_count'),'PDF 附件过多，请拆分。')
            remaining=limit('document_bytes')
            for i in range(doc.embfile_count()):
                meta=doc.embfile_info(i)
                name=meta.get('ufilename') or meta.get('filename') or meta.get('name')
                size=meta.get('size')
                require(isinstance(size,int) and 0<size<=remaining,'PDF 附件大小未知或超限。')
                remaining-=size
                content=doc.embfile_get(i)
                require(len(content)==size,'PDF 附件长度不一致。')
                attachment(name,content)
            require(doc.page_count<=limit('pdf_pages'),'PDF 页数超限，请拆分。')
            for i,page in enumerate(doc,1):
                location=f'第{i}页'
                rect=page.rect
                require(rect.width and rect.height,'PDF 页面尺寸无效。')
                blocks=page.get_text('blocks',sort=True)
                words=[b for b in blocks if b[6]==0 and b[4].strip()]
                if not words:
                    scale=limit('ocr_pixels')/max(rect.width,rect.height)
                    self.image(page.get_pixmap(matrix=pdf.Matrix(scale,scale),alpha=False).tobytes('png'),location)
                    continue
                bounds=[]
                try:
                    tables=page.find_tables().tables
                except (ValueError,RuntimeError,IndexError):
                    tables=[]
                    self.warnings.append(location+' 表格布局无法解析，保留文本块。')
                for j,t in enumerate(tables,1):
                    data=t.extract()
                    if len(data)<2:continue
                    self.matrix(f'{location} · 表{j}',data)
                    bounds.append(pdf.Rect(t.bbox))
                for j,b in enumerate(words,1):
                    if any(r.contains(pdf.Rect(b[:4])) for r in bounds):continue
                    self.lines(b[4],f'{location} · 文本块{j}')
                for j,image in enumerate(page.get_image_info(),1):
                    box=pdf.Rect(image['bbox']) & rect
                    if box.is_empty or box.get_area()/rect.get_area()<brain_config.decimal('knowledge','pdf_image_fraction'):continue
                    scale=limit('ocr_pixels')/max(box.width,box.height)
                    self.image(page.get_pixmap(matrix=pdf.Matrix(scale,scale),clip=box,alpha=False).tobytes('png'),
                               f'{location} · 图{j}')

    def matrix(self,loc,rows):
        if not rows:return
        headings=[str(x or '').strip() for x in rows[0]]
        if len(rows)>1 and all(headings) and len(set(headings))==len(headings) and all(len(r)==len(headings) for r in rows):
            self.table(loc,rows)
        else:
            self.warnings.append(loc+' 有空白或合并表头，按原行保留。')
            for i,values in enumerate(rows,1):
                self.add(f'{loc} · 第{i}行',' ｜ '.join(str(x or '') for x in values),topic=loc)

    def word(self,raw,root):
        ns='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
        def content(node):
            return ''.join(x.text or '' for x in node.iter(ns+'t')).strip()
        section=''
        paragraphs=tables=0
        for item in root.find(ns+'body'):
            if item.tag==ns+'tbl':
                tables+=1
                rows=[]
                merged=False
                for r in item.findall(ns+'tr'):
                    cells=[]
                    for c in r.findall(ns+'tc'):
                        span=c.find('./'+ns+'tcPr/'+ns+'gridSpan')
                        merge=c.find('./'+ns+'tcPr/'+ns+'vMerge')
                        merged |= span is not None or merge is not None
                        cells.append(' '.join(content(p) for p in c.iter(ns+'p')).strip())
                    rows.append(cells)
                if merged:
                    self.warnings.append(f'Word 表{tables} 含合并单元格，按原行保留，请核对。')
                    for index,cells in enumerate(rows,1):
                        self.add(f'{section} · 表{tables} · 第{index}行',' ｜ '.join(cells),topic=section)
                    continue
                self.matrix(f'{section} · 表{tables}',rows)
            else:
                for p in item.iter(ns+'p'):
                    paragraphs+=1
                    s=content(p)
                    style=p.find('.//'+ns+'pStyle')
                    if style is not None and style.get(ns+'val','').casefold().startswith(('heading','标题')):
                        section=s
                    self.add(f'正文第{paragraphs}段 '+section,s,topic=section)
        with zipfile.ZipFile(BytesIO(raw)) as z:
            for path in z.namelist():
                if path.startswith('word/media/'):
                    if path.lower().endswith(('.png','.jpeg','.jpg','.bmp','.tiff')):
                        self.image(z.read(path),'Word 插图 '+Path(path).name)
                    else:self.warnings.append('未识别插图格式 '+Path(path).suffix)
