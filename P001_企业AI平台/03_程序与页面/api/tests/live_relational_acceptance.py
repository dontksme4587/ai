"""Only reads registered table names from a copy of the operator's actual metadata."""
from live_workspace import isolated, require, uid
import os,sqlite3
from contextlib import closing
import capability_center as cc
from engine import ApiError

def run(h):
    path=h.engine.data_dir/'ingest.db'
    with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as db:
        source=db.execute('SELECT source_id FROM source_table WHERE enabled=1 ORDER BY source_id LIMIT 1').fetchone()[0]
        expected=[x[0] for x in db.execute('SELECT table_name FROM source_table WHERE source_id=? ORDER BY table_name',(source,))]
    os.environ['P001_TEST_RELATIONAL_DB']=str(path)
    policy=dict(path_env='P001_TEST_RELATIONAL_DB',method='D01.SQL',relation='source_table',
        parameters={'source':'source_id'},columns={'name':'table_name'},limit=len(expected))
    cc.POLICY['relational_sources']={'metadata':policy}
    def act(action,**args):return cc._write(h,action,args)
    cid='QA.RELATION.'+uid().replace('-','')[:8]
    contract=dict(version=1,meaning='接入表目录',scope='单一来源',unit='张',inputs={'source':'string'},
                  outputs={'rows':'array'},errors=['RELATIONAL_LIMIT'],query_ref='metadata')
    act('capability.register',id=cid,name='按来源读取表目录',adapter='relational',contract=contract)
    fields=dict(id=cid,version=1)
    bind=dict(**fields,instance_id='platform')
    act('binding.create',**bind)
    result=act('capability.test',**bind,confirmed=True,inputs=dict(source=source))
    print('read probe',result['status'])
    require(result['status']=='passed','只读测试失败')
    act('capability.publish',**fields,confirmed=True)
    act('route.create',id='rel_'+uid()[:8],standard_id=cid,capability_id=cid,capability_version=1,instance_id='platform',conditions={})
    def call(value):
        op,trace=uid(),uid()
        preview=cc.route_preview(h,dict(standard_id=cid,params={},inputs=dict(source=value),operation_id=op,trace_id=trace))
        return act('invoke',expected=preview,standard_id=cid,params={},inputs=dict(source=value),
                   operation_id=op,trace_id=trace,confirmed=True)['output']['rows']
    rows=call(source)
    require(sorted(x['name'] for x in rows)==expected,'与独立目录不符')
    print('PASS approved projection, actual metadata rows',len(rows))
    require(call(source+"'")==[],'参数绑定异常')
    print('PASS unmatched parameter returns an empty list')
    policy['relation']='source'
    try: call(source)
    except ApiError as err:
        print('blocked',err.code)
        require(err.code in ('RELATIONAL_CHANGED','TARGET_UNAVAILABLE','ROUTE_UNAVAILABLE','ROUTE_CHANGED','NO_ROUTE'),'未正确识别配置漂移')
    else:raise AssertionError('批准的来源发生变化仍可调用')
    print('PASS policy change denied')
    import capability_relational as adapter
    policy['relation']='source_table'
    def execute():
        adapter.resolve(cc.POLICY,contract,freeze=True)
        return adapter.execute(h,cc.POLICY,contract,dict(source=source))['rows']
    def deny(code):
        try:execute()
        except ApiError as err:
            require(err.code==code,'错误判定不符 '+err.code)
            print('PASS rejected',code)
        else:raise AssertionError('未按预期拦截 '+code)
    if len(expected)>1:
        policy['limit']=len(expected)-1
        deny('RELATIONAL_LIMIT')
        policy['limit']=len(expected)
    policy['columns']['name']='column_missing'
    deny('RELATIONAL_CONFIG')
    policy['columns']['name']='table_name'
    policy['method']='D02.TEMPLATE'
    require(execute()==rows,'固定模板与预期不符')
    print('PASS fixed parameter template')
    policy.update(relation='qa_metadata_view',method='D02.VIEW')
    with closing(sqlite3.connect(path)) as db,db:
        db.execute('CREATE VIEW qa_metadata_view AS SELECT source_id,table_name FROM source_table')
    require(execute()==rows,'视图与预期不符')
    print('PASS actual metadata via isolated view')
    with closing(sqlite3.connect(path)) as db,db:
        db.execute('CREATE TABLE qa_result AS SELECT source_id,table_name FROM source_table')
    for method in ['D03.ETL','D03.ELT']:
        policy.update(relation='qa_result',method=method)
        require(execute()==rows,'物化结果与预期不符')
        print('PASS materialized output read only',method)

if __name__=='__main__':
    with isolated() as (h,_):run(h)
