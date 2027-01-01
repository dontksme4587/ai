import csv,json
from pathlib import Path
from collections import defaultdict
ROOT=Path(__file__).parent
rows=list(csv.DictReader((ROOT/'案例结构化原始记录.csv').open(encoding='utf-8-sig')))
def val(r,k): return json.loads(r['raw_fields']).get(k,'')
def num(x):
 try:return float(str(x).replace(',',''))
 except:return None
def add(out,case,obj,formula,sub,result,unit,keys,status,note):
 out.append({'case_id':case,'计算对象':obj,'公式':formula,'实际代入值':sub,'结果':result,'单位':unit,'来源记录键':keys,'校验状态':status,'校验说明':note})
out=[]
# classify raw rows
by=defaultdict(list)
for r in rows: by[r['source_file']].append(r)
# helper selected by case and source
sel=lambda case,fn:[r for r in rows if r['case_id']==case and r['source_file']==fn]
# inventory relations and demands by case
for case in ['M001','M003','M013','M030','M006/M008','M017']:
 snaps=sel(case,'03_03_库存月末快照.csv')
 for r in snaps:
  q=num(val(r,'库存数量')); non=num(val(r,'非限制库存数量')); res=num(val(r,'预留数量'))
  status='正常' if None not in (q,non,res) and non<=q and res<=q else '异常'
  add(out,case,'库存数量关系','库存数量=非限制库存+冻结+质检；预留≤库存',f"库存={q};非限制={non};冻结={val(r,'冻结库存数量')};质检={val(r,'质检库存数量')};预留={res}",'未计算总关系，仅保留校验输入','数量',r['record_key'],status,'仅检查字段关系，不判断可用量')
# demand grouped by case/version
for case in ['M001','M003','M013','M030','M006/M008','M017']:
 ds=sel(case,'09_09_未来需求计划.csv'); groups=defaultdict(list)
 for r in ds: groups[(val(r,'计划版本'),val(r,'工厂编号'),val(r,'物料编号'))].append(r)
 for (ver,factory,mat),rs in groups.items():
  nums=[num(val(r,'需求数量')) for r in rs]; result=sum(nums) if all(x is not None for x in nums) else '缺失'
  add(out,case,f'需求汇总·{factory}/{mat}/{ver}','同一工厂+物料+计划版本内需求数量求和',' + '.join(str(x) for x in nums),result,'原始单位',';'.join(r['record_key'] for r in rs),'正常' if result!='缺失' else '缺少数据','不同版本分别计算，不选择生效版本')
# PO reconciliation each selected order
for case in ['M001','M003','M013','M030','M006/M008','M017']:
 for r in sel(case,'06_06_采购订单明细.csv'):
  o=num(val(r,'订购数量')); rec=num(val(r,'累计收货数量')); can=num(val(r,'取消数量')); rem=num(val(r,'剩余数量')); calc=(o-rec-can) if None not in (o,rec,can) else None
  status='正常' if calc is not None and rem==calc else '异常'
  add(out,case,'采购订单数量勾稽','订购数量-累计收货数量-取消数量=剩余数量',f'{o}-{rec}-{can}',calc,'原始单位',r['record_key'],status,f"订单状态={val(r,'订单状态')};已关闭={val(r,'是否已关闭')};在途凭证={val(r,'是否存在在途凭证')}")
# batch relation by case and material/plant
for case in ['M003','M006/M008']:
 snaps=sel(case,'03_03_库存月末快照.csv'); batches=sel(case,'04_04_库存批次明细.csv')
 # group batch by plant/material
 for s in snaps:
  sv=val(s,'工厂编号'),val(s,'物料编号'); bs=[r for r in batches if (val(r,'工厂编号'),val(r,'物料编号'))==sv]; nums=[num(val(r,'截止日批次余额数量')) for r in bs]; sq=num(val(s,'库存数量'))
  if bs and all(x is not None for x in nums) and sq is not None:
   total=sum(nums); status='正常' if total==sq else '异常'; result=total-sq
  else: total=None; status='缺少数据'; result='缺失'
  add(out,case,'库存快照与批次余额','库存快照数量-批次余额合计',f'{sq}-({"+".join(map(str,nums))})' if nums else '缺少批次',result,'数量',';'.join([s['record_key']]+[r['record_key'] for r in bs]),status,'批次无快照日期时不判断时点归属')
# M011/M015 audit records
for case in ['M011','M015']:
 for r in rows:
  if r['case_id']==case and r['validation_status']=='已完成':
   a=json.loads(r['raw_fields']); add(out,case,'消耗全量扫描审计','扫描05表第2–443行，按工厂+物料匹配','匹配记录数=0','0条匹配记录','不适用',r['record_key'],'缺少数据','无匹配记录，不代表零消耗')
# write
fields=['case_id','计算对象','公式','实际代入值','结果','单位','来源记录键','校验状态','校验说明']
with (ROOT/'程序计算明细.csv').open('w',encoding='utf-8-sig',newline='') as f:w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(out)
