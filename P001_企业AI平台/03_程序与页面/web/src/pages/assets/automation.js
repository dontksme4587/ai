import {coordination} from '/_ui/services/workspace.js'
const sheet=document.createElement('link')
sheet.rel='stylesheet';sheet.href='/assets/automation.css';document.head.append(sheet)
const api=(action,b={})=>coordination('/api/automation/workspace',{action,...b})
export const read=()=>api('read')
const dict={write:'按引用写入',history:'原期查询',reserved:'待发送',sending:'发送结果待核实',undo_pending:'补偿待核实',undo_unknown:'补偿结果未知',compensated:'已补偿',retryable:'可重试',rejected:'业务拒绝',cap_flow:'能力流程',template_test:'模板测试',paused_gap:'暂停未执行',manual:'手动',interval:'固定间隔',once:'指定时间',daily:'每天',weekly:'每周',monthly:'每月',workday:'工作日',cron:'Cron',api:'接口',event:'事件',condition:'条件事件',node:'编排节点',
 high:'高',normal:'普通',low:'低',queue:'依次排队',skip:'跳过',latest:'仅保留最近一期',merge:'合并同参数请求',parallel:'安全并行',review:'人工确认',each:'逐期补跑',fixed:'固定间隔',linear:'线性递增',exponential:'指数退避',
 upcoming:'尚未生效',ended:'已到期',draft:'草稿',active:'已启用',paused:'已暂停',archived:'已归档',superseded:'已换版',published:'已发布',frozen:'已冻结',deprecated:'已弃用',merged:'已合并',waiting:'等待排期',queued:'排队中',retry:'等待重试',blocked:'调度阻塞',skipped:'已跳过',expired:'已过期',cancelled:'已取消',stopping:'终止处理中',running:'运行中',accepted:'已受理',completed:'已完成',failed:'失败',partial:'部分完成',unknown:'结果未知',missed:'待补跑',catalog:'原生动作',capability:'只读能力',flow:'触发流程'}
