import {workspace, coordination} from '/_ui/services/workspace.js'
const page=document.body.dataset.module
const root=document.querySelector('main')
let dirty=false
const changes=new BroadcastChannel("p001-coordination-refresh")
let data, defs, current='FETCH.03', modelId='', selectedFlow='', busy=false
function el(parent,tag,text,cls){
 const n=document.createElement(tag)
 if(cls)n.className=cls
 if(text!=null)n.textContent=text
 parent.append(n)
 return n
}
function action(parent,label,fn,cls=''){
 const button=el(parent,'button',label,cls)
 button.type='button'
 button.onclick=async()=>{
  if(busy)return
  busy=true;button.disabled=true;notice('')
  try{await fn()}catch(e){notice(e.message,true)}
  finally{busy=false;button.disabled=false}
 }
 return button
}
function notice(msg,error=false){
 const n=document.querySelector('#notice')
 n.textContent=msg;n.className=error?'error':''
}
const row=p=>el(p,'div',null,'row')
const hint=(p,s)=>el(p,'p',s)
function panel(title){
 const n=el(root,'section')
 el(n,'h2',title)
 return n
}
function card(p,title,sub){
 const c=el(p,'article')
 el(c,'strong',title);if(sub)hint(c,sub)
 return c
}
function select(p,options,value,fn,label){
 const s=el(p,'select')
 s.ariaLabel=label
 for(const [v,t] of options)s.add(new Option(t,v,false,v===value))
 s.onchange=()=>fn(s.value)
 return s
}
function input(p,ph){
 const n=el(p,'input');n.placeholder=ph;n.ariaLabel=ph;n.maxLength=80;return n
}
const names={reviewed:'已核查，未认定成功',active:'已启用',draft:'草稿',validated:'校验通过',published:'已发布未启用',paused:'已暂停',completed:'已完成',failed:'失败',unknown:'结果未知，请核查',running:'执行中',awaiting_inference:'待推演服务处理'}
const key=x=>x.id+'@'+x.version
function pin(m){
 const {model_id,version,path_id,catalog_revision,bindings}=m
 return {model_id,version,path_id,catalog_revision,bindings}
}
function modelPanel(parent){
 const m=data.models.find(x=>x.model_id===modelId)||data.models[0]
 if(!m){hint(parent,'暂无已发布业务模型，请先在企业大脑完成建模。');return}
 modelId=m.model_id
 select(parent,data.models.map(x=>[x.model_id,x.name+' · v'+x.version]),modelId,v=>{modelId=v;render()},'业务模型')
 hint(parent,'路径 '+m.path_id+' · 方式目录 r'+m.catalog_revision)
 for(const x of m.bindings){
  const c=card(parent,x.object,(x.parent==null?'起点':'依赖节点 '+(x.parent+1))+' → '+x.method_code+' → '+x.capability_ref+' → '+x.source)
  hint(c,[x.plan_id,x.strategy,x.risk.includes('DUPLICATE_SOURCE_TABLE')?'重复表引用，请核对粒度':''].filter(Boolean).join(' · '))
 }
 for(const n of m.inactive)el(parent,'p',n+' 非当前启用版本，仅供手工复核。','error')
 for(const e of m.errors)el(parent,'p',e,'error')
 return m
}
async function save(url,body,msg){
 await coordination(url,body)
 changes.postMessage(page)
 await refresh();notice(msg)
}
function runs(){
 const p=panel('执行与变更记录')
 const filter=input(p,'按追踪号、操作号或名称筛选')
 filter.value=new URLSearchParams(location.search).get('op')||new URLSearchParams(location.search).get('trace_id')||''
 const box=el(p,'div')
 filter.oninput=()=>{
  box.replaceChildren()
  for(const x of data.runs.filter(x=>JSON.stringify(x).includes(filter.value.trim()))){
   const c=el(box,'details')
   el(c,'summary',new Date(x.stamp*1000).toLocaleString()+' · '+(x.flow_name||({flow:'流程',task:'任务',strategy:'推演申请',metric:'正式计算'}[x.kind]||x.kind))+' · '+(x.action||'')+' '+(names[x.status]||x.status))
   hint(c,'追踪号 '+x.trace_id+' · 操作号 '+x.operation_id)
   if(x.status==='unknown'){
    const line=el(c,'label'),ok=el(line,'input');ok.type='checkbox'
    el(line,'span','我已在来源端核查原执行，确认可以解除防重锁。不会自动重试或标为成功。')
    action(c,'登记核查',()=>{
     if(!ok.checked)throw Error('请先核查原操作。')
     return save('/api/automation/runs',{action:'review',original_id:x.operation_id,verified:true},'核查已记录')
    })
   }
   if(x.error)el(c,'p',(x.failed_step?'失败节点 '+x.failed_step+' · ':'')+x.error,'error')
   if(x.events?.length){
    const steps=defs.at(-1).nodes
    for(const e of x.events){
     const label=steps.find(n=>n.id===e.step)?.title
     hint(c,[e.ms+' ms',e.step+' '+label,e.node!=null?'子计划 '+(e.node+1):'',e.method,e.source_id,e.plan_id,e.read_rows!=null?e.read_rows+' 行':'',e.code].filter(Boolean).join(' · '))
    }
   }
   if(x.pin)hint(c,'模型 v'+x.pin.version+' · '+x.pin.path_id+' · 方式目录 r'+x.pin.catalog_revision)
   if(x.plans)for(const plan of x.plans)hint(c,plan.plan_id+' · '+plan.strategy)
   if(x.sources)for(const source of x.sources)hint(c,(source.source_time||'来源时间未回传')+' · 返回 '+(source.returned??'未知')+' 行')
   const raw=el(c,'details');el(raw,'summary','查看完整回执字段')
   el(raw,'pre',JSON.stringify(x,null,2))
  }
  if(!box.children.length)hint(box,'暂无匹配记录')
 }
 filter.oninput()
}
async function execute(x,isTask){
 const ids={operation_id:crypto.randomUUID(),trace_id:crypto.randomUUID()}
 const body={...ids,version:x.version,[isTask?'task_id':'flow_id']:x.id}
 await ModelSamples.view(isTask?'task':'trial',body)
 changes.postMessage(page)
 await refresh()
 notice('本次追踪号 '+ids.trace_id+'，请核对执行记录。')
}
function workflow(){
 const family=defs.at(-1)
 const p=panel('系统标准流程 · '+defs.length+' 类')
 const group=el(p,'div',null,'tabs')
 for(const d of defs)action(group,d.title,()=>{current=d===family?'FETCH.03':d.title;render()},d.title===current||d===family&&current.startsWith('FETCH.')?'primary':'')
 const old=defs.slice(0,-1).find(d=>d.title===current)
 if(old){
  hint(p,old.description)
  for(const [i,s] of old.steps.entries())card(p,(i+1)+' · '+s)
  return
 }
 const r=row(p)
 select(r,family.presets.map(x=>[x.id,x.id+' · '+x.name]),current,v=>{current=v;render()},'预设方案')
 hint(p,family.presets.find(x=>x.id===current).rule)
 hint(p,'系统模板 v1 · 锁定节点不可旁路。点击节点查看输入、处理与分支。')
 const canvas=el(p,'div',null,'canvas')
 const detail=el(p,'article')
 const edges=document.createElementNS('http://www.w3.org/2000/svg','svg')
 edges.setAttribute('aria-hidden','true')
 canvas.append(edges)
 const buttons=new Map()
 function draw(id){
  edges.replaceChildren()
  const rect=canvas.getBoundingClientRect()
  const svg=(tag,attrs)=>{
   const n=document.createElementNS(edges.namespaceURI,tag)
   for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v)
   edges.append(n)
  }
  for(const node of family.nodes){
   const a=buttons.get(node.id).getBoundingClientRect()
   const tos=[...new Set(node.next.match(/\d{2}/g)||[])]
   for(const to of tos){
    if(!buttons.has(to))continue
    const b=buttons.get(to).getBoundingClientRect()
    const selected=id===node.id
    const right=b.left>a.left
    const line=selected?'#185cd7':'#a4bcdd'
    const adjacent=Math.abs(b.y-a.y)<3&&Math.abs(Number(to)-Number(node.id))===1
    if(!adjacent&&!selected)continue
    let d,arrow
    if(adjacent){
     const ax=(right?a.right:a.left)-rect.x,bx=(right?b.left:b.right)-rect.x,y=a.y+a.height/2-rect.y
     d='M'+ax+' '+y+' H'+bx
     arrow='M'+(bx+(right?-6:6))+' '+(y-4)+' L'+bx+' '+y+' l'+(right?-6:6)+' 4'
    }else{
     const ax=a.x+a.width/2-rect.x,bx=b.x+b.width/2-rect.x
     const down=b.y>a.y,ay=(down?a.bottom:a.top)-rect.y,by=(down?b.top:b.bottom)-rect.y
     const gap=ay+(down?12:-12),endGap=by+(down?-12:12)
     const side=a.left-rect.x-12
     d='M'+ax+' '+ay+' V'+gap+' H'+side+' V'+endGap+' H'+bx+' V'+by
     arrow='M'+(bx-4)+' '+(by+(down?-6:6))+' L'+bx+' '+by+' l4 '+(down?-6:6)
    }
    for(const path of [d,arrow])svg('path',{d:path,stroke:line,'stroke-width':selected?2:1.5,fill:'none'})
   }
  }
 }
 const show=id=>{
  const x=family.nodes.find(n=>n.id===id)
  for(const [k,b] of buttons)b.classList.toggle('chosen',k===id)
  draw(id);detail.replaceChildren()
  el(detail,'strong',id+' · '+x.title+(x.required?' · 强制管控':''))
  hint(detail,'输入　'+x.inputs);hint(detail,'处理　'+x.action);hint(detail,'出口　'+x.next)
  const links=row(detail)
  for(const n of new Set(x.next.match(/\d{2}/g)||[]))if(buttons.has(n))action(links,'转至 '+n,()=>show(n))
 }
 for(const n of family.nodes){
  const btn=action(canvas,n.id+'  '+n.title+(n.required?'  ●':''),()=>show(n.id))
  el(btn,'small',n.next)
  buttons.set(n.id,btn)
 }
 show('01')
 const resize=new ResizeObserver(()=>{if(canvas.isConnected)draw(family.nodes.find(n=>buttons.get(n.id).classList.contains('chosen')).id);else resize.disconnect()})
 resize.observe(canvas)
 const box=panel('派生流程 · 固定来源与版本')
 hint(box,current==='FETCH.03'?'按锁定模型整体取样，手动执行会读取真实来源。':'当前仅可保存派生定义，尚无对应正式执行器。')
 const m=modelPanel(box)
 if(m){
  const bar=row(box),name=input(bar,'派生流程名称')
  action(bar,'保存派生草稿',()=>save('/api/flows/versions',{action:'derive',preset:current,name:name.value,pin:pin(m)},'已保存草稿'),'primary')
 }
 const list=panel('派生版本')
 if(!data.flows.length)hint(list,'尚未派生流程')
 for(const x of data.flows){
  const c=card(list,x.name+' v'+x.version+' · '+names[x.status],x.preset+' v'+x.template_version+' · '+x.model+' v'+x.pin.version+' · '+x.pin.path_id)
  const bar=row(c)
  const [cmd,title]={draft:['validate','校验'],validated:['publish','发布'],published:['enable','启用此版本'],active:['disable','停用']}[x.status]
  action(bar,title,()=>save('/api/flows/versions',{action:cmd,id:x.id,version:x.version},title+'完成'))
  if(x.status==='active')action(bar,'手动取样并查看依据',()=>execute(x,false),'primary')
  if(m&&data.flows.find(f=>f.id===x.id)===x){
   const n=input(bar,'修订名称');n.value=x.name
   action(bar,'按上方选择另存新版本',()=>save('/api/flows/versions',{action:'revise',id:x.id,version:x.version,preset:current,pin:pin(m),name:n.value},'已生成新版本，原引用保持不变'))
  }
 }
 runs()
}
function tasks(){
 const p=panel('新建任务')
 const flows=data.flows.filter(x=>x.status==='active')
 if(!flows.length)hint(p,'暂无可用目标，请先在 Agent 编排中发布并启用流程。')
 else{
  const bar=row(p),n=input(bar,'任务名称')
  const s=select(bar,flows.map(x=>[key(x),x.name+' v'+x.version]),selectedFlow,v=>selectedFlow=v,'执行目标')
  const interval=select(bar,[['0','仅手动'],['60','每小时'],['1440','每 24 小时'],['10080','每 7 天']],'0',()=>{},'触发周期')
  const allow=el(p,'label'),confirm=el(allow,'input')
  confirm.type='checkbox'
  el(allow,'span','同意按所选周期读取真实来源。服务运行期间生效，失败暂停后续调度，结果未知须核查。')
  action(bar,'创建任务',()=>{
   if(+interval.value&&!confirm.checked)throw Error('请先确认定时取样。')
   const f=flows.find(x=>key(x)===s.value)
   return save('/api/automation/tasks',{action:'create',schedule_confirmed:confirm.checked,interval:+interval.value,flow_id:f.id,version:f.version,name:n.value},'已绑定目标版本')
  },'primary')
 }
 const list=panel('任务清单')
 if(!data.tasks.length)hint(list,'暂无任务。手工查看实例不会自动创建任务。')
 for(const x of data.tasks){
  const c=card(list,x.name+' · '+names[x.status],x.flow_name+' v'+x.flow_version+' · '+(x.interval?'每 '+x.interval+' 分钟':'仅手动')+' · '+x.pin.path_id)
  const bar=row(c),on=x.status==='active'
  const last=data.runs.find(z=>z.task_id===x.id&&z.stamp>=x.start&&['failed','unknown','running'].includes(z.status))
  if(last)hint(c,'有待核对的执行记录 · '+last.trace_id+' · '+names[last.status]+(last.status==='failed'?'，定时任务核查后可暂停再恢复':''))
  if(on)action(bar,'执行取样',()=>execute(x,true),'primary')
  action(bar,on?'暂停':'恢复',()=>save('/api/automation/tasks',{action:on?'disable':'enable',id:x.id,version:x.version},'状态已更新'))
 }
 runs()
}
function capabilities(){
 const p=panel('能力绑定预览')
 hint(p,'依据业务模型查看节点、实现与来源。此处只检查配置，不发起连接。')
 modelPanel(p)
 const list=panel('能力目录 · r'+data.revision)
 const grid=el(list,'div',null,'grid')
 for(const x of data.capabilities){
  const c=card(grid,x.name+' · '+x.capability_id,x.status)
  if(x.adapter)hint(c,'实现　'+x.adapter+' · 契约 v'+x.version)
  for(const i of x.instances)hint(c,i.name+' · '+i.id+' · '+i.tables+' 张启用表')
 }
 runs()
}
function policy(){
 const p=panel('正式指标结果')
 const m=modelPanel(p)
 if(m){
  for(const x of m.metrics){
   const bar=row(p);el(bar,'strong',x.name+' v'+x.v+' · '+x.state)
   action(bar,'全量文件求和',()=>save('/api/strategy/metrics',{metric_id:x.id,pin:pin(m)},'已生成正式指标结果'))
  }
  if(!m.metrics.length)hint(p,'当前模型没有绑定指标。建模样本不能作为正式指标结果。')
 }
 const box=panel('发起策略推演'),name=input(box,'推演主题')
 const menu=el(box,'details'),label=el(menu,'summary','选择指标结果')
 const chosen=new Set()
 if(!data.metrics.length)hint(menu,'暂无已完成的正式指标结果。')
 for(const x of data.metrics){
  const line=el(menu,'label'),check=el(line,'input')
  check.type='checkbox';check.onchange=()=>{if(check.checked)chosen.add(x);else chosen.delete(x);label.textContent='已选 '+chosen.size+' 项'}
  el(line,'span',x.name+' v'+x.version+' · '+x.value+' '+x.unit+' · '+x.scope+' · '+x.trace_id)
 }
 action(box,'提交推演申请',()=>{
  if(!chosen.size)throw Error('先等任务执行完成，并选择指标再推演')
  return save('/api/strategy/runs',{name:name.value,metric_results:[...chosen].map(x=>({request_id:x.id,caliber_version:x.version}))},'已记录申请，推演服务尚未接通。')
 },'primary')
 hint(box,'仅登记人工申请，不生成策略或自动发布。')
 for(const x of data.strategies)card(box,x.name+' · '+names[x.status],x.metric_results.map(z=>z.request_id).join('、'))
 runs()
}
function render(){
 root.replaceChildren()
 for(const msg of data.errors)el(root,'p',msg,'error')
 ;({flow:workflow,auto:tasks,ucc:capabilities,policy})[page]()
}
async function refresh(){
 ;[data,defs]=await Promise.all([coordination('/api/coordination'),workspace.definitions()])
 render()
 dirty=false
}
root.addEventListener('input',()=>{dirty=true})
changes.onmessage=()=>{
 if(dirty||busy||document.querySelector('dialog[open]')){
  notice('其他模块已更新。保留当前输入，核对后可点刷新。')
 }else refresh().catch(e=>notice(e.message,true))
}
action(document.querySelector('header'),'刷新',async()=>{await refresh();notice('已读取最新配置和回执')})
refresh().catch(e=>notice(e.message,true))
