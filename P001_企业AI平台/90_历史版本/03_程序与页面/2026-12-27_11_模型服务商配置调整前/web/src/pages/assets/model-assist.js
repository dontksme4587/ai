async function mountAssist(root){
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
  const url=field('完整接口地址',current.url,'url')
  url.placeholder='https://…/v1/chat/completions'
  const model=field('模型名称',current.model),key=field('密钥','', 'password')
  key.autocomplete='new-password'
  key.placeholder=current.has_key?'已保存，保留原配置时可留空':'仅本机保存'
  const enabled=field('启用模型','','checkbox');enabled.checked=current.enabled
  action(root,'保存配置',async()=>{
   await request({action:'save',url:url.value,model:model.value,key:key.value,enabled:enabled.checked})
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
   root.addEventListener('input',()=>preview.replaceChildren())
   action(root,'预览请求',async()=>{
    preview.replaceChildren()
    const b={purpose:purpose.value,refs:[...refs]}
    const r=await request({...b,action:'preview'})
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