const label=x=>dict[x]||x||'—', key=x=>x.id+'@'+x.version,ref=x=>({id:x.id,version:x.version})
const attention=['missed','failed','partial','blocked','unknown']
const scheduleStatusGroups={pending:['waiting'],queued:['queued','retry'],running:['running'],stopping:['stopping'],completed:['completed'],accepted:['accepted'],attention:['missed','paused_gap','blocked','failed','partial','unknown'],closed:['skipped','expired','cancelled']}
const scheduleStatusLabel={pending:'待执行',queued:'排队中或等待重试',running:'执行中',stopping:'终止处理中',completed:'已完成',accepted:'已受理',attention:'需处理',closed:'已跳过、过期或取消'}
const scheduleGroup=x=>Object.entries(scheduleStatusGroups).find(([,list])=>list.includes(x))?.[0]||x||'pending'
const live=['running','stopping','retry','queued','waiting']
const timestamp=v=>v?Math.floor(new Date(v).getTime()/1000):null
const local=v=>{
 const d=new Date(v*1000)
 if(!Number.isFinite(d.getTime()))return ''
 const shifted=new Date(d.getTime()-d.getTimezoneOffset()*60000)
 return Number.isFinite(shifted.getTime())?shifted.toISOString().slice(0,16):''
}
function fmt(v){
 if(v==null||v==='')return '—'
 if(typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v))return v
 if(typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v))v=Date.parse(v)/1000
 return typeof v==='number'&&local(v).replace('T',' ')||'时间格式异常'
}
const day=v=>local(v).slice(0,10),today=()=>day(Date.now()/1000)
const plus=(v,n)=>{let d=new Date(v+'T00:00');d.setDate(d.getDate()+n);return day(+d/1000)}
function el(p,tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;p.append(e);return e}
const div=(p,c='bar')=>el(p,'div',null,c),hint=(p,s)=>el(p,'p',s)
function btn(p,s,f,c){
 const b=el(p,'button',s,c);b.type='button'
 b.onclick=async()=>{b.disabled=true;try{await f()}catch(e){
  let box=b.closest('dialog')?.querySelector('.error')||document.querySelector('#notice')||el(p,'p','','error')
  box.textContent=e.message;box.scrollIntoView({block:'nearest'})
 }finally{b.disabled=false}}
 return b
}
function field(p,s,v='',type='text'){
 const l=el(p,'label',s),x=el(l,type==='area'?'textarea':'input')
 if(type!=='area')x.type=type
 x.ariaLabel=s;x.value=v??'';return x
}
function check(p,s,v=false){const l=el(p,'label'),x=el(l,'input');x.type='checkbox';x.checked=v;el(l,'span',s);return x}
function select(p,s,list,v){
 const x=el(el(p,'label',s),'select');x.ariaLabel=s
 for(const entry of list){let [id,name]=Array.isArray(entry)?entry:[entry,label(entry)];x.add(new Option(name,id,false,id===v))}
 return x
}
function tag(p,s){el(p,'span',label(s),'tag '+(attention.includes(s)?'warn':['active','published','completed'].includes(s)?'ok':''))}
function detail(p,s,data){const box=el(p,'details');el(box,'summary',s);el(box,'pre',JSON.stringify(data,null,2));return box}
function dialog(s,side=false){
 const d=el(document.body,'dialog',null,'aut'+(side?' side':'')),head=div(d,'head')
 el(head,'h2',s);btn(head,'关闭',()=>d.close())
 const goal=document.querySelector('#work-context strong')?.textContent
 if(goal)hint(d,goal+' · 仅供核对，不会自动限制执行。')
 d.body=div(d,'inner');d.foot=div(d,'foot');el(d.foot,'p','','error')
 d.onclose=()=>d.remove();d.showModal();return d
}
function opts(p,items,value,fn){const o=div(p,'opts');items.forEach(([k,s])=>btn(o,s,()=>fn(k),value===k?'chosen':''));return o}
let u,S,tab='tasks',mode='month',date=today(),zoom=1,runFilter='',focusTask='',scheduleStatus='',query='',privateOnly=false
async function commit(d,a,b,reason,onSaved){
 const r=await api(a,{...b,confirmed:true,reason})
 onSaved?.()
 d.close()
 const message=onSaved?'任务已保存为草稿，未参与调度。':'已记录操作 · '+reason+(r.state?' · '+label(r.state):'')
 try{await u.refresh()}catch(e){
  if(!onSaved)throw e
  u.notice(message+' 列表刷新失败，请刷新查看。'+e.message,true);return r
 }
 u.notice(message)
 return r
}
function confirmAction(s,a,b,summary,force=false){
 const d=dialog(s)
 hint(d.body,summary)
 const why=field(d.body,'操作原因',force?'':s)
 btn(div(d.foot),'确认'+s,()=>commit(d,a,b,why.value),'primary')
}
function card(p,name,state){
 const c=div(p,'box'),r=div(c,'head');el(r,'h3',name);tag(r,state);return c
}
function table(p,cols){const t=el(div(p,'scroll'),'table'),r=el(el(t,'thead'),'tr');cols.forEach(x=>el(r,'th',x));return el(t,'tbody')}
export async function calendars(p){
 if(!p)return
 p.classList.add('aut')
 try{
  const s=await read()
  p.replaceChildren()
  const open=old=>{
   const d=dialog('发布日历版本'),g=div(d.body,'grid')
   const id=field(g,'日历编号',old?.id),name=field(g,'日历名称',old?.name),zone=field(g,'时区',old?.zone||s.config.timezone)
   const from=field(g,'生效日（含）',old?.end||today(),'date'),end=field(g,'截止日（不含）','','date')
   const list=div(d.body),days='一二三四五六日'.split('').map((n,i)=>check(list,'周'+n,(old?.weekdays||[]).includes(i+1)))
   const add=field(d.body,'补班日期（逗号分隔）'),off=field(d.body,'休息日期（逗号分隔）')
   hint(d.body,'日期格式 YYYY-MM-DD。相同编号按版本续期，生效区间不能重叠。')
   btn(div(d.foot),'确认发布',async()=>{
    const exceptions={}
    for(const [x,val] of [[add,true],[off,false]])for(const v of x.value.split(/[,，\s]+/).filter(Boolean)){
     if(v in exceptions)throw Error('例外日期重复');exceptions[v]=val
    }
    await api('calendar',{confirmed:true,reason:'发布日历版本',calendar:{id:id.value,name:name.value,zone:zone.value,start:from.value,end:end.value,weekdays:days.flatMap((x,i)=>x.checked?[i+1]:[]),exceptions}})
    d.close();await calendars(p)
   },'primary')
  }
  btn(div(p),'新增时间日历',()=>open(),'primary')
  if(!s.calendars.length)hint(p,'暂无日历，工作日调度前请先维护。')
  for(const c of s.calendars){
   const r=card(p,c.name+' · '+c.id+' v'+c.version,c.status)
   hint(r,c.start+' 至 '+c.end+'（不含） · '+c.zone+' · 周'+c.weekdays.join('、'))
   detail(r,'调休与例外',c.exceptions);btn(div(r),'续发版本',()=>open(c))
  }
 }catch(e){hint(p,e.message)}
}
function boundCapabilities(kind){
 const result=[]
 for(const c of u.center.capabilities||[]){
  if(c.state!=='published')continue
  const contract=c.contract||{}
  if(kind==='write'?c.adapter!=='write':c.adapter!=='https'||(kind==='history'?
      contract.inputs?.as_of!=='integer'||contract.outputs?.as_of!=='integer'||contract.outputs?.evidence!=='string':
      contract.inputs?.cursor!=='string'||contract.outputs?.events!=='array'||contract.outputs?.cursor!=='string'))continue
  for(const b of u.center.bindings||[])if(key(c)===key(b))result.push({...ref(c),instance_id:b.instance_id,name:c.name+' · '+b.instance_id,kind})
 }
 return result
}
const boundKey=x=>key(x)+'@'+x.instance_id
function trigger(p,t={kind:'manual'},wizard=false){
 const c=div(p,'box'),r=div(c,'head')
 const k=select(r,wizard?'触发方式':'触发类型',wizard?S.config.triggers.filter(x=>['manual','once','daily','weekly','workday','event'].includes(x)):S.config.triggers,t.kind)
 const on=wizard?null:check(r,'开启',t.enabled!==false)
 if(!wizard)btn(r,'移除',()=>c.remove())
 const area=div(c,'grid')
 k.onchange=()=>{
  area.replaceChildren()
  const kind=k.value,read={kind},f=(key,s,v='',type='text')=>{
   const x=field(area,s,t[key]??v,type);read[key]=()=>type==='number'?+x.value:x.value;return x
  }
  if(['once','interval'].includes(kind)){
   const x=field(area,'首次时间（本机）',t.first?local(t.first):'','datetime-local')
   read.first=()=>timestamp(x.value)
   if(kind==='interval')f('seconds','每隔秒数','','number')
  }
  if(['daily','weekly','workday','monthly'].includes(kind))f('at','执行时间','','time')
  if(kind==='weekly'){const x=f('weekdays','星期（1至7，逗号分隔）');read.weekdays=()=>x.value.split(/[,，]/).map(Number)}
  if(kind==='monthly')f('month_day','日序号（-1 末日，-1w 末工作日）')
  if(kind==='cron')f('cron','Cron（分 时 日 月 周）')
  if(['condition','event'].includes(kind)){
   f('event','事件名')
   const feeds=boundCapabilities('feed')
   const feed=select(area,'事件接入方式',[['','接收认证推送'],...feeds.map(x=>[boundKey(x),'拉取 · '+x.name])],t.feed?boundKey(t.feed):'')
   if(t.feed&&!feeds.some(x=>boundKey(x)===boundKey(t.feed)))feed.add(new Option('原事件源不可用',boundKey(t.feed),true,true))
   read.feed=()=>{const value=feeds.find(x=>boundKey(x)===feed.value);if(feed.value&&!value)throw Error('请重新选择事件源');return value}
  }
  if(kind==='condition'){
   f('field','事件字段')
   const op=select(area,'比较',[['eq','等于'],['ne','不等于'],['gt','大于'],['ge','不小于'],['lt','小于'],['le','不大于']],t.op)
   read.op=()=>op.value
   const x=field(area,'比较值（JSON）',JSON.stringify(t.value));read.value=()=>JSON.parse(x.value)
  }
  if(kind!=='manual'){
   const cs=[...new Map(S.calendars.map(x=>[x.id,x.name])).entries()]
   const cal=select(area,'日历',[['','不使用日历'],...cs],t.calendar||(wizard&&kind!=='workday'?'':S.config.calendar_default))
   read.calendar=()=>cal.value
   const versions=select(area,'日历版本',[['','按目标日生效版本']],'' )
   function fillVersions(){
    versions.length=1
    for(const c of S.calendars.filter(c=>c.id===cal.value))versions.add(new Option('v'+c.version+' · '+c.start+' 至 '+c.end,String(c.version),false,t.calendar_version===c.version))
   }
   fillVersions()
   read.calendar_version=()=>+versions.value||null
   const z=f('zone','时区',S.calendars.find(x=>x.id===cal.value)?.zone||S.config.timezone)
   cal.onchange=()=>{fillVersions();z.value=S.calendars.find(x=>x.id===cal.value)?.zone||S.config.timezone}
   if(wizard){
    if(kind!=='workday'){cal.parentElement.hidden=true;versions.parentElement.hidden=true;cal.value='';versions.value=''}
    if(kind==='once')z.parentElement.hidden=true
   }else{
    if(kind!=='workday'){const only=check(area,'限工作日',t.work_only);read.work_only=()=>only.checked}
    if(!['condition','event','api','workday'].includes(kind)){const sh=check(area,'非工作日顺延',t.shift);read.shift=()=>sh.checked}
    f('window','允许时段 HH:mm-HH:mm')
    const exclude=f('exclude','排除日期（逗号分隔）');read.exclude=()=>exclude.value.split(/[,，\s]+/).filter(Boolean)
   }
  }
  if(!wizard)f('intent','合并意图编号（可选）')
  c.read=()=>Object.fromEntries([...Object.entries(read).map(([k,v])=>[k,typeof v==='function'?v():v]),['enabled',on?.checked??true]])
 }
 k.onchange()
 return c
}
function taskTargets(task=true){
 return [{kind:'catalog',name:'核对取数方式与执行适配器'},...boundCapabilities('history'),...(task?boundCapabilities('write'):[]),...u.data.flows.filter(x=>x.status==='active').map(x=>({...ref(x),kind:'flow',name:x.name,description:x.description})),
 ...u.data.cap_flows.filter(x=>x.status==='active').map(x=>({...ref(x),kind:'cap_flow',name:x.name,description:x.description})),
 ...(u.center.capabilities||[]).filter(x=>x.registration!=='builtin'&&x.state==='published'&&!x.external_write).map(x=>({...ref(x),kind:'capability',name:x.name}))]
}
function targetFields(box,dest,v,tpl,target,clearInstance=false){
 if(dest.kind==='catalog'){
  const list=el(box,'details')
  el(list,'summary','选择核对范围 · 留空时检查整个目录')
  const checks=S.methods.map(x=>[x.code,check(list,x.name+' · '+(x.adapter||'未接适配器'),v.inputs?.methods?.includes(x.code))])
  return ()=>({target:dest,inputs:{methods:checks.filter(x=>x[1].checked).map(x=>x[0])}})
 }else if(dest.kind==='write'){
  hint(box,'只允许手动执行。每行填写一个含版本的业务引用，最多 '+S.config.write_limit+' 条。请勿输入业务正文或密钥。')
  const refs=field(box,'业务引用（每行一条）',(v.inputs?.references||[]).join('\n'),'area')
  return ()=>({target:dest,inputs:{references:refs.value.split(/\s+/).filter(Boolean)}})
 }else if(dest.kind==='history'){
  hint(box,'按原计划时间自动传入 as_of，返回时点和证据编号必须通过核验。请勿开启按当前数据补跑。')
  detail(box,'输入契约',u.center.capabilities.find(x=>key(x)===key(dest)).contract.inputs)
  const other=field(box,'其他参数 JSON',JSON.stringify(v.inputs||{}),'area')
  return ()=>({target:dest,inputs:JSON.parse(other.value)})
 }else if(dest.kind==='flow'){
  hint(box,'只跟踪流程受理，业务结果单独展示。启用后按已发布版本访问其真实来源。')
  return ()=>({target:dest})
 }else{
  const link=dest.kind==='cap_flow'&&u.data.cap_flows.find(x=>key(x)===key(dest)).capability_refs[0]
  const cap=u.center.capabilities.find(x=>link?x.id===link.capability_id&&x.version===link.capability_version:key(x)===key(dest))
  if(link)hint(box,'实例由流程版本锁定。仅记录触发受理，实际结果由能力流程返回。')
  detail(box,'查看输入契约',cap.contract.inputs)
  const inst=field(box,'实例编号（留空按已发布路由）',clearInstance?'':target?.instance_id)
  inst.disabled=!!tpl||!!link
  if(link)inst.parentElement.hidden=true
  const params=field(box,'路由条件 JSON',JSON.stringify(v.route||{})),inputs=field(box,'执行参数 JSON',JSON.stringify(v.inputs||{}),'area')
  return ()=>({target:{...dest,instance_id:inst.value},inputs:JSON.parse(inputs.value),route:JSON.parse(params.value)})
 }
}
function editor(type,old=null,reuse=null){
 const task=type==='task',title=(old?'编辑':'新建')+(task?'任务':'模板')
 const d=dialog(title,true),p=d.body,r=div(p,'grid')
 const name=field(r,task?'任务名称':'模板名称',old?.name)
 if(task&&old){
  const currentTemplates=S.templates.filter(x=>x.id===old.template?.id).sort((a,b)=>b.version-a.version)
  if(currentTemplates.length&&currentTemplates[0].version>old.template.version)hint(p,'版本提示：存在更新的模板 v'+currentTemplates[0].version+'，当前任务仍固定使用 v'+old.template.version+'。如需升级请主动选择新版。','version-notice')
  const caps=(u.center.capabilities||[]).filter(x=>x.id===old.target?.id).sort((a,b)=>b.version-a.version)
  const currentCap=caps.find(x=>x.version===old.target?.version)
  if(old.target?.kind==='capability'&&!currentCap)hint(p,'版本提示：当前任务引用的能力版本不可用，请重新选择可用版本并重新校验。','version-warning')
  else if(old.target?.kind==='capability'&&caps[0]?.version>old.target.version)hint(p,'版本提示：存在更新的能力 v'+caps[0].version+'，当前任务仍固定使用 v'+old.target.version+'。如需升级请主动选择新版。','version-notice')
 }
 const templates=S.templates.filter(x=>x.status==='published'||old?.template&&key(old.template)===key(x))
 const temp=task?select(r,'引用模板',[['','直接指定执行目标'],...templates.map(x=>[key(x),x.name+' v'+x.version])],reuse?key(reuse):old?.template?key(old.template):''):null
 const desc=!task&&field(p,'用途说明',old?.description)
 const targets=taskTargets(task)
 const host=div(p,'inner')
 let readTarget
 function choose(initial){
  host.replaceChildren()
  const tpl=templates.find(x=>key(x)===temp?.value),target=tpl?.target||old?.target||old?.dest||reuse?.target
  const idx=targets.findIndex(x=>x.kind===target?.kind&&x.id===target.id&&x.version===target.version&&(!x.instance_id||x.instance_id===target.instance_id))
  const sel=select(host,'执行目标',targets.map((x,i)=>[String(i),label(x.kind)+' · '+x.name+(x.version?' v'+x.version:'')]),String(idx))
  sel.disabled=!!tpl
  const box=div(host,'inner')
  function args(first){
   box.replaceChildren()
   const dest=targets[+sel.value]
   const defaults=initial&&task&&old?old:tpl||(task?reuse:null)||old||{}
   readTarget=targetFields(box,dest,first?defaults:{},!!tpl,first?target:null,!task&&reuse)
  }
  if((tpl||initial&&target)&&idx<0){hint(box,'原目标已不可用，请重新选模板。');readTarget=()=>{throw Error('原目标不可用')};return}
  sel.onchange=()=>args(false);args(true)
 }
 if(temp)temp.onchange=()=>choose(false)
 choose(true)
 const separate=check(div(p),'已有同目标模板时仍独立创建')
 const generalized=!task&&reuse&&check(div(p),'已清除任务私有参数，确认可作为通用模板发布')
 let build=()=>({public:true,description:desc.value,derived:reuse?ref(reuse):null,generalized:!!generalized?.checked})
 if(task){
  const head=div(p,'head');el(head,'h3','触发方式')
  const list=div(p,'inner')
  btn(head,'＋ 添加触发器',()=>trigger(list))
  for(const tr of old?.triggers||[{kind:'manual'}])trigger(list,tr)
  const triggers=()=>Array.from(list.children).map(x=>x.read())
  const preview=div(p,'inner')
  btn(head,'预览排期',async()=>{
   const from=Math.floor(Date.now()/1000)
   const res=await api('forecast',{triggers:triggers(),from,to:from+365*86400})
   preview.replaceChildren()
   res.results.forEach((arr,i)=>hint(preview,label(triggers()[i].kind)+' · '+(arr.map(x=>fmt(x.at)+(x.problem||x.skip||'')).join(' / ')||'一年内无固定排期')))
  })
  const grid=div(p,'grid'),start=field(grid,'生效时间（本机）',old?.start?local(old.start):'','datetime-local'),end=field(grid,'截止时间（可选）',old?.end?local(old.end):'','datetime-local')
  const read={},choice=(k,s,options,def)=>{const x=select(grid,s,S.config[options],old?.[k]||def);read[k]=()=>x.value}
  choice('priority','优先级','priorities','normal');choice('policy','重复触发','policies','queue');choice('recovery','错过执行','recoveries','review')
  const more=el(p,'details');el(more,'summary','执行控制与重试')
  const grid2=div(more,'grid')
  for(const [k,s,def] of [['limit','排队上限',S.config.queue_limit],['timeout','排队超时（秒）',S.config.queue_timeout],['parallel','并行数',1],['attempts','最大自动尝试次数',1]]){
   const x=field(grid2,s,old?.[k]??def,'number');read[k]=()=>+x.value
  }
  choice('delay','失败重试间隔','delays','fixed')
  const resource=field(grid2,'共享互斥资源编号',old?.resource)
  for(const [k,s] of [['allow_loss','允许跳过或合并'],['current','补跑可用当前数据（不还原历史）'],['restore','日历恢复后自动重查'],['stop_on_failure','补跑失败后暂停后续派发']]){
   const x=check(div(p),s,old?.[k]);read[k]=()=>x.checked
  }
  build=()=>({template:temp.value?ref(templates.find(x=>key(x)===temp.value)):null,triggers:triggers(),start:timestamp(start.value),end:timestamp(end.value),resource:resource.value,...Object.fromEntries(Object.entries(read).map(([k,f])=>[k,f()]))})
  hint(p,'保存为草稿，启用后才会执行。换版会取消旧版本未执行的计划。')
 }else hint(p,'发布为公开模板。只保留可共享的参数，已有引用继续使用原版本。')
 const saveLabel=task?(old?'保存为新版本':'保存草稿'):'确认发布'
 if(task&&old)hint(p,'当前版本 v'+old.version+'。保存后将生成新版本，原版本保留为历史版本。已启用任务需先暂停，有运行中的任务时不能换版。保存新版本后需要重新启用。','edit-notice')
 btn(div(d.foot),saveLabel,()=>commit(d,type,{...(old?ref(old):{}),name:name.value,separate:separate.checked,...readTarget(),...build()},title),'primary')
}

