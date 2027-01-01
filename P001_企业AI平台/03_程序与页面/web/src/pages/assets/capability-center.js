const api='/api/capability-center',flowApi='/api/flows/capabilities'
const state={blocked:'已阻止',waiting:'等待确认',cancelled:'已取消',partial:'部分通过',skipped:'已跳过',queued:'未开始',interrupted:'已中断',published:'已发布',pending:'待确认',draft:'草稿',disabled:'已停用',active:'已启用',healthy:'正常',degraded:'异常',unhealthy:'熔断',unknown:'待核实',running:'执行中',passed:'通过',completed:'完成',failed:'失败',reviewed:'已核实',validated:'已校验',matched:'命中',fallback:'备用',no_match:'未匹配',unavailable:'不可用'}
const name=k=>state[k]||k
const stamp=t=>t?new Date(t*1000).toLocaleString():'—'
const json=o=>JSON.stringify(o,null,2)
const read=i=>JSON.parse(i.value.trim()||'{}')
const ref=c=>({id:c.id,version:c.version})
const label=c=>c.name+' · '+c.id+' v'+c.version
const lookup=new URLSearchParams(location.search)
let mode=lookup.has('op')||lookup.has('trace_id')?'调用记录':'能力管理',provider='',query='',filter='',category=''
function options(rows){return rows.map(x=>[x.id,x.name+' · '+x.id])}
function picker(u,parent,title,list,current=''){
 const host=u.el(parent,'label',title)
 return u.select(host,list,current,()=>{},title)
}
function field(u,p,k,value='',area=false){
 const host=u.el(p,'label',k,area?'wide':'')
 const n=area?u.el(host,'textarea'):u.input(host,k)
 n.ariaLabel=k;n.value=value
 if(area)n.rows=Math.min(16,String(value).split('\n').length+1)
 else n.maxLength=240
 return n
}
function toggle(u,p,k){
 const host=u.el(p,'label'),n=u.el(host,'input')
 n.type='checkbox';u.el(host,'span',k)
 return n
}
function group(u,p,title,open=false){
 const d=u.el(p,'details');d.open=open;u.el(d,'summary',title);return d
}
function expand(u,p,title,data){
 const d=group(u,p,title);u.el(d,'pre',json(data));return d
}
function form(u,p){return u.el(p,'div',null,'ucc-fields')}
function dialog(u,title){
 const d=u.el(document.body,'dialog',null,'ucc-drawer'),head=u.el(d,'header')
 u.el(head,'h2',title)
 const close=u.el(head,'button','关闭');close.onclick=()=>d.close()
 d.onclose=()=>d.remove()
 const content=u.el(d,'div'),error=u.el(d,'p','','error')
 d.showModal()
 return {content,d,error}
}
function show(u,title,body){
 const {content}=dialog(u,title);u.el(content,'pre',json(body))
}
function manage(u,parent,title,action,body,msg,cls=''){
 return u.action(parent,title,async()=>{
  const d=parent.closest('dialog')
  try{
   const args=typeof body==='function'?body():body
   const result=await u.coordination(api,{...args,action})
   d?.close()
   let message=msg||'已保存'
   if(result.overlap?.length)message+=' · 条件与 '+result.overlap.join('、')+' 重叠，优先使用排在前面的规则。'
   if(result.evidence)message='测试'+name(result.status)+' · '+result.evidence.code+(result.mode==='static'?' · 仅检查契约或入口':'')
   await u.reload(message)
   if(result.output)show(u,'本次调用 · '+result.trace_id,result.output)
  }catch(e){
   if(d?.open)d.querySelector('.error').textContent=e.message
   else throw e
  }
 },cls)
}
function argumentsEditor(u,p,c,title){
 const schema=c.contract?.inputs
 if(!schema||Object.values(schema).some(t=>!['string','integer','number','boolean'].includes(t))){
  const raw=field(u,p,title+' · 高级 JSON','{}',true)
  return ()=>{
   try{return read(raw)}catch{throw Error(title+' 请检查 JSON 格式')}
  }
 }
 if(!Object.keys(schema).length){u.hint(p,title+' · 无需填写参数');return ()=>({})}
 const controls=Object.entries(schema).map(([key,type])=>{
  const caption=title+' · '+key+'（必填）'
  const input=type==='boolean'?picker(u,p,caption,[['','请选择'],['true','是'],['false','否']]):field(u,p,caption)
  input.required=true
  input.removeAttribute('maxlength')
  if(type==='integer'||type==='number'){input.type='number';input.step=type==='integer'?'1':'any'}
  return ()=>{
   if(!input.value||!input.validity.valid)throw Error('请正确填写 '+caption)
   const value=type==='boolean'?input.value==='true':type==='string'?input.value:input.valueAsNumber
   if(type==='integer'&&!Number.isSafeInteger(value))throw Error(key+' 超出安全整数范围')
   return [key,value]
  }
 })
 return ()=>Object.fromEntries(controls.map(get=>get()))
}
const targetLabel=t=>t?[t.capability_id,t.capability_version==null?'':'v'+t.capability_version,t.instance_id].filter(Boolean).join(' · ')||'未提供':'未提供'
function register(u,p,old){
 const {center,el,action}=u,box=form(u,p)
 const id=field(u,box,'能力编号',old?.id),title=field(u,box,'能力名称',old?.name)
 const adapter=picker(u,box,'实现方式',[['catalog','本机取数方式目录'],['relational','只读关系查询 · SQLite'],['standard','标准契约'],['https','HTTPS 查询 · GET 或批准的 POST'],['write','POST · 写入须单独准入']],old?.adapter)
 const standard=picker(u,box,'所属标准',[['','独立能力'],...options(center.capabilities.filter(x=>x.adapter==='standard'&&x.state==='published'))],old?.standard_id)
 const description=field(u,box,'用途说明',old?.description||'',true)
 description.maxLength=500
 if(old?.state==='draft'){
  description.readOnly=true
  u.hint(box,'草稿更新接口暂不支持修改用途说明。可在创建新版时调整。')
 }
 const cat=field(u,box,'分类',old?.category)
 const spec=field(u,box,'输入输出契约与映射 · JSON',json(old?.contract||center.catalog_contract),true)
 const edit=old?.state==='draft'
 if(old){id.disabled=true;adapter.disabled=edit;standard.disabled=edit;cat.disabled=edit}
 adapter.onchange=()=>{spec.value=json(adapter.value==='catalog'?center.catalog_contract:{version:1,meaning:'',unit:'',scope:'',inputs:adapter.value==='write'?{reference:'string'}:{},outputs:adapter.value==='relational'?{rows:'array'}:adapter.value==='write'?{operation_id:'string',status:'string',receipt:'string'}:{},...(adapter.value==='relational'?{query_ref:''}:{}),errors:[],inputs_map:{},outputs_map:{},...(['https','write'].includes(adapter.value)?{path:'',method:adapter.value==='write'?'POST':'GET'}:{})})}
 u.hint(p,'关系查询填写服务器批准的 query_ref，参数须与登记一致。输入输出为字段名与类型，映射为标准字段名与接口字段名。类型支持 string、integer、number、boolean、array、object。')
 manage(u,p,edit?'保存修改':old?'生成下一版本草稿':'保存草稿',edit?'capability.update':'capability.register',()=>({
  id:id.value,name:title.value,category:cat.value,standard_id:standard.value,adapter:adapter.value,contract:read(spec),
  ...(edit?{version:old.version}:{description:description.value,previous:old?.version})
 }),'草稿已保存','primary')
}
function importer(u,p){
 u.hint(p,'支持 GET、JSON POST、文档内引用、组合结构和路径参数。POST 须经服务端批准只读用途，普通写入测试限沙箱，正式写入需在自动化任务中单独准入。')
 const file=u.el(p,'input');file.type='file';file.accept='.json'
 const instance=picker(u,p,'只读 POST 批准范围',[['','不指定实例，POST 按写入处理'],...options(u.center.instances.filter(x=>x.status==='active'&&x.id!=='platform'))])
 const box=u.el(p,'div')
 file.onchange=instance.onchange=()=>box.replaceChildren()
 u.action(p,'预览 OpenAPI 3',async()=>{
  if(!file.files.length)throw Error('请先选择 JSON 文件。')
  const document=JSON.parse(await file.files[0].text())
  const instance_id=instance.value
  const result=await u.coordination(api,{action:'openapi.preview',document,instance_id})
  if(instance.value!==instance_id)throw Error('实例已变化，请重新预览')
  box.replaceChildren()
  const picks=result.items.map(x=>[x.id,toggle(u,box,x.name+' · '+x.description+' · '+(x.adapter==='write'?'写入':'只读'))])
  if(!picks.length)return u.hint(box,'未找到可登记的接口。')
  manage(u,box,'导入选中接口为草稿','openapi.import',()=>({document,instance_id,adapters:Object.fromEntries(result.items.map(x=>[x.id,x.adapter])),selected:picks.filter(x=>x[1].checked).map(x=>x[0])}))
 })
}
function routeEditor(u,p,c){
 const {center,el,action,hint,row}=u
 const eligible=center.bindings.filter(b=>b.ready&&center.capabilities.some(x=>x.id===b.id&&x.version===b.version&&x.standard_id===c.id))
 const targets=eligible.map((x,i)=>[String(i),x.id+' v'+x.version+' → '+x.instance_id])
 const choose=i=>{const x=eligible[i];return {capability_id:x.id,capability_version:x.version,instance_id:x.instance_id}}
 const list=center.routes.filter(r=>r.standard_id===c.id&&r.standard_version===c.version&&r.state==='active')
 hint(p,'拖动或上下调整顺序。按当前标准版本首条命中，后续规则不会自动接替。')
 let drag
 function order(from,to){
  const ids=list.map(x=>x.id)
  ids.splice(to,0,ids.splice(from,1)[0])
  return u.coordination(api,{action:'route.order',standard_id:c.id,standard_version:c.version,ids}).then(()=>{p.closest('dialog').close();return u.reload('路由顺序已保存')})
 }
 list.forEach((x,i)=>{
  const host=row(p);host.draggable=true;host.ondragstart=()=>{drag=i}
  host.ondragover=e=>e.preventDefault();host.ondrop=e=>{e.preventDefault();if(Number.isInteger(drag))order(drag,i).catch(err=>p.closest('dialog').querySelector('.error').textContent=err.message)}
  el(host,'strong',(i+1)+' · '+x.id+' r'+x.revision+' · 标准 v'+x.standard_version)
  hint(host,json(x.conditions)+' → '+x.capability_id+' v'+x.capability_version+' / '+x.instance_id+(x.backup?' · 备用 '+x.backup.instance_id:''))
  if(i)action(host,'上移',()=>order(i,i-1))
  if(i+1<list.length)action(host,'下移',()=>order(i,i+1))
  manage(u,host,'停用规则','route.disable',{id:x.id})
 })
 if(targets.length){
  const box=form(u,p),id=field(u,box,'规则编号'),to=picker(u,box,'首选目标',targets),alt=picker(u,box,'只读备用',[['','关闭'],...targets])
  const cond=field(u,box,'匹配条件 · JSON 等值匹配，空对象匹配全部','{}',true)
  manage(u,p,'新增路由','route.create',()=>({id:id.value,standard_id:c.id,standard_version:c.version,...choose(to.value),conditions:read(cond),backup:alt.value?choose(alt.value):undefined}))
 }else hint(p,'暂无通过复验的实现。请将具体能力绑定实例，测试通过后发布。')
 const params=field(u,form(u,p),'路由条件 · JSON，留空匹配空条件','{}',true)
 const inputs=argumentsEditor(u,form(u,p),c,'调用参数')
 const result=el(p,'div')
 result.setAttribute('aria-live','polite')
 let revision=0,sequence=0,confirmedPreview
 const request=()=>({standard_id:c.id,standard_version:c.version,params:read(params),inputs:inputs()})
 function reset(message){
  revision++;confirmedPreview=null;yes.checked=false;yes.disabled=true
  result.textContent=message
 }
 action(p,'预览命中规则',()=>{
  const number=++sequence
  reset('正在预览第 '+number+' 次路由…')
  drawer.querySelector('.error').textContent=''
  const token=revision
  let payload
  try{payload={...request(),operation_id:crypto.randomUUID(),trace_id:crypto.randomUUID()}}catch(e){reset('请核对路由条件和参数 · '+e.message);return}
  // 允许新预览替代尚未返回的旧请求，不占用全页操作锁。
  u.coordination(api,{action:'route.preview',...payload}).then(expected=>{
   if(token!==revision||!p.isConnected)return
   result.textContent='第 '+number+' 次预览 · '+name(expected.status)+' · '+targetLabel(expected.target)+(expected.target?.auth_id?' · 认证 '+expected.target.auth_id+' r'+expected.target.auth_version:'')+(expected.reason?' · '+expected.reason:'')
   expand(u,result,'路由与认证详情',expected)
   if(expected.code!=='OK'||!expected.target)return
   confirmedPreview={expected,payload}
   yes.disabled=false
  }).catch(e=>{if(token===revision)reset('预览失败 · '+e.message)})
 })
 const yes=toggle(u,p,'已核对本次预览、参数和目标，确认只读调用')
 reset('填写后请预览路由')
 const dirty=e=>{if(e.target!==yes)reset('输入已变更，请重新预览并确认')}
 const drawer=p.closest('dialog')
 drawer.addEventListener('input',dirty)
 drawer.addEventListener('change',dirty)
 manage(u,p,'按路由执行','invoke',()=>{
  if(!confirmedPreview||!yes.checked||json({...confirmedPreview.payload,...request()})!==json(confirmedPreview.payload))throw Error('请重新预览并确认当前请求')
  const {expected,payload}=confirmedPreview
  reset('本次确认已使用，再次调用请重新预览')
  return {...payload,expected,confirmed:true}
 },'已收到调用回执')
}
function details(u,c){
 const {el,hint,center,action}=u,{content:p,error,d}=dialog(u,label(c))
 const builtin=c.registration==='builtin'
 const meta=group(u,p,'基本信息',true)
 hint(meta,c.id+' · '+c.category+' · '+name(c.state)+' · '+(c.description||'未填写说明'))
 hint(meta,'来源 '+({builtin:'平台内置',manual:'手工登记',discovery:'实例目录发现',openapi:'OpenAPI 导入',orchestration:'编排就地登记'}[c.registration]||c.registration)+' · 登记 '+stamp(c.created))
 if(c.origin)expand(u,meta,'发现来源 · '+c.origin.operation,c.origin)
 const mapping=group(u,p,'契约与映射')
 el(mapping,'pre',json(c.contract))
 if(!builtin)register(u,mapping,c)
 const impl=group(u,p,'实现与路由',true)
 hint(impl,c.adapter||'执行器未接入')
 const bindings=center.bindings.filter(x=>x.id===c.id&&x.version===c.version)
 if(builtin){
  const data=u.data.capabilities.find(x=>x.capability_id===c.id)
  for(const x of data?.instances||[])hint(impl,x.name+' · '+x.tables+' 张启用表 · 连接以执行回执为准')
  hint(impl,'由所属模块按业务条件调用。入口检查不代表已连接外部系统。')
 }else if(c.adapter!=='standard'&&c.state!=='disabled'){
  const box=form(u,impl)
  const inst=picker(u,box,'目标实例',options(center.instances.filter(x=>(x.id==='platform')===(['catalog','relational'].includes(c.adapter))&&(!c.origin||x.id===c.origin.instance_id))))
  const auth=picker(u,box,'认证配置',[])
  inst.onchange=()=>{
   auth.replaceChildren(new Option('沿用当前默认，无默认则不使用认证',''))
   for(const a of center.auth.filter(x=>x.instance_id===inst.value&&x.enabled))auth.add(new Option(a.id,a.id))
  };inst.onchange()
  manage(u,impl,'绑定实例','binding.create',()=>({...ref(c),instance_id:inst.value,auth_id:auth.value}))
  for(const x of bindings)hint(impl,x.instance_id+' · '+(x.auth_id||'无认证')+' · '+(x.ready?'已准入':x.reason||'待复验')+' · 复验有效至 '+stamp(x.expires))
 }
 if(!builtin&&c.state==='published')routeEditor(u,group(u,impl,'路由规则与调用'),c)
 const impact=group(u,p,'引用与影响'),versions=group(u,p,'版本与记录')
 const target=el(impact,'div')
 action(impact,'检查引用与契约差异',async()=>{
  try{
   const result=await u.coordination(api,{action:'impact',capability_id:c.id,version:c.version})
   target.replaceChildren()
   hint(target,result.coverage||'未提供引用范围')
   const refs=result.references||[]
   for(const [label,items] of [['直接引用及绑定',refs.filter(r=>!r.via)],['间接引用',refs.filter(r=>r.via)]]){
    const section=group(u,target,label+' · '+items.length)
    for(const r of items)hint(section,r.kind+' · '+r.id+' v'+r.version+' · '+name(r.status)+(r.via?' · 经 '+r.via:'')+(r.readonly?' · 仅查看':''))
   }
   hint(target,'只列出接口返回范围，未核实引用不能按无影响处理。升级仅面向下列活动版本的首个能力引用，间接引用请到所属模块核对。')
   hint(target,result.previous?'与 v'+result.previous+' 的契约差异 · '+(result.differences.join('、')||'未发现'):'无上一版本可比较')
   expand(u,target,'版本、引用与差异原始记录',result)
   const related=[...u.data.cap_flows.map(f=>({...f,kind:'cap_flow'})),...u.data.cap_tasks.map(f=>({...f,kind:'cap_task'})),...u.data.strategies.filter(f=>f.capability_refs?.length).map(f=>({...f,kind:'strategy'}))].filter(f=>f.status==='active'&&f.capability_refs?.[0]?.capability_id===c.id&&f.capability_refs[0].capability_version!==c.version)
   if(c.state==='published'&&related.length){
    const picks=related.map(f=>[{kind:f.kind,id:f.id,version:f.version},toggle(u,target,({cap_flow:'流程',cap_task:'任务',strategy:'策略'})[f.kind]+' · '+f.name+' v'+f.version)])
    action(target,'为所选引用生成升级或回滚草稿',async()=>{
     try{await u.save(flowApi,{action:'upgrade',capability_id:c.id,version:c.version,owners:picks.filter(x=>x[1].checked).map(x=>x[0])},'已生成草稿，请到所属模块复验并发布');d.close()}catch(e){error.textContent=e.message}
    })
   }
   const ok=toggle(u,target,'已核对影响和契约差异，确认本次变更')
   if(c.state!=='pending'||!builtin)manage(u,target,c.state==='published'?'确认停用':'确认发布',c.state==='published'?'capability.disable':'capability.publish',()=>({...ref(c),confirmed:ok.checked}))
   if(result.deletable)manage(u,target,'删除未引用草稿','capability.delete',()=>{if(!ok.checked)throw Error('请先确认');return ref(c)})
  }catch(e){error.textContent=e.message}
 })
 const tests=center.tests.filter(x=>x.capability_id===c.id&&x.capability_version===c.version)
 for(const test of tests){
  const e=test.evidence
  const t=expand(u,versions,stamp(test.created)+' · '+name(test.status)+' · '+(test.instance_id||'本机')+' · '+e.code,test)
  if(test.mode==='sandbox'&&test.status==='waiting'){
   const raw=argumentsEditor(u,form(u,t),c,'重新填写原测试数据确认 · 仅一条')
   const yes=toggle(u,t,'已核对上方沙箱目标、数据、清理方法，确认真实发送一条 POST')
   t.addEventListener('input',e=>{if(e.target!==yes)yes.checked=false})
   manage(u,t,'确认执行沙箱写入','sandbox.execute',()=>({...ref(c),test_id:test.id,instance_id:test.instance_id,inputs:raw(),confirmed:yes.checked}))
   manage(u,t,'取消未派发操作','sandbox.cancel',{test_id:test.id})
  }
  if(test.mode==='sandbox'&&['reviewed','passed'].includes(test.status)&&!e.cleanup_ref){
   const host=form(u,t),a=field(u,host,'核对记录编号'),b=field(u,host,'清理记录编号')
   manage(u,t,'登记核对与清理依据','sandbox.reconcile',()=>({test_id:test.id,cleanup_ref:b.value,reconciliation_ref:a.value}))
  }
  if(test.status==='unknown')review(u,t,'test',test.id)
 }
 for(const x of center.audit.filter(x=>x.entity_id===c.id))hint(versions,stamp(x.stamp)+' · '+x.action+' · v'+x.version+' · '+x.reason)
 const test=group(u,p,'测试能力',true)
 for(const job of center.jobs.filter(x=>x.capability_id===c.id&&x.version===c.version)){
  const item=group(u,test,'测试任务 · '+stamp(job.stamp),job.status==='running')
  const progress=el(item,'p')
  const list=el(item,'div')
  const paint=j=>{
   progress.textContent=name(j.status)+' · '+j.done+' / '+j.total+' · '+Math.floor(100*j.done/j.total)+'%'
   list.replaceChildren()
   const labels={contract:'校验契约与绑定',credential:'读取认证配置',connect:'建立安全连接',access:'核对访问权限',response:'读取响应',mapping:'验证输出映射'}
   const stats=j.progress
   if(stats?.total)progress.textContent=name(j.status)+' · '+stats.finished+' / '+stats.total+' 项 · '+Math.floor(100*stats.finished/stats.total)+'% · 通过 '+(stats.passed||0)+' · 失败 '+(stats.failed||0)+' · 跳过 '+(stats.skipped||0)+' · 已取消 '+(stats.cancelled||0)+' · 待核实 '+(stats.unknown||0)
   for(const x of j.items){
    hint(list,x.instance_id+' · '+name(x.status)+' · '+(x.reason||'')+' '+(x.ms==null?(x.start&&j.status==='running'?Math.max(0,Math.floor(Date.now()/1000-x.start))+' 秒':''):x.ms+' ms'))
    for(const r of x.checks||[])hint(list,'　'+labels[r.step]+' · '+name(r.status)+' · '+(r.reason||'')+' '+(r.ms!=null?r.ms+' ms':r.status==='running'?Math.floor(Date.now()/1000-r.start)+' 秒':''))
   }
   if(j.status==='running'&&d.open)setTimeout(async()=>{
    if(!d.open)return
    try{paint(await u.coordination(api,{action:'test.progress',job_id:job.id}))}catch(e){error.textContent=e.message}
   },1000)
  }
  paint(job)
  const failed=job.items.filter(x=>x.status==='failed')
  if(failed.length&&job.status!=='running'){
   const retry=group(u,item,'重试失败的只读检查')
   const picks=failed.map(x=>[x.instance_id,toggle(u,retry,x.instance_id)])
   const args=argumentsEditor(u,form(u,retry),c,'只读复验参数')
   const yes=toggle(u,retry,'确认仅重新测试所选失败实例')
   manage(u,retry,'重试所选项','test.start',()=>({...ref(c),retry_of:job.id,instance_ids:picks.filter(x=>x[1].checked).map(x=>x[0]),confirmed:yes.checked,inputs:args()}))
  }
  if(job.status==='running')manage(u,item,'取消尚未派发的检查','test.cancel',{job_id:job.id})
 }
 if(c.external_write&&bindings.length){
  const verify=group(u,test,'自动化写入准入')
  const binding=picker(u,form(u,verify),'已批准实例',bindings.map(x=>[x.instance_id,x.instance_id]))
  const agree=toggle(u,verify,'确认只读检查目标的防重、回查和补偿协议，不发送写入请求')
  manage(u,verify,'检查写入协议','capability.test',()=>({...ref(c),instance_id:binding.value,confirmed:agree.checked,write_probe:true}),'检查结束，请查看测试结果')
  const host=group(u,test,'高级 · 可逆沙箱写入')
  hint(host,'生产环境禁止。需服务端批准。准备后到「版本与记录」确认目标、清理办法和数据。')
  const formBox=form(u,host),target=picker(u,formBox,'沙箱实例',bindings.map(x=>[x.instance_id,x.instance_id]))
  const values=argumentsEditor(u,formBox,c,'单条沙箱测试数据')
  manage(u,host,'准备沙箱测试，不发送','sandbox.prepare',()=>({...ref(c),instance_id:target.value,inputs:values()}),'等待确认，请在版本与记录查看')
 }
 if(builtin||c.adapter==='standard'||c.external_write)manage(u,test,'检查契约或入口','capability.test',ref(c),'已检查','primary')
 else if(bindings.length){
  const box=form(u,test),inst=picker(u,box,'测试实例',bindings.map(x=>[x.instance_id,x.instance_id]))
  const inputs=argumentsEditor(u,box,c,'只读实测参数')
  const yes=toggle(u,test,'确认只读测试，批量复验将向全部绑定实例发送相同参数')
  box.oninput=box.onchange=()=>{yes.checked=false}
  manage(u,test,'全部实例后台复验','test.start',()=>({...ref(c),instance_ids:bindings.map(x=>x.instance_id),confirmed:yes.checked,inputs:inputs()}),'已提交，请在能力详情查看进度')
  manage(u,test,'执行测试','capability.test',()=>({...ref(c),instance_id:inst.value,inputs:inputs(),confirmed:yes.checked}),'测试已结束','primary')
 }else hint(test,'请先绑定实例。')
}
function review(u,p,kind,id){
 const evidence=field(u,form(u,p),'核实依据编号')
 const yes=toggle(u,p,'已核实原操作，仅解除防重限制')
 manage(u,p,'登记核实','review',()=>({kind,id,verified:yes.checked,reference:evidence.value}))
}

