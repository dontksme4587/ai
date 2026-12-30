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
