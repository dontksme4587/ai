"""Build the local S4H function group archive. Never connects to SAP."""
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from hashlib import sha256

HERE = Path(__file__).resolve().parent
TARGET = HERE.parents[2] / "99_临时文件" / "scratch" / "S4H_400"
GROUP = "ZAI_DYN_QRY"
MAIN = "SAPL" + GROUP
TOP = "L" + GROUP + "TOP"
PREFIX = "src/" + GROUP.lower() + ".fugr."
FUNCTION = "Z_AI_DYNAMIC_QUERY"


def xml(body, serializer=None):
    content = ('<asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0">'
               '<asx:values>' + body + '</asx:values></asx:abap>')
    if serializer is not None:
        tag = f' serializer="LCL_OBJECT_{serializer}" serializer_version="v1.0.0"' if serializer else ''
        content = f'<abapGit version="v1.0.0"{tag}>' + content + '</abapGit>'
    ET.fromstring(content)
    return '<?xml version="1.0" encoding="utf-8"?>\n' + content.replace('><', '>\n<') + '\n'


def prog(name, kind):
    return xml(f'<PROGDIR><NAME>{name}</NAME><SUBC>{kind}</SUBC><APPL>S</APPL>'
               '<FIXPT>X</FIXPT><UCCHECK>X</UCCHECK></PROGDIR>', '')


def build():
    source = (HERE / 'z_ai_dynamic_query.abap').read_text(encoding='utf-8')
    for token in ("sy-sysid <> 'S4H'", "sy-mandt <> '400'", "WHEN 'EKKO' OR 'EKPO'.",
                  "AUTHORITY-CHECK OBJECT 'S_TABU_NAM'", "ID 'ACTVT' FIELD '03'"):
        if token not in source:
            raise ValueError('Review source authorization before packaging')
    files = {
        '.abapgit.xml': xml('<DATA><MASTER_LANGUAGE>E</MASTER_LANGUAGE>'
            '<STARTING_FOLDER>/src/</STARTING_FOLDER><FOLDER_LOGIC>PREFIX</FOLDER_LOGIC></DATA>'),
        PREFIX+'xml': xml(f"""<AREAT>AI read-only query</AREAT>
<INCLUDES><SOBJ_NAME>{TOP}</SOBJ_NAME><SOBJ_NAME>{MAIN}</SOBJ_NAME></INCLUDES>
<FUNCTIONS><item><FUNCNAME>{FUNCTION}</FUNCNAME><REMOTE_CALL>R</REMOTE_CALL>
<SHORT_TEXT>AI read-only query for S4H</SHORT_TEXT>
<IMPORT><RSIMP><PARAMETER>IV_REQUEST</PARAMETER><TYP>STRING</TYP></RSIMP></IMPORT>
<EXPORT><RSEXP><PARAMETER>EV_RESPONSE</PARAMETER><TYP>STRING</TYP></RSEXP></EXPORT>
</item></FUNCTIONS>""", 'FUGR'),
        PREFIX+MAIN.lower()+'.abap': f'INCLUDE {TOP}.\nINCLUDE L{GROUP}UXX.\n',
        PREFIX+MAIN.lower()+'.xml': prog(MAIN, 'F'),
        PREFIX+TOP.lower()+'.abap': f'FUNCTION-POOL {GROUP}.\n',
        PREFIX+TOP.lower()+'.xml': prog(TOP, 'I'),
        PREFIX+FUNCTION.lower()+'.abap': source,
    }
    TARGET.mkdir(parents=True, exist_ok=True)
    dest = TARGET / (GROUP+'.zip')
    with ZipFile(dest,'w') as z:
        for name,value in files.items():
            z.writestr(ZipInfo(name),value.encode('utf-8'),compress_type=ZIP_DEFLATED)
    with ZipFile(dest) as z:
        if z.testzip() or set(z.namelist()) != set(files):
            raise ValueError('Invalid archive')
        for name,value in files.items():
            if z.read(name).decode('utf-8') != value:
                raise ValueError(name)
    print(dest, sha256(dest.read_bytes()).hexdigest())


if __name__ == '__main__':
    build()
