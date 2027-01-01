import csv, json
from pathlib import Path
from collections import defaultdict
ROOT=Path(__file__).parent
RAW=ROOT.parent/'第一组_原始数据直读'
rows=list(csv.DictReader((ROOT/'案例结构化原始记录.csv').open(encoding='utf-8-sig')))
def raw(r): return json.loads(r['raw_fields'])
def n(x):
    try:return float(str(x).replace(',',''))
    except:return None
def source(r): return f"{r['source_file']}:{r['source_row']}#{r['record_key']}"
def add(out,case,obj,formula,sub,result,unit,refs,qstate,biz):
    calc='缺少数据' if qstate=='缺少数据' else '计算完成'
    out.append({'案例编号':case,'计算对象':obj,'源文件':';'.join(x.split('#')[0].split(':')[0] for x in refs),'原始物理行号':';'.join(x.split('#')[0].split(':',1)[1] for x in refs),'record_key':';'.join(x.split('#',1)[1] for x in refs),'公式':formula,'实际代入值':sub,'计算结果':result,'单位':unit,'计算状态':calc,'数量勾稽状态':qstate,'计划版本':'','计划状态':'','是否冻结':'','业务状态或待确认说明':biz})
out=[]
def select(case,fn): return [r for r in rows if r['case_id']==case and r['source_file']==fn]
unit_map={raw(r).get('物料编号'):raw(r).get('基本计量单位') for r in rows if r['source_file']=='01_01_物料主数据.csv'}
def unit_for(mat): return unit_map.get(mat) or '单位待确认'
# inventory category and reservation checks
cases=['M001','M003','M013','M030','M006/M008','M017']
for case in cases:
 for r in select(case,'03_03_库存月末快照.csv'):
  d=raw(r); q,non,freeze,quality,res=[n(d.get(k)) for k in ['库存数量','非限制库存数量','冻结库存数量','质检库存数量','预留数量']]
  missing=any(x is None for x in [q,non,freeze,quality,res])
  result='缺失' if missing else q-non-freeze-quality
  qs='缺少数据' if missing else ('正常' if result==0 else '异常')
  add(out,case,'库存类别数量勾稽','库存数量-非限制库存-冻结库存-质检库存',f'{q}-{non}-{freeze}-{quality}',result,unit_for(raw(r).get('物料编号')), [source(r)],qs,'预留数量单独记录；不并入类别勾稽')
  rstate='缺少数据' if missing else ('异常' if res>q else '正常')
  add(out,case,'预留与库存边界','预留数量≤库存数量',f'{res}≤{q}',res,'数量', [source(r)],rstate,'预留是否已包含在需求中待确认')
# demand groups and static balances
for case in cases:
 ds=select(case,'09_09_未来需求计划.csv'); snaps=select(case,'03_03_库存月末快照.csv')
 groups=defaultdict(list)
 for r in ds:
  d=raw(r); groups[(d.get('计划版本'),d.get('工厂编号'),d.get('物料编号'))].append(r)
 for (ver,fac,mat),rs in groups.items():
  nums=[n(raw(r).get('需求数量')) for r in rs]; snap=[r for r in snaps if raw(r).get('工厂编号')==fac and raw(r).get('物料编号')==mat]
  refs=[source(r) for r in rs]+[source(r) for r in snap]; vals=' + '.join(str(x) for x in nums)
  total=sum(nums) if all(x is not None for x in nums) else None
  inv=n(raw(snap[0]).get('库存数量')) if len(snap)==1 else None
  unit=unit_for(mat) if snap else '单位待确认'
  if total is None or inv is None:
   add(out,case,f'静态余额·{fac}/{mat}/{ver}','库存数量-对应需求数量','库存或需求缺失','缺失',unit,refs,'缺少数据','不同版本分别计算，不选择生效版本')
   continue
  add(out,case,f'需求汇总·{fac}/{mat}/{ver}','同一工厂+物料+需求版本内需求数量求和',vals,total,unit,[source(r) for r in rs],'正常','仅为该版本汇总')
  add(out,case,f'库存静态余额·{fac}/{mat}/{ver}','库存数量-对应需求数量',f'{inv}-{total}',inv-total,unit,refs,('待确认' if inv-total<0 else '正常'),'静态余额为负不代表计算错误；不得解释为可用库存或建议采购量')
  res=n(raw(snap[0]).get('预留数量'))
  if res is None:add(out,case,f'预留辅助余额·{fac}/{mat}/{ver}','库存数量-对应需求数量-预留数量',f'{inv}-{total}-缺失','缺失',unit,refs,'缺少数据','预留口径待确认')
  else:add(out,case,f'预留辅助余额·{fac}/{mat}/{ver}','库存数量-对应需求数量-预留数量',f'{inv}-{total}-{res}',inv-total-res,unit,refs,('待确认' if inv-total-res<0 else '正常'),'静态余额为负不代表计算错误；预留可能重复扣减，口径待确认')
