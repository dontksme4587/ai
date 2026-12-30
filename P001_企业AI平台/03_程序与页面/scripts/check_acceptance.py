"""Read-only release check. Record human decisions separately from program checks."""
from pathlib import Path
from datetime import datetime,timezone
import hashlib,json,re,sys

ROOT=Path(__file__).resolve().parents[1]
QA=ROOT.parent/'04_测试与验收'
CHECKS=QA/'checklists'

def cases():
    metric,=CHECKS.rglob('04_下一版原型设计调整及交互验收方案.md')
    flows,=CHECKS.rglob('02_实现与验收对照.md')
    result={}
    for prefix,path,pattern in [('指标',metric,r'^### (T\d+)\s+(.+)$'),
                                ('共建编排',flows,r'^\|\s*([TS]\d+)\s*\|\s*([^|]+)\|')]:
        for code,label in re.findall(pattern,path.read_text('utf-8-sig'),re.M):
            key=prefix+'-'+code
            if key in result: raise ValueError('重复编号 '+key)
            result[key]=label.strip()
    required={'指标-T%02d'%i for i in range(1,19)}|{'共建编排-T%02d'%i for i in range(1,6)}|{'共建编排-S%02d'%i for i in range(1,9)}
    if not required<=result.keys():raise ValueError('基线用例缺失，请核查文档版本。')
    return result

def build():
    sha=hashlib.sha256()
    for sub in ('api/src','web/src','sap','scripts','api/tests'):
        for p in sorted((ROOT/sub).rglob('*')):
            if not p.is_file() or p.suffix.lower() not in {'.py','.json','.html','.js','.mjs','.css','.cmd','.abap','.sql','.ps1'}:continue
            sha.update(p.relative_to(ROOT).as_posix().encode()+b'\0'+hashlib.sha256(p.read_bytes()).digest())
    sha.update(json.dumps(cases(),sort_keys=True).encode())
    return sha.hexdigest()

def check(row,code,version):
    if row.get('status')!='通过':return '未通过' if row.get('status')=='未通过' else '未验证'
    if row.get('build')!=version:return '版本已变更'
    if not all(isinstance(row.get(k),str) and row[k].strip() for k in ('reviewer','time','evidence','sha256','environment','result')):
        return '签收信息不全'
    stamp=datetime.fromisoformat(row['time'])
    if stamp.tzinfo is None or stamp>datetime.now(timezone.utc):return '签收时间无效'
    p=(QA/row['evidence']).resolve()
    if not p.is_relative_to(QA.resolve()) or not p.is_file() or not p.stat().st_size:return '证据缺失'
    if hashlib.sha256(p.read_bytes()).hexdigest()!=row['sha256']:return '证据已变更'
    return '通过'

def main():
    inventory=cases()
    version=build()
    print('版本摘要',version)
    rows={}
    if len(sys.argv)>1:
        for row in json.loads(Path(sys.argv[1]).read_text('utf-8-sig')):
            key=row['case']
            if key in rows or key not in inventory:raise ValueError('重复或未知验收编号 '+key)
            rows[key]=row
    blocked=0
    for code,title in inventory.items():
        result=check(rows.get(code,{}),code,version)
        print(code,result,title)
        blocked+=result!='通过'
    print('验收记录检查',len(inventory),'项，未满足',blocked,'项。')
    return int(bool(blocked))

if __name__=='__main__':
    try:sys.exit(main())
    except (OSError,ValueError,KeyError,TypeError,AttributeError) as exc:
        print('无法校验，禁止放行。',exc)
        sys.exit(2)