let locateDiscovery
function discoveryStatus(center,x){
 if(x.status!=='accepted')return ({pending:'待确认',missing:'源目录已移除',rejected:'已拒绝'})[x.status]||x.status||'未提供'
 const cap=center.capabilities.find(c=>c.id===x.id&&c.version===x.version)
 return cap?'已转为 v'+x.version+' · '+name(cap.state):'已接受 · 登记状态未提供'
}
function catalog(u){
 const {panel,el,center,input,action,select,row,hint,card}=u
 const p=panel('能力目录 · '+center.capabilities.length+' 个版本')
 const pending=center.discoveries.filter(x=>x.status==='pending')
 const discoveries=group(u,p,'外部发现待确认 '+pending.length+' · 已登记草稿 '+center.capabilities.filter(c=>c.state==='draft').length,!!pending.length)
 if(!pending.length)hint(discoveries,'暂无待确认的外部接口。已登记能力请在下方按状态查看。')
 const history=group(u,discoveries,'其他发现记录')
 for(const x of center.discoveries){
  const inst=center.instances.find(i=>i.id===x.instance_id)
  const pr=center.providers.find(i=>i.id===x.provider_id)
  const line=row(x.status==='pending'?discoveries:history)
  hint(line,[pr?.name||x.provider_id,inst?.name||x.instance_id,x.operation,x.source==='upload'?'上传目录':x.source,discoveryStatus(center,x)].join(' · '))
  if(pr&&inst&&inst.provider_id===pr.id)action(line,'定位原实例',()=>{
   provider=pr.id;locateDiscovery=x;mode='提供方管理';u.root.replaceChildren();renderCenter(u)
  })
  else hint(line,'原提供方或实例不可用，请刷新核对。')
 }
 if(!history.querySelector('div'))history.remove()
 const bar=row(p),q=input(bar,'按名称、编号或用途搜索')
 q.value=query
 const filters=['draft','pending','published','disabled']
 select(bar,[['','全部登记状态'],...filters.map(k=>[k,name(k)])],filter,v=>{filter=v;draw()},'状态')
 select(bar,[['','全部分类'],...[...new Set(center.capabilities.map(x=>x.category))].map(x=>[x,x])],category,v=>{category=v;draw()},'分类')
 const buttons=row(p)
 const add=group(u,buttons,'＋ 登记能力')
 register(u,add)
 importer(u,group(u,buttons,'导入 OpenAPI'))
 const grid=el(p,'div',null,'ucc-list')
 function draw(){
  grid.replaceChildren()
  for(const c of center.capabilities){
   if((filter&&c.state!==filter)||(category&&c.category!==category)||![label(c),c.description,c.contract?.meaning,c.contract?.scope].join(' ').toLowerCase().includes(query.toLowerCase()))continue
   const item=card(grid,c.name,c.description||c.contract?.meaning||'用途未提供')
   hint(item,c.category+' · '+c.id+' · v'+c.version+' · '+(c.replaced_by?'已被 v'+c.replaced_by+' 替代 · ':'')+name(c.state))
   const bindings=center.bindings.filter(x=>x.id===c.id&&x.version===c.version)
   hint(item,c.registration==='builtin'?(c.adapter?'平台内置 · '+c.adapter:'执行器未接入'):'已准入 '+bindings.filter(x=>x.ready).length+' / '+bindings.length+' 个实例')
   const latest=center.tests.find(x=>x.capability_id===c.id&&x.capability_version===c.version)
   if(latest)hint(item,'最近测试 · '+latest.mode+' · '+name(latest.status)+' '+(latest.evidence.code||''))
   action(row(item),'详情与测试',()=>details(u,c))
  }
  if(!grid.children.length)hint(grid,'没有符合条件的能力。')
 }
 q.oninput=()=>{query=q.value;draw()};draw()
 const preview=panel('业务模型绑定预览')
 u.modelPanel(preview)
}
function providers(u){
 const {center,panel,el,action,row,card,hint}=u
 const p=panel('提供方与实例')
 const split=el(p,'div',null,'ucc-split'),left=el(split,'aside'),right=el(split,'div')
 function edit(parent,x){
  const host=form(u,parent),id=field(u,host,'提供方编号',x?.id),title=field(u,host,'提供方名称',x?.name),kind=field(u,host,'服务类型',x?.kind)
  id.disabled=!!x
  manage(u,parent,'保存提供方',x?'provider.update':'provider.create',()=>{provider=id.value;return {id:id.value,name:title.value,kind:kind.value}})
 }
 edit(group(u,left,'＋ 登记提供方'))
 function instance(parent,pr,x){
  const host=form(u,parent),id=field(u,host,'实例编号',x?.id),title=field(u,host,'实例名称',x?.name),origin=field(u,host,'HTTPS 根地址',x?.endpoint_ref)
  const env=picker(u,host,'环境',[['test','测试'],['sandbox','沙箱'],['production','生产']],x?.environment)
  id.disabled=origin.disabled=env.disabled=!!x
  const interval=field(u,host,'探测间隔（秒）',x?.policy?.probe_seconds),threshold=field(u,host,'连续异常熔断次数',x?.policy?.failure_limit)
  const probe=toggle(u,parent,'允许定期执行无参数只读复验');probe.checked=!!x?.policy?.auto_probe
  manage(u,parent,'保存实例',x?'instance.update':'instance.create',()=>({id:id.value,name:title.value,provider_id:pr.id,endpoint_ref:origin.value,environment:env.value,auto_probe:probe.checked,...(interval.value?{probe_seconds:Number(interval.value)}:{}),...(threshold.value?{failure_limit:Number(threshold.value)}:{})}))
 }
 function auth(parent,x,a){
  const host=form(u,parent),id=field(u,host,'认证编号',a?.id),user=field(u,host,'技术账号',a?.account),cred=field(u,host,'凭据引用名')
  const scheme=picker(u,host,'认证方式',[['bearer','Bearer 令牌'],['basic','Basic 账号密码'],['api_key','X-API-Key']],a?.scheme||'bearer')
  scheme.disabled=!!a
  id.disabled=!!a
  const secret=field(u,host,'密码或密钥 · 仅保存到 Windows 凭据管理器');secret.type='password';secret.autocomplete='new-password'
  const save=u.el(parent,'button','保存独立凭据')
  save.onclick=async()=>{
   save.disabled=true
   try{await u.coordination(api,{action:'credential.save',instance_id:x.id,account:user.value,ref:cred.value,value:secret.value});u.notice('已写入本机凭据管理器')}
   catch(e){u.notice(e.message,true)}finally{secret.value='';save.disabled=false}
  }
  if(!a)return manage(u,parent,'添加认证','auth.create',()=>({instance_id:x.id,id:id.value,account:user.value,ref:cred.value,scheme:scheme.value}))
  const affected=u.center.bindings.filter(z=>z.auth_id===a.id)
  const impact=group(u,parent,'影响的能力与引用')
  impact.ontoggle=async()=>{
   if(!impact.open)return
   const detail=u.el(impact,'div','正在核对当前认证的绑定…')
   impact.querySelectorAll(':scope > div').forEach(n=>{if(n!==detail)n.remove()})
   try{
    detail.replaceChildren()
    for(const z of affected){
     const result=await u.coordination(api,{action:'impact',capability_id:z.id,version:z.version,instance_id:x.id,auth_id:a.id})
     expand(u,detail,z.id+' v'+z.version+' · 引用和绑定 '+result.references.length,result.references)
    }
    u.hint(detail,'按实例绑定核对，路由间接影响需人工复核，外部引用未核实。')
   }catch(e){u.hint(detail,'核对未完成 · '+e.message)}
  }
  u.hint(parent,'更换默认认证不会替换已有绑定。')
  if(!affected.length)u.hint(parent,'尚无绑定，无法执行轮换复验。')
  for(const z of affected){
   const cap=u.center.capabilities.find(k=>k.id===z.id&&k.version===z.version)
   const reason=!cap?'能力版本未提供':cap.state==='disabled'?'能力已停用':cap.adapter!=='https'?'仅支持 HTTPS 只读复验':x.status!=='active'?'实例未启用':''
   u.hint(parent,z.id+' v'+z.version+' · '+(reason?'阻断轮换 · '+reason:'符合类型要求，仍需服务端复验'))
  }
  const checks=affected.map(z=>{
   const c=u.center.capabilities.find(k=>k.id===z.id&&k.version===z.version)
   if(!Object.keys(c?.contract?.inputs||{}).length||c.adapter!=='https'||c.state==='disabled')return null
   return [z.id+'@'+z.version+'@'+z.instance_id,argumentsEditor(u,host,c,z.id+' v'+z.version+' · 复验参数')]
  }).filter(Boolean)
  const yes=toggle(u,parent,'确认用新凭据对受影响的能力逐项只读复验'),account=toggle(u,parent,'涉及更换技术账号，已确认影响')
  host.oninput=host.onchange=()=>{yes.checked=false;account.checked=false}
  manage(u,parent,'复验并切换','auth.rotate',()=>({id:id.value,account:user.value,ref:cred.value,confirmed:yes.checked,account_confirmed:account.checked,verification_inputs:Object.fromEntries(checks.map(([k,f])=>[k,f()]))}))
 }
 function draw(){
  right.replaceChildren();left.querySelectorAll(':scope > button').forEach(n=>n.remove())
  const pr=center.providers.find(x=>x.id===provider)||center.providers[0]
  for(const x of center.providers)action(left,x.name+' · '+name(x.status),()=>{provider=x.id;draw()},x===pr?'chosen':'')
  if(!pr)return
  el(right,'h2',pr.name)
  if(pr.id!=='platform'){
   edit(group(u,right,'修改提供方'),pr)
   manage(u,right,pr.status==='active'?'停用提供方':'启用提供方',pr.status==='active'?'provider.disable':'provider.activate',{id:pr.id})
   instance(group(u,right,'＋ 登记实例'),pr)
   for(const item of center.instance_candidates.filter(t=>t.provider_id===pr.id&&t.status==='pending')){
    const host=group(u,right,'发现新实例 · '+item.origin)
    hint(host,'来自 '+item.source_instance+' · '+stamp(item.seen))
    const id=field(u,host,'新实例编号'),title=field(u,host,'新实例名称')
    const env=picker(u,host,'新实例环境',[['','请选择环境'],['test','测试'],['sandbox','沙箱'],['production','生产']])
    const yes=toggle(u,host,'已核对地址与环境，不继承原实例认证')
    manage(u,host,'登记为待启用实例','discovery.instance',()=>({id:id.value,name:title.value,environment:env.value,candidate:item.id,confirmed:yes.checked}))
   }
  }
  for(const x of center.instances.filter(i=>i.provider_id===pr.id)){
   const c=card(right,x.name+' · '+x.id,name(x.status)+' · 健康检查 '+name(x.health)+' · '+x.environment+' '+x.endpoint_ref)
   const locating=locateDiscovery?.instance_id===x.id
   if(locating){
    c.tabIndex=-1;c.focus()
    if(x.status!=='active')hint(c,'实例尚未启用，启用后才能处理发现记录。')
   }
   if(x.id==='platform'){hint(c,'本机能力按实际入口检查，外部数据源沿用数据接入的连接配置。');continue}
   hint(c,'连续异常 '+(x.connection.failures||0)+' 次 · 最近检查 '+stamp(x.connection.checked))
   manage(u,c,x.status==='active'?'停用实例':'启用实例',x.status==='active'?'instance.disable':'instance.activate',{id:x.id})
   instance(group(u,c,'调整实例与探测'),pr,x)
   if(x.status==='active'){
    const groupBox=group(u,c,'发现接口与版本')
    hint(groupBox,'选择实例对应的 OpenAPI 3 JSON，或从已批准的目录读取。发现后需确认，再生成草稿。')
    const file=el(groupBox,'input');file.type='file';file.accept='.json'
    action(groupBox,'同步接口目录',async()=>{
     const document=file.files.length?JSON.parse(await file.files[0].text()):undefined
     const result=await u.coordination(api,{action:'discovery.sync',instance_id:x.id,document})
     await u.reload('已识别 '+result.count+' 项，待确认 '+result.pending+' 项')
    })
    const sync=center.sync.find(v=>v.id===x.id)
    if(sync)hint(groupBox,'上次同步 '+stamp(sync.stamp)+' · '+name(sync.status)+' '+(sync.code||''))
    for(const found of center.discoveries.filter(v=>v.instance_id===x.id)){
     const row=group(u,groupBox,found.operation+' '+(found.source_version||'')+' · '+discoveryStatus(center,found))
     expand(u,row,'接口定义与原始映射',found.item)
     if(locating&&found.id===locateDiscovery.id){
      groupBox.open=row.open=true
      row.querySelector('summary').focus()
     }
     hint(row,found.source+' · '+stamp(found.seen))
     if(found.status==='pending'){
      const yes=toggle(u,row,'已核对接口、版本和来源')
      manage(u,row,'转为能力草稿','discovery.accept',()=>({id:found.id,digest:found.digest,confirmed:yes.checked}),'已生成草稿，请在能力管理补充契约并绑定原实例')
     }
    }
   }
   auth(group(u,c,'＋ 添加认证'),x)
   for(const a of center.auth.filter(a=>a.instance_id===x.id)){
    const d=group(u,c,a.id+' · '+(a.enabled?name(a.health):'停用')+(x.default_auth===a.id?' · 默认':''))
    hint(d,'凭据引用 '+a.ref+' · r'+a.revision)
    manage(u,d,a.enabled?'停用认证':'启用认证',a.enabled?'auth.disable':'auth.activate',{id:a.id})
    if(a.enabled){manage(u,d,'设为新绑定默认','auth.default',{id:a.id});auth(group(u,d,'轮换凭据或更换账号'),x,a)}
   }
  }
 }
 draw();locateDiscovery=null
}
function calls(u){
 const {center,el,panel,input,action,hint}=u
 const p=panel('调用追溯'),q=input(p,'按操作号、追踪号、实例或能力筛选')
 const op=lookup.get('op'),trace=lookup.get('trace_id')
 const note=el(p,'p')
 q.value=op||trace||''
 const wrap=el(p,'div',null,'ucc-table'),table=el(wrap,'table'),head=el(table,'tr')
 for(const title of ['时间','来源','能力及版本','实际目标','结果','备用切换','详情'])el(head,'th',title)
 const body=el(table,'tbody')
 const blocked=center.audit.filter(a=>a.action==='invoke.blocked')
 const log=group(u,p,'调用前阻断 · 仅审计，未生成调用记录')
 const rows=[...center.calls]
 const receipts=u.data.runs.filter(r=>r.events?.some(e=>e.step==='09'&&!rows.some(c=>c.root_trace===r.trace_id&&c.standard_id===e.method)))
 const extra=group(u,p,'未关联调用记录的运行步骤 · 不代表已发出请求')
 q.oninput=()=>{
  body.replaceChildren()
  const exact=q.value&&q.value===(op||trace)
  note.textContent=exact?'当前未取得对应调用记录，请核实后再操作，勿重复发送。':''
  log.querySelectorAll('p').forEach(n=>n.remove())
  for(const a of blocked)if(exact?(!trace||a.reason?.split(' ')[0]===trace)&&(!op||a.reason?.endsWith(' op='+op)):json(a).includes(q.value.trim()))hint(log,stamp(a.stamp)+' · '+a.entity_id+' · '+a.reason)
  log.hidden=!log.querySelector('p');log.open=!!q.value.trim()&&!log.hidden
  if(exact&&!log.hidden)note.textContent='找到调用前阻断审计。请先核对准入条件，阻断记录不能作为已发送的凭证。'
  extra.querySelectorAll('details').forEach(n=>n.remove())
  for(const r of receipts)if(!exact&&json(r).includes(q.value.trim()))expand(u,extra,(r.flow_name||r.kind||'原运行')+' · '+r.trace_id,r)
  extra.hidden=!extra.querySelector('details')
  for(const x of rows.sort((a,b)=>b.stamp-a.stamp)){
   const attempts=x.attempts||[],last=x.snapshot?.actual_target||attempts.filter(a=>a.status!=='blocked').at(-1)
   const id=last?.capability_id||x.standard_id,version=last?.capability_version??x.standard_version
   const title=(center.capabilities.find(c=>c.id===id&&c.version===version)?.name||id||'未提供')+(version==null?'':' v'+version)
   if(exact?((op&&x.operation_id!==op)||(trace&&x.trace_id!==trace)):!(title+json(x)).includes(q.value.trim()))continue
   note.textContent=''
   const tr=el(body,'tr'),target=targetLabel(last)
   const primary=x.snapshot?.route
   const fallback=attempts.some(a=>a.fallback_reason)||(attempts[0]?.status==='blocked'&&last)
   const switched=fallback?'已切换':primary?.instance_id&&attempts.length===1&&primary.instance_id===last?.instance_id?'未切换':'未提供'
   const status=x.status==='unknown'?'待核实，请勿重复发送':x.status==='partial'?'部分完成':x.status==='failed'?'调用失败':name(x.status)||'未提供'
   for(const v of [stamp(x.stamp),x.source||'未提供',title,target,status,switched])el(tr,'td',v)
   action(el(tr,'td'),'查看依据',()=>{
    const {content}=dialog(u,'调用依据')
    el(content,'strong',title+' · '+status)
    hint(content,'实际目标 '+target+' · 备用切换 '+switched)
    const reason=attempts.filter(a=>a.reason&&a.reason!=='OK').at(-1)?.reason||last?.fallback_reason||x.reason
    if(reason||['failed','unknown','blocked'].includes(x.status))hint(content,'异常原因 · '+(reason||'未提供')+(x.status==='unknown'?'。请按追踪号核实原操作，勿重复发送。':'。请核对尝试记录与实例状态。'))
    const attemptsBox=group(u,content,'首选目标、尝试与输入输出摘要')
    hint(attemptsBox,'首选 '+targetLabel(x.snapshot?.route)+' · 实际 '+target)
    attempts.forEach((a,i)=>hint(attemptsBox,(i+1)+' · '+targetLabel(a)+' · '+(name(a.status)||'未提供')+' '+(a.reason||a.fallback_reason||'')))
    hint(attemptsBox,'操作号 '+(x.operation_id||'未提供')+' · 追踪号 '+(x.trace_id||'未提供')+' · 耗时 '+(x.elapsed_ms==null?'未提供':x.elapsed_ms+' ms'))
    hint(attemptsBox,'输入字段 '+(x.inputs?.join?.('、')??'未提供')+' · 输出字段 '+(x.outputs?.join?.('、')??'未提供'))
    hint(content,x.snapshot?'只读回放 · 本次执行元数据，未保存业务正文。':'历史快照缺失，仅展示现存回执。')
    const root=x.root_trace||x.trace_id
    const chain=rows.filter(t=>(t.root_trace||t.trace_id)===root&&t!==x)
    const receipt=u.data.runs.find(run=>run.trace_id===root)
    if(receipt)expand(u,content,'原运行回执 · '+root,receipt)
    if(chain.length)expand(u,content,'同一执行链 · '+chain.length+' 条',chain)
    const strategies=u.data.strategies.filter(s=>s.evidence_trace===x.trace_id||s.rules?.some(z=>z.trace_id===root)||s.trace_id===root)
    if(x.task_id&&x.operation_id&&x.trace_id)el(content,'a','定位自动化运行　').href=u.urlFor('/auto.html',{attempt:x.operation_id,trace_id:x.trace_id})
    for(const s of strategies)el(content,'a','策略 '+s.name+' v'+s.version+'　').href=u.urlFor('/policy.html',{strategy:s.id,version:s.version})
    if(x.flow_id&&x.flow_version)el(content,'a','查看能力流程版本').href=u.urlFor('/flow.html',{capFlow:x.flow_id,version:x.flow_version})
    expand(u,content,'原始 JSON',x)
    if(x.status==='unknown'&&x.session)review(u,content,'call',x.operation_id)
   })
  }
  if(!body.children.length)el(el(body,'tr'),'td','暂无匹配的调用')
 };q.oninput()
 const audit=group(u,p,'管理操作与测试记录')
 for(const x of center.audit)hint(audit,stamp(x.stamp)+' · '+x.action+' · '+x.entity_id+' v'+x.version+' · '+x.reason)
 u.runs()
}
export function renderCenter(u){
 const nav=u.el(u.root,'nav');nav.id='ucc-nav'
 if(u.center.unavailable){u.el(u.root,'p','能力中心读取失败 · '+u.center.unavailable,'error');return}
 const menus={'能力管理':catalog,'提供方管理':providers,'调用记录':calls}
 for(const k of Object.keys(menus))u.action(nav,k,async()=>{if(k==='能力管理')u.center=await u.coordination(api);mode=k;u.root.replaceChildren();renderCenter(u)},mode===k?'primary':'')
 menus[mode](u)
}
export function flowNodes(u){
 const p=u.panel('能力节点 · 版本绑定')
 if(u.center.unavailable)return u.hint(p,u.center.unavailable)
 const inline=group(u,p,'就地登记只读能力与流程草稿')
 const id=u.input(inline,'能力编号'),titleInput=u.input(inline,'能力与流程名称')
 const adapter=u.select(inline,[['catalog','本机取数方式目录'],['https','HTTPS 只读 GET']],'catalog',()=>{},'实现方式')
 const spec=u.el(inline,'textarea')
 spec.ariaLabel='接口契约 JSON';spec.rows=10;spec.style.width='100%';spec.value=json(u.center.catalog_contract)
 adapter.onchange=()=>{spec.value=json(adapter.value==='catalog'?u.center.catalog_contract:{version:1,path:'',inputs:{},outputs:{},scope:'',meaning:'',unit:'',errors:[]})}
 let operation=crypto.randomUUID()
 inline.oninput=()=>{operation=crypto.randomUUID()}
 u.action(inline,'保存两份关联草稿',()=>u.save(flowApi,{action:'register',operation_id:operation,id:id.value,name:titleInput.value,adapter:adapter.value,contract:read(spec)},'草稿已关联，请前往能力中心测试、发布并配置路由。'))
 const caps=u.center.capabilities.filter(x=>x.registration!=='builtin'&&!x.external_write&&x.state!=='disabled')
 const bar=u.row(p)
 const link=u.el(bar,'a','前往能力中心登记');link.href='/#ucc';link.target='_top'
 if(caps.length){
  const title=u.input(bar,'能力流程名称'),cap=u.select(bar,caps.map((x,i)=>[String(i),label(x)]),'0',()=>{},'引用能力')
  const target=u.select(bar,[],'',()=>{},'绑定模式')
  cap.onchange=()=>{
   const c=caps[cap.value];target.replaceChildren(new Option('按标准路由',''))
   for(const b of u.center.bindings.filter(x=>x.id===c.id&&x.version===c.version))target.add(new Option('直接绑定 '+b.instance_id,b.instance_id))
  };cap.onchange()
  u.action(bar,'保存能力节点草稿',()=>u.save(flowApi,{action:'derive',name:title.value,capability_id:caps[cap.value].id,version:caps[cap.value].version,instance_id:target.value},'已保存能力流程草稿'))
 }
 renderOwners(u,p,u.data.cap_flows,'cap_flow')
}
export function taskNodes(u){
 if(u.center.unavailable)return
 const choices=u.data.cap_flows.filter(x=>x.status==='active')
 if(!choices.length&&!u.data.cap_tasks.length)return
 const p=u.panel('能力任务 · 手动执行')
 if(choices.length){
  const source=u.select(p,choices.map((f,i)=>[String(i),f.name+' v'+f.version]),'0',()=>{},'选用能力流程')
  const title=u.input(p,'能力任务名称')
  u.hint(p,'从已启用流程继承一份能力版本和实例绑定。后续独立复验、发布和执行。')
  u.action(p,'创建能力任务草稿',()=>u.save(flowApi,{action:'task',name:title.value,...ref(choices[source.value])},'已创建能力任务草稿'))
 }
 renderOwners(u,p,u.data.cap_tasks,'cap_task')
}
function renderOwners(u,p,items,kind){
 for(const f of items||[]){
  const r=f.capability_refs[0],c=u.card(p,f.name+' v'+f.version+' · '+name(f.status),r.capability_id+' v'+r.capability_version+' → '+(r.instance_id||'按路由'))
  if(kind==='cap_flow'&&lookup.get('capFlow')===f.id&&lookup.get('version')===String(f.version))requestAnimationFrame(()=>c.scrollIntoView())
  const params=u.input(c,'路由参数 JSON'),args={id:f.id,version:f.version,kind}
  const [cmd,title]={draft:['validate','复验'],validated:['publish','发布'],published:['enable','启用'],active:['disable','停用']}[f.status]
  u.action(c,title,()=>u.save(flowApi,{...args,action:cmd,params:read(params)},'流程状态已更新'))
  if(f.status==='active'){
   if(kind==='cap_flow')u.el(c,'a','按此版本配置定时任务').href=u.urlFor('/auto.html',{kind,flow:f.id,version:f.version})
   const values=u.input(c,'只读参数 JSON'),confirm=toggle(u,c,'确认向绑定目标发送本次参数')
   let expected,payload,revision=0
   const preview=u.el(c,'pre')
   values.oninput=params.oninput=()=>{revision++;expected=null;preview.textContent='请重新预览';confirm.checked=false}
   u.action(c,'预览实际目标',async()=>{
    values.oninput()
    const token=revision
    payload={operation_id:crypto.randomUUID(),trace_id:crypto.randomUUID(),params:read(params),inputs:read(values)}
    const result=await u.coordination(api,{action:'route.preview',standard_id:r.capability_id,standard_version:r.capability_version,instance_id:r.instance_id,owner:args,...payload})
    if(token!==revision)return
    expected=result;preview.textContent=json(expected);confirm.checked=false
   })
   u.action(c,'执行只读节点',async()=>{
    if(!confirm.checked||!expected?.confirmation)throw Error('请重新预览并确认')
    const body={...args,...payload,action:'run',expected,confirmed:true}
    values.oninput()
    const result=await u.coordination(flowApi,body)
    u.el(c,'pre',json(result))
   })
  }
 }
}

