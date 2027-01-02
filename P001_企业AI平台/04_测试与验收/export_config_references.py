import argparse,json,sqlite3,re
from pathlib import Path
SENSITIVE=re.compile(r'password|token|secret|authorization|credential|api[_-]?key',re.I)
MODULE={'resources':'业务模型与策略','cc_routes':'Agent编排/能力中心','cc_instances':'能力中心','cc_capabilities':'能力中心','auto_jobs':'自动化任务','receipts':'运行管理','strategy_adoptions':'策略共建'}
def clean(v):
 if isinstance(v,dict): return {k:clean(x) for k,x in v.items() if not SENSITIVE.search(k)}
 if isinstance(v,list): return [clean(x) for x in v]
 return v
def main():
 p=argparse.ArgumentParser();p.add_argument('--db',required=True);p.add_argument('--out',required=True);a=p.parse_args(); db=Path(a.db).resolve(); c=sqlite3.connect('file:'+str(db)+'?mode=ro',uri=True);c.row_factory=sqlite3.Row
 tables=[r[0] for r in c.execute("select name from sqlite_master where type='table'")]; refs=[]; counts={}
 for t in tables:
  cols=[r[1] for r in c.execute(f'pragma table_info("{t}")')]; rows=c.execute(f'select * from "{t}"').fetchall();counts[t]=len(rows)
  for i,row in enumerate(rows,1):
   raw={k:clean(row[k]) for k in cols}; ident=next((raw[k] for k in ('id','job_id','capability_id','route_id','instance_id','operation','adoption_id') if k in raw and raw[k]),f'{t}:{i}')
   refs.append({'config_id':t,'config_name':t,'category':'runtime_record','business_module':MODULE.get(t,'未归类'),'reference_type':'direct' if t in MODULE else 'unclassified','business_reference':str(ident),'source':{'table':t,'row_number':i,'key':str(ident)},'status':'observed','record':raw})
 out={'database':{'path':str(db),'read_only':True,'confirmation':'start.py -> LOCALAPPDATA/P001/development-02 -> coordination.sqlite'},'tables':counts,'references':refs,'limitations':['SQLite记录可证明已存在记录，不能单独证明当前业务仍在使用','未从数据库推断未记录的引用关系']}
 Path(a.out).write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8'); print(len(refs))
if __name__=='__main__':main()
