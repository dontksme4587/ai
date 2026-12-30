"""传入用户授权的目录清单。只在内存转换同一段内容，验证本地识别和定位。"""
from pathlib import Path
from io import BytesIO
from html import escape
from zipfile import ZipFile
import sys
import pymupdf
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src/modules/brain'))
from knowledge_parser import parse

source=Path(sys.argv[1])
headers=['标准名称','技术名称']
parts=parse(source.name,source.read_bytes())[0]
rows=[headers]+[[r['cells'][h] for h in headers] for r in parts[:2]]
codes=[r[1] for r in rows[1:]]
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True)
    page=browser.new_page(viewport={'width':1100,'height':550})
    table=''.join('<tr>'+''.join('<td>'+escape(x)+'</td>' for x in r)+'</tr>' for r in rows)
    page.set_content('<style>body{font:40px Microsoft YaHei} table{border-collapse:collapse}td{padding:15px;border:2px solid black}</style><table>'+table+'</table>')
    image=page.screenshot()
    pdf=page.pdf()
    browser.close()
with pymupdf.open() as doc:
    page=doc.new_page(width=1100,height=550)
    page.insert_image(page.rect,stream=image)
    scan=doc.tobytes()
for name,data in [('page.png',image),('scan.pdf',scan)]:
    blocks,warnings=parse(name,data)
    assert all(any(k in x['text'] for x in blocks) for k in codes)
    assert warnings and all('OCR' in x['location'] for x in blocks)
    print(name,'OCR codes and original positions OK. Review Chinese text manually.')
found=parse('export.pdf',pdf)[0]
assert all(any(x['cells'].get(headers[1])==k for x in found) for k in codes)
print('PDF table and page OK')
buf=BytesIO()
with ZipFile(buf,'w') as z:
    word='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    word+='<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>'+escape(source.stem)+'</w:t></w:r></w:p>'
    word+='<w:tbl>'+''.join('<w:tr>'+''.join('<w:tc><w:p><w:r><w:t>'+escape(x)+'</w:t></w:r></w:p></w:tc>' for x in r)+'</w:tr>' for r in rows)+'</w:tbl>'
    z.writestr('word/document.xml',word+'</w:body></w:document>')
    z.writestr('word/media/image1.png',image)
blocks,notes=parse('export.docx',buf.getvalue())
assert any('OCR' in x['location'] for x in blocks)
assert all(any(x['cells'].get(headers[1])==k and source.stem in x['location'] for x in blocks) for k in codes)
print('OOXML heading, table, image and source location OK')

# Same authorized rows in two real image versions. No fixture or business database writes.
from engine import ApiError
import sqlite3,base64,threading
import knowledge_documents as docs
from types import SimpleNamespace
from contextlib import closing
with pymupdf.open(stream=scan,filetype='pdf') as doc:
    doc.embfile_add('codes.txt',('\n'.join(codes)).encode())
    revised=doc.tobytes()
    doc.embfile_add('nested.pdf',scan)
    nested=doc.tobytes()
with closing(sqlite3.connect(':memory:')) as db:
    db.row_factory=sqlite3.Row
    docs.init(db)
    db.execute("INSERT INTO knowledge_system VALUES(?,?)",(codes[0],codes[0]))
    service=SimpleNamespace(_lock=threading.Lock(),_audit=lambda *args:None)
    def archive(raw,prev=None):
        upload=dict(name='scan.pdf',file=base64.b64encode(raw).decode(),previous=prev)
        preview=docs.upload(service,db,upload,False)
        if not prev:assert db.execute('SELECT count(*) FROM knowledge_file').fetchone()[0]==0
        return docs.upload(service,db,dict(upload,systemIds=[codes[0]],digest=preview['digest'],parser=preview['parser'],confirmed=True),True)
    first=archive(scan)
    second=archive(revised,dict(id=first['id'],version=first['version']))
    assert second['ocr_reused']==1 and second['version']==first['version']+1
    content=db.execute("SELECT location,content FROM knowledge_block WHERE version=? AND location LIKE '%codes.txt%'",(second['version'],)).fetchall()
    assert [r['content'] for r in content]==codes
    print('PASS scan revision, 1 cached OCR page, attachment citation and content verified')
    try:parse('nested.pdf',nested)
    except ApiError as exc:
        assert '附件' in exc.message
        print('PASS nested document blocked',exc.message)
    else:raise AssertionError('nested attachment accepted')
