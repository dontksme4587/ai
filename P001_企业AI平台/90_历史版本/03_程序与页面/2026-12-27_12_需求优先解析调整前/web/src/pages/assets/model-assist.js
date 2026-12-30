async function mountAssist(root,dictionary=false){
 const request=async body=>{
  const response=await fetch('/api/brain/assist',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'})
  const result=await response.json()
  if(!response.ok)throw Error(result.error?.message||'读取失败')
  return result
 }
 function make(parent,tag,text){
  const el=document.createElement(tag);parent.append(el)
  if(text)el.textContent=text
  return el
 }
 const note=make(root,'p')
 function action(parent,text,fn){
  const b=make(parent,'button',text);b.type='button'
  b.onclick=async()=>{b.disabled=true;note.textContent='处理中…'
   try{await fn();note.textContent=''}catch(e){note.textContent=e.message}
   finally{b.disabled=false}}
  return b
 }
 try{
  const current=await request()
  function field(label,value,type='text'){
   const i=make(make(root,'label',label),'input');i.type=type;i.value=value||'';return i
  }
  const providers=current.providers
  if(!providers)throw Error('当前服务未加载服务商字典，请重启开发服务后刷新。')
  if(dictionary){
   for(const p of Object.values(providers)){
    const section=make(root,'section')
    make(section,'h3',p.name)
    make(section,'p',p.url).style.overflowWrap='anywhere'
    make(section,'small',p.models.join(' · ')||p.hint)
   }
   return
  }
  const controls=make(root,'div')
  controls.style.cssText='display:grid;gap:14px;max-width:680px'
  const provider=make(make(controls,'label','模型服务商'),'select')
  provider.add(new Option('请选择服务商',''))
  for(const [id,p] of Object.entries(providers))provider.add(new Option(p.name,id))
  provider.add(new Option('自定义 · OpenAI 兼容','custom'))
  provider.value=current.provider
  const model=field('模型名称',current.model),key=field('API Key','', 'password')
  controls.append(model.parentNode,key.parentNode)
  const choices=make(controls,'datalist')
  choices.id='assist-models';model.setAttribute('list',choices.id)
  model.autocomplete='off';key.autocomplete='new-password'
  const advanced=make(controls,'details')
  make(advanced,'summary','高级配置')
  const url=field('接口地址',current.url,'url')
  advanced.append(url.parentNode)
  url.placeholder='https://…/v1 或完整接口地址'
  make(advanced,'small','修改预设地址时请先选择自定义。基础地址将自动补齐 /chat/completions。')
  const enabled=field('启用模型','','checkbox');enabled.checked=current.enabled
  controls.append(enabled.parentNode)
  const hint=make(controls,'small')
  let dirty=false
  function keyHint(){
   const keep=current.has_key&&url.value.trim()===current.url&&model.value.trim()===current.model
   key.placeholder=keep?'已保存，留空可沿用':'仅保存在本机凭据管理器'
  }
  function select(initial){
   const p=providers[provider.value],custom=provider.value==='custom'
   choices.replaceChildren()
   for(const name of p?.models||[])choices.append(new Option(name,name))
   model.placeholder=p?.hint||'可选择，也可直接填写模型名称'
   if(!initial){
    key.value=''
    model.value=provider.value===current.provider?current.model:''
   }
   url.readOnly=!custom
   url.value=p?.url||(custom&&current.provider==='custom'?current.url:'')
   advanced.open=custom
   keyHint()
  }
  provider.onchange=()=>select(false)
  url.oninput=()=>{key.value='';keyHint()}
  model.oninput=keyHint
  controls.oninput=()=>{dirty=true;hint.textContent='配置已更改，保存后生效。'}
  select(true)
  for(const el of [provider,model,key,url]){
   el.style.cssText='width:100%;display:block;margin-top:6px;box-sizing:border-box'
  }
  action(controls,'保存配置',async()=>{
   if(!provider.value)throw Error('请选择模型服务商。')
   if(!model.value.trim())throw Error('请填写模型名称。')
   if(!url.value.trim())throw Error('请填写自定义接口地址。')
   await request({action:'save',provider:provider.value,url:url.value.trim(),model:model.value.trim(),key:key.value,enabled:enabled.checked})
   key.value='';root.replaceChildren();await mountAssist(root);make(root,'p','配置已保存')
  })
  if(current.enabled){
   make(root,'h3','选择发送内容')
   const purpose=make(root,'select')
   for(const [k,t] of [['identity','身份与粒度'],['relation','关联关系'],['metric','指标口径']])purpose.add(new Option(t,k))
   const refs=new Set()
   for(const [id,x] of Object.entries(current.assets)){
    const cb=field((x.kind==='biz'?'业务对象':'数据对象')+' · '+x.name+' v'+x.version,'','checkbox')
    cb.onchange=()=>cb.checked?refs.add(id):refs.delete(id)
   }
   const preview=make(root,'section')
   root.oninput=()=>preview.replaceChildren()
   action(root,'预览请求',async()=>{
    if(dirty)throw Error('请先保存本次配置。')
    preview.replaceChildren()
    const b={purpose:purpose.value,refs:[...refs]}
    const r=await request({...b,action:'preview'})
    if(dirty)return
    make(preview,'p','实际发送地址 '+r.url)
    const pre=make(preview,'pre',JSON.stringify(JSON.parse(r.payload),null,2))
    pre.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere'
    action(preview,'确认发送以上内容一次',async()=>{
     const out=await request({...b,action:'send',confirmed:true,digest:r.digest})
     preview.replaceChildren()
     make(preview,'h3','模型建议 · 未写入业务定义')
     make(preview,'p',out.text).style.whiteSpace='pre-wrap'
     make(preview,'small','调用追踪号 '+out.trace)
    })
   })
  }
  make(root,'h3','近期调用')
  for(const [ts,name,status,trace] of current.history)make(root,'p',[new Date(ts*1000).toLocaleString(),name,status,trace].join(' · '))
 }catch(e){note.textContent=e.message}
}