let runRequest=0
let savedRuns={filter:'',id:'',text:''}
async function refreshRuns(enter,jobId){
 const ticket=++runRequest
 try{
  const latest=await read()
  if(ticket!==runRequest)return
  const job=jobId&&latest.jobs.find(j=>j.id===jobId)
  if(jobId&&!job)throw Error('当前期次已不存在，请核对筛选范围')
  if(job&&['flow','cap_flow'].includes(job.dest.kind)&&job.attempts.length){
   const normal=job.dest.kind==='flow'
   const source=await coordination(normal?'/api/coordination':'/api/capability-center')
   if(ticket!==runRequest)return
   if(normal)u.data.runs=source.runs
   else u.center.calls=source.calls
  }
  if(enter)enter()
  Object.assign(S,latest)
  render(u,S,legacy)
  if(job)inspect(job)
  if(document.querySelector('#notice')?.textContent.startsWith('运行数据尚未刷新'))u.notice('已刷新运行数据')
 }catch(e){
  if(ticket===runRequest)u.notice('运行数据尚未刷新，请重试。'+e.message,true)
 }
}
function jump(k,filter='',id=''){
 if(tab==='runs')savedRuns={filter:runFilter,id:focusTask,text:query}
 const enter=()=>{
  let text=''
  if(k==='runs'&&!filter&&!id)({filter,id,text}=savedRuns)
  tab=k;runFilter=filter;focusTask=id;scheduleStatus='';query=text
 }
 if(k==='runs')return refreshRuns(enter)
 enter();render(u,S,legacy)
}
function targetText(x){
 const link=x.kind==='cap_flow'&&u.data.cap_flows.find(f=>key(f)===key(x))?.capability_refs?.[0]
 const cap=u.center.capabilities.find(c=>link?c.id===link.capability_id&&c.version===link.capability_version:key(c)===key(x))
 return [x.name,x.id,x.description,cap?.name,cap?.description,cap?.usage,cap?.contract?.meaning,link?.capability_id].filter(Boolean).join(' ')
}
const targetId=x=>JSON.stringify([x.kind,x.id,x.version,x.instance_id||'',x.template?.id,x.template?.version])
function createWizard(){
 const d=dialog('创建自动化任务',true),steps=div(d.body,'wizard-steps'),body=div(d.body,'wizard-body'),foot=d.foot
 const draftKey='p001.automation.create.draft'
 let saved
 try{saved=JSON.parse(localStorage.getItem(draftKey))}catch{saved=null}
 let step=saved?.step||0,mode=saved?.mode||'describe',picked=saved?.picked
 let values=saved?.values||{},operationId=saved?.operationId||crypto.randomUUID()
 const persist=()=>{
  try{localStorage.setItem(draftKey,JSON.stringify({step,mode,picked,operationId,values}))}
  catch{foot.querySelector('.error').textContent='浏览器无法暂存，请勿刷新。'}
 }
 const clearDraft=()=>{
  try{if(JSON.parse(localStorage.getItem(draftKey))?.operationId===operationId)localStorage.removeItem(draftKey)}
  catch{u.notice('无法清除浏览器暂存，请核对任务列表。',true)}
 }
 const resetTarget=()=>{picked=null;values={intent:values.intent||''}}
 function choices(){
  const all=taskTargets()
  if(mode==='flow')return all.filter(x=>['flow','cap_flow'].includes(x.kind))
  if(mode==='template')return S.templates.filter(t=>t.status==='published').flatMap(t=>{
   const x=all.find(a=>a.kind===t.target.kind&&a.id===t.target.id&&a.version===t.target.version&&(!a.instance_id||a.instance_id===t.target.instance_id))
   return x?[{...x,instance_id:t.target.instance_id,template:ref(t),templateName:t.name}]:[]
  })
  const words=(values.intent||'').toLowerCase().split(/[\s，。；、,]+/).filter(Boolean)
  return words.length?all.filter(x=>{
   const text=targetText(x).toLowerCase()
   return words.every(w=>text.includes(w)||w.length>=2&&[x.name,x.id].some(n=>n&&w.includes(n.toLowerCase())))
  }):[]
 }
 function current(){
  const x=picked&&choices().find(item=>targetId(item)===targetId(picked))
  if(!x)throw Error('请重新选择当前方式下可用的执行目标。')
  return x
 }
 function payload(){
  const x=current(),args=values.args
  if(!args||targetId({...args.target,instance_id:x.kind==='capability'&&!x.template?'':args.target.instance_id,template:x.template})!==targetId(x))throw Error('执行目标已变化，请返回重新配置。')
  const {kind,id,version,instance_id}=args.target
  return {...args,target:{kind,id,version,instance_id},...(x.template?{template:x.template}:{}),name:values.name,operation_id:operationId,
   reason:'通过新建向导保存自动化任务草稿',confirmed:true,separate:!!values.separate,triggers:[values.rule]}
 }
 const from=new URLSearchParams(location.search)
 if(from.has('flow')){
  if(saved)hint(d.body,'已恢复浏览器草稿，未覆盖目标。请核对流程及版本。')
  else{
   mode='flow'
   const matches=choices().filter(x=>x.kind===from.get('kind')&&x.id===from.get('flow')&&String(x.version)===from.get('version'))
   if(matches.length===1)picked=matches[0]
   else hint(d.body,'指定版本不可用或目标不唯一，请重新选择。')
  }
 }
 if(step&&(!values.rule||!picked||!choices().some(x=>targetId(x)===targetId(picked)))){step=0;resetTarget()}
 function show(){
  body.oninput=body.onchange=null
  steps.replaceChildren()
  ;['做什么','何时执行','检查并保存草稿'].forEach((s,i)=>el(steps,'span',(i+1)+' '+s,i===step?'current':i<step?'done':''))
  body.replaceChildren();foot.replaceChildren();el(foot,'p','','error')
  if(saved){
   const bar=div(body,'resume-notice');el(bar,'span','已恢复上次未完成的创建内容。')
   btn(bar,'放弃并重新开始',()=>{clearDraft();saved=null;step=0;mode='describe';values={};picked=null;operationId=crypto.randomUUID();show()})
  }
  if(step===0){
   el(body,'h3','选择创建方式')
   const ways=div(body,'wizard-ways')
   for(const [k,s] of [['describe','描述工作'],['flow','选择已有流程'],['template','从模板创建']]){
    const b=btn(ways,s,()=>{if(mode!==k){mode=k;resetTarget();values.intent='';persist();show()}},mode===k?'chosen':'')
    b.setAttribute('aria-pressed',String(mode===k))
   }
   const intent=mode==='describe'&&field(body,'希望系统完成什么工作',values.intent,'area')
   if(intent)hint(body,'按已登记的名称、说明和编号检索。可输入关键词，用空格分隔。')
   const list=div(body,'inner')
   function draw(){
    list.replaceChildren()
    const items=choices()
    if(!items.length&&(!intent||intent.value.trim()))hint(list,mode==='template'?'当前没有可用的已发布模板。':mode==='flow'?'当前没有已启用流程，请先在编排中启用。':'没有找到合适能力，请更换关键词或选择已有流程。')
    if(items.length>1)hint(list,'找到 '+items.length+' 个目标，请核对类型、编号及版本。')
    for(const x of items){
     const selected=picked&&targetId(x)===targetId(picked)
     const b=btn(list,(x.template?x.templateName+' v'+x.template.version+' → ':'')+x.name+' · '+label(x.kind)+(x.id?' · '+x.id+' v'+x.version:'')+(x.instance_id?' · '+x.instance_id:''),
      ()=>{if(!selected){resetTarget();picked=x;persist();draw()}},selected?'chosen':'')
     b.setAttribute('aria-pressed',String(!!selected))
    }
   }
   if(intent)intent.oninput=()=>{resetTarget();values.intent=intent.value;persist();draw()}
   draw()
   btn(foot,'下一步',()=>{const x=current();values.name??=x.templateName||x.name;values.rule??={kind:'manual'};step=1;persist();show()},'primary')
   return
  }
  btn(foot,'上一步',()=>{step--;persist();show()})
  const x=current()
  if(step===1){
   const name=field(body,'任务名称',values.name)
   hint(body,'执行目标 · '+x.name+' · '+label(x.kind)+(x.id?' · '+key(x):''))
   const tpl=x.template&&S.templates.find(t=>key(t)===key(x.template))
   const params=div(body,'inner')
   const read=targetFields(params,x,values.args||tpl||{},!!tpl,values.args?.target||x)
   const separate=!tpl&&S.templates.some(t=>t.status==='published'&&t.target.kind===x.kind&&t.target.id===x.id)&&check(body,'已有同目标模板时仍独立创建',values.separate)
   const tr=trigger(body,values.rule,true)
   function capture(){
    values.name=name.value
    values.separate=!!separate?.checked
    values.rule=tr.read()
    values.args=read()
   }
   const update=()=>{
    try{capture();persist();foot.querySelector('.error').textContent=''}
    catch{foot.querySelector('.error').textContent='参数尚未完整，请检查 JSON 或事件来源后继续。'}
   }
   body.oninput=update;body.onchange=update
   btn(foot,'下一步',()=>{
    current();capture()
    if(!values.name.trim())throw Error('请填写任务名称')
    body.oninput=body.onchange=null
    step=2;persist();show()
   },'primary')
   return
  }
  detail(body,'创建摘要',{任务名称:values.name,执行目标:x.name,目标编号:x.id,版本:x.version,模板:x.templateName,触发方式:triggerSummary({triggers:[values.rule]}),参数:values.args.inputs,路由:values.args.route}).open=true
  const result=div(body,'validation')
  hint(result,'正在调用后端校验…')
  const checked=payload()
  const save=btn(foot,'保存草稿',async()=>{
   const b=payload()
   if(JSON.stringify(b)!==JSON.stringify(checked))throw Error('任务已变化，请返回重新检查。')
   const back=foot.querySelector('button')
   back.disabled=true
   try{await commit(d,'task',b,b.reason,clearDraft)}finally{back.disabled=false}
  },'primary')
  save.disabled=true
  api('validate_task',checked).then(r=>{
   result.replaceChildren()
   for(const c of r.checks||[])hint(result,(c.ok?'✓ ':'✕ ')+c.name+(c.reason?'：'+c.reason:''))
   hint(result,r.valid?'校验通过。保存后仍需单独启用。':'请返回上一步修改配置。')
   save.disabled=!r.valid
  }).catch(e=>{result.replaceChildren();hint(result,'校验接口异常：'+e.message)})
 }
 show()
}
const triggerSummary=t=>t.triggers.map(x=>{
 const parts=[label(x.kind)]
 if(x.kind==='weekly')parts.push('星期 '+(x.weekdays||[]).join('、'))
 if(x.at!=null)parts.push(fmt(x.at))
 if(x.first!=null)parts.push(fmt(x.first)+'（本机）')
 if(x.event)parts.push(x.event)
 if(x.feed)parts.push(x.feed.name||x.feed.id)
 if(x.calendar)parts.push((S.calendars.find(c=>c.id===x.calendar)?.name||x.calendar)+(x.calendar_version?' v'+x.calendar_version:''))
 if(x.zone&&x.kind!=='once')parts.push(x.zone)
 return parts.join(' · ')
}).join(' / ')
const taskSummary=t=>t.dest?.name||t.dest?.kind||'未指定执行目标'
// Derived display only. The scheduler still owns the stored lifecycle.
function taskState(t){
 if(t.end&&S.stamp>=t.end)return 'ended'
 if(t.status==='active'&&S.stamp<t.start)return 'upcoming'
 return t.status
}
let owners
function ownerOf(j){
 return owners?.get(j.task+'@'+j.version)
}
function canAdjust(j){
 const t=ownerOf(j)
 return t&&t.status==='active'&&taskState(t)!=='ended'&&j.at>S.stamp&&(!j.state||j.state==='waiting')
}
function taskHint(j){
 const t=ownerOf(j)
 return t?' · 任务'+label(taskState(t)):''
}
function periodLabel(j){
 const seconds=String(new Date(j.at*1000).getSeconds()).padStart(2,'0')
 return fmt(j.at)+':'+seconds+' · '+j.id.slice(0,8)
}
function recoveryDialog(t,initial){
 const d=dialog('恢复任务 · '+t.name),p=d.body
 const source={generated:'暂停期间新增',waiting:'已生成未入队',queued:'已入队',retry:'原重试',blocked:'阻塞'}
 let discard=false
 function draw(r,first=true){
  p.replaceChildren();d.foot.replaceChildren();el(d.foot,'p','','error')
  const c=r.counts,bar=div(p),picks=[]
  hint(bar,'待处理 '+c.total+' 期 · 可补 '+c.eligible+' · 已分批确认 '+c.reserved+' · 已过期 '+c.expired+' · 其他不可补 '+c.unavailable)
  hint(p,'已入队 '+c.queued+' · 已生成未入队 '+c.waiting+' · 重试 '+c.retry+' · 阻塞 '+c.blocked+' · 新增遗漏 '+c.generated)
  hint(p,'运行中 '+c.running+' 期不重复派发，保留已生成的未来排期 '+c.future+' 期，后续按原规则调度。')
  hint(p,(r.complete?'完整预览':'部分明细')+' · 当前展示 '+r.gaps.length+' 期，未展示 '+r.unshown+' 期。每批最多 '+S.config.batch+' 期。')
  for(const [why,n] of Object.entries(r.reasons))hint(p,why+' · '+n+' 期')
  hint(p,'补跑使用'+(t.dest.kind==='history'?'原计划时间':'当前数据，不还原历史')+'。已确认批次在恢复后才入队，未选择及预览后新增的遗漏不自动执行。')
  const tools=div(p),list=div(p,'inner'),choice=el(p,'p')
  if(r.stale)hint(p,'已确认的期次发生变化，请选择不补跑后恢复，再核对明细。')
  const selected=()=>picks.filter(([cb])=>cb.checked).map(([,id])=>id)
  function update(){
   choice.textContent='恢复时补跑 '+(discard?0:c.reserved+selected().length)+' 期'+(discard?'（放弃前面已选批次）':'')
  }
  for(const x of r.gaps){
   const cb=check(div(list),periodLabel(x)+' · '+source[x.source]+(x.problem?' · '+x.problem:''))
   cb.disabled=!!x.problem||r.stale
   if(!cb.disabled){picks.push([cb,x.id]);cb.onchange=()=>{discard=false;update()}}
  }
  const set=fn=>{picks.forEach(([cb],i)=>cb.checked=fn(i));update()}
  btn(tools,'不补跑',()=>{discard=true;set(()=>false)})
  if(first&&picks.length)btn(tools,'仅最近可补一期',()=>{discard=false;set(i=>i===0)})
  if(picks.length)btn(tools,r.complete?'全部可补':'选中本页可补项',()=>{discard=false;set(()=>true)})
  if(r.more)btn(tools,'下一页',()=>load(r.more))
  btn(tools,'刷新预检',()=>load())
  async function load(before){
   if(selected().length)throw Error('请先确认本批，或取消勾选后再翻页或刷新。')
   draw(await api('resume_preview',{...ref(t),before}),!before)
  }
  detail(p,'目标与触发规则',{target:t.dest,inputs:t.inputs,triggers:t.triggers})
  const batchId=crypto.randomUUID(),enableId=crypto.randomUUID()
  if(picks.length)btn(d.foot,'确认本批并继续选择',async()=>{
   const ids=selected()
   if(!ids.length)throw Error('请先勾选本批期次。')
   await api('batch',{...ref(t),command:'reserve_recovery',ids,proof:r.proof,operation_id:batchId,confirmed:true,reason:'确认暂停期次，恢复时补跑'})
   draw(await api('resume_preview',ref(t)))
  })
  btn(d.foot,'确认恢复',async()=>{
   const result=await api('enable',{...ref(t),recover_ids:selected(),discard,proof:r.proof,operation_id:enableId,confirmed:true,reason:'确认恢复及补跑范围'})
   d.close()
   try{await u.refresh()}catch(e){u.notice('任务已恢复，刷新失败，请核对最新排期。'+e.message,true);return}
   u.notice('任务已恢复 · 补跑入队 '+result.recovered.length+' 期 · 不补跑 '+result.skipped+' 期 · 保留已有未来排期 '+result.future+' 期。')
  },'primary')
  update()
 }
 draw(initial)
}
function taskPage(p){
 const r=div(p,'head');el(r,'h2','任务管理')
 const q=field(r,'搜索任务',query)
 const status=select(r,'任务状态',[['','全部'],['draft','草稿'],['active','已启用'],['upcoming','尚未生效'],['paused','已暂停'],['ended','已到期']],runFilter||'')
 btn(r,'新建任务',()=>createWizard(),'primary')
 const list=div(p,'deck')
 function show(){
  list.replaceChildren()
  const rows=S.tasks.filter(x=>x.name.toLowerCase().includes(q.value.toLowerCase())&&(!status.value||taskState(x)===status.value))
  for(const t of rows){
   const state=taskState(t),c=card(list,t.name,state)
   if(state==='upcoming'||state==='ended')hint(c,(state==='upcoming'?'生效时间 · '+fmt(t.start):'截止时间 · '+fmt(t.end))+' · 配置状态 '+label(t.status))
   hint(c,'任务目标 · '+taskSummary(t))
   hint(c,'执行安排 · '+triggerSummary(t))
   const last=S.jobs.filter(j=>j.task===t.id&&j.version===t.version&&j.attempts?.length).sort((a,b)=>(b.updated||0)-(a.updated||0))[0]
   hint(c,last?'最近运行 · '+label(last.state)+' · '+fmt(last.updated):'最近运行 · 尚无运行记录')
   const a=div(c)
   if(t.status==='active'){
    const manual=state==='active'&&t.triggers.find(x=>x.kind==='manual'&&x.enabled!==false)
    if(manual)btn(a,'立即执行',()=>{
     const d=dialog('确认执行任务')
     hint(d.body,t.name+' · 手动触发不受工作日历和时段限制，仍检查停机、版本与互斥。')
     detail(d.body,'执行目标与参数',{target:t.dest,inputs:t.inputs}).open=true
     const write=t.dest.kind==='write'
     if(write)hint(d.body,'将向 '+t.dest.environment+' 环境的 '+t.dest.url+' 写入 '+t.inputs.references.length+' 条引用。确认后才派发。')
     const scope=write&&field(d.body,'输入批准范围以确认 · '+t.dest.scope)
     const why=field(d.body,'执行原因',write?'':'手动执行')
     const operation_id=crypto.randomUUID()
     btn(div(d.foot),'确认执行',()=>commit(d,'run',{...ref(t),operation_id,key:manual.key,...(write?{ack:scope.value,references:t.inputs.references}:{})},why.value),'primary')
    },'primary')
    if(manual&&t.dest.kind!=='write'&&last&&last.version===t.version)btn(a,'强制运行',()=>confirmAction('强制运行','run',{...ref(t),key:manual.key,force:true,original:last.id},'关联原执行 '+last.id+'。本次独立串行排队，不解除互斥、未知回执或业务防重，请先核对是否需要再执行一次。',true))
    btn(a,'暂停',()=>confirmAction('暂停','pause',ref(t),'暂停后不再发起新执行，已运行的任务保留回执。'))
   }else{
    if(state!=='ended')btn(a,t.status==='paused'?'恢复':'启用',async()=>{
     if(t.status==='paused')return recoveryDialog(t,await api('resume_preview',ref(t)))
     const d=dialog('确认启用')
     hint(d.body,'启用后将按下列规则发起真实调用，请核对执行范围和触发方式。')
     detail(d.body,'目标与触发规则',{target:t.dest,inputs:t.inputs,triggers:t.triggers}).open=true
     btn(div(d.foot),'确认启用',()=>commit(d,'enable',ref(t),'核对后启用'),'primary')
    },'primary')
    btn(a,'编辑',()=>editor('task',t))
   }
   btn(a,'排期',()=>jump('schedule','',t.id));btn(a,'运行记录',()=>jump('runs','',t.id))
   btn(a,'详情',()=>{
    const d=dialog(t.name,true)
    tag(d.body,state);hint(d.body,'版本 v'+t.version+' · '+taskSummary(t))
    detail(d.body,'任务摘要',{name:t.name,status:label(state),配置状态:label(t.status),生效时间:fmt(t.start),截止时间:fmt(t.end),version:t.version,target:taskSummary(t)}).open=true
    detail(d.body,'执行目标',{target:t.dest,template:t.template||null,capability_refs:t.capability_refs||[]})
    detail(d.body,'触发规则',triggerSummary(t))
    const recent=last||null;detail(d.body,'最近运行',recent?{at:recent.updated,state:label(recent.state),note:recent.note||''}:'尚无运行记录')
    detail(d.body,'版本历史',S.versions.filter(x=>x.id===t.id))
    const tech=detail(d.body,'技术配置',{inputs:t.inputs,route:t.route,policy:t.policy,priority:t.priority,resource:t.resource||'',timeout:t.timeout,parallel:t.parallel,attempts:t.attempts});tech.open=false
    detail(d.body,'操作审计',S.audit.filter(x=>x.object===t.id||x.result?.id===t.id))
    if(t.triggers.some(x=>['condition','event','api'].includes(x.kind)))hint(d.body,S.external?'触发地址 /api/automation/trigger · 使用 Bearer 认证':'未开启外部触发，请配置服务端 P001_AUTOMATION_TOKEN。')
   })
  }
  if(!rows.length)hint(list,q.value?'没有匹配当前搜索的任务。':'当前筛选条件下没有任务。')
 }
 q.oninput=()=>{query=q.value;show()};status.onchange=()=>{runFilter=status.value;show()};show()
 if(!u.data.cap_flows.length&&!u.data.tasks.length&&!u.data.cap_tasks.length)return
 const holder=el(u.root,'details')
 el(holder,'summary','既有流程任务与能力任务')
 const first=u.root.children.length
 legacy()
 while(u.root.children.length>first)holder.append(u.root.children[first])
 holder.open=Boolean(u.data.cap_flows?.length||u.data.tasks.length||u.data.cap_tasks?.length)
}
function templatePage(p){
 const r=div(p,'head');el(r,'h2','模板管理')
 opts(r,[[false,'公开模板'],[true,'任务专用']],privateOnly,x=>{privateOnly=x;render(u,S,legacy)})
 btn(r,'新建模板',()=>editor('template'),'primary')
 const list=div(p,'deck')
 for(const t of S.templates.filter(x=>x.public!==privateOnly)){
  const c=card(list,t.name+' v'+t.version,t.status)
  hint(c,label(t.target.kind)+' · '+(t.target.id||'取数方式执行适配核对')+' · '+t.refs.length+' 个引用')
  if(t.description)hint(c,t.description)
  const r=div(c)
  if(t.status==='published'){
   btn(r,'用此模板建任务',()=>{jump('tasks');editor('task',null,t)},'primary')
   if(!S.templates.some(x=>x.id===t.id&&x.version>t.version))btn(r,'发新版',()=>editor('template',t))
  }else if(t.target.kind!=='write'&&!t.public&&['draft','frozen'].includes(t.status))btn(r,'提炼为公开模板',()=>editor('template',null,t))
  if(!['flow','cap_flow','write','history'].includes(t.target.kind)&&['published','draft','frozen'].includes(t.status))btn(r,'独立测试',()=>confirmAction('测试模板','template_test',ref(t),'将按默认参数发起真实只读测试，回执在运行管理中单列。'+JSON.stringify(t.inputs)))
  btn(r,'详情与治理',()=>{
   const d=dialog(t.name,true)
   detail(d.body,'目标与默认参数',t.target).open=true
   detail(d.body,'参数',{inputs:t.inputs,route:t.route})
   detail(d.body,'引用与影响范围',t.refs).open=true
   if(t.redirect.id)detail(d.body,'合并指向',t.redirect).open=true
   if(t.status==='archived'&&!t.refs.length)btn(div(d.foot),'删除归档模板',()=>{d.close();confirmAction('删除模板','remove_template',ref(t),'从目录移除，保留版本和操作审计。',true)})
   if(['merged','archived'].includes(t.status))return
   hint(d.body,'弃用或合并仅影响新引用，原有执行仍锁定原版本。历史引用不允许归档。')
   const into=select(d.body,'合并至',[['','请选择'],...S.templates.filter(x=>x.id!==t.id&&x.status==='published'&&x.target.kind===t.target.kind&&x.target.id===t.target.id).map(x=>[key(x),x.name+' v'+x.version])])
   const why=field(d.body,'治理原因'),a=div(d.foot)
   for(const [op,s] of [['deprecate','弃用'],['merge','合并'],['archive','归档']])btn(a,'确认'+s,()=>{
    const other=S.templates.find(x=>key(x)===into.value)
    if(op==='merge'&&!other)throw Error('请选择合并目标')
    return commit(d,op,{...ref(t),into:other?ref(other):null},why.value)
   })
  })
 }
 if(!list.children.length)hint(list,'暂无模板。创建任务时可以直接指定目标，由系统保存专用模板。')
}
function writeItems(d,j){
 const p=d.body,selected=[]
 hint(p,j.dest.environment+' · '+j.dest.url+' · '+j.dest.scope)
 const grid=table(p,['选择','业务引用','结果','回执','原因'])
 for(const x of j.items){
  const r=el(grid,'tr'),cb=check(el(r,'td'),'')
  cb.ariaLabel='选择 '+x.id
  el(r,'td',x.id);tag(el(r,'td'),x.state);el(r,'td',x.history.at(-1)?.receipt||x.receipt||'—');el(r,'td',x.note)
  selected.push([cb,x])
 }
 const controls=div(p)
 for(const [command,title,states] of [['reconcile','回查原结果',['sending','unknown','undo_pending','undo_unknown']],['compensate','补偿已完成项',['completed']]]){
  if(!j.items.some(x=>states.includes(x.state)))continue
  btn(controls,title,()=>{
   const items=selected.filter(([c])=>c.checked).map(([,x])=>x)
   if(!items.length||items.some(x=>!states.includes(x.state)))throw Error('请只勾选符合条件的明细')
   const box=dialog(title)
   hint(box.body,j.dest.url+' · '+items.length+' 项')
   detail(box.body,'操作范围',items.map(x=>x.id)).open=true
   const why=field(box.body,'核对或补偿依据')
   const ack=command==='compensate'&&field(box.body,'补偿将改变外部结果，请输入批准范围 · '+j.dest.scope)
   const operation_id=crypto.randomUUID()
   btn(div(box.foot),'确认'+title,async()=>{
    await commit(box,command,{operation_id,id:j.id,items:items.map(x=>x.operation_id),ack:ack?.value},why.value)
    d.close()
   },'primary')
  })
 }
}
function inspect(j){
 const d=dialog(j.name,true),p=d.body
 const stateBox=div(p,'schedule-summary');tag(stateBox,j.state);hint(stateBox,j.note||({waiting:'尚未到执行时间',queued:'已进入执行队列',running:'正在执行',completed:'执行已完成',missed:'错过原定执行时间，等待处理',paused_gap:'暂停期间未执行',blocked:'排期被规则或依赖阻塞',failed:'执行失败',unknown:'执行结果尚未确认'}[j.state]||'当前排期状态'))
 const guidance={waiting:'等待计划时间，无需手动执行。',queued:'等待调度资源，请勿重复提交。',blocked:'请任务维护人核对阻塞原因，再做补跑预检。',unknown:'请运行人员核实原回执，确认前不要再次发送。',stopping:'已申请停止，等待执行端确认。',accepted:'下游已受理，仍需核对最终结果。'}
 if(guidance[j.state])hint(p,guidance[j.state])
 hint(p,(j.node?.flow_run_id?'所属动作节点 · ':'所属任务 · ')+j.name+' · v'+j.version+taskHint(j)+' · 触发方式 '+label(j.trigger))
 hint(p,'计划执行时间 · '+fmt(j.at)+(j.origin&&j.origin!==j.at?' · 原计划 '+fmt(j.origin):''))
 const attempts=j.attempts||[]
 const verification=j.events?.findLast(e=>e.note==='恢复核实原回执'||(j.reviewed&&e===j.events.at(-1)))
 if(verification)hint(p,'核实时间 '+fmt(verification.at)+' · 实际结束时间 '+(j.ended?fmt(j.ended):'未记录'))
 hint(p,'本期运行记录 · '+(attempts.length?attempts.length+' 次尝试':'尚无运行记录'))
 hint(p,'计划 '+fmt(j.origin)+' → 排期 '+fmt(j.at)+' → 排队 '+fmt(j.queued)+' → 派发 '+fmt(j.dispatched)+' → 开始 '+fmt(j.started)+' → 结束 '+fmt(j.ended))
 if(flowResult(j)!=='—')hint(p,flowResult(j))
 if(j.period)detail(p,'原期次与来源证据',j.period).open=true
 if(j.dest.kind==='write')writeItems(d,j)
 else if(j.items.length){
  const t=table(p,['分项','结果','依据','目录版本'])
  for(const x of j.items){const r=el(t,'tr');el(r,'td',x.id);tag(el(r,'td'),x.state);el(r,'td',x.note);el(r,'td',x.revision)}
 }
 for(const [index,a] of attempts.entries()){
  const receipts=j.dest.kind==='flow'?u.data.runs:u.center.calls
  const receipt=a.operation_id&&receipts?.find(r=>r.operation_id===a.operation_id&&a.trace_id&&r.trace_id===a.trace_id)
  const result=a.state||(!a.ended&&['running','stopping'].includes(j.state)?j.state:'unknown')
  detail(p,'第 '+(index+1)+' 次 · '+label(result)+' · 查看操作与追踪依据',{尝试:a,回执:receipt||undefined})
  if(result==='unknown'&&j.state!=='unknown')hint(p,'最终结果待核实，请先核对原操作，勿重复执行。')
  const link=(title,path,ids)=>{
   const anchor=el(p,'a',title)
   anchor.href=u.urlFor(path,ids);anchor.target='_blank';anchor.rel='noopener'
  }
  const ids={...a.operation_id?{op:a.operation_id}:{},...a.trace_id?{trace_id:a.trace_id}:{}}
  if(ids.op&&ids.trace_id){
   if(j.dest.kind==='flow')link('查看本次流程运行','/flow.html',ids)
   if(['cap_flow','capability'].includes(j.dest.kind))link('核对能力调用与阻断审计','/ucc.html',ids)
  }
  if(j.node?.flow_run_id)link('查看上游流程','/flow.html',{op:'node_'+j.id,trace_id:j.node.flow_run_id})
 }
 detail(p,'执行依据与操作轨迹',j)
 const a=div(d.foot)
 const openRun=()=>refreshRuns(()=>{d.close();tab='runs';runFilter='';query=j.id;focusTask=j.task})
 if(j.state==='blocked'){
  const t=ownerOf(j)
  const reason=!t||taskState(t)!=='active'?'当前任务版本未生效或已失效':
   j.dest.kind==='write'?'写入任务不支持补跑':
   j.at>S.stamp?'尚未到执行时间':
   S.stamp-j.at>S.config.recovery_seconds?'已超过补跑期限':
   attempts.length>=S.config.max_attempts?'已达尝试上限':
   !t.current&&j.dest.kind!=='history'?'未允许按当前数据补跑且无历史快照':''
  if(reason)hint(p,'无法补跑 · '+reason)
  else btn(a,'进入补跑预检',()=>{d.close();review([j],'recover')})
 }
 if(['missed','paused_gap'].includes(j.state))btn(a,'进入补跑预检',()=>{d.close();review([j],'recover')})
 if(j.state==='unknown'&&j.dest.kind!=='write')btn(a,'核对原回执',()=>{d.close();review([j],'review')})
 if(j.state==='failed'){
  btn(a,'查看运行记录',openRun)
  btn(a,'进入重试预检',()=>{d.close();review([j],'retry')})
 }
 if(j.state==='partial')btn(a,'查看执行详情',openRun)
 if(j.state==='accepted')btn(a,'查看后续执行状态',openRun)
 if(['queued','running','stopping'].includes(j.state))btn(a,'查看执行进度',openRun)
 if(j.state==='completed')btn(a,'查看运行记录',openRun)
}
function flowResult(j){
 if(!['flow','cap_flow'].includes(j.dest.kind)||!j.attempts?.length)return '—'
 if(j.reviewed)return '人工核实 · '+label(j.business)
 if(j.state==='accepted'||(j.state==='unknown'&&j.business==='running'))return '下游已受理，等待最终结果。请按追踪号核对原回执'
 if(j.state==='unknown')return '最终结果暂时无法确认，请核对原回执，勿重复派发'
 if(['running','stopping'].includes(j.state))return '已派发，等待下游回执'
 if(j.state==='completed'&&j.business==='completed')return j.dest.kind==='cap_flow'?'下游只读调用已完成':'下游流程已完成'
 if(j.business==='failed')return '下游执行失败'
 if(j.business==='partial')return '下游部分完成，请查看原回执'
 if(['failed','retry'].includes(j.state))return '派发失败，未取得下游执行回执'
 return '—'
}
function review(list,cmd){
 if(!list.length)throw Error('请先选择记录。')
 const text={recover:'补跑',cancel:'取消或请求终止',retry:'重试失败项',review:'核实未知结果'}[cmd]
 const d=dialog(text),p=d.body
 if(cmd==='recover'&&list.length===1&&list[0].state==='blocked'){
  const j=list[0]
  hint(p,j.name+' · '+fmt(j.at)+' · 阻塞原因：'+(j.note||j.problem||'请预检核实'))
 }
 const why=field(p,'操作原因')
 const writes=cmd==='retry'&&list.some(j=>j.dest.kind==='write')&&check(div(p),'确认按原操作号重试明确可重试的写入项，拒绝、已完成和未知项不重发')
 const current=cmd==='recover'&&list.some(j=>j.dest.kind!=='history')&&check(div(p),'确认按当前数据补跑，不作为历史复现')
 const ev=cmd==='review'&&field(p,'原回执或核查依据'),decision=ev&&select(p,'核查结论',[['','请选择'],'completed','failed',...(['flow','cap_flow'].includes(list[0].dest.kind)?['partial']:[]),'cancelled'])
 const box=div(p,'inner'),foot=div(d.foot)
 const body=()=>({command:cmd,retry_writes:writes?.checked,ids:list.map(x=>x.id),use_current:current?.checked,evidence:ev?.value,decision:decision?.value})
 const show=r=>{
  box.replaceChildren()
  for(const x of r.results){
   const queued=x.state==='queued'
   const result=['recover','retry'].includes(cmd)
    ?(queued?'已入队，等待执行':'入队失败 · '+(x.note||label(x.state)))
    :label(x.state)
   hint(box,x.name+' · 提交已确认 · '+result)
  }
 }
 const chosen=new Set()
 let proof,operationId,ok
 function invalidate(){
  proof=null;chosen.clear();ok.disabled=true;box.replaceChildren()
 }
 btn(foot,'预检',async()=>{
  invalidate()
  const request=body(),r=await api('check',request)
  if(JSON.stringify(request)!==JSON.stringify(body()))return
  proof=r.proof;operationId=crypto.randomUUID()
  for(const row of r.results){
   const j=list.find(x=>x.id===row.id)
   const cb=check(div(box),row.name+' · '+periodLabel(j)+' · '+(row.allowed?'预检通过':row.note||label(row.state)),row.allowed)
   cb.disabled=!row.allowed
   if(row.allowed)chosen.add(row.id)
   cb.onchange=()=>{if(cb.checked)chosen.add(row.id);else chosen.delete(row.id);ok.disabled=!chosen.size}
  }
  ok.disabled=!chosen.size
 })
 ok=btn(foot,'确认'+text,async()=>{
  if(!proof||!chosen.size)throw Error('请重新预检并勾选记录。')
  const r=await api('batch',{...body(),ids:[...chosen],proof,operation_id:operationId,confirmed:true,reason:why.value})
  show(r);foot.replaceChildren();hint(foot,'操作结束，以上为逐项结果。')
  await u.refresh()
 },'primary')
 ok.disabled=true
 p.oninput=e=>{if(!box.contains(e.target))invalidate()}
}
function runs(p){
 const head=div(p,'head');el(head,'h2','运行管理')
 btn(head,'刷新回执',()=>refreshRuns())
 const r=div(p,'bar')
 const filter=select(r,'运行状态',[['','全部'],['attention','待处理'],['live','执行中与等待'],...new Set([...S.jobs.map(x=>x.state),runFilter].filter(v=>v&&!['live','attention'].includes(v)))],runFilter)
 const tasks=select(r,'任务',[['','全部任务'],...S.tasks.map(x=>[x.id,x.name])],focusTask)
 const search=field(r,'任务名称或追踪号',query)
 const actions=div(p),chosen=new Set()
 for(const [k,s] of [['recover','补跑'],['retry','重试失败项'],['cancel','取消或请求终止']])btn(actions,s,()=>review(S.jobs.filter(x=>chosen.has(x.id)),k))
 const cnt=el(actions,'small'),box=div(p,'inner')
 function update(){
  box.replaceChildren();chosen.clear()
  runFilter=filter.value;focusTask=tasks.value;query=search.value
  const rows=S.jobs.filter(x=>(!runFilter||runFilter===x.state||runFilter==='attention'&&attention.includes(x.state)||runFilter==='live'&&live.includes(x.state))&&(!focusTask||x.task===focusTask)&&[x.name,x.id,...x.attempts.map(a=>a.trace_id)].join(' ').includes(query))
  const count=()=>cnt.textContent='已选 '+chosen.size+' / '+rows.length+' · 每批最多 '+S.config.batch
  count()
  if(!rows.length){hint(box,'暂无符合条件的运行记录。');return}
  const tableBody=table(box,['选择','任务','触发方式','原计划','执行时间','调度或执行','流程结果','备注','操作'])
  const boxes=[]
  const all=check(tableBody.closest('table').querySelector('th'),'全选')
  all.onchange=()=>boxes.forEach(x=>{x.checked=all.checked;x.onchange()})
  for(const x of rows){
   const tr=el(tableBody,'tr'),cb=check(el(tr,'td'),'')
   boxes.push(cb);cb.ariaLabel='选择 '+x.name;cb.onchange=()=>{if(cb.checked)chosen.add(x.id);else chosen.delete(x.id);count()}
   for(const v of [x.name+' v'+x.version+taskHint(x),label(x.trigger),fmt(x.origin),fmt(x.started)])el(tr,'td',v)
   tag(el(tr,'td'),x.state)
   el(tr,'td',flowResult(x));el(tr,'td',x.note||'—')
   btn(el(tr,'td'),'查看详情',()=>refreshRuns(null,x.id))
  }
 }
 filter.onchange=tasks.onchange=search.oninput=update;update()
}
function reschedule(x,target){
 if(x.state&&!canAdjust(x))return inspect(x)
 if(x.problem||x.skip||!canAdjust(x)){const d=dialog('查看排期');hint(d.body,x.problem||x.skip||'当前期次不可改期');hint(d.body,'本期运行记录 · 尚无运行记录'+taskHint(x));detail(d.body,'日历判定依据',x.basis);return}
 const d=dialog('单次改期')
 hint(d.body,x.name+' · 原计划 '+fmt(x.origin)+' · 当前排期 '+fmt(x.at))
 hint(d.body,'本期运行记录 · 尚无运行记录'+taskHint(x))
 const time=field(d.body,'新排期（本机时间）',target||local(x.at),'datetime-local')
 const why=field(d.body,'调整原因'),box=div(d.body,'inner'),r=div(d.foot)
 const args=()=>({id:x.task,version:x.version,key:x.key,origin:x.origin,at:timestamp(time.value)})
 let signature,apply
 btn(r,'预览影响',async()=>{
  const result=await api('preview',args())
  box.replaceChildren()
  hint(box,'调整至 '+fmt(result.at)+' · 同时段任务 '+(result.conflicts.join('、')||'无'))
  hint(box,'仅本期 · '+result.target+' · v'+result.version+' · 冲突策略 '+label(result.policy)+' · 互斥资源 '+(result.resource||'无附加资源'))
  detail(box,'日历判定依据',{调整前:result.previous_basis,调整后:result.basis})
  signature=result.signature;apply.disabled=false
 })
 apply=btn(r,'确认改期',()=>commit(d,'adjust',{...args(),signature},why.value),'primary')
 apply.disabled=true;time.oninput=()=>apply.disabled=true
}

