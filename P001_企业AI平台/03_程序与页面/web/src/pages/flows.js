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
const names={superseded:'已被修订',consensus:'已共识',audited:'已审核',finalized:'已定版',reviewed:'已核查，未认定成功',active:'已启用',draft:'草稿',validated:'校验通过',published:'已发布未启用',paused:'已暂停',completed:'已完成',failed:'失败',unknown:'结果未知，请核查',running:'执行中',awaiting_inference:'待推演服务处理'}
const key=x=>x.id+'@'+x.version
function pin(m){
 const {model_id,version,path_id,catalog_revision,bindings}=m
 return {model_id,version,path_id,catalog_revision,bindings}
}
const params=new URLSearchParams(location.search)
const task=params.get('task'),rev=params.get('rev')
const urlFor=(path,fields={})=>path+'?'+new URLSearchParams({...task&&rev?{task,rev}:{},...fields})
const stateText=k=>names[k]||({done:'已完成',wait:'等待中',ready:'可处理',stale:'待更新',degraded:'受限',timed_out:'超时',cancelled:'已取消',accepted:'已受理',partial:'部分完成',formal:'正式查询',sample:'取样'}[k]||'状态待核实')
function evidence(p,title,x){
 const d=el(p,'details');el(d,'summary',title)
 const show=()=>el(d,'pre',JSON.stringify(x,null,2))
 if(page==='policy')d.addEventListener('toggle',()=>{if(d.open&&!d.querySelector('pre'))show()})
 else show()
 return d
}
function context(){
 document.getElementById('work-context')?.remove()
 if(!task&&!['policy','flow','auto'].includes(page))return
 const host=document.createElement('section');host.id='work-context'
 root.before(host)
 const plan=guidedOverview.plans?.find(x=>x.task===task&&String(x.rev)===rev)
 if(task){
  el(host,'strong',plan?[plan.goal,plan.domain,plan.source,'建设清单 v'+rev].filter(Boolean).join(' · '):'当前未取得指定建设清单，请核实业务范围。')
  hint(host,'仅供对照。人工决定、禁止写入等要求不会自动成为执行限制，请在启用前核对。')
 }
 if(page==='auto')hint(host,params.has('flow')?'点“新建任务”核对所选流程版本与时间。草稿需单独启用，执行结果见运行管理。':'流程启用后可配置定时任务。保存草稿不会触发执行，启用后请到运行管理核对结果。')
 const bar=row(host)
 for(const [key,label,path] of [['policy','立即查询与规则推演','/policy.html'],['flow','查看可用流程','/flow.html'],['auto','配置定时任务','/auto.html'],['guided','补建资产','/自动建模.html']]){
  if(key!==page)el(bar,'a',label).href=urlFor(path)
 }
}
function modelPanel(parent){
 if(!data.models.length){hint(parent,'暂无已发布业务模型，请先在企业大脑完成建模。');return}
 const choose=page==='policy'&&data.models.length>1
 const m=data.models.find(x=>x.model_id===modelId)||(choose?null:data.models[0])
 modelId=m?.model_id||''
 select(parent,[...choose?[['','选择已发布业务模型']]:[],...data.models.map(x=>[x.model_id,x.name+' · v'+x.version])],modelId,v=>{
  modelId=v;resultTrace=null;freshSnapshot=stockGroup=openPolicy='';render()
 },'业务模型')
 if(!m){hint(parent,'有多个已发布模型，请选择与本次范围相符的版本。');return}
 if(page==='policy'&&!choose)hint(parent,'已带入目录中唯一的已发布模型。请核对来源和范围后再查询。')
 const details=el(parent,'details');el(details,'summary','来源与取数路径 · '+((page==='policy'?[...new Set(m.bindings.map(x=>x.source||'未提供'))]:m.bindings.map(x=>x.source||'未提供')).join('、')||'未提供'))
 hint(details,'路径 '+m.path_id+' · 方式目录 r'+m.catalog_revision)
 for(const x of m.bindings){
  const c=card(details,x.object,(x.parent==null?'起点':'依赖节点 '+(x.parent+1))+' → '+x.method_code+' → '+x.capability_ref+' → '+x.source)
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
 filter.value=page==='flow'?params.get('op')||params.get('trace_id')||'':''
 const box=el(p,'div')
 filter.oninput=()=>{
  box.replaceChildren()
  const exact=page==='flow'&&filter.value&&(filter.value===params.get('op')||filter.value===params.get('trace_id'))
  const found=data.runs.filter(x=>exact?(!params.get('op')||x.operation_id===params.get('op'))&&(!params.get('trace_id')||x.trace_id===params.get('trace_id')):JSON.stringify(x).includes(filter.value.trim()))
  if(!found.length)hint(box,'当前返回范围内暂无对应运行记录。')
  for(const x of found){
   const c=el(box,'details')
   if(exact){c.open=true;requestAnimationFrame(()=>c.scrollIntoView())}
   el(c,'summary',new Date(x.stamp*1000).toLocaleString()+' · '+(x.flow_name||({flow:'流程',task:'任务',inventoryGoal:'库存核查范围匹配',strategy:'推演申请',metric:'正式计算',formal:'正式查询',sample:'临时取样',action_node:'自动化动作节点',verify:'绑定试算',review:'人工核查'}[x.kind]||x.kind))+' · '+(x.action||'')+' '+(names[x.status]||x.status))
  if(x.status==='unknown')hint(c,'等待核实原操作。先查来源端或调用回执，避免重复执行。')
  if(x.status==='running')hint(c,'等待当前步骤返回，稍后刷新查看进度。')
  if(x.kind==='action_node'&&x.job_id){
   el(c,'a','查看对应自动化期次').href=urlFor('/auto.html',{job:x.job_id})
  }
  evidence(c,'操作与追踪标识',{追踪号:x.trace_id,操作号:x.operation_id})
   if(x.trace_id&&data.metrics.some(r=>r.trace_id===x.trace_id))el(c,'a','查看本次正式结果并推演').href=urlFor('/policy.html',{result:x.trace_id})
   if(x.status==='unknown'&&x.kind!=='action_node'){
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
 const p=panel('资产建设清单 · 仅表示建设进度，未派发业务任务')
 if(guidedOverview.unavailable){
  hint(p,'无法读取建设清单状态 · '+guidedOverview.unavailable,'error')
  return
 }
 if(!guidedOverview.plans?.length){
  hint(p,'暂无已确认的建设清单。请从 AI 自动建模开始提出自然语言建设需求。')
  return
 }
 const labels={completed:'已完成',failed:'失败',running:'执行中',needs_recompute:'需重算',awaiting_execution:'待执行',awaiting_confirmation:'待确认'}
 for(const x of guidedOverview.plans){
  const c=card(p,x.goal+' · '+(labels[x.status]||x.status),x.source+' · '+x.domain+' · v'+x.rev)
  const count=Object.entries(x.counts||{}).filter(([,n])=>n).map(([k,n])=>stateText(k)+' '+n).join(' · ')
  hint(c,count)
  evidence(c,'查看建设状态依据',{标识:x.task,状态:x.status,统计:x.counts,当前节点:x.current,最近记录:x.last_event})
  if(x.current)hint(c,'当前节点 '+x.current.stage+' · '+x.current.name+' · '+stateText(x.current.state))
  if(x.last_event)hint(c,'最近建设记录 '+stateText(x.last_event.state)+' · '+(x.last_event.note||'')+' · '+x.last_event.stamp)
  const bar=row(c)
  action(bar,'打开建设清单',()=>{location.href='/自动建模.html?task='+encodeURIComponent(x.task)+'&rev='+x.rev},'primary')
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
  if(x.trace_id)evidence(c,'查看策略依据标识',{追踪号:x.trace_id})
  const bar=row(c)
  action(bar,'进入策略共建页',()=>{location.href=urlFor('/policy.html',{strategy:x.id,version:x.version})},'primary')
 }
}
async function engineTaskCenter(counter){
 const p=panel('专业任务 · 最近记录')
 let rows=[]
 try{rows=(await coordination('/api/coordination/tasks')).items;if(!Array.isArray(rows))throw Error('记录未提供');counter.textContent=String(rows.length)}catch(e){counter.textContent='未提供';hint(p,'任务中心暂不可用 · '+e.message,'error');return}
 if(!rows.length){hint(p,'暂无专业任务记录。直接查询和流程运行请查看各自回执。');return}
 for(const x of rows){
  const c=el(p,'details');el(c,'summary',[({data:'数据查询',metric:'指标计算',graph:'关系查询',analysis:'分析推演',strategy:'策略'}[x.engine]||'专业任务'),stateText(x.status),'第 '+x.attempt+' 次'].join(' · '))
  hint(c,'工作内容 · '+(x.purpose||'未提供'))
  evidence(c,'任务与上下文标识',{任务:x.task_id,请求:x.request_id,上下文:x.context_version,追踪:x.trace})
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
  ['普通流程运行',data.runs.filter(x=>x.flow_id&&['formal','sample'].includes(x.kind)).length,'已返回的正式查询及取样'],
  ['专业任务','读取中','与下方明细一致，最多100条'],
  ['能力调用',Array.isArray(center.calls)?center.calls.length:'未提供','来自能力中心回执']
 ]
 let counter
 const grid=el(overview,'div',null,'overview-grid')
 for(const [label,value,source] of stats){const c=card(grid,label,String(value));if(label==='专业任务')counter=c.querySelector('p');hint(c,source)}
 hint(overview,'页面只展示接口实际返回的数据。未提供的层级不会被前端推算，也不会与流程状态合并。')
 governance.flowNodes({urlFor,data,center,el,action,input,select,row,card,hint,panel,notice,save,coordination})
 engineTaskCenter(counter)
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
   const meta=card(p,'编排边界','下方是流程说明。是否已执行、等待或恢复，请以具体运行记录为准。')
   hint(meta,'入口　'+old.orchestration.entry+' · 工作台　'+old.orchestration.workbench)
   hint(meta,'人工门禁　'+(old.orchestration.human_gates||[]).join('、'))
   hint(meta,'幂等与失败　'+(old.orchestration.idempotency||'按任务项处理')+' · '+(old.orchestration.failure||'失败项独立重试'))
   hint(meta,'外部写入　'+(old.orchestration.external_write===false?'不自动写入源系统':'按流程授权'))
   if(old.title==='策略共建标准流程'){
    const bar=row(p)
    const go=action(bar,'进入资产建设清单',()=>{location.href='/自动建模.html'},'primary')
    hint(bar,'先补建所缺资产。正式计算、规则推演和启用需在策略共建中另行完成。')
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
 const list=panel('流程版本 · 发布后仍需启用，定时运行请另建任务')
 if(!data.flows.length)hint(list,'尚未派生流程')
 for(const x of data.flows){
  const c=card(list,x.name+' v'+x.version+' · '+names[x.status],(x.preset==='FETCH.03'?'临时取样':'正式查询')+' · '+x.model+' v'+x.pin.version)
  evidence(c,'查看流程来源与版本',{模板:x.preset,版本:x.template_version,路径:x.pin.path_id})
  if(x.metric_ids?.length)hint(c,'锁定指标 '+x.metric_ids.map(id=>data.models.find(m=>m.model_id===x.pin.model_id)?.metrics.find(z=>z.id===id)?.name||id).join('、'))
  if(x.fallback)hint(c,'已确认同版本文件分批备用路径')
  const bar=row(c)
  const [cmd,title]={draft:['validate','校验'],validated:['publish','发布'],published:['enable','启用此版本'],active:['disable','停用']}[x.status]
  action(bar,title,()=>save('/api/flows/versions',{action:cmd,id:x.id,version:x.version},title+'完成'))
  if(x.status==='active')el(bar,'a','按此版本配置定时任务').href=urlFor('/auto.html',{kind:'flow',flow:x.id,version:x.version})
  if(x.status==='active')action(bar,x.preset==='FETCH.03'?'手动取样并查看依据':'执行正式查询并查看依据',()=>execute(x,false),'primary')
  if(m&&data.flows.find(f=>f.id===x.id)===x){
   const n=input(bar,'修订名称');n.value=x.name
   action(bar,'按上方选择另存新版本',()=>save('/api/flows/versions',{action:'revise',id:x.id,version:x.version,preset:current,fallback:!!fallback?.checked,metric_ids:metricIds(),pin:pin(m),name:n.value},'已生成新版本，原引用保持不变'))
  }
 }
 runs()
}
let automation,autoState
function tools(){return {urlFor,data,center,root,el,action,notice,panel,card,row,hint,input,select,refresh}}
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
 governance.renderCenter({urlFor,data,center,el,action,input,select,row,card,hint,panel,notice,modelPanel,runs,save,coordination,root,reload:async msg=>{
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
let resultTrace=params.get('result'),freshSnapshot=''
function resultScope(x){
 const run=x.trace_id&&data.runs.find(r=>r.trace_id===x.trace_id&&r.request_ids?.includes(x.id))
 const model=data.models.find(m=>m.model_id===x.pin?.model_id&&m.version===x.pin.version)
 const windows=run?.calculations?.filter(c=>c.metric===x.name).flatMap(c=>Object.values(c.windows||{}))||[]
 const times=windows.filter(w=>w?.end).map(w=>w.mode==='balance'?'截至 '+w.end:[w.start,w.end].filter(Boolean).join(' 至 '))
 return {run,label:[(model?.name||'历史模型')+' v'+(x.pin?.version??'未提供'),x.dimension?x.dimension+' = '+x.group:'分组未提供',times.length?[...new Set(times)].join('、'):'时间窗口未提供'].join(' · ')}
}
// Keep each review inside one formal receipt. Never join results by display name.
function showFinding(parent,item){
 const stock=item.stock||{}
 el(parent,'strong','正式数据事实')
 hint(parent,'账面数量 '+(stock.on_hand_qty??'未提供')+' '+(item.stockUnit||'单位未提供')+' · 最近消耗日期 '+(stock.last_issue_date||'未提供')+' · 最近收货日期 '+(stock.last_receipt_date||'未提供'))
 for(const text of item.facts||[])hint(parent,text)
 el(parent,'strong','值得核查的事项')
 if(!item.suspected?.length)hint(parent,'本次未返回疑点，不能据此排除风险。')
 for(const [field,label] of [['suspected','系统识别的疑点'],['counter','反证与保留条件'],['insufficient','数据不足']]){
  for(const text of item[field]||[])hint(parent,label+' · '+text)
 }
 el(parent,'strong','下一步核实')
 hint(parent,item.nextStep||'未提供核查建议。')
 hint(parent,'建议分工（非派单） · 计划人员核实需求和保留量，仓储与质量人员核对可用批次，采购人员核对收货。依据不足时不能确定削减量。')
}
function inventoryReview(p,m){
 const runs=data.runs.filter(r=>r.kind==='metric'&&r.status==='completed'&&r.pin?.model_id===m.model_id&&r.pin.version===m.version)
 const groups=[]
 for(const run of runs){
  const results=data.metrics.filter(x=>x.trace_id===run.trace_id&&x.status==='completed'&&run.request_ids?.includes(x.id))
  for(const amount of results){
   if(amount.dimension!=='plant_id'||!amount.group||(!run.inventory_review&&!amount.name.includes('库存金额')))continue
   const calc=run.calculations?.find(a=>a.metric_id?a.metric_id===amount.metric_id:a.metric===amount.name)
   const w=calc?.windows?.[amount.group_node]
   if(w?.mode!=='balance'||!w.end)continue
   const rows=calc.groups.find(g=>g.group===amount.group&&g.node===amount.group_node)?.rows||[]
   groups.push({amount,run,results,rows,cutoff:w.end})
  }
 }
 if(!groups.length)return false
 const box=el(p,'div',null,'stock-review')
 const matching=groups.filter(g=>g.run.trace_id===resultTrace)
 const selected=matching.find(g=>g.amount.id===stockGroup)||(matching.length===1?matching[0]:null)
 if(resultTrace&&!matching.length){
  hint(box,'指定记录没有可核实的分厂库存金额，未代入其他查询。')
  action(box,'浏览历史分厂结果',()=>{resultTrace=null;render()})
  return false
 }
 const bar=row(box)
 select(bar,[['','选择历史正式批次与工厂'],...groups.map(g=>[g.amount.id,g.amount.group+' · '+g.cutoff+' · '+(g.amount.checked_at||'时间未提供')+' · '+g.results.length+' 项结果 · '+g.run.trace_id])],
  selected?.amount.id||'',id=>{
   const next=groups.find(g=>g.amount.id===id)
   resultTrace=next?.run.trace_id||null
   stockGroup=id
   freshSnapshot=openPolicy=''
   render()
  },'切换工厂及正式计算记录')
 if(!selected){
  hint(box,matching.length?'本批含多个工厂，请指定工厂。':'未选择批次。请发起本次查询，或选择指定历史记录。')
  return false
 }
 const {amount,run,results,rows,cutoff}=selected
 const review=run.inventory_review?.request_id===amount.id&&run.inventory_review.trace_id===run.trace_id?run.inventory_review:null
 if(amount.work){
  hint(box,'核查目标 · '+amount.work.goal+' · 仅人工决策、清单交付，不派发、不写入 ERP。')
  if(!data.runs.some(r=>r.trace_id===amount.work.contextVersion&&r.status==='completed'))hint(box,'目标已修订。原结果仅供追溯，请重新核对范围。')
 }
 el(box,'strong','工厂 '+amount.group+'　截至 '+cutoff+'　'+amount.name+' '+amount.value+' '+amount.unit)
 hint(box,(run.trace_id===freshSnapshot?'本次查询':'历史正式结果')+' · '+(amount.checked_at||'计算时间未提供')+' · 模型 v'+amount.pin.version+' · 指标 v'+amount.version)
 hint(box,'来源 · '+([...new Set((run.sources||[]).map(s=>[s.file||s.name||s.kind,s.sheet,s.version].filter(Boolean).join(' / ')))].filter(Boolean).join('、')||'未提供'))
 evidence(box,'核对本批追踪号及来源版本',{追踪号:run.trace_id,正式结果:amount.id,来源:run.sources})
 hint(box,review?.unavailable||review?.coverage||'该批次没有物料核查回执，仅展示同次正式指标。')
 const rules=data.strategies.filter(x=>x.snapshot&&x.rules?.some(z=>z.request_id===amount.id&&z.trace_id===run.trace_id))
 const rule=rules.find(x=>x.status==='active')
 const layout=el(box,'div',null,'stock-split'),nav=el(layout,'div'),detail=el(layout,'div')
 const materialIds=[...new Set(rows.map(r=>r.identity?.material_id).filter(Boolean))].sort()
 el(nav,'strong','核查范围 · 按物料编号排列')
 const open=(id,button)=>{
  if(button.getAttribute('aria-pressed')==='true')return
  if(id){
   for(const item of root.querySelectorAll('details[id^="policy-"][open]'))item.open=false
   openPolicy=''
  }
  for(const b of nav.querySelectorAll('button'))b.setAttribute('aria-pressed',String(button===b))
  detail.replaceChildren()
  const local=id?rows.filter(r=>r.identity.material_id===id):rows
  const values=[]
  if(id)for(const x of results){
   if(!x.dimension?.split(' + ').includes('material_id')||!x.group?.startsWith('['))continue
   let keys
   try{keys=Object.fromEntries(JSON.parse(x.group))}catch{continue}
   if(keys.material_id!==id||('plant_id' in keys&&keys.plant_id!==amount.group))continue
   const formula=run.calculations.filter(a=>a.metric_id?a.metric_id===x.metric_id:a.metric===x.name)
   if(formula.length!==1)continue
   const dates=Object.values(formula[0].windows||{}).filter(w=>w?.end).map(w=>w.start&&w.start!==w.end?w.start+' 至 '+w.end:w.end)
   const formatted=/^-?\d+\.\d{5,}$/.test(x.value)&&Number.isFinite(Number(x.value))&&Math.abs(Number(x.value))>=0.01?'约 '+Number(x.value).toFixed(2):x.value
   const label=keys.lifecycle_status||[formatted,x.unit].join(' ')
   values.push({x,label:x.name+'　'+label+(!keys.plant_id?'（物料层）':'')+(dates.length?' · '+[...new Set(dates)].join('、'):''),
    formula:{...formula[0],groups:formula[0].groups.filter(g=>g.group===x.group)}})
  }
  el(detail,'strong',id?'物料 '+id+' · '+amount.group:'整厂资金占用 · '+amount.group)
  if(!id){
   hint(detail,'整厂金额用于了解资金占用。选择物料查看事实和反证，无需设置限额。')
   hint(detail,'核查提示来自系统规则，未提供 AI 推断或逐料处置方案。')
  for(const item of review?.items||[])if(item.suspected?.length)hint(detail,'优先核对 '+item.material+' · '+item.suspected.join(' ')+' '+item.nextStep)
   if(rule){
    const z=rule.rules[0]
    hint(detail,'已确认 · '+(rule.hit?'超过':'未超过')+'已启用规则的限额 '+z.threshold+' '+z.unit+'。仅确认整厂比较结果。')
   }else hint(detail,'待核查 · 此次结果没有关联的已启用限额判断。')
   hint(detail,'数据不足 · 未提供未来需求及最低保有量，无法判断可削减数量。')
  }else{
   for(const v of values)hint(detail,v.label)
   const finding=review?.items?.find(v=>v.material===id&&v.plant===amount.group)
   if(finding)showFinding(detail,finding)
   else hint(detail,'未取得同批物料判定。不能将整厂金额分摊给该物料。')
  }
  evidence(detail,'正式依据 · 来源行、公式与版本',{工厂金额:amount,操作号:run.operation_id,追踪号:run.trace_id,来源:run.sources,快照行:local,分组公式:run.calculations.find(a=>a.metric_id?a.metric_id===amount.metric_id:a.metric===amount.name)?.formula,相关指标:values,未匹配:run.missing,核查:review?.items?.filter(v=>!id||v.material===id)})
  const help=el(detail,'details')
  el(help,'summary','如何区分确认、疑似和数据不足？')
  hint(help,'已确认需要完整证据和明确判据。疑似问题仍有其他合理解释。数据不足时保留未知，不建议削减数量。')
  hint(help,'无匹配记录不等于正式结果为零。覆盖不全要补数据；日期或口径冲突要核对来源。收发日期提示仅针对已读取的明细。')
  const note=el(detail,'details')
  el(note,'summary','补充核查备注（仅当前页面）')
  hint(note,'人工意见 · 未验证，不参与计算或清单。切换范围、刷新或离开后清除。')
  const fact=input(note,id?'例如：是否有售后保留需求？':'例如：需要保障哪些业务？')
  const preview=hint(note,'')
  fact.oninput=()=>{preview.textContent=fact.value.trim()?'人工补充（未验证） · '+fact.value.trim():''}
  if(id){
   hint(detail,'暂不支持按物料单独采纳。核实需求和保留条件前，不建议停购或调拨。')
  }else if(rules.length){
   for(const x of rules)action(detail,'查看对应规则与措施 · '+x.name+' v'+x.version+' · '+names[x.status],()=>{
    const target=document.getElementById('policy-'+key(x))
    if(!target)throw Error('未找到关联记录，请刷新。')
    target.open=true;openPolicy=target.id;target.scrollIntoView({block:'start'})
   })
  }
  if(!id&&review?.items?.length&&amount.trace_id===freshSnapshot&&!rules.length)snapshotRule(detail,amount)
  else if(!id&&!rules.length)hint(detail,'历史结果可查看证据。生成新措施须先按上方范围重新查询。')
 }
 for(const id of [null,...materialIds]){
  const finding=review?.items?.find(v=>v.material===id&&v.plant===amount.group)
  const btn=action(nav,id||'整厂',()=>open(id,btn))
  if(finding)el(btn,'small',' · '+([finding.suspected?.length?'疑似问题':'',finding.insufficient?.length?'数据不足':''].filter(Boolean).join(' / ')||'已确认事实'))
 }
 open(null,nav.querySelector('button'))
 return true
}
let stockGroup='',openPolicy=''
function snapshotQuery(p,m){
 const options=m.metrics.filter(x=>x.state==='通过'&&x.snapshot)
 if(!options.length)return
 const box=el(p,'details')
 box.open=!resultTrace
 el(box,'summary','独立查询正式快照 · 无需限额或措施，不关联目标')
 const line=row(box)
 const field=select(line,[['','选择余额指标'],...options.map(x=>[x.id,x.name+' v'+x.v+' · '+x.snapshot.unit])],'',id=>{
  const s=options.find(x=>x.id===id)?.snapshot
  group.value=''
  label.textContent=s?'分组字段 '+(s.dimension==='plant_id'?'工厂':s.dimension)+' · 固定截止日 '+s.cutoff+' · '+s.unit+'。日期不符请勿使用。':''
 },'快照指标')
 const group=input(line,'工厂等分组值')
 const label=hint(box,'请选择已绑定指标并核实分组及截止日。')
 if(options.length===1){
  field.value=options[0].id
  field.onchange()
  label.textContent='模型仅绑定这一项通过验证的快照指标，已带入。'+label.textContent
 }
 action(line,'确认来源和截止日并查询',async()=>{
  const s=options.find(x=>x.id===field.value)?.snapshot
  if(!s||!group.value.trim())throw Error('请指定已绑定指标及分组。')
  resultTrace=''
  p.querySelector('.stock-review')?.remove()
  p.querySelector('[data-review]')?.remove()
  const result=await coordination('/api/strategy/metrics',{confirmed:true,pin:pin(m),metric_ids:[s.metric_id],snapshot:{...s,group:group.value.trim()}})
  if(result.run_status!=='completed')throw Error('正式查询未完成，请核对回执。')
  stockGroup=openPolicy=''
  resultTrace=freshSnapshot=result.trace_id
  await refresh()
 })
}
function snapshotRule(p,x){
 const s=x.snapshot
 const box=el(p,'details')
 el(box,'summary','可选 · 比较限额并提出统一核查措施')
 hint(box,x.name+' · '+s.group+' · '+x.value+' '+x.unit+' · 截至 '+s.cutoff+' · 模型 v'+x.pin.version+' · 指标 v'+x.version)
 hint(box,'仅在严格超过限额时命中。命中不代表每种物料都存在问题。措施由你填写，不提交 ERP。')
 box.dataset.review='snapshot'
 const bar=row(box)
 const limit=input(bar,'限额（'+s.unit+'）')
 const measure=input(bar,'超限时建议的复核措施')
 action(bar,'确认限额与单位并推演',()=>{
  if(!limit.value.trim()||!measure.value.trim())throw Error('请填写限额与候选措施。')
  return save('/api/strategy/runs',{work:x.work,name:x.name+' · '+s.group,snapshot:s,resultTrace:x.trace_id,confirmedLimit:true,
   metric_results:[{request_id:x.id,caliber_version:x.version,operator:'>',threshold:limit.value.trim()}],
   combine:'all',yes:measure.value.trim(),no:'未超过限额，不生成清单'},'已生成规则推演草稿，尚未采纳。')
 })
}
function snapshotList(c,x){
 const s=x.snapshot
 if(x.work)hint(c,'核查目标 · '+x.work.goal+' · 禁止派发和 ERP 写入。')
 hint(c,'决定范围 · '+s.group+' · '+s.cutoff+' · 人工规则推演，未使用加权模型或 AI 评分。')
 hint(c,x.hit?'整组超过限额。采纳只生成统一核查清单，不代表每项物料均需处置。':'未超过限额，不能据此排除其他问题。')
 if(x.hit){
  hint(c,'候选措施（人工设定） · '+x.yes)
  hint(c,'依据为本组正式结果超过确认限额。全组统一复核，不支持分别选取物料。建议数量及单位待补充。')
  hint(c,'采纳前核对需求、预留及供应风险，避免误减必要库存。调整仅修改清单说明，不修改业务数据。')
  const result=data.metrics.find(v=>v.id===x.rules?.[0]?.request_id&&v.trace_id===x.rules[0].trace_id)
  if(result)evidence(c,'查看本次正式结果及来源',{结果:result,回执:resultScope(result).run})
 }
 const api='/api/coordination/tasks'
 const record=x.listRecord
 if(!record){
  if(x.status==='active'&&x.hit)action(c,'核对清单依据',async()=>{
   const v=await coordination(api,{work:x.work,action:'adoption.prepare',strategyId:x.id,strategyVersion:x.version,listOnly:true,mode:'snapshotList'})
   if(v.status!=='prepared')throw Error(v.reasons.join('；'))
   await refresh()
  })
  return
 }
 const view=el(c,'div')
 const load=async()=>{
  const item=await coordination(api,{work:x.work,action:'adoption.get',adoptionId:record.id})
  if(item.adoption_id!==record.id||item.strategy_id!==x.id||item.strategy_version!==x.version||item.reviewEvidence?.proof?.request!==x.rules?.[0]?.request_id)throw Error('清单与当前正式依据不一致，请刷新核对。')
  view.replaceChildren()
  evidence(view,'查看来源行、版本和正式计算依据',item.reviewEvidence)
  const review=item.reviewEvidence.proof.inventory_review
  if(review){
   hint(view,review.applicability)
   for(const finding of review.items||[]){
    const detail=el(view,'details')
    el(detail,'summary',finding.plant+' · '+finding.material+' · 核查依据与反证')
    showFinding(detail,finding)
   }
  }
  if(item.status==='list_generated'){
   hint(view,'已生成、未派发、未执行 · 选择人（自报，身份未验证） '+item.result.actor+' · '+new Date(item.result.at*1000).toLocaleString())
   for(const line of item.result.items){
    const row=el(view,'div',null,'stock-item')
    el(row,'strong',Object.values(line.identity).join(' · '))
    el(row,'span',line.measure)
    el(row,'span',line.quantity!=null&&line.unit?line.quantity+' '+line.unit:'数量及单位待补充')
    evidence(row,'行依据',{来源:line.origin,依据:line.basis})
   }
  }else if(item.status==='prepared'&&x.status==='active'){
   hint(view,'范围为本组全部 '+item.reviewEvidence.proof.rows.length+' 条快照。仅生成复核清单。')
   hint(view,'涉及范围 · '+item.reviewEvidence.proof.rows.map(r=>Object.values(r.identity).join(' / ')).join('、'))
   hint(view,'选择人由用户自报，身份未验证。')
   const bar=row(view),actor=input(bar,'选择人（自报）'),measure=input(bar,'调整措施')
   measure.maxLength=300;measure.value=x.yes
   for(const [cmd,label] of [['commit','采纳并生成清单'],['revoke','否决']])action(bar,label,()=>save(api,{
    work:x.work,action:'adoption.'+cmd,adoptionId:record.id,actor:actor.value,...(cmd==='commit'?{confirmed:true,rank:1,measure:measure.value}:{})
   },cmd==='commit'?'清单已生成，未派发、未执行。':'已否决，未生成清单。'))
  }else hint(view,item.status==='revoked'?'已否决，未生成清单。否决人身份未验证。':'当前不能采纳，请核对策略状态。')
 }
 hint(c,({prepared:'待确认',list_generated:'已采纳 · 已生成处置清单 · 未派发、未执行',revoked:'已否决'})[record.status]||'待核实')
 action(c,record.status==='prepared'?'查看并选择措施':'查看采纳记录',load)
}
function goalEntry(p){
 const plan=guidedOverview.plans?.find(x=>x.task===task&&String(x.rev)===rev)
 const box=el(p,'details')
 const slot='inventory-goal:'+ (task||'standalone')
 const previous=data.runs.find(r=>r.kind==='inventoryGoal'&&r.trace_id===sessionStorage.getItem(slot)&&r.status==='completed')
 let previousRef=previous?.trace_id
 el(box,'summary','描述库存分析目标 · 仅核查，不派发、不写入')
 const text=input(box,'想核查什么库存问题？')
 text.maxLength=500;text.style.width='95%'
 text.value=previous?.work.goal||plan?.goal||''
 const line=row(box),plant=input(line,'本次分析工厂')
 plant.value=previous?.work.snapshot.group||''
 const preview=el(box,'div')
 const invalidate=()=>preview.replaceChildren()
 text.oninput=plant.oninput=invalidate
 const match=action(line,previous?'修订目标并重新匹配':'匹配正式库存指标',async()=>{
  invalidate()
  if(task&&!plan)throw Error('请先核对原建设清单版本。')
  const model=data.models.find(m=>m.model_id===modelId)
  const mid=p.querySelector('select[aria-label="快照指标"]')?.value
  const args={action:'inventoryGoal',goal:text.value,group:plant.value,previousGoal:previousRef,
   plan:plan?{task,rev,goal:plan.goal}:undefined,...(model&&mid?{pin:pin(model),metric_id:mid}:{})}
  text.disabled=plant.disabled=true
  let proposal
  try{proposal=await coordination('/api/strategy/metrics',args)}
  finally{text.disabled=plant.disabled=false}
  const {work,model:name,metric,pin:locked}=proposal,s=work.snapshot
  sessionStorage.setItem(slot,work.contextVersion)
  previousRef=work.contextVersion
  match.textContent='修订目标并重新匹配'
  hint(preview,name+' v'+work.version+' · '+metric+' v'+s.version+' · '+s.unit+' · 工厂 '+s.group+' · 固定截止日 '+s.cutoff)
  hint(preview,'依据为已发布、通过绑定的库存金额公式。只按上述范围核查，不自动解释其他条件。日期或范围不符请勿确认。15 分钟内确认一次。')
  action(preview,'确认上述范围并正式核查',async()=>{
   text.disabled=plant.disabled=true
   let r
   try{r=await coordination('/api/strategy/metrics',{work,confirmed:true,pin:locked,metric_ids:[s.metric_id],snapshot:s})}
   finally{text.disabled=plant.disabled=false}
   if(r.run_status!=='completed')throw Error('未取得正式结果，请核对原回执。')
   modelId=locked.model_id;stockGroup=openPolicy=''
   resultTrace=freshSnapshot=r.trace_id
   await refresh()
   root.querySelector('.stock-review')?.scrollIntoView()
  })
 })
 hint(box,'仅匹配一次库存核查。多个匹配时先在下方选择模型和指标。修订会使原目标确认失效，历史仅供回看。')
}
function policy(){
 const p=panel('分析范围与正式结果')
 goalEntry(p)
 const previous=data.metrics.find(x=>x.trace_id===resultTrace)
 if(!modelId&&previous?.pin&&data.models.some(m=>m.model_id===previous.pin.model_id&&m.version===previous.pin.version))modelId=previous.pin.model_id
 const m=modelPanel(p)
 if(m?.metrics.length){
  snapshotQuery(p,m)
  inventoryReview(p,m)
  const more=el(p,'details')
  el(more,'summary','其他正式计算 · 按已绑定的范围和期间')
  const selection=pickMetrics(more,m)
  action(more,'按同一查询计算所选指标',async()=>{
   const ids=selection()
   if(!ids.length)throw Error('请先选择已通过绑定的指标。')
   const trace_id=crypto.randomUUID()
   const goal=document.querySelector('#work-context strong')?.textContent
   if(await ModelSamples.view('metric',{confirmLabel:goal?goal+' · 按模型绑定范围读取，清单不会自动限制查询。':undefined,metric_ids:ids,pin:pin(m),operation_id:crypto.randomUUID(),trace_id})===false)return
   resultTrace=trace_id
   changes.postMessage(page);await refresh()
  })
 }else if(m)hint(p,'当前模型没有绑定指标。建模样本不能作为正式指标结果。')
 const currentResults=resultTrace?data.metrics.filter(x=>x.trace_id===resultTrace&&x.status==='completed'):[]
 if(resultTrace&&!currentResults.length)hint(p,'未取得本次已完成的正式结果，请核对执行记录。下方历史结果不能代表本次查询。')
 if(currentResults.length)hint(p,'当前返回 '+currentResults.length+' 项正式结果。请核对范围和来源，计算完成不代表已生成策略。')
 for(const x of currentResults)if(x.snapshot&&x.trace_id===freshSnapshot&&!data.runs.some(r=>r.trace_id===x.trace_id&&r.inventory_review))snapshotRule(p,x)
 const box=el(p,'details')
 el(box,'summary','其他规则推演 · 人工设定条件')
 const name=input(box,'推演主题')
 hint(box,'以下为规则判断，不是 AI 建议。仅生成策略草稿，采纳和派发需另行核实。')
 const latest=data.strategies.filter((s,i,list)=>list.findIndex(r=>r.id===s.id)===i)
 const parent=select(box,[['','新建策略'],...latest.map(s=>[s.id,'修订 '+s.name+' v'+s.version])],'',()=>{},'新建或修订')
 const menu=el(box,'details'),label=el(menu,'summary','选择指标结果')
 const chosen=new Map()
 if(!data.metrics.length)hint(menu,'暂无已完成的正式指标结果。')
 const conditions=el(box,'div')
 if(currentResults.length)menu.open=true
 for(const x of [...currentResults,...data.metrics.filter(x=>!currentResults.includes(x))]){
  const {run,label:scope}=resultScope(x)
  const line=el(menu,'label'),check=el(line,'input')
  check.type='checkbox';check.disabled=!!x.snapshot||x.status!=='completed'||!x.scope||!x.pin
  if(x.snapshot)hint(menu,'指定快照须从本页发起查询后推演，历史结果仅供核对。')
  else if(check.disabled)hint(menu,'结果未完成或缺少模型及范围依据，暂不可用于推演。')
  el(line,'span',(currentResults.includes(x)?'本次 · ':'')+x.name+' v'+x.version+' · '+x.value+' '+x.unit+' · '+scope+' · '+(x.checked_at||'未返回时间'))
  evidence(menu,run?'查看来源、范围和计算依据':'当前未取得关联回执，仅展示已返回依据',{结果:x.id,追踪号:x.trace_id,模型:x.pin,范围:x.scope,来源:run?.sources,计算:run?.calculations,缺失:run?.missing})
  if(run?.missing?.length)hint(menu,'存在未匹配数据，请展开核对后再选择。')
  check.onchange=()=>{
   if(check.checked){
    const other=[...chosen.keys()]
     if(other.some(y=>y.metric_id===x.metric_id||y.scope!==x.scope||y.pin?.model_id!==x.pin?.model_id||y.pin?.version!==x.pin?.version)){
      check.checked=false;notice('同一指标只能选一个结果，且模型版本、来源和统计范围须一致。',true);return
     }
     const c=card(conditions,x.name+' · '+x.value+' '+x.unit,scope)
    const bar=row(c)
    const op=select(bar,['>=','>','=','<','<='].map(k=>[k,k]),'>=',()=>{},'条件')
    const val=input(bar,'阈值');val.type='number';val.step='any'
    chosen.set(x,{c,op,val})
   }else{chosen.get(x).c.remove();chosen.delete(x)}
   label.textContent='已选 '+chosen.size+' 项正式结果'
  }
 }
 const bar=row(box)
 const combine=select(bar,[['all','全部满足'],['any','任一满足']],'all',()=>{},'组合规则')
 const yes=input(bar,'满足条件时的策略'),no=input(bar,'未满足时的策略')
 const proof=evidencePicker(box)
 action(box,'发起规则推演',()=>{
  if(!chosen.size)throw Error('请先选择已完成的正式指标结果。')
  if(!name.value.trim()||!yes.value.trim()||!no.value.trim())throw Error('请填写主题和两种情况下的策略。')
  const metric_results=[...chosen].map(([x,{op,val}])=>{
   if(!val.value)throw Error('请为每个指标填写阈值。')
   return {request_id:x.id,caliber_version:x.version,operator:op.value,threshold:val.value}
  })
  return save('/api/strategy/runs',{capability_call:proof.value,previous:parent.value,previous_version:latest.find(x=>x.id===parent.value)?.version,name:name.value,metric_results,combine:combine.value,yes:yes.value,no:no.value},'已完成规则推演，等待人工共识。')
 },'primary')
 const list=panel('措施与处置清单 · 规则记录')
 hint(list,'共识、审核和启用只改变策略版本。本页不派发任务。仅指定范围的快照规则支持本地清单。仅有清单不代表已执行，缺少可比数据时效果待评价。')
 const options={draft:[['agree','确认共识']],consensus:[['audit','审核通过'],['reject','退回草稿']],audited:[['finalize','人工定版']],finalized:[['publish','发布']],published:[['enable','启用']],active:[['disable','停用']]}
 for(const x of data.strategies){
  const c=el(list,'details')
  c.id='policy-'+key(x)
  const state=({prepared:'待确认',list_generated:'已采纳 · 已生成处置清单 · 未派发、未执行',revoked:'已否决'})[x.listRecord?.status]
  el(c,'summary',x.name+' · v'+x.version+' · '+names[x.status]+(state?'　'+state:'')+(x.snapshot?' · '+x.snapshot.cutoff:''))
  c.open=(params.get('strategy')===x.id&&params.get('version')===String(x.version))||c.id===openPolicy
  c.ontoggle=()=>{if(c.open)openPolicy=c.id;else if(openPolicy===c.id)openPolicy=''}
  if(!x.snapshot)hint(c,x.decision||'历史申请，尚无推演结果')
  if(params.get('strategy')===x.id&&params.get('version')===String(x.version))requestAnimationFrame(()=>c.scrollIntoView())
  if(x.history?.at(-1)?.action==='reject')hint(c,'已退回草稿 · '+(x.history.at(-1).note||'原因未提供'))
  if(x.snapshot)snapshotList(c,x)
  if(!x.rules)continue
  if(!x.snapshot)hint(c,(x.combine==='all'?'全部满足':'任一满足')+' → '+x.yes+'，否则 → '+x.no)
  for(const z of x.rules)hint(c,z.name+' v'+z.version+' · '+z.value+' '+z.operator+' '+z.threshold+' '+z.unit+' · '+(z.hit?'命中':'未命中'))
  evidence(c,'查看推演依据及追踪号',x.rules)
  for(const z of x.rules){
   for(const g of z.knowledge_guards||[]){
    const link=el(c,'a','知识约束 · '+g.id+' v'+g.version+' · '+g.rule_ids.length+' 条规则')
    link.href='/知识库.html?history='+encodeURIComponent('models/'+g.id+'/versions/'+g.version)
    link.target='_blank';link.rel='noopener'
   }
  }
  for(const id of new Set(x.rules.map(z=>z.trace_id)))if(data.runs.some(r=>r.trace_id===id&&r.plan_refs?.length))planEvidence(c,id)
  const log=el(c,'details')
  el(log,'summary','版本审核记录（'+x.history.length+'）')
  for(const h of x.history)hint(log,new Date(h.time*1000).toLocaleString()+' · '+Object.values(options).flat().find(a=>a[0]===h.action)?.[1]+' · '+h.note)
  const controls=row(c),note=input(controls,'填写本次确认依据')
  note.hidden=!options[x.status]
  if(x.evidence_trace)hint(c,'能力补充依据 · '+x.evidence_trace)
  const replacement=x.evidence_pending?evidencePicker(c,x.capability_refs[0]):null
  for(const [cmd,label] of options[x.status]||[])action(controls,label,()=>save('/api/strategy/runs',{work:x.work,id:x.id,version:x.version,action:cmd,note:note.value,capability_call:replacement?.value},'已记录 '+label))
 }
 runs()
}
function render(){
 root.replaceChildren()
 context()
 for(const msg of data.errors)el(root,'p',msg,'error')
 ;({flow:workflow,auto:tasks,ucc:capabilities,policy})[page]()
 if(page==='flow'&&autoState?.config)automation.nodes(tools(),autoState)
}
async function refresh(){
 try{await loadWorkspace()}
 catch(e){
  if(!root.childElementCount)root.textContent='未能加载工作区。请检查服务连接后点击上方刷新。'
  throw e
 }
}
async function loadWorkspace(){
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
