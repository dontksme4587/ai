"""Read-only SQLite provider. Deployment owns projection, mandatory parameters and DB location."""
from contextlib import closing
from pathlib import Path
import hashlib,json,os,re,sqlite3,time
from engine import ApiError
import fetch_methods

METHODS={'D01.SQL','D02.VIEW','D02.TEMPLATE','D03.ETL','D03.ELT'}

def check(ok,reason,code='RELATIONAL_CONFIG'):
    if not ok:raise ApiError(422,code,reason)

def identifier(name):
    check(isinstance(name,str) and re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*',name),'关系查询标识符不合规。')
    return '"'+name+'"'

def resolve(policy,contract,freeze=False):
    ref=contract.get('query_ref')
    check(isinstance(ref,str) and ref,'请选择服务器已登记的只读查询。')
    cfg=policy.get('relational_sources',{}).get(ref)
    check(isinstance(cfg,dict) and set(cfg)=={'path_env','method','relation','parameters','columns','limit'},
          '服务器未配置完整的只读查询。')
    check(isinstance(cfg['method'],str) and cfg['method'] in METHODS and type(cfg['limit']) is int
          and 0<cfg['limit']<=policy['relational_row_limit'],'请检查已授权的关系取数方式和行数。')
    check(isinstance(cfg['parameters'],dict) and set(cfg['parameters'])==set(contract['inputs'])
          and all(t in ('string','integer','number','boolean') for t in contract['inputs'].values())
          and contract['outputs']=={'rows':'array'} and not contract.get('outputs_map') and not contract.get('inputs_map'),
          '输入须与授权参数一致，输出固定为 rows 数组。')
    check(isinstance(cfg['columns'],dict) and cfg['columns'],'请登记返回字段。')
    for name in [cfg['relation'],cfg['path_env'],*cfg['columns'],*cfg['columns'].values(),*cfg['parameters'].values()]:
        identifier(name)
    raw=os.environ.get(cfg['path_env'])
    check(raw and Path(raw).is_absolute() and Path(raw).is_file(),'未配置可用的本机只读库。')
    path=Path(raw).resolve()
    check(not str(path).startswith(chr(92)*2),'不支持网络共享数据库。')
    digest=hashlib.sha256(json.dumps([cfg,str(path)],sort_keys=True).encode()).hexdigest()
    if freeze:contract['query_digest']=digest
    check(contract.get('query_digest')==digest,'授权查询已变更，请建立新版本并重新测试。','RELATIONAL_CHANGED')
    return path,cfg

def execute(h,policy,contract,values):
    path,cfg=resolve(policy,contract)
    method=cfg['method']
    check(any(x['code']==method and x['enabled'] for x in fetch_methods.catalog(h.engine.data_dir)['items']),
          '取数方式已停用。','METHOD_DISABLED')
    predicates=cfg['parameters']
    columns=cfg['columns']
    sql='SELECT '+','.join(identifier(c) for c in columns.values())+' FROM '+identifier(cfg['relation'])
    if predicates:sql+=' WHERE '+' AND '.join(identifier(c)+'=?' for c in predicates.values())
    deadline=time.monotonic()+policy['relational_seconds']
    try:
        with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True,timeout=policy['relational_seconds'])) as db:
            db.execute('PRAGMA query_only=ON')
            db.execute('PRAGMA trusted_schema=OFF')
            db.execute('BEGIN')
            db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH,policy['response_bytes'])
            db.set_progress_handler(lambda:time.monotonic()>=deadline,1000)
            row=db.execute('SELECT type FROM sqlite_schema WHERE name=?',(cfg['relation'],)).fetchone()
            check(row and row[0]==('view' if method=='D02.VIEW' else 'table'),'表或视图不存在，或类型不符。')
            known={x[1] for x in db.execute('SELECT * FROM pragma_table_info(?)',(cfg['relation'],))}
            check(set(columns.values())|set(predicates.values())<=known,'授权字段已变化，请核对映射。')
            results=[]
            size=len('{"rows":[]}')
            for item in db.execute(sql+' LIMIT ?',[values[k] for k in predicates]+[cfg['limit']+1]):
                check(len(results)<cfg['limit'],'结果超出批准范围，请缩小条件。','RELATIONAL_LIMIT')
                result=dict(zip(columns,item))
                size+=len(json.dumps(result,ensure_ascii=False,allow_nan=False).encode())+1
                check(size<=policy['response_bytes'],'结果超出响应上限。','RELATIONAL_LIMIT')
                results.append(result)
            return dict(rows=results)
    except (sqlite3.Error,OverflowError,TypeError,ValueError,OSError):
        raise ApiError(504 if time.monotonic()>=deadline else 422,'RELATIONAL_READ','只读查询失败，请核对超时、字段类型及源端配置。') from None