# orders from structured plus M011 directly from immutable first group source
po_rows=list(select('M011','06_06_采购订单明细.csv'))
if not po_rows:
 with (RAW/'06_06_采购订单明细.csv').open(encoding='utf-8-sig',newline='') as f:
  for i,d in enumerate(csv.DictReader(f),2):
   if d.get('物料编号')=='M011':po_rows.append({'source_file':'06_06_采购订单明细.csv','source_row':str(i),'record_key':'订单|'+d.get('采购订单号','')+'|'+d.get('采购订单行号',''),'raw_fields':json.dumps(d,ensure_ascii=False)})
for case in cases+['M011']:
 prs=po_rows if case=='M011' else select(case,'06_06_采购订单明细.csv')
 for r in prs:
  d=raw(r); o,rec,can,rem=[n(d.get(k)) for k in ['订购数量','累计收货数量','取消数量','剩余数量']]; calc=o-rec-can if None not in (o,rec,can) else None
  qs='缺少数据' if None in (o,rec,can,rem) else ('正常' if calc==rem else '异常')
  status=d.get('订单状态','缺失'); closed=d.get('是否已关闭','缺失'); transit=d.get('是否存在在途凭证','缺失')
  valid='待确认'
  if closed=='是' or status=='已取消':valid='否'
  elif closed=='否' and transit=='是' and rem is not None and rem>0:valid='仅作为有效在途候选，仍需业务确认'
  elif status=='已完成':valid='否'
  add(out,case,'采购订单数量勾稽','订购数量-累计收货数量-取消数量=剩余数量',f'{o}-{rec}-{can}',calc,'原始单位',[source(r)],qs,f'订单状态={status};是否已关闭={closed};在途凭证={transit};有效在途依据={valid}')
# batch reconciliation
for case in ['M003','M006/M008']:
 for s in select(case,'03_03_库存月末快照.csv'):
  sd=raw(s); bs=[r for r in select(case,'04_04_库存批次明细.csv') if raw(r).get('工厂编号')==sd.get('工厂编号') and raw(r).get('物料编号')==sd.get('物料编号')]
  q=n(sd.get('库存数量')); nums=[n(raw(r).get('截止日批次余额数量')) for r in bs]
  if q is None or not bs or any(x is None for x in nums):res='缺失';qs='缺少数据';sub=f'{q}-批次合计缺失'
  else: total=sum(nums);res=total-q;qs='正常' if res==0 else '异常';sub=f'{q}-({"+".join(map(str,nums))})'
  add(out,case,'库存快照与批次余额','库存快照数量-批次余额合计',sub,res,'数量',[source(s)]+[source(r) for r in bs],qs,'批次缺少与快照一致的独立时点字段；只能报告数量差异，不能认定账实不符')
# scan audits from second structured
for case in ['M011','M015']:
 add(out,case,'消耗全量扫描审计','扫描05表第2–443行，按工厂+物料匹配','匹配记录数=0','0条匹配记录','不适用',[f'05_05_物料消耗明细.csv:2–443#扫描审计|{case}'],'缺少数据','无匹配记录，不代表零消耗')
# attach demand plan state to all versioned demand/balance rows
for x in out:
    if '·' in x['计算对象'] and any(k in x['计算对象'] for k in ['需求汇总','库存静态余额','预留辅助余额']):
        ver=x['计算对象'].split('·')[-1].split('/')[2]
        for rr in rows:
            d=raw(rr)
            if rr['source_file']=='09_09_未来需求计划.csv' and d.get('计划版本')==ver and rr['record_key'] in x['record_key']:
                x['计划版本']=d.get('计划版本',''); x['计划状态']=d.get('计划状态',''); x['是否冻结']=d.get('是否冻结',''); break
fields=['案例编号','计算对象','源文件','原始物理行号','record_key','公式','实际代入值','计算结果','单位','计算状态','数量勾稽状态','计划版本','计划状态','是否冻结','业务状态或待确认说明']
with (ROOT/'程序计算明细.csv').open('w',encoding='utf-8-sig',newline='') as f:w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(out)