async function schedule(p){
 const head=div(p,'head');el(head,'h2','调度管理')
 opts(head,[['day','日'],['week','周'],['month','月'],['timeline','时间轴'],['list','列表']],mode,m=>{mode=m;render(u,S,legacy)})
 const r=div(p)
 const filter=select(r,'任务',[['','全部任务'],...S.tasks.map(x=>[x.id,x.name+' · '+label(taskState(x))])],focusTask)
 const statusFilter=select(r,'排期状态',[['','全部状态'],...Object.entries(scheduleStatusLabel).map(([id,name])=>[id,name])],scheduleStatus)
 const change=()=>render(u,S,legacy)
 filter.onchange=()=>{focusTask=filter.value;change()}
 statusFilter.onchange=()=>{scheduleStatus=statusFilter.value;change()}
 const begin=mode==='month'?date.slice(0,7)+'-01':mode==='week'?plus(date,-((new Date(date+'T00:00').getDay()+6)%7)):date
 const step=mode==='month'?new Date(+begin.slice(0,4),+begin.slice(5,7),0).getDate():mode==='day'?1:7
 btn(r,'上一期',()=>{date=plus(begin,mode==='month'?-1:-step);change()})
 const x=field(r,'日期',date,'date')
 x.onchange=()=>{date=x.value||today();change()}
 btn(r,'下一期',()=>{date=plus(begin,step);change()})
 btn(r,'今天',()=>{date=today();change()})
 if(mode==='timeline'){
  btn(r,'放大',()=>{zoom=Math.min(8,zoom*2);change()})
  btn(r,'缩小',()=>{zoom=Math.max(1,zoom/2);change()})
 }
 hint(p,'本机时间 · '+begin+' 至 '+plus(begin,step-1)+' · 点击查看或调整，未来计划可拖至目标日期。')
 const from=timestamp(begin+'T00:00'),to=timestamp(plus(begin,step)+'T00:00')
 const res=await api('plans',{from,to,task:focusTask})
 const visible=res.slots.filter(x=>!scheduleStatus||scheduleGroup(x.state)===scheduleStatus)
 const summary=div(p,'schedule-summary-bar')
 for(const [name,items] of [['排期总数',res.slots],['待执行',res.slots.filter(x=>scheduleGroup(x.state)==='pending')],['执行中',res.slots.filter(x=>scheduleGroup(x.state)==='running')],['需处理',res.slots.filter(x=>scheduleGroup(x.state)==='attention')]]){const b=div(summary,'schedule-summary-item');el(b,'small',name);el(b,'b',String(items.length))}
 if(res.truncated)hint(p,'计划过多，请缩短范围或筛选单个任务。')
 const sc=div(p,'scroll'),body=div(sc,mode==='timeline'?'track':mode==='list'?'inner':'month')
 let drag
 function chip(parent,x){
  const b=btn(parent,fmt(x.at).slice(11)+' '+x.name+' · '+(x.note||x.problem||x.skip||label(x.state||'计划'))+taskHint(x),()=>reschedule(x),'slot')
  if(x.problem||x.skip||attention.includes(x.state))b.classList.add('error')
  b.dataset.slotId=x.id
  b.title=fmt(x.at)+' '+x.name+' · '+label(x.trigger)
  b.draggable=!x.problem&&!x.skip&&canAdjust(x)
  b.ondragstart=e=>{drag=x;e.dataTransfer.setData('text/plain',x.id)}
  b.ondragend=()=>drag=null
  return b
 }
 if(mode==='list'){
  if(!visible.length)hint(body,'本期无符合筛选条件的排期。')
  for(const x of visible){const r=div(body);el(r,'b',day(x.at));chip(r,x)}
 }else if(mode==='timeline'){
  body.style.width=step*220*zoom+'px';body.style.setProperty('--step',100/step+'%')
  for(let i=0;i<step;i++){const a=el(body,'b',plus(begin,i));a.style.cssText='display:inline-block;width:'+100/step+'%'}
  const lanes=[]
  const pos=v=>100*(v-from)/(to-from)+'%'
  for(const x of visible){
   const b=chip(body,x)
   let n=lanes.findIndex(last=>(x.at-last)/(to-from)*step*220*zoom>154)
   if(n<0)n=lanes.length
   lanes[n]=x.at;b.style.left=pos(x.at);b.style.top=30+n*40+'px'
  }
  body.style.height=80+lanes.length*40+'px'
  if(from<=S.stamp&&S.stamp<to)div(body,'now').style.left=pos(S.stamp)
  body.ondragover=e=>e.preventDefault()
  body.ondrop=e=>{e.preventDefault();if(drag)reschedule(drag,local(from+(e.clientX-body.getBoundingClientRect().left)/body.offsetWidth*(to-from)))}
 }else{
  if(mode==='day')body.style.gridTemplateColumns='1fr'
  for(let i=0;i<step;i++){
   const v=plus(begin,i),n=new Date(v+'T00:00').getDay(),d=div(body,'day'+(v===today()?' today':''))
   if(i===0&&mode==='month')d.style.gridColumnStart=n||7
   el(d,'b',v.slice(5)+' 周'+'日一二三四五六'[n])
   d.ondragover=e=>{e.preventDefault();d.classList.add('over')}
   d.ondragleave=()=>d.classList.remove('over')
   d.ondrop=e=>{e.preventDefault();d.classList.remove('over');if(drag)reschedule(drag,v+local(drag.at).slice(10))}
   visible.filter(x=>day(x.at)===v).forEach(x=>chip(d,x))
  }
 }
}
let legacy,located=false
export function render(tools,state,old){
 ++runRequest;u=tools;S=state;legacy=old
 owners=new Map(S.versions.map(t=>[key(t),t]))
 const lookup=new URLSearchParams(location.search)
 let selectedJob
 if(!located&&lookup.get('job')){
  located=true;tab='runs'
  selectedJob=S.jobs.find(j=>j.id===lookup.get('job'))
  if(selectedJob){query=selectedJob.id;focusTask=selectedJob.task}
  else u.notice('当前没有对应期次。下方为运行列表，请核对原节点记录。',true)
 }
 if(!located&&lookup.get('attempt')&&lookup.get('trace_id')){
  located=true;tab='runs'
  const job=S.jobs.find(x=>x.attempts.some(a=>a.operation_id===lookup.get('attempt')&&a.trace_id===lookup.get('trace_id')))
  if(job){query=job.id;selectedJob=job}
  else {query='';u.notice('没有同时匹配操作和追踪标识的期次，请核实原记录。',true)}
 }
 u.root.replaceChildren()
 const main=div(u.root,'aut'),h=div(main,'head')
 opts(h,[['tasks','任务管理'],['schedule','调度管理'],['runs','运行管理'],['templates','模板管理']],tab,k=>jump(k))
 const healthy=S.health.stamp&&S.stamp-S.health.stamp<=S.config.tick_seconds*3
 el(h,'small',healthy?'最近巡检 '+fmt(S.health.stamp):'尚未确认调度服务正常，请核对服务状态',healthy?'':'error')
 const stats=div(main,'stats')
 for(const [name,count,k,f] of [['启用任务',S.tasks.filter(x=>taskState(x)==='active').length,'tasks','active'],['执行与等待',S.jobs.filter(x=>live.includes(x.state)).length,'runs','live'],['待处理',S.jobs.filter(x=>attention.includes(x.state)).length,'runs','attention'],['公开模板',S.templates.filter(x=>x.public).length,'templates']]){
  const b=btn(stats,name,()=>{privateOnly=false;jump(k,f)});el(b,'b',count)
 }
 const p=div(main,'box')
 if(tab==='schedule')schedule(p).catch(e=>u.notice(e.message,true))
 else ({tasks:taskPage,runs,templates:templatePage})[tab](p)
 if(selectedJob)inspect(selectedJob)
}
export function nodes(tools,state){
 u=tools;S=state
 const p=u.panel('自动化动作节点');p.classList.add('aut')
 const list=S.templates.filter(t=>t.status==='published'&&!['flow','cap_flow','write','history'].includes(t.target.kind))
 if(list.length){
  const r=div(p),name=field(r,'节点流程名称'),sel=select(r,'动作模板',list.map(t=>[key(t),t.name+' v'+t.version]))
  btn(r,'配置动作节点',()=>confirmAction('启用节点流程','node',{name:name.value,template:ref(list.find(t=>key(t)===sel.value))},'按模板版本及默认参数执行独立动作，不生成定时任务。'))
 }else hint(p,'发布独立动作模板后，可将它绑定到节点流程。')
 for(const n of S.nodes){
  const c=card(p,n.name,n.status)
  hint(c,'引用 '+S.templates.find(t=>key(t)===key(n.template))?.name+' v'+n.template.version)
  btn(div(c),'运行节点',()=>confirmAction('运行节点','node_run',{...ref(n),flow_run_id:crypto.randomUUID(),step_id:n.id,shard_id:'main',round_no:'1'},'确认按模板参数调用，回执可在运行管理查询。'))
  const trace=new URLSearchParams(location.search).get('trace_id')
  for(const j of S.jobs.filter(x=>x.task===n.id&&(!trace||x.node?.flow_run_id===trace)))btn(div(c),fmt(j.created)+' · '+label(j.state),()=>inspect(j))
 }
}



