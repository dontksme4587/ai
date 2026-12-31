import {workspace, coordination} from '/_ui/services/workspace.js'
const page=document.body.dataset.module
const root=document.querySelector('main')
let dirty=false
const changes=new BroadcastChannel("p001-coordination-refresh")
let data, defs, guidedOverview={plans:[]}, center={providers:[],instances:[],capabilities:[],routes:[],tests:[],audit:[]}, current='FETCH.03', modelId='', selectedFlow='', busy=false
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
const names={consensus:'已共识',audited:'已审核',finalized:'已定版',reviewed:'已核查，未认定成功',active:'已启用',draft:'草稿',validated:'校验通过',published:'已发布未启用',paused:'已暂停',completed:'已完成',failed:'失败',unknown:'结果未知，请核查',running:'执行中',awaiting_inference:'待推演服务处理'}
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
  hint(c,[x.plan_id?'取样预编译 '+x.plan_id:null,x.strategy,x.risk.includes('DUPLICATE_SOURCE_TABLE')?'重复表引用，请核对粒度':''].filter(Boolean).join(' · '))
 }
 if(!data.full_sap&&m.bindings.some(x=>x.method_code==='D04.RFC'))hint(parent,'SAP 正式查询 v1.2 未启用。建模取样仍沿用原协议。')
 for(const n of m.inactive)el(parent,'p',n+' 非当前启用版本，仅供手工复核。','error')
 for(const e of m.errors)el(parent,'p',e,'error')
 return m
}
async function save(url,body,msg){
 await coordination(url,body)
 changes.postMessage(page)
 await refresh();notice(msg)
}
function planEvidence(container,trace){
 const panel=el(container,'div')
 action(panel,'查看计划版本与依据',async()=>{
  const proof=await coordination('/api/coordination/plans',{trace_id:trace})
  if(proof.trace_id!==trace||!proof.items?.length)throw Error('本次执行没有独立计划版本，请查看原始回执。')
  const content=el(panel,'div')
  for(const item of proof.items){
   const p=item.definition,s=item.source
   const section=el(content,'details')
   section.open=true
   el(section,'summary',item.family+' · 修订 '+item.revision+' · 模型 v'+item.model_version)
   hint(section,'执行计划 '+item.plan_id+' · '+p.strategy+' · '+p.stages.join(' → '))
   hint(section,'映射版本 '+p.mappings.join('、'))
   hint(section,'定义摘要 '+item.digest)
   hint(section,s?'来源时间 '+(s.source_time||'未回传')+' · 返回 '+(s.returned??'未知')+' 行':'未收到源端执行回执')
   if(s?.sql_digest)hint(section,'SQL 摘要 '+s.sql_digest)
   const raw=el(section,'details');el(raw,'summary','物理计划及校验记录')
   el(raw,'pre',JSON.stringify({definition:p,checks:proof.checks,batch:item.batch},null,2))
  }
  panel.replaceChildren(content)
 })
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
     hint(c,[e.ms+' ms',e.step+' '+label,e.node!=null?'子计划 '+(e.node+1):'',e.method,e.cursor!=null?e.cursor+'/'+e.expected:undefined,e.reason,e.selected,e.source_id,e.plan_id,e.read_rows!=null?e.read_rows+' 行':'',e.code].filter(Boolean).join(' · '))
    }
   }
   if(x.request_ids)hint(c,'正式指标结果 '+x.request_ids.join('、'))
   if(x.pin)hint(c,'模型 v'+x.pin.version+' · '+x.pin.path_id+' · 方式目录 r'+x.pin.catalog_revision)
   if(x.plans)for(const plan of x.plans)hint(c,plan.plan_id+' · '+plan.strategy)
   if(x.plan_refs?.length)planEvidence(c,x.trace_id)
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
 body.confirmLabel=x.name+' · '+x.pin.path_id+' · '+[...new Set(x.pin.bindings.map(b=>b.source))].join('、')+'。执行后将访问真实来源。'
 if(await ModelSamples.view(isTask?'task':'trial',body)===false)return
 changes.postMessage(page)
 await refresh()
 notice('本次追踪号 '+ids.trace_id+'，请核对执行记录。')
}
function guidedPlans(){
 const p=panel('策略共建任务 · 编排总览')
 if(guidedOverview.unavailable){
  hint(p,'无法读取策略共建任务状态 · '+guidedOverview.unavailable,'error')
  return
 }
 if(!guidedOverview.plans?.length){
  hint(p,'暂无已确认的策略共建任务。请从 AI 自动建模开始提出自然语言建设需求。')
  return
 }
 const labels={completed:'已完成',failed:'失败',running:'执行中',needs_recompute:'需重算',awaiting_execution:'待执行',awaiting_confirmation:'待确认'}
 for(const x of guidedOverview.plans){
  const c=card(p,x.goal+' · '+(labels[x.status]||x.status),x.source+' · '+x.domain+' · v'+x.rev)
  const count=Object.entries(x.counts||{}).filter(([,n])=>n).map(([k,n])=>k+' '+n).join(' · ')
  hint(c,'任务 '+x.task+' · '+count)
  if(x.current)hint(c,'当前节点 '+x.current.stage+' · '+x.current.name+' · '+(x.current.state||'待处理'))
  if(x.last_event)hint(c,'最近回执 '+x.last_event.state+' · '+(x.last_event.note||'')+' · '+x.last_event.stamp)
  const bar=row(c)
  action(bar,'打开策略共建任务',()=>{location.href='/自动建模.html?task='+encodeURIComponent(x.task)+'&rev='+x.rev},'primary')
 }
}
function strategyVersions(){
 const p=panel('策略共建与启用 · 编排出口')
 const rows=data.strategies||[]
 if(!rows.length){
  hint(p,'暂无策略版本。资产建设完成后，可进入策略共建页依据正式指标结果形成策略。')
  return
 }
 const latest=rows.filter((x,i,list)=>list.findIndex(y=>y.id===x.id)===i)
 for(const x of latest){
  const c=card(p,x.name+' · v'+x.version+' · '+(names[x.status]||x.status),x.decision||'暂无推演摘要')
  if(x.trace_id)hint(c,'策略依据追踪号 '+x.trace_id)
  const bar=row(c)
  action(bar,'进入策略共建页',()=>{location.href='/policy.html'},'primary')
 }
}
async function engineTaskCenter(){
 const p=panel('五引擎统一任务中心')
 let rows=[]
 try{rows=(await coordination('/api/coordination/tasks')).items||[]}catch(e){hint(p,'任务中心暂不可用 · '+e.message,'error');return}
 if(!rows.length){hint(p,'暂无统一引擎任务记录。数据、指标、图谱、分析与推演、策略任务均从契约入口登记。');return}
 for(const x of rows){
  const c=el(p,'details');el(c,'summary',[x.engine,x.purpose,x.status,'第 '+x.attempt+' 次'].join(' · '))
  hint(c,'任务 '+x.task_id+' · 请求 '+x.request_id+' · 上下文 '+x.context_version)
  if(x.reasons?.length)hint(c,'降级或失败原因 · '+x.reasons.join('；'),'error')
  if(x.result){hint(c,'结果摘要 · '+(x.result.method||'')+' · '+(x.result.recommended?'可形成建议':'仅供参考'))
   if(x.result.evidenceRefs?.length)hint(c,'证据 '+x.result.evidenceRefs.join('、'))
   const raw=el(c,'details');el(raw,'summary','查看输入、输出与追踪');el(raw,'pre',JSON.stringify({body:x.body,result:x.result,trace:x.trace},null,2))
  }
 }
}
function workflow(){
 const overview=panel('运行分层')
 hint(overview,'流程定义决定可复用步骤，流程实例记录一次运行，节点记录步骤状态，下游作业和能力调用保留各自的执行事实。')
 const stats=[
  ['流程定义',Array.isArray(defs)?defs.length:0,'来自标准流程配置'],
  ['流程实例',Array.isArray(data.runs)?data.runs.filter(x=>x.kind==='flow').length:0,'来自运行记录'],
  ['引擎任务',Array.isArray(data.engine_tasks)?data.engine_tasks.length:'未提供','来自统一任务接口'],
  ['能力调用',Array.isArray(center.calls)?center.calls.length:'未提供','来自能力中心回执']
 ]
 const grid=el(overview,'div',null,'overview-grid')
 for(const [label,value,source] of stats){const c=card(grid,label,String(value));hint(c,source)}
 hint(overview,'页面只展示接口实际返回的数据。未提供的层级不会被前端推算，也不会与流程状态合并。')
 governance.flowNodes({data,center,el,action,input,select,row,card,hint,panel,notice,save,coordination})
 engineTaskCenter()
 guidedPlans()
 strategyVersions()
 const family=defs.at(-1)
 const p=panel('系统标准流程 · '+defs.length+' 类')
 const group=el(p,'div',null,'tabs')
 for(const d of defs)action(group,d.title,()=>{current=d===family?'FETCH.03':d.title;render()},d.title===current||d===family&&current.startsWith('FETCH.')?'primary':'')
 const old=defs.slice(0,-1).find(d=>d.title===current)
 if(old){
  hint(p,old.description)
  if(old.orchestration){
   const meta=card(p,'编排边界','由编排控制状态、分支、等待、重试和恢复，业务模块负责实际建设。')
   hint(meta,'入口　'+old.orchestration.entry+' · 工作台　'+old.orchestration.workbench)
   hint(meta,'人工门禁　'+(old.orchestration.human_gates||[]).join('、'))
   hint(meta,'幂等与失败　'+(old.orchestration.idempotency||'按任务项处理')+' · '+(old.orchestration.failure||'失败项独立重试'))
   hint(meta,'外部写入　'+(old.orchestration.external_write===false?'不自动写入源系统':'按流程授权'))
   if(old.title==='策略共建标准流程'){
    const bar=row(p)
    const go=action(bar,'进入策略共建台',()=>{location.href='/自动建模.html'},'primary')
    hint(bar,'从自然语言需求开始，按本标准流程生成并启用策略。')
   }
  }
  for(const [i,s] of old.steps.entries()){
   const c=card(p,(i+1)+' · '+s)
   hint(c,'编排节点 · 待进入该节点时由流程状态驱动')
  }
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
 hint(box,{'FETCH.01':'单源 SAP 实时查询，超出 5000 行整次阻断。','FETCH.02':'按业务节点依赖顺序回查关联键，缺少匹配时阻断。','FETCH.03':'按锁定模型整体取样，手动执行会读取真实来源。','FETCH.04':'锁定文件版本，按原行序每批 500 行，最多 50000 行。','FETCH.05':'同一文件超过整读预算时，改用分批游标读取。'}[current])
 let fallback
 if(current==='FETCH.05'){
  const line=el(box,'label');fallback=el(line,'input');fallback.type='checkbox'
  el(line,'span','允许同版本文件超过 5000 行时使用分批路径，不切换来源。')
 }
 const m=modelPanel(box)
 const metricIds=current==='FETCH.03'?()=>[]:pickMetrics(box,m)
 if(m){
  const bar=row(box),name=input(bar,'派生流程名称')
  action(bar,'保存派生草稿',()=>save('/api/flows/versions',{action:'derive',preset:current,fallback:!!fallback?.checked,metric_ids:metricIds(),name:name.value,pin:pin(m)},'已保存草稿'),'primary')
 }
 const list=panel('派生版本')
 if(!data.flows.length)hint(list,'尚未派生流程')
 for(const x of data.flows){
  const c=card(list,x.name+' v'+x.version+' · '+names[x.status],x.preset+' v'+x.template_version+' · '+x.model+' v'+x.pin.version+' · '+x.pin.path_id)
  if(x.metric_ids?.length)hint(c,'锁定指标 '+x.metric_ids.map(id=>data.models.find(m=>m.model_id===x.pin.model_id)?.metrics.find(z=>z.id===id)?.name||id).join('、'))
  if(x.fallback)hint(c,'已确认同版本文件分批备用路径')
  const bar=row(c)
  const [cmd,title]={draft:['validate','校验'],validated:['publish','发布'],published:['enable','启用此版本'],active:['disable','停用']}[x.status]
  action(bar,title,()=>save('/api/flows/versions',{action:cmd,id:x.id,version:x.version},title+'完成'))
  if(x.status==='active')action(bar,x.preset==='FETCH.03'?'手动取样并查看依据':'执行正式查询并查看依据',()=>execute(x,false),'primary')
  if(m&&data.flows.find(f=>f.id===x.id)===x){
   const n=input(bar,'修订名称');n.value=x.name
   action(bar,'按上方选择另存新版本',()=>save('/api/flows/versions',{action:'revise',id:x.id,version:x.version,preset:current,fallback:!!fallback?.checked,metric_ids:metricIds(),pin:pin(m),name:n.value},'已生成新版本，原引用保持不变'))
  }
 }
 runs()
}
let automation,autoState
function tools(){return {data,center,root,el,action,notice,panel,card,row,hint,input,select,refresh}}
function tasks(){
 if(autoState?.config)automation.render(tools(),autoState,legacyTasks)
 else {notice('自动调度服务不可用，请核对依赖后重启开发服务。'+(autoState?.error||''),true);legacyTasks()}
}
function legacyTasks(){
 governance.taskNodes({data,center,el,action,input,select,row,card,hint,panel,notice,save,coordination})
 if(!autoState?.config){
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
   if(+interval.value&&!confirm.checked)throw Error('请先确认定时读取。')
   const f=flows.find(x=>key(x)===s.value)
   return save('/api/automation/tasks',{action:'create',schedule_confirmed:confirm.checked,interval:+interval.value,flow_id:f.id,version:f.version,name:n.value},'已绑定目标版本')
  },'primary')
 }
 }
 const list=panel('既有流程任务')
 if(!data.tasks.length)hint(list,'暂无任务。手工查看实例不会自动创建任务。')
 for(const x of data.tasks){
  const c=card(list,x.name+' · '+names[x.status],x.flow_name+' v'+x.flow_version+' · '+(x.interval?'每 '+x.interval+' 分钟':'仅手动')+' · '+x.pin.path_id)
  const bar=row(c),on=x.status==='active'
  const last=data.runs.find(z=>z.task_id===x.id&&z.stamp>=x.start&&['failed','unknown','running'].includes(z.status))
  if(last)hint(c,'有待核对的执行记录 · '+last.trace_id+' · '+names[last.status]+(last.status==='failed'?'，定时任务核查后可暂停再恢复':''))
  if(on)action(bar,'执行任务',()=>execute(x,true),'primary')
  action(bar,on?'暂停':'恢复',()=>save('/api/automation/tasks',{action:on?'disable':'enable',id:x.id,version:x.version},'状态已更新'))
 }
 runs()
}
let governance
function capabilities(){
 governance.renderCenter({data,center,el,action,input,select,row,card,hint,panel,notice,modelPanel,runs,save,coordination,root,reload:async msg=>{
  changes.postMessage(page);await refresh();notice(msg)
 }})
}
function pickMetrics(parent,m){
 const boxes=[]
 for(const x of m?.metrics||[]){
  const label=el(parent,'label'),box=el(label,'input')
  box.type='checkbox';box.disabled=x.state!=='通过'
  el(label,'span',x.name+' v'+x.v+' · '+x.state)
  boxes.push([box,x.id])
 }
 return ()=>boxes.filter(([b])=>b.checked).map(([,id])=>id)
}
function evidencePicker(parent,want){
 const choices=(center.calls||[]).filter(c=>{
  const t=c.attempts.at(-1)
  return c.status==='completed'&&c.snapshot?.output_digest&&(!want||(t.capability_id===want.capability_id&&t.capability_version===want.capability_version&&t.instance_id===want.instance_id))
 })
 const options=choices.map(c=>{
  const t=c.attempts.at(-1)
  return [c.operation_id,t.capability_id+' v'+t.capability_version+' · '+t.instance_id+' · '+c.trace_id]
 })
 return select(parent,[['',want?'请选择新版成功回执':'补充依据 · 可选能力调用回执'],...options],'',()=>{},'能力回执')
}
function policy(){
 const p=panel('正式指标结果')
 const m=modelPanel(p)
 if(m?.metrics.length){
  const selection=pickMetrics(p,m)
  action(p,'按同一查询计算所选指标',async()=>{
   const ids=selection()
   if(!ids.length)throw Error('请先选择已通过绑定的指标。')
   if(await ModelSamples.view('metric',{metric_ids:ids,pin:pin(m),operation_id:crypto.randomUUID(),trace_id:crypto.randomUUID()})===false)return
   changes.postMessage(page);await refresh()
  })
 }else hint(p,'当前模型没有绑定指标。建模样本不能作为正式指标结果。')
 const box=panel('发起策略推演'),name=input(box,'推演主题')
 hint(box,'按已完成的正式结果和下方人工条件进行规则推演。只生成草稿，后续各步单独确认。')
 const latest=data.strategies.filter((s,i,list)=>list.findIndex(r=>r.id===s.id)===i)
 const parent=select(box,[['','新建策略'],...latest.map(s=>[s.id,'修订 '+s.name+' v'+s.version])],'',()=>{},'新建或修订')
 const menu=el(box,'details'),label=el(menu,'summary','选择指标结果')
 const chosen=new Map()
 if(!data.metrics.length)hint(menu,'暂无已完成的正式指标结果。')
 const conditions=el(box,'div')
 for(const x of data.metrics){
  const line=el(menu,'label'),check=el(line,'input')
  check.type='checkbox'
  el(line,'span',x.name+' v'+x.version+(x.dimension?' · '+x.dimension+'='+x.group:'')+' · '+x.value+' '+x.unit+' · '+(x.checked_at||'未返回时间')+' · '+x.trace_id)
  check.onchange=()=>{
   if(check.checked){
    const c=card(conditions,x.name+' · '+x.value+' '+x.unit,'范围 '+x.scope+' · 结果号 '+x.id)
    const bar=row(c)
    const op=select(bar,['>=','>','=','<','<='].map(k=>[k,k]),'>=',()=>{},'条件')
    const val=input(bar,'阈值');val.type='number';val.step='any'
    chosen.set(x,{c,op,val})
   }else{chosen.get(x).c.remove();chosen.delete(x)}
   label.textContent='已选 '+chosen.size+' 项'
  }
 }
 const bar=row(box)
 const combine=select(bar,[['all','全部满足'],['any','任一满足']],'all',()=>{},'组合规则')
 const yes=input(bar,'满足条件时的策略'),no=input(bar,'未满足时的策略')
 const proof=evidencePicker(box)
 action(box,'发起规则推演',()=>{
  if(!chosen.size)throw Error('先等任务执行完成，并选择指标再推演')
  if(!name.value.trim()||!yes.value.trim()||!no.value.trim())throw Error('请填写主题和两种情况下的策略。')
  const metric_results=[...chosen].map(([x,{op,val}])=>{
   if(!val.value)throw Error('请为每个指标填写阈值。')
   return {request_id:x.id,caliber_version:x.version,operator:op.value,threshold:val.value}
  })
  return save('/api/strategy/runs',{capability_call:proof.value,previous:parent.value,previous_version:latest.find(x=>x.id===parent.value)?.version,name:name.value,metric_results,combine:combine.value,yes:yes.value,no:no.value},'已完成规则推演，等待人工共识。')
 },'primary')
 const list=panel('策略版本与依据')
 const options={draft:[['agree','确认共识']],consensus:[['audit','审核通过'],['reject','退回草稿']],audited:[['finalize','人工定版']],finalized:[['publish','发布']],published:[['enable','启用']],active:[['disable','停用']]}
 for(const x of data.strategies){
  const c=card(list,x.name+' · v'+x.version+' · '+names[x.status],x.decision||'历史申请，尚无推演结果')
  if(!x.rules)continue
  hint(c,(x.combine==='all'?'全部满足':'任一满足')+' → '+x.yes+'，否则 → '+x.no)
  for(const z of x.rules)hint(c,z.name+' v'+z.version+' · '+z.value+' '+z.operator+' '+z.threshold+' '+z.unit+' · '+(z.hit?'命中':'未命中')+' · '+z.request_id+' · 追踪号 '+z.trace_id)
  for(const z of x.rules){
   for(const g of z.knowledge_guards||[]){
    const link=el(c,'a','知识约束 · '+g.id+' v'+g.version+' · '+g.rule_ids.length+' 条规则')
    link.href='/知识库.html?history='+encodeURIComponent('models/'+g.id+'/versions/'+g.version)
    link.target='_blank';link.rel='noopener'
   }
  }
  for(const id of new Set(x.rules.map(z=>z.trace_id)))if(data.runs.some(r=>r.trace_id===id&&r.plan_refs?.length))planEvidence(c,id)
  for(const h of x.history)hint(c,new Date(h.time*1000).toLocaleString()+' · '+Object.values(options).flat().find(a=>a[0]===h.action)?.[1]+' · '+h.note)
  const controls=row(c),note=input(controls,'填写本次确认依据')
  if(x.evidence_trace)hint(c,'能力补充依据 · '+x.evidence_trace)
  const replacement=x.evidence_pending?evidencePicker(c,x.capability_refs[0]):null
  for(const [cmd,label] of options[x.status]||[])action(controls,label,()=>save('/api/strategy/runs',{id:x.id,version:x.version,action:cmd,note:note.value,capability_call:replacement?.value},'已记录 '+label))
 }
 runs()
}
function render(){
 root.replaceChildren()
 for(const msg of data.errors)el(root,'p',msg,'error')
 ;({flow:workflow,auto:tasks,ucc:capabilities,policy})[page]()
 if(page==='flow'&&autoState?.config)automation.nodes(tools(),autoState)
}
async function refresh(){
 if(['ucc','flow','auto','policy'].includes(page))governance=await import('./assets/capability-center.js')
 ;[data,defs,guidedOverview,center]=await Promise.all([coordination('/api/coordination'),workspace.definitions(),coordination('/api/brain/guided',{action:'overview'}).catch(e=>({plans:[],unavailable:e.message})),governance?coordination('/api/capability-center').catch(e=>({unavailable:e.message})):null])
 if(governance&&!center.unavailable&&(!center.catalog_contract||!Array.isArray(center.bindings)||!Array.isArray(data.cap_flows)||!Array.isArray(data.cap_tasks)||!Array.isArray(center.discoveries))){
  center={unavailable:'当前开发服务仍为旧版本。请关闭原服务，重新运行「启动开发.cmd」后刷新页面。'}
 }
 if(['flow','auto'].includes(page)){
  automation=await import('./assets/automation.js')
  autoState=await automation.read().catch(e=>({error:e.message}))
 }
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
